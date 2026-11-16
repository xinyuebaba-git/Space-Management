# 空间治理图谱 · Space Management

面向自然资源业务的本地演示工作台，以虚构实体关系、模拟三维建筑及可追溯查询，展示权属查询、就近避难地点辅助研判和地上地下属性追溯。AI建议接入 MiniMax 官方 MiniMax-M3；空间关系、最短路径与证据范围由程序计算。

当前为演示版本。全部业务数据、名称、建筑、路网和出入口均为模拟，不作为现实权属、安全认定或应急导航依据。正式政务云系统的维护、双人审核及真实接口等属于规划范围，尚未在本演示中实现。

## 已实现功能

| 链路 | 使用方式与结果 |
| --- | --- |
| 01 企业与权属查询 | 从企业、自然人或不动产单元查询有明确权属记录的资产，联动建筑及地下空间，区分所有权与管理、使用关系 |
| 02 就近避难地点 | 选择建筑，按模拟路网最短步行距离比较3项防护工程；自动标注地面与地下楼梯路线，建筑半透明、地下空间原位显示 |
| 03 建筑全属性追溯 | 查询地上地下空间、工程、管理主体、设施状态、登记审批与维护记录，提示缺失资料 |
| 关联图谱 | 节点展开收起、自动分层布局、平移缩放及对象详情跳转 |
| AI查询与建议 | 官方模型调用受控只读工具；双节点关系先解析主体并遍历图谱，再生成说明；同名消歧、证据跳转与确定性结果保留 |

固定样例包含60个业务实体、71条关系：8栋建筑、20个不动产单元、4处地下空间、3项防护工程、5个组织、4名自然人、6项设施、10条业务记录。模拟步行网络另含56个节点、59条边。

## 快速启动

本地验证环境为 macOS、Python 3.14、Node.js 24及npm。首次安装Python和前端依赖需要网络；锁定依赖见 `demo/requirements.lock.txt` 和 `demo/frontend/package-lock.json`。其他Python版本尚未验证。

```bash
git clone https://github.com/xinyuebaba-git/Space-Management.git
cd Space-Management
cp demo/.env.example demo/.env
# 在本地编辑 demo/.env，填写自己的 MINIMAX_API_KEY
bash demo/start.sh
```

打开 <http://127.0.0.1:8791/>。停止服务按 Control+C。`start.sh` 会生成一致的模拟数据、安装缺失依赖、构建前端并启动服务。未配置模型密钥时，结构化查询、三维、关系及路线计算仍可使用；AI补充说明依配置状态提示不可用。

macOS可双击 `demo/空间治理图谱.command`，自动启动并打开浏览器；已有服务会直接复用。运行时保留终端窗口。可在仓库根目录执行以下命令，在桌面创建指向当前项目的启动快捷方式；如桌面已有同名文件，先自行保留或改名：

```bash
ln -s "$PWD/demo/空间治理图谱.command" "$HOME/Desktop/空间治理图谱.command"
```

模型仅从后端读取本地环境配置，默认官方端点 `https://api.minimaxi.com/v1`，模型名 `MiniMax-M3`。仓库只含空密钥模板，不能把密钥写进前端或提交Git。快捷启动固定端口8791；直接执行 `start.sh` 可通过 `PORT` 环境变量设置其他端口。

## 技术构成

```mermaid
flowchart LR
    UI[React / TypeScript 工作台] --> API[FastAPI 只读接口]
    UI --> SCENE[Three.js 模拟三维与路线]
    UI --> GRAPH[ELK 关系图谱布局]
    API --> DATA[RDFLib 与模拟实体关系]
    API --> ROUTE[Dijkstra 最短步行路径]
    API --> AGENT[LangGraph 受控工具与结果校验]
    AGENT --> DATA
    AGENT --> MODEL[MiniMax-M3 官方接口]
    FIXTURE[固定种子生成脚本] --> DATA
    FIXTURE --> SCENE
    FIXTURE --> ROUTE
```

生成数据的实体ID与关系ID供查询、证据和场景共同使用。图谱关系查询保留语义方向，处理环路并明确遍历边界；权属、任职、地下连通关系不直接转化为行走路线。路径使用独立模拟路网，不连通时不以直线补齐。

## 目录与文档

- [演示系统使用说明](demo/README.md)：操作流程、API及已实现功能细节。
- [开发指导文档](docs/最小演示系统开发指导文档_v0.1.md)：初始开发基线及第15节已确认的链路二扩展。
- [系统设计与成本结构讨论稿](docs/空间治理图谱系统设计与成本结构讨论稿_v0.1.md)：正式试点的架构、部署、系统构成和成本分析框架；未知规模与预算未填造金额。
- [验收与修复记录](demo/VALIDATION.md)：测试、真实模型调用及浏览器验证情况和限制。
- `demo/backend/app/`：查询、关系遍历、路由计算、模型编排与中文证据校验。
- `demo/frontend/src/`：工作台、三维、路线和图谱组件。
- `demo/scripts/`、`demo/data/`：可重复生成脚本、本体及模拟数据。
- `demo/tests/`、`demo/frontend/tests/`：后端与前端逻辑测试。

## 验证

在仓库根目录执行：

```bash
PYTHONPATH=demo/backend demo/.venv/bin/pytest demo/tests -q
node --test demo/frontend/tests/*.test.mjs
npm --prefix demo/frontend run build
```

当前基线为57项后端测试、6项前端测试及生产构建通过。已有浏览器验证覆盖8栋建筑的路线比较、透视、快速切换、失败重试及链路一和三基本回归。模型格式和证据编号校验不能证明所有自然语言判断正确；模型措辞仍需人工复核。未完成生产并发、正式安全测评及真实GIS数据接入验证。

本仓库不包含本地密钥、依赖环境、构建目录、运行日志或原始外部参考附件。无需真实政务数据即可运行演示。

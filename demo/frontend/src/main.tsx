import { displayText, internalQuestion } from "./displayText";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Search,
  Layers3,
  ArrowUpRight,
  RotateCcw,
  Sparkles,
  ChevronRight,
  Building2,
  Network,
  ArrowRight,
  Send,
  LoaderCircle,
  Check,
  Database,
} from "lucide-react";
import Scene from "./Scene";
import ShelterPanel, { metres } from "./ShelterPanel";
import type { ShelterResult } from "./routingTypes";

import "./style.css";
const RelationGraph = React.lazy(() => import("./RelationGraph"));
const types: Record<string, string> = {
  Organization: "组织",
  Person: "自然人",
  Building: "建筑",
  PropertyUnit: "不动产单元",
  UndergroundSpace: "地下空间",
  DefenseEngineering: "防护工程",
  Facility: "设施",
  BusinessEvent: "业务记录",
};
const rels: Record<string, string> = {
  hasRight: "权利归属",
  locatedIn: "位于",
  hasUnderground: "关联地下空间",
  occupiesSpace: "占用空间",
  managedBy: "管理单位",
  usedBy: "使用单位",
  hasFacility: "设施",
  recordsFor: "记录对象",
  affiliatedWith: "任职关联",
  connectedTo: "连通",
};
async function api(path: string, options?: RequestInit) {
  const r = await fetch("/api" + path, options),
    d = await r.json();
  if (!r.ok) throw new Error(d.error || "请求失败");
  return d;
}
function App() {
  const [data, setData] = useState<any>(null),
    [mode, setMode] = useState("assets"),
    [keyword, setKeyword] = useState(""),
    [filter, setFilter] = useState(""),
    [selected, setSelected] = useState("DEMO-E01"),
    [detail, setDetail] = useState<any>(null),
    [under, setUnder] = useState(false),
    [reset, setReset] = useState(0),
    [question, setQuestion] = useState(""),
    [answer, setAnswer] = useState<any>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [loadError, setLoadError] = useState(""),
    [tab, setTab] = useState("属性");
  const [shelter, setShelter] = useState<ShelterResult | null>(null),
    [routeError, setRouteError] = useState(""),
    [routeRetry, setRouteRetry] = useState(0);
  const revision = useRef(0),
    [showGraph, setShowGraph] = useState(false);
  useEffect(() => {
    api("/demo/manifest")
      .then(setData)
      .catch((e) => setLoadError(e.message));
  }, []);
  const objects = useMemo(
    () => data?.entities.filter((e: any) => e.geometry) || [],
    [data],
  );
  const entities = useMemo(
    () => Object.fromEntries((data?.entities || []).map((e: any) => [e.id, e])),
    [data],
  );
  useEffect(() => {
    setShelter(null);
    setRouteError("");
    if (mode !== "evacuation" || !data) return;
    const controller = new AbortController();
    api(`/buildings/${selected}/nearest-shelter`, { signal: controller.signal })
      .then((result: ShelterResult) => {
        if (!controller.signal.aborted) setShelter(result);
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setRouteError(e.message);
      });
    return () => controller.abort();
  }, [mode, selected, data, routeRetry]);
  const routeResult =
    mode === "evacuation" && shelter?.building_id === selected ? shelter : null;
  useEffect(() => {
    if (!data) return;
    const n = ++revision.current;
    setAnswer(null);
    setError("");
    setBusy(false);
    setDetail(null);
    const e = entities[selected];
    if (!e) return;
    api(
      e.type === "Organization" || e.type === "Person"
        ? `/subjects/${selected}/assets`
        : `/entities/${selected}/trace`,
    )
      .then((d) => {
        if (n === revision.current) setDetail(d);
      })
      .catch((e) => {
        if (n === revision.current) setLoadError(e.message);
      });
  }, [selected, data]);
  const results = (data?.entities || []).filter((e: any) => {
    const allowed =
      mode === "assets"
        ? ["Organization", "Person", "PropertyUnit"]
        : mode === "evacuation"
          ? ["Building"]
          : [
              "Building",
              "UndergroundSpace",
              "DefenseEngineering",
              "PropertyUnit",
            ];
    return (
      allowed.includes(e.type) &&
      (!filter || e.type === filter) &&
      (e.name + e.id + displayText(e.id)).toLowerCase().includes(keyword.toLowerCase())
    );
  });
  function spatialTarget(id: string, visited = new Set<string>()): string {
    if (visited.has(id)) return id;
    visited.add(id);
    const entity = entities[id];
    if (entity?.geometry) return id;
    const relation = data?.relations.find(
      (r: any) =>
        (r.source === id &&
          ["locatedIn", "occupiesSpace", "recordsFor"].includes(r.relation)) ||
        (r.target === id && r.relation === "hasFacility"),
    );
    return relation
      ? spatialTarget(
          relation.source === id ? relation.target : relation.source,
          visited,
        )
      : id;
  }
  function choose(id: string) {
    if (!entities[id]) return;
    if (mode === "evacuation" && entities[id].type !== "Building") return;
    setSelected(id);
    if (entities[spatialTarget(id)]?.type === "UndergroundSpace")
      setUnder(true);
  }
  const highlights =
    mode === "evacuation"
      ? routeResult?.selected
        ? [routeResult.selected.space_id]
        : []
      : detail?.related_entities
          .filter((e: any) => e.geometry)
          .map((e: any) => e.id) || [];
  const sceneSelection = spatialTarget(selected);
  async function ask(q = question) {
    if (!q.trim() || busy) return;
    setQuestion(q);
    setBusy(true);
    setError("");
    setAnswer(null);
    const n = revision.current;
    try {
      const a = await api("/ai/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: internalQuestion(q),
          context_id: selected,
          dataset_version: data.dataset_version,
        }),
      });
      if (n === revision.current) setAnswer(a);
    } catch (e: any) {
      if (n === revision.current) setError(e.message);
    } finally {
      if (n === revision.current) setBusy(false);
    }
  }
  if (!data)
    return (
      <div className="startup">{displayText(loadError) || "正在载入空间数据集合…"}</div>
    );
  const current = detail?.entity;
  const related = detail?.related_entities || [];
  return (
    <>
      <header>
        <div className="brand">
          <div className="brand-icon">
            <Layers3 size={23} />
          </div>
          <div>
            <strong>空间治理图谱</strong>
            <small>空间治理 · 关联探索</small>
          </div>
        </div>
        <nav>
          {[
            ["assets", "01", "企业与权属查询"],
            ["evacuation", "02", "就近避难地点"],
            ["trace", "03", "建筑全属性追溯"],
          ].map(([id, no, name]) => (
            <button
              className={mode === id ? "active" : ""}
              key={id}
              onClick={() => {
                setMode(id);
                setFilter("");
                setKeyword("");
                setSelected(id === "assets" ? "DEMO-E01" : "DEMO-B01");
                setUnder(id === "evacuation");
              }}
            >
              <span>{no}</span>
              {name}
            </button>
          ))}
        </nav>
        <div className="demo-badge">
          <i />
          数据集合
        </div>
      </header>
      <main>
        <aside className="left">
          <div className="eyebrow">对象查询</div>
          <h2>
            {mode === "assets"
              ? "从主体发现空间"
              : mode === "evacuation"
                ? "选择出发建筑"
                : "从建筑追溯全貌"}
          </h2>
          <p className="muted">
            {mode === "assets"
              ? "查找权利主体与名下不动产单元"
              : mode === "evacuation"
                ? "自动比较最近工程，标注行进路线"
                : "连接地上建筑与地下业务属性"}
          </p>
          <label className="search">
            <Search size={17} />
            <input
              aria-label="搜索对象"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="名称或对象编号"
            />
          </label>
          <select
            aria-label="对象类型"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">全部对象类型</option>
            {(mode === "assets"
              ? ["Organization", "Person", "PropertyUnit"]
              : mode === "evacuation"
                ? ["Building"]
                : [
                    "Building",
                    "UndergroundSpace",
                    "DefenseEngineering",
                    "PropertyUnit",
                  ]
            ).map((t) => (
              <option key={t} value={t}>
                {types[t]}
              </option>
            ))}
          </select>
          <div className="list-heading">
            <span>查询对象</span>
            <span>{results.length} 项</span>
          </div>
          <div className="result-list">
            {results.map((e: any) => (
              <button
                key={e.id}
                onClick={() => choose(e.id)}
                className={"entity-row " + (e.id === selected ? "chosen" : "")}
              >
                <span className="entity-icon">
                  <Building2 size={17} />
                </span>
                <span>
                  <b>{e.name}</b>
                  <small>
                    {types[e.type]} · {displayText(e.id)}
                  </small>
                </span>
                <ChevronRight size={14} />
              </button>
            ))}
            {!results.length && (
              <p className="empty">未找到对象，请调整名称或编号。</p>
            )}
          </div>
          <div className="dataset">
            <Database size={15} />
            <div>
              数据集合 · 第{data.dataset_version.split("v").at(-1)}版
              <small>8 栋建筑 / 4 处地下空间 / 3 项工程</small>
            </div>
          </div>
        </aside>
        <section
          className={
            "workspace" + (mode === "evacuation" ? " routing-workspace" : "")
          }
        >
          <div className="scene-head">
            <div>
              <div className="eyebrow">
                数据集合片区 /{" "}
                {mode === "evacuation" ? "02" : mode === "trace" ? "03" : "01"}
              </div>
              <h1>
                {mode === "evacuation"
                  ? "从建筑到最近避难地点"
                  : `${data.district_name}空间概览`}
              </h1>
            </div>
            <span className="coordinate">概念场景 · 本地米制坐标</span>
          </div>
          <div className="scene-wrap">
            <Scene
              objects={objects}
              selected={sceneSelection}
              highlight={highlights}
              underground={mode === "evacuation" || under}
              reset={reset}
              onSelect={choose}
              network={data.walking_network}
              routeMode={mode === "evacuation"}
              route={routeResult}
            />
            <div className="scene-tools">
              {mode !== "evacuation" && (
                <button
                  className={under ? "enabled" : ""}
                  onClick={() => setUnder(!under)}
                >
                  <Layers3 size={16} />
                  {under ? "隐藏地下" : "查看地下"}
                </button>
              )}
              <button aria-label="复位视角" onClick={() => setReset(reset + 1)}>
                <RotateCcw size={16} />
              </button>
            </div>
            <div className="scene-legend">
              <span>
                <i style={{ background: "#8daab7" }} />
                地上建筑
              </span>
              <span>
                <i style={{ background: "#6ac7b2" }} />
                地下空间
              </span>
              <span>
                <i style={{ background: "#e9ad46" }} />
                {mode === "evacuation" ? "出发建筑" : "当前定位"}
              </span>
              {mode === "evacuation" && (
                <>
                  <span>
                    <i style={{ background: "#df7b26" }} />
                    地面路线
                  </span>
                  <span>
                    <i style={{ background: "#397fc8" }} />
                    地下楼梯段
                  </span>
                </>
              )}
            </div>
            <div className="scene-hint">拖动旋转 · 滚轮缩放 · 点击选择</div>
          </div>
          {mode === "evacuation" && (
            <section className="route-overview" aria-label="行进路线概览">
              <span className="type-tag">行进路线</span>
              <h2>
                {entities[selected]?.name} <ArrowRight size={16} />{" "}
                {routeResult?.selected?.name ||
                  (routeError ? "计算失败" : "正在计算…")}
              </h2>
              {routeResult?.route && (
                <>
                  <ol>
                    <li>
                      <b>01</b>从建筑入口出发
                    </li>
                    <li>
                      <b>02</b>沿地面步行路网行进{" "}
                      {metres(routeResult.selected?.distance_m)}
                    </li>
                    <li>
                      <b>03</b>从工程入口沿楼梯进入地下
                    </li>
                  </ol>
                  <p>
                    建筑入口与工程入口均已在三维中标注。橙色箭头指向工程入口，蓝色箭头指向地下避难空间。
                  </p>
                </>
              )}
            </section>
          )}
          {mode !== "evacuation" && (
            <section className="detail">
              <div className="detail-title">
                <div>
                  <span className="type-tag">
                    {current && types[current.type]}
                  </span>
                  <h2>{current?.name || "正在查询…"}</h2>
                  <small>{displayText(selected)}</small>
                </div>
                <button
                  className="text-button"
                  onClick={() => setShowGraph(!showGraph)}
                >
                  <Network size={16} />
                  {showGraph ? "收起图谱" : "查看关联图谱"}
                </button>
              </div>
              {detail?.owned_unit_ids.length > 0 && (
                <div className="assets">
                  <span>
                    名下资产 <b>{detail.owned_unit_ids.length}</b>
                  </span>
                  {detail.owned_unit_ids.map((id: string) => (
                    <button key={id} onClick={() => choose(id)}>
                      {entities[id].name}
                      <ArrowUpRight size={13} />
                    </button>
                  ))}
                </div>
              )}
              <div className="tabs">
                {["属性", "关联对象", "设施与记录", "核查提示"].map((t) => (
                  <button
                    className={tab === t ? "selected" : ""}
                    key={t}
                    onClick={() => setTab(t)}
                  >
                    {t}
                    {t === "核查提示" && detail?.findings.length > 0 && (
                      <em>{detail.findings.length}</em>
                    )}
                  </button>
                ))}
              </div>
              <div className="detail-content">
                {tab === "属性" && (
                  <div className="properties">
                    {Object.entries(current || {})
                      .filter(
                        ([k, v]) =>
                          ![
                            "id",
                            "type",
                            "name",
                            "geometry",
                            "synthetic",
                            "dataset_version",
                            "source_ref",
                          ].includes(k) && v != null,
                      )
                      .map(([k, v]) => (
                        <div key={k}>
                          <span>{displayText(k)}</span>
                          <b>{displayText(v)}</b>
                        </div>
                      ))}
                    <div>
                      <span>数据性质</span>
                      <b>数据集合</b>
                    </div>
                    <div>
                      <span>数据来源</span>
                      <b>{displayText(current?.source_ref)}</b>
                    </div>
                  </div>
                )}
                {tab === "关联对象" && (
                  <div className="related">
                    {related
                      .filter(
                        (x: any) =>
                          x.id !== selected &&
                          x.type !== "BusinessEvent" &&
                          x.type !== "Facility",
                      )
                      .map((x: any) => (
                        <button key={x.id} onClick={() => choose(x.id)}>
                          <span>
                            {x.name}
                            <small>
                              {types[x.type]} · {displayText(x.id)}
                            </small>
                          </span>
                          <ArrowUpRight size={14} />
                        </button>
                      ))}
                    {related.length === 1 && (
                      <p className="empty">未提供其他关联对象。</p>
                    )}
                  </div>
                )}
                {tab === "设施与记录" && (
                  <div className="records">
                    {related
                      .filter((x: any) =>
                        ["Facility", "BusinessEvent"].includes(x.type),
                      )
                      .map((x: any) => (
                        <div key={x.id}>
                          <b>{x.name}</b>
                          <span
                            className={x.记录状态 === "异常" ? "warning" : ""}
                          >
                            {x.记录状态 === "unknown"
                              ? "状态待核实"
                              : x.记录状态 || x.事件类型}
                          </span>
                          <small>
                            {displayText(x.摘要 || x.状态记录时间)} · {displayText(x.source_ref)}
                          </small>
                        </div>
                      ))}
                    {!related.some((x: any) =>
                      ["Facility", "BusinessEvent"].includes(x.type),
                    ) && (
                      <p className="empty">
                        数据集合未提供对应设施或业务记录。
                      </p>
                    )}
                  </div>
                )}
                {tab === "核查提示" && (
                  <div className="findings">
                    {detail?.findings.map((x: any, i: number) => (
                      <div key={i}>
                        <span>{displayText(x.rule_id)}</span>
                        <b>{entities[x.entity_id].name}</b>
                        <p>{displayText(x.text)}</p>
                      </div>
                    ))}
                    {!detail?.findings.length && (
                      <p className="empty">
                        当前数据未触发核查提示；不代表实际情况已核验。
                      </p>
                    )}
                  </div>
                )}
                {showGraph && (
                  <React.Suspense
                    fallback={<div className="empty">正在加载关联图谱…</div>}
                  >
                    <RelationGraph
                      key={selected}
                      root={selected}
                      entities={data.entities}
                      relations={data.relations}
                      labels={rels}
                      onSelect={choose}
                    />
                  </React.Suspense>
                )}
              </div>
            </section>
          )}
        </section>
        {mode === "evacuation" ? (
          <ShelterPanel
            result={routeResult}
            loading={!routeResult && !routeError}
            error={routeError}
            buildingName={entities[selected]?.name || ""}
            retry={() => setRouteRetry((n) => n + 1)}
          />
        ) : (
          <aside className="ai">
            <div className="ai-title">
              <div className="spark">
                <Sparkles size={21} />
              </div>
              <div>
                <h2>空间研判助手</h2>
                <small>MiniMax-M3 · 官方模型</small>
              </div>
            </div>
            <div className="context">
              <i />
              当前对象<strong>{current?.name}</strong>
            </div>
            <div className="ai-body">
              {!answer && !busy && !error && (
                <>
                  <div className="ai-intro">
                    <span>从关联中，找到依据。</span>
                    <p>
                      基于当前对象与关系图谱，查询空间关系，解释业务属性，形成核查建议。
                    </p>
                  </div>
                  <div className="suggested">
                    {[
                      "汇总当前对象的权属与地下空间关联",
                      "权利人与管理单位有什么区别？",
                      "有哪些资料缺口或设施需要核查？",
                    ].map((q) => (
                      <button key={q} onClick={() => ask(q)}>
                        {q}
                        <ArrowRight size={14} />
                      </button>
                    ))}
                  </div>
                  <div className="ai-note">
                    <Check size={15} />
                    查询有依据，建议可追溯
                  </div>
                </>
              )}
              {busy && (
                <div className="working">
                  <LoaderCircle className="spin" />
                  正在查询图谱并生成建议…
                  <small>调用官方模型，结果返回后显示证据。</small>
                </div>
              )}
              {error && (
                <div className="ai-error">
                  {displayText(error)}
                  <p>结构化查询与三维浏览仍可使用。</p>
                </div>
              )}
              {answer && (
                <>
                  <div className="response-meta">
                    {answer.generation_mode === "clarification"
                      ? "需要确认查询对象"
                      : answer.generation_mode === "graph_only"
                        ? "图谱关系查询已完成 · AI补充说明暂不可用"
                        : answer.relation_query
                          ? "关系已由图谱工具核验 · 模型辅助解释"
                          : "真实模型返回"}{" "}
                    · {answer.tool_trace.length} 次工具查询
                  </div>
                  {answer.generation_mode === "clarification" &&
                    answer.entity_resolution
                      ?.filter((r: any) => r.status === "ambiguous")
                      .map((r: any) => (
                        <div className="entity-clarification" key={r.query}>
                          <b>请选择“{r.query}”对应的对象</b>
                          {r.candidates.map((e: any) => (
                            <button
                              key={e.id}
                              onClick={() =>
                                ask(
                                  answer.original_question.replace(
                                    r.query,
                                    e.id,
                                  ),
                                )
                              }
                            >
                              {e.name} · {displayText(e.id)} ↗
                            </button>
                          ))}
                        </div>
                      ))}
                  {answer.notice && (
                    <div className="ai-notice" role="status">
                      {displayText(answer.notice)}
                    </div>
                  )}
                  {answer.relation_query && (
                    <div className="relation-scope">
                      查询双方：{answer.relation_query.source.name} /{" "}
                      {answer.relation_query.target.name}
                      <br />
                      范围：最多 {answer.relation_query.scope.max_depth}{" "}
                      跳，最多返回 {answer.relation_query.scope.max_paths}{" "}
                      条路径。
                      {answer.relation_query.paths_truncated ||
                      answer.relation_query.budget_exhausted
                        ? "结果未全部列尽。"
                        : "已完成本次限定范围查询。"}
                    </div>
                  )}
                  {[
                    ["facts", "事实摘要"],
                    ["relations", "关系解释"],
                    ["gaps", "数据缺口"],
                    ["suggestions", "核查建议"],
                  ].map(([key, label]) => (
                    <section className="answer-section" key={key}>
                      <h3>{label}</h3>
                      {answer[key].length ? (
                        answer[key].map((item: any, i: number) => (
                          <div className="answer-item" key={i}>
                            <p>{displayText(item.text)}</p>
                            <div>
                              {item.evidence_ids.map((id: string) => (
                                <button
                                  key={id}
                                  title={(() => {
                                    const ev = answer.evidence.find(
                                      (v: any) => v.id === id,
                                    );
                                    if (!ev) return "数据依据";
                                    const subject =
                                      entities[ev.entity_id]?.name ||
                                      "对应对象";
                                    const field = rels[ev.field] || displayText(ev.field);
                                    const target =
                                      typeof ev.value === "string"
                                        ? entities[ev.value]?.name
                                        : null;
                                    return [subject, field, target]
                                      .filter(Boolean)
                                      .join(" · ");
                                  })()}
                                  onClick={() => {
                                    const ev = answer.evidence.find(
                                      (v: any) => v.id === id,
                                    );
                                    if (ev) choose(ev.entity_id);
                                  }}
                                >
                                  {id.startsWith("REL-")
                                    ? "关系依据"
                                    : "资料依据"}{" "}
                                  {answer.evidence.findIndex(
                                    (v: any) => v.id === id,
                                  ) + 1}{" "}
                                  ↗
                                </button>
                              ))}
                            </div>
                          </div>
                        ))
                      ) : (
                        <p className="muted">未提供额外内容</p>
                      )}
                    </section>
                  ))}
                  <small className="muted">
                    建议基于数据集合记录，需人工核实。
                  </small>
                </>
              )}
            </div>
            <form
              className="question"
              onSubmit={(e) => {
                e.preventDefault();
                ask();
              }}
            >
              <textarea
                aria-label="向AI提问"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="询问当前对象，或输入要查询的企业…"
              />
              <div>
                <span>仅查询与建议</span>
                <button
                  disabled={busy || !question.trim()}
                  aria-label="发送问题"
                >
                  <Send size={16} />
                </button>
              </div>
            </form>
          </aside>
        )}
      </main>
      <footer>
        <span>
          <i />
          只读查询工作台
        </span>
        <span>数据与建筑均为虚构 · 不作为实际权属或安全认定依据</span>
        <span>关系图谱 / 空间 / 智能研判</span>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

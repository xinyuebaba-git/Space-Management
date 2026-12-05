import { displayText } from "./displayText";
import { MapPin, Route, LoaderCircle, Check } from "lucide-react";
import type { ShelterResult } from "./routingTypes";

export function metres(value: number | null | undefined) {
  return value == null
    ? "—"
    : `${value.toLocaleString("zh-CN", { maximumFractionDigits: 2 })} 米`;
}
export default function ShelterPanel({
  result,
  loading,
  error,
  buildingName,
  retry,
}: {
  result: ShelterResult | null;
  loading: boolean;
  error: string;
  buildingName: string;
  retry: () => void;
}) {
  return (
    <aside className="ai shelter-panel" aria-label="最近避难地点查询结果">
      <div className="ai-title">
        <div className="spark">
          <Route size={21} />
        </div>
        <div>
          <h2>最近避难地点</h2>
          <small>按路网步行距离自动选择</small>
        </div>
      </div>
      <div className="context">
        <i />
        出发建筑<strong>{buildingName}</strong>
      </div>
      <div className="ai-body" aria-live="polite">
        {loading && (
          <div className="working">
            <LoaderCircle className="spin" />
            正在比较各防护工程入口距离…
          </div>
        )}
        {error && (
          <div className="ai-error">
            {displayText(error)}
            <p>路线未生成，请重试。</p>
            <button className="route-retry" onClick={retry}>
              重新计算
            </button>
          </div>
        )}
        {result?.selected && (
          <>
            <div className="route-eyebrow">
              <Check size={14} />
              距离最近的候选
            </div>
            <h3 className="shelter-name">{result.selected.name}</h3>
            <div className="route-distance">
              <b>{metres(result.selected.distance_m)}</b>
              <span>建筑入口 → 工程地面入口</span>
            </div>
            <div className="route-destination">
              <MapPin size={15} />
              <span>
                {result.selected.space_name}
                <small>沿楼梯进入地下避难空间</small>
              </span>
            </div>
            <dl className="route-metrics">
              <div>
                <dt>地下楼梯段</dt>
                <dd>{metres(result.selected.underground_distance_m)}</dd>
              </div>
              <div>
                <dt>完整展示路线</dt>
                <dd>{metres(result.route?.distance_m)}</dd>
              </div>
            </dl>
          </>
        )}
        {result && (
          <>
            {result.status === "no_reachable_shelter" && (
              <p className="ai-error">
                当前路网中没有可达的防护工程，未生成路线。
              </p>
            )}
            <h3 className="candidate-title">
              防护工程距离比较 <span>{result.candidates.length} 处</span>
            </h3>
            <ol className="shelter-candidates">
              {result.candidates.map((c, i) => (
                <li
                  key={c.engineering_id}
                  className={
                    c.engineering_id === result.selected?.engineering_id
                      ? "nearest"
                      : ""
                  }
                >
                  <span className="candidate-rank">{i + 1}</span>
                  <div>
                    <b>{c.name}</b>
                    <small>
                      {c.engineering_id === result.selected?.engineering_id
                        ? "最近 · 已标注路线"
                        : c.reachable
                          ? "可达候选"
                          : "路网不可达"}
                    </small>
                  </div>
                  <strong>{metres(c.distance_m)}</strong>
                </li>
              ))}
            </ol>
            {result.findings.length > 0 && (
              <div className="route-findings">
                <h3>目标工程资料提示</h3>
                {result.findings.map((f, i) => (
                  <p key={`${f.rule_id}-${i}`}>
                    <b>{f.entity_name}</b>
                    <br />
                    {displayText(f.text)}
                  </p>
                ))}
              </div>
            )}
            <div className="route-boundary">
              {result.notices.map((n) => (
                <p key={n}>{displayText(n)}</p>
              ))}
            </div>
          </>
        )}
      </div>
      <div className="route-panel-foot">
        选择其他建筑，自动重新比较并标注路线
      </div>
    </aside>
  );
}

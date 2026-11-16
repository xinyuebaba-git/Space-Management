import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  visibleGraph,
  layoutGraph,
  NODE_WIDTH,
  NODE_HEIGHT,
  type GraphEntity,
  type GraphRelation,
  type GraphLayout,
} from "./graphModel";
const STYLES: Record<string, { label: string; color: string; letter: string }> =
  {
    Organization: { label: "单位", color: "#2f7d70", letter: "企" },
    Person: { label: "自然人", color: "#9e7756", letter: "人" },
    Building: { label: "建筑", color: "#537f9c", letter: "楼" },
    PropertyUnit: { label: "不动产单元", color: "#709aaf", letter: "产" },
    UndergroundSpace: { label: "地下空间", color: "#519b8a", letter: "地" },
    DefenseEngineering: { label: "防护工程", color: "#9272ac", letter: "防" },
    Facility: { label: "设施", color: "#b99353", letter: "设" },
    BusinessEvent: { label: "业务记录", color: "#a18694", letter: "事" },
  };
type Props = {
  root: string;
  entities: GraphEntity[];
  relations: GraphRelation[];
  labels: Record<string, string>;
  onSelect: (id: string) => void;
};
export default function RelationGraph({
  root,
  entities,
  relations,
  labels,
  onSelect,
}: Props) {
  const [expanded, setExpanded] = useState(() => new Set([root])),
    [focus, setFocus] = useState(root),
    [layout, setLayout] = useState<GraphLayout | null>(null),
    [scale, setScale] = useState(1),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [wide, setWide] = useState(false);
  const viewport = useRef<HTMLDivElement>(null),
    scaleRef = useRef(1),
    focusRef = useRef(focus),
    pan = useRef<{ x: number; y: number; left: number; top: number } | null>(
      null,
    );
  scaleRef.current = scale;
  focusRef.current = focus;
  const marker = "arrow" + useId().replace(/:/g, "");
  const { nodes, edges } = useMemo(
    () => visibleGraph(root, expanded, entities, relations),
    [root, expanded, entities, relations],
  );
  const adjacency = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const e of relations) {
      if (!map.has(e.source)) map.set(e.source, new Set());
      if (!map.has(e.target)) map.set(e.target, new Set());
      map.get(e.source)!.add(e.target);
      map.get(e.target)!.add(e.source);
    }
    return map;
  }, [relations]);
  useEffect(() => {
    let active = true;
    setBusy(true);
    setError("");
    layoutGraph(nodes, edges, root, labels)
      .then((next) => {
        if (!active) return;
        setLayout(next);
        setBusy(false);
        requestAnimationFrame(() => {
          if (!active) return;
          const p = next.positions[focusRef.current] || next.positions[root],
            el = viewport.current;
          if (p && el) {
            el.scrollLeft = Math.max(
              0,
              p.x * scaleRef.current - el.clientWidth / 2,
            );
            el.scrollTop = Math.max(
              0,
              p.y * scaleRef.current - el.clientHeight / 2,
            );
          }
        });
      })
      .catch(() => {
        if (active) {
          setBusy(false);
          setError("自动布局未完成，请收起分支后重试。");
        }
      });
    return () => {
      active = false;
    };
  }, [nodes, edges, root, labels]);
  useEffect(() => {
    if (!wide) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setWide(false);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [wide]);
  const focused =
      nodes.find((n) => n.id === focus) || nodes.find((n) => n.id === root),
    shown = new Set(nodes.map((n) => n.id));
  function toggle(id: string) {
    setFocus(id);
    setExpanded((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function zoom(factor: number) {
    const el = viewport.current,
      k = scaleRef.current,
      next = Math.max(0.08, Math.min(2, k * factor));
    if (el) {
      const x = (el.scrollLeft + el.clientWidth / 2) / k,
        y = (el.scrollTop + el.clientHeight / 2) / k;
      setScale(next);
      requestAnimationFrame(() => {
        el.scrollLeft = x * next - el.clientWidth / 2;
        el.scrollTop = y * next - el.clientHeight / 2;
      });
    } else setScale(next);
  }
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  function fit() {
    const el = viewport.current;
    if (el && layout) {
      setScale(
        Math.max(
          0.08,
          Math.min(
            1,
            (el.clientWidth - 20) / layout.width,
            (el.clientHeight - 20) / layout.height,
          ),
        ),
      );
      el.scrollLeft = 0;
      el.scrollTop = 0;
    }
  }
  function reset() {
    setExpanded(new Set([root]));
    setFocus(root);
    setScale(1);
  }
  return (
    <div className={wide ? "relation-graph graph-wide" : "relation-graph"}>
      <div className="graph-toolbar">
        <div>
          <b>关联图谱</b>
          <span>
            {nodes.length} 个节点 · {edges.length} 条关系
          </span>
        </div>
        <div className="graph-controls">
          <button aria-label="缩小图谱" onClick={() => zoom(1 / 1.2)}>
            −
          </button>
          <span>{Math.round(scale * 100)}%</span>
          <button aria-label="放大图谱" onClick={() => zoom(1.2)}>
            ＋
          </button>
          <button onClick={fit}>适应全图</button>
          <button onClick={() => setWide((v) => !v)}>
            {wide ? "退出大图" : "展开大图"}
          </button>
          <button onClick={reset}>收起分支</button>
        </div>
      </div>
      <div
        className="graph-scroll"
        ref={viewport}
        aria-busy={busy}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const el = viewport.current!;
          pan.current = {
            x: e.clientX,
            y: e.clientY,
            left: el.scrollLeft,
            top: el.scrollTop,
          };
          el.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const p = pan.current,
            el = viewport.current;
          if (p && el) {
            el.scrollLeft = p.left - e.clientX + p.x;
            el.scrollTop = p.top - e.clientY + p.y;
          }
        }}
        onPointerUp={() => (pan.current = null)}
        onPointerCancel={() => (pan.current = null)}
      >
        {busy && (
          <div className="graph-layout-status">正在重新排布节点与关系…</div>
        )}
        {error && <div className="graph-layout-status">{error}</div>}
        {layout && !error && (
          <svg
            className="graph-canvas"
            style={{
              width: layout.width * scale,
              height: layout.height * scale,
              opacity: busy ? 0.2 : 1,
            }}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            role="group"
            aria-label="可展开收起的关系图谱"
          >
            <defs>
              <marker
                id={marker}
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M0 0 L10 5 L0 10 Z" fill="#8eaaa0" />
              </marker>
            </defs>
            {edges.map((edge) => {
              const route = layout.routes[edge.id];
              if (!route) return null;
              const text = labels[edge.relation] || "关联",
                active = edge.source === focus || edge.target === focus;
              return (
                <g
                  key={edge.id}
                  className={active ? "graph-edge edge-focused" : "graph-edge"}
                >
                  <path
                    d={route.points
                      .map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`)
                      .join(" ")}
                    markerEnd={`url(#${marker})`}
                  />
                  <g className="graph-edge-label" data-edge-id={edge.id}>
                    <rect
                      x={route.label.x}
                      y={route.label.y}
                      width={route.labelWidth}
                      height={24}
                      rx={5}
                    />
                    <text
                      x={route.label.x + route.labelWidth / 2}
                      y={route.label.y + 16}
                      textAnchor="middle"
                    >
                      {text}
                    </text>
                  </g>
                  <title>
                    {entities.find((n) => n.id === edge.source)?.name} — {text}{" "}
                    → {entities.find((n) => n.id === edge.target)?.name}
                  </title>
                </g>
              );
            })}
            {nodes.map((node) => {
              const p = layout.positions[node.id];
              if (!p) return null;
              const style = STYLES[node.type] || STYLES.Building,
                isOpen = expanded.has(node.id),
                hidden = [...(adjacency.get(node.id) || [])].filter(
                  (id) => !shown.has(id),
                ).length,
                lines = node.name.match(/.{1,11}/g) || [];
              return (
                <g
                  key={node.id}
                  className="graph-node"
                  data-node-id={node.id}
                  transform={`translate(${p.x},${p.y})`}
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <title>
                    {node.name} · {style.label}
                  </title>
                  <g
                    role="button"
                    tabIndex={0}
                    aria-label={`选择图谱节点：${node.name}`}
                    onClick={() => setFocus(node.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setFocus(node.id);
                      }
                    }}
                  >
                    <rect
                      className="node-card"
                      x={-NODE_WIDTH / 2}
                      y={-NODE_HEIGHT / 2}
                      width={NODE_WIDTH}
                      height={NODE_HEIGHT}
                      rx={9}
                      fill="#fff"
                      stroke={focus === node.id ? "#ce9f46" : "#ccded5"}
                      strokeWidth={focus === node.id ? 2.5 : 1.2}
                    />
                    <rect
                      x={-NODE_WIDTH / 2}
                      y={-NODE_HEIGHT / 2 + 10}
                      width={4}
                      height={NODE_HEIGHT - 20}
                      rx={2}
                      fill={style.color}
                    />
                    <circle cx={-77} cy={-6} r={16} fill={style.color} />
                    <text
                      className="card-letter"
                      x={-77}
                      y={-1}
                      textAnchor="middle"
                    >
                      {style.letter}
                    </text>
                    <text className="card-name" x={-50} y={-20}>
                      {lines.slice(0, 3).map((line, i) => (
                        <tspan key={i} x={-50} dy={i ? 17 : 0}>
                          {i === 2 && lines.length > 3
                            ? line.slice(0, 10) + "…"
                            : line}
                        </tspan>
                      ))}
                    </text>
                    <text className="card-type" x={-50} y={38}>
                      {style.label}
                      {node.id === root ? " · 当前对象" : ""}
                    </text>
                  </g>
                  {(isOpen || hidden > 0) && (
                    <g
                      role="button"
                      tabIndex={0}
                      className="node-toggle"
                      aria-label={`${isOpen ? "收起" : "展开"}节点：${node.name}`}
                      onClick={() => toggle(node.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggle(node.id);
                        }
                      }}
                    >
                      <circle cx={92} cy={-43} r={11} />
                      <text x={92} y={-39} textAnchor="middle">
                        {isOpen ? "−" : "+"}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <div className="graph-inspector">
        <div>
          <b>{focused?.name}</b>
          <span>
            {focused && STYLES[focused.type]?.label} ·{" "}
            {focused?.id === root ? "当前对象" : "关联对象"}
          </span>
        </div>
        {focused && focused.id !== root && (
          <button onClick={() => onSelect(focused.id)}>查看对象详情 ↗</button>
        )}
      </div>
      <div className="graph-legend">
        {Object.entries(STYLES)
          .filter(([t]) => nodes.some((n) => n.type === t))
          .map(([t, s]) => (
            <span key={t}>
              <i style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
      </div>
      <p className="graph-help">
        展开或收起后自动重新平铺，名称与关系标签分别避让。拖动空白平移，滚轮缩放；可用“适应全图”查看整体连接。
      </p>
    </div>
  );
}

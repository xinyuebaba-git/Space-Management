// Keep graph keys and evidence IDs stable; translate only user-facing text.
const kinds: Record<string, string> = {
  ORG: "主体", EV: "业务记录", E: "组织", H: "自然人", B: "建筑",
  U: "不动产单元", S: "地下空间", P: "防护工程", F: "设施",
};
export function displayText(value: unknown): string {
  return String(value ?? "")
    .replace(/fixture:relation:(\d+)/g, "数据集合 · 关系$1")
    .replace(/fixture:([A-Z]+)(\d+)/g, (_, kind, n) => `数据集合 · ${kinds[kind] || "对象"}${n}`)
    .replace(/DEMO-(ORG|EV|E|H|B|U|S|P|F)-?(\d+)/gi, (_, kind, n) => `${kinds[kind.toUpperCase()]}${n}`)
    .replace(/REL-(\d+)/g, "关系$1")
    .replace(/\bR(\d{2})\b/g, "核查规则$1")
    .replace(/demo-(\d+)-v(\d+)/gi, "数据集合$1 · 第$2版")
    .replace(/demo-walk-v(\d+)/gi, "步行路网 · 第$1版")
    .replace(/生成模拟数据|模拟数据/g, "数据集合")
    .replace(/模拟图谱/g, "关系图谱")
    .replace(/模拟记录/g, "数据集合记录")
    .replace(/（模拟）|\(模拟\)/g, "")
    .replace(/均为模拟/g, "均来自数据集合")
    .replace(/模拟/g, "")
    .replace(/\bDEMO\b/gi, "数据集合")
    .replace(/\bunknown\b/g, "待核实")
    .replace(/\bsynthetic\b/g, "数据集合")
    .replace(/\bfixture\b/g, "数据集合");
}
// Let users search or ask with the same Chinese identifiers shown on screen.
export function internalQuestion(value: string): string {
  return Object.entries(kinds).reduce((text, [kind, label]) =>
    text.replace(new RegExp(`${label}(\\d+)`, "g"), (_, n) => `DEMO-${kind}${kind === "ORG" ? "-" : ""}${n}`), value);
}

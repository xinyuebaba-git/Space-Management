import ELK, { type ElkNode } from "elkjs/lib/elk.bundled.js";
export type GraphEntity = { id: string; name: string; type: string };
export type GraphRelation = {
  id: string;
  source: string;
  target: string;
  relation: string;
};
export type Point = { x: number; y: number };
export function visibleGraph(
  root: string,
  expanded: Set<string>,
  entities: GraphEntity[],
  relations: GraphRelation[],
) {
  const known = new Set(entities.map((e) => e.id));
  const visible = new Set<string>();
  if (!known.has(root)) return { nodes: [], edges: [] };
  visible.add(root);
  const queue = [root];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    if (!expanded.has(id)) continue;
    for (const edge of relations) {
      const other =
        edge.source === id
          ? edge.target
          : edge.target === id
            ? edge.source
            : null;
      if (other && known.has(other) && !visible.has(other)) {
        visible.add(other);
        queue.push(other);
      }
    }
  }
  return {
    nodes: entities.filter((e) => visible.has(e.id)),
    edges: relations.filter(
      (e) => visible.has(e.source) && visible.has(e.target),
    ),
  };
}
export const NODE_WIDTH = 210;
export const NODE_HEIGHT = 106;
export type GraphLayout = {
  positions: Record<string, Point>;
  width: number;
  height: number;
  routes: Record<string, { points: Point[]; label: Point; labelWidth: number }>;
};
export async function layoutGraph(
  nodes: GraphEntity[],
  edges: GraphRelation[],
  root: string,
  labels: Record<string, string> = {},
): Promise<GraphLayout> {
  if (!nodes.length)
    return { positions: {}, width: 400, height: 300, routes: {} };
  // Use distance from the selected root for visual direction; preserve semantic arrows below.
  const depth = new Map<string, number>([[root, 0]]),
    queue = [root];
  for (let i = 0; i < queue.length; i++)
    for (const e of edges) {
      const id = queue[i],
        other = e.source === id ? e.target : e.target === id ? e.source : null;
      if (other && !depth.has(other)) {
        depth.set(other, depth.get(id)! + 1);
        queue.push(other);
      }
    }
  const reversed = new Set(
    edges
      .filter(
        (e) =>
          (depth.get(e.source) || 0) > (depth.get(e.target) || 0) ||
          ((depth.get(e.source) || 0) === (depth.get(e.target) || 0) &&
            e.source > e.target),
      )
      .map((e) => e.id),
  );
  const elk = new ELK();
  const graph: ElkNode = await elk.layout({
    id: root,
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.padding": "[top=45,left=45,bottom=45,right=45]",
      "elk.spacing.nodeNode": "65",
      "elk.spacing.edgeNode": "28",
      "elk.spacing.edgeEdge": "24",
      "elk.layered.spacing.nodeNodeBetweenLayers": "85",
      "elk.layered.spacing.edgeNodeBetweenLayers": "35",
      "elk.layered.spacing.edgeEdgeBetweenLayers": "24",
      "elk.spacing.labelNode": "22",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.randomSeed": "42",
    },
    children: nodes.map((n) => ({
      id: n.id,
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
    })),
    edges: edges.map((e) => ({
      id: e.id,
      sources: [reversed.has(e.id) ? e.target : e.source],
      targets: [reversed.has(e.id) ? e.source : e.target],
      labels: [
        {
          text: labels[e.relation] || "关联",
          width: Math.max(56, (labels[e.relation] || "关联").length * 13 + 18),
          height: 24,
        },
      ],
    })),
  });
  const positions: Record<string, Point> = {},
    routes: GraphLayout["routes"] = {};
  for (const n of graph.children || [])
    positions[n.id] = {
      x: (n.x || 0) + NODE_WIDTH / 2,
      y: (n.y || 0) + NODE_HEIGHT / 2,
    };
  for (const e of graph.edges || []) {
    const section = e.sections?.[0],
      label = e.labels?.[0];
    if (!section) continue;
    const points = [
      section.startPoint,
      ...(section.bendPoints || []),
      section.endPoint,
    ];
    if (reversed.has(e.id)) points.reverse();
    routes[e.id] = {
      points,
      label: { x: label?.x || 0, y: label?.y || 0 },
      labelWidth: label?.width || 56,
    };
  }
  return {
    positions,
    width: graph.width || 400,
    height: graph.height || 300,
    routes,
  };
}

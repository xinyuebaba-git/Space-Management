import * as T from "three";
export type SceneEntity = {
  id: string;
  name: string;
  type: string;
  geometry: {
    position: [number, number, number];
    size: [number, number, number];
  };
  楼层?: number;
};
const stone = "#d8d9d2",
  glass = "#568795";
export function box(
  parent: T.Object3D,
  size: number[],
  pos: number[],
  color: string,
  opacity = 1,
) {
  const m = new T.Mesh(
    new T.BoxGeometry(...(size as [number, number, number])),
    new T.MeshStandardMaterial({
      color,
      roughness: 0.7,
      metalness: color === glass ? 0.35 : 0.08,
      transparent: opacity < 1,
      opacity,
    }),
  );
  m.position.set(...(pos as [number, number, number]));
  parent.add(m);
  return m;
}
function repeated(
  parent: T.Object3D,
  items: { size: number[]; pos: number[] }[],
  color: string,
) {
  if (!items.length) return;
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    new T.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.22 }),
    items.length,
  );
  const dummy = new T.Object3D();
  items.forEach((x, i) => {
    dummy.position.set(...(x.pos as [number, number, number]));
    dummy.scale.set(...(x.size as [number, number, number]));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  parent.add(mesh);
  return mesh;
}
export function building(e: SceneEntity) {
  const root = new T.Group(),
    details = new T.Group();
  const [w, h, d] = e.geometry.size;
  const floor = e.楼层 || Math.round(h / 3);
  const k = Number(e.id.slice(-2));
  const palette = [
    ["#cbd6d8", "#447e92"],
    ["#eadfcb", "#698a91"],
    ["#b4cbd2", "#39798d"],
    ["#e5e1d5", "#668c92"],
    ["#9bafb8", "#396478"],
    ["#ead6c6", "#7d9594"],
    ["#cdb39e", "#66808b"],
    ["#d8dfca", "#789f92"],
  ][k - 1] || [stone, glass];
  const mass = box(root, [w, h, d], [0, 0, 0], palette[0]);
  root.add(details);
  root.position.set(...e.geometry.position);
  const bottom = -h / 2;
  // Podium, floor slabs and façade mullions define the scale of the building.
  box(details, [w + 2, 0.7, d + 2], [0, bottom + 0.35, 0], "#c5cbc6");
  const bands = [];
  for (let f = 1; f <= floor; f++) {
    const y = bottom + f * 3;
    bands.push({ size: [w + 0.18, 0.16, d + 0.18], pos: [0, y, 0] });
  }
  repeated(details, bands, k === 1 || k === 5 ? "#dce3e3" : "#f0eadf");
  const panes = [];
  const columns = k === 1 || k === 5 ? 7 : k === 4 ? 4 : 5;
  const rows = Math.max(3, Math.round(d / 3));
  for (let f = 1; f < floor; f++) {
    const y = bottom + f * 3 + 1.4;
    for (let c = 0; c < columns; c++) {
      const x = -w / 2 + ((c + 0.5) * w) / columns;
      for (const side of [-1, 1])
        panes.push({
          size: [(w / columns) * 0.68, 1.8, 0.13],
          pos: [x, y, side * (d / 2 + 0.07)],
        });
    }
    for (let c = 0; c < rows; c++) {
      const z = -d / 2 + ((c + 0.5) * d) / rows;
      for (const side of [-1, 1])
        panes.push({
          size: [0.13, 1.8, (d / rows) * 0.65],
          pos: [side * (w / 2 + 0.07), y, z],
        });
    }
  }
  repeated(details, panes, palette[1]);
  // Realistic ground-floor glazing and a legible entrance with canopy and steps.
  for (let c = -1; c <= 1; c++)
    box(
      details,
      [2.4, 2.6, 0.16],
      [c * 2.7, bottom + 1.5, d / 2 + 0.12],
      palette[1],
    );
  box(
    details,
    [9, 0.3, 3.2],
    [0, bottom + 3.3, d / 2 + 1.2],
    k === 2 ? "#b69a7b" : "#b7c9ce",
  );
  for (const x of [-3.9, 3.9])
    box(details, [0.25, 3.1, 0.25], [x, bottom + 1.6, d / 2 + 2.3], "#b9c6c6");
  for (let step = 0; step < 3; step++)
    box(
      details,
      [9 + step * 0.6, 0.18, 1.2],
      [0, bottom + 0.3 - step * 0.09, d / 2 + 2.6 + step * 0.35],
      "#c2c8c5",
    );
  // A different silhouette for every major building type.
  if (k === 1) {
    for (const x of [-w / 2, w / 2])
      box(details, [0.7, h, 0.4], [x, 0, d / 2 + 0.3], "#f2eee2");
    box(details, [w * 0.8, 2.1, d * 0.68], [0, h / 2 + 1, 0], "#b0c6cf");
    for (let i = 0; i < 5; i++)
      box(
        details,
        [0.18, h, 0.25],
        [-w / 2 + (i * w) / 4, 0, d / 2 + 0.2],
        "#bdd6dc",
      );
  }
  if (k === 2 || k === 6) {
    const balconies = [];
    for (let f = 1; f < floor; f++)
      for (const x of [-w * 0.29, w * 0.29]) {
        balconies.push({
          size: [4, 0.18, 1.4],
          pos: [x, bottom + f * 3 + 0.3, d / 2 + 0.7],
        });
        balconies.push({
          size: [4, 0.8, 0.12],
          pos: [x, bottom + f * 3 + 0.8, d / 2 + 1.35],
        });
      }
    repeated(details, balconies, k === 2 ? "#f5eee0" : "#f2e3d6");
    box(
      details,
      [w + 0.7, 1.2, d + 0.7],
      [0, h / 2 + 0.5, 0],
      k === 2 ? "#b9a48a" : "#b17e6b",
    );
  }
  if (k === 3) {
    box(details, [w * 0.72, 3, d * 0.75], [0, h / 2 + 1.5, 0], "#aac3cd");
    box(details, [w * 0.42, 2, d * 0.5], [0, h / 2 + 4, 0], "#6d98a6");
    for (const x of [-w * 0.33, 0, w * 0.33])
      box(details, [0.6, h, 0.5], [x, 0, d / 2 + 0.25], "#dce9e9");
  }
  if (k === 4) {
    box(details, [w + 2, 0.8, d + 2], [0, h / 2 + 0.3, 0], "#c9c4b5");
    for (let c = 0; c < 6; c++)
      box(
        details,
        [0.6, 5, 0.6],
        [-w / 2 + 1.8 + (c * (w - 3.6)) / 5, bottom + 2.5, d / 2 + 1.5],
        "#eee7d9",
      );
    box(details, [w + 2, 0.5, 3], [0, bottom + 5, d / 2 + 1], "#e0d9cb");
  }
  if (k === 5) {
    for (const x of [-w * 0.35, w * 0.35])
      box(details, [1.2, h + 2, 0.5], [x, 1, d / 2 + 0.25], "#d0c6ac");
    box(details, [w * 0.6, 3, d * 0.55], [0, h / 2 + 1.5, 0], "#6a8b9a");
  }
  if (k === 7) {
    box(details, [w * 0.82, 0.35, d * 0.82], [0, h / 2 + 0.25, 0], "#879f76");
    for (const x of [-6, 6])
      box(details, [3, 0.8, 4], [x, h / 2 + 0.7, 0], "#b6c3a6");
    box(details, [w * 0.45, 2, d * 0.35], [0, h / 2 + 1, 4], "#d1c4b4");
  }
  if (k === 8) {
    box(details, [w + 1, 1, d + 1], [0, h / 2 + 0.4, 0], "#8aa594");
    box(details, [10, 0.5, 3.8], [0, bottom + 3.6, d / 2 + 1.7], "#c2a981");
    box(details, [3, 2.7, 0.2], [-7, bottom + 1.5, d / 2 + 0.12], "#a4beb6");
  }
  const outline = new T.LineSegments(
    new T.EdgesGeometry(new T.BoxGeometry(w + 0.7, h + 0.7, d + 0.7)),
    new T.LineBasicMaterial({
      color: "#d49a31",
      transparent: true,
      opacity: 0.95,
    }),
  );
  root.add(outline);
  outline.visible = false;
  return { root, mass, details, outline };
}
export function undergroundSpace(
  e: SceneEntity,
  entrance?: {
    ground: [number, number, number];
    inside: [number, number, number];
  },
) {
  const root = new T.Group();
  const [w, h, d] = e.geometry.size;
  root.position.set(...e.geometry.position);
  const floor = -h / 2;
  const slab = box(root, [w, 0.65, d], [0, floor, 0], "#d7ded7");
  const zone = box(
    root,
    [w * 0.78, 0.1, d * 0.66],
    [0, floor + 0.4, 0],
    "#79b7a4",
    0.8,
  );
  // Open-top cutaway: low walls, concrete pillars, parking bays and protected zone.
  for (const x of [-w / 2, w / 2])
    box(root, [0.4, h, d], [x, 0, 0], "#72a898", 0.45);
  for (const z of [-d / 2, d / 2])
    box(root, [w, h, 0.35], [0, 0, z], "#90b7aa", 0.3);
  for (let x = -w / 2 + 4; x < w / 2 - 2; x += 8)
    for (const z of [-d * 0.32, d * 0.32]) {
      box(root, [0.55, h, 0.55], [x, 0, z], "#afbeb6");
      box(root, [0.64, 0.4, 0.64], [x, floor + 0.7, z], "#e1b85f");
    }
  const markings = [];
  for (let x = -w / 2 + 3; x < w / 2 - 2; x += 4)
    for (const z of [-d * 0.31, d * 0.31])
      markings.push({ size: [0.1, 0.04, 5], pos: [x, floor + 0.42, z] });
  repeated(root, markings, "#ecf0d7");
  // The shelter stair follows the exact same coordinates as the walking graph.
  if (entrance) {
    const ground = new T.Vector3(...entrance.ground).sub(root.position);
    const inside = new T.Vector3(...entrance.inside).sub(root.position);
    for (let i = 0; i <= 18; i++) {
      const point = ground.clone().lerp(inside, i / 18);
      box(
        root,
        [2.8, 0.35, 0.55],
        [point.x, point.y - 0.45, point.z],
        "#c4cfc8",
      );
    }
    box(root, [3.6, 0.3, 2.8], [ground.x, ground.y + 3, ground.z], "#347d71");
    for (const dx of [-1.5, 1.5])
      box(
        root,
        [0.15, 3, 0.15],
        [ground.x + dx, ground.y + 1.4, ground.z],
        "#347d71",
      );
  } else {
    // Ordinary basement: conceptual stairs, outside the shelter routing network.
    const entranceX = w / 2 - 3;
    for (let i = 0; i < 8; i++)
      box(
        root,
        [2.2, 0.3, 1],
        [entranceX, floor + 0.3 + i * 0.65, -d / 2 + 1 + i * 0.6],
        "#c5cfc6",
      );
    const ramp = box(
      root,
      [4, 0.28, 11],
      [-w / 2 + 3, 0, d / 2 - 3],
      "#a7b9ae",
    );
    ramp.rotation.x = -0.42;
    box(
      root,
      [4.6, 0.35, 3.5],
      [entranceX, h / 2 + 0.3, -d / 2 + 2],
      "#347d71",
    );
  }
  const edges = new T.LineSegments(
    new T.EdgesGeometry(new T.BoxGeometry(w + 0.3, h + 0.3, d + 0.3)),
    new T.LineBasicMaterial({
      color: "#4a9c88",
      transparent: true,
      opacity: 0.8,
    }),
  );
  root.add(edges);
  const outline = new T.LineSegments(
    new T.EdgesGeometry(new T.BoxGeometry(w + 0.8, h + 0.8, d + 0.8)),
    new T.LineBasicMaterial({ color: "#d89828" }),
  );
  root.add(outline);
  outline.visible = false;
  return { root, mass: slab, zone, details: root, outline };
}

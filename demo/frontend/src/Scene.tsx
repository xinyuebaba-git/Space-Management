import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  building,
  undergroundSpace,
  box,
  type SceneEntity,
} from "./sceneModels";
import { disposeGroup, drawRoute, walkingSurface } from "./routeModels";
import type { Point3, ShelterResult, WalkingNetwork } from "./routingTypes";
type Props = {
  objects: SceneEntity[];
  selected: string;
  highlight: string[];
  underground: boolean;
  reset: number;
  onSelect: (id: string) => void;
  network: WalkingNetwork;
  routeMode: boolean;
  route: ShelterResult | null;
};
function opacity(object: T.Object3D, factor: number) {
  object.traverse((o) => {
    if (!(o instanceof T.Mesh || o instanceof T.Line)) return;
    for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
      mat.userData.baseOpacity ??= mat.opacity;
      mat.userData.baseTransparent ??= mat.transparent;
      mat.userData.baseDepthWrite ??= mat.depthWrite;
      mat.opacity = mat.userData.baseOpacity * factor;
      const transparent = factor < 1 || mat.userData.baseTransparent;
      if (mat.transparent !== transparent) {
        mat.transparent = transparent;
        mat.needsUpdate = true;
      }
      mat.depthWrite = factor < 1 ? false : mat.userData.baseDepthWrite;
    }
  });
}
export default function Scene({
  objects,
  selected,
  highlight,
  underground,
  reset,
  onSelect,
  network,
  routeMode,
  route,
}: Props) {
  const host = useRef<HTMLDivElement>(null),
    api = useRef<any>(null),
    select = useRef(onSelect);
  select.current = onSelect;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!host.current || !objects.length) return;
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({ antialias: true });
    } catch {
      setFailed(true);
      return;
    }
    const el = host.current,
      scene = new T.Scene();
    scene.background = new T.Color("#edf2f4");
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.3;
    el.appendChild(renderer.domElement);
    const camera = new T.PerspectiveCamera(42, 1, 0.1, 1000);
    camera.position.set(170, 145, 190);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(5, 10, 0);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI * 0.68;
    controls.minDistance = 30;
    controls.maxDistance = 420;
    scene.add(new T.HemisphereLight("#ffffff", "#a0afa8", 2.7));
    const sun = new T.DirectionalLight("#fff1d9", 3.2);
    sun.position.set(60, 140, 90);
    scene.add(sun);
    const surface = new T.Group();
    scene.add(surface);
    box(surface, [230, 0.4, 150], [3, -0.65, 0], "#dde3d8");
    const grid = new T.GridHelper(230, 23, "#c3cfc7", "#d1dbd2");
    grid.position.y = -0.4;
    surface.add(grid);
    box(surface, [222, 0.1, 11], [0, -0.36, 0], "#a3b2b5");
    for (let x = -105; x < 108; x += 9)
      box(surface, [4, 0.03, 0.18], [x, -0.28, 0], "#f0e8cf");
    for (let x = -3; x <= 3; x++)
      box(surface, [0.6, 0.04, 8], [x * 1.2, -0.26, 1], "#ecede5");
    for (const z of [-7, 7])
      box(surface, [222, 0.12, 1.5], [0, -0.25, z], "#c7cec7");
    const groundNodes = new Map(
      network.nodes.map((n) => [n.id, new T.Vector3(...n.position)]),
    );
    for (let x = -95; x <= 95; x += 13)
      for (const z of [-12, 12]) {
        const treePoint = new T.Vector3(x, 0.18, z);
        if (
          network.edges.some(
            (edge) =>
              edge.kind !== "stairs" &&
              new T.Line3(
                groundNodes.get(edge.source)!,
                groundNodes.get(edge.target)!,
              )
                .closestPointToPoint(treePoint, true, new T.Vector3())
                .distanceTo(treePoint) < 3,
          )
        )
          continue;
        box(surface, [0.4, 2.5, 0.4], [x, 1, z], "#a5997e");
        const tree = new T.Mesh(
          new T.IcosahedronGeometry(1.8, 1),
          new T.MeshStandardMaterial({ color: "#8fa98b", roughness: 1 }),
        );
        tree.position.set(x, 3, z);
        surface.add(tree);
      }
    const walkways = walkingSurface(network);
    scene.add(walkways);
    const byNode = new Map(network.nodes.map((n) => [n.id, n]));
    const models = objects.map((e) => {
      const shelter = network.shelters.find((s) => s.space_id === e.id);
      const entry = shelter
        ? {
            ground: byNode.get(shelter.entrance_node_id)!.position,
            inside: byNode.get(shelter.arrival_node_id)!.position,
          }
        : undefined;
      const model =
        e.type === "Building" ? building(e) : undergroundSpace(e, entry);
      model.root.userData = { id: e.id, type: e.type };
      scene.add(model.root);
      const label = document.createElement("button");
      label.className = "model-label";
      label.textContent = e.name;
      label.title = e.name;
      label.onclick = () => select.current(e.id);
      el.appendChild(label);
      return { ...model, e, label };
    });
    const routeGroup = new T.Group();
    scene.add(routeGroup);
    const routeLabels: { position: Point3; el: HTMLSpanElement }[] = [];
    const fitRoute = () => {
      const r: ShelterResult | null = api.current?.route;
      if (!r?.route) return;
      const bounds = new T.Box3().setFromPoints(
        r.route.points.map((p) => new T.Vector3(...p)),
      );
      const source = models.find((m) => m.e.id === r.building_id);
      if (source)
        bounds.expandByPoint(
          source.root.position
            .clone()
            .add(new T.Vector3(0, source.e.geometry.size[1] / 2, 0)),
        );
      const center = bounds.getCenter(new T.Vector3());
      const radius = Math.max(
        28,
        bounds.getSize(new T.Vector3()).length() / 2 + 14,
      );
      const vertical = T.MathUtils.degToRad(camera.fov / 2);
      const horizontal = Math.atan(Math.tan(vertical) * camera.aspect);
      const distance = radius / Math.sin(Math.min(vertical, horizontal));
      controls.target.copy(center);
      camera.position
        .copy(center)
        .add(new T.Vector3(0.85, 0.85, 1).normalize().multiplyScalar(distance));
    };
    const ray = new T.Raycaster();
    let down = [0, 0];
    const onDown = (e: PointerEvent) => {
      down = [e.clientX, e.clientY];
    };
    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(
        new T.Vector2(
          ((e.clientX - r.left) / r.width) * 2 - 1,
          -((e.clientY - r.top) / r.height) * 2 + 1,
        ),
        camera,
      );
      const hits = ray.intersectObjects(
        models
          .filter(
            (m) =>
              m.root.visible &&
              (api.current?.routeMode
                ? m.e.type === "Building"
                : !api.current?.underground || m.e.type !== "Building"),
          )
          .map((m) => m.root),
        true,
      );
      for (const hit of hits) {
        if (!(hit.object instanceof T.Mesh)) continue;
        let o: T.Object3D | null = hit.object;
        while (o && !o.userData.id) o = o.parent;
        if (o?.userData.id) {
          select.current(o.userData.id);
          break;
        }
      }
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);
    const observer = new ResizeObserver(() => {
      const w = el.clientWidth,
        h = el.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (api.current?.route) fitRoute();
    });
    observer.observe(el);
    let frame = 0;
    const v = new T.Vector3();
    const project = (position: T.Vector3, label: HTMLElement) => {
      v.copy(position).project(camera);
      const show = Math.abs(v.x) < 0.98 && Math.abs(v.y) < 0.95 && v.z < 1;
      label.style.display = show ? "block" : "none";
      label.style.left = `${(v.x * 0.5 + 0.5) * el.clientWidth}px`;
      label.style.top = `${(-v.y * 0.5 + 0.5) * el.clientHeight}px`;
      return show;
    };
    const animate = () => {
      frame = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
      const placed: { x: number; y: number; w: number; h: number }[] = [];
      for (const m of models) {
        const below = m.e.type !== "Building";
        // Route annotations name the target; omit its duplicate space label.
        if (!m.root.visible || (api.current?.routeMode && below)) {
          m.label.style.display = "none";
          continue;
        }
        const p = m.root.position.clone();
        p.y += m.e.geometry.size[1] / 2 + (below ? 3 : 4);
        if (!project(p, m.label)) continue;
        const w = m.label.offsetWidth,
          h = m.label.offsetHeight,
          x = parseFloat(m.label.style.left);
        let y = parseFloat(m.label.style.top);
        for (
          let attempt = 0;
          attempt < 10 &&
          placed.some(
            (r) =>
              Math.abs(x - r.x) < (w + r.w) / 2 + 4 &&
              Math.abs(y - r.y) < (h + r.h) / 2 + 4,
          );
          attempt++
        )
          y -= h + 5;
        y = Math.max(h + 8, y);
        m.label.style.top = `${y}px`;
        placed.push({ x, y, w, h });
      }
      for (const label of routeLabels)
        project(
          new T.Vector3(...label.position).add(new T.Vector3(0, 1.8, 0)),
          label.el,
        );
    };
    api.current = {
      models,
      camera,
      controls,
      surface,
      walkways,
      routeGroup,
      routeLabels,
      fitRoute,
      route: null,
      underground: false,
      routeMode: false,
    };
    animate();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      models.forEach((m) => m.label.remove());
      routeLabels.forEach((l) => l.el.remove());
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      scene.traverse((o: any) => {
        o.geometry?.dispose();
        const mats = o.material
          ? Array.isArray(o.material)
            ? o.material
            : [o.material]
          : [];
        mats.forEach((m: any) => {
          m.map?.dispose();
          m.dispose();
        });
      });
      renderer.dispose();
      renderer.domElement.remove();
      api.current = null;
    };
  }, [objects, network]);
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    const changed = a.underground !== underground;
    a.underground = underground;
    a.routeMode = routeMode;
    // Preserve actual vertical coordinates; fade the ground rather than moving the basement.
    opacity(a.surface, underground ? 0.11 : 1);
    opacity(a.walkways, underground ? 0.5 : 1);
    for (const m of a.models) {
      const below = m.e.type !== "Building";
      m.root.visible = !below || underground;
      if (below)
        opacity(m.root, routeMode && !highlight.includes(m.e.id) ? 0.25 : 1);
      m.root.position.y = m.e.geometry.position[1];
      m.outline.visible =
        underground || m.e.id === selected || highlight.includes(m.e.id);
      m.outline.material.color.set(m.e.id === selected ? "#c58a29" : "#429b89");
      m.label.classList.toggle("model-label-selected", m.e.id === selected);
      if (!below) {
        m.mass.visible = true;
        m.details.visible = true;
        opacity(m.mass, underground ? (m.e.id === selected ? 0.12 : 0.055) : 1);
        opacity(
          m.details,
          underground ? (m.e.id === selected ? 0.3 : 0.15) : 1,
        );
        m.outline.material.opacity = underground
          ? m.e.id === selected
            ? 0.8
            : 0.26
          : 1;
      }
    }
    if (changed && !routeMode) {
      a.controls.target.set(5, underground ? 0 : 10, 0);
      a.camera.position.set(140, 110, 165);
    }
  }, [selected, highlight, underground, routeMode, objects, network]);
  useEffect(() => {
    const a = api.current;
    if (!a || routeMode) return;
    const m = a.models.find((x: any) => x.e.id === selected);
    if (m) {
      a.controls.target.copy(m.root.position);
      const distance = Math.max(
        85,
        m.e.geometry.size[1] * 1.85,
        m.e.geometry.size[0] * 1.8,
      );
      a.camera.position
        .copy(m.root.position)
        .add(new T.Vector3(distance * 0.85, distance * 0.85, distance));
    }
  }, [selected, objects, network, routeMode]);
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    disposeGroup(a.routeGroup);
    a.routeLabels.forEach((l: any) => l.el.remove());
    a.routeLabels.length = 0;
    a.route = routeMode ? route : null;
    if (a.route?.route && a.route.selected) {
      drawRoute(a.routeGroup, a.route);
      const labels: [Point3, string, string][] = [
        [route!.start_position, "起点 · 建筑入口", "start"],
        [route!.selected!.entrance_position, "工程入口 · 转入地下", "entrance"],
        [route!.selected!.arrival_position, "终点 · 地下避难空间", "arrival"],
      ];
      for (const [position, text, kind] of labels) {
        const label = document.createElement("span");
        label.className = `route-marker route-marker-${kind}`;
        label.textContent = text;
        host.current!.appendChild(label);
        a.routeLabels.push({ position, el: label });
      }
      a.fitRoute();
    }
  }, [route, routeMode, objects, network]);
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    if (a.route) a.fitRoute();
    else {
      a.camera.position.set(170, 145, 190);
      a.controls.target.set(5, a.underground ? 0 : 10, 0);
    }
  }, [reset]);
  return (
    <div
      ref={host}
      className="canvas"
      data-xray={underground}
      data-route-building={routeMode ? route?.building_id : undefined}
    >
      {failed && (
        <div className="empty">
          当前浏览器无法启用 WebGL，仍可使用左侧列表与详情查询。
        </div>
      )}
      {underground && (
        <div className="cutaway-note">
          <b>地上地下透视</b>
          <span>建筑半透明 · 地下保持原位</span>
          <small>
            {routeMode
              ? "橙色为地面路线，蓝色为地下楼梯段"
              : "模拟出入口与地下内部结构"}
          </small>
        </div>
      )}
    </div>
  );
}

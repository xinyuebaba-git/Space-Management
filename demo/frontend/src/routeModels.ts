import * as T from "three";
import type { Point3, ShelterResult, WalkingNetwork } from "./routingTypes";

export function disposeGroup(group: T.Group) {
  group.traverse((o) => {
    if (o instanceof T.Mesh || o instanceof T.Line) {
      o.geometry.dispose();
      for (const material of Array.isArray(o.material)
        ? o.material
        : [o.material])
        material.dispose();
    }
  });
  group.clear();
}

export function walkingSurface(network: WalkingNetwork) {
  const group = new T.Group();
  const nodes = new Map(network.nodes.map((n) => [n.id, n]));
  for (const edge of network.edges) {
    if (!edge.accessible || edge.kind === "stairs") continue;
    const from = new T.Vector3(...nodes.get(edge.source)!.position);
    const to = new T.Vector3(...nodes.get(edge.target)!.position);
    const strip = new T.Mesh(
      new T.BoxGeometry(
        edge.kind === "crossing" ? 2.5 : 1.8,
        0.07,
        from.distanceTo(to),
      ),
      new T.MeshStandardMaterial({
        color: edge.kind === "crossing" ? "#e8e3c5" : "#aabdb4",
        roughness: 1,
      }),
    );
    strip.position.copy(from).add(to).multiplyScalar(0.5);
    strip.position.y = -0.1;
    strip.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
    group.add(strip);
  }
  return group;
}

export function drawRoute(group: T.Group, result: ShelterResult) {
  if (!result.route) return;
  for (const segment of result.route.segments) {
    const from = new T.Vector3(...segment.points[0]);
    const to = new T.Vector3(...segment.points[1]);
    const length = from.distanceTo(to);
    if (!length) continue;
    const direction = to.clone().sub(from).normalize();
    const color = segment.kind === "stairs" ? "#397fc8" : "#df7b26";
    const curve = new T.LineCurve3(from, to);
    // Depth test is disabled intentionally: the route remains legible through
    // transparent buildings while retaining its actual world coordinates.
    const tube = new T.Mesh(
      new T.TubeGeometry(curve, 1, 0.48, 8, false),
      new T.MeshBasicMaterial({
        color,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    tube.renderOrder = 20;
    group.add(tube);
    for (
      let distance = Math.min(3, length / 2);
      distance < length - 0.7;
      distance += 8
    ) {
      const arrow = new T.Mesh(
        new T.ConeGeometry(1.05, 2.5, 3),
        new T.MeshBasicMaterial({
          color,
          transparent: true,
          depthTest: false,
          depthWrite: false,
        }),
      );
      arrow.position.copy(from).addScaledVector(direction, distance);
      arrow.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), direction);
      arrow.renderOrder = 21;
      group.add(arrow);
    }
  }
  const positions: [Point3, string][] = [
    [result.start_position, "#197b70"],
    [result.selected!.entrance_position, "#df7b26"],
    [result.selected!.arrival_position, "#397fc8"],
  ];
  for (const [position, color] of positions) {
    const marker = new T.Mesh(
      new T.SphereGeometry(1.25, 16, 12),
      new T.MeshBasicMaterial({
        color,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    marker.position.set(...position);
    marker.renderOrder = 22;
    group.add(marker);
    const ring = new T.Mesh(
      new T.TorusGeometry(2.2, 0.22, 8, 32),
      new T.MeshBasicMaterial({
        color,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    ring.position.copy(marker.position);
    ring.rotation.x = Math.PI / 2;
    ring.renderOrder = 22;
    group.add(ring);
  }
}

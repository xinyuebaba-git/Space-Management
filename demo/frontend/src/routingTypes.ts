export type Point3 = [number, number, number];
export type WalkingNetwork = {
  version: string;
  nodes: { id: string; position: Point3; kind: string; entity_id?: string }[];
  edges: {
    id: string;
    source: string;
    target: string;
    kind: string;
    accessible: boolean;
  }[];
  shelters: {
    engineering_id: string;
    space_id: string;
    entrance_node_id: string;
    arrival_node_id: string;
  }[];
};
export type Shelter = {
  engineering_id: string;
  space_id: string;
  name: string;
  space_name: string;
  reachable: boolean;
  distance_m: number | null;
  underground_distance_m: number | null;
  entrance_position: Point3;
  arrival_position: Point3;
};
export type ShelterResult = {
  status: "ok" | "no_reachable_shelter";
  building_id: string;
  building_name: string;
  start_position: Point3;
  selected: Shelter | null;
  candidates: Shelter[];
  route: {
    points: Point3[];
    segments: { kind: string; points: Point3[] }[];
    distance_m: number;
  } | null;
  findings: {
    entity_id: string;
    entity_name: string;
    text: string;
    rule_id: string;
  }[];
  notices: string[];
  network_version: string;
};

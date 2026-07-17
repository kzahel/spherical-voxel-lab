import { Color, Vector3 } from "three";
import {
  angularDistance,
  mapSphereToLocal,
  sphericalQuadArea,
  type TangentFrame,
} from "./math";
import type { RegionalCellRef } from "./regional-world";

export interface PlacedFeature {
  id: number;
  blockId: string;
  regionId: string;
  localX: number;
  localY: number;
  localZ: number;
  center: Vector3;
  xAxis: Vector3;
  zAxis: Vector3;
  color: Color;
}

export interface TerrainSample {
  height: number;
  material: "grass" | "sand" | "water" | "rock" | "snow";
  color: Color;
}

export interface CellSample {
  gridX: number;
  gridZ: number;
  direction: Vector3;
  corners: readonly Vector3[];
  areaRatio: number;
  terrain: TerrainSample;
  owner: RegionalCellRef;
  feature: PlacedFeature | null;
  canonicalFace: number;
  changed: boolean;
  stateChanged: boolean;
  drift: number;
  protected: boolean;
}

const MATERIAL_COLORS: Record<TerrainSample["material"], Color> = {
  grass: new Color("#68a85b"),
  sand: new Color("#c9ad68"),
  water: new Color("#3f7fb5"),
  rock: new Color("#777b80"),
  snow: new Color("#d9e4e8"),
};

const FEATURE_COLORS = ["#ffcc4d", "#f06595", "#845ef7", "#22b8cf", "#ff6b35", "#9cdb3b"];

const PHI = (1 + Math.sqrt(5)) / 2;
const ICOSAHEDRON_VERTICES = [
  [-1, PHI, 0],
  [1, PHI, 0],
  [-1, -PHI, 0],
  [1, -PHI, 0],
  [0, -1, PHI],
  [0, 1, PHI],
  [0, -1, -PHI],
  [0, 1, -PHI],
  [PHI, 0, -1],
  [PHI, 0, 1],
  [-PHI, 0, -1],
  [-PHI, 0, 1],
].map(([x, y, z]) => new Vector3(x, y, z).normalize());

const ICOSAHEDRON_FACES = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
] as const;

const FACE_CENTERS = ICOSAHEDRON_FACES.map(([a, b, c]) =>
  ICOSAHEDRON_VERTICES[a]!.clone().add(ICOSAHEDRON_VERTICES[b]!).add(ICOSAHEDRON_VERTICES[c]!).normalize(),
);

export function canonicalFace(direction: Vector3): number {
  let best = 0;
  let bestDot = -Infinity;
  FACE_CENTERS.forEach((center, index) => {
    const score = center.dot(direction);
    if (score > bestDot) {
      bestDot = score;
      best = index;
    }
  });
  return best;
}

export function terrainAt(direction: Vector3, radius = 18): TerrainSample {
  const q = direction;
  const macro =
    0.78 * Math.sin(3.1 * q.x + 1.7 * q.z) +
    0.52 * Math.cos(4.3 * q.y - 2.2 * q.x) +
    0.28 * Math.sin(9 * (q.x * q.z + q.y));
  const physical =
    0.92 * Math.sin(radius * (0.013 * q.x + 0.19 * q.y + 0.07 * q.z)) +
    0.68 * Math.cos(radius * (-0.011 * q.x + 0.05 * q.y + 0.27 * q.z)) +
    0.42 * Math.sin(radius * (0.009 * q.x + 0.51 * q.y + 0.47 * q.z));
  const ridge = Math.abs(Math.sin(radius * (0.005 * q.x + 0.11 * q.y - 0.14 * q.z)));
  const moisture = macro + physical * 0.18;
  const latitude = Math.abs(q.z);
  const height = moisture < -0.62
    ? 1
    : Math.max(2, Math.min(8, 2 + Math.round(1.25 * macro + 1.05 * physical + 1.7 * ridge)));
  let material: TerrainSample["material"];
  if (moisture < -0.62) material = "water";
  else if (moisture < -0.34) material = "sand";
  else if (latitude > 0.82 || (latitude > 0.48 && height >= 7)) material = "snow";
  else if (height >= 6 || (ridge > 0.86 && height >= 5)) material = "rock";
  else material = "grass";
  return { height, material, color: MATERIAL_COLORS[material].clone() };
}

export function featureColor(id: number): Color {
  return new Color(FEATURE_COLORS[(id - 1) % FEATURE_COLORS.length]);
}

export function featureAt(
  direction: Vector3,
  features: readonly PlacedFeature[],
  radius: number,
): PlacedFeature | null {
  let match: PlacedFeature | null = null;
  let bestDistance = Infinity;
  for (const feature of features) {
    if (angularDistance(feature.center, direction) * radius > 0.9) continue;
    const frame: TangentFrame = {
      anchor: feature.center,
      east: feature.xAxis,
      north: feature.zAxis,
    };
    const local = mapSphereToLocal(frame, direction, radius, "exponential");
    if (Math.abs(local.x) <= 0.54 && Math.abs(local.z) <= 0.54) {
      const distance = Math.hypot(local.x, local.z);
      if (distance < bestDistance) {
        match = feature;
        bestDistance = distance;
      }
    }
  }
  return match;
}

export function cellAreaRatio(corners: readonly Vector3[], radius: number): number {
  return sphericalQuadArea(corners, radius);
}

export function directionKey(direction: Vector3, precision = 120): string {
  const face = canonicalFace(direction);
  return `${face}:${Math.round(direction.x * precision)}:${Math.round(direction.y * precision)}:${Math.round(direction.z * precision)}`;
}

export function featureImageCounts(cells: readonly CellSample[], features: readonly PlacedFeature[]): Map<number, number> {
  const counts = new Map(features.map((feature) => [feature.id, 0]));
  for (const cell of cells) {
    if (cell.feature) counts.set(cell.feature.id, (counts.get(cell.feature.id) ?? 0) + 1);
  }
  return counts;
}

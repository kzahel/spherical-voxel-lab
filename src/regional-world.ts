import { Vector3 } from "three";
import {
  clamp,
  makeFrame,
  mapSphereToLocal,
  tangentAxesAt,
  type TangentFrame,
} from "./math";

export interface RegionPhase {
  x: number;
  z: number;
}

export interface MaterializedRegion {
  id: string;
  face: CubeFaceId;
  tileU: number;
  tileV: number;
  divisions: number;
  anchor: Vector3;
  frame: TangentFrame;
  phase: RegionPhase;
}

export interface RegionalCellRef {
  columnId: string;
  regionId: string;
  localX: number;
  localZ: number;
  center: Vector3;
  xAxis: Vector3;
  zAxis: Vector3;
}

export type CubeFaceId = "px" | "nx" | "py" | "ny" | "pz" | "nz";

interface CubeFace {
  id: CubeFaceId;
  normal: Vector3;
  uAxis: Vector3;
  vAxis: Vector3;
}

const CUBE_FACES: readonly CubeFace[] = [
  { id: "px", normal: new Vector3(1, 0, 0), uAxis: new Vector3(0, 1, 0), vAxis: new Vector3(0, 0, 1) },
  { id: "nx", normal: new Vector3(-1, 0, 0), uAxis: new Vector3(0, -1, 0), vAxis: new Vector3(0, 0, 1) },
  { id: "py", normal: new Vector3(0, 1, 0), uAxis: new Vector3(-1, 0, 0), vAxis: new Vector3(0, 0, 1) },
  { id: "ny", normal: new Vector3(0, -1, 0), uAxis: new Vector3(1, 0, 0), vAxis: new Vector3(0, 0, 1) },
  { id: "pz", normal: new Vector3(0, 0, 1), uAxis: new Vector3(1, 0, 0), vAxis: new Vector3(0, 1, 0) },
  { id: "nz", normal: new Vector3(0, 0, -1), uAxis: new Vector3(-1, 0, 0), vAxis: new Vector3(0, 1, 0) },
] as const;

function faceById(id: CubeFaceId): CubeFace {
  const face = CUBE_FACES.find((candidate) => candidate.id === id);
  if (!face) throw new Error(`Unknown cube face ${id}`);
  return face;
}

function dominantFace(direction: Vector3): CubeFace {
  const q = direction.clone().normalize();
  return CUBE_FACES.reduce((best, candidate) =>
    candidate.normal.dot(q) > best.normal.dot(q) ? candidate : best,
  );
}

function oddDivisions(radius: number, targetRegionSpan: number): number {
  const faceLength = Math.PI * radius / 2;
  let divisions = Math.max(1, Math.round(faceLength / Math.max(1, targetRegionSpan)));
  if (divisions % 2 === 0) divisions += 1;
  return Math.min(1_999_999, divisions);
}

function tileCoordinate(value: number, divisions: number): number {
  const normalized = clamp((value + 1) / 2, 0, 1 - Number.EPSILON);
  return Math.floor(normalized * divisions);
}

function tileCenter(index: number, divisions: number): number {
  return -1 + ((index + 0.5) * 2) / divisions;
}

function parseRegionId(id: string): {
  face: CubeFaceId;
  divisions: number;
  tileU: number;
  tileV: number;
} {
  const [face, divisionsText, uText, vText] = id.split(":");
  if (!CUBE_FACES.some((candidate) => candidate.id === face)) throw new Error(`Invalid region id ${id}`);
  const divisions = Number(divisionsText);
  const tileU = Number(uText);
  const tileV = Number(vText);
  if (![divisions, tileU, tileV].every(Number.isInteger)) throw new Error(`Invalid region id ${id}`);
  return { face: face as CubeFaceId, divisions, tileU, tileV };
}

export function persistentBlockId(cell: RegionalCellRef, localY: number): string {
  return `${cell.regionId}:${cell.localX}:${Math.round(localY)}:${cell.localZ}`;
}

export function hashBlockIds(ids: readonly string[]): string {
  let hash = 2166136261;
  for (const character of [...ids].sort().join("|")) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * Lazy deterministic cube-map partition used only to choose frozen owner
 * regions. Player-facing geometry is still produced by a flat tangent chart.
 */
export class RegionalAtlasStore {
  readonly divisions: number;
  readonly regionLength: number;
  private readonly regions = new Map<string, MaterializedRegion>();

  constructor(
    readonly radius: number,
    readonly targetRegionSpan: number,
    readonly voxelSize = 1,
  ) {
    this.divisions = oddDivisions(radius, targetRegionSpan);
    this.regionLength = (Math.PI * radius) / (2 * this.divisions);
  }

  get materializedRegionCount(): number {
    return this.regions.size;
  }

  materializedRegions(): readonly MaterializedRegion[] {
    return [...this.regions.values()];
  }

  region(id: string): MaterializedRegion {
    const existing = this.regions.get(id);
    if (existing) return existing;
    const parsed = parseRegionId(id);
    return this.materialize(parsed.face, parsed.tileU, parsed.tileV, parsed.divisions);
  }

  regionForDirection(direction: Vector3): MaterializedRegion {
    const q = direction.clone().normalize();
    const face = dominantFace(q);
    const denominator = Math.max(1e-12, face.normal.dot(q));
    const u = face.uAxis.dot(q) / denominator;
    const v = face.vAxis.dot(q) / denominator;
    return this.materialize(
      face.id,
      tileCoordinate(u, this.divisions),
      tileCoordinate(v, this.divisions),
      this.divisions,
    );
  }

  resolve(direction: Vector3): RegionalCellRef {
    const region = this.regionForDirection(direction);
    const local = mapSphereToLocal(region.frame, direction, this.radius, "exponential");
    const localX = Math.round(local.x / this.voxelSize - region.phase.x);
    const localZ = Math.round(local.z / this.voxelSize - region.phase.z);
    return this.cell(region.id, localX, localZ);
  }

  cell(regionId: string, localX: number, localZ: number): RegionalCellRef {
    const region = this.region(regionId);
    const physicalX = (localX + region.phase.x) * this.voxelSize;
    const physicalZ = (localZ + region.phase.z) * this.voxelSize;
    const axes = tangentAxesAt(region.frame, physicalX, physicalZ, this.radius, "exponential");
    return {
      columnId: `${region.id}:${localX}:${localZ}`,
      regionId: region.id,
      localX,
      localZ,
      center: axes.center,
      xAxis: axes.xAxis,
      zAxis: axes.zAxis,
    };
  }

  private materialize(
    faceId: CubeFaceId,
    tileU: number,
    tileV: number,
    divisions: number,
  ): MaterializedRegion {
    const boundedU = Math.max(0, Math.min(divisions - 1, tileU));
    const boundedV = Math.max(0, Math.min(divisions - 1, tileV));
    const id = `${faceId}:${divisions}:${boundedU}:${boundedV}`;
    const existing = this.regions.get(id);
    if (existing) return existing;
    const face = faceById(faceId);
    const anchor = face.normal
      .clone()
      .addScaledVector(face.uAxis, tileCenter(boundedU, divisions))
      .addScaledVector(face.vAxis, tileCenter(boundedV, divisions))
      .normalize();
    const region: MaterializedRegion = {
      id,
      face: faceId,
      tileU: boundedU,
      tileV: boundedV,
      divisions,
      anchor,
      frame: makeFrame(anchor, face.vAxis),
      phase: { x: 0, z: 0 },
    };
    this.regions.set(id, region);
    return region;
  }
}

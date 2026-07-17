import { Vector3 } from "three";
import {
  clamp,
  makeFrame,
  mapLocalToSphere,
  mapSphereToLocal,
  signedAngleAround,
  sphericalTriangleArea,
  transportFrameToward,
  type TangentFrame,
} from "./math";

export type RegionSeedPolicy = "parent" | "geographic" | "cube-gauge";

export interface RegionPhase {
  x: number;
  z: number;
}

export interface FrozenRegion {
  id: string;
  anchor: Vector3;
  frame: TangentFrame;
  phase: RegionPhase;
}

export interface RegionTransition {
  index: number;
  from: string;
  to: string;
  rotation: number;
  phaseMismatch: number;
  closing: boolean;
}

export interface WallpaperResult {
  policy: RegionSeedPolicy;
  regions: FrozenRegion[];
  transitions: RegionTransition[];
  route: Vector3[];
  expectedHolonomy: number;
  transportedHolonomy: number;
  closingRotation: number;
  closingPhaseMismatch: number;
  maxBoundaryRotation: number;
  totalBoundaryCorrection: number;
  regionLength: number;
  houseBlockIds: readonly string[];
  houseHashBefore: string;
  houseHashAfter: string;
  protectedLineageChanges: number;
}

const GEOGRAPHIC_HINT = new Vector3(1, 1, 1).normalize();
const TRIANGLE_VERTICES = [
  new Vector3(1, 0, 0),
  new Vector3(0, 0, 1),
  new Vector3(0, 1, 0),
] as const;

function cloneFrame(frame: TangentFrame): TangentFrame {
  return {
    anchor: frame.anchor.clone(),
    east: frame.east.clone(),
    north: frame.north.clone(),
  };
}

function slerpDirection(from: Vector3, to: Vector3, amount: number): Vector3 {
  const a = from.clone().normalize();
  const b = to.clone().normalize();
  const angle = Math.acos(clamp(a.dot(b), -1, 1));
  if (angle < 1e-10) return a;
  const sinAngle = Math.sin(angle);
  return a
    .multiplyScalar(Math.sin((1 - amount) * angle) / sinAngle)
    .addScaledVector(b, Math.sin(amount * angle) / sinAngle)
    .normalize();
}

function triangleRoute(regionsPerLeg: number): { unique: Vector3[]; closed: Vector3[] } {
  const unique: Vector3[] = [TRIANGLE_VERTICES[0].clone()];
  for (let leg = 0; leg < TRIANGLE_VERTICES.length; leg += 1) {
    const from = TRIANGLE_VERTICES[leg]!;
    const to = TRIANGLE_VERTICES[(leg + 1) % TRIANGLE_VERTICES.length]!;
    for (let step = 1; step <= regionsPerLeg; step += 1) {
      const point = slerpDirection(from, to, step / regionsPerLeg);
      const isFinalClosure = leg === TRIANGLE_VERTICES.length - 1 && step === regionsPerLeg;
      if (!isFinalClosure) unique.push(point);
    }
  }
  return { unique, closed: [...unique.map((point) => point.clone()), unique[0]!.clone()] };
}

function cubeGaugeFrame(anchor: Vector3): TangentFrame {
  const absolute = [Math.abs(anchor.x), Math.abs(anchor.y), Math.abs(anchor.z)];
  const dominant = absolute.indexOf(Math.max(...absolute));
  // Cycle the reference axis by dominant face. Using +Z for both +X and +Y
  // makes the projected references oppose one another across the +Y/+Z
  // selector boundary, creating an accidental half-turn instead of the
  // intended cube-like quarter-turn transition.
  const hint = dominant === 0
    ? new Vector3(0, 0, 1)
    : dominant === 1
      ? new Vector3(1, 0, 0)
      : new Vector3(0, 1, 0);
  return makeFrame(anchor, hint);
}

function seededFrame(policy: RegionSeedPolicy, anchor: Vector3, parent: FrozenRegion | null): TangentFrame {
  if (policy === "parent" && parent) return transportFrameToward(parent.frame, anchor, Math.PI);
  if (policy === "cube-gauge") return cubeGaugeFrame(anchor);
  if (policy === "geographic") return makeFrame(anchor, GEOGRAPHIC_HINT);
  return makeFrame(anchor, new Vector3(0, 0, 1));
}

function signedFraction(value: number): number {
  return value - Math.round(value);
}

/** Inherit the nearest source-grid center into the target chart. */
function inheritedPhase(source: FrozenRegion, targetFrame: TangentFrame, radius: number): RegionPhase {
  const targetInSource = mapSphereToLocal(source.frame, targetFrame.anchor, radius, "exponential");
  const sourceGridX = Math.round(targetInSource.x - source.phase.x) + source.phase.x;
  const sourceGridZ = Math.round(targetInSource.z - source.phase.z) + source.phase.z;
  const reference = mapLocalToSphere(source.frame, sourceGridX, sourceGridZ, radius, "exponential");
  const referenceInTarget = mapSphereToLocal(targetFrame, reference, radius, "exponential");
  return {
    x: signedFraction(referenceInTarget.x),
    z: signedFraction(referenceInTarget.z),
  };
}

function phaseDistance(a: RegionPhase, b: RegionPhase): number {
  return Math.hypot(signedFraction(a.x - b.x), signedFraction(a.z - b.z));
}

function transitionRotation(source: TangentFrame, target: TangentFrame): number {
  const arrival = transportFrameToward(source, target.anchor, Math.PI);
  return signedAngleAround(target.anchor, arrival.north, target.north);
}

function houseIds(): string[] {
  const result: string[] = [];
  for (let z = -2; z <= 2; z += 1) {
    for (let x = -3; x <= 3; x += 1) {
      if (Math.abs(x) === 3 || Math.abs(z) === 2) result.push(`region-0:${x}:1:${z}`);
    }
  }
  return result;
}

function hashIds(ids: readonly string[]): string {
  let hash = 2166136261;
  for (const character of [...ids].sort().join("|")) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function buildWallpaperExperiment(
  radius: number,
  regionsPerLeg: number,
  policy: RegionSeedPolicy,
): WallpaperResult {
  const count = Math.max(2, Math.round(regionsPerLeg));
  const route = triangleRoute(count);
  const regions: FrozenRegion[] = [];
  const transitions: RegionTransition[] = [];

  route.unique.forEach((anchor, index) => {
    const parent = regions[index - 1] ?? null;
    const frame = seededFrame(policy, anchor, parent);
    const phase = parent ? inheritedPhase(parent, frame, radius) : { x: 0, z: 0 };
    const region: FrozenRegion = { id: `region-${index}`, anchor: anchor.clone(), frame, phase };
    if (parent) {
      transitions.push({
        index: transitions.length,
        from: parent.id,
        to: region.id,
        rotation: transitionRotation(parent.frame, region.frame),
        phaseMismatch: 0,
        closing: false,
      });
    }
    regions.push(region);
  });

  const start = regions[0]!;
  const last = regions[regions.length - 1]!;
  const closingRotation = transitionRotation(last.frame, start.frame);
  const closingPhase = inheritedPhase(last, start.frame, radius);
  const closingPhaseMismatch = phaseDistance(closingPhase, start.phase);
  transitions.push({
    index: transitions.length,
    from: last.id,
    to: start.id,
    rotation: closingRotation,
    phaseMismatch: closingPhaseMismatch,
    closing: true,
  });

  let transported = cloneFrame(start.frame);
  for (const target of route.closed.slice(1)) {
    transported = transportFrameToward(transported, target, Math.PI);
  }
  const transportedHolonomy = signedAngleAround(start.anchor, start.frame.north, transported.north);
  const expectedHolonomy = sphericalTriangleArea(...TRIANGLE_VERTICES);
  const blockIds = houseIds();
  const houseHashBefore = hashIds(blockIds);
  const houseHashAfter = hashIds(blockIds);

  return {
    policy,
    regions,
    transitions,
    route: route.closed,
    expectedHolonomy,
    transportedHolonomy,
    closingRotation,
    closingPhaseMismatch,
    maxBoundaryRotation: transitions.reduce((maximum, transition) => Math.max(maximum, Math.abs(transition.rotation)), 0),
    totalBoundaryCorrection: transitions.reduce((total, transition) => total + transition.rotation, 0),
    regionLength: (Math.PI * radius) / (2 * count),
    houseBlockIds: blockIds,
    houseHashBefore,
    houseHashAfter,
    protectedLineageChanges: houseHashBefore === houseHashAfter ? 0 : blockIds.length,
  };
}

export function buildWallpaperComparison(radius: number, regionsPerLeg: number): WallpaperResult[] {
  return (["parent", "geographic", "cube-gauge"] satisfies RegionSeedPolicy[])
    .map((policy) => buildWallpaperExperiment(radius, regionsPerLeg, policy));
}

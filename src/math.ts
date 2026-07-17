import { Matrix3, Quaternion, Vector3 } from "three";

export type ProjectionKind = "exponential" | "gnomonic" | "stereographic";

export interface TangentFrame {
  anchor: Vector3;
  east: Vector3;
  north: Vector3;
}

export interface LocalPoint {
  x: number;
  z: number;
}

const EPSILON = 1e-9;

export function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

export function makeFrame(anchor: Vector3, northHint = new Vector3(0, 0, 1)): TangentFrame {
  const up = anchor.clone().normalize();
  let north = northHint.clone().addScaledVector(up, -northHint.dot(up));
  if (north.lengthSq() < EPSILON) {
    north = new Vector3(0, 1, 0).addScaledVector(up, -up.y);
  }
  north.normalize();
  const east = north.clone().cross(up).normalize();
  north = up.clone().cross(east).normalize();
  return { anchor: up, east, north };
}

export function mapLocalToSphere(
  frame: TangentFrame,
  x: number,
  z: number,
  radius: number,
  projection: ProjectionKind,
): Vector3 {
  const tangent = frame.east.clone().multiplyScalar(x).addScaledVector(frame.north, z);
  const planarRadius = tangent.length();
  if (planarRadius < EPSILON) return frame.anchor.clone();
  const direction = tangent.multiplyScalar(1 / planarRadius);

  switch (projection) {
    case "exponential": {
      const angle = planarRadius / radius;
      return frame.anchor
        .clone()
        .multiplyScalar(Math.cos(angle))
        .addScaledVector(direction, Math.sin(angle))
        .normalize();
    }
    case "gnomonic":
      return frame.anchor.clone().addScaledVector(direction, planarRadius / radius).normalize();
    case "stereographic": {
      const s = planarRadius / (2 * radius);
      const denominator = 1 + s * s;
      return frame.anchor
        .clone()
        .multiplyScalar((1 - s * s) / denominator)
        .addScaledVector(direction, (2 * s) / denominator)
        .normalize();
    }
  }
}

export function mapSphereToLocal(
  frame: TangentFrame,
  point: Vector3,
  radius: number,
  projection: ProjectionKind,
): LocalPoint {
  const q = point.clone().normalize();
  const alongAnchor = clamp(frame.anchor.dot(q), -1, 1);
  const east = frame.east.dot(q);
  const north = frame.north.dot(q);

  switch (projection) {
    case "exponential": {
      const tangentLength = Math.hypot(east, north);
      if (tangentLength < EPSILON) return { x: 0, z: 0 };
      const angle = Math.atan2(tangentLength, alongAnchor);
      const scale = (radius * angle) / tangentLength;
      return { x: east * scale, z: north * scale };
    }
    case "gnomonic": {
      const denominator = Math.abs(alongAnchor) < EPSILON ? Math.sign(alongAnchor || 1) * EPSILON : alongAnchor;
      return { x: (radius * east) / denominator, z: (radius * north) / denominator };
    }
    case "stereographic": {
      const denominator = Math.max(EPSILON, 1 + alongAnchor);
      return { x: (2 * radius * east) / denominator, z: (2 * radius * north) / denominator };
    }
  }
}

export function rotateFrame(frame: TangentFrame, angle: number): TangentFrame {
  const rotation = new Quaternion().setFromAxisAngle(frame.anchor, angle);
  return {
    anchor: frame.anchor.clone(),
    east: frame.east.clone().applyQuaternion(rotation).normalize(),
    north: frame.north.clone().applyQuaternion(rotation).normalize(),
  };
}

export function travelFrame(frame: TangentFrame, localX: number, localZ: number, radius: number): TangentFrame {
  const direction = frame.east
    .clone()
    .multiplyScalar(localX)
    .addScaledVector(frame.north, localZ);
  const distance = direction.length();
  if (distance < EPSILON) {
    return { anchor: frame.anchor.clone(), east: frame.east.clone(), north: frame.north.clone() };
  }
  direction.multiplyScalar(1 / distance);
  const axis = frame.anchor.clone().cross(direction).normalize();
  const rotation = new Quaternion().setFromAxisAngle(axis, distance / radius);
  return {
    anchor: frame.anchor.clone().applyQuaternion(rotation).normalize(),
    east: frame.east.clone().applyQuaternion(rotation).normalize(),
    north: frame.north.clone().applyQuaternion(rotation).normalize(),
  };
}

export function transportFrameToward(frame: TangentFrame, target: Vector3, angularStep: number): TangentFrame {
  const normalizedTarget = target.clone().normalize();
  const angle = angularDistance(frame.anchor, normalizedTarget);
  if (angle < EPSILON) return frame;
  let axis = frame.anchor.clone().cross(normalizedTarget);
  if (axis.lengthSq() < EPSILON) axis = frame.east.clone();
  axis.normalize();
  const rotation = new Quaternion().setFromAxisAngle(axis, Math.min(angle, angularStep));
  return {
    anchor: frame.anchor.clone().applyQuaternion(rotation).normalize(),
    east: frame.east.clone().applyQuaternion(rotation).normalize(),
    north: frame.north.clone().applyQuaternion(rotation).normalize(),
  };
}

export function angularDistance(a: Vector3, b: Vector3): number {
  const normalizedA = a.clone().normalize();
  const normalizedB = b.clone().normalize();
  return Math.atan2(normalizedA.clone().cross(normalizedB).length(), clamp(normalizedA.dot(normalizedB), -1, 1));
}

export function signedAngleAround(axis: Vector3, from: Vector3, to: Vector3): number {
  const up = axis.clone().normalize();
  const a = from.clone().addScaledVector(up, -from.dot(up)).normalize();
  const b = to.clone().addScaledVector(up, -to.dot(up)).normalize();
  return Math.atan2(up.dot(a.clone().cross(b)), clamp(a.dot(b), -1, 1));
}

export function sphericalTriangleArea(a: Vector3, b: Vector3, c: Vector3): number {
  const numerator = Math.abs(a.dot(b.clone().cross(c)));
  const denominator = 1 + a.dot(b) + b.dot(c) + c.dot(a);
  return 2 * Math.atan2(numerator, Math.max(EPSILON, denominator));
}

export function sphericalQuadArea(corners: readonly Vector3[], radius: number): number {
  const a = corners[0];
  const b = corners[1];
  const c = corners[2];
  const d = corners[3];
  if (!a || !b || !c || !d) return 0;
  return radius * radius * (sphericalTriangleArea(a, b, c) + sphericalTriangleArea(a, c, d));
}

export function tangentAxesAt(
  frame: TangentFrame,
  x: number,
  z: number,
  radius: number,
  projection: ProjectionKind,
): { center: Vector3; xAxis: Vector3; zAxis: Vector3 } {
  const center = mapLocalToSphere(frame, x, z, radius, projection);
  const dx = mapLocalToSphere(frame, x + 0.01, z, radius, projection).sub(center);
  dx.addScaledVector(center, -center.dot(dx)).normalize();
  let dz = center.clone().cross(dx).normalize();
  const expectedZ = mapLocalToSphere(frame, x, z + 0.01, radius, projection).sub(center);
  if (dz.dot(expectedZ) < 0) dz.multiplyScalar(-1);
  return { center, xAxis: dx, zAxis: dz };
}

export function frameMatrix(frame: TangentFrame): Matrix3 {
  return new Matrix3().set(
    frame.east.x,
    frame.north.x,
    frame.anchor.x,
    frame.east.y,
    frame.north.y,
    frame.anchor.y,
    frame.east.z,
    frame.north.z,
    frame.anchor.z,
  );
}

import type { Vector3 } from "three";
import {
  mapLocalToSphere,
  mapSphereToLocal,
  type ProjectionKind,
  type TangentFrame,
} from "./math";

export interface ChartDriftSample {
  offsetX: number;
  offsetZ: number;
  distance: number;
  drift: number;
  discreteChanged: boolean;
  protected: boolean;
}

export interface ChartDriftSummary {
  samples: Map<string, ChartDriftSample>;
  visibleCount: number;
  maxVisibleDrift: number;
  rmsVisibleDrift: number;
  visibleDiscreteChanges: number;
  protectedDiscreteChanges: number;
}

export function offsetKey(x: number, z: number): string {
  return `${x},${z}`;
}

/**
 * Compare two player-relative tangent rasters after removing the ordinary
 * translation caused by player movement. The remaining displacement is chart
 * drift: rotation, phase movement, and projection curvature.
 */
export function measureChartDrift(
  oldFrame: TangentFrame,
  newFrame: TangentFrame,
  player: Vector3,
  radius: number,
  projection: ProjectionKind,
  patchRadius: number,
  viewRadius: number,
  protectedRadius: number,
  sampleSpacing = 1,
): ChartDriftSummary {
  const oldPlayer = mapSphereToLocal(oldFrame, player, radius, projection);
  const newPlayer = mapSphereToLocal(newFrame, player, radius, projection);
  const newPlayerCellX = Math.round(newPlayer.x / sampleSpacing);
  const newPlayerCellZ = Math.round(newPlayer.z / sampleSpacing);
  const samples = new Map<string, ChartDriftSample>();
  let visibleCount = 0;
  let visibleDriftSquared = 0;
  let maxVisibleDrift = 0;
  let visibleDiscreteChanges = 0;
  let protectedDiscreteChanges = 0;

  for (let gridZ = -patchRadius; gridZ <= patchRadius; gridZ += 1) {
    for (let gridX = -patchRadius; gridX <= patchRadius; gridX += 1) {
      const newX = gridX * sampleSpacing;
      const newZ = gridZ * sampleSpacing;
      const canonical = mapLocalToSphere(newFrame, newX, newZ, radius, projection);
      const oldLocal = mapSphereToLocal(oldFrame, canonical, radius, projection);
      const newRelativeX = newX - newPlayer.x;
      const newRelativeZ = newZ - newPlayer.z;
      const oldRelativeX = oldLocal.x - oldPlayer.x;
      const oldRelativeZ = oldLocal.z - oldPlayer.z;
      const drift = Math.hypot(oldRelativeX - newRelativeX, oldRelativeZ - newRelativeZ);
      const offsetX = gridX - newPlayerCellX;
      const offsetZ = gridZ - newPlayerCellZ;
      const discreteChanged = Math.round(oldRelativeX) !== Math.round(newRelativeX)
        || Math.round(oldRelativeZ) !== Math.round(newRelativeZ);
      const distance = Math.hypot(offsetX, offsetZ);
      const isProtected = distance <= protectedRadius;
      const sample: ChartDriftSample = {
        offsetX,
        offsetZ,
        distance,
        drift,
        discreteChanged,
        protected: isProtected,
      };
      samples.set(offsetKey(offsetX, offsetZ), sample);

      if (distance <= viewRadius) {
        visibleCount += 1;
        visibleDriftSquared += drift * drift;
        maxVisibleDrift = Math.max(maxVisibleDrift, drift);
        if (discreteChanged) visibleDiscreteChanges += 1;
        if (discreteChanged && isProtected) protectedDiscreteChanges += 1;
      }
    }
  }

  return {
    samples,
    visibleCount,
    maxVisibleDrift,
    rmsVisibleDrift: visibleCount === 0 ? 0 : Math.sqrt(visibleDriftSquared / visibleCount),
    visibleDiscreteChanges,
    protectedDiscreteChanges,
  };
}

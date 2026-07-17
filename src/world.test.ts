import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { makeFrame, mapLocalToSphere } from "./math";
import { terrainAt } from "./world";

function localHeightVariety(radius: number): Set<number> {
  const frame = makeFrame(new Vector3(1, 0, 0), new Vector3(0, 0, 1));
  const heights = new Set<number>();
  for (let z = -24; z <= 24; z += 2) {
    for (let x = -24; x <= 24; x += 2) {
      const direction = mapLocalToSphere(frame, x, z, radius, "exponential");
      heights.add(terrainAt(direction, radius).height);
    }
  }
  return heights;
}

describe("physical-scale spherical terrain", () => {
  it("retains local height variety as planet radius grows", () => {
    expect(localHeightVariety(18).size).toBeGreaterThanOrEqual(4);
    expect(localHeightVariety(1_000_000).size).toBeGreaterThanOrEqual(4);
  });

  it("is deterministic for a canonical direction and planet radius", () => {
    const direction = new Vector3(0.7, -0.2, 0.5).normalize();
    const first = terrainAt(direction, 240_000);
    const second = terrainAt(direction, 240_000);

    expect(second.height).toBe(first.height);
    expect(second.material).toBe(first.material);
  });
});

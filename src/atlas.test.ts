import { describe, expect, it } from "vitest";
import { buildWallpaperComparison, buildWallpaperExperiment } from "./atlas";

describe("persistent regional atlas wallpaper loop", () => {
  it("measures the octant triangle's ninety-degree holonomy", () => {
    const result = buildWallpaperExperiment(18, 8, "parent");

    expect(Math.abs(result.expectedHolonomy)).toBeCloseTo(Math.PI / 2, 8);
    expect(Math.abs(result.transportedHolonomy)).toBeCloseTo(Math.PI / 2, 8);
    expect(Math.abs(result.closingRotation)).toBeCloseTo(Math.PI / 2, 8);
  });

  it("keeps inherited boundaries aligned until the closing seam", () => {
    const result = buildWallpaperExperiment(18, 8, "parent");
    const ordinary = result.transitions.filter((transition) => !transition.closing);

    expect(ordinary.every((transition) => Math.abs(transition.rotation) < 1e-8)).toBe(true);
    expect(result.maxBoundaryRotation).toBeCloseTo(Math.PI / 2, 8);
  });

  it("distributes geographic correction instead of leaving it all at closure", () => {
    const [parent, geographic] = buildWallpaperComparison(18, 12);

    expect(Math.abs(geographic!.closingRotation)).toBeLessThan(Math.abs(parent!.closingRotation));
    expect(geographic!.maxBoundaryRotation).toBeLessThan(parent!.maxBoundaryRotation);
  });

  it("puts cube-gauge debt on deterministic quarter-turn boundaries", () => {
    const result = buildWallpaperExperiment(18, 8, "cube-gauge");

    expect(Math.abs(result.closingRotation)).toBeLessThan(1e-8);
    expect(result.maxBoundaryRotation).toBeCloseTo(Math.PI / 2, 8);
  });

  it("preserves the owner-region house lineage through every policy", () => {
    for (const result of buildWallpaperComparison(18, 8)) {
      expect(result.houseHashAfter).toBe(result.houseHashBefore);
      expect(result.protectedLineageChanges).toBe(0);
    }
  });
});

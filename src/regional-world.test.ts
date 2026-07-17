import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { angularDistance, mapLocalToSphere } from "./math";
import { hashBlockIds, persistentBlockId, RegionalAtlasStore } from "./regional-world";

describe("persistent regional substrate", () => {
  it("resolves a canonical direction to a stable owner cell", () => {
    const atlas = new RegionalAtlasStore(18, 8);
    const direction = new Vector3(1, 0.08, -0.05).normalize();
    const first = atlas.resolve(direction);
    const second = atlas.resolve(direction);

    expect(second.columnId).toBe(first.columnId);
    expect(atlas.materializedRegionCount).toBe(1);
    expect(angularDistance(first.center, direction) * atlas.radius).toBeLessThan(0.75);
  });

  it("round-trips exact frozen-region cells", () => {
    const atlas = new RegionalAtlasStore(18, 8);
    const home = atlas.resolve(new Vector3(1, 0, 0));
    const target = atlas.cell(home.regionId, home.localX + 3, home.localZ - 2);
    const projected = mapLocalToSphere(
      atlas.region(home.regionId).frame,
      (home.localX + 3) * atlas.voxelSize,
      (home.localZ - 2) * atlas.voxelSize,
      atlas.radius,
      "exponential",
    );

    expect(angularDistance(target.center, projected)).toBeLessThan(1e-8);
    expect(atlas.resolve(target.center).columnId).toBe(target.columnId);
  });

  it("keeps a structure hash independent of presentation lookup", () => {
    const atlas = new RegionalAtlasStore(18, 8);
    const home = atlas.resolve(new Vector3(1, 0, 0));
    const ids = [-2, -1, 0, 1, 2].map((x) => persistentBlockId(atlas.cell(home.regionId, x, 2), 3));
    const before = hashBlockIds(ids);

    atlas.resolve(new Vector3(0, 1, 0));
    atlas.resolve(new Vector3(0, 0, 1));
    atlas.resolve(new Vector3(1, 0, 0));

    expect(hashBlockIds(ids)).toBe(before);
  });
});

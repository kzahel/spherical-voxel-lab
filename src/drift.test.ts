import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { measureChartDrift } from "./drift";
import { makeFrame, travelFrame } from "./math";

describe("chart drift measurement", () => {
  it("reports zero drift for identical charts", () => {
    const frame = makeFrame(new Vector3(1, 0, 0));
    const result = measureChartDrift(frame, frame, frame.anchor, 18, "exponential", 10, 6, 4);

    expect(result.maxVisibleDrift).toBeLessThan(1e-10);
    expect(result.rmsVisibleDrift).toBeLessThan(1e-10);
    expect(result.visibleDiscreteChanges).toBe(0);
    expect(result.protectedDiscreteChanges).toBe(0);
  });

  it("makes ordinary-view drift vanish at planetary scale", () => {
    const pole = new Vector3(0, 0, 1);
    const radius = 6_371_000;
    const oldFrame = makeFrame(new Vector3(1, 0, 0), pole);
    const player = travelFrame(oldFrame, 0, 16, radius);
    const newFrame = makeFrame(player.anchor, pole);
    const result = measureChartDrift(oldFrame, newFrame, player.anchor, radius, "exponential", 20, 16, 8, 16);

    expect(result.maxVisibleDrift).toBeLessThan(0.0001);
    expect(result.visibleDiscreteChanges).toBe(0);
  });

  it("shows substantially more drift when the same view wraps a tiny sphere", () => {
    const pole = new Vector3(0, 0, 1);
    const radius = 18;
    const oldFrame = makeFrame(new Vector3(1, 0, 0), pole);
    const player = travelFrame(oldFrame, 0, 1, radius);
    const newFrame = makeFrame(player.anchor, pole);
    const result = measureChartDrift(oldFrame, newFrame, player.anchor, radius, "exponential", 10, 6, 4);

    expect(result.maxVisibleDrift).toBeGreaterThan(0.01);
  });
});

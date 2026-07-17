import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import {
  angularDistance,
  makeFrame,
  mapLocalToSphere,
  mapSphereToLocal,
  sphericalQuadArea,
  transportFrameToward,
  travelFrame,
  type ProjectionKind,
} from "./math";

describe("spherical chart math", () => {
  const frame = makeFrame(new Vector3(1, 0, 0));
  const radius = 20;

  for (const projection of ["exponential", "gnomonic", "stereographic"] satisfies ProjectionKind[]) {
    it(`round-trips ${projection} coordinates`, () => {
      const sphere = mapLocalToSphere(frame, 3.25, -2.5, radius, projection);
      const local = mapSphereToLocal(frame, sphere, radius, projection);
      expect(local.x).toBeCloseTo(3.25, 8);
      expect(local.z).toBeCloseTo(-2.5, 8);
    });
  }

  it("returns to the start after a great-circle circumference", () => {
    let moving = frame;
    const steps = 400;
    const step = (2 * Math.PI * radius) / steps;
    for (let index = 0; index < steps; index += 1) moving = travelFrame(moving, 0, step, radius);
    expect(angularDistance(moving.anchor, frame.anchor)).toBeLessThan(1e-8);
    expect(moving.north.dot(frame.north)).toBeCloseTo(1, 8);
  });

  it("parallel transports along a route toward a target", () => {
    const target = new Vector3(0, 0, 1);
    let moving = frame;
    for (let index = 0; index < 20; index += 1) moving = transportFrameToward(moving, target, Math.PI / 40);
    expect(angularDistance(moving.anchor, target)).toBeLessThan(1e-8);
    expect(Math.abs(moving.anchor.dot(moving.east))).toBeLessThan(1e-8);
    expect(Math.abs(moving.anchor.dot(moving.north))).toBeLessThan(1e-8);
  });

  it("computes approximately unit spherical area at the chart center", () => {
    const corners = [
      mapLocalToSphere(frame, -0.5, -0.5, radius, "exponential"),
      mapLocalToSphere(frame, 0.5, -0.5, radius, "exponential"),
      mapLocalToSphere(frame, 0.5, 0.5, radius, "exponential"),
      mapLocalToSphere(frame, -0.5, 0.5, radius, "exponential"),
    ];
    expect(sphericalQuadArea(corners, radius)).toBeCloseTo(1, 3);
  });
});

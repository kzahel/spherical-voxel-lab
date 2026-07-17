# Experiment 001: moving tangent raster

## Status

Implemented end to end on 2026-07-17.

The lab has one canonical continuous sphere, an administrative icosahedron
overlay, a player tangent frame, a separately anchored chart frame, procedural
terrain, and durable oriented spherical feature footprints. The same state is
shown through the globe, flat voxel, and raster-correspondence views.

## Available interactions

- Manual movement and orientation with keyboard or buttons.
- Exponential, gnomonic, and stereographic projections.
- Every-step, threshold, and manual chart re-centering.
- Independent planet, visible, patch, and threshold radii.
- Inspect, place, and remove tools in both voxel and correspondence views.
- Great-circle lap and spherical transport-triangle scripts.
- Material, icosahedron-face, area-ratio, recenter-churn, and feature overlays.
- Linked selection details and live distortion, churn, image-count, path, and
  holonomy measurements.

## Initial evidence

At the default exponential-map configuration (`R = 18`, visible radius `6`),
the displayed maximum visible spherical area error is approximately `1.82%`.
This agrees with the small-radius estimate:

```text
view^2 / (6 R^2) = 36 / 1944 = 1.85%
```

The math test completes a full great-circle circumference and returns both the
position and transported orientation to their initial values within numerical
tolerance.

The browser smoke test places a canonical feature from a local raster cell,
moves the player, resets position without deleting the feature, traverses the
three-quarter-circle octant triangle, and observes a closed-loop orientation
rotation of ninety degrees. The path length is approximately `3 pi R / 2`, or
`84.8` blocks at the default radius.

The feature image counter already distinguishes canonical features that have
zero, one, or multiple voxel images in the current patch. Aggressively reducing
planet radius or increasing patch radius makes the area overlay visibly depart
from one and makes duplicate feature images easier to produce.

## What this experiment does not establish

The current recenter operation rerasterizes the patch and measures visible
assignment churn. It does not yet preserve a protected core and reconcile only
inside the outer annulus. That is Experiment 002 and is the next important
implementation slice.

Procedural terrain is a sampled canonical field, while placed blocks are
oriented canonical footprints. Neither yet supports volumetric mining, stacked
construction, block entities, adjacency-dependent simulation, or durable file
persistence.

The icosahedron currently supplies a diagnostic face classification and globe
wireframe. Canonical content is not yet stored in subdivided triangle or
Goldberg cells. That separation is intentional so the continuous best case can
be measured before adding cell-boundary behavior.

## Validation record

The completed slice passed:

```text
pnpm test       6 math tests
pnpm typecheck  strict TypeScript
pnpm build      Vite production build
pnpm smoke      Chrome/Playwright linked-view interaction and loop test
```

The production bundle emits a non-blocking size warning because Three.js is in
the single initial bundle. Code splitting is not valuable for this local lab at
its current scale.

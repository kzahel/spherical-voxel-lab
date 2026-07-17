# Experiment 003: frozen-region wallpaper loop

## Status

First end-to-end wallpaper slice implemented on 2026-07-17.

The experiment materializes frozen regions around the existing octant spherical
triangle. The triangle encloses solid angle `π/2`, so transported orientation
returns with a 90-degree holonomy. The simulator compares three frame-seeding
policies while propagating grid phase and retaining a fixed owner-region house.

## Interactive surface

The new wide panel shows:

- a schematic triangular chain of frozen regions;
- the selected policy's correction on every boundary;
- aligned boundary-correction plots for all three policies;
- the final closing boundary and phase residual;
- expected versus measured transported holonomy;
- region length implied by planet radius and regions per edge;
- the persistent house block-ID hash and protected-lineage change count.

Controls select the detailed policy and vary regions per triangle edge from 2
through 24. Planet radius is shared with the main lab control.

## Default evidence

At radius 18 blocks and eight regions per triangle edge:

```text
expected holonomy                 90 degrees
measured transported holonomy    90 degrees

parent inheritance
  ordinary creation boundaries   approximately 0 degrees
  closing boundary               90 degrees
  largest boundary               90 degrees
  closing phase residual          approximately 0.260 block

geographic +XYZ gauge
  closing boundary               approximately 6.8 degrees
  correction                     distributed over the loop

cube-like gauge
  closing boundary               0 degrees
  largest deterministic jumps    90 degrees

owner-region house
  persistent block IDs           20
  before/after hash               identical
  protected lineage changes      0
```

Parent inheritance makes the exploration-order failure explicit: local seams
remain aligned until the final edge absorbs the full rotation. Geographic
seeding reduces the special closing edge by distributing smaller deterministic
corrections. The cube-like policy removes closing debt for this route by paying
three fixed quarter-turn gauge transitions.

The unchanged house hash is intentionally a storage invariant, not sufficient
display evidence. The selected policy's closing correction is the amount the
arrival presentation would need to move outside protected lineage before the
house can be shown in its frozen owner frame.

## What is modeled approximately

The phase propagation follows one nearest grid-center reference across each
boundary. It is useful for exposing loop closure but is not yet a full
many-cell overlap correspondence.

The regional house is a stable ID set in the wallpaper model. It is not yet
rendered into the main voxel bubble, and the current placement tool still
creates continuous spherical footprints from Experiment 001.

## Validation

Unit tests assert:

- the octant loop's expected and transported 90-degree holonomy;
- zero internal rotation for parent-inherited creation boundaries;
- a smaller geographic closing and maximum boundary correction;
- a zero closing correction and quarter-turn ceiling for the cube-like gauge;
- identical owner-region house hashes and zero protected-lineage changes under
  all three policies.

Browser tests exercise policy switching, visible measurements, the canvas, and
the existing desktop and mobile interaction lanes.

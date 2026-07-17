# Spherical voxel experiment design

## Goal

Explore a bounded, edgeless world whose canonical surface is topologically a
sphere while the player's immediate view always consists of ordinary square,
axis-aligned Minecraft-like blocks. Ordinary travel should not expose a local
singularity. Controlled polar regions are acceptable if their size,
instability, and distance from interaction can be measured.

This is a research testbed. It should make failures measurable and visible
before any design is considered for a production engine.

## Why a separate repository

The experiment benefits from keeping the entire world in memory, simplifying
terrain, changing coordinate contracts freely, and rendering redundant debug
views. Those goals conflict with the production architecture and validation
needs of `mclone`. No code in this repository is intended to be imported by the
game. Successful math or contracts can be reimplemented deliberately later.

## Topological boundary

A finite square lattice with globally exact integer, right-angle transitions is
flat. Closing both horizontal directions without defects produces a toroidal
quotient, not a sphere. A quadrangulated sphere must contain non-Euclidean grid
combinatorics; overlapping coordinate descriptions do not change that if they
describe one authoritative fixed lattice.

A hexagonal-looking spherical grid pays the same invariant explicitly. A
trivalent pentagon/hexagon tiling requires twelve pentagons. An icosphere's dual
therefore has mostly hexagons and exactly twelve pentagonal cells. Such a grid
is an excellent canonical spatial index, but exposing it directly would replace
Minecraft cubes with hexagonal prisms and five-neighbor locations.

The experiment instead separates canonical space from displayed voxels.

## Layered model

### Canonical sphere

- Horizontal position is a unit direction on `S²`; there is no latitude or
  longitude pole in the stored position.
- Altitude is radial distance from a reference sphere.
- An icosahedron/icosphere supplies hierarchical addresses, neighbor regions,
  globe visualization, and eventual storage buckets.
- Procedural terrain is a deterministic continuous function of direction.
- Durable edits and entities have canonical identities and spherical anchors.

### Player chart

At a chart anchor `p`, two tangent vectors form a local east/north basis. A flat
coordinate `(x, z)` is mapped to the sphere using a selectable projection.

The exponential map is the primary model:

```text
r = sqrt(x^2 + z^2)
q = cos(r/R) p + sin(r/R) (x east + z north) / r
```

The tangential scale ratio at radius `r` is:

```text
sin(r/R) / (r/R)
```

It is one at the chart center, diverges quadratically with distance, and
collapses at the antipode `r = pi R`. Gnomonic and stereographic projections
are included to compare where they place their distortion and cut loci.

### Local voxel bubble

The active chart supplies a finite square grid. Every displayed voxel is a
normal unit cube, but remembers the canonical direction and spherical footprint
it sampled. The bubble contains:

- a visible radius;
- a larger patch radius;
- an intended stable core;
- an outer reconciliation annulus.

The first implementation compares re-centering every step, threshold-based
re-centering, and manual re-centering. It reports how many visible cell
assignments changed across the latest re-center.

## Two mappings, not one

The polygonal sphere and player chart solve different problems:

```text
local voxel --player projection--> unit sphere --face lookup--> canonical data
canonical entity --inverse chart--> local render position
```

The player never walks on the icosahedron triangles. Their seams are
administrative. Likewise, the twelve pentagons of a future Goldberg index would
not be player-facing tiles.

## Orientation and path dependence

The player's tangent frame is parallel transported during movement. Transport
around a closed loop on a sphere can return the frame rotated even though the
position returns exactly. This is holonomy, not a coordinate bug.

The spherical-triangle experiment traverses an octant bounded by three great
circle arcs. Its enclosed solid angle is `pi/2`, so ideal parallel transport
returns with a ninety-degree frame rotation. The globe view, local heading, and
orientation metric expose this directly.

The design question is what absorbs that rotation. Experiment 002 adds a
path-independent geographic frame and a minimum-drift frame so the transported
player frame is no longer the only choice:

- the player's compass/frame;
- the local grid phase;
- rerasterization in a distant reconciliation annulus;
- or canonical structures when they re-enter the view.

## Canonical block semantics and current probes

Minecraft does not retain a semantic distinction between generated and authored
blocks. The final model must likewise give every block the same canonical
identity and stability rules. Geometry-sensitive protection may favor exposed
boundaries or high-frequency shapes, but not their provenance.

The first experiment's placement model is still only a rasterization probe. It
stores:

- a canonical center direction;
- two canonical tangent axes;
- a one-block square footprint;
- stable identity and color.

Rasterization tests local voxel centers against that footprint. A feature can
therefore produce zero, one, or multiple visible cubes depending on chart
orientation and distortion. Returning to the feature by different paths makes
this behavior inspectable.

Future canonical models must be compared rather than assumed equivalent:

1. occupancy of discrete icosphere/Goldberg cells;
2. oriented spherical footprints;
3. continuous density/material brushes;
4. persistent object-local voxel charts;
5. hybrid objects with stable identity but view-dependent rasterization.

Chests, inventories, entities, and other semantic objects should retain one
canonical identity even if their visual voxel coverage changes. Exact redstone,
fluid, collision, and structure adjacency are deliberately deferred because
they depend on which placement model proves tolerable.

## Linked diagnostics

The lab uses simultaneous views because no single view can reveal all failures:

- **Globe:** actual topology, path, orientation, footprint, and antipode.
- **Voxel view:** what the player would believe the world is.
- **Correspondence grid:** which canonical area each voxel represents.

The raster grid can display material, canonical icosahedron face, area ratio,
latest re-center churn, and placed feature identity. Selecting a cell links its
details across views.

Primary metrics:

- maximum and selected-cell spherical area ratio;
- visible voxel assignment churn after re-centering;
- number of canonical placed features with zero/one/multiple images;
- chart distance from anchor and margin beyond visible radius;
- path length and orientation rotation from the initial frame;
- whether the visible radius reaches or crosses the projection cut locus.

## Experiment sequence

### Experiment 1: moving tangent raster

- Continuous procedural spherical material field.
- Linked globe, voxel, and correspondence views.
- Manual and scripted movement.
- Exponential, gnomonic, and stereographic projections.
- Re-center policies and live distortion/churn metrics.
- Oriented durable feature placement and removal.
- Great-circle and spherical-triangle loops.

### Experiment 2: temporal stabilization and scale

- Measure continuous drift, integer cell flips, and changed mesh columns.
- Compare geographic, minimum-drift, and player/path frames.
- Sweep planet radius logarithmically from tiny lab spheres to planetary scale.
- Mark a protected visible core and count violations within it.
- Next, preserve exact assignments in that core and reconcile in the annulus.
- Record cell lineage across successive charts.

### Experiment 3: canonical substrate comparison

- Frozen regional atlas over continuous spherical geography.
- Parent-inherited versus deterministic gauge-seeded frames.
- Wallpaper loop closure and grid-phase residuals.
- Persistent owner-region block IDs and protected return lineage.
- Continuous field versus icosphere triangles versus Goldberg cells.
- Hierarchical cell refinement and stable canonical IDs.
- Edits that cross canonical polygon boundaries.
- Measure representation bias around the twelve pentagons.

### Experiment 4: regional placement and continuous traversal

- Resolve terrain and edits through deterministic frozen owner cells.
- Place a recognizable multi-block structure in one owner region.
- Traverse a nontrivial holonomy loop and relock to the unchanged owner frame.
- Measure persistent ID hash, returned display images, and materialized regions.
- Exercise the same state through fullscreen continuous keyboard, mouse, and
  touch movement without remeshing on every animation frame.

### Experiment 5: observer disagreement

- Two independently moving players with different chart anchors.
- Highlight blocks whose raster identity differs between observers.
- Test a shared chart bubble for nearby interacting players.

### Experiment 6: simulation semantics

- Collision and ray interaction against canonical versus local geometry.
- Persistent containers and block entities.
- Minimal adjacency-dependent circuit or fluid example.
- Determine which rules must be chart-local and which can be canonical.

## Legal and intentionally illegal configurations

For an exponential chart, a visible disk remains one-to-one only below the
antipodal distance `pi R`. Practical quality requires a much smaller ratio.
For small `x = viewRadius / R`, tangential area error is approximately
`x^2 / 6`.

Illegal configurations are valuable diagnostics. A roughly 100-chunk-area
sphere has radius `sqrt(100 / 4pi)`, approximately 2.82 chunks. A five-chunk
view already extends beyond a hemisphere; a ten-chunk view exceeds the
antipodal distance. The lab should show the resulting folds, duplicates, and
collapsed coverage rather than clamp them away.

## Non-goals for the first experiment

- Production chunk formats or persistence.
- Networking or authoritative multiplayer.
- Realistic terrain generation.
- Lighting propagation, fluids, redstone, or complex collision.
- Reusing the retired TypeScript engine or sharing code with `mclone`.
- Proving that one edit representation is already production-worthy.

## Decision criteria

The direction remains promising if a sufficiently large planet can satisfy all
of the following:

- immediate surroundings remain temporally stable;
- re-center churn stays outside normal vision or below perception;
- durable features remain recognizable after long loops;
- orientation behavior is understandable and controllable;
- independent observers can agree where interaction requires it;
- global spherical behavior is worth the added persistence semantics.

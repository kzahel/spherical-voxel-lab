# Persistent regional atlas and holonomy

## Decision

The lab will no longer assume that persistent voxel identity requires one
planet-wide integer coordinate system. The working substrate is an atlas of
overlapping, frozen regional grids over a continuous canonical sphere.

```text
canonical geography
    unit direction on S² plus altitude

persistent voxel identity
    BlockId(regionId, localX, localY, localZ)

observer presentation
    frequently re-centered player chart
```

A block has a permanent owner and local address. It does not need a unique
planet-wide `(x, y, z)`.

## Region contract

Each materialized region records:

```text
FrozenRegion {
    id
    spherical anchor
    tangent east/north frame
    grid phase modulo one block
    local voxel storage
    neighbor transition records
}
```

Terrain generation fills the same local cells later used by edits. Authored and
generated blocks therefore have the same runtime identity and adjacency rules.
The region's creation history is storage metadata, not a gameplay distinction.

One region owns each stored block. Overlapping regions may contain halo or
presentation images, but those images do not create additional simulation
identities.

## Placement and return

Placement resolves the selected exact-core display cell to an owner-region
`BlockId`, then updates that cell. The player chart may subsequently recenter,
but it carries the same block lineage through the protected core.

When returning to a structure, the presentation chart locks to its frozen owner
region before the structure enters interaction range. The structure's block IDs
and local arrangement are unchanged. Any disagreement between the arrival
chart and owner chart is paid during the outer handoff.

Persistent identity does not by itself guarantee a stable image. The display
acceptance criteria are therefore:

- the same owner block IDs are selected after a loop;
- no protected-core lineage changes occur during owner relock;
- orientation and phase correction remain outside the protected region;
- materialization order does not alter a position-seeded region frame.

## Holonomy contract

Holonomy acts on transitions, not block identities. For a loop through regions
`A, B, C, ..., A`, compose the transition maps:

```text
H = T(last → A) ∘ ... ∘ T(B → C) ∘ T(A → B)
```

On a global flat lattice, `H` is the identity. On a sphere it may contain a
tangent rotation, grid-phase translation, or discrete correspondence residual.
For Levi-Civita transport on a sphere, the continuous rotation equals the
enclosed solid angle, with orientation sign determined by traversal direction.

The stored regions do not rotate when `H` is nontrivial. Instead, an observer
arriving back at A carries a chart that disagrees with A's frozen frame. Owner
relock restores A exactly and moves the correction toward the annulus.

## Seeding policies

### Parent inheritance

A new region parallel-transports its parent's frame and inherits nearby grid
phase. Every creation boundary is locally aligned. When exploration closes a
loop, the final boundary receives the accumulated holonomy. Its location is
therefore history-dependent.

This is the failure baseline, not the recommended creation policy.

### Deterministic geographic gauge

Each region derives an ideal orientation from its spherical anchor and a fixed
planetary reference axis. The lab uses a `+XYZ` reference so the octant
triangle encloses, rather than crosses, its singular direction.

Neighbor transitions contain small deterministic corrections. The loop debt is
distributed rather than left entirely at the exploration-closing boundary.
The reference field necessarily has exceptional directions, but their
locations are chosen before players explore.

### Cube-like multi-axis gauge

Each anchor selects one of several fixed axis hints based on its dominant
ambient coordinate. This moves correction to deterministic gauge-selection
boundaries. It is useful as a concentrated-defect comparison, not yet a storage
recommendation.

## Grid phase

Orientation agreement is insufficient. A half-block phase difference changes
cell ownership even when north/east axes match.

The first wallpaper implementation propagates phase by mapping the nearest
source-grid center into the newly frozen target frame. It reports the residual
when the loop closes. This is a local inheritance model, deliberately retained
so the experiment can expose phase history separately from frame seeding.

A production policy must make transition and phase selection deterministic
under concurrent or differently ordered exploration. Likely options are a
deterministic edge-ownership rule, a procedural regional adjacency graph, or a
constraint solve over an unmaterialized frontier. The lab has not selected one.

## Region size

For a region scale `L` on sphere radius `R`, the best-aligned positional chart
residual has characteristic scale `L³/R²`. Treating half a block as a rough
discrete threshold gives the diagnostic ceiling

```text
L ≈ (R² / 2)^(1/3)
```

This is a projection-dependent heuristic, not a hard atlas theorem. It explains
why kilometer-scale frozen regions are locally cheap on a planet while a tiny
lab sphere needs many transitions.

## Multiple observers

The server owns regions, block IDs, and transition records. Each observer owns
only a presentation chart. Nearby interacting players must resolve their exact
cores to the same owner cells; distant raster images may differ.

If two players attempt to materialize the same region concurrently, its frame,
phase, and edge transitions must be derived deterministically or committed once
by the authority. Pure "first player's parent wins" is not acceptable.

## Current implementation boundary

Experiment 003 implements frozen region records, frame and phase transitions,
loop composition, three seeding policies, and a stable owner-region house ID
set. It is a wallpaper simulator beside the existing moving-raster experiment.

Experiment 004 now supplies that integration slice: voxel and raster display
cells resolve through deterministic frozen owner regions, terrain samples use
the resulting owner cells, edits persist as regional `BlockId`s, and the
20-block house returns through the holonomy loop under owner relock. See
`experiment-004-regional-placement-results.md`.

The remaining presentation gap is to replace immediate owner relock with an
explicit protected-core and annulus handoff, then measure its remesh and pop
budget under arbitrary approaches and multiple observers.

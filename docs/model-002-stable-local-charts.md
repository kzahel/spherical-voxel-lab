# Stable local charts: current working model

## Status

This document records the working model after Experiment 001 exposed the
difference between continuous spherical geometry and a persistent voxel
lattice. It is a design hypothesis, not yet a claim that Minecraft-compatible
simulation semantics have been solved.

The current implementation now measures chart drift and raster churn across a
wide range of planet scales. It does not yet provide a canonical discrete
spherical block complex or guarantee that the protected region remains fixed.

## One block semantic

Minecraft does not distinguish authored blocks from generated terrain after
generation. The spherical model should preserve that property:

- every block has the same identity, state, collision, and persistence rules;
- stabilization must depend on visible geometry, not provenance;
- a natural cliff and a constructed wall receive the same protection;
- an object-local grid may be a diagnostic, but cannot be the foundational
  persistence rule for buildings alone.

Experiment 001 still stores terrain as a continuous sampled field and edits as
oriented spherical footprints. That is useful for exposing rasterization
failure, but it is not the final semantic model. A future canonical-block
experiment must assign persistent IDs and adjacency to all blocks before local
charts merely unfold them for an observer.

## Separate simulation from observer embedding

The intended ownership split is:

```text
canonical spherical world
  block and entity IDs
  block states and neighbor relationships
  canonical surface anchors and tangent orientations
              |
              +-- player A chart --> flat square local view
              +-- player B chart --> another flat square local view
```

The server or canonical simulation must never use a player's rendered `xyz` as
the authoritative position. A local chart is an observer-specific embedding of
canonical identities.

The desired local contract has concentric regions:

1. **Exact interaction region.** Cell mapping is one-to-one and stable. Combat,
   collision, placement, and ray casts must fit inside it.
2. **Protected visible region.** Any visible block boundary strongly resists a
   discrete mapping change. This protection is independent of authorship.
3. **Transition annulus.** Phase slips, duplicate images, collapsed samples,
   LOD replacement, and other reconciliation are allowed here.
4. **Unseen world.** The observer has no local embedding to preserve.

The world must be substantially larger than the view and transition radii. In
an intentionally illegal tiny world the annulus overlaps itself, multiple
images of one canonical cell or entity appear, and there may be no place to
hide reconciliation.

## Preferred orientation

Pure parallel transport minimizes immediate rotation, but makes the frame
path-dependent. A loop can return to its starting position with a rotated
square raster. A path-independent geographic frame instead derives north and
east from a fixed planetary axis:

```text
east  = normalize(northPole cross position)
north = position cross east
```

This gives the same preferred orientation whenever an observer returns to a
position. It fails at the two poles and changes rapidly near them. A square
grid only needs orientation modulo a quarter turn, but that symmetry does not
remove the global topological obstruction.

The lab compares three recenter frames:

- **Geographic:** deterministic north/east, path-independent, polar failure.
- **Minimum drift:** directly transport the previous chart to the new anchor;
  locally gentle but history-dependent.
- **Player/path frame:** inherit the transported player frame; deliberately
  exposes loop holonomy and the effect of player yaw on rasterization.

Orientation is only half of the problem. Stable voxels also require grid phase:
two charts may agree on north while their cell boundaries differ by half a
block.

## What “polar cap size” means

The mathematical geographic-frame singularity is a point. A polar cap is the
engineering region in which the system is allowed to absorb its consequences.
It is not a physical hole or intrinsically large singularity.

- A small cap keeps ordinary behavior over more of the world, but must perform
  abrupt orientation and grid-phase corrections.
- A large cap can collapse circumference or change phase gradually, but makes
  unusual behavior geographically widespread.
- Concentrating all square-grid reconciliation into only two caps may require
  severe or degenerate discrete topology there. Two caps are an atlas proposal,
  not proof that a conventional quadrangulation has only two ordinary defects.

The cap should eventually be derived from an allowed drift threshold and view
radius rather than chosen only by appearance.

## Local scale and measurable drift

Let:

- `R` be planet radius in block units;
- `d` be distance from the player to an observed cell;
- `s` be player movement between chart centers;
- `K = 1/R^2` be Gaussian curvature.

After removing the best flat translation and rotation, nearby normal-coordinate
charts differ at the scale

```text
curvature drift per recenter  ~ K s d^2 = s d^2 / R^2
edge-to-center drift          ~ d^3 / R^2
```

Projection constants vary, and a chosen geographic gauge can add a larger
frame-rotation term. Near ordinary latitudes that term is roughly proportional
to `s d / R`; it grows rapidly toward a geographic pole.

For a 6,371 km radius and a 16-chunk (256 block) view, intrinsic curvature
across one view is far below one voxel. The important experimental question is
not whether floating-point positions moved, but whether movement crossed a
discrete threshold and changed a block or an exposed mesh column.

Each recenter therefore records, by player-relative offset:

- continuous chart displacement in voxel units;
- maximum and RMS visible displacement;
- integer cell-slot changes;
- changed rendered column signatures (material, height, or placed probe);
- changes falling within the configured protected radius;
- cumulative changed-column count.

The raster drift overlay uses these thresholds:

```text
blue       less than 0.01 voxel
green      less than 0.10 voxel
yellow     less than 0.25 voxel
orange     less than 0.50 voxel
magenta    0.50 voxel or more
```

These measurements let the lab answer how a chunk changes while travelling
from the edge of view to the player, rather than inferring cost from curvature
alone.

The diagnostic-spacing control can sample every block or one point per
16-block chunk. Chunk spacing makes a 16-sample view represent 256 blocks while
keeping the browser workload small. It measures block-coordinate drift at the
sampled points; it is not a claim that unsampled blocks inside the chunk are
unchanged.

## Meshing constraint

If recentering changes which canonical material occupies a displayed cell,
neighbor occlusion and exposed faces can change, so some remeshing is real. A
production-worthy design should maintain this invariant:

> Moving or recentering does not remesh an unchanged canonical chunk in the
> exact region.

Cheap operations include reusing a cached chunk mesh, applying a translation or
quarter-turn instance transform, reassigning an outer view slot, and displaying
one cached mesh through more than one distant lift. Expensive discrete
reconciliation should be rare, cached, outside interaction range, or confined
to special atlas regions.

The current “changed mesh columns” metric is deliberately conservative and
simple: it counts changed column signatures at the same player-relative slots.
It is not yet a greedy-mesher face count or timing benchmark.

## Multiple players and entities

Each player may use a different chart. Blocks and entities remain canonical,
while every client computes its own local image.

- Nearby entities must be mapped bijectively and stably before interaction.
- A distant entity may move visually when the observer's chart changes.
- Canonical entity orientation is stored against a canonical tangent reference,
  not against the observing player's chart.
- In an illegal wrapped view, one entity can have multiple visible lifts. They
  share one identity; the client must select one interactive lift or render all
  only as a diagnostic.

Two observers need not agree on remote Euclidean coordinates. They must agree
on canonical identity, state, adjacency, and all local interactions.

## Next implementation steps

1. Track a canonical sample's complete history from outer annulus to chart
   center instead of reporting only the latest recenter.
2. Add a protected-core policy that rejects or defers a candidate recenter when
   it would change a protected cell, with an explicit forced-transition event
   when patch coverage runs out.
3. Weight protection by all visible block boundaries rather than by authored
   probes.
4. Compare observer charts for two independently moving players.
5. Replace the continuous terrain/edit split with candidate canonical block
   substrates and measure whether stable identity and ordinary local adjacency
   survive.

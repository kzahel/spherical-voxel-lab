# Experiment 004: regional placement and immersive traversal

## Status

First end-to-end regional placement slice implemented on 2026-07-17.

The main voxel bubble now resolves every displayed horizontal cell through a
deterministic frozen owner region before sampling terrain or applying an edit.
The same persistent block IDs survive chart movement, recentering, the
transport triangle, and owner relock.

## Canonical regional substrate

The lab uses a cube-map partition to select storage regions without claiming a
planet-wide voxel lattice. A region ID contains:

```text
cube face : subdivisions : tile u : tile v
```

Each region then owns its own frozen tangent frame, phase, and integer local
cells:

```text
BlockId(regionId, localX, localY, localZ)
```

The cube map is an indexing policy, not player geometry. The player still sees
one ordinary flat square chart. Cube-face boundaries and corners are
deterministic gauge boundaries where transition correction may concentrate.

The target owner-region span is adjustable from 4 through 24 blocks. The
actual span is quantized so every cube face has an odd number of tiles; this
places a region anchor at the center of each face and keeps the default spawn
from straddling four regions.

## Terrain and edits share identity

Rasterization now follows this sequence:

1. Map the display cell center to canonical spherical geography.
2. Select its deterministic owner region.
3. Round in the frozen owner grid to a regional cell.
4. Sample procedural terrain at that owner cell's canonical center.
5. Look up persistent edits by owner-region block ID and overlapping frozen
   footprint.

Generated terrain and placed blocks therefore resolve through the same
horizontal owner cell. Terrain remains procedural rather than serialized, but
there is no separate authored coordinate system.

An overlapping block owned by a neighboring region can still appear in the
current chart. Stored blocks retain one simulation identity even if a distant
rasterization shows zero, one, or multiple display images.

## Owner relock and the house return test

`Build test house` creates a 7-by-5 rectangular outline containing 20 blocks in
one frozen owner grid. `House return loop` transports the player around the
octant spherical triangle, which returns with 90 degrees of holonomy.

Near stored geometry, chart selection prefers its frozen owner frame. On
return, the lab relocks to that frame before evaluating the structure.

Default result at radius 18 blocks and target region span 8 blocks:

```text
stored house blocks        20
surviving block IDs        20
visible images on return   20
owner hash                 b1a46c19
transport holonomy         -90 degrees (traversal sign)
return result              stable
```

The important observation is not that holonomy vanished. The transported
player frame still returns rotated. Persistent blocks do not inherit that
rotation: owner relock chooses their frozen presentation frame again.

The current handoff is immediate and measured as a normal chart recenter. A
production experiment still needs to stage correction through an annulus and
verify that protected cells do not pop during approach.

## Fullscreen first-person mode

The voxel bubble now has an immersive first-person presentation over the same
player, chart, cells, and regional store:

- continuous WASD movement at four blocks per second;
- Q/E or arrow-key continuous turning;
- pointer-lock mouse look after clicking the world;
- touch-drag look;
- press-and-hold touch movement and turning;
- reticle placement and removal;
- browser fullscreen when available, with a fixed-screen fallback on mobile.

The first-person camera is exclusively player-owned while the mode is active:
the orbit controller neither processes input nor updates the camera. Forward
movement follows the horizontal reticle heading, right-turn input rotates the
view toward chart east, and the touch movement buttons use a conventional
three-column directional pad.

Turning and sub-threshold movement update only the camera and player pose.
Terrain instances are rebuilt when the chart actually recenters or world state
changes, not on every animation frame. This makes the remeshing cadence visible
and keeps continuous movement usable without pretending the lab already has a
chunk mesher.

## First-person readability and frame diagnostics

The original terrain signal varied only with angular position. Increasing the
planet radius therefore made a fixed block-sized neighborhood converge toward a
flat, single-colored patch. Terrain now combines that planetary biome signal
with deterministic signals expressed in physical surface distance. A 48-block
neighborhood consequently retains hills, shorelines, and material changes at
radius 18 and at planetary radii. Visible terrain heights currently range from
1 through 8 blocks. This is diagnostic terrain rather than a world generator,
but it makes translation and rerasterization legible.

First person deliberately separates terrain material from atlas diagnostics.
Grass, rock, sand, water, and snow keep their normal material colors; the
orange and pink churn tints remain available in the non-immersive diagnostic
view. Three always-visible boundaries explain the presentation contract:

- the cyan circle encloses the protected exact core; a changed block assignment
  here is counted as a protected violation;
- the white circle is the configured visible boundary. Cells between cyan and
  white still resolve to canonical owner-region block IDs, but this annulus is
  where a future staged reconciler is allowed to absorb display changes;
- the purple square is the edge of the sampled chart patch. The dark area
  between white and purple is a diagnostic halo outside the promised view.

`View -` and `View +` in the immersive HUD adjust the actual visible radius,
not merely a camera setting. The supported range is 2 through 48 blocks and
the sampled patch automatically grows to leave a four-block halo. Entering
first person also selects one sample per block so a prior chunk-spaced
diagnostic setting cannot make the control appear ineffective.

Ordinary first-person recentering now parallel-transports the current chart to
the new player anchor. It is the minimum-rotation handoff: crossing a storage
region or a recenter threshold does not intentionally turn the view. The HUD
reports the last presentation choice and its local frame correction, for
example `transported frame · Δ0.0°`. A nonzero value is therefore observable
rather than an unexplained camera twitch. The distinct `owner relock` label can
carry a nonzero correction when the player enters the protected neighborhood
of frozen authored geometry; that remaining transition is the annulus-staging
problem the lab is intended to expose.

## Current limitations

- No collision, jumping, gravity, vertical placement selection, or entity
  simulation is modeled.
- Regions and edits live only in browser memory; there is no save format or
  server authority yet.
- Primary terrain ownership is a hard cube-map partition. Boundary
  correspondence and halo conflict policy remain approximate.
- Owner relock is immediate rather than protected-core/annulus staged.
- Radius rings are presentation diagnostics. They follow the player between
  remeshes but do not yet visualize individual cell correspondences or deferred
  reconciliation work.
- The automated return path starts and ends at the same canonical direction;
  arbitrary multiplayer approach paths remain future work.

## Validation

Unit tests cover deterministic owner lookup, exact frozen-region cell
round-tripping, and structure-hash persistence. Browser tests cover manual
placement, the 20-block owner-return loop, continuous desktop movement,
fullscreen entry/exit, physical-scale terrain variety, adjustable rendered
radius, zero-turn transported recenters, phone layout, and press-and-hold phone
movement.

# Experiment 002: chart drift at scale

## Status

First measurable slice implemented on 2026-07-17. Protected-core preservation,
cell-lineage history, and multiple observers remain future work.

## Implemented controls

- Logarithmic planet radius from 3 blocks to 10,000 km.
- Block-spaced and 16-block chunk-spaced diagnostic sampling.
- Configurable visible, protected, and patch radii.
- Geographic, minimum-drift, and player/path recenter frames.
- Exponential, gnomonic, and stereographic projections.
- Every-step, threshold, and manual recenter policies.

The globe is rendered at a fixed display size while its chart calculations use
the selected physical radius. This avoids floating-point rendering scale from
obscuring the chart math at planetary radii.

## Implemented measurements

Every accepted recenter compares the old and new player-relative chart after
ordinary player translation is removed. The lab reports:

- maximum and RMS continuous displacement in block/voxel units;
- sampled points crossing an integer block coordinate;
- rendered material/height/feature columns that changed at the same local slot;
- any of those changes inside the protected radius;
- cumulative changed-column count.

The raster can display continuous drift separately from integer cell and mesh
column changes. The protected and visible radii remain visible in every raster
mode.

## Planetary-scale evidence

An automated browser test configures approximately Earth scale, samples one
point per 16-block chunk, and uses a 16-sample visible radius: a 256-block
radius view. After moving and recentering by one chunk, the exponential
geographic chart reports:

```text
planet radius             approximately 6,060 km
view radius               16 chunks / 256 blocks
movement                  1 chunk / 16 blocks
maximum sampled drift     9.5e-9 block
RMS sampled drift         3.9e-9 block
integer sample flips      0
changed mesh columns      0
protected-region changes  0
```

This is consistent with the local-curvature expectation: at planetary scale an
ordinary view is effectively flat, and floating chart displacement need not
cross a voxel boundary. It does not yet prove that every unsampled block inside
each chunk is unchanged; chunk spacing is a sparse diagnostic mode.

At the default radius of 18 blocks, the same measurement becomes visibly
nonzero. Unit tests verify that tiny-sphere drift is substantially larger while
identical charts report numerical zero.

## Interpretation

The immediate result supports a thresholded strategy: retain cached meshes while
continuous chart residual remains sub-voxel, and perform discrete work only
when a measured integer or column signature actually changes. It weakens the
assumption that ordinary player movement necessarily causes widespread
remeshing on a realistically large world.

The dominant risks now move to:

- the grid-phase rule rather than curvature alone;
- rapid geographic-frame rotation near poles;
- accumulated history and return-path behavior;
- forced transitions when a protected chart exhausts its patch margin;
- canonical block identity and adjacency;
- disagreement between nearby observers.

## Validation

The slice passes unit math/drift tests, strict TypeScript typechecking,
production build, desktop browser interaction, the global holonomy loop, and a
390-by-844 touch viewport.

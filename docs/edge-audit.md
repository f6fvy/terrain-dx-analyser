# Audit: ray profiles at the grid edges (original app)

Source: `getProf()` in the `core` script of the original app's `index.html` (upstream repository).

## Behaviour
- Rays are sampled at `STEPS` (20 m steps to 1 km, 50 m to 4 km, 150 m to 12 km,
  400 m to 25 km; `NS` samples). Each sample is the nearest grid cell (`Math.round`).
- Inside the grid: `s = sea[i]`, `h = sea ? 0 : elev[i]`.
- **Outside the grid (x<0, y<0, x>=W or y>=H): `h = 0` and `s = 1`, i.e. open sea at 0 m.**
  The ray is not stopped; it keeps sampling "sea" up to 25 km.
- Earth curvature (4/3 radius) is subtracted in both cases: `Hh = h - d^2/(2*RE43)`.

## Consequences
1. The grid is 892 x 1053 cells at 20 m (about 17.8 x 21.1 km) for Chichijima, so a
   25 km ray from almost any cell leaves the grid. Beyond the edge the model sees flat
   sea: no terrain can raise the horizon, and the reflection point (first ray/ground
   intersection in `siteGain`) can fall on this virtual sea with er=80, s=5.
2. This is correct for Chichijima (the island is surrounded by the Pacific, and the
   bbox covers the whole island), but it is **wrong for any inland or coastal site**: land
   beyond the grid edge (mountains, plains) is replaced by sea. This biases the horizon
   angle low (optimistic take-off) and the reflection coefficient (sea instead of land).
3. Neighbouring islands (Hahajima, 50 km south) are beyond 25 km, so no effect here.
4. The edge cells of the bbox itself are scored like any other cell; there is no
   "buffer, not scored" notion in the legacy code.
5. Minor: `distSea` (distance to sea, used for the vertical-antenna radial loss) only
   propagates inside the grid, so it assumes no sea outside for land cells near the edge
   (the opposite assumption to `getProf`). Harmless on Chichijima, wrong elsewhere.

## Decisions and status
- Step 1 kept the legacy behaviour unchanged (outside the grid = open sea at 0 m): it is correct
  for Chichijima and required for the bit-for-bit regression check (`npm test`).
- Step 2 (dynamic mode, implemented): the grid is the scored area plus a buffer of
  `ceil(25 km / tile size)` tiles per side, so no scored cell has a ray leaving the grid
  (`planArea` in `src/engine/tiles.js`; tested). Clicks are restricted to the scored area.
  Beyond the buffer the legacy behaviour (open sea) still applies, but only for rays that cannot
  start from a scored cell. `distSea` saturates at 65 535 m, which is irrelevant for the model
  (the radial-loss term is constant beyond ~170 m).

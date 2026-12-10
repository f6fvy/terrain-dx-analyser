# terrain-dx-analyser

Browser-only terrain-gain screening tool for amateur radio (HF) antenna sites: it estimates
the terrain gain (dB, versus the same antenna over flat average ground) toward EU, NA, JA
and VK/ZL, and shows a simplified propagation "wheel" (foF2, D-layer absorption, auroral
oval, ITU-R P.372 noise). It is a screening tool, not VOACAP or NEC. English-only UI.

Status: **step 1 (refactor) done**: the single-file Chichijima app is split into ES
modules driven by a `SITE` config. Step 2 (any location on Earth) is in progress, see
`brief.md`.

## Run
Static site, no build step. ES modules need an HTTP server (not `file://`):

```
python -m http.server 8080      # or: npm run serve
```
then open <http://localhost:8080/>. It works unchanged on GitHub Pages.

## Layout
```
index.html, css/style.css
src/main.js            bootstrap: site -> grid -> UI
src/state.js           shared mutable state
src/engine/            pure code, no DOM (worker, Node tests)
  core.js              ray profiles, two-ray ground model, terrain gain per cell
  worker.js            module Web Worker running core.js over a list of cells
  job.js, targets.js   analysis job and EU/NA/JA/VK sectors from the site position
  propagation.js       foF2, absorption, noise, REL (takes a ctx instead of reading the DOM)
  geo.js, grid.js      great circle, locator, distance to sea, DEM decoding
src/site/              site configuration
  chichijima.js        the SITE object (bbox, centre, RES, projection, tz, POI, DEM, imagery)
  projection.js        grid <-> lat/lon (linear = legacy; Mercator comes in step 2)
  loader.js            DEM loader
src/text/              UI strings (English) + per-site strings from the SITE object
src/ui/                map, heat map, controls, space weather, point detail, wheels
data/chichijima/       DEM (gzip Int16) and GSI imagery extracted from the legacy file
legacy/index.html      original, unmodified (reference and regression baseline)
test/regression.mjs    new modules vs. legacy
tools/                 one-off scripts used to split the legacy file (kept for provenance)
docs/edge-audit.md     behaviour of ray profiles at the grid edges
```

### The `SITE` object
Everything that was hardcoded for Chichijima is read from it: `bbox`, `center`, `res`
(metres per cell), `projection`, `tz` (`{offset, label}`), `fitBox`, `dem`, `basemaps`,
`hires`, `poi`, `strings` (title, attribution, terrain text), `attribution`.

The UI is English only (the original ja/en switch was dropped on purpose). The Japanese
local names of the Chichijima points of interest are kept as secondary labels.

## Tests
```
npm test
```
Cuts the engine and model code out of `legacy/index.html`, runs it in a Node `vm` sandbox
and compares it with the new modules on the same inputs: DEM decode, distance to sea,
lat/lon <-> grid, targets, ray profiles, `cellAdv` terrain gain (about 9700 combinations of
cell, band, polarisation and target, including every POI) and `pathCalc` (4750
combinations). Current result: **all identical to legacy (max difference 0)**.

## Credits
Based on [Chichijima-DX-analyzer](https://github.com/ds1tuw-sudo/Chichijima-DX-analyzer)
by ds1tuw-sudo, reused and adapted with the author's permission. The original is kept
unmodified in `legacy/index.html`. The MIT license was requested from the original author;
confirmation is pending.

Data: elevation from GSI Japan DEM10B (processed, 20 m grid), imagery from GSI tiles,
space weather from NOAA SWPC. The app is not made or endorsed by GSI.

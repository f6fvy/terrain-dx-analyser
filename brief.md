# Task: generalize Chichijima-DX-analyzer to any location on Earth

Language rules: write all code, comments, documentation and commit messages in English.

## Context and licensing
The original project is https://github.com/ds1tuw-sudo/Chichijima-DX-analyzer (a single
`index.html`, ~3.6 MB). Its author gave permission by email to reuse and adapt the code
(no license file in his repo; I asked him to confirm MIT).
- Put a copy of the original as `legacy/index.html` (reference and regression baseline).
- Add a `LICENSE` (MIT) and a README "Credits" section: "Based on Chichijima-DX-analyzer
  by ds1tuw-sudo" with a link.

## What the original does
A static, browser-only app (vanilla JS, Canvas 2D, Web Workers, localStorage, no external
libraries). It estimates the terrain gain (dB, vs. the same antenna over flat average
ground) of an amateur radio antenna on Chichijima (Ogasawara, Japan), and shows a
simplified propagation "wheel" (foF2, D-layer absorption, auroral oval, ITU-R P.372
noise). It is a screening tool, not VOACAP/NEC. UI is bilingual (ja/en).

## Hardcoded for Chichijima (remove or parametrize)
- `BB={N:27.205,S:27.015,W:142.105,E:142.285}` (analysis bounding box).
- `RES=20` and `MLON=111320*Math.cos(27.11*D2R)` (resolution, longitude scale),
  plus the linear lat/lon<->grid conversion (`MLAT`, `MLON`, `ll2g`).
- `DEMD={W:892,H:1053,b64}`: embedded gzip+base64 Int16 elevation grid (tenths of m,
  -32768 = sea), decoded in `loadEmbedded()` and consumed by `setDEM()`.
- `OVD` (photo/std base maps, WebP) and `HID` (high-res tiles): embedded GSI imagery.
- `POI` (~60 points), `CENTER=[27.075,142.205]`, `fit()` with hardcoded lat/lon.
- JST display: `(h+9)%24` offset and "JST" labels (wheel, tooltip, checkbox).
- UI strings and the `ABOUT` text mentioning Chichijima and GSI.

## Already generic (do not rewrite)
- Terrain gain engine in the worker: per-azimuth ray profiles up to 25 km, 4/3 Earth
  radius, two-ray model, sea (er 80, s 5 S/m) vs land (er 13, s 0.005), dipole and
  vertical patterns, clamp to [-20, +12] dB.
- Propagation functions (`zen`, `gmLat`, `foF2`...) take arbitrary lat/lon.
- Target azimuths via great circle (`gc`); targets EU/NA/JA/VK defined in `TG`.
- NOAA SWPC space weather fetch (f107, planetary K) cached in localStorage.

## Goal
Work for any location in the world, staying 100% static (GitHub Pages compatible,
no backend, no server-side compute).

### Step 1: refactor
- Split the single file into modules: engine/worker, UI, site configuration, i18n.
  Keep it vanilla JS, no framework, keep ja/en i18n.
- Introduce a `SITE` config object (bbox, center, resolution `RES`, timezone offset,
  POI list, DEM source). Every hardcoded value above must read from it.
- Keep Chichijima as the default sample site and verify identical results versus
  `legacy/index.html` on a few points (regression check, report the differences).
- Before changing anything, review how ray profiles behave at the edges of the grid
  (what is assumed beyond the grid: sea? zero?) and report it.

### Step 2: dynamic mode (any location)
- World map to pick a location (click or lat/lon input). Online base map
  (OpenStreetMap and/or satellite) instead of embedded images, with attribution.
- Elevation from AWS Terrain Tiles (Terrarium PNG,
  https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png, CORS open).
  Decode: elevation = (R*256 + G + B/256) - 32768 m. Sea = elevation <= 0.
- No resampling: use native tile pixels (Web Mercator, square pixels). Pick the zoom
  whose ground pixel size (156543*cos(lat)/2^z m) is closest to 30 m at the site
  latitude (range ~21-42 m). Make `RES` a per-site variable. Replace the linear
  lat/lon<->grid conversion with Mercator; use the local scale for distances.
- Analysis area = integer number of tiles centered on the selected point (default
  3x3 tiles, about 30 km), user-extendable up to about 100x100 km. Add a terrain
  buffer of tiles around it (about 3 extra tiles per side, i.e. 25 km), used for
  the horizon only and not scored.
- Large areas: heatmap on a coarse stride (500 m - 1 km); full-resolution analysis
  only for the clicked point. Cap memory (~100 MB for the elevation grid): warn or
  auto-coarsen above the cap, and show an estimated compute time.
- Timezone: show UTC and local time (selectable or from longitude), not hardcoded JST.
- Ground constants (er, sigma) selectable: average, wet, rock, sand.
- POI: none by default for new sites; keep user-saved points (localStorage `cdx-my`).
- Cache downloaded tiles (IndexedDB). Display DEM source and attribution in the UI.
- Optional: higher-precision source for Japan (GSI DEM10B).

### Step 3 (optional): offline use
A "download this area for offline use" button that stores the tiles for the selected
area in IndexedDB, so a site can be analyzed without a connection in the field.

## Constraints
- Single static site (HTML + JS modules), no backend, hostable on GitHub Pages.
- Computation in Web Workers; the UI must stay responsive.

## Testing
- Chichijima (regression versus legacy), one mountainous site, one flat coastal site.
- Benchmark and report timing for ~30x30 km at ~30 m and ~100x100 km with coarse stride.

## Deliverables
Working code, README (usage, data sources and attributions: AWS Terrain Tiles and the
underlying DEMs, OpenStreetMap, NOAA SWPC, GSI if used, credits to the original author),
LICENSE, and a list of known limitations (~30 m DEM resolution, Mercator scale variation
over large areas, compute and memory limits, 25 km ray length).

## First target site
Britanny - latitude: 48.3512297693648 longitude: -3.964004516601563
## Typical terrain
[mountain / coast / plain]

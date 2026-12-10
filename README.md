# Terrain DX Analyser

Browser-only terrain-gain screening tool for amateur radio (HF) antenna sites. For any place on
Earth it estimates the terrain gain (dB, versus the same antenna over flat ground of the same
type) of a vertical 1/4 wave antenna, averaged over all directions (heat map) and toward NA, SA, EU,
AF, JA and VK/ZL (selected point), and shows a simplified propagation "wheel" (foF2, D-layer
absorption, auroral oval, ITU-R P.372 noise). It is a screening tool, not VOACAP or NEC.
English-only UI, all times in UTC. 100 % static: HTML + JS modules, no backend, hostable on
GitHub Pages. Computation runs in a Web Worker.

**Live site: <https://f6fvy.github.io/terrain-dx-analyser/>**

Based on [Chichijima-DX-analyzer](https://github.com/ds1tuw-sudo/Chichijima-DX-analyzer) by
ds1tuw-sudo (see Credits).

## Run
ES modules need an HTTP server (not `file://`):

```
npm run serve        # node tools/serve.mjs 8080, no-cache static server
```
then open <http://localhost:8080/>. Any static host works (`python -m http.server`, GitHub Pages).
No build step, no dependencies.

## Use
1. **Location card**: type a latitude/longitude, or press *Pick on world map* and click
   (OpenStreetMap or satellite base map; the red square is the area that will be analysed, the
   dashed one the terrain buffer). Choose the area size, then *Analyse this location*.
   A link such as `/#48.3512,-3.9640,3` (lat, lon, tiles across) opens a location directly.
2. **Heat map** (map): terrain gain for the chosen band, antenna, target and ground, on a coarse
   lattice (*Analysis grid* shows the spacing, the number of cells and the estimated time).
3. **Click** inside the dashed area (the "Sectors show" menu chooses whether the map sectors show terrain gain or antenna gain): full-resolution analysis of that point (table per target,
   skyline, take-off profile, elevation pattern, propagation wheels). Target bearings, sector widths,
   distances and take-off bands are recomputed from the clicked point (they move little for distant
   regions, noticeably for nearby ones). Click a row of the table to show that target's profile and
   elevation pattern. Points can be saved
   (stored in `localStorage` key `cdx-my`).
4. **Ground**: average (er 13, sigma 0.005 S/m, the legacy value), wet, rock or dry sand. It applies
   to land reflections and to the flat-ground reference, so the gain isolates the relief.
5. **Offline**: *Download for offline use* stores the elevation tiles of the planned area in the
   browser (IndexedDB). Analysed areas are cached automatically. Offline, use the *Hillshade*
   base map (OpenStreetMap/Esri tiles are not stored). The page itself must be served locally or
   already cached by the browser (there is no service worker).

### How the dynamic mode works
- Elevation: AWS Terrain Tiles, Terrarium PNG (`elevation = R*256 + G + B/256 - 32768` m), native
  pixels in Web Mercator, no resampling. The zoom whose ground pixel (`156543*cos(lat)/2^z` m) is
  closest to 30 m is used (21-42 m); the scale at the selected latitude is applied everywhere.
- Analysis area: an odd number of tiles centred on the point (default 3x3, about 20 km), plus
  `ceil(25 km / tile)` buffer tiles per side, used for the horizon only and never scored. Sea is
  elevation <= 0.
- Memory cap: the grid (elevation Float32 + sea mask + distance to sea Uint16 = 7 bytes/pixel) is
  limited to ~100 MB. Larger requests are coarsened automatically (lower zoom) and the UI says so.
- Large areas: the heat map is computed on a lattice of 100 m to 1 km; only the clicked point is
  analysed at full resolution. The worker keeps the grid and processes cells in interruptible chunks.

## Layout
```
index.html, css/style.css
src/main.js            bootstrap
src/state.js           shared mutable state
src/engine/            pure code, no DOM (worker, Node tests)
  core.js              ray profiles, two-ray ground model, terrain gain per cell
  worker.js            module Web Worker: holds the grid, runs cells, computes distance to sea
  tiles.js             Web Mercator maths, area planning, Terrarium decoding, grid assembly
  ground.js            selectable ground constants
  job.js, targets.js   analysis job; EU/NA/JA/VK sectors from the site position
  propagation.js       foF2, absorption, noise, REL
  geo.js, grid.js      great circle, locator, distance to sea, DEM decoding
src/site/
  dynamic.js           builds a SITE for any location from a tile plan; tile layer definitions
  projection.js        grid <-> lat/lon (Mercator for the dynamic mode; a linear mapping for the original fixed grid)
  tilestore.js         IndexedDB tile cache, download with retries, browser PNG decoding
src/text/              UI strings (English) + per-site strings from the SITE object
src/ui/                map, world map, location, heat map, controls, space weather, point detail, wheels
test/                  regression.mjs (vs the original app, local only), dynamic.mjs (tiles, projection, engine, live tiles)
tools/                 serve.mjs, benchmark.mjs
docs/                  edge-audit.md, benchmark.md
```

## Tests and benchmark
```
npm test                       # regression vs the original app (if present locally) + dynamic-mode tests (live tiles if online)
node tools/benchmark.mjs       # timings on real tiles, writes docs/benchmark.md
```
- `test/regression.mjs` cuts the engine and model code out of the original app's `index.html`, runs it in a Node
  `vm` sandbox and compares it with the new modules on the same inputs (DEM decode, distance to sea,
  lat/lon <-> grid, targets, ray profiles, ~9700 terrain-gain combinations, ~4750 propagation
  combinations). Result: **identical to legacy (max difference 0)**. The new ground parameter
  defaults to the legacy constants.
  This test is **local only** and was run against upstream commit `f41785a` of
  [the Chichijima-DX-analyzer repository](https://github.com/ds1tuw-sudo/Chichijima-DX-analyzer), the last version
  whose `index.html` embedded its elevation and map data (3.68 MB). The upstream author has since changed the app to
  download the GSI tiles when it runs, so the current upstream file no longer contains that data and the DEM-decoding
  step of the test does not apply to it. The test needs that older file in `legacy/` (get it from the upstream history),
  plus the Chichijima data extracted from it in `data/chichijima/` and `src/site/chichijima*.js`; neither is part of
  this repository, because they contain GSI map data. Without them the test is skipped.
- `test/dynamic.mjs`: tile maths against the standard slippy-map formula, Terrarium decoding, grid
  assembly, Mercator projection (incl. antimeridian), engine sanity on synthetic terrain (flat land ~ 0 dB,
  ridge in the EU direction costs gain), and real tiles for Brittany (centre 287 m, summit of the
  area 379 m for Roc'h Trevezel 384 m). Browser PNG decoding was checked bit-for-bit against the Node decoder.
- Test sites: Chichijima (regression, local), Monts d'Arree in Brittany (48.351, -3.964, hills), Chamonix
  (45.92, 6.87, mountains), Mont-Saint-Michel bay (48.636, -1.511, flat coast).

Benchmark summary (Intel i5-10600, one thread = one worker; job: 4-region average, horizontal
dipole, 20 m band; about 0.5-0.6 ms per cell; details in [docs/benchmark.md](docs/benchmark.md)):

| Area | Grid | Lattice 100 m | 250 m | 500 m | 1 km |
|---|---|---|---|---|---|
| ~32 km at 25 m/px (Brittany) | 3328² (78 MB) | 45 s | 7.5 s | 2.0 s | 0.6 s |
| ~34 km at 27 m/px (Chamonix) | 3328² | 50 s | 11 s | 2.5 s | 0.6 s |
| ~117 km at 51 m/px (coarsened) | 3328² | ~8 min (extrapolated) | 62 s | 16 s | 4.1 s |

Loading ~170 tiles takes about 2-4 s here once cached; a first download is ~10-23 MB depending on the terrain.
The clicked point (all targets, skyline, profile, pattern, wheels) takes ~65-90 ms in the browser.

## Known limitations
- **DEM resolution**: ~30 m (SRTM-class) in most places; features smaller than that, vegetation and
  buildings are not seen. In some regions Terrarium is much coarser (GMTED/ETOPO, 250 m to 1 km).
- **Mercator scale**: pixels are square in Web Mercator; ground distances use the scale at the selected
  latitude everywhere. Over 100 km at 48 degrees N the scale varies by about 1.7 %. Azimuths are exact
  (Mercator is conformal).
- **25 km rays**: terrain beyond 25 km is ignored; beyond the buffer, rays see open sea at 0 m.
- **Compute and memory**: ~100 MB cap on the grid (about twice that while the worker holds a copy);
  a single worker (no SharedArrayBuffer on GitHub Pages); cost is ~0.5 ms per cell, so fine lattices
  over large areas take minutes (the UI estimates the time and defaults to a lattice under ~6 s).
- **Sea = elevation <= 0**: land below sea level (polders, Dead Sea shore) is treated as sea; lakes and
  rivers are land at their surface elevation.
- **Targets**: the six regions (NA, SA, EU, AF, JA, VK/ZL) are fixed lists of cities. Only the vertical 1/4 wave
  is analysed (the horizontal dipole and long-path targets of the original were removed). A site inside a region (EU from Brittany) gets a very
  wide sector and a high take-off angle; read that row as local coverage, not DX.
- **Model**: inherited from the original (screening only): flat-ground values come out 1-2 dB below
  NEC/EZNEC, no Es, no long path in the heat map, ground constants are typical values.
- **Not HFTA**: this tool ranks places, it does not design an antenna system for a chosen site. For each
  azimuth and take-off angle it finds where a ray going down from the antenna first meets the terrain and
  computes one ground reflection there (Fresnel coefficients for the chosen ground or sea, corrected for
  the local slope), plus an approximate knife-edge-style loss when the horizon blocks the angle (capped at
  30 dB). The antenna is an ideal vertical 1/4 wave (analytic pattern, approximate radial loss); there is
  no Yagi, stack, or antenna-pattern file, and no comparison of mast heights or configurations. HFTA
  (distributed with the ARRL Antenna Book) works on a terrain profile for one chosen azimuth, with a more
  detailed ray-based treatment of reflection and diffraction along it and real antenna patterns, so it is
  the right tool once a site is chosen. The values here have not been compared with HFTA or NEC beyond
  the 1-2 dB flat-ground offset above; use them to choose where to look, then check the short list with
  HFTA or NEC. This description of HFTA is from general knowledge, not from running it.
- **Base maps**: OpenStreetMap tiles are for interactive viewing only (their usage policy forbids bulk
  downloads, so they are not cached offline). Esri imagery is subject to Esri's terms.
- **Not implemented**: GSI DEM10B as an alternative source for Japan (optional in the brief);
  latitudes beyond +-85 degrees; multi-point comparison.

## Data sources and attributions
- **Elevation**: [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Terrarium), a composite of
  ArcticDEM (created from DigitalGlobe, Inc., imagery, funded under NSF awards 1043681, 1559691 and
  1542736); Geoscience Australia (c) Commonwealth of Australia 2017; offene Daten Oesterreichs - DGM;
  Natural Resources Canada (Open Government Licence - Canada); Copernicus EU-DEM (funded by the
  European Union); NOAA ETOPO1; INEGI (Mexico, 2016); LINZ (c) Crown copyright 2011; (c) Kartverket
  (Norway); (c) Environment Agency (UK) 2015; U.S. Geological Survey 3DEP/NED, GMTED2010 and SRTM.
  Full required text: [Tilezen/Joerd attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)
  (also shown in the app).
- **Base maps**: (c) [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors; satellite
  imagery (c) Esri, Maxar, Earthstar Geographics, and the GIS User Community.
- **Space weather** (SFI, K, A): [NOAA Space Weather Prediction Center](https://www.swpc.noaa.gov/).
- **Original Chichijima app**: its elevation, aerial photo and map data come from the Geospatial Information
  Authority of Japan (GSI tiles). Older versions embedded copies of them; the current upstream version downloads the
  tiles at run time. None of that data is distributed in this repository; see the upstream README for the GSI
  conditions. This app is not made or endorsed by GSI.

## Credits
Based on [Chichijima-DX-analyzer](https://github.com/ds1tuw-sudo/Chichijima-DX-analyzer) by
ds1tuw-sudo (DS1TUW), which is released under the MIT License. This project is a derived work: the engine,
terrain model and propagation model come from that code, reorganised into modules and extended. The original
copyright notice is kept in `LICENSE`, as the MIT License requires, and the original is available in the upstream repository. Code in this repository is MIT licensed (see `LICENSE`).

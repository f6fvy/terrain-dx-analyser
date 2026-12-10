// Web Mercator tile maths, area planning and grid assembly for the dynamic (any location) mode.
// Pure code: used by the browser UI, the worker and the Node tests/benchmarks.
import { D2R } from './core.js';

export const TILE = 256;
/** Ground size (m) of one Mercator pixel at the equator for zoom 0: 2*pi*6378137/256. */
export const EQ_M_PER_PX = 156543.03392804097;
export const MAX_LAT = 85.0511287798;
/** Bytes per grid pixel: elevation Float32 (4) + sea mask Uint8 (1) + distance to sea Uint16 (2). */
export const BYTES_PER_PX = 7;
export const MAX_GRID_BYTES = 100e6;
export const MAX_GRID_PX = Math.floor(MAX_GRID_BYTES / BYTES_PER_PX);
export const RAY_KM = 25; // ray length of the engine (STEPS in core.js)

export const worldSize = (z) => TILE * 2 ** z;
export const lonToX = (lon, z) => (lon + 180) / 360 * worldSize(z);
export function latToY(lat, z) {
  const l = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)) * D2R;
  return (1 - Math.asinh(Math.tan(l)) / Math.PI) / 2 * worldSize(z);
}
export const xToLon = (x, z) => x / worldSize(z) * 360 - 180;
export const yToLat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / worldSize(z)))) / D2R;

/** Ground size (m) of a Mercator pixel at latitude `lat` (square pixels, scale shrinks with cos(lat)). */
export const groundPx = (lat, z) => EQ_M_PER_PX * Math.cos(lat * D2R) / 2 ** z;

/** Zoom whose ground pixel size is closest (in ratio) to `targetM`; gives about 21-42 m for a 30 m target. */
export function chooseZoom(lat, targetM = 30, zmin = 4, zmax = 15) {
  let best = zmax, bd = Infinity;
  for (let z = zmin; z <= zmax; z++) {
    const d = Math.abs(Math.log(groundPx(lat, z) / targetM));
    if (d < bd) { bd = d; best = z; }
  }
  return best;
}

const oddCeil = (n) => { n = Math.max(1, Math.ceil(n - 1e-6)); return n % 2 ? n : n + 1; };

/** Edge length (km) of an N x N tile analysis area at the ideal zoom for this latitude. */
export function areaKmForTiles(lat, nTiles, targetM = 30) {
  return nTiles * TILE * groundPx(lat, chooseZoom(lat, targetM)) / 1000;
}

/**
 * Plans the tile block for an analysis centred on (lat, lon).
 *  - areaKm: edge of the scored (analysed) square, rounded up to an odd number of tiles
 *  - buffer of ceil(25 km / tile) tiles per side: terrain for the horizon, never scored
 *  - if the grid would exceed the memory cap, the zoom is lowered (coarser pixels) until it fits
 */
export function planArea({ lat, lon, areaKm, targetM = 30, rayKm = RAY_KM, maxPx = MAX_GRID_PX, zmin = 6 }) {
  const zIdeal = chooseZoom(lat, targetM);
  let z = zIdeal, plan;
  for (; z >= zmin; z--) {
    const gm = groundPx(lat, z), tileM = TILE * gm;
    const n = oddCeil(areaKm * 1000 / tileM);
    const buf = Math.ceil(rayKm * 1000 / tileM);
    const span = n + 2 * buf;
    plan = { z, groundM: gm, tileKm: tileM / 1000, n, buf, span, W: span * TILE, H: span * TILE };
    if (plan.W * plan.H <= maxPx) break;
  }
  plan.zIdeal = zIdeal;
  plan.coarsened = plan.z < zIdeal;
  plan.fits = plan.W * plan.H <= maxPx;
  plan.px = plan.W * plan.H;
  plan.bytes = plan.px * BYTES_PER_PX;
  plan.tiles = plan.span * plan.span;
  const cx = Math.floor(lonToX(lon, plan.z) / TILE), cy = Math.floor(latToY(lat, plan.z) / TILE);
  const h = (plan.n - 1) / 2;
  plan.cx = cx; plan.cy = cy;
  plan.tx0 = cx - h - plan.buf; plan.ty0 = cy - h - plan.buf;
  plan.X0 = plan.tx0 * TILE; plan.Y0 = plan.ty0 * TILE; // global pixel of grid pixel (0,0)
  const s = plan.buf * TILE;
  plan.scored = { x0: s, y0: s, x1: s + plan.n * TILE, y1: s + plan.n * TILE }; // x1,y1 exclusive
  plan.lat = lat; plan.lon = lon;
  return plan;
}

/** Terrarium decoding: elevation (m) = R*256 + G + B/256 - 32768. rgba: 4 bytes per pixel. */
export function terrariumToElev(rgba, out = new Float32Array(TILE * TILE)) {
  for (let i = 0, p = 0; i < out.length; i++, p += 4) out[i] = rgba[p] * 256 + rgba[p + 1] + rgba[p + 2] / 256 - 32768;
  return out;
}

/** Tile coordinates after wrapping x around the antimeridian; null when y is off the map (treated as sea). */
export function wrapTile(tx, ty, z) {
  const n = 2 ** z;
  if (ty < 0 || ty >= n) return null;
  return [((tx % n) + n) % n, ty];
}

/** Empty grid for a plan: every pixel is sea until a tile is blitted. */
export function createGrid(plan) {
  const { W, H } = plan;
  return { W, H, elev: new Float32Array(W * H), sea: new Uint8Array(W * H).fill(1) };
}
/** Copies one decoded tile (Float32Array(65536), metres) at tile offset (i, j) of the plan; sea = elevation <= 0. */
export function blitTile(g, i, j, e) {
  const W = g.W;
  for (let r = 0; r < TILE; r++) {
    const o = (j * TILE + r) * W + i * TILE;
    for (let c = 0; c < TILE; c++) { const v = e[r * TILE + c]; if (v <= 0) { g.sea[o + c] = 1; g.elev[o + c] = 0; } else { g.sea[o + c] = 0; g.elev[o + c] = v; } }
  }
}
/**
 * Assembles elevation and sea mask for a plan. `getElev(tx, ty)` (tile indices as planned, i.e.
 * before wrapping) returns a Float32Array(65536) of metres or null (missing = sea).
 */
export function assembleGrid(plan, getElev) {
  const g = createGrid(plan);
  for (let j = 0; j < plan.span; j++) for (let i = 0; i < plan.span; i++) { const e = getElev(plan.tx0 + i, plan.ty0 + j); if (e) blitTile(g, i, j, e); }
  return g;
}

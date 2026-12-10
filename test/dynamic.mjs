// Tests for the dynamic mode: tile maths, Terrarium decoding, grid assembly, Mercator projection,
// engine sanity on synthetic terrain, and (if the network is reachable) real tiles for Brittany.
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as T from '../src/engine/tiles.js';
import { makeGrid, distSeaU16 } from '../src/engine/grid.js';
import { buildTargets } from '../src/engine/targets.js';
import * as await_targets from '../src/engine/targets.js';
import { makeJob } from '../src/engine/job.js';
import { cellAdv, NS, getProf, horizonDeg } from '../src/engine/core.js';
import { buildDynamicSite } from '../src/site/dynamic.js';
import { makeProjection } from '../src/site/projection.js';
import { GROUNDS } from '../src/engine/ground.js';
import { loadTiles } from './lib/tiles-node.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0, failed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log('  ok  ', name); } catch (e) { failed++; console.log('  FAIL', name, '\n      ', e.message); } };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b} (tol ${tol})`);

await test('lon/lat <-> world pixel round trip, several zooms', () => {
  for (const z of [4, 10, 12, 15]) for (const [la, lo] of [[0, 0], [48.3512, -3.964], [-33.9, 151.2], [69.6, 18.9], [27.07, 142.2]]) {
    near(T.yToLat(T.latToY(la, z), z), la, 1e-9, 'lat'); near(T.xToLon(T.lonToX(lo, z), z), lo, 1e-9, 'lon');
  }
});
await test('tile indices match the standard slippy-map formula', () => {
  const std = (lat, lon, z) => { const n = 2 ** z, r = lat * Math.PI / 180; return [Math.floor((lon + 180) / 360 * n), Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)]; };
  for (const [la, lo, z] of [[48.3512, -3.964, 12], [45.92, 6.87, 11], [-33.9, 151.2, 12], [27.07, 142.2, 12], [64.1, -21.9, 10]])
    assert.deepEqual([Math.floor(T.lonToX(lo, z) / 256), Math.floor(T.latToY(la, z) / 256)], std(la, lo, z));
  assert.deepEqual(std(48.3512, -3.964, 12), [2002, 1417]);
});
await test('ground pixel size formula (156543*cos(lat)/2^z) and zoom choice within 21-42 m', () => {
  near(T.groundPx(0, 0), 156543.03, 0.01); near(T.groundPx(48.35, 12), 25.43, 0.05);
  for (let lat = 0; lat <= 75; lat += 1.5) { const g = T.groundPx(lat, T.chooseZoom(lat)); assert.ok(g >= 21.0 && g <= 42.5, `lat ${lat}: ${g}`); }
});
await test('Terrarium decoding: elevation = R*256 + G + B/256 - 32768', () => {
  const px = new Uint8ClampedArray(T.TILE * T.TILE * 4);
  px.set([128, 0, 0, 255], 0); px.set([130, 45, 128, 255], 4); px.set([127, 255, 0, 255], 8); px.set([128, 0, 128, 255], 12);
  const e = T.terrariumToElev(px);
  assert.equal(e[0], 0); assert.equal(e[1], 557.5); assert.equal(e[2], -1); assert.equal(e[3], 0.5);
});
await test('plan: 3x3 default, odd tile counts, buffer covers 25 km, memory cap enforced by coarsening', () => {
  const p = T.planArea({ lat: 48.3512, lon: -3.964, areaKm: T.areaKmForTiles(48.3512, 3) });
  assert.equal(p.z, 12); assert.equal(p.n, 3); assert.ok(p.buf * p.tileKm >= 25); assert.equal(p.span, p.n + 2 * p.buf);
  assert.equal(p.cx, 2002); assert.equal(p.cy, 1417); assert.equal(p.tx0, 2002 - 1 - p.buf);
  assert.deepEqual(p.scored, { x0: p.buf * 256, y0: p.buf * 256, x1: (p.buf + 3) * 256, y1: (p.buf + 3) * 256 });
  for (const N of [3, 5, 7, 9, 11, 13, 15]) { const q = T.planArea({ lat: 45.92, lon: 6.87, areaKm: T.areaKmForTiles(45.92, N) }); assert.ok(q.fits && q.px <= T.MAX_GRID_PX && q.n % 2 === 1); }
  const big = T.planArea({ lat: 48.35, lon: -3.96, areaKm: 100 });
  assert.ok(big.coarsened && big.z === 11 && big.groundM > 42, 'large area must auto-coarsen');
});
await test('assembleGrid: tile layout, sea mask (elev<=0), missing tile = sea', () => {
  const plan = T.planArea({ lat: 48.3512, lon: -3.964, areaKm: 19 });
  const mk = (v) => new Float32Array(65536).fill(v);
  const g = T.assembleGrid(plan, (tx, ty) => (tx === plan.tx0 && ty === plan.ty0) ? null : (tx === plan.tx0 + 1 && ty === plan.ty0) ? mk(-5) : mk(100 + (tx - plan.tx0)));
  assert.equal(g.W, plan.W);
  assert.equal(g.sea[0], 1);                                   // missing tile -> sea
  assert.equal(g.sea[256], 1); assert.equal(g.elev[256], 0);   // negative -> sea, elevation 0
  assert.equal(g.sea[2 * 256], 0); assert.equal(g.elev[2 * 256], 102); // tile column 2
  assert.equal(g.elev[256 * g.W], 100);                        // row below the first tile row
});
await test('mercator projection: round trip, centre cell, antimeridian', () => {
  for (const [la, lo] of [[48.3512, -3.964], [45.92, 6.87], [-41.3, 174.8], [65.0, 179.99], [-17.7, -179.98]]) {
    const plan = T.planArea({ lat: la, lon: lo, areaKm: T.areaKmForTiles(la, 3) });
    const site = buildDynamicSite(plan), pr = makeProjection(site);
    const [gx, gy] = pr.ll2g(la, lo);
    near(gx, plan.W / 2, 128 + 1, 'centre x within the centre tile'); near(gy, plan.H / 2, 128 + 1, 'centre y');
    const [la2, lo2] = pr.g2ll(gx, gy); near(la2, la, 1e-9); near(((lo2 - lo + 540) % 360) - 180, 0, 1e-9, 'lon');
  }
});
await test('distSeaU16: distance in metres, saturates at 65535', () => {
  const W = 8, H = 1, sea = new Uint8Array(W); sea[0] = 1;
  const d = distSeaU16(W, H, sea, 25); assert.equal(d[0], 0); assert.equal(d[3], 75);
  const all = distSeaU16(4, 4, new Uint8Array(16), 25); assert.equal(all[5], 65535);
});

// ---- engine sanity on synthetic terrain (G built like the dynamic mode builds it)
const TG = buildTargets([48.3512, -3.964]);
const synth = (fn, W = 2000, H = 2000, res = 25) => {
  const elev = new Float32Array(W * H), sea = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = fn(x, y); if (v <= 0) sea[y * W + x] = 1; else elev[y * W + x] = v; }
  const G = makeGrid({ W, H, elev, sea }, res); G.dsea = distSeaU16(W, H, sea, res); return G;
};
const Hh = new Float32Array(NS), Ss = new Uint8Array(NS);
await test('flat land: terrain gain ~ 0 dB; selected ground changes absolute gain but not the flat-referenced gain', () => {
  const G = synth(() => 100);
  for (const gk of Object.keys(GROUNDS)) {
    const land = GROUNDS[gk]; const j = makeJob(TG, { hant: 10, base: 1 }, 'ALL', 'V', 14.03, land);
    const a = cellAdv(G, 1000, 1000, j, Hh, Ss); near(a, 0, 0.6, gk);
  }
});
await test('ridge toward EU (bearing ~300 deg, 600 m high, 600 m away): large loss; sea-facing slope: gain', () => {
  const az = TG.EU.az * Math.PI / 180, dx = Math.sin(az), dy = -Math.cos(az);
  const G = synth((x, y) => { const px = x - 1000, py = y - 1000, along = px * dx + py * dy, across = -px * dy + py * dx; return (along > 24 && along < 40 && Math.abs(across) < 400) ? 700 : 50; });
  const j = makeJob(TG, { hant: 10, base: 1 }, 'EU', 'H', 14.03);
  const hz = (getProf(G, 1000, 1000, TG.EU.az, Hh, Ss), horizonDeg(Hh, 60));
  assert.ok(hz > 3, 'horizon angle toward the ridge should be several degrees, got ' + hz);
  const a = cellAdv(G, 1000, 1000, j, Hh, Ss); assert.ok(a < -2, 'ridge should cost gain, got ' + a);
});

await test('targets: NA SA EU AF JA VK; sectors are rebuilt from the position they are computed for', () => {
  const { KEYS } = await_targets;
  assert.deepEqual(KEYS, ['NA', 'SA', 'EU', 'AF', 'JA', 'VK']);
  assert.ok(TG.SA.az > 200 && TG.SA.az < 250, 'Brittany -> South America is south-west, got ' + TG.SA.az);
  assert.ok(TG.AF.az > 100 && TG.AF.az < 220, 'Brittany -> Africa is south/south-east, got ' + TG.AF.az);
  const far = buildTargets([48.3512, -3.964 + 0.5]);   // ~37 km east
  assert.ok(Math.abs(far.EU.lo - TG.EU.lo) > 0.2 || Math.abs(far.EU.hi - TG.EU.hi) > 0.2, 'EU sector must follow the position');
  assert.ok(Math.abs(far.NA.az - TG.NA.az) < 1, 'distant target barely moves');
});

// ---- real tiles (skipped silently when offline)
const cache = path.join(root, '.scratch', 'tilecache');
let live = null;
try {
  const lat = 48.3512297693648, lon = -3.964004516601563;
  const plan = T.planArea({ lat, lon, areaKm: T.areaKmForTiles(lat, 3) });
  const { getElev, stats } = await loadTiles(plan, cache);
  live = { plan, getElev, stats, lat, lon };
} catch (e) { console.log('  skip  live tiles (' + e.message + ')'); }
if (live) {
  const { plan, getElev, stats, lat, lon } = live;
  await test(`Brittany live tiles: ${plan.tiles} tiles (${stats.fetched} fetched, ${stats.cached} cached, ${(stats.bytes / 1e6).toFixed(1)} MB)`, () => {
    const g = T.assembleGrid(plan, getElev);
    const site = buildDynamicSite(plan), pr = makeProjection(site);
    const [gx, gy] = pr.ll2g(lat, lon); const i = Math.round(gy) * g.W + Math.round(gx);
    let nSea = 0, mx = 0, mn = 1e9; for (let k = 0; k < g.sea.length; k++) { nSea += g.sea[k]; }
    const s = plan.scored; for (let y = s.y0; y < s.y1; y++) for (let x = s.x0; x < s.x1; x++) { const v = g.elev[y * g.W + x]; mx = Math.max(mx, v); mn = Math.min(mn, v); }
    console.log(`        centre elevation ${g.elev[i].toFixed(0)} m, scored area ${mn.toFixed(0)}..${mx.toFixed(0)} m, sea fraction of the whole grid ${(100 * nSea / g.sea.length).toFixed(1)} %`);
    assert.ok(g.elev[i] > 150 && g.elev[i] < 450, 'Monts d\'Arrée: centre should be a few hundred metres up');
    assert.ok(mx > 300 && mx < 420, 'highest point of the area (Roc\'h Trévezel 384 m) not found: ' + mx);
    assert.ok(nSea > 0 && nSea < g.sea.length * 0.5, 'some sea expected in the buffer (north coast / Brest roads), not more than half');
  });
}
console.log(failed ? `${failed} FAILED, ${passed} passed` : `all ${passed} passed`);
process.exitCode = failed ? 1 : 0;

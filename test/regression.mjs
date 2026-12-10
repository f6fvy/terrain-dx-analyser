// Regression check: new modules vs. the legacy single-file app (legacy/index.html).
// The legacy engine/model code is cut out of the legacy file and run in a vm sandbox with
// small DOM stubs; the same inputs are fed to the new ES modules and the outputs compared.
import fs from 'node:fs';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const need = ['legacy/index.html', 'src/site/chichijima.js', 'data/chichijima/dem.i16.gz'];
if (need.some(f => !fs.existsSync(path.join(root, f)))) {
  console.log('SKIP regression: the original app and the Chichijima data are not in this repository (see README, "Tests").');
  process.exit(0);
}
const html = fs.readFileSync(path.join(root, 'legacy/index.html'), 'utf8');

const between = (a, b, from = 0) => {
  const i = html.indexOf(a, from); if (i < 0) throw new Error('marker not found: ' + a);
  const j = b ? html.indexOf(b, i) : html.length; if (j < 0) throw new Error('marker not found: ' + b);
  return html.slice(i, j);
};

// ---------- legacy sandbox ----------
const core = between('<script id="core" type="text/x-core">', '</script>').replace('<script id="core" type="text/x-core">', '');
const stubVals = { date: '2026-06-21', rxenv: 'r', sfi: '150', kidx: '2', aidx: '8' };
const sandbox = {
  Math, Float32Array, Uint8Array, Int32Array, Date, isNaN,
  $: (id) => ({ value: stubVals[id], checked: false }),
};
const L = vm.createContext(sandbox);
vm.runInContext(core, L);
vm.runInContext('const S={band:5,pol:"H",tgt:"EU",hant:10,base:1,pwr:50,mode:"CW",stride:2,opac:70,auto:true,bg:"std"};', L);
// constants, geo helpers, targets (lines from "const BB=" to the state block) -- includes embedded data, harmless
const mainStart = html.indexOf("const BB={N:");
vm.runInContext(html.slice(mainStart, html.indexOf('/* ---------- state ---------- */', mainStart)), L);
vm.runInContext(between('function curF()', 'let worker=null', mainStart), L);
vm.runInContext(between('function distSea', '/* ---------- base map ---------- */', mainStart), L);
vm.runInContext(between('function ssnFromSfi', 'function sw()', mainStart), L);
vm.runInContext(between('/* ---------- propagation model ---------- */', '/* ---------- point detail ---------- */', mainStart), L);
const lg = (expr) => vm.runInContext(expr, L);

// ---------- new modules ----------
const core2 = await import('../src/engine/core.js');
const { buildTargets } = await import('../src/engine/targets.js');
// The legacy regions. SA and AF are new and the long-path targets were dropped, so they are not compared with legacy.
const KEYS = ['EU', 'NA', 'JA', 'VK'];
const { makeJob } = await import('../src/engine/job.js');
const { pathCalc, doy, ssnFromSfi } = await import('../src/engine/propagation.js');
const { decodeI16Tenths, makeGrid, distSea } = await import('../src/engine/grid.js');
const { makeProjection } = await import('../src/site/projection.js');
const { CHICHIJIMA: site } = await import('../src/site/chichijima.js');
const { BANDS, REQ } = await import('../src/engine/constants.js');

// ---------- helpers ----------
let failures = 0;
const report = [];
function check(name, n, maxDiff, extra = '') {
  const ok = maxDiff === 0;
  if (!ok) failures++;
  report.push({ check: name, compared: n, maxAbsDiff: maxDiff, result: ok ? 'identical' : 'DIFFERENT', note: extra });
}
const diff = (a, b) => (Object.is(a, b) || a === b) ? 0 : Math.abs(a - b);

// 1. constants
const DEMD = lg('DEMD');
check('site constants (res, bbox, centre)', 1, (lg('RES') === site.res && lg('BB.N') === site.bbox.N && lg('BB.W') === site.bbox.W && lg('CENTER[0]') === site.center[0]) ? 0 : 1);

// 2. DEM decode (embedded gzip vs extracted file)
const legacyBytes = zlib.gunzipSync(Buffer.from(DEMD.b64, 'base64'));
const newBytes = zlib.gunzipSync(fs.readFileSync(path.join(root, site.dem.url)));
const dem = decodeI16Tenths(newBytes.buffer.slice(newBytes.byteOffset, newBytes.byteOffset + newBytes.byteLength), site.dem.W, site.dem.H);
{
  const q = new Int16Array(legacyBytes.buffer.slice(legacyBytes.byteOffset, legacyBytes.byteOffset + legacyBytes.byteLength));
  let md = 0; for (let i = 0; i < q.length; i++) { const e = q[i] === -32768 ? 0 : Math.fround(q[i] / 10), s = q[i] === -32768 ? 1 : 0; md = Math.max(md, diff(e, dem.elev[i]), diff(s, dem.sea[i])); }
  check('DEM grid decode (892x1053)', q.length, md);
}
const G = makeGrid(dem, site.res);

// 3. distance to sea
sandbox.__W = dem.W; sandbox.__H = dem.H; sandbox.__sea = dem.sea;
const dsLegacy = lg('distSea(__W,__H,__sea)');
{
  let md = 0; for (let i = 0; i < dsLegacy.length; i++) md = Math.max(md, diff(dsLegacy[i], G.dsea[i]));
  check('distance-to-sea grid', dsLegacy.length, md);
}

// 4. projection (grid <-> lat/lon) on all POI and the four bbox corners
const proj = makeProjection(site);
{
  let md = 0, n = 0;
  const pts = site.poi.map(p => [p[3], p[4]]).concat([[site.bbox.N, site.bbox.W], [site.bbox.S, site.bbox.E], [site.bbox.N, site.bbox.E], [site.bbox.S, site.bbox.W]]);
  for (const [la, lo] of pts) {
    const a = lg(`ll2g(${la},${lo})`), b = proj.ll2g(la, lo);
    md = Math.max(md, diff(a[0], b[0]), diff(a[1], b[1]));
    const c = lg(`g2ll(${Math.round(a[0])},${Math.round(a[1])})`), d = proj.g2ll(Math.round(a[0]), Math.round(a[1]));
    md = Math.max(md, diff(c[0], d[0]), diff(c[1], d[1])); n += 2;
  }
  check('ll2g / g2ll', n, md);
}

// 5. targets (azimuth, sector, distance, take-off band)
const TG = buildTargets(site.center);
{
  let md = 0, n = 0;
  for (const k of KEYS) {
    const a = lg(`TG.${k}`), b = TG[k];
    for (const f of ['az', 'dist', 'lo', 'hi']) { md = Math.max(md, diff(a[f], b[f])); n++; }
    for (let i = 0; i < 2; i++) { md = Math.max(md, diff(a.band[i], b.band[i])); n++; }
  }
  check('targets (az, dist, sector, band)', n, md);
}

// 5b. sample cells: every POI + 80 land cells on a deterministic walk + 10 sea cells
const cells = [];
for (const p of site.poi) { const g = lg(`ll2g(${p[3]},${p[4]})`); cells.push([Math.round(g[0]), Math.round(g[1])]); }
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
let nl = 0, ns = 0;
while (nl < 80 || ns < 10) {
  const x = Math.floor(rnd() * G.W), y = Math.floor(rnd() * G.H), s = G.sea[y * G.W + x];
  if (s && ns < 10) { cells.push([x, y]); ns++; } else if (!s && nl < 80) { cells.push([x, y]); nl++; }
}

// 6. terrain advantage engine: cellAdv for cells x bands x polarisation x targets
const bandIdx = [0, 3, 5, 9];
const tgts = ['EU', 'NA', 'JA', 'VK', 'ALL4', 'ALL'];
{
  const Hh1 = new Float32Array(core2.NS), Ss1 = new Uint8Array(core2.NS);
  sandbox.__G = { W: G.W, H: G.H, elev: G.elev, sea: G.sea, dsea: dsLegacy, mx: site.res, my: site.res };
  sandbox.__Hh = new Float32Array(core2.NS); sandbox.__Ss = new Uint8Array(core2.NS);
  let md = 0, n = 0, worst = '';
  for (const [x, y] of cells) for (const bi of bandIdx) for (const pol of ['H', 'V']) for (const tg of tgts) {
    const f = BANDS[bi][1];
    const job2 = makeJob(TG, { hant: 10, base: 1 }, tg === 'ALL4' ? KEYS : tg, pol, f);
    sandbox.__job = lg(`makeJob(${JSON.stringify(tg)},${JSON.stringify(pol)},${f})`);
    const a = lg(`cellAdv(__G,${x},${y},__job,__Hh,__Ss)`);
    const b = core2.cellAdv(G, x, y, job2, Hh1, Ss1);
    const d = diff(a, b); n++;
    if (d > md) { md = d; worst = `${x},${y} ${BANDS[bi][0]} ${pol} ${tg}`; }
  }
  check('cellAdv terrain gain (dB), incl. job construction', n, md, worst);
}

// 7. profile + horizon at all azimuths on a few cells
{
  let md = 0, n = 0; const Hh1 = new Float32Array(core2.NS), Ss1 = new Uint8Array(core2.NS);
  for (const [x, y] of cells.slice(0, 40)) for (let az = 0; az < 360; az += 7) {
    lg(`getProf(__G,${x},${y},${az},__Hh,__Ss)`); core2.getProf(G, x, y, az, Hh1, Ss1);
    for (let k = 0; k < core2.NS; k++) md = Math.max(md, diff(sandbox.__Hh[k], Hh1[k]), diff(sandbox.__Ss[k], Ss1[k]));
    md = Math.max(md, diff(lg('horizonDeg(__Hh,100)'), core2.horizonDeg(Hh1, 100))); n++;
  }
  check('ray profiles + horizon angle', n, md);
}

// 8. propagation (pathCalc): 6 targets x 3 sites x 11 bands x 24 hours
{
  let md = 0, n = 0, worst = '';
  check('SFI -> SSN conversion', 6, [63, 80, 100, 150, 200, 250].reduce((m, f) => Math.max(m, diff(lg(`ssnFromSfi(${f})`), ssnFromSfi(f))), 0));
  const sp = { sfi: 150, ssn: ssnFromSfi(150), K: 2, A: 8 };
  const ctx = { doy: doy(stubVals.date), pwr: 50, reqSnr: REQ.CW, rxenv: 'r' };
  const gain = (az, th) => 3 + 0.12 * th - az * 0.002;
  sandbox.__gain = gain; sandbox.__sp = sp;
  for (const [la, lo] of [[27.075, 142.205], [48.351, -3.964], [-33.9, 18.4]]) {
    sandbox.__site = { lat: la, lon: lo };
    for (const k of KEYS) for (let b = 0; b < BANDS.length; b++) for (let h = 0; h < 24; h++) {
      sandbox.__o = lg(`TG.${k}`);
      const a = lg(`pathCalc(__site,__o,${BANDS[b][1]},${h + 0.5},__sp,__gain)`);
      const c = pathCalc({ lat: la, lon: lo }, TG[k], BANDS[b][1], h + 0.5, sp, gain, ctx);
      for (const f of ['rel', 'muf', 'snr', 'th', 'n', 'Gt', 'laur']) { const d = diff(a[f], c[f]); if (d > md) { md = d; worst = `${la},${lo} ${k} ${BANDS[b][0]} h${h} ${f}`; } }
      n++;
    }
  }
  check('pathCalc (REL, MUF, SNR, angle, hops)', n, md, worst);
}

console.table(report);
console.log(failures === 0 ? 'ALL IDENTICAL to legacy' : failures + ' check(s) DIFFER from legacy');
process.exitCode = failures ? 1 : 0;

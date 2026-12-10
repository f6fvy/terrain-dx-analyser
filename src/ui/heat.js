// Heat-map analysis: persistent worker per site, job dispatch, colour ramp, painting, legend,
// stride options and compute-time estimate.
import { BANDS } from '../engine/constants.js';
import { TGN, SP4 } from '../engine/targets.js';
import { makeJob } from '../engine/job.js';
import { cellAdv, NS } from '../engine/core.js';
import { landOf } from '../engine/ground.js';
import { state } from '../state.js';
import { $ } from './dom.js';
import { t } from '../text/index.js';
import { draw } from './map.js';

let worker = null, jobId = 0, ready = null;
export const curF = () => BANDS[state.S.band][1];
export const curLand = () => landOf(state.S.ground);
export const curJob = () => makeJob(state.TG, state.S, state.S.tgt, state.S.pol, curF(), curLand());

/** Starts the analysis worker for the grid; resolves with the distance-to-sea array when it had to compute it. */
export function startWorker(G) {
  stopWorker();
  worker = new Worker(new URL('../engine/worker.js', import.meta.url), { type: 'module' });
  ready = new Promise((resolve, reject) => {
    worker.onmessage = e => { if (e.data.type === 'ready') resolve(e.data.dsea || null); };
    worker.onerror = e => reject(new Error(e.message || 'worker error'));
  });
  worker.postMessage({ type: 'init', G: { W: G.W, H: G.H, elev: G.elev, sea: G.sea, dsea: G.dsea || null, mx: G.mx, my: G.my } });
  return ready;
}
export function stopWorker() { if (worker) worker.terminate(); worker = null; ready = null; }

/** Cells (grid indices) scored by the heat map: land cells of the scored area on a stride-pixel lattice. */
export function getCells(st) {
  const { G, scored, cellsByStride: cache } = state;
  if (cache[st]) return cache[st];
  const a = [];
  for (let y = scored.y0; y < scored.y1; y += st) for (let x = scored.x0; x < scored.x1; x += st) { const i = y * G.W + x; if (!G.sea[i]) a.push(i); }
  return cache[st] = Int32Array.from(a);
}

export async function runHeat() {
  const { G, S } = state; if (!G || !worker) return;
  await ready;
  const id = ++jobId, cells = getCells(S.stride), job = curJob();
  $('busy').style.display = 'block'; $('busy').textContent = t('busy') + ' 0%';
  worker.onmessage = e => {
    const m = e.data; if (m.id !== id) return;
    if (m.type === 'prog') { $('busy').textContent = t('busy') + ' ' + Math.round(m.p * 100) + '%'; return; }
    if (m.type === 'done') { state.heatVals = { cells, v: m.out, st: S.stride }; paintHeat(); $('busy').style.display = 'none'; }
  };
  worker.postMessage({ type: 'run', id, cells, job });
}

export function ramp(t) {
  const st = [[0, [241, 243, 241, 0]], [0.2, [253, 230, 138, .45]], [0.5, [249, 115, 22, .7]], [0.78, [190, 18, 60, .85]], [1, [76, 5, 25, .95]]];
  t = Math.max(0, Math.min(1, t));
  for (let i = 1; i < st.length; i++) if (t <= st[i][0]) { const a = st[i - 1], b = st[i], u = (t - a[0]) / (b[0] - a[0]); return a[1].map((v, j) => v + (b[1][j] - v) * u); }
  return st[4][1];
}

/** Canvas geometry shared by the hillshade and heat canvases: the scored area, decimated by `sub` to stay under ~4 Mpx. */
export function canvasGeo() {
  const sc = state.scored, sw = sc.x1 - sc.x0, sh = sc.y1 - sc.y0, sub = Math.max(1, Math.ceil(Math.sqrt(sw * sh / 4e6)));
  return { sx0: sc.x0, sy0: sc.y0, sub, cw: Math.ceil(sw / sub), ch: Math.ceil(sh / sub) };
}

export function paintHeat() {
  const { heatVals, G, S, canvasGeo: geo } = state; if (!heatVals) return;
  const { cells, v, st } = heatVals; let lo = -3, hi = 6;
  if (S.auto) {
    const s = Array.from(v).sort((a, b) => a - b); lo = s[Math.floor(s.length * 0.10)]; hi = s[Math.floor(s.length * 0.98)];
    lo = Math.max(lo, hi - 12); if (hi - lo < 3) { const m = (hi + lo) / 2; lo = m - 1.5; hi = m + 1.5; }
  }
  state.heatScale = [lo, hi];
  const { sx0, sy0, sub, cw, ch } = geo, c = state.heat.getContext('2d'), im = c.createImageData(cw, ch), d = im.data;
  for (let n = 0; n < cells.length; n++) {
    const i = cells[n], gx = i % G.W, gy = (i / G.W) | 0; const col = ramp((v[n] - lo) / (hi - lo));
    const cx0 = Math.floor((gx - sx0) / sub), cy0 = Math.floor((gy - sy0) / sub), cx1 = Math.min(cw, Math.ceil((gx + st - sx0) / sub)), cy1 = Math.min(ch, Math.ceil((gy + st - sy0) / sub));
    for (let y = cy0; y < cy1; y++) for (let x = cx0; x < cx1; x++) {
      if (G.sea[(sy0 + y * sub) * G.W + sx0 + x * sub]) continue; const p = (y * cw + x) * 4; d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2]; d[p + 3] = col[3] * 255;
    }
  }
  c.putImageData(im, 0, 0); drawLegend(); draw();
}

export function drawLegend() {
  const { S } = state, [lo, hi] = state.heatScale;
  const g = [0, .25, .5, .75, 1].map(u => { const c = ramp(u); return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${Math.max(.08, c[3])}) ${u * 100}%`; }).join(',');
  const tg = S.tgt === 'ALL4' ? t('all4') : S.tgt === 'ALL' ? t('all') : TGN[S.tgt];
  $('legend').innerHTML = `<b>${t('legend')}</b> · ${BANDS[S.band][0]} · ${S.pol === 'H' ? t('polH') : t('polV')} · ${tg}<div class="gb" style="background:linear-gradient(90deg,${g})"></div><div class="lb"><span>${lo.toFixed(1)} dB</span><span>${((lo + hi) / 2).toFixed(1)}</span><span>${hi.toFixed(1)} dB</span></div>`;
}

// ---- stride options and compute-time estimate (dynamic sites) ----
const SPACINGS_M = [100, 250, 500, 1000];

/** Land fraction of the scored area, from a 64x64 sample. */
function landFraction() {
  const { G, scored: sc } = state; let n = 0, land = 0;
  for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) {
    const x = sc.x0 + Math.floor((i + 0.5) / 64 * (sc.x1 - sc.x0)), y = sc.y0 + Math.floor((j + 0.5) / 64 * (sc.y1 - sc.y0)); n++; if (!G.sea[y * G.W + x]) land++;
  }
  return land / n;
}
/** Average cost of one cellAdv (ms) for the current job, measured on 24 land cells of the scored area. */
export function msPerCell() {
  const { G, scored: sc } = state, job = curJob(), Hh = new Float32Array(NS), Ss = new Uint8Array(NS); const cs = [];
  for (let k = 0; k < 400 && cs.length < 24; k++) {
    const x = sc.x0 + Math.floor(((k * 0.618034) % 1) * (sc.x1 - sc.x0)), y = sc.y0 + Math.floor(((k * 0.414214) % 1) * (sc.y1 - sc.y0));
    if (!G.sea[y * G.W + x]) cs.push([x, y]);
  }
  if (!cs.length) return 0.1;
  const t0 = performance.now(); for (const [x, y] of cs) cellAdv(G, x, y, job, Hh, Ss); return (performance.now() - t0) / cs.length;
}
export function strideOptions() {
  const res = state.site.res, seen = new Set(), out = [];
  for (const m of SPACINGS_M) { const st = Math.max(1, Math.round(m / res)); if (!seen.has(st)) { seen.add(st); out.push(st); } }
  return out;
}
export function estimateFor(st) {
  const sc = state.scored, cells = landFraction() * Math.ceil((sc.x1 - sc.x0) / st) * Math.ceil((sc.y1 - sc.y0) / st);
  return { cells, seconds: cells * msPerCell() / 1000 };
}
/** Fills the stride select for the active site and picks a default (finest spacing with an estimate under ~6 s). */
export function setupStrideSelect() {
  const sel = $('stride'), site = state.site;
  if (!site.dynamic) { sel.innerHTML = [2, 3, 5].map(s => `<option value="${s}">${s * site.res} m</option>`).join(''); if (![2, 3, 5].includes(state.S.stride)) state.S.stride = 2; sel.value = state.S.stride; return; }
  const opts = strideOptions(), ms = msPerCell(); const lf = landFraction(), sc = state.scored;
  const cellsOf = st => lf * Math.ceil((sc.x1 - sc.x0) / st) * Math.ceil((sc.y1 - sc.y0) / st);
  sel.innerHTML = opts.map(s => `<option value="${s}">${Math.round(s * site.res)} m</option>`).join('');
  let pick = opts[opts.length - 1]; for (const s of opts) if (cellsOf(s) * ms / 1000 <= 6) { pick = s; break; }
  state.S.stride = pick; sel.value = pick;
}
export function updateEstimate() {
  const el = $('strideInfo'); if (!el) return;
  if (!state.G || !state.site.dynamic) { el.textContent = ''; return; }
  const e = estimateFor(state.S.stride); const s = e.seconds;
  el.textContent = `≈ ${Math.round(e.cells).toLocaleString('en-US')} cells · est. ${s < 1 ? '<1' : Math.round(s)} s`;
}

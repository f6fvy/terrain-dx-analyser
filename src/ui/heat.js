// Heat-map analysis: job dispatch to the worker, colour ramp, painting, legend.
import { BANDS } from '../engine/constants.js';
import { TGN } from '../engine/targets.js';
import { makeJob } from '../engine/job.js';
import { state } from '../state.js';
import { $ } from './dom.js';
import { t } from '../text/index.js';
import { draw } from './map.js';

let worker = null, jobId = 0;
export const curF = () => BANDS[state.S.band][1];

export function getCells(st) {
  const G = state.G, cache = state.cellsByStride;
  if (cache[st]) return cache[st];
  const a = []; for (let y = 0; y < G.H; y += st) for (let x = 0; x < G.W; x += st) { const i = y * G.W + x; if (!G.sea[i]) a.push(i); }
  return cache[st] = Int32Array.from(a);
}

export function runHeat() {
  const { G, S, TG } = state; if (!G) return; if (worker) worker.terminate();
  worker = new Worker(new URL('../engine/worker.js', import.meta.url), { type: 'module' });
  worker.postMessage({ type: 'init', G: { W: G.W, H: G.H, elev: G.elev, sea: G.sea, dsea: G.dsea, mx: G.mx, my: G.my } });
  const id = ++jobId, cells = getCells(S.stride), job = makeJob(TG, S, S.tgt, S.pol, curF());
  $('busy').style.display = 'block'; $('busy').textContent = t('busy') + ' 0%';
  worker.onmessage = e => {
    const m = e.data; if (m.id !== id) return;
    if (m.type === 'prog') { $('busy').textContent = t('busy') + ' ' + Math.round(m.p * 100) + '%'; return; }
    state.heatVals = { cells, v: m.out, st: S.stride }; paintHeat(); $('busy').style.display = 'none';
  };
  worker.postMessage({ type: 'run', id, cells, job });
}

export function ramp(t) {
  const st = [[0, [241, 243, 241, 0]], [0.2, [253, 230, 138, .45]], [0.5, [249, 115, 22, .7]], [0.78, [190, 18, 60, .85]], [1, [76, 5, 25, .95]]];
  t = Math.max(0, Math.min(1, t));
  for (let i = 1; i < st.length; i++) if (t <= st[i][0]) { const a = st[i - 1], b = st[i], u = (t - a[0]) / (b[0] - a[0]); return a[1].map((v, j) => v + (b[1][j] - v) * u); }
  return st[4][1];
}

export function paintHeat() {
  const { heatVals, G, S } = state; if (!heatVals) return;
  const { cells, v, st } = heatVals; let lo = -3, hi = 6;
  if (S.auto) {
    const s = Array.from(v).sort((a, b) => a - b); lo = s[Math.floor(s.length * 0.10)]; hi = s[Math.floor(s.length * 0.98)];
    lo = Math.max(lo, hi - 12); if (hi - lo < 3) { const m = (hi + lo) / 2; lo = m - 1.5; hi = m + 1.5; }
  }
  state.heatScale = [lo, hi]; const c = state.heat.getContext('2d'), im = c.createImageData(G.W, G.H), d = im.data;
  for (let n = 0; n < cells.length; n++) {
    const i = cells[n], x0 = i % G.W, y0 = (i / G.W) | 0; const col = ramp((v[n] - lo) / (hi - lo));
    for (let y = y0; y < Math.min(G.H, y0 + st); y++) for (let x = x0; x < Math.min(G.W, x0 + st); x++) {
      const k = y * G.W + x; if (G.sea[k]) continue; const p = k * 4; d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2]; d[p + 3] = col[3] * 255;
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

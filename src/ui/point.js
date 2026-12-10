// Selected-point detail: info, per-target table, skyline, profile, elevation pattern.
import { D2R, NS, STEPS, getProf, horizonDeg, siteGain, refGain, cellAdv } from '../engine/core.js';
import { BANDS } from '../engine/constants.js';
import { KEYS, TGN } from '../engine/targets.js';
import { makeJob } from '../engine/job.js';
import { grid6 } from '../engine/geo.js';
import { state } from '../state.js';
import { $, esc } from './dom.js';
import { t } from '../text/index.js';
import { curF, curLand } from './heat.js';
import { drawWheels } from './wheels.js';

const HhB = new Float32Array(NS), SsB = new Uint8Array(NS);

export function siteObj() {
  const { G, sel, proj } = state; const [lat, lon] = proj.g2ll(sel.x, sel.y); const i = sel.y * G.W + sel.x; const sea = !!G.sea[i]; const h0 = sea ? 0 : G.elev[i];
  return { lat, lon, i, sea, h0, ds: G.dsea[i] };
}
export function gainAt(st, pol, f, az, th, flat) {
  const { S, G, sel } = state; const h = pol === 'H' ? S.hant : S.base;
  const land = curLand();
  if (flat) return refGain(th, f, pol, h, land);
  const A = st.h0 + h; getProf(G, sel.x, sel.y, az, HhB, SsB);
  return siteGain(HhB, SsB, A, th, f, pol, horizonDeg(HhB, A), st.ds, land);
}

export function showPoint() {
  const { G, sel, S, TG } = state; if (!G || !sel) return;
  const st = siteObj(), f = curF(); $('myDel').hidden = !(sel.poi && sel.poi.my);
  const nm = esc(sel.poi ? (sel.poi.my ? '★ ' + sel.poi[0] : (sel.poi[1] + ' · ' + sel.poi[0])) : t('sel'));
  const ns = st.lat >= 0 ? 'N' : 'S', ew = st.lon >= 0 ? 'E' : 'W';
  $('ptInfo').innerHTML = `<b>${nm}</b>${Math.abs(st.lat).toFixed(5)}°${ns} ${Math.abs(st.lon).toFixed(5)}°${ew} · ${t('grid')} ${grid6(st.lat, st.lon)}<br>${t('elev')} ${st.sea ? '0 m (' + t('seaW') + ')' : Math.round(st.h0) + ' m'} · ${t('dsea')} ${st.sea ? '0 m' : st.ds >= 65535 ? '> 65 km' : Math.round(st.ds) + ' m'}`;
  $('tblBand').textContent = `${BANDS[S.band][0]} · ${f} MHz`;
  const rows = []; const Ah = st.h0 + S.base; state.tgtGain = {};
  for (const k of KEYS) {
    const o = TG[k]; let hzmax = -90;
    for (let a = o.lo; a <= o.hi + 0.01; a += 5) { getProf(G, sel.x, sel.y, a, HhB, SsB); hzmax = Math.max(hzmax, horizonDeg(HhB, Ah)); }
    const land = curLand(), cl = v => v > 0.5 ? 'pos' : v < -0.5 ? 'neg' : '';
    const adv = cellAdv(G, sel.x, sel.y, makeJob(TG, S, k, 'V', f, land), HhB, SsB);
    const absJ = makeJob(TG, S, k, 'V', f, land); absJ.groups.forEach(g => g.ref = g.ref.map(() => 0));
    const abs = cellAdv(G, sel.x, sel.y, absJ, HhB, SsB);
    state.tgtGain[k] = { abs, adv };
    rows.push(`<tr data-k="${k}" class="${k === curTgtKey() ? 'cur' : ''}"><td style="color:${o.c};font-weight:700">${TGN[k]}</td><td>${Math.round(o.lo + 360) % 360}–${Math.round(o.hi + 360) % 360}°</td><td class="hm">${Math.round(o.dist).toLocaleString()} km</td><td>${o.band[0].toFixed(0)}–${o.band[1].toFixed(0)}°</td><td>${hzmax.toFixed(1)}°</td><td><b>${abs.toFixed(1)}</b></td><td class="${cl(adv)}">${adv > 0 ? '+' : ''}${adv.toFixed(1)}</td></tr>`);
  }
  $('tbl').innerHTML = rows.join('');
  drawHz(st); drawProf(st); drawPat(st); drawWheels(st);
}

function cvSetup(id) {
  const c = $(id), r = c.getBoundingClientRect(), d = window.devicePixelRatio || 1;
  c.width = Math.max(10, r.width * d); c.height = Math.max(10, r.height * d);
  const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, r.width, r.height); return [x, r.width, r.height];
}
export { cvSetup };
const curTgtKey = () => state.viewTgt;
/** Click a row of the table to choose the target shown in the profile and elevation diagrams. */
export function initTargetPick() {
  $('tbl').addEventListener('click', e => { const tr = e.target.closest('tr[data-k]'); if (tr) { state.viewTgt = tr.dataset.k; showPoint(); } });
}

function drawHz(st) {
  const { S, TG, sel, G } = state;
  const [x, W, H] = cvSetup('cvHz'); const cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 14, A = st.h0 + (S.pol === 'H' ? S.hant : S.base);
  x.fillStyle = '#eef5f9'; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fill();
  for (const k of KEYS) {
    const o = TG[k]; x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, R, (o.lo - 90) * D2R, (o.hi - 90) * D2R); x.closePath(); x.fillStyle = o.c + '2a'; x.fill();
    const a = (o.az - 90) * D2R; x.fillStyle = o.c; x.font = '600 10px sans-serif'; x.fillText(TGN[k], cx + Math.cos(a) * (R - 14) - 9, cy + Math.sin(a) * (R - 14) + 3);
  }
  x.beginPath();
  for (let a = 0; a <= 360; a += 2) {
    getProf(G, sel.x, sel.y, a, HhB, SsB); const e = Math.max(0, Math.min(20, horizonDeg(HhB, A))); const r = R * (1 - e / 20), an = (a - 90) * D2R;
    if (a === 0) x.moveTo(cx + Math.cos(an) * r, cy + Math.sin(an) * r); else x.lineTo(cx + Math.cos(an) * r, cy + Math.sin(an) * r);
  }
  x.arc(cx, cy, R, -Math.PI / 2, 1.5 * Math.PI, false); x.fillStyle = 'rgba(91,60,30,.55)'; x.fill('evenodd');
  x.strokeStyle = '#94a3b8'; x.lineWidth = .6; for (const e of [5, 10, 15]) { x.beginPath(); x.arc(cx, cy, R * (1 - e / 20), 0, 7); x.stroke(); }
  x.fillStyle = '#5b6873'; x.font = '9px sans-serif'; for (const e of [5, 10, 15]) x.fillText(e + '°', cx + 2, cy - R * (1 - e / 20) + 9);
  x.fillStyle = '#14202b'; x.font = '600 11px sans-serif'; x.fillText('N', cx - 4, cy - R - 3); x.fillText('E', cx + R + 3, cy + 4); x.fillText('S', cx - 4, cy + R + 12); x.fillText('W', cx - R - 12, cy + 4);
}

function drawProf(st) {
  const { S, TG, sel, G } = state;
  const [x, W, H] = cvSetup('cvProf'); const k = curTgtKey(), o = TG[k], h = S.pol === 'H' ? S.hant : S.base, A = st.h0 + h;
  getProf(G, sel.x, sel.y, o.az, HhB, SsB); $('geoTgt').textContent = `${TGN[k]} ${Math.round(o.az)}° · ${S.pol === 'H' ? t('polH') : t('polV')}`;
  const xmax = 10000; let ymax = Math.max(A + 20, 50), ymin = -30; for (let i = 0; i < NS && STEPS[i] <= xmax; i++) ymax = Math.max(ymax, HhB[i] + 20); ymax = Math.max(ymax, A + (A - ymin) * 0.7 + 80);
  const pl = 34, pr = 6, pt = 6, pb = 18, X = d => pl + d / xmax * (W - pl - pr), Y = v => pt + (ymax - v) / (ymax - ymin) * (H - pt - pb);
  x.fillStyle = '#eef5f9'; x.fillRect(pl, pt, W - pl - pr, H - pt - pb);
  x.beginPath(); x.moveTo(X(0), Y(ymin)); x.lineTo(X(0), Y(st.h0)); for (let i = 0; i < NS && STEPS[i] <= xmax; i++) x.lineTo(X(STEPS[i]), Y(Math.max(ymin, HhB[i]))); x.lineTo(X(xmax), Y(ymin)); x.closePath(); x.fillStyle = '#b8a888'; x.fill();
  x.strokeStyle = '#0369a1'; x.lineWidth = 3; for (let i = 0; i < NS && STEPS[i] <= xmax; i++) if (SsB[i]) { x.beginPath(); x.moveTo(X(i ? STEPS[i - 1] : 0), Y(HhB[i])); x.lineTo(X(STEPS[i]), Y(HhB[i])); x.stroke(); }
  x.strokeStyle = o.c; x.lineWidth = 1; x.setLineDash([4, 3]); const labs = [];
  for (const a of o.band) {
    const tn = Math.tan(a * D2R); let xe = xmax, ye = A + xmax * tn; if (ye > ymax) { xe = (ymax - A) / tn; ye = ymax; }
    x.beginPath(); x.moveTo(X(0), Y(A)); x.lineTo(X(xe), Y(ye)); x.stroke(); labs.push([X(xe), Y(ye), a]);
  }
  x.setLineDash([]); x.font = '600 11px sans-serif'; x.lineJoin = 'round';
  const top = labs.filter(l => l[1] <= pt + 1).sort((p, q) => p[0] - q[0]), side = labs.filter(l => l[1] > pt + 1).sort((p, q) => p[1] - q[1]);
  const put = (tt, tx, ty) => { x.strokeStyle = '#ffffffee'; x.lineWidth = 3; x.strokeText(tt, tx, ty); x.fillStyle = o.c; x.fillText(tt, tx, ty); };
  let lx = -99; for (const [px, , a] of top) { const tt = a.toFixed(1) + '°', w = x.measureText(tt).width; let tx = Math.max(px + 4, lx + 6); tx = Math.min(tx, W - pr - w - 2); lx = tx + w; put(tt, tx, pt + 12); }
  let ly = pt + 12; for (const [, py, a] of side) { const tt = a.toFixed(1) + '°', w = x.measureText(tt).width; let ty = Math.max(py - 4, ly + 12); ly = ty; put(tt, W - pr - w - 2, ty); }
  x.fillStyle = '#b4123c'; x.beginPath(); x.arc(X(0), Y(A), 4, 0, 7); x.fill();
  x.fillStyle = '#5b6873'; x.font = '10px sans-serif'; for (const d of [0, 2000, 4000, 6000, 8000, 10000]) x.fillText(d / 1000 + ' km', X(d) - (d ? 12 : 0), H - 4);
  x.fillText('0 m', 2, Y(0) + 3); x.fillStyle = '#b4123c'; x.font = '600 10px sans-serif'; x.fillText(Math.round(A) + ' m', X(0) + 7, Y(A) + 12);
}

function drawPat(st) {
  const { S, TG } = state;
  const [x, W, H] = cvSetup('cvPat'); const k = curTgtKey(), o = TG[k], f = curF(); const pl = 26, pr = 6, pt = 8, pb = 18, X = a => pl + a / 40 * (W - pl - pr);
  const s = [], r = []; for (let a = 0.5; a <= 40; a += 0.5) { s.push(gainAt(st, S.pol, f, o.az, a, false)); r.push(gainAt(st, S.pol, f, o.az, a, true)); }
  const gmax = Math.ceil(Math.max(...s, ...r) / 3) * 3 + 1, gmin = gmax - 27, Y = g => pt + (gmax - Math.max(gmin, g)) / (gmax - gmin) * (H - pt - pb);
  x.fillStyle = o.c + '22'; x.fillRect(X(o.band[0]), pt, X(o.band[1]) - X(o.band[0]), H - pt - pb);
  x.strokeStyle = '#e2e8f0'; x.lineWidth = .6; for (let g = gmax; g >= gmin; g -= 6) { x.beginPath(); x.moveTo(pl, Y(g)); x.lineTo(W - pr, Y(g)); x.stroke(); x.fillStyle = '#5b6873'; x.font = '9px sans-serif'; x.fillText(Math.round(g), 2, Y(g) + 3); }
  const line = (arr, c, dash) => { x.strokeStyle = c; x.lineWidth = dash ? 1.2 : 2; x.setLineDash(dash ? [4, 3] : []); x.beginPath(); arr.forEach((g, i) => { const a = 0.5 + i * 0.5; i ? x.lineTo(X(a), Y(g)) : x.moveTo(X(a), Y(g)); }); x.stroke(); x.setLineDash([]); };
  line(r, '#64748b', true); line(s, o.c, false);
  x.fillStyle = '#5b6873'; x.font = '9px sans-serif'; for (const a of [0, 10, 20, 30, 40]) x.fillText(a + '°', X(a) - 6, H - 5); x.fillText('dBi', pl + 2, pt + 8);
}

// Map canvas: hillshade base, imagery, heat overlay, POI markers, pan/zoom/select.
import { D2R } from '../engine/core.js';
import { TGN, KEYS, SP4 } from '../engine/targets.js';
import { state, } from '../state.js';
import { $ } from './dom.js';
import { getLang } from '../i18n/index.js';

const mc = () => $('map');
let mx = null, dpr = 1;
let onSelect = () => {};

export function setSelectHandler(fn) { onSelect = fn; }

export function buildBase() {
  const { W, H, elev, sea } = state.G, RES = state.site.res;
  const base = document.createElement('canvas'); base.width = W; base.height = H;
  const c = base.getContext('2d'); const im = c.createImageData(W, H), d = im.data;
  const lz = Math.sin(45 * D2R), lxv = -Math.cos(45 * D2R) * Math.SQRT1_2, lyv = -Math.cos(45 * D2R) * Math.SQRT1_2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, p = i * 4;
    if (sea[i]) { d[p] = 169; d[p + 1] = 201; d[p + 2] = 218; d[p + 3] = 255; continue; }
    const e = k => sea[k] ? 0 : elev[k];
    const xl = x > 0 ? i - 1 : i, xr = x < W - 1 ? i + 1 : i, yu = y > 0 ? i - W : i, yd = y < H - 1 ? i + W : i;
    const gx = (e(xr) - e(xl)) / (2 * RES), gy = (e(yd) - e(yu)) / (2 * RES); const nz = 1 / Math.hypot(gx, gy, 1);
    let sh = ((-gx * lxv) + (-gy * -lyv) + lz) * nz; sh = Math.max(0.35, Math.min(1.15, 0.55 + sh * 0.6));
    const tE = Math.min(1, elev[i] / 320); const r = 206 - tE * 56, g = 214 - tE * 70, b = 184 - tE * 84;
    d[p] = Math.min(255, r * sh); d[p + 1] = Math.min(255, g * sh); d[p + 2] = Math.min(255, b * sh); d[p + 3] = 255;
  }
  c.putImageData(im, 0, 0);
  state.base = base;
  const heat = document.createElement('canvas'); heat.width = W; heat.height = H; state.heat = heat;
}

/** Starts loading the site's base-map images (redraws when ready). */
export function loadBasemaps() {
  state.IMG = {};
  for (const [k, bm] of Object.entries(state.site.basemaps || {})) {
    const im = new Image(); im.onload = () => draw(); im.src = bm.url; state.IMG[k] = im;
  }
}

export function resize() { dpr = window.devicePixelRatio || 1; const c = mc(); c.width = c.clientWidth * dpr; c.height = c.clientHeight * dpr; draw(); }
export const g2s = (x, y) => { const v = state.view, c = mc(); return [(x - v.cx) * v.s + c.clientWidth / 2, (y - v.cy) * v.s + c.clientHeight / 2]; };
export const s2g = (sx, sy) => { const v = state.view, c = mc(); return [(sx - c.clientWidth / 2) / v.s + v.cx, (sy - c.clientHeight / 2) / v.s + v.cy]; };

export function fit() {
  const { proj, site, view } = state, c = mc();
  const [x0, y0] = proj.ll2g(...site.fitBox[0]), [x1, y1] = proj.ll2g(...site.fitBox[1]);
  view.cx = (x0 + x1) / 2; view.cy = (y0 + y1) / 2;
  view.s = Math.min(c.clientWidth / (x1 - x0), c.clientHeight / (y1 - y0)) * 0.95; draw();
}

const KC = { pk: '#6b2d0c', vw: '#0f2a3d', cs: '#0369a1', cp: '#155e75', my: '#b4123c' };
const KORDER = { my: 0, pk: 1, vw: 2, cs: 3, cp: 4 };
/** Computes grid coordinates (gx, gy) of the site's POI (mutates the POI arrays like the legacy code). */
export function placePoi() {
  for (const p of state.site.poi) { const g = state.proj.ll2g(p[3], p[4]); p.gx = Math.round(g[0]); p.gy = Math.round(g[1]); }
}
export function allPts() {
  return state.site.poi.concat(state.MY.map(m => {
    const p = [m.n || '★', m.n || '★', 'my', m.lat, m.lon, 0]; const g = state.proj.ll2g(m.lat, m.lon);
    p.gx = Math.round(g[0]); p.gy = Math.round(g[1]); p.my = m; return p;
  }));
}

export function draw() {
  const { G, S, view, site, TG, sel } = state; if (!G) return;
  const c = mc(); mx = c.getContext('2d'); const RES = site.res;
  const W = c.clientWidth, H = c.clientHeight;
  mx.setTransform(dpr, 0, 0, dpr, 0, 0); mx.fillStyle = '#a9c9da'; mx.fillRect(0, 0, W, H);
  const [ox, oy] = g2s(-0.5, -0.5), dw = G.W * view.s, dh = G.H * view.s;
  const ov = state.IMG[S.bg], bm = site.basemaps && site.basemaps[S.bg];
  if (ov && bm && ov.complete && ov.naturalWidth) {
    const r = bm.res / RES; mx.fillStyle = S.bg === 'photo' ? '#2c424c' : '#bed2e6'; mx.fillRect(0, 0, W, H);
    mx.imageSmoothingEnabled = true; mx.drawImage(ov, ox, oy, ov.naturalWidth * r * view.s, ov.naturalHeight * r * view.s);
  } else { mx.imageSmoothingEnabled = view.s < 3; mx.drawImage(state.base, ox, oy, dw, dh); }
  const hid = site.hires && site.hires[S.bg];
  if (hid && view.s > 2.6) {
    for (const tl of hid.tiles) {
      const [gx, gy] = state.proj.ll2g(tl.n, tl.w); const [ex0, ey0] = g2s(gx, gy);
      const sw = tl.pw * hid.res / RES * view.s, sh = tl.ph * hid.res / RES * view.s;
      if (ex0 > W || ey0 > H || ex0 + sw < 0 || ey0 + sh < 0) continue;
      if (!tl.img) { tl.img = new Image(); tl.img.onload = () => draw(); tl.img.src = tl.url; }
      if (tl.img.complete && tl.img.naturalWidth) mx.drawImage(tl.img, ex0, ey0, sw + 0.5, sh + 0.5);
    }
  }
  mx.globalAlpha = S.opac / 100; mx.imageSmoothingEnabled = view.s > 2.5; mx.drawImage(state.heat, ox, oy, dw, dh); mx.globalAlpha = 1;
  if (sel) {
    const [sx, sy] = g2s(sel.x, sel.y); const keys = S.tgt === 'ALL' || S.tgt === 'ALL4' ? SP4 : [S.tgt]; const R0 = Math.min(110, Math.min(W, H) * 0.22);
    for (const k of KEYS) {
      const o = TG[k], on = keys.includes(k); if (o.lp && !on) continue; mx.beginPath(); mx.moveTo(sx, sy); const R = on ? R0 : R0 * 0.62;
      mx.arc(sx, sy, R, (o.lo - 90) * D2R, (o.hi - 90) * D2R); mx.closePath(); mx.fillStyle = o.c + (on ? '50' : '22'); mx.fill(); mx.strokeStyle = o.c; mx.lineWidth = on ? 1.5 : .6; mx.stroke();
      if (on) { const a = (o.az - 90) * D2R; mx.font = '700 12px sans-serif'; mx.strokeStyle = '#fff'; mx.lineWidth = 3; const tx = sx + Math.cos(a) * (R + 8) - 10, ty = sy + Math.sin(a) * (R + 8) + 4; mx.strokeText(TGN[k], tx, ty); mx.fillStyle = o.c; mx.fillText(TGN[k], tx, ty); }
    }
    mx.strokeStyle = '#fff'; mx.lineWidth = 4; mx.beginPath(); mx.arc(sx, sy, 7, 0, 7); mx.stroke(); mx.strokeStyle = '#0f2a3d'; mx.lineWidth = 2; mx.beginPath(); mx.arc(sx, sy, 7, 0, 7); mx.stroke(); mx.beginPath(); mx.moveTo(sx - 13, sy); mx.lineTo(sx + 13, sy); mx.moveTo(sx, sy - 13); mx.lineTo(sx, sy + 13); mx.stroke();
  }
  mx.font = '12px "IBM Plex Sans JP","Hiragino Sans",sans-serif'; mx.lineJoin = 'round'; const boxes = [];
  const LG = getLang();
  const pts = allPts().sort((a, b) => KORDER[a[2]] - KORDER[b[2]]);
  for (const p of pts) {
    const [sx, sy] = g2s(p.gx, p.gy); if (sx < -60 || sy < -20 || sx > W + 60 || sy > H + 20) continue; const k = p[2];
    if ((k === 'cs' || k === 'cp') && view.s < 1.3) continue;
    mx.fillStyle = KC[k]; mx.strokeStyle = '#fff'; mx.lineWidth = 1.5; mx.beginPath();
    if (k === 'pk') { mx.moveTo(sx, sy - 6); mx.lineTo(sx + 5.5, sy + 4); mx.lineTo(sx - 5.5, sy + 4); mx.closePath(); }
    else if (k === 'my') { for (let i = 0; i < 10; i++) { const r = i % 2 ? 3 : 7, a = -Math.PI / 2 + i * Math.PI / 5; mx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r); } mx.closePath(); }
    else if (k === 'cp') { mx.rect(sx - 3.5, sy - 3.5, 7, 7); } else mx.arc(sx, sy, 3.8, 0, 7);
    mx.stroke(); mx.fill();
    const lab = LG === 'ja' ? p[0] : p[1].replace(/ \(.*\)$/, ''), tw = mx.measureText(lab).width, bx = [sx + 8, sy - 8, sx + 10 + tw, sy + 6];
    if (boxes.some(q => !(bx[2] < q[0] || bx[0] > q[2] || bx[3] < q[1] || bx[1] > q[3]))) continue; boxes.push(bx);
    mx.strokeStyle = '#ffffffe6'; mx.lineWidth = 3.2; mx.strokeText(lab, sx + 8, sy + 4); mx.fillStyle = '#14202b'; mx.fillText(lab, sx + 8, sy + 4);
  }
  mx.fillStyle = S.bg === 'photo' ? '#fff' : '#14202b'; mx.font = '11px sans-serif'; const km = 1000 / RES * view.s; mx.fillRect(W - 20 - km, H - 30, km, 3); mx.fillText('1 km', W - 20 - km, H - 36);
}

export function zoomAt(sx, sy, k) {
  const v = state.view, c = mc(); const [gx, gy] = s2g(sx, sy);
  v.s = Math.max(0.3, Math.min(30, v.s * k)); v.cx = gx - (sx - c.clientWidth / 2) / v.s; v.cy = gy - (sy - c.clientHeight / 2) / v.s; draw();
}

export function initMap() {
  const c = mc(); const ptrs = new Map(); let drag = null, pinch = null; const view = state.view;
  new ResizeObserver(resize).observe($('mapbox'));
  c.addEventListener('pointerdown', e => {
    c.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (ptrs.size === 1) drag = { x: e.offsetX, y: e.offsetY, cx: view.cx, cy: view.cy, moved: false };
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: view.s }; drag = null; }
  });
  c.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, pinch.s * d / pinch.d / view.s); return; }
    if (drag) { const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y; if (Math.hypot(dx, dy) > 4) drag.moved = true; if (drag.moved) { view.cx = drag.cx - dx / view.s; view.cy = drag.cy - dy / view.s; draw(); } }
  });
  c.addEventListener('pointerup', e => {
    ptrs.delete(e.pointerId); if (pinch) { if (ptrs.size < 2) pinch = null; return; }
    const G = state.G;
    if (drag && !drag.moved && G) {
      const [gx, gy] = s2g(e.offsetX, e.offsetY); const x = Math.round(gx), y = Math.round(gy);
      if (x >= 0 && y >= 0 && x < G.W && y < G.H) {
        let poi = null; for (const p of state.site.poi) { const [px, py] = g2s(p.gx, p.gy); if (Math.hypot(px - e.offsetX, py - e.offsetY) < 9) { poi = p; break; } }
        state.sel = poi ? { x: poi.gx, y: poi.gy, poi } : { x, y, poi: null }; onSelect(); draw();
      }
    }
    drag = null;
  });
  c.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); drag = null; pinch = null; });
  c.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  $('zin').onclick = () => zoomAt(c.clientWidth / 2, c.clientHeight / 2, 1.4);
  $('zout').onclick = () => zoomAt(c.clientWidth / 2, c.clientHeight / 2, 1 / 1.4);
  $('zfit').onclick = fit;
}

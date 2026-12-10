// Map canvas: hillshade base, imagery, heat overlay, POI markers, pan/zoom/select.
import { D2R } from '../engine/core.js';
import { TGN, KEYS } from '../engine/targets.js';
import { state } from '../state.js';
import { $ } from './dom.js';
import { drawTileLayer } from './tiles.js';
import { canvasGeo } from './heat.js';
import { pickerActive, pickerZoom } from './worldmap.js';

const mc = () => $('map');
let mx = null, dpr = 1;
let onSelect = () => {};

export function setSelectHandler(fn) { onSelect = fn; }

export function buildBase() {
  const { W, elev, sea } = state.G, RES = state.site.res;
  const geo = canvasGeo(); state.canvasGeo = geo; const { sx0, sy0, sub, cw, ch } = geo;
  const base = document.createElement('canvas'); base.width = cw; base.height = ch;
  const c = base.getContext('2d'); const im = c.createImageData(cw, ch), d = im.data;
  const lz = Math.sin(45 * D2R), lxv = -Math.cos(45 * D2R) * Math.SQRT1_2, lyv = -Math.cos(45 * D2R) * Math.SQRT1_2;
  const sc = state.scored, X1 = sc.x1 - 1, Y1 = sc.y1 - 1;
  let emax = 320; // colour ramp top: legacy value for Chichijima, 95th percentile of the area otherwise
  if (state.site.dynamic) {
    const v = []; for (let y = sy0; y < sc.y1; y += 8) for (let x = sx0; x < sc.x1; x += 8) { const e0 = elev[y * W + x]; if (e0 > 0) v.push(e0); }
    v.sort((a, b) => a - b); emax = Math.max(100, v.length ? v[Math.floor(v.length * 0.95)] : 100);
  }
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
    const x = sx0 + cx * sub, y = sy0 + cy * sub, i = y * W + x, p = (cy * cw + cx) * 4;
    if (sea[i]) { d[p] = 169; d[p + 1] = 201; d[p + 2] = 218; d[p + 3] = 255; continue; }
    const e = k => sea[k] ? 0 : elev[k];
    const xl = x - sub >= sc.x0 ? i - sub : i, xr = x + sub <= X1 ? i + sub : i, yu = y - sub >= sc.y0 ? i - sub * W : i, yd = y + sub <= Y1 ? i + sub * W : i;
    const gx = (e(xr) - e(xl)) / (2 * RES * sub), gy = (e(yd) - e(yu)) / (2 * RES * sub); const nz = 1 / Math.hypot(gx, gy, 1);
    let sh = ((-gx * lxv) + (-gy * -lyv) + lz) * nz; sh = Math.max(0.35, Math.min(1.15, 0.55 + sh * 0.6));
    const tE = Math.min(1, elev[i] / emax); const r = 206 - tE * 56, g = 214 - tE * 70, b = 184 - tE * 84;
    d[p] = Math.min(255, r * sh); d[p + 1] = Math.min(255, g * sh); d[p + 2] = Math.min(255, b * sh); d[p + 3] = 255;
  }
  c.putImageData(im, 0, 0);
  state.base = base;
  const heat = document.createElement('canvas'); heat.width = cw; heat.height = ch; state.heat = heat;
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
  view.s = Math.min(c.clientWidth / (x1 - x0), c.clientHeight / (y1 - y0)) * 0.95; view.min = Math.min(0.3, view.s * 0.5); draw();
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

let raf = 0;
/** Coalesces redraw requests (tiles finishing to load). */
export function scheduleDraw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); }

export function draw() {
  const { G, S, view, site, TG, sel } = state; if (!G) return;
  const c = mc(); mx = c.getContext('2d'); const RES = site.res;
  const W = c.clientWidth, H = c.clientHeight;
  mx.setTransform(dpr, 0, 0, dpr, 0, 0); mx.fillStyle = '#a9c9da'; mx.fillRect(0, 0, W, H);
  const [ox, oy] = g2s(-0.5, -0.5);
  const ov = state.IMG[S.bg], bm = site.basemaps && site.basemaps[S.bg], tl = site.tileLayers && site.tileLayers[S.bg];
  const geo = state.canvasGeo, hx = ox + geo.sx0 * view.s, hy = oy + geo.sy0 * view.s, hw = geo.cw * geo.sub * view.s, hh = geo.ch * geo.sub * view.s;
  if (tl) {
    mx.fillStyle = '#d8dee0'; mx.fillRect(0, 0, W, H);
    // grid pixel -> web-Mercator world pixel at the grid zoom z is X0 + gx + 0.5; tiles of zoom zb are drawn at scale 2^(z-zb)
    const { z, X0, Y0 } = site.projection, zb = Math.max(0, Math.min(tl.maxZoom, Math.round(z + Math.log2(view.s))));
    const a = view.s * 2 ** (z - zb), bx = (-X0 - 0.5 - view.cx) * view.s + W / 2, by = (-Y0 - 0.5 - view.cy) * view.s + H / 2;
    drawTileLayer(mx, tl, zb, a, bx, by, W, H, scheduleDraw);
  } else if (ov && bm && ov.complete && ov.naturalWidth) {
    const r = bm.res / RES; mx.fillStyle = S.bg === 'photo' ? '#2c424c' : '#bed2e6'; mx.fillRect(0, 0, W, H);
    mx.imageSmoothingEnabled = true; mx.drawImage(ov, ox, oy, ov.naturalWidth * r * view.s, ov.naturalHeight * r * view.s);
  } else { mx.imageSmoothingEnabled = view.s < 3; mx.drawImage(state.base, hx, hy, hw, hh); }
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
  mx.globalAlpha = S.opac / 100; mx.imageSmoothingEnabled = view.s > 2.5; mx.drawImage(state.heat, hx, hy, hw, hh); mx.globalAlpha = 1;
  if (site.dynamic) { mx.strokeStyle = '#0f2a3d'; mx.lineWidth = 1.2; mx.setLineDash([6, 4]); mx.strokeRect(hx, hy, hw, hh); mx.setLineDash([]); }
  if (sel) {
    const [sx, sy] = g2s(sel.x, sel.y); const R0 = Math.min(110, Math.min(W, H) * 0.22);
    // sector length = value toward the target chosen in "Sectors show": terrain gain (dB vs flat ground all around, as the heat map)
    // or antenna gain (dBi). The best direction reaches R0, the worst about 25 % of it.
    const sm = S.secMode === 'abs' ? 'abs' : 'adv', sv = k => tg[k][sm];
    const tg = state.tgtGain, gv = KEYS.map(k => tg[k] && sv(k)).filter(v => v != null), gmax = Math.max(...gv), gmin = Math.min(Math.min(...gv), gmax - 6);
    const rad = k => tg[k] && gv.length ? R0 * (0.25 + 0.75 * (sv(k) - gmin) / (gmax - gmin)) : R0 * 0.6;
    for (const k of KEYS) {
      const o = TG[k], on = true; mx.beginPath(); mx.moveTo(sx, sy); const R = rad(k);
      mx.arc(sx, sy, R, (o.lo - 90) * D2R, (o.hi - 90) * D2R); mx.closePath(); mx.fillStyle = o.c + (on ? '50' : '22'); mx.fill(); mx.strokeStyle = o.c; mx.lineWidth = on ? 1.5 : .6; mx.stroke();
      if (on) { const a = (o.az - 90) * D2R; mx.font = '700 12px sans-serif'; mx.strokeStyle = '#fff'; mx.lineWidth = 3; const tx = sx + Math.cos(a) * (R + 8) - 10, ty = sy + Math.sin(a) * (R + 8) + 4; const lab = TGN[k] + (tg[k] ? ' ' + (sm === 'adv' && sv(k) > 0 ? '+' : '') + sv(k).toFixed(1) : ''); mx.strokeText(lab, tx, ty); mx.fillStyle = o.c; mx.fillText(lab, tx, ty); }
    }
    mx.strokeStyle = '#fff'; mx.lineWidth = 4; mx.beginPath(); mx.arc(sx, sy, 7, 0, 7); mx.stroke(); mx.strokeStyle = '#0f2a3d'; mx.lineWidth = 2; mx.beginPath(); mx.arc(sx, sy, 7, 0, 7); mx.stroke(); mx.beginPath(); mx.moveTo(sx - 13, sy); mx.lineTo(sx + 13, sy); mx.moveTo(sx, sy - 13); mx.lineTo(sx, sy + 13); mx.stroke();
  }
  mx.font = '12px "IBM Plex Sans JP","Hiragino Sans",sans-serif'; mx.lineJoin = 'round'; const boxes = [];
  const pts = allPts().sort((a, b) => KORDER[a[2]] - KORDER[b[2]]);
  for (const p of pts) {
    const [sx, sy] = g2s(p.gx, p.gy); if (sx < -60 || sy < -20 || sx > W + 60 || sy > H + 20) continue; const k = p[2];
    if ((k === 'cs' || k === 'cp') && view.s < 1.3) continue;
    mx.fillStyle = KC[k]; mx.strokeStyle = '#fff'; mx.lineWidth = 1.5; mx.beginPath();
    if (k === 'pk') { mx.moveTo(sx, sy - 6); mx.lineTo(sx + 5.5, sy + 4); mx.lineTo(sx - 5.5, sy + 4); mx.closePath(); }
    else if (k === 'my') { for (let i = 0; i < 10; i++) { const r = i % 2 ? 3 : 7, a = -Math.PI / 2 + i * Math.PI / 5; mx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r); } mx.closePath(); }
    else if (k === 'cp') { mx.rect(sx - 3.5, sy - 3.5, 7, 7); } else mx.arc(sx, sy, 3.8, 0, 7);
    mx.stroke(); mx.fill();
    const lab = p[1].replace(/ \(.*\)$/, ''), tw = mx.measureText(lab).width, bx = [sx + 8, sy - 8, sx + 10 + tw, sy + 6];
    if (boxes.some(q => !(bx[2] < q[0] || bx[0] > q[2] || bx[3] < q[1] || bx[1] > q[3]))) continue; boxes.push(bx);
    mx.strokeStyle = '#ffffffe6'; mx.lineWidth = 3.2; mx.strokeText(lab, sx + 8, sy + 4); mx.fillStyle = '#14202b'; mx.fillText(lab, sx + 8, sy + 4);
  }
  mx.fillStyle = S.bg === 'photo' ? '#fff' : '#14202b'; mx.font = '11px sans-serif'; const km = 1000 / RES * view.s; mx.fillRect(W - 20 - km, H - 30, km, 3); mx.fillText('1 km', W - 20 - km, H - 36);
}

export function zoomAt(sx, sy, k) {
  const v = state.view, c = mc(); const [gx, gy] = s2g(sx, sy);
  v.s = Math.max(v.min || 0.3, Math.min(30, v.s * k)); v.cx = gx - (sx - c.clientWidth / 2) / v.s; v.cy = gy - (sy - c.clientHeight / 2) / v.s; draw();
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
      const sc = state.scored; if (x >= sc.x0 && y >= sc.y0 && x < sc.x1 && y < sc.y1) {
        let poi = null; for (const p of state.site.poi) { const [px, py] = g2s(p.gx, p.gy); if (Math.hypot(px - e.offsetX, py - e.offsetY) < 9) { poi = p; break; } }
        state.sel = poi ? { x: poi.gx, y: poi.gy, poi } : { x, y, poi: null }; onSelect(); draw();
      }
    }
    drag = null;
  });
  c.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); drag = null; pinch = null; });
  c.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  $('zin').onclick = () => pickerActive() ? pickerZoom(1.6) : zoomAt(c.clientWidth / 2, c.clientHeight / 2, 1.4);
  $('zout').onclick = () => pickerActive() ? pickerZoom(1 / 1.6) : zoomAt(c.clientWidth / 2, c.clientHeight / 2, 1 / 1.4);
  $('zfit').onclick = () => { if (!pickerActive()) fit(); };
}

// World map to pick a location: OpenStreetMap / satellite tiles, pan, zoom, click to place a marker.
import { TILE, lonToX, latToY, xToLon, yToLat, worldSize } from '../engine/tiles.js';
import { drawTileLayer } from './tiles.js';
import { TILE_LAYERS } from '../site/dynamic.js';
import { $ } from './dom.js';

const wm = { u: 0.5, v: 0.4, zf: 2, marker: null, active: false, layer: 'osm', onPick: null, footprint: null };
let raf = 0;
const cvs = () => $('pick');
export const pickerActive = () => wm.active;

const clampV = () => { wm.v = Math.max(0.0001, Math.min(0.9999, wm.v)); wm.u = ((wm.u % 1) + 1) % 1; };

export function setPickerLayer(k) { wm.layer = TILE_LAYERS[k] ? k : 'osm'; schedule(); }
/** Footprint callback: returns {z, x0, y0, x1, y1, bx0, by0, bx1, by1} (global pixels at zoom z) or null. */
export function setFootprint(fn) { wm.footprint = fn; schedule(); }
export function setMarker(lat, lon) { wm.marker = (lat == null) ? null : { lat, lon }; schedule(); }

export function openPicker(lat, lon, onPick) {
  wm.active = true; wm.onPick = onPick; wm.marker = (lat == null) ? null : { lat, lon };
  $('map').style.display = 'none'; cvs().style.display = 'block'; $('pickHint').style.display = 'block';
  if (lat != null) { wm.u = (lon + 180) / 360; wm.v = latToY(lat, 0) / TILE; wm.zf = Math.max(wm.zf, 8); } else { wm.u = 0.5; wm.v = 0.4; wm.zf = 2; }
  resize();
}
export function closePicker() { wm.active = false; cvs().style.display = 'none'; $('map').style.display = 'block'; $('pickHint').style.display = 'none'; }
export function pickerZoom(k) { wm.zf = Math.max(1, Math.min(18, wm.zf + Math.log2(k))); schedule(); }
export function pickerResize() { if (wm.active) resize(); }

function resize() { const c = cvs(), d = window.devicePixelRatio || 1; c.width = c.clientWidth * d; c.height = c.clientHeight * d; schedule(); }
function schedule() { if (wm.active && !raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); }

// world (unit square) <-> screen
const scale = () => TILE * 2 ** wm.zf; // screen px per unit world
const toScreen = (u, v, W, H) => [(u - wm.u) * scale() + W / 2, (v - wm.v) * scale() + H / 2];

function draw() {
  const c = cvs(), W = c.clientWidth, H = c.clientHeight, d = window.devicePixelRatio || 1, x = c.getContext('2d');
  x.setTransform(d, 0, 0, d, 0, 0); x.fillStyle = '#aad3df'; x.fillRect(0, 0, W, H);
  const layer = TILE_LAYERS[wm.layer], zb = Math.max(0, Math.min(layer.maxZoom, Math.round(wm.zf)));
  const a = 2 ** (wm.zf - zb), bx = W / 2 - wm.u * scale(), by = H / 2 - wm.v * scale();
  // draw the world once per wrap that is visible (tile x index is wrapped inside drawTileLayer)
  drawTileLayer(x, layer, zb, a, bx, by, W, H, schedule);
  const fp = wm.footprint && wm.footprint();
  if (fp) {
    const ws = worldSize(fp.z), f = (X, Y) => toScreen(X / ws, Y / ws, W, H);
    const bx0 = f(fp.bx0, fp.by0), bx1 = f(fp.bx1, fp.by1), s0 = f(fp.x0, fp.y0), s1 = f(fp.x1, fp.y1);
    x.strokeStyle = '#475569'; x.lineWidth = 1; x.setLineDash([5, 4]); x.strokeRect(bx0[0], bx0[1], bx1[0] - bx0[0], bx1[1] - bx0[1]);
    x.setLineDash([]); x.strokeStyle = '#b4123c'; x.lineWidth = 2; x.fillStyle = 'rgba(180,18,60,.12)';
    x.fillRect(s0[0], s0[1], s1[0] - s0[0], s1[1] - s0[1]); x.strokeRect(s0[0], s0[1], s1[0] - s0[0], s1[1] - s0[1]);
  }
  if (wm.marker) {
    const [sx, sy] = toScreen((wm.marker.lon + 180) / 360, latToY(wm.marker.lat, 0) / TILE, W, H);
    x.strokeStyle = '#fff'; x.lineWidth = 4; x.beginPath(); x.arc(sx, sy, 7, 0, 7); x.stroke();
    x.strokeStyle = '#b4123c'; x.lineWidth = 2; x.beginPath(); x.arc(sx, sy, 7, 0, 7); x.moveTo(sx - 13, sy); x.lineTo(sx + 13, sy); x.moveTo(sx, sy - 13); x.lineTo(sx, sy + 13); x.stroke();
  }
  const attr = layer.attribution; x.font = '10px sans-serif'; const tw = x.measureText(attr).width;
  x.fillStyle = 'rgba(255,255,255,.78)'; x.fillRect(W - tw - 12, H - 17, tw + 10, 15); x.fillStyle = '#14202b'; x.fillText(attr, W - tw - 7, H - 6);
}

export function initWorldMap() {
  const c = cvs(), ptrs = new Map(); let drag = null, pinch = null;
  new ResizeObserver(() => { if (wm.active) resize(); }).observe(c);
  c.addEventListener('pointerdown', e => {
    c.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (ptrs.size === 1) drag = { x: e.offsetX, y: e.offsetY, u: wm.u, v: wm.v, moved: false };
    if (ptrs.size === 2) { const [p, q] = [...ptrs.values()]; pinch = { d: Math.hypot(p[0] - q[0], p[1] - q[1]), zf: wm.zf }; drag = null; }
  });
  c.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (pinch && ptrs.size === 2) { const [p, q] = [...ptrs.values()]; wm.zf = Math.max(1, Math.min(18, pinch.zf + Math.log2(Math.hypot(p[0] - q[0], p[1] - q[1]) / pinch.d))); schedule(); return; }
    if (drag) { const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y; if (Math.hypot(dx, dy) > 4) drag.moved = true; if (drag.moved) { wm.u = drag.u - dx / scale(); wm.v = drag.v - dy / scale(); clampV(); schedule(); } }
  });
  c.addEventListener('pointerup', e => {
    ptrs.delete(e.pointerId); if (pinch) { if (ptrs.size < 2) pinch = null; return; }
    if (drag && !drag.moved) {
      const W = c.clientWidth, H = c.clientHeight, u = wm.u + (e.offsetX - W / 2) / scale(), v = wm.v + (e.offsetY - H / 2) / scale();
      if (v > 0 && v < 1) { const lat = yToLat(v * TILE, 0), lon = (((u * 360 - 180) + 540) % 360) - 180; wm.marker = { lat, lon }; schedule(); if (wm.onPick) wm.onPick(lat, lon); }
    }
    drag = null;
  });
  c.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); drag = null; pinch = null; });
  c.addEventListener('wheel', e => {
    e.preventDefault(); const W = c.clientWidth, H = c.clientHeight;
    const u = wm.u + (e.offsetX - W / 2) / scale(), v = wm.v + (e.offsetY - H / 2) / scale();
    wm.zf = Math.max(1, Math.min(18, wm.zf - e.deltaY * 0.0015));
    wm.u = u - (e.offsetX - W / 2) / scale(); wm.v = v - (e.offsetY - H / 2) / scale(); clampV(); schedule();
  }, { passive: false });
}

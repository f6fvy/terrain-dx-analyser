// Slippy-map tile layer (OpenStreetMap-style XYZ tiles) drawn onto a 2D canvas.
const cache = new Map(); // url -> {img, ok}
const MAX = 500;

function tileImage(url, onLoad) {
  let e = cache.get(url);
  if (e) { cache.delete(url); cache.set(url, e); return e; } // refresh LRU order
  e = { img: new Image(), ok: false };
  e.img.onload = () => { e.ok = true; onLoad(); };
  e.img.onerror = () => { e.failed = true; };
  e.img.src = url;
  cache.set(url, e);
  if (cache.size > MAX) cache.delete(cache.keys().next().value);
  return e;
}

/**
 * Draws the tiles of zoom `zb` covering the canvas. Mapping from zb-level world pixels to CSS pixels:
 *   sx = a * Xzb + bx, sy = a * Yzb + by   (a = screen pixels per world pixel of zoom zb)
 */
export function drawTileLayer(ctx, layer, zb, a, bx, by, W, H, onLoad) {
  const n = 2 ** zb, ts = 256 * a;
  const tx0 = Math.floor(-bx / ts), tx1 = Math.floor((W - bx) / ts), ty0 = Math.max(0, Math.floor(-by / ts)), ty1 = Math.min(n - 1, Math.floor((H - by) / ts));
  if ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) > 400) return; // refuse absurd requests (zoom mismatch)
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const url = layer.url.replace('{z}', zb).replace('{x}', ((tx % n) + n) % n).replace('{y}', ty);
    const e = tileImage(url, onLoad);
    if (e.ok) ctx.drawImage(e.img, bx + tx * ts, by + ty * ts, ts + 0.5, ts + 0.5);
  }
}

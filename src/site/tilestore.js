// Browser tile access: IndexedDB cache of raw Terrarium PNGs, download with retries and a small
// worker pool, PNG decoding through the browser (canvas, colour management off).
import { terrariumToElev, wrapTile, createGrid, blitTile, TILE } from '../engine/tiles.js';

const DB_NAME = 'tdx-tiles', STORE = 'tiles';
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') return rej(new Error('no IndexedDB'));
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return dbp;
}
const tx = (mode) => db().then(d => d.transaction(STORE, mode).objectStore(STORE));
const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
export async function cacheGet(key) { try { return await wrap((await tx('readonly')).get(key)); } catch (e) { return undefined; } }
export async function cachePut(key, buf) { try { await wrap((await tx('readwrite')).put(buf, key)); } catch (e) { /* cache is optional */ } }
export async function cacheHas(key) { try { return (await wrap((await tx('readonly')).count(key))) > 0; } catch (e) { return false; } }
export async function cacheCount() { try { return await wrap((await tx('readonly')).count()); } catch (e) { return 0; } }
export async function cacheClear() { try { await wrap((await tx('readwrite')).clear()); } catch (e) { /* ignore */ } }

let cv = null;
/** Decodes a Terrarium PNG into Float32Array(65536) of metres. */
export async function decodeTerrarium(buf) {
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/png' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  if (!cv) cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(TILE, TILE) : Object.assign(document.createElement('canvas'), { width: TILE, height: TILE });
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, TILE, TILE); ctx.drawImage(bmp, 0, 0); if (bmp.close) bmp.close();
  return terrariumToElev(ctx.getImageData(0, 0, TILE, TILE).data);
}

async function fetchBuf(url, signal, tries = 3) {
  let err;
  for (let i = 0; i < tries; i++) {
    if (signal && signal.aborted) throw new DOMException('aborted', 'AbortError');
    try { const r = await fetch(url, { signal }); if (r.ok) return await r.arrayBuffer(); err = new Error('HTTP ' + r.status); }
    catch (e) { if (e.name === 'AbortError') throw e; err = e; }
    await new Promise(r => setTimeout(r, 250 * (i + 1)));
  }
  throw err;
}

/**
 * Downloads (or reads from the cache) every tile of the plan and blits it into a grid.
 * Resolves with {grid, missing: [[i, j]...], stats}. Missing tiles stay sea.
 */
export async function loadTerrain(plan, urlTemplate, { onProgress, signal, concurrency = 8, prefetchOnly = false } = {}) {
  const grid = prefetchOnly ? null : createGrid(plan), jobs = [], missing = [], stats = { total: 0, cached: 0, fetched: 0, bytes: 0 };
  for (let j = 0; j < plan.span; j++) for (let i = 0; i < plan.span; i++) jobs.push([i, j]);
  stats.total = jobs.length; let next = 0, done = 0;
  async function worker() {
    while (next < jobs.length) {
      if (signal && signal.aborted) throw new DOMException('aborted', 'AbortError');
      const [i, j] = jobs[next++], w = wrapTile(plan.tx0 + i, plan.ty0 + j, plan.z);
      if (w) {
        try {
          const key = `terrarium/${plan.z}/${w[0]}/${w[1]}`;
          if (prefetchOnly && await cacheHas(key)) { stats.cached++; done++; if (onProgress) onProgress(done, stats.total, stats); continue; }
          let buf = await cacheGet(key);
          if (buf) stats.cached++; else { buf = await fetchBuf(urlTemplate.replace('{z}', plan.z).replace('{x}', w[0]).replace('{y}', w[1]), signal); stats.fetched++; await cachePut(key, buf); }
          stats.bytes += buf.byteLength; if (!prefetchOnly) blitTile(grid, i, j, await decodeTerrarium(buf));
        } catch (e) { if (e.name === 'AbortError') throw e; missing.push([i, j]); }
      }
      done++; if (onProgress) onProgress(done, stats.total, stats);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return { grid, missing, stats };
}

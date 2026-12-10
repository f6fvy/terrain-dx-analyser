// Node helper: downloads Terrarium tiles for a plan (with an on-disk cache) and decodes them.
import fs from 'node:fs';
import path from 'node:path';
import { decodePng } from './png.mjs';
import { terrariumToElev, wrapTile, TILE } from '../../src/engine/tiles.js';

const URL_T = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

async function fetchRetry(url, tries = 4) {
  let err;
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url); if (r.ok) return Buffer.from(await r.arrayBuffer()); err = new Error('HTTP ' + r.status); }
    catch (e) { err = e; }
    await new Promise(r => setTimeout(r, 300 * (i + 1)));
  }
  throw err;
}

/** Returns {getElev, stats}; getElev(tx, ty) -> Float32Array | null. Tiles outside the map are null (sea). */
export async function loadTiles(plan, cacheDir, concurrency = 8) {
  fs.mkdirSync(cacheDir, { recursive: true });
  const elevs = new Map(), stats = { fetched: 0, cached: 0, bytes: 0, ms: 0 };
  const jobs = [];
  for (let j = 0; j < plan.span; j++) for (let i = 0; i < plan.span; i++) jobs.push([plan.tx0 + i, plan.ty0 + j]);
  const t0 = performance.now(); let next = 0;
  async function worker() {
    while (next < jobs.length) {
      const [tx, ty] = jobs[next++]; const w = wrapTile(tx, ty, plan.z); if (!w) continue;
      const f = path.join(cacheDir, `${plan.z}_${w[0]}_${w[1]}.png`);
      let buf;
      if (fs.existsSync(f)) { buf = fs.readFileSync(f); stats.cached++; }
      else { buf = await fetchRetry(URL_T.replace('{z}', plan.z).replace('{x}', w[0]).replace('{y}', w[1])); fs.writeFileSync(f, buf); stats.fetched++; }
      stats.bytes += buf.length;
      const { w: pw, h: ph, rgba } = decodePng(buf);
      if (pw !== TILE || ph !== TILE) throw new Error('unexpected tile size');
      elevs.set(tx + ',' + ty, terrariumToElev(rgba));
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  stats.ms = performance.now() - t0;
  return { getElev: (tx, ty) => elevs.get(tx + ',' + ty) || null, stats };
}

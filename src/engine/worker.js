// Module worker, one per site: holds the elevation grid and computes terrain advantage for
// lists of cells. Runs are chunked so that a newer run (or cancel) can interrupt a running one.
import { NS, cellAdv } from './core.js';
import { distSeaU16 } from './grid.js';

let G = null, curId = 0;

onmessage = (e) => {
  const m = e.data;
  if (m.type === 'init') {
    G = m.G;
    if (!G.dsea) { // dynamic mode: distance to sea is computed here, off the main thread
      G.dsea = distSeaU16(G.W, G.H, G.sea, G.mx);
      const copy = G.dsea.slice();
      postMessage({ type: 'ready', dsea: copy }, [copy.buffer]);
    } else postMessage({ type: 'ready' });
  } else if (m.type === 'run') { curId = m.id; run(m); }
  else if (m.type === 'cancel') curId = 0;
};

async function run(m) {
  const c = m.cells, out = new Float32Array(c.length), Hh = new Float32Array(NS), Ss = new Uint8Array(NS);
  let t0 = performance.now();
  for (let n = 0; n < c.length; n++) {
    const i = c[n];
    out[n] = cellAdv(G, i % G.W, (i / G.W) | 0, m.job, Hh, Ss);
    if ((n & 15) === 15 && performance.now() - t0 > 60) {
      postMessage({ type: 'prog', id: m.id, p: n / c.length });
      await new Promise(r => setTimeout(r, 0)); // let a newer message (run/cancel) in
      if (curId !== m.id) return;
      t0 = performance.now();
    }
  }
  if (curId !== m.id) return;
  postMessage({ type: 'done', id: m.id, out }, [out.buffer]);
}

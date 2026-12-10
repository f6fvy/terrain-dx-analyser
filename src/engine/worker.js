// Module worker: computes terrain advantage for a list of grid cells.
import { NS, cellAdv } from './core.js';

let G = null;
onmessage = (e) => {
  const m = e.data;
  if (m.type === 'init') { G = m.G; return; }
  if (m.type === 'run') {
    const c = m.cells, out = new Float32Array(c.length), Hh = new Float32Array(NS), Ss = new Uint8Array(NS);
    for (let n = 0; n < c.length; n++) {
      const i = c[n];
      out[n] = cellAdv(G, i % G.W, (i / G.W) | 0, m.job, Hh, Ss);
      if (n % 400 === 0) postMessage({ type: 'prog', id: m.id, p: n / c.length });
    }
    postMessage({ type: 'done', id: m.id, out }, [out.buffer]);
  }
};

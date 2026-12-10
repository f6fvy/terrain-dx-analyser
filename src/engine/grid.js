// Elevation grid helpers.
// Distance to sea (two-pass chamfer); `res` is the cell size in metres (legacy: global RES).
export function distSea(W, H, sea, res) {
  const D = new Float32Array(W * H), INF = 1e9, a = res, b = res * Math.SQRT2;
  for (let i = 0; i < W * H; i++) D[i] = sea[i] ? 0 : INF;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; let v = D[i]; if (!v) continue;
    if (x > 0) v = Math.min(v, D[i - 1] + a);
    if (y > 0) { v = Math.min(v, D[i - W] + a); if (x > 0) v = Math.min(v, D[i - W - 1] + b); if (x < W - 1) v = Math.min(v, D[i - W + 1] + b); }
    D[i] = v;
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x; let v = D[i]; if (!v) continue;
    if (x < W - 1) v = Math.min(v, D[i + 1] + a);
    if (y < H - 1) { v = Math.min(v, D[i + W] + a); if (x < W - 1) v = Math.min(v, D[i + W + 1] + b); if (x > 0) v = Math.min(v, D[i + W - 1] + b); }
    D[i] = v;
  }
  return D;
}

/** Distance to sea in metres as Uint16 (saturates at 65535), for large dynamic grids (2 bytes/pixel). */
export function distSeaU16(W, H, sea, res) {
  const f = distSea(W, H, sea, res), out = new Uint16Array(f.length);
  for (let i = 0; i < f.length; i++) out[i] = f[i] > 65535 ? 65535 : Math.round(f[i]);
  return out;
}

/** Decodes an Int16 grid in tenths of a metre (-32768 = sea) into {elev, sea}. */
export function decodeI16Tenths(arrayBuffer, W, H) {
  const q = new Int16Array(arrayBuffer), n = W * H, elev = new Float32Array(n), sea = new Uint8Array(n);
  if (q.length !== n) throw new Error(`DEM size mismatch: ${q.length} != ${n}`);
  for (let i = 0; i < n; i++) { if (q[i] === -32768) sea[i] = 1; else elev[i] = q[i] / 10; }
  return { W, H, elev, sea };
}

/** Builds the grid object used by the engine. */
export function makeGrid(d, res) {
  const G = { W: d.W, H: d.H, elev: d.elev, sea: d.sea, mx: res, my: res };
  G.dsea = distSea(G.W, G.H, G.sea, res);
  return G;
}

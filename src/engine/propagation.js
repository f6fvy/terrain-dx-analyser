// Simplified HF propagation model (ported verbatim from the legacy file).
// DOM reads of the legacy code (date, RX environment, power, mode) are passed in `ctx`:
//   ctx = { doy, pwr, reqSnr, rxenv }
import { D2R } from './core.js';
import { gc, gcPt, hopAngle, dest } from './geo.js';

export const KP2AP = [[0, 0], [.33, 2], [.67, 3], [1, 4], [1.33, 5], [1.67, 6], [2, 7], [2.33, 9], [2.67, 12], [3, 15], [3.33, 18], [3.67, 22], [4, 27], [4.33, 32], [4.67, 39], [5, 48], [5.33, 56], [5.67, 67], [6, 80], [6.33, 94], [6.67, 111], [7, 132], [7.33, 154], [7.67, 179], [8, 207], [8.33, 236], [8.67, 300], [9, 400]];

export function ssnFromSfi(f) { f = Math.max(63.7, f); return Math.max(0, (-0.728 + Math.sqrt(0.728 * 0.728 - 4 * 0.00089 * (63.7 - f))) / (2 * 0.00089)); }

/** Day of year (UTC noon) from a 'YYYY-MM-DD' string; 172 if invalid (legacy default). */
export function doy(dateStr) {
  const d = new Date(dateStr + 'T12:00:00Z');
  return isNaN(d) ? 172 : Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5);
}
export function zen(lat, lon, utc, dec) {
  const ha = ((utc + lon / 15) - 12) * 15 * D2R;
  const c = Math.sin(lat * D2R) * Math.sin(dec * D2R) + Math.cos(lat * D2R) * Math.cos(dec * D2R) * Math.cos(ha);
  return Math.acos(Math.max(-1, Math.min(1, c))) / D2R;
}
export function gmLat(lat, lon) {
  const p = 80.7 * D2R;
  return Math.asin(Math.sin(lat * D2R) * Math.sin(p) + Math.cos(lat * D2R) * Math.cos(p) * Math.cos((lon + 72.7) * D2R)) / D2R;
}
export function foF2(lat, lon, utc, dec, ssn, K, A) {
  const chi = zen(lat, lon, utc - 1, dec), gm = Math.abs(gmLat(lat, lon));
  const season = gm < 60 ? 1 - 0.18 * (dec / 23.44) * Math.max(-1, Math.min(1, lat / 45)) : 1;
  const ea = 1 + 0.3 * Math.exp(-(((gm - 15) / 9) ** 2)) - 0.1 * Math.exp(-((gm / 6) ** 2));
  const day = (6.0 + 0.055 * ssn) * season * ea, night = (2.4 + 0.016 * ssn) * (1 + 0.15 * Math.exp(-(((gm - 15) / 10) ** 2)));
  const c = Math.max(0, (Math.cos(chi * D2R) + 0.08) / 1.08);
  let fo = night + Math.max(0, day - night) * Math.pow(c, 0.35);
  if (gm > 55) fo *= 0.85;
  const kx = Math.max(0, K - 3);
  fo *= 1 - kx * (gm > 45 ? 0.07 : gm > 30 ? 0.03 : 0.01);
  if (A > 20) fo *= 1 - Math.min(0.15, (A - 20) * 0.004);
  return Math.max(1, fo);
}
export const Phi = x => {
  const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989423 * Math.exp(-x * x / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
};
export function noise(f, env) {
  const mm = env === 'q' ? 53.6 - 28.6 * Math.log10(f) : env === 's' ? 72.5 - 27.7 * Math.log10(f) : 67.2 - 27.7 * Math.log10(f);
  return Math.max(mm, 52 - 23 * Math.log10(f)) - 204;
}
export function pathCalc(site, o, f, utc, sp, gainFn, ctx) {
  const sp0 = gc(site.lat, site.lon, o.ref[0], o.ref[1]);
  const p = o.lp ? { az: (sp0.az + 180) % 360, d: 40030 - sp0.d } : sp0, D = p.d;
  const PT = f => o.lp ? dest(site.lat, site.lon, p.az, f * D) : gcPt(site.lat, site.lon, o.ref[0], o.ref[1], f);
  const dec = -23.44 * Math.cos(2 * Math.PI * (ctx.doy + 10) / 365);
  const n0 = Math.max(1, Math.ceil(D / 4000)), hF = 320;
  let best = null;
  const oval = 67 - 2.5 * sp.K; let inOval = 0;
  for (let i = 0; i <= 20; i++) { const q = PT(i / 20); if (Math.abs(gmLat(q[0], q[1])) > oval) inOval++; }
  for (let n = n0; n <= n0 + 1; n++) {
    const dh = D / n, th = hopAngle(dh, hF); if (th < 0.3) continue;
    const sinI = 6371 * Math.cos(th * D2R) / (6371 + hF), secI = 1 / Math.sqrt(1 - sinI * sinI);
    const sinD = 6371 * Math.cos(th * D2R) / (6371 + 100), secD = Math.min(3.5, 1 / Math.sqrt(1 - sinD * sinD));
    let muf = 1e9, ab = 0;
    const cps = D <= 4000 ? [0.5] : [2000 / D, 1 - 2000 / D];
    for (const fr of cps) { const m = PT(fr); muf = Math.min(muf, foF2(m[0], m[1], utc, dec, sp.ssn, sp.K, sp.A) * secI * 0.95); }
    for (let i = 0; i < n; i++) {
      if (o.lp && i > 0 && i < n - 1) continue;
      for (const fr of [0.1, 0.9]) {
        const q = PT((i + fr) / n); const chi = zen(q[0], q[1], utc, dec); const cc = Math.cos(0.881 * chi * D2R);
        const I = (1 + 0.0037 * sp.ssn) * (cc > 0 ? Math.pow(cc, 1.3) : 0) + 0.05;
        ab += 0.5 * 0.4 * 677.2 * I * secD / (Math.pow(f + 1.4, 1.98) + 10.2);
      }
    }
    const laur = inOval ? (inOval / 21) * n * (1.5 + 3 * Math.max(0, sp.K - 1)) : 0;
    const phi = dh / 2 / 6371, slant = n * 2 * Math.sqrt((6371 + hF) ** 2 + 6371 ** 2 - 2 * 6371 * (6371 + hF) * Math.cos(phi));
    const L = 32.45 + 20 * Math.log10(f) + 20 * Math.log10(slant) + ab + (o.lp ? 3 : (n - 1) * 2) + laur + 7;
    const Gt = gainFn(p.az, th); const Sg = 10 * Math.log10(ctx.pwr) + Gt + 2 - L; const snr = Sg - noise(f, ctx.rxenv);
    const pm = Phi((muf - f) / (0.12 * muf)), ps = Phi((snr - ctx.reqSnr) / 8), rel = pm * ps;
    if (!best || rel > best.rel) best = { rel, muf, snr, th, n, Gt, laur };
  }
  return best || { rel: 0, muf: 0, snr: -99, th: 0, n: 0, Gt: 0, laur: 0 };
}

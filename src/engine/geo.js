// Great-circle helpers and Maidenhead locator (ported verbatim from the legacy file).
import { D2R } from './core.js';

export function gc(la1, lo1, la2, lo2) {
  const p1 = la1 * D2R, p2 = la2 * D2R, dl = (lo2 - lo1) * D2R;
  const d = Math.acos(Math.min(1, Math.sin(p1) * Math.sin(p2) + Math.cos(p1) * Math.cos(p2) * Math.cos(dl)));
  const az = (Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) / D2R + 360) % 360;
  return { d: d * 6371, ang: d, az };
}
export function gcPt(la1, lo1, la2, lo2, f) {
  const p1 = la1 * D2R, l1 = lo1 * D2R, p2 = la2 * D2R, l2 = lo2 * D2R;
  const d = gc(la1, lo1, la2, lo2).ang;
  if (d < 1e-9) return [la1, lo1];
  const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
  const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2);
  const y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2);
  const z = A * Math.sin(p1) + B * Math.sin(p2);
  return [Math.atan2(z, Math.hypot(x, y)) / D2R, Math.atan2(y, x) / D2R];
}
export function hopAngle(dh, h) {
  const p = dh / 2 / 6371;
  return Math.atan((Math.cos(p) - 6371 / (6371 + h)) / Math.sin(p)) / D2R;
}
export function grid6(lat, lon) {
  let L = lon + 180, A = lat + 90;
  let s = String.fromCharCode(65 + Math.floor(L / 20)) + String.fromCharCode(65 + Math.floor(A / 10));
  L %= 20; A %= 10;
  s += Math.floor(L / 2) + '' + Math.floor(A);
  L %= 2; A %= 1;
  return s + String.fromCharCode(97 + Math.floor(L * 12)) + String.fromCharCode(97 + Math.floor(A * 24));
}
export function dest(la, lo, brg, dk) {
  const d = dk / 6371, p1 = la * D2R, b = brg * D2R;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = lo * D2R + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [p2 / D2R, ((l2 / D2R + 540) % 360) - 180];
}

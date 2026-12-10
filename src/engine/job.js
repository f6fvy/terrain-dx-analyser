// Builds the analysis job sent to the worker (ported from the legacy "heat analysis" block).
// `antenna` = {hant, base} replaces the legacy global settings object.
import { refGain } from './core.js';

export function angSamples(b, n) {
  const a = [];
  for (let i = 0; i < n; i++) a.push(b[0] + (b[1] - b[0]) * (n === 1 ? 0.5 : i / (n - 1)));
  return a;
}
export function groupFor(TG, key, f, pol, h, land) {
  if (key === 'ALL') {
    const az = []; for (let a = 0; a < 360; a += 10) az.push({ az: a, w: 1 });
    const an = [3, 6, 9, 12, 15];
    return { az, angles: an, ref: an.map(x => refGain(x, f, pol, h, land)) };
  }
  const o = TG[key], az = [];
  for (let a = o.lo; a <= o.hi + 0.01; a += 5) az.push({ az: (a + 360) % 360, w: 1 });
  az.push({ az: o.az, w: 2 });
  const an = angSamples(o.band, 5);
  return { az, angles: an, ref: an.map(x => refGain(x, f, pol, h, land)) };
}
/** `tgt`: a target key, an array of keys (averaged), or 'ALL' (all azimuths).
 *  `land` = {er, sg} ground constants for land reflections and for the flat reference (default: average ground). */
export function makeJob(TG, antenna, tgt, pol, f, land) {
  const h = pol === 'H' ? antenna.hant : antenna.base;
  return { f, pol, hant: antenna.hant, base: antenna.base, land, groups: (Array.isArray(tgt) ? tgt : [tgt]).map(k => groupFor(TG, k, f, pol, h, land)) };
}

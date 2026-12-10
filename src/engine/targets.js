// Target regions (sector + take-off band) computed from the site position.
// Ported from the legacy "targets" block; `center` replaces the hardcoded CENTER.
import { gc, hopAngle } from './geo.js';

export const KEYS = ['EU', 'NA', 'JA', 'VK', 'EUL', 'NAL'];
export const SP4 = ['EU', 'NA', 'JA', 'VK'];
export const TGN = { EU: 'EU', NA: 'NA', JA: 'JA', VK: 'VK/ZL', EUL: 'EU LP', NAL: 'NA LP' };

export function buildTargets(center) {
  const TG = {
    EU: { c: '#1d4ed8', ref: [50.11, 8.68], cities: [[51.5, -0.13], [48.85, 2.35], [41.9, 12.5], [55.75, 37.6], [59.33, 18.07], [38.72, -9.14], [52.52, 13.4]] },
    NA: { c: '#0f766e', ref: [39.1, -94.6], cities: [[47.6, -122.33], [34.05, -118.24], [41.88, -87.63], [40.71, -74.0], [32.78, -96.8], [45.5, -73.57], [61.2, -149.9]] },
    JA: { c: '#a16207', ref: [35.68, 139.69], cities: [[43.06, 141.35], [38.27, 140.87], [34.69, 135.5], [33.59, 130.4]] },
    VK: { c: '#7c3aed', ref: [-33.87, 151.21], cities: [[-37.81, 144.96], [-31.95, 115.86], [-27.47, 153.03], [-36.85, 174.76], [-43.53, 172.64], [-12.46, 130.84]] },
    EUL: { c: '#0284c7', lp: 'EU' }, NAL: { c: '#65a30d', lp: 'NA' },
  };
  for (const k of SP4) {
    const o = TG[k];
    const r = gc(center[0], center[1], o.ref[0], o.ref[1]);
    o.az = r.az; o.dist = r.d;
    const bs = o.cities.concat([o.ref]).map(c => gc(center[0], center[1], c[0], c[1]).az);
    const rel = bs.map(b => ((b - o.az + 540) % 360) - 180);
    o.lo = o.az + Math.min(...rel); o.hi = o.az + Math.max(...rel);
    const n = Math.max(1, Math.ceil(o.dist / 4000));
    const a1 = hopAngle(o.dist / n, 300), a2 = hopAngle(o.dist / (n + 1), 300);
    o.band = [Math.max(1, a1 - 1), a2 + 1];
  }
  for (const k of ['EUL', 'NAL']) {
    const o = TG[k], b = TG[o.lp];
    o.ref = b.ref; o.cities = b.cities; o.az = (b.az + 180) % 360; o.lo = b.lo + 180; o.hi = b.hi + 180; o.dist = 40030 - b.dist;
    const n = Math.ceil(o.dist / 4000);
    const a1 = hopAngle(o.dist / n, 300), a2 = hopAngle(o.dist / (n + 1), 300);
    o.band = [Math.max(1, a1 - 1), a2 + 1];
  }
  return TG;
}

// Target regions (sector + take-off band) computed from a position (the selected point).
// Ported from the legacy "targets" block; EU/NA/JA/VK are unchanged, SA and AF were added and the
// long-path variants dropped. The origin is a parameter: callers rebuild the targets for each
// selected point, because bearings, sector widths, distances and take-off bands depend on it.
import { gc, hopAngle } from './geo.js';

export const KEYS = ['NA', 'SA', 'EU', 'AF', 'JA', 'VK'];
export const TGN = { NA: 'NA', SA: 'SA', EU: 'EU', AF: 'AF', JA: 'JA', VK: 'VK/ZL' };

// ref = representative point (path geometry); cities = extent of the sector.
const REGIONS = {
  NA: { c: '#0f766e', ref: [39.1, -94.6], cities: [[47.6, -122.33], [34.05, -118.24], [41.88, -87.63], [40.71, -74.0], [32.78, -96.8], [45.5, -73.57], [61.2, -149.9]] },
  SA: { c: '#db2777', ref: [-23.55, -46.63], cities: [[-34.6, -58.38], [-33.45, -70.67], [-12.05, -77.04], [4.71, -74.07], [10.48, -66.9], [-22.9, -43.2], [-15.8, -47.9]] },
  EU: { c: '#1d4ed8', ref: [50.11, 8.68], cities: [[51.5, -0.13], [48.85, 2.35], [41.9, 12.5], [55.75, 37.6], [59.33, 18.07], [38.72, -9.14], [52.52, 13.4]] },
  AF: { c: '#ea580c', ref: [-1.29, 36.82], cities: [[30.04, 31.24], [33.57, -7.59], [14.72, -17.47], [6.52, 3.38], [-26.2, 28.05], [-33.92, 18.42], [9.03, 38.74]] },
  JA: { c: '#a16207', ref: [35.68, 139.69], cities: [[43.06, 141.35], [38.27, 140.87], [34.69, 135.5], [33.59, 130.4]] },
  VK: { c: '#7c3aed', ref: [-33.87, 151.21], cities: [[-37.81, 144.96], [-31.95, 115.86], [-27.47, 153.03], [-36.85, 174.76], [-43.53, 172.64], [-12.46, 130.84]] },
};

/** `origin` = [lat, lon]. Returns a new object each time (az, dist, lo, hi, band per target). */
export function buildTargets(origin) {
  const TG = {};
  for (const k of KEYS) {
    const o = TG[k] = { ...REGIONS[k] };
    const r = gc(origin[0], origin[1], o.ref[0], o.ref[1]);
    o.az = r.az; o.dist = r.d;
    const bs = o.cities.concat([o.ref]).map(c => gc(origin[0], origin[1], c[0], c[1]).az);
    const rel = bs.map(b => ((b - o.az + 540) % 360) - 180);
    o.lo = o.az + Math.min(...rel); o.hi = o.az + Math.max(...rel);
    const n = Math.max(1, Math.ceil(o.dist / 4000));
    const a1 = hopAngle(o.dist / n, 300), a2 = hopAngle(o.dist / (n + 1), 300);
    o.band = [Math.max(1, a1 - 1), a2 + 1];
  }
  return TG;
}

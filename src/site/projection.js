// Grid <-> lat/lon conversion for a site. Returns {ll2g, g2ll}; cell centres are at +0.5.
// 'linear' is the legacy scheme (constant metres-per-degree); Mercator is added for dynamic sites.
export function makeProjection(site) {
  const p = site.projection, b = site.bbox, res = site.res;
  if (p.type === 'linear') {
    const dLat = res / p.mlat, dLon = res / p.mlon;
    return {
      ll2g: (la, lo) => [(lo - b.W) / dLon - 0.5, (b.N - la) / dLat - 0.5],
      g2ll: (x, y) => [b.N - (y + 0.5) * dLat, b.W + (x + 0.5) * dLon],
    };
  }
  throw new Error('Unknown projection: ' + p.type);
}

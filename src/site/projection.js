import { worldSize, lonToX, latToY, xToLon, yToLat } from '../engine/tiles.js';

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
  if (p.type === 'mercator') {
    // Grid pixel (0,0) is global Web Mercator pixel (X0,Y0) at zoom z; pixels are square in Mercator.
    const { z, X0, Y0 } = p, ws = worldSize(z), xc = X0 + site.gridW / 2;
    return {
      ll2g: (la, lo) => {
        let X = lonToX(lo, z); X -= Math.round((X - xc) / ws) * ws; // nearest copy of the world (antimeridian)
        return [X - X0 - 0.5, latToY(la, z) - Y0 - 0.5];
      },
      g2ll: (x, y) => [yToLat(Y0 + y + 0.5, z), ((xToLon(X0 + x + 0.5, z) + 540) % 360) - 180],
    };
  }
  throw new Error('Unknown projection: ' + p.type);
}

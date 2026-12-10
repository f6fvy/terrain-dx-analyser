// Builds a SITE object for any location from a tile plan (see engine/tiles.js planArea).
import { TILE } from '../engine/tiles.js';
import { makeProjection } from './projection.js';

export const TERRARIUM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

/** Online base maps drawn under the heat map (web Mercator slippy tiles). */
export const TILE_LAYERS = {
  osm: { label: 'OpenStreetMap', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', maxZoom: 19, attribution: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' },
  sat: { label: 'Satellite (Esri)', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', maxZoom: 19, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community', href: 'https://www.esri.com/en-us/legal/terms/full-master-agreement' },
};

const DEM_ATTRIBUTION = `<p>Elevation: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">AWS Terrain Tiles</a> (Terrarium encoding), a composite of the sources below.
Attribution as required by <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Tilezen/Joerd</a>:</p>
<ul style="margin:4px 0 4px 18px;padding:0">
<li>ArcticDEM terrain data DEM(s) were created from DigitalGlobe, Inc., imagery and funded under National Science Foundation awards 1043681, 1559691, and 1542736;</li>
<li>Australia terrain data © Commonwealth of Australia (Geoscience Australia) 2017;</li>
<li>Austria terrain data © offene Daten Österreichs – Digitales Geländemodell (DGM) Österreich;</li>
<li>Canada terrain data contains information licensed under the Open Government Licence – Canada;</li>
<li>Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers;</li>
<li>Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration;</li>
<li>Mexico terrain data source: INEGI, Continental relief, 2016;</li>
<li>New Zealand terrain data Copyright 2011 Crown copyright (c) Land Information New Zealand and the New Zealand Government (All rights reserved);</li>
<li>Norway terrain data © Kartverket;</li>
<li>United Kingdom terrain data © Environment Agency copyright and/or database right 2015. All rights reserved;</li>
<li>United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey.</li></ul>
<p>Base maps: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors; satellite imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community. Space weather: NOAA SWPC.</p>`;

const fmt = (v, d = 1) => v.toFixed(d);

export function buildDynamicSite(plan) {
  const { z, W, H, X0, Y0, scored, n, buf, groundM, tileKm, lat, lon } = plan;
  const site = {
    id: `dyn:${lat.toFixed(4)},${lon.toFixed(4)}`,
    dynamic: true,
    plan,
    center: [lat, lon],
    res: groundM, // ground metres per pixel at the selected latitude (local scale)
    gridW: W, gridH: H,
    projection: { type: 'mercator', z, X0, Y0 },
    scored,
    dem: { type: 'terrarium', url: TERRARIUM_URL },
    tileLayers: TILE_LAYERS,
    basemaps: {}, hires: {}, poi: [],
    attribution: { href: 'https://registry.opendata.aws/terrain-tiles/', text: 'Elevation: AWS Terrain Tiles · Map: OpenStreetMap / Esri' },
  };
  const proj = makeProjection(site);
  const nw = proj.g2ll(scored.x0 - 0.5, scored.y0 - 0.5), se = proj.g2ll(scored.x1 - 0.5, scored.y1 - 0.5);
  site.fitBox = [nw, se];
  site.bbox = { N: nw[0], S: se[0], W: nw[1], E: se[1] };
  site.strings = {
    demEmb: `DEM: AWS Terrain Tiles · zoom ${z} · ${fmt(groundM)} m/px`,
    attr: DEM_ATTRIBUTION,
    aboutTerrain: `<p><b>Terrain</b>: elevation from AWS Terrain Tiles (Terrarium PNG), used at native resolution in Web Mercator (zoom ${z}, ${fmt(groundM)} m per pixel at this latitude; the scale at the selected latitude is applied everywhere, it varies by about 1-2% over 100 km). The analysed area is ${n} × ${n} tiles (${fmt(n * tileKm)} km) centred on the selected point, surrounded by ${buf} extra tiles per side (${fmt(buf * tileKm)} km) that are used for the horizon only and never scored. Sea is elevation ≤ 0; land below sea level is therefore treated as sea. Beyond the buffer, rays see open sea. For every cell, profiles out to 25 km are cast per azimuth and horizon angles are computed with 4/3-earth curvature. The underlying DEMs are about 30 m (SRTM-class) in most places, so terrain features smaller than that are not seen.</p>`,
  };
  return site;
}

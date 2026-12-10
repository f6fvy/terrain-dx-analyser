// Location card: lat/lon, analysed area, world-map picker, tile download pipeline.
import { areaKmForTiles, planArea, BYTES_PER_PX } from '../engine/tiles.js';
import { buildDynamicSite, TERRARIUM_URL } from '../site/dynamic.js';
import { loadTerrain, cacheClear, cacheCount } from '../site/tilestore.js';
import { DEFAULT_SITE } from '../site/index.js';
import { $ } from './dom.js';
import { ld, ldError, activateSite, loadStaticSite } from './activate.js';
import { openPicker, closePicker, setMarker, setFootprint, pickerActive } from './worldmap.js';

const TILE_SIZES = [3, 5, 7, 9, 11, 13, 15]; // tiles across, at the ideal zoom
const AVG_TILE_BYTES = 100e3;
let aborter = null;

export function readLatLon() {
  const lat = parseFloat($('lat').value.replace(',', '.')), lon = parseFloat($('lon').value.replace(',', '.'));
  if (!(lat >= -85 && lat <= 85) || !(lon >= -180 && lon <= 180)) return null;
  return { lat, lon };
}
const fmtMB = (b) => (b / 1e6).toFixed(b < 1e7 ? 1 : 0);

/** Area options for the current latitude: one entry per distinct (zoom, tiles) outcome. */
function areaOptions(lat) {
  const seen = new Set(), out = [];
  for (const N of TILE_SIZES) {
    const p = planArea({ lat, lon: 0, areaKm: areaKmForTiles(lat, N) }), key = p.z + ':' + p.n;
    if (seen.has(key)) continue; seen.add(key);
    out.push({ N, label: `${p.n}×${p.n} tiles · ${(p.n * p.tileKm).toFixed(0)} km · ${p.groundM.toFixed(0)} m/px${p.coarsened ? ' (coarser)' : ''}` });
  }
  return out;
}
function refreshAreaSelect() {
  const ll = readLatLon(), sel = $('areaSel'), prev = +sel.value || 3; if (!ll) return;
  const opts = areaOptions(ll.lat); sel.innerHTML = opts.map(o => `<option value="${o.N}">${o.label}</option>`).join('');
  sel.value = opts.some(o => o.N === prev) ? prev : opts[0].N;
}
export function currentPlan() {
  const ll = readLatLon(); if (!ll) return null;
  return planArea({ lat: ll.lat, lon: ll.lon, areaKm: areaKmForTiles(ll.lat, +$('areaSel').value || 3) });
}
function updateInfo() {
  const p = currentPlan(), el = $('locInfo'); if (!p) { el.textContent = 'Enter a latitude (−85…85) and a longitude (−180…180).'; $('goBtn').disabled = true; return; }
  $('goBtn').disabled = false;
  el.innerHTML = `Zoom ${p.z} · ${p.groundM.toFixed(1)} m/px · analysed ${p.n}×${p.n} tiles = ${(p.n * p.tileKm).toFixed(1)} km, plus ${p.buf} buffer tiles per side (${(p.buf * p.tileKm).toFixed(0)} km, horizon only)<br>` +
    `${p.tiles} tiles ≈ ${fmtMB(p.tiles * AVG_TILE_BYTES)} MB to download once (cached afterwards) · grid ${p.W}×${p.H} = ${(p.px / 1e6).toFixed(1)} Mpx ≈ ${fmtMB(p.px * BYTES_PER_PX)} MB in memory`;
  $('locWarn').textContent = p.coarsened ? `The requested size would exceed the ~100 MB grid cap at ${p.groundM.toFixed(0)} m/px ideal resolution: pixels are coarsened (zoom ${p.z} instead of ${p.zIdeal}).` : '';
  setFootprint(() => {
    const q = currentPlan(); if (!q) return null; const s = q.scored;
    return { z: q.z, x0: q.X0 + s.x0, y0: q.Y0 + s.y0, x1: q.X0 + s.x1, y1: q.Y0 + s.y1, bx0: q.X0, by0: q.Y0, bx1: q.X0 + q.W, by1: q.Y0 + q.H };
  });
}

function setHash(lat, lon, N) { try { history.replaceState(null, '', `#${lat.toFixed(4)},${lon.toFixed(4)},${N}`); } catch (e) { /* ignore */ } }

/** Downloads the tiles, builds the site and makes it active. */
export async function analyse(lat, lon, N = 3) {
  if (aborter) aborter.abort(); aborter = new AbortController(); const signal = aborter.signal;
  $('lat').value = lat.toFixed(5); $('lon').value = lon.toFixed(5); refreshAreaSelect(); $('areaSel').value = N; updateInfo();
  const plan = planArea({ lat, lon, areaKm: areaKmForTiles(lat, N) });
  if (!plan.fits) { ldError('This area cannot fit in memory even at the coarsest zoom allowed.'); return; }
  closePicker(); $('pickBtn').textContent = 'Pick on world map';
  ld(`Downloading elevation tiles… 0/${plan.tiles}`, 0);
  try {
    const t0 = performance.now();
    const { grid, missing, stats } = await loadTerrain(plan, TERRARIUM_URL, {
      signal, onProgress: (d, n, st) => ld(`Downloading elevation tiles… ${d}/${n}` + (st.cached ? ` (${st.cached} from cache)` : ''), d / n),
    });
    const lost = missing.filter(([i, j]) => i >= plan.buf && i < plan.buf + plan.n && j >= plan.buf && j < plan.buf + plan.n);
    if (lost.length) throw new Error(`${lost.length} tile(s) of the analysed area could not be downloaded. Check the connection and retry.`);
    ld('Building terrain grid…');
    await new Promise(r => setTimeout(r, 30)); // let the overlay paint
    const site = buildDynamicSite(plan);
    site.loadInfo = { ms: performance.now() - t0, stats, missingBuffer: missing.length - lost.length };
    await activateSite(site, grid);
    if (site.loadInfo.missingBuffer) $('locWarn').textContent = `${site.loadInfo.missingBuffer} buffer tile(s) were unavailable and are treated as sea.`;
    $('locSrc').textContent = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
    setHash(lat, lon, N);
  } catch (e) {
    if (e.name === 'AbortError') return;
    console.error(e); ldError('Could not load this location: ' + e.message);
  }
}

/** Step 3: stores the tiles of the planned area in the IndexedDB cache so it can be analysed without a connection. */
async function downloadForOffline() {
  const p = currentPlan(); if (!p) return;
  if (aborter) aborter.abort(); aborter = new AbortController();
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { /* optional */ }
  ld(`Downloading tiles for offline use… 0/${p.tiles}`, 0);
  try {
    const { missing, stats } = await loadTerrain(p, TERRARIUM_URL, { signal: aborter.signal, prefetchOnly: true, onProgress: (d, n) => ld(`Downloading tiles for offline use… ${d}/${n}`, d / n) });
    const n = await cacheCount(); $('cacheInfo').textContent = `${n} tiles cached`;
    ldError(missing.length ? `${missing.length} tile(s) could not be downloaded; retry later.` : `Done: ${stats.total} tiles stored (${stats.fetched} downloaded, ${stats.cached} already cached). This area can now be analysed without a connection (use the Hillshade base map, OpenStreetMap tiles are not stored).`);
  } catch (e) { if (e.name !== 'AbortError') ldError('Download failed: ' + e.message); }
}

export function initLocation() {
  if (!$('lat').value) { $('lat').value = '48.35123'; $('lon').value = '-3.96400'; } // first target site: Monts d'Arrée, Brittany
  refreshAreaSelect(); updateInfo();
  for (const id of ['lat', 'lon']) $(id).addEventListener('input', () => { refreshAreaSelect(); updateInfo(); const ll = readLatLon(); if (ll && pickerActive()) setMarker(ll.lat, ll.lon); });
  $('areaSel').addEventListener('change', updateInfo);
  $('goBtn').onclick = () => { const ll = readLatLon(); if (ll) analyse(ll.lat, ll.lon, +$('areaSel').value || 3); };
  $('pickBtn').onclick = () => {
    if (pickerActive()) { closePicker(); $('pickBtn').textContent = 'Pick on world map'; return; }
    const ll = readLatLon(); $('pickBtn').textContent = 'Close world map';
    openPicker(ll ? ll.lat : null, ll ? ll.lon : null, (lat, lon) => { $('lat').value = lat.toFixed(5); $('lon').value = lon.toFixed(5); refreshAreaSelect(); updateInfo(); });
  };
  $('offlineBtn').onclick = downloadForOffline;
  $('sampleBtn').onclick = () => { closePicker(); $('pickBtn').textContent = 'Pick on world map'; if (aborter) aborter.abort(); loadStaticSite(DEFAULT_SITE); $('locSrc').textContent = 'Chichijima sample'; try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ } };
  $('cacheClear').onclick = async () => { await cacheClear(); $('cacheInfo').textContent = '0 tiles cached'; };
  cacheCount().then(n => { $('cacheInfo').textContent = `${n} tiles cached`; });
}

/** Parses '#lat,lon,N' from the URL. */
export function hashLocation() {
  const m = /^#(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(\d+))?$/.exec(location.hash || '');
  if (!m) return null; const lat = +m[1], lon = +m[2]; if (!(Math.abs(lat) <= 85 && Math.abs(lon) <= 180)) return null;
  return { lat, lon, N: TILE_SIZES.includes(+m[3]) ? +m[3] : 3 };
}

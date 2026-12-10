// Switching the active site: grid, worker, canvases, selectors, first analysis.
import { buildTargets } from '../engine/targets.js';
import { makeGrid } from '../engine/grid.js';
import { state } from '../state.js';
import { makeProjection } from '../site/projection.js';
import { loadDem } from '../site/loader.js';
import { setSiteStrings, t, aboutHtml } from '../text/index.js';
import { $ } from './dom.js';
import { buildBase, loadBasemaps, fit, draw, placePoi } from './map.js';
import { runHeat, drawLegend, startWorker, stopWorker, setupStrideSelect, updateEstimate } from './heat.js';
import { renderPoiSel, setupBackgroundSelect, updateMapAttribution } from './controls.js';
import { showPoint } from './point.js';
import { cacheCount } from '../site/tilestore.js';

export function ld(text, pct = null) {
  $('loading').style.display = 'flex'; $('ldText').textContent = text; $('ldBtns').innerHTML = '';
  $('ldBar').parentElement.style.display = pct == null ? 'none' : 'block'; if (pct != null) $('ldBar').style.width = Math.round(pct * 100) + '%';
}
export function ldError(text, onClose) {
  ld(text); const b = document.createElement('button'); b.textContent = 'Close'; b.onclick = () => { $('loading').style.display = 'none'; if (onClose) onClose(); }; $('ldBtns').appendChild(b);
}
export const ldHide = () => { $('loading').style.display = 'none'; };

export function updateStatus() {
  const { G, site, scored: sc } = state; let n = 0;
  for (let y = sc.y0; y < sc.y1; y++) for (let x = sc.x0; x < sc.x1; x++) if (!G.sea[y * G.W + x]) n++;
  $('demStatus').textContent = t('demEmb') + ` · ${G.W}×${G.H} · ${(n * site.res * site.res / 1e6).toFixed(1)} km²`;
}

export function applyText() {
  document.title = t('title');
  document.querySelectorAll('[data-i]').forEach(e => { const v = t(e.dataset.i); if (e.hasAttribute('data-html')) e.innerHTML = v; else e.textContent = v; });
  document.querySelectorAll('[data-ph]').forEach(e => { e.placeholder = t(e.dataset.ph); });
  $('about').innerHTML = aboutHtml(); updateMapAttribution();
  renderPoiSel(); if (state.G) { updateStatus(); drawLegend(); showPoint(); draw(); }
}

/** Makes `site` + `grid` ({W,H,elev,sea}) the active analysis. */
export async function activateSite(site, grid) {
  const G = site.dynamic ? { W: grid.W, H: grid.H, elev: grid.elev, sea: grid.sea, mx: site.res, my: site.res } : makeGrid(grid, site.res);
  const proj = makeProjection(site);
  const dsea = await startWorker(G); // dynamic: distance to sea is computed in the worker
  if (dsea) G.dsea = dsea;
  state.site = site; state.proj = proj; state.TG = buildTargets(site.center);
  state.scored = site.scored || { x0: 0, y0: 0, x1: G.W, y1: G.H };
  state.G = G; state.cellsByStride = {}; state.heatVals = null; state.sel = null; state.wheelData = {};
  setSiteStrings(site.strings);
  loadBasemaps(); setupBackgroundSelect(); placePoi(); buildBase(); fit();
  ldHide(); applyText();
  if (site.dynamic) { const [gx, gy] = proj.ll2g(site.center[0], site.center[1]); state.sel = { x: Math.round(gx), y: Math.round(gy), poi: null }; }
  else { const p = site.poi[0]; state.sel = { x: p.gx, y: p.gy, poi: p }; }
  setupStrideSelect(); updateEstimate(); renderPoiSel(); runHeat(); showPoint();
  cacheCount().then(n => { const el = $('cacheInfo'); if (el) el.textContent = `${n} tiles cached`; });
}

let staticGrid = null;
/** Loads the embedded (static) sample site. */
export async function loadStaticSite(site) {
  ld(t('ldEmb'));
  try { staticGrid = staticGrid || await loadDem(site); } catch (e) { ldError(e.code === 'noDS' ? t('noDS') : t('ldFail')); console.error(e); return; }
  await activateSite(site, staticGrid);
}
export { stopWorker };

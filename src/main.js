// Application bootstrap: wires the site config, i18n, UI modules and the engine together.
import { buildTargets } from './engine/targets.js';
import { makeGrid } from './engine/grid.js';
import { state, loadSettings } from './state.js';
import { DEFAULT_SITE } from './site/index.js';
import { makeProjection } from './site/projection.js';
import { loadDem } from './site/loader.js';
import { initLang, getLang, setLang, setSiteStrings, t, aboutHtml } from './i18n/index.js';
import { $ } from './ui/dom.js';
import { initMap, buildBase, loadBasemaps, fit, draw, placePoi, setSelectHandler } from './ui/map.js';
import { runHeat, drawLegend } from './ui/heat.js';
import { initControls, applySettingsToControls, renderPoiSel } from './ui/controls.js';
import { initSpaceWeather, fetchSW } from './ui/spaceweather.js';
import { showPoint, siteObj } from './ui/point.js';
import { initWheels, drawWheels } from './ui/wheels.js';

function ld(text) { $('loading').style.display = 'flex'; $('ldText').textContent = text; }

function updateStatus() {
  const { G, site } = state; let n = 0; for (let i = 0; i < G.sea.length; i++) if (!G.sea[i]) n++;
  $('demStatus').textContent = t('demEmb') + ` · ${G.W}×${G.H} · ${(n * site.res * site.res / 1e6).toFixed(1)} km²`;
}

function applyLang() {
  const LG = getLang(); document.documentElement.lang = LG; document.title = t('title');
  document.querySelectorAll('[data-i]').forEach(e => { e.textContent = t(e.dataset.i); });
  document.querySelectorAll('[data-ph]').forEach(e => { e.placeholder = t(e.dataset.ph); });
  $('about').innerHTML = aboutHtml(); $('lgJA').classList.toggle('on', LG === 'ja'); $('lgEN').classList.toggle('on', LG === 'en');
  const a = state.site.attribution; $('attr').innerHTML = `<a href="${a.href}" target="_blank" rel="noopener" style="color:inherit">${a.text[LG]}</a>`;
  renderPoiSel(); if (state.G) { updateStatus(); drawLegend(); showPoint(); draw(); }
}

async function loadSite(site) {
  state.site = site; state.proj = makeProjection(site); state.TG = buildTargets(site.center);
  setSiteStrings(site.strings, { tz: site.tz.label });
  loadBasemaps(); applyLang(); ld(t('ldEmb'));
  let dem;
  try { dem = await loadDem(site); } catch (e) { ld(e.code === 'noDS' ? t('noDS') : t('ldFail')); console.error(e); return; }
  state.G = makeGrid(dem, site.res); state.cellsByStride = {}; placePoi();
  buildBase(); fit(); $('loading').style.display = 'none'; updateStatus();
  if (!state.sel) { const p = site.poi[0]; state.sel = { x: p.gx, y: p.gy, poi: p }; }
  renderPoiSel(); runHeat(); showPoint();
}

loadSettings(); initLang();
state.site = DEFAULT_SITE; setSiteStrings(DEFAULT_SITE.strings, { tz: DEFAULT_SITE.tz.label });
applySettingsToControls();
initMap(); initControls(); initSpaceWeather(); initWheels();
setSelectHandler(showPoint);
$('lgJA').onclick = () => { setLang('ja'); applyLang(); };
$('lgEN').onclick = () => { setLang('en'); applyLang(); };
let rsz = null; window.addEventListener('resize', () => { clearTimeout(rsz); rsz = setTimeout(showPoint, 200); });
setInterval(() => { if (state.G && state.sel) drawWheels(siteObj()); }, 5 * 60 * 1000);
loadSite(DEFAULT_SITE); fetchSW();

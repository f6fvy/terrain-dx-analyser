// Control bar, POI selector, user-saved points.
import { BANDS } from '../engine/constants.js';
import { state, saveS, saveMY } from '../state.js';
import { $, esc } from './dom.js';
import { t, getLang } from '../i18n/index.js';
import { draw, allPts } from './map.js';
import { runHeat, paintHeat } from './heat.js';
import { showPoint } from './point.js';

let rt = null;

export function renderPoiSel() {
  const { sel, MY, site } = state, LG = getLang(), POI = site.poi;
  const nm = p => LG === 'ja' ? `${p[0]}（${p[1]}）` : `${p[1]} · ${p[0]}`;
  const grp = [['pk', 'grpPk'], ['vw', 'grpVw'], ['cs', 'grpCs'], ['cp', 'grpCp']];
  let h = `<option value="">${t('goto')}</option>`;
  if (MY.length) h += `<optgroup label="${t('grpMy')}">` + MY.map((m, i) => `<option value="m${i}">★ ${esc(m.n || '—')} (${m.lat.toFixed(4)}, ${m.lon.toFixed(4)})</option>`).join('') + '</optgroup>';
  for (const [k, l] of grp) { if (POI.some(p => p[2] === k)) h += `<optgroup label="${t(l)}">` + POI.map((p, i) => p[2] === k ? `<option value="p${i}">${esc(nm(p))}${k === 'pk' ? ' ' + p[5] + ' m' : ''}</option>` : '').join('') + '</optgroup>'; }
  $('poiSel').innerHTML = h; $('myDel').hidden = !(sel && sel.poi && sel.poi.my);
}

function onCtl(heatToo) {
  const S = state.S;
  S.band = +$('band').value; S.pol = $('pol').value; S.tgt = $('tgt').value; S.hant = Math.max(1, +$('hant').value || 10); S.base = Math.max(0, +$('base').value || 0);
  S.pwr = Math.max(1, +$('pwr').value || 50); S.mode = $('mode').value; S.stride = +$('stride').value; S.opac = +$('opac').value; S.auto = $('auto').checked; saveS();
  if (heatToo) { clearTimeout(rt); rt = setTimeout(runHeat, 250); } showPoint();
}

/** Fills the controls from the saved settings. */
export function applySettingsToControls() {
  const S = state.S;
  $('band').innerHTML = BANDS.map((b, i) => `<option value="${i}">${b[0]} (${b[1]} MHz)</option>`).join('');
  for (const k of ['band', 'pol', 'tgt', 'hant', 'base', 'pwr', 'mode', 'stride', 'opac']) $(k).value = S[k];
  $('bgl').value = S.bg; $('auto').checked = S.auto;
  const today = new Date(); $('date').value = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
}

export function initControls() {
  for (const k of ['band', 'pol', 'tgt', 'hant', 'base', 'stride']) $(k).addEventListener('change', () => onCtl(true));
  for (const k of ['pwr', 'mode', 'date', 'rxenv', 'flat', 'local']) $(k).addEventListener('change', () => onCtl(false));
  $('bgl').addEventListener('change', () => { state.S.bg = $('bgl').value; state.S.bgSet = true; saveS(); draw(); });
  $('opac').addEventListener('input', () => { state.S.opac = +$('opac').value; saveS(); draw(); });
  $('auto').addEventListener('change', () => { state.S.auto = $('auto').checked; saveS(); paintHeat(); });
  $('poiSel').addEventListener('change', e => {
    const v = e.target.value; if (!v || !state.G) return;
    const p = v[0] === 'm' ? allPts().find(q => q.my === state.MY[+v.slice(1)]) : state.site.poi[+v.slice(1)];
    state.sel = { x: p.gx, y: p.gy, poi: p }; state.view.cx = p.gx; state.view.cy = p.gy; if (state.view.s < 2.2) state.view.s = 2.2; showPoint(); draw(); e.target.value = '';
    if (window.innerWidth < 960) $('mapbox').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('mySave').onclick = () => {
    if (!state.G || !state.sel) return; const [lat, lon] = state.proj.g2ll(state.sel.x, state.sel.y);
    const m = { n: $('myName').value.trim() || ('P' + (state.MY.length + 1)), lat: +lat.toFixed(5), lon: +lon.toFixed(5) }; state.MY.push(m); saveMY(); $('myName').value = '';
    const p = allPts().find(q => q.my === m); state.sel = { x: p.gx, y: p.gy, poi: p }; renderPoiSel(); showPoint(); draw();
  };
  $('myDel').onclick = () => {
    const sel = state.sel; if (!sel || !sel.poi || !sel.poi.my) return;
    state.MY = state.MY.filter(m => m !== sel.poi.my); saveMY(); sel.poi = null; renderPoiSel(); showPoint(); draw();
  };
}

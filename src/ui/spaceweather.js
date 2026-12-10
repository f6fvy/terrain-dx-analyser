// Space-weather inputs (SFI, K, A) with NOAA SWPC fetch and localStorage cache.
import { KP2AP, ssnFromSfi } from '../engine/propagation.js';
import { state } from '../state.js';
import { $ } from './dom.js';
import { t } from '../i18n/index.js';
import { showPoint } from './point.js';

export function sw() {
  const f = ($('use90').checked && state.sf90) ? state.sf90 : +$('sfi').value || 100;
  return { sfi: f, ssn: ssnFromSfi(f), K: +$('kidx').value || 0, A: +$('aidx').value || 0 };
}
function updSSN() { $('ssn').textContent = Math.round(sw().ssn); $('sf90').textContent = state.sf90 ? `90d: ${Math.round(state.sf90)}` : ''; }
function saveSW(src) { try { localStorage.setItem('cdx-sw', JSON.stringify({ sfi: $('sfi').value, k: $('kidx').value, a: $('aidx').value, f90: state.sf90, src, at: Date.now() })); } catch (e) { /* ignore */ } }

export async function fetchSW() {
  $('swStat').textContent = '…';
  try {
    const fj = await (await fetch('https://services.swpc.noaa.gov/json/f107_cm_flux.json')).json();
    const arr = fj.filter(r => r.flux != null && (r.frequency == null || +r.frequency === 2800)).sort((a, b) => String(a.time_tag).localeCompare(String(b.time_tag))); const last = arr[arr.length - 1];
    $('sfi').value = Math.round(+last.flux); if (last.ninety_day_mean) state.sf90 = +last.ninety_day_mean;
    let kp = null, aa = [];
    try {
      const kj = await (await fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json')).json();
      const rows = Array.isArray(kj[0]) ? kj.slice(1).map(r => ({ kp: +r[1], a: +r[2] })) : kj.map(r => ({ kp: +(r.Kp ?? r.kp), a: +(r.a_running ?? NaN) }));
      kp = rows[rows.length - 1].kp; aa = rows.slice(-8).map(r => isNaN(r.a) ? (KP2AP.reduce((b, c) => Math.abs(c[0] - r.kp) < Math.abs(b[0] - r.kp) ? c : b)[1]) : r.a);
    } catch (e) {
      const kj = await (await fetch('https://services.swpc.noaa.gov/json/planetary_k_index_1m.json')).json(); const l = kj[kj.length - 1]; kp = +(l.estimated_kp ?? l.kp_index);
    }
    if (kp != null) $('kidx').value = kp.toFixed(2);
    const A = aa.length ? aa.reduce((a, b) => a + b, 0) / aa.length : KP2AP.reduce((b, c) => Math.abs(c[0] - kp) < Math.abs(b[0] - kp) ? c : b)[1]; $('aidx').value = Math.round(A);
    $('swStat').textContent = `${t('swOk')} · ${String(last.time_tag).slice(0, 16).replace('T', ' ')} UTC`; saveSW('noaa');
  } catch (e) {
    let c = null; try { c = JSON.parse(localStorage.getItem('cdx-sw') || 'null'); } catch (_) { /* ignore */ }
    $('swStat').textContent = c ? `${t('swOff')} (${t('swCache')} ${new Date(c.at).toLocaleString()})` : t('swOff');
  }
  updSSN(); showPoint();
}

export function initSpaceWeather() {
  for (const k of ['sfi', 'kidx', 'aidx', 'use90']) $(k).addEventListener('input', () => { updSSN(); saveSW('manual'); showPoint(); });
  $('swFetch').onclick = fetchSW;
  try { const c = JSON.parse(localStorage.getItem('cdx-sw') || 'null'); if (c) { $('sfi').value = c.sfi; $('kidx').value = c.k; $('aidx').value = c.a; state.sf90 = c.f90; } } catch (e) { /* ignore */ }
  updSSN();
}

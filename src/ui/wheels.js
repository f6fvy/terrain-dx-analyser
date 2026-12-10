// Propagation wheels (band x hour) per target, with tooltip.
import { D2R } from '../engine/core.js';
import { BANDS, REQ } from '../engine/constants.js';
import { KEYS, TGN } from '../engine/targets.js';
import { pathCalc, doy } from '../engine/propagation.js';
import { state } from '../state.js';
import { $, localHour } from './dom.js';
import { t } from '../i18n/index.js';
import { ramp } from './heat.js';
import { gainAt, cvSetup } from './point.js';
import { sw } from './spaceweather.js';

export function drawWheels(st) {
  const { S, TG, site } = state; const sp = sw(), flat = $('flat').checked, loc = $('local').checked, off = site.tz.offset;
  if (!$('wheels').children.length) $('wheels').innerHTML = KEYS.map(k => `<div class="wh"><div class="nm" style="color:${TG[k].c}">${TGN[k]}</div><div class="cv"><canvas id="wh${k}" data-k="${k}"></canvas></div><div class="now" id="now${k}"></div></div>`).join('');
  const now = new Date(), nowU = now.getUTCHours() + now.getUTCMinutes() / 60;
  $('whInfo').textContent = `${S.pwr} W ${S.mode} · SFI ${Math.round(sp.sfi)} K ${sp.K} A ${sp.A}`;
  const ctx = { doy: doy($('date').value), pwr: S.pwr, reqSnr: REQ[S.mode], rxenv: $('rxenv').value };
  for (const k of KEYS) {
    const o = TG[k], data = []; const gcache = {};
    const gf = f => (az, th) => { const key = f + '|' + th.toFixed(2); if (gcache[key] == null) gcache[key] = gainAt(st, S.pol, f, az, th, flat); return gcache[key]; };
    for (let b = 0; b < BANDS.length; b++) { const row = []; for (let h = 0; h < 24; h++) row.push(pathCalc(st, o, BANDS[b][1], h + 0.5, sp, gf(BANDS[b][1]), ctx)); data.push(row); }
    state.wheelData[k] = data;
    const [x, W, H] = cvSetup('wh' + k); const cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 16, r0 = R * 0.22, rw = (R - r0) / BANDS.length;
    x.fillStyle = '#e7eae6'; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.arc(cx, cy, r0, 0, 7, true); x.fill('evenodd');
    for (let b = 0; b < BANDS.length; b++) for (let h = 0; h < 24; h++) {
      const v = data[b][h].rel, c = ramp(v); const a0 = (h * 15 - 90) * D2R, a1 = ((h + 1) * 15 - 90) * D2R;
      x.beginPath(); x.arc(cx, cy, r0 + (b + 1) * rw, a0, a1); x.arc(cx, cy, r0 + b * rw, a1, a0, true); x.closePath();
      if (v > 0.02) { x.fillStyle = `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${Math.max(.3, c[3])})`; x.fill(); }
      x.strokeStyle = '#ffffff'; x.lineWidth = .5; x.stroke();
    }
    const b = S.band; x.strokeStyle = '#14202b'; x.lineWidth = 1.4; x.beginPath(); x.arc(cx, cy, r0 + (b + 1) * rw, 0, 7); x.stroke(); x.beginPath(); x.arc(cx, cy, r0 + b * rw, 0, 7); x.stroke();
    const an = (nowU * 15 - 90) * D2R; x.strokeStyle = '#0f2a3d'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(cx + Math.cos(an) * r0, cy + Math.sin(an) * r0); x.lineTo(cx + Math.cos(an) * (R + 4), cy + Math.sin(an) * (R + 4)); x.stroke();
    x.fillStyle = '#5b6873'; x.font = '10px sans-serif'; x.textAlign = 'center';
    for (let h = 0; h < 24; h += 3) { const a = (h * 15 - 90) * D2R; const lab = loc ? localHour(h, off) : String(h).padStart(2, '0'); x.fillText(lab, cx + Math.cos(a) * (R + 9), cy + Math.sin(a) * (R + 9) + 3); }
    x.font = '9px sans-serif'; x.fillText(loc ? site.tz.label : 'UTC', cx, cy + 3); x.textAlign = 'left';
    const hn = Math.floor(nowU), open = data.map((r, i) => [BANDS[i][0], r[hn].rel]).filter(v => v[1] >= 0.5).sort((a, b) => b[1] - a[1]).slice(0, 4);
    $('now' + k).textContent = t('nowOpen') + (open.length ? open.map(v => `${v[0]} ${Math.round(v[1] * 100)}%`).join(' · ') : t('none'));
  }
}

export function initWheels() {
  const tip = $('tip');
  function whTip(e) {
    const c = e.target.closest('canvas'); if (!c) { tip.style.display = 'none'; return; } const k = c.dataset.k, r = c.getBoundingClientRect();
    const W = r.width, H = r.height, cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 16, r0 = R * 0.22, rw = (R - r0) / BANDS.length; const dx = e.clientX - r.left - cx, dy = e.clientY - r.top - cy, d = Math.hypot(dx, dy);
    if (d < r0 || d > R || !state.wheelData[k]) { tip.style.display = 'none'; return; }
    const b = Math.floor((d - r0) / rw), h = Math.floor(((Math.atan2(dy, dx) / D2R + 90 + 360) % 360) / 15); const v = state.wheelData[k][b][h];
    const tz = state.site.tz;
    tip.textContent = `${TGN[k]} · ${BANDS[b][0]} · ${String(h).padStart(2, '0')}:00 UTC / ${localHour(h, tz.offset, true)} ${tz.label}\n${t('tipRel')} ${Math.round(v.rel * 100)}%  ${t('tipSnr')} ${v.snr.toFixed(0)} dB-Hz (req ${REQ[state.S.mode]})\n${t('tipMuf')} ${v.muf.toFixed(1)} MHz  ${t('tipHop')} ${v.n}F  ${t('tipAng')} ${v.th.toFixed(1)}°\n${t('tipG')} ${v.Gt.toFixed(1)} dBi${v.laur > 0.1 ? `  ${t('tipK')} −${v.laur.toFixed(1)} dB` : ''}`;
    tip.style.display = 'block'; tip.style.left = Math.max(4, Math.min(window.innerWidth - 250, e.clientX + 12)) + 'px'; tip.style.top = (e.clientY + 12) + 'px';
  }
  $('wheels').addEventListener('mousemove', whTip); $('wheels').addEventListener('click', whTip);
  document.addEventListener('scroll', () => tip.style.display = 'none', { passive: true });
  $('wheels').addEventListener('mouseleave', () => tip.style.display = 'none');
}

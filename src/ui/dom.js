export const $ = id => document.getElementById(id);
export const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Local hour label for a UTC hour h and a UTC offset in hours (minutes shown if fractional or requested). */
export function localHour(h, off, withMinutes = false) {
  const v = (((h + off) % 24) + 24) % 24;
  const hh = Math.floor(v), mm = Math.round((v - hh) * 60);
  return String(hh).padStart(2, '0') + (mm || withMinutes ? ':' + String(mm).padStart(2, '0') : '');
}

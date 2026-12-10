// Shared mutable application state (one object, imported by the UI modules).
export const state = {
  site: null,        // active SITE config
  proj: null,        // {ll2g, g2ll}
  TG: null,          // targets built from site.center
  G: null,           // grid object for the engine
  scored: null,      // {x0,y0,x1,y1} grid pixels that are scored (x1,y1 exclusive); the rest is terrain buffer
  canvasGeo: null,   // geometry of the hillshade/heat canvases (see heat.js canvasGeo)
  view: { cx: 0, cy: 0, s: 1 },
  base: null,        // hillshade canvas
  heat: null,        // heatmap canvas
  heatVals: null,
  heatScale: [-3, 6],
  sel: null,         // selected point {x,y,poi}
  cellsByStride: {},
  IMG: {},           // loaded base-map images
  MY: [],            // user-saved points (localStorage 'cdx-my')
  sf90: null,        // 90-day mean SFI
  wheelData: {},
  S: { band: 5, pol: 'H', tgt: 'EU', hant: 10, base: 1, pwr: 50, mode: 'CW', stride: 2, opac: 70, auto: true, bg: 'std', ground: 'average' },
};

export function loadSettings() {
  try { Object.assign(state.S, JSON.parse(localStorage.getItem('cdx-set') || '{}')); } catch (e) { /* ignore */ }
  if (!state.S.bgSet) state.S.bg = 'std';
  try { state.MY = JSON.parse(localStorage.getItem('cdx-my') || '[]'); } catch (e) { state.MY = []; }
}
export function saveS() { try { localStorage.setItem('cdx-set', JSON.stringify(state.S)); } catch (e) { /* ignore */ } }
export function saveMY() { try { localStorage.setItem('cdx-my', JSON.stringify(state.MY)); } catch (e) { /* ignore */ } }

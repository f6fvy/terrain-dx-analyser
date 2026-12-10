// Application bootstrap: settings, UI modules, then the shared location (#lat,lon,N) or the default one.
import { state, loadSettings } from './state.js';
import { planArea, areaKmForTiles } from './engine/tiles.js';
import { buildDynamicSite } from './site/dynamic.js';
import { setSiteStrings } from './text/index.js';
import { initMap, setSelectHandler } from './ui/map.js';
import { initControls, applySettingsToControls, setRelocateHandler } from './ui/controls.js';
import { initSpaceWeather, fetchSW } from './ui/spaceweather.js';
import { showPoint, siteObj, initTargetPick } from './ui/point.js';
import { initWheels, drawWheels } from './ui/wheels.js';
import { initWorldMap, pickerResize } from './ui/worldmap.js';
import { initLocation, hashLocation, analyse } from './ui/location.js';
import { applyText } from './ui/activate.js';

// Starting point when the URL gives no location: Paris (3x3 tiles, about 20 km).
const DEFAULT_LOCATION = { lat: 48.8566, lon: 2.3522, N: 3 };

loadSettings();
const boot = buildDynamicSite(planArea({ lat: DEFAULT_LOCATION.lat, lon: DEFAULT_LOCATION.lon, areaKm: areaKmForTiles(DEFAULT_LOCATION.lat, DEFAULT_LOCATION.N) }));
state.site = boot; setSiteStrings(boot.strings); // placeholder until the first analysis completes
applySettingsToControls();
initMap(); initWorldMap(); initControls(); initSpaceWeather(); initWheels(); initLocation(); initTargetPick();
setSelectHandler(showPoint);
setRelocateHandler((lat, lon) => analyse(lat, lon, 3));
applyText();
let rsz = null; window.addEventListener('resize', () => { clearTimeout(rsz); rsz = setTimeout(() => { showPoint(); pickerResize(); }, 200); });
setInterval(() => { if (state.G && state.sel) drawWheels(siteObj()); }, 5 * 60 * 1000);
const shared = hashLocation();
const start = shared || DEFAULT_LOCATION; analyse(start.lat, start.lon, start.N);
fetchSW();

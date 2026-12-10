// Application bootstrap: settings, UI modules, then either the shared location (#lat,lon,N)
// or the embedded Chichijima sample.
import { state, loadSettings } from './state.js';
import { DEFAULT_SITE } from './site/index.js';
import { setSiteStrings } from './text/index.js';
import { initMap, setSelectHandler } from './ui/map.js';
import { initControls, applySettingsToControls, setRelocateHandler } from './ui/controls.js';
import { initSpaceWeather, fetchSW } from './ui/spaceweather.js';
import { showPoint, siteObj, initTargetPick } from './ui/point.js';
import { initWheels, drawWheels } from './ui/wheels.js';
import { initWorldMap, pickerResize } from './ui/worldmap.js';
import { initLocation, hashLocation, analyse } from './ui/location.js';
import { loadStaticSite, applyText } from './ui/activate.js';

loadSettings();
state.site = DEFAULT_SITE; setSiteStrings(DEFAULT_SITE.strings);
applySettingsToControls();
initMap(); initWorldMap(); initControls(); initSpaceWeather(); initWheels(); initLocation(); initTargetPick();
setSelectHandler(showPoint);
setRelocateHandler((lat, lon) => analyse(lat, lon, 3));
applyText();
let rsz = null; window.addEventListener('resize', () => { clearTimeout(rsz); rsz = setTimeout(() => { showPoint(); pickerResize(); }, 200); });
setInterval(() => { if (state.G && state.sel) drawWheels(siteObj()); }, 5 * 60 * 1000);
const shared = hashLocation();
if (shared) analyse(shared.lat, shared.lon, shared.N); else loadStaticSite(DEFAULT_SITE);
fetchSW();

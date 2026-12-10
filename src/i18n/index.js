// Minimal i18n: ja/en UI strings + per-site overrides (title, attribution, terrain text).
import ja from './ja.js';
import en from './en.js';
import aboutJa from './about.ja.js';
import aboutEn from './about.en.js';

const T = { ja, en };
const ABOUT = { ja: aboutJa, en: aboutEn };
let LG = 'ja';
let siteStr = { ja: {}, en: {} };
let vars = {};

export function initLang() { try { LG = localStorage.getItem('cdx-lang') || 'ja'; } catch (e) { /* ignore */ } return LG; }
export const getLang = () => LG;
export function setLang(l) { LG = l; try { localStorage.setItem('cdx-lang', LG); } catch (e) { /* ignore */ } }
/** Registers site-specific strings ({ja:{...},en:{...}}) and template variables such as {tz}. */
export function setSiteStrings(strings, templateVars = {}) { siteStr = { ja: {}, en: {}, ...strings }; vars = templateVars; }
export const t = (k) => {
  const v = (siteStr[LG] && siteStr[LG][k]) || (T[LG] && T[LG][k]) || T.ja[k] || k;
  return v.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? vars[name] : m));
};
export const aboutHtml = () => ((siteStr[LG] && siteStr[LG].aboutTerrain) || '') + '\n' + ABOUT[LG];

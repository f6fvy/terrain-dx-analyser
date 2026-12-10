// UI text (English only). Site-specific strings (title, attribution, terrain paragraph)
// come from the SITE object and override the defaults; {name} placeholders are filled from `vars`.
import en from './en.js';
import about from './about.js';

let siteStr = {};
let vars = {};

export function setSiteStrings(strings, templateVars = {}) { siteStr = strings || {}; vars = templateVars; }
export const t = (k) => {
  const v = siteStr[k] || en[k] || k;
  return v.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? vars[name] : m));
};
export const aboutHtml = () => (siteStr.aboutTerrain || '') + '\n' + about;

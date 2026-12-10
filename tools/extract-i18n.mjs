// One-off: moves the legacy UI strings into src/i18n/*.js and src/site/chichijima.strings.js.
import fs from 'node:fs';
const main = fs.readFileSync('legacy/index.html', 'utf8');
const s = main.indexOf('const T={'), e = main.indexOf("\nlet LG='ja'", s);
const T = new Function(main.slice(s, e) + '; return T;')();
const a = main.indexOf('const ABOUT={'), b = main.indexOf('\nfunction applyLang', a);
const ABOUT = new Function(main.slice(a, b) + '; return ABOUT;')();

const SITE_KEYS = ['title', 'demEmb', 'attr'];
const siteStrings = { ja: {}, en: {} };
const banner = '// Generated from legacy/index.html by tools/extract-i18n.mjs, then edited by hand.\n';
const q = (v) => JSON.stringify(v);
for (const lang of ['ja', 'en']) {
  const lines = [];
  for (const [k, v] of Object.entries(T[lang])) {
    if (SITE_KEYS.includes(k)) { siteStrings[lang][k] = v; continue; }
    lines.push(`  ${k}: ${q(v)},`);
  }
  fs.writeFileSync(`src/i18n/${lang}.js`, `${banner}export default {\n${lines.join('\n')}\n};\n`);
  // ABOUT = 4 paragraphs: terrain (site specific), antenna, propagation, POI
  const paras = ABOUT[lang].split('\n');
  siteStrings[lang].aboutTerrain = paras[0];
  fs.writeFileSync(`src/i18n/about.${lang}.js`, `${banner}// Site-independent paragraphs of the "Model & limits" section.\nexport default ${q(paras.slice(1).join('\n'))};\n`);
}
fs.writeFileSync('src/site/chichijima.strings.js', `${banner}export const STRINGS = ${JSON.stringify(siteStrings, null, 1)};\n`);
console.log(Object.keys(T.ja).length, 'keys;', ABOUT.ja.split('\n').length, 'paragraphs');

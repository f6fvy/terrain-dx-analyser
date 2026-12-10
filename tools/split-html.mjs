// One-off: turns the legacy page head/body into index.html + css/style.css.
import fs from 'node:fs';
let h = fs.readFileSync('.scratch/body.html', 'utf8');
const css = [];
h = h.replace(/<style>([\s\S]*?)<\/style>\s*/g, (m, c) => { css.push(c.trim()); return ''; });
fs.mkdirSync('css', { recursive: true });
fs.writeFileSync('css/style.css', '/* Extracted from legacy/index.html (style blocks concatenated in order). */\n' + css.join('\n\n') + '\n');
h = h.replace(/<meta name="claude:search"[^>]*>\s*/, '<meta name="description" content="Browser-only terrain-gain screening tool for amateur radio (HF) antenna sites: heatmap of terrain advantage toward EU, NA, JA and VK/ZL, skyline, take-off profile and propagation wheels. Japanese and English.">\n');
h = h.replace('<title>Chichijima DX Site Analyzer</title>', '<title>Terrain DX Analyser</title>\n<link rel="stylesheet" href="css/style.css">');
h = h.replace('<h1 data-i="title">父島 DX サイト解析</h1>', '<h1 data-i="title">Terrain DX Analyser</h1>');
h = h.replace(/<div class="attr">[\s\S]*?<\/div>\s*\n/, '<div class="attr" id="attr"></div>\n');
h = h.replace('id="jst"', 'id="local"').replace('data-i="jstLbl">時刻を JST 表示', 'data-i="localLbl">Local time');
h = h.replace('<html lang="ja">', '<html lang="ja">');
h += '<script type="module" src="src/main.js"></script>\n</body></html>\n';
fs.writeFileSync('index.html', h);
console.log(h.length, 'bytes html;', css.length, 'style blocks');

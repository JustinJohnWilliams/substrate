// node build.js -> dist/substrate.html (artifact body) and dist/index.html (standalone: open it in any browser)
const fs = require('fs'), rd = f => fs.readFileSync(__dirname + '/src/' + f, 'utf8');
const tag = (f, a) => `<script${a}>\n${rd(f).replace(/<\/script/gi, '<\\/script')}\n</script>`;
const js = [...['core.js', 'terrain.js', 'lang.js', 'history.js'].map(f => tag(f, ' data-sim')), tag('voice.js', ''), tag('ui.js', '')].join('\n');
const page = rd('page.html').replace('<!--SCRIPTS-->', () => js);
const site = 'https://substrate.teamjj.cloud/', about = 'One tribe, one invented language, 6,000 years. Click a river, drill down through its name, and hear the dead speak it.';
const meta = [['name', 'description', about], ['property', 'og:type', 'website'], ['property', 'og:title', 'Substrate'], ['property', 'og:description', about], ['property', 'og:url', site],
  ['property', 'og:image', site + 'og.png'], ['property', 'og:image:width', '1200'], ['property', 'og:image:height', '630'], ['property', 'og:image:alt', 'Map of an invented continent coloured by language, beside a drill core through a river name'], ['name', 'twitter:card', 'summary_large_image']]
  .map(([k, n, v]) => `<meta ${k}="${n}" content="${v}">`).join('') + `<link rel="canonical" href="${site}"><link rel="icon" href="icon.svg" type="image/svg+xml">`;
fs.mkdirSync(__dirname + '/dist', { recursive: true });
for (const f of ['og.png', 'icon.svg']) if (fs.existsSync(__dirname + '/src/' + f)) fs.copyFileSync(__dirname + '/src/' + f, __dirname + '/dist/' + f);
fs.writeFileSync(__dirname + '/dist/substrate.html', page);
fs.writeFileSync(__dirname + '/dist/index.html', '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' + meta + '<style>body{margin:0}[hidden]{display:none!important}</style></head><body>' + page + '</body></html>');
console.log('built', (page.length / 1024).toFixed(0) + ' KB');

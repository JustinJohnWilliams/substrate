// node build.js -> dist/substrate.html (artifact body) and dist/index.html (standalone: open it in any browser)
const fs = require('fs'), rd = f => fs.readFileSync(__dirname + '/src/' + f, 'utf8');
const tag = (f, a) => `<script${a}>\n${rd(f).replace(/<\/script/gi, '<\\/script')}\n</script>`;
const js = [...['core.js', 'terrain.js', 'lang.js', 'history.js'].map(f => tag(f, ' data-sim')), tag('voice.js', ''), tag('ui.js', '')].join('\n');
const page = rd('page.html').replace('<!--SCRIPTS-->', () => js);
fs.mkdirSync(__dirname + '/dist', { recursive: true });
fs.writeFileSync(__dirname + '/dist/substrate.html', page);
fs.writeFileSync(__dirname + '/dist/index.html', '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>body{margin:0}[hidden]{display:none!important}</style></head><body>' + page + '</body></html>');
console.log('built', (page.length / 1024).toFixed(0) + ' KB');

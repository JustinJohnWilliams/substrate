// node test/export.js outDir seed... : writes plain records (world-<seed>.json) for independent checking
const S = require('../src/core.js'), fs = require('fs'); for (const f of ['terrain', 'lang', 'history']) require('../src/' + f + '.js');
const [out, ...seeds] = process.argv.slice(2);
for (const s of seeds) { const w = S.terrain.generate(s), h = S.history.simulate(w, s, { years: 6000, step: 25 });
  fs.writeFileSync(`${out}/world-${s}.json`, JSON.stringify({ features: w.features.map(f => ({ id: f.id, kind: f.kind, traits: f.traits })), years: h.years, step: h.step, languages: h.languages, names: h.names, events: h.events, wonders: h.wonders }));
  console.log(s, 'langs', h.languages.length, 'verify', S.history.verify(h).length, '|', h.wonders.slice(0, 7).map(x => x.title).join(' | ')); }

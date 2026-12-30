// node test/history.test.js   (runs on the real terrain.js and lang.js)
const path = require('path'), assert = require('assert'), src = f => path.join(__dirname, '../src', f);
const SUB = require(src('core.js'));
require(src('terrain.js')); require(src('lang.js'));
require(src('history.js'));
const EVENTS = 'coined shifted opaque adopted extended worn reinterpreted renamed forgotten'.split(' ');
const phonemes = new Set(SUB.CONSONANTS.concat(SUB.VOWELS)), plain = n => n.normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase();
const seeds = ['avon', '1', '2', '3', '4', '5', '6', '7'];
let first = null;
for (const seed of seeds) {
  const w = SUB.terrain.generate(seed), t = Date.now(), h = SUB.history.simulate(w, seed, {}), ms = Date.now() - t; first = first || { w, h, seed };
  assert(h.occ.length === h.steps && h.pop.length === h.steps && h.occ[0].length === w.sites.length);
  const alive = y => new Set(h.occ[y / h.step].filter(x => x >= 0)).size;
  for (const l of h.languages) { assert(l.hue >= 0 && l.hue < 360); assert(l.parentId == null || h.languages[l.parentId].born <= l.born); }
  for (const n of h.names) for (const l of n.layers) { assert(EVENTS.includes(l.event)); assert(l.parts.length && l.parts.every(p => p.concept && p.root && p.form.length)); assert(l.form.length && l.form.every(p => phonemes.has(p)), l.form.join(' ')); assert(l.langId >= 0 && l.spelling && l.ipa && l.note); }
  for (const e of h.events) { assert(e.text && !/undefined|null|NaN|\u0001|\[object/.test(e.text), e.text); assert(e.x >= 0 && e.y >= 0); }
  for (const e of h.wonders) assert(!/undefined|null|NaN|\[object/.test(e.title + e.text), e.text);
  h.wonders.forEach((x, i) => assert(!i || h.wonders[i - 1].score >= x.score, 'wonders sorted'));
  const bad = SUB.history.verify(h);
  console.log(seed.padEnd(5), ms + ' ms, languages', h.languages.length, 'alive by year', [1000, 2500, 4000, 6000].map(y => alive(y)).join('/'), 'events', h.events.length, 'wonders', h.wonders.length, 'problems', bad.length);
  {
    assert.deepStrictEqual(bad, []);
    assert(new Set(h.languages.map(l => plain(l.name))).size === h.languages.length, 'unique names');
    assert(h.languages.length >= 12 && h.languages.length <= 32); assert(alive(6000) >= 6 && alive(6000) <= 16); assert(alive(2500) >= 3);
    assert(h.events.length >= 60 && h.events.length <= 150); assert(h.wonders.length >= 10 && h.wonders.length <= 24);
  }
}
const again = SUB.history.simulate(SUB.terrain.generate(first.seed), first.seed, {}); assert.strictEqual(JSON.stringify(again), JSON.stringify(first.h), 'deterministic');
structuredClone(first.h);
{ // the checker must notice tampering
  const t = structuredClone(first.h), long = t.names.filter(n => n.layers.some(l => l.event === 'shifted') && n.layers.some(l => l.event === 'adopted'));
  const at = n => n.layers.find(l => l.event === 'shifted'); at(long[0]).form.push('a'); long[1].layers.splice(long[1].layers.indexOf(at(long[1])), 1); long[2].layers.at(-1).parts[0].concept = 'king';
  const bad = SUB.history.verify(t); for (const n of long.slice(0, 3)) assert(bad.some(b => b.startsWith(n.target.type + ' ' + n.target.id + ',')), 'tampering missed');
}
console.log('ok');

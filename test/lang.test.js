// node test/lang.test.js            assertions + fuzz
// node test/lang.test.js show 3     a cognate table for seed 3
const assert = require('assert'), SUB = require('../src/core.js'); require('../src/lang.js');
const L = SUB.lang, I = L._, ALL = new Set(SUB.CONSONANTS.concat(SUB.VOWELS)), isV = SUB.isVowel;
const ok = (f, why) => { assert(Array.isArray(f) && f.length > 0 && f.every(p => ALL.has(p)) && f.some(isV), why + ' ' + JSON.stringify(f)); return f; };
const history = (seed, branches = [450, 1800]) => {
  const r = SUB.rng('hist' + seed); let id = 1, langs = [L.createProto(r.fork('p'), { id: 0, year: 0 })]; const proto = structuredClone(langs[0]);
  for (let y = 150; y <= 6000; y += 150) {
    if (branches.includes(y)) langs = langs.concat(langs.map(l => L.daughter(r, l, { id: id++, year: y })));
    for (const l of langs) { L.evolve(r, l, y); if (r.chance(.3)) L.drift(r, l, y); }
  }
  return { proto, langs, r };
};

if (process.argv[2] === 'show') {
  const { proto, langs } = history(process.argv[3] || 1), col = (s, w) => s + ' '.repeat(Math.max(1, w - [...s].length));
  console.log(col('', 10) + col('*' + proto.name, 16) + langs.map(l => col(l.name, 16)).join(''));
  for (const c of L.CONCEPTS) console.log(col(c, 10) + col(L.spell(proto.lex[c].form), 16) + langs.map(l => col(L.spell(l.lex[c].form), 16)).join(''));
  for (const c of langs[0].changes) console.log(`${c.year}  ${c.name}: ${c.notation}\n      ${c.description}\n      ${c.examples.map(e => L.spell(e.before) + ' > ' + L.spell(e.after)).join(', ')}`);
  process.exit();
}

const r = SUB.rng('lang-test');
// 1. proto-languages: valid, distinct words, deterministic, plain data
for (let s = 0; s < 25; s++) {
  const a = L.createProto(SUB.rng(s), { id: 0, year: 0 }), b = L.createProto(SUB.rng(s), { id: 0, year: 0 });
  assert.deepStrictEqual(a, b); assert.deepStrictEqual(structuredClone(a), a);
  for (const c of L.CONCEPTS) { ok(a.lex[c].form, c); assert(I.runOk && I.tidy(a.lex[c].form).join() === a.lex[c].form.join(), c); }
  for (const k in a.affixes) ok(a.affixes[k], k);
  assert(new Set(L.CONCEPTS.map(c => a.lex[c].form.join())).size === L.CONCEPTS.length); assert(/^\S{2,16}$/.test(a.name) && !/undef/.test(a.name));
}
// 2. evolve on the lexicon === applyChange on the word; applyChange is pure and replayable from a clone
for (let s = 0; s < 6; s++) {
  const q = SUB.rng('e' + s), l = L.createProto(q, { id: 1, year: 0 }), start = structuredClone(l);
  for (let y = 100; y <= 6000; y += 150) {
    const before = structuredClone(l), c = L.evolve(q, l, y); if (!c) continue;
    const c2 = JSON.parse(JSON.stringify(c)); assert.deepStrictEqual(structuredClone(c), c2, 'plain data ' + c.rule);
    assert(c.name && c.notation && !/undefined/.test(c.notation) && c.description && c.examples.length, c.rule);
    for (const k in before.lex) { const f = before.lex[k].form, snap = f.slice(); assert.deepStrictEqual(L.applyChange(l, c2, f), l.lex[k].form); assert.deepStrictEqual(f, snap); }
  }
  for (const k in start.lex) { let f = start.lex[k].form; for (const c of l.changes) f = L.applyChange(l, c, f); assert.deepStrictEqual(f, l.lex[k].form); }
}
// 3. fuzz: every rule, every variant, thousands of arbitrary forms
const st0 = I.stats([['t', 'a']], { stress: 'penult' }); for (const p in st0.n) st0.n[p] = 9;
const forms = []; for (let i = 0; i < 1500; i++) { const f = []; const n = 2 + r.int(9); while (f.length < n) f.push(r.pick(r.chance(.5) ? SUB.VOWELS : SUB.CONSONANTS)); if (!f.some(isV)) f[r.int(n)] = 'a'; forms.push(f); }
for (const rule of I.RULES) for (let v = 0; v < 5; v++) {
  const c = rule.make(st0, r); if (!c) continue; c.stress = c.stress || r.pick(['initial', 'penult', 'final']);
  for (const m of c.map ? Object.entries(c.map) : []) { m[0].split(' ').forEach(p => assert(ALL.has(p), rule.id + p)); m[1].forEach(p => assert(ALL.has(p), rule.id + p)); }
  for (const f of forms) { const g = ok(L.applyChange(null, c, f), rule.id); assert(g.length <= f.length * 2 + 2, rule.id); if (g.join() !== f.join()) assert(I.tidy(g).join() === g.join(), 'unsettled ' + rule.id + ' ' + f + ' > ' + g); }
}
// 4. long run quality and the rest of the API under fuzz
let words = 0, bad = 0, nulls = 0; const spellings = {};
for (let s = 0; s < 8; s++) {
  const { proto, langs, r } = history(s);
  for (const l of langs) {
    nulls += 40 - l.changes.length;
    const fs = Object.values(l.lex).map(e => e.form), st = I.stats(fs, l);
    assert(st.len > 3.3 && st.len < 6.6, `seed ${s} mean length ${st.len}`); assert(st.nC >= 10 && I.health(fs).nQ >= 4, `inventory seed ${s}`);
    assert(I.homophones(fs, Object.values(l.lex).map(e => e.root)) <= 8, 'homophones ' + s);
    for (const f of fs) { ok(f, 'lex'); words++; if (f.length < 2 || f.length > 9) bad++; const k = L.spell(f), i = f.join(' '); (spellings[k] = spellings[k] || new Set()).add(i); }
    for (const f of forms.slice(0, 60)) { const n = ok(L.nativize(l, f), 'nativize'); const inv = new Set(L.inventory(l)); n.forEach(p => assert(inv.has(p), 'foreign ' + p + ' in ' + n)); const w = ok(L.wear(r, l, f), 'wear'); assert(w.length <= f.length); }
    for (const kind of L.KINDS.concat('site')) { const n = L.nameFor(r, l, { kind, traits: r.shuffle(['big', 'cold', 'old', 'red', 'windy', 'south']).slice(0, r.int(4)) }); ok(n.form, kind); assert(n.gloss && n.parts.length); assert.deepStrictEqual(L.compound(l, n.parts), n.form); }
    const d = L.distance(l, langs[0]); assert(d >= 0 && d <= 1 && (l !== langs[0] || d === 0));
    const si = L.stressIndex(l, fs[0]); assert(si >= 0 && si < fs[0].filter(isV).length);
  }
  const [a, b] = langs; let got = 0; for (const c of L.CONCEPTS) if (L.borrow(r, a, b, c, 6000)) { got++; assert.strictEqual(a.lex[c].root, b.lex[c].root); assert.strictEqual(a.lex[c].from, b.id); } assert.deepStrictEqual(structuredClone(a), a);
  assert(L.distance(proto, b) > .2);
}
assert(bad / words < .02, `${bad} of ${words} words outside 2-9 phonemes`); assert(nulls < 20, 'nulls ' + nulls);
const clash = Object.entries(spellings).filter(([, v]) => v.size > 1);
console.log(`lang ok: ${I.RULES.length} laws, ${words} words after 6000 years, ${bad} over-length, ${nulls} idle evolves, ${clash.length} ambiguous spellings`, clash.slice(0, 6).map(([k, v]) => k + ' = ' + [...v].join(' | ')));

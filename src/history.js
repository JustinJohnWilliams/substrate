// SUBSTRATE history: peoples, their languages, and the names they leave on the land.
//
// Nothing here plants an outcome. Peoples grow, bud, drift apart, conquer, are emptied by drought and plague, and ask each
// other what things are called. Every name keeps a private record of what it is truly made of (`elements`), separate from what
// its speakers believe. The wonder detector at the bottom only reads those records.
//
// WHOSE NAME IS RECORDED?  A settlement's name belongs to the people who live there. A landscape feature's name belongs to the
// language with the most people beside it; along a river, people near the mouth count up to 2.5 times as much as people at the
// source, because that is where strangers meet the river and ask what it is called. The record has inertia: a challenger must
// outweigh the holder 1.5 to 1 for a century before its version becomes the name; if the holder's speakers have gone from the
// banks altogether, fifty years is enough. When a language splits, the daughter simply keeps the name it always had.
(function (G) {
  'use strict';
  const SUB = (G.SUB = G.SUB || {});
  const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const gauss = r => (r.next() + r.next() + r.next() + r.next() - 2) * 1.73;

  // ---------------------------------------------------------------- phonetic resemblance (0 same .. 1 nothing in common)
  const PH = {};
  (function () {
    const place = { p: 0, b: 0, m: 0, 'ɸ': 0, 'β': 0, f: 0.4, v: 0.4, 'θ': 1.4, 'ð': 1.4, t: 2, d: 2, n: 2, s: 2, z: 2, l: 2, 'ɬ': 2, r: 2, 'ɾ': 2, ts: 2, dz: 2, 'ʃ': 2.7, 'ʒ': 2.7, 'tʃ': 2.7, 'dʒ': 2.7, 'ɲ': 3, 'ʎ': 3, j: 3, k: 4, 'ɡ': 4, 'ŋ': 4, x: 4, 'ɣ': 4, w: 3, q: 4.4, 'ʔ': 5.4, h: 5.2 };
    const manner = { m: 'n', n: 'n', 'ɲ': 'n', 'ŋ': 'n', l: 'l', 'ʎ': 'l', r: 'l', 'ɾ': 'l', j: 'g', w: 'g', p: 's', b: 's', t: 's', d: 's', k: 's', 'ɡ': 's', q: 's', 'ʔ': 's', ts: 'a', dz: 'a', 'tʃ': 'a', 'dʒ': 'a' };
    const voiced = new Set(['b', 'd', 'ɡ', 'β', 'v', 'ð', 'z', 'ʒ', 'ɣ', 'dz', 'dʒ']);
    const md = { ss: 0, ff: 0, aa: 0, nn: 0, ll: 0, gg: 0, as: 0.2, af: 0.2, fs: 0.3, ns: 0.45, gl: 0.45, ln: 0.5, gn: 0.6, fg: 0.6, fl: 0.6, gs: 0.75, ls: 0.7, fn: 0.7, al: 0.75, an: 0.7, ag: 0.8 };
    const vh = { i: 0, y: 0, u: 0, e: 1, 'ø': 1, o: 1, 'ə': 1.5, 'ɨ': 0.3, 'ɛ': 2, 'œ': 2, 'ɔ': 2, a: 3, 'ɑ': 3 }, vb = { i: 0, y: 0.3, u: 2, e: 0, 'ø': 0.4, o: 2, 'ə': 1, 'ɨ': 1, 'ɛ': 0, 'œ': 0.4, 'ɔ': 2, a: 1, 'ɑ': 1.6 };
    const vr = new Set(['y', 'u', 'ø', 'o', 'œ', 'ɔ']);
    const cb = p => p.replace('ʰ', '').replace('ʷ', '');
    const vbase = p => p.normalize('NFD').replace('̃', '').replace('ː', '');
    const all = SUB.CONSONANTS.concat(SUB.VOWELS);
    for (const a of all) {
      PH[a] = {};
      for (const b of all) {
        const va = SUB.isVowel(a), vv = SUB.isVowel(b); let d;
        if (a === b) d = 0;
        else if (va && vv) { const x = vbase(a), y = vbase(b); d = Math.min(1, Math.abs(vh[x] - vh[y]) * 0.17 + Math.abs(vb[x] - vb[y]) * 0.17 + (vr.has(x) !== vr.has(y) ? 0.1 : 0) + (a.includes('ː') !== b.includes('ː') ? 0.08 : 0) + ((x === a.replace('ː', '')) !== (y === b.replace('ː', '')) ? 0.1 : 0)); }
        else if (va || vv) { const c = va ? b : a, v = vbase(va ? a : b); d = (c === 'j' && v === 'i') || (c === 'w' && (v === 'u' || v === 'o')) ? 0.4 : 1; }
        else { const x = cb(a), y = cb(b), m = [manner[x] || 'f', manner[y] || 'f'].sort().join(''); d = Math.min(1, Math.min(0.6, Math.abs(place[x] - place[y]) * 0.22) + md[m] + (voiced.has(x) !== voiced.has(y) ? 0.12 : 0) + (a.length - x.length !== b.length - y.length ? 0.06 : 0)); if (m === 'll' && x !== y) d = Math.max(d, (x === 'l' || x === 'ʎ') !== (y === 'l' || y === 'ʎ') ? 0.35 : 0.1); }
        PH[a][b] = d;
      }
      PH[a].gap = SUB.isVowel(a) ? 0.55 : 0.8;
    }
  })();
  function phon(a, b) {
    const n = a.length, m = b.length; if (!n || !m) return 1;
    let prev = new Array(m + 1), cur = new Array(m + 1); prev[0] = 0;
    for (let j = 1; j <= m; j++) prev[j] = prev[j - 1] + PH[b[j - 1]].gap;
    for (let i = 1; i <= n; i++) {
      const pa = PH[a[i - 1]]; cur[0] = prev[0] + pa.gap;
      for (let j = 1; j <= m; j++) cur[j] = Math.min(prev[j - 1] + pa[b[j - 1]], prev[j] + pa.gap, cur[j - 1] + PH[b[j - 1]].gap);
      [prev, cur] = [cur, prev];
    }
    return Math.min(1, prev[m] / Math.max(n, m));
  }
  const same = (a, b) => a.length === b.length && a.every((p, i) => p === b[i]);

  // ---------------------------------------------------------------- simulation
  const CORE = 'river water mountain hill valley forest sea lake stone fire sun moon mother father hand eye head foot dog wolf tree village fort name one two three sing'.split(' ');
  const CLASS = { river: 'W', stream: 'W', water: 'W', mountain: 'H', peak: 'H', hill: 'H', forest: 'F', lake: 'L', marsh: 'M', island: 'I', cape: 'C', bay: 'B', valley: 'V', plain: 'P', village: 'S', ford: 'X', fort: 'T' };
  const GENERIC = 'river water hill mountain peak lake bay island cape forest marsh plain valley village fort ford field market'.split(' ');

  function simulate(world, seed, opts) {
    opts = opts || {};
    const L = SUB.lang, years = opts.years || 6000, step = opts.step || 25, steps = Math.round(years / step) + 1;
    const R = SUB.rng('history/' + seed), rs = R.fork('people'), rl = R.fork('speech'), rn = R.fork('names'), rt = R.fork('text');
    const S = world.sites, F = world.features, N = S.length;
    const has = c => L.CONCEPTS.includes(c);
    const core = CORE.filter(has);

    // --- geography helpers
    const rugged = new Float32Array(N), order0 = [...Array(N).keys()];
    for (const s of S) { const c = s.nbr.map(n => n[1]).sort((a, b) => a - b); rugged[s.id] = clamp(((c[0] + (c[1] || c[0]) + (c[2] || c[0])) / 3 - 1.6) / 3.5, 0, 1); }
    const fSites = F.map(() => []);
    for (const s of S) { const set = new Set(s.features); if (s.river != null) set.add(s.river); for (const f of set) fSites[f].push(s.id); }
    const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
    F.forEach(f => { if (!fSites[f.id].length) fSites[f.id] = order0.slice().sort((a, b) => dist2(S[a], f) - dist2(S[b], f)).slice(0, 2).filter(i => dist2(S[i], f) < 55 * 55); });
    const fWeight = F.map(f => fSites[f.id].map(i => {
      if (!f.path || f.kind !== 'river') return 1;
      let best = 1e9, at = 0; f.path.forEach((p, k) => { const d = (p[0] - S[i].x) ** 2 + (p[1] - S[i].y) ** 2; if (d < best) { best = d; at = k; } });
      return 0.8 + 1.2 * at / Math.max(1, f.path.length - 1);
    }));
    function reach(src, fn, max) { // cheapest travel cost from src
      const d = new Float64Array(N).fill(1e9), done = new Uint8Array(N), q = [src]; d[src] = 0;
      while (q.length) {
        let bi = 0; for (let k = 1; k < q.length; k++) if (d[q[k]] < d[q[bi]]) bi = k;
        const i = q[bi]; q[bi] = q[q.length - 1]; q.pop(); if (done[i]) continue; done[i] = 1;
        for (const [j, c] of S[i].nbr) { const v = d[i] + (fn ? fn(i, j, c) : c); if (v < d[j] && v <= max) { d[j] = v; q.push(j); } }
      }
      return d;
    }
    const cx = S.reduce((a, s) => a + s.x, 0) / N, cy = S.reduce((a, s) => a + s.y, 0) / N;
    function quarter(x, y) {
      const dx = (x - cx) / world.w, dy = (y - cy) / world.h; if (Math.hypot(dx, dy) < 0.13) return 'the heart of the continent';
      const ns = dy < -0.11 ? 'north' : dy > 0.11 ? 'south' : '', ew = dx < -0.11 ? 'west' : dx > 0.11 ? 'east' : '';
      return 'the ' + (ns && ew ? ns + '-' + ew : ns || ew || 'middle country');
    }

    // --- state
    const occ = new Int16Array(N).fill(-1), pop = new Float32Array(N), sub = new Int16Array(N).fill(-1), subYear = new Int32Array(N);
    const shock = new Float32Array(N).fill(1), dia = Array.from({ length: N }, () => new Float32Array(5));
    const langs = [], meta = [], events = [], occOut = [], popOut = [], loans = [];
    let year = 0;

    // --- languages
    const alive = l => meta[l].died == null;
    const people = l => meta[l].spelling;
    function register(lang, parentId) {
      langs[lang.id] = lang;
      const m = { id: lang.id, parentId, name: lang.name, spelling: cap(lang.name), born: year, died: null, depth: parentId == null ? 0 : meta[parentId].depth + 1, peak: 0, size: 0, words: {}, birthStress: lang.stress, vig: 0, vigT: 0,
        nextLaw: year + rl.range(70, 180), nextDrift: year + rl.range(50, 190), trail: parentId == null ? {} : structuredClone(meta[parentId].trail), flips: {} };
      meta[lang.id] = m; trackWords(lang.id); return m;
    }
    function trackWords(l) {
      const lx = langs[l].lex, w = meta[l].words;
      for (const c of core) { const e = lx[c]; if (!e) continue; const a = w[c] || (w[c] = []), last = a[a.length - 1]; if (last && same(last[1], e.form)) continue; const row = [year, e.form.slice(), e.origin, e.from]; if (last && last[0] === year) a[a.length - 1] = row; else a.push(row); }
    }
    function isAncestor(a, b) { for (let x = b; x != null; x = meta[x].parentId) if (x === a) return true; return false; }

    // --- chronicle
    const spokenAt = i => { const r = siteRec[i]; return r.form && !r.lost ? cap(L.spell(r.form, langs[r.holder])) : null; };
    const nameOfF = id => { const r = featRec[id]; return r.form && !r.lost ? cap(L.spell(r.form, langs[r.holder])) : null; };
    const KINDWORD = { river: 'river', mountain: 'range', peak: 'peak', lake: 'lake', bay: 'bay', island: 'island', cape: 'cape', forest: 'forest', marsh: 'marsh', desert: 'desert', plain: 'plain' };
    function where(i) { // "Tavar, on the river Eno"
      const n = spokenAt(i), s = S[i], tell = f => (F[f].kind === 'river' ? 0.45 : 0) + F[f].size * (fSites[f].length > 25 ? 0.1 : 1), big = s.features.concat(s.river != null ? [s.river] : []).filter(f => nameOfF(f) && !(F[f].kind === 'island' && fSites[f].length > 60)).sort((a, b) => tell(b) - tell(a))[0];
      const f = big != null ? (F[big].kind === 'river' ? `the river ${nameOfF(big)}` : F[big].kind === 'mountain' ? `the ${nameOfF(big)} mountains` : `the ${KINDWORD[F[big].kind]} of ${nameOfF(big)}`) : null;
      return n && f ? `${n}, ${F[big].kind === 'river' ? 'on' : F[big].kind === 'mountain' ? 'below' : F[big].kind === 'island' && s.features.includes(big) ? 'on' : 'by'} ${f}\u0001` : n || (f ? (F[big].kind === 'river' ? 'the banks of ' : 'the country by ') + f : quarter(s.x, s.y));
    }
    const lastSaid = {};
    function say(kind, weight, variants, x, y, ls, target) {
      const key = kind + variants.length; let k = rt.int(variants.length); if (variants.length > 1 && lastSaid[key] === k) k = (k + 1) % variants.length; lastSaid[key] = k;
      const text = variants[k].replace(/\u0001(?=[.,;:?!])/g, '').replace(/\u0001/g, ',');
      const e = { year, kind, text, x, y, langs: ls, w: weight }; if (target) e.target = target; events.push(e); return e; }
    const centre = list => { let x = 0, y = 0, w = 0; for (const i of list) { const p = pop[i] + 1; x += S[i].x * p; y += S[i].y * p; w += p; } x /= w; y /= w; let b = list[0], bd = 1e9; for (const i of list) { const d = (S[i].x - x) ** 2 + (S[i].y - y) ** 2; if (d < bd) { bd = d; b = i; } } return b; };

    // ============================================================ names
    const newRec = (type, id) => ({ target: { type, id }, layers: [], carriers: [], form: null, holder: -1, items: null, elements: [], lost: false, rival: -1, rivalT: 0, empty: 0, lastFolk: -9999, since: 0, extendedBy: -1 });
    const featRec = F.map(f => newRec('feature', f.id)), siteRec = S.map(s => newRec('site', s.id));
    const recs = featRec.concat(siteRec);
    // items: how the present speakers analyse the name. {concept,root} is a word they know; {stem} is an unanalysable lump that
    // wears along by the same laws. null = the whole name is opaque.
    // elements: what it is truly made of, whoever remembers.
    function elementGloss(els) { return els.map(e => e.concept).join(' '); }
    function layer(rec, event, note, extra) {
      const l = langs[rec.holder], it = rec.items; let gloss = null, understood = null;
      if (it) { // what the speakers of this layer believe
        gloss = glossItems(rec.holder, it);
        understood = it.map(p => ({ concept: p.concept || null, form: formOfItem(rec.holder, p).slice(), ...(p.suffix ? { suffix: true } : {}) }));
      }
      const o = { year, langId: rec.holder, event, form: rec.form.slice(), spelling: cap(L.spell(rec.form, l)), ipa: L.ipa(rec.form, l), gloss, understood, note,
        parts: rec.elements.map(e => ({ concept: e.concept, form: e.form.slice(), langId: e.langId, root: e.root, year: e.year, spelling: e.spelling, ...(e.suffix ? { suffix: true } : {}) })) }; // what it is truly made of
      if (extra) Object.assign(o, extra);
      rec.layers.push(o); return o;
    }
    const word = (l, c) => L.spell(langs[l].lex[c].form, langs[l]);
    function build(l, items) { // -> form
      const lang = langs[l];
      if (items.length === 1) return formOfItem(l, items[0]).slice();
      return L.compound(lang, items.map(p => ({ concept: p.concept || null, form: formOfItem(l, p).slice(), ...(p.suffix ? { suffix: true } : {}) })));
    }
    const asItem = (l, c) => ({ concept: c, root: langs[l].lex[c].root });
    const asElement = (l, c) => ({ concept: c, langId: l, year, form: langs[l].lex[c].form.slice(), root: langs[l].lex[c].root, spelling: word(l, c) });
    const PLACE = l => ({ concept: 'place', root: langs[l].lex.place.root, suffix: true });
    const formOfItem = (l, p) => (p.suffix ? langs[l].affixes.place : p.concept ? langs[l].lex[p.concept].form : p.stem);
    const elementOf = (l, p) => { const e = asElement(l, p.concept); if (p.suffix) { e.form = langs[l].affixes.place.slice(); e.spelling = L.spell(e.form); e.suffix = true; } return e; };
    const PLURAL = { wolf: 'wolves', deer: 'deer', fish: 'fish', birch: 'birches', bee: 'bees', bear: 'bears', horse: 'horses', oak: 'oaks', pine: 'pines', eagle: 'eagles', bird: 'birds', snake: 'snakes', cow: 'cows', apple: 'apples', tree: 'trees', stone: 'stones', king: 'the king', mother: 'the mother', father: 'the father', sun: 'the sun', moon: 'the moon', cross: 'crossing', meet: 'meeting', burn: 'burning', sing: 'singing' };
    const QUALITY = new Set('big small long cold warm high white black red green wet dry deep fast old north south east west stony salt windy'.split(' ')), NUMBER = new Set('one two three four five'.split(' '));
    const GERUND = { cross: 'crossing', meet: 'meeting', sing: 'singing', burn: 'burning' };
    function glossItems(l, items) {
      const w = p => (p.concept ? GERUND[p.concept] || (p.concept === 'person' && items.length > 1 ? 'people’s' : p.concept) : cap(L.spell(p.stem, langs[l])));
      if (items.length === 1) return items[0].concept ? 'the ' + w(items[0]) : w(items[0]);
      if (items.some(p => p.suffix)) { const m = items.find(p => !p.suffix); const c = m.concept; return QUALITY.has(c) ? c + ' place' : 'place of ' + (PLURAL[c] || (!c ? w(m) : NUMBER.has(c) ? c : ['fish', 'gold', 'iron', 'snow', 'water', 'earth', 'blood', 'rain'].includes(c) ? c : 'the ' + w(m))); }
      return items.map(w).join(' ');
    }
    function carry(rec, l, bySplit) { if (rec.holder !== l) rec.carriers.push({ langId: l, year, ...(bySplit ? { bySplit } : {}) }); rec.holder = l; }

    function coin(rec, l, event, note, itemsIn, extra) {
      const lang = langs[l]; let items = itemsIn, form, alone = false;
      if (!items) {
        if (rec.target.type === 'feature') {
          const f = F[rec.target.id], near = featRec.some(o => o !== rec && o.form && !o.lost && o.holder === l && F[o.target.id].kind === f.kind && dist2(F[o.target.id], f) < 90 * 90);
          // people who know only one river just call it the river; the second one needs a description
          alone = !near; const got = !near && rn.chance(0.6) ? { form: lang.lex[f.kind].form.slice(), parts: [{ concept: f.kind }] } : L.nameFor(rn, lang, { kind: f.kind, traits: f.traits });
          items = got.parts.map(p => (p.suffix ? PLACE(l) : asItem(l, p.concept))); form = got.form;
        } else items = settlementItems(rec.target.id, l);
      }
      if (!form) form = build(l, items);
      rec.form = form.slice(); rec.items = items; rec.lost = false; rec.since = year; rec.empty = 0; rec.extendedBy = -1;
      rec.elements = items.flatMap(p => (p.concept ? [elementOf(l, p)] : p.elements));
      carry(rec, l);
      const g = !itemsIn && items.length === 1 && rec.target.type === 'feature' ? `Simply their word for ${items[0].concept === F[rec.target.id].kind ? 'it' : '‘' + items[0].concept + '’'}${alone ? ': there was no other to confuse it with.' : '. To those who live beside it, it is the only one that counts.'}` : null;
      const st = items.find(p => p.stem); if (st) extra = Object.assign({ namedAfter: { type: 'feature', id: st.feature, spelling: st.name } }, extra);
      layer(rec, event, note ? note + (g ? ' ' + g : '') : g || coinNote(rec, items, l), extra);
      return rec;
    }
    function coinNote(rec, items, l) {
      const st = items.find(p => !p.concept);
      if (st) return `Named after ${st.of}.`;
      return `The first ${people(l)} here described what they saw: ${items.map(p => (p.suffix ? `-${L.spell(langs[l].affixes.place)}, the ending for a place` : `${word(l, p.concept)} ‘${GERUND[p.concept] || p.concept}’`)).join(' + ')}.`;
    }
    function settlementItems(i, l) {
      const s = S[i], lx = langs[l].lex, ok = c => c === '+' || lx[c], opts2 = [], add = (w, ...c) => { if (c.every(ok) && new Set(c).size === c.length) opts2.push([w, c]); };
      const heads = ['+', '+', '+', 'village', 'village', 'field', 'house']; if (s.river != null) heads.push('ford', 'ford'); if (rugged[i] > 0.35) heads.push('fort', 'fort', 'valley'); if (s.hab > 0.7) heads.push('market', 'field'); if (s.coastal) heads.push('bay');
      const hs = heads.filter(ok), h = () => rn.pick(hs);
      for (const t of s.traits) if (t !== 'deep' || s.river != null) add(1.4, t, h());
      const kinds = new Set(s.features.map(f => F[f].kind));
      for (const k of kinds) add(k === 'river' ? 0.5 : 1.3, k, h());
      if (kinds.has('forest')) for (const c of ['oak', 'birch', 'tree', 'bear', 'wolf', 'pine', 'deer', 'bee']) add(0.8, c, h());
      if (kinds.has('mountain') || kinds.has('peak')) for (const c of ['stone', 'eagle', 'snow', 'wind', 'iron', 'gold']) add(0.8, c, h());
      if (s.coastal) for (const c of ['fish', 'salt', 'bird', 'wind', 'sea']) add(0.9, c, h());
      if (s.river != null) for (const c of ['fish', 'cross', 'meet', 'water', 'snake']) add(0.7, c, h());
      for (const c of ['horse', 'cow', 'apple', 'fire', 'sun', 'mother', 'father', 'king', 'brother', 'three', 'two', 'five', 'burn', 'old', 'sing', 'moon', 'stone', 'bone', 'blood']) add(0.28, c, h());
      if (ok('head') && s.river != null) add(0.3, 'head', 'river');
      // towns called after the river or mountain they stand by
      for (const f of new Set(s.features.concat(s.river != null ? [s.river] : []))) {
        const r = featRec[f]; if (!r.form || r.lost || r.holder !== l || r.form.length > 6) continue;
        const fk = F[f]; if (r.items && r.items.length === 1) continue; // "River-town" is already covered above
        let head = null, w = 1.1;
        if (fk.kind === 'river') { const e = fk.path[fk.path.length - 1], b = fk.path[0]; if (dist2(s, { x: e[0], y: e[1] }) < 240 && ok('mouth')) { head = 'mouth'; w = 4; } else if (dist2(s, { x: b[0], y: b[1] }) < 200 && ok('head')) { head = 'head'; w = 2; } else head = rn.pick(['ford', 'ford', 'village', 'fort', 'field'].filter(ok)); }
        else if (fk.kind === 'lake' || fk.kind === 'peak' || fk.kind === 'forest') head = h();
        if (head) opts2.push([w, [head], { stem: r.form.slice(), true: elementGloss(r.elements), langId: r.elements[0].langId, elements: r.elements.map(e => ({ ...e })), of: `the ${KINDWORD[fk.kind]} ${nameOfF(f)}`, feature: f, name: nameOfF(f) }]);
      }
      if (!opts2.length) return [asItem(l, 'village')];
      let o = null, size = 99; // nobody settles on a mouthful if a shorter name will do
      for (let t = 0; t < 4 && size > 9; t++) { const q = rn.weighted(opts2, x => x[0]), n = q[1].reduce((a, c) => a + (c === '+' ? langs[l].affixes.place : lx[c].form).length, q[2] ? q[2].stem.length : 0); if (n < size) { size = n; o = q; } }
      const items = o[1].map(c => (c === '+' ? PLACE(l) : asItem(l, c)));
      if (o[2]) items.unshift(o[2]);
      return items;
    }

    // is the name still understood? compare what the parts would give if the name were made today
    function stillClear(rec) {
      const lx = langs[rec.holder].lex;
      for (const p of rec.items) if (p.concept && !p.suffix) { const e = lx[p.concept]; if (!e || e.root !== p.root) return { why: p.concept }; }
      if (rec.items.length === 1) return phon(rec.form, build(rec.holder, rec.items)) > 0.3 ? { why: null } : null;
      return phon(rec.form, build(rec.holder, rec.items)) > 0.3 ? { why: null } : null;
    }
    function checkOpaque(rec) {
      if (!rec.items || rec.lost) return;
      const c = stillClear(rec); if (!c) return;
      const l = rec.holder, was = rec.items.map(p => p.concept || cap(L.spell(p.stem, langs[l]))), concepts = rec.items.filter(p => p.concept).map(p => p.concept);
      rec.items = null;
      const nm = cap(L.spell(rec.form, langs[l]));
      const meaning = was.length > 1 ? was.map(c => '‘' + c + '’').join(' + ') : '‘' + was[0] + '’';
      layer(rec, 'opaque', c.why ? `The ${people(l)} now say ${word(l, c.why)} for ‘${c.why}’, so ${nm} has stopped meaning anything. It is only a name.`
        : rec.layers[rec.layers.length - 1].event === 'worn' ? `So little is left in ${nm} of ${concepts.map(x => `${word(l, x)} ‘${x}’`).join(' and ')} that nobody hears ${meaning} in it any more.`
        : `Sound change has pulled ${nm} away from ${concepts.map(x => `${word(l, x)} ‘${x}’`).join(' and ')}. Nobody hears ${meaning} in it any more.`);
    }

    function applyLaw(l, ch) {
      for (const rec of recs) {
        if (rec.holder !== l || rec.lost || !rec.form) continue;
        const nf = L.applyChange(langs[l], ch, rec.form.slice());
        if (rec.items) for (const p of rec.items) if (p.stem) { const s = L.applyChange(langs[l], ch, p.stem.slice()); if (s && s.length) p.stem = s; }
        if (nf && nf.length && !same(nf, rec.form)) { const before = rec.form; rec.form = nf.slice(); layer(rec, 'shifted', `${ch.name}: ${ch.notation}`, { from: cap(L.spell(before, langs[l])) }); }
        checkOpaque(rec);
      }
    }
    const recheck = l => { for (const rec of recs) if (rec.holder === l && !rec.lost && rec.form) checkOpaque(rec) };

    const genericFor = (rec, l) => { const lx = langs[l].lex; if (rec.target.type === 'feature') { const k = F[rec.target.id].kind; return lx[k] ? k : null; } const s = S[rec.target.id]; const c = ['village', 'village', 'field']; if (s.river != null) c.push('ford', 'ford'); if (rugged[s.id] > 0.35) c.push('fort', 'hill'); return rn.pick(c.filter(x => lx[x])); };
    // can speakers hear this word inside the name? then nobody would think to add it
    function audible(form, w) { for (let k = 0; k < form.length; k++) for (const n of [w.length, w.length - 1]) if (n > 1 && k + n <= form.length && phon(form.slice(k, k + n), w) < 0.27) return true; return phon(form, w) < 0.3; }
    function extend(rec, l, why) {
      const g = genericFor(rec, l); if (!g || audible(rec.form, langs[l].lex[g].form) || rec.form.length + langs[l].lex[g].form.length > 11) return;
      if (rec.elements.some(e => e.langId === l && e.root === langs[l].lex[g].root && year - e.year < 1500)) return; // they said so themselves not long ago
      const old = rec.form, oldName = cap(L.spell(old, langs[l])), items = [{ stem: old.slice(), true: elementGloss(rec.elements), langId: rec.elements[0].langId, elements: rec.elements }, asItem(l, g)];
      rec.items = items; rec.form = build(l, items).slice(); rec.elements = rec.elements.concat([asElement(l, g)]); rec.extendedBy = l; rec.extendedAt = year;
      layer(rec, 'extended', why || rn.pick([`${oldName} told them nothing, so they added their own word for what it was: ${word(l, g)}, ‘${g}’.`, `People had begun to say ${word(l, g)} ‘${g}’ after ${oldName}, to make plain what sort of thing it was. The two grew together.`, `To the ${people(l)}, ${oldName} was just a sound. They tacked on ${word(l, g)}, ‘${g}’.`]));
    }

    // newcomers b take over a place whose name was held by a
    function handOver(rec, b, contact) {
      const a = rec.holder, A = langs[a], B = langs[b], old = cap(L.spell(rec.form, A)), isF = rec.target.type === 'feature', size = isF ? F[rec.target.id].size : pop[rec.target.id] / 255;
      const known = isF && 'river mountain'.includes(F[rec.target.id].kind) ? 0.12 : 0;
      const pAdopt = (contact ? 0.68 : 0.5) + 0.22 * size + known;
      rec.rival = -1; rec.rivalT = 0;
      // near-cognate speech: the parts are recognised and simply said the local way
      if (rec.items && rec.items.every(p => p.concept && (p.suffix || B.lex[p.concept].root === p.root))) {
        const f2 = build(b, rec.items);
        if (phon(f2, rec.form) < 0.27) {
          const els = rec.elements; carry(rec, b); rec.form = f2.slice(); rec.elements = els;
          layer(rec, 'adopted', `The ${people(b)} spoke near enough like the ${people(a)} to understand ${old}, and said it their own way.`, { recognised: true }); return;
        }
      }
      if (rn.next() < pAdopt) {
        const nf = L.nativize(B, rec.form.slice()), knew = rec.items, whatWas = knew ? knew.map(p => p.concept || cap(L.spell(p.stem, A))).join(' ') : null;
        const again = rec.carriers.some(c => c.langId === b && c.year >= rec.since);
        carry(rec, b); rec.form = (nf && nf.length ? nf : rec.form).slice(); rec.items = null;
        const nw = cap(L.spell(rec.form, B)), bare = knew && knew.length === 1;
        layer(rec, 'adopted', !contact ? `The ${people(a)} were gone from here, but their neighbours still used the name. The ${people(b)} learned it from them as ${nw}, without its meaning.`
          : bare ? rn.pick([`The ${people(b)} pointed and asked what it was called. The ${people(a)} answered “${old}”, which is only their word for ‘${whatWas}’. The newcomers wrote it on their memory as a name.`, `“${old},” said the ${people(a)}, meaning ‘${whatWas}’. The ${people(b)} took it for a proper name and said it ${nw === old ? 'just the same' : nw}.`])
          : again ? rn.pick([`The name comes back to the ${people(b)}, by way of the ${people(a)}. They do not know that it was once theirs.`, `The ${people(b)} are here again, and learn from the ${people(a)} a name their own forebears used.`])
          : knew ? rn.pick([`The ${people(b)} heard ${old} from the ${people(a)} and said it ${nw === old ? 'unchanged' : nw}, never learning that it meant ‘${whatWas}’.`, `Learned by ear from the ${people(a)}, for whom it meant ‘${whatWas}’. To the ${people(b)} it was a string of sounds.`])
          : rn.pick([`The ${people(b)} took the name over from the ${people(a)}, who could not have explained it either.`, `Passed from the ${people(a)} to the ${people(b)}. By now neither people knew what it meant.`, `The ${people(b)} asked what ${old} meant. The ${people(a)} said it had always been called that.`, `No one among the ${people(a)} could say what ${old} meant, and the ${people(b)} did not press the point.`]));
        if (rec.form.length <= 6 && rn.chance(isF ? 0.3 : 0.12)) extend(rec, b);
        return;
      }
      if (contact && rec.items && rec.items.every(p => p.concept && B.lex[p.concept]) && rn.chance(0.45)) { // calque
        const items = rec.items.map(p => (p.suffix ? PLACE(b) : asItem(b, p.concept))), els = rec.elements, m = items.map(p => p.concept).join(' '), wrong = rec.folk ? elementGloss(els) : null;
        rec.folk = null;
        coin(rec, b, 'renamed', `Translated: the ${people(b)} asked what ${old} meant, were told ‘${m}’, and put it in their own words.`, items, { translated: true, ...(wrong ? { mistaken: wrong } : {}) }); return;
      }
      rec.folk = null;
      coin(rec, b, 'renamed', contact ? rn.pick([`The ${people(b)} had no use for ${old} and called it something of their own.`, `The ${people(a)} name, ${old}, went out of use as the ${people(b)} took over the land.`]) : `The ${people(a)} name, ${old}, was lost before anyone could pass it on.`);
    }

    // folk etymology: does an opaque name happen to sound like real words?
    const folkCache = {};
    function folkWords(l) {
      const lang = langs[l], key = lang.changes.length + '/' + year; if (folkCache[l] && folkCache[l].key === key) return folkCache[l];
      const bad = new Set(['name', 'and', 'not', 'I', 'you', 'this', 'that', 'who', 'what']); const mods = [], heads = [];
      for (const c of L.CONCEPTS) { const e = lang.lex[c]; if (!e || bad.has(c) || e.form.length < 2) continue; if (GENERIC.includes(c)) heads.push([c, e.form]); mods.push([c, e.form]); }
      return (folkCache[l] = { key, mods, heads });
    }
    function folk(rec) {
      const l = rec.holder, f = rec.form, n = f.length; if (n < 4 || n > 9 || !SUB.lang) return false;
      const W = folkWords(l), hf = langs[l].order === 'headMod', kind = rec.target.type === 'feature' ? F[rec.target.id].kind : 'village';
      let best = null, bs = 0.235;
      const near = (list, seg, pen) => { let b = null, bd = 0.42; for (const [c, w] of list) { if (Math.abs(w.length - seg.length) > 1) continue; const d = phon(seg, w) + (pen && c !== kind ? 0.03 : 0); if (d < bd) { bd = d; b = c; } } return b && [b, bd]; };
      for (let k = 2; k <= n - 2; k++) {
        const s1 = f.slice(0, k), s2 = f.slice(k), m = near(W.mods, hf ? s2 : s1), h = m && near(W.heads, hf ? s1 : s2, true); if (!h || m[0] === h[0]) continue;
        const lm = hf ? n - k : k, sc = (m[1] * lm + h[1] * (n - lm)) / n; if (sc < bs) { bs = sc; best = [m[0], h[0]]; }
      }
      if (n <= 6) { const one = near(W.mods, f); if (one && one[1] < Math.min(bs, 0.16)) { best = [one[0]]; bs = one[1]; } }
      if (!best) return false;
      const items = best.map(c => asItem(l, c)), nf = build(l, items), truth = elementGloss(rec.elements);
      if (nf.length > 10 || truth === best.join(' ') || phon(nf, f) > 0.27) return false;
      if (best.every(c => rec.elements.some(e => e.concept === c || e.root === langs[l].lex[c].root))) return false; // that would be remembering, not inventing
      const old = cap(L.spell(f, langs[l])); rec.form = nf.slice(); rec.items = items; rec.lastFolk = year; rec.folk = best.join(' ');
      const nw = cap(L.spell(nf, langs[l])), ws = best.map(c => `${word(l, c)} ‘${c}’`).join(' and ');
      layer(rec, 'reinterpreted', rn.pick([`${old} meant nothing, but it sounded like ${ws}. People heard what they knew${nw === old ? '' : ', and began to say ' + nw}.`, `Children asked what ${old} meant, and someone answered with ${ws}. It was wrong, and it stuck${nw === old ? '' : ' as ' + nw}.`]), { believed: best.join(' '), truth });
      return true;
    }

    function updateNames(t) {
      const w = {};
      for (const rec of recs) {
        const isF = rec.target.type === 'feature', id = rec.target.id;
        let top = -1, topW = 0, hold = 0, total = 0;
        if (isF) {
          for (const k in w) delete w[k];
          const ss = fSites[id]; for (let k = 0; k < ss.length; k++) { const i = ss[k]; if (occ[i] < 0) continue; const v = pop[i] * fWeight[id][k] + 1; w[occ[i]] = (w[occ[i]] || 0) + v; total += v; }
          for (const k in w) if (w[k] > topW) { topW = w[k]; top = +k; }
          hold = w[rec.holder] || 0;
        } else if (occ[id] >= 0) { top = occ[id]; topW = total = pop[id] + 1; hold = top === rec.holder ? topW : 0; }
        if (!rec.form) { if (top >= 0 && rn.chance(isF ? 0.35 + 0.5 * F[id].size : 0.7)) coin(rec, top, 'coined'); continue; }
        if (total === 0) {
          if (rec.lost) continue;
          rec.empty += step;
          const near = (isF ? fSites[id] : [id]).some(i => S[i].nbr.some(([j, c]) => occ[j] >= 0 && c < 6));
          if (rec.empty >= (near ? 225 : 100)) { rec.lost = true; layer(rec, 'forgotten', rn.pick([`Nobody had lived here for ${rec.empty} years. The last people who knew the name took it with them.`, `${rec.empty} years empty. No one was left who had a use for the name.`])); rec.items = null; rec.folk = null; }
          continue;
        }
        if (rec.lost) { coin(rec, top, 'coined', `The land had lain nameless. The ${people(top)} who settled it had never heard of ${rec.layers[rec.layers.length - 1].spelling}.`); continue; }
        const gap = rec.empty; rec.empty = 0;
        if (top === rec.holder || hold * 1.5 >= topW) { rec.rival = -1; rec.rivalT = 0; }
        else {
          if (rec.rival === top) rec.rivalT += step; else { rec.rival = top; rec.rivalT = 0; }
          if (rec.rivalT >= (hold > 0 ? 100 : 50) || !alive(rec.holder)) handOver(rec, top, gap < 50);
        }
      }
      if (t % 4 === 0) for (const rec of recs) { // once a century
        if (!rec.form || rec.lost || rec.empty || !alive(rec.holder) || rec.rival >= 0) continue; // unspoken names stay as they are
        const l = rec.holder, n = rec.form.length, isF = rec.target.type === 'feature';
        if (!rec.items || rec.items.some(p => p.stem)) { if (year - rec.lastFolk > 900 && !rec.items && rn.chance(0.3) && folk(rec)) continue; }
        if (!rec.items) {
          if (n <= 5 && rn.chance(isF ? 0.05 : 0.025)) { extend(rec, l); continue; }
        }
        const tired = n >= 9 ? 0.35 : n >= 8 ? 0.17 : n >= 7 ? 0.06 : n >= 6 ? 0.02 : 0;
        if (tired && (!rec.items || n >= 9) && year - rec.layers[rec.layers.length - 1].year >= 50 && year - rec.since >= 100 && rn.chance(tired * (rec.items ? 0.4 : 1))) {
          const f = L.wear(rn, langs[l], rec.form.slice());
          if (f && f.length >= 2 && !same(f, rec.form)) {
            const old = cap(L.spell(rec.form, langs[l])); rec.form = f.slice(); const nw = cap(L.spell(f, langs[l]));
            layer(rec, 'worn', rec.items ? rn.pick([`Too long for a name used every day: ${old} was clipped to ${nw}.`, `Said ten times a day, ${old} became ${nw}.`]) : rn.pick([`With no meaning to hold it together, ${old} wore down to ${nw}.`, `Mumbled for generations, ${old} was rubbed down to ${nw}.`, `${old} was more than anyone needed to say. It became ${nw}.`]));
            checkOpaque(rec);
          }
        }
      }
    }

    // ============================================================ peoples
    const members = l => { const a = []; for (let i = 0; i < N; i++) if (occ[i] === l) a.push(i); return a; };
    function flip(i, l, kind) {
      const a = occ[i]; if (a === l) return;
      if (kind !== 'revert') { sub[i] = a; subYear[i] = year; } else sub[i] = -1;
      occ[i] = l; pop[i] = Math.max(6, pop[i] * (kind === 'war' ? 0.8 : 0.95));
      const m = meta[l], src = S[i].nbr.find(([j]) => occ[j] === l); if (src) dia[i].set(dia[src[0]]);
      if (a >= 0) { const k = m.flips[a] || (m.flips[a] = { n: 0, from: year, sites: [] }); k.n++; k.sites.push(i); }
    }
    const pickStart = () => { const c = order0.filter(i => S[i].river != null || S[i].coastal); return rs.weighted(c.length ? c : order0, i => S[i].hab ** 3 * (1 - rugged[i])); };
    const start = pickStart();
    const proto = L.createProto(rl.fork('proto'), { id: 0, year: 0 }); proto.firstRoots = {}; for (const c of core) proto.firstRoots[c] = proto.lex[c].root; register(proto, null);
    occ[start] = 0; pop[start] = 90 * S[start].hab + 20; meta[0].size = 1;
    let empire = null, nextEmpire = rs.range(1500, 2300), empires = 0, nextDrought = rs.range(900, 1800), nextPlague = rs.range(1900, 2900), nextAsh = rs.range(700, 4500), nextTrek = rs.range(1700, 2500);
    const weather = [], reached = new Set(); let settledAll = false, firstCity = false, minPop = 7;
    const bigF = F.filter(f => ((f.kind === 'river' && f.parent == null) || ['mountain', 'island', 'lake', 'desert'].includes(f.kind))).sort((a, b) => b.size - a.size);
    const milestone = new Set(bigF.filter(f => f.kind === 'river').slice(0, 5).concat(bigF.filter(f => f.kind === 'mountain').slice(0, 3), bigF.filter(f => f.kind === 'island' && fSites[f.id].length < 60).slice(0, 4), bigF.filter(f => f.kind === 'lake').slice(0, 2)).map(f => f.id));

    function growth() {
      const tech = 0.5 + 0.5 * Math.min(1, year / 4500);
      for (let i = 0; i < N; i++) shock[i] = 1;
      for (let k = weather.length - 1; k >= 0; k--) { const w = weather[k]; if (year > w.to) { weather.splice(k, 1); continue; } for (let i = 0; i < N; i++) { const d = Math.hypot(S[i].x - w.x, S[i].y - w.y) / w.r; if (d < 1) shock[i] *= 1 - w.hit * (1 - d * d) * (w.kind === 'drought' ? 1.25 - 0.6 * S[i].hab : 1); } }
      for (let i = 0; i < N; i++) {
        if (occ[i] < 0) continue;
        const K = Math.max(1, 255 * S[i].hab * tech * Math.max(0.02, shock[i]) * (empire && empire.capital === i ? 1.5 : 1) * (S[i].river != null || S[i].coastal ? 1.1 : 0.95)), p = pop[i];
        pop[i] = clamp(p < K ? p + 0.34 * p * (1 - p / K) : p + (K - p) * 0.45, 0, 255);
        if (pop[i] < minPop) { pop[i] = 0; occ[i] = -1; sub[i] = -1; }
      }
      for (const i of rs.shuffle(order0)) {
        if (occ[i] < 0 || pop[i] < 26) continue;
        const crowd = pop[i] / (255 * S[i].hab * tech); if (crowd < 0.55) continue;
        for (const [j, c] of S[i].nbr) {
          if (occ[j] >= 0 || 255 * S[j].hab * tech * shock[j] < 16) continue;
          if (rs.chance(1.1 * (0.15 + S[j].hab) * Math.min(1, crowd) / Math.pow(c, 1.35))) { occ[j] = occ[i]; pop[j] = Math.max(9, pop[i] * 0.22); pop[i] *= 0.84; dia[j].set(dia[i]); sub[j] = -1; }
        }
      }
    }

    function conflict() {
      const nAlive = meta.filter(m => m.died == null).length;
      for (const m of meta) { if (m.died != null) continue; m.vig += (m.vigT - m.vig) * 0.18 + gauss(rs) * 0.13; if (rs.chance(0.035)) m.vigT = clamp(gauss(rs) * 0.75, -1.6, 1.7); }
      if (nAlive < 2) return;
      for (const i of rs.shuffle(order0)) {
        const a = occ[i]; if (a < 0) continue;
        const nb = S[i].nbr.filter(([j]) => occ[j] >= 0 && occ[j] !== a); if (!nb.length) continue;
        const [j] = rs.weighted(nb, n => pop[n[0]] / n[1]), b = occ[j];
        if (empire && empire.lang === a && empire.rising && !rs.chance(0.1)) continue;
        let own = 0, their = 0; for (const [k, c] of S[i].nbr) { if (occ[k] === a) own += pop[k] / c; else if (occ[k] === b) their += pop[k] / c; }
        own += pop[i] * 0.8; const sup = (their - own) / (their + own + 1), cost = S[i].nbr.find(n => n[0] === j)[1];
        const s = meta[b].vig - meta[a].vig + 1.9 * sup - 0.35 - 1.5 * rugged[i] - 0.1 * (cost - 1) - 0.32 * Math.log(Math.max(1, meta[b].size / 35));
        if (rs.chance(0.2 / (1 + Math.exp(-3.2 * s)))) flip(i, b, 'war');
      }
    }

    function doEmpire() {
      if (!empire && year >= nextEmpire) {
        const c = meta.filter(m => m.died == null && m.size >= 9), all = meta.filter(m => m.died == null); if (all.length < 4 || !c.length) { nextEmpire = year + 100; return; }
        const m = rs.weighted(c, x => Math.exp(x.vig) * Math.sqrt(x.size)), cap0 = members(m.id).sort((a, b) => pop[b] * (1 - rugged[b]) - pop[a] * (1 - rugged[a]))[0];
        empire = { lang: m.id, capital: cap0, from: year, until: year + rs.range(225, 500), radius: 2.5, limit: rs.range(9, 16), speed: rs.range(0.9, 1.7), rising: true, taken: new Set(), peoples: new Set(), start: m.size }; empires++;
        const w = where(cap0);
        say('empire', 9, [`From ${w}, the ${people(m.id)} start taking tribute from everyone within a week’s walk.`, `The ${people(m.id)} find iron, horses and a grievance. Their neighbours learn what comes of it, beginning at ${w}.`, `At ${w}, one ${people(m.id)} chief outlives all his rivals and calls himself lord of the whole country.`], S[cap0].x, S[cap0].y, [m.id], { type: 'site', id: cap0 });
      }
      if (!empire) return;
      const e = empire, l = e.lang;
      if (year >= e.until || !alive(l) || meta[l].size < 4 || occ[e.capital] !== l) {
        let back = 0, kept = 0; const free = new Set();
        for (const i of e.taken) if (occ[i] === l && sub[i] >= 0) { if (alive(sub[i]) && rs.chance(Math.exp(-(year - subYear[i]) / 260) * (0.75 + 0.6 * rugged[i]))) { free.add(sub[i]); flip(i, sub[i], 'revert'); back++; } else kept++; }
        meta[l].vig = -1; meta[l].vigT = -0.8; empire = null; nextEmpire = year + rs.range(500, 1200);
        if (e.taken.size > 8) say('fall', 9, [`The ${people(l)} empire comes apart after ${year - e.from} years. ${free.size ? `The ${listOf([...free].map(people).slice(0, 3), 'the ')} have their own country again, and keep the ${people(l)} words for things they never had before.` : `Nobody is left to take the land back: from end to end of it, people now speak ${people(l)}.`}`,
          `${year - e.from} years after it began, ${people(l)} rule fails. ${kept > back ? `Its speech does not: in ${kept} settlements the grandchildren of the conquered know nothing else.` : `Settlement by settlement the old languages come back into the open.`}`], S[e.capital].x, S[e.capital].y, [l, ...free].slice(0, 5));
        return;
      }
      meta[l].vig = Math.max(meta[l].vig, 1.3); meta[l].vigT = 1.3;
      e.radius += e.speed; if (e.radius > e.limit) { e.radius = e.limit; e.rising = false; }
      const d = reach(e.capital, (i, j, c) => c * (1 + 0.8 * rugged[j]), e.radius);
      for (const i of rs.shuffle(order0)) {
        if (d[i] > e.radius || occ[i] < 0 || occ[i] === l) continue;
        if (!S[i].nbr.some(([j]) => occ[j] === l)) continue;
        if (rs.chance(0.62 * (1 - 0.85 * rugged[i]))) { e.peoples.add(occ[i]); e.taken.add(i); flip(i, l, 'war'); }
      }
      if (!e.told && (e.taken.size > 45 || year - e.from > 175) && e.taken.size > 12) {
        e.told = true; const ps = [...e.peoples].map(people);
        say('empire', 10, [`The ${people(l)} rule ${meta[l].size} settlements. The ${listOf(ps.slice(0, 3), 'the ')} pay them in grain, and their children are learning ${people(l)}.`, `${people(l)} is now the speech of ${meta[l].size} settlements, more than any language before it${ps.length > 2 ? `. ${cap(numWord(ps.length))} peoples live under it, the ${ps[0]} and the ${ps[1]} among them` : ''}.`].slice(meta.some(m => m.id !== l && m.peak >= meta[l].size) ? 0 : 0, meta.some(m => m.id !== l && m.peak >= meta[l].size) ? 1 : 2), S[e.capital].x, S[e.capital].y, [l, ...e.peoples].slice(0, 5));
      }
    }
    const listOf = (a, the) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ' + the) + ' and ' + the + a[a.length - 1]);
    const numWord = n => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][n] || String(n);

    function shocks() {
      const settled = order0.filter(i => occ[i] >= 0);
      if (settled.length < 25) return;
      if (year >= nextDrought) {
        nextDrought = year + rs.range(700, 1500);
        const c = S[rs.weighted(order0.filter(i => occ[i] >= 0), i => 1.2 - S[i].hab)], r = rs.range(55, 105), len = rs.range(75, 200), cold = c.y < cy && rs.chance(0.5);
        const at = where(c.id); weather.push({ kind: 'drought', x: c.x, y: c.y, r, hit: rs.range(0.72, 0.97), to: year + len });
        const w = { i: c.id, year, before: settled.filter(i => dist2(S[i], c) < r * r) };
        say('drought', 7, cold ? [`The summers fail in ${quarter(c.x, c.y)}. Snow lies into the sowing season around ${at}, year after year.`, `A run of cold decades empties the high fields around ${at}.`] : [`The rains stop coming to ${quarter(c.x, c.y)}. Around ${at}, the wells are dug deeper every year.`, `Drought settles on the land around ${at} and does not lift for ${numWord(Math.round(len / 25))} generations.`], c.x, c.y, [...new Set(w.before.map(i => occ[i]))].slice(0, 4), { type: 'site', id: c.id });
        pendingTrek = { from: c.id, at: year + 50 };
      }
      if (year >= nextPlague) {
        nextPlague = year + rs.range(900, 2000);
        const o = rs.weighted(settled, i => pop[i] ** 2), rad = rs.range(9, 26), d = reach(o, null, rad), hitL = new Set(); let dead = 0, at = where(o), bef = 0, aft = 0;
        for (const i of settled) if (d[i] <= rad) { bef += pop[i]; const k = rs.next(); pop[i] *= k < 0.25 ? 0.04 : 0.2 + 0.5 * k; aft += pop[i]; hitL.add(occ[i]); if (pop[i] < minPop) { dead++; occ[i] = -1; pop[i] = 0; sub[i] = -1; } }
        for (const l of hitL) if (!empire || l !== empire.lang) meta[l].vig -= rs.range(0, 0.9);
        const share = 1 - aft / bef, sh = share > 0.62 ? 'two people in three' : share > 0.45 ? 'half the people' : 'a third of the people';
        say('plague', 8, [`A sickness starts at ${at}, and follows the roads. It kills ${sh} it reaches${dead > 2 ? ` and leaves ${numWord(dead)} settlements with nobody in them` : ''}.`, `Plague. It is first seen at ${at}; before it burns out, ${sh} in its path ${share > 0.45 && share <= 0.62 ? 'are' : 'are'} dead${hitL.size > 1 ? `, ${listOf([...hitL].slice(0, 3).map(people), '')} alike` : ''}.`], S[o].x, S[o].y, [...hitL].slice(0, 5), { type: 'site', id: o });
      }
      if (year >= nextAsh) {
        nextAsh = year + rs.range(3000, 6000);
        const peaks = F.filter(f => f.kind === 'peak' && settled.some(i => dist2(S[i], f) < 35 * 35)); if (!peaks.length) return;
        const f = rs.weighted(peaks, x => 0.3 + x.size), nm = nameOfF(f.id), hit = settled.filter(i => dist2(S[i], f) < 26 * 26), ls = new Set(hit.map(i => occ[i]));
        for (const i of hit) { pop[i] = 0; occ[i] = -1; sub[i] = -1; }
        weather.push({ kind: 'ash', x: f.x, y: f.y, r: 45, hit: 0.95, to: year + rs.range(50, 125) });
        say('eruption', 8, [nm ? `${nm} erupts. Ash buries ${hit.length > 1 ? numWord(hit.length) + ' settlements' : 'the settlement'} at its foot, and nothing grows there for a lifetime.` : `A mountain no one had troubled to name explodes in ${quarter(f.x, f.y)}, and buries ${hit.length ? numWord(hit.length) + ' settlements' : 'the hunting grounds'} below it.`], f.x, f.y, [...ls], { type: 'feature', id: f.id });
      }
    }
    let pendingTrek = null;
    function trek() { // a people under pressure packs up and crosses the map
      if (!(pendingTrek && year >= pendingTrek.at) && year < nextTrek) return;
      const nAlive = meta.filter(m => m.died == null).length; if (nAlive < 3) { nextTrek = year + 200; pendingTrek = null; return; }
      let src; if (pendingTrek && year >= pendingTrek.at) { const p = pendingTrek; pendingTrek = null; if (rs.chance(0.35)) return; src = order0.filter(i => occ[i] >= 0 && dist2(S[i], S[p.from]) < 50 * 50); } else { nextTrek = year + rs.range(700, 1400); src = order0.filter(i => occ[i] >= 0); }
      src = src.filter(i => meta[occ[i]].size >= 5 && (!empire || empire.lang !== occ[i])); if (!src.length) return;
      const o = rs.pick(src), l = occ[o], d = reach(o, (i, j, c) => Math.min(c, 5), 60);
      const goal = order0.filter(i => d[i] > 14 && d[i] < 42 && occ[i] >= 0 && occ[i] !== l && S[i].hab > 0.35 && rugged[i] < 0.5 && dist2(S[i], S[o]) > 80 * 80 && !S[i].nbr.some(([j]) => occ[j] === l)); if (!goal.length) return;
      const g = rs.weighted(goal, i => (1.3 - pop[i] / 255) * S[i].hab), foe = occ[g], fromAt = where(o), toAt = where(g);
      const band = members(l).sort((a, b) => dist2(S[a], S[o]) - dist2(S[b], S[o])).slice(0, 2 + rs.int(3)); let force = 0; for (const i of band) { force += pop[i] * 0.7; pop[i] *= 0.3; }
      const seized = [g]; const want = 4 + rs.int(6); flip(g, l, 'war');
      for (let k = 0; k < seized.length && seized.length < want; k++) for (const [j, c] of S[seized[k]].nbr.slice().sort((a, b) => a[1] - b[1])) if (seized.length < want && c < 5 && occ[j] !== l) { seized.push(j); if (occ[j] >= 0) flip(j, l, 'war'); else { occ[j] = l; pop[j] = 20; dia[j].set(dia[o]); } }
      for (const i of seized) { pop[i] = Math.max(pop[i], Math.min(200, force / seized.length + 20)); sub[i] = sub[i]; dia[i].set(dia[o]); }
      meta[l].vig = Math.max(meta[l].vig, 0.6);
      say('migration', 8, [`Part of the ${people(l)} leave ${fromAt} and walk clear across the map. They stop at ${toAt}, and take it from the ${people(foe)}.`, `The ${people(foe)} wake to strangers at ${toAt}: ${people(l)} families with carts and cattle, a long way from their own country, and not going back.`, `Forty ${people(l)} clans, driven out by hunger or feuds, arrive at ${toAt} from ${fromAt}. The ${people(foe)} are given a choice of moving on or learning ${people(l)}.`], S[g].x, S[g].y, [l, foe], { type: 'site', id: g });
    }

    function dialects(t) {
      const nx = [];
      for (let i = 0; i < N; i++) {
        if (occ[i] < 0) { nx.push(null); continue; }
        let W = 0; const acc = [0, 0, 0, 0, 0];
        for (const [j, c] of S[i].nbr) if (occ[j] === occ[i]) { const w = Math.sqrt(pop[j] + 1) / 12 / (c * c); W += w; for (let k = 0; k < 5; k++) acc[k] += dia[j][k] * w; }
        const mix = 0.24 * (1 - Math.exp(-1.6 * W)), v = [];
        for (let k = 0; k < 5; k++) v.push((W ? dia[i][k] * (1 - mix) + acc[k] / W * mix : dia[i][k]) + gauss(rs) * 0.3);
        nx.push(v);
      }
      for (let i = 0; i < N; i++) if (nx[i]) dia[i].set(nx[i]);
      if (t % 3) return;
      for (const m of meta.slice()) {
        if (m.died != null || m.size < 6 || year - m.born < 200 || (empire && empire.lang === m.id && empire.rising)) continue;
        const ms = members(m.id), n = ms.length, D = (i, c) => { let s = 0; for (let k = 0; k < 5; k++) s += (dia[i][k] - c[k]) ** 2; return s; };
        const far = c => ms.reduce((b, i) => (D(i, c) > D(b, c) ? i : b), ms[0]);
        const mean = list => { const c = [0, 0, 0, 0, 0]; for (const i of list) for (let k = 0; k < 5; k++) c[k] += dia[i][k] / list.length; return c; };
        let c1 = dia[far(mean(ms))], c2 = dia[far(c1)], A = [], B = [];
        for (let it = 0; it < 5; it++) { A = []; B = []; for (const i of ms) (D(i, c1) <= D(i, c2) ? A : B).push(i); if (!A.length || !B.length) break; c1 = mean(A); c2 = mean(B); }
        if (A.length < 2 || B.length < 2) continue;
        let sep = 0; for (let k = 0; k < 5; k++) sep += (c1[k] - c2[k]) ** 2; sep = Math.sqrt(sep);
        const live = meta.filter(x => x.died == null).length;
        // people switch and trade languages more readily where there are many already, so small dialects must be further apart to count
        // and nobody can keep up with everyone in a country of a hundred settlements, so wide-spread speech comes apart sooner
        const need = 2.25 * (1 + 0.13 * Math.max(0, live - 6)) * (1 - 0.4 * clamp((n - 15) / 110, 0, 1)) * (Math.min(A.length, B.length) < 4 ? 1.35 : 1);
        if (sep < need) continue;
        // a village surrounded by the other dialect speaks the other dialect
        for (let it = 0; it < 3; it++) { const inB = new Set(B), a2 = [], b2 = []; for (const i of ms) { let w = inB.has(i) ? 0.5 : -0.5; for (const [j, c] of S[i].nbr) if (occ[j] === m.id) w += (inB.has(j) ? 1 : -1) / c; (w > 0 ? b2 : a2).push(i); } A = a2; B = b2; }
        if (A.length < 2 || B.length < 2) continue;
        const sum = a => a.reduce((x, i) => x + pop[i], 0); if (sum(A) < sum(B)) [A, B] = [B, A];
        if (empire && empire.lang === m.id && B.includes(empire.capital)) [A, B] = [B, A];
        split(m.id, B, A);
      }
    }
    // Their name for themselves is already somebody's. Peoples in that position end up known by where they live: first by the
    // side of the country they hold, then by their chief settlement, in their own words either way.
    function rename(d, a, sites, rest, plain) {
      const mean = (list, k) => list.reduce((t, i) => t + S[i][k], 0) / list.length, dx = mean(sites, 'x') - mean(rest, 'x'), dy = mean(sites, 'y') - mean(rest, 'y');
      const ew = dx > 0 ? 'east' : 'west', ns = dy > 0 ? 'south' : 'north', dirs = Math.abs(dx) > Math.abs(dy) ? [ew, ns] : [ns, ew], suf = { form: d.affixes.people, suffix: true }, tries = [];
      const towns = sites.filter(i => siteRec[i].form && !siteRec[i].lost).sort((x, y) => pop[y] - pop[x]).slice(0, 6);
      for (const c of dirs) tries.push([L.compound(d, [d.lex[c], suf]), `people of the ${c}`]);
      for (const i of towns) tries.push([L.compound(d, [{ form: siteRec[i].form }, suf]), `people of ${spokenAt(i)}`]);
      for (const c of dirs) tries.push([L.compound(d, [d.lex[c], { form: d.nameForm }]), `the ${c}ern ones of that name`]);
      const free = tries.filter(t => !meta.some(m => plain(m.name) === plain(L.spell(t[0])))), t = free.find(t => t[0].length <= 9) || free[0];
      if (t) { d.nameForm = t[0].slice(); d.name = cap(L.spell(t[0])); d.nameGloss = t[1]; }
      for (const base = d.name, q = dirs.map(cap).concat('New', 'Upper', 'Lower', 'Outer'); meta.some(m => plain(m.name) === plain(d.name)) && q.length;) d.name = `${q.shift()} ${base}`; // practically never needed
    }
    function split(a, sites, rest) {
      const id = langs.length, plain = n => n.normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase().replace(/[aeiou]/g, 'a').replace(/(.)\1/g, '$1');
      let d = null, clash = 1e9; // a people picks a name that is not already somebody else's
      for (let t = 0; t < 10 && clash > 0; t++) { const x = L.daughter(rl, langs[a], { id: id + t, year }), n = plain(x.name), k = meta.filter(m => { const o = plain(m.name); return o === n || o.slice(0, 4) === n.slice(0, 4); }).length; if (k < clash) { clash = k; d = x; } }
      d.id = id;
      if (meta.some(m => plain(m.name) === plain(d.name))) rename(d, a, sites, rest, plain);
      const at = centre(sites), far = where(at);
      const linked = sites.some(i => S[i].nbr.some(([j, c]) => c < 4 && occ[j] === a && !sites.includes(j)));
      register(d, a); meta[id].vig = meta[a].vig * 0.5 + gauss(rs) * 0.35; for (const i of sites) occ[i] = id;
      meta[id].size = sites.length; meta[a].size = rest.length;
      for (const rec of recs) { // the daughter keeps the names she lives beside
        if (rec.holder !== a || rec.lost || !rec.form) continue;
        if (rec.target.type === 'site') { if (occ[rec.target.id] === id) carry(rec, id, true); continue; }
        let wa = 0, wb = 0; fSites[rec.target.id].forEach((i, k) => { const v = pop[i] * fWeight[rec.target.id][k]; if (occ[i] === a) wa += v; else if (occ[i] === id) wb += v; });
        if (wb > wa) carry(rec, id, true);
      }
      const mt = rt.pick(['mother', 'hand', 'fire', 'water', 'two'].filter(has));
      say('split', 8, [
        `Around ${far}, people no longer follow what ${people(a)} visitors say. They call their own speech ${people(id)}.`,
        linked ? `${people(a)} has been fraying for centuries. By now the dialect of ${far} is a language of its own: ${people(id)}.` : `Cut off from their kin, the ${people(a)} of ${far} have gone their own way for so long that they are a separate people, the ${people(id)}.`,
        `A trader from the ${people(a)} heartland needs an interpreter at ${far}. The ${people(id)} still remember being the same people; their speech does not.`, `Children in ${far} laugh at the way ${people(a)} travellers talk. Their grandchildren will not understand them at all. The ${people(id)} are a people now.`], S[at].x, S[at].y, [id, a], { type: 'site', id: at });
    }

    // ============================================================ speech
    const TRADE = ['market', 'salt', 'iron', 'gold', 'horse', 'boat', 'fish', 'sheep', 'cow', 'five', 'four', 'three', 'new', 'field', 'road', 'ship', 'cat'].filter(has);
    const LORDS = ['fort', 'king', 'market', 'village', 'father', 'iron', 'horse', 'ford', 'sing', 'white', 'head', 'name', 'road', 'war', 'god', 'house', 'old'].filter(has);
    const LAND = ['oak', 'birch', 'pine', 'bear', 'wolf', 'marsh', 'river', 'hill', 'valley', 'peak', 'lake', 'bay', 'cape', 'ford', 'deer', 'eagle', 'stone', 'fish', 'forest', 'mountain', 'island'].filter(has);
    const lent = {};
    function borrow(to, from, pool, why) {
      const c = rl.pick(pool); if (!c || !langs[from].lex[c]) return;
      const before = langs[to].lex[c]; const old = before && before.root, oldForm = before && before.form.slice(), src = langs[from].lex[c].form.slice(), srcRoot = langs[from].lex[c].root;
      if (old === srcRoot) { // the cognate may still have wandered off and come home, but usually nobody swaps a word for itself
        const tr = meta[from].trail[c]; if (!(tr && tr.root === srcRoot && tr.path.some(p => isAncestor(p.langId, to) || isAncestor(to, p.langId))) || phon(src, oldForm) < 0.2) return;
      }
      const inner = langs[from].lex[c].partRoots;
      if (!L.borrow(rl, langs[to], langs[from], c, year)) return;
      if (inner) langs[to].lex[c].partRoots = inner.slice();
      const now = langs[to].lex[c], ft = meta[from].trail[c], path = (ft && ft.root === srcRoot ? ft.path : [{ langId: from, year: null, form: src }]).concat([{ langId: to, year, form: now.form.slice(), heard: src }]);
      meta[to].trail[c] = { root: now.root, path };
      loans.push({ year, to, from, concept: c, src, form: now.form.slice(), oldForm, path, why, kept: old === srcRoot });
      trackWords(to); recheck(to);
      const k = to + '<' + from; const rec = (lent[k] = lent[k] || { n: 0, last: -9999 }); rec.n++;
      if (year - rec.last > 700) { rec.last = year; const at = centre(members(to)); const now2 = L.spell(now.form, langs[to]), src2 = L.spell(src, langs[from]);
        say('loan', why === 'lords' ? 4.5 : 3, why === 'land' ? [`The ${people(to)} learn the ${people(from)} word for ‘${c}’, ${src2}, from the people who know the country best.${oldForm ? ` Their own ${L.spell(oldForm, langs[to])} falls out of use.` : ''}`, `New to this country, the ${people(to)} have started saying ${now2} for ‘${c}’, as the ${people(from)} do.`]
          : why === 'lords' ? [`To sound important, the ${people(to)} say ${now2} for ‘${c}’, copying ${src2} from their ${people(from)} masters.`, `The ${people(from)} brought their own word for ‘${c}’, ${src2}. The ${people(to)} make it ${now2}.`]
          : [`${people(from)} traders bring the word ${src2}, ‘${c}’, to the ${people(to)}, who say it ${now2}.`, `The ${people(to)} pick up ${now2} for ‘${c}’ at the ${people(from)} markets. ${oldForm ? `Grandparents still say ${L.spell(oldForm, langs[to])}.` : ''}`], S[at].x, S[at].y, [to, from]); }
    }
    function contacts() {
      const edge = {}, under = {};
      for (let i = 0; i < N; i++) { const a = occ[i]; if (a < 0) continue; for (const [j, c] of S[i].nbr) if (occ[j] >= 0 && occ[j] !== a && c < 6) { const k = a * 1000 + occ[j]; edge[k] = (edge[k] || 0) + 1 / c; } if (sub[i] >= 0 && sub[i] !== a && year - subYear[i] < 200) { const k = a * 1000 + sub[i]; under[k] = (under[k] || 0) + 1; } }
      for (const k in edge) { const a = Math.floor(k / 1000), b = k % 1000; if (!alive(a) || !alive(b)) continue; if (rl.chance(0.05 * Math.min(1, edge[k] / Math.sqrt(meta[a].size + 1)) * Math.exp(0.5 * (meta[b].vig - meta[a].vig)))) borrow(a, b, empire && empire.lang === b && LORDS.length ? LORDS : rl.chance(0.7) ? TRADE : LAND, empire && empire.lang === b ? 'lords' : 'trade'); }
      for (const k in under) { const a = Math.floor(k / 1000), b = k % 1000; const f = Math.min(1, under[k] / (meta[a].size + 1) * 2.5); if (rl.chance(0.09 * f)) borrow(a, b, LAND, 'land'); }
    }
    function speech() {
      for (const m of meta) {
        if (m.died != null) continue; const lang = langs[m.id];
        if (year >= m.nextLaw) {
          m.nextLaw = year + rl.range(105, 195) * (m.size < 4 ? 1.25 : 1);
          const before = lang.lex.river && lang.lex.river.form.slice(), ch = L.evolve(rl, lang, year);
          if (ch) {
            applyLaw(m.id, ch); trackWords(m.id);
            const ex = (ch.examples || []).filter(e => e.before && e.after && L.spell(e.before, lang) !== L.spell(e.after, lang)), e = ex.length && rt.pick(ex.slice(0, 4));
            if (e && m.size > 6) { const at = centre(members(m.id)), b = L.spell(e.before, lang), a = L.spell(e.after, lang); say('sound', 2 + rt.next() + (ch.examples.length > 3 ? 0.5 : 0), [`A change goes through ${m.spelling} like weather: ${b} ‘${e.concept}’ is now ${a} (${lowerFirst(ch.name)}). Nobody decides it, and few notice.`, `${m.spelling}, ${year}: ${b}, ‘${e.concept}’, comes out as ${a} in every household under forty. The law is “${lowerFirst(ch.name)}”.`, `The young ${m.spelling} no longer say ${b} for ‘${e.concept}’. They say ${a}, and every word built the same way has gone with it (${lowerFirst(ch.name)}).`, `In ${m.spelling} mouths ${b} ‘${e.concept}’ has turned into ${a}. It is a rule, not an accident: ${lowerFirst(ch.name)}.`], S[at].x, S[at].y, [m.id]); }
          }
        }
        if (year >= m.nextDrift) {
          m.nextDrift = year + rl.range(60, 200);
          const roots = {}; for (const c in lang.lex) roots[c] = lang.lex[c].root;
          const got = L.drift(rl, lang, year) || []; for (const g of got) { const e = lang.lex[g.concept]; if (e.parts && !e.partRoots) e.partRoots = e.parts.map(c => roots[c]); }
          trackWords(m.id); recheck(m.id);
          if (got.length && got[0].text && m.size > 4) { const at = centre(members(m.id)); say('word', 1.5 + rt.next() * 1.5, [`Among the ${m.spelling}: ${lowerFirst(curly(got[0].text))}${/[.!?]$/.test(got[0].text) ? '' : '.'}`], S[at].x, S[at].y, [m.id]); }
        }
      }
    }
    const curly = s => s.replace(/(^|[^\p{L}])'([^']+)'/gu, '$1‘$2’');
    const lowerFirst = s => s[0].toLowerCase() + s.slice(1);

    // ============================================================ the story, step by step
    function bookkeeping() {
      for (const m of meta) m.size = 0; for (let i = 0; i < N; i++) if (occ[i] >= 0) meta[occ[i]].size++;
      for (const m of meta) {
        if (m.died != null) continue; if (m.size > m.peak) m.peak = m.size;
        if (m.size || m.last == null) m.last = !m.size ? start : centre(members(m.id));
        else {
          m.died = year; const left = recs.filter(r => r.form && !r.lost && r.holder !== m.id && r.elements.some(e => e.langId === m.id)).length, kids = meta.filter(x => x.parentId === m.id).length, taker = occ[m.last];
          const s = S[m.last], tk = taker >= 0 ? people(taker) : null;
          say('death', 8.5, [
            `The last speaker of ${m.spelling} dies near ${where(m.last)}. ${tk ? `Her grandchildren answer her in ${tk}.` : 'There is nobody else for a day’s walk in any direction.'}`,
            `${m.spelling} falls silent after ${year - m.born} years. ${tk ? `Its last villages, near ${where(m.last)}, speak ${tk} now.` : `Its last village, near ${where(m.last)}, stands empty.`}`,
            `Near ${where(m.last)} the ${m.spelling} songs are still sung, by people who no longer know what the words mean. ${tk ? `They speak ${tk}.` : ''}`.trim(), `Two old men near ${where(m.last)} are the only ones left to quarrel in ${m.spelling}. When one dies, the other has nobody to talk to. The village speaks ${tk}.`].slice(0, tk ? 4 : 2), s.x, s.y, tk ? [m.id, taker] : [m.id], { type: 'site', id: m.last });
        }
      }
      for (const m of meta) for (const k in m.flips) { const f = m.flips[k]; if (year - f.from > 200) { delete m.flips[k]; continue; } if (f.n >= 9 && !f.told && !(empire && empire.lang === m.id) && year - f.from <= 200) { f.told = true; const at = centre(f.sites), v = +k; const left = members(v), high = left.length && left.reduce((a, i) => a + rugged[i], 0) / left.length > 0.42;
        say('conquest', 6, [`The ${m.spelling} push into ${people(v)} country and settle ${where(at)}.${high ? ` The ${people(v)} fall back to the high ground.` : ''}`, `${numCap(f.n)} ${people(v)} settlements have gone over to ${m.spelling} in ${year - f.from > 37 ? numWord(Math.round((year - f.from) / 25)) + ' generations' : 'a single generation'}. ${high ? `What is left of the ${people(v)} is up in the hills.` : `The latest is ${where(f.sites[f.sites.length - 1])}.`}`], S[at].x, S[at].y, [m.id, v]); } }
      // milestones
      for (const id of milestone) if (!reached.has(id)) { const f = F[id], i = fSites[id].find(x => occ[x] >= 0); if (i != null && featRec[id].form) { reached.add(id); const nm = nameOfF(id), l = featRec[id].holder, g = featRec[id].layers[0].gloss; if (year < 25) continue;
        const says = `${nm}, ‘${g}’`;
        say('spread', 5 + f.size, f.kind === 'river' ? [`${people(l)} families reach a new river and call it ${says}.`, `The first fires are lit beside the river that the ${people(l)} call ${says}.`, `Following the water, the ${people(l)} come down into the valley of ${says}.`] : f.kind === 'mountain' ? [`The ${people(l)} come up against a wall of mountains, and name it ${says}.`, `Hunters follow the game up into a mountain country. They call it ${says}.`] : f.kind === 'island' ? [`Boats land on an island no one has stood on before. The ${people(l)} call it ${says}.`] : [`The ${people(l)} find a lake and settle its shore. Its name is ${says}.`], f.x, f.y, [l], { type: 'feature', id }); } }
      if (!firstCity) { const i = order0.find(i => pop[i] > 205); if (i != null) { firstCity = true; say('city', 5, [`${cap(where(i))}, has grown too big for everyone to know each other. The ${people(occ[i])} have built the first town.`.replace(/^([^,]*), has/, '$1 has')], S[i].x, S[i].y, [occ[i]], { type: 'site', id: i }); } }
      if (!settledAll && order0.filter(i => occ[i] >= 0).length > N * 0.9) { settledAll = true; const at = order0.filter(i => occ[i] >= 0 && pop[i] < 40).pop() || start; say('spread', 7, [`There is no empty country left. From now on, every people that moves must move someone else.`], S[at].x, S[at].y, []); }
    }

    // --- run
    for (let t = 0; t < steps; t++) {
      year = t * step;
      if (t) { shocks(); growth(); conflict(); doEmpire(); trek(); }
      bookkeeping();
      if (t) { dialects(t); speech(); contacts(); }
      updateNames(t);
      if (t === 0) { const nm = spokenAt(start); say('origin', 10, [`A few families stop walking beside ${S[start].river != null ? 'a river' : S[start].coastal ? 'the sea' : 'a spring'} in ${quarter(S[start].x, S[start].y)}. They call themselves the ${people(0)}. Theirs is the only speech there is.`], S[start].x, S[start].y, [0], { type: 'site', id: start }); }
      occOut.push(occ.slice()); popOut.push(Uint8Array.from(pop, p => Math.round(p)));
      if (opts.onProgress && t % 8 === 0) opts.onProgress(t / (steps - 1));
    }
    year = years;

    // --- hand over
    const shared = {}; for (const [t, wt] of [[steps - 1, 5], [Math.floor(steps * 0.8), 1], [Math.floor(steps * 0.6), 1], [Math.floor(steps * 0.4), 1]]) for (const s of S) for (const [j] of s.nbr) { const a = occOut[t][s.id], b = occOut[t][j]; if (a >= 0 && b > a) shared[a + ',' + b] = (shared[a + ',' + b] || 0) + wt; }
    hues(meta, Object.keys(shared).map(k => k.split(',').map(Number).concat(shared[k])), R.fork('hues'));
    const languages = meta.map(m => ({ id: m.id, parentId: m.parentId, name: m.name, spelling: m.spelling, born: m.born, died: m.died, hue: m.hue, depth: m.depth, peak: m.peak, order: langs[m.id].order, stress: langs[m.id].stress, nameForm: langs[m.id].nameForm || null, nameGloss: langs[m.id].nameGloss || null, birthStress: m.birthStress, changes: langs[m.id].changes.filter(c => c.year >= m.born || m.parentId == null), words: m.words }));
    const names = recs.filter(r => r.layers.length).map(r => ({ target: r.target, layers: r.layers, carriers: r.carriers, state: { holder: r.holder, lost: r.lost, since: r.since, folk: r.folk || null } }));
    nameEvents(names, events, languages, world, rt);
    const history = { years, step, steps, start: { site: start, langId: 0 }, languages, occ: occOut, pop: popOut, names, events: [], wonders: [] };
    history.wonders = findWonders({ history, world, langs, meta, loans, rng: R.fork('wonders') });
    history.events = chooseEvents(events);
    return structuredClone(history);
  }

  const numCap = n => ({ 9: 'Nine', 10: 'Ten', 11: 'Eleven', 12: 'Twelve' }[n] || String(n));

  // Hue: walk the family tree so that relatives sit side by side on the colour circle. Living languages get the wide gaps, wider
  // the longer ago two neighbours parted; dead ones are fitted in between. Siblings may be walked in any order without breaking
  // up a family, so we choose the order that keeps languages sharing a border apart.
  function hues(meta, border, rng) {
    const kids = {}; for (const m of meta) if (m.parentId != null) (kids[m.parentId] = kids[m.parentId] || []).push(m.id);
    const chain = m => { const c = []; for (let x = m; x != null; x = meta[x].parentId) c.push(x); return c; };
    const parted = (a, b) => { const ca = chain(a), cb = chain(b), k = ca.find(x => cb.includes(x)), birth = c => { const i = c.indexOf(k); return i > 0 ? meta[c[i - 1]].born : Infinity; }; return Math.min(birth(ca), birth(cb), 6000); };
    const parts = meta.map(a => meta.map(b => parted(a.id, b.id)));
    function layout(order) {
      const seq = []; (function walk(m) { const ks = order[m] || [], at = Math.floor(ks.length / 2); ks.slice(0, at).forEach(walk); seq.push(m); ks.slice(at).forEach(walk); })(0);
      const h = [], w = seq.map((m, i) => { const n = seq[(i + 1) % seq.length], both = (meta[m].died == null ? 0.5 : 0.12) + (meta[n].died == null ? 0.5 : 0.12); return both * (0.75 + 0.75 * (6000 - parts[m][n]) / 6000); });
      const total = w.reduce((a, b) => a + b, 0) || 1; let x = 0; seq.forEach((m, i) => { h[m] = 360 * x / total; x += w[i]; }); return h;
    }
    const cost = h => { let c = 0; for (const [a, b, n] of border) { let d = Math.abs(h[a] - h[b]); d = Math.min(d, 360 - d); c += Math.sqrt(n) * Math.exp(-d / 28); } return c; };
    let best = kids, h = layout(kids), bc = cost(h); const ps = Object.keys(kids).filter(k => kids[k].length > 1);
    for (let t = 0; t < 500 && ps.length; t++) { const o = { ...best }, k = rng.pick(ps); o[k] = rng.shuffle(o[k]); const h2 = layout(o), c = cost(h2); if (c < bc) { bc = c; best = o; h = h2; } }
    const spin = rng.range(0, 360); for (const m of meta) m.hue = Math.round(((h[m.id] + spin) % 360) * 10) / 10;
  }

  // Chronicle entries for the most telling changes of name, read off the finished records.
  function nameEvents(names, events, languages, world, rt) {
    const P = id => languages[id].spelling;
    for (const n of names) {
      const f = n.target.type === 'feature' ? world.features[n.target.id] : null, s = f || world.sites[n.target.id], big = f ? f.size : 0.15;
      const thing = f ? { river: 'river', mountain: 'mountain range', peak: 'peak', lake: 'lake', bay: 'bay', island: 'island', cape: 'cape', forest: 'forest', marsh: 'marsh', desert: 'desert', plain: 'plain' }[f.kind] : 'settlement';
      n.layers.forEach((l, k) => {
        const p = n.layers[k - 1]; let v = null, w = 0;
        if (l.event === 'extended') { w = 2.5 + 2 * big; v = [`The ${thing} called ${p.spelling} becomes ${l.spelling}. The ${P(l.langId)} have added their own word for ‘${l.parts.at(-1).concept}’, in case anyone should wonder.`, `“${p.spelling} what?” The ${P(l.langId)} now say ${l.spelling}, with their word for ‘${l.parts.at(-1).concept}’ on the end.`]; }
        else if (l.event === 'reinterpreted') { w = 3.6 + 1.5 * big; v = [`${P(l.langId)} speakers decide that the ${thing} ${p.spelling} must be named for ‘${l.gloss.replace(/^the /, '')}’. It is not, but from now on it is ${l.spelling === p.spelling ? 'taught that way' : l.spelling}.`, `Nobody remembers why the ${thing} is called ${p.spelling}. ‘${cap(l.gloss)}’, say the ${P(l.langId)}, who can hear it plainly.`]; }
        else if (l.event === 'adopted' && f && big > 0.45 && l.langId !== p.langId) { w = 2.3 + 2 * big; v = [`The ${P(l.langId)} ask the ${P(p.langId)} what the ${thing} is called, and go away saying ${l.spelling}.`, `The ${thing} ${p.spelling} has new people beside it. They keep the name${l.spelling === p.spelling ? '' : `, as ${l.spelling}`}, and lose what it meant.`].slice(0, p.gloss ? 2 : 1); }
        else if (l.event === 'renamed' && f && big > 0.4) { w = 2.2 + 2 * big; v = l.translated ? [`The ${P(l.langId)} translate the name of the ${thing} ${p.spelling} into their own speech: ${l.spelling}, ‘${l.gloss}’.`] : [`No one says ${p.spelling} any more. The ${P(l.langId)} call the ${thing} ${l.spelling}, ‘${l.gloss}’.`]; }
        if (v) events.push({ year: l.year, kind: 'name', text: rt.pick(v), x: s.x, y: s.y, langs: [...new Set([l.langId, p.langId])], target: n.target, w: w + rt.next() });
      });
    }
  }
  function chooseEvents(events) {
    const quota = { name: 30, sound: 15, word: 14, loan: 14, conquest: 16, spread: 13 }, used = {}, seen = new Set(), out = [], best = events.slice().sort((a, b) => b.w - a.w), when = {};
    const take = e => { seen.add(e); used[e.kind] = (used[e.kind] || 0) + 1; out.push(e); };
    // first make sure no stretch of 250 years goes by in silence, then add the most important of the rest
    for (const e of best) { const c = Math.floor(e.year / 250); if ((when[c] || 0) < 3 && (used[e.kind] || 0) < (quota[e.kind] || 99)) { when[c] = (when[c] || 0) + 1; take(e); } }
    for (const e of best) if (!seen.has(e) && out.length < 145 && (used[e.kind] || 0) < (quota[e.kind] || 99)) take(e);
    return out.sort((a, b) => a.year - b.year).map(({ w, ...e }) => e);
  }

  // ================================================================ wonders: read the true records and report what is remarkable
  function findWonders({ history, world, langs, meta, loans, rng }) {
    const L = SUB.lang, end = history.years, out = [], P = id => meta[id].spelling, pick = a => rng.pick(a);
    const sp = (f, l) => L.spell(f, langs[l]), dead = id => meta[id].died != null, living = meta.filter(m => !dead(m.id));
    const anc = (a, b) => { for (let x = b; x != null; x = meta[x].parentId) if (x === a) return true; return false; };
    const kin = (a, b) => anc(a, b) || anc(b, a);
    const N1 = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'], num = n => N1[n] || String(n);
    const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
    const NOUN = { river: 'river', mountain: 'mountain range', peak: 'peak', lake: 'lake', bay: 'bay', island: 'island', cape: 'cape', forest: 'forest', marsh: 'marsh', desert: 'desert', plain: 'plain' };
    const thing = r => (r.target.type === 'site' ? 'settlement' : NOUN[world.features[r.target.id].kind]);
    const size = r => (r.target.type === 'site' ? 0.12 : world.features[r.target.id].size);
    const LOOK = { cross: 'crossing', meet: 'meeting', sing: 'singing', burn: 'burning' };
    const gl = c => LOOK[c] || c, means = ps => ps.map(p => gl(p.concept)).join(' ');
    const add = (kind, score, year, title, text, target, more) => out.push({ year, kind, title, text, target, score, ...more });

    // lives: each run of layers from a coining to the next loss or replacement
    const lives = [];
    for (const r of history.names) {
      let cur = null;
      r.layers.forEach((l, k) => { if (l.event === 'coined' || l.event === 'renamed') { cur = { r, first: l, layers: [], from: l.year, to: end, alive: true }; lives.push(cur); } cur.layers.push(l); if (l.event === 'forgotten') { cur.to = l.year; cur.alive = false; } const nx = r.layers[k + 1]; if (nx && nx.event === 'renamed') { cur.to = nx.year; cur.alive = false; } });
    }
    for (const v of lives) {
      v.last = v.layers[v.layers.length - 1]; v.name = v.last.spelling; v.carriers = [v.first.langId];
      for (const c of v.r.carriers) if (c.year >= v.from && c.year < v.to && c.langId !== v.carriers[v.carriers.length - 1] && !(c.year === v.from && c.langId !== v.first.langId && !c.bySplit)) v.carriers.push(c.langId);
      v.holder = v.carriers[v.carriers.length - 1];
    }
    const now = lives.filter(v => v.alive);
    const steps = v => { const s = []; for (const l of v.layers) if (!s.length || s[s.length - 1] !== l.spelling) s.push(l.spelling); return s; };
    const journey = v => { const s = steps(v); if (s.length <= 4) return s.join(' > '); const n = s.length; return [s[0], s[Math.floor(n / 3)], s[Math.floor(2 * n / 3)], s[n - 1]].filter((x, i, a) => x !== a[i - 1]).join(' > '); };

    // 1. the same thing said twice
    for (const v of lives) {
      const ps = v.last.parts, groups = {}; for (const p of ps) { const c = p.concept; if (CLASS[c]) (groups[c] = groups[c] || []).push(p); }
      const g = Object.values(groups).filter(a => a.length > 1 && new Set(a.map(p => p.year)).size > 1).sort((a, b) => b.length - a.length)[0]; if (!g) continue;
      const exact = new Set(g.map(p => p.concept)).size === 1, ls = new Set(g.map(p => p.langId)).size, ex = v.layers.filter(l => l.event === 'extended'), lastEx = ex[ex.length - 1]; if (!lastEx) continue;
      const says = g.map(p => `${p.spelling} is ${P(p.langId)} for ‘${p.concept}’`), what = v.r.target.type === 'site' ? cap(thing(v.r)) : cap(thing(v.r));
      const title = means(ps).split(' ').map(cap).join(' ');
      const story = g.length > 2 ? (ls === g.length ? `Each new people took the name for a mere sound and explained it again.` : `Each time, the older word had become a mere sound, and somebody explained it again.`) : ls > 1 ? pick([`By ${lastEx.year} the ${P(g[1].langId)} no longer knew that the name already said so, and said so again.`, `Those who came later heard only a name, and in ${lastEx.year} added the word they thought was missing.`, `The ${P(lastEx.langId)} who added the last piece in ${lastEx.year} were being helpful.`, `Ask in ${lastEx.year} what kind of thing it is, and the ${P(lastEx.langId)} will tell you in their own word. The rest of the name had been saying so all along.`]) : `The ${P(g[1].langId)} had forgotten their own old word, and in ${lastEx.year} they added the new one.`;
      add('tautology', 58 + 12 * (g.length - 2) + 16 * size(v.r) + (exact ? 6 : 0) + (ls > 1 ? 5 : 0) + (v.alive ? 5 : -10), lastEx.year, title, `The ${thing(v.r)} ${v.name} says the same thing ${g.length === 2 ? 'twice' : num(g.length) + ' times'}: ${list(says)}. ${story}`, v.r.target);
    }

    // 2. longest-lived, and 3. names that saw several languages die
    const byAge = lives.slice().sort((a, b) => (b.to - b.from) - (a.to - a.from) || b.carriers.length - a.carriers.length || size(b.r) - size(a.r)), used = new Set();
    for (const v of byAge.slice(0, 2)) {
      const age = v.to - v.from; used.add(v);
      add('oldest', 60 + 25 * (age / end) + 8 * size(v.r), v.from, v === byAge[0] ? 'The oldest name on the map' : `${age} years of ${v.name}`, `${v === byAge[0] ? `In the year ${v.from} someone called the ${thing(v.r)} ${v.first.spelling}, ‘${v.first.gloss}’.` : `The ${P(v.first.langId)} of the year ${v.from} said ${v.first.spelling}, ‘${v.first.gloss}’, for the ${thing(v.r)} ${v.alive ? 'now' : 'later'} called ${v.name}.`} ${v.alive ? `It has been in use ever since` : `It stayed in use until ${v.to}`}, passed from mouth to mouth for ${age} years: ${journey(v)}.${v.last.gloss ? '' : ' Its meaning went long ago.'}`, v.r.target);
    }
    for (const v of lives) {
      const cs = [...new Set(v.carriers)], gone = cs.filter(c => dead(c) && meta[c].died <= v.to); if (gone.length < 3 || used.has(v)) continue;
      const nmd = `The ${thing(v.r)} ${v.name}`, dl = list(gone.map(P)), hold = v.alive ? (dead(v.holder) ? 'It is still in use' : `The ${P(v.holder)} still use it`) : `It was given up only in ${v.to}`;
      const body = pick([`${nmd} was named by the ${P(v.first.langId)} in ${v.from}. Since then ${num(gone.length)} of the languages that carried the name have died: ${dl}. ${hold}, worn from ${v.first.spelling} to ${v.name}.`, `${dl} are all dead languages. The speakers of each, in their time, called this ${thing(v.r)} by some form of the name the ${P(v.first.langId)} gave it in ${v.from}: ${journey(v)}. ${hold}.`]);
      add('survivor', 50 + 7 * gone.length + 14 * size(v.r) + (v.alive ? 5 : 0), v.from, pick([`${v.name} outlived them all`, `${cap(num(gone.length))} dead languages, one name`]), body, v.r.target);
    }

    // 4. one word, two languages, nothing left in common
    const cog = [];
    for (let i = 0; i < living.length; i++) for (let j = i + 1; j < living.length; j++) for (const c of Object.keys(meta[0].words)) {
      const a = langs[living[i].id].lex[c], b = langs[living[j].id].lex[c], o = meta[0].words[c][0][1]; if (!a || !b || a.root !== b.root || a.root !== langs[0].firstRoots[c] || a.origin !== 'inherited' || b.origin !== 'inherited') continue;
      const d = phon(a.form, b.form); if (d > 0.6 && a.form.length > 1 && b.form.length > 1) cog.push({ c, a: living[i].id, b: living[j].id, fa: a.form, fb: b.form, o, d });
    }
    const seenC = new Set();
    for (const x of cog.sort((p, q) => q.d - p.d)) {
      if (seenC.has(x.c) || seenC.has(x.a + ',' + x.b)) continue; seenC.add(x.c); seenC.add(x.a + ',' + x.b); if (seenC.size > 6) break;
      const laws = (l, f) => { let n = 0; for (let y = l; y != null; y = meta[y].parentId) for (const w of meta[y].words[x.c] || []) n++; return n; };
      const A = sp(x.fa, x.a), B = sp(x.fb, x.b), O = sp(x.o, 0);
      add('cognates', 48 + 36 * x.d, end, `${cap(A)} and ${cap(B)} are the same word`, pick([`The ${P(x.a)} say ${A} for ‘${x.c}’ and the ${P(x.b)} say ${B}. No one would guess it, but both are the first people's word ${O}, handed down without a break and changed one sound at a time.`, `‘${cap(x.c)}’ was once ${O} everywhere. Generation by generation it became ${A} in ${P(x.a)} and ${B} in ${P(x.b)}, and nobody ever noticed it changing.`]).replace("people's", 'people’s'), siteOf(x.a), { langs: [x.a, x.b] });
    }
    function siteOf(l) { return { type: 'site', id: meta[l].last }; }

    // 5. chance: unrelated words that sound alike
    const chance = [];
    for (let i = 0; i < living.length; i++) for (let j = i + 1; j < living.length; j++) {
      const A = langs[living[i].id], B = langs[living[j].id], touching = border(living[i].id, living[j].id);
      for (const c of L.CONCEPTS) { const a = A.lex[c]; if (!a || a.form.length < 3 || a.parts) continue; const b = B.lex[c];
        if (b && !b.parts && a.root !== b.root && a.origin !== 'loan' && b.origin !== 'loan') { const d = phon(a.form, b.form); if (d < 0.13) chance.push({ same: true, d, c, e: c, a: A.id, b: B.id, fa: a.form, fb: b.form, s: 82 - 100 * d + (a.form.length - 3) * 5 }); }
        if (touching && a.form.length > 3) for (const e of L.CONCEPTS) { if (e === c) continue; const q = B.lex[e]; if (!q || q.root === a.root || q.form.length !== a.form.length || !same(q.form, a.form) || q.parts) continue; const other = B.lex[c]; if (other.root === q.root || (A.lex[e] && A.lex[e].root === a.root)) continue; chance.push({ same: false, d: 0, c, e, a: A.id, b: B.id, fa: a.form, fb: q.form, s: 50 + a.form.length * 3 + oddity(c, e) }); }
      }
    }
    function border(a, b) { const o = history.occ[history.occ.length - 1]; return world.sites.some(s => o[s.id] === a && s.nbr.some(([j]) => o[j] === b)); }
    function oddity(a, b) { const live = 'wolf bear king mother father fish cow snake bee person child brother bone blood tongue mouth nose'.split(' '); return (live.includes(a) ? 7 : 0) + (live.includes(b) ? 7 : 0); }
    for (const x of topBy(chance, x => x.s, x => (x.same ? 's' : 'd') + x.a, 5)) {
      const A = sp(x.fa, x.a), B = sp(x.fb, x.b);
      if (x.same) add('chance', x.s, end, `Pure coincidence: ${A}${A === B ? '' : ' and ' + B}`, `‘${cap(x.c)}’ is ${A} in ${P(x.a)} and ${B} in ${P(x.b)}. Any traveller would swear the words are related. They are not: the two go back to different words, and simply ended up in the same place.`, siteOf(x.a), { langs: [x.a, x.b] });
      else add('falsefriend', x.s, end, `Careful with ${A}`, `In ${P(x.a)}, ${A} means ‘${gl(x.c)}’. Across the border in ${P(x.b)}, ${A} means ‘${gl(x.e)}’. The words have separate histories and one sound.`, siteOf(x.a), { langs: [x.a, x.b] });
    }

    // 6. folk etymologies, and translations of a mistake
    const QUAL = new Set('big small long cold warm high white black red green wet dry deep fast old north south east west stony salt windy one two three four five'.split(' '));
    const OPP = [['big', 'small'], ['warm', 'cold'], ['white', 'black'], ['wet', 'dry'], ['north', 'south'], ['east', 'west'], ['fire', 'water'], ['sun', 'moon'], ['mountain', 'plain'], ['river', 'desert'], ['mother', 'father'], ['sea', 'mountain']];
    for (const v of lives) v.layers.forEach((l, k) => {
      if (l.event !== 'reinterpreted' || l.parts.map(p => p.concept).join() === l.understood.map(p => p.concept).join()) return; const before = v.layers[k - 1], bel = l.understood.map(u => u.concept), tr = l.parts.map(p => p.concept), opp = OPP.find(([a, b]) => (bel.includes(a) && tr.includes(b)) || (bel.includes(b) && tr.includes(a)));
      const fun = 'wolf bear cow king snake bee fish nose tongue bone blood mother father brother child apple bird eagle tooth ear'.split(' ').filter(c => bel.includes(c)).length, still = v.alive && v.layers.slice(k + 1).every(x => x.event === 'shifted' || x.event === 'worn');
      add('folk', 50 + 12 * size(v.r) + (opp ? 14 : 0) + 6 * Math.min(2, fun) + (still ? 8 : 0) + 6 * Math.min(1, (l.year - v.from) / 2500) - 30 * phon(before.form, l.form), l.year, opp ? `Not ${bel.find(c => opp.includes(c))} but ${tr.find(c => opp.includes(c))}` : QUAL.has(bel[0]) ? `What ${l.spelling} does not mean` : pick([`There ${/^(?:cow|bear|wolf|king|snake|bee|bird|eagle|horse|deer)$/.test(bel[0]) ? 'was never ' + (bel[0] === 'eagle' ? 'an ' : 'a ') + bel[0] + ' at ' + l.spelling : 'is no ' + gl(bel[0]) + ' in ' + l.spelling}`, `What ${l.spelling} does not mean`]),
        `The ${P(l.langId)} will tell you that the ${thing(v.r)} ${l.spelling} means ‘${l.gloss}’. It does not. The ${P(l.parts[0].langId)} named it ${v.first.spelling}, ‘${v.first.gloss}’, in ${v.from}. By ${l.year} that was forgotten, the name had become ${before.spelling}, and ${pick(['people heard in it the nearest words they knew', 'someone found a meaning for it that fitted the sound'])}.`, v.r.target);
    });
    const settled = a => a.map(c => (['place', 'village', 'house', 'field'].includes(c) ? 'S' : c)).join(); // taking one word for a settlement for another is hardly a mistake
    for (const v of lives) if (v.first.mistaken) { const r = v.r, k = r.layers.indexOf(v.first), p = r.layers[k - 1]; if (settled(v.first.parts.map(p => p.concept)) === settled(p.parts.map(p => p.concept))) continue; const tellers = r.carriers.filter(c => c.year < v.first.year).pop(), teller = tellers ? tellers.langId : p.langId; add('mistranslation', 88 + 8 * size(r), v.first.year, pick(['A faithful translation of a mistake', `${v.first.spelling}, translated from an error`, `They asked, and were told wrong`]), rng.chance(0.5) ? `${v.first.spelling} means ‘${v.first.gloss}’, because that is what the ${P(teller)} told the ${P(v.first.langId)} their name for this ${thing(r)}, ${p.spelling}, meant. They believed it themselves. In fact ${p.spelling} began as ‘${means(p.parts)}’, and the error has now been carried over into a second language.` : `When the ${P(v.first.langId)} reached the ${thing(r)} ${p.spelling}, they asked what it meant and were told ‘${v.first.gloss}’. So they called it ${v.first.spelling}, which says exactly that. But the ${P(teller)} had it wrong: the name was really made from ‘${means(p.parts)}’.`, r.target); }

    // 7. all that is left of a language
    for (const m of meta) {
      if (!dead(m.id) || living.some(x => anc(m.id, x.id))) continue;
      const left = now.filter(v => v.last.parts.some(p => p.langId === m.id)); if (!left.length || left.length > 4) continue;
      const kept = living.filter(x => Object.entries(langs[x.id].lex).some(([c, e]) => e.from === m.id || (x.trail[c] && x.trail[c].root === e.root && x.trail[c].path.some(p => p.langId === m.id)))); left.sort((a, b) => size(b.r) - size(a.r));
      const v = left[0], own = v.last.parts.filter(p => p.langId === m.id), one = left.length === 1;
      add('last-trace', (one ? 84 : 72) + 8 * size(v.r) + (kept.length ? -6 : 4) - 3 * left.length + Math.min(6, m.peak / 15), m.died, one ? `All that is left of ${m.spelling}` : `${cap(num(left.length))} names are left of ${m.spelling}`,
        `${m.spelling} was once spoken in ${m.peak} settlement${m.peak > 1 ? 's' : ''}. It died out in ${m.died} and left no living descendant. ${kept.length ? `A few of its words live on as loans in ${list(kept.slice(0, 3).map(x => x.spelling))}, but on the map` : pick(['No living language borrowed so much as a word from it, but on the map', 'None of its neighbours kept a single word of it. On the map'])} ${one ? 'a single name survives' : `${num(left.length)} names survive`}: ${one ? `the ${thing(v.r)} ${v.name}, from ${list(own.map(p => `${p.spelling} ‘${gl(p.concept)}’`))}` : list(left.map(x => x.name))}.`, v.r.target, { langs: [m.id] });
    }

    // 8. words that were lent, and came home
    // Home means home: the borrowers must be the lenders themselves, or have split from them after the lenders already had the word.
    function owned(a, c, lent, to) {
      if (a.langId === to) return true; if (!anc(a.langId, to)) return false;
      let child = to; while (meta[child].parentId !== a.langId) child = meta[child].parentId;
      const w = (meta[a.langId].words[c] || []).filter(e => e[0] <= lent); if (!w.length) return false;
      let k = w.length - 1; while (k > 0 && w[k - 1][2] === w[k][2] && w[k - 1][3] === w[k][3] && phon(w[k - 1][1], w[k][1]) < 0.5) k--;
      return Math.max(w[k][0], a.year || 0) <= meta[child].born;
    }
    for (const x of loans) {
      const n = x.path.length; for (let i = 0; i < n - 2; i++) {
        if (!kin(x.path[i].langId, x.to) || x.path.slice(i + 1, n - 1).every(p => kin(p.langId, x.to)) || x.year - x.path[i + 1].year < 100 || !owned(x.path[i], x.concept, x.path[i + 1].year, x.to)) continue;
        const a = x.path[i], mid = x.path.slice(i + 1, n - 1); const inherits = x.from !== mid[mid.length - 1].langId; add('boomerang', 72 + 28 * phon(a.form, x.form), x.year, `The word that came home`, `The ${P(a.langId)} had a word ${sp(a.form, a.langId)}, ‘${x.concept}’. ${mid.map(p => `The ${P(p.langId)} borrowed it${p.year ? ' in ' + p.year : ''} as ${sp(p.form, p.langId)}`).join('. ')}${inherits ? `, and it came down to their descendants the ${P(x.from)}` : ''}. ${x.kept ? `The ${P(x.to)}${a.langId === x.to ? '' : `, who are descended from the ${P(a.langId)},`} had been saying their own ${sp(x.oldForm, x.to)} all along. In ${x.year} they dropped it for the ${P(x.from)} word, ${sp(x.form, x.to)}, not knowing that the two were one.` : `${a.langId === x.to ? 'Its owners stopped using it' : `The ${P(x.to)}, who are descended from the ${P(a.langId)}, lost it`}. In ${x.year} they took it back from the ${P(x.from)} as ${sp(x.form, x.to)}, thinking it foreign.`}`, siteOf(x.to), { langs: [x.to, x.from] }); break;
      }
    }

    // 9. a town that remembers what its river forgot
    const byF = {}; for (const v of lives) if (v.r.target.type === 'feature') (byF[v.r.target.id] = byF[v.r.target.id] || []).push(v);
    for (const v of lives) {
      const f = v.first.namedAfter; if (!f || !v.alive) continue; const cur = byF[f.id][byF[f.id].length - 1]; if (cur.from <= v.from) continue;
      const old = byF[f.id].filter(x => x.from <= v.from).pop(), k = thing(cur.r), oldName = v.first.namedAfter.spelling;
      add('fossil', 74 + 14 * size(cur.r) + Math.min(6, (end - v.from) / 700), cur.from, `${v.name} remembers`, `In ${v.from} the ${k} was called ${oldName}. That name, in one form or another, lasted until ${old.to}. ${cur.alive ? `Now it is ${cur.name}` : 'Now it has no name at all'}, and nobody beside it knows it was ever anything else. But the ${thing(v.r)} ${v.name} was named after it that same year, as ${v.first.spelling}, and still has the old name inside it.`, v.r.target);
    }

    // 10. a word extinct in every mouth, alive in a name
    const liveRoots = new Set(); for (const m of living) for (const e of Object.values(langs[m.id].lex)) { liveRoots.add(e.root); for (const x of e.partRoots || []) liveRoots.add(x); }
    const lostWords = []; for (const v of now) for (const p of v.last.parts) if (!p.suffix && !liveRoots.has(p.root)) lostWords.push({ v, p, n: 0 });
    const cnt = {}; for (const x of lostWords) cnt[x.p.root] = (cnt[x.p.root] || 0) + 1;
    for (const x of topBy(lostWords, x => (Object.values(langs[0].firstRoots).includes(x.p.root) ? 12 : 0) + 10 * size(x.v.r) - 5 * cnt[x.p.root] + (end - x.p.year) / 600, x => x.p.root, 4)) {
      const { v, p } = x, n = cnt[p.root], proto = Object.values(langs[0].firstRoots).includes(p.root), alone = v.last.parts.length === 1;
      add('fossil-word', 58 + (proto ? 10 : 0) + 10 * size(v.r) + (n === 1 ? 8 : 0), p.year, `The last of ${p.spelling}`, `${proto && p.langId === 0 ? 'The first people' : `The ${P(p.langId)}`} said ${p.spelling} for ‘${gl(p.concept)}’. Today no living language uses the word for anything. ${n === 1 ? 'It survives in one place only' : `It survives in ${num(n)} place names`}${n === 1 ? ': ' : ', among them '}the ${thing(v.r)} ${v.name}, ${alone ? 'which is that word and nothing else' : p.year > v.from ? `already an old name when the word was added to it in ${p.year}` : `named ${v.first.spelling}, ‘${v.first.gloss}’, in ${v.from}`}.`, v.r.target);
    }

    // 11. twins: the same name given twice, now unrecognisable
    const sig = {}; for (const v of now) { const k = v.last.parts.map(p => p.root + ':' + p.concept + (p.suffix ? '+' : '')).join('/'); if (v.last.form.length > 2) (sig[k] = sig[k] || []).push(v); }
    const tw = []; for (const k in sig) { const g = sig[k]; if (g.length > 40) continue; for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { if (g[i].first.gloss !== g[j].first.gloss || phon(g[i].first.form, g[j].first.form) > 0.28) continue; const d = phon(g[i].last.form, g[j].last.form); if (d > 0.45 && g[i].last.langId !== g[j].last.langId) tw.push({ a: g[i], b: g[j], d, s: 50 * d + 12 * (size(g[i].r) + size(g[j].r)) + (g[i].last.parts.length > 1 ? 6 : 0) + (g[i].r.target.type === g[j].r.target.type ? 6 : 0) }); } }
    for (const x of topBy(tw, x => x.s, x => x.a.r.target.type + x.a.r.target.id, 3)) { const { a, b } = x, A = thing(a.r), B = thing(b.r);
      add('twins', 34 + x.s, Math.max(a.from, b.from), `${a.name} and ${b.name}`, `The ${A} ${a.name} and the ${B} ${b.name} have the same name. Both were first called ‘${a.first.gloss}’, in the same words${a.first.spelling === b.first.spelling ? ` and with the same sound, ${a.first.spelling}` : `: ${a.first.spelling} in ${a.from}, ${b.first.spelling} in ${b.from}`}. Since then ${P(a.last.langId)} and ${P(b.last.langId)} mouths have pulled them apart.`, a.r.target, { other: b.r.target }); }

    // 12. rubbed away
    for (const v of topBy(now.filter(v => v.first.form.length - v.last.form.length >= 4 && v.last.form.length <= 4), v => v.first.form.length - v.last.form.length + 3 * size(v.r), v => v.name, 2)) add('worn', 44 + 4 * (v.first.form.length - v.last.form.length) + 10 * size(v.r), v.last.year, `${v.first.spelling}, for short`, `The ${thing(v.r)} ${v.name} began in ${v.from} as ${v.first.spelling}, ‘${v.first.gloss}’. ${(k => (k ? `${cap(num(k))} sound change${k > 1 ? 's' : ''}${v.layers.some(l => l.event === 'worn') ? ' and a good deal of mumbling' : ''}` : 'Nothing but haste and mumbling'))(v.layers.filter(l => l.event === 'shifted').length)} later, ${num(v.last.form.length)} sounds are left of ${num(v.first.form.length)}: ${journey(v)}.`, v.r.target);

    // 13. holdouts
    const fin = history.occ[history.occ.length - 1];
    for (const m of living) { const n = fin.reduce((a, x) => a + (x === m.id ? 1 : 0), 0); if (m.peak < 25 || n > m.peak / 6 || n > 8) continue; const at = history.names.find(r => r.target.type === 'site' && r.target.id === m.last), nm = at && at.layers[at.layers.length - 1].spelling; add('holdout', 58 + 20 * (1 - n / 8) + Math.min(10, m.peak / 15), end, `The last of the ${m.spelling}`, `${m.spelling} once filled ${m.peak} settlements. By ${end} it is down to ${n === 1 ? 'one' : num(n)}${nm ? `, ${n === 1 ? '' : 'around '}${nm}` : ''}. ${meta.some(x => anc(m.id, x.id) && x.id !== m.id && !dead(x.id)) ? 'Its daughter languages are doing better.' : 'It leaves no daughters.'}`, siteOf(m.id), { langs: [m.id] }); }

    function topBy(a, score, key, n) { const s = new Set(), o = []; for (const x of a.slice().sort((p, q) => score(q) - score(p))) { const k = key(x); if (s.has(k)) continue; s.add(k); o.push(x); if (o.length >= n) break; } return o; }
    const per = {}, tgt = {}, res = [], titles = new Set();
    // the second and third find of a kind are worth less than the first, so the list opens with variety
    const nth = {}; out.sort((a, b) => b.score - a.score); for (const w of out) { nth[w.kind] = (nth[w.kind] || 0) + 1; w.score -= 9 * Math.min(4, nth[w.kind] - 1); }
    for (const w of out.sort((a, b) => b.score - a.score)) { const t = w.target.type + w.target.id; if ((per[w.kind] || 0) >= 3 || tgt[t] || titles.has(w.title)) continue; titles.add(w.title); per[w.kind] = (per[w.kind] || 0) + 1; tgt[t] = 1; w.score = Math.round(Math.min(100, w.score) * 10) / 10; res.push(w); if (res.length >= 22) break; }
    return res;
  }

  function layerAt(rec, year) { let b = null; for (const l of rec.layers) { if (l.year > year) break; b = l; } return b; }
  function wordAt(history, langId, concept, year) {
    let l = history.languages[langId]; while (l && l.born > year && l.parentId != null) l = history.languages[l.parentId];
    const w = l && l.words[concept]; if (!w) return null; let b = null; for (const r of w) { if (r[0] > year) break; b = r[1]; } return b;
  }

  // Replay every name against the recorded sound laws. Returns a list of problems; an honest history returns [].
  function verify(history) {
    const L = SUB.lang, bad = [], langs = history.languages, laws = langs.map(l => { const m = {}; for (const c of l.changes) (m[c.year] = m[c.year] || []).push(c); return m; });
    const own = p => p.map(x => ({ concept: x.concept, form: x.form, ...(x.suffix ? { suffix: true } : {}) }));
    const stressIn = (l, y) => { let s = l.birthStress; for (const c of l.changes) if (c.year <= y && c.setStress) s = c.setStress; return s; };
    const make = (lang, u, y) => (u.length === 1 ? u[0].form : L.compound({ order: lang.order, stress: stressIn(lang, y) }, own(u)));
    const sameParts = (a, b) => a.length === b.length && a.every((p, i) => p.concept === b[i].concept && p.root === b[i].root && p.langId === b[i].langId && same(p.form, b[i].form));
    const byKey = {}; for (const r of history.names) byKey[r.target.type + r.target.id] = r;
    for (const l of langs) if (l.parentId != null) for (const c in l.words) { const p = wordAt(history, l.parentId, c, l.born - 1) || wordAt(history, l.parentId, c, l.born), w = l.words[c][0]; if (w[0] === l.born && p && !same(p, w[1]) && w[2] === 'inherited' && !laws[l.id][l.born]) bad.push(`${l.name}: ‘${c}’ was not inherited unchanged from its parent at birth`); }
    for (const r of history.names) {
      const id = r.target.type + ' ' + r.target.id, Ls = r.layers, say = (l, t) => bad.push(`${id}, year ${l ? l.year : '?'}, ${l ? l.event + ' ' + l.spelling : ''}: ${t}`);
      let li = 0, ci = 0, form = null, holder = -1, lost = true, parts = null;
      const known = (l) => { for (const u of l.understood || []) if (u.concept && !u.suffix) { const w = wordAt(history, l.langId, u.concept, l.year); if (w && !same(w, u.form)) say(l, `‘${u.concept}’ is not the word ${langs[l.langId].name} had that year`); } if (l.understood && !same(make(langs[l.langId], l.understood, l.year), l.form)) say(l, 'form is not what its understood parts add up to'); };
      for (let k = 1; k < Ls.length; k++) if (Ls[k].year < Ls[k - 1].year) say(Ls[k], 'out of order');
      for (let y = 0; y <= history.years; y += history.step) {
        while (ci < r.carriers.length && r.carriers[ci].year === y && r.carriers[ci].bySplit) { const c = r.carriers[ci++]; if (langs[c.langId].parentId !== holder) say(Ls[li - 1], 'passed by a split to a language that is no daughter'); holder = c.langId; }
        if (!lost) for (const ch of laws[holder][y] || []) {
          const nf = L.applyChange(null, ch, form.slice()), l = Ls[li];
          if (!same(nf, form)) { if (!l || l.year !== y || l.event !== 'shifted') { say(l, `${langs[holder].name} law “${ch.name}” of ${y} was not applied to ${form.join('')}`); form = nf; continue; } if (!same(l.form, nf)) say(l, `“${ch.name}” gives ${nf.join('')}, not ${l.form.join('')}`); if (!l.note.includes(ch.name)) say(l, 'names the wrong law'); if (l.langId !== holder) say(l, 'shifted in the wrong language'); if (!sameParts(l.parts, parts)) say(l, 'parts changed'); form = l.form; li++; }
          while (li < Ls.length && Ls[li].year === y && Ls[li].event === 'opaque' && Ls[li + 1] && Ls[li + 1].year === y && Ls[li + 1].event === 'shifted') li++;
        }
        while (li < Ls.length && Ls[li].year === y) {
          const l = Ls[li++], p = Ls[li - 2], g = langs[l.langId]; if (g.born > y || (g.died != null && g.died < y && l.event !== 'forgotten')) say(l, `${g.name} did not exist`);
          if (l.event === 'coined' || l.event === 'renamed') {
            if (l.event === 'coined' ? !lost : lost) say(l, 'coined over a living name, or renamed a dead one'); known(l); if (!l.gloss) say(l, 'a new name must mean something');
            if (l.namedAfter) { const f = layerAt(byKey['feature' + l.namedAfter.id], y), u = l.understood.find(x => !x.concept); const all = byKey['feature' + l.namedAfter.id].layers.filter(x => x.year === y).concat(f); if (!u || !all.some(x => same(x.form, u.form)) && !byKey['feature' + l.namedAfter.id].layers.some((x, i, a) => x.year < y && (!a[i + 1] || a[i + 1].year >= y) && same(x.form, u.form))) say(l, 'named after something that was not called that'); }
            parts = l.parts; lost = false;
          } else if (l.event === 'shifted') say(l, 'no law of that year explains this');
          else {
            const believes = l.event === 'reinterpreted' || l.event === 'extended' || (l.event === 'adopted' && l.recognised);
            if (l.event === 'extended') { if (!sameParts(l.parts.slice(0, -1), parts) || l.parts.length !== parts.length + 1 || l.parts[parts.length].langId !== l.langId) say(l, 'did not simply add one part of its own'); const u = l.understood.find(x => !x.concept); if (!u || !same(u.form, form)) say(l, 'was not built on the name before it'); parts = l.parts; }
            else if (!sameParts(l.parts, parts)) say(l, 'true parts changed');
            if (believes) known(l);
            if (l.event === 'opaque' || l.event === 'forgotten') { if (!same(l.form, form)) say(l, 'form changed without a cause'); if (l.event === 'opaque' && l.gloss) say(l, 'opaque but glossed'); }
            if (l.event === 'adopted') { if (l.langId === holder) say(l, 'adopted from itself'); if (phon(l.form, form) > 0.6) say(l, `too far from ${p.spelling}`); }
            if (l.event === 'reinterpreted' && phon(l.form, form) > 0.3) say(l, `too far from ${p.spelling}`);
            if (l.event === 'worn' && !(l.form.length < form.length && phon(l.form, form) <= 0.62)) say(l, `is not a worn ${p.spelling}`);
            if (l.event === 'forgotten') lost = true;
          }
          form = l.form; if (l.event !== 'opaque') holder = l.langId;
          while (ci < r.carriers.length && r.carriers[ci].year === y && !r.carriers[ci].bySplit) ci++;
        }
      }
      if (li < Ls.length) say(Ls[li], 'never reached');
    }
    const names = new Set(langs.map(l => l.name)); if (names.size < langs.length) bad.push('two languages share a name');
    for (const w of history.wonders) if (!w.target || !byKey[w.target.type + w.target.id]) bad.push(`wonder “${w.title}” points at nothing`);
    return bad;
  }

  SUB.history = { simulate, layerAt, wordAt, verify, _phon: phon };
  if (typeof module !== 'undefined') module.exports = SUB;
})(typeof globalThis !== 'undefined' ? globalThis : self);

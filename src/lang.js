// Languages as plain data, and the sound laws that change them.
//
// Notes for callers:
//  - Every Change is self-contained plain data; applyChange(lang, change, form) reads only `change` and `form`, so a law can be
//    replayed on any word at any later time. evolve() itself uses exactly this function on the lexicon.
//  - Change.id is unique ("3:1240:umlaut"); Change.rule is the rule type ("umlaut").
//  - daughter() is a deep copy, so lang.changes also holds the ancestors' changes; a language's own are those with year >= born
//    (and ids starting with its own id).
//  - compound(lang, parts): parts are given as [modifier(s)..., head] (bare Forms or {concept, form}); the function puts them in the
//    language's own word order. A part with suffix:true always goes last. nameFor(...).parts is in the same canonical order,
//    so compound(lang, name.parts) reproduces name.form.
//  - Forms are never mutated in place: treat them as immutable.
(function (G) {
  const SUB = (G.SUB = G.SUB || {});
  const { CONSONANTS, VOWELS } = SUB;
  const WORDS = new Map(), words = s => { let w = WORDS.get(s); if (!w) WORDS.set(s, (w = s.trim().split(/\s+/))); return w; }; // memoized; do not mutate

  // ───────────────────────────── phonology ─────────────────────────────
  const IDX = Object.create(null); CONSONANTS.concat(VOWELS).forEach((p, i) => (IDX[p] = i));
  const ISV = Object.create(null); VOWELS.forEach(v => (ISV[v] = true));
  const [NI, NU, NE, NO, NA] = VOWELS.slice(26); // ĩ ũ ẽ õ ã
  const NASAL_OF = { i: NI, y: NI, 'ɨ': NI, u: NU, e: NE, 'ø': NE, 'ɛ': NE, 'œ': NE, o: NO, 'ɔ': NO, a: NA, 'ɑ': NA, 'ə': NA };
  const ORAL_OF = { [NI]: 'i', [NU]: 'u', [NE]: 'e', [NO]: 'o', [NA]: 'a' };
  const QUAL = Object.create(null); // long and nasal vowels -> plain quality
  VOWELS.forEach(v => (QUAL[v] = ORAL_OF[v] || v.replace('ː', '')));
  const isLong = v => v.length > 1 && v[v.length - 1] === 'ː';
  const long = v => QUAL[v] + 'ː';

  // place, manner, voiced. manner: 0 stop 1 affricate 2 fricative 3 nasal 4 lateral 5 rhotic 6 glide
  const CF = Object.create(null);
  const def = (list, place, manner, voiced, x) => words(list).forEach(p => (CF[p] = Object.assign({ place, manner, voiced, asp: 0, lab: 0 }, x)));
  def('p', 0, 0, 0); def('b', 0, 0, 1); def('t', 1.3, 0, 0); def('d', 1.3, 0, 1); def('k', 3.6, 0, 0); def('ɡ', 3.6, 0, 1); def('q', 4.3, 0, 0); def('ʔ', 5.4, 0, 0);
  def('pʰ', 0, 0, 0, { asp: 1 }); def('tʰ', 1.3, 0, 0, { asp: 1 }); def('kʰ', 3.6, 0, 0, { asp: 1 }); def('kʷ', 3.6, 0, 0, { lab: 1 }); def('ɡʷ', 3.6, 0, 1, { lab: 1 });
  def('m', 0, 3, 1); def('n', 1.3, 3, 1); def('ɲ', 2.6, 3, 1); def('ŋ', 3.6, 3, 1);
  def('ɸ', 0, 2, 0); def('β', 0, 2, 1); def('f', 0.2, 2, 0); def('v', 0.2, 2, 1); def('θ', 1, 2, 0); def('ð', 1, 2, 1); def('s', 1.4, 2, 0); def('z', 1.4, 2, 1);
  def('ʃ', 2.1, 2, 0); def('ʒ', 2.1, 2, 1); def('x', 3.6, 2, 0); def('ɣ', 3.6, 2, 1); def('h', 5, 2, 0); def('ɬ', 1.5, 2, 0, { lat: 1 });
  def('ts', 1.4, 1, 0); def('dz', 1.4, 1, 1); def('tʃ', 2.1, 1, 0); def('dʒ', 2.1, 1, 1);
  def('l', 1.4, 4, 1, { lat: 1 }); def('ʎ', 2.6, 4, 1, { lat: 1 }); def('r', 1.5, 5, 1); def('ɾ', 1.4, 5, 1); def('j', 2.7, 6, 1); def('w', 3, 6, 1, { lab: 1 });
  // height (0 high), backness, rounding
  const VF = { i: [0, 0, 0], y: [0, 0.3, 1], u: [0, 2, 1], e: [1, 0, 0], 'ø': [1, 0.3, 1], o: [1, 2, 1], 'ɛ': [1.7, 0.1, 0], 'œ': [1.7, 0.4, 1], 'ɔ': [1.8, 2, 1], a: [2.7, 0.9, 0], 'ɑ': [2.7, 1.6, 0], 'ə': [1.4, 1, 0], 'ɨ': [0.2, 1, 0] };
  const MM = [ // manner distances
    [0, .25, .4, .7, .8, .8, .9], [.25, 0, .3, .8, .9, .8, .9], [.4, .3, 0, .8, .7, .6, .6], [.7, .8, .8, 0, .5, .6, .7],
    [.8, .9, .7, .5, 0, .3, .5], [.8, .8, .6, .6, .3, 0, .6], [.9, .9, .6, .7, .5, .6, 0]];
  const ALL = CONSONANTS.concat(VOWELS), NP = ALL.length, PD = new Float32Array(NP * NP);
  for (let i = 0; i < NP; i++) for (let j = 0; j < NP; j++) {
    const a = ALL[i], b = ALL[j]; let d;
    if (i === j) d = 0;
    else if (ISV[a] !== ISV[b]) { const v = ISV[a] ? a : b, c = ISV[a] ? b : a; d = (c === 'j' && QUAL[v] === 'i') || (c === 'w' && QUAL[v] === 'u') ? .4 : 1; }
    else if (ISV[a]) { const x = VF[QUAL[a]], y = VF[QUAL[b]]; d = Math.min(1, Math.abs(x[0] - y[0]) * .2 + Math.abs(x[1] - y[1]) * .16 + Math.abs(x[2] - y[2]) * .1 + (isLong(a) !== isLong(b) ? .1 : 0) + (!!ORAL_OF[a] !== !!ORAL_OF[b] ? .16 : 0) + .04); }
    else { const x = CF[a], y = CF[b]; d = Math.min(1, Math.min(.6, Math.abs(x.place - y.place) * .17) + MM[x.manner][y.manner] * .75 + Math.abs(x.voiced - y.voiced) * .16 + Math.abs(x.asp - y.asp) * .12 + Math.abs(x.lab - y.lab) * .2 + ((x.lat || 0) !== (y.lat || 0) ? .15 : 0) + .04); }
    PD[i * NP + j] = d;
  }
  const phDist = (a, b) => PD[IDX[a] * NP + IDX[b]];

  // Natural classes used in conditioning environments.
  const CLS = Object.create(null);
  const cls = (k, list) => { const o = Object.create(null); list.forEach(p => (o[p] = true)); CLS[k] = o; };
  const cWhere = f => CONSONANTS.filter(c => f(CF[c], c));
  const vq = s => { const q = words(s); return VOWELS.filter(v => q.includes(QUAL[v])); };
  cls('V', VOWELS); cls('C', CONSONANTS); cls('N', ['m', 'n', 'ɲ', 'ŋ']);
  cls('O', cWhere(f => f.manner <= 2)); cls('T', cWhere(f => f.manner <= 2 && !f.voiced)); cls('D', cWhere(f => f.manner <= 2 && f.voiced));
  cls('S', cWhere(f => f.manner === 0)); cls('R', cWhere(f => f.manner >= 3)); cls('L', ['l', 'r', 'ɾ', 'ʎ']);
  cls('I', vq('i').concat('j')); cls('F', vq('i y e ø ɛ œ').concat('j')); cls('E', vq('i y e ø ɛ œ')); cls('U', vq('u o ɔ').concat('w')); cls('A', vq('a ɑ ɔ ə')); cls('K', vq('a ɑ o ɔ u'));
  cls('W', vq('i u ɨ y')); cls('M', vq('a ɑ')); cls('VL', VOWELS.filter(v => !isLong(v)));
  const CNAME = { V: 'V', C: 'C', N: 'N', O: 'obstruent', T: 'voiceless C', D: 'voiced C', S: 'stop', R: 'sonorant', L: 'liquid', '#': '#' };
  const inEnv = (list, p) => { for (let i = 0; i < list.length; i++) { const k = list[i]; if (k === p) return true; const c = CLS[k]; if (c !== undefined && c[p] === true) return true; } return false; };

  const SON = Object.create(null); CONSONANTS.forEach(c => (SON[c] = [0, 0, 1, 2, 3, 3.3, 4][CF[c].manner]));
  const VOICE = { p: 'b', t: 'd', k: 'ɡ', 'kʷ': 'ɡʷ', 'ɸ': 'β', f: 'v', 'θ': 'ð', s: 'z', 'ʃ': 'ʒ', x: 'ɣ', ts: 'dz', 'tʃ': 'dʒ' };
  const DEVOICE = {}; for (const k in VOICE) DEVOICE[VOICE[k]] = k;
  const HOMORG = c => { const p = CF[c].place; return p < 1 ? 'm' : p < 2.2 ? 'n' : p < 3 ? 'n' : 'ŋ'; };

  const tbl = f => { const o = Object.create(null); for (const a of CONSONANTS) { o[a] = Object.create(null); for (const b of CONSONANTS) o[a][b] = f(a, b); } return o; };
  const ONSET = tbl((a, b) => { // may a+b begin a word?
    const A = CF[a], B = CF[b]; if (a === b || a === 'h' || a === 'ʔ' || a === 'q' && b !== 'w') return false;
    if (B.manner === 6) return (A.manner <= 2 || a === 'm' || a === 'n' || a === 'l' && b === 'j') && !(b === 'w' && (A.place < 1 || A.lab)) && !(b === 'j' && (A.place > 2 && A.place < 3));
    if (b === 'l' || b === 'r' || b === 'ɾ') return (A.manner === 0 || A.manner === 2) && !A.lat && !(A.place > 2 && A.place < 3) && !(b === 'l' && (a === 't' || a === 'd' || a === 'tʰ' || a === 'θ' || a === 'ð')) && a !== 'z' && !A.lab && !(a === 's' && b !== 'l');
    if (b === 'm' || b === 'n') return a === 's' || a === 'ʃ' || (b === 'n' && (a === 'k' || a === 'ɡ' || a === 'kʰ' || a === 'x'));
    if (B.manner === 0) return b !== 'ʔ' && ((a === 's' || a === 'ʃ') && !B.voiced);
    if (b === 'v') return a === 's' || a === 't' || a === 'd' || a === 'k' || a === 'ʃ';
    return false;
  });
  const CODA = tbl((a, b) => { // may a+b end a word?
    const A = CF[a], B = CF[b]; if (a === b || b === 'h' || b === 'ʔ' || a === 'h' || a === 'ʔ' || B.manner === 6 || a === 'ɲ' || a === 'ʎ') return false;
    if (A.manner === 6) return true;
    if (A.manner === 5 || a === 'l') return SON[b] < 3 && b !== 'ŋ' || (A.manner === 5 && b === 'l');
    if (A.manner === 3) return B.manner <= 2 && (HOMORG(b) === (a) || (a === 'm' && (b === 's' || b === 't')));
    if ((a === 's' || a === 'ʃ' || a === 'f' || a === 'x') && (b === 't' || (a === 's' && (b === 'k' || b === 'p')))) return true;
    if ((a === 'k' || a === 'p') && (b === 's' || b === 't')) return true;
    return false;
  });
  // Is the consonant run f[i..j) pronounceable where it stands?
  function runOk(f, i, j) {
    const n = j - i, ini = i === 0, fin = j === f.length;
    if (n <= 0 || (n === 1)) return true;
    if (ini && fin) return false;
    const a = f[i], b = f[i + 1];
    if (ini) return n === 2 ? ONSET[a][b] : n === 3 && (a === 's' || a === 'ʃ') && ONSET[a][b] && CF[b].manner === 0 && ONSET[b][f[i + 2]];
    if (fin) return n === 2 && CODA[a][b];
    if (n === 2) return !((b === 'h' || b === 'ʔ') && CF[a].manner <= 2) && a !== b && !(a === 'ʔ' && CF[b].manner <= 1) && !(CF[a].manner === 1 && CF[b].manner <= 1);
    if (n === 3) return (ONSET[b][f[i + 2]] && runOk2(a, b)) || (CODA[a][b] && SON[a] >= 2 && f[i + 2] !== 'h' && f[i + 2] !== 'ʔ' && !(CF[b].manner <= 1 && CF[f[i + 2]].manner <= 1));
    return false;
  }
  const runOk2 = (a, b) => a !== b && a !== 'ʔ' && a !== 'h' && CF[a].manner !== 1;
  const nVow = f => { let n = 0; for (let i = 0; i < f.length; i++) if (ISV[f[i]]) n++; return n; };
  const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

  // Universal phonetic housekeeping after any change: no doubled segments, no impossible clusters. New array, always settles.
  function tidy(input) {
    let f = input;
    for (let pass = 0; pass < 30; pass++) {
      const o = [];
      for (let i = 0; i < f.length; i++) { // neighbouring segments settle against each other
        const p = f[i], q = o.length ? o[o.length - 1] : null;
        if (q === null) { o.push(p); continue; }
        if (ISV[p]) {
          if (ISV[q]) {
            if (QUAL[p] === QUAL[q]) { o[o.length - 1] = ORAL_OF[p] ? p : ORAL_OF[q] ? q : long(q); continue; }
            if (q === 'ə') { o[o.length - 1] = p; continue; }
            if (p === 'ə') continue;
            if (isLong(q)) o[o.length - 1] = QUAL[q];
            const r = o.length > 1 ? o[o.length - 2] : null; // three vowels in a row: the middle one gives way
            if (r !== null && ISV[r]) { const m = QUAL[q]; if (m === 'i' || m === 'e' || m === 'y') o[o.length - 1] = 'j'; else if (m === 'u' || m === 'o') o[o.length - 1] = 'w'; else o.pop(); }
          }
          o.push(p); continue;
        }
        if (p === q) continue;
        if (!ISV[q]) {
          const P = CF[p], Q = CF[q];
          if (Q.manner <= 2 && (p === 'h' || p === 'ʔ')) continue;
          if (Q.manner <= 2 && P.manner <= 2) { // clusters agree in voicing with their last member
            if (P.voiced && VOICE[q] && p !== 'v') o[o.length - 1] = VOICE[q]; else if (!P.voiced && DEVOICE[q]) o[o.length - 1] = DEVOICE[q];
            if (o[o.length - 1] === p) continue;
            if (CF[o[o.length - 1]].manner === 1 && P.manner <= 1) { o[o.length - 1] = q === 'tʃ' || q === 'dʒ' ? 'ʃ' : 's'; if (P.voiced) o[o.length - 1] = VOICE[o[o.length - 1]]; }
          } else if (Q.manner === 3) {
            if (p === 'j' && q === 'n') { o[o.length - 1] = 'ɲ'; continue; }
            if (q === 'n' && P.manner <= 2 && P.place > 3 && P.place < 5) o[o.length - 1] = 'ŋ';
            else if (q === 'ŋ' && P.manner <= 2 && P.place < 3) o[o.length - 1] = HOMORG(p);
            else if (q === 'ɲ') { if (p === 'j') continue; o[o.length - 1] = 'n'; }
          } else if (q === 'ʎ') { if (p === 'j') continue; o[o.length - 1] = 'l'; }
        } else if ((p === 'j' && QUAL[q] === 'i' || p === 'w' && QUAL[q] === 'u') && !ISV[f[i + 1]]) { if (!ORAL_OF[q]) o[o.length - 1] = long(q); continue; }
        o.push(p);
      }
      let changed = false; // then whole consonant runs
      for (let i = 0; i < o.length; i++) {
        if (ISV[o[i]]) continue;
        let j = i; while (j < o.length && !ISV[o[j]]) j++;
        if (!runOk(o, i, j)) {
          changed = true;
          if (i === 0) { if (j - i > 2 || j === o.length || SON[o[0]] <= SON[o[1]]) o.splice(i, 1); else o.splice(1, 1); }
          else if (j === o.length) {
            const a = o[j - 2], b = o[j - 1];
            if (SON[b] >= 2 && SON[a] < SON[b]) o.splice(j - 1, 0, QUAL[o[i - 1]]); else o.splice(CF[a].manner === 3 || j - i > 2 ? j - 2 : j - 1, 1);
          } else if (j - i === 2) o.splice(CF[o[i + 1]].manner === 0 && o[i + 1] !== 'ʔ' ? i : i + 1, 1);
          else o.splice(i + 1, 1);
          break;
        }
        i = j;
      }
      const stable = !changed && same(o, f);
      f = o; if (stable) break;
    }
    return f;
  }
  const valid = f => f.length >= 2 && nVow(f) > 0;

  // ───────────────────────────── stress ─────────────────────────────
  const stressOf = (stress, n) => n <= 1 ? 0 : stress === 'initial' ? 0 : stress === 'final' ? n - 1 : n - 2;
  const stressIndex = (lang, form) => stressOf(lang && lang.stress || 'initial', nVow(form));

  // ───────────────────────────── the law engine ─────────────────────────────
  // Each op reads only plain data in the change. Returns a new Form, or null if the word is untouched.
  const isOpen = (f, i) => i + 1 >= f.length || ISV[f[i + 1]] === true || (i + 2 < f.length && ISV[f[i + 2]] === true);
  function condOk(c, f, i, k, n, si) {
    const l = i > 0 ? f[i - 1] : '#', r = i + 1 < f.length ? f[i + 1] : '#';
    if (c.L && !inEnv(c.L, l)) return false; if (c.R && !inEnv(c.R, r)) return false;
    if (c.nL && inEnv(c.nL, l)) return false; if (c.nR && inEnv(c.nR, r)) return false;
    if (c.R2 && !(i + 2 < f.length ? inEnv(c.R2, f[i + 2]) : c.R2.includes('#'))) return false;
    if (ISV[f[i]]) {
      if (c.st === 's' && k !== si) return false; if (c.st === 'u' && k === si) return false;
      if (c.pos === 'first' && k !== 0) return false; if (c.pos === 'nonfirst' && k === 0) return false; if (c.pos === 'last' && k !== n - 1) return false;
      if (c.syl === 'open' && !isOpen(f, i)) return false; if (c.syl === 'closed' && isOpen(f, i)) return false;
    }
    return true;
  }
  const OPS = {
    sub(c, f, n, si) { // simultaneous substitution
      let out = null, k = -1; const map = c.map;
      for (let i = 0; i < f.length; i++) {
        const p = f[i]; if (ISV[p]) k++;
        const m = map[p];
        if (m !== undefined && condOk(c, f, i, k, n, si)) { if (!out) out = f.slice(0, i); for (let q = 0; q < m.length; q++) out.push(m[q]); }
        else if (out) out.push(p);
      }
      return out;
    },
    fuse(c, f) { // two segments become one
      let out = null;
      for (let i = 0; i < f.length; i++) {
        const m = i + 1 < f.length ? c.map[f[i] + ' ' + f[i + 1]] : undefined;
        if (m !== undefined && (!c.R || inEnv(c.R, i + 2 < f.length ? f[i + 2] : '#')) && (!c.L || inEnv(c.L, i ? f[i - 1] : '#'))) { if (!out) out = f.slice(0, i); out.push(...m); i++; }
        else if (out) out.push(f[i]);
      }
      return out;
    },
    vdel(c, f, n, si) { // vowel loss, wherever the consonants left behind can still be pronounced
      if (n < (c.min || 2)) return null;
      const ks = []; for (let i = 0, k = 0; i < f.length; i++) if (ISV[f[i]]) ks.push([i, k++]);
      let out = null, last = 99;
      for (let q = ks.length - 1; q >= 0; q--) {
        const [i, k] = ks[q];
        if (!inEnv(c.set, f[i]) || k === last - 1 || !condOk(c, f, i, k, n, si)) continue;
        const g = (out || f).slice(); g.splice(i, 1);
        let a = i, b = i; while (a > 0 && !ISV[g[a - 1]]) a--; while (b < g.length && !ISV[g[b]]) b++;
        if (g.length < 3 || nVow(g) === 0 || (b > a && !runOk(g, a, b)) || (i > 0 && i < g.length && !ISV[g[i]] && (g[i - 1] === g[i]))) continue;
        out = g; last = k;
      }
      return out;
    },
    umlaut(c, f) { // a vowel anticipates the vowel of the next syllable
      let out = null;
      for (let i = 0; i < f.length; i++) {
        const m = c.map[f[i]]; if (m === undefined) continue;
        let j = i + 1; while (j < f.length && !ISV[f[j]] && f[j] !== 'j' && f[j] !== 'w') j++;
        if (j === i + 1 || j >= f.length || !inEnv(c.trig, f[j])) continue;
        if (!out) out = f.slice(); out[i] = m[0];
      }
      return out;
    },
    harmony(c, f) { // later vowels take their colour from the first one
      let first = null, out = null;
      for (let i = 0; i < f.length; i++) {
        if (!ISV[f[i]]) continue;
        if (first === null) { first = QUAL[f[i]]; continue; }
        const m = (c.front.includes(first) ? c.toFront : c.back.includes(first) ? c.toBack : null); if (!m) return null;
        const t = m[f[i]]; if (t) { if (!out) out = f.slice(); out[i] = t; }
      }
      return out;
    },
    nasal(c, f) { // vowel + nasal in the same syllable fuse
      let out = null;
      for (let i = 0; i < f.length; i++) {
        const r = i + 2 < f.length ? f[i + 2] : '#';
        if (i + 1 < f.length && ISV[f[i]] && CLS.N[f[i + 1]] && inEnv(c.R, r) && !(r !== '#' && ISV[r])) { if (!out) out = f.slice(0, i); out.push(NASAL_OF[QUAL[f[i]]]); i++; }
        else if (out) out.push(f[i]);
      }
      return out;
    },
    unnasal(c, f) { // nasal vowels unpack
      let out = null;
      for (let i = 0; i < f.length; i++) {
        const o = ORAL_OF[f[i]]; if (!o) { if (out) out.push(f[i]); continue; }
        if (!out) out = f.slice(0, i);
        const r = i + 1 < f.length ? f[i + 1] : '#';
        out.push(o); if (r === '#') out.push(c.fin || 'n'); else if (!ISV[r] && !CLS.N[r]) out.push(CF[r].manner <= 2 ? (CF[r].place > 5 ? 'n' : HOMORG(r)) : 'n'); else if (ISV[r]) out.push('n');
      }
      return out;
    },
    coda(c, f) { // consonant lost after a vowel, its time given to the vowel
      let out = null;
      for (let i = 0; i < f.length; i++) {
        if (i > 0 && ISV[f[i - 1]] && inEnv(c.set, f[i]) && inEnv(c.R, i + 1 < f.length ? f[i + 1] : '#')) { if (!out) out = f.slice(0, i); const v = out[out.length - 1]; if (c.len !== false && !ORAL_OF[v]) out[out.length - 1] = long(v); }
        else if (out) out.push(f[i]);
      }
      return out;
    },
    meta(c, f) { // CVRC > CRVC
      for (let i = 1; i + 2 < f.length; i++) {
        if (ISV[f[i]] && !ISV[f[i - 1]] && (i < 2 || ISV[f[i - 2]]) && inEnv(c.set, f[i + 1]) && !ISV[f[i + 2]] && CF[f[i + 2]].manner < 4 && ONSET[f[i - 1]][f[i + 1]]) {
          const o = f.slice(); o[i] = f[i + 1]; o[i + 1] = c.len ? (ORAL_OF[f[i]] ? f[i] : long(f[i])) : f[i]; return o;
        }
      }
      return null;
    },
    swap(c, f) { // adjacent consonants change places
      let out = null;
      for (let i = 0; i + 1 < f.length; i++) if (inEnv(c.a, f[i]) && inEnv(c.b, f[i + 1]) && i > 0 && ISV[f[i - 1]] && ISV[f[i + 2]]) { if (!out) out = f.slice(); out[i] = f[i + 1]; out[i + 1] = f[i]; i++; }
      return out;
    },
    ins(c, f) { // something slips in between: c.at = [[left, right, [segments]]]
      let out = null;
      for (let i = 0; i <= f.length; i++) {
        const l = i > 0 ? f[i - 1] : '#', r = i < f.length ? f[i] : '#';
        for (const t of c.at) if (inEnv(t[0], l) && inEnv(t[1], r) && (!t[3] || inEnv(t[3], i + 1 < f.length ? f[i + 1] : '#'))) { if (!out) out = f.slice(0, i); out.push(...t[2]); break; }
        if (out && i < f.length) out.push(f[i]);
      }
      return out;
    },
    echo(c, f) { // copy vowel: at the word's end, or inside clusters
      if (c.where === 'end') {
        const l = f[f.length - 1]; if (ISV[l] || !inEnv(c.after, l)) return null;
        let i = f.length - 1; while (i >= 0 && !ISV[f[i]]) i--; if (i < 0) return null;
        return f.concat(c.v || QUAL[f[i]]);
      }
      let out = null, v = null;
      for (let i = 0; i < f.length; i++) {
        if (out) out.push(f[i]);
        if (ISV[f[i]]) { v = QUAL[f[i]]; continue; }
        if (i + 1 < f.length && inEnv(c.after, f[i]) && inEnv(c.before, f[i + 1]) && (c.where !== 'start' || i === 0)) {
          let w = c.v; if (!w) { w = v; if (w === null) { let j = i; while (j < f.length && !ISV[f[j]]) j++; w = j < f.length ? QUAL[f[j]] : 'a'; } }
          if (!out) out = f.slice(0, i + 1); out.push(w); v = w;
        }
      }
      return out;
    },
    dissim(c, f) { // of two alike, the first (or last) changes
      const at = []; for (let i = 0; i < f.length; i++) if (inEnv(c.set, f[i])) at.push(i);
      if (at.length < 2) return null; let out = null;
      for (let q = 0; q + 1 < at.length; q++) { const i = c.which === 'last' ? at[q + 1] : at[q]; if (at[q + 1] === at[q] + 1) continue; const m = c.map[f[i]]; if (m) { if (!out) out = f.slice(); out[i] = m[0]; } }
      return out;
    }
  };
  // The law, applied to one word: null when nothing happens. A law never strips a word below a sayable minimum.
  function run(c, f) {
    const n = nVow(f), si = stressOf(c.stress, n);
    let g = OPS[c.op](c, f, n, si); if (g === null) return null;
    g = tidy(g);
    if (!valid(g) || (g.length < f.length && g.length < 3) || same(g, f)) return null;
    return g;
  }
  const applyChange = (lang, change, form) => run(change, form) || form.slice();

  // ───────────────────────────── the catalogue of sound laws ─────────────────────────────
  // each: [rule id, family, weight(st), make(st, rng) -> {name, op, ..., description} | null]
  const M = (a, b) => { const x = words(a), y = words(b), o = {}; x.forEach((p, i) => (o[p] = y[i] === '∅' ? [] : y[i].split('+'))); return o; };
  const withLong = o => { const r = Object.assign({}, o); for (const k in o) if (CLS.V[k] && !ORAL_OF[k] && !isLong(k) && o[k].length === 1) r[k + 'ː'] = [o[k][0] + 'ː']; return r; };
  const VV = { L: ['V'], R: ['V'] };
  const RULES = [];
  const rule = (id, fam, w, make) => RULES.push({ id, fam, w: typeof w === 'number' ? () => w : w, make });
  const any = (st, s) => words(s).some(p => st.n[p] > 0), cnt = (st, s) => words(s).reduce((t, p) => t + (st.n[p] || 0), 0);

  // — chain shifts and stops —
  rule('stopShift', 'fortition', st => (cnt(st, 'p t k') > 25 && any(st, 'b d ɡ') && !any(st, 'θ') ? 1.6 : 0), (st, r) => ({
    name: 'The great consonant shift', op: 'sub', map: M('p t k kʷ b d ɡ ɡʷ', `${r.pick(['f', 'f', 'ɸ'])} θ ${st.n.h < 6 && r.chance(.6) ? 'h x+w' : 'x x+w'} p t k kʷ`), nL: ['T'],
    description: 'A whole row of consonants moved up one seat: stops melted into fricatives, and the voiced stops hardened to fill the empty chairs, the same shift that sets English father and tooth apart from Latin pater and dentem.' }));
  rule('highShift', 'fortition', st => cnt(st, 'p t k') > 25 ? .8 : 0, () => ({
    name: 'Stops melt after vowels', op: 'sub', map: M('p t k', 'f s x'), L: ['V'], nR: ['S', 'T'],
    description: 'After a vowel the breath stopped closing off completely, so p, t and k leaked into f, s and kh, the change that split German Wasser from English water.' }));
  rule('affrication', 'palatal', st => cnt(st, 't') > 12 && !any(st, 'ts') ? .8 : 0, () => ({
    name: 'Affrication of initial t', op: 'sub', map: M('t tʰ', 'ts ts'), L: ['#'], R: ['V'],
    description: 'At the front of words t picked up a hiss, as in German zehn beside English ten.' }));
  rule('voicing', 'lenition', st => cnt(st, 'p t k s f x') > 20 ? 1.5 : 0, (st, r) => {
    const stopsOnly = r.chance(.5);
    return { name: stopsOnly ? 'Voicing of stops between vowels' : 'Voicing between vowels', op: 'sub', map: stopsOnly ? M('p t k kʷ', 'b d ɡ ɡʷ') : M('p t k kʷ f θ s ʃ x ɸ', 'b d ɡ ɡʷ v ð z ʒ ɣ β'), ...VV,
      description: 'With humming vowels on both sides, the voice stopped bothering to switch off, turning p, t, k into b, d, g, as Latin vita became Spanish vida.' }; });
  rule('spirant', 'lenition', st => cnt(st, 'b d ɡ') > 6 ? 1.3 : 0, (st, r) => ({
    name: 'Spirantization between vowels', op: 'sub', map: M('b d ɡ', `${r.pick(['β', 'v', 'v'])} ð ɣ`), ...VV,
    description: 'Between vowels the tongue no longer quite reached its target, and b, d, g loosened into soft, breathy versions of themselves.' }));
  rule('fricLoss', 'lenition', st => cnt(st, 'β ð ɣ h ʔ') > 4 ? 1.1 * st.lossW : 0, (st, r) => { const s = r.shuffle(['ɣ', 'ð', 'β', 'h', 'ʔ'].filter(p => st.n[p])).slice(0, 2); return {
    name: 'Loss of weak consonants between vowels', op: 'sub', map: M(s.join(' '), s.map(() => '∅').join(' ')), ...VV, shrink: 1,
    description: 'The faintest consonants wore away altogether between vowels, letting neighbouring syllables run together.' }; });
  rule('gToGlide', 'lenition', st => cnt(st, 'ɣ') > 2 ? 1.2 : 0, () => ({
    name: 'Softening of gh to a glide', op: 'sub', map: { 'ɣ': ['j'] }, L: ['E'],
    description: 'After a front vowel, gh slid forward into a y, which is how Old English dæg became day.' }));
  rule('gToW', 'lenition', st => cnt(st, 'ɣ') > 2 ? 1 : 0, () => ({
    name: 'Rounding of gh to w', op: 'sub', map: { 'ɣ': ['w'] }, L: ['K'],
    description: 'After a back vowel, gh dissolved into w, the way Old English boga became bow.' }));
  rule('devoiceAll', 'fortition', st => cnt(st, 'b d ɡ') > 8 && cnt(st, 'p t k') < 45 ? .5 : 0, () => ({
    name: 'Hardening of voiced stops', op: 'sub', map: M('b d ɡ ɡʷ dʒ dz', 'p t k kʷ tʃ ts'), L: ['#'],
    description: 'At the start of words the voice came in late, and b, d, g were heard as p, t, k.' }));
  rule('hardening', 'fortition', st => cnt(st, 'β v ð ɣ') > 5 ? 1.1 : 0, () => ({
    name: 'Soft fricatives harden into stops', op: 'sub', map: M('β v ð ɣ', 'b b d ɡ'), nL: ['V'],
    description: 'At the head of a syllable speakers pressed their soft consonants shut, making firm b, d and g.' }));
  rule('aspiration', 'fortition', st => cnt(st, 'p t k') > 25 && !any(st, 'pʰ tʰ kʰ') && st.nC < 22 ? .8 : 0, () => ({
    name: 'Aspiration of initial stops', op: 'sub', map: M('p t k', 'pʰ tʰ kʰ'), L: ['#'], R: ['V'],
    description: 'Words that began with p, t or k now left the mouth with a puff of air strong enough to trouble a candle.' }));
  rule('aspToFric', 'lenition', st => cnt(st, 'pʰ tʰ kʰ') > 5 ? 1.8 : 0, () => ({
    name: 'Aspirates become fricatives', op: 'sub', map: M('pʰ tʰ kʰ', 'f θ x'),
    description: 'The puff of air swallowed the stop before it: ph, th and kh turned into the sounds English readers expect, as happened in Greek.' }));
  rule('deaspirate', 'fortition', st => cnt(st, 'pʰ tʰ kʰ') > 5 ? .8 : 0, () => ({
    name: 'Loss of aspiration', op: 'sub', map: M('pʰ tʰ kʰ', 'p t k'),
    description: 'The puff of air after p, t and k faded, and two sets of consonants quietly became one.' }));
  rule('initVoicing', 'lenition', st => cnt(st, 's f') > 8 && !any(st, 'z') ? .5 : 0, () => ({
    name: 'Voicing of initial fricatives', op: 'sub', map: M('s f θ ʃ', 'z v ð ʒ'), L: ['#'], R: ['V'],
    description: 'Opening hisses began to buzz, as in the West Country, where cider is still zider.' }));
  rule('finalDevoice', 'fortition', st => st.fin('b d ɡ v z ʒ ð ɣ dʒ dz β') > 3 ? 1.8 : 0, () => ({
    name: 'Final devoicing', op: 'sub', map: M('b d ɡ ɡʷ v z ʒ ð ɣ dʒ dz β', 'p t k kʷ f s ʃ θ x tʃ ts ɸ'), R: ['#'],
    description: 'The voice shut off a moment before the word was over, so final b, d, g came out as p, t, k, as in German Hund, said hunt.' }));
  rule('flap', 'lenition', st => cnt(st, 'd') > 5 ? .5 : 0, st => ({
    name: st.n['r'] && !st.n['ɾ'] ? 'Rolling of d between vowels' : 'Flapping of d between vowels', op: 'sub', map: { d: [st.n['r'] && !st.n['ɾ'] ? 'r' : 'ɾ'] }, ...VV,
    description: 'Between vowels d became the quickest tap of the tongue and joined the r-sounds, as in Neapolitan and in American ladder.' }));
  rule('postNasalVoice', 'nasal', st => st.pair('N', 'T') > 3 ? 1 : 0, () => ({
    name: 'Voicing after nasals', op: 'sub', map: M('p t k ts tʃ', 'b d ɡ dz dʒ'), L: ['N'],
    description: 'After m and n the voice simply kept going, so mp, nt, nk became mb, nd, ng.' }));
  rule('nasalCluster', 'nasal', st => st.pair('N', 'D') > 3 ? .7 * st.lossW : 0, () => ({
    name: 'Nasals swallow the following stop', op: 'sub', map: M('b d ɡ', '∅ ∅ ∅'), L: ['N'], shrink: 1,
    description: 'The stop in mb, nd and ng was absorbed by the nasal before it, leaving the silent b that English still writes in lamb.' }));
  // — palatalization —
  rule('velarPal', 'palatal', st => st.pre('k ɡ x kʰ', 'F') > 3 ? 2.4 : 0, (st, r) => {
    const hi = r.chance(.35), ts = !hi && r.chance(.3);
    return { name: 'Palatalization of velars before ' + (hi ? 'i' : 'front vowels'), op: 'sub', map: ts ? M('k kʰ ɡ x ɣ', 'ts ts dz s j') : M('k kʰ ɡ x ɣ', 'tʃ tʃ dʒ ʃ j'), R: [hi ? 'I' : 'F'],
      description: ts ? 'Before vowels made at the front of the mouth, k was pulled forward until it hissed, as Latin centum passed through tsent on its way to French cent.' : 'Before vowels made at the front of the mouth, k and g were pulled forward to meet them, just as Latin centum became Italian cento.' }; });
  rule('coronalPal', 'palatal', st => st.pre('t d s z', 'I') > 3 ? 1.5 : 0, (st, r) => ({
    name: 'Palatalization of t, d and s before i', op: 'sub', map: M('t d s z tʰ', r.chance(.6) ? 'tʃ dʒ ʃ ʒ tʃ' : 'ts dz ʃ ʒ ts'), R: ['I'],
    description: 'A following i raised the tongue too early, so t slid toward ch and s toward sh, as in the hidden sh of nation.' }));
  rule('assibilation', 'palatal', st => st.pre('t', 'I') > 3 ? .9 : 0, () => ({
    name: 'Assibilation of t before i', op: 'sub', map: M('t d tʰ', 's z s'), R: ['I'],
    description: 'The narrow gap of an i turned the t before it into a hiss, as in Finnish, where vesi, water, was once veti.' }));
  rule('sonorantPal', 'palatal', st => st.pre('n l', 'I') > 3 ? .8 : 0, () => ({
    name: 'Softening of n and l before i', op: 'sub', map: M('n l', 'ɲ ʎ'), R: ['I'], nL: ['C'],
    description: 'Before i the tongue flattened against the palate, giving the liquid ny of canyon and ly of million.' }));
  rule('deaffricate', 'lenition', st => cnt(st, 'tʃ dʒ ts dz') > 5 ? 1 : 0, () => ({
    name: 'Affricates lose their stop', op: 'sub', map: M('tʃ dʒ ts dz', 'ʃ ʒ s z'),
    description: 'Ch relaxed into sh and ts into s once speakers stopped tapping the tongue first, as in French chef, which English had already borrowed once with its older ch, as chief.' }));
  rule('sibRetract', 'fortition', st => cnt(st, 'ʃ ʒ') > 6 && cnt(st, 'x') < 5 ? .45 : 0, () => ({
    name: 'Retraction of sh', op: 'sub', map: M('ʃ ʒ', 'x x'),
    description: 'Sh crept backward along the palate until it rasped in the throat, the journey that took Spanish from Quixote to Quijote.' }));
  rule('ruki', 'palatal', st => st.after('s', 'r k i u') > 3 && !any(st, 'ʃ') ? .9 : 0, () => ({
    name: 'The ruki law', op: 'sub', map: M('s z', 'ʃ ʒ'), L: ['r', 'ɾ', 'k', 'ɡ', 'x', 'I', 'u', 'uː'],
    description: 'After r, u, k and i the s thickened into sh, an oddly specific law that Sanskrit and the Slavic languages share.' }));
  rule('sToShCluster', 'palatal', st => st.initPair('s') > 2 ? .8 : 0, () => ({
    name: 'S thickens before consonants', op: 'sub', map: { s: ['ʃ'] }, L: ['#'], R: ['C'],
    description: 'At the head of a cluster s became sh, which is why German says Stein with a sh.' }));
  rule('jFort', 'fortition', st => st.init('j') > 1 ? 1.4 : 0, (st, r) => ({
    name: 'Initial y hardens', op: 'sub', map: { j: [r.pick(['dʒ', 'dʒ', 'ʒ'])] }, L: ['#', 'C'], R: ['V'],
    description: 'The glide y tightened into a full consonant, the change that made Latin Iulius into Julius.' }));
  rule('lyLoss', 'palatal', st => cnt(st, 'ʎ') > 2 ? 1.2 : 0, (st, r) => { const y = r.chance(.6); return {
    name: y ? 'Ly becomes y' : 'Ly becomes zh', op: 'sub', map: { 'ʎ': [y ? 'j' : 'ʒ'] },
    description: 'The tongue let go of its l and only the glide remained, as in the ll of modern Spanish calle.' }; });
  rule('nyLoss', 'palatal', st => cnt(st, 'ɲ') > 3 ? .4 : 0, () => ({
    name: 'Ny loses its softness', op: 'sub', map: { 'ɲ': ['n'] }, description: 'The soft ny straightened back into a plain n.' }));
  // — breath and hiss —
  rule('sToH', 'laryngeal', st => cnt(st, 's') > 9 && cnt(st, 'h') < 12 ? 1 : 0, () => ({
    name: 'Weakening of s to h', op: 'sub', map: { s: ['h'] }, L: ['#', 'V'], R: ['V'],
    description: 'Before vowels s gave up its hiss and became mere breath, which is why Greek has hepta where Latin has septem.' }));
  rule('sToHCoda', 'laryngeal', st => st.codaN('s z') > 5 ? 1 : 0, () => ({
    name: 'Loss of s at the end of a syllable', op: 'coda', set: ['s', 'z', 'h'], R: ['C', '#'], len: true, shrink: 1,
    description: 'S closing a syllable faded to breath and then to nothing, lengthening the vowel before it: the hat on French île marks the grave of just such an s.' }));
  rule('fToH', 'laryngeal', st => st.init('f ɸ') > 3 && cnt(st, 'h') < 10 ? .9 : 0, () => ({
    name: 'Initial f becomes h', op: 'sub', map: M('f ɸ', 'h h'), L: ['#', 'V'], R: ['V'],
    description: 'The lips stopped helping and f became a bare breath, as Latin filius became Spanish hijo.' }));
  rule('pLoss', 'laryngeal', st => st.init('p') > 4 && cnt(st, 'p') > 6 ? .9 : 0, (st, r) => { const h = st.n.h < 8 && r.chance(.55); return h ? {
    name: 'Initial p becomes h', op: 'sub', map: M('p pʰ', 'h h'), L: ['#'], R: ['V'],
    description: 'P at the start of words weakened to a breath, as it did in Armenian and in the h-words of Japanese.' } : {
    name: 'Initial p falls silent', op: 'sub', map: M('p', '∅'), L: ['#'], R: ['V'], shrink: 1,
    description: 'P simply dropped off the front of words, the signature of the Celtic languages, where father is athair.' }; });
  rule('xToH', 'laryngeal', st => cnt(st, 'x') > 6 && cnt(st, 'h') < 10 ? 1.9 : 0, () => ({
    name: 'Kh softens to h', op: 'sub', map: { x: ['h'] }, L: ['#', 'V', 'R'], R: ['V'],
    description: 'The rasp at the back of the throat relaxed into a simple breath, as in the first sound of English hound, once a k.' }));
  rule('hLoss', 'laryngeal', st => cnt(st, 'h') > 5 ? 1.3 * Math.max(.4, st.lossW) : 0, () => ({
    name: 'Loss of h', op: 'sub', map: { h: [] }, shrink: 1,
    description: 'H is the easiest sound to forget, and here, as in every descendant of Latin, it was forgotten.' }));
  rule('xLossCoda', 'laryngeal', st => st.codaN('x h ʔ ɣ') > 3 ? 1.3 : 0, () => ({
    name: 'Compensatory lengthening', op: 'coda', set: ['x', 'h', 'ʔ', 'ɣ'], R: ['C', '#'], len: true, shrink: 1,
    description: 'A throaty consonant vanished at the end of the syllable and the vowel stretched to fill its silence, as in English night.' }));
  rule('glottalLoss', 'laryngeal', st => cnt(st, 'ʔ') > 5 ? .9 * Math.max(.4, st.lossW) : 0, () => ({
    name: 'Loss of the glottal stop', op: 'sub', map: { 'ʔ': [] }, shrink: 1,
    description: 'The tiny catch in the throat, the pause in uh-oh, was smoothed away.' }));
  rule('finalGlottal', 'laryngeal', st => st.fin('p t k q') > 8 ? .7 : 0, () => ({
    name: 'Final stops retreat to the throat', op: 'sub', map: M('p t k q', 'ʔ ʔ ʔ ʔ'), R: ['#'],
    description: 'At the ends of words the lips and tongue gave up and only a catch in the throat was left, like the last sound of a Londoner saying what.' }));
  rule('kToGlottal', 'laryngeal', st => cnt(st, 'k') > 16 && !any(st, 'ʔ') ? .5 : 0, () => ({
    name: 'K retreats to the throat', op: 'sub', map: M('k', 'ʔ'), nL: ['O', 'N'], R: ['V'],
    description: 'K slipped back into the throat and became a catch of breath, the same catch that now sits in the middle of Hawaiʻi, once Savaiki.' }));
  rule('qShift', 'laryngeal', st => cnt(st, 'q') > 4 ? 1 : 0, (st, r) => { const g = !st.n['ʔ'] && r.chance(.5); return {
    name: g ? 'Q becomes a glottal stop' : 'Q advances to k', op: 'sub', map: { q: [g ? 'ʔ' : 'k'] },
    description: g ? 'The deepest consonant sank deeper still and became a catch in the throat, as in Cairo and Damascus.' : 'The deep q climbed forward to join k, and an old distinction closed.' }; });
  rule('uvular', 'laryngeal', st => st.pre('k', 'K') > 8 && !any(st, 'q') ? .6 : 0, () => ({
    name: 'Backing of k before low vowels', op: 'sub', map: { k: ['q'] }, R: ['K'], nL: ['s', 'ŋ'],
    description: 'Before broad, open vowels k was drawn down to the root of the tongue and became a q.' }));
  // — labials and labiovelars —
  rule('kwToP', 'labial', st => cnt(st, 'kʷ ɡʷ') > 3 ? 1.6 : 0, (st, r) => { const p = r.chance(.6); return {
    name: p ? 'Labiovelars become labials' : 'Labiovelars lose their rounding', op: 'sub', map: p ? M('kʷ ɡʷ', 'p b') : M('kʷ ɡʷ', 'k ɡ'),
    description: p ? 'The lips won the tug-of-war inside kw and it became p, the law that divides Welsh pedwar from Latin quattuor.' : 'The rounding of the lips fell away from kw and gw, leaving bare k and g, as in French quatre.' }; });
  rule('labialize', 'labial', st => st.pre('k ɡ', 'u o uː oː') > 5 && !any(st, 'kʷ') ? .6 : 0, () => ({
    name: 'Rounding of k before o and u', op: 'sub', map: M('k ɡ', 'kʷ ɡʷ'), R: ['o', 'ɔ', 'oː', 'ɔː'], nL: ['s'],
    description: 'The lips rounded early for the coming vowel, and k became kw.' }));
  rule('wToV', 'labial', st => cnt(st, 'w') > 4 && !any(st, 'v') ? 1.1 : 0, () => ({
    name: 'W becomes v', op: 'sub', map: { w: ['v'], 'β': ['v'] }, L: ['#', 'V', 'L'], R: ['V'],
    description: 'The lower lip found the teeth and w became v, as in nearly every heir of Latin and Old German.' }));
  rule('wFort', 'labial', st => st.init('w') > 1 ? 1 : 0, (st, r) => { const g = r.chance(.6); return {
    name: g ? 'Initial w hardens to gw' : 'Initial w hardens to b', op: 'sub', map: { w: [g ? 'ɡʷ' : 'b'] }, L: ['#'], R: ['V'],
    description: g ? 'At the start of words w was braced against the back of the mouth, giving the gw of Welsh gwyn, white.' : 'Initial w was squeezed until the lips met, and it became b.' }; });
  rule('vToW', 'labial', st => cnt(st, 'v β') > 4 && !any(st, 'w') ? .7 : 0, () => ({
    name: 'V rounds to w', op: 'sub', map: M('v β', 'w w'), L: ['#', 'V'], R: ['V'],
    description: 'V loosened its bite and became a w.' }));
  rule('phiToF', 'labial', st => cnt(st, 'ɸ β') > 3 ? 1.5 : 0, () => ({
    name: 'Blown consonants meet the teeth', op: 'sub', map: M('ɸ β', 'f v'),
    description: 'A sound once blown between two lips, as if cooling soup, settled against the teeth as f or v.' }));
  rule('bilabial', 'labial', st => cnt(st, 'p') > 6 && !any(st, 'f ɸ') ? .8 : 0, () => ({
    name: 'P loosens into a blown f', op: 'sub', map: M('p pʰ', 'ɸ ɸ'), nL: ['O', 'N'], nR: ['O', '#'],
    description: 'The lips no longer quite closed for p, and the air slipped through as a soft blown f.' }));
  // — dentals —
  rule('thStop', 'fortition', st => cnt(st, 'θ ð') > 4 ? 1.2 : 0, () => ({
    name: 'Th hardens to t and d', op: 'sub', map: M('θ ð', 't d'),
    description: 'The rare lisping th gave way to plain t and d, as it has in every Germanic language but English and Icelandic.' }));
  rule('thSib', 'lenition', st => cnt(st, 'θ') > 3 ? .9 : 0, (st, r) => { const f = r.chance(.35); return {
    name: f ? 'Th moves to the lips' : 'Th becomes s', op: 'sub', map: f ? M('θ ð', 'f v') : M('θ ð', 's z'),
    description: f ? 'Th drifted forward to the lips and became f, as in Cockney fink for think.' : 'The tongue slipped back behind the teeth and th sharpened into s.' }; });
  rule('dToTh', 'lenition', st => st.after('t', 'V') > 9 && !any(st, 'θ') ? .5 : 0, () => ({
    name: 'Lenition of t after vowels', op: 'sub', map: { t: ['θ'] }, L: ['V'], R: ['V', '#', 'L'],
    description: 'After a vowel t softened to th, as it does today in Welsh and Hebrew.' }));
  // — liquids —
  rule('rhotacism', 'liquid', st => st.inter('z s') > 3 ? 1.1 : 0, st => { const R = st.n['ɾ'] > st.n.r ? 'ɾ' : 'r'; return {
    name: 'Rhotacism', op: 'sub', map: st.inter('z') > 2 ? { z: [R] } : { s: [R], z: [R] }, ...VV,
    description: 'Between vowels the buzz of s turned into r, the law that gives English was beside were, and Latin flos beside floris.' }; });
  rule('lToR', 'liquid', st => st.inter('l') > 6 ? .6 : 0, st => ({
    name: 'L becomes r between vowels', op: 'sub', map: { l: [st.n.r > st.n['ɾ'] ? 'r' : 'ɾ'] }, ...VV,
    description: 'Between vowels l was tapped rather than held and passed over into r, as Latin sol became Romanian soare.' }));
  rule('rToL', 'liquid', st => st.init('r ɾ') > 3 ? .4 : 0, () => ({
    name: 'Initial r becomes l', op: 'sub', map: M('r ɾ', 'l l'), L: ['#'],
    description: 'At the head of words r smoothed itself out into l.' }));
  rule('lVocal', 'liquid', st => st.codaN('l') > 4 ? 1.2 : 0, () => ({
    name: 'Dark l dissolves into w', op: 'sub', map: { l: ['w'] }, L: ['V'], R: ['C', '#'],
    description: 'L at the end of a syllable hollowed out into a w, as Latin alba became French aube.' }));
  rule('rLoss', 'liquid', st => st.codaN('r ɾ') > 5 ? 1 : 0, () => ({
    name: 'Loss of r with lengthening', op: 'coda', set: ['r', 'ɾ'], R: ['C', '#'], len: true, shrink: 1,
    description: 'R fell silent at the end of the syllable and left its length behind in the vowel, as in southern English car.' }));
  rule('liquidMeta', 'liquid', st => st.liq > 3 ? 1.2 : 0, (st, r) => ({
    name: 'Liquid metathesis', op: 'meta', set: ['l', 'r', 'ɾ'], len: r.chance(.4),
    description: 'R and l leapt over their vowel to join the consonant in front, the hop that separates Slavic grad from Germanic garden.' }));
  rule('lateral', 'liquid', st => st.init('l') > 3 && !any(st, 'ɬ') ? .5 : 0, () => ({
    name: 'Initial l becomes breathy', op: 'sub', map: { l: ['ɬ'] }, L: ['#'], R: ['V'],
    description: 'At the start of words l lost its voice and became the whispered ll of Welsh Llanelli.' }));
  rule('lateralLoss', 'liquid', st => cnt(st, 'ɬ') > 4 ? .9 : 0, (st, r) => { const s = r.chance(.5); return {
    name: s ? 'Whispered l becomes sh' : 'Whispered l regains its voice', op: 'sub', map: { 'ɬ': [s ? 'ʃ' : 'l'] },
    description: s ? 'The air rushing past the sides of the tongue moved to its middle, and the whispered l became sh.' : 'The whispered l fell back in with its ordinary neighbour.' }; });
  rule('liquidDissim', 'liquid', st => st.twoLiq > 2 ? 1 : 0, () => ({
    name: 'Dissimilation of liquids', op: 'dissim', set: ['r', 'ɾ'], which: 'first', map: { r: ['l'], 'ɾ': ['l'] },
    description: 'Two r sounds in one word were a tongue-twister, so the first became l, as Latin peregrinus became pilgrim.' }));
  rule('rTrill', 'liquid', st => cnt(st, 'ɾ') > 10 && !any(st, 'r') ? .35 : 0, () => ({
    name: 'Strengthening of r', op: 'sub', map: { 'ɾ': ['r'] },
    description: 'A single tap of the tongue grew into a proud rolling trill.' }));
  rule('rTap', 'liquid', st => cnt(st, 'r') > 10 && !any(st, 'ɾ') ? .3 : 0, () => ({
    name: 'Weakening of r to a tap', op: 'sub', map: { r: ['ɾ'] }, description: 'The rolling r was cut down to a single light tap.' }));
  // — nasals —
  rule('nasalVowels', 'nasal', st => st.codaN('m n ŋ ɲ') > 7 && !st.nasV ? 1 : 0, (st, r) => { const fin = r.chance(.3); return {
    name: 'Nasalization of vowels', op: 'nasal', R: fin ? ['#'] : ['C', '#'], shrink: 1,
    description: 'N and m sank into the vowel before them and left it humming through the nose, as in French bon vin blanc.' }; });
  rule('denasal', 'nasal', st => st.nasV > 5 ? 1.3 : 0, (st, r) => r.chance(.55) ? {
    name: 'Nasal vowels unpack', op: 'unnasal', fin: r.pick(['n', 'n', 'ŋ']),
    description: 'Speakers let the hum trail after the vowel instead of through it, and a new n condensed at the syllable’s end.' } : {
    name: 'Loss of nasal vowels', op: 'sub', map: { [NI]: ['iː'], [NU]: ['uː'], [NE]: ['eː'], [NO]: ['oː'], [NA]: ['aː'] },
    description: 'The nose closed and the humming vowels became ordinary long ones, erasing the last trace of a lost n.' });
  rule('finalNasal', 'nasal', st => st.fin('m n') > 6 ? .8 : 0, (st, r) => { const g = !st.n['ŋ'] || r.chance(.4); return {
    name: g ? 'Final nasals sink back' : 'Final m becomes n', op: 'sub', map: g ? { n: ['ŋ'] } : { m: ['n'], 'ɲ': ['n'] }, R: ['#'],
    description: g ? 'N at the end of a word slid to the back of the mouth and rang out as ng.' : 'At the end of words m became n, as happened to Greek, and to the endings of Old English.' }; });
  rule('ngLoss', 'nasal', st => cnt(st, 'ŋ') > 6 && st.init('ŋ') > 1 ? .8 : 0, () => ({
    name: 'Initial ng gives way', op: 'sub', map: { 'ŋ': ['n'] }, L: ['#', 'V'], R: ['V'],
    description: 'The ng that once could open a word drifted forward and settled as an n, as the old Polynesian ng did in Hawaiian.' }));
  rule('nasalAssim', 'nasal', st => st.pair2('m', 't d k ɡ s') + st.pair2('n', 'p b f') > 2 ? .9 : 0, () => ({
    name: 'Nasals match their neighbour', op: 'fuse', map: (() => { const o = {}; for (const n of ['m', 'n', 'ŋ']) for (const c of words('p b t d k ɡ f v s ts tʃ dʒ x ɸ θ')) if (HOMORG(c) !== n) o[n + ' ' + c] = [HOMORG(c), c]; return o; })(),
    shown: 'm > n, n > m / _C (same place)', description: 'M and n took on the position of the consonant that followed, the laziness that turned in-possible into impossible.' }));
  // — clusters —
  rule('initCluster', 'cluster', st => st.initClus > 6 ? .8 * st.lossW : 0, () => ({
    name: 'Simplification of initial clusters', op: 'sub', map: M('k ɡ s ʃ x', '∅ ∅ ∅ ∅ ∅'), L: ['#'], R: ['N', 'S', 'l'], shrink: 1,
    description: 'The first consonant of a crowded opening went silent, like the k that English still writes in knee.' }));
  rule('prothesis', 'cluster', st => st.initPair('s') > 2 ? 1 * st.gainW : 0, (st, r) => ({
    name: 'A vowel before s-clusters', op: 'ins', at: [[['#'], ['s', 'ʃ'], [r.pick(st.n.e ? ['e', 'e', 'i'] : ['i'])], ['C']]],
    description: 'Speakers leaned on a little vowel before tackling s plus a consonant, so that Latin stella became Spanish estrella.' }));
  rule('codaStopToGlide', 'cluster', st => st.pair2('k', 't s') + st.pair2('p', 't s') > 2 ? 1.1 : 0, () => ({
    name: 'K dissolves before t', op: 'sub', map: M('k p', 'j w'), L: ['V'], R: ['t', 's', 'tʰ', 'ts'],
    description: 'K before t melted into a y, as Latin noctem became French nuit.' }));
  rule('codaSpirant', 'cluster', st => st.pair2('k', 't s') + st.pair2('p', 't s') > 2 ? .8 : 0, () => ({
    name: 'Stops soften before t', op: 'sub', map: M('k p q kʷ', 'x f x x'), L: ['V'], R: ['t', 's', 'tʰ', 'ts'],
    description: 'The first of two stops turned to breath, giving the cht of German acht beside Latin octo.' }));
  rule('codaStopLoss', 'cluster', st => st.codaN('p t k b d ɡ') > 10 ? .7 * st.lossW : 0, () => ({
    name: 'Stops lost before consonants', op: 'coda', set: ['p', 't', 'k', 'b', 'd', 'ɡ', 'q'], R: ['O', 'N'], len: true, shrink: 1,
    description: 'Where two consonants met, the first gave way and the vowel before it lengthened to keep the beat.' }));
  rule('finalCLoss', 'cluster', st => st.fin('p t k ʔ s h x') > 8 ? .8 * st.lossW : 0, (st, r) => { const s = r.chance(.5); return {
    name: s ? 'Loss of final fricatives' : 'Loss of final stops', op: 'sub', map: s ? M('s z h x ʃ θ', '∅ ∅ ∅ ∅ ∅ ∅') : M('p t k ʔ q b d ɡ', '∅ ∅ ∅ ∅ ∅ ∅ ∅ ∅'), R: ['#'], shrink: 1,
    description: s ? 'Words began to trail off, and the hiss at the end was the first thing to go.' : 'The last consonant of the word stopped being released and then stopped being heard, as in French petit.' }; });
  rule('excrescent', 'epenthesis', st => st.pair('N', 'L') + st.pair2('m', 't s') + st.pair2('s', 'r ɾ') > 1 ? 1.2 : 0, () => ({
    name: 'Bridging consonants', op: 'ins', at: [[['m'], ['r', 'ɾ', 'l'], ['b']], [['n'], ['r', 'ɾ'], ['d']], [['s'], ['r', 'ɾ'], ['t']], [['m'], ['t', 's'], ['p']], [['ŋ'], ['l', 'r', 'ɾ'], ['ɡ']]],
    description: 'A new stop appeared as a stepping stone between two awkward neighbours, like the b in English thimble and the d in thunder.' }));
  rule('anaptyxis', 'epenthesis', st => st.clus > 14 ? 1.1 * st.gainW : 0, (st, r) => { const son = r.chance(.6); return {
    name: 'A vowel slips into clusters', op: 'echo', where: 'in', after: son ? ['L'] : ['S', 'O'], before: son ? ['C'] : ['L', 'N', 'S'],
    description: 'Crowded consonants were prised apart by an echo of the nearest vowel, the way an Irish speaker says fillum for film.' }; });
  rule('initEcho', 'epenthesis', st => st.initClus > 6 ? .7 * st.gainW : 0, () => ({
    name: 'Initial clusters open up', op: 'echo', where: 'start', after: ['O'], before: ['L', 'N', 'v'],
    description: 'A copy of the vowel stepped into the cluster at the head of the word, so that something like bran became baran.' }));
  rule('paragoge', 'epenthesis', st => st.finC > .45 ? .9 * st.gainW * (st.finC) : 0, (st, r) => { const m = r.int(3); return {
    name: m === 0 ? 'Words gain an echoing vowel' : 'Words gain a final vowel', op: 'echo', where: 'end', after: m === 2 ? ['R'] : ['C'], v: m === 0 ? null : r.pick(['e', 'a', 'i', 'u'].filter(v => st.n[v]).concat('a')),
    description: m === 0 ? 'No word could end on a consonant any more, so each one closed with a soft echo of its last vowel.' : 'Consonants at the ends of words were given a vowel to lean on, as in Italian, where even film may come out as filme.' }; });
  // — vowel loss —
  rule('apocope', 'vowelLoss', st => st.finV > .4 ? 1.7 * st.lossW : 0, (st, r) => { const t = r.int(3); return {
    name: ['Loss of final vowels', 'Loss of final high vowels', 'Loss of final e and o'][t], op: 'vdel', set: [['VL'], ['i', 'u', 'ɨ', 'y'], ['e', 'o', 'ə', 'ɛ', 'ɔ']][t], R: ['#'], min: 2, shrink: 1,
    description: ['Words lost their last vowel wherever the consonants left behind could still be said, as every English word with a silent e remembers.', 'The thin vowels i and u flickered out at the ends of words.', 'The middling vowels at the ends of words went out like candles, as they did in Catalan.'][t] }; });
  rule('syncope', 'vowelLoss', st => st.syl > 2.05 ? 1.5 * st.lossW : 0, () => ({
    name: 'Loss of unstressed middle vowels', op: 'vdel', set: ['VL'], L: ['C'], R: ['C'], st: 'u', min: 3, shrink: 1,
    description: 'Vowels hurried over in the middle of long words disappeared, as the second e of every has.' }));
  rule('pretonic', 'vowelLoss', st => st.stress !== 'initial' && st.syl > 1.9 && st.initClus < 10 ? .9 * st.lossW : 0, () => ({
    name: 'Loss of vowels before the stress', op: 'vdel', set: ['VL'], L: ['C'], R: ['C'], st: 'u', pos: 'first', min: 2, shrink: 1,
    description: 'Rushing toward the stressed syllable, speakers skipped the vowel before it, as in English s’pose and p’lice.' }));
  rule('schwaLoss', 'vowelLoss', st => cnt(st, 'ə') > 6 ? 1.6 * st.lossW : 0, () => ({
    name: 'Loss of the murmured vowel', op: 'vdel', set: ['ə'], min: 2, shrink: 1,
    description: 'The faint uh that so many vowels had shrunk to finally fell silent.' }));
  // — vowel quality —
  rule('reduction', 'vowelRed', st => st.syl > 1.6 && cnt(st, 'ə') < 5 && st.finV > .3 ? .9 : 0, (st, r) => { const fin = r.chance(.5); return {
    name: fin ? 'Final vowels fade to a murmur' : 'Unstressed vowels fade to a murmur', op: 'sub', map: M('a e o ɛ ɔ ɑ', 'ə ə ə ə ə ə'), st: 'u', pos: fin ? 'last' : 'nonfirst',
    description: 'Away from the stress, clear vowels lost their colour and collapsed into the neutral uh of sofa.' }; });
  rule('schwaFill', 'vowelRed', st => cnt(st, 'ə') > 4 ? 1.1 : 0, (st, r) => { const v = r.pick(['a', 'e', 'o', 'ɨ', 'a', 'e']); return {
    name: 'The murmured vowel finds a colour', op: 'sub', map: { 'ə': [v] },
    description: `The colourless uh took on a definite shape again, and everywhere it stood speakers now said ${v === 'ɨ' ? 'a tight, central i' : v}.` }; });
  rule('unstressedRaise', 'vowelRed', st => cnt(st, 'e o') > 14 ? .9 : 0, () => ({
    name: 'Raising of unstressed e and o', op: 'sub', map: M('e o', 'i u'), st: 'u',
    description: 'Out of the spotlight, e and o closed to i and u, as they do in the speech of Lisbon.' }));
  rule('highLower', 'vowelRed', st => cnt(st, 'i u') > 20 ? .8 : 0, (st, r) => { const c = r.chance(.5); return {
    name: c ? 'Lowering of i and u in closed syllables' : 'Lowering of final i and u', op: 'sub', map: M('i u', 'e o'), ...(c ? { syl: 'closed' } : { R: ['#'] }),
    description: c ? 'In syllables shut by a consonant, i and u sagged to e and o, as Latin piscem became Italian pesce.' : 'At the ends of words i and u relaxed downward into e and o.' }; });
  rule('iUmlaut', 'umlaut', st => st.uml('u o a ɔ ɑ', 'I') > 4 ? 2 : 0, () => ({
    name: 'I-umlaut', op: 'umlaut', trig: ['I'], map: withLong(M('u o a ɔ ɑ', 'y ø e œ ɛ')),
    description: 'Vowels leaned forward in anticipation of an i in the next syllable, the same whisper from the future that turned foot into feet.' }));
  rule('aUmlaut', 'umlaut', st => st.uml('i u', 'M') > 4 ? 1.1 : 0, () => ({
    name: 'A-mutation', op: 'umlaut', trig: ['M'], map: withLong(M('i u', 'e o')),
    description: 'An a in the next syllable pulled i and u down toward itself, which is why Old Norse and English say horn and not hurn.' }));
  rule('uUmlaut', 'umlaut', st => st.uml('a e i', 'u uː w') > 4 ? .8 : 0, (st, r) => ({
    name: 'U-umlaut', op: 'umlaut', trig: ['u', 'uː', 'w'], map: withLong(r.chance(.5) ? M('a ɑ', 'ɔ ɔ') : M('a e i', 'ɔ ø y')),
    description: 'Lips rounded early for an approaching u, colouring the vowel before it, as in Icelandic, where many a barn makes börn.' }));
  rule('harmony', 'umlaut', st => st.syl > 1.8 && st.disharm > 12 && any(st, 'y ø œ') ? 1.2 : 0, () => ({
    name: 'Vowel harmony', op: 'harmony', front: ['y', 'ø', 'e', 'ɛ', 'œ'], back: ['u', 'o', 'a', 'ɑ', 'ɔ'],
    toFront: { u: 'y', o: 'ø', a: 'ɛ', 'ɔ': 'œ', 'uː': 'yː', 'oː': 'øː', 'aː': 'ɛː', 'ɔː': 'œː' }, toBack: { y: 'u', 'ø': 'o', 'œ': 'ɔ', 'ɛ': 'a', 'yː': 'uː', 'øː': 'oː', 'œː': 'ɔː', 'ɛː': 'aː' },
    shown: 'V > [αfront] / [αfront]C₀_', description: 'The first vowel of a word set the key and all the later ones tuned themselves to it, as in Finnish and Turkish.' }));
  rule('unround', 'vowelShift', st => cnt(st, 'y ø œ yː øː œː') > 7 ? 1 : 0, () => ({
    name: 'Unrounding of front vowels', op: 'sub', map: withLong(M('y ø œ', 'i e ɛ')),
    description: 'The lips stopped pouting for ü and ö, which became plain i and e, as they did in English.' }));
  rule('uFront', 'vowelShift', st => cnt(st, 'u uː') > 10 && !any(st, 'y yː') ? .9 : 0, (st, r) => ({
    name: 'Fronting of u', op: 'sub', map: M('u uː', 'y yː'), nR: ['K', 'w'], ...(r.chance(.4) ? { st: 's' } : {}),
    description: 'U drifted toward the front of the mouth while the lips stayed round, giving the vowel of French lune.' }));
  rule('uCentral', 'vowelShift', st => cnt(st, 'u i') > 22 && !any(st, 'ɨ') ? .6 : 0, (st, r) => ({
    name: 'Centring of short ' + (st.n.u > st.n.i ? 'u' : 'i'), op: 'sub', map: { [st.n.u > st.n.i ? 'u' : 'i']: ['ɨ'] }, syl: r.chance(.6) ? 'closed' : undefined, nR: ['j', 'w'],
    description: 'A crisp vowel slackened into the dull, central y of Polish and Welsh.' }));
  rule('centralI', 'vowelShift', st => cnt(st, 'ɨ ɨː') > 5 ? .9 : 0, (st, r) => { const u = r.chance(.25); return {
    name: 'The central vowel ' + (u ? 'rounds' : 'comes forward'), op: 'sub', map: u ? M('ɨ ɨː', 'u uː') : M('ɨ ɨː', 'i iː'),
    description: 'The dull vowel in the middle of the mouth could not hold its ground and joined its brighter neighbour.' }; });
  rule('aFront', 'vowelShift', st => cnt(st, 'a') > 35 && !st.recent.includes('monoph') ? 1.1 : 0, (st, r) => { const op = r.chance(.5), t = st.n['ɛ'] ? 'ɛ' : r.pick(['ɛ', 'e']); return {
    name: op ? 'Fronting of a in open syllables' : 'Fronting of a away from the throat', op: 'sub', map: { a: [t] }, ...(op ? { st: 's', syl: 'open' } : { nR: ['k', 'ɡ', 'x', 'q', 'w', 'l', 'ŋ', 'ʔ', 'h', '#'], nL: ['k', 'ɡ', 'x', 'q', 'w', 'h', 'ʔ'] }),
    description: op ? 'Where the syllable stood open, a brightened toward e, as Latin mare became French mer.' : 'A brightened toward e everywhere except beside consonants made at the back of the mouth, which held it in place.' }; });
  rule('aRound', 'vowelShift', st => cnt(st, 'a') > 35 ? 1.1 : 0, (st, r) => { const lab = st.n.o + st.n['ɔ'] > 45 || r.chance(.6); return {
    name: lab ? 'Rounding of a beside labials' : 'Rounding of stressed a', op: 'sub', map: { a: [st.n['ɔ'] || r.chance(.4) ? 'ɔ' : 'o'] }, ...(lab ? { L: ['w', 'p', 'b', 'm', 'f', 'v', 'kʷ', 'ɡʷ', 'ɸ', 'β'] } : { st: 's', syl: 'closed' }),
    description: lab ? 'Lips already pursed for the consonant stayed pursed for the vowel, so wa was heard as wo, as in English want.' : 'Stressed a in a closed syllable darkened and rounded toward o.' }; });
  rule('midOpen', 'vowelShift', st => cnt(st, 'e o') > 20 && !any(st, 'ɛ ɔ') ? .8 : 0, () => ({
    name: 'Opening of e and o in closed syllables', op: 'sub', map: M('e o', 'ɛ ɔ'), syl: 'closed',
    description: 'E and o split in two: bright where the syllable was open, broad where a consonant closed it.' }));
  rule('openMerge', 'vowelShift', st => cnt(st, 'ɛ ɔ ɛː ɔː') > 6 ? .8 : 0, (st, r) => { const up = r.chance(.55); return {
    name: up ? 'Open and close e and o merge' : 'Open e and o fall to a', op: 'sub', map: withLong(up ? M('ɛ ɔ œ', 'e o ø') : M('ɛ ɔ', 'a a')), ...(up ? {} : { st: 'u' }),
    description: up ? 'Two shades of e and two shades of o had been told apart for centuries, and then nobody could tell them apart.' : 'Away from the stress the broad vowels dropped all the way open to a, as in the Russian of Moscow.' }; });
  rule('nasalRaise', 'vowelShift', st => st.pre('e o', 'N') > 5 ? .8 : 0, () => ({
    name: 'Raising before nasals', op: 'sub', map: withLong(M('e o ɛ ɔ', 'i u i u')), R: ['N'],
    description: 'Before m and n, e closed to i and o to u, just as many Americans say pin and pen alike.' }));
  rule('vowelRotation', 'vowelShift', st => st.nV <= 10 && cnt(st, 'a') > 20 && cnt(st, 'e o') > 10 ? .5 : 0, () => ({
    name: 'The short vowels rotate', op: 'sub', map: M('a e i', 'ɔ a e'), st: 's',
    description: 'Like dancers in a ring, i stepped down to e, e to a, and a swung back toward o, much as is happening now around the Great Lakes.' }));
  // — length and diphthongs —
  rule('greatShift', 'vowelShift', st => st.longV > 22 ? 1.9 : 0, () => ({
    name: 'The great vowel shift', op: 'sub', map: M('iː uː eː oː ɛː ɔː aː ɑː yː', 'a+j a+w iː uː eː oː ɛː ɔː o+j'), nR: ['j', 'w'],
    description: 'Every long vowel climbed one rung up the mouth, and the two already at the top broke into diphthongs, exactly the upheaval that parted English time from its spelling.' }));
  rule('longABack', 'vowelShift', st => cnt(st, 'aː') > 9 ? 1.1 : 0, () => ({
    name: 'Rounding of long a', op: 'sub', map: M('aː ɑː ɔː', 'ɔː ɔː oː'),
    description: 'Long a darkened toward o, as Old English stān became stone.' }));
  rule('longAFront', 'vowelShift', st => cnt(st, 'aː') > 9 ? .8 : 0, () => ({
    name: 'Fronting of long a', op: 'sub', map: M('aː ɛː', 'ɛː eː'), 
    description: 'Long a brightened toward e, the change by which Athenians said mētēr where other Greeks kept mātēr.' }));
  rule('longMidRaise', 'vowelShift', st => cnt(st, 'eː oː') > 8 ? .8 : 0, () => ({
    name: 'Raising of long e and o', op: 'sub', map: M('eː oː ɛː ɔː', 'iː uː eː oː'),
    description: 'Long e and o closed to ee and oo, the reason English meet and moon are spelled one way and said another.' }));
  rule('monoph', 'vowelShift', st => st.diph > 6 ? 1.3 : 0, (st, r) => { const open = r.chance(.35); return {
    name: 'Diphthongs become simple vowels', op: 'fuse', map: Object.assign({}, ...['a', 'ɑ', 'aː'].map(a => ({ [a + ' j']: [open ? 'ɛː' : 'eː'], [a + ' w']: [open ? 'ɔː' : 'oː'] })), { 'e j': ['iː'], 'o w': ['uː'], 'ɛ j': ['eː'], 'ɔ w': ['oː'], 'o j': ['eː'], 'ɔ j': ['øː'], 'e w': ['øː'], 'ɛ w': ['øː'], 'u j': ['yː'], 'i w': ['yː'] }), R: ['C', '#'],
    description: 'Gliding vowels were ironed flat: ai settled as long e and au as long o, as in French, where both spellings survive the sounds.' }; });
  rule('midBreak', 'vowelShift', st => st.longV > 8 && cnt(st, 'eː oː ɛː ɔː') > 6 ? 1.1 : 0, (st, r) => { const fall = r.chance(.6); return {
    name: 'Breaking of long e and o', op: 'sub', map: fall ? M('eː oː ɛː ɔː', 'e+j o+w a+j a+w') : M('eː oː ɛː ɔː', 'i+e u+o j+a w+a'), nR: ['j', 'w'],
    description: fall ? 'Long e and o could not hold still and curled at the end into ey and ow, as English day and go still do.' : 'Long e and o split in two, opening as they went, like Italian and Finnish uo.' }; });
  rule('highBreak', 'vowelShift', st => cnt(st, 'iː uː') > 9 ? .7 : 0, () => ({
    name: 'Breaking of long i and u', op: 'sub', map: M('iː uː yː', 'a+j a+w o+j'), nR: ['j', 'w'],
    description: 'Long ee and oo unfolded into ai and au, as they did on their own in German, Dutch and English.' }));
  rule('shortBreak', 'epenthesis', st => cnt(st, 'e o ɛ ɔ') > 16 && st.initClus < 14 ? .8 * st.gainW : 0, (st, r) => ({
    name: 'Breaking of stressed e and o', op: 'sub', map: M('e o ɛ ɔ', `j+e w+${r.pick(['e', 'o'])} j+e w+o`), st: 's', syl: 'open', L: ['O', '#', 'm', 'n'],
    description: 'Under stress e and o cracked open into ye and we, as Latin petra and bona became Spanish piedra and buena.' }));
  rule('openLength', 'length', st => st.longV < 12 && st.syl > 1.6 ? 1.1 : 0, () => ({
    name: 'Lengthening in open syllables', op: 'sub', map: M('a e i o u ɛ ɔ y ø ɑ œ ɨ', 'aː eː iː oː uː ɛː ɔː yː øː ɑː œː ɨː'), st: 's', R: ['C'], syl: 'open',
    description: 'Stressed vowels with no consonant at their back stretched out to fill the syllable, as in English name.' }));
  rule('shorten', 'length', st => st.longV > 14 ? .9 + Math.max(0, st.longV - 45) / 25 : 0, (st, r) => { const all = st.longV < 45 && r.chance(.4), cl = r.chance(.5); return {
    name: all ? 'Loss of vowel length' : cl ? 'Shortening in closed syllables' : 'Shortening of unstressed vowels', op: 'sub', map: Object.fromEntries(VOWELS.filter(isLong).map(v => [v, [QUAL[v]]])), ...(all ? {} : cl ? { syl: 'closed' } : { st: 'u' }),
    description: all ? 'The old difference between long and short vowels stopped mattering, and words once told apart by a held breath fell together.' : cl ? 'Long vowels were clipped before a pair of consonants, which is why English keep has kept.' : 'Only the stressed syllable could still afford a long vowel.' }; });
  rule('stressShift', 'length', st => st.syl > 1.8 ? .55 : 0, (st, r) => { const to = r.pick(['initial', 'penult', 'final'].filter(s => s !== st.stress)); return {
    name: { initial: 'Stress moves to the first syllable', penult: 'Stress moves to the last syllable but one', final: 'Stress moves to the last syllable' }[to], op: 'sub', setStress: to, stress: to, map: M('a e i o u ɛ ɔ', 'aː eː iː oː uː ɛː ɔː'), st: 's', R: ['C', '#'], syl: 'open',
    description: { initial: 'The beat of the language jumped to the front of every word and drew out its vowel, as happened at the dawn of Germanic.', penult: 'The beat settled on the last syllable but one, and the vowel there swelled to carry it, as in Polish and Welsh.', final: 'The beat ran on to the end of the word and lengthened the vowel it landed on, as in French.' }[to] }; });
  // — hiatus —
  rule('glideForm', 'hiatus', st => st.hiat > 4 ? 1.5 : 0, () => ({
    name: 'Vowels in contact become glides', op: 'sub', map: M('i u e o', 'j w j w'), R: ['V'], L: ['C', '#'], nL: ['j', 'w', 'h', 'ʔ', 'ʎ', 'ɲ'],
    description: 'I and u pressed against another vowel shrank into y and w, as Latin filia became Italian figlia.' }));
  rule('hiatusFill', 'hiatus', st => st.hiat > 4 ? 1.2 * st.gainW : 0, (st, r) => { const g = r.pick(['j/w', 'j/w', 'h', 'ʔ', 'ɾ'].filter(x => x !== 'ɾ' || !st.n.r)); return {
    name: 'A consonant parts colliding vowels', op: 'ins', at: g === 'j/w' ? [[['E'], ['V'], ['j']], [['U'], ['V'], ['w']], [['V'], ['V'], ['j']]] : [[['V'], ['V'], [g]]],
    description: 'Where two vowels met, a small consonant sprang up to keep them apart, like the w heard in the middle of going.' }; });
  rule('contraction', 'hiatus', st => st.hiat > 5 ? .8 * st.lossW : 0, () => ({
    name: 'Contraction of neighbouring vowels', op: 'fuse', map: { 'a i': ['eː'], 'a u': ['oː'], 'a e': ['ɛː'], 'a o': ['ɔː'], 'e a': ['ɛː'], 'o a': ['ɔː'], 'e o': ['oː'], 'o e': ['øː'], 'i e': ['iː'], 'u o': ['uː'], 'e i': ['eː'], 'o u': ['oː'], 'i a': ['ɛː'], 'u a': ['ɔː'] },
    shown: 'VV > Vː', description: 'Vowels left standing side by side melted into one long one.' }));
  const RULE_BY_ID = Object.fromEntries(RULES.map(r => [r.id, r]));

  // ───────────────────────────── notation ─────────────────────────────
  function notate(c, st) {
    const env = list => {
      if (!list) return '';
      const out = []; for (const k of list) { if (CNAME[k]) out.push(CNAME[k]); else if (CLS[k]) { for (const p of ALL) if (CLS[k][p] && st.n[p]) out.push(p); } else if (st.n[k] || list.length === 1) out.push(k); }
      const seen = [...new Set(out)].filter((p, i, a) => !(isLong(p) && a.includes(QUAL[p]))); return seen.length === 1 ? seen[0] : seen.length ? `{${seen.slice(0, 7).join(', ')}}` : '';
    };
    if (c.shown) return c.shown;
    if (c.op === 'nasal') return `VN > Ṽ / _${env(c.R)}`;
    if (c.op === 'unnasal') return `Ṽ > VN`;
    if (c.op === 'coda') return `V${env(c.set)} > ${c.len ? 'Vː' : 'V'} / _${env(c.R)}`;
    if (c.op === 'meta') return `CV${env(c.set)}C > C${env(c.set)}${c.len ? 'Vː' : 'V'}C`;
    if (c.op === 'ins') return c.at.slice(0, 3).map(t => `∅ > ${t[2].join('')} / ${env(t[0])}_${env(t[1])}${t[3] ? env(t[3]) : ''}`).filter(s => !s.includes(' / _')).join('; ');
    if (c.op === 'echo') return `∅ > ${c.v || 'Vₓ'} / ${c.where === 'end' ? env(c.after) + '_#' : (c.where === 'start' ? '#' : '') + env(c.after) + '_' + env(c.before)}`;
    if (c.op === 'dissim') return `${env(c.set)} > l / _…${env(c.set)}`;
    let from = [], to = [], ctx;
    if (c.op === 'vdel') { from = [c.set[0] === 'VL' ? 'V' : c.set.filter(p => st.n[p]).join(' ')]; to = ['∅']; }
    else for (const k in c.map) { const ps = k.split(' '); if (ps.every(p => st.n[p]) && (ps.length < 2 || st.pre(ps[0], ps[1]) > 0) && !(isLong(k) && c.map[k[0]] && st.n[k[0]] && c.map[k].length === 1 && c.map[k][0] === c.map[k[0]][0] + 'ː')) { from.push(ps.join('')); to.push(c.map[k].length ? c.map[k].join('') : '∅'); } }
    if (c.op === 'sub' && c.map['aː'] && c.map['aː'][0] === 'a' && c.map['iː'][0] === 'i') { from = ['Vː']; to = ['V']; }
    if (c.op === 'sub' && c.map.a && c.map.a[0] === 'aː') { from = ['V']; to = ['Vː']; }
    if (new Set(to).size === 1) to = [to[0]];
    if (c.op === 'umlaut') ctx = `_C${env(c.trig)}`;
    else {
      const L = env(c.L), R = env(c.R), v = [];
      if (c.st === 's') v.push('stressed'); if (c.st === 'u') v.push('unstressed'); if (c.syl) v.push(c.syl + ' syllable'); if (c.pos === 'last') v.push('final'); if (c.pos === 'nonfirst') v.push('non-initial'); if (c.pos === 'first') v.push('initial');
      ctx = (L || R ? `${L}_${R}` : '') + (v.length ? (L || R ? ` (${v.join(', ')})` : v.join(', ')) : '');
      const no = c.nL ? env(c.nL) + '_' : '', nr = c.nR ? '_' + env(c.nR) : ''; const nots = [no, nr].filter(s => s.length > 1).join(', '); if (nots) ctx += `${ctx ? ' ' : ''}(not ${nots})`;
    }
    return `${from.join(' ')} > ${to.join(' ')}${ctx ? ' / ' + ctx : ''}`;
  }

  // index lists for quick counting: 'k ɡ' or class names -> phoneme indices ('#' = NP)
  const IDXS = new Map(), idxs = s => { let o = IDXS.get(s); if (!o) { o = []; for (const k of words(s)) { if (CLS[k]) for (const q in CLS[k]) o.push(IDX[q]); else o.push(k === '#' ? NP : IDX[k]); } IDXS.set(s, o); } return o; };
  const SETS = new Map(), setOf = s => { let o = SETS.get(s); if (!o) { o = Object.create(null); for (const k of words(s)) o[k] = true; SETS.set(s, o); } return o; };
  const UML = new Map(), umlRule = (s, k) => { const id = s + '|' + k; let c = UML.get(id); if (!c) UML.set(id, (c = { trig: words(k), map: Object.fromEntries(words(s).flatMap(v => [[v, ['a']], [v + 'ː', ['a']]])) })); return c; };

  // ───────────────────────────── the state of a language ─────────────────────────────
  const VK = ALL.map(p => !ISV[p] ? 0 : (isLong(p) ? 1 : 0) | (ORAL_OF[p] ? 2 : 0) | (CLS.E[p] && QUAL[p] !== 'i' ? 4 : 0) | (CLS.K[p] ? 8 : 0)); // vowel bits: long, nasal, front, back
  function stats(forms, lang) {
    const NC = CONSONANTS.length, W = NP + 1, pairs = new Uint16Array(W * W), cnt = new Uint16Array(NP), ini = new Uint16Array(NP), fin = new Uint16Array(NP), mid = new Uint16Array(NP);
    let len = 0, syl = 0, clus = 0, initClus = 0, finV = 0, longV = 0, nasV = 0, diph = 0, hiat = 0, liq = 0, twoLiq = 0, disharm = 0;
    const J = IDX.j, WW = IDX.w, Ll = IDX.l, Rr = IDX.r, Rt = IDX['ɾ'];
    for (const f of forms) {
      const m = f.length; len += m; let r = 0, col = 0, x = IDX[f[0]], prev = NP; ini[x]++;
      for (let i = 0; i < m; i++) {
        const y = i + 1 < m ? IDX[f[i + 1]] : NP, yC = y < NC, yV = y >= NC && y < NP; cnt[x]++; pairs[x * W + y]++;
        if (x >= NC) {
          const v = VK[x]; syl++; longV += v & 1; if (v & 2) nasV++; col |= v; if (yV) hiat++;
          if (yC && (i + 2 >= m || IDX[f[i + 2]] < NC)) { if (y === J || y === WW) diph++; if (i && i + 2 < m && (y === Ll || y === Rr || y === Rt)) liq++; }
        } else { if (yC) { clus++; if (i === 0) initClus++; } if (x === Rr || x === Rt) r++; if (yV && prev >= NC && prev < NP) mid[x]++; }
        prev = x; x = y;
      }
      fin[prev]++; if (prev >= NC) finV++; if (r > 1) twoLiq++; if ((col & 12) === 12) disharm++;
    }
    const n = Object.create(null); for (let i = 0; i < NP; i++) n[ALL[i]] = cnt[i];
    const N = forms.length, sum = (o, s) => { let t = 0; for (const p of idxs(s)) t += o[p]; return t; };
    let nC = 0, nV = 0; for (let i = 0; i < NP; i++) if (cnt[i]) i < NC ? nC++ : nV++;
    const mean = len / N;
    const st = {
      n, len: mean, syl: syl / N, clus, initClus, finV: finV / N, finC: 1 - finV / N, longV, nasV, diph, hiat, liq, twoLiq, disharm, nC, nV,
      stress: lang.stress, recent: lang.recent || [],
      lossW: Math.max(.02, Math.min(1.8, (mean - 4.1) * 1.4)), gainW: Math.max(.1, Math.min(3, (5.3 - mean) * 1.4)),
      init: s => sum(ini, s), fin: s => sum(fin, s), inter: s => sum(mid, s),
      pre: (s, k) => { let t = 0; for (const p of idxs(s)) for (const q of idxs(k)) t += pairs[p * W + q]; return t; },
      pair: (a, b) => st.pre(a, b), pair2: (a, b) => st.pre(a, b), after: (s, k) => st.pre(k, s),
      initPair: p => { let t = 0; for (const f of forms) if (f[0] === p && f.length > 1 && !ISV[f[1]]) t++; return t; },
      codaN: s => { let t = 0; const w = setOf(s); for (const f of forms) for (let i = 1; i < f.length; i++) if (!ISV[f[i]] && ISV[f[i - 1]] && (i + 1 >= f.length || !ISV[f[i + 1]]) && w[f[i]]) t++; return t; },
      uml: (s, k) => { const c = umlRule(s, k); let t = 0; for (const f of forms) if (OPS.umlaut(c, f)) t++; return t; }
    };
    return st;
  }
  const lexForms = lang => { const o = []; for (const k in lang.lex) o.push(lang.lex[k].form); return o; };
  // how many words sound exactly like some unrelated word
  function homophones(forms, roots) {
    const seen = new Map(); let h = 0;
    for (let i = 0; i < forms.length; i++) { const f = forms[i]; let k = 7; for (let j = 0; j < f.length; j++) k = Math.imul(k, 16777619) + IDX[f[j]] | 0; const r = seen.get(k); if (r === undefined) seen.set(k, roots[i]); else if (r !== roots[i]) h++; }
    return h;
  }
  // The few numbers needed to judge whether a proposed law would leave a healthy language behind.
  const CNT = new Int32Array(NP), NCONS = CONSONANTS.length, QIDX = VOWELS.map(v => VOWELS.indexOf(QUAL[v])), LONGI = VOWELS.map(isLong), QC = new Int32Array(VOWELS.length);
  function health(forms) {
    CNT.fill(0); QC.fill(0); let seg = 0, short = 0, clus = 0, hiat = 0, longV = 0, vows = 0, nC = 0, nQ = 0, topC = 0, topV = 0;
    for (const f of forms) { const L = f.length; seg += L; if (L <= 2) short++; let pv = -1; for (let i = 0; i < L; i++) { const x = IDX[f[i]], v = x >= NCONS ? 1 : 0; CNT[x]++; if (v === pv) { if (v) hiat++; else clus++; } pv = v; } }
    for (let i = 0; i < NCONS; i++) if (CNT[i]) { nC++; if (CNT[i] > topC) topC = CNT[i]; }
    for (let i = NCONS; i < NP; i++) if (CNT[i]) { vows += CNT[i]; QC[QIDX[i - NCONS]] += CNT[i]; if (LONGI[i - NCONS]) longV += CNT[i]; }
    for (let i = 0; i < QC.length; i++) if (QC[i]) { nQ++; if (QC[i] > topV) topV = QC[i]; }
    const cons = Math.max(1, seg - vows);
    return { len: seg / forms.length, short, clus, hiat, nC, nQ, topC: topC / cons, topV: topV / Math.max(1, vows), longV: longV / Math.max(1, vows), x: (CNT[IDX.x] + CNT[IDX['ɣ']]) / cons };
  }

  function evolve(rng, lang, year) {
    const concepts = Object.keys(lang.lex), forms = lexForms(lang), roots = concepts.map(c => lang.lex[c].root);
    const st = stats(forms, lang), h1 = health(forms), hom0 = homophones(forms, roots), N = forms.length;
    const recent = lang.recent || [];
    const bent = lang.bent || {};
    const pool = [], ws = [];
    for (const r of RULES) {
      let w = r.w(st); if (!(w > 0)) continue;
      w *= bent[r.fam] === undefined ? 1 : bent[r.fam];
      const at = recent.lastIndexOf(r.id); if (at >= 0) { w *= Math.min(1, .03 + (recent.length - 1 - at) * .04); for (const x of recent) if (x === r.id) w *= .6; }
      if (recent.length && RULE_BY_ID[recent[recent.length - 1]] && RULE_BY_ID[recent[recent.length - 1]].fam === r.fam) w *= .45;
      pool.push(r); ws.push(w);
    }
    for (let t = 0; t < 14 && pool.length; t++) {
      const r = rng.weighted(pool, (x, i) => ws[i]), at = pool.indexOf(r);
      const c = r.make(st, rng); pool.splice(at, 1); ws.splice(at, 1);
      if (!c) continue;
      if (!c.stress) c.stress = lang.stress;
      for (const k in c) if (c[k] === undefined || c[k] === null) delete c[k];
      const after = new Array(N), hit = [];
      for (let i = 0; i < N; i++) { const g = run(c, forms[i]); if (g === null) after[i] = forms[i]; else { after[i] = g; hit.push(i); } }
      if (hit.length < 3) continue;
      const hom = homophones(after, roots);
      if (hom - hom0 > 3 || (hom > hom0 && hom > 5)) continue; // languages resist changes that make too many words alike
      const h2 = health(after), worse = (k, cap) => h2[k] > cap && h2[k] > h1[k], poorer = (k, floor) => h2[k] < floor && h2[k] < h1[k];
      if (poorer('len', 3.75) || worse('len', 6) || worse('short', 6) || worse('longV', .42) || worse('x', .13) || worse('topC', .185) || worse('topV', .5) || poorer('nC', 12) || worse('nC', 26) || poorer('nQ', 4) || worse('nQ', 9) || worse('clus', N * 1.05) || worse('hiat', N * .22)) continue;
      // examples: the clearest ones, spread over the words people care about
      const ex = hit.map(i => [i, (CORE[concepts[i]] || 0) + rng.next() * 1.5 - Math.max(0, forms[i].length - 6)]).sort((a, b) => b[1] - a[1]).slice(0, 5)
        .map(([i]) => ({ concept: concepts[i], before: forms[i], after: after[i] }));
      const { name, description, ...data } = c;
      const ch = { year, id: `${lang.id}:${year}:${r.id}`, rule: r.id, name, notation: notate(c, st), description, examples: ex, reach: hit.length / N, ...data };
      for (let i = 0; i < N; i++) if (after[i] !== forms[i]) lang.lex[concepts[i]].form = after[i];
      for (const k in lang.affixes) { const g = run(c, lang.affixes[k]); if (g) lang.affixes[k] = g; }
      if (c.setStress) lang.stress = c.setStress;
      lang.changes.push(ch); lang.year = year; lang.recent = recent.concat(r.id).slice(-50); PROFILE.delete(lang);
      return ch;
    }
    lang.year = year;
    return null;
  }

  // ───────────────────────────── concepts ─────────────────────────────
  const CONCEPTS = words(`river mountain peak lake bay island cape forest marsh desert plain valley sea
    big small long cold warm high white black red green wet dry deep fast old north south east west stony salt windy
    place village fort ford market field house
    head mouth eye ear nose tooth hand foot bone blood heart tongue back
    mother father child brother person king
    wolf bear deer horse fish bird eagle snake bee cow
    tree oak pine birch apple
    water fire stone wind sun moon star rain snow earth iron gold night
    one two three four five
    cross meet sing burn`);
  const CORE = Object.create(null); words('river mountain lake water sea fire stone sun moon star mother father wolf bear hand foot eye king tree forest night one two three snow').forEach(c => (CORE[c] = 1.2));
  const KINDS = words('river mountain peak lake bay island cape forest marsh desert plain valley village fort ford market field');

  // ───────────────────────────── proto-languages ─────────────────────────────
  // C and V: segment:weight. on = chance of an onset at word start; cl = initial clusters; cm / cf = medial / final codas; syl = weights for 1,2,3 syllables.
  const SCHOOLS = [
    { key: 'atoll', C: 'p2 t3 k3 ʔ1.4 m2 n2 ŋ1.6 f1 h1.6 l2 ɾ1.6 w1 v1', V: 'a5 e3 i3 o3 u3 aː1 oː.7 iː.7 uː.6 eː.6', on: .84, cl: 0, cm: 0, cf: 0, syl: [0, 5, 6], stress: ['penult'] },
    { key: 'taiga', C: 'p2 t3 k3.4 s2.4 h1.4 l2.6 r2 m2 n2.4 j1.4 v1.6', V: 'a4 o2 u2 ɛ2.4 ø1.2 y1.4 i2.4 e1.6 aː.8 uː.6 oː.5 iː.6 yː.4', harmony: true, on: .88, cl: 0, cm: .42, cf: .2, coda: 'l3 n3 s2.4 r2.2 k1.4 h1 t1', fin: 's2 n2.6 l1.4 t1.2 r1.4', syl: [.4, 7, 3], stress: ['initial'] },
    { key: 'sands', C: 'b2 t2 d2 k2 q1.7 ʔ1 s2 z1.2 ʃ1.8 x1.6 ɣ.9 h1.2 m2.4 n2.2 l2.4 r2.6 f1.4 j1 w1 θ.7', V: 'a5 i3 u2.6 aː2.4 iː1.4 uː1.4', on: 1, cl: 0, cm: .5, cf: .72, coda: 'r2 l2 m2 n2 s1.4 b1 d1 q1 f1 k1 ʃ1 x.8', fin: 'r3 l2.6 m2.4 n2.4 d1.6 b1.6 s1.4 t1.2 q1.2 k1.2 ʃ1 x.8 f1', syl: [1.6, 8, 2], stress: ['final', 'penult'] },
    { key: 'steppe', C: 'p2.4 t3 k3 b1 d2 ɡ1.6 kʷ1.2 ɡʷ.7 s3.2 m2.2 n2.6 l2.2 r2.8 w1.8 j1.2 h1', V: 'e4 o3 a3 i1.8 u1.8 eː1 oː.8 aː.8', on: .92, cl: .26, clus: 'st2.4 sp1.4 sk1.6 pr1.4 tr2 kr1.8 br1 dr1.4 ɡr1.2 pl1.2 kl1.4 ɡl1 sn1.2 sm1 sw1 tw.7 sl.8', cm: .5, cf: .55, coda: 'r3 n3 l2.4 s2 m1.4 k1.4', fin: 's3 r2.4 n2.2 t1.4 k1.2 m1.6 l1.4 d.8', finCl: 'nt rt st nk rk lk rn', syl: [2.2, 8, 1], stress: ['initial', 'penult'] },
    { key: 'savanna', C: 'p1.4 b2.4 t2.4 d2 k2.6 ɡ2 m2.6 n2.4 ɲ1 ŋ.8 s2 z1 f1.2 v1 tʃ1 dʒ1 l2.6 w1.6 j1.2', V: 'a5 e2.4 i2.8 o2.4 u2.8 ɛ1 ɔ1', on: .93, cl: 0, cm: .3, nasalOnly: true, cf: 0, syl: [0, 7, 5], stress: ['penult'] },
    { key: 'crags', C: 'p1.6 t2.2 k2.4 b1.6 d1.8 ɡ1.8 q1 kʰ1 tʰ1 ts1.4 dz.7 tʃ1.4 dʒ.7 s2 z1 ʃ1.4 x1.4 ɣ.8 m2.2 n2 l1.8 r2.6 v1.8', V: 'a4 e2.6 i2.6 o2 u2', on: .97, cl: .34, clus: 'kr1.4 ɡr1.4 dr1 tr1 sv1.2 kv1 br1 xr.8 sk1 st1.2 ɡl.8 kl.8 ʃk.6 dv.8 tv.6 sx0 zɡ0 kn.8', cm: .46, cf: .5, coda: 'r3 l2 n2 m1.4 s1 v0 x1 k1', fin: 'r2 l1.4 n1.6 m1.4 s1.4 b1 d1 k1 ts1 x1 tʃ.8 ɡ1', finCl: 'rt rk st rn lx', syl: [2, 7, 2], stress: ['initial', 'penult'] },
    { key: 'mist', C: 'p1.6 t2 k2.4 b2 d2 ɡ2 f1.2 v1.4 θ1.6 ð1 x1.6 s1.8 h1 ɬ1.4 m2.2 n2.6 ŋ.5 l2.4 r2.6 w1.8 j.8', V: 'a3.4 e3 i2.4 o2.4 u1.4 ɨ1.8 aː.8 eː.8 uː.7', on: .86, cl: .22, clus: 'br1.4 ɡl1.2 ɡr1.2 tr1.4 kl1 pr1 kr1 dr1.2 bl1 ɡw1.4 kw.8 pl.8', cm: .45, cf: .62, coda: 'r2.6 l2.2 n2.8 s1.6 m1.2 θ.6 x.6', fin: 'n3 r2.4 θ1.6 x1.4 l2 ð1 s1.4 m1.4 d1.4 ɡ1 v1', finCl: 'nt rθ rn lt rx', syl: [3, 7, 1.4], stress: ['penult', 'initial'] },
    { key: 'cordillera', C: 'p2.4 t2.6 k3 q2 tʃ1.8 s2.4 h1.2 m2.2 n2.2 ɲ1.2 l1.2 ʎ1.4 ɾ2 w2 j1.6', V: 'a5 i3.4 u3.4', on: .92, cl: 0, cm: .48, cf: .32, coda: 'n3 s2.2 l0 ɾ2 k1.6 q1.4 m1.4 j1 w1 p.7', fin: 'n2.4 s2 q1.4 k1.4 j1 ɾ1.6 w.8 m.8', syl: [.3, 7, 3], stress: ['penult'] },
    { key: 'lagoon', C: 't2.6 k2.6 s2.6 ʃ1.2 ts1 h1.4 b1.6 d1.4 ɡ1.6 m2.4 n2.4 ɾ2.4 j1.4 w1 z1', V: 'a4 i3.2 u2.6 e2.2 o3 oː.7 eː.5 aː.4', on: .86, cl: 0, cm: .22, cf: .16, coda: 'n4 m1 s.8 k.8', fin: 'n1', syl: [.2, 6, 6], stress: ['initial', 'penult'] },
    { key: 'mesa', C: 'p2 t2.6 k2.4 kʷ1.4 ʔ.8 ts1.4 tʃ1.6 s1.6 ʃ1.8 ɬ1.4 m2.2 n2.4 l2.2 w1.8 j1.4 x.8', V: 'a4.4 e2.6 i3 o3 aː1.2 iː.8 oː.8 eː.7', on: .88, cl: 0, cm: .44, cf: .42, coda: 'l2.4 n2.4 k1.4 ʃ1.6 s1 tʃ0 w.6', fin: 'ɬ1.4 n2 l2 k1.6 tʃ1 ʃ1.4 t1.2', syl: [1, 7, 3], stress: ['penult'] },
    { key: 'fjord', C: 'p1.2 b2 t2.2 d2 k2.4 ɡ2 f1.6 v1.8 θ1 s2.4 h2 m2 n2.4 l2.4 r2.8 j1.4', V: 'a3 e2 i2.2 o2 u1.8 y1 ø1 aː1 ɔː.6 iː.8 uː.7', on: .92, cl: .28, clus: 'sk1.4 st1.4 br1.4 dr1.2 ɡr1.4 fr1 fl1 fj1 bj.8 tr1 sn1.2 sv1 kn1 hl0 kv.8 θr.8 bl1', cm: .52, cf: .7, coda: 'r3 l2.4 n2.6 s1.8 k1 m1 v.4 ɡ.6', fin: 'r3 n2.2 l1.8 s1.4 k1.4 t1.4 ɡ1.2 d1 m1.2 v.8', finCl: 'rn nd ld rk rd st rɡ lk rt nɡ', syl: [4, 7, .6], stress: ['initial'] },
    { key: 'delta', C: 'p1.8 pʰ1.2 b1.8 t2 tʰ1.3 d2 k2.2 kʰ1.3 ɡ1.6 tʃ1.2 dʒ1.2 s2 h1.4 m2.4 n2.6 ŋ.6 l2.2 ɾ2.4 j1.2 w.8 v1', V: 'a4.4 i2.4 u2.2 e1.6 o1.6 ə1.2 aː2 iː1 uː1', on: .95, cl: .1, clus: 'pɾ1 kɾ1 tɾ1 sw.8 dw.8', cm: .42, cf: .4, coda: 'n3 m2 ɾ2.4 l1.4 s1 k.8 t.8', fin: 'n2.4 m2 ɾ1.8 l1.4 k1 t1.2 ŋ1', syl: [1, 7, 3], stress: ['penult', 'final'] },
    { key: 'orchard', C: 'p2 b1.4 t2.6 d1.4 k2.8 ɡ1.4 ts1 tʃ1 s2.6 ʃ1 z1 m2.4 n2.8 ɲ.7 l2.8 r2.8 ʎ.6 v1.4 f1', V: 'a4 e3.2 i2.8 o3.2 u1.6 ɛ1.2 ɔ1', on: .9, cl: .12, clus: 'pr1 tr1 br1 kr1 pl.8 kl.8 fl.6 st1 sp.7', cm: .36, cf: .12, coda: 'n3 r3 l2.6 s2 m1.2', fin: 'n2 l1.6 r1.6 s1', syl: [0, 7, 4], stress: ['penult'] },
    { key: 'pines', C: 'p1.4 t2.6 k2.8 ʔ1.2 kʷ1 tʃ1 s2 ʃ1.4 h2 m2 n2.8 w2 l1.4 j1.4 ɣ.8 θ.7', V: 'a4 e2 i3 o3 u.8 aː1.2 oː.8 iː.7 ɨ1', on: .82, cl: 0, cm: .34, cf: .45, coda: 'n3 s2 ʃ1.6 h1.4 k1.4 m1', fin: 'n2.4 k2.2 s1.4 t1.4 ʃ1.2 w.8 m1 ʔ.8', syl: [.4, 6, 5], stress: ['penult', 'final', 'initial'] }
  ];
  const parseW = s => words(s).filter(Boolean).map(t => { const m = t.match(/^(.*?)([\d.]+)$/); return m ? [m[1], +m[2]] : [t, 1]; });
  function pickW(rng, list) { let t = 0; for (const x of list) t += x[1]; let k = rng.next() * t; for (const x of list) if ((k -= x[1]) < 0) return x[0]; return list[list.length - 1][0]; }
  const splitCl = s => { const out = []; for (let i = 0; i < s.length;) { let L = 2; while (L > 0 && !CF[s.slice(i, i + L)]) L--; if (!L) break; out.push(s.slice(i, i + L)); i += L; } return out; };

  function makeWord(rng, P, nSyl, bias) {
    const o = []; let key = null;
    for (let k = 0; k < nSyl; k++) {
      const last = k === nSyl - 1;
      if (k === 0 && P.clus.length && rng.chance(P.cl)) o.push(...splitCl(pickW(rng, P.clus)));
      else if (k > 0 || rng.chance(P.on)) {
        let c, t = 0; do c = k === 0 && bias ? rng.pick(bias) : pickW(rng, P.C); while (++t < 8 && (o.includes(c) || (o.length && !ISV[o[o.length - 1]] && c === 'h')));
        if (k > 0 && !ISV[o[o.length - 1]] && CF[o[o.length - 1]].manner === 3 && CF[c].manner <= 2) o[o.length - 1] = HOMORG(c);
        o.push(c);
      }
      let v, t = 0; const c = o[o.length - 1];
      do { v = pickW(rng, P.V); } while (++t < 12 && ((c === 'j' && QUAL[v] === 'i') || (c === 'w' && QUAL[v] === 'u') || (isLong(v) && k > 0 && o.some(isLong)) || (P.harmony && key && !harmonic(key, QUAL[v])) || (o.some(x => QUAL[x] === QUAL[v]) && rng.chance(.35)) || (CF[c] && CF[c].lab && CLS.U[v])));
      if (P.harmony && 'yøɛœuoaɔ'.includes(QUAL[v])) key = key || QUAL[v];
      o.push(v);
      if (last) { if (rng.chance(nSyl === 1 ? Math.max(P.cf, .75) : P.cf) && P.fin.length) { const cl = P.finCl.length && rng.chance(nSyl === 1 ? .35 : .08); o.push(...(cl ? splitCl(rng.pick(P.finCl)) : [pickW(rng, P.fin)])); } }
      else if (rng.chance(P.cm)) { const c2 = P.nasalOnly ? 'n' : pickW(rng, P.coda); if (!isLong(v) || rng.chance(.3)) o.push(c2); }
    }
    return tidy(o);
  }
  const harmonic = (a, b) => { const fr = 'yøœɛ', bk = 'uoaɔɑ'; return !((fr.includes(a) && bk.includes(b)) || (bk.includes(a) && fr.includes(b))); };

  const FAMS = [...new Set(RULES.map(r => r.fam))];
  function createProto(rng, { id, year }) {
    const S = rng.pick(SCHOOLS), jit = l => l.map(([p, w]) => [p, w * rng.range(.45, 1.7)]);
    let C = jit(parseW(S.C)); // lose a couple of the rarer sounds, so no two seeds of one school share an inventory
    const drop = rng.int(4); for (let i = 0; i < drop; i++) { const rare = C.filter(x => x[1] < 1.9); if (rare.length && C.length > 11) { const x = rng.pick(rare); C = C.filter(y => y !== x); } }
    const V = jit(parseW(S.V)), hasC = new Set(C.map(x => x[0]));
    const ok = l => l.filter(x => splitCl(x[0]).every(p => hasC.has(p)) && x[1] > 0);
    const P = { C, V, on: S.on, cl: S.cl * rng.range(.7, 1.3), clus: ok(jit(parseW(S.clus || ''))).filter(x => { const c = splitCl(x[0]); return c.length === 2 && ONSET[c[0]][c[1]]; }), cm: S.cm * rng.range(.7, 1.25), cf: S.cf * rng.range(.75, 1.2), harmony: !!S.harmony, nasalOnly: !!S.nasalOnly,
      coda: ok(jit(parseW(S.coda || 'n1'))), fin: ok(jit(parseW(S.fin || ''))), finCl: ok(parseW(S.finCl || '')).map(x => x[0]) };
    if (!P.coda.length) P.coda = [['n', 1]];
    const lang = { id, parentId: null, born: year, name: '', year, order: rng.chance(.55) ? 'modHead' : 'headMod', stress: rng.pick(S.stress), lex: {}, affixes: {}, changes: [], school: S.key, bent: {}, recent: [] };
    for (const f of FAMS) lang.bent[f] = Math.exp(rng.range(-.8, .8));
    const done = [], syl = S.syl.map((w, i) => [i + 1, w]);
    const tooClose = f => done.some(g => (Math.abs(g.length - f.length) < 2 && f.length + g.length < 13 && (same(f, g) || editDist(f, g) < .85)));
    const add = (concept, form, note) => { done.push(form); lang.lex[concept] = { form, root: `${id}.${concept}`, origin: 'inherited', from: null, since: year, note: note || null }; };
    const labial = words('m b p').filter(p => hasC.has(p)), dental = words('t d p n').filter(p => hasC.has(p)), light = words('m n l t k w s').filter(p => hasC.has(p));
    for (const c of CONCEPTS) {
      if (c === 'stony' || c === 'windy') continue;
      const nursery = c === 'mother' ? labial.slice(0, 1) : c === 'father' ? dental : c === 'child' ? light : null; // mama and papa are as universal as babbling
      let f, t = 0; do { f = makeWord(rng, P, pickW(rng, syl), nursery); t++; } while (t < 60 && (f.length < 3 || f.length > 7 || !valid(f) || tooClose(f)));
      add(c, f);
    }
    const suf = (minC) => { let f, t = 0; do { f = makeWord(rng, { ...P, on: 0, cl: 0, cf: minC ? 1 : P.cf, fin: P.fin.length ? P.fin : [] }, minC && !P.fin.length ? 2 : 1); t++; } while (t < 20 && (f.length < 2 || f.some(isLong))); return f.length < 2 || !valid(f) ? f.filter(x => ISV[x]).concat('n', 'a') : f; };
    const pl = lang.lex.place.form, cut = pl.findIndex(p => ISV[p]); // the place-suffix is the worn stump of the word for 'place'
    lang.affixes = { place: tidy(pl.slice(0, cut + 1).concat(pl[cut + 1] && !ISV[pl[cut + 1]] && (P.cf > .15) && CF[pl[cut + 1]].manner > 1 ? pl[cut + 1] : [])), people: suf(true), small: suf(false), adj: suf(false) };
    if (!valid(lang.affixes.place)) lang.affixes.place = pl.slice(0, 3);
    for (const [adj, base] of [['stony', 'stone'], ['windy', 'wind']]) add(adj, join(lang.lex[base].form, lang.affixes.adj), `from '${base}'`);
    autonym(rng, lang);
    return lang;
  }

  // What people call themselves: usually just 'the people', or after their speech or their country.
  function autonym(rng, lang, not) {
    const srcs = [['person', 'the people', 3], ['tongue', 'the ones who speak', 2], ['river', 'people of the river', 1.4], ['forest', 'people of the forest', 1], ['mountain', 'people of the mountains', 1], ['sea', 'people of the sea', 1], ['plain', 'people of the plains', 1], ['sun', 'people of the sun', 1], ['wolf', 'people of the wolf', .8], ['bear', 'people of the bear', .7], ['horse', 'people of the horse', .8], ['north', 'people of the north', .7], ['east', 'people of the east', .7], ['south', 'people of the south', .7], ['west', 'people of the west', .7], ['fire', 'people of the fire', .8], ['star', 'people of the stars', .7], ['stone', 'people of the stone', .7], ['old', 'the old people', .6], ['high', 'the high ones', .6], ['eagle', 'people of the eagle', .7], ['valley', 'people of the valley', .8]];
    const mine = srcs.filter((x, i) => i % 4 === lang.id % 4); // neighbours born together do not choose the same name
    let best = null, bs = 1e9;
    for (let t = 0; t < 8; t++) {
      const [c, g] = rng.weighted(mine, x => x[2] * (not && not.includes(x[0]) ? .02 : 1)), bare = c === 'person' && rng.chance(.4);
      const f = bare ? lang.lex[c].form : join(lang.lex[c].form, lang.affixes.people), s = spell(f);
      const bad = Math.abs(s.length - 6.5) + (/[^a-zäöüāēīōū]/.test(s) ? 1.5 : 0) + (/[^aeiouyäöüāēīōūàèòëêôâœȳãẽĩõũ']{4}/.test(s) ? 3 : 0) + rng.next();
      if (bad < bs) { bs = bad; best = [f, g, c]; }
    }
    lang.name = capital(spell(best[0])); lang.nameForm = best[0].slice(); lang.nameGloss = best[1]; lang.nameRoots = (not || []).concat(best[2]).slice(-6);
  }

  function daughter(rng, lang, { id, year }) {
    const d = Object.assign({}, lang, { id, parentId: lang.id, born: year, year: Math.max(lang.year, year), lex: {}, affixes: {}, changes: lang.changes.slice(), bent: {}, recent: (lang.recent || []).slice() });
    for (const k in lang.lex) { const e = lang.lex[k]; d.lex[k] = Object.assign({}, e, { form: e.form.slice() }); if (e.parts) d.lex[k].parts = e.parts.slice(); }
    for (const k in lang.affixes) d.affixes[k] = lang.affixes[k].slice();
    for (const f of FAMS) d.bent[f] = Math.max(.25, Math.min(4, Math.pow(lang.bent[f] || 1, .5) * Math.exp(rng.range(-1.1, 1.1)))); // each branch acquires habits of its own
    autonym(rng, d, lang.nameRoots);
    return d;
  }

  // ───────────────────────────── joining, wearing, borrowing ─────────────────────────────
  function join(a, b, link) {
    if (!a.length) return b.slice(); if (!b.length) return a.slice();
    let x = a.slice(), y = b;
    const l = x[x.length - 1], r = y[0];
    if (ISV[l] && ISV[r]) {
      const q = QUAL[l];
      if (q === QUAL[r]) x.pop();
      else if (x.length > 2 && !isLong(l) && nVow(x) > 1) x.pop();
      else if (CLS.E[q]) x.push('j'); else if (CLS.U[q]) x.push('w'); else y = b.slice(1).length && nVow(b) > 1 ? b.slice(1) : ['j'].concat(b);
    } else if (!ISV[l] && !ISV[r]) {
      let i = x.length; while (i > 0 && !ISV[x[i - 1]]) i--; let j = 0; while (j < y.length && !ISV[y[j]]) j++;
      const f = x.concat(y); if (l !== r && !runOk(f, i, x.length + j)) { if (x.length - i + j > 3 || (x.length - i >= 2 && j >= 1)) x = x.concat(link || QUAL[x[i - 1]]); }
    }
    return tidy(x.concat(y));
  }
  // In a long compound only the stressed syllable keeps its vowel length.
  function clip(lang, f) {
    const n = nVow(f); if (n < 3) return f; const si = stressOf(lang.stress, n); let k = -1;
    return tidy(f.map(p => ISV[p] && ++k !== si && isLong(p) ? QUAL[p] : p));
  }
  const formOf = p => Array.isArray(p) ? p : p.form;
  function compound(lang, parts) {
    const suf = parts.filter(p => p.suffix), free = parts.filter(p => !p.suffix);
    const seq = (lang.order === 'headMod' ? free.slice().reverse() : free).concat(suf);
    let f = formOf(seq[0]).slice(); for (let i = 1; i < seq.length; i++) f = join(f, formOf(seq[i]));
    return seq.length > 1 ? clip(lang, f) : f;
  }

  function wear(rng, lang, form) {
    let f = form.slice();
    const steps = f.length > 9 ? 2 : 1;
    for (let s = 0; s < steps; s++) {
      const n = nVow(f); if (f.length < 5) break;
      const si = stressOf(lang.stress, n), out = [], put = (g, w) => { g = tidy(g); if (valid(g) && g.length >= 3 && g.length < f.length) out.push([g, w]); };
      let g = OPS.vdel({ set: ['V'], R: ['#'], st: 'u', min: 2 }, f, n, si); if (g) put(g, 3);
      g = OPS.vdel({ set: ['V'], L: ['C'], R: ['C'], st: 'u', min: 3 }, f, n, si); if (g) put(g, 4);
      let k = -1;
      for (let i = 0; i < f.length; i++) {
        if (ISV[f[i]]) { k++; continue; }
        const l = f[i - 1], r = f[i + 1];
        if (l && r && ISV[l] && ISV[r]) { if (inEnv(['ɣ', 'ð', 'β', 'v', 'h', 'ʔ', 'w', 'j', 'ɡ', 'd', 'x'], f[i])) put(f.slice(0, i).concat(f.slice(i + (k >= 0 && k + 1 !== si ? 2 : 1))), 2); }
        else if (l && r && !ISV[r] && n > 1) put(f.slice(0, i).concat(f.slice(i + 1)), .8);
        if (i > 1 && i + 1 < f.length && f[i] === f[i - 2] && ISV[f[i - 1]] && ISV[r]) put(f.slice(0, i - 2).concat(f.slice(i)), 5); // haplology
      }
      if (n >= 3 && lang.stress !== 'final') { let i = f.length - 1; while (!ISV[f[i]]) i--; put(f.slice(0, i), 2.5); }
      if (!out.length) break;
      f = pickW(rng, out);
    }
    return f;
  }

  // What a language's own words show about its sounds; recomputed only after the language has changed.
  const PROFILE = new WeakMap();
  function profile(lang) {
    let p = PROFILE.get(lang); if (p && p.at === lang.changes.length) return p;
    const forms = lexForms(lang), n = Object.create(null), fin = Object.create(null), ini2 = Object.create(null), mid2 = Object.create(null); let finC = 0, initCl = 0, med = 0;
    for (const f of forms) {
      for (const x of f) n[x] = (n[x] || 0) + 1;
      const e = f[f.length - 1]; if (!ISV[e]) { finC++; fin[e] = 1; if (f.length > 1 && !ISV[f[f.length - 2]]) fin.pair = 1; }
      if (f.length > 1 && !ISV[f[0]] && !ISV[f[1]]) { initCl++; ini2[f[0] + ' ' + f[1]] = 1; ini2[CF[f[0]].manner + '/' + CF[f[1]].manner] = 1; }
      for (let i = 1; i + 2 < f.length; i++) if (!ISV[f[i]] && !ISV[f[i + 1]]) { med++; mid2[f[i] + ' ' + f[i + 1]] = 1; mid2[f[i]] = 1; }
    }
    const inv = ALL.filter(x => n[x]), map = Object.create(null);
    const cs = inv.filter(x => !ISV[x]), vs = inv.filter(x => ISV[x]);
    for (const x of ALL) { if (n[x]) { map[x] = x; continue; } let b = null, bd = 9; for (const y of ISV[x] ? vs : cs) { const d = phDist(x, y); if (d < bd) { bd = d; b = y; } } map[x] = b || x; }
    let fv = 'a', fb = 0; for (const v of vs) if (!isLong(v) && !ORAL_OF[v]) { let t = 0; for (const f of forms) if (f[f.length - 1] === v) t++; if (t > fb) { fb = t; fv = v; } }
    const finals = Object.keys(fin).filter(x => CF[x]);
    p = { at: lang.changes.length, inv, map, fin, finals, ini2, mid2, finC: finC / forms.length, initCl: initCl / forms.length, med: med / forms.length, fv: fb ? fv : null, nas: vs.some(v => ORAL_OF[v]) };
    PROFILE.set(lang, p); return p;
  }
  const inventory = lang => profile(lang).inv.slice();

  function nativize(lang, form) {
    const P = profile(lang), o = [];
    for (let i = 0; i < form.length; i++) {
      const p = form[i];
      if (ORAL_OF[p] && !P.nas) { o.push(P.map[ORAL_OF[p]]); const r = form[i + 1]; if (!r ? P.finC > .05 : !ISV[r] && !CLS.N[r]) o.push(P.map.n); }
      else if (p === 'ʔ' && P.map[p] !== p) { if (i && ISV[form[i - 1]] && ISV[form[i + 1]]) continue; }
      else if (p === 'h' && P.map[p] !== p && CF[P.map[p]].manner !== 2) continue;
      else if ((p === 'ɲ' || p === 'ʎ') && P.map[p] !== p && ISV[form[i + 1]] && P.map.j === 'j') o.push(P.map[p === 'ɲ' ? 'n' : 'l'], 'j');
      else o.push(P.map[p]);
    }
    let f = o;
    // openings the language cannot manage
    if (f.length > 2 && !ISV[f[0]] && !ISV[f[1]] && !P.ini2[f[0] + ' ' + f[1]]) {
      const like = P.ini2[CF[f[0]].manner + '/' + CF[f[1]].manner] && ONSET[f[0]][f[1]];
      if (!like) { let j = 1; while (j < f.length && !ISV[f[j]]) j++; const v = QUAL[f[j] || 'a']; if ((f[0] === 's' || f[0] === 'ʃ') && CF[f[1]].manner === 0 && P.med > .1) f = [P.map.e && P.map.e.length === 1 ? P.map.e : v, ...f]; else f = [f[0], P.map[v], ...f.slice(1)]; }
    }
    // clusters inside the word
    if (P.med < .12) for (let i = 1; i + 1 < f.length; i++) if (!ISV[f[i]] && !ISV[f[i + 1]] && !P.mid2[f[i] + ' ' + f[i + 1]] && i + 2 < f.length) {
      if (f.length > 7 || SON[f[i]] >= 2) f = f.slice(0, i).concat(f.slice(i + 1)); else { let v = f[i - 1]; for (let j = i; j >= 0; j--) if (ISV[f[j]]) { v = QUAL[f[j]]; break; } f = f.slice(0, i + 1).concat(P.map[v] || 'a', f.slice(i + 1)); }
    }
    // endings
    const e = f[f.length - 1];
    if (e && !ISV[e] && !P.fin[e]) {
      if (P.finC < .05) f = f.length > 7 ? f.slice(0, -1) : f.concat(P.fv || 'a');
      else { let b = null, bd = .42; for (const c of P.finals) { const d = phDist(c, e); if (d < bd) { bd = d; b = c; } } if (b) f = f.slice(0, -1).concat(b); else if (P.fv && f.length < 8) f = f.concat(P.fv); }
    }
    if (f.length > 1 && P.finC < .05 && !ISV[f[f.length - 1]]) f = f.length > 4 ? f.slice(0, -1) : f.concat(P.fv || 'a');
    f = tidy(f); for (let i = 0; i < f.length; i++) if (P.map[f[i]] !== f[i]) { f = f.slice(); f[i] = P.map[f[i]]; }
    f = tidy(f);
    for (let i = 0; i < f.length; i++) if (P.map[f[i]] !== f[i]) { f = tidy(f.slice(0, i).concat(f.slice(i + 1))); i = -1; }
    if (valid(f)) return f;
    const v = f.find(x => ISV[x]) || P.map[P.fv || 'a']; return tidy([P.map.t, v]);
  }

  function borrow(rng, to, from, concept, year) {
    const src = from.lex[concept]; if (!src) return false;
    const have = to.lex[concept]; if (have && have.root === src.root) return false;
    const f = nativize(to, src.form), key = f.join(' ');
    for (const k in to.lex) if (k !== concept && to.lex[k].root !== src.root && to.lex[k].form.join(' ') === key) return false;
    to.lex[concept] = { form: f, root: src.root, origin: 'loan', from: from.id, since: year, note: `borrowed from ${from.name} ${spell(src.form)}` + (have ? `, replacing ${spell(have.form)}` : '') };
    PROFILE.delete(to); return true;
  }

  // ───────────────────────────── words change their meanings ─────────────────────────────
  // concept <- the word that takes it over, with the thought behind it
  const SHIFTS = [
    ['valley', 'mouth', 'the valley as the mouth of the hills'], ['bay', 'mouth', 'the sea’s mouth'], ['cape', 'nose', 'a headland is the land’s nose'], ['peak', 'head', 'the head of the mountain'], ['peak', 'tooth', 'a jagged summit is a tooth'], ['mountain', 'back', 'the mountain as the land’s back'], ['mountain', 'stone', 'nothing but stone'], ['mountain', 'high', 'the high thing'],
    ['forest', 'tree', 'the trees, taken together'], ['tree', 'oak', 'the tree of trees'], ['forest', 'pine', 'where every tree was pine'], ['river', 'water', 'the water everyone drank from'], ['lake', 'water', 'the still water'], ['sea', 'lake', 'the greatest lake'], ['lake', 'sea', 'any water you cannot wade'], ['sea', 'salt', 'the salt water'], ['marsh', 'lake', 'a lake that silted up'], ['marsh', 'wet', 'the wet land'], ['plain', 'field', 'one endless field'], ['field', 'plain', 'the open land, ploughed'], ['desert', 'dry', 'the dry land'], ['plain', 'hand', 'land as flat as a palm'],
    ['village', 'house', 'the houses, and so the village'], ['house', 'fire', 'the hearth stands for the home'], ['village', 'fort', 'the village that grew under the walls'], ['fort', 'king', 'the king’s place'], ['market', 'meet', 'where people meet'], ['ford', 'cross', 'where one crosses'], ['ford', 'foot', 'where you can go on foot'], ['place', 'earth', 'a piece of ground'], ['village', 'place', 'simply the place'], ['market', 'village', 'the village with the stalls'],
    ['person', 'child', 'everyone is somebody’s child'], ['king', 'father', 'the father of the people'], ['king', 'head', 'the head of the people'], ['child', 'small', 'the small one'], ['old', 'father', 'as old as a father'], ['father', 'old', 'the old man'], ['tongue', 'mouth', 'speech lives there'], ['head', 'bone', 'the skull'], ['heart', 'blood', 'the seat of the blood'], ['eye', 'sun', 'the sun as the sky’s eye'], ['tooth', 'bone', 'the bone that shows'], ['back', 'bone', 'the great bone'], ['hand', 'five', 'five fingers'], ['five', 'hand', 'a full hand'],
    ['south', 'sun', 'where the sun stands at noon'], ['south', 'warm', 'the warm side'], ['north', 'cold', 'the cold side'], ['north', 'night', 'where the sun never goes'], ['east', 'head', 'the side the day begins'], ['west', 'night', 'where the night comes from'], ['north', 'wind', 'where the wind comes from'], ['north', 'back', 'behind you when you face the sun'], ['red', 'blood', 'the colour of blood'], ['white', 'snow', 'the colour of snow'], ['green', 'tree', 'the colour of leaves'], ['black', 'night', 'the colour of night'], ['black', 'burn', 'the colour of burnt things'], ['red', 'fire', 'the colour of flame'], ['warm', 'sun', 'sunny, and so warm'], ['cold', 'snow', 'snowy, and so cold'], ['burn', 'fire', 'to fire'], ['gold', 'sun', 'the sun’s metal'], ['iron', 'black', 'the black metal'], ['star', 'fire', 'the small fires above'], ['rain', 'water', 'the water that falls'], ['high', 'mountain', 'mountain-like'], ['big', 'mother', 'great as a mother'], ['deep', 'mouth', 'like an open mouth'], ['fast', 'horse', 'like a horse'], ['fast', 'deer', 'like a deer'], ['bird', 'eagle', 'the bird above all birds'], ['sing', 'bird', 'to do as the birds do'], ['earth', 'field', 'the soil one knows'], ['long', 'river', 'long as a river'], ['meet', 'mouth', 'where river meets river'], ['cow', 'horse', 'any beast one owns'], ['snow', 'white', 'the white stuff'], ['night', 'black', 'the black hours'], ['moon', 'night', 'the night’s light'], ['moon', 'white', 'the white one']];
  // new words made from old: [concept, modifier, head]
  const COINS = [
    ['bear', 'apple', 'king', 0], ['bear', 'bee', 'wolf', 'bee-wolf, said by those afraid to use the old name'], ['wolf', 'forest', 'person', 'forest man, a name spoken softly'], ['wolf', 'night', 'brother', 'night brother, a name spoken softly'], ['snake', 'earth', 'fish', 'earth fish'], ['snake', 'long', 'back', 'long-back'], ['eagle', 'sun', 'bird', 'sun bird'], ['eagle', 'king', 'bird', 'king of birds'], ['deer', 'forest', 'cow', 'cow of the forest'], ['horse', 'fast', 'foot', 'fast-foot'], ['bee', 'sun', 'child', 'child of the sun'], ['fish', 'water', 'bird', 'bird of the water'], ['bird', 'wind', 'child', 'child of the wind'],
    ['sea', 'salt', 'water', 'salt water'], ['sea', 'big', 'water', 'the big water'], ['lake', 'deep', 'water', 'deep water'], ['lake', 'earth', 'eye', 'the earth’s eye'], ['river', 'long', 'water', 'long water'], ['river', 'fast', 'water', 'fast water'], ['island', 'sea', 'stone', 'stone in the sea'], ['island', 'water', 'back', 'a back rising from the water'], ['island', 'sea', 'child', 'child of the sea'], ['cape', 'stone', 'nose', 'stone nose'], ['cape', 'sea', 'tooth', 'tooth in the sea'], ['bay', 'sea', 'hand', 'the sea’s hand'], ['peak', 'eagle', 'house', 'house of eagles'], ['peak', 'mountain', 'tooth', 'mountain-tooth'], ['mountain', 'high', 'stone', 'high stone'], ['marsh', 'wet', 'earth', 'wet earth'], ['desert', 'dry', 'sea', 'the dry sea'], ['desert', 'burn', 'earth', 'burnt earth'], ['plain', 'wind', 'field', 'field of the wind'], ['forest', 'wolf', 'house', 'house of wolves'], ['forest', 'bird', 'field', 'field of birds'],
    ['fort', 'stone', 'house', 'stone house'], ['fort', 'king', 'house', 'king’s house'], ['market', 'meet', 'field', 'meeting field'], ['ford', 'cross', 'place', 'crossing place'], ['ford', 'river', 'foot', 'river-foot'], ['village', 'fire', 'place', 'place of hearths'], ['field', 'cow', 'place', 'place of cows'],
    ['snow', 'cold', 'rain', 'cold rain'], ['snow', 'white', 'rain', 'white rain'], ['moon', 'night', 'sun', 'night sun'], ['star', 'night', 'fire', 'night fire'], ['star', 'moon', 'child', 'child of the moon'], ['sun', 'big', 'fire', 'the great fire'], ['night', 'black', 'sun', 'black sun'], ['rain', 'wind', 'water', 'water on the wind'], ['iron', 'star', 'stone', 'star stone, as the first iron fell from the sky'], ['gold', 'sun', 'stone', 'sun stone'], ['ear', 'head', 'mouth', 0], ['tooth', 'mouth', 'stone', 'mouth-stone'], ['heart', 'blood', 'house', 'house of blood'], ['tongue', 'mouth', 'fish', 'fish of the mouth'], ['king', 'high', 'person', 'high man'], ['brother', 'mother', 'child', 'mother’s child'], ['person', 'earth', 'child', 'child of the earth'],
    ['oak', 'stone', 'tree', 'stone tree'], ['oak', 'king', 'tree', 'king tree'], ['birch', 'white', 'tree', 'white tree'], ['pine', 'fire', 'tree', 'fire tree'], ['pine', 'snow', 'tree', 'snow tree'], ['apple', 'red', 'eye', 'red eye'], ['west', 'sun', 'house', 'the sun’s house'], ['east', 'sun', 'mouth', 'the sun’s mouth'], ['south', 'warm', 'wind', 'warm wind'], ['north', 'snow', 'wind', 'snow wind'], ['four', 'two', 'two', 'two twos']
  ].filter(c => c[3]);
  const DIM = words('head eye ear nose tooth foot hand heart child brother bird fish snake bee apple birch pine oak star moon sun house field stone bone cow deer lake island river tree cape bay');

  function drift(rng, lang, year) {
    const out = [], L = lang.lex, key = f => f.join(' '), counts = Object.create(null);
    for (const k in L) { const s = key(L[k].form); (counts[s] = counts[s] || new Set()).add(L[k].root); }
    const need = c => { const f = L[c].form; return 1 + (counts[key(f)].size > 1 ? 7 : 0) + (f.length <= 2 ? 6 : f.length === 3 ? 1.5 : 0) + (f.length > 9 ? 2 : 0); }; // weak and ambiguous words are the first to be replaced
    const times = 1 + (rng.chance(.3) ? 1 : 0), used = {};
    const fresh = (f, root) => { const s = counts[key(f)]; return !s || (s.size === 1 && s.has(root)); };
    for (let t = 0; t < times; t++) {
      const m = rng.next();
      if (m < .34) {
        const c = SHIFTS.filter(s => L[s[0]] && L[s[1]] && !used[s[0]] && L[s[0]].root !== L[s[1]].root);
        if (!c.length) continue; const [to, src, why] = rng.weighted(c, s => need(s[0])), old = L[to].form;
        L[to] = { form: L[src].form.slice(), root: L[src].root, origin: 'shifted', from: null, since: year, note: `the word for '${src}': ${why}` };
        used[to] = used[src] = 1; out.push({ concept: to, text: `The word for '${src}', ${spell(L[src].form)}, came to mean '${to}' as well (${why}), and the old word ${spell(old)} was forgotten.` });
      } else if (m < .72) {
        const c = COINS.filter(s => L[s[0]] && L[s[1]] && L[s[2]] && !used[s[0]] && L[s[1]].form.length + L[s[2]].form.length < 12);
        if (!c.length) continue; const [to, mod, head, gl] = rng.weighted(c, s => need(s[0]) / (1 + Math.max(0, L[s[1]].form.length + L[s[2]].form.length - 8)));
        const f = compound(lang, [L[mod].form, L[head].form]); if (f.length > 9 || !fresh(f, null)) continue;
        const old = L[to].form; L[to] = { form: f, root: `${lang.id}.${year}.${to}`, origin: 'coined', from: null, since: year, note: `made from '${mod}' + '${head}': ${gl}`, parts: [mod, head] };
        used[to] = 1; out.push({ concept: to, text: `Instead of ${spell(old)}, people began to say ${spell(f)} for '${to}': ${gl}.` });
      } else {
        const c = DIM.filter(k => L[k] && !used[k] && L[k].form.length <= 5); if (!c.length) continue;
        const k = rng.weighted(c, need), old = L[k].form, f = join(old, lang.affixes.small); if (f.length > 8 || same(f, old) || !fresh(f, L[k].root)) continue;
        L[k] = Object.assign({}, L[k], { form: f, since: year, note: `an affectionate form of older ${spell(old)}` });
        used[k] = 1; out.push({ concept: k, text: `The fond form ${spell(f)}, 'little ${k}', crowded out plain ${spell(old)}.` });
      }
    }
    if (out.length) PROFILE.delete(lang);
    return out;
  }

  // ───────────────────────────── place names ─────────────────────────────
  const HEADS = { river: [['river', 6], ['water', 2]], mountain: [['mountain', 6], ['back', 1], ['stone', 1]], peak: [['peak', 4], ['mountain', 1.5], ['head', 1.4], ['tooth', 1]], lake: [['lake', 6], ['water', 1.5], ['eye', .6]], bay: [['bay', 5], ['mouth', 1.4]], island: [['island', 5], ['earth', .6], ['stone', .6]], cape: [['cape', 5], ['nose', 1.6], ['head', .8]], forest: [['forest', 6], ['tree', 1]], marsh: [['marsh', 5], ['earth', .5]], desert: [['desert', 5], ['earth', 1], ['plain', .8]], plain: [['plain', 5], ['field', 1.4]], valley: [['valley', 1]], village: [['village', 3], ['house', 1.6], ['field', .8], ['fort', .7]], fort: [['fort', 5], ['house', 1], ['stone', .8]], ford: [['ford', 1]], market: [['market', 1]], field: [['field', 1]] };
  const EXTRA = { river: 'fish salt deer wolf snake horse cross mother meet birch sing iron', mountain: 'eagle bear snow wind iron wolf king star father sun moon', peak: 'eagle snow wind star sun moon iron', lake: 'fish bird moon sky star birch mother deer', bay: 'fish meet bird star horse salt', island: 'bird snake tree fire salt king', cape: 'wind eagle bird fire salt star', forest: 'wolf bear deer oak pine birch bird bee', marsh: 'snake bird birch blood night', desert: 'sun bone burn star iron snake', plain: 'horse wind deer cow sun', valley: 'apple bee deer cow river', village: 'oak apple bee river pine birch king cow horse wolf bear bird stone gold sun', fort: 'king stone eagle iron wolf fire oak', ford: 'horse cow deer stone oak king', market: 'horse king salt cow gold fish iron', field: 'bee cow apple horse bird sun oak' };
  const NAMELY = { big: .5, small: .7, old: .6, stony: .8, wet: .6 }; // traits that make duller names are used less
  const PLUR = { river: 'rivers', wolf: 'wolves', bee: 'bees', deer: 'deer', fish: 'fish', apple: 'apples', oak: 'oaks', pine: 'pines', birch: 'birches', bird: 'birds', horse: 'horses', cow: 'cows', snake: 'snakes', bear: 'bears', eagle: 'eagles', stone: 'stones', bone: 'bones', star: 'stars' };
  const ADJ = new Set(words('big small long cold warm high white black red green wet dry deep fast old north south east west stony salt windy'));
  const VERB = { cross: 'crossing', meet: 'meeting', sing: 'singing', burn: 'burning', earth: 'land' };
  const glossOf = c => VERB[c] || c;

  function nameFor(rng, lang, { kind, traits }) {
    traits = traits || []; const L = lang.lex, site = kind === 'village' || kind === 'fort' || kind === 'ford' || kind === 'market' || kind === 'field' || !HEADS[kind];
    const heads = (HEADS[kind] || HEADS.village).filter(h => L[h[0]]), part = c => ({ concept: c, form: L[c].form.slice() });
    const big = traits.includes('big');
    if (!site && rng.chance(big ? .42 : .12)) { const h = heads[0][0]; return { form: L[h].form.slice(), gloss: `the ${glossOf(h)}`, parts: [part(h)] }; }
    const tr = traits.filter(t => L[t] && t !== kind), ex = words(EXTRA[kind] || EXTRA.village).filter(c => L[c]);
    let best = null;
    for (let t = 0; t < 3; t++) {
      const head = pickW(rng, heads); let mod;
      if (tr.length && rng.chance(site ? .5 : .68)) mod = rng.weighted(tr, x => NAMELY[x] || 1); else mod = rng.pick(ex);
      if (!mod || mod === head || L[mod].root === L[head].root) continue;
      const usePlace = site ? kind === 'village' && !ADJ.has(mod) && rng.chance(.55) : !ADJ.has(mod) && !VERB[mod] && kind !== 'river' && rng.chance(.12);
      const parts = usePlace ? [part(mod), { concept: 'place', form: lang.affixes.place.slice(), suffix: true }] : [part(mod), part(head)];
      const form = compound(lang, parts), gloss = usePlace ? `place of ${PLUR[mod] || (/^(king|sun|moon|brother|mother|father)$/.test(mod) ? 'the ' + mod : glossOf(mod))}` : `${glossOf(mod)} ${glossOf(head)}`;
      const bad = Math.max(0, form.length - 8) + (spell(form).match(/[^aeiouyäöüāēīōūàèòëêôâœȳãẽĩõũ']{4,}/) ? 2 : 0);
      if (!best || bad < best.bad) best = { bad, r: { form, gloss, parts } };
      if (!bad) break;
    }
    if (best) return best.r;
    const h = heads[0][0]; return { form: L[h].form.slice(), gloss: `the ${glossOf(h)}`, parts: [part(h)] };
  }

  // ───────────────────────────── writing ─────────────────────────────
  const SP = { p: 'p', b: 'b', t: 't', d: 'd', k: 'k', 'ɡ': 'g', q: 'q', 'ʔ': '’', 'pʰ': 'p’', 'tʰ': 't’', 'kʰ': 'k’', 'ɡʷ': 'gw', m: 'm', n: 'n', 'ŋ': 'ng', 'ɸ': 'ph', 'β': 'bh', f: 'f', v: 'v', 'θ': 'th', 'ð': 'dh', s: 's', z: 'z', 'ʃ': 'sh', 'ʒ': 'zh', x: 'kh', 'ɣ': 'gh', h: 'h', 'ɬ': 'll', ts: 'ts', dz: 'dz', 'tʃ': 'ch', 'dʒ': 'j', l: 'l', r: 'r', 'ɾ': 'r', w: 'w',
    i: 'i', y: 'ü', u: 'u', e: 'e', 'ø': 'ö', o: 'o', 'ɛ': 'è', 'œ': 'œ', 'ɔ': 'ò', a: 'a', 'ɑ': 'à', 'ə': 'ë', 'ɨ': 'y', 'iː': 'ī', 'yː': 'üü', 'uː': 'ū', 'eː': 'ē', 'øː': 'öö', 'oː': 'ō', 'ɛː': 'ê', 'œː': 'œœ', 'ɔː': 'ô', 'aː': 'ā', 'ɑː': 'â', 'əː': 'ëë', 'ɨː': 'ȳ', [NI]: 'ĩ', [NU]: 'ũ', [NE]: 'ẽ', [NO]: 'õ', [NA]: 'ã' };
  function spell(form) {
    let s = '';
    for (let i = 0; i < form.length; i++) {
      const p = form[i], q = form[i + 1], l = form[i - 1], nv = q !== undefined && ISV[q];
      if (p === 'j') s += l && ISV[l] && q !== undefined && !nv && QUAL[l] !== 'i' ? 'i' : 'y';
      else if (p === 'w') s += l && ISV[l] && q !== undefined && !nv && QUAL[l] !== 'u' ? 'u' : 'w';
      else if (p === 'kʷ') s += nv && QUAL[q] !== 'u' ? 'qu' : 'kw';
      else if (p === 'ɲ') s += nv ? 'ny' : 'ñ';
      else if (p === 'ʎ') s += nv ? 'ly' : 'lh';
      else if (p === 'ŋ') s += q === 'k' || q === 'kʰ' || q === 'kʷ' || q === 'q' || q === 'x' ? 'n' : 'ng';
      else if (p === 'r') s += l && ISV[l] && nv ? 'rr' : 'r';
      else s += SP[p];
    }
    return s;
  }
  const capital = s => { for (let i = 0; i < s.length; i++) if (s[i].toUpperCase() !== s[i]) return s.slice(0, i) + s[i].toUpperCase() + s.slice(i + 1); return s; };
  function ipa(form, lang) { // with a language given, marks the stressed syllable
    if (!lang || nVow(form) < 2) return form.join('');
    const si = stressIndex(lang, form); let k = -1, at = 0;
    for (let i = 0; i < form.length; i++) if (ISV[form[i]] && ++k === si) { at = i; if (at > 0 && !ISV[form[at - 1]]) at--; if (at > 0 && !ISV[form[at - 1]] && (ONSET[form[at - 1]][form[at]] || at === 1)) at--; if (si === 0) at = 0; break; }
    return form.slice(0, at).join('') + 'ˈ' + form.slice(at).join('');
  }

  // ───────────────────────────── comparison ─────────────────────────────
  const ROW = new Float32Array(64), ROW2 = new Float32Array(64), GAP = .55;
  function editDist(a, b) { // raw weighted alignment cost
    const m = Math.min(b.length, 62); let p = ROW, q = ROW2; for (let j = 0; j <= m; j++) p[j] = j * GAP;
    for (let i = 1; i <= a.length; i++) {
      q[0] = i * GAP; const row = IDX[a[i - 1]] * NP;
      for (let j = 1; j <= m; j++) { let d = p[j - 1] + PD[row + IDX[b[j - 1]]]; const u = p[j] + GAP, l = q[j - 1] + GAP; if (u < d) d = u; if (l < d) d = l; q[j] = d; }
      const t = p; p = q; q = t;
    }
    return p[m];
  }
  const similarity = (a, b) => Math.max(0, 1 - editDist(a, b) / (GAP * Math.max(a.length, b.length) + .001)); // 1 identical .. 0 nothing alike
  function distance(a, b) { // for languages: average over shared meanings; unrelated words count 1, cognates by how far they have drifted
    let t = 0, n = 0; for (const k in a.lex) { const x = a.lex[k], y = b.lex[k]; if (!y) continue; n++; t += x.root === y.root ? Math.min(1, (1 - similarity(x.form, y.form)) * 1.1) : 1; }
    return n ? t / n : 1;
  }

  SUB.lang = { CONCEPTS, KINDS, createProto, daughter, evolve, applyChange, drift, borrow, nativize, nameFor, compound, wear, spell, capital, ipa, stressIndex, distance, similarity, inventory,
    _: { RULES, OPS, run, tidy, stats, homophones, health, runOk, valid, editDist, SCHOOLS, notate, CLS } };
  if (typeof module !== 'undefined') module.exports = SUB;
})(typeof globalThis !== 'undefined' ? globalThis : self);

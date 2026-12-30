// Shared namespace, seeded randomness, phoneme inventory. Classic script: works inlined in a page, in a Worker, or via require() in Node.
(function (G) {
  const SUB = (G.SUB = G.SUB || {});
  function hash(s) {
    s = String(s); let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return h >>> 0;
  }
  SUB.hash = hash;
  SUB.rng = function (seed) {
    const key = String(seed); let a = hash(key);
    const r = {
      next() { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; },
      range(lo, hi) { return lo + (hi - lo) * r.next(); },
      int(n) { return Math.floor(r.next() * n); },
      chance(p) { return r.next() < p; },
      pick(arr) { return arr[r.int(arr.length)]; },
      weighted(arr, w) { let t = 0; const ws = arr.map((x, i) => { const v = Math.max(0, w(x, i)); t += v; return v; }); let k = r.next() * t; for (let i = 0; i < arr.length; i++) { k -= ws[i]; if (k < 0) return arr[i]; } return arr[arr.length - 1]; },
      shuffle(arr) { const b = arr.slice(); for (let i = b.length - 1; i > 0; i--) { const j = r.int(i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; },
      fork(label) { return SUB.rng(key + '/' + label); } // independent stream, unaffected by draws so far
    };
    return r;
  };
  SUB.CONSONANTS = 'p b t d k ɡ q ʔ pʰ tʰ kʰ kʷ ɡʷ m n ɲ ŋ ɸ β f v θ ð s z ʃ ʒ x ɣ h ɬ ts dz tʃ dʒ l ʎ r ɾ j w'.split(' ');
  const short = 'i y u e ø o ɛ œ ɔ a ɑ ə ɨ'.split(' ');
  SUB.VOWELS = short.concat(short.map(v => v + 'ː'), 'ĩ ũ ẽ õ ã'.split(' ').map(v => v.normalize('NFC')));
  SUB.isVowel = p => SUB.VOWELS.includes(p);
  if (typeof module !== 'undefined') module.exports = SUB;
})(typeof globalThis !== 'undefined' ? globalThis : self);

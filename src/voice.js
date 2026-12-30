// SUB.voice: a Klatt-style formant synthesizer, written from scratch.
// Signal path: LF-model glottal pulses + aspiration noise -> two nasal pole/zero pairs -> seven cascaded formants;
// frication and stop bursts are separate shaped-noise events added in parallel; a low-passed voice bar covers voiced closures.
// All times inside the synthesizer are in milliseconds, frequencies in Hz for an adult male tract (scaled up by `gender`).
(function (G) {
  'use strict';
  const SUB = (G.SUB = G.SUB || {});
  const TAU = Math.PI * 2, exp = Math.exp, cos = Math.cos, sin = Math.sin, min = Math.min, max = Math.max;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

  // ---------- vowels: F1 F2 F3 F4 ----------
  const V = {
    i: [280, 2250, 2950, 3550], y: [270, 1850, 2150, 3300], u: [300, 760, 2250, 3300], e: [400, 2080, 2650, 3500],
    'ø': [385, 1600, 2200, 3300], o: [420, 820, 2400, 3300], 'ɛ': [570, 1830, 2550, 3500], 'œ': [560, 1530, 2250, 3300],
    'ɔ': [580, 930, 2450, 3300], a: [780, 1430, 2500, 3500], 'ɑ': [700, 1080, 2550, 3400], 'ə': [490, 1330, 2550, 3450],
    'ɨ': [310, 1480, 2400, 3400],
  };
  const NASAL_V = { 'ĩ': [310, 2150, 2900, 3500], 'ũ': [330, 800, 2250, 3300], 'ẽ': [460, 1950, 2600, 3500], 'õ': [480, 820, 2400, 3300], 'ã': [690, 1280, 2550, 3450] };
  // intrinsic duration (open vowels are longer)
  const VDUR = { i: 0.9, y: 0.92, u: 0.9, 'ɨ': 0.85, e: 1, 'ø': 1, o: 1, 'ɛ': 1.05, 'œ': 1.05, 'ɔ': 1.07, a: 1.14, 'ɑ': 1.16, 'ə': 0.8 };

  // ---------- places of articulation: [locus, k] per formant, onset = locus + k (vowel - locus). tr = transition ms ----------
  const PL = {
    lab: { f: [[230, 0.28], [815, 0.85], [2150, 0.6], [3300, 0.6]], tr: 42 },
    den: { f: [[230, 0.28], [1400, 0.45], [2600, 0.35], [3500, 0.6]], tr: 48 },
    alv: { f: [[230, 0.28], [1850, 0.43], [2700, 0.35], [3600, 0.5]], tr: 50 },
    pal: { f: [[230, 0.2], [2250, 0.22], [3000, 0.3], [3600, 0.5]], tr: 75 },
    pav: { f: [[240, 0.25], [1950, 0.35], [2550, 0.35], [3400, 0.5]], tr: 58 },
    vel: { f: [[230, 0.25], [2730, 0.71], [2150, 0.35], [3300, 0.6]], tr: 62 },
    uvu: { f: [[430, 0.5], [980, 0.5], [2550, 0.6], [3300, 0.6]], tr: 62 },
    lvl: { f: [[260, 0.12], [650, 0.18], [2200, 0.4], [3200, 0.6]], tr: 88 }, // labialized velar
    lat: { f: [[330, 0.25], [1300, 0.4], [2750, 0.4], [3500, 0.5]], tr: 45 },
  };

  // ---------- frication spectra: [centre, bandwidth, relative amplitude]; amp = RMS re a stressed vowel ----------
  const NOISE = {
    'ɸ': { b: [[1000, 900, 1], [2600, 1800, 0.45]], amp: 0.062 },
    f: { b: [[1500, 1400, 0.45], [4200, 3000, 0.6], [8200, 3200, 1]], amp: 0.085 },
    'θ': { b: [[3200, 2400, 0.3], [6000, 2300, 1]], amp: 0.075 },
    s: { b: [[4700, 1100, 0.3], [6600, 1400, 1], [8600, 1900, 0.7]], amp: 0.23 },
    'ʃ': { b: [[2750, 550, 0.9], [3800, 900, 1], [5400, 1700, 0.4]], amp: 0.25 },
    x: { b: [[1500, 420, 1], [3300, 900, 0.22]], amp: 0.17, vel: 1 },
    'ɬ': { b: [[2100, 700, 0.35], [3700, 900, 1], [6800, 2400, 0.5]], amp: 0.17 },
  };

  // ---------- consonants ----------
  // t: type, pl: place, vo: voiced, d: duration (ms; closure only, for stops), vot: ms after release
  const C = {
    p: { t: 'stop', pl: 'lab', d: 82, vot: 14 }, b: { t: 'stop', pl: 'lab', d: 66, vot: 6, vo: 1 },
    t: { t: 'stop', pl: 'alv', d: 76, vot: 20 }, d: { t: 'stop', pl: 'alv', d: 60, vot: 8, vo: 1 },
    k: { t: 'stop', pl: 'vel', d: 74, vot: 30 }, 'ɡ': { t: 'stop', pl: 'vel', d: 60, vot: 14, vo: 1 },
    q: { t: 'stop', pl: 'uvu', d: 80, vot: 36 }, 'ʔ': { t: 'glot', d: 62 },
    'pʰ': { t: 'stop', pl: 'lab', d: 76, vot: 62, asp: 1 }, 'tʰ': { t: 'stop', pl: 'alv', d: 70, vot: 70, asp: 1 },
    'kʰ': { t: 'stop', pl: 'vel', d: 68, vot: 82, asp: 1 },
    'kʷ': { t: 'stop', pl: 'lvl', d: 74, vot: 34, rnd: 1 }, 'ɡʷ': { t: 'stop', pl: 'lvl', d: 60, vot: 14, vo: 1, rnd: 1 },
    // f: murmur formants; z: antiformant
    m: { t: 'nas', pl: 'lab', d: 78, f: [270, 1300, 2200, 3300], z: 1150 }, n: { t: 'nas', pl: 'alv', d: 72, f: [270, 1500, 2550, 3500], np: 1250, z: 1750 },
    'ɲ': { t: 'nas', pl: 'pal', d: 84, f: [270, 2050, 2850, 3600], np: 1700, z: 2450 }, 'ŋ': { t: 'nas', pl: 'vel', d: 80, f: [270, 2000, 2400, 3300], np: 1400, z: 3400 },
    'ɸ': { t: 'fric', pl: 'lab', d: 96, n: 'ɸ' }, 'β': { t: 'fric', pl: 'lab', d: 66, n: 'ɸ', g: 0.6, vo: 0.55 },
    f: { t: 'fric', pl: 'lab', d: 104, n: 'f' }, v: { t: 'fric', pl: 'lab', d: 68, n: 'f', g: 0.6, vo: 0.42 },
    'θ': { t: 'fric', pl: 'den', d: 102, n: 'θ' }, 'ð': { t: 'fric', pl: 'den', d: 60, n: 'θ', g: 0.5, vo: 0.5 },
    s: { t: 'fric', pl: 'alv', d: 114, n: 's' }, z: { t: 'fric', pl: 'alv', d: 80, n: 's', g: 0.62, vo: 0.36 },
    'ʃ': { t: 'fric', pl: 'pav', d: 114, n: 'ʃ' }, 'ʒ': { t: 'fric', pl: 'pav', d: 82, n: 'ʃ', g: 0.58, vo: 0.36 },
    x: { t: 'fric', pl: 'vel', d: 104, n: 'x' }, 'ɣ': { t: 'fric', pl: 'vel', d: 70, n: 'x', g: 0.4, vo: 0.5 },
    h: { t: 'h', d: 74 }, 'ɬ': { t: 'fric', pl: 'lat', d: 110, n: 'ɬ' },
    ts: { t: 'aff', pl: 'alv', d: 58, n: 's', nd: 76 }, dz: { t: 'aff', pl: 'alv', d: 48, n: 's', nd: 56, g: 0.62, vo: 1 },
    'tʃ': { t: 'aff', pl: 'pav', d: 58, n: 'ʃ', nd: 82 }, 'dʒ': { t: 'aff', pl: 'pav', d: 48, n: 'ʃ', nd: 58, g: 0.6, vo: 1 },
    l: { t: 'lat', pl: 'lat', d: 68, f: [340, 1250, 2750, 3500], np: 1700, z: 2000 }, 'ʎ': { t: 'lat', pl: 'pal', d: 82, f: [320, 2100, 2800, 3600], np: 1650, z: 1800 },
    r: { t: 'trill', pl: 'alv', d: 104, f: [430, 1350, 2250, 3300] }, 'ɾ': { t: 'tap', pl: 'alv', d: 30, f: [330, 1600, 2500, 3500] },
    j: { t: 'glide', d: 68, f: [265, 2230, 3000, 3600], tr: 78 }, w: { t: 'glide', d: 70, f: [290, 640, 2200, 3200], tr: 78 },
  };

  function phone(p) {
    p = String(p).normalize('NFC').replace('g', 'ɡ');
    if (C[p]) return Object.assign({ p }, C[p]);
    if (NASAL_V[p]) return { p, t: 'v', f: NASAL_V[p], nas: 1, dur: 1.25 };
    const long = p.length > 1 && p.endsWith('ː'), q = long ? p.slice(0, -1) : p;
    if (V[q]) return { p, t: 'v', f: V[q], long, dur: VDUR[q] * (long ? 1.85 : 1) };
    return null; // not in the inventory: skipped rather than guessed
  }

  // ---------- LF glottal pulse (Fant's Rd parameterization), period normalized to 1, peak excitation Ee = 1 ----------
  const lfCache = new Map();
  function lf(rd) {
    const key = Math.round(clamp(rd, 0.5, 2.6) * 50); let s = lfCache.get(key); if (s) return s;
    rd = key / 50;
    const Ra = (-1 + 4.8 * rd) / 100, Rk = (22.4 + 11.8 * rd) / 100, Rg = 1 / (4 * ((0.11 * rd) / (0.5 + 1.2 * Rk) - Ra) / Rk);
    const Tp = 1 / (2 * Rg), Te = min(Tp * (1 + Rk), 0.92), Ta = min(Ra, (1 - Te) * 0.8), w = Math.PI / Tp, Tb = 1 - Te;
    let e = 1 / Ta; for (let i = 0; i < 40; i++) e = (1 - exp(-e * Tb)) / Ta;
    const eb = exp(-e * Tb), A2 = -(1 - eb * (1 + e * Tb)) / (e * e * Ta), sTe = sin(w * Te), cTe = cos(w * Te);
    const area = a => -((a * sTe - w * cTe) + w * exp(-a * Te)) / (sTe * (a * a + w * w)) + A2; // zero net flow over the cycle
    let lo = -30, hi = 120; const slo = area(lo) > 0;
    for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (area(m) > 0 === slo) lo = m; else hi = m; }
    const a = (lo + hi) / 2;
    s = { Te, w, a, E0: -1 / sTe, e, eb, k: 1 / (e * Ta) };
    lfCache.set(key, s); return s;
  }
  function lfAt(s, t) {
    if (t < 0 || t >= 1) return 0;
    return t < s.Te ? s.E0 * exp(s.a * (t - s.Te)) * sin(s.w * t) : -s.k * (exp(-s.e * (t - s.Te)) - s.eb);
  }

  // ---------- plan: phonemes -> timed gestures ----------
  function plan(form, o) {
    const ph = []; for (const p of form || []) { const x = phone(p); if (x) ph.push(x); }
    const N = ph.length, isV = x => x && x.t === 'v', slow = 1 / o.rate;
    const nuclei = ph.filter(isV).length; let syl = -1, stressed = null, vowel = null;
    for (let i = 0; i < N; i++) if (isV(ph[i])) { ph[i].syl = ++syl; if (syl === clamp(Math.round(o.stress), 0, nuclei - 1)) stressed = ph[i], stressed.str = 1; }
    const near = (i, d) => { for (let j = i + d; j >= 0 && j < N; j += d) if (isV(ph[j])) return ph[j].f; return null; };
    const tr = SUB.rng('voice/' + o.seed + '/' + ph.map(x => x.p).join('.') + '/time'), human = a => 1 + a * (tr.next() + tr.next() - 1); // nobody times two segments alike
    let lastV = -1; for (let i = 0; i < N; i++) if (isV(ph[i])) lastV = i;
    let t = 0;
    for (let i = 0; i < N; i++) {
      const x = ph[i], prev = ph[i - 1], next = ph[i + 1];
      x.t0 = t;
      if (x.t === 'v') {
        let d = 126 * x.dur * (x.str ? 1.3 : nuclei > 1 && !x.long ? 0.85 : 0.92) * human(0.11);
        if (nuclei === 1) d *= 1.12; else if (nuclei > 3) d *= 0.93;
        if (i === lastV) d *= i === N - 1 ? 1.38 : 1.18;              // phrase-final lengthening
        if (next && next.vo && next.t !== 'glide') d *= 1.1;            // vowels run longer before voiced obstruents
        x.fl = x.f.slice();
        if (!x.str && !x.long && !x.nas) x.fl = x.f.map((f, k) => f + 0.11 * (V['ə'][k] - f)); // mild unstressed reduction
        t += d * slow; x.t1 = t; x.fk = t; continue;
      }
      const L = near(i, -1) || near(i, 1) || V['ə'], R = near(i, 1) || near(i, -1) || V['ə'];
      let d = x.d * slow * human(0.1);
      const after = stressed && next === stressed; if (after) d *= 1.12;
      if ((prev && !isV(prev) && prev.t !== 'h') || (next && !isV(next))) d *= 0.86; // cluster shortening
      const P = PL[x.pl];
      if (P) {
        const on = S => P.f.map(([l, k], j) => l + k * (S[j] - l));
        x.fL = on(L); x.fR = on(R); x.tr = P.tr;
        if (x.pl === 'vel') for (const f of [x.fL, x.fR]) { f[1] = min(f[1], 2350); f[2] = max(f[2], f[1] + 160); } // velar pinch
      } else if (x.t === 'glide') { x.tr = x.tr; x.fL = x.fR = x.f; }
      if (x.t === 'stop' || x.t === 'aff') {
        const c = i === 0 ? (x.vo ? 0.85 : 0.3) : 1;                    // initial voiceless closure is only silence
        x.rel = t + d * c;
        const same = next && next.p[0] === x.p[0] && (next.t === 'stop' || next.t === 'aff');
        const hom = next && next.pl === x.pl && next.t === 'nas';
        x.mute = same || hom ? 1 : 0;
        x.weak = next && !isV(next) && next.t !== 'glide' && next.t !== 'lat' && next.t !== 'trill' && next.t !== 'tap' && next.t !== 'h' ? 0.6 : i === N - 1 ? 0.8 : 1;
        let v = x.t === 'aff' ? x.nd : x.vot;
        if (x.mute) v = 0; else if (x.t === 'stop') { if (i === N - 1) v = max(v, x.vo ? 34 : 58); else if (x.weak < 1) v = min(v, 24); if (prev && prev.p === 's') v = min(v, 30); }
        x.v = v * (0.4 + 0.6 * slow);
        t = x.rel + x.v;
        x.fk = x.t === 'aff' ? t - 12 : x.rel;
        // rounding of labialized stops lingers after the release, w-like
        if (x.rnd) x.fk = x.rel + 14;
      } else {
        if (i === N - 1 && (x.t === 'fric' || x.t === 'nas' || x.t === 'lat')) d *= 1.35;
        if (x.t === 'trill' && (i === N - 1 || i === 0)) d *= 1.15;
        t += d; x.fk = t;
      }
      x.t1 = t;
    }
    return { ph, T: t, stressed, N };
  }

  // piecewise-linear track through [time, value] keys
  function trackKeys(keys, n, H, dflt) {
    const y = new Float64Array(n); if (!keys.length) return y.fill(dflt);
    keys.sort((a, b) => a[0] - b[0]); let j = 0;
    for (let i = 0; i < n; i++) {
      const t = i * H; while (j < keys.length - 1 && keys[j + 1][0] <= t) j++;
      const a = keys[j], b = keys[j + 1];
      y[i] = t <= a[0] || !b ? a[1] : a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]);
    }
    return y;
  }
  // two passes of a centred moving average: steps become smooth S-curves
  function smooth(y, ms, H) {
    const r = Math.round(ms / H / 2), n = y.length; if (r < 1) return y;
    let a = y;
    for (let pass = 0; pass < 2; pass++) {
      const b = new Float64Array(n), w = 2 * r + 1; let s = 0;
      for (let i = -r; i <= r; i++) s += a[clamp(i, 0, n - 1)];
      for (let i = 0; i < n; i++) { b[i] = s / w; s += a[min(n - 1, i + r + 1)] - a[max(0, i - r)]; }
      a = b;
    }
    return a;
  }

  // slow random wander, roughly unit variance, band-limited to about `hz`: random knots joined by cosine arcs
  function wander(rng, n, H, hz) {
    const y = new Float64Array(n), st = 500 / hz, g = () => (rng.next() + rng.next() + rng.next() - 1.5) * 2; let a = g(), b = g(), t = rng.next() * st;
    for (let i = 0; i < n; i++) { y[i] = a + (b - a) * (0.5 - 0.5 * cos((Math.PI * t) / st)); t += H; if (t >= st) { t -= st; a = b; b = g(); } }
    return y;
  }

  function render(form, opts) {
    const o = Object.assign({ pitch: 120, rate: 1, seed: 0, stress: 0, gender: 0, sampleRate: 24000, breath: 0.35 }, opts || {});
    o.rate = clamp(+o.rate || 1, 0.3, 3); o.pitch = clamp(+o.pitch || 120, 50, 420); o.gender = clamp(+o.gender || 0, 0, 1); o.stress = +o.stress || 0;
    const fs = o.sampleRate, PRE = 24, POST = 70;
    const { ph, T, stressed, N } = plan(form, o);
    const total = PRE + T + POST, len = Math.ceil((total * fs) / 1000);
    if (!N) return { samples: new Float32Array(Math.ceil(fs * 0.05)), sampleRate: fs };
    const rng = SUB.rng('voice/' + o.seed + '/' + form.join('.'));
    const hop = max(8, Math.round(fs / 1000)), H = (hop * 1000) / fs, n = Math.ceil(len / hop) + 2;
    const isV = x => x && x.t === 'v';

    // --- parameter tracks ---
    const K = [[], [], [], []], key = (t, f) => { for (let k = 0; k < 4; k++) K[k].push([t + PRE, f[k]]); };
    const step = v => new Float64Array(n).fill(v);
    const av = step(0), ah = step(0), vb = step(0), b1 = step(70), wide = step(1), n1z = step(270), n2p = step(950), n2z = step(950), f0m = step(1), rd = step(0);
    const set = (a, t0, t1, v) => { const i1 = min(n, Math.round((t1 + PRE) / H)); for (let i = max(0, Math.round((t0 + PRE) / H)); i < i1; i++) a[i] = v; };
    const bump = (a, t, sig, amt) => { for (let i = 0; i < n; i++) { const u = (i * H - PRE - t) / sig; if (u > -4 && u < 4) a[i] *= 1 + amt * exp(-u * u / 2); } };
    const events = []; // shaped-noise events
    const fric = (n0, f2, t0, t1, g, att, rel, vo) => {
      const s = NOISE[n0]; let b = s.b;
      if (s.vel) b = [[clamp(f2 * 0.95, 950, 2500), 380, 1], [clamp(f2 * 0.95, 950, 2500) + 1900, 900, 0.2]]; // dorsal frication follows F2
      events.push({ b, amp: s.amp * g, t0, t1, att, rel, vo });
    };

    for (let i = 0; i < N; i++) {
      const x = ph[i], prev = ph[i - 1], next = ph[i + 1], { t0, t1 } = x;
      if (x.t === 'v') {
        const s = prev && prev.fR ? prev.fk : t0;
        let l = !prev ? 0 : isV(prev) ? 42 : prev.fR ? prev.tr : 0, r = !next ? 0 : isV(next) ? 42 : next.fL ? next.tr : 0;
        const lim = (t1 - s) * 0.86; if (l + r > lim) { const q = lim / (l + r); l *= q; r *= q; }
        // Short vowels stop a little shy of their targets; long ones keep moving, settling outwards and then relaxing.
        const from = prev && prev.fR && !isV(prev) ? prev.fR : x.fl, to = next && next.fL && !isV(next) ? next.fL : x.fl, us = x.long ? 0 : x.str ? 0.04 : 0.1;
        const c0 = x.fl.map((f, k) => f + us * (from[k] - f) + 0.025 * (V['ə'][k] - f)), c1 = x.fl.map((f, k) => f + us * (to[k] - f) + (x.long ? 0.06 : 0.035) * (V['ə'][k] - f));
        // transitions leave the consonant fast and ease into the vowel, like the articulators do
        if (from !== x.fl && l > 12) key(s + l * 0.42, from.map((f, k) => f + 0.62 * (c0[k] - f)));
        key(s + l, c0);
        if (t1 - r > s + l + 1) { const h = t1 - r - s - l; if (h > 30) key(s + l + h * 0.45, x.fl); key(t1 - r, c1); }
        if (to !== x.fl && r > 12) key(t1 - r * 0.42, to.map((f, k) => f + 0.62 * (c1[k] - f)));
        const a = x.str ? 1 : 0.8; set(av, t0, t1, a); set(ah, t0, t1, (x.str ? 0.04 : 0.075) + 0.1 * o.breath); set(rd, t0, t1, x.str ? -0.12 : 0.12);
        if (x.nas) { set(n1z, t0, t1, 400); set(n2z, t0, t1, x.f[0] > 600 ? 860 : 720); set(b1, t0, t1, 130); }
        else { // vowels are nasalized a little next to nasal consonants
          if (next && next.t === 'nas') { const q = max(t0, t1 - 55); set(n1z, q, t1, 330); set(b1, q, t1, 105); }
          if (prev && prev.t === 'nas') set(n1z, t0, min(t1, t0 + 25), 320);
        }
        if (isV(prev) && prev.p === x.p) { set(av, t0 - 9, t0 + 9, a * 0.45); bump(f0m, t0, 22, -0.12); }
        continue;
      }
      if (x.t === 'h') {
        const voiced = isV(prev) && isV(next);
        set(ah, t0, t1, i === N - 1 ? 0.6 : 0.85); set(b1, t0, t1, 220); if (voiced) set(av, t0, t1, 0.12); continue;
      }
      if (x.t === 'glot') { // glottal stop: closure flanked by a few slow, creaky pulses
        const a = i === 0 ? t1 - 26 : t0 + 6; set(rd, t0 - 30, t1 + 30, -0.5);
        if (i === 0) set(av, a, t1, 0.4); else if (i < N - 1) { set(av, t0, t0 + 7, 0.3); set(av, t1 - 9, t1, 0.4); }
        bump(f0m, t0, 16, i ? -0.42 : 0); bump(f0m, t1, 16, -0.42); continue;
      }
      if (x.t === 'glide') {
        const e = t1 - t0; key(t0 + e * (i ? 0.4 : 0), x.f); key(t0 + e * 0.6, x.f); set(av, t0, t1, 0.62); set(ah, t0, t1, 0.05); set(b1, t0, t1, 80); continue;
      }
      key(t0, x.fL); key(x.fk, x.fR);
      const f2r = isV(next) || !isV(prev) ? x.fR[1] : x.fL[1];
      if (x.f) { // nasals, laterals, trill, tap: own resonances inside, vowel transitions stop at the edge
        const mid = x.f.map((f, k) => f + (k === 1 ? 0.18 : 0) * ((x.fL[k] + x.fR[k]) / 2 - f)), q = min(9, (t1 - t0) / 4);
        key(t0 + q, mid); key(t1 - q, mid);
      }
      if (x.t === 'nas') {
        set(av, t0, t1, 0.72); set(n2p, t0, t1, x.np || 950); set(n2z, t0, t1, x.z); set(b1, t0, t1, 120); set(wide, t0, t1, 1.15);
      } else if (x.t === 'lat') {
        set(av, t0, t1, x.pl === 'pal' ? 0.72 : 0.64); set(b1, t0, t1, 90); set(wide, t0, t1, 1.15); set(n2p, t0, t1, x.np); set(n2z, t0, t1, x.z);
      } else if (x.t === 'tap') {
        set(av, t0, t1, 0.75); set(av, t0 + 3, t1 - 3, 0.1); set(vb, t0, t1, 0.4);
      } else if (x.t === 'trill') { // tongue-tip beats at ~27 Hz
        const cyc = 36, m = max(2, Math.round((t1 - t0 - 12) / cyc)), c = (t1 - t0) / m;
        set(av, t0, t1, 0.72); set(vb, t0, t1, 0.12);
        for (let k = 0; k < m; k++) { const a = t0 + k * c + 4; set(av, a, a + c * 0.48, 0.1); set(b1, a, a + c * 0.48, 160); events.push({ b: [[2300, 1500, 1], [4200, 1800, 0.4]], amp: 0.035, t0: a + c * 0.48, t1: a + c * 0.48 + 9, att: 1.5, rel: 6, vo: 0 }); }
      } else if (x.t === 'fric') {
        const vo = x.vo || 0, edge = i === N - 1 ? 60 : 24;
        fric(x.n, f2r, t0 - 6, t1 + 6, x.g || 1, i ? 24 : 38, edge, vo);
        set(av, t0, t1, vo * 0.8); if (vo) { set(vb, t0, t1, 0.16); set(b1, t0, t1, 120); set(wide, t0, t1, 1.4); }
        else set(ah, t0, t1, 0.05);
        if (vo) bump(f0m, (t0 + t1) / 2, 32, -0.055); else bump(f0m, t1 + 12, 32, 0.03);
      } else { // stops and affricates
        if (x.vo) { const s = i ? t0 : t0 + 4; set(vb, s, x.rel, 0.3); bump(f0m, x.rel, 28, -0.07); } else bump(f0m, x.rel + x.v + 8, 32, 0.045);
        if (x.mute) continue;
        const g = x.weak, R = x.rel, f2 = f2r, vel = clamp(f2 * 1.02, 1000, 2700), pl = x.pl; let b, amp;
        if (pl === 'lab') { b = [[600, 700, 1], [1700, 1800, 0.45], [4000, 3000, 0.15]]; amp = 0.17; }
        else if (pl === 'alv') { b = [[3900, 1300, 1], [5900, 2200, 0.7]]; amp = 0.32; }
        else if (pl === 'pav') { b = [[3100, 1200, 1], [4900, 2000, 0.6]]; amp = 0.26; }
        else if (pl === 'vel') { b = [[vel, 380, 1], [vel + 2000, 1200, 0.2]]; amp = 0.36; }
        else if (pl === 'uvu') { b = [[1020, 330, 1], [2700, 700, 0.13]]; amp = 0.36; }
        else { b = [[900, 330, 1], [2500, 800, 0.08]]; amp = 0.34; }
        if (x.vo) amp *= 0.62; if (x.asp) amp *= 1.12;
        const bl = pl === 'lab' ? 9 : pl === 'alv' ? 15 : pl === 'pav' ? 12 : 24;
        events.push({ b, amp: amp * g, t0: R, t1: R + min(bl, x.v + 8), att: 0.8, decay: bl / 2.4, rel: 4, vo: 0 });
        if (x.t === 'aff') {
          fric(x.n, f2, R + 2, t1 + 5, x.g || 1, 9, i === N - 1 ? 45 : 20, x.vo ? 0.4 : 0);
          if (x.vo) { set(av, R, t1, 0.3); set(vb, R, t1, 0.18); set(b1, R, t1, 120); }
        } else if (x.vo) {
          if (i === N - 1) { set(av, R + 4, R + 20, 0.2); set(ah, R, t1, 0.14); } else { set(av, R + min(6, x.v), t1, 0.7); set(ah, R, t1, 0.15); }
        } else { // aspiration excites the moving formants; F1 is damped while the glottis is open
          const a = x.asp ? 0.95 : i === N - 1 ? 0.42 * g : 0.4;
          set(ah, R + 3, i === N - 1 ? R + x.v * 0.6 : t1, a); set(b1, R, t1, 260);
        }
      }
    }
    // --- intonation: declination, accent on the stressed syllable, final fall, slow drift ---
    const sc = stressed ? stressed.t0 + min(125, (stressed.t1 - stressed.t0) * 0.62) : T * 0.3, w = k => rng.fork(k);
    const slowF = wander(w('f0'), n, H, 1.6), fastF = wander(w('f1'), n, H, 5), voiceQ = wander(w('q'), n, H, 2.5), level = wander(w('a'), n, H, 3.5);
    const f0 = new Float64Array(n), last = ph[N - 1];
    for (let i = 0; i < n; i++) {
      const t = i * H - PRE, u = clamp(t / T, 0, 1), d = Math.abs(t - sc) / (t < sc ? 105 : 150), q0 = clamp((t - T + 230) / 230, 0, 1), e = q0 * q0 * (3 - 2 * q0);
      f0[i] = o.pitch * (1.03 - 0.13 * u + 0.17 * exp(-Math.pow(d, 2.4) / 2) - 0.12 * e) * f0m[i] * (1 + 0.014 * slowF[i] + 0.006 * fastF[i]);
      // the folds start soft, firm up under stress, and loosen towards the end, so the voice seems to recede
      const soft = exp(-max(0, t) / 55); rd[i] += 0.3 * soft + 0.09 * voiceQ[i]; av[i] *= 1 + 0.045 * level[i]; if (av[i] > 0.5) ah[i] += (0.05 + 0.08 * o.breath) * soft + 0.012 * voiceQ[i];
      rd[i] += 0.62 + 0.45 * o.breath + 0.2 * o.gender + 0.6 * u * u;
      // onset and decay of the whole breath group
      const env = clamp((t + 4) / 30, 0, 1); let fall = 1;
      if (isV(last) || last.t === 'nas' || last.t === 'lat' || last.t === 'glide' || last.t === 'trill' || last.t === 'tap') { const w = min(105, (last.t1 - last.t0) * 0.6 + 20); fall = t > T - w ? 0.5 + 0.5 * cos(Math.PI * clamp((t - T + w) / w, 0, 1)) : 1; ah[i] += 0.1 * (0.5 + o.breath) * clamp((t - T + w) / w, 0, 1); }
      const q = t > T + 8 ? 0 : 1; av[i] *= env * fall * q; vb[i] *= env * q; ah[i] *= t > T + 14 ? 0 : t < 0 ? 0 : 1;
    }
    const AV = smooth(av, 6, H), AH = smooth(ah, 8, H), VB = smooth(vb, 9, H), B1 = smooth(b1, 10, H), W = smooth(wide, 10, H);
    const N1Z = smooth(n1z, 14, H), N2P = smooth(n2p, 13, H), N2Z = smooth(n2z, 13, H), F0 = smooth(f0, 14, H), RD = smooth(rd, 22, H);
    const scale = 1 + 0.17 * o.gender, F = K.map((k, j) => smooth(trackKeys(k, n, H, V['ə'][j]), 10, H));
    F.forEach((f, j) => { const v = wander(w('F' + j), n, H, 3); for (let i = 0; i < n; i++) f[i] *= 1 + 0.007 * v[i]; });

    // --- source: LF pulses with jitter and shimmer ---
    const src = new Float64Array(len), open = new Float64Array(len), jit = rng.fork('jit');
    let pos = 0, ja = 0, sa = 0; const OS = 3, tri = () => jit.next() + jit.next() - 1; // cycle-to-cycle irregularity is mostly correlated
    while (pos < len) {
      ja = 0.75 * ja + 0.66 * tri(); sa = 0.75 * sa + 0.66 * tri();
      const fi = min(n - 1, Math.floor(pos / hop)), per = (fs / F0[fi]) * (1 + 0.008 * ja + 0.003 * tri()), sh = 1 + 0.06 * sa + 0.02 * tri(), P = lf(RD[fi]);
      const a = Math.ceil(pos), b = min(len, Math.ceil(pos + per));
      for (let i = a; i < b; i++) {
        let s = 0; for (let k = 0; k < OS; k++) s += lfAt(P, (i - pos + (k - 1) / OS) / per);
        src[i] = (s / OS) * sh; const t = (i - pos) / per; open[i] = 0.5 - 0.5 * cos(TAU * min(1, t / (P.Te + 0.1)));
      }
      pos += per;
    }

    // presence: a gentle shelf (zero 800 Hz, pole 3 kHz) so F2 and F3 stand at natural levels against F1 (cf. Peterson & Barney)
    { const z = exp(-TAU * 800 / fs), p = exp(-TAU * 3000 / fs), g = (1 - p) / (1 - z); let px = 0, py = 0; for (let i = 0; i < len; i++) { const y = g * (src[i] - z * px) + p * py; px = src[i]; py = y; src[i] = y; } }

    // --- cascade ---
    const out = new Float64Array(len), asp = rng.fork('asp');
    const NR = 12, B = new Float64Array(NR), Cc = new Float64Array(NR), A = new Float64Array(NR), y1 = new Float64Array(NR), y2 = new Float64Array(NR), isZ = [1, 0, 1, 0]; // slots 0..3 nasal zero/pole pairs
    const kT = 1 / fs, nyq = fs * 0.47;
    const coef = (j, f, bw) => { const r = exp(-Math.PI * bw * kT); Cc[j] = -r * r; B[j] = 2 * r * cos(TAU * f * kT); A[j] = 1 - B[j] - Cc[j]; };
    const hi = [[4500, 280], [5500, 380], [6700, 550], [8000, 800]].map(([f, b]) => [f * scale, b]).filter(([f]) => f < nyq);
    hi.forEach(([f, b], k) => coef(8 + k, f, b));
    const nres = 8 + hi.length; coef(1, 270, 100);
    let l1 = 0, l2 = 0, lpn = 0, dcx = 0, dcy = 0; const lr = exp(-Math.PI * 160 * kT), lb = 2 * lr * cos(TAU * 170 * kT), lc = -lr * lr, la = 1 - lb - lc, dcR = exp(-TAU * 45 * kT);
    for (let i = 0; i < len; i++) {
      const fi = (i / hop) | 0, u = (i - fi * hop) / hop;
      if (i % hop === 0) {
        const w = W[fi], g = 1 + 0.12 * o.gender;
        coef(0, N1Z[fi], 100); coef(2, N2Z[fi], 170); coef(3, N2P[fi], 170);
        coef(4, F[0][fi] * scale, B1[fi] * g * (1 + 0.45 * open[i] * min(1, AV[fi]))); // the open glottis damps F1
        coef(5, F[1][fi] * scale, (75 + F[1][fi] * 0.018) * w * g); coef(6, F[2][fi] * scale, 140 * w * g); coef(7, F[3][fi] * scale, 220 * w * g);
      }
      const va = AV[fi] + (AV[fi + 1] - AV[fi]) * u, ha = AH[fi] + (AH[fi + 1] - AH[fi]) * u, ba = VB[fi] + (VB[fi + 1] - VB[fi]) * u;
      const wn = asp.next() * 2 - 1; lpn = wn - 0.35 * lpn; // gently brightened noise
      let x = src[i] * va + lpn * ha * 0.25 * (1 - 0.78 * min(1, va * 1.6) * (1 - open[i]));
      for (let j = 0; j < nres; j++) {
        if (j < 4 && isZ[j]) { const y = (x - B[j] * y1[j] - Cc[j] * y2[j]) / A[j]; y2[j] = y1[j]; y1[j] = x; x = y; }
        else { x = A[j] * x + B[j] * y1[j] + Cc[j] * y2[j]; y2[j] = y1[j]; y1[j] = x; }
      }
      const l = la * src[i] * ba + lb * l1 + lc * l2; l2 = l1; l1 = l;
      x += l; dcy = x - dcx + dcR * dcy; dcx = x; out[i] = dcy;
    }

    // --- parallel noise events ---
    const REF = 0.68, gscale = 1 + 0.1 * o.gender; // REF: RMS of a stressed vowel at the cascade output
    events.forEach((e, ei) => {
      const a = max(0, Math.round(((e.t0 + PRE) * fs) / 1000)), m = min(len - a, Math.round(((e.t1 - e.t0) * fs) / 1000)); if (m < 4) return;
      const nr = rng.fork('n' + ei), warm = 160, x = new Float64Array(m + warm), y = new Float64Array(m + warm); let pow = 0;
      for (let i = 0; i < x.length; i++) x[i] = nr.next() * 2 - 1;
      for (const [f, bw, g] of e.b) { // each band: two cascaded band-pass biquads
        const w = TAU * min(f * gscale, nyq * 0.95) * kT, al = sin(w) * Math.sinh(clamp(bw * gscale * 1.5 / (2 * f * gscale), 0.05, 2)), a0 = 1 + al, b0 = al / a0, a1 = (-2 * cos(w)) / a0, a2 = (1 - al) / a0;
        const run = (inp, res) => { let p1 = 0, p2 = 0, q1 = 0, q2 = 0, r1 = 0, r2 = 0; for (let i = 0; i < inp.length; i++) { const v = inp[i], p = b0 * (v - p2) - a1 * q1 - a2 * q2; p2 = p1; p1 = v; const z = b0 * (p - r2) - a1 * res[0] - a2 * res[1]; r2 = r1; r1 = p; q2 = q1; q1 = p; res[1] = res[0]; res[0] = z; res.f(z, i); } };
        const imp = new Float64Array(400); imp[0] = 1; let en = 0; const s1 = [0, 0]; s1.f = z => { en += z * z; }; run(imp, s1);
        const gn = g / Math.sqrt(en / 3 + 1e-12); pow += g * g; // uniform noise has variance 1/3
        const s2 = [0, 0]; s2.f = (z, i) => { y[i] += z * gn; }; run(x, s2);
      }
      const gain = (e.amp * REF) / Math.sqrt(pow), at = max(2, (e.att * fs) / 1000), rl = max(2, (min(e.rel, (e.t1 - e.t0) * 0.6) * fs) / 1000), dec = e.decay ? 1000 / (e.decay * fs) : 0;
      for (let i = 0; i < m; i++) {
        let g = gain * (i < at ? 0.5 - 0.5 * cos((Math.PI * (i + 0.5)) / at) : 1) * (m - i < rl ? 0.5 - 0.5 * cos((Math.PI * (m - i - 0.5)) / rl) : 1);
        if (dec) g *= exp(-max(0, i - at) * dec);
        if (e.vo) g *= 0.45 + 0.85 * open[a + i]; // voiced frication pulses with the glottis
        out[a + i] += y[i + warm] * g;
      }
    });

    // --- level: even loudness across words, always below full scale, silent edges ---
    const win = Math.round(fs * 0.03), fr = []; let peak = 1e-9, h1 = 0, hx = 0;
    const hpR = exp(-TAU * 130 * kT); let acc = 0;
    for (let i = 0; i < len; i++) { peak = max(peak, Math.abs(out[i])); h1 = out[i] - hx + hpR * h1; hx = out[i]; acc += h1 * h1; if (i % win === win - 1) { fr.push(acc / win); acc = 0; } }
    const top = max(...fr, 1e-12), act = fr.filter(v => v > top * 0.03); // roughly 15 dB gate
    const loud = Math.sqrt(act.reduce((s, v) => s + v, 0) / (act.length || 1)), gain = min(0.125 / max(loud, 1e-6), 0.88 / peak);
    const samples = new Float32Array(len), fin = Math.round(fs * 0.012), fo = Math.round(fs * 0.04);
    for (let i = 0; i < len; i++) { const a = i < fin ? 0.5 - 0.5 * cos((Math.PI * i) / fin) : 1, j = len - 1 - i, b = j < fo ? 0.5 - 0.5 * cos((Math.PI * j) / fo) : 1; samples[i] = out[i] * gain * a * b; }
    return { samples, sampleRate: fs };
  }

  // When things happen in a rendered word, for captions, animation and tests: [{ p, t0, t1, release }] in seconds.
  function timeline(form, opts) {
    const o = Object.assign({ rate: 1, stress: 0, seed: 0 }, opts || {}); o.rate = clamp(+o.rate || 1, 0.3, 3); o.stress = +o.stress || 0;
    return plan(form, o).ph.map(x => ({ p: x.p, t0: (x.t0 + 24) / 1000, t1: (x.t1 + 24) / 1000, release: x.rel === undefined ? null : (x.rel + 24) / 1000 }));
  }

  // Each language keeps one speaker. Low-discrepancy spacing keeps parent and daughter ids audibly apart.
  function speakerFor(langId) {
    const id = Number.isFinite(+langId) && langId !== null ? Math.abs(Math.floor(+langId)) : SUB.hash(langId) % 9973;
    const r = SUB.rng('speaker/' + id), frac = x => x - Math.floor(x), high = id % 2 === 1, u = frac(0.31 + id * 0.6180339887);
    return { pitch: Math.round(high ? 168 + 46 * u : 88 + 44 * u), gender: +(high ? 0.72 + 0.28 * frac(0.5 + id * 0.7548776662) : 0.3 * frac(0.5 + id * 0.7548776662)).toFixed(3),
      rate: +r.range(0.84, 0.98).toFixed(3), breath: +r.range(0.25, 0.75).toFixed(3), seed: 1000 + id };
  }

  // ---------- playback (browser main thread only) ----------
  let ctx = null, bus = null, job = null;
  const cache = new Map();
  function rendered(form, opts) {
    const k = JSON.stringify([form, opts || null]); let r = cache.get(k);
    if (!r) { r = render(form, opts); if (cache.size > 80) cache.delete(cache.keys().next().value); cache.set(k, r); }
    return r;
  }
  // A small stone room: early reflections, then a darkening, decorrelated tail.
  function roomImpulse(c) {
    const fs = c.sampleRate, L = Math.floor(fs * 1.5), b = c.createBuffer(2, L, fs);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch), r = SUB.rng('room' + ch); let lp = 0, e = 0;
      for (let i = 0; i < L; i++) {
        const t = i / fs, cut = 0.5 * exp(-t * 3.2) + 0.06, on = clamp((t - 0.012) / 0.03, 0, 1);
        lp += cut * (r.next() * 2 - 1 - lp); d[i] = lp * on * exp(-t * 4.6) * (t > 1.4 ? (1.5 - t) * 10 : 1);
      }
      for (let k = 0; k < 7; k++) { const at = Math.floor(fs * (0.009 + 0.0075 * k + 0.004 * r.next())); d[at] += (r.chance(0.5) ? 1 : -1) * 0.5 * Math.pow(0.78, k); }
      for (let i = 0; i < L; i++) e += d[i] * d[i];
      const g = 1 / Math.sqrt(e); for (let i = 0; i < L; i++) d[i] *= g;
    }
    return b;
  }
  // Creates or wakes the shared context. Called synchronously from speak()/sequence(), so a click handler counts as the gesture.
  function wake() {
    const AC = G.AudioContext || G.webkitAudioContext; if (!AC) return null;
    const ua = G.navigator && G.navigator.userActivation;
    if ((!ctx || ctx.state === 'closed') && ua && !ua.hasBeenActive) return null; // no gesture yet: stay silent, and don't create one
    try {
      if (!ctx || ctx.state === 'closed') {
        ctx = new AC();
        const dry = ctx.createGain(), wet = ctx.createGain(), hp = ctx.createBiquadFilter(), room = ctx.createConvolver(), warm = ctx.createBiquadFilter();
        room.normalize = false; room.buffer = roomImpulse(ctx); dry.gain.value = 0.85; wet.gain.value = 0.26;
        hp.type = 'highpass'; hp.frequency.value = 180; warm.type = 'highshelf'; warm.frequency.value = 3800; warm.gain.value = -2.5;
        warm.connect(dry); dry.connect(ctx.destination); warm.connect(hp); hp.connect(room); room.connect(wet); wet.connect(ctx.destination);
        bus = warm;
      }
      if (ctx.state !== 'running') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
    } catch (e) { ctx = null; bus = null; }
    return ctx;
  }
  function newJob() {
    if (job) job.cancel();
    const j = { dead: false, undo: null, cancel() { if (j.dead) return; j.dead = true; if (job === j) job = null; const u = j.undo; j.undo = null; if (u) u(); } };
    return (job = j);
  }
  function finish(j) { j.dead = true; if (job === j) job = null; }
  // Waits; cancelling the job ends the wait at once.
  const wait = (j, s) => new Promise(res => { if (j.dead) return res(); const id = setTimeout(() => { j.undo = null; res(); }, s * 1000); j.undo = () => { clearTimeout(id); res(); }; });
  function running(j, c) { // resume() may stay pending for ever without a gesture, so never wait on it unboundedly
    if (c.state === 'running') return Promise.resolve();
    return new Promise(res => {
      let id = 0; const done = () => { clearTimeout(id); j.undo = null; res(); };
      id = setTimeout(done, 800); j.undo = done;
      const p = c.resume(); if (p && p.then) p.then(done, done);
    });
  }
  async function play(j, r, c) {
    const dur = r.samples.length / r.sampleRate;
    if (c) await running(j, c);
    if (j.dead) return;
    if (!c || c.state !== 'running') return wait(j, dur); // no audio: keep the timing so captions still move
    await new Promise(res => {
      const buf = c.createBuffer(1, r.samples.length, r.sampleRate); buf.getChannelData(0).set(r.samples);
      const s = c.createBufferSource(), g = c.createGain(); s.buffer = buf; s.connect(g); g.connect(bus);
      let over = false, id = 0;
      const end = () => { if (over) return; over = true; clearTimeout(id); s.onended = null; j.undo = null; res(); };
      j.undo = () => {
        try { const t = c.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(1, t); g.gain.linearRampToValueAtTime(0, t + 0.045); s.stop(t + 0.06); } catch (e) { /* already stopped */ }
        end();
      };
      s.onended = end; id = setTimeout(end, dur * 1000 + 1200); // in case onended never comes (suspended tab)
      s.start(c.currentTime + 0.02);
    });
  }
  // Both resolve true when played to the end, false when stopped or replaced by a newer call.
  async function speak(form, opts) {
    const j = newJob(), c = wake();
    try { await play(j, rendered(form, opts), c); const ok = !j.dead; return ok; } finally { finish(j); }
  }
  async function sequence(items, opt) {
    const { gap = 0.25, onStart } = opt || {}, j = newJob(); let c = wake();
    try {
      for (let i = 0; i < items.length; i++) {
        if (i) await wait(j, gap);
        if (j.dead) return false;
        const r = rendered(items[i].form, items[i].opts);
        if (c) { await running(j, c); if (c.state !== 'running') c = null; } if (j.dead) return false;
        if (onStart) onStart(i);
        if (j.dead) return false;
        await play(j, r, c);
      }
      return !j.dead;
    } finally { finish(j); }
  }
  function stop() { if (job) job.cancel(); }

  SUB.voice = { render, speak, sequence, stop, speakerFor, timeline, VOWEL_FORMANTS: Object.assign({}, V, NASAL_V) };
  if (typeof module !== 'undefined') module.exports = SUB;
})(typeof globalThis !== 'undefined' ? globalThis : self);

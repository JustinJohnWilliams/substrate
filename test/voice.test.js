// Measures the synthesizer. `node test/voice.test.js` runs the checks; VOICE_OUT=<dir> also writes spectrogram PNGs and WAVs.
'use strict';
const SUB = require('../src/core.js'); require('../src/voice.js');
const fs = require('fs'), path = require('path'), zlib = require('zlib'), V = SUB.voice, VERBOSE = process.argv.includes('-v');
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : (fail++, console.log('FAIL', m)); };
const say = (...a) => console.log(...a), rms = (x, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); }, dB = v => 20 * Math.log10(v + 1e-9);

// ---------- analysis ----------
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let L = 2; L <= n; L <<= 1) for (let k = 0; k < L / 2; k++) {
    const c = Math.cos((-2 * Math.PI * k) / L), s = Math.sin((-2 * Math.PI * k) / L);
    for (let i = k; i < n; i += L) { const j = i + L / 2, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; }
  }
}
function power(x, at, win, N) { // Hann-windowed power spectrum centred on sample `at`
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < win; i++) re[i] = (x[at - (win >> 1) + i] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / win));
  fft(re, im); const p = new Float64Array(N / 2); for (let i = 0; i < N / 2; i++) p[i] = re[i] * re[i] + im[i] * im[i]; return p;
}
function avgPower(x, sr, t0, t1) { const N = 1024, a = new Float64Array(N / 2); let n = 0; for (let t = t0; t <= t1; t += 0.004) { const p = power(x, Math.round(t * sr), 512, N); for (let i = 0; i < p.length; i++) a[i] += p[i]; n++; } return a.map(v => v / n); }
const centroid = (p, sr, lo = 0) => { let s = 0, w = 0; p.forEach((v, i) => { const f = (i * sr) / (2 * p.length); if (f >= lo) { s += v; w += v * f; } }); return w / s; };
const band = (p, sr, a, b) => { let s = 0; p.forEach((v, i) => { const f = (i * sr) / (2 * p.length); if (f >= a && f < b) s += v; }); return s; };
// LPC formants: decimate to 8 kHz, pre-emphasize, autocorrelation + Levinson, peaks of the all-pole envelope
function lpcFormants(x, sr, t, ms = 60, order = 10) {
  const D = 3, taps = 61, lp = [], w = Math.round((ms / 1000) * sr / D); for (let i = 0; i < taps; i++) { const k = i - 30, h = k ? Math.sin((Math.PI * k * 0.94) / D) / (Math.PI * k) : 0.94 / D; lp.push(h * (0.54 + 0.46 * Math.cos((Math.PI * k) / 30))); }
  const y = new Float64Array(w), c = Math.round(t * sr); let prev = 0;
  for (let i = 0; i < w; i++) { let s = 0; const at = c + (i - (w >> 1)) * D; for (let k = 0; k < taps; k++) s += lp[k] * (x[at + k - 30] || 0); y[i] = (s - 0.95 * prev) * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (w - 1))); prev = s; }
  const r = []; for (let k = 0; k <= order; k++) { let s = 0; for (let i = k; i < w; i++) s += y[i] * y[i - k]; r.push(s); }
  r[0] *= 1.00001; let a = [1], e = r[0];
  for (let i = 1; i <= order; i++) { let s = r[i]; for (let j = 1; j < i; j++) s += a[j] * r[i - j]; const k = -s / e, b = a.slice(); for (let j = 1; j < i; j++) b[j] = a[j] + k * a[i - j]; b[i] = k; a = b; e *= 1 - k * k; }
  const mag = []; for (let f = 100; f < 3950; f += 5) { let u = 0, v = 0; const q = (2 * Math.PI * f) / (sr / D); a.forEach((c, k) => { u += c * Math.cos(q * k); v += c * Math.sin(q * k); }); mag.push(1 / (u * u + v * v)); }
  const pk = []; for (let i = 1; i < mag.length - 1; i++) if (mag[i] > mag[i - 1] && mag[i] >= mag[i + 1]) pk.push(100 + i * 5);
  return pk;
}
const mid = s => (s.t0 + s.t1) / 2;

// ---------- 1. vowels ----------
{
  say('vowel   target F1 F2 F3        measured peaks (LPC, steady middle; a lone long-ish vowel, 90 Hz voice)');
  let worst = 0;
  for (const v of SUB.VOWELS) {
    const o = { pitch: 90, rate: 0.7, seed: 3 }, r = V.render([v], o), s = V.timeline([v], o)[0], t = s.t0 + (s.t1 - s.t0) * 0.42;
    const tg = V.VOWEL_FORMANTS[v.replace('ː', '')], pk = lpcFormants(r.samples, r.sampleRate, t);
    const nas = 'ĩ ũ ẽ õ ã'.includes(v), got = tg.slice(0, 3).map(f => pk.reduce((b, p) => (Math.abs(p - f) < Math.abs(b - f) ? p : b), 1e5));
    const err = got.map((g, k) => Math.abs(g - tg[k]) / Math.max(tg[k], [600, 0, 0][k]));
    if (!nas) { worst = Math.max(worst, ...err); ok(err.every(e => e < 0.09), `${v} formants ${got} vs ${tg}`); }
    if (VERBOSE || !v.includes('ː')) say(v.padEnd(7), tg.slice(0, 3).join(' ').padEnd(22), pk.join(' '));
  }
  say('worst oral-vowel formant error (F1 re 600 Hz floor):', (worst * 100).toFixed(1) + '%');
}

// ---------- 2. stops: closure, then burst, then voicing at the right lag ----------
{
  say('\nstop  closure dB re vowel  burst rise dB   voicing lag ms   burst centroid Hz');
  for (const c of 'p t k q kʷ pʰ tʰ kʰ b d ɡ ɡʷ ts tʃ dz dʒ'.split(' ')) {
    const f = ['a', c, 'a'], r = V.render(f, { stress: 1 }), x = r.samples, sr = r.sampleRate, [a, s] = V.timeline(f, { stress: 1 });
    const vow = rms(x, (mid(a) - 0.02) * sr | 0, (mid(a) + 0.02) * sr | 0), clo = rms(x, (s.release - 0.028) * sr | 0, (s.release - 0.006) * sr | 0);
    // high-passed energy (1st difference) shows the burst above the voice bar
    const d = x.map((v, i) => v - (x[i - 1] || 0)), before = rms(d, (s.release - 0.02) * sr | 0, (s.release - 0.004) * sr | 0), burst = rms(d, s.release * sr | 0, (s.release + 0.009) * sr | 0);
    let lag = -1; const lowp = t => { const p = power(x, t * sr | 0, 480, 512); return band(p, sr, 60, 420); }, ref = lowp(s.t1 + 0.05);
    for (let t = s.release; t < s.t1 + 0.06; t += 0.002) if (lowp(t) > ref * 0.12) { lag = (t - s.release) * 1000; break; }
    const cen = centroid(power(x, (s.release + 0.005) * sr | 0, 200, 512), sr, 300);
    say(c.padEnd(5), dB(clo / vow).toFixed(1).padStart(8), dB(burst / before).toFixed(1).padStart(18), lag.toFixed(0).padStart(14), cen.toFixed(0).padStart(16));
    const vo = 'bdɡ'.includes(c[0]);
    ok(dB(clo / vow) < (vo ? -9 : -40), c + ' closure quiet'); ok(dB(burst / before) > (vo ? 5 : 20), c + ' burst');
    if (vo) ok(dB(clo / vow) > -30, c + ' has a voice bar'); if (/ʰ/.test(c)) ok(lag > 45, c + ' aspirated lag ' + lag); if ('ptk'.includes(c)) ok(lag < 40, c + ' short lag ' + lag);
  }
}

// ---------- 3. fricatives, nasals ----------
{
  const cen = {}, lev = {};
  for (const c of 's ʃ x f θ ɸ ɬ h'.split(' ')) { const f = ['a', c, 'a'], r = V.render(f), s = V.timeline(f)[1], p = avgPower(r.samples, r.sampleRate, s.t0 + 0.03, s.t1 - 0.03), a = V.timeline(f)[0]; cen[c] = centroid(p, r.sampleRate, 200); lev[c] = dB(rms(r.samples, (s.t0 + 0.03) * 24000 | 0, (s.t1 - 0.03) * 24000 | 0) / rms(r.samples, (a.t0 + 0.05) * 24000 | 0, (a.t1 - 0.04) * 24000 | 0)); }
  say('\nfricative centroid Hz / level dB re vowel:', Object.keys(cen).map(c => `${c} ${cen[c].toFixed(0)}/${lev[c].toFixed(0)}`).join('  '));
  ok(cen.s > cen['ʃ'] && cen['ʃ'] > cen.x, 's > ʃ > x'); ok(cen.s > 5500 && cen.x < 2500, 'centroid ranges'); ok(cen.f > cen['ɸ'], 'f brighter than ɸ');
  ok(lev.s > lev.f + 4 && lev['ʃ'] > lev['θ'] + 4, 'sibilants louder');
  const line = [];
  for (const c of ['m', 'n', 'ɲ', 'ŋ']) { const f = ['a', c, 'a'], r = V.render(f), s = V.timeline(f), p = avgPower(r.samples, 24000, mid(s[1]) - 0.008, mid(s[1]) + 0.008), q = avgPower(r.samples, 24000, mid(s[0]), mid(s[0]) + 0.01); const lo = band(p, 24000, 100, 500) / band(p, 24000, 100, 8000), lv = band(q, 24000, 100, 500) / band(q, 24000, 100, 8000); line.push(`${c} ${(lo * 100).toFixed(0)}% (vowel ${(lv * 100).toFixed(0)}%)`); ok(lo > 0.8 && lo > lv + 0.2, c + ' murmur is low ' + lo); }
  say('energy below 500 Hz in nasal murmurs:', line.join('  '));
}

// ---------- 4. signal hygiene over many words ----------
const WORDS = ['a', 'r i v', 'd a n u', 'aː b o n', 't a m e s a', 'kʷ e l t', 'tʃ a r uː', 'ʔ a ʔ i', 'm r', 's', 'p', 'ʔ', 'h', 'n ĩ ɬ a ʎ e', 'pʰ ɑ t t u', 'ɡ r oː n d a', 's t r ɛ k s', 'z i ʒ y v œ', 'q o ɣ ɔ q', 'e e o', 'ŋ ø m ɨ ŋ', 'l uː θ i ð ə l', 'w ɛ s ɾ ã j', 'dz a dʒ o ts', 'β ũ ɸ i x', 'i j a w o', 'k t p a', 'h aː h', 's a n t i kʰ o r a m e'].map(w => w.normalize('NFC').split(' '));
{
  let n = 0, worstDC = 0, pk = 0, ms = 0, sec = 0; const loud = [];
  const all = WORDS.concat(SUB.CONSONANTS.map(c => ['a', c, 'i']), SUB.CONSONANTS.map(c => [c, 'u']), SUB.CONSONANTS.map(c => ['e', c]), SUB.VOWELS.map(v => ['t', v]));
  V.render(['a']);
  for (const w of all) for (const o of [{}, V.speakerFor(n)]) {
    n++; const T = process.hrtime.bigint(), r = V.render(w, o); ms += Number(process.hrtime.bigint() - T) / 1e6; const x = r.samples, sr = r.sampleRate; sec += x.length / sr;
    let m = 0, dc = 0, bad = 0; for (const v of x) { if (!Number.isFinite(v)) bad++; m = Math.max(m, Math.abs(v)); dc += v; } dc /= x.length;
    ok(!bad, w + ' finite'); ok(m < 0.9, w + ' peak ' + m); ok(m > 0.05, w + ' audible ' + m); pk = Math.max(pk, m); worstDC = Math.max(worstDC, Math.abs(dc));
    ok(x[0] === 0 && Math.abs(x[x.length - 1]) < 1e-6 && rms(x, 0, 120) < 1e-3 && rms(x, x.length - 240) < 1e-3, w + ' edges ' + rms(x, 0, 120) + ' ' + rms(x, x.length - 240));
    // clicks: energy at the very top of the band (10.5-12 kHz) should never spike far above its surroundings
    const hp = new Float64Array(x.length); for (let i = 3; i < x.length; i++) hp[i] = x[i] - 3 * x[i - 1] + 3 * x[i - 2] - x[i - 3];
    let big = 0, at = 0; for (let i = 0; i < hp.length; i++) if (Math.abs(hp[i]) > big) { big = Math.abs(hp[i]); at = i; }
    const loc = Math.max(rms(hp, Math.max(0, at - 160), Math.min(hp.length, at + 160)), 0.004); ok(big / loc < 9, `${w} click ${(big / loc).toFixed(1)} at ${(at / sr).toFixed(3)}`);
    if (w.some(SUB.isVowel)) { const fr = []; for (let i = 0; i + 720 < x.length; i += 720) fr.push(rms(x, i, i + 720)); const top = Math.max(...fr), act = fr.filter(v => v > top * 0.18); loud.push([dB(Math.sqrt(act.reduce((s, v) => s + v * v, 0) / act.length)), w.join('')]); }
  }
  loud.sort((a, b) => a[0] - b[0]); const mean = loud.reduce((s, l) => s + l[0], 0) / loud.length, sd = Math.sqrt(loud.reduce((s, l) => s + (l[0] - mean) ** 2, 0) / loud.length);
  ok(worstDC < 1e-3, 'DC ' + worstDC); ok(sd < 1.8, 'loudness spread ' + sd);
  say(`\n${n} renders: peak max ${pk.toFixed(2)}, worst DC ${worstDC.toExponential(1)}, active RMS ${mean.toFixed(1)} dBFS sd ${sd.toFixed(2)} (quietest ${loud[0][1]} ${loud[0][0].toFixed(1)}, loudest ${loud.at(-1)[1]} ${loud.at(-1)[0].toFixed(1)})`);
  say(`render time ${(ms / n).toFixed(1)} ms per word (mean word ${(sec / n).toFixed(2)} s)`); ok(ms / n < 60, 'too slow');
  const a = V.render(['t', 'a'], { seed: 1 }).samples, b = V.render(['t', 'a'], { seed: 1 }).samples, c = V.render(['t', 'a'], { seed: 2 }).samples;
  ok(a.every((v, i) => v === b[i]), 'deterministic'); ok(a.some((v, i) => v !== c[i]), 'seed matters');
  for (const sr of [16000, 44100, 48000]) { const r = V.render(['s', 'a', 'k', 'i'], { sampleRate: sr }); let m = 0; for (const v of r.samples) m = Math.max(m, Math.abs(v)); ok(r.sampleRate === sr && m > 0.1 && m < 0.9, 'rate ' + sr + ' peak ' + m); }
  ok(V.render([]).samples.length > 0, 'empty form'); ok(V.render(['?', 'a']).samples.length > 1000, 'unknown skipped');
}

// ---------- 5. every phoneme differs from every other ----------
{
  const NB = 24, mel = f => 2595 * Math.log10(1 + f / 700), top = mel(10000);
  const feat = (form, t0, t1, r) => { const out = [], M = 16; for (let k = 0; k < M; k++) { const p = power(r.samples, (t0 + ((t1 - t0) * (k + 0.5)) / M) * 24000 | 0, 360, 512), b = new Float64Array(NB); p.forEach((v, i) => { const m = (mel((i * 24000) / 1024 * 2) / top) * NB | 0; if (m < NB) b[m] += v; }); out.push(b.map(v => Math.max(-65, 10 * Math.log10(v + 1e-9)))); } return out; };
  const dist = (a, b) => { let s = 0; a.f.forEach((fa, k) => fa.forEach((v, j) => { s += (v - b.f[k][j]) ** 2; })); return Math.sqrt(s / (16 * NB)) + 30 * Math.abs(Math.log2(a.d / b.d)) / 4; };
  // Renderings of one phoneme vary with the seed (timing, pitch, voice quality), as a person's do. So: average four of them into a
  // template per phoneme, then require fresh seeds to land nearest their own template, and templates to stay well apart.
  const run = (list, make, name) => {
    const one = (p, seed) => { const f = make(p), o = { stress: f.length - 1, seed }, r = V.render(f, o), s = V.timeline(f, o)[f.indexOf(p)]; return { p, d: s.t1 - s.t0, f: feat(f, Math.max(0, s.t0 - 0.05), s.t1 + 0.06, r) }; };
    const T = list.map(p => { const v = [1, 2, 3, 4].map(k => one(p, k)); return { p, d: v.reduce((s, x) => s + x.d, 0) / 4, f: v[0].f.map((fr, k) => fr.map((_, j) => v.reduce((s, x) => s + x.f[k][j], 0) / 4)) }; });
    const pairs = []; for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) pairs.push([dist(T[i], T[j]), T[i].p + ' / ' + T[j].p]);
    pairs.sort((a, b) => a[0] - b[0]); for (const [d, n] of pairs) ok(d > 4, `${n} templates apart ${d.toFixed(1)}`);
    let n = 0; const miss = []; for (const p of list) for (const seed of [5, 6, 7]) { const x = one(p, seed); let best = null, bd = 1e9; for (const t of T) { const d = dist(x, t); if (d < bd) { bd = d; best = t.p; } } n++; if (best !== p) miss.push(p + '>' + best); }
    ok(!miss.length, name + ' misheard: ' + miss.join(' '));
    say(`${name}: ${n - miss.length}/${n} fresh renderings nearest their own template; closest templates`, pairs.slice(0, 7).map(p => `${p[1]} ${p[0].toFixed(1)}`).join(', '));
  };
  say('\nspectro-temporal distance, dB'); run(SUB.CONSONANTS, c => ['a', c, 'a'], 'consonants'); run(SUB.VOWELS, v => ['t', v], 'vowels');
}

// ---------- 6. pitch and speakers ----------
{
  const f0 = (x, sr, t) => { let best = 0, at = 0; const N = 900, a = (t * sr | 0) - N / 2; for (let L = sr / 330 | 0; L < sr / 60; L++) { let s = 0, p = 0, q = 0; for (let i = a; i < a + N; i++) { s += x[i] * x[i + L]; p += x[i] ** 2; q += x[i + L] ** 2; } s /= Math.sqrt(p * q); if (s > best + 0.02) { best = s; at = L; } } return sr / at; };
  const w = ['m', 'a', 'n', 'i', 'l', 'o'], at = st => { const o = { stress: st, pitch: 120 }, r = V.render(w, o); return V.timeline(w, o).filter((_, i) => i % 2).map(s => Math.round(f0(r.samples, 24000, mid(s) - 0.01))); };
  const p = [0, 1, 2].map(at); say('\nf0 per vowel of "manilo", stress 0/1/2:', JSON.stringify(p)); ok(p[0][0] > p[0][2] + 15 && p[1][1] > p[0][1] && p[2][2] > p[0][2], 'stress moves the pitch peak');
  const sp = [...Array(10).keys()].map(V.speakerFor); say('speakers:', sp.map(s => `${s.pitch}/${s.gender}/${s.rate}`).join(' ')); ok(JSON.stringify(V.speakerFor(4)) === JSON.stringify(sp[4]), 'speaker stable');
}

// ---------- 7. playback logic against a fake AudioContext ----------
async function playback() {
  const log = [], node = extra => Object.assign({ connect() {}, gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime(v) { log.push('fade' + v); } }, frequency: { value: 0 } }, extra);
  let made = 0, t0 = performance.now(), resumable = true;
  class Fake { constructor() { made++; this.state = 'suspended'; this.sampleRate = 8000; this.destination = {}; } get currentTime() { return (performance.now() - t0) / 1000; }
    resume() { return resumable ? Promise.resolve().then(() => { this.state = 'running'; }) : new Promise(() => {}); }
    createBuffer(c, n) { const d = new Float32Array(n); return { length: n, getChannelData: () => d }; }
    createGain() { return node(); } createBiquadFilter() { return node(); } createConvolver() { return node(); }
    createBufferSource() { const s = node({ start() { log.push('start'); s.id = setTimeout(() => s.onended && s.onended(), (s.buffer.length / 24000) * 1000); }, stop() { log.push('stop'); clearTimeout(s.id); } }); return s; } }
  ok((await V.speak(['ɾ'])) === true && made === 0, 'silent without AudioContext'); globalThis.AudioContext = Fake;
  const T = async p => { const a = performance.now(), v = await p; return [v, performance.now() - a]; };
  const a = T(V.speak(['a', 'n', 'a'])); await new Promise(r => setTimeout(r, 60)); const b = T(V.speak(['a']));
  const [av, at] = await a, [bv, bt] = await b; ok(av === false && at < 150, 'new speak cuts the old ' + at); ok(bv === true && bt > 150, 'second completes ' + bt); ok(log.join() === 'start,fade0,stop,start', log.join());
  const seen = [], q = T(V.sequence([{ form: ['a'] }, { form: ['i'] }, { form: ['u'] }], { gap: 5, onStart: i => seen.push(i) })); setTimeout(V.stop, 600); const [qv, qt] = await q; ok(qv === false && qt < 800 && seen.join() === '0', 'stop during a gap resolves ' + qt + seen);
  const seen2 = [], s2 = await V.sequence([{ form: ['a'] }, { form: ['i'] }], { gap: 0.01, onStart: i => seen2.push(i) }); ok(s2 && seen2.join() === '0,1', 'sequence completes'); ok(made === 1, 'one shared context'); V.stop();
}

// ---------- pictures ----------
function png(file, w, h, px) {
  const crcT = [...Array(256).keys()].map(n => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }), crc = b => { let c = ~0; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length); b.write(t, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
  const raw = Buffer.alloc(h * (w + 1)); for (let y = 0; y < h; y++) Buffer.from(px.buffer, y * w, w).copy(raw, y * (w + 1) + 1);
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w); hd.writeUInt32BE(h, 4); hd[8] = 8; fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
function picture(dir, words) { // wide-band spectrograms, 0-8 kHz, one row per word, phoneme boundaries as ticks, 1 kHz grid dots, waveform below
  const PW = 1100, RH = 300, WH = 50, h = (RH + WH + 10) * words.length, px = new Uint8Array(PW * h).fill(255);
  words.forEach(([name, f, o], wi) => {
    const r = V.render(f, o), sr = r.sampleRate, x = r.samples, y0 = wi * (RH + WH + 10), sx = 1000; let top = 0; const cols = [];
    for (let i = 0; i < Math.min(PW, x.length / sr * sx); i++) { const p = power(x, i / sx * sr | 0, 144, 1024); cols.push(p); p.forEach((v, k) => { p[k] = v * (1 + (k * sr / 1024 / 900) ** 2); top = Math.max(top, p[k]); }); }
    cols.forEach((p, i) => { for (let y = 0; y < RH; y++) { const v = 10 * Math.log10(p[Math.floor((1 - (y + 0.5) / RH) * 8000 * 1024 / sr)] / top + 1e-9); px[(y0 + y) * PW + i] = Math.max(0, Math.min(255, -v * 5.1)); } for (let k = 1; k < 8; k++) if (i % 8 === 0) px[(y0 + RH - (RH * k / 8 | 0)) * PW + i] = 128; for (let s = 0; s < sr / sx; s++) px[(y0 + RH + WH / 2 - Math.round((x[i * sr / sx + s | 0] || 0) * WH / 1.6)) * PW + i] = 0; });
    for (const s of V.timeline(f, o)) for (const [t, L] of [[s.t0, 14], [s.t1, 14], [s.release || s.t0, 26]]) for (let y = 0; y < L; y++) px[(y0 + y) * PW + Math.min(PW - 1, Math.round(t * sx))] = 0;
    const b = Buffer.alloc(44 + x.length * 2); b.write('RIFF'); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40); x.forEach((v, i) => b.writeInt16LE(Math.round(v * 32767), 44 + i * 2)); fs.writeFileSync(path.join(dir, name + '.wav'), b);
  });
  png(path.join(dir, words.map(w => w[0]).join('_') + '.png'), PW, h, px);
}
if (process.env.VOICE_OUT) {
  const d = process.env.VOICE_OUT, w = (s, o) => [s.replace(/ /g, ''), s.normalize('NFC').split(' '), o];
  picture(d, [w('i a u', {}), w('d a n u', { pitch: 105 }), w('s a ʃ a x a', { stress: 1 })]);
  picture(d, [w('t a tʰ a d a', { stress: 1 }), w('k i k u q a', {}), w('tʃ a r uː', V.speakerFor(1))]);
  picture(d, [w('a m a n a ŋ a', { stress: 1 }), w('a l a ʎ a r a ɾ a', { stress: 1 }), w('kʷ e j a w ã', {})]);
}
playback().then(() => { say(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0); });

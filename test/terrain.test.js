// node test/terrain.test.js [seed ...]
require('../src/core.js'); require('../src/terrain.js');
const assert = require('assert'), T = SUB.terrain;
const TR = new Set('big small long cold warm high white black red green wet dry deep fast old north south east west stony salt windy'.split(' '));
const KINDS = new Set('river mountain peak lake bay island cape forest marsh desert plain'.split(' '));
const seeds = process.argv.length > 2 ? process.argv.slice(2) : ['1', '2', 'atlas', '7', '42'];
for (const seed of seeds) {
  let t = performance.now(); const w = T.generate(seed), ms = performance.now() - t, N = w.w * w.h;
  assert(w.w === 480 && w.h === 300); structuredClone(w);
  for (const k of ['elev', 'water', 'temp', 'moist', 'biome', 'hab']) assert.equal(w[k].length, N, k);
  for (let i = 0; i < N; i++) { assert(Number.isFinite(w.elev[i]) && Math.abs(w.elev[i]) <= 1.05); assert((w.water[i] === 1) === (w.elev[i] < 0)); for (const k of ['temp', 'moist', 'hab']) assert(w[k][i] >= 0 && w[k][i] <= 1, k); }
  for (let x = 0; x < 480; x++) assert(w.water[x] === 1 && w.water[N - 1 - x] === 1); for (let y = 0; y < 300; y++) assert(w.water[y * 480] === 1 && w.water[y * 480 + 479] === 1);
  const at = (x, y) => Math.round(y) * 480 + Math.round(x);
  const near = (x, y, ok, r = 2) => { for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (ok(at(x + u, y + v))) return true; return false; };
  // features
  const F = w.features, riv = F.filter(f => f.kind === 'river');
  assert(F.length >= 70 && F.length <= 125, 'features ' + F.length); assert(riv.length >= 25 && riv.length <= 40);
  F.forEach((f, i) => { assert(f.id === i && KINDS.has(f.kind)); assert(Number.isInteger(f.x) && Number.isInteger(f.y)); assert(f.size >= 0 && f.size <= 1); for (const q of f.traits) assert(TR.has(q), q); assert(new Set(f.traits).size === f.traits.length); if (!['river', 'peak', 'cape'].includes(f.kind)) assert(f.cells.length); });
  let up = 0, steps = 0;
  for (const r of riv) {
    assert(r.path.length === r.width.length); const [ex, ey] = r.path[r.path.length - 1];
    if (r.parent === null) assert(near(ex, ey, i => w.water[i] === 1, 1), 'mouth at sea');
    else { const p = F[r.parent]; assert(p.kind === 'river' && p.id < r.id); assert(p.path.some(q => q[0] === ex && q[1] === ey), 'confluence joined exactly'); }
    for (let i = 6; i < r.path.length - 1; i++) { steps++; if (w.elev[at(...r.path[i])] > w.elev[at(...r.path[i - 6])] + 0.02) up++; }
  }
  assert(up / steps < 0.03, 'rivers run downhill ' + up / steps);
  let cross = 0; const o = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let a = 0; a < riv.length; a++) for (let b = a + 1; b < riv.length; b++) for (let i = 1; i < riv[a].path.length; i++) { const p = riv[a].path[i - 1], q = riv[a].path[i]; for (let j = 1; j < riv[b].path.length; j++) { const c = riv[b].path[j - 1], d = riv[b].path[j]; if (Math.abs(c[0] - p[0]) > 4 || Math.abs(c[1] - p[1]) > 4) continue; if (o(p, q, c) * o(p, q, d) < -1e-3 && o(c, d, p) * o(c, d, q) < -1e-3) cross++; } }
  assert.equal(cross, 0, 'river crossings ' + cross);
  // sites
  const S = w.sites; assert(S.length >= 350 && S.length <= 450, 'sites ' + S.length);
  const seen = new Set([0]), q = [0]; while (q.length) for (const [n] of S[q.pop()].nbr) if (!seen.has(n)) { seen.add(n); q.push(n); } assert.equal(seen.size, S.length, 'graph connected');
  for (const s of S) { assert(w.water[at(s.x, s.y)] === 0); assert(s.river === null || F[s.river].kind === 'river'); for (const [n, c] of s.nbr) { assert(c >= 1 && c <= 10 && n !== s.id); assert(S[n].nbr.some(m => m[0] === s.id && m[1] === c), 'symmetric'); } for (const f of s.features) assert(F[f]); for (const t of s.traits) assert(TR.has(t)); }
  const k = {}; for (const f of F) k[f.kind] = (k[f.kind] || 0) + 1;
  console.log(seed, Math.round(ms) + 'ms', 'sites', S.length, 'features', F.length, JSON.stringify(k), 'uphill', (up / steps).toFixed(4));
}
const h = w => SUB.hash(Array.from(w.elev).join() + JSON.stringify(w.sites) + JSON.stringify(w.features.map(f => [f.path, f.traits, f.size]))); assert.equal(h(T.generate('same')), h(T.generate('same')), 'deterministic');
{ const w = T.generate('same'); for (const theme of ['light', 'dark']) { const t = performance.now(), p = T.paint(w, { theme, scale: 3 }); assert(p.width === 1440 && p.height === 900 && p.data.length === 1440 * 900 * 4 && p.data[3] === 255); console.log('paint', theme, Math.round(performance.now() - t) + 'ms'); } }
console.log('terrain ok');

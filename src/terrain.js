// Terrain: a continent grown from blocks, rifts and ranges, carved by rivers, then read back as named places.
// Coordinates: grid samples sit on integer (x, y); index = y * w + x. North is y = 0 (cold), south is warm.
// In paint(), grid point (x, y) lies at canvas position (x * scale, y * scale).
(function (G) {
  const SUB = (G.SUB = G.SUB || {});
  const W = 480, H = 300, N = W * H;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];
  const DL = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];

  // ---------------------------------------------------------------- noise
  function makeNoise(rng) {
    const p = new Uint8Array(512), gx = new Float32Array(256), gy = new Float32Array(256);
    const perm = rng.shuffle(Array.from({ length: 256 }, (_, i) => i));
    for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
    for (let i = 0; i < 256; i++) { const a = (i / 256) * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
    function n2(x, y) { // gradient noise, about -1..1
      const fx = Math.floor(x), fy = Math.floor(y), X = fx & 255, Y = fy & 255; x -= fx; y -= fy;
      const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10);
      const a = p[X] + Y, b = p[X + 1] + Y;
      const g0 = p[a], g1 = p[b], g2 = p[a + 1], g3 = p[b + 1];
      const l = gx[g0] * x + gy[g0] * y, m = gx[g1] * (x - 1) + gy[g1] * y;
      const q = gx[g2] * x + gy[g2] * (y - 1), r = gx[g3] * (x - 1) + gy[g3] * (y - 1);
      const t = l + u * (m - l), s = q + u * (r - q);
      return 1.5 * (t + v * (s - t));
    }
    n2.fbm = (x, y, oct, gain = 0.5) => {
      let s = 0, a = 1, t = 0;
      for (let i = 0; i < oct; i++) { s += a * n2(x, y); t += a; a *= gain; x = x * 2.03 + 17.3; y = y * 2.03 + 9.1; }
      return s / t;
    };
    return n2;
  }

  // ---------------------------------------------------------------- grid helpers
  function heap(cap) { // binary min-heap of cell indices keyed by float
    const k = new Float64Array(cap), v = new Int32Array(cap); let n = 0;
    return {
      get size() { return n; },
      clear() { n = 0; },
      top() { return k[0]; },
      push(key, val) {
        let i = n++;
        while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
        k[i] = key; v[i] = val;
      },
      pop() {
        const out = v[0], key = k[--n], val = v[n]; let i = 0;
        for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= key) break; k[i] = k[c]; v[i] = v[c]; i = c; }
        k[i] = key; v[i] = val; return out;
      }
    };
  }
  // exact euclidean distance to nearest cell where src[i] is truthy
  function edt(src, w, h) {
    const INF = 1e9, n = Math.max(w, h), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    const d = new Float32Array(w * h);
    for (let i = 0; i < d.length; i++) d[i] = src[i] ? 0 : INF;
    const pass = (off, stride, len) => {
      for (let i = 0; i < len; i++) f[i] = d[off + i * stride];
      let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (let q = 1; q < len; q++) {
        let s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
        while (s <= z[k] && k > 0) { k--; s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); }
        if (s <= z[k]) { v[0] = q; k = 0; z[0] = -INF; z[1] = INF; } else { k++; v[k] = q; z[k] = s; z[k + 1] = INF; }
      }
      k = 0;
      for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; const t = q - v[k]; d[off + q * stride] = t * t + f[v[k]]; }
    };
    for (let x = 0; x < w; x++) pass(x, w, h);
    for (let y = 0; y < h; y++) pass(y * w, 1, w);
    for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(d[i]);
    return d;
  }
  const field = f => { const a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = f(i); return a; };
  function blur(a, w, h, r, times = 2) { // repeated box blur, edge clamped
    let s = new Float32Array(a), t = new Float32Array(a.length); const k = 1 / (2 * r + 1);
    for (let n = 0; n < times; n++) {
      for (let y = 0; y < h; y++) {
        const o = y * w; let c = 0; for (let x = -r; x <= r; x++) c += s[o + clamp(x, 0, w - 1)];
        for (let x = 0; x < w; x++) { t[o + x] = c * k; c += s[o + Math.min(w - 1, x + r + 1)] - s[o + Math.max(0, x - r)]; }
      }
      for (let x = 0; x < w; x++) {
        let c = 0; for (let y = -r; y <= r; y++) c += t[clamp(y, 0, h - 1) * w + x];
        for (let y = 0; y < h; y++) { s[y * w + x] = c * k; c += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; }
      }
    }
    return s;
  }
  function components(test, w, h) { // 4-connected; returns {label:Int32Array(-1 = none), comps:[[cells]]}, largest first
    const n = w * h, label = new Int32Array(n).fill(-1), comps = [], buf = new Int32Array(n), ok = new Uint8Array(n); let e = 0;
    for (let i = 0; i < n; i++) ok[i] = test(i) ? 1 : 0;
    for (let i = 0; i < n; i++) {
      if (!ok[i]) continue;
      const id = comps.length, s = e; buf[e++] = i; ok[i] = 0;
      for (let k = s; k < e; k++) {
        const c = buf[k], x = c % w; label[c] = id;
        if (x > 0 && ok[c - 1]) { ok[c - 1] = 0; buf[e++] = c - 1; }
        if (x < w - 1 && ok[c + 1]) { ok[c + 1] = 0; buf[e++] = c + 1; }
        if (c >= w && ok[c - w]) { ok[c - w] = 0; buf[e++] = c - w; }
        if (c < n - w && ok[c + w]) { ok[c + w] = 0; buf[e++] = c + w; }
      }
      comps.push(buf.subarray(s, e));
    }
    const ord = comps.map((_, i) => i).sort((a, b) => comps[b].length - comps[a].length || a - b), inv = [];
    ord.forEach((o, i) => (inv[o] = i));
    for (let i = 0; i < label.length; i++) if (label[i] >= 0) label[i] = inv[label[i]];
    return { label, comps: ord.map(o => comps[o]) };
  }
  function bilerp(a, w, h, x, y) {
    x = clamp(x, 0, w - 1.001); y = clamp(y, 0, h - 1.001);
    const X = x | 0, Y = y | 0, u = x - X, v = y - Y, i = Y * w + X;
    return (a[i] * (1 - u) + a[i + 1] * u) * (1 - v) + (a[i + w] * (1 - u) + a[i + w + 1] * u) * v;
  }

  // ---------------------------------------------------------------- plan: blocks, peninsulas, rifts, arcs, ranges
  function curve(a, b, bend, n = 12) { // gently bowed line a -> b; bend = sideways bow as a fraction of its length
    const mx = (a[0] + b[0]) / 2 - (b[1] - a[1]) * bend, my = (a[1] + b[1]) / 2 + (b[0] - a[0]) * bend, out = [];
    for (let i = 0; i <= n; i++) { const t = i / n, s = 1 - t; out.push([s * s * a[0] + 2 * s * t * mx + t * t * b[0], s * s * a[1] + 2 * s * t * my + t * t * b[1]]); }
    return out;
  }
  function plan(rng) {
    const land = [], cut = [], range = [], cones = [];
    const ang = rng.range(-0.5, 0.5), ca = Math.cos(ang), sa = Math.sin(ang);
    const P = (u, v) => [u * ca - v * sa * 0.9, u * sa + v * ca]; // body frame: u along, v across
    const L = rng.range(105, 135), bow = rng.range(-0.22, 0.22);
    const spine = curve(P(-L, 0), P(L, 0), bow);
    const at = t => { const f = clamp(t, 0, 1) * (spine.length - 1), i = Math.min(spine.length - 2, f | 0), k = f - i; return [lerp(spine[i][0], spine[i + 1][0], k), lerp(spine[i][1], spine[i + 1][1], k)]; };
    const nrm = t => { const a = at(t - 0.04), b = at(t + 0.04), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
    const off = (t, v) => { const p = at(t), n = nrm(t); return [p[0] + n[0] * v, p[1] + n[1] * v]; };
    // the body: overlapping blocks of unequal bulk, pushed off the spine
    const nb = 3 + rng.int(2), blocks = [];
    for (let i = 0; i < nb; i++) {
      const t = (i + rng.range(0.25, 0.75)) / nb, r = rng.range(50, 74) * (nb === 4 ? 0.9 : 1), v = rng.range(-30, 30), c = off(t, v), a = rng.range(0, Math.PI), e = r * rng.range(0.15, 0.6);
      blocks.push({ t, v, r, c });
      land.push({ p: [[c[0] - Math.cos(a) * e, c[1] - Math.sin(a) * e], [c[0] + Math.cos(a) * e, c[1] + Math.sin(a) * e]], w0: r, w1: r * rng.range(0.7, 1) });
    }
    land.push({ p: spine, w0: rng.range(22, 34), w1: rng.range(22, 34) });
    // the great range hugs one flank of the body
    const side = rng.chance(0.5) ? 1 : -1, r0 = rng.range(-0.02, 0.18), r1 = rng.range(0.72, 1.02), cord = [];
    const va = side * rng.range(12, 34), vb = side * rng.range(-6, 34), wob = rng.range(0, 6.28);
    for (let i = 0; i <= 16; i++) { const k = i / 16; cord.push(off(lerp(r0, r1, k), lerp(va, vb, k) + 13 * Math.sin(wob + k * 5.5) + 5 * Math.sin(wob * 2.3 + k * 13))); }
    range.push({ p: cord, w: rng.range(10, 14), a: 1 });
    // lesser chains run beside it for part of the way, with high valleys between, and break off as spurs
    for (let i = 0, n = 2 + rng.int(2); i < n; i++) {
      const k0 = rng.range(0.02, 0.62), k1 = k0 + rng.range(0.24, 0.38), sd = (i % 2 ? side : -side), g = rng.range(15, 21), fl = rng.range(4, 26), p = [];
      for (let j = 0; j <= 8; j++) { const k = lerp(k0, Math.min(1, k1), j / 8), q = off(lerp(r0, r1, k), lerp(va, vb, k) + 13 * Math.sin(wob + k * 5.5) + sd * (g + fl * (j / 8) * (j / 8))); p.push(q); }
      range.push({ p: rng.chance(0.5) ? p : p.reverse(), w: rng.range(5.5, 8), a: rng.range(0.42, 0.68), side: 1 });
    }
    // cross ranges on the other flank, dividing the lowlands into basins
    const nx = 1 + rng.int(2) + (rng.chance(0.4) ? 1 : 0), slots = rng.shuffle([0.16, 0.38, 0.6, 0.84]);
    for (let i = 0; i < nx; i++) {
      const t = slots[i] + rng.range(-0.05, 0.05), k = (t - r0) / (r1 - r0), v0 = lerp(va, vb, clamp(k, 0, 1)) - side * rng.range(16, 34);
      range.push({ p: curve(off(t, v0), off(t + rng.range(-0.22, 0.22), v0 - side * rng.range(42, 74)), rng.range(-0.3, 0.3)), w: rng.range(7, 11), a: rng.range(0.4, 0.78) });
    }
    // sags: one or two great lowlands that gather the inland waters and lead them to the sea
    const sags = [];
    for (let i = 0, n = 1 + rng.int(2); i < n; i++) {
      const t = (n === 1 ? 0.5 : 0.25 + 0.5 * i) + rng.range(-0.12, 0.12), dir = rng.chance(0.5) ? 1 : -1, k = clamp((t - r0) / (r1 - r0), 0, 1), v0 = lerp(va, vb, k) - side * rng.range(26, 34);
      const a = off(t, v0), b = off(t + dir * rng.range(0.25, 0.4), v0 - side * rng.range(8, 26)), e = off(t + dir * rng.range(0.3, 0.6), v0 - side * 115), p = curve(a, b, rng.range(-0.3, 0.3), 6).concat(curve(b, e, rng.range(-0.3, 0.3), 6).slice(1));
      sags.push({ p, w: rng.range(11, 17) });
    }
    // peninsulas, each with its own backbone more often than not
    const np = 2 + rng.int(3), used = [];
    for (let i = 0, tries = 0; i < np && tries < 40; tries++) {
      const th = rng.range(0, Math.PI * 2);
      if (used.some(u => Math.cos(u - th) > 0.45)) continue;
      used.push(th); i++;
      const u = Math.cos(th), v = Math.sin(th), a = P(u * L * 0.72, v * 36), len = rng.range(48, 84) * (Math.abs(v) > 0.8 ? 0.8 : 1);
      const d = Math.atan2(P(0, v)[1] + P(u, 0)[1], P(u, 0)[0] + P(0, v)[0]) + rng.range(-0.75, 0.75);
      const b = [a[0] + Math.cos(d) * len * 1.35, a[1] + Math.sin(d) * len], c = curve(a, b, rng.range(-0.35, 0.35));
      const w = rng.range(17, 27);
      land.push({ p: c, w0: w * 1.35, w1: w * rng.range(0.4, 0.95) });
      if (rng.chance(0.72)) range.push({ p: c.slice(3, 12), w: rng.range(5, 8), a: rng.range(0.3, 0.62) });
      if (rng.chance(0.55)) { // a trail of islands off the tip
        const k = 2 + rng.int(3); let x = b[0], y = b[1], dd = Math.atan2(b[1] - c[9][1], b[0] - c[9][0]);
        for (let j = 0; j < k; j++) { const r = rng.range(4, 10) * (1 - j * 0.12); const g = r + rng.range(12, 19); dd += rng.range(-0.4, 0.4); x += Math.cos(dd) * g; y += Math.sin(dd) * g; land.push({ p: [[x, y], [x + rng.range(-7, 7), y + rng.range(-7, 7)]], w0: r, w1: r * 0.7, isle: 1 }); }
      }
    }
    // gulfs and rifts bite inward between the peninsulas
    const ng = 2 + rng.int(3);
    for (let i = 0; i < ng; i++) {
      let th = 0, best = -9;
      for (let k = 0; k < 6; k++) { const q = rng.range(0, 6.283), s = -Math.max(-1, ...used.map(u => Math.cos(u - q))); if (s > best) { best = s; th = q; } }
      used.push(th);
      const a = P(Math.cos(th) * L * 1.35, Math.sin(th) * 105), b = P(Math.cos(th + rng.range(-0.5, 0.5)) * L * rng.range(0.4, 0.75), Math.sin(th) * rng.range(24, 48));
      cut.push({ p: curve(a, b, rng.range(-0.25, 0.25)), w0: rng.range(17, 30), w1: rng.range(5, 12) });
    }
    // one or two big islands, and an arc
    const ni = 1 + rng.int(2);
    for (let i = 0; i < ni; i++) {
      const th = rng.range(0, 6.283), c = P(Math.cos(th) * (L + 62), Math.sin(th) * 112), a = rng.range(0, 3.14), r = rng.range(12, 18), e = rng.range(10, 24);
      const p = curve([c[0] - Math.cos(a) * e, c[1] - Math.sin(a) * e], [c[0] + Math.cos(a) * e, c[1] + Math.sin(a) * e], rng.range(-0.4, 0.4), 6);
      land.push({ p, w0: r, w1: r * rng.range(0.5, 1), isle: 1 });
      range.push({ p, w: rng.range(4.5, 7), a: rng.range(0.3, 0.6) });
    }
    if (rng.chance(0.7)) {
      const th = rng.range(0, 6.283), n = 4 + rng.int(4), sp = rng.range(0.1, 0.15) * (rng.chance(0.5) ? 1 : -1);
      for (let i = 0; i < n; i++) { const q = th + i * sp, g = 1 + i * 0.02, c = P(Math.cos(q) * (L + 70) * g, Math.sin(q) * 122 * g), r = rng.range(4, 9); land.push({ p: [c, [c[0] + rng.range(-6, 6), c[1] + rng.range(-6, 6)]], w0: r, w1: r, isle: 1 }); if (rng.chance(0.6)) cones.push({ c, r: r * 0.7, a: rng.range(0.4, 0.8) }); }
    }
    for (let i = 0, n = 1 + rng.int(3); i < n; i++) cones.push({ c: off(rng.range(0.1, 0.9), -side * rng.range(5, 50)), r: rng.range(4, 6), a: rng.range(0.7, 1.1) });
    // fit everything to the frame
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const s of land) s.p.forEach((q, i) => { const r = lerp(s.w0, s.w1, i / (s.p.length - 1)) * 0.92; x0 = Math.min(x0, q[0] - r); x1 = Math.max(x1, q[0] + r); y0 = Math.min(y0, q[1] - r); y1 = Math.max(y1, q[1] + r); });
    const sx = (W - 56) / (x1 - x0), sy = (H - 46) / (y1 - y0), kx = Math.min(sx, sy * 1.3), ky = Math.min(sy, sx * 1.3), kr = Math.sqrt(kx * ky);
    const map = q => [W / 2 + (q[0] - (x0 + x1) / 2) * kx, H / 2 + (q[1] - (y0 + y1) / 2) * ky];
    for (const s of land.concat(cut)) { s.p = s.p.map(map); s.w0 *= kr; s.w1 *= kr; }
    for (const s of range) { s.p = s.p.map(map); s.w *= Math.sqrt(kr); }
    for (const s of cones) { s.c = map(s.c); }
    for (const s of sags) { s.p = s.p.map(map); }
    return { land, cut, range, cones, sags };
  }
  function polyDist(p, x, y, max = 1e9) { // [distance, t along 0..1]; anything beyond max just reads as far
    let bb = p.bb; if (!bb) { bb = p.bb = [1e9, 1e9, -1e9, -1e9]; for (const q of p) { bb[0] = Math.min(bb[0], q[0]); bb[1] = Math.min(bb[1], q[1]); bb[2] = Math.max(bb[2], q[0]); bb[3] = Math.max(bb[3], q[1]); } }
    if (x < bb[0] - max || y < bb[1] - max || x > bb[2] + max || y > bb[3] + max) { PD[0] = 1e6; PD[1] = 0; return PD; }
    let bd = 1e18, bt = 0; const n = p.length - 1;
    for (let i = 0; i < n; i++) {
      const ax = p[i][0], ay = p[i][1], ex = p[i + 1][0] - ax, ey = p[i + 1][1] - ay;
      const t = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1), 0, 1), dx = x - ax - ex * t, dy = y - ay - ey * t, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; bt = (i + t) / n; }
    }
    PD[0] = Math.sqrt(bd); PD[1] = bt; return PD;
  }
  const PD = [0, 0];

  // ---------------------------------------------------------------- hydrology
  function hydro(w, h) {
    const n = w * h, hp = heap(n + 16), fill = new Float32Array(n), rcv = new Int32Array(n), order = new Int32Array(n), acc = new Float32Array(n), dist = new Float32Array(n), pit = new Int32Array(n);
    const st = { fill, rcv, order, acc, dist, count: 0 };
    const seen = new Uint8Array(n), D = DX.map((dx, k) => DY[k] * w + dx);
    // sea cells (sea[i] = 1) are outlets; the border row must be sea.
    // wob > 0 (erosion only) blurs the choice of steepest neighbour, so valleys forget the eight grid directions.
    let rs = 1;
    st.route = function (elev, sea, rain, wob = 0) {
      hp.clear(); let m = 0;
      for (let i = 0; i < n; i++) { seen[i] = sea[i]; if (sea[i]) { fill[i] = Math.min(0, elev[i]); rcv[i] = -1; } }
      for (let i = w; i < n - w; i++) if (sea[i] && (!sea[i - 1] || !sea[i + 1] || !sea[i - w] || !sea[i + w])) hp.push(0, i);
      let ph = 0, pt = 0; // cells inside a pit need no heap: they flood in the order they are met
      while (ph < pt || hp.size) {
        const c = ph < pt && (!hp.size || fill[pit[ph]] <= hp.top()) ? pit[ph++] : hp.pop(); if (!sea[c]) order[m++] = c;
        const f = fill[c] > 0 ? fill[c] : 0;
        for (let k = 0; k < 8; k++) {
          const j = c + D[k]; if (seen[j]) continue; seen[j] = 1;
          const e = elev[j]; if (e > f + 1e-5) { fill[j] = e; hp.push(e, j); } else { fill[j] = f + 1e-5; pit[pt++] = j; }
        }
      }
      for (let q = 0; q < m; q++) {
        const c = order[q]; let best = 0, b = -1, bd = 1; const f = fill[c];
        for (let k = 0; k < 8; k++) { const j = c + D[k]; let s = (f - (sea[j] ? 0 : fill[j])) / DL[k]; if (s > 0 && wob) { rs = (Math.imul(rs, 1664525) + 1013904223) | 0; s *= 1 + wob * ((rs >>> 16) / 32768 - 1); } if (s > best) { best = s; b = j; bd = DL[k]; } }
        rcv[c] = b; dist[c] = bd; acc[c] = rain ? rain[c] : 1;
      }
      for (let q = m - 1; q >= 0; q--) { const c = order[q], r = rcv[c]; if (r >= 0 && !sea[r]) acc[r] += acc[c]; }
      st.count = m; return st;
    };
    return st;
  }
  function erode(hy, elev, sea, up, hard, w, h, opt) {
    const tmp = new Float32Array(elev.length);
    for (let it = 0; it < opt.steps; it++) {
      hy.route(elev, sea, null, 0.75);
      const { order, rcv, acc, dist, count } = hy;
      for (let q = 0; q < count; q++) {
        const c = order[q], r = rcv[c], F = opt.k * hard[c] * Math.sqrt(acc[c]) * opt.cell / dist[c];
        elev[c] = (elev[c] + up[c] * opt.dt + F * (r < 0 || sea[r] ? 0 : elev[r])) / (1 + F);
      }
      if (opt.diff) { // hillslope creep
        tmp.set(elev);
        for (let q = 0; q < count; q++) { const c = order[q], z = tmp[c]; let s = 0; for (const j of [c - 1, c + 1, c - w, c + w]) s += (sea[j] ? 0 : tmp[j]) - z; elev[c] = z + opt.diff * s; }
      }
    }
  }

  // ---------------------------------------------------------------- generate
  const BIOMES = ['ocean', 'lake', 'ice', 'alpine', 'tundra', 'taiga', 'temperate forest', 'rainforest', 'grassland', 'steppe', 'savanna', 'desert', 'marsh', 'scrub'];
  const B = {}; BIOMES.forEach((b, i) => (B[b] = i));

  function generate(seed) {
    const root = SUB.rng('terrain/' + seed), T = generate.timings = {}; let t0 = now();
    const mark = l => { const t = now(); T[l] = Math.round(t - t0); t0 = t; };
    const n1 = makeNoise(root.fork('n1')), n2 = makeNoise(root.fork('n2')), pl = plan(root.fork('plan'));

    // --- shape and uplift fields on coarse grids, later sampled through a domain warp
    const w2 = W / 2, h2 = H / 2, w4 = W / 4 + 1, h4 = H / 4 + 1, S0 = new Float32Array(w4 * h4), U0 = new Float32Array(w2 * h2), G0 = new Float32Array(w4 * h4);
    for (let y = 0; y < h4; y++) for (let x = 0; x < w4; x++) {
      const X = x * 4, Y = y * 4; let s = -60;
      for (const e of pl.land) { const q = polyDist(e.p, X, Y, Math.max(e.w0, e.w1) + 60), v = lerp(e.w0, e.w1, q[1]) - q[0]; if (v > s - 14) { const m = e.isle ? 3 : 14, k = Math.max(m - Math.abs(v - s), 0) / m; s = Math.max(s, v) + k * k * m * 0.25; } }
      for (const e of pl.cut) { const q = polyDist(e.p, X, Y, Math.max(e.w0, e.w1) + 40), v = q[0] - lerp(e.w0, e.w1, q[1]); if (v < s + 8) { const k = Math.max(8 - Math.abs(v - s), 0) / 8; s = Math.min(s, v) - k * k * 2; } }
      S0[y * w4 + x] = s;
      let g = 0; for (const e of pl.sags) { const q = polyDist(e.p, X, Y, e.w * 3), d = q[0] / e.w; if (d < 3) g = Math.max(g, Math.exp(-d * d * 0.7) * (0.35 + 0.65 * q[1])); }
      G0[y * w4 + x] = g;
    }
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
      const X = x * 2, Y = y * 2; let u = 0;
      pl.range.forEach((e, ri) => {
        const q = polyDist(e.p, X, Y, e.w * 5); if (q[0] > e.w * 5) return; const d = q[0] / (e.w * (1 + 0.45 * n2(q[1] * e.p.length * 0.35 + ri * 11.3, ri * 3.1))); if (d > 3.4) return;
        const along = 0.8 + 0.42 * n1(q[1] * e.p.length * 0.42 + ri * 31.7, ri * 7.3), ends = sstep(0, 0.1, q[1]) * sstep(0, 0.12, 1 - q[1]) * 0.7 + 0.3;
        u = Math.max(u, e.a * along * ends * (Math.exp(-d * d * 0.9) + 0.13 * Math.exp(-d * d * 0.22)));
      });
      for (const e of pl.cones) { const d = Math.hypot(X - e.c[0], Y - e.c[1]) / e.r; if (d < 3) u += e.a * Math.exp(-d * d); }
      U0[y * w2 + x] = u;
    }
    const wx2 = new Float32Array(w2 * h2), wy2 = new Float32Array(w2 * h2);
    for (let v = 0; v < h2; v++) for (let u = 0; u < w2; u++) { const x = u * 2, y = v * 2; wx2[v * w2 + u] = 17 * n1(x / 74, y / 74) + 8 * n1(x / 31 + 40, y / 31); wy2[v * w2 + u] = 17 * n1(x / 74 + 90, y / 74 + 50) + 8 * n1(x / 31, y / 31 + 70); }
    const shape = new Float32Array(N), upF = new Float32Array(N), warpX = new Float32Array(N), warpY = new Float32Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const rough = 0.62 + 1.05 * sstep(-0.35, 0.5, n2(x / 95 + 3, y / 95)); // fjord coasts here, smooth strands there
      const wx = bilerp(wx2, w2, h2, x / 2, y / 2), wy = bilerp(wy2, w2, h2, x / 2, y / 2);
      warpX[i] = wx; warpY[i] = wy;
      let s = bilerp(S0, w4, h4, (x + wx) / 4, (y + wy) / 4);
      if (s > -30 && s < 30) s += rough * (9 * n2(x / 26, y / 26) + 5 * n2(x / 12 + 5, y / 12) + 2.6 * n2(x / 5.6, y / 5.6 + 9));
      if (s > -34 && s < 2) s += 46 * rough * Math.max(0, n2(x / 15 + 55, y / 15) - 0.42); // skerries
      const em = Math.min(x, W - 1 - x, y, H - 1 - y), m = em > 30 ? 9 : em - 17 - 6 * n1(x / 40, y / 40 + 200);
      shape[i] = m < 0 ? s + m * 2.2 : s; // land thins out before it meets the frame
    }
    // sea level for a wanted share of land
    const samp = new Float32Array(Math.floor(N / 7)); for (let i = 0; i < samp.length; i++) samp[i] = -shape[i * 7]; samp.sort();
    const lvl = clamp(-samp[Math.floor(samp.length * root.fork('area').range(0.42, 0.47))], -17, 12);
    let sea = new Uint8Array(N);
    for (let i = 0; i < N; i++) sea[i] = shape[i] > lvl && i % W > 4 && i % W < W - 5 && i > 5 * W && i < N - 5 * W ? 0 : 1;
    tidy(sea);
    mark('shape');

    // --- uplift + stream power, coarse then fine
    const sagF = new Float32Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (sea[i]) continue;
      const u = bilerp(U0, w2, h2, (x + warpX[i] * 0.55 + 3 * n2(x / 14, y / 14 + 33)) / 2, (y + warpY[i] * 0.55 + 3 * n2(x / 14 + 71, y / 14)) / 2);
      const sag = bilerp(G0, w4, h4, (x + warpX[i] * 0.8) / 4, (y + warpY[i] * 0.8) / 4), hills = Math.max(0, n1(x / 46 + 11, y / 46 + 23) + 0.2) * 0.17;
      sagF[i] = sag; upF[i] = (1 - 0.86 * sag) * (hills + 0.018 + 0.02 * (n2(x / 7, y / 7 + 60) + 1)) + u * (1 - 0.6 * sag) * (0.75 + 0.5 * (n2(x / 9, y / 9) * 0.5 + 0.5));
    }
    const hard = new Float32Array(N); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) hard[y * W + x] = Math.exp(0.75 * n1.fbm(x / 19 + 7, y / 19, 3));
    const nh = w2 * h2, el2 = new Float32Array(nh), sea2 = new Uint8Array(nh), up2 = new Float32Array(nh), hard2 = new Float32Array(nh);
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
      const i = y * w2 + x, j = 2 * y * W + 2 * x; sea2[i] = sea[j]; if (x === 0 || y === 0 || x === w2 - 1 || y === h2 - 1) sea2[i] = 1;
      up2[i] = upF[j]; hard2[i] = hard[j];
      el2[i] = sea2[i] ? -0.05 : Math.max(0.005, (1 - sagF[j]) * (0.22 + 0.3 * n2.fbm(x / 21, y / 21, 4)));
    }
    erode(hydro(w2, h2), el2, sea2, up2, hard2, w2, h2, { steps: 24, dt: 0.56, k: 0.17, cell: 2 / 2, diff: 0.025 });
    mark('erode1');
    const elev = new Float32Array(N), hy = hydro(W, H), wn = root.fork('grain'); // grain keeps lowland rivers from following the grid
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; elev[i] = sea[i] ? -0.01 : Math.max(0.004, bilerp(el2, w2, h2, x / 2, y / 2)) * (1 + 0.1 * n2(x / 3.1, y / 3.1)) + 0.05 * n1(x / 6.3, y / 6.3 + 800) + 0.02 * wn.next(); if (!sea[i] && elev[i] < 0.004) elev[i] = 0.004; }
    erode(hy, elev, sea, upF, hard, W, H, { steps: 6, dt: 0.56, k: 0.17, cell: 1, diff: 0.02 });
    mark('erode2');
    let hs = []; for (let i = 0; i < N; i += 3) if (!sea[i]) hs.push(elev[i]); hs = Float32Array.from(hs).sort();
    const top = hs[Math.floor(hs.length * 0.9985)] || 1;
    // drown the coast a little, more on one side, so valleys open into estuaries
    const rt = root.fork('tilt'), ta = rt.range(0, 6.283), tx = Math.cos(ta), ty = Math.sin(ta);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (sea[i]) continue;
      let e = elev[i] / top; e = e < 0.9 ? e : 0.9 + 0.1 * (1 - Math.exp(-(e - 0.9) * 10));
      e -= 0.012 * sstep(-0.5, 0.9, (tx * (x - W / 2)) / W * 2 + (ty * (y - H / 2)) / H * 2 + 0.6 * n1(x / 60, y / 60 + 300));
      elev[i] = e; if (e <= 0.0015) sea[i] = 1;
    }
    { const b = blur(sea, W, H, 1, 1); for (let i = 0; i < N; i++) sea[i] = b[i] > 0.5 ? 1 : 0; } // close one-cell slits
    tidy(sea);
    for (let i = 0; i < N; i++) if (!sea[i] && elev[i] < 0.002) elev[i] = 0.002;

    // --- climate: temperature by latitude and height; moisture carried on the prevailing wind
    const landD = edt(sea, W, H), seaD = edt(field(i => 1 - sea[i]), W, H);
    const temp = new Float32Array(N), moist = new Float32Array(N), rw = root.fork('wind');
    const windE = rw.chance(0.6) ? 1 : -1, windS = rw.range(-0.45, 0.45); // direction the wind blows towards
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; temp[i] = clamp(0.14 + 0.74 * (y / H) + 0.07 * n1(x / 90, y / 90 + 400) - 0.62 * Math.max(0, elev[i]), 0, 1); }
    {
      const smooth = blur(field(i => Math.max(0, elev[i])), W, H, 3), rain = new Float32Array(N); let hum = new Float32Array(H).fill(1), nx = new Float32Array(H);
      for (let k = 0; k < W; k++) {
        const x = windE > 0 ? k : W - 1 - k;
        for (let y = 0; y < H; y++) {
          const fy = clamp(y - windS, 0, H - 1.001), Y = fy | 0, f = fy - Y; let m = hum[Y] * (1 - f) + hum[Y + 1] * f;
          m = m * 0.86 + 0.07 * (hum[Math.max(0, y - 3)] + hum[Math.min(H - 1, y + 3)]);
          const i = y * W + x;
          if (sea[i]) { m += (1 - m) * 0.075; rain[i] = m * 0.6; }
          else { const px = clamp(x - windE * 2, 0, W - 1), lift = Math.max(0, smooth[i] - smooth[y * W + px]), r = m * (0.0062 + 0.36 * lift); m = Math.max(0.04, m - r + 0.0012); rain[i] = m * 0.6 + r * 9; }
          nx[y] = m;
        }
        [hum, nx] = [nx, hum];
      }
      const rb = blur(rain, W, H, 4, 2); let vals = []; for (let i = 0; i < N; i += 5) if (!sea[i]) vals.push(rb[i]); vals = Float32Array.from(vals).sort();
      const lo = vals[Math.floor(vals.length * 0.03)], hi = vals[Math.floor(vals.length * 0.97)];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; moist[i] = clamp(0.06 + 0.86 * (rb[i] - lo) / (hi - lo) + 0.1 * n1(x / 34, y / 34 + 500), 0, 1); }
    }
    mark('climate');

    // --- lakes: scoop basins on the river lines, then let water find its level
    const runoff = field(i => 0.12 + 1.25 * moist[i] * moist[i] + 0.1 * moist[i]), rl = root.fork('lakes');
    hy.route(elev, sea, runoff);
    {
      const cand = []; for (let q = 0; q < hy.count; q++) { const c = hy.order[q]; if (hy.acc[c] > 110 && hy.acc[c] < 2600 && landD[c] > 13 && elev[c] < 0.4) cand.push(c); }
      const want = 3 + rl.int(4), got = [];
      for (let t = 0; t < 400 && got.length < want && cand.length; t++) {
        const c = cand[rl.int(cand.length)], x = c % W, y = (c / W) | 0;
        if (got.some(g => Math.hypot(g[0] - x, g[1] - y) < 55)) continue;
        const r = rl.range(4.5, got.length < 2 ? 15 : 9) * (got.length < 1 ? 1.25 : 1), a = rl.range(0, 3.14), e = rl.range(1.2, 2.3);
        if (landD[c] < r * 1.6 + 5) continue;
        got.push([x, y]);
        const R = Math.ceil(r * 2.4), ca = Math.cos(a), sa = Math.sin(a), base = elev[c];
        for (let yy = Math.max(2, y - R); yy <= Math.min(H - 3, y + R); yy++) for (let xx = Math.max(2, x - R); xx <= Math.min(W - 3, x + R); xx++) {
          const j = yy * W + xx; if (sea[j]) continue;
          const u = ((xx - x) * ca + (yy - y) * sa) / (r * Math.sqrt(e)), v = (-(xx - x) * sa + (yy - y) * ca) / (r / Math.sqrt(e));
          const d = Math.hypot(u, v) + 0.55 * n2(xx / 8, yy / 8) + 0.3 * n2(xx / 3.5, yy / 3.5);
          const b = 1 - sstep(0.55, 1.25, d); if (b > 0) elev[j] = Math.max(0.003, lerp(elev[j], Math.min(elev[j], base - 0.02 - 0.03 * (1 - d)), b));
        }
      }
    }
    hy.route(elev, sea, runoff);
    const water = Uint8Array.from(sea), wet = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (!sea[i] && hy.fill[i] - elev[i] > 0.0035) wet[i] = 1;
    const lk = components(i => wet[i] === 1, W, H), lakes = lk.comps.filter(c => c.length >= 22).slice(0, 8);
    for (const c of lakes) for (const i of c) water[i] = 2;
    for (let i = 0; i < N; i++) if (!sea[i]) elev[i] = hy.fill[i]; // lake surface, and no stray pits
    const { rcv, acc, order, count } = hy;
    if (lakes.length) { // gather inflows onto one channel down the middle of each lake, then re-add the discharge
      const land = field(i => (water[i] === 2 ? 0 : 1)), mid = edt(land, W, H), D = new Float32Array(N).fill(1e9), rank = new Int32Array(N), hp = heap(N);
      for (let q = 0; q < count; q++) rank[order[q]] = q;
      for (const l of lakes) {
        let o = l[0]; for (const c of l) if (rank[c] < rank[o]) o = c; // the outlet
        D[o] = 0; hp.clear(); hp.push(0, o);
        while (hp.size) { const d = hp.top(), i = hp.pop(); if (d > D[i] + 1e-6) continue; for (let k = 0; k < 8; k++) { const j = i + DY[k] * W + DX[k]; if (water[j] !== 2) continue; const v = Math.fround(d + DL[k] * (0.15 + 3 / (mid[j] * mid[j] + mid[i] * mid[i]))); if (v < D[j]) { D[j] = v; rcv[j] = i; hp.push(v, j); } } }
      }
      const deg = new Uint8Array(N); let a = count, b = count;
      for (let q = 0; q < count; q++) { const c = order[q], r = rcv[c]; acc[c] = runoff[c]; if (r >= 0 && !sea[r]) deg[r]++; }
      const cs = order.slice(0, count); for (const c of cs) if (!deg[c]) order[--b] = c;
      while (a > b) { const c = order[--a], r = rcv[c]; if (r >= 0 && !sea[r]) { acc[r] += acc[c]; if (!--deg[r]) order[--b] = r; } }
    }
    // sea floor
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!sea[i]) continue; const d = seaD[i]; elev[i] = -clamp(0.012 + 0.95 * (1 - Math.exp(-d / 42)) * (0.85 + 0.5 * n1.fbm(x / 55, y / 55 + 600, 3)), 0.008, 1); }
    mark('water');

    // --- slope, relief, biome
    const slope = new Float32Array(N);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (water[i]) continue; const g = j => Math.max(0, elev[j]); slope[i] = Math.hypot(g(i + 1) - g(i - 1), g(i + W) - g(i - W)) * 0.5; }
    const slopeS = blur(slope, W, H, 2, 2), elevS = blur(field(i => Math.max(0, elev[i])), W, H, 4, 2);
    const wander = (x, y) => { // one smooth shared drift for all channels: rivers loop on flat ground yet can never cross or part
      const f = 2.1 * sstep(0.02, 0.004, bilerp(slopeS, W, H, x, y)) * sstep(1.5, 6, bilerp(landD, W, H, x, y));
      return f < 0.02 ? [x, y] : [x + f * n1(x / 8.5, y / 8.5 + 900), y + f * n1(x / 8.5 + 900, y / 8.5)];
    };
    const rivers = traceRivers(sea, water, rcv, acc, order, count, elev, wander);
    const bigR = new Uint8Array(N); for (const r of rivers) for (const c of r.cells) if (acc[c] > 90) bigR[c] = 1;
    const rivD = edt(bigR, W, H), lakD = edt(field(i => (water[i] === 2 ? 1 : 0)), W, H);
    const biome = new Uint8Array(N), hab = new Float32Array(N);
    const mB = blur(moist, W, H, 2, 1);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (water[i] === 1) { biome[i] = B.ocean; continue; } if (water[i] === 2) { biome[i] = B.lake; continue; }
      const t = temp[i], m = mB[i] + 0.05 * n2(x / 16, y / 16 + 80), e = elev[i], j = 0.03 * n2(x / 11, y / 11 + 90);
      const wetLow = slopeS[i] < 0.006 && e < 0.13 && m > 0.42 && Math.min(rivD[i], lakD[i] * 1.2) + (acc[i] > 60 ? -2 : 0) < 5.5 + 5 * n1(x / 21, y / 21 + 700);
      let b;
      if (t < 0.06 || (e > 0.66 && t < 0.24)) b = B.ice; else if (e + j > 0.4) b = B.alpine; else if (wetLow) b = B.marsh;
      else if (t + j < 0.24) b = B.tundra;
      else if (t + j < 0.4) b = m > 0.36 ? B.taiga : B.steppe;
      else if (t + j < 0.66) b = m > 0.5 ? B['temperate forest'] : m > 0.29 ? B.grassland : m > 0.17 ? B.steppe : B.desert;
      else b = m > 0.6 ? B.rainforest : m > 0.42 ? B.savanna : m > 0.25 ? B.scrub : B.desert;
      biome[i] = b;
      let hb = 0.18 + 0.62 * Math.exp(-Math.pow((t - 0.55) / 0.27, 2)) * Math.exp(-Math.pow((m - 0.52) / 0.36, 2));
      hb += 0.26 * Math.exp(-rivD[i] / 3.5) + 0.14 * Math.exp(-landD[i] / 4) + 0.1 * Math.exp(-lakD[i] / 4);
      hb *= Math.exp(-slopeS[i] * 13) * (1 - sstep(0.25, 0.7, e)) * (b === B.desert ? 0.45 + 0.5 * Math.exp(-rivD[i] / 2.5) : b === B.marsh ? 0.6 : b === B.ice ? 0.1 : b === B.tundra ? 0.6 : 1);
      hab[i] = clamp(hb, 0, 1);
    }
    mark('biome');

    const ctx = { rng: root.fork('features'), pl, elev, elevS, slope, slopeS, water, sea, temp, moist, biome, hab, landD, seaD, rivD, lakD, acc, rcv, rivers, lakes, windE, n1, n2, warpX, warpY };
    const features = readFeatures(ctx);
    mark('features');
    const sites = placeSites(ctx, features);
    mark('sites');
    return { seed, w: W, h: H, elev, water, temp, moist, biome, biomeNames: BIOMES.slice(), hab, features, sites };
  }
  const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);

  function tidy(sea) { // drop specks, sandbar cells and pinholes; every sea cell joins the open ocean
    for (let pass = 0; pass < 2; pass++) for (let i = W + 1; i < N - W - 1; i++) { const n = sea[i - 1] + sea[i + 1] + sea[i - W] + sea[i + W]; if (!sea[i] && n >= 3) sea[i] = 1; else if (sea[i] && n <= 1) sea[i] = 0; }
    const s = components(i => sea[i] === 1, W, H); for (let k = 1; k < s.comps.length; k++) for (const i of s.comps[k]) sea[i] = 0;
    const l = components(i => sea[i] === 0, W, H); l.comps.forEach((c, k) => { if (c.length < 20) for (const i of c) sea[i] = 1; });
  }

  // ---------------------------------------------------------------- rivers
  function traceRivers(sea, water, rcv, acc, order, count, elev, wander) {
    const HEAD = 34, main = new Int32Array(N).fill(-1);
    for (let q = 0; q < count; q++) { const c = order[q], r = rcv[c]; if (r >= 0 && !sea[r] && (main[r] < 0 || acc[c] > acc[main[r]])) main[r] = c; }
    const all = [];
    const climb = (c, parent, at) => { // c = most downstream land cell of this river
      const up = []; for (let k = c; k >= 0 && acc[k] >= HEAD; k = main[k]) up.push(k);
      const r = { cells: up.reverse(), parent, at, acc: acc[c], id: all.length }; all.push(r); return r;
    };
    const donors = new Map();
    for (let q = 0; q < count; q++) { const c = order[q], r = rcv[c]; if (r >= 0 && !sea[r] && acc[c] >= HEAD && main[r] !== c) { if (!donors.has(r)) donors.set(r, []); donors.get(r).push(c); } }
    for (let q = 0; q < count; q++) { const c = order[q]; if (rcv[c] >= 0 && sea[rcv[c]] && acc[c] >= HEAD * 2) climb(c, null, rcv[c]); }
    for (let k = 0; k < all.length; k++) { const r = all[k]; r.cells.forEach((c, idx) => { if (donors.has(c)) for (const d of donors.get(c)) climb(d, r, idx); }); }
    for (const r of all) { let L = 0; for (let i = 1; i < r.cells.length; i++) { const d = Math.abs(r.cells[i] - r.cells[i - 1]); if (water[r.cells[i]] !== 2) L += d === 1 || d === W ? 1 : Math.SQRT2; } r.len = L; r.score = L * Math.pow(r.acc, 0.35); }
    const pick = new Set(), sorted = all.filter(r => r.len >= 13).sort((a, b) => b.score - a.score || a.id - b.id);
    for (let pass = 0; pass < 4; pass++) for (const r of sorted) if (pick.size < 34 && !pick.has(r) && (!r.parent || pick.has(r.parent))) { if (r.parent && r.len < 17) continue; pick.add(r); }
    const out = all.filter(r => pick.has(r)); // parents always precede children
    const shape = r => {
      const c = r.cells, n = c.length, X = c.map(k => k % W), Y = c.map(k => (k / W) | 0);
      let ex, ey;
      if (r.parent) { const p = r.parent.pts[r.at]; ex = p[0]; ey = p[1]; } else { ex = lerp(X[n - 1], r.at % W, 0.75); ey = lerp(Y[n - 1], (r.at / W) | 0, 0.75); }
      X.push(ex); Y.push(ey); r.pts = [];
      const s = r.sig, R = Math.ceil(s * 2.5);
      for (let i = 0; i <= n; i++) {
        const q = Math.min(R, i, n - i); let sx = 0, sy = 0, sw = 0; // window shrinks at both ends, so ends stay put
        for (let k = -q; k <= q; k++) { const g = Math.exp(-(k * k) / (2 * s * s)); sx += g * X[i + k]; sy += g * Y[i + k]; sw += g; }
        r.pts.push([sx / sw, sy / sw]);
      }
    };
    for (const r of out) r.sig = 1.7;
    for (let tries = 0; tries < 6; tries++) { // smoothing must never make two rivers cross
      for (const r of out) shape(r);
      for (const r of out) r.pts = r.pts.map(p => wander(p[0], p[1]));
      const bad = crossings(out); if (!bad.length) break;
      for (const [a, b] of bad) { a.sig = Math.max(0.3, a.sig * 0.55); b.sig = Math.max(0.3, b.sig * 0.55); }
    }
    for (const r of out) {
      r.width = r.pts.map((_, i) => { const a = acc[r.cells[Math.min(i, r.cells.length - 1)]]; return Math.round((0.2 + 0.021 * Math.sqrt(a)) * 100) / 100; });
      r.width = r.width.map((v, i, a) => (a[Math.max(0, i - 1)] + v + a[Math.min(a.length - 1, i + 1)]) / 3);
    }
    return out;
  }
  function crossings(rs) {
    const grid = new Map(), bad = new Set(), res = [];
    const o = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    rs.forEach((r, ri) => { for (let i = 0; i + 1 < r.pts.length; i++) {
      const a = r.pts[i], b = r.pts[i + 1], gx = Math.floor((a[0] + b[0]) / 6), gy = Math.floor((a[1] + b[1]) / 6);
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const [rj, j] of grid.get((gy + v) * 1000 + gx + u) || []) {
        if (rj === ri) continue; const s = rs[rj], c = s.pts[j], d = s.pts[j + 1];
        if (o(a, b, c) * o(a, b, d) < -1e-12 && o(c, d, a) * o(c, d, b) < -1e-12 && !bad.has(ri * 1000 + rj)) { bad.add(ri * 1000 + rj); res.push([r, s]); }
      }
      const k = gy * 1000 + gx; if (!grid.has(k)) grid.set(k, []); grid.get(k).push([ri, i]);
    } });
    return res;
  }

  // ---------------------------------------------------------------- reading places out of the land
  function readFeatures(c) {
    const { rng, pl, elev, elevS, slope, slopeS, water, temp, moist, biome, landD, seaD, rivers, lakes, acc, n1 } = c;
    const F = []; const XY = i => [i % W, (i / W) | 0];
    const add = f => { f = Object.assign({ id: F.length, kind: '', x: 0, y: 0, size: 0, traits: [], path: null, width: null, parent: null, cells: null }, f); F.push(f); return f; };
    const land = components(i => water[i] !== 1, W, H), mainCells = land.comps[0];
    c.landLabel = land.label;
    let bx0 = W, bx1 = 0, by0 = H, by1 = 0; for (const i of mainCells) { const x = i % W, y = (i / W) | 0; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
    c.compass = (x, y) => { // where on the continent; only the outer parts earn a direction
      const u = (x - (bx0 + bx1) / 2) / (bx1 - bx0) * 2, v = (y - (by0 + by1) / 2) / (by1 - by0) * 2;
      return [['east', (u - 0.5) * 1.4], ['west', (-u - 0.5) * 1.4], ['south', (v - 0.45) * 1.4], ['north', (-v - 0.45) * 1.4]];
    };
    const anchor = cells => { // deepest interior point, near the middle: where a label belongs
      let sx = 0, sy = 0, ax = W, ay = H, zx = 0, zy = 0; for (const i of cells) { const x = i % W, y = (i / W) | 0; sx += x; sy += y; if (x < ax) ax = x; if (x > zx) zx = x; if (y < ay) ay = y; if (y > zy) zy = y; } sx /= cells.length; sy /= cells.length;
      const w = zx - ax + 3, m = new Uint8Array(w * (zy - ay + 3)).fill(1), at = i => (((i / W) | 0) - ay + 1) * w + i % W - ax + 1; for (const i of cells) m[at(i)] = 0;
      const d = edt(m, w, zy - ay + 3); let b = cells[0], bs = -1e9; for (const i of cells) { const [x, y] = XY(i), s = d[at(i)] - 0.22 * Math.hypot(x - sx, y - sy); if (s > bs) { bs = s; b = i; } } return XY(b);
    };
    const mean = (a, cells) => { let s = 0; for (const i of cells) s += a[i]; return s / cells.length; };
    const pickTraits = (list, max) => list.filter(t => t[1] > 0).sort((a, b) => b[1] - a[1]).filter((t, i, a) => a.findIndex(u => u[0] === t[0]) === i).slice(0, max).map(t => t[0]);
    c.pickTraits = pickTraits;
    const climateT = (t, m) => [['cold', (0.33 - t) * 4], ['warm', (t - 0.68) * 4], ['wet', (m - 0.7) * 2.6], ['dry', (0.27 - m) * 3.4]];

    // rivers
    const maxA = Math.max(...rivers.map(r => r.acc)), maxL = Math.max(...rivers.map(r => r.len));
    for (const r of rivers) {
      const cs = r.cells, n = cs.length, drop = (elev[cs[0]] - Math.max(0, elev[cs[n - 1]])) / r.len, k = (n * (r.parent ? 0.45 : 0.62)) | 0;
      let forest = 0, marsh = 0, desert = 0; for (const i of cs) { const b = biome[i]; if (b === B.taiga || b === B['temperate forest'] || b === B.rainforest) forest++; else if (b === B.marsh) marsh++; else if (b === B.desert || b === B.scrub) desert++; }
      const t = mean(temp, cs), m = mean(moist, cs), src = temp[cs[0]], sz = Math.sqrt(r.acc / maxA), low = elev[cs[n - 1]];
      r.f = add({
        kind: 'river', x: Math.round(r.pts[k][0]), y: Math.round(r.pts[k][1]), size: clamp(sz, 0.05, 1), path: r.pts.map(p => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]), width: r.width.map(v => Math.round(v * 100) / 100),
        parent: r.parent ? r.parent.f.id : null,
        traits: pickTraits(c.compass(...r.pts[k]).map(q => [q[0], q[1] * 0.7]).concat(climateT(t, m), [['big', (sz - 0.5) * 2], ['small', (0.21 - sz) * 5], ['long', (r.len / maxL - 0.55) * 2],
          ['white', elev[cs[0]] > 0.3 && src < 0.3 ? 0.5 + elev[cs[0]] : 0], ['black', marsh / n > 0.24 ? 0.25 + marsh / n : 0], ['green', forest / n > 0.6 ? forest / n - 0.35 : 0], ['red', desert / n > 0.45 ? desert / n - 0.1 : 0],
          ['fast', (drop - 0.0055) * 110], ['stony', (drop - 0.0065) * 80], ['deep', sz > 0.42 && drop < 0.005 ? sz * 0.8 : 0], ['old', sz > 0.6 && drop < 0.003 ? 0.35 : 0], ['cold', src < 0.2 ? 0.4 : 0]]), 5)
      });
    }
    // ranges: the ridge as eroded, snapped to the crest, broken wherever it sinks into lowland
    const rangeOf = new Int32Array(N).fill(-1), lines = [];
    const crestE = blur(field(i => Math.max(0, elev[i])), W, H, 2, 1);
    pl.range.forEach((e, ri) => {
      // the planned line lives in unwarped space; walk it back onto the map
      let P = []; const m = Math.max(12, Math.round(polyLen(e.p) / 4));
      for (let i = 0; i <= m; i++) { const f = (i / m) * (e.p.length - 1), k = Math.min(e.p.length - 2, f | 0), t = f - k; const qx = lerp(e.p[k][0], e.p[k + 1][0], t), qy = lerp(e.p[k][1], e.p[k + 1][1], t); let x = qx, y = qy; for (let z = 0; z < 6; z++) { const j = clamp(Math.round(y), 0, H - 1) * W + clamp(Math.round(x), 0, W - 1); x = qx - c.warpX[j] * 0.55; y = qy - c.warpY[j] * 0.55; } P.push([x, y]); }
      const S = P.map((p, i) => {
        const a = P[Math.max(0, i - 2)], b = P[Math.min(m, i + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; let bs = -1, bk = 0;
        for (let k = -8; k <= 8; k++) { const x = Math.round(p[0] + nx * k), y = Math.round(p[1] + ny * k); if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue; const s = crestE[y * W + x] - 0.004 * Math.abs(k); if (s > bs) { bs = s; bk = k; } } return [p[0] + nx * bk, p[1] + ny * bk];
      });
      const Q = S.map((_, i) => { let x = 0, y = 0, w = 0; for (let k = -3; k <= 3; k++) { const p = S[clamp(i + k, 0, m)], g = Math.exp(-k * k / 4); x += p[0] * g; y += p[1] * g; w += g; } return [x / w, y / w]; });
      let run = [];
      const flush = () => { if (polyLen(run) > (e.w < 7.5 ? 18 : 24)) lines.push({ p: run, h: run.reduce((s, p) => s + bilerp(elevS, W, H, p[0], p[1]), 0) / run.length, e }); run = []; };
      for (const p of Q) { const x = clamp(Math.round(p[0]), 0, W - 1), y = clamp(Math.round(p[1]), 0, H - 1); if (water[y * W + x] !== 1 && elevS[y * W + x] > 0.13) run.push(p); else flush(); }
      flush();
    });
    // a very long range takes two names, parted at its lowest pass
    for (let k = 0; k < lines.length; k++) { const l = lines[k]; if (polyLen(l.p) < 130 || lines.length > 12) continue; let b = -1, bs = 9; const n = l.p.length; for (let i = (n * 0.3) | 0; i < n * 0.7; i++) { const s = bilerp(elevS, W, H, l.p[i][0], l.p[i][1]); if (s < bs) { bs = s; b = i; } } lines.push({ p: l.p.slice(b), h: l.h, e: l.e }); l.p = l.p.slice(0, b + 1); }
    lines.sort((a, b) => polyLen(b.p) * b.h - polyLen(a.p) * a.h);
    for (let k = 1; k < lines.length; k++) { // where two ridges merge, the lesser name stops short
      const free = lines[k].p.map(p => lines.slice(0, k).every(o => o.dead || polyDist(o.p, p[0], p[1])[0] > 9)); let bs = 0, be = 0;
      for (let i = 0, st = 0; i <= free.length; i++) if (!free[i]) { if (i - st > be - bs) { bs = st; be = i; } st = i + 1; }
      const l = lines[k]; l.p = l.p.slice(bs, be); if (l.p.length < 4 || polyLen(l.p) < 18) { l.dead = 1; l.p = [[-99, -99], [-99, -98]]; }
    }
    for (let k = lines.length - 1; k >= 0; k--) if (lines[k].dead) lines.splice(k, 1);
    lines.length = Math.min(lines.length, 11);
    const high = i => water[i] === 0 && (elevS[i] > 0.17 || (elevS[i] > 0.11 && slopeS[i] > 0.02));
    { // cells: grow outwards from every crest over high ground, nearest crest wins
      const hp = heap(N * 3), D = new Float32Array(N).fill(1e9);
      lines.forEach((l, li) => { l.cells = []; for (let i = 0; i + 1 < l.p.length; i++) for (let t = 0; t < 1; t += 0.2) { const x = Math.round(lerp(l.p[i][0], l.p[i + 1][0], t)), y = Math.round(lerp(l.p[i][1], l.p[i + 1][1], t)), j = y * W + x; if (water[j] === 0 && D[j] > 0) { D[j] = 0; rangeOf[j] = li; hp.push(0, j); } } });
      while (hp.size) { const d = hp.top(), i = hp.pop(); if (d > D[i] + 1e-6) continue; for (let k = 0; k < 8; k++) { const j = i + DY[k] * W + DX[k], q = Math.fround(d + DL[k]); if (q < 26 && q < D[j] && high(j)) { D[j] = q; rangeOf[j] = rangeOf[i]; hp.push(q, j); } } }
      for (let i = 0; i < N; i++) if (rangeOf[i] >= 0) lines[rangeOf[i]].cells.push(i);
    }
    const maxH = Math.max(0.01, ...lines.map(l => l.h)), maxRL = Math.max(1, ...lines.map(l => polyLen(l.p)));
    for (const l of lines) {
      const mid = l.p[l.p.length >> 1], L = polyLen(l.p), t = mean(temp, l.cells), m = mean(moist, l.cells); let ice = 0, forest = 0; for (const i of l.cells) { if (biome[i] === B.ice) ice++; if (biome[i] === B.taiga || biome[i] === B['temperate forest'] || biome[i] === B.rainforest) forest++; } ice /= l.cells.length; forest /= l.cells.length;
      l.f = add({ kind: 'mountain', x: Math.round(mid[0]), y: Math.round(mid[1]), size: clamp(0.15 + 0.85 * (L / maxRL) * Math.sqrt(l.h / maxH), 0, 1), path: l.p.map(p => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]), cells: Int32Array.from(l.cells),
        traits: pickTraits(c.compass(...mid).concat([['cold', (0.22 - t) * 4], ['warm', (t - 0.55) * 4], ['wet', (m - 0.72) * 2.5], ['dry', (0.26 - m) * 3.4], ['big', (L / maxRL - 0.6) * 2.2], ['small', (0.3 - L / maxRL) * 3], ['long', (L / maxRL - 0.7) * 2.6], ['high', (l.h / maxH - 0.72) * 3], ['old', l.h / maxH < 0.5 ? 0.3 : 0], ['white', ice > 0.05 ? 0.4 + ice * 2 : 0], ['green', forest > 0.5 ? forest - 0.3 : 0], ['black', forest > 0.5 && t < 0.4 ? 0.35 : 0], ['red', m < 0.24 && t > 0.4 ? 0.5 : 0], ['stony', l.h > 0.3 ? 0.22 : 0]]), 5) });
    }
    c.rangeOf = rangeOf; c.lines = lines;
    // peaks
    const pk = []; for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) { const i = y * W + x, e = elev[i]; if (e < 0.24 || water[i]) continue; let top = true; for (let v = -2; v <= 2 && top; v++) for (let u = -2; u <= 2; u++) if (elev[i + v * W + u] > e) { top = false; break; } if (top) { let ring = 0, cnt = 0; for (let a = 0; a < 16; a++) { const q = Math.round(y + 11 * Math.sin(a * 0.3927)), p = Math.round(x + 11 * Math.cos(a * 0.3927)); if (p >= 0 && q >= 0 && p < W && q < H) { ring += Math.max(0, elev[q * W + p]); cnt++; } } pk.push({ i, x, y, e, prom: e - ring / cnt }); } }
    pk.sort((a, b) => b.e + b.prom - a.e - a.prom || a.i - b.i); const peaks = [];
    for (const p of pk) if (peaks.length < 11 && p.prom > 0.12 && peaks.every(q => Math.hypot(q.x - p.x, q.y - p.y) > 24)) peaks.push(p);
    const pTop = peaks.length ? Math.max(...peaks.map(p => p.e)) : 1;
    for (const p of peaks) { const t = temp[p.i], m = moist[p.i], lone = rangeOf[p.i] < 0; add({ kind: 'peak', x: p.x, y: p.y, size: clamp(p.e / pTop * 0.7 + p.prom * 0.4, 0.1, 1), traits: pickTraits(c.compass(p.x, p.y).map(q => [q[0], q[1] * 0.7]).concat([['white', biome[p.i] === B.ice ? 0.9 : 0], ['high', (p.e / pTop - 0.72) * 3], ['big', (p.prom - 0.33) * 3], ['small', p.e / pTop < 0.55 ? 0.4 : 0], ['stony', 0.25], ['cold', (0.14 - t) * 5], ['black', lone && biome[p.i] !== B.ice ? 0.6 : 0], ['red', m < 0.27 && t > 0.3 ? 0.55 : 0], ['green', m > 0.65 && t > 0.35 ? 0.4 : 0], ['windy', landD[p.i] < 16 ? 0.45 : 0]]), 4) }); }
    // lakes
    const maxLk = Math.max(1, ...lakes.map(l => l.length));
    for (const l of lakes) { const [x, y] = anchor(l), t = mean(temp, l), m = mean(moist, l), e = elev[l[0]], s = Math.sqrt(l.length / maxLk); let ms = 0; for (const i of l) for (const j of [i - 1, i + 1, i - W, i + W]) if (biome[j] === B.marsh) ms++; add({ kind: 'lake', x, y, size: clamp(Math.sqrt(l.length / 700), 0.1, 1), cells: Int32Array.from(l), traits: pickTraits(c.compass(x, y).map(q => [q[0], q[1] * 0.6]).concat(climateT(t, m), [['big', s > 0.85 && l.length > 200 ? 0.6 : 0], ['small', l.length < 90 ? 0.6 : 0], ['high', (e - 0.2) * 4], ['salt', m < 0.2 && t > 0.4 ? 0.7 : 0], ['deep', mean(slopeS, l) > 0.008 || e > 0.22 ? 0.4 : 0], ['black', ms > l.length * 0.06 ? 0.45 : 0], ['white', t < 0.22 ? 0.4 : 0], ['green', m > 0.55 && t > 0.5 ? 0.3 : 0]]), 4) }); }
    // islands
    const isles = land.comps.slice(1).filter(l => l.length >= 14).slice(0, 14);
    for (const l of isles) { const [x, y] = anchor(l), t = mean(temp, l), m = mean(moist, l), hi = l.reduce((s, i) => Math.max(s, elev[i]), 0); add({ kind: 'island', x, y, size: clamp(Math.sqrt(l.length / 1800), 0.06, 1), cells: Int32Array.from(l), traits: pickTraits(c.compass(x, y).concat(climateT(t, m), [['big', l === isles[0] && l.length > 350 ? 0.8 : 0], ['small', l.length < 70 ? 0.55 : 0], ['high', (hi - 0.35) * 2.5], ['green', m > 0.55 && t > 0.35 ? 0.35 : 0], ['stony', mean(slopeS, l) > 0.022 ? 0.4 : 0], ['windy', l.length < 260 ? 0.3 : 0], ['white', t < 0.18 ? 0.45 : 0], ['long', elong(l) > 2.6 ? 0.45 : 0]]), 4) }); }
    // bays: sea a fair-sized ship circle cannot be rolled into
    {
      const R = 15, open = new Uint8Array(N); for (let i = 0; i < N; i++) open[i] = water[i] === 1 && seaD[i] >= R ? 1 : 0;
      const od = edt(open, W, H), deep = components(i => water[i] === 1 && od[i] > R + 0.6, W, H), cand = [];
      for (const b of deep.comps) {
        if (b.length < 70) continue;
        const touch = new Map(); let shore = 0, mouth = 0; for (const i of b) for (const j of [i - 1, i + 1, i - W, i + W]) { if (water[j] !== 1) { shore++; touch.set(land.label[j], (touch.get(land.label[j]) || 0) + 1); } else if (deep.label[j] !== deep.label[i]) mouth++; }
        const mostly = Math.max(0, ...touch.values()) / (shore || 1); if (mostly < 0.75 || shore < mouth * 1.25) continue; cand.push({ b, shore, mouth });
      }
      cand.sort((a, b) => b.b.length - a.b.length); const bmax = cand.length ? cand[0].b.length : 1;
      for (const { b, shore, mouth } of cand.slice(0, 12)) { const [x, y] = anchor(b), t = mean(temp, b), s = Math.sqrt(b.length / bmax); let riv = 0, st = 0, k = 0; for (const r of rivers) if (!r.parent && deep.label[r.at] === deep.label[b[0]]) riv = Math.max(riv, r.acc); for (const i of b) for (const j of [i - 1, i + 1, i - W, i + W]) if (water[j] !== 1) { st += slopeS[j]; k++; } st /= k || 1; add({ kind: 'bay', x, y, size: clamp(Math.sqrt(b.length / 2600), 0.08, 1), cells: Int32Array.from(b), traits: pickTraits(c.compass(x, y).concat([['cold', (0.33 - t) * 4], ['warm', (t - 0.68) * 4], ['big', s > 0.8 && b.length > 400 ? 0.7 : 0], ['small', b.length < 130 ? 0.5 : 0], ['deep', st > 0.014 ? 0.5 : 0], ['long', shore > mouth * 5 && elong(b) > 2.2 ? 0.5 : 0], ['stony', st > 0.018 ? 0.3 : 0], ['salt', riv < 60 ? 0.2 : 0], ['windy', (x - W / 2) * c.windE < -60 && shore < mouth * 2.4 ? 0.35 : 0], ['green', t > 0.6 && st < 0.008 ? 0.2 : 0]]), 4) }); }
    }
    // capes: shore points that see the most water
    {
      const sees = blur(field(i => (water[i] === 1 ? 1 : 0)), W, H, 5, 2), cand = [];
      for (let i = W * 8; i < N - W * 8; i++) if (water[i] === 0 && landD[i] <= 1.01 && land.comps[land.label[i]].length > 250) cand.push([i, sees[i]]);
      cand.sort((a, b) => b[1] - a[1] || a[0] - b[0]); const caps = [];
      for (const [i, s] of cand) { if (caps.length >= 11 || s < 0.67) break; const x = i % W, y = (i / W) | 0; if (caps.every(q => Math.hypot(q.x - x, q.y - y) > 34)) caps.push({ x, y, s, i }); }
      caps.forEach((p, k) => { const st = slopeS[p.i], t = temp[p.i], m = moist[p.i]; add({ kind: 'cape', x: p.x, y: p.y, size: clamp((p.s - 0.6) * 2.6, 0.1, 1), traits: pickTraits(c.compass(p.x, p.y).map(q => [q[0], q[1] * 1.3]).concat([['cold', (0.3 - t) * 4], ['warm', (t - 0.7) * 4], ['windy', 0.32], ['long', p.s > 0.79 ? 0.5 : 0], ['high', st > 0.02 ? 0.45 : 0], ['stony', st > 0.015 ? 0.4 : 0], ['white', st > 0.012 && m < 0.4 ? 0.36 : 0], ['green', m > 0.6 && t > 0.4 && st < 0.012 ? 0.33 : 0], ['dry', (0.25 - m) * 3.4]]), 4) }); });
    }
    // forests, marshes, deserts, plains: smoothed biome patches, big ones split where rivers and distance divide them
    const patch = (kind, test, min, max, limit, smooth) => {
      const m = blur(field(i => (water[i] === 0 && rangeOf[i] < 0 && test(biome[i], i) ? 1 : 0)), W, H, smooth, 2), cm = components(i => water[i] === 0 && rangeOf[i] < 0 && m[i] > 0.5, W, H); let out = [];
      for (const p of cm.comps) { if (p.length < min) break; if (p.length > max) out.push(...split(p, Math.ceil(p.length / (max * 0.7)))); else out.push(p); }
      return out.filter(p => p.length >= min).sort((a, b) => b.length - a.length).slice(0, limit);
    };
    const split = (cells, k) => { // geodesic voronoi from far-apart seeds; rivers act as boundaries
      const inside = new Uint8Array(N); for (const i of cells) inside[i] = 1; const D = new Float32Array(N).fill(1e9), own = new Int16Array(N), hp = heap(cells.length * 8 + 16), parts = [];
      const grow = (s, id) => { D[s] = 0; own[s] = id; hp.push(0, s); while (hp.size) { const d = hp.top(), i = hp.pop(); if (d > D[i] + 1e-6) continue; for (let q = 0; q < 8; q++) { const j = i + DY[q] * W + DX[q]; if (!inside[j]) continue; const v = Math.fround(d + DL[q] * (c.rivD[j] < 1 ? 6 : 1) * (1.05 + 0.9 * n1(j % W / 9 + 60, j / W / 9))); if (v < D[j]) { D[j] = v; own[j] = id; hp.push(v, j); } } } };
      let s = cells[0]; { const [ax, ay] = anchor(cells); let b = -1; for (const i of cells) { const v = Math.hypot(i % W - ax, ((i / W) | 0) - ay); if (v > b) { b = v; s = i; } } }
      for (let id = 0; id < k; id++) { grow(s, id); let b = -1; for (const i of cells) if (D[i] < 1e8 && D[i] > b) { b = D[i]; s = i; } }
      for (let id = 0; id < k; id++) parts.push([]); for (const i of cells) if (D[i] < 1e8) parts[own[i]].push(i); return parts;
    };
    const area = (kind, cells, scale, extra) => { const [x, y] = anchor(cells), t = mean(temp, cells), m = mean(moist, cells), e = mean(elev, cells), sl = mean(slopeS, cells), sd = mean(landD, cells); add({ kind, x, y, size: clamp(Math.sqrt(cells.length / scale), 0.06, 1), cells: Int32Array.from(cells), traits: pickTraits(c.compass(x, y).concat(extra(t, m, e, sl, sd, cells.length)), 4) }); };
    const isF = b => b === B.taiga || b === B['temperate forest'] || b === B.rainforest;
    for (const p of patch('marsh', b => b === B.marsh, 45, 900, 7, 1)) area('marsh', p, 900, (t, m, e, sl, sd, n) => [['wet', 0.4], ['cold', (0.33 - t) * 4], ['warm', (t - 0.68) * 4], ['salt', sd < 7 ? 0.6 : 0], ['black', sd >= 7 && t < 0.6 ? 0.45 : 0], ['green', t > 0.5 ? 0.3 : 0], ['big', n > 420 ? 0.5 : 0], ['small', n < 90 ? 0.35 : 0]]);
    for (const p of patch('desert', b => b === B.desert, 180, 5000, 4, 3)) area('desert', p, 5000, (t, m, e, sl, sd, n) => [['dry', 0.5], ['red', t > 0.5 ? 0.45 : 0], ['white', t <= 0.5 ? 0.35 : 0], ['big', n > 2200 ? 0.6 : 0], ['small', n < 500 ? 0.35 : 0], ['stony', sl > 0.007 ? 0.4 : 0], ['warm', (t - 0.62) * 4], ['high', (e - 0.2) * 3], ['windy', sl < 0.007 ? 0.25 : 0]]);
    for (const p of patch('forest', isF, 200, 3000, 10, 3)) area('forest', p, 3200, (t, m, e, sl, sd, n) => [['green', t > 0.45 ? 0.4 : 0.1], ['black', t < 0.42 ? 0.5 : 0], ['cold', (0.32 - t) * 4], ['warm', (t - 0.68) * 4], ['wet', (m - 0.7) * 2.6], ['big', n > 1900 ? 0.55 : 0], ['small', n < 450 ? 0.35 : 0], ['old', n > 1500 ? 0.32 : 0], ['high', (e - 0.16) * 4]]);
    for (const p of patch('plain', (b, i) => (b === B.grassland || b === B.steppe || b === B.savanna || b === B.tundra || b === B.scrub) && slopeS[i] < 0.014 && elevS[i] < 0.2, 260, 3400, 9, 3)) area('plain', p, 3600, (t, m, e, sl, sd, n) => [['green', m > 0.42 && t > 0.4 ? 0.4 : 0], ['dry', (0.3 - m) * 3.4], ['cold', (0.33 - t) * 4], ['warm', (t - 0.68) * 4], ['big', n > 2200 ? 0.55 : 0], ['small', n < 500 ? 0.35 : 0], ['long', elong(p) > 2.6 ? 0.45 : 0], ['windy', sd < 14 || m < 0.35 ? 0.3 : 0.05], ['high', (e - 0.13) * 5], ['white', t < 0.22 ? 0.4 : 0], ['wet', (m - 0.6) * 2.6]]);
    return F;
  }
  function polyLen(p) { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return s; }
  function elong(cells) { // ratio of principal axes
    let mx = 0, my = 0; for (const i of cells) { mx += i % W; my += (i / W) | 0; } mx /= cells.length; my /= cells.length;
    let a = 0, b = 0, d = 0; for (const i of cells) { const x = i % W - mx, y = ((i / W) | 0) - my; a += x * x; b += x * y; d += y * y; }
    const s = Math.sqrt((a - d) * (a - d) + 4 * b * b); return Math.sqrt((a + d + s) / Math.max(1e-6, a + d - s));
  }

  // ---------------------------------------------------------------- settlements and the roads between them
  function placeSites(c, F) {
    const { rng, water, hab, landD, seaD, slopeS, elev, elevS, temp, moist, biome, rivers, rivD, lakD, landLabel, rangeOf, acc, compass, pickTraits } = c;
    let nl = 0; const land0 = new Int32Array(N); for (let i = 0; i < N; i++) if (water[i] === 0) land0[nl++] = i; const land = land0.subarray(0, nl);
    const jit = new Float32Array(N); for (const i of land) { let conf = 0; const cc = c.rcv[i]; if (cc >= 0 && acc[cc] > acc[i] * 1.35 && acc[i] > 80) conf = 0.12; jit[i] = hab[i] + conf + 0.16 * rng.next(); }
    const keys = new Float64Array(nl), ord = new Int32Array(nl); for (let q = 0; q < nl; q++) keys[q] = Math.round((4 - jit[land[q]]) * 1e6) * N + land[q]; keys.sort(); for (let q = 0; q < nl; q++) ord[q] = keys[q] % N;
    const place = K => { // best ground first; crowded where the living is good
      const g = 14, gw = Math.ceil(W / g), cells = Array.from({ length: gw * Math.ceil(H / g) }, () => []), out = [];
      for (const i of ord) {
        if (landLabel[i] < 0) continue; const x = i % W, y = (i / W) | 0, r = K * lerp(1.38, 0.84, clamp(hab[i] * 1.25, 0, 1)); let ok = true; const gx = (x / g) | 0, gy = (y / g) | 0, z = Math.ceil((r + 1) / g);
        for (let v = Math.max(0, gy - z); v <= gy + z && ok; v++) for (let u = Math.max(0, gx - z); u <= gx + z && u < gw; u++) { const l = cells[v * gw + u]; if (l) for (const q of l) if ((q[0] - x) * (q[0] - x) + (q[1] - y) * (q[1] - y) < r * r) { ok = false; break; } if (!ok) break; }
        if (ok) { cells[gy * gw + gx].push([x, y]); out.push(i); if (out.length > 520) break; }
      }
      return out;
    };
    let S = [], K = Math.sqrt(land.length / 398) * 0.86; for (let k = 0; k < 6; k++) { S = place(K); if (S.length >= 385 && S.length <= 412) break; K *= Math.sqrt(S.length / 398); }
    // travel: one cost-distance flood from all sites at once; where two sites' territories meet, there is a road
    const cost = new Float32Array(N), rivCell = new Uint8Array(N); for (const r of rivers) for (const i of r.cells) rivCell[i] = 1;
    for (let i = 0; i < N; i++) {
      if (water[i] === 1) { cost[i] = seaD[i] <= 2.3 ? 0.95 : 1.5 + Math.min(1.8, seaD[i] * 0.13); continue; }
      if (water[i] === 2) { cost[i] = 0.75; continue; }
      const b = biome[i]; let k = 1 + 34 * slopeS[i] + 9 * Math.max(0, elevS[i] - 0.16);
      k += b === B.desert ? 1.3 : b === B.marsh ? 0.8 : b === B.rainforest ? 0.7 : b === B.ice ? 4 : b === B.alpine ? 1.6 : b === B.taiga ? 0.45 : b === B['temperate forest'] ? 0.25 : b === B.tundra ? 0.4 : 0;
      if (rivCell[i]) k = 0.42 + (k - 1) * 0.3; else if (rivD[i] < 2.5) k = 0.65 + (k - 1) * 0.55; else if (landD[i] < 2.5) k = 0.7 + (k - 1) * 0.6;
      cost[i] = k;
    }
    const own = new Int32Array(N).fill(-1), D = new Float32Array(N).fill(1e9), hp = heap(N * 4);
    S.forEach((i, id) => { own[i] = id; D[i] = 0; hp.push(0, i); });
    const EMBARK = 5.5, step = (i, j, k) => (cost[i] + cost[j]) * 0.5 * DL[k] + ((water[i] === 1) !== (water[j] === 1) ? EMBARK : 0);
    while (hp.size) { const d = hp.top(), i = hp.pop(); if (d > D[i] + 1e-5) continue; const x = i % W, y = (i / W) | 0; for (let k = 0; k < 8; k++) { const u = x + DX[k], v = y + DY[k]; if (u < 0 || v < 0 || u >= W || v >= H) continue; const j = v * W + u, q = Math.fround(d + step(i, j, k)); if (q < D[j]) { D[j] = q; own[j] = own[i]; hp.push(q, j); } } }
    const E = new Map(), n = S.length;
    for (let y = 0; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; for (const k of [0, 2, 4, 6]) { const j = i + DY[k] * W + DX[k], a = own[i], b = own[j]; if (a === b) continue; const q = D[i] + D[j] + step(i, j, k), key = a < b ? a * n + b : b * n + a; const e = E.get(key); if (e === undefined || q < e) E.set(key, q); } }
    const edges = [...E].map(([k, q]) => ({ a: (k / n) | 0, b: k % n, q })).sort((p, r) => p.q - r.q || p.a - r.a || p.b - r.b);
    const unit = edges[Math.floor(edges.length * 0.12)].q, nbr = S.map(() => []), up = S.map((_, i) => i), find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (const e of edges) { const v = Math.max(1, e.q / unit), a = find(e.a), b = find(e.b); if (v > 6.5 && a === b) continue; if (a !== b) up[a] = b; const cst = Math.round(Math.min(10, v) * 100) / 100; nbr[e.a].push([e.b, cst]); nbr[e.b].push([e.a, cst]); }

    // what each place can see and touch
    const lab = {}; for (const f of F) if (f.cells) { const l = (lab[f.kind] = lab[f.kind] || new Int32Array(N).fill(-1)); for (const i of f.cells) l[i] = f.id; }
    const rId = new Int32Array(N).fill(-1); for (const r of rivers) for (const i of r.cells) rId[i] = r.f.id;
    const near = (l, x, y, R) => { let b = -1, bd = R * R + 0.1; for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const d = u * u + v * v, X = x + u, Y = y + v; if (d < bd && X >= 0 && Y >= 0 && X < W && Y < H && l[Y * W + X] >= 0) { bd = d; b = l[Y * W + X]; } } return b; };
    const pts = F.filter(f => f.kind === 'peak' || f.kind === 'cape');
    return S.map((i, id) => {
      const x = i % W, y = (i / W) | 0, coastal = landD[i] <= 3.2, t = temp[i], m = moist[i], fs = []; const riv = near(rId, x, y, 4); if (riv >= 0) fs.push(riv);
      for (const [k, R] of [['lake', 5], ['bay', coastal ? 5 : 0], ['marsh', 2], ['mountain', 5], ['forest', 1], ['desert', 1], ['plain', 0], ['island', 0]]) if (lab[k]) { const f = near(lab[k], x, y, R); if (f >= 0) fs.push(f); }
      for (const f of pts) if (Math.hypot(f.x - x, f.y - y) < (f.kind === 'peak' ? 11 : 7)) fs.push(f.id);
      const b = biome[i], R = riv >= 0 ? F[riv] : null;
      const traits = pickTraits(compass(x, y).map(q => [q[0], q[1] * 0.5]).concat([['cold', (0.33 - t) * 4], ['warm', (t - 0.7) * 4], ['wet', b === B.marsh ? 0.6 : (m - 0.72) * 2.6], ['dry', (0.26 - m) * 3.4], ['high', (elev[i] - 0.2) * 4], ['stony', (slopeS[i] - 0.014) * 40], ['windy', coastal && (x - W / 2) * c.windE < -70 ? 0.35 : 0], ['green', m > 0.5 && t > 0.42 && (b === B['temperate forest'] || b === B.rainforest || b === B.grassland) ? 0.3 : 0], ['black', b === B.taiga ? 0.3 : 0], ['red', b === B.desert || (b === B.scrub && m < 0.3) ? 0.35 : 0], ['white', b === B.tundra || b === B.ice ? 0.4 : 0], ['salt', coastal && riv < 0 && m < 0.4 ? 0.35 : 0], ['deep', R && R.size > 0.55 ? 0.3 : 0], ['fast', R && R.traits.includes('fast') ? 0.3 : 0]]), 3);
      return { id, x, y, hab: Math.round(hab[i] * 1000) / 1000, coastal, river: riv >= 0 ? riv : null, features: fs, traits, nbr: nbr[id].sort((p, q) => p[1] - q[1]) };
    });
  }

  // ---------------------------------------------------------------- paint
  const THEMES = {
    light: { land: [227, 231, 225], sea: [185, 203, 208], deep: [-13, -9, -7], shoal: [9, 7, 6], shore: [138, 160, 167], lake: [190, 207, 212], lit: 15, dark: 47, occ: 60, rise: 5, snow: [245, 247, 248], tint: 1, line: -5, cool: [0.96, 1, 1.05] },
    dark: { land: [36, 43, 47], sea: [18, 25, 30], deep: [-6, -7, -8], shoal: [4, 6, 7], shore: [66, 82, 90], lake: [22, 32, 39], lit: 26, dark: 17, occ: 26, rise: 5, snow: [74, 84, 91], tint: 0.55, line: 4, cool: [0.95, 1, 1.05] }
  };
  const TINT = { ice: [3, 4, 5], alpine: [0, 0, 1], tundra: [1, 2, 3], taiga: [-12, -5, -7], 'temperate forest': [-10, -1, -10], rainforest: [-13, -1, -10], grassland: [-3, 1, -7], steppe: [2, 0, -7], savanna: [3, 0, -11], desert: [6, 1, -9], marsh: [-12, -5, -3], scrub: [5, -1, -9] };

  function upsample(a, s) { // cubic B-spline, separable; grid point i lands at pixel i * s
    const PW = W * s, PH = H * s, mid = new Float32Array(PW * H), out = new Float32Array(PW * PH);
    const wts = (f) => { const g = 1 - f; return [g * g * g / 6, (3 * f * f * f - 6 * f * f + 4) / 6, (3 * g * g * g - 6 * g * g + 4) / 6, f * f * f / 6]; };
    for (let x = 0; x < PW; x++) {
      const p = (x + 0.5) / s, X = Math.floor(p), [a0, a1, a2, a3] = wts(p - X), i0 = Math.max(0, X - 1), i1 = X, i2 = Math.min(W - 1, X + 1), i3 = Math.min(W - 1, X + 2);
      for (let y = 0; y < H; y++) { const o = y * W; mid[y * PW + x] = a[o + i0] * a0 + a[o + i1] * a1 + a[o + i2] * a2 + a[o + i3] * a3; }
    }
    for (let y = 0; y < PH; y++) {
      const p = (y + 0.5) / s, Y = Math.floor(p), [a0, a1, a2, a3] = wts(p - Y), i0 = Math.max(0, Y - 1) * PW, i1 = Y * PW, i2 = Math.min(H - 1, Y + 1) * PW, i3 = Math.min(H - 1, Y + 2) * PW, o = y * PW;
      for (let x = 0; x < PW; x++) out[o + x] = mid[i0 + x] * a0 + mid[i1 + x] * a1 + mid[i2 + x] * a2 + mid[i3 + x] * a3;
    }
    return out;
  }

  function paint(world, opt) {
    const s = Math.max(1, Math.round((opt && opt.scale) || 1)), th = THEMES[(opt && opt.theme) || 'light'] || THEMES.light;
    const PW = W * s, PH = H * s, out = new Uint8ClampedArray(PW * PH * 4), { elev, water, biome } = world;
    const rng = SUB.rng('paint/' + world.seed), nz = makeNoise(rng), wave = new Float32Array(1024), gau = new Float32Array(256);
    for (let i = 0; i < 1024; i++) wave[i] = Math.cos(i / 1024 * 2 * Math.PI); for (let i = 0; i < 256; i++) gau[i] = Math.pow(1 - i / 256, 3);
    const jx = new Float32Array(4096), jy = new Float32Array(4096), jp = new Float32Array(4096); for (let i = 0; i < 4096; i++) { jx[i] = rng.next(); jy[i] = rng.next(); jp[i] = rng.next() * 1024; }

    // grid fields
    const lnd = new Float32Array(N), lak = new Float32Array(N), hgt = new Float32Array(N), dep = new Float32Array(N), tr = new Float32Array(N), tg = new Float32Array(N), tb = new Float32Array(N), ice = new Float32Array(N);
    for (let i = 0; i < N; i++) { if (water[i] !== 1) { lnd[i] = 1; hgt[i] = Math.max(0, elev[i]); const t = TINT[BIOMES[biome[i]]]; if (t) { tr[i] = t[0]; tg[i] = t[1]; tb[i] = t[2]; } if (biome[i] === B.ice) ice[i] = 1; } else dep[i] = -elev[i]; if (water[i] === 2) lak[i] = 1; }
    const soft = blur(hgt, W, H, 1, 1), wide = blur(hgt, W, H, 4, 2), occ = new Float32Array(N), sharp = new Float32Array(N);
    for (let i = 0; i < N; i++) { sharp[i] = hgt[i] + 0.7 * (hgt[i] - soft[i]); occ[i] = hgt[i] - wide[i]; }
    // land tints reach under the shoreline so coasts do not grey out
    const cover = blur(lnd, W, H, 3, 2); const spread = a => { const b = blur(a, W, H, 3, 2); for (let i = 0; i < N; i++) b[i] /= Math.max(0.02, cover[i]); return b; };
    const up = a => upsample(a, s), Z = up(sharp), M = up(lnd), K = up(lak), D = up(blur(dep, W, H, 2, 2)), O = up(occ), Tr = up(spread(tr)), Tg = up(spread(tg)), Tb = up(spread(tb)), Ic = up(blur(ice, W, H, 1, 1));

    // fine relief: small gullies running down the slope, laid over the eroded grid
    const inv = 1 / s;
    if (s > 1) {
      const F = new Float32Array(PW * PH), G2 = 0.0016, slopeAt = Math.max(1, s);
      for (let y = slopeAt; y < PH - slopeAt; y++) for (let x = slopeAt; x < PW - slopeAt; x++) {
        const o = y * PW + x; if (M[o] < 0.4 || K[o] > 0.6) continue;
        const gx = (Z[o + slopeAt] - Z[o - slopeAt]) * 0.5, gy = (Z[o + slopeAt * PW] - Z[o - slopeAt * PW]) * 0.5, g = Math.sqrt(gx * gx + gy * gy);
        if (g < G2) continue;
        const cx = -gy / g, cy = gx / g, amp = Math.min(0.022, (g - G2) * 0.42); let v = 0;
        for (let oct = 0; oct < 2; oct++) {
          const q = oct ? 0.95 : 0.46, fr = oct ? 1024 * 1.05 : 1024 * 0.95, px = x * inv * q + oct * 31, py = y * inv * q + oct * 17, ix = Math.floor(px), iy = Math.floor(py), ux = px - ix, uy = py - iy; let a = 0;
          for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
            const h = ((ix + i) * 71 + (iy + j) * 1657) & 4095, dx = i + jx[h] - ux, dy = j + jy[h] - uy, r2 = dx * dx + dy * dy; if (r2 >= 1.2) continue;
            a += gau[(r2 * 213) | 0] * wave[((dx * cx + dy * cy) * fr + jp[h] + 16384) & 1023];
          }
          v += oct ? a * 0.42 : a;
        }
        F[o] = v * amp;
      }
      for (let i = 0; i < F.length; i++) Z[i] += F[i];
    }

    const LV = [0.085, 0.17, 0.28, 0.41, 0.55, 0.7], sx = th.sea, ld = th.land, kz = 15 * s;
    let dn = 12345;
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
      const o = y * PW + x, q = o * 4; let r, g, b, m = M[o];
      dn = (Math.imul(dn, 1103515245) + 12345) | 0; const grain = ((dn >>> 16) & 255) / 255 - 0.5;
      if (m > 0.12 && m < 0.88) { const X = x * inv, Y = y * inv; m += 0.17 * nz(X * 0.85, Y * 0.85) + 0.1 * nz(X * 2.1, Y * 2.1 + 40); }
      const cov = clamp((m - 0.5) * s * 1.35 + 0.5, 0, 1);
      if (cov < 1) { // sea: stepped shelves with a hairline on each step
        const X = x * inv, Y = y * inv, d = D[o] + (D[o] > 0.02 ? 0.02 * nz(X / 9, Y / 9 + 80) : 0); let k = 0, ln = 0;
        for (let i = 0; i < 6; i++) { const e = (d - LV[i]) * s * 26; k += clamp(e + 0.5, 0, 1); const a = Math.abs(e); if (a < 1.1) ln = 1 - a / 1.1; }
        const f = k / 6, sh = (1 - f) * (1 - f); r = sx[0] + th.deep[0] * f + th.shoal[0] * sh + th.line * ln; g = sx[1] + th.deep[1] * f + th.shoal[1] * sh + th.line * ln * 0.8; b = sx[2] + th.deep[2] * f + th.shoal[2] * sh + th.line * ln * 0.7;
      } else { r = g = b = 0; }
      if (cov > 0) {
        const xl = x > 0 ? o - 1 : o, xr = x < PW - 1 ? o + 1 : o, yu = y > 0 ? o - PW : o, yd = y < PH - 1 ? o + PW : o;
        const gx = (Z[xr] - Z[xl]) * 0.5 * kz, gy = (Z[yd] - Z[yu]) * 0.5 * kz, l = 1 / Math.sqrt(1 + gx * gx + gy * gy);
        // main light from the north-west, a weak fill from the west
        let h = ((0.5 * gx + 0.5 * gy + 0.7071) * l - 0.7071) * 0.8 + ((0.6 * gx + 0.8) * l - 0.8) * 0.2; h = h > 0 ? h / 0.29 : h / 1.0;
        const lit = h > 0 ? th.lit * Math.min(1, h) : th.dark * Math.max(-1, h) * (1 + 0.25 * h);
        const ao = clamp(O[o] * th.occ * 1.3, -th.occ * 0.16, th.occ * 0.09), z = Z[o], v = lit + ao + th.rise * Math.min(1, z * 2);
        let R = ld[0] + Tr[o] * th.tint + v * (v < 0 ? th.cool[2] : 1), Gc = ld[1] + Tg[o] * th.tint + v, Bc = ld[2] + Tb[o] * th.tint + v * (v < 0 ? th.cool[0] : 1);
        const sn = clamp(Ic[o] * 1.2 + (h > 0 ? 0.15 : -0.15) * Ic[o], 0, 1) * 0.6; if (sn > 0) { R += (th.snow[0] + lit * 0.9 - R) * sn; Gc += (th.snow[1] + lit * 0.85 - Gc) * sn; Bc += (th.snow[2] + lit * 0.7 - Bc) * sn; }
        let k = K[o]; if (k > 0.05) { if (k < 0.95) k += 0.1 * nz(x * inv, y * inv + 9); const c = clamp((k - 0.5) * s * 1.35 + 0.5, 0, 1), e = Math.max(0, 1 - Math.abs(k - 0.5) * 4.2) * 0.45; R += (th.lake[0] - R) * c; Gc += (th.lake[1] - Gc) * c; Bc += (th.lake[2] - Bc) * c; R += (th.shore[0] - R) * e; Gc += (th.shore[1] - Gc) * e; Bc += (th.shore[2] - Bc) * e; }
        r += (R - r) * cov; g += (Gc - g) * cov; b += (Bc - b) * cov;
      }
      const e = Math.max(0, 1 - Math.abs(m - 0.47) * (s > 1 ? 5 : 3)) * (s > 1 ? 0.62 : 0.4); if (e > 0) { r += (th.shore[0] - r) * e; g += (th.shore[1] - g) * e; b += (th.shore[2] - b) * e; }
      out[q] = r + grain; out[q + 1] = g + grain; out[q + 2] = b + grain; out[q + 3] = 255;
    }
    return { width: PW, height: PH, data: out };
  }

  SUB.terrain = { generate, paint };
  if (typeof module !== 'undefined') module.exports = SUB;
})(typeof globalThis !== 'undefined' ? globalThis : self);

// node test/debug-map.js outDir scale theme overlay(0/1) seed... : writes PNGs for looking at.
require('../src/core.js'); require('../src/terrain.js');
const zlib = require('zlib'), fs = require('fs'), path = require('path');
function png({ width: w, height: h, data }) {
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) raw[y * (w * 3 + 1) + 1 + x * 3 + k] = data[(y * w + x) * 4 + k];
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8 + b.length); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(zlib.crc32(b) >>> 0, 4 + b.length); return o; };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 3 })), chunk('IEND', Buffer.alloc(0))]);
}
const COL = { mountain: [150, 90, 50], peak: [200, 30, 30], lake: [40, 90, 200], bay: [60, 60, 200], island: [160, 40, 160], cape: [230, 120, 0], forest: [40, 140, 50], marsh: [0, 150, 140], desert: [210, 170, 40], plain: [130, 170, 90] };
function overlay(img, w, s, full) {
  const { width: W, height: H, data: d } = img;
  const px = (x, y, c, a) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return; const o = (y * W + x) * 4; for (let k = 0; k < 3; k++) d[o + k] = d[o + k] * (1 - a) + c[k] * a; };
  const line = (a, b, r, c, al) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * s * 2) + 1, seen = new Set(); for (let i = 0; i <= n; i++) { const X = (a[0] + (b[0] - a[0]) * i / n) * s, Y = (a[1] + (b[1] - a[1]) * i / n) * s; for (let v = -Math.ceil(r); v <= r; v++) for (let u = -Math.ceil(r); u <= r; u++) if (u * u + v * v <= r * r + 0.3) { const k = Math.round(Y + v) * W + Math.round(X + u); if (!seen.has(k)) { seen.add(k); px(X + u, Y + v, c, al); } } } };
  const disc = (x, y, r, c, a = 1) => { for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (u * u + v * v <= r * r) px(x * s + u, y * s + v, c, a); };
  if (full) {
    for (const f of w.features) if (f.cells && f.kind !== 'island') { const set = new Set(f.cells); for (const i of f.cells) { const x = i % w.w, y = (i / w.w) | 0, edge = [1, -1, w.w, -w.w].some(q => !set.has(i + q)); for (let v = 0; v < s; v++) for (let u = 0; u < s; u++) px(x * s + u - s / 2, y * s + v - s / 2, COL[f.kind], edge ? 0.7 : 0.18); } }
    for (const q of w.sites) for (const [n, c] of q.nbr) if (n > q.id) { const b = w.sites[n], k = (c - 1) / 6; line([q.x, q.y], [b.x, b.y], 0, [40 + 200 * k, 150 - 130 * k, 60], 0.75); }
    for (const f of w.features) if (f.kind === 'mountain') for (let i = 1; i < f.path.length; i++) line(f.path[i - 1], f.path[i], 1, [110, 40, 10], 1);
  }
  for (const f of w.features) if (f.kind === 'river') for (let i = 1; i < f.path.length; i++) line(f.path[i - 1], f.path[i], Math.max(0.3, f.width[i] * s / 2 - 0.3), full ? [20, 70, 170] : [110, 150, 165], 0.95);
  if (full) { for (const q of w.sites) disc(q.x, q.y, 2, q.coastal ? [0, 0, 0] : [90, 0, 90]); for (const f of w.features) if (f.kind !== 'river' && f.kind !== 'mountain') disc(f.x, f.y, 4, COL[f.kind]); }
}
module.exports = { png, overlay };
if (require.main === module) {
  const [dir, sc, theme, ov, ...seeds] = process.argv.slice(2), s = +sc; fs.mkdirSync(dir, { recursive: true });
  for (const seed of seeds) {
    let t = performance.now(); const w = SUB.terrain.generate(seed), g = performance.now() - t; t = performance.now(); const img = SUB.terrain.paint(w, { theme, scale: s }), p = performance.now() - t;
    if (+ov) overlay(img, w, s, +ov === 2);
    fs.writeFileSync(path.join(dir, `${seed}-${theme}-${s}-${ov}.png`), png(img));
    const k = {}; for (const f of w.features) k[f.kind] = (k[f.kind] || 0) + 1;
    console.log(seed, 'gen', g | 0, 'paint', p | 0, 'land', (w.water.filter(v => v === 0).length / 1440 | 0) + '%', 'sites', w.sites.length, 'feat', w.features.length, JSON.stringify(k), JSON.stringify(SUB.terrain.generate.timings));
  }
}

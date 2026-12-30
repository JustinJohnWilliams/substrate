(function () {
  'use strict';
  const SUB = globalThis.SUB, $ = s => document.querySelector(s), DPR = () => Math.min(2, devicePixelRatio || 1);
  const DEFAULT_SEED = 'marl';
  const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; for (const k of kids) if (k != null) n.append(k); return n; };
  const cap = s => s ? s.replace(/\p{L}/u, c => c.toUpperCase()) : s;
  const S = { year: 6000, mode: 'spoken', tab: 'finds', playing: false, sel: null, lang: null, concept: 'river', view: { k: 1, x: 0, y: 0 } };
  let W, H, relief = {}, siteOf, byKey, hist, world, labels = [], css = {}, langById, job = 0;

  // ---------- colour ----------
  function oklch(l, c, h) {
    const a = c * Math.cos(h * Math.PI / 180), b = c * Math.sin(h * Math.PI / 180);
    const L = (l + .3963377774 * a + .2158037573 * b) ** 3, M = (l - .1055613458 * a - .0638541728 * b) ** 3, Z = (l - .0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * L - 3.3077115913 * M + .2309699292 * Z, -1.2684380046 * L + 2.6097574011 * M - .3413193965 * Z, -.0041960863 * L - .7034186147 * M + 1.707614701 * Z]
      .map(v => { v = Math.min(1, Math.max(0, v)); return Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)); });
  }
  const rgb = a => `rgb(${a[0]},${a[1]},${a[2]})`;
  function readCss() {
    const c = getComputedStyle(document.documentElement);
    for (const k of ['paper', 'sheet', 'ink', 'soft', 'rule', 'sea', 'halo', 'names', 'ui']) css[k] = c.getPropertyValue('--' + k).trim();
    for (const k of ['band-l', 'band-c', 'name-l', 'name-c']) css[k] = +c.getPropertyValue('--' + k);
    css.dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    if (hist) for (const l of hist.languages) {
      const j = (l.id % 3 - 1) * .045;
      l._band = oklch(css['band-l'] + j, css['band-c'], l.hue); l._ink = rgb(oklch(css['name-l'], css['name-c'], l.hue));
    }
  }

  // ---------- worker ----------
  function build(seed) {
    const me = ++job; stop();
    $('#load').hidden = false; progress(.05, 'Raising a continent'); $('#seed').value = seed;
    const src = [...document.querySelectorAll('script[data-sim]')].map(s => s.textContent).join('\n;') + `
      ;onmessage = e => { try {
        const seed = e.data, w = SUB.terrain.generate(seed); postMessage({ p: .3, m: 'Cutting the rivers' });
        const light = SUB.terrain.paint(w, { theme: 'light', scale: 3 }), dark = SUB.terrain.paint(w, { theme: 'dark', scale: 3 });
        postMessage({ p: .5, m: 'Settling the valleys' });
        // nearest settlement for every land pixel at 2x, with a wobble so that borders look walked and not ruled
        const X = w.w * 2, Y = w.h * 2, own = new Int16Array(X * Y).fill(-1), B = 14, bw = Math.ceil(w.w / B), bh = Math.ceil(w.h / B), bins = Array.from({ length: bw * bh }, () => []);
        for (const s of w.sites) bins[Math.floor(s.y / B) * bw + Math.floor(s.x / B)].push(s);
        for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) {
          if (w.water[(y >> 1) * w.w + (x >> 1)]) continue;
          const gx = x / 2 + 1.5 * Math.sin(y * .19 + x * .05) + .8 * Math.sin(y * .53 - x * .21), gy = y / 2 + 1.5 * Math.sin(x * .17 - y * .06) + .8 * Math.sin(x * .47 + y * .23);
          const cx = Math.floor(gx / B), cy = Math.floor(gy / B); let best = 26 * 26, id = -1;
          for (let j = Math.max(0, cy - 2); j <= Math.min(bh - 1, cy + 2); j++) for (let i = Math.max(0, cx - 2); i <= Math.min(bw - 1, cx + 2); i++)
            for (const s of bins[j * bw + i]) { const d = (s.x - gx) ** 2 + (s.y - gy) ** 2; if (d < best) { best = d; id = s.id; } }
          own[y * X + x] = id;
        }
        const h = SUB.history.simulate(w, seed, { years: 6000, step: 25, onProgress: f => postMessage({ p: .5 + .5 * (f > 1 ? f / 6000 : f), m: 'Letting people talk' }) });
        postMessage({ done: 1, w, h, light, dark, own });
      } catch (err) { postMessage({ err: String(err && err.stack || err) }); } }`;
    const wk = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    const fail = m => { progress(1, 'This world failed to form. Reload, or try another name.'); console.error(m); };
    wk.onerror = e => fail(e.message);
    wk.onmessage = ({ data: d }) => {
      if (me !== job) return wk.terminate();
      if (d.p) return progress(d.p, d.m);
      wk.terminate(); if (d.err) return fail(d.err);
      world = d.w; hist = d.h; siteOf = d.own;
      for (const t of ['light', 'dark']) { const c = relief[t] = document.createElement('canvas'); // Increase shelf and slope contrast once, before caching both relief plates.
        const pixels = d[t].data, dark = t === 'dark';
        for (let i = 0; i < pixels.length; i += 4) {
          const delta = dark ? (pixels[i+1] - 19) * .36 : (pixels[i+1] - 204) * .29 + 5;
          for (let j = i; j < i + 3; j++) pixels[j] = Math.max(0, Math.min(255, pixels[j] + delta));
        }
        c.width = d[t].width; c.height = d[t].height; c.getContext('2d').putImageData(new ImageData(d[t].data, d[t].width, d[t].height), 0, 0); c.sea = rgb(d[t].data); fadeEdge(c); }
      langById = new Map(hist.languages.map(l => [l.id, l])); byKey = new Map(hist.names.map(n => [n.target.type + n.target.id, n]));
      readCss(); order(); S.view = { k: 1, x: 0, y: 0 }; S.sel = S.lang = null; S.year = hist.years; S.tab = 'finds'; terrKey = '';
      const w0 = hist.wonders.find(w => w.kind === 'tautology' && w.target) || hist.wonders.find(w => w.target); S.sel = w0 ? byKey.get(w0.target.type + w0.target.id) || null : null;
      $('#load').hidden = true; resize(); panel(true); $('#guide').hidden = true; G.step = -1; if (!seen()) guide(true);
    };
    wk.postMessage(seed);
  }
  function fadeEdge(c) { const g = c.getContext('2d'), n = 70, clear = c.sea.replace('rgb', 'rgba').replace(')', ',0)');
    for (const [x0, y0, x1, y1, x, y, w, h] of [[0, 0, n, 0, 0, 0, n, c.height], [c.width, 0, c.width - n, 0, c.width - n, 0, n, c.height], [0, 0, 0, n, 0, 0, c.width, n], [0, c.height, 0, c.height - n, 0, c.height - n, c.width, n]]) { const q = g.createLinearGradient(x0, y0, x1, y1); q.addColorStop(0, c.sea); q.addColorStop(1, clear); g.fillStyle = q; g.fillRect(x, y, w, h); } }
  // Folded beds cut by a small fault, drawn at double resolution.
  function section() {
    const g = $('#load canvas').getContext('2d');
    g.clearRect(0, 0, 900, 280);
    for (const [left, right, shift] of [[0, 522, 0], [530, 900, 35]]) {
      for (let i = 0; i < 15; i++) {
        g.beginPath();
        for (let x = left; x <= right; x += 2) {
          const y = 82 + shift + 15*i + (48-i*2)*Math.sin(x*.011+i*.031) + 16*Math.sin(x*.021) + 3*Math.sin(x*.08+i*.2);
          g.lineTo(x - (y-140)*.22, y);
        }
        g.lineTo(right-31, 282); g.lineTo(left-31, 282); g.closePath();
        g.fillStyle = rgb(oklch(css['band-l'] - (i%3)*.055, .105, [178,208,245,302,350,78,115][i%7]));
        g.fill(); g.strokeStyle = css.paper; g.lineWidth = 2; g.stroke();
      }
    }
  }
  function progress(p, m) { $('#bar i').style.width = p * 100 + '%'; $('#loadmsg').textContent = m; }

  // ---------- territory ----------
  const terr = document.createElement('canvas'); let terrKey = '';
  const stepOf = y => Math.max(0, Math.min(hist.occ.length - 1, Math.round(y / hist.step)));
  function paintTerritory() {
    const st = stepOf(S.year), key = st + S.mode + css.dark; if (key === terrKey) return; terrKey = key;
    const X = world.w * 2, Y = world.h * 2; if (terr.width !== X) { terr.width = X; terr.height = Y; }
    const g = terr.getContext('2d'), im = g.createImageData(X, Y), px = new Uint32Array(im.data.buffer), occ = hist.occ[st], pop = hist.pop[st];
    const quiet = S.mode === 'named', n = world.sites.length, col = new Uint32Array(n), edge = new Uint32Array(n);
    for (let i = 0; i < n; i++) { const l = langById.get(occ[i]); if (!l) continue; const c = l._band, a = quiet ? 43 : 125 + pop[i] * .29;
      col[i] = (a << 24) | (c[2] << 16) | (c[1] << 8) | c[0]; const f = css.dark ? 1.45 : .55;
      edge[i] = ((quiet ? 110 : 235) << 24) | (Math.min(255, c[2] * f) << 16) | (Math.min(255, c[1] * f) << 8) | Math.min(255, c[0] * f); }
    for (let y = 0; y < Y; y++) for (let x = 0, p = y * X; x < X; x++, p++) {
      const s = siteOf[p]; if (s < 0 || occ[s] < 0) continue;
      const r = x + 1 < X ? siteOf[p + 1] : -1, d = y + 1 < Y ? siteOf[p + X] : -1;
      px[p] = (r >= 0 && occ[r] !== occ[s]) || (d >= 0 && occ[d] !== occ[s]) ? edge[s] : col[s];
    }
    g.putImageData(im, 0, 0);
  }

  // ---------- names ----------
  const layerOf = rec => rec && SUB.history.layerAt(rec, S.year);
  const alive = l => l && l.event !== 'forgotten';
  const coiner = rec => { let c = null; for (const l of rec.layers) { if (l.year > S.year) break; if (!c || l.event === 'renamed' || l.event === 'coined') c = l; } return c && langById.get(c.langId); };

  const holder = (rec, l) => { let h = null; for (const c of rec.carriers || []) if (c.year <= S.year) h = c; return langById.get(h ? h.langId : l.langId) || langById.get(l.langId); };

  // ---------- map ----------
  const map = $('#map'), M = map.getContext('2d'); let base = 1, dirty = true, towns = new Set();
  const tx = x => x * base * S.view.k + S.view.x, ty = y => y * base * S.view.k + S.view.y;
  function resize() {
    const r = map.getBoundingClientRect(), d = DPR(); W = r.width; H = r.height; map.width = W * d; map.height = H * d;
    if (world) { base = Math.min(W / world.w, H / world.h); if (S.view.k === 1) { S.view.x = (W - world.w * base) / 2; S.view.y = (H - world.h * base) / 2; } }
    dirty = true; strataBase = null; drawStrata();
  }
  const inLake = p => world.water[Math.min(world.h - 1, Math.round(p[1])) * world.w + Math.min(world.w - 1, Math.round(p[0]))] === 2;
  function draw() {
    if (!hist) return; dirty = false; paintTerritory();
    const d = DPR(), k = base * S.view.k; M.setTransform(d, 0, 0, d, 0, 0); M.fillStyle = relief[css.dark ? 'dark' : 'light'].sea; M.fillRect(0, 0, W, H);
    M.imageSmoothingEnabled = true; M.imageSmoothingQuality = 'high';
    const x0 = tx(0), y0 = ty(0), ww = world.w * k, hh = world.h * k;
    M.globalCompositeOperation = 'source-over'; M.drawImage(relief[css.dark ? 'dark' : 'light'], x0, y0, ww, hh);
    M.globalCompositeOperation = css.dark ? 'source-over' : 'multiply'; M.globalAlpha = css.dark ? .66 : 1; M.drawImage(terr, x0, y0, ww, hh);
    M.globalCompositeOperation = 'source-over'; M.globalAlpha = 1;
    // Registration marks in the open water.
    M.strokeStyle = css.ink; M.globalAlpha = .24; M.lineWidth = 1; M.beginPath();
    const pitch = 60 * k;
    if (pitch > 25) for (let x = x0 % pitch; x < W; x += pitch) for (let y = y0 % pitch; y < H; y += pitch) {
      const u = Math.round((x-x0)/k), v = Math.round((y-y0)/k);
      if (u >= 0 && u < world.w && v >= 0 && v < world.h && world.water[v*world.w+u] !== 1) continue;
      M.moveTo(x-3,y); M.lineTo(x+3,y); M.moveTo(x,y-3); M.lineTo(x,y+3);
    }
    M.stroke(); M.globalAlpha = 1;
    M.lineCap = M.lineJoin = 'round';
    for (const f of world.features) if (f.kind === 'river' && f.path) {
      const rec = byKey.get('feature' + f.id), c = S.mode === 'named' && rec && alive(layerOf(rec)) && coiner(rec);
      const sel = S.sel && S.sel === rec; M.strokeStyle = c ? c._ink : css.dark ? '#5b8296' : '#4d7b93';
      const wAt = i => Math.max(.7, (f.width ? f.width[i] : 1 + 2 * f.size) * .55 * Math.sqrt(S.view.k) * Math.max(1, base / 1.6)) + (sel ? 2.2 : 0);
      for (let i = 1; i < f.path.length; i++) { if (inLake(f.path[i - 1]) && inLake(f.path[i])) continue; M.lineWidth = wAt(i); M.beginPath(); M.moveTo(tx(f.path[i - 1][0]), ty(f.path[i - 1][1])); M.lineTo(tx(f.path[i][0]), ty(f.path[i][1])); M.stroke(); }
    }
    labels = []; const pop = hist.pop[stepOf(S.year)], occ = hist.occ[stepOf(S.year)];
    towns = new Set(world.sites.filter(s => occ[s.id] >= 0 && pop[s.id] > 25).sort((a, b) => pop[b.id] - pop[a.id]).slice(0, Math.round(Math.min(1, W * H / 7e5) * 55 * S.view.k ** 1.7)).map(s => s.id));
    M.fillStyle = M.strokeStyle = css.ink; M.lineWidth = 1;
    for (const id of towns) { const s = world.sites[id], q = 1 + pop[id] / 165; M.beginPath(); M.arc(tx(s.x), ty(s.y), q, 0, 7); M.strokeStyle = css.halo; M.lineWidth = 1.6; M.stroke(); M.fill(); M.strokeStyle = css.ink; M.lineWidth = 1; if (pop[id] > 235) { M.beginPath(); M.arc(tx(s.x), ty(s.y), q + 2.3, 0, 7); M.stroke(); } }
    if (S.sel) labelFor(S.sel, true);
    const items = hist.names.filter(r => r !== S.sel).map(r => {
      const f = r.target.type === 'site' ? null : world.features[r.target.id]; return { r, w: f ? (f.kind === 'river' ? .5 : .25) + f.size : towns.has(r.target.id) ? pop[r.target.id] / 255 - .12 : -1 }; }).filter(i => i.w > -1).sort((a, b) => b.w - a.w);
    const limit = Math.round(Math.min(1, W * H / 6e5 + .16) * 36 * S.view.k ** 1.6); let done = 0;
    for (const it of items) { if (done >= limit) break; if (labelFor(it.r, false)) done++; }
    for (const e of hist.events) { const age = S.year - e.year; if (age < 0 || age > 150 || e.x == null) continue;
      M.globalAlpha = 1 - age / 160; M.strokeStyle = css.ink; M.lineWidth = 1; M.beginPath(); M.arc(tx(e.x), ty(e.y), 5 + age / 9, 0, 7); M.stroke(); M.globalAlpha = 1; }
    if (S.sel && S.sel.target.type === 'site') { const s = world.sites[S.sel.target.id]; M.lineWidth = 2; M.strokeStyle = css.ink; M.beginPath(); M.arc(tx(s.x), ty(s.y), 9, 0, 7); M.stroke(); }
    $('#year b').textContent = S.year; const n = new Set([...occ].filter(v => v >= 0)).size; $('#year span').textContent = n === 1 ? 'one language' : n + ' languages';
    const ev = hist.events.filter(e => e.year <= S.year && e.year > S.year - 150).pop(); $('#news').hidden = !ev; if (ev) $('#news').textContent = `${ev.year}: ${ev.text}`;
  }
  function soften(pts, reach) { // letters follow the river's drift, not its every wriggle
    const out = [], step = 5, line = []; let carry = 0;
    for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], dx = pts[i][0] - ax, dy = pts[i][1] - ay, d = Math.hypot(dx, dy); let q = carry; for (; q < d; q += step) line.push([ax + dx * q / d, ay + dy * q / d]); carry = q - d; }
    line.push(pts[pts.length - 1]); const n = Math.round(reach / step);
    for (let i = 0; i < line.length; i++) { const k = Math.min(n, i, line.length - 1 - i); let x = 0, y = 0; for (let j = i - k; j <= i + k; j++) { x += line[j][0]; y += line[j][1]; } out.push([x / (2 * k + 1), y / (2 * k + 1)]); }
    return out.length > 1 ? out : pts;
  }
  const clash = b => labels.some(o => o.boxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]));
  function labelFor(rec, force) {
    const l = layerOf(rec); if (!alive(l)) return false;
    const site = rec.target.type === 'site', o = site ? world.sites[rec.target.id] : world.features[rec.target.id]; if (!o) return false;
    const t = cap(l.spelling), river = !site && o.kind === 'river' && o.path && o.path.length > 2, c = S.mode === 'named' ? coiner(rec) : null;
    let size = site ? 13 + hist.pop[stepOf(S.year)][o.id] / 60 : 14 + 7 * o.size; size *= Math.min(1.35, .92 + .1 * S.view.k); if (W < 600) size *= .88; size = Math.max(14, size); if (force) size += 4;
    M.font = `${site ? '' : 'italic '}${force ? 700 : 400} ${size}px ${css.names}`; M.textAlign = 'center'; M.textBaseline = 'alphabetic'; M.lineJoin = 'round';
    M.lineWidth = force ? 4 : 2.8; M.strokeStyle = css.halo; M.fillStyle = c ? c._ink : css.ink;
    const put = (s, x, y, a) => { M.save(); M.translate(x, y); M.rotate(a); M.strokeText(s, 0, 0); M.fillText(s, 0, 0); M.restore(); };
    if (river) {
      const pts = soften(o.path.map(p => [tx(p[0]), ty(p[1])]), size * 2.2), cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const total = cum[cum.length - 1], sp = size * .09, chars = [...t], ws = chars.map(ch => M.measureText(ch).width + sp), len = ws.reduce((a, b) => a + b, 0);
      if (total > len * 1.15) {
        const at = s => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const f = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return [pts[i - 1][0] + f * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + f * (pts[i][1] - pts[i - 1][1])]; };
        let best = null; // the straightest visible reach of the river that is long enough to hold the name
        for (let s = 0; s + len <= total; s += Math.max(6, (total - len) / 14)) {
          const a = at(s), m = at(s + len / 2), b = at(s + len); if (Math.min(a[0], b[0]) < 4 || Math.max(a[0], b[0]) > W - 4 || Math.min(a[1], b[1]) < 14 || Math.max(a[1], b[1]) > H - 6) continue;
          const q = Math.hypot(b[0] - a[0], b[1] - a[1]) / len - .5 * Math.hypot(m[0] - (a[0] + b[0]) / 2, m[1] - (a[1] + b[1]) / 2) / len; if (!best || q > best.q) best = { q, s, flip: b[0] < a[0] };
        }
        if (best && best.q > .91) {
          const g = [], boxes = []; let s = 0;
          for (let i = 0; i < chars.length; i++) { const mid = s + ws[i] / 2, pos = best.flip ? best.s + len - mid : best.s + mid, r = Math.max(6, size * .7), a = at(Math.max(0, pos - r)), b = at(Math.min(total, pos + r));
            let ang = Math.atan2(b[1] - a[1], b[0] - a[0]); if (best.flip) ang += Math.PI; const p = at(pos), off = force ? 7 : 4; const x = p[0] + Math.sin(ang) * off, y = p[1] - Math.cos(ang) * off;
            g.push([chars[i], x, y, ang]); boxes.push([x - size * .4, y - size * .8, x + size * .4, y + size * .25]); s += ws[i]; }
          if (!force && boxes.some(clash)) return false; const f = M.fillStyle;
          for (const q of g) { M.save(); M.translate(q[1], q[2]); M.rotate(q[3]); M.strokeText(q[0], 0, 0); M.restore(); } M.fillStyle = f; for (const q of g) { M.save(); M.translate(q[1], q[2]); M.rotate(q[3]); M.fillText(q[0], 0, 0); M.restore(); }
          labels.push({ rec, boxes }); return true;
        }
      }
      if (!force && total < 60) return false;
    }
    const w = M.measureText(t).width, mid = river ? o.path[o.path.length >> 1] : [o.x, o.y], x = tx(mid[0]), y = ty(mid[1]) + (site ? -7 : size * .3), b = [x - w / 2 - 3, y - size * .85, x + w / 2 + 3, y + size * .28];
    if (b[2] < 0 || b[0] > W || b[3] < 0 || b[1] > H || (!force && (b[0] < 2 || b[2] > W - 2 || clash(b)))) return false;
    put(t, x, y, 0); labels.push({ rec, boxes: [b] }); return true;
  }
  function pick(x, y) {
    for (const l of labels) if (l.boxes.some(b => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3])) return { rec: l.rec };
    const gx = (x - S.view.x) / base / S.view.k, gy = (y - S.view.y) / base / S.view.k; let best = 9, rec = null;
    for (const s of world.sites) { const r = byKey.get('site' + s.id), d = Math.hypot(tx(s.x) - x, ty(s.y) - y); if (d < best && alive(layerOf(r)) && towns.has(s.id)) { best = d; rec = r; } }
    if (rec) return { rec };
    for (const f of world.features) if (f.kind === 'river' && f.path) { const r = byKey.get('feature' + f.id); if (!alive(layerOf(r))) continue; for (const p of f.path) { const d = Math.hypot(tx(p[0]) - x, ty(p[1]) - y); if (d < best) { best = d; rec = r; } } }
    if (rec) return { rec };
    const X = Math.round(gx * 2), Y = Math.round(gy * 2); if (X < 0 || Y < 0 || X >= world.w * 2 || Y >= world.h * 2) return {};
    const s = siteOf[Y * world.w * 2 + X]; return s >= 0 ? { lang: langById.get(hist.occ[stepOf(S.year)][s]) } : {};
  }

  // ---------- strata: every language's extent through time, stacked by kinship ----------
  let strataBase = null, stack = [];
  function order() { const kids = new Map(); for (const l of hist.languages) { const k = l.parentId == null ? -1 : l.parentId; if (!kids.has(k)) kids.set(k, []); kids.get(k).push(l); }
    stack = []; (function go(id) { const c = (kids.get(id) || []).sort((a, b) => b.born - a.born); c.forEach((l, i) => { if (i % 2) go(l.id); stack.push(l); if (!(i % 2)) go(l.id); }); })(-1);
    const n = hist.occ.length; for (const l of hist.languages) l._n = new Uint16Array(n); hist.occ.forEach((o, t) => { for (const v of o) if (v >= 0) langById.get(v)._n[t]++; }); }
  function drawStrata() {
    if (!hist) return; const c = $('#strata canvas'), r = $('#strata').getBoundingClientRect(), d = DPR(), w = r.width, h = r.height, n = hist.occ.length;
    if (!strataBase) { c.width = w * d; c.height = h * d; const b = strataBase = document.createElement('canvas'); b.width = c.width; b.height = c.height; const g = b.getContext('2d'); g.scale(d, d);
      const top = h - 21;
      g.strokeStyle = css.rule; g.lineWidth = 1; g.beginPath();
      for (let year = 0; year <= 6000; year += 100) {
        const x = Math.floor(year*w/6000)+.5;
        g.moveTo(x, top); g.lineTo(x, year%1000 === 0 ? 0 : top - (year%500 ? 3 : 8));
      }
      g.stroke(); let max = 1; const acc = new Float32Array(n); for (let t = 0; t < n; t++) { let s = 0; for (const l of hist.languages) s += l._n[t]; max = Math.max(max, s); }
      for (const l of stack) { g.beginPath(); const lo = Array.from(acc); for (let t = 0; t < n; t++) { const x = t / (n - 1) * w; g.lineTo(x, top - lo[t] / max * (top - 3)); acc[t] += l._n[t]; } for (let t = n - 1; t >= 0; t--) g.lineTo(t / (n - 1) * w, top - acc[t] / max * (top - 3)); g.closePath(); g.fillStyle = rgb(l._band); g.fill(); g.strokeStyle = css.sheet; g.lineWidth = .8; g.stroke();
        let bt = 0; for (let t = 0; t < n; t++) if (l._n[t] > l._n[bt]) bt = t; const bh = l._n[bt] / max * (top - 3); g.font = `italic ${Math.min(17, 11 + bh / 4)}px ${css.names}`; const nm = cap(l.spelling || l.name), tw = g.measureText(nm).width; let span = 0; for (let t = 0; t < n; t++) if (l._n[t] > l._n[bt] * .5) span++;
        if (bh > 13 && tw < span / n * w) { const x = Math.min(w - tw / 2 - 4, Math.max(tw / 2 + 4, bt / (n - 1) * w)); l._lab = [nm, x, top - (lo[bt] + l._n[bt] / 2) / max * (top - 3) + 5, g.font]; } else l._lab = null; }
      g.textAlign = 'center'; g.fillStyle = css.ink; const put = []; for (const l of stack.slice().sort((a, b) => b.peak - a.peak)) if (l._lab) { g.font = l._lab[3]; const hw = g.measureText(l._lab[0]).width / 2, bx = [l._lab[1] - hw, l._lab[2] - 13, l._lab[1] + hw, l._lab[2] + 3]; if (put.some(q => bx[0] < q[2] && bx[2] > q[0] && bx[1] < q[3] && bx[3] > q[1])) continue; put.push(bx); g.strokeStyle = css.halo; g.lineWidth = 3; g.strokeText(l._lab[0], l._lab[1], l._lab[2]); g.fillText(l._lab[0], l._lab[1], l._lab[2]); }
      g.font = `14px ${css.ui}`; g.fillStyle = css.soft; for (let y = 0; y <= 6000; y += w < 500 ? 2000 : 1000) { g.textAlign = y === 0 ? 'left' : y === 6000 ? 'right' : 'center'; g.fillText(y === 0 ? 'Year 0' : y, y / hist.years * w, h - 3); } }
    const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.drawImage(strataBase, 0, 0); g.scale(d, d);
    const x = Math.min(w - 1, Math.max(1, S.year / hist.years * w)); g.fillStyle = css.ink; g.fillRect(x - 1, 0, 2, h - 19);
    g.beginPath(); g.moveTo(x-6,0); g.lineTo(x+6,0); g.lineTo(x,8); g.fill(); $('#scrub').value = S.year;
  }

  // ---------- voice ----------
  const speaker = l => Object.assign({}, SUB.voice.speakerFor(l.langId), stressOpt(l)), stressOpt = l => { const L = langById.get(l.langId); try { return { stress: SUB.lang.stressIndex(L, l.form) }; } catch (e) { return {}; } };
  async function say(list, onStart) { SUB.voice.stop(); try { await SUB.voice.sequence(list.map(l => ({ form: l.form, opts: speaker(l) })), { gap: .32, onStart }); } catch (e) { console.error(e); } }
  function sayBtn(l) { const b = el('button', 'say'); b.setAttribute('aria-label', 'Hear ' + (l.spelling || SUB.lang.spell(l.form))); b.onclick = async () => { b.classList.add('on'); await say([l]); b.classList.remove('on'); }; return b; }

  // ---------- panel ----------
  const kindName = r => r.target.type === 'site' ? 'settlement' : { mountain: 'mountain range', peak: 'mountain' }[world.features[r.target.id].kind] || world.features[r.target.id].kind;
  function rock(canvas, lang) { // each language gets its own rock: a hatch from the survey geologist's key
    const r = canvas.parentNode.getBoundingClientRect(), d = DPR(), w = r.width, h = r.height; canvas.width = w * d; canvas.height = h * d; const g = canvas.getContext('2d'); g.scale(d, d); g.fillStyle = rgb(lang._band); g.fillRect(0, 0, w, h);
    g.strokeStyle = g.fillStyle = css.ink; g.globalAlpha = .32; g.lineWidth = 1; const R = SUB.rng('rock' + lang.id), type = lang.id % 6; g.beginPath();
    if (type === 0) for (let y = 6; y < h; y += 9) { g.moveTo(0, y); g.lineTo(w, y); for (let x = (y / 9 | 0) % 2 ? 8 : 20; x < w; x += 24) { g.moveTo(x, y); g.lineTo(x, y + 9); } }
    if (type === 1) for (let i = 0; i < w * h / 55; i++) { const x = R.range(2, w - 2), y = R.range(2, h - 2); g.moveTo(x, y); g.arc(x, y, .7, 0, 7); }
    if (type === 2) for (let y = 5; y < h; y += 7) for (let x = R.range(-9, 0); x < w; x += R.range(14, 22)) { g.moveTo(x, y); g.lineTo(x + 9, y); }
    if (type === 3) for (let i = 0; i < w * h / 170; i++) { const x = R.range(4, w - 4), y = R.range(4, h - 4), q = R.range(1.5, 4); g.moveTo(x + q, y); g.ellipse(x, y, q, q * .65, 0, 0, 7); }
    if (type === 4) for (let i = 0; i < w * h / 120; i++) { const x = R.range(3, w - 3), y = R.range(3, h - 3); g.moveTo(x - 3, y + 2); g.lineTo(x, y - 2); g.lineTo(x + 3, y + 2); }
    if (type === 5) for (let y = 4; y < h + 6; y += 8) { for (let x = 0; x <= w; x += 3) g[x ? 'lineTo' : 'moveTo'](x, y + 2 * Math.sin(x * .28 + y)); }
    g.stroke();
    // Inclined bedding planes and mineral grains underneath the cylindrical shading.
    for (let y = -10; y < h+12; y += R.range(3, 17)) {
      g.fillStyle = R.range(0,1) < .5 ? '#fff' : '#101828'; g.globalAlpha = R.range(.06,.22);
      g.beginPath(); g.moveTo(0,y); g.lineTo(w,y-9); g.lineTo(w,y-7); g.lineTo(0,y+R.range(1,6)); g.fill();
    }
    for (let i = 0; i < w*h/6; i++) {
      g.fillStyle = i%2 ? '#fff' : '#101828';
      g.fillRect(R.range(0,w),R.range(0,h),R.range(.4,2),1);
    }
    g.globalAlpha = 1; const s = g.createLinearGradient(0, 0, w, 0); s.addColorStop(0, 'rgba(0,0,0,.3)'); s.addColorStop(.3, 'rgba(255,255,255,.2)'); s.addColorStop(1, 'rgba(0,0,0,.36)'); g.fillStyle = s; g.fillRect(0, 0, w, h);
  }
  function panel(top) {
    if (!hist) return; for (const b of $('#tabs').children) b.setAttribute('aria-selected', b.dataset.t === S.tab);
    const B = $('#body'), keep = B.scrollTop; B.replaceChildren(); ({ finds, name: nameTab, lang: langTab })[S.tab](B); B.scrollTop = top ? 0 : keep;
  }
  function finds(B) {
    B.append(el('h2', '', 'What this world made'), el('p', 'soft', 'Nobody wrote these. The simulation ran, and then a search went through its records for anything a linguist would run down the hall to show someone.'));
    for (const w of hist.wonders.slice(0, 24)) { const b = el('button', 'find', el('b', '', w.title), el('span', 'soft', w.text)); b.onclick = () => { S.year = Math.min(hist.years, Math.max(0, Math.round(w.year / 25) * 25)); const r = w.target && byKey.get(w.target.type + w.target.id); if (r) select(r); else { sync(); } }; B.append(b); }
  }
  function nameTab(B) {
    const rec = S.sel; if (!rec) return B.append(el('p', 'soft', 'Click any name on the map to see where it came from.'));
    const L = rec.layers, now = layerOf(rec) || L[0], shown = now.event === 'forgotten' ? L[Math.max(0, L.indexOf(now) - 1)] : now;
    B.append(el('h2', '', cap(shown.spelling)), el('p', 'soft', `${cap(kindName(rec))}, year ${S.year}. ${now.event === 'forgotten' ? 'Nobody is left who uses this name.' : 'Said '}`, now.event === 'forgotten' ? null : el('span', 'ipa', `[${shown.ipa}]`), now.event === 'forgotten' ? null : ` by the ${cap(holder(rec, shown).name)}.`));
    const lit = literal(rec, now); if (lit) B.append(el('div', 'lit', el('span', 'soft', 'What the name is really made of'), el('b', '', lit)));
    const spoken = L.filter((l, i) => l.event !== 'forgotten' && l.year <= S.year && (!i || l.form.join() !== L[i - 1].form.join()));
    const all = el('button', 'btn', `Hear it change (${Math.min(12, spoken.length)} voices)`); all.onclick = () => { let list = spoken; if (list.length > 12) list = Array.from({ length: 12 }, (_, i) => spoken[Math.round(i * (spoken.length - 1) / 11)]);
      say(list, i => { S.year = Math.min(hist.years, Math.ceil(list[i].year / 25) * 25); dirty = true; drawStrata(); document.querySelectorAll('.lay').forEach(n => n.classList.toggle('now', +n.dataset.i === L.indexOf(list[i]))); const c = document.querySelector('.lay.now'); if (c) c.scrollIntoView({ block: 'nearest' }); }); };
    B.append(el('div', 'row', all));
    const groups = []; L.forEach((l, i) => { const g = groups[groups.length - 1]; if (g && g.id === l.langId) g.l.push(i); else groups.push({ id: l.langId, l: [i] }); }); groups.reverse();
    const core = el('div', 'core'), canv = [];
    groups.forEach((g, gi) => { const lang = langById.get(g.id), rk = el('div', 'rock' + (gi === groups.length - 1 ? ' last' : '')), c = el('canvas'); rk.append(c); canv.push([c, lang]);
      const who = el('button', 'who', cap(lang.name)); who.onclick = () => { S.lang = lang; S.tab = 'lang'; panel(true); }; const band = el('div', 'band', who);
      for (const i of g.l.slice().reverse()) { const l = L[i], row = el('div', 'lay' + (l === now ? ' now' : '')); row.dataset.i = i; const nm = el('span', 'nm', l.event === 'forgotten' ? '(silence)' : cap(l.spelling) + ' ', l.event === 'forgotten' ? null : el('small', '', `[${l.ipa}]`)); row.append(el('span', 'yr', String(l.year)), nm, l.event === 'forgotten' ? el('span') : sayBtn(l)); if (l.note) row.append(el('span', 'nt', l.note)); band.append(row); }
      core.append(rk, band); });
    B.append(core); requestAnimationFrame(() => canv.forEach(([c, l]) => c.isConnected && rock(c, l)));
  }
  function literal(rec, now) { // last layer up to now whose parts are on record, spelled out with the language each part came from
    let p = null; for (const l of rec.layers) { if (l.year > now.year) break; if (l.event === 'renamed' || l.event === 'coined') p = null; if (l.parts && l.parts.length) p = l.parts; } return p && p.map(q => q.concept).join(' + '); }
  function langTab(B) {
    const l = S.lang || langById.get(Array.from(hist.occ[stepOf(S.year)]).find(v => v >= 0)) || hist.languages[0]; S.lang = l;
    const line = []; for (let q = l; q; q = q.parentId == null ? null : langById.get(q.parentId)) line.unshift(q);
    const p = el('p', 'soft'); line.forEach((q, i) => { if (i) p.append(' › '); const b = el('button', '', cap(q.name)); b.style.textDecoration = 'underline'; b.onclick = () => { S.lang = q; panel(true); }; p.append(b); });
    B.append(el('h2', '', cap(l.name)), p, el('p', '', `Spoken from year ${l.born} ${l.died == null ? 'to the present day' : 'until ' + l.died}. At its height it covered ${l.peak} settlements.`));
    const concepts = Object.keys(l.words), use = concepts.includes(S.concept) ? S.concept : concepts[0]; const sel = el('select'); sel.id = 'concept'; sel.setAttribute('aria-label', 'Word to compare'); for (const c of concepts) { const o = el('option', '', c); o.selected = c === use; sel.append(o); } sel.onchange = () => { S.concept = sel.value; panel(); };
    const at = Math.min(S.year, l.died == null ? hist.years : l.died), now = Math.max(at, l.born);
    B.append(el('h3', '', 'One word across the family'), el('p', '', 'The word for ', sel, ` in year ${now}`)); const tb = el('table');
    for (const q of stack) if (q.born <= now && (q.died == null || q.died >= now)) { const f = SUB.history.wordAt(hist, q.id, use, now); if (!f) continue; const chip = el('span', 'chip'); chip.style.background = rgb(q._band); const b = el('button', '', chip, cap(q.name)); b.onclick = () => { S.lang = q; panel(); }; const n = el('td', '', b); if (q === l) n.style.fontWeight = 750; const sb = el('td', '', sayBtn({ form: f, langId: q.id })); sb.style.width = '30px'; tb.append(el('tr', '', n, el('td', '', el('span', 'ipa', f.join(''))), sb)); }
    B.append(el('div', 'tablewrap', tb), el('h3', '', `Words in ${cap(l.name)}`)); const t2 = el('table'), root = line[0];
    for (const c of concepts) { const f = SUB.history.wordAt(hist, l.id, c, now), o = root.words[c] && root.words[c][0][1]; if (!f) continue; t2.append(el('tr', '', el('th', '', c), el('td', '', el('span', 'ipa soft', o ? '*' + o.join('') : '')), el('td', '', el('span', 'ipa', f.join(''))))); }
    B.append(el('p', 'soft', `Starred forms are the first people's words, from year 0.`), el('div', 'tablewrap', t2), el('h3', '', 'Sound laws, newest first'));
    for (const c of l.changes.filter(c => typeof c.id === 'string' ? c.id.startsWith(l.id + ':') : c.year >= l.born).slice().reverse()) { const e = c.examples && c.examples[0]; B.append(el('div', 'law', el('b', '', `${c.year}: ${c.name}`), ' ', el('span', 'ipa soft', c.notation), el('div', '', c.description), e ? el('div', 'ipa soft', `“${e.concept}”: ${e.before.join('')} › ${e.after.join('')}`) : null)); }
  }

  // ---------- control ----------
  function sync() { dirty = true; drawStrata(); if (S.tab !== 'finds') panel(); }
  function select(r) { S.sel = r; S.tab = 'name'; dirty = true; drawStrata(); panel(true); }
  function stop() { S.playing = false; S.rate = 1; $('#play').textContent = 'Play'; }
  $('#play').onclick = () => { if (S.playing) { stop(); return sync(); } if (S.year >= hist.years) S.year = 0; S.playing = true; $('#play').textContent = 'Pause'; last = 0; };
  $('#scrub').oninput = e => { stop(); S.year = +e.target.value; sync(); };
  for (const b of $('#tabs').children) b.onclick = () => { S.tab = b.dataset.t; panel(true); };
  for (const b of $('#mode').children) b.onclick = () => { S.mode = b.dataset.m; for (const q of $('#mode').children) q.setAttribute('aria-pressed', q === b); dirty = true; };
  $('#seedform').onsubmit = e => { e.preventDefault(); const s = $('#seed').value.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || DEFAULT_SEED; if (location.hash.slice(1) === s) build(s); else location.hash = s; };
  const seedNow = () => (location.hash.slice(1).match(/^[a-z0-9-]{1,24}$/) || [DEFAULT_SEED])[0];
  addEventListener('hashchange', () => build(seedNow()));
  function zoom(f, x = W / 2, y = H / 2) { const v = S.view, k = Math.min(8, Math.max(1, v.k * f)); f = k / v.k; v.x = x - (x - v.x) * f; v.y = y - (y - v.y) * f; v.k = k; clampView(); dirty = true; }
  function clampView() { const v = S.view, w = world.w * base * v.k, h = world.h * base * v.k; v.x = w <= W ? (W - w) / 2 : Math.min(0, Math.max(W - w, v.x)); v.y = h <= H ? (H - h) / 2 : Math.min(0, Math.max(H - h, v.y)); }
  $('#zoom').children[0].onclick = () => zoom(1.5); $('#zoom').children[1].onclick = () => zoom(1 / 1.5);
  map.addEventListener('wheel', e => { e.preventDefault(); const r = map.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * .0016), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  const ptr = new Map(); let moved = 0;
  map.onpointerdown = e => { map.setPointerCapture(e.pointerId); if (!ptr.size) moved = 0; ptr.set(e.pointerId, [e.clientX, e.clientY]); };
  map.onpointermove = e => {
    if (!hist) return; const r = map.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, p = ptr.get(e.pointerId), tip = $('#tip');
    if (p) { tip.hidden = true; const o = [...ptr.entries()].find(([i]) => i !== e.pointerId); if (o) { const q = o[1], a = Math.hypot(p[0] - q[0], p[1] - q[1]), b = Math.hypot(e.clientX - q[0], e.clientY - q[1]); moved = 99; if (a) zoom(b / a, (x + q[0] - r.left) / 2, (y + q[1] - r.top) / 2); } else { moved += Math.hypot(e.clientX - p[0], e.clientY - p[1]); if (moved > 5) { S.view.x += e.clientX - p[0]; S.view.y += e.clientY - p[1]; clampView(); dirty = true; } } ptr.set(e.pointerId, [e.clientX, e.clientY]); return; }
    if (e.pointerType === 'touch' || S.playing) return; const h = pick(x, y); map.style.cursor = h.rec || h.lang ? 'pointer' : 'grab'; tip.hidden = !(h.rec || h.lang); if (tip.hidden) return;
    tip.replaceChildren(...(h.rec ? [el('i', '', cap(layerOf(h.rec).spelling)), ` ${kindName(h.rec)}`] : [el('i', '', cap(h.lang.name)), ' spoken here'])); tip.style.left = Math.min(x + 14, W - tip.offsetWidth - 6) + 'px'; tip.style.top = Math.min(y + 16, H - 36) + 'px';
  };
  map.onpointerup = map.onpointercancel = e => { if (e.type === 'pointerup' && moved <= 5 && ptr.has(e.pointerId) && hist) { const r = map.getBoundingClientRect(), h = pick(e.clientX - r.left, e.clientY - r.top); if (h.rec) select(h.rec); else if (h.lang) { S.lang = h.lang; S.tab = 'lang'; panel(true); } } ptr.delete(e.pointerId); };
  map.onpointerleave = () => { $('#tip').hidden = true; };

  // ---------- guide: a walk down one real name in whichever world is loaded ----------
  const G = { step: -1, list: [] }, calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const seen = v => { try { if (v) localStorage.setItem('substrate-guide', '1'); return localStorage.getItem('substrate-guide'); } catch (e) { return null; } };
  function guide(open) {
    if (!hist) return; if (!open) { G.step = -1; $('#guide').hidden = true; dirty = true; seen(true); return; }
    const w = hist.wonders.find(w => w.kind === 'tautology' && w.target) || hist.wonders.find(w => w.target), rec = w && byKey.get(w.target.type + w.target.id), first = hist.languages[0]; if (!rec) return;
    const goto = y => { stop(); S.year = y; dirty = true; drawStrata(); };
    G.list = [
      { over: 'panel', title: 'One people, one language', text: `In year 0 a single tribe, the ${cap(first.name)}, lives on this continent. Everything after that is worked out, not written. Watch their speech spread and split. Each colour is a language.`, next: 'Watch 6,000 years', enter() { goto(0); } },
      { over: 'panel', title: 'Every split is people losing touch', text: 'Mountains and distance keep neighbours apart until they can no longer understand each other. The bands along the timeline show how much land each language held. Drag there to visit any year.', next: 'Show me a name', enter() { if (calm()) goto(hist.years); else { goto(0); $('#play').onclick(); S.rate = 4; } } },
      { over: 'map', title: () => `Say hello to ${cap(layerOf(rec).spelling)}`, text: () => `This ${kindName(rec)} was first named in year ${rec.layers[0].year}. The core shows each layer of its history, oldest at the bottom. Turn your sound on and listen to it change.`, next: 'Hear it change', enter() { goto(hist.years); select(rec); }, leave() { const b = $('#body .row .btn'); if (b) b.onclick(); } },
      { over: 'map', title: w.title, text: w.text, next: 'What else is here?', enter() {} },
      { over: 'map', title: 'Now dig anywhere', text: 'Tap any name on the map for its history, or any coloured area for the language spoken there. Finds lists the strangest things that happened. Type a word, or your own name, in the World box to make another world.', next: 'Start exploring', enter() { SUB.voice.stop(); goto(hist.years); S.tab = 'finds'; panel(true); } },
    ]; show(0);
  }
  function show(i) {
    const q = G.list[i]; if (!q) return guide(false); G.step = i; q.enter(); const t = v => typeof v === 'function' ? v() : v, c = $('#guide');
    c.dataset.over = q.over; c.dataset.step = i + 1; $('#guidetitle').textContent = t(q.title); $('#guidetext').textContent = t(q.text); $('#guidenext').textContent = q.next; $('#guidestep').textContent = `${i + 1} of ${G.list.length}`;
    $('#guideskip').hidden = i === G.list.length - 1; c.hidden = false; $('#guidetitle').focus({ preventScroll: true });
  }
  $('#help').onclick = () => guide(true); $('#guideskip').onclick = () => { stop(); SUB.voice.stop(); S.year = hist.years; sync(); guide(false); };
  $('#guidenext').onclick = () => { const q = G.list[G.step]; if (q.leave) q.leave(); show(G.step + 1); };
  addEventListener('keydown', e => { if (e.key === 'Escape' && G.step >= 0) $('#guideskip').onclick(); });
  let last = 0, shown = -1;
  function frame(t) {
    if (S.playing && hist) { const dt = last ? Math.min(.1, (t - last) / 1000) : 0; last = t; S.exact = (S.exact != null && Math.abs(S.exact - S.year) < 26 ? S.exact : S.year) + dt * 130 * (S.rate || 1); const y = Math.min(hist.years, Math.floor(S.exact / 25) * 25); if (y !== S.year) { S.year = y; dirty = true; drawStrata(); if (S.tab === 'name') { const n = S.sel && layerOf(S.sel); if (n !== shown) { shown = n; panel(); } } } if (S.year >= hist.years) { stop(); sync(); } }
    if (dirty) draw(); requestAnimationFrame(frame);
  }
  const retheme = () => { readCss(); section(); terrKey = ''; strataBase = null; dirty = true; drawStrata(); panel(); };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', retheme); new MutationObserver(retheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  new ResizeObserver(resize).observe(map); if (document.fonts) document.fonts.ready.then(() => { strataBase = null; dirty = true; drawStrata(); });
  readCss(); section(); build(seedNow()); requestAnimationFrame(frame);
  globalThis.SUBUI = { S, guide, select: k => select(byKey.get(k)), sync, get hist() { return hist; } };
})();

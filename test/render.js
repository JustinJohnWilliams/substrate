// node test/render.js card <page.html> <out.png> : screenshots a local page at 1200x630
// node test/render.js assets <outDir> [seed]     : saves the live map and drill core from the built page as PNGs
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const [mode, a, b] = process.argv.slice(2), sleep = ms => new Promise(r => setTimeout(r, ms)), port = 9400 + process.pid % 500;
(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'prof-')), ch = spawn('chromium', ['--headless=new', '--no-first-run', '--allow-file-access-from-files', '--remote-debugging-port=' + port, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  try {
    let t; for (let i = 0; i < 60 && !t; i++) { await sleep(250); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === 'page'); } catch {} }
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let id = 0; const wait = new Map(); ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)(d); };
    const cmd = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); }), ev = async e => (await cmd('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result.result.value;
    await cmd('Page.enable'); await cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    if (mode === 'card') {
      await cmd('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false }); await cmd('Page.navigate', { url: 'file://' + path.resolve(a) }); await sleep(1500); await ev('document.fonts.ready.then(()=>1)'); await sleep(500);
      fs.writeFileSync(b, Buffer.from((await cmd('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
    } else {
      await cmd('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1400, deviceScaleFactor: 2, mobile: false }); await cmd('Page.navigate', { url: 'file://' + path.resolve(__dirname, '../dist/index.html') + '#' + (b || 'marl') });
      for (let i = 0; i < 160 && !await ev("!!(window.SUBUI&&SUBUI.hist&&document.querySelector('#load').hidden)"); i++) await sleep(250);
      await ev("SUBUI.guide(false);SUBUI.S.year=6000;{const t=SUBUI.S.sel.target;SUBUI.select(t.type+t.id)}"); await sleep(1500);
      const save = (n, d) => fs.writeFileSync(path.join(a, n), Buffer.from(d.split(',')[1], 'base64'));
      save('map.png', await ev("document.querySelector('#map').toDataURL()")); const rocks = await ev("[...document.querySelectorAll('.core .rock canvas')].map(c=>c.toDataURL())"); rocks.forEach((r, i) => save(`core-${i + 1}.png`, r));
      fs.writeFileSync(path.join(a, 'name.json'), await ev("JSON.stringify({name:document.querySelector('#body h2').textContent,languages:[...document.querySelectorAll('.core .who')].map(e=>e.textContent),layers:SUBUI.S.sel.layers.map(l=>({year:l.year,spelling:l.spelling,note:l.note}))},null,1)"));
    }
    ws.close();
  } finally { ch.kill(); await sleep(300); fs.rmSync(prof, { recursive: true, force: true }); }
})();

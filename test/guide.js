// node test/guide.js outDir [seed] [port] [desktop|phone] : walks the first-visit guide in Chromium at desktop and phone size, and checks it stays away afterwards
const { spawn } = require('child_process'), fs = require('fs'), path = require('path');
const [out, seed = 'marl', port = '9444', only] = process.argv.slice(2), sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const prof = fs.mkdtempSync(path.join(out, 'prof-')), ch = spawn('chromium', ['--headless=new', '--no-first-run', '--remote-debugging-port=' + port, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' }); let bad = 0;
  const check = (n, ok, d = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', n, d); };
  try {
    let t; for (let i = 0; i < 60 && !t; i++) { await sleep(250); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === 'page'); } catch {} }
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let id = 0; const wait = new Map();
    ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)(d); else if (d.method === 'Runtime.exceptionThrown') check('no exception', false, d.params.exceptionDetails.exception?.description); };
    const cmd = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
    const ev = async e => (await cmd('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result.result.value;
    const shot = async n => fs.writeFileSync(path.join(out, n + '.png'), Buffer.from((await cmd('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
    const ready = async () => { for (let i = 0; i < 160; i++) { await sleep(250); if (await ev("!!(window.SUBUI&&SUBUI.hist&&document.querySelector('#load').hidden)")) return true; } return false; };
    const click = async s => { const [x, y] = await ev(`(()=>{const r=document.querySelector('${s}').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`); for (const type of ['mousePressed', 'mouseReleased']) await cmd('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(350); };
    await cmd('Runtime.enable'); await cmd('Page.enable');
    let begun = false; for (const [size, w, h, m, scheme] of [['desktop', 1440, 900, false, 'light'], ['phone', 390, 844, true, 'dark']].filter(x => !only || x[0] === only)) {
      await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: m ? 2 : 1, mobile: m }); await cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
      if (begun) { await ev('localStorage.clear()'); await cmd('Page.reload'); await sleep(400); } else await cmd('Page.navigate', { url: (process.env.URL_BASE || 'file://' + path.resolve(__dirname, '../dist/index.html')) + '#' + seed }); begun = true;
      check(size + ' loads', await ready()); await sleep(400); check(size + ' guide opens on a first visit', await ev("!document.querySelector('#guide').hidden"));
      for (let i = 1; i <= 5; i++) {
        await sleep(i === 2 ? 5000 : 500); await shot(`${size}-${i}`);
        const v = await ev("(()=>{const g=document.querySelector('#guide'),r=g.getBoundingClientRect(),b=document.querySelector('#guidenext').getBoundingClientRect();return {t:document.querySelector('#guidetitle').textContent,s:document.querySelector('#guidestep').textContent,y:SUBUI.S.year,tab:SUBUI.S.tab,fit:r.left>=0&&r.right<=innerWidth&&b.bottom<=innerHeight&&b.top>=0&&g.scrollHeight<=g.clientHeight+1,ox:document.documentElement.scrollWidth-innerWidth}})()");
        check(`${size} step ${i}`, v.s === `${i} of 5` && v.fit && v.ox <= 0, JSON.stringify(v)); await click('#guidenext');
      }
      check(size + ' guide closes', await ev("document.querySelector('#guide').hidden")); await cmd('Page.reload'); await sleep(400); await ready(); await sleep(300);
      check(size + ' stays closed on a second visit', await ev("document.querySelector('#guide').hidden")); await click('#help'); check(size + ' Guide button reopens it', await ev("!document.querySelector('#guide').hidden")); await click('#guideskip'); check(size + ' Skip closes it', await ev("document.querySelector('#guide').hidden&&SUBUI.S.year===6000"));
    }
    ws.close();
  } finally { ch.kill(); await sleep(300); fs.rmSync(prof, { recursive: true, force: true }); }
  console.log(bad ? bad + ' FAILED' : 'guide ok'); process.exit(bad ? 1 : 0);
})();

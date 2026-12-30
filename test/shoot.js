// node test/shoot.js outDir [seed] : drives the built page in headless Chromium and saves screenshots
const { spawn } = require('child_process'), fs = require('fs'), path = require('path');
const out = process.argv[2], seed = process.argv[3] || 'avon', sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const prof = fs.mkdtempSync(path.join(out, 'prof-')), ch = spawn('chromium', ['--headless=new', '--no-first-run', '--remote-debugging-port=9333', '--user-data-dir=' + prof, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
  try {
    let t; for (let i = 0; i < 60 && !t; i++) { await sleep(300); try { t = (await (await fetch('http://127.0.0.1:9333/json')).json()).find(x => x.type === 'page'); } catch {} }
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let id = 0; const wait = new Map();
    ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { wait.get(d.id)(d); } else if (d.method === 'Runtime.exceptionThrown') console.log('EXCEPTION', d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); else if (d.method === 'Runtime.consoleAPICalled') console.log('console', d.params.type, d.params.args.map(a => a.value || a.description).join(' ')); };
    const cmd = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
    const ev = async e => { const r = await cmd('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) console.log('EVAL', r.result.exceptionDetails.exception.description); return r.result.result.value; };
    const shot = async n => { await sleep(500); const r = await cmd('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, n + '.png'), Buffer.from(r.result.data, 'base64')); };
    const size = (w, h, m) => cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: m ? 2 : 1, mobile: !!m });
    const theme = v => cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: v }] });
    await cmd('Runtime.enable'); await cmd('Page.enable'); await size(1440, 900); await theme('light');
    const t0 = Date.now(); await cmd('Page.navigate', { url: 'file://' + path.resolve(__dirname, '../dist/index.html') + '#' + seed });
    await sleep(1800); await shot('0-loading');
    let ok; for (let i = 0; i < 240 && !ok; i++) { await sleep(250); ok = await ev("!!(window.SUBUI&&SUBUI.hist&&document.querySelector('#load').hidden)"); } console.log('ready', ok, Date.now() - t0, 'ms', await ev("document.querySelector('#loadmsg').textContent"));
    if (ok) {
      await ev('SUBUI.guide(false);SUBUI.S.year=6000;SUBUI.sync()'); await sleep(600); await shot('1-finds');
      await ev("{const r=SUBUI.S.sel||SUBUI.hist.names.filter(n=>n.layers.at(-1).event!='forgotten').sort((a,b)=>b.layers.length-a.layers.length)[0];SUBUI.select(r.target.type+r.target.id)}"); await shot('2-name');
      await ev("SUBUI.S.year=2500;SUBUI.S.tab='lang';SUBUI.sync()"); await shot('3-lang-2500');
      await theme('dark'); await ev("SUBUI.S.year=6000;SUBUI.S.tab='name';document.querySelector('[data-m=named]').click();SUBUI.sync()"); await shot('4-dark-named');
      await size(390, 844, true); await shot('5-phone'); console.log('overflow-x', await ev('document.documentElement.scrollWidth-innerWidth'));
await size(1440, 900); await theme('light'); await ev("document.querySelector('[data-m=spoken]').click();SUBUI.sync()"); await sleep(300);
      const click = async sel => { const [x, y] = await ev(`(()=>{const e=document.querySelector('${sel}');e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`); for (const type of ['mousePressed', 'mouseReleased']) await cmd('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
      await ev("window.__r=[];const q=SUB.voice.sequence;SUB.voice.sequence=(...a)=>q(...a).then(v=>(__r.push([a[0].length,v]),v))");
      await click('.say'); await sleep(2500); await click('#body .row .btn'); await sleep(3000); console.log('mid-sequence year', await ev('SUBUI.S.year')); await sleep(14000); console.log('voice results [words, finished]', JSON.stringify(await ev('__r')));
      await click('#play'); await sleep(9000); console.log('playing', await ev('SUBUI.S.playing+" year "+SUBUI.S.year')); await shot('6-playing'); await ev('SUBUI.S.year=0;SUBUI.sync()'); await sleep(200); console.log('frames in 4 s of play', await ev("(async()=>{document.querySelector('#play').click();if(!SUBUI.S.playing)document.querySelector('#play').click();let n=0,worst=0,l=performance.now(),e=l+4000;while(l<e){await new Promise(r=>requestAnimationFrame(r));const t=performance.now();worst=Math.max(worst,t-l);l=t;n++}document.querySelector('#play').click();return n+', worst '+worst.toFixed(0)+' ms, year '+SUBUI.S.year})()")); await click('#play');
      await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: 850, y: 480, button: 'left', clickCount: 1 }); await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 850, y: 480, button: 'left', clickCount: 1 }); console.log('map click opens', await ev("SUBUI.S.tab+': '+document.querySelector('#body h2').textContent"));
    }
    ws.close();
  } finally { ch.kill(); await sleep(400); fs.rmSync(prof, { recursive: true, force: true }); }
})();

// Drives headless Edge over the DevTools protocol in real time (no virtual clock).
// Usage: node dev/cdp.js <out.png> <width> <height> <query> [waitMs] [actions-json-file]
// actions: [{"wait":500},{"tap":[x,y]},{"tapSel":"css"},{"down":[x,y]},{"up":true},{"eval":"js"},{"shot":"name.png"}]
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');

const [out, w, h, query, waitMs, actionsFile] = process.argv.slice(2);
const root = path.join(__dirname, '..');
const url = 'file:///' + path.join(root, 'widget', 'VerseDeck', 'index.html').replace(/\\/g, '/') + '?' + (query || 'demo=fast');
const port = 9333 + Math.floor(Math.random() * 500);
const profile = path.join(root, 'dev', '.edge-cdp-' + port);
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--disable-gpu', '--hide-scrollbars',
  '--force-device-scale-factor=1', '--remote-debugging-port=' + port, '--user-data-dir=' + profile,
  '--window-size=' + w + ',' + h, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Headless Edge re-parents its helper processes, so killing the launcher leaves them running.
// Every process started with this run's profile folder is stopped instead.
function killEdge() {
  try { edge.kill(); } catch (e) { /* gone */ }
  try {
    require('child_process').execFileSync('powershell', ['-NoProfile', '-Command',
      "Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" | Where-Object { $_.CommandLine -like '*.edge-cdp-" + port +
      "*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"], { stdio: 'ignore', timeout: 20000 });
  } catch (e) { /* best effort */ }
}
const getJson = u => new Promise((res, rej) => http.get(u, r => {
  let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
}).on('error', rej));

(async () => {
  let tabs;
  for (let i = 0; i < 50; i++) { try { tabs = await getJson('http://127.0.0.1:' + port + '/json'); break; } catch (e) { await sleep(200); } }
  const page = tabs.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  let id = 0;
  const waiting = {};
  const problems = [];
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.id && waiting[m.id]) { waiting[m.id](m); delete waiting[m.id]; }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      problems.push('EXCEPTION ' + ((d.exception && d.exception.description) || d.text));
    }
    if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) {
      problems.push(m.params.type.toUpperCase() + ' ' + m.params.args.map(a => a.value || a.description).join(' '));
    }
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push('LOG ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
  });
  const send = (method, params) => new Promise(r => { const i = ++id; waiting[i] = r; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  if (process.env.CDP_INIT) await send('Page.addScriptToEvaluateOnNewDocument', { source: fs.readFileSync(process.env.CDP_INIT, 'utf8') });
  await send('Page.navigate', { url });
  await sleep(+waitMs || 3000);
  const shot = async file => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(r.result.data, 'base64'));
  };
  const touch = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const actions = actionsFile ? JSON.parse(fs.readFileSync(actionsFile, 'utf8')) : [];
  for (const a of actions) {
    if (a.wait) await sleep(a.wait);
    if (a.tap) { await touch('touchStart', a.tap[0], a.tap[1]); await sleep(60); await touch('touchEnd'); }
    if (a.down) await touch('touchStart', a.down[0], a.down[1]);
    if (a.tapSel || a.downSel) {
      const r = await send('Runtime.evaluate', { expression: '(function(){var e=document.querySelector(' + JSON.stringify(a.tapSel || a.downSel) + ');if(!e)return null;var r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()', returnByValue: true });
      const p = r.result.result.value;
      if (!p) { console.log('NOT FOUND', a.tapSel || a.downSel); continue; }
      await touch('touchStart', p[0], p[1]);
      if (a.tapSel) { await sleep(60); await touch('touchEnd'); }
    }
    if (a.up) await touch('touchEnd');
    if (a.eval) { const r = await send('Runtime.evaluate', { expression: a.eval, returnByValue: true }); console.log('eval:', JSON.stringify(r.result.result.value)); }
    // A bare name goes to dev/shots; a name with a folder is taken from the repo root.
    if (a.shot) await shot(a.shot.indexOf('/') >= 0 ? path.join(root, a.shot) : path.join(root, 'dev', 'shots', a.shot));
  }
  await shot(path.resolve(out));
  console.log(problems.length ? problems.join('\n') : 'no console errors');
  ws.close();
  killEdge();
  await sleep(400);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* profile still locked */ }
  process.exit(0);
})().catch(e => { console.error(e); killEdge(); process.exit(1); });
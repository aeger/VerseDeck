// End-to-end test of Verse Deck Link against a fake game folder.
// The companion must be running with --dry-run so no real key presses are sent.
// Usage: node dev/test-companion.js <port> <fakeGameFolder> <dataDir> <mode: testmode|focus>
const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('assert');
const { execFileSync } = require('child_process');
const scripts = path.join(__dirname, '..', 'widget', 'VerseDeck', 'scripts');
require(path.join(scripts, 'names.js'));
require(path.join(scripts, 'parser.js'));
require(path.join(scripts, 'state.js'));
const VD = globalThis.VD;

const [port, gameFolder, dataDir, mode] = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const logFile = path.join(gameFolder, 'Game.log');

function build(lines) {
  const st = VD.state.create();
  const asm = VD.parser.createAssembler();
  for (const raw of lines) for (const l of asm(raw)) { const ev = VD.parser.parse(l); if (ev) st.apply(ev, false); }
  return st.data;
}

(async () => {
  // 1. A web page origin must be refused.
  const status = await new Promise((res, rej) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/', headers: {
      Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13',
      'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', Origin: 'https://evil.example' } });
    req.on('response', r => res(r.statusCode));
    req.on('upgrade', (r, s) => { s.destroy(); res(101); });
    req.on('error', rej);
    req.end();
  });
  console.log('web origin handshake status:', status);
  assert.strictEqual(status, 403);

  // 2. Plain HTTP shows a status line.
  const body = await new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: '/' }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(d)); }).on('error', rej));
  console.log('http body:', body);

  // 3. Widget conversation.
  const ws = new WebSocket('ws://localhost:' + port + '/');
  const inbox = [];
  ws.addEventListener('message', e => inbox.push(JSON.parse(e.data)));
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', () => rej(new Error('connect failed'))); });
  const waitFor = async (pred, ms = 4000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { const i = inbox.findIndex(pred); if (i !== -1) return inbox.splice(i, 1)[0]; await sleep(25); }
    throw new Error('timed out waiting for a message; inbox=' + JSON.stringify(inbox).slice(0, 400));
  };
  ws.send(JSON.stringify({ t: 'hello', v: 1 }));
  const hello = await waitFor(m => m.t === 'hello');
  console.log('hello: ver', hello.ver, '| deck v' + hello.deck.version, '| groups', hello.deck.groups.length, '| log', JSON.stringify(hello.log), '| game', JSON.stringify(hello.game), '| rebinds', hello.rebinds);
  assert.strictEqual(hello.log.found, true);
  const keyOf = (deck, id) => deck.groups.flatMap(g => g.keys).find(k => k.id === id);
  const shipped = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'companion', 'src', 'res', 'deck.default.json'), 'utf8')).version;
  assert.strictEqual(hello.deck.version, shipped, 'the old deck.json is replaced by the current layout (version ' + shipped + ')');
  assert.deepStrictEqual(hello.layout, {}, 'no slot layout has been saved yet');
  assert.ok(fs.existsSync(path.join(dataDir, 'deck.v1.backup.json')), 'the old deck.json is kept as a backup');
  const gear = keyOf(hello.deck, 'flt.gear');
  const lights = keyOf(hello.deck, 'sys.lights');
  const ready = keyOf(hello.deck, 'flt.ready');
  assert.strictEqual(keyOf(hello.deck, 'emo.wave').bind, '', 'emotes have no key until they are set up');
  console.log('binds: gear=' + JSON.stringify(gear.bind), 'lights=' + JSON.stringify(lights.bind), 'ready=' + JSON.stringify(ready.bind));
  assert.strictEqual(gear.bind, 'lalt+g', 'rebind from actionmaps.xml should win');
  assert.strictEqual(lights.bind, '', 'an action the player unbound stays unbound');
  assert.strictEqual(ready.bind, 'ralt+r');

  // 4. Replay equals a direct parse of the file.
  ws.send(JSON.stringify({ t: 'sub', log: true }));
  const replayed = [];
  for (;;) {
    const m = await waitFor(x => x.t === 'replay' || x.t === 'replayEnd');
    if (m.t === 'replayEnd') break;
    if (m.reset) replayed.length = 0;
    replayed.push(...m.lines);
  }
  const all = fs.readFileSync(logFile, 'utf8').split(/\r?\n/);
  const a = build(replayed), b = build(all);
  console.log('replay: sent', replayed.length, 'of', all.length, 'lines');
  for (const k of ['session', 'ship', 'loc', 'qt', 'ledger', 'status', 'party']) assert.deepStrictEqual(a[k], b[k], k + ' differs');
  assert.strictEqual(a.feed.length, b.feed.length);
  console.log('replay state matches a direct parse (ship ' + a.ship.name + ', ' + a.feed.length + ' feed items)');

  // 5. Appended lines arrive live, including a notification that wraps over three lines.
  const ts = new Date().toISOString();
  fs.appendFileSync(logFile, [
    `<${ts}> [Notice] <Socket Send Error (Ignore)> socket buffer full, retrying [Team_Network]`,
    `<${ts}> [Notice] <SHUDEvent_OnNotification> Added notification "TestPilot has sent you:`,
    `<${ts}> 12,345 aUEC`,
    `<${ts}>  : " [99] to queue. New queue size: 1, MissionId: [00000000-0000-0000-0000-000000000000], ObjectiveId: [] [Team_CoreGameplayFeatures][Missions][Comms]`,
    `<${ts}> [Notice] <RequestLocationInventory> Player[DemoPilot] requested inventory for Location[RR_HUR_LEO] [Team_CoreGameplayFeatures][Inventory]`, ''
  ].join('\r\n'));
  const live = [];
  const end = Date.now() + 4000;
  while (Date.now() < end && live.length < 4) { const i = inbox.findIndex(m => m.t === 'lines'); if (i !== -1) live.push(...inbox.splice(i, 1)[0].lines); else await sleep(50); }
  console.log('live lines received:', live.length);
  assert.strictEqual(live.length, 4, 'spam line filtered, 3-line notice and location forwarded');
  const c = build(replayed.concat(live));
  assert.strictEqual(c.ledger.received, a.ledger.received + 12345);
  assert.strictEqual(c.loc.name, 'Everus Harbor');
  console.log('live update parsed: +12,345 aUEC, location', c.loc.name);

  // 6. Key requests.
  let id = 100;
  const ask = async (t, btn) => { const n = ++id; ws.send(JSON.stringify({ t, id: n, btn })); return waitFor(m => m.t === 'ack' && m.id === n, 8000); };
  if (mode === 'testmode') {
    const r1 = await ask('press', 'flt.ready'); assert.strictEqual(r1.ok, true);
    const r2 = await ask('press', 'flt.gear'); assert.strictEqual(r2.ok, true);
    const r3 = await ask('press', 'sys.lights'); assert.deepStrictEqual([r3.ok, r3.err], [false, 'unbound']);
    const r4 = await ask('press', 'nope'); assert.deepStrictEqual([r4.ok, r4.err], [false, 'unknown_button']);
    const r5 = await ask('press', 'flt.qt'); assert.strictEqual(r5.ok, true);
    const r6 = await ask('press', 'emo.wave'); assert.deepStrictEqual([r6.ok, r6.err], [false, 'unbound']);
    // Key setup: adds the suggested emote keys to actionmaps.xml and keeps everything else.
    const maps = path.join(gameFolder, 'user', 'client', '0', 'Profiles', 'default', 'actionmaps.xml');
    const exe = path.join(__dirname, '..', 'companion', 'VerseDeckLink.exe');
    execFileSync(exe, ['--setup-binds', '--data', dataDir]);
    const xml = fs.readFileSync(maps, 'utf8');
    const emoteBinds = (xml.match(/<action name="emote_[a-z]+">\s*<rebind input="kb1_[a-z]+\+[a-z_0-9]+" \/>/g) || []).length;
    const allBinds = (xml.match(/<rebind input="kb1_[a-z]+\+[a-z_0-9]+" \/>/g) || []).length;
    console.log('key setup: ' + emoteBinds + ' emote binds, ' + allBinds + ' keyboard binds in the file');
    assert.strictEqual(emoteBinds, 12, 'all 12 emotes get a key');
    assert.strictEqual(allBinds, 2 + 57, 'the 2 existing binds plus one for each of the 57 actions without a key');
    for (const name of ['v_mfd_select_view_self_status_short', 'v_shield_raise_level_forward', 'v_set_missile_mode', 'v_toggle_all_doors']) {
      assert.ok(xml.includes('<action name="' + name + '">'), name + ' gets a key');
    }
    assert.ok(xml.includes('<actionmap name="vehicle_mfd">') && xml.includes('<actionmap name="spaceship_defensive">'), 'new action maps are created');
    assert.ok(xml.includes('<action name="emote_cheer">') && (xml.match(/kb1_rctrl\+np_3"/g) || []).length === 1, 'a taken combo is not reused');
    assert.ok(xml.includes('js1_button12') && xml.includes('kb1_lalt+g') && xml.includes('kb1_rctrl+np_3'), 'existing rebinds are kept');
    const seat = (xml.match(/<actionmap name="seat_general">[\s\S]*?<\/actionmap>/) || [''])[0];
    assert.strictEqual((xml.match(/_all_door/g) || []).length, 6, 'each door action is in the file once');
    assert.strictEqual((seat.match(/_all_door/g) || []).length, 6, 'the door keys go where 5.0 reads them, and the dead one is gone');
    assert.ok(xml.startsWith('<ActionMaps>'), 'no XML declaration or BOM is added');
    assert.strictEqual(fs.readdirSync(path.join(dataDir, 'backups')).length, 1, 'one backup');
    const deck2 = await waitFor(m => m.t === 'deck' && keyOf(m.deck, 'emo.wave').bind, 8000);
    assert.strictEqual(keyOf(deck2.deck, 'emo.wave').bind, 'rctrl+np_1');
    assert.strictEqual(keyOf(deck2.deck, 'emo.cheer').bind, 'lalt+np_divide', 'the emote whose key was taken gets a spare one');
    assert.strictEqual(keyOf(deck2.deck, 'mfd.self').bind, 'lalt+np_1');
    assert.strictEqual(keyOf(deck2.deck, 'shd.fwd').bind, 'ralt+np_8');
    // Keys that name the same action (Power Screen and Resource Net) share its bind; every other action has its own combo.
    const setUp = [...new Map(deck2.deck.groups.flatMap(g => g.keys).filter(k => k.suggest).map(k => [k.map + '|' + k.sc, k])).values()];
    const dupes = setUp.map(k => k.bind).filter((b, i, a) => !b || a.indexOf(b) !== i);
    assert.deepStrictEqual(dupes, [], 'every set-up key has its own combo');
    execFileSync(exe, ['--setup-binds', '--data', dataDir]);
    assert.strictEqual(fs.readFileSync(maps, 'utf8'), xml, 'a second run changes nothing');
    const r6b = await ask('press', 'emo.wave'); assert.strictEqual(r6b.ok, true);
    const r6c = await ask('press', 'mfd.self'); assert.strictEqual(r6c.ok, true);
    // Slot layout: saved, sent to every widget, and handed to a widget that connects later.
    const picked = { flight: { base: 'flt,pwr,tgt,sys', groups: ['mfd', 'pwr', 'shd', 'nav'] } };
    ws.send(JSON.stringify({ t: 'layout', layout: 'not a layout' }));
    ws.send(JSON.stringify({ t: 'layout', layout: picked }));
    const lay = await waitFor(m => m.t === 'layout');
    assert.deepStrictEqual(lay.layout, picked, 'the layout is echoed to the widgets');
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dataDir, 'layout.json'), 'utf8')), picked, 'layout.json is written');
    const ws2 = new WebSocket('ws://localhost:' + port + '/');
    const hello2 = await new Promise((res, rej) => {
      ws2.addEventListener('open', () => ws2.send(JSON.stringify({ t: 'hello', v: 1 })));
      ws2.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.t === 'hello') res(m); });
      ws2.addEventListener('error', () => rej(new Error('second connect failed')));
    });
    assert.deepStrictEqual(hello2.layout, picked, 'a widget that connects later gets the saved layout');
    ws2.close();
    console.log('slot layout saved and shared');
    const r7 = await ask('down', 'gnd.brake'); assert.strictEqual(r7.ok, true);
    await sleep(300);
    ws.send(JSON.stringify({ t: 'up', btn: 'gnd.brake' }));
    const r8 = await ask('down', 'com.ptt'); assert.strictEqual(r8.ok, true); // left held: must be released on disconnect
    await sleep(2500);
    console.log('key requests acknowledged (ready, rebound gear, unbound lights, unknown, long hold, emote setup, hold/release)');
  } else {
    const r = await ask('press', 'flt.ready');
    console.log('press without the game running ->', JSON.stringify(r));
    assert.deepStrictEqual([r.ok, r.err], [false, 'game_not_running']);
  }
  ws.close();
  await sleep(600);
  if (mode === 'testmode') {
    const log = fs.readFileSync(path.join(dataDir, 'link.log'), 'utf8').split(/\r?\n/).filter(l => /\[dry\]/.test(l)).map(l => l.replace(/^.*\[dry\] /, '').replace(/\s+/g, ' ').trim());
    console.log('dry-run input sequence:\n  ' + log.join(' | '));
    const s = log.join(' | ');
    assert.ok(s.startsWith('down ralt | down r | up r | up ralt | down lalt | down g | up g | up lalt | down mouse1 | up mouse1 | down rctrl | down np_1 | up np_1 | up rctrl | down lalt | down np_1 | up np_1 | up lalt | down x | up x'), 'unexpected key order');
    assert.ok(s.includes('down x | up x'), 'space brake hold/release');
    assert.ok(s.endsWith('down np_add | up np_add'), 'held key released when the widget disconnected');
  }
  console.log('ALL COMPANION CHECKS PASSED (' + mode + ')');
  process.exit(0);
})().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
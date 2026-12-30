/* Verse Deck - startup, settings, iCUE plugins and data source selection. */
(function (VD) {
  'use strict';

  var DEFAULTS = {
    logFolder: 'C:/Program Files/Roberts Space Industries/StarCitizen/LIVE',
    dataSource: 'auto', showDeck: true, autoPage: true, showBinds: true, showPickers: true, textScale: 'normal', shipTheme: true, combatAuto: true, motion: 'full',
    gpuTempSensor: '', gpuLoadSensor: '', cpuTempSensor: '', cpuLoadSensor: '',
    textColor: '#e8f4ff', accentColor: '#35d6ff', backgroundColor: '#04070d', transparency: 0
  };
  var TEXT_SCALE = { normal: 1, large: 1.12, xlarge: 1.24 };
  var ERRORS = { game_not_running: 'game not running', not_focused: 'game not focused', unbound: 'no key bound',
    unknown_button: 'unknown key', busy: 'busy' };

  var st = VD.state.create();
  var asm = VD.parser.createAssembler();
  var settings = {};
  var env = {
    settings: { showDeck: true, autoPage: true, showBinds: true, showPickers: true, shipTheme: true, combatAuto: true, motion: 'full', accent: DEFAULTS.accentColor },
    link: { state: 'off', demo: false },
    log: { state: 'idle', live: false, hint: '', source: '' },
    game: { running: false, focused: false },
    // Star Citizen's own telemetry, relayed by Verse Deck Link: state off / connecting / live / unavailable.
    tel: { state: 'off', data: null },
    mining: null,
    // Trade runs and the hold, worked out by Verse Deck Link from UEX prices and Game.log.
    trade: null,
    // Ships and places for the Trade screen's pickers.
    tradeCat: null,
    rig: { fps: null, inGame: false, gpuTemp: null, gpuLoad: null, cpuTemp: null, cpuLoad: null }
  };
  var seen = new Set();
  var seenOrder = [];
  var lastActivity = 0;
  var dirty = true;
  var booted = false;
  var insideIcue = false;
  var demoStop = null;
  var active = '';
  var compInfo = { logFound: false, logPath: '' };
  var replayBuf = null;
  var subscribed = false;
  var replayToken = 0;
  var sensorReq = null;
  var sensorWired = false;
  var fpsWired = false;
  var hintedOffline = 0;
  var hintedUnbound = 0;
  var params = (function () {
    var out = {};
    try { new URLSearchParams(location.search).forEach(function (v, k) { out[k] = v; }); } catch (e) { /* no query */ }
    return out;
  })();

  /* ---------- log intake ---------- */
  function remember(raw) {
    seen.add(raw);
    seenOrder.push(raw);
    if (seenOrder.length > 4000) seen.delete(seenOrder.shift());
  }

  function feedLine(raw, live) {
    var parts = asm(raw);
    for (var i = 0; i < parts.length; i++) {
      var ev = VD.parser.parse(parts[i]);
      if (!ev) continue;
      if (ev.type === 'log_start') st.reset();
      st.apply(ev, live);
    }
  }

  /** New lines appended while we are watching. */
  function ingest(lines) {
    lastActivity = Date.now();
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      if (!raw || seen.has(raw)) continue;
      remember(raw);
      feedLine(raw, true);
    }
    var f = st.takeFx();
    if (f) VD.ui.fx(f);
    dirty = true;
  }

  /** A whole log: rebuilds the session from scratch, in slices so the display never stalls. */
  function replay(lines) {
    var token = ++replayToken;
    st.reset();
    asm = VD.parser.createAssembler();
    seen.clear();
    seenOrder = [];
    var i = 0;
    function slice() {
      if (token !== replayToken) return;
      var end = Math.min(lines.length, i + 6000);
      for (; i < end; i++) { if (lines[i]) feedLine(lines[i], false); }
      if (i < lines.length) { setTimeout(slice, 0); return; }
      for (var k = Math.max(0, lines.length - 600); k < lines.length; k++) { if (lines[k]) remember(lines[k]); }
      st.takeFx();
      var S = st.data;
      if (S.session.last && Date.now() - S.session.last < 300000 && !S.session.ended) lastActivity = Date.now();
      dirty = true;
    }
    slice();
  }

  function resetSession() {
    replayToken++;
    st.reset();
    asm = VD.parser.createAssembler();
    seen.clear();
    seenOrder = [];
    lastActivity = 0;
    dirty = true;
  }

  /* ---------- sources ---------- */
  function logPath() {
    var folder = String(settings.logFolder || DEFAULTS.logFolder).trim().replace(/\\/g, '/').replace(/\/+$/, '');
    if (/\.log$/i.test(folder)) return folder;
    return folder + '/Game.log';
  }

  var fileWatch = VD.link.createFileWatch({
    onReplay: function (lines) { if (active === 'file') replay(lines); },
    onLines: function (lines) { if (active === 'file') ingest(lines); }
  });

  /* ---------- slot layout: which block is in which slot ---------- */
  // Verse Deck Link keeps the layout (layout.json) so it survives iCUE restarts. The browser copy
  // covers the time before the link is up, and the case where the companion is not used.
  var LAYOUT_KEY = 'versedeck.layout';
  function loadLayout() {
    try { return JSON.parse(window.localStorage.getItem(LAYOUT_KEY) || 'null'); } catch (e) { return null; }
  }
  function storeLayout(obj) {
    try { window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(obj || {})); } catch (e) { /* storage is not available */ }
  }
  function hasPicks(obj) {
    if (!obj || typeof obj !== 'object') return false;
    for (var k in obj) return true;
    return false;
  }
  function onLayout(obj) {
    storeLayout(obj);
    if (!env.link.demo && companion.state === 'on') companion.send({ t: 'layout', layout: obj });
  }
  /** Layout sent by the companion. It wins, unless it has none yet and this widget does. */
  function takeLayout(obj, isHello) {
    if (hasPicks(obj) || !isHello) { VD.ui.setLayout(obj || {}); storeLayout(obj || {}); return; }
    var mine = VD.ui.layout();
    if (hasPicks(mine)) companion.send({ t: 'layout', layout: mine });
  }

  function validDeck(d) {
    var list = d && (d.groups || d.pages);
    return !!(list && list.length);
  }

  var companion = VD.link.createCompanion({
    onState: function (s) {
      if (s === 'on' && bootT.link < 0) { bootT.link = Math.round(performance.now()); sendBoot(); }
      if (s === 'on' && env.link.demo && !params.demo) stopDemo();
      if (env.link.demo) return;
      env.link.state = s;
      if (s !== 'on' && VD.ui.dropLatches) VD.ui.dropLatches();
      if (s !== 'on') { subscribed = false; compInfo.logFound = false; env.game.running = false; env.game.focused = false; env.tel = { state: 'off', data: null }; }
      chooseSource();
      dirty = true;
    },
    onMessage: function (msg) {
      switch (msg.t) {
        case 'hello':
          if (validDeck(msg.deck)) VD.ui.setDeck(msg.deck);
          if (msg.layout !== undefined) takeLayout(msg.layout, true);
          if (msg.game) { env.game.running = !!msg.game.running; env.game.focused = !!msg.game.focused; }
          if (msg.log) { compInfo.logFound = !!msg.log.found; compInfo.logPath = msg.log.path || ''; }
          if (msg.tel) env.tel = { state: msg.tel.state || 'off', data: msg.tel.data || null };
          if (msg.trade) env.trade = msg.trade;
          if (msg.tradecat) { env.tradeCat = msg.tradecat; VD.ui.setGround(msg.tradecat.ground); }
          VD.ui.setActs(msg.acts && msg.acts.keys);
          if (msg.mining) env.mining = msg.mining;
          chooseSource();
          break;
        case 'tel': env.tel = { state: msg.state || 'off', data: msg.data || null }; break;
        case 'trade': env.trade = msg; break;
        case 'tradecat': env.tradeCat = msg; VD.ui.setGround(msg.ground); break;
        case 'acts': VD.ui.setActs(msg.keys); break;
        case 'mining': env.mining = msg; break;
        case 'deck': if (validDeck(msg.deck)) VD.ui.setDeck(msg.deck); break;
        case 'layout': takeLayout(msg.layout, false); break;
        case 'game': env.game.running = !!msg.running; env.game.focused = !!msg.focused; break;
        case 'log': compInfo.logFound = !!msg.found; compInfo.logPath = msg.path || ''; chooseSource(); break;
        case 'replay':
          if (active !== 'companion') break;
          if (msg.reset || !replayBuf) replayBuf = [];
          if (msg.lines) for (var i = 0; i < msg.lines.length; i++) replayBuf.push(msg.lines[i]);
          break;
        case 'replayEnd':
          if (active === 'companion' && replayBuf) { replay(replayBuf); }
          replayBuf = null;
          break;
        case 'lines': if (active === 'companion' && msg.lines) ingest(msg.lines); break;
        // The tray app's stick guard (sticks renumbered, binds fixed, a stick unplugged).
        case 'alert': VD.ui.toast(String(msg.title || ''), String(msg.text || ''), msg.tone === 'go' ? 'go' : 'warn', 12000); break;
      }
      dirty = true;
    }
  });

  var FILE_GRACE_MS = 5000;
  var graceTimer = 0;
  function chooseSource() {
    if (env.link.demo) return;
    var mode = settings.dataSource || 'auto';
    var compOk = companion.state === 'on' && compInfo.logFound;
    var src = mode === 'companion' ? 'companion' : mode === 'icue' ? 'file' : (compOk ? 'companion' : 'file');
    // Auto mode: give Verse Deck Link a few seconds to say hello before falling back to iCUE's file plugin.
    // Once asked to watch Game.log, iCUE reads the whole file before it will show the screen, even if the
    // watch is cancelled a few ms later: with a 30 MB log that held the Edge screen switch for about 9 s.
    if (mode === 'auto' && src === 'file' && active !== 'file' && performance.now() < FILE_GRACE_MS) {
      if (!graceTimer) graceTimer = setTimeout(function () { graceTimer = 0; chooseSource(); }, FILE_GRACE_MS - performance.now() + 50);
      return;
    }
    var path = logPath();
    if (src === active && (src !== 'file' || fileWatch.path === path || !fileWatch.ready)) {
      // Same source as before. After a reconnect the companion still needs to be asked for the log.
      if (src === 'companion' && companion.state === 'on' && !subscribed) { subscribed = true; resetSession(); companion.send({ t: 'sub', log: true }); }
      updateHint();
      return;
    }

    if (active === 'file') fileWatch.stop();
    if (active === 'companion') { companion.send({ t: 'sub', log: false }); subscribed = false; }
    active = src;
    env.log.source = src;
    replayBuf = null;
    resetSession();
    if (src === 'file') {
      env.log.state = fileWatch.start(path) ? 'watching' : 'idle';
    } else {
      env.log.state = companion.state === 'on' ? 'watching' : 'idle';
      if (companion.state === 'on') { subscribed = true; companion.send({ t: 'sub', log: true }); }
    }
    updateHint();
  }

  function updateHint() {
    if (active === 'file') {
      env.log.hint = fileWatch.ready
        ? 'Watching ' + logPath() + '. Telemetry appears as soon as Star Citizen writes to its log. If the game is running and nothing shows up, allow file access for this widget in iCUE.'
        : 'The iCUE file plugin is not available. Update iCUE to 5.52 or newer, or start Verse Deck Link.';
    } else if (active === 'companion') {
      env.log.hint = companion.state !== 'on' ? 'Waiting for Verse Deck Link. Start the companion app, or set Log Source to Automatic.'
        : compInfo.logFound ? 'Linked. Reading ' + compInfo.logPath + '.'
          : 'Verse Deck Link cannot find Game.log. Set the Star Citizen folder from its tray menu.';
    }
  }

  /* ---------- settings ---------- */
  function prop(name) {
    if (Object.prototype.hasOwnProperty.call(window, name)) {
      var v = window[name];
      if (v !== undefined && v !== null && v !== '') return v;
    }
    try {
      var x = Function('return typeof ' + name + ' !== "undefined" ? ' + name + ' : undefined')();
      if (x !== undefined && x !== null && x !== '') return x;
    } catch (e) { /* not injected */ }
    return undefined;
  }

  function readSettings(payload) {
    var given = payload && payload.settings ? payload.settings : null;
    for (var k in DEFAULTS) {
      var v = given && given[k] !== undefined ? given[k] : prop(k);
      settings[k] = v === undefined ? DEFAULTS[k] : v;
    }
    if (params.deck === '0') settings.showDeck = false;
    if (params.motion) settings.motion = params.motion;
    if (params.accent) settings.accentColor = '#' + params.accent;
    if (params.theme === '0') settings.shipTheme = false;
    if (params.binds === '0') settings.showBinds = false;
    if (params.pick === '0') settings.showPickers = false;
    if (params.ts) settings.textScale = params.ts;
  }

  function bool(v) { return v === true || v === 'true' || v === 1; }

  function applySettings(payload) {
    readSettings(payload);
    var root = document.documentElement.style;
    root.setProperty('--text', String(settings.textColor));
    root.setProperty('--bg', String(settings.backgroundColor));
    var tr = Math.max(0, Math.min(100, Number(settings.transparency) || 0));
    root.setProperty('--bg-alpha', String(1 - tr / 100));
    env.settings.showDeck = bool(settings.showDeck);
    env.settings.autoPage = bool(settings.autoPage);
    env.settings.showBinds = bool(settings.showBinds);
    env.settings.showPickers = bool(settings.showPickers);
    root.setProperty('--ts', String(TEXT_SCALE[settings.textScale] || 1));
    env.settings.shipTheme = bool(settings.shipTheme);
    env.settings.combatAuto = bool(settings.combatAuto);
    env.settings.motion = settings.motion === 'off' || settings.motion === 'calm' ? settings.motion : 'full';
    env.settings.accent = String(settings.accentColor);
    if (insideIcue) {
      var needLink = env.settings.showDeck || settings.dataSource !== 'icue';
      if (needLink) companion.start(); else companion.stop();
      chooseSource();
      readSensors();
    }
    dirty = true;
  }

  /* ---------- plugins ---------- */
  function onFilePlugin() {
    if (!window.plugins || !window.plugins.Filesystemprovider) return;
    if (fileWatch.ready) return;
    fileWatch.setPlugin(window.plugins.Filesystemprovider);
    if (insideIcue) chooseSource();
  }

  function onFpsPlugin() {
    var p = window.plugins && window.plugins.Fpsdataprovider;
    if (!p || fpsWired) return;
    fpsWired = true;
    var available = !!p.fpsAvailable;
    function setFps(v) { env.rig.fps = available && Number(v) > 0 ? Number(v) : null; dirty = true; }
    function setProc(name) { env.rig.inGame = /star\s*citizen/i.test(String(name || '')); dirty = true; }
    setFps(p.currentFps);
    setProc(p.currentProcess);
    p.fpsUpdated.connect(function (v) { setFps(v); });
    p.fpsAvailabilityChanged.connect(function (a) { available = !!a; setFps(p.currentFps); });
    p.processChanged.connect(function (name) { setProc(name); });
  }

  var SENSORS = [['gpuTempSensor', 'gpuTemp'], ['gpuLoadSensor', 'gpuLoad'], ['cpuTempSensor', 'cpuTemp'], ['cpuLoadSensor', 'cpuLoad']];

  function onSensorPlugin() {
    var p = window.plugins && window.plugins.Sensorsdataprovider;
    if (!p || sensorWired) return;
    sensorWired = true;
    var waiting = {};
    var nextId = 1;
    p.asyncResponse.connect(function (id, value) {
      var cb = waiting[id];
      if (cb) { delete waiting[id]; cb(value); }
    });
    sensorReq = function (sensorId, cb) {
      var id = nextId++;
      waiting[id] = cb;
      try { p.getSensorValue(id, sensorId); } catch (e) { delete waiting[id]; }
    };
    p.sensorValueChanged.connect(function (sensorId, value) {
      for (var i = 0; i < SENSORS.length; i++) {
        if (settings[SENSORS[i][0]] && settings[SENSORS[i][0]] === sensorId) {
          var n = parseFloat(value);
          env.rig[SENSORS[i][1]] = isFinite(n) ? n : null;
          dirty = true;
        }
      }
    });
    readSensors();
  }

  function readSensors() {
    if (!sensorReq) return;
    SENSORS.forEach(function (pair) {
      var id = settings[pair[0]];
      if (!id || typeof id !== 'string') { env.rig[pair[1]] = null; return; }
      sensorReq(id, function (value) {
        var n = parseFloat(value);
        env.rig[pair[1]] = isFinite(n) ? n : null;
        dirty = true;
      });
    });
  }

  /* ---------- keys ---------- */
  function onKey(key, phase) {
    if (env.link.demo) {
      var ds = env.tel && env.tel.data && env.tel.data.ship;
      if (phase !== 'up' && key.id === 'flt.vtol' && ds) setTimeout(function () { ds.vtol = ds.vtol === 'deployed' ? 'retracted' : 'deployed'; dirty = true; }, 1200);
      if (phase !== 'up') setTimeout(function () { VD.ui.keyResult(key.id, true, ''); }, 70);
      return;
    }
    if (companion.state !== 'on') {
      if (phase === 'up') return;
      VD.ui.keyResult(key.id, false, 'link offline');
      if (Date.now() - hintedOffline > 8000) {
        hintedOffline = Date.now();
        VD.ui.toast('Link offline', 'Start Verse Deck Link on this PC', 'warn');
      }
      return;
    }
    if (phase === 'up') { companion.send({ t: 'up', btn: key.id }); return; }
    companion.request(phase === 'down' ? 'down' : 'press', key.id, function (ok, err) {
      VD.ui.keyResult(key.id, ok, ERRORS[err] || err);
      if (!ok && err === 'unbound' && Date.now() - hintedUnbound > 6000) {
        hintedUnbound = Date.now();
        if (key.suggest || key.nokb) VD.ui.toast(key.label + ' has no key yet', 'Close the game, then tray icon > Set up missing keys', 'warn');
        else VD.ui.toast(key.label + ' is not bound', 'Bind it in the game keybindings', 'warn');
      }
    });
  }

  /* ---------- demo (plain browser only) ---------- */
  function startDemo() {
    env.link.demo = true;
    env.link.state = 'on';
    env.game.running = true;
    env.game.focused = true;
    env.log.state = 'watching';
    active = 'demo';
    // Sample telemetry so the demo shows keys lit from the game's state.
    env.tel = { state: 'live', data: {
      me: { move: 'seated', seat: 'Pilot', role: 'pilot', uec: 625175, hp: 100, op: 'flight',
        o2: 1, food: 84, water: 61, temp: 36.6, bpm: 74, g: 1, press: 1, air: true, out: 21 },
      ship: { cls: 'DRAK_Corsair', make: 'Drake', type: 'spaceship', landed: false, gear: 'retracted', vtol: 'retracted', mode: 'navigation', spooled: true,
        power: { plant: true, engines: true, weapons: false, shields: true, coolers: true, life: true, gravity: true, sensors: true },
        ifcs: { coupled: true, cruise: false, gsafe: true, esp: true, limiter: true, gcomp: true, prox: true },
        lights: true, speed: 212, h2: 0.82, qfuel: 0.64, warn: {} },
      weapons: { guns: 4, ready: 4, powered: 4, decoy: 48, noise: 5 } } };
    var dtd = VD.demoTradeData ? VD.demoTradeData() : null;
    if (dtd) { env.trade = dtd.trade; env.tradeCat = dtd.cat; }
    if (VD.demoMiningData) env.mining = VD.demoMiningData();
    if (params.demo === 'standby') { env.link.state = 'off'; env.link.demo = false; env.game.running = false; env.log.hint = 'Watching ' + logPath() + '. Telemetry appears as soon as Star Citizen writes to its log.'; return; }
    function rig() {
      var t = Date.now() / 1000;
      env.rig.fps = 74 + Math.sin(t / 3) * 14 + Math.sin(t * 1.7) * 4;
      env.rig.gpuTemp = 67 + Math.sin(t / 9) * 5;
      env.rig.gpuLoad = 91 + Math.sin(t / 2.3) * 7;
      env.rig.cpuTemp = 62 + Math.sin(t / 7) * 6;
      env.rig.cpuLoad = 48 + Math.sin(t / 4.1) * 16;
      env.rig.inGame = true;
      dirty = true;
    }
    rig();
    setInterval(rig, 1000);
    if (params.demo === 'live') {
      demoStop = VD.demo.play(function (line) { ingest([line]); }, function () { resetSession(); });
    } else {
      var until = params.until ? Number(params.until) : VD.demo.CUT;
      replay(VD.demo.lines(Date.now() - until * 1000, until));
      lastActivity = Date.now();
    }
  }

  function stopDemo() {
    if (!env.link.demo && active !== 'demo') return;
    if (demoStop) { demoStop(); demoStop = null; }
    env.link.demo = false;
    env.link.state = 'off';
    env.game.running = false;
    env.game.focused = false;
    active = '';
    resetSession();
  }

  /* ---------- lifecycle ---------- */
  // Start-up timings (ms since the page started), sent to the tray's log once connected.
  var bootT = { icue: -1, link: -1, sent: false };
  function sendBoot() {
    if (bootT.sent || companion.state !== 'on' || bootT.icue < 0) return;
    bootT.sent = true;
    companion.send({ t: 'boot', icue: bootT.icue, link: bootT.link, now: Math.round(performance.now()) });
    perf.boot();
  }

  function onIcueReady(payload) {
    if (bootT.icue < 0) { bootT.icue = Math.round(performance.now()); sendBoot(); }
    if (!insideIcue) {
      insideIcue = true;
      stopDemo();
    }
    try { if (typeof iCUE !== 'undefined' && iCUE && iCUE.fpsLimit) VD.fpsLimit = Number(iCUE.fpsLimit) || 30; } catch (e) { /* default */ }
    onFilePlugin();
    onFpsPlugin();
    onSensorPlugin();
    applySettings(payload);
  }

  function flag(name) {
    try { return !!Function('return typeof ' + name + ' !== "undefined" && ' + name)(); } catch (e) { return false; }
  }

  function bootCheck(attempt) {
    if (flag('pluginFilesystemprovider_initialized')) onFilePlugin();
    if (flag('pluginFpsdataprovider_initialized')) onFpsPlugin();
    if (flag('pluginSensorsdataprovider_initialized')) onSensorPlugin();
    if (flag('iCUE_initialized')) { onIcueReady(); return; }
    if (attempt < 20) { setTimeout(function () { bootCheck(attempt + 1); }, 100); return; }
    // Not inside iCUE and no tray app: show the scripted preview.
    if (!insideIcue && companion.state !== 'on') startDemo();
  }

  function tick() {
    var now = Date.now();
    var live;
    if (env.link.demo) live = true;
    else if (active === 'companion') live = env.game.running;
    else live = now - lastActivity < 300000 || env.rig.inGame;
    if (live !== env.log.live) { env.log.live = live; dirty = true; }
    if (!dirty) return;
    dirty = false;
    var r0 = performance.now();
    VD.ui.render(st.data, env);
    perf.note(performance.now() - r0);
  }

  /* ---------- start-up and wake-up timings, written to the tray's log ----------
     iCUE keeps the page running while its screen is not shown. This records when the page is shown again,
     how long the next render and the next painted frame take, and any long stalls in the following 5 s. */
  var perf = (function () {
    var since = -1, worst = 0, renders = 0, stalls = 0, stallMs = 0;
    function say(text) { if (companion.state === 'on') companion.send({ t: 'perf', text: text }); }
    try {
      new PerformanceObserver(function (list) {
        if (since < 0) return;
        list.getEntries().forEach(function (e) { stalls++; stallMs += e.duration; });
      }).observe({ entryTypes: ['longtask'] });
    } catch (e) { /* not supported */ }
    function shown() {
      since = performance.now(); worst = 0; renders = 0; stalls = 0; stallMs = 0;
      var t0 = since;
      dirty = true;
      requestAnimationFrame(function () { requestAnimationFrame(function () {
        var paint = Math.round(performance.now() - t0);
        setTimeout(function () {
          say('shown: first frame ' + paint + ' ms, ' + renders + ' renders in 5 s (slowest ' + Math.round(worst) + ' ms), ' +
            stalls + ' stalls (' + Math.round(stallMs) + ' ms)');
          since = -1;
        }, 5000);
      }); });
    }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') shown();
      else say('hidden after ' + Math.round(performance.now() / 1000) + ' s');
    });
    return {
      note: function (ms) { if (since >= 0) { renders++; if (ms > worst) worst = ms; } },
      boot: function () { say('loaded ' + document.visibilityState); if (document.visibilityState === 'visible') shown(); }
    };
  })();

  function boot() {
    if (booted) return;
    booted = true;
    VD.ui.init({ onKey: onKey, onLayout: onLayout, onTrade: function (m) {
      var msg = { t: 'trade' };
      for (var k in m) if (Object.prototype.hasOwnProperty.call(m, k)) msg[k] = m[k];
      if (env.link.demo) { if (VD.demoTrade) VD.demoTrade(env, msg); dirty = true; return; }
      if (companion.state === 'on') companion.send(msg);
    }, onMining: function (m) {
      var msg = { t: 'mining' };
      for (var k in m) if (Object.prototype.hasOwnProperty.call(m, k)) msg[k] = m[k];
      if (env.link.demo) { if (VD.demoMining) VD.demoMining(env, msg); dirty = true; return; }
      if (companion.state === 'on') companion.send(msg);
    } });
    VD.ui.setDeck(VD.defaultDeck);
    if (!params.demo) VD.ui.setLayout(loadLayout());
    if (params.still) document.getElementById('app').classList.add('still');
    VD.fx.init(document.getElementById('fx'), null);
    applySettings();
    if (params.view) VD.ui.setView(params.view);
    if (params.screen) VD.ui.setScreen(Number(params.screen) || 0);
    setInterval(tick, 125);
    setInterval(function () { dirty = true; }, 1000);
    // Connect to Verse Deck Link straight away. iCUE's ready event can come seconds later, and the
    // link does not depend on it. The demo (params.demo) never connects.
    if (!params.demo) companion.start();
    bootCheck(0);
  }

  VD.main = {
    boot: boot,
    onIcueReady: onIcueReady,
    onSettings: function (payload) { if (insideIcue) applySettings(payload); else onIcueReady(payload); },
    onFilePlugin: onFilePlugin,
    onFpsPlugin: onFpsPlugin,
    onSensorPlugin: onSensorPlugin,
    /** Test hook: feed a telemetry message ({ state, data }) as the tray app would. */
    setTel: function (t) { env.tel = { state: (t && t.state) || 'off', data: (t && t.data) || null }; dirty = true; },
    /** Test hook: feed a trade message as the tray app would. */
    setTrade: function (t) { env.trade = t; dirty = true; },
    setTradeCat: function (c) { env.tradeCat = c; dirty = true; },
    setMining: function (m) { env.mining = m; dirty = true; }
  };
})(globalThis.VD = globalThis.VD || {});

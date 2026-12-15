/* Verse Deck - the two full-screen pages: Home (big vitals and a tile for every view) and Combat (missile
 * and hit alerts, countermeasures and the keys a fight needs). Both read Star Citizen's telemetry, relayed by
 * Verse Deck Link. What LIVE 4.10 sends, checked against a recorded bounty fight (2026-12-08):
 *   ship.warn.misl  majoron = something is locking on, majorflashing = a missile is in the air
 *   ship.warn.hit   majorflashing for a second or two per hit taken; ship.warn.shld when shields are knocked down
 *   ship.a6         flight mode: 1 NAV, 2 SCM
 *   weapons.decoy / noise / guns / ready / powered, ship.boost, ship.h2, ship.speed, me.hp
 * Hull and shield levels are not sent. */
(function (VD) {
  'use strict';

  VD.icons = VD.icons || {};
  if (!VD.icons.home) VD.icons.home = '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>';
  if (!VD.icons.combat) VD.icons.combat = '<circle cx="12" cy="12" r="7"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/><circle cx="12" cy="12" r="1.5"/>';

  var $ = function (id) { return document.getElementById(id); };
  var cache = {};
  function set(id, v) {
    if (cache[id] === v) return;
    cache[id] = v;
    var el = $(id);
    if (el) el.innerHTML = v;
  }
  function H() { return VD.ui.h; }

  // The cockpit warning lamps, in the order the MFD bezel shows them.
  var LAMPS = [['pwr', 'PWR'], ['wpn', 'WPN'], ['thr', 'THR'], ['shld', 'SHLD'], ['cool', 'COOL'], ['radr', 'RADR'], ['prox', 'PROX'], ['hit', 'HIT'], ['misl', 'MISL']];
  function lampTone(v) {
    if (!v) return '';
    return (/major/.test(v) ? 'red' : 'amber') + (/flash/.test(v) ? ' flash' : '');
  }
  function lampsHtml(warn) {
    var out = '';
    for (var i = 0; i < LAMPS.length; i++) {
      var t = lampTone(warn[LAMPS[i][0]]);
      out += '<span class="lamp' + (t ? ' ' + t : '') + '">' + LAMPS[i][1] + '</span>';
    }
    return out;
  }

  // ---------- telemetry snapshot ----------
  function snap(env) {
    var t = env.tel;
    var live = !!(t && t.state === 'live' && t.data);
    var me = live && t.data.me ? t.data.me : null;
    var sh = live && t.data.ship ? t.data.ship : null;
    var wp = live && t.data.weapons ? t.data.weapons : null;
    var seated = !!(me && me.move === 'seated' && sh && sh.cls);
    var warn = (seated && sh.warn) || {};
    var mode = !sh ? '' : sh.mode ? (sh.mode === 'navigation' ? 'NAV' : 'SCM') : sh.a6 === 1 ? 'NAV' : sh.a6 === 2 ? 'SCM' : '';
    return { live: live, me: me, sh: sh, wp: wp, seated: seated, warn: warn, mode: mode,
      misl: warn.misl ? (/flash/.test(warn.misl) ? 'launch' : 'lock') : '',
      hit: !!warn.hit, shld: !!warn.shld,
      hp: me && typeof me.hp === 'number' ? me.hp : null,
      nv: function (k) { return me && typeof me[k] === 'number' && isFinite(me[k]) ? me[k] : null; },
      decoy: wp && typeof wp.decoy === 'number' ? wp.decoy : null,
      noise: wp && typeof wp.noise === 'number' ? wp.noise : null };
  }

  // Countermeasure levels: amber at a quarter of the most seen in this ship, red when empty.
  var cmMax = { cls: '', decoy: 0, noise: 0 };
  function cmTone(kind, n, cls) {
    if (cmMax.cls !== cls) cmMax = { cls: cls, decoy: 0, noise: 0 };
    if (n === null) return 'na';
    if (n > cmMax[kind]) cmMax[kind] = n;
    if (n <= 0) return 'out';
    return n <= Math.max(1, Math.floor(cmMax[kind] / 4)) ? 'low' : '';
  }

  // ---------- combat state ----------
  var CALM_MS = 30000;
  var cb = { on: false, auto: false, since: 0, lastAlert: 0, hits: 0, startDecoy: null, startNoise: null, endDecoy: null, endNoise: null,
    prevMisl: '', prevHit: false, wasSeated: false, armed: true };
  var envRef = null;

  function openCombat(auto, s) {
    cb.on = true; cb.auto = auto; cb.since = Date.now(); cb.lastAlert = Date.now(); cb.hits = 0;
    cb.startDecoy = s ? s.decoy : null; cb.startNoise = s ? s.noise : null;
    cb.endDecoy = cb.startDecoy; cb.endNoise = cb.startNoise;
    if (VD.ui.closePicker) VD.ui.closePicker();
    cache.cbkeys = null;
    VD.ui.tabs();
  }
  function closeCombat(reason) {
    if (!cb.on) return;
    cb.on = false;
    // Stay closed until things calm down; reopening on the next hit made the screen flip during a fight.
    cb.armed = false;
    VD.ui.tabs();
    if (!reason) return;
    var used = [];
    if (cb.startDecoy !== null && cb.endDecoy !== null && cb.startDecoy > cb.endDecoy) used.push('Decoys ' + (cb.startDecoy - cb.endDecoy));
    if (cb.startNoise !== null && cb.endNoise !== null && cb.startNoise > cb.endNoise) used.push('Noise ' + (cb.startNoise - cb.endNoise));
    used.unshift('Hits taken ' + cb.hits);
    VD.ui.toast(reason === 'lost' ? 'Ship lost' : 'Fight over', used.join('  /  '), reason === 'lost' ? 'bad' : 'good', 7000);
  }

  /** Watches the warnings: retriggers the hit flash, opens the combat screen on the first lock or hit, closes it when calm. */
  function track(s, env, now) {
    var app = $('app');
    var autoOn = env.settings.combatAuto !== false;
    var mislEdge = s.misl && s.misl !== cb.prevMisl;
    var hitEdge = s.hit && !cb.prevHit;
    if (hitEdge) {
      cb.hits += cb.on ? 1 : 0;
      app.classList.remove('fx-hit'); void app.offsetWidth; app.classList.add('fx-hit');
    }
    if (s.misl || s.hit || s.shld) cb.lastAlert = now;
    if (!cb.armed && now - cb.lastAlert > CALM_MS) cb.armed = true;
    var busy = VD.ui.anyHeld && VD.ui.anyHeld();
    if (!cb.on && autoOn && cb.armed && !busy && s.seated && (mislEdge || hitEdge)) {
      openCombat(true, s);
      if (hitEdge) cb.hits = 1;
    }
    if (cb.on) {
      if (s.decoy !== null) { if (cb.startDecoy === null) cb.startDecoy = s.decoy; cb.endDecoy = s.decoy; }
      if (s.noise !== null) { if (cb.startNoise === null) cb.startNoise = s.noise; cb.endNoise = s.noise; }
      var died = cb.wasSeated && s.live && (!s.seated || s.hp === 0);
      if (busy) { /* never close under a finger */ }
      else if (died && cb.auto) closeCombat('lost');
      else if (cb.auto && now - cb.lastAlert > CALM_MS) closeCombat('calm');
    }
    cb.prevMisl = s.misl; cb.prevHit = s.hit; cb.wasSeated = s.seated;
    app.classList.toggle('alert-lock', s.misl === 'lock');
    app.classList.toggle('alert-launch', s.misl === 'launch');
    app.classList.toggle('combat-on', cb.on);
  }

  // ---------- home page ----------
  function ring(pct, tone) {
    var r = 42, c = 2 * Math.PI * r, f = pct === null ? 0 : Math.max(0, Math.min(1, pct / 100));
    return '<svg class="hm-ring ' + tone + '" viewBox="0 0 100 100" aria-hidden="true"><circle class="rb" cx="50" cy="50" r="' + r + '"/>' +
      '<circle class="rf" cx="50" cy="50" r="' + r + '" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + (c * (1 - f)).toFixed(1) + '"/></svg>';
  }
  function bar(label, frac, tone) {
    var ok = typeof frac === 'number' && isFinite(frac);
    return '<div class="hm-bar' + (ok ? '' : ' na') + (tone ? ' ' + tone : '') + '"><span class="k">' + label + '</span><span class="v mono">' + (ok ? Math.round(frac * 100) + '%' : '--') +
      '</span><i><b style="width:' + (ok ? Math.max(0, Math.min(100, frac * 100)).toFixed(0) : 0) + '%"></b></i></div>';
  }
  // A stylised helmet for the Helmet card; it takes the card's colour (green safe, amber harsh, red keep it on).
  var HELMET = '<svg class="hm-helmet" viewBox="0 0 140 124" aria-hidden="true">' +
    '<rect class="ring" x="36" y="96" width="68" height="16" rx="7"/>' +
    '<path class="hs" d="M26 56a44 44 0 1 1 88 0c0 18-9 32-22 40H48c-13-8-22-22-22-40Z"/>' +
    '<rect class="ear" x="16" y="46" width="12" height="26" rx="4"/><rect class="ear" x="112" y="46" width="12" height="26" rx="4"/>' +
    '<path class="visor" d="M38 52c0-14 14-23 32-23s32 9 32 23v10c0 13-14 21-32 21s-32-8-32-21Z"/>' +
    '<path class="glint" d="M48 48c3-7 10-10 19-11"/>' +
    '<path class="trim" d="M52 104h36"/></svg>';
  function card(cls, body) { return '<div class="hm-card ' + cls + '">' + body + '</div>'; }

  function homeVitals(S, env, s, x) {
    var h = H(), esc = h.esc;
    var sh = s.sh, wp = s.wp;
    // Ship / who
    var who = s.seated || S.ship.inSeat
      ? '<div class="k">' + esc(x.seatTxt) + (S.ship.maker || S.ship.mfr ? h.SEP + esc(S.ship.maker || S.ship.mfr) : '') + '</div><div class="big">' + esc(S.ship.name || (sh && sh.cls) || 'Ship') + '</div>'
      : '<div class="k">' + esc(x.seatTxt) + '</div><div class="big' + (x.has ? '' : ' idle') + '">' + esc(S.session.handle || (x.has ? 'Citizen' : 'Standby')) + '</div>';
    var mode = s.seated && s.mode ? '<div class="hm-mode"><span class="' + (s.mode === 'SCM' ? 'on' : '') + '">SCM</span><span class="' + (s.mode === 'NAV' ? 'on nav' : '') + '">NAV</span></div>' : '';
    var pw = sh && s.seated && sh.power ? sh.power : null;
    var pdot = function (n, on) { return '<span class="pd' + (on ? ' on' : '') + '">' + n + '</span>'; };
    var power = pw ? '<div class="hm-pw">' + pdot('PWR', pw.plant) + pdot('ENG', pw.engines) + pdot('WPN', pw.weapons) + pdot('SHD', pw.shields) + '</div>' : '';
    // In a ship: gear, landed and lights as tags. On foot: how you move, CrimeStat, the last ship and the session so far.
    var tg = function (txt, tone) { return '<span class="hm-chip' + (tone ? ' ' + tone : '') + '">' + txt + '</span>'; };
    var cs = s.me && typeof s.me.cs === 'number' ? s.me.cs : 0;
    var crime = cs > 0 ? tg('CRIMESTAT ' + cs, 'bad') : '';
    var extra = '';
    if (s.seated && sh) {
      var gearTxt = { deployed: 'GEAR DOWN', deploying: 'GEAR LOWERING', retracting: 'GEAR RAISING', retracted: 'GEAR UP' }[sh.gear];
      extra = '<div class="hm-chips">' + (gearTxt ? tg(gearTxt, sh.gear === 'deployed' ? 'good' : sh.gear === 'retracted' ? '' : 'warn') : '') +
        (typeof sh.landed === 'boolean' ? tg(sh.landed ? 'LANDED' : 'FLYING', '') : '') +
        (typeof sh.lights === 'boolean' ? tg(sh.lights ? 'LIGHTS ON' : 'LIGHTS OFF', sh.lights ? 'good' : '') : '') + crime + '</div>';
    } else if (x.has) {
      var moveTxt = s.me ? { on_foot: 'ON FOOT', onfoot: 'ON FOOT', eva: 'EVA', seated: 'SEATED' }[s.me.move] : '';
      var L = S.ledger;
      var st = function (k, v, tone) { return '<div class="hm-kv' + (tone ? ' ' + tone : '') + '"><span class="k">' + k + '</span><b class="mono">' + v + '</b></div>'; };
      var earned = L.earned + L.received;
      extra = '<div class="hm-chips">' + (moveTxt ? tg(moveTxt, moveTxt === 'EVA' ? 'warn' : '') : '') + crime +
        (S.status.injuries.length ? tg('INJURED', 'warn') : '') + '</div>' +
        (S.ship.name ? '<div class="hm-line"><span class="k">LAST SHIP</span>' + esc(S.ship.name) + '</div>' : '') +
        '<div class="hm-stats">' + st('EARNED', earned ? '+' + h.compact(earned) : '0', earned ? 'good' : '') + st('SPENT', L.spent ? '-' + h.compact(L.spent) : '0', '') +
        st('CONTRACTS', S.contract.completed + (S.contract.failed ? ' / ' + S.contract.failed + ' failed' : ''), '') +
        st('DEATHS', String(S.status.deaths), S.status.deaths ? 'bad' : '') + '</div>';
    }
    var shipCard = card('hm-ship', who + extra + mode + power);

    // Body: health, pulse and body temperature, food and water.
    var hp = s.hp;
    var hpTone = hp === null ? 'na' : hp < 35 ? 'bad' : hp < 70 ? 'warn' : 'good';
    var food = s.nv('food'), water = s.nv('water'), bpm = s.nv('bpm'), temp = s.nv('temp'), drunk = s.nv('drunk');
    var level = function (v) { return v === null ? '' : v < 10 ? 'bad' : v < 25 ? 'warn' : ''; };
    var kv = function (k, v, unit, tone) { return '<div class="hm-kv' + (tone ? ' ' + tone : '') + '"><span class="k">' + k + '</span><b class="mono">' + v + (unit ? '<small>' + unit + '</small>' : '') + '</b></div>'; };
    var tempTone = temp === null ? '' : temp >= 39 || temp <= 35 ? 'bad' : temp >= 38 || temp <= 35.8 ? 'warn' : '';
    var tag = S.status.incap ? '<span class="hm-tag bad">DOWNED</span>' : S.status.injuries.length ? '<span class="hm-tag warn">INJURED</span>' :
      drunk ? '<span class="hm-tag warn">INTOXICATED</span>' : '';
    var hpCard = card('hm-body', '<div class="hb-top"><div class="hb-ring">' + ring(hp, hpTone) +
      '<div class="hm-ringv"><b class="mono ' + hpTone + '">' + (hp === null ? '--' : Math.round(hp)) + '</b><small>HEALTH</small></div></div>' +
      '<div class="hb-side">' + kv('PULSE', bpm === null ? '--' : Math.round(bpm), 'BPM', bpm !== null && bpm >= 140 ? 'warn' : '') +
      kv('BODY', temp === null ? '--' : temp.toFixed(1), '&deg;C', tempTone) + tag + '</div></div>' +
      bar('FOOD', food === null ? null : food / 100, level(food)) + bar('WATER', water === null ? null : water / 100, level(water)));

    // Suit and air: can the helmet come off here, suit oxygen, outside temperature, gravity and pressure.
    var air = s.me && typeof s.me.air === 'boolean' ? s.me.air : null;
    var out = s.nv('out'), g = s.nv('g'), press = s.nv('press'), o2 = s.nv('o2'), rad = s.nv('rad');
    var harsh = out !== null && (out >= 45 || out <= -20);
    var verdict = air === null ? ['na', 'Unknown', 'Needs live telemetry'] : !air ? ['bad', 'Keep it on', 'No breathable air here'] :
      harsh ? ['warn', 'Air OK, harsh', 'Breathable, but ' + Math.round(out) + '&deg;C outside'] : ['good', 'Safe to remove', 'Breathable air'];
    var airCard = card('hm-air ' + verdict[0], '<div class="k">HELMET</div><div class="hm-helm">' + HELMET + '<div class="hm-verdict ' + verdict[0] + '">' + verdict[1] + '</div>' +
      '<div class="sub">' + verdict[2] + (rad ? ' &middot; <span class="warn">radiation ' + rad + '</span>' : '') + '</div></div>' +
      '<div class="hm-envs">' + kv('OUTSIDE', out === null ? '--' : Math.round(out), '&deg;C', harsh ? 'warn' : '') +
      kv('GRAVITY', g === null ? '--' : g.toFixed(2), 'G', '') + kv('PRESSURE', press === null ? '--' : press.toFixed(2), 'ATM', press !== null && press < 0.5 ? 'warn' : '') + '</div>' +
      bar('SUIT O2', o2, o2 !== null && o2 < 0.15 ? 'bad' : o2 !== null && o2 < 0.35 ? 'warn' : ''));

    // Flight
    var flt = s.seated && sh
      ? '<div class="k">SPEED</div><div class="big mono">' + (typeof sh.speed === 'number' ? Math.round(sh.speed) : '--') + '<small>M/S</small></div>' +
        bar('H2 FUEL', sh.h2, sh.h2 < 0.15 ? 'bad' : sh.h2 < 0.3 ? 'warn' : '') + bar('BOOST', sh.boost, '') +
        (typeof sh.qfuel === 'number' ? bar('QT FUEL', sh.qfuel, sh.qfuel < 0.2 ? 'warn' : '') : '')
      : '<div class="k">FLIGHT</div><div class="big idle">Not flying</div><div class="sub">Speed, fuel and boost show at the helm</div>';
    var fltCard = card('hm-flt' + (s.seated ? '' : ' off'), flt);

    // Countermeasures and guns live on the Combat screen, not here.

    // Where and what
    var a = S.contract.active, o = S.contract.objective;
    var qs = S.qt.state;
    var where = '<div class="k">' + esc(S.loc.system ? S.loc.system : 'POSITION') + '</div><div class="big' + (S.loc.name ? '' : ' idle') + '">' + esc(S.loc.name || 'Unknown') + '</div>' +
      '<div class="chips">' + x.chips + '</div>' +
      (qs === 'plotted' ? '<div class="hm-line hot"><span class="k">QT</span>' + esc(S.qt.destName || '') + '</div>' : '') +
      '<div class="hm-line"><span class="k">' + (a ? 'CONTRACT' : 'CONTRACTS') + '</span>' + esc(a ? (o ? (o.done ? 'Done: ' : '') + o.text : a.name) : (S.contract.completed + ' done / ' + S.contract.failed + ' failed')) + '</div>';
    var whereCard = card('hm-where', where);

    var lamps = '<div class="hm-lamps' + (s.seated ? '' : ' off') + '">' + lampsHtml(s.warn) + '</div>';
    return shipCard + hpCard + airCard + fltCard + whereCard + lamps;
  }

  var VIEW_ICON = { flight: 'ship', work: 'mining', ground: 'rover', foot: 'helmet' };
  function homeTiles() {
    var h = H(), views = VD.ui.views(), here = VD.ui.here(), out = '';
    var tile = function (attr, ic, label, sub, cls) {
      return '<div class="hm-tile' + (cls ? ' ' + cls : '') + '" ' + attr + '>' + (cls && cls.indexOf('here') >= 0 ? '<span class="here">Here</span>' : '') +
        h.icon(ic) + '<span class="tl">' + h.esc(label) + '</span><span class="ts">' + h.esc(sub) + '</span></div>';
    };
    var SUB = { flight: 'Flight, power, targets', work: 'Mining and salvage', ground: 'Vehicles', foot: 'Suit, weapons, comms' };
    for (var i = 0; i < views.length; i++) {
      var v = views[i];
      out += tile('data-go="' + h.esc(v.id) + '"', (VD.icons[v.icon] && v.icon) || VIEW_ICON[v.id] || 'hud', v.label, SUB[v.id] || '', v.id === here ? 'here' : '');
    }
    out += tile('data-go="data"', 'system', 'Data', 'Nav, contracts, rig', 'data');
    out += tile('data-go="trade"', 'trade', 'Trade', 'Cargo runs and prices', 'trd');
    out += tile('data-go="@combat"', 'combat', 'Combat', 'Missiles, decoys, hits', 'cbt');
    return out;
  }

  function renderHome(S, env, s, x) {
    var h = H();
    var d = new Date(x.now);
    var wallet = s.me && isFinite(Number(s.me.uec)) ? 'aUEC ' + Math.round(Number(s.me.uec)).toLocaleString('en-US') : '';
    set('hm-top', '<div class="hm-brand">' + h.icon('home') + '<b>VERSE DECK</b></div>' +
      '<div class="hm-st"><span class="k">SESSION</span><b class="mono">' + (x.has ? h.dur(x.end - S.session.start) : '--:--') + '</b></div>' +
      '<div class="hm-st"><span class="k">CLOCK</span><b class="mono">' + h.pad2(d.getHours()) + ':' + h.pad2(d.getMinutes()) + '</b></div>' +
      '<div class="hm-st"><span class="k">FPS</span><b class="mono">' + (x.fpsOk ? Math.round(env.rig.fps) : '--') + '</b></div>' +
      '<div class="grow"></div>' +
      (wallet ? '<div class="hm-st"><span class="k">WALLET</span><b class="mono">' + wallet + '</b></div>' : '') +
      '<div class="hm-st"><span class="k">TELEMETRY</span><b class="' + (s.live ? 'good' : 'dim') + '">' + (s.live ? 'LIVE' : env.tel && env.tel.state === 'unavailable' ? 'NOT ON' : 'OFF') + '</b></div>');
    set('hm-vit', homeVitals(S, env, s, x));
    set('hm-nav', homeTiles());
  }

  // ---------- combat screen ----------
  // Four across: targets and gimbals; guns, missiles and Arm More side by side, then Decoupled; the Danger keys last.
  var CB_KEYS = ['tgt.attacker', 'tgt.hostile', 'tgt.reticle', 'gun.gimbal', 'gun.guns', 'gun.missiles', 'gun.more', 'flt.decouple',
    'emr.eject', 'emr.destruct', 'emr.exit'];
  /** The parts with keys are only rebuilt when the deck or the binds change, so a held key is never replaced mid-press. */
  function combatKeys() {
    var h = H();
    var dec = h.findKey('tgt.decoy') || h.findKey('gun.decoy'), noi = h.findKey('tgt.noise') || h.findKey('gun.noise');
    var cm = function (key, kind) {
      if (!key) return '<div class="cb-cm na"><span class="kl">No ' + kind + ' key</span></div>';
      return h.keyHtml(key, { cls: 'cb-cm ' + kind, inner: h.icon(kind) + '<span class="kl">' + h.esc(key.label) + '</span><span class="cb-n mono" id="cb-n-' + kind + '">--</span>' });
    };
    var acts = '';
    for (var i = 0; i < CB_KEYS.length; i++) { var k = h.findKey(CB_KEYS[i]); if (k) acts += h.keyHtml(k); }
    return { cm: cm(dec, 'decoy') + cm(noi, 'noise'), acts: acts };
  }

  function renderCombat(S, env, s, x) {
    var h = H();
    var parts = combatKeys();
    var sig = parts.cm + parts.acts;
    if (cache.cbkeys !== sig) {
      cache.cbkeys = sig;
      $('cb-cmw').innerHTML = parts.cm;
      $('cb-acts').innerHTML = parts.acts;
    }
    var cls = s.sh ? s.sh.cls : '';
    var put = function (kind, n) {
      var el = $('cb-n-' + kind);
      if (el) el.textContent = n === null ? '--' : String(n);
      var btn = el ? el.closest('.cb-cm') : null;
      if (btn) {
        var t = cmTone(kind, n, cls);
        btn.classList.toggle('low', t === 'low');
        btn.classList.toggle('out', t === 'out');
      }
    };
    put('decoy', s.decoy); put('noise', s.noise);
    var cmw = $('cb-cmw');
    if (cmw) cmw.classList.toggle('urgent', s.misl === 'launch');

    var state = s.misl === 'launch' ? ['launch', 'MISSILE INBOUND', 'Fire decoys and noise, break hard']
      : s.misl === 'lock' ? ['lock', 'LOCK ON', 'Something is locking on to you']
      : s.hit ? ['hit', 'TAKING HITS', s.shld ? 'Shields are down' : 'Find the attacker']
      : s.shld ? ['hit', 'SHIELDS DOWN', 'Shield warning is lit']
      : !s.live ? ['off', 'NO TELEMETRY', 'Combat alerts need the game\'s telemetry']
      : !s.seated ? ['off', 'NOT IN A SHIP', 'Alerts start when you take a seat']
      : ['clear', 'CLEAR', cb.auto ? 'Closes after 30 s with no warnings' : 'Tap Exit to go back'];
    var cbEl = $('combat');
    if (cbEl) cbEl.setAttribute('data-state', state[0]);
    var quiet = cb.auto && state[0] === 'clear' ? Math.max(0, Math.ceil((CALM_MS - (x.now - cb.lastAlert)) / 1000)) : -1;
    set('cb-alert', '<div class="cb-sig">' + h.icon(state[0] === 'launch' || state[0] === 'lock' ? 'missile' : state[0] === 'hit' ? 'danger' : 'shield') + '</div>' +
      '<div class="cb-word">' + state[1] + '</div><div class="cb-sub">' + h.esc(quiet >= 0 ? 'Closing in ' + quiet + ' s' : state[2]) + '</div>' +
      '<div class="cb-lamps">' + lampsHtml(s.warn) + '</div>');

    var sh = s.sh, wp = s.wp;
    var hpTone = s.hp === null ? '' : s.hp < 35 ? 'bad' : s.hp < 70 ? 'warn' : 'good';
    var st = function (k, v, tone) { return '<div class="cb-st' + (tone ? ' ' + tone : '') + '"><span class="k">' + k + '</span><b class="mono">' + v + '</b></div>'; };
    set('cb-stats', st('HITS', cb.hits, cb.hits ? 'bad' : '') +
      st('GUNS', wp && wp.guns ? wp.ready + '/' + wp.guns : '--', wp && wp.guns && wp.ready < wp.guns ? 'warn' : '') +
      st('HEALTH', s.hp === null ? '--' : Math.round(s.hp) + '%', hpTone) +
      st('MODE', s.mode || '--', s.mode === 'NAV' ? 'warn' : '') +
      st('SPEED', sh && typeof sh.speed === 'number' ? Math.round(sh.speed) : '--', '') +
      st('COUPLED', !sh || !sh.ifcs ? '--' : sh.ifcs.coupled ? 'ON' : 'OFF', !sh || !sh.ifcs ? '' : sh.ifcs.coupled ? 'good' : 'warn') +
      '<div class="cb-bars">' + bar('BOOST', sh ? sh.boost : null, '') + bar('H2', sh ? sh.h2 : null, sh && sh.h2 < 0.15 ? 'bad' : '') + '</div>');
    set('cb-head', '<span class="cb-tag">' + h.icon('combat') + 'COMBAT</span><span class="cb-ship">' + h.esc(S.ship.name || (sh && sh.cls) || '') + '</span>' +
      '<span class="cb-mode">' + (cb.auto ? 'AUTO' : 'MANUAL') + '</span><span class="grow"></span>' +
      '<span class="cb-btn" data-cbt="home">' + h.icon('home') + 'Home</span><span class="cb-btn exit" data-cbt="exit">' + h.icon('cross') + 'Exit</span>');
  }

  function render(S, env, x) {
    envRef = env;
    var s = snap(env);
    track(s, env, x.now);
    if (VD.ui.view() === 'home' || cb.on) renderHome(S, env, s, x);
    if (cb.on) renderCombat(S, env, s, x);
    else if (VD.ui.view() === 'trade' && VD.tradeScreen) VD.tradeScreen.render(env);
  }

  function toggleCombat() {
    if (cb.on) { closeCombat(''); return; }
    openCombat(false, envRef ? snap(envRef) : null);
  }

  function wire() {
    var home = $('home'), combat = $('combat');
    if (home) home.addEventListener('pointerdown', function (e) {
      var el = e.target.closest ? e.target.closest('[data-go]') : null;
      if (!el) return;
      e.preventDefault();
      var go = el.getAttribute('data-go');
      if (go === '@combat') toggleCombat(); else VD.ui.setView(go);
    });
    if (combat) combat.addEventListener('pointerdown', function (e) {
      var el = e.target.closest ? e.target.closest('[data-cbt]') : null;
      if (!el) return;
      e.preventDefault();
      var what = el.getAttribute('data-cbt');
      closeCombat('');
      if (what === 'home') VD.ui.setView('home');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();

  VD.screens = {
    render: render,
    toggleCombat: toggleCombat,
    combatOn: function () { return cb.on; }
  };
})(globalThis.VD = globalThis.VD || {});

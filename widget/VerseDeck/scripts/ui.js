/* Verse Deck - DOM rendering. Reads the session state and writes it into the status bar, the
 * control groups, the ticker and the telemetry panels. */
(function (VD) {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var cache = {};
  var deck = null;          // normalised: { views: [...], groups: { id: group } }
  var viewId = 'home';      // a view id, 'data' for the telemetry panels, 'home' for the start page or 'trade' for the trade screen
  function fullPage(id) { return id === 'data' || id === 'home' || id === 'trade'; }
  var lastDeckView = {};    // context -> the view last used for it
  var screens = [];         // the current view's blocks, split into as many screens as the slot needs
  var screenIdx = 0;
  var layoutSig = '';
  var userPickedAt = 0;
  var lastCtx = null;
  var hereView = '';      // the view that suits where the game says you are (seat, vehicle, on foot), marked on its tab
  // Grid mode draws every block as a plain key grid, so more of them fit on one screen. Kept in this
  // widget's own storage; when that is empty the deck starts with the drawn panels.
  var GRID_KEY = 'versedeck.grid';
  var gridMode = false;
  try { gridMode = window.localStorage.getItem(GRID_KEY) === '1'; } catch (e) { /* storage is not available */ }
  var deckShown = true;
  var topFeedKey = '';
  var toastTimer = 0;
  var onKey = function () {};
  var onTrade = function () {};
  var onLayout = function () {};
  var held = {};
  var latched = {}; // `latch` keys held down until tapped again: key id -> true
  var telSt = {};   // key id -> true / false, from the game's telemetry (absent: the game does not say)
  var telKey = '';
  var telGear = {}, gearKey = '';  // flt.gear / flt.vtol -> deployed, deploying, retracting or retracted (from telemetry)
  var mining = null, mineKey = ''; // the mining reader's last message from Verse Deck Link
  var onMining = function () {};
  var jobArm = { id: '', at: 0 };  // a refinery job tapped once (tap again to remove it)
  var picks = {};           // view id -> { base, groups }: the blocks the user put in that view's slots
  var pickSlot = -1;        // the slot whose block list is open, or -1
  var pickTimer = 0;
  var pickersOn = true;

  // Blocks that show information instead of keys. Their content is rebuilt on every render.
  var INFO = {
    feed: { label: 'Event Feed', icon: 'contract' },
    nav: { label: 'Navigation', icon: 'nav' },
    ops: { label: 'Contract', icon: 'objective' },
    rig: { label: 'Rig', icon: 'system' },
    trade: { label: 'Trade', icon: 'trade' }
  };
  var INFO_IDS = ['feed', 'nav', 'ops', 'rig', 'trade'];
  var infoHtml = { feed: '', nav: '', ops: '', rig: '', trade: '' };
  var tradeArm = 0;       // when Clear hold was tapped once (a second tap within 4 s clears)
  var CHEVRON = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7"/></svg>';
  // Vehicles that drive (or hover) rather than fly, for the Ground view. Matched in display names, class names
  // (GRIN_PTV, TMBL_Cyclone_TR) and seat names (TMBL_Nova_Dashboard_Driver), so an underscore counts as a break.
  var GROUND = /(^|[^a-z0-9])(ursa|cyclone|nova|ballista|centurion|spartan|storm|lynx|roc|mule|stv|ptv|utv|csv|mtc|mdc|mxc|g12[ar]?|ranger|nox|dragonfly|pulse|x1|hoverquad)(?=[^a-z0-9]|$)/i;
  // More of them from Verse Deck Link, which reads the ground vehicle label in the UEX database (sent with the Trade catalog).
  var groundRx = null, groundKey = '';
  function setGround(words) {
    var ok = [], i;
    for (i = 0; words && i < words.length; i++) if (/^[a-z0-9]{3,20}$/.test(words[i])) ok.push(words[i]);
    var key = ok.join('|');
    if (key === groundKey) return;
    groundKey = key;
    groundRx = key ? new RegExp('(^|[^a-z0-9])(' + key + ')(?=[^a-z0-9]|$)', 'i') : null;
  }
  function isGround(s) { return GROUND.test(s) || !!(groundRx && groundRx.test(s)); }

  function esc(s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function text(id, v) {
    v = String(v);
    if (cache[id] === v) return;
    cache[id] = v;
    var el = $(id);
    if (el) el.textContent = v;
  }
  function html(id, v) {
    if (cache[id] === v) return false;
    cache[id] = v;
    var el = $(id);
    if (el) el.innerHTML = v;
    return true;
  }
  function cls(id, name, on) {
    var k = id + '|' + name;
    on = !!on;
    if (cache[k] === on) return;
    cache[k] = on;
    var el = $(id);
    if (el) el.classList.toggle(name, on);
  }
  function icon(name) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (VD.icons[name] || VD.icons.hud) + '</svg>';
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function dur(ms) {
    if (!(ms > 0)) return '00:00';
    var s = Math.floor(ms / 1000);
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return h > 0 ? h + ':' + pad2(m) + ':' + pad2(sec) : pad2(m) + ':' + pad2(sec);
  }
  function hhmm(ts) { var d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function compact(n) {
    var a = Math.abs(n);
    if (a >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e7) return (n / 1e6).toFixed(1) + 'M';
    return VD.state.money(n);
  }
  /** The key combo a deck key will send. `bind` comes from the companion; without it the deck default is shown. */
  function keyBind(key) {
    if (key.bind !== undefined && key.bind !== null) return key.bind;
    return key.keys || key.suggest || '';
  }
  // Keys the game presses itself (Star Citizen 5.0, through Verse Deck Link) work without a keybind.
  var direct = {}, directKey = '';
  function setActs(ids) {
    var next = {}, key = (ids || []).join(',');
    if (key === directKey) return;
    directKey = key;
    for (var i = 0; ids && i < ids.length; i++) next[ids[i]] = 1;
    direct = next;
    if (deck) { cache.groups = null; renderDeck(); }
  }
  /** True when a press can't do anything: no keybind, and the game doesn't take the action directly. */
  function needsKey(key) { return !key.seq && !keyBind(key) && !direct[key.id]; }
  function bindLabel(key) {
    if (key.seq) return 'MACRO';
    var b = keyBind(key);
    if (!b) return direct[key.id] ? 'DIRECT' : key.suggest ? 'SET UP' : 'UNBOUND';
    return b.replace(/mouse1/g, 'LMB').replace(/mouse2/g, 'RMB').replace(/mouse3/g, 'MMB')
      .replace(/np_/g, 'NUM').replace(/lbracket/g, '[').replace(/rbracket/g, ']').replace(/backspace/g, 'BKSP')
      .replace(/comma/g, ',').replace(/period/g, '.').replace(/slash/g, '/')
      .replace(/\+/g, '+').toUpperCase();
  }

  /* ---------- deck model ---------- */
  function normalise(d) {
    var groups = {};
    var order = [];
    var list = d.groups || d.pages || [];
    for (var i = 0; i < list.length; i++) {
      var g = list[i];
      if (!g || !g.id || !g.keys) continue;
      groups[g.id] = g;
      order.push(g);
    }
    var views = [];
    var given = d.views || [];
    for (var v = 0; v < given.length; v++) {
      var vw = given[v];
      if (!vw || !vw.id || !vw.groups) continue;
      var ids = [], pins = [];
      for (var j = 0; j < vw.groups.length; j++) if (INFO[vw.groups[j]] || groups[vw.groups[j]]) ids.push(vw.groups[j]);
      var pl = vw.pinned || [];
      for (var q = 0; q < pl.length; q++) if (groups[pl[q]] && ids.indexOf(pl[q]) < 0) pins.push(pl[q]);
      if (ids.length) views.push({ id: vw.id, label: vw.label || vw.id, short: vw.short || vw.label || vw.id, context: vw.context || 'any', icon: vw.icon || '',
        groups: ids, pinned: pins, base: ids.join(',') });
    }
    if (!views.length) {
      // An older deck.json that only lists pages: one view for ship pages and one for the rest.
      var ship = [], foot = [];
      for (var n = 0; n < order.length; n++) (order[n].context === 'foot' ? foot : ship).push(order[n].id);
      if (ship.length) views.push({ id: 'ship', label: 'Ship', short: 'SHIP', context: 'ship', groups: ship, pinned: [], base: ship.join(',') });
      if (foot.length) views.push({ id: 'foot', label: 'On Foot', short: 'FOOT', context: 'foot', groups: foot, pinned: [], base: foot.join(',') });
    }
    return { views: views, groups: groups, order: order };
  }

  function blockExists(id) { return !!(INFO[id] || (deck && deck.groups[id])); }
  function blockLabel(id) {
    if (INFO[id]) return INFO[id].label;
    var g = deck.groups[id];
    return g.label || g.title || g.id;
  }

  /** The blocks in a view's slots: the user's picks when they still fit the view, else its defaults. */
  function slotsOf(view) {
    var p = picks[view.id];
    if (!p || p.base !== view.base || !p.groups || p.groups.length !== view.groups.length) return view.groups;
    var seen = {};
    for (var i = 0; i < p.groups.length; i++) {
      var id = p.groups[i];
      if (!blockExists(id) || seen[id] || view.pinned.indexOf(id) >= 0) return view.groups;
      seen[id] = true;
    }
    return p.groups;
  }

  /** Every block that can be put in a slot: ship blocks, on-foot blocks, then the information blocks. */
  function pickable() {
    var pinned = {}, out = [], i;
    for (i = 0; i < deck.views.length; i++) for (var j = 0; j < deck.views[i].pinned.length; j++) pinned[deck.views[i].pinned[j]] = true;
    for (var pass = 0; pass < 2; pass++) {
      for (i = 0; i < deck.order.length; i++) {
        var g = deck.order[i];
        if (pinned[g.id] || deck.groups[g.id] !== g) continue;
        var foot = g.kind === 'foot' || g.context === 'foot';
        if (foot === (pass === 1)) out.push({ id: g.id, kind: foot ? 'foot' : 'ship', icon: g.icon || (g.keys[0] && g.keys[0].icon) || 'hud' });
      }
    }
    for (i = 0; i < INFO_IDS.length; i++) out.push({ id: INFO_IDS[i], kind: 'info', icon: INFO[INFO_IDS[i]].icon });
    return out;
  }

  function currentView() {
    if (!deck || fullPage(viewId)) return null;
    for (var i = 0; i < deck.views.length; i++) if (deck.views[i].id === viewId) return deck.views[i];
    return deck.views[0] || null;
  }

  function findKey(id) {
    if (!deck) return null;
    for (var g in deck.groups) {
      var ks = deck.groups[g].keys;
      for (var j = 0; j < ks.length; j++) if (ks[j].id === id) return ks[j];
    }
    return null;
  }

  function keyEls(id) {
    var out = [];
    var list = document.querySelectorAll('[data-key]');
    for (var i = 0; i < list.length; i++) if (list[i].getAttribute('data-key') === id) out.push(list[i]);
    return out;
  }

  /* ---------- layout: how many groups fit on one screen ---------- */
  function metrics() {
    var main = $('main'), probe = $('probe'), app = $('app');
    var u = probe ? probe.getBoundingClientRect().width / 100 : 7;
    if (!(u > 0)) u = 7;
    var W = main.clientWidth, H = main.clientHeight;
    var vertical = app.clientWidth < app.clientHeight * 0.99;
    return { u: u, W: W, H: H, vertical: vertical };
  }

  /** Size of one group in the current slot: columns and rows of keys, and its cost against the capacity. */
  function shape(id, m, rows) {
    var info = !!INFO[id];
    var n = info ? 0 : gridKeys(deck.groups[id]).length;
    // Blocks with their own drawn layout use it in a wide slot with three rows of room, unless Grid mode is on.
    if (!info && !gridMode && STYLED[id] && !m.vertical && rows === 3) return { id: id, gc: 5, gr: 3, cost: 5, styled: true };
    if (m.vertical) {
      var gc = info ? 4 : Math.min(4, Math.max(1, n));
      var gr = info ? 3 : Math.ceil(n / gc);
      return { id: id, gc: gc, gr: gr, cost: gr + 0.4, flat: gr * 0.85 };
    }
    var cols = info ? (rows === 3 ? 3 : 4) : Math.max(1, Math.ceil(n / rows));
    return { id: id, gc: cols, gr: rows, cost: cols };
  }

  /** Splits shapes into the fewest contiguous screens that fit, as evenly as possible. */
  function partition(shapes, cap) {
    var n = shapes.length;
    if (!n) return [];
    var total = 0, i;
    for (i = 0; i < n; i++) total += shapes[i].cost;
    for (var k = Math.max(1, Math.ceil(total / cap - 1e-9)); k <= n; k++) {
      var best = null, bestMax = Infinity;
      // try every way to cut the list into k runs (n is small)
      (function walk(start, left, cuts, worst) {
        if (left === 1) {
          var sum = 0;
          for (var a = start; a < n; a++) sum += shapes[a].cost;
          if (sum > cap + 1e-9 && n - start > 1) return;
          var w = Math.max(worst, sum);
          if (w < bestMax) { bestMax = w; best = cuts.slice(); }
          return;
        }
        var run = 0;
        for (var e = start; e <= n - left; e++) {
          run += shapes[e].cost;
          if (run > cap + 1e-9 && e > start) break;
          cuts.push(e + 1);
          walk(e + 1, left - 1, cuts, Math.max(worst, run));
          cuts.pop();
        }
      })(0, k, [], 0);
      if (best) {
        var out = [], from = 0;
        best.push(n);
        for (i = 0; i < best.length; i++) { out.push(shapes.slice(from, best[i])); from = best[i]; }
        return out;
      }
    }
    return shapes.map(function (s) { return [s]; });
  }

  function computeScreens() {
    var view = currentView();
    if (!view) return [];
    var m = metrics();
    var rows = m.H >= m.u * 52 ? 3 : 2;
    var slots = slotsOf(view);
    var shapes = [], pins = [], pinCost = 0, i;
    for (i = 0; i < slots.length; i++) {
      var s = shape(slots[i], m, rows);
      s.slot = i;
      shapes.push(s);
    }
    // Pinned blocks are on every screen, so they come off the room the slots can share.
    for (i = 0; i < view.pinned.length; i++) {
      var ps = shape(view.pinned[i], m, rows);
      ps.slot = -1; ps.pinned = true;
      pins.push(ps);
      pinCost += ps.flat || ps.cost;
    }
    var cap = m.vertical ? Math.max(3.4, m.H / (m.u * 17.5)) : Math.max(1, Math.floor(m.W / (m.u * (rows === 3 ? 17.6 : 13.6))));
    var out = partition(shapes, Math.max(1, cap - pinCost));
    for (i = 0; i < out.length; i++) out[i] = out[i].concat(pins);
    return out;
  }

  /* ---------- deck rendering ---------- */
  function headHtml(s, label, note) {
    if (s.pinned || !pickersOn) {
      return '<div class="ghead"><span class="gtag">' + esc(label) + '</span><span class="gnote">' + esc(note || '') + '</span></div>';
    }
    return '<div class="ghead"><div class="slotpick" data-slot="' + s.slot + '"><span class="gtag">' + esc(label) + '</span>' + CHEVRON + '</div></div>';
  }

  /** One key. `o` (optional): cls - extra classes, inner - replaces the icon and name, art / sub / pips - a big card. */
  function keyHtml(key, o) {
    o = o || {};
    var unbound = needsKey(key);
    var body = o.inner !== undefined ? o.inner
      : (o.art ? VD.art.use(o.art) : icon(key.icon)) + '<span class="kl' + (/[^\s\/]{11,}/.test(key.label) ? ' long' : '') + '">' + esc(key.label) + '</span>' +
        (AIR_KEYS[key.id] && o.art ? '<span class="kair">' + airWord(key.id) + '</span>' : '') +
        (o.sub ? '<span class="ksub"' + (AIR_KEYS[key.id] ? ' data-def="' + esc(o.sub) + '"' : '') + '>' + esc((AIR_KEYS[key.id] && airSub()) || o.sub) + '</span>' : '') + (o.pips ? '<span class="kpips"><i></i><i></i><i></i><i></i></span>' : '');
    return '<button type="button" class="key' + (key.tone ? ' ' + esc(key.tone) : '') + (o.cls ? ' ' + o.cls : '') + (unbound ? ' unbound' : '') +
      (latched[key.id] ? ' latched' : '') + (telSt[key.id] === true && !FLIPS[key.id] ? ' live-on' : '') + gearCls(key.id) + (AIR_KEYS[key.id] ? airCls() : '') + '" data-key="' + esc(key.id) + '">' +
      '<span class="kp"></span><span class="kb">' + esc(bindLabel(key)) + '</span>' +
      (key.confirm || key.mode === 'hold' ? '<span class="kh">HOLD</span>' : key.mode === 'latch' ? '<span class="kh">' + (latched[key.id] ? 'HELD' : 'TAP') + '</span>' : '') + body + gearChip(key.id) +
      (AIR_KEYS[key.id] && !o.art ? '<span class="kgs kair">' + airWord(key.id) + '</span>' : '') + '</button>';
  }

  /* ---------- the air where you stand, on the Suit keys ----------
   * The mobiGlas figure and the helmet keys take the colour of the air: green safe, red none, amber breathable but
   * extreme. Colour is about the air only: the game does not say whether the helmet is on, hence the word on each key. */
  var AIR_KEYS = { 'suit.mobi': 1, 'suit.helmet': 1, 'suit.stow': 1 };
  var air = { s: 'na', out: null }, airKey = 'na|';
  /** { s: na / good / warn / bad, out: outside temperature or null } from the telemetry's `me`. Home's Helmet card uses it too. */
  function airOf(me) {
    var out = me && typeof me.out === 'number' && isFinite(me.out) ? me.out : null;
    if (!me || typeof me.air !== 'boolean') return { s: 'na', out: out };
    return { s: !me.air ? 'bad' : out !== null && (out >= 45 || out <= -20) ? 'warn' : 'good', out: out };
  }
  function airCls() { return air.s === 'na' ? '' : ' air-' + air.s; }
  function airTemp() { return Math.round(air.out) + '\u00b0C'; }
  function airWord(id) {
    if (air.s === 'na') return '';
    if (id === 'suit.mobi') return { good: 'SAFE', warn: 'HARSH', bad: 'UNSAFE' }[air.s];
    return air.s === 'good' ? 'AIR OK' : air.s === 'bad' ? 'NO AIR' : airTemp();
  }
  function airSub() { return { na: '', good: 'Helmet can come off', warn: airTemp() + ' outside', bad: 'Keep helmet on' }[air.s]; }
  function paintAir(t) {
    var next = airOf(t && t.state === 'live' && t.data ? t.data.me : null);
    var k = next.s + '|' + (next.s === 'warn' ? Math.round(next.out) : '');
    if (k === airKey) return;
    airKey = k;
    air = next;
    for (var id in AIR_KEYS) {
      var els = keyEls(id);
      for (var i = 0; i < els.length; i++) {
        els[i].classList.remove('air-good', 'air-warn', 'air-bad');
        if (air.s !== 'na') els[i].classList.add('air-' + air.s);
        var w = els[i].querySelector('.kair'), sub = els[i].querySelector('.ksub[data-def]');
        if (w) w.textContent = airWord(id);
        if (sub) sub.textContent = airSub() || sub.getAttribute('data-def');
      }
    }
  }

  /* ---------- landing gear and VTOL, as the game reports them ----------
   * Down: the key turns green. Moving: it flashes amber. Up: it stays plain. A chip on the key says which. */
  var GEAR_FIELD = { 'flt.gear': 'gear', 'flt.vtol': 'vtol' };
  var GEAR_WORDS = {
    'flt.gear': { deployed: 'DOWN', deploying: 'LOWERING', retracting: 'RAISING', retracted: 'UP' },
    'flt.vtol': { deployed: 'ON', deploying: 'TURNING ON', retracting: 'TURNING OFF', retracted: 'OFF' }
  };
  function gearStates(t) {
    var st = {};
    if (!t || t.state !== 'live' || !t.data || !t.data.ship) return st;
    for (var id in GEAR_FIELD) { var v = t.data.ship[GEAR_FIELD[id]]; if (v && GEAR_WORDS[id][v]) st[id] = v; }
    return st;
  }
  function gearCls(id) {
    var v = telGear[id];
    if (id === 'flt.vtol' && vtol.dead[telShip]) return vtol.note === 'FAILED' ? ' gs-fail' : ' gs-none';
    if (id === 'flt.vtol' && vtol.note === 'FAILED') return ' gs-fail';
    return !v ? '' : v === 'deployed' ? ' gs-down' : v === 'retracted' ? ' gs-up' : ' gs-moving';
  }
  function gearText(id) {
    if (id === 'flt.vtol' && vtol.note) return vtol.note;
    if (id === 'flt.vtol' && vtol.dead[telShip]) return 'NO DATA';
    return telGear[id] ? GEAR_WORDS[id][telGear[id]] : '';
  }
  function gearChip(id) { var v = gearText(id); return v ? '<span class="kgs">' + esc(v) + '</span>' : ''; }

  /* Some ships send a VTOL reading that never moves (always on), or none. So every press is answered on the key (SENT or
   * FAILED), and when the reading has not moved VTOL_WAIT after a press, that ship's reading is not believed: the key says
   * NO DATA rather than a wrong ON or OFF, until the reading is seen to move. */
  var VTOL_WAIT = 6000;
  var vtol = { note: '', noteTimer: 0, judgeTimer: 0, movedAt: 0, dead: {} };
  var vtolSet = false;   // Link knows VTOL from what it last sent, so there is no reading to doubt
  var telShip = '';   // class name of the ship in the telemetry
  function vtolPressed(ok) {
    vtol.note = ok ? 'SENT' : 'FAILED';
    clearTimeout(vtol.noteTimer);
    vtol.noteTimer = setTimeout(function () { vtol.note = ''; drawGear('flt.vtol'); }, 2500);
    drawGear('flt.vtol');
    if (!ok || !telShip) return;
    var at = Date.now(), ship = telShip;
    clearTimeout(vtol.judgeTimer);
    vtol.judgeTimer = setTimeout(function () {
      if (telShip !== ship || vtolSet || vtol.movedAt >= at) return;
      vtol.dead[ship] = true;
      drawGear('flt.vtol');
      if (lastTel) applyTel(lastTel);
    }, VTOL_WAIT);
  }
  /** Repaints the gear and VTOL keys when what the game reports changes. */
  function paintGear(next, ship, set) {
    var k = ship + JSON.stringify(next) + (set ? 1 : 0);
    if (k === gearKey) return;
    gearKey = k;
    var prev = telGear, was = telShip;
    telGear = next;
    telShip = ship;
    vtolSet = set;
    if (set) delete vtol.dead[ship];
    if (was === ship && prev['flt.vtol'] && next['flt.vtol'] && prev['flt.vtol'] !== next['flt.vtol']) {
      vtol.movedAt = Date.now();
      delete vtol.dead[ship];
    }
    for (var id in GEAR_FIELD) drawGear(id);
  }
  function drawGear(id) {
    var els = keyEls(id), c = gearCls(id), txt = gearText(id);
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      el.classList.remove('gs-down', 'gs-up', 'gs-moving', 'gs-none', 'gs-fail');
      if (c) el.classList.add(c.trim());
      var chip = el.querySelector('.kgs');
      if (!txt) { if (chip) chip.parentNode.removeChild(chip); continue; }
      if (!chip) { chip = document.createElement('span'); chip.className = 'kgs'; el.appendChild(chip); }
      chip.textContent = txt;
    }
  }

  /* ---------- the mining readout: the rock, the hold and refinery jobs ----------
   * Verse Deck Link reads the game's SCAN RESULTS and CARGO panels and the refinery terminal (the game
   * reports none of this), and sends {t:'mining', active, status, scan, cargo, quote, jobs}. */
  function clock(ms) {
    var d = new Date(ms), h = d.getHours();
    return ((h + 11) % 12 + 1) + ':' + pad2(d.getMinutes()) + ' ' + (h < 12 ? 'AM' : 'PM');
  }
  function left(ms) {
    var m = Math.max(0, Math.round(ms / 60000));
    return m >= 60 ? Math.floor(m / 60) + 'h ' + pad2(m % 60) + 'm' : m + 'm';
  }
  function shortStation(s) {
    var m = /^([A-Z]{2,4}-L\d)\b/.exec(s || '');
    return m ? m[1] : (s || 'Refinery').replace(/ Station$/i, '');
  }
  var MINE_STATUS = {
    off: 'Start Star Citizen to read the scanner',
    waiting: 'Bring the game to the front to read the scanner',
    reading: 'Point the mining laser at a rock to scan it',
    idle: 'Point the mining laser at a rock to scan it',
    error: 'The screen reader hit an error (see link.log)'
  };
  function grp(v) { return Math.round(v).toLocaleString('en-US'); }
  function miningHtml(m) {
    var now = Date.now(), out = '', i;
    var sc = m && m.scan, cg = m && m.cargo, jobs = (m && m.jobs) || [], q = m && m.quote;
    if (sc) {
      var parts = (sc.parts || []).slice().sort(function (a, b) { return b.pct - a.pct; }).slice(0, 3), rows = '';
      for (i = 0; i < parts.length; i++) {
        var p = parts[i], inert = /inert/i.test(p.n);
        rows += '<div class="mi-p' + (inert ? ' inert' : '') + '"><i style="width:' + Math.max(2, Math.min(100, p.pct)).toFixed(1) + '%"></i>' +
          '<span class="n">' + esc(p.n.replace(/ \((Ore|Raw)\)$/i, '')) + '</span>' + (p.q && !inert ? '<span class="q">Q' + p.q + '</span>' : '') +
          '<span class="pc">' + (p.pct >= 10 ? Math.round(p.pct) : p.pct.toFixed(1)) + '%</span></div>';
      }
      var stat = function (k, v) { return '<div class="mi-st"><small>' + k + '</small><b>' + v + '</b></div>'; };
      var diff = sc.diff ? sc.diff.toLowerCase().replace(/\s+/g, '') : '';
      out += '<div class="mi-rock' + (now - sc.at > 90000 ? ' stale' : '') + '"><div class="mi-h"><span class="mi-k">Rock</span><b>' + esc(sc.ore.replace(/ \((Ore|Raw)\)$/i, '')) + '</b>' +
        (sc.diff ? '<span class="mi-diff d-' + esc(diff) + '">' + esc(sc.diff) + '</span>' : '') + '</div>' +
        '<div class="mi-stats">' + stat('Mass', grp(sc.mass)) + stat('Resist', sc.res != null ? sc.res + '%' : '--') +
        stat('Instab', sc.inst != null ? sc.inst : '--') + stat('Size', sc.scu != null ? sc.scu + ' SCU' : '--') + '</div>' +
        '<div class="mi-parts">' + rows + '</div>' +
        '<div class="mi-val">' + (sc.value ? '<span>Worth refined</span><b>' + grp(sc.value) + '</b><small>aUEC</small>'
          : '<span>' + (sc.ok ? 'No UEX price for this ore' : 'Reading the scan...') + '</span>') + '</div></div>';
    } else {
      out += '<div class="mi-rock none"><div class="mi-h"><span class="mi-k">Rock</span><b>No scan yet</b></div><p>' +
        esc(m ? (MINE_STATUS[m.status] || MINE_STATUS.idle) : 'Needs Verse Deck Link 2.4 or newer') + '</p></div>';
    }
    if (cg) {
      var pct = cg.cap > 0 ? Math.min(100, 100 * cg.used / cg.cap) : 0;
      out += '<div class="mi-hold"><span class="mi-k">Hold</span><div class="bar' + (pct >= 90 ? ' full' : '') + '"><i style="width:' + pct.toFixed(1) + '%"></i></div>' +
        '<b>' + (Math.round(cg.used * 10) / 10) + '</b><small>/ ' + Math.round(cg.cap) + ' SCU</small></div>';
    }
    var list = jobs.slice().sort(function (a, b) { return a.ready - b.ready; });
    if (list.length || q) {
      out += '<div class="mi-jobs"><span class="mi-k">Refinery' + (list.length > 2 ? ' · ' + list.length + ' jobs' : '') + '</span>';
      for (i = 0; i < Math.min(2, list.length); i++) {
        var j = list[i], done = j.ready <= now, armed = jobArm.id === j.id && now - jobArm.at < 3000;
        out += '<div class="mi-job' + (done ? ' done' : '') + (armed ? ' armed' : '') + '" data-mjob="' + esc(j.id) + '">' +
          '<b>' + esc(shortStation(j.station)) + '</b><span>' + (armed ? 'Tap again to remove' : done ? 'Ready since ' + clock(j.ready) : 'Ready ' + clock(j.ready)) + '</span>' +
          '<em>' + (done ? 'READY' : left(j.ready - now)) + '</em></div>';
      }
      if (q && !list.length) out += '<div class="mi-job quote"><b>Quote</b><span>' + num(q.cost) + ' aUEC · ' + left(q.mins * 60000) + '</span><em>CONFIRM</em></div>';
      out += '</div>';
    }
    return out;
  }
  /** Refreshes the mining readout on screen when its text changes (the countdown moves once a minute). */
  function applyMining(m) {
    mining = m || null;
    var html = miningHtml(mining);
    if (html === mineKey) return;
    mineKey = html;
    var els = document.querySelectorAll('.mn-info');
    for (var i = 0; i < els.length; i++) els[i].innerHTML = html;
  }

  /* ---------- styled blocks: every key block except Danger has its own drawn panel ----------
   * Each builder gets `f(id)` (a key of the block, or null) and returns the block's body, or null
   * when a key it needs is missing (an edited deck.json), so the block falls back to the key grid.
   * Every control is still an element with data-key, so touch and key results work as for the grid. */
  var segOn = {};   // two-way switches (SCM / NAV): true after an odd number of sends; cycle switches: the step they are on
  var lastPick = {}; // block id -> the shield face, weapon slot, MFD view, weapon mode or emote sent last, drawn lit

  function all(f, ids) { for (var i = 0; i < ids.length; i++) if (!f(ids[i])) return false; return true; }
  function label(t) { return '<div class="skg">' + esc(t) + '</div>'; }
  function keysOf(f, ids, cls) { var out = ''; for (var i = 0; i < ids.length; i++) out += keyHtml(f(ids[i]), cls ? { cls: cls } : null); return out; }
  function hero(key, art, sub) { return keyHtml(key, { cls: 'hero', art: art, sub: sub, pips: true }); }
  /** A switch with one lit segment per position: two for a flip (SCM / NAV), three for a cycle (1st / 3rd / far). */
  function seg(key, names) {
    var pos = segPos(key.id), inner = '';
    for (var i = 0; i < names.length; i++) inner += '<span class="so' + (i === pos ? ' on' : '') + '">' + esc(names[i]) + '</span>';
    return keyHtml(key, { cls: 'seg' + (pos === names.length - 1 ? ' alt' : ''), inner: inner });
  }
  function segPos(id) { return CYCLES[id] ? (segOn[id] || 0) : (segOn[id] ? 1 : 0); }
  /** Redraw a switch's lit segment after a send or a telemetry change. */
  function drawSeg(el, pos) {
    var so = el.querySelectorAll('.so');
    for (var i = 0; i < so.length; i++) so[i].classList.toggle('on', i === pos);
    el.classList.toggle('alt', pos === so.length - 1);
  }
  /** The two-column panel: a big card, a switch and one large key on the left, two labelled groups on the right. */
  function panel(f, o) {
    return '<div class="sk sk-two' + (o.cls ? ' ' + o.cls : '') + '"><div class="skc">' + hero(f(o.hero), o.art, o.sub) + label(o.leftLabel) +
      (o.seg ? seg(f(o.seg), o.segs) : keyHtml(f(o.wide), { cls: 'wide' })) +
      (o.big2 ? '<div class="sk-bigs">' + keyHtml(f(o.big), { cls: 'big' }) + keyHtml(f(o.big2), { cls: 'big' }) + '</div>' : keyHtml(f(o.big), { cls: 'big' })) + '</div>' +
      '<div class="skc">' + label(o.gridLabel) + '<div class="sk-land">' + keyHtml(f(o.tall), { cls: 'tall' }) + keysOf(f, o.grid) + '</div>' +
      label(o.rowLabel) + '<div class="sk-row">' + keysOf(f, o.row) + '</div></div></div>';
  }
  function svgText(cls, x, y, t) { return '<text class="' + cls + '" x="' + x + '" y="' + y + '">' + esc(t) + '</text>'; }

  var FACES = [
    { id: 'shd.fwd', name: 'FRONT', d: 'M98 59 A150 150 0 0 1 262 59 L240 92 A110 110 0 0 0 120 92 Z', x: 180, y: 26 },
    { id: 'shd.back', name: 'BACK', d: 'M98 341 A150 150 0 0 0 262 341 L240 308 A110 110 0 0 1 120 308 Z', x: 180, y: 378 },
    { id: 'shd.left', name: 'LEFT', d: 'M53 118 A150 150 0 0 0 53 282 L86 260 A110 110 0 0 1 86 140 Z', x: 92, y: 198 },
    { id: 'shd.right', name: 'RIGHT', d: 'M307 118 A150 150 0 0 1 307 282 L274 260 A110 110 0 0 0 274 140 Z', x: 268, y: 198 }
  ];
  // The weapon rack: one card per carried slot, each with a drawing of what sits there.
  var RACK = [
    { id: 'wpn.primary', d: 'Back slot', art: '<path d="M4 18h58l6-4h22l4 3h18l6 3-6 3H96l-5 3H70l-4 9h-9l2-9H44l-5 6H27l2-6H4z"/><path d="M70 14V9h14v5"/>' },
    { id: 'wpn.secondary', d: 'Second long gun', art: '<path d="M6 19h64l4-3h34l6 3-6 3H76l-4 2H54l-6 10H36l5-10H20l-4 4H6z"/><path d="M78 16v-4h20v4"/>' },
    { id: 'wpn.sidearm', d: 'Hip holster', art: '<path d="M34 10h52l4 3v6H66l-2 3h-6l-4 14H40l5-17H34z"/><path d="M58 22a4 4 0 0 0 6 0"/>' },
    { id: 'wpn.gadget', d: 'Multitool, medgun, grenade', art: '<path d="M30 14h26l6 4h18l4 4-4 4H62l-6 4H42l-3 8h-9l3-8h-3z"/><circle cx="96" cy="22" r="8"/><path d="M96 10v-3h4"/>' }
  ];
  function rackCard(f, sl) {
    var key = f(sl.id);
    return keyHtml(key, { cls: 'wsel wcard' + (lastPick.wpn === key.id ? ' on' : ''), inner:
      '<svg class="wart" viewBox="0 0 120 44" aria-hidden="true">' + sl.art + '</svg>' +
      '<span class="kl">' + esc(key.label) + '</span><span class="ksub">' + esc(sl.d) + '</span>' });
  }

  function faceHtml(f, face, grp) {
    var key = f(face.id);
    var on = lastPick[grp] === face.id;
    return '<g class="face' + (on ? ' on' : '') + (needsKey(key) ? ' unbound' : '') + '" data-key="' + esc(key.id) + '"><path class="fp" d="' + face.d + '"/>' +
      svgText('fl', face.x, face.y, face.name) + svgText('fb', face.x, face.y + 16, bindLabel(key)) + '</g>';
  }
  // MFD views in bezel order (four on top, four below), with the word on the glass and the page drawing.
  var MFD_VIEWS = ['mfd.self', 'mfd.target', 'mfd.scan', 'mfd.comms', 'mfd.ifcs', 'mfd.config', 'mfd.diag', 'mfd.power'];
  var MFD_PAGE = {
    'mfd.self': { tab: 'Self', pg: 'self', d: 'Your ship\'s parts, power and heat' },
    'mfd.target': { tab: 'Target', pg: 'target', d: 'The target you have locked' },
    'mfd.scan': { tab: 'Scan', pg: 'scan', d: 'Ping and read what is out there' },
    'mfd.comms': { tab: 'Comms', pg: 'comms', d: 'Calls, hails and channels' },
    'mfd.ifcs': { tab: 'IFCS', pg: 'ifcs', d: 'Flight control settings' },
    'mfd.config': { tab: 'Config', pg: 'config', d: 'Ship settings' },
    'mfd.diag': { tab: 'Diag', pg: 'diag', d: 'Damage and faults' },
    'mfd.power': { tab: 'Power', pg: 'power', d: 'Power and coolant routing' }
  };
  /** The MFD glass: the view labels beside their bezel keys, and the page for the view sent last.
   * The game does not report which view a screen shows, so this is only what the deck sent. */
  function glassHtml() {
    var cur = lastPick.mfd, key = cur ? findKey(cur) : null;
    var tabs = function (ids, cls) {
      var out = '<div class="gtabs ' + cls + '">';
      for (var i = 0; i < ids.length; i++) out += '<span' + (ids[i] === cur ? ' class="on"' : '') + '>' + esc(MFD_PAGE[ids[i]].tab) + '</span>';
      return out + '</div>';
    };
    var dots = '';
    for (var i = 0; i < MFD_VIEWS.length; i++) dots += '<i' + (MFD_VIEWS[i] === cur ? ' class="on"' : '') + '></i>';
    var page = key
      ? VD.art.use('pg-' + MFD_PAGE[cur].pg, 'pg') + '<div class="gt"><small>Last sent' + (keyBind(key) ? ' · ' + esc(bindLabel(key)) : '') + '</small><b>' + esc(key.label) + '</b><span>' + esc(MFD_PAGE[cur].d) + '</span></div>'
      : VD.art.use('pg-idle', 'pg') + '<div class="gt"><small>Cockpit screens</small><b>Pick a view</b><span>The keys round the glass send a view to the highlighted screen</span></div>';
    return tabs(MFD_VIEWS.slice(0, 4), 't') + '<div class="gpage"><span class="gside l">Prev view</span>' + page +
      '<span class="gside r">Next view</span><div class="gdots">' + dots + '</div></div>' + tabs(MFD_VIEWS.slice(4), 'b');
  }

  // Two-way things the game does not report: the deck flips its drawing on each send, like the SCM / NAV switch.
  var FLIPS = { 'flt.mode': 1, 'sys.lights': 1, 'sys.lightamp': 1, 'sys.scan': 1 };
  // Keys that step through more than two states, with the number of steps. On foot, F4 goes 1st -> 3rd -> far 3rd -> 1st.
  var CYCLES = { 'suit.cam': 3 };
  function rnd(key, o) { o = o || {}; return '<div class="sk-rw">' + keyHtml(key, { cls: 'rnd' + (o.cls ? ' ' + o.cls : ''), inner: o.inner }) + '</div>'; }
  function lbl(key) { return '<span class="kl">' + esc(key.label) + '</span>'; }
  /** A flip switch: a lever drawn over or back each time the key is sent, with a lamp that is lit when it is over. */
  function flip(key) {
    // A slanted track with a sliding block: left is off, right is on.
    return keyHtml(key, { cls: 'sw' + (segOn[key.id] ? ' alt' : ''), inner: lbl(key) +
      '<span class="trk"><i class="knob"></i></span><span class="pos"><span>Off</span><span>On</span></span>' });
  }
  var RETICLE = '<svg class="rt" viewBox="0 0 120 120" aria-hidden="true"><path d="M10 34V10h24M86 10h24v24M110 86v24H86M34 110H10V86" stroke-width="4"/>' +
    '<circle cx="60" cy="60" r="26" stroke-width="2"/><path d="M60 22v16M60 82v16M22 60h16M82 60h16" stroke-width="3"/><circle cx="60" cy="60" r="3" fill="currentColor"/></svg>';
  var MISSILE = '<svg viewBox="0 0 40 140" aria-hidden="true"><path d="M20 4 28 22V112L36 128H4L12 112V22Z"/><path d="M12 40H28"/></svg>';
  // The cycle keys as a contact list: the colour and mark of the contacts each one steps through.
  var CONTACTS = [
    { id: 'tgt.hostile', c: 'hst', d: 'Red contacts' },
    { id: 'tgt.attacker', c: 'atk', d: 'Who is shooting you' },
    { id: 'tgt.friendly', c: 'frn', d: 'Party and allies' },
    { id: 'tgt.all', c: 'all', d: 'Everything in range' }
  ];
  var EMOTES = ['emo.wave', 'emo.salute', 'emo.cheer', 'emo.clap', 'emo.agree', 'emo.disagree', 'emo.point', 'emo.come', 'emo.wait', 'emo.laugh', 'emo.dance', 'emo.sit'];
  /** The emote wheel: one slice per emote, each a key; the one sent last is lit. */
  function wheelHtml(f) {
    var c = 220, R = 214, r = 74, n = EMOTES.length, out = '';
    var pt = function (a, rad) { return (c + rad * Math.sin(a)).toFixed(1) + ' ' + (c - rad * Math.cos(a)).toFixed(1); };
    for (var i = 0; i < n; i++) {
      var key = f(EMOTES[i]);
      var a0 = (i - 0.5) * 2 * Math.PI / n + 0.012, a1 = (i + 0.5) * 2 * Math.PI / n - 0.012, am = i * 2 * Math.PI / n;
      var tx = c + 148 * Math.sin(am), ty = c - 148 * Math.cos(am);
      out += '<g class="wdg' + (lastPick.emo === key.id ? ' on' : '') + (needsKey(key) ? ' unbound' : '') + '" data-key="' + esc(key.id) + '">' +
        '<path d="M' + pt(a0, R) + ' A' + R + ' ' + R + ' 0 0 1 ' + pt(a1, R) + ' L' + pt(a1, r) + ' A' + r + ' ' + r + ' 0 0 0 ' + pt(a0, r) + ' Z"/>' +
        svgText('wl', tx.toFixed(1), ty.toFixed(1), key.label.toUpperCase()) + svgText('wb', tx.toFixed(1), (ty + 17).toFixed(1), bindLabel(key)) + '</g>';
    }
    return '<svg class="wheel" viewBox="0 0 440 440" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' + out +
      '<circle class="hub" cx="220" cy="220" r="64"/>' + svgText('wh', 220, 215, 'EMOTE') + svgText('wn', 220, 238, n + ' SLOTS') + '</svg>';
  }

  // The salvage heads from behind: two heads on their arms, beams down to the hull, the gap between them marked.
  var SALV_GAP = '<svg class="svg-gap" viewBox="0 0 200 120" aria-hidden="true">' +
    '<path class="hull" d="M8 104h184"/><path class="hull dim" d="M8 112h184"/>' +
    '<path class="arm" d="M100 8v14M100 22L52 34M100 22l48 12"/>' +
    '<rect class="head" x="40" y="32" width="24" height="16" rx="3"/><rect class="head" x="136" y="32" width="24" height="16" rx="3"/>' +
    '<path class="beam" d="M46 48l-4 56M58 48l4 56M142 48l-4 56M154 48l4 56"/>' +
    '<path class="gap" d="M60 78h80M68 72l-8 6 8 6M132 72l8 6-8 6"/></svg>';

  // The power groups the game reports, for the Power lamp board.
  var PW_GROUPS = [
    { id: 'plant', name: 'Power plant', icon: 'power' }, { id: 'engines', name: 'Engines', icon: 'thruster' },
    { id: 'weapons', name: 'Weapons', icon: 'weapon' }, { id: 'shields', name: 'Shields', icon: 'shield' },
    { id: 'coolers', name: 'Coolers', icon: 'cooler' }, { id: 'life', name: 'Life support', icon: 'life' },
    { id: 'gravity', name: 'Gravity', icon: 'gravity' }, { id: 'sensors', name: 'Sensors', icon: 'scan' }
  ];
  var pwSt = {};   // power group -> true / false while the game reports it
  function pwCls(id) { return id in pwSt ? (pwSt[id] ? ' on' : ' off') : ''; }
  function pwWord(id) { return id in pwSt ? (pwSt[id] ? 'ON' : 'OFF') : '&ndash;'; }
  function lamp(id) { return '<i class="pw-dot' + pwCls(id) + '" data-pw="' + id + '"></i>'; }
  /** Light the power lamps from telemetry: on, off, or blank when the game does not say. */
  function paintPower(t) {
    var p = t && t.state === 'live' && t.data && t.data.ship && t.data.ship.power, next = {};
    if (p) for (var i = 0; i < PW_GROUPS.length; i++) { var id = PW_GROUPS[i].id; if (typeof p[id] === 'boolean') next[id] = p[id]; }
    if (JSON.stringify(next) === JSON.stringify(pwSt)) return;
    pwSt = next;
    var els = document.querySelectorAll('[data-pw]');
    for (var j = 0; j < els.length; j++) {
      var g = els[j].getAttribute('data-pw');
      els[j].classList.toggle('on', pwSt[g] === true);
      els[j].classList.toggle('off', pwSt[g] === false);
      var b = els[j].querySelector('b');
      if (b) b.innerHTML = pwWord(g);
    }
  }

  var STYLED = {
    flt: function (f) {
      if (!all(f, ['flt.ready', 'flt.mode', 'flt.qt', 'flt.jump', 'flt.gear', 'flt.atc', 'flt.vtol', 'flt.dock', 'flt.exit', 'flt.decouple', 'flt.cruise', 'flt.gsafe', 'flt.esp'])) return null;
      return panel(f, { hero: 'flt.ready', art: 'ship-solid', sub: 'All systems on', leftLabel: 'Master mode', seg: 'flt.mode', segs: ['SCM', 'NAV'], big: 'flt.qt', big2: 'flt.jump',
        gridLabel: 'Landing & seat', tall: 'flt.gear', grid: ['flt.atc', 'flt.vtol', 'flt.dock', 'flt.exit'],
        rowLabel: 'Assists', row: ['flt.decouple', 'flt.cruise', 'flt.gsafe', 'flt.esp'] });
    },
    suit: function (f) {
      if (!all(f, ['suit.mobi', 'suit.cam', 'suit.freecam', 'suit.helmet', 'suit.stow', 'suit.wipe', 'suit.torch', 'suit.thought', 'suit.map', 'suit.inv', 'suit.loot', 'suit.med'])) return null;
      return panel(f, { hero: 'suit.mobi', art: 'suit-solid', sub: 'Contracts / apps', leftLabel: 'View', seg: 'suit.cam', segs: ['1st', '3rd', 'Far'], big: 'suit.freecam',
        gridLabel: 'Helmet & light', tall: 'suit.helmet', grid: ['suit.stow', 'suit.wipe', 'suit.torch', 'suit.thought'],
        rowLabel: 'Items & maps', row: ['suit.map', 'suit.inv', 'suit.loot', 'suit.med'] });
    },
    // Two tool sides, each drawn round what it works on: tap the rock to fire the laser; the beam keys are the salvage heads.
    // Mining: the mode and laser strip, the module rack beside the rock you fire at, jettison under it.
    mine: function (f) {
      if (!all(f, ['mine.mode', 'mine.lasertype', 'mine.laser', 'mine.mod1', 'mine.mod2', 'mine.mod3', 'mine.jettison'])) return null;
      var hex = '';
      for (var i = 1; i <= 3; i++) hex += keyHtml(f('mine.mod' + i), { cls: 'hex', inner: '<span class="hn">' + i + '</span>' });
      // Big stacked buttons on the left (fingers, not a mouse), the rock to fire at, and what the scanner reads.
      var big = function (id, cls) { var k = f(id); return keyHtml(k, { cls: 'mbig' + (cls ? ' ' + cls : ''), inner: icon(k.icon) + '<span class="kl">' + esc(k.label) + '</span>' }); };
      return '<div class="sk sk-mn"><div class="mn-ctl">' + big('mine.mode', 'go') + big('mine.lasertype') + big('mine.jettison', 'jet') + '</div>' +
        '<div class="sk-mine"><div class="sk-rack"><span class="sk-cap">Modules</span>' + hex + '</div>' +
        keyHtml(f('mine.laser'), { cls: 'scene', inner: VD.art.use('mine-scene', 'sc') + '<span class="kl">' + esc(f('mine.laser').label) + '</span><span class="ksub">Tap the rock</span>' }) + '</div>' +
        '<div class="mn-info">' + miningHtml(mining) + '</div></div>';
    },
    // Salvage: a nudge pad for each head at the sides; in the middle the beam console - the two beams as big keys either
    // side of a drawing of the heads and the gap between them, with the spacing keys under it - and the cut keys below.
    salv: function (f) {
      var ids = ['salv.mode', 'salv.gimbal', 'salv.reset', 'salv.focus', 'salv.beaml', 'salv.beamr', 'salv.fracture', 'salv.disint', 'salv.wider', 'salv.narrow', 'salv.axis',
        'salv.lup', 'salv.ldown', 'salv.lleft', 'salv.lright', 'salv.rup', 'salv.rdown', 'salv.rleft', 'salv.rright'];
      if (!all(f, ids)) return null;
      var hat = function (id, pos) { var k = f(id); return keyHtml(k, { cls: 'hk ' + pos, inner: icon(k.icon) }); };
      var pad = function (side, name, extra) {
        return '<div class="skc">' + label(name) + '<div class="sk-hat">' + hat('salv.' + side + 'up', 'u') + hat('salv.' + side + 'left', 'l') +
          '<span class="hmid">' + icon('nudge') + '</span>' + hat('salv.' + side + 'right', 'r') + hat('salv.' + side + 'down', 'd') + '</div>' +
          keyHtml(f(extra), { cls: 'wide' }) + '</div>';
      };
      var beam = function (id, side) { var k = f(id); return keyHtml(k, { cls: 'svbeam ' + side, inner: icon('beam') + lbl(k) + '<span class="ksub">' + (side === 'l' ? 'Left head' : 'Right head') + '</span>' }); };
      var step = function (id, sign) { var k = f(id); return keyHtml(k, { cls: 'svstep', inner: '<span class="big">' + sign + '</span>' + lbl(k) }); };
      return '<div class="sk sk-sv">' + pad('l', 'Left head', 'salv.focus') +
        '<div class="skc"><div class="sk-strip three">' + keysOf(f, ['salv.mode', 'salv.gimbal', 'salv.reset'], 'wide') + '</div>' +
        '<div class="sv-console">' + beam('salv.beaml', 'l') +
        '<div class="sv-gap"><div class="sv-draw">' + SALV_GAP + '<span class="cap">Beam spacing</span></div>' +
        '<div class="sv-steps">' + step('salv.narrow', '&minus;') + step('salv.wider', '+') + '</div></div>' +
        beam('salv.beamr', 'r') + '</div>' +
        '<div class="sk-pair cut">' + keysOf(f, ['salv.fracture', 'salv.disint']) + '</div></div>' +
        pad('r', 'Right head', 'salv.axis') + '</div>';
    },
    // Head tracking and voice: the tracking switch as the big card, Recenter under it, Push To Talk as the big key.
    foip: function (f) {
      if (!all(f, ['foip.track', 'foip.recenter', 'foip.ptt', 'foip.recal', 'foip.camera', 'foip.hold', 'foip.self', 'foip.lookahead', 'foip.prox', 'foip.channel', 'foip.chat', 'foip.link'])) return null;
      return panel(f, { cls: 'sk-foip', hero: 'foip.track', sub: 'Tobii / webcam', leftLabel: 'Tracking', wide: 'foip.recenter', big: 'foip.ptt',
        gridLabel: 'Face & camera', tall: 'foip.recal', grid: ['foip.camera', 'foip.hold', 'foip.self', 'foip.lookahead'],
        rowLabel: 'Voice', row: ['foip.prox', 'foip.channel', 'foip.chat', 'foip.link'] });
    },
    // A cockpit screen in its bezel: view keys round the glass, the glass shows the view sent last.
    mfd: function (f) {
      if (!all(f, MFD_VIEWS.concat(['mfd.prev', 'mfd.next', 'mfd.up', 'mfd.down', 'mfd.left', 'mfd.right', 'mfd.repair']))) return null;
      var osb = function (ids) {
        var out = '';
        for (var i = 0; i < ids.length; i++) { var k = f(ids[i]); out += keyHtml(k, { cls: 'osb' + (lastPick.mfd === k.id ? ' on' : ''), inner: icon(k.icon) }); }
        return out;
      };
      var hat = function (id, pos) { var k = f(id); return keyHtml(k, { cls: 'hk ' + pos, inner: icon(k.icon) }); };
      return '<div class="sk sk-mfd"><div class="bezel"><i class="screw"></i><i class="screw"></i><i class="screw"></i><i class="screw"></i>' +
        '<div class="osbs t">' + osb(MFD_VIEWS.slice(0, 4)) + '</div>' +
        keyHtml(f('mfd.prev'), { cls: 'osb cyc l', inner: icon(f('mfd.prev').icon) }) +
        '<div class="glass" data-glass="mfd">' + glassHtml() + '</div>' +
        keyHtml(f('mfd.next'), { cls: 'osb cyc r', inner: icon(f('mfd.next').icon) }) +
        '<div class="osbs b">' + osb(MFD_VIEWS.slice(4)) + '</div></div>' +
        '<div class="skc">' + label('Pick screen') + '<div class="sk-hat">' + hat('mfd.up', 'u') + hat('mfd.left', 'l') +
        '<span class="hmid">' + icon('screen') + '</span>' + hat('mfd.right', 'r') + hat('mfd.down', 'd') + '</div>' +
        label('Quick action') + '<div class="sk-guard">' + keyHtml(f('mfd.repair'), { cls: 'wide' }) + '</div></div></div>';
    },
    // Power: the master switches, a skinny strip per system with raise / lower / on-off, and a lamp board of every
    // power group the game reports (it says on or off, not how many pips, so the lamps are the live part).
    pwr: function (f) {
      if (!all(f, ['pwr.all', 'pwr.ready', 'pwr.thr', 'pwr.shd', 'pwr.wpn', 'pwr.wpnup', 'pwr.engup', 'pwr.shdup', 'pwr.reset', 'pwr.wpndn', 'pwr.engdn', 'pwr.shddn', 'pwr.screen'])) return null;
      var ch = function (name, ic, pw, up, dn, tog) {
        return '<div class="pw-ch"><div class="chh">' + icon(ic) + '<span>' + esc(name) + '</span>' + lamp(pw) + '</div>' +
          keyHtml(f(up), { cls: 'pw-step', inner: icon('up') + '<span class="kl">More</span>' }) +
          keyHtml(f(dn), { cls: 'pw-step', inner: icon('down') + '<span class="kl">Less</span>' }) +
          keyHtml(f(tog), { cls: 'pw-tog', inner: icon('power') + '<span class="kl">On / Off</span>' }) + '</div>';
      };
      var board = '';
      for (var i = 0; i < PW_GROUPS.length; i++) {
        var g = PW_GROUPS[i];
        board += '<div class="pw-lamp' + pwCls(g.id) + '" data-pw="' + g.id + '">' + icon(g.icon) + '<span class="nm">' + esc(g.name) + '</span><b>' + pwWord(g.id) + '</b></div>';
      }
      return '<div class="sk sk-pwr"><div class="skc">' + label('Master') +
        keyHtml(f('pwr.all'), { cls: 'breaker', inner: '<span class="lever"><i>All</i></span>' + lbl(f('pwr.all')) }) +
        keyHtml(f('pwr.ready'), { cls: 'pw-ready', inner: icon('power') + lbl(f('pwr.ready')) + '<span class="ksub">Everything on</span>' }) +
        '<div class="sk-pair">' + keysOf(f, ['pwr.reset', 'pwr.screen']) + '</div></div>' +
        '<div class="skc">' + label('Channels') + '<div class="pw-chans">' +
        ch('Weapons', 'weapon', 'weapons', 'pwr.wpnup', 'pwr.wpndn', 'pwr.wpn') + ch('Engines', 'thruster', 'engines', 'pwr.engup', 'pwr.engdn', 'pwr.thr') +
        ch('Shields', 'shield', 'shields', 'pwr.shdup', 'pwr.shddn', 'pwr.shd') + '</div></div>' +
        '<div class="skc">' + label('Systems') + '<div class="pw-board">' + board + '</div></div></div>';
    },
    // A reticle to lock, the cycle keys as a contact list, round launch buttons for countermeasures.
    tgt: function (f) {
      if (!all(f, ['tgt.hostile', 'tgt.attacker', 'tgt.reticle', 'tgt.unlock', 'tgt.friendly', 'tgt.all', 'tgt.sub', 'tgt.pin', 'tgt.decoy', 'tgt.noise', 'tgt.gimbal', 'tgt.hail'])) return null;
      var list = '';
      for (var i = 0; i < CONTACTS.length; i++) {
        var k = f(CONTACTS[i].id);
        list += keyHtml(k, { cls: 'ct ' + CONTACTS[i].c, inner: '<span class="iff"></span><span class="nm">' + lbl(k) + '<small>' + esc(CONTACTS[i].d) + '</small></span>' });
      }
      return '<div class="sk sk-tgt"><div class="skc">' + label('Lock') +
        keyHtml(f('tgt.reticle'), { cls: 'reticle', inner: RETICLE + lbl(f('tgt.reticle')) }) +
        '<div class="sk-duo">' + keysOf(f, ['tgt.pin', 'tgt.unlock']) + '</div></div>' +
        '<div class="skc">' + label('Cycle targets') + '<div class="sk-list">' + list + '</div>' +
        '<div class="sk-trio">' + keysOf(f, ['tgt.sub', 'tgt.gimbal', 'tgt.hail']) + '</div></div>' +
        '<div class="skc">' + label('Counter') + rnd(f('tgt.decoy')) + rnd(f('tgt.noise')) + '</div></div>';
    },
    // An overhead panel: flip switches, a ping button, the Wings key, the door keys and two app tiles.
    sys: function (f) {
      if (!all(f, ['sys.mobi', 'sys.map', 'sys.lights', 'sys.scan', 'sys.ping', 'sys.lightamp', 'sys.wings',
        'sys.dopen', 'sys.dclose', 'sys.dlock', 'sys.dunlock'])) return null;
      var app = function (k, c) { return keyHtml(k, { cls: 'app ' + c, inner: '<span class="ic">' + icon(k.icon) + '</span>' + lbl(k) }); };
      return '<div class="sk sk-sys"><div class="sk-sws">' + flip(f('sys.lights')) + flip(f('sys.lightamp')) + flip(f('sys.scan')) + '</div>' +
        rnd(f('sys.ping'), { cls: 'ping' }) +
        '<div class="sk-sysv"><div class="skc">' + label('Configuration') + '<div class="sk-one">' + keysOf(f, ['sys.wings']) + '</div></div>' +
        '<div class="skc">' + label('Doors') + '<div class="sk-quad">' + keysOf(f, ['sys.dopen', 'sys.dclose', 'sys.dlock', 'sys.dunlock']) + '</div></div></div>' +
        '<div class="sk-apps">' + app(f('sys.mobi'), 'mobi') + app(f('sys.map'), 'map') + '</div></div>';
    },
    // Armament: a Guns / Missiles selector knob, a missile rack between Arm Fewer and Arm More, flare tubes.
    gun: function (f) {
      if (!all(f, ['gun.guns', 'gun.missiles', 'gun.gimbal', 'gun.aim', 'gun.stagger', 'gun.more', 'gun.fewer', 'gun.mreset', 'gun.decoy', 'gun.noise', 'gun.burst', 'gun.pwr'])) return null;
      var det = function (id, cls) { var k = f(id); return keyHtml(k, { cls: 'det ' + cls + (lastPick.gun === id ? ' on' : ''), inner: '<span class="kl">' + (id === 'gun.guns' ? 'Guns' : 'Missiles') + '</span>' }); };
      var bay = '';
      for (var i = 0; i < 4; i++) bay += MISSILE;
      return '<div class="sk sk-gun"><div class="skc">' + label('Mode') +
        '<div class="sk-knob' + (lastPick.gun === 'gun.missiles' ? ' msl' : '') + '">' + det('gun.guns', 'l') + det('gun.missiles', 'r') +
        '<svg class="kn" viewBox="30 60 170 152" aria-hidden="true"><path class="arc" d="M44 150 A80 80 0 0 1 186 150"/>' +
        '<circle class="k1" cx="115" cy="150" r="58"/><circle class="k2" cx="115" cy="150" r="44"/><path class="needle" d="M115 150 L72 108"/><circle class="k3" cx="115" cy="150" r="9"/></svg></div>' +
        keyHtml(f('gun.pwr'), { cls: 'wide' }) + '</div>' +
        '<div class="skc">' + label('Missiles') + '<div class="sk-mrack">' +
        keyHtml(f('gun.fewer'), { cls: 'arm', inner: '<span class="big">&minus;</span>' + lbl(f('gun.fewer')) }) +
        '<div class="bay">' + bay + '</div>' +
        keyHtml(f('gun.more'), { cls: 'arm', inner: '<span class="big">+</span>' + lbl(f('gun.more')) }) + '</div>' +
        '<div class="sk-row">' + keysOf(f, ['gun.mreset', 'gun.gimbal', 'gun.aim', 'gun.stagger']) + '</div></div>' +
        '<div class="skc">' + label('Flares') + '<div class="sk-tubes">' + keysOf(f, ['gun.decoy', 'gun.burst', 'gun.noise'], 'tube') + '</div></div></div>';
    },
    // A vehicle dashboard: a start button, Brake and Boost as pedals (held like the real thing), cabin switches.
    gnd: function (f) {
      if (!all(f, ['gnd.ready', 'gnd.power', 'gnd.lights', 'gnd.brake', 'gnd.boost', 'gnd.idle', 'gnd.doors', 'gnd.locks', 'gnd.ports', 'gnd.lookback', 'gnd.exit'])) return null;
      var pedal = function (id, c) { var k = f(id); return keyHtml(k, { cls: 'pedal ' + c, inner: icon(k.icon) + lbl(k) }); };
      return '<div class="sk sk-gnd"><div class="skc">' + label('Ignition') +
        rnd(f('gnd.ready'), { cls: 'ign', inner: icon('power') + lbl(f('gnd.ready')) + '<small>Start</small>' }) +
        keyHtml(f('gnd.power'), { cls: 'wide' }) + keyHtml(f('gnd.exit'), { cls: 'wide' }) + '</div>' +
        '<div class="skc">' + label('Drive') + '<div class="sk-pedals">' + pedal('gnd.brake', 'brk') + pedal('gnd.boost', 'bst') + '</div>' +
        keyHtml(f('gnd.idle'), { cls: 'wide' }) + '</div>' +
        '<div class="skc">' + label('Cabin') + '<div class="sk-cabin">' +
        keysOf(f, ['gnd.lights', 'gnd.lookback', 'gnd.doors', 'gnd.locks']) + keyHtml(f('gnd.ports'), { cls: 'span2' }) + '</div></div></div>';
    },
    // The emote wheel.
    emo: function (f) {
      if (!all(f, EMOTES)) return null;
      // A grid of big tiles (the old wheel's slices were too small to hit); the one sent last is lit.
      var tiles = '';
      for (var i = 0; i < EMOTES.length; i++) {
        var k = f(EMOTES[i]);
        tiles += keyHtml(k, { cls: 'emo' + (lastPick.emo === k.id ? ' on' : ''), inner: icon(k.icon) + '<span class="kl">' + esc(k.label) + '</span>' });
      }
      return '<div class="sk sk-emo"><div class="emo-grid">' + tiles + '</div></div>';
    },
    // Comms: the call card, a big Push To Talk, Request Rescue under a hazard cover.
    com: function (f) {
      if (!all(f, ['com.accept', 'com.decline', 'com.chat', 'com.link', 'com.ptt', 'com.rescue'])) return null;
      return '<div class="sk sk-com"><div class="skc">' + label('Calls and invites') +
        '<div class="sk-call"><div class="who">' + icon('comm') + '<div><b>Answer the call</b><small>Party invites, hails and calls</small></div></div>' +
        '<div class="ans">' + keyHtml(f('com.accept'), { cls: 'pill go' }) + keyHtml(f('com.decline'), { cls: 'pill bad' }) + '</div></div>' +
        '<div class="sk-duo">' + keysOf(f, ['com.chat', 'com.link'], 'wide') + '</div></div>' +
        '<div class="skc">' + label('Voice') + rnd(f('com.ptt'), { cls: 'ptt', inner: icon('comm') + lbl(f('com.ptt')) }) +
        '<div class="skg bad">Beacon</div><div class="sk-cover">' + keyHtml(f('com.rescue'), { cls: 'wide bad' }) + '</div></div></div>';
    },
    shd: function (f) {
      if (!all(f, ['shd.up', 'shd.down', 'shd.reset', 'shd.pwr', 'shd.more', 'shd.less', 'shd.max', 'shd.min', 'shd.fwd', 'shd.back', 'shd.left', 'shd.right'])) return null;
      var faces = '';
      for (var i = 0; i < FACES.length; i++) faces += faceHtml(f, FACES[i], 'shd');
      return '<div class="sk sk-three"><div class="skc">' + label('Vertical') + keysOf(f, ['shd.up', 'shd.down', 'shd.reset', 'shd.pwr']) + '</div>' +
        '<div class="sk-radar"><svg viewBox="0 0 360 400" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' +
        '<g class="ring"><circle cx="180" cy="200" r="150"/><circle cx="180" cy="200" r="110" stroke-dasharray="4 6"/><circle cx="180" cy="200" r="70"/><path d="M180 40 V360 M20 200 H340"/></g>' +
        '<use class="figure" href="#vd-ship-wire" x="130" y="118" width="100" height="164"/>' + faces + '</svg></div>' +
        '<div class="skc">' + label('Power') + keysOf(f, ['shd.more', 'shd.less']) + '<div class="sk-pair">' + keysOf(f, ['shd.max', 'shd.min']) + '</div></div></div>';
    },
    // Loadout: the weapon rack as four big cards in the middle (the one picked last lit), actions and hands either side.
    wpn: function (f) {
      if (!all(f, ['wpn.primary', 'wpn.secondary', 'wpn.sidearm', 'wpn.gadget', 'wpn.melee', 'wpn.unarmed', 'wpn.reload', 'wpn.holster', 'wpn.firemode'])) return null;
      var cards = '';
      for (var i = 0; i < RACK.length; i++) cards += rackCard(f, RACK[i]);
      var hand = function (id) { var k = f(id); return keyHtml(k, { cls: 'wsel' + (lastPick.wpn === id ? ' on' : '') }); };
      return '<div class="sk sk-three sk-wpn"><div class="skc">' + label('Actions') + keysOf(f, ['wpn.reload', 'wpn.holster', 'wpn.firemode']) + '</div>' +
        '<div class="skc">' + label('Weapon rack') + '<div class="wrack">' + cards + '</div></div>' +
        '<div class="skc">' + label('Hands') + hand('wpn.melee') + hand('wpn.unarmed') + '</div></div>';
    }
  };

  /** The keys the plain grid shows: all but those marked `drawn` (only the drawn panel has room for them). */
  function gridKeys(g) {
    var out = [];
    for (var i = 0; i < g.keys.length; i++) if (!g.keys[i].drawn) out.push(g.keys[i]);
    return out;
  }

  function styledBody(s) {
    var g = deck.groups[s.id];
    var f = function (id) { for (var i = 0; i < g.keys.length; i++) if (g.keys[i].id === id) return g.keys[i]; return null; };
    return STYLED[s.id](f);
  }

  function groupHtml(s) {
    var attrs = ' style="--gc:' + s.gc + ';--gr:' + s.gr + '" data-slot="' + s.slot + '" data-group="' + esc(s.id) + '"';
    var open = s.slot >= 0 && s.slot === pickSlot ? ' picking' : '';
    var styled = s.styled && !INFO[s.id] ? styledBody(s) : null;
    if (styled) {
      var sg = deck.groups[s.id];
      return '<section class="grp styled' + (s.pinned ? ' pinned' : '') + open + '"' + attrs + '>' + headHtml(s, sg.label || sg.title || sg.id, sg.note) + styled + '</section>';
    }
    if (INFO[s.id]) {
      var body = s.id === 'feed' ? '<div class="feed" id="gfeed">' + infoHtml.feed + '</div>'
        : '<div class="ib ib-' + s.id + '" id="g-' + s.id + '">' + infoHtml[s.id] + '</div>';
      return '<section class="grp infogrp' + (s.id === 'feed' ? ' feedgrp' : '') + open + '"' + attrs + '>' +
        headHtml(s, INFO[s.id].label, s.id === 'feed' ? 'From Game.log' : '') + body + '</section>';
    }
    var g = deck.groups[s.id];
    var keys = '', gk = gridKeys(g);
    for (var j = 0; j < gk.length; j++) keys += keyHtml(gk[j]);
    return '<section class="grp' + (s.id === 'emr' || g.tone === 'bad' ? ' danger' : '') + (s.pinned ? ' pinned' : '') + open + '"' + attrs + '>' +
      headHtml(s, g.label || g.title || g.id, g.note) + '<div class="gkeys">' + keys + '</div></section>';
  }

  /* ---------- block list (pick what a slot shows) ---------- */
  function pickerHtml(view, cancelTile) {
    var slots = slotsOf(view);
    var list = pickable();
    var out = '<div class="pkhead"><span>Slot ' + (pickSlot + 1) + ' / pick a block</span><span class="pkx">Cancel</span></div><div class="pkgrid">';
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      var at = slots.indexOf(b.id);
      var tag = at === pickSlot ? 'Shown here' : at >= 0 ? 'In slot ' + (at + 1) : '';
      out += '<div class="pk kind-' + b.kind + (at === pickSlot ? ' cur' : at >= 0 ? ' used' : '') + '" data-block="' + esc(b.id) + '">' + icon(b.icon) +
        '<span class="pkl">' + esc(blockLabel(b.id)) + '</span>' + (tag ? '<span class="tagx">' + tag + '</span>' : '') + '</div>';
    }
    out += '<div class="pk reset" data-block="@reset">' + icon('reset') + '<span class="pkl">Defaults</span></div>';
    if (cancelTile) out += '<div class="pk reset" data-block="@close">' + icon('cross') + '<span class="pkl">Cancel</span></div>';
    return { html: out + '</div>', count: list.length + (cancelTile ? 2 : 1) };
  }

  /** Draws the block list over the open slot, or over the whole deck where the slot is too small for it. */
  function placePicker() {
    var box = $('picker');
    if (!box) return;
    var view = currentView();
    var el = pickSlot >= 0 && view ? $('groups').querySelector('.grp[data-slot="' + pickSlot + '"]') : null;
    if (!el) {
      pickSlot = -1;
      if (cache.picker !== '') { cache.picker = ''; box.innerHTML = ''; box.className = 'picker'; }
      return;
    }
    var m = metrics();
    // Over a slot the bar above the list closes it. Where the list covers the whole deck it needs its
    // own way out: a title row when there is room, a Cancel tile on the small slots.
    var full = m.vertical || m.H < m.u * 52;
    var small = m.H < m.u * 52;
    var p = pickerHtml(view, full && small);
    var mr = $('main').getBoundingClientRect(), r = el.getBoundingClientRect();
    var head = el.querySelector('.ghead').getBoundingClientRect();
    var left = 0, top = 0, width = mr.width, height = mr.height;
    if (!full) {
      top = head.bottom - mr.top + m.u * 0.9;
      height = r.bottom - mr.top - top;
    }
    var rowsFit = Math.max(1, Math.floor((height - m.u * (full && !small ? 9.3 : 2)) / (m.u * 8.9)));
    var cols = Math.max(3, Math.ceil(p.count / rowsFit));
    var gridMax = Math.ceil(p.count / cols) * m.u * 13;
    if (!full) {
      width = Math.min(mr.width, Math.max(r.width, m.u * 26 * cols));
      left = Math.max(0, Math.min(r.left - mr.left, mr.width - width));
    }
    var sig = p.html + '|' + [left, top, width, height, cols, full, small].join(',');
    if (cache.picker === sig) return;
    cache.picker = sig;
    box.className = 'picker on' + (full ? ' full' : '') + (small ? ' small' : '') + (width / cols < m.u * 24 ? ' tight' : '');
    box.style.cssText = 'left:' + left.toFixed(1) + 'px;top:' + top.toFixed(1) + 'px;width:' + width.toFixed(1) + 'px;height:' + height.toFixed(1) + 'px;--pc:' + cols + ';--pgh:' + gridMax.toFixed(0) + 'px';
    box.innerHTML = p.html;
  }

  function closePicker() {
    clearTimeout(pickTimer);
    if (pickSlot < 0) return;
    pickSlot = -1;
    cache.groups = null;
    renderDeck();
  }

  function openPicker(slot) {
    if (pickSlot === slot) { closePicker(); return; }
    pickSlot = slot;
    clearTimeout(pickTimer);
    pickTimer = setTimeout(closePicker, 25000);
    cache.groups = null;
    renderDeck();
  }

  /** Puts a block in the open slot. A block that is already in another slot trades places with it. */
  function choose(id) {
    var view = currentView();
    var slot = pickSlot;
    if (!view || slot < 0) return;
    clearTimeout(pickTimer);
    pickSlot = -1;
    if (id === '@reset') {
      delete picks[view.id];
    } else {
      var slots = slotsOf(view).slice();
      var at = slots.indexOf(id);
      if (at !== slot && blockExists(id) && view.pinned.indexOf(id) < 0) {
        if (at >= 0) slots[at] = slots[slot];
        slots[slot] = id;
        picks[view.id] = { base: view.base, groups: slots };
      }
    }
    userPickedAt = Date.now();
    relayout(true);
    // stay on the screen that holds the slot that was just changed
    for (var i = 0; i < screens.length; i++) {
      for (var j = 0; j < screens[i].length; j++) {
        if (screens[i][j].slot === slot && i !== screenIdx) { screenIdx = i; cache.groups = null; cache.pager = null; renderDeck(); }
      }
    }
    onLayout(layout());
  }

  function layout() {
    var out = {};
    for (var id in picks) out[id] = { base: picks[id].base, groups: picks[id].groups.slice() };
    return out;
  }

  function setLayout(obj) {
    var next = {};
    if (obj && typeof obj === 'object') {
      for (var id in obj) {
        var p = obj[id];
        if (!p || typeof p.base !== 'string' || !p.groups || typeof p.groups.length !== 'number') continue;
        var list = [];
        for (var i = 0; i < p.groups.length && i < 12; i++) list.push(String(p.groups[i]));
        next[id] = { base: p.base, groups: list };
      }
    }
    if (JSON.stringify(next) === JSON.stringify(picks)) return;
    picks = next;
    pickSlot = -1;
    relayout(true);
  }

  // Tab icons: a view can name its own in deck.json, else the default views and contexts have one.
  var VIEW_ICON = { flight: 'ship', work: 'mining', ground: 'rover', foot: 'helmet' };
  var CTX_ICON = { ship: 'ship', ground: 'rover', foot: 'helmet' };
  /** The view tabs as slanted blades with an icon. HERE marks the tab that suits where the game says you are. */
  function renderTabs() {
    if (!deck) return;
    var tab = function (id, label, short, ic, extra) {
      return '<div class="vtab' + extra + (id === viewId ? ' on' : '') + '" data-view="' + esc(id) + '">' +
        (id === hereView ? '<span class="here">Here</span>' : '') + icon(ic) +
        '<span class="lg">' + esc(label) + '</span><span class="sm">' + esc(short) + '</span></div>';
    };
    var tabs = tab('home', 'Home', 'HOME', 'home', ' vt-home');
    for (var i = 0; i < deck.views.length; i++) {
      var v = deck.views[i];
      tabs += tab(v.id, v.label, v.short, (VD.icons[v.icon] && v.icon) || VIEW_ICON[v.id] || CTX_ICON[v.context] || 'hud', '');
    }
    tabs += tab('data', 'Data', 'DATA', 'system', ' vt-data');
    tabs += tab('trade', 'Trade', 'TRD', 'trade', ' vt-trade');
    tabs += '<div class="vtab vt-cbt' + (VD.screens && VD.screens.combatOn() ? ' on' : '') + '" data-combat="1">' + icon('combat') +
      '<span class="lg">Combat</span><span class="sm">CBT</span></div>';
    // The Drawn / Grid switch: both choices shown, the one in use lit.
    tabs += '<div class="vtab vt-mode' + (gridMode ? ' cmp' : '') + '" data-mode="1">' +
      '<span class="mo mo-d">' + MODE_DRAWN + '<span>Drawn</span></span>' +
      '<span class="mo mo-g">' + MODE_GRID + '<span>Grid</span></span></div>';
    html('vtabs', tabs);
  }
  var MODE_DRAWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="12" r="3.2"/><path d="M15 9.5h3M15 12h3M15 14.5h3"/></svg>';
  var MODE_GRID = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="5" height="6" rx="1"/><rect x="9.5" y="5" width="5" height="6" rx="1"/><rect x="16" y="5" width="5" height="6" rx="1"/>' +
    '<rect x="3" y="13" width="5" height="6" rx="1"/><rect x="9.5" y="13" width="5" height="6" rx="1"/><rect x="16" y="13" width="5" height="6" rx="1"/></svg>';

  /** Flips between the drawn panels and plain key grids, and remembers the choice. */
  function toggleCompact() {
    gridMode = !gridMode;
    try { window.localStorage.setItem(GRID_KEY, gridMode ? '1' : '0'); } catch (e) { /* storage is not available */ }
    screenIdx = 0;
    pickSlot = -1;
    relayout(true);
  }

  function renderDeck() {
    if (!deck) return;
    var app = $('app');
    app.classList.toggle('view-data', viewId === 'data');
    app.classList.toggle('view-home', viewId === 'home');
    app.classList.toggle('view-trade', viewId === 'trade');
    renderTabs();
    if (fullPage(viewId)) {
      screens = [];
      pickSlot = -1;
      html('pager', '');
      $('pager').classList.remove('on');
      html('groups', '');
      placePicker();
      return;
    }
    screens = computeScreens();
    if (screenIdx >= screens.length) screenIdx = 0;
    var pager = '';
    if (screens.length > 1) {
      for (var p = 0; p < screens.length; p++) {
        var names = [];
        for (var q = 0; q < screens[p].length; q++) {
          if (screens[p][q].pinned) continue;
          var id = screens[p][q].id;
          names.push(id === 'feed' ? 'Feed' : blockLabel(id));
        }
        pager += '<div class="pg' + (p === screenIdx ? ' on' : '') + '" data-screen="' + p + '">' + esc(names.join(' + ')) + '</div>';
      }
    }
    html('pager', pager);
    $('pager').classList.toggle('on', screens.length > 1);
    var out = '';
    var scr = screens[screenIdx] || [];
    for (var i = 0; i < scr.length; i++) out += groupHtml(scr[i]);
    held = {};
    cache.gfeed = infoHtml.feed;
    cache['g-nav'] = infoHtml.nav; cache['g-ops'] = infoHtml.ops; cache['g-rig'] = infoHtml.rig; cache['g-trade'] = infoHtml.trade;
    html('groups', out);
    placePicker();
  }

  /** Re-runs the layout when the slot size, the view or the pager row changed what fits. */
  function relayout(force) {
    if (!deck) return;
    var m = metrics();
    var sig = viewId + '|' + Math.round(m.W) + 'x' + Math.round(m.H) + '|' + m.u.toFixed(2) + '|' + (m.vertical ? 'v' : 'h');
    if (!force && sig === layoutSig) return;
    layoutSig = sig;
    cache.groups = null; cache.pager = null; cache.vtabs = null; cache.picker = null;
    renderDeck();
    // Showing or hiding the pager row changes the height that was just measured.
    var m2 = metrics();
    var sig2 = viewId + '|' + Math.round(m2.W) + 'x' + Math.round(m2.H) + '|' + m2.u.toFixed(2) + '|' + (m2.vertical ? 'v' : 'h');
    if (sig2 !== sig) { layoutSig = sig2; cache.groups = null; cache.pager = null; renderDeck(); }
  }

  function setView(id, byUser) {
    if (!deck) return;
    if (!fullPage(id)) {
      var ok = false;
      for (var i = 0; i < deck.views.length; i++) if (deck.views[i].id === id) { ok = true; lastDeckView[deck.views[i].context] = id; }
      if (!ok) id = deck.views.length ? deck.views[0].id : 'data';
    }
    if (byUser) userPickedAt = Date.now();
    if (id === viewId) { if (pickSlot >= 0) closePicker(); return; }
    viewId = id;
    screenIdx = 0;
    pickSlot = -1;
    relayout(true);
  }

  /** The view to show for a context. A ground vehicle falls back to the ship view when there is no Ground view. */
  function viewFor(context) {
    if (!deck) return '';
    if (lastDeckView[context]) return lastDeckView[context];
    for (var i = 0; i < deck.views.length; i++) if (deck.views[i].context === context) return deck.views[i].id;
    return context === 'ground' ? viewFor('ship') : '';
  }

  function seatContext(S) {
    if (!S.ship.inSeat) return 'foot';
    if (S.ship.telType === 'ground' || S.ship.telType === 'gravlev') return 'ground';
    return isGround((S.ship.name || '') + ' ' + (S.ship.cls || '') + ' ' + (S.ship.seat || '')) ? 'ground' : 'ship';
  }

  /* ---------- touch ---------- */
  /** True while a finger is on any key; automatic screen changes wait, so a held key is never pulled away. */
  function anyHeld() { for (var k in held) if (held[k]) return true; return false; }

  function release(el, key, cancelled) {
    var h = held[key.id];
    if (!h) return;
    delete held[key.id];
    el.classList.remove('down');
    el.classList.remove('arming');
    if (h.timer) {
      clearTimeout(h.timer);
      if (!h.fired && !cancelled) toast('Hold to confirm', key.label, 'warn');
    }
    if (h.passthrough) onKey(key, 'up');
  }

  function press(el, key) {
    if (held[key.id]) return;
    var h = held[key.id] = { fired: false, timer: 0, passthrough: false };
    el.classList.add('down');
    if (key.confirm) {
      el.style.setProperty('--arm', '900ms');
      // restart the fill transition
      el.classList.remove('arming');
      void el.offsetWidth;
      el.classList.add('arming');
      h.timer = setTimeout(function () {
        h.fired = true; h.timer = 0;
        el.classList.remove('arming');
        onKey(key, 'tap');
      }, 900);
    } else if (key.mode === 'hold') {
      h.passthrough = true;
      onKey(key, 'down');
    } else if (key.mode === 'latch') {
      h.fired = true;
      setLatched(key, !latched[key.id]);
    } else {
      h.fired = true;
      onKey(key, 'tap');
    }
  }

  /** A `latch` key: on sends key down and leaves it held, off lets it go. */
  function setLatched(key, on) {
    if (on) latched[key.id] = true; else delete latched[key.id];
    var els = keyEls(key.id);
    for (var i = 0; i < els.length; i++) {
      els[i].classList.toggle('latched', on);
      var kh = els[i].querySelector('.kh');
      if (kh) kh.textContent = on ? 'HELD' : 'TAP';
    }
    onKey(key, on ? 'down' : 'up');
  }

  /** Forgets every latched key without sending anything (the tray app lets go of them itself when the link drops). */
  function dropLatches() {
    latched = {};
    var els = $('groups') ? $('groups').querySelectorAll('.key.latched') : [];
    for (var i = 0; i < els.length; i++) {
      els[i].classList.remove('latched');
      var kh = els[i].querySelector('.kh');
      if (kh) kh.textContent = 'TAP';
    }
  }

  /** Which keys the game's telemetry says are on. Only keys whose state the game reports get an entry. */
  function telStates(t) {
    var st = {};
    if (!t || t.state !== 'live' || !t.data) return st;
    var sh = t.data.ship, me = t.data.me;
    var on = function (v) { return v === 'deployed' || v === 'deploying'; };
    if (sh) {
      if (sh.gear) st['flt.gear'] = on(sh.gear);
      if (sh.vtol && !vtol.dead[sh.cls]) st['flt.vtol'] = on(sh.vtol);
      if (sh.ifcs) {
        st['flt.decouple'] = !sh.ifcs.coupled; st['flt.cruise'] = !!sh.ifcs.cruise;
        st['flt.gsafe'] = !!sh.ifcs.gsafe; st['flt.esp'] = !!sh.ifcs.esp;
        if ('lightamp' in sh.ifcs) st['sys.lightamp'] = !!sh.ifcs.lightamp;
      }
      if (sh.power) {
        st['flt.ready'] = st['pwr.all'] = st['pwr.ready'] = st['gnd.ready'] = st['gnd.power'] = !!sh.power.plant;
        st['pwr.wpn'] = st['gun.pwr'] = !!sh.power.weapons;
        st['pwr.thr'] = !!sh.power.engines;
        st['pwr.shd'] = st['shd.pwr'] = !!sh.power.shields;
      }
      if ('lights' in sh) st['sys.lights'] = st['gnd.lights'] = !!sh.lights;
      // LIVE sends no master mode message; annunciator field 6 carries it (1 NAV, 2 SCM), checked against the HUD.
      if (sh.mode) st['flt.mode'] = sh.mode === 'navigation';
      else if (sh.a6 === 1 || sh.a6 === 2) st['flt.mode'] = sh.a6 === 1;
      if (sh.qt && sh.qt.state) st['flt.qt'] = sh.qt.state === 'traveling' || sh.qt.state === 'aligning';
      if (sh.locks) { st['sys.dlock'] = sh.locks === 'locked'; st['sys.dunlock'] = sh.locks === 'unlocked'; }
      if (sh.doors) { st['sys.dopen'] = sh.doors === 'opened'; st['sys.dclose'] = sh.doors === 'closed'; }
    }
    if (me && me.op) { st['mine.mode'] = me.op === 'mining'; st['salv.mode'] = me.op === 'salvage'; st['sys.scan'] = me.op === 'scanning'; }
    return st;
  }

  /** Applies a telemetry update to the keys on screen, touching only the keys whose state changed. */
  var lastTel = null;
  function applyTel(t) {
    lastTel = t;
    paintGear(gearStates(t), (t && t.state === 'live' && t.data && t.data.ship && t.data.ship.cls) || '',
      !!(t && t.state === 'live' && t.data && t.data.ship && t.data.ship.vtolSet));
    paintAir(t);
    paintPower(t);
    var next = telStates(t);
    var key = JSON.stringify(next);
    if (key === telKey) return;
    telKey = key;
    var ids = {}, id;
    for (id in telSt) ids[id] = 1;
    for (id in next) ids[id] = 1;
    var prev = telSt;
    telSt = next;
    var box = $('groups');
    if (!box) return;
    for (id in ids) {
      if (prev[id] === next[id]) continue;
      var els = keyEls(id);
      if (FLIPS[id]) {
        if (!(id in next)) continue;
        segOn[id] = next[id];
        for (var i = 0; i < els.length; i++) {
          if (els[i].classList.contains('seg')) drawSeg(els[i], next[id] ? 1 : 0);
          else if (els[i].classList.contains('sw')) els[i].classList.toggle('alt', next[id]);
        }
        continue;
      }
      for (var j = 0; j < els.length; j++) els[j].classList.toggle('live-on', next[id] === true);
    }
  }

  function wireDeck() {
    wireKeys($('groups'));
    if ($('home')) wireKeys($('home'));
    if ($('combat')) wireKeys($('combat'));
    $('vtabs').addEventListener('pointerdown', function (e) {
      var el = e.target.closest ? e.target.closest('.vtab') : null;
      if (!el) return;
      e.preventDefault();
      if (el.hasAttribute('data-mode')) { toggleCompact(); return; }
      if (el.hasAttribute('data-combat')) { if (VD.screens) VD.screens.toggleCombat(); return; }
      setView(el.getAttribute('data-view'), true);
    });
    $('pager').addEventListener('pointerdown', function (e) {
      var el = e.target.closest ? e.target.closest('.pg') : null;
      if (!el) return;
      e.preventDefault();
      screenIdx = Number(el.getAttribute('data-screen')) || 0;
      userPickedAt = Date.now();
      pickSlot = -1;
      cache.groups = null; cache.pager = null;
      renderDeck();
    });
    var picker = $('picker');
    if (picker) {
      picker.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        var el = e.target.closest ? e.target.closest('.pk') : null;
        if (el && el.getAttribute('data-block') === '@close') { closePicker(); return; }
        if (el) { choose(el.getAttribute('data-block')); return; }
        if (e.target.closest && e.target.closest('.pkx')) closePicker();
      });
      picker.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    }
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(function () { relayout(false); }).observe($('main'));
    window.addEventListener('resize', function () { relayout(false); });
  }

  /** Touch handling for every element with data-key inside `box`: press, hold, latch and release. */
  function wireKeys(box) {
    box.addEventListener('pointerdown', function (e) {
      var sp = e.target.closest ? e.target.closest('.slotpick') : null;
      if (sp) {
        e.preventDefault();
        openPicker(Number(sp.getAttribute('data-slot')));
        return;
      }
      var mj = e.target.closest ? e.target.closest('[data-mjob]') : null;
      if (mj) {
        e.preventDefault();
        var jid = mj.getAttribute('data-mjob'), now = Date.now(), done = mj.classList.contains('done');
        if (done || (jobArm.id === jid && now - jobArm.at < 3000)) { jobArm = { id: '', at: 0 }; onMining({ op: 'clear', id: jid }); }
        else jobArm = { id: jid, at: now };
        mineKey = '';
        applyMining(mining);
        return;
      }
      // With a block list open, a touch anywhere else only closes it. No key is pressed.
      if (pickSlot >= 0) { e.preventDefault(); closePicker(); return; }
      var tb = e.target.closest ? e.target.closest('[data-trade]') : null;
      if (tb) {
        e.preventDefault();
        if (Date.now() - tradeArm < 4000) { tradeArm = 0; onTrade({ op: tb.getAttribute('data-trade') }); tb.textContent = 'Clearing...'; }
        else { tradeArm = Date.now(); tb.classList.add('arm'); tb.textContent = 'Tap again to clear'; }
        return;
      }
      var el = e.target.closest ? e.target.closest('[data-key]') : null;
      if (!el) return;
      e.preventDefault();
      var key = findKey(el.getAttribute('data-key'));
      if (!key) return;
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* not capturable */ }
      press(el, key);
    });
    function up(e, cancelled) {
      var el = e.target.closest ? e.target.closest('[data-key]') : null;
      if (!el) return;
      var key = findKey(el.getAttribute('data-key'));
      if (key) release(el, key, cancelled);
    }
    box.addEventListener('pointerup', function (e) { up(e, false); });
    box.addEventListener('pointercancel', function (e) { up(e, true); });
    box.addEventListener('lostpointercapture', function (e) { up(e, true); });
    box.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  function keyResult(id, ok, message) {
    var els = keyEls(id);
    for (var i = 0; i < els.length; i++) {
      els[i].classList.remove('sent'); els[i].classList.remove('fail');
      void els[i].offsetWidth;
      els[i].classList.add(ok ? 'sent' : 'fail');
    }
    if (ok) markSent(id);
    if (id === 'flt.vtol') vtolPressed(ok);
    var key = findKey(id);
    if (!ok && latched[id]) { delete latched[id]; for (var j = 0; j < els.length; j++) els[j].classList.remove('latched'); }
    text('decklast', (key ? key.label.toUpperCase() : '') + (ok ? ' SENT' : ' / ' + (message || 'FAILED').toUpperCase()));
    cls('decklast', 'bad', !ok);
  }

  /** After a send: flip a two-way switch, light the shield face / weapon slot that was sent, or show the MFD view on the glass. */
  function markSent(id) {
    var box = $('groups');
    var i, list;
    if (CYCLES[id]) {
      segOn[id] = ((segOn[id] || 0) + 1) % CYCLES[id];
      list = box.querySelectorAll('.seg[data-key="' + id + '"]');
      for (i = 0; i < list.length; i++) drawSeg(list[i], segOn[id]);
      return;
    }
    if (FLIPS[id]) {
      if (id in telSt) return; // the game reports this one: the next telemetry frame draws it
      segOn[id] = !segOn[id];
      list = box.querySelectorAll('.seg[data-key="' + id + '"], .sw[data-key="' + id + '"]');
      for (i = 0; i < list.length; i++) {
        if (list[i].classList.contains('seg')) drawSeg(list[i], segOn[id] ? 1 : 0);
        else list[i].classList.toggle('alt', segOn[id]);
      }
      return;
    }
    if (MFD_PAGE[id]) {
      lastPick.mfd = id;
      list = box.querySelectorAll('[data-glass="mfd"]');
      for (i = 0; i < list.length; i++) list[i].innerHTML = glassHtml();
      list = box.querySelectorAll('.osb');
      for (i = 0; i < list.length; i++) list[i].classList.toggle('on', list[i].getAttribute('data-key') === id);
      return;
    }
    if (id === 'gun.guns' || id === 'gun.missiles') {
      list = box.querySelectorAll('.sk-knob');
      for (i = 0; i < list.length; i++) list[i].classList.toggle('msl', id === 'gun.missiles');
    }
    var grp = /^shd\.(fwd|back|left|right)$/.test(id) ? 'shd' : /^wpn\.(primary|secondary|sidearm|gadget|melee|unarmed)$/.test(id) ? 'wpn' :
      /^gun\.(guns|missiles)$/.test(id) ? 'gun' : EMOTES.indexOf(id) >= 0 ? 'emo' : '';
    if (!grp) return;
    lastPick[grp] = id;
    list = box.querySelectorAll(grp === 'shd' ? '.face' : grp === 'gun' ? '.key.det' : grp === 'emo' ? '.wdg, .key.emo' : '.key.wsel');
    for (i = 0; i < list.length; i++) list[i].classList.toggle('on', (list[i].getAttribute('data-key') || list[i].getAttribute('data-for')) === id);
  }

  /* ---------- toast and pulses ---------- */
  function toast(title, sub, tone, ms) {
    var el = $('toast');
    if (!el) return;
    $('toast-t').textContent = title;
    $('toast-s').textContent = sub || '';
    el.className = 'toast show' + (tone ? ' ' + tone : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'toast' + (tone ? ' ' + tone : ''); }, ms || 3600);
  }

  function pulse(id) {
    var el = $(id);
    if (!el) return;
    el.classList.remove('pulse');
    void el.offsetWidth;
    el.classList.add('pulse');
  }

  function fx(f) {
    if (!f) return;
    var app = $('app');
    var big = f.tone === 'bad' || f.kind === 'contract' || f.kind === 'reward' || (f.kind === 'nav' && f.tone === 'good') || f.kind === 'party';
    if (big) toast(f.title, f.text, f.tone === 'info' ? '' : f.tone);
    if (f.tone === 'bad') { app.classList.remove('fx-bad'); void app.offsetWidth; app.classList.add('fx-bad'); }
    else if (f.tone === 'good') { app.classList.remove('fx-good'); void app.offsetWidth; app.classList.add('fx-good'); }
    if (f.kind === 'nav' && f.tone === 'good') VD.fx.flash();
    var cell = { contract: 'c-ops', objective: 'c-ops', reward: 'c-ops', nav: 'c-loc', zone: 'c-loc', ship: 'c-ship',
      crime: 'c-loc', medical: 'c-ship', party: 'c-ops', system: 'c-ship' };
    var panel = { contract: 'p-ops', objective: 'p-ops', reward: 'p-ops', nav: 'p-nav', zone: 'p-nav', trade: 'p-sys',
      shop: 'p-sys', crime: 'p-nav', party: 'p-ops' };
    if (cell[f.kind]) pulse(cell[f.kind]);
    if (panel[f.kind]) pulse(panel[f.kind]);
  }

  /* ---------- panels ---------- */
  function meter(id, value, unit, lo, hi, hotAt) {
    var el = $(id);
    if (!el) return;
    var ok = typeof value === 'number' && isFinite(value);
    var sig = ok ? Math.round(value) + unit : 'na';
    if (cache[id] === sig) return;
    cache[id] = sig;
    el.classList.toggle('na', !ok);
    el.classList.toggle('hot', ok && hotAt !== null && value >= hotAt);
    el.querySelector('.mv').textContent = ok ? Math.round(value) + unit : '--';
    el.querySelector('.barfill').style.width = ok ? Math.max(0, Math.min(100, ((value - lo) / (hi - lo)) * 100)).toFixed(0) + '%' : '0%';
  }
  function num(v) { return typeof v === 'number' && isFinite(v); }
  var SEP = '<span class="sep">/</span>';
  function stat(label, value, tone) {
    return '<div class="stat"><div class="k">' + label + '</div><div class="v mono' + (tone ? ' ' + tone : '') + '">' + esc(value) + '</div></div>';
  }
  function gauge(label, value, unit, lo, hi, hotAt) {
    var ok = num(value);
    var pct = ok ? Math.max(0, Math.min(100, ((value - lo) / (hi - lo)) * 100)).toFixed(0) : 0;
    return '<div class="meter' + (ok ? '' : ' na') + (ok && hotAt !== null && value >= hotAt ? ' hot' : '') + '"><div class="mk">' + label + '</div><div class="mv mono">' +
      (ok ? Math.round(value) + unit : '--') + '</div><div class="bar"><div class="barfill" style="width:' + pct + '%"></div></div></div>';
  }

  /**
   * The game's telemetry knows the seat and ship for certain; Game.log only sometimes logs taking a seat.
   * While telemetry is live it decides: seated in a vehicle -> that ship, at the helm; on foot or EVA -> no seat.
   * Seated without a vehicle frame (a chair, the ATLS) keeps what the log says.
   */
  function withTelemetry(S, tel) {
    if (!tel || tel.state !== 'live' || !tel.data || !tel.data.me) return S;
    var me = tel.data.me, sh = tel.data.ship;
    var ship = null;
    if (me.move === 'seated' && sh && sh.cls) {
      var rec = VD.names && VD.names.ship ? VD.names.ship(sh.cls) : null;
      ship = {};
      for (var k in S.ship) ship[k] = S.ship[k];
      if (rec && rec.cls !== S.ship.cls) for (var r in rec) ship[r] = rec[r];
      ship.inSeat = true;
      ship.telType = sh.type || '';
      ship.seat = me.seat || '';
    } else if (me.move === 'seated' && me.seat && isGround(me.seat)) {
      // Seated with no vehicle frame, in a seat named after a ground vehicle: that vehicle, at the wheel.
      ship = {};
      for (var g in S.ship) ship[g] = S.ship[g];
      var vr = VD.names && VD.names.ship ? VD.names.ship(me.seat.split(/_(?:SCItem|Seat|Dashboard)/i)[0]) : null;
      if (vr && vr.mfr && vr.cls !== S.ship.cls) for (var q in vr) ship[q] = vr[q];
      ship.inSeat = true;
      ship.telType = '';
      ship.seat = me.seat;
    } else if (me.move === 'onfoot' || me.move === 'eva') {
      if (!S.ship.inSeat) return S;
      ship = {};
      for (var j in S.ship) ship[j] = S.ship[j];
      ship.inSeat = false;
    }
    if (!ship) return S;
    var out = {};
    for (var p in S) out[p] = S[p];
    out.ship = ship;
    return out;
  }

  /**
   * The on-foot camera starts in first person after leaving a seat, a respawn or a new game session, so put the
   * 1st / 3rd / Far switch back there when any of those change. Telemetry doesn't report the camera view itself.
   */
  var camCtx = null;
  function resetCamera(S, tel) {
    var me = tel && tel.state === 'live' && tel.data && tel.data.me;
    var ctx = (me ? 'live:' + me.move : 'off') + '|' + (S.session ? S.session.start : '') + '|' + (S.status ? S.status.deaths : '');
    if (camCtx !== null && ctx !== camCtx && segOn['suit.cam']) {
      segOn['suit.cam'] = 0;
      var list = document.querySelectorAll('.seg[data-key="suit.cam"]');
      for (var i = 0; i < list.length; i++) drawSeg(list[i], 0);
    }
    camCtx = ctx;
  }

  /** Hours since UEX last saw a price, as a short tag; nothing when it is under a day old. */
  function ageTag(h) { return typeof h === 'number' && h >= 24 ? '<i class="tr-age' + (h >= 24 * 7 ? ' old' : '') + '">' + Math.round(h / 24) + 'd</i>' : ''; }
  function gmTag(gm) { return typeof gm === 'number' ? SEP + gm + ' Gm' : ''; }

  /** The Trade block: the best runs from here, or where to sell what is in the hold. Data from Verse Deck Link (UEX + Game.log). */
  function tradeHtml(t, now) {
    if (!t) return '<div class="ib-k">TRADE</div><div class="ib-hero idle">No data</div><div class="ib-sub">Needs Verse Deck Link 2.2 or later</div>';
    var head = '<div class="ib-k">' + (t.loc ? esc(t.loc) : 'TRADE') + '</div>';
    var fleet = (t.ship ? esc(t.ship) + (t.scu ? ' ' + t.scu + ' SCU' : '') : '') + (typeof t.uec === 'number' ? (t.ship ? SEP : '') + 'aUEC ' + compact(t.uec) : '');
    var foot = '<div class="tr-foot">UEX prices' + (typeof t.pricesAge === 'number' ? ' ' + (t.pricesAge < 2 ? 'just updated' : t.pricesAge + ' min old') : '') + '</div>';
    var i, out = '';
    if (t.state === 'buy') {
      var r = t.routes || [];
      out = head + '<div class="ib-sub">' + (fleet || 'Best runs from here') + '</div><div class="tr-list">';
      for (i = 0; i < r.length; i++) {
        out += '<div class="tr-row"><div class="tr-main"><b>' + esc(r[i].c) + '</b><span>' + esc(r[i].to) + gmTag(r[i].gm) + '</span></div>' +
          '<div class="tr-num"><b class="mono good">+' + compact(r[i].profit) + '</b><span class="mono">' + r[i].scu + ' SCU' + SEP + compact(r[i].buy) + '&rarr;' + compact(r[i].sell) + ageTag(r[i].age) + '</span></div></div>';
      }
      if (!r.length) out += '<div class="ib-sub">No profitable run from here in the UEX data</div>';
      return out + '</div>' + foot;
    }
    if (t.state === 'sell') {
      var h = t.hold || [];
      out = head + '<div class="tr-list">';
      for (i = 0; i < h.length && i < 2; i++) {
        out += '<div class="tr-hold"><span class="ib-k">IN HOLD</span><b>' + h[i].scu + ' SCU ' + esc(h[i].c) + '</b><span class="mono">paid ' + compact(h[i].paid) + '</span></div>';
        var b = h[i].best || [];
        for (var j = 0; j < b.length; j++) {
          var p = b[j].profit;
          out += '<div class="tr-row"><div class="tr-main"><b>' + esc(b[j].to) + '</b><span>' + esc(b[j].toSub || '') + gmTag(b[j].gm) + '</span></div>' +
            '<div class="tr-num"><b class="mono ' + (p >= 0 ? 'good' : 'bad') + '">' + (p >= 0 ? '+' : '') + compact(p) + '</b><span class="mono">' + compact(b[j].price) + '/SCU' + ageTag(b[j].age) + '</span></div></div>';
        }
        if (!b.length) out += '<div class="ib-sub">No UEX sell price for this</div>';
      }
      var armed = now - tradeArm < 4000;
      return out + '</div><div class="tr-bar">' + foot + '<button type="button" class="tr-clear' + (armed ? ' arm' : '') + '" data-trade="clear">' +
        (armed ? 'Tap again to clear' : 'Clear hold') + '</button></div>';
    }
    return head + '<div class="ib-hero idle">' + (t.state === 'nodata' || t.state === 'loading' ? 'Loading prices' : t.state === 'noship' ? 'No cargo ship' : 'Where are you?') + '</div>' +
      '<div class="ib-sub">' + esc(t.note || '') + '</div>' + (fleet ? '<div class="ib-sub">' + fleet + '</div>' : '') + foot;
  }

  function render(S, env) {
    S = withTelemetry(S, env.tel);
    resetCamera(S, env.tel);
    var now = Date.now();
    var ses = S.session;
    var has = ses.start > 0;
    var live = has && !ses.ended && env.log.live;
    var end = live ? now : ses.last;
    cls('app', 'is-standby', !has);
    cls('app', 'no-deck', !env.settings.showDeck);
    cls('app', 'no-binds', !env.settings.showBinds);
    cls('app', 'motion-off', env.settings.motion === 'off');
    var linkOn = env.link.state === 'on';
    cls('app', 'link-off', !linkOn);

    var wantPickers = env.settings.showPickers !== false;
    cls('app', 'no-pick', !wantPickers);
    if (wantPickers !== pickersOn) { pickersOn = wantPickers; pickSlot = -1; relayout(true); }

    // which view
    var ctx = seatContext(S);
    if (deckShown !== env.settings.showDeck) {
      deckShown = env.settings.showDeck;
      if (!deckShown) setView('data', false);
      else if (viewId === 'data') setView(viewFor(ctx) || viewFor('ship'), false);
    }
    if (deck && deckShown && has) {
      var busy = pickSlot >= 0 || now - userPickedAt <= 4000 || anyHeld();
      var free = !fullPage(viewId) && !busy;
      if (lastCtx === null) {
        if (free) setView(viewFor(ctx) || viewId, false);
        lastCtx = ctx;
      } else if (ctx !== lastCtx && env.settings.autoPage) {
        // Taking or leaving a seat changes the view, unless the current one already suits it. While a finger is
        // on a key, a tab was just tapped or the block list is open, the change waits instead of being lost.
        if (busy) { /* try again on the next render */ }
        else {
          var v = currentView();
          if (!fullPage(viewId) && v && v.context !== ctx) setView(viewFor(ctx) || viewId, false);
          lastCtx = ctx;
        }
      } else lastCtx = ctx;
    }
    if (!has) lastCtx = null;
    var cur = currentView();
    var hv = deck && has && !ses.ended && !ses.loading && (S.ship.inSeat || ses.inPU) ? (cur && cur.context === ctx ? cur.id : viewFor(ctx)) : '';
    if (hv !== hereView) { hereView = hv; renderTabs(); }

    // ----- status bar: ship
    var seatTxt = !has ? 'STANDBY' : ses.ended ? 'OFFLINE' : ses.loading ? 'LOADING' : S.status.incap ? 'DOWNED' : S.ship.inSeat ? 'AT THE HELM' : ses.inPU ? 'ON FOOT' : 'MENU';
    var shipk = '<b>' + esc(seatTxt) + '</b>';
    if (S.ship.name) shipk += SEP + esc(S.ship.maker || S.ship.makerFull || S.ship.mfr || '');
    else if (ses.handle) shipk += SEP + esc(ses.handle);
    if (S.status.incap) shipk = '<span class="bad">DOWNED</span>' + (S.ship.name ? SEP + esc(S.ship.maker || S.ship.mfr || '') : '');
    else if (S.status.injuries.length) shipk += SEP + '<span class="warn">INJURED</span>';
    html('shipk', shipk);
    text('shipname', S.ship.name || (has ? (ses.inPU ? 'No ship yet' : 'Entering the verse') : 'Awaiting telemetry'));
    cls('shipname', 'idle', !S.ship.name);

    // ----- status bar: location
    var lk = S.loc.system ? esc(S.loc.system) : 'POSITION';
    if (S.loc.armistice === true) lk += SEP + '<span class="good">ARMISTICE</span>';
    else if (S.loc.armistice === false) lk += SEP + '<span class="warn">WEAPONS FREE</span>';
    if (S.loc.restricted) lk += SEP + '<span class="bad">RESTRICTED</span>';
    if (S.status.crimeUps > 0) lk += SEP + '<span class="bad">CRIMESTAT +' + S.status.crimeUps + '</span>';
    if (S.loc.commsDown) lk += SEP + '<span class="bad">COMMS DOWN</span>';
    if (S.loc.jurisdiction) lk += SEP + esc(S.loc.jurisdiction);
    if (S.loc.privateProp) lk += SEP + '<span class="warn">PRIVATE</span>';
    html('lock', lk);
    text('locname', S.loc.name || 'Unknown');
    cls('locname', 'idle', !S.loc.name);

    // ----- status bar: quantum route (only while it matters)
    var qs = S.qt.state;
    var justArrived = qs === 'arrived' && live && now - S.qt.arrivedAt < 90000;
    cls('c-qt', 'on', (qs === 'plotted' && has) || justArrived);
    cls('c-qt', 'plotted', qs === 'plotted' && live);
    text('qtk', qs === 'plotted' ? 'QT ROUTE LOCKED ' + dur(end - S.qt.since) : 'QUANTUM ARRIVAL');
    text('qtv', S.qt.destName || '--');

    // ----- status bar: contract
    var a = S.contract.active, o = S.contract.objective;
    var ratio = 0;
    if (a) {
      html('opsk', '<b>CONTRACT</b>' + SEP + esc(a.name));
      text('opsv', o ? (o.done ? 'Done: ' : '') + o.text : 'Waiting for an objective');
      cls('opsv', 'done', !!(o && o.done));
      cls('opsv', 'idle', !o);
      ratio = o && o.need ? Math.max(0, Math.min(1, o.have / o.need)) : (o && o.done ? 1 : 0);
    } else {
      html('opsk', 'CONTRACTS' + SEP + '<span class="good">' + S.contract.completed + ' DONE</span>' + SEP +
        (S.contract.failed ? '<span class="bad">' + S.contract.failed + ' FAILED</span>' : '0 FAILED'));
      text('opsv', has ? 'No active contract' : 'Contracts and objectives appear here');
      cls('opsv', 'done', false);
      cls('opsv', 'idle', true);
    }
    cls('opsbar', 'hide', !(a && o && (o.need || o.done)));
    var fill = $('opsfill');
    if (fill && cache.opsfill !== ratio) { cache.opsfill = ratio; fill.style.width = (ratio * 100).toFixed(0) + '%'; }

    // ----- status bar: rig and session
    var r = env.rig;
    var unit = r.tempUnit || '°';
    var parts = [];
    if (num(r.gpuTemp) || num(r.gpuLoad)) parts.push('GPU' + (num(r.gpuTemp) ? ' ' + Math.round(r.gpuTemp) + unit : '') + (num(r.gpuLoad) ? ' ' + Math.round(r.gpuLoad) + '%' : ''));
    if (num(r.cpuTemp) || num(r.cpuLoad)) parts.push('CPU' + (num(r.cpuTemp) ? ' ' + Math.round(r.cpuTemp) + unit : '') + (num(r.cpuLoad) ? ' ' + Math.round(r.cpuLoad) + '%' : ''));
    var hot = (num(r.gpuTemp) && r.gpuTemp >= 86) || (num(r.cpuTemp) && r.cpuTemp >= 92);
    html('rigk', parts.length ? (hot ? '<span class="bad">' + esc(parts.join('  ')) + '</span>' : esc(parts.join('  '))) : 'RIG');
    var fpsOk = num(r.fps) && r.fps > 0;
    text('fps', fpsOk ? Math.round(r.fps) : '--');
    text('dfps', fpsOk ? Math.round(r.fps) : '--');
    var sessMs = has ? (end - ses.start) : 0;
    text('sess', has ? dur(sessMs) : '--:--');
    var d = new Date(now);
    text('uee', (d.getFullYear() + 930) + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()));
    text('clock', pad2(d.getHours()) + ':' + pad2(d.getMinutes()));

    var ld = $('dot-log'), kd = $('dot-link'), gd = $('dot-game'), td = $('dot-tel');
    var tst = env.tel ? env.tel.state : 'off';
    if (td) td.className = 'dot ' + (tst === 'live' ? 'on' : tst === 'connecting' ? 'wait' : 'off');
    applyTel(env.tel);
    applyMining(env.mining);
    if (ld) ld.className = 'dot ' + (env.log.live ? 'on' : env.log.state === 'watching' ? 'wait' : 'off');
    if (kd) kd.className = 'dot ' + (linkOn ? 'on' : env.link.state === 'connecting' ? 'wait' : 'off');
    if (gd) gd.className = 'dot ' + (!linkOn ? 'off' : env.game.focused ? 'on' : env.game.running ? 'wait' : 'off');

    // ----- feed: OPS panel, feed group and ticker
    var feed = '', tick = '';
    if (S.feed.length) {
      var newest = S.feed[0].ts + S.feed[0].title;
      var fresh = topFeedKey && newest !== topFeedKey;
      var count = Math.min(S.feed.length, 14);
      for (var i = 0; i < count; i++) {
        var f = S.feed[i];
        feed += '<div class="fi ' + esc(f.tone) + (fresh && i === 0 ? ' new' : '') + '">' + icon(f.kind) + '<span class="ft mono">' + hhmm(f.ts) +
          '</span><span class="fb"><b>' + esc(f.title) + '</b>' + (f.text ? '<span>' + esc(f.text) + '</span>' : '') + '</span></div>';
        if (i < 8) tick += '<span class="tki ' + esc(f.tone) + (fresh && i === 0 ? ' new' : '') + '"><span class="tt mono">' + hhmm(f.ts) + '</span><b>' + esc(f.title) + '</b>' +
          (f.text ? '<span>' + esc(f.text) + '</span>' : '') + '</span>';
      }
      topFeedKey = newest;
    } else {
      feed = '<div class="hint">' + esc(env.log.hint || 'Waiting for the game log.') + '</div>';
      tick = '<span class="tki"><span>' + esc(has ? 'No events yet' : 'Waiting for Star Citizen. Events from the game log appear here.') + '</span></span>';
    }
    infoHtml.feed = feed;
    html('feed', feed);
    html('gfeed', feed);
    html('tkfeed', tick);

    // ----- telemetry panels
    text('system', S.loc.system ? S.loc.system + ' SYSTEM' : 'NO FIX');
    text('lockick', !has ? 'CURRENT POSITION' : ses.ended ? 'LAST KNOWN POSITION' : S.loc.kind === 'city' ? 'LANDING ZONE' : S.loc.kind === 'station' ? 'STATION' : S.loc.kind === 'outpost' ? 'SURFACE SITE' : 'CURRENT POSITION');
    text('dlocname', S.loc.name || 'Unknown');
    text('locsub', S.loc.name ? (S.loc.sub || S.loc.system || 'Deep space') : 'No position data yet');
    var chips = '';
    if (S.loc.armistice === true) chips += '<span class="chip good">Armistice</span>';
    else if (S.loc.armistice === false) chips += '<span class="chip warn">Weapons free</span>';
    if (S.loc.jurisdiction) chips += '<span class="chip">' + esc(S.loc.jurisdiction) + '</span>';
    if (S.loc.commsDown) chips += '<span class="chip bad">Comm array down</span>';
    else if (S.loc.monitored === false) chips += '<span class="chip mute">Unmonitored</span>';
    else if (S.loc.monitored === true) chips += '<span class="chip mute">Monitored</span>';
    if (S.loc.restricted) chips += '<span class="chip bad">Restricted area</span>';
    if (S.loc.privateProp) chips += '<span class="chip warn">Private property</span>';
    if (S.status.crimeUps > 0) chips += '<span class="chip bad">CrimeStat +' + S.status.crimeUps + '</span>';
    if (S.status.incap) chips += '<span class="chip bad">Incapacitated</span>';
    else if (S.status.injuries.length) chips += '<span class="chip warn">Injured x' + S.status.injuries.length + '</span>';
    if (S.party.active) chips += '<span class="chip">Party ' + (S.party.members.length + 1) + '</span>';
    if (!chips) chips = '<span class="chip mute">No zone data</span>';
    html('zonechips', chips);

    var stale = qs === 'arrived' && now - S.qt.arrivedAt > 15 * 60000 && live;
    cls('route', 'plotted', qs === 'plotted');
    cls('route', 'arrived', qs === 'arrived');
    text('rtfrom', S.qt.from || (qs === 'idle' ? '--' : 'Open space'));
    text('rtto', S.qt.destName || '--');
    text('rtstate', qs === 'plotted' ? 'ROUTE LOCKED ' + dur(end - S.qt.since) : qs === 'arrived' ? (stale ? 'LAST JUMP' : 'ARRIVED') : 'NO ROUTE');
    text('jumps', S.qt.jumps);
    text('lochere', S.loc.since ? dur(end - S.loc.since) : '--:--');
    text('deaths', S.status.deaths);

    text('t-done', S.contract.completed);
    text('t-fail', S.contract.failed);
    cls('contract', 'live', !!a);
    if (a) {
      text('ckick', 'ACTIVE CONTRACT / ' + dur(end - a.ts));
      text('cname', a.name);
      text('cobj', o ? (o.done ? 'Done: ' : 'Objective: ') + o.text : 'Waiting for an objective');
      cls('cobj', 'done', !!(o && o.done));
      cls('cbarwrap', 'hide', !(o && (o.need || o.done)));
      var bar = $('cbar');
      if (bar && cache.cbar !== ratio) { cache.cbar = ratio; bar.style.width = (ratio * 100).toFixed(0) + '%'; }
    } else {
      text('ckick', S.contract.accepted ? 'NO ACTIVE CONTRACT / ' + S.contract.accepted + ' ACCEPTED' : 'NO ACTIVE CONTRACT');
      text('cname', has ? 'Accept a contract and it will appear here' : 'Contracts, objectives and comms appear here');
      text('cobj', '');
      cls('cbarwrap', 'hide', true);
    }

    text('gamestate', env.game.running || env.rig.inGame ? 'STAR CITIZEN' : 'RIG');
    var arc = $('fpsarc');
    if (arc) {
      var frac = fpsOk ? Math.min(1, r.fps / 144) : 0;
      var sig = frac.toFixed(2) + (fpsOk && r.fps < 30 ? 'b' : fpsOk && r.fps < 50 ? 'w' : '');
      if (cache.fpsarc !== sig) {
        cache.fpsarc = sig;
        arc.style.strokeDashoffset = (151 * (1 - frac)).toFixed(1);
        arc.style.stroke = fpsOk && r.fps < 30 ? 'var(--bad)' : fpsOk && r.fps < 50 ? 'var(--warn)' : 'var(--accent)';
      }
    }
    meter('m-gput', r.gpuTemp, unit, 30, 95, 86);
    meter('m-gpul', r.gpuLoad, '%', 0, 100, null);
    meter('m-cput', r.cpuTemp, unit, 30, 100, 92);
    meter('m-cpul', r.cpuLoad, '%', 0, 100, null);
    var inn = S.ledger.earned + S.ledger.received, out = S.ledger.spent + S.ledger.shop, net = inn - out;
    text('net', (net > 0 ? '+' : '') + compact(net));
    cls('net', 'pos', net > 0);
    cls('net', 'neg', net < 0);
    text('led-in', compact(inn));
    text('led-out', compact(out));
    var wallet = env.tel && env.tel.state === 'live' && env.tel.data && env.tel.data.me ? Number(env.tel.data.me.uec) : NaN;
    text('tkled', isFinite(wallet) ? 'aUEC ' + Math.round(wallet).toLocaleString('en-US') + (inn || out ? ' (' + (net > 0 ? '+' : '') + compact(net) + ')' : '')
      : inn || out ? 'aUEC ' + (net > 0 ? '+' : '') + compact(net) : '');
    cls('tkled', 'pos', net > 0);
    cls('tkled', 'neg', net < 0);
    var buildTxt = ses.build ? 'SC ' + ses.build + ' ' + ses.channel + (ses.shard ? ' / ' + ses.shard : '') : 'aUEC FROM TRADE, SHOP AND TRANSFER REQUESTS';
    text('build', buildTxt);

    // ----- information blocks (the same data as the panels, sized for one slot)
    var locKick = !has ? 'POSITION' : ses.ended ? 'LAST KNOWN' : S.loc.kind === 'city' ? 'LANDING ZONE' : S.loc.kind === 'station' ? 'STATION' : S.loc.kind === 'outpost' ? 'SURFACE SITE' : 'POSITION';
    infoHtml.nav = '<div class="ib-k">' + locKick + (S.loc.system ? SEP + esc(S.loc.system) : '') + '</div>' +
      '<div class="ib-hero' + (S.loc.name ? '' : ' idle') + '">' + esc(S.loc.name || 'Unknown') + '</div>' +
      '<div class="ib-sub">' + esc(S.loc.name ? (S.loc.sub || S.loc.system || 'Deep space') : 'No position data yet') + '</div>' +
      '<div class="chips">' + chips + '</div>' +
      '<div class="ib-box' + (qs === 'plotted' ? ' hot' : '') + '"><div class="ib-k">' +
      (qs === 'plotted' ? 'ROUTE LOCKED ' + dur(end - S.qt.since) : qs === 'arrived' ? (stale ? 'LAST JUMP' : 'ARRIVED') : 'NO ROUTE') + '</div>' +
      '<div class="ib-rt"><span>' + esc(S.qt.from || (qs === 'idle' ? '--' : 'Open space')) + '</span>' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h17"/><path d="M14 6l6 6-6 6"/></svg><b>' + esc(S.qt.destName || '--') + '</b></div></div>' +
      '<div class="ib-stats">' + stat('QT JUMPS', S.qt.jumps) + stat('HERE', S.loc.since ? dur(end - S.loc.since) : '--:--') + stat('DEATHS', S.status.deaths) + '</div>';

    var ob = '';
    if (a) {
      ob = '<div class="ib-box hot"><div class="ib-k">ACTIVE / ' + dur(end - a.ts) + '</div><div class="ib-name">' + esc(a.name) + '</div>' +
        '<div class="ib-obj' + (o && o.done ? ' done' : '') + '">' + esc(o ? (o.done ? 'Done: ' : '') + o.text : 'Waiting for an objective') + '</div>' +
        (o && (o.need || o.done) ? '<div class="bar"><div class="barfill" style="width:' + (ratio * 100).toFixed(0) + '%"></div></div>' : '') + '</div>';
    } else {
      ob = '<div class="ib-box"><div class="ib-k">NO ACTIVE CONTRACT</div><div class="ib-obj">' +
        (has ? 'Accept a contract and it will appear here' : 'Contracts and objectives appear here') + '</div></div>';
    }
    infoHtml.ops = ob +
      '<div class="ib-stats">' + stat('DONE', S.contract.completed, S.contract.completed ? 'good' : '') + stat('FAILED', S.contract.failed, S.contract.failed ? 'bad' : '') +
      stat('ACCEPTED', S.contract.accepted || 0) + '</div>' +
      '<div class="ib-box ib-ledger"><div class="ib-k">SESSION aUEC</div><div class="ib-net mono' + (net > 0 ? ' pos' : net < 0 ? ' neg' : '') + '">' + (net > 0 ? '+' : '') + compact(net) + '</div>' +
      '<div class="ib-led"><span>IN <b class="mono good">' + compact(inn) + '</b></span><span>OUT <b class="mono bad">' + compact(out) + '</b></span></div></div>';

    infoHtml.rig = '<div class="ib-fps' + (fpsOk && r.fps < 30 ? ' bad' : fpsOk && r.fps < 50 ? ' warn' : '') + '"><span class="mono">' + (fpsOk ? Math.round(r.fps) : '--') + '</span><small>FPS</small></div>' +
      '<div class="ib-meters">' + gauge('GPU TEMP', r.gpuTemp, unit, 30, 95, 86) + gauge('GPU LOAD', r.gpuLoad, '%', 0, 100, null) +
      gauge('CPU TEMP', r.cpuTemp, unit, 30, 100, 92) + gauge('CPU LOAD', r.cpuLoad, '%', 0, 100, null) + '</div>' +
      '<div class="ib-stats">' + stat('SESSION', has ? dur(sessMs) : '--:--') + stat('CLOCK', pad2(d.getHours()) + ':' + pad2(d.getMinutes())) + '</div>' +
      '<div class="ib-sub">' + esc(ses.build ? buildTxt : (env.game.running || env.rig.inGame ? 'Star Citizen' : 'Game not running')) + '</div>';
    infoHtml.trade = tradeHtml(env.trade, now);
    html('g-nav', infoHtml.nav);
    html('g-ops', infoHtml.ops);
    html('g-rig', infoHtml.rig);
    html('g-trade', infoHtml.trade);

    // ----- ticker status
    text('deckstatus', env.link.demo ? 'DEMO' : !linkOn ? (env.link.state === 'connecting' ? 'LINKING' : 'LINK OFFLINE / START VERSE DECK LINK') :
      !env.game.running ? 'LINKED / GAME NOT RUNNING' : env.game.focused ? 'LINKED' : 'LINKED / GAME IN BACKGROUND');

    // effects
    var accent = env.settings.shipTheme && S.ship.color ? S.ship.color : env.settings.accent;
    if (cache.accent !== accent) { cache.accent = accent; document.documentElement.style.setProperty('--accent', accent); }
    VD.fx.set({ color: accent, seed: S.ship.cls || S.ship.name || 'standby', dim: !has || ses.ended, warp: qs === 'plotted' && live, motion: env.settings.motion });
    if (VD.screens) VD.screens.render(S, env, { now: now, has: has, live: live, end: end, net: net, fpsOk: fpsOk, seatTxt: seatTxt, chips: chips });
    relayout(false);
  }

  VD.ui = {
    init: function (handlers) {
      onKey = handlers.onKey || onKey;
      onLayout = handlers.onLayout || onLayout;
      onTrade = handlers.onTrade || onTrade;
      onMining = handlers.onMining || onMining;
      if (VD.art) VD.art.install();
      wireDeck();
    },
    setDeck: function (d) {
      deck = normalise(d);
      var ok = fullPage(viewId);
      for (var i = 0; i < deck.views.length; i++) if (deck.views[i].id === viewId) ok = true;
      if (!ok) viewId = deck.views.length ? deck.views[0].id : 'data';
      lastDeckView = {};
      pickSlot = -1;
      relayout(true);
    },
    setLayout: setLayout,
    layout: layout,
    findKey: findKey,
    setView: function (id) { setView(id, true); },
    setScreen: function (n) { screenIdx = n; cache.groups = null; cache.pager = null; renderDeck(); },
    render: render,
    fx: fx,
    toast: toast,
    keyResult: keyResult,
    setActs: setActs,
    setGround: setGround,
    airOf: airOf,
    dropLatches: dropLatches,
    /** For screens.js (the home page and the combat screen). */
    view: function () { return viewId; },
    anyHeld: anyHeld,
    here: function () { return hereView; },
    views: function () { return deck ? deck.views : []; },
    tabs: function () { cache.vtabs = null; renderTabs(); },
    closePicker: closePicker,
    /** Sends a Trade screen choice to Verse Deck Link. */
    trade: function (m) { onTrade(m); },
    /** Sends a mining readout choice (clear a refinery job) to Verse Deck Link. */
    mining: function (m) { onMining(m); },
    h: { esc: esc, icon: icon, keyHtml: keyHtml, findKey: findKey, compact: compact, dur: dur, pad2: pad2, num: num, SEP: SEP }
  };
})(globalThis.VD = globalThis.VD || {});

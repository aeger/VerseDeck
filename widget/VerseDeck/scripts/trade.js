/* Verse Deck - the Trade screen: a full page like Home. Pick the ship (or let the deck use the one you fly), where you
 * start (here, anywhere, or a place) and where you go (anywhere or a place). Shows the best runs for that choice,
 * what each end buys and sells, and the hold. The numbers come from Verse Deck Link (UEX prices and Game.log):
 *   {t:'trade', pick:{ship,from,to,reach}, ship, scu, shipAuto, detected, here, from, to, runs[], mFrom, mTo, hold[], uec, pricesAge}
 *   {t:'tradecat', ships:[{n,s,co}], places:[{k,n,sys,body,sub,kind,box}]}
 * Choices go back as {t:'trade', op:'set', ship|from|to|reach} or {op:'swap'}; the tray keeps them. */
(function (VD) {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var cache = {};
  function set(id, v) {
    if (cache[id] === v) return;
    cache[id] = v;
    var el = $(id);
    if (el) el.innerHTML = v;
  }
  function H() { return VD.ui.h; }
  function esc(s) { return H().esc(s == null ? '' : String(s)); }
  function money(n) { return typeof n === 'number' && isFinite(n) ? Math.round(n).toLocaleString('en-US') : '--'; }
  function short(n) { return H().compact(n); }

  // Screen state that only the deck needs: which side tab and which picker is open.
  var ui = { side: '', pick: '', co: '', sys: '', body: '' };
  var envRef = null;

  function send(m) { if (VD.ui.trade) VD.ui.trade(m); }

  function ageTag(h) {
    if (typeof h !== 'number' || h < 24) return '';
    return '<i class="td-age' + (h >= 24 * 7 ? ' old' : '') + '">' + Math.round(h / 24) + 'd old</i>';
  }

  // ---------- top bar ----------
  function pickCard(kind, label, tag, value, sub, cls) {
    return '<div class="td-sel ' + kind + (cls ? ' ' + cls : '') + '" data-tp="' + kind + '">' +
      '<span class="k">' + label + (tag ? '<em>' + tag + '</em>' : '') + '</span>' +
      '<b>' + esc(value) + '</b><span class="s">' + esc(sub) + '</span><span class="chev">&#9662;</span></div>';
  }

  function topBar(t) {
    var h = H();
    var p = t.pick || {};
    var ship = pickCard('ship', 'SHIP', t.shipAuto ? 'AUTO' : 'PICKED', t.ship || 'Pick a ship', t.scu ? t.scu + ' SCU hold' : 'No cargo ship known', t.ship ? '' : 'warn');
    var fromV = p.from === '*' ? 'Anywhere' : t.from ? t.from.n : 'Where are you?';
    var fromS = p.from === '*' ? 'Every terminal' + (p.reach === 'all' ? '' : ', one system') : t.from ? t.from.sub + ', ' + t.from.sys : 'Open a terminal or pick a start';
    var from = pickCard('from', 'FROM', p.from === '' ? 'HERE' : p.from === '*' ? 'ANY' : 'PICKED', fromV, fromS, !t.from && p.from !== '*' ? 'warn' : '');
    var to = pickCard('to', 'TO', p.to ? 'PICKED' : 'ANY', t.to ? t.to.n : 'Anywhere', t.to ? t.to.sub + ', ' + t.to.sys : 'Best place to sell', '');
    var swap = '<div class="td-btn swap" data-ta="swap" title="Swap">&#8646;</div>';
    var reach = '<div class="td-btn reach' + (p.reach === 'all' ? ' on' : '') + '" data-ta="reach"><span class="k">REACH</span><b>' + (p.reach === 'all' ? 'ALL SYSTEMS' : 'THIS SYSTEM') + '</b></div>';
    var wallet = typeof t.uec === 'number' ? '<div class="td-st"><span class="k">WALLET</span><b class="mono">' + money(t.uec) + '</b></div>' : '';
    var age = '<div class="td-st"><span class="k">UEX PRICES</span><b class="mono' + (t.pricesAge > 90 ? ' warn' : '') + '">' +
      (typeof t.pricesAge === 'number' ? (t.pricesAge < 2 ? 'NOW' : t.pricesAge + ' MIN') : '--') + '</b></div>';
    return '<div class="td-home" data-ta="home">' + h.icon('home') + '</div><div class="td-title">' + h.icon('trade') + '<b>TRADE</b></div>' +
      ship + from + swap + to + reach + '<div class="grow"></div>' + wallet + age;
  }

  // ---------- best runs ----------
  function runsPanel(t) {
    var r = t.runs || [];
    var p = t.pick || {};
    var head = '<div class="td-ph"><b>BEST RUNS</b><span>' + esc((t.from ? 'from ' + t.from.n : p.from === '*' ? 'from anywhere' : '') +
      (t.to ? ' to ' + t.to.n : '') + (t.scu ? ', ' + t.scu + ' SCU' : '')) + '</span><span class="grow"></span><span class="hint">Tap a run to lock both ends</span></div>';
    if (t.state === 'nodata' || t.state === 'loading' || !t.state) return head + '<div class="td-empty">Loading UEX prices</div>';
    if (!t.runs) return head + '<div class="td-empty">' + esc(t.note || (t.state === 'noship' ? 'Pick your ship' : 'Pick where you start')) + '</div>';
    if (!r.length) return head + '<div class="td-empty">No profitable run for this choice in the UEX data' + (p.reach !== 'all' ? '. Try Reach: All systems.' : '') + '</div>';
    var out = head + '<div class="td-cols"><span>COMMODITY</span><span>ROUTE</span><span>BUY &rarr; SELL / SCU</span><span>LOAD</span><span>PROFIT</span></div><div class="td-list">';
    for (var i = 0; i < r.length; i++) {
      var x = r[i];
      out += '<div class="td-run" data-run="' + i + '">' +
        '<div class="c"><b>' + esc(x.c) + '</b><span>' + (typeof x.stock === 'number' ? 'Stock ' + money(x.stock) + ' SCU' : 'Stock unknown') + ageTag(x.age) + '</span></div>' +
        '<div class="rt"><div><b>' + esc(x.from) + '</b><span>' + esc(x.fromSub) + '</span></div><i>&rarr;</i><div><b>' + esc(x.to) + '</b><span>' + esc(x.toSub) + '</span></div>' +
        '<em>' + (typeof x.gm === 'number' ? x.gm + ' Gm' : '') + (x.jump ? ' JUMP' : '') + '</em></div>' +
        '<div class="px mono">' + money(x.buy) + ' &rarr; ' + money(x.sell) + '<span>+' + money(x.margin) + ' / SCU</span></div>' +
        '<div class="ld mono">' + x.scu + ' SCU<span>cost ' + short(x.cost) + '</span></div>' +
        '<div class="pf mono">+' + short(x.profit) + '</div></div>';
    }
    return out + '</div>';
  }

  // ---------- side: markets and hold ----------
  function sideTabs(t) {
    var tabs = [];
    if (t.hold && t.hold.length) tabs.push(['hold', 'HOLD', t.hold.length + ' lot' + (t.hold.length > 1 ? 's' : '')]);
    if (t.mFrom) { tabs.push(['fbuy', 'BUY AT', t.mFrom.n]); tabs.push(['fsell', 'SELL AT', t.mFrom.n]); }
    if (t.mTo) { tabs.push(['tsell', 'SELL AT', t.mTo.n]); tabs.push(['tbuy', 'BUY AT', t.mTo.n]); }
    return tabs;
  }

  function marketRows(list, kind) {
    if (!list || !list.length) return '<div class="td-empty">Nothing ' + (kind === 'buy' ? 'for sale' : 'wanted') + ' here in the UEX data</div>';
    var out = '<div class="td-mcols"><span>COMMODITY</span><span>' + (kind === 'buy' ? 'PRICE' : 'PAYS') + '</span><span>' + (kind === 'buy' ? 'BEST SALE' : 'CHEAPEST SOURCE') + '</span><span>MARGIN</span></div><div class="td-list">';
    for (var i = 0; i < list.length; i++) {
      var x = list[i];
      var m = typeof x.margin === 'number' ? x.margin : null;
      out += '<div class="td-mrow' + (x.bk ? '' : ' na') + '" data-mk="' + esc(x.bk || '') + '" data-mside="' + kind + '">' +
        '<div class="c"><b>' + esc(x.c) + '</b><span>' + (typeof x.stock === 'number' ? 'Stock ' + money(x.stock) : '') + ageTag(x.age) + '</span></div>' +
        '<div class="mono pr">' + money(x.price) + '</div>' +
        '<div class="bt">' + (x.best ? '<b>' + esc(x.best) + '</b><span class="mono">' + money(x.bp) + '</span>' : '<span>None in reach</span>') + '</div>' +
        '<div class="mono mg ' + (m === null ? '' : m > 0 ? 'good' : 'bad') + '">' + (m === null ? '--' : (m > 0 ? '+' : '') + money(m)) + '</div></div>';
    }
    return out + '</div>';
  }

  function holdRows(t) {
    var out = '<div class="td-list">';
    var h = t.hold || [];
    for (var i = 0; i < h.length; i++) {
      out += '<div class="td-lot"><div class="c"><b>' + h[i].scu + ' SCU ' + esc(h[i].c) + '</b><span>paid ' + money(h[i].paid) + ' / SCU' + (h[i].from ? ' at ' + esc(h[i].from) : '') + '</span></div></div>';
      var b = h[i].best || [];
      for (var j = 0; j < b.length; j++) {
        var p = b[j].profit;
        out += '<div class="td-mrow sell"><div class="c"><b>' + esc(b[j].to) + '</b><span>' + esc(b[j].toSub || '') + (typeof b[j].gm === 'number' ? ', ' + b[j].gm + ' Gm' : '') + ageTag(b[j].age) + '</span></div>' +
          '<div class="mono pr">' + money(b[j].price) + '</div><div></div><div class="mono mg ' + (p >= 0 ? 'good' : 'bad') + '">' + (p >= 0 ? '+' : '') + short(p) + '</div></div>';
      }
      if (!b.length) out += '<div class="td-empty">No UEX sell price for this</div>';
    }
    var armed = Date.now() - clearArm < 4000;
    return out + '</div><div class="td-clear' + (armed ? ' arm' : '') + '" data-ta="clear">' + (armed ? 'Tap again to clear the hold' : 'Clear hold (sold elsewhere or lost)') + '</div>';
  }
  var clearArm = 0;

  function sidePanel(t) {
    var tabs = sideTabs(t);
    if (!tabs.length) return '<div class="td-ph"><b>MARKET</b></div><div class="td-empty">Pick a start or a destination to see what it buys and sells</div>';
    var ids = tabs.map(function (x) { return x[0]; });
    if (ids.indexOf(ui.side) < 0) ui.side = ids[0];
    var head = '<div class="td-tabs">';
    for (var i = 0; i < tabs.length; i++) head += '<div class="td-tab' + (tabs[i][0] === ui.side ? ' on' : '') + '" data-side="' + tabs[i][0] + '"><span class="k">' + tabs[i][1] + '</span><b>' + esc(tabs[i][2]) + '</b></div>';
    head += '</div>';
    var body = ui.side === 'hold' ? holdRows(t)
      : ui.side === 'fbuy' ? marketRows(t.mFrom.buy, 'buy') : ui.side === 'fsell' ? marketRows(t.mFrom.sell, 'sell')
      : ui.side === 'tsell' ? marketRows(t.mTo.sell, 'sell') : marketRows(t.mTo.buy, 'buy');
    return head + body;
  }

  // ---------- pickers ----------
  function cat() { return (envRef && envRef.tradeCat) || { ships: [], places: [] }; }

  function shipPicker(t) {
    var c = cat(), cos = [], seen = {};
    for (var i = 0; i < c.ships.length; i++) if (!seen[c.ships[i].co]) { seen[c.ships[i].co] = 1; cos.push(c.ships[i].co); }
    cos.sort();
    if (!ui.co) {
      var cur = t.ship || t.detected || '';
      for (i = 0; i < c.ships.length; i++) if (c.ships[i].n === cur) ui.co = c.ships[i].co;
      if (!ui.co) ui.co = cos[0] || '';
    }
    var left = '<div class="tp-opt auto' + (t.shipAuto ? ' on' : '') + '" data-pv="">' + '<b>AUTO</b><span>' + esc(t.detected ? t.detected : 'The ship you fly') + '</span></div>';
    for (i = 0; i < cos.length; i++) left += '<div class="tp-opt' + (cos[i] === ui.co ? ' on' : '') + '" data-co="' + esc(cos[i]) + '"><b>' + esc(cos[i]) + '</b></div>';
    var grid = '';
    for (i = 0; i < c.ships.length; i++) {
      var s = c.ships[i];
      if (s.co !== ui.co) continue;
      var nm = s.n, first = s.co.split(' ')[0];
      if (nm.indexOf(first + ' ') === 0) nm = nm.substring(first.length + 1);
      grid += '<div class="tp-tile' + (!t.shipAuto && s.n === t.ship ? ' on' : '') + '" data-pv="' + esc(s.n) + '"><b>' + esc(nm) + '</b><span class="mono">' + s.s + ' SCU</span></div>';
    }
    return { title: 'PICK A SHIP', left: left, grid: grid || '<div class="td-empty">No ships listed yet</div>', top: '' };
  }

  function placePicker(t, which) {
    var c = cat(), p = t.pick || {};
    var cur = which === 'from' ? p.from : p.to;
    var curPlace = which === 'from' ? t.from : t.to;
    var syss = [], bodies = [], seen = {};
    for (var i = 0; i < c.places.length; i++) if (!seen[c.places[i].sys]) { seen[c.places[i].sys] = 1; syss.push(c.places[i].sys); }
    if (!ui.sys || syss.indexOf(ui.sys) < 0) ui.sys = (curPlace && curPlace.sys) || (t.here && t.here.sys) || syss[0] || '';
    seen = {};
    for (i = 0; i < c.places.length; i++) if (c.places[i].sys === ui.sys && !seen[c.places[i].body]) { seen[c.places[i].body] = 1; bodies.push(c.places[i].body); }
    if (!ui.body || bodies.indexOf(ui.body) < 0) ui.body = curPlace && curPlace.sys === ui.sys && bodies.indexOf(curPlace.body) >= 0 ? curPlace.body : bodies[0] || '';
    var top = '';
    if (which === 'from') top += '<div class="tp-opt wide' + (cur === '' ? ' on' : '') + '" data-pv=""><b>HERE</b><span>' + esc(t.here ? t.here.n : 'Not known yet') + '</span></div>';
    top += '<div class="tp-opt wide' + (cur === '*' || (which === 'to' && !cur) ? ' on' : '') + '" data-pv="*"><b>ANYWHERE</b><span>' + (which === 'from' ? 'Best buys in reach' : 'Best place to sell') + '</span></div>';
    top += '<div class="grow"></div>';
    for (i = 0; i < syss.length; i++) top += '<div class="tp-sys' + (syss[i] === ui.sys ? ' on' : '') + '" data-sys="' + esc(syss[i]) + '">' + esc(syss[i]) + '</div>';
    var left = '';
    for (i = 0; i < bodies.length; i++) {
      var n = 0;
      for (var j = 0; j < c.places.length; j++) if (c.places[j].sys === ui.sys && c.places[j].body === bodies[i]) n++;
      left += '<div class="tp-opt' + (bodies[i] === ui.body ? ' on' : '') + '" data-body="' + esc(bodies[i]) + '"><b>' + esc(bodies[i]) + '</b><span>' + n + ' place' + (n > 1 ? 's' : '') + '</span></div>';
    }
    var grid = '';
    for (i = 0; i < c.places.length; i++) {
      var x = c.places[i];
      if (x.sys !== ui.sys || x.body !== ui.body) continue;
      var isHere = t.here && t.here.k === x.k;
      grid += '<div class="tp-tile place ' + esc(x.kind) + (curPlace && curPlace.k === x.k ? ' on' : '') + '" data-pv="' + esc(x.k) + '">' +
        (isHere ? '<i class="here">HERE</i>' : '') + '<b>' + esc(x.n) + '</b><span>' + esc(x.sub) + '</span><span class="box">' + esc(x.kind) + (x.box ? ', max ' + x.box + ' SCU box' : '') + '</span></div>';
    }
    return { title: which === 'from' ? 'WHERE DO YOU START?' : 'WHERE ARE YOU GOING?', left: left, grid: grid, top: top };
  }

  function pickerHtml(t) {
    if (!ui.pick) return '';
    var v = ui.pick === 'ship' ? shipPicker(t) : placePicker(t, ui.pick);
    return '<div class="tp-head"><b>' + v.title + '</b>' + (v.top ? '<div class="tp-top">' + v.top + '</div>' : '<div class="grow"></div>') +
      '<div class="td-btn close" data-ta="close">' + H().icon('cross') + 'CLOSE</div></div>' +
      '<div class="tp-body"><div class="tp-left">' + v.left + '</div><div class="tp-grid">' + v.grid + '</div></div>';
  }

  // ---------- render ----------
  function render(env) {
    envRef = env;
    var t = env.trade || { state: 'loading', pick: {} };
    if (!t.pick) t.pick = {};
    set('td-top', topBar(t));
    set('td-runs', runsPanel(t));
    set('td-side', sidePanel(t));
    var pk = pickerHtml(t);
    set('td-pick', pk);
    var el = $('td-pick');
    if (el) el.classList.toggle('on', !!pk);
  }

  // ---------- touch ----------
  // Lists scroll by dragging, so a choice is made on release, and only when the finger did not move.
  var down = null;
  function wire() {
    var root = $('trade');
    if (!root) return;
    root.addEventListener('pointerdown', function (e) { down = { x: e.clientX, y: e.clientY, t: e.target }; });
    root.addEventListener('pointercancel', function () { down = null; });
    root.addEventListener('pointerup', function (e) {
      if (!down) return;
      var moved = Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y);
      var target = down.t;
      down = null;
      if (moved > 14) return;
      tap(target);
    });
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  function closest(el, sel) { return el && el.closest ? el.closest(sel) : null; }

  function tap(target) {
    var t = (envRef && envRef.trade) || { pick: {} };
    var el;
    if ((el = closest(target, '[data-pv]')) && ui.pick) {
      var v = el.getAttribute('data-pv'), m = { op: 'set' };
      m[ui.pick] = v;
      ui.pick = '';
      send(m);
      return redraw();
    }
    if ((el = closest(target, '[data-co]'))) { ui.co = el.getAttribute('data-co'); return redraw(); }
    if ((el = closest(target, '[data-sys]'))) { ui.sys = el.getAttribute('data-sys'); ui.body = ''; return redraw(); }
    if ((el = closest(target, '[data-body]'))) { ui.body = el.getAttribute('data-body'); return redraw(); }
    if ((el = closest(target, '[data-tp]'))) { ui.pick = el.getAttribute('data-tp'); ui.co = ''; ui.sys = ''; ui.body = ''; return redraw(); }
    if ((el = closest(target, '[data-side]'))) { ui.side = el.getAttribute('data-side'); return redraw(); }
    if ((el = closest(target, '[data-run]'))) {
      var r = (t.runs || [])[Number(el.getAttribute('data-run'))];
      if (r) { send({ op: 'set', from: r.fk, to: r.tk }); ui.side = 'tsell'; }
      return;
    }
    if ((el = closest(target, '[data-mk]'))) {
      var k = el.getAttribute('data-mk');
      if (!k) return;
      // A buy row points at where to sell it; a sell row at where to buy it.
      var mm = { op: 'set' };
      if (el.getAttribute('data-mside') === 'buy') mm.to = k; else mm.from = k;
      send(mm);
      return;
    }
    if ((el = closest(target, '[data-ta]'))) {
      var a = el.getAttribute('data-ta');
      if (a === 'home') VD.ui.setView('home');
      else if (a === 'close') { ui.pick = ''; redraw(); }
      else if (a === 'swap') send({ op: 'swap' });
      else if (a === 'reach') send({ op: 'set', reach: (t.pick || {}).reach === 'all' ? '' : 'all' });
      else if (a === 'clear') {
        if (Date.now() - clearArm < 4000) { clearArm = 0; send({ op: 'clear' }); }
        else clearArm = Date.now();
        redraw();
      }
    }
  }

  function redraw() { if (envRef) render(envRef); }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();

  VD.tradeScreen = { render: render };
})(globalThis.VD = globalThis.VD || {});

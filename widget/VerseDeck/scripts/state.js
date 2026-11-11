/* Verse Deck - session state built from parsed Game.log events. No DOM access. */
(function (VD) {
  'use strict';

  var N = VD.names;
  var FEED_MAX = 40;

  function fresh() {
    return {
      rev: 0,
      session: { start: 0, last: 0, build: '', channel: '', shard: '', region: '', handle: '', mode: '',
        inPU: false, ended: false, endReason: '', loading: false, crashed: false },
      ship: { cls: '', mfr: '', maker: '', makerFull: '', color: '', name: '', inSeat: false, since: 0 },
      loc: { code: '', name: '', sub: '', system: '', kind: '', since: 0, jurisdiction: '', armistice: null,
        monitored: null, commsDown: false, privateProp: false, restricted: false },
      qt: { state: 'idle', from: '', dest: '', destName: '', destSub: '', since: 0, arrivedAt: 0, jumps: 0 },
      contract: { active: null, objective: null, accepted: 0, completed: 0, failed: 0, known: {}, done: {} },
      ledger: { spent: 0, earned: 0, received: 0, shop: 0, trades: 0, last: null },
      status: { crimes: 0, crimeUps: 0, lastCrime: '', deaths: 0, lastDeath: 0, incap: false, injuries: [] },
      party: { active: false, members: [] },
      feed: [],
      fx: null,
      lines: 0
    };
  }

  function money(n) { return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  function create() {
    var S = fresh();
    var lastShopBuy = null;
    var lastTrade = null;

    function push(ev, kind, tone, title, text, live) {
      S.feed.unshift({ ts: ev.ts, kind: kind, tone: tone, title: title, text: text || '' });
      if (S.feed.length > FEED_MAX) S.feed.length = FEED_MAX;
      if (live) S.fx = { kind: kind, tone: tone, ts: Date.now(), title: title };
    }

    function setShip(rec, ts) {
      if (!rec) return;
      if (rec.cls && rec.cls === S.ship.cls) return;
      S.ship.cls = rec.cls; S.ship.mfr = rec.mfr; S.ship.maker = rec.maker; S.ship.makerFull = rec.makerFull;
      S.ship.color = rec.color; S.ship.name = rec.name; S.ship.since = ts;
    }

    function setPlace(p, ts) {
      if (S.loc.code === p.code && S.loc.name === p.name) return false;
      S.loc.code = p.code; S.loc.name = p.name; S.loc.sub = p.sub; S.loc.kind = p.kind; S.loc.since = ts;
      if (p.system) S.loc.system = p.system;
      return true;
    }

    function isMe(name) { return !S.session.handle || !name || name === S.session.handle; }

    function died(ev, why, live) {
      if (ev.ts - S.status.lastDeath < 45000) return; // several log lines describe one death
      S.status.deaths++;
      S.status.lastDeath = ev.ts;
      S.status.incap = false;
      S.status.injuries = [];
      S.ship.inSeat = false;
      push(ev, 'medical', 'bad', 'Vital signs lost', why, live);
    }

    function finishContract(ev, id, name, outcome, live) {
      var key = id || name;
      if (key && S.contract.done[key]) return;
      if (key) S.contract.done[key] = outcome;
      var known = (id && S.contract.known[id]) || null;
      var label = name || (known && known.name) || 'Contract';
      if (name && !id) {
        for (var k in S.contract.known) {
          if (S.contract.known[k].name === name) { S.contract.done[k] = outcome; id = k; }
        }
      } else if (id && known) {
        S.contract.done[known.name] = outcome;
      }
      if (outcome === 'complete') { S.contract.completed++; push(ev, 'contract', 'good', 'Contract complete', label, live); }
      else if (outcome === 'failed') { S.contract.failed++; push(ev, 'contract', 'bad', 'Contract failed', label, live); }
      else push(ev, 'contract', 'warn', 'Contract ' + outcome, label, live);
      var a = S.contract.active;
      if (a && ((id && a.id === id) || a.name === label)) { S.contract.active = null; S.contract.objective = null; }
    }

    function notice(ev, live) {
      var t = ev.text;
      var m;
      // Zones and jurisdiction
      if (/^Entering Armistice Zone/i.test(t)) { S.loc.armistice = true; return push(ev, 'zone', 'good', 'Armistice zone', 'Combat prohibited', live); }
      if (/^Leaving Armistice Zone/i.test(t)) { S.loc.armistice = false; return push(ev, 'zone', 'warn', 'Left armistice', 'Weapons free', live); }
      if ((m = /^Entered (.+?) Jurisdiction/i.exec(t))) {
        if (S.loc.jurisdiction !== m[1]) { S.loc.jurisdiction = m[1]; push(ev, 'zone', 'info', 'Jurisdiction', m[1], live); }
        return;
      }
      if (/^Entered Monitored Space/i.test(t)) { S.loc.monitored = true; S.loc.commsDown = false; return; }
      if (/^Exited Monitored Space/i.test(t)) { S.loc.monitored = false; return; }
      if (/^Monitored Space Down/i.test(t)) { S.loc.commsDown = true; return push(ev, 'zone', 'warn', 'Comm array down', 'Space is unmonitored', live); }
      if (/^Monitored Space Restored/i.test(t)) { S.loc.commsDown = false; return push(ev, 'zone', 'info', 'Comm array restored', '', live); }
      if (/^Entering Private Property/i.test(t)) { S.loc.privateProp = true; return push(ev, 'zone', 'warn', 'Private property', 'Trespassing risk', live); }
      if (/^Leaving Private Property/i.test(t)) { S.loc.privateProp = false; return; }
      if (/^Leaving Restricted Area/i.test(t)) { S.loc.restricted = false; return; }
      if (/^Restricted Area/i.test(t)) { S.loc.restricted = true; return push(ev, 'zone', 'bad', 'Restricted area', 'Leave immediately', live); }

      // Contracts and objectives
      if ((m = /^Contract Accepted:\s*(.+)$/i.exec(t))) {
        var name = m[1].trim();
        if (ev.missionId && S.contract.known[ev.missionId]) return; // duplicate notice
        if (ev.missionId) S.contract.known[ev.missionId] = { name: name, ts: ev.ts };
        S.contract.accepted++;
        S.contract.active = { id: ev.missionId, name: name, ts: ev.ts };
        S.contract.objective = null;
        return push(ev, 'contract', 'info', 'Contract accepted', name, live);
      }
      if ((m = /^Contract Complete:\s*(.*)$/i.exec(t))) return finishContract(ev, ev.missionId, m[1].trim(), 'complete', live);
      if ((m = /^Contract Failed:\s*(.*)$/i.exec(t))) return finishContract(ev, ev.missionId, m[1].trim(), 'failed', live);
      if ((m = /^Contract (Abandoned|Withdrawn|Expired|Cancell?ed):\s*(.*)$/i.exec(t))) return finishContract(ev, ev.missionId, m[2].trim(), m[1].toLowerCase(), live);
      if ((m = /^Contract (Shared|Available|Offer(?:ed)?):\s*(.+)$/i.exec(t))) return push(ev, 'contract', 'info', 'Contract ' + m[1].toLowerCase(), m[2].trim(), live);
      if ((m = /^New Objective:\s*(.+)$/i.exec(t))) {
        var p = /(\d[\d,]*)\s*\/\s*(\d[\d,]*)/.exec(m[1]);
        S.contract.objective = { text: m[1].trim(), ts: ev.ts, done: false,
          have: p ? parseInt(p[1].replace(/,/g, ''), 10) : null, need: p ? parseInt(p[2].replace(/,/g, ''), 10) : null };
        return push(ev, 'objective', 'info', 'New objective', m[1].trim(), live);
      }
      if ((m = /^Objective (Complete|Failed|Updated|Withdrawn):\s*(.*)$/i.exec(t))) {
        var o = S.contract.objective;
        if (o && m[1] === 'Complete' && (!m[2] || o.text.indexOf(m[2].trim().slice(0, 24)) === 0)) o.done = true;
        return push(ev, 'objective', m[1] === 'Failed' ? 'bad' : m[1] === 'Complete' ? 'good' : 'info', 'Objective ' + m[1].toLowerCase(), m[2].trim(), live);
      }

      // Ship channel: "You have joined channel 'Drake Cutlass Black : Owner'."
      if ((m = /^You have joined channel '(.+?)\s*:\s*([^']*)'/i.exec(t))) {
        var rec = N.shipFromDisplay(m[1]);
        if (rec && (!S.ship.cls || !S.ship.mfr || S.ship.mfr === rec.mfr)) {
          if (!S.ship.cls) { S.ship.mfr = rec.mfr; S.ship.maker = rec.maker; S.ship.makerFull = rec.makerFull; S.ship.color = rec.color; S.ship.since = ev.ts; }
          S.ship.name = rec.name;
        }
        return push(ev, 'ship', 'info', 'Boarded', m[1], live);
      }

      // Party
      if ((m = /^Party (.+?) (connected|disconnected)\.?$/i.exec(t))) {
        var on = m[2].toLowerCase() === 'connected';
        var idx = S.party.members.indexOf(m[1]);
        if (on && idx === -1) S.party.members.push(m[1]);
        if (!on && idx !== -1) S.party.members.splice(idx, 1);
        S.party.active = S.party.active || on;
        return push(ev, 'party', on ? 'good' : 'warn', on ? 'Party member online' : 'Party member offline', m[1], live);
      }
      if ((m = /^(.+?) Party Invite Received/i.exec(t))) return push(ev, 'party', 'info', 'Party invite', 'From ' + m[1], live);
      if (/^You have joined\s+party/i.test(t)) { S.party.active = true; return push(ev, 'party', 'good', 'Joined party', '', live); }
      if (/^(You have left the party|You have been kicked from the party|Party Disbanded)/i.test(t)) {
        S.party.active = false; S.party.members = [];
        return push(ev, 'party', 'warn', 'Party ended', t, live);
      }
      if ((m = /^New Member Joined (.+?) has joined the channel/i.exec(t))) return push(ev, 'party', 'info', 'Crew aboard', m[1], live);
      if ((m = /^Member Left (.+?) has left the channel/i.exec(t))) return push(ev, 'party', 'info', 'Crew departed', m[1], live);

      // Law
      if ((m = /^Crime Committed:\s*(.+)$/i.exec(t))) {
        S.status.crimes++; S.status.lastCrime = m[1].trim();
        return push(ev, 'crime', 'bad', 'Crime committed', m[1].trim(), live);
      }
      if (/^CrimeStat Rating Increased/i.test(t)) { S.status.crimeUps++; return push(ev, 'crime', 'bad', 'CrimeStat increased', '', live); }
      if (/^CrimeStat Rating Decreased/i.test(t)) { S.status.crimeUps = Math.max(0, S.status.crimeUps - 1); return push(ev, 'crime', 'good', 'CrimeStat decreased', '', live); }
      if ((m = /^Fined\s*(.+)$/i.exec(t))) return push(ev, 'crime', 'warn', 'Fined', m[1], live);

      // Medical
      if ((m = /^(Minor|Moderate|Severe) Injury Detected - (.+?) - Tier (\d)/i.exec(t))) {
        S.status.injuries.push({ part: m[2], level: m[1], tier: parseInt(m[3], 10) });
        if (S.status.injuries.length > 6) S.status.injuries.shift();
        return push(ev, 'medical', m[1] === 'Minor' ? 'warn' : 'bad', m[1] + ' injury', m[2] + ' / T' + m[3] + ' treatment', live);
      }
      if (/^Incapacitated/i.test(t)) { S.status.incap = true; return push(ev, 'medical', 'bad', 'Incapacitated', 'Awaiting rescue', live); }
      if (/^Standby, Local Emergency Services/i.test(t)) return push(ev, 'medical', 'warn', 'Emergency services', 'En route', live);

      // Money and items
      if ((m = /^(.+?) has sent you:?\s*([\d,]+)\s*aUEC/i.exec(t))) {
        var amt = parseInt(m[2].replace(/,/g, ''), 10) || 0;
        S.ledger.received += amt;
        return push(ev, 'trade', 'good', '+' + money(amt) + ' aUEC', 'Transfer from ' + m[1], live);
      }
      if ((m = /^Received Blueprint:\s*(.+)$/i.exec(t))) return push(ev, 'reward', 'good', 'Blueprint received', m[1].replace(/\s*\[BP\]\s*$/, '').trim(), live);
      if (/^Transaction Complete/i.test(t)) return;
      if (/^Low Fuel/i.test(t)) return push(ev, 'ship', 'warn', 'Low fuel', '', live);
      if (/^Hangar Request Completed/i.test(t)) return push(ev, 'ship', 'info', 'Hangar assigned', '', live);
      if ((m = /^Quantum Travel Calibration (Started|Complete) By (.+)$/i.exec(t))) {
        return push(ev, 'nav', 'info', 'Quantum calibration ' + m[1].toLowerCase(), m[2], live);
      }
      if (/^Downloading:/i.test(t)) return;
      // Anything else still reaches the feed so new HUD messages are never lost.
      var parts = /^([^:]{3,40}):\s*(.+)$/.exec(t);
      push(ev, 'hud', 'info', parts ? parts[1] : t, parts ? parts[2] : '', live);
    }

    function apply(ev, live) {
      if (!ev) return;
      S.rev++;
      if (ev.ts) {
        if (!S.session.start) S.session.start = ev.ts;
        if (ev.ts > S.session.last) S.session.last = ev.ts;
      }
      var p;
      switch (ev.type) {
        case 'notice': notice(ev, live); break;
        case 'log_start': S.session.ended = false; break;
        case 'build': if (!S.session.build || /^1\.0\./.test(S.session.build)) S.session.build = ev.version; break;
        case 'branch': if (!S.session.build || /^1\.0\./.test(S.session.build)) S.session.build = ev.version; break;
        case 'channel': S.session.channel = ev.channel; break;
        case 'handle': if (ev.name) S.session.handle = ev.name; break;
        case 'shard':
          p = N.shard(ev.id); S.session.shard = p.label; S.session.region = p.region;
          push(ev, 'system', 'info', 'Shard joined', p.label, live);
          break;
        case 'mode':
          S.session.mode = ev.rules; S.session.inPU = ev.rules === 'SC_Default'; S.session.loading = false;
          break;
        case 'spawned': S.session.loading = false; S.status.incap = false; break;
        case 'loading': S.session.loading = !!ev.on; break;
        case 'location':
          if (!isMe(ev.player)) break;
          if (!S.session.handle) S.session.handle = ev.player;
          if (setPlace(N.place(ev.code), ev.ts)) push(ev, 'nav', 'info', 'Location', S.loc.name, live);
          break;
        case 'qt_target':
        case 'qt_fuel':
        case 'qt_route':
          if (ev.ship) setShip(N.ship(ev.ship), ev.ts);
          if (ev.dest) {
            p = N.place(ev.dest);
            if (p.name !== S.qt.destName || S.qt.state !== 'plotted') {
              S.qt.dest = ev.dest; S.qt.destName = p.name; S.qt.destSub = p.sub; S.qt.since = ev.ts; S.qt.state = 'plotted';
              S.qt.from = S.loc.name;
              push(ev, 'nav', 'info', 'Route plotted', p.name, live);
            }
          }
          if (ev.type === 'qt_route' && ev.from) {
            S.qt.from = ev.from;
            if (!S.loc.name) setPlace({ code: '', name: ev.from, sub: '', kind: 'place', system: '' }, ev.ts);
          }
          break;
        case 'qt_arrived':
          if (ev.ship) setShip(N.ship(ev.ship), ev.ts);
          S.qt.jumps++;
          S.qt.arrivedAt = ev.ts;
          S.qt.state = 'arrived';
          if (S.qt.destName) {
            p = N.place(S.qt.dest);
            if (p.kind !== 'marker') setPlace(p, ev.ts);
            push(ev, 'nav', 'good', 'Quantum arrival', S.qt.destName, live);
          } else push(ev, 'nav', 'good', 'Quantum arrival', '', live);
          break;
        case 'seat_enter':
          setShip(N.ship(ev.ship), ev.ts);
          if (!S.ship.inSeat) { S.ship.inSeat = true; push(ev, 'ship', 'info', 'Took the controls', S.ship.name, live); }
          break;
        case 'seat_leave':
          if (S.ship.inSeat) { S.ship.inSeat = false; push(ev, 'ship', 'info', 'Left the seat', S.ship.name || N.ship(ev.ship).name, live); }
          break;
        case 'trade':
          S.ledger.trades++;
          if (ev.side === 'buy') S.ledger.spent += ev.auec; else S.ledger.earned += ev.auec;
          lastTrade = ev;
          S.ledger.last = { side: ev.side, auec: ev.auec, scu: ev.scu, ts: ev.ts };
          push(ev, 'trade', ev.side === 'buy' ? 'info' : 'good', (ev.side === 'buy' ? 'Bought ' : 'Sold ') + Math.round(ev.scu) + ' SCU',
            (ev.side === 'buy' ? '-' : '+') + money(ev.auec) + ' aUEC', live);
          break;
        case 'trade_fail':
          if (lastTrade && ev.ts - lastTrade.ts < 20000) {
            if (lastTrade.side === 'buy') S.ledger.spent -= lastTrade.auec; else S.ledger.earned -= lastTrade.auec;
            S.ledger.trades = Math.max(0, S.ledger.trades - 1);
            lastTrade = null;
          }
          push(ev, 'trade', 'bad', 'Trade rejected', N.titleize(ev.result), live);
          break;
        case 'shop_buy':
          S.ledger.shop += ev.price;
          lastShopBuy = ev;
          push(ev, 'shop', 'info', (ev.qty > 1 ? ev.qty + 'x ' : '') + N.item(ev.item), '-' + money(ev.price) + ' aUEC', live);
          break;
        case 'shop_result':
          if (ev.result && ev.result !== 'Success' && lastShopBuy && ev.ts - lastShopBuy.ts < 20000) {
            S.ledger.shop -= lastShopBuy.price; lastShopBuy = null;
            push(ev, 'shop', 'bad', 'Purchase failed', N.titleize(ev.result), live);
          }
          break;
        case 'mission_end':
          if (/complete/i.test(ev.completion)) finishContract(ev, ev.missionId, '', 'complete', live);
          else if (/fail/i.test(ev.completion)) finishContract(ev, ev.missionId, '', 'failed', live);
          else finishContract(ev, ev.missionId, '', (ev.completion || 'ended').toLowerCase(), live);
          break;
        case 'mission_shared': push(ev, 'contract', 'info', 'Contract shared with you', '', live); break;
        case 'objective_marker':
          if (ev.missionId && !S.contract.known[ev.missionId] && !S.contract.done[ev.missionId]) {
            S.contract.known[ev.missionId] = { name: N.titleize(ev.contract), ts: ev.ts };
          }
          break;
        case 'death': if (isMe(ev.actor)) died(ev, ev.wreck ? 'Ship destroyed' : 'Signal flatlined', live); break;
        case 'corpse': if (ev.local && isMe(ev.player)) died(ev, 'Signal flatlined', live); break;
        case 'collision': if (ev.mine) push(ev, 'ship', 'bad', 'Fatal collision', N.ship(ev.vehicle).name, live); break;
        case 'incap': if (isMe(ev.player)) { S.status.incap = true; push(ev, 'medical', 'bad', 'Incapacitated', '', live); } break;
        case 'medbed': S.status.injuries = []; S.status.incap = false; push(ev, 'medical', 'good', 'Treated in med bed', '', live); break;
        case 'system_jump':
          S.loc.system = N.titleize(ev.to);
          push(ev, 'nav', 'good', 'Jump complete', N.titleize(ev.from) + ' to ' + N.titleize(ev.to), live);
          break;
        case 'disconnect':
          if (S.session.inPU) { S.session.inPU = false; S.ship.inSeat = false; push(ev, 'system', 'warn', 'Left the verse', ev.reason.slice(0, 60), live); }
          break;
        case 'crash': S.session.crashed = true; S.session.ended = true; push(ev, 'system', 'bad', 'Client crashed', '', live); break;
        case 'quit':
          S.session.ended = true; S.session.endReason = ev.reason; S.session.inPU = false; S.ship.inSeat = false;
          push(ev, 'system', 'info', 'Session ended', ev.reason, live);
          break;
      }
    }

    return {
      get data() { return S; },
      apply: apply,
      reset: function () { S = fresh(); lastShopBuy = null; lastTrade = null; },
      takeFx: function () { var f = S.fx; S.fx = null; return f; }
    };
  }

  VD.state = { create: create, money: money };
})(globalThis.VD = globalThis.VD || {});

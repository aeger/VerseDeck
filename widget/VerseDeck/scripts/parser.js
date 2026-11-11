/* Verse Deck - Star Citizen Game.log line parser (formats verified against 4.10 builds).
 * Pure functions, no DOM: parse(line) returns an event object or null. */
(function (VD) {
  'use strict';

  var TS = /^<(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z)>\s?/;
  var NOTIF_START = 'Added notification "';
  var NOTIF_DONE = /" \[\d+\] to queue/;
  var ZERO_ID = '00000000-0000-0000-0000-000000000000';
  // A body that begins like this is a fresh log record, never the tail of a wrapped notification.
  var NEW_RECORD = /^\[(?:Notice|Error|Warning|Trace|Info|C[A-Za-z]+::)/;

  // Substrings that mark a line worth sending to the parser. The companion uses the same list
  // to filter the log before it sends lines to the widget.
  var MARKERS = [
    'SHUDEvent_OnNotification', '<RequestLocationInventory>', 'Quantum Target', 'Projected Start Location',
    '<Quantum Drive Arrived', "control token for '", 'CommodityBuyRequest', 'CommoditySellRequest',
    'CommodityTransactionResponse', 'BuyRequest>', 'RmShopFlowResponse', '<EndMission>', '<MissionShared>',
    'CreateMarker>', 'ActorState] Dead', 'ActorState] Corpse', 'Fatal Collision', '<MED BED HEAL>',
    'Logged an incap', '<Join PU>', 'User Login Success', 'nickname="', 'AccountLoginCharacterStatus_Character',
    'FileVersion:', 'ProductVersion:', 'Branch: sc-alpha-', 'Executable:', 'gamerules="', 'OnClientSpawned',
    'CSystem::Quit invoked', '<Channel Disconnected>', 'Log started on', '<Changing Solar System>',
    'OpenLoadingScreen', 'Loading screen for', 'crash handler taking over'
  ];

  function pick(re, s, i) { var m = re.exec(s); return m ? m[i || 1] : ''; }
  function num(s) { var n = parseFloat(s); return isFinite(n) ? n : 0; }

  function cleanNotice(raw) {
    return String(raw).replace(/<[^>]{1,24}>/g, '').replace(/\s+/g, ' ').replace(/\s*:\s*$/, '').trim();
  }

  function shipOf(line) {
    return pick(/\| (?:NOT )?AUTH \| ([A-Za-z][A-Za-z0-9_]+?)_\d{6,}\[/, line);
  }

  /** Parses one logical line. Returns { type, ts, ... } or null when the line is not interesting. */
  function parse(line) {
    if (!line || line.charCodeAt(0) !== 60) return null; // must start with "<"
    var tm = TS.exec(line);
    if (!tm) return null;
    var ts = Date.parse(tm[1]);
    var s = line.slice(tm[0].length);
    var m;

    if (s.indexOf('SHUDEvent_OnNotification') !== -1) {
      m = /Added notification "([\s\S]*?)" \[(\d+)\] to queue/.exec(s);
      if (!m) m = /Added notification "([\s\S]*)$/.exec(s);
      if (!m) return null;
      var text = cleanNotice(m[1]);
      if (!text) return null;
      var mid = pick(/MissionId: \[([0-9a-fA-F-]{36})\]/, s);
      return { type: 'notice', ts: ts, text: text, missionId: mid && mid !== ZERO_ID ? mid : null };
    }
    if (s.indexOf('<RequestLocationInventory>') !== -1) {
      m = /Player\[([^\]]+)\] requested inventory for Location\[([^\]]+)\]/.exec(s);
      return m ? { type: 'location', ts: ts, player: m[1], code: m[2] } : null;
    }
    if (s.indexOf('Player Selected Quantum Target') !== -1) {
      return { type: 'qt_target', ts: ts, ship: shipOf(s), dest: pick(/selected point (\S+) as their destination/, s) };
    }
    if (s.indexOf('Projected Start Location is') !== -1) {
      m = /Projected Start Location is (.+?) for route to destination (\S+)/.exec(s);
      return m ? { type: 'qt_route', ts: ts, ship: shipOf(s), from: m[1], dest: m[2] } : null;
    }
    if (s.indexOf('Player Requested Fuel to Quantum Target') !== -1) {
      return { type: 'qt_fuel', ts: ts, ship: shipOf(s), dest: pick(/destination (\S+)/, s) };
    }
    if (s.indexOf('<Quantum Drive Arrived') !== -1) {
      return { type: 'qt_arrived', ts: ts, ship: shipOf(s) };
    }
    if (s.indexOf("control token for '") !== -1) {
      var cls = pick(/control token for '([A-Za-z][A-Za-z0-9_]+?)_\d{6,}'/, s);
      if (!cls) return null;
      return { type: s.indexOf('releasing') !== -1 ? 'seat_leave' : 'seat_enter', ts: ts, ship: cls };
    }
    if (s.indexOf('SendCommodityBuyRequest') !== -1) {
      return { type: 'trade', ts: ts, side: 'buy', auec: Math.round(num(pick(/\bprice\[([\d.]+)\]/, s))),
        scu: num(pick(/quantity\[([\d.]+)/, s)) / 100, shop: pick(/shopName\[([^\]]+)\]/, s) };
    }
    if (s.indexOf('SendCommoditySellRequest') !== -1) {
      return { type: 'trade', ts: ts, side: 'sell', auec: Math.round(num(pick(/\bamount\[([\d.]+)\]/, s))),
        scu: num(pick(/quantity\[([\d.]+)/, s)), shop: pick(/shopName\[([^\]]+)\]/, s) };
    }
    if (s.indexOf('CommodityTransactionResponse') !== -1 && s.indexOf('Error') !== -1) {
      return { type: 'trade_fail', ts: ts, result: pick(/result\[(\w+)\]/, s), flow: pick(/type\[(\w+)\]/, s) };
    }
    if (s.indexOf('BuyRequest>') !== -1 && s.indexOf('itemName[') !== -1) {
      return { type: 'shop_buy', ts: ts, item: pick(/itemName\[([^\]]+)\]/, s), qty: Math.max(1, num(pick(/quantity\[(\d+)\]/, s))),
        price: Math.round(num(pick(/client_price\[([\d.]+)\]/, s))), shop: pick(/shopName\[([^\]]+)\]/, s) };
    }
    if (s.indexOf('RmShopFlowResponse') !== -1) {
      return { type: 'shop_result', ts: ts, result: pick(/result\[(\w+)\]/, s), flow: pick(/type\[(\w+)\]/, s) };
    }
    if (s.indexOf('<EndMission>') !== -1) {
      return { type: 'mission_end', ts: ts, missionId: pick(/MissionId\[([0-9a-fA-F-]{36})\]/, s),
        completion: pick(/CompletionType\[([^\]]+)\]/, s), reason: pick(/Reason\[([^\]]+)\]/, s) };
    }
    if (s.indexOf('<MissionShared>') !== -1) {
      return { type: 'mission_shared', ts: ts, missionId: pick(/missionId\[([0-9a-fA-F-]{36})\]/, s) };
    }
    if (s.indexOf('CreateMarker>') !== -1) {
      return { type: 'objective_marker', ts: ts, missionId: pick(/missionId \[([0-9a-fA-F-]{36})\]/, s),
        contract: pick(/contract \[([^\]]+)\]/, s) };
    }
    if (s.indexOf('ActorState] Dead') !== -1) {
      return { type: 'death', ts: ts, actor: pick(/Actor '([^']+)'/, s), from: pick(/ejected from zone '([^']+)'/, s),
        to: pick(/to zone '([^']+)'/, s), wreck: s.indexOf('destroyed vehicle') !== -1 };
    }
    if (s.indexOf('ActorState] Corpse') !== -1) {
      m = /Player '([^']+)' <(remote|local) client>/.exec(s);
      return m ? { type: 'corpse', ts: ts, player: m[1], local: m[2] === 'local' } : null;
    }
    if (s.indexOf('Fatal Collision') !== -1) {
      return { type: 'collision', ts: ts, vehicle: pick(/Fatal Collision occured for vehicle (\S+)/, s),
        mine: s.indexOf('PlayerPilot: 1') !== -1 };
    }
    if (s.indexOf('<MED BED HEAL>') !== -1) {
      return { type: 'medbed', ts: ts, vehicle: pick(/vehicle name: ([^,]+)/, s) };
    }
    if (s.indexOf('Logged an incap') !== -1) {
      m = /nickname: ([\w-]+), causes: \[(.+?)\]/.exec(s);
      return m ? { type: 'incap', ts: ts, player: m[1], causes: m[2] } : null;
    }
    if (s.indexOf('<Join PU>') !== -1) {
      return { type: 'shard', ts: ts, id: pick(/shard\[([^\]]+)\]/, s) };
    }
    if (s.indexOf('User Login Success') !== -1) {
      m = /Handle\[([^\]]+)\]/.exec(s);
      return m ? { type: 'handle', ts: ts, name: m[1] } : null;
    }
    if (s.indexOf('nickname="') !== -1 && s.indexOf('playerGEID=') !== -1) {
      return { type: 'handle', ts: ts, name: pick(/nickname="([^"]+)"/, s) };
    }
    if (s.indexOf('AccountLoginCharacterStatus_Character') !== -1) {
      m = / - name ([\w-]+) - state STATE_CURRENT/.exec(s);
      return m ? { type: 'handle', ts: ts, name: m[1] } : null;
    }
    if (s.indexOf('FileVersion:') === 0 || s.indexOf('ProductVersion:') === 0) {
      return { type: 'build', ts: ts, version: pick(/Version:\s*([\d.]+)/, s) };
    }
    if (s.indexOf('Branch: sc-alpha-') !== -1) {
      return { type: 'branch', ts: ts, version: pick(/Branch:\s*sc-alpha-(\d+\.\d+(?:\.\d+)?)/, s) };
    }
    if (s.indexOf('Executable:') === 0) {
      m = /[\\/](LIVE|PTU|EPTU|TECH-PREVIEW|HOTFIX)[\\/]Bin64/i.exec(s);
      return m ? { type: 'channel', ts: ts, channel: m[1].toUpperCase() } : null;
    }
    if (s.indexOf('gamerules="') !== -1) {
      if (s.indexOf('<Channel Disconnected>') !== -1) {
        return { type: 'disconnect', ts: ts, cause: pick(/cause=(\d+)/, s), reason: pick(/reason="([^"]*)"/, s) };
      }
      if (s.indexOf('Context Establisher Done') !== -1 || s.indexOf('CET completed') !== -1) {
        return { type: 'mode', ts: ts, rules: pick(/gamerules="([^"]*)"/, s), map: pick(/map="([^"]*)"/, s) };
      }
      return null;
    }
    if (s.indexOf('OnClientSpawned') !== -1) return { type: 'spawned', ts: ts };
    if (s.indexOf('CSystem::Quit invoked') !== -1) {
      return { type: 'quit', ts: ts, reason: pick(/reason=([^,]+)/, s).trim() };
    }
    if (s.indexOf('Log started on') === 0) return { type: 'log_start', ts: ts };
    if (s.indexOf('<Changing Solar System>') !== -1) {
      m = /changing system from (\w+) to (\w+)/.exec(s);
      return m ? { type: 'system_jump', ts: ts, from: m[1], to: m[2] } : null;
    }
    if (s.indexOf('OpenLoadingScreen') !== -1) return { type: 'loading', ts: ts, on: true };
    if (s.indexOf('Loading screen for') !== -1 && s.indexOf('closed after') !== -1) {
      return { type: 'loading', ts: ts, on: false };
    }
    if (s.indexOf('crash handler taking over') !== -1) return { type: 'crash', ts: ts };
    return null;
  }

  /**
   * HUD notifications can span several physical lines. The assembler joins them back together.
   * feed(line) returns an array of zero, one or two complete logical lines.
   */
  function createAssembler() {
    var buf = null;
    var count = 0;
    return function feed(line) {
      if (buf !== null) {
        var body = line.replace(TS, '');
        if (NEW_RECORD.test(body) && !NOTIF_DONE.test(body)) {
          // A new record started before the notification closed: flush what we have.
          var partial = buf;
          buf = null;
          return [partial].concat(feed(line));
        }
        buf += ' ' + body;
        count++;
        if (NOTIF_DONE.test(body) || count >= 8) {
          var done = buf;
          buf = null;
          return [done];
        }
        return [];
      }
      if (line.indexOf(NOTIF_START) !== -1 && !NOTIF_DONE.test(line)) {
        buf = line;
        count = 0;
        return [];
      }
      return [line];
    };
  }

  /** Cheap pre-filter: true when a physical line could matter (or could continue a notification). */
  function isRelevant(line) {
    for (var i = 0; i < MARKERS.length; i++) {
      if (line.indexOf(MARKERS[i]) !== -1) return true;
    }
    return false;
  }

  VD.parser = { parse: parse, createAssembler: createAssembler, isRelevant: isRelevant, MARKERS: MARKERS, TS: TS };
})(globalThis.VD = globalThis.VD || {});

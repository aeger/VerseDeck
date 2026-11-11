/* Verse Deck - turns internal Star Citizen identifiers into readable names. */
(function (VD) {
  'use strict';

  // code -> [short name, full name, accent colour]
  var MAKERS = {
    AEGS: ['Aegis', 'Aegis Dynamics', '#5aa9ff'],
    ANVL: ['Anvil', 'Anvil Aerospace', '#a8c93a'],
    ARGO: ['Argo', 'Argo Astronautics', '#ffd23f'],
    BANU: ['Banu', 'Banu Souli', '#b78bff'],
    CNOU: ['C.O.', 'Consolidated Outland', '#ff7a45'],
    CRUS: ['Crusader', 'Crusader Industries', '#7fd4ff'],
    DRAK: ['Drake', 'Drake Interplanetary', '#ffb000'],
    ESPR: ['Esperia', 'Esperia Inc.', '#d59a5b'],
    GAMA: ['Gatac', 'Gatac Manufacture', '#6fdc8c'],
    GRIN: ['Greycat', 'Greycat Industrial', '#f2a900'],
    KRIG: ['Kruger', 'Kruger Intergalactic', '#c4e538'],
    MISC: ['MISC', 'Musashi Industrial', '#2fd1c5'],
    MRAI: ['Mirai', 'Mirai', '#ff5fa2'],
    ORIG: ['Origin', 'Origin Jumpworks', '#e9eef7'],
    RSI: ['RSI', 'Roberts Space Industries', '#3f9bff'],
    TMBL: ['Tumbril', 'Tumbril Land Systems', '#d9b37a'],
    VNCL: ['Vanduul', 'Vanduul', '#ff4141'],
    XIAN: ['Aopoa', 'Aopoa', '#5ef2b0'],
    XNAA: ['Aopoa', 'Aopoa', '#5ef2b0'],
    AOPOA: ['Aopoa', 'Aopoa', '#5ef2b0']
  };

  var BODIES = {
    stanton1: 'Hurston', stanton1a: 'Arial', stanton1b: 'Aberdeen', stanton1c: 'Magda', stanton1d: 'Ita',
    stanton2: 'Crusader', stanton2a: 'Cellin', stanton2b: 'Daymar', stanton2c: 'Yela',
    stanton3: 'ArcCorp', stanton3a: 'Lyria', stanton3b: 'Wala',
    stanton4: 'microTech', stanton4a: 'Calliope', stanton4b: 'Clio', stanton4c: 'Euterpe',
    pyro1: 'Pyro I', pyro2: 'Monox', pyro3: 'Bloom', pyro4: 'Pyro IV', pyro5: 'Pyro V',
    pyro5a: 'Ignis', pyro5b: 'Vatra', pyro5c: 'Adir', pyro5d: 'Fairo', pyro5e: 'Fuego', pyro5f: 'Vuur',
    pyro6: 'Terminus'
  };

  var PLANET = { hur: 'Hurston', cru: 'Crusader', arc: 'ArcCorp', mic: 'microTech' };

  // Stations with proper names, keyed by "<planet>_<point>".
  var STATIONS = {
    hur_leo: 'Everus Harbor', cru_leo: 'Seraphim Station', arc_leo: 'Baijini Point', mic_leo: 'Port Tressler',
    hur_l1: 'Green Glade Station', hur_l2: 'Faithful Dream Station', hur_l3: 'Thundering Express Station',
    hur_l4: 'Melodic Fields Station', hur_l5: 'High Course Station',
    cru_l1: 'Ambitious Dream Station', cru_l4: 'Shallow Fields Station', cru_l5: 'Beautiful Glen Station',
    arc_l1: 'Wide Forest Station', arc_l2: 'Lively Pathway Station', arc_l3: 'Modern Express Station',
    arc_l4: 'Faint Glen Station', arc_l5: 'Yellow Core Station',
    mic_l1: 'Shallow Frontier Station', mic_l2: 'Long Forest Station', mic_l3: 'Endless Odyssey Station',
    mic_l4: 'Red Crossroads Station', mic_l5: 'Modern Icarus Station',
    p2_l4: 'Checkmate', p3_leo: 'Orbituary', p3_l1: 'Starlight Service Station', p6_leo: 'Ruin Station'
  };

  var CITIES = {
    lorville: ['Lorville', 'Hurston'], area18: ['Area18', 'ArcCorp'], orison: ['Orison', 'Crusader'],
    newbabbage: ['New Babbage', 'microTech'], grimhex: ['Grim HEX', 'Yela'], levski: ['Levski', 'Delamar'],
    kaboos: ['Kaboos', 'Nyx']
  };

  var KEEP = { microtech: 'microTech', arccorp: 'ArcCorp', grimhex: 'Grim HEX', hex: 'HEX', uee: 'UEE',
    rsi: 'RSI', misc: 'MISC', leo: 'LEO', atc: 'ATC', mk2: 'Mk II', mk1: 'Mk I', scu: 'SCU', qt: 'QT' };

  // Ships whose internal name differs from what players call them.
  var SHIP_ALIAS = {
    CRUS_Star_Runner: 'Mercury Star Runner', CRUS_Starlifter_C2: 'C2 Hercules', CRUS_Starlifter_M2: 'M2 Hercules',
    CRUS_Starlifter_A2: 'A2 Hercules', CRUS_Spirit_C1: 'C1 Spirit', CRUS_Spirit_A1: 'A1 Spirit',
    CRUS_Spirit_E1: 'E1 Spirit', CRUS_Intrepid: 'Intrepid', ANVL_Hornet_F7C: 'F7C Hornet',
    ANVL_Hornet_F7C_Mk2: 'F7C Hornet Mk II', ANVL_Hornet_F7A_Mk2: 'F7A Hornet Mk II',
    ANVL_Hornet_F7CM: 'F7C-M Super Hornet', ANVL_Hornet_F7CM_Mk2: 'F7C-M Super Hornet Mk II',
    ANVL_Lightning_F8C: 'F8C Lightning', ANVL_C8X_Pisces_Expedition: 'C8X Pisces', ANVL_C8_Pisces: 'C8 Pisces',
    ANVL_C8R_Pisces: 'C8R Pisces', ORIG_m50: 'M50', MISC_Freelancer_MAX: 'Freelancer MAX',
    MISC_Freelancer_MIS: 'Freelancer MIS', MISC_Freelancer_DUR: 'Freelancer DUR', MISC_Hull_C: 'Hull C',
    MISC_Hull_A: 'Hull A', ARGO_MOLE: 'MOLE', ARGO_RAFT: 'RAFT', ARGO_SRV: 'SRV', ARGO_MPUV: 'MPUV',
    ARGO_MPUV_Transport: 'MPUV Personnel', RSI_Zeus_CL: 'Zeus Mk II CL', RSI_Zeus_ES: 'Zeus Mk II ES',
    RSI_Zeus_MR: 'Zeus Mk II MR', DRAK_Cutter: 'Cutter', GAMA_Syulen: 'Syulen', GAMA_Railen: 'Railen',
    XIAN_Scout: "Khartu-al", XNAA_SanTokYai: "San'tok.yai", BANU_Defender: 'Defender',
    ESPR_Prowler: 'Prowler', ESPR_Talon: 'Talon', VNCL_Scythe: 'Scythe', VNCL_Glaive: 'Glaive',
    VNCL_Blade: 'Blade', ORIG_890Jump: '890 Jump', ORIG_600i: '600i', AEGS_Idris_M: 'Idris-M',
    AEGS_Idris_P: 'Idris-P'
  };

  function titleWord(w) {
    var low = w.toLowerCase();
    if (KEEP[low]) return KEEP[low];
    if (/^[a-z]?\d+[a-z]*$/i.test(w) || /^[A-Z0-9]{2,4}$/.test(w)) return w.toUpperCase();
    return w.charAt(0).toUpperCase() + w.slice(1);
  }

  function titleize(s) {
    return String(s || '').replace(/_+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim()
      .split(/\s+/).map(titleWord).join(' ');
  }

  function stripEntityId(s) { return String(s || '').replace(/_\d{6,}$/, ''); }

  /** "DRAK_Cutlass_Black_850000000001" -> { cls, mfr, maker, makerFull, color, name } */
  function ship(raw) {
    var cls = stripEntityId(raw);
    if (!cls) return null;
    var m = /^([A-Z]{3,5})_(.+)$/.exec(cls);
    var code = m && MAKERS[m[1]] ? m[1] : '';
    var rest = code ? m[2] : cls;
    var mk = MAKERS[code];
    var name = SHIP_ALIAS[cls] || titleize(rest);
    return {
      cls: cls, mfr: code, maker: mk ? mk[0] : '', makerFull: mk ? mk[1] : '',
      color: mk ? mk[2] : '', name: name
    };
  }

  /** "Drake Cutlass Black" (from a ship channel name) -> best effort ship record. */
  function shipFromDisplay(text) {
    var t = String(text || '').trim();
    if (!t) return null;
    var first = t.split(' ')[0].toLowerCase();
    for (var code in MAKERS) {
      var mk = MAKERS[code];
      if (mk[0].toLowerCase() === first || mk[1].toLowerCase().split(' ')[0] === first) {
        return { cls: '', mfr: code, maker: mk[0], makerFull: mk[1], color: mk[2],
          name: t.slice(first.length).trim() || t };
      }
    }
    return { cls: '', mfr: '', maker: '', makerFull: '', color: '', name: t };
  }

  function systemOf(code) {
    var low = String(code || '').toLowerCase();
    if (/nyx|levski|kaboos|delamar/.test(low)) return 'Nyx';
    if (/pyro|^rr_p\d|_p\d_|checkmate|orbituary|ruin/.test(low)) return 'Pyro';
    if (/stanton|^stan|_(hur|cru|arc|mic)(_|$|-)|hurston|crusader|arccorp|microtech|lorville|area18|orison|babbage|grimhex/.test(low)) return 'Stanton';
    if (/castra/.test(low)) return 'Castra';
    if (/terra/.test(low)) return 'Terra';
    return '';
  }

  /**
   * Inventory or quantum location code -> { name, sub, system, kind }.
   * Examples: RR_CRU_L1, Stanton1_Lorville, Outpost_OLP_Pyro2_Ashgrove, rs_ext_pyro2_l4.
   */
  function place(raw) {
    var code = String(raw || '').trim();
    var low = code.toLowerCase();
    var sys = systemOf(code);
    var out = { code: code, name: '', sub: '', system: sys, kind: 'place' };
    var m;
    if (!code) { out.name = 'Unknown'; out.kind = 'unknown'; return out; }

    if (/^navpoint_dynamic/.test(low)) { out.name = 'Nav Marker'; out.sub = 'Dynamic waypoint'; out.kind = 'marker'; return out; }
    if (/^partymembermarker/.test(low)) { out.name = 'Party Member'; out.sub = 'Party marker'; out.kind = 'marker'; return out; }
    if (/mission_qt|quantum_beacon/.test(low)) { out.name = 'Mission Beacon'; out.sub = 'Contract waypoint'; out.kind = 'marker'; return out; }

    // Rest stops and orbital stations: RR_HUR_L1, RR_P3_LEO, rs_ext_pyro2_l4, rs_ext_hur-l1
    m = /^(?:rr|rs_ext)_(?:(hur|cru|arc|mic)|p(?:yro)?(\d))[-_]?(leo|l\d)/.exec(low);
    if (m) {
      var pk = m[1] ? m[1] : 'p' + m[2];
      var key = pk + '_' + m[3];
      var tag = (m[1] ? m[1].toUpperCase() : 'PYR' + m[2]) + '-' + m[3].toUpperCase();
      var body = m[1] ? PLANET[m[1]] : BODIES['pyro' + m[2]];
      out.kind = 'station';
      out.system = m[1] ? 'Stanton' : 'Pyro';
      out.name = STATIONS[key] || (tag + ' Station');
      out.sub = tag + (body ? ' / ' + body : '');
      return out;
    }
    // Jump points: rs_ext_stan-pyro_jp
    m = /^(?:rr|rs_ext)_?(\w+?)[-_](\w+?)_jp/.exec(low);
    if (m) {
      out.kind = 'gateway';
      out.name = titleize(m[2]) + ' Gateway';
      out.sub = 'Jump point';
      return out;
    }
    // Landing zones: Stanton1_Lorville, Stanton4_NewBabbage
    for (var c in CITIES) {
      if (low.indexOf(c) !== -1) {
        out.kind = 'city'; out.name = CITIES[c][0]; out.sub = CITIES[c][1];
        if (!out.system) out.system = c === 'levski' || c === 'kaboos' ? 'Nyx' : 'Stanton';
        return out;
      }
    }
    // Outposts and surface sites: Outpost_OLP_Pyro2_Ashgrove, Stanton2b_Outpost_...
    m = /(stanton\d[a-z]?|pyro\d[a-z]?)/.exec(low);
    var bodyName = m ? BODIES[m[1]] || '' : '';
    var rest = code.replace(/^(OOC|ObjectContainer|Outpost|OLP|RS|RR|LOC)_+/gi, '')
      .replace(/^(OOC|ObjectContainer|Outpost|OLP)_+/gi, '')
      .replace(/(stanton|pyro)\d[a-z]?_?/gi, '').replace(/_\d{4,}$/, '');
    rest = rest.replace(/^(OLP|Outpost)_+/i, '');
    out.name = titleize(rest) || bodyName || titleize(code);
    if (/outpost|olp/.test(low)) { out.kind = 'outpost'; out.sub = bodyName ? 'Outpost / ' + bodyName : 'Outpost'; }
    else out.sub = bodyName;
    if (out.name === bodyName) out.sub = out.system;
    return out;
  }

  /** Shard id "pub_euw1b_12660092_100" -> { region:"EU", label:"EUW1B-100" } */
  function shard(id) {
    var m = /^([a-z]+)_([a-z]+?)(\d+)([a-z]?)_(\d+)_(\d+)$/.exec(String(id || ''));
    if (!m) return { region: '', label: String(id || '') };
    var r = m[2];
    var region = /^eu/.test(r) ? 'EU' : /^us/.test(r) ? 'US' : /^ap|^as/.test(r) ? 'ASIA' : /^au/.test(r) ? 'AUS' : r.toUpperCase();
    return { region: region, label: (r + m[3] + m[4]).toUpperCase() + '-' + m[6] };
  }

  /** "klwe_rifle_energy_01_mag" -> "Rifle Energy Mag" style shop item name. */
  function item(raw) {
    var s = String(raw || '').replace(/_\d{6,}$/, '');
    s = s.replace(/^[a-z]{3,4}_/, '').replace(/_\d{2}(?=_|$)/g, '');
    return titleize(s) || String(raw || '');
  }

  function shop(raw) {
    var s = String(raw || '').replace(/^SCShop_/i, '').replace(/[-_]\d+$/, '');
    return titleize(s);
  }

  VD.names = {
    MAKERS: MAKERS, ship: ship, shipFromDisplay: shipFromDisplay, place: place, systemOf: systemOf,
    shard: shard, item: item, shop: shop, titleize: titleize
  };
})(globalThis.VD = globalThis.VD || {});

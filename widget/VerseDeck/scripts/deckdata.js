/* Verse Deck - icon set and the default control deck layout.
 * Default keys are the Star Citizen 4.10 keyboard defaults. The companion replaces them with
 * your own rebinds when it finds them in actionmaps.xml. */
(function (VD) {
  'use strict';

  // 24x24 line icons, drawn with stroke only.
  var ICONS = {
    power: '<path d="M12 3v8"/><path d="M6.3 6.3a8 8 0 1 0 11.4 0"/>',
    gear: '<path d="M12 3v9"/><path d="M7 12h10"/><circle cx="7" cy="17" r="3"/><circle cx="17" cy="17" r="3"/>',
    swap: '<path d="M4 8h13l-3-3"/><path d="M20 16H7l3 3"/>',
    quantum: '<circle cx="12" cy="12" r="2.5"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3"/>',
    decouple: '<path d="M9 7H6a5 5 0 0 0 0 10h3"/><path d="M15 7h3a5 5 0 0 1 0 10h-3"/>',
    vtol: '<path d="M12 4v10"/><path d="M8 10l4 4 4-4"/><path d="M5 19h14"/>',
    cruise: '<path d="M4 17a8 8 0 0 1 16 0"/><path d="M12 17l4-6"/>',
    brake: '<circle cx="12" cy="12" r="8"/><path d="M9 9l6 6M15 9l-6 6"/>',
    tower: '<path d="M12 21V11"/><path d="M8 11h8l-1-5H9z"/><path d="M5 21h14"/><path d="M12 6V3"/>',
    autoland: '<path d="M12 3v10"/><path d="M8 9l4 4 4-4"/><path d="M7 17h10"/><path d="M4 21h16"/>',
    light: '<path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>',
    scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M4 12h16"/>',
    thruster: '<path d="M8 4h8l2 8H6z"/><path d="M9 15l-1 5M12 15v6M15 15l1 5"/>',
    shield: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>',
    weapon: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
    reset: '<path d="M4 12a8 8 0 1 0 3-6.2"/><path d="M4 4v5h5"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
    hostile: '<path d="M12 4l8 15H4z"/><path d="M12 10v4"/>',
    friendly: '<circle cx="12" cy="12" r="8"/><path d="M8 12l3 3 5-6"/>',
    unlock: '<circle cx="12" cy="12" r="8"/><path d="M6.5 6.5l11 11"/>',
    decoy: '<circle cx="7" cy="8" r="1.5"/><circle cx="16" cy="6" r="1.5"/><circle cx="12" cy="13" r="1.5"/><circle cx="18" cy="15" r="1.5"/><circle cx="7" cy="17" r="1.5"/>',
    noise: '<path d="M3 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0"/>',
    gimbal: '<path d="M5 19L19 5"/><path d="M13 5h6v6"/><circle cx="7" cy="17" r="2"/>',
    hail: '<path d="M4 5h16v11H9l-5 4z"/>',
    pin: '<path d="M12 21s6-6 6-11a6 6 0 0 0-12 0c0 5 6 11 6 11z"/><circle cx="12" cy="10" r="2"/>',
    mining: '<path d="M4 9c5-5 11-5 16 0"/><path d="M12 6v15"/>',
    ping: '<circle cx="12" cy="12" r="2"/><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9M4.5 4.5a10.6 10.6 0 0 0 0 15M19.5 4.5a10.6 10.6 0 0 1 0 15"/>',
    laser: '<path d="M3 21l9-9"/><path d="M12 12l3-8 1 5 5 1z"/>',
    module: '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 9h6v6H9z"/>',
    jettison: '<rect x="7" y="3" width="10" height="8" rx="1"/><path d="M12 13v8"/><path d="M8 17l4 4 4-4"/>',
    cut: '<path d="M5 19L19 5"/><path d="M5 5l5 5M14 14l5 5"/>',
    cargo: '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
    mobi: '<rect x="4" y="6" width="16" height="12" rx="2"/><path d="M8 10h8M8 14h5"/>',
    map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
    bag: '<path d="M6 8h12l1 12H5z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    torch: '<path d="M8 3h8l-2 6h-4z"/><path d="M10 9v11h4V9"/>',
    helmet: '<path d="M5 14a7 7 0 0 1 14 0v4H5z"/><path d="M9 14h6v4"/>',
    wipe: '<path d="M3 17c3-8 15-8 18 0"/><path d="M12 17l5-7"/>',
    pistol: '<path d="M5 6h13v4h-6l-1 3H8l-1 6H5z"/>',
    rifle: '<path d="M3 10h14l4 2-4 2H9l-2 4H5l1-4H3z"/>',
    med: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>',
    wings: '<path d="M12 4v16"/><path d="M12 9L3 14v2.5l9-3"/><path d="M12 9l9 5v2.5l-9-3"/><path d="M9.5 20h5"/>',
    camera: '<rect x="3" y="7" width="14" height="10" rx="2"/><path d="M17 10l4-2v8l-4-2"/>',
    comm: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1z"/>',
    emote: '<circle cx="12" cy="6" r="2.5"/><path d="M12 9v7M12 16l-3 5M12 16l3 5M6 10l6 2 6-4"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    cross: '<path d="M6 6l12 12M18 6L6 18"/>',
    exit: '<path d="M14 4h5v16h-5"/><path d="M4 12h10"/><path d="M10 8l4 4-4 4"/>',
    eject: '<path d="M12 4l7 9H5z"/><path d="M5 18h14"/>',
    danger: '<path d="M12 3l9 16H3z"/><path d="M12 9v5"/><path d="M12 16.4v.4"/>',
    rescue: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M6.3 6.3l3.6 3.6M14.1 14.1l3.6 3.6M17.7 6.3l-3.6 3.6M9.9 14.1l-3.6 3.6"/>',
    // feed categories
    contract: '<rect x="6" y="4" width="12" height="17" rx="1.5"/><path d="M9 4V3h6v1M9 10h6M9 14h6"/>',
    objective: '<path d="M6 21V4"/><path d="M6 5h11l-2.5 3.5L17 12H6"/>',
    nav: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    zone: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
    party: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.3"/><path d="M3 20a6 6 0 0 1 12 0M15 14.5a5 5 0 0 1 6 4.5"/>',
    crime: '<path d="M12 3l9 16H3z"/><path d="M12 9v5"/><path d="M12 16.4v.4"/>',
    medical: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
    trade: '<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>',
    shop: '<path d="M6 8h12l1 12H5z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    ship: '<path d="M12 3l3 7 6 4v2l-6-1-1 4 2 2H8l2-2-1-4-6 1v-2l6-4z"/>',
    system: '<path d="M4 18v-2M9 18v-6M14 18V8M19 18V4"/>',
    hud: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4"/><path d="M12 15.6v.4"/>',
    reward: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.4l6.1-.8z"/>',
    // on foot
    knife: '<path d="M4 20l4-4"/><path d="M8 16l-1.5-1.5L17 4l3 0 0 3L9.5 17.5z"/>',
    fist: '<path d="M7 11V7a1.5 1.5 0 0 1 3 0v3M10 10V6a1.5 1.5 0 0 1 3 0v4M13 10V7a1.5 1.5 0 0 1 3 0v4M16 11V9a1.5 1.5 0 0 1 3 0v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-3l-2-4a1.5 1.5 0 0 1 2.5-1.5L7 13"/>',
    gadget: '<rect x="6" y="3" width="12" height="18" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M10 17h4"/>',
    reload: '<path d="M20 12a8 8 0 1 1-3-6.2"/><path d="M20 4v5h-5"/><path d="M12 9v6"/>',
    firemode: '<path d="M5 6v12M10 6v12M15 6v12"/><path d="M19 9v6"/>',
    loot: '<path d="M4 10h16v9H4z"/><path d="M4 10l2-5h12l2 5"/><path d="M10 14h4"/>',
    thought: '<path d="M12 4a7 6 0 0 1 0 12H9l-4 3 1-4a6 6 0 0 1 6-11z"/>',
    beam: '<path d="M4 12h10"/><path d="M14 7l6 5-6 5z"/>',
    up: '<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/>',
    down: '<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>',
    left: '<path d="M19 12H5"/><path d="M11 6l-6 6 6 6"/>',
    right: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>',
    screen: '<rect x="3" y="5" width="18" height="12" rx="1.5"/><path d="M9 21h6M12 17v4"/>',
    wrench: '<path d="M14 6a4 4 0 0 0 5 5l-9 9-3-3 9-9"/><path d="M14 6l3-3"/>',
    missile: '<path d="M4 20l5-5"/><path d="M9 15l-1-4 9-8h4v4l-8 9z"/>',
    rover: '<path d="M3 15V9h9l4 3h5v3"/><circle cx="7" cy="16.5" r="2.5"/><circle cx="17" cy="16.5" r="2.5"/><path d="M9.5 16.5h5"/>',
    door: '<path d="M6 21V4h12v17"/><path d="M4 21h16"/><path d="M14.5 12v1.5"/>',
    boost: '<path d="M5 17l5-5-5-5"/><path d="M12 17l5-5-5-5"/>',
    gsafe: '<path d="M17 7.5A6.5 6.5 0 1 0 18.5 13H12"/><path d="M12 3v2M12 19v2"/>',
    esp: '<circle cx="12" cy="12" r="3"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/><path d="M6 6l2 2M16 16l2 2"/>',
    dooropen: '<path d="M6 21V4h12v17"/><path d="M4 21h16"/><path d="M6 4l7 3v14"/>',
    doorclose: '<path d="M6 21V4h12v17"/><path d="M4 21h16"/><path d="M12 4v17"/>',
    unlocked: '<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>',
    nudge: '<circle cx="12" cy="12" r="2"/><path d="M12 3l-2 3h4zM12 21l-2-3h4zM3 12l3-2v4zM21 12l-3-2v4z"/>',
    head: '<path d="M12 3a6 6 0 0 0-6 6v2a6 6 0 0 0 12 0V9a6 6 0 0 0-6-6z"/><path d="M9 10h.01M15 10h.01M10 14h4"/><path d="M7 18l-2 3M17 18l2 3"/>',
    webcam: '<circle cx="12" cy="10" r="6"/><circle cx="12" cy="10" r="2"/><path d="M8 20h8M12 16v4"/>',
    recenter: '<circle cx="12" cy="12" r="3"/><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    lookahead: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><path d="M12 9l3 3-3 3"/>',
    channel: '<path d="M4 9h16M4 15h16"/><path d="M8 5l-2 14M16 5l2 14"/>',
    cooler: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/><path d="M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5"/>',
    life: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/><path d="M5 12h4l1.5-3 2 6 1.5-3H19"/>',
    gravity: '<path d="M12 4v11"/><path d="M8 11l4 4 4-4"/><path d="M4 20h16"/><path d="M6 17.5h12"/>',
    jump: '<ellipse cx="15" cy="12" rx="5" ry="8"/><ellipse cx="15" cy="12" rx="2" ry="4"/><path d="M2 12h9"/><path d="M8 9l3 3-3 3"/>'
  };

  function k(id, label, icon, sc, keys, o) {
    var key = { id: id, label: label, icon: icon, sc: sc || '', keys: keys || '', mode: 'tap' };
    if (o) for (var p in o) key[p] = o[p];
    return key;
  }
  // Emotes have no key in the game's defaults. They use the game's own emote actions, and the
  // companion can add the suggested keys to your keybinds (tray menu: Set up missing keys).
  function emote(name, label, suggest) {
    return need('emo.' + name, label, 'emote', 'emote_' + name, 'player_emotes', suggest);
  }
  // An action the game ships without a key: `map` is its action map and `suggest` the combo the
  // companion's key setup gives it.
  function need(id, label, icon, sc, map, suggest, o) {
    var key = k(id, label, icon, sc, '', o);
    key.map = map;
    key.suggest = suggest;
    return key;
  }

  var DECK = {
    version: 11,
    // A view is one tab. `groups` are its slots: the block each one starts with (a slot can be
    // changed from the widget). `pinned` blocks are always shown and cannot be swapped out.
    views: [
      { id: 'flight', label: 'Flight', short: 'FLT', context: 'ship', groups: ['flt', 'pwr', 'tgt', 'sys'], pinned: ['emr'] },
      { id: 'work', label: 'Industry', short: 'IND', context: 'ship', groups: ['mine', 'salv', 'pwr', 'sys'], pinned: ['emr'] },
      // Two big blocks a page, like Flight: driving and cabin first, guns and comms next. Targeting is in the block list.
      { id: 'ground', label: 'Ground', short: 'GND', context: 'ground', groups: ['gnd', 'sys', 'gun', 'com'], pinned: ['emr'] },
      { id: 'foot', label: 'On Foot', short: 'FOOT', context: 'foot', groups: ['suit', 'wpn', 'emo', 'com', 'feed'] }
    ],
    groups: [
      { id: 'flt', icon: 'ship', kind: 'ship', label: 'Flight', note: 'Cockpit', keys: [
        k('flt.ready', 'Flight Ready', 'power', 'v_flightready', 'ralt+r', { tone: 'go' }),
        k('flt.gear', 'Landing Gear', 'gear', 'v_toggle_landing_system', 'n'),
        k('flt.mode', 'SCM / NAV', 'swap', 'v_master_mode_cycle_long', 'b', { mode: 'long', holdMs: 450 }),
        k('flt.qt', 'Engage Quantum', 'quantum', 'v_toggle_qdrive_engagement', 'mouse1', { mode: 'long', holdMs: 900, tone: 'go' }),
        // The jump drive's jump request at a jump point (Pyro). Same left click as quantum, but a tap.
        k('flt.jump', 'Jump', 'jump', 'v_toggle_jump_request', 'mouse1', { tone: 'go' }),
        k('flt.decouple', 'Decoupled', 'decouple', 'v_ifcs_vector_decoupling_toggle', 'c'),
        k('flt.cruise', 'Cruise', 'cruise', 'v_ifcs_throttle_swap_mode', 'lalt+c'),
        k('flt.vtol', 'VTOL', 'vtol', 'v_vtol_toggle', 'k'),
        need('flt.gsafe', 'G-Safe', 'gsafe', 'v_ifcs_toggle_gforce_safety', 'spaceship_movement', 'lalt+insert'),
        k('flt.atc', 'Request Landing', 'tower', 'v_atc_request', 'lalt+n'),
        need('flt.esp', 'ESP', 'esp', 'v_ifcs_toggle_esp', 'spaceship_movement', 'lalt+home'),
        k('flt.dock', 'Dock / Cargo', 'cargo', 'v_toggle_docking_request', 'ralt+n'),
        k('flt.exit', 'Exit Seat', 'exit', 'pl_exit', 'y', { mode: 'long', holdMs: 700, tone: 'warn' })
      ] },
      { id: 'pwr', icon: 'power', kind: 'ship', label: 'Power', note: 'Engineering', keys: [
        k('pwr.all', 'Power All', 'power', 'v_power_toggle', 'u', { tone: 'go' }),
        k('pwr.ready', 'Flight Ready', 'power', 'v_flightready', 'ralt+r', { tone: 'go' }),
        k('pwr.thr', 'Thrusters', 'thruster', 'v_power_toggle_thrusters', 'i'),
        k('pwr.shd', 'Shields', 'shield', 'v_power_toggle_shields', 'o'),
        k('pwr.wpn', 'Weapons', 'weapon', 'v_power_toggle_weapons', 'p'),
        k('pwr.wpnup', 'Weapons +', 'weapon', 'v_engineering_assignment_weapons_increase', 'f5'),
        k('pwr.engup', 'Engines +', 'thruster', 'v_engineering_assignment_engine_increase', 'f6'),
        k('pwr.shdup', 'Shields +', 'shield', 'v_engineering_assignment_shields_increase', 'f7'),
        k('pwr.reset', 'Reset Power', 'reset', 'v_engineering_assignment_reset', 'f8'),
        k('pwr.wpndn', 'Weapons -', 'weapon', 'v_engineering_assignment_weapons_decrease', 'lalt+f5'),
        k('pwr.engdn', 'Engines -', 'thruster', 'v_engineering_assignment_engine_decrease', 'lalt+f6'),
        k('pwr.shddn', 'Shields -', 'shield', 'v_engineering_assignment_shields_decrease', 'lalt+f7'),
        // The ship's power routing screen (the MFD Resource Network view), next to the power controls.
        need('pwr.screen', 'Power Screen', 'system', 'v_mfd_select_view_resource_network_short', 'vehicle_mfd', 'rctrl+home')
      ] },
      { id: 'tgt', icon: 'target', kind: 'ship', label: 'Targeting', note: 'Combat', keys: [
        k('tgt.hostile', 'Next Hostile', 'hostile', 'v_target_cycle_hostile_fwd', '5', { tone: 'warn' }),
        k('tgt.attacker', 'Attacker', 'target', 'v_target_cycle_attacker_fwd', '4', { tone: 'warn' }),
        k('tgt.reticle', 'Lock Reticle', 'weapon', 'v_target_cycle_in_view_fwd', 't'),
        k('tgt.unlock', 'Unlock', 'unlock', 'v_target_unlock', 'lalt+t'),
        k('tgt.friendly', 'Friendly', 'friendly', 'v_target_cycle_friendly_fwd', '6'),
        k('tgt.all', 'All Targets', 'target', 'v_target_cycle_all_fwd', '7'),
        k('tgt.sub', 'Sub-Target', 'module', 'v_target_cycle_subitem_fwd', 'r'),
        k('tgt.pin', 'Pin Target', 'pin', 'v_target_toggle_pin_index_1', 'lalt+1'),
        k('tgt.decoy', 'Decoy', 'decoy', 'v_weapon_countermeasure_decoy_launch', 'h', { tone: 'go' }),
        k('tgt.noise', 'Noise', 'noise', 'v_weapon_countermeasure_noise_launch', 'j', { tone: 'go' }),
        k('tgt.gimbal', 'Gimbals', 'gimbal', 'v_weapon_gimbals_state_toggle', 'g'),
        k('tgt.hail', 'Hail Target', 'hail', 'v_target_hail', '9')
      ] },
      { id: 'mine', icon: 'mining', kind: 'ship', label: 'Mining', note: 'Laser and modules', keys: [
        need('mine.mode', 'Mining Mode', 'mining', 'v_set_mining_mode', 'seat_general', 'lalt+pgup', { tone: 'go' }),
        k('mine.laser', 'Fire Laser', 'laser', 'v_toggle_mining_laser_fire', 'mouse1'),
        k('mine.lasertype', 'Switch Laser', 'swap', 'v_toggle_mining_laser_type', 'lalt+mouse1'),
        k('mine.jettison', 'Jettison Cargo', 'jettison', 'v_jettison_volatile_cargo', 'lalt+j', { confirm: true, tone: 'bad' }),
        k('mine.mod1', 'Module 1', 'module', 'v_mining_use_consumable1', 'lalt+1'),
        k('mine.mod2', 'Module 2', 'module', 'v_mining_use_consumable2', 'lalt+2'),
        k('mine.mod3', 'Module 3', 'module', 'v_mining_use_consumable3', 'lalt+3')
      ] },
      // Keys marked `drawn` only appear on the drawn Salvage panel (the nudge pads); the plain grid leaves them out.
      { id: 'salv', icon: 'cut', kind: 'ship', label: 'Salvage', note: 'Beams and heads', keys: [
        need('salv.mode', 'Salvage Mode', 'cut', 'v_set_salvage_mode', 'seat_general', 'lalt+pgdn', { tone: 'go' }),
        k('salv.gimbal', 'Gimbal', 'gimbal', 'v_salvage_toggle_gimbal_mode', 'g'),
        k('salv.reset', 'Reset Gimbal', 'reset', 'v_salvage_reset_gimbal', 'lalt+g'),
        k('salv.focus', 'Focus All', 'target', 'v_salvage_focus_all_heads', 'lalt+s'),
        k('salv.beaml', 'Left Beam', 'beam', 'v_salvage_toggle_fire_left', 'ralt+a'),
        k('salv.beamr', 'Right Beam', 'beam', 'v_salvage_toggle_fire_right', 'ralt+d'),
        k('salv.fracture', 'Fracture', 'cut', 'v_salvage_toggle_fire_fracture', 'ralt+w'),
        k('salv.disint', 'Disintegrate', 'cut', 'v_salvage_toggle_fire_disintegrate', 'ralt+s'),
        need('salv.wider', 'Spacing +', 'right', 'v_salvage_increase_beam_spacing', 'spaceship_salvage', 'ralt+end'),
        need('salv.narrow', 'Spacing -', 'left', 'v_salvage_decrease_beam_spacing', 'spaceship_salvage', 'rctrl+delete'),
        k('salv.axis', 'Spacing Axis', 'swap', 'v_salvage_toggle_beam_spacing_axis', 'lalt+mouse2'),
        need('salv.lup', 'Left Up', 'up', 'v_salvage_nudge_up__left', 'spaceship_salvage', 'rctrl+np_divide', { mode: 'hold', drawn: true }),
        need('salv.ldown', 'Left Down', 'down', 'v_salvage_nudge_down__left', 'spaceship_salvage', 'rctrl+np_multiply', { mode: 'hold', drawn: true }),
        need('salv.lleft', 'Left Left', 'left', 'v_salvage_nudge_left__left', 'spaceship_salvage', 'rctrl+np_subtract', { mode: 'hold', drawn: true }),
        need('salv.lright', 'Left Right', 'right', 'v_salvage_nudge_right__left', 'spaceship_salvage', 'rctrl+np_period', { mode: 'hold', drawn: true }),
        need('salv.rup', 'Right Up', 'up', 'v_salvage_nudge_up__right', 'spaceship_salvage', 'ralt+np_divide', { mode: 'hold', drawn: true }),
        need('salv.rdown', 'Right Down', 'down', 'v_salvage_nudge_down__right', 'spaceship_salvage', 'ralt+np_multiply', { mode: 'hold', drawn: true }),
        need('salv.rleft', 'Right Left', 'left', 'v_salvage_nudge_left__right', 'spaceship_salvage', 'ralt+np_subtract', { mode: 'hold', drawn: true }),
        need('salv.rright', 'Right Right', 'right', 'v_salvage_nudge_right__right', 'spaceship_salvage', 'ralt+np_period', { mode: 'hold', drawn: true })
      ] },
      { id: 'sys', icon: 'eye', kind: 'ship', label: 'Systems', note: 'Displays, wings and doors', keys: [
        k('sys.mobi', 'mobiGlas', 'mobi', 'mobiglas', 'f1', { tone: 'go' }),
        k('sys.map', 'Star Map', 'map', 'v_starmap', 'f2'),
        k('sys.lights', 'Headlights', 'light', 'v_lights', 'l'),
        k('sys.scan', 'Scan Mode', 'scan', 'v_toggle_scan_mode', 'v'),
        k('sys.ping', 'Ping', 'ping', 'v_invoke_ping', 'tab', { mode: 'long', holdMs: 500 }),
        k('sys.lightamp', 'Light Amp', 'eye', 'v_light_amplification_toggle', 'ralt+l'),
        // Cycle Configuration: folds or swings the wings on ships that have more than one configuration.
        k('sys.wings', 'Wings', 'wings', 'v_transform_cycle', 'lalt+k'),
        need('sys.dopen', 'Open Doors', 'dooropen', 'v_open_all_doors', 'spaceship_general', 'lalt+np_5'),
        need('sys.dclose', 'Close Doors', 'doorclose', 'v_close_all_doors', 'spaceship_general', 'lalt+end'),
        need('sys.dlock', 'Lock Doors', 'lock', 'v_lock_all_doors', 'spaceship_general', 'ralt+delete', { tone: 'warn' }),
        need('sys.dunlock', 'Unlock Doors', 'unlocked', 'v_unlock_all_doors', 'spaceship_general', 'rctrl+pgup')
      ] },
      { id: 'gun', icon: 'weapon', kind: 'ship', label: 'Weapons', note: 'Ship guns and missiles', keys: [
        need('gun.guns', 'Guns Mode', 'weapon', 'v_set_guns_mode', 'seat_general', 'rctrl+end', { tone: 'warn' }),
        need('gun.missiles', 'Missile Mode', 'missile', 'v_set_missile_mode', 'seat_general', 'rctrl+pgdn', { tone: 'warn' }),
        k('gun.gimbal', 'Gimbals', 'gimbal', 'v_weapon_gimbals_state_toggle', 'g'),
        k('gun.aim', 'Aim Mode', 'target', 'v_weapon_aim_type_cycle', 'ralt+g'),
        need('gun.stagger', 'Staggered Fire', 'firemode', 'v_weapon_staggered_fire_toggle', 'spaceship_weapons', 'ralt+insert'),
        k('gun.more', 'Arm More', 'missile', 'v_weapon_increase_max_missiles', 'g'),
        need('gun.fewer', 'Arm Fewer', 'missile', 'v_weapon_decrease_max_missiles', 'spaceship_missiles', 'ralt+home'),
        k('gun.mreset', 'Reset Missiles', 'reset', 'v_weapon_reset_max_missiles', 'lalt+g'),
        k('gun.decoy', 'Decoy', 'decoy', 'v_weapon_countermeasure_decoy_launch', 'h', { tone: 'go' }),
        k('gun.noise', 'Noise', 'noise', 'v_weapon_countermeasure_noise_launch', 'j', { tone: 'go' }),
        k('gun.burst', 'Decoy Burst +', 'decoy', 'v_weapon_countermeasure_decoy_burst_increase', 'ralt+h'),
        k('gun.pwr', 'Weapons Power', 'power', 'v_power_toggle_weapons', 'p')
      ] },
      // Laid out like the ship: top / front / bottom on the first row, left / reset / right below.
      { id: 'shd', icon: 'shield', kind: 'ship', label: 'Shields', note: 'Faces and power', keys: [
        need('shd.up', 'Top', 'up', 'v_shield_raise_level_up', 'spaceship_defensive', 'ralt+np_9'),
        need('shd.fwd', 'Front', 'shield', 'v_shield_raise_level_forward', 'spaceship_defensive', 'ralt+np_8', { tone: 'go' }),
        need('shd.down', 'Bottom', 'down', 'v_shield_raise_level_down', 'spaceship_defensive', 'ralt+np_3'),
        k('shd.pwr', 'Shields Power', 'power', 'v_power_toggle_shields', 'o', { tone: 'warn' }),
        need('shd.left', 'Left', 'left', 'v_shield_raise_level_left', 'spaceship_defensive', 'ralt+np_4'),
        need('shd.reset', 'Reset Faces', 'reset', 'v_shield_reset_level', 'spaceship_defensive', 'ralt+np_0'),
        need('shd.right', 'Right', 'right', 'v_shield_raise_level_right', 'spaceship_defensive', 'ralt+np_6'),
        k('shd.more', 'Shields +', 'shield', 'v_engineering_assignment_shields_increase', 'f7'),
        k('shd.max', 'Shields Max', 'shield', 'v_engineering_assignment_shields_max', 'f7', { mode: 'long', holdMs: 600 }),
        need('shd.back', 'Back', 'shield', 'v_shield_raise_level_back', 'spaceship_defensive', 'ralt+np_5', { tone: 'go' }),
        k('shd.min', 'Shields Min', 'shield', 'v_engineering_assignment_shields_min', 'lalt+f7', { mode: 'long', holdMs: 600 }),
        k('shd.less', 'Shields -', 'shield', 'v_engineering_assignment_shields_decrease', 'lalt+f7')
      ] },
      // The cockpit screens. The MFD arrows move the highlight from screen to screen, Prev / Next
      // View cycles what the highlighted screen shows, and the rest jump straight to one view.
      { id: 'mfd', icon: 'screen', kind: 'ship', label: 'MFD', note: 'Cockpit screens', keys: [
        k('mfd.prev', 'Prev View', 'swap', 'v_mfd_interact_cycle_backwards_short', 'lalt+q'),
        need('mfd.up', 'MFD Up', 'up', 'v_mfd_movement_up_short', 'vehicle_mfd', 'lalt+np_8', { tone: 'go' }),
        k('mfd.next', 'Next View', 'swap', 'v_mfd_interact_cycle_forwards_short', 'lalt+e'),
        need('mfd.self', 'Self Status', 'ship', 'v_mfd_select_view_self_status_short', 'vehicle_mfd', 'lalt+np_1'),
        need('mfd.target', 'Target Status', 'target', 'v_mfd_select_view_target_status_short', 'vehicle_mfd', 'lalt+np_3'),
        need('mfd.left', 'MFD Left', 'left', 'v_mfd_movement_left_short', 'vehicle_mfd', 'lalt+np_4', { tone: 'go' }),
        need('mfd.down', 'MFD Down', 'down', 'v_mfd_movement_down_short', 'vehicle_mfd', 'lalt+np_2', { tone: 'go' }),
        need('mfd.right', 'MFD Right', 'right', 'v_mfd_movement_right_short', 'vehicle_mfd', 'lalt+np_6', { tone: 'go' }),
        need('mfd.scan', 'Scanning', 'scan', 'v_mfd_select_view_scanning_short', 'vehicle_mfd', 'lalt+np_7'),
        need('mfd.comms', 'Comms', 'comm', 'v_mfd_select_view_comms_short', 'vehicle_mfd', 'lalt+np_9'),
        need('mfd.ifcs', 'IFCS', 'cruise', 'v_mfd_select_view_ifcs_short', 'vehicle_mfd', 'lalt+np_0'),
        need('mfd.config', 'Config', 'module', 'v_mfd_select_view_configuration_short', 'vehicle_mfd', 'ralt+np_7'),
        need('mfd.diag', 'Diagnostics', 'medical', 'v_mfd_select_view_diagnostics_short', 'vehicle_mfd', 'rctrl+insert'),
        need('mfd.power', 'Resource Net', 'system', 'v_mfd_select_view_resource_network_short', 'vehicle_mfd', 'rctrl+home'),
        // Star Citizen does not allow a keyboard bind for Repair All (its keyboard slot is empty in the
        // game's defaults and the game drops any kb1_ rebind). It does take a joystick button, so key setup
        // binds it to a vJoy button and the tray app presses that.
        k('mfd.repair', 'Repair All', 'wrench', 'v_mfd_quick_action_repair_all', '', { tone: 'warn', nokb: true, map: 'vehicle_mfd' })
      ] },
      { id: 'gnd', icon: 'rover', kind: 'ship', label: 'Ground', note: 'Wheels and tracks', keys: [
        k('gnd.ready', 'Engine On', 'power', 'v_flightready', 'ralt+r', { tone: 'go' }),
        k('gnd.power', 'Power', 'power', 'v_power_toggle', 'u'),
        k('gnd.lights', 'Headlights', 'light', 'v_lights', 'l'),
        k('gnd.brake', 'Brake', 'brake', 'v_brake', 'x', { mode: 'hold' }),
        k('gnd.boost', 'Boost', 'boost', 'v_boost', 'lshift', { mode: 'hold' }),
        k('gnd.idle', 'Brake On Idle', 'brake', 'v_mgv_switch_brake_on_idle', 'c'),
        need('gnd.doors', 'Doors', 'door', 'v_toggle_all_doors', 'vehicle_general', 'ralt+pgup'),
        need('gnd.locks', 'Door Locks', 'lock', 'v_toggle_all_doorlocks', 'vehicle_general', 'ralt+pgdn'),
        k('gnd.ports', 'Port Locks', 'lock', 'v_toggle_all_portlocks', 'ralt+k'),
        // Look Behind stays on until tapped again (a latch), like Free Camera on foot.
        k('gnd.lookback', 'Look Behind', 'eye', 'v_view_look_behind', 'comma', { mode: 'latch' }),
        k('gnd.exit', 'Exit Seat', 'exit', 'pl_exit', 'y', { mode: 'long', holdMs: 700, tone: 'warn' })
      ] },
      { id: 'emr', icon: 'danger', kind: 'ship', label: 'Danger', note: '', keys: [
        // How the game reads these (defaultProfile.xml, 4.10): Eject fires on press, Self Destruct after 0.5 s held,
        // Emergency Exit on a release within 0.25 s. So only Self Destruct is held; the others are a plain tap after the confirm.
        k('emr.eject', 'Eject', 'eject', 'v_eject', 'ralt+y', { confirm: true, tone: 'bad' }),
        k('emr.destruct', 'Self Destruct', 'danger', 'v_self_destruct', 'backspace', { confirm: true, mode: 'long', holdMs: 1500, tone: 'bad' }),
        k('emr.exit', 'Emergency Exit', 'exit', 'v_emergency_exit', 'lshift+u', { confirm: true, tone: 'warn' })
      ] },
      { id: 'suit', icon: 'helmet', kind: 'foot', label: 'Suit', note: 'Personal', keys: [
        k('suit.mobi', 'mobiGlas', 'mobi', 'mobiglas', 'f1', { tone: 'go' }),
        k('suit.map', 'Star Map', 'map', 'v_starmap', 'f2'),
        k('suit.inv', 'Inventory', 'bag', 'pc_pit_inventory', 'i'),
        k('suit.torch', 'Flashlight', 'torch', 'toggle_flashlight', 't'),
        k('suit.helmet', 'Helmet On / Off', 'helmet', 'toggleEquipHelmet', 'ralt+h'),
        k('suit.stow', 'Helmet Stow', 'helmet', 'toggleAttachHelmet', 'lalt+h'),
        k('suit.wipe', 'Wipe Visor', 'wipe', 'visor_wipe', 'lalt+x'),
        k('suit.cam', 'Third Person', 'camera', 'thirdperson', 'f4'),
        k('suit.med', 'Consumables', 'med', 'pc_qs_consumables', '4'),
        k('suit.loot', 'Loot', 'loot', 'pc_pit_looting', 'i', { mode: 'long', holdMs: 500 }),
        k('suit.thought', 'Inner Thought', 'thought', 'pc_personal_thought', 'lalt+f'),
        k('suit.freecam', 'Free Camera', 'eye', 'free_thirdperson_camera', 'z', { mode: 'latch' })
      ] },
      { id: 'wpn', icon: 'rifle', kind: 'foot', label: 'Loadout', note: 'Hand weapons', keys: [
        k('wpn.primary', 'Primary', 'rifle', 'select_primary_pit', '1'),
        k('wpn.secondary', 'Secondary', 'rifle', 'select_secondary_pit', '2'),
        k('wpn.sidearm', 'Sidearm', 'pistol', 'select_sidearm_pit', '3'),
        k('wpn.melee', 'Melee', 'knife', 'select_meleeweapon_pit', 'v'),
        k('wpn.gadget', 'Gadget', 'gadget', 'select_gadget_pit', '5'),
        k('wpn.unarmed', 'Unarmed', 'fist', 'selectUnarmedCombat', '6'),
        k('wpn.reload', 'Reload', 'reload', 'reload', 'r'),
        k('wpn.holster', 'Holster', 'pistol', 'holster', 'r', { mode: 'long', holdMs: 800 }),
        k('wpn.firemode', 'Fire Mode', 'firemode', 'weapon_change_firemode', 'b')
      ] },
      { id: 'emo', icon: 'emote', kind: 'foot', label: 'Emotes', note: 'Social', keys: [
        emote('wave', 'Wave', 'rctrl+np_1'), emote('salute', 'Salute', 'rctrl+np_2'),
        emote('cheer', 'Cheer', 'rctrl+np_3'), emote('clap', 'Clap', 'rctrl+np_4'),
        emote('agree', 'Agree', 'rctrl+np_5'), emote('disagree', 'Disagree', 'rctrl+np_6'),
        emote('point', 'Point', 'rctrl+np_7'), emote('come', 'Come', 'rctrl+np_8'),
        emote('wait', 'Wait', 'rctrl+np_9'), emote('laugh', 'Laugh', 'rctrl+np_0'),
        emote('dance', 'Dance', 'ralt+np_1'), emote('sit', 'Sit', 'ralt+np_2')
      ] },
      // Head tracking (Tobii or webcam) and FOIP voice. Pick it into any slot from the block list.
      { id: 'foip', icon: 'head', kind: 'foot', label: 'FOIP / Tobii', note: 'Head tracking and voice', keys: [
        k('foip.track', 'Head Tracking', 'head', 'headtrack_enabled', 'np_divide', { tone: 'go' }),
        k('foip.recenter', 'Recenter', 'recenter', 'headtrack_recenter_device', 'np_5'),
        k('foip.ptt', 'Push To Talk', 'comm', 'foip_pushtotalk', 'np_add', { mode: 'hold' }),
        k('foip.recal', 'Recalibrate Face', 'webcam', 'foip_recalibrate', 'np_multiply'),
        need('foip.camera', 'Webcam On / Off', 'webcam', 'headtrack_camera_enabled', 'player_input_optical_tracking', 'rshift+insert'),
        need('foip.hold', 'Pause Tracking', 'head', 'headtrack_hold', 'player_input_optical_tracking', 'rshift+home', { mode: 'hold' }),
        k('foip.self', 'View Self', 'eye', 'foip_viewownplayer', 'np_subtract', { mode: 'hold' }),
        k('foip.lookahead', 'Look Ahead', 'lookahead', 'v_look_ahead_enable', 'lalt+l'),
        k('foip.prox', 'Proximity Talk', 'comm', 'foip_pushtotalk_proximity', 'lalt+np_add', { mode: 'hold' }),
        k('foip.channel', 'Cycle Channel', 'channel', 'foip_cyclechannel', 'np_period'),
        k('foip.chat', 'Chat Window', 'hail', 'toggle_chat', 'f12'),
        k('foip.link', 'CommLink', 'comm', 'toggle_contact', 'f11')
      ] },
      { id: 'com', icon: 'comm', kind: 'foot', label: 'Comms', note: '', keys: [
        k('com.accept', 'Accept', 'check', 'notification_accept', 'lbracket', { tone: 'go' }),
        k('com.decline', 'Decline', 'cross', 'notification_decline', 'rbracket', { tone: 'warn' }),
        k('com.chat', 'Chat Window', 'hail', 'toggle_chat', 'f12'),
        k('com.link', 'CommLink', 'comm', 'toggle_contact', 'f11'),
        k('com.ptt', 'Push To Talk', 'comm', 'foip_pushtotalk', 'np_add', { mode: 'hold' }),
        k('com.rescue', 'Request Rescue', 'rescue', 'downedRevivalRequest', 'm', { mode: 'long', holdMs: 2200, tone: 'warn' })
      ] }
    ]
  };

  VD.icons = ICONS;
  VD.defaultDeck = DECK;
})(globalThis.VD = globalThis.VD || {});

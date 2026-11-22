/* Verse Deck - line art for the styled blocks: the ship (an Aegis Avenger Stalker seen from above),
 * the player in armour seen from the front, the Industry scenes and the MFD pages. Each comes as a solid version for a
 * block's big card and a wireframe for the shield ring and the loadout figure. The shapes were traced
 * from in-game screenshots. They draw in currentColor, so they follow the theme. */
(function (VD) {
  'use strict';

  var DEFS =
    // ship: Avenger Stalker, nose up
    '<path id="vd-av-hull" d="M300 38 L322 48 L345 92 L372 140 L420 220 L465 300 L505 380 L535 440 L552 490 L552 590 L538 612 L470 606 L420 618 L398 640 L392 690 L370 702 L340 700 L330 718 L300 722 L270 718 L260 700 L230 702 L208 690 L202 640 L180 618 L130 606 L62 612 L48 590 L48 490 L65 440 L95 380 L135 300 L180 220 L228 140 L255 92 L278 48 Z"/>' +
    '<path id="vd-av-canopy" d="M300 50 L318 62 L330 110 L314 148 H286 L270 110 L282 62 Z"/>' +
    '<path id="vd-av-spine" d="M286 148 H314 L316 560 Q300 592 284 560 Z"/>' +
    '<path id="vd-av-vee" d="M286 238 L206 322 L200 392 L214 392 L222 334 L286 272 Z M314 238 L394 322 L400 392 L386 392 L378 334 L314 272 Z"/>' +
    '<symbol id="vd-ship-solid" viewBox="40 30 520 700">' +
      '<use href="#vd-av-hull" fill="currentColor" fill-opacity=".24" stroke="currentColor" stroke-width="7" stroke-linejoin="round"/>' +
      '<use href="#vd-av-vee" fill="currentColor" fill-opacity=".5"/>' +
      '<use href="#vd-av-spine" fill="currentColor" fill-opacity=".6"/>' +
      '<use href="#vd-av-canopy" fill="currentColor" fill-opacity=".75"/>' +
      '<path d="M104 582 L160 590 L160 612 L100 606 Z M496 582 L440 590 L440 612 L500 606 Z" fill="currentColor" fill-opacity=".6"/>' +
      '<path d="M272 612 H328 V706 H272 Z" fill="currentColor" fill-opacity=".45"/>' +
    '</symbol>' +
    '<symbol id="vd-ship-wire" viewBox="40 30 520 700">' +
      '<g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">' +
        '<use href="#vd-av-hull" fill="currentColor" fill-opacity=".06" stroke-width="6"/>' +
        '<g stroke-width="3" stroke-opacity=".75">' +
          '<use href="#vd-av-canopy"/><path d="M276 100 H324 M300 50 V148"/>' +
          '<use href="#vd-av-spine"/><path d="M300 160 V560"/>' +
          '<use href="#vd-av-vee"/>' +
          '<path d="M200 392 L184 520 L214 560 M400 392 L416 520 L386 560"/>' +
          '<path d="M240 546 L214 640 L228 690 L262 690 L262 562 Z M360 546 L386 640 L372 690 L338 690 L338 562 Z"/>' +
          '<path d="M104 582 L160 590 L160 612 L100 606 Z M496 582 L440 590 L440 612 L500 606 Z"/>' +
          '<path d="M272 612 H328 V706 H272 Z M286 626 V694 M300 626 V694 M314 626 V694"/>' +
          '<path d="M135 300 L200 392 M465 300 L400 392 M65 440 L184 520 M535 440 L416 520"/>' +
          '<circle cx="265" cy="160" r="7"/><circle cx="335" cy="160" r="7"/><circle cx="190" cy="595" r="7"/><circle cx="410" cy="595" r="7"/>' +
        '</g>' +
      '</g>' +
    '</symbol>' +
    // the player in armour, front view
    '<ellipse id="vd-suit-helm" cx="157" cy="72" rx="55" ry="62"/>' +
    '<ellipse id="vd-suit-visor" cx="157" cy="66" rx="38" ry="43"/>' +
    '<path id="vd-suit-pack" d="M80 76 H95 V140 H80 Z M230 62 H245 V132 H230 Z"/>' +
    '<path id="vd-suit-body" d="M120 125 L100 140 L60 160 L35 185 L25 230 L28 290 L25 330 L28 420 L40 470 L50 520 L75 515 L78 460 L70 420 L72 340 L80 300 L85 380 L65 450 L62 540 L85 575 L88 650 L95 740 L85 790 L160 795 L162 740 L165 640 L175 565 L205 565 L210 640 L225 740 L245 795 L325 790 L300 740 L300 650 L295 580 L298 500 L285 455 L250 380 L268 300 L282 340 L280 440 L290 485 L308 480 L318 430 L315 350 L305 300 L305 230 L290 185 L265 160 L215 140 L195 125 Z"/>' +
    '<symbol id="vd-suit-solid" viewBox="15 5 320 795">' +
      '<use href="#vd-suit-pack" fill="currentColor" fill-opacity=".5" stroke="currentColor" stroke-width="6"/>' +
      '<use href="#vd-suit-body" fill="currentColor" fill-opacity=".24" stroke="currentColor" stroke-width="7" stroke-linejoin="round"/>' +
      '<use href="#vd-suit-helm" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="7"/>' +
      '<use href="#vd-suit-visor" fill="currentColor" fill-opacity=".7"/>' +
      '<path d="M110 150 H215 L220 262 H105 Z" fill="currentColor" fill-opacity=".4"/>' +
      '<path d="M85 380 H250 V402 H85 Z" fill="currentColor" fill-opacity=".6"/>' +
      '<path d="M272 470 H296 V560 H272 Z" fill="currentColor" fill-opacity=".7"/>' +
    '</symbol>' +
    '<symbol id="vd-suit-wire" viewBox="15 5 320 795">' +
      '<g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">' +
        '<use href="#vd-suit-body" fill="currentColor" fill-opacity=".06" stroke-width="6"/>' +
        '<use href="#vd-suit-helm" stroke-width="6"/>' +
        '<g stroke-width="3" stroke-opacity=".75">' +
          '<use href="#vd-suit-pack"/><use href="#vd-suit-visor"/>' +
          '<path d="M110 150 H215 L220 262 H105 Z M157 150 V262 M120 205 H205"/>' +
          '<path d="M60 160 Q30 200 40 250 Q70 240 90 200 M265 160 Q300 200 292 250 Q262 240 240 200"/>' +
          '<path d="M28 330 H72 M282 340 H315"/>' +
          '<path d="M85 380 H250 V402 H85 Z M130 380 V402 M200 380 V402"/>' +
          '<path d="M65 450 Q110 470 150 455 M285 455 Q240 470 200 455"/>' +
          '<path d="M272 470 H296 V560 H272 Z"/>' +
          '<ellipse cx="125" cy="600" rx="22" ry="26"/><ellipse cx="258" cy="600" rx="22" ry="26"/>' +
          '<path d="M93 740 H162 M226 740 H300"/>' +
        '</g>' +
      '</g>' +
    '</symbol>' +
    // Industry: the laser head over a rock (the Fire Laser key) and a hull plate between two salvage beams
    '<symbol id="vd-mine-scene" viewBox="0 0 400 300">' +
      '<g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">' +
        '<path d="M178 0 H222 V30 L210 44 H190 L178 30 Z" fill="currentColor" fill-opacity=".35" stroke-width="3"/><path d="M184 12 H216" stroke-width="2" stroke-opacity=".7"/>' +
        '<path d="M200 44 L206 150" stroke-width="12" stroke-opacity=".18"/><path d="M200 44 L206 150" stroke-width="3"/>' +
        '<path d="M70 196 L110 128 L196 108 L280 124 L330 178 L312 246 L214 270 L120 260 L76 232 Z" fill="currentColor" fill-opacity=".16" stroke-width="4"/>' +
        '<path d="M110 128 L150 190 L76 232 M150 190 L262 200 L312 246 M262 200 L280 124 M150 190 L196 108 M214 270 L232 214 M196 108 L206 150 L262 200" stroke-width="1.8" stroke-opacity=".6"/>' +
        '<path d="M186 140 V132 H194 M218 132 H226 V140 M226 160 V168 H218 M194 168 H186 V160" stroke-width="2.4"/>' +
        '<circle cx="206" cy="150" r="7" fill="currentColor" stroke="none"/><path d="M206 128 V122 M224 138 L230 133 M188 138 L182 133" stroke-width="2.4"/>' +
        '<path d="M340 236 L352 228 L360 240 L348 248 Z M52 248 L62 240 L70 252 L58 258 Z M350 150 L358 146 L362 156 L354 158 Z" fill="currentColor" fill-opacity=".3" stroke-width="2"/>' +
      '</g>' +
    '</symbol>' +
    '<pattern id="vd-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0 V8" stroke="currentColor" stroke-width="1.4" stroke-opacity=".45"/></pattern>' +
    '<symbol id="vd-salvage-scene" viewBox="0 0 360 300">' +
      '<g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">' +
        '<path d="M118 46 H250 L262 60 V240 L250 254 H118 L106 240 V60 Z" fill="currentColor" fill-opacity=".12" stroke-width="4"/>' +
        '<path d="M106 112 H262 M106 188 H262 M184 46 V112 M150 112 V188 M218 188 V254" stroke-width="1.8" stroke-opacity=".6"/>' +
        '<g fill="currentColor" stroke="none" fill-opacity=".7"><circle cx="118" cy="58" r="3"/><circle cx="250" cy="58" r="3"/><circle cx="118" cy="242" r="3"/><circle cx="250" cy="242" r="3"/>' +
          '<circle cx="118" cy="124" r="3"/><circle cx="250" cy="124" r="3"/><circle cx="118" cy="176" r="3"/><circle cx="250" cy="176" r="3"/></g>' +
        '<rect x="140" y="132" width="88" height="36" fill="url(#vd-hatch)" stroke-width="1.6" stroke-dasharray="4 4"/>' +
        '<path d="M0 150 L142 150 M360 150 L226 150" stroke-width="10" stroke-opacity=".18"/><path d="M0 150 L142 150 M360 150 L226 150" stroke-width="2.6"/>' +
        '<circle cx="142" cy="150" r="5" fill="currentColor" stroke="none"/><circle cx="226" cy="150" r="5" fill="currentColor" stroke="none"/>' +
      '</g>' +
    '</symbol>' +
    // MFD: one small page per cockpit view, drawn on the block's glass (viewBox 0 0 330 200)
    '<symbol id="vd-pg-idle" viewBox="0 0 330 200"><g fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round">' +
      '<rect x="95" y="30" width="62" height="56" rx="6"/><rect x="173" y="30" width="62" height="56" rx="6"/><rect x="95" y="104" width="62" height="56" rx="6"/>' +
      '<rect x="173" y="104" width="62" height="56" rx="6" fill="currentColor" fill-opacity=".35"/></g></symbol>' +
    '<symbol id="vd-pg-self" viewBox="0 0 330 200"><g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">' +
      '<g transform="translate(95 10) scale(.25)"><use href="#vd-av-hull" fill="currentColor" fill-opacity=".08" stroke-width="10"/>' +
        '<use href="#vd-av-canopy" stroke-width="7"/><use href="#vd-av-spine" stroke-width="7"/><use href="#vd-av-vee" stroke-width="7"/></g>' +
      '<g stroke-width="1.6" stroke-opacity=".8"><circle cx="170" cy="40" r="5"/><path d="M175 40 H250"/><circle cx="140" cy="120" r="5"/><path d="M135 120 H84"/>' +
        '<circle cx="200" cy="120" r="5"/><path d="M205 120 H250"/><circle cx="170" cy="182" r="5"/><path d="M165 182 H84"/></g></g>' +
      '<g fill="currentColor" font-size="12" font-weight="700" letter-spacing="1.5"><text x="254" y="44">COOLERS</text><text x="80" y="124" text-anchor="end">SHIELDS</text>' +
        '<text x="254" y="124">POWER</text><text x="80" y="186" text-anchor="end">ENGINES</text></g></symbol>' +
    '<symbol id="vd-pg-target" viewBox="0 0 330 200"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M95 40 V18 H117 M213 18 H235 V40 M235 160 V182 H213 M117 182 H95 V160" stroke-width="4"/>' +
      '<path d="M165 60 L184 96 L214 112 L214 122 L184 120 L165 140 L146 120 L116 122 L116 112 L146 96 Z" fill="currentColor" fill-opacity=".14" stroke-width="3"/>' +
      '<circle cx="165" cy="100" r="54" stroke-width="1.4" stroke-dasharray="4 6"/><path d="M165 30 V44 M165 156 V170 M95 100 H109 M221 100 H235" stroke-width="2"/></g></symbol>' +
    '<symbol id="vd-pg-scan" viewBox="0 0 330 200"><defs><linearGradient id="vd-sweep" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="currentColor" stop-opacity="0"/><stop offset="1" stop-color="currentColor" stop-opacity=".45"/></linearGradient></defs>' +
      '<g fill="none" stroke="currentColor"><circle cx="165" cy="100" r="90" stroke-width="2"/><circle cx="165" cy="100" r="60" stroke-width="1.2" stroke-dasharray="3 5"/>' +
        '<circle cx="165" cy="100" r="30" stroke-width="1.2"/><path d="M165 10 V190 M75 100 H255" stroke-width="1" stroke-opacity=".45"/></g>' +
      '<path d="M165 100 L165 10 A90 90 0 0 1 243 55 Z" fill="url(#vd-sweep)"/><path d="M165 100 L243 55" stroke="currentColor" stroke-width="2.5"/><path d="M165 92 L171 104 H159 Z" fill="currentColor"/></symbol>' +
    '<symbol id="vd-pg-comms" viewBox="0 0 330 200"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M165 110 V180 M140 180 H190" stroke-width="4"/><circle cx="165" cy="96" r="12" fill="currentColor" fill-opacity=".4" stroke-width="3"/>' +
      '<path d="M135 66 A42 42 0 0 0 135 126 M195 66 A42 42 0 0 1 195 126" stroke-width="3"/><path d="M110 42 A76 76 0 0 0 110 150 M220 42 A76 76 0 0 1 220 150" stroke-width="2.2" stroke-opacity=".7"/>' +
      '<path d="M86 20 A108 108 0 0 0 86 172 M244 20 A108 108 0 0 1 244 172" stroke-width="1.5" stroke-opacity=".45"/></g></symbol>' +
    '<symbol id="vd-pg-ifcs" viewBox="0 0 330 200"><defs><clipPath id="vd-ah"><circle cx="165" cy="100" r="84"/></clipPath></defs><g fill="none" stroke="currentColor" stroke-linecap="round">' +
      '<path d="M60 116 L270 86 L270 200 L60 200 Z" fill="currentColor" fill-opacity=".18" stroke="none" clip-path="url(#vd-ah)"/><circle cx="165" cy="100" r="84" stroke-width="3"/>' +
      '<path d="M81 113 L249 89" stroke-width="2.4"/><path d="M130 72 H200 M140 56 H190 M130 132 H200" stroke-width="1.4" stroke-opacity=".6"/>' +
      '<path d="M120 100 H150 L158 110 L165 100 L172 110 L180 100 H210" stroke-width="3.5" stroke-linejoin="round"/></g></symbol>' +
    '<symbol id="vd-pg-config" viewBox="0 0 330 200"><g fill="none" stroke="currentColor" stroke-linecap="round">' +
      '<path d="M100 30 V170 M145 30 V170 M190 30 V170 M235 30 V170" stroke-width="3" stroke-opacity=".5"/>' +
      '<g fill="currentColor" fill-opacity=".35" stroke-width="3"><rect x="86" y="58" width="28" height="18" rx="3"/><rect x="131" y="118" width="28" height="18" rx="3"/>' +
        '<rect x="176" y="84" width="28" height="18" rx="3"/><rect x="221" y="44" width="28" height="18" rx="3"/></g></g></symbol>' +
    '<symbol id="vd-pg-diag" viewBox="0 0 330 200"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M40 40 H290 M40 100 H290 M40 160 H290 M90 20 V180 M165 20 V180 M240 20 V180" stroke-width="1" stroke-opacity=".3"/>' +
      '<path d="M40 110 H110 L126 60 L150 160 L170 70 L184 120 L200 100 H290" stroke-width="3.5"/><circle cx="150" cy="160" r="6" fill="currentColor" stroke="none"/></g></symbol>' +
    '<symbol id="vd-pg-power" viewBox="0 0 330 200"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M165 46 V82 M165 118 L100 150 M165 118 L230 150 M165 118 V160" stroke-width="2.4" stroke-dasharray="5 5"/>' +
      '<rect x="140" y="20" width="50" height="30" rx="5" fill="currentColor" fill-opacity=".4" stroke-width="3"/><circle cx="165" cy="100" r="18" stroke-width="3"/>' +
      '<rect x="76" y="148" width="48" height="28" rx="5" stroke-width="3"/><rect x="141" y="160" width="48" height="28" rx="5" stroke-width="3"/><rect x="206" y="148" width="48" height="28" rx="5" stroke-width="3"/></g></symbol>';

  VD.art = {
    /** Adds the shared drawings to the page once. Blocks draw them with <use href="#vd-...">. */
    install: function () {
      if (typeof document === 'undefined' || document.getElementById('vd-art')) return;
      var box = document.createElement('div');
      box.innerHTML = '<svg id="vd-art" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true"><defs>' + DEFS + '</defs></svg>';
      document.body.appendChild(box.firstChild);
    },
    use: function (id, cls) {
      return '<svg class="' + (cls || 'art') + '" aria-hidden="true"><use href="#vd-' + id + '"/></svg>';
    }
  };
})(globalThis.VD = globalThis.VD || {});

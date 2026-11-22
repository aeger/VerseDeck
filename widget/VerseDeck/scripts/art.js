/* Verse Deck - line art for the styled blocks: the ship (an Aegis Avenger Stalker seen from above),
 * the player in armour seen from the front, and a mining rock. Each comes as a solid version for a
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
    // a mining rock with the laser on it
    '<symbol id="vd-rock" viewBox="0 0 200 240">' +
      '<path d="M96 4 H124 V30 L116 40 H104 L96 30 Z" fill="currentColor" fill-opacity=".5" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M110 40 L114 128" stroke="currentColor" stroke-width="7" stroke-linecap="round" opacity=".5"/>' +
      '<path d="M110 40 L114 128" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>' +
      '<path d="M30 160 L58 112 L112 98 L164 118 L186 166 L160 220 L92 230 L40 204 Z" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/>' +
      '<path d="M58 112 L84 160 L40 204 M84 160 L150 170 L160 220 M150 170 L164 118 M84 160 L112 98 M92 230 L110 178" fill="none" stroke="currentColor" stroke-width="1.6" stroke-opacity=".7"/>' +
      '<circle cx="114" cy="130" r="9" fill="currentColor" fill-opacity=".85"/>' +
      '<path d="M114 112 V104 M128 122 L135 117 M100 122 L93 117 M131 136 H140 M97 136 H88" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>' +
    '</symbol>';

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

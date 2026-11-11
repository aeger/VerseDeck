/* Verse Deck - canvas effects: the starfield behind the panels and the ship sigil. */
(function (VD) {
  'use strict';

  var cv, ctx, sg, sctx;
  var W = 0, H = 0, SW = 0;
  var stars = [];
  var speed = 1, targetSpeed = 1;
  var color = '#35d6ff';
  var rgb = [53, 214, 255];
  var motion = 'full';
  var seedText = 'standby';
  var rings = [];
  var dim = true;
  var flash = 0;
  var lastFrame = 0;
  var raf = 0;
  var t = 0;

  function hexToRgb(hex) {
    var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || ''));
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [53, 214, 255];
  }

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var x = Math.imul(a ^ (a >>> 15), 1 | a);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function buildRings() {
    var r = rng(hash(seedText));
    rings = [];
    var count = 4;
    for (var i = 0; i < count; i++) {
      var segs = [];
      var n = 2 + Math.floor(r() * 5);
      var at = r() * Math.PI * 2;
      for (var j = 0; j < n; j++) {
        var len = (Math.PI * 2 / n) * (0.35 + r() * 0.5);
        segs.push([at, len]);
        at += Math.PI * 2 / n;
      }
      rings.push({ radius: 0.94 - i * 0.135, width: 0.018 + r() * 0.05, segs: segs,
        spin: (r() < 0.5 ? -1 : 1) * (0.05 + r() * 0.22), alpha: 0.35 + r() * 0.6, dash: r() < 0.3 });
    }
  }

  function seedStars() {
    stars = [];
    var n = Math.round((W * H) / 5200);
    n = Math.max(40, Math.min(360, n));
    for (var i = 0; i < n; i++) {
      stars.push({ x: Math.random() * W, y: Math.random() * H, z: 0.15 + Math.random() * 0.85, tw: Math.random() * 6.28 });
    }
  }

  function resize() {
    if (!cv) return;
    var r = cv.getBoundingClientRect();
    var w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (w !== W || h !== H) {
      W = w; H = h; cv.width = W; cv.height = H; seedStars();
      if (ctx) drawStars(0); // setting the size clears the canvas, so repaint at once
    }
    if (sg) {
      var sr = sg.getBoundingClientRect();
      var s = Math.max(1, Math.round(Math.min(sr.width, sr.height)));
      if (s !== SW) { SW = s; sg.width = s; sg.height = s; drawSigil(); }
    }
  }

  function drawStars(dt) {
    ctx.clearRect(0, 0, W, H);
    var unit = Math.min(W, H) / 100;
    var move = speed * unit * 2.2 * dt;
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      s.x -= move * s.z;
      if (s.x < -40) { s.x = W + Math.random() * 40; s.y = Math.random() * H; }
      var tw = 0.55 + 0.45 * Math.sin(t * 1.3 + s.tw);
      var a = (0.18 + s.z * 0.6) * tw;
      var len = Math.max(0, (speed - 1.2) * unit * 1.1 * s.z);
      if (len > 1) {
        ctx.strokeStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (a * 0.9).toFixed(3) + ')';
        ctx.lineWidth = Math.max(1, s.z * unit * 0.22);
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + len, s.y); ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(220,240,255,' + Math.min(1, a * 1.25).toFixed(3) + ')';
        var sz = Math.max(1.2, s.z * unit * 0.36);
        ctx.fillRect(s.x, s.y, sz, sz);
      }
    }
    if (flash > 0.01) {
      ctx.fillStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (flash * 0.35).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
      flash *= Math.pow(0.02, dt);
    }
  }

  function drawSigil() {
    if (!sctx || SW < 8) return;
    var c = SW / 2;
    sctx.clearRect(0, 0, SW, SW);
    var base = dim ? 0.35 : 1;
    sctx.lineCap = 'butt';
    for (var i = 0; i < rings.length; i++) {
      var g = rings[i];
      var rad = g.radius * c;
      var rot = t * g.spin * (speed > 2 ? 3 : 1);
      sctx.lineWidth = Math.max(1.5, g.width * SW);
      sctx.strokeStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (g.alpha * base).toFixed(3) + ')';
      sctx.setLineDash(g.dash ? [SW * 0.012, SW * 0.02] : []);
      for (var j = 0; j < g.segs.length; j++) {
        sctx.beginPath();
        sctx.arc(c, c, rad, g.segs[j][0] + rot, g.segs[j][0] + g.segs[j][1] + rot);
        sctx.stroke();
      }
    }
    sctx.setLineDash([]);
    // tick ring
    sctx.strokeStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (0.5 * base).toFixed(3) + ')';
    sctx.lineWidth = Math.max(1, SW * 0.004);
    var inner = c * 0.42, outer = c * 0.46;
    for (var k = 0; k < 48; k++) {
      var ang = (k / 48) * Math.PI * 2 - t * 0.04;
      var o = k % 4 === 0 ? outer + c * 0.03 : outer;
      sctx.beginPath();
      sctx.moveTo(c + Math.cos(ang) * inner, c + Math.sin(ang) * inner);
      sctx.lineTo(c + Math.cos(ang) * o, c + Math.sin(ang) * o);
      sctx.stroke();
    }
    // sweep
    if (!dim) {
      var sw = t * 0.9;
      var grad = sctx.createConicGradient ? sctx.createConicGradient(sw, c, c) : null;
      if (grad) {
        grad.addColorStop(0, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0.26)');
        grad.addColorStop(0.12, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
        grad.addColorStop(1, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
        sctx.fillStyle = grad;
        sctx.beginPath(); sctx.arc(c, c, c * 0.96, 0, Math.PI * 2); sctx.fill();
      }
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    var cap = motion === 'calm' ? 12 : Math.min(30, VD.fpsLimit || 30);
    if (now - lastFrame < 1000 / cap - 2) return;
    var dt = Math.min(0.12, (now - lastFrame) / 1000 || 0.033);
    lastFrame = now;
    t += dt;
    speed += (targetSpeed - speed) * Math.min(1, dt * 1.8);
    drawStars(dt);
    drawSigil();
  }

  function still() {
    resize();
    drawStars(0);
    drawSigil();
  }

  function start() {
    cancelAnimationFrame(raf);
    raf = 0;
    if (motion === 'off') { still(); return; }
    raf = requestAnimationFrame(frame);
  }

  VD.fx = {
    init: function (canvas, sigil) {
      cv = canvas; ctx = cv.getContext('2d');
      sg = sigil; sctx = sg ? sg.getContext('2d') : null;
      buildRings();
      resize();
      if (typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(function () { resize(); if (motion === 'off') still(); }).observe(cv);
        if (sg) new ResizeObserver(function () { resize(); if (motion === 'off') still(); }).observe(sg);
      }
      window.addEventListener('resize', function () { resize(); if (motion === 'off') still(); });
      start();
    },
    set: function (o) {
      var redraw = false;
      if (o.color && o.color !== color) { color = o.color; rgb = hexToRgb(color); redraw = true; }
      if (o.seed !== undefined && o.seed !== seedText) { seedText = o.seed || 'standby'; buildRings(); redraw = true; }
      if (o.dim !== undefined && o.dim !== dim) { dim = o.dim; redraw = true; }
      if (o.warp !== undefined) targetSpeed = o.warp ? 13 : 1;
      if (o.motion && o.motion !== motion) { motion = o.motion; start(); }
      if (redraw && motion === 'off') still();
    },
    flash: function () { flash = 1; if (motion === 'off') still(); }
  };
})(globalThis.VD = globalThis.VD || {});

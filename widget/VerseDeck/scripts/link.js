/* Verse Deck - data links: the companion app (WebSocket) and iCUE's File System plugin. */
(function (VD) {
  'use strict';

  var PORT = 47823;

  /* ---------- companion app ---------- */
  function createCompanion(h) {
    var ws = null;
    var state = 'off';
    var want = false;
    var retry = 0;
    var retryTimer = 0;
    var pingTimer = 0;
    var lastSeen = 0;
    var nextId = 1;
    var pending = {};

    function setState(s) { if (state !== s) { state = s; h.onState(s); } }

    function failPending(reason) {
      for (var id in pending) { clearTimeout(pending[id].timer); pending[id].cb(false, reason); }
      pending = {};
    }

    function schedule() {
      clearTimeout(retryTimer);
      if (!want) return;
      // Quick retries first (the tray may still be starting), then every 5 s.
      var DELAYS = [500, 1000, 1000, 1500, 2000, 3000, 5000];
      retryTimer = setTimeout(open, DELAYS[Math.min(retry, DELAYS.length - 1)]);
      retry++;
    }

    function open() {
      if (!want || ws) return;
      setState('connecting');
      var sock;
      try {
        sock = new WebSocket('ws://localhost:47823/');
      } catch (e) {
        setState('off');
        schedule();
        return;
      }
      ws = sock;
      sock.onopen = function () {
        retry = 0;
        lastSeen = Date.now();
        setState('on');
        send({ t: 'hello', v: 1, client: 'verse-deck-widget' });
        clearInterval(pingTimer);
        pingTimer = setInterval(function () {
          if (Date.now() - lastSeen > 50000) { try { sock.close(); } catch (e) { /* closing */ } return; }
          send({ t: 'ping' });
        }, 20000);
      };
      sock.onmessage = function (e) {
        lastSeen = Date.now();
        var msg;
        try { msg = JSON.parse(e.data); } catch (err) { return; }
        if (!msg || typeof msg.t !== 'string') return;
        if (msg.t === 'ack') {
          var p = pending[msg.id];
          if (p) { clearTimeout(p.timer); delete pending[msg.id]; p.cb(!!msg.ok, msg.err || ''); }
          return;
        }
        h.onMessage(msg);
      };
      sock.onclose = function () {
        if (ws !== sock) return;
        ws = null;
        clearInterval(pingTimer);
        failPending('link lost');
        setState('off');
        schedule();
      };
      sock.onerror = function () { /* onclose follows */ };
    }

    function send(obj) {
      if (!ws || ws.readyState !== 1) return false;
      try { ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
    }

    return {
      start: function () { want = true; retry = 0; open(); },
      stop: function () {
        want = false;
        clearTimeout(retryTimer);
        if (ws) { try { ws.close(); } catch (e) { /* closing */ } }
      },
      get state() { return state; },
      send: send,
      /** Sends a key request and reports the companion's answer through cb(ok, reason). */
      request: function (type, btn, cb) {
        var id = nextId++;
        if (!send({ t: type, id: id, btn: btn })) { cb(false, 'link offline'); return; }
        pending[id] = { cb: cb, timer: setTimeout(function () {
          if (pending[id]) { delete pending[id]; cb(false, 'no reply'); }
        }, 6000) };
      }
    };
  }

  /* ---------- iCUE File System plugin ---------- */
  function createFileWatch(h) {
    var plugin = null;
    var wired = false;
    var path = '';
    var gotFull = false;
    var fullHandler = null;

    function norm(p) { return String(p || '').replace(/\\/g, '/').replace(/\/+$/, ''); }
    function same(p) { return norm(p).toLowerCase() === norm(path).toLowerCase(); }

    function wire() {
      if (wired || !plugin) return;
      wired = true;
      fullHandler = function (p, content) {
        if (!same(p) || gotFull) return;
        gotFull = true;
        h.onReplay(String(content || '').split(/\r?\n/));
        // After the first full read only the line diffs are needed.
        try { if (plugin.fileChanged.disconnect) plugin.fileChanged.disconnect(fullHandler); } catch (e) { /* keep listening */ }
      };
      plugin.fileChanged.connect(fullHandler);
      plugin.fileContentDiff.connect(function (p, added, removed) {
        if (!same(p) || !gotFull) return;
        if (removed && removed.length > 200) h.onReplay(added || []); // the log was recreated: new session
        else if (added && added.length) h.onLines(added);
      });
    }

    return {
      setPlugin: function (p) { plugin = p; },
      get ready() { return !!plugin; },
      get path() { return path; },
      start: function (file) {
        if (!plugin) return false;
        file = norm(file);
        if (path && path !== file) { try { plugin.unwatchPath(path); } catch (e) { /* not watched */ } }
        wire();
        if (path !== file || !gotFull) {
          path = file;
          gotFull = false;
          if (wired && fullHandler && plugin.fileChanged.disconnect) {
            // make sure the full-content handler is attached again after a restart
            try { plugin.fileChanged.disconnect(fullHandler); } catch (e) { /* was not attached */ }
            plugin.fileChanged.connect(fullHandler);
          }
          try { plugin.watchPath(path); } catch (e) { return false; }
        }
        return true;
      },
      stop: function () {
        if (plugin && path) { try { plugin.unwatchPath(path); } catch (e) { /* not watched */ } }
        path = '';
        gotFull = false;
      }
    };
  }

  VD.link = { PORT: PORT, createCompanion: createCompanion, createFileWatch: createFileWatch };
})(globalThis.VD = globalThis.VD || {});

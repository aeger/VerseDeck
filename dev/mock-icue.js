// Injected before the widget's scripts by dev/cdp.js to imitate the objects iCUE provides.
// It lets the real startup path, the File System plugin path and the companion link run in a browser.
(function () {
  function sig() {
    var hs = [];
    return {
      connect: function (f) { hs.push(f); },
      disconnect: function (f) { hs = hs.filter(function (x) { return x !== f; }); },
      emit: function () { var a = arguments; hs.slice().forEach(function (h) { h.apply(null, a); }); },
      count: function () { return hs.length; }
    };
  }
  var q = new URLSearchParams(location.search);
  window.iCUE_initialized = true;
  window.iCUE = { fpsLimit: 30, isPreview: false, iCUELanguage: 'en' };
  window.uniqueId = 'mock-widget';
  var fs = {
    fileChanged: sig(), fileContentDiff: sig(), fileAdded: sig(), fileRemoved: sig(), watched: [],
    watchPath: function (p) { this.watched.push(p); },
    unwatchPath: function (p) { this.watched = this.watched.filter(function (x) { return x !== p; }); },
    clearPaths: function () { this.watched = []; }
  };
  var sensors = {
    asyncResponse: sig(), sensorValueChanged: sig(),
    getSensorValue: function (id, sensorId) {
      var self = this;
      var values = { gt: '71.5', gl: '96', ct: '58.2', cl: '41' };
      setTimeout(function () { self.asyncResponse.emit(id, values[sensorId] || '0'); }, 10);
    }
  };
  window.plugins = {
    Filesystemprovider: fs,
    Fpsdataprovider: { currentFps: 88, fpsAvailable: true, currentProcess: 'Star Citizen', fpsUpdated: sig(), fpsAvailabilityChanged: sig(), processChanged: sig() },
    Sensorsdataprovider: sensors
  };
  window.pluginFilesystemprovider_initialized = true;
  window.pluginFpsdataprovider_initialized = true;
  window.pluginSensorsdataprovider_initialized = true;
  window.logFolder = 'C:\\Fake Games\\StarCitizen\\LIVE\\';
  window.dataSource = q.get('src') || 'auto';
  window.showDeck = q.get('deck') !== '0';
  window.gpuTempSensor = 'gt'; window.gpuLoadSensor = 'gl'; window.cpuTempSensor = 'ct'; window.cpuLoadSensor = 'cl';
  window.__mock = { fs: fs, sensors: sensors };
})();
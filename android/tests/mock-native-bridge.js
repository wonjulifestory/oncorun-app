// TEST ONLY (never shipped): simulates the Capacitor Android native bridge so the
// adapter + app can be exercised in headless Chrome. Plugins: Geolocation, KeepAwake, BluetoothLe.
(() => {
  const log = (window.__nativeLog = []);
  window.androidBridge = { postMessage() {} };
  const H = (name, cbs, proms) => ({ name, methods: [...cbs.map((m) => ({ name: m, rtype: "callback" })), ...proms.map((m) => ({ name: m, rtype: "promise" }))] });
  const listeners = new Map(); let cbSeq = 0; const watches = new Map();
  const R = Math.PI / 180, hav = (a, b) => { const h = Math.sin((b[0] - a[0]) * R / 2) ** 2 + Math.cos(a[0] * R) * Math.cos(b[0] * R) * Math.sin((b[1] - a[1]) * R / 2) ** 2; return 2 * 6371000 * Math.asin(Math.sqrt(h)); };
  function along(path, d) { let acc = 0; for (let i = 1; i < path.length; i++) { const L = hav(path[i - 1], path[i]); if (acc + L >= d) { const t = (d - acc) / L; return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * t, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * t]; } acc += L; } return path[path.length - 1]; }
  const MPS = window.__mockSpeedMps || 6 / 3.6; // 6 km/h brisk walk
  window.Capacitor = {
    PluginHeaders: [
      H("Geolocation", ["watchPosition"], ["getCurrentPosition", "clearWatch", "checkPermissions", "requestPermissions"]),
      H("KeepAwake", [], ["keepAwake", "allowSleep", "isSupported", "isKeptAwake"]),
      H("BluetoothLe", ["addListener"], ["initialize", "isEnabled", "requestEnable", "requestDevice", "connect", "disconnect", "startNotifications", "stopNotifications", "removeListener"]),
    ],
    nativeCallback(plugin, method, opts, cb) {
      const id = "cb" + ++cbSeq; log.push([plugin, method, opts]);
      if (plugin === "Geolocation" && method === "watchPosition") {
        const path = (window.ONCORUN_COURSES && window.ONCORUN_COURSES.walk.path) || [[37.5615, 126.9335], [37.5650, 126.9335]];
        let d = 0; const t0 = Date.now();
        const tick = () => { const [lat, lng] = along(path, d); d += MPS; cb({ timestamp: Date.now(), coords: { latitude: lat, longitude: lng, accuracy: 5, altitude: 40, altitudeAccuracy: 3, heading: 0, speed: MPS } }); };
        setTimeout(tick, 300); watches.set(id, setInterval(tick, 1000));
      }
      if (plugin === "BluetoothLe" && method === "addListener") listeners.set(opts.eventName, cb);
      return id;
    },
    nativePromise(plugin, method, opts) {
      log.push([plugin, method, opts]);
      switch (plugin + "." + method) {
        case "Geolocation.clearWatch": clearInterval(watches.get(opts.id)); watches.delete(opts.id); return Promise.resolve();
        case "BluetoothLe.isEnabled": return Promise.resolve({ value: true });
        case "BluetoothLe.requestDevice": return Promise.resolve({ deviceId: "AA:BB:CC:DD:EE:FF", name: "Polar H10" });
        case "BluetoothLe.startNotifications": {
          const key = `notification|${opts.deviceId}|${opts.service}|${opts.characteristic}`;
          let bpm = 118; window.__hrTimer = setInterval(() => { bpm = 118 + Math.round(Math.random() * 8); const cb = listeners.get(key); cb && cb({ value: "00" + bpm.toString(16).padStart(2, "0") }); }, 1000);
          return Promise.resolve();
        }
        case "BluetoothLe.removeListener": return Promise.resolve();
        case "KeepAwake.isKeptAwake": return Promise.resolve({ isKeptAwake: true });
        default: return Promise.resolve({});
      }
    },
  };
})();

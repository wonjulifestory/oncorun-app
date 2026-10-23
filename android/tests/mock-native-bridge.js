// TEST ONLY (never shipped): simulates the Capacitor Android native bridge so the
// adapter + app can be exercised in headless Chrome. Plugins: Geolocation, KeepAwake, BluetoothLe, OncorunTracker (lock-screen GPS), App (back button).
// window.__mockLocked = true simulates a frozen/throttled WebView: the tracker keeps buffering fixes but live events are not delivered.
(() => {
  const log = (window.__nativeLog = []);
  window.androidBridge = { postMessage() {} };
  const H = (name, cbs, proms) => ({ name, methods: [...cbs.map((m) => ({ name: m, rtype: "callback" })), ...proms.map((m) => ({ name: m, rtype: "promise" }))] });
  const listeners = new Map(); let cbSeq = 0; const watches = new Map();
  const R = Math.PI / 180, hav = (a, b) => { const h = Math.sin((b[0] - a[0]) * R / 2) ** 2 + Math.cos(a[0] * R) * Math.cos(b[0] * R) * Math.sin((b[1] - a[1]) * R / 2) ** 2; return 2 * 6371000 * Math.asin(Math.sqrt(h)); };
  function along(path, d) { let acc = 0; for (let i = 1; i < path.length; i++) { const L = hav(path[i - 1], path[i]); if (acc + L >= d) { const t = (d - acc) / L; return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * t, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * t]; } acc += L; } return path[path.length - 1]; }
  const MPS = window.__mockSpeedMps || 6 / 3.6; // 6 km/h brisk walk
  window.__mockUnlock = () => { window.__mockLocked = false; const cb = listeners.get("T|sync"); cb && cb({}); }; // like TrackerPlugin.handleOnResume
  window.__mockBack = () => { const cb = listeners.get("A|backButton"); if (!cb) return false; cb({ canGoBack: history.length > 1 }); return true; }; // hardware back
  window.Capacitor = {
    PluginHeaders: [
      H("Geolocation", ["watchPosition"], ["getCurrentPosition", "clearWatch", "checkPermissions", "requestPermissions"]),
      H("KeepAwake", [], ["keepAwake", "allowSleep", "isSupported", "isKeptAwake"]),
      H("OncorunTracker", ["addListener"], ["start", "stop", "getFixes", "setStatus", "notificationPermission", "requestNotificationPermission", "removeListener"]),
      H("App", ["addListener"], ["exitApp", "minimizeApp", "getInfo", "getState", "removeListener", "removeAllListeners"]),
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
      if (plugin === "OncorunTracker" && method === "addListener") listeners.set("T|" + opts.eventName, cb);
      if (plugin === "App" && method === "addListener") listeners.set("A|" + opts.eventName, cb);
      return id;
    },
    nativePromise(plugin, method, opts) {
      log.push([plugin, method, opts]);
      const T = (window.__tracker ||= { buf: [], seq: 0, timer: null, notif: window.__mockNotif || "prompt", status: [] });
      switch (plugin + "." + method) {
        case "App.minimizeApp": return window.__mockMinFail ? Promise.reject(new Error("minimize unavailable")) : Promise.resolve(); // test: minimize failing must never exit while measuring
        case "Geolocation.checkPermissions": return Promise.resolve({ location: window.__mockLocPerm || "granted", coarseLocation: window.__mockLocPerm || "granted" });
        case "Geolocation.requestPermissions": return Promise.resolve({ location: window.__mockLocPerm || "granted", coarseLocation: window.__mockLocPerm || "granted" });
        case "OncorunTracker.notificationPermission": return Promise.resolve({ display: T.notif });
        case "OncorunTracker.requestNotificationPermission": T.notif = "granted"; return Promise.resolve({ display: T.notif });
        case "OncorunTracker.start": {
          if (!T.timer) {
            T.buf = []; const path = (window.ONCORUN_COURSES && window.ONCORUN_COURSES.walk.path) || [[37.5615, 126.9335], [37.5650, 126.9335]]; let d = 0;
            const tick = () => { const [lat, lon] = along(path, d); d += MPS; const f = { seq: ++T.seq, time: Date.now(), lat, lon, acc: 5, alt: 40, altAcc: 3, speed: MPS, heading: 0 };
              T.buf.push(f); const cb = listeners.get("T|fix"); if (cb && !window.__mockLocked) cb(f); };
            setTimeout(tick, 300); T.timer = setInterval(tick, 1000);
          }
          return Promise.resolve({ seq: T.seq });
        }
        case "OncorunTracker.stop": clearInterval(T.timer); T.timer = null; T.buf = []; return Promise.resolve();
        case "OncorunTracker.getFixes": return Promise.resolve({ fixes: T.buf.filter((f) => f.seq > (opts.since || 0)), seq: T.seq, running: !!T.timer });
        case "OncorunTracker.setStatus": T.status.push(opts); return Promise.resolve();
        case "OncorunTracker.removeListener": return Promise.resolve();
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

// 온코런 운동강도 — native adapter (Capacitor ↔ Web API shim)
// -----------------------------------------------------------------------------
// Load this BEFORE app.js. It is a no-op in a normal browser/PWA.
// Inside the Android app (window.Capacitor.isNativePlatform()), it replaces the
// three Web APIs that app.js uses with native-backed versions that keep the SAME
// interface, so app.js does not need any code change:
//   navigator.geolocation.watchPosition / clearWatch  → OncorunTracker (local plugin: foreground service type=location,
//       keeps GPS running with the screen locked; fixes are buffered natively and replayed in order on resume)
//       — falls back to @capacitor/geolocation if the tracker is unavailable
//   navigator.wakeLock.request("screen")                → @capacitor-community/keep-awake
//   navigator.bluetooth.requestDevice(heart_rate 0x180D)→ @capacitor-community/bluetooth-le
// It also disables the service worker and the "install as app" UI inside the app.
// No network calls are made. Nothing is stored or sent anywhere.
import { Capacitor, registerPlugin } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { KeepAwake } from "@capacitor-community/keep-awake";
import { BleClient, numberToUUID } from "@capacitor-community/bluetooth-le";

const isNative = !!(Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform());
window.OncorunNative = { isNative, platform: isNative ? Capacitor.getPlatform() : "web", version: "1" };

if (isNative) {
  document.documentElement.classList.add("native-app");

  // ---------- 1. Geolocation (foreground, high accuracy) ----------
  const geoErr = (e) => {
    const c = String((e && (e.code || e.errorMessage || e.message)) || "");
    const code = /0003|denied/i.test(c) ? 1 : /0010|time/i.test(c) ? 3 : 2;
    return { code, message: (e && e.message) || c, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 };
  };
  const toWebPos = (p) => ({
    timestamp: p.timestamp || Date.now(),
    coords: {
      latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy,
      altitude: p.coords.altitude ?? null, altitudeAccuracy: p.coords.altitudeAccuracy ?? null,
      heading: p.coords.heading ?? null, speed: p.coords.speed ?? null,
    },
  });
  let nextId = 1;
  const watches = new Map(); // local id -> Promise<native CallbackID>  (legacy @capacitor/geolocation path)
  const Tracker = registerPlugin("OncorunTracker");
  const tracks = new Map();  // local id -> tracker watch state
  // Serialize start/stop so a canceled, pending start cannot stop a newer run.
  let trackerOps = Promise.resolve();
  const trackerOp = (fn) => { const p = trackerOps.then(fn); trackerOps = p.catch(() => {}); return p; };
  function updateTrackingState() {
    const active = [...tracks.values()].filter((w) => w.active);
    const state = active.some((w) => w.background) ? "background" : active.some((w) => w.starting) ? "starting" : active.length ? "foreground" : "off";
    window.OncorunNative.backgroundGps = state === "background";
    window.OncorunNative.trackingState = state;
    window.dispatchEvent(new Event("oncoruntrackingchange"));
  }
  function removeSubs(w) { w.subs.splice(0).forEach((h) => { try { h.remove(); } catch {} }); }
  const granted = (r) => r && (r.location === "granted" || r.coarseLocation === "granted");
  let notifAsked = false;
  async function ensureNotificationPermission() { // Android 13+: '측정 중' notification; measuring works even if denied
    if (notifAsked) return; notifAsked = true;
    try {
      const st = await Tracker.notificationPermission();
      if (st && /^prompt/.test(st.display)) {
        window.alert("화면이 잠겨도 측정을 계속하려면 알림창에 ‘측정 중’ 표시가 필요해요.\n다음 창에서 ‘허용’을 눌러 주세요.\n\n위치는 이 휴대폰 안에서만 쓰고 어디에도 보내지 않아요.");
        await Tracker.requestNotificationPermission();
      }
    } catch {}
  }
  const fixToWeb = (f, replay) => ({
    timestamp: f.time || Date.now(), oncorunReplay: !!replay,
    coords: { latitude: f.lat, longitude: f.lon, accuracy: f.acc, altitude: f.alt ?? null, altitudeAccuracy: f.altAcc ?? null, heading: f.heading ?? null, speed: f.speed ?? null },
  });
  // deliver strictly in sequence order; a gap (WebView was throttled/frozen while locked) triggers a replay from the native buffer
  function syncTrack(w) {
    if (!w.active || w.legacy != null || w.starting) return Promise.resolve();
    if (w.syncing) { w.again = true; return w.syncPromise; }
    w.syncing = true;
    w.syncPromise = (async () => {
      try {
        do {
          w.again = false;
          const r = await Tracker.getFixes({ since: w.last });
          if (!w.active) break;
          const arr = ((r && r.fixes) || []).filter((f) => f.seq > w.last).sort((a, b) => a.seq - b.seq);
          arr.forEach((f, i) => { if (!w.active) return; w.last = f.seq; w.ok(fixToWeb(f, i < arr.length - 1)); });
          if (r && r.running === false && w.background) {
            w.background = false; updateTrackingState();
            w.fail && w.fail({ code: 2, message: "Background tracking stopped" });
          }
        } while (w.again && w.active);
      } catch {
        if (w.active) { w.background = false; updateTrackingState(); w.fail && w.fail({ code: 2, message: "Could not restore GPS" }); }
      } finally { w.syncing = false; }
    })();
    return w.syncPromise;
  }
  function onTrackFix(w, f) {
    if (!w.active || !f) return;
    if (w.syncing) { w.again = true; return; }
    if (f.seq === w.last + 1) { w.last = f.seq; w.ok(fixToWeb(f, false)); } else if (f.seq > w.last + 1) syncTrack(w);
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") tracks.forEach(syncTrack); });
  window.OncorunNative.backgroundGps = false;
  window.OncorunNative.trackingState = "off";
  window.OncorunNative.flushPositions = () => Promise.all([...tracks.values()].map(syncTrack));
  let lastStatus = { paused: false, elapsedMs: 0 };
  window.OncorunNative.setTracking = (st) => { lastStatus = { paused: !!st.paused, elapsedMs: Math.round(st.elapsedMs || 0), at: Date.now() };
    if (tracks.size) Tracker.setStatus({ paused: lastStatus.paused, elapsedMs: lastStatus.elapsedMs }).catch(() => {}); };
  const curElapsed = () => lastStatus.paused ? lastStatus.elapsedMs : lastStatus.elapsedMs + (lastStatus.at ? Date.now() - lastStatus.at : 0);
  function legacyWatch(ok, fail, opts) { return nativeGeoLegacy.watchPosition(ok, fail, opts); }
  const nativeGeoLegacy = {
    watchPosition(ok, fail, opts = {}) {
      const id = nextId++;
      const p = Geolocation.watchPosition(
        { enableHighAccuracy: opts.enableHighAccuracy !== false, timeout: opts.timeout || 20000, maximumAge: opts.maximumAge || 0, interval: 1000, minimumUpdateInterval: 1000 },
        (pos, err) => {
          if (!watches.has(id)) return;
          if (err) { fail && fail(geoErr(err)); return; }
          if (pos) ok(toWebPos(pos));
        }
      ).catch((e) => { fail && fail(geoErr(e)); return null; });
      watches.set(id, p);
      return id;
    },
    clearWatch(id) {
      const p = watches.get(id); watches.delete(id);
      if (p) p.then((cid) => cid && Geolocation.clearWatch({ id: cid })).catch(() => {});
    },
    getCurrentPosition(ok, fail, opts = {}) {
      Geolocation.getCurrentPosition({ enableHighAccuracy: opts.enableHighAccuracy !== false, timeout: opts.timeout || 20000, maximumAge: opts.maximumAge || 0 })
        .then((p) => ok(toWebPos(p)), (e) => fail && fail(geoErr(e)));
    },
  };
  const nativeGeo = {
    watchPosition(ok, fail, opts = {}) {
      const id = nextId++, w = { ok, fail, last: 0, active: true, syncing: false, again: false, subs: [], legacy: null, background: false, starting: true };
      tracks.set(id, w); updateTrackingState();
      (async () => {
        try {
          let perm = await Geolocation.checkPermissions().catch(() => null);
          if (!granted(perm)) perm = await Geolocation.requestPermissions({ permissions: ["location"] });
          if (!granted(perm)) throw { code: "OS-PLUG-GLOC-0003", message: "Location permission denied" };
          await ensureNotificationPermission();
          if (!w.active) return;
          w.subs.push(await Tracker.addListener("fix", (f) => onTrackFix(w, f)));
          if (!w.active) { removeSubs(w); return; }
          w.subs.push(await Tracker.addListener("sync", () => syncTrack(w)));
          if (!w.active) { removeSubs(w); return; }
          const r = await trackerOp(() => w.active ? Tracker.start({ elapsedMs: curElapsed(), interval: 1000, highAccuracy: opts.enableHighAccuracy !== false }) : null);
          if (!w.active) { removeSubs(w); return; }
          w.last = Math.max(w.last, (r && r.seq) || 0); // only fixes from now on
          w.background = true; w.starting = false; updateTrackingState();
          if (lastStatus.paused) Tracker.setStatus({ paused: true, elapsedMs: lastStatus.elapsedMs }).catch(() => {});
        } catch (e) {
          removeSubs(w); w.background = false; w.starting = false; updateTrackingState();
          const denied = /0003|denied|PERMISSION/i.test(String((e && (e.code || e.message)) || ""));
          if (!w.active) return;
          if (denied) { fail && fail(geoErr(e)); return; }
          w.legacy = legacyWatch(ok, fail, opts); // tracker unavailable → plain foreground GPS
        }
      })();
      return id;
    },
    clearWatch(id) {
      const w = tracks.get(id); if (!w) return; tracks.delete(id); w.active = false;
      removeSubs(w); updateTrackingState();
      if (w.legacy != null) nativeGeoLegacy.clearWatch(w.legacy); else trackerOp(() => Tracker.stop()).catch(() => {});
    },
    getCurrentPosition: (...a) => nativeGeoLegacy.getCurrentPosition(...a),
  };
  try { Object.defineProperty(navigator, "geolocation", { value: nativeGeo, configurable: true }); }
  catch { Object.assign(navigator.geolocation, nativeGeo); }

  // ---------- 2. Keep screen on (Wake Lock API shape) ----------
  const wakeLock = {
    async request() {
      await KeepAwake.keepAwake();
      const listeners = new Set();
      const sentinel = {
        type: "screen", released: false, onrelease: null,
        addEventListener: (t, f) => { if (t === "release") listeners.add(f); },
        removeEventListener: (t, f) => listeners.delete(f),
        async release() {
          if (sentinel.released) return; sentinel.released = true;
          try { await KeepAwake.allowSleep(); } catch {}
          const ev = { type: "release", target: sentinel };
          listeners.forEach((f) => { try { f(ev); } catch {} });
          if (typeof sentinel.onrelease === "function") sentinel.onrelease(ev);
        },
      };
      return sentinel;
    },
  };
  Object.defineProperty(navigator, "wakeLock", { value: wakeLock, configurable: true });

  // ---------- 3. Bluetooth LE heart rate (Web Bluetooth subset) ----------
  const HR_SERVICE = numberToUUID(0x180d), HR_MEAS = numberToUUID(0x2a37);
  const svcUUID = (s) => (s === "heart_rate" || s === 0x180d ? HR_SERVICE : typeof s === "number" ? numberToUUID(s) : String(s).toLowerCase());
  const chrUUID = (c) => (c === "heart_rate_measurement" || c === 0x2a37 ? HR_MEAS : typeof c === "number" ? numberToUUID(c) : String(c).toLowerCase());
  const emitter = () => { const m = new Map(); return {
    addEventListener: (t, f) => { if (!m.has(t)) m.set(t, new Set()); m.get(t).add(f); },
    removeEventListener: (t, f) => m.get(t) && m.get(t).delete(f),
    _emit: (t, ev) => (m.get(t) || []).forEach((f) => { try { f(ev); } catch {} }),
  }; };
  let bleReady = null;
  const bleInit = () => (bleReady ||= BleClient.initialize({ androidNeverForLocation: true }).catch((e) => { bleReady = null; throw e; }));
  const bluetooth = {
    async getAvailability() { try { await bleInit(); return await BleClient.isEnabled(); } catch { return false; } },
    async requestDevice(opts = {}) {
      await bleInit();
      if (!(await BleClient.isEnabled())) { try { await BleClient.requestEnable(); } catch {} }
      const services = []; (opts.filters || []).forEach((f) => (f.services || []).forEach((s) => services.push(svcUUID(s))));
      let d;
      try { d = await BleClient.requestDevice({ services: services.length ? services : [HR_SERVICE] }); }
      catch (e) { const err = new Error((e && e.message) || "cancelled"); err.name = /cancel/i.test(String(e && e.message)) ? "NotFoundError" : "NetworkError"; throw err; }
      const dev = Object.assign(emitter(), { id: d.deviceId, name: d.name || "" });
      const server = {
        device: dev, connected: false,
        async connect() {
          await BleClient.connect(d.deviceId, () => { server.connected = false; dev._emit("gattserverdisconnected", { type: "gattserverdisconnected", target: dev }); });
          server.connected = true; return server;
        },
        disconnect() { server.connected = false; BleClient.disconnect(d.deviceId).catch(() => {}); },
        async getPrimaryService(s) {
          const su = svcUUID(s);
          return {
            uuid: su,
            async getCharacteristic(c) {
              const cu = chrUUID(c), ch = Object.assign(emitter(), { uuid: cu, value: null });
              ch.startNotifications = async () => {
                await BleClient.startNotifications(d.deviceId, su, cu, (value) => { ch.value = value; ch._emit("characteristicvaluechanged", { type: "characteristicvaluechanged", target: ch }); });
                return ch;
              };
              ch.stopNotifications = async () => { await BleClient.stopNotifications(d.deviceId, su, cu); return ch; };
              return ch;
            },
          };
        },
      };
      dev.gatt = server;
      return dev;
    },
  };
  Object.defineProperty(navigator, "bluetooth", { value: bluetooth, configurable: true });

  // ---------- 4. No service worker / no "install app" UI inside the app ----------
  try { if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error("disabled in native app")); } catch {}
  // also hide browser-only banners ("크롬에서 열어 주세요", "플레이스토어 앱 준비 중", iOS guide) — app.js skips them too, this is a safety net
  const hideInstall = () => ["installBar", "installCard", "inAppBar", "playBar", "iosGuide"].forEach((id) => { const n = document.getElementById(id); if (n) { n.hidden = true; n.style.display = "none"; } });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", hideInstall); else hideInstall();
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); e.stopImmediatePropagation(); }, true);
}

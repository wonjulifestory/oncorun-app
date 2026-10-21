// 온코런 운동강도 — native adapter (Capacitor ↔ Web API shim)
// -----------------------------------------------------------------------------
// Load this BEFORE app.js. It is a no-op in a normal browser/PWA.
// Inside the Android app (window.Capacitor.isNativePlatform()), it replaces the
// three Web APIs that app.js uses with native-backed versions that keep the SAME
// interface, so app.js does not need any code change:
//   navigator.geolocation.watchPosition / clearWatch  → @capacitor/geolocation
//   navigator.wakeLock.request("screen")                → @capacitor-community/keep-awake
//   navigator.bluetooth.requestDevice(heart_rate 0x180D)→ @capacitor-community/bluetooth-le
// It also disables the service worker and the "install as app" UI inside the app.
// No network calls are made. Nothing is stored or sent anywhere.
import { Capacitor } from "@capacitor/core";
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
  const watches = new Map(); // local id -> Promise<native CallbackID>
  const nativeGeo = {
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

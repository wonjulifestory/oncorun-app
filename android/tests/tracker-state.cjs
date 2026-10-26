// Source-level native tracker tests. Does not replace APK/device verification.
const vm = require("node:vm"), fs = require("node:fs"), assert = require("node:assert/strict");
const source = fs.readFileSync(require("node:path").join(__dirname, "../adapter/native-adapter.src.js"), "utf8").replace(/^import .*;\r?\n/gm, "");
const settle = () => new Promise(resolve => setImmediate(resolve));
function fixture(options = {}) {
  const calls = [], listeners = new Map(), fixes = [], received = [], failures = [];
  const tracker = {
    notificationPermission: async () => ({ display: "granted" }),
    addListener: async (name, cb) => { listeners.set(name, cb); return { remove: () => { if (listeners.get(name) === cb) listeners.delete(name); } }; },
    start: async () => { calls.push("start"); if (options.start) return options.start(); return { seq: 0 }; },
    stop: async () => { calls.push("stop"); },
    getFixes: async ({ since }) => ({ fixes: fixes.filter(f => f.seq > since), running: options.running !== false }),
    setStatus: async () => {}
  };
  const ctx = {
    window: { dispatchEvent() {}, addEventListener() {}, alert() {} },
    document: { documentElement: { classList: { add() {} } }, addEventListener() {}, getElementById() { return null; }, readyState: "complete" },
    navigator: {}, Event: class {}, console, setTimeout, clearTimeout,
    Capacitor: { isNativePlatform: () => true, getPlatform: () => "android" },
    registerPlugin: () => tracker,
    Geolocation: {
      checkPermissions: async () => ({ location: "granted" }),
      watchPosition: async () => { calls.push("legacy"); return "legacy1"; },
      clearWatch: async () => { calls.push("legacy-stop"); }
    },
    KeepAwake: {}, BleClient: {}, numberToUUID: String
  };
  vm.runInNewContext(source, ctx);
  return { ctx, calls, listeners, fixes, received, failures,
    watch: () => ctx.navigator.geolocation.watchPosition(p => received.push(p), e => failures.push(e)) };
}
(async () => {
  {
    const f = fixture(); assert.equal(f.ctx.window.OncorunNative.backgroundGps, false);
    const id = f.watch(); await settle();
    assert.equal(f.ctx.window.OncorunNative.backgroundGps, true);
    const time = Date.now() - 2 * 60 * 60 * 1000;
    f.fixes.push({ seq: 2, time: time + 1000, lat: 37, lon: 127, acc: 5 }, { seq: 1, time, lat: 37, lon: 127, acc: 5 });
    await f.ctx.window.OncorunNative.flushPositions();
    assert.deepEqual(f.received.map(p => p.timestamp), [time, time + 1000]);
    await f.ctx.window.OncorunNative.flushPositions();
    assert.equal(f.received.length, 2);
    f.ctx.navigator.geolocation.clearWatch(id); await settle();
    assert.equal(f.ctx.window.OncorunNative.backgroundGps, false);
    assert.deepEqual(f.calls, ["start", "stop"]);
    console.log("PASS native buffered fixes are ordered, preserve timestamps and are delivered once");
  }
  {
    let resolveStart, count = 0;
    const f = fixture({ start: () => ++count === 1 ? new Promise(r => { resolveStart = r; }) : Promise.resolve({ seq: 0 }) });
    const first = f.watch(); await settle();
    f.ctx.navigator.geolocation.clearWatch(first);
    f.watch(); await settle();
    resolveStart({ seq: 0 }); await settle(); await settle();
    assert.deepEqual(f.calls, ["start", "stop", "start"]);
    assert.equal(f.ctx.window.OncorunNative.backgroundGps, true);
    console.log("PASS canceled pending start cannot stop a newer tracker");
  }
  {
    const f = fixture({ start: () => Promise.reject(new Error("unavailable")) });
    const id = f.watch(); await settle();
    assert.equal(f.ctx.window.OncorunNative.backgroundGps, false);
    assert(f.calls.includes("legacy"));
    f.ctx.navigator.geolocation.clearWatch(id); await settle();
    assert(f.calls.includes("legacy-stop"));
    console.log("PASS foreground fallback never advertises background GPS");
  }
  {
    const f = fixture({ running: false }); f.watch(); await settle();
    await f.ctx.window.OncorunNative.flushPositions();
    assert.equal(f.ctx.window.OncorunNative.backgroundGps, false);
    assert.equal(f.failures.length, 1);
    console.log("PASS stopped native service clears background availability");
  }
})().catch(e => { console.error(e); process.exitCode = 1; });

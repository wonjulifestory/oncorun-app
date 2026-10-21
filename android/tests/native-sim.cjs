// node tests/native-sim.cjs — serves ../www and runs it in headless Chrome twice:
// (1) plain web/PWA mode (adapter must be a no-op), (2) simulated Capacitor Android (mock bridge).
const { chromium } = require("/tmp/pw/node_modules/playwright-core");
const http = require("http"), fs = require("fs"), path = require("path");
const WWW = path.join(__dirname, "..", "www"), OUT = path.join(__dirname, "..", "test-evidence"); fs.mkdirSync(OUT, { recursive: true });
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const srv = http.createServer((q, r) => { let f = path.join(WWW, decodeURIComponent(q.url.split("?")[0])); if (f.endsWith("/")) f += "index.html";
  if (!f.startsWith(WWW) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r); });
const res = []; const ok = (n, c, x = "") => (res.push(!!c), console.log(`${c ? "PASS" : "FAIL"} ${n}${x ? " — " + x : ""}`));
(async () => {
  await new Promise((r) => srv.listen(0, "127.0.0.1", r)); const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const mk = async (native) => {
    const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", serviceWorkers: native ? "allow" : "block" });
    if (native) await ctx.addInitScript({ path: path.join(__dirname, "mock-native-bridge.js") });
    const p = await ctx.newPage(), errs = [], ext = [];
    p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
    p.on("request", (r) => { if (!r.url().startsWith(BASE)) ext.push(r.url()); }); p.on("dialog", (d) => d.accept());
    await p.goto(BASE); await p.waitForLoadState("networkidle"); return { p, errs, ext };
  };
  // ---- 1. web/PWA mode ----
  { const { p, errs, ext } = await mk(false);
    const st = await p.evaluate(() => ({ n: window.OncorunNative, cls: document.documentElement.className, geoNative: navigator.geolocation && navigator.geolocation.watchPosition.toString().includes("native code") }));
    ok("web: adapter is a no-op (isNative=false)", st.n && st.n.isNative === false && !st.cls.includes("native-app"), JSON.stringify(st.n));
    ok("web: navigator.geolocation untouched", st.geoNative);
    ok("web: no page errors", errs.length === 0, errs.join(" | ")); ok("web: no external requests", ext.length === 0, ext.join(" "));
    await p.close(); }
  // ---- 2. simulated Android native ----
  const { p, errs, ext } = await mk(true); const L = () => p.evaluate(() => window.__nativeLog.map((x) => x[0] + "." + x[1]));
  const st = await p.evaluate(() => ({ n: window.OncorunNative, cls: document.documentElement.className, bt: !!navigator.bluetooth, ic: document.getElementById("installCard") && getComputedStyle(document.getElementById("installCard")).display }));
  ok("android: adapter active (isNative=true, platform=android)", st.n.isNative && st.n.platform === "android", JSON.stringify(st.n));
  ok("android: 'install app' card hidden in native app", st.ic === "none" || st.ic === null);
  ok("android: navigator.bluetooth provided by BLE plugin", st.bt);
  await p.click('[data-mode="watch"]'); ok("android: BLE connect button shown (not the iPhone/unsupported note)", (await p.isVisible("#btConnect")) && !(await p.isVisible("#btUnsupported")));
  await p.click('[data-mode="watch"]'); await p.fill("#age", "55");
  await p.click("#btConnect"); await p.waitForFunction(() => /연결됨/.test(document.getElementById("btConnect").textContent), null, { timeout: 8000 }).catch(() => {});
  ok("android: BLE heart-rate device connected via plugin", /Polar H10 연결됨/.test(await p.textContent("#btConnect")), await p.textContent("#btConnect"));
  const log1 = await L(); ok("android: BLE initialize→requestDevice→connect→startNotifications", ["BluetoothLe.initialize", "BluetoothLe.requestDevice", "BluetoothLe.connect", "BluetoothLe.startNotifications"].every((m) => log1.includes(m)));
  const svc = await p.evaluate(() => window.__nativeLog.find((x) => x[1] === "requestDevice")[2]);
  ok("android: requestDevice filtered by HR service 0x180D", JSON.stringify(svc).includes("0000180d-0000-1000-8000-00805f9b34fb"), JSON.stringify(svc));
  await p.screenshot({ path: path.join(OUT, "01-setup-watch-connected.png") });
  await p.click('[data-course="walk"]'); await p.click("#startBtn");
  await p.waitForTimeout(16000);
  const live = await p.evaluate(() => ({ spd: document.getElementById("speedNum").textContent, zone: document.getElementById("zoneBig").textContent, hr: document.getElementById("hrNum").textContent, wake: !document.getElementById("wakeBadge").hidden, gps: document.getElementById("gpsStatus").textContent }));
  ok("android: native GPS → live speed ≈ 6 km/h", Math.abs(parseFloat(live.spd) - 6) < 0.8, JSON.stringify(live));
  ok("android: zone shows 중강도", /중강도/.test(live.zone), live.zone);
  ok("android: live HR from BLE notifications", Number(live.hr) >= 118 && Number(live.hr) <= 126, live.hr);
  const log2 = await L(); ok("android: KeepAwake.keepAwake called on start", log2.includes("KeepAwake.keepAwake")); ok("android: wake badge shown", live.wake);
  const gopt = await p.evaluate(() => window.__nativeLog.find((x) => x[1] === "watchPosition")[2]);
  ok("android: watchPosition high accuracy, 1 s interval", gopt.enableHighAccuracy === true && gopt.interval === 1000, JSON.stringify(gopt));
  await p.screenshot({ path: path.join(OUT, "02-live-native-gps-hr.png") });
  await p.screenshot({ path: path.join(OUT, "02b-live-full.png"), fullPage: true });
  await p.click("#finishBtn"); await p.waitForTimeout(800);
  const log3 = await L();
  ok("android: GPS watch cleared on finish", log3.includes("Geolocation.clearWatch")); ok("android: KeepAwake.allowSleep on finish", log3.includes("KeepAwake.allowSleep"));
  ok("android: summary shown", await p.isVisible("#summary"));
  await p.screenshot({ path: path.join(OUT, "03-summary.png") });
  ok("android: no page errors", errs.length === 0, errs.join(" | ")); ok("android: no external requests", ext.length === 0, ext.join(" "));
  ok("android: service worker not registered in app", await p.evaluate(async () => !(await navigator.serviceWorker.getRegistrations()).length));
  await b.close(); srv.close();
  const pass = res.filter(Boolean).length; console.log(`\n${pass}/${res.length} passed`); process.exit(pass === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });

// node tests/native-sim.cjs — serves ../www and runs it in headless Chrome twice:
// (1) plain web/PWA mode (adapter must be a no-op), (2) simulated Capacitor Android (mock bridge).
const { chromium } = require("/tmp/pw/node_modules/playwright-core");
const http = require("http"), fs = require("fs"), path = require("path");
const WWW = path.join(__dirname, "..", "www"), OUT = path.join(__dirname, "..", "test-evidence"); fs.mkdirSync(OUT, { recursive: true });
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const srv = http.createServer((q, r) => { let f = path.join(WWW, decodeURIComponent(q.url.split("?")[0])); if (f.endsWith("/")) f += "index.html";
  if (!f.startsWith(WWW) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r); });
const dialogs = []; const res = []; const ok = (n, c, x = "") => (res.push(!!c), console.log(`${c ? "PASS" : "FAIL"} ${n}${x ? " — " + x : ""}`));
(async () => {
  await new Promise((r) => srv.listen(0, "127.0.0.1", r)); const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const mk = async (native) => {
    const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", serviceWorkers: native ? "allow" : "block" });
    if (native) await ctx.addInitScript({ path: path.join(__dirname, "mock-native-bridge.js") });
    const p = await ctx.newPage(), errs = [], ext = [];
    p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
    p.on("request", (r) => { if (!r.url().startsWith(BASE)) ext.push(r.url()); }); p.on("dialog", (d) => { dialogs.push(d.message()); d.accept(); });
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
  ok("android: Korean explanation shown before the Android 13 notification permission", dialogs.some((m) => /화면이 잠겨도 측정을 계속하려면/.test(m) && /어디에도 보내지 않아요/.test(m)), dialogs.join(" | "));
  { const lg = await L(); ok("android: location permission checked → notification permission → tracker foreground service started (after 시작 tap)",
      lg.indexOf("Geolocation.checkPermissions") < lg.indexOf("OncorunTracker.requestNotificationPermission") && lg.indexOf("OncorunTracker.requestNotificationPermission") < lg.indexOf("OncorunTracker.start") && !lg.includes("Geolocation.watchPosition"), lg.filter((x) => /Tracker|Geolocation/.test(x)).join(",")); }
  ok("android: live note '화면이 잠겨도 측정이 계속돼요' (no lock-mode / screen-on warning)", /화면이 잠겨도 측정이 계속돼요/.test(await p.textContent("#lockNote")) && !/주머니에 넣어도 돼요\./.test(await p.textContent("#lockNote")));
  const live = await p.evaluate(() => ({ spd: document.getElementById("speedNum").textContent, zone: document.getElementById("zoneBig").textContent, hr: document.getElementById("hrNum").textContent, wake: !document.getElementById("wakeBadge").hidden, gps: document.getElementById("gpsStatus").textContent }));
  ok("android: native GPS → live speed ≈ 6 km/h", Math.abs(parseFloat(live.spd) - 6) < 0.8, JSON.stringify(live));
  ok("android: zone shows 중강도", /중강도/.test(live.zone), live.zone);
  ok("android: live HR from BLE notifications", Number(live.hr) >= 118 && Number(live.hr) <= 126, live.hr);
  const log2 = await L(); ok("android: KeepAwake.keepAwake called on start", log2.includes("KeepAwake.keepAwake")); ok("android: wake badge shown", live.wake);
  const gopt = await p.evaluate(() => window.__nativeLog.find((x) => x[0] === "OncorunTracker" && x[1] === "start")[2]);
  ok("android: tracker started high accuracy, 1 s interval", gopt.highAccuracy === true && gopt.interval === 1000 && gopt.elapsedMs < 3000, JSON.stringify(gopt));
  // ---- screen locked for 20 s: WebView gets no live events; native keeps buffering; on resume the fixes are replayed in order
  const b0 = await p.evaluate(() => ({ d: __oncorun.G.dist, rej: __oncorun.G.rej }));
  await p.evaluate(() => { window.__mockLocked = true; }); await p.waitForTimeout(20000);
  const mid = await p.evaluate(() => __oncorun.G.dist);
  await p.evaluate(() => window.__mockUnlock()); await p.waitForTimeout(1500);
  const b1 = await p.evaluate(() => ({ d: __oncorun.G.dist, spd: speedNum.textContent, buf: window.__tracker.buf.length, gaps: __oncorun.G.gaps }));
  const exp = 6 / 3.6 * 21.5;
  ok("android: while locked no live fixes reach the page (simulated throttling)", Math.abs(mid - b0.d) < 8, `${Math.round(b0.d)} → ${Math.round(mid)} m`);
  ok("android: after unlock the buffered fixes are replayed → distance ≈ 20 s × 6 km/h, no gap, speed ≈ 6", Math.abs(b1.d - b0.d - exp) < 12 && b1.gaps === 0 && Math.abs(parseFloat(b1.spd) - 6) < 0.8, JSON.stringify({ added: Math.round(b1.d - b0.d), expected: Math.round(exp), ...b1 }));
  await p.click("#pauseBtn"); await p.waitForTimeout(300); await p.click("#pauseBtn"); await p.waitForTimeout(300);
  { const st = await p.evaluate(() => window.__tracker.status); ok("android: notification status follows 일시정지/계속 (setStatus)", st.some((x) => x.paused === true) && st[st.length - 1].paused === false && st[st.length - 1].elapsedMs > 30000, JSON.stringify(st.slice(-2))); }
  await p.screenshot({ path: path.join(OUT, "02-live-native-gps-hr.png") });
  await p.screenshot({ path: path.join(OUT, "02b-live-full.png"), fullPage: true });
  // ---- Android back button while measuring: opens the sheet, never ends the session
  const nH = () => p.evaluate(() => (JSON.parse(localStorage.getItem("oncorun.history.v1") || "[]")).length);
  ok("android: backButton listener registered via @capacitor/app", await p.evaluate(() => window.__mockBack()));
  await p.waitForTimeout(300);
  { const st = await p.evaluate(() => ({ sheet: !backSheet.hidden, live: !live.hidden, run: __oncorun.S.running, tr: !!window.__tracker.timer }));
    const lg = await L(); ok("android: back while measuring → '측정 중' sheet, session + TrackerService keep running, app not minimized/closed", st.sheet && st.live && st.run && st.tr && !lg.includes("App.minimizeApp") && !lg.includes("App.exitApp"), JSON.stringify(st)); }
  await p.screenshot({ path: path.join(OUT, "04-back-sheet-native.png") });
  await p.evaluate(() => window.__mockBack()); await p.waitForTimeout(300);
  ok("android: back again → sheet closes (계속하기), still measuring", await p.evaluate(() => backSheet.hidden && __oncorun.S.running && !!window.__tracker.timer));
  await p.click("#finishBtn"); await p.waitForTimeout(800);
  const log3 = await L();
  ok("android: tracker (foreground service) stopped on finish", log3.includes("OncorunTracker.stop") && !(await p.evaluate(() => window.__tracker.timer))); ok("android: KeepAwake.allowSleep on finish", log3.includes("KeepAwake.allowSleep"));
  ok("android: summary shown", await p.isVisible("#summary"));
  await p.screenshot({ path: path.join(OUT, "03-summary.png") });
  await p.evaluate(() => window.__mockBack()); await p.waitForTimeout(300);
  ok("android: back on the result screen → home (app stays open)", await p.isVisible("#setup") && !(await p.isVisible("#summary")) && !(await L()).includes("App.minimizeApp"));
  await p.evaluate(() => window.__mockBack()); await p.waitForTimeout(300);
  ok("android: back on home → App.minimizeApp (normal Android behaviour)", (await L()).includes("App.minimizeApp"));
  // new session → back → '기록 없이 홈으로': TrackerService stopped, nothing saved, distance reset
  const h1 = await nH(), stops0 = (await L()).filter((x) => x === "OncorunTracker.stop").length;
  await p.click("#startBtn"); await p.waitForTimeout(6000);
  ok("android: new session restarted the tracker", await p.evaluate(() => !!window.__tracker.timer));
  await p.evaluate(() => window.__mockBack()); await p.waitForTimeout(300); await p.click("#backDiscard"); await p.waitForTimeout(800);
  { const lg = await L(), st = await p.evaluate(() => ({ home: !setup.hidden, run: __oncorun.S.running, timer: window.__tracker.timer, dist: __oncorun.G.dist, gid: __oncorun.G.id }));
    ok("android: 기록 없이 홈으로 → TrackerService stopped, KeepAwake released, no record, distance reset", st.home && !st.run && !st.timer && st.gid === null && st.dist === 0 && lg.filter((x) => x === "OncorunTracker.stop").length > stops0 && lg.lastIndexOf("KeepAwake.allowSleep") > lg.lastIndexOf("OncorunTracker.start") && (await nH()) === h1, JSON.stringify(st)); }
  // 기록 저장하고 홈으로 (≥1 min) → saved, tracker stopped
  await p.click("#startBtn"); await p.waitForTimeout(800);
  await p.evaluate(() => { __oncorun.S.accMs += 25 * 60000; }); // pretend 25 min have passed (3.2 km → valid record)
  await p.evaluate(() => window.__mockBack()); await p.waitForTimeout(300); await p.click("#backSave"); await p.waitForTimeout(800);
  ok("android: 기록 저장하고 홈으로 → record saved, TrackerService stopped, home", await p.isVisible("#setup") && (await nH()) === h1 + 1 && await p.evaluate(() => !window.__tracker.timer && !__oncorun.S.running));
  ok("android: no page errors", errs.length === 0, errs.join(" | ")); ok("android: no external requests", ext.length === 0, ext.join(" "));
  ok("android: service worker not registered in app", await p.evaluate(async () => !(await navigator.serviceWorker.getRegistrations()).length));
  await b.close(); srv.close();
  const pass = res.filter(Boolean).length; console.log(`\n${pass}/${res.length} passed`); process.exit(pass === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });

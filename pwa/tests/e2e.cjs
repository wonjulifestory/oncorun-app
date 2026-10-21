// node tests/e2e.cjs [baseURL] — headless Chrome. Android-size 412x915@2x + iPhone 390x844@3x (iOS UA).
const { chromium } = require("/tmp/pw/node_modules/playwright-core");
const fs = require("fs"), vm = require("vm");
const BASE = process.argv[2] || "http://127.0.0.1:8765/";
const SHOT = __dirname + "/../screenshots/";
const res = []; const ok = (n, c, x = "") => (res.push(!!c), console.log(`${c ? "PASS" : "FAIL"} ${n}${x ? " — " + x : ""}`));
// course geometry (same file the app bundles)
const sb = { window: {} }; vm.runInNewContext(fs.readFileSync(__dirname + "/../courses.js", "utf8"), sb); const COURSES = sb.window.ONCORUN_COURSES;
const R = Math.PI / 180, hav = (a, b) => { const h = Math.sin((b[0] - a[0]) * R / 2) ** 2 + Math.cos(a[0] * R) * Math.cos(b[0] * R) * Math.sin((b[1] - a[1]) * R / 2) ** 2; return 2 * 6371000 * Math.asin(Math.sqrt(h)); };
function along(key, d) { const p = COURSES[key].path; let acc = 0;
  for (let i = 1; i < p.length; i++) { const L = hav(p[i - 1], p[i]); if (acc + L >= d) { const t = (d - acc) / L; return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t]; } acc += L; }
  return p[p.length - 1]; }
const lenOf = (key) => COURSES[key].path.reduce((s, q, i, a) => s + (i ? hav(a[i - 1], q) : 0), 0);
const UA_ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36";
const UA_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1";
const UA_KAKAO_IOS = UA_IOS + " KAKAOTALK 10.8.5";
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const errs = [], external = [];
  const watch = (p) => { p.on("console", (m) => m.type() === "error" && errs.push(m.text())); p.on("pageerror", (e) => errs.push(String(e)));
    p.on("request", (r) => { if (!r.url().startsWith(BASE)) external.push(r.url()); }); p.on("dialog", (d) => d.accept()); };
  const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR",
    geolocation: { latitude: COURSES.walk.path[0][0], longitude: COURSES.walk.path[0][1], accuracy: 8 }, permissions: ["geolocation"] });
  await ctx.addInitScript(() => { window.__wake = 0; window.__wakeRel = 0; const wl = { request: async () => { window.__wake++; const s = { released: false, type: "screen", addEventListener() {}, release: async () => { if (!s.released) { s.released = true; window.__wakeRel++; } } }; return s; } }; Object.defineProperty(navigator, "wakeLock", { value: wl, configurable: true }); });
  const p = await ctx.newPage(); watch(p);
  await p.clock.install({ time: new Date("2026-11-07T10:25:00+09:00") });
  await p.goto(BASE); await p.waitForLoadState("networkidle");
  ok("service worker registered & active", await p.evaluate(async () => !!(await navigator.serviceWorker.ready).active));
  const man = await p.evaluate(async () => (await fetch(document.querySelector("link[rel=manifest]").href)).json());
  ok("manifest loads", man.name === "온코런 운동강도" && man.short_name === "온코런" && man.theme_color === "#0d9488");
  const csp = await p.$eval('meta[http-equiv="Content-Security-Policy"]', (m) => m.content);
  ok("CSP meta present, no unsafe-*", /default-src 'self'/.test(csp) && !/unsafe/.test(csp));
  ok("only two courses (custom removed)", (await p.$$("[data-course]")).length === 2 && !(await p.$("#customBox")));
  ok("setup course preview drawn (walk)", await p.evaluate(() => !!document.querySelector("#mapPreview svg polyline.mRoute") && /걷기/.test(document.querySelector("#mapPreview svg").getAttribute("aria-label"))));
  await p.locator("#mapPreview").scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollTo(0, document.querySelector("[data-course]").getBoundingClientRect().top + scrollY - 70));
  await p.screenshot({ path: SHOT + "09-setup-course-preview-walk.png" }); await p.evaluate(() => window.scrollTo(0, 0));
  ok("compact talk-test card above 시작 button (full card still below)", await p.evaluate(() => { const m = document.querySelector(".talkMini"), s = startBtn; return !!m && !!(m.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING) && /중강도/.test(m.textContent) && !!document.querySelector("section.card.talk"); }));
  const a11y = await p.evaluate(() => { const h = (q) => [...document.querySelectorAll(q)].filter((n) => n.offsetParent).map((n) => Math.round(n.getBoundingClientRect().height));
    const rgb = getComputedStyle(document.querySelector(".top")).backgroundColor.match(/\d+/g).map(Number), L = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    const lum = 0.2126 * L(rgb[0]) + 0.7152 * L(rgb[1]) + 0.0722 * L(rgb[2]); return { gps: h("label.check"), sum: h("details.card > summary"), foot: h("footer a"), contrast: +(1.05 / (lum + 0.05)).toFixed(2) }; });
  ok("header contrast ≥4.5:1; GPS checkbox / fold-out headers / footer links ≥44px tall", a11y.contrast >= 4.5 && [...a11y.gps, ...a11y.sum, ...a11y.foot].every((x) => x >= 44) && a11y.sum.length >= 2 && a11y.foot.length >= 2, JSON.stringify(a11y));
  await p.evaluate(() => { const e = new Event("beforeinstallprompt", { cancelable: true }); e.prompt = () => { window.__prompted = true; }; e.userChoice = Promise.resolve({}); window.dispatchEvent(e); });
  ok("desktop: beforeinstallprompt → '앱 설치' bar", await p.isVisible("#installBar"));
  await p.click("#installBtnTop"); ok("'앱 설치' calls prompt()", await p.evaluate(() => window.__prompted === true));
  await p.click('[data-course="run"]'); await p.locator("#mapPreview").scrollIntoViewIfNeeded();
  ok("preview switches to run course with 반환점", await p.evaluate(() => /뛰기/.test(document.querySelector("#mapPreview svg").getAttribute("aria-label")) && /공식 코스/.test(document.querySelector("#mapPreview svg").getAttribute("aria-label")) && !!document.querySelector("#mapPreview svg image.mImg[href='img/course-run.jpg']") && /안산자락길 → 반환점 → 대우관 본관/.test(courseSteps.textContent) && !!document.querySelector("#mapPreview .mTurn")));
  await p.evaluate(() => window.scrollTo(0, document.querySelector("[data-course]").getBoundingClientRect().top + scrollY - 70));
  await p.screenshot({ path: SHOT + "10-setup-course-preview-run.png" });
  await p.click('[data-course="walk"]');
  await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: SHOT + "01-main-nowatch.png" });

  // ---- 등록번호(배번): optional, validated, saved locally
  await p.locator("#bib").scrollIntoViewIfNeeded();
  await p.fill("#bib", "12@34"); ok("bib: invalid characters → Korean error, not saved", await p.isVisible("#bibErr") && !(await p.evaluate(() => (JSON.parse(localStorage.getItem("oncorun.prefs.v1") || "{}").bib || ""))));
  await p.fill("#bib", " 1234 "); ok("bib: ' 1234 ' trimmed → saved as 1234 in oncorun.prefs.v1", !(await p.isVisible("#bibErr")) && await p.evaluate(() => JSON.parse(localStorage.getItem("oncorun.prefs.v1")).bib === "1234"));
  ok("bib: input ≥44px tall, numeric keypad, max 12", await p.evaluate(() => { const b = document.getElementById("bib"); return b.getBoundingClientRect().height >= 44 && b.inputMode === "numeric" && b.maxLength === 12; }));
  await p.reload(); await p.waitForLoadState("networkidle"); ok("bib persists after reload (editable)", (await p.inputValue("#bib")) === "1234");
  await p.evaluate(() => window.scrollTo(0, document.getElementById("bib").getBoundingClientRect().top + scrollY - 200)); await p.screenshot({ path: SHOT + "17-setup-bib.png" });
  await p.evaluate(() => window.scrollTo(0, 0));

  // ---- 워치 없음 · 걷기: move along the walk route
  let D = 0; const move = async (key, secs, kmh, stepS = 2) => { for (let t = 0; t < secs; t += stepS) { D += kmh / 3.6 * stepS; const [la, lo] = along(key, D);
      await ctx.setGeolocation({ latitude: la, longitude: lo, accuracy: 8 }); await p.clock.runFor(stepS * 1000); } };
  await p.click("#startBtn");
  ok("live screen + live map shown", await p.isVisible("#live") && await p.isVisible("#mapLive svg"));
  ok("web lock mode: '휴대폰을 잠그고 주머니에' notice, NO wake lock by default", /잠그고 주머니에/.test(await p.textContent("#lockNote")) && await p.isVisible("#lockNote") && (await p.evaluate(() => window.__wake)) === 0);
  await move("walk", 20, 6.0, 1);
  const live = await p.evaluate(() => ({ spd: speedNum.textContent, zone: zoneBig.textContent, t: timer.textContent }));
  ok("GPS live speed ≈6 km/h → 중강도", Math.abs(parseFloat(live.spd) - 6) < 0.6 && live.zone === "중강도", JSON.stringify(live));
  ok("timer runs", live.t === "00:20", live.t);
  ok("'지금 결승선이라면' band hidden in the first minutes", !(await p.isVisible("#bandCard")));
  await p.click("#pauseBtn"); await p.clock.runFor(10000); ok("pause freezes timer", (await p.textContent("#timer")) === "00:20"); await p.click("#pauseBtn");
  await move("walk", 700, 6.0, 2); // ≈1.2 km
  const wm = await p.evaluate(() => { const M = __oncorun.M; const a = document.querySelector("#mapLive .mAvatar"); return { prog: mapProg.textContent, along: M.prev, d: M.snap.d, vis: a.getAttribute("visibility"), ring: a.querySelector(".mRing").getAttribute("stroke"), icon: a.querySelector("image").getAttribute("href"), trail: document.querySelector("#mapLive .mDoneHi").getAttribute("points").split(" ").length, xy: M.view.avatarXY, off: !mapOff.hidden }; });
  const wPct = Math.round(D / lenOf("walk") * 100);
  ok("walk ~1.2km: avatar on route, progress text", wm.vis === "visible" && wm.d < 3 && Math.abs(wm.along - D) < 30 && new RegExp(`^${(D / lenOf("walk") * 3.2).toFixed(1)} / 3\\.2km · ${wPct}%$`).test(wm.prog), JSON.stringify(wm));
  ok("avatar = walker icon, ring = 중강도 green, trail drawn, no off-route hint", /avatar-walk/.test(wm.icon) && wm.ring === "#15803d" && wm.trail > 5 && !wm.off);
  ok("band shown after ~3 min / 300 m", await p.isVisible("#bandCard"));
  await p.locator("#speedCard").scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, document.querySelector("#speedCard").getBoundingClientRect().top - 8));
  await p.screenshot({ path: SHOT + "11-running-walk-map.png" });
  await p.click("#mapLive"); ok("tap map → enlarged", await p.evaluate(() => mapWrap.classList.contains("big")) && await p.isVisible("#mapClose"));
  await p.screenshot({ path: SHOT + "12-running-walk-map-enlarged.png" }); await p.click("#mapClose");
  ok("close enlarged map", !(await p.evaluate(() => mapWrap.classList.contains("big"))));
  // off-route: jump ~120 m east of route for a few fixes
  const [la0, lo0] = along("walk", D);
  for (let i = 0; i < 3; i++) { await ctx.setGeolocation({ latitude: la0, longitude: lo0 + 0.00135, accuracy: 8 }); await p.clock.runFor(2000); }
  { const st = await p.evaluate(() => ({ prev: __oncorun.M.prev, off: __oncorun.M.off, d: __oncorun.M.snap && __oncorun.M.snap.d, rej: __oncorun.G.rej, hid: mapOff.hidden }));
    ok("off-route (>60 m) hint shown, progress held", await p.isVisible("#mapOff") && Math.abs(st.prev - D) < 30, JSON.stringify({ ...st, D })); }
  await move("walk", 10, 6.0, 2); ok("back on route → hint hidden", !(await p.isVisible("#mapOff")));
  // ---- 절전 화면 (optional): wake lock only while on, black full screen, repaint ~every 3 s, tap to exit
  await p.click("#saverBtn"); await p.clock.runFor(200);
  const sv = await p.evaluate(() => ({ vis: !saver.hidden, bg: getComputedStyle(saver).backgroundColor, body: document.body.classList.contains("saverOn"), wake: window.__wake, sp: svSpeed.textContent, z: svZone.textContent, t: svTime.textContent, km: svKm.textContent, talk: svTalk.textContent, msg: svWake.textContent, main: getComputedStyle(document.querySelector("main")).display }));
  ok("절전 화면: black full screen with speed/zone/talk/time/km, wake lock requested, app hidden", sv.vis && sv.bg === "rgb(0, 0, 0)" && sv.body && sv.wake === 1 && /\d/.test(sv.sp) && /가벼운|중강도|고강도|멈춤/.test(sv.z) && /km/.test(sv.km) && sv.talk.length > 5 && /켜진 채/.test(sv.msg) && sv.main === "none", JSON.stringify(sv));
  const paints = await p.evaluate(async () => { let n = 0; const mo = new MutationObserver((m) => { n += m.length; }); mo.observe(saver, { subtree: true, childList: true, characterData: true }); window.__mo = mo; window.__n = () => n; return 0; });
  await move("walk", 12, 6.0, 1); const nPaint = await p.evaluate(() => { const n = window.__n(); window.__mo.disconnect(); return n; });
  ok("절전 화면 repaints ≤ every 3 s (12 s → ≤ 4 updates × 6 fields)", nPaint <= 24 && nPaint > 0, `${nPaint} mutations`);
  await p.screenshot({ path: SHOT + "18-saver-screen.png" });
  await p.click("#saver"); await p.clock.runFor(200);
  ok("tap → 절전 화면 closes, wake lock released (web default = lock mode)", !(await p.isVisible("#saver")) && (await p.evaluate(() => window.__wakeRel)) === 1 && await p.isVisible("#live"));
  await p.clock.runFor(32 * 60 * 1000 - (await p.evaluate(() => __oncorun.elapsed())) * 1000);
  await p.click("#finishBtn"); await p.clock.runFor(500);
  const sum = await p.evaluate(() => ({ zone: sumZone.textContent, pct: ringPct.textContent, eq: sumModEq.textContent, stats: stats.innerText, rem: sumRemain.textContent }));
  ok("walk 3.2km/32min → 6.0 km/h, 중강도, 32분, 21%", /중강도/.test(sum.zone) && sum.pct === "21%" && /환산 32분/.test(sum.eq) && /6\.0 km\/h/.test(sum.stats), JSON.stringify(sum));
  ok("summary shows 배번 1234 + course + time + intensity", (await p.textContent("#sumBibNum")) === "1234" && await p.isVisible("#sumBib") && /코스\n걷기/.test(sum.stats) && /32:00/.test(sum.stats), sum.stats.split("\n").slice(0, 4).join("/"));
  ok("ring labelled '이번 운동 = 주 150분 중 21%'", (await p.textContent("#ringCap")) === "이번 운동 = 주 150분 중 21%");
  ok("MET ≈4.6–4.7", /약 4\.[67] MET/.test(sum.stats));
  ok("remaining suggestion", /남은 118분 = 하루 30분씩 4일 더/.test(sum.rem), sum.rem);
  await p.screenshot({ path: SHOT + "03-summary-walk.png" });

  // ---- 워치 있음 · 달리기: run to near the turnaround
  await p.click("#againBtn"); await p.click('[data-mode="watch"]'); await p.click('[data-course="run"]');
  await p.fill("#age", "55"); await p.click("details.card summary"); await p.fill("#weight", "60");
  ok("HR range from age", /최대 심박수 약 165 · 중강도 106~125/.test(await p.textContent("#hrRange")));
  await p.screenshot({ path: SHOT + "04-setup-watch-run.png", fullPage: true });
  await ctx.setGeolocation({ latitude: COURSES.run.path[0][0], longitude: COURSES.run.path[0][1], accuracy: 8 });
  await p.click("#startBtn"); D = 0;
  const turnAlong = (() => { const P = COURSES.run.path, t = COURSES.run.turn; let acc = 0, best = [1e9, 0]; for (let i = 0; i < P.length; i++) { if (i) acc += hav(P[i - 1], P[i]); const d = hav(P[i], t); if (d < best[0]) best = [d, acc]; } return best[1]; })();
  await move("run", Math.round((turnAlong - 12) / (8 / 3.6) / 3) * 3, 8.0, 3); // just before the 반환점
  await p.fill("#hrManual", "135"); await p.click("#hrSave");
  const rm = await p.evaluate(() => { const M = __oncorun.M, a = document.querySelector("#mapLive .mAvatar"); return { prog: mapProg.textContent, along: M.prev, len: M.view.course.len, d: M.snap.d, icon: a.querySelector("image").getAttribute("href"), ring: a.querySelector(".mRing").getAttribute("stroke"), spd: speedNum.textContent, zone: zoneBig.textContent, hz: hrZone.textContent, xy: M.view.avatarXY }; });
  const tp = COURSES.run.img.turnPx, rPct = Math.round(D / lenOf("run") * 100);
  const turn = COURSES.run.turn, here = along("run", D);
  ok("run at 반환점: avatar on the official map's 반환점 icon, progress %", Math.abs(rm.along - D) < 40 && Math.abs(parseInt(rm.prog.split("· ")[1]) - rPct) <= 1 && hav(here, turn) < 40 && Math.hypot(rm.xy[0] - tp[0], rm.xy[1] - tp[1]) < 30, JSON.stringify({ ...rm, toTurn: Math.round(hav(here, turn)), D: Math.round(D) }));
  ok("runner icon, ring 고강도 orange; 8 km/h 고강도; HR 135 → 고강도 82%", /avatar-run/.test(rm.icon) && rm.ring === "#c2410c" && rm.zone === "고강도" && /고강도 · 82%/.test(rm.hz));
  await p.evaluate(() => window.scrollBy(0, document.querySelector("#speedCard").getBoundingClientRect().top - 8));
  await p.screenshot({ path: SHOT + "13-running-run-map-turnaround.png" });
  await move("run", 240, 8.0, 3); // past the turnaround, on the way back (manual HR stays fresh < 5 min)
  const back = await p.evaluate(() => __oncorun.M.prev);
  ok("after 반환점 progress keeps increasing (out-and-back snapping)", Math.abs(back - D) < 40 && back > rm.along, `${Math.round(back)} vs ${Math.round(D)}`);
  await p.fill("#hrManual", "999"); await p.click("#hrSave"); { const hn = await p.textContent("#hrNum"); ok("HR validation rejects 999", hn === "135", hn); }
  await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: SHOT + "05-running-watch-run.png" });
  await p.clock.runFor(38 * 60 * 1000 - (await p.evaluate(() => __oncorun.elapsed())) * 1000);
  await p.click("#finishBtn"); await p.clock.runFor(500);
  const s2 = await p.evaluate(() => ({ zone: sumZone.textContent, pct: ringPct.textContent, eq: sumModEq.textContent, stats: stats.innerText, rem: sumRemain.textContent }));
  ok("run 5km/38min → 7.9 km/h, ~8.1 MET, 고강도, 76분, 51%", /고강도/.test(s2.zone) && s2.pct === "51%" && /환산 76분/.test(s2.eq) && /7\.9 km\/h/.test(s2.stats) && /8\.1 MET/.test(s2.stats), JSON.stringify(s2));
  ok("kcal estimate ≈310", /약 31\d kcal/.test(s2.stats));
  ok("week total → 하루 30분씩 2일 더", /남은 42분 = 하루 30분씩 2일 더/.test(s2.rem), s2.rem);
  await p.screenshot({ path: SHOT + "06-summary-run-watch.png" });
  const store = await p.evaluate(() => JSON.stringify(Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]))));
  ok("no coordinates in localStorage (history/prefs/active)", !/37\.5\d{2}|126\.9\d{2}|"lat"|"lng"|trail/.test(store));
  ok("in-memory trail cleared after finish", await p.evaluate(() => __oncorun.M.trail.length === 0));
  ok("history saved (2 sessions)", await p.evaluate(() => JSON.parse(localStorage.getItem("oncorun.history.v1")).length === 2));
  ok("history entries carry 배번 (stored + shown)", await p.evaluate(() => JSON.parse(localStorage.getItem("oncorun.history.v1")).every((h) => h.bib === "1234")) && /배번 1234/.test(await p.textContent("#histList")));
  await p.locator("#histH").scrollIntoViewIfNeeded(); await p.click("#privacyCard summary"); await p.screenshot({ path: SHOT + "07-history-privacy.png" }); await p.click("#privacyCard summary");
  await p.evaluate(() => { const h = JSON.parse(localStorage.getItem("oncorun.history.v1")); h[0].label = '<img src=x onerror="window.__pwn=1">'; localStorage.setItem("oncorun.history.v1", JSON.stringify(h)); });
  await p.reload(); await p.clock.runFor(500);
  ok("stored HTML rendered as text, not executed", !(await p.evaluate(() => window.__pwn)) && /<img src=x/.test(await p.textContent("#histList")));
  await ctx.setOffline(true); await p.reload(); ok("offline reload works (SW cache incl. map/courses)", await p.isVisible("#startBtn") && await p.evaluate(() => !!document.querySelector("#mapPreview svg"))); await ctx.setOffline(false);
  await p.click("#privacyCard summary"); await p.click("#clearAll"); await p.waitForLoadState("load");
  ok("기록 모두 지우기 clears storage (incl. 배번)", await p.evaluate(() => localStorage.getItem("oncorun.history.v1") === null && !/1234/.test(localStorage.getItem("oncorun.prefs.v1") || "")) && (await p.inputValue("#bib")) === "");

  // ---- GPS denied → map without avatar
  const c2 = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, locale: "ko-KR", permissions: [] });
  const p2 = await c2.newPage(); watch(p2); await p2.goto(BASE); await p2.click("#startBtn"); await p2.waitForTimeout(2500);
  ok("GPS denied → timer-only + map shown without avatar", /권한이 없어 시간만/.test(await p2.textContent("#gpsStatus")) && await p2.isVisible("#mapLive svg") && (await p2.getAttribute("#mapLive .mAvatar", "visibility")) === "hidden" && /코스만/.test(await p2.textContent("#mapProg")));
  await p2.screenshot({ path: SHOT + "08-running-gps-denied.png" });
  await p2.click("#finishBtn"); await p2.waitForTimeout(300);
  ok("too-short finish (<1 min) → '기록이 너무 짧아요', not saved / not counted", /기록이 너무 짧아요/.test(await p2.textContent("#sumZone")) && (await p2.textContent("#ringPct")) === "0%" && await p2.evaluate(() => !(JSON.parse(localStorage.getItem("oncorun.history.v1") || "[]")).length) && /이번 주 0분/.test(await p2.textContent("#sumRemain")));
  await p2.screenshot({ path: SHOT + "15-summary-too-short.png" });
  // ---- 10 min "run" of 5 km = 30 km/h → too fast to be real
  const c2b = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, locale: "ko-KR", permissions: [] });
  const p2b = await c2b.newPage(); watch(p2b); await p2b.clock.install({ time: new Date("2026-11-07T10:25:00+09:00") }); await p2b.goto(BASE);
  await p2b.click('[data-course="run"]'); await p2b.click("#startBtn"); await p2b.clock.runFor(10 * 60 * 1000); await p2b.click("#finishBtn"); await p2b.clock.runFor(300);
  ok("run 5km in 10 min (30 km/h > 25) → too short, not counted", /기록이 너무 짧아요/.test(await p2b.textContent("#sumZone")) && await p2b.evaluate(() => !(JSON.parse(localStorage.getItem("oncorun.history.v1") || "[]")).length));
  // HR keeps only a running average (no per-reading list) in the active-session store
  await p2b.click("#againBtn"); await p2b.click('[data-mode="watch"]'); await p2b.click("#startBtn"); await p2b.clock.runFor(2000);
  for (const v of [120, 130, 140]) { await p2b.fill("#hrManual", String(v)); await p2b.click("#hrSave"); await p2b.clock.runFor(5000); }
  const act = await p2b.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /active/.test(k)))));
  ok("HR stored as running average only (sum/n, no sample list)", act.hrN === 3 && act.hrSum === 390 && !("hrSamples" in act) && !/\[1[234]0/.test(JSON.stringify(act)), JSON.stringify({ hrSum: act.hrSum, hrN: act.hrN }));
  await c2b.close();

  // ---- Android (Chrome UA): Play Store placeholder instead of PWA install
  const c3 = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", userAgent: UA_ANDROID });
  const p3 = await c3.newPage(); watch(p3); await p3.goto(BASE);
  await p3.evaluate(() => { const e = new Event("beforeinstallprompt", { cancelable: true }); e.prompt = () => {}; window.dispatchEvent(e); });
  ok("Android: '플레이스토어' bar shown, link disabled until config URL set, no PWA install bar", await p3.isVisible("#playBar") && (await p3.getAttribute("#playLink", "aria-disabled")) === "true" && !(await p3.isVisible("#installBar")) && !(await p3.isVisible("#iosGuide")));
  await p3.screenshot({ path: SHOT + "14-android-playstore-hint.png" });

  // ---- Android native app (Capacitor WebView UA "; wv" + OncorunNative flag): no browser banners
  const c6 = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR",
    userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0.0.0 Mobile Safari/537.36" });
  await c6.addInitScript(() => { window.OncorunNative = { isNative: true, platform: "android", version: "1", backgroundGps: true }; });
  const p6 = await c6.newPage(); watch(p6); await p6.goto(BASE); await p6.waitForTimeout(300);
  ok("Android native app (wv UA + OncorunNative.isNative): no '크롬에서 열어 주세요' / '플레이스토어' / install / iOS banners", !(await p6.isVisible("#inAppBar")) && !(await p6.isVisible("#playBar")) && !(await p6.isVisible("#installBar")) && !(await p6.isVisible("#iosGuide")) && await p6.isVisible("#startBtn"));
  await p6.screenshot({ path: SHOT + "16-android-native-start.png" });
  await p6.click("#startBtn"); await p6.waitForTimeout(300);
  ok("Android app: '화면이 잠겨도 측정이 계속돼요' (no lock-mode explanation)", /화면이 잠겨도 측정이 계속돼요/.test(await p6.textContent("#lockNote")) && !/주머니에 넣어도 돼요/.test(await p6.textContent("#lockNote")));
  await c6.close();
  const c7 = await b.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, locale: "ko-KR", userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0.0.0 Mobile Safari/537.36" });
  const p7 = await c7.newPage(); watch(p7); await p7.goto(BASE); await p7.waitForTimeout(300);
  ok("plain Android WebView (no native flag) still gets the 'open in Chrome' hint", await p7.isVisible("#inAppBar")); await c7.close();

  // ---- iPhone Safari (iOS UA, 390x844@3x)
  const c4 = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: "ko-KR", userAgent: UA_IOS,
    geolocation: { latitude: COURSES.walk.path[0][0], longitude: COURSES.walk.path[0][1], accuracy: 8 }, permissions: ["geolocation"] });
  await c4.addInitScript(() => { try { delete Navigator.prototype.wakeLock; } catch {} window.__wakeAsked = 0; });
  const p4 = await c4.newPage(); watch(p4); await p4.clock.install({ time: new Date("2026-11-07T10:25:00+09:00") }); await p4.goto(BASE);
  ok("iOS Safari: 홈 화면 추가 guide shown; no Play/in-app bars", await p4.isVisible("#iosGuide") && !(await p4.isVisible("#playBar")) && !(await p4.isVisible("#inAppBar")));
  await p4.screenshot({ path: SHOT + "20-iphone-setup-guide.png" });
  await p4.locator("#iosGuide").evaluate((n) => window.scrollTo(0, n.getBoundingClientRect().bottom + scrollY - 60)); await p4.screenshot({ path: SHOT + "21-iphone-setup-course.png" });
  await p4.click("#startBtn"); D = 0;
  const move4 = async (secs, kmh, st) => { for (let t = 0; t < secs; t += st) { D += kmh / 3.6 * st; const [la, lo] = along("walk", D); await c4.setGeolocation({ latitude: la, longitude: lo, accuracy: 8 }); await p4.clock.runFor(st * 1000); } };
  await move4(400, 5.8, 2);
  ok("iOS lock mode: '잠그고 주머니에 넣어도 돼요' + '🏁 완주' reminder + map avatar", await p4.isVisible("#lockNote") && /잠그고 주머니에 넣어도 돼요/.test(await p4.textContent("#lockNote")) && /완주/.test(await p4.textContent("#lockNote")) && (await p4.getAttribute("#mapLive .mAvatar", "visibility")) === "visible");
  await p4.screenshot({ path: SHOT + "22-iphone-running.png" });
  await p4.evaluate(() => window.scrollBy(0, document.querySelector("#lockNote").getBoundingClientRect().top - 8)); await p4.screenshot({ path: SHOT + "23-iphone-running-map.png" });
  await p4.evaluate(() => window.scrollTo(0, 0)); await p4.screenshot({ path: SHOT + "25-iphone-lock-mode-start.png" });
  // simulate ~6 min with the screen locked: no timers, no GPS; then unlock and get a fix ~580 m further on
  const before = await p4.evaluate(() => ({ e: __oncorun.elapsed(), d: __oncorun.G.dist }));
  await p4.clock.setSystemTime(new Date(await p4.evaluate(() => Date.now()) + 6 * 60000)); D += 5.8 / 3.6 * 360;
  await p4.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await p4.clock.runFor(1000);
  { const [la, lo] = along("walk", D); await c4.setGeolocation({ latitude: la, longitude: lo, accuracy: 8 }); } await p4.clock.runFor(2000);
  const after = await p4.evaluate(() => ({ e: __oncorun.elapsed(), d: __oncorun.G.dist, gaps: __oncorun.G.gaps, note: gapText.textContent, vis: !gapNote.hidden }));
  ok("unlock after ~6 min: gentle note '약 6분 … 전체 시간으로 강도를 계산해요' + 완주 reminder", after.vis && /약 6분/.test(after.note) && /전체 시간으로 강도를 계산해요/.test(after.note) && /완주/.test(await p4.textContent("#gapNote")), after.note);
  ok("elapsed time is wall-clock across the lock (+6 min)", Math.abs(after.e - before.e - 363) < 5, `${Math.round(before.e)} → ${Math.round(after.e)} s`);
  ok("lock gap: no straight-line distance added (anchor restarted)", after.gaps >= 1 && after.d - before.d < 15, `${Math.round(before.d)} → ${Math.round(after.d)} m`);
  await p4.evaluate(() => window.scrollTo(0, 0)); await p4.screenshot({ path: SHOT + "26-iphone-return-from-lock.png" });
  await p4.clock.runFor(32 * 60 * 1000 - (await p4.evaluate(() => __oncorun.elapsed())) * 1000);
  await p4.click("#finishBtn"); await p4.clock.runFor(500);
  const s4 = await p4.evaluate(() => ({ zone: sumZone.textContent, pct: ringPct.textContent, stats: stats.innerText, lock: !sumLock.hidden }));
  ok("iOS result after lock = official 3.2 km / 32:00 → 6.0 km/h 중강도 21%; GPS distance labelled '잠금 중 제외'", /중강도/.test(s4.zone) && s4.pct === "21%" && /6\.0 km\/h/.test(s4.stats) && s4.lock && (!/GPS/.test(s4.stats) || /잠금 중 제외/.test(s4.stats)), JSON.stringify(s4));
  await p4.screenshot({ path: SHOT + "27-iphone-lock-result.png" });
  await p4.click("#againBtn"); await p4.click("#startBtn"); await p4.clock.runFor(500);
  await p4.click("#saverBtn"); await p4.clock.runFor(300);
  ok("iOS without Wake Lock: 절전 화면 says auto-lock may turn it off", await p4.isVisible("#saver") && /자동 잠금으로 화면이 꺼질 수 있어요/.test(await p4.textContent("#svWake")));
  await p4.screenshot({ path: SHOT + "28-iphone-saver-no-wakelock.png" }); await p4.click("#saver");
  await p4.click("#cancelBtn"); await p4.clock.runFor(300);
  const safe = await p4.evaluate(() => getComputedStyle(document.querySelector(".top")).paddingTop);
  ok("status-bar meta black-translucent + safe-area padding", (await p4.getAttribute('meta[name="apple-mobile-web-app-status-bar-style"]', "content")) === "black-translucent" && !!safe);

  // ---- KakaoTalk in-app (iOS)
  const c5 = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, locale: "ko-KR", userAgent: UA_KAKAO_IOS });
  const p5 = await c5.newPage(); watch(p5); await p5.goto(BASE);
  ok("KakaoTalk in-app: 'Safari에서 열어 주세요' + 'Safari로 열기' button, iOS guide hidden", await p5.isVisible("#inAppBar") && /Safari에서/.test(await p5.textContent("#inAppTitle")) && await p5.isVisible("#openExternal") && !(await p5.isVisible("#iosGuide")));
  await p5.screenshot({ path: SHOT + "24-iphone-kakaotalk-inapp.png" });

  ok("no console/page errors", errs.length === 0, errs.join(" | "));
  ok("no external network requests", external.length === 0, external.join(", "));
  await b.close();
  console.log(`\n${res.filter(Boolean).length}/${res.length} passed`); process.exit(res.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });

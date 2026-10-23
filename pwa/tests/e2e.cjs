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
  ok("manifest loads", man.name === "온코런 2026" && man.short_name === "온코런 2026" && man.theme_color === "#00215D");
  const csp = await p.$eval('meta[http-equiv="Content-Security-Policy"]', (m) => m.content);
  ok("CSP meta present, no unsafe-*", /default-src 'self'/.test(csp) && !/unsafe/.test(csp));
  ok("only two courses (custom removed)", (await p.$$("[data-course]")).length === 2 && !(await p.$("#customBox")));
  ok("setup course preview drawn (walk)", await p.evaluate(() => !!document.querySelector("#mapPreview svg polyline.mRoute") && /걷기/.test(document.querySelector("#mapPreview svg").getAttribute("aria-label"))));
  await p.locator("#mapPreview").scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollTo(0, document.querySelector("[data-course]").getBoundingClientRect().top + scrollY - 70));
  await p.screenshot({ path: SHOT + "09-setup-course-preview-walk.png" }); await p.evaluate(() => window.scrollTo(0, 0));
  ok("v20: 운동 설정 tab holds the talk-test card (full card in the 도움말 sheet)", await p.evaluate(() => !!document.querySelector("#exercise .talkMini") && !!document.querySelector("#helpSheet section.talk") && /중강도/.test(document.querySelector("#exercise .talkMini").textContent)));
  await p.click('#tabBar [data-tab="settings"]');
  const a11y = await p.evaluate(() => { const h = (q) => [...document.querySelectorAll(q)].filter((n) => n.offsetParent).map((n) => Math.round(n.getBoundingClientRect().height));
    const rgb = getComputedStyle(document.querySelector(".top")).backgroundColor.match(/\d+/g).map(Number), L = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    const lum = 0.2126 * L(rgb[0]) + 0.7152 * L(rgb[1]) + 0.0722 * L(rgb[2]); return { gps: h("label.check"), sum: h("details.card > summary"), foot: h("footer a"), contrast: +(1.05 / (lum + 0.05)).toFixed(2) }; });
  ok("header contrast ≥4.5:1; 설정 tab: fold-out headers / footer links ≥44px tall", a11y.contrast >= 4.5 && [...a11y.sum, ...a11y.foot].every((x) => x >= 44) && a11y.sum.length >= 2 && a11y.foot.length >= 2, JSON.stringify(a11y));
  await p.click('#tabBar [data-tab="setup"]');
  { // v19 clean UI: app bar, tab bar, tiles, no paragraphs on the home screen, tap targets ≥44px
    const ui = await p.evaluate(() => { const vis = (n) => !!n.offsetParent || getComputedStyle(n).position === "fixed";
      const btns = [...document.querySelectorAll("#setup button, #setup input, #tabBar button, #helpBtn, .switch")].filter(vis).map((n) => { const r = (n.type === "checkbox" ? n.closest("label") : n).getBoundingClientRect(); return [n.id || n.className || n.dataset.course || n.dataset.mode, Math.round(r.height), Math.round(r.width)]; });
      const longP = [...document.querySelectorAll("#setup p, #setup li, #setup span")].filter(vis).map((n) => n.textContent.trim()).filter((t) => t.length > 90 && !/워치\(애플워치/.test(t));
      const top = getComputedStyle(document.querySelector(".appTop")), tb = document.getElementById("tabBar").getBoundingClientRect();
      return { btns, longP, sticky: top.position, tabs: !tabBar.hidden && Math.round(tb.bottom) === innerHeight, tiles: document.querySelectorAll(".tile svg").length, font: getComputedStyle(document.body).fontFamily }; });
    ok("v19: sticky top app bar + bottom tab bar (홈/기록/설정), course tiles with inline SVG icons, system font", ui.sticky === "sticky" && ui.tabs && ui.tiles === 2 && /apple-system|system-ui/.test(ui.font), JSON.stringify({ s: ui.sticky, t: ui.tabs, n: ui.tiles }));
    ok("v19: home has no paragraphs (every visible text ≤ 90 chars, except the required watch notice)", ui.longP.length === 0, JSON.stringify(ui.longP));
    ok("v19: every home control is ≥44px tall", ui.btns.every((b) => b[1] >= 44), JSON.stringify(ui.btns.filter((b) => b[1] < 44)));
    await p.click('#tabBar [data-tab="records"]');
    ok("v19: 기록 tab shows week total + history, tab marked current", await p.isVisible("#histList") && await p.isVisible("#weekMin") && !(await p.isVisible("#setup")) && (await p.getAttribute('#tabBar [data-tab="records"]', "aria-current")) === "page");
    ok("v19: back from 기록 tab → 홈 (handled)", await p.evaluate(() => __oncorun.backAction() === true && !setup.hidden));
    await p.click("#helpBtn");
    ok("v19: '?' opens the 도움말 bottom sheet (dialog) with talk test / 화면 꺼짐 / 설치 / FAQ", await p.isVisible("#helpSheet") && (await p.getAttribute("#helpPanel", "role")) === "dialog" && await p.isVisible("#help-talk") && /화면이 꺼지면/.test(await p.textContent("#helpBody")) && /홈 화면에 추가/.test(await p.textContent("#helpBody")));
    await p.keyboard.press("Escape"); ok("v19: Escape closes the help sheet", !(await p.isVisible("#helpSheet")));
    await p.click('#tabBar [data-tab="exercise"]'); await p.click(".talkMini"); ok("v19: talk-test chip → help sheet at the talk section", await p.isVisible("#helpSheet") && await p.evaluate(() => { const b = helpBody.getBoundingClientRect(), t = document.getElementById("help-talk").getBoundingClientRect(); return t.top >= b.top - 2 && t.top < b.top + 60; }));
    ok("v19: back closes the help sheet first", await p.evaluate(() => __oncorun.backAction() === true && helpSheet.hidden));
    await p.click('#tabBar [data-tab="setup"]');
    const v20 = await p.evaluate(() => ({ tabs: [...document.querySelectorAll("#tabBar .tab")].map((t) => t.textContent.trim()), home: ["androidGuide", "iosGuide", "mapCard", "exSummary", "startBtn"].every((id) => !!document.querySelector("#setup #" + id)),
      ex: ["watchPanel", "age", "weight", "bib", "useGps", "targetCard"].every((id) => !!document.querySelector("#exercise #" + id)) && !!document.querySelector('#exercise [data-mode="watch"]'), sum: exSumText.textContent,
      fold: startBtn.getBoundingClientRect().bottom <= tabBar.getBoundingClientRect().top }));
    ok("v20: 4 tabs 홈 / 운동 설정 / 기록 / 설정; home = tiles · map · summary row · ▶ 시작 (above the tab bar, no scrolling); watch/profile/GPS/target live in 운동 설정", v20.tabs.join("|") === "홈|운동 설정|기록|설정" && v20.home && v20.ex && v20.fold && /목표 30~43분 · 📱 휴대폰만 · 배번 없음/.test(v20.sum), JSON.stringify(v20));
    await p.click("#exSummary"); ok("v20: summary row '목표 … ›' opens 운동 설정", await p.isVisible("#exercise") && !(await p.isVisible("#setup")) && (await p.getAttribute('#tabBar [data-tab="exercise"]', "aria-current")) === "page");
    ok("v20: back from 운동 설정 → 홈", await p.evaluate(() => __oncorun.backAction() === true && !setup.hidden));
  }
  await p.evaluate(() => { const e = new Event("beforeinstallprompt", { cancelable: true }); e.prompt = () => { window.__prompted = true; }; e.userChoice = Promise.resolve({}); window.dispatchEvent(e); });
  ok("desktop: beforeinstallprompt → '앱 설치' bar", await p.isVisible("#installBar"));
  await p.click("#installBtnTop"); ok("'앱 설치' calls prompt()", await p.evaluate(() => window.__prompted === true));
  await p.click('[data-course="run"]'); await p.locator("#mapPreview").scrollIntoViewIfNeeded();
  ok("preview switches to run course with 반환점", await p.evaluate(() => /뛰기/.test(document.querySelector("#mapPreview svg").getAttribute("aria-label")) && /공식 코스/.test(document.querySelector("#mapPreview svg").getAttribute("aria-label")) && !!document.querySelector("#mapPreview svg image.mImg[href='img/course-run.jpg']") && /안산자락길 → 반환점 → 대우관 본관/.test(courseSteps.textContent) && !!document.querySelector("#mapPreview .mTurn")));
  await p.evaluate(() => window.scrollTo(0, document.querySelector("[data-course]").getBoundingClientRect().top + scrollY - 70));
  await p.screenshot({ path: SHOT + "10-setup-course-preview-run.png" });
  await p.click('[data-course="walk"]');
  await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: SHOT + "01-main-nowatch.png" });

  ok("no 배번 → preview avatar wears a grey '배번' placeholder bib, card chip '미리보기'", await p.evaluate(() => { const a = document.querySelector("#mapPreview .mAvatar"), g = a.querySelector(".mBib.ph .mBibNum"); return a.getAttribute("visibility") === "visible" && !!g && g.textContent === "배번" && !a.classList.contains("hasBib") && mapChip.textContent === "미리보기"; }));
  // ---- 등록번호(배번): optional, validated, saved locally
  await p.click('#tabBar [data-tab="exercise"]'); await p.locator("#bib").scrollIntoViewIfNeeded();
  await p.fill("#bib", "12@34"); ok("bib: invalid characters → Korean error, not saved", await p.isVisible("#bibErr") && !(await p.evaluate(() => (JSON.parse(localStorage.getItem("oncorun.prefs.v1") || "{}").bib || ""))));
  await p.fill("#bib", " 1234 "); ok("bib: ' 1234 ' trimmed → saved as 1234 in oncorun.prefs.v1", !(await p.isVisible("#bibErr")) && await p.evaluate(() => JSON.parse(localStorage.getItem("oncorun.prefs.v1")).bib === "1234"));
  ok("bib: input ≥44px tall, numeric keypad, max 12", await p.evaluate(() => { const b = document.getElementById("bib"); return b.getBoundingClientRect().height >= 44 && b.inputMode === "numeric" && b.maxLength === 12; }));
  ok("배번 entered → the preview avatar wears my bib (1234)", await p.evaluate(() => { const a = document.querySelector("#mapPreview .mAvatar"), t = a.querySelector(".mBib .mBibNum"); return a.getAttribute("visibility") === "visible" && !!t && t.textContent === "1234" && a.classList.contains("hasBib"); }));
  ok("v20: 배번 typed in 운동 설정 → home summary row says '배번 1234'", /배번 1234/.test(await p.textContent("#exSumText")));
  { const avs = (sel) => p.evaluate((sel) => { const sv = document.querySelector(sel + " svg"); return { cls: ["A", "B", "C"].filter((t) => sv.classList.contains("av" + t)).join(""), disc: getComputedStyle(sv.querySelector(".mDisc")).fill, dash: getComputedStyle(sv.querySelector(".mDoneHi")).stroke,
      pill: getComputedStyle(sv.querySelector(".mKmPill")).stroke, checked: [...document.querySelectorAll("[data-avatar]")].filter((b) => b.getAttribute("aria-checked") === "true").map((b) => b.getAttribute("aria-label")).join(),
      saved: JSON.parse(localStorage.getItem("oncorun.prefs.v1") || "{}").avatar, sz: [...document.querySelectorAll(".sw")].every((b) => { const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; }) }; }, sel);
    const d0 = await avs("#mapPreview");
    ok("v21: 운동 설정 '아바타 색' — 3 round swatches 노랑/라임/코랄 (≥44px, radio), 노랑 by default", await p.isVisible("#exercise .swatches") && d0.cls === "A" && d0.checked === "노랑" && d0.sz && (await p.getAttribute(".swatches", "role")) === "radiogroup", JSON.stringify(d0));
    await p.click('[data-avatar="B"]'); const d1 = await avs("#mapPreview");
    ok("v21: pick 라임 → saved on this phone only, home avatar/bib disc + dashed trail switch to #B5F23D instantly", d1.cls === "B" && d1.checked === "라임" && d1.saved === "B" && d1.disc === "rgb(181, 242, 61)" && d1.dash === "rgb(181, 242, 61)" && d1.pill === "rgb(0, 33, 93)", JSON.stringify(d1));
    await p.reload(); await p.waitForLoadState("networkidle"); const d2 = await avs("#mapPreview");
    ok("v21: avatar colour persists after reload", d2.cls === "B" && d2.checked === "라임", JSON.stringify(d2));
    await p.click('#tabBar [data-tab="exercise"]'); await p.click('[data-avatar="A"]'); ok("v21: back to 노랑", (await avs("#mapPreview")).cls === "A"); }
  await p.reload(); await p.waitForLoadState("networkidle"); ok("bib persists after reload (editable)", (await p.inputValue("#bib")) === "1234");
  await p.click('#tabBar [data-tab="exercise"]'); await p.evaluate(() => window.scrollTo(0, document.getElementById("bib").getBoundingClientRect().top + scrollY - 200)); await p.screenshot({ path: SHOT + "17-setup-bib.png" });
  await p.click('#tabBar [data-tab="setup"]'); await p.evaluate(() => window.scrollTo(0, 0));

  // ---- 워치 없음 · 걷기: move along the walk route
  let D = 0; const move = async (key, secs, kmh, stepS = 2) => { for (let t = 0; t < secs; t += stepS) { D += kmh / 3.6 * stepS; const [la, lo] = along(key, D);
      await ctx.setGeolocation({ latitude: la, longitude: lo, accuracy: 8 }); await p.clock.runFor(stepS * 1000); } };
  await p.click("#startBtn");
  ok("live screen + live map shown", await p.isVisible("#live") && await p.isVisible("#mapLive svg"));
  ok("web lock mode: '휴대폰을 잠그고 주머니에' notice, NO wake lock by default", /잠그고 주머니에/.test(await p.textContent("#lockNote")) && await p.isVisible("#lockNote") && (await p.evaluate(() => window.__wake)) === 0);
  await move("walk", 20, 6.0, 1);
  const lk = () => p.evaluate(() => { const sv = document.querySelector("#mapLive svg"); return { km: sv.querySelector(".mKmTxt").textContent, v: sv.querySelector(".mKm").getAttribute("visibility"), est: sv.querySelector(".mKm").classList.contains("est"), g: (__oncorun.G.dist / 1000).toFixed(1) + "km", len: sv.querySelector(".mDoneHi").getTotalLength(), dash: sv.querySelector(".mDoneHi").getAttribute("stroke-dasharray") }; });
  const l1 = await lk();
  const live = await p.evaluate(() => ({ spd: speedNum.textContent, zone: zoneBig.textContent, t: timer.textContent }));
  ok("GPS live speed ≈6 km/h → 중강도", Math.abs(parseFloat(live.spd) - 6) < 0.6 && live.zone === "중강도", JSON.stringify(live));
  ok("timer runs", live.t === "00:20", live.t);
  ok("'지금 결승선이라면' band hidden in the first minutes", !(await p.isVisible("#bandCard")));
  await p.click("#pauseBtn"); await p.clock.runFor(10000); ok("pause freezes timer", (await p.textContent("#timer")) === "00:20"); await p.click("#pauseBtn");
  const pxA = await p.evaluate(() => __oncorun.M.view.pxAlong);
  await move("walk", 700, 6.0, 2); // ≈1.2 km
  const wm = await p.evaluate(() => { const M = __oncorun.M; const a = document.querySelector("#mapLive .mAvatar"); return { prog: mapProg.textContent, along: M.prev, d: M.snap.d, vis: a.getAttribute("visibility"), ring: a.querySelector(".mRing").getAttribute("stroke"), icon: a.querySelector("image").getAttribute("href"), trail: document.querySelector("#mapLive .mDoneHi").getAttribute("points").split(" ").length, xy: M.view.avatarXY, off: !mapOff.hidden }; });
  const wPct = Math.round(D / lenOf("walk") * 100);
  ok("walk ~1.2km: avatar on route, progress text", wm.vis === "visible" && wm.d < 3 && Math.abs(wm.along - D) < 30 && new RegExp(`^${(D / lenOf("walk") * 3.2).toFixed(1)} / 3\\.2km · ${wPct}%$`).test(wm.prog), JSON.stringify(wm));
  { const l2 = await lk();
    ok("v21 measuring map: km pill under the bib = measured distance (e.g. '1.2km'), grows; dashed trail grows with progress", l1.v === "visible" && !l1.est && l1.km === l1.g && l2.km === l2.g && parseFloat(l2.km) > parseFloat(l1.km) && l2.len > l1.len + 20 && !!l1.dash, JSON.stringify({ l1, l2 })); }
  ok("avatar = walker icon, ring = 중강도 green, trail drawn, no off-route hint", /avatar-walk/.test(wm.icon) && wm.ring === "#15803d" && wm.trail > 5 && !wm.off);
  ok("band shown after ~3 min / 300 m", await p.isVisible("#bandCard"));
  { const bb = await p.evaluate(() => { const v = __oncorun.M.view, a = document.querySelector("#mapLive .mAvatar"), t = a.querySelector(".mBibNum"), card = a.querySelector(".mBibCard");
      const tr = t.getBoundingClientRect(), cr = card.getBoundingClientRect(), p = v.course.pxAt(v.course.toPx(__oncorun.M.prev));
      return { txt: t.textContent, kids: t.children.length, px: v.pxAlong, tgt: v.targetPx, onRoute: Math.hypot(v.avatarXY[0] - p.x, v.avatarXY[1] - p.y), th: tr.height, inCard: tr.left >= cr.left && tr.right <= cr.right, fill: getComputedStyle(card).fill, num: getComputedStyle(t).fill }; });
    ok("live map: avatar wears 배번 1234 (v21 bright yellow bib, dark #00215D number, readable ≥12 css px)", bb.txt === "1234" && bb.kids === 0 && bb.inCard && bb.th >= 12 && bb.fill === "rgb(255, 214, 10)" && bb.num === "rgb(0, 33, 93)", JSON.stringify(bb));
    ok("bib avatar advanced with progress and sits on the official route line", bb.px > pxA + 200 && Math.abs(bb.px - bb.tgt) < 1 && bb.onRoute < 1, JSON.stringify({ pxA, ...bb })); }
  await p.evaluate(() => window.scrollBy(0, document.querySelector("#mapWrap").getBoundingClientRect().top - 120)); await p.screenshot({ path: SHOT + "31-bib-avatar-walk.png" });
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
  await p.click("#againBtn"); await p.click('[data-course="run"]'); await p.click('#tabBar [data-tab="exercise"]'); await p.click('[data-mode="watch"]');
  await p.fill("#age", "55"); await p.fill("#weight", "60");
  ok("HR range from age", /최대 심박수 약 165 · 중강도 106~125/.test(await p.textContent("#hrRange")));
  await p.screenshot({ path: SHOT + "04-setup-watch-run.png", fullPage: true }); await p.click('#tabBar [data-tab="setup"]');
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
  ok("run: bib avatar at 반환점 shows 1234, bib fully inside the map", await p.evaluate(() => { const a = document.querySelector("#mapLive .mAvatar"), c = a.querySelector(".mBibCard").getBoundingClientRect(), m = document.querySelector("#mapLive").getBoundingClientRect();
    return a.querySelector(".mBibNum").textContent === "1234" && c.left >= m.left - 1 && c.right <= m.right + 1 && c.top >= m.top - 1 && c.bottom <= m.bottom + 1; }));
  await p.evaluate(() => window.scrollBy(0, document.querySelector("#mapWrap").getBoundingClientRect().top - 120)); await p.screenshot({ path: SHOT + "32-bib-avatar-run.png" });
  await move("run", 240, 8.0, 3); // past the turnaround, on the way back (manual HR stays fresh < 5 min)
  const back = await p.evaluate(() => __oncorun.M.prev);
  { const r = await p.evaluate(() => { const v = __oncorun.M.view, q = v.course.pxAt(v.pxAlong); return { px: v.pxAlong, turnPx: v.course.toPx(v.course.len) && v.course.c.img.turnPx, xy: v.avatarXY, q }; });
    ok("after 반환점 the avatar walks back down the drawn line (pixel progress past the turn, still on the line)", r.px > (await p.evaluate(() => { const C = __oncorun.M.view.course, t = C.c.img.turnPx; let best = [1e9, 0]; for (let i = 0; i < C.px.length; i++) { const d = Math.hypot(C.px[i][0] - t[0], C.px[i][1] - t[1]); if (d < best[0]) best = [d, C.pcum[i]]; } return best[1]; })) && Math.hypot(r.xy[0] - r.q.x, r.xy[1] - r.q.y) < 1, JSON.stringify(r)); }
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
  await p.click("#sumBack"); await p.click('#tabBar [data-tab="records"]'); await p.screenshot({ path: SHOT + "07-history.png" });
  await p.click('#tabBar [data-tab="settings"]'); await p.click("#privacyCard summary"); await p.screenshot({ path: SHOT + "07-settings-privacy.png" }); await p.click("#privacyCard summary"); await p.click('#tabBar [data-tab="setup"]');
  await p.evaluate(() => { const h = JSON.parse(localStorage.getItem("oncorun.history.v1")); h[0].label = '<img src=x onerror="window.__pwn=1">'; localStorage.setItem("oncorun.history.v1", JSON.stringify(h)); });
  await p.reload(); await p.clock.runFor(500);
  ok("stored HTML rendered as text, not executed", !(await p.evaluate(() => window.__pwn)) && /<img src=x/.test(await p.textContent("#histList")));
  await ctx.setOffline(true); await p.reload(); ok("offline reload works (SW cache incl. map/courses)", await p.isVisible("#startBtn") && await p.evaluate(() => !!document.querySelector("#mapPreview svg"))); await ctx.setOffline(false);
  await p.click('#tabBar [data-tab="settings"]'); await p.click("#privacyCard summary"); await p.click("#clearAll"); await p.waitForLoadState("load");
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
  await p2b.click("#againBtn"); await p2b.click('#tabBar [data-tab="exercise"]'); await p2b.click('[data-mode="watch"]'); await p2b.click('#tabBar [data-tab="setup"]'); await p2b.click("#startBtn"); await p2b.clock.runFor(2000);
  for (const v of [120, 130, 140]) { await p2b.fill("#hrManual", String(v)); await p2b.click("#hrSave"); await p2b.clock.runFor(5000); }
  const act = await p2b.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /active/.test(k)))));
  ok("HR stored as running average only (sum/n, no sample list)", act.hrN === 3 && act.hrSum === 390 && !("hrSamples" in act) && !/\[1[234]0/.test(JSON.stringify(act)), JSON.stringify({ hrSum: act.hrSum, hrN: act.hrN }));
  await c2b.close();

  // ---- ← 이전 버튼 / 측정 중 확인 시트 / 브라우저 뒤로 가기 (bib 1234, phone size)
  { const c8 = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR",
      geolocation: { latitude: COURSES.walk.path[0][0], longitude: COURSES.walk.path[0][1], accuracy: 8 }, permissions: ["geolocation"] });
    await c8.addInitScript(() => { window.__w = { n: 0, live: new Set() }; const g = navigator.geolocation, wp = g.watchPosition.bind(g), cw = g.clearWatch.bind(g);
      g.watchPosition = (...a) => { const id = wp(...a); window.__w.n++; window.__w.live.add(id); return id; }; g.clearWatch = (id) => { window.__w.live.delete(id); cw(id); };
      window.__wake = 0; window.__wakeRel = 0; const wl = { request: async () => { window.__wake++; const s = { released: false, type: "screen", addEventListener() {}, release: async () => { if (!s.released) { s.released = true; window.__wakeRel++; } } }; return s; } }; Object.defineProperty(navigator, "wakeLock", { value: wl, configurable: true }); });
    const p8 = await c8.newPage(); watch(p8); const dlg = []; p8.on("dialog", (d) => dlg.push(d.message()));
    await p8.clock.install({ time: new Date("2026-11-07T10:25:00+09:00") }); await p8.goto(BASE); await p8.waitForLoadState("networkidle");
    await p8.click('#tabBar [data-tab="exercise"]'); await p8.fill("#bib", "1234"); await p8.click('#tabBar [data-tab="setup"]'); await p8.click('[data-course="walk"]');
    const hdr = await p8.evaluate(() => ({ title: document.title, h1: document.querySelector(".top h1").textContent, apple: document.querySelector('meta[name="apple-mobile-web-app-title"]').content }));
    ok("new name '온코런 2026' in <title>, header and iOS home-screen title", hdr.title === "온코런 2026" && hdr.h1 === "온코런 2026" && hdr.apple === "온코런 2026", JSON.stringify(hdr));
    await p8.screenshot({ path: SHOT + "35-new-name.png" });
    let D8 = 0; const mv = async (secs, kmh = 6, st = 2) => { for (let t = 0; t < secs; t += st) { D8 += kmh / 3.6 * st; const [la, lo] = along("walk", D8); await c8.setGeolocation({ latitude: la, longitude: lo, accuracy: 8 }); await p8.clock.runFor(st * 1000); } };
    const nHist = () => p8.evaluate(() => (JSON.parse(localStorage.getItem("oncorun.history.v1") || "[]")).length);
    const h0 = await nHist(); const len0 = await p8.evaluate(() => history.length);
    await p8.click("#startBtn"); await mv(90);
    const bb = await p8.evaluate(() => { const r = backBtn.getBoundingClientRect(), l = live.getBoundingClientRect(); return { h: r.height, w: r.width, left: r.left - l.left, top: r.top - l.top, label: backBtn.getAttribute("aria-label"), txt: backBtn.textContent }; });
    ok("'← 이전' button top-left of the measuring screen, ≥48px, accessible label", await p8.isVisible("#backBtn") && bb.h >= 48 && bb.w >= 48 && bb.left < 10 && bb.top < 10 && /이전/.test(bb.txt) && /홈/.test(bb.label), JSON.stringify(bb));
    await p8.screenshot({ path: SHOT + "33-back-button.png" });
    // v18: ← 이전 while measuring → home, measuring keeps going in the background (no popup), '● 측정 중' banner on top
    const t0 = await p8.evaluate(() => __oncorun.elapsed()), st0 = await p8.evaluate(() => __oncorun.S.startTs);
    await p8.click("#backBtn"); await p8.clock.runFor(1200);
    const hm = await p8.evaluate(() => { const r = runBanner.getBoundingClientRect(), cs = getComputedStyle(runBanner), dot = getComputedStyle(document.querySelector(".rbDot"));
      return { home: !setup.hidden, live: !live.hidden, sheet: !backSheet.hidden, run: __oncorun.S.running, gid: __oncorun.G.id, watches: window.__w.live.size, wakeRel: window.__wakeRel,
        banner: !runBanner.hidden, h: r.height, top: r.top, bg: cs.backgroundColor, fg: cs.color, anim: dot.animationName, course: rbCourse.textContent, time: rbTime.textContent, dist: rbDist.textContent,
        start: startBtn.textContent, note: !startNote.hidden, away: JSON.parse(localStorage.getItem("oncorun.active.v1")).away }; });
    ok("measuring → ← 이전 goes home with NO popup; session, GPS watch keep running", hm.home && !hm.live && !hm.sheet && hm.run && hm.gid != null && hm.watches === 1, JSON.stringify(hm));
    ok("home shows '● 측정 중' banner on top: #00215D, white text, pulsing dot, ≥48px, course + live time + distance", hm.banner && hm.h >= 48 && hm.top < 130 && hm.bg === "rgb(0, 33, 93)" && hm.fg === "rgb(255, 255, 255)" && hm.anim === "rbPulse" && /걷기 3\.2km/.test(hm.course) && /^01:3\d$/.test(hm.time) && /^\d+\.\dkm$/.test(hm.dist), JSON.stringify(hm));
    ok("while measuring: start button → '측정 중인 코스로 돌아가기' + note (no second session); away saved", /측정 중인 코스로 돌아가기/.test(hm.start) && hm.note && hm.away === true);
    await p8.clock.runFor(2000);
    { const mir = await p8.evaluate(() => { const tr = (sel) => (/translate\(([\d.]+),([\d.]+)\)/.exec(document.querySelector(sel).getAttribute("transform") || "") || []).slice(1).map(Number);
        return { chip: mapChip.textContent, live: mapChip.classList.contains("live"), demo: document.querySelector("#mapPreview svg").classList.contains("mDemo"), h: tr("#mapPreview .mAvatar"), l: tr("#mapLive .mAvatar") }; });
      ok("while measuring, the home course card shows my REAL position (same spot as the live map), chip '● 내 위치', no demo loop", mir.live && /내 위치/.test(mir.chip) && !mir.demo && mir.h.length === 2 && Math.hypot(mir.h[0] - mir.l[0], mir.h[1] - mir.l[1]) < 3, JSON.stringify(mir)); }
    const d1 = await p8.evaluate(() => [__oncorun.G.dist, __oncorun.M.prev]); await mv(20);
    const bg = await p8.evaluate(() => ({ e: __oncorun.elapsed(), dist: __oncorun.G.dist, prev: __oncorun.M.prev, time: rbTime.textContent, km: rbDist.textContent, live: !live.hidden }));
    ok("on home: timer, GPS distance, course progress (avatar) all keep going; banner updates", !bg.live && bg.e > t0 + 20 && bg.dist > d1[0] + 20 && bg.prev > d1[1] + 20 && bg.time !== hm.time, JSON.stringify({ d1, bg }));
    await p8.evaluate(() => window.scrollTo(0, 600)); await p8.clock.runFor(200);
    ok("banner stays at the top (right under the sticky app bar) while scrolling home", await p8.evaluate(() => { const b = runBanner.getBoundingClientRect(), h = document.querySelector(".top").getBoundingClientRect(); return Math.abs(h.top) < 2 && Math.abs(b.top - h.bottom) < 2 && b.bottom < 160; }));
    await p8.evaluate(() => window.scrollTo(0, 0));
    { await p8.click('#tabBar [data-tab="exercise"]'); const e0 = await p8.evaluate(() => __oncorun.G.dist); await mv(10);
      const ex = await p8.evaluate(() => ({ tab: !exercise.hidden, banner: !runBanner.hidden && runBanner.getBoundingClientRect().height >= 48, run: __oncorun.S.running, gid: __oncorun.G.id, dist: __oncorun.G.dist, time: rbTime.textContent }));
      ok("v20: switching to 운동 설정 while measuring → banner still on top, measurement keeps going", ex.tab && ex.banner && ex.run && ex.gid != null && ex.dist > e0 + 5, JSON.stringify({ e0, ex }));
      await p8.click('[data-avatar="C"]'); const lc = await p8.evaluate(() => { const sv = document.querySelector("#mapLive svg"); return { c: sv.classList.contains("avC"), disc: getComputedStyle(sv.querySelector(".mDisc")).fill, dash: getComputedStyle(sv.querySelector(".mDoneHi")).stroke, run: __oncorun.S.running }; });
      ok("v21: colour picked while measuring → measuring map avatar + dashed trail turn 코랄 right away, session untouched", lc.c && lc.disc === "rgb(255, 122, 69)" && lc.dash === "rgb(255, 122, 69)" && lc.run, JSON.stringify(lc));
      await p8.click('[data-avatar="A"]');
      await p8.click('#tabBar [data-tab="records"]'); ok("v20: 기록 tab while measuring → banner still shown, session running", await p8.evaluate(() => !records.hidden && !runBanner.hidden && __oncorun.S.running));
      ok("v20: back from a tab while measuring → 홈 (session untouched)", await p8.evaluate(() => __oncorun.backAction() === true && !setup.hidden && __oncorun.S.running)); }
    await p8.screenshot({ path: SHOT + "46-home-measuring-banner.png" });
    ok("Android back hook on home while measuring → false (app is minimized, not closed); session untouched", await p8.evaluate(() => __oncorun.backAction() === false && __oncorun.S.running && !setup.hidden));
    await p8.click("#startBtn"); await p8.clock.runFor(300);
    ok("'측정 중인 코스로 돌아가기' → same session on the measuring screen (not restarted)", await p8.isVisible("#live") && !(await p8.isVisible("#runBanner")) && await p8.evaluate((st) => __oncorun.S.startTs === st && __oncorun.elapsed() > 110, st0));
    await p8.click("#backBtn"); await p8.clock.runFor(300); await p8.click("#runBanner"); await mv(4);
    const lv = await p8.evaluate(() => ({ live: !live.hidden, banner: !runBanner.hidden, timer: timer.textContent, e: __oncorun.elapsed(), focus: document.activeElement && document.activeElement.id, away: __oncorun.S.away }));
    ok("tap banner → back on the measuring screen, timer continued, banner hidden", lv.live && !lv.banner && lv.e > bg.e && /^0[12]:\d\d$/.test(lv.timer) && lv.focus === "backBtn" && lv.away === false, JSON.stringify(lv));
    await p8.screenshot({ path: SHOT + "47-back-to-measure.png" });
    // browser / phone back gesture while measuring → home (still measuring), page stays
    const url0 = p8.url(); await p8.evaluate(() => history.back()); await p8.clock.runFor(300);
    ok("browser back while measuring → home + banner, still measuring, same page", await p8.isVisible("#setup") && await p8.isVisible("#runBanner") && p8.url() === url0 && await p8.evaluate(() => __oncorun.S.running && __oncorun.G.id != null));
    await p8.click("#runBanner"); await p8.clock.runFor(300);
    ok("banner → measuring screen again", await p8.isVisible("#live") && await p8.evaluate(() => __oncorun.S.running));
    // ending stays explicit: '■ 측정 끝내기' → 계속 측정하기 / 🏁 기록 저장하고 끝내기 / 기록 없이 끝내기
    await p8.click("#cancelBtn"); await p8.clock.runFor(200);
    const sh = await p8.evaluate(() => ({ open: !backSheet.hidden, live: !live.hidden, run: __oncorun.S.running, focus: document.activeElement && document.activeElement.id, text: backText.textContent, modal: backPanel.getAttribute("aria-modal"), btns: [...backPanel.querySelectorAll("button")].map((x) => x.textContent) }));
    ok("'■ 측정 끝내기' opens the end sheet (계속 측정하기 focused), session keeps running", sh.open && sh.live && sh.run && sh.focus === "backContinue" && sh.modal === "true" && /^지금까지 \d\d:\d\d/.test(sh.text) && sh.btns.join("|") === "계속 측정하기|🏁 기록 저장하고 끝내기|기록 없이 끝내기", JSON.stringify(sh));
    const tapH = await p8.evaluate(() => [...backPanel.querySelectorAll("button")].map((x) => Math.round(x.getBoundingClientRect().height)));
    ok("sheet buttons ≥48px; '기록 없이' styled as danger", tapH.every((h) => h >= 48) && await p8.evaluate(() => getComputedStyle(backDiscard).color === "rgb(185, 28, 28)"), JSON.stringify(tapH));
    await p8.screenshot({ path: SHOT + "34-back-sheet.png" });
    const t1 = await p8.evaluate(() => __oncorun.elapsed()); await p8.click("#backContinue"); await mv(10);
    ok("계속 측정하기 → sheet closes, same session continues (timer + GPS)", !(await p8.isVisible("#backSheet")) && await p8.isVisible("#live") && await p8.evaluate((t) => __oncorun.S.running && __oncorun.elapsed() > t + 9 && __oncorun.G.id != null, t1));
    await p8.click("#cancelBtn"); await p8.evaluate(() => history.back()); await p8.clock.runFor(300);
    ok("back with the end sheet open → only closes the sheet", !(await p8.isVisible("#backSheet")) && await p8.isVisible("#live") && await p8.evaluate(() => __oncorun.S.running));
    // 기록 저장하고 끝내기 (≥1 min) → result screen, history +1, GPS/wake off
    await p8.clock.runFor(30 * 60000 - (await p8.evaluate(() => __oncorun.elapsed())) * 1000); // 3.2 km in 30 min = a real finish
    await p8.click("#cancelBtn"); await p8.click("#backSave"); await p8.clock.runFor(500);
    const sv8 = await p8.evaluate(() => ({ sum: !summary.hidden, banner: !runBanner.hidden, run: __oncorun.S.running, gid: __oncorun.G.id, watches: window.__w.live.size, act: localStorage.getItem("oncorun.active.v1"), hist: JSON.parse(localStorage.getItem("oncorun.history.v1"))[0], hl: document.getElementById("histList").textContent }));
    ok("기록 저장하고 끝내기 → result screen, 1 record saved (배번 1234), GPS watch cleared, no banner", sv8.sum && !sv8.banner && !sv8.run && sv8.gid === null && sv8.watches === 0 && (await nHist()) === h0 + 1 && sv8.hist.bib === "1234" && sv8.hist.seconds >= 1790 && sv8.hist.zone === "moderate" && sv8.act === null && /배번 1234/.test(sv8.hl), JSON.stringify({ ...sv8, hist: sv8.hist && sv8.hist.seconds }));
    await p8.click("#sumBack"); await p8.clock.runFor(300);
    ok("after going home our history entry is gone (back from home leaves normally); start button back to '▶ 시작'", await p8.evaluate((l) => !(history.state && history.state.oncorun) && history.length >= l && startBtn.textContent === "▶ 시작" && runBanner.hidden && startNote.hidden, len0));
    // 기록 없이 끝내기 → nothing saved, GPS stopped, distance reset
    await p8.click("#startBtn"); D8 = 0; await mv(80); const dBefore = await p8.evaluate(() => __oncorun.G.dist);
    await p8.click("#saverBtn"); await p8.clock.runFor(200); const wk0 = await p8.evaluate(() => [window.__wake, window.__wakeRel]);
    await p8.evaluate(() => history.back()); await p8.clock.runFor(300);
    ok("back with 절전 화면 on → closes 절전 화면 first (wake lock released), session kept on the measuring screen", !(await p8.isVisible("#saver")) && await p8.isVisible("#live") && !(await p8.isVisible("#backSheet")) && await p8.evaluate(() => __oncorun.S.running && window.__wakeRel === window.__wake), JSON.stringify(wk0));
    await p8.click("#cancelBtn"); await p8.click("#backDiscard"); await p8.clock.runFor(500);
    const dc = await p8.evaluate(() => ({ home: !setup.hidden, run: __oncorun.S.running, banner: !runBanner.hidden, gid: __oncorun.G.id, watches: window.__w.live.size, dist: __oncorun.G.dist, map: __oncorun.M.view, toast: toast.textContent, act: localStorage.getItem("oncorun.active.v1"), saver: document.body.classList.contains("saverOn") }));
    ok("기록 없이 끝내기 → home, no banner, no record, GPS watch cleared, distance reset, no active session", dc.home && !dc.run && !dc.banner && dc.gid === null && dc.watches === 0 && dc.dist === 0 && dc.map === null && dc.act === null && !dc.saver && (await nHist()) === h0 + 1 && /저장하지 않았어요/.test(dc.toast) && dBefore > 50, JSON.stringify({ ...dc, dBefore }));
    await p8.click("#startBtn"); await p8.clock.runFor(1500);
    ok("next session starts from 0 (no carry-over)", await p8.evaluate(() => __oncorun.G.dist === 0 && __oncorun.G.gaps === 0 && __oncorun.hr.n === 0 && __oncorun.elapsed() < 3 && (__oncorun.M.prev == null || __oncorun.M.prev < 200)));
    // 기록 저장하고 끝내기 under 1 min → '기록이 너무 짧아요' rule, nothing saved
    await p8.click("#cancelBtn"); await p8.click("#backSave"); await p8.clock.runFor(500);
    ok("save-and-end under 1 min → '기록이 너무 짧아요' confirm, not saved", dlg.some((m) => /기록이 너무 짧아요/.test(m)) && await p8.isVisible("#summary") && /너무 짧아요/.test(await p8.textContent("#sumZone")) && (await nHist()) === h0 + 1 && await p8.evaluate(() => !__oncorun.S.running));
    await p8.click("#sumBack"); await p8.clock.runFor(300);
    // not measuring: result screen ← 홈 and browser back → home
    await p8.click("#startBtn"); await p8.clock.runFor(70000); await p8.click("#finishBtn"); await p8.clock.runFor(500);
    ok("result screen has '← 홈' (≥48px)", await p8.isVisible("#summary") && await p8.isVisible("#sumBack") && await p8.evaluate(() => sumBack.getBoundingClientRect().height >= 48));
    await p8.click("#sumBack"); await p8.clock.runFor(300);
    ok("not measuring: ← 홈 goes straight home (no sheet, no banner)", await p8.isVisible("#setup") && !(await p8.isVisible("#backSheet")) && !(await p8.isVisible("#summary")) && !(await p8.isVisible("#runBanner")));
    await p8.click("#startBtn"); await p8.clock.runFor(70000); await p8.click("#finishBtn"); await p8.clock.runFor(500);
    await p8.evaluate(() => history.back()); await p8.clock.runFor(300);
    ok("result screen + browser back → home", await p8.isVisible("#setup") && !(await p8.isVisible("#summary")) && !(await p8.isVisible("#backSheet")));
    ok("Android back hook: backAction() on home returns false (app minimizes), on result/measuring handled", await p8.evaluate(() => __oncorun.backAction() === false));
    await c8.close(); }

  // ---- Android (Chrome UA): PWA only — Chrome '홈 화면에 추가' guide, no Play Store link/badge/QR anywhere
  const c3 = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", userAgent: UA_ANDROID });
  const p3 = await c3.newPage(); watch(p3); await p3.goto(BASE); await p3.waitForTimeout(300);
  const noPlay = async (pg) => pg.evaluate(() => !document.getElementById("playBar") && !document.getElementById("playLink") && !document.querySelector('a[href*="play.google"], img[src*="play"], img[alt*="Google Play" i]') && !/play\.google|market:\/\/|Google Play에서 받기|플레이스토어 앱 (받기|열기|준비 중)/i.test(document.documentElement.outerHTML));
  ok("Android Chrome: '안드로이드 홈 화면에 추가하기' guide (⋮ → 홈 화면에 추가/앱 설치), no iOS guide, no Play link/badge/QR in the page", await p3.isVisible("#androidGuide") && /⋮ 메뉴/.test(await p3.textContent("#androidGuide")) && /홈 화면에 추가/.test(await p3.textContent("#androidGuide")) && !(await p3.isVisible("#iosGuide")) && await noPlay(p3));
  ok("config.js has no Play Store URL", await p3.evaluate(() => !("playStoreUrl" in (window.ONCORUN_CONFIG || {}))));
  await p3.screenshot({ path: SHOT + "49-android-install-guide.png" });
  await p3.evaluate(() => { const e = new Event("beforeinstallprompt", { cancelable: true }); e.prompt = () => { window.__andPrompted = true; }; e.userChoice = Promise.resolve({}); window.dispatchEvent(e); });
  ok("Android: Chrome install prompt → '홈 화면에 앱 설치' button inside the guide (no separate top bar)", await p3.isVisible("#andInstallBtn") && !(await p3.isVisible("#installBar")));
  await p3.screenshot({ path: SHOT + "14-android-install-guide-button.png" });
  await p3.click("#andInstallBtn"); ok("Android '홈 화면에 앱 설치' calls prompt()", await p3.evaluate(() => window.__andPrompted === true) && !(await p3.isVisible("#andInstallBtn")));
  await p3.click("#androidGuideClose"); ok("Android guide '나중에 할게요' hides it", !(await p3.isVisible("#androidGuide")));
  { // Android Chrome uses the same lock mode as iPhone (no background-GPS promise), with Android-specific wording
    const c3b = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", userAgent: UA_ANDROID,
      geolocation: { latitude: COURSES.walk.path[0][0], longitude: COURSES.walk.path[0][1], accuracy: 8 }, permissions: ["geolocation"] });
    await c3b.addInitScript(() => { window.__wake = 0; if (navigator.wakeLock) navigator.wakeLock.request = async () => { window.__wake++; return { release: async () => {}, addEventListener() {} }; }; });
    const q3 = await c3b.newPage(); watch(q3); await q3.goto(BASE); await q3.click("#startBtn"); await q3.waitForTimeout(500);
    const ln = await q3.textContent("#lockNote");
    ok("Android Chrome lock mode: '잠그고 주머니에' + '안드로이드 크롬도 화면이 꺼지면 GPS가 잠시 멈춰요' + 짐작 위치 흐리게 + '🏁 완주'; no '잠겨도 측정이 계속돼요' promise, no wake lock by default",
      await q3.isVisible("#lockNote") && /잠그고 주머니에/.test(ln) && /안드로이드 크롬도 화면이 꺼지면 GPS가 잠시 멈춰/.test(ln) && /흐리게/.test(ln) && /완주/.test(ln) && !/잠겨도 측정이 계속/.test(ln) && (await q3.evaluate(() => window.__wake)) === 0, ln);
    ok("Android Chrome: optional '🌙 절전 화면' still offered", await q3.isVisible("#saverBtn"));
    await c3b.close(); }
  // ---- bib avatar unit checks (real rAF): XSS-safe text, invalid bib ignored, long bibs shrink to fit, smooth vs reduced motion
  const bu = await p3.evaluate(async () => {
    const mk = (bib) => { const d = document.createElement("div"); d.style.cssText = "width:390px;height:400px"; document.body.append(d); return new OncoMap.CourseMap(d, new OncoMap.Course(ONCORUN_COURSES.run), { act: "run", bib }); };
    const evil = mk('<img src=x onerror="window.__pwn2=1">'), tag = mk("12-AB"), long = mk("123456789012");
    long.setProgress(0); const lt = long.el.querySelector(".mBibNum").getBBox(), lc = long.el.querySelector(".mBibCard").getBBox();
    const sm = mk("7"); sm.setProgress(0); sm.setProgress(800); const mid = sm.pxAlong, tgt = sm.targetPx;
    await new Promise((r) => setTimeout(r, 1800)); const end = sm.pxAlong;
    return { evil: !evil.el.querySelector(".mBib") && !evil.el.querySelector("img"), tag: tag.el.querySelector(".mBibNum").textContent, tagKids: tag.el.querySelector(".mBibNum").childElementCount,
      fit: lt.width <= lc.width - 10, longTxt: long.el.querySelector(".mBibNum").textContent, mid, tgt, end };
  });
  ok("bib text is XSS-safe (HTML-like bib rejected, no markup), '12-AB' shown as plain text", bu.evil && bu.tag === "12-AB" && bu.tagKids === 0 && !(await p3.evaluate(() => window.__pwn2)), JSON.stringify(bu));
  ok("12-character bib shrinks to fit inside the bib card", bu.fit && bu.longTxt === "123456789012", JSON.stringify(bu));
  ok("avatar glides smoothly along the route (not an instant jump) and settles on the target", bu.mid < bu.tgt && Math.abs(bu.end - bu.tgt) < 0.5, JSON.stringify(bu));
  await p3.emulateMedia({ reducedMotion: "reduce" });
  ok("prefers-reduced-motion: avatar moves instantly (no animation)", await p3.evaluate(() => { const d = document.createElement("div"); document.body.append(d); const m = new OncoMap.CourseMap(d, new OncoMap.Course(ONCORUN_COURSES.walk), { act: "walk", bib: "1234" }); m.setProgress(0); m.setProgress(900); return Math.abs(m.pxAlong - m.targetPx) < 0.5; }));
  // stored HTML-like bib in prefs is dropped by validation → plain avatar, never injected
  await p3.evaluate(() => localStorage.setItem("oncorun.prefs.v1", JSON.stringify({ bib: '<svg onload="window.__pwn3=1">' }))); await p3.reload(); await p3.waitForTimeout(300);
  ok("tampered stored bib → ignored (only the grey '배번' placeholder, no script)", await p3.evaluate(() => !document.querySelector(".mBib:not(.ph)") && [...document.querySelectorAll(".mBib .mBibNum")].every((t) => t.textContent === "배번") && !window.__pwn3) && (await p3.inputValue("#bib")) === "");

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

  // ---- v19 clean UI screenshots (iPhone 390x844): 50 home · 51 setup/profile · 52 measuring · 53 records · 54 help sheet
  { const cc = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: "ko-KR", userAgent: UA_IOS, reducedMotion: "reduce",
      geolocation: { latitude: COURSES.walk.path[0][0], longitude: COURSES.walk.path[0][1], accuracy: 8 }, permissions: ["geolocation"] });
    const pc = await cc.newPage(); watch(pc); await pc.clock.install({ time: new Date("2026-11-07T10:25:00+09:00") }); await pc.goto(BASE);
    await pc.evaluate(() => { const d = Date.now(); localStorage.setItem("oncorun.history.v1", JSON.stringify([{ date: d - 864e5, label: "걷기 3.2km", seconds: 2400, zone: "moderate", modEq: 40, bib: "1234" }, { date: d - 2 * 864e5, label: "뛰기 5km", seconds: 2100, zone: "vigorous", modEq: 70 }])); sessionStorage.setItem("oncorun.iosGuideClosed", "1"); });
    await pc.reload(); await pc.clock.runFor(500);
    await pc.screenshot({ path: SHOT + "50-clean-home.png" });
    await pc.click('#tabBar [data-tab="exercise"]'); await pc.click('[data-mode="watch"]'); await pc.fill("#age", "55"); await pc.fill("#bib", "1234");
    await pc.locator(".seg").evaluate((n) => window.scrollTo(0, n.getBoundingClientRect().top + scrollY - 150)); await pc.screenshot({ path: SHOT + "51-clean-setup.png" });
    ok("v19 setup: segmented 워치 control + compact profile row (나이·몸무게·배번 side by side)", await pc.evaluate(() => { const r = ["age", "weight", "bib"].map((i) => document.getElementById(i).getBoundingClientRect()); return Math.abs(r[0].top - r[1].top) < 2 && Math.abs(r[1].top - r[2].top) < 2 && document.querySelector('[data-mode="watch"]').getAttribute("aria-checked") === "true"; }));
    await pc.click('[data-mode="nowatch"]'); await pc.click('#tabBar [data-tab="setup"]'); await pc.evaluate(() => window.scrollTo(0, 0));
    await pc.click('#tabBar [data-tab="records"]'); await pc.clock.runFor(400); await pc.screenshot({ path: SHOT + "53-clean-records.png" });
    await pc.click('#tabBar [data-tab="setup"]'); await pc.click("#helpBtn"); await pc.clock.runFor(400); await pc.screenshot({ path: SHOT + "54-clean-help-sheet.png" }); await pc.click("#helpClose");
    await pc.click("#startBtn"); let Dc = 0;
    for (let t = 0; t < 120; t += 2) { Dc += 5.8 / 3.6 * 2; const [la, lo] = along("walk", Dc); await cc.setGeolocation({ latitude: la, longitude: lo, accuracy: 8 }); await pc.clock.runFor(2000); }
    const dash = await pc.evaluate(() => ({ tab: !tabBar.hidden, timer: parseFloat(getComputedStyle(timer).fontSize), dist: liveDist.textContent, pill: getComputedStyle(zoneBig).backgroundColor, pr: getComputedStyle(zoneBig).borderRadius, talk: talkNow.tagName, zone: zoneBig.textContent }));
    ok("v19 measuring dashboard: big timer, distance KPI, colored intensity pill, talk-test button, no tab bar", !dash.tab && dash.timer >= 48 && /^\d+\.\d\dkm$/.test(dash.dist) && dash.pill === "rgb(21, 128, 61)" && parseFloat(dash.pr) >= 20 && dash.talk === "BUTTON" && dash.zone === "중강도", JSON.stringify(dash));
    await pc.screenshot({ path: SHOT + "52-clean-measure.png" });
    await cc.close(); }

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
  const preLock = await p4.evaluate(() => ({ px: __oncorun.M.view.pxAlong, prev: __oncorun.M.prev }));
  await p4.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await p4.clock.runFor(1000);
  { const est = await p4.evaluate(() => ({ prog: mapProg.textContent, est: document.querySelector("#mapLive .mAvatar").classList.contains("est"), px: __oncorun.M.view.pxAlong, bib: !!document.querySelector("#mapLive .mBib") }));
    ok("unlock before the first fix: avatar moves forward to an estimate from my pace ('약 … (추정)'), no bib when none entered", est.est && /^약 .*\(추정\)$/.test(est.prog) && est.px > preLock.px && !est.bib, JSON.stringify({ ...est, pre: preLock.px })); }
    { const kp = await p4.evaluate(() => { const g = document.querySelector("#mapLive .mKm"); return { t: g.querySelector(".mKmTxt").textContent, v: g.getAttribute("visibility"), est: g.classList.contains("est"), op: +getComputedStyle(g.querySelector(".mKmTxt")).opacity, svgEst: document.querySelector("#mapLive svg").classList.contains("isEst") }; });
      ok("v21 lock-mode estimate: km pill under the avatar reads faint '약 x.xkm' (dashed pill), dashed trail lighter", kp.v === "visible" && /^약 \d\.\dkm$/.test(kp.t) && kp.est && kp.op < 1 && kp.svgEst, JSON.stringify(kp)); }
  { const [la, lo] = along("walk", D); await c4.setGeolocation({ latitude: la, longitude: lo, accuracy: 8 }); } await p4.clock.runFor(2000);
  const after = await p4.evaluate(() => ({ e: __oncorun.elapsed(), d: __oncorun.G.dist, gaps: __oncorun.G.gaps, note: gapText.textContent, vis: !gapNote.hidden }));
  { const a2 = await p4.evaluate(() => ({ prev: __oncorun.M.prev, est: document.querySelector("#mapLive .mAvatar").classList.contains("est"), prog: mapProg.textContent }));
    ok("first fix after unlock: avatar snaps to the real spot (~580 m on), estimate cleared", Math.abs(a2.prev - D) < 40 && !a2.est && !/추정/.test(a2.prog), JSON.stringify({ ...a2, D: Math.round(D) })); }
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
  await p4.click("#cancelBtn"); await p4.click("#backDiscard"); await p4.clock.runFor(300);
  const safe = await p4.evaluate(() => getComputedStyle(document.querySelector(".top")).paddingTop);
  ok("status-bar meta black-translucent + safe-area padding", (await p4.getAttribute('meta[name="apple-mobile-web-app-status-bar-style"]', "content")) === "black-translucent" && !!safe);

  // ---- KakaoTalk in-app (iOS)
  const c5 = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, locale: "ko-KR", userAgent: UA_KAKAO_IOS });
  const p5 = await c5.newPage(); watch(p5); await p5.goto(BASE);
  ok("KakaoTalk in-app: 'Safari에서 열어 주세요' + 'Safari로 열기' button, iOS guide hidden", await p5.isVisible("#inAppBar") && /Safari에서/.test(await p5.textContent("#inAppTitle")) && await p5.isVisible("#openExternal") && !(await p5.isVisible("#iosGuide")));
  await p5.screenshot({ path: SHOT + "24-iphone-kakaotalk-inapp.png" });

  // ---- number fields (나이·몸무게·심박수): typed one digit at a time, real keypresses — Android Chrome + iPhone WebKit
  { const { webkit } = require("/tmp/pw/node_modules/playwright-core");
    const engines = [["Android Chrome", b, { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 }]];
    let wk = null; try { wk = await webkit.launch(); engines.push(["iPhone WebKit", wk, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, userAgent: UA_IOS }]); } catch (e) { ok("WebKit available for the iPhone number-field test", false, String(e).slice(0, 120)); }
    for (const [eng, br, o] of engines) {
      const cx = await br.newContext({ ...o, isMobile: true, hasTouch: true, locale: "ko-KR",
        geolocation: { latitude: COURSES.walk.path[0][0], longitude: COURSES.walk.path[0][1], accuracy: 8 }, permissions: ["geolocation"] });
      const q = await cx.newPage(); watch(q);
      // Playwright's WebKit screenshot injects a <style> (caret hiding) that our strict CSP refuses — a test-tool artifact, not an app error
      if (eng === "iPhone WebKit") q.on("console", (m) => { const t = m.text(); if (m.type() === "error" && /^Refused to apply a stylesheet/.test(t)) { const i = errs.lastIndexOf(t); if (i >= 0) errs.splice(i, 1); } });
      await q.goto(BASE); await q.waitForLoadState("networkidle");
      { // v20: home course card — bib avatar preview loop (rAF), follows the selected course, pauses off-screen, static with reduced motion
        const av = (qq = q) => qq.evaluate(() => { const a = document.querySelector("#mapPreview .mAvatar"), m = /translate\(([\d.]+),([\d.]+)\)/.exec(a.getAttribute("transform") || ""), st = document.querySelector("#mapPreview .mRoute").getAttribute("points").split(" ")[0].split(",").map(Number);
          return { v: a.getAttribute("visibility"), x: m ? +m[1] : -1, y: m ? +m[2] : -1, sx: st[0], sy: st[1], bib: (a.querySelector(".mBibNum") || {}).textContent || "", chip: mapChip.textContent, lbl: document.querySelector("#mapPreview svg").getAttribute("aria-label"), icon: a.querySelector("image").getAttribute("href") }; });
        const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), fromStart = (a) => Math.hypot(a.x - a.sx, a.y - a.sy);
        await q.locator("#mapPreview").scrollIntoViewIfNeeded();
        const a1 = await av(); await q.waitForTimeout(1200); const a2 = await av();
        ok(`[${eng}] home: bib avatar ('배번' placeholder) on the course card moves along the course over time; chip '미리보기'`, a1.v === "visible" && a1.bib === "배번" && a1.chip === "미리보기" && /걷기/.test(a1.lbl) && dist(a1, a2) > 20, JSON.stringify({ a1, a2 }));
        { const tk = () => q.evaluate(() => { const sv = document.querySelector("#mapPreview svg"), hi = sv.querySelector(".mDoneHi"), km = sv.querySelector(".mKm");
            return { theme: sv.classList.contains("avA"), disc: getComputedStyle(sv.querySelector(".mDisc")).fill, card: getComputedStyle(sv.querySelector(".mBibCard")).fill, num: getComputedStyle(sv.querySelector(".mBibNum")).fill,
              dash: hi.getAttribute("stroke-dasharray") || "", outline: getComputedStyle(sv.querySelector(".mDone")).stroke, len: hi.getTotalLength ? hi.getTotalLength() : 0, kmV: km.getAttribute("visibility"), km: sv.querySelector(".mKmTxt").textContent,
              below: (() => { const k = km.getBoundingClientRect(), c = sv.querySelector(".mBibCard").getBoundingClientRect(); return k.top >= c.bottom - 1 || k.bottom <= c.top + 1; })() }; });
          const k1 = await tk(); await q.waitForTimeout(900); const k2 = await tk(); const n = (t) => parseFloat(t);
          ok(`[${eng}] v21: bright avatar (theme A: yellow #FFD60A disc + bib card, number #00215D) with a white glow`, k1.theme && k1.disc === "rgb(255, 214, 10)" && k1.card === "rgb(255, 214, 10)" && k1.num === "rgb(0, 33, 93)", JSON.stringify(k1));
          ok(`[${eng}] v21: travelled part = dashed overlay on the route (dark outline + bright dashes) that grows as the avatar moves`, /^\d+(\.\d+)? \d+(\.\d+)?$/.test(k1.dash) && k1.outline === "rgb(0, 33, 93)" && (k2.len > k1.len + 5 || n(k1.km) > 2.6), JSON.stringify({ k1, k2 }));
          ok(`[${eng}] v21: km pill under the bib (above it when flipped at the map's bottom edge, never overlapping) counts '0.0km'→'3.2km' along the preview lap`, k1.kmV === "visible" && /^\d\.\dkm$/.test(k1.km) && /^\d\.\dkm$/.test(k2.km) && k1.below && (n(k2.km) > n(k1.km) || n(k1.km) > 2.6) && n(k2.km) <= 3.2, JSON.stringify({ k1: k1.km, k2: k2.km })); }
        await q.click('[data-course="run"]'); const r1 = await av(); await q.waitForTimeout(1000); const r2 = await av();
        ok(`[${eng}] switch to 뛰기 5km → avatar instantly on the run course (runner icon), restarts at START, keeps moving`, /뛰기/.test(r1.lbl) && /avatar-run/.test(r1.icon) && fromStart(r1) < 150 && dist(r1, r2) > 15, JSON.stringify({ r1, r2 }));
        await q.click('#tabBar [data-tab="records"]'); const o1 = await av(); await q.waitForTimeout(700); const o2 = await av();
        await q.click('#tabBar [data-tab="setup"]'); await q.locator("#mapPreview").scrollIntoViewIfNeeded(); await q.waitForTimeout(700); const o3 = await av();
        ok(`[${eng}] preview loop pauses when the card is off-screen (기록 tab) and resumes on 홈`, dist(o1, o2) < 0.5 && dist(o2, o3) > 10, JSON.stringify({ o1, o2, o3 }));
        await q.click('[data-course="walk"]');
        const cr = await br.newContext({ ...o, isMobile: true, locale: "ko-KR", reducedMotion: "reduce" }); const qr = await cr.newPage(); watch(qr);
        await qr.goto(BASE); await qr.waitForLoadState("networkidle"); await qr.locator("#mapPreview").scrollIntoViewIfNeeded(); const s1 = await av(qr); await qr.waitForTimeout(1200); const s2 = await av(qr);
        ok(`[${eng}] reduced motion → avatar stands still at START (no loop)`, s1.v === "visible" && dist(s1, s2) < 0.5 && fromStart(s1) < 1, JSON.stringify({ s1, s2 }));
        await cr.close(); }
      const typeIn = async (sel, txt) => { await q.click(sel); await q.press(sel, "End"); await q.keyboard.type(txt, { delay: 60 }); };
      const pref = () => q.evaluate(() => JSON.parse(localStorage.getItem("oncorun.prefs.v1") || "{}"));
      await q.click('#tabBar [data-tab="exercise"]'); await q.click('[data-mode="watch"]');
      { const wn = await q.evaluate(() => { const n = document.getElementById("watchNotice"); return { vis: !!n && !!n.offsetParent, t: n ? n.textContent.replace(/\s+/g, " ") : "", first: !!n && n.parentElement.id === "watchPanel" && n.parentElement.firstElementChild === n,
          faq: document.getElementById("faqCard").textContent.replace(/\s+/g, " ") }; });
        ok(`[${eng}] watch mode: '워치(애플워치·갤럭시 워치 등) 심박수는 자동으로 연결되지 않아요. 워치에 보이는 심박수를 직접 입력하거나 말하기 테스트를 써 주세요.' shown first; FAQ says the same`,
          wn.vis && wn.first && /워치\(애플워치·갤럭시 워치 등\) 심박수는 자동으로 연결되지 않아요\. 워치에 보이는 심박수를 직접 입력하거나 말하기 테스트를 써 주세요\./.test(wn.t) && /워치\(애플워치·갤럭시 워치 등\) 심박수는 자동으로 연결되지 않아요/.test(wn.faq) && /플레이스토어나 앱스토어에서 받아야 하나요\? 아니요/.test(wn.faq), JSON.stringify(wn));
        ok(`[${eng}] no Bluetooth heart-rate connection anywhere (no button, no navigator.bluetooth call in app.js)`, await q.evaluate(async () => !document.getElementById("btConnect") && !document.getElementById("btBox") && !/navigator\.bluetooth|requestDevice|gatt/i.test(await (await fetch("app.js")).text()) && !/블루투스로 심박수 연결/.test(document.body.textContent)));
        if (eng === "iPhone WebKit") { await q.locator("#watchNotice").evaluate((n) => window.scrollTo(0, n.getBoundingClientRect().top + scrollY - 120)); await q.screenshot({ path: SHOT + "48-applewatch-notice.png" }); await q.evaluate(() => window.scrollTo(0, 0)); } }
      const at = await q.evaluate(() => ["age", "weight"].map((id) => { const e = document.getElementById(id); return [e.type, e.inputMode, e.getAttribute("pattern"), parseFloat(getComputedStyle(e).fontSize)]; }));
      ok(`[${eng}] age/weight are text fields with a number keypad (no type=number quirks), font ≥16px (no iOS zoom)`, at[0][0] === "text" && at[0][1] === "numeric" && at[0][2] === "[0-9]*" && at[1][0] === "text" && at[1][1] === "decimal" && at.every((a) => a[3] >= 16), JSON.stringify(at));
      await typeIn("#age", "5"); const a1 = await q.inputValue("#age");
      await typeIn("#age", "5"); const a2 = await q.inputValue("#age");
      ok(`[${eng}] 나이 typed digit by digit: '5' stays, then '55' → saved, 심박 구간 shown`, a1 === "5" && a2 === "55" && (await pref()).age === 55 && /최대 심박수 약 165/.test(await q.textContent("#hrRange")), JSON.stringify([a1, a2]));
      if (eng === "iPhone WebKit") { await q.evaluate(() => age.scrollIntoView({ block: "center" })); await q.screenshot({ path: SHOT + "42-age-fixed.png" }); }
      await q.fill("#age", ""); await typeIn("#age", "4a５"); ok(`[${eng}] 나이: letters dropped, full-width digits accepted → '45'`, (await q.inputValue("#age")) === "45" && (await pref()).age === 45);
      await q.fill("#age", ""); await typeIn("#age", "7"); await q.click('[data-mode="watch"]');
      const half = { v: await q.inputValue("#age"), err: await q.isVisible("#ageErr"), saved: (await pref()).age };
      ok(`[${eng}] half-typed '7' survives a tap elsewhere; out-of-range message only after leaving the field; not used`, half.v === "7" && half.err && half.saved == null, JSON.stringify(half));
      await typeIn("#age", "0"); ok(`[${eng}] finish typing → '70', message gone, saved`, (await q.inputValue("#age")) === "70" && !(await q.isVisible("#ageErr")) && (await pref()).age === 70);
      await typeIn("#weight", "6"); await q.click('[data-mode="watch"]'); const w1 = await q.inputValue("#weight");
      await typeIn("#weight", "2,5"); const w2 = await q.inputValue("#weight");
      ok(`[${eng}] 몸무게: '6' survives a tap elsewhere (re-render), then '62,5' → 62.5 saved`, w1 === "6" && w2 === "62.5" && (await pref()).weight === 62.5, JSON.stringify([w1, w2]));
      await q.reload(); await q.waitForLoadState("networkidle");
      ok(`[${eng}] 나이·몸무게 kept on this phone after reload`, (await q.inputValue("#age")) === "70" && (await q.inputValue("#weight")) === "62.5");
      await q.click("#startBtn"); await q.waitForTimeout(800);
      const hm = await q.evaluate(() => { const e = document.getElementById("hrManual"); return [e.type, e.inputMode, e.getAttribute("pattern")]; });
      await typeIn("#hrManual", "1"); await typeIn("#hrManual", "3"); await typeIn("#hrManual", "5"); const hv = await q.inputValue("#hrManual"); await q.click("#hrSave");
      ok(`[${eng}] 심박수 직접 입력 typed digit by digit '135' → saved as 135 bpm`, hm.join() === "text,numeric,[0-9]*" && hv === "135" && await q.evaluate(() => __oncorun.hr.bpm === 135), JSON.stringify([hm, hv]));
      // v18 background measuring on both engines (real time): ← 이전 → home + banner → reload (app killed/restarted) → banner → end
      const sess0 = await q.evaluate(() => ({ st: __oncorun.S.startTs, e: __oncorun.elapsed() }));
      await q.click("#backBtn"); await q.waitForTimeout(300);
      const h1 = await q.evaluate(() => ({ home: !setup.hidden, sheet: !backSheet.hidden, banner: !runBanner.hidden, run: __oncorun.S.running, t: rbTime.textContent }));
      await q.waitForTimeout(2200); const h1t = await q.textContent("#rbTime");
      ok(`[${eng}] ← 이전 while measuring → home + '● 측정 중' banner (no popup), banner time keeps counting`, h1.home && !h1.sheet && h1.banner && h1.run && h1t !== h1.t, JSON.stringify({ h1, h1t }));
      await q.reload(); await q.waitForLoadState("networkidle"); await q.waitForTimeout(1200);
      const rl = await q.evaluate(() => ({ home: !setup.hidden, live: !live.hidden, banner: !runBanner.hidden, run: __oncorun.S.running, st: __oncorun.S.startTs, e: __oncorun.elapsed(), course: rbCourse.textContent, start: startBtn.textContent }));
      ok(`[${eng}] app reload/kill while away → same session restored on home with the banner`, rl.home && !rl.live && rl.banner && rl.run && rl.st === sess0.st && rl.e > sess0.e + 3 && /걷기 3\.2km/.test(rl.course) && /돌아가기/.test(rl.start), JSON.stringify(rl));
      if (eng === "iPhone WebKit") await q.screenshot({ path: SHOT + "55-iphone-home-measuring-banner.png" });
      await q.click("#runBanner"); await q.waitForTimeout(1200);
      ok(`[${eng}] tap banner → measuring screen, timer continued`, await q.isVisible("#live") && !(await q.isVisible("#runBanner")) && await q.evaluate((e) => __oncorun.S.running && __oncorun.elapsed() > e && timer.textContent !== "00:00", rl.e));
      await q.evaluate(() => history.back()); await q.waitForTimeout(400);
      ok(`[${eng}] back gesture while measuring → home + banner, still measuring`, await q.isVisible("#setup") && await q.isVisible("#runBanner") && await q.evaluate(() => __oncorun.S.running));
      await q.click("#startBtn"); await q.waitForTimeout(300); await q.click("#cancelBtn"); await q.click("#backDiscard"); await q.waitForTimeout(300);
      ok(`[${eng}] 측정 끝내기 → 기록 없이 끝내기 → banner gone, '▶ 시작' again, no active session`, await q.isVisible("#setup") && !(await q.isVisible("#runBanner")) && (await q.textContent("#startBtn")) === "▶ 시작" && await q.evaluate(() => !__oncorun.S.running && localStorage.getItem("oncorun.active.v1") === null));
      await cx.close();
    }
    if (wk) await wk.close(); }

  ok("no console/page errors", errs.length === 0, errs.join(" | "));
  ok("no external network requests", external.length === 0, external.join(", "));
  await b.close();
  console.log(`\n${res.filter(Boolean).length}/${res.length} passed`); process.exit(res.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });

"use strict";
// 온코런 2026 — all data stays on the device (localStorage). No innerHTML/eval anywhere.
(() => {
  const I = window.Intensity;
  const $ = (id) => document.getElementById(id);
  const K = { prefs: "oncorun.prefs.v1", hist: "oncorun.history.v1", active: "oncorun.active.v1" };
  const COURSES = { walk: { key: "walk", label: "걷기 3.2km", km: 3.2, act: "walk" }, run: { key: "run", label: "뛰기 5km", km: 5, act: "run" } };

  // ---------- safe DOM helper ----------
  function el(tag, props, ...kids) {
    const n = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (k === "class") n.className = v; else if (k === "style") Object.assign(n.style, v); else n.setAttribute(k, v);
    }
    for (const c of kids) if (c != null) n.append(c instanceof Node ? c : String(c));
    return n;
  }
  const clear = (n) => { while (n.firstChild) n.removeChild(n.firstChild); };
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const num = (v, lo, hi) => { const x = Number(v); return Number.isFinite(x) && x >= lo && x <= hi ? x : null; };
  const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return (h ? h + ":" + String(m).padStart(2, "0") : String(m).padStart(2, "0")) + ":" + String(x).padStart(2, "0"); };
  const fmtMin = (m) => { m = Math.round(m); return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`; };
  const f1 = (x) => (Math.round(x * 10 + 1e-6) / 10).toFixed(1);

  // ---------- prefs ----------
  const prefs = Object.assign({ mode: "nowatch", course: "walk", weight: null, age: null, gps: true, bib: "" }, load(K.prefs, {}));
  // 등록번호(배번): optional, stored on this phone only (oncorun.prefs.v1), never sent anywhere
  const BIB_RE = /^[0-9A-Za-z-]{1,12}$/; const cleanBib = (v) => String(v || "").trim().replace(/\s+/g, "").toUpperCase().slice(0, 12);
  if (!BIB_RE.test(prefs.bib || "")) prefs.bib = "";
  if (!["walk","run"].includes(prefs.course)) prefs.course = "walk";
  if (!["A", "B", "C"].includes(prefs.avatar)) prefs.avatar = OncoMap.AVATAR_THEME; // 아바타 색 (노랑/라임/코랄), this phone only
  const savePrefs = () => save(K.prefs, prefs);
  function course() {
    return COURSES[prefs.course];
  }
  const hrMax = () => (num(prefs.age, 10, 100) ? 220 - prefs.age : null);
  function hrZone(bpm) { const mx = hrMax(); if (!mx || !bpm) return null; const p = bpm / mx;
    return { pct: p * 100, zone: p >= 0.77 ? I.ZONES.vigorous : p >= 0.64 ? I.ZONES.moderate : I.ZONES.light }; }

  // ---------- setup UI ----------
  function setChecked(sel, attr, val) { document.querySelectorAll(sel).forEach((b) => b.setAttribute("aria-checked", String(b.dataset[attr] === val))); }
  function renderSetup() {
    setChecked("[data-mode]", "mode", prefs.mode); setChecked("[data-course]", "course", prefs.course); setChecked("[data-avatar]", "avatar", prefs.avatar);
    $("watchPanel").hidden = prefs.mode !== "watch";
    if (document.activeElement !== $("bib")) $("bib").value = prefs.bib || ""; $("useGps").checked = !!prefs.gps;
    renderHrRange(); renderTarget();
  }
  // age/weight fields are filled from prefs ONCE (at start). Re-rendering never writes them back,
  // so a half-typed value (e.g. '5' on the way to '55') is never wiped.
  function fillNumFields() { $("age").value = prefs.age ?? ""; $("weight").value = prefs.weight ?? ""; }
  function renderHrRange() {
    const mx = hrMax();
    $("hrRange").textContent = mx ? `최대 심박수 약 ${mx} · 중강도 ${Math.round(mx * 0.64)}~${Math.round(mx * 0.76)} · 고강도 ${Math.round(mx * 0.77)}+ bpm` : "나이를 넣으면 심박 구간이 보여요.";
  }
  // ---------- course map (official course image + traced route, same-origin, offline) ----------
  const MAPS = {}; const geo = (key) => (MAPS[key] ||= new OncoMap.Course(window.ONCORUN_COURSES[key]));
  let previewKey = null, previewMap = null;
  // Home course card: my bib avatar (or a '배번' placeholder) walks/runs the selected course as a looping PREVIEW (rAF, ~13 s a lap,
  // short stop at FINISH). Static at START with reduced motion; paused off-screen / page hidden. While measuring: my real (or estimated) position.
  const RM = (() => { try { return matchMedia("(prefers-reduced-motion: reduce)"); } catch { return { matches: false }; } })();
  const DEMO = { raf: 0, t0: 0, phase: 0, vis: true, LAP: 13000, HOLD: 1600 };
  const previewCourse = () => (S.running && S.course ? COURSES[S.course.key || (S.course.act === "run" ? "run" : "walk")] : course());
  function demoFrame(now) {
    DEMO.raf = 0; if (!previewMap || S.running || RM.matches || !DEMO.vis || $("setup").hidden || document.visibilityState === "hidden") return;
    const t = Math.max(0, now - DEMO.t0) % (DEMO.LAP + DEMO.HOLD), k = Math.min(1, t / DEMO.LAP), e = 0.8 * k + 0.2 * k * k * (3 - 2 * k);
    previewMap.draw(previewMap.course.plen * e); previewMap.setKm(previewCourse().km * 1000 * e); DEMO.raf = requestAnimationFrame(demoFrame);
  }
  function demoStop() { if (DEMO.raf) { cancelAnimationFrame(DEMO.raf); DEMO.raf = 0; DEMO.phase = Math.max(0, performance.now() - DEMO.t0); } }
  function demoStart() { if (DEMO.raf) return; DEMO.t0 = performance.now() - DEMO.phase; DEMO.raf = requestAnimationFrame(demoFrame); }
  function previewSync() {
    if (!previewMap) return;
    const chip = $("mapChip"), sv = previewMap.svg;
    if (S.running) { // real position from the running session (same course), never the demo
      demoStop(); sv.classList.remove("mDemo");
      const fix = !!(M.view && M.snap && G.id != null), est = fix ? mapEstimate() : null, pos = fix ? est ?? M.prev : null;
      previewMap.setProgress(pos ?? 0, "#00215D", { estimate: pos == null || est != null }); previewMap.setKm(est != null ? est : G.dist, pos == null || est != null);
      const t = pos == null ? "측정 중 · 위치 찾는 중" : est != null ? "● 내 위치 (추정)" : "● 내 위치";
      if (chip.textContent !== t) chip.textContent = t; chip.className = "chip live"; return;
    }
    chip.textContent = "미리보기"; chip.className = "chip"; sv.classList.add("mDemo");
    cancelAnimationFrame(previewMap.anim); previewMap.anim = 0; previewMap.target = null;
    previewMap.avatar.classList.remove("est"); previewMap.ring.setAttribute("stroke", "#00215D"); previewMap.avatar.setAttribute("visibility", "visible");
    if (RM.matches) { demoStop(); DEMO.phase = 0; previewMap.draw(0); previewMap.setKm(0); return; } // reduced motion: stand still at START
    if (previewMap.shown == null) { previewMap.draw(0); previewMap.setKm(0); }
    if (DEMO.vis && !$("setup").hidden && document.visibilityState !== "hidden") demoStart(); else demoStop();
  }
  const previewBib = () => { renderExSum(); if (!previewMap) return; previewMap.setBib(prefs.bib); previewSync(); };
  // home: one-line summary of 운동 설정 (opens the tab)
  function renderExSum() {
    const c = course(), { lo, hi } = I.MOD_BAND, goal = c.act === "walk" ? `🎯 목표 ${Math.round(I.minutesFor(c.km, hi))}~${Math.round(I.minutesFor(c.km, lo))}분` : "🎯 목표 빠르게 걷기";
    const t = [goal, prefs.mode === "watch" ? "⌚ 워치 있음" : "📱 휴대폰만", prefs.bib ? `배번 ${prefs.bib}` : "배번 없음"].join(" · ");
    $("exSumText").textContent = t; $("exSummary").setAttribute("aria-label", `운동 설정 열기 · ${t.replace(/[🎯⌚📱]\s?/gu, "")}`);
  }
  function renderPreview() {
    const c = previewCourse(); if (previewKey === c.key) return previewSync(); previewKey = c.key;
    demoStop(); DEMO.phase = 0; // new course → lap starts at START
    previewMap = new OncoMap.CourseMap($("mapPreview"), geo(c.key), { act: c.act, bib: prefs.bib, ph: "배번", scale: 1.8, theme: prefs.avatar }); previewBib();
    $("courseTitle").textContent = `${c.label} 공식 코스`;
    $("courseSteps").textContent = (geo(c.key).c.steps || []).join(" → ");
  }
  if ("IntersectionObserver" in window) new IntersectionObserver((es) => { DEMO.vis = es[es.length - 1].isIntersecting; previewSync(); }).observe($("mapPreview"));
  document.addEventListener("visibilitychange", () => previewSync());
  if (RM.addEventListener) RM.addEventListener("change", () => previewSync());
  const M = { view: null, prev: null, trail: [], snap: null, off: false, fixAt: 0 };
  function mapStart(resume) {
    const c = S.course; if (!c.key) c.key = c.act === "run" ? "run" : "walk";
    M.view = new OncoMap.CourseMap($("mapLive"), geo(c.key), { act: c.act, live: true, bib: prefs.bib, theme: prefs.avatar });
    if (!resume) M.prev = null; M.trail = []; M.snap = null; M.off = false; M.fixAt = elapsed(); mapInfo();
  }
  function mapOnFix(lat, lng) {
    if (!M.view) return;
    const sn = M.view.course.snap([lat, lng], M.prev, mapEstimate());
    M.off = sn.d > 60; if (!M.off) { M.prev = sn.along; M.fixAt = elapsed(); } M.snap = sn; mapInfo();
  }
  // No on-route fix for a while (web lock mode: GPS sleeps with the screen): estimate from my own average pace so far.
  // Only forward, never past the finish; null when there is nothing sensible to estimate from.
  function mapEstimate() {
    if (!M.view || M.prev == null || S.paused) return null;
    const e = elapsed(), since = e - M.fixAt; if (since < 20 || M.prev < 100 || M.fixAt < 60) return null;
    const vmax = S.course.act === "run" ? 4.5 : 2.2, rate = Math.max(0.5, Math.min(vmax, M.prev / M.fixAt));
    return Math.min(M.view.course.len * 0.98, M.prev + rate * since);
  }
  function mapInfo(zoneColor) {
    if (!M.view) return;
    if (!$("setup").hidden) previewSync(); // home card mirrors my real position while measuring
    const C = M.view.course, haveFix = M.snap && G.id != null, est = haveFix ? mapEstimate() : null, pos = est ?? M.prev;
    M.view.setProgress(haveFix && pos != null ? pos : null, zoneColor, { estimate: est != null });
    if (haveFix && pos != null) M.view.setKm(est != null ? est : G.dist, est != null); // km pill under the bib: measured distance (lock-mode estimate: '약 …km')
    $("mapOff").hidden = !(haveFix && M.off);
    if (!haveFix) { $("mapProg").textContent = S.gps && G.id != null ? "GPS 신호를 찾으면 내 위치가 보여요" : "GPS가 꺼져 있어 코스만 보여요"; return; }
    const frac = Math.max(0, Math.min(1, (pos ?? 0) / C.len));
    $("mapProg").textContent = `${est != null ? "약 " : ""}${f1(frac * S.course.km)} / ${S.course.km}km · ${Math.round(frac * 100)}%${est != null ? " (추정)" : ""}`;
  }
  const toggleBig = (on) => { $("mapWrap").classList.toggle("big", on); $("mapClose").hidden = !on; document.body.style.overflow = on ? "hidden" : ""; if (M.view) M.view.setBig(on);
    if (on && M.view && M.view.avatarXY) { const el = $("mapLive"), sv = el.querySelector("svg"); requestAnimationFrame(() => { el.scrollTop = Math.max(0, M.view.avatarXY[1] / M.view.H * sv.getBoundingClientRect().height - el.clientHeight / 2); }); } };
  const togglePreview = (on) => { $("mapCard").classList.toggle("big", on); $("previewClose").hidden = !on; document.body.style.overflow = on ? "hidden" : ""; };
  $("mapPreview").addEventListener("click", () => togglePreview(!$("mapCard").classList.contains("big")));
  $("mapPreview").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("mapPreview").click(); } });
  $("previewClose").addEventListener("click", (e) => { e.stopPropagation(); togglePreview(false); });
  $("mapLive").addEventListener("click", () => toggleBig(!$("mapWrap").classList.contains("big")));
  $("mapLive").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("mapLive").click(); } });
  $("mapClose").addEventListener("click", (e) => { e.stopPropagation(); toggleBig(false); });

  function renderTarget() {
    renderPreview(); renderExSum();
    const c = course(), box = $("targetCard"); clear(box);
    const { lo, hi } = I.MOD_BAND, tFast = I.minutesFor(c.km, hi), tSlow = I.minutesFor(c.km, lo);
    box.append(el("div", { class: "tHead" }, el("span", null, "🎯 중강도 목표"), el("b", null, c.act === "walk" ? `${Math.round(tFast)}~${Math.round(tSlow)}분` : "빠르게 걷기")));
    if (c.act !== "walk") box.append(el("p", { class: "small" }, `뛰면 대부분 고강도 · 중강도는 걷기 ${Math.round(tFast)}~${Math.round(tSlow)}분`));
    const rows = c.act === "walk"
      ? [["light", "4km/h 이하", `${Math.round(I.minutesFor(c.km, 4))}분 넘게`], ["moderate", `${lo}~${hi}km/h`, `${Math.round(tFast)}~${Math.round(tSlow)}분`], ["vigorous", "7km/h 이상", `${Math.round(I.minutesFor(c.km, 7))}분 이내`]]
      : [["moderate", `걷기 ${lo}~${hi}km/h`, `${Math.round(tFast)}~${Math.round(tSlow)}분`], ["vigorous", "조깅 8km/h", `약 ${Math.round(I.minutesFor(c.km, 8))}분`], ["vigorous", "달리기 9.7km/h", `약 ${Math.round(I.minutesFor(c.km, 9.7))}분`]];
    for (const [z, a, b] of rows) box.append(el("div", { class: "row" }, el("span", null, el("i", { class: "dot", style: { background: I.ZONES[z].color } }), `${I.ZONES[z].label} · ${a}`), el("b", null, b)));
  }
  document.querySelectorAll("[data-avatar]").forEach((b) => b.addEventListener("click", () => { prefs.avatar = b.dataset.avatar; savePrefs();
    setChecked("[data-avatar]", "avatar", prefs.avatar); for (const m of [previewMap, M.view]) if (m) m.setTheme(prefs.avatar); })); // applies instantly (home preview + measuring map)
  document.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => { prefs.mode = b.dataset.mode; savePrefs(); renderSetup(); }));
  document.querySelectorAll("[data-course]").forEach((b) => b.addEventListener("click", () => { prefs.course = b.dataset.course; savePrefs(); renderSetup(); }));
  // numeric fields: free typing (type=text + numeric keypad). Only digits (and one '.' for weight) are kept;
  // the range is checked when the value is used / on change, never by rewriting the field mid-typing.
  function cleanNum(el, maxLen, dec) {
    let v = el.value.normalize("NFKC").replace(/,/g, ".");
    v = dec ? v.replace(/[^0-9.]/g, "").replace(/\.(?=.*\.)/g, "").replace(/^(\d*\.\d).*$/, "$1") : v.replace(/\D/g, "");
    v = v.slice(0, maxLen); if (v !== el.value) el.value = v; return v;
  }
  function numField(id, errId, lo, hi, dec, onVal) {
    const el = $(id), err = $(errId);
    const mark = (bad) => { err.hidden = !bad; el.setAttribute("aria-invalid", bad ? "true" : "false"); };
    el.addEventListener("input", () => { const v = cleanNum(el, dec ? 5 : 3, dec); const x = num(v, lo, hi); onVal(x); if (x != null || v === "") mark(false); });
    el.addEventListener("change", () => { const v = cleanNum(el, dec ? 5 : 3, dec); mark(v !== "" && num(v, lo, hi) == null); });
  }
  numField("weight", "weightErr", 25, 200, true, (x) => { prefs.weight = x; savePrefs(); });
  numField("age", "ageErr", 10, 100, false, (x) => { prefs.age = x; savePrefs(); renderHrRange(); renderTarget(); });
  $("useGps").addEventListener("change", (e) => { prefs.gps = e.target.checked; savePrefs(); });
  $("bib").addEventListener("input", (e) => {
    const v = cleanBib(e.target.value), okv = !v || BIB_RE.test(v);
    $("bibErr").hidden = okv; e.target.setAttribute("aria-invalid", okv ? "false" : "true");
    if (okv) { prefs.bib = v; savePrefs(); previewBib(); }
  });
  $("bib").addEventListener("blur", (e) => { if (BIB_RE.test(cleanBib(e.target.value)) || !e.target.value.trim()) e.target.value = prefs.bib || ""; });

  // ---------- heart rate: manual entry only (no Bluetooth/watch auto-connect — user decision 2026-10-23) ----------
  const hr = { bpm: null, at: 0, src: null, sum: 0, n: 0 }; // running average only (no per-reading list)
  function setHr(bpm, src) {
    const v = num(bpm, 30, 230); if (!v) return false;
    hr.bpm = Math.round(v); hr.at = Date.now(); hr.src = src; if (S.running) { hr.sum += hr.bpm; hr.n++; } renderHr(); return true;
  }
  $("hrSave").addEventListener("click", () => { const inp = $("hrManual"); if (setHr(inp.value, "manual")) inp.value = ""; else alert("심박수는 30~230 사이 숫자로 넣어 주세요."); });
  $("hrManual").addEventListener("input", (e) => cleanNum(e.target, 3, false));
  $("hrManual").addEventListener("keydown", (e) => { if (e.key === "Enter") $("hrSave").click(); });
  function renderHr() {
    $("hrCard").hidden = prefs.mode !== "watch"; if (prefs.mode !== "watch") return;
    const stale = Date.now() - hr.at > 5 * 60e3;
    $("hrNum").textContent = hr.bpm && !stale ? hr.bpm : "–";
    const z = hr.bpm && !stale ? hrZone(hr.bpm) : null, zb = $("hrZone");
    zb.className = "hrZone" + (z ? " " + z.zone.key : "");
    zb.textContent = z ? `${z.zone.label} · ${Math.round(z.pct)}%` : hrMax() ? "–" : "나이 입력 필요";
    $("hrSrc").textContent = hr.bpm ? `직접 입력 · ${fmtTime((Date.now() - hr.at) / 1000)} 전` : "워치 화면의 심박수를 보고 입력하세요. (워치 자동 연결은 안 돼요)";
  }

  const NATIVE = () => !!(window.OncorunNative && window.OncorunNative.isNative);
  const BG_GPS = () => NATIVE() && !!window.OncorunNative.backgroundGps; // Android app: GPS keeps running with the screen locked
  const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const nativeStatus = () => { try { window.OncorunNative && window.OncorunNative.setTracking && window.OncorunNative.setTracking({ paused: S.paused, elapsedMs: elapsed() * 1000 }); } catch {} };
  // ---------- session / timer ----------
  const S = { running: false, paused: false, startTs: 0, accMs: 0, segStart: 0, course: null, mode: "nowatch", gps: false, away: false }; // away: measuring in the background while home is shown
  const elapsed = () => (S.accMs + (S.running && !S.paused ? Date.now() - S.segStart : 0)) / 1000;
  const persistActive = () => save(K.active, { ...S, hrSum: hr.sum, hrN: hr.n, gpsDist: G.dist });
  let tick = null, wake = null;
  // Wake Lock: Android app always (keep-awake is nicer, but GPS works locked too). Web (iPhone/Android browser):
  // only while the optional 절전 화면 is on — by default the phone may lock to save battery ('잠금 모드').
  const wantWake = () => NATIVE() || SV.on;
  async function wakeOn() {
    if (!wantWake()) return false;
    try { if ("wakeLock" in navigator && document.visibilityState === "visible") { if (wake && !wake.released) return true; wake = await navigator.wakeLock.request("screen"); $("wakeBadge").hidden = false; wake.addEventListener("release", () => { $("wakeBadge").hidden = true; }); return true; } } catch {}
    return false;
  }
  function wakeOff() { try { wake && wake.release(); } catch {} wake = null; $("wakeBadge").hidden = true; }
  document.addEventListener("visibilitychange", () => { if (S.running && !S.paused && document.visibilityState === "visible") { wakeOn(); checkGap(); } });
  // ---------- 잠금 모드 (web): the phone may lock; on return, explain gently (time is wall-clock, result uses official km / time)
  let lastSeen = 0;
  function checkGap() {
    const now = Date.now(), gap = lastSeen ? now - lastSeen : 0; lastSeen = now;
    if (!S.running || S.paused || BG_GPS() || gap < 30000) return;
    const n = Math.max(1, Math.round(gap / 60000));
    $("gapText").textContent = `🔒 화면이 잠겨 있던 약 ${n}분 동안은 실시간 속도 대신 전체 시간으로 강도를 계산해요. 시간은 그대로 재고 있어요.`;
    $("gapNote").hidden = false;
    if (S.gps && G.id != null) { G.startedAt = now; G.ok = false; $("gpsStatus").textContent = "GPS 다시 찾는 중 · 시간은 계속"; }
  }
  $("gapClose").addEventListener("click", () => { $("gapNote").hidden = true; });
  function lockNoteText() {
    if (BG_GPS()) return ["🔒 화면이 잠겨도 측정이 계속돼요.", "휴대폰을 주머니에 넣어도 괜찮아요. 알림창에 ‘측정 중’이 보여요."];
    // web (iPhone Safari and Android Chrome alike): the browser pauses GPS while the screen is off → 잠금 모드
    if (/Android/i.test(navigator.userAgent || "")) return ["🔒 잠그고 주머니에 넣어도 돼요", "안드로이드 크롬도 화면이 꺼지면 GPS가 잠시 멈춰요. 위치는 흐리게 짐작해요 · 결승선에서 🏁 완주"];
    return ["🔒 잠그고 주머니에 넣어도 돼요", "시간은 계속 재요 · 결승선에서 🏁 완주"];
  }

  const TABS = ["setup", "exercise", "records", "settings"];
  function show(id) { for (const s of [...TABS, "live", "summary"]) $(s).hidden = s !== id; window.scrollTo(0, 0);
    if (S.running) S.away = id !== "live";
    if (id === "live") histMark("live"); else if (id === "summary") histMark("summary"); else if (id !== "setup") histMark("tab");
    const tabbed = TABS.includes(id); $("tabBar").hidden = !tabbed; document.body.classList.toggle("hasTabs", tabbed);
    document.querySelectorAll("#tabBar .tab").forEach((t) => { if (t.dataset.tab === id) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current"); });
    renderBanner(); if (previewMap) previewSync(); } // pause/resume the home preview right away (IntersectionObserver is async)
  function openTab(id) { if (id === "setup") return goHome(); closeHelp(); show(id); if (id === "records") renderHistory(); }
  document.querySelectorAll("#tabBar .tab").forEach((t) => t.addEventListener("click", () => openTab(t.dataset.tab)));
  $("exSummary").addEventListener("click", () => openTab("exercise"));
  // ---------- 도움말 bottom sheet: every longer explanation lives here ('?' / 자세히 / › rows) ----------
  const helpOpen = () => !$("helpSheet").hidden;
  let helpFrom = null;
  function openHelp(sec) {
    helpFrom = document.activeElement; $("helpSheet").hidden = false; document.body.style.overflow = "hidden";
    const body = $("helpBody"), t = sec ? (sec === "faq" ? $("faqCard") : $("help-" + sec)) : null;
    body.scrollTop = t ? t.offsetTop - body.offsetTop - 4 : 0; $("helpPanel").focus();
  }
  function closeHelp() { if (!helpOpen()) return; $("helpSheet").hidden = true; document.body.style.overflow = ""; if (helpFrom && helpFrom.focus && document.contains(helpFrom)) helpFrom.focus(); }
  $("helpBtn").addEventListener("click", () => openHelp());
  document.querySelectorAll("[data-help]").forEach((b) => b.addEventListener("click", () => openHelp(b.dataset.help)));
  $("helpClose").addEventListener("click", closeHelp); $("helpDim").addEventListener("click", closeHelp);
  $("helpPanel").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); closeHelp(); } });
  // ---------- 측정 중 banner (any non-measuring screen while a session runs) · start button guard ----------
  function renderBanner() {
    const on = S.running && $("live").hidden;
    $("runBanner").hidden = !on; document.body.classList.toggle("measuringAway", on);
    const sb = $("startBtn"), lbl = S.running ? "● 측정 중인 코스로 돌아가기" : "▶ 시작";
    if (sb.textContent !== lbl) sb.textContent = lbl; sb.classList.toggle("resume", S.running); $("startNote").hidden = !S.running;
    if (!on) return;
    $("rbCourse").textContent = `${S.course.label}${S.paused ? " · 일시정지" : ""}`;
    $("rbTime").textContent = fmtTime(elapsed());
    $("rbDist").textContent = S.gps ? `${f1(G.dist / 1000)}km` : "GPS 꺼짐";
  }
  function backToLive() {
    if (!S.running) return;
    togglePreview(false); show("live"); render(); mapInfo(); persistActive(); $("backBtn").focus();
  }
  $("runBanner").addEventListener("click", backToLive);
  function start(resume) {
    if (!resume && S.running) return backToLive(); // one session at a time: never start a second course on top
    if (!resume) Object.assign(S, { running: true, paused: false, startTs: Date.now(), accMs: 0, segStart: Date.now(), course: course(), mode: prefs.mode, gps: !!prefs.gps, away: false }), (hr.sum = 0), (hr.n = 0), (G.dist = 0);
    $("liveCourse").textContent = `${S.course.label} · ${S.mode === "watch" ? "⌚ 워치 있음" : "📱 워치 없음"}`;
    show("live"); renderHr(); updatePause(); mapStart(resume);
    { const [t1, t2] = lockNoteText(); $("lockTitle").textContent = t1; $("lockText").textContent = t2; $("lockNote").hidden = false;
      $("lockNote").classList.toggle("ok", BG_GPS()); $("gapNote").hidden = true; lastSeen = Date.now(); }
    if (S.gps) gpsStart(); else gpsOff("GPS 꺼짐 · 시간만 재요");
    wakeOn(); clearInterval(tick); tick = setInterval(() => { checkGap(); render(); renderBanner(); }, 1000); render(); persistActive(); nativeStatus();
  }
  function updatePause() { $("pauseBtn").textContent = S.paused ? "▶ 계속" : "⏸ 일시정지"; $("timer").classList.toggle("paused", S.paused); }
  $("startBtn").addEventListener("click", () => (S.running ? backToLive() : start(false)));
  $("pauseBtn").addEventListener("click", () => {
    if (S.paused) { S.paused = false; S.segStart = Date.now(); lastSeen = Date.now(); wakeOn(); } else { S.accMs += Date.now() - S.segStart; S.paused = true; G.win = []; G.last = null; }
    updatePause(); persistActive(); render(); nativeStatus();
  });
  $("cancelBtn").addEventListener("click", () => openSheet()); // 측정 끝내기: 계속 / 저장하고 끝내기 / 기록 없이 끝내기
  // end of a session: GPS watch (Android: TrackerService) off, wake lock / 절전 화면 off, nothing carried over to the next one
  function stop() { closeSheet(); saverOff(); toggleBig(false); M.trail = []; M.view = null; M.prev = null; M.snap = null; M.off = false; clearInterval(tick); tick = null; gpsStop();
    S.running = false; S.paused = false; S.away = false; localStorage.removeItem(K.active); wakeOff(); $("gapNote").hidden = true;
    Object.assign(G, { dist: 0, kmh: null, acc: null, ok: false, gaps: 0, rej: 0 }); hr.sum = 0; hr.n = 0; renderBanner(); }

  // ---------- GPS (smoothed over ~12 s) ----------
  const G = { id: null, win: [], last: null, rej: 0, dist: 0, kmh: null, acc: null, ok: false, startedAt: 0, gaps: 0 };
  const GAP = 20000; // no fix for >20 s (screen locked on iPhone/browser): restart the distance anchor instead of adding a straight line
  const WIN = 12000, MAX_ACC = 30;
  function hav(a, b) { const R = 6371000, r = Math.PI / 180, dLa = (b.lat - a.lat) * r, dLo = (b.lng - a.lng) * r;
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }
  function gpsOff(msg) { G.ok = false; G.kmh = null; $("gpsStatus").textContent = msg; }
  function gpsStart() {
    G.gaps = 0;
    if (!("geolocation" in navigator)) return gpsOff("GPS를 쓸 수 없어요 · 시간만 재요");
    gpsStop(); G.startedAt = Date.now(); $("gpsStatus").textContent = "GPS 찾는 중…";
    G.id = navigator.geolocation.watchPosition(onPos, (e) => {
      if (e.code === 1) { gpsStop(); M.snap = null; mapInfo(); gpsOff("위치 권한이 없어 시간만 재요"); }
      else $("gpsStatus").textContent = "GPS 약함 · 시간은 계속";
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  }
  function gpsStop() { if (G.id != null) navigator.geolocation.clearWatch(G.id); G.id = null; G.win = []; G.last = null; }
  function onPos(p) {
    // fix time: the device timestamp (Android app replays fixes buffered while locked), else arrival time
    const now = Date.now(), ts = Number(p.timestamp), c = p.coords, t = Number.isFinite(ts) && Math.abs(now - ts) < 15 * 60000 ? ts : now; G.acc = c.accuracy;
    if (!S.running || S.paused) return;
    const lastT = G.win.length ? G.win[G.win.length - 1].t : G.last ? G.last.t : 0;
    if (lastT && t <= lastT) return; // duplicate / out of order
    if (lastT && t - lastT > GAP) { G.win = []; G.last = null; G.rej = 0; G.gaps++; }
    if (!(c.accuracy <= MAX_ACC)) { $("gpsStatus").textContent = `GPS 약함(±${Math.round(c.accuracy)}m) · 시간은 계속`; return; }
    const pt = { lat: c.latitude, lng: c.longitude, t, spd: c.speed != null && c.speed >= 0 ? c.speed * 3.6 : null };
    // reject single-fix jumps (>30 km/h vs previous fix); after 3 in a row accept the new place as a restart
    const prev = G.win[G.win.length - 1];
    if (prev) { const dd = hav(prev, pt), dtt = (t - prev.t) / 1000; if (dtt > 0 && dd / dtt * 3.6 > 30) { if (++G.rej < 3) return; G.win = []; G.last = null; } }
    G.rej = 0;
    // distance from an anchor that only moves once we are clearly beyond GPS noise
    const gate = Math.max(5, c.accuracy);
    if (!G.last) G.last = pt; else { const d = hav(G.last, pt), dt = (t - G.last.t) / 1000; if (d >= gate) { if (dt > 0 && d / dt * 3.6 < 30) G.dist += d; G.last = pt; } }
    G.win.push(pt); while (G.win.length && t - G.win[0].t > WIN) G.win.shift();
    // speed = net displacement over the window (jitter cancels); tiny movement = 0 ('멈춤'); blend with device speed
    const span = G.win.length > 1 ? (G.win[G.win.length - 1].t - G.win[0].t) / 1000 : 0;
    const disp = G.win.length > 1 ? hav(G.win[0], G.win[G.win.length - 1]) : 0;
    const sp = G.win.filter((w) => w.spd != null).map((w) => w.spd);
    const geo = span >= 4 ? (disp < Math.max(4, 0.6 * c.accuracy) ? 0 : (disp / span) * 3.6) : null, dev = sp.length ? sp.reduce((a, b) => a + b, 0) / sp.length : null;
    G.kmh = dev != null && geo != null ? (dev + geo) / 2 : dev ?? geo; G.ok = G.kmh != null;
    mapOnFix(pt.lat, pt.lng);
    if (p.oncorunReplay) return; // catching up after the screen was locked: update state only, draw once at the end
    $("gpsStatus").textContent = `GPS ±${Math.round(c.accuracy)}m`;
    render();
  }

  // ---------- 절전 화면: black, big text, repaint every 3 s, tap to exit (optional on every platform) ----------
  const SV = { on: false, timer: null, last: "" };
  async function saverOn() {
    SV.on = true; document.body.classList.add("saverOn"); $("saver").hidden = false; SV.last = "";
    const ok = await wakeOn();
    $("svWake").textContent = ok || NATIVE() ? "화면이 켜진 채로 있어요 · 화면을 누르면 돌아가요" : "이 휴대폰은 화면 켜짐 유지를 지원하지 않아요. 자동 잠금으로 화면이 꺼질 수 있어요 · 누르면 돌아가요";
    saverPaint(); clearInterval(SV.timer); SV.timer = setInterval(saverPaint, 3000);
  }
  function saverOff() {
    if (!SV.on) return; SV.on = false; clearInterval(SV.timer); SV.timer = null;
    document.body.classList.remove("saverOn"); $("saver").hidden = true; if (!NATIVE()) wakeOff(); if (S.running) render();
  }
  function saverPaint() {
    if (!SV.on) return;
    const z = Object.values(I.ZONES).find((x) => x.label === $("zoneBig").textContent);
    const prog = $("mapProg").textContent, km = /km/.test(prog) ? prog.split(" · ")[0] : `${S.course ? S.course.km : ""}km 코스`;
    const v = [$("speedNum").textContent, z ? z.label : $("zoneBig").textContent, z ? z.talk : "말하기 테스트로 강도를 확인하세요", fmtTime(elapsed()), km, z ? z.key : "none"];
    const key = v.join("|"); if (key === SV.last) return; SV.last = key; // repaint only when something changed
    $("svSpeed").textContent = v[0]; $("svZone").textContent = v[1]; $("svZone").className = "svZone sv-" + v[5]; $("svTalk").textContent = v[2]; $("svTime").textContent = v[3]; $("svKm").textContent = v[4];
  }
  $("saverBtn").addEventListener("click", saverOn);
  $("saver").addEventListener("click", saverOff);
  $("saver").addEventListener("keydown", (e) => { if (e.key === "Escape" || e.key === "Enter" || e.key === " ") saverOff(); });

  // ---------- live render ----------
  function render() {
    if (!S.running) return;
    if (SV.on) { if (Math.floor(elapsed()) % 3 !== 0) return; } // 절전 화면: compute only every ~3 s (nothing visible behind it)
    const e = elapsed(); $("timer").textContent = fmtTime(e);
    const card = $("speedCard"); let z = null;
    if (G.ok && G.kmh != null && !S.paused) {
      const kmh = G.kmh < 0.8 ? 0 : G.kmh, met = I.metFor(S.course.act, kmh); z = kmh ? I.zoneFor(met) : null;
      $("speedNum").textContent = f1(kmh); $("paceNow").textContent = I.paceStr(kmh); $("metNow").textContent = kmh ? f1(met) : "–";
      $("zoneBig").textContent = z ? z.label : "멈춤";
    } else {
      $("speedNum").textContent = "–"; $("paceNow").textContent = "–"; $("metNow").textContent = "–";
      $("zoneBig").textContent = S.paused ? "일시정지" : S.gps && G.id != null ? "GPS 찾는 중…" : "시간만 측정 중";
      if (S.gps && G.id != null && !G.ok && Date.now() - G.startedAt > 30000) $("gpsStatus").textContent = "GPS 약함 · 시간만 재요";
    }
    card.className = "speed zone-" + (z ? z.key : "none");
    mapInfo(z ? z.color : "#475569");
    { const t = z ? `🗣️ ${z.talk}` : "🗣️ 말하기 테스트"; if ($("talkNow").textContent !== t) $("talkNow").textContent = t; }
    { const d = S.gps && G.dist > 0 ? (G.dist / 1000).toFixed(2) + "km" : "–"; if ($("liveDist").textContent !== d) $("liveDist").textContent = d; }
    const early = e < 180 && G.dist < 300; $("bandCard").hidden = early; if (!early) renderBand(e); if (S.mode === "watch") renderHr();
    if (Math.floor(e) % 5 === 0) persistActive();
  }
  // finish-time band: where would I land if I crossed the line now?
  function renderBand(e) {
    const c = S.course, bar = $("bar"); clear(bar);
    const tV = c.act === "walk" ? I.minutesFor(c.km, 7.0) : I.minutesFor(c.km, I.VIG_RUN_FROM);
    const tM = I.minutesFor(c.km, I.MOD_BAND.hi), tL = I.minutesFor(c.km, c.act === "walk" ? 4.0 : I.MOD_BAND.lo);
    const max = tL * 1.35, segs = c.act === "walk"
      ? [["vigorous", 0, tV], ["moderate", tV, tL], ["light", tL, max]]
      : [["vigorous", 0, tV], ["moderate", tV, tL], ["light", tL, max]];
    for (const [k, a, b] of segs) bar.append(el("div", { class: "seg2", style: { width: ((b - a) / max) * 100 + "%", background: I.ZONES[k].color } }, I.ZONES[k].label));
    for (const t of [tV, tL]) bar.append(el("span", { class: "tick", style: { left: (t / max) * 100 + "%" } }, `${Math.round(t)}분`));
    const m = e / 60; bar.append(el("span", { class: "marker", style: { left: Math.min(100, (m / max) * 100) + "%" } }));
    const z = I.zoneFor(I.metFor(c.act, c.km / Math.max(e / 3600, 1e-6)));
    $("bandNote").textContent = e < 60 ? `${c.label} 완주 시간 기준 강도표예요.` : `지금 ${c.km}km 결승선이라면 → ${z.label} (평균 시속 ${f1(c.km / (e / 3600))}km)`;
  }

  // ---------- finish ----------
  // 🏁 완주 (→ result screen) and '기록 저장하고 홈으로' (→ home) share the same rules. Returns false if the user chose to keep going.
  function finishSession(toHome) {
    if (!S.running) return false;
    const secs = elapsed(), c = S.course, avg = c.km / Math.max(secs / 3600, 1e-6);
    if (secs < 60 || avg > (c.act === "walk" ? 12 : 25)) { // e.g. 10 s would be 1,000+ km/h → not a real finish
      if (!confirm(`기록이 너무 짧아요 (${fmtTime(secs)}). ${c.km}km를 다 돌기엔 짧아서 주간 목표에는 넣지 않아요. 측정을 끝낼까요?`)) return false;
      stop(); if (toHome) goHome("기록이 너무 짧아서 저장하지 않았어요."); else showTooShort(secs, c); return true;
    }
    const r = I.summarize({ activity: c.act, km: c.km, seconds: secs, weightKg: num(prefs.weight, 25, 200) });
    const hrAvg = hr.n ? Math.round(hr.sum / hr.n) : null;
    const rec = { id: Date.now(), date: new Date().toISOString(), label: c.label, act: c.act, km: c.km, seconds: Math.round(secs), kmh: r.kmh, met: r.met, zone: r.zone, modEq: r.modEq, hrAvg, gpsKm: G.dist > 50 ? G.dist / 1000 : null, gpsGaps: G.gaps > 0, bib: prefs.bib || "" };
    const hist = load(K.hist, []); hist.unshift(rec); save(K.hist, hist.slice(0, 200));
    stop();
    if (toHome) goHome(`✅ 기록을 저장했어요 · ${rec.label} ${fmtTime(rec.seconds)} `); else { showSummary(rec, r); renderHistory(); }
    return true;
  }
  $("finishBtn").addEventListener("click", () => finishSession(false));
  function weekStart(d = new Date()) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  const weekTotal = () => load(K.hist, []).filter((h) => new Date(h.date) >= weekStart()).reduce((a, h) => a + (Number(h.modEq) || 0), 0);
  function showBib(b) { const ok = b && BIB_RE.test(String(b)); $("sumBib").hidden = !ok; $("sumBibNum").textContent = ok ? String(b) : ""; $("sumDate").textContent = new Date().toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric", weekday: "short" }); }
  function showTooShort(secs, c) {
    $("sumTitle").textContent = "측정을 끝냈어요"; const sz = $("sumZone"); sz.textContent = "기록이 너무 짧아요"; sz.style.background = "#475569";
    $("ringPct").textContent = "0%"; $("ringCap").textContent = "이번 운동 = 주 150분 중 0% (기록 안 함)"; $("ringFg").style.strokeDashoffset = "326.73";
    $("sumModEq").textContent = `${fmtTime(secs)} 동안 ${c.km}km를 완주하기는 어려워요. 이번 측정은 기록하지 않았어요.`;
    clear($("stats")); showBib(prefs.bib); $("sumLock").hidden = true; const wk = weekTotal(), rem = Math.max(0, 150 - wk);
    $("sumRemain").textContent = rem > 0 ? `이번 주 ${wk}분 · 남은 ${rem}분` : `이번 주 150분 목표 달성! (${wk}분) 👏`;
    $("sumNote").textContent = "코스를 끝까지 돈 뒤 ‘완주’를 눌러 주세요."; show("summary");
  }
  function showSummary(rec, r) {
    $("sumTitle").textContent = "수고하셨어요! 🎉"; const z = I.ZONES[r.zone], sz = $("sumZone"); sz.textContent = `${z.label} 운동이었어요`; sz.style.background = z.color;
    const pct = Math.min(100, r.pct); $("ringPct").textContent = `${Math.round(r.pct)}%`; $("ringCap").textContent = `이번 운동 = 주 150분 중 ${Math.round(r.pct)}%`;
    requestAnimationFrame(() => { $("ringFg").style.strokeDashoffset = String(326.73 * (1 - pct / 100)); });
    $("sumModEq").textContent = r.zone === "light" ? "가벼운 강도는 중강도 시간으로 세지 않아요. 조금 더 빠르게 걸어 보세요!"
      : `중강도 환산 ${r.modEq}분${r.zone === "vigorous" ? ` (고강도 ${Math.round(r.seconds / 60)}분 × 2)` : ""}`;
    const st = $("stats"); clear(st);
    const add = (k, v) => st.append(el("div", null, el("dt", null, k), el("dd", null, v)));
    showBib(rec.bib); add("코스", String(rec.label)); add("시간", fmtTime(r.seconds)); add("거리", `${rec.km}km`); add("평균 속도", `${f1(r.kmh)} km/h`); add("평균 페이스", `${r.pace} /km`);
    add("운동 강도", `약 ${f1(r.met)} MET`); add("중강도 환산", `${r.modEq}분`);
    if (r.kcal != null) add("소모 칼로리(추정치)", `약 ${Math.round(r.kcal)} kcal`);
    if (rec.hrAvg) { const hz = hrZone(rec.hrAvg); add("평균 심박", `${rec.hrAvg} bpm${hz ? ` · ${hz.zone.label}` : ""}`); }
    if (rec.gpsKm) add(rec.gpsGaps ? "GPS로 잰 거리(잠금 중 제외)" : "GPS 측정 거리", `${f1(rec.gpsKm)}km`);
    $("sumLock").hidden = !rec.gpsGaps;
    const wk = weekTotal(), rem = Math.max(0, 150 - wk);
    $("sumRemain").textContent = rem > 0 ? `이번 주 ${wk}분 · 남은 ${rem}분 = 하루 30분씩 ${Math.ceil(rem / 30)}일 더!` : `이번 주 150분 목표 달성! (${wk}분) 👏`;
    $("sumNote").textContent = "MET·칼로리는 추정치예요 · 몸의 느낌도 함께 보세요";
    show("summary");
  }
  $("againBtn").addEventListener("click", () => goHome());
  $("sumBack").addEventListener("click", () => goHome());

  // ---------- ← 이전 (홈으로) · Android back button · browser/phone back gesture ----------
  // While measuring, ← 이전 / back just shows the home screen and the session keeps running in the background
  // (timer, GPS / Android TrackerService, distance, map progress). A '● 측정 중' banner on top leads back.
  // Ending a session is only ever explicit: 🏁 완주, or '■ 측정 끝내기' → 저장하고 끝내기 / 기록 없이 끝내기.
  const HS = "oncorun"; let skipPop = false, toastT = null;
  function histMark(v) { try { const st = history.state; if (st && st[HS]) { if (st[HS] !== v) history.replaceState({ [HS]: v }, ""); } else history.pushState({ [HS]: v }, ""); } catch {} }
  function histLeave() { try { if (history.state && history.state[HS]) { skipPop = true; history.back(); } } catch {} } // drop our entry so back from home leaves normally
  const sheetOpen = () => !$("backSheet").hidden;
  function openSheet() {
    if (!S.running) return goHome();
    saverOff(); toggleBig(false);
    $("backText").textContent = `지금까지 ${fmtTime(elapsed())}${G.dist > 50 ? ` · ${f1(G.dist / 1000)}km` : ""}`;
    $("backSheet").hidden = false; document.body.style.overflow = "hidden"; $("backContinue").focus();
  }
  function closeSheet() { if (!sheetOpen()) return; $("backSheet").hidden = true; document.body.style.overflow = ""; if (!$("live").hidden) $("backBtn").focus(); }
  function toast(msg) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 5000); }
  function goHome(msg) {
    closeSheet(); closeHelp(); saverOff(); toggleBig(false); togglePreview(false); show("setup"); renderSetup(); renderHistory(); histLeave();
    if (S.running) persistActive(); // away = true is kept, so a reload / app restart comes back to home + banner
    if (msg) toast(msg);
  }
  // returns true when handled (Android: false on the home screen → the app is minimized; a running session keeps going)
  function backAction() {
    if (sheetOpen()) { closeSheet(); return true; }
    if (helpOpen()) { closeHelp(); return true; }
    if ($("mapWrap").classList.contains("big")) { toggleBig(false); return true; }
    if ($("mapCard").classList.contains("big")) { togglePreview(false); return true; }
    if (SV.on) { saverOff(); return true; }
    if ($("setup").hidden) { goHome(); return true; } // measuring screen → home (keeps measuring) · result → home
    return false;
  }
  $("backBtn").addEventListener("click", () => goHome());
  $("backContinue").addEventListener("click", closeSheet);
  $("backDim").addEventListener("click", closeSheet);
  $("backSave").addEventListener("click", () => { closeSheet(); finishSession(false); }); // same as 🏁 완주 (too short → asks)
  $("backDiscard").addEventListener("click", () => { stop(); goHome("측정을 끝냈어요. 이번 기록은 저장하지 않았어요."); });
  $("backPanel").addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); closeSheet(); return; }
    if (e.key !== "Tab") return; const b = [$("backContinue"), $("backSave"), $("backDiscard")], i = b.indexOf(document.activeElement);
    e.preventDefault(); b[(i + (e.shiftKey ? b.length - 1 : 1) + b.length) % b.length].focus(); // keep focus inside the dialog
  });
  window.addEventListener("popstate", () => {
    if (skipPop) { skipPop = false; return; }
    backAction(); // measuring → home (still measuring) · result → home · on home nothing of ours is left, so back leaves normally
  });
  if (window.OncorunNative) { window.OncorunNative.onBack = backAction; window.OncorunNative.isMeasuring = () => S.running; } // Android hardware back (native adapter → @capacitor/app)

  // ---------- history ----------
  function renderHistory() {
    const hist = load(K.hist, []), list = $("histList"); clear(list);
    const wk = weekTotal(); $("weekMin").textContent = String(wk); $("weekBar").style.width = Math.min(100, (wk / 150) * 100) + "%";
    if (!hist.length) list.append(el("li", null, "아직 기록이 없어요."));
    for (const h of hist.slice(0, 20)) {
      const z = I.ZONES[h.zone] || I.ZONES.light, d = new Date(h.date);
      const bib = h.bib && BIB_RE.test(String(h.bib)) ? ` · 배번 ${h.bib}` : "";
      list.append(el("li", null, el("span", null, `${d.getMonth() + 1}/${d.getDate()} ${String(h.label)} · ${fmtTime(Number(h.seconds) || 0)}${bib}`),
        el("span", null, el("span", { class: "zt", style: { background: z.color } }, z.label), ` ${Number(h.modEq) || 0}분`)));
    }
    $("clearHist").hidden = !hist.length;
  }
  function clearAll() { if (S.running) { toast("측정 중에는 지울 수 없어요. 측정을 끝낸 뒤 지워 주세요."); return; } if (!confirm("이 휴대폰에 저장된 기록과 설정을 모두 지울까요?")) return; [K.hist, K.prefs, K.active].forEach((k) => localStorage.removeItem(k)); location.reload(); }
  $("clearHist").addEventListener("click", clearAll); $("clearAll").addEventListener("click", clearAll);

  // ---------- install hint & SW ----------
  // ---------- platform: PWA only — iPhone (Safari) and Android (Chrome) both add it to the home screen; no Play Store app ----------
  const UA = navigator.userAgent || "";
  const PLAT = {
    ios: /iPad|iPhone|iPod/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
    android: /Android/i.test(UA),
    inApp: /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|FB_IAB|Line\/|DaumApps|everytimeApp|BAND\/|; wv\)/i.test(UA),
    kakao: /KAKAOTALK/i.test(UA),
  };
  PLAT.iosOtherBrowser = PLAT.ios && /CriOS|FxiOS|EdgiOS|OPiOS|Whale|YaBrowser/i.test(UA);
  const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  function setupPlatform() {
    if (standalone() || (window.OncorunNative && window.OncorunNative.isNative)) return; // Android app (Capacitor WebView): no browser banners
    if (PLAT.inApp) {
      $("inAppBar").hidden = false;
      if (PLAT.android) { $("inAppTitle").textContent = "크롬에서 열어 주세요"; $("inAppText").textContent = "앱 안의 브라우저에서는 GPS가 잘 안 될 수 있어요. ⋮ 메뉴 → ‘다른 브라우저로 열기’를 눌러 주세요."; }
      if (PLAT.kakao) { const b = $("openExternal"); b.hidden = false; b.textContent = PLAT.android ? "크롬으로 열기" : "Safari로 열기";
        b.addEventListener("click", () => { location.href = "kakaotalk://web/openExternal?url=" + encodeURIComponent(location.href); }); }
    }
    if (PLAT.ios && !PLAT.inApp && sessionStorage.getItem("oncorun.iosGuideClosed") !== "1") { $("iosGuide").hidden = false; $("iosNotSafari").hidden = !PLAT.iosOtherBrowser; }
    if (PLAT.android && !PLAT.inApp && sessionStorage.getItem("oncorun.androidGuideClosed") !== "1") $("androidGuide").hidden = false; // Chrome '홈 화면에 추가' guide
  }
  $("copyLink").addEventListener("click", async () => { try { await navigator.clipboard.writeText(location.href); $("copyLink").textContent = "복사됐어요 ✓"; } catch { prompt("주소를 길게 눌러 복사하세요", location.href); } });
  $("iosGuideClose").addEventListener("click", () => { sessionStorage.setItem("oncorun.iosGuideClosed", "1"); $("iosGuide").hidden = true; });
  $("androidGuideClose").addEventListener("click", () => { sessionStorage.setItem("oncorun.androidGuideClosed", "1"); $("androidGuide").hidden = true; });
  // Chrome install prompt: Android → button inside the '홈 화면에 추가' guide (+ the ⋮ menu steps), desktop → top bar. iOS → manual guide.
  let deferred = null;
  const setInstall = (on) => { $("installBtn").hidden = !on; $("andInstallBtn").hidden = !on || !PLAT.android; $("installBar").hidden = !on || PLAT.android || sessionStorage.getItem("oncorun.installDismissed") === "1"; };
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); if (window.OncorunNative && window.OncorunNative.isNative) return; deferred = e; if (!standalone()) setInstall(true); });
  window.addEventListener("appinstalled", () => { deferred = null; setInstall(false); });
  async function doInstall() { if (!deferred) return; deferred.prompt(); try { await deferred.userChoice; } catch {} deferred = null; setInstall(false); }
  $("installBtn").addEventListener("click", doInstall); $("installBtnTop").addEventListener("click", doInstall); $("andInstallBtn").addEventListener("click", doInstall);
  $("installClose").addEventListener("click", () => { sessionStorage.setItem("oncorun.installDismissed", "1"); $("installBar").hidden = true; });
  setupPlatform();
  if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));

  // ---------- boot (resume an active session after reload) ----------
  fillNumFields(); renderSetup(); renderHistory();
  const act = load(K.active, null);
  if (act && act.running && act.course) { const { hrSum, hrN, hrSamples, gpsDist, ...rest } = act; Object.assign(S, rest); hr.sum = Number(hrSum) || 0; hr.n = Number(hrN) || 0; G.dist = gpsDist || 0; if (!S.paused) { /* time kept running while closed */ } const away = !!act.away; start(true); if (away) goHome(); }
  window.__oncorun = { S, G, hr, elapsed, M, PLAT, backAction, backToLive }; // test hook (read-only use)
})();

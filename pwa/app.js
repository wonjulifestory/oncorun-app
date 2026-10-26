"use strict";
// 온코런 운동강도 — all data stays on the device (localStorage). No innerHTML/eval anywhere.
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
  const save = (k, v) => {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch { const n = $("storageStatus"); if (n) { n.hidden = false; n.textContent = "휴대폰 저장 공간을 사용할 수 없어 기록이 보관되지 않아요."; } return false; }
  };
  const num = (v, lo, hi) => { const x = Number(v); return Number.isFinite(x) && x >= lo && x <= hi ? x : null; };
  const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return (h ? h + ":" + String(m).padStart(2, "0") : String(m).padStart(2, "0")) + ":" + String(x).padStart(2, "0"); };
  const fmtMin = (m) => { m = Math.round(m); return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`; };
  const f1 = (x) => (Math.round(x * 10 + 1e-6) / 10).toFixed(1);

  // ---------- prefs ----------
  const prefs = Object.assign({ mode: "nowatch", course: "walk", session: "event", weight: null, age: null, gps: true, bib: "" }, load(K.prefs, {}));
  // 등록번호(배번): optional, stored on this phone only (oncorun.prefs.v1), never sent anywhere
  const BIB_RE = /^[0-9A-Za-z-]{1,12}$/; const cleanBib = (v) => String(v || "").trim().replace(/\s+/g, "").toUpperCase().slice(0, 12);
  if (!BIB_RE.test(prefs.bib || "")) prefs.bib = "";
  if (!["walk","run"].includes(prefs.course)) prefs.course = "walk";
  if (!["event", "practice"].includes(prefs.session)) prefs.session = "event";
  const savePrefs = () => save(K.prefs, prefs);
  function course() {
    const c = COURSES[prefs.course];
    return prefs.session === "practice" ? { ...c, label: c.act === "walk" ? "빠르게 걷기 연습" : "달리기 연습" } : c;
  }
  const hrMax = () => (num(prefs.age, 10, 100) ? 220 - prefs.age : null);
  function hrZone(bpm) { const mx = hrMax(); if (!mx || !bpm) return null; const p = bpm / mx;
    return { pct: p * 100, zone: p >= 0.77 ? I.ZONES.vigorous : p >= 0.64 ? I.ZONES.moderate : I.ZONES.light }; }

  // ---------- setup UI ----------
  function setChecked(sel, attr, val) { document.querySelectorAll(sel).forEach((b) => b.setAttribute("aria-checked", String(b.dataset[attr] === val))); }
  function renderSetup() {
    setChecked("[data-mode]", "mode", prefs.mode); setChecked("[data-course]", "course", prefs.course);
    $("watchPanel").hidden = prefs.mode !== "watch";
    $("weight").value = prefs.weight ?? ""; $("age").value = prefs.age ?? ""; if (document.activeElement !== $("bib")) $("bib").value = prefs.bib || ""; $("useGps").checked = !!prefs.gps;
    const bt = !!(navigator.bluetooth && window.isSecureContext);
    $("btBox").hidden = !bt; $("btUnsupported").hidden = bt;
    const mx = hrMax();
    $("hrRange").textContent = mx ? `최대 심박수 약 ${mx} · 중강도 ${Math.round(mx * 0.64)}~${Math.round(mx * 0.76)} bpm · 고강도 ${Math.round(mx * 0.77)} bpm 이상` : "나이를 넣으면 심박 구간을 알려 드려요.";
    document.querySelectorAll("[data-session]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.session === prefs.session)));
    $("walkSub").textContent = prefs.session === "practice" ? "익숙한 곳에서 연습" : "3.2km 교내 순환";
    $("runSub").textContent = prefs.session === "practice" ? "걷기를 섞어도 좋아요" : "5km 안산자락길";
    $("mapCard").hidden = prefs.session === "practice";
    renderTarget();
  }
  // ---------- course map (official course image + traced route, same-origin, offline) ----------
  const MAPS = {}; const geo = (key) => (MAPS[key] ||= new OncoMap.Course(window.ONCORUN_COURSES[key]));
  let previewKey = null;
  function renderPreview() {
    const c = course(); $("courseTitle").textContent = COURSES[c.key].label + " 공식 코스"; if (previewKey === c.key) return; previewKey = c.key;
    new OncoMap.CourseMap($("mapPreview"), geo(c.key), { act: c.act });
    $("courseTitle").textContent = COURSES[c.key].label + " 공식 코스";
    $("courseSteps").textContent = (geo(c.key).c.steps || []).join(" → ");
  }
  const M = { view: null, prev: null, trail: [], snap: null, off: false };
  function mapStart(resume) {
    $("mapWrap").hidden = S.session === "practice";
    if (S.session === "practice") { M.view = null; return; }
    const c = S.course; if (!c.key) c.key = c.act === "run" ? "run" : "walk";
    M.view = new OncoMap.CourseMap($("mapLive"), geo(c.key), { act: c.act, live: true });
    if (!resume) M.prev = null; M.trail = []; M.snap = null; M.off = false; mapInfo();
  }
  function mapOnFix(lat, lng) {
    if (!M.view) return;
    const sn = M.view.course.snap([lat, lng], M.prev);
    M.off = sn.d > 60; if (!M.off) M.prev = sn.along; M.snap = sn; mapInfo();
  }
  function mapInfo(zoneColor) {
    if (!M.view) return;
    const C = M.view.course, haveFix = M.snap && G.id != null && G.ok;
    M.view.setProgress(haveFix && M.prev != null ? M.prev : null, zoneColor);
    $("mapOff").hidden = !(haveFix && M.off);
    if (!haveFix) { $("mapProg").textContent = S.gps && G.id != null ? "GPS 신호를 찾으면 내 위치가 보여요" : "GPS가 꺼져 있어 코스만 보여요"; return; }
    const frac = Math.max(0, Math.min(1, (M.prev ?? 0) / C.len));
    $("mapProg").textContent = `${f1(frac * S.course.km)} / ${S.course.km}km · ${Math.round(frac * 100)}%`;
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
    renderPreview();
    const box = $("targetCard"); clear(box);
    box.append(el("h3", null, "② 내 몸에 맞는 중강도를 찾아요"),
      el("p", { class: "strong" }, "대화는 되지만 노래하기는 어려운 정도를 기억하세요.[5]"),
      el("p", null, course().act === "run"
        ? "달리면서 몇 마디마다 숨이 차면 속도를 낮추거나 걷기로 바꿔 보세요."
        : "편안하게 시작해 조금씩 활기차게 걸어 보세요. 다른 사람의 속도에 맞출 필요는 없어요."),
      el("p", { class: "small" }, "GPS 속도는 참고값이에요. 같은 속도라도 체력과 경사에 따라 느끼는 강도가 달라요."));
  }
  document.querySelectorAll("[data-session]").forEach((b) => b.addEventListener("click", () => { prefs.session = b.dataset.session; savePrefs(); renderSetup(); }));
  document.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => { prefs.mode = b.dataset.mode; savePrefs(); renderSetup(); }));
  document.querySelectorAll("[data-course]").forEach((b) => b.addEventListener("click", () => { prefs.course = b.dataset.course; savePrefs(); renderSetup(); }));
  $("weight").addEventListener("input", (e) => { prefs.weight = num(e.target.value, 25, 200); savePrefs(); });
  $("age").addEventListener("input", (e) => { prefs.age = num(e.target.value, 10, 100); savePrefs(); renderSetup(); });
  $("useGps").addEventListener("change", (e) => { prefs.gps = e.target.checked; savePrefs(); });
  $("bib").addEventListener("input", (e) => {
    const v = cleanBib(e.target.value), okv = !v || BIB_RE.test(v);
    $("bibErr").hidden = okv; e.target.setAttribute("aria-invalid", okv ? "false" : "true");
    if (okv) { prefs.bib = v; savePrefs(); }
  });
  $("bib").addEventListener("blur", (e) => { if (BIB_RE.test(cleanBib(e.target.value)) || !e.target.value.trim()) e.target.value = prefs.bib || ""; });

  // ---------- heart rate (Web Bluetooth 0x180D + manual) ----------
  const hr = { bpm: null, at: 0, src: null, device: null, sum: 0, n: 0 }; // running average only (no per-reading list)
  function setHr(bpm, src) {
    const v = num(bpm, 30, 230); if (!v) return false;
    hr.bpm = Math.round(v); hr.at = Date.now(); hr.src = src; if (S.running && !S.paused) { hr.sum += hr.bpm; hr.n++; } renderHr(); return true;
  }
  async function connectBt() {
    try {
      const dev = await navigator.bluetooth.requestDevice({ filters: [{ services: ["heart_rate"] }] });
      hr.device = dev; $("btConnect").textContent = "연결 중…";
      const srv = await dev.gatt.connect();
      const ch = await (await srv.getPrimaryService("heart_rate")).getCharacteristic("heart_rate_measurement");
      ch.addEventListener("characteristicvaluechanged", (e) => { const d = e.target.value, f = d.getUint8(0); setHr(f & 1 ? d.getUint16(1, true) : d.getUint8(1), "bt"); });
      await ch.startNotifications();
      dev.addEventListener("gattserverdisconnected", () => { hr.src = null; $("btConnect").textContent = "블루투스로 심박수 다시 연결"; renderHr(); });
      $("btConnect").textContent = `✅ ${dev.name || "심박계"} 연결됨`;
    } catch (e) {
      $("btConnect").textContent = "블루투스로 심박수 연결";
      if (e && e.name !== "NotFoundError") alert("연결하지 못했어요. 워치의 ‘심박 방송’ 기능을 켰는지 확인하거나 직접 입력해 주세요.");
    }
  }
  $("btConnect").addEventListener("click", connectBt);
  $("hrSave").addEventListener("click", () => { const inp = $("hrManual"); if (setHr(inp.value, "manual")) inp.value = ""; else alert("심박수는 30~230 사이 숫자로 넣어 주세요."); });
  $("hrManual").addEventListener("keydown", (e) => { if (e.key === "Enter") $("hrSave").click(); });
  function renderHr() {
    $("hrCard").hidden = prefs.mode !== "watch"; if (prefs.mode !== "watch") return;
    const stale = hr.src === "manual" ? Date.now() - hr.at > 5 * 60e3 : Date.now() - hr.at > 15e3;
    $("hrNum").textContent = hr.bpm && !stale ? hr.bpm : "–";
    const z = hr.bpm && !stale ? hrZone(hr.bpm) : null, zb = $("hrZone");
    zb.className = "hrZone" + (z ? " " + z.zone.key : "");
    zb.textContent = z ? `${z.zone.label} · ${Math.round(z.pct)}%` : hrMax() ? "–" : "나이 입력 필요";
    $("hrSrc").textContent = hr.src === "bt" ? "블루투스로 실시간 수신 중" : hr.bpm ? `직접 입력 · ${fmtTime((Date.now() - hr.at) / 1000)} 전` : "워치 화면의 심박수를 보고 입력하세요. (애플워치는 직접 입력만 가능)";
  }

  const NATIVE = () => !!(window.OncorunNative && window.OncorunNative.isNative);
  const BG_GPS = () => NATIVE() && !!window.OncorunNative.backgroundGps; // Android app: GPS keeps running with the screen locked
  const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const nativeStatus = () => { try { window.OncorunNative && window.OncorunNative.setTracking && window.OncorunNative.setTracking({ paused: S.paused, elapsedMs: elapsed() * 1000 }); } catch {} };
  // ---------- session / timer ----------
  const S = { running: false, paused: false, startTs: 0, accMs: 0, segStart: 0, course: null, mode: "nowatch", gps: false,
    zoneSeconds: { light: 0, moderate: 0, vigorous: 0 }, session: "event", fixAfter: 0 };
  const elapsed = () => (S.accMs + (S.running && !S.paused ? Date.now() - S.segStart : 0)) / 1000;
  const persistActive = () => save(K.active, { ...S, hrSum: hr.sum, hrN: hr.n, gpsDist: G.dist, gpsGaps: G.gaps });
  let tick = null, wake = null, generation = 0;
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
  // Web lock: keep elapsed time, never extrapolate intensity over missing GPS.
  let lastSeen = 0;
  function checkGap() {
    const now = Date.now(), gap = lastSeen ? now - lastSeen : 0; lastSeen = now;
    if (!S.running || S.paused || BG_GPS() || gap < 30000) return;
    const n = Math.max(1, Math.round(gap / 60000));
    $("gapText").textContent = `🔒 화면이 잠겨 있던 약 ${n}분 동안 GPS가 없었다면 강도별 시간에 넣지 않아요. 전체 시간은 그대로 재고 있어요.`;
    $("gapNote").hidden = false;
    if (S.gps && G.id != null) { G.startedAt = now; G.ok = false; $("gpsStatus").textContent = "다시 GPS를 잡고 있어요… 시간은 그대로 재고 있어요."; }
  }
  $("gapClose").addEventListener("click", () => { $("gapNote").hidden = true; });
  function lockNoteText() {
    if (!S.gps) return ["⏱️ 시간만 측정하고 있어요.", "말하기 테스트로 중강도의 느낌을 익혀 보세요. GPS가 없으면 강도별 시간은 추정하지 않아요."];
    if (BG_GPS()) return ["🔒 화면이 잠겨도 측정이 계속돼요.", "휴대폰을 주머니에 넣어도 괜찮아요. 알림창에 ‘측정 중’이 보여요."];
    if (NATIVE()) return ["📍 화면을 켜 두고 측정해 주세요.", window.OncorunNative.trackingState === "starting" ? "잠금 중 GPS 측정을 준비하고 있어요." : "잠금 중 GPS 측정을 사용할 수 없어요. GPS가 없는 시간은 강도별 시간에 넣지 않아요."];
    return ["🔒 휴대폰을 잠그면 시간만 계속 재요.", "잠금 중에는 GPS 강도별 시간을 측정할 수 없어요. 운동을 마치면 ‘체험 마치기’를 눌러 주세요."];
  }
  function renderLockNote() {
    const [title, text] = lockNoteText(); $("lockTitle").textContent = title; $("lockText").textContent = text;
    $("lockNote").hidden = false; $("lockNote").classList.toggle("ok", S.gps && BG_GPS());
  }
  window.addEventListener("oncoruntrackingchange", () => { if (S.running) renderLockNote(); });

  function show(id) { document.body.classList.toggle("exercise-active", id === "live"); $("historyCard").hidden = id === "live"; $("privacyCard").hidden = id === "live"; for (const s of ["setup", "live", "summary"]) $(s).hidden = s !== id; window.scrollTo(0, 0); }
  function start(resume) {
    generation++;
    if (!resume) {
      Object.assign(S, { running: true, paused: false, startTs: Date.now(), accMs: 0, segStart: Date.now(), course: course(), mode: prefs.mode, gps: !!prefs.gps, session: prefs.session,
        zoneSeconds: { light: 0, moderate: 0, vigorous: 0 } });
      hr.sum = 0; hr.n = 0; G.dist = 0; G.gaps = 0;
    }
    S.zoneSeconds = Object.assign({ light: 0, moderate: 0, vigorous: 0 }, S.zoneSeconds || {});
    // After reload, old buffered fixes must not double-count persisted totals.
    S.fixAfter = Date.now(); resetFix();
    $("liveCourse").textContent = `${S.course.label} · ${S.mode === "watch" ? "⌚ 워치 있음" : "📱 워치 없음"}`;
    show("live"); renderHr(); updatePause(); mapStart(resume);
    renderLockNote(); $("gapNote").hidden = true; lastSeen = Date.now();
    if (S.gps) gpsStart(); else gpsOff("GPS를 끄셨어요. 시간만 재고 있어요. 말하기 테스트로 강도를 확인하세요.");
    wakeOn(); clearInterval(tick); tick = setInterval(() => { checkGap(); render(); }, 1000); render(); persistActive(); nativeStatus();
  }
  function updatePause() { $("pauseBtn").textContent = S.paused ? "▶ 계속" : "⏸ 일시정지"; $("timer").classList.toggle("paused", S.paused); }
  $("startBtn").addEventListener("click", () => start(false));
  let transitioning = false;
  async function flushPositions() {
    let timeout;
    try { await Promise.race([
      window.OncorunNative?.flushPositions?.(),
      new Promise((resolve) => { timeout = setTimeout(resolve, 3000); })
    ]); } catch {} finally { clearTimeout(timeout); }
  }
  $("pauseBtn").addEventListener("click", async () => {
    if (transitioning || !S.running) return;
    const current = generation;
    transitioning = true; await flushPositions();
    if (current !== generation) return;
    transitioning = false;
    if (!S.running) return;
    if (S.paused) { S.paused = false; S.segStart = Date.now(); S.fixAfter = Date.now(); lastSeen = Date.now(); wakeOn(); }
    else { S.accMs += Date.now() - S.segStart; S.paused = true; }
    resetFix();
    updatePause(); persistActive(); render(); nativeStatus();
  });
  $("cancelBtn").addEventListener("click", () => { if (confirm("측정을 취소할까요? 기록은 저장되지 않아요.")) stop(), show("setup"); });
  function stop() { generation++; transitioning = false; saverOff(); toggleBig(false); M.trail = []; M.view = null; clearInterval(tick); gpsStop(); S.running = false; localStorage.removeItem(K.active); wakeOff(); $("gapNote").hidden = true; }

  // ---------- GPS (smoothed over ~12 s) ----------
  const G = { id: null, win: [], last: null, rej: 0, dist: 0, kmh: null, acc: null, ok: false, startedAt: 0, gaps: 0,
    lastFixAt: 0, seenAt: 0, sample: null };
  const GAP = 20000; // no fix for >20 s (screen locked on iPhone/browser): restart the distance anchor instead of adding a straight line
  const WIN = 12000, MAX_ACC = 30;
  function resetFix() {
    G.win = []; G.last = null; G.rej = 0; G.kmh = null; G.acc = null; G.ok = false; G.lastFixAt = 0; G.sample = null;
  }
  function hav(a, b) { const R = 6371000, r = Math.PI / 180, dLa = (b.lat - a.lat) * r, dLo = (b.lng - a.lng) * r;
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }
  function gpsOff(msg) { G.ok = false; G.kmh = null; $("gpsStatus").textContent = msg; }
  function gpsStart() {
    if (!("geolocation" in navigator)) return gpsOff("이 휴대폰에서는 GPS를 쓸 수 없어요. 시간만 재고 있어요.");
    gpsStop(); G.startedAt = Date.now(); $("gpsStatus").textContent = "GPS 신호를 찾고 있어요… (하늘이 트인 곳에서 더 정확해요)";
    G.id = navigator.geolocation.watchPosition(onPos, (e) => {
      if (e.code === 1) { gpsStop(); M.snap = null; mapInfo(); gpsOff("위치 권한이 없어 시간만 재고 있어요. 말하기 테스트로 강도를 확인하세요."); }
      else { resetFix(); gpsOff("GPS 신호가 약해요. 시간은 계속 재고 있어요."); }
      render();
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  }
  function gpsStop() { if (G.id != null) navigator.geolocation.clearWatch(G.id); G.id = null; resetFix(); G.seenAt = 0; }
  function onPos(p) {
    // Preserve device time even for hours-old native replay. Never rewrite old
    // timestamps to arrival time (that discards every following buffered fix).
    const now = Date.now(), t = Number(p.timestamp), c = p.coords;
    if (!S.running || S.paused) return;
    if (!Number.isFinite(t) || t <= 0 || t > now + 1000 || t < S.fixAfter || t <= G.seenAt) return;
    const lastT = G.lastFixAt; G.seenAt = t;
    if (lastT && t - lastT > GAP) { resetFix(); G.gaps++; }
    if (!c || !Number.isFinite(c.latitude) || !Number.isFinite(c.longitude) || Math.abs(c.latitude) > 90 || Math.abs(c.longitude) > 180 ||
        !Number.isFinite(c.accuracy) || c.accuracy < 0 || c.accuracy > MAX_ACC) {
      resetFix(); gpsOff("GPS 정확도가 낮아요. 시간만 재고 있어요."); if (!p.oncorunReplay) render(); return;
    }
    G.acc = c.accuracy;
    const pt = { lat: c.latitude, lng: c.longitude, t, spd: c.speed != null && c.speed >= 0 ? c.speed * 3.6 : null };
    // reject single-fix jumps (>30 km/h vs previous fix); after 3 in a row accept the new place as a restart
    const prev = G.win[G.win.length - 1];
    if (prev) { const dd = hav(prev, pt), dtt = (t - prev.t) / 1000; if (dtt > 0 && dd / dtt * 3.6 > 30) { G.sample = null; if (++G.rej < 3) return; resetFix(); } }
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
    G.kmh = dev != null && geo != null ? (dev + geo) / 2 : dev ?? geo;
    if (G.kmh == null) { G.sample = null; G.lastFixAt = t; G.ok = false; if (!p.oncorunReplay) render(); return; }
    if (!Number.isFinite(G.kmh) || G.kmh < 0 || G.kmh > 30) { resetFix(); if (!p.oncorunReplay) render(); return; }
    if (G.sample && t - G.sample.t <= GAP) S.zoneSeconds[G.sample.zone] += (t - G.sample.t) / 1000;
    G.sample = { t, zone: I.zoneFor(I.metFor(S.course.act, G.kmh < 0.8 ? 0 : G.kmh)).key };
    G.lastFixAt = t; G.ok = now - t <= GAP;
    mapOnFix(pt.lat, pt.lng);
    if (p.oncorunReplay) return; // catching up after the screen was locked: update state only, draw once at the end
    $("gpsStatus").textContent = `GPS 측정 중 · 정확도 ±${Math.round(c.accuracy)}m · 이동 ${f1(G.dist / 1000)}km`;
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
    const z = Object.values(I.ZONES).find((x) => x.label + " 추정" === $("zoneBig").textContent);
    const prog = $("mapProg").textContent, km = /km/.test(prog) ? prog.split(" · ")[0] : `${S.course ? S.course.km : ""}km 코스`;
    const v = [$("speedNum").textContent, z ? z.label : $("zoneBig").textContent, "목표: 말은 되지만 노래는 어려운 정도", fmtTime(elapsed()), km, z ? z.key : "none"];
    const key = v.join("|"); if (key === SV.last) return; SV.last = key; // repaint only when something changed
    $("svSpeed").textContent = v[0]; $("svZone").textContent = v[1]; $("svZone").className = "svZone sv-" + v[5]; $("svTalk").textContent = v[2]; $("svTime").textContent = v[3]; $("svKm").textContent = v[4];
  }
  $("saverBtn").addEventListener("click", saverOn);
  $("saver").addEventListener("click", saverOff);
  $("saver").addEventListener("keydown", (e) => { if (e.key === "Escape" || e.key === "Enter" || e.key === " ") saverOff(); });

  // ---------- live render ----------
  function render() {
    if (!S.running) return;
    if (G.lastFixAt && Date.now() - G.lastFixAt > GAP) G.ok = false;
    if (SV.on) { if (Math.floor(elapsed()) % 3 !== 0) return; } // 절전 화면: compute only every ~3 s (nothing visible behind it)
    const e = elapsed(); $("timer").textContent = fmtTime(e);
    const card = $("speedCard"); let z = null;
    if (G.ok && G.kmh != null && !S.paused) {
      const kmh = G.kmh < 0.8 ? 0 : G.kmh, met = I.metFor(S.course.act, kmh); z = kmh ? I.zoneFor(met) : null;
      $("speedNum").textContent = f1(kmh); $("paceNow").textContent = I.paceStr(kmh); $("metNow").textContent = kmh ? f1(met) : "–";
      $("zoneBig").textContent = z ? z.label + " 추정" : "멈춤";
    } else {
      $("speedNum").textContent = "–"; $("paceNow").textContent = "–"; $("metNow").textContent = "–";
      $("zoneBig").textContent = S.paused ? "일시정지" : S.gps && G.id != null ? "GPS 신호 찾는 중…" : "시간만 측정 중";
      if (S.gps && G.id != null && !G.ok && Date.now() - G.startedAt > 30000) $("gpsStatus").textContent = "GPS가 정확하지 않아요. 시간만 재고, 말하기 테스트로 몸의 느낌을 확인하세요.";
    }
    card.className = "speed zone-" + (z ? z.key : "none");
    mapInfo(z ? z.color : "#475569");
    $("talkNow").textContent = "GPS 강도는 속도에 따른 평균 추정이에요. 나의 강도는 호흡과 몸의 느낌을 함께 확인하세요.";
    $("coachMessage").textContent = S.paused ? "잠시 쉬고 있어요. 준비되면 계속해 주세요." : "주변을 살피며 옆 사람과 짧게 대화해 보세요.";
    if (S.mode === "watch") renderHr();
    if (Math.floor(e) % 5 === 0) persistActive();
  }

  // ---------- finish / reflection ----------
  let summaryRecord = null;
  const EFFORT = { light: "노래도 편했어요", moderate: "대화는 되지만 노래는 어려웠어요", vigorous: "몇 마디마다 숨을 골랐어요", mixed: "구간마다 달랐어요 / 잘 모르겠어요" };
  const LEARNED = { yes: "중강도 느낌을 익혔어요", unsure: "조금 더 연습할래요" };
  $("finishBtn").addEventListener("click", async () => {
    if (transitioning || !S.running) return;
    const current = generation;
    transitioning = true; await flushPositions();
    if (current !== generation) return;
    transitioning = false;
    if (!S.running) return;
    const secs = elapsed(), c = S.course;
    const r = I.summarize({ activity: c.act, km: c.km, seconds: Math.max(1, secs), zoneSeconds: S.zoneSeconds });
    const rec = { id: Date.now(), date: new Date().toISOString(), label: c.label, act: c.act,
      session: S.session || "event", km: c.km, seconds: Math.round(secs), zone: r.zone,
      modEq: r.modEq, hrAvg: hr.n ? Math.round(hr.sum / hr.n) : null,
      gpsKm: G.dist > 0 ? G.dist / 1000 : null, gpsGaps: G.gaps > 0, bib: prefs.bib || "",
      calculationVersion: 3, source: r.source, zoneSeconds: r.zoneSeconds,
      unknownSeconds: Math.max(0, secs - r.observedSeconds), reflection: null };
    const hist = load(K.hist, []); hist.unshift(rec);
    const stored = save(K.hist, hist.slice(0, 200));
    stop(); showSummary(rec, stored); renderHistory();
  });
  function showSummary(rec, stored = true) {
    summaryRecord = rec;
    $("sumTitle").textContent = rec.session === "practice" ? "연습한 느낌을 돌아봐요" : "오늘의 중강도 체험";
    $("sumBib").hidden = !BIB_RE.test(String(rec.bib || ""));
    $("sumBibNum").textContent = rec.bib || "";
    $("sumDate").textContent = new Date(rec.date).toLocaleDateString("ko-KR");
    document.querySelectorAll('input[name="effort"], input[name="learned"]').forEach((n) => { n.checked = !!rec.reflection && rec.reflection[n.name] === n.value; });
    $("reflectionStatus").textContent = !stored ? "운동 기록을 저장하지 못했어요. 저장 공간을 확인해 주세요."
      : rec.reflection ? "저장한 답변이에요. 다시 선택해 수정할 수 있어요." : "운동 기록을 저장했어요. 느낌도 남겨 보세요. (선택)";
    $("reflectionFeedback").hidden = true;
    $("sumZone").textContent = rec.source === "gps" ? "GPS 측정 구간의 강도 추정" : "시간 기록 · 강도 측정 없음";
    $("sumModEq").textContent = "기록은 체험을 돌아보는 참고 자료예요. 개인의 중강도 달성 여부를 확정하지 않아요.";
    const st = $("stats"); clear(st);
    const add = (k, v) => st.append(el("div", null, el("dt", null, k), el("dd", null, v)));
    add("운동", rec.label); add("운동시간 (일시정지 제외)", fmtTime(rec.seconds));
    if (rec.gpsKm != null) add("GPS 측정 거리", f1(rec.gpsKm) + "km");
    if (rec.zoneSeconds) {
      add("중강도 추정 구간", fmtTime(rec.zoneSeconds.moderate));
      add("고강도 추정 구간", fmtTime(rec.zoneSeconds.vigorous));
      add("가벼운 강도·정지 추정 구간", fmtTime(rec.zoneSeconds.light));
      add("강도 미측정 시간", fmtTime(rec.unknownSeconds || 0));
    }
    if (rec.hrAvg) add("평균 심박 (참고)", rec.hrAvg + " bpm");
    $("sumLock").hidden = !(rec.unknownSeconds > 0);
    $("sumLock").textContent = "GPS가 없거나 정확하지 않았던 시간은 강도별 시간에 포함하지 않았어요.";
    $("sumNote").textContent = "코스 선택은 완주 인증이 아니에요. 운동시간과 실제 측정 구간을 기록합니다.";
    show("summary");
  }
  $("saveReflection").addEventListener("click", () => {
    if (!summaryRecord) return;
    const effort = document.querySelector('input[name="effort"]:checked')?.value;
    const learned = document.querySelector('input[name="learned"]:checked')?.value;
    if (!EFFORT[effort] || !LEARNED[learned]) { $("reflectionStatus").textContent = "두 질문에 하나씩 답해 주세요. 답하지 않고 돌아가도 운동 기록은 남아요."; return; }
    const hist = load(K.hist, []), rec = hist.find((h) => h.id === summaryRecord.id);
    if (!rec) { $("reflectionStatus").textContent = "저장된 운동 기록을 찾지 못했어요."; return; }
    rec.reflection = { effort, learned };
    if (!save(K.hist, hist)) { $("reflectionStatus").textContent = "답변을 저장하지 못했어요. 저장 공간을 확인해 주세요."; return; }
    summaryRecord = rec;
    $("reflectionStatus").textContent = "체험 느낌을 이 휴대폰에 저장했어요.";
    const feedback = $("reflectionFeedback"); feedback.hidden = false;
    feedback.textContent = effort === "moderate" ? "중강도를 이해하는 데 도움이 되는 느낌이에요. 다음 운동에서도 이 느낌을 확인해 보세요.[5]"
      : effort === "vigorous" ? "다음에는 속도를 낮추거나 걷기를 섞으며 대화할 수 있는 정도를 찾아보세요."
      : effort === "light" ? "다음에는 몸 상태를 살피며 조금 더 활기차게 움직여 보세요."
      : "구간마다 느낌이 달라도 괜찮아요. 다음 운동에서 호흡과 대화가 어떻게 달라지는지 살펴보세요.";
    renderHistory();
  });
  $("againBtn").addEventListener("click", () => { summaryRecord = null; show("setup"); renderSetup(); });

  // ---------- local experience history ----------
  function renderHistory() {
    const hist = load(K.hist, []), list = $("histList"); clear(list);
    if (!hist.length) list.append(el("li", null, "첫 체험을 시작해 보세요. 기록은 이 휴대폰에만 남아요."));
    for (const h of hist.slice(0, 20)) {
      const d = new Date(h.date);
      const row = el("li", { class: "experienceRecord" },
        el("span", { class: "strong" }, (d.getMonth() + 1) + "/" + d.getDate() + " · " + (h.session === "practice" ? "사전 연습" : "행사") + " · " + String(h.label)),
        el("span", { class: "small" }, fmtTime(Number(h.seconds) || 0) + (h.reflection ? " · " + (LEARNED[h.reflection.learned] || "체험 기록") : "")));
      if (h.calculationVersion === 3) {
        const open = el("button", { class: "btn secondary", type: "button" }, "체험 기록 보기");
        open.addEventListener("click", () => showSummary(h)); row.append(open);
      } else row.append(el("span", { class: "small" }, "이전 버전 기록 · 원본 보관"));
      list.append(row);
    }
    $("clearHist").hidden = !hist.length;
  }
  function clearAll() { if (!confirm("이 휴대폰에 저장된 기록과 설정을 모두 지울까요?")) return; [K.hist, K.prefs, K.active].forEach((k) => localStorage.removeItem(k)); location.reload(); }
  $("clearHist").addEventListener("click", clearAll); $("clearAll").addEventListener("click", clearAll);

  // ---------- install hint & SW ----------
  // ---------- platform: iPhone = this PWA, Android = Play Store app ----------
  const UA = navigator.userAgent || "";
  const PLAT = {
    ios: /iPad|iPhone|iPod/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
    android: /Android/i.test(UA),
    inApp: /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|FB_IAB|Line\/|DaumApps|everytimeApp|BAND\/|; wv\)/i.test(UA),
    kakao: /KAKAOTALK/i.test(UA),
  };
  PLAT.iosOtherBrowser = PLAT.ios && /CriOS|FxiOS|EdgiOS|OPiOS|Whale|YaBrowser/i.test(UA);
  const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const CFG = window.ONCORUN_CONFIG || {};
  function setupPlatform() {
    if (standalone() || (window.OncorunNative && window.OncorunNative.isNative)) return; // Android app (Capacitor WebView): no browser banners
    if (PLAT.inApp) {
      $("inAppBar").hidden = false;
      if (PLAT.android) { $("inAppTitle").textContent = "크롬에서 열어 주세요"; $("inAppText").textContent = "앱 안의 브라우저에서는 GPS가 잘 안 될 수 있어요. ⋮ 메뉴 → ‘다른 브라우저로 열기’를 눌러 주세요."; }
      if (PLAT.kakao) { const b = $("openExternal"); b.hidden = false; b.textContent = PLAT.android ? "크롬으로 열기" : "Safari로 열기";
        b.addEventListener("click", () => { location.href = "kakaotalk://web/openExternal?url=" + encodeURIComponent(location.href); }); }
    }
    if (PLAT.ios && !PLAT.inApp && sessionStorage.getItem("oncorun.iosGuideClosed") !== "1") { $("iosGuide").hidden = false; $("iosNotSafari").hidden = !PLAT.iosOtherBrowser; }
    if (PLAT.android && String(CFG.playStoreUrl || "").startsWith("https://play.google.com/")) {
      $("playBar").hidden = false; const a = $("playLink"), url = String(CFG.playStoreUrl || "");
      if (/^https:\/\/play\.google\.com\//.test(url)) a.href = url; else { a.removeAttribute("href"); a.setAttribute("aria-disabled", "true"); a.textContent = "플레이스토어 앱 준비 중"; }
    }
  }
  $("copyLink").addEventListener("click", async () => { try { await navigator.clipboard.writeText(location.href); $("copyLink").textContent = "복사됐어요 ✓"; } catch { prompt("주소를 길게 눌러 복사하세요", location.href); } });
  $("iosGuideClose").addEventListener("click", () => { sessionStorage.setItem("oncorun.iosGuideClosed", "1"); $("iosGuide").hidden = true; });
  // Desktop Chrome only: in-app install button. Android → Play Store, iOS → manual guide.
  let deferred = null;
  const setInstall = (on) => { $("installBtn").hidden = !on; $("installBar").hidden = !on || sessionStorage.getItem("oncorun.installDismissed") === "1"; };
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); if (PLAT.android) return; deferred = e; if (!standalone()) setInstall(true); });
  window.addEventListener("appinstalled", () => { deferred = null; setInstall(false); });
  async function doInstall() { if (!deferred) return; deferred.prompt(); try { await deferred.userChoice; } catch {} deferred = null; setInstall(false); }
  $("installBtn").addEventListener("click", doInstall); $("installBtnTop").addEventListener("click", doInstall);
  $("installClose").addEventListener("click", () => { sessionStorage.setItem("oncorun.installDismissed", "1"); $("installBar").hidden = true; });
  setupPlatform();
  if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));

  // ---------- boot (resume an active session after reload) ----------
  renderSetup(); renderHistory();
  const act = load(K.active, null);
  if (act && act.running && act.course) { const { hrSum, hrN, hrSamples, gpsDist, gpsGaps, ...rest } = act; Object.assign(S, rest); hr.sum = Number(hrSum) || 0; hr.n = Number(hrN) || 0; G.dist = gpsDist || 0; G.gaps = gpsGaps || 0; start(true); }
  window.__oncorun = { S, G, hr, elapsed, M, PLAT }; // test hook (read-only use)
})();

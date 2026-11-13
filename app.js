"use strict";
// 온코런 2026 — all data stays on the device (localStorage). No innerHTML/eval anywhere.
(() => {
  const I = window.Intensity;
  const $ = (id) => document.getElementById(id);
  $("appVersion").textContent = `v${window.ONCORUN_CONFIG.version}`;
  $("appVersion").setAttribute("aria-label", `앱 버전 ${window.ONCORUN_CONFIG.version}`);
  $("appVersion").hidden = false;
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
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  const num = (v, lo, hi) => { const x = Number(v); return Number.isFinite(x) && x >= lo && x <= hi ? x : null; };
  const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return (h ? h + ":" + String(m).padStart(2, "0") : String(m).padStart(2, "0")) + ":" + String(x).padStart(2, "0"); };
  const fmtMin = (m) => { m = Math.round(m); return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`; };
  const f1 = (x) => (Math.round(x * 10 + 1e-6) / 10).toFixed(1);

  // ---------- prefs ----------
  const prefs = Object.assign({ mode: "nowatch", course: "walk", weight: null, age: null, gps: true, keepScreenOn: false, bib: "" }, load(K.prefs, {}));
  // 등록번호(배번): optional, stored on this phone only (oncorun.prefs.v1), never sent anywhere
  const BIB_RE = /^[0-9A-Za-z-]{1,12}$/; const cleanBib = (v) => String(v || "").trim().replace(/\s+/g, "").toUpperCase().slice(0, 12);
  if (!BIB_RE.test(prefs.bib || "")) prefs.bib = "";
  if (!["walk","run"].includes(prefs.course)) prefs.course = "walk";
  if (!["light", "moderate", "vigorous"].includes(prefs.goal)) prefs.goal = "moderate";
  if (!["A", "B", "C"].includes(prefs.avatar)) prefs.avatar = OncoMap.AVATAR_THEME; // 아바타 색 (노랑/라임/코랄), this phone only
  const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  const defaultTargetDate = () => (window.ONCORUN_CONFIG && DATE_RE.test(window.ONCORUN_CONFIG.defaultTargetDate || "") ? window.ONCORUN_CONFIG.defaultTargetDate : "2026-11-07");
  if (!DATE_RE.test(prefs.targetDate || "")) prefs.targetDate = defaultTargetDate();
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
    setChecked("[data-goal]", "goal", prefs.goal);
    $("watchPanel").hidden = prefs.mode !== "watch";
    if (document.activeElement !== $("bib")) $("bib").value = prefs.bib || ""; $("useGps").checked = !!prefs.gps;
    renderHrRange(); renderTarget(); renderDeviceSettings(); renderDDay();
  }
  // age/weight fields are filled from prefs ONCE (at start). Re-rendering never writes them back,
  // so a half-typed value (e.g. '5' on the way to '55') is never wiped.
  function fillNumFields() { $("age").value = prefs.age ?? ""; $("weight").value = prefs.weight ?? ""; }
  const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
  function parseTargetDate(str) {
    const m = DATE_RE.exec(str || "");
    if (!m) return parseTargetDate(defaultTargetDate());
    const [y, mo, d] = str.split("-").map(Number);
    const dt = new Date(y, mo - 1, d);
    dt.setHours(0, 0, 0, 0);
    return { y, mo, d, dt, dow: WEEKDAYS[dt.getDay()] };
  }
  function activeEditionLabel() {
    const { y } = parseTargetDate(prefs.targetDate);
    const n = y - 2024;
    return n >= 1 ? `제${n}회 온코런` : `${y} 온코런`;
  }
  function renderDDay() {
    const venue = (window.ONCORUN_CONFIG && window.ONCORUN_CONFIG.venue) || "연세대 신촌캠퍼스";
    const { y, mo, d, dt, dow } = parseTargetDate(prefs.targetDate);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diffDays = Math.round((dt.getTime() - today.getTime()) / 86400000);
    const mm = String(mo).padStart(2, "0"), dd = String(d).padStart(2, "0");
    if ($("brandTitle")) $("brandTitle").textContent = "온코런";
    if ($("brandSub")) $("brandSub").textContent = `함께 걷고 달리는 암 예방 캠페인 · ${venue}`;
    if ($("targetDateInput") && document.activeElement !== $("targetDateInput")) $("targetDateInput").value = `${y}-${mm}-${dd}`;
    if ($("ddayDateText")) $("ddayDateText").textContent = `${mm}. ${dd} (${dow}) · ${venue}`;
    if ($("ddayStatus")) {
      clear($("ddayStatus"));
      const msg = diffDays > 0 ? `목표 대회일까지 ${diffDays}일 남음` : diffDays === 0 ? "오늘이 바로 온코런 데이입니다! 🎉" : `함께해 주셔서 감사해요 🎉 · 다음 목표 날짜를 설정해 보세요`;
      $("ddayStatus").append(el("i", { class: "ddayDot", "aria-hidden": "true" }), msg);
    }
    if ($("ddayBadge")) {
      const b = diffDays > 0 ? `D-${diffDays}` : diffDays === 0 ? "D-Day" : `D+${Math.abs(diffDays)}`;
      $("ddayBadge").textContent = b;
      $("ddayBadge").dataset.state = diffDays === 0 ? "today" : diffDays > 0 ? "upcoming" : "past";
    }
    if ($("ddaySeasons")) {
      const box = $("ddaySeasons"); clear(box);
      const hist = load(K.hist, []).filter(h => h.completed !== false && h.km > 0 && h.seconds > 0);
      box.append(el("span", { class: "ddaySeasonTitle" }, "매년 함께하는 온코런"));
      const pills = el("div", { class: "ddayPills" });
      if (hist.length) pills.append(el("span", { class: "ddayPill done" }, `누적 완주 ${hist.length}회 ✓`));
      pills.append(el("span", { class: "ddayPill active" }, diffDays === 0 ? "오늘 대회 당일" : `${mo}.${d}(${dow}) 목표`));
      const pastBtn = el("button", { type: "button", class: "ddayPill linkPill", "aria-label": "지난 대회 내역 보기" }, "지난 대회 ›");
      pastBtn.addEventListener("click", (e) => { e.stopPropagation(); openTab("past"); });
      pills.append(pastBtn);
      box.append(pills);
    }
  }
  function renderInstagram() {
    const soc = window.ONCORUN_CONFIG && window.ONCORUN_CONFIG.social;
    if (!soc || !$("igReelsList")) return;
    const safeUrl = (u) => { try { const parsed = new URL(u); return parsed.protocol === "https:" ? parsed.href : "https://www.instagram.com/oncorun1885/"; } catch { return "https://www.instagram.com/oncorun1885/"; } };
    const igUrl = safeUrl(soc.instagramUrl), webUrl = safeUrl(soc.websiteUrl);
    if ($("igProfileLink")) $("igProfileLink").href = igUrl;
    if ($("webHomeLink")) $("webHomeLink").href = webUrl;
    if ($("igHandle") && soc.instagramHandle) $("igHandle").textContent = soc.instagramHandle;
    const tags = Array.isArray(soc.hashtags) && soc.hashtags.length ? soc.hashtags.join(" ") : "#온코런 #온코런1885 #연세암병원";
    if ($("igTagsText")) $("igTagsText").textContent = tags;
    const list = $("igReelsList"); clear(list);
    for (const item of soc.highlights || []) {
      const link = el("a", {
        class: `igReelItem theme-${item.theme || "navy"}`,
        href: safeUrl(item.url || igUrl),
        target: "_blank",
        rel: "noopener noreferrer",
        "aria-label": `${item.title} (${item.badge}) 인스타그램 새 창에서 열기`
      },
        el("span", { class: "igReelTop" },
          el("span", { class: "igReelBadge" }, item.badge || "Reels"),
          el("span", { class: "igReelDur" }, item.duration || "▶")
        ),
        el("span", { class: "igReelPlay", "aria-hidden": "true" }, item.id === "photo" ? "🏅" : "▶"),
        el("span", { class: "igReelBot" },
          el("strong", { class: "igReelTitle" }, item.title || "온코런 소식"),
          el("span", { class: "igReelSub" }, item.sub || "@oncorun1885")
        )
      );
      list.append(el("li", { class: "igReelCell" }, link));
    }
  }
  if ($("targetDateInput")) {
    const onDateInput = (e) => {
      const v = String(e.target.value || "").trim();
      if (!DATE_RE.test(v)) return;
      prefs.targetDate = v; savePrefs(); renderDDay();
    };
    $("targetDateInput").addEventListener("change", onDateInput);
    $("targetDateInput").addEventListener("input", onDateInput);
  }
  if ($("ddayHero") && $("targetDateInput")) {
    $("ddayHero").addEventListener("click", (e) => {
      if (e.target.closest("label, button") || e.target === $("targetDateInput")) return;
      const inp = $("targetDateInput");
      if (typeof inp.showPicker === "function") { try { inp.showPicker(); return; } catch {} }
      inp.focus();
    });
  }
  if ($("copyTagsBtn")) {
    $("copyTagsBtn").addEventListener("click", async () => {
      const soc = window.ONCORUN_CONFIG && window.ONCORUN_CONFIG.social;
      const tags = Array.isArray(soc.hashtags) && soc.hashtags.length ? soc.hashtags.join(" ") : "#온코런 #온코런1885 #연세암병원";
      const igUrl = (soc && soc.instagramUrl) || "https://www.instagram.com/oncorun1885/";
      try { await navigator.clipboard.writeText(tags); toast(`해시태그 복사 완료! (${tags})`); } catch { toast(tags); }
      const btn = $("copyTagsBtn"); btn.textContent = "✓ 복사됨 · 인스타 이동";
      try { window.open(igUrl, "_blank", "noopener,noreferrer"); } catch {}
      setTimeout(() => { btn.textContent = "태그 복사 + 인스타"; }, 2500);
    });
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") renderDDay(); });
  window.addEventListener("pageshow", () => renderDDay());
  renderInstagram();
  function renderHrRange() {
    const mx = hrMax();
    $("hrRange").textContent = mx ? `최대 심박수 약 ${mx} · 중강도 ${Math.round(mx * 0.64)}~${Math.round(mx * 0.76)} · 고강도 ${Math.round(mx * 0.77)}+ bpm` : "나이를 넣으면 심박 구간이 보여요.";
  }
  // ---------- course map (official course image + traced route, same-origin, offline) ----------
  const MAPS = {}; const geo = (key) => (MAPS[key] ||= new OncoMap.Course(window.ONCORUN_COURSES[key]));
  let previewKey = null, previewMap = null;
  // Home course card: an avatar walks/runs the selected course as a looping PREVIEW (rAF, ~13 s a lap,
  // short stop at FINISH). Static at START with reduced motion; paused off-screen / page hidden. While measuring: my real (or estimated) position.
  const RM = (() => { try { return matchMedia("(prefers-reduced-motion: reduce)"); } catch { return { matches: false }; } })();
  const DEMO = { raf: 0, t0: 0, phase: 0, vis: true, LAP: 13000, HOLD: 1600, lap: -1, segments: [], completed: [], seconds: 0 };
  const previewCourse = () => (S.running && S.course ? COURSES[S.course.key || (S.course.act === "run" ? "run" : "walk")] : course());
  const demoSpeed = () => {
    const goal = S.running ? S.goal : prefs.goal;
    return goal === "light" ? 3.2 : goal === "vigorous" ? (previewCourse().act === "run" ? 8 : 7.2) : 5.1;
  };
  function mapReadout(prefix, meters, seconds, estimated = false, preview = false) {
    $(prefix + "Distance").textContent = meters == null ? "–" : `${estimated ? "약 " : ""}${f1(meters / 1000)}km`;
    $(prefix + "Time").textContent = fmtTime(seconds);
    $(prefix + "TimeLabel").textContent = preview ? "시작부터 (예상)" : "시작부터";
  }
  function previewDistance(fraction, seconds = null) {
    const km = previewCourse().km * fraction;
    mapReadout("preview", km * 1000, seconds ?? km / demoSpeed() * 3600, false, true);
  }
  function demoFrame(now) {
    DEMO.raf = 0; if (!previewMap || S.running || RM.matches || !DEMO.vis || $("setup").hidden || document.visibilityState === "hidden") return;
    const phase = Math.max(0, now - DEMO.t0), lap = Math.floor(phase / (DEMO.LAP + DEMO.HOLD));
    if (lap !== DEMO.lap) { DEMO.lap = lap; buildDemoSegments(); }
    const t = phase % (DEMO.LAP + DEMO.HOLD), seconds = Math.min(1, t / DEMO.LAP) * DEMO.seconds;
    const segment = DEMO.segments.find(s => seconds < s.end) || DEMO.segments.at(-1);
    const fraction = Math.max(0, Math.min(1, (seconds - segment.start) / segment.duration));
    const along = segment.from + (segment.to - segment.from) * fraction;
    for (const s of DEMO.segments.slice(DEMO.completed.length)) {
      if (seconds + 1e-7 < s.end) break;
      const kmh = s.km / (s.duration / 3600), zone = I.zoneFor(I.metFor(previewCourse().act, kmh)).key;
      DEMO.completed.push({ name: s.name, from: s.from, to: s.to, zone, seconds: s.end });
      previewMap.setSegments(DEMO.completed); renderCourseSteps();
    }
    previewMap.draw(previewMap.course.toPx(along)); demoZone();
    previewDistance(along / previewMap.course.len, seconds); DEMO.raf = requestAnimationFrame(demoFrame);
  }
  function buildDemoSegments() {
    const C = previewMap.course, stops = C.postDistances(previewCourse().key);
    const speeds = [2.8 + Math.random() * 0.8, 4.4 + Math.random() * 1.2, (previewCourse().act === "run" ? 8 : 7.2) + Math.random() * 0.8];
    for (let i = speeds.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [speeds[i], speeds[j]] = [speeds[j], speeds[i]]; }
    DEMO.seconds = 0; DEMO.completed = [];
    DEMO.segments = stops.slice(1).map((post, i) => {
      const km = post.km - stops[i].km, duration = km / speeds[i % speeds.length] * 3600, start = DEMO.seconds;
      DEMO.seconds += duration;
      return { name: post.name, from: stops[i].km / C.c.km * C.len, to: post.km / C.c.km * C.len, km, duration, start, end: DEMO.seconds };
    });
    previewMap.setSegments([]); renderCourseSteps();
  }
  function demoZone() {
    $("mapChip").textContent = "미리보기";
    previewMap.ring.setAttribute("stroke", I.ZONES[DEMO.completed.at(-1)?.zone]?.color || "#94a3b8");
  }
  function renderColorKey() {
    const box = $("previewPace"); if (box.dataset.key === "colors") return;
    box.dataset.key = "colors"; box.classList.add("colorKey"); clear(box);
    for (const key of ["light", "moderate", "vigorous"]) {
      const z = I.ZONES[key]; box.append(el("span", { class: "colorSwatch", role: "img", title: z.label, "aria-label": z.label, style: { background: z.color } }));
    }
  }
  function demoStop() { if (DEMO.raf) { cancelAnimationFrame(DEMO.raf); DEMO.raf = 0; DEMO.phase = Math.max(0, performance.now() - DEMO.t0); } }
  function demoStart() { if (DEMO.raf) return; DEMO.t0 = performance.now() - DEMO.phase; DEMO.raf = requestAnimationFrame(demoFrame); }
  function previewSync() {
    if (!previewMap) return;
    renderCourseSteps();
    const chip = $("mapChip"), sv = previewMap.svg;
    if (S.running) { // real position from the running session (same course), never the demo
      demoStop(); sv.classList.remove("mDemo");
      const fix = !!(M.view && M.snap && G.id != null), est = fix ? mapEstimate() : null, pos = M.view ? est ?? M.prev : null;
      previewMap.setProgress(pos, I.ZONES[S.posts?.at(-1)?.zone]?.color || "#94a3b8", { estimate: M.restored || est != null });
      previewMap.setSegments(S.posts || []);
      mapReadout("preview", est != null ? est / previewMap.course.len * S.course.km * 1000 : G.dist, elapsed(), est != null);
      renderColorKey();
      const t = pos == null ? "측정 중 · 위치 찾는 중" : M.restored ? "마지막 확인 위치" : !fix ? "출발 위치" : est != null ? "● 내 위치 (추정)" : "● 내 위치";
      if (chip.textContent !== t) chip.textContent = t; chip.className = "chip live"; return;
    }
    chip.className = "chip"; sv.classList.add("mDemo");
    if (!DEMO.segments.length) buildDemoSegments(); else previewMap.setSegments(DEMO.completed);
    renderColorKey();
    cancelAnimationFrame(previewMap.anim); previewMap.anim = 0; previewMap.target = null;
    previewMap.avatar.classList.remove("est"); previewMap.ring.setAttribute("stroke", "#00215D"); previewMap.avatar.setAttribute("visibility", "visible");
    if (RM.matches) { demoStop(); DEMO.phase = 0; DEMO.lap = -1; DEMO.completed = []; previewMap.setSegments([]); renderCourseSteps(); previewMap.draw(0); demoZone(); previewDistance(0); return; } // reduced motion: stand still at START
    if (previewMap.shown == null) { previewMap.draw(0); previewDistance(0); }
    demoZone();
    if (DEMO.vis && !$("setup").hidden && document.visibilityState !== "hidden") demoStart(); else demoStop();
  }
  const previewBib = () => { renderExSum(); if (previewMap) previewSync(); };
  // home: one-line summary of 운동 설정 (opens the tab)
  function renderExSum() {
    const c = S.running ? S.course : course(), goal = `🎯 ${I.ZONES[S.running ? S.goal : prefs.goal].label} · ${targetText(c, S.running ? S.goal : prefs.goal)}`;
    const t = [goal, prefs.mode === "watch" ? "⌚ 워치 있음" : "📱 휴대폰만"].join(" · ");
    $("exSumText").textContent = t; $("exSummary").setAttribute("aria-label", `운동 설정 열기 · ${t.replace(/[🎯⌚📱]\s?/gu, "")}`);
  }
  function renderPreview() {
    const c = previewCourse(); if (previewKey === c.key) return previewSync(); previewKey = c.key;
    demoStop(); DEMO.phase = 0; DEMO.lap = -1; DEMO.segments = []; DEMO.completed = []; // new course → lap starts at START
    previewMap = new OncoMap.CourseMap($("mapPreview"), geo(c.key), { act: c.act, scale: 2.8, padAvatar: true, theme: prefs.avatar }); previewBib();
    $("courseTitle").textContent = `${c.label} 공식 코스`;
    renderCourseSteps();
  }
  function renderCourseSteps() {
    const c = previewCourse(), speed = demoSpeed(), posts = S.running ? S.posts || [] : DEMO.completed, list = $("courseSteps");
    const signature = JSON.stringify([c.key, speed, S.running, posts.map(p => [p.name, p.seconds, p.zone])]);
    if (list.dataset.signature === signature) return;
    list.dataset.signature = signature; clear(list);
    const steps = geo(c.key).postDistances(c.key);
    for (const [index, step] of steps.entries()) {
      const name = step.name.replace(/^START\((.*)\)$/, "출발 · $1").replace(/^FINISH\((.*)\)$/, "도착 · $1");
      const recorded = index > 0 ? posts.find(p => p.name === step.name) : null;
      const zone = I.ZONES[recorded?.zone];
      const seconds = recorded ? recorded.seconds : step.km == null ? null : step.km / speed * 3600;
      const time = seconds == null ? "–" : fmtTime(seconds);
      const distance = step.km == null ? "미정" : `${step.km.toFixed(2)}km`;
      list.append(el("li", { "data-zone": zone?.key || "", style: { color: zone ? zone.textColor || zone.color : "" } },
        el("span", { class: "stepName" }, `${index + 1}. ${name}`),
        el("span", { class: "stepStats" }, el("b", { class: "stepDistance", "aria-label": `출발부터 누적 거리 ${distance}` }, distance),
          el("span", { class: `stepArrival${recorded ? " recorded" : ""}`, "aria-label": `${recorded ? S.running ? "실제 기록" : "미리보기 도착" : "예상 도착"} ${time}` }, `${recorded ? S.running ? "기록 " : "예시 " : ""}${time}`))));
    }
    $("courseStepNote").textContent = `출발부터 누적 · 지도상 추정 거리\n${speed}km/h 기준 예상 도착 (분:초 / 시:분:초)${S.running ? " · 기록은 실제 도착시간" : ""}`;
  }
  if ("IntersectionObserver" in window) new IntersectionObserver((es) => { DEMO.vis = es[es.length - 1].isIntersecting; previewSync(); }).observe($("mapPreview"));
  document.addEventListener("visibilitychange", () => previewSync());
  if (RM.addEventListener) RM.addEventListener("change", () => previewSync());
  const M = { view: null, prev: null, trail: [], snap: null, off: false, fixAt: 0, hasFix: false, restored: false };
  function mapStart(resume) {
    const c = S.course; if (!c.key) c.key = c.act === "run" ? "run" : "walk";
    M.view = new OncoMap.CourseMap($("mapLive"), geo(c.key), { act: c.act, live: true, fullCourse: true, scale: 1.25, padAvatar: true, bib: prefs.bib, theme: prefs.avatar });
    if (!resume) { M.prev = 0; M.fixAt = 0; M.hasFix = false; M.restored = false; }
    else {
      if (!(typeof M.prev === "number" && Number.isFinite(M.prev) && M.prev >= 0 && M.prev <= M.view.course.len)) M.prev = null;
      M.hasFix = M.prev != null; M.restored = M.hasFix;
    }
    M.trail = []; M.snap = null; M.off = false; mapInfo();
  }
  function mapOnFix(lat, lng) {
    if (!M.view) return;
    const sn = M.view.course.snap([lat, lng], M.prev, mapEstimate());
    M.off = sn.d > 60; if (!M.off) { M.prev = sn.along; M.fixAt = elapsed(); M.hasFix = true; M.restored = false; } M.snap = sn; mapInfo();
  }
  // No on-route fix for a while (web lock mode: GPS sleeps with the screen): estimate from my own average pace so far.
  // Only forward, never past the finish; null when there is nothing sensible to estimate from.
  function mapEstimate() {
    if (!M.view || M.prev == null || M.restored || S.paused) return null;
    const e = elapsed(), since = e - M.fixAt; if (since < 20 || M.prev < 100 || M.fixAt < 60) return null;
    const vmax = S.course.act === "run" ? 4.5 : 2.2, rate = Math.max(0.5, Math.min(vmax, M.prev / M.fixAt));
    return Math.min(M.view.course.len * 0.98, M.prev + rate * since);
  }
  function mapInfo(zoneColor) {
    if (!M.view) return;
    if (!$("setup").hidden) previewSync(); // home card mirrors my real position while measuring
    const C = M.view.course, haveFix = M.snap && G.id != null, est = haveFix ? mapEstimate() : null, pos = est ?? M.prev;
    M.view.setProgress(pos, I.ZONES[S.posts?.at(-1)?.zone]?.color || "#94a3b8", { estimate: M.restored || est != null });
    M.view.setSegments(S.posts || []);
    mapReadout("liveMap", est != null ? est / C.len * S.course.km * 1000 : G.dist, elapsed(), est != null);
    $("mapOff").hidden = !(haveFix && M.off);
    if (!haveFix || M.restored) {
      const place = M.restored ? "마지막 확인 위치 표시" : pos == null ? "현재 위치 확인 필요" : "출발 위치 표시";
      $("mapProg").textContent = `${place} · ${S.gps && G.id != null ? "GPS 신호를 찾는 중" : "GPS 꺼짐"}`; return;
    }
    const frac = Math.max(0, Math.min(1, (pos ?? 0) / C.len));
    $("mapProg").textContent = `${est != null ? "약 " : ""}${f1(frac * S.course.km)} / ${S.course.km}km · ${Math.round(frac * 100)}%${est != null ? " (추정)" : ""}`;
  }
  const toggleBig = (on) => { $("mapWrap").classList.toggle("big", on); $("mapClose").hidden = !on; document.body.style.overflow = on ? "hidden" : ""; if (M.view) M.view.setBig(on); };
  const togglePreview = (on) => { $("mapCard").classList.toggle("big", on); $("previewClose").hidden = !on; $("previewExpand").setAttribute("aria-expanded", String(on)); document.body.style.overflow = on ? "hidden" : ""; };
  $("previewExpand").addEventListener("click", () => togglePreview(true));
  $("mapPreview").addEventListener("click", () => togglePreview(!$("mapCard").classList.contains("big")));
  $("mapPreview").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("mapPreview").click(); } });
  $("previewClose").addEventListener("click", (e) => { e.stopPropagation(); togglePreview(false); });
  $("mapLive").addEventListener("click", () => toggleBig(!$("mapWrap").classList.contains("big")));
  $("mapLive").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("mapLive").click(); } });
  $("mapClose").addEventListener("click", (e) => { e.stopPropagation(); toggleBig(false); });

  function renderTarget() {
    renderPreview(); renderExSum();
    const c = course(), box = $("targetCard"); clear(box);
    box.append(el("div", { class: "tHead" }, el("span", null, `🎯 ${I.ZONES[prefs.goal].label} 목표`), el("b", null, c.label)));
    box.append(el("p", { class: "strong", id: "targetDuration" }, `완주 ${targetText(c, prefs.goal)}`));
    box.append(el("p", { class: "small" }, "일시정지를 제외한 운동시간 기준 · 개인 체력과 경사에 따라 실제 강도는 달라요."));
    if (c.act === "run") box.append(el("p", { class: "small" }, "5km 코스도 천천히 걷는 구간은 걷기 속도로 계산해요."));
    const { moderateFrom, vigorousFrom } = I.zoneSpeeds(c.act);
    const rows = [["light", `${moderateFrom}km/h 미만`], ["moderate", `${moderateFrom} 이상~${vigorousFrom} 미만 km/h`], ["vigorous", `${vigorousFrom}km/h 이상`]];
    box.append(el("p", { class: "small" }, "속도에 따른 강도 추정"));
    for (const [z, speed] of rows) box.append(el("div", { class: "row" }, el("span", null, el("i", { class: "dot", style: { background: I.ZONES[z].color } }), I.ZONES[z].label), el("b", null, speed)));
  }
  const durationText = (s) => {
    s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
    return `${h ? h + "시간 " : ""}${m ? m + "분 " : ""}${sec ? sec + "초" : ""}`.trim() || "0초";
  };
  function targetText(c, goal) {
    const t = I.targetTime(c.act, c.km, goal);
    if (t.max == null) return `${durationText(Math.floor(t.min) + 1)} 이상`;
    if (goal === "vigorous") return `${durationText(Math.floor(t.max))} 이내`;
    return `${durationText(Math.floor(t.min) + 1)}~${durationText(Math.floor(t.max))}`;
  }
  document.querySelectorAll("[data-goal]").forEach(b => b.addEventListener("click", () => {
    prefs.goal = b.dataset.goal; savePrefs();
    if (S.running) { S.goal = prefs.goal; persistActive(); renderPosts(); }
    renderSetup();
  }));

  // Manual post arrival: time comes from the active timer; distance requires fresh on-route GPS.
  const postNames = () => geo(S.course.key).c.steps.slice(1, -1);
  function makePost(name, seconds, isFinish = false) {
    const C = geo(S.course.key), list = S.posts || [], prev = list.at(-1);
    const from = prev ? prev.along : S.postStartKnown ? 0 : null, before = prev ? prev.seconds : 0;
    const fresh = S.gps && G.ok && G.id != null && M.hasFix && !M.restored && !M.off && G.lastFixAt > 0 && Date.now() - G.lastFixAt <= GAP;
    let along = fresh && (!isFinish || C.len - M.prev < 60) ? (isFinish ? C.len : M.prev) : null;
    if (along != null && from != null && along < from) along = null;
    const duration = Math.max(0, seconds - before), uninterrupted = G.gaps === (prev ? prev.gaps : 0);
    const km = from != null && along != null && along > from ? (along - from) / C.len * S.course.km : null;
    const kmh = km != null && duration > 0 ? km / duration * 3600 : null;
    const zone = uninterrupted && kmh != null && kmh > 0 && kmh <= 30 ? I.zoneFor(I.metFor(S.course.act, kmh)).key : null;
    return { name, seconds, duration, along, from, to: along, km, zone, gaps: G.gaps, finish: isFinish };
  }
  function fillPostList(node, posts) {
    const signature = JSON.stringify(posts); if (node.dataset.posts === signature) return;
    node.dataset.posts = signature; clear(node);
    for (const [i, p] of posts.entries()) {
      const z = I.ZONES[p.zone], label = z ? z.label : "판정 불가";
      node.append(el("li", { style: { borderColor: z ? z.color : "#94a3b8" } },
        el("b", { title: label, "aria-label": `${p.name} · ${label}`, style: { color: z ? z.textColor || z.color : "#475569" } }, `${i + 1}. ${p.name}`),
        el("small", null, `시작부터 ${fmtTime(p.seconds)} · 구간 ${fmtTime(p.duration)}`),
        el("small", null, p.km != null ? `지도상 약 ${p.km.toFixed(2)}km${z ? " · 속도 기준 추정" : " · 위치·시간 확인 부족"}` : "구간 거리 확인 불가")));
    }
  }
  function renderPosts() {
    if (!S.running) return;
    const posts = S.posts || [], next = postNames()[posts.length];
    $("liveTarget").textContent = `${I.ZONES[S.goal].label} 목표 · ${S.course.label} 완주 ${targetText(S.course, S.goal)}`;
    $("postArrive").textContent = next ? `${posts.length + 1}. ${next} 도착 기록` : "모든 post 기록 완료 · 도착 후 ‘완주’를 누르세요";
    $("postArrive").disabled = S.paused || !next;
    $("postUndo").hidden = posts.length === 0;
    $("postStatus").textContent = S.paused ? "일시정지 중 · 재개 후 기록할 수 있어요." : posts.length ? `${posts.length}개 post 기록 완료` : "첫 post부터 순서대로 기록해 주세요.";
    fillPostList($("postList"), posts);
  }
  $("postArrive").addEventListener("click", () => {
    if (!S.running || S.paused) return;
    const next = postNames()[(S.posts || []).length], seconds = elapsed();
    if (!next) return;
    if (seconds - (S.posts.at(-1)?.seconds || 0) < 5) { $("postStatus").textContent = "직전 기록과 너무 가까워요. 실제 도착한 지점에서 기록해 주세요."; return; }
    if (!confirm(`${next}에 도착하셨나요? 현재 운동시간으로 post를 기록합니다.`)) return;
    S.posts.push(makePost(next, seconds)); persistActive(); mapInfo(); renderPosts();
  });
  $("postUndo").addEventListener("click", () => {
    if (!S.running || !S.posts.length || !confirm("마지막 post 기록을 취소할까요?")) return;
    S.posts.pop(); persistActive(); mapInfo(); renderPosts();
  });
  document.querySelectorAll("[data-avatar]").forEach((b) => b.addEventListener("click", () => { prefs.avatar = b.dataset.avatar; savePrefs();
    setChecked("[data-avatar]", "avatar", prefs.avatar); for (const m of [previewMap, M.view]) if (m) m.setTheme(prefs.avatar); })); // applies instantly (home preview + measuring map)
  document.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => {
    prefs.mode = b.dataset.mode; savePrefs(); renderSetup();
    if (S.running) { S.mode = prefs.mode; renderLiveCourse(); renderHr(); persistActive(); }
  }));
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
    const mode = S.running ? S.mode : prefs.mode;
    $("hrCard").hidden = mode !== "watch"; if (mode !== "watch") return;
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
  const S = { running: false, paused: false, startTs: 0, accMs: 0, segStart: 0, course: null, mode: "nowatch", gps: false, away: false, goal: "moderate", posts: [], postStartKnown: false }; // away: measuring in the background while home is shown
  const elapsed = () => (S.accMs + (S.running && !S.paused ? Date.now() - S.segStart : 0)) / 1000;
  const persistActive = () => save(K.active, { ...S, hrSum: hr.sum, hrN: hr.n, gpsDist: G.dist, gpsGaps: G.gaps, mapAlong: M.hasFix ? M.prev : null, mapFixAt: M.hasFix ? M.fixAt : null });
  let tick = null, wake = null, wakePending = null, wakeIssue = "";
  // App setting and optional saver both request screen wake lock; neither provides locked-screen GPS.
  const wantWake = () => S.running && (NATIVE() || SV.on || (!S.paused && prefs.keepScreenOn));
  function renderDeviceSettings() {
    $("keepScreenOn").checked = !!prefs.keepScreenOn;
    $("screenOnStatus").textContent = !prefs.keepScreenOn ? "꺼짐 · 휴대폰의 자동 잠금 설정을 따라요."
      : !("wakeLock" in navigator) ? "이 브라우저는 화면 켜짐 유지를 지원하지 않아요."
      : wake && !wake.released ? "화면 켜짐 유지 중 · 배터리 사용량이 늘 수 있어요."
      : wakeIssue || (S.running && !S.paused ? "화면 켜짐 유지를 요청해요. 기기 상태에 따라 해제될 수 있어요." : "운동을 시작하거나 재개하면 화면 켜짐 유지를 요청해요.");
    renderSaverWake();
  }
  $("keepScreenOn").addEventListener("change", async (e) => {
    prefs.keepScreenOn = e.target.checked; wakeIssue = ""; savePrefs(); renderDeviceSettings();
    if (S.running) { const [title, text] = lockNoteText(); $("lockTitle").textContent = title; $("lockText").textContent = text; }
    if (wantWake()) await wakeOn(); else wakeOff();
  });
  async function wakeOn() {
    if (!wantWake()) return false;
    if (!("wakeLock" in navigator) || document.visibilityState !== "visible") { renderDeviceSettings(); return false; }
    if (wake && !wake.released) return true;
    if (wakePending) return wakePending;
    wakePending = (async () => {
      try {
        const sentinel = await Promise.resolve().then(() => navigator.wakeLock.request("screen"));
        if (!wantWake() || document.visibilityState !== "visible") { await sentinel.release(); return false; }
        wake = sentinel; wakeIssue = ""; $("wakeBadge").hidden = false;
        sentinel.addEventListener("release", () => {
          if (wake !== sentinel) return;
          wake = null; $("wakeBadge").hidden = true;
          if ((prefs.keepScreenOn || SV.on) && S.running) wakeIssue = "화면 켜짐 유지가 해제됐어요. 앱으로 돌아오거나 설정을 다시 켜 주세요.";
          renderDeviceSettings();
        });
        renderDeviceSettings(); return true;
      } catch { wakeIssue = "화면 켜짐 유지를 사용할 수 없어요. 기기의 절전 설정을 확인해 주세요."; renderDeviceSettings(); return false; }
      finally { wakePending = null; }
    })();
    return wakePending;
  }
  function wakeOff() { const old = wake; wake = null; try { if (old) Promise.resolve(old.release()).catch(() => {}); } catch {} $("wakeBadge").hidden = true; renderDeviceSettings(); }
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
    if (prefs.keepScreenOn) return ["화면 켜짐 유지를 요청해요", "전원 버튼으로 잠그면 GPS가 멈출 수 있어요. 화면을 다시 켜면 시간은 이어서 계산해요."];
    // web (iPhone Safari and Android Chrome alike): the browser pauses GPS while the screen is off → 잠금 모드
    if (/Android/i.test(navigator.userAgent || "")) return ["🔒 잠그고 주머니에 넣어도 돼요", "안드로이드 크롬도 화면이 꺼지면 GPS가 잠시 멈춰요. 위치는 흐리게 짐작해요 · 결승선에서 🏁 완주"];
    return ["🔒 잠그고 주머니에 넣어도 돼요", "시간은 계속 재요 · 결승선에서 🏁 완주"];
  }

  const TABS = ["setup", "exercise", "records", "photos", "past", "settings"];
  let exerciseFrom = "setup";
  function show(id) {
    if (id !== "summary") window.OncoCertificate.hide();
    if (id === "exercise" && $("exercise").hidden) exerciseFrom = [...TABS, "live", "summary"].find((s) => !$(s).hidden) || "setup";
    for (const s of [...TABS, "live", "summary"]) $(s).hidden = s !== id; window.scrollTo(0, 0);
    if (S.running) S.away = id !== "live";
    if (id === "live") histMark("live"); else if (id === "summary") histMark("summary"); else if (id !== "setup") histMark("tab");
    const tabbed = TABS.includes(id); $("tabBar").hidden = !tabbed; document.body.classList.toggle("hasTabs", tabbed);
    document.querySelectorAll("#tabBar .tab").forEach((t) => { if (t.dataset.tab === (id === "exercise" ? "setup" : id)) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current"); });
    renderBanner(); if (previewMap) previewSync(); } // pause/resume the home preview right away (IntersectionObserver is async)
  function renderPastEvents() {
    const box = $("pastEventsList"); if (!box) return;
    clear(box);
    const events = (window.ONCORUN_CONFIG && Array.isArray(window.ONCORUN_CONFIG.pastEvents)) ? window.ONCORUN_CONFIG.pastEvents : [];
    const hist = load(K.hist, []).filter(h => h.completed !== false && h.km > 0 && h.seconds > 0);
    for (const ev of events) {
      const myRecs = hist.filter(h => new Date(h.date).getFullYear() === ev.year);
      const head = el("div", { class: "pastCardHead" },
        el("div", { class: "pastTitleWrap" },
          el("span", { class: "pastYearBadge" }, `${ev.year} · 제${ev.edition}회`),
          el("h3", { class: "pastCardTitle" }, ev.title),
          ev.slogan ? el("p", { class: "pastSlogan" }, `“${ev.slogan}”`) : null
        ),
        myRecs.length ? el("span", { class: "pastMyBadge" }, `나의 완주 ${myRecs.length}회 ✓`) : null
      );
      const meta = el("dl", { class: "pastMeta" },
        el("div", null, el("dt", null, "개최 일시"), el("dd", null, ev.date)),
        el("div", null, el("dt", null, "개최 장소"), el("dd", null, ev.venue)),
        el("div", null, el("dt", null, "공식 코스"), el("dd", null, ev.courses)),
        el("div", null, el("dt", null, "참가 규모"), el("dd", null, ev.participants)),
        el("div", null, el("dt", null, "기부 및 후원"), el("dd", null, ev.donation))
      );
      const ul = el("ul", { class: "bullets pastBullets" });
      for (const line of ev.highlights || []) ul.append(el("li", null, line));
      let myBox = null;
      if (myRecs.length) {
        myBox = el("div", { class: "pastMyRecords" }, el("strong", null, `🏅 이 기기에 저장된 ${ev.year}년 완주 기록`));
        for (const r of myRecs.slice(0, 3)) {
          myBox.append(el("p", { class: "small" }, `${new Date(r.date).toLocaleDateString("ko-KR")} · ${r.label} · ${fmtTime(r.seconds)}`));
        }
      }
      box.append(el("article", { class: "card pastCard", "data-edition": String(ev.edition) }, head, meta, el("h4", { class: "pastSubH" }, "주요 내용 및 의의"), ul, myBox));
    }
  }
  function openTab(id) { if (id === "setup") return goHome(); closeHelp(); show(id); if (id === "records") renderHistory(); if (id === "settings") renderDeviceSettings(); if (id === "photos") renderPhotos(); if (id === "past") renderPastEvents(); }
  function openDonationCard() {
    openTab("past");
    const card = $("donationCard");
    if (card && typeof card.scrollIntoView === "function") setTimeout(() => card.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  }
  if ($("homeDonateQrBtn")) $("homeDonateQrBtn").addEventListener("click", openDonationCard);
  if ($("settingsDonateBtn")) $("settingsDonateBtn").addEventListener("click", openDonationCard);
  renderPastEvents();
  let photoRecords = [];
  function selectPhotoMode(finisher) {
    window.OncoCertificate.hide();
    $("photoFinishOptions").hidden = !finisher;
    for (const [id, selected] of [["photoParticipation", !finisher], ["photoFinisher", finisher]]) {
      $(id).setAttribute("aria-pressed", String(selected)); $(id).className = `btn ${selected ? "primary" : "secondary"}`;
    }
    $("photoCertificateSlot").append($("certificatePanel"));
    if (finisher) {
      const rec = photoRecords[Number($("photoFinishRecord").value)];
      window.OncoCertificate.show(rec || { preview: true, date: Date.now(), label: "완주 코스가 표시돼요" });
    }
    else window.OncoCertificate.show({ kind: "participation", date: Date.now(), editionYear: parseTargetDate(prefs.targetDate).y, label: activeEditionLabel(), bib: prefs.bib });
  }
  function renderPhotos() {
    photoRecords = load(K.hist, []).filter(h => h.completed !== false && h.km > 0 && h.seconds > 0);
    clear($("photoFinishRecord"));
    photoRecords.forEach((h, i) => $("photoFinishRecord").append(el("option", { value: String(i) }, `${new Date(h.date).toLocaleDateString("ko-KR")} · ${h.label} · ${fmtTime(h.seconds)}`)));
    $("photoFinishRecord").disabled = !photoRecords.length;
    $("photoFinishRecord").closest("label").hidden = !photoRecords.length;
    $("photoFinishEmpty").hidden = !!photoRecords.length;
    selectPhotoMode(false);
  }
  $("photoParticipation").addEventListener("click", () => selectPhotoMode(false));
  $("photoFinisher").addEventListener("click", () => selectPhotoMode(true));
  $("photoFinishRecord").addEventListener("change", () => selectPhotoMode(true));
  document.querySelectorAll("#tabBar .tab").forEach((t) => t.addEventListener("click", () => openTab(t.dataset.tab)));
  $("exSummary").addEventListener("click", () => openTab("exercise"));
  $("exerciseBtn").addEventListener("click", () => openTab("exercise"));
  function leaveExercise() {
    if (exerciseFrom === "live") { if (S.running) backToLive(); else goHome(); }
    else if (exerciseFrom === "summary") show("summary");
    else openTab(exerciseFrom);
  }
  $("exerciseBack").addEventListener("click", leaveExercise);
  $("exerciseDone").addEventListener("click", leaveExercise);
  $("exercisePrevious").addEventListener("click", leaveExercise);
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
    const sb = $("startBtn"), lbl = S.running ? "● 측정 화면" : "시작";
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
  function renderLiveCourse() { $("liveCourse").textContent = `${S.course.label} · ${S.mode === "watch" ? "⌚ 워치 있음" : "📱 워치 없음"}`; }
  function start(resume) {
    if (!resume && S.running) return backToLive(); // one session at a time: never start a second course on top
    if (!resume) Object.assign(S, { running: true, paused: false, startTs: Date.now(), accMs: 0, segStart: Date.now(), course: course(), mode: prefs.mode, gps: !!prefs.gps, away: false }), (hr.sum = 0), (hr.n = 0), (G.dist = 0), (G.gaps = 0);
    if (!resume) { S.goal = prefs.goal; S.posts = []; S.postStartKnown = true; }
    if (!resume && previewMap) {
      demoStop(); DEMO.phase = 0; cancelAnimationFrame(previewMap.anim); previewMap.anim = 0;
      DEMO.lap = -1; DEMO.segments = []; DEMO.completed = []; previewMap.setSegments([]);
      previewMap.shown = previewMap.target = null; previewMap.setProgress(0, "#00215D");
      mapReadout("preview", 0, 0);
    }
    pendingFinish = null; $("saveError").hidden = true;
    renderLiveCourse();
    show("live"); renderHr(); updatePause(); mapStart(resume);
    { const [t1, t2] = lockNoteText(); $("lockTitle").textContent = t1; $("lockText").textContent = t2; $("lockNote").hidden = false;
      $("lockNote").classList.toggle("ok", BG_GPS()); $("gapNote").hidden = true; lastSeen = Date.now(); }
    if (S.gps) gpsStart(); else gpsOff("GPS 꺼짐 · 시간만 재요");
    wakeOn(); clearInterval(tick); tick = setInterval(() => { checkGap(); render(); renderBanner(); }, 1000); render(); persistActive(); nativeStatus();
  }
  function updatePause() { $("pauseBtn").textContent = S.paused ? "▶ 계속" : "⏸ 일시정지"; $("timer").classList.toggle("paused", S.paused); }
  $("startBtn").addEventListener("click", () => (S.running ? backToLive() : start(false)));
  $("pauseBtn").addEventListener("click", () => {
    pendingFinish = null; $("saveError").hidden = true;
    if (S.paused) { S.paused = false; S.segStart = Date.now(); lastSeen = Date.now(); wakeOn(); } else { S.accMs += Date.now() - S.segStart; S.paused = true; G.win = []; G.last = null; }
    G.ok = false; G.kmh = null; G.lastFixAt = 0;
    if (!wantWake()) wakeOff();
    updatePause(); persistActive(); render(); nativeStatus();
  });
  $("cancelBtn").addEventListener("click", () => openSheet()); // 측정 끝내기: 계속 / 저장하고 끝내기 / 기록 없이 끝내기
  // end of a session: GPS watch (Android: TrackerService) off, wake lock / 절전 화면 off, nothing carried over to the next one
  function stop() { closeSheet(false); saverOff(); toggleBig(false); M.trail = []; M.view = null; M.prev = null; M.snap = null; M.off = false; M.hasFix = false; M.restored = false; clearInterval(tick); tick = null; gpsStop();
    S.running = false; S.paused = false; S.away = false; save(K.active, { running: false }); try { localStorage.removeItem(K.active); } catch {} wakeOff(); $("gapNote").hidden = true;
    pendingFinish = null; $("saveError").hidden = true;
    Object.assign(G, { dist: 0, kmh: null, acc: null, ok: false, gaps: 0, rej: 0, lastFixAt: 0, gapOpen: false }); hr.sum = 0; hr.n = 0; renderBanner(); }

  // ---------- GPS (smoothed over ~12 s) ----------
  const G = { id: null, win: [], last: null, rej: 0, dist: 0, kmh: null, acc: null, ok: false, startedAt: 0, gaps: 0, lastFixAt: 0, gapOpen: false };
  function noteGpsGap() { if (!G.gapOpen && S.running && !S.paused) { G.gaps++; G.gapOpen = true; } }
  const GAP = 20000; // no fix for >20 s (screen locked on iPhone/browser): restart the distance anchor instead of adding a straight line
  const WIN = 12000, MAX_ACC = 30;
  function hav(a, b) { const R = 6371000, r = Math.PI / 180, dLa = (b.lat - a.lat) * r, dLo = (b.lng - a.lng) * r;
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }
  function gpsOff(msg) { G.ok = false; G.kmh = null; $("gpsStatus").textContent = msg; }
  function gpsStart() {
    if (!("geolocation" in navigator)) return gpsOff("GPS를 쓸 수 없어요 · 시간만 재요");
    gpsStop(); G.startedAt = Date.now(); $("gpsStatus").textContent = "GPS 찾는 중…";
    G.id = navigator.geolocation.watchPosition(onPos, (e) => {
      noteGpsGap();
      if (e.code === 1) { gpsStop(); M.snap = null; mapInfo(); gpsOff("위치 권한이 없어 시간만 재요"); }
      else gpsOff("GPS 약함 · 시간은 계속");
      render();
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  }
  function gpsStop() { if (G.id != null) navigator.geolocation.clearWatch(G.id); G.id = null; G.win = []; G.last = null; G.lastFixAt = 0; G.ok = false; G.kmh = null; }
  function onPos(p) {
    // fix time: the device timestamp (Android app replays fixes buffered while locked), else arrival time
    const now = Date.now(), ts = Number(p.timestamp), c = p.coords, t = Number.isFinite(ts) && Math.abs(now - ts) < 15 * 60000 ? ts : now; G.acc = c.accuracy;
    if (!S.running || S.paused) return;
    const lastT = G.win.length ? G.win[G.win.length - 1].t : G.last ? G.last.t : 0;
    if (lastT && t <= lastT) return; // duplicate / out of order
    if (lastT && t - lastT > GAP) { G.win = []; G.last = null; G.rej = 0; noteGpsGap(); }
    if (!(c.accuracy <= MAX_ACC)) { gpsOff(`GPS 약함(±${Math.round(c.accuracy)}m) · 시간은 계속`); render(); return; }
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
    G.lastFixAt = t; G.gapOpen = false;
    mapOnFix(pt.lat, pt.lng);
    if (p.oncorunReplay) return; // catching up after the screen was locked: update state only, draw once at the end
    $("gpsStatus").textContent = `GPS ±${Math.round(c.accuracy)}m`;
    render();
  }

  // ---------- 절전 화면: black, big text, repaint every 3 s, tap to exit (optional on every platform) ----------
  const SV = { on: false, timer: null, last: "" };
  function renderSaverWake() {
    if ($("saver").hidden) return;
    $("svWake").textContent = wake && !wake.released ? "화면이 켜진 채로 있어요 · 화면을 누르면 돌아가요"
      : !("wakeLock" in navigator) ? "화면 켜짐 유지를 지원하지 않아요. 자동 잠금으로 화면이 꺼질 수 있어요 · 누르면 돌아가요"
      : wakeIssue ? `${wakeIssue} 자동 잠금으로 화면이 꺼질 수 있어요 · 누르면 돌아가요`
      : "화면 켜짐 유지를 확인하는 중이에요 · 누르면 돌아가요";
  }
  async function saverOn() {
    SV.on = true; document.body.classList.add("saverOn"); $("saver").hidden = false; SV.last = "";
    renderSaverWake(); await wakeOn();
    if (!SV.on) return;
    renderSaverWake();
    saverPaint(); clearInterval(SV.timer); SV.timer = setInterval(saverPaint, 3000);
  }
  function saverOff() {
    if (!SV.on) return; SV.on = false; clearInterval(SV.timer); SV.timer = null;
    document.body.classList.remove("saverOn"); $("saver").hidden = true; if (!wantWake()) wakeOff(); if (S.running) render();
  }
  function saverPaint() {
    if (!SV.on) return;
    const z = Object.values(I.ZONES).find((x) => x.label === $("zoneBig").textContent);
    const prog = $("mapProg").textContent, km = /km/.test(prog) ? prog.split(" · ")[0] : `${S.course ? S.course.km : ""}km 코스`;
    const v = [$("speedNum").textContent, z ? z.label : $("zoneBig").textContent, fmtTime(elapsed()), km, z ? z.key : "none"];
    const key = v.join("|"); if (key === SV.last) return; SV.last = key; // repaint only when something changed
    $("svSpeed").textContent = v[0]; $("svZone").textContent = v[1]; $("svZone").className = "svZone sv-" + v[4]; $("svTime").textContent = v[2]; $("svKm").textContent = v[3];
  }
  $("saverBtn").addEventListener("click", saverOn);
  $("saver").addEventListener("click", saverOff);
  $("saver").addEventListener("keydown", (e) => { if (e.key === "Escape" || e.key === "Enter" || e.key === " ") saverOff(); });

  // ---------- live render ----------
  function render() {
    if (!S.running) return;
    if (G.lastFixAt && Date.now() - G.lastFixAt > GAP) { noteGpsGap(); gpsOff("GPS 신호가 끊겼어요 · 시간만 재요"); }
    if (SV.on) { if (Math.floor(elapsed()) % 3 !== 0) return; } // 절전 화면: compute only every ~3 s (nothing visible behind it)
    const e = elapsed(); $("timer").textContent = fmtTime(e);
    renderPosts();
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
    { const d = S.gps && G.dist > 0 ? (G.dist / 1000).toFixed(2) + "km" : "–"; if ($("liveDist").textContent !== d) $("liveDist").textContent = d; }
    const early = e < 180 && G.dist < 300; $("bandCard").hidden = early; if (!early) renderBand(e); if (S.mode === "watch") renderHr();
    if (Math.floor(e) % 5 === 0) persistActive();
  }
  // finish-time band: where would I land if I crossed the line now?
  function renderBand(e) {
    const c = S.course, bar = $("bar"); clear(bar);
    const { moderateFrom, vigorousFrom } = I.zoneSpeeds(c.act);
    const tV = I.minutesFor(c.km, vigorousFrom), tL = I.minutesFor(c.km, moderateFrom);
    const max = tL * 1.35, segs = [["vigorous", 0, tV], ["moderate", tV, tL], ["light", tL, max]];
    for (const [k, a, b] of segs) bar.append(el("div", { class: "seg2", style: { width: ((b - a) / max) * 100 + "%", background: I.ZONES[k].color, color: k === "light" ? "#172554" : "#fff" } }, I.ZONES[k].label));
    for (const t of [tV, tL]) bar.append(el("span", { class: "tick", style: { left: (t / max) * 100 + "%" } }, fmtTime(t * 60)));
    const m = e / 60; bar.append(el("span", { class: "marker", style: { left: Math.min(100, (m / max) * 100) + "%" } }));
    const z = I.zoneFor(I.metFor(c.act, c.km / Math.max(e / 3600, 1e-6)));
    $("bandNote").textContent = e < 60 ? `${c.label} 완주 시간 기준 강도표예요.` : `지금 ${c.km}km 결승선이라면 → ${z.label} (평균 시속 ${f1(c.km / (e / 3600))}km)`;
  }

  // ---------- finish ----------
  // 🏁 완주 (→ result screen) and '기록 저장하고 홈으로' (→ home) share the same rules. Returns false if the user chose to keep going.
  let pendingFinish = null;
  function storeFinished(rec, r, toHome) {
    const hist = load(K.hist, []);
    const updated = [rec, ...hist.filter((h) => h.id !== rec.id)].slice(0, 200);
    if (!save(K.hist, updated)) {
      if (!S.paused) { S.accMs += Date.now() - S.segStart; S.paused = true; }
      if (!wantWake()) wakeOff();
      G.win = []; G.last = null; G.ok = false; G.kmh = null;
      pendingFinish = { rec, r, toHome }; persistActive(); updatePause(); nativeStatus();
      show("live"); render(); $("saveError").hidden = false; $("retrySave").focus();
      return false;
    }
    stop();
    if (toHome) goHome(`✅ 기록을 저장했어요 · ${rec.label} ${fmtTime(rec.seconds)}`);
    else { showSummary(rec, r); renderHistory(); }
    return true;
  }
  $("retrySave").addEventListener("click", () => {
    if (pendingFinish) { const { rec, r, toHome } = pendingFinish; storeFinished(rec, r, toHome); }
  });
  function finishSession(toHome, completed = true) {
    if (!S.running) return false;
    const secs = elapsed(), c = S.course, avg = c.km / Math.max(secs / 3600, 1e-6);
    if (completed && (secs < 60 || avg > (c.act === "walk" ? 12 : 25))) {
      if (!confirm(`기록이 너무 짧아요 (${fmtTime(secs)}). ${c.km}km를 다 돌기엔 짧아서 주간 목표에는 넣지 않아요. 측정을 끝낼까요?`)) return false;
      stop(); if (toHome) goHome("기록이 너무 짧아서 저장하지 않았어요."); else showTooShort(secs, c); return true;
    }
    if (completed && !confirm(`${c.label} 공식 코스를 실제로 끝까지 완주하셨나요?\n완주 결과는 공식 거리와 운동시간으로 추정해요. 중도 종료라면 ‘취소’ 후 ‘중지’를 눌러 주세요.`)) return false;
    const r = completed ? I.summarize({ activity: c.act, km: c.km, seconds: secs, weightKg: num(prefs.weight, 25, 200) })
      : { seconds: secs, kmh: null, met: null, zone: null, modEq: 0 };
    const hrAvg = hr.n ? Math.round(hr.sum / hr.n) : null;
    const rec = { id: S.startTs, date: new Date().toISOString(), label: c.label, act: c.act, completed, km: completed ? c.km : null, seconds: Math.round(secs), kmh: r.kmh, met: r.met, zone: r.zone, modEq: r.modEq, hrAvg, gpsKm: G.dist > 0 ? G.dist / 1000 : null, gpsGaps: G.gaps > 0, bib: prefs.bib || "" };
    Object.assign(rec, { goal: S.goal, courseKey: c.key, mapAlong: M.hasFix ? M.prev : null,
      posts: [...S.posts, makePost(completed ? "도착 · 대운동장" : "중지 지점", secs, completed)] });
    return storeFinished(rec, r, toHome);
  }
  $("finishBtn").addEventListener("click", () => finishSession(false));
  function weekStart(d = new Date()) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  const weekTotal = () => load(K.hist, []).filter((h) => new Date(h.date) >= weekStart()).reduce((a, h) => a + (Number(h.modEq) || 0), 0);
  function showBib(b) { const ok = b && BIB_RE.test(String(b)); $("sumBib").hidden = !ok; $("sumBibNum").textContent = ok ? String(b) : ""; $("sumDate").textContent = new Date().toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric", weekday: "short" }); }
  function showTooShort(secs, c) {
    window.OncoCertificate.hide();
    $("sumZone").style.color = "#fff";
    $("summaryPosts").hidden = true;
    $("resultRing").hidden = false;
    $("sumTitle").textContent = "측정을 끝냈어요"; const sz = $("sumZone"); sz.textContent = "기록이 너무 짧아요"; sz.style.background = "#475569";
    $("ringPct").textContent = "0%"; $("ringCap").textContent = "이번 운동 = 주 150분 중 0% (기록 안 함)"; $("ringFg").style.strokeDashoffset = "326.73";
    $("sumModEq").textContent = `${fmtTime(secs)} 동안 ${c.km}km를 완주하기는 어려워요. 이번 측정은 기록하지 않았어요.`;
    clear($("stats")); showBib(prefs.bib); $("sumLock").hidden = true; const wk = weekTotal(), rem = Math.max(0, 150 - wk);
    $("sumRemain").textContent = rem > 0 ? `이번 주 ${wk}분 · 남은 ${rem}분` : `이번 주 150분 목표 달성! (${wk}분) 👏`;
    $("sumNote").textContent = "코스를 끝까지 돈 뒤 ‘완주’를 눌러 주세요."; show("summary");
  }
  function showSummary(rec, r) {
    $("summaryCertificateSlot").append($("certificatePanel"));
    window.OncoCertificate.show(rec);
    renderPostSummary(rec);
    $("resultRing").hidden = rec.completed === false;
    if (rec.completed === false) {
      $("sumZone").style.color = "#fff";
      $("sumTitle").textContent = "운동 기록을 저장했어요";
      $("sumZone").textContent = "중도 종료 · 시간 기록"; $("sumZone").style.background = "#475569";
      $("ringCap").textContent = ""; $("sumModEq").textContent = "완주하지 않은 기록은 공식 거리와 주간 중강도 시간에 합산하지 않아요.";
      clear($("stats")); showBib(rec.bib);
      const add = (k, v) => $("stats").append(el("div", null, el("dt", null, k), el("dd", null, v)));
      add("선택 코스", rec.label); add("운동시간", fmtTime(rec.seconds));
      add(rec.gpsGaps ? "GPS 거리 (신호 단절 구간 제외)" : "GPS 측정 거리", rec.gpsKm == null ? "측정 없음" : `${f1(rec.gpsKm)}km`);
      $("sumRemain").textContent = `이번 주 중강도 환산 ${weekTotal()}분`;
      $("sumNote").textContent = "중도 종료 기록은 전체 운동 강도를 판정하지 않아요."; $("sumLock").hidden = true;
      show("summary"); return;
    }
    $("sumTitle").textContent = "수고하셨어요! 🎉"; const z = I.ZONES[r.zone], sz = $("sumZone"); sz.textContent = `${z.label} 운동이었어요`; sz.style.background = z.color; sz.style.color = r.zone === "light" ? "#172554" : "#fff";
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
    $("sumNote").textContent = "완주 확인 기준 · 공식 거리와 운동시간으로 추정했어요. 몸의 느낌도 함께 보세요.";
    show("summary");
  }
  $("againBtn").addEventListener("click", () => goHome());
  $("sumBack").addEventListener("click", () => goHome());
  function renderPostSummary(rec) {
    const posts = rec.posts || []; $("summaryPosts").hidden = posts.length === 0;
    if (!posts.length) return;
    fillPostList($("summaryPostList"), posts);
    const view = new OncoMap.CourseMap($("summaryMap"), geo(rec.courseKey || rec.act), { act: rec.act, theme: prefs.avatar });
    view.setSegments(posts); view.setProgress(rec.mapAlong, "#00215D");
  }

  // ---------- ← 이전 (홈으로) · Android back button · browser/phone back gesture ----------
  // While measuring, ← 이전 / back just shows the home screen and the session keeps running in the background
  // (timer, GPS / Android TrackerService, distance, map progress). A '● 측정 중' banner on top leads back.
  // Ending a session is only ever explicit: 🏁 완주, or '■ 측정 끝내기' → 저장하고 끝내기 / 기록 없이 끝내기.
  const HS = "oncorun"; let skipPop = false, toastT = null;
  function histMark(v) { try { const st = history.state; if (st && st[HS]) { if (st[HS] !== v) history.replaceState({ [HS]: v }, ""); } else history.pushState({ [HS]: v }, ""); } catch {} }
  function histLeave() { try { if (history.state && history.state[HS]) { skipPop = true; history.back(); } } catch {} } // drop our entry so back from home leaves normally
  const sheetOpen = () => !$("backSheet").hidden;
  let sheetWasPaused = false;
  function openSheet() {
    if (!S.running) return goHome();
    saverOff(); toggleBig(false);
    sheetWasPaused = S.paused;
    if (!S.paused) { S.accMs += Date.now() - S.segStart; S.paused = true; }
    if (!wantWake()) wakeOff();
    G.win = []; G.last = null; G.ok = false; G.kmh = null; G.lastFixAt = 0;
    updatePause(); persistActive(); render(); nativeStatus();
    $("backText").textContent = `지금까지 ${fmtTime(elapsed())}${G.dist > 50 ? ` · ${f1(G.dist / 1000)}km` : ""}`;
    $("backSheet").hidden = false; document.body.style.overflow = "hidden"; $("backContinue").focus();
  }
  function closeSheet(resume = true) {
    if (!sheetOpen()) return;
    $("backSheet").hidden = true; document.body.style.overflow = "";
    if (resume && !sheetWasPaused && S.running && S.paused) { S.paused = false; S.segStart = Date.now(); lastSeen = Date.now(); wakeOn(); updatePause(); persistActive(); render(); nativeStatus(); }
    if (!$("live").hidden) $("backBtn").focus();
  }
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
    if (!$("exercise").hidden) { leaveExercise(); return true; }
    if ($("setup").hidden) { goHome(); return true; } // measuring screen → home (keeps measuring) · result → home
    return false;
  }
  $("backBtn").addEventListener("click", () => goHome());
  $("backContinue").addEventListener("click", closeSheet);
  $("backDim").addEventListener("click", closeSheet);
  $("backSave").addEventListener("click", () => { closeSheet(false); finishSession(false, false); });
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
      const z = h.completed === false ? { label: "중도 종료", color: "#475569" } : I.ZONES[h.zone] || I.ZONES.light, d = new Date(h.date);
      const bib = h.bib && BIB_RE.test(String(h.bib)) ? ` · 배번 ${h.bib}` : "";
      list.append(el("li", null, el("span", null, `${d.getMonth() + 1}/${d.getDate()} ${String(h.label)} · ${fmtTime(Number(h.seconds) || 0)}${bib}`),
        el("span", null, el("span", { class: "zt", style: { background: z.color, color: h.zone === "light" && h.completed !== false ? "#172554" : "#fff" } }, z.label), h.completed === false ? " 시간 기록" : ` ${Number(h.modEq) || 0}분`)));
      if (h.posts?.length) {
        const details = el("details", { class: "postHistory" }), postList = el("ol", { class: "postList" }), map = el("div", { class: "map postMap" });
        fillPostList(postList, h.posts);
        details.append(el("summary", null, `Post별 기록 · 목표 ${I.ZONES[h.goal]?.label || "중강도"}`), map, postList);
        details.addEventListener("toggle", () => { if (details.open && !map.firstChild) {
          const view = new OncoMap.CourseMap(map, geo(h.courseKey || h.act), { act: h.act, theme: prefs.avatar });
          view.setSegments(h.posts); view.setProgress(h.mapAlong, "#00215D");
        } });
        list.lastElementChild.append(details);
      }
      if (h.completed !== false && h.km > 0 && h.seconds > 0) {
        const certificateButton = el("button", { type: "button", class: "btn secondary historyCertificate" }, "완주 증명서");
        certificateButton.addEventListener("click", () => showSummary(h, I.summarize({ activity: h.act, km: h.km, seconds: h.seconds })));
        list.lastElementChild.append(certificateButton);
      }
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
  $("installBtn").addEventListener("click", doInstall);
  // ---------- QR 코드 토글 (앱 설정) ----------
  // 앱 설정 목록 맨 위 'QR 코드' 버튼을 누르면 아래 QR 카드만 펼치고, 다시 누르면 접어요.
  // 원래 앱 설정 화면의 위치·내용은 움직이지 않아요 (스크롤 이동 없음).
  const qrBtn = $("qrBtn"), qrCard = $("qrCard");
  if (qrBtn && qrCard) qrBtn.addEventListener("click", () => {
    const show = qrCard.hidden;
    qrCard.hidden = !show;
    qrBtn.setAttribute("aria-expanded", String(show));
  });
 $("installBtnTop").addEventListener("click", doInstall); $("andInstallBtn").addEventListener("click", doInstall);
  $("installClose").addEventListener("click", () => { sessionStorage.setItem("oncorun.installDismissed", "1"); $("installBar").hidden = true; });
  setupPlatform();
    if ("serviceWorker" in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController && !reloading && !S.running) { reloading = true; location.reload(); }
    });
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {}));
  }

  // ---------- boot (resume an active session after reload) ----------
  fillNumFields(); renderSetup(); renderHistory();
  const act = load(K.active, null);
  if (act && act.running && act.course) {
    const { hrSum, hrN, hrSamples, gpsDist, gpsGaps, mapAlong, mapFixAt, ...rest } = act;
    Object.assign(S, rest); hr.sum = Number(hrSum) || 0; hr.n = Number(hrN) || 0; G.dist = gpsDist || 0; G.gaps = Number(gpsGaps) || 0;
    if (!I.ZONES[S.goal]) S.goal = prefs.goal;
    if (!Array.isArray(S.posts)) S.posts = [];
    M.prev = typeof mapAlong === "number" && Number.isFinite(mapAlong) ? mapAlong : null;
    M.fixAt = typeof mapFixAt === "number" && Number.isFinite(mapFixAt) ? Math.max(0, Math.min(elapsed(), mapFixAt)) : 0;
    if (S.gps && !S.paused) G.gaps++; const away = !!act.away; start(true); if (away) goHome();
  }
  window.__oncorun = { S, G, hr, elapsed, M, PLAT, backAction, backToLive, demo: DEMO }; // test hook (read-only use)
})();

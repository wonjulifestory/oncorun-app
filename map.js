"use strict";
// Official course map: the organiser's course image (img/course-*.jpg, same origin) with the route traced in
// image pixels (courses.js img.px). GPS fixes snap to the same route matched to real walkways (courses.js path);
// anchors map metres-along-GPS-route -> pixels-along-image-route so the avatar sits on the drawn line.
(function (g) {
  const NS = "http://www.w3.org/2000/svg";
  const R = Math.PI / 180;
  function svg(tag, attrs, parent) { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; }
  function hav(a, b) { const dLa = (b[0] - a[0]) * R, dLo = (b[1] - a[1]) * R;
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * R) * Math.cos(b[0] * R) * Math.sin(dLo / 2) ** 2; return 2 * 6371000 * Math.asin(Math.sqrt(h)); }
  const cumOf = (pts, d) => { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + d(pts[i - 1], pts[i])); return c; };

  function Course(c) {
    this.c = c; const p = c.path; this.lat0 = p[0][0]; this.lon0 = p[0][1]; this.k = Math.cos(this.lat0 * R);
    this.m = p.map((q) => this.toM(q)); // local metres (x east, y north)
    this.cum = cumOf(this.m, (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]));
    this.len = this.cum[this.cum.length - 1];
    this.px = c.img.px; this.pcum = cumOf(this.px, (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1])); this.plen = this.pcum[this.pcum.length - 1];
    this.anchors = c.anchors || [[0, 0], [this.len, this.plen]];
  }
  Course.prototype.toM = function (q) { return [(q[1] - this.lon0) * 111320 * this.k, (q[0] - this.lat0) * 110540]; };
  // Nearest point on route; prefers segments near the previous progress so loops/out-and-back don't jump.
  // hint (optional): expected metres along (e.g. after the screen was locked) — breaks ties on shared out-and-back paths.
  Course.prototype.snap = function (q, prev, hint) {
    const P = this.toM(q);
    // score = distance + penalty for going backwards, so on shared out-and-back paths the forward leg wins ties
    const scan = (lo, hi) => { let b = null;
      for (let i = 1; i < this.m.length; i++) {
        if (this.cum[i] < lo || this.cum[i - 1] > hi) continue;
        const A = this.m[i - 1], B = this.m[i], dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy || 1e-9;
        const t = Math.max(0, Math.min(1, ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / L2));
        const x = A[0] + t * dx, y = A[1] + t * dy, d = Math.hypot(P[0] - x, P[1] - y);
        const along = this.cum[i - 1] + t * Math.sqrt(L2), sc = d + (prev != null && along < prev ? (prev - along) * 0.5 : 0);
        if (!b || sc < b.sc) b = { d, x, y, along, sc };
      } return b; };
    let best = null;
    if (prev != null) { best = scan(prev - 80, prev + 350); if (best && best.d > 60) best = null; }
    else { best = scan(-1, this.len * 0.3); if (best && best.d > 60) best = null; } // start and finish share the stadium: begin on the outbound leg
    if (!best && hint != null && prev != null) { // after a gap: look around the estimate first (forward of prev only)
      const h = Math.max(prev, Math.min(this.len, hint)); best = scan(Math.max(prev - 80, h - 600), h + 600); if (best && best.d > 60) best = null; }
    if (!best) { best = scan(-1, Infinity); if (prev != null && best.along < prev - 150 && best.along < this.len * 0.15 && prev > this.len * 0.6) best.along = Math.max(best.along, prev); }
    return best;
  };
  // metres along GPS route -> pixels along the image route (piecewise linear between landmarks)
  Course.prototype.toPx = function (along) {
    const A = this.anchors; if (along <= 0) return 0;
    for (let i = 1; i < A.length; i++) if (along <= A[i][0]) { const a = A[i - 1], b = A[i]; return a[1] + (b[1] - a[1]) * (along - a[0]) / ((b[0] - a[0]) || 1); }
    return this.plen;
  };
  // Landmarks on the supplied illustration, in course order. Existing named trace points are
  // reused; fountain = adjacent outbound path, walk memorial = nearby north-return path.
  // These are planning estimates, NOT surveyed checkpoint coordinates or arrival geofences.
  const POST_PIXELS = {
    walk: [null, [545, 1380], [578, 1054], [504, 847], [250, 1038], [298, 1344], null],
    run: [null, [545, 1380], [578, 1051], [591, 318], [560, 53], [503, 648], [461, 904], [420, 1032], [298, 1344], null]
  };
  Course.prototype.postDistances = function (key) {
    let previous = 0;
    return (this.c.steps || []).map((name, index, steps) => {
      if (index === 0) return { name, km: 0 };
      if (index === steps.length - 1) return { name, km: this.c.km };
      const q = POST_PIXELS[key]?.[index]; if (!q) return { name, km: null };
      let best = null;
      for (let i = 1; i < this.px.length; i++) {
        const a = this.px[i - 1], b = this.px[i], dx = b[0] - a[0], dy = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        const s = this.pcum[i - 1] + t * (this.pcum[i] - this.pcum[i - 1]);
        if (s < previous) continue;
        const distance = Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy);
        if (!best || distance < best.distance) best = { s, distance };
      }
      if (!best) return { name, km: null };
      previous = best.s;
      const A = this.anchors;
      let i = 1; while (i < A.length - 1 && A[i][1] < best.s) i++;
      const a = A[i - 1], b = A[i], fraction = Math.max(0, Math.min(1, (best.s - a[1]) / (b[1] - a[1] || 1)));
      const along = a[0] + fraction * (b[0] - a[0]);
      return { name, km: Math.min(this.c.km, along / this.len * this.c.km) };
    });
  };
  // point + index on the image route at pixel distance s
  Course.prototype.pxAt = function (s) {
    const P = this.px, C = this.pcum; s = Math.max(0, Math.min(this.plen, s));
    let i = 1; while (i < C.length - 1 && C[i] < s) i++;
    const t = (s - C[i - 1]) / ((C[i] - C[i - 1]) || 1);
    return { x: P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, y: P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t, i };
  };

  // opts: { act: 'walk'|'run', live: bool, bib: string }. Live view pans vertically to follow the avatar; big view shows the whole map.
  const BIB_OK = /^[0-9A-Za-z-]{1,12}$/;
  // Avatar colour theme — switch here (one line). A = bright yellow #FFD60A, B = neon lime #B5F23D, C = coral #FF7A45; number/outline #00215D (style.css .avA/.avB/.avC)
  const AVATAR_THEME = "A";
  const TRAIL = { w: 7, outline: 4, dash: [14, 16] }; // dashed 'already travelled' overlay, image px at scale 1 (× opts.scale)
  const reduced = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };
  function CourseMap(el, course, opts) { this.el = el; this.course = course; this.opts = opts || {}; this.big = false; this.render(); }
  CourseMap.prototype.render = function () {
    const C = this.course, el = this.el, im = C.c.img; while (el.firstChild) el.removeChild(el.firstChild);
    this.W = im.w; this.H = im.h; this.shown = null; this.target = null; this.anim = 0;
    const ariaLbl = this.opts.ariaLabel || `${C.c.name} official course map`;
    const s = svg("svg", { viewBox: `0 0 ${im.w} ${im.h}`, preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": ariaLbl }, el);
    this.svg = s; s.classList.add("av" + (["A", "B", "C"].includes(this.opts.theme) ? this.opts.theme : AVATAR_THEME));
    svg("image", { href: im.src, x: 0, y: 0, width: im.w, height: im.h, class: "mImg" }, s);
    const pts = C.px.map((p) => p.join(",")).join(" ");
    this.route = svg("polyline", { points: pts, class: "mRoute" }, s); // invisible hit-line on the drawn route (kept for tests/QA)
    const k = this.opts.scale || 1, da = TRAIL.dash.map((v) => (v * k).toFixed(1)).join(" ");
    this.done = svg("polyline", { points: "", class: "mDone", "stroke-width": ((TRAIL.w + TRAIL.outline) * k).toFixed(1), "stroke-dasharray": da }, s); // dark outline of the dashes
    this.doneHi = svg("polyline", { points: "", class: "mDoneHi", "stroke-width": (TRAIL.w * k).toFixed(1), "stroke-dasharray": da }, s); // bright dashes on top of the route
    this.segments = svg("g", { class: "mSegments" }, s);
    if (im.turnPx) svg("circle", { cx: im.turnPx[0], cy: im.turnPx[1], r: 26, class: "mTurn" }, s); // 반환점 (drawn on the image; ring = focus for tests/QA)
    this.avatar = svg("g", { class: "mAvatar", visibility: "hidden" }, s);
    this.ring = svg("circle", { r: 30, class: "mRing", "stroke-width": 8 }, this.avatar);
    svg("circle", { r: 25, class: "mDisc" }, this.avatar);
    this.icon = svg("image", { href: this.opts.act === "run" ? "icons/avatar-run.svg" : "icons/avatar-walk.svg", x: -22, y: -22, width: 44, height: 44 }, this.avatar);
    this.kmG = svg("g", { class: "mKm", "aria-hidden": "true", visibility: "hidden" }, this.avatar);
    this.kmR = svg("rect", { x: -40, y: 0, width: 80, height: 40, rx: 20, class: "mKmPill" }, this.kmG);
    this.kmT = svg("text", { x: 0, y: 21, "font-size": "28", class: "mKmTxt", "text-anchor": "middle", "dominant-baseline": "central" }, this.kmG);
    this.timeT = svg("text", { x: 0, y: 55, "font-size": "26", class: "mKmTxt", "text-anchor": "middle", "dominant-baseline": "central", visibility: "hidden" }, this.kmG);
    this.kmHeight = 40;
    this.kmTxt = ""; this.kmW = 80;
    this.bibG = null; this.setBib(this.opts.bib);
    this.view();
  };
  // Race bib pinned under the avatar (white tag, dark bold number, 4 safety pins). Text via textContent only.
  CourseMap.prototype.setBib = function (bib) {
    const b = String(bib == null ? "" : bib); this.bib = BIB_OK.test(b) ? b : "";
    if (this.bibG) { this.bibG.remove(); this.bibG = null; }
    this.avatar.classList.toggle("hasBib", !!this.bib);
    const txt = this.bib || String(this.opts.ph || ""); // opts.ph: placeholder label (e.g. '배번') when no bib is entered — home preview only
    if (!txt) return;
    const n = [...txt].reduce((a, ch) => a + (ch.charCodeAt(0) > 0x2e80 ? 1.55 : 1), 0), F0 = 46, CW = 0.62, MAXT = 230; // image px (900 px wide map ≈ phone width); CJK glyphs ≈ 1.55× wider
    const F = n * CW * F0 > MAXT ? MAXT / (n * CW) : F0, tw = n * CW * F;
    const w = Math.max(104, tw + 30), h = Math.max(58, F + 24);
    this.bibW = w;
    const g = svg("g", { class: this.bib ? "mBib" : "mBib ph", "aria-hidden": "true" }); this.avatar.insertBefore(g, this.avatar.firstChild); // behind the avatar disc
    svg("line", { x1: 0, y1: 20, x2: 0, y2: 38, class: "mBibStrap" }, g);
    svg("rect", { x: -w / 2, y: 34, width: w, height: h, rx: 9, class: "mBibCard" }, g);
    svg("rect", { x: -w / 2 + 5, y: 39, width: w - 10, height: 7, rx: 3, class: "mBibBand" }, g);
    for (const [px, py] of [[-w / 2 + 10, 41], [w / 2 - 10, 41], [-w / 2 + 10, 34 + h - 8], [w / 2 - 10, 34 + h - 8]]) svg("circle", { cx: px, cy: py, r: 3.2, class: "mBibPin" }, g);
    const t = svg("text", { x: 0, y: 34 + 12 + (h - 12) / 2, "font-size": F.toFixed(1), class: "mBibNum", "text-anchor": "middle", "dominant-baseline": "central" }, g);
    if (n * CW * F0 > MAXT) { t.setAttribute("textLength", tw.toFixed(1)); t.setAttribute("lengthAdjust", "spacingAndGlyphs"); }
    t.textContent = txt; // never innerHTML
    this.bibG = g; this.bibH = 34 + h;
    if (this.shown != null) this.draw(this.shown);
  };
  // distance pill under the bib: metres (null = hide); faint = estimated ('~1.2km' / '약 1.2km')
  CourseMap.prototype.setKm = function (m, faint, timeText = "") {
    if (m == null || !isFinite(m)) { this.kmG.setAttribute("visibility", "hidden"); this.kmTxt = ""; return; }
    const estPre = (typeof window !== "undefined" && window.OncoI18n) ? window.OncoI18n.t("estPrefix") : "~";
    const t = `${faint ? estPre : ""}${(Math.max(0, m) / 1000).toFixed(1)}km`;
    this.kmG.setAttribute("visibility", "visible"); this.kmG.classList.toggle("est", !!faint);
    if (t === this.kmTxt && timeText === this.timeT.textContent) return; this.kmTxt = t; this.kmT.textContent = t;
    this.timeT.textContent = timeText; this.timeT.setAttribute("visibility", timeText ? "visible" : "hidden");
    this.kmHeight = timeText ? 76 : 40; this.kmR.setAttribute("height", this.kmHeight);
    const widthOf = (text) => [...text].reduce((a, ch) => a + (ch.charCodeAt(0) > 0x2e80 ? 1.6 : ch === "." ? 0.35 : 0.62), 0);
    const w = Math.round(Math.max(widthOf(t) * 28, widthOf(timeText) * 26) + 22);
    if (w !== this.kmW) { this.kmW = w; this.kmR.setAttribute("x", -w / 2); this.kmR.setAttribute("width", w); }
    if (this.shown != null) this.draw(this.shown);
  };
  // avatar colour theme (participant's choice): 'A' | 'B' | 'C' — swaps the svg class; bib, disc, km pill and dashed trail follow via CSS vars
  CourseMap.prototype.setTheme = function (t) {
    const th = ["A", "B", "C"].includes(t) ? t : AVATAR_THEME; this.opts.theme = th;
    for (const x of ["A", "B", "C"]) this.svg.classList.toggle("av" + x, x === th);
  };
  CourseMap.prototype.setBig = function (on) { this.big = !!on; this.view(); };
  // Completed post intervals have independent colors, unaffected by the avatar theme.
  CourseMap.prototype.setSegments = function (records, progressive = false) {
    const signature = JSON.stringify([records, progressive]);
    if (signature === this.segmentSignature) return;
    this.segmentSignature = signature;
    this.svg.classList.toggle("hasSegments", records != null);
    this.segments.replaceChildren();
    this.progressiveSegments = [];
    for (const r of records || []) {
      if (!(Number.isFinite(r.from) && Number.isFinite(r.to) && r.to > r.from)) continue;
      const C = this.course, a = C.toPx(r.from), b = C.toPx(r.to), pa = C.pxAt(a), pb = C.pxAt(b);
      const points = [[pa.x, pa.y], ...C.px.filter((_, i) => C.pcum[i] > a && C.pcum[i] < b), [pb.x, pb.y]].map(p => p.join(",")).join(" ");
      const zone = window.Intensity.ZONES[r.zone], color = zone ? zone.color : "#94a3b8", k = this.opts.scale || 1;
      const outline = svg("polyline", { points, class: "mSegment", stroke: "#fff", "stroke-width": 12 * k }, this.segments);
      const line = svg("polyline", { points, class: "mSegment", stroke: color, "stroke-width": 7 * k, "data-zone": r.zone || "unknown" }, this.segments);
      const unk = (typeof window !== "undefined" && window.OncoI18n) ? window.OncoI18n.t("zoneUnknown") : "Undetermined";
      const sName = (typeof window !== "undefined" && window.OncoI18n) ? window.OncoI18n.stepName(r.name) : r.name;
      svg("title", {}, line).textContent = `${sName}: ${zone ? zone.label : unk}`;
      if (progressive) {
        for (const node of [outline, line]) { node.setAttribute("pathLength", "1"); node.setAttribute("stroke-dasharray", "1 1"); }
        this.progressiveSegments.push({ from: a, to: b, nodes: [outline, line] });
      }
    }
    this.revealSegments(this.shown || 0);
  };
  CourseMap.prototype.revealSegments = function (s) {
    for (const segment of this.progressiveSegments || []) {
      const fraction = Math.max(0, Math.min(1, (s - segment.from) / (segment.to - segment.from)));
      for (const node of segment.nodes) {
        node.setAttribute("visibility", fraction > 0 ? "visible" : "hidden");
        node.setAttribute("stroke-dashoffset", String(1 - fraction));
      }
    }
  };
  // live (small) view: full width of the map, a window that follows the avatar (and its bib)
  CourseMap.prototype.view = function () {
    if (!this.opts.live || this.big || this.opts.fullCourse) {
      // Leave room above the route's highest point so a label never flips below or gets clipped.
      const pad = this.opts.labelAbove ? Math.max(0, (36 + 76) * (this.opts.scale || 1) + 4 - Math.min(...this.course.px.map((p) => p[1]))) : 0;
      const edge = this.opts.padAvatar ? 38 * (this.opts.scale || 1) : 0;
      if (this.opts.fullCourse) this.el.style.aspectRatio = `${this.W + edge * 2} / ${this.H + pad + edge * 2}`;
      this.svg.setAttribute("viewBox", `${-edge} ${-pad - edge} ${this.W + edge * 2} ${this.H + pad + edge * 2}`); this.svg.setAttribute("preserveAspectRatio", "xMidYMid meet"); return;
    }
    const r = this.el.getBoundingClientRect(), asp = r.width > 0 && r.height > 0 ? r.height / r.width : 0.58;
    const w = this.W, h = Math.min(this.H, w * asp), cy = (this.avatarXY ? this.avatarXY[1] : this.course.px[0][1]) + (this.bibG ? 30 : 0);
    const y = Math.max(0, Math.min(this.H - h, cy - h / 2));
    this.svg.setAttribute("viewBox", `0 ${y.toFixed(0)} ${w} ${h.toFixed(0)}`); this.svg.setAttribute("preserveAspectRatio", "xMidYMid slice");
  };
  // draw the avatar at pixel distance s along the drawn route (the trail follows the same line, so out-and-back is exact)
  CourseMap.prototype.draw = function (s) {
    const C = this.course, p = C.pxAt(s);
    this.revealSegments(s);
    const pts = C.px.slice(0, p.i).concat([[p.x, p.y]]).map((q) => `${(+q[0]).toFixed(1)},${(+q[1]).toFixed(1)}`).join(" ");
    this.done.setAttribute("points", pts); this.doneHi.setAttribute("points", pts);
    const k = this.opts.scale || 1; // opts.scale: bigger avatar on the small whole-course preview
    this.avatar.setAttribute("transform", `translate(${p.x.toFixed(1)},${p.y.toFixed(1)})${k !== 1 ? ` scale(${k})` : ""}`);
    const kmOn = this.kmTxt !== "", KH = this.kmHeight, base = this.bibG ? this.bibH + 6 : 36;
    { // keep the whole bib + km pill inside the map near the edges
      const half = (Math.max(this.bibG ? this.bibW : 0, kmOn ? this.kmW : 0) / 2 + 4) * k, dx = Math.max(half - p.x, Math.min(this.W - half - p.x, 0)) / k;
      const up = p.y + (base + (kmOn ? KH + 6 : 0)) * k > this.H; // bottom edge: hang bib + pill above instead
      const dy = up && this.bibG ? -(this.bibH + 40) : 0;
      if (this.bibG) this.bibG.setAttribute("transform", `translate(${dx.toFixed(1)},${dy})`);
      const ky = this.opts.labelAbove ? -36 - KH : up ? (this.bibG ? -this.bibH - 46 - KH : -36 - KH) : base;
      this.kmG.setAttribute("transform", `translate(${dx.toFixed(1)},${ky})`);
    }
    this.shown = s; this.avatarXY = [p.x, p.y]; this.pxAlong = s; this.view();
  };
  // along: metres along the GPS route (null = no position yet). opts.estimate = position estimated (e.g. after the screen was locked)
  CourseMap.prototype.setProgress = function (along, color, opts) {
    const C = this.course;
    if (along == null) { cancelAnimationFrame(this.anim); this.anim = 0; this.shown = this.target = null; this.avatar.setAttribute("visibility", "hidden"); this.done.setAttribute("points", ""); this.doneHi.setAttribute("points", ""); this.setKm(null); this.avatarXY = null; this.view(); return; }
    this.ring.setAttribute("stroke", color || "#475569"); this.avatar.setAttribute("visibility", "visible");
    this.avatar.classList.toggle("est", !!(opts && opts.estimate)); this.svg.classList.toggle("isEst", !!(opts && opts.estimate)); // faint dashes + dashed ring
    const s = C.toPx(along); this.targetPx = s;
    if (this.target != null && Math.abs(s - this.target) < 0.5) return; // same target: keep animating / stay
    this.target = s;
    if (this.shown == null || reduced() || document.visibilityState === "hidden" || Math.abs(s - this.shown) > C.plen * 0.5) { cancelAnimationFrame(this.anim); this.anim = 0; this.draw(s); return; }
    const from = this.shown, d = s - from, dur = Math.max(400, Math.min(1500, Math.abs(d) * 6)), t0 = performance.now();
    cancelAnimationFrame(this.anim);
    const step = (now) => { const k = Math.min(1, (now - t0) / dur), e = 1 - (1 - k) * (1 - k); this.draw(from + d * e); this.anim = k < 1 ? requestAnimationFrame(step) : 0; };
    this.anim = requestAnimationFrame(step);
  };
  g.OncoMap = { Course, CourseMap, hav, AVATAR_THEME };
})(window);

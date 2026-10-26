// Speed → MET (Compendium of Physical Activities, Ainsworth et al. 2011), zones, WHO-2020 moderate-equivalent minutes.
(function (g) {
  // [km/h, MET]. Walking: 17150-17231 (level, firm surface). Running: 12020-12100.
  const WALK = [[2.0, 2.0], [3.2, 2.8], [4.0, 3.0], [4.5, 3.5], [5.1, 3.5], [5.6, 4.3], [6.4, 5.0], [7.2, 7.0]];
  const RUN = [[6.4, 6.0], [8.0, 8.3], [9.7, 9.8], [10.8, 10.5], [11.3, 11.0], [12.1, 11.5], [12.9, 11.8], [13.8, 12.3], [14.5, 12.8], [16.1, 14.5]];
  function interp(t, v) {
    if (v <= t[0][0]) return t[0][1];
    for (let i = 1; i < t.length; i++) {
      const [x1, y1] = t[i - 1], [x2, y2] = t[i];
      if (v <= x2) return y1 + ((v - x1) / (x2 - x1)) * (y2 - y1);
    }
    return t[t.length - 1][1];
  }
  // Running below 6.4 km/h is effectively walking pace → use the walking table there.
  function metFor(activity, kmh) {
    if (!(kmh > 0)) return 0;
    if (activity === "run") return kmh < 6.4 ? interp(WALK, kmh) : interp(RUN, kmh);
    return interp(WALK, kmh);
  }
  const ZONES = {
    light: { key: "light", label: "가벼운", short: "가벼운 강도", color: "#1d4ed8", factor: 0, talk: "편하게 대화할 수 있어요" },
    moderate: { key: "moderate", label: "중강도", short: "중강도", color: "#15803d", factor: 1, talk: "말은 되지만 노래는 어려워요" },
    vigorous: { key: "vigorous", label: "고강도", short: "고강도", color: "#c2410c", factor: 2, talk: "몇 마디마다 숨을 골라야 해요" },
  };
  function zoneFor(met) { return met >= 6 ? ZONES.vigorous : met >= 3 ? ZONES.moderate : ZONES.light; }
  // Recommended moderate speed band (km/h) — brisk walking per Compendium (3.5–5.0 MET entries).
  const MOD_BAND = { lo: 4.5, hi: 6.4 };
  const VIG_RUN_FROM = 6.4; // slow jog ≈ 6.0 MET
  function paceStr(kmh) { // min/km
    if (!(kmh > 0.5)) return "–";
    const s = Math.round(3600 / kmh); return `${Math.floor(s / 60)}'${String(s % 60).padStart(2, "0")}"`;
  }
  function minutesFor(km, kmh) { return (km / kmh) * 60; }
  function summarize({ activity, km, seconds, weightKg, zoneSeconds = {} }) {
    seconds = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
    zoneSeconds = zoneSeconds || {};
    const hours = seconds / 3600, min = seconds / 60;
    const kmh = hours > 0 && Number.isFinite(km) ? Math.max(0, km) / hours : 0, met = metFor(activity, kmh), zone = zoneFor(met);
    // Only measured intervals count toward the weekly total. Never extrapolate
    // a finish-time average over unobserved (e.g. screen-locked) intervals.
    const measured = {};
    let remaining = Math.max(0, seconds);
    for (const key of ["light", "moderate", "vigorous"]) {
      const value = Number(zoneSeconds[key]);
      measured[key] = Math.min(remaining, Number.isFinite(value) ? Math.max(0, value) : 0);
      remaining -= measured[key];
    }
    const observedSeconds = seconds - remaining, source = observedSeconds > 0 ? "gps" : "course-estimate";
    const modEq = Math.round((measured.moderate + measured.vigorous * 2) / 60);
    const estimatedModEq = Math.round(min * zone.factor);
    const kcal = weightKg > 0 ? met * weightKg * hours : null;
    return { activity, km, seconds, kmh, pace: paceStr(kmh), met, zone: zone.key, modEq, pct: (modEq / 150) * 100, kcal,
      source, zoneSeconds: measured, observedSeconds, unknownSeconds: remaining, estimatedModEq };
  }
  g.Intensity = { WALK, RUN, metFor, zoneFor, ZONES, MOD_BAND, VIG_RUN_FROM, paceStr, minutesFor, summarize };
})(typeof window !== "undefined" ? window : globalThis);

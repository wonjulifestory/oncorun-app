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
    if (activity === "run") return kmh < RUN[0][0] ? interp(WALK, kmh) : interp(RUN, kmh);
    return interp(WALK, kmh);
  }
  const ZONES = {
    light: { key: "light", label: "Light", short: "Light", color: "#eab308", textColor: "#856000", factor: 0 },
    moderate: { key: "moderate", label: "Moderate", short: "Moderate", color: "#15803d", factor: 1 },
    vigorous: { key: "vigorous", label: "Vigorous", short: "Vigorous", color: "#c2410c", factor: 2 },
  };
  // Small tolerance avoids a boundary such as 6.8 km/h becoming 5.999999999999998 MET.
  function zoneFor(met) { return met + 1e-9 >= 6 ? ZONES.vigorous : met + 1e-9 >= 3 ? ZONES.moderate : ZONES.light; }
  function speedAtMet(table, met) {
    if (met <= table[0][1]) return table[0][0];
    for (let i = 1; i < table.length; i++) {
      const [x1, y1] = table[i - 1], [x2, y2] = table[i];
      if (met <= y2) return Number((x1 + (met - y1) * (x2 - x1) / (y2 - y1)).toFixed(10));
    }
    return table[table.length - 1][0];
  }
  // UI thresholds come from the same MET tables used for live and completed sessions.
  const SPEED_ZONES = {
    walk: { moderateFrom: speedAtMet(WALK, 3), vigorousFrom: speedAtMet(WALK, 6) },
    run: { moderateFrom: speedAtMet(WALK, 3), vigorousFrom: speedAtMet(RUN, 6) },
  };
  const zoneSpeeds = (activity) => SPEED_ZONES[activity] || SPEED_ZONES.walk;
  function targetTime(activity, km, zone) {
    const { moderateFrom, vigorousFrom } = zoneSpeeds(activity);
    const slow = km / moderateFrom * 3600, fast = km / vigorousFrom * 3600;
    if (zone === "light") return { min: slow, max: null, minInclusive: false };
    if (zone === "vigorous") return { min: 0, max: fast, minInclusive: false };
    return { min: fast, max: slow, minInclusive: false };
  }
  // Recommended moderate speed band (km/h) — brisk walking per Compendium (3.5–5.0 MET entries).
  const MOD_BAND = { lo: 4.5, hi: 6.4 };
  const VIG_RUN_FROM = SPEED_ZONES.run.vigorousFrom;
  function paceStr(kmh) { // min/km
    if (!(kmh > 0.5)) return "–";
    const s = Math.round(3600 / kmh); return `${Math.floor(s / 60)}'${String(s % 60).padStart(2, "0")}"`;
  }
  function minutesFor(km, kmh) { return (km / kmh) * 60; }
  function summarize({ activity, km, seconds, weightKg }) {
    const hours = seconds / 3600, min = seconds / 60;
    const kmh = km / hours, met = metFor(activity, kmh), zone = zoneFor(met);
    const modEq = Math.round(min * zone.factor);
    const kcal = weightKg > 0 ? met * weightKg * hours : null;
    return { activity, km, seconds, kmh, pace: paceStr(kmh), met, zone: zone.key, modEq, pct: (modEq / 150) * 100, kcal };
  }
  g.Intensity = { WALK, RUN, metFor, zoneFor, zoneSpeeds, targetTime, ZONES, MOD_BAND, VIG_RUN_FROM, paceStr, minutesFor, summarize };
})(typeof window !== "undefined" ? window : globalThis);

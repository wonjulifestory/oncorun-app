// Run with NODE_PATH pointing to a Playwright installation.
// CHROME_PATH is optional; uses installed Chrome on Windows.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const BASE = process.argv[2] || "http://127.0.0.1:8473/";
const checks = [];
async function check(name, fn) { await fn(); checks.push(name); console.log("PASS " + name); }
async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "ko-KR" });
    await ctx.addInitScript(() => {
      let callback, failure;
      Object.defineProperty(navigator, "geolocation", { configurable: true, value: {
        watchPosition(ok, fail) { callback = ok; failure = fail; return 1; },
        clearWatch() { callback = null; }
      } });
      window.emitFix = (options = {}) => callback && callback({
        timestamp: options.timestamp ?? Date.now(),
        coords: { latitude: 37.56, longitude: 126.93, accuracy: 5, speed: 1.4, ...options.coords }
      });
      window.failFix = (code) => failure && failure({ code });
    });
    const page = await ctx.newPage(), errors = [], external = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("request", req => { if (!req.url().startsWith(BASE)) external.push(req.url()); });
    await page.clock.install({ time: new Date("2026-11-07T09:00:00+09:00") });
    await page.clock.pauseAt(new Date("2026-11-07T09:00:01+09:00"));
    await page.goto(BASE);
    await check("event goal, mobile layout and two activities", async () => {
      assert.match(await page.locator("#experienceTitle").innerText(), /암 예방/);
      assert.equal(await page.locator("[data-course]").count(), 2);
      assert.equal(await page.locator("#weekMin").count(), 0);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    });
    await check("practice can end without pretending to complete the event route", async () => {
      await page.click('[data-session="practice"]');
      assert.equal(await page.locator("#mapCard").isVisible(), false);
      await page.uncheck("#useGps");
      await page.click("#startBtn");
      assert.equal(await page.locator("#mapWrap").isVisible(), false);
      assert.equal(await page.locator("#historyCard").isVisible(), false);
      await page.clock.runFor(90000);
      await page.click("#pauseBtn");
      await page.clock.runFor(60000);
      assert.equal(await page.locator("#timer").innerText(), "01:30");
      await page.click("#pauseBtn");
      await page.clock.runFor(30000);
      await page.click("#finishBtn");
      assert(await page.locator("#reflectionCard").isVisible());
      const rec = await page.evaluate(() => JSON.parse(localStorage.getItem("oncorun.history.v1"))[0]);
      assert.equal(rec.seconds, 120);
      assert.equal(rec.session, "practice");
      assert.equal(rec.source, "course-estimate");
      assert.equal(rec.zoneSeconds.moderate, 0);
      assert.equal(rec.unknownSeconds, 120);
      assert.equal(rec.gpsKm, null);
      assert.equal((await page.locator("#stats").innerText()).includes("평균 속도"), false);
    });
    await check("reflection validation, persistence and reopening", async () => {
      await page.click("#saveReflection");
      assert.match(await page.locator("#reflectionStatus").innerText(), /두 질문/);
      await page.check('input[name="effort"][value="moderate"]');
      await page.check('input[name="learned"][value="yes"]');
      await page.click("#saveReflection");
      assert.match(await page.locator("#reflectionStatus").innerText(), /저장했어요/);
      await page.reload();
      await page.locator("#histList button").first().click();
      assert(await page.locator('input[name="effort"][value="moderate"]').isChecked());
      assert(await page.locator('input[name="learned"][value="yes"]').isChecked());
      await page.check('input[name="learned"][value="unsure"]');
      await page.click("#saveReflection");
      await page.click("#againBtn");
      assert.match(await page.locator("#histList").innerText(), /조금 더 연습/);
    });
    await check("GPS intervals count once; inaccurate, stale and missing fixes do not fill gaps", async () => {
      await page.click('[data-session="event"]');
      await page.check("#useGps");
      await page.click("#startBtn");
      const fix = async options => page.evaluate(o => window.emitFix(o), options || {});
      await fix();
      await page.clock.runFor(1000); await fix();
      assert.equal(await page.evaluate(() => window.__oncorun.S.zoneSeconds.moderate), 1);
      await fix(); // duplicate timestamp
      assert.equal(await page.evaluate(() => window.__oncorun.S.zoneSeconds.moderate), 1);
      await page.clock.runFor(1000); await fix({ coords: { accuracy: 100 } });
      await page.clock.runFor(1000); await fix();
      assert.equal(await page.evaluate(() => window.__oncorun.S.zoneSeconds.moderate), 1);
      await page.clock.runFor(1000); await fix();
      assert.equal(await page.evaluate(() => window.__oncorun.S.zoneSeconds.moderate), 2);
      await page.clock.runFor(30000); await fix();
      assert.equal(await page.evaluate(() => window.__oncorun.S.zoneSeconds.moderate), 2);
      await page.clock.runFor(1000); await fix();
      assert.equal(await page.evaluate(() => window.__oncorun.S.zoneSeconds.moderate), 3);
      await page.evaluate(() => window.emitFix({ timestamp: Date.now() - 50000 }));
      assert.equal(await page.evaluate(() => window.__oncorun.S.zoneSeconds.moderate), 3);
      await page.click("#pauseBtn");
      await page.clock.runFor(2000); await fix();
      assert.equal(await page.evaluate(() => window.__oncorun.S.zoneSeconds.moderate), 3);
      await page.click("#pauseBtn"); await fix();
      await page.clock.runFor(1000); await fix();
      assert.equal(await page.evaluate(() => window.__oncorun.S.zoneSeconds.moderate), 4);
      await page.clock.runFor(5000); // persist before reload
      await page.reload();
      assert(await page.locator("#live").isVisible());
      assert.equal(await page.evaluate(() => window.__oncorun.S.zoneSeconds.moderate), 4);
      await fix(); await page.clock.runFor(1000); await fix();
      assert.equal(await page.evaluate(() => window.__oncorun.S.zoneSeconds.moderate), 5);
      await page.click("#finishBtn");
      const rec = await page.evaluate(() => JSON.parse(localStorage.getItem("oncorun.history.v1"))[0]);
      assert.equal(rec.zoneSeconds.moderate, 5);
      assert(rec.unknownSeconds >= 30);
      assert.equal(rec.reflection, null);
      assert(await page.locator("#sumLock").isVisible());
    });
    await check("permission denial still permits a timed experience", async () => {
      await page.click("#againBtn"); await page.click("#startBtn");
      await page.evaluate(() => window.failFix(1));
      await page.clock.runFor(10000);
      assert.match(await page.locator("#gpsStatus").innerText(), /권한/);
      await page.click("#finishBtn");
      assert.match(await page.locator("#sumZone").innerText(), /강도 측정 없음/);
    });
    await check("old records preserved and no horizontal overflow at 320px", async () => {
      await page.evaluate(() => {
        const records = JSON.parse(localStorage.getItem("oncorun.history.v1"));
        records.push({ id: 1, date: "2026-10-01", label: "이전 걷기", seconds: 1200, modEq: 20 });
        localStorage.setItem("oncorun.history.v1", JSON.stringify(records));
      });
      await page.reload();
      assert.match(await page.locator("#histList").innerText(), /이전 버전 기록/);
      await page.setViewportSize({ width: 320, height: 740 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.locator("#histList button").first().click();
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    });
    await check("offline app launch and no remote requests", async () => {
      await page.evaluate(async () => { await navigator.serviceWorker.ready; });
      await ctx.setOffline(true); await page.reload();
      assert(await page.locator("#startBtn").isVisible());
      await ctx.setOffline(false);
      assert.deepEqual(external, []);
      assert.deepEqual(errors, []);
    });
    await check("deleting records and settings clears reflection data", async () => {
      page.on("dialog", d => d.accept());
      await page.click("#clearHist");
      await page.waitForLoadState();
      assert.equal(await page.evaluate(() => localStorage.getItem("oncorun.history.v1")), null);
    });
    await check("canceling a pending native flush cannot finish the next session", async () => {
      await page.uncheck("#useGps");
      await page.click("#startBtn");
      await page.evaluate(() => { window.OncorunNative = { flushPositions: () => new Promise(r => { window.finishFlush = r; }) }; });
      await page.click("#finishBtn");
      await page.click("#cancelBtn");
      await page.click("#startBtn");
      await page.evaluate(() => window.finishFlush());
      assert(await page.locator("#live").isVisible());
      assert.equal(await page.evaluate(() => window.__oncorun.S.running), true);
      assert.equal(await page.evaluate(() => localStorage.getItem("oncorun.history.v1")), null);
      await page.evaluate(() => { window.OncorunNative = { flushPositions: () => new Promise(() => {}) }; });
      await page.click("#finishBtn");
      await page.clock.runFor(3100);
      assert(await page.locator("#summary").isVisible());
    });
    await check("storage failure is reported instead of claiming a successful save", async () => {
      await page.click("#againBtn");
      await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error("quota"); }; window.OncorunNative = null; });
      await page.click("#startBtn");
      await page.clock.runFor(1000);
      await page.click("#finishBtn");
      assert.match(await page.locator("#reflectionStatus").innerText(), /저장하지 못/);
    });
    console.log("Verified " + checks.length + " event flows.");
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });

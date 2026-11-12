// NODE_PATH must point to an installed Playwright package. No dependency download.
// Optional: CHROME_PATH, TEST_BASE (deployed app), QA_DIR (screenshots).
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const ROOT = path.resolve(__dirname, '..');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const file = path.resolve(ROOT, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (error, data) => {
    res.writeHead(error ? 404 : 200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(error ? 'Not found' : data);
  });
});
const checks = [];
function nearTime(text, expected) {
  const match = text.match(/(\d+):(\d+)/); assert(match);
  assert(Math.abs(Number(match[1]) * 60 + Number(match[2]) - expected) < 5, text);
}
async function main() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = process.env.TEST_BASE || `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const errors = [];
  async function session(width = 390, height = 844) {
    const ctx = await browser.newContext({ viewport: { width, height }, locale: 'ko-KR' });
    await ctx.addInitScript(() => {
      let fix, fail;
      Object.defineProperty(navigator, 'geolocation', { value: {
        watchPosition(ok, bad) { fix = ok; fail = bad; return 1; },
        clearWatch() { fix = null; }
      } });
      window.emitFix = (coords = {}) => fix?.({ timestamp: Date.now(), coords: { latitude: 37.56, longitude: 126.93, accuracy: 5, speed: 1.5, ...coords } });
      window.failFix = () => fail?.({ code: 3 });
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(15000);
    p.on('pageerror', e => errors.push(e.message));
    p.on('dialog', d => d.accept());
    await p.clock.install({ time: new Date('2026-11-07T09:00:00+09:00') });
    await p.clock.pauseAt(new Date('2026-11-07T09:00:01+09:00'));
    await p.goto(base);
    return { ctx, p };
  }
  async function check(name, fn) { if (process.env.TEST_MATCH && !new RegExp(process.env.TEST_MATCH).test(name)) return; await fn(); checks.push(name); console.log('PASS ' + name); }
  async function zoomFits(p, id, map) {
    return p.evaluate(({ id, map }) => {
      const b = document.getElementById(id).getBoundingClientRect();
      const svg = document.querySelector(`#${map} svg`), image = svg.querySelector('image.mImg');
      const m = image.getScreenCTM(), box = image.getBBox();
      const top = new DOMPoint(box.x, box.y).matrixTransform(m);
      const bottom = new DOMPoint(box.x + box.width, box.y + box.height).matrixTransform(m);
      const r = document.getElementById(map).getBoundingClientRect();
      return b.bottom <= innerHeight + 1 && b.top >= 0 && top.y >= r.top - 1 && bottom.y <= r.bottom + 1 && bottom.x <= innerWidth + 1;
    }, { id, map });
  }
  try {
    for (const [width, height] of [[390, 844], [320, 568], [844, 390]]) {
      const { ctx, p } = await session(width, height);
      await check(`home and complete enlarged map fit ${width}x${height}`, async () => {
        await p.evaluate(() => localStorage.setItem('oncorun.prefs.v1', JSON.stringify({ bib: '1234', course: 'walk', gps: true })));
        await p.reload();
        await p.clock.runFor(6500);
        assert.equal(await p.locator('#mapPreview .mBib').count(), 0);
        assert(await p.evaluate(() => parseFloat(previewDistance.textContent) > 0 && parseFloat(previewDistance.textContent) < 3.2));
        assert.notEqual(await p.textContent('#previewTime'), '00:00');
        assert(await p.evaluate(() => {
          const a = mapPreview.getBoundingClientRect(), b = document.querySelector('.courseDescription').getBoundingClientRect();
          return b.left >= a.right && document.documentElement.scrollWidth <= innerWidth;
        }));
        if (process.env.QA_DIR && width === 390) await p.screenshot({ path: path.join(process.env.QA_DIR, 'home.png'), fullPage: true });
        await p.click('#previewExpand');
        assert(await zoomFits(p, 'previewClose', 'mapPreview'));
        if (process.env.QA_DIR && width === 390) await p.screenshot({ path: path.join(process.env.QA_DIR, 'expanded.png') });
        await p.click('#previewClose');
        await p.click('[data-course="run"]');
        await p.locator('#mapPreview').scrollIntoViewIfNeeded();
        await p.clock.runFor(6500);
        assert(await p.evaluate(() => parseFloat(previewDistance.textContent) > 0 && parseFloat(previewDistance.textContent) < 5));
        assert.notEqual(await p.textContent('#previewTime'), '00:00');
        await p.click('#startBtn');
        assert(await p.isVisible('#pauseBtn')); assert(await p.isVisible('#cancelBtn')); assert(await p.isVisible('#finishBtn'));
        await p.click('#mapLive');
        assert(await zoomFits(p, 'mapClose', 'mapLive'));
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session();
      await check('stale GPS and timeout clear speed; fresh GPS recovers; pause excludes time', async () => {
        await p.click('#startBtn'); await p.evaluate(() => emitFix());
        assert.equal(await p.textContent('#speedNum'), '5.4');
        await p.clock.runFor(21000);
        assert.equal(await p.textContent('#speedNum'), '–');
        await p.evaluate(() => emitFix()); assert.equal(await p.textContent('#speedNum'), '5.4');
        await p.evaluate(() => failFix()); assert.equal(await p.textContent('#speedNum'), '–');
        await p.click('#pauseBtn'); const e = await p.evaluate(() => __oncorun.elapsed());
        await p.clock.fastForward(60000); assert.equal(await p.evaluate(() => __oncorun.elapsed()), e);
        await p.click('#pauseBtn'); assert.equal(await p.textContent('#speedNum'), '–');
      });
      await check('GPS gap survives reload and is retained in stopped record', async () => {
        await p.evaluate(() => emitFix()); await p.clock.fastForward(30000); await p.evaluate(() => emitFix());
        await p.clock.runFor(5000);
        const gaps = await p.evaluate(() => __oncorun.G.gaps); assert(gaps > 0);
        await p.reload(); assert(await p.evaluate(gaps => __oncorun.G.gaps >= gaps, gaps));
        await p.click('#cancelBtn'); await p.click('#backSave');
        const rec = await p.evaluate(() => JSON.parse(localStorage.getItem('oncorun.history.v1'))[0]);
        assert.equal(rec.gpsGaps, true); assert.equal(rec.completed, false); assert.equal(rec.km, null); assert.equal(rec.modEq, 0);
        assert.equal(await p.isVisible('#resultRing'), false);
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session();
      await check('20 minutes with no movement: stop does not invent completion or intensity', async () => {
        await p.click('#startBtn'); await p.clock.fastForward(1200000);
        await p.click('#cancelBtn'); const stoppedAt = await p.evaluate(() => __oncorun.elapsed());
        await p.clock.fastForward(30000); assert.equal(await p.evaluate(() => __oncorun.elapsed()), stoppedAt);
        await p.click('#backContinue'); assert.equal(await p.evaluate(() => __oncorun.S.paused), false);
        await p.click('#cancelBtn'); await p.click('#backSave');
        const rec = await p.evaluate(() => JSON.parse(localStorage.getItem('oncorun.history.v1'))[0]);
        assert.equal(rec.completed, false); assert.equal(rec.km, null); assert.equal(rec.zone, null); assert.equal(rec.modEq, 0);
        assert.match(await p.textContent('#sumZone'), /중도 종료/);
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session();
      await check('confirmed finish: storage failure preserves paused session; retry saves exactly once', async () => {
        await p.click('#startBtn'); await p.clock.fastForward(2400000);
        p.removeAllListeners('dialog'); p.once('dialog', d => d.dismiss());
        await p.click('#finishBtn');
        assert(await p.evaluate(() => __oncorun.S.running));
        assert.equal(await p.evaluate(() => localStorage.getItem('oncorun.history.v1')), null);
        p.on('dialog', d => d.accept());
        await p.evaluate(() => {
          window.originalSet = Storage.prototype.setItem;
          Storage.prototype.setItem = function(k, v) { if (k === 'oncorun.history.v1') throw new DOMException('full', 'QuotaExceededError'); return window.originalSet.call(this, k, v); };
        });
        await p.click('#finishBtn');
        assert(await p.isVisible('#saveError')); assert(await p.isVisible('#live'));
        assert(await p.evaluate(() => __oncorun.S.running && __oncorun.S.paused && JSON.parse(localStorage.getItem('oncorun.active.v1')).running));
        assert.equal(await p.evaluate(() => localStorage.getItem('oncorun.history.v1')), null);
        await p.evaluate(() => Storage.prototype.setItem = window.originalSet);
        await p.click('#retrySave');
        const records = await p.evaluate(() => JSON.parse(localStorage.getItem('oncorun.history.v1')));
        assert.equal(records.length, 1); assert.equal(records[0].completed, true); assert.equal(records[0].km, 3.2);
        assert(await p.isVisible('#summary')); assert.equal(await p.evaluate(() => __oncorun.S.running), false);
        assert.equal(await p.evaluate(() => localStorage.getItem('oncorun.active.v1')), null);
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session();
      await check('settings beside start; every new session starts at START; home preserves active session', async () => {
        assert(await p.evaluate(() => {
          const start = startBtn.getBoundingClientRect(), settings = exerciseBtn.getBoundingClientRect();
          return Math.abs(start.top - settings.top) < 1 && start.left >= settings.right;
        }));
        await p.click('#exerciseBtn'); assert(await p.isVisible('#exercise'));
        assert.equal(await p.evaluate(() => __oncorun.S.running), false);
        await p.click('#tabBar [data-tab="setup"]');
        for (const course of ['walk', 'run']) {
          await p.click(`[data-course="${course}"]`); await p.clock.runFor(6500);
          await p.click('#startBtn');
          assert.equal(await p.locator('#mapLive .mAvatar').getAttribute('visibility'), 'visible');
          assert(await p.evaluate(() => {
            const map = __oncorun.M.view;
            return map.avatarXY.every((v, i) => v === map.course.px[0][i]) && __oncorun.M.prev === 0;
          }));
          assert.equal(await p.textContent('#liveMapDistance'), '0.0km');
          assert.equal(await p.textContent('#liveMapTime'), '00:00');
          await p.clock.runFor(1000);
          await p.evaluate(() => {
            const c = __oncorun.M.view.course, i = c.cum.findIndex(n => n >= 120);
            emitFix({ latitude: c.c.path[i][0], longitude: c.c.path[i][1] });
          });
          const progress = await p.evaluate(() => __oncorun.M.prev); assert(progress > 0);
          await p.click('#backBtn'); assert(await p.isVisible('#setup'));
          const elapsed = await p.evaluate(() => __oncorun.elapsed()); await p.clock.runFor(3000);
          await p.click('#startBtn');
          assert(await p.isVisible('#live')); assert(await p.evaluate(e => __oncorun.elapsed() >= e + 3, elapsed));
          assert.equal(await p.evaluate(() => __oncorun.M.prev), progress);
          await p.click('#cancelBtn'); await p.click('#backDiscard');
        }
        await p.click('#tabBar [data-tab="settings"]'); await p.uncheck('#useGps');
        await p.click('#tabBar [data-tab="setup"]'); await p.click('#startBtn');
        assert.equal(await p.locator('#mapLive .mAvatar').getAttribute('visibility'), 'visible');
        assert.equal(await p.evaluate(() => __oncorun.M.view.shown), 0);
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session();
      await check('PWA new cache loads offline', async () => {
        await p.evaluate(async () => { await navigator.serviceWorker.ready; });
        await p.reload();
        assert(await p.evaluate(async () => (await caches.keys()).includes(`oncorun-pace-v${window.ONCORUN_CONFIG.version}`)));
        await ctx.setOffline(true); await p.reload();
        assert(await p.isVisible('#previewExpand'));
        await p.click('#startBtn'); assert(await p.isVisible('#cancelBtn'));
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session(320, 568);
      await check('single workout settings button; back/done returns home and preserves settings/session', async () => {
        await p.click('#exerciseBtn');
        await p.fill('#bib', '582');
        if (process.env.QA_DIR) await p.screenshot({ path: path.join(process.env.QA_DIR, 'exercise.png'), fullPage: true });
        await p.click('#exerciseBack'); assert(await p.isVisible('#setup'));
        assert.deepEqual(await p.locator('#tabBar .tab').allTextContents(), ['홈', '기록', '인증샷', '지난 대회', '앱 설정']);
        assert.equal(await p.getByRole('button', { name: '운동 설정', exact: true }).count(), 1);
        assert.equal(await p.getByRole('button', { name: '시작', exact: true }).count(), 1);
        for (const back of ['exerciseDone', 'exercisePrevious', null]) {
          await p.click('#exerciseBtn');
          if (back) await p.click(`#${back}`); else await p.evaluate(() => __oncorun.backAction());
          assert(await p.isVisible('#setup'));
        }
        assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('oncorun.prefs.v1')).bib), '582');
        await p.click('#tabBar [data-tab="setup"]'); await p.click('#startBtn');
        const start = await p.evaluate(() => __oncorun.S.startTs);
        await p.click('#backBtn'); await p.click('#exerciseBtn');
        await p.fill('#weight', '65'); await p.clock.runFor(3000);
        await p.click('#exerciseDone'); assert(await p.isVisible('#setup'));
        assert(await p.evaluate(start => __oncorun.S.running && __oncorun.S.startTs === start && __oncorun.elapsed() >= 3, start));
        assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('oncorun.prefs.v1')).weight), 65);
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session(320, 568);
      await p.addInitScript(() => {
        window.wakeRequests = 0; window.wakeReleases = 0; window.rejectWake = false; window.delayWake = false;
        Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
          window.wakeRequests++;
          if (window.rejectWake) throw new Error('Not allowed');
          const sentinel = { released: false, handler: null, addEventListener(n, cb) { this.handler = cb; }, async release() { if (!this.released) { this.released = true; window.wakeReleases++; this.handler?.(); } } };
          if (window.delayWake) await new Promise(resolve => window.resolveWake = resolve);
          return sentinel;
        } } });
      });
      await p.reload();
      await check('app settings are separate; screen wake preference persists and follows session lifecycle', async () => {
        assert.equal(await p.locator('#exercise #useGps, #exercise #keepScreenOn').count(), 0);
        assert.equal(await p.locator('#settings #useGps, #settings #keepScreenOn').count(), 2);
        await p.click('#tabBar [data-tab="settings"]');
        await p.check('#keepScreenOn');
        assert.equal(await p.evaluate(() => wakeRequests), 0);
        await p.reload(); await p.click('#tabBar [data-tab="settings"]');
        assert(await p.isChecked('#keepScreenOn'));
        if (process.env.QA_DIR) { await p.clock.runFor(300); await p.screenshot({ path: path.join(process.env.QA_DIR, 'app-settings.png'), fullPage: true }); }
        await p.click('#tabBar [data-tab="setup"]'); await p.click('#startBtn');
        await p.waitForFunction(() => wakeRequests === 1 && !wakeBadge.hidden);
        await p.click('#saverBtn'); await p.click('#saver');
        assert.equal(await p.evaluate(() => wakeReleases), 0);
        await p.click('#pauseBtn'); assert.equal(await p.evaluate(() => wakeReleases), 1);
        await p.click('#pauseBtn'); await p.waitForFunction(() => wakeRequests === 2 && !wakeBadge.hidden);
        await p.click('#backBtn'); await p.click('#tabBar [data-tab="settings"]');
        await p.uncheck('#keepScreenOn'); assert.equal(await p.evaluate(() => wakeReleases), 2);
        await p.evaluate(() => rejectWake = true); await p.check('#keepScreenOn');
        await p.waitForFunction(() => screenOnStatus.textContent.includes('사용할 수 없어요'));
        assert.equal(await p.isVisible('#wakeBadge'), false);
        await p.uncheck('#keepScreenOn'); await p.evaluate(() => { rejectWake = false; delayWake = true; });
        await p.check('#keepScreenOn'); await p.waitForFunction(() => !!window.resolveWake);
        await p.uncheck('#keepScreenOn'); await p.evaluate(() => resolveWake());
        await p.waitForFunction(() => wakeReleases === 3);
        assert.equal(await p.isVisible('#wakeBadge'), false);
        await p.evaluate(() => delayWake = false); await p.check('#keepScreenOn');
        await p.waitForFunction(() => !wakeBadge.hidden);
        await p.click('#runBanner'); await p.click('#cancelBtn'); await p.click('#backDiscard');
        assert.equal(await p.evaluate(() => wakeReleases), 4);
        assert.equal(await p.evaluate(() => __oncorun.S.running), false);
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session();
      await check('resume restores last confirmed route position; legacy sessions wait for GPS; new sessions start at START', async () => {
        await p.click('#startBtn');
        const c = await p.evaluate(() => ({ path: __oncorun.M.view.course.c.path, cum: __oncorun.M.view.course.cum }));
        await p.evaluate(q => emitFix({ latitude: q[0], longitude: q[1] }), c.path[0]);
        for (let d = 50; d <= 300; d += 50) {
          await p.clock.runFor(10000);
          await p.evaluate(q => emitFix({ latitude: q[0], longitude: q[1] }), c.path[c.cum.findIndex(x => x >= d)]);
        }
        await p.clock.runFor(5000);
        const before = await p.evaluate(() => ({ along: __oncorun.M.prev, distance: __oncorun.G.dist, elapsed: __oncorun.elapsed() }));
        assert(before.along > 100 && before.distance > 100);
        await p.reload();
        assert.equal(await p.evaluate(() => __oncorun.M.prev), before.along);
        assert.equal(await p.evaluate(() => __oncorun.G.dist), before.distance);
        assert(await p.evaluate(() => __oncorun.M.restored && __oncorun.M.view.shown > 0));
        assert.match(await p.textContent('#mapProg'), /마지막 확인 위치/);
        await p.clock.fastForward(60000);
        assert.equal(await p.evaluate(() => __oncorun.M.prev), before.along);
        await p.click('#backBtn'); await p.reload();
        assert(await p.isVisible('#setup')); assert.equal(await p.textContent('#mapChip'), '마지막 확인 위치');
        await p.click('#startBtn');
        await p.evaluate(q => emitFix({ latitude: q[0], longitude: q[1] }), c.path[c.cum.findIndex(x => x >= 350)]);
        assert.equal(await p.evaluate(() => __oncorun.M.restored), false);
        await p.click('#pauseBtn'); await p.reload();
        assert(await p.evaluate(() => __oncorun.S.paused && __oncorun.M.restored && __oncorun.M.prev > 0));
        await p.evaluate(() => {
          const a = JSON.parse(localStorage.getItem('oncorun.active.v1'));
          delete a.mapAlong; delete a.mapFixAt;
          localStorage.setItem('oncorun.active.v1', JSON.stringify(a));
        });
        await p.reload();
        assert.equal(await p.locator('#mapLive .mAvatar').getAttribute('visibility'), 'hidden');
        assert.match(await p.textContent('#mapProg'), /현재 위치 확인 필요/);
        await p.click('#cancelBtn'); await p.click('#backDiscard'); await p.click('#startBtn');
        assert.equal(await p.evaluate(() => __oncorun.M.view.shown), 0);
        assert.equal(await p.locator('#mapLive .mAvatar').getAttribute('visibility'), 'visible');
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session();
      await check('watch mode changes immediately during measurement and survives reload', async () => {
        await p.click('#startBtn'); await p.click('#backBtn'); await p.click('#exerciseBtn');
        await p.click('[data-mode="watch"]'); await p.fill('#age', '55');
        await p.click('#exerciseDone'); await p.click('#startBtn');
        assert(await p.isVisible('#hrCard')); assert.match(await p.textContent('#liveCourse'), /워치 있음/);
        await p.fill('#hrManual', '120'); await p.click('#hrSave');
        await p.clock.runFor(5000); await p.reload();
        assert(await p.isVisible('#hrCard'));
        assert(await p.evaluate(() => __oncorun.S.mode === 'watch' && __oncorun.hr.n === 1));
        await p.click('#backBtn'); await p.click('#exerciseBtn'); await p.click('[data-mode="nowatch"]');
        await p.click('#exercisePrevious'); await p.click('#startBtn');
        assert.equal(await p.isVisible('#hrCard'), false); assert.match(await p.textContent('#liveCourse'), /워치 없음/);
        await p.reload(); assert.equal(await p.isVisible('#hrCard'), false);
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session();
      await p.addInitScript(() => {
        window.rejectWake = false;
        Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
          if (window.rejectWake) throw new Error('Power saving');
          let handler;
          return window.lastWake = { released: false, addEventListener(n, f) { handler = f; }, async release() { this.released = true; handler?.(); } };
        } } });
      });
      await p.reload();
      await check('saver wake message follows system release, rejected reacquisition and recovery', async () => {
        await p.click('#startBtn'); await p.click('#saverBtn');
        assert.match(await p.textContent('#svWake'), /켜진 채/);
        await p.evaluate(() => lastWake.release());
        assert.match(await p.textContent('#svWake'), /해제/);
        assert.doesNotMatch(await p.textContent('#svWake'), /켜진 채/);
        await p.evaluate(() => { rejectWake = true; document.dispatchEvent(new Event('visibilitychange')); });
        await p.waitForFunction(() => svWake.textContent.includes('사용할 수 없어요'));
        await p.evaluate(() => { rejectWake = false; document.dispatchEvent(new Event('visibilitychange')); });
        await p.waitForFunction(() => svWake.textContent.includes('켜진 채'));
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session(320, 568);
      await check('guide, live MET thresholds, finish band and result agree at boundaries', async () => {
        for (const [act, vig] of [['walk', 6.8], ['run', 6.4]]) {
          await p.click(`[data-course="${act}"]`); await p.click('#exerciseBtn');
          const rows = await p.locator('#targetCard .row b').allTextContents();
          assert.deepEqual(rows, ['4km/h 미만', `4 이상~${vig} 미만 km/h`, `${vig}km/h 이상`]);
          assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          const results = await p.evaluate(({ act, vig }) => [3.999, 4, vig - 0.001, vig].map(kmh => ({
            live: Intensity.zoneFor(Intensity.metFor(act, kmh)).key,
            result: Intensity.summarize({ activity: act, km: 3.2, seconds: 3.2 / kmh * 3600 }).zone
          })), { act, vig });
          assert.deepEqual(results, ['light', 'moderate', 'moderate', 'vigorous'].map(zone => ({ live: zone, result: zone })));
          if (process.env.QA_DIR && act === 'walk') { await p.clock.runFor(300); await p.screenshot({ path: path.join(process.env.QA_DIR, 'intensity-guide.png'), fullPage: true }); }
          await p.click('#exerciseDone');
        }
        await p.click('[data-course="walk"]'); await p.click('#startBtn'); await p.clock.fastForward(48 * 60000);
        assert.match(await p.textContent('#bandNote'), /중강도/);
        assert.deepEqual(await p.locator('#bar .tick').allTextContents(), ['28:14', '48:00']);
        await p.click('#finishBtn'); assert.match(await p.textContent('#sumZone'), /중강도/);
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session();
      await check('all manifest image references resolve to images', async () => {
        const images = await p.evaluate(async () => {
          const manifest = await (await fetch('manifest.json')).json();
          return Promise.all([...manifest.icons, ...(manifest.screenshots || [])].map(async asset => {
            const res = await fetch(asset.src);
            const img = new Image(); img.src = asset.src; await img.decode();
            return { ok: res.ok, type: res.headers.get('content-type'), width: img.naturalWidth };
          }));
        });
        assert(images.length >= 3 && images.every(x => x.ok && x.type.startsWith('image/') && x.width > 0));
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session(320, 568);
      await check('three goal choices persist and whole-second target boundaries agree with MET zones', async () => {
        for (const act of ['walk', 'run']) {
          await p.click(`[data-course="${act}"]`); await p.click('#exerciseBtn');
          for (const zone of ['light', 'moderate', 'vigorous']) {
            await p.click(`[data-goal="${zone}"]`);
            assert.equal(await p.locator(`[data-goal="${zone}"]`).getAttribute('aria-checked'), 'true');
            const boundary = await p.evaluate(({ act, zone }) => {
              const I = Intensity, km = act === 'walk' ? 3.2 : 5, t = I.targetTime(act, km, zone);
              const seconds = zone === 'vigorous' ? Math.floor(t.max) : Math.floor(t.min) + 1;
              return I.summarize({ activity: act, km, seconds }).zone;
            }, { act, zone });
            assert.equal(boundary, zone);
            assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          }
          await p.click('#exerciseDone');
        }
        await p.reload(); await p.click('#exerciseBtn');
        assert.equal(await p.locator('[data-goal="vigorous"]').getAttribute('aria-checked'), 'true');
        assert.match(await p.textContent('#targetDuration'), /46분 52초 이내/);
        if (process.env.QA_DIR) await p.screenshot({ path: path.join(process.env.QA_DIR, 'goal-settings.png'), fullPage: true });
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session();
      await check('post intervals retain independent colors, pause excludes time, reload/history preserve them and GPS gaps stay unknown', async () => {
        await p.click('#startBtn');
        const C = await p.evaluate(() => ({ path: __oncorun.M.view.course.c.path, cum: __oncorun.M.view.course.cum, len: __oncorun.M.view.course.len }));
        const at = d => { let i = C.cum.findIndex(x => x >= d); if (i <= 0) return C.path[0]; const f = (d - C.cum[i - 1]) / (C.cum[i] - C.cum[i - 1]); return C.path[i].map((v, k) => C.path[i - 1][k] + (v - C.path[i - 1][k]) * f); };
        await p.evaluate(q => emitFix({latitude:q[0],longitude:q[1]}), at(0));
        let along = 0;
        for (const speed of [3, 5, 8.5]) {
          const step = 10, ms = step / C.len * 3.2 / speed * 3600000;
          for (let i = 0; i < 20; i++) {
            along += step; await p.clock.fastForward(ms);
            await p.evaluate(q => emitFix({latitude:q[0],longitude:q[1]}), at(along));
          }
          assert.equal(await p.locator('#mapLive .mSegment[data-zone]').count(), [3, 5, 8.5].indexOf(speed));
          await p.click('#postArrive');
        }
        assert.deepEqual(await p.evaluate(() => __oncorun.S.posts.map(p => p.zone)), ['light', 'moderate', 'vigorous']);
        assert.deepEqual(await p.locator('#mapLive .mSegment[data-zone]').evaluateAll(ns => ns.map(n => n.dataset.zone)), ['light', 'moderate', 'vigorous']);
        assert.equal(await p.locator('#mapLive .mSegment[data-zone="light"]').getAttribute('stroke'), '#eab308');
        assert.equal(await p.locator('#postList li b').first().evaluate(n => getComputedStyle(n).color), 'rgb(133, 96, 0)');
        assert.equal((await p.textContent('#mapWrap .colorKey')).trim(), '');
        const saved = await p.evaluate(() => JSON.parse(JSON.stringify(__oncorun.S.posts)));
        await p.click('#pauseBtn'); await p.clock.fastForward(60000);
        assert(await p.isDisabled('#postArrive')); await p.click('#pauseBtn');
        assert.equal(await p.evaluate(() => __oncorun.S.posts.length), 3);
        await p.click('#backBtn');
        assert.equal(await p.locator('#mapPreview .mSegment[data-zone]').count(), 3);
        assert.deepEqual(await p.locator('#courseSteps li[data-zone]:not([data-zone=""])').evaluateAll(ns => ns.map(n => n.dataset.zone)), ['light', 'moderate', 'vigorous']);
        await p.reload(); await p.click('#startBtn');
        assert.deepEqual(await p.evaluate(() => __oncorun.S.posts), saved);
        await p.clock.fastForward(15000); along += 25;
        await p.evaluate(q => emitFix({latitude:q[0],longitude:q[1]}), at(along));
        await p.click('#postArrive');
        assert.equal(await p.evaluate(() => __oncorun.S.posts.at(-1).zone), null);
        await p.click('#postUndo'); assert.equal(await p.evaluate(() => __oncorun.S.posts.length), 3);
        await p.click('#postArrive');
        if (process.env.QA_DIR) { await p.click('#mapLive'); await p.clock.runFor(1600); await p.screenshot({ path: path.join(process.env.QA_DIR, 'post-colors.png') }); await p.click('#mapClose'); }
        await p.click('#cancelBtn'); await p.click('#backSave');
        assert(await p.isVisible('#summaryPosts'));
        assert.equal(await p.locator('#summaryMap .mSegment[data-zone="vigorous"]').count(), 1);
        await p.click('#sumBack'); await p.click('#tabBar [data-tab="records"]');
        await p.click('.postHistory summary');
        assert.equal(await p.locator('.postHistory .mSegment[data-zone="vigorous"]').count(), 1);
        await p.reload(); await p.click('#tabBar [data-tab="records"]');
        assert.equal(await p.locator('.postHistory .postList li').count(), 5);
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session();
      await check('GPS disabled post arrivals preserve time without inventing intensity or a colored route', async () => {
        await p.click('#tabBar [data-tab="settings"]'); await p.uncheck('#useGps');
        await p.click('#tabBar [data-tab="setup"]'); await p.click('#startBtn');
        await p.clock.fastForward(60000); await p.click('#postArrive');
        assert(await p.evaluate(() => __oncorun.S.posts[0].zone === null && __oncorun.S.posts[0].along === null && __oncorun.S.posts[0].seconds >= 60));
        assert.equal(await p.locator('#mapLive .mSegment').count(), 0);
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session(320, 568);
      await check('home course rows show cumulative distance and goal-based arrival time, then actual post times', async () => {
        for (const act of ['walk', 'run']) {
          await p.click(`[data-course="${act}"]`);
          const rows = await p.locator('#courseSteps li').count();
          assert.equal(rows, act === 'walk' ? 7 : 10);
          assert.equal(await p.locator('.stepDistance').first().textContent(), '0.00km');
          assert.equal(await p.locator('.stepDistance').last().textContent(), act === 'walk' ? '3.20km' : '5.00km');
          const distances = await p.locator('.stepDistance').allTextContents();
          assert(distances.every((d, i) => !i || parseFloat(d) > parseFloat(distances[i - 1])));
          assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#courseSteps li')].every(li => li.querySelector('.stepStats').getBoundingClientRect().left >= li.querySelector('.stepName').getBoundingClientRect().right)));
          await p.click('#exerciseBtn'); await p.click('[data-goal="light"]'); await p.click('#exerciseDone');
          assert.equal(await p.locator('.stepArrival').last().textContent(), act === 'walk' ? '1:00:00' : '1:33:45');
          await p.click('#exerciseBtn'); await p.click('[data-goal="vigorous"]'); await p.click('#exerciseDone');
          assert.equal(await p.locator('.stepArrival').last().textContent(), act === 'walk' ? '26:40' : '37:30');
          if (process.env.QA_DIR) { await p.clock.runFor(300); await p.screenshot({ path: path.join(process.env.QA_DIR, `course-rows-${act}.png`), fullPage: true }); }
        }
        await p.click('[data-course="walk"]'); await p.click('#startBtn');
        await p.clock.fastForward(60000); await p.click('#postArrive'); await p.click('#backBtn');
        assert.equal(await p.locator('.stepArrival').nth(1).textContent(), '기록 01:00');
        assert.equal(await p.locator('.stepArrival.recorded').count(), 1);
        await p.reload(); assert.equal(await p.locator('.stepArrival').nth(1).textContent(), '기록 01:00');
        await p.click('#startBtn'); await p.click('#postUndo'); await p.click('#backBtn');
        assert.equal(await p.locator('.stepArrival.recorded').count(), 0);
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session();
      await check('home demo assigns intensity only upon arrival, colors course labels and never saves sample exercise data', async () => {
        await ctx.addInitScript(() => { Math.random = () => 0.4; }); await p.reload();
        const plan = await p.evaluate(() => __oncorun.demo);
        const firstArrival = plan.segments[0].end / plan.seconds * plan.LAP;
        const lines = p.locator('#mapPreview .mSegment[data-zone]');
        await p.clock.runFor(firstArrival - 100);
        assert.equal(await lines.count(), 0);
        assert.equal(await p.locator('#courseSteps li[data-zone]:not([data-zone=""])').count(), 0);
        await p.clock.runFor(200);
        assert.equal(await lines.count(), 1);
        assert.equal(await p.locator('#courseSteps li[data-zone]:not([data-zone=""])').count(), 1);
        assert(await p.evaluate(() => { const s=__oncorun.demo.segments[0], r=__oncorun.demo.completed[0]; return r.zone===Intensity.zoneFor(Intensity.metFor('walk',s.km/s.duration*3600)).key; }));
        assert.equal(await p.textContent('#mapChip'), '미리보기');
        assert.equal(await p.textContent('#previewPace'), '');
        assert.equal(await p.locator('#previewPace .colorSwatch').count(), 3);
        await p.clock.runFor(13200 - firstArrival - 100);
        assert.equal(await lines.count(), 6);
        assert.deepEqual((await lines.evaluateAll(ns => [...new Set(ns.map(n => n.dataset.zone))])).sort(), ['light', 'moderate', 'vigorous']);
        assert.equal(await p.locator('#courseSteps li[data-zone]:not([data-zone=""])').count(), 6);
        assert.equal(await p.locator('#mapPreview .mSegment[data-zone="light"]').first().getAttribute('stroke'), '#eab308');
        assert(await p.evaluate(() => { const map=mapPreview.getBoundingClientRect(), guide=document.querySelector('.courseDescription').getBoundingClientRect(); return map.width>guide.width && guide.left>=map.right; }));
        if (process.env.QA_DIR) { await p.click('#previewExpand'); await p.screenshot({path:path.join(process.env.QA_DIR,'demo-intensity.png')}); await p.click('#previewClose'); }
        await p.clock.runFor(1500);
        assert.equal(await lines.count(), 0);
        assert.equal(await p.locator('#courseSteps li[data-zone]:not([data-zone=""])').count(), 0);
        assert(await p.evaluate(() => !localStorage.getItem('oncorun.history.v1') && !localStorage.getItem('oncorun.active.v1')));
        await p.click('#startBtn'); assert.equal(await p.locator('#mapLive .mSegment').count(), 0);
        await p.click('#backBtn'); assert.equal(await p.locator('#mapPreview .mSegment').count(), 0);
        assert.doesNotMatch(await p.textContent('#mapChip'), /예시/);
        assert.deepEqual(await p.evaluate(() => __oncorun.S.posts), []);
        await p.click('#startBtn'); await p.click('#cancelBtn'); await p.click('#backDiscard');
        await p.click('[data-course="run"]'); await p.locator('#mapPreview').scrollIntoViewIfNeeded(); await p.clock.runFor(1000);
        assert.equal(await p.evaluate(() => __oncorun.demo.segments.length), 9);
        await p.emulateMedia({reducedMotion:'reduce'}); await p.clock.runFor(1000);
        await p.waitForFunction(() => document.querySelectorAll('#mapPreview .mSegment[data-zone]').length === 0);
        assert.equal(await lines.count(), 0);
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session(320, 568);
      await check('measuring map shows the complete course through page scrolling and still supports full-screen zoom', async () => {
        for (const key of ['walk','run']) {
          await p.click(`[data-course="${key}"]`); await p.click('#startBtn');
          assert(await p.evaluate(() => {
            const view=__oncorun.M.view, svg=view.svg, image=svg.querySelector('.mImg'), b=image.getBBox(), m=image.getScreenCTM(), r=mapLive.getBoundingClientRect();
            const a=new DOMPoint(b.x,b.y).matrixTransform(m), z=new DOMPoint(b.x+b.width,b.y+b.height).matrixTransform(m);
            return r.height>r.width && a.x>=r.left-1 && a.y>=r.top-1 && z.x<=r.right+1 && z.y<=r.bottom+1;
          }));
          await p.locator('#mapProg').scrollIntoViewIfNeeded();
          assert(await p.evaluate(() => mapLive.getBoundingClientRect().bottom<=innerHeight));
          if (process.env.QA_DIR && key==='walk') await p.screenshot({path:path.join(process.env.QA_DIR,'live-scroll-bottom.png')});
          await p.click('#mapLive'); assert(await zoomFits(p,'mapClose','mapLive')); await p.click('#mapClose');
          await p.click('#cancelBtn'); await p.click('#backDiscard');
        }
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session(390, 844);
      await p.addInitScript(() => {
        window.cameraRequests=0; window.cameraStreams=[];
        Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {configurable:true,value:async constraints=>{
          window.cameraRequests++; window.cameraConstraints=constraints;
          const canvas=document.createElement('canvas');canvas.width=canvas.height=600;
          const draw=()=>{const c=canvas.getContext('2d');c.fillStyle='#8dc7e8';c.fillRect(0,0,600,600);c.fillStyle='#efc5a0';c.beginPath();c.arc(300,280,140,0,Math.PI*2);c.fill();c.fillStyle='#00215d';c.fillRect(140,450,320,150);};
          const stream=canvas.captureStream(10);draw();window.cameraCanvas=canvas;
          window.cameraStreams.push(stream);return stream;
        }});
      });
      await p.reload();
      await check('event certificate downloads PNG, uses only live same-day camera, allows replacement and stops camera on exit', async () => {
        await p.click('#startBtn'); await p.clock.fastForward(30*60000); await p.click('#finishBtn');
        assert(await p.isVisible('#certificatePanel'));
        assert.match(await p.textContent('#certificateNotice'), /이벤트용.*공신력.*아닙니다/);
        assert.deepEqual(await p.locator('#certificateOrganizerLogos span').allTextContents(),['연세암병원 암예방센터','연세대학교 스포츠응용산업학과','서대문구']);
        await p.waitForFunction(()=>[...document.querySelectorAll('#certificateOrganizerLogos img')].length===3 && [...document.querySelectorAll('#certificateOrganizerLogos img')].every(img=>img.complete && img.naturalWidth>0));
        assert.equal(await p.evaluate(()=>cameraRequests),0);
        assert.equal(await p.locator('#certificatePanel input[type="file"]').count(),0);
        await p.fill('#certificateName','행사 참가자');
        await p.click('#certificateCamera'); await p.clock.runFor(1000);
        await p.waitForFunction(()=>certificateVideo.videoWidth===600);
        assert(await p.evaluate(()=>cameraConstraints.audio===false && cameraConstraints.video.facingMode==='user'));
        const downloadPromise=p.waitForEvent('download');await p.click('#certificateDownload');const download=await downloadPromise;
        assert(download.suggestedFilename().endsWith('.png'));
        if(process.env.QA_DIR){const output=path.join(process.env.QA_DIR,'event-certificate.png');await download.saveAs(output);const bytes=fs.readFileSync(output);assert.equal(bytes.readUInt32BE(16),1080);assert.equal(bytes.readUInt32BE(20),1600);}
        assert(await p.isVisible('#certificatePhoto'));
        assert(await p.evaluate(()=>cameraStreams[0].getTracks().every(t=>t.readyState==='ended')));
        assert(await p.evaluate(()=>!Object.values(localStorage).join('').includes('행사 참가자') && !Object.values(localStorage).join('').includes('data:image')));
        await p.click('#certificateCamera');await p.clock.runFor(500);await p.waitForFunction(()=>cameraRequests===2 && certificateVideo.videoWidth>0);
        await p.click('#sumBack');
        assert(await p.evaluate(()=>cameraStreams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))));
        assert.equal(await p.locator('#certificatePhoto').getAttribute('src'),null);
        await p.click('#tabBar [data-tab="records"]');await p.click('.historyCertificate');
        assert(await p.isVisible('#certificatePanel'));
        await p.clock.fastForward(24*60*60000);await p.click('#certificateCamera');
        assert.equal(await p.evaluate(()=>cameraRequests),2);assert.match(await p.textContent('#certificateStatus'),/당일/);
        const plain=p.waitForEvent('download');await p.click('#certificateDownload');await plain;
        assert.equal(await p.isVisible('#certificatePhoto'),false);
        await p.fill('#certificateName','<img src=x onerror=alert(1)>');
        assert.equal(await p.locator('#certificatePerson img').count(),0);
      });
      await check('photo tab offers participation without exercise and finisher only from completed history', async () => {
        await p.evaluate(()=>localStorage.clear()); await p.reload();
        await p.setViewportSize({width:320,height:568});
        await p.click('#tabBar [data-tab="photos"]');
        assert.equal(await p.textContent('#certificateTitle'),'참가 기념 이미지');
        assert.equal(await p.isVisible('#certificateStats'),false);
        await p.click('#photoFinisher');
        assert(await p.isVisible('#photoFinishEmpty')); assert(await p.isVisible('#certificatePanel'));
        assert(await p.isVisible('#certificatePreview'));assert.equal(await p.textContent('#certificateTitle'),'완주 기념 증명서');
        assert.equal(await p.textContent('#certificateTime'),'--:--');
        assert(await p.isDisabled('#certificateDownload'));assert(await p.isDisabled('#certificateShare'));
        await p.fill('#certificateName','미리보기 참가자');assert.equal(await p.textContent('#certificatePerson'),'미리보기 참가자');
        assert.equal(await p.evaluate(()=>localStorage.getItem('oncorun.history.v1')),null);
        if(process.env.QA_DIR) await p.screenshot({path:path.join(process.env.QA_DIR,'finisher-preview-320.png'),fullPage:true});
        await p.click('#photoParticipation'); await p.fill('#certificateName','기념 참가자');
        await p.evaluate(()=>{window.drawnLogos=[];const original=CanvasRenderingContext2D.prototype.drawImage;CanvasRenderingContext2D.prototype.drawImage=function(img,...args){if(img.src?.includes('organizer-'))drawnLogos.push(img.src);return original.call(this,img,...args);};});
        assert.equal(await p.isVisible('#certificatePortrait'),false);
        assert(await p.$eval('#certificatePerson',e=>parseFloat(getComputedStyle(e).fontSize)>=48));
        await p.evaluate(()=>{window.exportedText=[];const original=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(text,...args){exportedText.push(text);return original.call(this,text,...args);};});
        await p.click('#certificateCamera');await p.clock.runFor(1000);await p.waitForFunction(()=>certificateVideo.videoWidth===600);
        const dl=p.waitForEvent('download');await p.click('#certificateDownload');const image=await dl;
        assert.match(image.suggestedFilename(),/참가기념/);
        const words=await p.evaluate(()=>exportedText.join(' '));
        assert.equal(await p.evaluate(()=>new Set(drawnLogos).size),3);
        assert.match(words,/참가 기념 이미지/); assert(!/완주|FINISH|NaN|undefined/.test(words));assert.match(words,/공식 증명서가 아닙니다/);
        for(const org of ['연세암병원 암예방센터','연세대학교 스포츠응용산업학과','서대문구']) assert(words.includes(org));
        assert.equal(await p.evaluate(()=>localStorage.getItem('oncorun.history.v1')),null);
        assert(await p.evaluate(()=>cameraStreams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))));
        if(process.env.QA_DIR){await image.saveAs(path.join(process.env.QA_DIR,'participation.png'));await p.screenshot({path:path.join(process.env.QA_DIR,'photo-tab-320.png'),fullPage:true});}
        await p.click('#certificateRemovePhoto');assert.equal(await p.isVisible('#certificatePortrait'),false);assert.equal(await p.inputValue('#certificateName'),'기념 참가자');
        await p.evaluate(()=>{window.exportedText=[];window.nameFonts=[];const original=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(text,...args){if(text==='기념 참가자')nameFonts.push(this.font);return original.call(this,text,...args);};});
        const noPhoto=p.waitForEvent('download');await p.click('#certificateDownload');const nameOnly=await noPhoto;
        assert(await p.evaluate(()=>nameFonts.some(font=>font.includes('96px'))));
        if(process.env.QA_DIR){await nameOnly.saveAs(path.join(process.env.QA_DIR,'participation-name-only.png'));await p.locator('.finishCertificate').screenshot({path:path.join(process.env.QA_DIR,'name-only-320.png')});}
        assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await p.click('#photoFinisher');assert.equal(await p.locator('#certificatePhoto').getAttribute('src'),null);
        await p.click('#tabBar [data-tab="setup"]');await p.click('#startBtn');await p.clock.fastForward(30*60000);await p.click('#finishBtn');
        assert.equal(await p.textContent('#summaryCertificateSlot #certificateTitle'),'완주 기념 증명서');
        await p.click('#sumBack');await p.click('#tabBar [data-tab="photos"]');await p.click('#photoFinisher');
        assert.equal(await p.locator('#photoFinishRecord option').count(),1);assert(await p.isVisible('#certificateStats'));
        assert.equal(await p.isVisible('#certificatePreview'),false);assert.equal(await p.isDisabled('#certificateDownload'),false);
        assert.equal(await p.textContent('#certificateName'),'');
        const finish=p.waitForEvent('download');await p.click('#certificateDownload');assert.match((await finish).suggestedFilename(),/완주기념/);
        await p.click('#photoParticipation');assert.equal(await p.isVisible('#certificateStats'),false);
        await p.click('#tabBar [data-tab="setup"]');await p.click('#startBtn');await p.clock.fastForward(2*60000);await p.click('#cancelBtn');await p.click('#backSave');
        await p.click('#sumBack');await p.click('#tabBar [data-tab="photos"]');await p.click('#photoFinisher');
        assert.equal(await p.locator('#photoFinishRecord option').count(),1);
        await p.click('#tabBar [data-tab="setup"]');assert.equal(await p.isVisible('#certificatePanel'),false);
        await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));await p.reload();await ctx.setOffline(true);
        await p.click('#tabBar [data-tab="photos"]');
        await p.waitForFunction(()=>[...document.querySelectorAll('#certificateOrganizerLogos img')].every(img=>img.complete && img.naturalWidth>0));
        const offline=p.waitForEvent('download');await p.click('#certificateDownload');await offline;
        await ctx.setOffline(false);
      });
      await ctx.close();
    }
    {
      const { ctx, p } = await session();
      await check('CSP blocks injected scripts, frames and external connections; service worker caches only app assets', async () => {
        await p.evaluate(()=>{window.cspBlocked=[];document.addEventListener('securitypolicyviolation',e=>cspBlocked.push(e.effectiveDirective));const script=document.createElement('script');script.textContent='window.injectedScriptRan=true';document.body.append(script);const frame=document.createElement('iframe');frame.src='/';document.body.append(frame);fetch('https://blocked-test.invalid/no-data').catch(()=>{});});
        await p.waitForFunction(()=>cspBlocked.includes('script-src-elem') && cspBlocked.includes('frame-src') && cspBlocked.includes('connect-src'));
        assert.equal(await p.evaluate(()=>!!window.injectedScriptRan),false);
        await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));await p.reload();
        await p.evaluate(async()=>{await fetch('/unlisted-check?x=1');await fetch('app.js?nonce=1');await fetch('app.js?nonce=2');});
        const cached=await p.evaluate(async()=>{const c=await caches.open('oncorun-pace-v'+ONCORUN_CONFIG.version);return(await c.keys()).map(r=>r.url);});
        assert(!cached.some(url=>url.includes('unlisted-check')||url.includes('nonce=')));
        assert(cached.some(url=>url.endsWith('/certificate.js')));
      });
      await check('user-entered target date updates D-Day, header year, certificate edition and @oncorun1885 links', async () => {
        // Default clock in session() is 2026-11-07 (D-Day for defaultTargetDate 2026-11-07)
        assert.equal(await p.textContent('#ddayBadge'), 'D-Day');
        assert.equal(await p.textContent('#brandTitle'), '온코런');
        assert(!/2026/.test(await p.textContent('#setup')));
        // Change target date to 2027-11-06 (364 days later)
        await p.fill('#targetDateInput', '2027-11-06');
        await p.dispatchEvent('#targetDateInput', 'change');
        assert.equal(await p.textContent('#ddayBadge'), 'D-364');
        assert.equal(await p.textContent('#brandTitle'), '온코런');
        assert.match(await p.textContent('#ddayDateText'), /11\. 06/);
        // Reload persists targetDate in localStorage
        await p.reload();
        assert.equal(await p.textContent('#ddayBadge'), 'D-364');
        assert.equal(await p.textContent('#brandTitle'), '온코런');
        // Certificate reflects 2027 (제3회 온코런)
        await p.click('#tabBar [data-tab="photos"]');
        assert.match(await p.textContent('#certificateSubtitle'), /제3회 온코런/);
        await p.click('#tabBar [data-tab="setup"]');
        // Instagram @oncorun1885 links are safe external links inside semantic <ul><li>
        assert.equal(await p.getAttribute('#igProfileLink', 'href'), 'https://www.instagram.com/oncorun1885/');
        assert.equal(await p.getAttribute('#igProfileLink', 'rel'), 'noopener noreferrer');
        assert.equal(await p.locator('#igReelsList > li.igReelCell > a.igReelItem').count(), 3);
        assert.equal(await p.textContent('#exerciseBtn'), '운동 설정');
        assert.equal(await p.textContent('#startBtn'), '시작');
        // Past events tab shows 1st (2025) and 2nd (2026) OncoRun details
        await p.click('#tabBar [data-tab="past"]');
        assert(await p.isVisible('#past'));
        assert.equal(await p.locator('#pastEventsList .pastCard').count(), 2);
        const pastText = await p.textContent('#past');
        assert.match(pastText, /제2회 온코런/);
        assert.match(pastText, /2026년 11월 7일/);
        assert.match(pastText, /1,100여 명/);
        assert.match(pastText, /제1회 온코런/);
        assert.match(pastText, /2025년 11월 8일/);
        assert.match(pastText, /900여 명/);
        assert.equal(await p.getAttribute('#donationQrLink', 'href'), 'https://secure.donus.org/severance/pay/step1_direct?dontype=DHBD37&theme=DHBD37');
        assert.equal(await p.getAttribute('#donationQrLink', 'rel'), 'noopener noreferrer');
        assert(await p.evaluate(() => { const img = document.querySelector('#donationCard .donationQrImg'); return img && img.complete && img.naturalWidth > 0; }));
        assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      });
      await ctx.close();
    }
    assert.deepEqual(errors, []);
    console.log(`${checks.length} checks passed; no page errors`);
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => server.close());

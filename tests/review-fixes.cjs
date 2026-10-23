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
  async function check(name, fn) { await fn(); checks.push(name); console.log('PASS ' + name); }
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
        assert.match(await p.textContent('#previewDistance'), /1\.6km/);
        nearTime(await p.textContent('#previewTime'), 1.6 / 5.1 * 3600);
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
        await p.clock.runFor(6500);
        assert.match(await p.textContent('#previewDistance'), /2\.5km/);
        nearTime(await p.textContent('#previewTime'), 2.5 / 8 * 3600);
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
        assert.deepEqual(await p.locator('#tabBar .tab').allTextContents(), ['홈', '기록', '앱 설정']);
        assert.equal(await p.getByRole('button', { name: '운동 설정 (1)', exact: true }).count(), 1);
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
    assert.deepEqual(errors, []);
    console.log(`${checks.length} checks passed; no page errors`);
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => server.close());

// Facilitator Share modal, offline inline SVG QR builder, and deep-link round-trip E2E checks
// (?case=, ?blind=1, ?bi=1, ?quiz=1) on /workshop/ and / with zero external network requests.
// Run with a static server in the repo root: PORT=8080 node eeg/test/workshop-share.e2e.mjs
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright/index.mjs');

const PORT = process.env.PORT || 8080;
const BASE_MAIN = `http://localhost:${PORT}/eeg/`;
const BASE_WS = `http://localhost:${PORT}/eeg/workshop/`;
const errors = [];
const externalRequests = [];

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

const frame = p => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
async function openPage(url, width = 1280, height = 860, touch = false) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch && width <= 844,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${url} (${width}x${height}): ${e.message}`));
  page.on('request', req => {
    const u = new URL(req.url());
    if (u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') externalRequests.push(req.url());
  });
  await page.goto(url);
  await page.waitForFunction(() => typeof TL !== 'undefined' && TL.t0 !== null && COLS.length > 10 && ADV.built && !!document.getElementById('shareBtn'));
  await frame(page);
  return { ctx, page };
}

async function readQrInfo(page) {
  return page.evaluate(() => {
    const svg = document.getElementById('shareQrSvg');
    const path = svg?.querySelector('path');
    const rect = svg?.getBoundingClientRect();
    return {
      exists: !!svg,
      viewBox: svg?.getAttribute('viewBox') || '',
      version: Number(svg?.dataset.qrVersion || 0),
      size: Number(svg?.dataset.qrSize || 0),
      d: path?.getAttribute('d') || '',
      width: rect ? rect.width : 0,
      height: rect ? rect.height : 0,
    };
  });
}

try {
  // 1. /workshop/ Share builder: live pre-fill, toggles, QR SVG updates, Copy link, Escape close
  {
    const { ctx, page } = await openPage(BASE_WS, 1366, 1024);
    assert.ok(await page.locator('#shareBtn').isVisible(), 'Share button visible on /workshop/');
    await page.click('#shareBtn');
    await page.waitForSelector('#shareDialog[open]');
    assert.equal(await page.getAttribute('#shareBtn', 'aria-expanded'), 'true');

    // Default /workshop/ state is blinded, unilateral, no case, non-quiz
    const urlDefault = await page.inputValue('#shareUrl');
    assert.equal(urlDefault, `${BASE_WS}?blind=1`);
    const qr1 = await readQrInfo(page);
    assert.ok(qr1.exists && qr1.version >= 1 && qr1.d.length > 50, 'inline SVG QR rendered');
    assert.ok(qr1.width >= 150 && Math.abs(qr1.width - qr1.height) < 2, `square QR SVG (${qr1.width}x${qr1.height})`);

    // Select case=propket, enable Bilateral + Quiz -> verifies ?case=propket&blind=1&bi=1&quiz=1
    await page.selectOption('#shareCase', 'propket');
    await page.click('#shareBi');
    await page.click('#shareQuiz');
    assert.equal(await page.getAttribute('#shareBlind', 'aria-checked'), 'true');
    assert.equal(await page.getAttribute('#shareBi', 'aria-checked'), 'true');
    assert.equal(await page.getAttribute('#shareQuiz', 'aria-checked'), 'true');

    const builtFullUrl = await page.inputValue('#shareUrl');
    assert.equal(builtFullUrl, `${BASE_WS}?case=propket&blind=1&bi=1&quiz=1`);
    const qr2 = await readQrInfo(page);
    assert.notEqual(qr2.d, qr1.d, 'SVG QR path updates when URL parameters change');

    // One-tap Copy link
    await page.click('#shareCopy');
    await page.waitForFunction(() => document.getElementById('shareStatus').textContent.length > 0);
    assert.match(await page.textContent('#shareStatus'), /copied/i, 'copy status confirmation shown');
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(clip, builtFullUrl, 'clipboard holds the exact generated deep-link URL');

    // Turning Blind off also turns Quiz off and emits ?blind=0 on /workshop/
    await page.click('#shareBlind');
    assert.equal(await page.getAttribute('#shareBlind', 'aria-checked'), 'false');
    assert.equal(await page.getAttribute('#shareQuiz', 'aria-checked'), 'false');
    await page.selectOption('#shareCase', 'sevo');
    const builtUnblindUrl = await page.inputValue('#shareUrl');
    assert.equal(builtUnblindUrl, `${BASE_WS}?case=sevo&blind=0&bi=1`);

    // Close via Escape and verify focus returns to Share button
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('shareDialog').open && document.getElementById('shareBtn').getAttribute('aria-expanded') === 'false');
    assert.equal(await page.getAttribute('#shareBtn', 'aria-expanded'), 'false');
    await ctx.close();

    // 2. Round-trip deep link A: /workshop/?case=propket&blind=1&bi=1&quiz=1
    {
      const r = await openPage(builtFullUrl, 1280, 860);
      const st = await r.page.evaluate(() => ({
        caseId: story?.case || null,
        qOn: qz.on,
        qCase: qz.case,
        blindOn: blind.on,
        isMasked: masked(),
        ch: ADV.ch,
        cap: $('storyCap').textContent,
      }));
      assert.deepEqual(st, {
        caseId: 'propket',
        qOn: true,
        qCase: 'propket',
        blindOn: true,
        isMasked: true,
        ch: 4,
        cap: '',
      }, 'round-trip restores case, blind, bilateral, and quiz mode on /workshop/');
      assert.ok(await r.page.locator('#aBisR').isVisible(), 'bilateral right BIS visible');
      assert.ok(await r.page.locator('#pumpCtl').isHidden(), 'quiz hides drug details');

      // Before the first checkpoint, Share is locked so it cannot expose the active quiz case
      const neutralLabel = await r.page.evaluate(() => caseSel.selectedOptions[0]?.textContent || '');
      assert.match(neutralLabel, /^Case [A-G]$/, `quiz picker stays neutral (${neutralLabel})`);
      assert.ok(await r.page.locator('#shareBtn').isDisabled(), 'Share locked during running quiz before first checkpoint');
      assert.equal(await r.page.evaluate(() => document.getElementById('shareDialog').open), false, 'Share dialog cannot open during running quiz');

      // Share remains locked at a quiz checkpoint and after continuing to the next segment
      await r.page.evaluate(() => { tlRun(Math.max(0, story.t0 + 350 - simT)); dirty = true; });
      await r.page.waitForSelector('#quizCard:not([hidden]) #quizCheck');
      await r.page.waitForFunction(() => document.getElementById('shareBtn').disabled);
      assert.ok(await r.page.locator('#shareBtn').isDisabled(), 'Share locked at quiz checkpoint');
      await r.page.click('#quizCheck');
      await r.page.waitForSelector('#quizNext');
      assert.ok(await r.page.locator('#shareBtn').isDisabled(), 'Share stays locked on checkpoint reveal');
      await r.page.click('#quizNext');
      await r.page.waitForFunction(() => document.getElementById('quizCard').hidden);
      assert.ok(await r.page.locator('#shareBtn').isDisabled(), 'Share stays locked after continuing a running quiz');

      // Stopping the quiz case unlocks Share again
      await r.page.selectOption('#caseChoice', '');
      await r.page.waitForFunction(() => !document.getElementById('shareBtn').disabled);
      assert.ok(await r.page.locator('#shareBtn').isEnabled(), 'Share unlocks once the quiz case stops');
      await r.ctx.close();
    }

    // 3. Round-trip deep link B: /workshop/?case=sevo&blind=0&bi=1 (unblinded, bilateral, non-quiz)
    {
      const r = await openPage(builtUnblindUrl, 1280, 860);
      const st = await r.page.evaluate(() => ({
        caseId: story?.case || null,
        qOn: qz.on,
        blindOn: blind.on,
        isMasked: masked(),
        ch: ADV.ch,
      }));
      assert.deepEqual(st, {
        caseId: 'sevo',
        qOn: false,
        blindOn: false,
        isMasked: false,
        ch: 4,
      }, 'round-trip restores unblinded bilateral sevo case on /workshop/');
      assert.match(await r.page.textContent('#aBisL'), /^\d+$/, 'unblinded BIS numeric shown');
      assert.ok(await r.page.locator('#aBisR').isVisible(), 'bilateral right BIS visible');
      await r.ctx.close();
    }

    // 4. Round-trip deep link C: /workshop/?blind=1&bi=1&quiz=1 (quiz ready, no case)
    {
      const r = await openPage(`${BASE_WS}?blind=1&bi=1&quiz=1`, 1280, 860);
      const st = await r.page.evaluate(() => ({
        caseId: story?.case || null,
        qOn: qz.on,
        qCase: qz.case,
        blindOn: blind.on,
        ch: ADV.ch,
      }));
      assert.deepEqual(st, {
        caseId: null,
        qOn: true,
        qCase: null,
        blindOn: true,
        ch: 4,
      }, 'round-trip restores quiz-ready bilateral blinded mode without a case');

      // Facilitator builder stays available before quiz start, then locks as soon as a quiz case starts
      assert.ok(await r.page.locator('#shareBtn').isEnabled(), 'Share builder available before quiz case starts');
      await r.page.click('#shareBtn');
      await r.page.waitForSelector('#shareDialog[open]');
      assert.equal(await r.page.inputValue('#shareCase'), '', 'no case pre-selected before quiz start');
      assert.equal(await r.page.getAttribute('#shareQuiz', 'aria-checked'), 'true', 'quiz switch reflects quiz-ready state');
      assert.equal(await r.page.inputValue('#shareUrl'), `${BASE_WS}?blind=1&bi=1&quiz=1`);
      await r.page.keyboard.press('Escape');
      await r.page.waitForFunction(() => !document.getElementById('shareDialog').open);

      await r.page.selectOption('#caseChoice', 'propket');
      await r.page.waitForFunction(() => qz.case === 'propket' && document.getElementById('shareBtn').disabled);
      assert.ok(await r.page.locator('#shareBtn').isDisabled(), 'Share locks immediately when a quiz case starts');
      await r.ctx.close();
    }

    // 4b. Presentation mode (native fullscreen unavailable): Escape closes Share without exiting projector layout
    {
      const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
      const page = await ctx.newPage();
      page.on('pageerror', e => errors.push(`presenting-escape: ${e.message}`));
      await page.addInitScript(() => {
        Element.prototype.requestFullscreen = () => Promise.reject(new Error('fullscreen unavailable'));
      });
      await page.goto(BASE_WS);
      await page.waitForFunction(() => typeof TL !== 'undefined' && TL.t0 !== null && COLS.length > 10 && ADV.built && !!document.getElementById('shareBtn'));
      await frame(page);

      await page.click('#fullScreen');
      await page.waitForFunction(() => document.getElementById('monitor').classList.contains('presenting'));
      assert.equal(await page.evaluate(() => document.fullscreenElement), null, 'fallback presentation mode active without native fullscreen');

      await page.click('#shareBtn');
      await page.waitForSelector('#shareDialog[open]');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.getElementById('shareDialog').open);
      await frame(page);

      const afterFirstEsc = await page.evaluate(() => ({
        dialogOpen: document.getElementById('shareDialog').open,
        presentingMon: document.getElementById('monitor').classList.contains('presenting'),
        presentingBody: document.body.classList.contains('presenting'),
        expanded: document.getElementById('shareBtn').getAttribute('aria-expanded'),
      }));
      assert.deepEqual(afterFirstEsc, {
        dialogOpen: false,
        presentingMon: true,
        presentingBody: true,
        expanded: 'false',
      }, 'Escape closes Share while preserving fallback presentation mode');

      // A subsequent Escape (now that no dialog is open) still exits fallback presentation mode
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.getElementById('monitor').classList.contains('presenting'));
      assert.equal(await page.evaluate(() => document.body.classList.contains('presenting')), false, 'second Escape exits fallback presentation mode');
      await ctx.close();
    }
  }

  // 5. Main page (/) Share builder + round-trip restoration including ?bi=1
  {
    const { ctx, page } = await openPage(BASE_MAIN, 1366, 1024);
    assert.ok(await page.locator('#shareBtn').isVisible(), 'Share button visible on /');
    await page.click('#shareBtn');
    await page.waitForSelector('#shareDialog[open]');
    await page.selectOption('#shareCase', 'propdex');
    await page.click('#shareBi');
    await page.click('#shareQuiz');
    const mainBuiltUrl = await page.inputValue('#shareUrl');
    assert.equal(mainBuiltUrl, `${BASE_MAIN}?case=propdex&blind=1&bi=1&quiz=1`);
    const qr = await readQrInfo(page);
    assert.ok(qr.exists && qr.d.length > 50, 'inline SVG QR rendered on /');
    await ctx.close();

    const r = await openPage(mainBuiltUrl, 1366, 1024);
    const st = await r.page.evaluate(() => ({
      caseId: story?.case || null,
      qOn: qz.on,
      qCase: qz.case,
      blindOn: blind.on,
      isMasked: masked(),
      ch: ADV.ch,
    }));
    assert.deepEqual(st, {
      caseId: 'propdex',
      qOn: true,
      qCase: 'propdex',
      blindOn: true,
      isMasked: true,
      ch: 4,
    }, 'round-trip restores case, blind, bilateral, and quiz mode on /');
    await r.ctx.close();
  }

  // 6. Responsive layout & touch targets across phone, iPad, and desktop viewports
  for (const [w, h, touch] of [[375, 812, true], [844, 390, true], [820, 1180, true], [1180, 820, true], [1366, 1024, false]]) {
    const tag = `${w}x${h}`;
    const { ctx, page } = await openPage(`${BASE_WS}?case=tci&blind=1`, w, h, touch);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${tag}: no page overflow before opening Share`);
    await page.click('#shareBtn');
    await page.waitForSelector('#shareDialog[open] #shareQrSvg path');
    await frame(page);

    const metrics = await page.evaluate(() => {
      const dlg = document.getElementById('shareDialog');
      const r = dlg.getBoundingClientRect();
      const qr = document.getElementById('shareQrSvg').getBoundingClientRect();
      const small = [...dlg.querySelectorAll('button, select, input')].filter(el => {
        const b = el.getBoundingClientRect();
        return b.height < 44 || b.width < 44;
      }).map(el => `${el.id}:${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`);
      return {
        dlgW: r.width,
        dlgH: r.height,
        dlgOverflowX: dlg.scrollWidth - dlg.clientWidth,
        qrW: qr.width,
        qrH: qr.height,
        small,
      };
    });

    assert.ok(metrics.dlgW <= w, `${tag}: dialog fits viewport width (${metrics.dlgW} <= ${w})`);
    assert.ok(metrics.dlgOverflowX <= 1, `${tag}: no horizontal overflow inside Share dialog (${metrics.dlgOverflowX})`);
    assert.ok(metrics.qrW >= 120 && Math.abs(metrics.qrW - metrics.qrH) < 2, `${tag}: crisp square QR SVG (${metrics.qrW}x${metrics.qrH})`);
    assert.deepEqual(metrics.small, [], `${tag}: all Share controls >= 44x44px`);
    await ctx.close();
  }

  assert.deepEqual(externalRequests, [], `zero external network requests (saw: ${externalRequests.join(', ')})`);
  assert.deepEqual(errors, [], `no page errors (saw: ${errors.join('; ')})`);
  console.log('PASS workshop share & offline QR: URL builder, inline SVG QR, Copy link, round-trip deep links on /workshop/ and /, checkpoint lock, zero external requests, responsive touch targets');
} finally {
  await browser.close();
}

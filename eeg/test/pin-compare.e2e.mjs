// Playwright E2E regression tests for the opt-in collapsible "Pin epoch" comparison tray.
// Verifies:
// - Collapsed & empty by default on both / and /workshop/ (monitor bezel & layout untouched)
// - Pinning up to 4 epochs across distinct states with static frozen DSA & raw EEG snapshots
// - Blind-mode BIS masking (never leaks hidden BIS in DOM/dataset/state when pinned blinded)
// - Active scripted workshop quiz lock (clears pre-quiz pins, hides & disables trigger/tray, restores after quiz)
// - Individual removal, Clear all, Collapse & re-open via Compare badge
// - Responsive side-by-side layout on desktop/iPad and clean stacked layout on phones (320px-1366px, zero overflow, >=44px touch targets)
// - Zero external network requests
// Run with a static server in the repo root: PORT=8080 node eeg/test/pin-compare.e2e.mjs
import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright/index.mjs');
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const PORT = process.env.PORT || 8080;
const BASE = `http://localhost:${PORT}`;
const errors = [];
const externalRequests = [];

const raf = (page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

async function openPage(urlPath, width, height, touch = false) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch && width <= 844,
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${urlPath} ${width}x${height}: ${e.message}`));
  page.on('request', (req) => {
    const u = new URL(req.url());
    if (u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') externalRequests.push(req.url());
  });
  await page.goto(BASE + urlPath);
  await page.waitForFunction(
    () =>
      typeof TL !== 'undefined' &&
      TL.t0 !== null &&
      COLS.length > 10 &&
      typeof ADV !== 'undefined' &&
      ADV.built &&
      typeof pinCompare !== 'undefined'
  );
  await raf(page);
  return { ctx, page };
}

try {
  // 1. Main page (/eeg/) desktop 1366x1024: collapsed by default, pin Awake vs GA vs Deep, static freeze, cap=4, remove, collapse/reopen, clear
  {
    const { ctx, page } = await openPage('/eeg/', 1366, 1024);

    // Collapsed & empty by default
    assert.ok(await page.locator('#pinEpochBtn').isVisible(), 'Pin epoch button visible in toolbar');
    assert.equal(await page.locator('#pinEpochBtn').getAttribute('aria-expanded'), 'false');
    assert.ok(await page.locator('#pinTray').isHidden(), 'Pin tray hidden by default');
    assert.ok(await page.locator('#pinTrayToggle').isHidden(), 'Compare reopen button hidden when empty');
    assert.equal(await page.locator('#monitor').getAttribute('data-pin'), null, 'no data-pin when collapsed');
    assert.equal(await page.evaluate(() => pinCompare.count()), 0);

    // Pin epoch #1 (Awake baseline)
    await page.click('#pinEpochBtn');
    await page.waitForSelector('#pinTray:not([hidden])');
    await raf(page);
    assert.equal(await page.locator('#monitor').getAttribute('data-pin'), 'open');
    assert.equal(await page.locator('.pin-card').count(), 1);
    assert.equal(await page.locator('.pin-slot-hint').count(), 1, 'side-by-side hint shown with 1 pin');

    // Verify strictly outside monitor bezel (#advWrap) and capture frozen bitmap of card 1
    const pin1Info = await page.evaluate(() => {
      const m = document.getElementById('advWrap').getBoundingClientRect();
      const t = document.getElementById('pinTray').getBoundingClientRect();
      const card = document.querySelector('.pin-card');
      const dsaImg = card.querySelector('.pin-dsa-cv').toDataURL();
      const eegImg = card.querySelector('.pin-eeg-cv').toDataURL();
      const bis = card.querySelector('[data-metric="bis"] .pin-m-val').textContent;
      const sef = card.querySelector('[data-metric="sef95"] .pin-m-val').textContent;
      const mf = card.querySelector('[data-metric="mf"] .pin-m-val').textContent;
      const emg = card.querySelector('[data-metric="emg"] .pin-m-val').textContent;
      const sr = card.querySelector('[data-metric="sr"] .pin-m-val').textContent;
      return {
        belowBezel: t.top >= m.bottom - 1,
        outsideBezel: !document.getElementById('advWrap').contains(document.getElementById('pinTray')),
        dsaImg,
        eegImg,
        bis,
        sef,
        mf,
        emg,
        sr,
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
      };
    });
    assert.ok(pin1Info.belowBezel && pin1Info.outsideBezel, 'Pin tray sits cleanly outside and below monitor bezel');
    assert.equal(pin1Info.overflow, false, 'zero horizontal overflow on desktop');
    assert.match(pin1Info.bis, /^\d+$/, `unblinded main page shows numeric BIS (${pin1Info.bis})`);
    assert.match(pin1Info.sef, /^\d+\.\d Hz$/, `SEF95 shown (${pin1Info.sef})`);
    assert.match(pin1Info.mf, /^\d+\.\d Hz$/, `MF shown (${pin1Info.mf})`);
    assert.match(pin1Info.emg, /^\d+ dB$/, `EMG shown (${pin1Info.emg})`);
    assert.match(pin1Info.sr, /^\d+%$/, `SR shown (${pin1Info.sr})`);

    // Move simulator to Propofol GA (depth 0.57) and step 90 s -> pin epoch #2
    await page.evaluate(() => {
      depth = 0.57;
      $('depth').value = 57;
      applyTarget();
      snapAll();
      step(90 * FS);
      stepR(90 * FS);
      simT += 90;
      dirty = true;
    });
    await raf(page);
    await page.click('#pinCaptureBtn');
    await raf(page);
    assert.equal(await page.locator('.pin-card').count(), 2);

    // Verify card 1 stayed statically frozen and card 2 reflects GA (distinct DSA, lower BIS & SEF95) and sits side by side
    const compare2 = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.pin-card')];
      const r0 = cards[0].getBoundingClientRect();
      const r1 = cards[1].getBoundingClientRect();
      return {
        sideBySide: Math.abs(r0.top - r1.top) < 4 && r1.left >= r0.right - 1,
        c0Dsa: cards[0].querySelector('.pin-dsa-cv').toDataURL(),
        c0Eeg: cards[0].querySelector('.pin-eeg-cv').toDataURL(),
        c1Dsa: cards[1].querySelector('.pin-dsa-cv').toDataURL(),
        c0Bis: parseInt(cards[0].querySelector('[data-metric="bis"] .pin-m-val').textContent, 10),
        c1Bis: parseInt(cards[1].querySelector('[data-metric="bis"] .pin-m-val').textContent, 10),
        c0Sef: parseFloat(cards[0].querySelector('[data-metric="sef95"] .pin-m-val').textContent),
        c1Sef: parseFloat(cards[1].querySelector('[data-metric="sef95"] .pin-m-val').textContent),
      };
    });
    assert.ok(compare2.sideBySide, '2 pinned cards sit side by side on desktop');
    assert.equal(compare2.c0Dsa, pin1Info.dsaImg, 'card 1 DSA bitmap stayed statically frozen');
    assert.equal(compare2.c0Eeg, pin1Info.eegImg, 'card 1 EEG bitmap stayed statically frozen');
    assert.notEqual(compare2.c1Dsa, compare2.c0Dsa, 'card 2 DSA differs from awake baseline');
    assert.ok(compare2.c1Bis < compare2.c0Bis - 15, `GA BIS (${compare2.c1Bis}) lower than awake (${compare2.c0Bis})`);
    assert.ok(compare2.c1Sef < compare2.c0Sef - 2, `GA SEF95 (${compare2.c1Sef}) lower than awake (${compare2.c0Sef})`);

    // Cap enforcement: pin #3 and #4 succeed, #5 blocked (capture button disabled)
    await page.click('#pinCaptureBtn');
    await page.click('#pinCaptureBtn');
    await raf(page);
    assert.equal(await page.locator('.pin-card').count(), 4);
    assert.ok(await page.locator('#pinCaptureBtn').isDisabled(), 'Pin current disabled at cap of 4');
    await page.click('#pinEpochBtn');
    await raf(page);
    assert.equal(await page.locator('.pin-card').count(), 4, 'cap stays at 4');
    assert.match(await page.textContent('#pinStatusMsg'), /Limit of 4/i);

    // Collapse tray -> tray hides, Compare (4) toggle appears; clicking Compare reopens without adding a 5th pin
    await page.click('#pinCollapseBtn');
    await raf(page);
    assert.ok(await page.locator('#pinTray').isHidden(), 'tray collapsed');
    assert.equal(await page.locator('#monitor').getAttribute('data-pin'), null);
    assert.ok(await page.locator('#pinTrayToggle').isVisible(), 'Compare reopen button shown while collapsed with pins');
    assert.equal(await page.textContent('#pinToggleBadge'), '4');

    await page.click('#pinTrayToggle');
    await raf(page);
    assert.ok(await page.locator('#pinTray').isVisible(), 'tray reopened');
    assert.equal(await page.locator('.pin-card').count(), 4, 'reopen keeps existing 4 pins');

    // Remove one pin -> count drops to 3 and Pin current re-enables
    await page.locator('.pin-card .pin-remove').first().click();
    await raf(page);
    assert.equal(await page.locator('.pin-card').count(), 3);
    assert.ok(await page.locator('#pinCaptureBtn').isEnabled(), 'Pin current re-enabled below cap');

    // Clear all -> count 0, tray auto-collapses, Compare button hides
    await page.click('#pinClearBtn');
    await raf(page);
    assert.equal(await page.evaluate(() => pinCompare.count()), 0);
    assert.ok(await page.locator('#pinTray').isHidden(), 'tray collapses on Clear all');
    assert.ok(await page.locator('#pinTrayToggle').isHidden(), 'Compare button hides when empty');

    await ctx.close();
  }

  // 2. Blind-mode BIS masking on /workshop/ (blinded by default) & Reveal/Mask transitions
  {
    const { ctx, page } = await openPage('/eeg/workshop/', 1366, 1024);

    // Advance to GA while blinded
    await page.evaluate(() => {
      pumpSet({ target: 3.5 });
      tlRun(240);
      paused = true;
      dirty = true;
    });
    await raf(page);

    assert.equal(await page.evaluate(() => masked()), true, '/workshop/ starts blinded');
    await page.click('#pinEpochBtn');
    await page.waitForSelector('#pinTray:not([hidden])');
    await raf(page);

    const blindPin = await page.evaluate(() => {
      const snap = pinCompare.list()[0];
      const card = document.querySelector('.pin-card');
      const bisEl = card.querySelector('[data-metric="bis"]');
      return {
        snapBis: snap.bis,
        snapBisMasked: snap.bisMasked,
        bisText: bisEl.querySelector('.pin-m-val').textContent,
        bisState: bisEl.dataset.bisState,
        sefText: card.querySelector('[data-metric="sef95"] .pin-m-val').textContent,
        cardHtml: card.outerHTML,
        actualLiveBis: Math.round(COLS[COLS.length - 1].bis),
      };
    });
    assert.equal(blindPin.snapBis, null, 'blinded pin never stores numeric BIS');
    assert.equal(blindPin.snapBisMasked, true);
    assert.equal(blindPin.bisText, '••', 'blinded pin displays mask');
    assert.equal(blindPin.bisState, 'masked');
    assert.match(blindPin.sefText, /^\d+\.\d Hz$/, 'SEF95 still displayed while blinded');
    assert.ok(await page.locator('#pinBlindNote').isVisible(), 'blind mode notice shown in tray footer');

    // Click Reveal -> card 1 MUST stay masked (it was pinned blinded); pinning card 2 now shows numeric BIS
    await page.click('#revealBtn');
    await raf(page);
    await page.click('#pinCaptureBtn');
    await raf(page);

    const afterReveal = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.pin-card')];
      return {
        c0Bis: cards[0].querySelector('[data-metric="bis"] .pin-m-val').textContent,
        c1Bis: cards[1].querySelector('[data-metric="bis"] .pin-m-val').textContent,
        c1State: cards[1].querySelector('[data-metric="bis"]').dataset.bisState,
      };
    });
    assert.equal(afterReveal.c0Bis, '••', 'pin captured while blinded NEVER leaks BIS after Reveal');
    assert.match(afterReveal.c1Bis, /^\d+$/, `pin captured while unblinded shows BIS (${afterReveal.c1Bis})`);
    assert.equal(afterReveal.c1State, 'shown');

    // Re-mask (click Reveal/Mask again) -> BOTH cards display masked BIS while blinded mode is active
    await page.click('#revealBtn');
    await raf(page);
    const afterReMask = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.pin-card')];
      return {
        vals: cards.map((c) => c.querySelector('[data-metric="bis"] .pin-m-val').textContent),
        datasets: cards.map((c) => c.dataset.bisMasked),
      };
    });
    assert.deepEqual(afterReMask.vals, ['••', '••'], 're-masking masks BIS across all pinned cards');
    assert.deepEqual(afterReMask.datasets, ['true', 'true'], 'card.dataset.bisMasked updates on blind toggle');

    await ctx.close();
  }

  // 3. Active scripted workshop quiz lock: clears pre-quiz pins, hides & disables trigger/tray, restores after quiz
  {
    const { ctx, page } = await openPage('/eeg/workshop/', 1280, 900);

    // Pin 2 epochs before starting quiz
    await page.click('#pinEpochBtn');
    await page.click('#pinCaptureBtn');
    await raf(page);
    assert.equal(await page.evaluate(() => pinCompare.count()), 2);
    assert.ok(await page.locator('#pinTray').isVisible());

    // Start scripted quiz case (turn on Quiz + select case)
    await page.click('#quizBtn');
    await page.selectOption('#caseChoice', 'tci');
    await page.waitForFunction(() => qz.on && qz.case === 'tci');
    await raf(page);

    // Pre-quiz pins cleared, tray hidden, trigger hidden & disabled
    assert.equal(await page.evaluate(() => pinCompare.count()), 0, 'pre-quiz pins cleared on quiz start');
    assert.ok(await page.locator('#pinTray').isHidden(), 'tray hidden during active quiz');
    assert.ok(await page.locator('#pinEpochBtn').isHidden(), 'Pin epoch button hidden during active quiz');
    assert.ok(await page.locator('#pinEpochBtn').isDisabled(), 'Pin epoch button disabled during active quiz');

    // Programmatic pin attempt during active quiz is rejected
    const blocked = await page.evaluate(() => pinCompare.pin());
    assert.equal(blocked, null, 'programmatic pin blocked during active quiz');
    assert.equal(await page.evaluate(() => pinCompare.count()), 0);

    // Reach checkpoint 1 -> still hidden/disabled both during question and reveal
    await page.evaluate(() => {
      tlRun(Math.max(0, story.t0 + 350 - simT));
      dirty = true;
    });
    await page.waitForSelector('#quizCard:not([hidden]) #quizCheck');
    await raf(page);
    assert.ok(await page.locator('#pinEpochBtn').isHidden() && (await page.locator('#pinEpochBtn').isDisabled()), 'locked at quiz checkpoint');

    await page.click('#quizCheck');
    await raf(page);
    assert.ok(await page.locator('#pinEpochBtn').isHidden() && (await page.locator('#pinEpochBtn').isDisabled()), 'still locked during checkpoint reveal');

    // Continue and exit quiz -> Pin epoch button returns cleanly
    await page.click('#quizNext');
    await raf(page);
    await page.click('#quizBtn');
    await page.waitForFunction(() => !qz.on && !qz.case);
    await raf(page);
    assert.ok(await page.locator('#pinEpochBtn').isVisible() && (await page.locator('#pinEpochBtn').isEnabled()), 'Pin epoch button restored after quiz ends');

    await ctx.close();
  }

  // 4. Responsive layouts, touch targets (>=44px), and zero horizontal overflow (320px-1366px) on / and /workshop/
  for (const [urlPath, width, height, touch, expectSideBySide] of [
    ['/eeg/', 320, 640, true, false],
    ['/eeg/', 375, 812, true, false],
    ['/eeg/', 844, 390, true, true],
    ['/eeg/', 820, 1180, true, true],
    ['/eeg/', 1180, 820, true, true],
    ['/eeg/workshop/', 375, 812, true, false],
    ['/eeg/workshop/', 820, 1180, true, true],
    ['/eeg/workshop/', 1180, 820, true, true],
  ]) {
    const { ctx, page } = await openPage(urlPath, width, height, touch);
    await page.click('#pinEpochBtn');
    await page.click('#pinCaptureBtn');
    await raf(page);

    const geom = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.pin-card')];
      const r0 = cards[0].getBoundingClientRect();
      const r1 = cards[1].getBoundingClientRect();
      const adv = document.getElementById('advWrap').getBoundingClientRect();
      const tray = document.getElementById('pinTray').getBoundingClientRect();
      const smallBtns = [...document.querySelectorAll('#pinEpochBtn, #pinTray button')].filter((b) => {
        if (!b.getClientRects().length || getComputedStyle(b).visibility === 'hidden') return false;
        const r = b.getBoundingClientRect();
        return r.height < 43.5 || r.width < 43.5;
      }).map((b) => `${b.id || b.className}:${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)}`);
      return {
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        scrollW: document.documentElement.scrollWidth,
        innerW: innerWidth,
        sideBySide: Math.abs(r0.top - r1.top) < 4 && r1.left >= r0.right - 1,
        stacked: r1.top >= r0.bottom - 1 && Math.abs(r0.left - r1.left) < 4,
        outsideBezel: tray.top >= adv.bottom - 1,
        smallBtns,
      };
    });

    const tag = `${urlPath} ${width}x${height}`;
    assert.equal(geom.overflow, false, `${tag}: zero horizontal overflow (${geom.scrollW} <= ${geom.innerW})`);
    assert.ok(geom.outsideBezel, `${tag}: tray strictly outside monitor bezel`);
    if (expectSideBySide) assert.ok(geom.sideBySide, `${tag}: 2 pinned cards side-by-side`);
    else assert.ok(geom.stacked, `${tag}: 2 pinned cards stacked cleanly on phone`);
    assert.deepEqual(geom.smallBtns, [], `${tag}: all pin controls >= 44px`);

    await ctx.close();
  }

  // 4b. Zero horizontal overflow at iPad portrait & tablet widths (744, 768, 810, 834, 900) in default, open, and collapsed-with-pins states
  for (const urlPath of ['/eeg/', '/eeg/workshop/']) {
    const { ctx, page } = await openPage(urlPath, 1366, 1024);
    const sweepWidths = [700, 744, 768, 780, 800, 810, 834, 900];

    // Default state (collapsed & empty)
    for (const width of sweepWidths) {
      await page.setViewportSize({ width, height: 1024 });
      await raf(page);
      const ov = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        innerW: innerWidth,
      }));
      assert.ok(ov.scrollW <= ov.innerW + 1, `${urlPath} default ${width}x1024: zero horizontal overflow (${ov.scrollW} <= ${ov.innerW})`);
    }

    // Tray open with 2 pins
    await page.setViewportSize({ width: 1366, height: 1024 });
    await raf(page);
    await page.click('#pinEpochBtn');
    await page.click('#pinCaptureBtn');
    await raf(page);
    for (const width of sweepWidths) {
      await page.setViewportSize({ width, height: 1024 });
      await raf(page);
      const ov = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        innerW: innerWidth,
      }));
      assert.ok(ov.scrollW <= ov.innerW + 1, `${urlPath} open ${width}x1024: zero horizontal overflow (${ov.scrollW} <= ${ov.innerW})`);
    }

    // Tray collapsed with 2 pins (Compare reopen button visible)
    await page.setViewportSize({ width: 1366, height: 1024 });
    await raf(page);
    await page.click('#pinCollapseBtn');
    await raf(page);
    assert.ok(await page.locator('#pinTrayToggle').isVisible(), `${urlPath}: Compare reopen button visible while collapsed with pins`);
    for (const width of sweepWidths) {
      await page.setViewportSize({ width, height: 1024 });
      await raf(page);
      const ov = await page.evaluate(() => {
        const btns = [document.getElementById('pinEpochBtn'), document.getElementById('pinTrayToggle')].filter(
          (b) => b && !b.hidden && b.getClientRects().length
        );
        const small = btns.filter((b) => {
          const r = b.getBoundingClientRect();
          return r.width < 43.5 || r.height < 43.5;
        });
        return {
          scrollW: document.documentElement.scrollWidth,
          innerW: innerWidth,
          smallCount: small.length,
        };
      });
      assert.ok(ov.scrollW <= ov.innerW + 1, `${urlPath} collapsed-with-pins ${width}x1024: zero horizontal overflow (${ov.scrollW} <= ${ov.innerW})`);
      assert.equal(ov.smallCount, 0, `${urlPath} collapsed-with-pins ${width}x1024: toolbar buttons >= 44px`);
    }

    await ctx.close();
  }

  // 4c. Default single-row toolbar and baseline .screens parity across 652-740px (incl. 667x375 phone landscape) on / and /workshop/,
  //     plus /workshop/ landscape-iPad widths (1112-1210px), and / blinded + collapsed-with-pins at 1101-1180px
  {
    const measureToolbarAndScreens = async (page) =>
      page.evaluate(() => {
        const tb = document.querySelector('#monitor .demo-toolbar');
        const items = [...tb.children].filter((el) => {
          if (el.classList.contains('sr-only')) return false;
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.position === 'absolute') return false;
          const r = el.getBoundingClientRect();
          return r.width > 2 && r.height > 2;
        });
        const rowCenters = [];
        for (const el of items) {
          const r = el.getBoundingClientRect();
          const cy = (r.top + r.bottom) / 2;
          if (!rowCenters.some((c) => Math.abs(c - cy) < 16)) rowCenters.push(cy);
        }
        const smallBtns = [...tb.querySelectorAll('button')]
          .filter((b) => b.getClientRects().length > 0 && getComputedStyle(b).display !== 'none')
          .filter((b) => {
            const r = b.getBoundingClientRect();
            return r.width < 43.5 || r.height < 43.5;
          })
          .map((b) => b.id || b.className);
        const tbr = tb.getBoundingClientRect();
        const scr = document.querySelector('#monitor .screens').getBoundingClientRect();
        const fs = document.getElementById('fullScreen')?.getBoundingClientRect();
        return {
          rows: rowCenters.length,
          tbHeight: tbr.height,
          tbWidth: tbr.width,
          scr: { top: scr.top, left: scr.left, width: scr.width, height: scr.height },
          fsRight: fs ? fs.right : 0,
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
          scrollW: document.documentElement.scrollWidth,
          innerW: innerWidth,
          smallBtns,
        };
      });

    const measureNoPinBaseline = async (urlPath, width, height, touch = false) => {
      const baseCtx = await browser.newContext({
        viewport: { width, height },
        hasTouch: touch,
        isMobile: touch && width <= 844,
      });
      const basePage = await baseCtx.newPage();
      await basePage.route('**/pin-compare.*', (route) =>
        route.fulfill({ status: 200, contentType: route.request().url().endsWith('.css') ? 'text/css' : 'text/javascript', body: '' })
      );
      await basePage.goto(BASE + urlPath);
      await basePage.waitForFunction(() => typeof TL !== 'undefined' && TL.t0 !== null && COLS.length > 10 && typeof ADV !== 'undefined' && ADV.built);
      await raf(basePage);
      const baseGeom = await measureToolbarAndScreens(basePage);
      await baseCtx.close();
      return baseGeom;
    };

    // Phone landscape (667x375 isMobile+touch) & narrow tablet widths (652-740px) on BOTH / and /workshop/
    const narrowSingleRow = [
      ['/eeg/', 667, 375, true],
      ['/eeg/', 652, 800, false],
      ['/eeg/', 668, 800, false],
      ['/eeg/', 700, 800, false],
      ['/eeg/', 732, 800, false],
      ['/eeg/', 740, 800, false],
      ['/eeg/workshop/', 667, 375, true],
      ['/eeg/workshop/', 652, 800, false],
      ['/eeg/workshop/', 668, 800, false],
      ['/eeg/workshop/', 700, 800, false],
      ['/eeg/workshop/', 732, 800, false],
      ['/eeg/workshop/', 740, 800, false],
    ];
    for (const [urlPath, width, height, touch] of narrowSingleRow) {
      const baseGeom = await measureNoPinBaseline(urlPath, width, height, touch);
      const { ctx, page } = await openPage(urlPath, width, height, touch);
      const actualGeom = await measureToolbarAndScreens(page);
      const tag = `${urlPath} ${width}x${height}${touch ? ' (touch)' : ''}`;

      assert.equal(actualGeom.rows, 1, `${tag}: default toolbar stays strictly single-row (got ${actualGeom.rows} rows, tbH=${Math.round(actualGeom.tbHeight)})`);
      assert.ok(actualGeom.tbHeight <= 54, `${tag}: single-row toolbar height <= 54px (got ${Math.round(actualGeom.tbHeight)}px)`);
      assert.equal(actualGeom.overflow, false, `${tag}: zero horizontal overflow (${actualGeom.scrollW} <= ${actualGeom.innerW})`);
      assert.deepEqual(actualGeom.smallBtns, [], `${tag}: all toolbar buttons >= 44px`);
      assert.ok(
        Math.abs(actualGeom.scr.top - baseGeom.scr.top) <= 2,
        `${tag}: .screens top matches baseline (${Math.round(actualGeom.scr.top)} vs ${Math.round(baseGeom.scr.top)})`
      );
      assert.ok(
        Math.abs(actualGeom.scr.height - baseGeom.scr.height) <= 2,
        `${tag}: .screens height matches baseline (${Math.round(actualGeom.scr.height)} vs ${Math.round(baseGeom.scr.height)})`
      );
      assert.ok(
        Math.abs(actualGeom.scr.width - baseGeom.scr.width) <= 2,
        `${tag}: .screens width matches baseline (${Math.round(actualGeom.scr.width)} vs ${Math.round(baseGeom.scr.width)})`
      );
      await ctx.close();
    }

    // Workshop landscape-iPad widths (1112, 1133, 1180, 1194, 1210)
    const ipadLandscape = [
      [1112, 834],
      [1133, 744],
      [1180, 820],
      [1194, 834],
      [1210, 834],
    ];
    for (const [width, height] of ipadLandscape) {
      const baseGeom = await measureNoPinBaseline('/eeg/workshop/', width, height, false);
      const { ctx, page } = await openPage('/eeg/workshop/', width, height, false);
      const actualGeom = await measureToolbarAndScreens(page);
      const tag = `/eeg/workshop/ ${width}x${height}`;

      assert.equal(actualGeom.rows, 1, `${tag}: default toolbar stays strictly single-row (got ${actualGeom.rows} rows, tbH=${Math.round(actualGeom.tbHeight)})`);
      assert.ok(actualGeom.tbHeight <= 54, `${tag}: single-row toolbar height <= 54px (got ${Math.round(actualGeom.tbHeight)}px)`);
      assert.equal(actualGeom.overflow, false, `${tag}: zero horizontal overflow (${actualGeom.scrollW} <= ${actualGeom.innerW})`);
      assert.deepEqual(actualGeom.smallBtns, [], `${tag}: all toolbar buttons >= 44px`);
      assert.ok(
        Math.abs(actualGeom.scr.top - baseGeom.scr.top) <= 2,
        `${tag}: .screens top matches baseline (${Math.round(actualGeom.scr.top)} vs ${Math.round(baseGeom.scr.top)})`
      );
      assert.ok(
        Math.abs(actualGeom.scr.left - baseGeom.scr.left) <= 2,
        `${tag}: .screens left matches baseline (${Math.round(actualGeom.scr.left)} vs ${Math.round(baseGeom.scr.left)})`
      );
      assert.ok(
        Math.abs(actualGeom.scr.width - baseGeom.scr.width) <= 2,
        `${tag}: .screens width matches baseline (${Math.round(actualGeom.scr.width)} vs ${Math.round(baseGeom.scr.width)})`
      );
      assert.ok(
        Math.abs(actualGeom.scr.height - baseGeom.scr.height) <= 2,
        `${tag}: .screens height matches baseline (${Math.round(actualGeom.scr.height)} vs ${Math.round(baseGeom.scr.height)})`
      );

      // Collapsed-with-pins state (Compare badge visible) also keeps zero overflow and >= 44px buttons
      await page.click('#pinEpochBtn');
      await raf(page);
      await page.click('#pinCollapseBtn');
      await raf(page);
      const collapsedGeom = await measureToolbarAndScreens(page);
      assert.equal(collapsedGeom.overflow, false, `${tag} collapsed-with-pins: zero horizontal overflow (${collapsedGeom.scrollW} <= ${collapsedGeom.innerW})`);
      assert.deepEqual(collapsedGeom.smallBtns, [], `${tag} collapsed-with-pins: all toolbar buttons >= 44px`);

      await ctx.close();
    }

    // Main page (/) blinded + collapsed-with-pins (Blind -> Pin epoch -> Collapse) across 1101-1279px: zero overflow & Fullscreen right edge <= viewport
    for (const [width, height] of [
      [1101, 800],
      [1112, 834],
      [1133, 744],
      [1180, 820],
      [1279, 820],
    ]) {
      const { ctx, page } = await openPage('/eeg/', width, height, false);
      await page.click('#blindBtn');
      await raf(page);
      await page.click('#pinEpochBtn');
      await page.waitForSelector('#pinTray:not([hidden])');
      await raf(page);
      await page.click('#pinCollapseBtn');
      await raf(page);
      assert.ok(await page.locator('#revealBtn').isVisible(), `/eeg/ ${width}x${height}: Reveal button visible when blinded`);
      assert.ok(await page.locator('#pinTrayToggle').isVisible(), `/eeg/ ${width}x${height}: Compare button visible when collapsed with pins`);
      const geom = await measureToolbarAndScreens(page);
      const tag = `/eeg/ ${width}x${height} blinded+collapsed`;
      assert.ok(geom.scrollW <= geom.innerW, `${tag}: documentElement.scrollWidth (${geom.scrollW}) <= innerWidth (${geom.innerW})`);
      assert.ok(geom.fsRight <= geom.innerW, `${tag}: Fullscreen button right edge (${Math.round(geom.fsRight)}) <= viewport (${geom.innerW})`);
      assert.deepEqual(geom.smallBtns, [], `${tag}: all toolbar buttons >= 44px`);
      await ctx.close();
    }
  }

  // 5. BIS Advance Case Review: pinning omits raw EEG with clear label rather than mixing live EEG with historical DSA/metrics
  {
    const { ctx, page } = await openPage('/eeg/', 1366, 1024);
    await page.evaluate(() => {
      // Run Propofol GA for 180 s
      depth = 0.57;
      $('depth').value = 57;
      applyTarget();
      snapAll();
      step(180 * FS);
      stepR(180 * FS);
      simT += 180;
      const gaTime = simT - 30;
      // Advance to isoelectric (live BIS 0, SR 100%, flat EEG) for 120 s
      depth = 1.0;
      $('depth').value = 100;
      applyTarget();
      snapAll();
      step(120 * FS);
      stepR(120 * FS);
      simT += 120;
      paused = true;
      dirty = true;
      // Enter Case Review and place cursor back on the GA epoch
      advReviewOpen();
      ADV.review.t = gaTime;
      ADV.full = true;
      advNumerics();
      advReviewTip();
    });
    await raf(page);
    await page.click('#pinEpochBtn');
    await raf(page);

    const rv = await page.evaluate(() => {
      const snap = pinCompare.list()[0];
      const card = document.querySelector('.pin-card');
      const liveCol = COLS[COLS.length - 1];
      return {
        liveBis: Math.round(liveCol.bis),
        liveSr: Math.round(liveCol.bsr),
        reviewMode: snap.reviewMode,
        eegLen: snap.eeg.length,
        dsaLen: snap.dsa.length,
        cardReview: card.dataset.review,
        hasReviewChip: !!card.querySelector('.pin-chip-source'),
        hasEegCanvas: !!card.querySelector('.pin-eeg-cv'),
        unavailableMsg: card.querySelector('.pin-eeg-unavailable')?.textContent || '',
        cardBis: parseInt(card.querySelector('[data-metric="bis"] .pin-m-val').textContent, 10),
        cardSr: card.querySelector('[data-metric="sr"] .pin-m-val').textContent,
      };
    });

    assert.equal(rv.liveBis, 0, 'live simulator state is isoelectric (BIS 0)');
    assert.ok(rv.liveSr >= 90, `live simulator state is suppressed (SR ${rv.liveSr}%)`);
    assert.equal(rv.reviewMode, true, 'snapshot marked as Case Review');
    assert.equal(rv.eegLen, 0, 'Case Review pin stores zero live EEG samples');
    assert.ok(rv.dsaLen > 30, 'Case Review pin preserves historical DSA strip');
    assert.equal(rv.cardReview, 'true');
    assert.equal(rv.hasReviewChip, true, 'Case Review chip displayed on card');
    assert.equal(rv.hasEegCanvas, false, 'raw EEG canvas omitted in Case Review');
    assert.match(rv.unavailableMsg, /Raw EEG not stored in review/i, 'explicit label explains why raw EEG is omitted');
    assert.ok(rv.cardBis > 25 && rv.cardBis < 75, `Card BIS (${rv.cardBis}) reflects GA review cursor, not live isoelectric`);
    assert.equal(rv.cardSr, '0%', 'Card SR reflects GA review cursor (0%), not live 100%');

    await ctx.close();
  }

  // 6. SedLine desktop layout, monitor-specific PSi / EMG % metrics, and blind masking
  {
    const { ctx, page } = await openPage('/eeg/', 1366, 1024);
    await page.selectOption('#monitorChoice', 'sedline');
    await raf(page);
    await page.evaluate(() => {
      depth = 0.57;
      $('depth').value = 57;
      applyTarget();
      snapAll();
      step(90 * FS);
      stepR(90 * FS);
      simT += 90;
      paused = true;
      dirty = true;
      sedTick(true);
    });
    await raf(page);
    await page.click('#pinEpochBtn');
    await raf(page);

    const sedInfo = await page.evaluate(() => {
      const s = document.getElementById('sedWrap').getBoundingClientRect();
      const t = document.getElementById('pinTray').getBoundingClientRect();
      const N = sedNums();
      const snap = pinCompare.list()[0];
      const card = document.querySelector('.pin-card');
      const psiCell = card.querySelector('[data-metric="psi"]');
      const emgCell = card.querySelector('[data-metric="emg"]');
      const srCell = card.querySelector('[data-metric="sr"]');
      return {
        below: t.top >= s.bottom - 1,
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        snapSkin: snap.skin,
        snapBis: snap.bis,
        snapPsi: snap.psi,
        cardSkin: card.dataset.skin,
        skinChip: card.querySelector('.pin-chip-skin')?.textContent || '',
        hasBisCell: !!card.querySelector('[data-metric="bis"]'),
        psiLabel: psiCell?.querySelector('dt')?.textContent || '',
        psiVal: psiCell?.querySelector('dd')?.textContent || '',
        emgVal: emgCell?.querySelector('dd')?.textContent || '',
        srVal: srCell?.querySelector('dd')?.textContent || '',
        facePsi: sedFmt('psi', N),
        faceEmg: sedFmt('emg', N),
        faceSr: sedFmt('sr', N),
      };
    });

    assert.ok(sedInfo.below, 'SedLine desktop: pin tray sits below portrait monitor bezel');
    assert.equal(sedInfo.overflow, false, 'SedLine desktop: zero horizontal overflow');
    assert.equal(sedInfo.snapSkin, 'sedline');
    assert.equal(sedInfo.snapBis, null, 'SedLine pin never stores BIS');
    assert.equal(sedInfo.cardSkin, 'sedline');
    assert.equal(sedInfo.skinChip, 'SedLine', 'SedLine monitor badge shown on card');
    assert.equal(sedInfo.hasBisCell, false, 'SedLine card does not label index as BIS');
    assert.equal(sedInfo.psiLabel, 'PSi', 'SedLine card labels index as PSi');
    assert.equal(sedInfo.psiVal, sedInfo.facePsi, `SedLine card PSi (${sedInfo.psiVal}) matches monitor face (${sedInfo.facePsi})`);
    assert.equal(sedInfo.emgVal, sedInfo.faceEmg + '%', `SedLine card EMG (${sedInfo.emgVal}) matches face in % (${sedInfo.faceEmg}%)`);
    assert.equal(sedInfo.srVal, sedInfo.faceSr + '%', `SedLine card SR (${sedInfo.srVal}) matches face (${sedInfo.faceSr}%)`);

    // Blind mode on SedLine masks PSi on existing card and strips PSi at capture on new blinded card
    await page.click('#blindBtn');
    await raf(page);
    await page.click('#pinCaptureBtn');
    await raf(page);

    const sedBlind = await page.evaluate(() => {
      const snaps = pinCompare.list();
      const cards = [...document.querySelectorAll('.pin-card')];
      return {
        c0Val: cards[0].querySelector('[data-metric="psi"] .pin-m-val').textContent,
        c0Masked: cards[0].dataset.bisMasked,
        c1SnapPsi: snaps[1].psi,
        c1Val: cards[1].querySelector('[data-metric="psi"] .pin-m-val').textContent,
      };
    });
    assert.equal(sedBlind.c0Val, '••', 'existing SedLine pin masks PSi when blinded');
    assert.equal(sedBlind.c0Masked, 'true', 'card.dataset.bisMasked updates to true on SedLine blind toggle');
    assert.equal(sedBlind.c1SnapPsi, null, 'blinded SedLine pin strips PSi at capture');
    assert.equal(sedBlind.c1Val, '••', 'blinded SedLine pin renders masked PSi');

    // Reveal restores card 1 PSi, while card 2 (captured blinded) stays permanently masked
    await page.click('#revealBtn');
    await raf(page);
    const sedReveal = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.pin-card')];
      return {
        c0Val: cards[0].querySelector('[data-metric="psi"] .pin-m-val').textContent,
        c0Masked: cards[0].dataset.bisMasked,
        c1Val: cards[1].querySelector('[data-metric="psi"] .pin-m-val').textContent,
      };
    });
    assert.equal(sedReveal.c0Val, sedInfo.facePsi, 'unblinded SedLine pin restores PSi on Reveal');
    assert.equal(sedReveal.c0Masked, 'false');
    assert.equal(sedReveal.c1Val, '••', 'blinded SedLine pin never leaks PSi after Reveal');

    await ctx.close();
  }

  assert.deepEqual(externalRequests, [], `zero external network requests: ${externalRequests.join(', ')}`);
  assert.deepEqual(errors, [], `zero page errors: ${errors.join('; ')}`);
  console.log('PASS pin-compare E2E: default collapsed, static snapshots, cap=4, remove/clear/collapse, blind BIS/PSi masking, quiz lock, Case Review EEG omission, SedLine PSi/EMG%, 652-740px & 667x375 single-row baseline .screens match (/ & /workshop/), workshop landscape-iPad 1112-1210px, / blinded+collapsed 1101-1279px zero overflow, responsive 320-1366px, zero external requests');
} finally {
  await browser.close();
}

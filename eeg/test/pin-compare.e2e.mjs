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
      return cards.map((c) => c.querySelector('[data-metric="bis"] .pin-m-val').textContent);
    });
    assert.deepEqual(afterReMask, ['••', '••'], 're-masking masks BIS across all pinned cards');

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

  // 5. SedLine desktop layout: tray sits cleanly below the full-height portrait monitor without overlapping
  {
    const { ctx, page } = await openPage('/eeg/', 1366, 1024);
    await page.selectOption('#monitorChoice', 'sedline');
    await raf(page);
    await page.click('#pinEpochBtn');
    await page.click('#pinCaptureBtn');
    await raf(page);
    const sedGeom = await page.evaluate(() => {
      const s = document.getElementById('sedWrap').getBoundingClientRect();
      const t = document.getElementById('pinTray').getBoundingClientRect();
      return {
        below: t.top >= s.bottom - 1,
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
      };
    });
    assert.ok(sedGeom.below, 'SedLine desktop: pin tray sits below portrait monitor bezel');
    assert.equal(sedGeom.overflow, false, 'SedLine desktop: zero horizontal overflow');
    await ctx.close();
  }

  assert.deepEqual(externalRequests, [], `zero external network requests: ${externalRequests.join(', ')}`);
  assert.deepEqual(errors, [], `zero page errors: ${errors.join('; ')}`);
  console.log('PASS pin-compare E2E: default collapsed, static snapshots, cap=4, remove/clear/collapse, blind BIS masking, quiz lock, responsive 320-1366px, SedLine, zero external requests');
} finally {
  await browser.close();
}

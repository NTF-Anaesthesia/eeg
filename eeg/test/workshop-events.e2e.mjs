// Workshop 'Events & artefacts' collapsible drawer (/workshop/):
// Verifies collapsed-by-default disclosure, expand/collapse, EEG effects for Laryngoscopy/noxious stimulation,
// EMG artefact, Diathermy interference, and Burst-suppression bolus during free exploration, automatic quiz-lock
// disabling (including forced clicks and synthetic DOM events), and clean layout + 44 px touch targets on
// phone (375x812, 844x390), iPad (820x1180, 1180x820), and desktop (1366x1024).
// Run with a static server in the repo root: PORT=8080 node eeg/test/workshop-events.e2e.mjs
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright/index.mjs');
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const URL0 = `http://localhost:${process.env.PORT || 8080}/eeg/workshop/`;
const errors = [];

async function open(q = '', w = 1366, h = 1024, touch = false) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch && Math.min(w, h) < 500 });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${w}x${h} ${q}: ${e.message}`));
  await page.goto(URL0 + q);
  await page.waitForFunction(() => typeof TL !== 'undefined' && TL.t0 !== null && COLS.length > 10 && ADV.built && typeof qz !== 'undefined' && !!$('wsEvents'));
  return { ctx, page };
}

const meanCols = (page, secs = 20) => page.evaluate(n => {
  const cs = COLS.slice(-n);
  const avg = fn => cs.reduce((a, c) => a + fn(c), 0) / cs.length;
  return {
    bis: avg(c => c.bis ?? 0),
    emg: avg(c => c.emg),
    sef: avg(c => c.sef ?? 0),
    sqi: avg(c => c.sqi),
    maxBsr: Math.max(...cs.map(c => c.bsr)),
    minBis: Math.min(...cs.map(c => c.bis ?? 99)),
    artCount: cs.filter(c => c.art).length,
  };
}, secs);

const box = (page, sel) => page.locator(sel).first().evaluate(el => {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, r: r.right, b: r.bottom, w: r.width, h: r.height };
});
const overlap = (a, b) => !(a.x >= b.r - 1 || a.r <= b.x + 1 || a.y >= b.b - 1 || a.b <= b.y + 1);

try {
  // 1. Default collapsed state, expand/collapse, and EEG effects in free exploration
  {
    const { ctx, page } = await open('?blind=0', 1366, 1024, false);
    assert.equal(await page.evaluate(() => $('wsEvents').open), false, 'Events & artefacts drawer is collapsed by default');
    assert.equal(await page.locator('#wsEvStim').isVisible(), false, 'drawer controls hidden while collapsed');

    // Expand
    await page.locator('#wsEventsSummary').click();
    assert.equal(await page.evaluate(() => $('wsEvents').open), true, 'drawer expands on click');
    for (const id of ['#wsEvStim', '#wsEvBolus', '#wsEvEmg', '#wsEvDia']) {
      assert.ok(await page.locator(id).isVisible(), `${id} visible when expanded`);
      assert.ok(await page.locator(id).isEnabled(), `${id} enabled during free exploration`);
      assert.equal(await page.locator(id).getAttribute('aria-pressed'), 'false', `${id} starts unpressed`);
    }

    // Collapse and re-expand
    await page.locator('#wsEventsSummary').click();
    assert.equal(await page.evaluate(() => $('wsEvents').open), false, 'drawer collapses on second click');
    await page.locator('#wsEventsSummary').click();
    assert.equal(await page.evaluate(() => $('wsEvents').open), true, 'drawer re-expands');

    // Bring patient to steady GA maintenance via Induce (Ce 6 for 150 s, then settles at Ce 3.5 by ~340 s)
    await page.locator('#induceBtn').click();
    await page.evaluate(() => { paused = true; tlRun(340); dirty = true; });
    const base = await meanCols(page, 20);
    assert.ok(base.bis > 30 && base.bis < 60, `steady GA baseline BIS (${base.bis.toFixed(1)})`);
    assert.ok(base.sqi > 90, `clean baseline SQI (${base.sqi.toFixed(1)})`);

    // 1a. EMG artefact: raises EMG dB and BIS, toggles off cleanly
    await page.locator('#wsEvEmg').click();
    assert.equal(await page.locator('#wsEvEmg').getAttribute('aria-pressed'), 'true', 'EMG button pressed');
    assert.equal(await page.evaluate(() => mods.emg), true, 'mods.emg enabled');
    assert.equal((await page.textContent('#wsEventsStatus')).trim(), '1 active', 'summary badge shows 1 active');
    await page.evaluate(() => { paused = true; tlRun(45); dirty = true; });
    const withEmg = await meanCols(page, 20);
    assert.ok(withEmg.emg >= base.emg + 10, `EMG artefact raises EMG (${base.emg.toFixed(1)} -> ${withEmg.emg.toFixed(1)} dB)`);
    assert.ok(withEmg.bis >= base.bis + 5, `EMG artefact raises BIS (${base.bis.toFixed(1)} -> ${withEmg.bis.toFixed(1)})`);
    await page.locator('#wsEvEmg').click();
    assert.equal(await page.locator('#wsEvEmg').getAttribute('aria-pressed'), 'false', 'EMG button toggles off');
    assert.equal(await page.evaluate(() => mods.emg), false, 'mods.emg disabled');
    await page.evaluate(() => { paused = true; tlRun(45); dirty = true; });
    const postEmg = await meanCols(page, 20);
    assert.ok(postEmg.emg <= base.emg + 5, `EMG recovers after turning off (${postEmg.emg.toFixed(1)} dB)`);

    // 1b. Laryngoscopy / noxious stimulus: drawer-owned beta arousal + EMG rise, clean interaction with Alpha dropout
    await page.locator('#wsEvStim').click();
    assert.equal(await page.locator('#wsEvStim').getAttribute('aria-pressed'), 'true', 'Laryngoscopy button pressed');
    assert.equal(await page.evaluate(() => eng.stT > 0 && eng.stK === 'beta' && eng.stSrc === 'wsDrawer'), true, 'engine stimulus active as drawer-owned beta arousal');
    assert.equal(await page.locator('#wsAlpha').getAttribute('aria-pressed'), 'false', 'Alpha dropout stays unpressed during laryngoscopy');
    assert.ok(await page.locator('#wsAlpha').isDisabled(), 'Alpha dropout disabled while drawer laryngoscopy is running');
    await page.evaluate(() => { paused = true; tlRun(45); dirty = true; });
    const withStim = await meanCols(page, 20);
    assert.ok(withStim.emg >= postEmg.emg + 8, `laryngoscopy raises EMG (${postEmg.emg.toFixed(1)} -> ${withStim.emg.toFixed(1)} dB)`);
    assert.ok(withStim.bis >= postEmg.bis + 4 || withStim.sef >= postEmg.sef + 1.5,
      `laryngoscopy produces arousal (BIS ${postEmg.bis.toFixed(1)}->${withStim.bis.toFixed(1)}, SEF ${postEmg.sef.toFixed(1)}->${withStim.sef.toFixed(1)})`);
    await page.locator('#wsEvStim').click();
    assert.equal(await page.evaluate(() => eng.stT === 0 && eng.stSrc === ''), true, 'tapping Laryngoscopy again stops drawer-owned stimulus');
    await page.evaluate(() => { paused = true; tlRun(45); dirty = true; });

    // 1b2. Active Alpha dropout disables Laryngoscopy and cannot be replaced by forced/synthetic clicks
    await page.waitForFunction(() => !$('wsAlpha').disabled);
    await page.locator('#wsAlpha').click();
    assert.equal(await page.evaluate(() => eng.stT > 0 && eng.stK === 'alpha' && eng.stSrc === 'wsAlpha'), true, 'Alpha dropout active');
    assert.ok(await page.locator('#wsEvStim').isDisabled(), 'Laryngoscopy disabled while Alpha dropout is running');
    assert.equal(await page.locator('#wsEvStim').getAttribute('aria-pressed'), 'false', 'Laryngoscopy stays unpressed during Alpha dropout');
    assert.equal((await page.locator('#wsEvStim small').textContent()).trim(), 'Alpha dropout active', 'Laryngoscopy sublabel explains active Alpha dropout');
    await page.locator('#wsEvStim').click({ force: true, timeout: 2000 }).catch(() => {});
    await page.locator('#wsEvStim').dispatchEvent('click');
    assert.equal(await page.evaluate(() => eng.stT > 0 && eng.stK === 'alpha' && eng.stSrc === 'wsAlpha'), true,
      'forced/synthetic Laryngoscopy click cannot replace active Alpha dropout');
    await page.evaluate(() => { paused = true; tlRun(105); dirty = true; });
    await page.waitForFunction(() => !$('wsEvStim').disabled);
    assert.equal((await page.locator('#wsEvStim small').textContent()).trim(), 'Noxious stimulus', 'Laryngoscopy re-enables cleanly after Alpha dropout ends');

    // 1c. Diathermy interference: degrades SQI and produces artefact seconds, recovers on toggle off
    await page.locator('#wsEvDia').click();
    assert.equal(await page.locator('#wsEvDia').getAttribute('aria-pressed'), 'true', 'Diathermy button pressed');
    assert.equal(await page.evaluate(() => mods.diathermy), true, 'mods.diathermy enabled');
    await page.evaluate(() => { paused = true; tlRun(45); dirty = true; });
    const withDia = await meanCols(page, 30);
    assert.ok(withDia.sqi < 80 && withDia.artCount >= 3, `diathermy degrades SQI (${withDia.sqi.toFixed(1)}, art=${withDia.artCount})`);
    await page.locator('#wsEvDia').click();
    assert.equal(await page.evaluate(() => mods.diathermy), false, 'diathermy toggles off');
    await page.evaluate(() => { paused = true; tlRun(75); dirty = true; });
    const postDia = await meanCols(page, 10);
    assert.ok(postDia.sqi >= 90, `SQI recovers after diathermy off (${postDia.sqi.toFixed(1)})`);

    // 1d. Burst-suppression bolus: steps TCI target up, drives SR > 10% and low BIS, then returns to prior target
    const prevTarget = await page.evaluate(() => PUMP.target);
    assert.equal(prevTarget, 3.5, 'maintenance target is 3.5 before bolus');
    await page.locator('#wsEvBolus').click();
    assert.equal(await page.locator('#wsEvBolus').getAttribute('aria-pressed'), 'true', 'Bolus button pressed');
    assert.equal(await page.evaluate(() => PUMP.target), 7, 'bolus raises propofol Ce target to 7');
    await page.evaluate(() => { paused = true; tlRun(110); dirty = true; });
    const withBolus = await meanCols(page, 40);
    assert.ok(withBolus.maxBsr >= 10, `burst-suppression bolus raises SR (${withBolus.maxBsr.toFixed(1)}%)`);
    assert.ok(withBolus.minBis < 32, `burst-suppression bolus lowers BIS (${withBolus.minBis.toFixed(1)})`);
    await page.evaluate(() => { paused = true; tlRun(20); dirty = true; });
    assert.equal(await page.evaluate(() => PUMP.target), 3.5, 'bolus automatically returns target to prior 3.5');
    await page.waitForFunction(() => $('wsEvBolus').getAttribute('aria-pressed') === 'false');

    // 1e. Burst suppression preserves Induce's pending maintenance transition (timeout, early cancel, and overlapping window)
    await page.locator('#induceBtn').click();
    assert.equal(await page.evaluate(() => PUMP.target), 6, 'Induce sets target to 6');
    assert.equal(await page.evaluate(() => PUMP.next?.target), 3.5, 'Induce schedules maintenance step to 3.5');
    await page.locator('#wsEvBolus').click();
    assert.equal(await page.evaluate(() => PUMP.target), 7, 'bolus during Induce steps target to 7');
    await page.evaluate(() => { paused = true; tlRun(180); dirty = true; });
    assert.deepEqual(
      await page.evaluate(() => ({ target: PUMP.target, next: PUMP.next })),
      { target: 3.5, next: null },
      'Induce maintenance step to 3.5 still fires after burst-suppression bolus completes'
    );

    // Early cancel of burst suppression during Induce preserves the scheduled maintenance step
    await page.locator('#induceBtn').click();
    await page.locator('#wsEvBolus').click();
    await page.evaluate(() => { paused = true; tlRun(60); dirty = true; });
    await page.locator('#wsEvBolus').click();
    assert.equal(await page.evaluate(() => PUMP.target), 6, 'early cancel returns to Induce target 6');
    assert.equal(await page.evaluate(() => PUMP.next?.target), 3.5, 'early cancel preserves pending maintenance step to 3.5');
    await page.evaluate(() => { paused = true; tlRun(120); dirty = true; });
    assert.deepEqual(
      await page.evaluate(() => ({ target: PUMP.target, next: PUMP.next })),
      { target: 3.5, next: null },
      'preserved maintenance step fires after early cancel'
    );

    // Burst suppression triggered late in Induce (Induce timeout falls inside bolus window)
    await page.locator('#induceBtn').click();
    await page.evaluate(() => { paused = true; tlRun(60); dirty = true; });
    await page.locator('#wsEvBolus').click();
    await page.evaluate(() => { paused = true; tlRun(125); dirty = true; });
    assert.deepEqual(
      await page.evaluate(() => ({ target: PUMP.target, next: PUMP.next })),
      { target: 3.5, next: null },
      'overlapping bolus timeout settles at Induce maintenance target 3.5'
    );

    // 1f. Burst suppression restores actual prior targets >= 6.5 on both cancellation and timeout
    for (const startTgt of [7, 6.5]) {
      await page.locator('#pTgt').fill(String(startTgt));
      assert.equal(await page.evaluate(() => PUMP.target), startTgt, `manual target set to ${startTgt}`);
      // Cancellation
      await page.locator('#wsEvBolus').click();
      assert.equal(await page.evaluate(() => PUMP.target), 8, `bolus from ${startTgt} raises target to 8`);
      await page.locator('#wsEvBolus').click();
      assert.equal(await page.evaluate(() => PUMP.target), startTgt, `stopping bolus restores prior target ${startTgt}`);
      assert.equal(await page.evaluate(() => PUMP.next), null, 'no leftover scheduled transition after cancel');
      // Timeout
      await page.locator('#wsEvBolus').click();
      assert.equal(await page.evaluate(() => PUMP.target), 8, `second bolus from ${startTgt} raises target to 8`);
      await page.evaluate(() => { paused = true; tlRun(125); dirty = true; });
      assert.equal(await page.evaluate(() => PUMP.target), startTgt, `bolus timeout restores prior target ${startTgt}`);
      assert.equal(await page.evaluate(() => PUMP.next), null, 'no leftover scheduled transition after timeout');
    }

    // 1g. EMG artefact toggle keeps forced neuromuscular block (nmbMode='on') intact
    await page.evaluate(() => { setNmb('on'); });
    await page.locator('#wsEvEmg').click();
    assert.equal(await page.evaluate(() => mods.emg), true, 'EMG toggle enables mods.emg');
    assert.equal(await page.evaluate(() => mods.nmbMode), 'on', 'EMG toggle preserves forced neuromuscular block');
    assert.match(await page.textContent('#storyCap'), /neuromuscular block/i, 'caption notes active neuromuscular block');
    await page.locator('#wsEvEmg').click();
    assert.equal(await page.evaluate(() => mods.emg), false, 'EMG toggle disables mods.emg');
    assert.equal(await page.evaluate(() => mods.nmbMode), 'on', 'clearing EMG leaves forced neuromuscular block intact');
    await page.evaluate(() => { setNmb('off'); });

    // 1h. Burst suppression in Cp mode from an awake patient (Schnider and slower-ke0 Marsh) + early cancel
    await page.locator('#pReset').click();
    await page.locator('#pModeSeg button[data-m="Cp"]').click();
    assert.deepEqual(await page.evaluate(() => ({ mode: PUMP.mode, target: PUMP.target })), { mode: 'Cp', target: 0 },
      'pump reset to awake Cp mode');
    await page.locator('#wsEvBolus').click();
    assert.equal(await page.locator('#wsEvBolus').getAttribute('aria-pressed'), 'true', 'Bolus button pressed in Cp mode');
    assert.deepEqual(await page.evaluate(() => ({ mode: PUMP.mode, target: PUMP.target, restoreMode: PUMP.next?.mode })),
      { mode: 'Ce', target: 7, restoreMode: 'Cp' }, 'Cp burst suppression temporarily targets Ce 7 and records Cp restore');
    assert.match(await page.textContent('#storyCap'), /temporary Ce target 7\.0 µg\/ml.*back to Cp 0\.0 µg\/ml/i,
      'caption documents temporary Ce step returning to Cp');
    await page.evaluate(() => { paused = true; tlRun(115); dirty = true; });
    const cpBolus = await meanCols(page, 45);
    assert.ok(cpBolus.maxBsr >= 10, `Cp-mode burst suppression from awake raises SR (${cpBolus.maxBsr.toFixed(1)}%)`);
    assert.ok(cpBolus.minBis < 36, `Cp-mode burst suppression from awake lowers BIS (${cpBolus.minBis.toFixed(1)})`);
    await page.evaluate(() => { paused = true; tlRun(15); dirty = true; });
    const cpPeak = await meanCols(page, 45);
    assert.ok(cpPeak.maxBsr >= 15 && cpPeak.minBis < 32,
      `Cp-mode burst suppression reaches deep suppression (SR ${cpPeak.maxBsr.toFixed(1)}%, min BIS ${cpPeak.minBis.toFixed(1)})`);
    assert.deepEqual(await page.evaluate(() => ({ mode: PUMP.mode, target: PUMP.target, next: PUMP.next })),
      { mode: 'Cp', target: 0, next: null }, 'Cp-mode burst suppression restores Cp mode and prior target 0 on timeout');
    await page.waitForFunction(() => $('wsEvBolus').getAttribute('aria-pressed') === 'false');

    // Early cancel in Cp mode restores Cp mode and prior target
    await page.locator('#wsEvBolus').click();
    assert.equal(await page.evaluate(() => PUMP.mode), 'Ce', 'second Cp bolus temporarily targets Ce');
    await page.locator('#wsEvBolus').click();
    assert.deepEqual(await page.evaluate(() => ({ mode: PUMP.mode, target: PUMP.target, next: PUMP.next })),
      { mode: 'Cp', target: 0, next: null }, 'early cancel restores Cp mode and prior target');

    // Slower-equilibrating Marsh model in Cp mode from awake (4 min step) also demonstrates burst suppression and restores Cp
    await page.locator('#pReset').click();
    await page.selectOption('#pModel', 'marsh');
    await page.locator('#pModeSeg button[data-m="Cp"]').click();
    await page.locator('#wsEvBolus').click();
    assert.match(await page.textContent('#storyCap'), /for 4 min/i, 'Marsh awake bolus uses 4 min window');
    await page.evaluate(() => { paused = true; tlRun(235); dirty = true; });
    const marshCpBolus = await meanCols(page, 40);
    assert.ok(marshCpBolus.maxBsr >= 10, `Marsh Cp-mode awake burst suppression raises SR (${marshCpBolus.maxBsr.toFixed(1)}%)`);
    await page.evaluate(() => { paused = true; tlRun(15); dirty = true; });
    assert.deepEqual(await page.evaluate(() => ({ mode: PUMP.mode, target: PUMP.target, next: PUMP.next })),
      { mode: 'Cp', target: 0, next: null }, 'Marsh Cp-mode bolus restores Cp mode and target 0');

    // 1i. Scripted beta response in a non-quiz workshop case is NOT treated as drawer-owned and cannot be stopped by Laryngoscopy
    await page.selectOption('#caseChoice', 'tci');
    await page.waitForFunction(() => story?.case === 'tci');
    await page.evaluate(() => { paused = true; tlRun(Math.max(0, story.t0 + 655 - simT)); dirty = true; });
    await page.waitForFunction(() => eng.stT > 0 && eng.stK === 'beta' && eng.stSrc === 'script');
    await page.waitForFunction(() => $('wsEvStim').disabled);
    assert.equal(await page.locator('#wsEvStim').getAttribute('aria-pressed'), 'false',
      'Laryngoscopy is not marked pressed during scripted beta arousal');
    assert.equal((await page.locator('#wsEvStim small').textContent()).trim(), 'Case stimulus active',
      'Laryngoscopy shows neutral case-stimulus state rather than Active · tap to stop');
    await page.locator('#wsEvStim').click({ force: true, timeout: 2000 }).catch(() => {});
    await page.locator('#wsEvStim').dispatchEvent('click');
    assert.equal(await page.evaluate(() => eng.stT > 0 && eng.stK === 'beta' && eng.stSrc === 'script'), true,
      'clicking Laryngoscopy during scripted beta response does not stop the scripted response');
    await page.evaluate(() => { paused = true; tlRun(105); dirty = true; });
    await page.waitForFunction(() => !$('wsEvStim').disabled);
    assert.equal((await page.locator('#wsEvStim small').textContent()).trim(), 'Noxious stimulus',
      'Laryngoscopy re-enables cleanly after scripted beta response ends');

    await ctx.close();
  }

  // 2. Quiz-lock disabling: auto-collapses, disables buttons, rejects forced clicks & synthetic DOM events, re-enables after quiz
  {
    const { ctx, page } = await open('', 1366, 1024, false);
    // Open drawer during free exploration first
    await page.locator('#wsEventsSummary').click();
    assert.equal(await page.evaluate(() => $('wsEvents').open), true);

    // Start a scripted quiz case via UI
    await page.locator('#quizBtn').click();
    await page.selectOption('#caseChoice', 'tci');
    await page.waitForFunction(() => qz.case === 'tci' && $('wsEvents').dataset.locked === 'on');

    assert.equal(await page.evaluate(() => $('wsEvents').open), false, 'drawer auto-collapses when scripted quiz starts');
    assert.equal((await page.textContent('#wsEventsStatus')).trim(), 'Locked in quiz', 'badge indicates quiz lock');

    // Expand drawer to inspect disabled controls during scripted quiz
    await page.locator('#wsEventsSummary').click();
    assert.match(await page.textContent('#wsEventsNote'), /Locked during scripted quizzes/i);
    for (const id of ['#wsEvStim', '#wsEvBolus', '#wsEvEmg', '#wsEvDia']) {
      const btn = page.locator(id);
      assert.ok(await btn.isDisabled(), `${id} disabled during scripted quiz`);
      await btn.click({ force: true, timeout: 2000 }).catch(() => {});
      await btn.dispatchEvent('click');
    }
    const afterAttempts = await page.evaluate(() => ({
      emg: mods.emg,
      dia: mods.diathermy,
      stT: eng.stT,
      qcase: qz.case,
      scase: story?.case,
      target: PUMP.target,
    }));
    assert.deepEqual(afterAttempts, { emg: false, dia: false, stT: 0, qcase: 'tci', scase: 'tci', target: 0 },
      'forced clicks and synthetic DOM events cannot mutate state during a scripted quiz');

    // Advance to checkpoint 1: drawer hidden while checkpoint card is open, controls remain disabled on reveal
    await page.evaluate(() => { tlRun(Math.max(0, story.t0 + 350 - simT)); dirty = true; });
    await page.waitForSelector('#quizCard:not([hidden]) #quizCheck');
    assert.ok(await page.locator('#wsEvents').isHidden(), 'drawer hidden while checkpoint card is open');
    await page.locator('#quizCheck').click();
    for (const id of ['#wsEvStim', '#wsEvBolus', '#wsEvEmg', '#wsEvDia']) {
      assert.ok(await page.locator(id).isDisabled(), `${id} stays disabled during checkpoint reveal`);
    }
    await page.locator('#quizNext').click();

    // Advance after checkpoint 1 into scripted alpha dropout (~610s) and scripted beta arousal (~655s, ahead of checkpoint 2 at 690s):
    // Reopening the locked drawer must NEVER leak scripted event state (no aria-pressed=true, no 'Active · tap to stop').
    await page.evaluate(() => { paused = true; tlRun(Math.max(0, story.t0 + 610 - simT)); dirty = true; });
    await page.waitForFunction(() => eng.stT > 0 && eng.stK === 'alpha' && eng.stSrc === 'script');
    if (!(await page.evaluate(() => $('wsEvents').open))) await page.locator('#wsEventsSummary').click();
    assert.equal(await page.locator('#wsAlpha').getAttribute('aria-pressed'), 'false', 'Alpha dropout button stays unpressed during quiz alpha phase');
    assert.equal((await page.locator('#wsAlpha').textContent()).trim(), 'Alpha dropout', 'Alpha dropout button text does not leak scripted alpha phase');

    await page.evaluate(() => { paused = true; tlRun(Math.max(0, story.t0 + 655 - simT)); dirty = true; });
    await page.waitForFunction(() => eng.stT > 0 && eng.stK === 'beta' && eng.stSrc === 'script');
    if (!(await page.evaluate(() => $('wsEvents').open))) await page.locator('#wsEventsSummary').click();
    await page.waitForTimeout(350); // allow periodic sync timers to run
    assert.equal((await page.textContent('#wsEventsStatus')).trim(), 'Locked in quiz', 'badge stays Locked in quiz during scripted arousal');
    assert.equal(await page.locator('#wsEvStim').isDisabled(), true, 'Laryngoscopy disabled during quiz arousal phase');
    assert.equal(await page.locator('#wsEvStim').getAttribute('aria-pressed'), 'false',
      'locked Laryngoscopy does not leak aria-pressed=true ahead of arousal checkpoint');
    assert.equal((await page.locator('#wsEvStim small').textContent()).trim(), 'Noxious stimulus',
      'locked Laryngoscopy sublabel stays neutral (never Active · tap to stop) ahead of arousal checkpoint');
    for (const [id, sub] of [['#wsEvBolus', 'Propofol bolus'], ['#wsEvEmg', 'Muscle activity'], ['#wsEvDia', 'Electrical noise']]) {
      assert.equal(await page.locator(id).isDisabled(), true, `${id} disabled during quiz arousal phase`);
      assert.equal(await page.locator(id).getAttribute('aria-pressed'), 'false', `${id} aria-pressed stays false during quiz arousal phase`);
      assert.equal((await page.locator(`${id} small`).textContent()).trim(), sub, `${id} sublabel stays neutral during quiz arousal phase`);
    }
    await page.locator('#wsEvStim').click({ force: true, timeout: 2000 }).catch(() => {});
    await page.locator('#wsEvStim').dispatchEvent('click');
    assert.equal(await page.evaluate(() => eng.stT > 0 && eng.stK === 'beta' && eng.stSrc === 'script'), true,
      'forced/synthetic click on locked Laryngoscopy cannot cancel scripted quiz arousal');

    // Turning off Quiz restores drawer controls (note: scripted beta is still running so Laryngoscopy stays disabled until it ends)
    await page.locator('#quizBtn').click();
    await page.waitForFunction(() => $('wsEvents').dataset.locked === 'off');
    for (const id of ['#wsEvBolus', '#wsEvEmg', '#wsEvDia']) {
      assert.ok(await page.locator(id).isEnabled(), `${id} re-enabled after leaving quiz`);
    }
    assert.ok(await page.locator('#wsEvStim').isDisabled(), 'Laryngoscopy stays disabled while scripted beta finishes after leaving quiz');
    await page.evaluate(() => { paused = true; tlRun(105); dirty = true; });
    await page.waitForFunction(() => !$('wsEvStim').disabled);
    await page.locator('#wsEvEmg').click();
    assert.equal(await page.evaluate(() => mods.emg), true, 'drawer works again after leaving quiz');
    await ctx.close();
  }

  // 3. Responsive layout & touch targets on phone (375x812, 844x390) and iPad (820x1180, 1180x820)
  for (const [w, h] of [[375, 812], [844, 390], [820, 1180], [1180, 820]]) {
    const tag = `${w}x${h}`;
    const { ctx, page } = await open('', w, h, true);
    assert.equal(await page.evaluate(() => $('wsEvents').open), false, `${tag}: collapsed by default`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tag}: no horizontal overflow when collapsed`);

    await page.locator('#wsEventsSummary').scrollIntoViewIfNeeded();
    await page.locator('#wsEventsSummary').tap();
    assert.equal(await page.evaluate(() => $('wsEvents').open), true, `${tag}: expands on tap`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tag}: no horizontal overflow when expanded`);

    const adv = await box(page, '#advWrap');
    const drawer = await box(page, '#wsEvents');
    assert.ok(!overlap(adv, drawer), `${tag}: drawer never overlaps monitor bezel (${JSON.stringify({ adv, drawer })})`);

    for (const sel of ['#wsEventsSummary', '#wsEvStim', '#wsEvBolus', '#wsEvEmg', '#wsEvDia']) {
      const b = await box(page, sel);
      assert.ok(b.h >= 44 && b.w >= 44, `${tag}: ${sel} meets 44 px touch target (${Math.round(b.w)}x${Math.round(b.h)})`);
      assert.ok(b.x >= drawer.x - 1 && b.r <= drawer.r + 1, `${tag}: ${sel} stays inside drawer bounds`);
    }
    await ctx.close();
  }

  // 4. Main page stays untouched (no workshop events drawer on /eeg/)
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`main: ${e.message}`));
    await page.goto(URL0.replace('workshop/', ''));
    await page.waitForFunction(() => typeof TL !== 'undefined' && TL.t0 !== null);
    assert.equal(await page.locator('#wsEvents').count(), 0, 'main page does not render workshop events drawer');
    await ctx.close();
  }

  assert.deepEqual(errors, [], 'no page errors');
  console.log('PASS workshop events drawer: collapsed by default, expand/collapse, EMG/laryngoscopy/diathermy/bolus EEG effects, quiz-lock disabling, responsive phone & iPad layout');
} finally {
  await browser.close();
}

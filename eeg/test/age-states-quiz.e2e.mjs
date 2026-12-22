// Age-coupled TCI phenotype, N2O/hypothermia/ECG states, and Name that DSA synchronized raw-EEG preview.
// Run with a static server in the repo root: PORT=8080 node eeg/test/age-states-quiz.e2e.mjs
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright/index.mjs');
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const BASE = `http://localhost:${process.env.PORT || 8080}/eeg/`;
const errors = [];

const ready = p => p.waitForFunction(() => typeof TL !== 'undefined' && TL.t0 !== null && COLS.length > 10 && ADV.built);
const frame = p => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

try {
  // 1. TCI patient age coupling (main page)
  const page = await browser.newPage({ viewport: { width: 1366, height: 1024 } });
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(BASE);
  await ready(page);

  await page.selectOption('#agentChoice', 'tci');
  await frame(page);
  assert.equal(await page.evaluate(() => mods.age), 40, 'TCI pump couples default age 40');
  assert.equal(await page.evaluate(() => ageFactor(mods)), 0, 'age 40 preserves baseline (ageFactor 0)');
  assert.ok(await page.locator('#pAgeNote').isHidden(), 'age phenotype note hidden at baseline age 40');

  // Compare age 40 vs age 78 at Ce 3.5 (alpha attenuation) and Ce 4.5 (suppression sensitivity)
  const measureAge = async (age, ce) => {
    await page.click('#pReset');
    await page.locator('#pAge').fill(String(age));
    await page.locator('#pAge').dispatchEvent('change');
    await page.locator('#pTgt').fill(String(ce));
    await page.locator('#pTgt').dispatchEvent('input');
    return page.evaluate(() => {
      paused = true;
      tlRun(240);
      const c = HIST.slice(-30);
      const alpha = c.reduce((a, x) => { let s = 0; for (let k = 16; k <= 24; k++) s += x.db[k]; return a + s / 9; }, 0) / c.length;
      const sr = c.reduce((a, x) => a + x.bsr, 0) / c.length;
      const bis = c.reduce((a, x) => a + x.bis, 0) / c.length;
      return { age: mods.age, af: ageFactor(mods), alpha, sr, bis };
    });
  };
  const a40 = await measureAge(40, 3.5);
  const a78 = await measureAge(78, 3.5);
  assert.equal(a78.age, 78);
  assert.ok(a78.af > 0.9, 'age 78 sets high ageFactor: ' + a78.af);
  assert.ok(await page.locator('#pAgeNote').isVisible(), 'age phenotype note shows for older TCI patient');
  assert.ok(a78.alpha < a40.alpha - 5, `older TCI patient has attenuated alpha (${a40.alpha.toFixed(1)} -> ${a78.alpha.toFixed(1)} dB)`);

  const d40 = await measureAge(40, 4.5);
  const d78 = await measureAge(78, 4.5);
  assert.ok(d78.sr > d40.sr + 10, `older TCI patient shows greater suppression sensitivity at Ce 4.5 (SR ${d40.sr.toFixed(1)} -> ${d78.sr.toFixed(1)}%)`);

  // Switching back to manual agent clears mods.age cleanly
  await page.selectOption('#agentChoice', 'propofol');
  await frame(page);
  assert.equal(await page.evaluate(() => mods.age), null, 'leaving TCI pump clears coupled mods.age');

  // 2. Selectable teaching states: N2O transition, Hypothermia, ECG bleed-through
  assert.equal(await page.locator('#clinicalStates').evaluate(el => el.open), false, 'clinical states collapsed by default');
  await page.click('#clinicalStates summary');
  for (const id of ['stateN2o', 'stateHypo', 'stateEcg']) {
    const bb = await page.locator('#' + id).boundingBox();
    assert.ok(bb && bb.height >= 44, `${id} has >= 44px touch target`);
  }

  // Baseline GA at propofol 0.57 (run > 63 s so any prior suppression buffer clears)
  await page.evaluate(() => { paused = true; depth = 0.57; $('depth').value = 57; applyTarget(); snapAll(); tlRun(90); });
  const baseGA = await page.evaluate(() => {
    const c = HIST.slice(-20);
    const band = (lo, hi) => c.reduce((a, x) => { let s = 0; for (let k = lo; k <= hi; k++) s += x.db[k]; return a + s / (hi - lo + 1); }, 0) / c.length;
    return { slow: band(1, 8), hi: band(40, 58), bis: c.reduce((a, x) => a + x.bis, 0) / c.length, sr: c.reduce((a, x) => a + x.bsr, 0) / c.length };
  });

  // N2O transition
  await page.click('#stateN2o');
  assert.equal(await page.getAttribute('#stateN2o', 'aria-pressed'), 'true');
  assert.match(await page.textContent('#clinicalStateBadge'), /N₂O transition/);
  assert.match(await page.textContent('#rText'), /N₂O transition/);
  const n2oRes = await page.evaluate(() => {
    tlRun(60);
    const c = HIST.slice(-20);
    const band = (lo, hi) => c.reduce((a, x) => { let s = 0; for (let k = lo; k <= hi; k++) s += x.db[k]; return a + s / (hi - lo + 1); }, 0) / c.length;
    return { slow: band(1, 8), hi: band(40, 58) };
  });
  assert.ok(n2oRes.slow > baseGA.slow + 2, `N2O transition increases slow-delta (${baseGA.slow.toFixed(1)} -> ${n2oRes.slow.toFixed(1)})`);
  assert.ok(n2oRes.hi > baseGA.hi + 4, `N2O transition increases beta/gamma (${baseGA.hi.toFixed(1)} -> ${n2oRes.hi.toFixed(1)})`);
  await page.click('#stateN2o');

  // Hypothermia
  await page.evaluate(() => { snapAll(); tlRun(30); });
  await page.click('#stateHypo');
  assert.equal(await page.getAttribute('#stateHypo', 'aria-pressed'), 'true');
  assert.match(await page.textContent('#rText'), /Hypothermia/);
  const hypoRes = await page.evaluate(() => {
    tlRun(150);
    const c = HIST.slice(-25);
    return { bis: c.reduce((a, x) => a + x.bis, 0) / c.length, sr: c.reduce((a, x) => a + x.bsr, 0) / c.length };
  });
  assert.ok(hypoRes.bis < baseGA.bis - 6, `Hypothermia lowers BIS (${baseGA.bis.toFixed(1)} -> ${hypoRes.bis.toFixed(1)})`);
  assert.ok(hypoRes.sr > baseGA.sr + 3, `Hypothermia increases SR (${baseGA.sr.toFixed(1)} -> ${hypoRes.sr.toFixed(1)})`);
  await page.click('#stateHypo');

  // ECG bleed-through
  await page.evaluate(() => { depth = 0.96; $('depth').value = 96; applyTarget(); snapAll(); tlRun(45); });
  await page.click('#stateEcg');
  assert.equal(await page.getAttribute('#stateEcg', 'aria-pressed'), 'true');
  assert.match(await page.textContent('#rText'), /ECG bleed-through/);
  const ecgRes = await page.evaluate(() => {
    tlRun(20);
    const s = SIG.slice(-8 * FS);
    let peaks = 0, lastP = -100;
    for (let i = 1; i < s.length - 1; i++) {
      if (s[i] > 35 && s[i] >= s[i - 1] && s[i] > s[i + 1] && i - lastP > 64) { peaks++; lastP = i; }
    }
    return { peaks, sqi: HIST.at(-1).sqi };
  });
  assert.ok(ecgRes.peaks >= 7 && ecgRes.peaks <= 12, `ECG bleed-through shows periodic QRS spikes in 8 s (${ecgRes.peaks})`);
  assert.ok(ecgRes.sqi >= 90, 'ECG bleed-through does not trip gross artefact SQI drop: ' + ecgRes.sqi);
  await page.click('#stateEcg');

  // 3. Synchronized raw-EEG strip preview in Name that DSA
  await page.locator('#quiz').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => qa && qa.cols && qa.cols.raw && qa.cols.raw.length >= 8 * FS);
  await frame(page);
  assert.ok(await page.locator('#cQuizEeg').isVisible(), 'raw-EEG preview canvas is visible in Name that DSA');
  const rng0 = await page.textContent('#quizRawRange');
  assert.match(rng0, /2:22–2:30/, 'default preview shows final 8 s window: ' + rng0);

  // Verify the raw-EEG canvas actually has green trace pixels painted on it
  const hasTrace = await page.evaluate(() => {
    const c = $('cQuizEeg'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let green = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 1] > 170 && d[i] < 160) green++;
    return green;
  });
  assert.ok(hasTrace > 50, 'raw-EEG preview canvas draws the green EEG trace (' + hasTrace + ' px)');

  // Clicking on the left side of the DSA moves the synchronized raw-EEG window
  const dsaBox = await page.locator('#cQuiz').boundingBox();
  await page.locator('#cQuiz').click({ position: { x: Math.round(dsaBox.width * 0.25), y: Math.round(dsaBox.height * 0.5) } });
  await frame(page);
  const w1 = await page.evaluate(() => qa.winStart);
  assert.ok(w1 < 100, 'clicking DSA moves synchronized raw-EEG window earlier: ' + w1);
  const rng1 = await page.textContent('#quizRawRange');
  assert.notEqual(rng1, rng0, 'range label updates with synchronized window');

  // Keyboard arrow shifts preview window too
  await page.locator('#cQuiz').focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(() => qa.winStart), w1 + 8, 'ArrowRight shifts preview window by 8 s');

  // Next strip generates a fresh synchronized raw EEG
  await page.click('#qNext');
  await frame(page);
  assert.equal(await page.evaluate(() => qa.winStart), 142, 'Next strip resets preview to final 8 s');
  assert.ok(await page.evaluate(() => qa.cols.raw && qa.cols.raw.length === 150 * FS), 'Next strip keeps full synchronized raw EEG');
  await page.close();

  // 4. Workshop page: age coupling + collapsible states + quiz locking + responsive overflow check
  for (const [w, h] of [[375, 812], [844, 390], [820, 1180], [1180, 820], [1366, 1024]]) {
    const p = await browser.newPage({ viewport: { width: w, height: h } });
    p.on('pageerror', e => errors.push(`${w}x${h}: ${e.message}`));
    await p.goto(BASE + 'workshop/');
    await ready(p);
    await p.locator('#pAge').fill('75');
    await p.locator('#pAge').dispatchEvent('change');
    assert.equal(await p.evaluate(() => mods.age), 75, `${w}x${h}: workshop TCI age coupled`);
    await p.click('#wsStates summary');
    await p.click('#ws_ecg');
    assert.equal(await p.evaluate(() => mods.ecg), true, `${w}x${h}: workshop ECG state toggles`);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${w}x${h}: zero horizontal overflow`);
    await p.close();
  }

  // Quiz mode on workshop hides/locks clinical states
  const qp = await browser.newPage({ viewport: { width: 1180, height: 820 } });
  qp.on('pageerror', e => errors.push('quiz: ' + e.message));
  await qp.goto(BASE + 'workshop/?case=tci&quiz=1');
  await ready(qp);
  assert.ok(await qp.locator('#wsStates').isHidden(), 'workshop states hidden during quiz');
  await qp.close();

  assert.deepEqual(errors, [], 'no page errors');
  console.log('PASS age-phenotype, clinical states (N2O/hypothermia/ECG), and Name that DSA raw-EEG preview');
} finally {
  await browser.close();
}

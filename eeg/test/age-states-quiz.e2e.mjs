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

  // N2O transition (Pavone 2016: Phase 1 slow-delta surge with reduced beta/gamma -> Phase 2 slow-delta dissipation with increased beta/gamma)
  await page.click('#stateN2o');
  assert.equal(await page.getAttribute('#stateN2o', 'aria-pressed'), 'true');
  assert.match(await page.textContent('#clinicalStateBadge'), /N₂O transition/);
  const n2oDesc = await page.textContent('#rText');
  assert.match(n2oDesc, /N₂O transition/);
  assert.match(n2oDesc, /transient/i, 'N2O observation distinguishes transient clinical pattern');
  assert.match(n2oDesc, /until switched off/i, 'N2O observation explains simulator held-until-off timing');
  const n2oRes = await page.evaluate(() => {
    const band = (cols, lo, hi) => cols.reduce((a, x) => { let s = 0; for (let k = lo; k <= hi; k++) s += x.db[k]; return a + s / (hi - lo + 1); }, 0) / cols.length;
    tlRun(38);
    const p1 = HIST.slice(-16);
    tlRun(70);
    const p2 = HIST.slice(-20);
    return {
      p1Slow: band(p1, 1, 8), p1Hi: band(p1, 40, 58),
      p2Slow: band(p2, 1, 8), p2Hi: band(p2, 40, 58)
    };
  });
  assert.ok(n2oRes.p1Slow > baseGA.slow + 2, `N2O phase 1 increases slow-delta (${baseGA.slow.toFixed(1)} -> ${n2oRes.p1Slow.toFixed(1)})`);
  assert.ok(n2oRes.p1Hi < baseGA.hi - 1.5, `N2O phase 1 reduces beta/gamma during slow-delta surge (${baseGA.hi.toFixed(1)} -> ${n2oRes.p1Hi.toFixed(1)})`);
  assert.ok(n2oRes.p2Slow < n2oRes.p1Slow - 2, `N2O phase 2 dissipates slow-delta (${n2oRes.p1Slow.toFixed(1)} -> ${n2oRes.p2Slow.toFixed(1)})`);
  assert.ok(n2oRes.p2Hi > baseGA.hi + 4, `N2O phase 2 increases beta/gamma after slow-delta dissipates (${baseGA.hi.toFixed(1)} -> ${n2oRes.p2Hi.toFixed(1)})`);
  await page.click('#stateN2o');

  // Hypothermia
  await page.evaluate(() => { snapAll(); tlRun(30); });
  await page.click('#stateHypo');
  assert.equal(await page.getAttribute('#stateHypo', 'aria-pressed'), 'true');
  const hypoDesc = await page.textContent('#rText');
  assert.match(hypoDesc, /Hypothermia/);
  assert.match(hypoDesc, /exaggerated deep-hypothermia teaching pattern/i, 'Hypothermia observation labels exaggerated teaching pattern');
  assert.match(hypoDesc, /1\.12 units\/°C.*Mathew 2001/i, 'Hypothermia observation cites Mathew 2001 strictly for 1.12/°C BIS association');
  assert.match(hypoDesc, /Stecker 2001/i, 'Hypothermia observation cites Stecker 2001 for deep-hypothermia burst suppression');
  const hypoRes = await page.evaluate(() => {
    tlRun(150);
    const c = HIST.slice(-25);
    return { bis: c.reduce((a, x) => a + x.bis, 0) / c.length, sr: c.reduce((a, x) => a + x.bsr, 0) / c.length };
  });
  assert.ok(hypoRes.bis < baseGA.bis - 6, `Hypothermia lowers BIS (${baseGA.bis.toFixed(1)} -> ${hypoRes.bis.toFixed(1)})`);
  assert.ok(hypoRes.sr > baseGA.sr + 3, `Hypothermia increases SR (${baseGA.sr.toFixed(1)} -> ${hypoRes.sr.toFixed(1)})`);

  // Hypothermia at maximum propofol depth must preserve established isoelectric suppression (not lower bs to 0.88)
  const isoHypoRes = await page.evaluate(() => {
    depth = 1; $('depth').value = 100; applyTarget(); snapAll(); tlRun(120);
    return { tgtBs: target('propofol', 1, mods).bs, engBs: eng.p.bs, sr: HIST.at(-1).bsr };
  });
  assert.ok(isoHypoRes.tgtBs >= 0.99, `Hypothermia preserves max-depth suppression target (got ${isoHypoRes.tgtBs})`);
  assert.ok(isoHypoRes.engBs > 0.97, `Hypothermia keeps engine above 0.97 isoelectric threshold (got ${isoHypoRes.engBs})`);
  assert.ok(isoHypoRes.sr >= 99, `Hypothermia preserves isoelectric SR at max propofol depth (got ${isoHypoRes.sr}%)`);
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

  // Verify Name that DSA N2O teaching strip shows baseline -> Phase 1 slow-delta surge (reduced beta/gamma) -> Phase 2 dissipated slow-delta with elevated beta/gamma
  const n2oStrip = await page.evaluate(() => {
    const entry = LIB.find(x => x.id === 'n2otrans');
    const cols = simStrip(entry.drug, entry.d, entry.m, 150, 'full', entry.events);
    const band = (a, b, lo, hi) => {
      const sl = cols.slice(a, b);
      let s = 0; for (let k = lo; k <= hi; k++) s += sl.reduce((acc, c) => acc + 10 ** (c.db[k] / 10), 0) / sl.length;
      return 10 * Math.log10(s);
    };
    return {
      txt: entry.txt,
      baseSlow: band(0, 18, 1, 8), surgeSlow: band(38, 60, 1, 8), postSlow: band(115, 148, 1, 8),
      baseHi: band(0, 18, 40, 59), surgeHi: band(38, 60, 40, 59), postHi: band(115, 148, 40, 59),
      baseAlpha: band(0, 18, 16, 24), surgeAlpha: band(38, 60, 16, 24), postAlpha: band(115, 148, 16, 24)
    };
  });
  assert.match(n2oStrip.txt, /transient/i, 'N2O teaching strip note distinguishes transient clinical pattern');
  assert.ok(n2oStrip.surgeSlow > n2oStrip.baseSlow + 2.5, `N2O strip phase 1 shows slow-delta surge (${n2oStrip.baseSlow.toFixed(1)} -> ${n2oStrip.surgeSlow.toFixed(1)} dB)`);
  assert.ok(n2oStrip.surgeAlpha < n2oStrip.baseAlpha - 2, `N2O strip phase 1 shows alpha attenuation (${n2oStrip.baseAlpha.toFixed(1)} -> ${n2oStrip.surgeAlpha.toFixed(1)} dB)`);
  assert.ok(n2oStrip.surgeHi < n2oStrip.baseHi - 1.5, `N2O strip phase 1 reduces beta/gamma during slow-delta surge (${n2oStrip.baseHi.toFixed(1)} -> ${n2oStrip.surgeHi.toFixed(1)} dB)`);
  assert.ok(n2oStrip.postSlow < n2oStrip.surgeSlow - 2.5, `N2O strip phase 2 shows slow-delta dissipation (${n2oStrip.surgeSlow.toFixed(1)} -> ${n2oStrip.postSlow.toFixed(1)} dB)`);
  assert.ok(n2oStrip.postHi > n2oStrip.baseHi + 4, `N2O strip phase 2 shows elevated beta/gamma after slow-delta dissipates (${n2oStrip.baseHi.toFixed(1)} -> ${n2oStrip.postHi.toFixed(1)} dB)`);

  // Verify Name that DSA Hypothermia teaching strip starts normothermic and progressively cools into slowing + emerging suppression
  const hypoStrip = await page.evaluate(() => {
    const entry = LIB.find(x => x.id === 'hypo');
    const cols = simStrip(entry.drug, entry.d, entry.m, 150, 'full', entry.events);
    const meanSef = (a, b) => { const v = cols.slice(a, b).map(c => c.sef).filter(x => x != null); return v.reduce((p, q) => p + q, 0) / v.length; };
    const supCount = (a, b) => cols.slice(a, b).filter(c => c.sef == null).length;
    const peak = (a, b, lo, hi) => {
      const sl = cols.slice(a, b);
      const P = Array.from({ length: 60 }, (_, k) => sl.reduce((acc, c) => acc + 10 ** (c.db[k] / 10), 0) / sl.length);
      const Q = P.map((_, k) => k * 0.5 * (P[Math.max(0, k - 1)] + P[k] + P[Math.min(59, k + 1)]));
      let best = null; for (let k = Math.round(lo / 0.5); k <= Math.round(hi / 0.5); k++) if (Q[k] > Q[k - 1] && Q[k] >= Q[k + 1] && (best == null || Q[k] > Q[best])) best = k;
      return best != null ? best * 0.5 : NaN;
    };
    return {
      txt: entry.txt,
      hasEvents: Array.isArray(entry.events) && entry.events.length > 0,
      startsNormothermic: !entry.m?.hypothermia,
      earlySef: meanSef(0, 18), lateSef: meanSef(105, 148),
      earlyPeak: peak(0, 18, 6, 13), latePeak: peak(105, 148, 6, 13),
      earlySup: supCount(0, 18), lateSup: supCount(90, 148)
    };
  });
  assert.match(hypoStrip.txt, /exaggerated deep-hypothermia teaching pattern/i, 'Hypothermia strip labels exaggerated teaching pattern');
  assert.match(hypoStrip.txt, /1\.12 units\/°C.*Mathew 2001/i, 'Hypothermia strip cites Mathew 2001 strictly for 1.12/°C BIS association');
  assert.match(hypoStrip.txt, /Stecker 2001/i, 'Hypothermia strip cites Stecker 2001 for deep-hypothermia burst suppression');
  assert.equal(hypoStrip.startsNormothermic, true, 'Hypothermia strip starts at normothermic baseline');
  assert.equal(hypoStrip.hasEvents, true, 'Hypothermia strip uses timed cooling event');
  assert.equal(hypoStrip.earlySup, 0, 'Hypothermia strip has no suppression during normothermic baseline');
  assert.ok(hypoStrip.lateSef < hypoStrip.earlySef - 1.0, `Hypothermia strip progressively lowers SEF95 (${hypoStrip.earlySef.toFixed(1)} -> ${hypoStrip.lateSef.toFixed(1)} Hz)`);
  assert.ok(hypoStrip.latePeak < hypoStrip.earlyPeak - 0.5, `Hypothermia strip shifts alpha peak downward (${hypoStrip.earlyPeak.toFixed(1)} -> ${hypoStrip.latePeak.toFixed(1)} Hz)`);
  assert.ok(hypoStrip.lateSup >= 2, `Hypothermia strip develops emerging burst-suppression gaps (${hypoStrip.lateSup} suppressed s)`);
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

  // 4b. Fresh workshop rewind to 0:00 keeps TCI pump coupled to EEG engine
  {
    const wp = await browser.newPage({ viewport: { width: 1180, height: 820 } });
    wp.on('pageerror', e => errors.push('ws-rewind: ' + e.message));
    await wp.goto(BASE + 'workshop/');
    await ready(wp);
    const snap0 = await wp.evaluate(() => ({
      pumpOn: !!TL.snaps[0]?.pump?.on,
      uiMode: TL.snaps[0]?.ui?.mode,
      uiDrug: TL.snaps[0]?.ui?.drug,
      engDrug: TL.snaps[0]?.L?.eng?.drug,
      engDeType: typeof TL.snaps[0]?.L?.eng?.de
    }));
    assert.deepEqual(snap0, { pumpOn: true, uiMode: 'mix', uiDrug: 'mix', engDrug: 'mix', engDeType: 'object' }, 'initial workshop snapshot captures pump + mix engine');

    await wp.evaluate(() => { paused = true; tlRun(65); });
    await wp.evaluate(() => tlJump(TL.t0));
    await wp.waitForFunction(() => !TL.busy, null, { timeout: 60000 });
    await wp.locator('#pAge').fill('78');
    await wp.locator('#pAge').dispatchEvent('change');
    await wp.locator('#pTgt').fill('4');
    await wp.locator('#pTgt').dispatchEvent('input');
    const afterRewind = await wp.evaluate(() => {
      paused = true;
      tlRun(240);
      return {
        pumpOn: PUMP.on,
        ce: pumpCe(),
        age: mods.age,
        drug,
        mode,
        engDrug: eng.drug,
        engDIsMix: eng.d === mix,
        rEngDIsMix: R.eng.d === mix,
        engPropDe: typeof eng.de === 'object' ? eng.de.propofol : null,
        rEngPropDe: typeof R.eng.de === 'object' ? R.eng.de.propofol : null,
        bis: HIST.at(-1).bis
      };
    });
    assert.equal(afterRewind.pumpOn, true, 'pump stays on after rewind to 0:00');
    assert.equal(afterRewind.age, 78, 'age updates after rewind to 0:00');
    assert.equal(afterRewind.mode, 'mix', 'mode stays mix after rewind to 0:00');
    assert.equal(afterRewind.drug, 'mix', 'drug stays mix after rewind to 0:00');
    assert.equal(afterRewind.engDrug, 'mix', 'EEG engine stays in mix mode after rewind to 0:00');
    assert.equal(afterRewind.engDIsMix, true, 'left engine target stays bound to mix after rewind');
    assert.equal(afterRewind.rEngDIsMix, true, 'right engine target stays bound to mix after rewind');
    assert.ok(afterRewind.ce > 3.5, `pump reaches target Ce after rewind (got ${afterRewind.ce.toFixed(2)})`);
    assert.ok(afterRewind.engPropDe > 3.5, `left EEG engine receives pump propofol Ce after rewind (got ${afterRewind.engPropDe})`);
    assert.ok(afterRewind.rEngPropDe > 3.5, `right EEG engine receives pump propofol Ce after rewind (got ${afterRewind.rEngPropDe})`);
    assert.ok(afterRewind.bis < 65, `EEG BIS responds to propofol Ce 4 after rewind (got ${afterRewind.bis.toFixed(1)})`);
    await wp.close();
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

// Expanded blinded workshop cases pack E2E checks:
// 1. emgtrap: EMG / diathermy high-BIS trap (adequate GA masked by facial EMG & brief diathermy)
// 2. elderbs: Frail elderly (>75 y) weak-alpha & burst suppression trap (SR > 0% even when BIS lags/reads 30s-40s)
// 3. bilatasym: Bilateral hemispheric asymmetry (auto-opens 4-channel view, unilateral alpha loss & ASYM > 20%)
// Verifies blinded exploration (?blind=1), scripted Quiz mode (?quiz=1) without answer leaks on /workshop/ and /,
// quiz locks (pump, Share, Alpha dropout, timeline, overlays), and responsive layout on desktop, iPad, and phone.
// Run with a static server in the repo root: PORT=8080 node eeg/test/workshop-blinded-pack.e2e.mjs
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright/index.mjs');

const PORT = process.env.PORT || 8080;
const BASE_MAIN = `http://localhost:${PORT}/eeg/`;
const BASE_WS = `http://localhost:${PORT}/eeg/workshop/`;
const errors = [];

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

const raf = p => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
async function openPage(url, width = 1366, height = 1024, touch = false) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch && width <= 844,
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${url} (${width}x${height}): ${e.message}`));
  await page.goto(url);
  await page.waitForFunction(() => typeof TL !== 'undefined' && TL.t0 !== null && COLS.length > 10 && ADV.built && typeof qz !== 'undefined');
  await raf(page);
  return { ctx, page };
}

const runTo = (p, t) => p.evaluate(t => { if (story) tlRun(Math.max(0, story.t0 + t - simT)); dirty = true; }, t);
const measure = (p, n = 20) => p.evaluate(n => {
  const L = HIST.slice(-n), Rr = R.HIST.slice(-n);
  const avg = (a, k) => {
    const v = a.map(x => x[k]).filter(x => x != null);
    return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
  };
  const alpha = a => a.reduce((acc, x) => {
    let s = 0; for (let k = 16; k < 26; k++) s += x.db[k];
    return acc + s / 10;
  }, 0) / Math.max(1, a.length);
  const tpL = avg(HIST.slice(-60), 'tp'), tpR = avg(R.HIST.slice(-60), 'tp');
  const pl = Math.pow(10, tpL / 10), pr = Math.pow(10, tpR / 10);
  return {
    ce: pumpCe(),
    bisL: avg(L, 'bis'),
    bisR: avg(Rr, 'bis'),
    sefL: avg(L, 'sef'),
    sefR: avg(Rr, 'sef'),
    srL: avg(L, 'bsr'),
    emgL: avg(L, 'emg'),
    sqiL: HIST.at(-1)?.sqi ?? null,
    alphaL: alpha(L),
    alphaR: alpha(Rr),
    asym: 100 * (pl - pr) / (pl + pr + 1e-9),
    ch: ADV.ch,
    elderly: mods.elderly,
    asymMod: mods.asym || '',
    emgMod: mods.emg,
    diaMod: mods.diathermy,
    age: PUMP.pt.age,
  };
}, n);

const cpOpen = p => p.waitForSelector('#quizCard:not([hidden]) #quizCheck');
const answer = async (p, a) => {
  for (const [q, v] of Object.entries(a)) await p.check(`#quizForm input[name=q_${q}][value="${v}"]`);
  await p.click('#quizCheck');
  await p.waitForSelector('#quizNext');
};

try {
  // ===== 1. Blinded workshop exploration (?blind=1) for all 3 cases =====
  // 1A. EMG / diathermy high-BIS trap
  {
    const { ctx, page } = await openPage(`${BASE_WS}?case=emgtrap&blind=1`);
    assert.equal(await page.evaluate(() => story?.case), 'emgtrap');
    assert.equal(await page.evaluate(() => masked()), true, 'emgtrap starts blinded');
    assert.match(await page.textContent('#storyCap'), /^Awake baseline/, 'teaching caption shown outside quiz');

    await runTo(page, 350);
    const base = await measure(page, 20);
    assert.ok(base.bisL > 32 && base.bisL < 60, `emgtrap baseline GA BIS in range (${base.bisL?.toFixed(1)})`);
    assert.ok(base.emgL < 36 && base.sqiL >= 90, `emgtrap baseline clean EMG=${base.emgL?.toFixed(1)} SQI=${base.sqiL}`);

    await runTo(page, 510);
    const emg = await measure(page, 30);
    assert.ok(Math.abs(emg.ce - 3.5) < 0.2, `emgtrap propofol Ce unchanged (${emg.ce.toFixed(2)})`);
    assert.ok(emg.emgL >= 45, `emgtrap facial EMG elevated (${emg.emgL?.toFixed(1)} dB)`);
    assert.ok(emg.bisL > base.bisL + 12, `emgtrap BIS spuriously high (${base.bisL?.toFixed(1)} -> ${emg.bisL?.toFixed(1)})`);
    assert.ok(Math.abs(emg.alphaL - base.alphaL) < 4.0, `emgtrap alpha intact (${base.alphaL.toFixed(1)} vs ${emg.alphaL.toFixed(1)} dB)`);

    await runTo(page, 625);
    const dia = await measure(page, 15);
    assert.ok(dia.sqiL < 50, `emgtrap diathermy degrades SQI (${dia.sqiL})`);

    await runTo(page, 760);
    const rec = await measure(page, 20);
    assert.ok(rec.emgL < 35 && rec.sqiL >= 85, `emgtrap clears after relaxant EMG=${rec.emgL?.toFixed(1)} SQI=${rec.sqiL}`);
    assert.ok(rec.bisL < 60 && Math.abs(rec.ce - 3.5) < 0.2, `emgtrap BIS returns to GA (${rec.bisL?.toFixed(1)}) without raising propofol`);

    await runTo(page, 1650);
    const emerge = await measure(page, 15);
    assert.ok(emerge.bisL > 75, `emgtrap emergence BIS climbs (${emerge.bisL?.toFixed(1)})`);
    await ctx.close();
  }

  // 1B. Frail elderly (>75 y) weak-alpha & burst suppression trap
  {
    const { ctx, page } = await openPage(`${BASE_WS}?case=elderbs&blind=1`);
    assert.equal(await page.evaluate(() => story?.case), 'elderbs');
    await runTo(page, 360);
    const weak = await measure(page, 25);
    assert.equal(weak.elderly, true, 'elderbs enables older-brain phenotype');
    assert.ok(weak.age > 75, `elderbs patient age > 75 (${weak.age})`);
    assert.ok(weak.srL < 5, `elderbs maintenance at Ce 3.5 has minimal SR (${weak.srL?.toFixed(1)}%)`);
    assert.ok(weak.alphaL < 24, `elderbs alpha attenuated (${weak.alphaL.toFixed(1)} dB)`);

    await runTo(page, 560);
    const bs = await measure(page, 30);
    assert.ok(Math.abs(bs.ce - 4.8) < 0.2, `elderbs stepped up to standard adult Ce 4.8 (${bs.ce.toFixed(2)})`);
    assert.ok(bs.srL > 2 && bs.srL < 50, `elderbs transitions into burst suppression without going isoelectric (SR=${bs.srL?.toFixed(1)}%)`);
    assert.ok(bs.bisL > 20 && bs.bisL < 46, `elderbs BIS drops into 30s-40s during burst suppression (${bs.bisL?.toFixed(1)})`);

    await runTo(page, 630);
    const lateBs = await measure(page, 20);
    assert.ok(lateBs.srL > 2 && lateBs.srL < 50, `elderbs stays in burst suppression (not isoelectric) late in Ce 4.8 step (SR=${lateBs.srL?.toFixed(1)}%)`);
    assert.ok(lateBs.bisL > 20 && lateBs.bisL < 46, `elderbs BIS remains non-isoelectric late in Ce 4.8 step (${lateBs.bisL?.toFixed(1)})`);

    await runTo(page, 840);
    const rec = await measure(page, 25);
    assert.ok(rec.ce < 3.6 && rec.srL < 5, `elderbs clears suppression after dose reduction (Ce=${rec.ce.toFixed(2)}, SR=${rec.srL?.toFixed(1)}%)`);

    await runTo(page, 1650);
    const emerge = await measure(page, 15);
    assert.ok(emerge.bisL > 75, `elderbs emergence BIS climbs (${emerge.bisL?.toFixed(1)})`);

    // Switching back to tci resets mods.elderly cleanly
    await page.selectOption('#caseChoice', 'tci');
    assert.equal(await page.evaluate(() => mods.elderly), false, 'switching away from elderbs clears elderly flag');
    await ctx.close();
  }

  // 1C. Bilateral hemispheric asymmetry (unilateral carotid hypoperfusion)
  {
    const { ctx, page } = await openPage(`${BASE_WS}?case=bilatasym&blind=1`);
    assert.equal(await page.evaluate(() => story?.case), 'bilatasym');
    assert.equal(await page.evaluate(() => ADV.ch), 4, 'bilatasym auto-opens 4-channel bilateral sensor view');
    assert.ok(await page.locator('#aBisR').isVisible(), 'bilateral right BIS panel visible');

    await runTo(page, 350);
    const sym = await measure(page, 30);
    assert.ok(Math.abs(sym.asym) < 28, `bilatasym symmetric baseline ASYM near zero (${sym.asym.toFixed(1)}%)`);

    await runTo(page, 580);
    const clamp = await measure(page, 30);
    assert.equal(clamp.asymMod, 'R', 'right carotid clamp active');
    assert.ok(clamp.alphaL - clamp.alphaR > 4.5, `unilateral R alpha loss (${clamp.alphaL.toFixed(1)} vs ${clamp.alphaR.toFixed(1)} dB)`);
    assert.ok(clamp.asym > 22 && clamp.asym > sym.asym + 15, `bilateral ASYM shifts > 20% toward L (${sym.asym.toFixed(1)}% -> ${clamp.asym.toFixed(1)}%)`);

    await runTo(page, 820);
    const rec = await measure(page, 30);
    assert.equal(rec.asymMod, '', 'clamp released / shunt placed');
    assert.ok(Math.abs(rec.asym) < 28 && rec.asym < clamp.asym - 15, `bilateral ASYM recovers toward zero (${rec.asym.toFixed(1)}%)`);
    assert.ok(Math.abs(rec.alphaL - rec.alphaR) < 3.5, `bilateral alpha symmetric again (${rec.alphaL.toFixed(1)} vs ${rec.alphaR.toFixed(1)} dB)`);

    // Switching away from bilatasym clears mods.asym and restores prior unilateral view (ADV.ch === 2)
    await page.selectOption('#caseChoice', 'emgtrap');
    assert.equal(await page.evaluate(() => mods.asym || ''), '', 'switching away from bilatasym clears asym');
    assert.equal(await page.evaluate(() => ADV.ch), 2, 'switching from bilatasym to emgtrap restores prior unilateral view');
    await page.selectOption('#caseChoice', 'elderbs');
    assert.equal(await page.evaluate(() => ADV.ch), 2, 'subsequent elderbs stays in unilateral view');
    await ctx.close();
  }

  // Explicit ?bi=1 stays bilateral after leaving bilatasym; unreachable EEG_LESSONS.asymmetry removed
  {
    const { ctx, page } = await openPage(`${BASE_WS}?case=bilatasym&bi=1&blind=1`);
    assert.equal(await page.evaluate(() => ADV.ch), 4, 'bilatasym with ?bi=1 opens bilateral');
    assert.equal(await page.evaluate(() => typeof EEG_LESSONS.asymmetry), 'undefined', 'unreachable asymmetry lesson removed');
    await page.selectOption('#caseChoice', 'emgtrap');
    assert.equal(await page.evaluate(() => ADV.ch), 4, 'explicit ?bi=1 persists when switching away from bilatasym');
    await ctx.close();
  }

  // ===== 1D. Manual TCI pump takeover preserves pathology/artefact & tci nmbMode; cleanup only on deselect/Reset/new case/Induce =====
  const setTarget = async (p, v) => {
    await p.locator('#pTgt').evaluate((el, val) => {
      el.value = String(val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, v);
  };

  // (a) emgtrap: manual target change, Events bolus, and Emerge preserve EMG/diathermy; deselect/Reset/Induce clear case-owned mods
  {
    const { ctx, page } = await openPage(`${BASE_WS}?case=emgtrap&blind=1`);
    await runTo(page, 510);
    const beforeTakeover = await measure(page, 25);
    assert.ok(beforeTakeover.emgMod && beforeTakeover.emgL >= 45, `emgtrap at 510 s has EMG active (${beforeTakeover.emgL?.toFixed(1)} dB)`);

    // Manual propofol target 3.5 -> 3.6 ends script WITHOUT wiping EMG artefact
    await setTarget(page, 3.6);
    assert.deepEqual(
      await page.evaluate(() => ({ story, target: PUMP.target, emg: mods.emg })),
      { story: null, target: 3.6, emg: true },
      'emgtrap manual target takeover ends script while preserving EMG modifier'
    );
    await page.evaluate(() => { paused = true; tlRun(45); dirty = true; });
    const afterTakeover = await measure(page, 25);
    assert.equal(afterTakeover.emgMod, true, 'emgtrap EMG modifier stays on after manual takeover');
    assert.ok(afterTakeover.emgL >= 45, `emgtrap EMG artefact persists after manual takeover (${afterTakeover.emgL?.toFixed(1)} dB)`);
    assert.ok(afterTakeover.bisL > 55, `emgtrap spurious high BIS persists after manual takeover (${afterTakeover.bisL?.toFixed(1)})`);

    // Reset after manual takeover clears case-owned EMG cleanly
    await page.click('#pReset');
    assert.equal(await page.evaluate(() => mods.emg), false, 'Reset after emgtrap manual takeover clears case-owned EMG');

    // Events drawer bolus during emgtrap ends script WITHOUT wiping EMG
    await page.selectOption('#caseChoice', 'emgtrap');
    await runTo(page, 510);
    await page.click('#wsEventsSummary');
    await page.click('#wsEvBolus');
    assert.deepEqual(
      await page.evaluate(() => ({ story, emg: mods.emg })),
      { story: null, emg: true },
      'Events drawer bolus during emgtrap ends script without wiping EMG'
    );

    // Direct Emerge during emgtrap at 600 s ends script WITHOUT wiping EMG/diathermy
    await page.selectOption('#caseChoice', 'emgtrap');
    await runTo(page, 600);
    assert.deepEqual(await page.evaluate(() => ({ emg: mods.emg, dia: mods.diathermy })), { emg: true, dia: true });
    await page.click('#wakeBtn');
    assert.deepEqual(
      await page.evaluate(() => ({ story, emg: mods.emg, dia: mods.diathermy })),
      { story: null, emg: true, dia: true },
      'Emerge during emgtrap ends script without wiping EMG or diathermy'
    );

    // Deselecting emgtrap at 600 s -> Induce clears EMG & diathermy and syncs drawer badge
    await page.selectOption('#caseChoice', 'emgtrap');
    await runTo(page, 600);
    await page.selectOption('#caseChoice', '');
    assert.deepEqual(
      await page.evaluate(() => ({ story, emg: mods.emg, dia: mods.diathermy, elderly: mods.elderly, asym: mods.asym || '', nmbMode: mods.nmbMode })),
      { story: null, emg: false, dia: false, elderly: false, asym: '', nmbMode: 'off' },
      'deselecting emgtrap clears case-owned EMG and diathermy'
    );
    assert.equal((await page.textContent('#wsEventsStatus')).trim(), '', 'Events drawer status badge clears after deselecting emgtrap');
    await page.click('#induceBtn');
    await page.evaluate(() => { paused = true; tlRun(340); dirty = true; });
    const afterEmg = await measure(page, 20);
    assert.equal(afterEmg.emgMod, false, 'Induce after deselecting emgtrap keeps EMG off');
    assert.equal(afterEmg.diaMod, false, 'Induce after deselecting emgtrap keeps diathermy off');
    assert.ok(afterEmg.emgL < 36 && afterEmg.sqiL >= 85, `Induce after deselecting emgtrap yields clean GA (EMG=${afterEmg.emgL?.toFixed(1)}, SQI=${afterEmg.sqiL})`);
    await ctx.close();
  }

  // (b) elderbs: manual target change preserves mods.elderly & nmbMode; normal end -> Induce clears elderly; rewind restores it
  {
    const { ctx, page } = await openPage(`${BASE_WS}?case=elderbs&blind=1`);
    await runTo(page, 360);
    const elderWeak = await measure(page, 25);
    assert.equal(elderWeak.elderly, true, 'elderbs enables elderly during case');

    // Manual propofol target 3.5 -> 3.6 ends script WITHOUT clearing mods.elderly or nmbMode
    await setTarget(page, 3.6);
    assert.deepEqual(
      await page.evaluate(() => ({ story, target: PUMP.target, elderly: mods.elderly, age: PUMP.pt.age, nmbMode: mods.nmbMode })),
      { story: null, target: 3.6, elderly: true, age: 82, nmbMode: 'on' },
      'elderbs manual target takeover preserves elderly phenotype, age 82, and nmbMode'
    );

    // Fresh Induce after manual takeover clears case-owned elderly and nmbMode while preserving patient and Ce
    const ceBeforeTakeoverInduce = await page.evaluate(() => pumpCe());
    await page.click('#induceBtn');
    const afterTakeoverInduce = await page.evaluate(() => ({ ce: pumpCe(), age: PUMP.pt.age, weight: PUMP.pt.weight, elderly: mods.elderly, nmbMode: mods.nmbMode }));
    assert.deepEqual(
      { age: afterTakeoverInduce.age, weight: afterTakeoverInduce.weight, elderly: afterTakeoverInduce.elderly, nmbMode: afterTakeoverInduce.nmbMode },
      { age: 82, weight: 52, elderly: false, nmbMode: 'off' },
      'Induce after elderbs manual takeover clears case-owned elderly and nmbMode without swapping locked patient'
    );
    assert.ok(Math.abs(afterTakeoverInduce.ce - ceBeforeTakeoverInduce) < 0.05, `Ce remains continuous across Induce after takeover (${ceBeforeTakeoverInduce.toFixed(2)} -> ${afterTakeoverInduce.ce.toFixed(2)})`);

    // Direct Induce mid-case with drug on board (at 400 s) clears case-owned elderly/nmbMode WITHOUT swapping patient or jumping Ce
    await page.selectOption('#caseChoice', 'elderbs');
    await runTo(page, 400);
    const beforeInduce = await page.evaluate(() => ({ ce: pumpCe(), mg: PUMP.mg, age: PUMP.pt.age, weight: PUMP.pt.weight }));
    assert.ok(beforeInduce.mg > 50 && Math.abs(beforeInduce.ce - 3.5) < 0.2, `elderbs at 400 s has drug on board (mg=${beforeInduce.mg.toFixed(0)}, Ce=${beforeInduce.ce.toFixed(2)})`);
    await page.click('#induceBtn');
    const afterInduce = await page.evaluate(() => ({ ce: pumpCe(), mg: PUMP.mg, age: PUMP.pt.age, weight: PUMP.pt.weight, elderly: mods.elderly, nmbMode: mods.nmbMode, target: PUMP.target }));
    assert.deepEqual(
      { age: afterInduce.age, weight: afterInduce.weight, elderly: afterInduce.elderly, nmbMode: afterInduce.nmbMode, target: afterInduce.target },
      { age: 82, weight: 52, elderly: false, nmbMode: 'off', target: 6 },
      'Induce mid-case preserves locked patient demographics while clearing case-owned elderly/nmbMode'
    );
    assert.ok(Math.abs(afterInduce.ce - beforeInduce.ce) < 0.05, `Ce remains continuous across Induce (${beforeInduce.ce.toFixed(2)} -> ${afterInduce.ce.toFixed(2)})`);

    // Deselecting elderbs before any drug is given restores default adult patient demographics
    await page.click('#pReset');
    assert.deepEqual(await page.evaluate(() => ({ age: PUMP.pt.age, weight: PUMP.pt.weight, modAge: mods.age })), { age: 40, weight: 70, modAge: 40 }, 'Reset restores default adult demographics after elderbs');
    await page.selectOption('#caseChoice', 'elderbs');
    assert.equal(await page.evaluate(() => PUMP.pt.age), 82, 'elderbs sets age 82');
    await page.selectOption('#caseChoice', '');
    assert.deepEqual(await page.evaluate(() => ({ age: PUMP.pt.age, weight: PUMP.pt.weight, modAge: mods.age })), { age: 40, weight: 70, modAge: 40 }, 'deselecting elderbs before drug is given restores default adult demographics');

    // Run elderbs to normal end -> rewind restores elderly -> Induce clears it -> Reset restores 40 y adult -> Induce yields normal adult alpha
    await page.selectOption('#caseChoice', 'elderbs');
    await runTo(page, 1810);
    assert.deepEqual(
      await page.evaluate(() => ({ story, elderly: mods.elderly, age: PUMP.pt.age })),
      { story: null, elderly: true, age: 82 },
      'elderbs keeps elderly phenotype consistent with age 82 after normal end until Induce/Reset/new case'
    );

    const tEnd = await page.evaluate(() => simT);
    await page.evaluate(t => tlJump(t), tEnd - 1270);
    await page.waitForFunction(() => !TL.busy);
    assert.equal(await page.evaluate(() => story?.case), 'elderbs', 'rewinding after end restores elderbs story');
    assert.equal(await page.evaluate(() => mods.elderly), true, 'rewinding after end restores elderbs older-brain phenotype');
    await page.click('#induceBtn');
    assert.equal(await page.evaluate(() => mods.elderly), false, 'Induce after rewind clears elderbs older-brain phenotype');

    await page.selectOption('#caseChoice', 'elderbs');
    await runTo(page, 1810);
    await page.click('#pReset');
    assert.deepEqual(await page.evaluate(() => ({ age: PUMP.pt.age, weight: PUMP.pt.weight, modAge: mods.age, elderly: mods.elderly })), { age: 40, weight: 70, modAge: 40, elderly: false }, 'Reset after elderbs end restores default adult patient');
    await page.click('#induceBtn');
    await page.evaluate(() => { paused = true; tlRun(340); dirty = true; });
    const afterElder = await measure(page, 25);
    assert.equal(afterElder.elderly, false, 'Induce after Reset runs with normal adult phenotype');
    assert.ok(afterElder.alphaL > elderWeak.alphaL + 4, `Induce after Reset produces normal adult alpha power (${elderWeak.alphaL.toFixed(1)} -> ${afterElder.alphaL.toFixed(1)} dB)`);
    await ctx.close();
  }

  // (c) bilatasym: manual target change preserves mods.asym & 4-ch view; deselect/Reset/Induce clear asym & restore prior 2-ch view
  {
    const { ctx, page } = await openPage(`${BASE_WS}?case=bilatasym&blind=1`);
    await runTo(page, 580);
    assert.equal(await page.evaluate(() => mods.asym), 'R', 'bilatasym at 580 s has right-sided asymmetry active');

    // Manual propofol target 3.5 -> 3.6 ends script WITHOUT wiping right-sided asymmetry or bilateral view
    await setTarget(page, 3.6);
    assert.deepEqual(
      await page.evaluate(() => ({ story, target: PUMP.target, asym: mods.asym, ch: ADV.ch, nmbMode: mods.nmbMode })),
      { story: null, target: 3.6, asym: 'R', ch: 4, nmbMode: 'on' },
      'bilatasym manual target takeover preserves right-sided asymmetry, 4-channel view, and nmbMode'
    );
    await page.evaluate(() => { paused = true; tlRun(45); dirty = true; });
    const afterTakeover = await measure(page, 30);
    assert.equal(afterTakeover.asymMod, 'R', 'bilatasym asymmetry persists after manual takeover');
    assert.ok(afterTakeover.alphaL - afterTakeover.alphaR > 4.5, `bilatasym unilateral R alpha loss persists (${afterTakeover.alphaL.toFixed(1)} vs ${afterTakeover.alphaR.toFixed(1)} dB)`);
    assert.ok(afterTakeover.asym > 20, `bilatasym ASYM > 20% persists after manual takeover (${afterTakeover.asym.toFixed(1)}%)`);

    // Reset after manual takeover clears asym and restores unilateral view
    await page.click('#pReset');
    assert.deepEqual(
      await page.evaluate(() => ({ asym: mods.asym || '', ch: ADV.ch, nmbMode: mods.nmbMode })),
      { asym: '', ch: 2, nmbMode: 'off' },
      'Reset after bilatasym manual takeover clears asym, nmbMode, and restores unilateral view'
    );

    // Deselecting bilatasym at 580 s -> Induce runs cleanly symmetric in unilateral view
    await page.selectOption('#caseChoice', 'bilatasym');
    await runTo(page, 580);
    await page.selectOption('#caseChoice', '');
    assert.deepEqual(
      await page.evaluate(() => ({ story, asym: mods.asym || '', ch: ADV.ch, elderly: mods.elderly, emg: mods.emg, dia: mods.diathermy, nmbMode: mods.nmbMode })),
      { story: null, asym: '', ch: 2, elderly: false, emg: false, dia: false, nmbMode: 'off' },
      'deselecting bilatasym clears asym, case-owned modifiers, and restores unilateral view'
    );
    await page.click('#induceBtn');
    await page.evaluate(() => { paused = true; tlRun(340); dirty = true; });
    const afterBilat = await measure(page, 30);
    assert.equal(afterBilat.asymMod, '', 'Induce after deselecting bilatasym keeps asym cleared');
    assert.ok(Math.abs(afterBilat.asym) < 28, `Induce after deselecting bilatasym is symmetric (ASYM=${afterBilat.asym.toFixed(1)}%)`);
    assert.ok(Math.abs(afterBilat.alphaL - afterBilat.alphaR) < 3.5, `Induce after deselecting bilatasym has symmetric alpha (${afterBilat.alphaL.toFixed(1)} vs ${afterBilat.alphaR.toFixed(1)} dB)`);

    // Direct Induce interruption of bilatasym mid-clamp clears asym and restores unilateral view
    await page.selectOption('#caseChoice', 'bilatasym');
    await runTo(page, 580);
    assert.equal(await page.evaluate(() => mods.asym), 'R');
    await page.click('#induceBtn');
    assert.deepEqual(
      await page.evaluate(() => ({ asym: mods.asym || '', ch: ADV.ch, nmbMode: mods.nmbMode })),
      { asym: '', ch: 2, nmbMode: 'off' },
      'direct Induce interruption of bilatasym clears asym, relaxant, and restores unilateral view'
    );
    await ctx.close();
  }

  // (d) Existing case tci manual takeover parity (nmbMode stays 'on') + user-toggled Events drawer modifier survives takeover & script end
  {
    const { ctx, page } = await openPage(`${BASE_WS}?case=tci&blind=1`);
    await runTo(page, 500);
    assert.equal(await page.evaluate(() => mods.nmbMode), 'on', 'tci at 500 s has nmbMode on');

    // User manually toggles Diathermy via Events drawer during tci
    await page.click('#wsEventsSummary');
    await page.click('#wsEvDia');
    assert.equal(await page.evaluate(() => mods.diathermy), true, 'user toggled diathermy on via Events drawer');

    // Manual propofol target 3.5 -> 3.6 keeps nmbMode === 'on' AND keeps user-toggled diathermy
    await setTarget(page, 3.6);
    assert.deepEqual(
      await page.evaluate(() => ({ story, target: PUMP.target, nmbMode: mods.nmbMode, dia: mods.diathermy })),
      { story: null, target: 3.6, nmbMode: 'on', dia: true },
      'tci manual takeover preserves nmbMode on (matching origin/main) and user-toggled diathermy'
    );

    // Reset clears case-owned nmbMode but NEVER wipes user-toggled diathermy
    await page.click('#pReset');
    assert.deepEqual(
      await page.evaluate(() => ({ nmbMode: mods.nmbMode, dia: mods.diathermy })),
      { nmbMode: 'off', dia: true },
      'Reset clears case-owned nmbMode while preserving user-toggled Events drawer diathermy'
    );

    // User-toggled Events drawer EMG survives normal script end (s.end)
    await page.selectOption('#caseChoice', 'tci');
    await runTo(page, 500);
    await page.click('#wsEvEmg');
    assert.equal(await page.evaluate(() => mods.emg), true, 'user toggled EMG on via Events drawer during tci');
    await runTo(page, 1810);
    assert.deepEqual(
      await page.evaluate(() => ({ story, emg: mods.emg })),
      { story: null, emg: true },
      'user-toggled Events drawer EMG survives normal script end'
    );
    await ctx.close();
  }

  // ===== 2. Scripted Quiz mode (?case=<id>&quiz=1) on /workshop/ and / without leaking answers =====
  const quizRuns = [
    {
      id: 'emgtrap',
      base: BASE_WS,
      cps: [
        { t: 515, ans: { phase: 1, pattern: 1, action: 1 }, note: /EMG trap/i, bisText: /EMG \d+ dB/ },
        { t: 630, ans: { phase: 1, pattern: 1, action: 1 }, note: /diathermy/i, bisText: /SQI \d+%/ },
        { t: 1285, ans: { phase: 3, pattern: 0, action: 0 }, note: /True emergence/i, bisText: /Hidden BIS/ },
      ],
    },
    {
      id: 'elderbs',
      base: BASE_WS,
      cps: [
        { t: 365, ans: { phase: 1, pattern: 2, action: 0 }, note: /weak-alpha/i, bisText: /Hidden BIS/ },
        { t: 545, ans: { phase: 2, pattern: 2, action: 2 }, note: /burst suppression/i, bisText: /SR \d+%/ },
        { t: 1285, ans: { phase: 3, pattern: 0, action: 0 }, note: /anaesthetic has stopped/i, bisText: /Hidden BIS/ },
      ],
    },
    {
      id: 'bilatasym',
      base: BASE_WS,
      cps: [
        { t: 355, ans: { phase: 1, pattern: 0, action: 0 }, note: /Symmetric bilateral baseline/i, bisText: /ASYM \d+%/ },
        { t: 585, ans: { phase: 1, pattern: 3, action: 3 }, note: /Unilateral hemispheric asymmetry/i, bisText: /ASYM \d+%/ },
        { t: 1325, ans: { phase: 3, pattern: 0, action: 0 }, note: /Symmetric bilateral emergence/i, bisText: /ASYM \d+%/ },
      ],
    },
  ];

  for (const run of quizRuns) {
    const { ctx, page } = await openPage(`${run.base}?case=${run.id}&quiz=1`);
    // Zero answer leaks before first checkpoint
    const init = await page.evaluate(() => ({
      url: location.search,
      cap: $('storyCap').textContent,
      masked: masked(),
      qOn: qz.on,
      qCase: qz.case,
      names: [...caseChoice.options].filter(o => o.value).map(o => o.textContent),
      shareDisabled: $('shareBtn').disabled,
      alphaDisabled: $('wsAlpha')?.disabled ?? true,
      pumpHidden: $('pumpCtl').hidden || getComputedStyle($('pumpCtl')).display === 'none',
    }));
    assert.ok(!/case=|quiz=/.test(init.url), `${run.id}: URL stripped (${init.url})`);
    assert.equal(init.cap, '', `${run.id}: step caption hidden in quiz`);
    assert.equal(init.masked, true, `${run.id}: monitor masked in quiz`);
    assert.equal(init.qOn, true);
    assert.equal(init.qCase, run.id);
    assert.deepEqual(init.names, ['Case A', 'Case B', 'Case C', 'Case D', 'Case E', 'Case F', 'Case G'], `${run.id}: neutral case letters A-G`);
    assert.equal(init.shareDisabled, true, `${run.id}: Share locked during quiz`);
    assert.equal(init.alphaDisabled, true, `${run.id}: Alpha dropout locked during quiz`);
    assert.equal(init.pumpHidden, true, `${run.id}: pump hidden during quiz`);

    for (let i = 0; i < run.cps.length; i++) {
      const cp = run.cps[i];
      await runTo(page, cp.t);
      await cpOpen(page);
      assert.equal(await page.evaluate(() => paused), true, `${run.id} CP${i + 1}: paused at checkpoint`);
      assert.ok(await page.locator('#shareBtn').isDisabled(), `${run.id} CP${i + 1}: Share stays locked`);
      assert.ok(await page.locator('#revealBtn').isDisabled(), `${run.id} CP${i + 1}: Reveal locked while asking`);
      assert.ok(await page.locator('#blindBtn').isDisabled(), `${run.id} CP${i + 1}: Blind locked while asking`);
      // Ensure case label is NOT leaked in the question card before checking
      const qCardText = await page.textContent('#quizCard');
      assert.ok(!/EMG \/ diathermy trap|Frail elderly|carotid hypoperfusion/i.test(qCardText), `${run.id} CP${i + 1}: question card does not leak case title`);
      // Ensure /workshop/ Events & artefacts drawer stays locked and leaks zero active artefact state in quiz
      if (run.base === BASE_WS) {
        assert.equal((await page.textContent('#wsEventsStatus')).trim(), 'Locked in quiz', `${run.id} CP${i + 1}: Events drawer status stays Locked in quiz`);
        for (const id of ['#wsEvStim', '#wsEvBolus', '#wsEvEmg', '#wsEvDia']) {
          assert.equal(await page.locator(id).getAttribute('aria-pressed'), 'false', `${run.id} CP${i + 1}: ${id} does not leak pressed state`);
          assert.ok(await page.locator(id).isDisabled(), `${run.id} CP${i + 1}: ${id} stays disabled`);
        }
      }

      await answer(page, cp.ans);
      assert.match(await page.textContent('#quizTitle'), /3 of 3/, `${run.id} CP${i + 1}: marked 3 of 3`);
      assert.match(await page.textContent('.quiz-note'), cp.note, `${run.id} CP${i + 1}: clinical pearl shown`);
      assert.match(await page.textContent('.quiz-bis'), cp.bisText, `${run.id} CP${i + 1}: hidden BIS readout shown`);
      assert.ok(await page.locator('#pumpCtl').isVisible(), `${run.id} CP${i + 1}: pump visible on reveal`);
      for (const ctl of await page.locator('#pumpCtl :is(button, input, select)').all()) {
        assert.ok(await ctl.isDisabled(), `${run.id} CP${i + 1}: pump control stays disabled on reveal`);
      }
      assert.ok(await page.locator('#shareBtn').isDisabled(), `${run.id} CP${i + 1}: Share stays locked on reveal`);

      await page.click('#quizNext');
      await page.waitForFunction(() => $('quizCard').hidden);
      assert.equal(await page.evaluate(() => paused), false, `${run.id} CP${i + 1}: Continue resumes`);
    }

    await runTo(page, 1810);
    await page.waitForSelector('#quizScore');
    assert.equal((await page.textContent('#quizScore')).trim(), 'You scored 9 of 9.', `${run.id}: full quiz score 9 of 9`);
    assert.match(await page.textContent('#quizCard'), /Synthetic teaching simulation only/i, `${run.id}: synthetic disclaimer in summary`);
    await ctx.close();
  }

  // ===== 3. Main page (/) quiz mode must NOT leak active overlays in #liveAdjustmentState / #eegExamples =====
  for (const [id, atT] of [['emgtrap', 515], ['elderbs', 365], ['bilatasym', 585]]) {
    const { ctx, page } = await openPage(`${BASE_MAIN}?case=${id}&quiz=1`);
    await runTo(page, atT);
    await cpOpen(page);
    const leak = await page.evaluate(() => ({
      liveState: $('liveAdjustmentState').textContent,
      examplesHidden: getComputedStyle($('eegExamples')).display === 'none',
      stimDisabled: $('stimBtn').disabled,
      playDisabled: $('examplePlay').disabled,
    }));
    assert.equal(leak.liveState, '', `main page ${id}: #liveAdjustmentState must not leak active overlays during quiz`);
    assert.equal(leak.examplesHidden, true, `main page ${id}: #eegExamples hidden while asking`);
    assert.equal(leak.stimDisabled, true, `main page ${id}: #stimBtn locked in quiz`);
    assert.equal(leak.playDisabled, true, `main page ${id}: #examplePlay locked in quiz`);
    await ctx.close();
  }

  // ===== 4. Responsive rendering across desktop, iPad portrait/landscape, phone portrait/landscape =====
  const responsiveMatrix = [
    { name: 'desktop', w: 1366, h: 1024, touch: false, id: 'bilatasym', cpT: 585, noCardScroll: true },
    { name: 'ipad-portrait', w: 820, h: 1180, touch: true, id: 'elderbs', cpT: 545, noCardScroll: true },
    { name: 'ipad-landscape', w: 1180, h: 820, touch: true, id: 'emgtrap', cpT: 515, noCardScroll: true },
    { name: 'phone-portrait', w: 375, h: 812, touch: true, id: 'emgtrap', cpT: 515, noCardScroll: false },
    { name: 'phone-landscape', w: 844, h: 390, touch: true, id: 'bilatasym', cpT: 585, noCardScroll: false },
  ];

  for (const vp of responsiveMatrix) {
    const { ctx, page } = await openPage(`${BASE_WS}?case=${vp.id}&quiz=1`, vp.w, vp.h, vp.touch);
    await runTo(page, vp.cpT);
    await cpOpen(page);
    await raf(page);

    const geom = await page.evaluate(() => {
      const r = sel => {
        const b = document.querySelector(sel).getBoundingClientRect();
        return { x: b.x, y: b.y, r: b.right, b: b.bottom, w: b.width, h: b.height };
      };
      const adv = r('#advWrap'), card = r('#quizCard'), chk = r('#quizCheck');
      const overlapX = Math.max(0, Math.min(adv.r, card.r) - Math.max(adv.x, card.x));
      const overlapY = Math.max(0, Math.min(adv.b, card.b) - Math.max(adv.y, card.y));
      const col = $('quizCard').closest('.panel');
      return {
        overlap: overlapX * overlapY,
        overflowX: document.documentElement.scrollWidth - innerWidth,
        cardScroll: $('quizCard').scrollHeight - $('quizCard').clientHeight,
        colScroll: col ? col.scrollHeight - col.clientHeight : 0,
        chk,
        adv,
      };
    });

    assert.equal(geom.overlap, 0, `${vp.name} (${vp.w}x${vp.h}): quiz card does not cover BIS Advance`);
    assert.ok(geom.overflowX <= 1, `${vp.name} (${vp.w}x${vp.h}): zero horizontal overflow (${geom.overflowX})`);
    assert.ok(geom.chk.h >= 44, `${vp.name} (${vp.w}x${vp.h}): Check answers button >= 44 px (${geom.chk.h})`);
    if (vp.noCardScroll) {
      assert.ok(geom.chk.b <= vp.h + 1 && geom.chk.y >= 0, `${vp.name}: Check answers in view (${JSON.stringify(geom.chk)})`);
      assert.ok(geom.cardScroll <= 1 && geom.colScroll <= 1, `${vp.name}: no internal card scroll (${geom.cardScroll}, ${geom.colScroll})`);
    }
    await ctx.close();
  }

  assert.deepEqual(errors, [], `zero page errors (saw: ${errors.join('; ')})`);
  console.log('PASS workshop blinded cases pack: emgtrap, elderbs, bilatasym across blinded exploration, quiz mode (zero leaks, all locks preserved), and 5 responsive viewports');
} finally {
  await browser.close();
}

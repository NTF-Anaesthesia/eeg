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
    assert.ok(bs.srL > 2, `elderbs transitions into burst suppression (SR=${bs.srL?.toFixed(1)}%)`);
    assert.ok(bs.bisL < 46, `elderbs BIS drops during burst suppression (${bs.bisL?.toFixed(1)})`);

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

    // Switching away from bilatasym clears mods.asym
    await page.selectOption('#caseChoice', 'tci');
    assert.equal(await page.evaluate(() => mods.asym || ''), '', 'switching away from bilatasym clears asym');
    await ctx.close();
  }

  // ===== 1D. Case-owned modifier cleanup on deselect -> Induce, normal end -> Induce, direct Induce/Emerge, and rewind =====
  {
    // (a) bilatasym at 580 s -> choose blank case -> press Induce: mods.asym and nmbMode clear cleanly
    const { ctx, page } = await openPage(`${BASE_WS}?case=bilatasym&blind=1`);
    await runTo(page, 580);
    assert.equal(await page.evaluate(() => mods.asym), 'R', 'bilatasym at 580 s has right-sided asymmetry active');
    await page.selectOption('#caseChoice', '');
    assert.deepEqual(
      await page.evaluate(() => ({ story, asym: mods.asym || '', elderly: mods.elderly, emg: mods.emg, dia: mods.diathermy, nmbMode: mods.nmbMode })),
      { story: null, asym: '', elderly: false, emg: false, dia: false, nmbMode: 'off' },
      'deselecting bilatasym clears asym and case-owned modifiers'
    );
    await page.click('#induceBtn');
    await page.evaluate(() => { paused = true; tlRun(340); dirty = true; });
    const afterBilat = await measure(page, 30);
    assert.equal(afterBilat.asymMod, '', 'Induce after deselecting bilatasym keeps asym cleared');
    assert.ok(Math.abs(afterBilat.asym) < 28, `Induce after deselecting bilatasym is symmetric (ASYM=${afterBilat.asym.toFixed(1)}%)`);
    assert.ok(Math.abs(afterBilat.alphaL - afterBilat.alphaR) < 3.5, `Induce after deselecting bilatasym has symmetric alpha (${afterBilat.alphaL.toFixed(1)} vs ${afterBilat.alphaR.toFixed(1)} dB)`);

    // Direct Induce interruption of bilatasym mid-clamp clears asym
    await page.selectOption('#caseChoice', 'bilatasym');
    await runTo(page, 580);
    assert.equal(await page.evaluate(() => mods.asym), 'R');
    await page.click('#induceBtn');
    assert.equal(await page.evaluate(() => mods.asym || ''), '', 'direct Induce interruption of bilatasym clears asym');
    assert.equal(await page.evaluate(() => mods.nmbMode), 'off', 'direct Induce interruption clears case relaxant');
    await ctx.close();
  }

  {
    // (b) emgtrap at 600 s -> choose blank case -> press Induce: EMG & diathermy both cleared (and drawer syncs)
    const { ctx, page } = await openPage(`${BASE_WS}?case=emgtrap&blind=1`);
    await runTo(page, 600);
    assert.deepEqual(await page.evaluate(() => ({ emg: mods.emg, dia: mods.diathermy })), { emg: true, dia: true }, 'emgtrap at 600 s has EMG and diathermy on');
    await page.selectOption('#caseChoice', '');
    assert.deepEqual(
      await page.evaluate(() => ({ story, emg: mods.emg, dia: mods.diathermy, elderly: mods.elderly, asym: mods.asym || '', nmbMode: mods.nmbMode })),
      { story: null, emg: false, dia: false, elderly: false, asym: '', nmbMode: 'off' },
      'deselecting emgtrap clears EMG and diathermy'
    );
    assert.equal((await page.textContent('#wsEventsStatus')).trim(), '', 'Events drawer status badge clears after deselecting emgtrap');
    await page.click('#induceBtn');
    await page.evaluate(() => { paused = true; tlRun(340); dirty = true; });
    const afterEmg = await measure(page, 20);
    assert.equal(afterEmg.emgMod, false, 'Induce after deselecting emgtrap keeps EMG off');
    assert.equal(afterEmg.diaMod, false, 'Induce after deselecting emgtrap keeps diathermy off');
    assert.ok(afterEmg.emgL < 36 && afterEmg.sqiL >= 85, `Induce after deselecting emgtrap yields clean GA (EMG=${afterEmg.emgL?.toFixed(1)}, SQI=${afterEmg.sqiL})`);

    // Direct Emerge interruption of emgtrap mid-artefact clears EMG and diathermy
    await page.selectOption('#caseChoice', 'emgtrap');
    await runTo(page, 600);
    assert.deepEqual(await page.evaluate(() => ({ emg: mods.emg, dia: mods.diathermy })), { emg: true, dia: true });
    await page.click('#wakeBtn');
    assert.deepEqual(await page.evaluate(() => ({ emg: mods.emg, dia: mods.diathermy, nmbMode: mods.nmbMode })), { emg: false, dia: false, nmbMode: 'off' },
      'direct Emerge interruption of emgtrap clears EMG, diathermy, and relaxant');
    await ctx.close();
  }

  {
    // (c) elderbs run to normal end -> press Induce: older-brain phenotype cleared; rewind back restores it
    const { ctx, page } = await openPage(`${BASE_WS}?case=elderbs&blind=1`);
    await runTo(page, 360);
    const elderWeak = await measure(page, 25);
    assert.equal(elderWeak.elderly, true, 'elderbs enables elderly during case');
    await runTo(page, 1810);
    assert.deepEqual(
      await page.evaluate(() => ({ story, elderly: mods.elderly, emg: mods.emg, dia: mods.diathermy, asym: mods.asym || '' })),
      { story: null, elderly: false, emg: false, dia: false, asym: '' },
      'elderbs clears older-brain phenotype when case ends normally'
    );

    // Rewinding timeline back into elderbs restores older-brain phenotype, then Induce clears it again
    const tEnd = await page.evaluate(() => simT);
    await page.evaluate(t => tlJump(t), tEnd - 1270);
    await page.waitForFunction(() => !TL.busy);
    assert.equal(await page.evaluate(() => story?.case), 'elderbs', 'rewinding after end restores elderbs story');
    assert.equal(await page.evaluate(() => mods.elderly), true, 'rewinding after end restores elderbs older-brain phenotype');
    await page.click('#induceBtn');
    assert.equal(await page.evaluate(() => mods.elderly), false, 'Induce after rewind clears elderbs older-brain phenotype');

    // Run to normal end again, then Induce and verify normal adult GA alpha (not older-brain attenuated)
    await page.selectOption('#caseChoice', 'elderbs');
    await runTo(page, 1810);
    assert.equal(await page.evaluate(() => mods.elderly), false, 'second normal end clears elderly flag');
    await page.click('#induceBtn');
    await page.evaluate(() => { paused = true; tlRun(340); dirty = true; });
    const afterElder = await measure(page, 25);
    assert.equal(afterElder.elderly, false, 'Induce after elderbs end runs with normal adult phenotype');
    assert.ok(afterElder.alphaL > elderWeak.alphaL + 4, `Induce after elderbs end produces normal adult alpha power (${elderWeak.alphaL.toFixed(1)} -> ${afterElder.alphaL.toFixed(1)} dB)`);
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

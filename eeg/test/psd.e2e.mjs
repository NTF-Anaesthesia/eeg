// Playwright E2E test for the opt-in live 0-30 Hz Power Spectrum (PSD) / CSA panel.
// Verifies collapsed-by-default behaviour, toggle open/close, PSD <-> CSA switching, live canvas updates,
// SEF95 & MF consistency with active monitors, bilateral L/R support, and responsive layouts on phone/iPad/desktop.
// Run with a static server in the repo root: PORT=8080 node eeg/test/psd.e2e.mjs
import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright/index.mjs');
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const BASE = `http://localhost:${process.env.PORT || 8080}`;
const errors = [];

async function openPage(urlPath, width, height, touch = false) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${urlPath} ${width}x${height}: ${e.message}`));
  await page.goto(BASE + urlPath);
  await page.waitForFunction(() => typeof TL !== 'undefined' && TL.t0 !== null && COLS.length > 10 && typeof ADV !== 'undefined' && ADV.built);
  return { ctx, page };
}

const raf = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

try {
  // 1. Main page (/eeg/) at desktop 1366x1024: collapsed by default, toggle open/close, PSD <-> CSA, live updates, SEF/MF match
  {
    const { ctx, page } = await openPage('/eeg/', 1366, 1024);

    // Collapsed/off by default
    assert.equal(await page.locator('#psdToggle').getAttribute('aria-pressed'), 'false', 'PSD toggle off by default');
    assert.equal(await page.locator('#psdToggle').getAttribute('aria-expanded'), 'false', 'PSD panel collapsed by default');
    assert.ok(await page.locator('#psdPanel').isHidden(), 'PSD panel hidden by default');
    assert.equal(await page.locator('#monitor').getAttribute('data-psd'), null, 'no data-psd attribute when collapsed');

    // Open PSD panel
    await page.click('#psdToggle');
    await page.waitForSelector('#psdPanel:not([hidden])');
    await raf(page);
    assert.equal(await page.locator('#psdToggle').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#psdToggle').getAttribute('aria-expanded'), 'true');
    assert.equal(await page.locator('#monitor').getAttribute('data-psd'), 'open');

    // Panel sits cleanly outside the monitor bezel (never overlapping #advWrap)
    const geom = await page.evaluate(() => {
      const m = document.getElementById('advWrap').getBoundingClientRect();
      const p = document.getElementById('psdPanel').getBoundingClientRect();
      const c = document.getElementById('cPsd').getBoundingClientRect();
      return { m, p, c, overflow: document.documentElement.scrollWidth > innerWidth + 1 };
    });
    assert.ok(geom.p.top >= geom.m.bottom - 1, `PSD panel below monitor bezel (${geom.p.top} >= ${geom.m.bottom})`);
    assert.ok(geom.c.width > 400 && geom.c.height >= 140, `PSD canvas has usable dimensions (${geom.c.width}x${geom.c.height})`);
    assert.equal(geom.overflow, false, 'desktop open PSD has no horizontal overflow');

    // Live updates & state shift (Awake -> Propofol GA)
    await page.evaluate(() => {
      setSpeed(5);
      if (paused) $('pause').click();
    });
    const beforeSnap = await page.evaluate(() => ({
      frames: Number(document.getElementById('psdPanel').dataset.frames),
      img: document.getElementById('cPsd').toDataURL(),
      sef: parseFloat(document.getElementById('psdPanel').dataset.sef),
    }));
    await page.waitForFunction((f0) => Number(document.getElementById('psdPanel').dataset.frames) >= f0 + 2, beforeSnap.frames, { timeout: 6000 });

    // Induce propofol GA and advance simulation to verify live canvas updates + SEF95/MF marker consistency
    const gaStartT = await page.evaluate(() => {
      const tStart = simT;
      depth = 0.57;
      $('depth').value = 57;
      applyTarget();
      snapAll();
      step(90 * FS);
      stepR(90 * FS);
      simT += 90;
      paused = true;
      dirty = true;
      return tStart;
    });
    await raf(page);

    const gaCheck = await page.evaluate(() => {
      const p = document.getElementById('psdPanel');
      const sefPsd = parseFloat(p.dataset.sef);
      const mfPsd = parseFloat(p.dataset.mf);
      const advSef = parseInt(document.getElementById('aSefL').textContent, 10);
      const advMf = parseInt(document.getElementById('aMfL').textContent, 10);
      return {
        frames: Number(p.dataset.frames),
        img: document.getElementById('cPsd').toDataURL(),
        sefPsd,
        mfPsd,
        sefTxt: document.getElementById('psdSefVal').textContent,
        mfTxt: document.getElementById('psdMfVal').textContent,
        advSef,
        advMf,
        engineSef: lastSef,
        engineMf: lastMf,
      };
    });
    assert.ok(gaCheck.frames > beforeSnap.frames, 'canvas frame counter advanced live');
    assert.notEqual(gaCheck.img, beforeSnap.img, 'canvas bitmap updated from awake to propofol GA');
    assert.ok(gaCheck.sefPsd < beforeSnap.sef - 2, `GA SEF95 (${gaCheck.sefPsd}) dropped below awake (${beforeSnap.sef})`);
    assert.ok(Math.abs(gaCheck.sefPsd - gaCheck.engineSef) < 0.05, 'PSD SEF95 matches engine lastSef');
    assert.ok(Math.abs(gaCheck.mfPsd - gaCheck.engineMf) < 0.05, 'PSD MF matches engine lastMf');
    assert.equal(Math.round(gaCheck.sefPsd), gaCheck.advSef, `PSD SEF95 (${gaCheck.sefPsd}) matches BIS Advance readout (${gaCheck.advSef})`);
    assert.equal(Math.round(gaCheck.mfPsd), gaCheck.advMf, `PSD MF (${gaCheck.mfPsd}) matches BIS Advance readout (${gaCheck.advMf})`);
    assert.equal(gaCheck.sefTxt, gaCheck.engineSef.toFixed(1) + ' Hz');
    assert.equal(gaCheck.mfTxt, gaCheck.engineMf.toFixed(1) + ' Hz');

    // Switch PSD -> CSA waterfall mode and verify canvas redraws distinctly
    const psdImg = gaCheck.img;
    await page.click('#psdModeSeg [data-psd-mode="csa"]');
    await raf(page);
    assert.equal(await page.locator('#psdPanel').getAttribute('data-mode'), 'csa');
    assert.equal(await page.locator('#psdModeSeg [data-psd-mode="csa"]').getAttribute('aria-pressed'), 'true');
    const csaImg = await page.evaluate(() => document.getElementById('cPsd').toDataURL());
    assert.notEqual(csaImg, psdImg, 'CSA waterfall renders distinct canvas output from PSD curve');

    // Switch back to PSD
    await page.click('#psdModeSeg [data-psd-mode="psd"]');
    await raf(page);
    assert.equal(await page.locator('#psdPanel').getAttribute('data-mode'), 'psd');

    // Paused BIS Advance case review: mouse click and keyboard scrubbing refresh both PSD and CSA plots & markers
    await page.evaluate(() => {
      paused = true;
      ADV.disc = true;
      ADV.alarmDirty = true;
      advInval();
    });
    await raf(page);
    await page.click('#aMenu');
    await page.click('[data-a="m_review"]');
    await page.click('[data-a="rvopen"]');
    await raf(page);

    const readReviewState = () => page.evaluate(() => {
      const p = document.getElementById('psdPanel');
      const v = advSideVals('L');
      return {
        paused,
        dirty,
        mode: p.dataset.mode,
        frames: Number(p.dataset.frames),
        img: document.getElementById('cPsd').toDataURL(),
        reviewT: ADV.review ? ADV.review.t : null,
        epochSef: v ? v.sef : null,
        epochMf: v ? v.mf : null,
        psdSef: parseFloat(p.dataset.sef),
        psdMf: parseFloat(p.dataset.mf),
        sefTxt: document.getElementById('psdSefVal').textContent,
        mfTxt: document.getElementById('psdMfVal').textContent,
        advSef: parseInt(document.getElementById('aSefL').textContent, 10),
        advMf: parseInt(document.getElementById('aMfL').textContent, 10),
        bands: document.getElementById('psdBands').textContent,
      };
    });

    const clickReviewTime = async (targetT) => {
      const pt = await page.evaluate((t) => {
        const r = document.getElementById('advCv').getBoundingClientRect();
        const vx = ADV_X + ((t - ADV.d.tL) / ADV.d.win) * ADV_PX;
        return {
          x: r.left + (vx / 1246) * r.width,
          y: r.top + (220 / 779) * r.height,
        };
      }, targetT);
      await page.mouse.click(pt.x, pt.y);
      await raf(page);
    };

    const assertReviewSync = (st, label) => {
      assert.equal(st.paused, true, `${label}: simulator remains paused`);
      assert.equal(st.dirty, false, `${label}: dirty flag stays false (no live tick)`);
      assert.ok(Math.abs(st.psdSef - st.epochSef) < 0.05, `${label}: panel SEF95 (${st.psdSef}) matches selected epoch (${st.epochSef})`);
      assert.ok(Math.abs(st.psdMf - st.epochMf) < 0.05, `${label}: panel MF (${st.psdMf}) matches selected epoch (${st.epochMf})`);
      assert.equal(Math.round(st.psdSef), st.advSef, `${label}: panel SEF95 matches BIS Advance bezel #aSefL`);
      assert.equal(Math.round(st.psdMf), st.advMf, `${label}: panel MF matches BIS Advance bezel #aMfL`);
      assert.equal(st.sefTxt, st.epochSef.toFixed(1) + ' Hz', `${label}: #psdSefVal matches epoch SEF95`);
      assert.equal(st.mfTxt, st.epochMf.toFixed(1) + ' Hz', `${label}: #psdMfVal matches epoch MF`);
    };

    const awakeReviewT = gaStartT - 60;
    const gaReviewT = gaStartT + 70;
    const nearTransitionT = gaStartT + 10;

    for (const mode of ['psd', 'csa']) {
      await page.click(`#psdModeSeg [data-psd-mode="${mode}"]`);
      await raf(page);

      // Mouse scrub to awake epoch
      await clickReviewTime(awakeReviewT);
      const awakeSt = await readReviewState();
      assert.equal(awakeSt.mode, mode);
      assertReviewSync(awakeSt, `paused review ${mode} mouse->awake`);

      // Mouse scrub to propofol GA epoch
      await clickReviewTime(gaReviewT);
      const gaSt = await readReviewState();
      assertReviewSync(gaSt, `paused review ${mode} mouse->GA`);
      assert.ok(gaSt.frames > awakeSt.frames, `paused review ${mode} mouse scrub refreshed canvas`);
      assert.notEqual(gaSt.img, awakeSt.img, `paused review ${mode} mouse scrub redrew canvas bitmap`);
      assert.ok(gaSt.psdSef < awakeSt.psdSef - 5, `paused review ${mode} mouse scrub SEF95 dropped (${awakeSt.psdSef} -> ${gaSt.psdSef})`);

      // Keyboard scrub (ArrowLeft across GA -> awake transition, then ArrowRight back into GA)
      await clickReviewTime(nearTransitionT);
      const beforeLeft = await readReviewState();
      assertReviewSync(beforeLeft, `paused review ${mode} pre-ArrowLeft`);
      for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowLeft');
      await raf(page);
      const afterLeft = await readReviewState();
      assertReviewSync(afterLeft, `paused review ${mode} ArrowLeft->awake`);
      assert.ok(afterLeft.reviewT < beforeLeft.reviewT - 10, `paused review ${mode} ArrowLeft moved cursor earlier`);
      assert.ok(afterLeft.frames >= beforeLeft.frames + 8, `paused review ${mode} ArrowLeft refreshed canvas on each press`);
      assert.notEqual(afterLeft.img, beforeLeft.img, `paused review ${mode} ArrowLeft redrew canvas bitmap`);
      assert.ok(afterLeft.psdSef > beforeLeft.psdSef + 5, `paused review ${mode} ArrowLeft SEF95 rose into awake (${beforeLeft.psdSef} -> ${afterLeft.psdSef})`);

      for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
      await raf(page);
      const afterRight = await readReviewState();
      assertReviewSync(afterRight, `paused review ${mode} ArrowRight->GA`);
      assert.ok(afterRight.reviewT > afterLeft.reviewT + 10, `paused review ${mode} ArrowRight moved cursor later`);
      assert.ok(afterRight.frames >= afterLeft.frames + 8, `paused review ${mode} ArrowRight refreshed canvas on each press`);
      assert.notEqual(afterRight.img, afterLeft.img, `paused review ${mode} ArrowRight redrew canvas bitmap`);
      assert.ok(afterRight.psdSef < afterLeft.psdSef - 5, `paused review ${mode} ArrowRight SEF95 dropped back into GA (${afterLeft.psdSef} -> ${afterRight.psdSef})`);
    }

    // Exit case review and restore live sensor state
    await page.click('#aExitRv');
    await page.evaluate(() => {
      ADV.disc = false;
      ADV.alarmDirty = true;
      advInval();
    });
    await page.click('#psdModeSeg [data-psd-mode="psd"]');
    await raf(page);
    assert.equal(await page.evaluate(() => !!ADV.review), false, 'exited BIS Advance case review');

    // Bilateral mode on BIS Advance: panel and bezel stay synchronized in both directions
    await page.click('#channelChoice [data-ch="4"]');
    await page.evaluate(() => {
      depth = 0.05;
      $('depth').value = 5;
      mods.asym = 'R';
      applyTarget();
      snapAll();
      step(45 * FS);
      stepR(45 * FS);
      simT += 45;
      dirty = true;
    });
    await raf(page);
    assert.ok(await page.locator('#psdSideSeg').isVisible(), 'hemisphere L/R selector shown in bilateral mode');

    // Initially synchronized on L
    const leftBezel = await page.evaluate(() => ({
      hemi: ADV.hemi,
      badge: document.getElementById('aBadgeLow').textContent.trim(),
      side: document.getElementById('psdPanel').dataset.side,
      sefPsd: parseFloat(document.getElementById('psdPanel').dataset.sef),
      mfPsd: parseFloat(document.getElementById('psdPanel').dataset.mf),
      advSef: parseInt(document.getElementById('aSefL').textContent, 10),
      advMf: parseInt(document.getElementById('aMfL').textContent, 10),
    }));
    assert.equal(leftBezel.hemi, 'L');
    assert.equal(leftBezel.badge, 'L');
    assert.equal(leftBezel.side, 'L');
    assert.equal(Math.round(leftBezel.sefPsd), leftBezel.advSef, 'bilateral L PSD SEF95 matches visible bezel #aSefL');
    assert.equal(Math.round(leftBezel.mfPsd), leftBezel.advMf, 'bilateral L PSD MF matches visible bezel #aMfL');

    // Selecting R in the PSD panel synchronizes the BIS Advance bezel to R
    await page.click('#psdSideSeg [data-psd-side="R"]');
    await raf(page);
    const rightMatch = await page.evaluate(() => ({
      hemi: ADV.hemi,
      badge: document.getElementById('aBadgeLow').textContent.trim(),
      lrChecked: document.getElementById('aLr').getAttribute('aria-checked'),
      side: document.getElementById('psdPanel').dataset.side,
      sefPsd: parseFloat(document.getElementById('psdPanel').dataset.sef),
      mfPsd: parseFloat(document.getElementById('psdPanel').dataset.mf),
      advSef: parseInt(document.getElementById('aSefL').textContent, 10),
      advMf: parseInt(document.getElementById('aMfL').textContent, 10),
      sefR: R.lastSef,
      mfR: R.lastMf,
    }));
    assert.equal(rightMatch.side, 'R');
    assert.equal(rightMatch.hemi, 'R', 'clicking R in PSD panel updates ADV.hemi to R');
    assert.equal(rightMatch.badge, 'R', 'BIS Advance bezel #aBadgeLow updates to R');
    assert.equal(rightMatch.lrChecked, 'true', 'BIS Advance bezel #aLr switch reflects R');
    assert.ok(Math.abs(rightMatch.sefPsd - rightMatch.sefR) < 0.05, 'R side PSD SEF95 matches R.lastSef');
    assert.ok(Math.abs(rightMatch.mfPsd - rightMatch.mfR) < 0.05, 'R side PSD MF matches R.lastMf');
    assert.equal(Math.round(rightMatch.sefPsd), rightMatch.advSef, 'R side PSD SEF95 matches visible bezel #aSefL');
    assert.equal(Math.round(rightMatch.mfPsd), rightMatch.advMf, 'R side PSD MF matches visible bezel #aMfL');
    assert.ok(
      Math.abs(leftBezel.sefPsd - rightMatch.sefPsd) > 1 || Math.abs(leftBezel.mfPsd - rightMatch.mfPsd) > 1,
      'asymmetry created distinct L and R spectral metrics for sync check'
    );

    // Clicking the BIS Advance bezel L|R switch synchronizes the PSD panel back to L
    await page.click('#aLr');
    await raf(page);
    const backToLeft = await page.evaluate(() => ({
      hemi: ADV.hemi,
      badge: document.getElementById('aBadgeLow').textContent.trim(),
      side: document.getElementById('psdPanel').dataset.side,
      lPressed: document.querySelector('#psdSideSeg [data-psd-side="L"]').getAttribute('aria-pressed'),
      sefPsd: parseFloat(document.getElementById('psdPanel').dataset.sef),
      mfPsd: parseFloat(document.getElementById('psdPanel').dataset.mf),
      advSef: parseInt(document.getElementById('aSefL').textContent, 10),
      advMf: parseInt(document.getElementById('aMfL').textContent, 10),
    }));
    assert.equal(backToLeft.hemi, 'L');
    assert.equal(backToLeft.badge, 'L');
    assert.equal(backToLeft.side, 'L', 'clicking bezel #aLr updates PSD panel back to L');
    assert.equal(backToLeft.lPressed, 'true');
    assert.equal(Math.round(backToLeft.sefPsd), backToLeft.advSef, 'bezel->panel L SEF95 matches');
    assert.equal(Math.round(backToLeft.mfPsd), backToLeft.advMf, 'bezel->panel L MF matches');

    // Clear asymmetry and check BIS Vista, SedLine (including suppression, artefact, blanked sensors), and Classic
    await page.evaluate(() => {
      mods.asym = '';
      depth = 0.57;
      $('depth').value = 57;
      applyTarget();
      snapAll();
      step(30 * FS);
      stepR(30 * FS);
      simT += 30;
      dirty = true;
    });
    await raf(page);

    for (const [skin, wrapId] of [['vista', 'vistaWrap'], ['sedline', 'sedWrap'], ['classic', 'classicWrap']]) {
      await page.selectOption('#monitorChoice', skin);
      await raf(page);
      const res = await page.evaluate((id) => {
        const w = document.getElementById(id).getBoundingClientRect();
        const p = document.getElementById('psdPanel').getBoundingClientRect();
        return {
          separated: p.top >= w.bottom - 2 || p.left >= w.right - 2,
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
          vSef: document.getElementById('vSef')?.textContent,
          psdSef: document.getElementById('psdSefVal')?.textContent,
        };
      }, wrapId);
      assert.ok(res.separated, `${skin}: PSD panel stays cleanly outside monitor bezel`);
      assert.equal(res.overflow, false, `${skin}: no horizontal overflow with PSD panel open`);
      if (skin === 'classic') {
        assert.equal(res.psdSef, res.vSef + ' Hz', 'classic monitor #vSef matches #psdSefVal');
      }
    }

    // SedLine per-side SEF availability: clean, suppression, artefact, and blanked sensor states
    await page.selectOption('#monitorChoice', 'sedline');
    await raf(page);
    await page.click('#psdSideSeg [data-psd-side="L"]');
    await raf(page);
    const sedCleanL = await page.evaluate(() => ({
      sedL: sedFmt('sefl', SED.N, true),
      psdSef: document.getElementById('psdSefVal').textContent,
    }));
    assert.ok(sedCleanL.sedL && sedCleanL.sedL !== '--', 'SedLine clean SEFL available');
    assert.equal(sedCleanL.psdSef, sedCleanL.sedL + ' Hz', 'SedLine clean SEFL matches panel');

    // Suppression epoch while lastSef is still retained: both SedLine and panel must blank SEF/MF
    await page.evaluate(() => {
      depth = 1.0;
      $('depth').value = 100;
      applyTarget();
      snapAll();
      for (let i = 0; i < 12; i++) {
        step(FS);
        stepR(FS);
        simT += 1;
        if (COLS.at(-1).sp === 1) break;
      }
      sedInval();
    });
    await raf(page);
    const sedSup = await page.evaluate(() => ({
      latestSp: COLS.at(-1).sp,
      retainedLastSef: lastSef,
      sedL: sedFmt('sefl', SED.N, true),
      bilSum: document.getElementById('bilSum').textContent,
      psdSef: document.getElementById('psdSefVal').textContent,
      psdMf: document.getElementById('psdMfVal').textContent,
      dataSef: document.getElementById('psdPanel').dataset.sef,
      status: document.getElementById('psdStatus').textContent,
    }));
    assert.equal(sedSup.latestSp, 1, 'reached suppressed epoch');
    assert.ok(sedSup.retainedLastSef != null, 'engine still retains lastSef during early suppression');
    assert.equal(sedSup.sedL, null, 'SedLine blanks SEFL on suppressed epoch');
    assert.match(sedSup.bilSum, /SEFL -- Hz/, 'SedLine summary shows blanked SEFL');
    assert.equal(sedSup.psdSef, '--', 'PSD panel blanks SEF95 on SedLine suppressed epoch');
    assert.equal(sedSup.psdMf, '--', 'PSD panel blanks MF on SedLine suppressed epoch');
    assert.equal(sedSup.dataSef, '', 'PSD dataset.sef cleared on SedLine suppressed epoch');
    assert.equal(sedSup.status, 'Suppressed');

    // Artefact on L only (while R stays clean): L blanks SEF, R retains its live SEF
    await page.evaluate(() => {
      depth = 0.57;
      $('depth').value = 57;
      applyTarget();
      snapAll();
      step(20 * FS);
      stepR(20 * FS);
      simT += 20;
      eng.artAcc = 16;
      step(FS);
      stepR(FS);
      simT += 1;
      sedInval();
    });
    await raf(page);
    const sedArtL = await page.evaluate(() => ({
      artL: COLS.at(-1).art,
      artR: R.COLS.at(-1).art,
      retainedLastSef: lastSef,
      sedL: sedFmt('sefl', SED.N, true),
      sedR: sedFmt('sefr', SED.N, true),
      psdSef: document.getElementById('psdSefVal').textContent,
      psdMf: document.getElementById('psdMfVal').textContent,
      status: document.getElementById('psdStatus').textContent,
    }));
    assert.equal(sedArtL.artL, true, 'L latest epoch is artefact');
    assert.equal(sedArtL.artR, false, 'R latest epoch remains clean');
    assert.ok(sedArtL.retainedLastSef != null, 'engine retains lastSef during single artefact second');
    assert.equal(sedArtL.sedL, null, 'SedLine blanks SEFL during artefact');
    assert.equal(sedArtL.psdSef, '--', 'PSD panel blanks L SEF95 on SedLine artefact');
    assert.equal(sedArtL.psdMf, '--', 'PSD panel blanks L MF on SedLine artefact');
    assert.equal(sedArtL.status, 'Artefact');

    await page.click('#psdSideSeg [data-psd-side="R"]');
    await raf(page);
    const sedCleanR = await page.evaluate(() => ({
      sedR: sedFmt('sefr', SED.N, true),
      psdSef: document.getElementById('psdSefVal').textContent,
    }));
    assert.ok(sedCleanR.sedR && sedCleanR.sedR !== '--', 'SedLine R remains valid while L has artefact');
    assert.equal(sedCleanR.psdSef, sedCleanR.sedR + ' Hz', 'PSD panel shows valid R SEF matching SEFR');

    // Blanked sensor states on SedLine (disc, off, none)
    for (const [key, expectedStatus] of [['disc', 'Disconnected'], ['off', 'Sensor off'], ['none', 'No sensor']]) {
      await page.evaluate((k) => {
        SED.sim[k] = true;
        sedInval();
      }, key);
      await raf(page);
      const blankRes = await page.evaluate(() => ({
        sedBlank: SED.N.blank,
        sedR: sedFmt('sefr', SED.N, true),
        psdSef: document.getElementById('psdSefVal').textContent,
        psdMf: document.getElementById('psdMfVal').textContent,
        dataSef: document.getElementById('psdPanel').dataset.sef,
        status: document.getElementById('psdStatus').textContent,
      }));
      assert.equal(blankRes.sedBlank, true, `SedLine ${key}: SED.N.blank is true`);
      assert.equal(blankRes.sedR, null, `SedLine ${key}: SEFR blanked`);
      assert.equal(blankRes.psdSef, '--', `SedLine ${key}: panel SEF95 blanked`);
      assert.equal(blankRes.psdMf, '--', `SedLine ${key}: panel MF blanked`);
      assert.equal(blankRes.dataSef, '');
      assert.equal(blankRes.status, expectedStatus);
      await page.evaluate((k) => {
        SED.sim[k] = false;
        sedInval();
      }, key);
      await raf(page);
    }

    // Power concentrated at 30 Hz: verify 30 Hz FFT bin flows into beta share, SEF/MF, and both PSD & CSA renders
    await page.selectOption('#monitorChoice', 'advance');
    await page.click('#channelChoice [data-ch="2"]');
    await page.click('#psdModeSeg [data-psd-mode="psd"]');
    await raf(page);
    const tone30 = await page.evaluate(() => {
      const origSample = eng.sample.bind(eng);
      let idx = 0;
      eng.sample = () => 40 * Math.sin((2 * Math.PI * 30 * idx++) / FS);
      try {
        step(16 * FS);
        simT += 16;
      } finally {
        eng.sample = origSample;
      }
      dirty = true;
      psdDraw();
      const c = COLS.at(-1);
      const psdWith30 = document.getElementById('cPsd').toDataURL();
      const bandsTxt = document.getElementById('psdBands').textContent;
      const sefTxt = document.getElementById('psdSefVal').textContent;
      const mfTxt = document.getElementById('psdMfVal').textContent;
      // Temporarily drop db30 across recent columns to prove canvas rendering actually reads the 30 Hz bin
      const saved = COLS.slice(-10).map((col) => col.db30);
      COLS.slice(-10).forEach((col) => { col.db30 = -40; });
      psdDraw();
      const psdWithout30 = document.getElementById('cPsd').toDataURL();
      COLS.slice(-10).forEach((col, i) => { col.db30 = saved[i]; });
      psdDraw();
      return {
        dbLen: c.db.length,
        db295: c.db[59],
        db30: c.db30,
        bandsTxt,
        sefTxt,
        mfTxt,
        psdWith30,
        psdWithout30,
      };
    });
    assert.equal(tone30.dbLen, 60, 'col.db keeps 60 DSA bins');
    assert.ok(tone30.db30 > tone30.db295 + 5, `30 Hz bin (${tone30.db30.toFixed(1)} dB) exceeds 29.5 Hz (${tone30.db295.toFixed(1)} dB)`);
    assert.equal(tone30.sefTxt, '30.0 Hz');
    assert.equal(tone30.mfTxt, '30.0 Hz');
    const betaMatch = tone30.bandsTxt.match(/β\s*(\d+)%/);
    assert.ok(betaMatch && Number(betaMatch[1]) >= 95, `30 Hz tone concentrates in beta (${tone30.bandsTxt})`);
    assert.notEqual(tone30.psdWith30, tone30.psdWithout30, 'PSD canvas plots the actual 30 Hz bin rather than extending 29.5 Hz');

    // Verify CSA plot also uses the actual 30 Hz bin
    await page.click('#psdModeSeg [data-psd-mode="csa"]');
    await raf(page);
    const csa30 = await page.evaluate(() => {
      const csaWith30 = document.getElementById('cPsd').toDataURL();
      const saved = COLS.slice(-120).map((col) => col.db30);
      COLS.slice(-120).forEach((col) => { col.db30 = -40; });
      psdDraw();
      const csaWithout30 = document.getElementById('cPsd').toDataURL();
      COLS.slice(-120).forEach((col, i) => { col.db30 = saved[i]; });
      psdDraw();
      return { csaWith30, csaWithout30 };
    });
    assert.notEqual(csa30.csaWith30, csa30.csaWithout30, 'CSA canvas plots the actual 30 Hz bin rather than extending 29.5 Hz');

    // Close via #psdClose and verify focus returns to #psdToggle
    await page.click('#psdClose');
    await raf(page);
    assert.ok(await page.locator('#psdPanel').isHidden(), 'PSD panel closes via Close button');
    assert.equal(await page.locator('#psdToggle').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'psdToggle', 'focus returns to toggle button on close');

    await ctx.close();
  }

  // 2. Workshop page (/eeg/workshop/): collapsed by default, opens cleanly, matches BIS Advance SEF/MF while BIS stays masked
  {
    const { ctx, page } = await openPage('/eeg/workshop/', 1180, 820, true);
    assert.ok(await page.locator('#psdPanel').isHidden(), 'workshop: PSD collapsed by default');
    assert.equal(await page.evaluate(() => masked()), true, 'workshop: BIS starts masked');

    await page.evaluate(() => {
      pumpSet({ target: 3.5 });
      tlRun(150);
      paused = true;
      dirty = true;
    });
    await page.click('#psdToggle');
    await page.waitForSelector('#psdPanel:not([hidden])');
    await raf(page);

    const wsCheck = await page.evaluate(() => {
      const p = document.getElementById('psdPanel');
      const m = document.getElementById('advWrap').getBoundingClientRect();
      const pr = p.getBoundingClientRect();
      return {
        sefPsd: parseFloat(p.dataset.sef),
        mfPsd: parseFloat(p.dataset.mf),
        advSef: parseInt(document.getElementById('aSefL').textContent, 10),
        advMf: parseInt(document.getElementById('aMfL').textContent, 10),
        bisMasked: document.getElementById('aBisL').textContent === MASK,
        panelText: p.textContent,
        belowMonitor: pr.top >= m.bottom - 1,
        inViewport: pr.bottom <= innerHeight + 2,
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
      };
    });
    assert.equal(wsCheck.bisMasked, true, 'workshop: opening PSD does not unmask BIS');
    assert.doesNotMatch(wsCheck.panelText, /\bBIS\b/, 'workshop: PSD panel does not leak BIS');
    assert.equal(Math.round(wsCheck.sefPsd), wsCheck.advSef, 'workshop: PSD SEF95 matches BIS Advance');
    assert.equal(Math.round(wsCheck.mfPsd), wsCheck.advMf, 'workshop: PSD MF matches BIS Advance');
    assert.ok(wsCheck.belowMonitor, 'workshop: PSD panel cleanly below monitor');
    assert.ok(wsCheck.inViewport, 'workshop iPad landscape: monitor + PSD panel fit in viewport together');
    assert.equal(wsCheck.overflow, false, 'workshop iPad landscape: no horizontal overflow');

    await ctx.close();
  }

  // 2b. Workshop page (/eeg/workshop/) in iPad portrait (820x1180): bezel + open PSD panel both visible in viewport
  {
    const { ctx, page } = await openPage('/eeg/workshop/', 820, 1180, true);
    await page.click('#psdToggle');
    await page.waitForSelector('#psdPanel:not([hidden])');
    await raf(page);
    const port = await page.evaluate(() => {
      const m = document.getElementById('advWrap').getBoundingClientRect();
      const p = document.getElementById('psdPanel').getBoundingClientRect();
      const c = document.getElementById('cPsd').getBoundingClientRect();
      return {
        belowMonitor: p.top >= m.bottom - 1,
        bezelInView: m.top >= 0 && m.bottom <= innerHeight,
        panelInView: p.top >= 0 && p.bottom <= innerHeight + 2,
        canvasOk: c.width >= 300 && c.height >= 120,
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
      };
    });
    assert.ok(port.belowMonitor, 'workshop iPad portrait: PSD panel cleanly below monitor');
    assert.ok(port.bezelInView, 'workshop iPad portrait: monitor bezel visible in viewport');
    assert.ok(port.panelInView, 'workshop iPad portrait: open PSD panel visible in viewport without scrolling');
    assert.ok(port.canvasOk, 'workshop iPad portrait: PSD canvas has usable dimensions');
    assert.equal(port.overflow, false, 'workshop iPad portrait: no horizontal overflow');
    await ctx.close();
  }

  // 3. Responsive checks across phone (375x812, 844x390), iPad (820x1180, 1180x820), desktop (1366x1024)
  for (const [w, h, touch] of [[375, 812, true], [844, 390, true], [820, 1180, true], [1180, 820, true], [1366, 1024, false]]) {
    const { ctx, page } = await openPage('/eeg/', w, h, touch);
    await page.click('#psdToggle');
    await page.waitForSelector('#psdPanel:not([hidden])');
    await raf(page);
    const check = await page.evaluate(() => {
      const m = document.getElementById('advWrap').getBoundingClientRect();
      const p = document.getElementById('psdPanel').getBoundingClientRect();
      const c = document.getElementById('cPsd').getBoundingClientRect();
      const small = [...document.querySelectorAll('#psdToggle, #psdPanel button')]
        .filter((b) => b.getClientRects().length)
        .filter((b) => {
          const r = b.getBoundingClientRect();
          return r.width < 43.5 || r.height < 43.5;
        })
        .map((b) => `${b.id || b.textContent.trim()} (${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)})`);
      return {
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        separated: p.top >= m.bottom - 1 || p.left >= m.right - 1,
        panelInView: p.top >= 0 && p.bottom <= innerHeight + 2,
        canvasOk: c.width >= 200 && c.height >= 120,
        small,
        mBottom: m.bottom,
        pTop: p.top,
        pBottom: p.bottom,
      };
    });
    assert.equal(check.overflow, false, `${w}x${h}: no horizontal overflow`);
    assert.ok(check.separated, `${w}x${h}: PSD panel outside monitor bezel`);
    assert.ok(check.canvasOk, `${w}x${h}: PSD canvas renders at full usable size`);
    assert.deepEqual(check.small, [], `${w}x${h}: all PSD controls >= 44px touch targets`);
    if (w === 820 && h === 1180) {
      assert.ok(check.panelInView, `main iPad portrait: open PSD panel visible in viewport (${Math.round(check.pBottom)} <= ${h})`);
    }
    await ctx.close();
  }

  assert.deepEqual(errors, [], 'no page errors');
  console.log('PASS psd.e2e.mjs: toggle open/close, PSD/CSA modes, live updates, SEF95/MF consistency, bilateral, workshop & responsive viewports');
} finally {
  await browser.close();
}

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

    // Bilateral mode on BIS Advance shows L/R toggle and reads R hemisphere values when selected
    await page.click('#channelChoice [data-ch="4"]');
    await page.evaluate(() => {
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
    await page.click('#psdSideSeg [data-psd-side="R"]');
    await raf(page);
    const rightMatch = await page.evaluate(() => ({
      side: document.getElementById('psdPanel').dataset.side,
      sefPsd: parseFloat(document.getElementById('psdPanel').dataset.sef),
      sefR: R.lastSef,
      mfPsd: parseFloat(document.getElementById('psdPanel').dataset.mf),
      mfR: R.lastMf,
    }));
    assert.equal(rightMatch.side, 'R');
    assert.ok(Math.abs(rightMatch.sefPsd - rightMatch.sefR) < 0.05, 'R side PSD SEF95 matches R.lastSef');
    assert.ok(Math.abs(rightMatch.mfPsd - rightMatch.mfR) < 0.05, 'R side PSD MF matches R.lastMf');

    // Check BIS Vista & SedLine & Classic monitor bezel separation and SEF/MF match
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
        separated: p.top >= m.bottom - 1,
        canvasOk: c.width >= 200 && c.height >= 120,
        small,
      };
    });
    assert.equal(check.overflow, false, `${w}x${h}: no horizontal overflow`);
    assert.ok(check.separated, `${w}x${h}: PSD panel outside monitor bezel`);
    assert.ok(check.canvasOk, `${w}x${h}: PSD canvas renders at full usable size`);
    assert.deepEqual(check.small, [], `${w}x${h}: all PSD controls >= 44px touch targets`);
    await ctx.close();
  }

  assert.deepEqual(errors, [], 'no page errors');
  console.log('PASS psd.e2e.mjs: toggle open/close, PSD/CSA modes, live updates, SEF95/MF consistency, bilateral, workshop & responsive viewports');
} finally {
  await browser.close();
}

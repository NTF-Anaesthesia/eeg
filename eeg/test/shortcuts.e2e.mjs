// Presenter keyboard shortcuts (Space, B, I, E, S, ?) and shortcut help sheet E2E checks
// on both / and /workshop/: shortcut actions, input/select/textarea/contenteditable focus ignore,
// modifier ignore, active-quiz locks, modal ignore, Escape scoping in presentation mode,
// single-row toolbar preservation (1112-1210px), and zero horizontal overflow (320-1920px).
// Run with a static server in the repo root: PORT=8080 node eeg/test/shortcuts.e2e.mjs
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
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${url} (${width}x${height}): ${e.message}`));
  page.on('request', req => {
    const u = new URL(req.url());
    if (u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') externalRequests.push(req.url());
  });
  await page.goto(url);
  await page.waitForFunction(() => typeof TL !== 'undefined' && TL.t0 !== null && COLS.length > 10 && ADV.built && !!document.getElementById('shortcutsBtn'));
  await page.evaluate(() => document.fonts.ready);
  await frame(page);
  return { ctx, page };
}

try {
  // 1. Core shortcuts on / (main page): Space, B, I, E, S, ?
  {
    const { ctx, page } = await openPage(BASE_MAIN, 1366, 1024);

    // Compact icon-only '?' trigger in outer toolbar
    const btnInfo = await page.evaluate(() => {
      const b = document.getElementById('shortcutsBtn');
      const r = b.getBoundingClientRect();
      return {
        inToolbar: !!b.closest('.demo-toolbar'),
        text: b.textContent.trim(),
        svgCount: b.querySelectorAll('svg').length,
        w: Math.round(r.width),
        h: Math.round(r.height),
        expanded: b.getAttribute('aria-expanded'),
      };
    });
    assert.equal(btnInfo.inToolbar, true, 'main: ? trigger inside .demo-toolbar');
    assert.equal(btnInfo.text, '', 'main: ? trigger is icon-only');
    assert.equal(btnInfo.svgCount, 1, 'main: ? trigger has 1 SVG icon');
    assert.ok(btnInfo.w >= 44 && btnInfo.h >= 44, `main: ? trigger touch target (${btnInfo.w}x${btnInfo.h})`);
    assert.equal(btnInfo.expanded, 'false');

    // Space toggles play/pause (and works even after clicking another button without re-triggering it)
    assert.equal(await page.evaluate(() => paused), false, 'main: starts playing');
    await page.keyboard.press('Space');
    assert.equal(await page.evaluate(() => paused), true, 'main: Space pauses');
    await page.keyboard.press('Space');
    assert.equal(await page.evaluate(() => paused), false, 'main: Space resumes');

    // Held Space (auto-repeat) must toggle play/pause ONCE, never scroll the page, and never click a focused button on release
    await page.setViewportSize({ width: 1366, height: 700 });
    await frame(page);
    await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
    const pBeforeHold = await page.evaluate(() => paused);
    await page.keyboard.down('Space');
    await page.keyboard.down('Space');
    await page.keyboard.down('Space');
    await page.keyboard.down('Space');
    await page.keyboard.up('Space');
    await frame(page);
    assert.deepEqual(
      await page.evaluate(() => ({ paused, scrollY: window.scrollY })),
      { paused: !pBeforeHold, scrollY: 0 },
      'main: held Space with no focus toggles once without scrolling'
    );

    await page.locator('#pause').focus();
    const scrollAfterPauseFocus = await page.evaluate(() => window.scrollY);
    const pBeforePauseHold = await page.evaluate(() => paused);
    await page.keyboard.down('Space');
    await page.keyboard.down('Space');
    await page.keyboard.down('Space');
    await page.keyboard.up('Space');
    await frame(page);
    assert.deepEqual(
      await page.evaluate(() => ({ paused, scrollY: window.scrollY })),
      { paused: !pBeforePauseHold, scrollY: scrollAfterPauseFocus },
      'main: held Space on focused #pause toggles once without release-click or scrolling'
    );

    await page.locator('#settingsButton').focus();
    const scrollAfterSettingsFocus = await page.evaluate(() => window.scrollY);
    const pBeforeSettingsHold = await page.evaluate(() => paused);
    await page.keyboard.down('Space');
    await page.keyboard.down('Space');
    await page.keyboard.down('Space');
    await page.keyboard.up('Space');
    await frame(page);
    assert.deepEqual(
      await page.evaluate(() => ({ paused, settingsOpen: document.getElementById('simSettings').open, scrollY: window.scrollY })),
      { paused: !pBeforeSettingsHold, settingsOpen: false, scrollY: scrollAfterSettingsFocus },
      'main: held Space on focused #settingsButton toggles pause once without opening Settings or scrolling'
    );

    await page.evaluate(() => { if (paused) document.getElementById('pause').click(); document.activeElement?.blur(); window.scrollTo(0, 0); });
    await page.setViewportSize({ width: 1366, height: 1024 });
    await frame(page);

    // B toggles blind -> reveal -> mask on /
    assert.deepEqual(await page.evaluate(() => ({ on: blind.on, reveal: blind.reveal, masked: masked() })), { on: false, reveal: false, masked: false });
    await page.keyboard.press('b');
    assert.deepEqual(await page.evaluate(() => ({ on: blind.on, reveal: blind.reveal, masked: masked() })), { on: true, reveal: false, masked: true }, 'main: first B masks BIS');
    await page.keyboard.press('B');
    assert.deepEqual(await page.evaluate(() => ({ on: blind.on, reveal: blind.reveal, masked: masked() })), { on: true, reveal: true, masked: false }, 'main: second B reveals BIS');
    await page.keyboard.press('b');
    assert.deepEqual(await page.evaluate(() => ({ on: blind.on, reveal: blind.reveal, masked: masked() })), { on: true, reveal: false, masked: true }, 'main: third B masks BIS again');

    // I triggers Induce, E triggers Emerge
    await page.keyboard.press('Space'); // pause first to verify I resumes
    assert.equal(await page.evaluate(() => paused), true);
    await page.keyboard.press('i');
    assert.equal(await page.evaluate(() => paused), false, 'main: I resumes simulation');
    assert.ok(await page.evaluate(() => depth > 0.4), 'main: I sets induction depth target');
    assert.match(await page.textContent('#storyCap'), /^Induction/, 'main: I sets induction caption');

    await page.keyboard.press('e');
    assert.equal(await page.evaluate(() => depth), 0, 'main: E zeros depth target');
    assert.match(await page.textContent('#storyCap'), /^Emergence/, 'main: E sets emergence caption');

    // S cycles playback speed on / (1 -> 2 -> 5 -> 10 -> 1)
    assert.equal(await page.evaluate(() => speed), 1);
    const mainCycle = [];
    for (let k = 0; k < 4; k++) {
      await page.keyboard.press('s');
      mainCycle.push(await page.evaluate(() => ({ speed, label: $('speedLabel').textContent, slider: +$('playSpeed').value })));
    }
    assert.deepEqual(mainCycle, [
      { speed: 2, label: '2×', slider: 2 },
      { speed: 5, label: '5×', slider: 5 },
      { speed: 10, label: '10×', slider: 10 },
      { speed: 1, label: '1×', slider: 1 },
    ], 'main: S cycles 1 -> 2 -> 5 -> 10 -> 1');

    // ? toggles shortcut help sheet open and closed; non-help shortcuts ignored while open
    await page.keyboard.press('?');
    await page.waitForSelector('#shortcutsDialog[open]');
    assert.equal(await page.getAttribute('#shortcutsBtn', 'aria-expanded'), 'true');
    const pausedBeforeSheet = await page.evaluate(() => paused);
    const speedBeforeSheet = await page.evaluate(() => speed);
    await page.keyboard.press('Space');
    await page.keyboard.press('s');
    assert.equal(await page.evaluate(() => paused), pausedBeforeSheet, 'main: Space ignored while shortcut sheet is open');
    assert.equal(await page.evaluate(() => speed), speedBeforeSheet, 'main: S ignored while shortcut sheet is open');
    await page.keyboard.press('?');
    await page.waitForFunction(() => !document.getElementById('shortcutsDialog').open && document.activeElement?.id === 'shortcutsBtn');
    assert.equal(await page.getAttribute('#shortcutsBtn', 'aria-expanded'), 'false');

    // Ctrl / Cmd / Alt modifiers strictly ignored
    await page.evaluate(() => document.activeElement?.blur());
    const beforeMod = await page.evaluate(() => ({ paused, speed, masked: masked(), depth }));
    for (const chord of ['Control+b', 'Control+i', 'Control+e', 'Control+s', 'Meta+b', 'Alt+s', 'Control+Space']) {
      await page.keyboard.press(chord);
    }
    const afterMod = await page.evaluate(() => ({ paused, speed, masked: masked(), depth, open: document.getElementById('shortcutsDialog').open }));
    assert.deepEqual(afterMod, { ...beforeMod, open: false }, 'main: modifier chords strictly ignored');

    // Focus inside input / select / textarea / contenteditable strictly ignores all shortcuts
    await page.evaluate(() => {
      const ta = document.createElement('textarea');
      ta.id = 'testShortcutTa';
      const ce = document.createElement('div');
      ce.id = 'testShortcutCe';
      ce.setAttribute('contenteditable', 'true');
      ce.tabIndex = 0;
      document.body.append(ta, ce);
    });
    for (const sel of ['#depth', '#monitorChoice', '#testShortcutTa', '#testShortcutCe']) {
      await page.locator(sel).focus();
      assert.equal(await page.evaluate(() => document.activeElement?.id), sel.slice(1), `main: ${sel} focused`);
      const snap = await page.evaluate(() => ({ paused, speed, masked: masked(), depth, open: document.getElementById('shortcutsDialog').open }));
      for (const key of ['Space', 'b', 'i', 'e', 's', '?']) {
        await page.keyboard.press(key);
      }
      const after = await page.evaluate(() => ({ paused, speed, masked: masked(), depth, open: document.getElementById('shortcutsDialog').open }));
      assert.deepEqual(after, snap, `main: shortcuts ignored when focus is in ${sel}`);
    }
    await page.evaluate(() => {
      document.getElementById('testShortcutTa')?.remove();
      document.getElementById('testShortcutCe')?.remove();
      document.activeElement?.blur();
    });

    // Other modals open (Settings dialog, Share dialog) strictly ignore all shortcuts
    await page.click('#settingsButton');
    await page.waitForSelector('#simSettings[open]');
    await page.evaluate(() => document.activeElement?.blur());
    const snapSettings = await page.evaluate(() => ({ paused, speed, masked: masked(), sheetOpen: document.getElementById('shortcutsDialog').open }));
    for (const key of ['Space', 'b', 'i', 'e', 's', '?']) await page.keyboard.press(key);
    assert.equal(await page.evaluate(() => document.getElementById('simSettings').open), true, 'main: Settings dialog stays open');
    assert.deepEqual(
      await page.evaluate(() => ({ paused, speed, masked: masked(), sheetOpen: document.getElementById('shortcutsDialog').open })),
      snapSettings,
      'main: shortcuts ignored when Settings dialog is open'
    );
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('simSettings').open);

    await page.click('#shareBtn');
    await page.waitForSelector('#shareDialog[open]');
    await page.evaluate(() => document.activeElement?.blur());
    const snapShare = await page.evaluate(() => ({ paused, speed, masked: masked(), sheetOpen: document.getElementById('shortcutsDialog').open }));
    for (const key of ['Space', 'b', 'i', 'e', 's', '?']) await page.keyboard.press(key);
    assert.equal(await page.evaluate(() => document.getElementById('shareDialog').open), true, 'main: Share dialog stays open');
    assert.deepEqual(
      await page.evaluate(() => ({ paused, speed, masked: masked(), sheetOpen: document.getElementById('shortcutsDialog').open })),
      snapShare,
      'main: shortcuts ignored when Share dialog is open'
    );
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('shareDialog').open);

    // Escape scoping in presentation / focus mode: closes ONLY the shortcut sheet without leaving presentation mode
    await page.evaluate(() => presentationUI(true));
    assert.equal(await page.evaluate(() => workspace.classList.contains('presenting')), true);
    await page.keyboard.press('?');
    await page.waitForSelector('#shortcutsDialog[open]');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('shortcutsDialog').open);
    assert.equal(await page.evaluate(() => workspace.classList.contains('presenting')), true, 'main: Escape closes only shortcut sheet and keeps presentation mode');
    // Subsequent Escape (with sheet closed) exits presentation mode as usual
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => workspace.classList.contains('presenting')), false, 'main: second Escape exits presentation mode');

    await ctx.close();
  }

  // 2. Core shortcuts + speed ladder + input ignore + Escape scoping on /workshop/
  {
    const { ctx, page } = await openPage(BASE_WS, 1180, 820, true);

    // Input & select focus inside workshop controls (#pAge, #pTgt, #caseChoice) strictly ignores shortcuts
    for (const [sel, id] of [['#pAge', 'pAge'], ['#pTgt', 'pTgt'], ['#caseChoice', 'caseChoice']]) {
      await page.locator(sel).focus();
      assert.equal(await page.evaluate(() => document.activeElement?.id), id, `workshop: ${sel} focused`);
      const wsSnap = await page.evaluate(() => ({ paused, speed, masked: masked(), target: PUMP.target, open: document.getElementById('shortcutsDialog').open }));
      for (const key of ['Space', 'b', 'i', 'e', 's', '?']) await page.keyboard.press(key);
      assert.deepEqual(
        await page.evaluate(() => ({ paused, speed, masked: masked(), target: PUMP.target, open: document.getElementById('shortcutsDialog').open })),
        wsSnap,
        `workshop: shortcuts ignored when focus is inside ${sel}`
      );
    }
    await page.evaluate(() => document.activeElement?.blur());
    // Native <select> type-ahead on 'b' can match "Bilateral asymmetry..." and commit on blur; reset to clean workshop baseline
    if (await page.locator('#caseChoice').inputValue()) {
      await page.selectOption('#caseChoice', '');
      await page.evaluate(() => { setSpeed(1); window.speedPicked = false; });
    }

    // Default /workshop/ starts masked: B reveals BIS, B again masks BIS
    assert.equal(await page.evaluate(() => masked()), true, 'workshop: starts masked');
    await page.keyboard.press('b');
    await frame(page);
    assert.equal(await page.evaluate(() => masked()), false, 'workshop: B reveals BIS');
    assert.match(await page.textContent('#aBisL'), /^\d+$/, 'workshop: numeric BIS displayed after B');
    await page.keyboard.press('b');
    await frame(page);
    assert.equal(await page.evaluate(() => masked()), true, 'workshop: second B masks BIS');

    // I triggers pump induction (target 6), E triggers emergence (target 0)
    await page.keyboard.press('i');
    assert.equal(await page.evaluate(() => PUMP.target), 6, 'workshop: I sets TCI induction target 6');
    await page.keyboard.press('e');
    assert.equal(await page.evaluate(() => PUMP.target), 0, 'workshop: E sets TCI target 0');

    // S cycles workshop 6-step speed ladder: 1 -> 3 -> 5 -> 10 -> 30 -> 60 -> 1
    assert.equal(await page.evaluate(() => speed), 1);
    const wsCycle = [];
    for (let k = 0; k < 6; k++) {
      await page.keyboard.press('s');
      wsCycle.push(await page.evaluate(() => speed));
    }
    assert.deepEqual(wsCycle, [3, 5, 10, 30, 60, 1], 'workshop: S cycles 1 -> 3 -> 5 -> 10 -> 30 -> 60 -> 1');

    // Held Space on /workshop/ with no focus and with focused #revealBtn (short viewport so page is scrollable)
    await page.setViewportSize({ width: 1366, height: 700 });
    await frame(page);
    await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); if (paused) document.getElementById('pause').click(); });
    await page.keyboard.down('Space');
    await page.keyboard.down('Space');
    await page.keyboard.down('Space');
    await page.keyboard.down('Space');
    await page.keyboard.up('Space');
    await frame(page);
    assert.deepEqual(
      await page.evaluate(() => ({ paused, scrollY: window.scrollY })),
      { paused: true, scrollY: 0 },
      'workshop: held Space with no focus toggles once without scrolling'
    );

    await page.locator('#revealBtn').focus();
    const wsScrollAfterFocus = await page.evaluate(() => window.scrollY);
    await page.keyboard.down('Space');
    await page.keyboard.down('Space');
    await page.keyboard.down('Space');
    await page.keyboard.up('Space');
    await frame(page);
    assert.deepEqual(
      await page.evaluate(() => ({ paused, masked: masked(), scrollY: window.scrollY })),
      { paused: false, masked: true, scrollY: wsScrollAfterFocus },
      'workshop: held Space on focused #revealBtn toggles pause once without unmasking BIS or scrolling'
    );
    await page.setViewportSize({ width: 1180, height: 820 });
    await frame(page);

    // Escape scoping in focus mode on /workshop/
    await page.evaluate(() => presentationUI(true));
    assert.equal(await page.evaluate(() => workspace.classList.contains('presenting')), true);
    await page.click('#shortcutsBtn');
    await page.waitForSelector('#shortcutsDialog[open]');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('shortcutsDialog').open);
    assert.equal(await page.evaluate(() => workspace.classList.contains('presenting')), true, 'workshop: Escape closes only shortcut sheet and keeps focus mode');
    await page.evaluate(() => presentationUI(false));

    await ctx.close();
  }

  // 3. Quiz-lock ignore (running blinded quiz + checkpoint modal open) on both / and /workshop/
  for (const [label, base] of [['main', BASE_MAIN], ['workshop', BASE_WS]]) {
    const { ctx, page } = await openPage(`${base}?case=propket&quiz=1`, 1280, 860);
    await page.waitForFunction(() => qz.on && qz.case === 'propket' && $('induceBtn').disabled && $('wakeBtn').disabled);

    // While blinded quiz is running: B, I, E must be disabled / strictly ignored
    const beforeQuizKeys = await page.evaluate(() => ({
      masked: masked(),
      blindOn: blind.on,
      reveal: blind.reveal,
      caseId: story?.case || null,
      target: PUMP.target,
      cap: $('storyCap').textContent,
    }));
    await page.keyboard.press('b');
    await page.keyboard.press('i');
    await page.keyboard.press('e');
    const afterQuizKeys = await page.evaluate(() => ({
      masked: masked(),
      blindOn: blind.on,
      reveal: blind.reveal,
      caseId: story?.case || null,
      target: PUMP.target,
      cap: $('storyCap').textContent,
    }));
    assert.deepEqual(afterQuizKeys, beforeQuizKeys, `${label}: B, I, E strictly disabled during active blinded quiz`);
    assert.equal(await page.textContent('#aBisL'), await page.evaluate(() => MASK), `${label}: BIS stays masked after pressing B in quiz`);

    // ? still opens the help sheet during running quiz and marks locked rows without revealing hidden case/BIS
    await page.keyboard.press('?');
    await page.waitForSelector('#shortcutsDialog[open]');
    const lockedCount = await page.locator('#shortcutsDialog .shortcuts-row.is-locked').count();
    assert.equal(lockedCount, 3, `${label}: shortcut sheet marks B, I, E as paused during active quiz`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('shortcutsDialog').open);

    // Space and S still work during running quiz (before checkpoint)
    const p0 = await page.evaluate(() => paused);
    await page.keyboard.press('Space');
    assert.equal(await page.evaluate(() => paused), !p0, `${label}: Space toggles pause during running quiz`);
    if (await page.evaluate(() => paused)) await page.keyboard.press('Space');

    // Advance to checkpoint 1 so #quizCard opens: ALL shortcuts (including Space, S, ?) must be ignored
    await page.evaluate(() => { tlRun(Math.max(0, story.t0 + 350 - simT)); dirty = true; });
    await page.waitForSelector('#quizCard:not([hidden]) #quizCheck');
    await page.evaluate(() => document.activeElement?.blur());
    const cpSnap = await page.evaluate(() => ({
      paused,
      speed,
      masked: masked(),
      caseId: story?.case || null,
      sheetOpen: document.getElementById('shortcutsDialog').open,
    }));
    for (const key of ['Space', 'b', 'i', 'e', 's', '?']) await page.keyboard.press(key);
    assert.deepEqual(
      await page.evaluate(() => ({
        paused,
        speed,
        masked: masked(),
        caseId: story?.case || null,
        sheetOpen: document.getElementById('shortcutsDialog').open,
      })),
      cpSnap,
      `${label}: all shortcuts ignored while checkpoint quiz modal is open`
    );

    await ctx.close();
  }

  // 4. Single-row header & toolbar preservation across desktop, narrow desktop (935-980px on /), and landscape iPad (1112-1210px)
  const mainHeaderWidths = [
    [935, 820, false, true],
    [950, 820, false, true],
    [980, 820, false, true],
    [1112, 820, false, true],
    [1133, 820, false, true],
    [1180, 820, false, true],
    [1180, 820, true, true],
    [1210, 820, false, true],
    [1366, 1024, false, true],
    [1920, 1080, false, true],
  ];
  const wsHeaderWidths = [
    [1112, 820, false, false],
    [1133, 820, false, false],
    [1170, 820, false, true],
    [1180, 820, false, false],
    [1180, 820, true, true],
    [1185, 820, false, true],
    [1190, 820, false, true],
    [1195, 820, false, true],
    [1200, 820, false, true],
    [1210, 820, false, true],
    [1225, 820, false, true],
    [1366, 1024, false, true],
    [1920, 1080, false, true],
  ];
  for (const [label, base, cases] of [['main', BASE_MAIN, mainHeaderWidths], ['workshop', BASE_WS, wsHeaderWidths]]) {
    for (const [w, h, touch, singleRowHead] of cases) {
      const { ctx, page } = await openPage(base, w, h, touch);
      const geom = await page.evaluate(() => {
        const mh = document.querySelector('#monitor .monhead');
        const tb = document.querySelector('#monitor .demo-toolbar');
        const sc = document.querySelector('#monitor .screens');
        const mr = mh.getBoundingClientRect();
        const tr = tb.getBoundingClientRect();
        const sr = sc.getBoundingClientRect();
        const items = [...tb.children].filter(el => el.getClientRects().length && el.getBoundingClientRect().width > 2);
        const tops = items.map(el => el.getBoundingClientRect().top);
        const bottoms = items.map(el => el.getBoundingClientRect().bottom);
        const minTop = Math.min(...tops);
        const maxBottom = Math.max(...bottoms);
        return {
          mhH: Math.round(mr.height),
          tbH: Math.round(tr.height),
          spanH: Math.round(maxBottom - minTop),
          scTop: +sr.top.toFixed(1),
          overflow: document.documentElement.scrollWidth - innerWidth,
          btnVisible: document.getElementById('shortcutsBtn').getBoundingClientRect().width >= 44,
        };
      });
      assert.ok(geom.tbH <= 54 && geom.spanH <= 54, `${label} ${w}x${h}${touch ? ' touch' : ''}: toolbar stays on 1 row (tbH=${geom.tbH}, spanH=${geom.spanH})`);
      if (singleRowHead) {
        assert.ok(geom.mhH <= 54, `${label} ${w}x${h}${touch ? ' touch' : ''}: .monhead stays on 1 row without shifting .screens (mhH=${geom.mhH}, scTop=${geom.scTop})`);
      }
      assert.ok(geom.overflow <= 1, `${label} ${w}x${h}: zero horizontal overflow (${geom.overflow})`);
      assert.equal(geom.btnVisible, true, `${label} ${w}x${h}: ? button visible and >=44px`);
      await ctx.close();
    }
  }

  // 5. Zero horizontal overflow sweep across 320-1920px (with sheet closed and open)
  for (const [label, base] of [['main', BASE_MAIN], ['workshop', BASE_WS]]) {
    for (const [w, h, touch] of [[320, 640, true], [375, 812, true], [820, 1180, true], [844, 390, true], [1180, 820, true], [1366, 1024, false], [1920, 1080, false]]) {
      const { ctx, page } = await openPage(base, w, h, touch);
      const ovClosed = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(ovClosed <= 1, `${label} ${w}x${h} closed: zero horizontal overflow (${ovClosed})`);
      await page.click('#shortcutsBtn');
      await page.waitForSelector('#shortcutsDialog[open]');
      await frame(page);
      const dlgInfo = await page.evaluate(() => {
        const d = document.getElementById('shortcutsDialog');
        const r = d.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          dlgOverflow: d.scrollWidth - d.clientWidth,
          fitsX: r.left >= -1 && r.right <= innerWidth + 1,
          fitsY: r.top >= -1 && r.bottom <= innerHeight + 1,
        };
      });
      assert.ok(dlgInfo.overflow <= 1 && dlgInfo.dlgOverflow <= 1 && dlgInfo.fitsX && dlgInfo.fitsY,
        `${label} ${w}x${h} open: dialog fits cleanly without overflow (${JSON.stringify(dlgInfo)})`);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.getElementById('shortcutsDialog').open);
      await ctx.close();
    }
  }

  assert.deepEqual(externalRequests, [], `no external network requests: ${externalRequests.join(', ')}`);
  assert.deepEqual(errors, [], `no page errors: ${errors.join('; ')}`);
  console.log('PASS presenter shortcuts: Space/B/I/E/S/?, focus/modal/modifier/quiz-lock ignore, Escape scoping, 1-row toolbar (1112-1210px), zero overflow (320-1920px)');
} finally {
  await browser.close();
}

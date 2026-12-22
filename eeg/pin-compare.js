// Opt-in, collapsible "Pin epoch" comparison tray docked strictly outside the monitor bezel on / and /workshop/.
// Captures static snapshots of the recent DSA strip + raw EEG trace + timestamp + key metrics (SEF95, MF, EMG, SR,
// and BIS ONLY when unblinded). Collapsed and empty by default so monitor faces and teaching slides stay untouched.
// Automatically hidden, disabled, and cleared during active scripted workshop quizzes so it never leaks answers.
// Pure helpers are exposed on PIN_COMPARE_MODEL so Node unit tests can verify them without a browser.
(function (root) {
  'use strict';

  const PIN_MAX = 4;
  const PIN_DSA_SECS = 90;
  const PIN_EEG_SECS = 4;
  const PIN_FS = 128;
  const PIN_NB = 60;
  const PIN_MASK = '••';

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function formatElapsed(sec) {
    const s = Math.max(0, Math.round(Number.isFinite(sec) ? sec : 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor(s / 60) % 60;
    const r = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
  }

  function cloneDsaColumns(cols, maxCols, nb) {
    maxCols = maxCols || PIN_DSA_SECS;
    nb = nb || PIN_NB;
    if (!cols || !cols.length) return [];
    const start = Math.max(0, cols.length - maxCols);
    const out = [];
    for (let i = start; i < cols.length; i++) {
      const c = cols[i];
      if (!c || !c.db || !c.db.length) continue;
      const len = Math.min(nb, c.db.length);
      const db = new Float32Array(len);
      for (let k = 0; k < len; k++) db[k] = c.db[k];
      const valid = c.sqi >= 15 && c.bis !== null;
      out.push({
        db,
        sef: valid && Number.isFinite(c.sef) ? c.sef : null,
        mf: valid && Number.isFinite(c.mf) ? c.mf : null,
        sp: c.sp ? 1 : 0,
        art: c.art ? 1 : 0,
      });
    }
    return out;
  }

  function cloneEegWindow(sig, secs, fs) {
    secs = secs || PIN_EEG_SECS;
    fs = fs || PIN_FS;
    if (!sig || !sig.length) return new Float32Array(0);
    const want = Math.max(1, Math.round(secs * fs));
    const n = Math.min(sig.length, want);
    const start = sig.length - n;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = Number.isFinite(sig[start + i]) ? sig[start + i] : 0;
    return out;
  }

  const SKIN_LABELS = {
    advance: 'BIS Advance',
    sedline: 'SedLine',
    vista: 'BIS Vista',
    philips: 'IntelliVue',
    classic: 'Teaching',
  };

  function psiOfBis(b) {
    return b == null || !Number.isFinite(b) ? null : clamp(Math.round(1.25 * b - 25), 0, 100);
  }

  function sedEmgPct(emgDb, emgOff, emgSpan) {
    if (emgDb == null || !Number.isFinite(emgDb)) return null;
    const off = Number.isFinite(emgOff) ? emgOff : 34;
    const span = Number.isFinite(emgSpan) && emgSpan > 0 ? emgSpan : 22;
    return clamp(Math.round(((emgDb - off) * 100) / span), 0, 100);
  }

  // Compute SedLine display values (PSi, EMG %, bilateral SR, SEFL/SEFR) matching sedVals/sedFmt in sed-draw.js.
  function computeSedLineMetrics(l, r, artfPct, emgOff, emgSpan) {
    if (!l && !r) return null;
    const lc = l || r;
    const rc = r || l;
    const blankL = !lc || lc.sqi < 15 || lc.bis == null;
    const blankR = !rc || rc.sqi < 15 || rc.bis == null;
    const bl = blankL ? null : lc.bis;
    const br = blankR ? null : rc.bis;
    const m = bl != null && br != null ? (bl + br) / 2 : (bl != null ? bl : br);
    const artf = Number.isFinite(artfPct) ? artfPct : 0;
    const psi = m == null || artf > 50 ? null : psiOfBis(m);
    const emgL = sedEmgPct(lc.emg, emgOff, emgSpan);
    const emgR = sedEmgPct(rc.emg, emgOff, emgSpan);
    const emg = emgL != null && emgR != null ? Math.max(emgL, emgR) : (emgL != null ? emgL : emgR);
    const sr = Number.isFinite(lc.bsr) && Number.isFinite(rc.bsr)
      ? Math.round(((lc.bsr + rc.bsr) / 2) / 2) * 2
      : (Number.isFinite(lc.bsr) ? Math.round(lc.bsr / 2) * 2 : null);
    const sefl = !blankL && Number.isFinite(lc.sef) ? lc.sef : null;
    const sefr = !blankR && Number.isFinite(rc.sef) ? rc.sef : null;
    return { psi, emg, sr, artf, sefl, sefr, blank: blankL && blankR };
  }

  // Build an immutable epoch snapshot. When isBlinded is true, numeric BIS/PSi is NEVER stored in the snapshot object.
  function createSnapshot(input) {
    const src = input || {};
    const skin = typeof src.skin === 'string' && src.skin ? src.skin : 'advance';
    const isSedLine = skin === 'sedline';
    const isBlinded = !!src.isBlinded;
    const disc = !!src.disc;
    const reviewMode = !!src.reviewMode;
    const eegUnavailable = src.eegUnavailable || (reviewMode ? 'Raw EEG not stored in review' : '');
    const latest = src.latest || null;
    const sqi = latest && Number.isFinite(latest.sqi) ? Math.round(latest.sqi) : null;
    const poorSignal = !disc && (!latest || (sqi != null && sqi < 15));
    const blank = disc || poorSignal;

    let rawBis = !blank && latest && Number.isFinite(latest.bis) ? Math.round(latest.bis) : null;
    let rawPsi = null;
    let sef95 = !blank && Number.isFinite(src.sef) ? src.sef : (!blank && latest && Number.isFinite(latest.sef) ? latest.sef : null);
    let mf = !blank && Number.isFinite(src.mf) ? src.mf : (!blank && latest && Number.isFinite(latest.mf) ? latest.mf : null);
    let emg = !disc && latest && Number.isFinite(latest.emg) ? Math.round(latest.emg) : null;
    let sr = !blank && latest && Number.isFinite(latest.bsr) ? Math.round(latest.bsr) : null;

    if (isSedLine) {
      rawBis = null;
      const sed = src.sed || computeSedLineMetrics(src.latestL || latest, src.latestR || latest, src.artfPct, src.emgOff, src.emgSpan);
      if (disc || !sed) {
        rawPsi = null;
        emg = null;
        sr = null;
        sef95 = null;
        mf = null;
      } else {
        rawPsi = Number.isFinite(sed.psi) ? Math.round(sed.psi) : null;
        emg = Number.isFinite(sed.emg) ? Math.round(sed.emg) : null;
        sr = Number.isFinite(sed.sr) ? Math.round(sed.sr / 2) * 2 : null;
        if (Number.isFinite(sed.sefl)) sef95 = sed.sefl;
        else if (sed.sefl === null) sef95 = null;
      }
    }

    const dbLo = Number.isFinite(src.dbLo) ? src.dbLo : -3;
    const dbHi = Number.isFinite(src.dbHi) ? src.dbHi : 31;
    const eegScale = Number.isFinite(src.eegScale) && src.eegScale > 0 ? src.eegScale : 50;
    const fs = Number.isFinite(src.fs) && src.fs > 0 ? src.fs : PIN_FS;
    const eegSecs = Number.isFinite(src.eegSecs) && src.eegSecs > 0 ? src.eegSecs : PIN_EEG_SECS;

    return {
      id: src.id || 1,
      seq: src.seq || 1,
      skin,
      skinLabel: SKIN_LABELS[skin] || skin,
      indexLabel: isSedLine ? 'PSi' : 'BIS',
      emgUnit: isSedLine ? '%' : 'dB',
      elapsedSec: Math.max(0, Math.round(Number.isFinite(src.elapsedSec) ? src.elapsedSec : 0)),
      timestamp: formatElapsed(src.elapsedSec),
      side: src.side === 'R' ? 'R' : 'L',
      bilateral: !!src.bilateral,
      palette: src.palette === 'advance' ? 'advance' : 'turbo',
      dbLo,
      dbHi: Math.max(dbLo + 1, dbHi),
      eegScale,
      fs,
      eegSecs,
      reviewMode,
      eegUnavailable,
      dsa: disc ? [] : cloneDsaColumns(src.cols, src.dsaSecs || PIN_DSA_SECS, PIN_NB),
      // Never capture or store live raw EEG when disconnected or when pinning from Case Review history.
      eeg: (disc || reviewMode) ? new Float32Array(0) : cloneEegWindow(src.eeg, eegSecs, fs),
      // Defense in depth: strip numeric BIS/PSi at capture time when blinded so it cannot exist in memory or DOM.
      bis: isBlinded ? null : rawBis,
      psi: isBlinded ? null : rawPsi,
      bisMasked: isBlinded,
      sef95,
      mf,
      emg,
      sr,
      sqi,
      disc,
      poorSignal,
      suppressed: !disc && !!(latest && latest.sp),
      artefact: !disc && !!(latest && latest.art),
      statusText: src.statusText || (disc ? 'Disconnected' : poorSignal ? 'Poor signal' : (latest && latest.art) ? 'Artefact' : (latest && latest.sp) ? 'Suppressed' : ''),
    };
  }

  // Format display metrics for a pinned snapshot.
  // Masks BIS/PSi if the snapshot was pinned while blinded OR if the simulator is currently blinded.
  function formatMetrics(snap, currentlyBlinded) {
    const isSedLine = snap.skin === 'sedline';
    const indexLabel = snap.indexLabel || (isSedLine ? 'PSi' : 'BIS');
    const emgUnit = snap.emgUnit || (isSedLine ? '%' : 'dB');
    const maskBis = !!(snap.bisMasked || currentlyBlinded);
    const rawIdx = isSedLine ? snap.psi : snap.bis;
    const idxText = maskBis ? PIN_MASK : (rawIdx != null ? String(rawIdx) : '--');
    const sefText = snap.sef95 != null ? snap.sef95.toFixed(1) + ' Hz' : '--';
    const mfText = snap.mf != null ? snap.mf.toFixed(1) + ' Hz' : '--';
    const emgText = snap.emg != null ? (emgUnit === '%' ? snap.emg + '%' : snap.emg + ' ' + emgUnit) : '--';
    const srText = snap.sr != null ? snap.sr + '%' : '--';
    return {
      indexLabel,
      index: idxText,
      bis: idxText,
      bisMasked: maskBis,
      sef95: sefText,
      mf: mfText,
      emg: emgText,
      sr: srText,
    };
  }

  // Pure store manager for pinned snapshots (enforces max cap, removal, clear, quiz lock reset).
  function createPinStore(maxPins) {
    const limit = maxPins || PIN_MAX;
    let items = [];
    let nextId = 1;
    let nextSeq = 1;
    return {
      limit,
      list: () => items.slice(),
      count: () => items.length,
      isFull: () => items.length >= limit,
      add(input) {
        if (items.length >= limit) return { added: false, reason: 'limit', items: items.slice() };
        const snap = createSnapshot(Object.assign({}, input, { id: nextId++, seq: nextSeq++ }));
        items.push(snap);
        return { added: true, snap, items: items.slice() };
      },
      remove(id) {
        const before = items.length;
        items = items.filter((x) => x.id !== id);
        if (!items.length) nextSeq = 1;
        return { removed: items.length < before, items: items.slice() };
      },
      clear() {
        const had = items.length;
        items = [];
        nextSeq = 1;
        return { cleared: had, items: [] };
      },
    };
  }

  const PIN_COMPARE_MODEL = {
    PIN_MAX,
    PIN_DSA_SECS,
    PIN_EEG_SECS,
    PIN_FS,
    PIN_NB,
    PIN_MASK,
    formatElapsed,
    psiOfBis,
    sedEmgPct,
    computeSedLineMetrics,
    cloneDsaColumns,
    cloneEegWindow,
    createSnapshot,
    formatMetrics,
    createPinStore,
  };
  root.PIN_COMPARE_MODEL = PIN_COMPARE_MODEL;

  // Browser UI wiring (skipped in Node unit tests)
  if (typeof document === 'undefined' || !document.getElementById('monitor')) return;

  const monEl = document.getElementById('monitor');
  const bar = monEl.querySelector('.demo-toolbar');
  const simEl = monEl.querySelector('.sim');
  if (!bar || !simEl) return;

  const PIN_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M12 17v5"/>' +
    '<path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1Z"/>' +
    '</svg>';
  const COMPARE_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="3" y="4" width="7" height="16" rx="1"/>' +
    '<rect x="14" y="4" width="7" height="16" rx="1"/>' +
    '</svg>';
  const CLOSE_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="m6 6 12 12M6 18 18 6"/>' +
    '</svg>';
  const CHEVRON_UP_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="m18 15-6-6-6 6"/>' +
    '</svg>';

  // Toolbar "Pin epoch" button (tray starts collapsed and empty by default)
  const pinBtn = document.createElement('button');
  pinBtn.type = 'button';
  pinBtn.id = 'pinEpochBtn';
  pinBtn.className = 'icon-button pin-epoch-btn';
  pinBtn.innerHTML = PIN_ICON + '<span class="pin-btn-label">Pin epoch</span><span class="pin-badge" id="pinBtnBadge" hidden>0</span>';
  pinBtn.setAttribute('aria-label', 'Pin current EEG epoch for side-by-side comparison');
  pinBtn.title = 'Pin current DSA and raw EEG epoch for side-by-side comparison';
  pinBtn.setAttribute('aria-controls', 'pinTray');
  pinBtn.setAttribute('aria-expanded', 'false');

  // Secondary button shown ONLY when tray is collapsed with saved pins, allowing re-expand without adding a new pin
  const trayToggleBtn = document.createElement('button');
  trayToggleBtn.type = 'button';
  trayToggleBtn.id = 'pinTrayToggle';
  trayToggleBtn.className = 'icon-button pin-tray-toggle';
  trayToggleBtn.innerHTML = COMPARE_ICON + '<span class="pin-toggle-label">Compare</span><span class="pin-badge" id="pinToggleBadge">0</span>';
  trayToggleBtn.setAttribute('aria-label', 'Show pinned epoch comparison tray');
  trayToggleBtn.title = 'Show pinned epoch comparison tray';
  trayToggleBtn.setAttribute('aria-controls', 'pinTray');
  trayToggleBtn.setAttribute('aria-expanded', 'false');
  trayToggleBtn.hidden = true;

  const anchor = document.getElementById('blindBtn') || document.getElementById('settingsButton') || document.getElementById('fullScreen');
  if (anchor && anchor.parentNode === bar) anchor.before(pinBtn, trayToggleBtn);
  else bar.append(pinBtn, trayToggleBtn);

  // Collapsible comparison tray strictly outside the monitor bezel (hidden & empty by default)
  const trayEl = document.createElement('section');
  trayEl.id = 'pinTray';
  trayEl.className = 'pin-tray';
  trayEl.setAttribute('aria-labelledby', 'pinTrayTitle');
  trayEl.hidden = true;
  trayEl.dataset.count = '0';
  trayEl.innerHTML =
    '<div class="pin-head">' +
      '<div class="pin-title-group">' +
        '<h2 id="pinTrayTitle">Pinned epochs</h2>' +
        '<span class="pin-sub" id="pinCountLabel">0 / ' + PIN_MAX + '</span>' +
        '<span class="pin-note" id="pinStatusMsg" role="status" aria-live="polite"></span>' +
      '</div>' +
      '<div class="pin-actions">' +
        '<button type="button" id="pinCaptureBtn" class="pin-action-btn primary">' + PIN_ICON + '<span>Pin current</span></button>' +
        '<button type="button" id="pinClearBtn" class="pin-action-btn">Clear all</button>' +
        '<button type="button" id="pinCollapseBtn" class="icon-button pin-collapse-btn" aria-label="Collapse pinned epochs tray" title="Collapse tray">' + CHEVRON_UP_ICON + '</button>' +
      '</div>' +
    '</div>' +
    '<div class="pin-grid" id="pinGrid" role="list" aria-label="Pinned EEG epoch snapshots"></div>' +
    '<div class="pin-foot">' +
      '<span>Static snapshots (last 90 s DSA + 4 s raw EEG) for side-by-side comparison.</span>' +
      '<span id="pinBlindNote" hidden>Blinded mode active: BIS / PSi is masked on pinned cards.</span>' +
    '</div>';

  function isStackedMain() {
    if (document.body.classList.contains('ws-page')) return false;
    if (monEl.classList.contains('presenting') || monEl.classList.contains('mobile-app')) return false;
    return window.matchMedia('(max-width:1100px)').matches;
  }

  function placePinTray() {
    const liveEl = simEl.querySelector('.live-workspace');
    if (isStackedMain() && liveEl && liveEl.parentNode === simEl) {
      if (trayEl.previousElementSibling !== liveEl) liveEl.after(trayEl);
      return;
    }
    const psdEl = document.getElementById('psdPanel');
    const afterPsd = psdEl && psdEl.parentNode === monEl && psdEl.previousElementSibling === simEl;
    const ref = afterPsd ? psdEl : simEl;
    if (trayEl.previousElementSibling !== ref) ref.after(trayEl);
  }
  placePinTray();

  const pinBadge = document.getElementById('pinBtnBadge');
  const toggleBadge = document.getElementById('pinToggleBadge');
  const countLabel = document.getElementById('pinCountLabel');
  const statusMsg = document.getElementById('pinStatusMsg');
  const captureBtn = document.getElementById('pinCaptureBtn');
  const clearBtn = document.getElementById('pinClearBtn');
  const collapseBtn = document.getElementById('pinCollapseBtn');
  const gridEl = document.getElementById('pinGrid');
  const blindNoteEl = document.getElementById('pinBlindNote');

  const store = createPinStore(PIN_MAX);
  let trayOpen = false;
  let statusTimer = null;

  function isCurrentlyBlinded() {
    return typeof masked === 'function' ? !!masked() : (typeof blind !== 'undefined' && !!(blind.on && !blind.reveal));
  }

  function isQuizLocked() {
    if (typeof qz !== 'undefined' && qz.case && (qz.on || qz.open)) return true;
    const qState = monEl.dataset.quiz;
    if (qState === 'on' || qState === 'reveal') return true;
    return false;
  }

  function isBilateralActive() {
    if (typeof mon === 'undefined') return false;
    if (mon.skin === 'advance') return typeof ADV !== 'undefined' && ADV.ch === 4;
    if (mon.skin === 'sedline') return typeof R !== 'undefined' && !!(R.COLS && R.COLS.length);
    return false;
  }

  function effectiveSide() {
    if (!isBilateralActive()) return 'L';
    if (typeof mon !== 'undefined' && mon.skin === 'advance' && typeof ADV !== 'undefined') {
      return ADV.hemi === 'R' ? 'R' : 'L';
    }
    return 'L';
  }

  function readLiveEpoch() {
    const skin = typeof mon !== 'undefined' && mon.skin ? mon.skin : 'advance';
    const side = effectiveSide();
    const isRight = side === 'R';
    const bi = isBilateralActive();
    let cols = isRight && typeof R !== 'undefined' ? R.COLS : (typeof COLS !== 'undefined' ? COLS : []);
    let sef = isRight && typeof R !== 'undefined' ? R.lastSef : (typeof lastSef !== 'undefined' ? lastSef : null);
    let mf = isRight && typeof R !== 'undefined' ? R.lastMf : (typeof lastMf !== 'undefined' ? lastMf : null);
    let eeg = isRight && typeof R !== 'undefined'
      ? (R.DSIG && R.DSIG.length ? R.DSIG : R.SIG)
      : (typeof DSIG !== 'undefined' && DSIG.length ? DSIG : (typeof SIG !== 'undefined' ? SIG : []));
    let disc = false;
    let statusText = '';
    let elapsedSec = 0;
    let reviewMode = false;
    let eegUnavailable = '';
    let sed = null;

    if (typeof simT !== 'undefined' && Number.isFinite(simT)) {
      const t0 = typeof TL !== 'undefined' && TL.t0 != null ? TL.t0 : 0;
      elapsedSec = Math.max(0, simT - t0);
    }

    if (skin === 'advance' && typeof ADV !== 'undefined') {
      if (ADV.review && typeof advHist === 'function' && typeof advLb === 'function') {
        reviewMode = true;
        eegUnavailable = 'Raw EEG not stored in review';
        const reviewT = ADV.review.t != null ? ADV.review.t : ADV.review.now;
        const h = advHist(side);
        const end = Math.min(h.length, advLb(h, reviewT) + 1);
        cols = h.slice(Math.max(0, end - PIN_DSA_SECS), end);
        eeg = [];
        if (ADV.review.t != null && typeof advSideVals === 'function') {
          const v = advSideVals(side);
          sef = v ? v.sef : null;
          mf = v ? v.mf : null;
        } else {
          const lastRv = cols.length ? cols[cols.length - 1] : null;
          sef = lastRv && Number.isFinite(lastRv.sef) ? lastRv.sef : null;
          mf = lastRv && Number.isFinite(lastRv.mf) ? lastRv.mf : null;
        }
        const t0 = typeof TL !== 'undefined' && TL.t0 != null ? TL.t0 : 0;
        elapsedSec = Math.max(0, reviewT - t0);
      } else if (ADV.disc) {
        disc = true;
        statusText = 'Disconnected';
      }
    }

    if (skin === 'sedline' && typeof SED !== 'undefined') {
      if (SED.sim && (SED.sim.disc || SED.sim.none || SED.sim.off)) {
        disc = true;
        statusText = SED.sim.disc ? 'Disconnected' : SED.sim.none ? 'No sensor' : 'Sensor off';
      }
      if (typeof sedNums === 'function') {
        const sn = sedNums();
        if (sn && sn.v) {
          sed = {
            psi: sn.blank ? null : sn.v.psi,
            emg: sn.blank ? null : sn.v.emg,
            sr: sn.blank ? null : sn.v.sr,
            sefl: sn.blank ? null : sn.v.sefl,
            sefr: sn.blank ? null : sn.v.sefr,
            artf: sn.v.artf,
          };
        }
      }
    }

    const latest = cols.length ? cols[cols.length - 1] : null;
    const latestL = typeof COLS !== 'undefined' && COLS.length ? COLS[COLS.length - 1] : latest;
    const latestR = typeof R !== 'undefined' && R.COLS && R.COLS.length ? R.COLS[R.COLS.length - 1] : null;
    const palette = skin === 'advance' ? 'advance' : 'turbo';
    const dbLo = typeof mon !== 'undefined' && Number.isFinite(mon.dbLo) ? mon.dbLo : -3;
    const dbHi = typeof mon !== 'undefined' && Number.isFinite(mon.dbHi) ? mon.dbHi : 31;
    const eegScale = typeof mon !== 'undefined' && Number.isFinite(mon.scale) ? mon.scale : 50;

    return {
      skin,
      elapsedSec,
      side,
      bilateral: bi,
      palette,
      dbLo,
      dbHi,
      eegScale,
      fs: typeof FS !== 'undefined' ? FS : PIN_FS,
      eegSecs: PIN_EEG_SECS,
      dsaSecs: PIN_DSA_SECS,
      cols,
      eeg,
      latest,
      latestL,
      latestR,
      sed,
      sef,
      mf,
      disc,
      reviewMode,
      eegUnavailable,
      statusText,
      isBlinded: isCurrentlyBlinded(),
    };
  }

  function showStatus(msg) {
    if (statusTimer) { clearTimeout(statusTimer); statusTimer = null; }
    statusMsg.textContent = msg || '';
    if (msg) {
      statusTimer = setTimeout(() => {
        statusMsg.textContent = '';
        statusTimer = null;
      }, 3200);
    }
  }

  function dsaColorFor(dbVal, snap) {
    const x = clamp((dbVal - snap.dbLo) / (snap.dbHi - snap.dbLo), 0, 1);
    const idx = Math.max(0, Math.min(255, (x * 255) | 0));
    if (snap.palette === 'advance' && typeof ADV_LUT !== 'undefined') return ADV_LUT[idx];
    if (typeof LUT !== 'undefined') return LUT[idx];
    return [30, 120, 200];
  }

  function drawPinnedDsa(canvas, snap) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(160, Math.round(canvas.clientWidth || 280));
    const cssH = parseFloat(getComputedStyle(canvas).height) || 96;
    const h = Math.max(60, Math.round(cssH));
    const W = Math.round(w * dpr);
    const H = Math.round(h * dpr);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#05080f';
    ctx.fillRect(0, 0, w, h);

    const g = { x: 24, y: 5, w: Math.max(40, w - 42), h: Math.max(30, h - 18) };
    const cols = snap.dsa;
    const nCols = cols.length;

    if (snap.disc || !nCols) {
      ctx.strokeStyle = '#1f2b3d';
      ctx.strokeRect(g.x + 0.5, g.y + 0.5, g.w - 1, g.h - 1);
      ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = '#ffb454';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(snap.disc ? (snap.statusText || 'Sensor disconnected') : 'No DSA history yet', g.x + g.w / 2, g.y + g.h / 2);
      return;
    }

    // Offscreen column bitmap (1 pixel per second x NB frequency bins) stretched smoothly into g
    const totalCols = Math.max(nCols, Math.min(PIN_DSA_SECS, Math.max(30, nCols)));
    const off = document.createElement('canvas');
    off.width = totalCols;
    off.height = PIN_NB;
    const octx = off.getContext('2d');
    const img = octx.createImageData(totalCols, PIN_NB);
    const d = img.data;
    const start = totalCols - nCols;
    for (let x = 0; x < totalCols; x++) {
      const col = x >= start ? cols[x - start] : null;
      for (let y = 0; y < PIN_NB; y++) {
        const i = (y * totalCols + x) * 4;
        if (!col) {
          d[i] = 5; d[i + 1] = 8; d[i + 2] = 15; d[i + 3] = 255;
          continue;
        }
        const bin = Math.min(col.db.length - 1, PIN_NB - 1 - y);
        const rgb = dsaColorFor(col.db[bin], snap);
        d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 255;
      }
    }
    octx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, g.x, g.y, g.w, g.h);

    // Subtle 10 Hz / 20 Hz gridlines
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    for (const f of [10, 20]) {
      const y = Math.round(g.y + g.h * (1 - f / 30)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(g.x, y);
      ctx.lineTo(g.x + g.w, y);
      ctx.stroke();
    }

    // Frozen MF (purple) and SEF95 (white) overlays
    const drawLine = (key, color, lw) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i < nCols; i++) {
        const val = cols[i][key];
        if (val == null) { pen = false; continue; }
        const x = g.x + ((start + i + 0.5) / totalCols) * g.w;
        const y = g.y + g.h * (1 - clamp(val, 0, 30) / 30);
        if (pen) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        pen = true;
      }
      ctx.stroke();
    };
    drawLine('mf', 'rgba(194,142,255,0.8)', 1.1);
    drawLine('sef', '#ffffff', 1.45);

    ctx.strokeStyle = '#25334a';
    ctx.lineWidth = 1;
    ctx.strokeRect(g.x + 0.5, g.y + 0.5, g.w - 1, g.h - 1);

    // Frequency axis labels (left)
    ctx.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = '#8fa0ba';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const f of [0, 10, 20, 30]) {
      const y = clamp(g.y + g.h * (1 - f / 30), g.y + 5, g.y + g.h - 4);
      ctx.fillText(String(f), g.x - 4, y);
    }

    // Band letters on right margin
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8fa0ba';
    const Yf = (f) => g.y + g.h * (1 - f / 30);
    for (const [lo, hi, sym] of [[0.5, 4, 'δ'], [4, 8, 'θ'], [8, 13, 'α'], [13, 30, 'β']]) {
      ctx.fillText(sym, g.x + g.w + 4, (Yf(lo) + Yf(hi)) / 2);
    }

    // Bottom axis labels
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#8fa0ba';
    ctx.textAlign = 'left';
    ctx.fillText('-' + totalCols + 's', g.x, g.y + g.h + 2);
    ctx.textAlign = 'center';
    ctx.fillText('DSA 0–30 Hz', g.x + g.w / 2, g.y + g.h + 2);
    ctx.textAlign = 'right';
    ctx.fillText('pin', g.x + g.w, g.y + g.h + 2);
  }

  function drawPinnedEeg(canvas, snap) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(160, Math.round(canvas.clientWidth || 280));
    const cssH = parseFloat(getComputedStyle(canvas).height) || 64;
    const h = Math.max(44, Math.round(cssH));
    const W = Math.round(w * dpr);
    const H = Math.round(h * dpr);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#05080f';
    ctx.fillRect(0, 0, w, h);

    const secs = snap.eegSecs || PIN_EEG_SECS;
    const nExpected = Math.max(1, Math.round(secs * (snap.fs || PIN_FS)));
    const scale = snap.eegScale || 50;
    const sc = (h / 2) / scale;

    // 1 s gridlines & baseline
    ctx.strokeStyle = '#182334';
    ctx.lineWidth = 1;
    for (let k = 1; k < secs; k++) {
      const x = Math.round((w * k) / secs) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (const frac of [0.25, 0.5, 0.75]) {
      const y = Math.round(h * frac) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const eeg = snap.eeg;
    if (snap.disc || snap.reviewMode || !eeg || !eeg.length) {
      ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = snap.reviewMode ? '#9ab0ce' : '#ffb454';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const msg = snap.disc
        ? (snap.statusText || 'Sensor disconnected')
        : snap.reviewMode
          ? (snap.eegUnavailable || 'Raw EEG not stored in review')
          : 'No raw EEG';
      ctx.fillText(msg, w / 2, h / 2);
      return;
    }

    const n = eeg.length;
    const x0 = nExpected - n;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    ctx.strokeStyle = '#7ee0a1';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = ((x0 + i) / nExpected) * w;
      const y = h / 2 - eeg[i] * sc;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();

    // Compact EEG caption (left & right corners)
    ctx.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = 'rgba(5,8,15,0.78)';
    ctx.fillRect(3, 2, 58, 12);
    ctx.fillStyle = '#9ab0ce';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('EEG · ' + secs + ' s', 6, 3);

    const scaleTxt = '±' + Math.round(scale) + ' µV';
    const sw = Math.ceil(ctx.measureText(scaleTxt).width) + 6;
    ctx.fillStyle = 'rgba(5,8,15,0.78)';
    ctx.fillRect(w - sw - 3, 2, sw, 12);
    ctx.fillStyle = '#9ab0ce';
    ctx.textAlign = 'right';
    ctx.fillText(scaleTxt, w - 6, 3);
  }

  function redrawAllCanvases() {
    if (!trayOpen || trayEl.hidden) return;
    const snaps = store.list();
    for (const snap of snaps) {
      const card = gridEl.querySelector(`.pin-card[data-pin-id="${snap.id}"]`);
      if (!card) continue;
      const dsaCv = card.querySelector('.pin-dsa-cv');
      const eegCv = card.querySelector('.pin-eeg-cv');
      if (dsaCv) drawPinnedDsa(dsaCv, snap);
      if (eegCv) drawPinnedEeg(eegCv, snap);
    }
  }

  function updateCardMetricsOnly() {
    const nowBlinded = isCurrentlyBlinded();
    blindNoteEl.hidden = !nowBlinded && !store.list().some((s) => s.bisMasked);
    for (const snap of store.list()) {
      const card = gridEl.querySelector(`.pin-card[data-pin-id="${snap.id}"]`);
      if (!card) continue;
      const m = formatMetrics(snap, nowBlinded);
      card.dataset.bisMasked = String(m.bisMasked);
      const idxCell = card.querySelector('[data-metric-role="index"]');
      if (idxCell) {
        const rawIdx = snap.skin === 'sedline' ? snap.psi : snap.bis;
        const valEl = idxCell.querySelector('.pin-m-val');
        if (valEl && valEl.textContent !== m.index) valEl.textContent = m.index;
        idxCell.classList.toggle('is-masked', m.bisMasked);
        idxCell.dataset.bisState = m.bisMasked ? 'masked' : (rawIdx != null ? 'shown' : 'blank');
        idxCell.setAttribute('aria-label', m.bisMasked ? (m.indexLabel + ' masked') : (m.indexLabel + ' ' + m.index));
      }
    }
  }

  function buildCard(snap, nowBlinded) {
    const m = formatMetrics(snap, nowBlinded);
    const isSedLine = snap.skin === 'sedline';
    const rawIdx = isSedLine ? snap.psi : snap.bis;
    const card = document.createElement('article');
    card.className = 'pin-card';
    card.setAttribute('role', 'listitem');
    card.dataset.pinId = String(snap.id);
    card.dataset.pinSeq = String(snap.seq);
    card.dataset.skin = snap.skin || 'advance';
    card.dataset.review = snap.reviewMode ? 'true' : 'false';
    card.dataset.timestamp = snap.timestamp;
    card.dataset.bisMasked = String(m.bisMasked);

    const head = document.createElement('div');
    head.className = 'pin-card-head';

    const meta = document.createElement('div');
    meta.className = 'pin-card-meta';
    const title = document.createElement('span');
    title.className = 'pin-card-title';
    title.textContent = `Epoch ${snap.seq}`;
    const timeEl = document.createElement('time');
    timeEl.className = 'pin-card-time';
    timeEl.textContent = snap.timestamp;
    meta.append(title, timeEl);

    if (snap.skin && snap.skin !== 'advance') {
      const skinChip = document.createElement('span');
      skinChip.className = 'pin-chip-skin';
      skinChip.textContent = snap.skinLabel || snap.skin;
      skinChip.title = `Captured from ${snap.skinLabel || snap.skin}`;
      meta.append(skinChip);
    }
    if (snap.reviewMode) {
      const rvChip = document.createElement('span');
      rvChip.className = 'pin-chip-source';
      rvChip.textContent = 'Review';
      rvChip.title = 'Captured from Case Review history';
      meta.append(rvChip);
    }
    if (snap.bilateral) {
      const sideBadge = document.createElement('span');
      sideBadge.className = 'pin-chip-side';
      sideBadge.textContent = snap.side;
      sideBadge.title = snap.side === 'R' ? 'Right hemisphere' : 'Left hemisphere';
      meta.append(sideBadge);
    }
    if (snap.statusText) {
      const st = document.createElement('span');
      st.className = 'pin-chip-status';
      st.textContent = snap.statusText;
      meta.append(st);
    }

    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'icon-button pin-remove';
    rmBtn.innerHTML = CLOSE_ICON;
    rmBtn.setAttribute('aria-label', `Remove pinned epoch ${snap.seq} (${snap.timestamp})`);
    rmBtn.title = 'Remove pinned epoch';
    rmBtn.addEventListener('click', () => removePin(snap.id));

    head.append(meta, rmBtn);

    const plots = document.createElement('div');
    plots.className = 'pin-plots';

    const dsaCv = document.createElement('canvas');
    dsaCv.className = 'pin-dsa-cv';
    dsaCv.height = 96;
    dsaCv.setAttribute('role', 'img');
    dsaCv.setAttribute('aria-label', `Pinned DSA strip at ${snap.timestamp}`);

    if (snap.reviewMode || snap.eegUnavailable) {
      const eegMsg = document.createElement('div');
      eegMsg.className = 'pin-eeg-unavailable';
      eegMsg.dataset.reason = snap.reviewMode ? 'review' : 'unavailable';
      eegMsg.textContent = snap.eegUnavailable || 'Raw EEG not stored in review';
      plots.append(dsaCv, eegMsg);
    } else {
      const eegCv = document.createElement('canvas');
      eegCv.className = 'pin-eeg-cv';
      eegCv.height = 64;
      eegCv.setAttribute('role', 'img');
      eegCv.setAttribute('aria-label', `Pinned raw EEG trace at ${snap.timestamp}`);
      plots.append(dsaCv, eegCv);
    }

    const metrics = document.createElement('dl');
    metrics.className = 'pin-metrics';
    metrics.setAttribute('aria-label', `Metrics at ${snap.timestamp}`);

    const idxKey = isSedLine ? 'psi' : 'bis';
    const metricDefs = [
      { key: idxKey, role: 'index', label: m.indexLabel, val: m.index, masked: m.bisMasked, bisState: m.bisMasked ? 'masked' : (rawIdx != null ? 'shown' : 'blank') },
      { key: 'sef95', label: 'SEF95', val: m.sef95 },
      { key: 'mf', label: 'MF', val: m.mf },
      { key: 'emg', label: 'EMG', val: m.emg },
      { key: 'sr', label: 'SR', val: m.sr },
    ];
    for (const def of metricDefs) {
      const cell = document.createElement('div');
      cell.className = 'pin-metric' + (def.masked ? ' is-masked' : '');
      cell.dataset.metric = def.key;
      if (def.role) cell.dataset.metricRole = def.role;
      if (def.bisState) cell.dataset.bisState = def.bisState;
      if (def.role === 'index') cell.setAttribute('aria-label', def.masked ? (def.label + ' masked') : (def.label + ' ' + def.val));
      const dt = document.createElement('dt');
      dt.textContent = def.label;
      const dd = document.createElement('dd');
      dd.className = 'pin-m-val';
      dd.textContent = def.val;
      cell.append(dt, dd);
      metrics.append(cell);
    }

    card.append(head, plots, metrics);
    return card;
  }

  function renderTray() {
    const snaps = store.list();
    const n = snaps.length;
    const locked = isQuizLocked();
    const nowBlinded = isCurrentlyBlinded();

    trayEl.dataset.count = String(n);
    countLabel.textContent = `${n} / ${PIN_MAX}`;
    pinBadge.textContent = String(n);
    pinBadge.hidden = n === 0;
    toggleBadge.textContent = String(n);

    const showTray = !locked && trayOpen && n > 0;
    trayEl.hidden = !showTray;
    if (showTray) monEl.dataset.pin = 'open';
    else delete monEl.dataset.pin;

    // Toolbar controls
    pinBtn.hidden = locked;
    pinBtn.disabled = locked;
    pinBtn.setAttribute('aria-expanded', String(showTray));
    const atLimit = n >= PIN_MAX;
    pinBtn.title = locked
      ? 'Unavailable during a scripted quiz'
      : atLimit
        ? `Maximum ${PIN_MAX} pinned epochs reached — open tray to manage`
        : 'Pin current DSA and raw EEG epoch for side-by-side comparison';

    trayToggleBtn.hidden = locked || n === 0 || showTray;
    trayToggleBtn.disabled = locked;
    trayToggleBtn.setAttribute('aria-expanded', String(showTray));
    trayToggleBtn.setAttribute('aria-label', `Show ${n} pinned epoch${n === 1 ? '' : 's'} for comparison`);

    captureBtn.disabled = locked || atLimit;
    captureBtn.title = atLimit ? `Maximum ${PIN_MAX} pinned epochs — remove one to pin another` : 'Pin current epoch';
    clearBtn.disabled = locked || n === 0;

    blindNoteEl.hidden = !nowBlinded && !snaps.some((s) => s.bisMasked);

    // Rebuild cards cleanly
    gridEl.innerHTML = '';
    for (const snap of snaps) {
      gridEl.append(buildCard(snap, nowBlinded));
    }
    if (n === 1) {
      const hint = document.createElement('div');
      hint.className = 'pin-slot-hint';
      hint.setAttribute('aria-hidden', 'true');
      hint.innerHTML =
        '<span>Change anaesthetic depth or advance the case, then tap <b>Pin current</b> to compare two epochs side by side.</span>';
      gridEl.append(hint);
    }

    placePinTray();
    if (typeof wsRow === 'function') wsRow();
    if (typeof scheduleFit === 'function') scheduleFit();

    if (showTray) {
      requestAnimationFrame(() => {
        placePinTray();
        if (typeof wsRow === 'function') wsRow();
        if (typeof fitMonitor === 'function') fitMonitor();
        redrawAllCanvases();
      });
    }
  }

  function pinCurrentEpoch() {
    if (isQuizLocked()) return null;
    if (store.isFull()) {
      trayOpen = true;
      renderTray();
      showStatus(`Limit of ${PIN_MAX} pinned epochs reached — remove one to pin another.`);
      return null;
    }
    const res = store.add(readLiveEpoch());
    if (!res.added) return null;
    trayOpen = true;
    renderTray();
    showStatus(`Pinned epoch ${res.snap.seq} (${res.snap.timestamp}).`);
    return res.snap;
  }

  function removePin(id) {
    store.remove(id);
    if (store.count() === 0) trayOpen = false;
    showStatus('');
    renderTray();
  }

  function clearPins() {
    store.clear();
    trayOpen = false;
    showStatus('');
    renderTray();
  }

  function setTrayOpen(open) {
    if (isQuizLocked()) {
      trayOpen = false;
      renderTray();
      return;
    }
    trayOpen = !!open && store.count() > 0;
    renderTray();
  }

  function syncQuizAndBlind() {
    const locked = isQuizLocked();
    if (locked) {
      if (store.count() > 0 || trayOpen || !pinBtn.hidden || !pinBtn.disabled) {
        store.clear();
        trayOpen = false;
        showStatus('');
        renderTray();
      }
      return;
    }
    if (pinBtn.hidden || pinBtn.disabled) {
      renderTray();
      return;
    }
    if (store.count() > 0) updateCardMetricsOnly();
  }

  pinBtn.addEventListener('click', () => pinCurrentEpoch());
  captureBtn.addEventListener('click', () => pinCurrentEpoch());
  clearBtn.addEventListener('click', () => {
    clearPins();
    pinBtn.focus({ preventScroll: true });
  });
  collapseBtn.addEventListener('click', () => {
    setTrayOpen(false);
    (trayToggleBtn.hidden ? pinBtn : trayToggleBtn).focus({ preventScroll: true });
  });
  trayToggleBtn.addEventListener('click', () => setTrayOpen(true));

  // React to blind/reveal/quiz/class changes immediately
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver(() => {
      syncQuizAndBlind();
      placePinTray();
      if (trayOpen && !trayEl.hidden) redrawAllCanvases();
    }).observe(monEl, { attributes: true, attributeFilter: ['data-blind', 'data-quiz', 'data-psd', 'data-skin', 'class'] });
  }
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      if (trayOpen && !trayEl.hidden) redrawAllCanvases();
    }).observe(trayEl);
  }
  window.addEventListener('resize', () => {
    placePinTray();
    if (trayOpen && !trayEl.hidden) redrawAllCanvases();
  });
  document.addEventListener('fullscreenchange', () => {
    placePinTray();
    if (trayOpen && !trayEl.hidden) redrawAllCanvases();
  });

  if (typeof caseSel !== 'undefined' && caseSel) caseSel.addEventListener('change', syncQuizAndBlind);
  if (typeof quizBtn !== 'undefined' && quizBtn) quizBtn.addEventListener('click', syncQuizAndBlind);
  setInterval(syncQuizAndBlind, 250);
  syncQuizAndBlind();

  // Expose controlled API for tests & debugging
  root.pinCompare = {
    pin: pinCurrentEpoch,
    remove: removePin,
    clear: clearPins,
    setOpen: setTrayOpen,
    list: () => store.list(),
    count: () => store.count(),
    isOpen: () => trayOpen && !trayEl.hidden,
    isQuizLocked,
  };
})(typeof window !== 'undefined' ? window : globalThis);

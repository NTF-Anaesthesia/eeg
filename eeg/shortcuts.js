// Presenter keyboard shortcuts (Space, B, I, E, S, ?) and discoverable shortcut help sheet on / and /workshop/.
// Loaded after share.js (and ws-page.js on /workshop/). Zero external dependencies.
(function (root) {
  'use strict';

  const MAIN_SPEEDS = [1, 2, 5, 10];
  const WORKSHOP_SPEEDS = [1, 3, 5, 10, 30, 60];

  function matchShortcut(e, opts) {
    const allowRepeat = !!(opts && opts.allowRepeat);
    if (!e || e.defaultPrevented || (!allowRepeat && e.repeat) || e.isComposing || e.keyCode === 229) return null;
    if (e.ctrlKey || e.metaKey || e.altKey) return null;
    if (e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar') return 'space';
    if (e.key === '?') return 'help';
    if (typeof e.key === 'string' && e.key.length === 1) {
      const k = e.key.toLowerCase();
      if (k === 'b') return 'blind';
      if (k === 'i') return 'induce';
      if (k === 'e') return 'emerge';
      if (k === 's') return 'speed';
    }
    return null;
  }

  function nextSpeed(current, steps) {
    const list = Array.isArray(steps) && steps.length ? steps : MAIN_SPEEDS;
    const cur = Number(current);
    for (let i = 0; i < list.length; i++) {
      if (list[i] > cur) return list[i];
    }
    return list[0];
  }

  function isEditableElement(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.isContentEditable) return true;
    if (typeof el.getAttribute === 'function') {
      const ce = el.getAttribute('contenteditable');
      if (ce === '' || ce === 'true' || ce === 'plaintext-only') return true;
    }
    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (typeof el.closest === 'function') {
      if (el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]')) {
        return true;
      }
    }
    return false;
  }

  const api = {
    MAIN_SPEEDS,
    WORKSHOP_SPEEDS,
    matchShortcut,
    nextSpeed,
    isEditableElement,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.EEGShortcuts = api;

  if (typeof document === 'undefined' || !document.getElementById('monitor')) return;

  const monEl = document.getElementById('monitor');
  const bar = monEl.querySelector('.demo-toolbar');
  if (!bar) return;

  const isWorkshop = !!(typeof WS_PAGE !== 'undefined' && WS_PAGE);

  const HELP_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' +
    '<circle cx="12" cy="12" r="9"/>' +
    '<path d="M9.4 9.5a2.6 2.6 0 0 1 5.1.8c0 1.7-2.5 2.1-2.5 3.5"/>' +
    '<circle cx="12" cy="17.1" r="0.8" fill="currentColor" stroke="none"/>' +
    '</svg>';

  const CLOSE_ICON =
    typeof icon === 'function'
      ? icon('close')
      : '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="m6 6 12 12M6 18 18 6"/></svg>';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'shortcutsBtn';
  btn.className = 'icon-button shortcuts-btn';
  btn.innerHTML = HELP_ICON;
  btn.setAttribute('aria-label', 'Keyboard shortcuts');
  btn.title = 'Keyboard shortcuts (?)';
  btn.setAttribute('aria-haspopup', 'dialog');
  btn.setAttribute('aria-controls', 'shortcutsDialog');
  btn.setAttribute('aria-expanded', 'false');

  const fsBtn = document.getElementById('fullScreen');
  if (fsBtn && fsBtn.parentNode === bar) fsBtn.before(btn);
  else bar.append(btn);

  const speedRangeText = isWorkshop ? '1×–60×' : '1×–10×';

  const dialog = document.createElement('dialog');
  dialog.id = 'shortcutsDialog';
  dialog.className = 'shortcuts-dialog';
  dialog.setAttribute('aria-labelledby', 'shortcutsTitle');
  dialog.innerHTML =
    '<div class="shortcuts-head">' +
      '<h2 id="shortcutsTitle" tabindex="-1">Keyboard shortcuts</h2>' +
      `<button type="button" id="shortcutsClose" class="icon-button shortcuts-close" aria-label="Close keyboard shortcuts" title="Close">${CLOSE_ICON}</button>` +
    '</div>' +
    '<div class="shortcuts-body">' +
      '<dl class="shortcuts-list">' +
        '<div class="shortcuts-row"><dt><kbd>Space</kbd></dt><dd>Play or pause simulation</dd></div>' +
        '<div class="shortcuts-row" data-quiz-lock="1"><dt><kbd>B</kbd></dt><dd>Toggle blind / reveal index <span class="shortcuts-lock-tag" hidden>Paused in quiz</span></dd></div>' +
        '<div class="shortcuts-row" data-quiz-lock="1"><dt><kbd>I</kbd></dt><dd>Induce <span class="shortcuts-lock-tag" hidden>Paused in quiz</span></dd></div>' +
        '<div class="shortcuts-row" data-quiz-lock="1"><dt><kbd>E</kbd></dt><dd>Emerge <span class="shortcuts-lock-tag" hidden>Paused in quiz</span></dd></div>' +
        `<div class="shortcuts-row"><dt><kbd>S</kbd></dt><dd>Cycle playback speed (${speedRangeText})</dd></div>` +
        '<div class="shortcuts-row"><dt><kbd>?</kbd></dt><dd>Open or close this shortcut sheet</dd></div>' +
        '<div class="shortcuts-row"><dt><kbd>Esc</kbd></dt><dd>Close this sheet without leaving full screen</dd></div>' +
      '</dl>' +
      '<p class="shortcuts-note" id="shortcutsNote">Ignored while focus is in an input, select or text field, when another dialog is open, or with Ctrl / Cmd / Alt. Blind/reveal, Induce and Emerge are disabled during an active quiz.</p>' +
    '</div>';

  monEl.append(dialog);

  const elTitle = dialog.querySelector('#shortcutsTitle');
  const elClose = dialog.querySelector('#shortcutsClose');
  let returnFocusTo = null;

  function isQuizActive() {
    return typeof qz !== 'undefined' && !!qz.case && (qz.on || qz.open);
  }

  function isOtherModalOpen() {
    const openDialogs = document.querySelectorAll('dialog[open]');
    for (let i = 0; i < openDialogs.length; i++) {
      if (openDialogs[i] !== dialog) return true;
    }
    const qCard = document.getElementById('quizCard');
    if (qCard && !qCard.hidden) return true;
    const roleDialogs = document.querySelectorAll('[role="dialog"]');
    for (let i = 0; i < roleDialogs.length; i++) {
      const el = roleDialogs[i];
      if (el === dialog || el.hidden) continue;
      if (el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden') return true;
    }
    return false;
  }

  function syncSheetState() {
    const locked = isQuizActive();
    dialog.querySelectorAll('[data-quiz-lock]').forEach(row => {
      row.classList.toggle('is-locked', locked);
      const tag = row.querySelector('.shortcuts-lock-tag');
      if (tag) tag.hidden = !locked;
    });
  }

  function openShortcuts() {
    if (dialog.open) return;
    if (isOtherModalOpen()) return;
    if (typeof speedControl !== 'undefined' && speedControl) speedControl.open = false;
    returnFocusTo = document.activeElement && document.activeElement !== document.body ? document.activeElement : btn;
    syncSheetState();
    dialog.showModal();
    if (elTitle) elTitle.focus({ preventScroll: true });
    btn.setAttribute('aria-expanded', 'true');
  }

  function restoreFocus() {
    const candidate = returnFocusTo;
    returnFocusTo = null;
    const ok = candidate && candidate.isConnected && candidate !== document.body && !candidate.disabled && candidate.getClientRects().length > 0;
    const target = ok ? candidate : btn;
    if (target && typeof target.focus === 'function') target.focus({ preventScroll: true });
  }

  function closeShortcuts() {
    if (!dialog.open) return;
    btn.setAttribute('aria-expanded', 'false');
    dialog.close();
    restoreFocus();
  }

  function toggleShortcuts() {
    if (dialog.open) closeShortcuts();
    else openShortcuts();
  }

  btn.addEventListener('click', toggleShortcuts);
  elClose.addEventListener('click', closeShortcuts);

  dialog.addEventListener('close', () => {
    btn.setAttribute('aria-expanded', 'false');
    if (returnFocusTo) restoreFocus();
  });

  dialog.addEventListener('click', e => {
    if (e.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeShortcuts();
    }
  });

  dialog.addEventListener('keydown', e => {
    if (e.key === 'Escape' && dialog.open) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      closeShortcuts();
      return;
    }
    if (e.key !== 'Tab') return;
    const focusable = [...dialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
      .filter(el => el.getClientRects().length && !el.disabled);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  // Capture-phase Escape guard so dismissing the open shortcut sheet never leaks to presentationUI(false).
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && dialog.open) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      closeShortcuts();
    }
  }, true);

  function getSpeedSteps() {
    if (typeof WS_SPEEDS !== 'undefined' && Array.isArray(WS_SPEEDS) && WS_SPEEDS.length) return WS_SPEEDS;
    const segBtns = [...document.querySelectorAll('#speedSeg button[data-speed]')];
    if (segBtns.length) return segBtns.map(b => Number(b.dataset.speed)).filter(Number.isFinite);
    return MAIN_SPEEDS;
  }

  function isSpeedLocked() {
    const segBtns = [...document.querySelectorAll('#speedSeg button[data-speed]')];
    if (segBtns.length) return segBtns.every(b => b.disabled);
    const slider = document.getElementById('playSpeed');
    return !!(slider && slider.disabled);
  }

  document.addEventListener('keydown', e => {
    const action = matchShortcut(e, { allowRepeat: true });
    if (!action) return;

    if (isEditableElement(e.target) || isEditableElement(document.activeElement)) return;

    if (dialog.open) {
      if (!e.repeat && action === 'help') {
        e.preventDefault();
        closeShortcuts();
      }
      return;
    }

    if (isOtherModalOpen()) return;

    if (action === 'space') {
      const pauseBtn = document.getElementById('pause');
      if (!pauseBtn || pauseBtn.disabled) return;
      e.preventDefault();
      if (!e.repeat) pauseBtn.click();
      return;
    }

    if (e.repeat) return;

    if (action === 'help') {
      e.preventDefault();
      openShortcuts();
      return;
    }

    if (action === 'blind') {
      if (isQuizActive()) return;
      const bBtn = document.getElementById('blindBtn');
      const rBtn = document.getElementById('revealBtn');
      if (typeof blind === 'undefined' || typeof setBlind !== 'function' || typeof setReveal !== 'function') return;
      if ((bBtn && bBtn.disabled) || (blind.on && rBtn && rBtn.disabled)) return;
      e.preventDefault();
      if (!blind.on) setBlind(true);
      else setReveal(!blind.reveal);
      return;
    }

    if (action === 'induce') {
      if (isQuizActive()) return;
      const indBtn = document.getElementById('induceBtn');
      if (!indBtn || indBtn.disabled) return;
      e.preventDefault();
      indBtn.click();
      return;
    }

    if (action === 'emerge') {
      if (isQuizActive()) return;
      const wkBtn = document.getElementById('wakeBtn');
      if (!wkBtn || wkBtn.disabled) return;
      e.preventDefault();
      wkBtn.click();
      return;
    }

    if (action === 'speed') {
      if (isSpeedLocked()) return;
      if (typeof setSpeed !== 'function' || typeof speed === 'undefined') return;
      e.preventDefault();
      const next = nextSpeed(speed, getSpeedSteps());
      window.speedPicked = true;
      setSpeed(next);
      if (typeof syncPlayback === 'function') syncPlayback();
    }
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);

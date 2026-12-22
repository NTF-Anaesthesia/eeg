// Offline facilitator Share modal and inline SVG QR deep-link builder (?case=, ?blind=1, ?bi=1, ?quiz=1).
// Loaded after quiz.js (and ws-page.js on /workshop/) and share-qr.js. Zero external dependencies or network requests.
(function () {
  'use strict';
  if (typeof EEGShare === 'undefined' || typeof wsStrip === 'undefined') return;

  // Restore ?bi=1 on the main page too (ws-page.js already handles /workshop/).
  // Do not rewrite the main page's address bar on manual channel clicks so reload returns to unilateral.
  if (!WS_PAGE && wsParams.get('bi') === '1') {
    const btn = document.querySelector('#channelChoice [data-ch="4"]');
    if (btn && typeof ADV !== 'undefined' && ADV.ch !== 4) btn.click();
  }

  const shareIcon =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="3" y="3" width="7" height="7" rx="1"/>' +
    '<rect x="14" y="3" width="7" height="7" rx="1"/>' +
    '<rect x="3" y="14" width="7" height="7" rx="1"/>' +
    '<path d="M14 14h3v3h-3zM20 14v3h-1M14 20h3M20 20h1"/>' +
    '</svg>';

  const shareBtn = document.createElement('button');
  shareBtn.type = 'button';
  shareBtn.id = 'shareBtn';
  shareBtn.className = 'ws-share';
  shareBtn.innerHTML = `${shareIcon}<span>Share</span>`;
  shareBtn.setAttribute('aria-haspopup', 'dialog');
  shareBtn.setAttribute('aria-controls', 'shareDialog');
  shareBtn.setAttribute('aria-expanded', 'false');
  shareBtn.title = 'Share a deep link and offline QR code for this setup';
  wsStrip.append(shareBtn);

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const caseOptions = Object.entries(CASES)
    .map(([id, c]) => `<option value="${esc(id)}">${esc(c.label)}</option>`)
    .join('');

  const dialog = document.createElement('dialog');
  dialog.id = 'shareDialog';
  dialog.className = 'share-dialog';
  dialog.setAttribute('aria-labelledby', 'shareTitle');
  dialog.innerHTML =
    '<div class="share-head">' +
      '<h2 id="shareTitle">Share session link</h2>' +
      '<button type="button" id="shareClose" class="icon-button share-close" aria-label="Close share dialog" title="Close">' +
        icon('close') +
      '</button>' +
    '</div>' +
    '<div class="share-grid">' +
      '<div class="share-controls">' +
        '<label class="share-field" for="shareCase">' +
          '<span>Case</span>' +
          `<select id="shareCase"><option value="">No case (free play)</option>${caseOptions}</select>` +
        '</label>' +
        '<div class="share-toggles" role="group" aria-label="Session options">' +
          '<button type="button" id="shareBlind" class="share-toggle" role="switch" aria-checked="false">' +
            '<span class="share-toggle-text"><b>Blinded mode</b><small>Hide the BIS number on load (?blind=1)</small></span>' +
            '<span class="share-pill" aria-hidden="true"></span>' +
          '</button>' +
          '<button type="button" id="shareBi" class="share-toggle" role="switch" aria-checked="false">' +
            '<span class="share-toggle-text"><b>Bilateral sensor</b><small>Open 4-channel bilateral view (?bi=1)</small></span>' +
            '<span class="share-pill" aria-hidden="true"></span>' +
          '</button>' +
          '<button type="button" id="shareQuiz" class="share-toggle" role="switch" aria-checked="false">' +
            '<span class="share-toggle-text"><b>Start in quiz mode</b><small>Checkpoint questions, always blinded (?quiz=1)</small></span>' +
            '<span class="share-pill" aria-hidden="true"></span>' +
          '</button>' +
        '</div>' +
        '<div class="share-link-block">' +
          '<label class="share-label" for="shareUrl">Deep link</label>' +
          '<div class="share-link-row">' +
            '<input type="text" id="shareUrl" class="share-url" readonly spellcheck="false" autocomplete="off">' +
            '<button type="button" id="shareCopy" class="share-copy">Copy link</button>' +
          '</div>' +
          '<p id="shareStatus" class="share-status" role="status" aria-live="polite"></p>' +
        '</div>' +
      '</div>' +
      '<div class="share-qr-col">' +
        '<div id="shareQrBox" class="share-qr-box"></div>' +
        '<p class="share-qr-note">Offline QR · generated locally</p>' +
      '</div>' +
    '</div>';

  workspace.append(dialog);

  const elClose = dialog.querySelector('#shareClose');
  const elCase = dialog.querySelector('#shareCase');
  const elBlind = dialog.querySelector('#shareBlind');
  const elBi = dialog.querySelector('#shareBi');
  const elQuiz = dialog.querySelector('#shareQuiz');
  const elUrl = dialog.querySelector('#shareUrl');
  const elCopy = dialog.querySelector('#shareCopy');
  const elStatus = dialog.querySelector('#shareStatus');
  const elQrBox = dialog.querySelector('#shareQrBox');

  const state = { caseId: '', blind: false, bi: false, quiz: false };
  let copyTimer = null;

  function setSwitch(btn, on) {
    btn.setAttribute('aria-checked', String(!!on));
  }

  function renderShare() {
    if (state.quiz) state.blind = true;
    elCase.value = state.caseId;
    setSwitch(elBlind, state.blind);
    setSwitch(elBi, state.bi);
    setSwitch(elQuiz, state.quiz);

    const url = EEGShare.buildShareUrl(location.href, {
      caseId: state.caseId,
      blind: state.blind,
      bi: state.bi,
      quiz: state.quiz,
      isWorkshopPage: WS_PAGE,
      validCases: Object.keys(CASES),
    });

    elUrl.value = url;
    elQrBox.innerHTML = EEGShare.qrToSvg(url, {
      id: 'shareQrSvg',
      className: 'share-qr-svg',
      ecLevel: 'M',
      quiet: 4,
      label: `QR code for ${url}`,
    });
  }

  function quizCaseActive() {
    return typeof qz !== 'undefined' && !!qz.case && (qz.on || qz.open);
  }

  function syncFromLive() {
    const quizActive = quizCaseActive();
    state.caseId = quizActive ? '' : ((typeof story !== 'undefined' && story && story.case) || '');
    state.quiz = typeof qz !== 'undefined' && !!qz.on;
    state.blind = state.quiz ? true : (typeof blind !== 'undefined' && !!blind.on);
    state.bi = typeof ADV !== 'undefined' && ADV.ch === 4;
    elStatus.textContent = '';
    elCopy.textContent = 'Copy link';
    renderShare();
  }

  function openShare() {
    syncShareLock();
    if (shareBtn.disabled) return;
    if (typeof speedControl !== 'undefined') speedControl.open = false;
    syncFromLive();
    dialog.showModal();
    shareBtn.setAttribute('aria-expanded', 'true');
  }

  function closeShare() {
    if (dialog.open) dialog.close();
  }

  shareBtn.addEventListener('click', openShare);
  elClose.addEventListener('click', closeShare);
  dialog.addEventListener('close', () => {
    shareBtn.setAttribute('aria-expanded', 'false');
    if (copyTimer) { clearTimeout(copyTimer); copyTimer = null; }
    shareBtn.focus({ preventScroll: true });
  });
  dialog.addEventListener('click', e => {
    if (e.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeShare();
    }
  });
  dialog.addEventListener('keydown', e => {
    // Scope Escape to the open modal so dismissing Share preserves presentation mode when native fullscreen is unavailable.
    if (e.key === 'Escape') { e.stopPropagation(); return; }
    if (e.key !== 'Tab') return;
    const focusable = [...dialog.querySelectorAll('button, select, input')].filter(el => el.getClientRects().length && !el.disabled);
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  elCase.addEventListener('change', () => { state.caseId = elCase.value; elStatus.textContent = ''; renderShare(); });
  elBlind.addEventListener('click', () => {
    state.blind = !state.blind;
    if (!state.blind) state.quiz = false;
    elStatus.textContent = '';
    renderShare();
  });
  elBi.addEventListener('click', () => { state.bi = !state.bi; elStatus.textContent = ''; renderShare(); });
  elQuiz.addEventListener('click', () => {
    state.quiz = !state.quiz;
    if (state.quiz) state.blind = true;
    elStatus.textContent = '';
    renderShare();
  });

  elUrl.addEventListener('focus', () => elUrl.select());

  async function copyUrl() {
    const text = elUrl.value;
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (e) {}
    if (!ok) {
      try {
        elUrl.focus();
        elUrl.select();
        ok = document.execCommand('copy');
      } catch (e) {}
    }
    elCopy.textContent = ok ? 'Copied' : 'Copy link';
    elStatus.textContent = ok ? 'Link copied to clipboard.' : 'Select and copy the link above.';
    if (copyTimer) clearTimeout(copyTimer);
    copyTimer = setTimeout(() => { elCopy.textContent = 'Copy link'; }, 2400);
  }
  elCopy.addEventListener('click', copyUrl);

  // Keep the facilitator builder available before quiz start, and lock Share during an active quiz case
  // (both running and at checkpoints) so it cannot expose the hidden case label or deep link.
  function syncShareLock() {
    const atCheckpoint = typeof qz !== 'undefined' && qz.open && !!qz.case;
    const locked = quizCaseActive();
    if (locked) {
      if (dialog.open) closeShare();
      if (state.caseId) {
        state.caseId = '';
        elCase.value = '';
        elUrl.value = '';
        elQrBox.innerHTML = '';
      }
    }
    if (shareBtn.disabled !== locked) shareBtn.disabled = locked;
    shareBtn.title = atCheckpoint
      ? 'Continue the case from the quiz card'
      : locked
        ? 'Share is unavailable while a quiz case is running'
        : 'Share a deep link and offline QR code for this setup';
  }
  if (typeof caseSel !== 'undefined' && caseSel) caseSel.addEventListener('change', syncShareLock);
  if (typeof quizBtn !== 'undefined' && quizBtn) quizBtn.addEventListener('click', syncShareLock);
  setInterval(syncShareLock, 250);
  syncShareLock();
})();

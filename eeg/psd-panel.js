// Opt-in collapsible live 0-30 Hz Power Spectral Density (PSD) and Compressed Spectral Array (CSA) teaching panel.
// Reuses the FFT spectral columns (COLS / R.COLS, 0.5 Hz bins, 0-30 Hz) and SEF95 / MF values from app.js.
// Pure helpers are exposed on PSD_MODEL so Node unit tests can verify them without a browser.
(function (root) {
  'use strict';

  const PSD_MAX_HZ = 30;
  const PSD_NB = 61; // 0 to 30 Hz inclusive at 0.5 Hz bins (k = 0..60)
  const PSD_BANDS = [
    { id: 'delta', sym: 'δ', name: 'Delta', lo: 0.5, hi: 4, tint: 'rgba(96,160,255,0.09)', col: '#78b4ff' },
    { id: 'theta', sym: 'θ', name: 'Theta', lo: 4, hi: 8, tint: 'rgba(78,205,172,0.07)', col: '#5cd6b8' },
    { id: 'alpha', sym: 'α', name: 'Alpha', lo: 8, hi: 13, tint: 'rgba(255,184,76,0.10)', col: '#ffb84d' },
    { id: 'beta', sym: 'β', name: 'Beta', lo: 13, hi: 30, tint: 'rgba(240,120,162,0.06)', col: '#f082a8' },
  ];

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function psdColLen(col, maxBins) {
    if (!col || !col.db) return 0;
    const avail = col.db.length + (Number.isFinite(col.db30) ? 1 : 0);
    return maxBins ? Math.min(maxBins, avail) : avail;
  }

  function psdBinAt(col, k) {
    if (!col || !col.db || !col.db.length) return -40;
    if (k < col.db.length) return col.db[k];
    if (k === col.db.length && Number.isFinite(col.db30)) return col.db30;
    return col.db[col.db.length - 1];
  }

  function psdColSpectrum(col, len) {
    const out = new Float32Array(len);
    for (let k = 0; k < len; k++) out[k] = psdBinAt(col, k);
    return out;
  }

  // Average linear power across up to maxWindow recent matching epochs so peaks stand out while remaining live every second.
  function psdSmoothSpectrum(cols, maxWindow, nb) {
    maxWindow = maxWindow || 5;
    nb = nb || PSD_NB;
    if (!cols || !cols.length) return null;
    const latest = cols[cols.length - 1];
    if (!latest || !latest.db) return null;
    const len = psdColLen(latest, nb);
    const wantClean = !latest.sp && !latest.art && latest.sqi >= 15;
    const picked = [];
    const scanMax = Math.min(cols.length, wantClean ? maxWindow * 2 : 2);
    for (let i = cols.length - 1; i >= cols.length - scanMax && picked.length < (wantClean ? maxWindow : 2); i--) {
      const c = cols[i];
      if (!c || !c.db) continue;
      if (wantClean) {
        if (c.sp || c.art || c.sqi < 15) continue;
      } else if (!!c.sp !== !!latest.sp) {
        break;
      }
      picked.push(c);
    }
    if (!picked.length) picked.push(latest);
    const db = new Float32Array(len);
    for (let k = 0; k < len; k++) {
      let sumP = 0;
      for (let j = 0; j < picked.length; j++) {
        sumP += Math.pow(10, psdBinAt(picked[j], k) / 10);
      }
      db[k] = 10 * Math.log10(Math.max(1e-6, sumP / picked.length));
    }
    return {
      db,
      rawDb: psdColSpectrum(latest, len),
      nAvg: picked.length,
      suppressed: !!latest.sp,
      artefact: !!latest.art,
      sqi: latest.sqi,
    };
  }

  // Relative power share across standard EEG frequency bands (0.5-30 Hz).
  function psdBandPower(db, df) {
    df = df || 0.5;
    const bands = { delta: 0, theta: 0, alpha: 0, beta: 0 };
    let total = 0;
    if (!db || !db.length) return { total: 0, bands, pct: { delta: 0, theta: 0, alpha: 0, beta: 0 } };
    for (let k = 1; k < db.length; k++) {
      const f = k * df;
      if (f > PSD_MAX_HZ) break;
      const p = Math.pow(10, db[k] / 10);
      total += p;
      if (f < 4) bands.delta += p;
      else if (f < 8) bands.theta += p;
      else if (f < 13) bands.alpha += p;
      else bands.beta += p;
    }
    const denom = total > 0 ? total : 1;
    return {
      total,
      bands,
      pct: {
        delta: (100 * bands.delta) / denom,
        theta: (100 * bands.theta) / denom,
        alpha: (100 * bands.alpha) / denom,
        beta: (100 * bands.beta) / denom,
      },
    };
  }

  function psdMarkerX(freq, plotX, plotW, maxHz) {
    maxHz = maxHz || PSD_MAX_HZ;
    if (freq == null || !Number.isFinite(freq)) return null;
    return plotX + (clamp(freq, 0, maxHz) / maxHz) * plotW;
  }

  // Compute collision-free tag boxes for MF and SEF95 markers at the top of the chart.
  function psdTagLayout(mfX, sefX, mfW, sefW, plotX, plotW) {
    const pad = 3;
    const place = (x, w) => (x == null ? null : clamp(x - w / 2, plotX + pad, plotX + plotW - w - pad));
    const out = { mf: null, sef: null };
    const mx = place(mfX, mfW);
    const sx = place(sefX, sefW);
    if (sx != null) out.sef = { x: sx, w: sefW, row: 0 };
    if (mx != null) out.mf = { x: mx, w: mfW, row: 0 };
    if (out.mf && out.sef) {
      const overlap = out.mf.x < out.sef.x + out.sef.w + 4 && out.sef.x < out.mf.x + out.mf.w + 4;
      if (overlap) out.mf.row = 1;
    }
    return out;
  }

  // Sample ordered slices (oldest -> newest) for the Compressed Spectral Array (CSA) waterfall.
  function psdCsaSlices(cols, maxSlices, strideSec, nb) {
    maxSlices = maxSlices || 22;
    strideSec = strideSec || 4;
    nb = nb || PSD_NB;
    if (!cols || !cols.length) return [];
    const n = cols.length;
    const step = n < maxSlices * strideSec ? Math.max(1, Math.floor(n / maxSlices)) : strideSec;
    const indices = [];
    for (let idx = n - 1; idx >= 0 && indices.length < maxSlices; idx -= step) {
      indices.push(idx);
    }
    indices.reverse();
    const lastN = cols[n - 1].n ?? n - 1;
    return indices.map((idx) => {
      const c = cols[idx];
      const len = psdColLen(c, nb);
      const db = new Float32Array(len);
      if (c.sp) {
        for (let k = 0; k < len; k++) db[k] = psdBinAt(c, k);
      } else {
        const i0 = Math.max(0, idx - 1);
        const i1 = Math.min(n - 1, idx + 1);
        for (let k = 0; k < len; k++) {
          let sumP = 0;
          let cnt = 0;
          for (let j = i0; j <= i1; j++) {
            const cj = cols[j];
            if (!cj || !cj.db || cj.sp) continue;
            sumP += Math.pow(10, psdBinAt(cj, k) / 10);
            cnt++;
          }
          db[k] = cnt ? 10 * Math.log10(Math.max(1e-6, sumP / cnt)) : psdBinAt(c, k);
        }
      }
      const validMetrics = c.sqi >= 15 && c.bis !== null;
      return {
        db,
        sef: validMetrics ? c.sef : null,
        mf: validMetrics ? c.mf : null,
        suppressed: !!c.sp,
        sqi: c.sqi,
        ageSec: Math.max(0, lastN - (c.n ?? idx)),
      };
    });
  }

  // SedLine per-side SEF/MF availability (matches sedVals / sedNums / sedFmt in sed-draw.js).
  function psdSedLineMetrics(latest, sim) {
    const disc = !!(sim && sim.disc);
    const none = !!(sim && sim.none);
    const off = !!(sim && sim.off);
    if (disc || none || off) {
      return {
        sef: null,
        mf: null,
        sensorBlank: true,
        sideBlank: true,
        statusText: disc ? 'Disconnected' : none ? 'No sensor' : 'Sensor off',
        overlayText: disc ? 'Sensor disconnected' : none ? 'No sensor connected' : 'Sensor off patient',
      };
    }
    const sideBlank = !latest || latest.sqi < 15 || latest.bis == null;
    return {
      sef: !sideBlank && latest.sef != null ? latest.sef : null,
      mf: !sideBlank && latest.mf != null ? latest.mf : null,
      sensorBlank: false,
      sideBlank,
      statusText: '',
      overlayText: '',
    };
  }

  function psdDbRange(monObj) {
    const dbLo = monObj && Number.isFinite(monObj.dbLo) ? monObj.dbLo : -3;
    const dbHi = monObj && Number.isFinite(monObj.dbHi) ? monObj.dbHi : 31;
    const lo = Math.min(-6, dbLo - 3);
    const hi = Math.max(34, dbHi + 4);
    return { lo, hi: Math.max(lo + 12, hi) };
  }

  const PSD_MODEL = {
    PSD_MAX_HZ,
    PSD_NB,
    PSD_BANDS,
    psdSmoothSpectrum,
    psdBandPower,
    psdMarkerX,
    psdTagLayout,
    psdCsaSlices,
    psdSedLineMetrics,
    psdDbRange,
  };
  root.PSD_MODEL = PSD_MODEL;

  // Browser UI wiring (skipped in Node unit tests)
  if (typeof document === 'undefined' || !document.getElementById('monitor')) return;

  const monEl = document.getElementById('monitor');
  const bar = monEl.querySelector('.demo-toolbar');
  const simEl = monEl.querySelector('.sim');
  if (!bar || !simEl) return;

  const PSD_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M3 19h18"/>' +
    '<path d="M4 17c1.6 0 2.3-9 4-9s2.2 5.5 3.8 5.5 2-8.5 3.6-8.5 2.1 10 4.6 12"/>' +
    '</svg>';
  const CLOSE_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="m6 6 12 12M6 18 18 6"/>' +
    '</svg>';

  // Toolbar toggle button (collapsed/off by default)
  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.id = 'psdToggle';
  toggleBtn.className = 'icon-button psd-toggle';
  toggleBtn.innerHTML = PSD_ICON + '<span>PSD</span>';
  toggleBtn.setAttribute('aria-label', 'Show live 0 to 30 Hz power spectrum and CSA panel');
  toggleBtn.title = 'Live 0–30 Hz Power Spectrum (PSD / CSA)';
  toggleBtn.setAttribute('aria-pressed', 'false');
  toggleBtn.setAttribute('aria-expanded', 'false');
  toggleBtn.setAttribute('aria-controls', 'psdPanel');

  const anchor = document.getElementById('blindBtn') || document.getElementById('settingsButton') || document.getElementById('fullScreen');
  if (anchor && anchor.parentNode === bar) anchor.before(toggleBtn);
  else bar.append(toggleBtn);

  // Collapsible docked panel outside the monitor bezel (hidden by default)
  const panelEl = document.createElement('section');
  panelEl.id = 'psdPanel';
  panelEl.className = 'psd-panel';
  panelEl.setAttribute('aria-labelledby', 'psdTitle');
  panelEl.hidden = true;
  panelEl.dataset.mode = 'psd';
  panelEl.dataset.side = 'L';
  panelEl.dataset.frames = '0';
  panelEl.innerHTML =
    '<div class="psd-head">' +
      '<div class="psd-title-group">' +
        '<h2 id="psdTitle">Power spectrum</h2>' +
        '<span class="psd-sub">0–30 Hz · 2 s FFT</span>' +
      '</div>' +
      '<div class="psd-metrics" aria-label="Spectral edge and median frequency">' +
        '<span class="psd-chip sef"><i class="psd-dot" aria-hidden="true"></i><b>SEF95</b> <span id="psdSefVal">--</span></span>' +
        '<span class="psd-chip mf"><i class="psd-dot" aria-hidden="true"></i><b>MF</b> <span id="psdMfVal">--</span></span>' +
        '<span class="psd-status" id="psdStatus"></span>' +
      '</div>' +
      '<div class="psd-controls">' +
        '<div class="psd-seg" id="psdSideSeg" role="group" aria-label="Hemisphere" hidden>' +
          '<button type="button" data-psd-side="L" aria-pressed="true">L</button>' +
          '<button type="button" data-psd-side="R" aria-pressed="false">R</button>' +
        '</div>' +
        '<div class="psd-seg" id="psdModeSeg" role="group" aria-label="Spectrum view">' +
          '<button type="button" data-psd-mode="psd" aria-pressed="true">PSD</button>' +
          '<button type="button" data-psd-mode="csa" aria-pressed="false">CSA</button>' +
        '</div>' +
        '<button type="button" id="psdClose" class="icon-button" aria-label="Close power spectrum panel" title="Close power spectrum panel">' + CLOSE_ICON + '</button>' +
      '</div>' +
    '</div>' +
    '<div class="psd-stage">' +
      '<canvas id="cPsd" height="196" role="img" aria-label="Live 0 to 30 Hz EEG power spectral density plot with delta, theta, alpha and beta bands and SEF95 and MF markers"></canvas>' +
    '</div>' +
    '<div class="psd-foot">' +
      '<span class="psd-bands" id="psdBands">δ 0.5–4 Hz · θ 4–8 Hz · α 8–13 Hz · β 13–30 Hz</span>' +
      '<span id="psdCaption">Bar height and colour match the DSA power scale (dB).</span>' +
    '</div>';

  const stageEl = monEl.querySelector('.screens');

  function isStackedLayout() {
    if (monEl.classList.contains('presenting') || monEl.classList.contains('mobile-app')) return false;
    if (document.body.classList.contains('ws-page')) {
      return window.matchMedia('(orientation:portrait),(max-width:639px)').matches;
    }
    return window.matchMedia('(max-width:1100px)').matches;
  }

  function placePsdPanel() {
    const wantInline = isStackedLayout() && stageEl && stageEl.parentNode;
    if (wantInline) {
      if (panelEl.previousElementSibling !== stageEl) stageEl.after(panelEl);
    } else if (panelEl.previousElementSibling !== simEl) {
      simEl.after(panelEl);
    }
  }

  placePsdPanel();

  const cPsd = document.getElementById('cPsd');
  const sefEl = document.getElementById('psdSefVal');
  const mfEl = document.getElementById('psdMfVal');
  const statusEl = document.getElementById('psdStatus');
  const bandsEl = document.getElementById('psdBands');
  const captionEl = document.getElementById('psdCaption');
  const sideSeg = document.getElementById('psdSideSeg');
  const modeSeg = document.getElementById('psdModeSeg');
  const closeBtn = document.getElementById('psdClose');

  let psdOpen = false;
  let psdMode = 'psd'; // 'psd' | 'csa'
  let psdSide = 'L';   // 'L' | 'R'
  let drawCount = 0;

  function isBilateralActive() {
    if (typeof mon === 'undefined') return false;
    if (mon.skin === 'advance') return typeof ADV !== 'undefined' && ADV.ch === 4;
    if (mon.skin === 'sedline') return typeof R !== 'undefined' && !!(R.COLS && R.COLS.length);
    return false;
  }

  function effectiveSide() {
    if (!isBilateralActive()) return 'L';
    if (mon.skin === 'advance' && typeof ADV !== 'undefined') {
      return ADV.hemi === 'R' ? 'R' : 'L';
    }
    return psdSide;
  }

  function readMonitorChannel() {
    const side = effectiveSide();
    const isRight = side === 'R';
    let cols = isRight && typeof R !== 'undefined' ? R.COLS : (typeof COLS !== 'undefined' ? COLS : []);
    let sef = isRight && typeof R !== 'undefined' ? R.lastSef : (typeof lastSef !== 'undefined' ? lastSef : null);
    let mf = isRight && typeof R !== 'undefined' ? R.lastMf : (typeof lastMf !== 'undefined' ? lastMf : null);
    let disc = false;
    let review = false;
    let statusOverride = '';
    let overlayOverride = '';

    if (typeof mon !== 'undefined' && mon.skin === 'advance' && typeof ADV !== 'undefined') {
      if (ADV.review && ADV.review.t != null && typeof advHist === 'function' && typeof advLb === 'function') {
        review = true;
        const h = advHist(side);
        const end = Math.min(h.length, advLb(h, ADV.review.t) + 1);
        cols = h.slice(Math.max(0, end - 120), end);
        if (typeof advSideVals === 'function') {
          const v = advSideVals(side);
          sef = v ? v.sef : null;
          mf = v ? v.mf : null;
        }
      } else if (ADV.disc) {
        disc = true;
      }
    }

    const latest = cols.length ? cols[cols.length - 1] : null;
    const sqi = latest ? latest.sqi : 0;
    let blank = disc || !latest || sqi < 15;

    if (typeof mon !== 'undefined' && mon.skin === 'sedline') {
      const sim = typeof SED !== 'undefined' && SED.sim ? SED.sim : null;
      const sed = psdSedLineMetrics(latest, sim);
      if (sed.sensorBlank) {
        disc = true;
        blank = true;
        statusOverride = sed.statusText;
        overlayOverride = sed.overlayText;
      }
      sef = sed.sef;
      mf = sed.mf;
    }

    return {
      side,
      cols,
      latest,
      sef: blank ? null : sef,
      mf: blank ? null : mf,
      sqi,
      blank,
      disc,
      review,
      statusOverride,
      overlayOverride,
      suppressed: !!(latest && latest.sp),
      artefact: !!(latest && latest.art),
    };
  }

  function fitPsdCanvas() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(200, Math.round(cPsd.clientWidth || panelEl.clientWidth - 26 || 600));
    const cssH = parseFloat(getComputedStyle(cPsd).height) || 196;
    const h = Math.max(120, Math.round(cssH));
    const W = Math.round(w * dpr);
    const H = Math.round(h * dpr);
    if (cPsd.width !== W || cPsd.height !== H) {
      cPsd.width = W;
      cPsd.height = H;
    }
    const ctx = cPsd.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function drawMarkers(ctx, g, ch) {
    const sefX = psdMarkerX(ch.sef, g.x, g.w, PSD_MAX_HZ);
    const mfX = psdMarkerX(ch.mf, g.x, g.w, PSD_MAX_HZ);
    const monoFont = '600 11px "NTF Mono", "JetBrains Mono", ui-monospace, monospace';
    ctx.font = monoFont;

    const mfTxt = ch.mf != null ? 'MF ' + ch.mf.toFixed(1) + ' Hz' : '';
    const sefTxt = ch.sef != null ? 'SEF95 ' + ch.sef.toFixed(1) + ' Hz' : '';
    const mfW = mfTxt ? Math.ceil(ctx.measureText(mfTxt).width) + 10 : 0;
    const sefW = sefTxt ? Math.ceil(ctx.measureText(sefTxt).width) + 10 : 0;
    const tags = psdTagLayout(mfX, sefX, mfW, sefW, g.x, g.w);

    if (mfX != null) {
      ctx.save();
      ctx.strokeStyle = '#c28eff';
      ctx.lineWidth = 1.75;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(Math.round(mfX) + 0.5, g.y);
      ctx.lineTo(Math.round(mfX) + 0.5, g.y + g.h);
      ctx.stroke();
      ctx.restore();
    }

    if (sefX != null) {
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(Math.round(sefX) + 0.5, g.y);
      ctx.lineTo(Math.round(sefX) + 0.5, g.y + g.h);
      ctx.stroke();
      ctx.restore();
    }

    const drawTag = (tag, text, borderCol, textCol) => {
      if (!tag || !text) return;
      const th = 16;
      const ty = g.y + 3 + tag.row * 18;
      ctx.fillStyle = 'rgba(5, 8, 15, 0.88)';
      ctx.fillRect(tag.x, ty, tag.w, th);
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 1;
      ctx.strokeRect(tag.x + 0.5, ty + 0.5, tag.w - 1, th - 1);
      ctx.font = monoFont;
      ctx.fillStyle = textCol;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, tag.x + 5, ty + th / 2 + 0.5);
    };

    drawTag(tags.mf, mfTxt, '#c28eff', '#e5ccff');
    drawTag(tags.sef, sefTxt, '#ffffff', '#ffffff');
  }

  function drawBandBackdrop(ctx, g, compact) {
    const fx = (f) => g.x + (f / PSD_MAX_HZ) * g.w;
    for (let i = 0; i < PSD_BANDS.length; i++) {
      const b = PSD_BANDS[i];
      const x0 = fx(b.lo);
      const x1 = fx(b.hi);
      ctx.fillStyle = b.tint;
      ctx.fillRect(x0, g.y, x1 - x0, g.h);
    }
    ctx.save();
    ctx.strokeStyle = 'rgba(130, 152, 184, 0.28)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    for (const f of [4, 8, 13]) {
      const x = Math.round(fx(f)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, g.y);
      ctx.lineTo(x, g.y + g.h);
      ctx.stroke();
    }
    ctx.restore();

    ctx.font = compact ? '600 11px "NTF Mono", "JetBrains Mono", ui-monospace, monospace' : '600 11px "NTF Sans", Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    for (let i = 0; i < PSD_BANDS.length; i++) {
      const b = PSD_BANDS[i];
      const mid = (fx(b.lo) + fx(b.hi)) / 2;
      const bandW = fx(b.hi) - fx(b.lo);
      const lbl = !compact && bandW >= 62 ? b.sym + ' ' + b.name : b.sym;
      ctx.fillStyle = b.col;
      ctx.fillText(lbl, mid, g.y - 5);
    }
  }

  function drawFreqAxis(ctx, g, h) {
    const fx = (f) => g.x + (f / PSD_MAX_HZ) * g.w;
    ctx.strokeStyle = '#25334a';
    ctx.lineWidth = 1;
    ctx.strokeRect(g.x + 0.5, g.y + 0.5, g.w - 1, g.h - 1);

    ctx.font = '600 11px "NTF Mono", "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = '#8fa0ba';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const ticks = g.w < 340 ? [0, 5, 10, 15, 20, 30] : [0, 5, 10, 15, 20, 25, 30];
    for (const f of ticks) {
      const x = fx(f);
      ctx.strokeStyle = '#2c3d59';
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, g.y + g.h);
      ctx.lineTo(Math.round(x) + 0.5, g.y + g.h + 4);
      ctx.stroke();
      const align = f === 0 ? 'left' : f === 30 ? 'right' : 'center';
      ctx.textAlign = align;
      ctx.fillText(f === 30 ? '30 Hz' : String(f), x, g.y + g.h + 6);
    }
    void h;
  }

  function colorForDb(dbVal) {
    if (typeof LUT !== 'undefined' && typeof dbToX === 'function') {
      const idx = Math.max(0, Math.min(255, (dbToX(dbVal) * 255) | 0));
      const c = LUT[idx];
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    }
    return '#4ea8de';
  }

  function drawPsdPlot(ctx, w, h, ch) {
    const compact = w < 520;
    const g = { x: 44, y: 22, w: w - 60, h: h - 46 };
    ctx.fillStyle = '#05080f';
    ctx.fillRect(0, 0, w, h);

    drawBandBackdrop(ctx, g, compact);

    const rng = psdDbRange(typeof mon !== 'undefined' ? mon : null);
    const Y = (d) => g.y + g.h * (1 - clamp((d - rng.lo) / (rng.hi - rng.lo), 0, 1));
    const fx = (f) => g.x + (f / PSD_MAX_HZ) * g.w;

    // Horizontal dB gridlines
    ctx.font = '600 10px "NTF Mono", "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const stepDb = rng.hi - rng.lo > 44 ? 15 : 10;
    const firstDb = Math.ceil(rng.lo / stepDb) * stepDb;
    for (let d = firstDb; d <= rng.hi; d += stepDb) {
      const y = Math.round(Y(d)) + 0.5;
      ctx.strokeStyle = 'rgba(130, 152, 184, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(g.x, y);
      ctx.lineTo(g.x + g.w, y);
      ctx.stroke();
      ctx.fillStyle = '#8fa0ba';
      ctx.fillText(String(d), g.x - 6, y);
    }
    ctx.save();
    ctx.translate(12, g.y + g.h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8fa0ba';
    ctx.fillText('dB', 0, 0);
    ctx.restore();

    const df = typeof DF !== 'undefined' ? DF : 0.5;
    const nb = (typeof NB !== 'undefined' ? NB : 60) + 1;
    const sm = !ch.disc ? psdSmoothSpectrum(ch.cols, 5, nb) : null;

    if (sm && !ch.disc) {
      const nBins = sm.db.length;
      const binW = g.w / PSD_MAX_HZ * df;

      // Colour-mapped area under smoothed PSD curve (connects PSD directly to DSA colours)
      ctx.save();
      ctx.beginPath();
      ctx.rect(g.x, g.y, g.w, g.h);
      ctx.clip();
      ctx.globalAlpha = sm.suppressed ? 0.28 : 0.52;
      for (let k = 1; k < nBins; k++) {
        const f = k * df;
        const x0 = fx(f - df / 2);
        const yTop = Y(sm.db[k]);
        ctx.fillStyle = colorForDb(sm.db[k]);
        ctx.fillRect(x0, yTop, binW + 0.8, g.y + g.h - yTop);
      }
      ctx.globalAlpha = 1;

      // Faint raw instantaneous 2-s epoch trace behind the smoothed curve
      if (sm.rawDb && sm.nAvg > 1) {
        ctx.strokeStyle = 'rgba(217, 228, 245, 0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let k = 1; k < nBins; k++) {
          const x = fx(k * df);
          const y = Y(sm.rawDb[k]);
          if (k === 1) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Primary live smoothed PSD curve
      ctx.strokeStyle = sm.suppressed ? '#9aa8be' : '#f1f6ff';
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let k = 1; k < nBins; k++) {
        const x = fx(k * df);
        const y = Y(sm.db[k]);
        if (k === 1) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      if (nBins > 1 && (nBins - 1) * df < PSD_MAX_HZ) {
        ctx.lineTo(fx(PSD_MAX_HZ), Y(sm.db[nBins - 1]));
      }
      ctx.stroke();
      ctx.restore();
    }

    drawFreqAxis(ctx, g, h);

    if (!ch.blank) {
      drawMarkers(ctx, g, ch);
    } else {
      ctx.font = '600 12px "NTF Mono", "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = '#ffb454';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ch.overlayOverride || (ch.disc ? 'Sensor disconnected' : 'Poor signal quality (SQI < 15)'), g.x + g.w / 2, g.y + g.h / 2);
    }

    if (sm && sm.suppressed && !ch.blank) {
      ctx.font = '600 10px "NTF Mono", "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = 'rgba(5, 8, 15, 0.82)';
      ctx.fillRect(g.x + 5, g.y + g.h - 20, 74, 15);
      ctx.fillStyle = '#ffb454';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('SUPPRESSED', g.x + 9, g.y + g.h - 12);
    }

    return sm;
  }

  function drawCsaPlot(ctx, w, h, ch) {
    const compact = w < 520;
    const g = { x: 44, y: 22, w: w - 60, h: h - 46 };
    ctx.fillStyle = '#05080f';
    ctx.fillRect(0, 0, w, h);

    drawBandBackdrop(ctx, g, compact);

    const df = typeof DF !== 'undefined' ? DF : 0.5;
    const nb = (typeof NB !== 'undefined' ? NB : 60) + 1;
    const rng = psdDbRange(typeof mon !== 'undefined' ? mon : null);
    const fx = (f) => g.x + (f / PSD_MAX_HZ) * g.w;

    const slices = !ch.disc ? psdCsaSlices(ch.cols, 20, 4, nb) : [];
    const nS = slices.length;

    // Time labels along left axis (oldest at top -> newest at bottom)
    ctx.font = '600 10px "NTF Mono", "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = '#8fa0ba';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const topAge = nS ? slices[0].ageSec : 0;
    if (topAge > 0) ctx.fillText('-' + topAge + 's', g.x - 5, g.y + 18);
    ctx.fillText('now', g.x - 5, g.y + g.h - 6);

    if (nS > 0 && !ch.disc) {
      const peakH = Math.min(44, g.h * 0.34);
      const topBase = g.y + peakH + 4;
      const botBase = g.y + g.h - 3;
      const spanY = Math.max(8, botBase - topBase);

      ctx.save();
      ctx.beginPath();
      ctx.rect(g.x, g.y, g.w, g.h);
      ctx.clip();

      const sefTrail = [];
      const mfTrail = [];

      for (let s = 0; s < nS; s++) {
        const sl = slices[s];
        const frac = nS === 1 ? 1 : s / (nS - 1);
        const yBase = topBase + frac * spanY;
        const isLast = s === nS - 1;

        const pts = [];
        for (let k = 1; k < sl.db.length; k++) {
          const norm = clamp((sl.db[k] - rng.lo) / (rng.hi - rng.lo), 0, 1);
          pts.push([fx(k * df), yBase - norm * peakH]);
        }
        if (pts.length && (sl.db.length - 1) * df < PSD_MAX_HZ) {
          pts.push([fx(PSD_MAX_HZ), pts[pts.length - 1][1]]);
        }

        // Hidden-line occlusion fill so newer foreground ridges cleanly mask older peaks behind them
        ctx.beginPath();
        ctx.moveTo(g.x, yBase + 2);
        for (let i = 0; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.lineTo(g.x + g.w, yBase + 2);
        ctx.closePath();
        ctx.fillStyle = '#05080f';
        ctx.fill();

        if (isLast && !sl.suppressed) {
          ctx.fillStyle = 'rgba(84, 176, 255, 0.16)';
          ctx.fill();
        }

        // Ridge stroke
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
          else ctx.lineTo(pts[i][0], pts[i][1]);
        }
        if (sl.suppressed) {
          ctx.strokeStyle = isLast ? '#8894a8' : 'rgba(110, 122, 146, 0.45)';
          ctx.lineWidth = isLast ? 1.5 : 1;
        } else if (isLast) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
        } else {
          const alpha = (0.34 + 0.54 * frac).toFixed(2);
          ctx.strokeStyle = `rgba(118, 198, 255, ${alpha})`;
          ctx.lineWidth = 1.15;
        }
        ctx.stroke();

        // Track historical SEF95 & MF points along the ridges
        if (sl.sef != null) {
          const k = clamp(Math.round(sl.sef / df), 1, sl.db.length - 1);
          const norm = clamp((sl.db[k] - rng.lo) / (rng.hi - rng.lo), 0, 1);
          sefTrail.push([fx(sl.sef), yBase - norm * peakH]);
        } else {
          sefTrail.push(null);
        }
        if (sl.mf != null) {
          const k = clamp(Math.round(sl.mf / df), 1, sl.db.length - 1);
          const norm = clamp((sl.db[k] - rng.lo) / (rng.hi - rng.lo), 0, 1);
          mfTrail.push([fx(sl.mf), yBase - norm * peakH]);
        } else {
          mfTrail.push(null);
        }
      }

      // Faint SEF95 & MF trails threading back through the CSA ridges
      const drawTrail = (trail, col) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        let pen = false;
        for (let i = 0; i < trail.length; i++) {
          if (!trail[i]) { pen = false; continue; }
          if (pen) ctx.lineTo(trail[i][0], trail[i][1]);
          else ctx.moveTo(trail[i][0], trail[i][1]);
          pen = true;
        }
        ctx.stroke();
      };
      drawTrail(mfTrail, 'rgba(194, 142, 255, 0.65)');
      drawTrail(sefTrail, 'rgba(255, 255, 255, 0.75)');

      ctx.restore();
    }

    drawFreqAxis(ctx, g, h);

    if (!ch.blank) {
      drawMarkers(ctx, g, ch);
    } else {
      ctx.font = '600 12px "NTF Mono", "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = '#ffb454';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ch.overlayOverride || (ch.disc ? 'Sensor disconnected' : 'Poor signal quality (SQI < 15)'), g.x + g.w / 2, g.y + g.h / 2);
    }
  }

  function syncPsdControls(ch) {
    const bi = isBilateralActive();
    sideSeg.hidden = !bi;
    if (bi) {
      sideSeg.querySelectorAll('button').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.psdSide === ch.side));
      });
    }
    modeSeg.querySelectorAll('button').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.psdMode === psdMode));
    });
    panelEl.dataset.mode = psdMode;
    panelEl.dataset.side = ch.side;
    panelEl.dataset.sef = ch.sef != null ? ch.sef.toFixed(2) : '';
    panelEl.dataset.mf = ch.mf != null ? ch.mf.toFixed(2) : '';

    const sefTxt = ch.sef != null ? ch.sef.toFixed(1) + ' Hz' : '--';
    const mfTxt = ch.mf != null ? ch.mf.toFixed(1) + ' Hz' : '--';
    if (sefEl.textContent !== sefTxt) sefEl.textContent = sefTxt;
    if (mfEl.textContent !== mfTxt) mfEl.textContent = mfTxt;

    const statusTxt = ch.statusOverride || (ch.disc ? 'Disconnected' : ch.blank ? 'Poor signal' : ch.artefact ? 'Artefact' : ch.suppressed ? 'Suppressed' : '');
    if (statusEl.textContent !== statusTxt) statusEl.textContent = statusTxt;

    const cap = psdMode === 'csa'
      ? 'Stacked 0–30 Hz spectra (oldest at top → newest at bottom) with live SEF95 and MF markers.'
      : 'Fill colour matches the DSA power scale (dB); faint line shows raw 2 s epoch.';
    if (captionEl.textContent !== cap) captionEl.textContent = cap;
  }

  function psdDraw() {
    if (!psdOpen || panelEl.hidden) return;
    placePsdPanel();
    const ch = readMonitorChannel();
    syncPsdControls(ch);
    const { ctx, w, h } = fitPsdCanvas();
    let sm = null;
    const nb = (typeof NB !== 'undefined' ? NB : 60) + 1;
    if (psdMode === 'csa') {
      drawCsaPlot(ctx, w, h, ch);
      sm = !ch.disc ? psdSmoothSpectrum(ch.cols, 5, nb) : null;
    } else {
      sm = drawPsdPlot(ctx, w, h, ch);
    }
    if (sm && !ch.blank) {
      const bp = psdBandPower(sm.db, typeof DF !== 'undefined' ? DF : 0.5);
      const txt =
        `δ ${Math.round(bp.pct.delta)}% (0.5–4) · ` +
        `θ ${Math.round(bp.pct.theta)}% (4–8) · ` +
        `α ${Math.round(bp.pct.alpha)}% (8–13) · ` +
        `β ${Math.round(bp.pct.beta)}% (13–30 Hz)`;
      if (bandsEl.textContent !== txt) bandsEl.textContent = txt;
    } else {
      const defTxt = 'δ 0.5–4 Hz · θ 4–8 Hz · α 8–13 Hz · β 13–30 Hz';
      if (bandsEl.textContent !== defTxt) bandsEl.textContent = defTxt;
    }
    drawCount++;
    panelEl.dataset.frames = String(drawCount);
  }

  function psdSetOpen(open) {
    psdOpen = !!open;
    placePsdPanel();
    panelEl.hidden = !psdOpen;
    toggleBtn.setAttribute('aria-pressed', String(psdOpen));
    toggleBtn.setAttribute('aria-expanded', String(psdOpen));
    toggleBtn.setAttribute('aria-label', psdOpen ? 'Hide live 0 to 30 Hz power spectrum and CSA panel' : 'Show live 0 to 30 Hz power spectrum and CSA panel');
    if (psdOpen) monEl.dataset.psd = 'open';
    else delete monEl.dataset.psd;
    if (typeof wsRow === 'function') wsRow();
    if (typeof scheduleFit === 'function') scheduleFit();
    if (psdOpen) {
      requestAnimationFrame(() => {
        placePsdPanel();
        if (typeof wsRow === 'function') wsRow();
        if (typeof fitMonitor === 'function') fitMonitor();
        psdDraw();
      });
    }
  }

  toggleBtn.addEventListener('click', () => psdSetOpen(!psdOpen));
  closeBtn.addEventListener('click', () => {
    psdSetOpen(false);
    toggleBtn.focus({ preventScroll: true });
  });

  modeSeg.querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => {
      psdMode = b.dataset.psdMode === 'csa' ? 'csa' : 'psd';
      cPsd.setAttribute(
        'aria-label',
        psdMode === 'csa'
          ? 'Live 0 to 30 Hz EEG compressed spectral array waterfall plot with delta, theta, alpha and beta bands and SEF95 and MF markers'
          : 'Live 0 to 30 Hz EEG power spectral density plot with delta, theta, alpha and beta bands and SEF95 and MF markers'
      );
      psdDraw();
    });
  });

  sideSeg.querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => {
      const nextSide = b.dataset.psdSide === 'R' ? 'R' : 'L';
      psdSide = nextSide;
      if (typeof mon !== 'undefined' && mon.skin === 'advance' && typeof ADV !== 'undefined' && ADV.ch === 4) {
        if (ADV.hemi !== nextSide) {
          ADV.hemi = nextSide;
          if (typeof advChrome === 'function') advChrome();
          if (typeof advHeaders === 'function') advHeaders();
          if (typeof advInval === 'function') advInval();
          if (typeof advNumerics === 'function') advNumerics();
        }
      }
      psdDraw();
    });
  });

  // Redraw and reposition when resizing, orientation changes, or presentation mode toggles
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      if (psdOpen) psdDraw();
    }).observe(panelEl);
  }
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver(() => {
      placePsdPanel();
      if (psdOpen) psdDraw();
    }).observe(monEl, { attributes: true, attributeFilter: ['class'] });
  }
  window.addEventListener('resize', () => {
    placePsdPanel();
    if (psdOpen) psdDraw();
  });
  document.addEventListener('fullscreenchange', () => {
    placePsdPanel();
    if (psdOpen) psdDraw();
  });

  // Expose hooks for app.js frame loop and tests
  root.psdDraw = psdDraw;
  root.psdSetOpen = psdSetOpen;
})(typeof window !== 'undefined' ? window : globalThis);

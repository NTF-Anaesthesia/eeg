// Unit checks for the live 0-30 Hz Power Spectrum (PSD) / CSA panel helpers and spectral consistency with app.js.
// Runs in Node without a browser: node eeg/test/psd.check.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Load PSD_MODEL from psd-panel.js without a DOM
const psdSrc = fs.readFileSync(new URL('../psd-panel.js', import.meta.url), 'utf8');
const psdHost = {};
new Function('window', 'globalThis', psdSrc)(psdHost, psdHost);
const M = psdHost.PSD_MODEL;
assert.ok(M, 'PSD_MODEL should be exposed');

// 1. psdSmoothSpectrum: linear power averaging, skipping suppressed/artefact frames when latest is clean
{
  assert.equal(M.psdSmoothSpectrum([]), null, 'empty columns return null');
  const mk = (val, opts = {}) => ({
    db: Float32Array.from({ length: 60 }, () => val),
    sqi: opts.sqi ?? 98,
    sp: opts.sp ?? 0,
    art: opts.art ?? false,
    sef: opts.sef ?? 15,
    mf: opts.mf ?? 6,
    n: opts.n ?? 0,
  });
  // Linear mean of 10 dB (10) and 20 dB (100) is 55 -> 10*log10(55) = 17.4036 dB (NOT 15 dB!)
  const cols = [mk(10, { n: 1 }), mk(-10, { sp: 1, n: 2 }), mk(20, { n: 3 })];
  const sm = M.psdSmoothSpectrum(cols, 5, 60);
  assert.equal(sm.nAvg, 2, 'clean smoothing skips suppressed intermediate epoch');
  assert.ok(Math.abs(sm.db[10] - 10 * Math.log10(55)) < 1e-4, 'averages linear power rather than dB');
  assert.equal(sm.suppressed, false);

  // When latest epoch IS suppressed, reflect suppression immediately instead of smearing earlier burst
  const colsSup = [mk(25, { n: 1 }), mk(25, { n: 2 }), mk(-20, { sp: 1, n: 3 })];
  const smSup = M.psdSmoothSpectrum(colsSup, 5, 60);
  assert.equal(smSup.suppressed, true);
  assert.equal(smSup.nAvg, 1, 'suppressed latest epoch does not smear preceding clean burst');
  assert.ok(smSup.db[10] < -15, 'suppressed power stays near floor');
  // 30 Hz bin via db30 (60-bin col.db + col.db30) is preserved into 61-bin smoothed spectrum & rawDb
  const mk30 = (db295, db30, n = 1) => {
    const db = new Float32Array(60).fill(-40);
    db[59] = db295;
    return { db, db30, sqi: 98, sp: 0, art: false, sef: 30, mf: 30, n };
  };
  const sm30 = M.psdSmoothSpectrum([mk30(-40, 25, 1), mk30(-40, 25, 2)], 5, 61);
  assert.equal(sm30.db.length, 61, 'smoothed spectrum carries 61 bins (0-30 Hz inclusive)');
  assert.equal(sm30.rawDb.length, 61, 'rawDb carries 61 bins (0-30 Hz inclusive)');
  assert.ok(sm30.db[60] > 24.9 && sm30.db[59] < -35, '30 Hz bin reflects actual 30 Hz power rather than extending 29.5 Hz');
  assert.ok(sm30.rawDb[60] > 24.9 && sm30.rawDb[59] < -35, 'rawDb[60] reflects actual 30 Hz power');
}

// 2. psdBandPower: band boundaries (delta 0.5-4, theta 4-8, alpha 8-13, beta 13-30 Hz inclusive)
{
  const makeTone = (targetHz) => {
    const db = new Float32Array(61).fill(-40);
    db[Math.round(targetHz / 0.5)] = 25;
    return db;
  };
  const d = M.psdBandPower(makeTone(2.0), 0.5);
  assert.ok(d.pct.delta > 99, '2 Hz tone concentrates in delta');
  const t = M.psdBandPower(makeTone(6.0), 0.5);
  assert.ok(t.pct.theta > 99, '6 Hz tone concentrates in theta');
  const a = M.psdBandPower(makeTone(10.0), 0.5);
  assert.ok(a.pct.alpha > 99, '10 Hz tone concentrates in alpha');
  const b = M.psdBandPower(makeTone(20.0), 0.5);
  assert.ok(b.pct.beta > 99, '20 Hz tone concentrates in beta');
  const b30 = M.psdBandPower(makeTone(30.0), 0.5);
  assert.ok(b30.pct.beta > 99, '30 Hz tone concentrates in beta (inclusive of 30 Hz bin)');
  const sum = b30.pct.delta + b30.pct.theta + b30.pct.alpha + b30.pct.beta;
  assert.ok(Math.abs(sum - 100) < 1e-6, 'band percentages sum to 100%');
}

// 3. psdMarkerX and psdTagLayout: frequency mapping & non-overlapping marker tags
{
  assert.equal(M.psdMarkerX(null, 40, 300, 30), null);
  assert.equal(M.psdMarkerX(NaN, 40, 300, 30), null);
  assert.equal(M.psdMarkerX(0, 40, 300, 30), 40);
  assert.equal(M.psdMarkerX(15, 40, 300, 30), 190);
  assert.equal(M.psdMarkerX(30, 40, 300, 30), 340);
  assert.equal(M.psdMarkerX(45, 40, 300, 30), 340, 'clamps above 30 Hz');
  assert.equal(M.psdMarkerX(-5, 40, 300, 30), 40, 'clamps below 0 Hz');

  // Well-separated markers stay on row 0
  const sep = M.psdTagLayout(80, 260, 60, 80, 40, 300);
  assert.equal(sep.sef.row, 0);
  assert.equal(sep.mf.row, 0);
  assert.ok(sep.mf.x >= 43 && sep.sef.x + sep.sef.w <= 337);

  // Close markers stagger mf to row 1 so pills never collide
  const close = M.psdTagLayout(140, 155, 65, 85, 40, 300);
  assert.equal(close.sef.row, 0);
  assert.equal(close.mf.row, 1, 'overlapping MF pill moves to row 1');
}

// 4. psdCsaSlices: ordering, stride, SQI blanking, and 30 Hz bin preservation
{
  const cols = Array.from({ length: 100 }, (_, i) => ({
    n: i + 1,
    db: Float32Array.from({ length: 60 }, (_, k) => (k === 20 ? 22 : -40)),
    db30: 25,
    sef: 15,
    mf: 6,
    sqi: i === 99 ? 10 : 98,
    sp: 0,
  }));
  const slices = M.psdCsaSlices(cols, 16, 4, 61);
  assert.equal(slices.length, 16);
  assert.equal(slices[0].db.length, 61, 'CSA slices carry 61 bins (0-30 Hz inclusive)');
  assert.ok(slices[0].db[60] > 24.5 && slices[0].db[59] < -35, 'CSA slice carries actual 30 Hz bin');
  assert.equal(slices[slices.length - 1].ageSec, 0, 'newest slice has age 0');
  assert.ok(slices[0].ageSec > slices[slices.length - 1].ageSec, 'ordered oldest to newest');
  assert.equal(slices[slices.length - 1].sef, null, 'blanks SEF when SQI < 15');
  assert.equal(slices[slices.length - 1].mf, null, 'blanks MF when SQI < 15');
}

// 4b. psdSedLineMetrics: SedLine per-side SEF/MF availability (clean, suppression, artefact, low SQI, blanked sensor)
{
  const clean = M.psdSedLineMetrics({ sqi: 98, bis: 45, sef: 14.8, mf: 5.2, sp: 0, art: false }, {});
  assert.equal(clean.sensorBlank, false);
  assert.equal(clean.sef, 14.8);
  assert.equal(clean.mf, 5.2);

  // Suppressed epoch blanks col.sef/col.mf even though SQI/BIS are valid
  const sup = M.psdSedLineMetrics({ sqi: 98, bis: 35, sef: null, mf: null, sp: 1, art: false }, {});
  assert.equal(sup.sensorBlank, false);
  assert.equal(sup.sef, null, 'SedLine blanks SEF on suppressed epoch');
  assert.equal(sup.mf, null, 'SedLine blanks MF on suppressed epoch');

  // Artefact epoch blanks col.sef/col.mf
  const art = M.psdSedLineMetrics({ sqi: 75, bis: 45, sef: null, mf: null, sp: 0, art: true }, {});
  assert.equal(art.sef, null, 'SedLine blanks SEF on artefact epoch');
  assert.equal(art.mf, null, 'SedLine blanks MF on artefact epoch');

  // Side blank when SQI < 15 or bis == null (matches sedVals)
  const lowSqi = M.psdSedLineMetrics({ sqi: 12, bis: 45, sef: 15, mf: 6 }, {});
  assert.equal(lowSqi.sef, null, 'SedLine blanks SEF when SQI < 15');
  const nullBis = M.psdSedLineMetrics({ sqi: 95, bis: null, sef: 15, mf: 6 }, {});
  assert.equal(nullBis.sef, null, 'SedLine blanks SEF when BIS is null');

  // Blanked sensor states (disc, off, none)
  for (const [key, label] of [['disc', 'Disconnected'], ['off', 'Sensor off'], ['none', 'No sensor']]) {
    const res = M.psdSedLineMetrics({ sqi: 98, bis: 45, sef: 15, mf: 6 }, { [key]: true });
    assert.equal(res.sensorBlank, true, `SedLine ${key} marks sensor blank`);
    assert.equal(res.sef, null, `SedLine ${key} blanks SEF`);
    assert.equal(res.mf, null, `SedLine ${key} blanks MF`);
    assert.equal(res.statusText, label);
    assert.ok(res.overlayText.length > 0);
  }
}

// 5. Integration with app.js EEG engine: SEF95/MF ordering and propofol GA vs awake band shifts
{
  const appSrc = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const cut = appSrc.indexOf('// ===== drawing: monitor');
  assert.ok(cut > 0, 'app.js drawing marker present');
  let seed = 424242;
  const rnd = () => {
    seed |= 0;
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const M_ = Object.create(Math);
  M_.random = rnd;
  const load = () =>
    new Function(
      'Math',
      'matchMedia',
      'window',
      `var onColumn=null;${appSrc.slice(0, cut)};return {Engine,step,COLS,eng,mods,FS,DF,NB,getSef:()=>lastSef,getMf:()=>lastMf};`
    )(M_, () => ({ matches: false }), {});

  const runState = (drug, d) => {
    const S = load();
    S.eng.setTarget(drug, d, S.mods);
    S.eng.snap();
    S.step(90 * S.FS);
    const sm = M.psdSmoothSpectrum(S.COLS, 5, S.NB + 1);
    const bp = M.psdBandPower(sm.db, S.DF);
    return { sef: S.getSef(), mf: S.getMf(), bp, cols: S.COLS, sm };
  };

  const awake = runState('propofol', 0);
  const ga = runState('propofol', 0.57);
  assert.equal(ga.cols[ga.cols.length - 1].db.length, 60, 'legacy 60-bin DSA column length preserved');
  assert.ok(Number.isFinite(ga.cols[ga.cols.length - 1].db30), 'live app.js column carries finite db30 (30 Hz bin)');
  assert.equal(ga.sm.db.length, 61, 'smoothed spectrum from app.js columns has 61 bins (0-30 Hz)');
  assert.ok(awake.mf > 0 && awake.mf <= awake.sef && awake.sef <= 30, 'awake MF <= SEF95 within 0-30 Hz');
  assert.ok(ga.mf > 0 && ga.mf <= ga.sef && ga.sef <= 30, 'GA MF <= SEF95 within 0-30 Hz');
  assert.ok(ga.sef < awake.sef - 3, `GA SEF95 (${ga.sef.toFixed(1)}) lower than awake (${awake.sef.toFixed(1)})`);
  assert.ok(ga.bp.pct.alpha > awake.bp.pct.alpha, 'propofol GA increases relative alpha share vs awake');
  assert.ok(awake.bp.pct.beta > ga.bp.pct.beta, 'awake has higher relative beta share than propofol GA');
  assert.ok(M.psdMarkerX(ga.mf, 40, 300, 30) <= M.psdMarkerX(ga.sef, 40, 300, 30), 'MF marker lies at or left of SEF95 marker');

  // 6. Power concentrated at 30 Hz: verify app.js carries the 30 Hz FFT bin into the PSD spectrum and beta share
  const S30 = load();
  let sampleIdx = 0;
  S30.eng.sample = () => 40 * Math.sin((2 * Math.PI * 30 * sampleIdx++) / S30.FS);
  S30.step(20 * S30.FS);
  const c30 = S30.COLS[S30.COLS.length - 1];
  assert.equal(c30.db.length, 60);
  assert.ok(c30.db30 > c30.db[59] + 5, `30 Hz bin (${c30.db30.toFixed(1)} dB) exceeds 29.5 Hz sidelobe (${c30.db[59].toFixed(1)} dB)`);
  assert.equal(S30.getSef(), 30, 'pure 30 Hz signal yields SEF95 = 30 Hz');
  assert.equal(S30.getMf(), 30, 'pure 30 Hz signal yields MF = 30 Hz');
  const sm30 = M.psdSmoothSpectrum(S30.COLS, 5, S30.NB + 1);
  assert.equal(sm30.db.length, 61);
  assert.ok(sm30.db[60] > sm30.db[59] + 5, 'smoothed 61-bin PSD preserves the 30 Hz peak');
  const bp30 = M.psdBandPower(sm30.db, S30.DF);
  assert.ok(bp30.pct.beta > 99, `pure 30 Hz signal beta share (${bp30.pct.beta.toFixed(1)}%) > 99%`);
}

console.log('psd-panel unit checks: ok');

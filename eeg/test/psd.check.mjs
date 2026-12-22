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
}

// 2. psdBandPower: band boundaries (delta 0.5-4, theta 4-8, alpha 8-13, beta 13-30 Hz)
{
  const makeTone = (targetHz) => {
    const db = new Float32Array(60).fill(-40);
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
  const sum = a.pct.delta + a.pct.theta + a.pct.alpha + a.pct.beta;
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

// 4. psdCsaSlices: ordering, stride, SQI blanking
{
  const cols = Array.from({ length: 100 }, (_, i) => ({
    n: i + 1,
    db: Float32Array.from({ length: 60 }, (_, k) => 10 + (k === 20 ? 12 : 0)),
    sef: 15,
    mf: 6,
    sqi: i === 99 ? 10 : 98,
    sp: 0,
  }));
  const slices = M.psdCsaSlices(cols, 16, 4, 60);
  assert.equal(slices.length, 16);
  assert.equal(slices[slices.length - 1].ageSec, 0, 'newest slice has age 0');
  assert.ok(slices[0].ageSec > slices[slices.length - 1].ageSec, 'ordered oldest to newest');
  assert.equal(slices[slices.length - 1].sef, null, 'blanks SEF when SQI < 15');
  assert.equal(slices[slices.length - 1].mf, null, 'blanks MF when SQI < 15');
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
    const sm = M.psdSmoothSpectrum(S.COLS, 5, S.NB);
    const bp = M.psdBandPower(sm.db, S.DF);
    return { sef: S.getSef(), mf: S.getMf(), bp, cols: S.COLS };
  };

  const awake = runState('propofol', 0);
  const ga = runState('propofol', 0.57);
  assert.ok(awake.mf > 0 && awake.mf <= awake.sef && awake.sef <= 30, 'awake MF <= SEF95 within 0-30 Hz');
  assert.ok(ga.mf > 0 && ga.mf <= ga.sef && ga.sef <= 30, 'GA MF <= SEF95 within 0-30 Hz');
  assert.ok(ga.sef < awake.sef - 3, `GA SEF95 (${ga.sef.toFixed(1)}) lower than awake (${awake.sef.toFixed(1)})`);
  assert.ok(ga.bp.pct.alpha > awake.bp.pct.alpha, 'propofol GA increases relative alpha share vs awake');
  assert.ok(awake.bp.pct.beta > ga.bp.pct.beta, 'awake has higher relative beta share than propofol GA');
  assert.ok(M.psdMarkerX(ga.mf, 40, 300, 30) <= M.psdMarkerX(ga.sef, 40, 300, 30), 'MF marker lies at or left of SEF95 marker');
}

console.log('psd-panel unit checks: ok');

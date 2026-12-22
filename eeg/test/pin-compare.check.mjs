// Unit checks for the Pin epoch comparison tray pure model (PIN_COMPARE_MODEL).
// Verifies static snapshot cloning/immutability, cap enforcement (max 4), removal/clear,
// blind-mode BIS stripping & masking, poor-signal/disconnected handling, and timestamp formatting.
// Run: node eeg/test/pin-compare.check.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const src = fs.readFileSync(path.join(ROOT, 'eeg/pin-compare.js'), 'utf8');
const sandbox = {
  Float32Array,
  Math,
  Number,
  Object,
  String,
  Array,
  window: {},
};
sandbox.globalThis = sandbox;
vm.runInNewContext(src, sandbox);

const M = sandbox.window.PIN_COMPARE_MODEL;
assert.ok(M, 'PIN_COMPARE_MODEL exported on root');
assert.equal(M.PIN_MAX, 4, 'cap defaults to 4 snapshots');

// 1. Elapsed timestamp formatting
assert.equal(M.formatElapsed(0), '0:00');
assert.equal(M.formatElapsed(65), '1:05');
assert.equal(M.formatElapsed(3661), '1:01:01');
assert.equal(M.formatElapsed(-10), '0:00');
assert.equal(M.formatElapsed(NaN), '0:00');

// Helper to build synthetic DSA columns and EEG buffer
function makeCols(count, { bis = 45, sef = 14.2, mf = 6.4, emg = 31, bsr = 0, sqi = 98, dbVal = 12, sp = 0, art = 0 } = {}) {
  const cols = [];
  for (let i = 0; i < count; i++) {
    const db = new Float32Array(60).fill(dbVal);
    db[20] = dbVal + 10; // 10 Hz alpha peak
    cols.push({ n: i, db, bis, sef, mf, emg, bsr, sqi, sp, art });
  }
  return cols;
}

// 2. Snapshot immutability: mutating source arrays after pinning must NOT alter the pinned snapshot
{
  const cols = makeCols(120, { bis: 46, sef: 14.4, mf: 6.8, emg: 32, bsr: 4 });
  const eeg = Array.from({ length: 1024 }, (_, i) => Math.sin(i * 0.2) * 25);
  const snap = M.createSnapshot({
    elapsedSec: 135,
    cols,
    eeg,
    latest: cols[cols.length - 1],
    sef: 14.4,
    mf: 6.8,
    isBlinded: false,
    eegScale: 50,
    fs: 128,
    eegSecs: 4,
    dsaSecs: 90,
  });

  assert.equal(snap.timestamp, '2:15');
  assert.equal(snap.dsa.length, 90, 'DSA trimmed to 90 s window');
  assert.equal(snap.eeg.length, 512, 'EEG trimmed to 4 s (512 samples)');
  assert.equal(snap.bis, 46);
  assert.equal(snap.bisMasked, false);

  const origDb20 = snap.dsa[89].db[20];
  const origEeg0 = snap.eeg[0];

  // Mutate source arrays heavily
  cols[cols.length - 1].db[20] = -99;
  cols[cols.length - 1].bis = 95;
  cols.push({ n: 999, db: new Float32Array(60).fill(-50), bis: 98, sef: 28, mf: 18, emg: 70, bsr: 0, sqi: 98 });
  eeg.fill(999);

  assert.equal(snap.dsa.length, 90, 'DSA length immutable after source push');
  assert.equal(snap.dsa[89].db[20], origDb20, 'DSA bin data cloned and immutable');
  assert.equal(snap.eeg[0], origEeg0, 'EEG samples cloned and immutable');
  assert.equal(snap.bis, 46, 'Captured BIS metric immutable');
}

// 3. Blind-mode BIS masking (defense-in-depth at capture AND at format time)
{
  const cols = makeCols(30, { bis: 42, sef: 13.8, mf: 6.1, emg: 29, bsr: 2 });
  const blindedSnap = M.createSnapshot({
    elapsedSec: 90,
    cols,
    eeg: [1, 2, 3, 4],
    latest: cols[cols.length - 1],
    sef: 13.8,
    mf: 6.1,
    isBlinded: true,
  });

  assert.equal(blindedSnap.bis, null, 'Blinded snapshot strips numeric BIS at capture time');
  assert.equal(blindedSnap.bisMasked, true, 'Blinded snapshot records bisMasked=true');

  // Even when formatted with currentlyBlinded=false (e.g. after tapping Reveal), blinded pin NEVER leaks hidden BIS
  const fmtAfterReveal = M.formatMetrics(blindedSnap, false);
  assert.equal(fmtAfterReveal.bis, M.PIN_MASK, 'Blinded pin stays masked even after unblinding');
  assert.equal(fmtAfterReveal.bisMasked, true);
  assert.equal(fmtAfterReveal.sef95, '13.8 Hz');
  assert.equal(fmtAfterReveal.mf, '6.1 Hz');
  assert.equal(fmtAfterReveal.emg, '29 dB');
  assert.equal(fmtAfterReveal.sr, '2%');

  // An unblinded snapshot shows BIS when unblinded, and masks BIS while blinded mode is toggled ON
  const unblindedSnap = M.createSnapshot({
    elapsedSec: 120,
    cols,
    eeg: [1, 2, 3, 4],
    latest: cols[cols.length - 1],
    sef: 13.8,
    mf: 6.1,
    isBlinded: false,
  });
  assert.equal(unblindedSnap.bis, 42);
  assert.equal(M.formatMetrics(unblindedSnap, false).bis, '42');
  assert.equal(M.formatMetrics(unblindedSnap, false).bisMasked, false);
  assert.equal(M.formatMetrics(unblindedSnap, true).bis, M.PIN_MASK, 'Unblinded pin masks BIS while blinded mode is active');
  assert.equal(M.formatMetrics(unblindedSnap, true).bisMasked, true);
}

// 4. Poor signal (SQI < 15) & disconnected sensor handling
{
  const poorCols = makeCols(10, { bis: 50, sef: 15, mf: 7, emg: 62, bsr: 10, sqi: 10 });
  const poorSnap = M.createSnapshot({
    elapsedSec: 45,
    cols: poorCols,
    eeg: [0, 0, 0, 0],
    latest: poorCols[poorCols.length - 1],
    sef: 15,
    mf: 7,
    isBlinded: false,
  });
  assert.equal(poorSnap.poorSignal, true);
  assert.equal(poorSnap.bis, null);
  assert.equal(poorSnap.sef95, null);
  assert.equal(poorSnap.mf, null);
  assert.equal(poorSnap.sr, null);
  assert.equal(poorSnap.emg, 62, 'EMG remains readable when SQI < 15');
  const poorFmt = M.formatMetrics(poorSnap, false);
  assert.equal(poorFmt.bis, '--');
  assert.equal(poorFmt.sef95, '--');
  assert.equal(poorFmt.sr, '--');
  assert.equal(poorFmt.emg, '62 dB');

  const discSnap = M.createSnapshot({
    elapsedSec: 50,
    cols: poorCols,
    eeg: [1, 2, 3],
    latest: poorCols[poorCols.length - 1],
    disc: true,
    isBlinded: false,
  });
  assert.equal(discSnap.disc, true);
  assert.equal(discSnap.dsa.length, 0);
  assert.equal(discSnap.eeg.length, 0);
  assert.equal(M.formatMetrics(discSnap, false).emg, '--');
}

// 5. Store cap enforcement (max 4), individual removal, and clear/reset
{
  const store = M.createPinStore(4);
  const cols = makeCols(20, { bis: 48, sef: 14, mf: 6.5, emg: 30, bsr: 0 });
  const base = { cols, eeg: [1, 2, 3, 4], latest: cols[cols.length - 1], isBlinded: false };

  for (let i = 1; i <= 4; i++) {
    const r = store.add(Object.assign({}, base, { elapsedSec: i * 30 }));
    assert.equal(r.added, true, `pin #${i} succeeds`);
    assert.equal(r.snap.seq, i);
  }
  assert.equal(store.count(), 4);
  assert.equal(store.isFull(), true);

  const over = store.add(Object.assign({}, base, { elapsedSec: 150 }));
  assert.equal(over.added, false, '5th pin rejected at cap');
  assert.equal(over.reason, 'limit');
  assert.equal(store.count(), 4);

  // Remove 2nd pin -> count drops to 3, new pin succeeds
  const secondId = store.list()[1].id;
  const rem = store.remove(secondId);
  assert.equal(rem.removed, true);
  assert.equal(store.count(), 3);
  assert.equal(store.isFull(), false);

  const afterRem = store.add(Object.assign({}, base, { elapsedSec: 180 }));
  assert.equal(afterRem.added, true);
  assert.equal(store.count(), 4);

  // Clear resets count and sequence
  const clr = store.clear();
  assert.equal(clr.cleared, 4);
  assert.equal(store.count(), 0);
  const fresh = store.add(Object.assign({}, base, { elapsedSec: 10 }));
  assert.equal(fresh.snap.seq, 1, 'sequence resets to 1 after clear');
}

console.log('PASS pin-compare unit checks: cloning/immutability, blind BIS stripping & masking, poor-signal/disc, cap=4, remove/clear');

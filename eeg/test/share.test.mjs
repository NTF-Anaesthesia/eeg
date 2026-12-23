// Unit tests for offline facilitator deep-link URL building/parsing and ISO/IEC 18004 QR SVG encoding.
// Includes an independent SVG -> matrix -> unmask -> Reed-Solomon syndrome -> Byte-mode decoder to verify
// every generated QR SVG is standards-compliant and scannable with zero external dependencies.
// Run: node --test eeg/test/share.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../share-qr.js', import.meta.url), 'utf8');
const host = {};
new Function('globalThis', src)(host);
const { qrEncode, qrToSvg, parseShareParams, buildShareUrl, _internal } = host.EEGShare;

// --- Independent QR SVG decoder/verifier ---
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}
const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]);

function decodeSvgQr(svg) {
  const vb = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
  assert.ok(vb, 'SVG has integer viewBox');
  const total = Number(vb[1]);
  assert.equal(total, Number(vb[2]), 'SVG viewBox is square');
  const quiet = 4;
  const size = total - quiet * 2;
  const version = (size - 17) / 4;
  assert.ok(Number.isInteger(version) && version >= 1 && version <= 14, `valid QR version (${version})`);

  const pathMatch = svg.match(/<path[^>]*\bd="([^"]+)"/);
  assert.ok(pathMatch, 'SVG has dark module path');
  const grid = Array.from({ length: total }, () => new Uint8Array(total));
  for (const m of pathMatch[1].matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+Z/g)) {
    const x = Number(m[1]), y = Number(m[2]), w = Number(m[3]);
    for (let dx = 0; dx < w; dx++) grid[y][x + dx] = 1;
  }

  // Verify 4-module quiet zone is strictly white
  for (let r = 0; r < total; r++) {
    for (let c = 0; c < total; c++) {
      if (r < quiet || r >= total - quiet || c < quiet || c >= total - quiet) {
        assert.equal(grid[r][c], 0, `quiet zone white at (${r},${c})`);
      }
    }
  }

  // Extract QR matrix
  const mat = Array.from({ length: size }, (_, r) => Array.from(grid[r + quiet].slice(quiet, quiet + size)));

  // Verify 3 finder patterns (7x7) and separators
  const checkFinder = (r0, c0) => {
    for (let dr = 0; dr < 7; dr++) {
      for (let dc = 0; dc < 7; dc++) {
        const expected = (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)) ? 1 : 0;
        assert.equal(mat[r0 + dr][c0 + dc], expected, `finder at (${r0 + dr},${c0 + dc})`);
      }
    }
  };
  checkFinder(0, 0);
  checkFinder(0, size - 7);
  checkFinder(size - 7, 0);

  // Verify timing patterns and fixed dark module
  for (let i = 8; i < size - 8; i++) {
    assert.equal(mat[6][i], i % 2 === 0 ? 1 : 0, `horizontal timing at (6,${i})`);
    assert.equal(mat[i][6], i % 2 === 0 ? 1 : 0, `vertical timing at (${i},6)`);
  }
  assert.equal(mat[size - 8][8], 1, 'fixed dark module');

  // Read both copies of 15-bit format info and verify they match and have valid BCH(15,5)
  const tlPos = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  let fmt1 = 0, fmt2 = 0;
  for (let i = 0; i < 15; i++) fmt1 = (fmt1 << 1) | mat[tlPos[i][0]][tlPos[i][1]];
  for (let i = 0; i < 7; i++) fmt2 = (fmt2 << 1) | mat[size - 1 - i][8];
  for (let i = 0; i < 8; i++) fmt2 = (fmt2 << 1) | mat[8][size - 8 + i];
  assert.equal(fmt1, fmt2, 'both format strips identical');

  const unmaskedFmt = fmt1 ^ 0x5412;
  let rem = unmaskedFmt;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  }
  assert.equal(rem, 0, 'format info BCH(15,5) remainder is zero');
  const ecBits = (unmaskedFmt >>> 13) & 0x3;
  const mask = (unmaskedFmt >>> 10) & 0x7;
  const ecLevel = ecBits === 1 ? 'L' : ecBits === 0 ? 'M' : null;
  assert.ok(ecLevel, 'valid EC level M or L');

  // Verify version info for v >= 7
  if (version >= 7) {
    let v1 = 0, v2 = 0;
    for (let i = 17; i >= 0; i--) {
      const a = Math.floor(i / 3), b = size - 11 + (i % 3);
      v1 = (v1 << 1) | mat[b][a];
      v2 = (v2 << 1) | mat[a][b];
    }
    assert.equal(v1, v2, 'both version info blocks identical');
    assert.equal(v1 >>> 12, version, 'version bits match matrix version');
    let vrem = v1;
    for (let i = 17; i >= 12; i--) {
      if ((vrem >>> i) & 1) vrem ^= 0x1f25 << (i - 12);
    }
    assert.equal(vrem, 0, 'version info BCH(18,6) remainder is zero');
  }

  // Build function-module map to extract raw bits
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));
  const mark = (r, c) => { if (r >= 0 && r < size && c >= 0 && c < size) isFunc[r][c] = 1; };
  for (const [r0, c0] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) mark(r0 + dr, c0 + dc);
  }
  for (let i = 0; i < size; i++) { mark(6, i); mark(i, 6); }
  for (const r0 of _internal.ALIGN_POS[version]) {
    for (const c0 of _internal.ALIGN_POS[version]) {
      if ((r0 === 6 && c0 === 6) || (r0 === 6 && c0 === size - 7) || (r0 === size - 7 && c0 === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) mark(r0 + dr, c0 + dc);
    }
  }
  for (let i = 0; i <= 8; i++) { mark(8, i); mark(i, 8); }
  for (let i = 0; i < 8; i++) { mark(8, size - 1 - i); mark(size - 1 - i, 8); }
  if (version >= 7) {
    for (let i = 0; i < 18; i++) {
      const a = Math.floor(i / 3), b = size - 11 + (i % 3);
      mark(b, a); mark(a, b);
    }
  }

  const maskBit = (r, c) => {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  };

  // Unmask & read codewords in zigzag order
  const rawBits = [];
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFunc[r][c]) continue;
        rawBits.push(mat[r][c] ^ (maskBit(r, c) ? 1 : 0));
      }
    }
    upward = !upward;
  }

  const { totalCodewords, ecPerBlock, numBlocks, totalData } = _internal.versionParams(version, ecLevel);
  const codewords = [];
  for (let i = 0; i < totalCodewords; i++) {
    let v = 0;
    for (let b = 0; b < 8; b++) v = (v << 1) | rawBits[i * 8 + b];
    codewords.push(v);
  }

  // De-interleave blocks
  const shortLen = Math.floor(totalData / numBlocks);
  const longBlocks = totalData % numBlocks;
  const shortBlocks = numBlocks - longBlocks;
  const blocks = Array.from({ length: numBlocks }, (_, b) => ({
    data: [],
    ec: [],
    len: b < shortBlocks ? shortLen : shortLen + 1,
  }));
  let idx = 0;
  for (let i = 0; i < shortLen + (longBlocks > 0 ? 1 : 0); i++) {
    for (let b = 0; b < numBlocks; b++) {
      if (i < blocks[b].len) blocks[b].data.push(codewords[idx++]);
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (let b = 0; b < numBlocks; b++) blocks[b].ec.push(codewords[idx++]);
  }
  assert.equal(idx, totalCodewords, 'all codewords consumed');

  // Verify Reed-Solomon syndromes for every block: P(alpha^i) === 0 for i = 0..ecPerBlock-1
  for (let b = 0; b < numBlocks; b++) {
    const poly = blocks[b].data.concat(blocks[b].ec);
    for (let i = 0; i < ecPerBlock; i++) {
      const root = GF_EXP[i];
      let acc = 0;
      for (const coeff of poly) acc = gfMul(acc, root) ^ coeff;
      assert.equal(acc, 0, `RS syndrome zero for block ${b}, root alpha^${i}`);
    }
  }

  // Decode Byte-mode payload
  const dataBits = [];
  for (const blk of blocks) {
    for (const byte of blk.data) {
      for (let i = 7; i >= 0; i--) dataBits.push((byte >>> i) & 1);
    }
  }
  const readBits = (pos, n) => {
    let v = 0;
    for (let i = 0; i < n; i++) v = (v << 1) | dataBits[pos + i];
    return v;
  };
  const mode = readBits(0, 4);
  assert.equal(mode, 0b0100, 'Byte mode indicator');
  const countBits = version <= 9 ? 8 : 16;
  const len = readBits(4, countBits);
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = readBits(4 + countBits + i * 8, 8);
  return { version, ecLevel, mask, text: new TextDecoder().decode(bytes) };
}

test('ISO/IEC 18004 format and version BCH check values', () => {
  assert.equal(_internal.formatBits('M', 0), 0x5412);
  assert.equal(_internal.formatBits('M', 1), 0x5125);
  assert.equal(_internal.formatBits('L', 0), 0x77c4);
  assert.equal(_internal.versionBits(7), 0x07c94);
});

test('QR SVG round-trip decodes short, typical workshop, and long URLs (versions 1..11)', () => {
  const payloads = [
    'https://eeg.anantf.com/',
    'https://eeg.anantf.com/workshop/?case=tci&blind=1',
    'https://eeg.anantf.com/workshop/?case=propket&blind=1&bi=1&quiz=1',
    'https://eeg.anantf.com/workshop/?case=propdex&blind=0&bi=1',
    'http://127.0.0.1:54321/eeg/workshop/?case=sevo&blind=1&bi=1&quiz=1',
    // Version 7+ (tests version info blocks & multi-block RS interleaving)
    'https://eeg.anantf.com/workshop/?case=propket&blind=1&bi=1&quiz=1&pad=' + 'a'.repeat(110),
    // Version 10+ (tests 16-bit byte length header & 5+ uneven RS blocks)
    'https://eeg.anantf.com/workshop/?case=tci&blind=1&bi=1&pad=' + 'x'.repeat(190),
  ];

  for (const text of payloads) {
    const svg = qrToSvg(text);
    const decoded = decodeSvgQr(svg);
    assert.equal(decoded.text, text, `decoded payload matches for ${text.slice(0, 50)}`);
    assert.equal(decoded.ecLevel, 'M');
  }
});

test('qrEncode supports Level L as well as Level M and rejects oversized payloads', () => {
  const url = 'https://eeg.anantf.com/workshop/?case=propket&blind=1&bi=1&quiz=1';
  const svgL = qrToSvg(url, { ecLevel: 'L' });
  const dec = decodeSvgQr(svgL);
  assert.equal(dec.ecLevel, 'L');
  assert.equal(dec.text, url);

  const enc = qrEncode(url);
  assert.equal(enc.modules.length, enc.size);
  assert.equal(enc.modules[0].length, enc.size);

  assert.throws(() => qrEncode('a'.repeat(600), 'M'), RangeError);
});

test('buildShareUrl produces clean canonical deep links on /workshop/ and /', () => {
  assert.equal(
    buildShareUrl('https://eeg.anantf.com/workshop/?old=1#hash', {
      caseId: 'propket',
      blind: true,
      bi: true,
      quiz: true,
      isWorkshopPage: true,
    }),
    'https://eeg.anantf.com/workshop/?case=propket&blind=1&bi=1&quiz=1'
  );

  // Unblinded on /workshop/ explicitly emits blind=0 because /workshop/ defaults to blinded
  assert.equal(
    buildShareUrl('https://eeg.anantf.com/workshop/', {
      caseId: 'sevo',
      blind: false,
      bi: true,
      quiz: false,
      isWorkshopPage: true,
    }),
    'https://eeg.anantf.com/workshop/?case=sevo&blind=0&bi=1'
  );

  // Unblinded on / omits blind (main page defaults to unblinded)
  assert.equal(
    buildShareUrl('https://eeg.anantf.com/', {
      caseId: 'tci',
      blind: false,
      bi: false,
      quiz: false,
      isWorkshopPage: false,
    }),
    'https://eeg.anantf.com/?case=tci'
  );

  // Quiz mode always forces blind=1
  assert.equal(
    buildShareUrl('https://eeg.anantf.com/workshop/', {
      caseId: 'propdex',
      blind: false,
      bi: false,
      quiz: true,
      isWorkshopPage: true,
    }),
    'https://eeg.anantf.com/workshop/?case=propdex&blind=1&quiz=1'
  );

  // Unknown case id is dropped cleanly
  assert.equal(
    buildShareUrl('https://eeg.anantf.com/workshop/', {
      caseId: 'nonexistent',
      blind: true,
      bi: false,
      quiz: false,
      isWorkshopPage: true,
    }),
    'https://eeg.anantf.com/workshop/?blind=1'
  );
});

test('parseShareParams round-trips every combination for both /workshop/ and /', () => {
  const cases = ['', 'tci', 'sevo', 'propket', 'propdex', 'emgtrap', 'elderbs', 'bilatasym'];
  for (const isWorkshopPage of [true, false]) {
    const base = isWorkshopPage ? 'https://eeg.anantf.com/workshop/' : 'https://eeg.anantf.com/';
    for (const caseId of cases) {
      for (const bi of [false, true]) {
        for (const quiz of [false, true]) {
          for (const blindRaw of [false, true]) {
            const blind = quiz ? true : blindRaw;
            const url = buildShareUrl(base, { caseId, blind, bi, quiz, isWorkshopPage });
            const parsed = parseShareParams(url, { isWorkshopPage });
            assert.deepEqual(
              parsed,
              { caseId, blind, bi, quiz },
              `round-trip failed for ${url} (ws=${isWorkshopPage})`
            );
          }
        }
      }
    }
  }
});

test('parseShareParams handles defaults and unknown parameters safely', () => {
  assert.deepEqual(parseShareParams('', { isWorkshopPage: true }), {
    caseId: '',
    blind: true,
    bi: false,
    quiz: false,
  });
  assert.deepEqual(parseShareParams('', { isWorkshopPage: false }), {
    caseId: '',
    blind: false,
    bi: false,
    quiz: false,
  });
  assert.deepEqual(parseShareParams('?case=bogus&blind=0&bi=0&quiz=0', { isWorkshopPage: true }), {
    caseId: '',
    blind: false,
    bi: false,
    quiz: false,
  });
  // Quiz case always runs blinded even if blind=0 was hand-edited in the URL
  assert.deepEqual(parseShareParams('?case=tci&blind=0&quiz=1', { isWorkshopPage: true }), {
    caseId: 'tci',
    blind: true,
    bi: false,
    quiz: true,
  });
});

// Offline facilitator deep-link builder and ISO/IEC 18004 QR code encoder (zero external dependencies).
// Classic browser script (attaches globalThis.EEGShare) and loadable in Node unit tests without a bundler.
(function (root) {
  'use strict';

  const DEFAULT_CASES = ['tci', 'sevo', 'propket', 'propdex', 'emgtrap', 'elderbs', 'bilatasym'];

  // GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11D).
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

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, ecCount) {
    const gen = rsGenerator(ecCount);
    const rem = new Uint8Array(ecCount);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      for (let j = 0; j < ecCount - 1; j++) rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
      rem[ecCount - 1] = gfMul(gen[ecCount], factor);
    }
    return rem;
  }

  // ISO/IEC 18004 versions 1..14: [totalCodewords, ecPerBlockL, blocksL, ecPerBlockM, blocksM]
  // Version 14 Level M holds 362 bytes (Level L holds 458 bytes), well above any workshop deep-link URL.
  const VER_SPEC = [
    null,
    [26, 7, 1, 10, 1],
    [44, 10, 1, 16, 1],
    [70, 15, 1, 26, 1],
    [100, 20, 1, 18, 2],
    [134, 26, 1, 24, 2],
    [172, 18, 2, 16, 4],
    [196, 20, 2, 18, 4],
    [242, 24, 2, 22, 4],
    [292, 30, 2, 22, 5],
    [346, 18, 4, 26, 5],
    [404, 20, 4, 30, 5],
    [466, 24, 4, 22, 8],
    [532, 26, 4, 22, 9],
    [581, 30, 4, 24, 9],
  ];

  // Alignment pattern center coordinates (ISO/IEC 18004 Annex E) for versions 1..14.
  const ALIGN_POS = [
    null,
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50],
    [6, 30, 54],
    [6, 32, 58],
    [6, 34, 62],
    [6, 26, 46, 66],
  ];

  // Format indicator bits: L=01 (1), M=00 (0).
  const EC_FORMAT_BITS = { L: 1, M: 0 };

  function toUtf8Bytes(text) {
    const str = String(text);
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(str));
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let cp = str.codePointAt(i);
      if (cp > 0xffff) i++;
      if (cp < 0x80) out.push(cp);
      else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
      else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    }
    return out;
  }

  function versionParams(version, ecLevel) {
    const spec = VER_SPEC[version];
    const totalCodewords = spec[0];
    const ecPerBlock = ecLevel === 'L' ? spec[1] : spec[3];
    const numBlocks = ecLevel === 'L' ? spec[2] : spec[4];
    const totalData = totalCodewords - ecPerBlock * numBlocks;
    return { totalCodewords, ecPerBlock, numBlocks, totalData };
  }

  function pickVersion(byteLen, ecLevel) {
    for (let v = 1; v < VER_SPEC.length; v++) {
      const { totalData } = versionParams(v, ecLevel);
      const countBits = v <= 9 ? 8 : 16;
      const neededBits = 4 + countBits + byteLen * 8;
      if (neededBits <= totalData * 8) return v;
    }
    throw new RangeError(`QR payload too long (${byteLen} bytes for level ${ecLevel})`);
  }

  function buildCodewords(bytes, version, ecLevel) {
    const { ecPerBlock, numBlocks, totalData } = versionParams(version, ecLevel);
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };

    // Byte mode (0100)
    pushBits(0b0100, 4);
    pushBits(bytes.length, version <= 9 ? 8 : 16);
    for (const b of bytes) pushBits(b, 8);

    const capacityBits = totalData * 8;
    const termLen = Math.min(4, capacityBits - bits.length);
    pushBits(0, termLen);
    while (bits.length % 8 !== 0) bits.push(0);

    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      data.push(b);
    }
    for (let pad = 0; data.length < totalData; pad ^= 1) {
      data.push(pad === 0 ? 0xec : 0x11);
    }

    // Split data into ISO/IEC 18004 blocks and compute Reed-Solomon EC blocks.
    const shortLen = Math.floor(totalData / numBlocks);
    const longBlocks = totalData % numBlocks;
    const shortBlocks = numBlocks - longBlocks;
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let b = 0; b < numBlocks; b++) {
      const len = b < shortBlocks ? shortLen : shortLen + 1;
      const slice = data.slice(offset, offset + len);
      offset += len;
      dataBlocks.push(slice);
      ecBlocks.push(rsRemainder(slice, ecPerBlock));
    }

    // Interleave data codewords, then EC codewords.
    const out = [];
    const maxDataLen = shortLen + (longBlocks > 0 ? 1 : 0);
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < numBlocks; b++) {
        if (i < dataBlocks[b].length) out.push(dataBlocks[b][i]);
      }
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (let b = 0; b < numBlocks; b++) out.push(ecBlocks[b][i]);
    }
    return out;
  }

  function formatBits(ecLevel, mask) {
    const data = (EC_FORMAT_BITS[ecLevel] << 3) | mask;
    let rem = data << 10;
    for (let i = 14; i >= 10; i--) {
      if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function versionBits(version) {
    let rem = version << 12;
    for (let i = 17; i >= 12; i--) {
      if ((rem >>> i) & 1) rem ^= 0x1f25 << (i - 12);
    }
    return (version << 12) | rem;
  }

  function maskFn(mask, r, c) {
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
  }

  function buildFunctionMatrix(version) {
    const size = version * 4 + 17;
    const modules = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setFunc = (r, c, dark) => {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      modules[r][c] = dark ? 1 : 0;
      isFunc[r][c] = 1;
    };

    const drawFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr, c = c0 + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const dark = inOuter && (
            dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
          );
          setFunc(r, c, dark);
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }

    // Alignment patterns
    const centers = ALIGN_POS[version];
    for (const r0 of centers) {
      for (const c0 of centers) {
        if ((r0 === 6 && c0 === 6) || (r0 === 6 && c0 === size - 7) || (r0 === size - 7 && c0 === 6)) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setFunc(r0 + dr, c0 + dc, dist !== 1);
          }
        }
      }
    }

    // Reserve format information areas + fixed dark module
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        setFunc(8, i, false);
        setFunc(i, 8, false);
      }
    }
    for (let i = 0; i < 8; i++) {
      setFunc(8, size - 1 - i, false);
      if (i < 7) setFunc(size - 1 - i, 8, false);
    }
    setFunc(size - 8, 8, true);

    // Version information (versions 7+)
    if (version >= 7) {
      const vb = versionBits(version);
      for (let i = 0; i < 18; i++) {
        const dark = ((vb >>> i) & 1) === 1;
        const a = Math.floor(i / 3);
        const b = size - 11 + (i % 3);
        setFunc(b, a, dark);
        setFunc(a, b, dark);
      }
    }

    return { size, modules, isFunc };
  }

  function writeFormat(modules, size, ecLevel, mask) {
    const bits = formatBits(ecLevel, mask);
    const bit = i => (bits >>> i) & 1;

    // Top-left copy (bit 14 -> (8,0) .. bit 0 -> (0,8))
    const tl = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
    ];
    for (let i = 0; i < 15; i++) {
      const [r, c] = tl[i];
      modules[r][c] = bit(14 - i);
    }

    // Split copy (bottom-left bits 14..8, top-right bits 7..0)
    for (let i = 0; i < 7; i++) modules[size - 1 - i][8] = bit(14 - i);
    for (let i = 0; i < 8; i++) modules[8][size - 8 + i] = bit(7 - i);
  }

  function placeData(modules, isFunc, size, codewords) {
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    let upward = true;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5; // skip vertical timing pattern
      for (let vert = 0; vert < size; vert++) {
        const r = upward ? size - 1 - vert : vert;
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          if (isFunc[r][c]) continue;
          let dark = 0;
          if (bitIdx < totalBits) {
            dark = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          modules[r][c] = dark;
        }
      }
      upward = !upward;
    }
  }

  function penaltyScore(modules, size) {
    let score = 0;

    // Rule 1: 5+ consecutive same-colored modules in row or column
    const linePenalty = get => {
      let runColor = get(0);
      let runLen = 1;
      for (let i = 1; i < size; i++) {
        const v = get(i);
        if (v === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) score += 3 + (runLen - 5);
          runColor = v;
          runLen = 1;
        }
      }
      if (runLen >= 5) score += 3 + (runLen - 5);
    };
    for (let r = 0; r < size; r++) linePenalty(c => modules[r][c]);
    for (let c = 0; c < size; c++) linePenalty(r => modules[r][c]);

    // Rule 2: 2x2 blocks of same color
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = modules[r][c];
        if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) score += 3;
      }
    }

    // Rule 3: finder-like 1:1:3:1:1 with 4 light modules on either side
    const matchFinderLike = (get, start) => {
      const p1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
      const p2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
      let m1 = true, m2 = true;
      for (let k = 0; k < 11; k++) {
        const v = get(start + k);
        if (v !== p1[k]) m1 = false;
        if (v !== p2[k]) m2 = false;
        if (!m1 && !m2) return false;
      }
      return true;
    };
    for (let r = 0; r < size; r++) {
      for (let c = 0; c <= size - 11; c++) {
        if (matchFinderLike(i => modules[r][i], c)) score += 40;
      }
    }
    for (let c = 0; c < size; c++) {
      for (let r = 0; r <= size - 11; r++) {
        if (matchFinderLike(i => modules[i][c], r)) score += 40;
      }
    }

    // Rule 4: balance of dark modules vs 50%
    let dark = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) dark += modules[r][c];
    }
    const pct = (dark * 100) / (size * size);
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;

    return score;
  }

  function qrEncode(text, ecLevel = 'M') {
    const level = ecLevel === 'L' ? 'L' : 'M';
    const bytes = toUtf8Bytes(text);
    const version = pickVersion(bytes.length, level);
    const codewords = buildCodewords(bytes, version, level);
    const { size, modules: base, isFunc } = buildFunctionMatrix(version);
    placeData(base, isFunc, size, codewords);

    let bestMask = 0;
    let bestScore = Infinity;
    let bestModules = null;

    for (let mask = 0; mask < 8; mask++) {
      const candidate = base.map(row => Uint8Array.from(row));
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!isFunc[r][c] && maskFn(mask, r, c)) candidate[r][c] ^= 1;
        }
      }
      writeFormat(candidate, size, level, mask);
      const score = penaltyScore(candidate, size);
      if (score < bestScore) {
        bestScore = score;
        bestMask = mask;
        bestModules = candidate;
      }
    }

    return {
      version,
      size,
      ecLevel: level,
      mask: bestMask,
      modules: bestModules.map(row => Array.from(row)),
    };
  }

  function escAttr(str) {
    return String(str).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  }

  function qrToSvg(text, opts = {}) {
    const ecLevel = opts.ecLevel || 'M';
    const quiet = Number.isInteger(opts.quiet) && opts.quiet >= 0 ? opts.quiet : 4;
    const qr = qrEncode(text, ecLevel);
    const total = qr.size + quiet * 2;
    const segs = [];

    for (let r = 0; r < qr.size; r++) {
      const row = qr.modules[r];
      let c = 0;
      while (c < qr.size) {
        if (!row[c]) { c++; continue; }
        const start = c;
        while (c < qr.size && row[c]) c++;
        const len = c - start;
        segs.push(`M${start + quiet} ${r + quiet}h${len}v1h-${len}Z`);
      }
    }

    const label = opts.label || `QR code for ${text}`;
    const idAttr = opts.id ? ` id="${escAttr(opts.id)}"` : '';
    const clsAttr = opts.className ? ` class="${escAttr(opts.className)}"` : '';
    return `<svg${idAttr}${clsAttr} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" role="img" aria-label="${escAttr(label)}" shape-rendering="crispEdges" data-qr-version="${qr.version}" data-qr-size="${qr.size}" data-qr-ec="${qr.ecLevel}" data-qr-mask="${qr.mask}"><rect width="${total}" height="${total}" fill="#ffffff"/><path fill="#000000" d="${segs.join('')}"/></svg>`;
  }

  function parseShareParams(input, opts = {}) {
    const isWorkshopPage = !!opts.isWorkshopPage;
    const validCases = new Set(opts.validCases || DEFAULT_CASES);
    let params;
    if (input instanceof URLSearchParams) {
      params = input;
    } else {
      const raw = String(input || '');
      if (/^https?:\/\//i.test(raw)) params = new URL(raw).searchParams;
      else params = new URLSearchParams(raw.startsWith('?') ? raw.slice(1) : raw);
    }

    const rawCase = params.get('case') || '';
    const caseId = validCases.has(rawCase) ? rawCase : '';
    const quiz = params.get('quiz') === '1';
    const blindParam = params.get('blind');
    let blind;
    if (quiz && caseId) blind = true;
    else if (blindParam === '1') blind = true;
    else if (blindParam === '0') blind = false;
    else blind = isWorkshopPage;
    const bi = params.get('bi') === '1';

    return { caseId, blind, bi, quiz };
  }

  function buildShareUrl(baseUrl, opts = {}) {
    const isWorkshopPage = !!opts.isWorkshopPage;
    const validCases = new Set(opts.validCases || DEFAULT_CASES);
    const u = new URL(String(baseUrl));
    u.search = '';
    u.hash = '';

    const caseId = opts.caseId && validCases.has(opts.caseId) ? opts.caseId : '';
    const quiz = !!opts.quiz;
    const blind = quiz ? true : !!opts.blind;
    const bi = !!opts.bi;

    if (caseId) u.searchParams.set('case', caseId);
    if (blind) u.searchParams.set('blind', '1');
    else if (isWorkshopPage) u.searchParams.set('blind', '0');
    if (bi) u.searchParams.set('bi', '1');
    if (quiz) u.searchParams.set('quiz', '1');

    return u.toString();
  }

  const api = {
    DEFAULT_CASES,
    qrEncode,
    qrToSvg,
    parseShareParams,
    buildShareUrl,
    _internal: { formatBits, versionBits, rsRemainder, versionParams, ALIGN_POS, VER_SPEC },
  };

  root.EEGShare = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);

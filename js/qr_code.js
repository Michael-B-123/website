// Lightweight, zero-dependency QR Code generator (Byte mode, ECC Level L, Versions 1-20)
// Used for offline device-to-device scouting backup/relay inside the PWA.
(function (root) {
  'use strict';

  // Total data codewords and EC codewords per block + block structure for ECC Level L (Versions 1-20)
  // Format: [ecPerBlock, blocksG1, dataPerBlockG1, blocksG2, dataPerBlockG2]
  const VERSION_EC_L = [
    null,
    [7, 1, 19, 0, 0],     // V1  (21x21)
    [10, 1, 34, 0, 0],    // V2  (25x25)
    [15, 1, 55, 0, 0],    // V3  (29x29)
    [20, 1, 80, 0, 0],    // V4  (33x33)
    [26, 1, 108, 0, 0],   // V5  (37x37)
    [18, 2, 68, 0, 0],    // V6  (41x41)
    [20, 2, 78, 0, 0],    // V7  (45x45)
    [24, 2, 97, 0, 0],    // V8  (49x49)
    [30, 2, 116, 0, 0],   // V9  (53x53)
    [18, 2, 68, 2, 69],   // V10 (57x57)
    [20, 4, 81, 0, 0],    // V11 (61x61)
    [24, 2, 92, 2, 93],   // V12 (65x65)
    [26, 4, 107, 0, 0],   // V13 (69x69)
    [30, 3, 115, 1, 116], // V14 (73x73)
    [22, 5, 87, 1, 88],   // V15 (77x77)
    [24, 5, 98, 1, 99],   // V16 (81x81)
    [28, 1, 107, 5, 108], // V17 (85x85)
    [30, 5, 120, 1, 121], // V18 (89x89)
    [28, 3, 113, 4, 114], // V19 (93x93)
    [28, 3, 107, 5, 108], // V20 (97x97)
    [28, 4, 116, 4, 117], // V21 (101x101)
    [28, 2, 111, 7, 112], // V22 (105x105)
    [30, 4, 121, 5, 122], // V23 (109x109)
    [30, 6, 117, 4, 118], // V24 (113x113)
    [26, 8, 106, 4, 107]  // V25 (117x117)
  ];

  const ALIGN_POS = [
    null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
    [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66],
    [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78],
    [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90],
    [6, 28, 50, 72, 94], [6, 26, 50, 74, 98], [6, 30, 54, 78, 102],
    [6, 28, 54, 80, 106], [6, 32, 58, 84, 110]
  ];

  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
  })();

  function gfMul(a, b) {
    return (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  const rsGenCache = new Map();
  function rsGeneratorPoly(ecLen) {
    const cached = rsGenCache.get(ecLen);
    if (cached) return cached;
    let poly = [1];
    for (let i = 0; i < ecLen; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    rsGenCache.set(ecLen, poly);
    return poly;
  }

  function rsRemainder(data, ecLen) {
    const gen = rsGeneratorPoly(ecLen);
    const rem = new Uint8Array(ecLen);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      rem.copyWithin(0, 1);
      rem[ecLen - 1] = 0;
      if (factor !== 0) {
        for (let j = 0; j < ecLen; j++) {
          rem[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return rem;
  }

  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        const lo = str.charCodeAt(i + 1);
        if (lo >= 0xdc00 && lo <= 0xdfff) {
          c = 0x10000 + ((c - 0xd800) << 10) + (lo - 0xdc00);
          i++;
        }
      }
      if (c < 128) out.push(c);
      else if (c < 2048) out.push(192 | (c >> 6), 128 | (c & 63));
      else if (c < 65536) out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
      else out.push(240 | (c >> 18), 128 | ((c >> 12) & 63), 128 | ((c >> 6) & 63), 128 | (c & 63));
    }
    return new Uint8Array(out);
  }

  function pickVersion(byteLen) {
    for (let v = 1; v < VERSION_EC_L.length; v++) {
      const [, b1, d1, b2, d2] = VERSION_EC_L[v];
      const totalDataBytes = b1 * d1 + b2 * d2;
      const countBits = v <= 9 ? 8 : 16;
      const overheadBits = 4 + countBits;
      const maxBytes = Math.floor((totalDataBytes * 8 - overheadBits) / 8);
      if (byteLen <= maxBytes) return v;
    }
    throw new Error('Payload too large for offline QR code (max ~1273 bytes). Use Copy JSON Backup instead.');
  }

  function buildCodewords(bytes, version) {
    const [ecPerBlock, b1, d1, b2, d2] = VERSION_EC_L[version];
    const totalDataBytes = b1 * d1 + b2 * d2;
    const countBits = version <= 9 ? 8 : 16;
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, countBits);
    for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
    const maxBits = totalDataBytes * 8;
    for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      data.push(b);
    }
    const pads = [0xec, 0x11];
    let p = 0;
    while (data.length < totalDataBytes) {
      data.push(pads[p++ & 1]);
    }

    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let i = 0; i < b1; i++) {
      const blk = data.slice(offset, offset + d1);
      offset += d1;
      dataBlocks.push(blk);
      ecBlocks.push(rsRemainder(blk, ecPerBlock));
    }
    for (let i = 0; i < b2; i++) {
      const blk = data.slice(offset, offset + d2);
      offset += d2;
      dataBlocks.push(blk);
      ecBlocks.push(rsRemainder(blk, ecPerBlock));
    }

    const out = [];
    const maxDataLen = Math.max(d1, d2);
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < dataBlocks.length; b++) {
        if (i < dataBlocks[b].length) out.push(dataBlocks[b][i]);
      }
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (let b = 0; b < ecBlocks.length; b++) {
        out.push(ecBlocks[b][i]);
      }
    }
    return out;
  }

  function bchFormat(mask) {
    const data = (0b01 << 3) | mask; // ECC L = 01
    let rem = data << 10;
    const poly = 0b10100110111;
    for (let i = 14; i >= 10; i--) {
      if ((rem >>> i) & 1) rem ^= poly << (i - 10);
    }
    return ((data << 10) | rem) ^ 0b101010000010010;
  }

  function bchVersion(version) {
    let rem = version << 12;
    const poly = 0b1111100100101;
    for (let i = 17; i >= 12; i--) {
      if ((rem >>> i) & 1) rem ^= poly << (i - 12);
    }
    return (version << 12) | rem;
  }

  function encodeToMatrix(text) {
    const bytes = utf8Bytes(text == null ? '' : String(text));
    const version = pickVersion(bytes.length);
    const size = version * 4 + 17;
    const grid = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setMod = (r, c, val, func) => {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      grid[r][c] = val ? 1 : 0;
      if (func) isFunc[r][c] = 1;
    };

    const drawFinder = (tr, tc) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = tr + dr;
          const c = tc + dc;
          if (r < 0 || c < 0 || r >= size || c >= size) continue;
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const isDark = inOuter && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setMod(r, c, isDark, true);
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      setMod(6, i, (i & 1) === 0, true);
      setMod(i, 6, (i & 1) === 0, true);
    }

    // Alignment patterns
    const pos = ALIGN_POS[version];
    for (let i = 0; i < pos.length; i++) {
      for (let j = 0; j < pos.length; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) continue;
        const cr = pos[i], cc = pos[j];
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setMod(cr + dr, cc + dc, dist !== 1, true);
          }
        }
      }
    }

    // Reserve format info + dark module
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        isFunc[8][i] = 1;
        isFunc[i][8] = 1;
      }
    }
    for (let i = size - 8; i < size; i++) {
      isFunc[8][i] = 1;
      isFunc[i][8] = 1;
    }
    setMod(size - 8, 8, 1, true);

    // Version info (V7+)
    if (version >= 7) {
      const vBits = bchVersion(version);
      for (let i = 0; i < 18; i++) {
        const bit = (vBits >>> i) & 1;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setMod(a, b, bit, true);
        setMod(b, a, bit, true);
      }
    }

    // Place data bits in zig-zag order
    const codewords = buildCodewords(bytes, version);
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          const upward = ((right + 1) & 2) === 0;
          const r = upward ? (size - 1 - vert) : vert;
          if (!isFunc[r][c]) {
            let bit = 0;
            if (bitIdx < totalBits) {
              bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            // Apply mask 0: (r + c) % 2 === 0
            if (((r + c) & 1) === 0) bit ^= 1;
            grid[r][c] = bit;
          }
        }
      }
    }

    // Write format info for mask 0 (ISO/IEC 18004 MSB-first: bit 14 -> bit 0)
    const fmt = bchFormat(0);
    for (let i = 0; i <= 5; i++) setMod(8, i, (fmt >>> (14 - i)) & 1, true);
    setMod(8, 7, (fmt >>> 8) & 1, true);
    setMod(8, 8, (fmt >>> 7) & 1, true);
    setMod(7, 8, (fmt >>> 6) & 1, true);
    for (let i = 9; i < 15; i++) setMod(14 - i, 8, (fmt >>> (14 - i)) & 1, true);

    for (let i = 0; i < 7; i++) setMod(size - 1 - i, 8, (fmt >>> (14 - i)) & 1, true);
    for (let i = 7; i < 15; i++) setMod(8, size - 15 + i, (fmt >>> (14 - i)) & 1, true);

    return { version, size, matrix: grid };
  }

  function encodeToSvg(text, opts) {
    const { size, matrix, version } = encodeToMatrix(text);
    const margin = (opts && Number.isFinite(opts.margin) && opts.margin >= 0) ? opts.margin : 4;
    const dim = size + margin * 2;
    const paths = [];
    for (let r = 0; r < size; r++) {
      let c = 0;
      while (c < size) {
        if (!matrix[r][c]) { c++; continue; }
        let run = 1;
        while (c + run < size && matrix[r][c + run]) run++;
        paths.push(`M${c + margin},${r + margin}h${run}v1h-${run}z`);
        c += run;
      }
    }
    const px = (opts && Number.isFinite(opts.pixelSize) && opts.pixelSize > 0) ? opts.pixelSize : 220;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="Offline QR Code (v${version})"><rect width="${dim}" height="${dim}" fill="#ffffff"/><path d="${paths.join('')}" fill="#000000"/></svg>`;
  }

  root.FRC806QR = { encodeToMatrix, encodeToSvg };
})(typeof window !== 'undefined' ? window : globalThis);

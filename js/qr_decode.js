// Lightweight, zero-dependency pure-JS QR Code decoder for offline iOS Safari fallback.
// Supports Byte-mode QR codes (Versions 1-25, ECC Level L, Masks 0-7) with:
// - Full GF(256) Reed-Solomon error correction (Berlekamp-Massey + Chien + Forney)
// - Dual format-string reading (top-left & bottom-left/top-right)
// - Integral-image local adaptive thresholding
// - Geometric finder triple selection
// - Alignment-pattern refinement & 4-point perspective homography
(function (root) {
  'use strict';

  // Format: [ecPerBlock, blocksG1, dataPerBlockG1, blocksG2, dataPerBlockG2]
  const VERSION_EC_L = [
    null,
    [7, 1, 19, 0, 0], [10, 1, 34, 0, 0], [15, 1, 55, 0, 0], [20, 1, 80, 0, 0],
    [26, 1, 108, 0, 0], [18, 2, 68, 0, 0], [20, 2, 78, 0, 0], [24, 2, 97, 0, 0],
    [30, 2, 116, 0, 0], [18, 2, 68, 2, 69], [20, 4, 81, 0, 0], [24, 2, 92, 2, 93],
    [26, 4, 107, 0, 0], [30, 3, 115, 1, 116], [22, 5, 87, 1, 88], [24, 5, 98, 1, 99],
    [28, 1, 107, 5, 108], [30, 5, 120, 1, 121], [28, 3, 113, 4, 114], [28, 3, 107, 5, 108],
    [28, 4, 116, 4, 117], [28, 2, 111, 7, 112], [30, 4, 121, 5, 122], [30, 6, 117, 4, 118],
    [26, 8, 106, 4, 107]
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

  // --- GF(256) arithmetic (primitive poly 0x11d) ---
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
  function gfInv(a) {
    return a === 0 ? 0 : GF_EXP[255 - GF_LOG[a]];
  }
  function polyEval(poly, x) {
    let y = poly[0];
    for (let i = 1; i < poly.length; i++) y = gfMul(y, x) ^ poly[i];
    return y;
  }

  // --- Reed-Solomon decoder (high-degree first: msg = [c_{n-1}, ..., c_0]) ---
  function rsSyndromes(cw, ecLen) {
    const s = new Array(ecLen);
    let hasErr = false;
    for (let i = 0; i < ecLen; i++) {
      const v = polyEval(cw, GF_EXP[i]);
      s[i] = v;
      if (v !== 0) hasErr = true;
    }
    return { s, hasErr };
  }

  function rsCorrectBlock(codewords, ecLen) {
    const cw = codewords.slice();
    const n = cw.length;
    const dataLen = n - ecLen;
    if (dataLen <= 0 || n > 255) return null;

    const { s, hasErr } = rsSyndromes(cw, ecLen);
    if (!hasErr) return cw.slice(0, dataLen);

    // Berlekamp-Massey: C(x) = 1 + c1*x + ... + cL*x^L (low-degree first)
    let C = [1];
    let B = [1];
    let L = 0;
    let m = 1;
    let b = 1;
    for (let i = 0; i < ecLen; i++) {
      let d = s[i];
      for (let j = 1; j <= L; j++) {
        if (j < C.length && C[j] !== 0 && s[i - j] !== 0) {
          d ^= gfMul(C[j], s[i - j]);
        }
      }
      if (d === 0) {
        m++;
      } else {
        const T = C.slice();
        const coef = gfMul(d, gfInv(b));
        while (C.length < B.length + m) C.push(0);
        for (let j = 0; j < B.length; j++) {
          if (B[j] !== 0) C[j + m] ^= gfMul(coef, B[j]);
        }
        if (2 * L <= i) {
          L = i + 1 - L;
          B = T;
          b = d;
          m = 1;
        } else {
          m++;
        }
      }
    }

    if (L > Math.floor(ecLen / 2) || L === 0) return null;

    // Chien search: find indices k in [0..n-1] (power = k from LSB) where Lambda(alpha^{-k}) = 0
    const errIdx = []; // index into cw array (n - 1 - k)
    const errX = [];   // alpha^k
    for (let k = 0; k < n; k++) {
      const invX = k === 0 ? 1 : GF_EXP[255 - k];
      let sum = 0;
      let xp = 1;
      for (let j = 0; j <= L; j++) {
        if (j < C.length && C[j] !== 0) sum ^= gfMul(C[j], xp);
        xp = gfMul(xp, invX);
      }
      if (sum === 0) {
        errIdx.push(n - 1 - k);
        errX.push(GF_EXP[k]);
      }
    }
    if (errIdx.length !== L) return null;

    // Error evaluator Omega(x) = (S(x) * C(x)) mod x^ecLen (low-degree first)
    const omega = new Array(ecLen).fill(0);
    for (let i = 0; i < ecLen; i++) {
      for (let j = 0; j <= L && i + j < ecLen; j++) {
        if (j < C.length && s[i] !== 0 && C[j] !== 0) {
          omega[i + j] ^= gfMul(s[i], C[j]);
        }
      }
    }

    // Forney's formula (in char 2, formal derivative C'(x) keeps only odd-degree terms)
    for (let idx = 0; idx < L; idx++) {
      const x = errX[idx];
      const invX = gfInv(x);
      let num = 0;
      let xp = 1;
      for (let j = 0; j < ecLen; j++) {
        if (omega[j] !== 0) num ^= gfMul(omega[j], xp);
        xp = gfMul(xp, invX);
      }
      let den = 0;
      let xpOdd = 1;
      const invX2 = gfMul(invX, invX);
      for (let j = 1; j <= L; j += 2) {
        if (j < C.length && C[j] !== 0) den ^= gfMul(C[j], xpOdd);
        xpOdd = gfMul(xpOdd, invX2);
      }
      if (den === 0) return null;
      const mag = gfMul(x, gfMul(num, gfInv(den)));
      cw[errIdx[idx]] ^= mag;
    }

    // Re-verify all syndromes are zero
    if (rsSyndromes(cw, ecLen).hasErr) return null;
    return cw.slice(0, dataLen);
  }

  function maskBit(mask, r, c) {
    switch (mask) {
      case 0: return ((r + c) & 1) === 0;
      case 1: return (r & 1) === 0;
      case 2: return (c % 3) === 0;
      case 3: return ((r + c) % 3) === 0;
      case 4: return (((r >>> 1) + Math.floor(c / 3)) & 1) === 0;
      case 5: return (((r * c) & 1) + ((r * c) % 3)) === 0;
      case 6: return ((((r * c) & 1) + ((r * c) % 3)) & 1) === 0;
      case 7: return ((((r + c) & 1) + ((r * c) % 3)) & 1) === 0;
      default: return false;
    }
  }

  function buildFuncMap(size, version) {
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));
    const markRect = (r0, c0, h, w) => {
      for (let r = Math.max(0, r0); r < Math.min(size, r0 + h); r++) {
        for (let c = Math.max(0, c0); c < Math.min(size, c0 + w); c++) {
          isFunc[r][c] = 1;
        }
      }
    };
    markRect(0, 0, 9, 9);
    markRect(0, size - 8, 9, 8);
    markRect(size - 8, 0, 8, 9);
    for (let i = 8; i < size - 8; i++) {
      isFunc[6][i] = 1;
      isFunc[i][6] = 1;
    }
    const pos = ALIGN_POS[version] || [];
    for (let i = 0; i < pos.length; i++) {
      for (let j = 0; j < pos.length; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) continue;
        markRect(pos[i] - 2, pos[j] - 2, 5, 5);
      }
    }
    if (version >= 7) {
      markRect(size - 11, 0, 3, 6);
      markRect(0, size - 11, 6, 3);
    }
    return isFunc;
  }

  const BCH_FORMAT_TABLE = (() => {
    const poly = 0b10100110111;
    const xorMask = 0b101010000010010;
    const table = [];
    for (let ec = 0; ec < 4; ec++) {
      for (let mask = 0; mask < 8; mask++) {
        const data = (ec << 3) | mask;
        let rem = data << 10;
        for (let i = 14; i >= 10; i--) {
          if ((rem >>> i) & 1) rem ^= poly << (i - 10);
        }
        table.push({ cand: ((data << 10) | rem) ^ xorMask, ec, mask });
      }
    }
    return table;
  })();

  function bchFormatDecode(raw15) {
    let best = { dist: 99, ec: 1, mask: 0 };
    for (let k = 0; k < BCH_FORMAT_TABLE.length; k++) {
      const entry = BCH_FORMAT_TABLE[k];
      let diff = raw15 ^ entry.cand;
      let dist = 0;
      while (diff) { dist += diff & 1; diff >>>= 1; }
      if (dist < best.dist) best = { dist, ec: entry.ec, mask: entry.mask };
    }
    return best.dist <= 3 ? best : null;
  }

  function decodeMatrixWithMask(matrix, size, version, isFunc, mask) {
    const bytes = [];
    let curByte = 0;
    let bitCount = 0;

    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          const upward = ((right + 1) & 2) === 0;
          const r = upward ? (size - 1 - vert) : vert;
          if (!isFunc[r][c]) {
            let bit = matrix[r][c] ? 1 : 0;
            if (maskBit(mask, r, c)) bit ^= 1;
            curByte = (curByte << 1) | bit;
            bitCount++;
            if (bitCount === 8) {
              bytes.push(curByte);
              curByte = 0;
              bitCount = 0;
            }
          }
        }
      }
    }

    // De-interleave BOTH data blocks and EC blocks, then Reed-Solomon correct each block
    const spec = VERSION_EC_L[version];
    const [ecPerBlock, b1, d1, b2, d2] = spec;
    const totalBlocks = b1 + b2;
    const dataBlocks = Array.from({ length: totalBlocks }, () => []);
    const ecBlocks = Array.from({ length: totalBlocks }, () => []);
    let idx = 0;
    const maxDataLen = Math.max(d1, d2);
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < totalBlocks; b++) {
        const blockLen = b < b1 ? d1 : d2;
        if (i < blockLen && idx < bytes.length) {
          dataBlocks[b].push(bytes[idx++]);
        }
      }
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (let b = 0; b < totalBlocks; b++) {
        if (idx < bytes.length) {
          ecBlocks[b].push(bytes[idx++]);
        }
      }
    }

    const data = [];
    for (let b = 0; b < totalBlocks; b++) {
      const expectedDataLen = b < b1 ? d1 : d2;
      if (dataBlocks[b].length !== expectedDataLen || ecBlocks[b].length !== ecPerBlock) return null;
      const corrected = rsCorrectBlock(dataBlocks[b].concat(ecBlocks[b]), ecPerBlock);
      if (!corrected) return null;
      for (let i = 0; i < corrected.length; i++) data.push(corrected[i]);
    }

    // Read Byte-mode bitstream
    let bitPos = 0;
    const readBits = (n) => {
      let v = 0;
      for (let i = 0; i < n; i++) {
        const byteIdx = bitPos >>> 3;
        if (byteIdx >= data.length) return -1;
        const bit = (data[byteIdx] >>> (7 - (bitPos & 7))) & 1;
        v = (v << 1) | bit;
        bitPos++;
      }
      return v;
    };

    const mode = readBits(4);
    if (mode !== 0b0100) return null;
    const lenBits = version <= 9 ? 8 : 16;
    const len = readBits(lenBits);
    if (len < 0 || len > data.length) return null;

    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      const b = readBits(8);
      if (b < 0) return null;
      out[i] = b;
    }
    return out;
  }

  function decodeMatrix(matrix) {
    if (!Array.isArray(matrix)) return null;
    const size = matrix.length;
    if (size < 21 || (size - 17) % 4 !== 0) return null;
    for (let r = 0; r < size; r++) {
      if (!matrix[r] || matrix[r].length < size) return null;
    }
    const version = (size - 17) / 4;
    if (version < 1 || version >= VERSION_EC_L.length) return null;

    // Read both format strings (ISO/IEC 18004 MSB-first: bit 14 -> bit 0) and try all valid EC-L candidates
    let fmtA = 0;
    for (let i = 0; i <= 5; i++) fmtA |= (matrix[8][i] ? 1 : 0) << (14 - i);
    fmtA |= (matrix[8][7] ? 1 : 0) << 8;
    fmtA |= (matrix[8][8] ? 1 : 0) << 7;
    fmtA |= (matrix[7][8] ? 1 : 0) << 6;
    for (let i = 9; i < 15; i++) fmtA |= (matrix[14 - i][8] ? 1 : 0) << (14 - i);

    let fmtB = 0;
    for (let i = 0; i < 7; i++) fmtB |= (matrix[size - 1 - i][8] ? 1 : 0) << (14 - i);
    for (let i = 7; i < 15; i++) fmtB |= (matrix[8][size - 15 + i] ? 1 : 0) << (14 - i);

    const fmtCandidates = [bchFormatDecode(fmtA), bchFormatDecode(fmtB)]
      .filter(d => d && d.ec === 1)
      .sort((a, b) => a.dist - b.dist);
    if (!fmtCandidates.length) return null;

    const isFunc = buildFuncMap(size, version);
    const seenMasks = new Set();
    let out = null;
    for (let i = 0; i < fmtCandidates.length; i++) {
      const m = fmtCandidates[i].mask;
      if (seenMasks.has(m)) continue;
      seenMasks.add(m);
      out = decodeMatrixWithMask(matrix, size, version, isFunc, m);
      if (out !== null) break;
    }
    if (out === null) return null;

    try {
      if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(out);
    } catch (_) {}
    let s = '';
    for (let i = 0; i < out.length; i++) s += String.fromCharCode(out[i]);
    return s;
  }

  function checkRatio11311(counts) {
    let total = 0;
    for (let i = 0; i < 5; i++) {
      if (counts[i] === 0) return false;
      total += counts[i];
    }
    if (total < 7) return false;
    const mod = total / 7;
    const tol = mod * 0.65;
    return (
      Math.abs(counts[0] - mod) < tol &&
      Math.abs(counts[1] - mod) < tol &&
      Math.abs(counts[2] - 3 * mod) < tol * 1.5 &&
      Math.abs(counts[3] - mod) < tol &&
      Math.abs(counts[4] - mod) < tol
    );
  }

  let _grayBuf = new Uint8Array(0);
  let _intBuf = new Uint32Array(0);
  let _binBuf = new Uint8Array(0);

  function binarize(data, w, h) {
    const len = w * h;
    const stride = w + 1;
    const intLen = stride * (h + 1);
    if (_grayBuf.length < len) _grayBuf = new Uint8Array(len);
    if (_intBuf.length < intLen) _intBuf = new Uint32Array(intLen);
    if (_binBuf.length < len) _binBuf = new Uint8Array(len);
    const gray = _grayBuf;
    const integral = _intBuf;
    const bin = _binBuf;
    integral.fill(0, 0, stride);
    for (let y = 0; y < h; y++) {
      let rowSum = 0;
      const yOff = y * w;
      const iOff = (y + 1) * stride;
      const pOff = y * stride;
      integral[iOff] = 0;
      for (let x = 0; x < w; x++) {
        const p = (yOff + x) * 4;
        const g = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >>> 8;
        gray[yOff + x] = g;
        rowSum += g;
        integral[iOff + x + 1] = integral[pOff + x + 1] + rowSum;
      }
    }
    const radius = Math.max(8, Math.floor(Math.min(w, h) / 16));
    for (let y = 0; y < h; y++) {
      const y0 = y > radius ? y - radius : 0;
      const y1 = (y + radius < h) ? (y + radius) : (h - 1);
      const yCount = y1 - y0 + 1;
      const r0 = y0 * stride;
      const r1 = (y1 + 1) * stride;
      const yOff = y * w;
      for (let x = 0; x < w; x++) {
        const x0 = x > radius ? x - radius : 0;
        const x1 = (x + radius < w) ? (x + radius) : (w - 1);
        const count = (x1 - x0 + 1) * yCount;
        const sum = integral[r1 + x1 + 1] - integral[r0 + x1 + 1] - integral[r1 + x0] + integral[r0 + x0];
        const g = gray[yOff + x];
        bin[yOff + x] = (g < 40 || g * count * 10 < sum * 9) ? 1 : 0;
      }
    }
    return bin;
  }

  function binarizeOtsu(gray, n) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < n; i++) hist[gray[i]]++;
    let sum = 0;
    for (let t = 0; t < 256; t++) sum += t * hist[t];
    let sumB = 0;
    let wB = 0;
    let maxVar = -1;
    let thresh = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (wB === 0) continue;
      const wF = n - wB;
      if (wF === 0) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > maxVar) {
        maxVar = between;
        thresh = t;
      }
    }
    const bin = new Uint8Array(n);
    for (let i = 0; i < n; i++) bin[i] = gray[i] <= thresh ? 1 : 0;
    return bin;
  }

  function verifyVertical(bin, w, h, cx, cy, maxMod) {
    let y = cy;
    let c2 = 0, c1 = 0, c0 = 0, c3 = 0, c4 = 0;
    while (y >= 0 && bin[y * w + cx] === 1) { c2++; y--; }
    while (y >= 0 && bin[y * w + cx] !== 1) { c1++; y--; }
    while (y >= 0 && bin[y * w + cx] === 1) { c0++; y--; }
    const topEnd = y + 1;
    y = cy + 1;
    while (y < h && bin[y * w + cx] === 1) { c2++; y++; }
    while (y < h && bin[y * w + cx] !== 1) { c3++; y++; }
    while (y < h && bin[y * w + cx] === 1) { c4++; y++; }
    const botEnd = y;
    const counts = [c0, c1, c2, c3, c4];
    if (!checkRatio11311(counts)) return null;
    const total = c0 + c1 + c2 + c3 + c4;
    if (total / 7 > maxMod * 2 || total / 7 < maxMod * 0.5) return null;
    return { y: (topEnd + botEnd - 1) / 2, mod: total / 7 };
  }

  function orderFinders(pts) {
    const d01 = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    const d12 = Math.hypot(pts[1].x - pts[2].x, pts[1].y - pts[2].y);
    const d02 = Math.hypot(pts[0].x - pts[2].x, pts[0].y - pts[2].y);
    let tl, a, b;
    if (d01 >= d12 && d01 >= d02) { tl = pts[2]; a = pts[0]; b = pts[1]; }
    else if (d12 >= d01 && d12 >= d02) { tl = pts[0]; a = pts[1]; b = pts[2]; }
    else { tl = pts[1]; a = pts[0]; b = pts[2]; }
    const cross = (a.x - tl.x) * (b.y - tl.y) - (a.y - tl.y) * (b.x - tl.x);
    return cross > 0 ? { tl, tr: a, bl: b } : { tl, tr: b, bl: a };
  }

  function recordFinderCandidate(centers, bin, w, h, counts, xEnd, y) {
    if (!checkRatio11311(counts)) return;
    const total = counts[0] + counts[1] + counts[2] + counts[3] + counts[4];
    const cxF = xEnd - counts[4] - counts[3] - counts[2] / 2 - 0.5;
    const cxInt = Math.max(0, Math.min(w - 1, Math.round(cxF)));
    const v = verifyVertical(bin, w, h, cxInt, y, total / 7);
    if (!v) return;
    const mod = (total / 7 + v.mod) / 2;
    for (let i = 0; i < centers.length; i++) {
      const pt = centers[i];
      if (Math.abs(pt.x - cxF) < mod * 3 && Math.abs(pt.y - v.y) < mod * 3) {
        pt.x = (pt.x * pt.n + cxF) / (pt.n + 1);
        pt.y = (pt.y * pt.n + v.y) / (pt.n + 1);
        pt.mod = (pt.mod * pt.n + mod) / (pt.n + 1);
        pt.n++;
        return;
      }
    }
    centers.push({ x: cxF, y: v.y, mod, n: 1 });
  }

  function findFinders(bin, w, h) {
    const centers = [];
    const step = Math.max(1, Math.floor(h / 200));
    for (let y = 0; y < h; y += step) {
      const counts = [0, 0, 0, 0, 0];
      let state = 0;
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        const dark = bin[rowOff + x] === 1;
        if (dark) {
          if ((state & 1) === 1) state++;
          counts[state]++;
        } else {
          if ((state & 1) === 0) {
            if (state === 4) {
              recordFinderCandidate(centers, bin, w, h, counts, x, y);
              counts[0] = counts[2]; counts[1] = counts[3]; counts[2] = counts[4];
              counts[3] = 1; counts[4] = 0; state = 3;
            } else {
              counts[++state]++;
            }
          } else {
            counts[state]++;
          }
        }
      }
      if (state === 4) {
        recordFinderCandidate(centers, bin, w, h, counts, w, y);
      }
    }
    centers.sort((a, b) => b.n - a.n);
    const cands = centers.slice(0, 12);
    if (cands.length < 3) return cands;

    let bestTriple = null;
    let bestScore = -1;
    for (let i = 0; i < cands.length; i++) {
      for (let j = i + 1; j < cands.length; j++) {
        for (let k = j + 1; k < cands.length; k++) {
          const a = cands[i], b = cands[j], c = cands[k];
          const maxMod = Math.max(a.mod, b.mod, c.mod);
          const minMod = Math.min(a.mod, b.mod, c.mod);
          if (maxMod / Math.max(0.01, minMod) > 1.8) continue;
          const { tl, tr, bl } = orderFinders([a, b, c]);
          const dX = Math.hypot(tr.x - tl.x, tr.y - tl.y);
          const dY = Math.hypot(bl.x - tl.x, bl.y - tl.y);
          const dDiag = Math.hypot(tr.x - bl.x, tr.y - bl.y);
          if (dX < 10 || dY < 10 || dDiag < 10) continue;
          if (Math.abs(dX - dY) / Math.max(dX, dY) >= 0.35) continue;
          if (Math.abs(dDiag - Math.hypot(dX, dY)) / dDiag >= 0.25) continue;
          const score = a.n + b.n + c.n;
          if (score > bestScore) {
            bestScore = score;
            bestTriple = [a, b, c];
          }
        }
      }
    }
    return bestTriple || cands.slice(0, Math.min(2, cands.length));
  }

  function findAlignmentPattern(bin, w, h, estX, estY, mod) {
    const rSearch = Math.max(6, Math.round(mod * 4));
    const xMin = Math.max(2, Math.floor(estX - rSearch));
    const xMax = Math.min(w - 3, Math.ceil(estX + rSearch));
    const yMin = Math.max(2, Math.floor(estY - rSearch));
    const yMax = Math.min(h - 3, Math.ceil(estY + rSearch));
    const maxRun = mod * 2.2;
    const maxDiff = mod * 1.1;

    let best = null;
    let bestDistSq = Infinity;
    for (let y = yMin; y <= yMax; y++) {
      const rowOff = y * w;
      for (let x = xMin; x <= xMax; x++) {
        if (bin[rowOff + x] !== 1) continue;
        // Horizontal 1-1-1 run (dark-light-dark-light-dark)
        let lx = x - 1;
        while (lx >= 0 && bin[rowOff + lx] === 1) lx--;
        const hNegDark = lx + 1;
        let hc0 = 0;
        while (lx >= 0 && bin[rowOff + lx] !== 1) { hc0++; lx--; }
        let hNegOuter = 0;
        while (lx >= 0 && bin[rowOff + lx] === 1) { hNegOuter++; lx--; }
        let rx = x + 1;
        while (rx < w && bin[rowOff + rx] === 1) rx++;
        const hPosDark = rx - 1;
        let hc2 = 0;
        while (rx < w && bin[rowOff + rx] !== 1) { hc2++; rx++; }
        let hPosOuter = 0;
        while (rx < w && bin[rowOff + rx] === 1) { hPosOuter++; rx++; }
        const hCenter = (hNegDark + hPosDark) / 2;
        const hc1 = hPosDark - hNegDark + 1;
        // Skip ahead past this dark run so it isn't re-scanned
        x = hPosDark;
        if (!hc0 || !hc2 || !hNegOuter || !hPosOuter) continue;
        if (hc1 > maxRun || hc0 > maxRun || hc2 > maxRun) continue;
        if (Math.abs(hc0 - hc1) > maxDiff || Math.abs(hc2 - hc1) > maxDiff) continue;

        // Vertical 1-1-1 run at horizontal center
        const cx = Math.max(0, Math.min(w - 1, Math.round(hCenter)));
        if (bin[y * w + cx] !== 1) continue;
        let uy = y - 1;
        while (uy >= 0 && bin[uy * w + cx] === 1) uy--;
        const vNegDark = uy + 1;
        let vc0 = 0;
        while (uy >= 0 && bin[uy * w + cx] !== 1) { vc0++; uy--; }
        let vNegOuter = 0;
        while (uy >= 0 && bin[uy * w + cx] === 1) { vNegOuter++; uy--; }
        let dy = y + 1;
        while (dy < h && bin[dy * w + cx] === 1) dy++;
        const vPosDark = dy - 1;
        let vc2 = 0;
        while (dy < h && bin[dy * w + cx] !== 1) { vc2++; dy++; }
        let vPosOuter = 0;
        while (dy < h && bin[dy * w + cx] === 1) { vPosOuter++; dy++; }
        if (!vc0 || !vc2 || !vNegOuter || !vPosOuter) continue;
        const vc1 = vPosDark - vNegDark + 1;
        if (vc1 > maxRun || vc0 > maxRun || vc2 > maxRun) continue;
        if (Math.abs(vc0 - vc1) > maxDiff || Math.abs(vc2 - vc1) > maxDiff) continue;

        const vCenter = (vNegDark + vPosDark) / 2;
        const dxEst = hCenter - estX;
        const dyEst = vCenter - estY;
        const distSq = dxEst * dxEst + dyEst * dyEst;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          best = { x: hCenter, y: vCenter };
        }
      }
    }
    return best;
  }

  // Solve 8x8 linear system for 3x3 projective homography mapping srcPts -> dstPts
  function computeHomography(srcPts, dstPts) {
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const [sx, sy] = srcPts[i];
      const [dx, dy] = dstPts[i];
      A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
      b.push(dx);
      A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
      b.push(dy);
    }
    const n = 8;
    for (let col = 0; col < n; col++) {
      let pivot = col;
      let maxVal = Math.abs(A[col][col]);
      for (let r = col + 1; r < n; r++) {
        const v = Math.abs(A[r][col]);
        if (v > maxVal) { maxVal = v; pivot = r; }
      }
      if (maxVal < 1e-10) return null;
      if (pivot !== col) {
        [A[col], A[pivot]] = [A[pivot], A[col]];
        [b[col], b[pivot]] = [b[pivot], b[col]];
      }
      const div = A[col][col];
      for (let c = col; c < n; c++) A[col][c] /= div;
      b[col] /= div;
      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const factor = A[r][col];
        for (let c = col; c < n; c++) A[r][c] -= factor * A[col][c];
        b[r] -= factor * b[col];
      }
    }
    return [b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], 1];
  }

  function sampleWithHomography(bin, w, h, s, H) {
    const matrix = Array.from({ length: s }, () => new Uint8Array(s));
    for (let r = 0; r < s; r++) {
      const sy = r + 0.5;
      for (let c = 0; c < s; c++) {
        const sx = c + 0.5;
        const denom = H[6] * sx + H[7] * sy + H[8];
        if (Math.abs(denom) < 1e-9) continue;
        const px = Math.round((H[0] * sx + H[1] * sy + H[2]) / denom);
        const py = Math.round((H[3] * sx + H[4] * sy + H[5]) / denom);
        if (px >= 0 && py >= 0 && px < w && py < h) {
          matrix[r][c] = bin[py * w + px];
        }
      }
    }
    return matrix;
  }

  function decodeImageDataDetailed(imageData) {
    if (!imageData || !imageData.data || !imageData.width || !imageData.height) return { text: null, finders: 0 };
    const w = imageData.width;
    const h = imageData.height;
    if (w <= 0 || h <= 0 || imageData.data.length < w * h * 4) return { text: null, finders: 0 };
    let bin = binarize(imageData.data, w, h);
    let finders = findFinders(bin, w, h);
    if (finders.length < 3 && _grayBuf) {
      const otsuBin = binarizeOtsu(_grayBuf, w * h);
      const otsuFinders = findFinders(otsuBin, w, h);
      if (otsuFinders.length >= 3) {
        bin = otsuBin;
        finders = otsuFinders;
      }
    }
    if (finders.length < 3) return { text: null, finders: finders.length };
    const { tl, tr, bl } = orderFinders(finders);
    const rawAvgMod = (tl.mod + tr.mod + bl.mod) / 3;
    const distX = Math.hypot(tr.x - tl.x, tr.y - tl.y);
    const distY = Math.hypot(bl.x - tl.x, bl.y - tl.y);
    const cosA = distX > 0 ? Math.abs(tr.x - tl.x) / distX : 1;
    const sinA = distX > 0 ? Math.abs(tr.y - tl.y) / distX : 0;
    const angleScale = Math.max(0.7071, Math.max(cosA, sinA));
    const avgMod = rawAvgMod * angleScale;
    const rawDim = Math.round(((distX + distY) / 2) / avgMod) + 7;
    let size = Math.round((rawDim - 17) / 4) * 4 + 17;
    size = Math.max(21, Math.min(117, size));

    // Try estimated size and neighboring versions +/- 1
    for (const delta of [0, -4, 4]) {
      const s = size + delta;
      if (s < 21 || s > 117) continue;
      const version = (s - 17) / 4;
      const denom = s - 7;
      const ux = (tr.x - tl.x) / denom, uy = (tr.y - tl.y) / denom;
      const vx = (bl.x - tl.x) / denom, vy = (bl.y - tl.y) / denom;

      // Try 4-point homography via bottom-right alignment pattern for V2+
      if (version >= 2) {
        const brEstX = tr.x + bl.x - tl.x - (3 * ux + 3 * vx);
        const brEstY = tr.y + bl.y - tl.y - (3 * uy + 3 * vy);
        const brAlign = findAlignmentPattern(bin, w, h, brEstX, brEstY, avgMod);
        if (brAlign) {
          const H = computeHomography(
            [[3.5, 3.5], [s - 3.5, 3.5], [3.5, s - 3.5], [s - 6.5, s - 6.5]],
            [[tl.x, tl.y], [tr.x, tr.y], [bl.x, bl.y], [brAlign.x, brAlign.y]]
          );
          if (H) {
            const matH = sampleWithHomography(bin, w, h, s, H);
            const decH = decodeMatrix(matH);
            if (decH !== null) return { text: decH, finders: finders.length };
          }
        }
      }

      // Affine fallback
      const matrix = Array.from({ length: s }, () => new Uint8Array(s));
      for (let r = 0; r < s; r++) {
        for (let c = 0; c < s; c++) {
          const sx = Math.round(tl.x + (c - 3) * ux + (r - 3) * vx);
          const sy = Math.round(tl.y + (c - 3) * uy + (r - 3) * vy);
          if (sx >= 0 && sy >= 0 && sx < w && sy < h) {
            matrix[r][c] = bin[sy * w + sx];
          }
        }
      }
      const decoded = decodeMatrix(matrix);
      if (decoded !== null) return { text: decoded, finders: finders.length };
    }
    return { text: null, finders: finders.length };
  }

  function decodeImageData(imageData) {
    return decodeImageDataDetailed(imageData).text;
  }

  root.FRC806QRDecode = { decodeMatrix, decodeImageData, decodeImageDataDetailed };
})(typeof window !== 'undefined' ? window : globalThis);

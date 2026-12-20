// Lightweight, zero-dependency pure-JS QR Code decoder for offline iOS Safari fallback.
// Supports Byte-mode QR codes (Versions 1-20, Masks 0-7).
// For best results on Safari, hold the QR code steady and flat in the frame.
(function (root) {
  'use strict';

  // Data codewords & block structure for ECC Level L (matches qr_code.js)
  // Format: [ecPerBlock, blocksG1, dataPerBlockG1, blocksG2, dataPerBlockG2]
  const VERSION_EC_L = [
    null,
    [7, 1, 19, 0, 0], [10, 1, 34, 0, 0], [15, 1, 55, 0, 0], [20, 1, 80, 0, 0],
    [26, 1, 108, 0, 0], [18, 2, 68, 0, 0], [20, 2, 78, 0, 0], [24, 2, 97, 0, 0],
    [30, 2, 116, 0, 0], [18, 2, 68, 2, 69], [20, 4, 81, 0, 0], [24, 2, 92, 2, 93],
    [26, 4, 107, 0, 0], [30, 3, 115, 1, 116], [22, 5, 87, 1, 88], [24, 5, 98, 1, 99],
    [28, 1, 107, 5, 108], [30, 5, 120, 1, 121], [28, 3, 113, 4, 114], [28, 3, 107, 5, 108]
  ];

  const ALIGN_POS = [
    null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
    [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66],
    [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78],
    [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90]
  ];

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

  function bchFormatDecode(raw15) {
    // Compare against all 32 valid ECC-L/M/Q/H x Mask 0-7 format strings using Hamming distance
    let best = { dist: 99, ec: 1, mask: 0 };
    const poly = 0b10100110111;
    const xorMask = 0b101010000010010;
    for (let ec = 0; ec < 4; ec++) {
      for (let mask = 0; mask < 8; mask++) {
        const data = (ec << 3) | mask;
        let rem = data << 10;
        for (let i = 14; i >= 10; i--) {
          if ((rem >>> i) & 1) rem ^= poly << (i - 10);
        }
        const cand = ((data << 10) | rem) ^ xorMask;
        let diff = raw15 ^ cand;
        let dist = 0;
        while (diff) { dist += diff & 1; diff >>>= 1; }
        if (dist < best.dist) best = { dist, ec, mask };
      }
    }
    return best.dist <= 3 ? best : null;
  }

  function decodeMatrix(matrix) {
    const size = matrix.length;
    if (size < 21 || (size - 17) % 4 !== 0) return null;
    const version = (size - 17) / 4;
    if (version < 1 || version >= VERSION_EC_L.length) return null;

    // Read format bits around top-left finder
    let fmtBits = 0;
    for (let i = 0; i <= 5; i++) fmtBits |= (matrix[8][i] ? 1 : 0) << i;
    fmtBits |= (matrix[8][7] ? 1 : 0) << 6;
    fmtBits |= (matrix[8][8] ? 1 : 0) << 7;
    fmtBits |= (matrix[7][8] ? 1 : 0) << 8;
    for (let i = 9; i < 15; i++) fmtBits |= (matrix[14 - i][8] ? 1 : 0) << i;

    const fmt = bchFormatDecode(fmtBits);
    if (!fmt) return null;

    const isFunc = buildFuncMap(size, version);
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
            if (maskBit(fmt.mask, r, c)) bit ^= 1;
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

    // De-interleave data codewords (ECC Level L structure)
    const spec = VERSION_EC_L[version];
    const [, b1, d1, b2, d2] = spec;
    const totalBlocks = b1 + b2;
    const blocks = Array.from({ length: totalBlocks }, () => []);
    let idx = 0;
    const maxDataLen = Math.max(d1, d2);
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < totalBlocks; b++) {
        const blockLen = b < b1 ? d1 : d2;
        if (i < blockLen && idx < bytes.length) {
          blocks[b].push(bytes[idx++]);
        }
      }
    }
    const data = [];
    for (let b = 0; b < totalBlocks; b++) {
      for (let i = 0; i < blocks[b].length; i++) data.push(blocks[b][i]);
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
    if (mode !== 0b0100) return null; // Byte mode only
    const lenBits = version <= 9 ? 8 : 16;
    const len = readBits(lenBits);
    if (len < 0 || len > data.length) return null;

    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      const b = readBits(8);
      if (b < 0) return null;
      out[i] = b;
    }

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

  function binarize(data, w, h) {
    const len = w * h;
    const gray = new Uint8Array(len);
    const integral = new Uint32Array((w + 1) * (h + 1));
    const stride = w + 1;
    for (let y = 0; y < h; y++) {
      let rowSum = 0;
      const yOff = y * w;
      const iOff = (y + 1) * stride;
      const pOff = y * stride;
      for (let x = 0; x < w; x++) {
        const p = (yOff + x) * 4;
        const g = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >>> 8;
        gray[yOff + x] = g;
        rowSum += g;
        integral[iOff + x + 1] = integral[pOff + x + 1] + rowSum;
      }
    }
    const radius = Math.max(8, Math.floor(Math.min(w, h) / 16));
    const bin = new Uint8Array(len);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(h - 1, y + radius);
      const r0 = y0 * stride;
      const r1 = (y1 + 1) * stride;
      const yOff = y * w;
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - radius);
        const x1 = Math.min(w - 1, x + radius);
        const count = (x1 - x0 + 1) * (y1 - y0 + 1);
        const sum = integral[r1 + x1 + 1] - integral[r0 + x1 + 1] - integral[r1 + x0] + integral[r0 + x0];
        const mean = sum / count;
        bin[yOff + x] = gray[yOff + x] < mean * 0.9 ? 1 : 0;
      }
    }
    return bin;
  }

  function verifyVertical(bin, w, h, cx, cy, maxMod) {
    const isDark = (x, y) => bin[y * w + x] === 1;
    let y = cy;
    let c2 = 0, c1 = 0, c0 = 0, c3 = 0, c4 = 0;
    while (y >= 0 && isDark(cx, y)) { c2++; y--; }
    while (y >= 0 && !isDark(cx, y)) { c1++; y--; }
    while (y >= 0 && isDark(cx, y)) { c0++; y--; }
    const topEnd = y + 1;
    y = cy + 1;
    while (y < h && isDark(cx, y)) { c2++; y++; }
    while (y < h && !isDark(cx, y)) { c3++; y++; }
    while (y < h && isDark(cx, y)) { c4++; y++; }
    const botEnd = y;
    const counts = [c0, c1, c2, c3, c4];
    if (!checkRatio11311(counts)) return null;
    const total = c0 + c1 + c2 + c3 + c4;
    if (total / 7 > maxMod * 2) return null;
    return { y: (topEnd + botEnd) / 2, mod: total / 7 };
  }

  function findFinders(bin, w, h) {
    const centers = [];
    const step = Math.max(1, Math.floor(h / 180));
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
              if (checkRatio11311(counts)) {
                const total = counts[0] + counts[1] + counts[2] + counts[3] + counts[4];
                const cx = Math.floor(x - counts[4] - counts[3] - counts[2] / 2);
                const v = verifyVertical(bin, w, h, cx, y, total / 7);
                if (v) {
                  const mod = (total / 7 + v.mod) / 2;
                  let merged = false;
                  for (const pt of centers) {
                    if (Math.abs(pt.x - cx) < mod * 3 && Math.abs(pt.y - v.y) < mod * 3) {
                      pt.x = (pt.x * pt.n + cx) / (pt.n + 1);
                      pt.y = (pt.y * pt.n + v.y) / (pt.n + 1);
                      pt.mod = (pt.mod * pt.n + mod) / (pt.n + 1);
                      pt.n++;
                      merged = true;
                      break;
                    }
                  }
                  if (!merged) centers.push({ x: cx, y: v.y, mod, n: 1 });
                }
              }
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
    }
    centers.sort((a, b) => b.n - a.n);
    return centers.slice(0, 3);
  }

  function orderFinders(pts) {
    // Pair with longest distance = top-right <-> bottom-left
    const d01 = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    const d12 = Math.hypot(pts[1].x - pts[2].x, pts[1].y - pts[2].y);
    const d02 = Math.hypot(pts[0].x - pts[2].x, pts[0].y - pts[2].y);
    let tl, a, b;
    if (d01 >= d12 && d01 >= d02) { tl = pts[2]; a = pts[0]; b = pts[1]; }
    else if (d12 >= d01 && d12 >= d02) { tl = pts[0]; a = pts[1]; b = pts[2]; }
    else { tl = pts[1]; a = pts[0]; b = pts[2]; }
    // Cross product determines which is top-right vs bottom-left
    const cross = (a.x - tl.x) * (b.y - tl.y) - (a.y - tl.y) * (b.x - tl.x);
    return cross > 0 ? { tl, tr: a, bl: b } : { tl, tr: b, bl: a };
  }

  function decodeImageDataDetailed(imageData) {
    if (!imageData || !imageData.data || !imageData.width || !imageData.height) return { text: null, finders: 0 };
    const w = imageData.width;
    const h = imageData.height;
    const bin = binarize(imageData.data, w, h);
    const finders = findFinders(bin, w, h);
    if (finders.length < 3) return { text: null, finders: finders.length };
    const { tl, tr, bl } = orderFinders(finders);
    const avgMod = (tl.mod + tr.mod + bl.mod) / 3;
    const distX = Math.hypot(tr.x - tl.x, tr.y - tl.y);
    const distY = Math.hypot(bl.x - tl.x, bl.y - tl.y);
    const rawDim = Math.round(((distX + distY) / 2) / avgMod) + 7;
    let size = Math.round((rawDim - 17) / 4) * 4 + 17;
    size = Math.max(21, Math.min(97, size));

    // Try estimated size and neighboring versions +/- 1
    for (const delta of [0, -4, 4]) {
      const s = size + delta;
      if (s < 21 || s > 97) continue;
      const denom = s - 7;
      const ux = (tr.x - tl.x) / denom, uy = (tr.y - tl.y) / denom;
      const vx = (bl.x - tl.x) / denom, vy = (bl.y - tl.y) / denom;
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
      if (decoded) return { text: decoded, finders: finders.length };
    }
    return { text: null, finders: finders.length };
  }

  function decodeImageData(imageData) {
    return decodeImageDataDetailed(imageData).text;
  }

  root.FRC806QRDecode = { decodeMatrix, decodeImageData, decodeImageDataDetailed };
})(typeof window !== 'undefined' ? window : globalThis);

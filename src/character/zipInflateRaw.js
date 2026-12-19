// =========================================================================
// ZERO-DEPENDENCY PURE-JS RFC 1951 RAW DEFLATE DECOMPRESSOR
// Fallback for WebViews/VMs where DecompressionStream('deflate-raw') is absent
// =========================================================================

const LEN_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31,
  35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258,
];
const LEN_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2,
  3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193,
  257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6,
  7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
];
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

function buildHuffTree(lengths) {
  let maxBits = 0;
  for (let i = 0; i < lengths.length; i++) if (lengths[i] > maxBits) maxBits = lengths[i];
  const counts = new Int32Array(maxBits + 1);
  for (let i = 0; i < lengths.length; i++) if (lengths[i] > 0) counts[lengths[i]]++;
  const offsets = new Int32Array(maxBits + 1);
  let total = 0;
  for (let b = 1; b <= maxBits; b++) {
    offsets[b] = total;
    total += counts[b];
  }
  const symbols = new Uint16Array(total);
  for (let s = 0; s < lengths.length; s++) {
    const len = lengths[s];
    if (len > 0) symbols[offsets[len]++] = s;
  }
  return { counts, symbols, maxBits };
}

function buildFixedTrees() {
  const litLen = new Uint8Array(288);
  litLen.fill(8, 0, 144);
  litLen.fill(9, 144, 256);
  litLen.fill(7, 256, 280);
  litLen.fill(8, 280, 288);
  const distLen = new Uint8Array(32).fill(5);
  return { litTree: buildHuffTree(litLen), distTree: buildHuffTree(distLen) };
}

const FIXED_HUFF = buildFixedTrees();

export function inflateRawPure(srcBytes) {
  const src = srcBytes instanceof Uint8Array ? srcBytes : new Uint8Array(srcBytes);
  let bytePos = 0;
  let bitBuf = 0;
  let bitCnt = 0;

  let out = new Uint8Array(Math.max(256, src.length * 2));
  let outPos = 0;

  const ensureOut = (extra) => {
    if (outPos + extra <= out.length) return;
    let nextLen = out.length;
    while (nextLen < outPos + extra) nextLen *= 2;
    const next = new Uint8Array(nextLen);
    next.set(out.subarray(0, outPos));
    out = next;
  };

  const readBits = (n) => {
    while (bitCnt < n) {
      if (bytePos >= src.length) throw new Error('Truncated DEFLATE stream');
      bitBuf |= src[bytePos++] << bitCnt;
      bitCnt += 8;
    }
    const val = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n;
    bitCnt -= n;
    return val;
  };

  const decodeSym = (tree) => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len <= tree.maxBits; len++) {
      code |= readBits(1);
      const count = tree.counts[len];
      if (code - count < first) return tree.symbols[index + (code - first)];
      index += count;
      first = (first + count) << 1;
      code <<= 1;
    }
    throw new Error('Invalid Huffman code in DEFLATE stream');
  };

  let isFinal = 0;
  while (!isFinal) {
    isFinal = readBits(1);
    const btype = readBits(2);
    if (btype === 0) {
      bitBuf = 0;
      bitCnt = 0;
      if (bytePos + 4 > src.length) throw new Error('Truncated stored DEFLATE block');
      const len = src[bytePos] | (src[bytePos + 1] << 8);
      const nlen = src[bytePos + 2] | (src[bytePos + 3] << 8);
      bytePos += 4;
      if ((len ^ 0xffff) !== nlen || bytePos + len > src.length) {
        throw new Error('Corrupt stored DEFLATE block');
      }
      ensureOut(len);
      out.set(src.subarray(bytePos, bytePos + len), outPos);
      bytePos += len;
      outPos += len;
    } else if (btype === 1 || btype === 2) {
      let litTree;
      let distTree;
      if (btype === 1) {
        litTree = FIXED_HUFF.litTree;
        distTree = FIXED_HUFF.distTree;
      } else {
        const hlit = readBits(5) + 257;
        const hdist = readBits(5) + 1;
        const hclen = readBits(4) + 4;
        const clLens = new Uint8Array(19);
        for (let i = 0; i < hclen; i++) clLens[CL_ORDER[i]] = readBits(3);
        const clTree = buildHuffTree(clLens);
        const allLens = new Uint8Array(hlit + hdist);
        let idx = 0;
        while (idx < allLens.length) {
          const sym = decodeSym(clTree);
          if (sym < 16) {
            allLens[idx++] = sym;
          } else if (sym === 16) {
            const rep = readBits(2) + 3;
            const prev = idx > 0 ? allLens[idx - 1] : 0;
            for (let r = 0; r < rep && idx < allLens.length; r++) allLens[idx++] = prev;
          } else if (sym === 17) {
            const rep = readBits(3) + 3;
            for (let r = 0; r < rep && idx < allLens.length; r++) allLens[idx++] = 0;
          } else {
            const rep = readBits(7) + 11;
            for (let r = 0; r < rep && idx < allLens.length; r++) allLens[idx++] = 0;
          }
        }
        litTree = buildHuffTree(allLens.subarray(0, hlit));
        distTree = buildHuffTree(allLens.subarray(hlit));
      }

      while (true) {
        const sym = decodeSym(litTree);
        if (sym < 256) {
          ensureOut(1);
          out[outPos++] = sym;
        } else if (sym === 256) {
          break;
        } else {
          const lenIdx = sym - 257;
          const length = LEN_BASE[lenIdx] + readBits(LEN_EXTRA[lenIdx]);
          const distSym = decodeSym(distTree);
          const dist = DIST_BASE[distSym] + readBits(DIST_EXTRA[distSym]);
          if (dist > outPos) throw new Error('Invalid DEFLATE back-reference distance');
          ensureOut(length);
          for (let k = 0; k < length; k++) {
            out[outPos] = out[outPos - dist];
            outPos++;
          }
        }
      }
    } else {
      throw new Error(`Invalid DEFLATE block type: ${btype}`);
    }
  }
  return out.subarray(0, outPos);
}

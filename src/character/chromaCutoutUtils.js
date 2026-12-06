// =========================================================================
// CHROMA-KEY QUARTILE ESTIMATION, PRE-TRANSPARENCY & CONNECTED-ISLAND POCKETS
// Zero-dependency pure pixel-buffer helpers for processPortraitCutout()
// =========================================================================

function percentileSorted(sortedArr, q) {
  if (!sortedArr || sortedArr.length === 0) return 0;
  const idx = Math.min(sortedArr.length - 1, Math.max(0, Math.floor((sortedArr.length - 1) * q)));
  return sortedArr[idx];
}

function medianNumber(arr) {
  if (!arr || arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  return percentileSorted(sorted, 0.5);
}

/**
 * Checks outer 2px border strips and 4x4 corners for meaningful existing alpha.
 * When >= 5% of border or corner pixels are already transparent, preserves alpha cleanly.
 */
export function detectPreTransparentBorder(data, w, h) {
  let borderTotal = 0;
  let borderTrans = 0;
  let cornerTotal = 0;
  let cornerTrans = 0;

  const checkPixel = (x, y, isCorner = false) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const a = data[(y * w + x) * 4 + 3];
    if (isCorner) {
      cornerTotal++;
      if (a < 128) cornerTrans++;
    } else {
      borderTotal++;
      if (a < 128) borderTrans++;
    }
  };

  for (let x = 0; x < w; x++) {
    checkPixel(x, 0, false);
    if (h > 1) checkPixel(x, 1, false);
    if (h > 2) checkPixel(x, h - 1, false);
    if (h > 3) checkPixel(x, h - 2, false);
  }
  for (let y = 2; y < h - 2; y++) {
    checkPixel(0, y, false);
    if (w > 1) checkPixel(1, y, false);
    if (w > 2) checkPixel(w - 1, y, false);
    if (w > 3) checkPixel(w - 2, y, false);
  }

  const cSpanX = Math.min(4, Math.max(1, Math.floor(w / 8)));
  const cSpanY = Math.min(4, Math.max(1, Math.floor(h / 8)));
  for (let dy = 0; dy < cSpanY; dy++) {
    for (let dx = 0; dx < cSpanX; dx++) {
      checkPixel(dx, dy, true);
      checkPixel(w - 1 - dx, dy, true);
      checkPixel(dx, h - 1 - dy, true);
      checkPixel(w - 1 - dx, h - 1 - dy, true);
    }
  }

  const borderTransRatio = borderTotal > 0 ? borderTrans / borderTotal : 0;
  const cornerTransRatio = cornerTotal > 0 ? cornerTrans / cornerTotal : 0;
  return {
    isPreTransparent: borderTransRatio >= 0.05 || cornerTransRatio >= 0.05,
    borderTransRatio,
    cornerTransRatio,
  };
}

/**
 * Samples all 4 outer border bands and computes quartile/median chroma dominance
 * so corner vignette shadows or lighting gradients do not skew bgR/bgG/bgB.
 */
export function estimateBorderChromaStats(data, w, h, chromaHint = 'auto') {
  const samples = [];
  const stepX = Math.max(1, Math.floor(w / 32));
  const stepY = Math.max(1, Math.floor(h / 28));
  const seen = new Set();

  const pushPx = (x, y) => {
    const cx = Math.max(0, Math.min(w - 1, x));
    const cy = Math.max(0, Math.min(h - 1, y));
    const p = cy * w + cx;
    if (seen.has(p)) return;
    seen.add(p);
    const i = p * 4;
    if (data[i + 3] < 64) return;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const gEx = g - Math.max(r, b);
    const mEx = Math.min(r, b) - g;
    samples.push({ r, g, b, gEx, mEx });
  };

  for (let x = 0; x < w; x += stepX) {
    pushPx(x, 1);
    if (h > 4) pushPx(x, 3);
  }
  const sideMaxY = Math.max(2, Math.floor(h * 0.85));
  for (let y = 0; y < sideMaxY; y += stepY) {
    pushPx(1, y);
    if (w > 4) pushPx(3, y);
    pushPx(w - 2, y);
    if (w > 5) pushPx(w - 4, y);
  }
  const cornerW = Math.max(2, Math.floor(w * 0.14));
  for (let x = 1; x < cornerW; x += Math.max(1, Math.floor(cornerW / 6))) {
    pushPx(x, h - 2);
    pushPx(w - 1 - x, h - 2);
    if (h > 6) {
      pushPx(x, h - 4);
      pushPx(w - 1 - x, h - 4);
    }
  }

  if (samples.length === 0) {
    return {
      bgR: 0, bgG: 255, bgB: 0,
      bgRn: 0, bgGn: 1, bgBn: 0,
      isGreenKey: chromaHint !== 'magenta',
      isMagentaKey: chromaHint === 'magenta',
      medGEx: 0, medMEx: 0, q1GEx: 0, q3GEx: 0, q1MEx: 0, q3MEx: 0,
    };
  }

  const gExSorted = samples.map((s) => s.gEx).sort((a, b) => a - b);
  const mExSorted = samples.map((s) => s.mEx).sort((a, b) => a - b);
  const gSorted = samples.map((s) => s.g).sort((a, b) => a - b);
  const rbMinSorted = samples.map((s) => Math.min(s.r, s.b)).sort((a, b) => a - b);

  const q1GEx = percentileSorted(gExSorted, 0.25);
  const medGEx = percentileSorted(gExSorted, 0.50);
  const q3GEx = percentileSorted(gExSorted, 0.75);
  const q1MEx = percentileSorted(mExSorted, 0.25);
  const medMEx = percentileSorted(mExSorted, 0.50);
  const q3MEx = percentileSorted(mExSorted, 0.75);
  const q3G = percentileSorted(gSorted, 0.75);
  const q3MRB = percentileSorted(rbMinSorted, 0.75);

  const detectedGreen = medGEx > 28 && q3G > 80;
  const detectedMagenta = !detectedGreen && medMEx > 28 && q3MRB > 80;
  const isGreenKey = detectedGreen || (chromaHint === 'green' && q3GEx > 18 && q3G > 75);
  const isMagentaKey = !isGreenKey && (detectedMagenta || (chromaHint === 'magenta' && q3MEx > 18 && q3MRB > 75));

  let activeSamples = samples;
  if (isGreenKey) {
    const gCut = Math.max(16, q1GEx);
    const filtered = samples.filter((s) => s.gEx >= gCut);
    if (filtered.length >= Math.max(4, Math.floor(samples.length * 0.2))) activeSamples = filtered;
  } else if (isMagentaKey) {
    const mCut = Math.max(16, q1MEx);
    const filtered = samples.filter((s) => s.mEx >= mCut);
    if (filtered.length >= Math.max(4, Math.floor(samples.length * 0.2))) activeSamples = filtered;
  }

  const bgR = Math.round(medianNumber(activeSamples.map((s) => s.r)));
  const bgG = Math.round(medianNumber(activeSamples.map((s) => s.g)));
  const bgB = Math.round(medianNumber(activeSamples.map((s) => s.b)));
  const sum = Math.max(1, bgR + bgG + bgB);

  return {
    bgR,
    bgG,
    bgB,
    bgRn: bgR / sum,
    bgGn: bgG / sum,
    bgBn: bgB / sum,
    isGreenKey,
    isMagentaKey,
    medGEx,
    medMEx,
    q1GEx,
    q3GEx,
    q1MEx,
    q3MEx,
  };
}

/**
 * Connected-component BFS over interior unvisited chroma pixels.
 * Clears true enclosed backdrop loops (arm-waist, hair-neck gaps) whose
 * chromaticity tightly matches the border studio key while protecting interior
 * green irises, eye catchlights, and emerald jewelry/clothing details.
 */
export function removeEnclosedChromaPockets(data, w, h, visited, alphaMask, keyStats) {
  if (!keyStats || (!keyStats.isGreenKey && !keyStats.isMagentaKey)) {
    return { clearedPixels: 0, clearedIslands: 0, protectedIslands: 0 };
  }

  const total = w * h;
  const { isGreenKey, isMagentaKey, bgRn, bgGn, bgBn } = keyStats;
  const minArea = Math.max(9, Math.round(total * 0.0003));
  const headMaxY = h * 0.45;
  const headMinX = w * 0.24;
  const headMaxX = w * 0.76;
  const headMaxArea = total * 0.012;

  const isStrictCandidate = (p) => {
    if (visited[p]) return false;
    const i = p * 4;
    if (data[i + 3] < 128) return false;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (isGreenKey) {
      return g > 85 && (g - Math.max(r, b)) > 40 && g > r * 1.3 && g > b * 1.3;
    }
    return r > 100 && b > 100 && (Math.min(r, b) - g) > 44 && Math.abs(r - b) < 82;
  };

  const pocketVisited = new Uint8Array(total);
  const bfsQueue = new Int32Array(total);
  let clearedPixels = 0;
  let clearedIslands = 0;
  let protectedIslands = 0;

  for (let start = 0; start < total; start++) {
    if (pocketVisited[start] || !isStrictCandidate(start)) continue;

    let qHead = 0;
    let qTail = 0;
    pocketVisited[start] = 1;
    bfsQueue[qTail++] = start;

    let sumRn = 0;
    let sumGn = 0;
    let sumBn = 0;
    let minX = w;
    let maxX = 0;
    let minY = h;
    let maxY = 0;

    while (qHead < qTail) {
      const curr = bfsQueue[qHead++];
      const cx = curr % w;
      const cy = (curr - cx) / w;
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;

      const ci = curr * 4;
      const cSum = Math.max(1, data[ci] + data[ci + 1] + data[ci + 2]);
      sumRn += data[ci] / cSum;
      sumGn += data[ci + 1] / cSum;
      sumBn += data[ci + 2] / cSum;

      if (cx > 0) {
        const np = curr - 1;
        if (!pocketVisited[np] && isStrictCandidate(np)) { pocketVisited[np] = 1; bfsQueue[qTail++] = np; }
      }
      if (cx < w - 1) {
        const np = curr + 1;
        if (!pocketVisited[np] && isStrictCandidate(np)) { pocketVisited[np] = 1; bfsQueue[qTail++] = np; }
      }
      if (cy > 0) {
        const np = curr - w;
        if (!pocketVisited[np] && isStrictCandidate(np)) { pocketVisited[np] = 1; bfsQueue[qTail++] = np; }
      }
      if (cy < h - 1) {
        const np = curr + w;
        if (!pocketVisited[np] && isStrictCandidate(np)) { pocketVisited[np] = 1; bfsQueue[qTail++] = np; }
      }
    }

    const area = qTail;
    const chromaDist = Math.hypot((sumRn / area) - bgRn, (sumGn / area) - bgGn, (sumBn / area) - bgBn);

    let specularNeighbors = 0;
    let skinNeighbors = 0;
    for (let k = 0; k < area; k++) {
      const p = bfsQueue[k];
      const px = p % w;
      const py = (p - px) / w;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = py + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = px + dx;
          if (nx < 0 || nx >= w) continue;
          const np = ny * w + nx;
          if (pocketVisited[np] && isStrictCandidate(np)) continue;
          const ni = np * 4;
          if (data[ni + 3] < 64) continue;
          const nr = data[ni];
          const ng = data[ni + 1];
          const nb = data[ni + 2];
          if (nr > 205 && ng > 205 && nb > 205 && (Math.max(nr, ng, nb) - Math.min(nr, ng, nb)) < 38) {
            specularNeighbors++;
          } else if (nr > 170 && ng > 115 && nb > 85 && nr > ng && (nr - nb) > 18 && ng > nb * 0.9) {
            skinNeighbors++;
          }
        }
      }
    }

    const inHeadCorridor = maxY < headMaxY && minX > headMinX && maxX < headMaxX && area < headMaxArea;
    const shouldClear = area >= minArea
      && chromaDist <= 0.16
      && specularNeighbors === 0
      && !(inHeadCorridor && skinNeighbors > 0);

    if (shouldClear) {
      clearedIslands++;
      clearedPixels += area;
      for (let k = 0; k < area; k++) {
        alphaMask[bfsQueue[k]] = 0;
      }
    } else {
      protectedIslands++;
    }
  }

  return { clearedPixels, clearedIslands, protectedIslands };
}

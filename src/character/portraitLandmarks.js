// Pure 2.5D portrait landmark measurement & canonical 1:1 normalization math

export function measurePortraitLandmarks(alphaMask, w, h) {
  const thresh = 0.45;
  const minCrownPx = Math.max(6, Math.floor(h * 0.035));

  function getCenterSegment(y, targetCx) {
    const rowOff = Math.max(0, Math.min(h - 1, y)) * w;
    const segs = [];
    let inSeg = false;
    let s0 = 0;
    for (let x = 0; x < w; x++) {
      const fg = alphaMask[rowOff + x] > thresh;
      if (fg && !inSeg) { s0 = x; inSeg = true; }
      else if (!fg && inSeg) { segs.push([s0, x - 1]); inSeg = false; }
    }
    if (inSeg) segs.push([s0, w - 1]);
    if (segs.length === 0) return null;
    for (const s of segs) {
      if (s[0] <= targetCx && targetCx <= s[1]) return s;
    }
    let best = segs[0];
    let bestDist = Math.abs((best[0] + best[1]) * 0.5 - targetCx);
    for (let i = 1; i < segs.length; i++) {
      const d = Math.abs((segs[i][0] + segs[i][1]) * 0.5 - targetCx);
      if (d < bestDist) { best = segs[i]; bestDist = d; }
    }
    return best;
  }

  // 1. Bottom-Up Torso-Spine Finder (0.60h .. 0.86h) + bottomFgY
  const torsoCxs = [];
  const yTorsoStart = Math.floor(h * 0.60);
  const yTorsoEnd = Math.floor(h * 0.86);
  for (let y = yTorsoStart; y <= yTorsoEnd; y += 2) {
    const seg = getCenterSegment(y, w * 0.5);
    if (seg && (seg[1] - seg[0]) >= h * 0.10) {
      torsoCxs.push((seg[0] + seg[1]) * 0.5);
    }
  }
  torsoCxs.sort((a, b) => a - b);
  const torsoCX = torsoCxs.length ? torsoCxs[Math.floor(torsoCxs.length / 2)] : w * 0.5;

  let bottomFgY = h - 1;
  for (let y = h - 1; y >= Math.floor(h * 0.45); y--) {
    let cnt = 0;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      if (alphaMask[rowOff + x] > thresh) cnt++;
    }
    if (cnt >= minCrownPx) {
      bottomFgY = y;
      break;
    }
  }

  // 2. Crown Finder constrained to torso-spine corridor [torsoCX - 0.22w, torsoCX + 0.22w]
  // Requires smooth head-dome expansion so raised hands/fingers above head never hijack crownY
  const xMin = Math.max(0, Math.floor(torsoCX - w * 0.22));
  const xMax = Math.min(w, Math.ceil(torsoCX + w * 0.22));
  const lookAheadDy = Math.max(2, Math.round(h * 0.03));
  let crownY = -1;
  for (let y = 0; y < Math.floor(h * 0.58); y++) {
    let cnt = 0;
    const rowOff = y * w;
    for (let x = xMin; x < xMax; x++) {
      if (alphaMask[rowOff + x] > thresh) cnt++;
    }
    if (cnt >= minCrownPx) {
      const yNext = Math.min(h - 1, y + lookAheadDy);
      let cntNext = 0;
      const nextOff = yNext * w;
      for (let x = xMin; x < xMax; x++) {
        if (alphaMask[nextOff + x] > thresh) cntNext++;
      }
      if (cntNext >= Math.round(minCrownPx * 1.35)) {
        crownY = y;
        break;
      }
    }
  }
  if (crownY < 0) return null;

  // 3. Upper-cranium width/center with bilateral symmetry clamping against waving hands
  const headWs = [];
  const headCxs = [];
  let cxEst = torsoCX;
  for (const dyFrac of [0.04, 0.065, 0.09, 0.11]) {
    const y = Math.min(h - 1, crownY + Math.round(h * dyFrac));
    const seg = getCenterSegment(y, cxEst);
    if (seg) {
      let sw = seg[1] - seg[0];
      let scx = (seg[0] + seg[1]) * 0.5;
      const leftSpan = Math.max(0, cxEst - seg[0]);
      const rightSpan = Math.max(0, seg[1] - cxEst);
      const minSide = Math.min(leftSpan, rightSpan);
      const maxSide = Math.max(leftSpan, rightSpan);
      if (minSide > h * 0.04 && maxSide > minSide * 1.30) {
        sw = 2 * minSide;
        scx = leftSpan < rightSpan ? (cxEst - minSide + sw * 0.5) : (cxEst + minSide - sw * 0.5);
      }
      if (sw > h * 0.08) {
        headWs.push(sw);
        headCxs.push(scx);
        cxEst = scx;
      }
    }
  }
  headWs.sort((a, b) => a - b);
  headCxs.sort((a, b) => a - b);
  const rawHeadW = headWs.length ? headWs[Math.min(headWs.length - 1, Math.floor(headWs.length * 0.6))] : h * 0.272;
  const clampedHeadWNorm = Math.max(0.20, Math.min(0.33, rawHeadW / Math.max(1, h)));
  const headW = clampedHeadWNorm * h;
  const headCX = headCxs.length ? headCxs[Math.floor(headCxs.length / 2)] : torsoCX;

  // 4. Bilateral shoulder detection: requires foreground expanding on BOTH sides of headCX
  let shoulderY = Math.min(h - 1, Math.round(crownY + headW * 1.45));
  const yStart = Math.min(h - 1, Math.round(crownY + headW * 1.05));
  const yEnd = Math.min(h - 1, Math.round(crownY + headW * 2.05));
  for (let y = yStart; y <= yEnd; y += 2) {
    const seg = getCenterSegment(y, headCX);
    if (seg) {
      const leftSpan = headCX - seg[0];
      const rightSpan = seg[1] - headCX;
      if (leftSpan >= headW * 0.62 && rightSpan >= headW * 0.62) {
        shoulderY = y;
        break;
      }
    }
  }

  // 5. Detect whether foreground is clipped against outer left/right borders
  let leftEdgeHits = 0;
  let rightEdgeHits = 0;
  const edgeCheckEnd = Math.floor(h * 0.88);
  for (let y = 0; y < edgeCheckEnd; y++) {
    if (alphaMask[y * w + 1] > thresh) leftEdgeHits++;
    if (alphaMask[y * w + (w - 2)] > thresh) rightEdgeHits++;
  }

  return {
    crownY: crownY / h,
    headW: clampedHeadWNorm,
    headCX: headCX / w,
    shoulderY: shoulderY / h,
    bottomFgY: bottomFgY / h,
    clippedLeft: leftEdgeHits > Math.max(12, Math.floor(h * 0.04)),
    clippedRight: rightEdgeHits > Math.max(12, Math.floor(h * 0.04)),
  };
}

export function computeNormalizedPortraitTransform(landmarks, srcW, srcH, outW = 640, outH = 640) {
  const targetHeadW = 0.272;
  const targetShoulderY = 0.545;
  const targetCrownY = 0.145;
  const targetAnchor = 0.65 * targetShoulderY + 0.35 * targetCrownY;

  if (!landmarks) {
    const drawH = outH;
    const drawW = Math.round(drawH * (srcW / Math.max(1, srcH)));
    return {
      scale: 1,
      drawW,
      drawH,
      dx: Math.round((outW - drawW) * 0.5),
      dy: 0,
      normCrownY: targetCrownY,
      normShoulderY: targetShoulderY,
      normBottomY: 1.0,
    };
  }

  const scale = Math.max(0.84, Math.min(1.26, targetHeadW / Math.max(0.16, landmarks.headW)));
  const srcAnchor = 0.65 * landmarks.shoulderY + 0.35 * landmarks.crownY;
  let dyNorm = targetAnchor - srcAnchor * scale;

  // Guarantee head crown never clips top edge (keep scale & eye/shoulder height locked)
  if (dyNorm + landmarks.crownY * scale < 0.04) {
    dyNorm = 0.04 - landmarks.crownY * scale;
  }

  const drawH = Math.round(outH * scale);
  const drawW = Math.round(drawH * (srcW / Math.max(1, srcH)));
  const desiredDx = outW * 0.5 - landmarks.headCX * drawW;
  const maxShift = outW * 0.24;
  const dx = Math.round(Math.max(-maxShift, Math.min(maxShift, desiredDx)));
  const dy = Math.round(dyNorm * outH);

  return {
    scale,
    drawW,
    drawH,
    dx,
    dy,
    normCrownY: dyNorm + landmarks.crownY * scale,
    normShoulderY: dyNorm + landmarks.shoulderY * scale,
    normBottomY: dyNorm + (landmarks.bottomFgY ?? 1.0) * scale,
  };
}

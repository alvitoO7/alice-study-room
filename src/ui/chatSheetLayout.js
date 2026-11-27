// ============================================================================
// Portrait & Landscape Chat Sheet Detent, Free-Drag & Keyboard Layout Engine
// Pure stateless math module (zero side effects / zero circular imports).
// ============================================================================

export const CHAT_DETENTS = Object.freeze(['compact', 'half', 'expanded']);
export const LANDSCAPE_WIDTH_PRESETS = Object.freeze(['narrow', 'standard', 'wide']);
export const RESIZABLE_SHEET_IDS = Object.freeze(['chat', 'face', 'room']);

export function normalizeChatDetent(raw, legacyExpanded = false) {
  const key = String(raw || '').trim().toLowerCase();
  if (CHAT_DETENTS.includes(key)) return key;
  return legacyExpanded === true ? 'expanded' : 'half';
}

export function normalizeLandscapePreset(raw, legacyExpanded = false) {
  const key = String(raw || '').trim().toLowerCase();
  if (LANDSCAPE_WIDTH_PRESETS.includes(key)) return key;
  return legacyExpanded === true ? 'wide' : 'standard';
}

export function createDefaultSheetLayout() {
  return {
    detent: 'half',
    heightPx: null,
    heightRatio: null,
    widthPx: null,
    widthRatio: null,
    landscapePreset: 'standard',
  };
}

export function normalizeSheetLayout(raw = {}) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const toOptInt = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : null);
  const toOptRatio = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= 1 ? Number(v) : null);
  return {
    detent: normalizeChatDetent(src.detent, false),
    heightPx: toOptInt(src.heightPx),
    heightRatio: toOptRatio(src.heightRatio),
    widthPx: toOptInt(src.widthPx),
    widthRatio: toOptRatio(src.widthRatio),
    landscapePreset: normalizeLandscapePreset(src.landscapePreset, false),
  };
}

export function resolvePortraitDetentHeights({
  visualViewportHeight = 800,
  safeTop = 0,
  safeBottom = 0,
} = {}) {
  const vvH = Math.max(220, Number(visualViewportHeight) || 800);
  const topReserve = Math.round(safeTop) + 72;
  const navReserve = Math.round(safeBottom) + 68;
  const maxAvail = Math.max(200, Math.round(vvH - topReserve - navReserve));
  const minAvail = Math.min(185, maxAvail);
  const compact = Math.min(maxAvail, Math.min(Math.max(200, Math.round(vvH * 0.29)), 270));
  const half = Math.min(maxAvail, Math.max(compact, Math.min(Math.round(vvH * 0.48), 420)));
  const expanded = Math.max(half, Math.min(maxAvail, 660));
  return { compact, half, expanded, minAvail, maxAvail };
}

export function resolveClosestChatDetent(heightPx, opts = {}) {
  const h = Number(heightPx) || 0;
  const targets = resolvePortraitDetentHeights(opts);
  let best = 'half';
  let bestDist = Infinity;
  for (const key of CHAT_DETENTS) {
    const dist = Math.abs(h - targets[key]);
    if (dist < bestDist) {
      bestDist = dist;
      best = key;
    }
  }
  return best;
}

export function resolveNextChatDetent(currentDetent = 'half', { sideBySide = false } = {}) {
  const cur = normalizeChatDetent(currentDetent, false);
  if (sideBySide) {
    return cur === 'expanded' ? 'half' : 'expanded';
  }
  if (cur === 'half') return 'expanded';
  if (cur === 'expanded') return 'compact';
  return 'half';
}

export function resolveNextLandscapePreset(currentPreset = 'standard') {
  const cur = normalizeLandscapePreset(currentPreset, false);
  if (cur === 'narrow') return 'standard';
  if (cur === 'standard') return 'wide';
  return 'narrow';
}

export function resolveLandscapeWidthBounds({
  windowWidth = (typeof window !== 'undefined' ? window.innerWidth : 1280),
} = {}) {
  const winW = Math.max(360, Number(windowWidth) || 1280);
  const minW = Math.max(240, Math.round(Math.min(winW * 0.42, 260)));
  const maxW = Math.max(minW, Math.round(Math.min(winW * 0.68, 680)));
  const narrow = Math.max(minW, Math.min(maxW, Math.round(Math.min(winW * 0.32, 320))));
  const standard = Math.max(narrow, Math.min(maxW, Math.round(Math.min(winW * 0.44, 450))));
  const wide = Math.max(standard, Math.min(maxW, Math.round(Math.min(winW * 0.56, 600))));
  return { narrow, standard, wide, minW, maxW, winW };
}

export function resolveClosestLandscapePreset(widthPx, opts = {}) {
  const w = Number(widthPx) || 0;
  const bounds = resolveLandscapeWidthBounds(opts);
  let best = 'standard';
  let bestDist = Infinity;
  for (const key of LANDSCAPE_WIDTH_PRESETS) {
    const dist = Math.abs(w - bounds[key]);
    if (dist < bestDist) {
      bestDist = dist;
      best = key;
    }
  }
  return best;
}

export function resolveNextDistinctPreset(
  currentSizePx,
  presetSizesMap,
  orderedKeys,
  currentKey,
  minDeltaPx = 24,
) {
  const keys = Array.isArray(orderedKeys) && orderedKeys.length > 0 ? orderedKeys : [];
  if (keys.length === 0) return currentKey;
  const sizes = (presetSizesMap && typeof presetSizesMap === 'object') ? presetSizesMap : {};
  const hasMeasured = Number.isFinite(Number(currentSizePx)) && Number(currentSizePx) > 0;
  const measuredPx = hasMeasured ? Number(currentSizePx) : Number(sizes[currentKey]);

  let baseIdx = keys.indexOf(currentKey);
  if (Number.isFinite(measuredPx) && measuredPx > 0) {
    let bestDist = Infinity;
    for (let i = 0; i < keys.length; i++) {
      const target = Number(sizes[keys[i]]);
      if (!Number.isFinite(target)) continue;
      const dist = Math.abs(measuredPx - target);
      if (dist < bestDist) {
        bestDist = dist;
        baseIdx = i;
      }
    }
  }
  if (baseIdx < 0) baseIdx = 0;

  let nextIdx = (baseIdx + 1) % keys.length;
  let candidate = keys[nextIdx];
  if (
    Number.isFinite(measuredPx)
    && measuredPx > 0
    && Number.isFinite(Number(sizes[candidate]))
    && Math.abs(Number(sizes[candidate]) - measuredPx) < Math.max(0, Number(minDeltaPx) || 0)
    && keys.length > 1
  ) {
    nextIdx = (nextIdx + 1) % keys.length;
    candidate = keys[nextIdx];
  }
  return candidate;
}

export function clampPortraitChatHeight({
  heightPx = null,
  heightRatio = null,
  visualViewportHeight = 800,
  safeTop = 0,
  safeBottom = 0,
} = {}) {
  const vvH = Math.max(220, Number(visualViewportHeight) || 800);
  const { minAvail, maxAvail } = resolvePortraitDetentHeights({
    visualViewportHeight: vvH,
    safeTop,
    safeBottom,
  });
  let target = null;
  if (Number.isFinite(Number(heightPx)) && Number(heightPx) > 0) {
    target = Number(heightPx);
  } else if (Number.isFinite(Number(heightRatio)) && Number(heightRatio) > 0) {
    target = Number(heightRatio) * vvH;
  }
  if (target === null) return null;
  const clamped = Math.round(Math.max(minAvail, Math.min(maxAvail, target)));
  return {
    heightPx: clamped,
    heightRatio: Number((clamped / vvH).toFixed(4)),
    minAvail,
    maxAvail,
  };
}

export function clampLandscapeChatWidth({
  widthPx = null,
  widthRatio = null,
  windowWidth = 1280,
} = {}) {
  const bounds = resolveLandscapeWidthBounds({ windowWidth });
  let target = null;
  if (Number.isFinite(Number(widthPx)) && Number(widthPx) > 0) {
    target = Number(widthPx);
  } else if (Number.isFinite(Number(widthRatio)) && Number(widthRatio) > 0) {
    target = Number(widthRatio) * bounds.winW;
  }
  if (target === null) return null;
  const clamped = Math.round(Math.max(bounds.minW, Math.min(bounds.maxW, target)));
  return {
    widthPx: clamped,
    widthRatio: Number((clamped / bounds.winW).toFixed(4)),
    minW: bounds.minW,
    maxW: bounds.maxW,
  };
}

export function calculateLandscapeChatSheetLayout({
  windowWidth = (typeof window !== 'undefined' ? window.innerWidth : 1280),
  chatLandscapePreset = 'standard',
  chatExpanded = false,
  chatWidthPx = null,
  chatWidthRatio = null,
} = {}) {
  const bounds = resolveLandscapeWidthBounds({ windowWidth });
  const preset = normalizeLandscapePreset(chatLandscapePreset, Boolean(chatExpanded));
  const hasRatio = Number.isFinite(Number(chatWidthRatio)) && Number(chatWidthRatio) > 0;
  const hasPx = Number.isFinite(Number(chatWidthPx)) && Number(chatWidthPx) > 0;
  if (hasRatio || hasPx) {
    const rawPx = hasRatio ? Math.round(Number(chatWidthRatio) * bounds.winW) : Math.round(Number(chatWidthPx));
    const clamped = clampLandscapeChatWidth({ widthPx: rawPx, windowWidth: bounds.winW });
    return {
      preset,
      customWidth: true,
      widthPx: clamped.widthPx,
      widthRatio: clamped.widthRatio,
      minWidthPx: bounds.minW,
      maxWidthPx: bounds.maxW,
      narrowWidthPx: bounds.narrow,
      standardWidthPx: bounds.standard,
      wideWidthPx: bounds.wide,
    };
  }
  const widthPx = bounds[preset] || bounds.standard;
  return {
    preset,
    customWidth: false,
    widthPx,
    widthRatio: Number((widthPx / bounds.winW).toFixed(4)),
    minWidthPx: bounds.minW,
    maxWidthPx: bounds.maxW,
    narrowWidthPx: bounds.narrow,
    standardWidthPx: bounds.standard,
    wideWidthPx: bounds.wide,
  };
}

export function shouldShowChatFormatBar({
  sideBySide = false,
  compactLandscape = false,
  keyboardOpen = false,
  heightPx = 0,
  widthPx = 0,
  detent = 'half',
  landscapePreset = 'standard',
} = {}) {
  if (sideBySide) {
    if (compactLandscape) {
      return !keyboardOpen && (landscapePreset === 'wide' || Number(widthPx) >= 460);
    }
    return landscapePreset === 'wide' || Number(widthPx) >= 440;
  }
  return Number(heightPx) >= 460 || normalizeChatDetent(detent, false) === 'expanded';
}

/**
 * Computes safe portrait chat-sheet height and bottom offset across 3 detents
 * ('compact' | 'half' | 'expanded'), continuous drag height/ratio overrides,
 * and both Android adjustResize & visualViewport keyboards.
 */
export function calculatePortraitChatSheetLayout({
  windowHeight = (typeof window !== 'undefined' ? window.innerHeight : 800),
  visualViewportHeight = (typeof window !== 'undefined' ? (window.visualViewport?.height || window.innerHeight) : 800),
  visualViewportOffsetTop = (typeof window !== 'undefined' ? (window.visualViewport?.offsetTop || 0) : 0),
  chatDetent,
  chatExpanded,
  chatHeightPx = null,
  chatHeightRatio = null,
  inputFocused = false,
  safeTop = 0,
  safeBottom = 0,
} = {}) {
  const winH = Math.max(240, Number(windowHeight) || 800);
  const vvH = Math.max(220, Number(visualViewportHeight) || winH);
  const vvTop = Math.max(0, Number(visualViewportOffsetTop) || 0);
  const kbOffset = Math.max(0, Math.round(winH - vvH - vvTop));
  const keyboardOpen = kbOffset > 60 || (Boolean(inputFocused) && vvH < 560);
  const detent = normalizeChatDetent(chatDetent, Boolean(chatExpanded));

  if (keyboardOpen) {
    const topReserve = Math.max(52, Math.round(safeTop) + 50);
    const maxAvail = Math.max(180, Math.round(vvH - topReserve - 10));
    const ratio = detent === 'expanded' ? 0.88 : detent === 'compact' ? 0.64 : 0.76;
    const heightPx = Math.min(maxAvail, Math.max(180, Math.round(vvH * ratio)));
    return {
      keyboardOpen: true,
      hideBottomNav: true,
      customHeight: false,
      bottomPx: kbOffset + 6,
      heightPx,
      maxHeightPx: maxAvail,
      detent,
    };
  }

  const heights = resolvePortraitDetentHeights({ visualViewportHeight: vvH, safeTop, safeBottom });
  const hasRatio = Number.isFinite(Number(chatHeightRatio)) && Number(chatHeightRatio) > 0;
  const hasPx = Number.isFinite(Number(chatHeightPx)) && Number(chatHeightPx) > 0;
  let customHeight = false;
  let heightPx = heights[detent] || heights.half;
  if (hasRatio || hasPx) {
    const rawH = hasRatio ? Math.round(Number(chatHeightRatio) * vvH) : Math.round(Number(chatHeightPx));
    const clamped = clampPortraitChatHeight({
      heightPx: rawH,
      visualViewportHeight: vvH,
      safeTop,
      safeBottom,
    });
    if (clamped) {
      heightPx = clamped.heightPx;
      customHeight = true;
    }
  }

  return {
    keyboardOpen: false,
    hideBottomNav: false,
    customHeight,
    bottomPx: null,
    heightPx,
    maxHeightPx: heights.maxAvail,
    detent,
  };
}

// ============================================================================
// Portrait & Landscape Chat Sheet Detent + Keyboard Viewport Layout Engine
// Pure stateless math module (zero side effects / zero circular imports).
// ============================================================================

export const CHAT_DETENTS = Object.freeze(['compact', 'half', 'expanded']);

export function normalizeChatDetent(raw, legacyExpanded = false) {
  const key = String(raw || '').trim().toLowerCase();
  if (CHAT_DETENTS.includes(key)) return key;
  return legacyExpanded === true ? 'expanded' : 'half';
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
  const compact = Math.min(maxAvail, Math.min(Math.max(200, Math.round(vvH * 0.29)), 270));
  const half = Math.min(maxAvail, Math.max(compact, Math.min(Math.round(vvH * 0.48), 420)));
  const expanded = Math.max(half, Math.min(maxAvail, 660));
  return { compact, half, expanded, maxAvail };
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

/**
 * Computes safe portrait chat-sheet height and bottom offset across 3 detents
 * ('compact' | 'half' | 'expanded') and both Android adjustResize & visualViewport keyboards.
 */
export function calculatePortraitChatSheetLayout({
  windowHeight = (typeof window !== 'undefined' ? window.innerHeight : 800),
  visualViewportHeight = (typeof window !== 'undefined' ? (window.visualViewport?.height || window.innerHeight) : 800),
  visualViewportOffsetTop = (typeof window !== 'undefined' ? (window.visualViewport?.offsetTop || 0) : 0),
  chatDetent,
  chatExpanded,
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
      bottomPx: kbOffset + 6,
      heightPx,
      maxHeightPx: maxAvail,
      detent,
    };
  }

  const heights = resolvePortraitDetentHeights({ visualViewportHeight: vvH, safeTop, safeBottom });
  const heightPx = heights[detent] || heights.half;

  return {
    keyboardOpen: false,
    hideBottomNav: false,
    bottomPx: null,
    heightPx,
    maxHeightPx: heights.maxAvail,
    detent,
  };
}

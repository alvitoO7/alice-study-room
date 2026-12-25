// ============================================================================
// Universal 3-Sheet Resize (bindResizableSheet), Slider Double-Tap Reset,
// Expanded Desktop Keyboard Shortcuts & Quick Guide / Companion Status Modal
// (Strictly acyclic UI binding module — zero import of eventBindings.js)
// ============================================================================
import { EXPRESSION_MAP, resolveOutfitMeta } from '../character/aliceCatalog.js';
import {
  state,
  appHooks,
  markActiveInteraction,
  getActiveCharacterId,
  getActiveCharacterProfile,
  listCharacterProfiles,
  getSheetLayoutState,
  setSheetLayoutState,
  saveSessionState,
  storageGet,
  storageSet,
  isSideBySideLandscape,
} from '../character/statePersistence.js';
import { switchActiveCharacterAndHydrate } from '../character/portraitController.js';
import { audioEngine } from '../audio/voiceAndLofiAudio.js';
import {
  syncLayoutOrientationClass,
  transitionCamera,
  setOrbitKeyState,
  clearOrbitKeyStates,
  resetCameraToDefault,
} from '../scene/studyRoomV2.js';
import { mapKeyboardEventToOrbitAction } from '../scene/keyboardOrbit.js';
import { mountSecondaryModals } from './secondaryModals.js';
import {
  CHAT_DETENTS,
  LANDSCAPE_WIDTH_PRESETS,
  RESIZABLE_SHEET_IDS,
  resolvePortraitDetentHeights,
  resolveLandscapeWidthBounds,
  resolveClosestChatDetent,
  resolveClosestLandscapePreset,
  resolveNextDistinctPreset,
  clampPortraitChatHeight,
  clampLandscapeChatWidth,
  calculateLandscapeChatSheetLayout,
  calculatePortraitChatSheetLayout,
  shouldShowChatFormatBar,
} from './chatSheetLayout.js';
import {
  toggleLamp,
  toggleFairy,
  toggleAmbientAudio,
  toggleVoiceReactions,
  cycleRainMode,
  toggleTelemetryHud,
  setActiveSheet,
  openSettingsModal,
  closeSettingsModal,
  closeStudyPropPreviewModal,
  showToast,
  armModalGhostClickGuard,
} from './roomAndStudioUI.js';
import {
  enterSelfieMode,
  exitSelfieMode,
  capture916Selfie,
} from './photoModeUI.js';
import {
  chatInput,
  applyChatExpandedUI,
  autoResizeChatInput,
  renderMoodInspectorUI,
} from './modalsAndChatUI.js';

export const FIRST_RUN_HINT_STORAGE_KEY = 'alice_quick_guide_hint_dismissed';

// =========================================================================
// 1. UNIVERSAL 3-SHEET LAYOUT & DRAGGABLE CAPSULE HANDLE (chat / face / room)
// =========================================================================
export function applySheetLayoutUI(sheetId = state.activeSheet) {
  if (!sheetId || !RESIZABLE_SHEET_IDS.includes(sheetId)) return;
  if (sheetId === 'chat') {
    applyChatExpandedUI();
    return;
  }
  const sheet = document.getElementById(`sheet-${sheetId}`);
  const dragHandle = document.getElementById(`${sheetId}-drag-handle`);
  const layoutState = getSheetLayoutState(sheetId);
  const sideBySide = isSideBySideLandscape();

  if (sideBySide) {
    const land = calculateLandscapeChatSheetLayout({
      windowWidth: window.innerWidth,
      chatLandscapePreset: layoutState.landscapePreset || 'standard',
      chatExpanded: layoutState.landscapePreset === 'wide',
      chatWidthPx: layoutState.widthPx,
      chatWidthRatio: layoutState.widthRatio,
    });
    if (document.body?.style) {
      document.body.style.setProperty('--active-side-width', `${land.widthPx}px`);
    }
    for (const id of RESIZABLE_SHEET_IDS) {
      const el = document.getElementById(`sheet-${id}`);
      if (el) {
        el.style.height = '';
        el.style.maxHeight = '';
      }
    }
    if (dragHandle) {
      const sizeNote = layoutState.widthPx ? `${land.widthPx}px wide` : `${land.preset} width`;
      dragHandle.setAttribute('aria-label', `${sheetId === 'face' ? 'Character' : 'Room'} panel size: ${sizeNote}. Drag or tap to resize`);
    }
  } else {
    const vv = window.visualViewport;
    const port = calculatePortraitChatSheetLayout({
      windowHeight: window.innerHeight,
      visualViewportHeight: vv?.height || window.innerHeight,
      visualViewportOffsetTop: vv?.offsetTop || 0,
      chatDetent: layoutState.detent || 'half',
      chatExpanded: layoutState.detent === 'expanded',
      chatHeightPx: layoutState.heightPx,
      chatHeightRatio: layoutState.heightRatio,
      inputFocused: false,
    });
    if (document.body?.style) {
      document.body.style.removeProperty('--active-side-width');
    }
    for (const id of RESIZABLE_SHEET_IDS) {
      const el = document.getElementById(`sheet-${id}`);
      if (el) {
        el.style.height = `${port.heightPx}px`;
        el.style.maxHeight = `${port.maxHeightPx}px`;
      }
    }
    if (dragHandle) {
      const sizeNote = layoutState.heightPx ? `${port.heightPx}px tall` : `${port.detent} height`;
      dragHandle.setAttribute('aria-label', `${sheetId === 'face' ? 'Character' : 'Room'} panel size: ${sizeNote}. Drag or tap to resize`);
    }
  }
  syncLayoutOrientationClass();
}

export function bindResizableSheet({
  sheetId,
  handleEl = (typeof document !== 'undefined' ? document.getElementById(`${sheetId}-drag-handle`) : null),
  sheetEl = (typeof document !== 'undefined' ? document.getElementById(`sheet-${sheetId}`) : null),
} = {}) {
  if (!sheetId || !handleEl || !sheetEl) return false;
  if (handleEl.dataset.resizeBound === '1') return true;
  handleEl.dataset.resizeBound = '1';

  const isChat = sheetId === 'chat';
  const fmtBar = isChat ? document.getElementById('chat-format-bar') : null;
  let dragging = false;
  let dragMoved = false;
  let suppressNextClick = false;
  let startY = 0;
  let startX = 0;
  let latestDy = 0;
  let latestDx = 0;
  let startHeight = 360;
  let startWidth = 420;
  let activePointerId = null;
  let dragRafId = null;
  let lastShownFmt = null;

  const flushDragFrame = () => {
    dragRafId = null;
    if (!dragging || !dragMoved) return;
    const sideBySide = isSideBySideLandscape();
    if (sideBySide) {
      const clamped = clampLandscapeChatWidth({
        widthPx: startWidth - latestDx,
        windowWidth: window.innerWidth,
      });
      if (clamped) {
        document.body?.classList?.add('sheet-dragging');
        if (isChat) document.body?.classList?.add('chat-dragging');
        document.body?.style?.setProperty('--active-side-width', `${clamped.widthPx}px`);
        if (isChat) {
          document.body?.style?.setProperty('--chat-side-width', `${clamped.widthPx}px`);
          document.body?.classList?.toggle('chat-narrow', clamped.widthPx < 340);
          if (fmtBar) {
            const showFmt = shouldShowChatFormatBar({
              sideBySide: true,
              compactLandscape: window.innerHeight <= 620,
              widthPx: clamped.widthPx,
              landscapePreset: state.chatLandscapePreset,
            });
            if (showFmt !== lastShownFmt) {
              lastShownFmt = showFmt;
              fmtBar.classList.toggle('hidden', !showFmt);
            }
          }
        }
      }
    } else {
      const vvH = window.visualViewport?.height || window.innerHeight;
      const clamped = clampPortraitChatHeight({
        heightPx: startHeight - latestDy,
        visualViewportHeight: vvH,
      });
      if (clamped) {
        sheetEl.style.height = `${clamped.heightPx}px`;
        if (isChat && fmtBar) {
          const showFmt = shouldShowChatFormatBar({
            sideBySide: false,
            heightPx: clamped.heightPx,
            detent: state.chatDetent,
          });
          if (showFmt !== lastShownFmt) {
            lastShownFmt = showFmt;
            fmtBar.classList.toggle('hidden', !showFmt);
          }
        }
      }
    }
  };

  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    if (dragRafId !== null) {
      cancelAnimationFrame(dragRafId);
      dragRafId = null;
    }
    sheetEl.classList.remove('dragging');
    document.body?.classList?.remove('sheet-dragging');
    if (isChat) document.body?.classList?.remove('chat-dragging');
    if (activePointerId !== null) {
      handleEl.releasePointerCapture?.(activePointerId);
      activePointerId = null;
    }
    const sideBySide = isSideBySideLandscape();
    if (dragMoved) {
      if (sideBySide) {
        const dx = Number.isFinite(e?.clientX) ? (e.clientX - startX) : latestDx;
        const clamped = clampLandscapeChatWidth({
          widthPx: startWidth - dx,
          windowWidth: window.innerWidth,
        });
        if (clamped) {
          const closestPreset = resolveClosestLandscapePreset(clamped.widthPx, { windowWidth: window.innerWidth });
          setSheetLayoutState(sheetId, {
            widthPx: clamped.widthPx,
            widthRatio: clamped.widthRatio,
            landscapePreset: closestPreset,
            ...(isChat ? { expanded: closestPreset === 'wide' } : {}),
          });
        }
      } else {
        const vvH = window.visualViewport?.height || window.innerHeight;
        const dy = Number.isFinite(e?.clientY) ? (e.clientY - startY) : latestDy;
        const clamped = clampPortraitChatHeight({
          heightPx: startHeight - dy,
          visualViewportHeight: vvH,
        });
        if (clamped) {
          const closestDetent = resolveClosestChatDetent(clamped.heightPx, { visualViewportHeight: vvH });
          setSheetLayoutState(sheetId, {
            heightPx: clamped.heightPx,
            heightRatio: clamped.heightRatio,
            detent: closestDetent,
            ...(isChat ? { expanded: closestDetent === 'expanded' } : {}),
          });
        }
      }
      applySheetLayoutUI(sheetId);
      if (isChat) autoResizeChatInput();
      if (state.activeSheet === sheetId && state.cameraPreset !== 'selfie') {
        transitionCamera(state.cameraPreset, false);
      }
      saveSessionState();
      audioEngine.playClick(680);
    }
    dragMoved = false;
    lastShownFmt = null;
  };

  handleEl.addEventListener('pointerdown', (e) => {
    if (e.button && e.button !== 0) return;
    dragging = true;
    dragMoved = false;
    lastShownFmt = null;
    activePointerId = e.pointerId ?? null;
    startY = e.clientY;
    startX = e.clientX;
    latestDy = 0;
    latestDx = 0;
    const rect = sheetEl.getBoundingClientRect();
    const cur = getSheetLayoutState(sheetId);
    startHeight = rect.height || 360;
    startWidth = rect.width || calculateLandscapeChatSheetLayout({
      windowWidth: window.innerWidth,
      chatLandscapePreset: cur.landscapePreset,
      chatWidthPx: cur.widthPx,
      chatWidthRatio: cur.widthRatio,
    }).widthPx;
    handleEl.setPointerCapture?.(e.pointerId);
  });

  handleEl.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    latestDy = e.clientY - startY;
    latestDx = e.clientX - startX;
    if (!dragMoved && Math.hypot(latestDx, latestDy) > 6) {
      dragMoved = true;
      suppressNextClick = true;
      sheetEl.classList.add('dragging');
    }
    if (dragMoved && dragRafId === null) {
      dragRafId = requestAnimationFrame(flushDragFrame);
    }
  });

  handleEl.addEventListener('pointerup', endDrag);
  handleEl.addEventListener('pointercancel', endDrag);
  handleEl.addEventListener('click', (e) => {
    e.stopPropagation();
    if (suppressNextClick) {
      suppressNextClick = false;
      return;
    }
    const sideBySide = isSideBySideLandscape();
    const cur = getSheetLayoutState(sheetId);
    const rect = sheetEl.getBoundingClientRect?.();
    if (sideBySide) {
      const bounds = resolveLandscapeWidthBounds({ windowWidth: window.innerWidth });
      const renderedW = rect?.width > 0 ? Math.round(rect.width) : (cur.widthPx || bounds[cur.landscapePreset] || bounds.standard);
      const nextPreset = resolveNextDistinctPreset(
        renderedW,
        bounds,
        LANDSCAPE_WIDTH_PRESETS,
        cur.landscapePreset,
        24,
      );
      setSheetLayoutState(sheetId, {
        widthPx: null,
        widthRatio: null,
        landscapePreset: nextPreset,
        ...(isChat ? { expanded: nextPreset === 'wide' } : {}),
      });
    } else {
      const vvH = window.visualViewport?.height || window.innerHeight;
      const targets = resolvePortraitDetentHeights({ visualViewportHeight: vvH });
      const renderedH = rect?.height > 0 ? Math.round(rect.height) : (cur.heightPx || targets[cur.detent] || targets.half);
      const nextDetent = resolveNextDistinctPreset(
        renderedH,
        targets,
        CHAT_DETENTS,
        cur.detent,
        24,
      );
      setSheetLayoutState(sheetId, {
        heightPx: null,
        heightRatio: null,
        detent: nextDetent,
        ...(isChat ? { expanded: nextDetent === 'expanded' } : {}),
      });
    }
    const updated = getSheetLayoutState(sheetId);
    audioEngine.playClick((updated.detent === 'expanded' || updated.landscapePreset === 'wide') ? 740 : 620);
    applySheetLayoutUI(sheetId);
    if (isChat) autoResizeChatInput();
    if (state.activeSheet === sheetId && state.cameraPreset !== 'selfie') {
      transitionCamera(state.cameraPreset, false);
    }
    saveSessionState();
  });

  return true;
}

export function bindAllResizableSheets() {
  for (const sheetId of RESIZABLE_SHEET_IDS) {
    bindResizableSheet({ sheetId });
  }
}

// =========================================================================
// 2. DELEGATED DOUBLE-TAP / DOUBLE-CLICK SLIDER RESET (data-default)
// =========================================================================
export function resetRangeSliderToDefault(slider) {
  if (!slider || slider.tagName !== 'INPUT' || slider.type !== 'range') return false;
  const defVal = slider.dataset?.default ?? slider.getAttribute?.('data-default');
  if (defVal === null || defVal === undefined || defVal === '') return false;
  slider.value = String(defVal);
  slider.dispatchEvent(new Event('input', { bubbles: true }));
  slider.dispatchEvent(new Event('change', { bubbles: true }));
  audioEngine.playClick(760);
  showToast(`↺ Reset slider to default (${defVal})`);
  return true;
}

export function bindSliderDoubleTapReset(root = (typeof document !== 'undefined' ? document : null)) {
  if (!root || root.__aliceSliderResetBound) return false;
  root.__aliceSliderResetBound = true;

  root.addEventListener('dblclick', (e) => {
    const slider = e.target?.closest?.('input[type="range"][data-default]');
    if (!slider) return;
    e.preventDefault?.();
    resetRangeSliderToDefault(slider);
  });

  // Touch double-tap detection (<= 300ms between two stationary taps without dragging)
  const tapState = { target: null, downX: 0, downY: 0, moved: false, lastTapTarget: null, lastTapTime: 0 };
  root.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    const slider = e.target?.closest?.('input[type="range"][data-default]');
    if (!slider) {
      tapState.target = null;
      return;
    }
    tapState.target = slider;
    tapState.downX = e.clientX;
    tapState.downY = e.clientY;
    tapState.moved = false;
  }, { passive: true });

  root.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch' || !tapState.target) return;
    if (Math.hypot(e.clientX - tapState.downX, e.clientY - tapState.downY) > 10) {
      tapState.moved = true;
    }
  }, { passive: true });

  root.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'touch' || !tapState.target) return;
    const slider = tapState.target;
    const wasStationary = !tapState.moved;
    tapState.target = null;
    if (!wasStationary) {
      tapState.lastTapTarget = null;
      tapState.lastTapTime = 0;
      return;
    }
    const now = performance.now();
    if (tapState.lastTapTarget === slider && (now - tapState.lastTapTime) <= 300) {
      tapState.lastTapTarget = null;
      tapState.lastTapTime = 0;
      resetRangeSliderToDefault(slider);
    } else {
      tapState.lastTapTarget = slider;
      tapState.lastTapTime = now;
    }
  }, { passive: true });

  return true;
}

// =========================================================================
// 3. QUICK GUIDE & COMPANION STATUS MODAL + FIRST-RUN DISMISSIBLE HINT
// =========================================================================
export function dismissFirstRunGuideHint() {
  storageSet(FIRST_RUN_HINT_STORAGE_KEY, '1');
  const el = document.getElementById('first-run-guide-hint');
  if (el) el.classList.add('hidden');
}

export function initFirstRunGuideHint() {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('first-run-guide-hint');
  if (!el) return;
  const dismissed = storageGet(FIRST_RUN_HINT_STORAGE_KEY) === '1';
  el.classList.toggle('hidden', dismissed);
  document.getElementById('btn-first-run-open-guide')?.addEventListener('click', () => {
    dismissFirstRunGuideHint();
    openQuickGuideModal();
  });
  document.getElementById('btn-dismiss-first-run-hint')?.addEventListener('click', () => {
    audioEngine.playClick(540);
    dismissFirstRunGuideHint();
  });
}

export function renderQuickGuideModal() {
  const summaryEl = document.getElementById('quick-guide-active-summary');
  const listEl = document.getElementById('quick-guide-companions');
  const prof = getActiveCharacterProfile();
  const expr = EXPRESSION_MAP[state.expression] || EXPRESSION_MAP.warm;
  const outfitLabel = resolveOutfitMeta(prof, state.outfit)?.short || state.outfit;
  const lockStatus = state.referencePhoto ? '🔒 Face Lock Active' : '✨ Appearance Mode';
  if (summaryEl) {
    summaryEl.textContent = `${prof?.name || 'Alice'} • ${expr.emoji} ${expr.label} • ${outfitLabel} • ${lockStatus}`;
  }
  if (!listEl) return;
  const activeId = getActiveCharacterId();
  const profiles = listCharacterProfiles();
  listEl.innerHTML = '';
  profiles.forEach((p) => {
    const active = p.id === activeId;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.guideCharId = p.id;
    btn.setAttribute('aria-pressed', String(active));
    btn.className = `tap-btn shrink-0 px-2.5 py-1.5 rounded-full border text-xs font-semibold flex items-center gap-1 ${
      active
        ? 'bg-rose-500/35 border-rose-300/70 text-white'
        : 'bg-white/[0.06] border-white/12 text-amber-100/80'
    }`;
    btn.textContent = `${p.id === 'alice' ? '👩🏻' : '✨'} ${p.name}`;
    btn.addEventListener('click', async () => {
      if (p.id === getActiveCharacterId()) return;
      audioEngine.playClick(720);
      await switchActiveCharacterAndHydrate(p.id);
      renderQuickGuideModal();
      showToast(`Switched to ${p.name}`);
    });
    listEl.appendChild(btn);
  });
  renderMoodInspectorUI();
}

export function openQuickGuideModal({ guardMs = 450 } = {}) {
  mountSecondaryModals();
  dismissFirstRunGuideHint();
  armModalGhostClickGuard(guardMs);
  const modal = document.getElementById('quick-guide-modal');
  if (!modal) return false;
  renderQuickGuideModal();
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  return true;
}

export function closeQuickGuideModal() {
  state.uiCooldownUntil = performance.now() + 350;
  const modal = document.getElementById('quick-guide-modal');
  if (!modal) return false;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  return true;
}

export function toggleQuickGuideModal() {
  const modal = document.getElementById('quick-guide-modal');
  if (modal && !modal.classList.contains('hidden')) {
    return closeQuickGuideModal();
  }
  return openQuickGuideModal();
}

export function syncIdlePowerSaverUI() {
  if (typeof document === 'undefined') return;
  const capOn = Boolean(state.capFps30);
  const btn = document.getElementById('btn-toggle-idle-fps');
  const track = document.getElementById('idle-fps-track');
  if (btn) btn.setAttribute('aria-checked', String(capOn));
  if (track) track.classList.toggle('on', capOn);
}

export function toggleIdlePowerSaver(forceValue = null, { announce = true } = {}) {
  markActiveInteraction();
  const next = forceValue === null ? !state.capFps30 : Boolean(forceValue);
  state.capFps30 = next;
  state.idleThrottle30 = next;
  syncIdlePowerSaverUI();
  saveSessionState();
  if (announce) {
    showToast(next ? '🔋 Lock 30 FPS Cap ON (constant 30 FPS)' : '🔋 Lock 30 FPS Cap OFF (60 FPS active / 30 FPS idle)');
  }
  return next;
}

export function bindIdlePowerSaverToggle() {
  mountSecondaryModals();
  syncIdlePowerSaverUI();
  if (typeof window !== 'undefined' && !window.__aliceIdleWakeBound) {
    window.__aliceIdleWakeBound = true;
    const wake = () => markActiveInteraction();
    window.addEventListener('pointerdown', wake, { passive: true, capture: true });
    window.addEventListener('keydown', wake, { passive: true, capture: true });
    window.addEventListener('wheel', wake, { passive: true, capture: true });
  }
  const btn = document.getElementById('btn-toggle-idle-fps');
  if (!btn || btn.dataset.idleFpsBound === '1') return false;
  btn.dataset.idleFpsBound = '1';
  btn.addEventListener('click', () => {
    audioEngine.playClick(state.capFps30 ? 580 : 760);
    toggleIdlePowerSaver();
  });
  return true;
}

export function bindQuickGuideAndPropModals() {
  mountSecondaryModals();
  initFirstRunGuideHint();
  bindIdlePowerSaverToggle();
  document.getElementById('btn-top-identity')?.addEventListener('click', () => {
    audioEngine.playClick(700);
    openQuickGuideModal();
  });
  document.getElementById('btn-open-quick-guide-settings')?.addEventListener('click', () => {
    audioEngine.playClick(700);
    closeSettingsModal();
    openQuickGuideModal();
  });
  document.getElementById('btn-close-quick-guide')?.addEventListener('click', () => {
    audioEngine.playClick(560);
    closeQuickGuideModal();
  });
  document.getElementById('quick-guide-modal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeQuickGuideModal();
  });
  document.getElementById('btn-quick-guide-open-character')?.addEventListener('click', () => {
    audioEngine.playClick(700);
    closeQuickGuideModal();
    if (state.activeSheet !== 'face') setActiveSheet('face');
  });
  document.getElementById('btn-close-study-prop')?.addEventListener('click', () => {
    audioEngine.playClick(560);
    closeStudyPropPreviewModal();
  });
  document.getElementById('study-prop-modal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeStudyPropPreviewModal();
  });
}

// =========================================================================
// 4. EXPANDED DESKTOP KEYBOARD SHORTCUTS (Strict Input/Modal Guards)
// =========================================================================
export function resolveDesktopShortcutAction(event, { selfieActive = false } = {}) {
  if (!event) return null;
  const key = String(event.key || '');
  const keyLower = key.toLowerCase();
  const code = String(event.code || '');

  if (key === 'Escape') return 'back';
  if (event.ctrlKey || event.metaKey || event.altKey) return null;

  if (selfieActive && (code === 'Space' || key === ' ')) {
    return 'selfie_snap';
  }
  if (key === '?' || (code === 'Slash' && event.shiftKey)) return 'toggle_guide';
  if (key === '/' && !event.shiftKey) return 'focus_chat';
  if (key === ',' && !event.shiftKey) return 'toggle_settings';
  if (code === 'Digit1' || key === '1') return 'cam_desk';
  if (code === 'Digit2' || key === '2') return 'cam_closeup';
  if (code === 'Digit3' || key === '3') return 'cam_overview';
  if (code === 'KeyR' || keyLower === 'r') return 'cam_reset';
  if (code === 'KeyM' || keyLower === 'm') return 'toggle_music';
  if (code === 'KeyH' || keyLower === 'h') return 'toggle_telemetry';
  if (code === 'KeyP' || keyLower === 'p') return 'toggle_selfie';
  if (code === 'KeyC' || keyLower === 'c') return 'toggle_chat';
  if (code === 'KeyK' || keyLower === 'k') return 'toggle_character';
  if (code === 'KeyO' || keyLower === 'o') return 'toggle_room';
  if (code === 'KeyL' || keyLower === 'l') return 'toggle_lamp';
  if (code === 'KeyF' || keyLower === 'f') return 'toggle_fairy';
  if (code === 'KeyN' || keyLower === 'n') return 'cycle_rain';
  if (code === 'KeyV' || keyLower === 'v') return 'toggle_voice';
  return null;
}

function isEditableElement(el) {
  return Boolean(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/i.test(String(el.tagName || ''))));
}

export function bindDesktopShortcuts({ isShortcutAllowed, handleBackAction }) {
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      clearOrbitKeyStates();
      handleBackAction?.();
      return;
    }

    const editableFocused = isEditableElement(e.target) || isEditableElement(document.activeElement);
    // Allow `?` to toggle Quick Guide closed when it is open (unless typing in an input)
    if (!editableFocused && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const guideModal = document.getElementById('quick-guide-modal');
      if (guideModal && !guideModal.classList.contains('hidden') && (e.key === '?' || (e.code === 'Slash' && e.shiftKey))) {
        e.preventDefault();
        closeQuickGuideModal();
        return;
      }
      const settingsModal = document.getElementById('settings-modal');
      if (settingsModal && !settingsModal.classList.contains('hidden') && e.key === ',' && !e.shiftKey) {
        e.preventDefault();
        closeSettingsModal();
        return;
      }
    }

    if (!isShortcutAllowed(e)) {
      clearOrbitKeyStates();
      return;
    }

    const selfieActive = state.cameraPreset === 'selfie';
    const orbitAction = mapKeyboardEventToOrbitAction(e);
    if (orbitAction) {
      e.preventDefault();
      setOrbitKeyState(orbitAction, true);
      markActiveInteraction();
      return;
    }
    if (e.repeat) return;

    const action = resolveDesktopShortcutAction(e, { selfieActive });
    if (!action) return;

    if (action === 'selfie_snap') {
      e.preventDefault();
      capture916Selfie();
    } else if (action === 'cam_desk') {
      transitionCamera('desk', false);
      saveSessionState();
    } else if (action === 'cam_closeup') {
      transitionCamera('closeup', false);
      saveSessionState();
    } else if (action === 'cam_overview') {
      transitionCamera('overview', false);
      saveSessionState();
    } else if (action === 'cam_reset') {
      resetCameraToDefault();
      showToast('📷 Camera reset');
    } else if (action === 'toggle_music') {
      toggleAmbientAudio();
    } else if (action === 'toggle_telemetry') {
      toggleTelemetryHud();
    } else if (action === 'toggle_selfie') {
      if (selfieActive) exitSelfieMode();
      else enterSelfieMode();
    } else if (action === 'toggle_chat') {
      setActiveSheet('chat');
    } else if (action === 'focus_chat') {
      e.preventDefault();
      if (state.activeSheet !== 'chat') setActiveSheet('chat');
      chatInput?.focus?.();
    } else if (action === 'toggle_character') {
      setActiveSheet('face');
    } else if (action === 'toggle_room') {
      setActiveSheet('room');
    } else if (action === 'toggle_settings') {
      e.preventDefault();
      openSettingsModal();
    } else if (action === 'toggle_lamp') {
      toggleLamp();
    } else if (action === 'toggle_fairy') {
      toggleFairy();
    } else if (action === 'cycle_rain') {
      cycleRainMode();
    } else if (action === 'toggle_voice') {
      toggleVoiceReactions();
    } else if (action === 'toggle_guide') {
      e.preventDefault();
      toggleQuickGuideModal();
    }
  });

  document.addEventListener('keyup', (e) => {
    const orbitAction = mapKeyboardEventToOrbitAction(e);
    if (orbitAction) setOrbitKeyState(orbitAction, false);
  });
  window.addEventListener('blur', clearOrbitKeyStates);
}

appHooks.applySheetLayoutUI = applySheetLayoutUI;

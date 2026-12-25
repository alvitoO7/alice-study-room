// ============================================================================
// Photo Mode UI Controller (9:16 Capture, 1x/2x/3x Quality Tiers & Framing)
// Extracted from src/ui/roomAndStudioUI.js to maintain < 1,090-line headroom
// ============================================================================

import { mountSecondaryModals } from './secondaryModals.js';
import {
  state,
  appHooks,
  markActiveInteraction,
  saveSessionState,
  getActiveCharacterProfile,
  mapExprForMode,
} from '../character/statePersistence.js';
import { selectExpression } from '../character/portraitController.js';
import { audioEngine } from '../audio/voiceAndLofiAudio.js';
import {
  transitionCamera,
  capture916SelfieDataUrl,
  nudgeOrbitCamera,
} from '../scene/studyRoomV2.js';
import { hideSpeechBubble, showToast } from './toastAndOverlaysUI.js';
import { renderAllExpressionUIs } from './faceAndVoiceStudioUI.js';

export const PHOTO_QUALITY_TIERS = Object.freeze({
  1: Object.freeze({ tier: 1, width: 720, height: 1280, label: '1×', tag: '720×1280 Fast' }),
  2: Object.freeze({ tier: 2, width: 1080, height: 1920, label: '2×', tag: '1080×1920 HD' }),
  3: Object.freeze({ tier: 3, width: 1440, height: 2560, label: '3×', tag: '1440×2560 QHD+' }),
});

export function resolvePhotoQualityTier(requestedTier = 2, { lowRamMode = false, graphicsQuality = 'auto' } = {}) {
  const isLiteCap = Boolean(lowRamMode || graphicsQuality === 'lite');
  const maxTier = isLiteCap ? 2 : 3;
  const raw = Number(requestedTier);
  const normalized = raw === 1 ? 1 : (raw === 3 ? 3 : 2);
  const effectiveTier = Math.min(normalized, maxTier);
  const spec = PHOTO_QUALITY_TIERS[effectiveTier] || PHOTO_QUALITY_TIERS[2];
  return {
    ...spec,
    requestedTier: normalized,
    maxTier,
    capped: normalized > maxTier,
    isLiteCap,
  };
}

let activeFramingPreset = 'selfie';

export function updatePhotoModeControlsUI() {
  const resolved = resolvePhotoQualityTier(state.photoQualityTier ?? 2, {
    lowRamMode: state.lowRamMode,
    graphicsQuality: state.graphicsQuality,
  });

  document.querySelectorAll('.photo-tier-btn').forEach((btn) => {
    const tier = Number(btn.dataset.photoTier);
    const active = tier === resolved.tier;
    const disabledByLite = tier === 3 && resolved.isLiteCap;
    btn.classList.toggle('active', active);
    btn.classList.toggle('opacity-45', disabledByLite);
    btn.setAttribute('aria-pressed', String(active));
    btn.disabled = disabledByLite;
    btn.title = disabledByLite ? '3× QHD+ capped to 2× HD in Lite / Low-RAM mode' : (PHOTO_QUALITY_TIERS[tier]?.tag || '');
  });

  const capNote = document.getElementById('photo-tier-note');
  if (capNote) {
    capNote.textContent = resolved.isLiteCap ? 'Lite 2× max' : resolved.tag;
  }

  document.querySelectorAll('.photo-frame-btn').forEach((btn) => {
    const active = btn.dataset.photoFrame === activeFramingPreset;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

export function setPhotoQualityTier(tier) {
  const resolved = resolvePhotoQualityTier(tier, {
    lowRamMode: state.lowRamMode,
    graphicsQuality: state.graphicsQuality,
  });
  state.photoQualityTier = resolved.tier;
  audioEngine.playClick(680 + resolved.tier * 40);
  updatePhotoModeControlsUI();
  saveSessionState();
  if (resolved.capped) {
    showToast('📸 2× HD max in Lite / Low-RAM mode');
  }
  return resolved;
}

export function applyPhotoFramingPreset(preset = 'selfie') {
  const map = { portrait: 'selfie', selfie: 'selfie', desk: 'desk', wide: 'overview', overview: 'overview' };
  const target = map[preset] || 'selfie';
  activeFramingPreset = target;
  audioEngine.playClick(660);
  transitionCamera(target, false);
  updatePhotoModeControlsUI();
}

export function nudgePhotoFraming({ dAzimuth = 0, dPolar = 0, dZoom = 0 } = {}) {
  audioEngine.playClick(640);
  nudgeOrbitCamera({ dAzimuth, dPolar, dZoom });
}

export function resetPhotoFraming() {
  activeFramingPreset = 'selfie';
  audioEngine.playClick(720);
  transitionCamera('selfie', false);
  updatePhotoModeControlsUI();
}

export function enterSelfieMode() {
  markActiveInteraction();
  if (state.cameraPreset !== 'selfie') state.preSelfieCameraPreset = state.cameraPreset;
  appHooks.setActiveSheet?.(null);
  hideSpeechBubble();
  activeFramingPreset = 'selfie';
  transitionCamera('selfie', false);
  audioEngine.playChime();

  document.getElementById('selfie-overlay')?.classList.add('visible');
  document.getElementById('quick-expr-strip')?.classList.add('strip-hidden');
  ['top-hud', 'bottom-nav'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.style.opacity = '0';
      el.style.visibility = 'hidden';
    }
  });

  selectExpression(mapExprForMode('happy'), { generateIfMissing: false, silent: true });
  renderAllExpressionUIs();
  updatePhotoModeControlsUI();
}

export function exitSelfieMode() {
  markActiveInteraction();
  document.getElementById('selfie-overlay')?.classList.remove('visible');
  document.getElementById('quick-expr-strip')?.classList.remove('strip-hidden');
  ['top-hud', 'bottom-nav'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.style.opacity = '1';
      el.style.visibility = 'visible';
    }
  });
  transitionCamera(state.preSelfieCameraPreset || 'desk', false);
}

export function capture916Selfie() {
  mountSecondaryModals();
  audioEngine.playShutter();
  const flash = document.getElementById('shutter-flash');
  if (flash) {
    flash.style.opacity = '0.92';
    setTimeout(() => { flash.style.opacity = '0'; }, 85);
  }

  const resolved = resolvePhotoQualityTier(state.photoQualityTier ?? 2, {
    lowRamMode: state.lowRamMode,
    graphicsQuality: state.graphicsQuality,
  });
  const pngUrl = capture916SelfieDataUrl({ qualityTier: resolved.tier });
  if (!pngUrl) return;
  const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const safeName = String(getActiveCharacterProfile()?.name || 'alice')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'alice';
  const prevImg = document.getElementById('selfie-preview-img');
  if (prevImg) prevImg.src = pngUrl;
  const titleEl = document.getElementById('selfie-preview-title');
  if (titleEl) titleEl.textContent = `📸 9:16 Photo (${resolved.label} · ${resolved.width}×${resolved.height})`;
  const dl = document.getElementById('btn-download-selfie');
  if (dl) {
    dl.href = pngUrl;
    dl.download = `${safeName}-photo-${resolved.width}x${resolved.height}-${state.expression}-${ts}.png`;
  }
  const statusEl = document.getElementById('selfie-save-status');
  if (statusEl) {
    statusEl.textContent = '';
    statusEl.classList.add('hidden');
  }

  const modal = document.getElementById('selfie-preview-modal');
  modal?.classList.remove('hidden');
  modal?.classList.add('flex');
}

export function bindPhotoModeControls() {
  document.querySelectorAll('.photo-tier-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      setPhotoQualityTier(Number(btn.dataset.photoTier));
    });
  });
  document.querySelectorAll('.photo-frame-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyPhotoFramingPreset(btn.dataset.photoFrame);
    });
  });
  document.getElementById('btn-photo-zoom-in')?.addEventListener('click', () => nudgePhotoFraming({ dZoom: -0.10 }));
  document.getElementById('btn-photo-zoom-out')?.addEventListener('click', () => nudgePhotoFraming({ dZoom: 0.12 }));
  document.getElementById('btn-photo-pan-left')?.addEventListener('click', () => nudgePhotoFraming({ dAzimuth: -0.12 }));
  document.getElementById('btn-photo-pan-right')?.addEventListener('click', () => nudgePhotoFraming({ dAzimuth: 0.12 }));
  document.getElementById('btn-photo-reset-frame')?.addEventListener('click', resetPhotoFraming);
  updatePhotoModeControlsUI();
}

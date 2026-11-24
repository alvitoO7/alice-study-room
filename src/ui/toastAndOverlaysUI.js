// ============================================================================
// Toast Notifications, 3D Speech Bubble, Portrait Loader & Ghost-Click Guard
// (Leaf UI overlay module — imports zero sibling UI modules)
// ============================================================================
import * as THREE from 'three';
import { EXPRESSION_MAP, formatChatRichText } from '../character/aliceCatalog.js';
import {
  state,
  isSideBySideLandscape,
  isCompactLandscape,
  getLandscapeSheetWidthPx,
} from '../character/statePersistence.js';
import { getSceneHandles } from '../scene/studyRoomV2.js';

const _overlayHeadVec = new THREE.Vector3();
const _overlayMidVec = new THREE.Vector3();
let _speechInnerBound = false;

function ensureSpeechDismissBound() {
  if (_speechInnerBound || typeof document === 'undefined') return;
  const btn = document.getElementById('speech-bubble-inner');
  if (btn && typeof btn.addEventListener === 'function') {
    btn.addEventListener('click', hideSpeechBubble);
    _speechInnerBound = true;
  }
}

export function setPortraitLoading(isLoading, label = 'Painting Alice...') {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('portrait-loader');
  const lbl = document.getElementById('portrait-loader-label');
  if (lbl) lbl.textContent = label;
  if (el) el.style.opacity = isLoading ? '1' : '0';
}

export function updateMoodBadgeUI(exprKey) {
  if (typeof document === 'undefined') return;
  const info = EXPRESSION_MAP[exprKey] || EXPRESSION_MAP.warm;
  const badge = document.getElementById('speech-mood-badge');
  if (badge) badge.textContent = `${info.emoji} ${info.label}`;
}

export function showSpeechBubble(text, moodKey = state.expression, duration = 7500) {
  if (state.cameraPreset === 'selfie' || state.activeSheet === 'chat') return;
  if (typeof document === 'undefined') return;
  ensureSpeechDismissBound();
  updateMoodBadgeUI(moodKey);
  const speechEl = document.getElementById('speech-bubble');
  const speechTxt = document.getElementById('speech-bubble-text');
  if (speechTxt) speechTxt.innerHTML = formatChatRichText(text);
  if (speechEl) speechEl.classList.add('visible');
  clearTimeout(state.speechTimer);
  state.speechTimer = setTimeout(hideSpeechBubble, duration);
}

export function hideSpeechBubble() {
  if (typeof document === 'undefined') return;
  document.getElementById('speech-bubble')?.classList.remove('visible');
}

export function update3DOverlays() {
  if (typeof document === 'undefined') return;
  ensureSpeechDismissBound();
  const { alicePivotGroup, camera } = getSceneHandles();
  if (!alicePivotGroup || !camera) return;

  const speechEl = document.getElementById('speech-bubble');
  const portraitLoaderEl = document.getElementById('portrait-loader');

  if (speechEl?.classList.contains('visible')) {
    _overlayHeadVec.set(0, 0.96 * state.portraitScale, 0);
    alicePivotGroup.localToWorld(_overlayHeadVec);
    _overlayHeadVec.project(camera);
    const x = (_overlayHeadVec.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-_overlayHeadVec.y * 0.5 + 0.5) * window.innerHeight;
    const landscapeSideOpen = isSideBySideLandscape() && Boolean(state.activeSheet);
    const compactLandscape = isCompactLandscape();
    const sheetW = landscapeSideOpen ? getLandscapeSheetWidthPx() : 0;
    const minX = compactLandscape ? 128 : 150;
    const maxX = landscapeSideOpen
      ? Math.max(minX, (window.innerWidth - sheetW) - (compactLandscape ? 115 : 135))
      : window.innerWidth - 150;
    const minY = compactLandscape ? 76 : 120;
    const maxY = window.innerHeight - (compactLandscape ? 72 : 160);
    speechEl.style.left = `${Math.max(minX, Math.min(maxX, x))}px`;
    speechEl.style.top = `${Math.max(minY, Math.min(maxY, y))}px`;
  }

  if (state.generatingSlots.size > 0 && portraitLoaderEl) {
    _overlayMidVec.set(0, 0.54 * state.portraitScale, 0.05);
    alicePivotGroup.localToWorld(_overlayMidVec);
    _overlayMidVec.project(camera);
    portraitLoaderEl.style.left = `${(_overlayMidVec.x * 0.5 + 0.5) * window.innerWidth}px`;
    portraitLoaderEl.style.top = `${(-_overlayMidVec.y * 0.5 + 0.5) * window.innerHeight}px`;
  }
}

export function showToast(msg) {
  if (typeof document === 'undefined') return;
  const wrap = document.getElementById('toast-container');
  if (!wrap) return;
  const el = document.createElement('div');
  el.className = 'glass-pill px-3.5 py-2 rounded-full text-xs font-medium text-amber-50 text-center transition-all duration-250 opacity-0 translate-y-2';
  el.textContent = msg;
  wrap.appendChild(el);
  requestAnimationFrame(() => el.classList.remove('opacity-0', 'translate-y-2'));
  setTimeout(() => {
    el.classList.add('opacity-0', '-translate-y-2');
    setTimeout(() => el.remove(), 300);
  }, 2600);
}

export function armModalGhostClickGuard(ms = 450) {
  const until = performance.now() + Math.max(0, Number(ms) || 450);
  state.modalGhostGuardUntil = Math.max(Number(state.modalGhostGuardUntil) || 0, until);
  return state.modalGhostGuardUntil;
}

export function isModalGhostClickBlocked(nowMs = performance.now()) {
  return nowMs < (Number(state.modalGhostGuardUntil) || 0);
}

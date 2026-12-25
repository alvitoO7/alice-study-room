// ============================================================================
// Toast Notifications, 3D Speech Bubble, Portrait Loader & Ghost-Click Guard
// (Leaf UI overlay module — imports zero sibling UI modules)
// ============================================================================
import * as THREE from 'three';
import {
  EXPRESSION_MAP,
  formatChatRichText,
  formatClockDisplay,
  getCurrentScheduleSlot,
  getScheduleItemForDate,
} from '../character/aliceCatalog.js';
import {
  state,
  appHooks,
  getActiveCharacterProfile,
  isSideBySideLandscape,
  isCompactLandscape,
  getLandscapeSheetWidthPx,
} from '../character/statePersistence.js';
import { getSceneHandles } from '../scene/studyRoomV2.js';
import { mountSecondaryModals } from './secondaryModals.js';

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
    const deskClearMaxY = compactLandscape
      ? Math.round(window.innerHeight * 0.46)
      : Math.round(window.innerHeight * 0.48);
    const maxY = Math.max(minY, Math.min(deskClearMaxY, window.innerHeight - (compactLandscape ? 92 : 220)));
    speechEl.style.left = `${Math.max(minX, Math.min(maxX, x))}px`;
    speechEl.style.top = `${Math.max(minY, Math.min(maxY, y))}px`;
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

export function closeStudyPropPreviewModal() {
  state.uiCooldownUntil = performance.now() + 350;
  const modal = document.getElementById('study-prop-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

export function openStudyPropPreviewModal(propId = 'laptop', { guardMs = 450 } = {}) {
  mountSecondaryModals();
  armModalGhostClickGuard(guardMs);
  const modal = document.getElementById('study-prop-modal');
  const titleEl = document.getElementById('study-prop-title');
  const subEl = document.getElementById('study-prop-subtitle');
  const bodyEl = document.getElementById('study-prop-body');
  if (!modal || !bodyEl) return;

  const isNotebook = propId === 'notebook';
  const prof = getActiveCharacterProfile();
  const name = prof?.name || 'Alice';
  const now = new Date();
  const fmt = formatClockDisplay(now);
  const item = getScheduleItemForDate(now, prof);

  if (titleEl) titleEl.textContent = isNotebook ? '📓 Schedule & Study Log' : '💻 Study Desk Preview';
  if (subEl) {
    subEl.textContent = isNotebook
      ? `${fmt.dateText} • ${fmt.time12}`
      : `Focus companion hook for ${name}`;
  }

  bodyEl.innerHTML = isNotebook
    ? `
      <div class="rounded-2xl border border-amber-300/25 bg-white/[0.04] p-3 space-y-1.5">
        <div class="font-semibold text-amber-50">Current Study Slot: ${item.day}</div>
        <div class="text-rose-200/90 font-medium">${item.vibe}</div>
        <p class="text-amber-100/75 leading-snug">${item.desc}</p>
      </div>
      <div class="rounded-2xl border border-white/10 bg-black/20 p-3 space-y-1">
        <div class="font-semibold text-amber-50">Saved Memories &amp; Study Notes</div>
        <div class="text-amber-100/70">${state.memories.length} saved long-term memories for ${name}. Full VAD Mood Log &amp; Check-Ins arrive in Milestone 6.</div>
      </div>
      <div class="grid grid-cols-2 gap-2 pt-1">
        <button id="btn-prop-open-schedule" type="button" class="tap-btn py-2 px-3 rounded-xl bg-rose-500/30 border border-rose-300/45 font-semibold text-white">📓 Weekly Schedule</button>
        <button id="btn-prop-open-memory" type="button" class="tap-btn py-2 px-3 rounded-xl bg-white/[0.08] border border-white/15 font-semibold text-amber-50">🧠 Memory &amp; Notes</button>
      </div>
    `
    : `
      <div class="rounded-2xl border border-rose-300/25 bg-rose-500/[0.06] p-3 space-y-1.5">
        <div class="font-semibold text-amber-50">🍅 Pomodoro &amp; Study Notes (Milestone 6 Ready)</div>
        <p class="text-amber-100/80 leading-snug">Double-tapping the 3D laptop is wired as your quick Study Desk launcher for offline Pomodoro sprints, break reminders, and live desk notes with ${name}.</p>
      </div>
      <div class="grid grid-cols-2 gap-2 pt-1">
        <button id="btn-prop-start-study-chat" type="button" class="tap-btn py-2 px-3 rounded-xl bg-rose-500/30 border border-rose-300/45 font-semibold text-white">💬 Study in Chat</button>
        <button id="btn-prop-open-schedule" type="button" class="tap-btn py-2 px-3 rounded-xl bg-white/[0.08] border border-white/15 font-semibold text-amber-50">📓 Weekly Schedule</button>
      </div>
    `;

  bodyEl.querySelector('#btn-prop-open-schedule')?.addEventListener('click', (e) => {
    if (isModalGhostClickBlocked()) {
      e.preventDefault();
      return;
    }
    closeStudyPropPreviewModal();
    appHooks.openScheduleModal?.(getCurrentScheduleSlot().tab);
  });
  bodyEl.querySelector('#btn-prop-open-memory')?.addEventListener('click', (e) => {
    if (isModalGhostClickBlocked()) {
      e.preventDefault();
      return;
    }
    closeStudyPropPreviewModal();
    appHooks.openSettingsModal?.('memory');
  });
  bodyEl.querySelector('#btn-prop-start-study-chat')?.addEventListener('click', (e) => {
    if (isModalGhostClickBlocked()) {
      e.preventDefault();
      return;
    }
    closeStudyPropPreviewModal();
    if (state.activeSheet !== 'chat') appHooks.setActiveSheet?.('chat');
    document.getElementById('chat-input')?.focus?.();
  });

  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

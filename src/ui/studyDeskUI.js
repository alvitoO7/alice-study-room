// =========================================================================
// STUDY DESK (POMODORO / FLOWTIME + LIVE 3D LAPTOP NOTE) & WELLNESS NOTEBOOK
// (3 BILINGUAL EN/ID GUIDED CHECK-INS + 2D MOOD WEATHER + SAFE JSON/CSV EXPORT)
// Acyclic UI module; 1 Hz DOM countdown NEVER calls markActiveInteraction().
// =========================================================================

import {
  state,
  appHooks,
  getActiveCharacterId,
  getActiveCharacterProfile,
  saveAffectiveState,
} from '../character/statePersistence.js';
import {
  POMODORO_PRESETS,
  POMODORO_MODE_ORDER,
  syncPomodoroFromActiveCharacter,
  setPomodoroMode,
  startPomodoroFocus,
  pausePomodoroTimer,
  resumePomodoroTimer,
  resetPomodoroTimer,
  startEarnedBreak,
  takeFlowtimeBreak,
  extendFocusOvertime,
  tickPomodoroTimer,
  updateLaptopNote,
  pinStepToLaptopNote,
  saveWindDownBulletsToLaptopNote,
  getPomodoroSnapshot,
  getLaptopScreenViewModel,
} from '../study/pomodoroEngine.js';
import {
  getMoodLogEntries,
  isAutoLogMoodFromChatEnabled,
  setAutoLogMoodFromChat,
  deleteMoodLogEntry,
  clearMoodLog,
  getMoodWeatherSummary,
  exportMoodLogToJson,
  exportMoodLogToCsv,
} from '../study/moodLogStore.js';
import {
  UNSTUCK_FRICTION_OPTIONS,
  VENT_EMOTION_CHIPS,
  WIND_DOWN_BREATH_PHASES,
  runUnstuckCheckIn,
  runVentCheckIn,
  runWindDownCheckIn,
} from '../study/guidedCheckInEngine.js';
import { updateLaptopScreenTexture } from '../engine/proceduralTextures.js';
import { audioEngine } from '../audio/voiceAndLofiAudio.js';
import {
  showToast,
  closeStudyPropPreviewModal,
  isModalGhostClickBlocked,
} from './toastAndOverlaysUI.js';
import { sendChatMessage } from './modalsAndChatUI.js';

const _studyUi = {
  activeProp: 'laptop',        // 'laptop' | 'notebook'
  notebookTab: 'checkins',     // 'checkins' | 'weather'
  activeCheckIn: 'unstuck',    // 'unstuck' | 'vent' | 'winddown'
  lang: 'en',                  // 'en' | 'id'
  unstuckFriction: 'too_big',
  ventChip: 'overwhelmed',
  ventPrivacy: true,
  ventTimerSec: 0,
  ventIntervalId: null,
  breathIntervalId: null,
  breathRunning: false,
  breathCycle: 0,
  breathPhaseIdx: 0,
  breathSecLeft: 0,
  didBreathing: false,
  lastCheckInResult: null,
  tickerId: null,
};

function _studyUiEsc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function _studyUiIsLite() {
  return Boolean(state.lowRamMode || state.graphicsQuality === 'lite');
}

function _studyUiTextToBase64(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function _studyUiSlug(name) {
  return String(name || 'alice').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'alice';
}

function _studyUiDownloadDataUrl(dataUrl, filename) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function _studyUiCopyFallback(text, label) {
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.setClipboardText === 'function') {
      if (window.AndroidBridge.setClipboardText(text)) {
        showToast(`📋 Copied ${label} to clipboard`);
        return true;
      }
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(() => showToast(`📋 Copied ${label} to clipboard`)).catch(() => {});
      return true;
    }
  } catch (_) {}
  return false;
}

export function syncLaptopScreenFromState({ force = false } = {}) {
  const vm = getLaptopScreenViewModel(Date.now());
  return updateLaptopScreenTexture(vm, { isLite: _studyUiIsLite(), force });
}

function _studyUiEnsureCornerHud() {
  if (typeof document === 'undefined') return null;
  let hud = document.getElementById('study-timer-hud');
  if (!hud) {
    hud = document.createElement('button');
    hud.id = 'study-timer-hud';
    hud.type = 'button';
    hud.className = 'tap-btn hidden';
    hud.setAttribute('aria-label', 'Open Study Desk Focus Timer');
    hud.title = 'Open Study Desk Focus Timer';
    hud.innerHTML = '<span class="study-hud-dot" aria-hidden="true"></span><span id="study-hud-label">25:00</span>';
    hud.addEventListener('click', () => {
      openStudyPropModal('laptop', { guardMs: 120 });
    });
    document.body.appendChild(hud);
  }
  return hud;
}

function _studyUiRefreshCornerHud(snap) {
  const hud = _studyUiEnsureCornerHud();
  if (!hud) return;
  if (!snap || snap.phase === 'idle') {
    hud.classList.add('hidden');
    return;
  }
  hud.classList.remove('hidden', 'study-hud-break', 'study-hud-done', 'study-hud-paused');
  if (snap.phase === 'break' || snap.phase === 'break_done') hud.classList.add('study-hud-break');
  if (snap.phase === 'awaiting_decision') hud.classList.add('study-hud-done');
  if (!snap.running && (snap.phase === 'focus' || snap.phase === 'break')) hud.classList.add('study-hud-paused');
  const lbl = hud.querySelector('#study-hud-label');
  if (lbl) {
    if (snap.phase === 'awaiting_decision') lbl.textContent = 'Sprint Done!';
    else if (snap.phase === 'break_done') lbl.textContent = 'Break Done';
    else if (snap.phase === 'break') lbl.textContent = `Break ${snap.displayMMSS}`;
    else lbl.textContent = `${snap.preset.isFlowtime ? 'Flow ' : ''}${snap.displayMMSS}`;
  }
}

function _studyUiStopSubTimers() {
  if (_studyUi.ventIntervalId) {
    clearInterval(_studyUi.ventIntervalId);
    _studyUi.ventIntervalId = null;
  }
  if (_studyUi.breathIntervalId) {
    clearInterval(_studyUi.breathIntervalId);
    _studyUi.breathIntervalId = null;
    _studyUi.breathRunning = false;
  }
}

function _studyUiIsModalOpen() {
  const modal = document.getElementById('study-prop-modal');
  return Boolean(modal && !modal.classList.contains('hidden'));
}

function _studyUiStartBackgroundTicker() {
  if (_studyUi.tickerId || typeof window === 'undefined') return;
  // Lightweight 1 Hz DOM countdown; strictly NEVER calls markActiveInteraction() so Idle 30 FPS stays intact
  _studyUi.tickerId = window.setInterval(() => {
    const res = tickPomodoroTimer(Date.now());
    _studyUiRefreshCornerHud(res.snapshot);

    if (res.completedFocus) {
      try { audioEngine.playChime(); } catch (_) {}
      showToast('🍅 Focus sprint complete — start a soft break or stay in flow (+5 min)');
      syncLaptopScreenFromState({ force: true });
      if (_studyUiIsModalOpen() && _studyUi.activeProp === 'laptop') {
        _studyUiRenderModalBody();
      }
      return;
    }
    if (res.completedBreak) {
      try { audioEngine.playClockChime(); } catch (_) {}
      showToast('🌿 Break wrapped up — ready whenever you are');
      syncLaptopScreenFromState({ force: true });
      if (_studyUiIsModalOpen() && _studyUi.activeProp === 'laptop') {
        _studyUiRenderModalBody();
      }
      return;
    }

    // Update 3D laptop canvas at most once per whole-minute change (<= 1/min)
    if (res.wholeMinuteChanged) {
      syncLaptopScreenFromState();
    }

    // Update modal MM:SS readout in place without rebuilding inputs
    if (_studyUiIsModalOpen() && _studyUi.activeProp === 'laptop') {
      const clockEl = document.getElementById('study-clock-readout');
      if (clockEl) clockEl.textContent = res.snapshot.displayMMSS;
      const flowBtn = document.getElementById('btn-pomo-flow-break');
      if (flowBtn) flowBtn.textContent = `☕ Take Break (${res.snapshot.earnedBreakMinutes}m)`;
    }
  }, 1000);
}

function _studyUiBuildLaptopMarkup(snap, companionName) {
  const modePills = POMODORO_MODE_ORDER.map((id) => {
    const p = POMODORO_PRESETS[id];
    const active = snap.mode === id ? 'active' : '';
    return `<button type="button" data-pomo-mode="${p.id}" class="study-mode-pill tap-btn ${active}"><div>${_studyUiEsc(p.label)}</div><div class="text-amber-100/60">${_studyUiEsc(p.subtitle)}</div></button>`;
  }).join('');

  let phaseTitle = snap.preset.isFlowtime ? 'Flowtime Count-Up' : `${snap.preset.label} Focus`;
  if (snap.phase === 'break') phaseTitle = 'Soft Break';
  else if (snap.phase === 'awaiting_decision') phaseTitle = 'Sprint Complete';
  else if (snap.phase === 'break_done') phaseTitle = 'Break Complete';

  let actionButtons = '';
  if (snap.phase === 'awaiting_decision') {
    actionButtons = `
      <div class="grid grid-cols-2 gap-2">
        <button id="btn-pomo-start-break" type="button" class="tap-btn py-2 px-3 rounded-xl bg-emerald-500/25 border border-emerald-300/45 font-semibold text-emerald-100">☕ Start ${snap.earnedBreakMinutes}m Break</button>
        <button id="btn-pomo-overtime" type="button" class="tap-btn py-2 px-3 rounded-xl bg-amber-500/20 border border-amber-300/35 font-semibold text-amber-200">+5 min (Stay in Flow)</button>
      </div>`;
  } else if (snap.phase === 'focus' && snap.running) {
    actionButtons = snap.preset.isFlowtime
      ? `<div class="grid grid-cols-3 gap-1.5">
           <button id="btn-pomo-flow-break" type="button" class="tap-btn py-2 px-2 rounded-xl bg-emerald-500/25 border border-emerald-300/45 font-semibold text-emerald-100">☕ Take Break (${snap.earnedBreakMinutes}m)</button>
           <button id="btn-pomo-pause" type="button" class="tap-btn py-2 px-2 rounded-xl bg-white/[0.08] border border-white/15 font-semibold text-amber-50">⏸ Pause</button>
           <button id="btn-pomo-reset" type="button" class="tap-btn py-2 px-2 rounded-xl bg-white/[0.06] border border-white/10 font-semibold text-amber-100/80">↺ Reset</button>
         </div>`
      : `<div class="grid grid-cols-2 gap-2">
           <button id="btn-pomo-pause" type="button" class="tap-btn py-2 px-3 rounded-xl bg-white/[0.08] border border-white/15 font-semibold text-amber-50">⏸ Pause</button>
           <button id="btn-pomo-reset" type="button" class="tap-btn py-2 px-3 rounded-xl bg-white/[0.06] border border-white/10 font-semibold text-amber-100/80">↺ Reset</button>
         </div>`;
  } else if (snap.phase === 'break' && snap.running) {
    actionButtons = `
      <div class="grid grid-cols-2 gap-2">
        <button id="btn-pomo-pause" type="button" class="tap-btn py-2 px-3 rounded-xl bg-white/[0.08] border border-white/15 font-semibold text-amber-50">⏸ Pause Break</button>
        <button id="btn-pomo-start" type="button" class="tap-btn py-2 px-3 rounded-xl bg-rose-500/25 border border-rose-300/45 font-semibold text-white">▶ Next Focus</button>
      </div>`;
  } else if ((snap.phase === 'focus' || snap.phase === 'break') && !snap.running) {
    actionButtons = `
      <div class="grid grid-cols-2 gap-2">
        <button id="btn-pomo-resume" type="button" class="tap-btn py-2 px-3 rounded-xl bg-rose-500/30 border border-rose-300/45 font-semibold text-white">▶ Resume</button>
        <button id="btn-pomo-reset" type="button" class="tap-btn py-2 px-3 rounded-xl bg-white/[0.06] border border-white/10 font-semibold text-amber-100/80">↺ Reset</button>
      </div>`;
  } else {
    actionButtons = `
      <button id="btn-pomo-start" type="button" class="tap-btn w-full py-2 px-3 rounded-xl bg-rose-500/30 border border-rose-300/45 font-semibold text-white">▶ Start ${snap.preset.isFlowtime ? 'Flowtime Session' : `${snap.preset.focusMinutes}m Focus Sprint`}</button>`;
  }

  const noteBulletsText = (snap.laptopNote.bullets || []).join('\n');
  const r = snap.rhythm;

  return `
    <div class="grid grid-cols-2 gap-1.5">
      <button type="button" data-study-prop-switch="laptop" class="study-tab-pill tap-btn active">💻 Study Desk</button>
      <button type="button" data-study-prop-switch="notebook" class="study-tab-pill tap-btn">📓 Check-Ins &amp; Mood</button>
    </div>

    <div class="rounded-2xl border border-amber-300/35 bg-white/[0.04] p-3 space-y-2.5">
      <div class="grid grid-cols-2 gap-1.5">${modePills}</div>
      <div class="rounded-2xl bg-black/25 border border-white/10 p-3 text-center space-y-1">
        <div class="text-xs font-semibold uppercase tracking-wider text-amber-200">${_studyUiEsc(phaseTitle)}</div>
        <div id="study-clock-readout" class="study-clock-readout font-mono">${_studyUiEsc(snap.displayMMSS)}</div>
        <div class="text-xs text-amber-100/70">${_studyUiEsc(snap.finishAnchor || `Zero-API offline timer with ${companionName}`)}</div>
      </div>
      ${actionButtons}
    </div>

    <div class="rounded-2xl border border-white/10 bg-black/25 p-3 space-y-1.5">
      <div class="flex items-center justify-between gap-2">
        <span class="font-semibold text-amber-50">🌿 Rolling Study Rhythm</span>
        <span class="text-xs text-emerald-200 font-semibold">${r.activeDaysLast7} of 7 days</span>
      </div>
      <div class="grid grid-cols-3 gap-1.5 text-center">
        <div class="rounded-xl bg-white/[0.04] border border-white/10 py-1.5 px-1">
          <div class="font-semibold text-amber-50">${r.sprintsToday}</div>
          <div class="text-amber-100/65">Today</div>
        </div>
        <div class="rounded-xl bg-white/[0.04] border border-white/10 py-1.5 px-1">
          <div class="font-semibold text-amber-50">${r.focusedMinutesToday}m</div>
          <div class="text-amber-100/65">Focused</div>
        </div>
        <div class="rounded-xl bg-white/[0.04] border border-white/10 py-1.5 px-1">
          <div class="font-semibold text-amber-50">${r.lifetimeSprints}</div>
          <div class="text-amber-100/65">Lifetime</div>
        </div>
      </div>
      <p class="text-xs text-amber-100/65">Rest days never break your progress — rhythm stays gentle.</p>
    </div>

    <div class="rounded-2xl border border-white/10 bg-white/[0.04] p-3 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="font-semibold text-amber-50">🖥️ Live 3D Laptop Note</span>
        <button id="btn-save-laptop-note" type="button" class="tap-btn px-2.5 py-1 rounded-xl bg-emerald-500/25 border border-emerald-300/45 text-xs font-semibold text-emerald-100">Save to 3D</button>
      </div>
      <input id="study-note-title" type="text" maxlength="40" value="${_studyUiEsc(snap.laptopNote.title)}" placeholder="Session title (max 40 chars)" aria-label="Laptop note title" class="w-full bg-black/35 border border-white/15 focus:border-rose-400/70 focus:outline-none rounded-xl px-2.5 py-1.5 text-xs text-amber-50 placeholder-amber-100/45" />
      <textarea id="study-note-bullets" rows="3" placeholder="Up to 4 short bullets (1 per line, max 52 chars each)..." aria-label="Laptop note bullets" class="bio-textarea w-full bg-black/35 border border-white/15 focus:border-rose-400/70 focus:outline-none rounded-xl px-2.5 py-1.5 text-xs text-amber-50 placeholder-amber-100/45">${_studyUiEsc(noteBulletsText)}</textarea>
    </div>

    <div class="grid grid-cols-2 gap-2">
      <button id="btn-study-open-schedule" type="button" class="tap-btn py-2 px-3 rounded-xl bg-white/[0.08] border border-white/15 font-semibold text-amber-50">📅 Weekly Schedule</button>
      <button id="btn-study-open-chat" type="button" class="tap-btn py-2 px-3 rounded-xl bg-white/[0.08] border border-white/15 font-semibold text-amber-50">💬 Study in Chat</button>
    </div>
  `;
}

function _studyUiBuildWeatherSvg(summary) {
  const w = 280;
  const h = 176;
  const pad = 20;
  const plotW = w - pad * 2;
  const plotH = h - pad * 2;
  const cx = pad + plotW / 2;
  const cy = pad + plotH / 2;

  const dots = (summary.recentPoints || []).map((pt, idx, arr) => {
    const px = (pad + pt.xNorm * plotW).toFixed(1);
    const py = (pad + pt.yNorm * plotH).toFixed(1);
    const isLatest = idx === arr.length - 1;
    const r = isLatest ? 6 : 3.8;
    const stroke = isLatest ? '#ffffff' : 'rgba(16,12,20,0.85)';
    const sw = isLatest ? 2 : 1;
    return `<circle cx="${px}" cy="${py}" r="${r}" fill="${pt.weather.color}" stroke="${stroke}" stroke-width="${sw}" opacity="${isLatest ? '1' : '0.82'}"><title>${_studyUiEsc(pt.weather.label)} (${_studyUiEsc(pt.tag)})</title></circle>`;
  }).join('');

  return `
    <svg viewBox="0 0 ${w} ${h}" class="study-weather-svg" role="img" aria-label="2D Mood Weather Map">
      <rect x="0" y="0" width="${w}" height="${h}" rx="14" fill="rgba(12,8,18,0.65)" stroke="rgba(255,255,255,0.12)" />
      <rect x="${pad}" y="${pad}" width="${plotW / 2}" height="${plotH / 2}" fill="rgba(244,114,182,0.08)" />
      <rect x="${cx}" y="${pad}" width="${plotW / 2}" height="${plotH / 2}" fill="rgba(251,191,36,0.08)" />
      <rect x="${pad}" y="${cy}" width="${plotW / 2}" height="${plotH / 2}" fill="rgba(147,197,253,0.08)" />
      <rect x="${cx}" y="${cy}" width="${plotW / 2}" height="${plotH / 2}" fill="rgba(52,211,153,0.08)" />
      <line x1="${cx}" y1="${pad}" x2="${cx}" y2="${h - pad}" stroke="rgba(255,255,255,0.16)" stroke-dasharray="3 3" />
      <line x1="${pad}" y1="${cy}" x2="${w - pad}" y2="${cy}" stroke="rgba(255,255,255,0.16)" stroke-dasharray="3 3" />
      <text x="${pad + 6}" y="${pad + 13}" fill="#fbcfe8" font-size="9" font-weight="600">🌧️ Stretched / 🔥 Fired Up</text>
      <text x="${w - pad - 6}" y="${pad + 13}" text-anchor="end" fill="#fde68a" font-size="9" font-weight="600">☀️ Bright</text>
      <text x="${pad + 6}" y="${h - pad - 6}" fill="#bfdbfe" font-size="9" font-weight="600">🌙 Low Battery</text>
      <text x="${w - pad - 6}" y="${h - pad - 6}" text-anchor="end" fill="#a7f3d0" font-size="9" font-weight="600">🌿 Calm &amp; Steady</text>
      ${dots || `<text x="${cx}" y="${cy + 3}" text-anchor="middle" fill="rgba(254,243,199,0.55)" font-size="10">Check in or chat to plot your mood weather</text>`}
    </svg>
  `;
}

function _studyUiBuildCheckInsMarkup(companionName) {
  const isId = _studyUi.lang === 'id';
  let body = '';

  if (_studyUi.activeCheckIn === 'unstuck') {
    const pills = UNSTUCK_FRICTION_OPTIONS.map((opt) => {
      const active = _studyUi.unstuckFriction === opt.id ? 'active' : '';
      return `<button type="button" data-unstuck-friction="${opt.id}" class="study-chip-btn tap-btn ${active}">${_studyUiEsc(isId ? opt.idLabel : opt.en)}</button>`;
    }).join('');
    const chosen = UNSTUCK_FRICTION_OPTIONS.find((o) => o.id === _studyUi.unstuckFriction) || UNSTUCK_FRICTION_OPTIONS[0];
    body = `
      <div class="rounded-2xl border border-amber-300/35 bg-white/[0.04] p-3 space-y-2.5">
        <div class="font-semibold text-amber-50">${isId ? '🌱 Bantu mulai lagi (30–60d)' : '🌱 Help me get unstuck (30–60s)'}</div>
        <div class="flex flex-wrap gap-1.5">${pills}</div>
        <p class="text-xs text-amber-100/75 leading-snug">${_studyUiEsc(isId ? chosen.hintId : chosen.hintEn)}</p>
        <input id="checkin-unstuck-step" type="text" maxlength="52" placeholder="${isId ? '1 langkah super kecil 2 menit (cth: buka bab 3)' : 'One tiny 2-min step (e.g. open chapter 3)'}" class="w-full bg-black/35 border border-white/15 focus:border-rose-400/70 focus:outline-none rounded-xl px-2.5 py-2 text-xs text-amber-50 placeholder-amber-100/45" />
        <div class="grid grid-cols-2 gap-2">
          <button id="btn-unstuck-pin-sprint" type="button" class="tap-btn py-2 px-2 rounded-xl bg-rose-500/30 border border-rose-300/45 font-semibold text-white">📌 ${isId ? 'Pin & Sprint 15m' : 'Pin & 15m Sprint'}</button>
          <button id="btn-unstuck-pin-only" type="button" class="tap-btn py-2 px-2 rounded-xl bg-white/[0.08] border border-white/15 font-semibold text-amber-50">📌 ${isId ? 'Simpan ke Laptop' : 'Just Pin'}</button>
        </div>
      </div>`;
  } else if (_studyUi.activeCheckIn === 'vent') {
    const chips = VENT_EMOTION_CHIPS.map((c) => {
      const active = _studyUi.ventChip === c.id ? 'active' : '';
      return `<button type="button" data-vent-chip="${c.id}" class="study-chip-btn tap-btn ${active}">${_studyUiEsc(isId ? c.idLabel : c.en)}</button>`;
    }).join('');
    body = `
      <div class="rounded-2xl border border-rose-300/40 bg-white/[0.04] p-3 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <span class="font-semibold text-amber-50">${isId ? '🤍 Curhat 30 detik' : '🤍 30-second vent'}</span>
          <button id="btn-vent-timer" type="button" class="tap-btn px-2.5 py-1 rounded-full bg-white/[0.08] border border-white/15 text-xs font-semibold text-amber-200">${_studyUi.ventTimerSec > 0 ? `⏱ ${_studyUi.ventTimerSec}s` : (isId ? '⏱ Mulai 30d' : '⏱ Start 30s')}</button>
        </div>
        <textarea id="checkin-vent-text" rows="3" maxlength="280" placeholder="${isId ? 'Tulis apa saja yang lagi berat. Kamu boleh selesai lebih cepat...' : 'Let it out freely — you can finish early anytime, zero advice given...'}" class="bio-textarea w-full bg-black/35 border border-white/15 focus:border-rose-400/70 focus:outline-none rounded-xl px-2.5 py-2 text-xs text-amber-50 placeholder-amber-100/45"></textarea>
        <div class="flex flex-wrap gap-1.5">${chips}</div>
        <label class="flex items-center gap-2 text-xs text-amber-100/80 cursor-pointer">
          <input id="checkin-vent-privacy" type="checkbox" class="reset-target-cb" ${_studyUi.ventPrivacy ? 'checked' : ''} />
          <span>${isId ? 'Simpan mood saja, jangan simpan teks curhat' : "Log mood only, don't store vent text"}</span>
        </label>
        <button id="btn-vent-submit" type="button" class="tap-btn w-full py-2 px-3 rounded-xl bg-rose-500/30 border border-rose-300/45 font-semibold text-white">🤍 ${isId ? 'Selesai & Validasi' : 'Finish Vent'}</button>
      </div>`;
  } else {
    const breathNote = state.reducedMotion
      ? (isId ? 'Panduan tenang (Reduced Motion): Tarik 4d · Tahan 4d · Hembus 6d (3 siklus)' : 'Calm text guide (Reduced Motion): Inhale 4s · Hold 4s · Exhale 6s (3 cycles)')
      : (isId ? 'Opsional: 3 siklus napas lembut 4-4-6' : 'Optional: 3 gentle 4-4-6 breathing cycles');
    body = `
      <div class="rounded-2xl border border-emerald-300/35 bg-white/[0.04] p-3 space-y-2.5">
        <div class="font-semibold text-amber-50">${isId ? '🌙 Tenang sebelum tidur' : '🌙 Wind down tonight'}</div>
        <div class="space-y-1.5">
          <label class="block text-xs text-amber-100/70">${isId ? 'Parkir 1–3 poin untuk besok di 3D Laptop:' : 'Park 1–3 tomorrow bullets onto the 3D Laptop:'}</label>
          <input id="winddown-b1" type="text" maxlength="52" placeholder="${isId ? '1. Poin kecil besok...' : '1. Tomorrow priority...'}" class="w-full bg-black/35 border border-white/15 focus:border-rose-400/70 focus:outline-none rounded-xl px-2.5 py-1.5 text-xs text-amber-50 placeholder-amber-100/45" />
          <input id="winddown-b2" type="text" maxlength="52" placeholder="${isId ? '2. Opsional...' : '2. Optional...'}" class="w-full bg-black/35 border border-white/15 focus:border-rose-400/70 focus:outline-none rounded-xl px-2.5 py-1.5 text-xs text-amber-50 placeholder-amber-100/45" />
          <input id="winddown-b3" type="text" maxlength="52" placeholder="${isId ? '3. Opsional...' : '3. Optional...'}" class="w-full bg-black/35 border border-white/15 focus:border-rose-400/70 focus:outline-none rounded-xl px-2.5 py-1.5 text-xs text-amber-50 placeholder-amber-100/45" />
        </div>
        <div class="rounded-xl bg-black/25 border border-white/10 p-2.5 flex items-center justify-between gap-2.5">
          <div class="min-w-0 space-y-1">
            <div id="winddown-breath-status" class="text-xs font-semibold text-emerald-200">${_studyUiEsc(breathNote)}</div>
            <button id="btn-winddown-breath" type="button" class="tap-btn px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-300/35 text-xs font-semibold text-emerald-100">${_studyUi.breathRunning ? (isId ? 'Hentikan' : 'Stop') : (isId ? '🌬️ Mulai 4-4-6' : '🌬️ Start 4-4-6')}</button>
          </div>
          <div id="winddown-breath-ring" class="study-breath-ring shrink-0" aria-hidden="true">4-4-6</div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <button id="btn-winddown-dim" type="button" class="tap-btn py-2 px-2 rounded-xl bg-white/[0.08] border border-white/15 font-semibold text-amber-50">🌙 ${isId ? 'Malam + Hujan' : 'Night + Rain'}</button>
          <button id="btn-winddown-save" type="button" class="tap-btn py-2 px-2 rounded-xl bg-emerald-500/25 border border-emerald-300/45 font-semibold text-emerald-100">✓ ${isId ? 'Simpan & Tutup Hari' : 'Save Wind-Down'}</button>
        </div>
      </div>`;
  }

  const resultBlock = _studyUi.lastCheckInResult
    ? `<div class="rounded-2xl border border-emerald-300/35 bg-emerald-500/10 p-3 space-y-2">
         <p class="text-xs text-amber-50 leading-snug">${_studyUiEsc(_studyUi.lastCheckInResult.message)}</p>
         <button id="btn-checkin-handoff" type="button" class="tap-btn w-full py-1.5 px-3 rounded-xl bg-rose-500/25 border border-rose-300/40 text-xs font-semibold text-white">💬 ${isId ? `Obrolkan bareng ${_studyUiEsc(companionName)}` : `Talk it through with ${_studyUiEsc(companionName)}`}</button>
       </div>`
    : '';

  return `
    <div class="grid grid-cols-3 gap-1.5">
      <button type="button" data-checkin-kind="unstuck" class="study-tab-pill tap-btn ${_studyUi.activeCheckIn === 'unstuck' ? 'active' : ''}">${isId ? '🌱 Mulai' : '🌱 Unstuck'}</button>
      <button type="button" data-checkin-kind="vent" class="study-tab-pill tap-btn ${_studyUi.activeCheckIn === 'vent' ? 'active' : ''}">${isId ? '🤍 Curhat' : '🤍 30s Vent'}</button>
      <button type="button" data-checkin-kind="winddown" class="study-tab-pill tap-btn ${_studyUi.activeCheckIn === 'winddown' ? 'active' : ''}">${isId ? '🌙 Malam' : '🌙 Wind Down'}</button>
    </div>
    ${body}
    ${resultBlock}
  `;
}

function _studyUiBuildWeatherMarkup() {
  const entries = getMoodLogEntries();
  const summary = getMoodWeatherSummary(entries);
  const autoLog = isAutoLogMoodFromChatEnabled();
  const w = summary.latestWeather;

  const rawRows = entries.slice().reverse().slice(0, 24).map((e) => {
    const dt = new Date(e.ts);
    const label = `${String(dt.getMonth() + 1).padStart(2, '0')}/${String(dt.getDate()).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
    const noteLine = e.note ? `<div class="text-amber-100/70 truncate">${_studyUiEsc(e.note)}</div>` : '';
    return `
      <div class="flex items-start justify-between gap-2 rounded-xl bg-black/25 border border-white/10 px-2.5 py-1.5">
        <div class="min-w-0">
          <div class="text-amber-50 font-semibold">${_studyUiEsc(label)} · ${_studyUiEsc(e.tag)} <span class="text-amber-100/60 font-normal">(${_studyUiEsc(e.src)})</span></div>
          <div class="font-mono text-amber-200">V ${e.v.toFixed(2)} · A ${e.a.toFixed(2)} · C ${e.d.toFixed(2)}</div>
          ${noteLine}
        </div>
        <button type="button" data-del-mood="${_studyUiEsc(e.id)}" aria-label="Delete mood entry" class="tap-btn shrink-0 w-6 h-6 rounded-full bg-white/10 text-amber-100 flex items-center justify-center">✕</button>
      </div>`;
  }).join('');

  return `
    <div class="rounded-2xl border border-amber-300/35 bg-white/[0.04] p-3 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <div>
          <div class="font-semibold text-amber-50">${_studyUiEsc(w.emoji)} ${_studyUiEsc(w.label)}</div>
          <div class="text-xs text-amber-100/70">${_studyUiEsc(w.hint)} · ${summary.count} logged</div>
        </div>
      </div>
      ${_studyUiBuildWeatherSvg(summary)}
      <button id="btn-toggle-autolog-mood" type="button" role="switch" aria-checked="${autoLog ? 'true' : 'false'}" class="tap-btn w-full p-2.5 rounded-xl border border-white/15 bg-black/25 flex items-center justify-between gap-2 text-left">
        <div class="min-w-0">
          <div class="font-semibold text-amber-50">Auto-log mood snapshots from chat</div>
          <div class="text-xs text-amber-100/65">Saves quiet V/A/C weather points locally (max 180)</div>
        </div>
        <span class="toggle-track ${autoLog ? 'on' : ''} shrink-0" aria-hidden="true"><span class="toggle-thumb"></span></span>
      </button>
    </div>

    <details id="mood-raw-accordion" class="rounded-2xl border border-white/15 bg-white/[0.04] p-3 space-y-2">
      <summary class="cursor-pointer font-semibold text-amber-50 select-none">🔍 Inspect Raw VAD &amp; Export (${entries.length}/180)</summary>
      <div class="grid grid-cols-2 gap-2 pt-2">
        <button id="btn-export-mood-json" type="button" class="tap-btn py-2 px-2.5 rounded-xl bg-white/[0.08] border border-white/15 font-semibold text-amber-50">⬇ Export JSON</button>
        <button id="btn-export-mood-csv" type="button" class="tap-btn py-2 px-2.5 rounded-xl bg-emerald-500/25 border border-emerald-300/45 font-semibold text-emerald-100">📊 Export CSV</button>
      </div>
      <div class="space-y-1.5 max-h-44 overflow-y-auto custom-scroll pt-1">
        ${rawRows || '<div class="text-xs text-amber-100/60 py-2 text-center">No mood entries logged yet.</div>'}
      </div>
      ${entries.length > 0 ? '<button id="btn-clear-mood-log" type="button" class="tap-btn w-full py-1.5 px-3 rounded-xl bg-rose-500/20 border border-rose-300/40 font-semibold text-rose-100">🗑 Clear Mood Log</button>' : ''}
    </details>
  `;
}

function _studyUiBuildNotebookMarkup(companionName) {
  return `
    <div class="grid grid-cols-2 gap-1.5">
      <button type="button" data-study-prop-switch="laptop" class="study-tab-pill tap-btn">💻 Study Desk</button>
      <button type="button" data-study-prop-switch="notebook" class="study-tab-pill tap-btn active">📓 Check-Ins &amp; Mood</button>
    </div>
    <div class="flex items-center justify-between gap-2">
      <div class="flex gap-1.5">
        <button type="button" data-nb-tab="checkins" class="study-chip-btn tap-btn ${_studyUi.notebookTab === 'checkins' ? 'active' : ''}">✨ Guided Check-Ins</button>
        <button type="button" data-nb-tab="weather" class="study-chip-btn tap-btn ${_studyUi.notebookTab === 'weather' ? 'active' : ''}">🌦️ Mood Weather</button>
      </div>
      <div class="flex gap-1" role="group" aria-label="Check-in language">
        <button type="button" data-checkin-lang="en" class="study-chip-btn tap-btn ${_studyUi.lang === 'en' ? 'active' : ''}">EN</button>
        <button type="button" data-checkin-lang="id" class="study-chip-btn tap-btn ${_studyUi.lang === 'id' ? 'active' : ''}">ID</button>
      </div>
    </div>
    ${_studyUi.notebookTab === 'checkins' ? _studyUiBuildCheckInsMarkup(companionName) : _studyUiBuildWeatherMarkup()}
  `;
}

function _studyUiBindModalEvents(bodyEl, companionName) {
  // Top Laptop / Notebook switcher
  bodyEl.querySelectorAll('[data-study-prop-switch]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      if (isModalGhostClickBlocked()) { e.preventDefault(); return; }
      _studyUiStopSubTimers();
      _studyUi.activeProp = btn.getAttribute('data-study-prop-switch') === 'notebook' ? 'notebook' : 'laptop';
      _studyUi.lastCheckInResult = null;
      _studyUiRenderModalBody();
    });
  });

  if (_studyUi.activeProp === 'laptop') {
    bodyEl.querySelectorAll('[data-pomo-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setPomodoroMode(btn.getAttribute('data-pomo-mode'));
        audioEngine.playClick(720);
        syncLaptopScreenFromState({ force: true });
        _studyUiRefreshCornerHud(getPomodoroSnapshot());
        _studyUiRenderModalBody();
      });
    });

    bodyEl.querySelector('#btn-pomo-start')?.addEventListener('click', () => {
      const snap = startPomodoroFocus(Date.now());
      audioEngine.playClick(780);
      syncLaptopScreenFromState({ force: true });
      _studyUiRefreshCornerHud(snap);
      _studyUiRenderModalBody();
    });
    bodyEl.querySelector('#btn-pomo-pause')?.addEventListener('click', () => {
      const snap = pausePomodoroTimer(Date.now());
      audioEngine.playClick(540);
      syncLaptopScreenFromState({ force: true });
      _studyUiRefreshCornerHud(snap);
      _studyUiRenderModalBody();
    });
    bodyEl.querySelector('#btn-pomo-resume')?.addEventListener('click', () => {
      const snap = resumePomodoroTimer(Date.now());
      audioEngine.playClick(760);
      syncLaptopScreenFromState({ force: true });
      _studyUiRefreshCornerHud(snap);
      _studyUiRenderModalBody();
    });
    bodyEl.querySelector('#btn-pomo-reset')?.addEventListener('click', () => {
      const snap = resetPomodoroTimer();
      audioEngine.playClick(480);
      syncLaptopScreenFromState({ force: true });
      _studyUiRefreshCornerHud(snap);
      _studyUiRenderModalBody();
    });
    bodyEl.querySelector('#btn-pomo-flow-break')?.addEventListener('click', () => {
      const snap = takeFlowtimeBreak(Date.now());
      audioEngine.playChime();
      syncLaptopScreenFromState({ force: true });
      _studyUiRefreshCornerHud(snap);
      showToast(`☕ Earned ${snap.earnedBreakMinutes}m break — rest your eyes!`);
      _studyUiRenderModalBody();
    });
    bodyEl.querySelector('#btn-pomo-start-break')?.addEventListener('click', () => {
      const snap = startEarnedBreak(Date.now());
      audioEngine.playClick(700);
      syncLaptopScreenFromState({ force: true });
      _studyUiRefreshCornerHud(snap);
      _studyUiRenderModalBody();
    });
    bodyEl.querySelector('#btn-pomo-overtime')?.addEventListener('click', () => {
      const snap = extendFocusOvertime(5, Date.now());
      audioEngine.playClick(820);
      syncLaptopScreenFromState({ force: true });
      _studyUiRefreshCornerHud(snap);
      showToast('⚡ +5 min added — staying in flow!');
      _studyUiRenderModalBody();
    });

    bodyEl.querySelector('#btn-save-laptop-note')?.addEventListener('click', () => {
      const title = bodyEl.querySelector('#study-note-title')?.value || '';
      const rawBullets = bodyEl.querySelector('#study-note-bullets')?.value || '';
      const bullets = rawBullets.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 4);
      updateLaptopNote({ title, bullets });
      syncLaptopScreenFromState({ force: true });
      audioEngine.playClick(760);
      showToast('🖥️ Updated 3D Laptop Note');
    });

    bodyEl.querySelector('#btn-study-open-schedule')?.addEventListener('click', (e) => {
      if (isModalGhostClickBlocked()) { e.preventDefault(); return; }
      closeStudyPropPreviewModal();
      appHooks.openScheduleModal?.();
    });
    bodyEl.querySelector('#btn-study-open-chat')?.addEventListener('click', (e) => {
      if (isModalGhostClickBlocked()) { e.preventDefault(); return; }
      closeStudyPropPreviewModal();
      if (state.activeSheet !== 'chat') appHooks.setActiveSheet?.('chat');
      document.getElementById('chat-input')?.focus?.();
    });
    return;
  }

  // Notebook mode events
  bodyEl.querySelectorAll('[data-nb-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      _studyUiStopSubTimers();
      _studyUi.notebookTab = btn.getAttribute('data-nb-tab') === 'weather' ? 'weather' : 'checkins';
      _studyUiRenderModalBody();
    });
  });
  bodyEl.querySelectorAll('[data-checkin-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      _studyUi.lang = btn.getAttribute('data-checkin-lang') === 'id' ? 'id' : 'en';
      _studyUiRenderModalBody();
    });
  });
  bodyEl.querySelectorAll('[data-checkin-kind]').forEach((btn) => {
    btn.addEventListener('click', () => {
      _studyUiStopSubTimers();
      _studyUi.activeCheckIn = btn.getAttribute('data-checkin-kind') || 'unstuck';
      _studyUi.lastCheckInResult = null;
      _studyUiRenderModalBody();
    });
  });
  bodyEl.querySelectorAll('[data-unstuck-friction]').forEach((btn) => {
    btn.addEventListener('click', () => {
      _studyUi.unstuckFriction = btn.getAttribute('data-unstuck-friction') || 'too_big';
      _studyUiRenderModalBody();
    });
  });
  bodyEl.querySelectorAll('[data-vent-chip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      _studyUi.ventChip = btn.getAttribute('data-vent-chip') || 'overwhelmed';
      _studyUiRenderModalBody();
    });
  });
  bodyEl.querySelector('#checkin-vent-privacy')?.addEventListener('change', (e) => {
    _studyUi.ventPrivacy = Boolean(e.target.checked);
  });

  // Check-In 1: Unstuck
  const handleUnstuck = (startSprint) => {
    const step = bodyEl.querySelector('#checkin-unstuck-step')?.value || '';
    const res = runUnstuckCheckIn({
      frictionId: _studyUi.unstuckFriction,
      tinyStep: step,
      lang: _studyUi.lang,
      companionName,
    });
    if (res.stepToPin) {
      pinStepToLaptopNote(res.stepToPin);
    }
    if (startSprint) {
      const snap = startPomodoroFocus(Date.now(), '15_3');
      _studyUiRefreshCornerHud(snap);
      syncLaptopScreenFromState({ force: true });
      audioEngine.playChime();
      showToast(`🍅 Pinned to 3D Laptop & started 15m sprint`);
      _studyUi.activeProp = 'laptop';
      _studyUiRenderModalBody();
      return;
    }
    syncLaptopScreenFromState({ force: true });
    audioEngine.playClick(760);
    _studyUi.lastCheckInResult = { message: res.message, handoffPrompt: res.handoffPrompt };
    _studyUiRenderModalBody();
  };
  bodyEl.querySelector('#btn-unstuck-pin-sprint')?.addEventListener('click', () => handleUnstuck(true));
  bodyEl.querySelector('#btn-unstuck-pin-only')?.addEventListener('click', () => handleUnstuck(false));

  // Check-In 2: 30s Vent
  bodyEl.querySelector('#btn-vent-timer')?.addEventListener('click', () => {
    if (_studyUi.ventIntervalId) {
      clearInterval(_studyUi.ventIntervalId);
      _studyUi.ventIntervalId = null;
      _studyUi.ventTimerSec = 0;
      const btn = bodyEl.querySelector('#btn-vent-timer');
      if (btn) btn.textContent = _studyUi.lang === 'id' ? '⏱ Mulai 30d' : '⏱ Start 30s';
      return;
    }
    _studyUi.ventTimerSec = 30;
    const btn = bodyEl.querySelector('#btn-vent-timer');
    if (btn) btn.textContent = '⏱ 30s';
    _studyUi.ventIntervalId = window.setInterval(() => {
      _studyUi.ventTimerSec = Math.max(0, _studyUi.ventTimerSec - 1);
      const b = document.getElementById('btn-vent-timer');
      if (b) b.textContent = _studyUi.ventTimerSec > 0 ? `⏱ ${_studyUi.ventTimerSec}s` : '✓ 30s';
      if (_studyUi.ventTimerSec <= 0) {
        clearInterval(_studyUi.ventIntervalId);
        _studyUi.ventIntervalId = null;
      }
    }, 1000);
  });

  bodyEl.querySelector('#btn-vent-submit')?.addEventListener('click', () => {
    _studyUiStopSubTimers();
    const ventText = bodyEl.querySelector('#checkin-vent-text')?.value || '';
    const privacy = Boolean(bodyEl.querySelector('#checkin-vent-privacy')?.checked);
    _studyUi.ventPrivacy = privacy;
    const res = runVentCheckIn({
      ventText,
      chipId: _studyUi.ventChip,
      privacyMoodOnly: privacy,
      lang: _studyUi.lang,
      companionName,
      affectiveState: state.affective,
    });
    saveAffectiveState();
    audioEngine.playClick(640);
    _studyUi.lastCheckInResult = { message: res.validationMessage, handoffPrompt: res.handoffPrompt };
    _studyUiRenderModalBody();
  });

  // Check-In 3: Wind Down + 4-4-6 breathing
  bodyEl.querySelector('#btn-winddown-breath')?.addEventListener('click', () => {
    if (_studyUi.breathRunning) {
      _studyUiStopSubTimers();
      _studyUiRenderModalBody();
      return;
    }
    _studyUi.breathRunning = true;
    _studyUi.breathCycle = 1;
    _studyUi.breathPhaseIdx = 0;
    _studyUi.breathSecLeft = WIND_DOWN_BREATH_PHASES[0].seconds;
    const updateBreathDom = () => {
      const phase = WIND_DOWN_BREATH_PHASES[_studyUi.breathPhaseIdx];
      const statusEl = document.getElementById('winddown-breath-status');
      const ringEl = document.getElementById('winddown-breath-ring');
      if (statusEl) {
        const lbl = _studyUi.lang === 'id' ? phase.idLabel : phase.en;
        statusEl.textContent = `Cycle ${_studyUi.breathCycle}/3 · ${lbl} (${_studyUi.breathSecLeft}s)`;
      }
      if (ringEl) {
        ringEl.classList.remove('inhale', 'hold', 'exhale');
        if (!state.reducedMotion) ringEl.classList.add(phase.id);
        ringEl.textContent = `${_studyUi.breathSecLeft}s`;
      }
    };
    updateBreathDom();
    _studyUi.breathIntervalId = window.setInterval(() => {
      _studyUi.breathSecLeft -= 1;
      if (_studyUi.breathSecLeft <= 0) {
        _studyUi.breathPhaseIdx += 1;
        if (_studyUi.breathPhaseIdx >= WIND_DOWN_BREATH_PHASES.length) {
          _studyUi.breathPhaseIdx = 0;
          _studyUi.breathCycle += 1;
          if (_studyUi.breathCycle > 3) {
            _studyUi.didBreathing = true;
            _studyUiStopSubTimers();
            const s = document.getElementById('winddown-breath-status');
            if (s) s.textContent = _studyUi.lang === 'id' ? '✓ 3 siklus selesai — napasmu lebih tenang' : '✓ 3 cycles complete — nice and steady';
            const r = document.getElementById('winddown-breath-ring');
            if (r) { r.classList.remove('inhale', 'hold', 'exhale'); r.textContent = '✓'; }
            return;
          }
        }
        _studyUi.breathSecLeft = WIND_DOWN_BREATH_PHASES[_studyUi.breathPhaseIdx].seconds;
      }
      updateBreathDom();
    }, 1000);
  });

  bodyEl.querySelector('#btn-winddown-dim')?.addEventListener('click', () => {
    appHooks.applyNightAndRainPreset?.();
    showToast('🌙 Dimmed room to Night + Soft Rain');
  });

  bodyEl.querySelector('#btn-winddown-save')?.addEventListener('click', () => {
    _studyUiStopSubTimers();
    const bullets = [
      bodyEl.querySelector('#winddown-b1')?.value || '',
      bodyEl.querySelector('#winddown-b2')?.value || '',
      bodyEl.querySelector('#winddown-b3')?.value || '',
    ].map((s) => s.trim()).filter(Boolean);
    if (bullets.length > 0) {
      saveWindDownBulletsToLaptopNote(bullets);
      syncLaptopScreenFromState({ force: true });
    }
    const res = runWindDownCheckIn({
      tomorrowBullets: bullets,
      didBreathing: _studyUi.didBreathing,
      lang: _studyUi.lang,
      companionName,
    });
    audioEngine.playClick(620);
    _studyUi.lastCheckInResult = { message: res.message, handoffPrompt: res.handoffPrompt };
    _studyUiRenderModalBody();
  });

  // Explicit 1-turn Check-In Chat Handoff (uses existing sendChatMessage, 0 edits to modalsAndChatUI.js)
  bodyEl.querySelector('#btn-checkin-handoff')?.addEventListener('click', () => {
    const promptText = _studyUi.lastCheckInResult?.handoffPrompt || '';
    if (!promptText) return;
    _studyUiStopSubTimers();
    closeStudyPropPreviewModal();
    if (state.activeSheet !== 'chat') appHooks.setActiveSheet?.('chat');
    sendChatMessage(promptText);
  });

  // Mood Weather & Safe Export controls
  bodyEl.querySelector('#btn-toggle-autolog-mood')?.addEventListener('click', () => {
    const next = setAutoLogMoodFromChat(!isAutoLogMoodFromChatEnabled());
    showToast(next ? '🌦️ Auto-logging chat mood snapshots ON' : '🌦️ Auto-logging chat mood snapshots OFF');
    _studyUiRenderModalBody();
  });

  bodyEl.querySelectorAll('[data-del-mood]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deleteMoodLogEntry(btn.getAttribute('data-del-mood'));
      _studyUiRenderModalBody();
    });
  });

  bodyEl.querySelector('#btn-clear-mood-log')?.addEventListener('click', () => {
    clearMoodLog();
    showToast('🗑 Mood log cleared');
    _studyUiRenderModalBody();
  });

  bodyEl.querySelector('#btn-export-mood-json')?.addEventListener('click', () => {
    const prof = getActiveCharacterProfile();
    const jsonText = exportMoodLogToJson(getMoodLogEntries(), {
      characterId: getActiveCharacterId(),
      characterName: prof?.name || 'Alice',
    });
    const filename = `${_studyUiSlug(prof?.name || 'alice')}-mood-log.json`;
    if (window.AndroidBridge && typeof window.AndroidBridge.saveBackupJson === 'function') {
      window.AndroidBridge.saveBackupJson(jsonText, filename);
      return;
    }
    try {
      _studyUiDownloadDataUrl(`data:application/json;charset=utf-8;base64,${_studyUiTextToBase64(jsonText)}`, filename);
      showToast(`⬇ Exported ${filename}`);
    } catch (_) {
      _studyUiCopyFallback(jsonText, 'Mood JSON');
    }
  });

  bodyEl.querySelector('#btn-export-mood-csv')?.addEventListener('click', () => {
    const prof = getActiveCharacterProfile();
    const csvText = exportMoodLogToCsv(getMoodLogEntries());
    const filename = `${_studyUiSlug(prof?.name || 'alice')}-mood-log.csv`;
    if (window.AndroidBridge && typeof window.AndroidBridge.saveCsvToDownloads === 'function') {
      window.AndroidBridge.saveCsvToDownloads(csvText, filename);
      return;
    }
    try {
      _studyUiDownloadDataUrl(`data:text/csv;charset=utf-8;base64,${_studyUiTextToBase64(csvText)}`, filename);
      showToast(`📊 Exported ${filename}`);
    } catch (_) {
      _studyUiCopyFallback(csvText, 'Mood CSV');
    }
  });
}

function _studyUiRenderModalBody() {
  const modal = document.getElementById('study-prop-modal');
  const titleEl = document.getElementById('study-prop-title');
  const subEl = document.getElementById('study-prop-subtitle');
  const bodyEl = document.getElementById('study-prop-body');
  if (!modal || !bodyEl) return;

  const prof = getActiveCharacterProfile();
  const companionName = prof?.name || 'Alice';
  const snap = syncPomodoroFromActiveCharacter();

  if (_studyUi.activeProp === 'notebook') {
    if (titleEl) titleEl.textContent = '📓 Guided Check-Ins & Mood Weather';
    if (subEl) subEl.textContent = `Offline micro-interventions & mood map with ${companionName}`;
    bodyEl.innerHTML = _studyUiBuildNotebookMarkup(companionName);
  } else {
    if (titleEl) titleEl.textContent = '💻 Study Desk & Focus Timer';
    if (subEl) subEl.textContent = `Offline Pomodoro, Flowtime & Live 3D Laptop Notes · ${companionName}`;
    bodyEl.innerHTML = _studyUiBuildLaptopMarkup(snap, companionName);
  }

  _studyUiBindModalEvents(bodyEl, companionName);
}

export function openStudyPropModal(propId = 'laptop') {
  _studyUiStopSubTimers();
  _studyUi.activeProp = propId === 'notebook' ? 'notebook' : 'laptop';
  _studyUi.lastCheckInResult = null;
  _studyUiRenderModalBody();
  const modal = document.getElementById('study-prop-modal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
}

export function initStudyDeskUI() {
  syncPomodoroFromActiveCharacter();
  _studyUiEnsureCornerHud();
  _studyUiRefreshCornerHud(getPomodoroSnapshot());
  _studyUiStartBackgroundTicker();
  syncLaptopScreenFromState({ force: true });
}

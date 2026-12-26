// =========================================================================
// OFFLINE POMODORO & FLOWTIME ENGINE + ROLLING RHYTHM + LIVE LAPTOP NOTE
// Pure domain module (imports statePersistence.js only; strictly acyclic)
// =========================================================================

import {
  state,
  normalizeStudyDeskState,
  saveAllCharactersToStorage,
} from '../character/statePersistence.js';

export const POMODORO_PRESETS = Object.freeze({
  '15_3': Object.freeze({
    id: '15_3',
    label: '15 / 3',
    subtitle: 'Quick Start',
    focusMinutes: 15,
    breakMinutes: 3,
    isFlowtime: false,
  }),
  '25_5': Object.freeze({
    id: '25_5',
    label: '25 / 5',
    subtitle: 'Classic',
    focusMinutes: 25,
    breakMinutes: 5,
    isFlowtime: false,
  }),
  '50_10': Object.freeze({
    id: '50_10',
    label: '50 / 10',
    subtitle: 'Deep Work',
    focusMinutes: 50,
    breakMinutes: 10,
    isFlowtime: false,
  }),
  flowtime: Object.freeze({
    id: 'flowtime',
    label: 'Flowtime',
    subtitle: 'Count-Up',
    focusMinutes: 0,
    breakMinutes: 5,
    isFlowtime: true,
  }),
});

export const POMODORO_MODE_ORDER = Object.freeze(['15_3', '25_5', '50_10', 'flowtime']);

const _pomoRuntime = {
  phase: 'idle', // 'idle' | 'focus' | 'awaiting_decision' | 'break' | 'break_done'
  running: false,
  mode: '25_5',
  targetDurationSec: 25 * 60,
  remainingSec: 25 * 60,
  elapsedSec: 0,
  sessionFocusCreditSec: 0,
  earnedBreakMinutes: 5,
  lastTickMs: 0,
  targetEndMs: 0,
  lastWholeMinuteKey: '',
};

function _pomoEnsureDesk() {
  state.studyDesk = normalizeStudyDeskState(state.studyDesk);
  return state.studyDesk;
}

export function formatLocalDateKey(nowMs = Date.now()) {
  const d = new Date(nowMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatTimerMMSS(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function formatClockHHMM(epochMs) {
  const d = new Date(epochMs);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function computeFlowtimeBreakMinutes(elapsedSeconds) {
  const mins = Math.max(0, Number(elapsedSeconds) || 0) / 60;
  if (mins <= 25) return 5;
  if (mins <= 50) return 8;
  return 10;
}

export function getRollingRhythmSummary(rhythmInput = null, nowMs = Date.now()) {
  const r = rhythmInput || _pomoEnsureDesk().rhythm;
  const todayKey = formatLocalDateKey(nowMs);
  const isToday = r.todayDateKey === todayKey;

  const recentKeys = new Set();
  for (let i = 0; i < 7; i++) {
    recentKeys.add(formatLocalDateKey(nowMs - i * 86400000));
  }
  const activeDaysList = Array.isArray(r.activeDays) ? r.activeDays : [];
  let activeDaysLast7 = 0;
  for (let i = 0; i < activeDaysList.length; i++) {
    if (recentKeys.has(activeDaysList[i])) activeDaysLast7 += 1;
  }

  return {
    todayDateKey: todayKey,
    sprintsToday: isToday ? Math.max(0, Number(r.sprintsToday) || 0) : 0,
    focusedMinutesToday: isToday ? Math.max(0, Number(r.focusedMinutesToday) || 0) : 0,
    activeDaysLast7: Math.min(7, activeDaysLast7),
    lifetimeSprints: Math.max(0, Number(r.lifetimeSprints) || 0),
    lifetimeMinutes: Math.max(0, Number(r.lifetimeMinutes) || 0),
  };
}

export function recordCompletedFocusSprint(focusedMinutes, nowMs = Date.now()) {
  const desk = _pomoEnsureDesk();
  const mins = Math.max(1, Math.round(Number(focusedMinutes) || 1));
  const todayKey = formatLocalDateKey(nowMs);
  const r = desk.rhythm;

  if (r.todayDateKey !== todayKey) {
    r.todayDateKey = todayKey;
    r.sprintsToday = 0;
    r.focusedMinutesToday = 0;
  }
  r.sprintsToday += 1;
  r.focusedMinutesToday += mins;
  r.lifetimeSprints += 1;
  r.lifetimeMinutes += mins;

  const daySet = new Set(Array.isArray(r.activeDays) ? r.activeDays : []);
  daySet.add(todayKey);
  r.activeDays = Array.from(daySet).sort().slice(-30);

  saveAllCharactersToStorage();
  return getRollingRhythmSummary(r, nowMs);
}

export function syncPomodoroFromActiveCharacter() {
  const desk = _pomoEnsureDesk();
  if (_pomoRuntime.phase === 'idle' && !_pomoRuntime.running) {
    _pomoRuntime.mode = POMODORO_PRESETS[desk.mode] ? desk.mode : '25_5';
    const preset = POMODORO_PRESETS[_pomoRuntime.mode];
    _pomoRuntime.targetDurationSec = preset.focusMinutes * 60;
    _pomoRuntime.remainingSec = preset.isFlowtime ? 0 : preset.focusMinutes * 60;
    _pomoRuntime.elapsedSec = 0;
    _pomoRuntime.earnedBreakMinutes = preset.breakMinutes;
  }
  return getPomodoroSnapshot();
}

export function setPomodoroMode(modeId) {
  const nextMode = POMODORO_PRESETS[modeId] ? modeId : '25_5';
  const desk = _pomoEnsureDesk();
  desk.mode = nextMode;
  const preset = POMODORO_PRESETS[nextMode];
  _pomoRuntime.mode = nextMode;
  _pomoRuntime.phase = 'idle';
  _pomoRuntime.running = false;
  _pomoRuntime.targetDurationSec = preset.focusMinutes * 60;
  _pomoRuntime.remainingSec = preset.isFlowtime ? 0 : preset.focusMinutes * 60;
  _pomoRuntime.elapsedSec = 0;
  _pomoRuntime.sessionFocusCreditSec = 0;
  _pomoRuntime.earnedBreakMinutes = preset.breakMinutes;
  _pomoRuntime.targetEndMs = 0;
  _pomoRuntime.lastTickMs = 0;
  desk.laptopNote.finishAnchor = '';
  saveAllCharactersToStorage();
  return getPomodoroSnapshot();
}

export function startPomodoroFocus(nowMs = Date.now(), modeOverride = null) {
  const desk = _pomoEnsureDesk();
  if (modeOverride && POMODORO_PRESETS[modeOverride]) {
    desk.mode = modeOverride;
  }
  const mode = POMODORO_PRESETS[desk.mode] ? desk.mode : '25_5';
  const preset = POMODORO_PRESETS[mode];
  _pomoRuntime.mode = mode;
  _pomoRuntime.phase = 'focus';
  _pomoRuntime.running = true;
  _pomoRuntime.lastTickMs = nowMs;
  _pomoRuntime.elapsedSec = 0;
  _pomoRuntime.sessionFocusCreditSec = 0;
  if (preset.isFlowtime) {
    _pomoRuntime.targetDurationSec = 0;
    _pomoRuntime.remainingSec = 0;
    _pomoRuntime.targetEndMs = 0;
    _pomoRuntime.earnedBreakMinutes = 5;
    desk.laptopNote.finishAnchor = `Flow from ${formatClockHHMM(nowMs)}`;
  } else {
    const durSec = preset.focusMinutes * 60;
    _pomoRuntime.targetDurationSec = durSec;
    _pomoRuntime.remainingSec = durSec;
    _pomoRuntime.targetEndMs = nowMs + durSec * 1000;
    _pomoRuntime.earnedBreakMinutes = preset.breakMinutes;
    desk.laptopNote.finishAnchor = `Until ${formatClockHHMM(_pomoRuntime.targetEndMs)}`;
  }
  saveAllCharactersToStorage();
  return getPomodoroSnapshot(nowMs);
}

export function pausePomodoroTimer(nowMs = Date.now()) {
  if (!_pomoRuntime.running) return getPomodoroSnapshot(nowMs);
  tickPomodoroTimer(nowMs);
  _pomoRuntime.running = false;
  _pomoRuntime.lastTickMs = 0;
  return getPomodoroSnapshot(nowMs);
}

export function resumePomodoroTimer(nowMs = Date.now()) {
  if (_pomoRuntime.running) return getPomodoroSnapshot(nowMs);
  if (_pomoRuntime.phase === 'idle' || _pomoRuntime.phase === 'break_done') {
    return startPomodoroFocus(nowMs);
  }
  if (_pomoRuntime.phase === 'awaiting_decision') {
    return startEarnedBreak(nowMs);
  }
  _pomoRuntime.running = true;
  _pomoRuntime.lastTickMs = nowMs;
  const desk = _pomoEnsureDesk();
  if (_pomoRuntime.phase === 'focus' && !POMODORO_PRESETS[_pomoRuntime.mode].isFlowtime) {
    _pomoRuntime.targetEndMs = nowMs + _pomoRuntime.remainingSec * 1000;
    desk.laptopNote.finishAnchor = `Until ${formatClockHHMM(_pomoRuntime.targetEndMs)}`;
  } else if (_pomoRuntime.phase === 'break') {
    _pomoRuntime.targetEndMs = nowMs + _pomoRuntime.remainingSec * 1000;
    desk.laptopNote.finishAnchor = `Break until ${formatClockHHMM(_pomoRuntime.targetEndMs)}`;
  }
  return getPomodoroSnapshot(nowMs);
}

export function resetPomodoroTimer() {
  const desk = _pomoEnsureDesk();
  const mode = POMODORO_PRESETS[desk.mode] ? desk.mode : '25_5';
  const preset = POMODORO_PRESETS[mode];
  _pomoRuntime.mode = mode;
  _pomoRuntime.phase = 'idle';
  _pomoRuntime.running = false;
  _pomoRuntime.targetDurationSec = preset.focusMinutes * 60;
  _pomoRuntime.remainingSec = preset.isFlowtime ? 0 : preset.focusMinutes * 60;
  _pomoRuntime.elapsedSec = 0;
  _pomoRuntime.sessionFocusCreditSec = 0;
  _pomoRuntime.earnedBreakMinutes = preset.breakMinutes;
  _pomoRuntime.targetEndMs = 0;
  _pomoRuntime.lastTickMs = 0;
  desk.laptopNote.finishAnchor = '';
  saveAllCharactersToStorage();
  return getPomodoroSnapshot();
}

export function startEarnedBreak(nowMs = Date.now()) {
  const desk = _pomoEnsureDesk();
  const preset = POMODORO_PRESETS[_pomoRuntime.mode] || POMODORO_PRESETS['25_5'];
  const breakMins = Math.max(1, Number(_pomoRuntime.earnedBreakMinutes) || preset.breakMinutes || 5);
  const durSec = breakMins * 60;
  _pomoRuntime.phase = 'break';
  _pomoRuntime.running = true;
  _pomoRuntime.targetDurationSec = durSec;
  _pomoRuntime.remainingSec = durSec;
  _pomoRuntime.lastTickMs = nowMs;
  _pomoRuntime.targetEndMs = nowMs + durSec * 1000;
  desk.laptopNote.finishAnchor = `Break until ${formatClockHHMM(_pomoRuntime.targetEndMs)}`;
  saveAllCharactersToStorage();
  return getPomodoroSnapshot(nowMs);
}

export function takeFlowtimeBreak(nowMs = Date.now()) {
  const elapsed = Math.max(0, _pomoRuntime.elapsedSec);
  const breakMins = computeFlowtimeBreakMinutes(elapsed);
  _pomoRuntime.earnedBreakMinutes = breakMins;
  if (elapsed >= 60) {
    recordCompletedFocusSprint(Math.round(elapsed / 60), nowMs);
  }
  return startEarnedBreak(nowMs);
}

export function extendFocusOvertime(extraMinutes = 5, nowMs = Date.now()) {
  const desk = _pomoEnsureDesk();
  const addMins = Math.max(1, Math.min(30, Math.round(Number(extraMinutes) || 5)));
  const addSec = addMins * 60;
  desk.overtimeDismissCount = Math.max(0, Number(desk.overtimeDismissCount) || 0) + 1;
  _pomoRuntime.phase = 'focus';
  _pomoRuntime.running = true;
  _pomoRuntime.targetDurationSec = addSec;
  _pomoRuntime.remainingSec = addSec;
  _pomoRuntime.sessionFocusCreditSec = 0;
  _pomoRuntime.lastTickMs = nowMs;
  _pomoRuntime.targetEndMs = nowMs + addSec * 1000;
  desk.laptopNote.finishAnchor = `Flow +${addMins}m · ${formatClockHHMM(_pomoRuntime.targetEndMs)}`;
  saveAllCharactersToStorage();
  return getPomodoroSnapshot(nowMs);
}

export function tickPomodoroTimer(nowMs = Date.now()) {
  let completedFocus = false;
  let completedBreak = false;

  if (_pomoRuntime.running) {
    const prevTick = _pomoRuntime.lastTickMs || nowMs;
    const deltaSec = Math.max(0, Math.min(3600, (nowMs - prevTick) / 1000));
    _pomoRuntime.lastTickMs = nowMs;

    const preset = POMODORO_PRESETS[_pomoRuntime.mode] || POMODORO_PRESETS['25_5'];
    if (_pomoRuntime.phase === 'focus') {
      _pomoRuntime.elapsedSec += deltaSec;
      _pomoRuntime.sessionFocusCreditSec += deltaSec;
      if (preset.isFlowtime) {
        _pomoRuntime.earnedBreakMinutes = computeFlowtimeBreakMinutes(_pomoRuntime.elapsedSec);
      } else {
        _pomoRuntime.remainingSec = Math.max(0, _pomoRuntime.remainingSec - deltaSec);
        if (_pomoRuntime.remainingSec <= 0.05) {
          _pomoRuntime.remainingSec = 0;
          _pomoRuntime.running = false;
          _pomoRuntime.phase = 'awaiting_decision';
          _pomoRuntime.earnedBreakMinutes = preset.breakMinutes;
          const creditedMins = Math.max(1, Math.round((_pomoRuntime.sessionFocusCreditSec || _pomoRuntime.targetDurationSec) / 60));
          recordCompletedFocusSprint(creditedMins, nowMs);
          _pomoRuntime.sessionFocusCreditSec = 0;
          completedFocus = true;
        }
      }
    } else if (_pomoRuntime.phase === 'break') {
      _pomoRuntime.remainingSec = Math.max(0, _pomoRuntime.remainingSec - deltaSec);
      if (_pomoRuntime.remainingSec <= 0.05) {
        _pomoRuntime.remainingSec = 0;
        _pomoRuntime.running = false;
        _pomoRuntime.phase = 'break_done';
        completedBreak = true;
      }
    }
  }

  const snapshot = getPomodoroSnapshot(nowMs);
  const wholeMinuteChanged = snapshot.wholeMinuteKey !== _pomoRuntime.lastWholeMinuteKey;
  if (wholeMinuteChanged) {
    _pomoRuntime.lastWholeMinuteKey = snapshot.wholeMinuteKey;
  }
  return { snapshot, completedFocus, completedBreak, wholeMinuteChanged };
}

export function updateLaptopNote({ title, bullets } = {}) {
  const desk = _pomoEnsureDesk();
  if (typeof title === 'string') {
    const cleanTitle = title.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
    desk.laptopNote.title = cleanTitle || 'Study Session';
  }
  if (Array.isArray(bullets)) {
    desk.laptopNote.bullets = bullets
      .map((b) => String(b || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 52))
      .filter(Boolean)
      .slice(0, 4);
  }
  saveAllCharactersToStorage();
  return { ...desk.laptopNote, bullets: [...desk.laptopNote.bullets] };
}

export function pinStepToLaptopNote(stepText) {
  const clean = String(stepText || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 52);
  if (!clean) return _pomoEnsureDesk().laptopNote;
  const desk = _pomoEnsureDesk();
  const rest = (desk.laptopNote.bullets || []).filter((b) => b.toLowerCase() !== clean.toLowerCase());
  desk.laptopNote.bullets = [clean, ...rest].slice(0, 4);
  saveAllCharactersToStorage();
  return { ...desk.laptopNote, bullets: [...desk.laptopNote.bullets] };
}

export function saveWindDownBulletsToLaptopNote(bullets = []) {
  const clean = (Array.isArray(bullets) ? bullets : [])
    .map((b) => String(b || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 52))
    .filter(Boolean)
    .slice(0, 3);
  if (clean.length === 0) return _pomoEnsureDesk().laptopNote;
  return updateLaptopNote({
    title: 'Tomorrow’s Study Plan',
    bullets: clean,
  });
}

export function getPomodoroSnapshot(nowMs = Date.now()) {
  const desk = _pomoEnsureDesk();
  const mode = POMODORO_PRESETS[_pomoRuntime.mode] ? _pomoRuntime.mode : (POMODORO_PRESETS[desk.mode] ? desk.mode : '25_5');
  const preset = POMODORO_PRESETS[mode];
  const isFlow = preset.isFlowtime && _pomoRuntime.phase === 'focus';
  const activeSeconds = isFlow ? _pomoRuntime.elapsedSec : _pomoRuntime.remainingSec;
  const displayMMSS = formatTimerMMSS(activeSeconds);
  const wholeMinutes = isFlow
    ? Math.floor(activeSeconds / 60)
    : Math.ceil(activeSeconds / 60);
  const wholeMinuteLabel = _pomoRuntime.phase === 'idle'
    ? (preset.isFlowtime ? 'FLOW READY' : `${preset.focusMinutes}m READY`)
    : (_pomoRuntime.phase === 'awaiting_decision'
      ? 'SPRINT DONE'
      : (_pomoRuntime.phase === 'break_done'
        ? 'BREAK DONE'
        : (isFlow ? `FLOW ${wholeMinutes}m` : `${wholeMinutes}m LEFT`)));
  const rhythm = getRollingRhythmSummary(desk.rhythm, nowMs);
  const finishAnchor = desk.laptopNote.finishAnchor || '';
  const wholeMinuteKey = `${_pomoRuntime.phase}|${_pomoRuntime.running ? 1 : 0}|${mode}|${wholeMinuteLabel}|${finishAnchor}|${desk.laptopNote.title}|${desk.laptopNote.bullets.join(';')}`;

  return {
    mode,
    preset,
    phase: _pomoRuntime.phase,
    running: _pomoRuntime.running,
    displayMMSS,
    wholeMinuteLabel,
    wholeMinuteKey,
    remainingSec: Math.round(_pomoRuntime.remainingSec),
    elapsedSec: Math.round(_pomoRuntime.elapsedSec),
    earnedBreakMinutes: _pomoRuntime.earnedBreakMinutes,
    finishAnchor,
    overtimeDismissCount: desk.overtimeDismissCount || 0,
    rhythm,
    laptopNote: {
      title: desk.laptopNote.title,
      bullets: [...desk.laptopNote.bullets],
      finishAnchor,
    },
  };
}

export function getLaptopScreenViewModel(nowMs = Date.now()) {
  const snap = getPomodoroSnapshot(nowMs);
  const phaseLabel = snap.phase === 'focus'
    ? (snap.running ? (snap.preset.isFlowtime ? 'FLOWTIME' : 'FOCUS SPRINT') : 'PAUSED')
    : (snap.phase === 'break'
      ? (snap.running ? 'SOFT BREAK' : 'BREAK PAUSED')
      : (snap.phase === 'awaiting_decision'
        ? 'SPRINT COMPLETE'
        : (snap.phase === 'break_done' ? 'READY AGAIN' : 'STUDY DESK')));
  const rhythmText = `${snap.rhythm.sprintsToday} sprint${snap.rhythm.sprintsToday === 1 ? '' : 's'} today · ${snap.rhythm.activeDaysLast7}/7 days`;
  const signature = `${snap.wholeMinuteKey}|${rhythmText}`;
  return {
    phase: snap.phase,
    running: snap.running,
    phaseLabel,
    timerText: snap.wholeMinuteLabel,
    finishAnchor: snap.finishAnchor,
    title: snap.laptopNote.title,
    bullets: snap.laptopNote.bullets,
    rhythmText,
    signature,
  };
}

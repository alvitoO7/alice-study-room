// =========================================================================
// PER-CHARACTER VAD MOOD LOG STORE, 2D MOOD WEATHER & SAFE JSON/CSV EXPORT
// Pure domain module (imports statePersistence.js & affectiveEngine.js only)
// =========================================================================

import {
  state,
  MAX_MOOD_LOG_ENTRIES,
  normalizeStudyDeskState,
  normalizeMoodLogEntry,
  normalizeMoodLogArray,
  saveAllCharactersToStorage,
  getActiveCharacterId,
  getActiveCharacterProfile,
} from '../character/statePersistence.js';
import { clamp01 } from '../affective/affectiveEngine.js';

export { MAX_MOOD_LOG_ENTRIES };

// OWASP CWE-1236 spreadsheet formula triggers (ASCII + full-width Unicode equivalents)
const _CSV_FORMULA_START_RE = /^[\s]*[=+\-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]/;

const _moodRuntime = {
  lastPassiveTurnUpdated: 0,
  lastPassiveLoggedMs: 0,
  lastPassiveSig: '',
};

function _moodClampSigned(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-1, Math.min(1, n));
}

function _moodRound3(val) {
  return Math.round(val * 1000) / 1000;
}

/**
 * Non-judgmental 2D Mood Weather mapper using Valence, Arousal & Dominance (Control).
 * Zero clinical labels, zero punitive scores.
 */
export function mapVadToMoodWeather({ v = 0, a = 0, d = 0 } = {}) {
  const valence = _moodClampSigned(v);
  const arousal = _moodClampSigned(a);
  const dominance = _moodClampSigned(d);

  if (valence >= 0.16 && arousal >= 0.12) {
    return {
      id: 'energized_bright',
      label: 'Energized / Bright',
      emoji: '☀️',
      color: '#fbbf24',
      hint: 'High warmth & momentum',
      v: _moodRound3(valence),
      a: _moodRound3(arousal),
      d: _moodRound3(dominance),
    };
  }
  if (valence < 0.16 && arousal >= 0.12) {
    if (dominance >= 0.08) {
      return {
        id: 'fired_up',
        label: 'Fired Up',
        emoji: '🔥',
        color: '#fb923c',
        hint: 'High energy & strong drive',
        v: _moodRound3(valence),
        a: _moodRound3(arousal),
        d: _moodRound3(dominance),
      };
    }
    return {
      id: 'stretched_thin',
      label: 'Stretched Thin',
      emoji: '🌧️',
      color: '#f472b6',
      hint: 'A lot on your plate right now',
      v: _moodRound3(valence),
      a: _moodRound3(arousal),
      d: _moodRound3(dominance),
    };
  }
  if (valence <= -0.10 && arousal < 0.12) {
    return {
      id: 'low_battery',
      label: 'Low Battery / Heavy',
      emoji: '🌙',
      color: '#93c5fd',
      hint: 'Quiet energy — gentle pace helps',
      v: _moodRound3(valence),
      a: _moodRound3(arousal),
      d: _moodRound3(dominance),
    };
  }
  return {
    id: 'calm_steady',
    label: 'Calm & Steady',
    emoji: '🌿',
    color: '#34d399',
    hint: 'Grounded & unhurried',
    v: _moodRound3(valence),
    a: _moodRound3(arousal),
    d: _moodRound3(dominance),
  };
}

export function getMoodLogEntries() {
  state.moodLog = normalizeMoodLogArray(state.moodLog, MAX_MOOD_LOG_ENTRIES);
  return state.moodLog;
}

export function isAutoLogMoodFromChatEnabled() {
  state.studyDesk = normalizeStudyDeskState(state.studyDesk);
  return state.studyDesk.autoLogMoodFromChat !== false;
}

export function setAutoLogMoodFromChat(enabled) {
  state.studyDesk = normalizeStudyDeskState(state.studyDesk);
  state.studyDesk.autoLogMoodFromChat = Boolean(enabled);
  saveAllCharactersToStorage();
  return state.studyDesk.autoLogMoodFromChat;
}

export function addMoodLogEntry({
  v = 0,
  a = 0,
  d = 0,
  src = 'manual',
  tag = 'neutral',
  note = '',
  ts = Date.now(),
} = {}) {
  const current = getMoodLogEntries();
  const entry = normalizeMoodLogEntry({
    id: `ml_${Math.round(Number(ts) || Date.now())}_${current.length}_${Math.floor(Math.random() * 1000)}`,
    ts,
    v,
    a,
    d,
    src,
    tag,
    note,
  }, current.length);
  if (!entry) return null;
  const next = normalizeMoodLogArray([...current, entry], MAX_MOOD_LOG_ENTRIES);
  state.moodLog = next;
  saveAllCharactersToStorage();
  return entry;
}

export function deleteMoodLogEntry(id) {
  const current = getMoodLogEntries();
  const next = current.filter((item) => item.id !== id);
  if (next.length === current.length) return false;
  state.moodLog = next;
  saveAllCharactersToStorage();
  return true;
}

export function clearMoodLog() {
  state.moodLog = [];
  saveAllCharactersToStorage();
  return true;
}

export function recordPassiveMoodSnapshotFromAffective(affective, nowMs = Date.now()) {
  if (!isAutoLogMoodFromChatEnabled()) return null;
  const up = affective?.user_perception;
  if (!up || typeof up !== 'object') return null;
  if (up.source === 'init' || up.source === 'reset') return null;

  const v = _moodRound3(_moodClampSigned(up.valence));
  const a = _moodRound3(_moodClampSigned(up.arousal));
  const d = _moodRound3(_moodClampSigned(up.control ?? up.dominance));
  const tag = String(up.detected_gew_tag || up.intent || 'neutral').slice(0, 36);
  const turnTs = Number(affective?.last_updated) || 0;
  const sig = `${v}|${a}|${d}|${tag}`;

  if (turnTs > 0 && turnTs === _moodRuntime.lastPassiveTurnUpdated) {
    return null;
  }
  if (sig === _moodRuntime.lastPassiveSig && (nowMs - _moodRuntime.lastPassiveLoggedMs) < 15000) {
    return null;
  }
  if (v === 0 && a === 0 && d === 0 && tag === 'neutral') {
    return null;
  }

  _moodRuntime.lastPassiveTurnUpdated = turnTs;
  _moodRuntime.lastPassiveLoggedMs = nowMs;
  _moodRuntime.lastPassiveSig = sig;

  return addMoodLogEntry({
    ts: nowMs,
    v,
    a,
    d,
    src: 'chat',
    tag,
    note: '',
  });
}

export function getMoodWeatherSummary(entriesInput = null) {
  const list = Array.isArray(entriesInput) ? entriesInput : getMoodLogEntries();
  if (list.length === 0) {
    return {
      count: 0,
      latest: null,
      latestWeather: mapVadToMoodWeather({ v: 0.15, a: -0.05, d: 0.2 }),
      recentPoints: [],
      distribution: {},
    };
  }
  const latest = list[list.length - 1];
  const latestWeather = mapVadToMoodWeather(latest);
  const recentPoints = list.slice(-24).map((entry) => ({
    ...entry,
    weather: mapVadToMoodWeather(entry),
    // 0..1 normalized plot coordinates for lightweight 2D SVG map
    xNorm: clamp01((entry.v + 1) / 2),
    yNorm: clamp01(1 - (entry.a + 1) / 2),
  }));
  const distribution = {};
  for (let i = 0; i < recentPoints.length; i++) {
    const id = recentPoints[i].weather.id;
    distribution[id] = (distribution[id] || 0) + 1;
  }
  return {
    count: list.length,
    latest,
    latestWeather,
    recentPoints,
    distribution,
  };
}

export function exportMoodLogToJson(entriesInput = null, meta = {}) {
  const entries = normalizeMoodLogArray(Array.isArray(entriesInput) ? entriesInput : getMoodLogEntries(), MAX_MOOD_LOG_ENTRIES);
  const prof = getActiveCharacterProfile();
  const payload = {
    format: 'alice-mood-log-v1',
    exportedAt: new Date().toISOString(),
    characterId: meta.characterId || getActiveCharacterId(),
    characterName: meta.characterName || prof?.name || 'Alice',
    count: entries.length,
    entries,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Column-typed OWASP CWE-1236 text cell sanitizer:
 * - Flattens embedded CR/LF into single spaces
 * - Prefixes leading ASCII/full-width formula triggers (= + - @ \t \r \n ＝ ＋ － ＠) with '
 * - Escapes quotes as "" and wraps in RFC 4180 double quotes
 */
export function sanitizeCsvTextCell(value) {
  let text = String(value ?? '').replace(/[\r\n]+/g, ' ');
  if (_CSV_FORMULA_START_RE.test(text)) {
    text = `'${text}`;
  }
  const escaped = text.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function formatCsvNumericCell(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  return String(_moodRound3(n));
}

export function exportMoodLogToCsv(entriesInput = null) {
  const entries = normalizeMoodLogArray(Array.isArray(entriesInput) ? entriesInput : getMoodLogEntries(), MAX_MOOD_LOG_ENTRIES);
  const header = 'timestamp_iso,valence,arousal,dominance,weather_label,source,tag,note';
  const rows = [header];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const weather = mapVadToMoodWeather(e);
    const iso = new Date(e.ts).toISOString();
    rows.push([
      sanitizeCsvTextCell(iso),
      formatCsvNumericCell(e.v),
      formatCsvNumericCell(e.a),
      formatCsvNumericCell(e.d),
      sanitizeCsvTextCell(weather.label),
      sanitizeCsvTextCell(e.src),
      sanitizeCsvTextCell(e.tag),
      sanitizeCsvTextCell(e.note),
    ].join(','));
  }
  return rows.join('\r\n');
}

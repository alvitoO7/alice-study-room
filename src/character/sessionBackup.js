// ============================================================================
// Text-Only JSON Backup Export & Import Helpers (v2 Multi-Character + v1 Legacy)
// Strictly acyclic pure module extracted from src/character/statePersistence.js
// ============================================================================
import {
  OUTFIT_META,
  MODE_META,
  LEGACY_MODE_ALIASES,
  normalizeAtmosphereMode,
  createCharacterProfile,
  resolveCharacterOutfits,
  resolveValidOutfitKey,
} from './aliceCatalog.js';
import { createInitialAffectiveState, normalizeAffectiveState } from '../affective/affectiveEngine.js';
import {
  migrateLegacyGraphicsFlags,
  resolveGraphicsQualitySettings,
} from '../engine/watchdog.js';
import { normalizeLofiChannel } from '../audio/lofiChannels.js';
import {
  CHAT_DETENTS,
  normalizeLandscapePreset,
  normalizeSheetLayout,
} from '../ui/chatSheetLayout.js';
import {
  MEMORY_TIER_QUOTAS,
  normalizeMemoryKey,
  normalizeMemoryEntry,
  pruneMemoriesByTier,
  buildResetScopePlan,
} from './memoryAndResetUtils.js';

export const SAFE_CLIPBOARD_BACKUP_BYTES = 90 * 1024; // ~90 KB safe threshold for Android clipboard IPC
export const MAX_MOOD_LOG_ENTRIES = 180;
export const STUDY_TIMER_MODES = ['15_3', '25_5', '50_10', 'flowtime'];
const _VALID_MOOD_SOURCES = new Set(['chat', 'checkin_unstuck', 'checkin_vent', 'checkin_winddown', 'manual']);

function _sbClamp(val, min, max, fallback = 0) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function _sbRound3(val) {
  return Math.round(val * 1000) / 1000;
}

export function createDefaultStudyDeskState() {
  return {
    mode: '25_5',
    autoLogMoodFromChat: true,
    overtimeDismissCount: 0,
    laptopNote: {
      title: 'Study Session',
      bullets: [],
      finishAnchor: '',
    },
    rhythm: {
      todayDateKey: '',
      sprintsToday: 0,
      focusedMinutesToday: 0,
      activeDays: [],
      lifetimeSprints: 0,
      lifetimeMinutes: 0,
    },
  };
}

export function normalizeStudyDeskState(raw = null) {
  const def = createDefaultStudyDeskState();
  if (!raw || typeof raw !== 'object') return def;
  const mode = STUDY_TIMER_MODES.includes(raw.mode) ? raw.mode : def.mode;
  const rawNote = (raw.laptopNote && typeof raw.laptopNote === 'object') ? raw.laptopNote : {};
  const title = String(rawNote.title ?? def.laptopNote.title)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40) || def.laptopNote.title;
  const bullets = Array.isArray(rawNote.bullets)
    ? rawNote.bullets
      .map((b) => String(b || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 52))
      .filter(Boolean)
      .slice(0, 4)
    : [];
  const finishAnchor = String(rawNote.finishAnchor || '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 24);
  const rawRhythm = (raw.rhythm && typeof raw.rhythm === 'object') ? raw.rhythm : {};
  const activeDays = Array.isArray(rawRhythm.activeDays)
    ? Array.from(new Set(
      rawRhythm.activeDays
        .map((d) => String(d || '').trim())
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    )).sort().slice(-30)
    : [];
  const todayDateKey = /^\d{4}-\d{2}-\d{2}$/.test(String(rawRhythm.todayDateKey || ''))
    ? String(rawRhythm.todayDateKey)
    : '';
  return {
    mode,
    autoLogMoodFromChat: raw.autoLogMoodFromChat !== false,
    overtimeDismissCount: Math.max(0, Math.round(Number(raw.overtimeDismissCount) || 0)),
    laptopNote: { title, bullets, finishAnchor },
    rhythm: {
      todayDateKey,
      sprintsToday: Math.max(0, Math.round(Number(rawRhythm.sprintsToday) || 0)),
      focusedMinutesToday: Math.max(0, Math.round(Number(rawRhythm.focusedMinutesToday) || 0)),
      activeDays,
      lifetimeSprints: Math.max(0, Math.round(Number(rawRhythm.lifetimeSprints) || 0)),
      lifetimeMinutes: Math.max(0, Math.round(Number(rawRhythm.lifetimeMinutes) || 0)),
    },
  };
}

export function normalizeMoodLogEntry(raw, idx = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const tsRaw = Number(raw.ts);
  const ts = Number.isFinite(tsRaw) && tsRaw > 0 ? Math.round(tsRaw) : Date.now();
  const v = _sbRound3(_sbClamp(raw.v ?? raw.valence, -1, 1, 0));
  const a = _sbRound3(_sbClamp(raw.a ?? raw.arousal, -1, 1, 0));
  const d = _sbRound3(_sbClamp(raw.d ?? raw.control ?? raw.dominance, -1, 1, 0));
  const src = _VALID_MOOD_SOURCES.has(raw.src) ? raw.src : 'manual';
  const tag = String(raw.tag || 'neutral')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 36) || 'neutral';
  const note = String(raw.note || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  const id = String(raw.id || `ml_${ts}_${idx}`).slice(0, 48);
  return { id, ts, v, a, d, src, tag, note };
}

export function normalizeMoodLogArray(rawList, cap = MAX_MOOD_LOG_ENTRIES) {
  if (!Array.isArray(rawList)) return [];
  const maxEntries = Math.max(1, Math.min(Number(cap) || MAX_MOOD_LOG_ENTRIES, MAX_MOOD_LOG_ENTRIES));
  const out = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = normalizeMoodLogEntry(rawList[i], i);
    if (item) out.push(item);
  }
  out.sort((x, y) => x.ts - y.ts);
  return out.length > maxEntries ? out.slice(-maxEntries) : out;
}

export function migrateSessionPayloadWithDefaults(rawSess = {}, defaults = {}) {
  const s = (rawSess && typeof rawSess === 'object') ? rawSess : {};
  const graphicsQuality = migrateLegacyGraphicsFlags({
    graphicsQuality: s.graphicsQuality,
    bypassHDR: s.bypassHDR,
    lowRamMode: s.lowRamMode,
  });
  const resolvedGfx = resolveGraphicsQualitySettings(graphicsQuality, { isMobile: false, hdrSupported: true });
  const lastManualQuality = (graphicsQuality !== 'auto' && ['lite', 'balanced', 'ultra'].includes(graphicsQuality))
    ? graphicsQuality
    : (['lite', 'balanced', 'ultra'].includes(s.lastManualQuality) ? s.lastManualQuality : defaults.lastManualQuality);
  const chatDetent = CHAT_DETENTS.includes(s.chatDetent)
    ? s.chatDetent
    : (s.chatExpanded === true ? 'expanded' : 'half');
  const toOptInt = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : null);
  const toOptRatio = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= 1 ? Number(v) : null);
  return {
    ...defaults,
    ...s,
    graphicsQuality,
    lastManualQuality,
    lowRamMode: graphicsQuality === 'auto' ? false : resolvedGfx.lowRamMode,
    bypassHDR: graphicsQuality === 'auto' ? false : resolvedGfx.bypassHDR,
    capFps30: typeof s.capFps30 === 'boolean'
      ? s.capFps30
      : (typeof s.idleThrottle30 === 'boolean' ? s.idleThrottle30 : Boolean(defaults.capFps30)),
    idleThrottle30: typeof s.capFps30 === 'boolean'
      ? s.capFps30
      : (typeof s.idleThrottle30 === 'boolean' ? s.idleThrottle30 : Boolean(defaults.capFps30)),
    chatDetent,
    chatExpanded: chatDetent === 'expanded',
    chatHeightPx: toOptInt(s.chatHeightPx),
    chatHeightRatio: toOptRatio(s.chatHeightRatio),
    chatWidthPx: toOptInt(s.chatWidthPx),
    chatWidthRatio: toOptRatio(s.chatWidthRatio),
    chatLandscapePreset: normalizeLandscapePreset(s.chatLandscapePreset, s.chatExpanded === true),
    sheetLayouts: {
      face: normalizeSheetLayout(s.sheetLayouts?.face),
      room: normalizeSheetLayout(s.sheetLayouts?.room),
    },
    mode: normalizeAtmosphereMode(s.mode, defaults.mode || 'night'),
    photoQualityTier: [1, 2, 3].includes(Number(s.photoQualityTier)) ? Number(s.photoQualityTier) : (defaults.photoQualityTier || 2),
    musicEnabled: typeof s.musicEnabled === 'boolean' ? s.musicEnabled : defaults.musicEnabled,
    musicVolume: Number.isFinite(Number(s.musicVolume)) ? Math.min(1.0, Math.max(0.0, Number(s.musicVolume))) : defaults.musicVolume,
    rainVolume: Number.isFinite(Number(s.rainVolume)) ? Math.min(1.0, Math.max(0.0, Number(s.rainVolume))) : defaults.rainVolume,
    voiceVolume: Number.isFinite(Number(s.voiceVolume)) ? Math.min(1.0, Math.max(0.1, Number(s.voiceVolume))) : defaults.voiceVolume,
    foleyVolume: Number.isFinite(Number(s.foleyVolume)) ? Math.min(1.0, Math.max(0.0, Number(s.foleyVolume))) : defaults.foleyVolume,
    lofiChannel: normalizeLofiChannel(s.lofiChannel),
    allowOfflinePersistence: typeof s.allowOfflinePersistence === 'boolean' ? s.allowOfflinePersistence : defaults.allowOfflinePersistence,
  };
}

export function sanitizeMemoriesList(rawItems, maxMemories = MEMORY_TIER_QUOTAS) {
  if (!Array.isArray(rawItems)) return [];
  const normalized = rawItems
    .map((m, i) => normalizeMemoryEntry(m, i))
    .filter(Boolean);
  return pruneMemoriesByTier(normalized, maxMemories);
}

export function executeGranularResetOnContext(ctx, { scope = 'current', targets = {} } = {}) {
  const {
    state,
    appHooks,
    syncActiveCharacterRecord,
    getActiveCharacterId,
    createCharacterRecord,
    createDefaultSessionSlice,
    hydrateLiveStateFromCharacterRecord,
    saveAllCharactersToStorage,
    saveSessionState,
    saveMemoriesToStorage,
    storageRemove,
    CHARACTERS_STORAGE_KEY,
    SESSION_STORAGE_KEY,
    MEMORY_STORAGE_KEY,
  } = ctx;
  const plan = buildResetScopePlan({ scope, targets });
  if (!plan.hasAnyTarget) return { plan, affectedCharacterIds: [] };

  syncActiveCharacterRecord();
  const activeId = getActiveCharacterId();
  const targetIds = plan.scope === 'all' ? Object.keys(state.characters) : [activeId];

  if (plan.isFullGlobalReset) {
    storageRemove(CHARACTERS_STORAGE_KEY);
    storageRemove(SESSION_STORAGE_KEY);
    storageRemove(MEMORY_STORAGE_KEY);
    const freshAlice = createCharacterRecord({ id: 'alice', name: 'Alice', isDefault: true });
    state.characters = { alice: freshAlice };
    state.activeCharacterId = 'alice';
    hydrateLiveStateFromCharacterRecord('alice');
    state.recentOfflineOpeners = [];
    saveAllCharactersToStorage();
    saveSessionState();
    saveMemoriesToStorage();
    return { plan, affectedCharacterIds: targetIds };
  }

  for (const cid of targetIds) {
    const rec = state.characters[cid];
    if (!rec) continue;
    const defSess = createDefaultSessionSlice(rec.profile);
    if (plan.chat) {
      rec.session.chatLog = [];
      rec.session.chatHistory = [];
      if (cid === activeId) {
        state.chatLog = [];
        state.chatHistory = [];
        state.recentOfflineOpeners = [];
      }
    }
    if (plan.memories) {
      rec.memory = { enabled: Boolean(rec.memory?.enabled ?? true), items: [] };
      if (cid === activeId) state.memories = [];
      if (cid === 'alice' || plan.scope === 'all') storageRemove(MEMORY_STORAGE_KEY);
    }
    if (plan.mood) {
      rec.affective = createInitialAffectiveState(rec.profile);
      rec.moodLog = [];
      if (cid === activeId) {
        state.affective = rec.affective;
        state.moodLog = [];
        appHooks.onAffectiveStateChanged?.(state.affective);
      }
    }
    if (plan.room) {
      const roomKeys = [
        'mode', 'outfit', 'expression', 'cameraPreset', 'lampOn', 'fairyOn',
        'userToggledLamp', 'userToggledFairy', 'rainMode', 'autoSchedule', 'lastAutoSlotId',
      ];
      for (const k of roomKeys) rec.session[k] = defSess[k];
      rec.session.outfit = resolveValidOutfitKey(rec.profile, defSess.outfit);
      rec.studyDesk = createDefaultStudyDeskState();
      if (cid === activeId) {
        for (const k of roomKeys) state[k] = defSess[k];
        state.outfit = rec.session.outfit;
        state.preSelfieCameraPreset = defSess.cameraPreset;
        state.studyDesk = normalizeStudyDeskState(rec.studyDesk);
      }
    }
  }

  saveAllCharactersToStorage();
  saveSessionState();
  saveMemoriesToStorage();
  return { plan, affectedCharacterIds: targetIds };
}

export function sanitizeBackupRecord(rec, { compact = false, maxChatLog = 60, maxChatHistory = 20, maxMemories = MEMORY_TIER_QUOTAS } = {}) {
  const cleanSession = { ...(rec?.session || {}) };
  // Never leak accidental base64 image/audio blobs or secret keys into text backups
  delete cleanSession.referencePhoto;
  delete cleanSession.apiKeys;
  delete cleanSession.apiKey;
  if (Array.isArray(cleanSession.chatLog)) {
    cleanSession.chatLog = cleanSession.chatLog
      .filter((m) => m && !m.isOffline && typeof m.text === 'string' && !m.text.startsWith('data:'))
      .slice(-maxChatLog);
  }
  if (compact) {
    // Omit redundant chatHistory in compact clipboard exports; importBackupJson rebuilds it cleanly from chatLog
    delete cleanSession.chatHistory;
  } else if (Array.isArray(cleanSession.chatHistory)) {
    cleanSession.chatHistory = cleanSession.chatHistory.slice(-maxChatHistory);
  }

  const cleanProfile = { ...(rec?.profile || {}) };
  delete cleanProfile.base64;
  delete cleanProfile.dataUrl;
  delete cleanProfile.apiKey;
  cleanProfile.outfits = resolveCharacterOutfits({
    ...cleanProfile,
    id: cleanProfile.id || 'alice',
    isDefault: cleanProfile.id === 'alice' || (!cleanProfile.id && cleanProfile.isDefault !== false),
  });

  return {
    profile: cleanProfile,
    affective: rec?.affective ? JSON.parse(JSON.stringify(rec.affective)) : undefined,
    memory: {
      enabled: Boolean(rec?.memory?.enabled !== false),
      items: Array.isArray(rec?.memory?.items) ? pruneMemoriesByTier(rec.memory.items, maxMemories) : [],
    },
    studyDesk: normalizeStudyDeskState(rec?.studyDesk),
    moodLog: normalizeMoodLogArray(rec?.moodLog, MAX_MOOD_LOG_ENTRIES),
    session: cleanSession,
  };
}

export function rebuildChatHistoryFromLog(chatLog = [], maxChatHistory = 20) {
  if (!Array.isArray(chatLog) || chatLog.length === 0) return [];
  const turns = chatLog
    .filter((m) => m && !m.isOffline && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim())
    .slice(-maxChatHistory)
    .map((m) => ({
      role: m.role,
      parts: [{ text: m.text.trim() }],
    }));
  const firstUserIdx = turns.findIndex((t) => t.role === 'user');
  return firstUserIdx === -1 ? [] : turns.slice(firstUserIdx);
}

export function buildBackupPayloadFromContext(ctx, { compact = false } = {}) {
  const {
    state,
    syncActiveCharacterRecord,
    getActiveCharacterId,
    maxChatLog = 60,
    maxChatHistory = 20,
    maxMemories = MEMORY_TIER_QUOTAS,
  } = ctx;
  const activeRec = syncActiveCharacterRecord();
  const cid = getActiveCharacterId();
  const cleanCharacters = {};
  for (const [key, rec] of Object.entries(state.characters)) {
    cleanCharacters[key] = sanitizeBackupRecord(rec, { compact, maxChatLog, maxChatHistory, maxMemories });
  }

  const base = {
    format: 'alice-study-room-backup',
    version: 2,
    exportedAt: new Date().toISOString(),
    activeCharacterId: cid,
    characters: cleanCharacters,
  };

  if (compact) {
    base.compact = true;
    return base;
  }

  // Full file export keeps top-level convenience mirrors of active character for backward-compatible v1 readers
  const activeClean = cleanCharacters[cid] || sanitizeBackupRecord(activeRec, { compact: false, maxChatLog, maxChatHistory, maxMemories });
  return {
    ...base,
    memory: {
      enabled: Boolean(activeClean.memory.enabled),
      items: pruneMemoriesByTier(activeClean.memory.items, maxMemories),
    },
    studyDesk: activeClean.studyDesk,
    moodLog: activeClean.moodLog,
    session: { ...activeClean.session },
  };
}

export function buildCompactBackupJsonFromContext(ctx, { safeClipboardBytes = SAFE_CLIPBOARD_BACKUP_BYTES } = {}) {
  const payload = buildBackupPayloadFromContext(ctx, { compact: true });
  const json = JSON.stringify(payload);
  const byteLength = typeof TextEncoder !== 'undefined'
    ? new TextEncoder().encode(json).length
    : json.length;
  return {
    json,
    byteLength,
    exceededSafeClipboard: byteLength > safeClipboardBytes,
    payload,
  };
}

export function importBackupJsonIntoContext(rawText, ctx) {
  const {
    state,
    appHooks,
    createCharacterRecord,
    sanitizeMemoriesArray,
    migrateSessionPayload,
    hydrateLiveStateFromCharacterRecord,
    getActiveCharacterId,
    saveMemoriesToStorage,
    saveSessionState,
    addMemories,
    applySessionData,
    maxMemories = MEMORY_TIER_QUOTAS,
    maxChatHistory = 20,
  } = ctx;

  const parsed = JSON.parse(rawText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup must be a valid JSON object or array.');
  }

  // v2 multi-character backup format (supports both full and minified compact exports)
  if (!Array.isArray(parsed) && parsed.characters && typeof parsed.characters === 'object') {
    const entries = Object.entries(parsed.characters).filter(([, rec]) => rec && typeof rec === 'object');
    if (entries.length === 0) {
      throw new Error('No Alice memory or session fields found in this JSON.');
    }

    let addedMemories = 0;
    let restoredSession = false;

    for (const [cid, rawRec] of entries) {
      const existingRec = state.characters[cid] || createCharacterRecord({
        ...(rawRec.profile || {}),
        id: cid,
        isDefault: cid === 'alice',
      });
      const mergedProfile = createCharacterProfile({
        ...existingRec.profile,
        ...(rawRec.profile || {}),
        id: cid,
        isDefault: cid === 'alice',
      });
      existingRec.profile = mergedProfile;
      if (rawRec.affective) {
        existingRec.affective = normalizeAffectiveState(rawRec.affective, mergedProfile);
      }

      // Merge memories without duplicating existing items (preserving tier & pinned)
      const existingNorms = new Set(existingRec.memory.items.map((m) => normalizeMemoryKey(m.text)));
      const incomingMems = sanitizeMemoriesArray(rawRec.memory?.items);
      for (const m of incomingMems) {
        const norm = normalizeMemoryKey(m.text);
        if (norm && !existingNorms.has(norm)) {
          existingRec.memory.items.push(m);
          existingNorms.add(norm);
          addedMemories++;
        }
      }
      existingRec.memory.items = pruneMemoriesByTier(existingRec.memory.items, maxMemories);
      if (typeof rawRec.memory?.enabled === 'boolean') {
        existingRec.memory.enabled = rawRec.memory.enabled;
      }

      // Lossless migration of Study Desk & Mood Log (older v2.10.x backups omit both cleanly)
      existingRec.studyDesk = rawRec.studyDesk
        ? normalizeStudyDeskState(rawRec.studyDesk)
        : normalizeStudyDeskState(existingRec.studyDesk);
      if (Array.isArray(rawRec.moodLog)) {
        const existingMoodKeys = new Set(
          normalizeMoodLogArray(existingRec.moodLog).map((e) => `${e.ts}|${e.src}|${e.tag}`)
        );
        const mergedMoodLog = [...normalizeMoodLogArray(existingRec.moodLog)];
        for (const entry of normalizeMoodLogArray(rawRec.moodLog)) {
          const mk = `${entry.ts}|${entry.src}|${entry.tag}`;
          if (!existingMoodKeys.has(mk)) {
            mergedMoodLog.push(entry);
            existingMoodKeys.add(mk);
          }
        }
        existingRec.moodLog = normalizeMoodLogArray(mergedMoodLog, MAX_MOOD_LOG_ENTRIES);
      } else {
        existingRec.moodLog = normalizeMoodLogArray(existingRec.moodLog, MAX_MOOD_LOG_ENTRIES);
      }

      if (rawRec.session && typeof rawRec.session === 'object') {
        const mergedSession = migrateSessionPayload(rawRec.session, mergedProfile);
        mergedSession.outfit = resolveValidOutfitKey(mergedProfile, rawRec.session?.outfit || mergedSession.outfit);
        // Rebuild chatHistory cleanly from chatLog when importing a compact backup
        if ((!Array.isArray(mergedSession.chatHistory) || mergedSession.chatHistory.length === 0)
            && Array.isArray(mergedSession.chatLog) && mergedSession.chatLog.length > 0) {
          mergedSession.chatHistory = rebuildChatHistoryFromLog(mergedSession.chatLog, maxChatHistory);
        }
        existingRec.session = mergedSession;
        restoredSession = true;
      }
      state.characters[cid] = existingRec;
    }

    const targetId = state.characters[parsed.activeCharacterId]
      ? parsed.activeCharacterId
      : (state.characters[getActiveCharacterId()] ? getActiveCharacterId() : 'alice');
    hydrateLiveStateFromCharacterRecord(targetId);
    saveMemoriesToStorage();
    saveSessionState();

    if (restoredSession) appHooks.onBackupSessionRestored?.();
    appHooks.onBackupMemoryUpdated?.();

    return {
      addedMemories,
      totalMemories: state.memories.length,
      chatMessages: state.chatLog.length,
      restoredSession,
      characterCount: Object.keys(state.characters).length,
      activeCharacterId: targetId,
    };
  }

  // Legacy v1 single-character backup & raw memory array import
  let rawMemItems = null;
  let nextMemEnabled = null;
  let rawSession = null;

  if (Array.isArray(parsed)) {
    rawMemItems = parsed;
  } else {
    if (parsed.memory && typeof parsed.memory === 'object') {
      if (typeof parsed.memory.enabled === 'boolean') nextMemEnabled = parsed.memory.enabled;
      if (Array.isArray(parsed.memory.items)) rawMemItems = parsed.memory.items;
    } else if (Array.isArray(parsed.memories)) {
      rawMemItems = parsed.memories;
    } else if (Array.isArray(parsed.items)) {
      if (typeof parsed.enabled === 'boolean') nextMemEnabled = parsed.enabled;
      rawMemItems = parsed.items;
    }

    if (parsed.session && typeof parsed.session === 'object') {
      rawSession = parsed.session;
    } else if (Array.isArray(parsed.chatLog) || MODE_META[parsed.mode] || LEGACY_MODE_ALIASES[parsed.mode] || OUTFIT_META[parsed.outfit]) {
      rawSession = parsed;
    }
  }

  if (!rawMemItems && !rawSession && nextMemEnabled === null) {
    throw new Error('No Alice memory or session fields found in this JSON.');
  }

  if (nextMemEnabled !== null) {
    state.memoryEnabled = nextMemEnabled;
  }

  let addedMemories = 0;
  if (Array.isArray(rawMemItems)) {
    const candidates = rawMemItems
      .map((item, idx) => normalizeMemoryEntry(item, idx))
      .filter(Boolean);
    addedMemories = addMemories(candidates, { respectToggle: false }).length;
  }
  saveMemoriesToStorage();

  let restoredSession = false;
  if (rawSession) {
    restoredSession = applySessionData(rawSession);
    saveSessionState();
    appHooks.onBackupSessionRestored?.();
  }

  appHooks.onBackupMemoryUpdated?.();

  return {
    addedMemories,
    totalMemories: state.memories.length,
    chatMessages: state.chatLog.length,
    restoredSession,
  };
}

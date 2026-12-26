import * as THREE from 'three';
import {
  EXPRESSIONS, PLUTCHIK_EXPRESSIONS, ALL_EXPRESSIONS, EXPRESSION_MAP,
  MODE_META, normalizeAtmosphereMode, PERSONALITY_ARCHETYPES, createCharacterProfile, createUniqueCharacterId,
  resolveValidOutfitKey, upsertCharacterOutfit, deleteCharacterOutfit,
} from './aliceCatalog.js';
import {
  createInitialAffectiveState,
  normalizeAffectiveState,
  getBaselineForProfile,
} from '../affective/affectiveEngine.js';
import {
  PortraitCacheManager,
  VRAM_CACHE_CAPACITY,
  LOCAL_LLM_VRAM_CACHE_CAPACITY,
} from '../engine/portraitCacheManager.js';
import {
  migrateLegacyGraphicsFlags,
  normalizeGraphicsQuality,
  resolveGraphicsQualitySettings,
} from '../engine/watchdog.js';
import { normalizeLofiChannel } from '../audio/lofiChannels.js';
import {
  CHAT_DETENTS, normalizeChatDetent, normalizeLandscapePreset, resolvePortraitDetentHeights,
  resolveClosestChatDetent, resolveNextChatDetent, calculatePortraitChatSheetLayout,
  calculateLandscapeChatSheetLayout, createDefaultSheetLayout, normalizeSheetLayout,
} from '../ui/chatSheetLayout.js';
import {
  MEMORY_TIERS, MEMORY_TIER_QUOTAS, DEFAULT_MAX_MEMORIES, PROMPT_MAX_MEMORIES, PROMPT_CORE_PINNED_CAP,
  normalizeMemoryKey, sanitizeMemoryText, inferMemoryTier, normalizeMemoryEntry,
  countMemoriesByTier, pruneMemoriesByTier, filterEnduringMemories, extractOfflineMemories,
  applyEnduringMemories, buildResetScopePlan, formatTimeAway, selectRelevantMemories, selectPromptMemories,
} from './memoryAndResetUtils.js';
import {
  SAFE_CLIPBOARD_BACKUP_BYTES,
  MAX_MOOD_LOG_ENTRIES,
  STUDY_TIMER_MODES,
  createDefaultStudyDeskState,
  normalizeStudyDeskState,
  normalizeMoodLogEntry,
  normalizeMoodLogArray,
  migrateSessionPayloadWithDefaults,
  sanitizeMemoriesList,
  executeGranularResetOnContext,
  sanitizeBackupRecord,
  rebuildChatHistoryFromLog,
  buildBackupPayloadFromContext,
  buildCompactBackupJsonFromContext,
  importBackupJsonIntoContext,
} from './sessionBackup.js';

export {
  CHAT_DETENTS, normalizeChatDetent, resolvePortraitDetentHeights,
  resolveClosestChatDetent, resolveNextChatDetent,
  MEMORY_TIERS, MEMORY_TIER_QUOTAS, DEFAULT_MAX_MEMORIES, PROMPT_MAX_MEMORIES, PROMPT_CORE_PINNED_CAP,
  normalizeMemoryKey, sanitizeMemoryText, inferMemoryTier, normalizeMemoryEntry,
  countMemoriesByTier, pruneMemoriesByTier, filterEnduringMemories, extractOfflineMemories,
  applyEnduringMemories, buildResetScopePlan, formatTimeAway, selectRelevantMemories, selectPromptMemories,
  SAFE_CLIPBOARD_BACKUP_BYTES, MAX_MOOD_LOG_ENTRIES, STUDY_TIMER_MODES,
  createDefaultStudyDeskState, normalizeStudyDeskState, normalizeMoodLogEntry, normalizeMoodLogArray,
  sanitizeBackupRecord, rebuildChatHistoryFromLog,
};

// Runtime UI/scene hook registry wired by src/main.js to keep module dependencies strictly acyclic
export const appHooks = {};

// =========================================================================
// 2. APPLICATION STATE & CHARACTER-SCOPED REGISTRY (Default: "alice")
// =========================================================================
export const reducedMotionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

export const CHARACTERS_STORAGE_KEY = 'alice_study_characters_v2';
export const SESSION_STORAGE_KEY = 'alice_study_session_v1';
export const MEMORY_STORAGE_KEY = 'alice_study_memories_v1';
export const MAX_CHAT_LOG = 60;
export const MAX_CHAT_HISTORY = 20;
export const MAX_MEMORIES = DEFAULT_MAX_MEMORIES;
export const MAX_MEMORY_LEN = 140;

export function createDefaultSessionSlice(profile = null) {
  const defaultOutfit = resolveValidOutfitKey(profile, (!profile || profile.id === 'alice') ? 'red' : 'signature');
  return {
    version: 2, savedAt: null, mode: 'night', outfit: defaultOutfit, expression: 'warm',
    expandedEmotions: true, wheelFilter: 'primary', cameraPreset: 'desk', photoQualityTier: 2,
    lampOn: true, fairyOn: true, userToggledLamp: false, userToggledFairy: false,
    rainMode: 'auto', graphicsQuality: 'auto', lastManualQuality: 'balanced',
    bypassHDR: false, lowRamMode: false, capFps30: false, idleThrottle30: false,
    trackingMode: 'follow', cutoutAlgo: 'chroma',
    tolerance: 48, feather: 2, portraitScale: 1.0, verticalOffset: 0.0, curveDepth: 0.08,
    chatDetent: 'half', chatExpanded: false,
    chatHeightPx: null, chatHeightRatio: null,
    chatWidthPx: null, chatWidthRatio: null, chatLandscapePreset: 'standard',
    sheetLayouts: { face: createDefaultSheetLayout(), room: createDefaultSheetLayout() },
    autoSchedule: true, lastAutoSlotId: '',
    musicEnabled: true, musicVolume: 0.85, rainVolume: 0.70,
    voiceEnabled: true, voiceVolume: 0.50, foleyVolume: 0.75, lofiChannel: 'auto',
    allowOfflinePersistence: false,
    chatLog: [], chatHistory: [],
  };
}

export function createCharacterRecord(profileOpts = {}) {
  const profile = createCharacterProfile(profileOpts);
  return {
    profile,
    affective: createInitialAffectiveState(profile),
    memory: { enabled: true, items: [] },
    studyDesk: createDefaultStudyDeskState(),
    moodLog: [],
    session: createDefaultSessionSlice(profile),
  };
}

const initialAliceRecord = createCharacterRecord({ id: 'alice', name: 'Alice', isDefault: true });

export const state = {
  activeCharacterId: 'alice',
  characters: {
    alice: initialAliceRecord,
  },
  characterProfile: initialAliceRecord.profile,
  affective: initialAliceRecord.affective,
  studyDesk: normalizeStudyDeskState(initialAliceRecord.studyDesk),
  moodLog: [],

  mode: 'night',                 // 'daylight' | 'golden_hour' | 'blue_hour' | 'night'
  outfit: 'red',                 // 'red' | 'cream' | 'denim' | 'green' (or custom outfits[])
  expression: 'warm',            // Any of all 37 expressions (5 Signature Desk Poses + 32 Plutchik)
  expandedEmotions: true,        // Unified v2.7.0: all 37 expressions always active
  wheelFilter: 'primary',        // 'signature' | 'primary' | 'mild' | 'intense' | 'dyad' | 'all'
  cameraPreset: 'desk',          // 'desk' | 'closeup' | 'overview' | 'selfie'
  preSelfieCameraPreset: 'desk', // Restored cleanly when exiting Photo Mode
  photoQualityTier: 2,           // 1 (720x1280) | 2 (1080x1920 HD) | 3 (1440x2560 QHD+)
  activeSheet: null,             // null | 'chat' | 'face' | 'room'
  studioTab: 'face',             // 'face' | 'voice'
  settingsTab: 'av',             // 'av' | 'ai' | 'memory'
  voiceSlotFilter: 'all',        // 'all' | 'core' | 'plutchik' | 'custom'
  chatDetent: 'half',            // 'compact' | 'half' | 'expanded'
  chatExpanded: false,           // Derived / synced expanded flag (landscape wide or portrait expanded detent)
  chatHeightPx: null,            // Custom free-drag portrait height (px), cleared on tap-cycle
  chatHeightRatio: null,         // Custom free-drag portrait height ratio vs visualViewport height
  chatWidthPx: null,             // Custom free-drag landscape width (px), cleared on tap-cycle
  chatWidthRatio: null,          // Custom free-drag landscape width ratio vs window.innerWidth
  chatLandscapePreset: 'standard', // 'narrow' | 'standard' | 'wide'
  sheetLayouts: {
    face: createDefaultSheetLayout(),
    room: createDefaultSheetLayout(),
  },
  autoSchedule: true,            // Clock-driven weekly schedule automation
  lastAutoSlotId: '',            // Tracks last auto-applied `${tab}:${dayIdx}` slot
  musicEnabled: true,            // Unified mixer Music switch (default ON on fresh boot, fades in on first gesture)
  musicVolume: 0.85,             // 0.0..1.0 Lo-Fi Music volume (85% default)
  rainVolume: 0.70,              // 0.0..1.0 Rain & atmosphere volume
  voiceEnabled: true,            // Short emotion voice cue reactions
  voiceVolume: 0.50,             // 0.1..1.0 voice cue loudness (50% default)
  foleyVolume: 0.75,             // 0.0..1.0 prop foley & click loudness
  lofiChannel: 'auto',           // 'auto' | 'rainy_jazz' | 'sunny_campus' | 'golden_chill' | 'midnight_focus'
  rainMode: 'auto',              // 'auto' | 'on' | 'off' (controls GLSL Window Rain + Lo-Fi Rain wash)
  graphicsQuality: 'auto',       // 'auto' | 'lite' | 'balanced' | 'ultra'
  lastManualQuality: 'balanced', // Last non-auto tier ('lite' | 'balanced' | 'ultra')
  bypassHDR: false,              // Direct ACES+sRGB rendering (disposes offscreen HDR FBOs)
  lowRamMode: false,             // Local-LLM / low-RAM mode (implies bypassHDR + 6-slot portrait LRU)
  capFps30: false,               // Opt-in constant 30 FPS battery/legacy cap (OFF by default; idle auto-30 is always on)
  idleThrottle30: false,         // Legacy alias migrated cleanly into capFps30
  telemetryVisible: false,       // Engine Telemetry HUD (Key H, strictly OFF by default)

  referencePhoto: null,          // { id, name, base64, mimeType, dataUrl, imgElement, isDefault }
  refUseMode: 'ai',              // 'ai' | 'direct'

  trackingMode: 'follow',        // 'follow' | 'parallax'
  cutoutAlgo: 'chroma',          // 'chroma' | 'feather'
  tolerance: 48,
  feather: 2,
  portraitScale: 1.0,
  verticalOffset: 0.0,
  curveDepth: 0.08,
  portraitAspect: 1.0,

  packRunId: 0,
  selectionSeq: 0,
  uiCooldownUntil: 0,
  modalGhostGuardUntil: 0,
  packRunning: false,
  generatingSlots: new Set(),
  failedSlots: new Set(),

  lampOn: true,
  fairyOn: true,
  userToggledLamp: false,
  userToggledFairy: false,
  audioPlaying: false,
  isTyping: false,
  aiOffline: false,
  offlineToastShown: false,
  reducedMotion: Boolean(reducedMotionQuery?.matches),
  lastInteractionTime: performance.now(),
  speechTimer: null,

  // 2.5D Reactive Animation & Smooth Crossfade
  aliceAnim: {
    bounceTime: 0,
    tiltImpulse: 0,
    glowBoost: 0,
    crossfade: 1.0,
    shakeTime: 0,
    pokeCount: 0,
    lastPokeTime: 0,
  },

  // Touch Disambiguation
  pointer: new THREE.Vector2(0, 0),
  tapStart: { x: 0, y: 0, time: 0, valid: false },
  chatHistory: [],
  chatLog: [],        // Persistent UI transcript [{ role, text, exprKey, isOffline, ts }]
  memories: [],       // Long-term memory items [{ id, text, createdAt }]
  memoryEnabled: true,
  allowOfflinePersistence: false,
  lastVisitAt: null,  // ISO timestamp of previous saved session
  recentOfflineOpeners: [], // 8-turn anti-repeat ring buffer
  aliceVoiceFallbackWarned: new Set(),
};

export function markActiveInteraction() {
  state.lastInteractionTime = performance.now();
}

export function getActiveCharacterId() {
  return String(state.activeCharacterId || 'alice');
}

export function getActiveCharacterProfile() {
  const cid = getActiveCharacterId();
  if (!state.characters[cid]) {
    state.characters[cid] = createCharacterRecord({ id: cid, isDefault: cid === 'alice' });
  }
  state.characterProfile = state.characters[cid].profile;
  return state.characterProfile;
}

export function isCustomCharacterActive() {
  return getActiveCharacterId() !== 'alice' || Boolean(state.referencePhoto && !state.referencePhoto.isDefault);
}

// =========================================================================
// 2B. STORAGE PRIMITIVES (Android SharedPreferences + localStorage)
// =========================================================================
export function storageGet(key) {
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.getPersistentItem === 'function') {
      const nativeVal = window.AndroidBridge.getPersistentItem(key);
      if (nativeVal) return nativeVal;
    }
  } catch (_) {}
  try {
    return window.localStorage?.getItem(key) || '';
  } catch (_) {
    return '';
  }
}

export function storageSet(key, value) {
  let ok = false;
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.setPersistentItem === 'function') {
      ok = Boolean(window.AndroidBridge.setPersistentItem(key, value)) || ok;
    }
  } catch (_) {}
  try {
    window.localStorage?.setItem(key, value);
    ok = true;
  } catch (_) {}
  return ok;
}

export function storageRemove(key) {
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.removePersistentItem === 'function') {
      window.AndroidBridge.removePersistentItem(key);
    }
  } catch (_) {}
  try {
    window.localStorage?.removeItem(key);
  } catch (_) {}
}

function sanitizeMemoriesArray(rawItems) {
  return sanitizeMemoriesList(rawItems, MEMORY_TIER_QUOTAS);
}

export function buildSessionPayload() {
  const quality = normalizeGraphicsQuality(state.graphicsQuality, state.lowRamMode || state.bypassHDR ? 'lite' : 'auto');
  const lastManualQuality = ['lite', 'balanced', 'ultra'].includes(state.lastManualQuality)
    ? state.lastManualQuality
    : 'balanced';
  let detent = CHAT_DETENTS.includes(state.chatDetent)
    ? state.chatDetent
    : (state.chatExpanded ? 'expanded' : 'half');
  if (state.chatExpanded === true && detent !== 'expanded') detent = 'expanded';
  else if (state.chatExpanded === false && detent === 'expanded') detent = 'half';
  const toOptInt = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : null);
  const toOptRatio = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= 1 ? Number(v) : null);
  return {
    version: 2,
    savedAt: new Date().toISOString(),
    mode: normalizeAtmosphereMode(state.mode, 'night'),
    outfit: state.outfit,
    expression: state.expression,
    expandedEmotions: true,
    wheelFilter: state.wheelFilter,
    cameraPreset: state.cameraPreset === 'selfie' ? (state.preSelfieCameraPreset || 'desk') : state.cameraPreset,
    photoQualityTier: [1, 2, 3].includes(Number(state.photoQualityTier)) ? Number(state.photoQualityTier) : 2,
    lampOn: Boolean(state.lampOn),
    fairyOn: Boolean(state.fairyOn),
    userToggledLamp: Boolean(state.userToggledLamp),
    userToggledFairy: Boolean(state.userToggledFairy),
    rainMode: ['auto', 'on', 'off'].includes(state.rainMode) ? state.rainMode : 'auto',
    graphicsQuality: quality,
    lastManualQuality,
    bypassHDR: Boolean(state.bypassHDR),
    lowRamMode: Boolean(state.lowRamMode),
    capFps30: Boolean(state.capFps30),
    idleThrottle30: Boolean(state.capFps30),
    trackingMode: state.trackingMode,
    cutoutAlgo: state.cutoutAlgo,
    tolerance: Number(state.tolerance),
    feather: Number(state.feather),
    portraitScale: Number(state.portraitScale),
    verticalOffset: Number(state.verticalOffset),
    curveDepth: Number(state.curveDepth),
    chatDetent: detent,
    chatExpanded: detent === 'expanded',
    chatHeightPx: toOptInt(state.chatHeightPx),
    chatHeightRatio: toOptRatio(state.chatHeightRatio),
    chatWidthPx: toOptInt(state.chatWidthPx),
    chatWidthRatio: toOptRatio(state.chatWidthRatio),
    chatLandscapePreset: normalizeLandscapePreset(state.chatLandscapePreset, detent === 'expanded'),
    sheetLayouts: {
      face: normalizeSheetLayout(state.sheetLayouts?.face),
      room: normalizeSheetLayout(state.sheetLayouts?.room),
    },
    autoSchedule: Boolean(state.autoSchedule),
    lastAutoSlotId: String(state.lastAutoSlotId || ''),
    musicEnabled: Boolean(state.musicEnabled),
    musicVolume: Number(state.musicVolume),
    rainVolume: Number(state.rainVolume),
    voiceEnabled: Boolean(state.voiceEnabled),
    voiceVolume: Number(state.voiceVolume),
    foleyVolume: Number(state.foleyVolume),
    lofiChannel: normalizeLofiChannel(state.lofiChannel),
    allowOfflinePersistence: Boolean(state.allowOfflinePersistence),
    chatLog: (state.allowOfflinePersistence
      ? state.chatLog.filter(Boolean)
      : state.chatLog.filter((m) => m && !m.isOffline)
    ).slice(-MAX_CHAT_LOG),
    chatHistory: state.chatHistory.slice(-MAX_CHAT_HISTORY),
  };
}

export function syncActiveCharacterRecord() {
  const cid = getActiveCharacterId();
  if (!state.characters[cid]) {
    state.characters[cid] = createCharacterRecord({ id: cid, isDefault: cid === 'alice' });
  }
  const rec = state.characters[cid];
  rec.profile = createCharacterProfile({ ...rec.profile, ...state.characterProfile, id: cid, isDefault: cid === 'alice' });
  rec.affective = normalizeAffectiveState(state.affective, rec.profile);
  rec.memory = {
    enabled: Boolean(state.memoryEnabled),
    items: pruneMemoriesByTier(state.memories, MEMORY_TIER_QUOTAS),
  };
  rec.studyDesk = normalizeStudyDeskState(state.studyDesk);
  rec.moodLog = normalizeMoodLogArray(state.moodLog, MAX_MOOD_LOG_ENTRIES);
  rec.session = buildSessionPayload();
  state.characterProfile = rec.profile;
  state.affective = rec.affective;
  state.studyDesk = rec.studyDesk;
  state.moodLog = rec.moodLog;
  return rec;
}

export function saveAllCharactersToStorage() {
  syncActiveCharacterRecord();
  const cid = getActiveCharacterId();
  const payload = {
    version: 2,
    activeCharacterId: cid,
    characters: state.characters,
  };
  return storageSet(CHARACTERS_STORAGE_KEY, JSON.stringify(payload));
}

export function loadMemoriesFromStorage() {
  try {
    const raw = storageGet(MEMORY_STORAGE_KEY);
    if (!raw) return { enabled: true, items: [] };
    const parsed = JSON.parse(raw);
    const enabled = parsed?.enabled !== false;
    const items = sanitizeMemoriesArray(parsed?.items);
    return { enabled, items };
  } catch (_) {
    return { enabled: true, items: [] };
  }
}

export function saveMemoriesToStorage() {
  const okV2 = saveAllCharactersToStorage();
  if (getActiveCharacterId() === 'alice') {
    const okLegacy = storageSet(
      MEMORY_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        enabled: Boolean(state.memoryEnabled),
        items: pruneMemoriesByTier(state.memories, MEMORY_TIER_QUOTAS),
      })
    );
    return okV2 || okLegacy;
  }
  return okV2;
}

export function saveAffectiveState() {
  appHooks.onAffectiveStateChanged?.(state.affective);
  return saveAllCharactersToStorage();
}

export function addMemories(candidates, { respectToggle = true, defaultTier = null, defaultPinned = false } = {}) {
  if (respectToggle && !state.memoryEnabled) return [];
  const res = applyEnduringMemories(state.memories, candidates, {
    maxMemories: MEMORY_TIER_QUOTAS,
    defaultTier,
    defaultPinned,
  });
  state.memories = res.memories;
  if (res.added.length > 0 || res.updated.length > 0) {
    saveMemoriesToStorage();
  }
  return [...res.added, ...res.updated];
}

export function removeMemoryById(id) {
  const before = state.memories.length;
  state.memories = state.memories.filter((m) => m.id !== id);
  if (state.memories.length !== before) {
    saveMemoriesToStorage();
    return true;
  }
  return false;
}

export function toggleMemoryPinById(id) {
  const idx = state.memories.findIndex((m) => m.id === id);
  if (idx < 0) return null;
  const cur = normalizeMemoryEntry(state.memories[idx], idx);
  const next = { ...cur, pinned: !cur.pinned, updatedAt: Date.now() };
  state.memories[idx] = next;
  saveMemoriesToStorage();
  return next;
}

export function setMemoryTierById(id, tier) {
  if (!MEMORY_TIERS.includes(tier)) return null;
  const idx = state.memories.findIndex((m) => m.id === id);
  if (idx < 0) return null;
  const cur = normalizeMemoryEntry(state.memories[idx], idx);
  const next = { ...cur, tier, updatedAt: Date.now() };
  state.memories[idx] = next;
  saveMemoriesToStorage();
  return next;
}

export function executeGranularResetState({ scope = 'current', targets = {} } = {}) {
  return executeGranularResetOnContext({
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
  }, { scope, targets });
}

export function buildMemoryPromptBlock(nowMs = Date.now(), { maxItems = PROMPT_MAX_MEMORIES, corePinnedCap = PROMPT_CORE_PINNED_CAP, userText = '' } = {}) {
  const lines = [];
  const away = formatTimeAway(state.lastVisitAt, nowMs);
  if (away) {
    lines.push(`Last conversation with this user was ${away}.`);
  }
  const cap = Math.max(1, Math.min(Number(maxItems) || PROMPT_MAX_MEMORIES, PROMPT_MAX_MEMORIES));
  const chosen = selectPromptMemories(userText, { maxItems: cap, corePinnedCap }, state.memories);
  if (chosen.length > 0) {
    lines.push('Long-term memories you know about this user:');
    chosen.forEach((m) => {
      const tag = m.pinned ? '[pinned] ' : (m.tier === 'core' ? '[core] ' : '');
      lines.push(`- ${tag}${m.text}`);
    });
  }
  return lines.join('\n');
}

export function loadSessionFromStorage() {
  try {
    const raw = storageGet(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return null;
    return data;
  } catch (_) {
    return null;
  }
}

export function saveSessionState() {
  const okV2 = saveAllCharactersToStorage();
  if (getActiveCharacterId() === 'alice') {
    const okLegacy = storageSet(SESSION_STORAGE_KEY, JSON.stringify(buildSessionPayload()));
    return okV2 || okLegacy;
  }
  return okV2;
}

export function migrateSessionPayload(rawSess = {}, profile = null) {
  return migrateSessionPayloadWithDefaults(rawSess, createDefaultSessionSlice(profile));
}

export function applySessionData(sess) {
  if (!sess || typeof sess !== 'object') return false;
  const migrated = migrateSessionPayload(sess, state.characterProfile);

  if (migrated.savedAt) state.lastVisitAt = migrated.savedAt;
  else state.lastVisitAt = null;
  state.mode = normalizeAtmosphereMode(migrated.mode, 'night');
  state.outfit = resolveValidOutfitKey(state.characterProfile, migrated.outfit);
  state.photoQualityTier = [1, 2, 3].includes(Number(migrated.photoQualityTier)) ? Number(migrated.photoQualityTier) : 2;

  // Unified v2.7.0: all 37 expressions are always enabled
  state.expandedEmotions = true;
  state.chatDetent = migrated.chatDetent;
  state.chatExpanded = migrated.chatExpanded;
  state.chatHeightPx = migrated.chatHeightPx;
  state.chatHeightRatio = migrated.chatHeightRatio;
  state.chatWidthPx = migrated.chatWidthPx;
  state.chatWidthRatio = migrated.chatWidthRatio;
  state.chatLandscapePreset = migrated.chatLandscapePreset;
  state.sheetLayouts = {
    face: normalizeSheetLayout(migrated.sheetLayouts?.face),
    room: normalizeSheetLayout(migrated.sheetLayouts?.room),
  };
  if (typeof migrated.autoSchedule === 'boolean') state.autoSchedule = migrated.autoSchedule;
  if (typeof migrated.lastAutoSlotId === 'string') state.lastAutoSlotId = migrated.lastAutoSlotId;
  state.musicEnabled = migrated.musicEnabled;
  state.musicVolume = migrated.musicVolume;
  state.rainVolume = migrated.rainVolume;
  if (typeof migrated.voiceEnabled === 'boolean') state.voiceEnabled = migrated.voiceEnabled;
  state.voiceVolume = migrated.voiceVolume;
  state.foleyVolume = migrated.foleyVolume;
  state.lofiChannel = migrated.lofiChannel;
  state.allowOfflinePersistence = Boolean(migrated.allowOfflinePersistence);
  if (['signature', 'primary', 'mild', 'intense', 'dyad', 'all'].includes(migrated.wheelFilter)) {
    state.wheelFilter = migrated.wheelFilter;
  }
  if (EXPRESSION_MAP[migrated.expression]) {
    state.expression = migrated.expression;
  } else {
    state.expression = 'warm';
  }
  if (['desk', 'closeup', 'overview'].includes(migrated.cameraPreset)) {
    state.cameraPreset = migrated.cameraPreset;
    state.preSelfieCameraPreset = migrated.cameraPreset;
  }
  if (typeof migrated.lampOn === 'boolean') state.lampOn = migrated.lampOn;
  if (typeof migrated.fairyOn === 'boolean') state.fairyOn = migrated.fairyOn;
  if (typeof migrated.userToggledLamp === 'boolean') state.userToggledLamp = migrated.userToggledLamp;
  if (typeof migrated.userToggledFairy === 'boolean') state.userToggledFairy = migrated.userToggledFairy;
  if (['auto', 'on', 'off'].includes(migrated.rainMode)) state.rainMode = migrated.rainMode;
  state.graphicsQuality = migrated.graphicsQuality;
  state.lastManualQuality = migrated.lastManualQuality;
  state.bypassHDR = Boolean(migrated.bypassHDR);
  state.lowRamMode = Boolean(migrated.lowRamMode);
  state.capFps30 = Boolean(migrated.capFps30);
  state.idleThrottle30 = state.capFps30;
  if (migrated.trackingMode === 'follow' || migrated.trackingMode === 'parallax') state.trackingMode = migrated.trackingMode;
  if (migrated.cutoutAlgo === 'chroma' || migrated.cutoutAlgo === 'feather') state.cutoutAlgo = migrated.cutoutAlgo;
  if (Number.isFinite(migrated.tolerance)) state.tolerance = Math.min(95, Math.max(14, migrated.tolerance));
  if (Number.isFinite(migrated.feather)) state.feather = Math.min(4, Math.max(0, migrated.feather));
  if (Number.isFinite(migrated.portraitScale)) state.portraitScale = Math.min(1.45, Math.max(0.7, migrated.portraitScale));
  if (Number.isFinite(migrated.verticalOffset)) state.verticalOffset = Math.min(0.45, Math.max(-0.45, migrated.verticalOffset));
  if (Number.isFinite(migrated.curveDepth)) state.curveDepth = Math.min(0.3, Math.max(0, migrated.curveDepth));

  if (Array.isArray(migrated.chatLog)) {
    state.chatLog = migrated.chatLog
      .filter((m) => m && !m.isOffline && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim())
      .slice(-MAX_CHAT_LOG);
  } else {
    state.chatLog = [];
  }
  if (Array.isArray(migrated.chatHistory)) {
    state.chatHistory = migrated.chatHistory
      .filter((m) => m && (m.role === 'user' || m.role === 'model') && Array.isArray(m.parts) && m.parts[0]?.text)
      .slice(-MAX_CHAT_HISTORY);
  } else {
    state.chatHistory = [];
  }
  return true;
}

function hydrateLiveStateFromCharacterRecord(charId) {
  const cid = String(charId || 'alice');
  if (!state.characters[cid]) {
    state.characters[cid] = createCharacterRecord({ id: cid, isDefault: cid === 'alice' });
  }
  const rec = state.characters[cid];
  rec.profile = createCharacterProfile({ ...rec.profile, id: cid, isDefault: cid === 'alice' });
  rec.affective = normalizeAffectiveState(rec.affective, rec.profile);
  rec.memory = {
    enabled: rec.memory?.enabled !== false,
    items: sanitizeMemoriesArray(rec.memory?.items),
  };
  rec.studyDesk = normalizeStudyDeskState(rec.studyDesk);
  rec.moodLog = normalizeMoodLogArray(rec.moodLog, MAX_MOOD_LOG_ENTRIES);
  rec.session = migrateSessionPayload(rec.session, rec.profile);

  state.activeCharacterId = cid;
  state.characterProfile = rec.profile;
  state.affective = rec.affective;
  state.studyDesk = normalizeStudyDeskState(rec.studyDesk);
  state.moodLog = rec.moodLog.map((entry) => ({ ...entry }));
  state.memoryEnabled = rec.memory.enabled;
  state.memories = rec.memory.items.map((m) => ({ ...m }));
  state.recentOfflineOpeners = [];
  applySessionData(rec.session);
  return rec;
}

export function restorePersistedState() {
  // 1. Prefer v2 characterId-namespaced store
  try {
    const rawV2 = storageGet(CHARACTERS_STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      if (parsed && typeof parsed === 'object' && parsed.characters && typeof parsed.characters === 'object') {
        const nextChars = {};
        for (const [cid, rawRec] of Object.entries(parsed.characters)) {
          if (!cid || !rawRec || typeof rawRec !== 'object') continue;
          const profile = createCharacterProfile({
            ...(rawRec.profile || {}),
            id: cid,
            isDefault: cid === 'alice',
          });
          nextChars[cid] = {
            profile,
            affective: normalizeAffectiveState(rawRec.affective, profile),
            memory: {
              enabled: rawRec.memory?.enabled !== false,
              items: sanitizeMemoriesArray(rawRec.memory?.items),
            },
            studyDesk: normalizeStudyDeskState(rawRec.studyDesk),
            moodLog: normalizeMoodLogArray(rawRec.moodLog, MAX_MOOD_LOG_ENTRIES),
            session: migrateSessionPayload(rawRec.session, profile),
          };
        }
        if (!nextChars.alice) {
          nextChars.alice = createCharacterRecord({ id: 'alice', name: 'Alice', isDefault: true });
        }
        state.characters = nextChars;
        const targetId = nextChars[parsed.activeCharacterId] ? parsed.activeCharacterId : 'alice';
        hydrateLiveStateFromCharacterRecord(targetId);
        return true;
      }
    }
  } catch (_) {}

  // 2. Automatic one-way migration from legacy v2.6.x flat keys into characters["alice"]
  const memData = loadMemoriesFromStorage();
  const sess = loadSessionFromStorage();
  const aliceRec = createCharacterRecord({ id: 'alice', name: 'Alice', isDefault: true });
  aliceRec.memory = { enabled: memData.enabled, items: memData.items };
  if (sess) {
    aliceRec.session = migrateSessionPayload(sess);
  }
  state.characters = { alice: aliceRec };
  hydrateLiveStateFromCharacterRecord('alice');

  if (!sess && memData.items.length === 0) return false;
  // Persist migrated v2 structure cleanly
  saveAllCharactersToStorage();
  return Boolean(sess);
}

// =========================================================================
// 2C. MULTI-CHARACTER MANAGEMENT (CREATE / SWITCH / PROFILE / ARCHETYPE)
// =========================================================================
export function listCharacterProfiles() {
  syncActiveCharacterRecord();
  return Object.values(state.characters).map((rec) => rec.profile);
}

export function createCustomCharacterSlot({
  id = '',
  name = 'New Companion',
  personaPrompt = '',
  archetype = 'cozy_study_buddy',
  photoName = '',
} = {}) {
  syncActiveCharacterRecord();
  const existingIds = Object.keys(state.characters);
  const charId = id && id !== 'alice' && !state.characters[id]
    ? String(id)
    : createUniqueCharacterId(name, existingIds);
  const rec = createCharacterRecord({
    id: charId,
    name,
    personaPrompt,
    archetype,
    isDefault: false,
    photoName,
  });
  state.characters[charId] = rec;
  hydrateLiveStateFromCharacterRecord(charId);
  saveAllCharactersToStorage();
  return rec;
}

export function switchCharacter(characterId) {
  const targetId = String(characterId || 'alice');
  if (!state.characters[targetId]) return null;
  if (targetId === getActiveCharacterId()) {
    syncActiveCharacterRecord();
    return state.characters[targetId];
  }
  // Persist outgoing character completely before hydrating the incoming one
  syncActiveCharacterRecord();
  const rec = hydrateLiveStateFromCharacterRecord(targetId);
  saveAllCharactersToStorage();
  return rec;
}

export function updateActiveCharacterProfile(patch = {}) {
  const cid = getActiveCharacterId();
  const cur = getActiveCharacterProfile();
  const nextArch = patch.archetype === 'custom'
    ? 'custom'
    : (PERSONALITY_ARCHETYPES[patch.archetype] ? patch.archetype : cur.archetype);
  const nextSliders = patch.traitSliders
    ? patch.traitSliders
    : (patch.archetype && PERSONALITY_ARCHETYPES[patch.archetype]
      ? { ...PERSONALITY_ARCHETYPES[patch.archetype].traitSliders }
      : cur.traitSliders);
  const nextProfile = createCharacterProfile({
    ...cur,
    ...patch,
    id: cid,
    archetype: nextArch,
    traitSliders: nextSliders,
    bioCard: patch.bioCard ? { ...(cur.bioCard || {}), ...patch.bioCard } : cur.bioCard,
    isDefault: cid === 'alice',
  });
  state.characterProfile = nextProfile;
  if (state.characters[cid]) {
    state.characters[cid].profile = nextProfile;
  }
  saveAllCharactersToStorage();
  return nextProfile;
}
export function updateActiveCharacterTraitSliders(sliders = {}) {
  const cur = getActiveCharacterProfile();
  const merged = { ...(cur.traitSliders || {}), ...(sliders || {}) };
  return updateActiveCharacterProfile({ traitSliders: merged });
}
export function updateActiveCharacterBioCard(bioPatch = {}) {
  return updateActiveCharacterProfile({ bioCard: bioPatch });
}
export function upsertActiveCharacterOutfit(draft = {}) {
  const res = upsertCharacterOutfit(getActiveCharacterProfile(), draft);
  if (res.ok) updateActiveCharacterProfile({ outfits: res.outfits, customOutfitsInitialized: true });
  return res;
}
export function deleteActiveCharacterOutfit(outfitId) {
  const res = deleteCharacterOutfit(getActiveCharacterProfile(), outfitId);
  if (!res.ok) return res;
  updateActiveCharacterProfile({ outfits: res.outfits, customOutfitsInitialized: true });
  if (state.outfit === outfitId) { state.outfit = res.nextOutfitId || resolveValidOutfitKey(state.characterProfile); saveSessionState(); }
  return res;
}

export function setActiveCharacterArchetype(archetypeId) {
  if (!PERSONALITY_ARCHETYPES[archetypeId]) return null;
  return updateActiveCharacterProfile({ archetype: archetypeId, traitSliders: { ...PERSONALITY_ARCHETYPES[archetypeId].traitSliders } });
}

export function resetActiveCharacterMoodToBaseline(nowUnix = Math.floor(Date.now() / 1000)) {
  const prof = getActiveCharacterProfile();
  state.affective = {
    user_perception: { valence: 0, arousal: 0, control: 0, detected_gew_tag: 'neutral', intent: 'general_chat', source: 'reset' },
    ai_internal_mood: { ...getBaselineForProfile(prof) },
    last_expression: '',
    last_turn_hints: {},
    last_updated_unix: nowUnix,
  };
  if (state.characters[prof.id]) state.characters[prof.id].affective = state.affective;
  saveAllCharactersToStorage();
  return state.affective;
}

export function deleteCustomCharacter(characterId) {
  const cid = String(characterId || '');
  if (!cid || cid === 'alice' || !state.characters[cid]) return false;
  delete state.characters[cid];
  if (getActiveCharacterId() === cid) hydrateLiveStateFromCharacterRecord('alice');
  saveAllCharactersToStorage();
  return true;
}

// =========================================================================
// 2D. BACKUP JSON EXPORT & IMPORT (Delegated to src/character/sessionBackup.js)
// =========================================================================
function _getBackupContext() {
  return {
    state, appHooks, syncActiveCharacterRecord, getActiveCharacterId, createCharacterRecord,
    sanitizeMemoriesArray, migrateSessionPayload, hydrateLiveStateFromCharacterRecord,
    saveMemoriesToStorage, saveSessionState, addMemories, applySessionData,
    maxChatLog: MAX_CHAT_LOG, maxChatHistory: MAX_CHAT_HISTORY, maxMemories: MAX_MEMORIES,
  };
}
export function buildBackupPayload({ compact = false } = {}) { return buildBackupPayloadFromContext(_getBackupContext(), { compact }); }
export function buildCompactBackupJson({ safeClipboardBytes = SAFE_CLIPBOARD_BACKUP_BYTES } = {}) { return buildCompactBackupJsonFromContext(_getBackupContext(), { safeClipboardBytes }); }
export function importBackupJson(rawText) { return importBackupJsonIntoContext(rawText, _getBackupContext()); }

// Resizable LRU GPU texture cache (18 default / 6 low-RAM) protecting active crossfade textures
export const portraitCacheManager = new PortraitCacheManager({ maxVramSlots: VRAM_CACHE_CAPACITY, lowRamVramSlots: LOCAL_LLM_VRAM_CACHE_CAPACITY });
const _getProtectedTextures = () => appHooks.getProtectedPortraitTextures?.() || [];

export const expressionCache = {
  get size() { return portraitCacheManager.getVramCount(); },
  has(key) { return portraitCacheManager.has(key); },
  hasGenerated(key) { return portraitCacheManager.hasGenerated(key); },
  getGenerated(key) { return portraitCacheManager.getGenerated(key); },
  setGenerated(key, genEntry) { return portraitCacheManager.setGenerated(key, genEntry); },
  deleteGenerated(key) { return portraitCacheManager.deleteGenerated(key); },
  clearGenerated(opts) { portraitCacheManager.clearGenerated(opts); },
  get(key) { return portraitCacheManager.get(key) || undefined; },
  set(key, entry) { portraitCacheManager.set(key, entry, _getProtectedTextures()); return this; },
  delete(key) { return portraitCacheManager.delete(key, _getProtectedTextures()); },
  clear(opts) { portraitCacheManager.clear(_getProtectedTextures(), opts); },
  getThumb(key) { return portraitCacheManager.getThumb(key); },
  setCapacity(cap) { return portraitCacheManager.setCapacity(cap, _getProtectedTextures()); },
  setLowRamMode(enabled, override) { return portraitCacheManager.setLowRamMode(enabled, _getProtectedTextures(), override); },
  getStats() { return portraitCacheManager.getStats(); },
  values() { return portraitCacheManager.vramMap.values(); },
  keys() { return portraitCacheManager.vramMap.keys(); },
  entries() { return portraitCacheManager.vramMap.entries(); },
  [Symbol.iterator]() { return portraitCacheManager.vramMap[Symbol.iterator](); },
};
export const starterCache = new Map();
export function getCacheKey(outfit = state.outfit, expr = state.expression, refId = undefined, charId = state.activeCharacterId || 'alice') {
  const cid = charId || 'alice';
  const resolvedRef = refId || state.referencePhoto?.id || (cid === 'alice' ? 'default' : `base_${cid}`);
  return cid === 'alice' ? `${resolvedRef}::${outfit}::${expr}` : `${cid}::${resolvedRef}::${outfit}::${expr}`;
}

export function getSheetLayoutState(_sheetId = state.activeSheet || 'chat') {
  return {
    detent: state.chatDetent || 'half', expanded: Boolean(state.chatExpanded),
    heightPx: state.chatHeightPx ?? null, heightRatio: state.chatHeightRatio ?? null,
    widthPx: state.chatWidthPx ?? null, widthRatio: state.chatWidthRatio ?? null,
    landscapePreset: state.chatLandscapePreset || 'standard',
  };
}
export function setSheetLayoutState(_sheetId, patch = {}) {
  if (!patch || typeof patch !== 'object') return getSheetLayoutState();
  if ('detent' in patch) state.chatDetent = normalizeChatDetent(patch.detent, false);
  if ('expanded' in patch) state.chatExpanded = Boolean(patch.expanded);
  if ('heightPx' in patch) state.chatHeightPx = patch.heightPx;
  if ('heightRatio' in patch) state.chatHeightRatio = patch.heightRatio;
  if ('widthPx' in patch) state.chatWidthPx = patch.widthPx;
  if ('widthRatio' in patch) state.chatWidthRatio = patch.widthRatio;
  if ('landscapePreset' in patch) state.chatLandscapePreset = normalizeLandscapePreset(patch.landscapePreset, false);
  const shared = normalizeSheetLayout(getSheetLayoutState());
  state.sheetLayouts = { face: { ...shared }, room: { ...shared } };
  return getSheetLayoutState();
}

export function isPortraitViewport() { return (window.innerWidth / Math.max(1, window.innerHeight)) < 0.85; }
export function isSideBySideLandscape() { return window.innerWidth > window.innerHeight && window.innerWidth >= 520; }
export function isCompactLandscape() { return isSideBySideLandscape() && window.innerHeight <= 620; }

export function getLandscapeSheetWidthPx() {
  const active = state.activeSheet;
  if (active === 'chat' || active === 'face' || active === 'room') {
    const layout = getSheetLayoutState(active);
    return calculateLandscapeChatSheetLayout({
      windowWidth: window.innerWidth, chatLandscapePreset: layout.landscapePreset || 'standard',
      chatExpanded: active === 'chat' ? Boolean(state.chatExpanded) : layout.landscapePreset === 'wide',
      chatWidthPx: layout.widthPx, chatWidthRatio: layout.widthRatio,
    }).widthPx;
  }
  return calculateLandscapeChatSheetLayout({
    windowWidth: window.innerWidth, chatLandscapePreset: 'standard',
    chatExpanded: false, chatWidthPx: null, chatWidthRatio: null,
  }).widthPx;
}

export function getPortraitSheetHeightPx() {
  const active = state.activeSheet;
  if (active !== 'chat' && active !== 'face' && active !== 'room') return 0;
  const layout = getSheetLayoutState(active);
  const winH = (typeof window !== 'undefined' ? window.innerHeight : 800) || 800;
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  return calculatePortraitChatSheetLayout({
    windowHeight: winH, visualViewportHeight: vv?.height || winH, visualViewportOffsetTop: vv?.offsetTop || 0,
    chatDetent: layout.detent || 'half', chatExpanded: active === 'chat' ? Boolean(state.chatExpanded) : layout.detent === 'expanded',
    chatHeightPx: layout.heightPx, chatHeightRatio: layout.heightRatio, inputFocused: false,
  }).heightPx;
}

export function computePortraitChatSheetLayout(opts = {}) {
  const hasExplicit = opts && ('chatDetent' in opts || 'chatExpanded' in opts || 'chatHeightPx' in opts || 'chatHeightRatio' in opts);
  return calculatePortraitChatSheetLayout(hasExplicit ? opts : {
    chatDetent: state.chatDetent, chatExpanded: Boolean(state.chatExpanded),
    chatHeightPx: state.chatHeightPx, chatHeightRatio: state.chatHeightRatio, ...opts,
  });
}

// Unified Always-On 37-Expression Pool (5 Signature Desk Poses + 32 Plutchik Emotions)
export function getActiveExpressionList() { return ALL_EXPRESSIONS; }
export function getPackTargetExpressions(packType = 'starter') {
  return packType === 'full32' ? PLUTCHIK_EXPRESSIONS : (packType === 'all37' ? ALL_EXPRESSIONS : EXPRESSIONS);
}
export function mapExprForMode(stdKey) { return EXPRESSION_MAP[stdKey] ? stdKey : 'warm'; }

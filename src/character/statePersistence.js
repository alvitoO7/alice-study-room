import * as THREE from 'three';
import {
  EXPRESSIONS,
  PLUTCHIK_EXPRESSIONS,
  ALL_EXPRESSIONS,
  EXPRESSION_MAP,
  OUTFIT_META,
  MODE_META,
  PERSONALITY_ARCHETYPES,
  createCharacterProfile,
  createUniqueCharacterId,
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
  calculateLandscapeChatSheetLayout,
} from '../ui/chatSheetLayout.js';

export {
  CHAT_DETENTS, normalizeChatDetent, resolvePortraitDetentHeights,
  resolveClosestChatDetent, resolveNextChatDetent,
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
export const MAX_MEMORIES = 40;
export const MAX_MEMORY_LEN = 140;

export function createDefaultSessionSlice() {
  return {
    version: 2, savedAt: null, mode: 'evening', outfit: 'red', expression: 'warm',
    expandedEmotions: true, wheelFilter: 'primary', cameraPreset: 'desk',
    lampOn: true, fairyOn: true, userToggledLamp: false, userToggledFairy: false,
    rainMode: 'auto', graphicsQuality: 'auto', lastManualQuality: 'balanced',
    bypassHDR: false, lowRamMode: false,
    trackingMode: 'follow', cutoutAlgo: 'chroma',
    tolerance: 48, feather: 2, portraitScale: 1.0, verticalOffset: 0.0, curveDepth: 0.08,
    chatDetent: 'half', chatExpanded: false,
    chatHeightPx: null, chatHeightRatio: null,
    chatWidthPx: null, chatWidthRatio: null, chatLandscapePreset: 'standard',
    autoSchedule: true, lastAutoSlotId: '',
    musicEnabled: true, musicVolume: 0.85, rainVolume: 0.70,
    voiceEnabled: true, voiceVolume: 0.50, foleyVolume: 0.75, lofiChannel: 'auto',
    chatLog: [], chatHistory: [],
  };
}

export function createCharacterRecord(profileOpts = {}) {
  const profile = createCharacterProfile(profileOpts);
  return {
    profile,
    affective: createInitialAffectiveState(profile),
    memory: { enabled: true, items: [] },
    session: createDefaultSessionSlice(),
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

  mode: 'evening',               // 'evening' | 'morning' | 'weekend'
  outfit: 'red',                 // 'red' | 'cream' | 'denim' | 'green'
  expression: 'warm',            // Any of all 37 expressions (5 Signature Desk Poses + 32 Plutchik)
  expandedEmotions: true,        // Unified v2.7.0: all 37 expressions always active
  wheelFilter: 'primary',        // 'signature' | 'primary' | 'mild' | 'intense' | 'dyad' | 'all'
  cameraPreset: 'desk',          // 'desk' | 'closeup' | 'overview' | 'selfie'
  preSelfieCameraPreset: 'desk', // Restored cleanly when exiting selfie mode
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

export function normalizeMemoryKey(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizeMemoryText(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .replace(/^[-•*\s]+/, '')
    .trim()
    .slice(0, MAX_MEMORY_LEN);
}

function sanitizeMemoriesArray(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  return rawItems
    .filter((m) => m && typeof (typeof m === 'string' ? m : m.text) === 'string')
    .map((m, i) => {
      const text = sanitizeMemoryText(typeof m === 'string' ? m : m.text);
      if (!text) return null;
      return {
        id: String((typeof m === 'object' && m.id) ? m.id : `mem_${Date.now()}_${i}`),
        text,
        createdAt: (typeof m === 'object' && m.createdAt) ? m.createdAt : new Date().toISOString(),
      };
    })
    .filter(Boolean)
    .slice(-MAX_MEMORIES);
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
    mode: state.mode,
    outfit: state.outfit,
    expression: state.expression,
    expandedEmotions: true,
    wheelFilter: state.wheelFilter,
    cameraPreset: state.cameraPreset === 'selfie' ? (state.preSelfieCameraPreset || 'desk') : state.cameraPreset,
    lampOn: Boolean(state.lampOn),
    fairyOn: Boolean(state.fairyOn),
    userToggledLamp: Boolean(state.userToggledLamp),
    userToggledFairy: Boolean(state.userToggledFairy),
    rainMode: ['auto', 'on', 'off'].includes(state.rainMode) ? state.rainMode : 'auto',
    graphicsQuality: quality,
    lastManualQuality,
    bypassHDR: Boolean(state.bypassHDR),
    lowRamMode: Boolean(state.lowRamMode),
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
    autoSchedule: Boolean(state.autoSchedule),
    lastAutoSlotId: String(state.lastAutoSlotId || ''),
    musicEnabled: Boolean(state.musicEnabled),
    musicVolume: Number(state.musicVolume),
    rainVolume: Number(state.rainVolume),
    voiceEnabled: Boolean(state.voiceEnabled),
    voiceVolume: Number(state.voiceVolume),
    foleyVolume: Number(state.foleyVolume),
    lofiChannel: normalizeLofiChannel(state.lofiChannel),
    chatLog: state.chatLog.filter((m) => m && !m.isOffline).slice(-MAX_CHAT_LOG),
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
    items: state.memories.slice(-MAX_MEMORIES),
  };
  rec.session = buildSessionPayload();
  state.characterProfile = rec.profile;
  state.affective = rec.affective;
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
        items: state.memories.slice(-MAX_MEMORIES),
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

export function addMemories(candidates, { respectToggle = true } = {}) {
  if (respectToggle && !state.memoryEnabled) return [];
  const list = Array.isArray(candidates) ? candidates : [candidates];
  const existingKeys = new Set(state.memories.map((m) => normalizeMemoryKey(m.text)));
  const added = [];

  for (const rawItem of list) {
    const clean = sanitizeMemoryText(rawItem);
    if (clean.length < 3) continue;
    const norm = normalizeMemoryKey(clean);
    if (!norm || existingKeys.has(norm)) continue;
    // Skip near-duplicate substrings already covered by an existing memory
    let isNearDup = false;
    for (const existing of existingKeys) {
      if (existing.includes(norm) || norm.includes(existing)) {
        if (Math.min(existing.length, norm.length) >= 12) {
          isNearDup = true;
          break;
        }
      }
    }
    if (isNearDup) continue;

    const entry = {
      id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      text: clean,
      createdAt: new Date().toISOString(),
    };
    state.memories.push(entry);
    existingKeys.add(norm);
    added.push(entry);
  }

  if (state.memories.length > MAX_MEMORIES) {
    state.memories = state.memories.slice(-MAX_MEMORIES);
  }
  if (added.length > 0) saveMemoriesToStorage();
  return added;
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

export function extractOfflineMemories(userText) {
  const text = String(userText || '').trim();
  if (!text) return [];
  const found = [];

  const nameMatch = text.match(/\b(?:my name is|call me|nama(?:ku| saya))\s+([A-Za-z][A-Za-z' -]{1,24}?)(?=[.,!?]|$|\s+(?:and|dan|but|tapi|i'm|i am|from|studying))/i);
  if (nameMatch?.[1]) {
    found.push(`User's name is ${nameMatch[1].trim()}`);
  }

  const rememberMatch = text.match(/\b(?:remember(?:\s+that)?|ingat(?:\s+kalau)?)\s+([^.!?\n]{4,110})/i);
  if (rememberMatch?.[1]) {
    found.push(rememberMatch[1].trim());
  }

  const majorMatch = text.match(/\b(?:i(?:'m| am)\s+studying|my major is|aku\s+kuliah|jurusan(?:ku| saya))\s+([^.!?\n]{3,60})/i);
  if (majorMatch?.[1]) {
    found.push(`Studying ${majorMatch[1].trim()}`);
  }

  return found.slice(0, 2);
}

export function formatTimeAway(isoTimestamp, nowMs = Date.now()) {
  if (!isoTimestamp) return '';
  const thenMs = Date.parse(isoTimestamp);
  if (!Number.isFinite(thenMs)) return '';
  const diffMin = Math.floor((nowMs - thenMs) / 60000);
  if (diffMin < 5) return '';
  if (diffMin < 60) return `${diffMin} minutes ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hour${diffHr === 1 ? '' : 's'} ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
}

export function selectRelevantMemories(userText = '', limit = MAX_MEMORIES, memories = state.memories) {
  if (!Array.isArray(memories) || memories.length === 0) return [];
  if (memories.length <= limit) return memories.slice(-limit);
  const qTokens = new Set(
    String(userText || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3)
  );
  const scored = memories.map((m, idx) => {
    const text = String(m?.text || '');
    const words = text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    let score = 0;
    if (/user(?:'s)?\s+name\s+is/i.test(text)) score += 3;
    for (const w of words) {
      if (qTokens.has(w)) score += 2;
    }
    // Mild recency tiebreaker
    score += (idx / Math.max(1, memories.length)) * 0.5;
    return { m, score, idx };
  });
  scored.sort((a, b) => b.score - a.score || b.idx - a.idx);
  return scored.slice(0, limit).map((s) => s.m);
}

export function buildMemoryPromptBlock(nowMs = Date.now(), { maxItems = MAX_MEMORIES, userText = '' } = {}) {
  const lines = [];
  const away = formatTimeAway(state.lastVisitAt, nowMs);
  if (away) {
    lines.push(`Last conversation with this user was ${away}.`);
  }
  const chosen = maxItems < MAX_MEMORIES
    ? selectRelevantMemories(userText, maxItems, state.memories)
    : state.memories.slice(-MAX_MEMORIES);
  if (chosen.length > 0) {
    lines.push('Long-term memories you know about this user:');
    chosen.forEach((m) => {
      lines.push(`- ${m.text}`);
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

export function migrateSessionPayload(rawSess = {}) {
  const s = (rawSess && typeof rawSess === 'object') ? rawSess : {};
  const defaults = createDefaultSessionSlice();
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
    chatDetent,
    chatExpanded: chatDetent === 'expanded',
    chatHeightPx: toOptInt(s.chatHeightPx),
    chatHeightRatio: toOptRatio(s.chatHeightRatio),
    chatWidthPx: toOptInt(s.chatWidthPx),
    chatWidthRatio: toOptRatio(s.chatWidthRatio),
    chatLandscapePreset: normalizeLandscapePreset(s.chatLandscapePreset, s.chatExpanded === true),
    musicEnabled: typeof s.musicEnabled === 'boolean' ? s.musicEnabled : defaults.musicEnabled,
    musicVolume: Number.isFinite(Number(s.musicVolume)) ? Math.min(1.0, Math.max(0.0, Number(s.musicVolume))) : defaults.musicVolume,
    rainVolume: Number.isFinite(Number(s.rainVolume)) ? Math.min(1.0, Math.max(0.0, Number(s.rainVolume))) : defaults.rainVolume,
    voiceVolume: Number.isFinite(Number(s.voiceVolume)) ? Math.min(1.0, Math.max(0.1, Number(s.voiceVolume))) : defaults.voiceVolume,
    foleyVolume: Number.isFinite(Number(s.foleyVolume)) ? Math.min(1.0, Math.max(0.0, Number(s.foleyVolume))) : defaults.foleyVolume,
    lofiChannel: normalizeLofiChannel(s.lofiChannel),
  };
}

export function applySessionData(sess) {
  if (!sess || typeof sess !== 'object') return false;
  const migrated = migrateSessionPayload(sess);

  if (migrated.savedAt) state.lastVisitAt = migrated.savedAt;
  else state.lastVisitAt = null;
  if (MODE_META[migrated.mode]) state.mode = migrated.mode;
  else state.mode = 'evening';
  if (OUTFIT_META[migrated.outfit]) state.outfit = migrated.outfit;
  else state.outfit = 'red';

  // Unified v2.7.0: all 37 expressions are always enabled
  state.expandedEmotions = true;
  state.chatDetent = migrated.chatDetent;
  state.chatExpanded = migrated.chatExpanded;
  state.chatHeightPx = migrated.chatHeightPx;
  state.chatHeightRatio = migrated.chatHeightRatio;
  state.chatWidthPx = migrated.chatWidthPx;
  state.chatWidthRatio = migrated.chatWidthRatio;
  state.chatLandscapePreset = migrated.chatLandscapePreset;
  if (typeof migrated.autoSchedule === 'boolean') state.autoSchedule = migrated.autoSchedule;
  if (typeof migrated.lastAutoSlotId === 'string') state.lastAutoSlotId = migrated.lastAutoSlotId;
  state.musicEnabled = migrated.musicEnabled;
  state.musicVolume = migrated.musicVolume;
  state.rainVolume = migrated.rainVolume;
  if (typeof migrated.voiceEnabled === 'boolean') state.voiceEnabled = migrated.voiceEnabled;
  state.voiceVolume = migrated.voiceVolume;
  state.foleyVolume = migrated.foleyVolume;
  state.lofiChannel = migrated.lofiChannel;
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
  rec.session = migrateSessionPayload(rec.session);

  state.activeCharacterId = cid;
  state.characterProfile = rec.profile;
  state.affective = rec.affective;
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
            session: migrateSessionPayload(rawRec.session),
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
  const nextArchetype = PERSONALITY_ARCHETYPES[patch.archetype] ? patch.archetype : cur.archetype;
  const arch = PERSONALITY_ARCHETYPES[nextArchetype];
  const nextProfile = createCharacterProfile({
    ...cur,
    ...patch,
    id: cid,
    archetype: arch.id,
    isDefault: cid === 'alice',
  });
  nextProfile.decay_rate = arch.decay_rate;
  nextProfile.baseline_personality = { ...arch.baseline_personality };
  state.characterProfile = nextProfile;
  if (state.characters[cid]) {
    state.characters[cid].profile = nextProfile;
  }
  saveAllCharactersToStorage();
  return nextProfile;
}

export function setActiveCharacterArchetype(archetypeId) {
  if (!PERSONALITY_ARCHETYPES[archetypeId]) return null;
  return updateActiveCharacterProfile({ archetype: archetypeId });
}

export function resetActiveCharacterMoodToBaseline(nowUnix = Math.floor(Date.now() / 1000)) {
  const prof = getActiveCharacterProfile();
  const base = getBaselineForProfile(prof);
  state.affective = {
    user_perception: {
      valence: 0,
      arousal: 0,
      control: 0,
      detected_gew_tag: 'neutral',
      intent: 'general_chat',
      source: 'reset',
    },
    ai_internal_mood: { ...base },
    last_updated_unix: nowUnix,
  };
  if (state.characters[prof.id]) {
    state.characters[prof.id].affective = state.affective;
  }
  saveAllCharactersToStorage();
  return state.affective;
}

export function deleteCustomCharacter(characterId) {
  const cid = String(characterId || '');
  if (!cid || cid === 'alice' || !state.characters[cid]) return false;
  delete state.characters[cid];
  if (getActiveCharacterId() === cid) {
    hydrateLiveStateFromCharacterRecord('alice');
  }
  saveAllCharactersToStorage();
  return true;
}

// =========================================================================
// 2D. BACKUP JSON EXPORT & IMPORT (v2 characterId-namespaced + v1 legacy)
//     Text-only by design: excludes photos, voice audio, and API keys.
// =========================================================================
export const SAFE_CLIPBOARD_BACKUP_BYTES = 90 * 1024; // ~90 KB safe threshold for Android clipboard IPC

function sanitizeBackupRecord(rec, { compact = false } = {}) {
  const cleanSession = { ...(rec?.session || {}) };
  // Never leak accidental base64 image/audio blobs or secret keys into text backups
  delete cleanSession.referencePhoto;
  delete cleanSession.apiKeys;
  delete cleanSession.apiKey;
  if (Array.isArray(cleanSession.chatLog)) {
    cleanSession.chatLog = cleanSession.chatLog
      .filter((m) => m && !m.isOffline && typeof m.text === 'string' && !m.text.startsWith('data:'))
      .slice(-MAX_CHAT_LOG);
  }
  if (compact) {
    // Omit redundant chatHistory in compact clipboard exports; importBackupJson rebuilds it cleanly from chatLog
    delete cleanSession.chatHistory;
  } else if (Array.isArray(cleanSession.chatHistory)) {
    cleanSession.chatHistory = cleanSession.chatHistory.slice(-MAX_CHAT_HISTORY);
  }

  const cleanProfile = { ...(rec?.profile || {}) };
  delete cleanProfile.base64;
  delete cleanProfile.dataUrl;
  delete cleanProfile.apiKey;

  return {
    profile: cleanProfile,
    affective: rec?.affective ? JSON.parse(JSON.stringify(rec.affective)) : undefined,
    memory: {
      enabled: Boolean(rec?.memory?.enabled !== false),
      items: Array.isArray(rec?.memory?.items) ? rec.memory.items.slice(-MAX_MEMORIES) : [],
    },
    session: cleanSession,
  };
}

export function rebuildChatHistoryFromLog(chatLog = []) {
  if (!Array.isArray(chatLog) || chatLog.length === 0) return [];
  const turns = chatLog
    .filter((m) => m && !m.isOffline && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim())
    .slice(-MAX_CHAT_HISTORY)
    .map((m) => ({
      role: m.role,
      parts: [{ text: m.text.trim() }],
    }));
  const firstUserIdx = turns.findIndex((t) => t.role === 'user');
  return firstUserIdx === -1 ? [] : turns.slice(firstUserIdx);
}

export function buildBackupPayload({ compact = false } = {}) {
  const activeRec = syncActiveCharacterRecord();
  const cid = getActiveCharacterId();
  const cleanCharacters = {};
  for (const [key, rec] of Object.entries(state.characters)) {
    cleanCharacters[key] = sanitizeBackupRecord(rec, { compact });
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
  const activeClean = cleanCharacters[cid] || sanitizeBackupRecord(activeRec, { compact: false });
  return {
    ...base,
    memory: {
      enabled: Boolean(activeClean.memory.enabled),
      items: activeClean.memory.items.slice(-MAX_MEMORIES),
    },
    session: { ...activeClean.session },
  };
}

export function buildCompactBackupJson({ safeClipboardBytes = SAFE_CLIPBOARD_BACKUP_BYTES } = {}) {
  const payload = buildBackupPayload({ compact: true });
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

export function importBackupJson(rawText) {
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

      // Merge memories without duplicating existing items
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
      existingRec.memory.items = existingRec.memory.items.slice(-MAX_MEMORIES);
      if (typeof rawRec.memory?.enabled === 'boolean') {
        existingRec.memory.enabled = rawRec.memory.enabled;
      }

      if (rawRec.session && typeof rawRec.session === 'object') {
        const mergedSession = migrateSessionPayload(rawRec.session);
        // Rebuild chatHistory cleanly from chatLog when importing a compact backup
        if ((!Array.isArray(mergedSession.chatHistory) || mergedSession.chatHistory.length === 0)
            && Array.isArray(mergedSession.chatLog) && mergedSession.chatLog.length > 0) {
          mergedSession.chatHistory = rebuildChatHistoryFromLog(mergedSession.chatLog);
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
    } else if (Array.isArray(parsed.chatLog) || MODE_META[parsed.mode] || OUTFIT_META[parsed.outfit]) {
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
      .map((item) => (typeof item === 'string' ? item : (item && typeof item.text === 'string' ? item.text : '')))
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

// Resizable LRU GPU texture cache (18 default / 6 low-RAM) protecting active crossfade textures
export const portraitCacheManager = new PortraitCacheManager({
  maxVramSlots: VRAM_CACHE_CAPACITY,
  lowRamVramSlots: LOCAL_LLM_VRAM_CACHE_CAPACITY,
});

function _getProtectedTextures() {
  return appHooks.getProtectedPortraitTextures?.() || [];
}

// Map-compatible facade backed by PortraitCacheManager so all callers get bounded GPU VRAM LRU eviction
export const expressionCache = {
  get size() { return portraitCacheManager.getVramCount(); },
  has(key) { return portraitCacheManager.has(key); },
  hasGenerated(key) { return portraitCacheManager.hasGenerated(key); },
  getGenerated(key) { return portraitCacheManager.getGenerated(key); },
  setGenerated(key, genEntry) { return portraitCacheManager.setGenerated(key, genEntry); },
  deleteGenerated(key) { return portraitCacheManager.deleteGenerated(key); },
  clearGenerated(opts) { portraitCacheManager.clearGenerated(opts); },
  get(key) { return portraitCacheManager.get(key) || undefined; },
  set(key, entry) {
    portraitCacheManager.set(key, entry, _getProtectedTextures());
    return this;
  },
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
export const starterCache = new Map();    // `${outfit}::${expr}` -> { texture, thumbUrl, aspect }
export function getCacheKey(
  outfit = state.outfit,
  expr = state.expression,
  refId = undefined,
  charId = state.activeCharacterId || 'alice'
) {
  const cid = charId || 'alice';
  const resolvedRef = refId || state.referencePhoto?.id || (cid === 'alice' ? 'default' : `base_${cid}`);
  return cid === 'alice'
    ? `${resolvedRef}::${outfit}::${expr}`
    : `${cid}::${resolvedRef}::${outfit}::${expr}`;
}

export function isPortraitViewport() {
  return (window.innerWidth / Math.max(1, window.innerHeight)) < 0.85;
}

export function isSideBySideLandscape() {
  return window.innerWidth > window.innerHeight && window.innerWidth >= 520;
}

export function isCompactLandscape() {
  return isSideBySideLandscape() && window.innerHeight <= 620;
}

export function getLandscapeSheetWidthPx() {
  const isChat = state.activeSheet === 'chat';
  return calculateLandscapeChatSheetLayout({
    windowWidth: window.innerWidth,
    chatLandscapePreset: isChat ? state.chatLandscapePreset : 'standard',
    chatExpanded: isChat ? Boolean(state.chatExpanded) : false,
    chatWidthPx: isChat ? state.chatWidthPx : null,
    chatWidthRatio: isChat ? state.chatWidthRatio : null,
  }).widthPx;
}

export function computePortraitChatSheetLayout(opts = {}) {
  const hasExplicit = opts && ('chatDetent' in opts || 'chatExpanded' in opts || 'chatHeightPx' in opts || 'chatHeightRatio' in opts);
  return calculatePortraitChatSheetLayout(
    hasExplicit
      ? opts
      : {
        chatDetent: state.chatDetent,
        chatExpanded: Boolean(state.chatExpanded),
        chatHeightPx: state.chatHeightPx,
        chatHeightRatio: state.chatHeightRatio,
        ...opts,
      },
  );
}

// Unified Always-On 37-Expression Pool (5 Signature Desk Poses + 32 Plutchik Emotions)
export function getActiveExpressionList() {
  return ALL_EXPRESSIONS;
}

export function getPackTargetExpressions(packType = 'starter') {
  if (packType === 'full32') return PLUTCHIK_EXPRESSIONS;
  if (packType === 'all37') return ALL_EXPRESSIONS;
  return EXPRESSIONS; // Quick Starter (5 Signature Desk Poses)
}

export function mapExprForMode(stdKey) {
  return EXPRESSION_MAP[stdKey] ? stdKey : 'warm';
}

import * as THREE from 'three';
import {
  EXPRESSIONS,
  PLUTCHIK_EXPRESSIONS,
  EXPRESSION_MAP,
  STD_TO_PLUTCHIK,
  OUTFIT_META,
  MODE_META,
} from './aliceCatalog.js';

// Runtime UI/scene hook registry wired by src/main.js to keep module dependencies strictly acyclic
export const appHooks = {};

// =========================================================================
// 2. APPLICATION STATE
// =========================================================================
export const reducedMotionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

export const state = {
  mode: 'evening',               // 'evening' | 'morning' | 'weekend'
  outfit: 'red',                 // 'red' | 'cream' | 'denim' | 'green'
  expression: 'warm',            // standard 5 moods or 32 Plutchik emotions
  expandedEmotions: false,       // Advanced setting: Plutchik's 32-emotion wheel
  wheelFilter: 'primary',        // 'primary' | 'mild' | 'intense' | 'dyad' | 'all'
  cameraPreset: 'desk',          // 'desk' | 'closeup' | 'overview' | 'selfie'
  preSelfieCameraPreset: 'desk', // Restored cleanly when exiting selfie mode
  activeSheet: null,             // null | 'chat' | 'face' | 'room'
  studioTab: 'face',             // 'face' | 'voice'
  voiceSlotFilter: 'all',        // 'all' | 'core' | 'plutchik' | 'custom'
  chatExpanded: false,           // Expanded multi-line rich chat sheet mode
  autoSchedule: true,            // Clock-driven weekly schedule automation
  lastAutoSlotId: '',            // Tracks last auto-applied `${tab}:${dayIdx}` slot
  voiceEnabled: true,            // Short emotion voice cue reactions
  voiceVolume: 0.85,             // 0.1..1.0 voice cue loudness

  referencePhoto: null,          // { id, name, base64, mimeType, dataUrl, imgElement }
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
};

export function markActiveInteraction() {
  state.lastInteractionTime = performance.now();
}

// =========================================================================
// 2B. PERSISTENT SESSION & LONG-TERM MEMORY SYSTEM (Android SharedPrefs + localStorage)
// =========================================================================
export const SESSION_STORAGE_KEY = 'alice_study_session_v1';
export const MEMORY_STORAGE_KEY = 'alice_study_memories_v1';
export const MAX_CHAT_LOG = 60;
export const MAX_CHAT_HISTORY = 20;
export const MAX_MEMORIES = 40;
export const MAX_MEMORY_LEN = 140;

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

export function loadMemoriesFromStorage() {
  try {
    const raw = storageGet(MEMORY_STORAGE_KEY);
    if (!raw) return { enabled: true, items: [] };
    const parsed = JSON.parse(raw);
    const enabled = parsed?.enabled !== false;
    const items = Array.isArray(parsed?.items)
      ? parsed.items
          .filter((m) => m && typeof m.text === 'string' && sanitizeMemoryText(m.text))
          .slice(-MAX_MEMORIES)
          .map((m, i) => ({
            id: String(m.id || `mem_${Date.now()}_${i}`),
            text: sanitizeMemoryText(m.text),
            createdAt: m.createdAt || new Date().toISOString(),
          }))
      : [];
    return { enabled, items };
  } catch (_) {
    return { enabled: true, items: [] };
  }
}

export function saveMemoriesToStorage() {
  return storageSet(
    MEMORY_STORAGE_KEY,
    JSON.stringify({
      version: 1,
      enabled: Boolean(state.memoryEnabled),
      items: state.memories.slice(-MAX_MEMORIES),
    })
  );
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

  const nameMatch = text.match(/\b(?:my name is|call me)\s+([A-Za-z][A-Za-z' -]{1,24}?)(?=[.,!?]|$|\s+(?:and|but|i'm|i am|from|studying))/i);
  if (nameMatch?.[1]) {
    found.push(`User's name is ${nameMatch[1].trim()}`);
  }

  const rememberMatch = text.match(/\bremember(?:\s+that)?\s+([^.!?\n]{4,110})/i);
  if (rememberMatch?.[1]) {
    found.push(rememberMatch[1].trim());
  }

  const majorMatch = text.match(/\b(?:i(?:'m| am)\s+studying|my major is)\s+([^.!?\n]{3,60})/i);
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

export function buildMemoryPromptBlock(nowMs = Date.now()) {
  const lines = [];
  const away = formatTimeAway(state.lastVisitAt, nowMs);
  if (away) {
    lines.push(`Last conversation with this user was ${away}.`);
  }
  if (state.memories.length > 0) {
    lines.push('Long-term memories you know about this user:');
    state.memories.slice(-MAX_MEMORIES).forEach((m) => {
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

export function buildSessionPayload() {
  return {
    version: 1,
    savedAt: new Date().toISOString(),
    mode: state.mode,
    outfit: state.outfit,
    expression: state.expression,
    expandedEmotions: Boolean(state.expandedEmotions),
    wheelFilter: state.wheelFilter,
    cameraPreset: state.cameraPreset === 'selfie' ? (state.preSelfieCameraPreset || 'desk') : state.cameraPreset,
    lampOn: Boolean(state.lampOn),
    fairyOn: Boolean(state.fairyOn),
    userToggledLamp: Boolean(state.userToggledLamp),
    userToggledFairy: Boolean(state.userToggledFairy),
    trackingMode: state.trackingMode,
    cutoutAlgo: state.cutoutAlgo,
    tolerance: Number(state.tolerance),
    feather: Number(state.feather),
    portraitScale: Number(state.portraitScale),
    verticalOffset: Number(state.verticalOffset),
    curveDepth: Number(state.curveDepth),
    chatExpanded: Boolean(state.chatExpanded),
    autoSchedule: Boolean(state.autoSchedule),
    lastAutoSlotId: String(state.lastAutoSlotId || ''),
    voiceEnabled: Boolean(state.voiceEnabled),
    voiceVolume: Number(state.voiceVolume),
    chatLog: state.chatLog.filter((m) => m && !m.isOffline).slice(-MAX_CHAT_LOG),
    chatHistory: state.chatHistory.slice(-MAX_CHAT_HISTORY),
  };
}

export function saveSessionState() {
  return storageSet(SESSION_STORAGE_KEY, JSON.stringify(buildSessionPayload()));
}

export function applySessionData(sess) {
  if (!sess || typeof sess !== 'object') return false;

  if (sess.savedAt) state.lastVisitAt = sess.savedAt;
  if (MODE_META[sess.mode]) state.mode = sess.mode;
  if (OUTFIT_META[sess.outfit]) state.outfit = sess.outfit;
  if (typeof sess.expandedEmotions === 'boolean') state.expandedEmotions = sess.expandedEmotions;
  if (typeof sess.chatExpanded === 'boolean') state.chatExpanded = sess.chatExpanded;
  if (typeof sess.autoSchedule === 'boolean') state.autoSchedule = sess.autoSchedule;
  if (typeof sess.lastAutoSlotId === 'string') state.lastAutoSlotId = sess.lastAutoSlotId;
  if (typeof sess.voiceEnabled === 'boolean') state.voiceEnabled = sess.voiceEnabled;
  if (Number.isFinite(sess.voiceVolume)) state.voiceVolume = Math.min(1.0, Math.max(0.1, Number(sess.voiceVolume)));
  if (['primary', 'mild', 'intense', 'dyad', 'all'].includes(sess.wheelFilter)) {
    state.wheelFilter = sess.wheelFilter;
  }
  if (EXPRESSION_MAP[sess.expression]) {
    const isPlutchik = Boolean(PLUTCHIK_EXPRESSIONS.find((e) => e.key === sess.expression));
    state.expression = (state.expandedEmotions === isPlutchik)
      ? sess.expression
      : (state.expandedEmotions ? (STD_TO_PLUTCHIK[sess.expression] || 'serenity') : mapPlutchikToStandard(sess.expression));
  }
  if (['desk', 'closeup', 'overview'].includes(sess.cameraPreset)) {
    state.cameraPreset = sess.cameraPreset;
    state.preSelfieCameraPreset = sess.cameraPreset;
  }
  if (typeof sess.lampOn === 'boolean') state.lampOn = sess.lampOn;
  if (typeof sess.fairyOn === 'boolean') state.fairyOn = sess.fairyOn;
  if (typeof sess.userToggledLamp === 'boolean') state.userToggledLamp = sess.userToggledLamp;
  if (typeof sess.userToggledFairy === 'boolean') state.userToggledFairy = sess.userToggledFairy;
  if (sess.trackingMode === 'follow' || sess.trackingMode === 'parallax') state.trackingMode = sess.trackingMode;
  if (sess.cutoutAlgo === 'chroma' || sess.cutoutAlgo === 'feather') state.cutoutAlgo = sess.cutoutAlgo;
  if (Number.isFinite(sess.tolerance)) state.tolerance = Math.min(95, Math.max(14, sess.tolerance));
  if (Number.isFinite(sess.feather)) state.feather = Math.min(4, Math.max(0, sess.feather));
  if (Number.isFinite(sess.portraitScale)) state.portraitScale = Math.min(1.45, Math.max(0.7, sess.portraitScale));
  if (Number.isFinite(sess.verticalOffset)) state.verticalOffset = Math.min(0.45, Math.max(-0.45, sess.verticalOffset));
  if (Number.isFinite(sess.curveDepth)) state.curveDepth = Math.min(0.3, Math.max(0, sess.curveDepth));

  if (Array.isArray(sess.chatLog)) {
    state.chatLog = sess.chatLog
      .filter((m) => m && !m.isOffline && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim())
      .slice(-MAX_CHAT_LOG);
  }
  if (Array.isArray(sess.chatHistory)) {
    state.chatHistory = sess.chatHistory
      .filter((m) => m && (m.role === 'user' || m.role === 'model') && Array.isArray(m.parts) && m.parts[0]?.text)
      .slice(-MAX_CHAT_HISTORY);
  }
  return true;
}

export function restorePersistedState() {
  const memData = loadMemoriesFromStorage();
  state.memoryEnabled = memData.enabled;
  state.memories = memData.items;

  const sess = loadSessionFromStorage();
  if (!sess) return false;
  return applySessionData(sess);
}

export function buildBackupPayload() {
  return {
    format: 'alice-study-room-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    memory: {
      enabled: Boolean(state.memoryEnabled),
      items: state.memories.slice(-MAX_MEMORIES),
    },
    session: buildSessionPayload(),
  };
}

export function importBackupJson(rawText) {
  const parsed = JSON.parse(rawText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup must be a valid JSON object or array.');
  }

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

// Caches with WebGL texture disposal tracking
export const expressionCache = new Map(); // key -> { rawImage, chromaHint, texture, thumbUrl, aspect, isAI }
export const starterCache = new Map();    // `${outfit}::${expr}` -> { texture, thumbUrl, aspect }
export function getCacheKey(outfit = state.outfit, expr = state.expression, refId = state.referencePhoto?.id || 'default') {
  return `${refId}::${outfit}::${expr}`;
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
  const w = Math.max(1, window.innerWidth);
  const compact = isCompactLandscape();
  const expandedChat = state.activeSheet === 'chat' && state.chatExpanded;
  if (compact) {
    return expandedChat ? Math.min(w * 0.62, 540) : Math.min(w * 0.50, 440);
  }
  return expandedChat ? Math.min(w * 0.54, 600) : Math.min(w * 0.44, 460);
}

export function getActiveExpressionList() {
  return state.expandedEmotions ? PLUTCHIK_EXPRESSIONS : EXPRESSIONS;
}

export function getPackTargetExpressions() {
  if (!state.expandedEmotions) return EXPRESSIONS;
  return PLUTCHIK_EXPRESSIONS.filter((e) => e.tier === 'primary');
}
export function mapExprForMode(stdKey) {
  return state.expandedEmotions ? (STD_TO_PLUTCHIK[stdKey] || 'serenity') : stdKey;
}

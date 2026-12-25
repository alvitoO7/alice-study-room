// =========================================================================
// FULL CHARACTER BUNDLE (.zip) EXPORT & IMPORT (`alice-character-bundle-v1`)
// Zero-dependency archive bundling characterProfile (outfits[], bioCard,
// bioCardMicro, traitSliders), optional tiered/pinned memories, reference
// photo, custom voice clips, and generated portraits across all outfits.
// =========================================================================

import {
  EXPRESSION_MAP,
  createCharacterProfile,
  createUniqueCharacterId,
  resolveCharacterOutfits,
  resolveOutfitMeta,
  buildRecoveredOutfitEntry,
  matchPortraitFilenameToKey,
} from './aliceCatalog.js';
import {
  DEFAULT_MAX_MEMORIES,
  normalizeMemoryEntry,
  pruneMemoriesByTier,
} from './memoryAndResetUtils.js';
import {
  encodeStoreZip,
  decodeZipEntries,
  detectAndUnpackPortraitContainer,
  bytesToBase64,
  base64ToBytes,
  bytesToDataUrl,
} from './portraitPackZip.js';
import {
  saveCharacterBasePhotoToDB,
  loadCharacterBasePhotoFromDB,
  saveCharacterPortraitToDB,
  loadCharacterPortraitsFromDB,
} from './portraitStore.js';
import {
  DEFAULT_REFERENCE_DATA_URL,
  PREBUILT_RED_PORTRAITS,
  PREBUILT_OUTFIT_PORTRAITS,
  processPortraitCutout,
} from './portraitPipeline.js';
import {
  state,
  appHooks,
  getActiveCharacterId,
  getActiveCharacterProfile,
  createCharacterRecord,
  switchCharacter,
  saveAllCharactersToStorage,
  getCacheKey,
  expressionCache,
} from './statePersistence.js';
import {
  loadCustomVoicePackFromDB,
  saveCustomVoiceClipToDB,
  getVoiceClipMapForCharacter,
} from '../audio/voiceAndLofiAudio.js';

export const CHARACTER_BUNDLE_FORMAT = 'alice-character-bundle-v1';
export const CHARACTER_BUNDLE_VERSION_TAG = '2.10.2';

function slugifyBundleName(name) {
  return String(name || 'companion')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'companion';
}

function dataUrlToBytesAndMime(dataUrl, fallbackMime = 'image/webp') {
  const str = String(dataUrl || '');
  const comma = str.indexOf(',');
  if (comma < 0) return { bytes: new Uint8Array(0), mime: fallbackMime };
  const header = str.slice(0, comma);
  const mimeMatch = header.match(/data:([^;]+)/i);
  const mime = mimeMatch ? mimeMatch[1].toLowerCase() : fallbackMime;
  return { bytes: base64ToBytes(str.slice(comma + 1)), mime };
}

function imageExtFromMime(mime) {
  const m = String(mime || '').toLowerCase();
  if (m.includes('png')) return 'png';
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
  return 'webp';
}

function imageMimeFromPath(p) {
  const lower = String(p || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'image/webp';
}

function audioExtFromMime(mime, fallbackName = '') {
  const m = String(mime || '').toLowerCase();
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  if (m.includes('wav')) return 'wav';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'm4a';
  if (m.includes('webm')) return 'webm';
  const extMatch = String(fallbackName || '').toLowerCase().match(/\.([a-z0-9]{2,5})$/);
  return extMatch ? extMatch[1] : 'mp3';
}

function audioMimeFromPath(p) {
  const lower = String(p || '').toLowerCase();
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.m4a') || lower.endsWith('.aac') || lower.endsWith('.mp4')) return 'audio/mp4';
  if (lower.endsWith('.webm')) return 'audio/webm';
  return 'audio/mpeg';
}

function normalizeRootZipEntries(rawEntries) {
  const keys = Array.from(rawEntries.keys()).filter(Boolean);
  if (keys.length === 0) return rawEntries;
  const firstParts = keys.map((k) => {
    const slash = k.indexOf('/');
    return slash > 0 ? k.slice(0, slash) : '';
  });
  const candidateRoot = firstParts[0];
  if (candidateRoot && firstParts.every((p) => p === candidateRoot)) {
    const prefix = `${candidateRoot}/`;
    const normalized = new Map();
    for (const [k, v] of rawEntries.entries()) {
      const stripped = k.startsWith(prefix) ? k.slice(prefix.length) : k;
      if (stripped) normalized.set(stripped, v);
    }
    return normalized;
  }
  return rawEntries;
}

function getEntryCaseInsensitive(entries, targetName) {
  const lower = targetName.toLowerCase();
  for (const [k, v] of entries.entries()) {
    if (k.toLowerCase() === lower) return { key: k, data: v };
  }
  return null;
}

function loadBundleImageElement(src) {
  return new Promise((resolve) => {
    if (!src || typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function createBundleThumbDataUrl(dataUrl) {
  const img = await loadBundleImageElement(dataUrl);
  if (!img || typeof document === 'undefined') return dataUrl;
  try {
    const maxDim = 256;
    const scale = Math.min(1, maxDim / Math.max(img.width || 256, img.height || 256));
    const c = document.createElement('canvas');
    c.width = Math.max(64, Math.round(img.width * scale));
    c.height = Math.max(64, Math.round(img.height * scale));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const out = c.toDataURL('image/webp', 0.82);
    c.width = 0;
    c.height = 0;
    return out;
  } catch (_) {
    return dataUrl;
  }
}

export function isCharacterBundleEntries(rawEntries) {
  if (!(rawEntries instanceof Map) || rawEntries.size === 0) return false;
  const entries = normalizeRootZipEntries(rawEntries);
  const manifestHit = getEntryCaseInsensitive(entries, 'manifest.json');
  if (!manifestHit) return false;
  try {
    const manifest = JSON.parse(new TextDecoder('utf-8').decode(manifestHit.data));
    return manifest?.format === CHARACTER_BUNDLE_FORMAT;
  } catch (_) {
    return false;
  }
}

export async function detectZipArchiveKind(source) {
  const rawEntries = await detectAndUnpackPortraitContainer(source);
  return isCharacterBundleEntries(rawEntries) ? 'character-bundle' : 'portrait-pack';
}

function sanitizeProfileForBundleExport(profile, charId) {
  const base = createCharacterProfile({
    ...(profile || {}),
    id: charId,
    isDefault: charId === 'alice',
  });
  const out = {
    id: base.id,
    name: base.name,
    archetype: base.archetype,
    bioCard: { ...(base.bioCard || {}) },
    bioCardMicro: base.bioCardMicro || '',
    traitSliders: { ...(base.traitSliders || {}) },
    outfits: resolveCharacterOutfits(base),
    customOutfitsInitialized: Boolean(base.customOutfitsInitialized),
    personaPrompt: base.personaPrompt || '',
    appearancePrompt: base.appearancePrompt || '',
    photoName: base.photoName || '',
    createdAt: base.createdAt || new Date().toISOString(),
  };
  if (typeof profile?.subtitle === 'string' && profile.subtitle.trim()) {
    out.subtitle = profile.subtitle.trim().slice(0, 120);
  }
  if (typeof profile?.accentColor === 'string' && profile.accentColor.trim()) {
    out.accentColor = profile.accentColor.trim().slice(0, 32);
  }
  return out;
}

async function resolveBundleAssetToBytesAndMime(src, fallbackMime = 'image/webp', fetchImpl = globalThis.fetch) {
  const s = String(src || '').trim();
  if (!s) return { bytes: new Uint8Array(0), mime: fallbackMime };
  if (s.startsWith('data:')) {
    return dataUrlToBytesAndMime(s, fallbackMime);
  }
  if (typeof fetchImpl !== 'function') {
    return { bytes: new Uint8Array(0), mime: fallbackMime };
  }
  try {
    const res = await fetchImpl(s);
    if (!res?.ok) return { bytes: new Uint8Array(0), mime: fallbackMime };
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const contentType = String(res.headers?.get?.('content-type') || '').split(';')[0].trim().toLowerCase();
    const mime = contentType || imageMimeFromPath(s) || fallbackMime;
    return { bytes, mime };
  } catch (_) {
    return { bytes: new Uint8Array(0), mime: fallbackMime };
  }
}

export async function buildCharacterBundleZip({
  characterId = getActiveCharacterId(),
  includeMemories = false,
  appVersion = '2.10.2-beta.2',
  profileOverride = null,
  memoriesOverride = null,
  referenceDataUrlOverride = undefined,
  portraitsOverride = null,
  voicesOverride = null,
  includePrebuiltAlice = true,
  fetchImpl = globalThis.fetch,
} = {}) {
  const charId = String(characterId || getActiveCharacterId() || 'alice');
  const charRec = state.characters?.[charId] || null;
  const rawProfile = profileOverride || charRec?.profile || getActiveCharacterProfile();
  const profile = sanitizeProfileForBundleExport(rawProfile, charId);
  const charName = profile.name || 'Companion';

  const entries = [];

  // 1. Reference photo (custom base photo first, falling back to built-in Alice default reference)
  let referenceSource = referenceDataUrlOverride;
  if (referenceSource === undefined) {
    const dbBase = await loadCharacterBasePhotoFromDB(charId).catch(() => null);
    referenceSource = dbBase?.dataUrl
      || (charId === getActiveCharacterId() && !state.referencePhoto?.isDefault ? state.referencePhoto?.dataUrl : null)
      || (charId === 'alice' && includePrebuiltAlice ? (state.referencePhoto?.dataUrl || DEFAULT_REFERENCE_DATA_URL) : null)
      || null;
  }
  let referencePath = null;
  if (referenceSource) {
    const { bytes, mime } = await resolveBundleAssetToBytesAndMime(referenceSource, 'image/jpeg', fetchImpl);
    if (bytes.length > 0) {
      referencePath = `reference.${imageExtFromMime(mime)}`;
      entries.push({ name: referencePath, data: bytes });
    }
  }

  // 2. Generated portraits across all outfits (IndexedDB overrides take precedence over built-in Alice prebuilts)
  const dbPortraits = Array.isArray(portraitsOverride)
    ? portraitsOverride
    : await loadCharacterPortraitsFromDB(charId).catch(() => []);
  const portraitMeta = [];
  const seenPortraitSlots = new Set();
  const seenPortraitPaths = new Set();

  for (let i = 0; i < (dbPortraits || []).length; i++) {
    const rec = dbPortraits[i];
    if (!rec?.dataUrl || !rec.outfit || !rec.exprKey) continue;
    const slotKey = `${rec.outfit}::${rec.exprKey}`;
    if (seenPortraitSlots.has(slotKey)) continue;
    const { bytes, mime } = await resolveBundleAssetToBytesAndMime(rec.dataUrl, 'image/webp', fetchImpl);
    if (bytes.length === 0) continue;
    const path = `portraits/${rec.outfit}/${rec.exprKey}.${imageExtFromMime(mime)}`;
    if (seenPortraitPaths.has(path)) continue;
    seenPortraitSlots.add(slotKey);
    seenPortraitPaths.add(path);
    entries.push({ name: path, data: bytes });
    portraitMeta.push({
      outfit: String(rec.outfit),
      exprKey: String(rec.exprKey),
      path,
      chromaHint: rec.chromaHint || null,
      aspect: Number.isFinite(Number(rec.aspect)) ? Number(rec.aspect) : 1.0,
    });
  }

  if (charId === 'alice' && includePrebuiltAlice && !Array.isArray(portraitsOverride)) {
    const prebuiltByOutfit = {
      red: PREBUILT_RED_PORTRAITS || {},
      cream: PREBUILT_OUTFIT_PORTRAITS?.cream || {},
      denim: PREBUILT_OUTFIT_PORTRAITS?.denim || {},
      green: PREBUILT_OUTFIT_PORTRAITS?.green || {},
    };
    const tasks = [];
    for (const [outfitKey, exprMap] of Object.entries(prebuiltByOutfit)) {
      const chromaHint = outfitKey === 'green' ? 'magenta' : 'green';
      for (const [exprKey, src] of Object.entries(exprMap)) {
        const slotKey = `${outfitKey}::${exprKey}`;
        if (!src || seenPortraitSlots.has(slotKey)) continue;
        seenPortraitSlots.add(slotKey);
        tasks.push({ outfitKey, exprKey, src, chromaHint });
      }
    }
    const BATCH_SIZE = 16;
    for (let i = 0; i < tasks.length; i += BATCH_SIZE) {
      const batch = tasks.slice(i, i + BATCH_SIZE);
      const resolved = await Promise.all(
        batch.map(async (t) => ({
          ...t,
          ...(await resolveBundleAssetToBytesAndMime(t.src, 'image/webp', fetchImpl)),
        })),
      );
      for (const item of resolved) {
        if (!item.bytes || item.bytes.length === 0) continue;
        const path = `portraits/${item.outfitKey}/${item.exprKey}.${imageExtFromMime(item.mime)}`;
        if (seenPortraitPaths.has(path)) continue;
        seenPortraitPaths.add(path);
        entries.push({ name: path, data: item.bytes });
        portraitMeta.push({
          outfit: item.outfitKey,
          exprKey: item.exprKey,
          path,
          chromaHint: item.chromaHint,
          aspect: 1.0,
        });
      }
    }
  }

  if (portraitMeta.length > 0) {
    entries.push({
      name: 'portraits/meta.json',
      data: JSON.stringify(portraitMeta, null, 2),
    });
  }

  // 3. Custom per-character voice clips
  let voiceList = [];
  if (Array.isArray(voicesOverride)) {
    voiceList = voicesOverride;
  } else {
    await loadCustomVoicePackFromDB(charId).catch(() => {});
    const vMap = getVoiceClipMapForCharacter(charId);
    voiceList = Array.from(vMap.values());
  }
  const voiceIndex = [];
  const seenVoiceKeys = new Set();
  for (let i = 0; i < voiceList.length; i++) {
    const clip = voiceList[i];
    if (!clip?.key || !EXPRESSION_MAP[clip.key] || typeof clip.dataUrl !== 'string' || !clip.dataUrl.startsWith('data:')) {
      continue;
    }
    if (seenVoiceKeys.has(clip.key)) continue;
    const { bytes, mime } = dataUrlToBytesAndMime(clip.dataUrl, 'audio/mpeg');
    if (bytes.length === 0) continue;
    const ext = audioExtFromMime(mime, clip.name);
    const path = `voices/${clip.key}.${ext}`;
    seenVoiceKeys.add(clip.key);
    entries.push({ name: path, data: bytes });
    voiceIndex.push({
      key: clip.key,
      name: String(clip.name || `${clip.key}.${ext}`).slice(0, 120),
      path,
      mimeType: mime,
      updatedAt: Number.isFinite(Number(clip.updatedAt)) ? Number(clip.updatedAt) : Date.now(),
    });
  }
  if (voiceIndex.length > 0) {
    entries.push({
      name: 'voices/index.json',
      data: JSON.stringify(voiceIndex, null, 2),
    });
  }

  // 4. Optional memories (included ONLY when includeMemories is true)
  let exportedMemoryCount = 0;
  if (includeMemories) {
    const rawMems = Array.isArray(memoriesOverride)
      ? memoriesOverride
      : (charId === getActiveCharacterId() ? state.memories : (charRec?.memory?.items || []));
    const normalizedMems = pruneMemoriesByTier(
      (rawMems || []).map((m) => normalizeMemoryEntry(m)).filter(Boolean),
      DEFAULT_MAX_MEMORIES,
    );
    exportedMemoryCount = normalizedMems.length;
    entries.push({
      name: 'memories.json',
      data: JSON.stringify({ enabled: true, items: normalizedMems }, null, 2),
    });
  }

  // 5. Profile & Manifest
  entries.unshift({
    name: 'profile.json',
    data: JSON.stringify(profile, null, 2),
  });

  const manifest = {
    format: CHARACTER_BUNDLE_FORMAT,
    appVersion: String(appVersion || '2.10.2-beta'),
    exportedAt: new Date().toISOString(),
    characterId: charId,
    characterName: charName,
    includeMemories: Boolean(includeMemories),
    outfitCount: Array.isArray(profile.outfits) ? profile.outfits.length : 0,
    portraitCount: portraitMeta.length,
    voiceCount: voiceIndex.length,
    memoryCount: exportedMemoryCount,
    hasReferencePhoto: Boolean(referencePath),
    referencePath,
  };

  entries.unshift({
    name: 'manifest.json',
    data: JSON.stringify(manifest, null, 2),
  });

  const zipBytes = encodeStoreZip(entries);
  const filename = `${slugifyBundleName(charName)}-bundle-v${CHARACTER_BUNDLE_VERSION_TAG}.zip`;
  return { zipBytes, manifest, filename };
}

export async function parseCharacterBundleZip(source) {
  const rawEntries = source instanceof Uint8Array || ArrayBuffer.isView(source)
    ? await decodeZipEntries(source instanceof Uint8Array ? source : new Uint8Array(source.buffer, source.byteOffset, source.byteLength))
    : await detectAndUnpackPortraitContainer(source);
  const entries = normalizeRootZipEntries(rawEntries);
  const decoder = new TextDecoder('utf-8');

  const manifestHit = getEntryCaseInsensitive(entries, 'manifest.json');
  if (!manifestHit) {
    throw new Error('Invalid Character Bundle: missing manifest.json');
  }
  let manifest;
  try {
    manifest = JSON.parse(decoder.decode(manifestHit.data));
  } catch (_) {
    throw new Error('Invalid Character Bundle: corrupt manifest.json');
  }
  if (manifest?.format !== CHARACTER_BUNDLE_FORMAT) {
    throw new Error(`Unsupported Character Bundle format: ${manifest?.format || 'unknown'}`);
  }

  const profileHit = getEntryCaseInsensitive(entries, 'profile.json');
  if (!profileHit) {
    throw new Error('Invalid Character Bundle: missing profile.json');
  }
  let profile;
  try {
    profile = JSON.parse(decoder.decode(profileHit.data));
  } catch (_) {
    throw new Error('Invalid Character Bundle: corrupt profile.json');
  }

  // Optional memories.json
  let memories = [];
  let hasMemoriesFile = false;
  const memHit = getEntryCaseInsensitive(entries, 'memories.json');
  if (memHit) {
    hasMemoriesFile = true;
    try {
      const parsedMem = JSON.parse(decoder.decode(memHit.data));
      const rawItems = Array.isArray(parsedMem) ? parsedMem : (Array.isArray(parsedMem?.items) ? parsedMem.items : []);
      memories = pruneMemoriesByTier(
        rawItems.map((m) => normalizeMemoryEntry(m)).filter(Boolean),
        DEFAULT_MAX_MEMORIES,
      );
    } catch (_) {
      memories = [];
    }
  }

  // Optional reference photo
  let reference = null;
  const manifestRefPath = String(manifest.referencePath || '').replace(/^\/+/, '');
  const refHit = (manifestRefPath && getEntryCaseInsensitive(entries, manifestRefPath))
    || Array.from(entries.entries())
      .map(([k, data]) => ({ key: k, data }))
      .find((e) => /^(?:base\/)?reference\.(webp|png|jpg|jpeg)$/i.test(e.key))
    || null;
  if (refHit && refHit.data?.length > 0) {
    const mime = imageMimeFromPath(refHit.key);
    reference = {
      path: refHit.key,
      mimeType: mime,
      bytes: refHit.data,
      dataUrl: bytesToDataUrl(refHit.data, mime),
      base64: bytesToBase64(refHit.data),
    };
  }

  // Voices
  const voices = [];
  const voiceIdxHit = getEntryCaseInsensitive(entries, 'voices/index.json');
  const seenVoiceKeys = new Set();
  if (voiceIdxHit) {
    try {
      const idxList = JSON.parse(decoder.decode(voiceIdxHit.data));
      for (const item of Array.isArray(idxList) ? idxList : []) {
        const cleanPath = String(item?.path || '').replace(/^\/+/, '');
        const hit = cleanPath ? getEntryCaseInsensitive(entries, cleanPath) : null;
        if (!hit || !EXPRESSION_MAP[item?.key] || seenVoiceKeys.has(item.key)) continue;
        const mime = item.mimeType || audioMimeFromPath(hit.key);
        seenVoiceKeys.add(item.key);
        voices.push({
          key: item.key,
          name: String(item.name || hit.key.split('/').pop() || `${item.key}.mp3`).slice(0, 120),
          mimeType: mime,
          dataUrl: bytesToDataUrl(hit.data, mime),
          updatedAt: Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : Date.now(),
        });
      }
    } catch (_) {}
  }
  if (voices.length === 0) {
    for (const [key, data] of entries.entries()) {
      const m = key.match(/^voices\/([^/]+)\.(mp3|wav|ogg|m4a|aac|webm)$/i);
      if (!m || !EXPRESSION_MAP[m[1]] || seenVoiceKeys.has(m[1])) continue;
      const mime = audioMimeFromPath(key);
      seenVoiceKeys.add(m[1]);
      voices.push({
        key: m[1],
        name: `${m[1]}.${m[2].toLowerCase()}`,
        mimeType: mime,
        dataUrl: bytesToDataUrl(data, mime),
        updatedAt: Date.now(),
      });
    }
  }

  // Portraits
  const portraits = [];
  const seenPortraitSlots = new Set();
  const metaHit = getEntryCaseInsensitive(entries, 'portraits/meta.json');
  if (metaHit) {
    try {
      const metaList = JSON.parse(decoder.decode(metaHit.data));
      for (const item of Array.isArray(metaList) ? metaList : []) {
        const cleanPath = String(item?.path || '').replace(/^\/+/, '');
        const hit = cleanPath ? getEntryCaseInsensitive(entries, cleanPath) : null;
        if (!hit || !item?.outfit || !item?.exprKey) continue;
        const slot = `${item.outfit}::${item.exprKey}`;
        if (seenPortraitSlots.has(slot)) continue;
        seenPortraitSlots.add(slot);
        const mime = imageMimeFromPath(hit.key);
        portraits.push({
          outfit: String(item.outfit),
          exprKey: String(item.exprKey),
          path: hit.key,
          mimeType: mime,
          dataUrl: bytesToDataUrl(hit.data, mime),
          chromaHint: item.chromaHint || null,
          aspect: Number.isFinite(Number(item.aspect)) ? Number(item.aspect) : 1.0,
        });
      }
    } catch (_) {}
  }
  if (portraits.length === 0) {
    for (const [key, data] of entries.entries()) {
      const m = key.match(/^portraits\/([^/]+)\/([^/]+)\.(webp|png|jpg|jpeg)$/i);
      if (!m) continue;
      const matchedExpr = matchPortraitFilenameToKey(`${m[2]}.${m[3]}`) || m[2];
      const slot = `${m[1]}::${matchedExpr}`;
      if (seenPortraitSlots.has(slot)) continue;
      seenPortraitSlots.add(slot);
      const mime = imageMimeFromPath(key);
      portraits.push({
        outfit: m[1],
        exprKey: matchedExpr,
        path: key,
        mimeType: mime,
        dataUrl: bytesToDataUrl(data, mime),
        chromaHint: null,
        aspect: 1.0,
      });
    }
  }

  return {
    manifest,
    profile,
    memories,
    hasMemoriesFile,
    reference,
    voices,
    portraits,
  };
}

export function resolveCollisionSafeBundleIdentity(rawProfile, existingCharacters = state.characters || {}) {
  const existingIds = Object.keys(existingCharacters || {});
  const sourceId = String(rawProfile?.id || '').trim();
  const baseName = String(rawProfile?.name || 'Companion').replace(/\s+/g, ' ').trim().slice(0, 32) || 'Companion';
  const existingNames = new Set(
    Object.values(existingCharacters || {}).map((rec) => String(rec?.profile?.name || '').trim().toLowerCase()),
  );

  const targetsBuiltInAlice = sourceId === 'alice';
  const idCollides = !sourceId || targetsBuiltInAlice || Boolean(existingCharacters?.[sourceId]);
  const nameCollides = targetsBuiltInAlice || existingNames.has(baseName.toLowerCase());

  const targetId = idCollides
    ? createUniqueCharacterId(baseName, existingIds)
    : sourceId;

  let resolvedName = baseName;
  if (nameCollides && !/\(imported\)$/i.test(baseName)) {
    const suffix = ' (Imported)';
    resolvedName = `${baseName.slice(0, Math.max(1, 32 - suffix.length)).trimEnd()}${suffix}`;
  }

  return {
    targetId,
    resolvedName,
    wasCollisionAvoided: idCollides || nameCollides,
    protectedBuiltInAlice: targetsBuiltInAlice,
  };
}

export async function importCharacterBundleFromZip(source, {
  importMemories = true,
  processCutout = true,
  switchAfterImport = true,
  onSwitchCharacter = null,
} = {}) {
  const parsed = await parseCharacterBundleZip(source);
  const { targetId, resolvedName, wasCollisionAvoided, protectedBuiltInAlice } =
    resolveCollisionSafeBundleIdentity(parsed.profile, state.characters);

  // Strip builtIn flags on imported custom outfits so imported companion remains editable & isolated
  const rawOutfits = Array.isArray(parsed.profile?.outfits)
    ? parsed.profile.outfits.map((o) => (o && typeof o === 'object' ? { ...o, builtIn: false } : o)).filter(Boolean)
    : null;

  const normalizedProfile = createCharacterProfile({
    ...parsed.profile,
    id: targetId,
    name: resolvedName,
    isDefault: false,
    outfits: rawOutfits,
    customOutfitsInitialized: true,
  });

  if (typeof parsed.profile?.subtitle === 'string' && parsed.profile.subtitle.trim()) {
    normalizedProfile.subtitle = parsed.profile.subtitle.trim().slice(0, 120);
  }
  if (typeof parsed.profile?.accentColor === 'string' && parsed.profile.accentColor.trim()) {
    normalizedProfile.accentColor = parsed.profile.accentColor.trim().slice(0, 32);
  }

  // Ensure any portrait outfit IDs in the archive exist on normalizedProfile.outfits
  const outfitIdSet = new Set(normalizedProfile.outfits.map((o) => o.id));
  for (const p of parsed.portraits) {
    if (p.outfit && !outfitIdSet.has(p.outfit)) {
      normalizedProfile.outfits.push(buildRecoveredOutfitEntry(p.outfit, p.chromaHint || 'green'));
      outfitIdSet.add(p.outfit);
    }
  }

  // Create isolated character record (never touching state.characters.alice)
  const rec = createCharacterRecord({
    ...normalizedProfile,
    id: targetId,
    isDefault: false,
  });
  rec.profile = normalizedProfile;

  // Optional tiered/pinned memories enforced through pruneMemoriesByTier (Core 16 / Pref 24 / Note 40 = 80)
  const importedMemories = (importMemories && parsed.hasMemoriesFile && Array.isArray(parsed.memories))
    ? pruneMemoriesByTier(
        parsed.memories.map((m) => normalizeMemoryEntry(m)).filter(Boolean),
        DEFAULT_MAX_MEMORIES,
      )
    : [];
  rec.memory = { enabled: true, items: importedMemories };

  // Reference photo
  const refId = `base_${targetId}`;
  let importedReference = false;
  if (parsed.reference?.dataUrl) {
    await saveCharacterBasePhotoToDB(targetId, {
      id: refId,
      name: normalizedProfile.photoName || `${resolvedName} Reference`,
      mimeType: parsed.reference.mimeType,
      dataUrl: parsed.reference.dataUrl,
      base64: parsed.reference.base64,
      isDefault: false,
    });
    importedReference = true;
  }

  // Portraits -> IndexedDB + expressionCache.setGenerated
  let importedPortraitCount = 0;
  const importedOutfits = new Set();
  for (const item of parsed.portraits) {
    const outfitMeta = resolveOutfitMeta(normalizedProfile, item.outfit);
    const resolvedChroma = item.chromaHint || outfitMeta?.chromaKey || 'green';
    let finalDataUrl = item.dataUrl;
    let finalThumbUrl = '';
    let finalAspect = item.aspect ?? 1.0;

    if (processCutout && typeof processPortraitCutout === 'function') {
      const img = await loadBundleImageElement(item.dataUrl);
      if (img && img.width > 0 && img.height > 0) {
        try {
          const processed = processPortraitCutout(
            img,
            state.cutoutAlgo,
            state.tolerance,
            state.feather,
            resolvedChroma,
          );
          if (processed?.webpDataUrl) finalDataUrl = processed.webpDataUrl;
          if (processed?.thumbUrl) finalThumbUrl = processed.thumbUrl;
          if (processed?.aspect) finalAspect = processed.aspect;
          processed?.texture?.dispose?.();
        } catch (_) {}
      }
    }
    if (!finalThumbUrl) {
      finalThumbUrl = await createBundleThumbDataUrl(finalDataUrl);
    }

    await saveCharacterPortraitToDB(targetId, item.outfit, item.exprKey, {
      dataUrl: finalDataUrl,
      thumbUrl: finalThumbUrl,
      chromaHint: resolvedChroma,
      refId,
      aspect: finalAspect,
    });
    const cacheKey = getCacheKey(item.outfit, item.exprKey, refId, targetId);
    expressionCache.setGenerated(cacheKey, {
      dataUrl: finalDataUrl,
      thumbUrl: finalThumbUrl,
      chromaHint: resolvedChroma,
      characterId: targetId,
      outfitKey: item.outfit,
      exprKey: item.exprKey,
      refId,
      aspect: finalAspect,
      createdAt: Date.now(),
    });
    importedOutfits.add(item.outfit);
    importedPortraitCount++;
  }

  // Voices -> IndexedDB
  let importedVoiceCount = 0;
  for (const clip of parsed.voices) {
    await saveCustomVoiceClipToDB({
      key: clip.key,
      name: clip.name,
      dataUrl: clip.dataUrl,
      updatedAt: clip.updatedAt,
    }, targetId);
    importedVoiceCount++;
  }

  // Choose initial outfit (first outfit with imported portraits, else first profile outfit)
  const preferredOutfit = Array.from(importedOutfits)[0] || normalizedProfile.outfits[0]?.id || 'signature';
  rec.session.outfit = preferredOutfit;

  state.characters[targetId] = rec;
  saveAllCharactersToStorage();

  if (switchAfterImport) {
    if (typeof onSwitchCharacter === 'function') {
      await onSwitchCharacter(targetId);
    } else if (typeof appHooks.switchActiveCharacterAndHydrate === 'function') {
      await appHooks.switchActiveCharacterAndHydrate(targetId);
    } else {
      switchCharacter(targetId);
    }
  }

  appHooks.updateReferenceUI?.();
  appHooks.updateOutfitUI?.(preferredOutfit);
  appHooks.renderAllExpressionUIs?.();

  return {
    characterId: targetId,
    characterName: resolvedName,
    outfitCount: normalizedProfile.outfits.length,
    portraitCount: importedPortraitCount,
    voiceCount: importedVoiceCount,
    memoryCount: importedMemories.length,
    hasReferencePhoto: importedReference,
    wasCollisionAvoided,
    protectedBuiltInAlice,
    activeOutfit: preferredOutfit,
  };
}

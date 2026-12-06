import {
  EXPRESSION_MAP,
  resolveCharacterOutfits,
  resolveOutfitMeta,
  buildRecoveredOutfitEntry,
  DEFAULT_ALICE_APPEARANCE_PROMPT,
  DEFAULT_ALICE_IDENTITY_LOCK_PROMPT,
  deriveCharacterNameFromFilename,
  sanitizeExpressionPromptForCustomRef,
  shouldRunFirstUploadVisionDescribe,
  applyVisionDescribeToProfile,
  matchPortraitFilenameToKey,
} from './aliceCatalog.js';
import {
  state,
  appHooks,
  markActiveInteraction,
  getActiveCharacterId,
  getActiveCharacterProfile,
  isCustomCharacterActive,
  listCharacterProfiles,
  createCustomCharacterSlot,
  updateActiveCharacterProfile,
  upsertActiveCharacterOutfit,
  switchCharacter,
  saveSessionState,
  expressionCache,
  getCacheKey,
  getPackTargetExpressions,
} from './statePersistence.js';
import {
  createStarterPortrait,
  finalizeCutoutOutputs,
  processPortraitCutout,
  loadImageElement,
  compressMobilePhoto,
  loadDefaultReferencePhoto,
  hasPrebuiltRedPortrait,
  hydratePrebuiltRedPortrait,
} from './portraitPipeline.js';
import {
  saveCharacterBasePhotoToDB,
  loadCharacterBasePhotoFromDB,
  deleteCharacterBasePhotoFromDB,
  saveCharacterPortraitToDB,
  loadCharacterPortraitFromDB,
  loadCharacterPortraitsFromDB,
} from './portraitStore.js';
import {
  AI_PROVIDER_META,
  aiConfig,
  fetchGeminiWithBackoff,
  hasImageGenerationCapability,
} from '../ai/providerEngine.js';
import {
  generatePortraitImageDataUrl,
  hasVisionDescribeCapability,
  describeCompanionReferencePhoto,
} from '../ai/imageProviderEngine.js';
import { audioEngine, loadCustomVoicePackFromDB } from '../audio/voiceAndLofiAudio.js';
import {
  getSceneHandles,
  applyPortraitTextureToBillboard,
  triggerAliceBounce,
} from '../scene/studyRoomV2.js';

let directCutoutCache = null;
const inFlightGeneratedHydrations = new Map();

export function isPortraitGenerated(
  outfitKey = state.outfit,
  exprKey = state.expression,
  refId = undefined,
  charId = getActiveCharacterId(),
) {
  const key = getCacheKey(outfitKey, exprKey, refId, charId);
  return Boolean(expressionCache.hasGenerated?.(key));
}

export function isPortraitReady(
  outfitKey = state.outfit,
  exprKey = state.expression,
  refId = undefined,
  charId = getActiveCharacterId(),
) {
  const key = getCacheKey(outfitKey, exprKey, refId, charId);
  return Boolean(
    expressionCache.has(key)
    || expressionCache.hasGenerated?.(key)
    || (charId === 'alice' && (!refId || refId === 'default' || refId === 'default_ref_12107') && hasPrebuiltRedPortrait(outfitKey, exprKey))
  );
}

/**
 * Re-hydrates a previously generated expression portrait from persistent source-of-truth
 * (generatedMap -> IndexedDB -> localStorage -> in-memory sandbox store) back into the
 * bounded GPU VRAM LRU on demand with ZERO API calls.
 */
export async function rehydrateGeneratedPortrait(
  outfitKey,
  exprKey,
  { applyImmediately = true, refId: explicitRefId, charId: explicitCharId, seq = null } = {},
) {
  const charId = explicitCharId || getActiveCharacterId();
  const refId = explicitRefId || state.referencePhoto?.id || (charId === 'alice' ? 'default' : `base_${charId}`);
  const cacheKey = getCacheKey(outfitKey, exprKey, refId, charId);

  if (expressionCache.has(cacheKey)) {
    const cached = expressionCache.get(cacheKey);
    if (
      applyImmediately
      && (seq === null || seq === state.selectionSeq)
      && getActiveCharacterId() === charId
      && state.outfit === outfitKey
      && state.expression === exprKey
      && state.refUseMode === 'ai'
    ) {
      applyPortraitTextureToBillboard(cached.texture, cached.aspect, true);
    }
    return cached;
  }

  let genRec = expressionCache.getGenerated?.(cacheKey) || null;
  if (!genRec?.dataUrl) {
    const dbRec = await loadCharacterPortraitFromDB(charId, outfitKey, exprKey, refId).catch(() => null);
    if (dbRec?.dataUrl) {
      const defaultChroma = resolveOutfitMeta(getActiveCharacterProfile(), outfitKey)?.chromaKey || 'green';
      genRec = expressionCache.setGenerated?.(cacheKey, {
        dataUrl: dbRec.dataUrl,
        thumbUrl: dbRec.thumbUrl || dbRec.dataUrl,
        chromaHint: dbRec.chromaHint || defaultChroma,
        characterId: charId,
        outfitKey,
        exprKey,
        refId: dbRec.refId || refId,
        aspect: dbRec.aspect || 1.0,
        createdAt: dbRec.updatedAt || Date.now(),
      }) || {
        dataUrl: dbRec.dataUrl,
        thumbUrl: dbRec.thumbUrl || dbRec.dataUrl,
        chromaHint: dbRec.chromaHint || defaultChroma,
        aspect: dbRec.aspect || 1.0,
      };
    }
  }

  if (!genRec?.dataUrl) return null;

  let job = inFlightGeneratedHydrations.get(cacheKey);
  if (!job) {
    job = (async () => {
      const img = await loadImageElement(genRec.dataUrl);
      if (typeof img.decode === 'function') {
        try { await img.decode(); } catch (_) {}
      }
      const tex = createTextureFromSavedCutoutImage(img, {
        existingThumbUrl: genRec.thumbUrl || '',
        generateThumb: !genRec.thumbUrl,
      });
      const entry = {
        rawImage: img,
        chromaHint: genRec.chromaHint || 'green',
        characterId: charId,
        outfitKey,
        exprKey,
        refId,
        texture: tex.texture,
        thumbUrl: genRec.thumbUrl || tex.thumbUrl || genRec.dataUrl,
        webpDataUrl: genRec.dataUrl,
        aspect: tex.aspect || genRec.aspect || 1.0,
        isAI: true,
        isGenerated: true,
      };
      expressionCache.set(cacheKey, entry);
      return entry;
    })();
    inFlightGeneratedHydrations.set(cacheKey, job);
  }

  let entry;
  try {
    entry = await job;
  } finally {
    if (inFlightGeneratedHydrations.get(cacheKey) === job) {
      inFlightGeneratedHydrations.delete(cacheKey);
    }
  }

  if (
    applyImmediately
    && entry
    && (seq === null || seq === state.selectionSeq)
    && getActiveCharacterId() === charId
    && state.outfit === outfitKey
    && state.expression === exprKey
    && state.refUseMode === 'ai'
  ) {
    applyPortraitTextureToBillboard(entry.texture, entry.aspect, true);
  }
  return entry;
}

/**
 * Pure, testable prompt builder for generateExpressionPortrait().
 * Strictly strips all hardcoded Alice physical traits when a custom uploaded
 * reference photo (refObj && !refObj.isDefault) or custom character profile is active.
 */
export function buildExpressionPortraitPrompt({
  outfitKey = 'red',
  exprKey = 'warm',
  refObj = null,
  characterProfile = getActiveCharacterProfile(),
} = {}) {
  const outfitInfo = resolveOutfitMeta(characterProfile, outfitKey);
  const exprInfo = EXPRESSION_MAP[exprKey] || EXPRESSION_MAP.warm;
  const isCustomRef = Boolean(refObj && !refObj.isDefault);
  const isCustomChar = Boolean(isCustomRef || (characterProfile && !characterProfile.isDefault && characterProfile.id !== 'alice'));
  const isMagenta = outfitInfo.chromaKey === 'magenta';
  const garmentLabel = (!isCustomChar && outfitKey === 'green') ? 'forest green sweater' : 'clothing';

  const chromaInstruction = isMagenta
    ? `isolated against a completely flat, solid, evenly-lit pure neon magenta (#FF00FF) studio background with ZERO shadows on the background and ZERO magenta color spill on ${isCustomChar ? 'their' : 'her'} skin, hair, or ${garmentLabel}`
    : `isolated against a completely flat, solid, evenly-lit pure neon green (#00FF00) studio background with ZERO shadows on the background and ZERO green color spill on ${isCustomChar ? 'their' : 'her'} skin, hair, or clothing`;

  let identityInstruction;
  if (isCustomRef) {
    // Strictly character-agnostic Face-Lock prompt: ZERO Alice physical traits!
    identityInstruction = 'STRICT FACE LOCK REFERENCE: Preserve the EXACT facial identity, skin tone, face shape, hair color, hairstyle, eye color, eyebrows, nose, lips, and distinctive physical traits of the person in the provided reference image. They must be unmistakably the exact same person.';
    const extraLook = String(characterProfile?.appearancePrompt || '').trim();
    if (extraLook) {
      identityInstruction += ` Locked Physical & Accessory Traits (preserve headwear, hijab, glasses, or jewelry across outfits): ${extraLook}`;
    }
  } else if (refObj && refObj.isDefault) {
    identityInstruction = DEFAULT_ALICE_IDENTITY_LOCK_PROMPT;
  } else if (isCustomChar) {
    const desc = (characterProfile?.appearancePrompt || '').trim()
      || `Subject: ${characterProfile?.name || 'Companion'}, a photorealistic person preserving consistent facial identity and natural hair/eye traits.`;
    identityInstruction = desc;
  } else {
    identityInstruction = characterProfile?.appearancePrompt || DEFAULT_ALICE_APPEARANCE_PROMPT;
  }

  const exprPrompt = isCustomChar
    ? sanitizeExpressionPromptForCustomRef(exprInfo.prompt)
    : exprInfo.prompt;

  return `Photorealistic studio waist-up portrait photograph in a wide 1:1 square frame.
${identityInstruction}
Outfit: wearing ${outfitInfo.prompt}.
Expression & Pose: ${exprPrompt}.
Strict Consistency: Straight-on eye-level front camera angle, centered waist-up framing with consistent shoulder height (shoulders around 55% down from top, crown around 14% from top) and generous empty studio background space on BOTH left and right sides so outstretched arms, waving hands, peace signs, and elbows NEVER touch or get cut off at the frame edges. Soft even studio lighting, sharp realistic photography. BACKGROUND REPLACEMENT RULE: Completely ignore, discard, and replace any room, furniture, walls, outdoor scenery, or background objects visible in the reference image with the flat solid studio chroma backdrop. Strictly ${chromaInstruction}. No desk, no chair, no background scenery, no text, no watermark.`;
}

export async function generateExpressionPortrait(outfitKey, exprKey, { force = false, applyImmediately = true } = {}) {
  const refObj = (state.referencePhoto && state.refUseMode === 'ai') ? state.referencePhoto : null;
  const charId = getActiveCharacterId();
  const refId = refObj ? refObj.id : (state.referencePhoto?.id || (charId === 'alice' ? 'default' : `base_${charId}`));
  const cacheKey = getCacheKey(outfitKey, exprKey, refId, charId);

  if (!force && expressionCache.has(cacheKey)) {
    const cached = expressionCache.get(cacheKey);
    if (applyImmediately && state.outfit === outfitKey && state.expression === exprKey && state.refUseMode === 'ai') {
      applyPortraitTextureToBillboard(cached.texture, cached.aspect, true);
    }
    appHooks.renderAllExpressionUIs?.();
    return cached;
  }

  // Decoupled persistence hit: if evicted from bounded GPU LRU (or after reload), re-hydrate with ZERO API calls!
  if (!force) {
    try {
      const rehydrated = await rehydrateGeneratedPortrait(outfitKey, exprKey, {
        applyImmediately,
        refId,
        charId,
      });
      if (rehydrated) {
        appHooks.renderAllExpressionUIs?.();
        return rehydrated;
      }
    } catch (_) {}
  }

  state.failedSlots.delete(cacheKey);
  state.generatingSlots.add(cacheKey);
  appHooks.renderAllExpressionUIs?.();

  if (applyImmediately && state.outfit === outfitKey && state.expression === exprKey) {
    appHooks.setPortraitLoading?.(true, `${refObj ? '🔒 ' : '✨ '}${EXPRESSION_MAP[exprKey].label}...`);
  }

  const outfitInfo = resolveOutfitMeta(getActiveCharacterProfile(), outfitKey);
  const promptText = buildExpressionPortraitPrompt({
    outfitKey,
    exprKey,
    refObj,
    characterProfile: getActiveCharacterProfile(),
  });

  try {
    const dataUrl = await generatePortraitImageDataUrl({ promptText, refObj, cfg: aiConfig });
    const img = await loadImageElement(dataUrl);
    const processed = processPortraitCutout(img, state.cutoutAlgo, state.tolerance, state.feather, outfitInfo.chromaKey);

    // Cleanly dispose old WebGL texture if overwriting same cache slot
    const oldEntry = expressionCache.get(cacheKey);
    if (oldEntry?.texture && oldEntry.texture !== getSceneHandles().alicePortraitMat?.map && oldEntry.texture !== getSceneHandles().alicePrevMat?.map) {
      oldEntry.texture.dispose();
    }

    const persistDataUrl = processed.webpDataUrl || dataUrl;
    const entry = {
      rawImage: img,
      chromaHint: outfitInfo.chromaKey,
      characterId: charId,
      outfitKey,
      exprKey,
      refId,
      texture: processed.texture,
      thumbUrl: processed.thumbUrl || persistDataUrl,
      webpDataUrl: persistDataUrl,
      aspect: processed.aspect,
      isAI: true,
      isGenerated: true,
    };
    expressionCache.setGenerated?.(cacheKey, {
      dataUrl: persistDataUrl,
      thumbUrl: entry.thumbUrl,
      chromaHint: outfitInfo.chromaKey,
      characterId: charId,
      outfitKey,
      exprKey,
      refId,
      aspect: processed.aspect,
      createdAt: Date.now(),
    });
    expressionCache.set(cacheKey, entry);

    // Persist generated 640x640 WebP expression under characterId so it survives reloads & sandboxed fallback
    saveCharacterPortraitToDB(charId, outfitKey, exprKey, {
      dataUrl: persistDataUrl,
      thumbUrl: entry.thumbUrl,
      chromaHint: outfitInfo.chromaKey,
      refId,
      aspect: processed.aspect,
    }).catch(() => {});

    if (applyImmediately && state.activeCharacterId === charId && state.outfit === outfitKey && state.expression === exprKey && state.refUseMode === 'ai') {
      applyPortraitTextureToBillboard(entry.texture, entry.aspect, true);
      triggerAliceBounce();
    }
    return entry;
  } catch (err) {
    state.failedSlots.add(cacheKey);
    throw err;
  } finally {
    state.generatingSlots.delete(cacheKey);
    if (state.generatingSlots.size === 0) appHooks.setPortraitLoading?.(false);
    appHooks.renderAllExpressionUIs?.();
  }
}

/**
 * Sequential Expression Pack Generator (Mobile-safe: 1 request at a time
 * prevents mobile network throttling & GPU spikes, skips already-cached or
 * generated/evicted slots to conserve quota, and reports accurate counts).
 * Supports packType: 'starter' (Quick 5 Signature Poses) | 'full32' (Full 32 Plutchik Pack).
 */
export async function generateFiveExpressionPack({ packType = 'starter', forceRegenerate = false } = {}) {
  if (state.refUseMode === 'direct') {
    state.refUseMode = 'ai';
    appHooks.updateReferenceUI?.();
  }

  if (isCustomCharacterActive() && !hasImageGenerationCapability(aiConfig)) {
    appHooks.showToast?.('📷 Offline / no Gemini image key — using your uploaded photo cleanly across all 37 moods');
    applyDirectUploadedCutout();
    return;
  }

  const outfitKey = state.outfit;
  const targetList = getPackTargetExpressions(packType);
  const missingList = forceRegenerate
    ? targetList
    : targetList.filter((expr) => {
        const cKey = getCacheKey(outfitKey, expr.key);
        return !expressionCache.has(cKey) && !hasPrebuiltRedPortrait(outfitKey, expr.key) && !expressionCache.hasGenerated?.(cKey);
      });

  const outfitShort = resolveOutfitMeta(getActiveCharacterProfile(), outfitKey)?.short || outfitKey;
  if (missingList.length === 0) {
    appHooks.showToast?.(`✨ All ${targetList.length} moods already ready for ${outfitShort}! Tap ↻ on any card to regenerate.`);
    return;
  }

  const runId = ++state.packRunId;
  state.packRunning = true;

  const total = missingList.length;
  const skipped = targetList.length - total;
  const btn = document.getElementById('btn-generate-pack');
  const btnFull = document.getElementById('btn-generate-pack-full');
  const progressWrap = document.getElementById('pack-progress-wrap');
  const progressText = document.getElementById('pack-progress-text');
  const progressBar = document.getElementById('pack-progress-bar');

  if (btn) btn.disabled = true;
  if (btnFull) btnFull.disabled = true;
  if (progressWrap) progressWrap.classList.remove('hidden');
  if (progressBar) progressBar.style.width = '6%';

  const skipNote = skipped > 0 ? ` (${skipped} cached)` : '';
  appHooks.showToast?.(
    state.referencePhoto
      ? `🔒 Generating ${total} Face-Locked moods${skipNote}...`
      : `✨ Generating ${total} moods${skipNote}...`
  );

  let finished = 0;
  let succeeded = 0;
  let failed = 0;

  for (let i = 0; i < missingList.length; i++) {
    if (runId !== state.packRunId) break;
    const expr = missingList[i];
    if (progressText) progressText.textContent = `Generating ${i + 1}/${total}: ${expr.label}...`;
    appHooks.setPortraitLoading?.(true, `Pack ${i + 1}/${total}: ${expr.label}...`);

    try {
      const entry = await generateExpressionPortrait(outfitKey, expr.key, {
        force: forceRegenerate,
        applyImmediately: false,
      });
      if (runId !== state.packRunId) break;
      finished++;
      succeeded++;
      if (progressBar) progressBar.style.width = `${Math.round((finished / total) * 100)}%`;

      // Apply only if this matches the currently selected expression, or if the active slot wasn't AI-ready yet
      const activeKey = getCacheKey(outfitKey, state.expression);
      const activeAlreadyReady = expressionCache.has(activeKey)
        || expressionCache.hasGenerated?.(activeKey)
        || hasPrebuiltRedPortrait(outfitKey, state.expression);
      if (state.outfit === outfitKey && state.refUseMode === 'ai' && (state.expression === expr.key || !activeAlreadyReady)) {
        state.expression = expr.key;
        appHooks.updateMoodBadgeUI?.(expr.key);
        applyPortraitTextureToBillboard(entry.texture, entry.aspect, true);
        triggerAliceBounce();
      }
    } catch (_) {
      if (runId !== state.packRunId) break;
      finished++;
      failed++;
      if (progressBar) progressBar.style.width = `${Math.round((finished / total) * 100)}%`;
    }
    appHooks.renderAllExpressionUIs?.();
  }

  if (runId === state.packRunId) {
    state.packRunning = false;
    if (btn) btn.disabled = false;
    if (btnFull) btnFull.disabled = false;
    appHooks.setPortraitLoading?.(false);
    setTimeout(() => {
      if (!state.packRunning && progressWrap) progressWrap.classList.add('hidden');
    }, 1200);
    if (succeeded === 0 && failed > 0) {
      appHooks.showToast?.(`⚠️ Pack failed: 0/${total} generated — AI portrait service unreachable`);
    } else if (failed > 0) {
      appHooks.showToast?.(`⚠️ Pack done: ${succeeded}/${total} generated (${failed} failed — tap ↻ to retry)`);
    } else {
      appHooks.showToast?.(`✨ Generated ${succeeded}/${total} moods for ${outfitShort}!`);
      audioEngine.playChime();
    }
  }
}

/**
 * Resolves the fallback portrait source for a given expression without EVER
 * leaking Alice's portraits onto a custom character.
 */
export function resolveFallbackPortraitStrategy({
  activeCharacterId = getActiveCharacterId(),
  referencePhoto = state.referencePhoto,
  outfitKey = state.outfit,
  exprKey = state.expression,
} = {}) {
  const isCustom = activeCharacterId !== 'alice' || Boolean(referencePhoto && !referencePhoto.isDefault);
  if (isCustom) {
    return {
      kind: referencePhoto?.imgElement || referencePhoto?.dataUrl ? 'uploaded_photo_fallback' : 'custom_placeholder',
      leaksAlice: false,
    };
  }
  if (hasPrebuiltRedPortrait(outfitKey, exprKey)) {
    return { kind: 'alice_prebuilt', leaksAlice: false };
  }
  return { kind: 'alice_starter', leaksAlice: false };
}

export function applyDirectUploadedCutout() {
  if (!state.referencePhoto?.imgElement) return null;
  const processed = processPortraitCutout(
    state.referencePhoto.imgElement,
    state.cutoutAlgo,
    state.tolerance,
    state.feather,
    'auto'
  );
  if (directCutoutCache?.texture && directCutoutCache.texture !== getSceneHandles().alicePortraitMat?.map && directCutoutCache.texture !== getSceneHandles().alicePrevMat?.map) {
    directCutoutCache.texture.dispose();
  }
  directCutoutCache = {
    refId: state.referencePhoto.id,
    texture: processed.texture,
    aspect: processed.aspect,
    thumbUrl: processed.thumbUrl,
  };
  applyPortraitTextureToBillboard(processed.texture, processed.aspect, true);
  return directCutoutCache;
}

export async function selectExpression(exprKey, { generateIfMissing = false, silent = false } = {}) {
  if (!EXPRESSION_MAP[exprKey]) return;
  markActiveInteraction();
  const seq = ++state.selectionSeq;
  state.expression = exprKey;
  appHooks.updateMoodBadgeUI?.(exprKey);
  appHooks.updateExpressionSelectionUI?.();
  if (window.__ALICE_BOOTED__) saveSessionState();

  if (state.refUseMode === 'direct' && state.referencePhoto) {
    if (!directCutoutCache || directCutoutCache.refId !== state.referencePhoto.id) {
      applyDirectUploadedCutout();
    }
    triggerAliceBounce();
    return;
  }

  const targetOutfit = state.outfit;
  const targetCharId = getActiveCharacterId();
  const targetRefId = state.referencePhoto?.id || (targetCharId === 'alice' ? 'default' : `base_${targetCharId}`);
  const key = getCacheKey(targetOutfit, exprKey, targetRefId, targetCharId);

  if (expressionCache.has(key)) {
    const entry = expressionCache.get(key);
    applyPortraitTextureToBillboard(entry.texture, entry.aspect, true);
    triggerAliceBounce();
    if (!silent) audioEngine.playClick(740);
    return;
  }

  // Generated Source-of-Truth hit (even after VRAM LRU eviction or reload): re-hydrate with ZERO placeholder fallback & ZERO API calls!
  try {
    const rehydrated = await rehydrateGeneratedPortrait(targetOutfit, exprKey, {
      applyImmediately: true,
      refId: targetRefId,
      charId: targetCharId,
      seq,
    });
    if (seq !== state.selectionSeq) return;
    if (rehydrated) {
      if (state.outfit === targetOutfit && state.expression === exprKey && getActiveCharacterId() === targetCharId && state.refUseMode === 'ai') {
        triggerAliceBounce();
        if (!silent) audioEngine.playClick(740);
      }
      return;
    }
  } catch (_) {}

  // Custom character path: NEVER fall back to Alice's prebuilt WebPs or illustrated Alice starter!
  if (isCustomCharacterActive()) {
    if (state.referencePhoto?.imgElement) {
      if (directCutoutCache && directCutoutCache.refId === state.referencePhoto.id) {
        applyPortraitTextureToBillboard(directCutoutCache.texture, directCutoutCache.aspect, true);
      } else {
        applyDirectUploadedCutout();
      }
      triggerAliceBounce();
      if (!silent) audioEngine.playClick(680);
    } else {
      const starter = createStarterPortrait(targetOutfit, exprKey, getActiveCharacterProfile());
      applyPortraitTextureToBillboard(starter.texture, starter.aspect, true);
      triggerAliceBounce();
      if (!silent) audioEngine.playClick(680);
    }

    if (generateIfMissing && !state.generatingSlots.has(key)) {
      if (!hasImageGenerationCapability(aiConfig)) {
        appHooks.showToast?.('📷 Offline / no image key — keeping uploaded photo for this mood');
        return;
      }
      try {
        await generateExpressionPortrait(state.outfit, exprKey, { force: false, applyImmediately: true });
      } catch (_) {
        appHooks.showToast?.(`📷 Couldn't generate ${EXPRESSION_MAP[exprKey].label} — using uploaded photo fallback`);
      }
    }
    return;
  }

  // Default "alice" path
  if (hasPrebuiltRedPortrait(targetOutfit, exprKey)) {
    try {
      const entry = await hydratePrebuiltRedPortrait(exprKey, targetOutfit);
      if (seq !== state.selectionSeq) return;
      if (entry && state.outfit === targetOutfit && state.expression === exprKey && state.refUseMode === 'ai') {
        applyPortraitTextureToBillboard(entry.texture, entry.aspect, true);
        triggerAliceBounce();
        if (!silent) audioEngine.playClick(740);
      }
    } catch (_) {}
  } else {
    const starter = createStarterPortrait(targetOutfit, exprKey);
    applyPortraitTextureToBillboard(starter.texture, starter.aspect, true);
    triggerAliceBounce();
    if (!silent) audioEngine.playClick(680);

    if (generateIfMissing && !state.generatingSlots.has(key)) {
      try {
        await generateExpressionPortrait(targetOutfit, exprKey, { force: false, applyImmediately: true });
      } catch (_) {
        appHooks.showToast?.(`⚠️ Couldn't generate ${EXPRESSION_MAP[exprKey].label} — tap Retry in Character`);
      }
    }
  }
}

export async function reprocessVisibleCutoutSettings() {
  if (state.refUseMode === 'direct' && state.referencePhoto) {
    applyDirectUploadedCutout();
    return;
  }
  const key = getCacheKey(state.outfit, state.expression);
  const cached = expressionCache.get(key);
  let srcImg = cached?.rawImage || null;
  if (!srcImg && cached?.prebuiltUrl) {
    try { srcImg = await loadImageElement(cached.prebuiltUrl); } catch (_) { srcImg = null; }
  }
  if (cached && srcImg) {
    const updated = processPortraitCutout(
      srcImg,
      state.cutoutAlgo,
      state.tolerance,
      state.feather,
      cached.chromaHint,
      { encodeWebp: false, generateThumb: !cached.prebuiltUrl },
    );
    const oldTex = cached.texture;
    cached.texture = updated.texture;
    if (updated.thumbUrl) cached.thumbUrl = updated.thumbUrl;
    cached.aspect = updated.aspect;
    applyPortraitTextureToBillboard(cached.texture, cached.aspect, false);
    if (oldTex && oldTex !== getSceneHandles().alicePrevMat?.map) oldTex.dispose();
    appHooks.renderAllExpressionUIs?.();
  } else if (isCustomCharacterActive() && state.referencePhoto?.imgElement) {
    applyDirectUploadedCutout();
  }
}

function createTextureFromSavedCutoutImage(img, { existingThumbUrl = '', generateThumb = true } = {}) {
  const w = img.width || 640;
  const h = img.height || 640;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  const out = finalizeCutoutOutputs(c, w, h, null, {
    encodeWebp: false,
    generateThumb: generateThumb && !existingThumbUrl,
  });
  return {
    ...out,
    thumbUrl: existingThumbUrl || out.thumbUrl,
  };
}

/**
 * Hydrates reference photo, saved generated portrait registry, and voice pack for active characterId.
 * Registers all saved generated portraits into lightweight generatedMap (ZERO upfront GPU VRAM blowup)
 * and hydrates ONLY the active expression texture immediately; evicted/unloaded slots re-hydrate on demand.
 */
export async function hydrateActiveCharacterAssets() {
  const charId = getActiveCharacterId();
  await loadCustomVoicePackFromDB(charId).catch(() => {});

  if (charId === 'alice') {
    try {
      state.referencePhoto = await loadDefaultReferencePhoto();
      state.refUseMode = 'ai';
    } catch (_) {}
    directCutoutCache = null;
  } else {
    // Custom character: load persisted 640x640 WebP base photo
    const savedBase = await loadCharacterBasePhotoFromDB(charId);
    if (savedBase?.dataUrl) {
      try {
        const imgElement = await loadImageElement(savedBase.dataUrl);
        state.referencePhoto = {
          id: `base_${charId}`,
          name: savedBase.name || `${getActiveCharacterProfile().name}.webp`,
          base64: savedBase.dataUrl.split(',')[1] || '',
          mimeType: savedBase.mimeType || 'image/webp',
          dataUrl: savedBase.dataUrl,
          imgElement,
          isDefault: false,
        };
        state.refUseMode = 'ai';
      } catch (_) {
        state.referencePhoto = null;
      }
    } else {
      state.referencePhoto = null;
    }
  }

  // Register ALL saved generated expressions into decoupled generatedMap (lightweight source of truth)
  const savedExprs = await loadCharacterPortraitsFromDB(charId).catch(() => []);
  const fallbackRefId = state.referencePhoto?.id || (charId === 'alice' ? 'default' : `base_${charId}`);
  const outfitCounts = new Map();
  const outfitChromaHints = new Map();

  for (const rec of savedExprs) {
    if (!rec?.dataUrl || !rec.outfit || !rec.exprKey) continue;
    outfitCounts.set(rec.outfit, (outfitCounts.get(rec.outfit) || 0) + 1);
    if (rec.chromaHint && !outfitChromaHints.has(rec.outfit)) {
      outfitChromaHints.set(rec.outfit, rec.chromaHint);
    }
    const recRefId = rec.refId || fallbackRefId;
    const genEntry = {
      dataUrl: rec.dataUrl,
      thumbUrl: rec.thumbUrl || rec.dataUrl,
      chromaHint: rec.chromaHint || 'green',
      characterId: charId,
      outfitKey: rec.outfit,
      exprKey: rec.exprKey,
      refId: recRefId,
      aspect: rec.aspect || 1.0,
      createdAt: rec.updatedAt || Date.now(),
    };
    expressionCache.setGenerated?.(getCacheKey(rec.outfit, rec.exprKey, recRefId, charId), genEntry);
    if (charId !== 'alice' && recRefId !== fallbackRefId) {
      expressionCache.setGenerated?.(getCacheKey(rec.outfit, rec.exprKey, fallbackRefId, charId), {
        ...genEntry,
        refId: fallbackRefId,
      });
    }
  }

  // Automatic IndexedDB orphan-outfit recovery (restores pre-update 'red', 'default_outfit', or custom imported outfits)
  if (outfitCounts.size > 0) {
    const existingIds = new Set(resolveCharacterOutfits(getActiveCharacterProfile()).map((o) => o.id));
    let recoveredAny = false;
    for (const [outfitId] of outfitCounts.entries()) {
      if (!existingIds.has(outfitId)) {
        const res = upsertActiveCharacterOutfit(buildRecoveredOutfitEntry(outfitId, outfitChromaHints.get(outfitId)));
        if (res.ok) {
          existingIds.add(outfitId);
          recoveredAny = true;
        }
      }
    }
    if (charId !== 'alice' && (outfitCounts.get(state.outfit) || 0) === 0) {
      let bestOutfit = state.outfit;
      let bestCount = 0;
      for (const [outfitId, cnt] of outfitCounts.entries()) {
        if (cnt > bestCount) {
          bestCount = cnt;
          bestOutfit = outfitId;
        }
      }
      if (bestCount > 0 && bestOutfit !== state.outfit) {
        state.outfit = bestOutfit;
        saveSessionState();
        recoveredAny = true;
      }
    }
    if (recoveredAny) {
      appHooks.updateOutfitUI?.(state.outfit);
    }
  }

  // Hydrate ONLY the currently active expression into GPU VRAM immediately (all others re-hydrate lazily!)
  const activeKey = getCacheKey(state.outfit, state.expression, fallbackRefId, charId);
  if (expressionCache.hasGenerated?.(activeKey)) {
    await rehydrateGeneratedPortrait(state.outfit, state.expression, {
      applyImmediately: false,
      refId: fallbackRefId,
      charId,
    }).catch(() => {});
  } else if (charId !== 'alice' && state.referencePhoto?.imgElement) {
    applyDirectUploadedCutout();
  }
}

/**
 * Full 4-Line Spec Flow when uploading 1 photo of a brand-new character:
 * 1. Auto-resize/crop oversized or weird-ratio photo to 640x640 WebP.
 * 2. Create a brand-new characterId slot (never overwriting "alice").
 * 3. Persist base photo in IndexedDB under characterId & normalize to shoulder-locked 1:1 at the desk right away.
 * 4. Load character-scoped empty voice pack (warns on Alice fallback) & sync UI.
 * 5. Generate active expression matching the photo's real appearance if online/keyed; cleanly keep uploaded fallback if offline.
 */
async function maybeAutoDescribeFirstCustomPhoto(charId, refObj) {
  try {
    const prof = getActiveCharacterProfile();
    if (getActiveCharacterId() !== charId || !shouldRunFirstUploadVisionDescribe(prof) || !hasVisionDescribeCapability(aiConfig)) {
      return null;
    }
    const vision = await describeCompanionReferencePhoto(refObj, aiConfig);
    if (!vision || getActiveCharacterId() !== charId) return null;
    const merged = applyVisionDescribeToProfile(getActiveCharacterProfile(), vision);
    updateActiveCharacterProfile({
      appearancePrompt: merged.appearancePrompt,
      outfits: merged.outfits,
    });
    state.outfit = resolveOutfitMeta(merged, state.outfit).id;
    saveSessionState();
    appHooks.updateCharacterIdentityUI?.();
    appHooks.updateOutfitUI?.(state.outfit);
    return merged;
  } catch (_) {
    return null;
  }
}

function runPostUploadDescribeAndGenerate(charId, refObj, nameLabel, { isNew = false } = {}) {
  const describePromise = Promise.race([
    maybeAutoDescribeFirstCustomPhoto(charId, refObj),
    new Promise((r) => setTimeout(() => r(null), 4000)),
  ]);
  void describePromise.then(() => {
    if (getActiveCharacterId() !== charId) return;
    const profName = getActiveCharacterProfile()?.name || nameLabel || 'Companion';
    const targetExpr = EXPRESSION_MAP[state.expression] ? state.expression : 'warm';
    if (hasImageGenerationCapability(aiConfig)) {
      const verb = isNew ? `✨ Created ${profName}!` : `📷 Attached photo to ${profName}!`;
      appHooks.showToast?.(`${verb} Generating ${EXPRESSION_MAP[targetExpr].label}...`);
      generateExpressionPortrait(state.outfit, targetExpr, { force: true, applyImmediately: true }).catch(() => {
        appHooks.showToast?.(`📷 Using ${profName}'s uploaded photo cleanly across all 37 moods`);
      });
    } else if (isNew) {
      appHooks.showToast?.(`📷 Created ${profName}! Offline / no image key — using uploaded photo across all 37 moods`);
    } else {
      appHooks.showToast?.(`📷 Attached photo to ${profName}!`);
    }
  });
}

export async function createCharacterFromUploadedPhoto(file, { nameOverride = '', personaPrompt = '' } = {}) {
  const compressed = await compressMobilePhoto(file, 640);
  const derivedName = (nameOverride || '').trim() || deriveCharacterNameFromFilename(file.name);
  const rec = createCustomCharacterSlot({
    name: derivedName,
    personaPrompt,
    photoName: compressed.name,
  });
  const charId = rec.profile.id;
  compressed.id = `base_${charId}`;
  state.referencePhoto = compressed;
  state.refUseMode = 'ai';

  await saveCharacterBasePhotoToDB(charId, compressed);
  await loadCustomVoicePackFromDB(charId).catch(() => {});

  // Immediately normalize & render shoulder-locked 1:1 portrait at the desk
  applyDirectUploadedCutout();
  saveSessionState();
  appHooks.onCharacterSwitched?.(charId, { isNew: true });

  runPostUploadDescribeAndGenerate(charId, compressed, rec.profile.name, { isNew: true });
  return rec;
}

export async function switchActiveCharacterAndHydrate(characterId) {
  const rec = switchCharacter(characterId);
  if (!rec) return null;
  await hydrateActiveCharacterAssets();
  appHooks.onCharacterSwitched?.(rec.profile.id, { isNew: false });
  return rec;
}

export async function createEmptyCompanionSlot(nameOverride = '') {
  const existing = listCharacterProfiles();
  const nextNum = existing.length + 1;
  const cleanName = String(nameOverride || '').trim() || `Companion ${nextNum}`;
  const rec = createCustomCharacterSlot({
    name: cleanName,
    photoName: '',
  });
  await switchActiveCharacterAndHydrate(rec.profile.id);
  appHooks.showToast?.(`✨ Created ${rec.profile.name} — add a photo, describe appearance, or import a Pack`);
  return rec;
}

export async function attachUploadedPhotoToActiveCharacter(file) {
  if (!file) return null;
  const activeId = getActiveCharacterId();
  if (activeId === 'alice') {
    return createCharacterFromUploadedPhoto(file);
  }
  const compressed = await compressMobilePhoto(file, 640);
  compressed.id = `base_${activeId}`;
  state.referencePhoto = compressed;
  state.refUseMode = 'ai';
  updateActiveCharacterProfile({ photoName: compressed.name });
  await saveCharacterBasePhotoToDB(activeId, compressed);
  applyDirectUploadedCutout();
  saveSessionState();
  appHooks.updateReferenceUI?.();
  appHooks.renderAllExpressionUIs?.();

  const curProf = getActiveCharacterProfile();
  runPostUploadDescribeAndGenerate(activeId, compressed, curProf?.name || 'Companion', { isNew: false });
  return curProf;
}

export async function removeReferencePhotoFromActiveCharacter() {
  const activeId = getActiveCharacterId();
  if (activeId === 'alice') {
    await switchActiveCharacterAndHydrate('alice');
    appHooks.showToast?.('👩🏻 Restored Alice\'s default reference photo');
    return { characterId: 'alice', action: 'restored_alice_default' };
  }
  const prof = getActiveCharacterProfile();
  await deleteCharacterBasePhotoFromDB(activeId).catch(() => {});
  directCutoutCache = null;
  state.referencePhoto = null;
  if ('referenceObj' in state) state.referenceObj = null;
  state.refUseMode = 'ai';
  updateActiveCharacterProfile({ photoName: '', referencePhotoDataUrl: '' });
  saveSessionState();
  await selectExpression(state.expression, { generateIfMissing: false, silent: true });
  appHooks.updateReferenceUI?.();
  appHooks.renderAllExpressionUIs?.();
  appHooks.showToast?.(`🖼️ Removed reference photo for ${prof?.name || 'companion'} (Appearance mode active)`);
  return { characterId: activeId, action: 'removed_custom_photo' };
}

async function readPoseFileAsDataUrl(file) {
  if (typeof file?.dataUrl === 'string' && file.dataUrl.startsWith('data:')) return file.dataUrl;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export async function importManualPosePackFiles(files, { outfitKey = state.outfit } = {}) {
  const list = Array.from(files || []);
  const charId = getActiveCharacterId();
  const profile = getActiveCharacterProfile();
  const outfitInfo = resolveOutfitMeta(profile, outfitKey);
  const targetOutfit = outfitInfo.id;
  const refId = state.referencePhoto?.id || (charId === 'alice' ? 'default' : `base_${charId}`);
  const matchedKeys = [];
  const unmatchedNames = [];
  let firstEntry = null;

  for (let i = 0; i < list.length; i++) {
    const file = list[i];
    const exprKey = matchPortraitFilenameToKey(file?.name || '');
    if (!exprKey) {
      if (file?.name) unmatchedNames.push(file.name);
      continue;
    }
    try {
      const dataUrl = await readPoseFileAsDataUrl(file);
      const img = await loadImageElement(dataUrl);
      if (typeof img.decode === 'function') {
        try { await img.decode(); } catch (_) {}
      }
      const processed = processPortraitCutout(img, state.cutoutAlgo, state.tolerance, state.feather, outfitInfo.chromaKey);
      const persistDataUrl = processed.webpDataUrl || dataUrl;
      const cacheKey = getCacheKey(targetOutfit, exprKey, refId, charId);
      const oldEntry = expressionCache.get(cacheKey);
      if (oldEntry?.texture && oldEntry.texture !== getSceneHandles().alicePortraitMat?.map && oldEntry.texture !== getSceneHandles().alicePrevMat?.map) {
        oldEntry.texture.dispose();
      }
      const entry = {
        rawImage: img,
        chromaHint: outfitInfo.chromaKey,
        characterId: charId,
        outfitKey: targetOutfit,
        exprKey,
        refId,
        texture: processed.texture,
        thumbUrl: processed.thumbUrl || persistDataUrl,
        webpDataUrl: persistDataUrl,
        aspect: processed.aspect,
        isAI: true,
        isGenerated: true,
      };
      expressionCache.setGenerated?.(cacheKey, {
        dataUrl: persistDataUrl,
        thumbUrl: entry.thumbUrl,
        chromaHint: outfitInfo.chromaKey,
        characterId: charId,
        outfitKey: targetOutfit,
        exprKey,
        refId,
        aspect: processed.aspect,
        createdAt: Date.now(),
      });
      expressionCache.set(cacheKey, entry);
      await saveCharacterPortraitToDB(charId, targetOutfit, exprKey, {
        dataUrl: persistDataUrl,
        thumbUrl: entry.thumbUrl,
        chromaHint: outfitInfo.chromaKey,
        refId,
        aspect: processed.aspect,
      }).catch(() => {});

      matchedKeys.push(exprKey);
      if (!firstEntry) firstEntry = { exprKey, entry };
      if (state.activeCharacterId === charId && state.outfit === targetOutfit && state.expression === exprKey && state.refUseMode === 'ai') {
        applyPortraitTextureToBillboard(entry.texture, entry.aspect, true);
      }
    } catch (_) {
      if (file?.name) unmatchedNames.push(file.name);
    }
  }

  if (matchedKeys.length > 0 && state.activeCharacterId === charId && state.outfit === targetOutfit) {
    if (!matchedKeys.includes(state.expression) && firstEntry && !isPortraitReady(targetOutfit, state.expression, refId, charId)) {
      applyPortraitTextureToBillboard(firstEntry.entry.texture, firstEntry.entry.aspect, true);
    }
    triggerAliceBounce();
  }
  appHooks.renderAllExpressionUIs?.();
  return {
    matchedCount: matchedKeys.length,
    unmatchedCount: unmatchedNames.length,
    matchedKeys,
    unmatchedNames,
    outfitKey: targetOutfit,
    characterId: charId,
  };
}


import { EXPRESSION_MAP, OUTFIT_META } from './aliceCatalog.js';
import {
  state,
  appHooks,
  markActiveInteraction,
  saveSessionState,
  expressionCache,
  getCacheKey,
  getPackTargetExpressions,
} from './statePersistence.js';
import {
  createStarterPortrait,
  processPortraitCutout,
  loadImageElement,
  hasPrebuiltRedPortrait,
  hydratePrebuiltRedPortrait,
} from './portraitPipeline.js';
import { AI_PROVIDER_META, aiConfig, fetchGeminiWithBackoff } from '../ai/providerEngine.js';
import { audioEngine } from '../audio/voiceAndLofiAudio.js';
import {
  getSceneHandles,
  applyPortraitTextureToBillboard,
  triggerAliceBounce,
} from '../scene/studyRoomV2.js';

let directCutoutCache = null;

export async function generateExpressionPortrait(outfitKey, exprKey, { force = false, applyImmediately = true } = {}) {
  const refObj = (state.referencePhoto && state.refUseMode === 'ai') ? state.referencePhoto : null;
  const refId = refObj ? refObj.id : 'default';
  const cacheKey = getCacheKey(outfitKey, exprKey, refId);

  if (!force && expressionCache.has(cacheKey)) {
    const cached = expressionCache.get(cacheKey);
    if (applyImmediately && state.outfit === outfitKey && state.expression === exprKey && state.refUseMode === 'ai') {
      applyPortraitTextureToBillboard(cached.texture, cached.aspect, true);
    }
    appHooks.renderAllExpressionUIs?.();
    return cached;
  }

  state.failedSlots.delete(cacheKey);
  state.generatingSlots.add(cacheKey);
  appHooks.renderAllExpressionUIs?.();

  if (applyImmediately && state.outfit === outfitKey && state.expression === exprKey) {
    appHooks.setPortraitLoading?.(true, `${refObj ? '🔒 ' : '✨ '}${EXPRESSION_MAP[exprKey].label}...`);
  }

  const outfitInfo = OUTFIT_META[outfitKey];
  const exprInfo = EXPRESSION_MAP[exprKey];
  const isMagenta = outfitInfo.chromaKey === 'magenta';

  const chromaInstruction = isMagenta
    ? 'isolated against a completely flat, solid, evenly-lit pure neon magenta (#FF00FF) studio background with ZERO shadows on the background and ZERO magenta color spill on her skin, hair, or forest green sweater'
    : 'isolated against a completely flat, solid, evenly-lit pure neon green (#00FF00) studio background with ZERO shadows on the background and ZERO green color spill on her skin, hair, or clothing';

  const identityInstruction = refObj
    ? `STRICT FACE LOCK REFERENCE: Preserve the EXACT facial identity, face shape, eyes, nose, lips, eyebrows, sleek jet-black chin-length bob haircut with neat straight bangs, sharp black winged eyeliner, and striking deep ruby-crimson red irises of the Indonesian woman in the provided reference image. She must be unmistakably the exact same person.`
    : `Subject: Alice, a photorealistic Indonesian woman undergraduate student in her early 20s with smooth warm fair skin, compact heart-shaped face, sleek jet-black chin-length bob haircut curving inward with neat straight bangs, sharp black winged eyeliner, and striking deep ruby-crimson red irises.`;

  const promptText = `Photorealistic studio waist-up portrait photograph in a wide 1:1 square frame.
${identityInstruction}
Outfit: wearing ${outfitInfo.prompt}.
Expression & Pose: ${exprInfo.prompt}.
Strict Consistency: Straight-on eye-level front camera angle, centered waist-up framing with consistent shoulder height (shoulders around 55% down from top, crown around 14% from top) and generous empty studio background space on BOTH left and right sides so outstretched arms, waving hands, peace signs, and elbows NEVER touch or get cut off at the frame edges. Soft even studio lighting, sharp realistic photography. Strictly ${chromaInstruction}. No desk, no chair, no background scenery, no text, no watermark.`;

  const parts = [];
  if (refObj && refObj.base64) {
    parts.push({ inlineData: { mimeType: refObj.mimeType, data: refObj.base64 } });
  }
  parts.push({ text: promptText });

  try {
    const imgModel = (aiConfig?.imageModel || AI_PROVIDER_META.gemini.defaultImageModel).trim();
    const result = await fetchGeminiWithBackoff(imgModel, {
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: { aspectRatio: '1:1' },
      },
    }, { maxRetries: 2, timeoutMs: 30000 });

    const resParts = result?.candidates?.[0]?.content?.parts || [];
    const imgPart = resParts.find((p) => p?.inlineData && !p.thought) || resParts.find((p) => p?.inlineData);
    if (!imgPart?.inlineData?.data) throw new Error('No image returned');

    const dataUrl = `data:${imgPart.inlineData.mimeType || 'image/png'};base64,${imgPart.inlineData.data}`;
    const img = await loadImageElement(dataUrl);
    const processed = processPortraitCutout(img, state.cutoutAlgo, state.tolerance, state.feather, outfitInfo.chromaKey);

    // Cleanly dispose old WebGL texture if overwriting same cache slot
    const oldEntry = expressionCache.get(cacheKey);
    if (oldEntry?.texture && oldEntry.texture !== getSceneHandles().alicePortraitMat?.map && oldEntry.texture !== getSceneHandles().alicePrevMat?.map) {
      oldEntry.texture.dispose();
    }

    const entry = {
      rawImage: img,
      chromaHint: outfitInfo.chromaKey,
      texture: processed.texture,
      thumbUrl: processed.thumbUrl,
      aspect: processed.aspect,
      isAI: true,
    };
    expressionCache.set(cacheKey, entry);

    if (applyImmediately && state.outfit === outfitKey && state.expression === exprKey && state.refUseMode === 'ai') {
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
 * prevents mobile network throttling & GPU spikes, skips already-cached slots
 * to conserve quota, and reports accurate succeeded/failed counts).
 */
export async function generateFiveExpressionPack({ forceRegenerate = false } = {}) {
  if (state.refUseMode === 'direct') {
    state.refUseMode = 'ai';
    appHooks.updateReferenceUI?.();
  }

  const outfitKey = state.outfit;
  const targetList = getPackTargetExpressions();
  const missingList = forceRegenerate
    ? targetList
    : targetList.filter((expr) => {
        const cKey = getCacheKey(outfitKey, expr.key);
        return !expressionCache.has(cKey) && !hasPrebuiltRedPortrait(outfitKey, expr.key);
      });

  if (missingList.length === 0) {
    appHooks.showToast?.(`✨ All ${targetList.length} moods already ready for ${OUTFIT_META[outfitKey].short}! Tap ↻ on any card to regenerate.`);
    return;
  }

  const runId = ++state.packRunId;
  state.packRunning = true;

  const total = missingList.length;
  const skipped = targetList.length - total;
  const btn = document.getElementById('btn-generate-pack');
  const progressWrap = document.getElementById('pack-progress-wrap');
  const progressText = document.getElementById('pack-progress-text');
  const progressBar = document.getElementById('pack-progress-bar');

  btn.disabled = true;
  progressWrap.classList.remove('hidden');
  progressBar.style.width = '6%';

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
    progressText.textContent = `Generating ${i + 1}/${total}: ${expr.label}...`;
    appHooks.setPortraitLoading?.(true, `Pack ${i + 1}/${total}: ${expr.label}...`);

    try {
      const entry = await generateExpressionPortrait(outfitKey, expr.key, {
        force: forceRegenerate,
        applyImmediately: false,
      });
      if (runId !== state.packRunId) break;
      finished++;
      succeeded++;
      progressBar.style.width = `${Math.round((finished / total) * 100)}%`;

      // Apply only if this matches the currently selected expression, or if the active slot wasn't AI-ready yet
      const activeKey = getCacheKey(outfitKey, state.expression);
      const activeAlreadyReady = expressionCache.has(activeKey) || hasPrebuiltRedPortrait(outfitKey, state.expression);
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
      progressBar.style.width = `${Math.round((finished / total) * 100)}%`;
    }
    appHooks.renderAllExpressionUIs?.();
  }

  if (runId === state.packRunId) {
    state.packRunning = false;
    btn.disabled = false;
    appHooks.setPortraitLoading?.(false);
    setTimeout(() => {
      if (!state.packRunning) progressWrap.classList.add('hidden');
    }, 1200);
    if (succeeded === 0 && failed > 0) {
      appHooks.showToast?.(`⚠️ Pack failed: 0/${total} generated — AI portrait service unreachable`);
    } else if (failed > 0) {
      appHooks.showToast?.(`⚠️ Pack done: ${succeeded}/${total} generated (${failed} failed — tap ↻ to retry)`);
    } else {
      appHooks.showToast?.(`✨ Generated ${succeeded}/${total} moods for ${OUTFIT_META[outfitKey].short}!`);
      audioEngine.playChime();
    }
  }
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
    triggerAliceBounce();
    return;
  }

  const key = getCacheKey(state.outfit, exprKey);
  if (expressionCache.has(key)) {
    const entry = expressionCache.get(key);
    applyPortraitTextureToBillboard(entry.texture, entry.aspect, true);
    triggerAliceBounce();
    if (!silent) audioEngine.playClick(740);
  } else if (hasPrebuiltRedPortrait(state.outfit, exprKey)) {
    try {
      const targetOutfit = state.outfit;
      const entry = await hydratePrebuiltRedPortrait(exprKey, targetOutfit);
      if (seq !== state.selectionSeq) return;
      if (entry && state.outfit === targetOutfit && state.expression === exprKey && state.refUseMode === 'ai') {
        applyPortraitTextureToBillboard(entry.texture, entry.aspect, true);
        triggerAliceBounce();
        if (!silent) audioEngine.playClick(740);
      }
    } catch (_) {}
  } else {
    // Show illustrated starter for this outfit+mood immediately so transition feels instant
    const starter = createStarterPortrait(state.outfit, exprKey);
    applyPortraitTextureToBillboard(starter.texture, starter.aspect, true);
    triggerAliceBounce();
    if (!silent) audioEngine.playClick(680);

    if (generateIfMissing && !state.generatingSlots.has(key)) {
      try {
        await generateExpressionPortrait(state.outfit, exprKey, { force: false, applyImmediately: true });
      } catch (_) {
        appHooks.showToast?.(`⚠️ Couldn't generate ${EXPRESSION_MAP[exprKey].label} — tap Retry in Face & Pack`);
      }
    }
  }
}

export function applyDirectUploadedCutout() {
  if (!state.referencePhoto?.imgElement) return;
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
  directCutoutCache = { texture: processed.texture, aspect: processed.aspect };
  applyPortraitTextureToBillboard(processed.texture, processed.aspect, true);
}

export function reprocessVisibleCutoutSettings() {
  if (state.refUseMode === 'direct' && state.referencePhoto) {
    applyDirectUploadedCutout();
    return;
  }
  const key = getCacheKey(state.outfit, state.expression);
  const cached = expressionCache.get(key);
  if (cached?.rawImage) {
    const updated = processPortraitCutout(cached.rawImage, state.cutoutAlgo, state.tolerance, state.feather, cached.chromaHint);
    const oldTex = cached.texture;
    cached.texture = updated.texture;
    cached.thumbUrl = updated.thumbUrl;
    cached.aspect = updated.aspect;
    applyPortraitTextureToBillboard(cached.texture, cached.aspect, false);
    if (oldTex && oldTex !== getSceneHandles().alicePrevMat?.map) oldTex.dispose();
    appHooks.renderAllExpressionUIs?.();
  }
}

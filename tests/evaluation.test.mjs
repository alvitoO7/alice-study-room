import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../server.mjs';
import {
  bundleEntryModule,
  bundleModuleFiles,
  collectModuleGraph,
  stripModuleSyntax,
} from '../scripts/bundle-modules.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicHtmlPath = path.join(rootDir, 'public', 'index.html');
const manifestXmlText = fs.readFileSync(path.join(rootDir, 'android', 'AndroidManifest.xml'), 'utf8');
const appVersionName = manifestXmlText.match(/android:versionName="([^"]+)"/)?.[1] || '2.8.0-beta';
const appVersionCode = manifestXmlText.match(/android:versionCode="(\d+)"/)?.[1] || '17';
const effectiveDistDir = process.env.ALICE_DIST_DIR_OVERRIDE
  ? path.resolve(process.env.ALICE_DIST_DIR_OVERRIDE)
  : path.join(rootDir, 'dist');
const STRICT_DIST_TESTS = process.env.STRICT_DIST_TESTS === '1' || process.env.STRICT_DIST_TESTS === 'true';
const distHtmlPath = path.join(effectiveDistDir, `alice_study_room_v${appVersionName}.html`);
const distApkPath = path.join(effectiveDistDir, `AliceStudyRoom-v${appVersionName}-vc${appVersionCode}.apk`);

const publicCss = fs.readFileSync(path.join(rootDir, 'public', 'styles', 'app.css'), 'utf8');
const publicHtml = fs.readFileSync(publicHtmlPath, 'utf8');
const publicStyleAndHtml = `${publicHtml}\n${publicCss}`;
let _cachedDistHtml = null;
let _cachedDistApk = null;

function readDistHtmlIfBuilt(t) {
  if (_cachedDistHtml !== null) return _cachedDistHtml;
  if (fs.existsSync(distHtmlPath)) {
    _cachedDistHtml = fs.readFileSync(distHtmlPath, 'utf8');
    return _cachedDistHtml;
  }
  const msg = `dist artifact not built — run npm run build:singlefile && npm run build:apk (missing ${path.relative(rootDir, distHtmlPath)})`;
  if (STRICT_DIST_TESTS) assert.fail(msg);
  t?.skip('dist artifact not built — run npm run build:singlefile && npm run build:apk');
  return null;
}

function readDistApkIfBuilt(t) {
  if (_cachedDistApk !== null) return _cachedDistApk;
  if (fs.existsSync(distApkPath)) {
    _cachedDistApk = fs.readFileSync(distApkPath);
    return _cachedDistApk;
  }
  const msg = `dist artifact not built — run npm run build:singlefile && npm run build:apk (missing ${path.relative(rootDir, distApkPath)})`;
  if (STRICT_DIST_TESTS) assert.fail(msg);
  t?.skip('dist artifact not built — run npm run build:singlefile && npm run build:apk');
  return null;
}

const { code: fullBundledSource, graph: appModuleGraph } = bundleEntryModule(
  path.join(rootDir, 'src', 'main.js'),
  { rootDir, includeExternalImports: true, verifySyntax: true }
);
const publicAppSource = `${publicHtml}\n${publicCss}\n${fullBundledSource}`;

const PURE_LOGIC_MODULES = [
  path.join(rootDir, 'src', 'engine', 'portraitCacheManager.js'),
  path.join(rootDir, 'src', 'engine', 'watchdog.js'),
  path.join(rootDir, 'src', 'character', 'outfitProfiles.js'),
  path.join(rootDir, 'src', 'character', 'scheduleResolver.js'),
  path.join(rootDir, 'src', 'character', 'aliceCatalog.js'),
  path.join(rootDir, 'src', 'ui', 'chatSheetLayout.js'),
  path.join(rootDir, 'src', 'scene', 'keyboardOrbit.js'),
  path.join(rootDir, 'src', 'audio', 'lofiChannels.js'),
  path.join(rootDir, 'src', 'character', 'memoryAndResetUtils.js'),
  path.join(rootDir, 'src', 'character', 'zipInflateRaw.js'),
  path.join(rootDir, 'src', 'character', 'portraitPackZip.js'),
  path.join(rootDir, 'src', 'character', 'portraitLandmarks.js'),
  path.join(rootDir, 'src', 'character', 'chromaCutoutUtils.js'),
  path.join(rootDir, 'src', 'character', 'sessionBackup.js'),
  path.join(rootDir, 'src', 'character', 'statePersistence.js'),
  path.join(rootDir, 'src', 'character', 'portraitPipeline.js'),
  path.join(rootDir, 'src', 'character', 'portraitStore.js'),
  path.join(rootDir, 'src', 'character', 'portraitPackBridge.js'),
  path.join(rootDir, 'src', 'ai', 'providerEngine.js'),
  path.join(rootDir, 'src', 'ai', 'imageProviderEngine.js'),
  path.join(rootDir, 'src', 'audio', 'audioBuffers.js'),
  path.join(rootDir, 'src', 'audio', 'abyssalLoFiAudio.js'),
  path.join(rootDir, 'src', 'audio', 'voiceAndLofiAudio.js'),
  path.join(rootDir, 'src', 'character', 'characterBundleZip.js'),
  path.join(rootDir, 'src', 'affective', 'expressionMapper.js'),
  path.join(rootDir, 'src', 'affective', 'chatMoodEngine.js'),
  path.join(rootDir, 'src', 'study', 'pomodoroEngine.js'),
  path.join(rootDir, 'src', 'study', 'moodLogStore.js'),
  path.join(rootDir, 'src', 'study', 'guidedCheckInEngine.js'),
];
const { code: pureLogicBundle } = bundleModuleFiles(PURE_LOGIC_MODULES, {
  rootDir,
  includeExternalImports: false,
  verifySyntax: true,
});
const portraitControllerStripped = stripModuleSyntax(
  fs.readFileSync(path.join(rootDir, 'src', 'character', 'portraitController.js'), 'utf8')
);

/**
 * Evaluates the real modular pure logic files from src/ directly in an isolated
 * VM context so tests run against production ES modules rather than duplicated copies.
 */
function loadRealAppHelpers({
  apiProxy = '/api/gemini',
  canvasOnly = false,
  fetchImpl = globalThis.fetch,
  androidKey = '',
  storedKey = '',
  initialStorage = null,
  innerWidth = 390,
  innerHeight = 844,
  includePortraitController = false,
} = {}) {
  const mockThree = {
    Vector2: class { constructor(x = 0, y = 0) { this.x = x; this.y = y; } },
    CanvasTexture: class {
      constructor(canvas) { this.image = canvas; this.needsUpdate = false; }
      dispose() {}
    },
    SRGBColorSpace: 'srgb',
    LinearFilter: 1006,
    LinearMipmapLinearFilter: 1008,
  };

  const storageMap = initialStorage instanceof Map ? new Map(initialStorage) : new Map();
  if (storedKey) storageMap.set('alice_gemini_api_key', storedKey);
  const nativePrefsMap = new Map();

  const androidBridge = androidKey ? {
    getGeminiApiKey: () => androidKey,
    getPersistentItem: (k) => (nativePrefsMap.has(k) ? nativePrefsMap.get(k) : ''),
    setPersistentItem: (k, v) => { nativePrefsMap.set(k, String(v)); return true; },
    removePersistentItem: (k) => { nativePrefsMap.delete(k); return true; },
  } : undefined;

  const sandbox = {
    THREE: mockThree,
    fetch: fetchImpl,
    AbortController,
    URL,
    atob,
    TextDecoder,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    performance: { now: () => Date.now() },
    Image: class MockImage {
      constructor() {
        this.naturalWidth = 640;
        this.naturalHeight = 640;
        this.width = 640;
        this.height = 640;
      }
      set src(v) {
        this._src = v;
        if (typeof this.onload === 'function') setTimeout(() => this.onload(), 0);
      }
      get src() { return this._src || ''; }
    },
    window: {
      ALICE_API_PROXY: undefined,
      AndroidBridge: androidBridge,
      localStorage: {
        getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
        setItem: (k, v) => storageMap.set(k, String(v)),
        removeItem: (k) => storageMap.delete(k),
      },
      matchMedia: () => ({ matches: false }),
      AudioContext: undefined,
      webkitAudioContext: undefined,
      innerWidth,
      innerHeight,
    },
    document: {
      documentElement: {
        dataset: {
          apiProxy: canvasOnly ? '' : apiProxy,
          canvasOnly: canvasOnly ? 'true' : undefined,
        },
      },
      createElement: () => ({
        width: 640,
        height: 640,
        getContext: () => ({
          clearRect() {},
          drawImage() {},
          fillRect() {},
          getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray((w || 4) * (h || 4) * 4) }),
          putImageData() {},
          save() {},
          restore() {},
          beginPath() {},
          arc() {},
          fill() {},
          stroke() {},
          createLinearGradient: () => ({ addColorStop() {} }),
          createRadialGradient: () => ({ addColorStop() {} }),
        }),
        toDataURL: (mime = 'image/webp') => `data:${mime};base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=`,
      }),
      getElementById: () => null,
      querySelectorAll: () => [],
    },
    console,
    TextEncoder,
    TextDecoder,
    Buffer,
    __appliedTextures: [],
  };

  const controllerChunk = includePortraitController ? `
    function getSceneHandles() { return { alicePortraitMat: { map: null }, alicePrevMat: { map: null } }; }
    function applyPortraitTextureToBillboard(tex, aspect, crossfade) { __appliedTextures.push({ tex, aspect, crossfade }); }
    function triggerAliceBounce() {}
    ${portraitControllerStripped}
  ` : '';

  const controllerExports = includePortraitController ? `
      buildExpressionPortraitPrompt,
      generateExpressionPortrait,
      generateFiveExpressionPack,
      resolveFallbackPortraitStrategy,
      applyDirectUploadedCutout,
      selectExpression,
      hydrateActiveCharacterAssets,
      createCharacterFromUploadedPhoto,
      switchActiveCharacterAndHydrate,
      removeReferencePhotoFromActiveCharacter,
      isPortraitGenerated,
      isPortraitReady,
      rehydrateGeneratedPortrait,
      loadCharacterPortraitFromDB,
      importManualPosePackFiles,
      attachUploadedPhotoToActiveCharacter,
      __appliedTextures,
  ` : '';

  const wrapped = `
    ${pureLogicBundle}
    ${controllerChunk}
    globalThis.__EXPORTS__ = {
      state,
      appHooks,
      EXPRESSIONS,
      PLUTCHIK_EXPRESSIONS,
      ALL_EXPRESSIONS,
      EXPRESSION_MAP,
      PERSONALITY_ARCHETYPES,
      createCharacterProfile,
      deriveCharacterNameFromFilename,
      createUniqueCharacterId,
      sanitizeExpressionPromptForCustomRef,
      SCHEDULE_DATA,
      ATMOSPHERE_MODE_ORDER,
      normalizeAtmosphereMode,
      resolveAtmosphereModeForDate,
      resolveCharacterSchedule,
      setActiveScheduleProfileGetter,
      resolveAudioModeProfile,
      getCurrentScheduleSlot,
      getScheduleItemForDate,
      formatClockDisplay,
      buildClockSpeechLine,
      buildCalendarSpeechLine,
      escapeHtmlText,
      formatChatRichText,
      isCanvasOnlyMode,
      aiConfig,
      getEffectiveGeminiKey,
      resolveGeminiRequest,
      resolveGeminiUrl,
      fetchGeminiWithBackoff,
      hasImageGenerationCapability,
      shouldUseCompactPrompt,
      callDeepAppraisalModel,
      loadAiConfig,
      saveAiConfig,
      resetAiConfig,
      loadAiProfiles,
      saveCurrentAsAiProfile,
      applyAiProfileById,
      deleteAiProfileById,
      getActiveAiProfile,
      resolveOpenAICompatRequest,
      resolveAnthropicRequest,
      callActiveChatModel,
      analyzeUserAffect,
      classifyUserIntent,
      PLUTCHIK_AXES,
      PLUTCHIK_OPPOSITE_PAIRS,
      PLUTCHIK_DYADS,
      ROOM_AFFECTIVE_DELTAS,
      getBaselineForProfile,
      createInitialAffectiveState,
      normalizeAffectiveState,
      applyTimeDecay,
      applySymmetricOppositeDampening,
      updateAffectiveState,
      applyRoomAffectiveEvent,
      applyAcuteTurnImpulse,
      moodToExpressionKey,
      translateAffectToDirectives,
      reconcileTurnAffect,
      EXTREME_KEY_STEP_DOWN,
      extremeKeyGate,
      shouldApplyTurnImpulse,
      EXPRESSIVE_STYLES,
      EXPRESSIVE_STYLE_IDS,
      resolveExpressiveStyle,
      DEFAULT_ALICE_BIO_CARD,
      DEFAULT_ALICE_BIO_CARD_MICRO,
      isCanonAliceBioCard,
      EMPTY_BIO_CARD,
      normalizeBioCard,
      buildCompactBioSummary,
      normalizeTraitSliders,
      detectArchetypeFromSliders,
      derivePersonalityFromTraitSliders,
      MEMORY_TIER_QUOTAS,
      DEFAULT_MAX_MEMORIES,
      PROMPT_MAX_MEMORIES,
      PROMPT_CORE_PINNED_CAP,
      countMemoriesByTier,
      inferMemoryTier,
      normalizeMemoryEntry,
      pruneMemoriesByTier,
      selectPromptMemories,
      toggleMemoryPinById,
      setMemoryTierById,
      updateActiveCharacterTraitSliders,
      updateActiveCharacterBioCard,
      composeOfflineReply,
      inferMood,
      normalizeExpressionCandidate,
      extractAndStripEmotionTag,
      inferExpressionFromOnlineReply,
      estimateTokenCount,
      buildFullSystemPrompt,
      buildCompactSystemPrompt,
      parseChatReply,
      getSanitizedChatHistory,
      AbyssalLoFiAudioEngine,
      MobileCozyAudio,
      audioEngine,
      PortraitCacheManager,
      VRAM_CACHE_CAPACITY,
      MOBILE_VRAM_CACHE_CAPACITY,
      LOCAL_LLM_VRAM_CACHE_CAPACITY,
      PRODUCTION_OUTFIT_KEYS,
      portraitCacheManager,
      expressionCache,
      AbyssalSurvivalController,
      MAX_RENDER_PIXELS,
      MOBILE_MAX_RENDER_PIXELS,
      LOW_RAM_MAX_RENDER_PIXELS,
      MOBILE_LITE_MAX_RENDER_PIXELS,
      MOBILE_LITE_MIN_DPR,
      STEP_DOWN_FRAME_MS,
      STEP_UP_FRAME_MS,
      DESKTOP_TIER_STEP_DOWN_MS,
      shouldThrottleIdleFrame,
      expDamp,
      customVoiceClips,
      saveCustomVoiceClipToDB,
      loadCustomVoicePackFromDB,
      clearCustomVoicePackFromDB,
      CHARACTER_BUNDLE_FORMAT,
      isCharacterBundleEntries,
      detectZipArchiveKind,
      buildCharacterBundleZip,
      parseCharacterBundleZip,
      resolveCollisionSafeBundleIdentity,
      importCharacterBundleFromZip,
      mapPlutchikToStandard,
      STD_TO_PLUTCHIK,
      CHARACTERS_STORAGE_KEY,
      SESSION_STORAGE_KEY,
      MEMORY_STORAGE_KEY,
      createDefaultSessionSlice,
      buildSessionPayload,
      migrateSessionPayload,
      filterEnduringMemories,
      applyEnduringMemories,
      buildResetScopePlan,
      executeGranularResetState,
      encodeStoreZip,
      decodeZipEntries,
      embedZipInPngCard,
      extractZipFromPngCard,
      encodePackClipboardText,
      decodePackClipboardText,
      splitPackClipboardText,
      ingestPackClipboardText,
      resetPendingPackParts,
      createKeyboardOrbitState,
      resetKeyboardOrbitVelocity,
      bytesToBase64,
      base64ToBytes,
      utf8ToBase64,
      detectAndUnpackPortraitContainer,
      sanitizeZipEntryName,
      hasCanvasFallback,
      generatePortraitImageDataUrl,
      humanizeMemoryForDialogue,
      SAFE_CLIPBOARD_BACKUP_BYTES,
      storageGet,
      storageSet,
      storageRemove,
      getActiveCharacterId,
      getActiveCharacterProfile,
      isCustomCharacterActive,
      listCharacterProfiles,
      createCustomCharacterSlot,
      switchCharacter,
      updateActiveCharacterProfile,
      setActiveCharacterArchetype,
      resetActiveCharacterMoodToBaseline,
      deleteCustomCharacter,
      addMemories,
      removeMemoryById,
      extractOfflineMemories,
      selectRelevantMemories,
      formatTimeAway,
      buildMemoryPromptBlock,
      buildSessionPayload,
      applySessionData,
      rebuildChatHistoryFromLog,
      buildBackupPayload,
      buildCompactBackupJson,
      importBackupJson,
      saveSessionState,
      saveAffectiveState,
      restorePersistedState,
      getActiveExpressionList,
      getPackTargetExpressions,
      getCacheKey,
      mapExprForMode,
      isPortraitViewport,
      isSideBySideLandscape,
      isCompactLandscape,
      getSheetLayoutState,
      setSheetLayoutState,
      getLandscapeSheetWidthPx,
      getPortraitSheetHeightPx,
      resolveLandscapeWidthBounds,
      resolvePortraitDetentHeights,
      resolveClosestLandscapePreset,
      resolveNextDistinctPreset,
      computePortraitChatSheetLayout,
      measurePortraitLandmarks,
      computeNormalizedPortraitTransform,
      computeSafeSquareCrop,
      hasPrebuiltRedPortrait,
      saveCharacterBasePhotoToDB,
      loadCharacterBasePhotoFromDB,
      deleteCharacterBasePhotoFromDB,
      saveCharacterPortraitToDB,
      loadCharacterPortraitsFromDB,
      deleteCharacterPortraitsFromDB,
      PREBUILT_VOICE_CLIPS,
      VOICE_FALLBACK_MAP,
      VOICE_PITCH_HINT,
      ALL_VOICE_SLOTS,
      resolveVoiceSlot,
      matchVoiceFilenameToKey,
      GRAPHICS_QUALITY_PRESETS,
      normalizeGraphicsQuality,
      migrateLegacyGraphicsFlags,
      resolveGraphicsQualitySettings,
      migrateSessionPayload,
      LOFI_CHANNELS,
      normalizeLofiChannel,
      CHAT_DETENTS,
      LANDSCAPE_WIDTH_PRESETS,
      normalizeChatDetent,
      normalizeLandscapePreset,
      resolvePortraitDetentHeights,
      resolveClosestChatDetent,
      resolveNextChatDetent,
      resolveNextLandscapePreset,
      resolveLandscapeWidthBounds,
      clampPortraitChatHeight,
      clampLandscapeChatWidth,
      calculatePortraitChatSheetLayout,
      calculateLandscapeChatSheetLayout,
      shouldShowChatFormatBar,
      mapKeyboardEventToOrbitAction,
      createKeyboardOrbitState,
      setOrbitActionPressed,
      clearOrbitActionKeys,
      stepKeyboardOrbitState,
      DEFAULT_ALICE_OUTFITS,
      OUTFIT_META,
      DEFAULT_CUSTOM_OUTFIT_PROMPT,
      DEFAULT_REFERENCE_DATA_URL,
      DEFAULT_ALICE_APPEARANCE_PROMPT,
      resolveCharacterOutfits,
      resolveOutfitMeta,
      resolveValidOutfitKey,
      upsertCharacterOutfit,
      deleteCharacterOutfit,
      upsertActiveCharacterOutfit,
      deleteActiveCharacterOutfit,
      detectGreenClothingHint,
      normalizeHexColor,
      shouldRunFirstUploadVisionDescribe,
      applyVisionDescribeToProfile,
      matchPortraitFilenameToKey,
      detectPreTransparentBorder,
      estimateBorderChromaStats,
      removeEnclosedChromaPockets,
      processPortraitCutout,
      createStarterPortrait,
      hasVisionDescribeCapability,
      parseVisionDescribeJson,
      describeCompanionReferencePhoto,
      getGeneratedPoseCountsByOutfit,
      buildActiveCharacterPackZip,
      importPortraitPackFromSource,
      buildStarterPromptKitZip,
      inflateRawPure,
      inflateRawBytes,
      createDefaultCustomOutfitsList,
      buildRecoveredOutfitEntry,
      isGeminiThinkingLevelModel,
      isGemini4ThinkingModel,
      EXPRESSIONS,
      PLUTCHIK_PETALS,
      PLUTCHIK_EXPRESSIONS,
      ALL_EXPRESSIONS,
      EXPRESSION_MAP,
      MAX_MOOD_LOG_ENTRIES,
      createDefaultStudyDeskState,
      normalizeStudyDeskState,
      normalizeMoodLogEntry,
      normalizeMoodLogArray,
      POMODORO_PRESETS,
      POMODORO_MODE_ORDER,
      computeFlowtimeBreakMinutes,
      getRollingRhythmSummary,
      recordCompletedFocusSprint,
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
      mapVadToMoodWeather,
      getMoodLogEntries,
      isAutoLogMoodFromChatEnabled,
      setAutoLogMoodFromChat,
      addMoodLogEntry,
      deleteMoodLogEntry,
      clearMoodLog,
      recordPassiveMoodSnapshotFromAffective,
      getMoodWeatherSummary,
      exportMoodLogToJson,
      sanitizeCsvTextCell,
      formatCsvNumericCell,
      exportMoodLogToCsv,
      UNSTUCK_FRICTION_OPTIONS,
      VENT_EMOTION_CHIPS,
      WIND_DOWN_BREATH_PHASES,
      detectCheckInLanguage,
      buildCheckInHandoffPrompt,
      runUnstuckCheckIn,
      runVentCheckIn,
      runWindDownCheckIn,
      ${controllerExports}
    };
  `;

  vm.runInNewContext(wrapped, sandbox, { filename: 'src/bundled-pure-logic.js' });
  return { exports: sandbox.__EXPORTS__, sandbox, storageMap, nativePrefsMap };
}

test('Static HTML, performance & accessibility audit (multi-file & single-file)', (t) => {
  const assertHtmlInvariants = (name, html) => {
    assert.ok(!/user-scalable=no/i.test(html), `${name}: must allow pinch-zoom`);
    assert.ok(!/maximum-scale=1/i.test(html), `${name}: must not lock maximum-scale`);
    assert.equal((html.match(/text-\[(?:8|9|10|11)px\]/g) || []).length, 0, `${name}: no sub-12px font classes`);
    assert.ok(html.includes('preserveDrawingBuffer: false'), `${name}: preserveDrawingBuffer should be false`);
    assert.ok(html.includes('renderer.shadowMap.autoUpdate = false'), `${name}: static shadow map bake enabled`);
    assert.ok(!html.includes('windowFillLight.castShadow') && !html.includes('deskLampBounce.castShadow') && !html.includes('fairyLightPoint.castShadow'), `${name}: no shadow-casting PointLights`);
    assert.ok(html.includes('bw1.receiveShadow = false') && html.includes('lw.receiveShadow = false') && html.includes('rw.receiveShadow = false'), `${name}: selective receiveShadow applied to upper/side walls`);
    assert.ok(html.includes('@media (prefers-reduced-motion: reduce)'), `${name}: reduced motion CSS present`);
    assert.ok(html.includes(':focus-visible'), `${name}: keyboard focus-visible style present`);
    assert.ok(!html.includes('id="btn-toggle-plutchik"'), `${name}: 5-mood Plutchik toggle lock removed (all 37 always on)`);
    assert.ok(html.includes('id="btn-toggle-deep-appraisal" type="button" role="switch"'), `${name}: switch role on deep appraisal button`);
    assert.ok(html.includes('id="btn-toggle-mood-inspector" type="button" aria-expanded="false"'), `${name}: collapsible mood inspector ARIA`);
    assert.ok(html.includes('id="btn-generate-pack"') && html.includes('id="btn-generate-pack-full"'), `${name}: Quick-5 and Full-32 pack buttons present`);
    assert.ok(html.includes('id="character-switcher-list"') && html.includes('id="voice-alice-fallback-banner"'), `${name}: companion switcher and voice fallback banner present`);
    assert.ok(html.includes('id="selfie-preview-modal" role="dialog" aria-modal="true"'), `${name}: selfie modal ARIA`);
    assert.ok(html.includes('id="schedule-modal" role="dialog" aria-modal="true"'), `${name}: schedule modal ARIA`);
    assert.ok(html.includes('visibilitychange'), `${name}: visibilitychange handler present`);
    assert.ok(!html.includes('Thursday Evening (Now)'), `${name}: schedule current day is no longer hardcoded`);
    assert.ok(html.includes("ctx.globalCompositeOperation = 'source-over';"), `${name}: starter portrait restores source-over composite mode`);
    assert.ok(!html.includes('ctx.fillRect(0, h * 0.86, w, h * 0.14);'), `${name}: starter portrait does not wipe top 86% with second destination-in fillRect`);
    for (const id of ['slider-tolerance', 'slider-feather', 'slider-scale', 'slider-voffset', 'slider-curve']) {
      assert.ok(html.includes(`<label for="${id}">`), `${name}: missing label for ${id}`);
    }
  };

  assertHtmlInvariants('public/index.html + src/', publicAppSource);
  assert.ok(publicHtml.includes('data-api-proxy="/api/gemini"'), 'public/index.html routes to /api/gemini');
  assert.equal((publicHtml.match(/data:image\/webp;base64,/g) || []).length, 0, 'public/index.html has extracted portraits');

  const distHtml = readDistHtmlIfBuilt(t);
  if (!distHtml) return;
  assertHtmlInvariants('dist single-file', distHtml);
  assert.ok(!distHtml.includes('data-api-proxy="/api/gemini"'), 'dist single-file strips proxy attribute for Canvas');
  assert.equal((distHtml.match(/data:image\/webp;base64,/g) || []).length, 148, 'dist single-file embeds all 148 portraits (4 outfits x 37 expressions)');
  assert.equal((distHtml.match(/data:image\/jpeg;base64,/g) || []).length, 1, 'dist single-file embeds reference jpg');
});

test('fetchGeminiWithBackoff fails fast on 4xx, retries 429/500, and enforces timeout', async () => {
  // 1. 403 client error MUST NOT retry
  let calls = 0;
  const h403 = loadRealAppHelpers({
    fetchImpl: async () => {
      calls++;
      return { ok: false, status: 403, headers: new Headers() };
    },
  });
  assert.equal(h403.exports.resolveGeminiUrl('gemini-3-flash-preview'), '/api/gemini/gemini-3-flash-preview');
  await assert.rejects(
    () => h403.exports.fetchGeminiWithBackoff('gemini-3-flash-preview', {}, { maxRetries: 4, timeoutMs: 2000 }),
    /HTTP 403/
  );
  assert.equal(calls, 1, '403 must not be retried');

  // 2. 429 then 200 retries once and succeeds
  let retryCalls = 0;
  const h429 = loadRealAppHelpers({
    fetchImpl: async () => {
      retryCalls++;
      if (retryCalls === 1) {
        return { ok: false, status: 429, headers: new Headers({ 'Retry-After': '0.05' }) };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    },
  });
  const res = await h429.exports.fetchGeminiWithBackoff('gemini-3-flash-preview', {}, { maxRetries: 3, timeoutMs: 2000 });
  assert.deepEqual(res, { ok: true });
  assert.equal(retryCalls, 2);

  // 3. Hanging request aborts on timeoutMs
  const hTimeout = loadRealAppHelpers({
    fetchImpl: (_url, opts) => new Promise((_resolve, reject) => {
      opts.signal.addEventListener('abort', () => {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        reject(err);
      });
    }),
  });
  await assert.rejects(
    () => hTimeout.exports.fetchGeminiWithBackoff('gemini-3-flash-preview', {}, { maxRetries: 1, timeoutMs: 1000 }),
    (err) => err.isTimeout === true && /timed out/i.test(err.message)
  );
});

test('inferMood respects word boundaries and eliminates substring false positives', () => {
  const { exports: app } = loadRealAppHelpers();

  // Regression cases reported in evaluation (Plutchik 32-emotion mode)
  assert.notEqual(app.inferMood("What's new?", true), 'disgust');
  assert.notEqual(app.inferMood('I made dinner tonight', true), 'anger');
  assert.notEqual(app.inferMood("I won't be able to make it", true), 'ecstasy');
  assert.equal(app.inferMood('I wonder how stars form', true), 'interest');
  assert.notEqual(app.inferMood('Download the slides', true), 'sadness');
  assert.equal(app.inferMood('That was awesome!', true), 'joy');

  // Regression cases (Standard 5-mood mode)
  assert.equal(app.inferMood("What's new?", false), 'warm');
  assert.equal(app.inferMood("I won't go", false), 'warm');
  assert.equal(app.inferMood('I made dinner', false), 'warm');

  // True positives still work accurately
  assert.equal(app.inferMood('Ew, pineapple on ramen?! 🤢', true), 'disgust');
  assert.equal(app.inferMood("I'm so mad right now", true), 'anger');
  assert.equal(app.inferMood('We won the tournament!', true), 'ecstasy');
  assert.equal(app.inferMood('We won!', false), 'excited');
  assert.equal(app.inferMood('I aced my exam!! 🎉', true), 'ecstasy');
  assert.equal(app.inferMood('I feel so sad tonight', true), 'sadness');
});

test('parseChatReply flags fallback honestly and getSanitizedChatHistory starts with user', () => {
  const { exports: app } = loadRealAppHelpers();

  const ok = app.parseChatReply('{"expression":"happy","reply":"Great job!"}', 'hi', false);
  assert.equal(ok.isFallback, false);
  assert.equal(ok.expression, 'happy');
  assert.equal(ok.reply, 'Great job!');

  const offline = app.parseChatReply('', "What's new?", true);
  assert.equal(offline.isFallback, true);
  assert.equal(offline.expression, 'warm');

  const rawHistory = [
    { role: 'model', parts: [{ text: 'Welcome!' }] },
    { role: 'user', parts: [{ text: 'u1' }] },
    { role: 'model', parts: [{ text: 'm1' }] },
    { role: 'user', parts: [{ text: 'u2' }] },
  ];
  const clean = app.getSanitizedChatHistory(rawHistory, 3);
  assert.equal(clean[0].role, 'user');
  assert.equal(clean[0].parts[0].text, 'u1');

  // Even when slice lands on a model turn first, sanitizer drops leading model turn
  const slicedOnModel = app.getSanitizedChatHistory(rawHistory, 2);
  assert.equal(slicedOnModel.length, 1);
  assert.equal(slicedOnModel[0].role, 'user');
  assert.equal(slicedOnModel[0].parts[0].text, 'u2');
});

test('getCurrentScheduleSlot maps Date dynamically instead of hardcoding Thursday Evening', () => {
  const { exports: app } = loadRealAppHelpers();
  assert.deepEqual({ ...app.getCurrentScheduleSlot(new Date(2026, 10, 16, 10, 0)) }, { tab: 'morning', dayIdx: 1 }); // Mon 10am
  assert.deepEqual({ ...app.getCurrentScheduleSlot(new Date(2026, 10, 21, 11, 0)) }, { tab: 'weekend', dayIdx: 6 }); // Sat 11am
  assert.deepEqual({ ...app.getCurrentScheduleSlot(new Date(2026, 10, 18, 20, 0)) }, { tab: 'evening', dayIdx: 3 }); // Wed 8pm
  assert.deepEqual({ ...app.getCurrentScheduleSlot(new Date(2026, 10, 22, 2, 0)) }, { tab: 'evening', dayIdx: 0 });  // Sun 2am
});

test('enterSelfieMode uses Plutchik mapping & restores pre-selfie camera, atmosphere preserves manual light toggles, pack skips cached slots', () => {
  // Verify the real modular source code paths directly
  assert.ok(
    publicAppSource.includes("selectExpression(mapExprForMode('happy'), { generateIfMissing: false, silent: true });"),
    'enterSelfieMode must map happy for Plutchik mode'
  );
  assert.ok(
    publicAppSource.includes("transitionCamera(state.preSelfieCameraPreset || 'desk', false);"),
    'exitSelfieMode must restore previous camera preset'
  );
  assert.ok(
    publicAppSource.includes('if (resetLights || !state.userToggledLamp) state.lampOn = defaultLamp;'),
    'applyAtmosphereMode must preserve manual lamp override'
  );
  assert.ok(
    publicAppSource.includes('if (resetLights || !state.userToggledFairy) state.fairyOn = defaultFairy;'),
    'applyAtmosphereMode must preserve manual fairy light override'
  );
  assert.ok(
    publicAppSource.includes('!expressionCache.has(cKey) && !hasPrebuiltRedPortrait(outfitKey, expr.key)'),
    'generateFiveExpressionPack must skip already cached and prebuilt portraits'
  );
  assert.ok(
    publicAppSource.includes('Pack failed: 0/${total} generated'),
    'generateFiveExpressionPack must report failures accurately instead of claiming success'
  );
});

test('MobileCozyAudio never stacks rain/vinyl loops on rapid stop->start toggle and pauses in background', async () => {
  const { exports: app, sandbox } = loadRealAppHelpers();
  const bufferSources = [];
  let suspendedCount = 0;
  let resumedCount = 0;

  class MockAudioContext {
    constructor() {
      this.currentTime = 0;
      this.sampleRate = 8000;
      this.state = 'running';
      this.destination = {};
    }
    createGain() {
      return {
        gain: {
          value: 0.0001,
          cancelScheduledValues() {},
          setValueAtTime() {},
          setTargetAtTime(v) { this.value = v; },
          exponentialRampToValueAtTime() {},
          linearRampToValueAtTime() {},
        },
        connect() {},
        disconnect() {},
      };
    }
    createBuffer(_ch, len) {
      return { getChannelData: () => new Float32Array(len) };
    }
    createBufferSource() {
      const node = {
        loop: false,
        started: false,
        stopped: false,
        disconnected: false,
        connect() {},
        start() { this.started = true; },
        stop() { this.stopped = true; },
        disconnect() { this.disconnected = true; },
      };
      bufferSources.push(node);
      return node;
    }
    createBiquadFilter() {
      return {
        type: '',
        frequency: { value: 0, setValueAtTime() {}, setTargetAtTime() {}, exponentialRampToValueAtTime() {} },
        Q: { value: 0 },
        connect() {},
      };
    }
    createOscillator() {
      return {
        type: '',
        frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        detune: { value: 0 },
        connect() {},
        disconnect() {},
        start() {},
        stop() {},
      };
    }
    async suspend() {
      this.state = 'suspended';
      suspendedCount++;
    }
    async resume() {
      this.state = 'running';
      resumedCount++;
    }
  }

  sandbox.window.AudioContext = MockAudioContext;
  const audio = new app.MobileCozyAudio();

  // Evening + rainMode='auto' starts both music vinyl loop and independent rain loop
  audio.startAmbient();
  const firstLoops = bufferSources.filter((n) => n.loop);
  assert.equal(firstLoops.length, 2, 'starts vinyl + rain looping ambient buffers');
  assert.ok(firstLoops.every((n) => n.started && !n.stopped));

  // Rapid stop -> start within 50ms (well inside 500ms fade timer) for both music and rain
  audio.stopAmbient({ stopRain: true });
  await new Promise((r) => setTimeout(r, 50));
  audio.startAmbient();
  const allLoops = bufferSources.filter((n) => n.loop);
  assert.equal(allLoops.length, 4, 'creates fresh vinyl + rain looping buffers on restart');
  assert.ok(firstLoops.every((n) => n.stopped), 'first vinyl & rain loops must be stopped immediately on restart');
  const secondLoops = allLoops.slice(2);
  assert.ok(secondLoops.every((n) => n.started && !n.stopped), 'second vinyl & rain loops must be running');

  // Wait past original 500ms timer to ensure second loops stay alive
  await new Promise((r) => setTimeout(r, 550));
  assert.ok(secondLoops.every((n) => !n.stopped), 'active vinyl & rain loops must not be stopped by stale timer');

  // Background suspend & resume
  audio.suspendForBackground();
  assert.equal(suspendedCount, 1);
  assert.equal(audio.chordTimer, null);
  audio.resumeFromBackground();
  assert.equal(resumedCount, 1);
  assert.ok(audio.chordTimer !== null);

  // Stopping ONLY music keeps evening rain alive independently; stopping rain stops the rest cleanly
  audio.stopAmbient();
  assert.equal(audio.playing, false, 'music stops independently');
  assert.equal(audio.rainPlaying, true, 'evening rain continues independently when music pauses');
  audio.stopRainAudio();
  await new Promise((r) => setTimeout(r, 550));
  assert.ok(secondLoops.every((n) => n.stopped), 'all active music & rain loops stop cleanly after final fade');
});

test('server.mjs serves extracted assets, blocks traversal, and proxies Gemini securely', async () => {
  const upstreamCalls = [];
  const mockUpstreamFetch = async (url, init) => {
    upstreamCalls.push({ url, init });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"expression":"happy","reply":"Hi!"}' }] } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const server = createAppServer({ apiKey: 'TEST_SECRET_KEY', upstreamFetch: mockUpstreamFetch });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // Health check
    const health = await fetch(`${base}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.geminiConfigured, true);

    // Static HTML & extracted assets
    const idxRes = await fetch(`${base}/`);
    assert.equal(idxRes.status, 200);
    assert.match(idxRes.headers.get('content-type'), /text\/html/);
    assert.equal(idxRes.headers.get('x-content-type-options'), 'nosniff');

    const webpRes = await fetch(`${base}/assets/portraits/warm.webp`);
    assert.equal(webpRes.status, 200);
    assert.equal(webpRes.headers.get('content-type'), 'image/webp');
    assert.match(webpRes.headers.get('cache-control'), /immutable/);

    const refRes = await fetch(`${base}/assets/reference.jpg`);
    assert.equal(refRes.status, 200);
    assert.equal(refRes.headers.get('content-type'), 'image/jpeg');

    // Path traversal blocked
    const travRes = await fetch(`${base}/%2e%2e/server.mjs`);
    assert.ok(travRes.status === 403 || travRes.status === 404);

    // Disallowed model rejected
    const badModel = await fetch(`${base}/api/gemini/gemini-evil`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(badModel.status, 400);

    // Wrong method rejected
    const badMethod = await fetch(`${base}/api/gemini/gemini-3-flash-preview`);
    assert.equal(badMethod.status, 405);

    // Invalid JSON rejected
    const badJson = await fetch(`${base}/api/gemini/gemini-3-flash-preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-json',
    });
    assert.equal(badJson.status, 400);

    // Valid proxy request forwards via x-goog-api-key header (key never in URL)
    const okRes = await fetch(`${base}/api/gemini/gemini-3-flash-preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'hello' }] }] }),
    });
    assert.equal(okRes.status, 200);
    const body = await okRes.json();
    assert.ok(body.candidates?.[0]);
    assert.equal(upstreamCalls.length, 1);
    assert.ok(!upstreamCalls[0].url.includes('TEST_SECRET_KEY'), 'API key must not be in upstream URL');
    assert.equal(upstreamCalls[0].init.headers['x-goog-api-key'], 'TEST_SECRET_KEY');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  // Missing API key returns 503 cleanly
  const noKeyServer = createAppServer({ apiKey: '' });
  await new Promise((resolve) => noKeyServer.listen(0, '127.0.0.1', resolve));
  const noKeyPort = noKeyServer.address().port;
  try {
    const res503 = await fetch(`http://127.0.0.1:${noKeyPort}/api/gemini/gemini-3-flash-preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(res503.status, 503);
  } finally {
    await new Promise((resolve) => noKeyServer.close(resolve));
  }
});

test('AndroidBridge key resolution, localStorage override, x-goog-api-key header, and AQ. Vertex fallback', async () => {
  // 1. AndroidBridge key routes directly to Studio with x-goog-api-key header (key never in URL)
  const seenCalls = [];
  const apkApp = loadRealAppHelpers({
    apiProxy: '',
    androidKey: 'AQ.TestApkKey1234567890',
    fetchImpl: async (url, init) => {
      seenCalls.push({ url, headers: init.headers });
      return { ok: true, status: 200, json: async () => ({ ok: 'studio' }) };
    },
  });
  const req = apkApp.exports.resolveGeminiRequest('gemini-3-flash-preview');
  assert.equal(req.source, 'apk');
  assert.equal(req.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent');
  assert.equal(req.headers['x-goog-api-key'], 'AQ.TestApkKey1234567890');
  assert.ok(!req.url.includes('AQ.TestApkKey1234567890'), 'API key must never appear in request URL');

  const studioRes = await apkApp.exports.fetchGeminiWithBackoff('gemini-3-flash-preview', { contents: [] });
  assert.deepEqual({ ...studioRes }, { ok: 'studio' });
  assert.equal(seenCalls.length, 1);
  assert.equal(seenCalls[0].headers['x-goog-api-key'], 'AQ.TestApkKey1234567890');

  // 2. Custom localStorage key overrides both AndroidBridge and server proxy
  const overrideApp = loadRealAppHelpers({
    apiProxy: '/api/gemini',
    androidKey: 'AQ.BundledApkKey',
    storedKey: 'AIzaCustomUserKey999',
  });
  const overrideReq = overrideApp.exports.resolveGeminiRequest('gemini-3.1-flash-image');
  assert.equal(overrideReq.source, 'custom');
  assert.equal(overrideReq.headers['x-goog-api-key'], 'AIzaCustomUserKey999');

  // 3. AQ.* key returning 403 on Studio probes Vertex Express once and caches surface
  const probeUrls = [];
  const vertexApp = loadRealAppHelpers({
    apiProxy: '',
    androidKey: 'AQ.VertexExpressKey',
    fetchImpl: async (url) => {
      probeUrls.push(url);
      if (url.includes('generativelanguage.googleapis.com')) {
        return { ok: false, status: 403, headers: new Headers() };
      }
      return { ok: true, status: 200, json: async () => ({ ok: 'vertex' }) };
    },
  });
  const firstRes = await vertexApp.exports.fetchGeminiWithBackoff('gemini-3-flash-preview', {});
  assert.deepEqual({ ...firstRes }, { ok: 'vertex' });
  assert.equal(probeUrls.length, 2);
  assert.match(probeUrls[0], /generativelanguage\.googleapis\.com/);
  assert.match(probeUrls[1], /aiplatform\.googleapis\.com/);

  // Subsequent call uses cached vertex-express surface directly
  await vertexApp.exports.fetchGeminiWithBackoff('gemini-3-flash-preview', {});
  assert.equal(probeUrls.length, 3);
  assert.match(probeUrls[2], /aiplatform\.googleapis\.com/);
});

test('Zero-CDN local vendor bundle and signed Android APK integrity', async (t) => {
  // 1. public/index.html has zero runtime CDN dependencies (Tailwind & Three.js are local)
  assert.ok(!publicHtml.includes('cdn.tailwindcss.com'), 'public/index.html must not load Tailwind Play CDN');
  assert.ok(!publicHtml.includes('cdn.jsdelivr.net'), 'public/index.html must not load Three.js from CDN');
  assert.ok(publicHtml.includes('./vendor/tailwind.css'), 'public/index.html loads compiled local Tailwind CSS');
  assert.ok(publicHtml.includes('./vendor/three/three.module.js'), 'public/index.html loads local Three.js r160');
  assert.ok(fs.existsSync(path.join(rootDir, 'public', 'vendor', 'tailwind.css')));
  assert.ok(fs.existsSync(path.join(rootDir, 'public', 'vendor', 'three', 'three.module.js')));
  assert.ok(fs.existsSync(path.join(rootDir, 'public', 'vendor', 'three', 'addons', 'controls', 'OrbitControls.js')));

  // 2. Single-file dist HTML inlines compiled Tailwind CSS instead of Tailwind Play CDN
  const distHtml = readDistHtmlIfBuilt(t);
  if (!distHtml) return;
  assert.ok(!distHtml.includes('cdn.tailwindcss.com'), 'dist single-file HTML must inline compiled Tailwind CSS');
  assert.ok(distHtml.includes('<style id="tailwind-compiled">'), 'dist single-file HTML includes compiled Tailwind CSS');

  // 3. Built versioned APK exists and includes AndroidManifest, classes.dex, local vendor assets, and portraits
  const apkBytes = readDistApkIfBuilt(t);
  if (!apkBytes) return;
  // ZIP magic header PK\x03\x04
  assert.equal(apkBytes[0], 0x50);
  assert.equal(apkBytes[1], 0x4b);
  assert.equal(apkBytes[2], 0x03);
  assert.equal(apkBytes[3], 0x04);
  const apkAscii = apkBytes.toString('latin1');
  for (const requiredEntry of [
    'AndroidManifest.xml',
    'classes.dex',
    'resources.arsc',
    'assets/www/index.html',
    'assets/www/vendor/tailwind.css',
    'assets/www/vendor/three/three.module.js',
    'assets/www/vendor/three/addons/controls/OrbitControls.js',
    'assets/www/assets/reference.jpg',
    'assets/www/assets/portraits/warm.webp',
    'assets/www/assets/portraits/cream_warm.webp',
    'assets/www/assets/portraits/cream_optimism.webp',
    'assets/www/assets/portraits/denim_warm.webp',
    'assets/www/assets/portraits/denim_love.webp',
    'assets/www/assets/portraits/green_thinking.webp',
    'assets/www/assets/portraits/green_optimism.webp',
    'res/mipmap-anydpi-v26/ic_launcher.xml',
  ]) {
    assert.ok(apkAscii.includes(requiredEntry), `APK missing entry: ${requiredEntry}`);
  }
  const webpEntryCount = (apkAscii.match(/assets\/www\/assets\/portraits\/[a-z_]+\.webp/g) || []).length;
  // Each ZIP entry name appears in both local file header and central directory (2x 148 = 296)
  assert.ok(webpEntryCount >= 148, `Expected at least 148 WebP portrait entries in APK, found ${webpEntryCount}`);
});

test('Session persistence and long-term memory system (save, restore, dedup, offline extraction, AndroidBridge)', () => {
  const { exports: app1, storageMap, nativePrefsMap } = loadRealAppHelpers({ androidKey: 'AQ.TestKey' });

  // 1. Modify room, outfit, mood, Plutchik toggle, sliders, chat, and memories
  app1.state.mode = 'morning';
  app1.state.outfit = 'denim';
  app1.state.expandedEmotions = true;
  app1.state.expression = 'joy';
  app1.state.lampOn = false;
  app1.state.userToggledLamp = true;
  app1.state.cameraPreset = 'closeup';
  app1.state.tolerance = 62;
  app1.state.chatLog.push(
    { role: 'user', text: 'My name is Alex and I am studying Computer Science', exprKey: null, isOffline: false, ts: 1000 },
    { role: 'model', text: 'Nice to meet you Alex!', exprKey: 'joy', isOffline: false, ts: 1001 }
  );
  app1.state.chatHistory.push(
    { role: 'user', parts: [{ text: 'My name is Alex and I am studying Computer Science' }] },
    { role: 'model', parts: [{ text: 'Nice to meet you Alex!' }] }
  );

  // Add memories & test deduplication
  const added1 = app1.addMemories(["User's name is Alex", "user's name is alex!", 'Studying Computer Science']);
  assert.equal(added1.length, 2, 'exact/punctuation duplicates must be skipped');
  assert.equal(app1.state.memories.length, 2);

  // Offline heuristic extraction works for explicit statements
  const offlineMems = app1.extractOfflineMemories('Call me Jordan and remember that I love iced matcha');
  assert.ok(offlineMems.some((m) => m.includes('Jordan')));
  assert.ok(offlineMems.some((m) => /iced matcha/i.test(m)));

  // parseChatReply extracts new_memories from structured Gemini JSON
  const parsed = app1.parseChatReply(
    JSON.stringify({ expression: 'joy', reply: 'Got it!', new_memories: ['Loves cozy lo-fi beats'] }),
    'I love lo-fi',
    false
  );
  assert.equal(parsed.isFallback, false);
  assert.deepEqual([...parsed.newMemories], ['Loves cozy lo-fi beats']);

  // Save session state — must write to BOTH native AndroidBridge SharedPreferences and localStorage
  assert.equal(app1.saveSessionState(), true);
  assert.ok(nativePrefsMap.has('alice_study_session_v1'), 'session persisted to Android SharedPreferences');
  assert.ok(nativePrefsMap.has('alice_study_memories_v1'), 'memories persisted to Android SharedPreferences');
  assert.ok(storageMap.has('alice_study_session_v1'), 'session mirrored in localStorage');

  // 2. Simulate full app close & cold restart into a fresh VM, with ONLY Android SharedPreferences surviving
  const app2Wrap = loadRealAppHelpers({ androidKey: 'AQ.TestKey' });
  app2Wrap.nativePrefsMap.set('alice_study_session_v1', nativePrefsMap.get('alice_study_session_v1'));
  app2Wrap.nativePrefsMap.set('alice_study_memories_v1', nativePrefsMap.get('alice_study_memories_v1'));
  assert.equal(app2Wrap.exports.restorePersistedState(), true);

  assert.equal(app2Wrap.exports.state.mode, 'daylight');
  assert.equal(app2Wrap.exports.state.outfit, 'denim');
  assert.equal(app2Wrap.exports.state.expandedEmotions, true);
  assert.equal(app2Wrap.exports.state.expression, 'joy');
  assert.equal(app2Wrap.exports.state.lampOn, false);
  assert.equal(app2Wrap.exports.state.userToggledLamp, true);
  assert.equal(app2Wrap.exports.state.cameraPreset, 'closeup');
  assert.equal(app2Wrap.exports.state.tolerance, 62);
  assert.equal(app2Wrap.exports.state.chatLog.length, 2);
  assert.equal(app2Wrap.exports.state.chatHistory.length, 2);
  assert.equal(app2Wrap.exports.state.memories.length, 2);

  // Prompt block includes long-term memories & time-away text
  const threeHoursLater = Date.parse(app2Wrap.exports.state.lastVisitAt) + 3 * 3600 * 1000;
  const promptBlock = app2Wrap.exports.buildMemoryPromptBlock(threeHoursLater);
  assert.match(promptBlock, /3 hours ago/);
  assert.match(promptBlock, /User's name is Alex/);
  assert.match(promptBlock, /Studying Computer Science/);

  // Remove individual memory persists cleanly
  const firstId = app2Wrap.exports.state.memories[0].id;
  assert.equal(app2Wrap.exports.removeMemoryById(firstId), true);
  assert.equal(app2Wrap.exports.state.memories.length, 1);

  // Memory modal ARIA check in extracted Settings Hub
  assert.ok(publicAppSource.includes('id="settings-modal" role="dialog" aria-modal="true"'), 'unified settings modal ARIA present');
  assert.ok(publicAppSource.includes('id="settings-panel-memory" role="tabpanel"'), 'memory tabpanel ARIA present');
  assert.ok(publicAppSource.includes('id="btn-toggle-memory" type="button" role="switch"'), 'memory switch ARIA present');
});

test('Multi-provider AI settings: Gemini custom model, OpenAI-compatible (with 400 response_format fallback), Anthropic Claude, and native Android HTTP bridge', async () => {
  const calls = [];
  const { exports: app, sandbox } = loadRealAppHelpers({
    apiProxy: '',
    androidKey: 'AQ.DefaultApkKey',
    fetchImpl: async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ url, headers: init.headers, body });
      if (url.includes('openrouter.ai')) {
        // Simulate a model rejecting response_format with 400 on first call, succeeding on retry
        if (body.response_format) {
          return { ok: false, status: 400, text: async () => 'response_format unsupported' };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [{ message: { content: 'Sure! ```json\n{"expression":"happy","reply":"Hi from OpenRouter!","new_memories":["Uses OpenRouter"]}\n```' } }],
          }),
        };
      }
      if (url.includes('api.anthropic.com')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            content: [{ type: 'text', text: '{"expression":"excited","reply":"Hi from Claude!","new_memories":[]}' }],
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: '{"expression":"cozy","reply":"Hi from Gemini 2.5!","new_memories":[]}' }] } }],
        }),
      };
    },
  });

  // 1. Save custom multi-provider config with per-provider keys
  app.saveAiConfig({
    provider: 'gemini',
    chatModel: 'gemini-2.5-flash',
    imageModel: 'gemini-2.5-flash-image',
    baseUrl: '',
    apiKeys: { gemini: '', openai: 'sk-or-test-key', anthropic: 'sk-ant-test-key' },
    temperature: 0.65,
    maxTokens: 768,
    customSystemPrompt: 'Reply casually.',
  });
  const reloaded = app.loadAiConfig();
  assert.equal(reloaded.chatModel, 'gemini-2.5-flash');
  assert.equal(reloaded.imageModel, 'gemini-2.5-flash-image');
  assert.equal(reloaded.apiKeys.openai, 'sk-or-test-key');
  assert.equal(reloaded.apiKeys.anthropic, 'sk-ant-test-key');
  assert.equal(reloaded.temperature, 0.65);
  assert.equal(reloaded.maxTokens, 768);

  // 2. Gemini call uses custom model name, temperature, and maxOutputTokens
  const gemRaw = await app.callActiveChatModel({
    sysPrompt: 'System',
    history: [{ role: 'user', parts: [{ text: 'hello' }] }],
    allowedExprKeys: ['warm', 'happy', 'cozy', 'thinking', 'excited'],
    cfg: reloaded,
  });
  assert.match(calls[0].url, /models\/gemini-2\.5-flash:generateContent/);
  assert.equal(calls[0].body.generationConfig.temperature, 0.65);
  assert.equal(calls[0].body.generationConfig.maxOutputTokens, 768);
  assert.equal(app.parseChatReply(gemRaw, 'hello', false).expression, 'cozy');

  // 3. OpenAI-compatible (OpenRouter) normalizes URL, adds Bearer + X-Title, retries without response_format on 400
  const openRouterCfg = {
    ...reloaded,
    provider: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1/',
    chatModel: 'deepseek/deepseek-chat',
  };
  const orRaw = await app.callActiveChatModel({
    sysPrompt: 'System',
    history: [{ role: 'user', parts: [{ text: 'hello' }] }],
    allowedExprKeys: ['warm', 'happy', 'cozy', 'thinking', 'excited'],
    cfg: openRouterCfg,
  });
  assert.equal(calls[1].url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(calls[1].headers.Authorization, 'Bearer sk-or-test-key');
  assert.equal(calls[1].headers['X-Title'], "Alice's Study Room");
  assert.equal(calls[2].body.response_format, undefined, 'retry after 400 omits response_format');
  const parsedOr = app.parseChatReply(orRaw, 'hello', false);
  assert.equal(parsedOr.isFallback, false);
  assert.equal(parsedOr.reply, 'Hi from OpenRouter!');
  assert.deepEqual([...parsedOr.newMemories], ['Uses OpenRouter']);

  // 4. Anthropic Claude sends x-api-key + anthropic-version + CORS header and parses text block
  const claudeCfg = {
    ...reloaded,
    provider: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    chatModel: 'claude-sonnet-4-20250514',
  };
  const claudeRaw = await app.callActiveChatModel({
    sysPrompt: 'System',
    history: [{ role: 'user', parts: [{ text: 'hello' }] }],
    allowedExprKeys: ['warm', 'happy', 'cozy', 'thinking', 'excited'],
    cfg: claudeCfg,
  });
  assert.equal(calls[3].url, 'https://api.anthropic.com/v1/messages');
  assert.equal(calls[3].headers['x-api-key'], 'sk-ant-test-key');
  assert.equal(calls[3].headers['anthropic-version'], '2023-06-01');
  assert.equal(app.parseChatReply(claudeRaw, 'hello', false).expression, 'excited');

  // 5. Native Android CORS-free httpPostJsonAsync bridge path works cleanly with UTF-8 emojis
  let nativeUsed = false;
  sandbox.window.AndroidBridge.httpPostJsonAsync = (reqId, url) => {
    nativeUsed = true;
    assert.equal(url, 'https://api.deepseek.com/v1/chat/completions');
    const jsonStr = JSON.stringify({ choices: [{ message: { content: '{"expression":"happy","reply":"Halo dari DeepSeek! ✨","new_memories":[]}' } }] });
    const b64 = Buffer.from(jsonStr, 'utf8').toString('base64');
    setTimeout(() => sandbox.window.__ALICE_ON_NATIVE_HTTP__(reqId, 200, '', b64, ''), 5);
  };
  const deepseekRaw = await app.callActiveChatModel({
    sysPrompt: 'System',
    history: [{ role: 'user', parts: [{ text: 'hi' }] }],
    allowedExprKeys: ['warm', 'happy', 'cozy', 'thinking', 'excited'],
    cfg: { ...reloaded, provider: 'openai', baseUrl: 'https://api.deepseek.com/v1', chatModel: 'deepseek-chat' },
  });
  assert.equal(nativeUsed, true);
  assert.equal(app.parseChatReply(deepseekRaw, 'hi', false).reply, 'Halo dari DeepSeek! ✨');

  // 6. AI Settings modal ARIA & labels check
  assert.ok(publicAppSource.includes('id="settings-modal" role="dialog" aria-modal="true"'), 'AI settings hub ARIA present');
  assert.ok(publicAppSource.includes('id="settings-panel-ai" role="tabpanel"'), 'AI tabpanel ARIA present');
  for (const id of ['ai-chat-model-input', 'ai-image-model-input', 'ai-baseurl-input', 'apikey-input', 'ai-temp-slider', 'ai-tokens-slider', 'ai-custom-prompt']) {
    assert.ok(publicAppSource.includes(`<label for="${id}"`), `AI settings missing label for ${id}`);
  }

  // 7. Malformed hybrid prose + unquoted JSON tail recovery (from non-Gemini models)
  app.state.expandedEmotions = true;
  const hybrid = `*throws pillow at user* Seriously?! Can't you see I'm trying to sleep here? "expression": frustration, "reply": "", "new_memories": ["Likes late-night banter"] }`;
  const recovered = app.parseChatReply(hybrid, 'wake up', false);
  assert.equal(recovered.isFallback, false);
  assert.equal(recovered.expression, 'annoyance');
  assert.equal(recovered.reply, "*throws pillow at user* Seriously?! Can't you see I'm trying to sleep here?");
  assert.deepEqual([...recovered.newMemories], ['Likes late-night banter']);
});

test('Saved API Profiles: per-profile API keys, update-by-name, 1-tap switching, cold restart reload, and deletion', () => {
  const wrap1 = loadRealAppHelpers({ androidKey: 'AQ.DefaultApkKey' });
  const app1 = wrap1.exports;

  // Save two distinct OpenAI-compatible profiles with DIFFERENT API keys, base URLs, models, and prompts
  const res1 = app1.saveCurrentAsAiProfile('OpenRouter DeepSeek', {
    provider: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    chatModel: 'deepseek/deepseek-chat',
    apiKeys: { gemini: '', openai: 'sk-or-key-111111', anthropic: '' },
    temperature: 0.7,
    maxTokens: 512,
    customSystemPrompt: 'Be witty.',
  });
  assert.equal(res1.updated, false);

  const res2 = app1.saveCurrentAsAiProfile('Groq Fast', {
    provider: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    chatModel: 'llama-3.3-70b-versatile',
    apiKeys: { gemini: '', openai: 'gsk_key_222222', anthropic: '' },
    temperature: 0.55,
    maxTokens: 700,
    customSystemPrompt: 'Be concise.',
  });
  assert.equal(res2.updated, false);
  assert.equal(app1.loadAiProfiles().length, 2);

  // Updating an existing profile by name (case-insensitive) overwrites in-place without duplicating
  const res1Updated = app1.saveCurrentAsAiProfile('openrouter deepseek', {
    provider: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    chatModel: 'deepseek/deepseek-chat-v3',
    apiKeys: { gemini: '', openai: 'sk-or-key-111111', anthropic: '' },
    temperature: 0.65,
    maxTokens: 640,
    customSystemPrompt: 'Be witty and concise.',
  });
  assert.equal(res1Updated.updated, true);
  assert.equal(app1.loadAiProfiles().length, 2);

  // Simulate cold restart into fresh VM with ONLY Android SharedPreferences surviving
  const wrap2 = loadRealAppHelpers({ androidKey: 'AQ.DefaultApkKey' });
  wrap2.nativePrefsMap.set('alice_ai_config_v1', wrap1.nativePrefsMap.get('alice_ai_config_v1'));
  wrap2.nativePrefsMap.set('alice_ai_profiles_v1', wrap1.nativePrefsMap.get('alice_ai_profiles_v1'));
  const app2 = wrap2.exports;

  app2.loadAiConfig();
  const loadedProfiles = app2.loadAiProfiles();
  assert.equal(loadedProfiles.length, 2);
  assert.equal(app2.getActiveAiProfile().name, 'openrouter deepseek');

  // 1-tap switch to Groq Fast swaps endpoint, model, temperature, AND its dedicated API key
  const groqProfile = loadedProfiles.find((p) => p.name === 'Groq Fast');
  assert.ok(app2.applyAiProfileById(groqProfile.id));
  const groqReq = app2.resolveOpenAICompatRequest();
  assert.equal(groqReq.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(groqReq.model, 'llama-3.3-70b-versatile');
  assert.equal(groqReq.headers.Authorization, 'Bearer gsk_key_222222');

  // Switch back to OpenRouter restores OpenRouter's separate API key cleanly
  const orProfile = loadedProfiles.find((p) => p.name === 'openrouter deepseek');
  assert.ok(app2.applyAiProfileById(orProfile.id));
  const orReq = app2.resolveOpenAICompatRequest();
  assert.equal(orReq.url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(orReq.model, 'deepseek/deepseek-chat-v3');
  assert.equal(orReq.headers.Authorization, 'Bearer sk-or-key-111111');

  // Delete profile removes it cleanly and clears activeProfileId
  assert.equal(app2.deleteAiProfileById(orProfile.id), true);
  assert.equal(app2.loadAiProfiles().length, 1);
  assert.equal(app2.getActiveAiProfile(), null);
});

test('Offline replies are excluded from memory, chatHistory, and persisted chatLog', () => {
  const { exports: app, storageMap } = loadRealAppHelpers();

  // 1. Source verification: sendChatMessage guards memory + chatLog + chatHistory behind !parsed.isFallback
  assert.ok(
    publicAppSource.includes('if (!parsed.isFallback)'),
    'sendChatMessage must guard persistence behind !parsed.isFallback'
  );
  assert.ok(
    !publicAppSource.includes('parsed.isFallback ? extractOfflineMemories(trimmed)'),
    'sendChatMessage must not extract memories when reply is an offline fallback'
  );

  // 2. saveSessionState() and restorePersistedState() strip any isOffline messages as defense-in-depth
  app.state.chatLog = [
    { role: 'user', text: 'Real message', exprKey: null, isOffline: false, ts: 1000 },
    { role: 'model', text: 'Real AI reply', exprKey: 'warm', isOffline: false, ts: 1001 },
    { role: 'model', text: 'Offline fallback reply', exprKey: 'warm', isOffline: true, ts: 1002 },
  ];
  app.saveSessionState();

  const savedRaw = JSON.parse(storageMap.get('alice_study_session_v1'));
  assert.equal(savedRaw.chatLog.length, 2);
  assert.ok(savedRaw.chatLog.every((m) => !m.isOffline), 'persisted chatLog must not contain offline replies');

  // Even if legacy/tampered storage contains an offline entry, restorePersistedState filters it out
  savedRaw.chatLog.push({ role: 'model', text: 'Stale offline reply', exprKey: 'warm', isOffline: true, ts: 1003 });
  storageMap.set('alice_study_session_v1', JSON.stringify(savedRaw));
  app.state.chatLog = [];
  app.restorePersistedState();
  assert.equal(app.state.chatLog.length, 2);
  assert.ok(app.state.chatLog.every((m) => !m.isOffline), 'restored chatLog must filter out offline replies');
});

test('Expanded chat rich text formatter supports bold, italic, strike, code, newlines, and escapes XSS', () => {
  const { exports: app } = loadRealAppHelpers();

  // Bold, italic, bold-italic, strikethrough, inline code, and line breaks
  const formatted = app.formatChatRichText('***wow*** **bold** *smiles* ~~nope~~ `**literal**`\nLine 2');
  assert.ok(formatted.includes('<strong class="font-semibold"><em class="italic">wow</em></strong>'));
  assert.ok(formatted.includes('<strong class="font-semibold">bold</strong>'));
  assert.ok(formatted.includes('<em class="italic text-amber-50/90">smiles</em>'));
  assert.ok(formatted.includes('<del class="line-through text-amber-100/75">nope</del>'));
  assert.ok(formatted.includes('<code class="px-1.5 py-0.5 rounded bg-black/35 font-mono text-amber-200">**literal**</code>'));
  assert.ok(formatted.includes('<br />Line 2'));

  // Underscore bold & italic respect word boundaries (snake_case untouched)
  const under = app.formatChatRichText('foo_bar_baz and _italic_ and __bold__');
  assert.ok(under.includes('foo_bar_baz'), 'snake_case identifiers must not turn italic');
  assert.ok(under.includes('<em class="italic text-amber-50/90">italic</em>'));
  assert.ok(under.includes('<strong class="font-semibold">bold</strong>'));

  // XSS payloads are strictly escaped
  const xss = app.formatChatRichText('<script>alert("xss")</script> **<img src=x onerror=alert(1)>**');
  assert.ok(!xss.includes('<script>'));
  assert.ok(!xss.includes('<img'));
  assert.ok(xss.includes('&lt;script&gt;'));

  // UI elements present in public/index.html
  assert.ok(publicHtml.includes('id="chat-drag-handle"'), 'draggable chat capsule handle present');
  assert.ok(publicHtml.includes('id="chat-format-bar"'), 'rich text format bar present');
  assert.ok(publicHtml.includes('<textarea') && publicHtml.includes('id="chat-input"'), 'multi-line textarea chat input present');
});

test('Physical 3D Wall Clock & Calendar, date/time speech, automated weekly schedule, and UI polish', () => {
  const { exports: app, storageMap } = loadRealAppHelpers();

  // Clock & full date formatting
  const monMorning = new Date(2026, 10, 16, 9, 5); // Mon Nov 16, 2026 09:05
  const clockFmt = app.formatClockDisplay(monMorning);
  assert.equal(clockFmt.compact, 'Mon 09:05');
  assert.equal(clockFmt.full, 'Monday 09:05');
  assert.equal(clockFmt.time24, '09:05');
  assert.equal(clockFmt.time12, '9:05 AM');
  assert.equal(clockFmt.dateText, 'Monday, November 16, 2026');
  assert.equal(clockFmt.dateKey, '2026-11-16');

  // Alice's interactive Wall Clock & Wall Calendar speech lines include both time AND date
  const clockSpeech = app.buildClockSpeechLine(monMorning);
  assert.ok(clockSpeech.includes('9:05 AM') && clockSpeech.includes('09:05'), 'clock speech mentions time');
  assert.ok(clockSpeech.includes('Monday, November 16, 2026'), 'clock speech mentions full date');

  const calSpeech = app.buildCalendarSpeechLine(monMorning);
  assert.ok(calSpeech.includes('Monday, November 16, 2026'), 'calendar speech mentions full date');
  assert.ok(calSpeech.includes('Monday Morning'), 'calendar speech mentions scheduled day');

  // Automated weekly schedule item lookup across all 3 schedule parts + 4-preset real clock
  const monItem = app.getScheduleItemForDate(monMorning);
  assert.equal(monItem.tab, 'morning');
  assert.equal(monItem.mode, 'daylight');
  assert.equal(monItem.outfit, 'red');
  assert.equal(monItem.slotId, 'morning:1');

  const wedEvening = app.getScheduleItemForDate(new Date(2026, 10, 18, 21, 30)); // Wed 21:30
  assert.equal(wedEvening.tab, 'evening');
  assert.equal(wedEvening.mode, 'night');
  assert.equal(wedEvening.outfit, 'green');
  assert.equal(wedEvening.slotId, 'evening:3');

  const satNoon = app.getScheduleItemForDate(new Date(2026, 10, 21, 12, 0)); // Sat 12:00 (daylight decoupled from weekend)
  assert.equal(satNoon.tab, 'weekend');
  assert.equal(satNoon.mode, 'daylight');
  assert.equal(satNoon.outfit, 'cream');
  assert.equal(satNoon.slotId, 'weekend:6');

  const sunLateNight = app.getScheduleItemForDate(new Date(2026, 10, 22, 1, 45)); // Sun 01:45 -> evening:0
  assert.equal(sunLateNight.tab, 'evening');
  assert.equal(sunLateNight.slotId, 'evening:0');

  // Session persistence for chatExpanded, autoSchedule, and lastAutoSlotId
  app.state.chatExpanded = true;
  app.state.autoSchedule = false;
  app.state.lastAutoSlotId = 'weekend:6';
  app.saveSessionState();

  const wrap2 = loadRealAppHelpers();
  wrap2.storageMap.set('alice_study_session_v1', storageMap.get('alice_study_session_v1'));
  wrap2.exports.restorePersistedState();
  assert.equal(wrap2.exports.state.chatExpanded, true);
  assert.equal(wrap2.exports.state.autoSchedule, false);
  assert.equal(wrap2.exports.state.lastAutoSlotId, 'weekend:6');

  // Physical 3D paired Wall Clock & Calendar station + feathered sunbeam + UI integrity checks
  assert.ok(publicAppSource.includes("registerInteractable(wallTimeStationGroup, 'time_calendar')"), 'paired 3D clock & calendar registered as unified interactable');
  assert.ok(publicAppSource.includes('createVolumetricSunShafts(') && publicAppSource.includes('smoothstep(0.0, 0.22, vUv.x)'), 'sunShafts uses feathered IGN-dithered volumetric GLSL beams with no harsh rectangular edge');
  assert.ok(!publicHtml.includes('id="btn-top-clock"'), 'top HUD stays uncrowded without overlapping clock pill');
  assert.ok(publicAppSource.includes('id="autoschedule-toggle-track" class="toggle-track on shrink-0" aria-hidden="true"><span class="toggle-thumb"></span></span>'), 'auto-schedule toggle switch includes thumb knob');
  assert.ok(publicAppSource.includes('id="memory-toggle-track" class="toggle-track on shrink-0" aria-hidden="true"><span class="toggle-thumb"></span></span>'), 'memory toggle switch includes thumb knob');
  assert.ok(publicAppSource.includes('id="btn-toggle-autoschedule"'), 'auto-schedule switch present');
  assert.ok(publicAppSource.includes('id="btn-sync-schedule-now"'), 'sync schedule now button present');
});

test('Voice Pack system: 13 bundled clips, 37 emotion slots with clean fallback, custom override, and filename matching', (t) => {
  const { exports: app, storageMap } = loadRealAppHelpers();

  const bundledKeys = Object.keys(app.PREBUILT_VOICE_CLIPS);
  assert.equal(bundledKeys.length, 13, '13 bundled Alice vocal clips configured');

  // Verify all 13 MP3 assets exist on disk in public/assets/voices/
  for (const key of bundledKeys) {
    const rel = app.PREBUILT_VOICE_CLIPS[key];
    const absPath = path.join(rootDir, 'public', rel);
    assert.ok(fs.existsSync(absPath), `missing bundled voice clip: ${rel}`);
    assert.ok(fs.statSync(absPath).size > 2000, `voice clip too small: ${rel}`);
  }

  // Every one of the 37 emotion slots (5 Core + 32 Plutchik) resolves to a playable clip
  assert.equal(app.ALL_VOICE_SLOTS.length, 37, '37 total emotion voice slots (5 Core + 32 Plutchik)');
  let directCount = 0;
  let fallbackCount = 0;
  for (const slot of app.ALL_VOICE_SLOTS) {
    const info = app.resolveVoiceSlot(slot.key, new Map());
    assert.ok(info.url, `slot ${slot.key} must resolve to a non-empty clip URL`);
    if (info.sourceType === 'default') directCount++;
    else if (info.sourceType === 'fallback-default') fallbackCount++;
  }
  assert.equal(directCount, 13, '13 slots use direct default clips');
  assert.equal(fallbackCount, 24, '24 remaining slots cleanly fall back to bundled core clips');

  // Specific fallback & custom override checks
  const angerDefault = app.resolveVoiceSlot('anger', new Map());
  assert.equal(angerDefault.sourceType, 'fallback-default');
  assert.equal(angerDefault.resolvedKey, 'annoyance');

  const customMap = new Map([
    ['annoyance', { key: 'annoyance', name: 'my_hmph.mp3', dataUrl: 'data:audio/mpeg;base64,AAA', updatedAt: 100 }],
  ]);
  // Fallback slot inherits custom override of its fallback emotion
  const angerFallbackCustom = app.resolveVoiceSlot('anger', customMap);
  assert.equal(angerFallbackCustom.sourceType, 'fallback-custom');
  assert.equal(angerFallbackCustom.resolvedKey, 'annoyance');
  assert.equal(angerFallbackCustom.url, 'data:audio/mpeg;base64,AAA');

  // Direct custom upload for 'anger' overrides fallback completely
  customMap.set('anger', { key: 'anger', name: 'anger_custom.wav', dataUrl: 'data:audio/wav;base64,BBB', updatedAt: 200 });
  const angerCustom = app.resolveVoiceSlot('anger', customMap);
  assert.equal(angerCustom.sourceType, 'custom');
  assert.equal(angerCustom.resolvedKey, 'anger');
  assert.equal(angerCustom.url, 'data:audio/wav;base64,BBB');

  // Filename matching (exact keys, prefixes/suffixes, aliases)
  assert.equal(app.matchVoiceFilenameToKey('happy.mp3'), 'happy');
  assert.equal(app.matchVoiceFilenameToKey('04_alice_annoyance_v2.wav'), 'annoyance');
  assert.equal(app.matchVoiceFilenameToKey('annoyed.ogg'), 'annoyance');
  assert.equal(app.matchVoiceFilenameToKey('angry_clip.mp3'), 'anger');
  assert.equal(app.matchVoiceFilenameToKey('crying.m4a'), 'grief');
  assert.equal(app.matchVoiceFilenameToKey('random_noise_123.mp3'), null);

  // Voice preference persistence
  app.state.voiceEnabled = false;
  app.state.voiceVolume = 0.6;
  app.saveSessionState();
  const wrap2 = loadRealAppHelpers();
  wrap2.storageMap.set('alice_study_session_v1', storageMap.get('alice_study_session_v1'));
  wrap2.exports.restorePersistedState();
  assert.equal(wrap2.exports.state.voiceEnabled, false);
  assert.equal(wrap2.exports.state.voiceVolume, 0.6);

  // Voice Pack Studio DOM elements
  assert.ok(publicHtml.includes('id="studio-panel-voice"'), 'Voice Pack studio tab panel present');
  assert.ok(publicHtml.includes('id="btn-toggle-voice-chat"'), 'Chat header voice toggle present');
  assert.ok(publicHtml.includes('id="voice-pack-file-input"'), 'Bulk voice pack file input present');
  assert.ok(publicHtml.includes('id="voice-slot-file-input"'), 'Per-slot voice file input present');

  // Verify single-file dist HTML embeds all 13 voice clips as MP3 data URIs
  const distHtml = readDistHtmlIfBuilt(t);
  if (!distHtml) return;
  assert.equal((distHtml.match(/data:audio\/mpeg;base64,/g) || []).length, 13, 'dist single-file embeds all 13 voice MP3s');
});

test('Portrait framing normalizer locks shoulder height onto wide 1:1 canvas without floating bottoms', () => {
  const { exports: app } = loadRealAppHelpers();

  function makeSilhouette(w, h, { crownFrac, headWFrac, shoulderFrac, cxFrac = 0.5 }) {
    const mask = new Float32Array(w * h);
    const crownY = Math.round(h * crownFrac);
    const headH = Math.round(h * headWFrac * 1.15);
    const headRx = (h * headWFrac) * 0.5;
    const headCy = crownY + headH * 0.5;
    const shY = Math.round(h * shoulderFrac);
    const cx = w * cxFrac;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (x - cx) / headRx;
        const dy = (y - headCy) / (headH * 0.5);
        if (dx * dx + dy * dy <= 1.0) {
          mask[y * w + x] = 1.0;
          continue;
        }
        if (y >= crownY + headH * 0.85 && y < shY && Math.abs(x - cx) <= headRx * 0.35) {
          mask[y * w + x] = 1.0;
          continue;
        }
        if (y >= shY) {
          const halfTorso = headRx * 1.9;
          if (Math.abs(x - cx) <= halfTorso) mask[y * w + x] = 1.0;
        }
      }
    }
    return mask;
  }

  // Case 1: Zoomed-in close-up 3:4 portrait
  const closeMask = makeSilhouette(384, 512, { crownFrac: 0.08, headWFrac: 0.32, shoulderFrac: 0.48, cxFrac: 0.54 });
  const closeLm = app.measurePortraitLandmarks(closeMask, 384, 512);
  assert.ok(closeLm, 'measured landmarks for close-up portrait');
  const closeTf = app.computeNormalizedPortraitTransform(closeLm, 384, 512, 640, 640);

  // Case 2: Zoomed-out wide 1:1 portrait
  const wideMask = makeSilhouette(512, 512, { crownFrac: 0.22, headWFrac: 0.24, shoulderFrac: 0.62, cxFrac: 0.47 });
  const wideLm = app.measurePortraitLandmarks(wideMask, 512, 512);
  assert.ok(wideLm, 'measured landmarks for wide portrait');
  const wideTf = app.computeNormalizedPortraitTransform(wideLm, 512, 512, 640, 640);

  assert.ok(Math.abs(closeTf.normShoulderY - wideTf.normShoulderY) < 0.04,
    `normalized shoulder spread too wide: ${closeTf.normShoulderY.toFixed(3)} vs ${wideTf.normShoulderY.toFixed(3)}`);
  assert.ok(closeTf.normShoulderY >= 0.50 && closeTf.normShoulderY <= 0.59, 'close-up shoulders locked near desk line');
  assert.ok(wideTf.normShoulderY >= 0.50 && wideTf.normShoulderY <= 0.59, 'wide portrait shoulders locked near desk line');

  assert.ok(closeTf.dy + closeTf.drawH >= 640 * 0.945, 'close-up portrait reaches desk bottom');
  assert.ok(wideTf.dy + wideTf.drawH >= 640 * 0.945, 'wide portrait reaches desk bottom');
  assert.ok(closeTf.normCrownY >= 0.039, 'close-up crown does not clip top');
  assert.ok(wideTf.normCrownY >= 0.039, 'wide crown does not clip top');

  assert.ok(publicAppSource.includes("aspectRatio: '1:1'"), 'AI expression portrait generation uses wide 1:1 framing');

  for (const fname of ['happy.webp', 'cream_happy.webp', 'denim_happy.webp', 'green_happy.webp']) {
    const fpath = path.join(rootDir, 'public', 'assets', 'portraits', fname);
    assert.ok(fs.existsSync(fpath), `missing widened happy portrait: ${fname}`);
    const buf = fs.readFileSync(fpath);
    assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
    assert.equal(buf.toString('ascii', 8, 12), 'WEBP');
  }
});

test('Side-by-side landscape layout detection (PC, tablet & mobile), CSS rules, and server MP3 MIME support', async () => {
  const phoneLandscape = loadRealAppHelpers({ innerWidth: 844, innerHeight: 390 });
  assert.equal(phoneLandscape.exports.isSideBySideLandscape(), true, '844x390 phone landscape triggers side-by-side mode');
  assert.equal(phoneLandscape.exports.isCompactLandscape(), true, '844x390 phone landscape also gets compact mobile sizing');
  assert.equal(phoneLandscape.exports.isPortraitViewport(), false);
  assert.equal(phoneLandscape.exports.getLandscapeSheetWidthPx(), 371);

  const smallLandscape = loadRealAppHelpers({ innerWidth: 667, innerHeight: 375 });
  assert.equal(smallLandscape.exports.isSideBySideLandscape(), true, '667x375 phone landscape triggers side-by-side mode');
  assert.equal(smallLandscape.exports.isCompactLandscape(), true);

  const tabletLandscape = loadRealAppHelpers({ innerWidth: 1024, innerHeight: 768 });
  assert.equal(tabletLandscape.exports.isSideBySideLandscape(), true, '1024x768 tablet landscape triggers side-by-side mode');
  assert.equal(tabletLandscape.exports.isCompactLandscape(), false, '1024x768 tablet uses full desktop/tablet spacing');

  const desktopWide = loadRealAppHelpers({ innerWidth: 1440, innerHeight: 900 });
  assert.equal(desktopWide.exports.isSideBySideLandscape(), true, '1440x900 PC desktop triggers side-by-side mode');
  assert.equal(desktopWide.exports.isCompactLandscape(), false, '1440x900 PC desktop is not compact mobile height');
  assert.equal(desktopWide.exports.getLandscapeSheetWidthPx(), 450);
  desktopWide.exports.state.activeSheet = 'chat';
  desktopWide.exports.state.chatLandscapePreset = 'wide';
  desktopWide.exports.state.chatExpanded = true;
  assert.equal(desktopWide.exports.getLandscapeSheetWidthPx(), 600);

  const phonePortrait = loadRealAppHelpers({ innerWidth: 390, innerHeight: 844 });
  assert.equal(phonePortrait.exports.isSideBySideLandscape(), false, '390x844 phone portrait uses vertical bottom sheets');
  assert.equal(phonePortrait.exports.isCompactLandscape(), false);
  assert.equal(phonePortrait.exports.isPortraitViewport(), true);

  assert.ok(publicStyleAndHtml.includes('body.landscape-side .bottom-sheet'), 'general landscape side-by-side panel CSS present');
  assert.ok(publicStyleAndHtml.includes('body.landscape-side.sheet-open #bottom-nav'), 'general landscape centered left bottom nav CSS present');
  assert.ok(publicStyleAndHtml.includes('body.landscape-mobile .bottom-sheet'), 'compact mobile landscape panel CSS present');
  assert.ok(publicAppSource.includes('function syncLayoutOrientationClass()'), 'orientation class synchronizer present');

  const srv = createAppServer({ apiKey: '' });
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = srv.address();
    const res = await fetch(`http://127.0.0.1:${port}/assets/voices/happy.mp3`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'audio/mpeg');
    const bytes = new Uint8Array(await res.arrayBuffer());
    assert.ok(bytes.length > 2000, 'served happy.mp3 has valid audio payload');
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});

test('Memory/Session JSON Export & Import backup and Native Gemini Canvas-only HTML mode', async (t) => {
  // 1. Export full backup payload from a populated session (including memories, chat, outfit, voice settings)
  const src = loadRealAppHelpers();
  src.exports.addMemories(['User name is Raka', 'Studying Computer Science'], { respectToggle: false });
  src.exports.state.mode = 'morning';
  src.exports.state.outfit = 'denim';
  src.exports.state.voiceEnabled = false;
  src.exports.state.voiceVolume = 0.65;
  src.exports.state.chatLog = [
    { role: 'user', text: 'Good morning Alice!', exprKey: null, isOffline: false, ts: 1000 },
    { role: 'model', text: 'Morning Raka! Ready to study?', exprKey: 'happy', isOffline: false, ts: 1001 },
  ];
  src.exports.state.chatHistory = [
    { role: 'user', parts: [{ text: 'Good morning Alice!' }] },
    { role: 'model', parts: [{ text: 'Morning Raka! Ready to study?' }] },
  ];

  const payload = src.exports.buildBackupPayload();
  assert.equal(payload.format, 'alice-study-room-backup');
  assert.equal(payload.memory.items.length, 2);
  assert.equal(payload.session.outfit, 'denim');
  assert.equal(payload.session.voiceEnabled, false);
  assert.equal(payload.session.voiceVolume, 0.65);

  // 2. Import backup JSON into a clean instance (simulating fresh Gemini Canvas session or new device)
  const dst = loadRealAppHelpers({ canvasOnly: true });
  assert.equal(dst.exports.isCanvasOnlyMode(), true);
  const res = dst.exports.importBackupJson(JSON.stringify(payload));
  assert.equal(res.addedMemories, 2);
  assert.equal(res.totalMemories, 2);
  assert.equal(res.chatMessages, 2);
  assert.equal(res.restoredSession, true);
  assert.equal(dst.exports.state.mode, 'daylight');
  assert.equal(dst.exports.state.outfit, 'denim');
  assert.equal(dst.exports.state.voiceEnabled, false);
  assert.equal(dst.exports.state.voiceVolume, 0.65);

  // Importing a raw string array merges without duplicating existing memories
  const arrRes = dst.exports.importBackupJson(JSON.stringify(['User name is Raka', 'Loves matcha lattes']));
  assert.equal(arrRes.addedMemories, 1);
  assert.equal(arrRes.totalMemories, 3);

  // Invalid / unrelated JSON throws descriptive error
  assert.throws(() => dst.exports.importBackupJson('{}'), /No Alice memory or session fields/i);
  assert.throws(() => dst.exports.importBackupJson('not json'));

  // 3. Native Gemini Canvas-only API routing forces Gemini Canvas endpoint (?key=) even if another provider/key was passed
  let capturedUrl = '';
  const canvasApp = loadRealAppHelpers({
    canvasOnly: true,
    storedKey: '',
    fetchImpl: async (url) => {
      capturedUrl = String(url);
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ candidates: [{ content: { parts: [{ text: '{"expression":"warm","reply":"Hi from Canvas!","new_memories":[]}' }] } }] }),
      };
    },
  });
  const req = canvasApp.exports.resolveGeminiRequest('gemini-3-flash-preview');
  assert.equal(req.source, 'canvas');
  assert.equal(req.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=');

  const reply = await canvasApp.exports.callActiveChatModel({
    sysPrompt: 'Test',
    history: [{ role: 'user', parts: [{ text: 'Hello' }] }],
    allowedExprKeys: ['warm'],
    cfg: { provider: 'gemini', chatModel: 'gemini-3-flash-preview', temperature: 0.7, maxTokens: 256 },
  });
  assert.ok(reply.includes('Hi from Canvas!'));
  assert.equal(capturedUrl, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=');

  const assertExportUi = (name, html) => {
    assert.ok(html.includes('id="btn-export-memory"'), `${name}: Export JSON button present`);
    assert.ok(html.includes('id="btn-import-memory-file"'), `${name}: Import File button present`);
    assert.ok(html.includes('id="memory-transfer-textarea"'), `${name}: Canvas-safe Copy/Paste JSON textarea present`);
    assert.ok(html.includes('id="btn-copy-memory-json"'), `${name}: Copy JSON button present`);
    assert.ok(html.includes('id="btn-import-memory-text"'), `${name}: Load Pasted button present`);
    assert.ok(html.includes('id="ai-canvas-runtime-banner"'), `${name}: Gemini Canvas runtime banner present`);
  };
  assertExportUi('public/index.html + src/', publicAppSource);

  // 4. Verify single-file Canvas HTML build sets data-canvas-fallback="true", declares const apiKey = "", and includes Export/Import UI
  const distHtml = readDistHtmlIfBuilt(t);
  if (!distHtml) return;
  assert.ok(distHtml.includes('<html lang="en" data-canvas-fallback="true">'), 'dist single-file enables Gemini Canvas fallback mode');
  assert.ok(distHtml.includes('const apiKey = "";'), 'dist single-file exposes const apiKey = "" for Canvas runtime injection');
  assertExportUi('dist single-file', distHtml);
});

test('Modular ES architecture: <1,200-line headroom, acyclic graph, /src/ HTTP serving, and APK/single-file bundling', async (t) => {
  // 1. public/index.html loads src/main.js and stays under the 850-line Milestone 4a target
  assert.ok(
    publicHtml.includes('<script type="module" src="./src/main.js"></script>'),
    'public/index.html loads modular entry point ./src/main.js'
  );
  const indexLineCount = publicHtml.split('\n').length;
  assert.ok(indexLineCount < 850, `public/index.html should stay < 850 lines (got ${indexLineCount})`);
  const cssLineCount = publicCss.split('\n').length;
  assert.ok(cssLineCount < 1200, `public/styles/app.css should stay < 1,200 lines (got ${cssLineCount})`);

  // 2. Module graph is strictly acyclic and every src/**/*.js module stays < 1,200 lines
  const graph = collectModuleGraph(path.join(rootDir, 'src', 'main.js'), rootDir);
  assert.ok(graph.order.length >= 20, `Expected modular split (>= 20 modules), found ${graph.order.length}`);
  for (const absPath of graph.order) {
    const rel = path.relative(rootDir, absPath);
    const lines = fs.readFileSync(absPath, 'utf8').split('\n').length;
    assert.ok(lines < 1200, `${rel} exceeds 1,200-line headroom (${lines} lines)`);
  }

  // 3. server.mjs serves /src/**/*.js with application/javascript and blocks traversal & non-JS files
  const srv = createAppServer({ apiKey: '' });
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = srv.address();
    const base = `http://127.0.0.1:${port}`;

    const mainRes = await fetch(`${base}/src/main.js`);
    assert.equal(mainRes.status, 200);
    assert.match(mainRes.headers.get('content-type'), /application\/javascript/);
    assert.match(await mainRes.text(), /export async function bootApp/);

    const catRes = await fetch(`${base}/src/character/aliceCatalog.js`);
    assert.equal(catRes.status, 200);
    assert.match(catRes.headers.get('content-type'), /application\/javascript/);

    const cssRes = await fetch(`${base}/src/input.css`);
    assert.equal(cssRes.status, 403, 'non-JS files under /src/ must be blocked');

    const travRes = await fetch(`${base}/src/%2e%2e/server.mjs`);
    assert.ok(travRes.status === 403 || travRes.status === 404, 'path traversal under /src/ must be blocked');
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }

  // 4. Single-file HTML bundles modules inline without referencing external ./src/main.js
  const distHtml = readDistHtmlIfBuilt(t);
  if (!distHtml) return;
  assert.ok(
    !distHtml.includes('src="./src/main.js"'),
    'dist single-file HTML must inline all ES modules instead of loading ./src/main.js'
  );
  assert.ok(
    distHtml.includes('// --- Module: src/main.js ---'),
    'dist single-file HTML contains bundled src/main.js'
  );

  // 5. Built versioned APK bundles all modular src/**/*.js files under assets/www/src/
  const apkBytes = readDistApkIfBuilt(t);
  if (!apkBytes) return;
  const apkAscii = apkBytes.toString('latin1');
  for (const absPath of appModuleGraph.order) {
    const rel = path.relative(rootDir, absPath).split(path.sep).join('/');
    assert.ok(apkAscii.includes(`assets/www/${rel}`), `APK missing ES module: assets/www/${rel}`);
  }
});

test('Always-on 37 expressions (5 Signature Poses + 32 Plutchik), all 13 voice clips, and Quick-5 vs Full-32 packs', () => {
  const { exports: ex } = loadRealAppHelpers();
  assert.equal(ex.state.expandedEmotions, true, 'expandedEmotions defaults to true (always-on 37 moods)');
  assert.equal(ex.ALL_EXPRESSIONS.length, 37, '37 total expressions (5 Signature + 32 Plutchik)');
  assert.equal(ex.getActiveExpressionList().length, 37, 'getActiveExpressionList exposes all 37 expressions from boot');

  // Core 5 Signature Poses and Plutchik keys pass through mapExprForMode without collapsing
  for (const k of ['warm', 'happy', 'cozy', 'thinking', 'excited', 'joy', 'annoyance', 'ecstasy', 'awe', 'grief']) {
    assert.equal(ex.mapExprForMode(k), k, `mapExprForMode preserves ${k}`);
  }

  // Quick-5 vs Full-32 vs All-37 pack generation targets
  const starterPack = ex.getPackTargetExpressions('starter');
  const full32Pack = ex.getPackTargetExpressions('full32');
  const all37Pack = ex.getPackTargetExpressions('all37');
  assert.equal(starterPack.length, 5, 'Quick Starter pack targets 5 Signature Poses');
  assert.equal(full32Pack.length, 32, 'Full 32 pack targets all 32 Plutchik expressions');
  assert.equal(all37Pack.length, 37, 'All 37 pack targets every expression');

  // All 13 bundled voice clips are directly reachable and all 37 moods resolve cleanly
  const bundledKeys = Object.keys(ex.PREBUILT_VOICE_CLIPS);
  assert.equal(bundledKeys.length, 13, '13 bundled voice clips active by default');
  for (const k of bundledKeys) {
    const slot = ex.resolveVoiceSlot(k);
    assert.equal(slot.sourceType, 'default', `bundled clip ${k} resolves directly`);
    assert.equal(slot.resolvedKey, k);
    assert.equal(slot.usedAliceFallback, false, 'Alice default character does not trigger fallback warning');
  }
  for (const expr of ex.ALL_EXPRESSIONS) {
    const slot = ex.resolveVoiceSlot(expr.key);
    assert.ok(slot && slot.url, `every one of 37 expressions (${expr.key}) resolves to a playable voice clip`);
  }
});

test('Bilingual EN+ID VAD/GEW lexicon: negation flipping, modifiers, punctuation arousal, intent & zero false positives', () => {
  const { exports: ex } = loadRealAppHelpers();

  // Positive celebration in EN
  const winEn = ex.analyzeUserAffect('I finally passed my calculus exam!!');
  assert.ok(winEn.valence > 0.35, `expected positive valence, got ${winEn.valence}`);
  assert.ok(winEn.arousal > 0.25, `expected elevated arousal, got ${winEn.arousal}`);
  assert.equal(winEn.intent, 'celebration');

  // Negation flipping in EN & ID
  const posEn = ex.analyzeUserAffect('I feel happy today');
  const negEn = ex.analyzeUserAffect('I am not happy at all today');
  assert.ok(posEn.valence > 0.2 && negEn.valence < 0, `EN negation should flip valence (pos=${posEn.valence}, neg=${negEn.valence})`);

  const posId = ex.analyzeUserAffect('Aku senang banget hari ini');
  const negId = ex.analyzeUserAffect('Aku nggak senang sama sekali hari ini');
  assert.ok(posId.valence > 0.2 && negId.valence < 0, `ID negation should flip valence (pos=${posId.valence}, neg=${negId.valence})`);

  // Intensifiers vs diminishers (EN pre-modifier & ID post-modifier)
  const mildTiredId = ex.analyzeUserAffect('agak capek dikit');
  const veryTiredId = ex.analyzeUserAffect('capek banget hari ini');
  assert.ok(
    Math.abs(veryTiredId.valence) > Math.abs(mildTiredId.valence) || veryTiredId.arousal < mildTiredId.arousal,
    'Indonesian intensifier "banget" strengthens signal relative to diminisher "agak/dikit"'
  );
  assert.equal(veryTiredId.isIndonesian, true, 'detects Indonesian language cue');

  const mildStressEn = ex.analyzeUserAffect('slightly stressed about homework');
  const veryStressEn = ex.analyzeUserAffect('extremely stressed about homework');
  assert.ok(veryStressEn.valence < mildStressEn.valence, 'EN intensifier increases negative stress valence');

  // Punctuation & ALL-CAPS arousal
  const calmQ = ex.analyzeUserAffect('tell me about the schedule');
  const loudQ = ex.analyzeUserAffect('TELL ME ABOUT THE SCHEDULE?!!');
  assert.ok(loudQ.arousal > calmQ.arousal + 0.15, `ALL CAPS + ?!! boosts arousal (${calmQ.arousal} -> ${loudQ.arousal})`);

  // Word-boundary safety (no substring false positives)
  for (const benign of ['the grass is green', 'classroom desk', 'assessment rubric']) {
    const res = ex.analyzeUserAffect(benign);
    assert.ok(Math.abs(res.valence) < 0.15, `benign phrase "${benign}" should stay near-neutral (got ${res.valence})`);
  }

  // Distinct intent classifications
  assert.equal(ex.analyzeUserAffect('I am stuck on this bug in my code, can you help?').intent, 'study_stuck');
  assert.equal(ex.analyzeUserAffect('besok ujian fisika aku panik banget').intent, 'exam_prep');
  assert.equal(ex.analyzeUserAffect('thanks so much for helping me tonight!').intent, 'affection');
});

test('Persistent 8-axis Plutchik decay, complementary VAD regulation, opposite dampening, 3D room deltas & moodToExpressionKey', () => {
  const { exports: ex } = loadRealAppHelpers();
  const now = 1_700_000_000;
  const calmProf = ex.createCharacterProfile({ id: 'alice', archetype: 'calm_counselor' });
  const sidekickProf = ex.createCharacterProfile({ id: 'alice', archetype: 'energetic_sidekick' });

  // 1. Exponential time decay toward baseline (calm decays slower than energetic sidekick)
  const affCalm = ex.createInitialAffectiveState(calmProf, now);
  const affFast = ex.createInitialAffectiveState(sidekickProf, now);
  affCalm.ai_internal_mood.anger = 0.85;
  affFast.ai_internal_mood.anger = 0.85;
  ex.applyTimeDecay(affCalm, calmProf, now + 15 * 60);
  ex.applyTimeDecay(affFast, sidekickProf, now + 15 * 60);
  assert.ok(affCalm.ai_internal_mood.anger < 0.85 && affCalm.ai_internal_mood.anger > 0.4, 'calm counselor decays gradually over 15m');
  assert.ok(affFast.ai_internal_mood.anger < affCalm.ai_internal_mood.anger, 'energetic sidekick rebounds faster than calm counselor');

  // 2. Complementary VAD regulation: overwhelmed user (Low V + Low C) increases trust rather than anger
  const buddyProf = ex.createCharacterProfile({ id: 'alice', archetype: 'cozy_study_buddy' });
  const affEmp = ex.createInitialAffectiveState(buddyProf, now);
  const baseTrust = affEmp.ai_internal_mood.trust;
  ex.updateAffectiveState(
    affEmp,
    buddyProf,
    { valence: -0.75, arousal: 0.55, control: -0.65, detected_gew_tag: 'anxiety', intent: 'venting' },
    {},
    now + 10
  );
  assert.ok(affEmp.ai_internal_mood.trust > baseTrust, 'overwhelmed user raises companion trust (grounding empathy)');
  assert.ok(affEmp.ai_internal_mood.anger < 0.25, 'overwhelmed user does not spike companion anger');

  // 3. Symmetric 4-pair opposite dampening
  const dampMood = { joy: 0.82, sadness: 0.50, trust: 0.30, disgust: 0.78, fear: 0.72, anger: 0.40, surprise: 0.20, anticipation: 0.80 };
  ex.applySymmetricOppositeDampening(dampMood);
  assert.ok(dampMood.sadness <= 0.26, 'high joy halves sadness');
  assert.ok(dampMood.trust <= 0.16, 'high disgust halves trust');
  assert.ok(dampMood.anger <= 0.21, 'high fear halves anger');
  assert.ok(dampMood.surprise <= 0.11, 'high anticipation halves surprise');

  // 4. All 5 exact 3D room affective deltas
  assert.deepEqual(Object.keys(ex.ROOM_AFFECTIVE_DELTAS).sort(), [
    'fairy_lights_on',
    'lights_off_night',
    'mug_tap',
    'poke_rapid',
    'sprint_complete',
  ]);
  const affRoom = ex.createInitialAffectiveState(buddyProf, now);
  const prevAnger = affRoom.ai_internal_mood.anger;
  ex.applyRoomAffectiveEvent(affRoom, buddyProf, 'poke_rapid', now + 5);
  assert.ok(affRoom.ai_internal_mood.anger > prevAnger + 0.15, 'poke_rapid raises anger/annoyance');
  const prevTrust = affRoom.ai_internal_mood.trust;
  ex.applyRoomAffectiveEvent(affRoom, buddyProf, 'mug_tap', now + 10);
  assert.ok(affRoom.ai_internal_mood.trust > prevTrust, 'mug_tap raises cozy trust');
  const prevFear = affRoom.ai_internal_mood.fear;
  ex.applyRoomAffectiveEvent(affRoom, buddyProf, 'lights_off_night', now + 15);
  assert.ok(affRoom.ai_internal_mood.fear > prevFear, 'lights_off_night raises mild apprehension/fear');
  const prevJoy = affRoom.ai_internal_mood.joy;
  ex.applyRoomAffectiveEvent(affRoom, buddyProf, 'fairy_lights_on', now + 20);
  assert.ok(affRoom.ai_internal_mood.joy > prevJoy, 'fairy_lights_on lifts joy');
  ex.applyRoomAffectiveEvent(affRoom, buddyProf, 'sprint_complete', now + 25);
  assert.ok(affRoom.ai_internal_mood.joy > 0.6 && affRoom.ai_internal_mood.anticipation > 0.45, 'sprint_complete boosts joy + anticipation');

  // 5. moodToExpressionKey(): baseline -> warm, props -> Signature Poses, dyad -> love/optimism, peak -> tier
  const affRest = ex.createInitialAffectiveState(buddyProf, now);
  assert.equal(ex.moodToExpressionKey(affRest, { profile: buddyProf }), 'warm', 'baseline equilibrium maps to Signature warm');
  assert.equal(ex.moodToExpressionKey(affRest, { prop: 'selfie' }), 'happy');
  assert.equal(ex.moodToExpressionKey(affRest, { prop: 'mug' }), 'cozy');
  assert.equal(ex.moodToExpressionKey(affRest, { prop: 'laptop' }), 'thinking');

  const affDyad = ex.createInitialAffectiveState(buddyProf, now);
  affDyad.ai_internal_mood = { joy: 0.72, trust: 0.70, fear: 0, surprise: 0, sadness: 0, disgust: 0, anger: 0, anticipation: 0.1 };
  assert.equal(ex.moodToExpressionKey(affDyad, { profile: buddyProf }), 'love', 'co-active joy + trust resolves to primary dyad love');

  const affPeak = ex.createInitialAffectiveState(buddyProf, now);
  affPeak.ai_internal_mood = { joy: 0.1, trust: 0.1, fear: 0, surprise: 0, sadness: 0, disgust: 0, anger: 0.82, anticipation: 0 };
  assert.equal(ex.moodToExpressionKey(affPeak, { profile: buddyProf }), 'rage', 'intense anger (>=0.75) maps to rage');

  // 6. Post-turn user_vad reconciliation blends LLM perception with local VAD
  const affRec = ex.createInitialAffectiveState(buddyProf, now);
  affRec.user_perception.valence = 0.0;
  ex.reconcileTurnAffect(affRec, buddyProf, { valence: -0.8, arousal: 0.6, control: -0.5, gew_tag: 'frustration' }, 'trust', now + 30);
  assert.ok(affRec.user_perception.valence < -0.35, 'reconcileTurnAffect incorporates LLM user_vad');
});

test('3-layer composable offline reply engine, 8-turn anti-repeat buffer, and zero raw floats in prompt directives', () => {
  const { exports: ex } = loadRealAppHelpers();
  const prof = ex.createCharacterProfile({ id: 'alice', archetype: 'cozy_study_buddy' });
  const aff = ex.createInitialAffectiveState(prof);
  aff.ai_internal_mood.joy = 0.78;
  aff.ai_internal_mood.trust = 0.66;
  aff.ai_internal_mood.anger = 0.12;

  // Vector-to-Prompt translator emits natural behavioral rules with ZERO raw float dumps
  const directives = ex.translateAffectToDirectives(aff, prof, { maxDirectives: 4 });
  assert.ok(directives.length >= 1 && directives.length <= 4, 'returns concise behavioral directives');
  const joinedDirectives = directives.join(' ');
  assert.ok(!/\b0\.\d+\b/.test(joinedDirectives), `directives must never leak raw floats: "${joinedDirectives}"`);
  assert.ok(!/ai_internal_mood|valence|arousal/i.test(joinedDirectives), 'directives avoid raw schema variable names');

  // 3-layer composable offline replies weave memories + avoid repeating openers for 8 turns
  const recentOpeners = [];
  const seenOpeners = new Set();
  const memories = [{ id: 'm1', text: 'User is preparing for Organic Chemistry finals' }];
  for (let i = 0; i < 8; i++) {
    const userText = `I am stressed about Organic Chemistry chapter ${i + 1}!`;
    const vad = ex.analyzeUserAffect(userText);
    const out = ex.composeOfflineReply({
      userText,
      vad,
      affective: aff,
      memories,
      roomState: { lampOn: true, fairyOn: true, mode: 'evening' },
      now: new Date(2026, 3, 2, 23, 10),
      recentOpeners,
    });
    assert.ok(out.reply.length > 20, 'composed reply is substantive');
    assert.ok(ex.EXPRESSION_MAP[out.expression], `valid expression key: ${out.expression}`);
    assert.ok(!seenOpeners.has(out.openerUsed), `turn ${i + 1} must not repeat opener "${out.openerUsed}" within 8-turn window`);
    seenOpeners.add(out.openerUsed);
    recentOpeners.push(out.openerUsed);
  }

  // parseChatReply offline path produces composable reply and keeps isFallback = true
  const offlineParsed = ex.parseChatReply('', 'Aku capek banget kuliah hari ini', true);
  assert.equal(offlineParsed.isFallback, true);
  assert.ok(offlineParsed.reply.length > 15);
  assert.ok(ex.EXPRESSION_MAP[offlineParsed.expression]);
});

test('Compact <=180-token [tag] mode for small 1B-3B local LLMs and callActiveChatModel compactMode', async () => {
  const capturedBodies = [];
  const { exports: ex } = loadRealAppHelpers({
    fetchImpl: async (url, opts) => {
      capturedBodies.push({ url, body: JSON.parse(opts.body) });
      if (String(url).includes('/chat/completions')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ choices: [{ message: { content: '[optimism] Nice work! One step closer to finishing your notes.' } }] }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: '[joy] You got this!' }] } }] }),
      };
    },
  });

  // 1. Compact prompt stays <= 180 tokens even with 10 long memories and a custom note
  const manyMemories = Array.from({ length: 10 }, (_, i) => ({
    id: `mem_${i}`,
    text: `User likes topic number ${i} and studies calculus and algorithms every evening`,
  }));
  const compactPrompt = ex.buildCompactSystemPrompt({
    profile: ex.getActiveCharacterProfile(),
    affective: ex.state.affective,
    memories: manyMemories,
    userText: 'Help me study calculus tonight',
    customNote: 'Speak casually and keep replies super encouraging',
  });
  const estTokens = ex.estimateTokenCount(compactPrompt);
  assert.ok(estTokens <= 180, `Compact system prompt must stay <= 180 tokens (got ${estTokens})`);
  assert.ok(compactPrompt.includes('[emotion]'), 'compact prompt instructs [emotion] prefix format');
  assert.ok(!/\b0\.\d+\b/.test(compactPrompt), 'compact prompt contains zero raw floats');

  // 2. shouldUseCompactPrompt auto-detection for 1B-3B local LLMs vs cloud models + manual overrides
  assert.equal(ex.shouldUseCompactPrompt({ provider: 'openai', chatModel: 'qwen2.5:1.5b', baseUrl: 'http://127.0.0.1:11434/v1', promptProfile: 'auto' }), true);
  assert.equal(ex.shouldUseCompactPrompt({ provider: 'openai', chatModel: 'llama3.2:3b-instruct', baseUrl: 'http://localhost:11434/v1', promptProfile: 'auto' }), true);
  assert.equal(ex.shouldUseCompactPrompt({ provider: 'gemini', chatModel: 'gemini-3-flash-preview', promptProfile: 'auto' }), false);
  assert.equal(ex.shouldUseCompactPrompt({ provider: 'gemini', chatModel: 'gemini-3-flash-preview', promptProfile: 'compact' }), true);
  assert.equal(ex.shouldUseCompactPrompt({ provider: 'openai', chatModel: 'qwen2.5:1.5b', baseUrl: 'http://127.0.0.1:11434/v1', promptProfile: 'full' }), false);

  // 3. [tag] response parsing extracts emotion & clean reply without triggering fallback
  const tagParsed = ex.parseChatReply('[joy] Yay, you nailed that integral!', 'I solved it!', false, { compactMode: true });
  assert.equal(tagParsed.expression, 'joy');
  assert.equal(tagParsed.reply, 'Yay, you nailed that integral!');
  assert.equal(tagParsed.isFallback, false);

  // 4. callActiveChatModel({ compactMode: true }) omits response_format on OpenAI-compat and responseSchema on Gemini
  await ex.callActiveChatModel({
    sysPrompt: compactPrompt,
    history: [{ role: 'user', parts: [{ text: 'hi' }] }],
    allowedExprKeys: ex.ALL_EXPRESSIONS.map((e) => e.key),
    cfg: { provider: 'openai', chatModel: 'qwen2.5:1.5b', baseUrl: 'http://127.0.0.1:11434/v1', apiKeys: { openai: '' }, temperature: 0.7, maxTokens: 300 },
    compactMode: true,
  });
  assert.equal(capturedBodies[0].body.response_format, undefined, 'OpenAI-compat compactMode omits response_format');

  await ex.callActiveChatModel({
    sysPrompt: compactPrompt,
    history: [{ role: 'user', parts: [{ text: 'hi' }] }],
    allowedExprKeys: ex.ALL_EXPRESSIONS.map((e) => e.key),
    cfg: { provider: 'gemini', chatModel: 'gemini-3-flash-preview', apiKeys: { gemini: 'AIzaTestKey123456' }, temperature: 0.7, maxTokens: 300 },
    compactMode: true,
  });
  assert.equal(capturedBodies[1].body.generationConfig?.responseSchema, undefined, 'Gemini compactMode omits responseSchema');
});

test('characterId namespacing, legacy migration, and 4-Line Spec for Custom 1-Photo Upload (zero Alice traits, 640x640 crop, clean offline fallback, voice warning, isolation)', async () => {
  const capturedImagePayloads = [];
  const h = loadRealAppHelpers({
    includePortraitController: true,
    storedKey: 'AIzaTestCustomCharKey999',
    fetchImpl: async (_url, opts) => {
      capturedImagePayloads.push(JSON.parse(opts.body));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{
            content: {
              parts: [{ inlineData: { mimeType: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=' } }],
            },
          }],
        }),
      };
    },
  });
  const ex = h.exports;

  // 1. Safe 640x640 1:1 crop for oversized & extreme-aspect-ratio photos (low-RAM phone safety)
  for (const [w, hgt] of [[4000, 3000], [3000, 4000], [4000, 400], [400, 4000], [320, 320]]) {
    const c = ex.computeSafeSquareCrop(w, hgt, 640);
    assert.equal(c.outW, 640, `crop ${w}x${hgt} outputs 640w`);
    assert.equal(c.outH, 640, `crop ${w}x${hgt} outputs 640h`);
    assert.equal(c.sw, c.sh, `crop ${w}x${hgt} source rect is 1:1 square`);
    assert.ok(c.sx >= 0 && c.sy >= 0 && c.sx + c.sw <= w && c.sy + c.sh <= hgt, `crop ${w}x${hgt} stays in bounds`);
  }

  // 2. Legacy v2.6.x storage migration into characters["alice"]
  h.storageMap.set('alice_study_memories_v1', JSON.stringify({
    version: 1,
    enabled: true,
    items: [{ id: 'legacy_1', text: 'User loves lofi jazz', createdAt: '2026-01-01T00:00:00Z' }],
  }));
  h.storageMap.set('alice_study_session_v1', JSON.stringify({
    version: 1,
    mode: 'morning',
    outfit: 'denim',
    expression: 'happy',
    chatLog: [{ role: 'user', text: 'Morning Alice!', exprKey: null, ts: 1 }],
    chatHistory: [{ role: 'user', parts: [{ text: 'Morning Alice!' }] }],
  }));
  assert.equal(ex.restorePersistedState(), true, 'migrates legacy v2.6.x session into v2 store');
  assert.equal(ex.getActiveCharacterId(), 'alice');
  assert.equal(ex.state.memories.length, 1);
  assert.equal(ex.state.outfit, 'denim');
  assert.ok(h.storageMap.has(ex.CHARACTERS_STORAGE_KEY), 'persists migrated alice_study_characters_v2');

  // 3. Create brand-new custom character slot (simulating 1-photo upload of a clearly non-Alice person)
  const customRec = ex.createCustomCharacterSlot({
    name: 'Marcus',
    personaPrompt: 'calm robotics grad student with short curly hair and glasses',
    photoName: 'marcus_portrait.jpg',
  });
  const customId = customRec.profile.id;
  assert.notEqual(customId, 'alice', 'custom upload gets its own characterId');
  assert.equal(ex.getActiveCharacterId(), customId);

  const customRef = {
    id: `base_${customId}`,
    name: 'marcus_portrait.jpg',
    isDefault: false,
    mimeType: 'image/webp',
    base64: 'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
    dataUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
  };
  ex.state.referencePhoto = customRef;
  ex.state.refUseMode = 'ai';
  await ex.saveCharacterBasePhotoToDB(customId, customRef);

  // 4. ZERO Alice physical traits injected by buildExpressionPortraitPrompt() AND live generateExpressionPortrait()
  const FORBIDDEN_ALICE_TRAITS = /\b(alice|indonesian|jet-black|bob|bangs|eyeliner|ruby)\b|crimson\s+(?:eyes|gaze|irises)/i;
  for (const exprKey of ['warm', 'ecstasy', 'surprise', 'grief', 'anger', 'vigilance', 'submission']) {
    for (const outfitKey of ['red', 'denim']) {
      const prompt = ex.buildExpressionPortraitPrompt({
        outfitKey,
        exprKey,
        refObj: customRef,
        characterProfile: customRec.profile,
      });
      assert.ok(
        !FORBIDDEN_ALICE_TRAITS.test(prompt),
        `custom ref prompt for "${outfitKey}/${exprKey}" must inject ZERO Alice traits, got: ${prompt}`
      );
    }
  }

  // Verify live generateExpressionPortrait() outgoing fetch payload also has ZERO Alice traits
  await ex.generateExpressionPortrait('denim', 'ecstasy', { force: true, applyImmediately: false });
  assert.equal(capturedImagePayloads.length, 1, 'generateExpressionPortrait sent 1 Gemini image request');
  const sentParts = capturedImagePayloads[0].contents[0].parts;
  assert.equal(sentParts[0].inlineData.data, customRef.base64, 'attached custom photo as inline reference');
  assert.ok(
    !FORBIDDEN_ALICE_TRAITS.test(sentParts[1].text),
    `live generateExpressionPortrait() payload must contain ZERO Alice traits, got: ${sentParts[1].text}`
  );

  // Contrast: default Alice reference STILL retains Alice's identity description
  const alicePrompt = ex.buildExpressionPortraitPrompt({
    outfitKey: 'red',
    exprKey: 'warm',
    refObj: { id: 'default_alice', isDefault: true },
    characterProfile: ex.createCharacterProfile({ id: 'alice', name: 'Alice', isDefault: true }),
  });
  assert.ok(
    /Indonesian/i.test(alicePrompt) && /jet-black/i.test(alicePrompt) && /ruby-crimson/i.test(alicePrompt),
    'default Alice still preserves Alice identity traits'
  );

  // 5. Offline / no-key custom character fallback NEVER leaks Alice's portraits across all 37 moods
  for (const expr of ex.ALL_EXPRESSIONS) {
    assert.equal(ex.hasPrebuiltRedPortrait('red', expr.key), false, `custom character must block Alice prebuilt portrait for ${expr.key}`);
    const strat = ex.resolveFallbackPortraitStrategy({
      activeCharacterId: customId,
      referencePhoto: customRef,
      outfitKey: 'red',
      exprKey: expr.key,
    });
    assert.equal(strat.kind, 'uploaded_photo_fallback');
    assert.equal(strat.leaksAlice, false);
  }

  // 6. Custom character with no custom voice clips plays Alice's voice WITH warning, and custom clip clears warning
  const fallbackSlot = ex.resolveVoiceSlot('happy');
  assert.equal(fallbackSlot.sourceType, 'default');
  assert.equal(fallbackSlot.usedAliceFallback, true, 'flags Alice voice fallback for custom character without custom voices');

  const warnedLog = [];
  ex.appHooks.onAliceVoiceFallbackWarn = (cid, name) => warnedLog.push({ cid, name });
  await ex.audioEngine.playEmotionVoice('happy', { force: true }).catch(() => {});
  await ex.audioEngine.playEmotionVoice('warm', { force: true }).catch(() => {});
  assert.equal(warnedLog.length, 1, 'triggers Alice voice fallback warning once per custom character session');
  assert.equal(warnedLog[0].cid, customId);
  assert.equal(warnedLog[0].name, 'Marcus');

  await ex.saveCustomVoiceClipToDB({ key: 'happy', name: 'marcus_happy.mp3', dataUrl: 'data:audio/mpeg;base64,AAAA', updatedAt: 10 }, customId);
  const customVoiceSlot = ex.resolveVoiceSlot('happy');
  assert.equal(customVoiceSlot.sourceType, 'custom');
  assert.equal(customVoiceSlot.usedAliceFallback, false, 'custom voice clip removes Alice fallback warning');

  // 7. Chat + add memories + shift mood on Marcus, cold reload, and switch back to Alice with ZERO cross-contamination
  ex.addMemories(['User is building a 6-DOF robot arm with Marcus'], { respectToggle: false });
  ex.state.chatLog.push({ role: 'user', text: 'Hey Marcus, help me tune this PID loop', exprKey: null, ts: 20 });
  ex.state.chatHistory.push({ role: 'user', parts: [{ text: 'Hey Marcus, help me tune this PID loop' }] });
  ex.applyRoomAffectiveEvent(ex.state.affective, ex.getActiveCharacterProfile(), 'poke_rapid');
  const marcusAngerAfterPoke = ex.state.affective.ai_internal_mood.anger;
  ex.saveSessionState();

  // Simulate full page reload from persisted localStorage
  const reloaded = loadRealAppHelpers({ initialStorage: h.storageMap });
  const rex = reloaded.exports;
  assert.equal(rex.restorePersistedState(), true, 'cold reload restores v2 multi-character state');
  assert.equal(rex.getActiveCharacterId(), customId, 'cold reload stays on active custom character Marcus');
  assert.equal(rex.getActiveCharacterProfile().name, 'Marcus');
  assert.equal(rex.state.memories.length, 1);
  assert.ok(rex.state.memories[0].text.includes('6-DOF robot arm'));
  assert.ok(Math.abs(rex.state.affective.ai_internal_mood.anger - marcusAngerAfterPoke) < 0.01, 'custom character affective state survives reload');

  // Switch back to Alice -> verify ZERO contamination from Marcus
  rex.switchCharacter('alice');
  assert.equal(rex.getActiveCharacterId(), 'alice');
  assert.equal(rex.state.outfit, 'denim', 'Alice outfit untouched');
  assert.equal(rex.state.memories.length, 1, 'Alice memories untouched');
  assert.equal(rex.state.memories[0].text, 'User loves lofi jazz');
  assert.equal(rex.state.chatLog.length, 1, 'Alice chat log untouched');
  assert.equal(rex.state.chatLog[0].text, 'Morning Alice!');
  assert.ok(rex.state.affective.ai_internal_mood.anger < 0.15, 'Alice affective mood untouched by Marcus poke_rapid');

  // Backup v2 roundtrip preserves both Alice and Marcus
  const backupJson = JSON.stringify(rex.buildBackupPayload());
  const parsedBackup = JSON.parse(backupJson);
  assert.equal(parsedBackup.version, 2);
  assert.ok(parsedBackup.characters.alice && parsedBackup.characters[customId], 'v2 backup contains all character slots');
});

test('Compact backup export, text-only exclusion (no photos/keys), chatHistory rebuild, and AndroidBridge.saveBackupJson', () => {
  const h = loadRealAppHelpers({ storedKey: 'AIzaSecretShouldNeverLeak999' });
  const ex = h.exports;

  // Seed Alice + a custom character with multi-paragraph chat turns and memories
  ex.addMemories(['User studies aerospace engineering', 'User prefers warm lamp light'], { respectToggle: false });
  for (let i = 0; i < 12; i++) {
    ex.state.chatLog.push({ role: 'user', text: `Long message #${i}: `.padEnd(180, 'a'), exprKey: null, ts: 100 + i * 2 });
    ex.state.chatLog.push({ role: 'model', text: `Detailed reply #${i}: `.padEnd(220, 'b'), exprKey: 'joy', ts: 101 + i * 2 });
    ex.state.chatHistory.push({ role: 'user', parts: [{ text: `Long message #${i}: `.padEnd(180, 'a') }] });
    ex.state.chatHistory.push({ role: 'model', parts: [{ text: `Detailed reply #${i}: `.padEnd(220, 'b') }] });
  }
  const customRec = ex.createCustomCharacterSlot({ name: 'Nadia', personaPrompt: 'calm architecture tutor' });
  ex.addMemories(['Nadia helps with CAD sketches'], { respectToggle: false });
  ex.state.chatLog.push({ role: 'user', text: 'Let us review truss loads', exprKey: null, ts: 500 });
  ex.state.chatLog.push({ role: 'model', text: 'Sure, let us start with pin joints.', exprKey: 'thinking', ts: 501 });
  ex.state.chatHistory.push({ role: 'user', parts: [{ text: 'Let us review truss loads' }] });
  ex.state.chatHistory.push({ role: 'model', parts: [{ text: 'Sure, let us start with pin joints.' }] });
  ex.state.referencePhoto = { id: 'base_nadia', isDefault: false, dataUrl: 'data:image/webp;base64,HUGEBLOBDATA', base64: 'HUGEBLOBDATA' };
  ex.saveSessionState();

  // 1. Full pretty JSON vs minified compact JSON (compact is significantly smaller & excludes redundant fields)
  const fullPretty = JSON.stringify(ex.buildBackupPayload(), null, 2);
  const compact = ex.buildCompactBackupJson();
  assert.ok(compact.json.length < fullPretty.length * 0.65, `compact backup (${compact.json.length}) should be much smaller than pretty v2 (${fullPretty.length})`);
  assert.equal(compact.payload.compact, true);
  assert.equal(compact.payload.memory, undefined, 'compact backup omits redundant top-level v1 memory mirror');
  assert.equal(compact.payload.session, undefined, 'compact backup omits redundant top-level v1 session mirror');
  assert.equal(compact.payload.characters.alice.session.chatHistory, undefined, 'compact backup omits redundant chatHistory (rebuilt from chatLog)');

  // 2. Neither full nor compact backup leaks API keys or base64 image blobs
  for (const [label, str] of [['full', fullPretty], ['compact', compact.json]]) {
    assert.ok(!str.includes('AIzaSecretShouldNeverLeak999'), `${label} backup must never contain API keys`);
    assert.ok(!str.includes('HUGEBLOBDATA'), `${label} backup must never contain base64 photo blobs`);
  }

  // 3. Clipboard threshold warning triggers accurately when payload exceeds safeClipboardBytes
  const tinyThreshold = ex.buildCompactBackupJson({ safeClipboardBytes: 512 });
  assert.equal(tinyThreshold.exceededSafeClipboard, true, 'flags exceededSafeClipboard when backup surpasses safe threshold');

  // 4. Round-trip import of compact JSON into a fresh instance restores all characters, memories, affective state & rebuilds chatHistory
  const fresh = loadRealAppHelpers();
  const fex = fresh.exports;
  const imported = fex.importBackupJson(compact.json);
  assert.equal(imported.characterCount, 2, 'restores both Alice and Nadia');
  assert.equal(imported.activeCharacterId, customRec.profile.id);
  assert.equal(fex.state.memories.length, 1);
  assert.equal(fex.state.chatLog.length, 2);
  assert.equal(fex.state.chatHistory.length, 2, 'rebuilds Nadia chatHistory from chatLog');
  fex.switchCharacter('alice');
  assert.equal(fex.state.memories.length, 2);
  assert.equal(fex.state.chatLog.length, 24);
  assert.ok(fex.state.chatHistory.length >= 20, 'rebuilds Alice chatHistory from chatLog without data loss');
  assert.equal(fex.state.chatHistory[0].role, 'user', 'rebuilt chatHistory starts on a user turn');

  // 5. Native AndroidBridge.saveBackupJson exists in MainActivity.java & is wired in eventBindings.js
  const mainActivityJava = fs.readFileSync(path.join(rootDir, 'android', 'java', 'com', 'alicestudyroom', 'app', 'MainActivity.java'), 'utf8');
  assert.ok(mainActivityJava.includes('public void saveBackupJson(String jsonText, String filename)'), 'MainActivity exposes AndroidBridge.saveBackupJson');
  assert.ok(mainActivityJava.includes('MediaStore.Downloads.EXTERNAL_CONTENT_URI'), 'saveBackupJson writes via MediaStore.Downloads');
  assert.ok(fullBundledSource.includes('AndroidBridge.saveBackupJson'), 'export button calls AndroidBridge.saveBackupJson on APK');
});

test('Tolerant third-party API emotion parsing (pawan.krd), mobile chat scroll/keyboard safety & APK versionCode 16', async () => {
  let openAiCalls = 0;
  const h = loadRealAppHelpers({
    fetchImpl: async (_url, opts) => {
      openAiCalls++;
      const body = JSON.parse(opts.body);
      if (body.response_format) {
        return { ok: false, status: 422, text: async () => 'response_format unsupported' };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: 'NO WAY!! Huge congrats on passing your physics final!!' } }] }),
      };
    },
  });
  const ex = h.exports;

  // 1. normalizeExpressionCandidate no longer silently maps unknown garbage words to 'warm'
  assert.equal(ex.normalizeExpressionCandidate('totally_unknown_mood_xyz'), null, 'unknown mood word returns null so local affective fallback runs');
  assert.equal(ex.normalizeExpressionCandidate('chuckles'), 'joy');
  assert.equal(ex.normalizeExpressionCandidate('blushing'), 'love');
  assert.equal(ex.normalizeExpressionCandidate('smug'), 'contempt');

  // 2. Plain text reply with zero JSON/tags (e.g., pawan.krd) triggers v2.7.0 local affective lexicon with isFallback=false
  const plainCelebrate = ex.parseChatReply(
    'Whoa, congrats!! You totally crushed that exam and earned a huge celebration tonight!',
    'I finally passed my calculus exam!!',
    false
  );
  assert.equal(plainCelebrate.isFallback, false, 'valid online plain-text reply is NOT flagged offline fallback');
  assert.equal(plainCelebrate.inferredMoodLocally, true);
  assert.notEqual(plainCelebrate.expression, 'warm', `expected expressive mood, got ${plainCelebrate.expression}`);

  const plainTiredId = ex.parseChatReply(
    'Istirahat dulu ya malam ini, minum air hangat pelan-pelan.',
    'Aku capek banget kuliah hari ini',
    false
  );
  assert.equal(plainTiredId.isFallback, false);
  assert.notEqual(plainTiredId.expression, 'warm', `bilingual tired context should pick non-flat mood (got ${plainTiredId.expression})`);

  // 3. Malformed / markdown / labeled / trailing / unknown tags are cleanly stripped (NEVER leak raw tags in chat!)
  const mdTag = ex.parseChatReply('**[optimism]** Let us break down chapter 3 step by step!', 'Help me study', false);
  assert.equal(mdTag.expression, 'optimism');
  assert.equal(mdTag.reply, 'Let us break down chapter 3 step by step!');

  const labelTag = ex.parseChatReply('Emotion: sadness\nI am really sorry today felt so heavy.', 'I feel down', false);
  assert.equal(labelTag.expression, 'sadness');
  assert.equal(labelTag.reply, 'I am really sorry today felt so heavy.');

  const trailingTag = ex.parseChatReply('Haha okay, fair point! [joy]', 'You owe me coffee', false);
  assert.equal(trailingTag.expression, 'joy');
  assert.equal(trailingTag.reply, 'Haha okay, fair point!');

  const unknownTag = ex.parseChatReply('[quantum_hyper_vibe] Oh no, that sounds terrifying and scary!', 'I heard a ghost!', false);
  assert.equal(unknownTag.isFallback, false);
  assert.ok(!unknownTag.reply.includes('[quantum_hyper_vibe]'), 'unknown raw bracket tag must be stripped from visible chat text');
  assert.ok(['fear', 'terror', 'apprehension'].includes(unknownTag.expression), `inferred fearful mood instead of warm (got ${unknownTag.expression})`);

  const jsonUnknownExpr = ex.parseChatReply('{"expression":"weird_unlisted","reply":"Ew that sounds gross and disgusting!"}', 'pineapple on ramen', false);
  assert.equal(jsonUnknownExpr.isFallback, false);
  assert.equal(jsonUnknownExpr.expression, 'disgust', 'JSON with unknown expression falls back to local affective inference instead of warm');

  // 4. OpenAI-compatible 422 response_format fallback succeeds cleanly on second request
  const rawOpenAi = await ex.callActiveChatModel({
    sysPrompt: 'Test prompt',
    history: [{ role: 'user', parts: [{ text: 'I passed!' }] }],
    allowedExprKeys: ex.ALL_EXPRESSIONS.map((e) => e.key),
    cfg: { provider: 'openai', chatModel: 'cosmosrp', baseUrl: 'https://api.pawan.krd/v1', apiKeys: { openai: 'pk-test' }, temperature: 0.7, maxTokens: 300 },
    compactMode: false,
  });
  assert.equal(openAiCalls, 2, 'retries once without response_format on HTTP 422');
  assert.ok(rawOpenAi.includes('congrats'));

  // 5. Mobile chat scroll/clipping & keyboard layout checks
  assert.ok(publicHtml.includes('id="chat-messages"') && publicHtml.includes('flex-1 min-h-0 overflow-y-auto'), '#chat-messages includes min-h-0 flex scroll fix');
  assert.ok(publicStyleAndHtml.includes('body.kb-open:not(.landscape-side) #bottom-nav'), 'kb-open CSS tucks bottom nav cleanly while keyboard is active');
  const vendorCss = fs.readFileSync(path.join(rootDir, 'public', 'vendor', 'tailwind.css'), 'utf8');
  assert.ok(vendorCss.includes('.min-h-0{') && vendorCss.includes('.pb-4{'), 'vendor/tailwind.css includes .min-h-0 and .pb-4');

  const kbResizeLayout = ex.computePortraitChatSheetLayout({
    windowHeight: 420,
    visualViewportHeight: 420,
    visualViewportOffsetTop: 0,
    chatExpanded: true,
    inputFocused: true,
  });
  assert.equal(kbResizeLayout.keyboardOpen, true, 'detects Android adjustResize keyboard shrink');
  assert.equal(kbResizeLayout.hideBottomNav, true, 'hides bottom nav when keyboard is open');
  assert.ok(kbResizeLayout.heightPx <= kbResizeLayout.maxHeightPx && kbResizeLayout.heightPx <= 420 - 50, 'clamps chat height inside visible keyboard viewport');

  const expandedClosed = ex.computePortraitChatSheetLayout({
    windowHeight: 680,
    visualViewportHeight: 680,
    visualViewportOffsetTop: 0,
    chatExpanded: true,
    inputFocused: false,
  });
  assert.equal(expandedClosed.keyboardOpen, false);
  assert.ok(expandedClosed.heightPx <= 680 - 140, 'expanded chat leaves clean top HUD + bottom nav headroom without clipping');

  // 6. AndroidManifest.xml bumped >= versionCode 17 and build-apk.sh derives version dynamically
  const manifestXml = fs.readFileSync(path.join(rootDir, 'android', 'AndroidManifest.xml'), 'utf8');
  const buildApkSh = fs.readFileSync(path.join(rootDir, 'scripts', 'build-apk.sh'), 'utf8');
  assert.ok(Number(appVersionCode) >= 17, `AndroidManifest.xml versionCode must be >= 17 (found ${appVersionCode})`);
  assert.ok(manifestXml.includes(`android:versionName="${appVersionName}"`), 'AndroidManifest.xml versionName parses cleanly');
  assert.ok(buildApkSh.includes('--version-code "$VERSION_CODE"') && buildApkSh.includes('--version-name "$VERSION_NAME"'), 'build-apk.sh links dynamic manifest versionCode & versionName');
});

// =========================================================================
// CHECKPOINT C (ABYSSAL v3 ENGINE) EVALUATION TESTS (Tests 30-35)
// =========================================================================

test('AbyssalSurvivalController enforces 2.2 MP desktop cap, 18.5 ms 60 FPS DPR step-down, cooldown anti-ping-pong, low-RAM budget & OOM boot watchdog', () => {
  const { exports: ex, sandbox } = loadRealAppHelpers();

  assert.equal(ex.MAX_RENDER_PIXELS, 2_200_000);
  assert.equal(ex.MOBILE_MAX_RENDER_PIXELS, 1_450_000);
  assert.equal(ex.LOW_RAM_MAX_RENDER_PIXELS, 1_100_000);
  assert.equal(ex.STEP_DOWN_FRAME_MS, 18.5);
  assert.equal(ex.STEP_UP_FRAME_MS, 12.5);

  // 1. 4K/QHD HiDPI desktop viewport caps DPR so rendered pixels <= 2.2 MP
  sandbox.window.innerWidth = 2560;
  sandbox.window.innerHeight = 1440;
  sandbox.window.devicePixelRatio = 2.0;
  const ctrl = new ex.AbyssalSurvivalController({ viewportWidth: 2560, viewportHeight: 1440, adjustIntervalFrames: 20 });
  const renderedPixels = 2560 * 1440 * ctrl.currentDpr * ctrl.currentDpr;
  assert.ok(renderedPixels <= ex.MAX_RENDER_PIXELS * 1.03, `QHD 2x DPR must stay within 2.2 MP pixel cap (got ${Math.round(renderedPixels)})`);
  assert.equal(ctrl.qualityTier, 0, 'clean first boot starts at Tier 0');

  // 2. Sustained slow frames (>18.5 ms) trigger DPR step-down; cooldown blocks rapid ping-pong; sustained <12.5 ms after cooldown recovers
  sandbox.window.innerWidth = 1280;
  sandbox.window.innerHeight = 720;
  sandbox.window.devicePixelRatio = 2.0;
  ctrl.recomputeForViewport(1280, 720);
  const startDpr = ctrl.currentDpr;
  let dprEvents = [];
  ctrl.onDprChange = (d) => dprEvents.push(d);

  for (let i = 0; i < 40; i++) ctrl.tick(0.024); // 24 ms (~41 FPS)
  assert.ok(ctrl.currentDpr < startDpr, `sustained 24 ms frames must step DPR down (${startDpr} -> ${ctrl.currentDpr})`);
  assert.ok(ctrl.bootCleared, '15+ completed frames clear the OOM boot crash lock');
  const loweredDpr = ctrl.currentDpr;

  // Within the 6s stepUpCooldownMs window, fast frames must NOT ping-pong DPR right back up
  for (let i = 0; i < 120; i++) ctrl.tick(0.010); // 1.2s elapsed
  assert.equal(ctrl.currentDpr, loweredDpr, 'stepUpCooldownMs prevents rapid desktop DPR ping-pong');

  // After >6s of sustained <12.5 ms headroom, DPR recovers gently
  for (let i = 0; i < 600; i++) ctrl.tick(0.010); // +6.0s elapsed
  assert.ok(ctrl.currentDpr > loweredDpr, `sustained <12.5 ms frames after cooldown recover DPR upward (${loweredDpr} -> ${ctrl.currentDpr})`);

  // 3. Low-RAM mode tightens pixel budget & DPR immediately
  const beforeLowRamDpr = ctrl.currentDpr;
  ctrl.setLowRamMode(true, { width: 1280, height: 720 });
  assert.equal(ctrl.getActivePixelBudget(), ex.LOW_RAM_MAX_RENDER_PIXELS);
  assert.ok(ctrl.currentDpr <= Math.min(1.25, beforeLowRamDpr), 'lowRamMode caps DPR <= 1.25');

  // 4. Interrupted boot (boot lock still set) escalates qualityTier automatically on next startup
  const crashedStorage = new Map([['aliceAbyssalV3BootLock', '1'], ['aliceAbyssalV3QualityTier', '0']]);
  const { exports: ex2 } = loadRealAppHelpers({ initialStorage: crashedStorage });
  const recovered = new ex2.AbyssalSurvivalController({ viewportWidth: 1280, viewportHeight: 720 });
  assert.equal(recovered.qualityTier, 1, 'interrupted boot escalates Tier 0 -> Tier 1 automatically');
});

test('PortraitCacheManager enforces 18<->6 LRU GPU disposal, protects active crossfade textures & preserves canonical outfit keys', () => {
  const { exports: ex } = loadRealAppHelpers();

  // Canonical outfit keys strictly preserved (zero v3 Default_White leakage anywhere in src/)
  assert.deepEqual([...ex.PRODUCTION_OUTFIT_KEYS], ['red', 'cream', 'denim', 'green']);
  assert.ok(!fullBundledSource.includes('Default_White'), 'v3 prototype Default_White outfit key must never appear in production src/');

  const mgr = new ex.PortraitCacheManager({ maxVramSlots: 18, lowRamVramSlots: 6 });
  assert.equal(mgr.getCapacity(), 18);

  const makeTex = (id) => ({ id, disposed: false, dispose() { this.disposed = true; } });
  const textures = [];
  for (let i = 0; i < 22; i++) {
    const tex = makeTex(i);
    textures.push(tex);
    const key = ex.PortraitCacheManager.buildKey('alice', 'red', `expr_${i}`);
    // Protect textures[0] and textures[1] as currently-bound crossfade textures [uTexCurr, uTexPrev]
    mgr.set(key, { texture: tex, thumbUrl: `data:image/webp;base64,thumb_${i}`, aspect: 1.0 }, [textures[0], textures[1]]);
  }

  assert.equal(mgr.getVramCount(), 18, 'LRU caps resident GPU textures at 18');
  assert.equal(textures[0].disposed, false, 'protected uTexCurr texture is NEVER disposed');
  assert.equal(textures[1].disposed, false, 'protected uTexPrev texture is NEVER disposed');
  assert.equal(textures[2].disposed, true, 'oldest unprotected texture is evicted and disposed');
  assert.equal(textures[3].disposed, true, 'second oldest unprotected texture is evicted and disposed');
  assert.equal(
    mgr.getThumb(ex.PortraitCacheManager.buildKey('alice', 'red', 'expr_2')),
    'data:image/webp;base64,thumb_2',
    'lightweight WebP thumbnail remains warm even after GPU texture eviction'
  );

  // Dynamic Low-RAM mode shrinks 18 -> 6 and immediately disposes excess GPU textures
  const evicted = mgr.setLowRamMode(true, [textures[0], textures[1]]);
  assert.equal(mgr.getCapacity(), 6);
  assert.equal(mgr.getVramCount(), 6);
  assert.equal(evicted, 12, 'evicts exactly 12 textures when shrinking 18 -> 6');
  assert.equal(textures[0].disposed, false, 'protected textures survive Low-RAM shrink');

  // Disabling Low-RAM restores capacity back to 18
  mgr.setLowRamMode(false, [textures[0], textures[1]]);
  assert.equal(mgr.getCapacity(), 18);

  // expressionCache facade in statePersistence keeps characterId keys strictly isolated
  const aliceKey = ex.getCacheKey('red', 'warm', 'default', 'alice');
  const customKey = ex.getCacheKey('red', 'warm', 'photo_1', 'luna');
  assert.notEqual(aliceKey, customKey);
  ex.expressionCache.set(aliceKey, { texture: makeTex('a'), thumbUrl: 'thumb_alice', aspect: 1 });
  ex.expressionCache.set(customKey, { texture: makeTex('l'), thumbUrl: 'thumb_luna', aspect: 1 });
  assert.equal(ex.expressionCache.getThumb(aliceKey), 'thumb_alice');
  assert.equal(ex.expressionCache.getThumb(customKey), 'thumb_luna');
});

test('AbyssalFilmicComposer handles single MSAA, bypassHDR/lowRamMode VRAM disposal & WebGL1/non-HalfFloat auto-fallback', () => {
  const postSrc = stripModuleSyntax(fs.readFileSync(path.join(rootDir, 'src', 'engine', 'postProcessing.js'), 'utf8'));

  function makeComposerEnv({ isWebGL2 = true, hasHalfFloat = true, maxSamples = 4 } = {}) {
    const disposedRTs = [];
    const createdRTs = [];
    const renderTargetsSeen = [];

    const mockThree = {
      HalfFloatType: 1016,
      UnsignedByteType: 1009,
      LinearFilter: 1006,
      NoToneMapping: 0,
      ACESFilmicToneMapping: 4,
      SRGBColorSpace: 'srgb',
      LinearSRGBColorSpace: 'srgb-linear',
      Vector2: class { constructor(x = 0, y = 0) { this.x = x; this.y = y; } set(x, y) { this.x = x; this.y = y; } },
      OrthographicCamera: class {},
      PlaneGeometry: class { dispose() {} },
      ShaderMaterial: class { constructor(o) { Object.assign(this, o); } dispose() {} },
      Mesh: class { constructor(g, m) { this.geometry = g; this.material = m; } },
      Scene: class { add() {} },
      WebGLRenderTarget: class {
        constructor(w, h, opts) {
          this.width = w;
          this.height = h;
          this.options = opts;
          this.texture = { generateMipmaps: true };
          this.disposed = false;
          createdRTs.push(this);
        }
        dispose() { this.disposed = true; disposedRTs.push(this); }
      },
    };

    const renderer = {
      capabilities: { isWebGL2 },
      info: { render: { calls: 18, triangles: 4200 } },
      toneMapping: 0,
      toneMappingExposure: 1,
      outputColorSpace: 'srgb',
      getContext: () => ({
        MAX_SAMPLES: 0x8D57,
        getExtension: (name) => (hasHalfFloat && (name === 'EXT_color_buffer_float' || name === 'EXT_color_buffer_half_float') ? {} : null),
        getParameter: () => maxSamples,
      }),
      getDrawingBufferSize: (v) => { v.x = 1280; v.y = 720; return v; },
      setRenderTarget: (rt) => { renderTargetsSeen.push(rt); },
      clear: () => {},
      render: () => {},
    };

    const sandbox = { THREE: mockThree };
    vm.runInNewContext(`${postSrc}\nglobalThis.AbyssalFilmicComposer = AbyssalFilmicComposer;`, sandbox);
    return { AbyssalFilmicComposer: sandbox.AbyssalFilmicComposer, mockThree, renderer, createdRTs, disposedRTs, renderTargetsSeen };
  }

  // 1. WebGL2 + HalfFloat allocates MSAA sceneRT (4x) + 4-level Karis bloom (9 RTs total)
  const webgl2 = makeComposerEnv({ isWebGL2: true, hasHalfFloat: true, maxSamples: 4 });
  const comp = new webgl2.AbyssalFilmicComposer(webgl2.renderer, { qualityTier: 0, bypassHDR: false });
  assert.equal(comp.hdrSupported, true);
  assert.equal(comp.isBypassingHDR(), false);
  assert.equal(comp.msaaSamples, 4);
  assert.equal(comp.getStats().rtCount, 9, 'Tier 0 allocates 1 sceneRT + 4 downRT + 4 upRT');
  assert.equal(webgl2.renderer.toneMapping, webgl2.mockThree.NoToneMapping);
  assert.equal(webgl2.createdRTs[0].options.samples, 4);
  assert.equal(webgl2.createdRTs[0].options.type, webgl2.mockThree.HalfFloatType);

  comp.render({}, {});
  assert.equal(webgl2.renderTargetsSeen[webgl2.renderTargetsSeen.length - 1], null, 'HDR composite resolves to default screen framebuffer');

  // 1b. Tier 1 (mobile default) halves HDR MSAA to 2x and uses 2-level bloom (5 RTs instead of 9)
  const webgl2Mobile = makeComposerEnv({ isWebGL2: true, hasHalfFloat: true, maxSamples: 4 });
  const mobileComp = new webgl2Mobile.AbyssalFilmicComposer(webgl2Mobile.renderer, { qualityTier: 1, bypassHDR: false });
  assert.equal(mobileComp.msaaSamples, 2, 'Tier 1 mobile default uses 2x MSAA (-50% HDR FBO RAM)');
  assert.equal(mobileComp.getStats().rtCount, 5, 'Tier 1 allocates 1 sceneRT + 2 downRT + 2 upRT');

  // 2. Dynamic bypassHDR / lowRamMode immediately disposes all FBOs and switches to direct ACES+sRGB
  comp.setLowRamMode(true);
  assert.equal(comp.isBypassingHDR(), true);
  assert.equal(comp.getStats().rtCount, 0, 'all offscreen FBOs disposed in Low-RAM mode');
  assert.equal(webgl2.disposedRTs.length, 9, 'every allocated RT had .dispose() called');
  assert.equal(webgl2.renderer.toneMapping, webgl2.mockThree.ACESFilmicToneMapping);
  assert.equal(webgl2.renderer.outputColorSpace, webgl2.mockThree.SRGBColorSpace);

  // 3. WebGL1 or missing HalfFloat RT automatically falls back to bypassHDR with 0 FBOs and zero crash
  for (const cfg of [{ isWebGL2: false, hasHalfFloat: false }, { isWebGL2: true, hasHalfFloat: false }]) {
    const fallbackEnv = makeComposerEnv(cfg);
    const fbComp = new fallbackEnv.AbyssalFilmicComposer(fallbackEnv.renderer, { qualityTier: 0, bypassHDR: false });
    assert.equal(fbComp.hdrSupported, false);
    assert.equal(fbComp.autoBypassedHDR, true);
    assert.equal(fbComp.isBypassingHDR(), true, 'unsupported WebGL/HalfFloat auto-enables bypassHDR');
    assert.equal(fbComp.getStats().rtCount, 0, 'zero HDR render targets allocated on unsupported GPU');
    assert.equal(fbComp.setBypassHDR(false), true, 'cannot disable bypassHDR when GPU lacks HDR support');
    fbComp.render({}, {});
    assert.equal(fallbackEnv.renderTargetsSeen[fallbackEnv.renderTargetsSeen.length - 1], null);
  }

  // 4. Single hardware MSAA verified in studyRoomV2.js (outer antialias disabled when HDR FBO is active)
  const roomV2Src = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'studyRoomV2.js'), 'utf8');
  assert.ok(roomV2Src.includes('antialias: initialBypassHDR'), 'outer WebGLRenderer disables redundant MSAA when HDR FBO is active');
});

test('Zero-warp 2.5D portrait shader, 10/10 Window Sky shader & dual-mode (HDR & Direct) 9:16 selfie capture', () => {
  const aliceShaderSrc = fs.readFileSync(path.join(rootDir, 'src', 'shaders', 'alice25DShader.js'), 'utf8');
  const skyShaderSrc = fs.readFileSync(path.join(rootDir, 'src', 'shaders', 'windowSkyShader.js'), 'utf8');

  // 1. Zero-warp 2.5D portrait shader contracts
  for (const sym of ['uTexCurr', 'uTexPrev', 'uMix', 'uBreathPhase', 'uBreathAmp', 'uDirectOutput', 'uExposure']) {
    assert.ok(aliceShaderSrc.includes(sym), `alice25DShader must expose ${sym}`);
  }
  assert.ok(!/Neural Relief|uRelief|depthWarp/i.test(aliceShaderSrc), 'alice25DShader must NOT contain synthetic vertex depth warping');
  assert.ok(aliceShaderSrc.includes('aspect > 0.9 ? 0.72 : 1.0'), 'preserves gentle curvature depth factor for 1:1 shoulder-locked portraits');

  // 2. 10/10 Window Sky + Rain-on-Glass shader contracts
  for (const sym of ['uTime', 'uModeWeights', 'uLampStrength', 'uRainStrength', 'uDirectOutput', 'uExposure', 'rainLayer']) {
    assert.ok(skyShaderSrc.includes(sym), `windowSkyShader must expose ${sym}`);
  }

  // 3. Test capture916SelfieFromComposer directly in BOTH Filmic HDR (bypassHDR: false) AND Fast Direct/Low-RAM (bypassHDR: true)
  const roomV2Raw = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'studyRoomV2.js'), 'utf8');
  assert.ok(roomV2Raw.includes('capture916SelfieFromComposer'), 'studyRoomV2.js re-exports capture916SelfieFromComposer');
  const postProcRaw = fs.readFileSync(path.join(rootDir, 'src', 'engine', 'postProcessing.js'), 'utf8');
  const fnStart = postProcRaw.indexOf('export function capture916SelfieFromComposer(');
  assert.ok(fnStart >= 0, 'capture916SelfieFromComposer helper must exist in postProcessing.js');
  const fnSrc = postProcRaw.slice(fnStart).replace(/^export /, '');

  const drawnFrames = [];
  const captureSandbox = {
    window: { innerWidth: 1280, innerHeight: 720 },
    document: {
      createElement: () => {
        const c = {
          width: 0,
          height: 0,
          pixelsDrawn: false,
          getContext: () => ({
            drawImage(src, cx, cy, cw, ch, dx, dy, dw, dh) {
              c.pixelsDrawn = Boolean(src && src.hasRenderedPixels && cw > 0 && ch > 0 && dw === 1080 && dh === 1920);
              drawnFrames.push({ cx, cy, cw, ch, dw, dh, hasPixels: src.hasRenderedPixels, target: src.lastRenderTarget });
            },
            createRadialGradient: () => ({ addColorStop() {} }),
            fillRect() {},
            fillStyle: '',
          }),
          toDataURL: (mime) => (c.pixelsDrawn ? `data:${mime};base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB` : ''),
        };
        return c;
      },
    },
  };
  vm.runInNewContext(`${fnSrc}\nglobalThis.capture916SelfieFromComposer = capture916SelfieFromComposer;`, captureSandbox);

  for (const { label, bypassHDR, lowRamMode } of [
    { label: 'Filmic HDR (bypassHDR: false)', bypassHDR: false, lowRamMode: false },
    { label: 'Fast Direct / Low-RAM (bypassHDR: true)', bypassHDR: true, lowRamMode: true },
  ]) {
    let curDpr = 1.0;
    let composerSizes = [];
    let syncedDirectCount = 0;
    let renderCalls = 0;
    const domElement = { width: 1280, height: 720, hasRenderedPixels: false, lastRenderTarget: 'unset' };
    const mockRenderer = {
      domElement,
      getPixelRatio: () => curDpr,
      setPixelRatio: (d) => { curDpr = d; },
      setSize: (w, h) => { domElement.width = Math.round(w * curDpr); domElement.height = Math.round(h * curDpr); },
    };
    const mockComposer = {
      isBypassingHDR: () => bypassHDR,
      setSize: (w, h) => composerSizes.push([Math.round(w), Math.round(h)]),
      render: () => {
        renderCalls++;
        // Both Filmic HDR composite and Direct bypass render into default framebuffer (null)
        domElement.lastRenderTarget = null;
        domElement.hasRenderedPixels = true;
      },
    };

    const dataUrl = captureSandbox.capture916SelfieFromComposer({
      renderer: mockRenderer,
      composer: mockComposer,
      scene: {},
      camera: {},
      syncDirectOutput: () => { syncedDirectCount++; },
      lowRamMode,
      width: 1280,
      height: 720,
    });

    assert.match(dataUrl, /^data:image\/png;base64,/, `${label}: must return non-blank PNG data URL`);
    assert.equal(renderCalls, 1, `${label}: renders composer synchronously before reading canvas`);
    assert.equal(syncedDirectCount, 1, `${label}: syncs uDirectOutput/uExposure before capture`);
    assert.equal(curDpr, 1.0, `${label}: restores original DPR cleanly after capture`);
    if (lowRamMode) {
      assert.equal(composerSizes.length, 0, `${label}: low-RAM capture avoids extra FBO reallocation spike`);
    } else {
      assert.equal(composerSizes.length, 2, `${label}: HDR capture upgrades then restores composer FBO size`);
    }
  }
  assert.equal(drawnFrames.length, 2);
  assert.ok(drawnFrames.every((f) => f.dw === 1080 && f.dh === 1920 && f.hasPixels && f.target === null), 'both HDR and Direct selfies draw rendered screen pixels into 1080x1920 9:16 canvas');
});

test('AbyssalLoFiAudioEngine uses cozy 0.7-1.0s dorm reverb, 5-8% voice wet, decoupled Rain vs Music buses, ducking & affective modulation', async () => {
  const { exports: ex, sandbox } = loadRealAppHelpers();

  const connections = [];
  const gainsCreated = [];
  let convolverCreated = false;
  let compressorCreated = false;

  class RichMockAudioContext {
    constructor() {
      this.currentTime = 1.0;
      this.sampleRate = 8000;
      this.state = 'running';
      this.destination = { kind: 'destination' };
    }
    createDynamicsCompressor() {
      compressorCreated = true;
      return {
        kind: 'compressor',
        threshold: { value: 0 }, knee: { value: 0 }, ratio: { value: 0 }, attack: { value: 0 }, release: { value: 0 },
        connect(dst) { connections.push(['compressor', dst.kind || 'node']); },
      };
    }
    createConvolver() {
      convolverCreated = true;
      return {
        kind: 'convolver',
        buffer: null,
        connect(dst) { connections.push(['convolver', dst.kind || 'node']); },
      };
    }
    createStereoPanner() {
      return {
        kind: 'panner',
        pan: { value: 0, setTargetAtTime(v) { this.value = v; } },
        connect(dst) { connections.push(['panner', dst.kind || 'node']); },
      };
    }
    createGain() {
      const g = {
        kind: 'gain',
        gain: {
          value: 1.0,
          cancelScheduledValues() {},
          setValueAtTime(v) { this.value = v; },
          setTargetAtTime(v) { this.value = v; },
          linearRampToValueAtTime(v) { this.value = v; },
          exponentialRampToValueAtTime(v) { this.value = v; },
        },
        connect(dst) { connections.push([`gain(${g.gain.value})`, dst.kind || 'node']); },
        disconnect() {},
      };
      gainsCreated.push(g);
      return g;
    }
    createBuffer(ch, len) {
      const channels = Array.from({ length: ch }, () => new Float32Array(len));
      return { numberOfChannels: ch, length: len, duration: len / this.sampleRate, getChannelData: (i) => channels[i] };
    }
    createBufferSource() {
      return {
        kind: 'bufsrc',
        loop: false,
        buffer: null,
        playbackRate: { value: 1 },
        connect(dst) { connections.push(['bufsrc', dst.kind || 'node']); },
        disconnect() {},
        start() {},
        stop() {},
      };
    }
    createBiquadFilter() {
      return {
        kind: 'biquad',
        type: '',
        frequency: { value: 0, setValueAtTime(v) { this.value = v; }, setTargetAtTime(v) { this.value = v; }, exponentialRampToValueAtTime() {} },
        Q: { value: 0 },
        connect(dst) { connections.push(['biquad', dst.kind || 'node']); },
      };
    }
    createOscillator() {
      return {
        kind: 'osc',
        type: '',
        frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        detune: { value: 0 },
        connect() {},
        disconnect() {},
        start() {},
        stop() {},
      };
    }
    async decodeAudioData() {
      return this.createBuffer(1, 8000);
    }
    async suspend() { this.state = 'suspended'; }
    async resume() { this.state = 'running'; }
  }

  sandbox.window.AudioContext = RichMockAudioContext;
  const audio = new ex.MobileCozyAudio();

  // 1. Cozy dorm room reverb tail (0.7-1.0s) & intimate 5-8% voice wet blend
  assert.ok(audio.reverbSeconds >= 0.7 && audio.reverbSeconds <= 1.0, `expected cozy dorm reverbSeconds in 0.7..1.0s, got ${audio.reverbSeconds}`);
  assert.ok(audio.defaultVoiceReverbWet >= 0.05 && audio.defaultVoiceReverbWet <= 0.08, `expected voice reverb wet in 0.05..0.08, got ${audio.defaultVoiceReverbWet}`);

  // 2. Decoupled Rain plays cleanly even when Lo-Fi Music is OFF, with 380-450 Hz highpass & balanced gain!
  audio.setAtmosphere('morning');
  audio.setRainMode('on', { syncAudio: true, allowUnlock: true });
  assert.equal(audio.rainPlaying, true, 'rain audio starts independently with music OFF');
  assert.equal(audio.playing, false, 'Lo-Fi music stays OFF when only Rain is turned ON');
  assert.equal(compressorCreated, true, 'creates shared master DynamicsCompressor');
  assert.equal(convolverCreated, true, 'creates cozy stereo ConvolverNode');
  assert.equal(audio.convolver.buffer.numberOfChannels, 2, 'reverb impulse is stereo');
  assert.ok(audio.convolver.buffer.duration >= 0.7 && audio.convolver.buffer.duration <= 1.0, 'convolver IR matches 0.7-1.0s cozy dorm tail');
  assert.ok(audio.reverbLp.frequency.value <= 2500, 'reverb LP filter warms high frequencies like a cozy bedroom');
  assert.equal(audio.rainHpFilter?.type, 'highpass', 'rain bed inserts dedicated high-pass filter');
  assert.ok(
    audio.rainHpFilter?.frequency?.value >= 380 && audio.rainHpFilter?.frequency?.value <= 450,
    `rain high-pass sits in 380-450 Hz (got ${audio.rainHpFilter?.frequency?.value})`,
  );
  assert.ok(
    audio.rainGain.gain.value >= 0.085 && audio.rainGain.gain.value <= 0.125,
    `rainMode=on scales gain to ~60-70% of old 0.165 ceiling (got ${audio.rainGain.gain.value})`,
  );

  // 3. Lo-Fi Music starts & stops cleanly without killing forced-ON Rain; Rain OFF stops Rain without killing Music
  audio.startAmbient();
  assert.equal(audio.playing, true);
  assert.equal(audio.rainPlaying, true);
  audio.setRainMode('off', { syncAudio: true });
  assert.equal(audio.rainPlaying, false, 'rainMode=off stops rain bus independently');
  assert.equal(audio.playing, true, 'Lo-Fi music keeps playing when rain is turned OFF');
  audio.setRainMode('on', { syncAudio: true, allowUnlock: true });
  assert.equal(audio.rainPlaying, true);
  audio.stopAmbient();
  assert.equal(audio.playing, false, 'stopping music pauses only Lo-Fi music');
  assert.equal(audio.rainPlaying, true, 'forced-ON rain keeps playing after Lo-Fi music pauses');
  audio.startAmbient();
  audio.setRainMode('auto', { syncAudio: true });

  // 4. Affective state modulates Rhodes filter warmth & pacing while keeping voice reverb within 5-8%
  const happyProf = audio.setAffectiveState({
    ai_internal_mood: { joy: 0.9, trust: 0.7, sadness: 0.0, anger: 0.0, fear: 0.0, anticipation: 0.6 },
    user_perception: { valence: 0.8, arousal: 0.7, control: 0.5 },
  });
  const sadProf = audio.setAffectiveState({
    ai_internal_mood: { joy: 0.05, trust: 0.4, sadness: 0.85, anger: 0.0, fear: 0.1, anticipation: 0.05 },
    user_perception: { valence: -0.7, arousal: -0.4, control: -0.3 },
  });
  assert.ok(happyProf.lpScale > sadProf.lpScale, 'joyful mood opens Rhodes filter warmer/brighter than sad mood');
  assert.ok(happyProf.tempoMs < sadProf.tempoMs, 'high-arousal joyful mood plays slightly brisker than melancholic mood');
  assert.ok(happyProf.voiceReverbWet >= 0.05 && happyProf.voiceReverbWet <= 0.08);
  assert.ok(sadProf.voiceReverbWet >= 0.05 && sadProf.voiceReverbWet <= 0.08);

  // 5. Voice source layering routes dry -> compressor & wet (5-8%) -> convolver + ducks ambient bed
  const voiceSrc = audio.ctx.createBufferSource();
  const link = audio.connectVoiceSource(voiceSrc, { dryGain: 0.85, autoDuck: true });
  assert.ok(link.wetNode.gain.value >= 0.05 && link.wetNode.gain.value <= 0.08, 'voice wet send stays in 5-8%');
  assert.ok(audio.duckGain.gain.value < 0.4, `ambient bed ducks while voice plays (got ${audio.duckGain.gain.value})`);
  link.disconnect();
  assert.equal(audio.duckGain.gain.value, 1.0, 'ambient bed restores cleanly after voice ends');

  // 6. Tactile prop foley triggers cleanly
  audio.playLampSwitch(true);
  audio.playMugClink();
  audio.playClockChime();
  audio.stopAmbient({ stopRain: true });
  if (audio.stopTimer) clearTimeout(audio.stopTimer);
  if (audio.rainStopTimer) clearTimeout(audio.rainStopTimer);
});

function walkSrcJsModules(dirAbs, baseDir = rootDir) {
  const out = [];
  for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    const abs = path.join(dirAbs, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkSrcJsModules(abs, baseDir));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      out.push(path.relative(baseDir, abs).split(path.sep).join('/'));
    }
  }
  return out.sort();
}

const ALL_SRC_JS_MODULES = walkSrcJsModules(path.join(rootDir, 'src'), rootDir);

test('Milestone 6a (v2.11.0-beta / vc49): version sync, Milestones 1-8 docs & recursive <1,090-line acyclic module headroom (always-on)', () => {
  // 1. Exact versioned artifact names & package.json / AndroidManifest.xml sync
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '2.11.0-beta');
  assert.equal(path.basename(distHtmlPath), 'alice_study_room_v2.11.0-beta.html');
  assert.equal(path.basename(distApkPath), 'AliceStudyRoom-v2.11.0-beta-vc49.apk');

  // 2. Room, Top HUD, Drag Chat & Telemetry IDs present + public/index.html stays < 850 lines
  const htmlLines = publicHtml.split('\n').length;
  assert.ok(htmlLines < 850, `public/index.html must stay < 850 lines (got ${htmlLines})`);
  assert.ok(publicHtml.includes('href="./styles/app.css"'), 'public/index.html links extracted public/styles/app.css');
  for (const id of ['room-toggle-rain', 'btn-top-settings', 'chat-drag-handle', 'face-drag-handle', 'room-drag-handle', 'telemetry-hud', 'tele-res']) {
    assert.ok(publicHtml.includes(`id="${id}"`), `public/index.html missing #${id}`);
  }
  for (const removedId of ['chat-detent-label', 'btn-open-ai-chat', 'slider-voice-vol', 'btn-room-open-av', 'btn-open-memory', 'btn-open-ai-settings', 'btn-top-selfie']) {
    assert.ok(!publicHtml.includes(`id="${removedId}"`), `public/index.html must not contain removed #${removedId}`);
  }
  assert.ok(publicHtml.includes('>Character<'), 'bottom nav and Character sheet title updated cleanly');

  // 3. Permanent recursive src/**/*.js walk: every module < 1,090 lines, strictly acyclic, and new src/study/* included
  assert.ok(ALL_SRC_JS_MODULES.length >= 57, `expected >= 57 ES modules across src/ (got ${ALL_SRC_JS_MODULES.length})`);
  for (const requiredStudyMod of [
    'src/study/pomodoroEngine.js',
    'src/study/moodLogStore.js',
    'src/study/guidedCheckInEngine.js',
    'src/ui/studyDeskUI.js',
  ]) {
    assert.ok(ALL_SRC_JS_MODULES.includes(requiredStudyMod), `missing required Milestone 6a module: ${requiredStudyMod}`);
  }
  for (const rel of ALL_SRC_JS_MODULES) {
    const absPath = path.join(rootDir, rel);
    const modLines = fs.readFileSync(absPath, 'utf8').split('\n').length;
    assert.ok(modLines < 1090, `${rel} must stay < 1,090 lines (got ${modLines})`);
  }
  const graph = collectModuleGraph(path.join(rootDir, 'src', 'main.js'), rootDir);
  assert.equal(graph.order.length, ALL_SRC_JS_MODULES.length, `all ${ALL_SRC_JS_MODULES.length} src/**/*.js modules are reachable in the acyclic DAG (got ${graph.order.length})`);

  // Frozen Milestone 6a file caps (0 net growth)
  const countLines = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8').trimEnd().split('\n').length;
  assert.ok(countLines('src/audio/abyssalLoFiAudio.js') <= 1063, 'abyssalLoFiAudio.js stays <= 1,063 lines');
  assert.ok(countLines('src/ui/modalsAndChatUI.js') <= 1057, 'modalsAndChatUI.js stays <= 1,057 lines');
  assert.ok(countLines('src/scene/studyRoomArchitecture.js') <= 1053, 'studyRoomArchitecture.js stays <= 1,053 lines');
  assert.ok(countLines('src/character/portraitController.js') <= 1042, 'portraitController.js stays <= 1,042 lines');
  assert.ok(countLines('src/affective/chatMoodEngine.js') <= 654, 'chatMoodEngine.js stays <= 654 lines');
  assert.ok(countLines('src/ui/settingsAndBackupBindings.js') < 700, 'settingsAndBackupBindings.js stays < 700 lines');

  // 4. CONTEXT.md & BACKLOG.md are harmonized to Milestones 1-8 + Idea Pool with Pre-Milestone Review gates on M4-M8
  const contextDoc = fs.readFileSync(path.join(rootDir, 'CONTEXT.md'), 'utf8');
  const backlogDoc = fs.readFileSync(path.join(rootDir, 'BACKLOG.md'), 'utf8');
  assert.ok(backlogDoc.includes('Auto / Lite / Balanced / Ultra'), 'BACKLOG.md tracks future Graphics Quality preset unification');
  assert.ok(backlogDoc.includes('## Idea Pool'), 'BACKLOG.md contains unassigned ## Idea Pool section');
  assert.ok(backlogDoc.includes('outfits[]'), 'BACKLOG.md documents outfits[] schema dependency');
  assert.ok(backlogDoc.includes('Golden Hour') && backlogDoc.includes('Sim Mode'), 'BACKLOG.md includes new Idea Pool entries');
  for (let m = 1; m <= 8; m++) {
    assert.ok(contextDoc.includes(`Milestone ${m}`), `CONTEXT.md must list Milestone ${m}`);
    assert.ok(backlogDoc.includes(`## Milestone ${m}`), `BACKLOG.md must list Milestone ${m}`);
  }
  assert.ok(/Pre-Milestone Review Required/i.test(backlogDoc), 'BACKLOG.md flags Milestones 4-8 for Pre-Milestone Review');
});

test('Milestone 6a (v2.11.0-beta / vc49): versioned single-file HTML & signed APK bundle parity (all src/**/*.js)', (t) => {
  const distHtml = readDistHtmlIfBuilt(t);
  if (!distHtml) return;
  assert.ok(distHtml.includes('<style id="app-styles">'), 'dist single-file HTML inlines public/styles/app.css');

  const apkBytes = readDistApkIfBuilt(t);
  if (!apkBytes) return;
  const apkAscii = apkBytes.toString('latin1');
  assert.ok(apkAscii.includes('assets/www/styles/app.css'), 'APK bundles assets/www/styles/app.css');
  for (const rel of ALL_SRC_JS_MODULES) {
    assert.ok(distHtml.includes(`// --- Module: ${rel} ---`), `single-file HTML missing bundled module ${rel}`);
    assert.ok(apkAscii.includes(`assets/www/${rel}`), `APK missing module assets/www/${rel}`);
  }
});

test('Stabilization Pass v2.8.0-beta.2: mobile RAM budgets, WebGL2 LinearFilter, atomic initTexture swap, alpha hitbox pass-through & room polish', () => {
  const { exports: ex } = loadRealAppHelpers();

  // 1. Mobile RAM budgets: 10-slot mobile LRU, 1.45 MP mobile cap, 1.1 MP Low-RAM cap, Tier 1 2x MSAA
  assert.equal(ex.MOBILE_VRAM_CACHE_CAPACITY, 10, 'mobile default portrait LRU is 10 slots');
  assert.equal(ex.MOBILE_MAX_RENDER_PIXELS, 1_450_000, 'mobile render pixel budget is 1.45 MP');
  assert.equal(ex.LOW_RAM_MAX_RENDER_PIXELS, 1_100_000, 'low-RAM render pixel budget is 1.1 MP');

  const mobileCtrl = new ex.AbyssalSurvivalController({
    isMobile: true,
    viewportWidth: 412,
    viewportHeight: 915,
    maxDprCap: 1.5,
  });
  assert.equal(mobileCtrl.qualityTier, 1, 'mobile starts directly on Tier 1 (2x MSAA + 2-level bloom)');
  assert.equal(mobileCtrl.getActivePixelBudget(), ex.MOBILE_MAX_RENDER_PIXELS);
  assert.ok(mobileCtrl.currentDpr <= 1.5, 'mobile DPR cap stays <= 1.5');

  // PortraitCacheManager releases Canvas2D backing stores on eviction
  const fakeCanvas = { width: 640, height: 640, getContext: () => ({}) };
  const evictedTex = { image: fakeCanvas, disposed: false, dispose() { this.disposed = true; } };
  const keepTex = { image: { width: 640, height: 640, getContext: () => ({}) }, disposed: false, dispose() { this.disposed = true; } };
  const mobileMgr = new ex.PortraitCacheManager({ maxVramSlots: ex.MOBILE_VRAM_CACHE_CAPACITY, lowRamVramSlots: 6 });
  mobileMgr.setDefaultCapacity(2);
  mobileMgr.set('k1', { texture: evictedTex });
  mobileMgr.set('k2', { texture: keepTex });
  mobileMgr.set('k3', { texture: { disposed: false, dispose() { this.disposed = true; } } }, [keepTex]);
  assert.equal(evictedTex.disposed, true);
  assert.equal(fakeCanvas.width, 0, 'evicted CanvasTexture zeroes backing canvas width to free mobile Skia RAM');
  assert.equal(fakeCanvas.height, 0, 'evicted CanvasTexture zeroes backing canvas height to free mobile Skia RAM');

  // 2. Strict WebGL2 portrait texture completeness: generateMipmaps = false MUST set minFilter & magFilter = THREE.LinearFilter
  const pipelineSrc = fs.readFileSync(path.join(rootDir, 'src', 'character', 'portraitPipeline.js'), 'utf8');
  assert.ok(pipelineSrc.includes('tex.generateMipmaps = false;'), 'portraits disable mipmaps (-33% VRAM)');
  assert.ok(pipelineSrc.includes('tex.minFilter = THREE.LinearFilter;'), 'portraits explicitly set minFilter = THREE.LinearFilter for strict WebGL2 drivers');
  assert.ok(pipelineSrc.includes('tex.magFilter = THREE.LinearFilter;'), 'portraits explicitly set magFilter = THREE.LinearFilter');
  assert.ok(pipelineSrc.includes('buildPortraitAlphaMask(canvas, 64)'), 'portraits build compact 64x64 alpha hit mask');

  // 3. Atomic portrait swap (initTexture before swap, ZERO shadow re-bake, aspect-change-only geometry rebuild)
  const roomV2Src = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'studyRoomV2.js'), 'utf8');
  const swapStart = roomV2Src.indexOf('export function applyPortraitTextureToBillboard(');
  const swapEnd = roomV2Src.indexOf('\nexport function getActivePortraitTexture(');
  assert.ok(swapStart >= 0 && swapEnd > swapStart, 'applyPortraitTextureToBillboard exists');
  const swapBody = roomV2Src.slice(swapStart, swapEnd);
  assert.ok(swapBody.includes('renderer.initTexture(tex)'), 'pre-uploads portrait texture via renderer.initTexture(tex) before swap');
  assert.ok(swapBody.indexOf('renderer.initTexture(tex)') < swapBody.indexOf('uTexCurr.value = tex'), 'initTexture runs BEFORE assigning uTexCurr');
  assert.ok(!swapBody.includes('_bakeStaticShadows') && !swapBody.includes('updateAliceRelighting'), 'portrait swap NEVER triggers shadow-map re-bake');
  assert.ok(swapBody.includes('Math.abs(nextAspect - prevAspect) > 0.005'), 'skips redundant geometry rebuild on identical 1:1 aspect');
  assert.ok(roomV2Src.includes("registerInteractable(alicePortraitMesh, 'alice')"), 'registers ONLY alicePortraitMesh (excluding halo sprite) for raycast');

  // 4. Execute real alpha-aware resolveInteractableHit(): transparent Alice margin passes through to props behind her!
  const resStart = roomV2Src.indexOf('export function resolveInteractableHit(');
  const resEnd = roomV2Src.indexOf('\nexport function getProtectedPortraitTextures(');
  assert.ok(resStart >= 0 && resEnd > resStart);
  const resFnSrc = roomV2Src.slice(resStart, resEnd).replace(/^export /, '');
  const hitSandbox = { getActivePortraitTexture: () => null };
  vm.runInNewContext(`${resFnSrc}\nglobalThis.resolveInteractableHit = resolveInteractableHit;`, hitSandbox);

  const maskData = new Uint8Array(64 * 64);
  for (let y = 12; y < 60; y++) {
    for (let x = 20; x < 44; x++) {
      maskData[y * 64 + x] = 255; // Opaque central silhouette; left/right/top margins are alpha=0
    }
  }
  const activeTex = { userData: { alphaMask: { width: 64, height: 64, data: maskData } } };
  const aliceMarginHit = { object: { userData: { interactableId: 'alice' } }, uv: { x: 0.08, y: 0.50 } };
  const aliceCenterHit = { object: { userData: { interactableId: 'alice' } }, uv: { x: 0.50, y: 0.50 } };
  const lampHit = { object: { userData: { interactableId: 'lamp' } } };
  const laptopHit = { object: { userData: { interactableId: 'laptop' } } };

  assert.equal(
    hitSandbox.resolveInteractableHit([aliceMarginHit, lampHit], activeTex, 0.2),
    'lamp',
    'tapping transparent margin of Alice cutout passes straight through to desk lamp behind her'
  );
  assert.equal(
    hitSandbox.resolveInteractableHit([aliceCenterHit, laptopHit], activeTex, 0.2),
    'alice',
    'tapping opaque Alice silhouette hits Alice directly'
  );
  assert.equal(
    hitSandbox.resolveInteractableHit([aliceMarginHit], activeTex, 0.2),
    null,
    'tapping transparent Alice margin with nothing behind returns null'
  );

  // 5. Curtain clearance, inward desk lamp alignment, subtle mug steam & overcast rainy weather shader
  const archSrc = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'studyRoomArchitecture.js'), 'utf8');
  const steamSrc = fs.readFileSync(path.join(rootDir, 'src', 'shaders', 'atmosphereShaders.js'), 'utf8');
  const skySrc = fs.readFileSync(path.join(rootDir, 'src', 'shaders', 'windowSkyShader.js'), 'utf8');
  const eventsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'eventBindings.js'), 'utf8');

  assert.ok(archSrc.includes('drape.position.set(cx, -0.05, 0.185)'), 'curtains placed forward at z=+0.185 clear of +0.16 windowsill');
  assert.ok(archSrc.includes('lamp.rotation.y = -0.48'), 'desk lamp angled inward toward the study desk');
  assert.ok(archSrc.includes('shadeOuter.castShadow = false'), 'lamp shade does not self-shadow the desk spotlight');
  assert.ok(steamSrc.includes('const idleCount = 10;') && steamSrc.includes('new THREE.Sprite(') && steamSrc.includes('slot.maxOpacity = 0.11;'), 'idle mug steam uses pre-allocated zero-GC soft Sprite wisps');
  assert.ok(skySrc.includes('mornRainSky') && skySrc.includes('wkRainSky') && roomV2Src.includes('rainSunDim'), 'rainy weather casts cohesive overcast sky and dims direct sun');
  assert.ok(eventsSrc.includes('outfitSwitchSeq') && eventsSrc.includes('resolveInteractableHit('), 'eventBindings wires cancellable outfit switching & alpha-aware hitbox');
});

test('Stabilization Pass v2.8.0-beta.3: desktop Canvas stability, calendar ghost-click guard, rain high-pass balance, rim-safe steam puff & night/day rain streaks', () => {
  // 1. Desktop Gemini Canvas black-frame blink prevention:
  //    a) embeddedDesktopIframe caps Tier 0 MSAA at 2x while preserving 4-level bloom, and setSize skips no-op reallocation
  const postSrc = stripModuleSyntax(fs.readFileSync(path.join(rootDir, 'src', 'engine', 'postProcessing.js'), 'utf8'));
  const rtCalls = { created: 0, disposed: 0 };
  const mockThree = {
    HalfFloatType: 1016,
    UnsignedByteType: 1009,
    LinearFilter: 1006,
    NoToneMapping: 0,
    ACESFilmicToneMapping: 4,
    SRGBColorSpace: 'srgb',
    LinearSRGBColorSpace: 'srgb-linear',
    Vector2: class { constructor(x = 0, y = 0) { this.x = x; this.y = y; } set(x, y) { this.x = x; this.y = y; } },
    OrthographicCamera: class {},
    PlaneGeometry: class { dispose() {} },
    ShaderMaterial: class { constructor(o) { Object.assign(this, o); } dispose() {} },
    Mesh: class { constructor(g, m) { this.geometry = g; this.material = m; } },
    Scene: class { add() {} },
    WebGLRenderTarget: class {
      constructor(w, h, opts) { this.width = w; this.height = h; this.options = opts; this.texture = { generateMipmaps: true }; rtCalls.created++; }
      dispose() { rtCalls.disposed++; }
    },
  };
  const postSandbox = { THREE: mockThree };
  vm.runInNewContext(`${postSrc}\nglobalThis.AbyssalFilmicComposer = AbyssalFilmicComposer;`, postSandbox);
  const iframeRenderer = {
    capabilities: { isWebGL2: true },
    getContext: () => ({ MAX_SAMPLES: 0x8D57, getExtension: () => ({}), getParameter: () => 4 }),
    getDrawingBufferSize: (v) => { v.x = 1280; v.y = 720; return v; },
    setRenderTarget() {},
    render() {},
  };
  const iframeComp = new postSandbox.AbyssalFilmicComposer(iframeRenderer, {
    qualityTier: 0,
    bypassHDR: false,
    embeddedDesktopIframe: true,
  });
  assert.equal(iframeComp.msaaSamples, 2, 'desktop embedded iframe caps Tier 0 MSAA to 2x to prevent WebGL2 blit flicker');
  assert.equal(iframeComp.getStats().rtCount, 9, 'keeps full 4-level Karis bloom on desktop');
  const createdBeforeNoop = rtCalls.created;
  assert.equal(iframeComp.setSize(1280, 720), false, 'setSize() skips redundant FBO reallocation when dimensions match');
  assert.equal(rtCalls.created, createdBeforeNoop, 'zero extra RTs allocated on matching dimensions');

  //    b) studyRoomV2 applies queued DPR changes BEFORE composer.render() (never wiping post-render buffer)
  const roomV2Src = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'studyRoomV2.js'), 'utf8');
  assert.ok(roomV2Src.includes('pendingDprResize = nextDpr'), 'onDprChange queues resize instead of wiping buffer after render');
  const queueIdx = roomV2Src.indexOf('if (pendingDprResize !== null)');
  const renderIdx = roomV2Src.indexOf('composer.render(scene, camera);', queueIdx);
  assert.ok(queueIdx > 0 && renderIdx > queueIdx, 'pending DPR resize flushes strictly BEFORE composer.render()');

  // 2. Mobile Calendar ghost-click protection: Monday auto-trigger is blocked during 450ms open guard, allowed afterward
  const catalogSrc = stripModuleSyntax(fs.readFileSync(path.join(rootDir, 'src', 'character', 'aliceCatalog.js'), 'utf8'));
  const overlaysRaw = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'toastAndOverlaysUI.js'), 'utf8');
  const guardSliceStart = overlaysRaw.indexOf('export function armModalGhostClickGuard(');
  assert.ok(guardSliceStart >= 0, 'armModalGhostClickGuard must exist in toastAndOverlaysUI.js');
  const roomUiRaw = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'roomAndStudioUI.js'), 'utf8');
  const schedStart = roomUiRaw.indexOf('export function openScheduleModal(');
  assert.ok(schedStart >= 0, 'openScheduleModal must exist in roomAndStudioUI.js');
  const guardSliceSrc = stripModuleSyntax(`${overlaysRaw.slice(guardSliceStart)}\n${roomUiRaw.slice(schedStart)}`);

  let fakeNowMs = 1000;
  let appliedDay = null;
  let modalHidden = true;
  const createdButtons = [];
  const makeClassList = (onToggle) => ({
    tokens: new Set(['hidden']),
    add(cls) { this.tokens.add(cls); onToggle?.(cls, true); },
    remove(cls) { this.tokens.delete(cls); onToggle?.(cls, false); },
    toggle() {},
    contains(cls) { return this.tokens.has(cls); },
  });
  const schedModalEl = { classList: makeClassList((cls, added) => { if (cls === 'hidden') modalHidden = added; }) };
  const schedWrapEl = {
    innerHTML: '',
    appendChild(btn) { createdButtons.push(btn); },
  };
  const uiSandbox = {
    performance: { now: () => fakeNowMs },
    state: { uiCooldownUntil: 0, modalGhostGuardUntil: 0, lastAutoSlotId: '' },
    mountSecondaryModals: () => false,
    document: {
      getElementById: (id) => (id === 'schedule-modal' ? schedModalEl : id === 'schedule-content' ? schedWrapEl : null),
      querySelectorAll: () => [],
      createElement: () => ({
        type: 'button',
        className: '',
        innerHTML: '',
        listeners: {},
        addEventListener(ev, fn) { this.listeners[ev] = fn; },
        click() {
          this.listeners.click?.({ preventDefault() {}, stopPropagation() {} });
        },
      }),
    },
    getCurrentScheduleSlot: () => ({ tab: 'evening', dayIdx: 1 }),
    getActiveCharacterProfile: () => ({ id: 'alice', name: 'Alice' }),
    updateClockUI: () => {},
    applyScheduleItem: (item) => { appliedDay = item.day; },
    getScheduleItemForDate: () => ({ slotId: 'evening:1' }),
    showToast: () => {},
  };
  const schedResolverSrc = stripModuleSyntax(fs.readFileSync(path.join(rootDir, 'src', 'character', 'scheduleResolver.js'), 'utf8'));
  vm.runInNewContext(
    `${schedResolverSrc}\n${catalogSrc}\n${guardSliceSrc}\nglobalThis.openScheduleModal = openScheduleModal;\nglobalThis.isModalGhostClickBlocked = isModalGhostClickBlocked;\nglobalThis.createdButtons = undefined;`,
    uiSandbox,
  );
  uiSandbox.openScheduleModal('evening');
  assert.equal(modalHidden, false, 'schedule modal opens cleanly');
  assert.equal(uiSandbox.isModalGhostClickBlocked(fakeNowMs), true, 'ghost-click guard arms immediately on open');
  assert.ok(createdButtons.length === 7 && createdButtons[0].innerHTML.includes('Monday'), 'renders Monday card first');

  // Immediate ghost click at +120ms after finger lift MUST NOT trigger Monday Evening or close modal!
  fakeNowMs = 1120;
  createdButtons[0].click();
  assert.equal(appliedDay, null, 'ghost click within 450ms window does NOT auto-select Monday');
  assert.equal(modalHidden, false, 'schedule modal remains open after blocked ghost click');

  // Intentional human tap at +600ms succeeds cleanly
  fakeNowMs = 1600;
  createdButtons[0].click();
  assert.equal(appliedDay, 'Monday Evening', 'real user click after 450ms guard applies selected schedule day');
  assert.equal(modalHidden, true, 'schedule modal closes after real user selection');

  const settingsBindingsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'settingsAndBackupBindings.js'), 'utf8');
  assert.ok(
    settingsBindingsSrc.includes('schedModalEl?.addEventListener(\'click\'') && settingsBindingsSrc.includes('e.stopImmediatePropagation?.()'),
    'settingsAndBackupBindings registers capture-phase click guard on #schedule-modal',
  );

  // 3. Rim-safe mug steam (y = 0.922 > mug rim 0.902, depthTest: true, dedicated billowing puff)
  const steamSrc = fs.readFileSync(path.join(rootDir, 'src', 'shaders', 'atmosphereShaders.js'), 'utf8');
  assert.ok(roomV2Src.includes('new THREE.Vector3(0.49, 0.922, 0.34)'), 'mug steam spawns strictly above 0.902 ceramic mug rim');
  assert.ok(steamSrc.includes('depthTest: true') && steamSrc.includes('depthWrite: false') && steamSrc.includes('const puffBurstSize = 7;') && steamSrc.includes('puffPoolCount = puffBurstSize * 3'), 'mug steam uses depthTest/depthWrite=false and pre-allocated 3x7 Sprite ring-buffer puff pool');
  assert.ok(steamSrc.includes('triggerPuff') && roomV2Src.includes('gpuSteam?.triggerPuff?.()'), 'mug tap fires smooth triggerPuff() without phase jitter');

  // 4. Rainy window scenery across Night/Evening, Morning & Weekend Afternoon
  const skySrc = fs.readFileSync(path.join(rootDir, 'src', 'shaders', 'windowSkyShader.js'), 'utf8');
  assert.ok(skySrc.includes('rainStreakCurtain('), 'windowSkyShader renders diagonal exterior falling rain streaks');
  assert.ok(skySrc.includes('eveRainHaze') && skySrc.includes('mornStreakCol') && skySrc.includes('wkStreakCol'), 'windowSkyShader shows visible rain across Night/Evening, Morning, and Afternoon');
  assert.ok(roomV2Src.includes('eveRain'), 'studyRoomV2 modulates misty atmosphere when Evening rain is active');
});

test('Stabilization Pass v2.8.0 (vc20): decoupled generated-status/LRU persistence, zero-API rehydration, sandboxed fallback, mug steam spread & Canvas resilience', async () => {
  // 1. Generated-Status / LRU Persistence Bug Regression Test (Canvas & APK)
  let imageApiCalls = 0;
  const placeholderDataUrl = 'data:image/webp;base64,PLACEHOLDER_REF';
  const genH = loadRealAppHelpers({
    canvasOnly: true,
    includePortraitController: true,
    fetchImpl: async () => {
      imageApiCalls++;
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: `GENPNG_${imageApiCalls}` } }] } }],
        }),
      };
    },
  });
  const ex = genH.exports;
  const customRec = ex.createCustomCharacterSlot({ name: 'Nadia', personaPrompt: 'study partner' });
  const cid = customRec.profile.id;
  ex.state.referencePhoto = {
    id: `base_${cid}`,
    name: 'nadia.webp',
    base64: 'PLACEHOLDER_REF',
    mimeType: 'image/webp',
    dataUrl: placeholderDataUrl,
    imgElement: { width: 640, height: 640 },
    isDefault: false,
  };
  ex.state.refUseMode = 'ai';
  ex.state.outfit = 'red';
  ex.state.wheelFilter = 'signature';

  // Cap VRAM LRU strictly at 3 slots while generating 5 expressions -> forces 2 GPU evictions!
  ex.expressionCache.setCapacity(3);
  const packExprs = ['warm', 'happy', 'cozy', 'thinking', 'excited'];
  for (const k of packExprs) {
    ex.state.expression = k;
    await ex.generateExpressionPortrait('red', k, { force: false, applyImmediately: true });
  }

  assert.equal(imageApiCalls, 5, 'generates 5 distinct expressions once via API');
  assert.equal(ex.expressionCache.size, 3, 'bounded VRAM LRU strictly stays capped at 3 resident GPU textures');
  assert.equal(ex.portraitCacheManager.getGeneratedCount(), 5, 'generatedMap retains all 5 generated records after VRAM eviction');
  for (const k of packExprs) {
    assert.equal(ex.isPortraitGenerated('red', k, `base_${cid}`, cid), true, `${k} stays marked generated even after LRU eviction`);
  }

  // Selecting an evicted slot ('warm') re-hydrates GPU texture on demand with ZERO placeholder fallback & ZERO extra API calls!
  const swapsBeforeRehydrate = ex.__appliedTextures.length;
  await ex.selectExpression('warm', { generateIfMissing: true, silent: true });
  assert.equal(imageApiCalls, 5, 'selecting evicted expression makes ZERO extra Gemini API calls');
  assert.equal(ex.expressionCache.has(ex.getCacheKey('red', 'warm', `base_${cid}`, cid)), true, 'evicted slot re-hydrates back into VRAM LRU');
  assert.ok(ex.__appliedTextures.length > swapsBeforeRehydrate, 'applies re-hydrated texture to 3D billboard instead of placeholder');

  // Re-running Quick Starter pack skips already-generated evicted slots with ZERO extra API calls!
  await ex.generateFiveExpressionPack({ packType: 'starter', forceRegenerate: false });
  assert.equal(imageApiCalls, 5, 'generateFiveExpressionPack skips evicted-but-generated expressions cleanly');

  // Evict 'happy' cleanly again and execute real UI renderer from roomAndStudioUI.js
  ex.expressionCache.delete(ex.getCacheKey('red', 'happy', `base_${cid}`, cid));
  assert.equal(ex.expressionCache.has(ex.getCacheKey('red', 'happy', `base_${cid}`, cid)), false, 'happy evicted from VRAM');
  assert.equal(ex.expressionCache.hasGenerated(ex.getCacheKey('red', 'happy', `base_${cid}`, cid)), true, 'happy still tracked in generatedMap');

  const uiRaw = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'faceAndVoiceStudioUI.js'), 'utf8');
  const uiSliceStart = uiRaw.indexOf('export function renderPlutchikWheelSVG(');
  const uiSliceEnd = uiRaw.indexOf('\nexport function renderCharacterSwitcherUI(');
  assert.ok(uiSliceStart >= 0 && uiSliceEnd > uiSliceStart);
  const uiSliceSrc = stripModuleSyntax(uiRaw.slice(uiSliceStart, uiSliceEnd));

  const readyCountNode = { textContent: '' };
  const studioCards = [];
  const makeNode = (tag) => ({
    tag,
    type: '',
    dataset: {},
    className: '',
    textContent: '',
    _innerHTML: '',
    children: [],
    style: {},
    set innerHTML(v) { this._innerHTML = String(v || ''); },
    get innerHTML() { return this._innerHTML; },
    setAttribute() {},
    addEventListener() {},
    classList: { toggle() {}, contains() { return false; } },
    appendChild(child) {
      this.children.push(child);
      if (child?.dataset?.studioCard) studioCards.push(child);
    },
  });
  const studioGridNode = makeNode('div');
  const uiCtx = {
    EXPRESSIONS: ex.EXPRESSIONS,
    PLUTCHIK_PETALS: ex.PLUTCHIK_PETALS,
    PLUTCHIK_EXPRESSIONS: ex.PLUTCHIK_EXPRESSIONS,
    ALL_EXPRESSIONS: ex.ALL_EXPRESSIONS,
    EXPRESSION_MAP: ex.EXPRESSION_MAP,
    state: ex.state,
    appHooks: { setActiveSheet: () => {} },
    expressionCache: ex.expressionCache,
    getCacheKey: ex.getCacheKey,
    hasPrebuiltRedPortrait: ex.hasPrebuiltRedPortrait,
    getPrebuiltPortraitUrl: ex.getPrebuiltPortraitUrl,
    getActiveExpressionList: ex.getActiveExpressionList,
    isCustomCharacterActive: ex.isCustomCharacterActive,
    selectExpression: ex.selectExpression,
    generateExpressionPortrait: ex.generateExpressionPortrait,
    audioEngine: { playClick() {} },
    showToast: () => {},
    document: {
      createElement: (tag) => makeNode(tag),
      querySelectorAll: () => [],
      getElementById: (id) => {
        if (id === 'pack-ready-count') return readyCountNode;
        if (id === 'studio-expr-grid') return studioGridNode;
        if (id === 'quick-expr-scroll' || id === 'selfie-expr-bar') return makeNode('div');
        return null;
      },
    },
  };
  vm.runInNewContext(`${uiSliceSrc}\nglobalThis.renderAllExpressionUIs = renderAllExpressionUIs;`, uiCtx);
  uiCtx.renderAllExpressionUIs();

  assert.equal(readyCountNode.textContent, '5/37 AI Ready', 'UI ready counter keeps counting evicted generated slots (never drops below 5/37)');
  const happyCard = studioCards.find((c) => c.dataset.studioCard === 'happy');
  assert.ok(happyCard, 'renders studio card for evicted happy expression');
  assert.equal(happyCard.dataset.generated, 'true', 'evicted expression card keeps data-generated="true"');
  const mainBtnHtml = happyCard.children[0].innerHTML;
  assert.ok(mainBtnHtml.includes('Generated ✓'), 'evicted card stays visually marked "Generated ✓"');
  assert.ok(!mainBtnHtml.includes(placeholderDataUrl), 'evicted card displays generated thumbnail, NEVER placeholder reference image');
  assert.ok(!mainBtnHtml.includes('>Gen<'), 'evicted card does NOT revert to un-generated "Gen" badge');

  // Sandboxed Canvas / reload simulation: even with localStorage throwing SecurityError and VRAM wiped, memoryFallbackStore + generatedMap recover all 5 with 0 API calls
  const throwingStorage = {
    getItem() { throw new Error('SecurityError: sandboxed iframe'); },
    setItem() { throw new Error('SecurityError: sandboxed iframe'); },
    removeItem() { throw new Error('SecurityError: sandboxed iframe'); },
  };
  genH.sandbox.window.localStorage = throwingStorage;
  ex.expressionCache.clear({ clearThumbs: false, clearGenerated: false });
  assert.equal(ex.expressionCache.size, 0, 'simulated VRAM reload wipe clears GPU textures cleanly');
  await ex.hydrateActiveCharacterAssets();
  assert.equal(ex.portraitCacheManager.getGeneratedCount(), 5, 'hydrateActiveCharacterAssets restores all 5 generated records into generatedMap lazily');
  assert.ok(ex.expressionCache.size <= 1, 'boot hydration only loads the active slot into GPU VRAM, preventing boot eviction storms');
  await ex.selectExpression('excited', { generateIfMissing: false, silent: true });
  assert.equal(imageApiCalls, 5, 're-hydrated sandboxed reload portrait switches with ZERO extra API calls');

  // Character deletion cleans up generated registry cleanly
  ex.expressionCache.clearGenerated({ characterId: cid });
  assert.equal(ex.portraitCacheManager.getGeneratedCount(), 0, 'deleting character clears its generatedMap records cleanly');

  // 2. Mug Steam Final Tweak check (center-clustered pre-Abyssal puff + soft opacity)
  const steamSrc = fs.readFileSync(path.join(rootDir, 'src', 'shaders', 'atmosphereShaders.js'), 'utf8');
  assert.ok(steamSrc.includes('THREE.SRGBColorSpace') && steamSrc.includes('* 0.025') && steamSrc.includes('* 0.044'), 'mug steam uses SRGBColorSpace and cohesive center-clustered spread');
  assert.ok(steamSrc.includes('slot.baseScale = 0.14;') && steamSrc.includes('slot.maxOpacity = 0.40;') && steamSrc.includes('s.baseScale * (0.65 + p * 1.4)') && steamSrc.includes('sc * 0.62, sc * 1.25'), 'mug steam pairs slender idle wisps with lush round tap-puff clouds');

  // 3. Gemini Canvas Offline Check & Proxy Resilience (model sanitization + 404/400 fallback + 429 rate-limit status)
  const staleStorage = new Map([
    ['alice_ai_config_v1', JSON.stringify({ provider: 'openai', chatModel: 'gpt-4o-mini', imageModel: 'dall-e-3' })],
  ]);
  const urlsTried = [];
  let sawSchemaStripped = false;
  const canvasResilient = loadRealAppHelpers({
    canvasOnly: true,
    initialStorage: staleStorage,
    fetchImpl: async (url, opts) => {
      const u = String(url);
      urlsTried.push(u);
      const body = JSON.parse(opts.body);
      if (u.includes('gemini-3-flash-preview')) {
        if (urlsTried.filter((x) => x.includes('gemini-3-flash-preview')).length === 1) {
          return { ok: false, status: 400, headers: new Headers(), text: async () => 'schema unsupported' };
        }
        return { ok: false, status: 404, headers: new Headers(), text: async () => 'model not found on proxy' };
      }
      if (!body.generationConfig?.responseSchema) sawSchemaStripped = true;
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ candidates: [{ content: { parts: [{ text: '{"expression":"warm","reply":"Canvas recovered cleanly!"}' }] } }] }),
      };
    },
  });
  const loadedCfg = canvasResilient.exports.loadAiConfig();
  assert.equal(loadedCfg.provider, 'openai', 'Unified HTML preserves stored custom chat provider');

  const fallbackReply = await canvasResilient.exports.callActiveChatModel({
    sysPrompt: 'Test',
    history: [{ role: 'user', parts: [{ text: 'Hello!' }] }],
    allowedExprKeys: ['warm', 'happy'],
    cfg: { provider: 'gemini', chatModel: 'gemini-3-flash-preview', temperature: 0.7, maxTokens: 256 },
  });
  assert.ok(fallbackReply.includes('Canvas recovered cleanly!'));
  assert.equal(sawSchemaStripped, true, 'HTTP 400 retries once without nested responseSchema');
  assert.ok(urlsTried.some((u) => u.includes('gemini-3.5-flash-lite:generateContent?key=')), 'Canvas runtime falls back cleanly to gemini-3.5-flash-lite if preview model returns 404');

  const modalsUiSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'modalsAndChatUI.js'), 'utf8');
  assert.ok(modalsUiSrc.includes('chatError?.status === 429'), 'surfaces HTTP 429 Canvas rate limits clearly instead of silent offline masking');
});

test('v2.8.1 landscape resize fix: every renderer.setSize passes false, CSS owns display sizing & compact bottom nav clears expr strip', (t) => {
  const srcRoot = path.join(rootDir, 'src');
  const collectJsFiles = (dir) => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...collectJsFiles(full));
      else if (entry.name.endsWith('.js')) out.push(full);
    }
    return out;
  };
  const srcFiles = collectJsFiles(srcRoot);
  assert.ok(srcFiles.length >= 10, 'src module tree scanned');

  let engineSetSizeCount = 0;
  for (const file of srcFiles) {
    const code = fs.readFileSync(file, 'utf8');
    const rel = path.relative(rootDir, file);
    const setSizeMatches = [...code.matchAll(/\b(?:renderer|r)\.setSize\s*\(([^)]*)\)/g)];
    for (const match of setSizeMatches) {
      const args = match[1].split(',').map((s) => s.trim()).filter(Boolean);
      assert.equal(args.length, 3, `${rel}: renderer.setSize(${match[1]}) must pass explicit 3rd argument (false)`);
      assert.equal(args[2], 'false', `${rel}: renderer.setSize(${match[1]}) must pass false so CSS width/height 100% owns display sizing`);
      if (rel === 'src/scene/studyRoomV2.js' || rel === 'src/engine/postProcessing.js') engineSetSizeCount += 1;
    }
    assert.ok(
      !/\.domElement\.style\.(?:width|height)\b/.test(code),
      `${rel}: must never assign inline domElement.style.width/height`,
    );
  }
  assert.ok(engineSetSizeCount >= 4, `expected >= 4 setSize(..., false) calls across studyRoomV2.js + postProcessing.js, found ${engineSetSizeCount}`);

  // Boot sequence in studyRoomV2.js sets DPR before setSize(..., false)
  const roomV2Src = fs.readFileSync(path.join(srcRoot, 'scene', 'studyRoomV2.js'), 'utf8');
  assert.ok(
    roomV2Src.includes('renderer.setPixelRatio(bootDpr);\n  renderer.setSize(window.innerWidth, window.innerHeight, false);'),
    'initThree initializes DPR then calls renderer.setSize(window.innerWidth, window.innerHeight, false)',
  );

  // Public source (HTML+CSS) and single-file dist HTML share clean responsive canvas + compact landscape rules
  const assertLandscapeCss = (label, html) => {
    assert.match(
      html,
      /#canvas-container canvas\s*\{[\s\S]*?width:\s*100%;[\s\S]*?height:\s*100%;/,
      `${label}: #canvas-container canvas owns 100% x 100% CSS sizing`,
    );
    assert.match(
      html,
      /body\.landscape-mobile #bottom-nav > div\s*\{[^}]*max-width:\s*400px;/,
      `${label}: widens compact landscape #bottom-nav container to max-width: 400px`,
    );
    assert.match(
      html,
      /body\.landscape-mobile #bottom-nav \.nav-btn\s*\{[^}]*white-space:\s*nowrap;/,
      `${label}: prevents multi-line nav button wrapping in compact landscape`,
    );
    assert.match(
      html,
      /body\.landscape-mobile #quick-expr-strip\s*\{[^}]*bottom:\s*calc\(58px \+ var\(--safe-bottom\)\)\s*!important;/,
      `${label}: raises compact landscape #quick-expr-strip clearance above nav bar`,
    );
  };
  assertLandscapeCss('public HTML+CSS', publicStyleAndHtml);

  // Runtime rotation & resize check: portrait -> compact landscape -> portrait & desktop resize
  const { exports: ex } = loadRealAppHelpers();
  const statePersistenceSrc = fs.readFileSync(path.join(srcRoot, 'character', 'statePersistence.js'), 'utf8');
  const orientStart = statePersistenceSrc.indexOf('export function isPortraitViewport()');
  const orientEnd = statePersistenceSrc.indexOf('\nexport function getLandscapeSheetWidthPx()');
  const orientSrc = statePersistenceSrc.slice(orientStart, orientEnd).replace(/^export /gm, '');
  const syncStart = roomV2Src.indexOf('export function syncLayoutOrientationClass()');
  const syncEnd = roomV2Src.indexOf('\n/**\n * Computes responsive camera pose');
  const syncSrc = roomV2Src.slice(syncStart, syncEnd).replace(/^export /gm, '');

  const classSet = new Set();
  const simWindow = { innerWidth: 390, innerHeight: 844, devicePixelRatio: 3 };
  const simSandbox = {
    window: simWindow,
    state: { activeSheet: null, chatExpanded: false },
    document: {
      body: {
        classList: {
          toggle(name, force) {
            if (force) classSet.add(name);
            else classSet.delete(name);
          },
          contains(name) {
            return classSet.has(name);
          },
        },
      },
    },
  };
  vm.runInNewContext(
    `${orientSrc}\n${syncSrc}\nglobalThis.syncLayoutOrientationClass = syncLayoutOrientationClass;`,
    simSandbox,
  );

  // Mock Three.js WebGLRenderer.setSize(w, h, updateStyle = true) & PerspectiveCamera
  const canvasDom = { width: 0, height: 0, style: { width: '', height: '' } };
  const simRenderer = {
    domElement: canvasDom,
    pixelRatio: 1,
    setPixelRatio(dpr) {
      this.pixelRatio = dpr;
    },
    setSize(w, h, updateStyle = true) {
      canvasDom.width = Math.round(w * this.pixelRatio);
      canvasDom.height = Math.round(h * this.pixelRatio);
      if (updateStyle) {
        canvasDom.style.width = `${w}px`;
        canvasDom.style.height = `${h}px`;
      }
    },
  };
  const simCamera = { aspect: 1, updated: 0, updateProjectionMatrix() { this.updated += 1; } };
  const mobileSurvival = new ex.AbyssalSurvivalController({
    isMobile: true,
    viewportWidth: 390,
    viewportHeight: 844,
    maxDprCap: 1.5,
  });

  const applyBootAndRotate = (w, h, dprCap) => {
    simWindow.innerWidth = w;
    simWindow.innerHeight = h;
    const targetDpr = mobileSurvival.recomputeForViewport(w, h, dprCap);
    simCamera.aspect = w / h;
    simCamera.updateProjectionMatrix();
    simRenderer.setPixelRatio(targetDpr);
    simRenderer.setSize(w, h, false);
    simSandbox.syncLayoutOrientationClass();
    return targetDpr;
  };

  // Boot portrait 390x844
  const dprPortrait = applyBootAndRotate(390, 844);
  assert.equal(canvasDom.style.width, '', 'boot setSize(..., false) never sets inline style.width');
  assert.equal(canvasDom.style.height, '', 'boot setSize(..., false) never sets inline style.height');
  assert.ok(Math.abs(simCamera.aspect - 390 / 844) < 1e-6);
  assert.equal(classSet.has('landscape-mobile'), false);
  assert.equal(classSet.has('landscape-side'), false);

  // Rotate to landscape 844x390
  const dprLand = applyBootAndRotate(844, 390);
  assert.equal(canvasDom.style.width, '', 'landscape rotation preserves empty inline style.width');
  assert.equal(canvasDom.style.height, '', 'landscape rotation preserves empty inline style.height');
  assert.equal(canvasDom.width, Math.round(844 * dprLand));
  assert.equal(canvasDom.height, Math.round(390 * dprLand));
  assert.ok(Math.abs(simCamera.aspect - 844 / 390) < 1e-6);
  assert.equal(classSet.has('landscape-mobile'), true, '844x390 sets landscape-mobile');
  assert.equal(classSet.has('landscape-side'), true, '844x390 sets landscape-side');

  // Rotate back to portrait 390x844
  const dprBack = applyBootAndRotate(390, 844);
  assert.equal(dprBack, dprPortrait);
  assert.equal(canvasDom.style.width, '');
  assert.equal(canvasDom.style.height, '');
  assert.equal(canvasDom.width, Math.round(390 * dprBack));
  assert.equal(canvasDom.height, Math.round(844 * dprBack));
  assert.ok(Math.abs(simCamera.aspect - 390 / 844) < 1e-6);
  assert.equal(classSet.has('landscape-mobile'), false, 'back to portrait clears landscape-mobile');
  assert.equal(classSet.has('landscape-side'), false, 'back to portrait clears landscape-side');

  // Desktop viewport resize 1440x900 -> 1024x600 (compact threshold height <= 620)
  const deskSurvival = new ex.AbyssalSurvivalController({ viewportWidth: 1440, viewportHeight: 900 });
  simWindow.innerWidth = 1440;
  simWindow.innerHeight = 900;
  simWindow.devicePixelRatio = 1.5;
  let deskDpr = deskSurvival.recomputeForViewport(1440, 900);
  simCamera.aspect = 1440 / 900;
  simRenderer.setPixelRatio(deskDpr);
  simRenderer.setSize(1440, 900, false);
  simSandbox.syncLayoutOrientationClass();
  assert.equal(classSet.has('landscape-side'), true);
  assert.equal(classSet.has('landscape-mobile'), false);
  assert.equal(canvasDom.style.width, '');

  simWindow.innerWidth = 1024;
  simWindow.innerHeight = 600;
  deskDpr = deskSurvival.recomputeForViewport(1024, 600);
  simCamera.aspect = 1024 / 600;
  simRenderer.setPixelRatio(deskDpr);
  simRenderer.setSize(1024, 600, false);
  simSandbox.syncLayoutOrientationClass();
  assert.equal(canvasDom.width, Math.round(1024 * deskDpr));
  assert.equal(canvasDom.height, Math.round(600 * deskDpr));
  assert.equal(canvasDom.style.height, '');

  const builtHtml = readDistHtmlIfBuilt(t);
  if (!builtHtml) return;
  assertLandscapeCss(path.basename(distHtmlPath), builtHtml);
});

// =========================================================================
// MILESTONE 4a (v2.9.0-beta) EVALUATION TESTS (Tests 40-42)
// =========================================================================

test('Milestone 4a: Intent-based Graphics Quality Presets (Auto/Lite/Balanced/Ultra), rolling 2s spike & Res/GPU Telemetry HUD', () => {
  const { exports: ex } = loadRealAppHelpers();

  // 1. Preset matrix resolves cleanly across Desktop, Mobile & non-HDR fallback
  const deskAuto = ex.resolveGraphicsQualitySettings('auto', { isMobile: false, hdrSupported: true });
  assert.equal(deskAuto.preset, 'auto');
  assert.equal(deskAuto.lowRamMode, false);
  assert.equal(deskAuto.bypassHDR, false);
  assert.equal(deskAuto.qualityTier, 0);
  assert.equal(deskAuto.vramSlots, 18);

  const mobAuto = ex.resolveGraphicsQualitySettings('auto', { isMobile: true, hdrSupported: true });
  assert.equal(mobAuto.qualityTier, 1);
  assert.equal(mobAuto.pixelBudget, 1_450_000);
  assert.equal(mobAuto.vramSlots, 10);

  const litePreset = ex.resolveGraphicsQualitySettings('lite', { isMobile: false, hdrSupported: true });
  assert.equal(litePreset.lowRamMode, true);
  assert.equal(litePreset.bypassHDR, true);
  assert.equal(litePreset.qualityTier, 2);
  assert.equal(litePreset.vramSlots, 6);

  const balPreset = ex.resolveGraphicsQualitySettings('balanced', { isMobile: false, hdrSupported: true });
  assert.equal(balPreset.qualityTier, 1);
  assert.equal(balPreset.bypassHDR, false);
  assert.equal(balPreset.vramSlots, 14);

  const ultraPreset = ex.resolveGraphicsQualitySettings('ultra', { isMobile: true, hdrSupported: true });
  assert.equal(ultraPreset.qualityTier, 0);
  assert.equal(ultraPreset.bypassHDR, false);
  assert.equal(ultraPreset.pixelBudget, 2_200_000);
  assert.equal(ultraPreset.vramSlots, 18);

  const noHdrFallback = ex.resolveGraphicsQualitySettings('ultra', { isMobile: false, hdrSupported: false });
  assert.equal(noHdrFallback.bypassHDR, true, 'forces Direct mode when GPU lacks HalfFloat HDR');

  // 2. SurvivalController configures budget/DPR, rolling 2s worst-frame spikes, and render Res/GPU metrics
  const ctrl = new ex.AbyssalSurvivalController({ isMobile: false, viewportWidth: 1440, viewportHeight: 900 });
  const liteRes = ctrl.applyQualityPreset('lite', { hdrSupported: true, width: 1440, height: 900 });
  assert.equal(liteRes.preset, 'lite');
  assert.equal(ctrl.lowRamMode, true);
  assert.ok(liteRes.dpr <= 1.25);

  ctrl.tick(0.016, { renderWidth: 1280, renderHeight: 720, gpuTextures: 31, gpuGeometries: 24 });
  ctrl.tick(0.048, { renderWidth: 1280, renderHeight: 720, gpuTextures: 31, gpuGeometries: 24 });
  const teleSpike = ctrl.getTelemetry();
  assert.ok(teleSpike.worstFrameMs >= 47.5, `captures rolling 2s worst frame spike (got ${teleSpike.worstFrameMs})`);
  assert.equal(teleSpike.renderWidth, 1280);
  assert.equal(teleSpike.renderHeight, 720);
  assert.equal(teleSpike.gpuTextures, 31);
  assert.equal(teleSpike.gpuGeometries, 24);
  for (let i = 0; i < 140; i++) {
    ctrl.tick(0.016, { renderWidth: 1280, renderHeight: 720, gpuTextures: 31, gpuGeometries: 24 });
  }
  const teleSettled = ctrl.getTelemetry();
  assert.ok(teleSettled.worstFrameMs < 20, `2s rolling window clears aged spike (got ${teleSettled.worstFrameMs})`);

  // 3. Legacy boolean migration + lastManualQuality persistence
  assert.equal(ex.migrateLegacyGraphicsFlags({ lowRamMode: true, bypassHDR: true }), 'lite');
  assert.equal(ex.migrateLegacyGraphicsFlags({ lowRamMode: false, bypassHDR: true }), 'lite');
  assert.equal(ex.migrateLegacyGraphicsFlags({ lowRamMode: false, bypassHDR: false }), 'auto');
  assert.equal(ex.migrateLegacyGraphicsFlags({ graphicsQuality: 'ultra', lowRamMode: true }), 'ultra');

  const migratedLegacy = ex.migrateSessionPayload({ bypassHDR: true, lowRamMode: true, chatExpanded: true });
  assert.equal(migratedLegacy.graphicsQuality, 'lite');
  assert.equal(migratedLegacy.lastManualQuality, 'lite');
  assert.equal(migratedLegacy.chatDetent, 'expanded');

  // 4. Redesigned Graphics Quality UI (Auto switch + Lite/Balanced/Ultra segmented bar + Telemetry Res/GPU row)
  assert.equal(ex.state.telemetryVisible, false, 'telemetryVisible defaults strictly OFF');
  assert.equal(ctrl.hudVisible, false, 'survival controller hudVisible defaults OFF');
  assert.match(publicHtml, /id="telemetry-hud"[^>]*class="[^"]*\bhidden\b/, '#telemetry-hud starts hidden in DOM');
  assert.ok(publicHtml.includes('id="tele-res"') && !publicHtml.includes('id="tele-shadows"'), 'Telemetry uses Res/GPU instead of baked shadow count');
  assert.ok(publicAppSource.includes('id="btn-toggle-telemetry"'), 'Settings Hub includes Telemetry HUD switch');
  assert.ok(publicAppSource.includes('id="btn-toggle-quality-auto"'), 'Auto-Optimize Quality switch present');
  for (const tier of ['lite', 'balanced', 'ultra']) {
    assert.ok(publicAppSource.includes(`data-quality-tier="${tier}"`), `Segmented quality button "${tier}" present`);
  }
  assert.match(publicCss, /\.quality-tier-btn\[aria-disabled="true"\]/, 'disabled CSS styling present for Auto ON state');
});

test('Milestone 4a: Unified 4-Bus Audio Mixer (Music default ON @ 85%, Voice @ 50%), Lo-Fi Channels & first-gesture autoplay safety', () => {
  const { exports: ex } = loadRealAppHelpers();

  // 1. Swapped v2.9.0-beta.2 fresh-boot defaults & zero premature AudioContext creation
  assert.equal(ex.state.musicEnabled, true, 'musicEnabled defaults ON in M4a');
  assert.equal(ex.state.musicVolume, 0.85, 'musicVolume defaults to 85% (0.85)');
  assert.equal(ex.state.rainVolume, 0.7, 'rainVolume defaults to 70%');
  assert.equal(ex.state.voiceVolume, 0.5, 'voiceVolume defaults to 50% (0.50)');
  assert.equal(ex.state.foleyVolume, 0.75, 'foleyVolume defaults to 75%');
  assert.equal(ex.state.lofiChannel, 'auto');
  assert.equal(ex.audioEngine.ctx, null, 'AudioContext must NOT be created at boot before user gesture');
  assert.ok(publicAppSource.includes('id="slider-music-vol"') && publicAppSource.includes('value="0.85"'), 'Music slider markup defaults to 0.85');
  assert.ok(publicAppSource.includes('id="slider-mixer-voice-vol"') && publicAppSource.includes('value="0.50"'), 'Mixer voice slider markup defaults to 0.50');

  // 2. All 5 procedural Lo-Fi channels exist without custom file uploads
  for (const ch of ['auto', 'rainy_jazz', 'sunny_campus', 'golden_chill', 'midnight_focus']) {
    assert.ok(ex.LOFI_CHANNELS[ch], `LOFI_CHANNELS includes ${ch}`);
    assert.equal(ex.normalizeLofiChannel(ch), ch);
  }
  assert.ok(!publicAppSource.includes('lofi-upload-input'), 'custom audio uploads skipped per M4a spec');

  // 3. Mock Web Audio graph verifies independent 4-bus gains & foleyMaster routing
  const makeGain = () => ({
    gain: {
      value: 1,
      setTargetAtTime(v) { this.value = v; },
      setValueAtTime(v) { this.value = v; },
      linearRampToValueAtTime(v) { this.value = v; },
      exponentialRampToValueAtTime(v) { this.value = v; },
      cancelScheduledValues() {},
    },
    connect() {},
    disconnect() {},
  });
  const mockCtx = {
    sampleRate: 44100,
    currentTime: 0,
    state: 'running',
    destination: {},
    resume: () => Promise.resolve(),
    createGain: makeGain,
    createDynamicsCompressor: () => Object.assign(makeGain(), {
      threshold: { value: -14 },
      knee: { value: 18 },
      ratio: { value: 4 },
      attack: { value: 0.015 },
      release: { value: 0.25 },
    }),
    createConvolver: () => makeGain(),
    createBiquadFilter: () => ({
      type: 'lowpass',
      frequency: { value: 1000, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      Q: { value: 1 },
      connect() {},
    }),
    createStereoPanner: () => ({ pan: { value: 0 }, connect() {}, disconnect() {} }),
    createBuffer: (_ch, len) => ({ length: len, getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => ({ buffer: null, loop: false, connect() {}, start() {}, stop() {}, disconnect() {} }),
    createOscillator: () => ({
      type: 'sine',
      frequency: { value: 440, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      detune: { value: 0 },
      connect() {},
      start() {},
      stop() {},
    }),
  };

  const mixer = new ex.AbyssalLoFiAudioEngine({ audioContext: mockCtx });
  assert.equal(mixer.musicVolume, 0.85, 'AbyssalLoFiAudioEngine defaults musicVolume to 0.85');
  assert.equal(mixer.voiceVolume, 0.5, 'AbyssalLoFiAudioEngine defaults voiceVolume to 0.50');
  mixer.unlockAndResume();
  assert.ok(mixer.musicBusGain && mixer.rainBusGain && mixer.voiceInput && mixer.foleyMaster, '4 independent buses wired');

  mixer.setVolumes({ musicVolume: 0.35, rainVolume: 0.9, voiceVolume: 0.6, foleyVolume: 0.25 });
  assert.equal(mixer.musicBusGain.gain.value, 0.35);
  assert.equal(mixer.rainBusGain.gain.value, 0.9);
  assert.equal(mixer.voiceVolume, 0.6);
  assert.equal(mixer.foleyMaster.gain.value, 0.25);

  mixer.setLofiChannel('midnight_focus');
  assert.equal(mixer.lofiChannel, 'midnight_focus');
  mixer.playClick(700);
  mixer.playMugClink();

  // 4. First-gesture autoplay handler starts music once on canvas tap, yet skips explicit toggle button clicks (prevents double-toggle)
  const eventsRaw = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'eventBindings.js'), 'utf8');
  const armStart = eventsRaw.indexOf('let autoMusicArmed = false;');
  const armSliceEnd = eventsRaw.indexOf('\n// ==', armStart + 20);
  assert.ok(armStart > 0 && armSliceEnd > armStart, 'first-gesture autoplay helpers exist in eventBindings.js');
  const armSrc = stripModuleSyntax(eventsRaw.slice(armStart, armSliceEnd));

  const docListeners = {};
  let toggleCalls = [];
  const armSandbox = {
    state: { musicEnabled: true, audioPlaying: false },
    appHooks: {},
    toggleAmbientAudio: (opts) => toggleCalls.push(opts),
    document: {
      addEventListener: (ev, fn) => { docListeners[ev] = fn; },
      removeEventListener: (ev) => { delete docListeners[ev]; },
    },
  };
  vm.runInNewContext(`${armSrc}\nglobalThis.armAutoMusicOnFirstGesture = armAutoMusicOnFirstGesture;`, armSandbox);

  // Explicit toggle click should ONLY disarm without calling toggleAmbientAudio twice
  armSandbox.armAutoMusicOnFirstGesture();
  assert.ok(typeof docListeners.pointerdown === 'function');
  docListeners.pointerdown({ target: { closest: (sel) => (sel.includes('btn-top-audio') ? {} : null) } });
  assert.equal(toggleCalls.length, 0, 'skips double-toggle when first click hits audio toggle button');

  // Re-arm and trigger normal canvas interaction -> fades in music cleanly once
  armSandbox.armAutoMusicOnFirstGesture();
  docListeners.pointerdown({ target: { closest: () => null } });
  assert.equal(toggleCalls.length, 1);
  assert.deepEqual({ ...toggleCalls[0] }, { forcePlay: true, persist: false, silent: true });
});

test('Milestone 4a Stabilization (v2.9.0-beta.2): Continuous free-drag chat, 3 landscape presets, 3-tab Settings, smooth rAF orbit & cached canvasRect', () => {
  const { exports: ex } = loadRealAppHelpers();

  // 1. Portrait detents, continuous drag clamping & persistence
  const heights = ex.resolvePortraitDetentHeights({ visualViewportHeight: 844 });
  assert.ok(heights.compact < heights.half && heights.half < heights.expanded, 'compact < half < expanded');
  assert.equal(ex.resolveClosestChatDetent(heights.compact + 5, { visualViewportHeight: 844 }), 'compact');
  assert.equal(ex.resolveClosestChatDetent(heights.half, { visualViewportHeight: 844 }), 'half');
  assert.equal(ex.resolveClosestChatDetent(heights.expanded - 5, { visualViewportHeight: 844 }), 'expanded');
  assert.equal(ex.resolveNextChatDetent('half', { sideBySide: false }), 'expanded');
  assert.equal(ex.resolveNextChatDetent('expanded', { sideBySide: false }), 'compact');
  assert.equal(ex.resolveNextChatDetent('compact', { sideBySide: false }), 'half');

  const draggedPortrait = ex.computePortraitChatSheetLayout({
    windowHeight: 844,
    visualViewportHeight: 844,
    chatHeightPx: 492,
  });
  assert.equal(draggedPortrait.customHeight, true);
  assert.equal(draggedPortrait.heightPx, 492, 'keeps exact dragged height without detent snapping');
  assert.equal(ex.shouldShowChatFormatBar({ sideBySide: false, heightPx: 492, detent: 'half' }), true);
  assert.equal(ex.shouldShowChatFormatBar({ sideBySide: false, heightPx: 410, detent: 'half' }), false);

  // 2. Landscape 3 presets (narrow -> standard -> wide) + custom drag width & session persistence
  assert.equal(ex.resolveNextLandscapePreset('narrow'), 'standard');
  assert.equal(ex.resolveNextLandscapePreset('standard'), 'wide');
  assert.equal(ex.resolveNextLandscapePreset('wide'), 'narrow');
  const landBounds = ex.resolveLandscapeWidthBounds({ windowWidth: 1440 });
  assert.equal(landBounds.narrow, 320);
  assert.equal(landBounds.standard, 450);
  assert.equal(landBounds.wide, 600);
  const customLand = ex.calculateLandscapeChatSheetLayout({ windowWidth: 1440, chatWidthPx: 512 });
  assert.equal(customLand.customWidth, true);
  assert.equal(customLand.widthPx, 512);

  ex.state.chatHeightPx = 505;
  ex.state.chatHeightRatio = 0.6;
  ex.state.chatWidthPx = 488;
  ex.state.chatWidthRatio = 0.34;
  ex.state.chatLandscapePreset = 'narrow';
  const savedSnap = ex.buildSessionPayload();
  assert.equal(savedSnap.chatHeightPx, 505);
  assert.equal(savedSnap.chatWidthPx, 488);
  assert.equal(savedSnap.chatLandscapePreset, 'narrow');

  // Keyboard-open safety
  const kbCompact = ex.computePortraitChatSheetLayout({
    windowHeight: 844,
    visualViewportHeight: 440,
    chatDetent: 'compact',
    inputFocused: true,
  });
  assert.equal(kbCompact.keyboardOpen, true);
  assert.equal(kbCompact.hideBottomNav, true);
  assert.equal(kbCompact.detent, 'compact');

  // CSS containment & touch-action rules
  assert.match(publicCss, /#chat-messages\s*\{[^}]*contain:\s*layout paint;/);
  assert.match(publicCss, /#chat-drag-handle\s*\{[^}]*touch-action:\s*none;/);
  assert.doesNotMatch(publicCss, /#chat-messages\s*\{[^}]*touch-action:\s*none;/);
  assert.ok(!publicCss.includes('#chat-detent-label'), '#chat-detent-label CSS removed');

  // 3. Unified 3-category Settings Hub (Audio & GFX default, AI & API, Memory & Data)
  assert.equal(ex.state.settingsTab, 'av', 'Settings default tab is Audio & GFX (av)');
  for (const tab of ['av', 'ai', 'memory']) {
    assert.ok(publicAppSource.includes(`data-settings-tab="${tab}"`), `Settings tab "${tab}" present`);
    assert.ok(publicAppSource.includes(`id="settings-panel-${tab}"`), `Settings panel "${tab}" present`);
  }
  assert.ok(!publicAppSource.includes('id="settings-panel-character"'), 'hollow Character settings tab removed');
  assert.match(publicCss, /\.settings-tabs-grid\s*\{[^}]*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);

  // 4. Smooth held-key rAF desktop orbit controller & cached canvasRect (zero pointermove reflow)
  const orbit = ex.createKeyboardOrbitState();
  ex.setOrbitActionPressed(orbit, 'right', true);
  const frame1 = ex.stepKeyboardOrbitState(orbit, 1 / 60);
  const frame2 = ex.stepKeyboardOrbitState(orbit, 1 / 60);
  assert.ok(frame1.active && frame1.dAzimuth > 0, 'holding right key accelerates smoothly');
  assert.ok(frame2.dAzimuth > frame1.dAzimuth, 'velocity damps upward instead of teleporting in 1 frame');
  ex.setOrbitActionPressed(orbit, 'right', false);
  const coast = ex.stepKeyboardOrbitState(orbit, 1 / 60);
  assert.ok(coast.active && coast.dAzimuth > 0 && coast.dAzimuth < frame2.dAzimuth, 'release smoothly coasts down');
  ex.clearOrbitActionKeys(orbit);
  const cleared = ex.stepKeyboardOrbitState(orbit, 1 / 60);
  assert.equal(cleared.active, false);
  assert.equal(cleared.dAzimuth, 0);

  const eventsRaw = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'eventBindings.js'), 'utf8');
  assert.ok(eventsRaw.includes('cachedCanvasRect'), 'eventBindings caches canvas rect');
  const moveStart = eventsRaw.indexOf("domEl.addEventListener('pointermove'");
  const moveEnd = eventsRaw.indexOf("domEl.addEventListener('pointerdown'", moveStart);
  assert.ok(moveStart > 0 && moveEnd > moveStart);
  assert.ok(!eventsRaw.slice(moveStart, moveEnd).includes('getBoundingClientRect'), 'pointermove does not force getBoundingClientRect reflow');

  // 5. Strict INPUT/TEXTAREA/SELECT/contentEditable/modal/modifier shortcut guards
  const guardStart = eventsRaw.indexOf('export function isKeyboardShortcutAllowed(');
  const guardEnd = eventsRaw.indexOf('\nlet autoMusicArmed');
  assert.ok(guardStart >= 0 && guardEnd > guardStart);
  const guardSrc = stripModuleSyntax(eventsRaw.slice(guardStart, guardEnd));
  const kbCtx = {};
  vm.runInNewContext(`${guardSrc}\nglobalThis.isKeyboardShortcutAllowed = isKeyboardShortcutAllowed;`, kbCtx);

  const cleanDoc = { activeElement: { tagName: 'BODY' }, querySelector: () => null };
  assert.equal(kbCtx.isKeyboardShortcutAllowed({ key: 'w', code: 'KeyW', target: { tagName: 'BODY' } }, cleanDoc), true);
  assert.equal(kbCtx.isKeyboardShortcutAllowed({ key: 'h', code: 'KeyH', ctrlKey: true, target: { tagName: 'BODY' } }, cleanDoc), false, 'ctrl+H blocked');
  assert.equal(kbCtx.isKeyboardShortcutAllowed({ key: 'r', code: 'KeyR', metaKey: true, target: { tagName: 'BODY' } }, cleanDoc), false, 'meta+R blocked');
  assert.equal(kbCtx.isKeyboardShortcutAllowed({ key: 'm', code: 'KeyM', altKey: true, target: { tagName: 'BODY' } }, cleanDoc), false, 'alt+M blocked');

  for (const tag of ['INPUT', 'TEXTAREA', 'SELECT']) {
    assert.equal(
      kbCtx.isKeyboardShortcutAllowed({ key: 'h', target: { tagName: tag } }, cleanDoc),
      false,
      `shortcuts disabled when typing in ${tag}`,
    );
  }
  assert.equal(
    kbCtx.isKeyboardShortcutAllowed({ key: 'a', target: { tagName: 'DIV', isContentEditable: true } }, cleanDoc),
    false,
    'shortcuts disabled inside contentEditable elements',
  );
  const openModalDoc = { activeElement: { tagName: 'BODY' }, querySelector: () => ({ id: 'settings-modal' }) };
  assert.equal(
    kbCtx.isKeyboardShortcutAllowed({ key: '1', target: { tagName: 'BODY' } }, openModalDoc),
    false,
    'shortcuts disabled while a dialog modal is open',
  );
});

test('Milestone 4b: bilingual EN/ID self-intro memories, in-place name update, and fleeting meta-note filtering', () => {
  const { exports: ex } = loadRealAppHelpers();

  // 1. Bilingual EN & ID self-intro extraction
  assert.deepEqual(Array.from(ex.extractOfflineMemories('Hi Alice, my name is Alvito and I am studying Computer Science.')), [
    "User's name is Alvito",
    'User is studying Computer Science',
  ]);
  assert.deepEqual(Array.from(ex.extractOfflineMemories('Halo, nama aku Rina ya')), ["User's name is Rina"]);
  assert.deepEqual(Array.from(ex.extractOfflineMemories('Namaku Budi, panggil aku Budi aja')), ["User's name is Budi"]);
  assert.deepEqual(Array.from(ex.extractOfflineMemories('Nama saya Sari')), ["User's name is Sari"]);
  assert.deepEqual(Array.from(ex.extractOfflineMemories('Panggil aku Alex')), ["User's name is Alex"]);

  // 2. Fleeting turn meta-notes are filtered out
  const filtered = Array.from(ex.filterEnduringMemories([
    'User greeted Alice politely',
    'User issued a challenge to Alice',
    "User's name is Alvito",
    'Alice replied warmly in this turn',
    'User has a calculus exam on Friday',
  ]));
  assert.deepEqual(filtered, ["User's name is Alvito", 'User has a calculus exam on Friday']);

  // 3. In-place name replacement rather than duplicating
  let list = ex.applyEnduringMemories([], ["User's name is Alvito"]).memories;
  assert.equal(list.length, 1);
  assert.equal(list[0].text, "User's name is Alvito");
  const updatedRes = ex.applyEnduringMemories(list, ["User's name is Alex"]);
  assert.equal(updatedRes.memories.length, 1, 'updating name must replace in-place, not duplicate');
  assert.equal(updatedRes.memories[0].text, "User's name is Alex");
  assert.equal(updatedRes.updated.length, 1);

  // 4. chatMoodEngine prompt rules forbid meta-notes and reserve [love]
  const fullPrompt = ex.buildFullSystemPrompt({
    profile: ex.createCharacterProfile({ id: 'alice', name: 'Alice' }),
    affective: ex.createInitialAffectiveState(),
    modeDesc: 'evening',
    outfitDesc: 'red turtleneck',
    memoryEnabled: true,
  });
  assert.ok(fullPrompt.includes('NEVER log fleeting turn meta-notes'), 'MEMORY RULE forbids fleeting meta-notes');
  assert.ok(fullPrompt.includes('Reserve "love" ONLY for genuinely heartfelt'), 'prompt reserves love for heartfelt moments');
});

test('Milestone 4b: opt-in offline persistence defaults to false and gates offline chatLog/memory saving', () => {
  const { exports: ex } = loadRealAppHelpers();

  assert.equal(ex.state.allowOfflinePersistence, false, 'allowOfflinePersistence defaults to false');
  const defSlice = ex.createDefaultSessionSlice();
  assert.equal(defSlice.allowOfflinePersistence, false);

  // When false, buildSessionPayload strips isOffline messages
  ex.state.chatLog = [
    { role: 'user', text: 'hi', exprKey: null, isOffline: false, ts: 1 },
    { role: 'model', text: 'offline reply', exprKey: 'warm', isOffline: true, ts: 2 },
  ];
  ex.state.allowOfflinePersistence = false;
  assert.equal(ex.buildSessionPayload().chatLog.length, 1);

  // When true, buildSessionPayload keeps isOffline messages and persists the toggle
  ex.state.allowOfflinePersistence = true;
  const payload = ex.buildSessionPayload();
  assert.equal(payload.allowOfflinePersistence, true);
  assert.equal(payload.chatLog.length, 2);

  const migrated = ex.migrateSessionPayload({ allowOfflinePersistence: true });
  assert.equal(migrated.allowOfflinePersistence, true);

  // modalsAndChatUI.js wires deterministic safety net in both online modes & respects allowOfflinePersistence
  const chatUiSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'modalsAndChatUI.js'), 'utf8');
  assert.ok(chatUiSrc.includes('state.allowOfflinePersistence'), 'modalsAndChatUI checks allowOfflinePersistence');
  assert.ok(chatUiSrc.includes('deterministicMems = extractOfflineMemories(trimmed)'), 'safety net runs in online modes');
});

test('Milestone 4b: granular per-companion vs global Reset and tuned Plutchik love threshold', () => {
  const { exports: ex } = loadRealAppHelpers();

  // 1. Tuned Plutchik love threshold: resting/mild warmth (joy=0.60, trust=0.65) must NOT trigger love
  const mildWarmth = { ai_internal_mood: { joy: 0.60, trust: 0.65, fear: 0.05, surprise: 0.05, sadness: 0.05, disgust: 0.02, anger: 0.02, anticipation: 0.25 } };
  assert.notEqual(ex.moodToExpressionKey(mildWarmth), 'love', 'ordinary kindness/thanks must not trigger love');

  // Deep heartfelt affection (joy=0.72, trust=0.76) triggers love
  const heartfelt = { ai_internal_mood: { joy: 0.72, trust: 0.76, fear: 0.05, surprise: 0.05, sadness: 0.05, disgust: 0.02, anger: 0.02, anticipation: 0.20 } };
  assert.equal(ex.moodToExpressionKey(heartfelt), 'love', 'genuinely high joy+trust triggers love');

  // 2. Granular Reset: current companion only leaves other companions intact
  const custom = ex.createCustomCharacterSlot({ name: 'Maya', archetype: 'calm_counselor' });
  ex.switchCharacter('alice');
  ex.addMemories(["User's name is Alvito"], { respectToggle: false });
  ex.state.chatLog = [{ role: 'user', text: 'hello alice', exprKey: null, isOffline: false, ts: 1 }];
  ex.switchCharacter(custom.profile.id);
  ex.addMemories(["Maya's favorite tea is matcha"], { respectToggle: false });
  ex.state.chatLog = [{ role: 'user', text: 'hello maya', exprKey: null, isOffline: false, ts: 2 }];

  const resCurrent = ex.executeGranularResetState({
    scope: 'current',
    targets: { chat: true, memories: false, mood: false, room: false, assets: false },
  });
  assert.equal(resCurrent.plan.scope, 'current');
  assert.equal(ex.state.chatLog.length, 0, 'Maya chat cleared');
  assert.equal(ex.state.memories.length, 1, 'Maya memories preserved when memories unchecked');
  ex.switchCharacter('alice');
  assert.equal(ex.state.chatLog.length, 1, 'Alice chat untouched by current-companion reset');

  // Global full reset removes custom companions and restores Alice
  const resAll = ex.executeGranularResetState({
    scope: 'all',
    targets: { chat: true, memories: true, mood: true, room: true, assets: true },
  });
  assert.equal(resAll.plan.isFullGlobalReset, true);
  assert.equal(ex.listCharacterProfiles().length, 1);
  assert.equal(ex.getActiveCharacterId(), 'alice');
  assert.equal(ex.state.memories.length, 0);
});

test('Milestone 4b: zero-dep ZIP STORE, PNG alPk Card, ALICEPACK1 clipboard bridge & MainActivity.saveZipToDownloads', async () => {
  const { exports: ex } = loadRealAppHelpers();

  const manifestObj = { format: 'alice-portrait-pack-v1', characterName: 'Alice', poseCount: 1 };
  const sampleImgBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4]);
  const zipBytes = ex.encodeStoreZip([
    { name: 'manifest.json', data: JSON.stringify(manifestObj) },
    { name: 'portraits/red/warm.webp', data: sampleImgBytes },
  ]);

  // 1. Direct .zip unpack round-trip
  const unpackedZip = await ex.detectAndUnpackPortraitContainer(zipBytes);
  assert.equal(JSON.parse(new TextDecoder().decode(unpackedZip.get('manifest.json'))).characterName, 'Alice');
  assert.deepEqual(Array.from(unpackedZip.get('portraits/red/warm.webp')), Array.from(sampleImgBytes));

  // 2. PNG alPk Card round-trip (minimal valid PNG signature + IHDR + IEND)
  const minimalPng = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00,
    0x1f, 0x15, 0xc4, 0x89,
    0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
  ]);
  const cardPng = ex.embedZipInPngCard(minimalPng, zipBytes);
  const unpackedPng = await ex.detectAndUnpackPortraitContainer(cardPng);
  assert.deepEqual(Array.from(unpackedPng.get('portraits/red/warm.webp')), Array.from(sampleImgBytes));

  // 3. ALICEPACK1 clipboard round-trip
  const clipText = ex.encodePackClipboardText(zipBytes);
  assert.ok(clipText.startsWith('ALICEPACK1:'));
  const unpackedClip = await ex.detectAndUnpackPortraitContainer(clipText);
  assert.equal(unpackedClip.size, 2);

  // 4. Path-traversal rejection
  assert.throws(() => ex.sanitizeZipEntryName('../etc/passwd'), /Unsafe ZIP/);
  assert.throws(() => ex.sanitizeZipEntryName('/abs/path.webp'), /Unsafe ZIP/);

  // 5. AndroidBridge.saveZipToDownloads, Canvas Export JSON fallback, and Pack Card modal wiring
  const mainActivityJava = fs.readFileSync(path.join(rootDir, 'android', 'java', 'com', 'alicestudyroom', 'app', 'MainActivity.java'), 'utf8');
  assert.ok(mainActivityJava.includes('saveZipToDownloads(String base64Zip, String filename)'), 'MainActivity exposes saveZipToDownloads');
  assert.ok(mainActivityJava.includes('Choose Portrait Pack (.zip / .png)'), 'MainActivity file chooser supports .zip/.png packs');
  const settingsBindingsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'settingsAndBackupBindings.js'), 'utf8');
  assert.ok(settingsBindingsSrc.includes('triggerDataUrlDownload(`data:application/json;base64,'), 'Export JSON uses data: URI download');
  assert.ok(settingsBindingsSrc.includes('copyTextWithFallback(compact.json, transferTextarea)'), 'Export JSON also copies to visible textarea');
  assert.ok(publicAppSource.includes('id="pack-card-modal"'), 'Pack Card modal is bundled in app');
});

test('v2.9.1-beta.2: slot-first companion creation, attach photo to active custom slot & reference UI overlap fix', () => {
  const { exports: ex } = loadRealAppHelpers();

  // 1. Slot-first companion creation (photoName: '') without requiring a photo
  const rec = ex.createCustomCharacterSlot({ name: 'Companion 2', photoName: '' });
  assert.equal(rec.profile.name, 'Companion 2');
  assert.equal(rec.profile.photoName, '');
  assert.notEqual(rec.profile.id, 'alice');

  // 2. HTML + controller + UI wiring checks
  assert.ok(publicHtml.includes('id="btn-create-companion-slot"'), 'public/index.html has #btn-create-companion-slot');
  assert.ok(publicHtml.includes('id="char-appearance-input"'), 'public/index.html has #char-appearance-input');
  const ctrlSrc = fs.readFileSync(path.join(rootDir, 'src', 'character', 'portraitController.js'), 'utf8');
  assert.ok(ctrlSrc.includes('export async function createEmptyCompanionSlot'), 'portraitController exports createEmptyCompanionSlot');
  assert.ok(ctrlSrc.includes('export async function attachUploadedPhotoToActiveCharacter'), 'portraitController exports attachUploadedPhotoToActiveCharacter');
  const faceUiSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'faceAndVoiceStudioUI.js'), 'utf8');
  assert.ok(faceUiSrc.includes("if (restoreBtn) restoreBtn.classList.add('hidden')"), 'updateReferenceUI hides restoreBtn when active reference card is visible');
});

test('v2.9.1-beta.2: unified HTML/APK AI & API Settings, data-canvas-fallback, and deepAppraisal=false default', (t) => {
  const { exports: ex } = loadRealAppHelpers({ canvasOnly: true });

  // 1. hasCanvasFallback detects canvasOnly/canvasFallback
  assert.equal(ex.hasCanvasFallback(), true, 'hasCanvasFallback detects canvasOnly/canvasFallback');

  // 2. deepAppraisal defaults strictly to false
  assert.equal(ex.aiConfig.deepAppraisal, false, 'aiConfig.deepAppraisal defaults to false');

  // 3. OpenAI/Claude providers and keys persist even when Canvas fallback is present
  ex.saveAiConfig({
    provider: 'openai',
    chatModel: 'gpt-4o-mini',
    baseUrl: 'https://openrouter.ai/api/v1',
    apiKeys: { gemini: '', openai: 'sk-test-123', anthropic: '' },
  });
  const reloaded = ex.loadAiConfig();
  assert.equal(reloaded.provider, 'openai', 'HTML build persists non-Gemini chat provider');
  assert.equal(reloaded.apiKeys.openai, 'sk-test-123', 'HTML build persists OpenAI API key');

  // 4. Canvas fallback still resolves Gemini requests when Gemini key & custom URL are blank
  ex.saveAiConfig({ provider: 'gemini', chatModel: 'gemini-3-flash-preview', baseUrl: '', apiKeys: { gemini: '', openai: '', anthropic: '' } });
  const req = ex.resolveGeminiRequest('gemini-3-flash-preview');
  assert.equal(req.source, 'canvas');

  // 5. data-canvas-fallback="true" in single-file HTML
  const distHtml = readDistHtmlIfBuilt(t);
  if (!distHtml) return;
  assert.ok(distHtml.includes('data-canvas-fallback="true"'), 'dist single-file HTML uses data-canvas-fallback="true"');
});

test('v2.9.1-beta.2: decoupled Portrait Image Provider (Gemini / OpenAI / OpenRouter / Off)', async () => {
  const calls = [];
  const sampleB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const mockFetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    if (url.includes('openrouter.ai/api/v1/chat/completions')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { images: [{ image_url: { url: `data:image/png;base64,${sampleB64}` } }] } }] }),
      };
    }
    if (url.includes('/images/generations')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: [{ b64_json: sampleB64 }] }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: sampleB64 } }] } }] }),
    };
  };

  const { exports: ex } = loadRealAppHelpers({ fetchImpl: mockFetch, canvasOnly: true });

  // 1. Chat = OpenAI, Image = Gemini works
  const geminiOut = await ex.generatePortraitImageDataUrl({
    promptText: 'smile',
    cfg: { provider: 'openai', imageProvider: 'gemini', imageModel: 'gemini-3.1-flash-image', apiKeys: { gemini: '', openai: 'sk-chat', anthropic: '' } },
  });
  assert.ok(geminiOut.startsWith('data:image/png;base64,'));
  assert.ok(calls[0].url.includes('generativelanguage.googleapis.com'));

  // 2. OpenAI /images/generations
  const oaiOut = await ex.generatePortraitImageDataUrl({
    promptText: 'smile',
    cfg: { provider: 'openai', imageProvider: 'openai', imageModel: 'gpt-image-1', apiKeys: { gemini: '', openai: 'sk-img', anthropic: '' } },
  });
  assert.ok(oaiOut.startsWith('data:image/png;base64,'));
  assert.ok(calls[1].url.endsWith('/images/generations'));

  // 3. OpenRouter multimodal /chat/completions
  const orOut = await ex.generatePortraitImageDataUrl({
    promptText: 'smile',
    refObj: { dataUrl: `data:image/png;base64,${sampleB64}` },
    cfg: { provider: 'openai', imageProvider: 'openai', imageBaseUrl: 'https://openrouter.ai/api/v1', imageModel: 'google/gemini-2.5-flash-image-preview', apiKeys: { gemini: '', openai: 'or-key', anthropic: '' } },
  });
  assert.ok(orOut.startsWith('data:image/png;base64,'));
  assert.ok(calls[2].url.includes('openrouter.ai/api/v1/chat/completions'));

  // 4. Off disables image generation
  assert.equal(ex.hasImageGenerationCapability({ imageProvider: 'off' }), false);
});

test('v2.9.1-beta.2: ALICEPACK1P multi-part <=90k char round-trip, non-hidden copyTextWithFallback & Clean Frame', async () => {
  const { exports: ex } = loadRealAppHelpers();

  const big = 'ALICEPACK1:' + 'A'.repeat(185000);
  const parts = Array.from(ex.splitPackClipboardText(big, 90000));
  assert.equal(parts.length, 3, '185k char payload splits into 3 parts <= 90k chars each');
  assert.ok(parts.every((p) => p.length <= 90000), 'every part is <= 90,000 chars');

  // Reassemble even when pasted out of order
  const reordered = `${parts[2]}\n${parts[0]}\n${parts[1]}`;
  const decoded = ex.decodePackClipboardText(reordered);
  assert.ok(decoded instanceof Uint8Array || decoded.length > 0);

  const settingsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'settingsAndBackupBindings.js'), 'utf8');
  assert.ok(settingsSrc.includes('isElementVisible(visibleTextarea)'), 'copyTextWithFallback checks visibility before selecting');
  assert.ok(publicAppSource.includes('btn-selfie-clean-frame') && publicAppSource.includes('clean-frame-mode'), 'Clean Frame selfie toggle present');
});

test('v2.9.1-beta.2: off-center #portrait-loader, landmark invariance against waving/raised hands & humanized offline memories', () => {
  const { exports: ex } = loadRealAppHelpers();

  // 1. #portrait-loader is anchored top-left in CSS and NOT projected onto _overlayMidVec
  assert.ok(publicCss.includes('top: calc(var(--safe-top) + 58px);'), 'portrait-loader anchored top-left below #top-hud');
  const overlaysSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'toastAndOverlaysUI.js'), 'utf8');
  assert.ok(!overlaysSrc.includes('_overlayMidVec.project'), 'update3DOverlays no longer projects portrait-loader over Alice center');

  // 2. Synthetic alpha mask (64x64): torso centered at x=32, head dome at y=10..22, plus a thin raised hand finger at y=3..9, x=46
  const w = 64; const h = 64;
  const mask = new Float32Array(w * h);
  for (let y = 10; y < 22; y++) {
    for (let x = 23; x <= 41; x++) mask[y * w + x] = 1.0; // head
  }
  for (let y = 22; y < 56; y++) {
    for (let x = 16; x <= 48; x++) mask[y * w + x] = 1.0; // shoulders & torso
  }
  // Thin raised finger above head outside torso corridor & asymmetric waving hand beside right cheek
  for (let y = 3; y < 10; y++) mask[y * w + 50] = 1.0;
  for (let y = 13; y < 18; y++) {
    for (let x = 42; x <= 55; x++) mask[y * w + x] = 1.0;
  }
  const lm = ex.measurePortraitLandmarks(mask, w, h);
  assert.ok(lm, 'landmarks detected');
  assert.ok(lm.crownY >= 0.14 && lm.crownY <= 0.18, `raised finger did not hijack crownY (got ${lm.crownY})`);
  assert.ok(lm.headW >= 0.20 && lm.headW <= 0.33, `bilateral clamp kept headW bounded (got ${lm.headW})`);

  // 3. humanizeMemoryForDialogue grammaticalizes third-person DB facts and skips name declarations
  assert.equal(ex.humanizeMemoryForDialogue("User's name is Alex", 'Alex'), '');
  assert.equal(ex.humanizeMemoryForDialogue('User likes matcha lattes'), 'you enjoy matcha lattes');
  assert.equal(ex.humanizeMemoryForDialogue('Studying calculus'), "you're studying calculus");
  assert.equal(ex.humanizeMemoryForDialogue('User issued a challenge'), '');
});

test('v2.9.1-beta.3: deterministic 48k pack split, zero-newline concatenation, stateful ingestPackClipboardText & Reference Photo install', () => {
  const { exports: ex } = loadRealAppHelpers();

  // 1. Explicit 48,000-char split and deterministic packId across calls
  const sampleBytes = new Uint8Array(42000);
  for (let i = 0; i < sampleBytes.length; i++) sampleBytes[i] = (i * 31) & 0xff;
  const clip = ex.encodePackClipboardText(sampleBytes);
  const partsA = Array.from(ex.splitPackClipboardText(clip, 48000));
  const partsB = Array.from(ex.splitPackClipboardText(clip, 48000));
  assert.ok(partsA.length >= 2, `56k char clip splits into >=2 parts under 48k limit (got ${partsA.length})`);
  assert.ok(partsA.every((p) => p.length <= 48000), 'every part <= 48,000 chars');
  assert.deepEqual(partsA, partsB, 'packId and parts are deterministic across repeated calls');

  // 2. Concatenating parts with ZERO whitespace/newlines decodes cleanly without greedy Base64 header swallowing
  const zeroNewlineJoined = partsA.join('');
  const decodedConcat = ex.decodePackClipboardText(zeroNewlineJoined);
  assert.deepEqual(Array.from(decodedConcat), Array.from(sampleBytes));

  // 3. Stateful ingestPackClipboardText: sequential (Part 1 -> Part 2) and out-of-order (Part 2 -> Part 1)
  ex.resetPendingPackParts();
  const r1 = ex.ingestPackClipboardText(partsA[0]);
  assert.equal(r1.complete, false);
  assert.equal(r1.receivedCount, 1);
  assert.equal(r1.total, partsA.length);
  const r2 = ex.ingestPackClipboardText(partsA[1]);
  assert.equal(r2.complete, true);
  assert.deepEqual(Array.from(r2.zipBytes), Array.from(sampleBytes));

  // Out-of-order (Part 2 then Part 1)
  ex.resetPendingPackParts();
  const o1 = ex.ingestPackClipboardText(partsA[1]);
  assert.equal(o1.complete, false);
  const o2 = ex.ingestPackClipboardText(partsA[0]);
  assert.equal(o2.complete, true);
  assert.deepEqual(Array.from(o2.zipBytes), Array.from(sampleBytes));

  // 4. importPortraitPackFromSource installs base/reference.* onto custom companions and calls updateReferenceUI
  const bridgeSrc = fs.readFileSync(path.join(rootDir, 'src', 'character', 'portraitPackBridge.js'), 'utf8');
  assert.ok(bridgeSrc.includes("charId !== 'alice'"), 'importPortraitPackFromSource installs base photo onto custom companions');
  assert.ok(bridgeSrc.includes('appHooks.updateReferenceUI?.()'), 'importPortraitPackFromSource refreshes Reference UI');
  assert.ok(publicHtml.includes('id="pack-paste-status"'), 'public/index.html includes #pack-paste-status');
});

test('v2.9.1-beta.4: 18k Gboard-safe pack parts, 20k truncation guard, AndroidBridge clipboard & single-press Key R camera reset', () => {
  const { exports: ex } = loadRealAppHelpers();

  // 1. Default splitPackClipboardText maxChars is 18,000 (< Gboard 20,000-char chip limit) with deterministic packId
  const sampleBytes = new Uint8Array(42000);
  for (let i = 0; i < sampleBytes.length; i++) sampleBytes[i] = (i * 19 + 7) & 0xff;
  const clip = ex.encodePackClipboardText(sampleBytes);
  const partsA = Array.from(ex.splitPackClipboardText(clip));
  const partsB = Array.from(ex.splitPackClipboardText(clip));
  assert.ok(partsA.length >= 3, `56k char clip splits into >=3 parts under 18k default (got ${partsA.length})`);
  assert.ok(partsA.every((p) => p.length <= 18000), 'every default part <= 18,000 chars');
  assert.deepEqual(partsA, partsB, '18k parts and packId remain deterministic');

  ex.resetPendingPackParts();
  let finalRes = null;
  for (const part of partsA) finalRes = ex.ingestPackClipboardText(part);
  assert.equal(finalRes?.complete, true);
  assert.deepEqual(Array.from(finalRes.zipBytes), Array.from(sampleBytes));

  // 2. Exact 20,000-char Gboard paste truncation throws actionable error
  const truncSingle = `ALICEPACK1:${'A'.repeat(20000 - 'ALICEPACK1:'.length)}`;
  assert.equal(truncSingle.length, 20000);
  assert.throws(() => ex.decodePackClipboardText(truncSingle), /Gboard truncated paste at 20,000 chars/);
  const truncPart = `ALICEPACK1P:deadbeef:1/3:${'B'.repeat(20000 - 'ALICEPACK1P:deadbeef:1/3:'.length)}`;
  assert.equal(truncPart.length, 20000);
  assert.throws(() => ex.ingestPackClipboardText(truncPart), /Gboard truncated paste at 20,000 chars/);

  // 3. Native AndroidBridge clipboard methods + JS preference for AndroidBridge.getClipboardText()
  const mainActivitySrc = fs.readFileSync(path.join(rootDir, 'android', 'java', 'com', 'alicestudyroom', 'app', 'MainActivity.java'), 'utf8');
  assert.ok(mainActivitySrc.includes('public String getClipboardText()'), 'MainActivity exposes AndroidBridge.getClipboardText()');
  assert.ok(mainActivitySrc.includes('public boolean setClipboardText(String label, String text)'), 'MainActivity exposes AndroidBridge.setClipboardText()');
  const bindingsSrc = `${fs.readFileSync(path.join(rootDir, 'src', 'ui', 'settingsAndBackupBindings.js'), 'utf8')}\n${fs.readFileSync(path.join(rootDir, 'src', 'ui', 'packAndAiBindings.js'), 'utf8')}`;
  assert.ok(bindingsSrc.includes('window.AndroidBridge.getClipboardText()'), 'pastePackBtn reads AndroidBridge.getClipboardText() first');
  assert.ok(bindingsSrc.includes('window.AndroidBridge.setClipboardText('), 'copyTextWithFallback uses AndroidBridge.setClipboardText() first');

  // 4. Single-press Key R camera reset clears keyboard orbit velocities and targets desk
  const orbitState = ex.createKeyboardOrbitState();
  orbitState.heldKeys.add('left');
  orbitState.heldKeys.add('zoomIn');
  orbitState.velAzimuth = 0.9;
  orbitState.velPolar = -0.4;
  orbitState.velZoom = 0.3;
  ex.resetKeyboardOrbitVelocity(orbitState);
  assert.equal(orbitState.heldKeys.size, 0, 'heldKeys cleared');
  assert.equal(orbitState.velAzimuth, 0, 'velAzimuth zeroed');
  assert.equal(orbitState.velPolar, 0, 'velPolar zeroed');
  assert.equal(orbitState.velZoom, 0, 'velZoom zeroed');

  const sceneSrc = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'studyRoomV2.js'), 'utf8');
  assert.ok(sceneSrc.includes('resetKeyboardOrbitVelocity(keyboardOrbit, controls)'), 'transitionCamera clears keyboard orbit velocity and flushes controls damping');
  assert.ok(!sceneSrc.includes('else if (!camAnim.active)'), 'animate() must NEVER skip controls.update() during camAnim');
  assert.ok(/function resetCameraToDefault\(\)[\s\S]*transitionCamera\('desk'/.test(sceneSrc), 'resetCameraToDefault() targets desk');
});

test('v2.9.1-beta.5: smooth OrbitControls.update(), damping flush, scroll-safe 2-dropdown pack modal & 74-pose 2-outfit merge', async () => {
  const { exports: ex } = loadRealAppHelpers();

  // 1. resetKeyboardOrbitVelocity flushes OrbitControls damping cleanly once and restores enableDamping
  const orbitState = ex.createKeyboardOrbitState();
  orbitState.heldKeys.add('right');
  orbitState.velAzimuth = 0.6;
  const dampingDuringUpdate = [];
  const fakeControls = {
    enableDamping: true,
    update() {
      dampingDuringUpdate.push(this.enableDamping);
    },
  };
  ex.resetKeyboardOrbitVelocity(orbitState, fakeControls);
  assert.deepEqual(dampingDuringUpdate, [false], 'controls.update() ran once with enableDamping=false to flush inertia');
  assert.equal(fakeControls.enableDamping, true, 'enableDamping restored to true');
  assert.equal(orbitState.heldKeys.size, 0);
  assert.equal(orbitState.velAzimuth, 0);

  // 2. studyRoomV2.js calls controls.update() unconditionally in non-keyboard branch and stays <= 1,195 lines
  const sceneSrc = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'studyRoomV2.js'), 'utf8');
  const sceneLines = sceneSrc.split('\n').length;
  assert.ok(sceneLines <= 1195, `studyRoomV2.js must stay <= 1195 lines (got ${sceneLines})`);
  assert.ok(/if \(kbOrbitStep\.active\)[\s\S]*?\}\s*else\s*\{\s*controls\.update\(\);/.test(sceneSrc), 'animate() runs controls.update() during camAnim');

  // 3. #pack-card-modal is scroll-safe (max-h-[85dvh] + overflow-y-auto), uses 2-dropdown + 1-action UI, and has ZERO multi-part button walls
  const modalSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'secondaryModals.js'), 'utf8');
  const bindingsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'packAndAiBindings.js'), 'utf8');
  assert.ok(modalSrc.includes('max-h-[85dvh]'), '#pack-card-modal caps height at 85dvh');
  assert.ok(modalSrc.includes('overflow-y-auto custom-scroll'), '#pack-card-modal body scrolls cleanly');
  for (const id of ['pack-export-scope-select', 'pack-export-method-select', 'pack-export-hint', 'btn-run-pack-export', 'btn-close-pack-card']) {
    assert.ok(modalSrc.includes(`id="${id}"`), `secondaryModals.js includes #${id}`);
  }
  assert.ok(!modalSrc.includes('id="pack-card-parts"'), 'multi-part button container removed from secondaryModals.js');
  assert.ok(!bindingsSrc.includes('Gboard Part'), 'multi-part Gboard Part button wall removed from settingsAndBackupBindings.js');
  assert.ok(bindingsSrc.includes('380000'), '380k single-clipboard guardrail active');

  // 4. Outfit-scoped export (red 37 poses + cream 37 poses) imports & merges cleanly into 74 total poses
  const bridgeSrc = fs.readFileSync(path.join(rootDir, 'src', 'character', 'portraitPackBridge.js'), 'utf8');
  const mockDb = new Map();
  const basePngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const makeFakeDataUrl = (seed) => `data:image/webp;base64,${ex.bytesToBase64(new Uint8Array([0x52, 0x49, 0x46, 0x46, seed & 0xff, (seed >> 8) & 0xff, 1, 2]))}`;

  const bridgeSandbox = {
    TextEncoder,
    TextDecoder,
    Uint8Array,
    Date,
    Math,
    JSON,
    Array,
    Object,
    Map,
    Set,
    Promise,
    state: ex.state,
    appHooks: {},
    ALL_EXPRESSIONS: ex.ALL_EXPRESSIONS,
    DEFAULT_ALICE_APPEARANCE_PROMPT: ex.DEFAULT_ALICE_APPEARANCE_PROMPT,
    resolveCharacterOutfits: ex.resolveCharacterOutfits,
    resolveOutfitMeta: ex.resolveOutfitMeta,
    buildRecoveredOutfitEntry: ex.buildRecoveredOutfitEntry,
    sanitizeExpressionPromptForCustomRef: ex.sanitizeExpressionPromptForCustomRef,
    matchPortraitFilenameToKey: ex.matchPortraitFilenameToKey,
    upsertActiveCharacterOutfit: ex.upsertActiveCharacterOutfit,
    saveSessionState: () => true,
    processPortraitCutout: ex.processPortraitCutout,
    DEFAULT_REFERENCE_DATA_URL: ex.DEFAULT_REFERENCE_DATA_URL,
    getActiveCharacterId: () => 'custom_test',
    getActiveCharacterProfile: () => ({ id: 'custom_test', name: 'Mina' }),
    getCacheKey: (outfit, exprKey, refId, charId) => `${charId}::${refId}::${outfit}::${exprKey}`,
    expressionCache: {
      map: new Map(),
      setGenerated(k, v) { this.map.set(k, v); },
    },
    saveCharacterBasePhotoToDB: async () => {},
    loadCharacterBasePhotoFromDB: async () => ({ dataUrl: `data:image/png;base64,${ex.bytesToBase64(basePngBytes)}` }),
    saveCharacterPortraitToDB: async (charId, outfit, exprKey, rec) => {
      mockDb.set(`${charId}::${outfit}::${exprKey}`, { charId, outfit, exprKey, ...rec });
    },
    loadCharacterPortraitsFromDB: async (charId) => Array.from(mockDb.values()).filter((r) => r.charId === charId),
    encodeStoreZip: ex.encodeStoreZip,
    embedZipInPngCard: ex.embedZipInPngCard,
    detectAndUnpackPortraitContainer: ex.detectAndUnpackPortraitContainer,
    bytesToBase64: ex.bytesToBase64,
    base64ToBytes: ex.base64ToBytes,
    bytesToDataUrl: (bytes, mime = 'image/webp') => `data:${mime};base64,${ex.bytesToBase64(bytes)}`,
    encodePackClipboardText: ex.encodePackClipboardText,
    Image: class { set src(_) { if (this.onerror) this.onerror(); } },
  };
  const strippedBridge = stripModuleSyntax(bridgeSrc);
  vm.runInNewContext(`${strippedBridge}\nglobalThis.__BRIDGE__ = { getGeneratedPoseCountsByOutfit, buildActiveCharacterPackZip, importPortraitPackFromSource };`, bridgeSandbox);
  const bridge = bridgeSandbox.__BRIDGE__;

  // Seed 37 red + 37 cream poses (74 total)
  for (let i = 0; i < 37; i++) {
    mockDb.set(`custom_test::red::pose_${i}`, { charId: 'custom_test', outfit: 'red', exprKey: `pose_${i}`, dataUrl: makeFakeDataUrl(i + 1) });
    mockDb.set(`custom_test::cream::pose_${i}`, { charId: 'custom_test', outfit: 'cream', exprKey: `pose_${i}`, dataUrl: makeFakeDataUrl(i + 101) });
  }
  const counts = await bridge.getGeneratedPoseCountsByOutfit('custom_test');
  assert.equal(counts.total, 74);
  assert.equal(counts.byOutfit.red, 37);
  assert.equal(counts.byOutfit.cream, 37);

  const redPack = await bridge.buildActiveCharacterPackZip({ outfitFilter: 'red' });
  const creamPack = await bridge.buildActiveCharacterPackZip({ outfitFilter: 'cream' });
  assert.equal(redPack.manifest.poseCount, 37);
  assert.equal(creamPack.manifest.poseCount, 37);
  assert.ok(redPack.manifest.portraits.every((p) => p.outfit === 'red'));
  assert.ok(creamPack.manifest.portraits.every((p) => p.outfit === 'cream'));

  // Clear DB (simulating fresh target APK) and import red then cream -> verify 74 merged poses!
  mockDb.clear();
  bridgeSandbox.expressionCache.map.clear();
  const resRed = await bridge.importPortraitPackFromSource(redPack.zipBytes);
  assert.equal(resRed.importedCount, 37);
  const resCream = await bridge.importPortraitPackFromSource(creamPack.zipBytes);
  assert.equal(resCream.importedCount, 37);

  const mergedCounts = await bridge.getGeneratedPoseCountsByOutfit('custom_test');
  assert.equal(mergedCounts.total, 74, 'importing red then cream preserves all 74 poses without wiping earlier outfit');
  assert.equal(mergedCounts.byOutfit.red, 37);
  assert.equal(mergedCounts.byOutfit.cream, 37);
});

test('Milestone 4c (v2.9.2-beta.1): <1,200-line headroom (<=960 splits), 3-sheet bindResizableSheet & active-sheet getLandscapeSheetWidthPx', (t) => {
  // 1. Headroom check across EVERY src/**/*.js file + Split A & Split B <= 960 lines
  const walkJs = (dir) => {
    const res = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) res.push(...walkJs(full));
      else if (entry.name.endsWith('.js')) res.push(full);
    }
    return res;
  };
  const allSrcJs = walkJs(path.join(rootDir, 'src'));
  assert.ok(allSrcJs.length >= 36, 'modular src tree has all extracted modules');
  for (const file of allSrcJs) {
    const rel = path.relative(rootDir, file);
    const lines = fs.readFileSync(file, 'utf8').split('\n').length;
    assert.ok(lines < 1200, `${rel} must stay < 1,200 lines (got ${lines})`);
  }
  const roomV2Lines = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'studyRoomV2.js'), 'utf8').split('\n').length;
  const persistLines = fs.readFileSync(path.join(rootDir, 'src', 'character', 'statePersistence.js'), 'utf8').split('\n').length;
  assert.ok(roomV2Lines <= 960, `studyRoomV2.js Split A must stay <= 960 lines (got ${roomV2Lines})`);
  assert.ok(persistLines <= 960, `statePersistence.js Split B must stay <= 960 lines (got ${persistLines})`);

  // 2. All 3 sheets have interactive capsule handles & bindResizableSheet wiring
  for (const id of ['chat-drag-handle', 'face-drag-handle', 'room-drag-handle']) {
    assert.ok(publicHtml.includes(`id="${id}"`), `public/index.html has interactive #${id}`);
  }
  const bindingsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'sheetAndShortcutBindings.js'), 'utf8');
  assert.ok(bindingsSrc.includes('export function bindResizableSheet('), 'shared bindResizableSheet() exported');
  assert.ok(bindingsSrc.includes('bindAllResizableSheets'), 'all 3 sheets bound via bindAllResizableSheets()');
  assert.ok(publicCss.includes('--active-side-width'), 'app.css uses --active-side-width across side-by-side landscape sheets');

  // 3. Unified shared sheet sizing across 'chat', 'face', and 'room' + clean session persistence
  const { exports: ex } = loadRealAppHelpers({ innerWidth: 1440, innerHeight: 900 });
  ex.state.activeSheet = 'face';
  ex.setSheetLayoutState('face', { landscapePreset: 'wide', widthPx: null, widthRatio: null });
  assert.equal(ex.getLandscapeSheetWidthPx(), 600, 'active face wide preset returns 600px');
  assert.equal(ex.getSheetLayoutState('chat').landscapePreset, 'wide', 'shared layout syncs face -> chat');
  assert.equal(ex.getSheetLayoutState('room').landscapePreset, 'wide', 'shared layout syncs face -> room');

  ex.setSheetLayoutState('face', { widthPx: 518, widthRatio: 0.3597 });
  assert.equal(ex.getLandscapeSheetWidthPx(), 518, 'active face dragged widthPx returns 518px');

  ex.state.activeSheet = 'room';
  assert.equal(ex.getLandscapeSheetWidthPx(), 518, 'switching from face to room keeps identical width without jumping');
  ex.setSheetLayoutState('room', { landscapePreset: 'narrow', widthPx: null, widthRatio: null });
  assert.equal(ex.getLandscapeSheetWidthPx(), 320, 'active room narrow preset returns 320px');
  assert.equal(ex.getSheetLayoutState('chat').landscapePreset, 'narrow', 'shared layout syncs room -> chat');
  ex.setSheetLayoutState('room', { widthPx: 396, widthRatio: 0.275 });
  assert.equal(ex.getLandscapeSheetWidthPx(), 396, 'active room dragged widthPx returns 396px');

  const snap = ex.buildSessionPayload();
  assert.equal(snap.chatWidthPx, 396, 'shared dragged width persists in session payload');
  assert.equal(snap.sheetLayouts.face.widthPx, 396, 'face sheetLayouts mirrors shared width in session payload');
  assert.equal(snap.sheetLayouts.room.widthPx, 396, 'room sheetLayouts mirrors shared width in session payload');
  const migrated = ex.migrateSessionPayload(snap);
  assert.equal(migrated.sheetLayouts.face.widthPx, 396);
  assert.equal(migrated.sheetLayouts.room.landscapePreset, 'narrow');

  // 4. Flattened single-file <script type="module"> parses cleanly with zero duplicate top-level identifiers
  const distHtml = readDistHtmlIfBuilt(t);
  if (!distHtml) return;
  const modMatch = distHtml.match(/<script\b[^>]*type="module"[^>]*>([\s\S]*?)<\/script>/);
  assert.ok(modMatch && modMatch[1].length > 50000, 'single-file HTML contains flattened module bundle');
  const strippedMod = modMatch[1].replace(/^import\s[^\n]+$/gm, '');
  assert.doesNotThrow(() => new vm.Script(strippedMod), 'flattened single-file module bundle has zero SyntaxError / duplicate identifiers');
});

test('Milestone 4c (v2.9.2-beta.1): HUD de-duplication, Quick Guide pill, zero Face & Pack leftovers, custom Remove Photo & data-default slider reset', async () => {
  // 1. HUD de-duplication: #btn-top-selfie removed; #btn-top-mode & #btn-open-memory-chat preserved; #btn-top-identity wired to Quick Guide
  assert.ok(!publicHtml.includes('id="btn-top-selfie"'), '#btn-top-selfie removed from #top-hud');
  const eventsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'eventBindings.js'), 'utf8');
  assert.ok(!eventsSrc.includes('btn-top-selfie'), '#btn-top-selfie listener removed from eventBindings.js');
  assert.ok(publicHtml.includes('id="btn-top-mode"'), '#btn-top-mode explicitly preserved in #top-hud');
  assert.ok(publicHtml.includes('id="btn-open-memory-chat"'), '#btn-open-memory-chat explicitly preserved in #sheet-chat');
  assert.ok(publicHtml.includes('Guide &amp; Companions'), '#btn-top-identity subtitle updated to Guide & Companions');
  const bindingsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'sheetAndShortcutBindings.js'), 'utf8');
  assert.ok(bindingsSrc.includes("getElementById('btn-top-identity')") && bindingsSrc.includes('openQuickGuideModal()'), '#btn-top-identity opens Quick Guide modal');

  // 2. Zero leftover "Face & Pack" strings across UI & catalog/controller
  const catalogSrc = fs.readFileSync(path.join(rootDir, 'src', 'character', 'aliceCatalog.js'), 'utf8');
  const controllerSrc = fs.readFileSync(path.join(rootDir, 'src', 'character', 'portraitController.js'), 'utf8');
  assert.ok(!publicHtml.includes('Face &amp; Pack') && !publicHtml.includes('Face & Pack'), 'public/index.html has zero Face & Pack leftovers');
  assert.ok(publicHtml.includes('Appearance &amp; Poses'), 'public/index.html inner studio tab renamed to Appearance & Poses');
  assert.ok(!catalogSrc.includes('Face & Pack'), 'aliceCatalog.js greeting updated from Face & Pack to Character');
  assert.ok(!controllerSrc.includes('Face & Pack'), 'portraitController.js retry toast updated from Face & Pack to Character');

  // 3. Non-destructive custom companion Remove Photo behavior
  const faceUiSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'faceAndVoiceStudioUI.js'), 'utf8');
  assert.ok(faceUiSrc.includes("'Remove Photo'") && faceUiSrc.includes("getElementById('btn-clear-ref')"), '#btn-clear-ref dynamically labeled Remove Photo on custom companions');
  const { exports: ex } = loadRealAppHelpers({ includePortraitController: true });
  const customRec = ex.createCustomCharacterSlot({ name: 'Rina', photoName: 'rina.webp' });
  const cid = customRec.profile.id;
  await ex.saveCharacterBasePhotoToDB(cid, { name: 'rina.webp', mimeType: 'image/webp', dataUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=' });
  ex.state.referencePhoto = { id: `base_${cid}`, name: 'rina.webp', dataUrl: 'data:image/webp;base64,AAAA', isDefault: false };
  const rmRes = await ex.removeReferencePhotoFromActiveCharacter();
  assert.equal(rmRes.action, 'removed_custom_photo');
  assert.equal(ex.getActiveCharacterId(), cid, 'Remove Photo keeps custom companion active (does NOT switch back to alice)');
  assert.ok(Boolean(ex.state.characters[cid]), 'Remove Photo does NOT delete custom companion slot');
  assert.equal(ex.state.referencePhoto, null, 'Remove Photo clears state.referencePhoto');
  assert.equal(await ex.loadCharacterBasePhotoFromDB(cid), null, 'Remove Photo clears stored base photo for custom companion');

  // 4. Every <input type="range"> across public/index.html & secondaryModals.js has data-default="..."
  const modalSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'secondaryModals.js'), 'utf8');
  const expectedDefaults = {
    'slider-tolerance': '48',
    'slider-feather': '2',
    'slider-scale': '1.00',
    'slider-voffset': '0.00',
    'slider-curve': '0.08',
    'ai-temp-slider': '0.85',
    'ai-tokens-slider': '600',
    'slider-music-vol': '0.85',
    'slider-rain-vol': '0.70',
    'slider-mixer-voice-vol': '0.50',
    'slider-foley-vol': '0.75',
    'trait-slider-warmth': '65',
    'trait-slider-energy': '55',
    'trait-slider-calmness': '55',
    'trait-slider-sensitivity': '50',
  };
  const allRangeTags = [...publicHtml.matchAll(/<input\b[^>]*type="range"[^>]*>/g), ...modalSrc.matchAll(/<input\b[^>]*type="range"[^>]*>/g)];
  assert.equal(allRangeTags.length, Object.keys(expectedDefaults).length, 'all 15 range sliders accounted for');
  for (const [tag] of allRangeTags) {
    const id = tag.match(/id="([^"]+)"/)?.[1];
    const def = tag.match(/data-default="([^"]+)"/)?.[1];
    assert.ok(id && id in expectedDefaults, `unexpected range slider id: ${id}`);
    assert.equal(def, expectedDefaults[id], `slider #${id} must declare data-default="${expectedDefaults[id]}"`);
  }

  // Execute real resetRangeSliderToDefault() helper
  const fnStart = bindingsSrc.indexOf('export function resetRangeSliderToDefault(');
  const fnEnd = bindingsSrc.indexOf('\nexport function bindSliderDoubleTapReset(');
  assert.ok(fnStart >= 0 && fnEnd > fnStart);
  const firedEvents = [];
  const sliderCtx = {
    Event: class { constructor(type, opts) { this.type = type; this.bubbles = opts?.bubbles; } },
    audioEngine: { playClick() {} },
    showToast() {},
  };
  vm.runInNewContext(`${bindingsSrc.slice(fnStart, fnEnd).replace(/^export /, '')}\nglobalThis.resetRangeSliderToDefault = resetRangeSliderToDefault;`, sliderCtx);
  const fakeSlider = {
    tagName: 'INPUT',
    type: 'range',
    value: '0.25',
    dataset: { default: '0.85' },
    dispatchEvent(ev) { firedEvents.push(ev.type); },
  };
  assert.equal(sliderCtx.resetRangeSliderToDefault(fakeSlider), true);
  assert.equal(fakeSlider.value, '0.85');
  assert.deepEqual(firedEvents, ['input', 'change']);
});

test('Milestone 4c (v2.9.2-beta.1): Desktop shortcuts, #quick-guide-modal, desk tuck/feathering, fluffy steam, Adaptive Icon safe-zone & 2-tap laptop/notebook', () => {
  // 1. Desktop keyboard shortcut mapper (new + preserved keys + modifier guards + Selfie Space shutter)
  const bindingsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'sheetAndShortcutBindings.js'), 'utf8');
  const mapStart = bindingsSrc.indexOf('export function resolveDesktopShortcutAction(');
  const mapEnd = bindingsSrc.indexOf('\nfunction isEditableElement(');
  assert.ok(mapStart >= 0 && mapEnd > mapStart);
  const kbCtx = {};
  vm.runInNewContext(`${bindingsSrc.slice(mapStart, mapEnd).replace(/^export /, '')}\nglobalThis.resolveDesktopShortcutAction = resolveDesktopShortcutAction;`, kbCtx);
  const resolveKey = kbCtx.resolveDesktopShortcutAction;

  assert.equal(resolveKey({ key: 'p', code: 'KeyP' }), 'toggle_selfie');
  assert.equal(resolveKey({ key: ' ', code: 'Space' }, { selfieActive: true }), 'selfie_snap');
  assert.equal(resolveKey({ key: ' ', code: 'Space' }, { selfieActive: false }), null, 'Space ignored outside Selfie mode');
  assert.equal(resolveKey({ key: 'c', code: 'KeyC' }), 'toggle_chat');
  assert.equal(resolveKey({ key: '/', code: 'Slash', shiftKey: false }), 'focus_chat');
  assert.equal(resolveKey({ key: 'k', code: 'KeyK' }), 'toggle_character');
  assert.equal(resolveKey({ key: 'o', code: 'KeyO' }), 'toggle_room');
  assert.equal(resolveKey({ key: ',', code: 'Comma' }), 'toggle_settings');
  assert.equal(resolveKey({ key: 'l', code: 'KeyL' }), 'toggle_lamp');
  assert.equal(resolveKey({ key: 'f', code: 'KeyF' }), 'toggle_fairy');
  assert.equal(resolveKey({ key: 'n', code: 'KeyN' }), 'cycle_rain');
  assert.equal(resolveKey({ key: 'v', code: 'KeyV' }), 'toggle_voice');
  assert.equal(resolveKey({ key: '?', code: 'Slash', shiftKey: true }), 'toggle_guide');
  assert.equal(resolveKey({ key: 'Escape' }), 'back');
  assert.equal(resolveKey({ key: 'p', code: 'KeyP', ctrlKey: true }), null, 'ctrl+P blocked');
  assert.equal(resolveKey({ key: 'k', code: 'KeyK', metaKey: true }), null, 'meta+K blocked');

  // Scroll-safe #quick-guide-modal & #study-prop-modal
  const modalSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'secondaryModals.js'), 'utf8');
  assert.ok(modalSrc.includes('id="quick-guide-modal"') && modalSrc.includes('id="quick-guide-companions"'), '#quick-guide-modal with companion switcher present');
  assert.ok(modalSrc.includes('id="btn-open-quick-guide-settings"'), 'Settings includes ? Quick Guide launcher button');
  assert.ok(modalSrc.includes('id="study-prop-modal"'), '#study-prop-modal present for 2-tap laptop/notebook hooks');
  const qgIdx = modalSrc.indexOf('id="quick-guide-modal"');
  const qgSlice = modalSrc.slice(qgIdx, modalSrc.indexOf('id="study-prop-modal"', qgIdx));
  assert.ok(qgSlice.includes('max-h-[85dvh]') && qgSlice.includes('flex-col') && qgSlice.includes('overflow-y-auto custom-scroll'), '#quick-guide-modal is scroll-safe');

  // 2. Waist/abdomen desk tuck + bottom-edge shader feathering + chair clearance
  const shaderSrc = fs.readFileSync(path.join(rootDir, 'src', 'shaders', 'alice25DShader.js'), 'utf8');
  const roomV2Src = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'studyRoomV2.js'), 'utf8');
  const archSrc = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'studyRoomArchitecture.js'), 'utf8');
  assert.ok(shaderSrc.includes('smoothstep(0.0, 0.065, vUv.y)'), 'alice25DShader.js applies bottom-edge alpha feathering');
  assert.ok(roomV2Src.includes('alicePivotGroup.position.set(0, 0.69 + (state.verticalOffset || 0), -0.17)'), 'companion tucked cleanly behind walnut desk');
  assert.ok(archSrc.includes('chair.position.set(0, 0, -0.44)') && archSrc.includes('back.position.set(0, 0.80, -0.20)'), 'chair backrest tuned for clean clearance behind companion');

  // 3. Pre-Abyssal fluffy coffee steam with pre-allocated cloud texture (zero per-frame GC)
  const steamSrc = fs.readFileSync(path.join(rootDir, 'src', 'shaders', 'atmosphereShaders.js'), 'utf8');
  assert.ok(steamSrc.includes('createFluffySteamCloudTexture') && steamSrc.includes('_sharedFluffySteamTex'), 'fluffy steam pre-allocates shared cloud texture once');
  assert.ok(steamSrc.includes('new THREE.SpriteMaterial(') && steamSrc.includes('depthTest: true') && steamSrc.includes('depthWrite: false'), 'fluffy steam uses pre-allocated SpriteMaterial with depthTest=true & depthWrite=false');

  // 4. Android Adaptive Icon PNGs across all 5 densities + Samsung One UI safe-zone verification
  const expectedFgSizes = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 };
  for (const [density, expectedDim] of Object.entries(expectedFgSizes)) {
    const fgPath = path.join(rootDir, 'android', 'res', `mipmap-${density}`, 'ic_launcher_foreground.png');
    const legPath = path.join(rootDir, 'android', 'res', `mipmap-${density}`, 'ic_launcher.png');
    const rndPath = path.join(rootDir, 'android', 'res', `mipmap-${density}`, 'ic_launcher_round.png');
    assert.ok(fs.existsSync(fgPath) && fs.existsSync(legPath) && fs.existsSync(rndPath), `mipmap-${density} launcher PNGs exist`);
    const buf = fs.readFileSync(fgPath);
    assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `mipmap-${density} foreground is valid PNG`);
    const pngW = buf.readUInt32BE(16);
    const pngH = buf.readUInt32BE(20);
    assert.equal(pngW, expectedDim, `mipmap-${density} foreground width = ${expectedDim}`);
    assert.equal(pngH, expectedDim, `mipmap-${density} foreground height = ${expectedDim}`);
  }

  // 5. Pure 2-tap 'laptop' vs 'notebook' state machine & ghost-click guard
  const roomUiSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'roomAndStudioUI.js'), 'utf8');
  assert.ok(!roomUiSrc.includes("id === 'laptop' || id === 'notebook'"), 'combined laptop/notebook stub replaced with distinct 2-tap handlers');
  assert.ok(roomUiSrc.includes("openStudyPropPreviewModal('laptop')") && roomUiSrc.includes("openStudyPropPreviewModal('notebook')"), 'laptop & notebook open distinct Study Prop Preview hooks');
  assert.ok(roomUiSrc.includes('Tap laptop again for Study Desk preview') && roomUiSrc.includes('Tap notebook again for Schedule & Study Log'), 'distinct 1st-tap guidance hints present');

  const ttStart = roomUiSrc.indexOf('export function resolveTwoTapPropAction(');
  const ttEnd = roomUiSrc.indexOf('\nconst twoTapPropTracker');
  assert.ok(ttStart >= 0 && ttEnd > ttStart);
  const ttCtx = {};
  vm.runInNewContext(`${roomUiSrc.slice(ttStart, ttEnd).replace(/^export /, '')}\nglobalThis.resolveTwoTapPropAction = resolveTwoTapPropAction;`, ttCtx);
  const tracker = {};
  assert.deepEqual({ ...ttCtx.resolveTwoTapPropAction(tracker, 'laptop', 1000, 5500) }, { step: 1, propId: 'laptop', openModal: false });
  assert.deepEqual({ ...ttCtx.resolveTwoTapPropAction(tracker, 'laptop', 3200, 5500) }, { step: 2, propId: 'laptop', openModal: true });
  assert.deepEqual({ ...ttCtx.resolveTwoTapPropAction(tracker, 'laptop', 3800, 5500) }, { step: 1, propId: 'laptop', openModal: false }, 'resets cleanly after 2nd tap');
  assert.deepEqual({ ...ttCtx.resolveTwoTapPropAction(tracker, 'notebook', 4100, 5500) }, { step: 1, propId: 'notebook', openModal: false }, 'switching from laptop to notebook starts notebook at step 1');
  assert.deepEqual({ ...ttCtx.resolveTwoTapPropAction(tracker, 'notebook', 5900, 5500) }, { step: 2, propId: 'notebook', openModal: true }, '2nd notebook tap within 5.5s opens modal');
  assert.deepEqual({ ...ttCtx.resolveTwoTapPropAction(tracker, 'notebook', 10000, 5500) }, { step: 1, propId: 'notebook', openModal: false });
  assert.deepEqual({ ...ttCtx.resolveTwoTapPropAction(tracker, 'notebook', 16000, 5500) }, { step: 1, propId: 'notebook', openModal: false }, 'expired >5.5s window resets to step 1');
});

test('Milestone 4c Stabilization (v2.9.2-beta.2): portrait camera shift, 1-click pill cycling, Narrow chat header, 19.5:9 FOV & swivel chair', () => {
  // 1. Portrait camera shift scales smoothly with sheetHeightPx (Compact < Half < Expanded) + 19.5:9 FOV/dolly proportion preservation
  const presetsSrc = stripModuleSyntax(fs.readFileSync(path.join(rootDir, 'src', 'scene', 'roomPresets.js'), 'utf8'));
  const threeStub = {
    Vector3: class { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } },
  };
  const camCtx = { THREE: threeStub };
  vm.runInNewContext(`${presetsSrc}\nglobalThis.computeResponsiveCameraPreset = computeResponsiveCameraPreset;`, camCtx);

  const pClosed = camCtx.computeResponsiveCameraPreset({ presetName: 'desk', sheetOpen: false, mobile: true, sideBySide: false, winW: 390, winH: 844, sheetHeightPx: 0 });
  const pCompact = camCtx.computeResponsiveCameraPreset({ presetName: 'desk', sheetOpen: true, mobile: true, sideBySide: false, winW: 390, winH: 844, sheetHeightPx: 245 });
  const pHalf = camCtx.computeResponsiveCameraPreset({ presetName: 'desk', sheetOpen: true, mobile: true, sideBySide: false, winW: 390, winH: 844, sheetHeightPx: 405 });
  const pExpanded = camCtx.computeResponsiveCameraPreset({ presetName: 'desk', sheetOpen: true, mobile: true, sideBySide: false, winW: 390, winH: 844, sheetHeightPx: 620 });
  assert.ok(pCompact.target.y < pClosed.target.y, 'portrait Compact sheet shifts target down to lift Alice above sheet');
  assert.ok(pHalf.target.y < pCompact.target.y, 'portrait Half sheet shifts further than Compact');
  assert.ok(pExpanded.target.y < pHalf.target.y, 'portrait Expanded sheet lifts Alice cleanly above tall sheet');
  assert.ok(pExpanded.pos.z > pCompact.pos.z, 'portrait sheetBackZ scales smoothly with sheet height');

  // 19.5:9 ultrawide landscape (844x390, aspect=2.164 > 1.85) narrows vertical FOV & compensates Z-dolly
  const ultrawideDesk = camCtx.computeResponsiveCameraPreset({ presetName: 'desk', sheetOpen: true, sideBySide: true, compact: true, winW: 844, winH: 390, sheetWidthPx: 371 });
  const ultrawideClose = camCtx.computeResponsiveCameraPreset({ presetName: 'closeup', sheetOpen: true, sideBySide: true, compact: true, winW: 844, winH: 390, sheetWidthPx: 371 });
  const stdLandscape = camCtx.computeResponsiveCameraPreset({ presetName: 'desk', sheetOpen: true, sideBySide: true, compact: false, winW: 1440, winH: 900, sheetWidthPx: 450 });
  assert.ok(ultrawideDesk.fov >= 33 && ultrawideDesk.fov <= 36.5, `19.5:9 desk vertical FOV narrowed to 33-36.5 deg (got ${ultrawideDesk.fov})`);
  assert.ok(ultrawideClose.fov >= 33 && ultrawideClose.fov <= 36.5, `19.5:9 closeup vertical FOV narrowed to 33-36.5 deg (got ${ultrawideClose.fov})`);
  assert.ok(ultrawideDesk.pos.z > 2.2, `19.5:9 desk Z-dolly compensates narrowed FOV (got ${ultrawideDesk.pos.z})`);
  assert.equal(stdLandscape.fov, 41, '16:10 desktop landscape keeps baseline 41 deg FOV');

  // Verify apparent vertical framing height stays proportional (dist * tan(fov/2) ~= base)
  const baseHalfH = (1.84 + 0.17) * Math.tan((44 * Math.PI) / 360);
  const uwHalfH = (ultrawideDesk.pos.z + 0.17) * Math.tan((ultrawideDesk.fov * Math.PI) / 360);
  assert.ok(Math.abs(uwHalfH - baseHalfH) < 0.02, `19.5:9 Z-dolly preserves vertical scale (${uwHalfH.toFixed(3)} vs ${baseHalfH.toFixed(3)})`);

  // 2. 1-click pill cycling (resolveNextDistinctPreset) after free-drag in landscape & portrait
  const { exports: ex } = loadRealAppHelpers({ innerWidth: 844, innerHeight: 390 });
  const lBounds = ex.resolveLandscapeWidthBounds({ windowWidth: 844 });
  // Dragged near 'wide' while stored preset was still stale 'standard' -> 1st click jumps straight to 'narrow' (>= 24px delta!)
  const nextAfterWideDrag = ex.resolveNextDistinctPreset(lBounds.wide - 8, lBounds, ['narrow', 'standard', 'wide'], 'standard', 24);
  assert.equal(nextAfterWideDrag, 'narrow', 'first tap after dragging near wide jumps immediately to narrow');
  // Dragged to midpoint where next preset would be within 24px -> skips ahead to distinct preset
  const nextSkipTiny = ex.resolveNextDistinctPreset(360, { narrow: 260, standard: 370, wide: 480 }, ['narrow', 'standard', 'wide'], 'narrow', 24);
  assert.equal(nextSkipTiny, 'wide', 'skips preset within 24px of current rendered size so tap 1 always resizes visibly');
  // Portrait cycling after free-drag
  const pHeights = ex.resolvePortraitDetentHeights({ visualViewportHeight: 844 });
  const nextPort = ex.resolveNextDistinctPreset(pHeights.expanded - 6, pHeights, ['compact', 'half', 'expanded'], 'half', 24);
  assert.equal(nextPort, 'compact', 'portrait first tap after dragging near expanded jumps straight to compact');

  // Portrait sheet height helper & portrait+landscape camera shift wiring
  const { exports: exPort } = loadRealAppHelpers({ innerWidth: 390, innerHeight: 844 });
  exPort.state.activeSheet = 'face';
  exPort.setSheetLayoutState('face', { detent: 'expanded', heightPx: 600, heightRatio: Number((600 / 844).toFixed(4)) });
  assert.equal(exPort.getPortraitSheetHeightPx(), 600, 'getPortraitSheetHeightPx returns active sheet custom height');
  const bindingsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'sheetAndShortcutBindings.js'), 'utf8');
  assert.ok(!bindingsSrc.includes("if (sideBySide && state.activeSheet === sheetId && state.cameraPreset !== 'selfie')"), 'bindResizableSheet triggers transitionCamera in BOTH portrait and landscape');
  assert.ok(bindingsSrc.includes('resolveClosestLandscapePreset(') && bindingsSrc.includes('resolveNextDistinctPreset('), 'bindResizableSheet syncs closest landscape preset on drag-end and uses resolveNextDistinctPreset on tap');

  // 3. Narrow landscape chat header fit & chair swivel
  assert.ok(publicHtml.includes('id="chat-sheet-header"') && publicHtml.includes('max-w-[96px]'), 'index.html #sheet-chat header truncates cleanly in narrow landscape');
  assert.ok(publicCss.includes('body.landscape-side.chat-narrow #chat-mode-badge') && publicCss.includes('max-width: 72px;') && publicCss.includes('white-space: nowrap;'), 'app.css tightens #chat-mode-badge to single-line in narrow landscape');
  const modalsChatSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'modalsAndChatUI.js'), 'utf8');
  assert.ok(modalsChatSrc.includes("toggle('chat-narrow', activeWidthPx > 0 && activeWidthPx < 340)"), 'applyChatExpandedUI toggles body.chat-narrow below 340px');
  const archSrc = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'studyRoomArchitecture.js'), 'utf8');
  const visualsSrc = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'scenePropsAndVisuals.js'), 'utf8');
  assert.ok(archSrc.includes('const chairSwivelGroup = new THREE.Group();') && archSrc.includes('chairSwivelGroup.add(seat);') && archSrc.includes('chairSwivelGroup.add(back);'), 'chair seat & back mounted in chairSwivelGroup over static base');
  assert.ok(visualsSrc.includes('arch?.chairSwivelGroup') && visualsSrc.includes('alicePivotGroup.rotation.y * 0.55'), 'stepAliceMotionAndBreath swivels chair subtly with Alice on orbit');
});

test('Milestone 4c Stabilization (v2.9.2-beta.2): pre-Abyssal Sprite steam pool, reliable 2-tap hitboxes & Quick-Wins [A]-[D]', () => {
  // 1. Pre-allocated zero-GC THREE.Sprite mug steam pool + stacked multi-tap triggerPuff()
  const steamSrc = stripModuleSyntax(fs.readFileSync(path.join(rootDir, 'src', 'shaders', 'atmosphereShaders.js'), 'utf8'));
  let spriteAllocCount = 0;
  const mockThreeSteam = {
    Group: class { constructor() { this.children = []; } add(c) { this.children.push(c); } },
    Vector3: class { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } clone() { return new mockThreeSteam.Vector3(this.x, this.y, this.z); } set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    Color: class { constructor(r = 1, g = 1, b = 1) { this.r = r; this.g = g; this.b = b; } setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; } setHex(h) { this.hex = h; } },
    SpriteMaterial: class { constructor(opts) { Object.assign(this, opts); } },
    Sprite: class { constructor(mat) { spriteAllocCount++; this.material = mat; this.position = new mockThreeSteam.Vector3(); this.scale = new mockThreeSteam.Vector3(1, 1, 1); this.visible = true; this.renderOrder = 0; } },
    CanvasTexture: class { constructor() { this.generateMipmaps = true; } },
    LinearFilter: 1006,
    SRGBColorSpace: 'srgb',
  };
  const sCtx = { THREE: mockThreeSteam, document: undefined };
  vm.runInNewContext(`${steamSrc}\nglobalThis.createGpuMugSteam = createGpuMugSteam;`, sCtx);
  const mugSteam = sCtx.createGpuMugSteam(new mockThreeSteam.Vector3(0.49, 0.922, 0.34));
  assert.equal(spriteAllocCount, 31, 'pre-allocates exactly 10 idle + 21 puff ring-buffer sprites (31 total)');
  assert.equal(mugSteam.points, mugSteam.group, 'exposes group on both group and points alias');
  assert.ok(mugSteam.group.children.every((s) => s.material.depthTest === true && s.material.depthWrite === false && s.material.toneMapped === false), 'all sprites enforce depthTest=true, depthWrite=false, toneMapped=false');
  // Rapid 4x taps allocate ZERO new sprites and puff sprites expand in world space
  mugSteam.triggerPuff();
  mugSteam.triggerPuff();
  mugSteam.triggerPuff();
  mugSteam.triggerPuff();
  assert.equal(spriteAllocCount, 31, 'rapid multi-tap triggerPuff() performs zero new Sprite allocations');
  for (let f = 0; f < 16; f++) mugSteam.update(0.05, f * 0.05, false);
  const visiblePuffs = mugSteam.group.children.slice(10).filter((s) => s.visible && s.material.opacity > 0.05);
  assert.ok(visiblePuffs.length >= 7, `active billowing puff sprites render visibly (got ${visiblePuffs.length})`);
  assert.ok(visiblePuffs.some((s) => s.scale.y >= 0.12 && s.position.y > 0.922), 'puff sprites rise above 0.922 rim and expand in world space');

  // 2. Reliable 2-tap Laptop & Notebook hitboxes + independent per-prop timers + touch tolerance + speech bubble clearance
  const archSrc = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'studyRoomArchitecture.js'), 'utf8');
  assert.ok(archSrc.includes('new THREE.BoxGeometry(0.56, 0.34, 0.44)') && archSrc.includes('laptop.add(laptopHitbox)'), 'Laptop has generous invisible raycast hitbox');
  assert.ok(archSrc.includes('new THREE.BoxGeometry(0.54, 0.18, 0.40)') && archSrc.includes('nb.add(notebookHitbox)'), 'Notebook has generous invisible raycast hitbox');
  const roomUiSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'roomAndStudioUI.js'), 'utf8');
  const ttStart = roomUiSrc.indexOf('export function resolveTwoTapPropAction(');
  const ttEnd = roomUiSrc.indexOf('\nconst twoTapPropTracker');
  const ttCtx = {};
  vm.runInNewContext(`${roomUiSrc.slice(ttStart, ttEnd).replace(/^export /, '')}\nglobalThis.resolveTwoTapPropAction = resolveTwoTapPropAction;`, ttCtx);
  const indepTracker = {};
  ttCtx.resolveTwoTapPropAction(indepTracker, 'laptop', 1000, 5500);
  ttCtx.resolveTwoTapPropAction(indepTracker, 'notebook', 1800, 5500);
  assert.deepEqual({ ...ttCtx.resolveTwoTapPropAction(indepTracker, 'laptop', 2500, 5500) }, { step: 2, propId: 'laptop', openModal: true }, 'grazing notebook does not wipe laptop 2-tap timer');
  assert.deepEqual({ ...ttCtx.resolveTwoTapPropAction(indepTracker, 'notebook', 3000, 5500) }, { step: 2, propId: 'notebook', openModal: true }, 'completing laptop does not wipe notebook 2-tap timer');
  const eventsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'eventBindings.js'), 'utf8');
  assert.ok(eventsSrc.includes("const isTouch = e.pointerType === 'touch';") && eventsSrc.includes('const maxDist = isTouch ? 22 : 12;') && eventsSrc.includes('const maxElapsed = isTouch ? 500 : 350;'), 'coarse touch double-taps get relaxed 22px/500ms tolerance');
  const overlaysSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'toastAndOverlaysUI.js'), 'utf8');
  assert.ok(overlaysSrc.includes('deskClearMaxY'), 'speech bubble clamps above lower desk prop zone');

  // 3. [A] Visible Selfie Save Notification (z-[80] toast + inline #selfie-save-status)
  assert.ok(publicHtml.includes('id="toast-container"') && publicHtml.includes('z-[80]'), '#toast-container raised to z-[80] above #selfie-preview-modal (z-[60])');
  assert.ok(publicCss.includes('.z-\\[80\\]'), 'app.css includes .z-[80] fallback rule');
  const modalSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'secondaryModals.js'), 'utf8');
  assert.ok(modalSrc.includes('id="selfie-save-status"'), '#selfie-preview-modal includes inline #selfie-save-status banner');
  assert.ok(eventsSrc.includes('setSelfieSaveStatus') && eventsSrc.includes('Saved to Pictures/AliceStudyRoom!') && eventsSrc.includes('Selfie PNG downloaded!'), 'eventBindings updates #selfie-save-status for both APK and desktop saves');

  // 4. [B] Wall Clock & Gallery Wall Curtain Clearance
  assert.ok(archSrc.includes('wallClockGroup.position.set(-0.32, 2.02, -2.65)'), 'wall clock shifted right to x=-0.32 clearing window curtain (-0.61)');
  assert.ok(archSrc.includes('wallCalendarGroup.position.set(0.06, 1.95, -2.65)') && archSrc.includes('stationHitbox.position.set(-0.13, 1.98, -2.59)'), 'wall calendar and station hitbox aligned right');
  assert.ok(archSrc.includes('{ x: 0.60, y: 2.08') && archSrc.includes('{ x: 1.64, y: 2.00'), 'gallery posters shifted right proportionally');
  assert.ok(roomUiSrc.includes('new THREE.Vector3(-0.13, 1.98, -2.48)'), 'time_calendar sparkle origin aligned to shifted station');

  // 5. [C] Auto-Memory Trigger Recovery (warm MEMORY RULE + expanded bilingual EN/ID catchers)
  const moodEngineSrc = fs.readFileSync(path.join(rootDir, 'src', 'affective', 'chatMoodEngine.js'), 'utf8');
  assert.ok(moodEngineSrc.includes('Actively remember the user') && moodEngineSrc.includes('NEVER log fleeting turn meta-notes'), 'MEMORY RULE encourages personal fact logging while blocking fleeting meta-notes');
  const { exports: exMem } = loadRealAppHelpers();
  assert.ok(exMem.extractOfflineMemories('I really love matcha lattes and jazz').some((m) => /matcha lattes/i.test(m)), 'EN likes catcher captures personal preference');
  assert.deepEqual([...exMem.extractOfflineMemories('I love you so much Alice!')], [], 'EN likes catcher guards against "I love you" affection');
  assert.deepEqual([...exMem.extractOfflineMemories('I love this room!')], [], 'EN likes catcher guards against "love this room"');
  assert.ok(exMem.extractOfflineMemories('Aku suka kopi susu gula aren').some((m) => /kopi susu/i.test(m)), 'ID likes catcher captures personal preference');
  assert.ok(exMem.extractOfflineMemories("I'm working on my thesis about robotics").some((m) => /thesis about robotics/i.test(m)), 'EN project catcher captures current work');
  assert.ok(exMem.extractOfflineMemories('Aku lagi ngerjain skripsi tentang AI').some((m) => /skripsi/i.test(m)), 'ID project catcher captures current work');
  assert.ok(exMem.extractOfflineMemories('Aku tinggal di Bandung').some((m) => /Bandung/i.test(m)), 'ID location catcher captures hometown');
  assert.ok(exMem.extractOfflineMemories('I live in Seattle').some((m) => /Seattle/i.test(m)), 'EN location catcher captures hometown');

  // 6. [D] Mobile APK Audio Crackle Smoothing (latencyHint playback, smoothed vinyl <=0.14, 1150Hz bandpass, <1,200 lines)
  const audioSrc = fs.readFileSync(path.join(rootDir, 'src', 'audio', 'abyssalLoFiAudio.js'), 'utf8');
  const audioBufSrc = fs.readFileSync(path.join(rootDir, 'src', 'audio', 'audioBuffers.js'), 'utf8');
  const audioLines = audioSrc.split('\n').length;
  assert.ok(audioLines <= 1192 && audioLines < 1200, `abyssalLoFiAudio.js stays <= 1,192 lines (got ${audioLines})`);
  assert.ok(audioSrc.includes("latencyHint: 'playback'"), 'AudioContext uses playback latencyHint for underrun-free Android WebView audio');
  assert.ok(audioSrc.includes("vBp.type = 'bandpass'") && audioSrc.includes('vBp.frequency.value = 1150') && audioSrc.includes('vBp.Q.value = 0.75'), 'vinyl uses warm 1150Hz bandpass filter');
  assert.ok(audioBufSrc.includes('Math.max(-0.14, Math.min(0.14, lp + dust))'), 'vinyl dust buffer caps smoothed amplitude at <= 0.14');
});

test('Milestone 4c Final Polish (v2.9.2-beta.3): 1:1 pre-Abyssal steam, unified sheet size, Offline-only badge, Quick Guide mood inspector & Gemini 4 defaults', () => {
  // 1. Exact 1:1 pre-Abyssal mug steam (SRGBColorSpace, simultaneous delay=0 center puff at y=0.912, HDR color lift)
  const steamSrc = stripModuleSyntax(fs.readFileSync(path.join(rootDir, 'src', 'shaders', 'atmosphereShaders.js'), 'utf8'));
  const roomV2Src = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'studyRoomV2.js'), 'utf8');
  assert.ok(steamSrc.includes('THREE.SRGBColorSpace'), 'createFluffySteamCloudTexture sets SRGBColorSpace');
  assert.ok(roomV2Src.includes('Boolean(composer?.isBypassingHDR?.())'), 'studyRoomV2 passes HDR bypass state to gpuSteam.update');
  const mockThree = {
    Group: class { constructor() { this.children = []; } add(c) { this.children.push(c); } },
    Vector3: class { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } clone() { return new mockThree.Vector3(this.x, this.y, this.z); } set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    Color: class {
      constructor(r = 1, g = 1, b = 1) { this.r = r; this.g = g; this.b = b; }
      setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; }
      setHex(h) { this.hex = h; }
    },
    SpriteMaterial: class { constructor(opts) { Object.assign(this, opts); } },
    Sprite: class { constructor(mat) { this.material = mat; this.position = new mockThree.Vector3(); this.scale = new mockThree.Vector3(1, 1, 1); this.visible = true; } },
    CanvasTexture: class {},
    LinearFilter: 1006,
    SRGBColorSpace: 'srgb',
  };
  const sCtx = { THREE: mockThree, document: undefined };
  vm.runInNewContext(`${steamSrc}\nglobalThis.createGpuMugSteam = createGpuMugSteam;`, sCtx);
  const mugSteam = sCtx.createGpuMugSteam(new mockThree.Vector3(0.49, 0.922, 0.34));
  mugSteam.triggerPuff();
  mugSteam.update(0.05, 0.05, false, false);
  const firstBurst = mugSteam.group.children.slice(10, 17);
  assert.ok(firstBurst.every((s) => s.visible && s.material.opacity > 0), 'all 7 puff sprites spawn simultaneously with delay=0');
  assert.ok(firstBurst.every((s) => Math.abs(s.position.x - 0.49) < 0.03 && Math.abs(s.position.z - 0.34) < 0.03), 'puff sprites cluster tightly at mug center');
  assert.ok(firstBurst[0].material.color.r > 0.8 && firstBurst[0].material.color.r < 1.0, 'HDR mode uses bloom-safe <1.0 tint so Dual-Kawase bloom does not blow out steam');
  mugSteam.update(0.05, 0.10, false, true);
  assert.equal(firstBurst[0].material.color.hex, 0xfff8f0, 'Direct mode uses 0xfff8f0 sprite color');

  // 2. Unified shared sheet size across chat, face, and room
  const { exports: ex } = loadRealAppHelpers({ innerWidth: 390, innerHeight: 844 });
  ex.setSheetLayoutState('chat', { detent: 'compact', heightPx: 245, heightRatio: 0.2903 });
  assert.equal(ex.getSheetLayoutState('face').heightPx, 245, 'face reads shared portrait height from chat');
  assert.equal(ex.getSheetLayoutState('room').heightPx, 245, 'room reads shared portrait height from chat');
  ex.setSheetLayoutState('room', { detent: 'expanded', heightPx: 610, heightRatio: 0.7227 });
  assert.equal(ex.getSheetLayoutState('chat').heightPx, 610, 'chat reads shared portrait height updated from room');

  // 3. Smart #chat-mode-badge (hidden while online, amber Offline on fallback)
  assert.ok(publicHtml.includes('id="chat-mode-badge" class="hidden '), '#chat-mode-badge defaults to hidden in public/index.html');
  const modalsChatSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'modalsAndChatUI.js'), 'utf8');
  const updStart = modalsChatSrc.indexOf('export function updateChatStatusUI()');
  const updEnd = modalsChatSrc.indexOf('\n// =======', updStart);
  assert.ok(updStart >= 0 && updEnd > updStart);
  const fakeBadge = { textContent: '', className: 'hidden', classList: { add(c) { if (!this.className.includes(c)) this.className += ` ${c}`; }, remove(c) { this.className = this.className.replace(c, '').trim(); } } };
  fakeBadge.classList.add = (c) => { fakeBadge.hidden = (c === 'hidden'); };
  const fakeSub = { textContent: '' };
  const chatCtx = {
    state: { mode: 'evening', aiOffline: false },
    aiConfig: { chatModel: 'gemini-4-hydrogen' },
    MODE_META: { evening: { title: 'Evening Decompress' } },
    AI_PROVIDER_META: { gemini: { defaultModel: 'gemini-4-hydrogen' } },
    document: { getElementById: (id) => (id === 'chat-mode-badge' ? fakeBadge : (id === 'chat-status-sub' ? fakeSub : null)) },
  };
  vm.runInNewContext(`${modalsChatSrc.slice(updStart, updEnd).replace(/^export /, '')}\nglobalThis.updateChatStatusUI = updateChatStatusUI;`, chatCtx);
  chatCtx.updateChatStatusUI();
  assert.equal(fakeBadge.hidden, true, '#chat-mode-badge is hidden while online');
  assert.ok(fakeSub.textContent.includes('gemini-4-hydrogen'), '#chat-status-sub displays active model');
  chatCtx.state.aiOffline = true;
  chatCtx.updateChatStatusUI();
  assert.equal(fakeBadge.textContent, 'Offline');
  assert.ok(fakeBadge.className.includes('bg-amber-500/25') && !fakeBadge.className.includes('hidden'), '#chat-mode-badge shows amber Offline pill on fallback');

  // 4. Inspect Mood State moved cleanly into #quick-guide-modal (zero duplicate in #settings-modal)
  const modalSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'secondaryModals.js'), 'utf8');
  const moodCount = (modalSrc.match(/id="btn-toggle-mood-inspector"/g) || []).length;
  assert.equal(moodCount, 1, 'exactly 1 #btn-toggle-mood-inspector exists (no duplicate)');
  const settingsSlice = modalSrc.slice(modalSrc.indexOf('id="settings-modal"'), modalSrc.indexOf('id="pack-card-modal"'));
  const guideSlice = modalSrc.slice(modalSrc.indexOf('id="quick-guide-modal"'), modalSrc.indexOf('id="study-prop-modal"'));
  assert.ok(!settingsSlice.includes('btn-toggle-mood-inspector'), 'Inspect Mood State removed from Settings -> Memory & Data');
  assert.ok(guideSlice.includes('id="btn-toggle-mood-inspector" type="button" aria-expanded="false"'), 'Inspect Mood State placed inside #quick-guide-modal under Active Companion');
  const bindingsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'sheetAndShortcutBindings.js'), 'utf8');
  assert.ok(bindingsSrc.includes('renderMoodInspectorUI();'), 'renderQuickGuideModal refreshes renderMoodInspectorUI()');

  // 5. Updated Nov 2026 Google Gemini API Model Roster & Cost-Smart Defaults
  assert.equal(ex.aiConfig.chatModel, 'gemini-4-hydrogen', 'default Gemini chat model updated to gemini-4-hydrogen');
  assert.equal(ex.aiConfig.imageModel, 'gemini-3.1-flash-lite-image', 'default Gemini image model updated to gemini-3.1-flash-lite-image');
  const provSrc = fs.readFileSync(path.join(rootDir, 'src', 'ai', 'providerEngine.js'), 'utf8');
  const imgProvSrc = fs.readFileSync(path.join(rootDir, 'src', 'ai', 'imageProviderEngine.js'), 'utf8');
  assert.ok(provSrc.includes("quickModels: ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite']"), 'Gemini quickModels updated to Nov 2026 roster');
  assert.ok(provSrc.includes("model: 'google/gemini-3.8-flash'"), 'OpenRouter quick preset updated to google/gemini-3.8-flash');
  assert.ok(imgProvSrc.includes("gemini: ['gemini-3.1-flash-lite-image', 'gemini-3.1-flash-image', 'gemini-3-pro-image']"), 'Gemini image quick models updated to Nano Banana 2 Lite default');
});

test('Milestone 4d (v2.9.3-beta.1): Legacy-Phone Lite Fill-Rate Mode (0.50MP/0.65x DPR, body.gfx-lite zero-blur, shadow/PointLight strip & uLiteMode sky shader)', () => {
  const { exports: ex, sandbox } = loadRealAppHelpers();

  // 1. Mobile Lite pixel cap (0.50 MP) & 0.65x DPR floor while preserving desktop 1.10 MP LOW_RAM_MAX_RENDER_PIXELS
  assert.equal(ex.LOW_RAM_MAX_RENDER_PIXELS, 1_100_000, 'desktop LOW_RAM_MAX_RENDER_PIXELS stays 1.10 MP');
  assert.equal(ex.MOBILE_LITE_MAX_RENDER_PIXELS, 500_000, 'mobile Lite pixel cap is 0.50 MP');
  assert.equal(ex.MOBILE_LITE_MIN_DPR, 0.65, 'mobile Lite DPR floor is 0.65x');
  assert.equal(ex.GRAPHICS_QUALITY_PRESETS.lite.pixelBudgetMobile, 500_000, 'lite preset pixelBudgetMobile is 500,000');
  assert.equal(ex.GRAPHICS_QUALITY_PRESETS.lite.maxDprMobile, 1.0, 'lite preset maxDprMobile is 1.0');
  assert.equal(ex.GRAPHICS_QUALITY_PRESETS.lite.pixelBudgetDesktop, 1_100_000, 'lite preset pixelBudgetDesktop stays 1.10 MP');

  // Legacy 2017 Galaxy A5 (360x640 @ 3x DPR) in Mobile Lite
  sandbox.window.innerWidth = 360;
  sandbox.window.innerHeight = 640;
  sandbox.window.devicePixelRatio = 3.0;
  const mobLite = new ex.AbyssalSurvivalController({
    isMobile: true,
    viewportWidth: 360,
    viewportHeight: 640,
    adjustIntervalFrames: 20,
    stepDownCooldownMs: 0,
  });
  const mobResolved = mobLite.applyQualityPreset('lite', { hdrSupported: true, width: 360, height: 640 });
  assert.equal(mobResolved.pixelBudget, 500_000);
  assert.equal(mobLite.getActivePixelBudget(), 500_000, 'mobile Lite active pixel budget is 0.50 MP');
  assert.equal(mobLite.minDpr, 0.65, 'mobile Lite lowers minDpr floor to 0.65x');
  assert.ok(mobLite.maxDpr <= 1.0, `mobile Lite caps maxDpr <= 1.0 (got ${mobLite.maxDpr})`);
  for (let i = 0; i < 120; i++) mobLite.tick(0.028); // sustained lag steps DPR down toward 0.65x
  assert.ok(mobLite.currentDpr < 0.9 && mobLite.currentDpr >= 0.65, `mobile Lite steps DPR down toward 0.65x under Mali-T830 lag (got ${mobLite.currentDpr})`);

  // Mobile Lite on larger tablet viewport (1024x768) enforces 500k pixel cap
  const tabletBounds = mobLite.getViewportBounds(1024, 768);
  assert.ok(1024 * 768 * tabletBounds.maxDpr * tabletBounds.maxDpr <= 505_000, 'mobile Lite enforces 0.50 MP cap on large viewports');

  // Desktop Lite retains 1.10 MP pixel budget
  sandbox.window.innerWidth = 1440;
  sandbox.window.innerHeight = 900;
  sandbox.window.devicePixelRatio = 2.0;
  const deskLite = new ex.AbyssalSurvivalController({ isMobile: false, viewportWidth: 1440, viewportHeight: 900 });
  deskLite.applyQualityPreset('lite', { hdrSupported: true, width: 1440, height: 900 });
  assert.equal(deskLite.getActivePixelBudget(), 1_100_000, 'desktop Lite preserves 1.10 MP budget');

  // 2. Zero-blur glass compositor CSS rules for body.gfx-lite
  assert.ok(
    publicCss.includes('body.gfx-lite .glass-surface')
      && publicCss.includes('body.gfx-lite .glass-pill')
      && publicCss.includes('body.gfx-lite .glass-panel'),
    'app.css defines body.gfx-lite rules for .glass-surface, .glass-pill, and .glass-panel',
  );
  assert.ok(
    publicCss.includes('backdrop-filter: none !important;')
      && publicCss.includes('-webkit-backdrop-filter: none !important;')
      && publicCss.includes('rgba(22, 16, 30, 0.92)'),
    'body.gfx-lite disables backdrop-filter and provides opaque dark-plum background fallback',
  );

  // 3. Execute real applyLiteFillRateOverridesOnScene(): strips shadows + 4 secondary PointLights in Lite and restores + re-bakes on exit
  const propsSrc = stripModuleSyntax(fs.readFileSync(path.join(rootDir, 'src', 'scene', 'scenePropsAndVisuals.js'), 'utf8'));
  const bodyClasses = new Set();
  const mockDoc = {
    body: {
      classList: {
        toggle(cls, force) {
          if (force) bodyClasses.add(cls);
          else bodyClasses.delete(cls);
        },
      },
    },
  };
  const propsCtx = { THREE: { Color: class {}, Spherical: class {}, MathUtils: { clamp: (v) => v }, TOUCH: { ROTATE: 0, DOLLY_PAN: 2 } }, document: mockDoc };
  vm.runInNewContext(`${propsSrc}\nglobalThis.applyLiteFillRateOverridesOnScene = applyLiteFillRateOverridesOnScene;`, propsCtx);

  const recvMat = { needsUpdate: false };
  const nonRecvMat = { needsUpdate: false };
  const fakeMeshes = [
    { isMesh: true, receiveShadow: true, material: recvMat },
    { isMesh: true, receiveShadow: false, material: nonRecvMat },
  ];
  const fakeScene = { traverse: (fn) => fakeMeshes.forEach(fn) };
  const fakeRenderer = { shadowMap: { enabled: true } };
  const fakeArch = {
    windowSky: { uniforms: { uLiteMode: { value: 0.0 } } },
    sunLight: { castShadow: true },
    deskLampSpotLight: { castShadow: true },
    windowFillLight: { visible: true },
    deskLampBounce: { visible: true },
    laptopScreenLight: { visible: true },
    radioGlowLight: { visible: true },
  };
  let bakeCount = 0;

  propsCtx.applyLiteFillRateOverridesOnScene({
    isLite: true,
    renderer: fakeRenderer,
    scene: fakeScene,
    arch: fakeArch,
    bakeStaticShadows: () => { bakeCount++; },
  });
  assert.equal(bodyClasses.has('gfx-lite'), true, 'entering Lite adds body.gfx-lite');
  assert.equal(fakeArch.windowSky.uniforms.uLiteMode.value, 1.0, 'entering Lite sets uLiteMode = 1.0');
  assert.equal(fakeRenderer.shadowMap.enabled, false, 'entering Lite disables renderer.shadowMap.enabled');
  assert.equal(fakeArch.sunLight.castShadow, false, 'entering Lite disables sunLight.castShadow');
  assert.equal(fakeArch.deskLampSpotLight.castShadow, false, 'entering Lite disables deskLampSpotLight.castShadow');
  assert.equal(fakeArch.windowFillLight.visible, false, 'entering Lite hides windowFillLight');
  assert.equal(fakeArch.deskLampBounce.visible, false, 'entering Lite hides deskLampBounce');
  assert.equal(fakeArch.laptopScreenLight.visible, false, 'entering Lite hides laptopScreenLight');
  assert.equal(fakeArch.radioGlowLight.visible, false, 'entering Lite hides radioGlowLight');
  assert.equal(recvMat.needsUpdate, true, 'entering Lite marks receiveShadow material needsUpdate=true');
  assert.equal(nonRecvMat.needsUpdate, false, 'non-receiveShadow material is left untouched');
  assert.equal(bakeCount, 0, 'entering Lite does not trigger shadow bake');

  // Exiting Lite restores shadows, secondary PointLights, refreshes materials, and triggers 1 shadow bake
  recvMat.needsUpdate = false;
  propsCtx.applyLiteFillRateOverridesOnScene({
    isLite: false,
    renderer: fakeRenderer,
    scene: fakeScene,
    arch: fakeArch,
    bakeStaticShadows: () => { bakeCount++; },
  });
  assert.equal(bodyClasses.has('gfx-lite'), false, 'exiting Lite removes body.gfx-lite');
  assert.equal(fakeArch.windowSky.uniforms.uLiteMode.value, 0.0, 'exiting Lite sets uLiteMode = 0.0');
  assert.equal(fakeRenderer.shadowMap.enabled, true, 'exiting Lite restores renderer.shadowMap.enabled');
  assert.equal(fakeArch.sunLight.castShadow, true, 'exiting Lite restores sunLight.castShadow');
  assert.equal(fakeArch.deskLampSpotLight.castShadow, true, 'exiting Lite restores deskLampSpotLight.castShadow');
  assert.equal(fakeArch.windowFillLight.visible, true, 'exiting Lite restores windowFillLight');
  assert.equal(fakeArch.deskLampBounce.visible, true, 'exiting Lite restores deskLampBounce');
  assert.equal(fakeArch.laptopScreenLight.visible, true, 'exiting Lite restores laptopScreenLight');
  assert.equal(fakeArch.radioGlowLight.visible, true, 'exiting Lite restores radioGlowLight');
  assert.equal(recvMat.needsUpdate, true, 'exiting Lite refreshes receiveShadow material needsUpdate=true');
  assert.equal(bakeCount, 1, 'exiting Lite triggers a single static shadow re-bake');

  // Verify studyRoomV2 wires _applyLiteFillRateOverrides in initThree, setGraphicsQuality & setLowRamMode + 15% fill boost
  const roomV2Src = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'studyRoomV2.js'), 'utf8');
  assert.ok(roomV2Src.includes('const liteFillBoost = isLite ? 1.15 : 1.0;'), 'studyRoomV2 adds +15% ambient/hemi fill compensation in Lite');
  assert.ok((roomV2Src.match(/_applyLiteFillRateOverrides\(/g) || []).length >= 5, 'studyRoomV2 defines and calls _applyLiteFillRateOverrides in initThree, setGraphicsQuality & setLowRamMode');

  // 4. Window Sky Shader Lite mode (uLiteMode uniform, 2-octave FBM break, single-layer rain)
  const skySrc = fs.readFileSync(path.join(rootDir, 'src', 'shaders', 'windowSkyShader.js'), 'utf8');
  assert.ok(skySrc.includes('uniform float uLiteMode;') && skySrc.includes('uLiteMode: { value: 0.0 }'), 'windowSkyShader defines uLiteMode uniform');
  assert.ok(skySrc.includes('if (uLiteMode > 0.5 && i >= 2) break;'), 'windowSkyShader breaks fbm() after 2 octaves in Lite');
  assert.ok(
    skySrc.includes('vec2 r2 = uLiteMode > 0.5 ? vec2(0.0) : rainLayer(')
      && skySrc.includes('float fall2 = uLiteMode > 0.5 ? 0.0 : rainStreakCurtain('),
    'windowSkyShader skips 2nd rain droplet & streak layers in Lite',
  );
});

test('Milestone 4d (v2.9.3-beta.1): Desktop Auto Tier Step-Down (<48 FPS -> Balanced), 30 FPS Idle Pacing, Watchdog Safety & Settings Toggle', () => {
  const { exports: ex, sandbox } = loadRealAppHelpers();

  // 1. Adaptive Desktop Auto Tier Step-Down (Tier 0 -> Tier 1 after 2 consecutive >20.8ms windows, zero auto ping-pong)
  assert.equal(ex.DESKTOP_TIER_STEP_DOWN_MS, 20.8, 'DESKTOP_TIER_STEP_DOWN_MS is 20.8 ms (~48 FPS)');
  sandbox.window.innerWidth = 1920;
  sandbox.window.innerHeight = 1080;
  sandbox.window.devicePixelRatio = 1.5;
  const deskAuto = new ex.AbyssalSurvivalController({
    isMobile: false,
    graphicsQuality: 'auto',
    viewportWidth: 1920,
    viewportHeight: 1080,
    adjustIntervalFrames: 20,
    stepDownCooldownMs: 0,
  });
  const tierEvents = [];
  deskAuto.onTierChange = (t) => tierEvents.push(t);
  assert.equal(deskAuto.qualityTier, 0, 'Desktop Auto starts at Tier 0');

  // 1 slow window increments counter to 1 without stepping tier yet
  for (let i = 0; i < 20; i++) deskAuto.tick(0.025);
  assert.equal(deskAuto.qualityTier, 0, '1 slow window does not immediately step down tier');
  assert.equal(tierEvents.length, 0);

  // Healthy window resets _slowTierWindows back to 0
  for (let i = 0; i < 20; i++) deskAuto.tick(0.014);
  assert.equal(deskAuto.qualityTier, 0, 'healthy window keeps Tier 0');

  // 2 consecutive slow windows (>20.8 ms) step Tier 0 -> Tier 1 Balanced and cap pixel budget to 1.8 MP
  for (let i = 0; i < 60; i++) deskAuto.tick(0.025);
  assert.equal(deskAuto.qualityTier, 1, '2 consecutive >20.8 ms windows step Desktop Auto from Tier 0 -> Tier 1');
  assert.ok(deskAuto.maxRenderPixels <= 1_800_000, 'Desktop Auto Tier 1 caps pixel budget <= 1.8 MP');
  assert.deepEqual(tierEvents, [1], 'onTierChange fires exactly once with Tier 1');

  // Sustained fast frames NEVER auto-ping-pong back up from Tier 1 -> Tier 0
  for (let i = 0; i < 400; i++) deskAuto.tick(0.010);
  assert.equal(deskAuto.qualityTier, 1, 'Desktop Auto never ping-pongs back up to Tier 0 during same session');
  assert.deepEqual(tierEvents, [1]);

  // Pre-render tier step-down queue strictly BEFORE composer.render() in studyRoomV2.js
  const roomV2Src = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'studyRoomV2.js'), 'utf8');
  assert.ok(roomV2Src.includes('survival.onTierChange = (nextTier) => {'), 'studyRoomV2 wires survival.onTierChange');
  const tierQueueIdx = roomV2Src.indexOf('if (pendingTierChange !== null)');
  const renderIdx = roomV2Src.indexOf('composer.render(scene, camera);', tierQueueIdx);
  assert.ok(tierQueueIdx >= 0 && renderIdx > tierQueueIdx, 'pendingTierChange flushes strictly BEFORE composer.render()');
  assert.ok(roomV2Src.slice(tierQueueIdx, renderIdx).includes('composer.setQualityTier(nextTier)'), 'pre-render tier flush updates composer tier');
  assert.ok(roomV2Src.slice(tierQueueIdx, renderIdx).includes('appHooks.updateEngineControlsUI?.()'), 'pre-render tier flush refreshes Settings UI');

  // 2. Pure shouldThrottleIdleFrame() always-on 30 FPS idle pacing (idle30) + opt-in constant 30 FPS cap (cap30) + instant 60 FPS wake
  assert.deepEqual(
    { ...ex.shouldThrottleIdleFrame({ capFps30: false, isActive: false, nowMs: 4999, lastInteractionTime: 0, lastRenderMs: 4983 }) },
    { throttled: false, skipFrame: false, reason: 'active60' },
    'stays 60 FPS before 5,000 ms idle threshold',
  );
  assert.deepEqual(
    { ...ex.shouldThrottleIdleFrame({ capFps30: false, isActive: false, nowMs: 6000, lastInteractionTime: 1000, lastRenderMs: 5984 }) },
    { throttled: true, skipFrame: true, reason: 'idle30' },
    'always-on idle pacing skips intermediate frame (< 33 ms) after 5s idle',
  );
  assert.deepEqual(
    { ...ex.shouldThrottleIdleFrame({ capFps30: false, isActive: false, nowMs: 6034, lastInteractionTime: 1000, lastRenderMs: 6000 }) },
    { throttled: true, skipFrame: false, reason: 'idle30' },
    'always-on idle pacing renders 30 FPS frame (>= 33 ms) after 5s idle',
  );
  assert.deepEqual(
    { ...ex.shouldThrottleIdleFrame({ capFps30: false, isActive: true, nowMs: 12000, lastInteractionTime: 0, lastRenderMs: 11984 }) },
    { throttled: false, skipFrame: false, reason: 'active60' },
    'wakes instantly to 60 FPS whenever isActive is true',
  );
  assert.deepEqual(
    { ...ex.shouldThrottleIdleFrame({ capFps30: true, isActive: true, nowMs: 12016, lastInteractionTime: 12000, lastRenderMs: 12000 }) },
    { throttled: true, skipFrame: true, reason: 'cap30' },
    'opt-in capFps30 caps even active frames to 30 FPS',
  );
  assert.deepEqual(
    { ...ex.shouldThrottleIdleFrame({ capFps30: true, isActive: true, nowMs: 12034, lastInteractionTime: 12000, lastRenderMs: 12000 }) },
    { throttled: true, skipFrame: false, reason: 'cap30' },
    'opt-in capFps30 renders active frame at >= 33 ms',
  );

  // 3. CRITICAL WATCHDOG SAFETY: idlePaced: true (both idle30 & cap30) never pollutes ewmaMs or triggers false DPR/tier step-down
  const safeCtrl = new ex.AbyssalSurvivalController({
    isMobile: false,
    graphicsQuality: 'auto',
    viewportWidth: 1280,
    viewportHeight: 720,
    adjustIntervalFrames: 15,
    stepDownCooldownMs: 0,
  });
  const initEwma = safeCtrl.ewmaMs;
  const initDpr = safeCtrl.currentDpr;
  let falseDprEvents = 0;
  let falseTierEvents = 0;
  safeCtrl.onDprChange = () => { falseDprEvents++; };
  safeCtrl.onTierChange = () => { falseTierEvents++; };
  for (let i = 0; i < 40; i++) {
    safeCtrl.tick(0.0333, { idlePaced: true, paceReason: 'idle30' }); // intentional 33.3 ms idle30
  }
  assert.equal(safeCtrl.ewmaMs, initEwma, 'idlePaced frames NEVER mutate survival.ewmaMs');
  assert.equal(safeCtrl.currentDpr, initDpr, 'idlePaced frames NEVER trigger false DPR step-down');
  assert.equal(safeCtrl.qualityTier, 0, 'idlePaced frames NEVER trigger false Desktop Auto tier step-down');
  assert.equal(falseDprEvents, 0);
  assert.equal(falseTierEvents, 0);
  assert.equal(safeCtrl.getTelemetry().idlePaced, true);
  assert.equal(safeCtrl.getTelemetry().paceReason, 'idle30');
  assert.equal(safeCtrl.getTelemetry().fps, 30, 'idle30 measures real ~30 FPS via displayEwmaMs');

  // Real measured sub-30 FPS under Cap mode (e.g. 45 ms on Galaxy A5 -> 22 FPS (Cap)) without polluting ewmaMs
  for (let i = 0; i < 40; i++) {
    safeCtrl.tick(0.045, { idlePaced: true, paceReason: 'cap30' });
  }
  assert.equal(safeCtrl.ewmaMs, initEwma, 'cap30 slow frames still NEVER mutate watchdog ewmaMs');
  assert.equal(safeCtrl.getTelemetry().fps, 22, 'cap30 reports real measured 22 FPS instead of hardcoded 30');
  assert.equal(safeCtrl.getTelemetry().paceReason, 'cap30');

  // 4. Persistence & Settings -> Audio & GFX toggle markup/binding + strict watchlist line guard
  assert.equal(ex.createDefaultSessionSlice().capFps30, false, 'capFps30 defaults to false');
  assert.equal(ex.state.capFps30, false);
  ex.state.capFps30 = true;
  const builtSess = ex.buildSessionPayload();
  assert.equal(builtSess.capFps30, true, 'buildSessionPayload persists capFps30');
  const migratedLegacyIdle = ex.migrateSessionPayload({ idleThrottle30: true });
  assert.equal(migratedLegacyIdle.capFps30, true, 'migrateSessionPayload migrates legacy idleThrottle30 -> capFps30');
  ex.state.capFps30 = false;
  ex.applySessionData({ capFps30: true });
  assert.equal(ex.state.capFps30, true, 'applySessionData restores capFps30');

  const modalSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'secondaryModals.js'), 'utf8');
  const avSlice = modalSrc.slice(modalSrc.indexOf('id="settings-panel-av"'), modalSrc.indexOf('id="settings-panel-memory"'));
  assert.ok(avSlice.includes('id="btn-toggle-idle-fps"') && avSlice.includes('id="idle-fps-track"') && avSlice.includes('role="switch"'), '#btn-toggle-idle-fps switch lives inside Settings -> Audio & GFX');
  assert.ok(avSlice.includes('Lock 30 FPS Cap') && avSlice.includes('idle auto-30 FPS is always on'), 'Lock 30 FPS Cap title and subtitle match spec');

  const sheetBindingsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'sheetAndShortcutBindings.js'), 'utf8');
  assert.ok(sheetBindingsSrc.includes('bindIdlePowerSaverToggle') && sheetBindingsSrc.includes("getElementById('btn-toggle-idle-fps')"), '#btn-toggle-idle-fps wired in sheetAndShortcutBindings.js');

  const audioLines = fs.readFileSync(path.join(rootDir, 'src', 'audio', 'abyssalLoFiAudio.js'), 'utf8').split('\n').length;
  const settingsBindLines = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'settingsAndBackupBindings.js'), 'utf8').split('\n').length;
  assert.ok(audioLines <= 1120, `abyssalLoFiAudio.js split drops cleanly <= 1,120 lines (got ${audioLines})`);
  assert.ok(settingsBindLines < 1180, `settingsAndBackupBindings.js stays < 1,180 lines (got ${settingsBindLines})`);
});

test('Milestone 4d Stabilization (v2.9.3-beta.3): Lite Audio DSP Bypass, Export Pack Lock/Toast, Desktop Idle Fixes & Split Mug Steam', () => {
  const { exports: app } = loadRealAppHelpers();

  // 1. Lite Audio DSP Bypass: bypasses ConvolverNode + lfo1->rainFilter.frequency and restores cleanly
  const disconnections = [];
  const connections = [];
  const makeNode = (tag) => {
    const node = {
      tag,
      gain: {
        value: 0,
        cancelScheduledValues() {},
        setValueAtTime(v) { this.value = v; },
        setTargetAtTime(v) { this.value = v; },
        linearRampToValueAtTime(v) { this.value = v; },
        exponentialRampToValueAtTime(v) { this.value = v; },
      },
      frequency: {
        tag: `${tag}.frequency`,
        value: 0,
        setValueAtTime(v) { this.value = v; },
        exponentialRampToValueAtTime(v) { this.value = v; },
      },
      Q: { value: 0 },
      pan: { value: 0 },
      connect(dst) { connections.push([tag, dst?.tag || 'node']); },
      disconnect(dst) { disconnections.push([tag, dst?.tag || 'all']); },
      start() {},
      stop() {},
    };
    return node;
  };
  const fakeCtx = {
    currentTime: 0,
    sampleRate: 8000,
    state: 'running',
    destination: { tag: 'destination' },
    createGain: (() => { let n = 0; return () => makeNode(`gain_${++n}`); })(),
    createBiquadFilter: (() => { let n = 0; return () => makeNode(`biquad_${++n}`); })(),
    createOscillator: (() => { let n = 0; return () => makeNode(`osc_${++n}`); })(),
    createConvolver: () => makeNode('convolver'),
    createDynamicsCompressor: () => makeNode('compressor'),
    createStereoPanner: (() => { let n = 0; return () => makeNode(`panner_${++n}`); })(),
    createBuffer: (_ch, len) => ({ getChannelData: () => new Float32Array(len) }),
    createBufferSource: (() => { let n = 0; return () => makeNode(`src_${++n}`); })(),
  };

  const audio = new app.AbyssalLoFiAudioEngine({ audioContext: fakeCtx, liteAudioMode: true });
  audio.unlockAndResume();
  assert.equal(audio.liteAudioMode, true, 'liteAudioMode initializes true');
  assert.equal(audio._convolverConnected, false, 'Lite mode disconnects ConvolverNode from reverbLp');
  assert.equal(audio.reverbReturn.gain.value, 0, 'Lite mode zeroes reverbReturn gain');
  assert.equal(audio.ambientReverbSend.gain.value, 0, 'Lite mode zeroes ambientReverbSend gain');
  assert.equal(audio.voiceReverbSend.gain.value, 0, 'Lite mode zeroes voiceReverbSend gain');

  audio.setRainMode('on', { syncAudio: true, allowUnlock: true });
  assert.equal(audio.rainPlaying, true, 'Rain plays in Lite mode');
  assert.equal(audio._lfo1Connected, false, 'Lite mode skips lfo1 -> rainFilter.frequency audio-rate modulation');

  // Exiting Lite restores ConvolverNode + lfo1 modulation + cozy dorm reverb gains cleanly
  audio.setLiteAudioMode(false);
  assert.equal(audio.liteAudioMode, false);
  assert.equal(audio._convolverConnected, true, 'Exiting Lite reconnects ConvolverNode -> reverbLp');
  assert.equal(audio._lfo1Connected, true, 'Exiting Lite reconnects lfo1 -> rainFilter.frequency');
  assert.ok(audio.reverbReturn.gain.value > 0.3, 'Exiting Lite restores reverbReturn gain');
  assert.ok(audio.voiceReverbSend.gain.value > 0.05, 'Exiting Lite restores voiceReverbSend gain');
  audio.stopAmbient({ stopRain: true });
  if (audio.stopTimer) clearTimeout(audio.stopTimer);
  if (audio.rainStopTimer) clearTimeout(audio.rainStopTimer);

  // studyRoomV2 wires setLiteAudioMode inside _applyLiteFillRateOverrides
  const roomV2Src = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'studyRoomV2.js'), 'utf8');
  assert.ok(roomV2Src.includes('audioEngine?.setLiteAudioMode?.(Boolean(isLite));'), 'studyRoomV2 wires audioEngine.setLiteAudioMode');

  // 2. Desktop Idle 30 FPS Fixes: OrbitControls uses 'end' (not 'change') & pointermove ignores <4px jitter
  const propsSrc = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'scenePropsAndVisuals.js'), 'utf8');
  assert.ok(
    propsSrc.includes("controls.addEventListener('end', () => markActiveInteraction?.())")
      && !propsSrc.includes("controls.addEventListener('change'"),
    'configureOrbitControls uses start/end instead of change so damping decay does not block idle 30 FPS',
  );
  const eventsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'eventBindings.js'), 'utf8');
  assert.ok(
    eventsSrc.includes('Math.hypot(e.clientX - lastMoveX, e.clientY - lastMoveY) >= 4'),
    'pointermove ignores <4px optical-mouse desk jitter',
  );

  // 3. Export Pack processing toast, 1-frame yield & double-tap disabled guard
  const settingsBindSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'packAndAiBindings.js'), 'utf8');
  assert.ok(
    settingsBindSrc.includes('if (exportPackBtn.disabled) return;')
      && settingsBindSrc.includes("exportPackBtn.textContent = '⏳ Packing...';")
      && settingsBindSrc.includes("showToast('⏳ Preparing Portrait Pack...');")
      && settingsBindSrc.includes('await new Promise((r) => setTimeout(r, 0));')
      && settingsBindSrc.includes('exportPackBtn.disabled = false;'),
    'exportPackBtn has double-tap lock, processing toast, 1-frame paint yield, and finally restore',
  );
  assert.ok(
    settingsBindSrc.includes('if (runPackExportBtn.disabled) return;')
      && settingsBindSrc.includes("runPackExportBtn.textContent = '⏳ Exporting...';")
      && settingsBindSrc.includes('runPackExportBtn.disabled = false;'),
    'runPackExportBtn has double-tap lock and finally restore',
  );

  // 4. Split Mug Steam: delicate slender idle wisps (0.11 opacity, 0.62/1.25 aspect) + lush round tap puff (0.14 scale, 0.40 opacity, <1.0 HDR)
  const steamSrc = stripModuleSyntax(fs.readFileSync(path.join(rootDir, 'src', 'shaders', 'atmosphereShaders.js'), 'utf8'));
  const mockThree = {
    Group: class { constructor() { this.children = []; } add(c) { this.children.push(c); } },
    Vector3: class { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } clone() { return new mockThree.Vector3(this.x, this.y, this.z); } set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    Color: class {
      constructor(r = 1, g = 1, b = 1) { this.r = r; this.g = g; this.b = b; }
      setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; }
      setHex(h) { this.hex = h; }
    },
    SpriteMaterial: class { constructor(opts) { Object.assign(this, opts); } },
    Sprite: class { constructor(mat) { this.material = mat; this.position = new mockThree.Vector3(); this.scale = new mockThree.Vector3(1, 1, 1); this.visible = true; } },
    CanvasTexture: class {},
    LinearFilter: 1006,
    SRGBColorSpace: 'srgb',
  };
  const sCtx = { THREE: mockThree, document: undefined };
  vm.runInNewContext(`${steamSrc}\nglobalThis.createGpuMugSteam = createGpuMugSteam;`, sCtx);
  const mugSteam = sCtx.createGpuMugSteam(new mockThree.Vector3(0.49, 0.922, 0.34));
  mugSteam.triggerPuff();
  for (let k = 0; k < 30; k++) {
    mugSteam.update(0.04, 0.04 * (k + 1), false, false);
  }
  const idleSprite = mugSteam.group.children[0];
  const puffSprite = mugSteam.group.children[10];
  assert.ok(idleSprite.material.color.r < 1.0 && puffSprite.material.color.r < 1.0, 'both idle & puff HDR tints stay < 1.0 (bloom-safe)');
  assert.ok(idleSprite.material.opacity <= 0.14, `idle steam wisps stay delicate <= 0.14 (got ${idleSprite.material.opacity})`);
  assert.ok(idleSprite.scale.y > idleSprite.scale.x * 1.8, 'idle wisps use slender 0.62 / 1.25 vertical ratio');
  assert.ok(puffSprite.material.opacity > 0.25 && puffSprite.material.opacity <= 0.42, `tap puff restores lush billowing opacity (got ${puffSprite.material.opacity})`);
  assert.equal(Math.round(puffSprite.scale.x * 1000), Math.round(puffSprite.scale.y * 1000), 'tap puff uses round 1:1 billowing sprite scale');
});

test('Milestone 5a (v2.10.0-beta): fresh-clone npm test skips missing dist/* cleanly while always running Test 35a, and STRICT_DIST_TESTS=1 hard-fails', () => {
  if (process.env.ALICE_SUBSUITE_CHECK) return;
  const fakeMissingDir = '/tmp/alice-m5a-nonexistent-dist';
  const baseChildEnv = { ...process.env };
  delete baseChildEnv.NODE_TEST_CONTEXT;

  const freshRun = spawnSync(
    process.execPath,
    ['--test', '--test-reporter=tap', '--test-name-pattern=(always-on|bundle parity)', 'tests/evaluation.test.mjs'],
    {
      cwd: rootDir,
      encoding: 'utf8',
      env: {
        ...baseChildEnv,
        ALICE_DIST_DIR_OVERRIDE: fakeMissingDir,
        STRICT_DIST_TESTS: '',
        ALICE_SUBSUITE_CHECK: '1',
      },
    },
  );
  assert.equal(freshRun.status, 0, `fresh-clone mode must exit 0 when dist/* missing:\n${freshRun.stdout}\n${freshRun.stderr}`);
  assert.match(freshRun.stdout, /version sync.*always-on/, 'always-on doc/version/module Test 35a ran in fresh-clone mode');
  assert.match(freshRun.stdout, /# SKIP dist artifact not built/, 'dist parity test skipped cleanly when unbuilt');

  const strictRun = spawnSync(
    process.execPath,
    ['--test', '--test-reporter=tap', '--test-name-pattern=bundle parity', 'tests/evaluation.test.mjs'],
    {
      cwd: rootDir,
      encoding: 'utf8',
      env: {
        ...baseChildEnv,
        ALICE_DIST_DIR_OVERRIDE: fakeMissingDir,
        STRICT_DIST_TESTS: '1',
        ALICE_SUBSUITE_CHECK: '1',
      },
    },
  );
  assert.notEqual(strictRun.status, 0, 'STRICT_DIST_TESTS=1 must hard-fail when dist artifact is missing');
  assert.match(`${strictRun.stdout}\n${strictRun.stderr}`, /dist artifact not built/, 'reports actionable build instruction on strict failure');
});

test('Milestone 5a: per-character outfits[] isolation, CRUD protection, #FF00FF green auto-detection, legacy migration & 1-shot vision headwear lock', async () => {
  let mockFetchCalls = 0;
  const h = loadRealAppHelpers({
    canvasOnly: false,
    storedKey: 'test-gemini-key',
    includePortraitController: true,
    fetchImpl: async () => {
      mockFetchCalls++;
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  appearancePrompt: 'warm olive skin, hazel eyes, sleek black hair under a pearl-white silk hijab and thin gold rimless glasses',
                  outfitName: 'Emerald Utility Jacket',
                  outfitPrompt: 'a structured emerald green utility jacket over a cream cotton blouse',
                  primaryHex: '#1f6f4a',
                  accentHex: '#f5efe6',
                  isGreenOutfit: true,
                }),
              }],
            },
          }],
        }),
      };
    },
  });
  const ex = h.exports;

  // 1. Alice preserves exact 4 protected built-in outfits
  const aliceOutfits = ex.resolveCharacterOutfits(ex.getActiveCharacterProfile());
  assert.deepEqual(Array.from(aliceOutfits, (o) => o.id), ['red', 'cream', 'denim', 'green']);
  assert.ok(aliceOutfits.every((o) => o.builtIn && Array.isArray(o.palette) && o.palette.length === 2));
  assert.equal(ex.deleteActiveCharacterOutfit('red').reason, 'built_in_protected', 'Alice built-in outfit cannot be deleted');
  assert.equal(ex.upsertActiveCharacterOutfit({ id: 'red', short: 'Hack' }).reason, 'built_in_protected', 'Alice built-in outfit cannot be overwritten');

  // 2. Custom companion starts with clean Signature-only wardrobe (builtIn: false, zero Alice classic sweater bleed)
  const customRec = ex.createCustomCharacterSlot({ name: 'Alya' });
  const alyaOutfits = ex.resolveCharacterOutfits(customRec.profile);
  assert.equal(alyaOutfits.length, 1);
  assert.equal(alyaOutfits[0].id, 'signature');
  assert.equal(alyaOutfits[0].short, 'Signature');
  assert.ok(alyaOutfits.every((o) => o.builtIn === false));
  assert.equal(ex.state.outfit, 'signature', 'switching to custom companion sets clean signature default');

  // 3. Green clothing auto-detection (#FF00FF Magenta) & eye-color false-positive protection
  assert.equal(ex.detectGreenClothingHint({ prompt: 'a pastel pink cardigan worn by someone with emerald eyes' }), false, 'emerald eyes do NOT trigger green-clothing magenta key');
  assert.equal(ex.detectGreenClothingHint({ name: 'Sage Hoodie', prompt: 'oversized sage-green fleece hoodie' }), true, 'green garment keyword triggers #FF00FF magenta key');
  assert.equal(ex.detectGreenClothingHint({ palette: ['#1f7a3e', '#f4f4f0'] }), true, 'green hex palette swatch triggers #FF00FF magenta key');

  const addedGreen = ex.upsertActiveCharacterOutfit({
    short: 'Sage Hoodie',
    name: 'Sage Fleece Hoodie',
    prompt: 'an oversized sage-green hoodie over grey joggers',
    chromaKey: 'auto',
    primaryColor: '#2e7d32',
    accentColor: '#d1d5db',
  });
  assert.equal(addedGreen.ok, true);
  assert.equal(addedGreen.outfit.chromaKey, 'magenta', 'custom green hoodie automatically gets magenta chromaKey');
  assert.equal(addedGreen.outfit.chromaLabel, 'Key: Magenta #FF00FF');

  const delRes = ex.deleteActiveCharacterOutfit(addedGreen.outfit.id);
  assert.equal(delRes.ok, true);
  assert.equal(ex.resolveCharacterOutfits(ex.getActiveCharacterProfile()).length, 1);

  // 4. Legacy backup record lacking outfits[] migrates cleanly to Signature-only
  const migratedProfile = ex.createCharacterProfile({ id: 'char_legacy', name: 'Nadia' });
  assert.deepEqual(Array.from(migratedProfile.outfits, (o) => o.id), ['signature'], 'legacy custom slot migrates cleanly with signature only');
  assert.equal(ex.resolveValidOutfitKey(migratedProfile, 'unknown_key'), 'signature', 'unknown outfit clamps cleanly to signature');

  // 5. Optional 1-shot vision auto-describe populates headwear/accessories & auto-magenta, skips offline / text-only
  assert.equal(ex.hasVisionDescribeCapability({ provider: 'openai', chatModel: 'deepseek-chat', apiKeys: { openai: 'k' } }), false, 'text-only deepseek model skips vision describe');
  assert.equal(ex.hasVisionDescribeCapability({ provider: 'openai', chatModel: 'gpt-4o', apiKeys: { openai: 'k' } }), true, 'multimodal gpt-4o allows vision describe');

  assert.equal(ex.shouldRunFirstUploadVisionDescribe(ex.getActiveCharacterProfile()), true);
  const vision = await ex.describeCompanionReferencePhoto({ base64: 'ZmFrZQ==', mimeType: 'image/jpeg' }, { provider: 'gemini', apiKeys: { gemini: 'test-gemini-key' } });
  assert.equal(mockFetchCalls, 1);
  assert.ok(vision.appearancePrompt.includes('pearl-white silk hijab'));
  const updatedWithVision = ex.applyVisionDescribeToProfile(ex.getActiveCharacterProfile(), vision);
  ex.updateActiveCharacterProfile({ appearancePrompt: updatedWithVision.appearancePrompt, outfits: updatedWithVision.outfits });
  assert.ok(ex.getActiveCharacterProfile().appearancePrompt.includes('pearl-white silk hijab'), 'vision headwear saved into appearancePrompt');
  assert.equal(ex.getActiveCharacterProfile().outfits[0].chromaKey, 'magenta', 'vision green outfit hint switches Outfit 1 to #FF00FF magenta');

  // Cleanly returns null without throwing when vision is unavailable
  const offlineVision = await ex.describeCompanionReferencePhoto({ base64: 'ZmFrZQ==', mimeType: 'image/jpeg' }, { provider: 'openai', chatModel: 'deepseek-chat', apiKeys: { openai: 'k' } });
  assert.equal(offlineVision, null);
});

test('Milestone 5a: processPortraitCutout() pixel-buffer quartile border, enclosed pocket BFS, iris/jewelry protection & pre-transparent pass-through', () => {
  const h = loadRealAppHelpers();
  const ex = h.exports;

  // Stateful Canvas2D pixel buffer mock supporting drawImage nearest-copy, getImageData, and putImageData
  const lastCanvases = [];
  h.sandbox.document.createElement = () => {
    const c = {
      width: 64,
      height: 64,
      _rgba: new Uint8ClampedArray(64 * 64 * 4),
      getContext() {
        return {
          imageSmoothingEnabled: true,
          imageSmoothingQuality: 'high',
          globalCompositeOperation: 'source-over',
          fillStyle: '#000',
          clearRect(x, y, w, h) {
            const need = Math.max(1, c.width * c.height * 4);
            if (c._rgba.length !== need) c._rgba = new Uint8ClampedArray(need);
            if (x === 0 && y === 0 && w >= c.width && h >= c.height) c._rgba.fill(0);
          },
          drawImage(src, a1, a2, a3, a4, a5, a6, a7, a8) {
            const need = Math.max(1, c.width * c.height * 4);
            if (c._rgba.length !== need) c._rgba = new Uint8ClampedArray(need);
            const srcRgba = src?._rgba;
            if (!srcRgba || !src.width || !src.height) return;
            const dx = a5 !== undefined ? Math.round(a5) : Math.round(a1 || 0);
            const dy = a6 !== undefined ? Math.round(a6) : Math.round(a2 || 0);
            const dw = a7 !== undefined ? Math.round(a7) : Math.round(a3 || src.width);
            const dh = a8 !== undefined ? Math.round(a8) : Math.round(a4 || src.height);
            const sx0 = a5 !== undefined ? Math.round(a1 || 0) : 0;
            const sy0 = a6 !== undefined ? Math.round(a2 || 0) : 0;
            const sw = a5 !== undefined ? Math.round(a3 || src.width) : src.width;
            const sh = a5 !== undefined ? Math.round(a4 || src.height) : src.height;
            if (dw <= 0 || dh <= 0 || sw <= 0 || sh <= 0) return;
            for (let py = 0; py < dh; py++) {
              const ty = dy + py;
              if (ty < 0 || ty >= c.height) continue;
              const sy = Math.min(src.height - 1, Math.max(0, sy0 + Math.floor((py * sh) / dh)));
              for (let px = 0; px < dw; px++) {
                const tx = dx + px;
                if (tx < 0 || tx >= c.width) continue;
                const sx = Math.min(src.width - 1, Math.max(0, sx0 + Math.floor((px * sw) / dw)));
                const si = (sy * src.width + sx) * 4;
                const di = (ty * c.width + tx) * 4;
                c._rgba[di] = srcRgba[si];
                c._rgba[di + 1] = srcRgba[si + 1];
                c._rgba[di + 2] = srcRgba[si + 2];
                c._rgba[di + 3] = srcRgba[si + 3];
              }
            }
          },
          getImageData(_x, _y, w, h) {
            const need = Math.max(1, w * h * 4);
            if (c._rgba.length !== need) {
              const resized = new Uint8ClampedArray(need);
              resized.set(c._rgba.subarray(0, Math.min(need, c._rgba.length)));
              c._rgba = resized;
            }
            return { data: new Uint8ClampedArray(c._rgba) };
          },
          putImageData(imgData) {
            c._rgba = new Uint8ClampedArray(imgData.data);
          },
          fillRect() {},
          save() {},
          restore() {},
          beginPath() {},
          arc() {},
          fill() {},
          stroke() {},
          createLinearGradient: () => ({ addColorStop() {} }),
          createRadialGradient: () => ({ addColorStop() {} }),
        };
      },
      toDataURL: (mime = 'image/webp') => `data:${mime};base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=`,
    };
    lastCanvases.push(c);
    return c;
  };

  // Case A: 64x64 portrait with darkened green corner vignettes + arm-waist enclosed #00FF00 loop + bright green eyes + emerald earring
  const w = 64, ht = 64;
  const rgbaA = new Uint8ClampedArray(w * ht * 4);
  const setPx = (x, y, r, g, b, a = 255) => {
    const i = (y * w + x) * 4;
    rgbaA[i] = r; rgbaA[i + 1] = g; rgbaA[i + 2] = b; rgbaA[i + 3] = a;
  };
  for (let y = 0; y < ht; y++) {
    for (let x = 0; x < w; x++) {
      // Vignette corners darker green vs pure #00FF00 backdrop
      const inCorner = (x < 9 || x >= 55) && y < 10;
      setPx(x, y, inCorner ? 6 : 0, inCorner ? 112 : 255, inCorner ? 6 : 0, 255);
    }
  }
  // Skin head + neck (y 10..30, x 22..42)
  for (let y = 10; y <= 30; y++) {
    for (let x = 22; x <= 42; x++) setPx(x, y, 224, 174, 142, 255);
  }
  // Hair frame around head
  for (let y = 8; y <= 25; y++) {
    for (let x = 19; x <= 21; x++) setPx(x, y, 24, 20, 26, 255);
    for (let x = 43; x <= 45; x++) setPx(x, y, 24, 20, 26, 255);
  }
  // Bright green irises surrounded by skin + white specular catchlight (head corridor)
  for (let y = 16; y <= 19; y++) {
    for (let x = 26; x <= 29; x++) setPx(x, y, 16, 210, 42, 255);
    for (let x = 35; x <= 38; x++) setPx(x, y, 16, 210, 42, 255);
  }
  setPx(27, 17, 246, 246, 246, 255); // left eye catchlight
  setPx(36, 17, 246, 246, 246, 255); // right eye catchlight
  // Subtle emerald earrings touching dark hair & skin
  for (let y = 21; y <= 23; y++) {
    for (let x = 20; x <= 22; x++) setPx(x, y, 22, 165, 58, 255);
  }
  // Crimson sweater torso (x 16..48, y 31..63)
  for (let y = 31; y < ht; y++) {
    for (let x = 16; x <= 48; x++) setPx(x, y, 180, 32, 44, 255);
  }
  // Enclosed arm-waist pure #00FF00 pocket (x 21..24, y 36..52 -> ~68 px, strictly pure chroma, below head corridor)
  for (let y = 36; y <= 52; y++) {
    for (let x = 21; x <= 24; x++) setPx(x, y, 0, 255, 0, 255);
  }

  const resA = ex.processPortraitCutout({ width: w, height: ht, _rgba: rgbaA }, 'chroma', 48, 0, 'green', { encodeWebp: false, generateThumb: false });
  assert.equal(resA.isPreTransparent, false);
  assert.equal(resA.detectedKey, 'green');
  assert.ok(resA.keyStats.bgG >= 200, `border quartile preserves pure green studio chroma against vignette corners (got bgG=${resA.keyStats.bgG})`);
  assert.ok(resA.pocketStats.clearedIslands >= 1, 'clears enclosed arm-waist chroma loop');
  assert.ok(resA.pocketStats.protectedIslands >= 2, 'protects bright green irises/earrings from enclosed pocket wipe');

  // Verify intermediate cutout pixels directly before 640x640 resize AND corner/torso on normalized 640x640 output
  const normCanvasA = resA.texture.image;
  const checkNorm = (nx, ny) => normCanvasA._rgba[(ny * 640 + nx) * 4 + 3];
  assert.equal(checkNorm(10, 10), 0, 'vignette green corner is fully keyed out');
  // Find opaque green iris pixels in normalized output (green excess > 80 with alpha 255)
  let irisGreenOpaquePx = 0;
  for (let i = 0; i < normCanvasA._rgba.length; i += 4) {
    const r = normCanvasA._rgba[i], g = normCanvasA._rgba[i + 1], b = normCanvasA._rgba[i + 2], a = normCanvasA._rgba[i + 3];
    if (a === 255 && g > 140 && g - Math.max(r, b) > 70) irisGreenOpaquePx++;
  }
  assert.ok(irisGreenOpaquePx >= 10, `green iris / emerald earring pixels stay intact & opaque (found ${irisGreenOpaquePx})`);

  // Case B: Pre-transparent PNG wearing bright green clothing -> skips chroma removal completely & preserves green outfit!
  const rgbaB = new Uint8ClampedArray(w * ht * 4);
  for (let y = 10; y < ht; y++) {
    for (let x = 18; x <= 46; x++) {
      const i = (y * w + x) * 4;
      rgbaB[i] = y < 30 ? 225 : 20;
      rgbaB[i + 1] = y < 30 ? 176 : 210;
      rgbaB[i + 2] = y < 30 ? 145 : 40;
      rgbaB[i + 3] = 255;
    }
  }
  const resB = ex.processPortraitCutout({ width: w, height: ht, _rgba: rgbaB }, 'chroma', 48, 2, 'green', { encodeWebp: false, generateThumb: false });
  assert.equal(resB.isPreTransparent, true, 'pre-transparent PNG detected from border alpha');
  assert.equal(resB.detectedKey, 'alpha', 'pre-transparent PNG bypasses chroma-key removal');
  let preservedGreenShirtPx = 0;
  for (let i = 0; i < resB.texture.image._rgba.length; i += 4) {
    if (resB.texture.image._rgba[i + 3] === 255 && resB.texture.image._rgba[i + 1] > 190 && resB.texture.image._rgba[i] < 40) {
      preservedGreenShirtPx++;
    }
  }
  assert.ok(preservedGreenShirtPx > 50, `pre-transparent green shirt preserved untouched (${preservedGreenShirtPx} px)`);
});

test('Milestone 5a: Mild/Primary Plutchik calm arms-down restraint, headwear lock & BACKGROUND REPLACEMENT RULE prompt', () => {
  const { exports: ex } = loadRealAppHelpers({ includePortraitController: true });

  // 1. All 16 Mild & Primary Plutchik prompts use calm, arms-down, facial-first cues
  const restrained = ex.PLUTCHIK_EXPRESSIONS.filter((e) => e.tier === 'mild' || e.tier === 'primary');
  assert.equal(restrained.length, 16);
  const theatricalRe = /\b(?:hands?\s+raised|raising\s+(?:both\s+)?hands?|fist\s+pump|arms?\s+wide|peace\s+sign\s+near\s+cheek|cheering\s+hands?)\b/i;
  for (const expr of restrained) {
    assert.ok(
      !theatricalRe.test(expr.prompt),
      `mild/primary pose "${expr.key}" (${expr.tier}) must stay grounded/arms-down, got: ${expr.prompt}`,
    );
  }

  // 2. Prompt builder includes BACKGROUND REPLACEMENT RULE and preserves headwear/accessories without leaking Alice traits
  const prompt = ex.buildExpressionPortraitPrompt({
    outfitKey: 'green_hijab',
    exprKey: 'serenity',
    refObj: { id: 'base_raya', isDefault: false },
    characterProfile: {
      id: 'char_raya',
      isDefault: false,
      name: 'Raya',
      appearancePrompt: 'warm tan skin, amber eyes, emerald green chiffon hijab pinned neatly under chin',
      outfits: [{
        id: 'green_hijab',
        short: 'Mint Cardigan',
        prompt: 'a crisp mint-green knit cardigan over an ivory blouse',
        chromaKey: 'magenta',
        palette: ['#6ee7b7', '#f8fafc'],
      }],
    },
  });
  assert.ok(prompt.includes('BACKGROUND REPLACEMENT RULE: Completely ignore, discard, and replace any room'), 'includes explicit reference background replacement rule');
  assert.ok(prompt.includes('emerald green chiffon hijab'), 'locks headwear/hijab into custom Ref prompt across outfit changes');
  assert.ok(prompt.includes('#FF00FF'), 'respects custom outfit magenta chromaKey');
  assert.ok(!prompt.includes('forest green sweater'), 'never leaks hardcoded Alice forest green sweater phrase onto custom companions');
  assert.ok(!/(?:\balice\b|indonesian|jet-black|bob\s+haircut|bangs|ruby-crimson)/i.test(prompt), 'never leaks Alice physical traits onto custom companions');
});

test('Milestone 5a: multi-file matchPortraitFilenameToKey, importManualPosePackFiles & buildStarterPromptKitZip', async () => {
  const h = loadRealAppHelpers({ includePortraitController: true });
  const ex = h.exports;

  // 1. Filename matching across canonical keys, numbered prefixes, char prefixes & aliases
  assert.equal(ex.matchPortraitFilenameToKey('happy.png'), 'happy');
  assert.equal(ex.matchPortraitFilenameToKey('01_warm.webp'), 'warm');
  assert.equal(ex.matchPortraitFilenameToKey('nadia_annoyance.png'), 'annoyance');
  assert.equal(ex.matchPortraitFilenameToKey('crying_final.jpg'), 'grief');
  assert.equal(ex.matchPortraitFilenameToKey('peace_sign.webp'), 'happy');
  assert.equal(ex.matchPortraitFilenameToKey('05-ecstasy-v2.png'), 'ecstasy');
  assert.equal(ex.matchPortraitFilenameToKey('random_vacation_photo.jpg'), null);

  // 2. Manual multi-file pose pack import stores matched cutouts under active character + outfit
  const alyaRec = ex.createCustomCharacterSlot({ name: 'Alya' });
  const tinyPngUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const importRes = await ex.importManualPosePackFiles([
    { name: '01_warm.png', dataUrl: tinyPngUrl },
    { name: 'nadia_annoyance.webp', dataUrl: tinyPngUrl },
    { name: 'readme_notes.jpg', dataUrl: tinyPngUrl },
  ]);
  assert.equal(importRes.characterId, alyaRec.profile.id);
  assert.equal(importRes.outfitKey, 'signature');
  assert.equal(importRes.matchedCount, 2);
  assert.equal(importRes.unmatchedCount, 1);
  assert.deepEqual(Array.from(importRes.matchedKeys), ['warm', 'annoyance']);
  assert.equal(ex.isPortraitGenerated('signature', 'warm', `base_${alyaRec.profile.id}`, alyaRec.profile.id), true);
  assert.equal(ex.isPortraitGenerated('signature', 'annoyance', `base_${alyaRec.profile.id}`, alyaRec.profile.id), true);

  // 3. Starter Prompt Kit ZIP contains PROMPT_GUIDE.txt (all 37 .webp filenames + green rule), manifest.json, pack-template.json, and custom base photo
  ex.state.referencePhoto = { id: `base_${alyaRec.profile.id}`, dataUrl: tinyPngUrl, isDefault: false };
  const kit = await ex.buildStarterPromptKitZip();
  assert.match(kit.filename, /^alya-starter-prompt-kit\.zip$/);
  const unpacked = await ex.detectAndUnpackPortraitContainer(kit.zipBytes);
  assert.equal(unpacked.has('PROMPT_GUIDE.txt'), true);
  assert.equal(unpacked.has('manifest.json'), true);
  assert.equal(unpacked.has('pack-template.json'), true);
  assert.equal(unpacked.has('base/reference.png'), true);

  const decoder = new TextDecoder('utf-8');
  const guideText = decoder.decode(unpacked.get('PROMPT_GUIDE.txt'));
  assert.ok(guideText.includes('#00FF00') && guideText.includes('#FF00FF'), 'guide documents #00FF00 vs #FF00FF green-clothing rule');
  assert.ok(guideText.includes('QUICK AI GENERATOR PROMPT'), 'guide opens with copy-ready Quick AI Generator Prompt');
  assert.ok(guideText.includes('640x640 .webp'), 'guide recommends 640x640 .webp for compact ~2 MB packs');
  for (const expr of ex.ALL_EXPRESSIONS) {
    assert.ok(guideText.includes(`${expr.key}.webp`), `PROMPT_GUIDE.txt lists ${expr.key}.webp`);
  }
  for (const sigKey of ['warm', 'happy', 'cozy', 'thinking', 'excited']) {
    assert.ok(guideText.includes(`${sigKey}.webp  [signature]`), `${sigKey} carries [signature] tier label`);
  }
  const tpl = JSON.parse(decoder.decode(unpacked.get('manifest.json')));
  assert.equal(tpl.portraits.length, 37, 'manifest.json lists all 37 portrait targets');
  assert.equal(tpl.portraits[0].outfit, 'signature');
});

test('Milestone 6a Step 0 (Clean Custom Wardrobe): Signature-only start, custom CRUD/deletion persistence, last_outfit_protected & IndexedDB orphan-outfit auto-recovery', async () => {
  const h = loadRealAppHelpers({ includePortraitController: true });
  const ex = h.exports;

  // 1. Brand-new custom companion initializes with clean ['signature'] only (zero Alice classic sweater bleed)
  const rec = ex.createCustomCharacterSlot({ name: 'Kirana' });
  const cid = rec.profile.id;
  const initialOutfits = ex.resolveCharacterOutfits(rec.profile);
  assert.deepEqual(Array.from(initialOutfits, (o) => o.id), ['signature']);
  assert.equal(initialOutfits[0].short, 'Signature');
  assert.equal(initialOutfits[0].name, 'Signature Outfit');
  assert.equal(initialOutfits[0].builtIn, false, 'custom companion Signature outfit is editable (builtIn: false)');
  assert.equal(ex.state.outfit, 'signature', 'brand-new custom companion defaults to signature outfit');
  assert.equal(ex.deleteActiveCharacterOutfit('signature').reason, 'last_outfit_protected', 'last remaining outfit is protected');

  // 2. Custom CRUD add + delete sticks cleanly via customOutfitsInitialized=true
  const added = ex.upsertActiveCharacterOutfit({ short: 'Cozy Hoodie', prompt: 'oversized lavender hoodie' });
  assert.equal(added.ok, true);
  assert.equal(ex.resolveCharacterOutfits(ex.getActiveCharacterProfile()).length, 2);
  assert.equal(ex.deleteActiveCharacterOutfit(added.outfit.id).ok, true);
  const afterDeletes = ex.resolveCharacterOutfits(ex.getActiveCharacterProfile());
  assert.deepEqual(Array.from(afterDeletes, (o) => o.id), ['signature'], 'deleted custom outfits stay deleted once customOutfitsInitialized=true');
  assert.equal(ex.getActiveCharacterProfile().customOutfitsInitialized, true);
  assert.equal(ex.deleteActiveCharacterOutfit('signature').reason, 'last_outfit_protected', 'last remaining outfit stays protected');

  // 3. IndexedDB orphan-outfit recovery: pre-update custom companion with saved 'red' portraits (and custom 'orange')
  const tinyWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  await ex.saveCharacterPortraitToDB(cid, 'red', 'warm', { dataUrl: tinyWebp, thumbUrl: tinyWebp, chromaHint: 'green', refId: 'legacy_ref_99', aspect: 1.0 });
  await ex.saveCharacterPortraitToDB(cid, 'red', 'happy', { dataUrl: tinyWebp, thumbUrl: tinyWebp, chromaHint: 'green', refId: 'legacy_ref_99', aspect: 1.0 });
  await ex.saveCharacterPortraitToDB(cid, 'orange', 'cozy', { dataUrl: tinyWebp, thumbUrl: tinyWebp, chromaHint: 'green', refId: 'legacy_ref_99', aspect: 1.0 });

  assert.equal(ex.state.outfit, 'signature');
  await ex.hydrateActiveCharacterAssets();

  const recoveredIds = Array.from(ex.resolveCharacterOutfits(ex.getActiveCharacterProfile()), (o) => o.id);
  assert.ok(recoveredIds.includes('red'), 'auto-recovers orphaned pre-update red outfit from IndexedDB');
  assert.ok(recoveredIds.includes('orange'), 'auto-recovers custom orphaned orange outfit from IndexedDB');
  assert.equal(ex.state.outfit, 'red', 'auto-selects outfit with the most saved portraits (red: 2 > orange: 1 > signature: 0)');
  assert.equal(ex.isPortraitGenerated('red', 'warm', `base_${cid}`, cid), true, 'aliases legacy refId onto fallbackRefId so portrait shows Generated');
  assert.equal(ex.isPortraitGenerated('red', 'happy', `base_${cid}`, cid), true);
});

test('Milestone 5a Beat 3 (v2.10.0-beta.2): DEFLATE RFC 1951 inflate (>64KB) & external custom-companion-core5-pack.zip (pack.json + orange + #00FF00 cutout)', async () => {
  const h = loadRealAppHelpers({ includePortraitController: true });
  const ex = h.exports;

  // Helper to build a real DEFLATE-compressed (method=8) ZIP archive using node:zlib
  const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();
  const calcCrc32 = (u8) => {
    let c = 0xffffffff;
    for (let i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const buildDeflateZip = (files) => {
    const enc = new TextEncoder();
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const f of files) {
      const nameBytes = enc.encode(f.name);
      const raw = typeof f.data === 'string' ? enc.encode(f.data) : new Uint8Array(f.data);
      const comp = new Uint8Array(zlib.deflateRawSync(raw));
      const crc = calcCrc32(raw);

      const lh = new Uint8Array(30 + nameBytes.length + comp.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(8, 8, true); // DEFLATE
      lv.setUint32(14, crc, true);
      lv.setUint32(18, comp.length, true);
      lv.setUint32(22, raw.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lh.set(nameBytes, 30);
      lh.set(comp, 30 + nameBytes.length);
      locals.push(lh);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(10, 8, true); // DEFLATE
      cv.setUint32(16, crc, true);
      cv.setUint32(20, comp.length, true);
      cv.setUint32(24, raw.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      centrals.push(ch);

      offset += lh.length;
    }
    const cdSize = centrals.reduce((s, b) => s + b.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    const out = new Uint8Array(offset + cdSize + 22);
    let pos = 0;
    for (const p of locals) { out.set(p, pos); pos += p.length; }
    for (const p of centrals) { out.set(p, pos); pos += p.length; }
    out.set(eocd, pos);
    return out;
  };

  // 1. Verify >64 KB DEFLATE payload decompresses via both inflateRawPure and inflateRawBytes without backpressure stall
  const bigPayload = new Uint8Array(110 * 1024);
  for (let i = 0; i < bigPayload.length; i++) bigPayload[i] = (i * 31 + (i >> 5)) & 0xff;
  const bigComp = new Uint8Array(zlib.deflateRawSync(bigPayload));
  const pureOut = ex.inflateRawPure(bigComp);
  assert.equal(pureOut.length, bigPayload.length, 'pure-JS RFC 1951 inflateRawPure handles >64KB dynamic Huffman payload');
  assert.equal(calcCrc32(pureOut), calcCrc32(bigPayload), 'pure-JS inflate matches exact CRC32');
  const streamOut = await ex.inflateRawBytes(bigComp);
  assert.equal(calcCrc32(streamOut), calcCrc32(bigPayload), 'inflateRawBytes handles >64KB payload without backpressure hang');

  // 2. Stateful RGBA canvas + Image mock so imported #00FF00 green-screen PNG runs real processPortraitCutout()!
  const w = 32, ht = 32;
  const greenScreenRgba = new Uint8ClampedArray(w * ht * 4);
  for (let y = 0; y < ht; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const inSubject = x >= 8 && x <= 23 && y >= 5 && y <= 31;
      greenScreenRgba[i] = inSubject ? 210 : 0;
      greenScreenRgba[i + 1] = inSubject ? 130 : 255;
      greenScreenRgba[i + 2] = inSubject ? 70 : 0;
      greenScreenRgba[i + 3] = 255;
    }
  }
  const cutoutResults = [];
  h.sandbox.Image = class MockGreenImage {
    constructor() {
      this.width = w;
      this.height = ht;
      this.naturalWidth = w;
      this.naturalHeight = ht;
      this._rgba = new Uint8ClampedArray(greenScreenRgba);
    }
    set src(v) {
      this._src = v;
      if (typeof this.onload === 'function') setTimeout(() => this.onload(), 0);
    }
    get src() { return this._src || ''; }
  };
  h.sandbox.document.createElement = () => {
    const c = {
      width: 64,
      height: 64,
      _rgba: new Uint8ClampedArray(64 * 64 * 4),
      getContext() {
        return {
          imageSmoothingEnabled: true,
          imageSmoothingQuality: 'high',
          globalCompositeOperation: 'source-over',
          fillStyle: '#000',
          clearRect() { c._rgba = new Uint8ClampedArray(Math.max(1, c.width * c.height * 4)); },
          drawImage(src, a1, a2, a3, a4, a5, a6, a7, a8) {
            const need = Math.max(1, c.width * c.height * 4);
            if (c._rgba.length !== need) c._rgba = new Uint8ClampedArray(need);
            const sRgba = src?._rgba;
            if (!sRgba || !src.width || !src.height) return;
            const dx = a5 !== undefined ? Math.round(a5) : Math.round(a1 || 0);
            const dy = a6 !== undefined ? Math.round(a6) : Math.round(a2 || 0);
            const dw = a7 !== undefined ? Math.round(a7) : Math.round(a3 || src.width);
            const dh = a8 !== undefined ? Math.round(a8) : Math.round(a4 || src.height);
            const sx0 = a5 !== undefined ? Math.round(a1 || 0) : 0;
            const sy0 = a6 !== undefined ? Math.round(a2 || 0) : 0;
            const sw = a5 !== undefined ? Math.round(a3 || src.width) : src.width;
            const sh = a5 !== undefined ? Math.round(a4 || src.height) : src.height;
            if (dw <= 0 || dh <= 0 || sw <= 0 || sh <= 0) return;
            for (let py = 0; py < dh; py++) {
              const ty = dy + py;
              if (ty < 0 || ty >= c.height) continue;
              const sy = Math.min(src.height - 1, Math.max(0, sy0 + Math.floor((py * sh) / dh)));
              for (let px = 0; px < dw; px++) {
                const tx = dx + px;
                if (tx < 0 || tx >= c.width) continue;
                const sx = Math.min(src.width - 1, Math.max(0, sx0 + Math.floor((px * sw) / dw)));
                const si = (sy * src.width + sx) * 4;
                const di = (ty * c.width + tx) * 4;
                c._rgba[di] = sRgba[si]; c._rgba[di + 1] = sRgba[si + 1]; c._rgba[di + 2] = sRgba[si + 2]; c._rgba[di + 3] = sRgba[si + 3];
              }
            }
          },
          getImageData(_x, _y, gw, gh) {
            const need = Math.max(1, gw * gh * 4);
            if (c._rgba.length !== need) c._rgba = new Uint8ClampedArray(need);
            return { data: new Uint8ClampedArray(c._rgba) };
          },
          putImageData(imgData) {
            c._rgba = new Uint8ClampedArray(imgData.data);
            if (c.width === 640 && c.height === 640) cutoutResults.push(new Uint8ClampedArray(c._rgba));
          },
          fillRect() {}, save() {}, restore() {}, beginPath() {}, arc() {}, fill() {}, stroke() {},
          createLinearGradient: () => ({ addColorStop() {} }),
          createRadialGradient: () => ({ addColorStop() {} }),
        };
      },
      toDataURL: (mime = 'image/webp') => `data:${mime};base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=`,
    };
    return c;
  };

  // 3. Build external DEFLATE pack structured like custom-companion-core5-pack.zip (pack.json + pack-template.json, NO manifest.json)
  const customRec = ex.createCustomCharacterSlot({ name: 'Raya' });
  const cid = customRec.profile.id;
  const core5 = ['warm', 'happy', 'cozy', 'thinking', 'excited'];
  const packMeta = {
    format: 'alice-portrait-pack-v1',
    characterName: 'Raya',
    defaultOutfit: 'orange',
    basePath: 'base/reference.jpg',
    outfits: [{ id: 'orange', short: 'Orange Outer', name: 'Orange Outer Jacket', prompt: 'a warm terracotta orange outer jacket', palette: ['#e59a54', '#f5f4f0'], chromaKey: 'green' }],
    portraits: core5.map((k) => ({ outfit: 'orange', exprKey: k, path: `portraits/orange/${k}.png`, chromaHint: 'green', aspect: 1.0 })),
  };
  const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const fakeJpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  const deflateZip = buildDeflateZip([
    { name: 'pack.json', data: JSON.stringify(packMeta) },
    { name: 'pack-template.json', data: JSON.stringify(packMeta) },
    { name: 'base/reference.jpg', data: fakeJpg },
    ...core5.map((k) => ({ name: `portraits/orange/${k}.png`, data: fakePng })),
  ]);

  const importRes = await ex.importPortraitPackFromSource(deflateZip);
  assert.equal(importRes.importedCount, 5);
  assert.equal(importRes.importedBase, true);
  assert.equal(importRes.activeOutfit, 'orange');
  assert.equal(ex.state.outfit, 'orange', 'auto-switches state.outfit to imported orange outfit');
  const outfitsNow = ex.resolveCharacterOutfits(ex.getActiveCharacterProfile());
  const orangeOutfit = outfitsNow.find((o) => o.id === 'orange');
  assert.ok(orangeOutfit && orangeOutfit.short === 'Orange Outer', 'auto-upserts Orange Outer outfit into companion outfits[]');
  for (const k of core5) {
    assert.equal(ex.isPortraitGenerated('orange', k, `base_${cid}`, cid), true, `${k} marked Generated ✓ under orange outfit`);
  }
  assert.equal(cutoutResults.length, 5, 'runs processPortraitCutout() on all 5 imported PNG poses');
  // Top-left corner pixel (10,10) of 640x640 cutout must have alpha === 0 (#00FF00 background removed!)
  assert.equal(cutoutResults[0][(10 * 640 + 10) * 4 + 3], 0, 'imported opaque #00FF00 background is keyed transparent (alpha === 0)');
});

test('Milestone 5a Beat 3 (v2.10.0-beta.2): root-folder ZIP prefix stripping, flat-root image ZIP & empty-pack error guard', async () => {
  const h = loadRealAppHelpers({ includePortraitController: true });
  const ex = h.exports;
  const rec = ex.createCustomCharacterSlot({ name: 'Mina' });
  const cid = rec.profile.id;
  const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 8, 7, 6]);

  // 1. Wrapper root folder (my-pack/pack.json + my-pack/portraits/sage/warm.png)
  const wrappedZip = ex.encodeStoreZip([
    { name: 'my-pack/pack.json', data: JSON.stringify({ characterName: 'Mina', defaultOutfit: 'sage' }) },
    { name: 'my-pack/portraits/sage/warm.png', data: fakePng },
  ]);
  const resWrapped = await ex.importPortraitPackFromSource(wrappedZip);
  assert.equal(resWrapped.importedCount, 1);
  assert.equal(ex.state.outfit, 'sage', 'root wrapper stripped and missing sage outfit auto-created & activated');
  assert.equal(ex.isPortraitGenerated('sage', 'warm', `base_${cid}`, cid), true);

  // 2. Flat root image ZIP (02_happy.png directly at ZIP root)
  const flatZip = ex.encodeStoreZip([
    { name: '02_happy.png', data: fakePng },
  ]);
  const resFlat = await ex.importPortraitPackFromSource(flatZip);
  assert.equal(resFlat.importedCount, 1);
  assert.equal(ex.isPortraitGenerated('sage', 'happy', `base_${cid}`, cid), true);

  // 3. Empty/unrecognized ZIP throws a clear user-facing error instead of claiming 0 imported
  const emptyZip = ex.encodeStoreZip([
    { name: 'notes.txt', data: 'hello' },
  ]);
  await assert.rejects(
    () => ex.importPortraitPackFromSource(emptyZip),
    /No valid portrait poses or reference photo found in pack/,
  );
});

test('Milestone 5a Beat 3 (v2.10.0-beta.2): unified Portrait Packs hub UI, universal multi-file picker & MainActivity MIME types', () => {
  assert.ok(!publicHtml.includes('id="btn-upload-pose-pack"'), 'separate #btn-upload-pose-pack button removed');
  assert.ok(!publicHtml.includes('id="pose-pack-file-input"'), 'duplicate #pose-pack-file-input removed');
  const cardStart = publicHtml.indexOf('id="portrait-packs-card"');
  const outfitStart = publicHtml.indexOf('<!-- 2. Dynamic Per-Companion Outfit Picker');
  assert.ok(cardStart > 0 && outfitStart > cardStart, '#portrait-packs-card sits directly above 2. Outfit');
  const cardHtml = publicHtml.slice(cardStart, outfitStart);
  assert.ok(cardHtml.includes('id="btn-export-portrait-pack"'), 'Portrait Packs card houses Export Pack');
  assert.ok(cardHtml.includes('id="btn-import-portrait-pack"'), 'Portrait Packs card houses Import Pack');
  assert.ok(cardHtml.includes('id="btn-paste-portrait-pack"'), 'Portrait Packs card houses Paste Pack');
  assert.ok(cardHtml.includes('id="btn-export-prompt-kit"'), 'Portrait Packs card houses Starter Prompt Kit (.zip)');
  assert.match(cardHtml, /id="pack-import-file-input"[^>]*multiple[^>]*accept="\.zip,\.png,\.webp,\.jpg,\.jpeg,application\/zip,image\/png,image\/webp,image\/jpeg"/, '#pack-import-file-input accepts multiple .zip/Card/image files');

  const packBindingsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'packAndAiBindings.js'), 'utf8');
  assert.ok(packBindingsSrc.includes('extractZipFromPngCard(buf)') && packBindingsSrc.includes('importManualPosePackFiles('), 'packAndAiBindings dispatches .zip/alPk Cards vs loose pose images');

  const mainActivitySrc = fs.readFileSync(path.join(rootDir, 'android', 'java', 'com', 'alicestudyroom', 'app', 'MainActivity.java'), 'utf8');
  assert.ok(
    mainActivitySrc.includes('Intent.EXTRA_MIME_TYPES')
      && mainActivitySrc.includes('Choose Pack (.zip / Card) or Pose Images'),
    'MainActivity.java sets EXTRA_MIME_TYPES for unified .zip + image/* picker',
  );
});

test('Milestone 5a Final Beat 3 (v2.10.0-beta.3): Gemini 4/3.x thinkingLevel LOW, 8192 output floor, 2-stage 400 retry, vision parity & MAX_TOKENS surfacing', async () => {
  const { exports: classifier } = loadRealAppHelpers();
  for (const m of [
    'gemini-4-hydrogen',
    'gemini-4-neon',
    'gemini-4-carbon',
    'gemini-4-argon',
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-pro',
  ]) {
    assert.equal(classifier.isGeminiThinkingLevelModel(m), true, `${m} classified as thinking-level model`);
    assert.equal(classifier.isGemini4ThinkingModel(m), true, `${m} alias matches`);
  }
  for (const m of [
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-3.1-flash-lite-image',
    'gemini-3.5-tts',
    'gemini-3-live',
    'text-embedding-004',
    '',
  ]) {
    assert.equal(classifier.isGeminiThinkingLevelModel(m), false, `${m || '(empty)'} excluded from thinking-level text classifier`);
  }

  // 1. Payload inspection for thinking models vs gemini-2.5-flash + thought-only MAX_TOKENS error
  const recordedRequests = [];
  let chatModeScenario = 'ok';
  const h1 = loadRealAppHelpers({
    fetchImpl: async (url, opts) => {
      const u = String(url);
      const body = JSON.parse(opts.body);
      recordedRequests.push({ u, body });
      if (chatModeScenario === 'max_tokens_thought_only') {
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => ({
            candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ thought: true, text: 'Internal reasoning...' }] } }],
          }),
        };
      }
      if (chatModeScenario === 'vision_with_thought') {
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => ({
            candidates: [{
              content: {
                parts: [
                  { thought: true, text: '{"appearancePrompt":"wrong thought json"}' },
                  { text: '{"appearancePrompt":"warm hazel eyes, silver glasses","outfitName":"Cream Knit","outfitPrompt":"cozy cream cable-knit cardigan","primaryHex":"#f5ebd9","accentHex":"#6e5645","isGreenOutfit":false}' },
                ],
              },
            }],
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          candidates: [{ content: { parts: [{ text: '{"expression":"warm","reply":"All good!"}' }] } }],
        }),
      };
    },
  });

  await h1.exports.callActiveChatModel({
    sysPrompt: 'Test',
    history: [{ role: 'user', parts: [{ text: 'Hi' }] }],
    allowedExprKeys: ['warm', 'happy'],
    cfg: { provider: 'gemini', chatModel: 'gemini-4-hydrogen', apiKeys: { gemini: 'k-test' }, temperature: 0.7, maxTokens: 600 },
  });
  await h1.exports.callActiveChatModel({
    sysPrompt: 'Test',
    history: [{ role: 'user', parts: [{ text: 'Hi' }] }],
    allowedExprKeys: ['warm', 'happy'],
    cfg: { provider: 'gemini', chatModel: 'gemini-3.8-flash', apiKeys: { gemini: 'k-test' }, temperature: 0.7, maxTokens: 600 },
    compactMode: true,
  });
  await h1.exports.callActiveChatModel({
    sysPrompt: 'Test',
    history: [{ role: 'user', parts: [{ text: 'Hi' }] }],
    allowedExprKeys: ['warm', 'happy'],
    cfg: { provider: 'gemini', chatModel: 'gemini-2.5-flash', apiKeys: { gemini: 'k-test' }, temperature: 0.7, maxTokens: 600 },
  });

  const hydrogenGen = recordedRequests[0].body.generationConfig;
  const flash38Gen = recordedRequests[1].body.generationConfig;
  const flash25Gen = recordedRequests[2].body.generationConfig;
  assert.deepEqual(hydrogenGen.thinkingConfig, { thinkingLevel: 'LOW' }, 'gemini-4-hydrogen sets thinkingLevel: LOW');
  assert.equal(hydrogenGen.thinkingConfig.thinkingBudget, undefined, 'never sends deprecated thinkingBudget');
  assert.ok(hydrogenGen.maxOutputTokens >= 8192, `gemini-4-hydrogen gets >= 8192 maxOutputTokens (got ${hydrogenGen.maxOutputTokens})`);
  assert.deepEqual(flash38Gen.thinkingConfig, { thinkingLevel: 'LOW' }, 'gemini-3.8-flash compact mode sets thinkingLevel: LOW');
  assert.ok(flash38Gen.maxOutputTokens >= 8192, 'gemini-3.8-flash compact mode keeps >= 8192 maxOutputTokens floor');
  assert.equal(flash25Gen.maxOutputTokens, 600, 'gemini-2.5-flash preserves exact base maxTokens');
  assert.equal(flash25Gen.thinkingConfig, undefined, 'gemini-2.5-flash omits thinkingConfig');

  chatModeScenario = 'max_tokens_thought_only';
  await assert.rejects(
    () => h1.exports.callActiveChatModel({
      sysPrompt: 'Test',
      history: [{ role: 'user', parts: [{ text: 'Hi' }] }],
      allowedExprKeys: ['warm'],
      cfg: { provider: 'gemini', chatModel: 'gemini-4-hydrogen', apiKeys: { gemini: 'k-test' }, maxTokens: 600 },
    }),
    (err) => err?.finishReason === 'MAX_TOKENS',
    'thought-only MAX_TOKENS output throws Error with finishReason=MAX_TOKENS',
  );

  // Vision describe parity (4096 + LOW + !p.thought filter vs 320 on 2.5)
  chatModeScenario = 'vision_with_thought';
  recordedRequests.length = 0;
  const v4 = await h1.exports.describeCompanionReferencePhoto(
    { base64: 'ZmFrZQ==', mimeType: 'image/jpeg' },
    { provider: 'gemini', chatModel: 'gemini-4-hydrogen', apiKeys: { gemini: 'k-test' } },
  );
  assert.equal(v4?.outfitName, 'Cream Knit', 'vision ignores thought:true part and parses non-thought JSON');
  assert.equal(recordedRequests[0].body.generationConfig.maxOutputTokens, 4096);
  assert.deepEqual(recordedRequests[0].body.generationConfig.thinkingConfig, { thinkingLevel: 'LOW' });

  await h1.exports.describeCompanionReferencePhoto(
    { base64: 'ZmFrZQ==', mimeType: 'image/jpeg' },
    { provider: 'gemini', chatModel: 'gemini-2.5-flash', apiKeys: { gemini: 'k-test' } },
  );
  assert.equal(recordedRequests[1].body.generationConfig.maxOutputTokens, 320);
  assert.equal(recordedRequests[1].body.generationConfig.thinkingConfig, undefined);

  // 2. 2-stage HTTP 400 retry & Canvas 2.5 fallback stripping
  const stageCalls = [];
  const h2 = loadRealAppHelpers({
    canvasOnly: true,
    fetchImpl: async (url, opts) => {
      const u = String(url);
      const genCfg = JSON.parse(opts.body).generationConfig;
      stageCalls.push({ u, hasSchema: Boolean(genCfg.responseSchema), thinkingConfig: genCfg.thinkingConfig || null });
      if (stageCalls.length === 1) return { ok: false, status: 400, headers: new Headers(), text: async () => 'bad schema' };
      if (stageCalls.length === 2) return { ok: false, status: 400, headers: new Headers(), text: async () => 'bad thinking' };
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ candidates: [{ content: { parts: [{ text: '{"expression":"warm","reply":"Stage 2 ok"}' }] } }] }),
      };
    },
  });
  const stageReply = await h2.exports.callActiveChatModel({
    sysPrompt: 'Test',
    history: [{ role: 'user', parts: [{ text: 'Hi' }] }],
    allowedExprKeys: ['warm'],
    cfg: { provider: 'gemini', chatModel: 'gemini-4-hydrogen', apiKeys: { gemini: 'k-test' } },
  });
  assert.equal(stageReply, '{"expression":"warm","reply":"Stage 2 ok"}');
  assert.equal(stageCalls.length, 3);
  assert.equal(stageCalls[0].hasSchema, true);
  assert.equal(stageCalls[1].hasSchema, false, '400 stage 1 strips responseSchema first');
  assert.deepEqual(stageCalls[1].thinkingConfig, { thinkingLevel: 'LOW' }, '400 stage 1 preserves thinkingLevel LOW');
  assert.equal(stageCalls[2].thinkingConfig, null, '400 stage 2 strips thinkingConfig only after stage 1 still gets 400');

  // Canvas fallback to gemini-2.5-flash automatically strips thinkingConfig
  const fallbackCalls = [];
  const h3 = loadRealAppHelpers({
    canvasOnly: true,
    fetchImpl: async (url, opts) => {
      const u = String(url);
      const genCfg = JSON.parse(opts.body).generationConfig;
      fallbackCalls.push({ u, thinkingConfig: genCfg.thinkingConfig || null });
      if (u.includes('gemini-3.5-flash-lite')) {
        return { ok: false, status: 404, headers: new Headers(), text: async () => 'not found' };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ candidates: [{ content: { parts: [{ text: '{"expression":"warm","reply":"Fallback 2.5 ok"}' }] } }] }),
      };
    },
  });
  const fb25 = await h3.exports.callActiveChatModel({
    sysPrompt: 'Test',
    history: [{ role: 'user', parts: [{ text: 'Hi' }] }],
    allowedExprKeys: ['warm'],
    cfg: { provider: 'gemini', chatModel: 'gemini-3.5-flash-lite' },
  });
  assert.ok(fb25.includes('Fallback 2.5 ok'));
  assert.ok(fallbackCalls[0].u.includes('gemini-3.5-flash-lite') && fallbackCalls[0].thinkingConfig !== null);
  assert.ok(fallbackCalls[1].u.includes('gemini-2.5-flash') && fallbackCalls[1].thinkingConfig === null, 'fallback to 2.5 strips thinkingConfig');

  const modalsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'modalsAndChatUI.js'), 'utf8');
  const modalsLines = modalsSrc.split('\n').length;
  assert.ok(modalsLines <= 1095 && modalsLines < 1200, `modalsAndChatUI.js stays <= 1,095 lines (got ${modalsLines})`);
  assert.ok(
    modalsSrc.includes("chatError?.finishReason === 'MAX_TOKENS'")
      && modalsSrc.includes('AI response truncated (thinking token limit)'),
    'modalsAndChatUI.js shows actionable MAX_TOKENS toast',
  );
  const imgSrc = fs.readFileSync(path.join(rootDir, 'src', 'ai', 'imageProviderEngine.js'), 'utf8');
  assert.ok(imgSrc.includes("isGeminiThinkingLevelModel,\n} from './providerEngine.js';"), 'imageProviderEngine.js shares classifier without duplicating regex');
});

test('Milestone 5a Final Beat 3 (v2.10.0-beta.3): Plutchik 480x480 wheel geometry, app.css 330px cap, upright radial/tangential labels & 0 dyad/petal overlaps', () => {
  assert.ok(publicHtml.includes('id="plutchik-svg" viewBox="0 0 480 480"'), 'public/index.html updates #plutchik-svg viewBox to 480 480');
  assert.ok(!publicHtml.includes('max-w-[330px]'), 'public/index.html never uses uncompiled Tailwind arbitrary class max-w-[330px]');
  assert.ok(!publicHtml.includes('max-w-[280px]'), 'public/index.html removes legacy max-w-[280px]');
  const appCss = fs.readFileSync(path.join(rootDir, 'public', 'styles', 'app.css'), 'utf8');
  assert.match(appCss, /#plutchik-svg\s*\{[^}]*max-width:\s*330px/, 'app.css caps #plutchik-svg max-width: 330px');

  const uiRaw = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'faceAndVoiceStudioUI.js'), 'utf8');
  assert.ok(uiRaw.includes('outer ring r = 204'), 'faceAndVoiceStudioUI.js accurately documents r = 204');

  const { exports: ex } = loadRealAppHelpers();
  const uiSliceStart = uiRaw.indexOf('export function renderPlutchikWheelSVG(');
  const uiSliceEnd = uiRaw.indexOf('\nexport function renderCharacterSwitcherUI(');
  assert.ok(uiSliceStart >= 0 && uiSliceEnd > uiSliceStart);
  const uiSliceSrc = stripModuleSyntax(uiRaw.slice(uiSliceStart, uiSliceEnd));

  const mockSvg = {
    attrs: {},
    innerHTML: '',
    setAttribute(k, v) { this.attrs[k] = String(v); },
    querySelectorAll() { return []; },
  };
  const uiCtx = {
    EXPRESSIONS: ex.EXPRESSIONS,
    PLUTCHIK_PETALS: ex.PLUTCHIK_PETALS,
    PLUTCHIK_EXPRESSIONS: ex.PLUTCHIK_EXPRESSIONS,
    ALL_EXPRESSIONS: ex.ALL_EXPRESSIONS,
    EXPRESSION_MAP: ex.EXPRESSION_MAP,
    state: { ...ex.state, expression: 'warm', outfit: 'red', wheelFilter: 'primary' },
    appHooks: { setActiveSheet: () => {} },
    expressionCache: ex.expressionCache,
    getCacheKey: ex.getCacheKey,
    hasPrebuiltRedPortrait: ex.hasPrebuiltRedPortrait,
    getPrebuiltPortraitUrl: ex.getPrebuiltPortraitUrl,
    getActiveExpressionList: ex.getActiveExpressionList,
    isCustomCharacterActive: ex.isCustomCharacterActive,
    selectExpression: ex.selectExpression,
    generateExpressionPortrait: ex.generateExpressionPortrait,
    audioEngine: { playClick() {} },
    showToast: () => {},
    document: {
      getElementById: (id) => (id === 'plutchik-svg' ? mockSvg : null),
      querySelectorAll: () => [],
    },
  };
  vm.runInNewContext(uiSliceSrc, uiCtx, { filename: 'src/plutchik-geometry-check.js' });
  uiCtx.renderPlutchikWheelSVG();

  assert.equal(mockSvg.attrs.viewBox, '0 0 480 480');
  const svgHtml = mockSvg.innerHTML;
  assert.ok(svgHtml.includes('r="20"'), 'renders center hub r=20');
  assert.ok(svgHtml.includes('r="204"'), 'renders outer dashed guide circle r=204');

  const firstDyadIdx = svgHtml.indexOf('class="plutchik-dyad-btn"');
  const lastSegIdx = svgHtml.lastIndexOf('class="plutchik-seg');
  assert.ok(lastSegIdx > 0 && firstDyadIdx > lastSegIdx, 'renders all 24 petal segments BEFORE all 8 dyad pills');

  // Parse all 8 dyad pills & verify 0 overlap with each other and 0 intersection with petals
  const dyadRectMatches = [...svgHtml.matchAll(/<g class="plutchik-dyad-btn"[^>]*data-wheel-expr="([^"]+)"[^>]*>[\s\S]*?<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/g)];
  assert.equal(dyadRectMatches.length, 8, 'renders 8 primary dyad pills');
  const dyadRects = dyadRectMatches.map((m) => ({
    key: m[1],
    x: Number(m[2]),
    y: Number(m[3]),
    w: Number(m[4]),
    h: Number(m[5]),
  }));
  for (const r of dyadRects) {
    assert.equal(r.h, 18);
    assert.ok(r.x >= 4 && r.x + r.w <= 476 && r.y >= 4 && r.y <= 458, `dyad ${r.key} clamped safely inside 480x480 viewBox`);
  }
  for (let i = 0; i < dyadRects.length; i++) {
    for (let j = i + 1; j < dyadRects.length; j++) {
      const a = dyadRects[i];
      const b = dyadRects[j];
      const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      assert.ok(!(overlapX > 0 && overlapY > 0), `dyads ${a.key} and ${b.key} must not overlap`);
    }
    const r = dyadRects[i];
    for (const petal of ex.PLUTCHIK_PETALS) {
      for (let rad = 134; rad <= 178; rad += 2) {
        const halfSpan = rad <= 164 ? 17 : 17 * ((178 - rad) / 14);
        for (let da = -halfSpan; da <= halfSpan; da += 1.5) {
          const radAng = ((petal.angle + da) * Math.PI) / 180;
          const qx = 240 + rad * Math.cos(radAng);
          const qy = 240 + rad * Math.sin(radAng);
          const inside = qx >= r.x && qx <= r.x + r.w && qy >= r.y && qy <= r.y + r.h;
          assert.equal(inside, false, `dyad ${r.key} must not intersect petal ${petal.id} at r=${rad}`);
        }
      }
    }
  }

  // Parse all 24 petal labels & check upright angles, font sizes, and 0 OBB overlaps
  const petalTextMatches = [...svgHtml.matchAll(/<g data-wheel-expr="([^"]+)"[\s\S]*?<text x="([^"]+)" y="([^"]+)"[^>]*transform="rotate\(([^ ]+) [^"]+\)"\s*font-size="([^"]+)"[^>]*>([^<]+)<\/text>/g)];
  assert.equal(petalTextMatches.length, 24, 'renders 24 petal labels');
  const radFn = (d) => (d * Math.PI) / 180;
  const obbs = [];
  for (const m of petalTextMatches) {
    const [, key, xStr, yStr, rotStr, fsStr, label] = m;
    const tx = Number(xStr);
    const ty = Number(yStr);
    const rot = Number(rotStr);
    const fs = Number(fsStr);
    const expr = ex.EXPRESSION_MAP[key];
    assert.ok(rot >= -90 && rot <= 90, `petal label ${key} uses upright rotation (got ${rot})`);
    if (expr.tier === 'primary') assert.equal(fs, 8, 'primary fontSize is 8.0');
    if (expr.tier === 'mild') assert.equal(fs, 7.8, 'mild fontSize is 7.8');
    if (expr.tier === 'intense') assert.ok(Math.abs(Math.hypot(tx - 240, ty - 240) - 53) < 0.3, `${key} sits at r=53`);

    const hw = (label.length * fs * 0.56) / 2;
    const hh = (fs * 1.15) / 2;
    const c = Math.cos(radFn(rot));
    const s = Math.sin(radFn(rot));
    const pts = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([lx, ly]) => [tx + lx * c - ly * s, ty + lx * s + ly * c]);
    obbs.push({ id: key, pts });
  }
  for (const d of dyadRects) {
    obbs.push({ id: d.key, pts: [[d.x, d.y], [d.x + d.w, d.y], [d.x + d.w, d.y + d.h], [d.x, d.y + d.h]] });
  }
  const satOverlap = (a, b) => {
    for (const poly of [a, b]) {
      for (let i = 0; i < 4; i++) {
        const p1 = poly[i];
        const p2 = poly[(i + 1) % 4];
        const ax = -(p2[1] - p1[1]);
        const ay = p2[0] - p1[0];
        let minA = Infinity; let maxA = -Infinity;
        for (const p of a) { const v = p[0] * ax + p[1] * ay; if (v < minA) minA = v; if (v > maxA) maxA = v; }
        let minB = Infinity; let maxB = -Infinity;
        for (const p of b) { const v = p[0] * ax + p[1] * ay; if (v < minB) minB = v; if (v > maxB) maxB = v; }
        if (maxA <= minB || maxB <= minA) return false;
      }
    }
    return true;
  };
  for (let i = 0; i < obbs.length; i++) {
    for (let j = i + 1; j < obbs.length; j++) {
      assert.equal(satOverlap(obbs[i].pts, obbs[j].pts), false, `Plutchik elements ${obbs[i].id} and ${obbs[j].id} must have 0 OBB overlap`);
    }
  }
});

// =========================================================================
// MILESTONE 5b (v2.10.1-beta / vc40): SOUL & CONTINUITY REGRESSION TESTS
// =========================================================================

test('Milestone 5b (v2.10.1-beta): Stage 1 & 2 Emotion Engine — 11 audit bug fixes (VAD lexicon, salience, delta-only reconcile, headroom impulse, 0.34 directives)', () => {
  const { exports: ex } = loadRealAppHelpers();

  // Bug 1-4 (vadLexicon): neutral topic words no longer inflate polarity; standalone hate/benci; heart emoji dedup; negation guards
  const neutralExam = ex.analyzeUserAffect('What exam do we study tomorrow?');
  assert.equal(neutralExam.intent, 'exam_prep', 'neutral exam question still classifies exam_prep intent');
  assert.equal(neutralExam.matchCount, 0, 'neutral topic/question words (what/exam/study/tomorrow) do not pollute VAD polarity');

  const hateVad = ex.analyzeUserAffect('I hate this bug');
  assert.ok(hateVad.valence <= -0.45 && (hateVad.hints?.anger || 0) >= 0.30, 'standalone "hate" registers negative valence + anger hint');
  const benciVad = ex.analyzeUserAffect('Aku benci banget sama tugas ini');
  assert.ok(benciVad.valence <= -0.45 && (benciVad.hints?.anger || 0) >= 0.30, 'standalone "benci" registers negative valence + anger hint');

  const negatedIntent = ex.classifyUserIntent('I am not scared and not excited at all');
  assert.notEqual(negatedIntent, 'scare', 'negated "not scared" does not trigger scare intent');
  assert.notEqual(negatedIntent, 'celebration', 'negated "not excited" does not trigger celebration intent');

  const heartSingle = ex.analyzeUserAffect('❤️');
  assert.equal(heartSingle.matchCount, 1, '❤️ with VS16 is counted once, not double-counted with ❤');

  // Bug 5 (salience scoring): calm_counselor high trust=0.75 does not mask mild joy; energetic_sidekick at rest stays warm
  const calmProf = ex.createCharacterProfile({ id: 'calm_1', name: 'Calm', archetype: 'calm_counselor' });
  const calmAff = ex.createInitialAffectiveState(calmProf);
  calmAff.ai_internal_mood.joy = 0.56;
  calmAff.user_perception = { valence: 0.45, arousal: 0.25, control: 0.2, detected_gew_tag: 'joy', intent: 'general_chat' };
  assert.equal(ex.moodToExpressionKey(calmAff, { profile: calmProf }), 'joy', 'calm_counselor salience surfaces joy instead of baseline admiration');

  const sidekickProf = ex.createCharacterProfile({ id: 'side_1', name: 'Side', archetype: 'energetic_sidekick' });
  const sideRestAff = ex.createInitialAffectiveState(sidekickProf);
  assert.equal(ex.moodToExpressionKey(sideRestAff, { profile: sidekickProf }), 'warm', 'energetic_sidekick at rest stays warm instead of firing optimism dyad');

  // Bug 6 (delta-only llmUserVad reconciliation): identical LLM VAD does not double-inflate sadness
  const recAff = ex.createInitialAffectiveState(ex.getActiveCharacterProfile());
  const sadVad = ex.analyzeUserAffect('I feel so sad and lonely tonight');
  ex.updateAffectiveState(recAff, ex.getActiveCharacterProfile(), sadVad, sadVad.hints);
  const sadBefore = recAff.ai_internal_mood.sadness;
  ex.reconcileTurnAffect(recAff, ex.getActiveCharacterProfile(), {
    valence: sadVad.valence, arousal: sadVad.arousal, control: sadVad.control, gew_tag: 'sadness',
  }, null);
  assert.equal(recAff.ai_internal_mood.sadness, sadBefore, 'reconcileTurnAffect with identical llmUserVad applies zero double-update');

  // Bug 7 (headroom-scaled acute impulse + proportional opposite dampening above 0.45)
  const impAff = ex.createInitialAffectiveState(ex.getActiveCharacterProfile());
  impAff.ai_internal_mood.joy = 0.85;
  ex.applyAcuteTurnImpulse(impAff, 'joy', 0.28);
  assert.ok(impAff.ai_internal_mood.joy > 0.85 && impAff.ai_internal_mood.joy < 0.95, 'headroom-scaled impulse avoids 1.00 saturation ceiling');

  const propMood = { joy: 0.55, sadness: 0.40, trust: 0.20, disgust: 0.10, fear: 0.10, anger: 0.10, surprise: 0.10, anticipation: 0.10 };
  ex.applySymmetricOppositeDampening(propMood);
  assert.ok(propMood.sadness < 0.40 && propMood.sadness > 0.25, 'opposite dampening starts proportionally above 0.45');

  // Bug 8 (aligned 0.34 threshold + multi-axis dyad preservation in translateAffectToDirectives)
  const dyadAff = ex.createInitialAffectiveState(ex.getActiveCharacterProfile());
  dyadAff.ai_internal_mood.fear = 0.36;
  dyadAff.ai_internal_mood.surprise = 0.36;
  const dirs = ex.translateAffectToDirectives(dyadAff, ex.getActiveCharacterProfile(), { maxDirectives: 4 });
  const joinedDirs = dirs.join(' ');
  assert.ok(/caution|safety|unsettling/i.test(joinedDirs), '0.36 fear triggers directive at aligned 0.34 threshold');
  assert.ok(/amazement|curious/i.test(joinedDirs), '0.36 surprise co-emits alongside fear for multi-axis dyad preservation');
});

test('Milestone 5b (v2.10.1-beta): 7 Phase-4 regression scenarios, inferMood negation guard & cohesive Indonesian offline parity', () => {
  const { exports: ex } = loadRealAppHelpers();
  const prof = ex.getActiveCharacterProfile();

  // Bug 9: inferMood negation guard ("zero anger", "no fear", "tidak sedih")
  assert.notEqual(ex.inferMood('I have zero anger about this', true), 'anger', 'inferMood guards negated "zero anger"');
  assert.notEqual(ex.inferMood('no fear at all', true), 'fear', 'inferMood guards negated "no fear"');
  assert.notEqual(ex.inferMood('aku tidak sedih kok', true), 'sadness', 'inferMood guards Indonesian negated "tidak sedih"');

  // Scenario 1: Neutral study question -> thinking (not surprise from "what")
  const s1Vad = ex.analyzeUserAffect('What exam do we study tomorrow?');
  const s1Aff = ex.createInitialAffectiveState(prof);
  ex.updateAffectiveState(s1Aff, prof, s1Vad, s1Vad.hints);
  const s1Res = ex.parseChatReply(null, 'What exam do we study tomorrow?', true, { vad: s1Vad, affective: s1Aff });
  assert.equal(s1Res.expression, 'thinking', `neutral exam question resolves to thinking (got ${s1Res.expression})`);

  // Scenario 2: "I am so tired tonight" strictly resolves to 'cozy' while severe grief stays 'grief'
  const s2Vad = ex.analyzeUserAffect('I am so tired tonight');
  const s2Aff = ex.createInitialAffectiveState(prof);
  ex.updateAffectiveState(s2Aff, prof, s2Vad, s2Vad.hints);
  const s2Res = ex.parseChatReply(null, 'I am so tired tonight', true, { vad: s2Vad, affective: s2Aff });
  assert.equal(s2Res.expression, 'cozy', `tired user must strictly resolve to cozy (got ${s2Res.expression})`);

  const griefVad = ex.analyzeUserAffect('I am heartbroken and exhausted');
  const griefAff = ex.createInitialAffectiveState(prof);
  ex.updateAffectiveState(griefAff, prof, griefVad, griefVad.hints);
  const griefRes = ex.parseChatReply(null, 'I am heartbroken and exhausted', true, { vad: griefVad, affective: griefAff });
  assert.equal(griefRes.expression, 'grief', `severe grief >= 0.58 must not be swallowed by cozy (got ${griefRes.expression})`);

  // Scenario 3: Indonesian sad/overwhelmed offline reply is 100% cohesive Indonesian (no English opener + ID follow-up mashup)
  const idVad = ex.analyzeUserAffect('Aku lagi capek banget dan stres sama tugas kuliah malam ini');
  assert.equal(idVad.isIndonesian, true, 'Indonesian message sets isIndonesian=true');
  const idAff = ex.createInitialAffectiveState(prof);
  ex.updateAffectiveState(idAff, prof, idVad, idVad.hints);
  const idOut = ex.composeOfflineReply({
    userText: 'Aku lagi capek banget dan stres sama tugas kuliah malam ini',
    vad: idVad,
    affective: idAff,
    profile: prof,
    memories: [{ id: 'm1', text: "User's name is Alvito", tier: 'core', pinned: true }],
  });
  assert.ok(!/\b(Want to pick|Grab a sip|Pause right there|I hear you)\b/.test(idOut.reply), `Indonesian offline reply must not mix English opener/follow-up (got: ${idOut.reply})`);

  // Scenario 4: buildContextBridge activates user name on sad_support / overwhelmed bucket (Bug 10)
  const enSadVad = ex.analyzeUserAffect('I feel so heartbroken and sad tonight');
  const enSadOut = ex.composeOfflineReply({
    userText: 'I feel so heartbroken and sad tonight',
    vad: enSadVad,
    affective: ex.createInitialAffectiveState(prof),
    profile: prof,
    memories: [{ id: 'm1', text: "User's name is Alvito", tier: 'core', pinned: true }],
  });
  assert.ok(enSadOut.reply.includes('Alvito'), `sad_support bucket bridge includes user name (got: ${enSadOut.reply})`);
});

test('Milestone 5b (v2.10.1-beta.2): Stage 3 expressionMapper (15 styles + 5-8 shortlist), 37-key parser escape hatch & compact <=180 tokens', () => {
  const { exports: ex } = loadRealAppHelpers();
  assert.ok(ex.EXPRESSIVE_STYLE_IDS.length >= 14 && ex.EXPRESSIVE_STYLE_IDS.length <= 16, `14-16 expressive styles (got ${ex.EXPRESSIVE_STYLE_IDS.length})`);

  const prof = ex.getActiveCharacterProfile();
  const aff = ex.createInitialAffectiveState(prof);
  aff.ai_internal_mood.anger = 0.48;
  const highWarmthProf = ex.createCharacterProfile({
    ...prof,
    traitSliders: { warmth: 82, energy: 55, calmness: 60, sensitivity: 45 },
  });
  const styled = ex.resolveExpressiveStyle({ affective: aff, profile: highWarmthProf });
  assert.equal(styled.styleId, 'dry_exasperation', 'high warmth + mild anger selects dry_exasperation display rule');
  assert.equal(styled.deliveryCues.length, 2, 'emits 2 VAD delivery cues');
  assert.ok(styled.poseShortlist.length >= 5 && styled.poseShortlist.length <= 8, `poseShortlist length 5-8 (got ${styled.poseShortlist.length})`);
  assert.ok(styled.poseShortlist.every((k) => Boolean(ex.EXPRESSION_MAP[k])), 'all shortlist keys exist in catalog');

  // Full prompt includes Expressive Style, Flexible Agency, and 5-8 shortlist (not all 37 pipe-separated)
  const fullPrompt = ex.buildFullSystemPrompt({ profile: highWarmthProf, affective: aff });
  assert.ok(fullPrompt.includes('Expressive Style — Dry Exasperation'), 'full prompt injects Expressive Style');
  assert.ok(fullPrompt.includes('CONVERSATIONAL AGENCY'), 'full prompt includes Flexible Conversational Agency');
  const exprListMatch = fullPrompt.match(/one of \(([^)]+)\)/);
  assert.ok(exprListMatch, 'full prompt declares expression shortlist');
  const promptChoices = exprListMatch[1].split(' | ');
  assert.ok(promptChoices.length >= 5 && promptChoices.length <= 8, `full prompt offers 5-8 shortlist choices (got ${promptChoices.length})`);

  // Escape hatch: parseChatReply still accepts ALL 37 catalog keys even if outside shortlist
  const escapeParsed = ex.parseChatReply('{"expression":"loathing","reply":"No way, hard pass!","new_memories":[]}', 'gross', false);
  assert.equal(escapeParsed.expression, 'loathing', 'parseChatReply preserves 37-key escape hatch tolerance');

  // Compact prompt stays <= 180 tokens even with locked Marlowe bioCardMicro + 10 memories + customNote
  const compactPrompt = ex.buildCompactSystemPrompt({
    profile: prof,
    affective: aff,
    memories: Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, text: `User studies organic chemistry chapter ${i}`, tier: i === 0 ? 'core' : 'situational', pinned: i === 0 })),
    userText: 'chemistry exam tonight',
    customNote: 'Keep replies witty and concise in casual English',
  });
  const tok = ex.estimateTokenCount(compactPrompt);
  assert.ok(tok <= 180, `buildCompactSystemPrompt must stay <= 180 tokens (got ${tok})`);
  assert.ok(compactPrompt.includes('Bio:') && compactPrompt.includes('Marlowe, BC'), 'Alice compact prompt includes Marlowe, BC bioCardMicro');
  assert.ok(!/\b0\.\d+\b/.test(compactPrompt), 'compact prompt contains zero raw floats');
});

test('Milestone 5b (v2.10.1-beta.2): Locked Marlowe/Yogyakarta Alice Bio Card, legacy upgrade, custom isolation & 4 Trait Sliders math', () => {
  const { exports: ex } = loadRealAppHelpers();

  // Alice has exact locked Marlowe, BC / Yogyakarta canon Bio Card (zero truncation)
  const alice = ex.getActiveCharacterProfile();
  assert.equal(alice.id, 'alice');
  assert.equal(alice.bioCard.backstory, "Indonesian undergrad from Yogyakarta studying abroad in Marlowe, BC—a rainy coastal Pacific Northwest college town near Vancouver (~14–15h behind WIB). Lives in Room 204 of St. Jude's House; close with her warm, fussy Mom, quiet Dad, and chaotic younger brother back home.");
  assert.equal(alice.bioCard.studies_or_work, '3rd-year Counseling & Interpersonal Psychology major; part-time Research Assistant in the Affective Computing & Emotion Lab (VAD/Plutchik self-tracking).');
  assert.equal(alice.bioCard.quirks_and_hobbies, 'Collects secondhand books, loves vinyl Rhodes/Lo-Fi cafés, suffers dramatically through Thursday stats software, forgets umbrellas, craves warm Jogja comfort food on cold rainy nights, and carries a crisp, affectionate teasing streak during study banter when calling out procrastination or skipped sleep.');
  assert.equal(alice.bioCard.current_life_arc, 'Prepping her 4th-year thesis on how cozy third places and quiet daily rituals help international students manage burnout and homesickness.');
  assert.equal(alice.bioCardMicro, ex.DEFAULT_ALICE_BIO_CARD_MICRO);
  assert.equal(ex.isCanonAliceBioCard(alice.bioCard), true);

  // Legacy v2.10.1-beta placeholders upgrade cleanly to locked canon; user-edited fields stay intact
  const upgraded = ex.normalizeBioCard({
    backstory: 'Indonesian undergraduate living in a cozy dorm room, balancing late-night lectures with warm lo-fi study sessions.',
    studies_or_work: 'Custom user major edit',
    quirks_and_hobbies: 'Brewing warm tea in her dark ceramic mug, rainy-night lo-fi playlists, dry playful teasing, and margin doodles.',
    current_life_arc: 'Pacing through midterms and side projects one calm sprint at a time while keeping her desk cozy.',
  }, true);
  assert.ok(upgraded.backstory.includes('Marlowe, BC'), 'legacy Alice backstory upgrades to Marlowe canon');
  assert.equal(upgraded.studies_or_work, 'Custom user major edit', 'real user Bio Card edit is preserved');
  assert.ok(upgraded.quirks_and_hobbies.includes('Jogja'), 'legacy Alice quirks upgrades to locked canon');
  assert.ok(upgraded.current_life_arc.includes('4th-year thesis'), 'legacy Alice life arc upgrades to locked canon');

  // Custom companion initializes with EMPTY Bio Card & bioCardMicro (zero Alice bleed)
  const custom = ex.createCharacterProfile({ id: 'char_hana', name: 'Hana', personaPrompt: 'calm architecture student' });
  assert.equal(custom.bioCard.backstory, '', 'custom companion backstory is empty');
  assert.equal(custom.bioCard.studies_or_work, '', 'custom companion studies_or_work is empty');
  assert.equal(custom.bioCard.quirks_and_hobbies, '', 'custom companion quirks_and_hobbies is empty');
  assert.equal(custom.bioCard.current_life_arc, '', 'custom companion current_life_arc is empty');
  assert.equal(custom.bioCardMicro, '', 'custom companion bioCardMicro is empty');
  assert.equal(ex.buildCompactBioSummary(custom.bioCard, 60), '', 'custom companion compact bio summary is empty');

  const customFullPrompt = ex.buildFullSystemPrompt({ profile: custom });
  assert.ok(!customFullPrompt.includes('CHARACTER BIO CARD:'), 'custom companion with empty bio omits CHARACTER BIO CARD block');
  assert.ok(!/Yogyakarta|Marlowe|Affective Computing|St\. Jude/i.test(customFullPrompt), 'zero Alice canon bio bleed into custom full prompt');

  const customCompactPrompt = ex.buildCompactSystemPrompt({ profile: custom });
  assert.ok(!customCompactPrompt.includes('Bio:'), 'custom companion with empty bio omits Bio: line in compact prompt');
  assert.ok(!/Yogyakarta|Marlowe|Affective Lab/i.test(customCompactPrompt), 'zero Alice canon bio bleed into custom compact prompt');

  // 4 Trait Sliders -> baseline_personality & decay_rate math + Custom archetype detection
  const lowCalm = ex.derivePersonalityFromTraitSliders({ warmth: 80, energy: 75, calmness: 20, sensitivity: 85 });
  const highCalm = ex.derivePersonalityFromTraitSliders({ warmth: 80, energy: 75, calmness: 90, sensitivity: 20 });
  assert.ok(highCalm.decay_rate < lowCalm.decay_rate, 'higher calmness yields steadier, slower-drifting decay_rate (matching calm_counselor vs energetic_sidekick)');
  assert.ok(highCalm.baseline_personality.trust > 0.65, 'high warmth raises baseline trust');
  assert.equal(ex.detectArchetypeFromSliders({ warmth: 80, energy: 25, calmness: 90, sensitivity: 20 }), 'custom', 'divergent sliders detect Custom archetype');
  assert.equal(ex.detectArchetypeFromSliders(ex.PERSONALITY_ARCHETYPES.calm_counselor.traitSliders), 'calm_counselor', 'preset sliders match archetype');
});

test('Milestone 5b (v2.10.1-beta.2): Independent per-tier memory quotas (16/24/40=80), <=24 Cloud prompt cap (<=12 core/pinned), backup round-trip & guardrails', () => {
  const { exports: ex } = loadRealAppHelpers();
  assert.deepEqual({ ...ex.MEMORY_TIER_QUOTAS }, { core: 16, preference: 24, situational: 40 }, 'independent per-tier quotas are 16/24/40');
  assert.equal(ex.DEFAULT_MAX_MEMORIES, 80, 'combined storage cap is 80');
  assert.equal(ex.PROMPT_MAX_MEMORIES, 24, 'Cloud/full-mode prompt memory cap is 24');
  assert.equal(ex.PROMPT_CORE_PINNED_CAP, 12, 'Cloud/full-mode core+pinned cap is 12');

  // 1. Core/preference growth must NEVER evict situational notes
  const mems = [];
  for (let i = 0; i < 18; i++) mems.push({ id: `c_${i}`, text: `User's core fact ${i}`, tier: 'core', pinned: false, createdAt: 1000 + i });
  for (let i = 0; i < 28; i++) mems.push({ id: `pref_${i}`, text: `User likes snack ${i}`, tier: 'preference', pinned: false, createdAt: 2000 + i });
  for (let i = 0; i < 40; i++) mems.push({ id: `sit_${i}`, text: `Studied chapter ${i} today`, tier: 'situational', pinned: false, createdAt: 3000 + i });

  const pruned = ex.pruneMemoriesByTier(mems, ex.MEMORY_TIER_QUOTAS);
  const c1 = ex.countMemoriesByTier(pruned);
  assert.equal(c1.core, 18, 'all core items preserved (never auto-evicted)');
  assert.equal(c1.preference, 24, 'preference capped independently at 24');
  assert.equal(c1.situational, 40, 'all 40 situational notes untouched by core/preference overflow');
  assert.ok(!pruned.some((m) => m.id === 'pref_0') && pruned.some((m) => m.id === 'pref_4'), 'oldest unpinned preferences evicted first');
  assert.ok(pruned.some((m) => m.id === 'sit_0'), 'oldest situational note sit_0 survives core/preference growth');

  // 2. Situational overflow evicts oldest unpinned situational only, preserving pinned & other tiers
  const sitOverflow = [
    ...pruned.filter((m) => m.tier !== 'situational'),
    { id: 'sit_pin_1', text: 'Pinned deadline note 1', tier: 'situational', pinned: true, createdAt: 500 },
    { id: 'sit_pin_2', text: 'Pinned deadline note 2', tier: 'situational', pinned: true, createdAt: 501 },
    ...Array.from({ length: 45 }, (_, i) => ({ id: `so_${i}`, text: `Daily note ${i}`, tier: 'situational', pinned: false, createdAt: 4000 + i })),
  ];
  const prunedSit = ex.pruneMemoriesByTier(sitOverflow, ex.MEMORY_TIER_QUOTAS);
  const c2 = ex.countMemoriesByTier(prunedSit);
  assert.equal(c2.situational, 40, 'situational capped independently at 40');
  assert.ok(prunedSit.some((m) => m.id === 'sit_pin_1') && prunedSit.some((m) => m.id === 'sit_pin_2'), 'pinned situational items never auto-evicted');
  assert.ok(!prunedSit.some((m) => m.id === 'so_0') && prunedSit.some((m) => m.id === 'so_44'), 'oldest unpinned situational notes evicted');
  assert.equal(c2.preference, 24, 'preference quota untouched by situational overflow');

  // 3. Full-mode buildMemoryPromptBlock caps injection at <= 24 (<= 12 core+pinned + >= 12 contextual)
  const fullPool = [
    ...Array.from({ length: 16 }, (_, i) => ({ id: `fc_${i}`, text: `Core fact ${i}`, tier: 'core', pinned: i < 4, createdAt: 1000 + i })),
    ...Array.from({ length: 24 }, (_, i) => ({ id: `fp_${i}`, text: `User likes drink ${i}`, tier: 'preference', pinned: false, createdAt: 2000 + i })),
    ...Array.from({ length: 40 }, (_, i) => ({ id: `fs_${i}`, text: `Reviewed chapter ${i}`, tier: 'situational', pinned: false, createdAt: 3000 + i })),
  ];
  ex.state.memories = fullPool;
  const block = ex.buildMemoryPromptBlock(Date.now(), { userText: 'chapter 39 drink 23' });
  const bulletLines = block.split('\n').filter((l) => l.startsWith('- '));
  const prioBullets = bulletLines.filter((l) => l.startsWith('- [core] ') || l.startsWith('- [pinned] '));
  assert.equal(bulletLines.length, 24, `full-mode buildMemoryPromptBlock injects exactly 24 when 80 stored (got ${bulletLines.length})`);
  assert.equal(prioBullets.length, 12, `core+pinned bullets capped at 12 (got ${prioBullets.length})`);
  assert.equal(bulletLines.length - prioBullets.length, 12, 'remaining 12 slots filled with relevant/recent preference & situational items');

  // 4. Backup export/import round-trip preserves exact 16/24/40=80 quotas without dropping situational notes
  const exportedJson = JSON.stringify(ex.buildBackupPayload());
  const { exports: ex2 } = loadRealAppHelpers();
  ex2.importBackupJson(exportedJson);
  const rc = ex2.countMemoriesByTier(ex2.state.memories);
  assert.deepEqual({ core: rc.core, preference: rc.preference, situational: rc.situational, total: rc.total }, { core: 16, preference: 24, situational: 40, total: 80 });

  // 5. Legacy v2.10.0 backup migration infers core/preference/situational tiers and preserves pinned
  ex.state.memories = [];
  if (ex.state.characters?.alice?.memory) ex.state.characters.alice.memory.items = [];
  const legacyBackup = JSON.stringify({
    version: 2,
    activeCharacterId: 'alice',
    characters: {
      alice: {
        memory: {
          enabled: true,
          items: [
            { id: 'leg_1', text: "User's name is Alvito", createdAt: 100 },
            { id: 'leg_2', text: 'User likes iced matcha', createdAt: 200 },
            { id: 'leg_3', text: 'Reviewed calculus notes tonight', createdAt: 300 },
          ],
        },
      },
    },
  });
  ex.importBackupJson(legacyBackup);
  const byText = Object.fromEntries(ex.state.memories.map((m) => [m.text, m]));
  assert.equal(byText["User's name is Alvito"]?.tier, 'core', 'legacy name memory promoted to core');
  assert.equal(byText['User likes iced matcha']?.tier, 'preference', 'legacy likes memory promoted to preference');
  assert.equal(byText['Reviewed calculus notes tonight']?.tier, 'situational', 'legacy situational note defaults to situational');
  assert.equal(byText["User's name is Alvito"]?.pinned, false, 'legacy memories initialize pinned=false');

  // 6. Static guardrail: zero raw .slice(-MAX_MEMORIES) or .slice(-maxMemories) across memory/persistence/backup modules
  for (const rel of ['src/character/memoryAndResetUtils.js', 'src/character/statePersistence.js', 'src/character/sessionBackup.js']) {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(!/\.slice\(\s*-\s*(?:MAX_MEMORIES|maxMemories)\s*\)/.test(src), `${rel} must use pruneMemoriesByTier instead of raw .slice(-MAX_MEMORIES)`);
  }

  // 7. Line-count & precompiled CSS guardrails
  const modalsLines = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'modalsAndChatUI.js'), 'utf8').split('\n').length;
  assert.ok(modalsLines <= 1091, `modalsAndChatUI.js must stay <= 1,091 lines (got ${modalsLines})`);
  const personaUiSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'personaAndMemoryUI.js'), 'utf8');
  const secModalsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'secondaryModals.js'), 'utf8');
  assert.ok(secModalsSrc.includes('id="memory-tier-counts"') && secModalsSrc.includes('0 / 80'), 'secondaryModals.js renders 0 / 80 and #memory-tier-counts');
  for (const forbidden of ['accent-amber-400', 'accent-emerald-400', 'text-amber-300', 'border-amber-400/40', 'border-rose-400/40', 'bg-indigo-500/20', 'line-clamp-2', 'resize-y', 'min-h-[60px]']) {
    assert.ok(!personaUiSrc.includes(forbidden) && !secModalsSrc.includes(forbidden) && !publicHtml.includes(forbidden), `must not use uncompiled Tailwind class: ${forbidden}`);
  }
});

test('Milestone 5b (v2.10.1-beta.3): Multi-turn sequential grief recovery (+10s), echo-guard no-refill & extremeKeyGate step-down', () => {
  const { exports: ex } = loadRealAppHelpers();

  const runFourTurnSequence = (profile, label) => {
    const t0 = 1_760_000_000;
    const aff = ex.createInitialAffectiveState(profile, t0);
    const turns = [
      { text: 'I am heartbroken and exhausted', now: t0 },
      { text: 'What exam do we study tomorrow?', now: t0 + 10 },
      { text: 'I am so tired tonight', now: t0 + 20 },
      { text: 'Good morning! Ready to study?', now: t0 + 30 },
    ];
    const results = [];
    for (const turn of turns) {
      const vad = ex.analyzeUserAffect(turn.text);
      ex.updateAffectiveState(aff, profile, vad, vad.hints, turn.now);
      const out = ex.composeOfflineReply({
        userText: turn.text,
        vad,
        affective: aff,
        profile,
        memories: [],
      });
      ex.reconcileTurnAffect(aff, profile, null, out.expression, turn.now);
      results.push({
        expression: out.expression,
        sadness: aff.ai_internal_mood.sadness,
        lastExpression: aff.last_expression,
      });
    }
    assert.equal(results[0].expression, 'grief', `${label} Turn 1 resolves to grief (got ${results[0].expression})`);
    assert.equal(results[0].lastExpression, 'grief', `${label} Turn 1 persists last_expression='grief'`);
    assert.notEqual(results[1].expression, 'grief', `${label} Turn 2 must break out of grief (got ${results[1].expression}, sadness=${results[1].sadness.toFixed(3)})`);
    assert.equal(results[1].expression, 'thinking', `${label} Turn 2 resolves cleanly to thinking (got ${results[1].expression}, sadness=${results[1].sadness.toFixed(3)})`);
    assert.equal(results[2].expression, 'cozy', `${label} Turn 3 resolves strictly to cozy (got ${results[2].expression}, sadness=${results[2].sadness.toFixed(3)})`);
    assert.ok(['excited', 'happy', 'warm'].includes(results[3].expression), `${label} Turn 4 resolves to warm/happy/excited (got ${results[3].expression}, sadness=${results[3].sadness.toFixed(3)})`);
    return results;
  };

  // 1. Single shared-state sequential 4-turn offline recovery on cozy_study_buddy (+10s apart, zero resets)
  const buddyProf = { ...ex.getActiveCharacterProfile(), ...ex.PERSONALITY_ARCHETYPES.cozy_study_buddy };
  const buddyRes = runFourTurnSequence(buddyProf, 'cozy_study_buddy');
  assert.ok(buddyRes[1].sadness < 0.34, `cozy_study_buddy Turn 2 sadness < 0.34 (got ${buddyRes[1].sadness.toFixed(3)})`);
  assert.ok(buddyRes[3].sadness < 0.20, `cozy_study_buddy Turn 4 sadness < 0.20 (got ${buddyRes[3].sadness.toFixed(3)})`);

  // 2. Slower decay archetype (calm_counselor, decay_rate = 0.03) also recovers cleanly across all 4 turns
  const calmProf = { ...ex.getActiveCharacterProfile(), ...ex.PERSONALITY_ARCHETYPES.calm_counselor };
  runFourTurnSequence(calmProf, 'calm_counselor');

  // 3. Echo-guard: residual negative state with neutral turn must NEVER self-refill via reconcileTurnAffect
  const echoAff = ex.createInitialAffectiveState(buddyProf, 1_760_000_100);
  echoAff.ai_internal_mood.sadness = 0.65;
  echoAff.user_perception = { valence: 0, arousal: 0, control: 0, detected_gew_tag: 'neutral', intent: 'general_chat', source: 'local_vad' };
  echoAff.last_turn_hints = {};
  assert.equal(ex.shouldApplyTurnImpulse(echoAff, 'grief'), false, 'shouldApplyTurnImpulse blocks residual grief without matching trigger');
  assert.equal(ex.shouldApplyTurnImpulse(echoAff, 'sadness'), false, 'shouldApplyTurnImpulse blocks residual sadness without matching trigger');
  ex.reconcileTurnAffect(echoAff, buddyProf, null, 'grief', 1_760_000_105);
  assert.ok(echoAff.ai_internal_mood.sadness <= 0.65, `reconcileTurnAffect echo guard prevents sadness refill (got ${echoAff.ai_internal_mood.sadness.toFixed(3)})`);

  // 4. extremeKeyGate consecutive-turn step-down for all 4 extreme keys when lacking a fresh extreme trigger
  assert.deepEqual({ ...ex.EXTREME_KEY_STEP_DOWN }, {
    grief: 'sadness',
    terror: 'apprehension',
    rage: 'annoyance',
    loathing: 'disappointment',
  });
  for (const [extremeKey, steppedKey] of Object.entries(ex.EXTREME_KEY_STEP_DOWN)) {
    const gateAff = ex.createInitialAffectiveState(buddyProf);
    gateAff.last_expression = extremeKey;
    gateAff.last_turn_hints = {};
    gateAff.user_perception.valence = 0;
    assert.equal(ex.extremeKeyGate(extremeKey, gateAff), steppedKey, `extremeKeyGate steps ${extremeKey} -> ${steppedKey}`);
  }
  // Fresh extreme trigger still allows repeating the extreme key
  const freshAff = ex.createInitialAffectiveState(buddyProf);
  freshAff.last_expression = 'grief';
  freshAff.last_turn_hints = { sadness: 0.70 };
  freshAff.user_perception.valence = -0.75;
  assert.equal(ex.extremeKeyGate('grief', freshAff), 'grief', 'fresh extreme trigger allows grief');

  // 5. normalizeAffectiveState preserves valid last_expression, rejects invalid, and migrates legacy objects
  const validNorm = ex.normalizeAffectiveState({ ai_internal_mood: {}, last_expression: 'grief', last_turn_hints: { sadness: 0.7, bogus: 9 } }, buddyProf);
  assert.equal(validNorm.last_expression, 'grief', 'valid last_expression preserved');
  assert.deepEqual({ ...validNorm.last_turn_hints }, { sadness: 0.7 }, 'valid hints sanitized and unknown keys dropped');
  const invalidNorm = ex.normalizeAffectiveState({ ai_internal_mood: {}, last_expression: 'not_a_real_pose' }, buddyProf);
  assert.equal(invalidNorm.last_expression, '', 'invalid last_expression rejected to empty string');
  const legacyNorm = ex.normalizeAffectiveState({ ai_internal_mood: { joy: 0.5 } }, buddyProf);
  assert.equal(legacyNorm.last_expression, '', 'legacy state without last_expression migrates to empty string');
  assert.deepEqual({ ...legacyNorm.last_turn_hints }, {}, 'legacy state without last_turn_hints migrates to {}');
});

test('Micro-Milestone 5b.2 (v2.10.2-beta): Full Character Bundle (.zip) round-trip, optional memories + 16/24/40 pruning, built-in Alice protection & 5a compat', async () => {
  const { exports: ex } = loadRealAppHelpers();

  const tinyWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  const tinyMp3 = 'data:audio/mpeg;base64,SUQzAwAAAAAAFlRJVDIAAAAMAAADdGVzdC12b2ljZQ==';

  // 1. Build a rich custom companion profile with bioCard, bioCardMicro, traitSliders, outfits[], reference, portraits, voices
  const customProfile = {
    id: 'hana_studio',
    name: 'Hana',
    archetype: 'custom',
    subtitle: 'Lo-Fi Architecture Student',
    accentColor: '#f59e0b',
    personaPrompt: 'calm architecture student who sketches rainy cafes',
    appearancePrompt: 'short chestnut bob, round glasses, warm cardigan',
    bioCard: {
      backstory: 'Grew up in Bandung and moved to Kyoto for studio design.',
      studies_or_work: '4th-year Architecture studio & café acoustics.',
      quirks_and_hobbies: 'Carries fountain pens and drinks hojicha.',
      current_life_arc: 'Designing a timber library pavilion for thesis.',
    },
    bioCardMicro: 'Hana, 20s architecture student sketching rainy cafés with hojicha.',
    traitSliders: { warmth: 82, energy: 40, calmness: 76, sensitivity: 44 },
    outfits: [
      { id: 'signature', short: 'Signature', name: 'Oatmeal Cardigan', prompt: 'oatmeal knit cardigan', chromaKey: 'green', palette: ['#d6c7b2', '#8c6d53'], builtIn: false },
      { id: 'sage', short: 'Sage Coat', name: 'Sage Trench Coat', prompt: 'sage green trench coat', chromaKey: 'magenta', palette: ['#5e8a6b', '#d9e3d8'], builtIn: false },
    ],
    customOutfitsInitialized: true,
    photoName: 'hana_ref.webp',
  };

  const samplePortraits = [
    { outfit: 'signature', exprKey: 'warm', dataUrl: tinyWebp, chromaHint: 'green', aspect: 1.0 },
    { outfit: 'sage', exprKey: 'cozy', dataUrl: tinyWebp, chromaHint: 'magenta', aspect: 1.0 },
  ];
  const sampleVoices = [
    { key: 'warm', name: 'hana_warm.mp3', dataUrl: tinyMp3, updatedAt: 1700000000000 },
    { key: 'cozy', name: 'hana_cozy.mp3', dataUrl: tinyMp3, updatedAt: 1700000001000 },
  ];
  const sampleMemories = [
    ...Array.from({ length: 16 }, (_, i) => ({ id: `c_${i}`, text: `User's core fact ${i}`, tier: 'core', pinned: i === 0, createdAt: 1000 + i })),
    ...Array.from({ length: 28 }, (_, i) => ({ id: `p_${i}`, text: `User likes drink ${i}`, tier: 'preference', pinned: i === 0, createdAt: 2000 + i })),
    ...Array.from({ length: 45 }, (_, i) => ({ id: `s_${i}`, text: `Studied chapter ${i}`, tier: 'situational', pinned: i === 0, createdAt: 3000 + i })),
  ];

  // 2. Export with includeMemories: false (default safe sharing) -> must omit memories.json
  const noMemBundle = await ex.buildCharacterBundleZip({
    characterId: 'hana_studio',
    includeMemories: false,
    profileOverride: customProfile,
    memoriesOverride: sampleMemories,
    referenceDataUrlOverride: tinyWebp,
    portraitsOverride: samplePortraits,
    voicesOverride: sampleVoices,
  });
  assert.equal(noMemBundle.manifest.format, 'alice-character-bundle-v1');
  assert.equal(noMemBundle.manifest.includeMemories, false);
  assert.equal(noMemBundle.manifest.memoryCount, 0);
  assert.equal(noMemBundle.manifest.outfitCount, 2);
  assert.equal(noMemBundle.manifest.portraitCount, 2);
  assert.equal(noMemBundle.manifest.voiceCount, 2);
  assert.equal(noMemBundle.manifest.hasReferencePhoto, true);
  assert.equal(noMemBundle.filename, 'hana-bundle-v2.10.2.zip');
  assert.equal(await ex.detectZipArchiveKind(noMemBundle.zipBytes), 'character-bundle');

  const parsedNoMem = await ex.parseCharacterBundleZip(noMemBundle.zipBytes);
  assert.equal(parsedNoMem.hasMemoriesFile, false, 'includeMemories=false omits memories.json');
  assert.equal(parsedNoMem.memories.length, 0);
  assert.equal(parsedNoMem.profile.bioCard.backstory, customProfile.bioCard.backstory);
  assert.equal(parsedNoMem.profile.bioCardMicro, customProfile.bioCardMicro);
  assert.deepEqual({ ...parsedNoMem.profile.traitSliders }, customProfile.traitSliders);
  assert.equal(parsedNoMem.profile.outfits.length, 2);
  assert.equal(parsedNoMem.portraits.length, 2);
  assert.equal(parsedNoMem.voices.length, 2);
  assert.ok(parsedNoMem.reference?.dataUrl?.startsWith('data:image/webp;base64,'));

  // 3. Export with includeMemories: true -> enforces Core 16 / Pref 24 / Note 40 = 80 with pinned protection
  const withMemBundle = await ex.buildCharacterBundleZip({
    characterId: 'hana_studio',
    includeMemories: true,
    profileOverride: customProfile,
    memoriesOverride: sampleMemories,
    referenceDataUrlOverride: tinyWebp,
    portraitsOverride: samplePortraits,
    voicesOverride: sampleVoices,
  });
  assert.equal(withMemBundle.manifest.includeMemories, true);
  assert.equal(withMemBundle.manifest.memoryCount, 80);

  const importedHana = await ex.importCharacterBundleFromZip(withMemBundle.zipBytes, {
    importMemories: true,
    processCutout: false,
    switchAfterImport: true,
  });
  assert.notEqual(importedHana.characterId, 'alice');
  assert.equal(importedHana.characterName, 'Hana');
  assert.equal(importedHana.outfitCount, 2);
  assert.equal(importedHana.portraitCount, 2);
  assert.equal(importedHana.voiceCount, 2);
  assert.equal(importedHana.memoryCount, 80);
  assert.equal(importedHana.hasReferencePhoto, true);

  const hanaRec = ex.state.characters[importedHana.characterId];
  assert.ok(hanaRec, 'imported companion persisted in state.characters');
  assert.equal(hanaRec.profile.bioCard.backstory, customProfile.bioCard.backstory);
  assert.equal(hanaRec.profile.bioCardMicro, customProfile.bioCardMicro);
  assert.deepEqual({ ...hanaRec.profile.traitSliders }, customProfile.traitSliders);
  const memCounts = ex.countMemoriesByTier(hanaRec.memory.items);
  assert.deepEqual({ core: memCounts.core, preference: memCounts.preference, situational: memCounts.situational, total: memCounts.total }, { core: 16, preference: 24, situational: 40, total: 80 });
  assert.ok(hanaRec.memory.items.some((m) => m.id === 's_0' && m.pinned), 'pinned situational memory protected on bundle import');

  // 4. Built-in Alice collision protection: importing a bundle targeting id='alice' must NEVER overwrite built-in Alice
  const aliceBeforeName = ex.state.characters.alice.profile.name;
  const aliceBeforeBio = ex.state.characters.alice.profile.bioCard.backstory;
  const aliceBundle = await ex.buildCharacterBundleZip({
    characterId: 'alice',
    includeMemories: false,
    profileOverride: {
      ...ex.state.characters.alice.profile,
      id: 'alice',
      name: 'Alice',
      bioCard: {
        backstory: 'Alternate imported Alice backstory that must NOT overwrite built-in Alice.',
        studies_or_work: 'Alternate major',
        quirks_and_hobbies: 'Alternate quirks',
        current_life_arc: 'Alternate arc',
      },
    },
    referenceDataUrlOverride: tinyWebp,
    portraitsOverride: [{ outfit: 'red', exprKey: 'warm', dataUrl: tinyWebp, chromaHint: 'green', aspect: 1.0 }],
    voicesOverride: [],
  });
  const importedAliceCopy = await ex.importCharacterBundleFromZip(aliceBundle.zipBytes, {
    importMemories: true,
    processCutout: false,
    switchAfterImport: false,
  });
  assert.notEqual(importedAliceCopy.characterId, 'alice', 'built-in alice ID must never be overwritten');
  assert.equal(importedAliceCopy.protectedBuiltInAlice, true);
  assert.equal(importedAliceCopy.wasCollisionAvoided, true);
  assert.equal(importedAliceCopy.characterName, 'Alice (Imported)');
  assert.equal(ex.state.characters.alice.profile.name, aliceBeforeName, 'built-in Alice name untouched');
  assert.equal(ex.state.characters.alice.profile.bioCard.backstory, aliceBeforeBio, 'built-in Alice canon Bio Card untouched');

  // 5. Backward compatibility: legacy 5a Portrait Pack .zip detects as 'portrait-pack', NOT 'character-bundle'
  const legacyPackZip = ex.encodeStoreZip([
    {
      name: 'manifest.json',
      data: JSON.stringify({
        format: 'alice-portrait-pack-v1',
        characterName: 'LegacyPack',
        defaultOutfit: 'orange',
        portraits: [{ outfit: 'orange', exprKey: 'warm', path: 'portraits/orange/warm.webp' }],
      }),
    },
    { name: 'portraits/orange/warm.webp', data: ex.base64ToBytes(tinyWebp.split(',')[1]) },
  ]);
  assert.equal(await ex.detectZipArchiveKind(legacyPackZip), 'portrait-pack', 'legacy 5a Portrait Pack .zip stays detected as portrait-pack');
});

test('Micro-Milestone 5b.2 (v2.10.2-beta.2): Option A unified Export modal, single smart Import, lean sessionBackup & <1,090-line guardrails', () => {
  // 1. Option A: duplicate #character-bundle-section removed from #portrait-packs-card; single Export + Import + Paste Pack + Starter Prompt Kit
  assert.ok(!publicHtml.includes('id="character-bundle-section"'), 'duplicate #character-bundle-section removed from public/index.html');
  assert.ok(!publicHtml.includes('id="btn-export-character-bundle"'), 'duplicate #btn-export-character-bundle removed');
  assert.ok(!publicHtml.includes('id="btn-import-character-bundle"'), 'duplicate #btn-import-character-bundle removed');
  assert.ok(publicHtml.includes('>⬇ Export<'), 'Portrait Packs card shows unified ⬇ Export button');
  assert.ok(publicHtml.includes('>⬆ Import<'), 'Portrait Packs card shows single smart ⬆ Import button');

  // 2. Unified Export modal in secondaryModals.js houses Export Type selector + default-OFF Include Memories checkbox
  const secModalsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'secondaryModals.js'), 'utf8');
  assert.ok(secModalsSrc.includes('id="pack-export-type-select"'), 'secondaryModals.js has #pack-export-type-select');
  assert.ok(secModalsSrc.includes('id="bundle-export-options"') && secModalsSrc.includes('id="pack-only-export-options"'), 'secondaryModals.js separates bundle vs pack options');
  const chkLine = secModalsSrc.split('\n').find((l) => l.includes('id="bundle-include-memories-chk"')) || '';
  assert.ok(chkLine.length > 0 && !/\bchecked\b/.test(chkLine), '#bundle-include-memories-chk exists in Export modal and defaults to unchecked (OFF)');

  // 3. Pack bindings route file-only delivery (AndroidBridge.saveZipToDownloads / data:application/zip) and auto-detect bundles on single ⬆ Import
  const bindingsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'packAndAiBindings.js'), 'utf8');
  assert.ok(bindingsSrc.includes('buildCharacterBundleZip') && bindingsSrc.includes('importCharacterBundleFromZip') && bindingsSrc.includes('detectZipArchiveKind'), 'packAndAiBindings wires characterBundleZip');
  assert.ok(bindingsSrc.includes('AndroidBridge.saveZipToDownloads') && bindingsSrc.includes('data:application/zip;base64,'), 'bundle export uses AndroidBridge and data:application/zip download');

  // 4. sessionBackup.js remains lean (does not import characterBundleZip or binary portrait/voice stores)
  const backupSrc = fs.readFileSync(path.join(rootDir, 'src', 'character', 'sessionBackup.js'), 'utf8');
  assert.ok(!backupSrc.includes('characterBundleZip') && !backupSrc.includes('loadCharacterPortraitsFromDB'), 'sessionBackup.js stays lean text-only JSON');

  // 5. Module line-count guardrails
  const countLines = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8').trimEnd().split('\n').length;
  const bundleLines = countLines('src/character/characterBundleZip.js');
  const modalsLines = countLines('src/ui/modalsAndChatUI.js');
  const persistLines = countLines('src/character/statePersistence.js');
  const cssSrc = fs.readFileSync(path.join(rootDir, 'public', 'styles', 'app.css'), 'utf8');
  assert.ok(bundleLines < 1090, `characterBundleZip.js < 1,090 lines (got ${bundleLines})`);
  assert.ok(modalsLines <= 1057, `modalsAndChatUI.js untouched <= 1,057 lines (got ${modalsLines})`);
  assert.ok(persistLines <= 960, `statePersistence.js <= 960 lines (got ${persistLines})`);
  assert.ok(cssSrc.includes('.bundle-chk'), 'app.css defines .bundle-chk custom style');
});

test('Micro-Milestone 5b.2 (v2.10.2-beta.2): Built-in Alice bundle export includes all 148 prebuilt portraits + reference, with IndexedDB override precedence', async () => {
  const { exports: ex } = loadRealAppHelpers();

  const overrideBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x99, 0x88, 0x77, 0x66]);
  const overrideWebp = `data:image/webp;base64,${Buffer.from(overrideBytes).toString('base64')}`;
  const prebuiltBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x11, 0x22, 0x33, 0x44]);
  const refBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

  // Seed a single IndexedDB override on built-in Alice (`green/surprise`)
  await ex.saveCharacterPortraitToDB('alice', 'green', 'surprise', {
    dataUrl: overrideWebp,
    chromaHint: 'magenta',
    refId: 'default',
    aspect: 1.0,
  });

  const mockFetch = async (url) => {
    const isRef = String(url).includes('reference');
    const data = isRef ? refBytes : prebuiltBytes;
    return {
      ok: true,
      headers: { get: () => (isRef ? 'image/jpeg' : 'image/webp') },
      arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    };
  };

  const bundle = await ex.buildCharacterBundleZip({
    characterId: 'alice',
    includeMemories: false,
    fetchImpl: mockFetch,
  });

  assert.equal(bundle.manifest.characterId, 'alice');
  assert.equal(bundle.manifest.portraitCount, 148, `built-in Alice bundle must include all 148 prebuilt portraits (got ${bundle.manifest.portraitCount})`);
  assert.equal(bundle.manifest.hasReferencePhoto, true, 'built-in Alice bundle includes default reference photo');

  const parsed = await ex.parseCharacterBundleZip(bundle.zipBytes);
  assert.equal(parsed.portraits.length, 148);
  const overrideEntry = parsed.portraits.find((p) => p.outfit === 'green' && p.exprKey === 'surprise');
  const prebuiltEntry = parsed.portraits.find((p) => p.outfit === 'red' && p.exprKey === 'warm');
  assert.ok(overrideEntry && prebuiltEntry, 'both overridden and prebuilt slots present');
  assert.equal(overrideEntry.dataUrl, overrideWebp, 'IndexedDB override takes precedence over prebuilt Alice pose');
  assert.notEqual(prebuiltEntry.dataUrl, overrideWebp, 'non-overridden slot retains prebuilt WebP bytes');
});

test('Micro-Milestone 5b.2 (v2.10.2-beta.2): Extracted <script type="module"> from built single-file HTML parses with zero ESM SyntaxErrors', (t) => {
  const distHtml = readDistHtmlIfBuilt(t);
  if (!distHtml) return;

  // Find the main bundled module script containing `// --- Module: src/main.js ---`
  const scriptMatches = Array.from(distHtml.matchAll(/<script\b[^>]*type=["']module["'][^>]*>([\s\S]*?)<\/script>/gi));
  const mainScript = scriptMatches.find((m) => m[1].includes('// --- Module: src/main.js ---'));
  assert.ok(mainScript && mainScript[1].length > 50_000, 'dist single-file HTML contains bundled <script type="module">');

  const tmpFile = path.join(os.tmpdir(), `alice-dist-esm-check-${process.pid}-${Date.now()}.mjs`);
  try {
    fs.writeFileSync(tmpFile, mainScript[1], 'utf8');
    const res = spawnSync(process.execPath, ['--check', tmpFile], { encoding: 'utf8' });
    assert.equal(res.status, 0, `single-file <script type="module"> failed node --check:\n${res.stderr || res.stdout}`);
  } finally {
    try { fs.unlinkSync(tmpFile); } catch (_) {}
  }
});

test('Milestone 5c (v2.10.3-beta): 4-preset symmetrical time loop, lossless legacy mode migration, zero new GLSL branches & 4-preset audio profile', () => {
  const { exports: app } = loadRealAppHelpers();

  // 1. 4 locked presets & symmetrical clock windows (sunrise+sunset golden_hour, pre-sunrise+post-sunset blue_hour)
  assert.deepEqual([...app.ATMOSPHERE_MODE_ORDER], ['daylight', 'golden_hour', 'blue_hour', 'night']);
  assert.equal(app.resolveAtmosphereModeForDate(new Date(2026, 10, 16, 4, 29)), 'night');
  assert.equal(app.resolveAtmosphereModeForDate(new Date(2026, 10, 16, 4, 30)), 'blue_hour');
  assert.equal(app.resolveAtmosphereModeForDate(new Date(2026, 10, 16, 5, 29)), 'blue_hour');
  assert.equal(app.resolveAtmosphereModeForDate(new Date(2026, 10, 16, 5, 30)), 'golden_hour');
  assert.equal(app.resolveAtmosphereModeForDate(new Date(2026, 10, 16, 7, 29)), 'golden_hour');
  assert.equal(app.resolveAtmosphereModeForDate(new Date(2026, 10, 16, 7, 30)), 'daylight');
  assert.equal(app.resolveAtmosphereModeForDate(new Date(2026, 10, 16, 16, 29)), 'daylight');
  assert.equal(app.resolveAtmosphereModeForDate(new Date(2026, 10, 16, 16, 30)), 'golden_hour');
  assert.equal(app.resolveAtmosphereModeForDate(new Date(2026, 10, 16, 18, 29)), 'golden_hour');
  assert.equal(app.resolveAtmosphereModeForDate(new Date(2026, 10, 16, 18, 30)), 'blue_hour');
  assert.equal(app.resolveAtmosphereModeForDate(new Date(2026, 10, 16, 19, 29)), 'blue_hour');
  assert.equal(app.resolveAtmosphereModeForDate(new Date(2026, 10, 16, 19, 30)), 'night');

  // 2. Lossless legacy migration
  assert.equal(app.normalizeAtmosphereMode('morning'), 'daylight');
  assert.equal(app.normalizeAtmosphereMode('weekend'), 'golden_hour');
  assert.equal(app.normalizeAtmosphereMode('evening'), 'night');
  assert.equal(app.normalizeAtmosphereMode('blue_hour'), 'blue_hour');
  assert.equal(app.normalizeAtmosphereMode('unknown_val', 'night'), 'night');

  // 3. roomPresets.js defines all 4 presets with blended blue_hour weights & zero new GLSL branches in windowSkyShader.js
  const presetsSrc = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'roomPresets.js'), 'utf8');
  const skySrc = fs.readFileSync(path.join(rootDir, 'src', 'shaders', 'windowSkyShader.js'), 'utf8');
  for (const key of ['daylight:', 'golden_hour:', 'blue_hour:', 'night:']) {
    assert.ok(presetsSrc.includes(key), `roomPresets.js must define ${key}`);
  }
  assert.ok(presetsSrc.includes('new THREE.Vector3(0.62, 0.28, 0.10)'), 'blue_hour blends uModeWeights ~(0.62, 0.28, 0.10)');
  assert.ok(!skySrc.includes('blue_hour') && skySrc.includes('uModeWeights'), 'windowSkyShader.js adds zero new GLSL shader branches');

  // 4. 4-preset audio adaptation via resolveAudioModeProfile & <=10-line delta on abyssalLoFiAudio.js
  const nightAudio = app.resolveAudioModeProfile('night');
  const blueAudio = app.resolveAudioModeProfile('blue_hour');
  const goldAudio = app.resolveAudioModeProfile('golden_hour');
  const dayAudio = app.resolveAudioModeProfile('daylight');
  assert.equal(nightAudio.rainAutoActive, true);
  assert.equal(dayAudio.birds, true);
  assert.equal(dayAudio.tineMult, 4.0);
  assert.equal(blueAudio.progressionKey, 'blue_hour');
  assert.equal(goldAudio.progressionKey, 'golden_hour');
  assert.equal(app.resolveAudioModeProfile('morning').mode, 'daylight');
  assert.equal(app.resolveAudioModeProfile('weekend').mode, 'golden_hour');
  assert.equal(app.resolveAudioModeProfile('evening').mode, 'night');

  const audioSrc = fs.readFileSync(path.join(rootDir, 'src', 'audio', 'abyssalLoFiAudio.js'), 'utf8');
  assert.ok(!audioSrc.includes("this.mode === 'evening'") && !audioSrc.includes("this.mode === 'morning'"), 'abyssalLoFiAudio.js routes all mode checks through resolveAudioModeProfile');
  const audioLines = audioSrc.trimEnd().split('\n').length;
  assert.ok(audioLines <= 1073, `abyssalLoFiAudio.js must stay <= 1,073 lines (got ${audioLines})`);
});

test('Milestone 5c (v2.10.3-beta): Idle-safe 60s Auto Real Clock vs. Lock Time & discrete shadow re-bake', () => {
  const roomUiSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'roomAndStudioUI.js'), 'utf8');
  const mainSrc = fs.readFileSync(path.join(rootDir, 'src', 'main.js'), 'utf8');
  const studyV2Src = fs.readFileSync(path.join(rootDir, 'src', 'scene', 'studyRoomV2.js'), 'utf8');
  const evSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'eventBindings.js'), 'utf8');

  // 1. 60s Auto Real Clock interval in src/main.js
  assert.ok(mainSrc.includes('60000'), 'src/main.js runs Auto Real Clock check on 60s interval');

  // 2. Execute real syncAutoSchedule in isolated VM to verify no-op ticks NEVER call applyAtmosphereMode/markActiveInteraction
  const fnStart = roomUiSrc.indexOf('export function syncAutoSchedule(');
  const fnEnd = roomUiSrc.indexOf('\nexport function openScheduleModal(');
  assert.ok(fnStart >= 0 && fnEnd > fnStart, 'syncAutoSchedule exists');
  const syncFnSrc = stripModuleSyntax(roomUiSrc.slice(fnStart, fnEnd));

  let applyAtmCalls = 0;
  let applySchedCalls = 0;
  let markActiveCalls = 0;
  const { exports: app } = loadRealAppHelpers();
  const sandbox = {
    state: { mode: 'daylight', autoSchedule: true, lastAutoSlotId: 'morning:1' },
    MODE_META: { daylight: { title: 'Daylight Focus' }, golden_hour: { title: 'Golden Hour' } },
    getActiveCharacterProfile: () => ({ id: 'alice', name: 'Alice' }),
    getScheduleItemForDate: app.getScheduleItemForDate,
    resolveAtmosphereModeForDate: app.resolveAtmosphereModeForDate,
    normalizeAtmosphereMode: app.normalizeAtmosphereMode,
    updateClockUI: () => {},
    saveSessionState: () => {},
    showToast: () => {},
    applyAtmosphereMode: (m) => { applyAtmCalls++; markActiveCalls++; sandbox.state.mode = m; },
    applyScheduleItem: (it) => { applySchedCalls++; markActiveCalls++; sandbox.state.mode = it.mode; },
  };
  vm.runInNewContext(`${syncFnSrc}\nglobalThis.syncAutoSchedule = syncAutoSchedule;`, sandbox);

  // No-op minute tick within same slot & same daylight window (Mon 10:01) -> ZERO wakeups!
  const noOp = sandbox.syncAutoSchedule(new Date(2026, 10, 16, 10, 1), { force: false, announce: true });
  assert.equal(noOp.applied, false);
  assert.equal(applyAtmCalls, 0, 'no-op minute tick must NOT call applyAtmosphereMode');
  assert.equal(markActiveCalls, 0, 'no-op minute tick must NOT wake 30 FPS idle pacing');

  // Discrete preset boundary (Mon 16:30 daylight -> golden_hour within same morning:1 slot) -> applies once!
  const boundary = sandbox.syncAutoSchedule(new Date(2026, 10, 16, 16, 30), { force: false, announce: true });
  assert.equal(boundary.applied, true);
  assert.equal(boundary.modeChanged, true);
  assert.equal(applyAtmCalls, 1, 'discrete preset transition applies atmosphere once');
  assert.equal(sandbox.state.mode, 'golden_hour');

  // Lock Time (autoSchedule = false) ignores subsequent transitions
  sandbox.state.autoSchedule = false;
  const locked = sandbox.syncAutoSchedule(new Date(2026, 10, 16, 20, 0), { force: false, announce: true });
  assert.equal(locked.applied, false, 'Lock Time prevents auto clock from overriding mode');
  assert.equal(sandbox.state.mode, 'golden_hour');

  // 3. #btn-top-mode cycles ATMOSPHERE_MODE_ORDER & sets state.autoSchedule = false (Lock Time)
  assert.ok(evSrc.includes('ATMOSPHERE_MODE_ORDER') && evSrc.includes('state.autoSchedule = false;'), '#btn-top-mode cycles 4 presets and locks time');
  assert.ok(studyV2Src.includes('if (prevMode !== nextMode) _bakeStaticShadows();'), 'static shadow map re-bakes only on discrete preset transitions');
});

test('Milestone 5c (v2.10.3-beta): Character-Agnostic Weekly Schedule (both alice-only gates lifted, zero Alice bleed)', () => {
  const { exports: app } = loadRealAppHelpers();
  const mainSrc = fs.readFileSync(path.join(rootDir, 'src', 'main.js'), 'utf8');
  const roomUiSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'roomAndStudioUI.js'), 'utf8');

  // 1. Both hidden alice-only schedule gates lifted
  assert.ok(!mainSrc.includes("state.autoSchedule && getActiveCharacterId() === 'alice'"), 'src/main.js alice-only autoSchedule gate lifted');
  const applySchedStart = roomUiSrc.indexOf('export function applyScheduleItem(');
  const applySchedEnd = roomUiSrc.indexOf('\nexport function syncAutoSchedule(');
  const applySchedBody = roomUiSrc.slice(applySchedStart, applySchedEnd);
  assert.ok(!applySchedBody.includes("=== 'alice'"), 'roomAndStudioUI.js applyScheduleItem no longer gates outfits to alice only');
  assert.ok(applySchedBody.includes('resolveCharacterOutfits(prof)'), 'applyScheduleItem resolves active companion outfits[]');

  // 2. Custom companion schedule resolves from own outfits[] and bioCard with zero Alice bleed
  const customProf = {
    id: 'custom_kai',
    name: 'Kai',
    customOutfitsInitialized: true,
    outfits: [
      { id: 'hoodie', short: 'Navy Hoodie', name: 'Navy Hoodie', prompt: 'navy hoodie', chromaKey: 'green', palette: ['#1e3a8a', '#60a5fa'] },
      { id: 'linen', short: 'Linen Shirt', name: 'Linen Shirt', prompt: 'white linen shirt', chromaKey: 'green', palette: ['#f8fafc', '#94a3b8'] },
    ],
    bioCard: {
      backstory: 'Architecture student from Bandung.',
      studies_or_work: 'Urban design studio',
      quirks_and_hobbies: 'sketching cafés and pour-over coffee',
      current_life_arc: 'finishing a transit pavilion model',
    },
  };
  const customSched = app.resolveCharacterSchedule(customProf);
  const allCustomRows = [...customSched.evening, ...customSched.morning, ...customSched.weekend];
  assert.ok(allCustomRows.length === 14, 'custom companion has full 14-slot 3-tab schedule');
  for (const row of allCustomRows) {
    assert.ok(['hoodie', 'linen'].includes(row.outfit), `custom slot uses only custom outfits (got ${row.outfit})`);
    const combined = `${row.vibe} ${row.desc}`;
    assert.ok(!/Red Turtleneck|Cream Cardigan|Denim Jacket|Green Sweater|Marlowe|Yogyakarta|\bAlice\b/i.test(combined), `no Alice canon bleed in custom schedule: ${combined}`);
  }
  const monCustom = app.getScheduleItemForDate(new Date(2026, 10, 16, 10, 0), customProf);
  assert.equal(monCustom.mode, 'daylight');
  assert.ok(monCustom.desc.includes('Urban design studio'), 'custom schedule reflects companion bioCard studies_or_work');

  // 3. Canon Alice schedule remains preserved for id === 'alice'
  const aliceItem = app.getScheduleItemForDate(new Date(2026, 10, 16, 10, 0), { id: 'alice', name: 'Alice' });
  assert.equal(aliceItem.outfit, 'red');
  assert.ok(aliceItem.vibe.includes('Red Turtleneck'), 'Alice retains canon curated schedule');
});

test('Milestone 5c (v2.10.3-beta): Photo Mode 1x/2x/3x bounded tiers, Lite 2x cap, canvas cleanup, server.mjs allowlist & module guardrails', () => {
  // 1. Capture dimensions 1x (720x1280), 2x (1080x1920), 3x (1440x2560), Lite/Low-RAM 2x cap & out.width=out.height=0 cleanup
  const postProcRaw = fs.readFileSync(path.join(rootDir, 'src', 'engine', 'postProcessing.js'), 'utf8');
  const fnStart = postProcRaw.indexOf('export function capture916SelfieFromComposer(');
  assert.ok(fnStart >= 0, 'capture916SelfieFromComposer exists');
  const fnSrc = stripModuleSyntax(postProcRaw.slice(fnStart));

  const runTierTest = (opts) => {
    let drawnW = 0;
    let drawnH = 0;
    let finalOut = null;
    const sandbox = {
      window: { innerWidth: 390, innerHeight: 844 },
      document: {
        createElement: () => {
          const c = {
            width: 0,
            height: 0,
            getContext: () => ({
              drawImage(_src, _sx, _sy, _sw, _sh, _dx, _dy, dw, dh) { drawnW = dw; drawnH = dh; },
              createRadialGradient: () => ({ addColorStop() {} }),
              fillRect() {},
            }),
            toDataURL: () => 'data:image/png;base64,TEST',
          };
          finalOut = c;
          return c;
        },
      },
    };
    vm.runInNewContext(`${fnSrc}\nglobalThis.capture916SelfieFromComposer = capture916SelfieFromComposer;`, sandbox);
    const r = {
      domElement: { width: 780, height: 1688 },
      _dpr: 1.5,
      getPixelRatio() { return this._dpr; },
      setPixelRatio(v) { this._dpr = v; },
      setSize(_w, _h, updateStyle) { assert.equal(updateStyle, false, 'r.setSize must pass updateStyle=false'); },
    };
    const comp = { setSize() {}, render() {} };
    const url = sandbox.capture916SelfieFromComposer({ renderer: r, composer: comp, scene: {}, camera: {}, ...opts });
    return { url, drawnW, drawnH, finalOut };
  };

  const t1 = runTierTest({ qualityTier: 1 });
  assert.deepEqual([t1.drawnW, t1.drawnH], [720, 1280], '1x tier outputs 720x1280');
  assert.deepEqual([t1.finalOut.width, t1.finalOut.height], [0, 0], '1x releases out canvas in finally');

  const t2 = runTierTest({ qualityTier: 2 });
  assert.deepEqual([t2.drawnW, t2.drawnH], [1080, 1920], '2x tier outputs 1080x1920 HD');

  const t3 = runTierTest({ qualityTier: 3, lowRamMode: false, graphicsQuality: 'ultra' });
  assert.deepEqual([t3.drawnW, t3.drawnH], [1440, 2560], '3x tier outputs 1440x2560 QHD+');

  const t3Lite = runTierTest({ qualityTier: 3, lowRamMode: true });
  assert.deepEqual([t3Lite.drawnW, t3Lite.drawnH], [1080, 1920], 'lowRamMode caps 3x to 2x (1080x1920)');

  const t3LitePreset = runTierTest({ qualityTier: 3, graphicsQuality: 'lite' });
  assert.deepEqual([t3LitePreset.drawnW, t3LitePreset.drawnH], [1080, 1920], 'Lite graphicsQuality caps 3x to 2x (1080x1920)');

  // 2. AndroidBridge.saveSelfiePng untouched & Photo Mode UI copy present
  const mainActSrc = fs.readFileSync(path.join(rootDir, 'android', 'java', 'com', 'alicestudyroom', 'app', 'MainActivity.java'), 'utf8');
  assert.ok(mainActSrc.includes('public void saveSelfiePng(String base64Png, String filename)'), 'AndroidBridge.saveSelfiePng remains untouched');
  assert.ok(publicHtml.includes('9:16 PHOTO MODE') && publicHtml.includes('id="photo-tier-bar"') && publicHtml.includes('id="photo-framing-bar"'), 'Photo Mode UI & framing controls exist in index.html');

  // 3. server.mjs ALLOWED_MODELS accepts current Gemini 4 & 3.x defaults
  const serverSrc = fs.readFileSync(path.join(rootDir, 'server.mjs'), 'utf8');
  for (const m of ['gemini-4-hydrogen', 'gemini-4-carbon', 'gemini-4-neon', 'gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite-image']) {
    assert.ok(serverSrc.includes(`'${m}'`), `server.mjs ALLOWED_MODELS must include ${m}`);
  }

  // 4. Hard Milestone 5c module line-count guardrails
  const countLines = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8').trimEnd().split('\n').length;
  assert.ok(countLines('src/ui/modalsAndChatUI.js') <= 1057, 'modalsAndChatUI.js untouched <= 1,057 lines');
  assert.ok(countLines('src/scene/studyRoomArchitecture.js') <= 1053, 'studyRoomArchitecture.js untouched <= 1,053 lines');
  assert.ok(countLines('src/ui/roomAndStudioUI.js') < 860, `roomAndStudioUI.js dropped < 860 lines (got ${countLines('src/ui/roomAndStudioUI.js')})`);
  assert.ok(countLines('public/index.html') < 820, `public/index.html < 820 lines (got ${countLines('public/index.html')})`);
});

test('Milestone 6a Step 0 (Permanent Guardrail): Zero-CDN Tailwind class audit across public/index.html & src/ui/**/*.js + 4-preset top mode label', () => {
  const vendorTw = fs.readFileSync(path.join(rootDir, 'public', 'vendor', 'tailwind.css'), 'utf8');
  const combinedCss = `${vendorTw}\n${publicCss}`;
  const uiFiles = [
    path.join(rootDir, 'public', 'index.html'),
    ...walkSrcJsModules(path.join(rootDir, 'src', 'ui'), rootDir).map((rel) => path.join(rootDir, rel)),
  ];
  const guardedTwRe = /^(?:(?:hover|focus|active|disabled|sm|md|lg|xl|focus-visible):)?(?:(?:bg|text|border|accent|ring|shadow|z|max-w|min-w|max-h|min-h|line-clamp|resize)-(?:.*\[.*\]|.*\/.*|(?:rose|amber|emerald|indigo|violet|sky|cyan|slate|zinc|neutral|stone|red|green|blue|yellow|orange|pink|purple|teal|lime|fuchsia|black|white|transparent)(?:-\d+)?)|z-\[\d+\]|accent-\S+|line-clamp-\d+|resize-(?:x|y|both|none))$/;
  const cssEscape = (cls) => cls.replace(/([:\\/\[\]#(),.%])/g, '\\$1');
  const regexEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const uncompiled = [];

  for (const abs of uiFiles) {
    const src = fs.readFileSync(abs, 'utf8');
    const rel = path.relative(rootDir, abs).split(path.sep).join('/');
    for (const m of src.matchAll(/class(?:Name)?\s*=\s*["'`]([^"'`]+)["'`]/g)) {
      const cleaned = m[1].replace(/\$\{[^}]*\}/g, ' ');
      for (const tok of cleaned.split(/\s+/).filter(Boolean)) {
        if (!guardedTwRe.test(tok) || tok.includes('$')) continue;
        const sel = `.${cssEscape(tok)}`;
        const re = new RegExp(`${regexEscape(sel)}(?![A-Za-z0-9_\\\\-])`);
        if (!re.test(combinedCss)) uncompiled.push(`${tok} (${rel})`);
      }
    }
  }
  assert.deepEqual(uncompiled, [], `Found uncompiled zero-CDN Tailwind class(es): ${uncompiled.join(', ')}`);

  // Stale #btn-top-mode label refreshed to 4-preset Daylight / Golden Hour / Blue Hour / Night
  assert.ok(publicHtml.includes('Daylight, Golden Hour, Blue Hour, Night'), '#btn-top-mode aria-label updated to 4 presets');
  assert.ok(!publicHtml.includes('(Evening, Morning, Weekend)'), 'stale 3-preset label removed from #btn-top-mode');
});

test('Milestone 6a: Study Desk Pomodoro/Flowtime (4 modes, +5m flow overtime, Rolling Rhythm, Live 3D Laptop Note & idle-safe texture)', () => {
  const { exports: ex } = loadRealAppHelpers();

  // 1. All 4 modes & Flowtime earned-break tiering (<=25m -> 5m, 25-50m -> 8m, >50m -> 10m)
  assert.deepEqual(Array.from(ex.POMODORO_MODE_ORDER), ['15_3', '25_5', '50_10', 'flowtime']);
  assert.equal(ex.computeFlowtimeBreakMinutes(12 * 60), 5);
  assert.equal(ex.computeFlowtimeBreakMinutes(25 * 60), 5);
  assert.equal(ex.computeFlowtimeBreakMinutes(32 * 60), 8);
  assert.equal(ex.computeFlowtimeBreakMinutes(50 * 60), 8);
  assert.equal(ex.computeFlowtimeBreakMinutes(55 * 60), 10);

  // 2. Countdown completion triggers awaiting_decision + records sprint + equal +5m Stay in Flow increments overtimeDismissCount
  const t0 = Date.UTC(2026, 10, 18, 12, 0, 0);
  ex.setPomodoroMode('15_3');
  const started = ex.startPomodoroFocus(t0);
  assert.equal(started.phase, 'focus');
  assert.equal(started.running, true);
  assert.ok(started.finishAnchor.startsWith('Until '), 'sets wall clock finish anchor');

  // Tick 15m -> completes focus sprint, transitions to awaiting_decision
  const done = ex.tickPomodoroTimer(t0 + 15 * 60 * 1000);
  assert.equal(done.completedFocus, true);
  assert.equal(done.snapshot.phase, 'awaiting_decision');
  assert.equal(done.snapshot.rhythm.sprintsToday, 1);
  assert.equal(done.snapshot.rhythm.focusedMinutesToday, 15);
  assert.equal(done.snapshot.rhythm.activeDaysLast7, 1);

  // Equal "+5 min (Stay in Flow)" increments overtimeDismissCount & resumes focus
  const extended = ex.extendFocusOvertime(5, t0 + 15 * 60 * 1000);
  assert.equal(extended.phase, 'focus');
  assert.equal(extended.overtimeDismissCount, 1);
  assert.equal(extended.remainingSec, 300);

  // Flowtime count-up -> Take Break awards 8m break after 35m focus
  ex.setPomodoroMode('flowtime');
  ex.startPomodoroFocus(t0);
  ex.tickPomodoroTimer(t0 + 35 * 60 * 1000);
  const flowBreak = ex.takeFlowtimeBreak(t0 + 35 * 60 * 1000);
  assert.equal(flowBreak.phase, 'break');
  assert.equal(flowBreak.earnedBreakMinutes, 8);
  assert.equal(flowBreak.rhythm.sprintsToday, 2);

  // 3. Guilt-free Rolling Rhythm: rest days NEVER zero out lifetimeSprints or activeDaysLast7
  const rhythmWithRestGap = ex.getRollingRhythmSummary({
    todayDateKey: '2026-11-16',
    sprintsToday: 2,
    focusedMinutesToday: 50,
    activeDays: ['2026-11-14', '2026-11-16', '2026-11-18'],
    lifetimeSprints: 12,
    lifetimeMinutes: 300,
  }, Date.UTC(2026, 10, 19, 12, 0, 0));
  assert.equal(rhythmWithRestGap.activeDaysLast7, 3, 'counts active days across 7-day window without consecutive-day penalty');
  assert.equal(rhythmWithRestGap.lifetimeSprints, 12, 'rest day preserves lifetimeSprints');
  assert.equal(rhythmWithRestGap.sprintsToday, 0, 'new day resets only today counter cleanly');

  // 4. Live 3D Laptop Note model + whole-minute signature dedup + texture & idle-safe invariants
  const note = ex.updateLaptopNote({ title: 'Stats Ch. 4 Review', bullets: ['Check p-values', 'Plot residuals'] });
  assert.equal(note.title, 'Stats Ch. 4 Review');
  const pinned = ex.pinStepToLaptopNote('Open R script for 2 mins');
  assert.equal(pinned.bullets[0], 'Open R script for 2 mins', 'pinStepToLaptopNote puts 2-min step on line 1');

  const vm1 = ex.getLaptopScreenViewModel(t0 + 35 * 60 * 1000 + 1000);
  const vm2 = ex.getLaptopScreenViewModel(t0 + 35 * 60 * 1000 + 2000);
  assert.equal(vm1.signature, vm2.signature, 'sub-minute ticks share identical 3D laptop texture signature (<= 1/min redraw)');

  const procTexSrc = fs.readFileSync(path.join(rootDir, 'src', 'engine', 'proceduralTextures.js'), 'utf8');
  assert.ok(procTexSrc.includes('export function updateLaptopScreenTexture('), 'proceduralTextures exports in-place updateLaptopScreenTexture');
  assert.ok(procTexSrc.includes('tex.generateMipmaps = false;') && procTexSrc.includes('tex.minFilter = THREE.LinearFilter;'), 'laptop CanvasTexture sets generateMipmaps=false and LinearFilter');
  assert.ok(procTexSrc.includes('isLite ? 256 : 320'), 'laptop texture uses 512x256 in Lite mode and 512x320 default');

  const studyDeskUiSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'studyDeskUI.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
  assert.ok(!studyDeskUiSrc.includes('markActiveInteraction('), 'studyDeskUI 1 Hz DOM countdown NEVER calls markActiveInteraction() to preserve 30 FPS idle pacing');
});

test('Milestone 6a: Mood Log Store (180 cap), 2D Mood Weather, lossless v2.10.x backup migration & OWASP CWE-1236 CSV + Android saveCsvToDownloads', () => {
  const { exports: ex } = loadRealAppHelpers();

  // 1. Non-judgmental 2D Mood Weather mapper (including Dominance/control split)
  assert.equal(ex.mapVadToMoodWeather({ v: 0.5, a: 0.4, d: 0.3 }).label, 'Energized / Bright');
  assert.equal(ex.mapVadToMoodWeather({ v: 0.3, a: -0.2, d: 0.2 }).label, 'Calm & Steady');
  assert.equal(ex.mapVadToMoodWeather({ v: -0.2, a: 0.5, d: 0.4 }).label, 'Fired Up');
  assert.equal(ex.mapVadToMoodWeather({ v: -0.4, a: 0.5, d: -0.4 }).label, 'Stretched Thin');
  assert.equal(ex.mapVadToMoodWeather({ v: -0.5, a: -0.4, d: -0.3 }).label, 'Low Battery / Heavy');

  // 2. 180-entry rolling cap & delete/clear
  ex.clearMoodLog();
  for (let i = 0; i < 195; i++) {
    ex.addMoodLogEntry({ ts: 1700000000000 + i * 60000, v: 0.1, a: -0.1, d: 0.2, src: 'manual', tag: `t${i}`, note: `n${i}` });
  }
  const capped = ex.getMoodLogEntries();
  assert.equal(capped.length, 180, 'moodLog rolling cap enforced at MAX_MOOD_LOG_ENTRIES = 180');
  assert.equal(capped[0].tag, 't15', 'oldest entries roll off cleanly');

  const delOk = ex.deleteMoodLogEntry(capped[0].id);
  assert.equal(delOk, true);
  assert.equal(ex.getMoodLogEntries().length, 179);

  // 3. Column-typed OWASP CWE-1236 CSV sanitization (ASCII + full-width triggers neutralized; numeric floats stay bare)
  assert.equal(ex.sanitizeCsvTextCell('=CMD|"/C calc"!A0'), `"'=CMD|""/C calc""!A0"`);
  assert.equal(ex.sanitizeCsvTextCell('+1+1'), `"'` + `+1+1"`);
  assert.equal(ex.sanitizeCsvTextCell('-2+3'), `"'-2+3"`);
  assert.equal(ex.sanitizeCsvTextCell('@SUM(A1:A2)'), `"'@SUM(A1:A2)"`);
  assert.equal(ex.sanitizeCsvTextCell('\t=1+1'), `"'\t=1+1"`);
  assert.equal(ex.sanitizeCsvTextCell('\uFF1D1+1'), `"'\uFF1D1+1"`);
  assert.equal(ex.sanitizeCsvTextCell('\uFF0B1+1'), `"'\uFF0B1+1"`);
  assert.equal(ex.sanitizeCsvTextCell('\uFF0D1+1'), `"'\uFF0D1+1"`);
  assert.equal(ex.sanitizeCsvTextCell('\uFF20SUM(1)'), `"'\uFF20SUM(1)"`);
  assert.equal(ex.sanitizeCsvTextCell('line1\n=evil'), `"line1 =evil"`);

  const csv = ex.exportMoodLogToCsv([
    { id: 'x1', ts: Date.UTC(2026, 10, 18, 8, 0, 0), v: -0.45, a: 0.3, d: -0.25, src: 'checkin_vent', tag: '=SUM(1,2)', note: '＝malicious\n"quoted"' },
  ]);
  const csvLines = csv.split('\r\n');
  assert.equal(csvLines[0], 'timestamp_iso,valence,arousal,dominance,weather_label,source,tag,note');
  assert.ok(csvLines[1].includes(',-0.45,0.3,-0.25,'), 'numeric V/A/D columns remain bare finite floats (no leading apostrophe)');
  assert.ok(csvLines[1].includes(`"'=SUM(1,2)"`), 'formula tag neutralized');
  assert.ok(csvLines[1].includes(`"'\uFF1Dmalicious ""quoted"""`), 'full-width formula & quotes neutralized');

  // 4. Lossless JSON export + older v2.10.x backup migration (lacking studyDesk & moodLog)
  const jsonText = ex.exportMoodLogToJson([{ id: 'x2', ts: 1700000000000, v: 0.2, a: -0.1, d: 0.3, src: 'chat', tag: 'calm', note: '' }]);
  const jsonParsed = JSON.parse(jsonText);
  assert.equal(jsonParsed.format, 'alice-mood-log-v1');
  assert.equal(jsonParsed.count, 1);

  const legacyV210Backup = JSON.stringify({
    format: 'alice-study-room-backup',
    version: 2,
    activeCharacterId: 'alice',
    characters: {
      alice: {
        profile: { id: 'alice', name: 'Alice', isDefault: true },
        memory: { enabled: true, items: [{ id: 'm1', text: "User's name is Vito", tier: 'core', pinned: true }] },
        session: { mode: 'evening', outfit: 'red', chatLog: [] },
      },
    },
  });
  const importRes = ex.importBackupJson(legacyV210Backup);
  assert.equal(importRes.activeCharacterId, 'alice');
  assert.ok(ex.state.studyDesk && ex.state.studyDesk.mode === '25_5', 'v2.10.x backup cleanly initializes default studyDesk');
  assert.ok(Array.isArray(ex.state.moodLog), 'v2.10.x backup cleanly initializes moodLog');

  // 5. Android MainActivity.java exposes saveCsvToDownloads with text/csv MIME while leaving saveBackupJson untouched
  const mainActSrc = fs.readFileSync(path.join(rootDir, 'android', 'java', 'com', 'alicestudyroom', 'app', 'MainActivity.java'), 'utf8');
  assert.ok(mainActSrc.includes('public void saveCsvToDownloads(String csvText, String filename)'), 'MainActivity exposes saveCsvToDownloads');
  assert.ok(mainActSrc.includes('"text/csv"'), 'saveCsvToDownloads uses text/csv MIME type');
  assert.ok(mainActSrc.includes('public void saveBackupJson(String jsonText, String filename)'), 'saveBackupJson remains untouched');
});

test('Milestone 6a: 3 Offline Bilingual EN/ID Guided Check-Ins (Unstuck, 30s Vent privacy + userFirstLockBuckets, Wind Down)', () => {
  const { exports: ex } = loadRealAppHelpers();
  ex.clearMoodLog();

  // 1. Help me get unstuck (EN + ID)
  const unstuckEn = ex.runUnstuckCheckIn({ frictionId: 'too_big', tinyStep: 'Read 1 page of notes', lang: 'en', companionName: 'Alice' });
  assert.equal(unstuckEn.stepToPin, 'Read 1 page of notes');
  assert.equal(unstuckEn.loggedEntry.src, 'checkin_unstuck');
  assert.ok(unstuckEn.handoffPrompt.includes('Read 1 page of notes'));

  const unstuckId = ex.runUnstuckCheckIn({ frictionId: 'afraid', tinyStep: 'Buka file tugas 2 menit aja', lang: 'id', companionName: 'Alice' });
  assert.equal(unstuckId.lang, 'id');
  assert.ok(/Langkah kecilmu|pelan/i.test(unstuckId.message));

  // 2. 30-second vent: privacy toggle omits raw text, distress activates userFirstLockBuckets, zero unsolicited advice
  const aff = ex.state.affective;
  const ventPrivate = ex.runVentCheckIn({
    ventText: 'Aku lagi kewalahan banget sama deadline skripsi malam ini',
    chipId: 'overwhelmed',
    privacyMoodOnly: true,
    lang: 'id',
    companionName: 'Alice',
    affectiveState: aff,
  });
  assert.equal(ventPrivate.lang, 'id');
  assert.equal(ventPrivate.privacyMoodOnly, true);
  assert.equal(ventPrivate.storedNote, '', 'privacy toggle MUST omit raw vent text from stored moodLog note');
  assert.equal(ventPrivate.loggedEntry.note, '', 'moodLog entry note is blank when privacy toggle is ON');
  assert.equal(ventPrivate.isDistressed, true);
  assert.equal(ventPrivate.userFirstLockActivated, true);
  assert.ok(Array.isArray(aff.userFirstLockBuckets) && aff.userFirstLockBuckets.includes('sad_support'), 'activates userFirstLockBuckets on distressed vent');
  assert.ok(!/\b(try to|you should|coba deh|seharusnya kamu|kamu harus)\b/i.test(ventPrivate.validationMessage), 'vent reply gives 100% warm validation with zero unsolicited advice');

  const ventWithText = ex.runVentCheckIn({
    ventText: 'Everything piled up today',
    chipId: 'exhausted',
    privacyMoodOnly: false,
    lang: 'en',
    companionName: 'Alice',
  });
  assert.equal(ventWithText.loggedEntry.note, 'Everything piled up today', 'stores clipped vent text only when privacy toggle is OFF');

  // 3. Wind down tonight (tomorrow bullets + 4-4-6 breathing phases)
  assert.deepEqual(Array.from(ex.WIND_DOWN_BREATH_PHASES, (p) => p.seconds), [4, 4, 6]);
  const wd = ex.runWindDownCheckIn({
    tomorrowBullets: ['Finish lab summary', 'Email TA'],
    didBreathing: true,
    lang: 'en',
    companionName: 'Alice',
  });
  assert.equal(wd.loggedEntry.src, 'checkin_winddown');
  assert.equal(wd.tomorrowBullets.length, 2);
  ex.saveWindDownBulletsToLaptopNote(wd.tomorrowBullets);
  assert.deepEqual(ex.state.studyDesk.laptopNote.bullets, ['Finish lab summary', 'Email TA']);
});










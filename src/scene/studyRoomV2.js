// ============================================================================
// Alice's Study Room — Abyssal v3 Engine Host (Single-Mesh 2.5D + HDR + 60 FPS)
// - Integrates enclosed 3D PBR architecture + 10/10 GLSL Window Sky & Rain-on-Glass
// - Single-Mesh 2.5D Portrait Shader (zero depth warping, 1:1 shoulder-locked fit)
// - Single-MSAA WebGL2 HDR Composer + Dual-Kawase Bloom + bypassHDR / Low-RAM mode
// - Closed-loop 60 FPS AbyssalSurvivalController (2.2 MP cap, 18.5 ms DPR step-down)
// - Preserves universal side-by-side landscape framing, 3D Wall Clock/Calendar,
//   characterId isolation, and dual-mode (HDR & Direct) 9:16 selfie capture!
// ============================================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { formatClockDisplay, getScheduleItemForDate, normalizeAtmosphereMode } from '../character/aliceCatalog.js';
import {
  state,
  appHooks,
  markActiveInteraction,
  portraitCacheManager,
  isPortraitViewport,
  isSideBySideLandscape,
  isCompactLandscape,
  getLandscapeSheetWidthPx,
  getPortraitSheetHeightPx,
} from '../character/statePersistence.js';
import { createStarterPortrait } from '../character/portraitPipeline.js';
import { audioEngine } from '../audio/voiceAndLofiAudio.js';
import { MOBILE_VRAM_CACHE_CAPACITY } from '../engine/portraitCacheManager.js';
import { AbyssalFilmicComposer, capture916SelfieFromComposer } from '../engine/postProcessing.js';
import {
  AbyssalSurvivalController,
  expDamp,
  normalizeGraphicsQuality,
  resolveGraphicsQualitySettings,
  shouldThrottleIdleFrame,
} from '../engine/watchdog.js';
import { createCurvedPortraitGeometry, createAlice25DMaterial } from '../shaders/alice25DShader.js';
import { createGpuMugSteam, createGpuDustMotes, EmotionParticlePool } from '../shaders/atmosphereShaders.js';
import { buildStudyRoomArchitecture } from './studyRoomArchitecture.js';
import {
  MODE_PRESETS,
  KINETICS_PRESETS,
  KINETICS_BY_EXPR,
  EMOTION_KINETICS,
  resolveEmotionKinetics,
  computeResponsiveCameraPreset,
} from './roomPresets.js';
import {
  updateWallClockHandsOnArch,
  updateWallCalendarTextureOnArch,
  syncLampButtonDOM,
  syncFairyButtonDOM,
  applyLampFairyRadioVisuals,
  applyAliceRelightingAndHalo,
  collectEngineTelemetryMetrics,
  applyOrbitCameraNudge,
  stepAliceMotionAndBreath,
  applyImmediateAtmospherePreset,
  applySkyShaftDustUniforms,
  createInitialAtmosphereState,
  applyLiteFillRateOverridesOnScene,
  configureOrbitControls,
  applyCameraPresetPose,
  stepCameraAnimation,
} from './scenePropsAndVisuals.js';
import {
  createKeyboardOrbitState,
  setOrbitActionPressed,
  clearOrbitActionKeys,
  resetKeyboardOrbitVelocity,
  stepKeyboardOrbitState,
} from './keyboardOrbit.js';

export { MODE_PRESETS, KINETICS_PRESETS, KINETICS_BY_EXPR, EMOTION_KINETICS, capture916SelfieFromComposer };

export const container = typeof document !== 'undefined' ? document.getElementById('canvas-container') : null;
export const interactables = [];
export const raycaster = new THREE.Raycaster();

let scene, camera, renderer, composer, survival, controls;
let arch = null;
let gpuSteam = null;
let gpuDust = null;
let emotionPool = null;
let steamBoost = 0;
let pendingDprResize = null;
let pendingTierChange = null;
const keyboardOrbit = createKeyboardOrbitState();

export function setOrbitKeyState(action, pressed) {
  return setOrbitActionPressed(keyboardOrbit, action, pressed);
}
export function clearOrbitKeyStates() {
  clearOrbitActionKeys(keyboardOrbit);
}

// 2.5D Single-Mesh Alice Portrait handles
let alicePivotGroup, aliceMotionGroup;
let alicePortraitMesh, aliceUniforms, aliceMat;
let aliceRimHalo;

// Legacy-compatible getter shims for portraitController disposal guards
const alicePortraitMatShim = { get map() { return aliceUniforms?.uTexCurr?.value || null; } };
const alicePrevMatShim = { get map() { return aliceUniforms?.uTexPrev?.value || null; } };

const { liveAtm, targetAtm } = createInitialAtmosphereState();
const _tBg = new THREE.Color();
const _tFog = new THREE.Color();
const _tAmb = new THREE.Color();
const _tHemiSky = new THREE.Color();
const _tHemiGnd = new THREE.Color();
const _tSun = new THREE.Color();
const _tWin = new THREE.Color();
const _tShaft = new THREE.Color();
const _tDust = new THREE.Color();
const _tRainSlate = new THREE.Color();

export const camAnim = {
  active: false,
  startPos: new THREE.Vector3(),
  endPos: new THREE.Vector3(),
  startTarget: new THREE.Vector3(),
  endTarget: new THREE.Vector3(),
  startFov: 50,
  endFov: 50,
  progress: 1,
};

export function getEmotionKinetics(exprKey) {
  return resolveEmotionKinetics(exprKey, state.expression);
}

function registerInteractable(obj, id) {
  obj.traverse((c) => { if (c.isMesh) c.userData.interactableId = id; });
  interactables.push(obj);
}

export function updateWallClockHands(now = new Date()) {
  updateWallClockHandsOnArch(arch, state.reducedMotion, now);
}

export function updateWallCalendarTexture(now = new Date(), force = false) {
  updateWallCalendarTextureOnArch(arch, now, force);
}

export function syncLayoutOrientationClass() {
  const sideBySide = isSideBySideLandscape();
  const compactLandscape = isCompactLandscape();
  const isChatOpen = sideBySide && state.activeSheet === 'chat';
  if (document.body && document.body.classList) {
    document.body.classList.toggle('landscape-side', sideBySide);
    document.body.classList.toggle('landscape-mobile', compactLandscape);
    document.body.classList.toggle('sheet-open', Boolean(state.activeSheet));
    document.body.classList.toggle('chat-sheet-open', isChatOpen);
    document.body.classList.toggle('chat-preset-narrow', isChatOpen && state.chatLandscapePreset === 'narrow');
    document.body.classList.toggle('chat-preset-wide', isChatOpen && state.chatLandscapePreset === 'wide');
    document.body.classList.toggle(
      'chat-expanded-open',
      isChatOpen && (state.chatLandscapePreset === 'wide' || Boolean(state.chatExpanded)),
    );
    if (!sideBySide && document.body.style) {
      document.body.style.removeProperty('--chat-side-width');
      document.body.style.removeProperty('--active-side-width');
    }
  }
  return sideBySide;
}

/**
 * Computes responsive camera pose for portrait mobile (9:16) and universal
 * side-by-side landscape (PC desktop, tablet landscape, and compact mobile landscape).
 */
export function getResponsiveCameraPreset(presetName, sheetOpen = !!state.activeSheet) {
  return computeResponsiveCameraPreset({
    presetName,
    sheetOpen,
    mobile: isPortraitViewport(),
    sideBySide: isSideBySideLandscape(),
    compact: isCompactLandscape(),
    winW: window.innerWidth,
    winH: window.innerHeight,
    sheetWidthPx: getLandscapeSheetWidthPx(),
    sheetHeightPx: getPortraitSheetHeightPx(),
  });
}

export function transitionCamera(presetName = state.cameraPreset, immediate = false) {
  markActiveInteraction();
  state.cameraPreset = presetName;
  if (!camera || !controls) return;
  resetKeyboardOrbitVelocity(keyboardOrbit, controls);
  applyCameraPresetPose({
    camera,
    controls,
    camAnim,
    preset: getResponsiveCameraPreset(presetName, !!state.activeSheet),
    presetName,
    immediate,
    reducedMotion: state.reducedMotion,
  });
}

function _resolveTargetRain(modePreset) {
  if (state.rainMode === 'on') return 1.0;
  if (state.rainMode === 'off') return 0.0;
  return modePreset.rain;
}

function _syncDirectOutputShaders() {
  if (!composer || !arch || !aliceUniforms) return;
  const direct = composer.isBypassingHDR() ? 1.0 : 0.0;
  arch.windowSky.uniforms.uDirectOutput.value = direct;
  aliceUniforms.uDirectOutput.value = direct;
  arch.windowSky.uniforms.uExposure.value = liveAtm.exposure;
  aliceUniforms.uExposure.value = liveAtm.exposure;
}

function _bakeStaticShadows() {
  if (!renderer || !renderer.shadowMap?.enabled) return;
  renderer.shadowMap.needsUpdate = true;
  survival?.markShadowBaked?.();
}

function _applyLiteFillRateOverrides(isLite) {
  audioEngine?.setLiteAudioMode?.(Boolean(isLite));
  applyLiteFillRateOverridesOnScene({ isLite, renderer, scene, arch, bakeStaticShadows: _bakeStaticShadows });
}

function _applySmoothedAtmosphere(t, blendDt) {
  if (!scene || !arch || !aliceUniforms || !composer) return;
  const m = MODE_PRESETS[normalizeAtmosphereMode(targetAtm.mode)] || MODE_PRESETS.night;
  const rate = blendDt >= 1.0 ? 100 : 4.2;
  const rainGoal = _resolveTargetRain(m);
  const isLite = Boolean(state.lowRamMode || survival?.qualityTier === 2);
  const liteFillBoost = isLite ? 1.15 : 1.0;

  liveAtm.weights.x = expDamp(liveAtm.weights.x, m.weights.x, rate, blendDt);
  liveAtm.weights.y = expDamp(liveAtm.weights.y, m.weights.y, rate, blendDt);
  liveAtm.weights.z = expDamp(liveAtm.weights.z, m.weights.z, rate, blendDt);
  liveAtm.rain = expDamp(liveAtm.rain, rainGoal, rate, blendDt);
  liveAtm.lampStrength = expDamp(liveAtm.lampStrength, targetAtm.lampTarget, rate * 1.6, blendDt);
  liveAtm.fairyStrength = expDamp(liveAtm.fairyStrength, targetAtm.fairyTarget, rate * 1.6, blendDt);
  liveAtm.radioGlow = expDamp(liveAtm.radioGlow, targetAtm.radioTarget, rate * 1.4, blendDt);

  const alpha = blendDt >= 1.0 ? 1.0 : (1 - Math.exp(-blendDt * rate));
  // Cohesive rainy overcast modulation on Morning & Weekend + subtle misty haze on rainy Evening
  const eveRain = liveAtm.rain * liveAtm.weights.x;
  const dayRain = liveAtm.rain * (liveAtm.weights.y + liveAtm.weights.z);
  const rainMist = liveAtm.rain * 0.014;

  liveAtm.bgColor.lerp(_tBg.setHex(m.bgHex), alpha);
  liveAtm.fogColor.lerp(_tFog.setHex(m.fogHex), alpha);
  liveAtm.fogDensity = expDamp(liveAtm.fogDensity, m.fogDensity, rate, blendDt);
  if (dayRain > 0.005) {
    _tRainSlate.setRGB(
      liveAtm.weights.y * 0.34 + liveAtm.weights.z * 0.24,
      liveAtm.weights.y * 0.40 + liveAtm.weights.z * 0.22,
      liveAtm.weights.y * 0.48 + liveAtm.weights.z * 0.29,
    );
    scene.background.copy(liveAtm.bgColor).lerp(_tRainSlate, dayRain * 0.58);
    scene.fog.color.copy(liveAtm.fogColor).lerp(_tRainSlate, dayRain * 0.52);
  } else if (eveRain > 0.005) {
    _tRainSlate.setRGB(0.06, 0.075, 0.14);
    scene.background.copy(liveAtm.bgColor).lerp(_tRainSlate, eveRain * 0.24);
    scene.fog.color.copy(liveAtm.fogColor).lerp(_tRainSlate, eveRain * 0.26);
  } else {
    scene.background.copy(liveAtm.bgColor);
    scene.fog.color.copy(liveAtm.fogColor);
  }
  scene.fog.density = liveAtm.fogDensity + dayRain * 0.016 + eveRain * 0.006 + rainMist * 0.28;

  const rainSunDim = 1.0 - dayRain * 0.52;
  const rainWinDim = 1.0 - dayRain * 0.24;
  arch.ambientLight.color.lerp(_tAmb.setHex(m.ambHex), alpha);
  arch.ambientLight.intensity = expDamp(arch.ambientLight.intensity, m.ambInt * (1.0 - dayRain * 0.14) * liteFillBoost, rate, blendDt);
  arch.hemiLight.color.lerp(_tHemiSky.setHex(m.hemiSky), alpha);
  arch.hemiLight.groundColor.lerp(_tHemiGnd.setHex(m.hemiGround), alpha);
  arch.hemiLight.intensity = expDamp(arch.hemiLight.intensity, m.hemiInt * (1.0 - dayRain * 0.18) * liteFillBoost, rate, blendDt);
  arch.sunLight.color.lerp(_tSun.setHex(m.sunHex), alpha);
  arch.sunLight.intensity = expDamp(arch.sunLight.intensity, m.sunInt * rainSunDim, rate, blendDt);
  arch.windowFillLight.color.lerp(_tWin.setHex(m.winHex), alpha);
  arch.windowFillLight.intensity = expDamp(arch.windowFillLight.intensity, m.winInt * rainWinDim, rate, blendDt);
  arch.laptopScreenLight.intensity = expDamp(arch.laptopScreenLight.intensity, m.laptopInt, rate, blendDt);

  applyLampFairyRadioVisuals({ arch, liveAtm, dayRain, t, reducedMotion: state.reducedMotion });
  applySkyShaftDustUniforms({
    arch,
    liveAtm,
    modePreset: m,
    dayRain,
    alpha,
    rate,
    blendDt,
    t,
    reducedMotion: state.reducedMotion,
    liteMode: isLite,
    gpuDust,
    renderer,
    expDamp,
    tmpShaft: _tShaft,
    tmpDust: _tDust,
  });

  // Single-Mesh 2.5D Alice Positional Environmental Relighting
  applyAliceRelightingAndHalo({ aliceUniforms, aliceRimHalo, liveAtm, dayRain });

  liveAtm.exposure = expDamp(liveAtm.exposure, m.exposure, rate, blendDt);
  liveAtm.bloom = expDamp(liveAtm.bloom, m.bloom, rate, blendDt);
  liveAtm.vignette = expDamp(liveAtm.vignette, m.vignette, rate, blendDt);
  composer.setAtmosphereGrade({
    bloomStrength: liveAtm.bloom,
    exposure: liveAtm.exposure,
    vignette: liveAtm.vignette,
  });
  _syncDirectOutputShaders();
}

export function syncLightAndAtmosphereTargets(immediate = false) {
  targetAtm.mode = normalizeAtmosphereMode(state.mode, 'night');
  targetAtm.lampTarget = state.lampOn ? 1.0 : 0.0;
  targetAtm.fairyTarget = state.fairyOn ? 1.0 : 0.0;
  targetAtm.radioTarget = state.audioPlaying ? 1.0 : 0.0;

  if (immediate) {
    const m = MODE_PRESETS[targetAtm.mode] || MODE_PRESETS.night;
    applyImmediateAtmospherePreset(liveAtm, targetAtm, m, _resolveTargetRain(m));
    _applySmoothedAtmosphere(0, 1.0);
  }
  _bakeStaticShadows();
}

export function initThree() {
  interactables.length = 0;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x100c14);
  scene.fog = new THREE.FogExp2(0x130e18, 0.055);

  camera = new THREE.PerspectiveCamera(50, window.innerWidth / Math.max(1, window.innerHeight), 0.08, 30);

  const requestedQuality = normalizeGraphicsQuality(
    state.graphicsQuality,
    (state.lowRamMode || state.bypassHDR) ? 'lite' : 'auto',
  );
  state.graphicsQuality = requestedQuality;

  survival = new AbyssalSurvivalController({
    lowRamMode: requestedQuality === 'lite' || Boolean(state.lowRamMode),
    graphicsQuality: requestedQuality,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
  });
  const bootResolved = survival.applyQualityPreset(requestedQuality, {
    hdrSupported: true,
    width: window.innerWidth,
    height: window.innerHeight,
  });
  const initialLowRam = Boolean(bootResolved.lowRamMode);
  const initialBypassHDR = Boolean(bootResolved.bypassHDR);
  const initialLite = Boolean(initialLowRam || bootResolved.qualityTier === 2);

  // Single hardware MSAA fix: when offscreen 4x MSAA HDR FBO is active, keep outer WebGLRenderer antialias: false!
  renderer = new THREE.WebGLRenderer({
    antialias: initialBypassHDR,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  });
  const bootDpr = bootResolved.dpr;
  renderer.setPixelRatio(bootDpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = !initialLite;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  container.appendChild(renderer.domElement);

  let embeddedDesktopIframe = false;
  if (!survival.isMobile && typeof window !== 'undefined') {
    try {
      embeddedDesktopIframe = window.self !== window.top;
    } catch (_) {
      embeddedDesktopIframe = true;
    }
  }

  composer = new AbyssalFilmicComposer(renderer, {
    qualityTier: bootResolved.qualityTier,
    bypassHDR: initialBypassHDR,
    lowRamMode: initialLowRam,
    embeddedDesktopIframe,
  });
  // Sync state if GPU automatically fell back to bypassHDR (WebGL1 / missing HalfFloat RT)
  state.lowRamMode = initialLowRam;
  state.bypassHDR = composer.isBypassingHDR();
  portraitCacheManager.setDefaultCapacity(bootResolved.vramSlots, []);
  portraitCacheManager.setLowRamMode(initialLowRam, [], bootResolved.vramSlots);

  controls = new OrbitControls(camera, renderer.domElement);
  configureOrbitControls(controls, { camAnim, markActiveInteraction });

  // Build enclosed 3D PBR room architecture, lights, window sky shader & sculpted props
  arch = buildStudyRoomArchitecture({
    scene,
    registerInteractable,
    formatClockDisplay,
    getScheduleItemForDate,
    clockBrandLabel: 'ALICE • STUDIO',
    mobile: survival.isMobile,
  });

  // Single-Mesh 2.5D Alice Portrait (ZERO Depth Warping; tucked naturally behind walnut desktop y=0.752, z=0.34)
  alicePivotGroup = new THREE.Group();
  alicePivotGroup.position.set(0, 0.69 + (state.verticalOffset || 0), -0.17);
  scene.add(alicePivotGroup);

  aliceMotionGroup = new THREE.Group();
  alicePivotGroup.add(aliceMotionGroup);

  const starter = createStarterPortrait(state.outfit, state.expression);
  if (starter?.texture && typeof renderer.initTexture === 'function') {
    renderer.initTexture(starter.texture);
  }
  state.portraitAspect = starter.aspect;
  const createdMat = createAlice25DMaterial(starter.texture);
  aliceMat = createdMat.material;
  aliceUniforms = createdMat.uniforms;

  const aliceGeo = createCurvedPortraitGeometry(state.portraitAspect, state.portraitScale || 1.0, state.curveDepth ?? 0.08);
  alicePortraitMesh = new THREE.Mesh(aliceGeo, aliceMat);
  alicePortraitMesh.renderOrder = 3;
  aliceMotionGroup.add(alicePortraitMesh);

  aliceRimHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: arch.softGlowTex,
    color: 0xffc688,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  }));
  aliceRimHalo.position.set(0, 0.52, -0.10);
  aliceRimHalo.scale.set(1.04, 1.14, 1);
  aliceRimHalo.renderOrder = 2;
  aliceMotionGroup.add(aliceRimHalo);
  // Register ONLY alicePortraitMesh (NOT aliceRimHalo) so alpha-aware hit testing stays exact!
  registerInteractable(alicePortraitMesh, 'alice');

  // Zero-CPU GPU Particles (Mug Steam spawned strictly above 0.902 mug rim, Dust Motes, Emotion Pool)
  gpuSteam = createGpuMugSteam(new THREE.Vector3(0.49, 0.922, 0.34));
  scene.add(gpuSteam.points);

  gpuDust = createGpuDustMotes(110);
  scene.add(gpuDust.points);

  emotionPool = new EmotionParticlePool(48);
  scene.add(emotionPool.points);

  // Queue Dynamic DPR & Desktop Auto Tier changes so they apply strictly BEFORE composer.render(), never blinking!
  survival.onDprChange = (nextDpr) => {
    pendingDprResize = nextDpr;
  };
  survival.onTierChange = (nextTier) => {
    pendingTierChange = nextTier;
  };

  // WebGL context loss/restore guard on canvas
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    stopAnimationLoop();
  }, false);
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    _bakeStaticShadows();
    resizeStudyRoom();
    startAnimationLoop();
  }, false);

  _applyLiteFillRateOverrides(initialLite);
  updateWallClockHands(new Date());
  audioEngine.setAtmosphere(state.mode);
  audioEngine.setRainMode(state.rainMode || 'auto');
  audioEngine.setAffectiveState(state.affective);

  transitionCamera(state.cameraPreset || 'desk', true);
  syncLightAndAtmosphereTargets(true);
}

export function rebuildAliceGeometry() {
  if (!alicePortraitMesh || !alicePivotGroup) return;
  const geo = createCurvedPortraitGeometry(state.portraitAspect, state.portraitScale || 1.0, state.curveDepth ?? 0.08);
  alicePortraitMesh.geometry.dispose();
  alicePortraitMesh.geometry = geo;
  alicePivotGroup.position.set(0, 0.69 + (state.verticalOffset || 0), -0.17);
}

/**
 * Atomic GPU texture swap for 2.5D portrait mesh:
 * - Pre-uploads texture to WebGL via renderer.initTexture(tex) BEFORE swapping uTexCurr (zero black frames!)
 * - Never triggers expensive static shadow-map re-bakes (eliminates laptop-tap / pose-swap stutter!)
 * - Skips geometry disposal/rebuild when portrait aspect is unchanged (all canonical portraits are 1:1)
 */
export function applyPortraitTextureToBillboard(tex, aspect, crossfade = true) {
  if (!aliceUniforms || !tex) return;
  if (renderer && typeof renderer.initTexture === 'function') {
    renderer.initTexture(tex);
  }
  if (crossfade && aliceUniforms.uTexCurr.value && aliceUniforms.uTexCurr.value !== tex) {
    aliceUniforms.uTexPrev.value = aliceUniforms.uTexCurr.value;
    aliceUniforms.uTexCurr.value = tex;
    aliceUniforms.uMix.value = state.reducedMotion ? 1.0 : 0.0;
    state.aliceAnim.crossfade = state.reducedMotion ? 1.0 : 0.0;
  } else {
    aliceUniforms.uTexCurr.value = tex;
    aliceUniforms.uTexPrev.value = tex;
    aliceUniforms.uMix.value = 1.0;
    state.aliceAnim.crossfade = 1.0;
  }
  const prevAspect = Number(state.portraitAspect) || 1.0;
  const nextAspect = THREE.MathUtils.clamp(aspect, 0.45, 1.45);
  state.portraitAspect = nextAspect;
  if (Math.abs(nextAspect - prevAspect) > 0.005) {
    rebuildAliceGeometry();
  }
}

export function getActivePortraitTexture() {
  return aliceUniforms?.uTexCurr?.value || null;
}

/**
 * Alpha-aware 2.5D raycast hit resolver:
 * Transparent margins on Alice's 1:1 cutout quad (alpha < alphaThreshold) pass cleanly
 * through to interactive 3D props behind her (lamp, laptop, mug, wall clock, calendar).
 */
export function resolveInteractableHit(hits, activeTexture = getActivePortraitTexture(), alphaThreshold = 0.2) {
  if (!Array.isArray(hits) || hits.length === 0) return null;
  const mask = activeTexture?.userData?.alphaMask || null;
  for (let i = 0; i < hits.length; i++) {
    const hit = hits[i];
    const id = hit?.object?.userData?.interactableId;
    if (!id) continue;
    if (id !== 'alice') return id;
    if (mask && mask.data && mask.width > 0 && mask.height > 0 && hit.uv) {
      const u = Math.max(0, Math.min(0.999999, Number(hit.uv.x) || 0));
      const v = Math.max(0, Math.min(0.999999, 1 - (Number(hit.uv.y) || 0)));
      const col = Math.floor(u * mask.width);
      const row = Math.floor(v * mask.height);
      const alphaNorm = (mask.data[row * mask.width + col] || 0) / 255;
      if (alphaNorm < alphaThreshold) {
        continue; // Transparent cutout margin -> pass tap straight through to props behind Alice!
      }
    }
    return 'alice';
  }
  return null;
}

export function getProtectedPortraitTextures() {
  return [aliceUniforms?.uTexCurr?.value, aliceUniforms?.uTexPrev?.value].filter(Boolean);
}

export function updateAliceRelighting() {
  targetAtm.mode = normalizeAtmosphereMode(state.mode, 'night');
  targetAtm.lampTarget = state.lampOn ? 1.0 : 0.0;
  targetAtm.fairyTarget = state.fairyOn ? 1.0 : 0.0;
  targetAtm.radioTarget = state.audioPlaying ? 1.0 : 0.0;
}

export function triggerAliceBounce() {
  markActiveInteraction();
  const kin = getEmotionKinetics(state.expression);
  if (aliceRimHalo) {
    aliceRimHalo.material.color.setHex(kin.haloHex);
  }
  if (state.reducedMotion) return;
  state.aliceAnim.bounceTime = 1.0;
  state.aliceAnim.tiltImpulse = (Math.random() > 0.5 ? 1 : -1) * (kin.hop > 0.04 ? 0.10 : 0.07);
  state.aliceAnim.glowBoost = 1.0;
  if (kin.shake > 0) state.aliceAnim.shakeTime = 1.0;
  spawnEmotionParticles(kin.particle, kin.hop > 0.04 ? 6 : 4);
}

export function puffExtraSteam() {
  if (state.reducedMotion) return;
  markActiveInteraction();
  steamBoost = 1.0;
  gpuSteam?.triggerPuff?.();
}

export function spawnEmotionParticles(type = 'sparkle', count = 5, origin) {
  if (state.reducedMotion || !emotionPool) return;
  markActiveInteraction();
  emotionPool.spawn(type, count, origin || { x: 0, y: 1.48, z: -0.20 });
}

export function updateLampVisuals() {
  targetAtm.lampTarget = state.lampOn ? 1.0 : 0.0;
  _bakeStaticShadows();
  syncLampButtonDOM(state.lampOn);
}

export function updateFairyVisuals() {
  targetAtm.fairyTarget = state.fairyOn ? 1.0 : 0.0;
  syncFairyButtonDOM(state.fairyOn);
}

export function setRadioLightVisuals(playing) {
  targetAtm.radioTarget = playing ? 1.0 : 0.0;
}

export function applySceneAtmosphereLighting(mode, { allowAudioUnlock = false } = {}) {
  const nextMode = normalizeAtmosphereMode(mode, 'night');
  const prevMode = normalizeAtmosphereMode(targetAtm.mode, 'night');
  const m = MODE_PRESETS[nextMode] || MODE_PRESETS.night;
  targetAtm.mode = nextMode;
  audioEngine.setAtmosphere(nextMode, { syncRain: true, allowUnlock: allowAudioUnlock });
  if (prevMode !== nextMode) _bakeStaticShadows();
  return { defaultLamp: m.defaultLamp, defaultFairy: m.defaultFairy };
}

export function setRainMode(mode = 'auto', { allowUnlock = false } = {}) {
  const next = ['auto', 'on', 'off'].includes(mode) ? mode : 'auto';
  state.rainMode = next;
  audioEngine.setRainMode(next, { syncAudio: true, allowUnlock });
  markActiveInteraction();
  return next;
}

export function setBypassHDR(enabled) {
  const requested = Boolean(enabled);
  if (composer) {
    const actual = composer.setBypassHDR(requested);
    state.bypassHDR = actual;
    _syncDirectOutputShaders();
    markActiveInteraction();
    return { bypassHDR: actual, hdrSupported: composer.hdrSupported };
  }
  state.bypassHDR = requested;
  return { bypassHDR: requested, hdrSupported: true };
}

export function setLowRamMode(enabled, { lowRamVramSlots } = {}) {
  const next = Boolean(enabled);
  state.lowRamMode = next;
  if (composer) {
    state.bypassHDR = composer.setLowRamMode(next);
    _syncDirectOutputShaders();
  } else {
    state.bypassHDR = next;
  }
  _applyLiteFillRateOverrides(next || survival?.qualityTier === 2);
  if (survival) {
    const nextDpr = survival.setLowRamMode(next, { width: window.innerWidth, height: window.innerHeight });
    resizeStudyRoom(nextDpr);
  }
  const evicted = portraitCacheManager.setLowRamMode(next, getProtectedPortraitTextures(), lowRamVramSlots);
  markActiveInteraction();
  return { lowRamMode: next, bypassHDR: state.bypassHDR, evicted, capacity: portraitCacheManager.getCapacity() };
}

export function setGraphicsQuality(preset = 'auto') {
  const normalized = normalizeGraphicsQuality(preset, 'auto');
  state.graphicsQuality = normalized;

  if (!survival || !composer) {
    const fallback = resolveGraphicsQualitySettings(normalized);
    state.lowRamMode = fallback.lowRamMode;
    state.bypassHDR = fallback.bypassHDR;
    _applyLiteFillRateOverrides(Boolean(fallback.lowRamMode || fallback.qualityTier === 2));
    return {
      graphicsQuality: fallback.preset,
      preset: fallback.preset,
      lowRamMode: fallback.lowRamMode,
      bypassHDR: fallback.bypassHDR,
      hdrSupported: true,
      dpr: survival?.currentDpr || 1.0,
      qualityTier: fallback.qualityTier,
      evicted: 0,
      capacity: portraitCacheManager.getCapacity(),
    };
  }

  pendingDprResize = null;
  pendingTierChange = null;
  const resolved = survival.applyQualityPreset(normalized, {
    hdrSupported: composer.hdrSupported,
    width: window.innerWidth,
    height: window.innerHeight,
  });
  composer.setQualityTier(resolved.qualityTier);
  composer.setLowRamMode(resolved.lowRamMode);
  state.lowRamMode = resolved.lowRamMode;
  state.bypassHDR = composer.isBypassingHDR();
  _applyLiteFillRateOverrides(Boolean(resolved.lowRamMode || resolved.qualityTier === 2));
  _syncDirectOutputShaders();
  resizeStudyRoom(resolved.dpr, { renderImmediately: true });

  const protectedTex = getProtectedPortraitTextures();
  if (!resolved.lowRamMode) {
    portraitCacheManager.setDefaultCapacity(resolved.vramSlots, protectedTex);
  }
  const evicted = portraitCacheManager.setLowRamMode(resolved.lowRamMode, protectedTex, resolved.vramSlots);
  markActiveInteraction();

  if (survival.hudVisible) {
    survival.renderTelemetryHud(_collectTelemetryMetrics());
  }

  return {
    graphicsQuality: resolved.preset,
    preset: resolved.preset,
    lowRamMode: state.lowRamMode,
    bypassHDR: state.bypassHDR,
    hdrSupported: composer.hdrSupported,
    dpr: resolved.dpr,
    qualityTier: resolved.qualityTier,
    evicted,
    capacity: portraitCacheManager.getCapacity(),
  };
}

function _collectTelemetryMetrics(extra = {}) {
  return collectEngineTelemetryMetrics({
    renderer,
    composer,
    portraitCacheManager,
    state,
    idlePaced: Boolean(extra?.idlePaced),
    paceReason: extra?.paceReason || 'active60',
  });
}

export function setTelemetryHudVisible(visible) {
  const next = Boolean(visible);
  state.telemetryVisible = next;
  if (survival?.setHudVisible) {
    survival.setHudVisible(next, _collectTelemetryMetrics());
  } else if (typeof document !== 'undefined') {
    document.getElementById('telemetry-hud')?.classList.toggle('hidden', !next);
  }
  return state.telemetryVisible;
}

export function nudgeOrbitCamera({ dAzimuth = 0, dPolar = 0, dZoom = 0 } = {}) {
  const moved = applyOrbitCameraNudge({ camera, controls, camAnim, dAzimuth, dPolar, dZoom });
  if (moved) markActiveInteraction();
  return moved;
}

export function resetCameraToDefault() {
  transitionCamera('desk', false);
  return 'desk';
}

export function syncAffectiveToSceneAndAudio(affective = state.affective) {
  audioEngine.setAffectiveState(affective);
}

export function resizeStudyRoom(dpr = survival?.currentDpr, { renderImmediately = true } = {}) {
  if (!camera || !renderer || !composer) return false;
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const safeDpr = survival?.clampDprForViewport
    ? survival.clampDprForViewport(dpr, w, h)
    : (Number.isFinite(dpr) ? dpr : 1.0);
  const targetPxW = Math.max(2, Math.floor(w * safeDpr));
  const targetPxH = Math.max(2, Math.floor(h * safeDpr));
  const curDpr = typeof renderer.getPixelRatio === 'function' ? renderer.getPixelRatio() : safeDpr;
  const curAspect = w / h;
  const dom = renderer.domElement;
  const canvasMatches = Boolean(dom && dom.width === targetPxW && dom.height === targetPxH);
  const dprMatches = Math.abs(curDpr - safeDpr) < 0.005;

  if (Math.abs(camera.aspect - curAspect) > 0.0005) {
    camera.aspect = curAspect;
    camera.updateProjectionMatrix();
  }

  let didResize = false;
  if (!dprMatches || !canvasMatches) {
    renderer.setPixelRatio(safeDpr);
    renderer.setSize(w, h, false);
    didResize = true;
  }
  const composerResized = composer.setSize(targetPxW, targetPxH);
  if (didResize || composerResized) {
    if (renderImmediately && scene && !document.hidden) {
      _syncDirectOutputShaders();
      composer.render(scene, camera);
    }
    return true;
  }
  return false;
}

export function capture916SelfieDataUrl(opts = {}) {
  if (!renderer || !composer || !scene || !camera) return '';
  return capture916SelfieFromComposer({
    renderer, composer, scene, camera, syncDirectOutput: _syncDirectOutputShaders,
    lowRamMode: Boolean(state.lowRamMode), graphicsQuality: state.graphicsQuality || 'auto',
    isMobile: Boolean(survival?.isMobile), qualityTier: opts.qualityTier ?? state.photoQualityTier ?? 2,
    width: window.innerWidth, height: window.innerHeight,
  });
}

// =========================================================================
// ANIMATION LOOP (Visibility Pause + Closed-Loop 60 FPS Dynamic DPR Watchdog)
// =========================================================================
const clock = new THREE.Clock();
let rafId = null;
let lastRenderMs = 0;

export function startAnimationLoop() {
  if (rafId !== null || document.hidden) return;
  clock.start();
  lastRenderMs = 0;
  rafId = requestAnimationFrame(animate);
}

export function stopAnimationLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  clock.stop();
}

export function animate(nowMs = performance.now()) {
  if (document.hidden) {
    rafId = null;
    return;
  }
  rafId = requestAnimationFrame(animate);

  const isActive = camAnim.active
    || keyboardOrbit.heldKeys.size > 0
    || keyboardOrbit.velAzimuth !== 0
    || keyboardOrbit.velPolar !== 0
    || keyboardOrbit.velZoom !== 0
    || state.aliceAnim.crossfade < 1.0
    || state.aliceAnim.bounceTime > 0
    || state.aliceAnim.shakeTime > 0
    || (nowMs - state.lastInteractionTime < 2000);

  const idlePace = shouldThrottleIdleFrame({
    capFps30: Boolean(state.capFps30),
    reducedMotion: Boolean(state.reducedMotion),
    isActive,
    nowMs,
    lastInteractionTime: state.lastInteractionTime,
    lastRenderMs,
  });
  if (idlePace.skipFrame) return;

  const frameDeltaMs = lastRenderMs > 0 ? Math.max(4, nowMs - lastRenderMs) : 16.67;
  lastRenderMs = nowMs;

  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.getElapsedTime();

  // 1. Camera Preset Lerp & Smooth Held-Key Desktop Orbit
  stepCameraAnimation(camAnim, camera, controls, dt);
  const kbOrbitStep = stepKeyboardOrbitState(keyboardOrbit, dt);
  if (kbOrbitStep.active) {
    nudgeOrbitCamera({
      dAzimuth: kbOrbitStep.dAzimuth,
      dPolar: kbOrbitStep.dPolar,
      dZoom: kbOrbitStep.dZoom,
    });
  } else {
    controls.update();
  }

  // Update stereo audio panning gently as user orbits around the room
  if (audioEngine?.playing || audioEngine?.rainPlaying) {
    const az = Math.atan2(camera.position.x, Math.max(0.2, camera.position.z + 0.25));
    audioEngine.updateSpatialCamera(az);
  }

  // 2. Smooth atmosphere, lights, 10/10 Window Sky & Rain-on-Glass
  _applySmoothedAtmosphere(t, dt);

  // 3. Single-Mesh GPU Expression Crossfade (~150ms crisp transition)
  if (state.aliceAnim.crossfade < 1.0 && aliceUniforms) {
    state.aliceAnim.crossfade = state.reducedMotion ? 1.0 : Math.min(1.0, state.aliceAnim.crossfade + dt * 6.8);
    aliceUniforms.uMix.value = state.aliceAnim.crossfade;
    if (state.aliceAnim.crossfade >= 1.0) {
      aliceUniforms.uTexPrev.value = aliceUniforms.uTexCurr.value;
    }
  }

  // 4. 2.5D Alice Cylindrical Y-Axis Billboarding, Breathing & Spring Bounce
  stepAliceMotionAndBreath({
    alicePivotGroup,
    aliceMotionGroup,
    aliceUniforms,
    aliceRimHalo,
    arch,
    camera,
    state,
    kin: getEmotionKinetics(state.expression),
    t,
    dt,
    expDamp,
  });

  // 5. Pre-Allocated Zero-GC Sprite Mug Steam + Emotion Particle Pool
  steamBoost = Math.max(0, steamBoost - dt * 0.45);
  if (gpuSteam) {
    gpuSteam.update?.(dt, t, state.reducedMotion, Boolean(composer?.isBypassingHDR?.()));
    if (gpuSteam.uniforms) {
      gpuSteam.uniforms.uTime.value = state.reducedMotion ? 0 : t;
      gpuSteam.uniforms.uBoost.value = steamBoost;
      gpuSteam.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    }
  }
  emotionPool?.update(t, renderer.getPixelRatio());

  // 6. Live 3D Wall Clock Hands & 3D Overlays
  updateWallClockHands(new Date());
  appHooks.update3DOverlays?.();

  // 7. Flush pending Desktop Auto tier step-down & dynamic DPR resize strictly BEFORE composer.render() (zero black blink!)
  if (pendingTierChange !== null) {
    const nextTier = pendingTierChange;
    pendingTierChange = null;
    composer.setQualityTier(nextTier);
    resizeStudyRoom(survival?.currentDpr, { renderImmediately: false });
    if (survival?.hudVisible) {
      survival.renderTelemetryHud(_collectTelemetryMetrics({ idlePaced: idlePace.throttled, paceReason: idlePace.reason }));
    }
    appHooks.updateEngineControlsUI?.();
  }
  if (pendingDprResize !== null) {
    const nextDpr = pendingDprResize;
    pendingDprResize = null;
    resizeStudyRoom(nextDpr, { renderImmediately: false });
  }

  // 8. Single-MSAA Filmic HDR Composite (or Direct bypassHDR) + 60 FPS Watchdog Tick
  composer.render(scene, camera);
  survival?.tick(frameDeltaMs / 1000, _collectTelemetryMetrics({ idlePaced: idlePace.throttled, paceReason: idlePace.reason }));
}

export function getSceneHandles() {
  return {
    scene,
    camera,
    renderer,
    composer,
    survival,
    controls,
    raycaster,
    interactables,
    alicePivotGroup,
    alicePortraitMat: alicePortraitMatShim,
    alicePrevMat: alicePrevMatShim,
    aliceUniforms,
    windowSkyUniforms: arch?.windowSky?.uniforms || null,
  };
}

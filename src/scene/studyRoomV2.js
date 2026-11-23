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
import { formatClockDisplay, getScheduleItemForDate } from '../character/aliceCatalog.js';
import {
  state,
  appHooks,
  markActiveInteraction,
  portraitCacheManager,
  isPortraitViewport,
  isSideBySideLandscape,
  isCompactLandscape,
  getLandscapeSheetWidthPx,
} from '../character/statePersistence.js';
import { createStarterPortrait } from '../character/portraitPipeline.js';
import { audioEngine } from '../audio/voiceAndLofiAudio.js';
import { MOBILE_VRAM_CACHE_CAPACITY } from '../engine/portraitCacheManager.js';
import { AbyssalFilmicComposer } from '../engine/postProcessing.js';
import { AbyssalSurvivalController, expDamp } from '../engine/watchdog.js';
import { createCurvedPortraitGeometry, createAlice25DMaterial } from '../shaders/alice25DShader.js';
import { createGpuMugSteam, createGpuDustMotes, EmotionParticlePool } from '../shaders/atmosphereShaders.js';
import { buildStudyRoomArchitecture } from './studyRoomArchitecture.js';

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

// 2.5D Single-Mesh Alice Portrait handles
let alicePivotGroup, aliceMotionGroup;
let alicePortraitMesh, aliceUniforms, aliceMat;
let aliceRimHalo;

// Legacy-compatible getter shims for portraitController disposal guards
const alicePortraitMatShim = { get map() { return aliceUniforms?.uTexCurr?.value || null; } };
const alicePrevMatShim = { get map() { return aliceUniforms?.uTexPrev?.value || null; } };

export const MODE_PRESETS = {
  evening: {
    weights: new THREE.Vector3(1, 0, 0),
    rain: 1.0,
    bgHex: 0x100c14,
    fogHex: 0x130e18,
    fogDensity: 0.055,
    ambHex: 0x524568,
    ambInt: 0.56,
    hemiSky: 0x746aa0,
    hemiGround: 0x2e211e,
    hemiInt: 0.54,
    sunHex: 0x8ea8ff,
    sunInt: 0.58,
    winHex: 0x5066b8,
    winInt: 0.72,
    laptopInt: 0.44,
    shaftHex: 0x7a98f5,
    shaftOp: 0.032,
    dustOp: 0.16,
    dustHex: 0xd8e2ff,
    exposure: 1.08,
    bloom: 0.30,
    vignette: 0.13,
    defaultLamp: true,
    defaultFairy: true,
  },
  morning: {
    weights: new THREE.Vector3(0, 1, 0),
    rain: 0.0,
    bgHex: 0xa4cceb,
    fogHex: 0xd8e6f0,
    fogDensity: 0.022,
    ambHex: 0xdce8f8,
    ambInt: 0.90,
    hemiSky: 0xfff8ee,
    hemiGround: 0x8f7762,
    hemiInt: 0.94,
    sunHex: 0xfff0d4,
    sunInt: 2.15,
    winHex: 0xcbe6ff,
    winInt: 1.40,
    laptopInt: 0.16,
    shaftHex: 0xfff0cf,
    shaftOp: 0.072,
    dustOp: 0.36,
    dustHex: 0xfff6dd,
    exposure: 1.02,
    bloom: 0.18,
    vignette: 0.07,
    defaultLamp: false,
    defaultFairy: false,
  },
  weekend: {
    weights: new THREE.Vector3(0, 0, 1),
    rain: 0.0,
    bgHex: 0x3b262d,
    fogHex: 0x4f352f,
    fogDensity: 0.032,
    ambHex: 0xdda27e,
    ambInt: 0.76,
    hemiSky: 0xffd2a4,
    hemiGround: 0x573b2f,
    hemiInt: 0.84,
    sunHex: 0xffb366,
    sunInt: 2.05,
    winHex: 0xffb876,
    winInt: 1.32,
    laptopInt: 0.24,
    shaftHex: 0xffc680,
    shaftOp: 0.095,
    dustOp: 0.58,
    dustHex: 0xffdfa6,
    exposure: 1.06,
    bloom: 0.25,
    vignette: 0.10,
    defaultLamp: true,
    defaultFairy: true,
  },
};

const liveAtm = {
  weights: new THREE.Vector3(1, 0, 0),
  rain: 1.0,
  lampStrength: 1.0,
  fairyStrength: 1.0,
  radioGlow: 0.0,
  exposure: 1.08,
  bloom: 0.30,
  vignette: 0.13,
  bgColor: new THREE.Color(0x100c14),
  fogColor: new THREE.Color(0x130e18),
  fogDensity: 0.055,
  shaftColor: new THREE.Color(0x7a98f5),
  shaftOp: 0.048,
  dustColor: new THREE.Color(0xd8e2ff),
  dustOp: 0.16,
};

const targetAtm = {
  mode: 'evening',
  lampTarget: 1.0,
  fairyTarget: 1.0,
  radioTarget: 0.0,
};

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
const _aliceAmb = new THREE.Color();
const _aliceWin = new THREE.Color();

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

export const KINETICS_PRESETS = Object.freeze({
  rage: Object.freeze({ breathRate: 3.6, breathAmp: 0.016, swayAmp: 0.008, droopY: 0.0, shake: 0.015, haloHex: 0xff4c58, particle: 'sparkle', hop: 0.02 }),
  anger: Object.freeze({ breathRate: 3.6, breathAmp: 0.016, swayAmp: 0.008, droopY: 0.0, shake: 0.009, haloHex: 0xff4c58, particle: 'sparkle', hop: 0.02 }),
  annoyed: Object.freeze({ breathRate: 2.3, breathAmp: 0.011, swayAmp: 0.022, droopY: -0.006, shake: 0.003, haloHex: 0xc278ff, particle: 'sparkle', hop: 0.015 }),
  terror: Object.freeze({ breathRate: 4.0, breathAmp: 0.015, swayAmp: 0.006, droopY: -0.012, shake: 0.017, haloHex: 0x4de0d0, particle: 'sparkle', hop: 0.045 }),
  fear: Object.freeze({ breathRate: 4.0, breathAmp: 0.015, swayAmp: 0.006, droopY: -0.012, shake: 0.010, haloHex: 0x4de0d0, particle: 'sparkle', hop: 0.045 }),
  apprehension: Object.freeze({ breathRate: 4.0, breathAmp: 0.015, swayAmp: 0.006, droopY: -0.012, shake: 0.004, haloHex: 0x4de0d0, particle: 'sparkle', hop: 0.045 }),
  excited: Object.freeze({ breathRate: 2.8, breathAmp: 0.015, swayAmp: 0.020, droopY: 0.012, shake: 0, haloHex: 0xffd266, particle: 'heart', hop: 0.055 }),
  surprised: Object.freeze({ breathRate: 2.8, breathAmp: 0.015, swayAmp: 0.020, droopY: 0.012, shake: 0, haloHex: 0xffd266, particle: 'sparkle', hop: 0.055 }),
  grief: Object.freeze({ breathRate: 1.25, breathAmp: 0.013, swayAmp: 0.007, droopY: -0.026, shake: 0.005, haloHex: 0x6c9ef0, particle: 'sparkle', hop: 0.008 }),
  sad: Object.freeze({ breathRate: 1.25, breathAmp: 0.013, swayAmp: 0.007, droopY: -0.026, shake: 0, haloHex: 0x6c9ef0, particle: 'sparkle', hop: 0.008 }),
  happy: Object.freeze({ breathRate: 2.2, breathAmp: 0.012, swayAmp: 0.028, droopY: 0.006, shake: 0, haloHex: 0xff85a8, particle: 'heart', hop: 0.042 }),
  pensive: Object.freeze({ breathRate: 1.4, breathAmp: 0.009, swayAmp: 0.024, droopY: -0.014, shake: 0, haloHex: 0xb6a4dc, particle: 'sparkle', hop: 0.012 }),
  default: Object.freeze({ breathRate: 2.0, breathAmp: 0.010, swayAmp: 0.015, droopY: 0, shake: 0, haloHex: 0xffc688, particle: 'sparkle', hop: 0.032 }),
});

export const KINETICS_BY_EXPR = Object.freeze({
  rage: KINETICS_PRESETS.rage,
  anger: KINETICS_PRESETS.anger,
  aggressiveness: KINETICS_PRESETS.anger,
  loathing: KINETICS_PRESETS.anger,
  annoyance: KINETICS_PRESETS.annoyed,
  disgust: KINETICS_PRESETS.annoyed,
  contempt: KINETICS_PRESETS.annoyed,
  terror: KINETICS_PRESETS.terror,
  fear: KINETICS_PRESETS.fear,
  apprehension: KINETICS_PRESETS.apprehension,
  ecstasy: KINETICS_PRESETS.excited,
  excited: KINETICS_PRESETS.excited,
  surprise: KINETICS_PRESETS.surprised,
  amazement: KINETICS_PRESETS.surprised,
  awe: KINETICS_PRESETS.surprised,
  grief: KINETICS_PRESETS.grief,
  sadness: KINETICS_PRESETS.sad,
  disappointment: KINETICS_PRESETS.sad,
  remorse: KINETICS_PRESETS.sad,
  love: KINETICS_PRESETS.happy,
  admiration: KINETICS_PRESETS.happy,
  joy: KINETICS_PRESETS.happy,
  happy: KINETICS_PRESETS.happy,
  optimism: KINETICS_PRESETS.happy,
  boredom: KINETICS_PRESETS.pensive,
  distraction: KINETICS_PRESETS.pensive,
  pensiveness: KINETICS_PRESETS.pensive,
  thinking: KINETICS_PRESETS.pensive,
  submission: KINETICS_PRESETS.pensive,
});

export function getEmotionKinetics(exprKey) {
  return KINETICS_BY_EXPR[exprKey || state.expression] || KINETICS_PRESETS.default;
}

function registerInteractable(obj, id) {
  obj.traverse((c) => { if (c.isMesh) c.userData.interactableId = id; });
  interactables.push(obj);
}

export function updateWallClockHands(now = new Date()) {
  if (!arch?.wallClockHourPivot || !arch?.wallClockMinutePivot || !arch?.wallClockSecondPivot) return;
  const secs = now.getSeconds() + (state.reducedMotion ? 0 : now.getMilliseconds() / 1000);
  const mins = now.getMinutes() + secs / 60;
  const hrs = (now.getHours() % 12) + mins / 60;
  arch.wallClockSecondPivot.rotation.z = -(secs / 60) * Math.PI * 2;
  arch.wallClockMinutePivot.rotation.z = -(mins / 60) * Math.PI * 2;
  arch.wallClockHourPivot.rotation.z = -(hrs / 12) * Math.PI * 2;
}

export function updateWallCalendarTexture(now = new Date(), force = false) {
  arch?.liveCalendar?.update?.(now, force);
}

export function syncLayoutOrientationClass() {
  const sideBySide = isSideBySideLandscape();
  const compactLandscape = isCompactLandscape();
  if (document.body && document.body.classList) {
    document.body.classList.toggle('landscape-side', sideBySide);
    document.body.classList.toggle('landscape-mobile', compactLandscape);
    document.body.classList.toggle('sheet-open', Boolean(state.activeSheet));
    document.body.classList.toggle(
      'chat-expanded-open',
      sideBySide && state.activeSheet === 'chat' && Boolean(state.chatExpanded),
    );
  }
  return sideBySide;
}

/**
 * Computes responsive camera pose for portrait mobile (9:16) and universal
 * side-by-side landscape (PC desktop, tablet landscape, and compact mobile landscape).
 */
export function getResponsiveCameraPreset(presetName, sheetOpen = !!state.activeSheet) {
  const mobile = isPortraitViewport();
  const sideBySide = isSideBySideLandscape();

  if (sideBySide) {
    const compact = isCompactLandscape();
    const winW = Math.max(1, window.innerWidth);
    const aspect = winW / Math.max(1, window.innerHeight);
    const sheetRatio = getLandscapeSheetWidthPx() / winW;
    const computeShiftX = (dist, fovDeg, weight = 0.90) => {
      if (!sheetOpen || presetName === 'selfie') return 0;
      const halfH = dist * Math.tan((fovDeg * Math.PI) / 360);
      return sheetRatio * weight * (halfH * aspect);
    };

    if (presetName === 'closeup') {
      const fov = compact ? 42 : 38;
      const zPos = compact ? 1.05 : 0.94;
      const shiftX = computeShiftX(zPos + 0.25, fov, 0.90);
      return {
        pos: new THREE.Vector3(0.03 + shiftX, compact ? 1.34 : 1.35, zPos),
        target: new THREE.Vector3(shiftX, 1.24, -0.25),
        fov,
      };
    }
    if (presetName === 'overview') {
      const shiftX = sheetOpen ? Math.max(0.32, Math.min(0.68, sheetRatio * 1.25)) : 0;
      return {
        pos: new THREE.Vector3((compact ? -1.85 : -1.92) + shiftX * 0.72, 2.02, compact ? 2.38 : 2.28),
        target: new THREE.Vector3(0.15 + shiftX, compact ? 1.08 : 1.05, -0.74),
        fov: 48,
      };
    }
    if (presetName === 'selfie') {
      return {
        pos: new THREE.Vector3(0.10, 1.36, compact ? 0.88 : 0.72),
        target: new THREE.Vector3(0.0, 1.22, -0.25),
        fov: compact ? 46 : 45,
      };
    }
    const fov = compact ? 44 : 42;
    const zPos = compact ? 1.82 : 1.76;
    const shiftX = computeShiftX(zPos + 0.22, fov, 0.88);
    return {
      pos: new THREE.Vector3(0.04 + shiftX, compact ? 1.36 : 1.38, zPos),
      target: new THREE.Vector3(shiftX, compact ? 1.19 : 1.16, -0.22),
      fov,
    };
  }

  const sheetShiftY = (sheetOpen && presetName !== 'selfie') ? (mobile ? -0.34 : -0.14) : 0;
  const sheetBackZ = (sheetOpen && presetName !== 'selfie' && mobile) ? 0.16 : 0;

  if (presetName === 'closeup') {
    return {
      pos: new THREE.Vector3(0.03, mobile ? 1.38 : 1.35, (mobile ? 1.24 : 0.94) + sheetBackZ),
      target: new THREE.Vector3(0.0, (mobile ? 1.22 : 1.24) + sheetShiftY, -0.25),
      fov: mobile ? 50 : 38,
    };
  }
  if (presetName === 'overview') {
    return {
      pos: new THREE.Vector3(mobile ? -1.85 : -1.92, mobile ? 2.15 : 2.02, (mobile ? 2.75 : 2.28) + sheetBackZ),
      target: new THREE.Vector3(0.15, 1.05 + sheetShiftY, -0.75),
      fov: mobile ? 56 : 48,
    };
  }
  if (presetName === 'selfie') {
    return {
      pos: new THREE.Vector3(0.10, 1.36, mobile ? 1.08 : 0.72),
      target: new THREE.Vector3(0.0, 1.22, -0.25),
      fov: mobile ? 50 : 45,
    };
  }
  return {
    pos: new THREE.Vector3(0.04, mobile ? 1.42 : 1.38, (mobile ? 2.18 : 1.76) + sheetBackZ),
    target: new THREE.Vector3(0.0, (mobile ? 1.15 : 1.16) + sheetShiftY, -0.22),
    fov: mobile ? 54 : 42,
  };
}

export function transitionCamera(presetName = state.cameraPreset, immediate = false) {
  markActiveInteraction();
  state.cameraPreset = presetName;
  if (!camera || !controls) return;
  const p = getResponsiveCameraPreset(presetName, !!state.activeSheet);

  if (immediate || state.reducedMotion) {
    camera.position.copy(p.pos);
    controls.target.copy(p.target);
    camera.fov = p.fov;
    camera.updateProjectionMatrix();
    controls.update();
    camAnim.active = false;
  } else {
    camAnim.active = true;
    camAnim.progress = 0;
    camAnim.startPos.copy(camera.position);
    camAnim.endPos.copy(p.pos);
    camAnim.startTarget.copy(controls.target);
    camAnim.endTarget.copy(p.target);
    camAnim.startFov = camera.fov;
    camAnim.endFov = p.fov;
  }

  document.querySelectorAll('.cam-btn').forEach((b) => {
    const active = b.dataset.cam === presetName;
    b.classList.toggle('active', active);
    b.classList.toggle('text-amber-100/80', !active);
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
  if (!renderer) return;
  renderer.shadowMap.needsUpdate = true;
  survival?.markShadowBaked?.();
}

function _applySmoothedAtmosphere(t, blendDt) {
  if (!scene || !arch || !aliceUniforms || !composer) return;
  const m = MODE_PRESETS[targetAtm.mode] || MODE_PRESETS.evening;
  const rate = blendDt >= 1.0 ? 100 : 4.2;
  const rainGoal = _resolveTargetRain(m);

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
  arch.ambientLight.intensity = expDamp(arch.ambientLight.intensity, m.ambInt * (1.0 - dayRain * 0.14), rate, blendDt);
  arch.hemiLight.color.lerp(_tHemiSky.setHex(m.hemiSky), alpha);
  arch.hemiLight.groundColor.lerp(_tHemiGnd.setHex(m.hemiGround), alpha);
  arch.hemiLight.intensity = expDamp(arch.hemiLight.intensity, m.hemiInt * (1.0 - dayRain * 0.18), rate, blendDt);
  arch.sunLight.color.lerp(_tSun.setHex(m.sunHex), alpha);
  arch.sunLight.intensity = expDamp(arch.sunLight.intensity, m.sunInt * rainSunDim, rate, blendDt);
  arch.windowFillLight.color.lerp(_tWin.setHex(m.winHex), alpha);
  arch.windowFillLight.intensity = expDamp(arch.windowFillLight.intensity, m.winInt * rainWinDim, rate, blendDt);
  arch.laptopScreenLight.intensity = expDamp(arch.laptopScreenLight.intensity, m.laptopInt, rate, blendDt);

  // Desk lamp + shade glow (warm spotlight angled inward onto workspace; subtly richer on rainy days)
  const lampScale = liveAtm.weights.x * 1.0 + liveAtm.weights.y * (0.35 + dayRain * 0.28) + liveAtm.weights.z * (0.55 + dayRain * 0.22);
  arch.deskLampSpotLight.intensity = 6.2 * lampScale * liveAtm.lampStrength;
  arch.deskLampBounce.intensity = 1.55 * lampScale * liveAtm.lampStrength;
  arch.deskBulbMat.emissiveIntensity = 0.08 + 3.4 * liveAtm.lampStrength;
  arch.shadeInnerMat.emissiveIntensity = 0.04 + 0.90 * liveAtm.lampStrength;
  arch.deskLampGlowSprite.visible = liveAtm.lampStrength > 0.02;
  arch.deskLampGlowSprite.material.opacity = 0.55 * liveAtm.lampStrength * (0.55 + 0.45 * liveAtm.weights.x + dayRain * 0.22);

  // Fairy lights + twinkle
  const fairyScale = liveAtm.weights.x * 1.0 + liveAtm.weights.y * 0.28 + liveAtm.weights.z * 0.65;
  arch.fairyLightPoint.intensity = 1.22 * fairyScale * liveAtm.fairyStrength;
  arch.fairyBulbs.forEach((b) => {
    const tw = state.reducedMotion ? 1.0 : (0.76 + 0.24 * Math.sin(t * 2.3 + b.phase));
    b.mat.emissiveIntensity = 0.05 + (2.7 * fairyScale * tw) * liveAtm.fairyStrength;
    b.halo.visible = liveAtm.fairyStrength > 0.02;
    b.halo.material.opacity = 0.58 * fairyScale * tw * liveAtm.fairyStrength;
  });

  // Vintage Radio pulsing dial
  const rPulse = state.reducedMotion ? 1.0 : (0.84 + 0.16 * Math.sin(t * 3.1));
  arch.radioDialMat.emissiveIntensity = 0.28 + liveAtm.radioGlow * 1.95 * rPulse;
  arch.radioGlowLight.intensity = liveAtm.radioGlow * 1.28 * rPulse;

  // 10/10 Window Sky + Rain-on-Glass uniforms
  arch.windowSky.uniforms.uTime.value = state.reducedMotion ? 0 : t;
  arch.windowSky.uniforms.uModeWeights.value.copy(liveAtm.weights);
  arch.windowSky.uniforms.uLampStrength.value = liveAtm.lampStrength;
  arch.windowSky.uniforms.uRainStrength.value = liveAtm.rain;

  // Volumetric Sun Shafts + Dust Motes (softened gracefully during overcast rain)
  liveAtm.shaftColor.lerp(_tShaft.setHex(m.shaftHex), alpha);
  liveAtm.shaftOp = expDamp(liveAtm.shaftOp, m.shaftOp * (1.0 - liveAtm.rain * 0.72), rate, blendDt);
  arch.sunShafts.uniforms.uTime.value = state.reducedMotion ? 0 : t;
  arch.sunShafts.uniforms.uColor.value.copy(liveAtm.shaftColor);
  arch.sunShafts.uniforms.uOpacity.value = liveAtm.shaftOp;

  liveAtm.dustColor.lerp(_tDust.setHex(m.dustHex), alpha);
  liveAtm.dustOp = expDamp(liveAtm.dustOp, m.dustOp * (1.0 - dayRain * 0.35), rate, blendDt);
  if (gpuDust) {
    gpuDust.uniforms.uTime.value = state.reducedMotion ? 0 : t;
    gpuDust.uniforms.uColor.value.copy(liveAtm.dustColor);
    gpuDust.uniforms.uOpacity.value = liveAtm.dustOp;
    gpuDust.uniforms.uPixelRatio.value = renderer.getPixelRatio();
  }

  // Single-Mesh 2.5D Alice Positional Environmental Relighting
  const eveW = liveAtm.weights.x;
  const mornW = liveAtm.weights.y;
  const wkW = liveAtm.weights.z;
  const eveDarkFactor = 0.48 + 0.34 * liveAtm.lampStrength + 0.16 * liveAtm.fairyStrength;
  const dayRainTint = 1.0 - dayRain * 0.14;
  _aliceAmb.setRGB(
    (eveW * (0.76 * eveDarkFactor) + mornW * 0.94 + wkW * 0.88) * dayRainTint,
    (eveW * (0.68 * eveDarkFactor) + mornW * 0.95 + wkW * 0.77) * (1.0 - dayRain * 0.10),
    (eveW * (0.70 * eveDarkFactor + (1 - liveAtm.lampStrength) * 0.14) + mornW * 0.98 + wkW * 0.68) * (1.0 - dayRain * 0.04),
  );
  _aliceWin.setRGB(
    eveW * 0.48 + mornW * (0.92 - dayRain * 0.18) + wkW * (1.15 - dayRain * 0.25),
    eveW * 0.62 + mornW * (0.98 - dayRain * 0.12) + wkW * (0.78 - dayRain * 0.12),
    eveW * 1.05 + mornW * 1.08 + wkW * (0.52 + dayRain * 0.22),
  );
  aliceUniforms.uAmbientColor.value.copy(_aliceAmb);
  aliceUniforms.uWindowColor.value.copy(_aliceWin);
  aliceUniforms.uLampStrength.value = liveAtm.lampStrength * (eveW * 1.0 + mornW * (0.25 + dayRain * 0.30) + wkW * (0.50 + dayRain * 0.22));
  aliceUniforms.uFairyStrength.value = liveAtm.fairyStrength * (eveW * 1.0 + mornW * 0.15 + wkW * 0.45);
  aliceUniforms.uWindowStrength.value = (eveW * 0.45 + mornW * 0.85 + wkW * 0.95) * (1.0 - dayRain * 0.20);
  aliceUniforms.uLaptopStrength.value = eveW * 0.72 + mornW * 0.15 + wkW * 0.28;

  if (aliceRimHalo) {
    const haloHex = eveW > 0.5
      ? (liveAtm.lampStrength > 0.5 ? 0xffb86c : liveAtm.fairyStrength > 0.5 ? 0xffd088 : 0x7a96d6)
      : (mornW > 0.5 ? 0xdbeeff : 0xffbd75);
    aliceRimHalo.material.color.setHex(haloHex);
    aliceRimHalo.material.opacity = eveW * (0.14 + 0.10 * liveAtm.lampStrength) + mornW * 0.14 + wkW * 0.22;
  }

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
  targetAtm.mode = state.mode || 'evening';
  targetAtm.lampTarget = state.lampOn ? 1.0 : 0.0;
  targetAtm.fairyTarget = state.fairyOn ? 1.0 : 0.0;
  targetAtm.radioTarget = state.audioPlaying ? 1.0 : 0.0;

  if (immediate) {
    const m = MODE_PRESETS[targetAtm.mode] || MODE_PRESETS.evening;
    liveAtm.weights.copy(m.weights);
    liveAtm.rain = _resolveTargetRain(m);
    liveAtm.lampStrength = targetAtm.lampTarget;
    liveAtm.fairyStrength = targetAtm.fairyTarget;
    liveAtm.radioGlow = targetAtm.radioTarget;
    liveAtm.exposure = m.exposure;
    liveAtm.bloom = m.bloom;
    liveAtm.vignette = m.vignette;
    liveAtm.bgColor.setHex(m.bgHex);
    liveAtm.fogColor.setHex(m.fogHex);
    liveAtm.fogDensity = m.fogDensity;
    liveAtm.shaftColor.setHex(m.shaftHex);
    liveAtm.shaftOp = m.shaftOp;
    liveAtm.dustColor.setHex(m.dustHex);
    liveAtm.dustOp = m.dustOp;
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

  const initialLowRam = Boolean(state.lowRamMode);
  const initialBypassHDR = Boolean(state.bypassHDR || initialLowRam);

  survival = new AbyssalSurvivalController({
    lowRamMode: initialLowRam,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
  });

  // Single hardware MSAA fix: when offscreen 4x MSAA HDR FBO is active, keep outer WebGLRenderer antialias: false!
  renderer = new THREE.WebGLRenderer({
    antialias: initialBypassHDR,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  });
  const bootDpr = survival.recomputeForViewport(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(bootDpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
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
    qualityTier: survival.qualityTier,
    bypassHDR: initialBypassHDR,
    lowRamMode: initialLowRam,
    embeddedDesktopIframe,
  });
  // Sync state if GPU automatically fell back to bypassHDR (WebGL1 / missing HalfFloat RT)
  if (composer.isBypassingHDR()) {
    state.bypassHDR = true;
  }
  if (survival.isMobile) {
    portraitCacheManager.setDefaultCapacity(MOBILE_VRAM_CACHE_CAPACITY, []);
  }
  portraitCacheManager.setLowRamMode(initialLowRam, []);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.minDistance = 0.78;
  controls.maxDistance = 3.55;
  controls.minPolarAngle = Math.PI * 0.22;
  controls.maxPolarAngle = Math.PI * 0.56;
  controls.minAzimuthAngle = -Math.PI * 0.42;
  controls.maxAzimuthAngle = Math.PI * 0.42;
  controls.touches = {
    ONE: THREE.TOUCH.ROTATE,
    TWO: THREE.TOUCH.DOLLY_PAN,
  };
  controls.addEventListener('start', () => {
    camAnim.active = false;
    markActiveInteraction();
  });
  controls.addEventListener('change', markActiveInteraction);

  // Build enclosed 3D PBR room architecture, lights, window sky shader & sculpted props
  arch = buildStudyRoomArchitecture({
    scene,
    registerInteractable,
    formatClockDisplay,
    getScheduleItemForDate,
    clockBrandLabel: 'ALICE • STUDIO',
    mobile: survival.isMobile,
  });

  // Single-Mesh 2.5D Alice Portrait (ZERO Depth Warping!)
  alicePivotGroup = new THREE.Group();
  alicePivotGroup.position.set(0, 0.72 + (state.verticalOffset || 0), -0.25);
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

  // Queue Dynamic DPR resizes so they apply strictly BEFORE composer.render(), never clearing after render!
  survival.onDprChange = (nextDpr) => {
    pendingDprResize = nextDpr;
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
  alicePivotGroup.position.set(0, 0.72 + (state.verticalOffset || 0), -0.25);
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
  targetAtm.mode = state.mode || 'evening';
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
  const btn = document.getElementById('room-toggle-lamp');
  if (btn) {
    btn.classList.toggle('active', state.lampOn);
    btn.setAttribute('aria-pressed', String(state.lampOn));
  }
  const lbl = document.getElementById('room-lamp-state');
  if (lbl) lbl.textContent = state.lampOn ? 'ON' : 'OFF';
}

export function updateFairyVisuals() {
  targetAtm.fairyTarget = state.fairyOn ? 1.0 : 0.0;
  const btn = document.getElementById('room-toggle-fairy');
  if (btn) {
    btn.classList.toggle('active', state.fairyOn);
    btn.setAttribute('aria-pressed', String(state.fairyOn));
  }
  const lbl = document.getElementById('room-fairy-state');
  if (lbl) lbl.textContent = state.fairyOn ? 'ON' : 'OFF';
}

export function setRadioLightVisuals(playing) {
  targetAtm.radioTarget = playing ? 1.0 : 0.0;
}

export function applySceneAtmosphereLighting(mode, { allowAudioUnlock = false } = {}) {
  const m = MODE_PRESETS[mode] || MODE_PRESETS.evening;
  targetAtm.mode = mode || 'evening';
  audioEngine.setAtmosphere(targetAtm.mode, { syncRain: true, allowUnlock: allowAudioUnlock });
  _bakeStaticShadows();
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
  if (survival) {
    const nextDpr = survival.setLowRamMode(next, { width: window.innerWidth, height: window.innerHeight });
    resizeStudyRoom(nextDpr);
  }
  const evicted = portraitCacheManager.setLowRamMode(next, getProtectedPortraitTextures(), lowRamVramSlots);
  markActiveInteraction();
  return { lowRamMode: next, bypassHDR: state.bypassHDR, evicted, capacity: portraitCacheManager.getCapacity() };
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

/**
 * Pure, testable 9:16 Selfie Capture working cleanly in BOTH Filmic HDR (bypassHDR: false)
 * and Fast Direct / Low-RAM (bypassHDR: true) modes without leaving blank pixels or stuck DPR.
 */
export function capture916SelfieFromComposer({
  renderer: r,
  composer: comp,
  scene: sc,
  camera: cam,
  syncDirectOutput = null,
  lowRamMode = false,
  width = (typeof window !== 'undefined' ? window.innerWidth : 1080),
  height = (typeof window !== 'undefined' ? window.innerHeight : 1920),
}) {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const prevDpr = typeof r.getPixelRatio === 'function' ? r.getPixelRatio() : 1.0;
  const safeAreaCap = Math.sqrt(3_200_000 / Math.max(1, w * h));
  const captureDpr = lowRamMode
    ? prevDpr
    : Math.max(prevDpr, Math.min(2.0, 1.75, safeAreaCap));
  const didResize = Math.abs(captureDpr - prevDpr) > 0.05;

  try {
    if (didResize) {
      r.setPixelRatio(captureDpr);
      r.setSize(w, h, false);
      comp.setSize(w * captureDpr, h * captureDpr);
    }
    syncDirectOutput?.();
    comp.render(sc, cam);

    const src = r.domElement;
    const srcW = Math.max(1, src.width || Math.round(w * captureDpr));
    const srcH = Math.max(1, src.height || Math.round(h * captureDpr));
    const targetAspect = 9 / 16;
    const srcAspect = srcW / srcH;

    let cw, ch, cx, cy;
    if (srcAspect > targetAspect) {
      ch = srcH;
      cw = Math.round(ch * targetAspect);
      cx = Math.round((srcW - cw) / 2);
      cy = 0;
    } else {
      cw = srcW;
      ch = Math.round(cw / targetAspect);
      cx = 0;
      cy = Math.round((srcH - ch) / 2);
    }

    const out = document.createElement('canvas');
    out.width = 1080;
    out.height = 1920;
    const ctx = out.getContext('2d');
    ctx.drawImage(src, cx, cy, cw, ch, 0, 0, 1080, 1920);

    const vig = ctx.createRadialGradient(540, 960, 420, 540, 960, 1180);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(12,6,10,0.22)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, 1080, 1920);

    return out.toDataURL('image/png');
  } finally {
    if (didResize) {
      r.setPixelRatio(prevDpr);
      r.setSize(w, h, false);
      comp.setSize(w * prevDpr, h * prevDpr);
    }
  }
}

export function capture916SelfieDataUrl() {
  if (!renderer || !composer || !scene || !camera) return '';
  return capture916SelfieFromComposer({
    renderer,
    composer,
    scene,
    camera,
    syncDirectOutput: _syncDirectOutputShaders,
    lowRamMode: Boolean(state.lowRamMode),
    width: window.innerWidth,
    height: window.innerHeight,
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
    || state.aliceAnim.crossfade < 1.0
    || state.aliceAnim.bounceTime > 0
    || state.aliceAnim.shakeTime > 0
    || (nowMs - state.lastInteractionTime < 2000);

  if (!isActive && state.reducedMotion) {
    if ((nowMs - lastRenderMs) < 250) return;
  }
  const frameDeltaMs = lastRenderMs > 0 ? Math.max(4, nowMs - lastRenderMs) : 16.67;
  lastRenderMs = nowMs;

  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.getElapsedTime();

  // 1. Camera Preset Lerp
  if (camAnim.active) {
    camAnim.progress = Math.min(1, camAnim.progress + dt * 2.5);
    const ease = 1 - Math.pow(1 - camAnim.progress, 3);
    camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
    controls.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, ease);
    camera.fov = THREE.MathUtils.lerp(camAnim.startFov, camAnim.endFov, ease);
    camera.updateProjectionMatrix();
    if (camAnim.progress >= 1) camAnim.active = false;
  }
  controls.update();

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
  if (alicePivotGroup && aliceMotionGroup && aliceUniforms) {
    const dx = camera.position.x - alicePivotGroup.position.x;
    const dz = camera.position.z - alicePivotGroup.position.z;
    const camAngleY = Math.atan2(dx, dz);

    const targetY = (state.trackingMode === 'follow' || state.cameraPreset === 'selfie')
      ? camAngleY + (state.reducedMotion ? 0 : state.pointer.x * 0.045)
      : THREE.MathUtils.clamp(camAngleY * 0.30, -0.34, 0.34) + (state.reducedMotion ? 0 : state.pointer.x * 0.03);

    const diff = Math.atan2(Math.sin(targetY - alicePivotGroup.rotation.y), Math.cos(targetY - alicePivotGroup.rotation.y));
    alicePivotGroup.rotation.y += diff * (state.reducedMotion ? 1 : (1 - Math.exp(-dt * 7.5)));

    const kin = getEmotionKinetics(state.expression);
    if (state.reducedMotion) {
      aliceUniforms.uBreathAmp.value = 0;
      aliceMotionGroup.scale.set(1, 1, 1);
      aliceMotionGroup.position.set(0, 0, 0);
      aliceMotionGroup.rotation.z = 0;
      state.aliceAnim.bounceTime = 0;
      state.aliceAnim.shakeTime = 0;
      state.aliceAnim.glowBoost = 0;
    } else {
      aliceUniforms.uBreathPhase.value = t * kin.breathRate;
      aliceUniforms.uBreathAmp.value = kin.breathAmp;

      let sy = 1.0 + Math.sin(t * kin.breathRate) * (kin.breathAmp * 0.45);
      let sx = 1.0 - Math.sin(t * kin.breathRate) * (kin.breathAmp * 0.16);
      let py = kin.droopY;
      let px = 0.0;
      let rz = Math.sin(t * 0.95) * kin.swayAmp;

      if (state.aliceAnim.bounceTime > 0) {
        state.aliceAnim.bounceTime = Math.max(0, state.aliceAnim.bounceTime - dt * 1.85);
        const env = Math.sin(state.aliceAnim.bounceTime * Math.PI);
        const hop = Math.sin(state.aliceAnim.bounceTime * Math.PI * 2) * env;
        py += Math.max(0, hop) * kin.hop;
        sy += env * 0.028;
        sx += env * 0.015;
        rz += state.aliceAnim.tiltImpulse * env;
      }
      if (state.aliceAnim.shakeTime > 0 || kin.shake >= 0.010) {
        state.aliceAnim.shakeTime = Math.max(0, state.aliceAnim.shakeTime - dt * 1.25);
        const amp = kin.shake * (0.45 + 0.55 * state.aliceAnim.shakeTime);
        px = Math.sin(t * 42.0) * amp;
        rz += Math.cos(t * 36.0) * amp * 1.4;
      }
      aliceMotionGroup.scale.set(sx, sy, 1.0);
      aliceMotionGroup.position.x = expDamp(aliceMotionGroup.position.x, px, 18, dt);
      aliceMotionGroup.position.y = expDamp(aliceMotionGroup.position.y, py, 10, dt);
      aliceMotionGroup.rotation.z = expDamp(aliceMotionGroup.rotation.z, rz, 8, dt);

      if (state.aliceAnim.glowBoost > 0) {
        state.aliceAnim.glowBoost = Math.max(0, state.aliceAnim.glowBoost - dt * 1.25);
        aliceUniforms.uGlowBoost.value = state.aliceAnim.glowBoost;
        aliceRimHalo.scale.setScalar(1.05 + state.aliceAnim.glowBoost * 0.22);
      } else {
        aliceUniforms.uGlowBoost.value = 0;
      }

      if (arch?.pothosFoliage) {
        arch.pothosFoliage.rotation.z = Math.sin(t * 1.15) * 0.028;
        arch.pothosFoliage.rotation.x = Math.cos(t * 0.85) * 0.018;
      }
    }
  }

  // 5. Stateless GPU Mug Steam + Emotion Particle Pool
  steamBoost = Math.max(0, steamBoost - dt * 0.45);
  if (gpuSteam) {
    gpuSteam.uniforms.uTime.value = state.reducedMotion ? 0 : t;
    gpuSteam.uniforms.uBoost.value = steamBoost;
    gpuSteam.uniforms.uPixelRatio.value = renderer.getPixelRatio();
  }
  emotionPool?.update(t, renderer.getPixelRatio());

  // 6. Live 3D Wall Clock Hands & 3D Overlays
  updateWallClockHands(new Date());
  appHooks.update3DOverlays?.();

  // 7. Flush any pending dynamic DPR resize strictly BEFORE rendering so the canvas is never left blank!
  if (pendingDprResize !== null) {
    const nextDpr = pendingDprResize;
    pendingDprResize = null;
    resizeStudyRoom(nextDpr, { renderImmediately: false });
  }

  // 8. Single-MSAA Filmic HDR Composite (or Direct bypassHDR) + 60 FPS Watchdog Tick
  composer.render(scene, camera);
  survival?.tick(frameDeltaMs / 1000, {
    sceneDrawCalls: composer.lastSceneDrawCalls,
    msaaSamples: composer.isBypassingHDR() ? 0 : composer.msaaSamples,
    cacheSize: portraitCacheManager.getVramCount(),
    cacheMax: portraitCacheManager.getCapacity(),
    bypassHDR: composer.isBypassingHDR(),
  });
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

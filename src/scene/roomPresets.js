import * as THREE from 'three';

export const MODE_PRESETS = {
  night: {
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
  daylight: {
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
  golden_hour: {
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
    defaultLamp: false,
    defaultFairy: true,
  },
  blue_hour: {
    // Blended uModeWeights ~(0.62, 0.28, 0.10) — zero new GLSL shader branches in windowSkyShader.js
    weights: new THREE.Vector3(0.62, 0.28, 0.10),
    rain: 0.0,
    bgHex: 0x1a213d,
    fogHex: 0x222b4d,
    fogDensity: 0.042,
    ambHex: 0x6c7eb8,
    ambInt: 0.66,
    hemiSky: 0x8ea6ea,
    hemiGround: 0x3b2f45,
    hemiInt: 0.68,
    sunHex: 0x9ab4ff,
    sunInt: 0.92,
    winHex: 0x7292ef,
    winInt: 1.06,
    laptopInt: 0.36,
    shaftHex: 0x8faeff,
    shaftOp: 0.052,
    dustOp: 0.26,
    dustHex: 0xd4e2ff,
    exposure: 1.06,
    bloom: 0.26,
    vignette: 0.11,
    defaultLamp: true,
    defaultFairy: true,
  },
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

export const EMOTION_KINETICS = KINETICS_BY_EXPR;

export function resolveEmotionKinetics(exprKey, fallbackExpr = 'warm') {
  return KINETICS_BY_EXPR[exprKey || fallbackExpr] || KINETICS_PRESETS.default;
}

/**
 * Pure responsive camera framing for portrait mobile (9:16) and universal
 * side-by-side landscape (compact mobile landscape + desktop).
 * Framed around the companion's desk-tucked anchor (y=0.69, z=-0.17) so head/shoulders
 * keep balanced headroom without exposing the bottom edge.
 */
export function computeResponsiveCameraPreset({
  presetName = 'desk',
  sheetOpen = false,
  mobile = false,
  sideBySide = false,
  compact = false,
  winW = 1280,
  winH = 800,
  sheetWidthPx = 450,
  sheetHeightPx = 0,
} = {}) {
  const safeW = Math.max(1, Number(winW) || 1280);
  const safeH = Math.max(1, Number(winH) || 800);

  if (sideBySide) {
    const aspect = safeW / safeH;
    const sheetRatio = Math.max(0, Number(sheetWidthPx) || 0) / safeW;
    const computeShiftX = (dist, fovDeg, weight = 0.90) => {
      if (!sheetOpen || presetName === 'selfie') return 0;
      const halfH = dist * Math.tan((fovDeg * Math.PI) / 360);
      return sheetRatio * weight * (halfH * aspect);
    };
    const adaptUltrawidePose = (baseFov, baseZ, pivotZ = -0.17) => {
      if (aspect <= 1.85) return { fov: baseFov, zPos: baseZ };
      // Keep horizontal FOV <= ~68 deg on 19.5:9+ phones so off-center Alice keeps natural 1:1 proportions
      const maxHfovRad = (68 * Math.PI) / 180;
      const idealVfovDeg = (2 * Math.atan(Math.tan(maxHfovRad * 0.5) / aspect) * 180) / Math.PI;
      const adjFov = Math.max(33, Math.min(baseFov, idealVfovDeg));
      const baseDist = Math.max(0.2, baseZ - pivotZ);
      const dollyScale = Math.tan((baseFov * Math.PI) / 360) / Math.tan((adjFov * Math.PI) / 360);
      return {
        fov: Number(adjFov.toFixed(2)),
        zPos: Number((pivotZ + baseDist * dollyScale).toFixed(3)),
      };
    };

    if (presetName === 'closeup') {
      const { fov, zPos } = adaptUltrawidePose(compact ? 41 : 37, compact ? 1.08 : 0.96);
      const shiftX = computeShiftX(zPos + 0.17, fov, 0.90);
      return {
        pos: new THREE.Vector3(0.03 + shiftX, compact ? 1.35 : 1.36, zPos),
        target: new THREE.Vector3(shiftX, compact ? 1.24 : 1.25, -0.17),
        fov,
      };
    }
    if (presetName === 'overview') {
      const shiftX = sheetOpen ? Math.max(0.32, Math.min(0.68, sheetRatio * 1.25)) : 0;
      return {
        pos: new THREE.Vector3((compact ? -1.84 : -1.92) + shiftX * 0.72, 1.98, compact ? 2.38 : 2.26),
        target: new THREE.Vector3(0.14 + shiftX, compact ? 1.07 : 1.05, -0.68),
        fov: 47,
      };
    }
    if (presetName === 'selfie') {
      return {
        pos: new THREE.Vector3(0.08, 1.35, compact ? 0.92 : 0.76),
        target: new THREE.Vector3(0.0, 1.21, -0.17),
        fov: compact ? 45 : 44,
      };
    }
    const { fov, zPos } = adaptUltrawidePose(compact ? 44 : 41, compact ? 1.84 : 1.72);
    const shiftX = computeShiftX(zPos + 0.17, fov, 0.88);
    return {
      pos: new THREE.Vector3(0.04 + shiftX, compact ? 1.35 : 1.36, zPos),
      target: new THREE.Vector3(shiftX, compact ? 1.18 : 1.16, -0.17),
      fov,
    };
  }

  let sheetShiftY = 0;
  let sheetBackZ = 0;
  if (sheetOpen && presetName !== 'selfie') {
    const rawH = Number(sheetHeightPx);
    const sheetHeightRatio = (Number.isFinite(rawH) && rawH > 0)
      ? Math.max(0.18, Math.min(0.82, rawH / safeH))
      : (mobile ? 0.48 : 0.36);
    if (mobile) {
      sheetShiftY = -Math.max(0.16, Math.min(0.68, 0.08 + sheetHeightRatio * 0.72));
      sheetBackZ = Number((0.06 + sheetHeightRatio * 0.24).toFixed(3));
    } else {
      sheetShiftY = -Math.max(0.08, Math.min(0.32, 0.05 + sheetHeightRatio * 0.28));
      sheetBackZ = Number((sheetHeightRatio * 0.10).toFixed(3));
    }
  }

  if (presetName === 'closeup') {
    return {
      pos: new THREE.Vector3(0.03, mobile ? 1.37 : 1.36, (mobile ? 1.18 : 0.96) + sheetBackZ),
      target: new THREE.Vector3(0.0, (mobile ? 1.23 : 1.25) + sheetShiftY, -0.17),
      fov: mobile ? 48 : 37,
    };
  }
  if (presetName === 'overview') {
    return {
      pos: new THREE.Vector3(mobile ? -1.84 : -1.92, mobile ? 2.08 : 1.98, (mobile ? 2.68 : 2.26) + sheetBackZ),
      target: new THREE.Vector3(0.14, 1.05 + sheetShiftY, -0.68),
      fov: mobile ? 54 : 47,
    };
  }
  if (presetName === 'selfie') {
    return {
      pos: new THREE.Vector3(0.08, 1.35, mobile ? 1.04 : 0.76),
      target: new THREE.Vector3(0.0, 1.21, -0.17),
      fov: mobile ? 48 : 44,
    };
  }
  return {
    pos: new THREE.Vector3(0.04, mobile ? 1.38 : 1.36, (mobile ? 2.08 : 1.72) + sheetBackZ),
    target: new THREE.Vector3(0.0, (mobile ? 1.15 : 1.16) + sheetShiftY, -0.17),
    fov: mobile ? 52 : 41,
  };
}


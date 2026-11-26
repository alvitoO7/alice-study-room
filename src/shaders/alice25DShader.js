// ============================================================================
// Single-Mesh 2.5D Alice Portrait Shader (ZERO Vertex Depth Warping!)
// - Preserves 100% natural anatomy & pose fidelity across all 148 portraits & 4 outfits
// - Clean cylindrical 2.5D curvature (supports both 3:4 and 1:1 shoulder-locked portraits!)
// - Single-Mesh GPU Expression Crossfade (uTexCurr / uTexPrev / uMix, zero Z-fighting!)
// - Smooth Positional Room Relighting (warm desk lamp left-wrap, window fill, laptop glow)
// - Anatomically masked subtle chest breathing (face/eyes/hair stay 100% crisp)
// ============================================================================
import * as THREE from 'three';

const ALICE_25D_VERT = /* glsl */ `
  uniform float uBreathPhase;
  uniform float uBreathAmp;

  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 pos = position;

    // Gentle anatomically-masked chest/shoulder breath expansion.
    // Face (uv.y > 0.56) and hands stay 100% undistorted!
    float chestMask = smoothstep(0.08, 0.24, uv.y) * smoothstep(0.56, 0.34, uv.y);
    float breath = sin(uBreathPhase) * uBreathAmp;
    pos.x *= 1.0 + breath * 0.42 * chestMask;
    pos.y += breath * 0.012 * chestMask;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const ALICE_25D_FRAG = /* glsl */ `
  precision highp float;

  uniform sampler2D uTexCurr;
  uniform sampler2D uTexPrev;
  uniform float uMix;              // 0.0 = previous expression -> 1.0 = current expression
  uniform vec3 uAmbientColor;      // Overall room atmosphere tint (linear)
  uniform vec3 uLampColor;         // Desk lamp warm directional wrap from left
  uniform vec3 uWindowColor;       // Window cool/golden fill from back-left
  uniform vec3 uLaptopColor;       // Subtle blue laptop screen upward chin fill
  uniform float uLampStrength;
  uniform float uFairyStrength;
  uniform float uWindowStrength;
  uniform float uLaptopStrength;
  uniform float uGlowBoost;
  uniform float uDirectOutput;     // 0.0 = Linear HDR (composer active), 1.0 = Direct ACES+sRGB (bypassHDR)
  uniform float uExposure;

  varying vec2 vUv;

  vec3 acesFilmDirect(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  vec3 linearToSrgbDirect(vec3 c) {
    vec3 lo = c * 12.92;
    vec3 hi = pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) * 1.055 - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), c));
  }

  void main() {
    vec4 curr = texture2D(uTexCurr, vUv);
    vec4 prev = texture2D(uTexPrev, vUv);

    // Smooth single-mesh crossfade with premultiplied-safe alpha blend
    float m = smoothstep(0.0, 1.0, clamp(uMix, 0.0, 1.0));
    float rawAlpha = mix(prev.a, curr.a, m);
    // Soft bottom-edge waist/abdomen feathering so orbiting never reveals a harsh horizontal cut line
    float bottomFeather = smoothstep(0.0, 0.065, vUv.y);
    float alpha = rawAlpha * bottomFeather;
    if (alpha < 0.015) discard;

    vec3 rgb = mix(prev.rgb * prev.a, curr.rgb * curr.a, m) / max(rawAlpha, 0.0001);

    // Three.js CanvasTexture with SRGBColorSpace automatically decodes sRGB->Linear on sample!
    // Apply smooth, clean positional environmental light integration (NO normal warping, NO milky edge halo!)
    float leftBias = smoothstep(0.85, 0.08, vUv.x);      // Stronger on Alice's left side (facing desk lamp & window)
    float rightBias = smoothstep(0.15, 0.92, vUv.x);     // Stronger on Alice's right side (facing fairy lights)
    float upperBias = smoothstep(0.15, 0.85, vUv.y);
    float lowerBias = smoothstep(0.68, 0.14, vUv.y);

    // 1. Base room exposure (matches the real 3D room ambient & atmosphere)
    vec3 lightAccum = uAmbientColor;

    // 2. Warm desk lamp directional wrap from left/lower-left
    lightAccum += uLampColor * (0.28 + 0.56 * leftBias) * (0.55 + 0.45 * lowerBias) * uLampStrength * 0.46;

    // 3. Soft window sky light from left/upper-left
    lightAccum += uWindowColor * (0.35 + 0.65 * leftBias) * (0.45 + 0.55 * upperBias) * uWindowStrength * 0.24;

    // 4. Subtle warm fairy-light bounce from upper-right background
    lightAccum += vec3(1.0, 0.72, 0.36) * rightBias * upperBias * uFairyStrength * 0.12;

    // 5. Gentle laptop screen fill from lower-left desk
    lightAccum += uLaptopColor * leftBias * lowerBias * uLaptopStrength * 0.10;

    // Preserve natural skin & dark-hair contrast cleanly
    vec3 lit = rgb * lightAccum;

    // Subtle celebratory glow lift on expression trigger/poke
    lit *= 1.0 + uGlowBoost * 0.09;

    if (uDirectOutput > 0.5) {
      lit = linearToSrgbDirect(acesFilmDirect(lit * uExposure));
    }

    gl_FragColor = vec4(lit, alpha);
  }
`;

/**
 * Clean cylindrical 2.5D curved portrait geometry (compatible with both 3:4 and 1:1 shoulder-locked portraits).
 */
export function createCurvedPortraitGeometry(aspect, scale, curveDepth, { baseHeight = 0.94, segX = 24, segY = 24 } = {}) {
  const h = baseHeight * scale;
  const w = h * aspect;
  const geo = new THREE.PlaneGeometry(w, h, segX, segY);
  const pos = geo.attributes.position;
  const depthFactor = aspect > 0.9 ? 0.72 : 1.0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const nx = Math.max(-1, Math.min(1, x / (w * 0.5)));
    pos.setXYZ(i, x, y + h * 0.5, -nx * nx * curveDepth * depthFactor);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createAlice25DMaterial(initialTexture) {
  const uniforms = {
    uTexCurr: { value: initialTexture },
    uTexPrev: { value: initialTexture },
    uMix: { value: 1.0 },
    uBreathPhase: { value: 0.0 },
    uBreathAmp: { value: 0.010 },
    uAmbientColor: { value: new THREE.Color(0.80, 0.72, 0.68) },
    uLampColor: { value: new THREE.Color(1.0, 0.74, 0.44) },
    uWindowColor: { value: new THREE.Color(0.56, 0.68, 1.0) },
    uLaptopColor: { value: new THREE.Color(0.58, 0.72, 1.0) },
    uLampStrength: { value: 1.0 },
    uFairyStrength: { value: 1.0 },
    uWindowStrength: { value: 0.5 },
    uLaptopStrength: { value: 0.5 },
    uGlowBoost: { value: 0.0 },
    uDirectOutput: { value: 0.0 },
    uExposure: { value: 1.08 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: ALICE_25D_VERT,
    fragmentShader: ALICE_25D_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    toneMapped: false, // Handled by Abyssal ACES Filmic composer (or uDirectOutput in bypassHDR mode)
  });

  return { material, uniforms };
}

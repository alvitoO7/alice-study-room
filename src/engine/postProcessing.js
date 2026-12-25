// ============================================================================
// Abyssal Filmic HDR Post-Processing Composer (WebGL2 Single-MSAA + Dual-Kawase)
// - Zero external Three.js EffectComposer / Pass dependency (tiny & fast!)
// - Single hardware WebGL2 MSAA on Linear RGBA16F sceneRT (outer renderer uses antialias: false!)
// - 4-level Karis-Clamped Dual-Kawase Bloom pyramid (zero firefly flicker!)
// - ACES Filmic tone mapping + Linear->sRGB + Triangular Interleaved Gradient Noise (IGN)
//   dithering to completely eliminate dark twilight gradient banding
// - Dynamic bypassHDR / lowRamMode toggle: disposes all offscreen HalfFloat FBOs to free VRAM
//   for local WebLLM / LiteRT-LM inference and switches Three.js directly to ACES+sRGB output!
// - Graceful auto-fallback: automatically enables bypassHDR when WebGL2 or HalfFloat RT
//   support is unavailable on older GPUs / Android WebViews!
// ============================================================================
import * as THREE from 'three';

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Karis-weighted bright-pass extraction (eliminates specular sub-pixel shimmer!)
const KARIS_EXTRACT_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uInput;
  uniform vec2 uTexelSize;
  uniform float uThreshold;
  uniform float uKnee;
  varying vec2 vUv;

  float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

  vec3 softThreshold(vec3 c) {
    float br = max(max(c.r, c.g), c.b);
    float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = (soft * soft) / (4.0 * uKnee + 0.0001);
    float contrib = max(soft, br - uThreshold) / max(br, 0.0001);
    return c * contrib;
  }

  void main() {
    vec2 h = uTexelSize * 0.5;
    vec3 a = texture2D(uInput, vUv + vec2(-h.x, -h.y)).rgb;
    vec3 b = texture2D(uInput, vUv + vec2( h.x, -h.y)).rgb;
    vec3 c = texture2D(uInput, vUv + vec2(-h.x,  h.y)).rgb;
    vec3 d = texture2D(uInput, vUv + vec2( h.x,  h.y)).rgb;

    float wa = 1.0 / (1.0 + luma(a));
    float wb = 1.0 / (1.0 + luma(b));
    float wc = 1.0 / (1.0 + luma(c));
    float wd = 1.0 / (1.0 + luma(d));
    vec3 avg = (a * wa + b * wb + c * wc + d * wd) / max(0.0001, wa + wb + wc + wd);

    gl_FragColor = vec4(softThreshold(avg), 1.0);
  }
`;

// 5-tap Dual-Kawase downsample
const KAWASE_DOWN_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uInput;
  uniform vec2 uTexelSize;
  varying vec2 vUv;

  void main() {
    vec2 o = uTexelSize * 0.5;
    vec3 sum = texture2D(uInput, vUv).rgb * 4.0;
    sum += texture2D(uInput, vUv - o).rgb;
    sum += texture2D(uInput, vUv + o).rgb;
    sum += texture2D(uInput, vUv + vec2(o.x, -o.y)).rgb;
    sum += texture2D(uInput, vUv + vec2(-o.x, o.y)).rgb;
    gl_FragColor = vec4(sum * 0.125, 1.0);
  }
`;

// 9-tap Dual-Kawase tent upsample + additive blend with higher mip
const KAWASE_UP_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uInput;
  uniform sampler2D uPrev;
  uniform vec2 uTexelSize;
  uniform float uBlend;
  varying vec2 vUv;

  void main() {
    vec2 o = uTexelSize;
    vec3 sum = vec3(0.0);
    sum += texture2D(uInput, vUv + vec2(-o.x * 2.0, 0.0)).rgb;
    sum += texture2D(uInput, vUv + vec2(-o.x,  o.y)).rgb * 2.0;
    sum += texture2D(uInput, vUv + vec2(0.0,   o.y * 2.0)).rgb;
    sum += texture2D(uInput, vUv + vec2( o.x,  o.y)).rgb * 2.0;
    sum += texture2D(uInput, vUv + vec2( o.x * 2.0, 0.0)).rgb;
    sum += texture2D(uInput, vUv + vec2( o.x, -o.y)).rgb * 2.0;
    sum += texture2D(uInput, vUv + vec2(0.0,  -o.y * 2.0)).rgb;
    sum += texture2D(uInput, vUv + vec2(-o.x, -o.y)).rgb * 2.0;
    vec3 up = sum / 12.0;
    vec3 prev = texture2D(uPrev, vUv).rgb;
    gl_FragColor = vec4(prev + up * uBlend, 1.0);
  }
`;

// Final Filmic ACES Composite + Vignette + Linear->sRGB + Triangular IGN Anti-Banding Dither
const COMPOSITE_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uSceneTex;
  uniform sampler2D uBloomTex;
  uniform float uBloomStrength;
  uniform float uExposure;
  uniform float uVignette;
  varying vec2 vUv;

  vec3 acesFilm(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  vec3 linearToSrgb(vec3 c) {
    vec3 lo = c * 12.92;
    vec3 hi = pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) * 1.055 - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), c));
  }

  float ign(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  void main() {
    vec3 col = texture2D(uSceneTex, vUv).rgb;
    if (uBloomStrength > 0.001) {
      vec3 bloom = texture2D(uBloomTex, vUv).rgb;
      col += bloom * uBloomStrength;
    }

    // Gentle cozy filmic vignette
    vec2 q = vUv - 0.5;
    float vig = 1.0 - dot(q, q) * uVignette * 2.1;
    col *= clamp(vig, 0.72, 1.0);

    // ACES Filmic + Linear->sRGB
    col = acesFilm(col * uExposure);
    col = linearToSrgb(col);

    // Triangular PDF Interleaved Gradient Noise (IGN) eliminates 8-bit twilight banding
    float n1 = ign(gl_FragCoord.xy);
    float n2 = ign(gl_FragCoord.xy + vec2(17.0, 31.0));
    col += (n1 + n2 - 1.0) / 255.0;

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

export class AbyssalFilmicComposer {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {number|object} [optionsOrTier=0] Quality tier (0|1|2) or options object
   * @param {number} [optionsOrTier.qualityTier=0] 0=Karis4, 1=Karis2, 2=Direct ACES
   * @param {boolean} [optionsOrTier.bypassHDR=false] Skip offscreen HDR FBOs & render direct to screen
   * @param {boolean} [optionsOrTier.lowRamMode=false] Local-LLM coexistence mode (implies bypassHDR)
   * @param {number} [optionsOrTier.msaaSamples] Explicit WebGL2 MSAA override (capped by MAX_SAMPLES)
   */
  constructor(renderer, optionsOrTier = 0) {
    const opts = typeof optionsOrTier === 'object' && optionsOrTier !== null
      ? optionsOrTier
      : { qualityTier: Number(optionsOrTier) || 0 };

    this.renderer = renderer;
    this.qualityTier = Math.max(0, Math.min(2, Number(opts.qualityTier) || 0));
    this.lowRamMode = Boolean(opts.lowRamMode);
    this.bloomLevels = this.qualityTier === 0 ? 4 : this.qualityTier === 1 ? 2 : 0;

    const gl = typeof renderer.getContext === 'function' ? renderer.getContext() : null;
    const isWebGL2 = Boolean(renderer.capabilities?.isWebGL2);
    const hasHalfFloatRT = Boolean(
      gl && (isWebGL2
        ? (gl.getExtension?.('EXT_color_buffer_float') || gl.getExtension?.('EXT_color_buffer_half_float'))
        : gl.getExtension?.('EXT_color_buffer_half_float'))
    );

    // Graceful auto-fallback: if WebGL2 or HalfFloat color-buffer RT is unavailable,
    // automatically enable bypassHDR so older Android WebViews/GPUs render cleanly with zero FBO errors.
    this.hdrSupported = isWebGL2 && hasHalfFloatRT;
    this.autoBypassedHDR = !this.hdrSupported;
    this.bypassHDR = Boolean(opts.bypassHDR || this.lowRamMode || this.autoBypassedHDR);

    this.rtType = hasHalfFloatRT ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this._isWebGL2 = isWebGL2;
    this.embeddedDesktopIframe = Boolean(opts.embeddedDesktopIframe);
    this._maxHardwareSamples = (isWebGL2 && gl && typeof gl.getParameter === 'function')
      ? Math.max(0, Number(gl.getParameter(gl.MAX_SAMPLES)) || 0)
      : 0;
    this._msaaOverride = Number.isFinite(opts.msaaSamples) ? Math.max(0, Math.floor(opts.msaaSamples)) : null;
    this.msaaSamples = this._resolveMsaaSamples();

    this._exposure = 1.08;
    this._bloomStrength = this.bloomLevels > 0 ? 0.28 : 0.0;
    this._vignette = 0.11;

    this.fsCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.fsQuadGeo = new THREE.PlaneGeometry(2, 2);

    this.sceneRT = null;
    this.downRTs = [];
    this.upRTs = [];
    this._width = 2;
    this._height = 2;
    this.lastSceneDrawCalls = 0;
    this.lastSceneTriangles = 0;

    this.extractMat = new THREE.ShaderMaterial({
      uniforms: {
        uInput: { value: null },
        uTexelSize: { value: new THREE.Vector2() },
        uThreshold: { value: 0.92 },
        uKnee: { value: 0.38 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: KARIS_EXTRACT_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.downMat = new THREE.ShaderMaterial({
      uniforms: {
        uInput: { value: null },
        uTexelSize: { value: new THREE.Vector2() },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: KAWASE_DOWN_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.upMat = new THREE.ShaderMaterial({
      uniforms: {
        uInput: { value: null },
        uPrev: { value: null },
        uTexelSize: { value: new THREE.Vector2() },
        uBlend: { value: 0.68 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: KAWASE_UP_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        uSceneTex: { value: null },
        uBloomTex: { value: null },
        uBloomStrength: { value: this._bloomStrength },
        uExposure: { value: this._exposure },
        uVignette: { value: this._vignette },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.fsMesh = new THREE.Mesh(this.fsQuadGeo, this.compositeMat);
    this.fsScene = new THREE.Scene();
    this.fsScene.add(this.fsMesh);

    const size = new THREE.Vector2();
    if (typeof renderer.getDrawingBufferSize === 'function') {
      renderer.getDrawingBufferSize(size);
    }
    this._width = Math.max(2, Math.floor(size.x || 2));
    this._height = Math.max(2, Math.floor(size.y || 2));

    this._syncRendererColorPipeline();
    if (!this.bypassHDR) {
      this._allocateRenderTargets();
    }
  }

  _resolveMsaaSamples() {
    if (!this._isWebGL2) return 0;
    const baseDesired = this.qualityTier === 0
      ? (this.embeddedDesktopIframe ? 2 : 4)
      : 2;
    const desired = this._msaaOverride !== null
      ? this._msaaOverride
      : baseDesired;
    return Math.min(desired, this._maxHardwareSamples);
  }

  _syncRendererColorPipeline() {
    if (this.bypassHDR) {
      // Direct-to-screen rendering: let Three.js perform ACES Filmic + sRGB output natively
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = this._exposure;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    } else {
      // Offscreen Linear HDR FBO path: ACES Filmic + sRGB + IGN Dither handled in COMPOSITE_FRAG
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    }
  }

  _makeRT(w, h, withDepth = false, samples = 0) {
    const opts = {
      type: this.rtType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: withDepth,
      stencilBuffer: false,
    };
    if (samples > 0) opts.samples = samples;
    const rt = new THREE.WebGLRenderTarget(Math.max(2, w), Math.max(2, h), opts);
    rt.texture.generateMipmaps = false;
    return rt;
  }

  _disposeRenderTargets() {
    this.sceneRT?.dispose();
    this.sceneRT = null;
    this.downRTs.forEach((r) => r.dispose());
    this.upRTs.forEach((r) => r.dispose());
    this.downRTs = [];
    this.upRTs = [];
  }

  _allocateRenderTargets() {
    this._disposeRenderTargets();
    if (this.bypassHDR) return;

    const w = this._width;
    const h = this._height;
    // Main 3D scene target uses WebGL2 hardware MSAA (outer WebGLRenderer uses antialias: false!)
    this.sceneRT = this._makeRT(w, h, true, this.msaaSamples);

    if (this.bloomLevels > 0) {
      let bw = Math.max(2, w >> 1);
      let bh = Math.max(2, h >> 1);
      for (let i = 0; i < this.bloomLevels; i++) {
        this.downRTs.push(this._makeRT(bw, bh, false, 0));
        this.upRTs.push(this._makeRT(bw, bh, false, 0));
        bw = Math.max(2, bw >> 1);
        bh = Math.max(2, bh >> 1);
      }
    }
  }

  /**
   * Toggle offscreen HDR FBO bypass dynamically (e.g. when loading WebLLM / LiteRT-LM).
   * Disposes all HalfFloat MSAA & bloom RenderTargets immediately to reclaim GPU VRAM.
   * Refuses disabling bypassHDR if GPU lacks WebGL2 + HalfFloat RT support.
   */
  setBypassHDR(enabled) {
    const next = !this.hdrSupported ? true : Boolean(enabled);
    if (this.bypassHDR === next) {
      this._syncRendererColorPipeline();
      return this.bypassHDR;
    }
    this.bypassHDR = next;
    this._syncRendererColorPipeline();
    if (this.bypassHDR) {
      this._disposeRenderTargets();
    } else {
      this._allocateRenderTargets();
    }
    return this.bypassHDR;
  }

  setLowRamMode(enabled) {
    this.lowRamMode = Boolean(enabled);
    return this.setBypassHDR(this.lowRamMode);
  }

  setQualityTier(tier) {
    const nextTier = Math.max(0, Math.min(2, Number(tier) || 0));
    if (nextTier === this.qualityTier) return;
    this.qualityTier = nextTier;
    this.bloomLevels = this.qualityTier === 0 ? 4 : this.qualityTier === 1 ? 2 : 0;
    this.msaaSamples = this._resolveMsaaSamples();
    this.compositeMat.uniforms.uBloomStrength.value = this.bloomLevels > 0 ? this._bloomStrength : 0.0;
    if (!this.bypassHDR) {
      this._allocateRenderTargets();
    }
  }

  isBypassingHDR() {
    return this.bypassHDR;
  }

  getStats() {
    return {
      hdrSupported: this.hdrSupported,
      autoBypassedHDR: this.autoBypassedHDR,
      bypassHDR: this.bypassHDR,
      lowRamMode: this.lowRamMode,
      qualityTier: this.qualityTier,
      bloomLevels: this.bypassHDR ? 0 : this.bloomLevels,
      msaaSamples: this.bypassHDR ? 0 : this.msaaSamples,
      width: this._width,
      height: this._height,
      rtCount: (this.sceneRT ? 1 : 0) + this.downRTs.length + this.upRTs.length,
    };
  }

  setSize(width, height) {
    const w = Math.max(2, Math.floor(width));
    const h = Math.max(2, Math.floor(height));
    const hasExpectedRTs = this.bypassHDR ? !this.sceneRT : Boolean(this.sceneRT);
    if (this._width === w && this._height === h && hasExpectedRTs) {
      return false;
    }
    this._width = w;
    this._height = h;
    if (this.bypassHDR) {
      this._disposeRenderTargets();
      return true;
    }
    this._allocateRenderTargets();
    return true;
  }

  setAtmosphereGrade({ bloomStrength, exposure, vignette }) {
    if (Number.isFinite(bloomStrength)) this._bloomStrength = bloomStrength;
    if (Number.isFinite(exposure)) this._exposure = exposure;
    if (Number.isFinite(vignette)) this._vignette = vignette;

    this.compositeMat.uniforms.uBloomStrength.value = this.bloomLevels > 0 ? this._bloomStrength : 0.0;
    this.compositeMat.uniforms.uExposure.value = this._exposure;
    this.compositeMat.uniforms.uVignette.value = this._vignette;

    if (this.bypassHDR) {
      this.renderer.toneMappingExposure = this._exposure;
    }
  }

  render(scene, camera) {
    const r = this.renderer;

    // Direct-to-screen Low-RAM / WebLLM / Auto-Fallback bypass path (0 offscreen FBOs, 0 extra VRAM!)
    if (this.bypassHDR || !this.sceneRT) {
      r.setRenderTarget(null);
      r.render(scene, camera);
      this.lastSceneDrawCalls = r.info?.render?.calls || 0;
      this.lastSceneTriangles = r.info?.render?.triangles || 0;
      return;
    }

    // 1. Render real 3D Study Room into MSAA Linear HDR RenderTarget
    r.setRenderTarget(this.sceneRT);
    r.clear?.();
    r.render(scene, camera);
    this.lastSceneDrawCalls = r.info?.render?.calls || 0;
    this.lastSceneTriangles = r.info?.render?.triangles || 0;

    // 2. Karis-Clamped Dual-Kawase HDR Bloom Pyramid (automatic WebGL2 MSAA blit resolve on target switch)
    let bloomTex = this.sceneRT.texture;
    if (this.bloomLevels > 0 && this.downRTs.length >= this.bloomLevels) {
      this.extractMat.uniforms.uInput.value = this.sceneRT.texture;
      this.extractMat.uniforms.uTexelSize.value.set(1 / this.sceneRT.width, 1 / this.sceneRT.height);
      this.fsMesh.material = this.extractMat;
      r.setRenderTarget(this.downRTs[0]);
      r.render(this.fsScene, this.fsCamera);

      this.fsMesh.material = this.downMat;
      for (let i = 1; i < this.bloomLevels; i++) {
        const src = this.downRTs[i - 1];
        this.downMat.uniforms.uInput.value = src.texture;
        this.downMat.uniforms.uTexelSize.value.set(1 / src.width, 1 / src.height);
        r.setRenderTarget(this.downRTs[i]);
        r.render(this.fsScene, this.fsCamera);
      }

      this.fsMesh.material = this.upMat;
      let currSrc = this.downRTs[this.bloomLevels - 1];
      for (let i = this.bloomLevels - 2; i >= 0; i--) {
        const dst = this.upRTs[i];
        this.upMat.uniforms.uInput.value = currSrc.texture;
        this.upMat.uniforms.uPrev.value = this.downRTs[i].texture;
        this.upMat.uniforms.uTexelSize.value.set(1 / currSrc.width, 1 / currSrc.height);
        r.setRenderTarget(dst);
        r.render(this.fsScene, this.fsCamera);
        currSrc = dst;
      }
      bloomTex = currSrc.texture;
    }

    // 3. Final ACES Filmic + Linear->sRGB + Triangular IGN Anti-Banding Composite to Screen
    this.compositeMat.uniforms.uSceneTex.value = this.sceneRT.texture;
    this.compositeMat.uniforms.uBloomTex.value = bloomTex;
    this.fsMesh.material = this.compositeMat;
    r.setRenderTarget(null);
    r.render(this.fsScene, this.fsCamera);
  }

  dispose() {
    this._disposeRenderTargets();
    this.fsQuadGeo.dispose();
    this.extractMat.dispose();
    this.downMat.dispose();
    this.upMat.dispose();
    this.compositeMat.dispose();
  }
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
  graphicsQuality = 'auto',
  isMobile = false,
  qualityTier = 2,
  width = (typeof window !== 'undefined' ? window.innerWidth : 1080),
  height = (typeof window !== 'undefined' ? window.innerHeight : 1920),
}) {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const isLiteCap = Boolean(lowRamMode || graphicsQuality === 'lite');
  const rawTier = Number(qualityTier);
  const clampedTier = rawTier === 1 ? 1 : (rawTier === 3 ? (isLiteCap ? 2 : 3) : 2);
  const outW = clampedTier === 1 ? 720 : (clampedTier === 3 ? 1440 : 1080);
  const outH = clampedTier === 1 ? 1280 : (clampedTier === 3 ? 2560 : 1920);

  const prevDpr = typeof r.getPixelRatio === 'function' ? r.getPixelRatio() : 1.0;
  const maxCapturePixels = isMobile ? 3_200_000 : 5_500_000;
  const safeAreaCap = Math.sqrt(maxCapturePixels / Math.max(1, w * h));
  const tierDprCap = clampedTier === 1 ? 1.25 : (clampedTier === 3 ? (isMobile ? 2.0 : 2.5) : 1.75);
  const captureDpr = isLiteCap
    ? Math.min(prevDpr, safeAreaCap)
    : Math.max(prevDpr, Math.min(tierDprCap, safeAreaCap));
  const didResize = Math.abs(captureDpr - prevDpr) > 0.05;
  let out = null;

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

    let cw;
    let ch;
    let cx;
    let cy;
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

    out = document.createElement('canvas');
    out.width = outW;
    out.height = outH;
    const ctx = out.getContext('2d');
    ctx.drawImage(src, cx, cy, cw, ch, 0, 0, outW, outH);

    const vig = ctx.createRadialGradient(
      outW * 0.5,
      outH * 0.5,
      outW * 0.39,
      outW * 0.5,
      outH * 0.5,
      outH * 0.615,
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(12,6,10,0.22)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, outW, outH);

    return out.toDataURL('image/png');
  } finally {
    if (out) {
      out.width = 0;
      out.height = 0;
    }
    if (didResize) {
      r.setPixelRatio(prevDpr);
      r.setSize(w, h, false);
      comp.setSize(w * prevDpr, h * prevDpr);
    }
  }
}


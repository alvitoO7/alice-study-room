// ============================================================================
// Abyssal Closed-Loop Performance, Quality Presets & Survival Controller
// - Intent-based Graphics Quality table ('auto' | 'lite' | 'balanced' | 'ultra')
// - Legacy bypassHDR / lowRamMode -> graphicsQuality migration helper
// - OOM Boot Watchdog (localStorage crash guard -> automatic tier fallback)
// - Desktop & Mobile Pixel-Area Cap (2.2 MP desktop / 1.45 MP mobile / 1.1 MP Lite)
// - Hysteresis Dynamic DPR targeting locked 60 FPS (step-down at 18.5 ms / ~54 FPS)
// - Live Engine Telemetry HUD (Key H / Audio & Graphics setting, OFF by default)
// ============================================================================

export const MAX_RENDER_PIXELS = 2_200_000;
export const MOBILE_MAX_RENDER_PIXELS = 1_450_000; // Lean mobile/Android WebView FBO budget (~half GPU PSS vs 2.2 MP)
export const LOW_RAM_MAX_RENDER_PIXELS = 1_100_000; // Conservative desktop Lite budget during local WebLLM coexistence
export const MOBILE_LITE_MAX_RENDER_PIXELS = 500_000; // 0.50 MP legacy mobile GPU fill-rate cap (e.g. Mali-T830)
export const MOBILE_LITE_MIN_DPR = 0.65;              // Mobile Lite dynamic DPR floor for legacy GPUs
export const STEP_DOWN_FRAME_MS = 18.5; // ~54 FPS threshold to defend locked 60 FPS
export const STEP_UP_FRAME_MS = 12.5;   // Sustained ~80 FPS headroom required before stepping DPR back up
export const DESKTOP_TIER_STEP_DOWN_MS = 20.8; // ~48 FPS sustained threshold for Desktop Auto Tier 0 -> Tier 1
export const IDLE_PACING_AFTER_MS = 5000;
export const IDLE_PACING_INTERVAL_MS = 33.0;

/**
 * Pure idle ambient & battery-cap frame-pacing helper:
 * - Opt-in `capFps30`: constant ~30 FPS cap (active & idle) -> reason 'cap30'
 * - Default (`capFps30: false`): always-on 30 FPS idle pacing after >5s untouched -> reason 'idle30',
 *   with instant 60 FPS wake on any interaction or animation -> reason 'active60'.
 */
export function shouldThrottleIdleFrame({
  capFps30 = false,
  reducedMotion = false,
  isActive = false,
  nowMs = 0,
  lastInteractionTime = 0,
  lastRenderMs = 0,
  idleAfterMs = IDLE_PACING_AFTER_MS,
  idleFrameIntervalMs = IDLE_PACING_INTERVAL_MS,
} = {}) {
  if (capFps30) {
    const skipFrame = lastRenderMs > 0 && (nowMs - lastRenderMs) < idleFrameIntervalMs;
    return { throttled: true, skipFrame, reason: 'cap30' };
  }
  if (isActive) {
    return { throttled: false, skipFrame: false, reason: 'active60' };
  }
  if (reducedMotion) {
    const skipFrame = lastRenderMs > 0 && (nowMs - lastRenderMs) < 250;
    return { throttled: true, skipFrame, reason: 'reduced' };
  }
  if ((nowMs - lastInteractionTime) < idleAfterMs) {
    return { throttled: false, skipFrame: false, reason: 'active60' };
  }
  const skipFrame = lastRenderMs > 0 && (nowMs - lastRenderMs) < idleFrameIntervalMs;
  return { throttled: true, skipFrame, reason: 'idle30' };
}

export const GRAPHICS_QUALITY_PRESETS = Object.freeze({
  auto: Object.freeze({
    id: 'auto',
    label: 'Auto',
    shortDesc: 'Adaptive PC/Phone balance',
    lowRamMode: false,
    hdr: true,
    vramSlotsDesktop: 18,
    vramSlotsMobile: 10,
  }),
  lite: Object.freeze({
    id: 'lite',
    label: 'Lite',
    shortDesc: 'Low-RAM · Direct sRGB · 6-slot LRU',
    lowRamMode: true,
    hdr: false,
    qualityTier: 2,
    pixelBudgetDesktop: LOW_RAM_MAX_RENDER_PIXELS,
    pixelBudgetMobile: MOBILE_LITE_MAX_RENDER_PIXELS,
    maxDprDesktop: 1.25,
    maxDprMobile: 1.0,
    vramSlotsDesktop: 6,
    vramSlotsMobile: 6,
  }),
  balanced: Object.freeze({
    id: 'balanced',
    label: 'Balanced',
    shortDesc: '2× MSAA · 2-level Bloom',
    lowRamMode: false,
    hdr: true,
    qualityTier: 1,
    pixelBudgetDesktop: 1_800_000,
    pixelBudgetMobile: MOBILE_MAX_RENDER_PIXELS,
    maxDprDesktop: 1.5,
    maxDprMobile: 1.45,
    vramSlotsDesktop: 14,
    vramSlotsMobile: 10,
  }),
  ultra: Object.freeze({
    id: 'ultra',
    label: 'Ultra',
    shortDesc: 'Max MSAA · 4-level Bloom · 2.2 MP',
    lowRamMode: false,
    hdr: true,
    qualityTier: 0,
    pixelBudgetDesktop: MAX_RENDER_PIXELS,
    pixelBudgetMobile: MAX_RENDER_PIXELS,
    maxDprDesktop: 1.75,
    maxDprMobile: 1.65,
    vramSlotsDesktop: 18,
    vramSlotsMobile: 18,
  }),
});

export function normalizeGraphicsQuality(val, fallback = 'auto') {
  const key = String(val || '').trim().toLowerCase();
  return GRAPHICS_QUALITY_PRESETS[key] ? key : fallback;
}

/**
 * Cleanly migrates legacy v2.8.x boolean flags (`lowRamMode`, `bypassHDR`) into
 * the unified intent-based `graphicsQuality` preset ('auto' | 'lite' | 'balanced' | 'ultra').
 */
export function migrateLegacyGraphicsFlags({ graphicsQuality, bypassHDR, lowRamMode } = {}) {
  if (GRAPHICS_QUALITY_PRESETS[String(graphicsQuality || '').trim().toLowerCase()]) {
    return String(graphicsQuality).trim().toLowerCase();
  }
  if (lowRamMode === true || bypassHDR === true) {
    return 'lite';
  }
  return 'auto';
}

export function resolveGraphicsQualitySettings(preset = 'auto', {
  isMobile = false,
  hdrSupported = true,
  oomTier = null,
} = {}) {
  const id = normalizeGraphicsQuality(preset, 'auto');
  const spec = GRAPHICS_QUALITY_PRESETS[id];

  if (id === 'auto') {
    const fallbackTier = Number.isFinite(oomTier)
      ? Math.max(isMobile ? 1 : 0, Math.min(2, Number(oomTier)))
      : (isMobile ? 1 : 0);
    const direct = !hdrSupported || fallbackTier === 2;
    return {
      preset: 'auto',
      label: spec.label,
      lowRamMode: false,
      bypassHDR: direct,
      qualityTier: fallbackTier,
      pixelBudget: isMobile ? MOBILE_MAX_RENDER_PIXELS : MAX_RENDER_PIXELS,
      maxDprCap: isMobile ? 1.5 : 1.75,
      vramSlots: isMobile ? spec.vramSlotsMobile : spec.vramSlotsDesktop,
    };
  }

  const bypassHDR = !spec.hdr || !hdrSupported;
  return {
    preset: id,
    label: spec.label,
    lowRamMode: Boolean(spec.lowRamMode),
    bypassHDR,
    qualityTier: spec.qualityTier,
    pixelBudget: isMobile ? spec.pixelBudgetMobile : spec.pixelBudgetDesktop,
    maxDprCap: isMobile ? spec.maxDprMobile : spec.maxDprDesktop,
    vramSlots: isMobile ? spec.vramSlotsMobile : spec.vramSlotsDesktop,
  };
}

export function isMobileRuntime() {
  if (typeof window === 'undefined') return false;
  if (window.AndroidBridge) return true;
  const ua = typeof navigator !== 'undefined' ? (navigator.userAgent || '') : '';
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true;
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const minDim = Math.min(window.innerWidth || 1280, window.innerHeight || 720);
  return Boolean(coarse && minDim <= 900);
}

function _watchdogGet(key) {
  try { return window.localStorage.getItem(key); } catch (_) { return null; }
}
function _watchdogSet(key, val) {
  try { window.localStorage.setItem(key, String(val)); } catch (_) {}
}
function _watchdogRemove(key) {
  try { window.localStorage.removeItem(key); } catch (_) {}
}

export class AbyssalSurvivalController {
  /**
   * @param {object} [options]
   * @param {number} [options.maxRenderPixels] Max offscreen FBO pixel area (2.2 MP desktop / 1.45 MP mobile)
   * @param {number} [options.lowRamMaxRenderPixels=1100000] Max pixel area when lowRamMode is enabled
   * @param {number} [options.maxDprCap] Hard upper DPR cap (1.75 desktop / 1.5 mobile)
   * @param {number} [options.minDpr=0.75] Minimum dynamic DPR floor on large desktop viewports
   * @param {number} [options.mobileMinDpr=1.0] Minimum dynamic DPR floor on compact mobile viewports
   * @param {number} [options.stepDownMs=18.5] EWMA frame-time (ms) above which DPR steps down (~54 FPS)
   * @param {number} [options.stepUpMs=12.5] EWMA frame-time (ms) below which DPR recovers upward (~80 FPS)
   * @param {number} [options.adjustIntervalFrames=90] Frames between dynamic DPR hysteresis evaluations
   * @param {number} [options.stepDownCooldownMs=2000] Minimum cooldown (ms) between DPR step adjustments
   * @param {number} [options.stepUpCooldownMs=6000] Minimum cooldown (ms) after a step-down before recovering DPR upward
   * @param {boolean} [options.lowRamMode=false] Start in conservative local-LLM VRAM/fill-rate mode
   * @param {string} [options.graphicsQuality='auto'] Intent-based graphics preset
   * @param {boolean} [options.mobile] Explicit mobile runtime override (defaults to isMobileRuntime())
   * @param {string} [options.storagePrefix='aliceAbyssalV3'] Namespace prefix for localStorage watchdog keys
   */
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    const prefix = opts.storagePrefix || 'aliceAbyssalV3';
    this._bootKey = `${prefix}BootLock`;
    this._tierKey = `${prefix}QualityTier`;
    this._dprKey = `${prefix}DprScale`;

    const mobileOpt = typeof opts.mobile === 'boolean'
      ? opts.mobile
      : (typeof opts.isMobile === 'boolean' ? opts.isMobile : null);
    this.isMobile = mobileOpt !== null ? mobileOpt : isMobileRuntime();
    const defaultBudget = this.isMobile ? MOBILE_MAX_RENDER_PIXELS : MAX_RENDER_PIXELS;
    this.maxRenderPixels = Math.max(300_000, Number(opts.maxRenderPixels) || defaultBudget);
    this.lowRamMaxRenderPixels = Math.max(300_000, Number(opts.lowRamMaxRenderPixels) || LOW_RAM_MAX_RENDER_PIXELS);
    this.mobileLiteMaxRenderPixels = Math.max(250_000, Number(opts.mobileLiteMaxRenderPixels) || MOBILE_LITE_MAX_RENDER_PIXELS);
    this.maxDprCap = Math.max(1.0, Number(opts.maxDprCap) || (this.isMobile ? 1.5 : 1.75));
    this._defaultMaxDprCap = this.maxDprCap;
    this.desktopMinDpr = Math.max(0.5, Number(opts.minDpr) || 0.75);
    this.mobileMinDpr = Math.max(0.5, Number(opts.mobileMinDpr) || 1.0);
    this.mobileLiteMinDpr = Math.max(0.5, Number(opts.mobileLiteMinDpr) || MOBILE_LITE_MIN_DPR);
    this.stepDownMs = Math.max(12.0, Number(opts.stepDownMs) || STEP_DOWN_FRAME_MS);
    this.stepUpMs = Math.max(8.0, Number(opts.stepUpMs) || STEP_UP_FRAME_MS);
    this.adjustIntervalFrames = Math.max(15, Math.floor(Number(opts.adjustIntervalFrames) || 90));
    this.stepDownCooldownMs = Math.max(0, Number.isFinite(opts.stepDownCooldownMs) ? Number(opts.stepDownCooldownMs) : 2000);
    this.stepUpCooldownMs = Math.max(0, Number.isFinite(opts.stepUpCooldownMs) ? Number(opts.stepUpCooldownMs) : 6000);
    this.lowRamMode = Boolean(opts.lowRamMode);
    this.qualityPreset = normalizeGraphicsQuality(opts.graphicsQuality, this.lowRamMode ? 'lite' : 'auto');

    // Tier 0 (Desktop default): WebGL2 MSAA + 4-level Karis Dual-Kawase HDR Bloom + ACES + IGN Dither
    // Tier 1 (Mobile default):  WebGL2 2x MSAA + 2-level Karis Bloom (~50% lower HDR FBO RAM!) + ACES + IGN Dither
    // Tier 2 (OOM recovery):    WebGL2 2x MSAA + Direct ACES + IGN Dither
    const minTier = this.isMobile ? 1 : 0;
    const savedTierRaw = _watchdogGet(this._tierKey);
    let tier = savedTierRaw !== null ? parseInt(savedTierRaw, 10) : minTier;
    if (!Number.isFinite(tier) || tier < minTier || tier > 2) tier = minTier;

    if (_watchdogGet(this._bootKey) === '1') {
      tier = Math.min(2, tier + 1);
      _watchdogSet(this._tierKey, tier);
    }
    _watchdogSet(this._bootKey, '1');

    this._oomTier = tier;
    this.qualityTier = tier;
    this.bootFrames = 0;
    this.bootCleared = false;
    this.isPaused = false;

    this.maxDpr = 1.0;
    this.minDpr = 1.0;
    this.currentDpr = 1.0;

    const savedScale = parseFloat(_watchdogGet(this._dprKey) || '1');
    this._userScaleRatio = Number.isFinite(savedScale) ? Math.min(1.0, Math.max(0.5, savedScale)) : 1.0;
    this.recomputeForViewport(
      opts.viewportWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280),
      opts.viewportHeight || (typeof window !== 'undefined' ? window.innerHeight : 720),
    );

    this.ewmaMs = 16.67;
    this.displayEwmaMs = 16.67;
    this._frameSpikes = [];
    this.framesSinceAdjust = 0;
    this._slowTierWindows = 0;
    this._elapsedMs = 0;
    this._lastStepDownAtMs = -1e9;
    this._lastStepAtMs = -1e9;
    this.shadowBakes = 0;
    this.hudVisible = false;
    this.lastHudUpdate = 0;
    this._lastMetrics = {
      sceneDrawCalls: 0,
      msaaSamples: 0,
      cacheSize: 0,
      cacheMax: 18,
      generatedCount: 0,
      bypassHDR: false,
      idlePaced: false,
      paceReason: 'active60',
      renderWidth: 0,
      renderHeight: 0,
      gpuTextures: 0,
      gpuGeometries: 0,
    };
    this.onDprChange = null;
    this.onTierChange = null;
  }

  getActivePixelBudget() {
    if (this.lowRamMode) {
      return this.isMobile ? this.mobileLiteMaxRenderPixels : this.lowRamMaxRenderPixels;
    }
    return this.maxRenderPixels;
  }

  applyQualityPreset(preset = 'auto', { hdrSupported = true, width, height } = {}) {
    const resolved = resolveGraphicsQualitySettings(preset, {
      isMobile: this.isMobile,
      hdrSupported,
      oomTier: this._oomTier,
    });
    this.qualityPreset = resolved.preset;
    this.lowRamMode = resolved.lowRamMode;
    this.qualityTier = resolved.qualityTier;
    this._slowTierWindows = 0;
    if (!this.lowRamMode) {
      this.maxRenderPixels = resolved.pixelBudget;
    }
    this.maxDprCap = resolved.maxDprCap;
    const prevDpr = this.currentDpr;
    this.recomputeForViewport(width, height);
    if (Math.abs(this.currentDpr - prevDpr) > 0.02) {
      this.onDprChange?.(this.currentDpr);
    }
    return { ...resolved, dpr: this.currentDpr };
  }

  /**
   * Computes the maximum DPR allowed for a CSS viewport without exceeding the pixel budget.
   * Ensures desktop 1080p/1440p/4K HiDPI monitors never balloon offscreen MSAA FBOs to 6–11 MP.
   */
  getViewportBounds(width, height) {
    const w = Math.max(1, Number(width) || (typeof window !== 'undefined' ? window.innerWidth : 1280));
    const h = Math.max(1, Number(height) || (typeof window !== 'undefined' ? window.innerHeight : 720));
    const cssArea = w * h;
    const pixelBudget = this.getActivePixelBudget();
    const areaCapDpr = Math.sqrt(pixelBudget / cssArea);

    const nativeDpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
    const tierCap = this.lowRamMode
      ? Math.min(this.maxDprCap, this.isMobile ? 1.0 : 1.25)
      : (this.qualityTier === 2 ? Math.min(this.maxDprCap, 1.35) : this.maxDprCap);

    // Mobile Lite permits stepping down to 0.65x DPR on legacy GPUs (e.g. Mali-T830);
    // standard compact mobile stays >= mobileMinDpr (1.0x) unless pixel budget requires lower.
    const baseMin = (this.isMobile && this.lowRamMode)
      ? this.mobileLiteMinDpr
      : (cssArea <= 950_000 ? this.mobileMinDpr : this.desktopMinDpr);
    const effectiveMinDpr = Math.max(0.5, Math.min(baseMin, areaCapDpr, nativeDpr));
    const effectiveMaxDpr = Math.max(effectiveMinDpr, Math.min(nativeDpr, tierCap, areaCapDpr));

    return {
      minDpr: Number(effectiveMinDpr.toFixed(3)),
      maxDpr: Number(effectiveMaxDpr.toFixed(3)),
      areaCapDpr,
      pixelBudget,
    };
  }

  recomputeForViewport(width, height) {
    const bounds = this.getViewportBounds(width, height);
    this.minDpr = bounds.minDpr;
    this.maxDpr = bounds.maxDpr;
    const desired = bounds.maxDpr * this._userScaleRatio;
    this.currentDpr = Number(Math.max(this.minDpr, Math.min(this.maxDpr, desired)).toFixed(2));
    return this.currentDpr;
  }

  clampDprForViewport(dpr, width, height) {
    const bounds = this.getViewportBounds(width, height);
    this.minDpr = bounds.minDpr;
    this.maxDpr = bounds.maxDpr;
    const val = Number.isFinite(dpr) ? dpr : this.currentDpr;
    return Number(Math.max(this.minDpr, Math.min(this.maxDpr, val)).toFixed(2));
  }

  setLowRamMode(enabled, { width, height } = {}) {
    const next = Boolean(enabled);
    if (this.lowRamMode === next) return this.currentDpr;
    this.lowRamMode = next;
    this.qualityPreset = next ? 'lite' : 'auto';
    this._slowTierWindows = 0;
    if (!next) {
      this.maxDprCap = this._defaultMaxDprCap;
    }
    const prevDpr = this.currentDpr;
    this.recomputeForViewport(width, height);
    if (Math.abs(this.currentDpr - prevDpr) > 0.02) {
      this.onDprChange?.(this.currentDpr);
    }
    return this.currentDpr;
  }

  markShadowBaked() {
    this.shadowBakes++;
  }

  setHudVisible(visible, metricsOverride = null) {
    this.hudVisible = Boolean(visible);
    if (metricsOverride && typeof metricsOverride === 'object') {
      this._lastMetrics = { ...this._lastMetrics, ...metricsOverride };
    }
    const hud = typeof document !== 'undefined' ? document.getElementById('telemetry-hud') : null;
    if (hud) {
      hud.classList.toggle('hidden', !this.hudVisible);
    }
    if (this.hudVisible) {
      this.lastHudUpdate = 0;
      this.renderTelemetryHud(this._lastMetrics);
    }
    return this.hudVisible;
  }

  getWorstFrameMs() {
    if (!this._frameSpikes || this._frameSpikes.length === 0) return this.ewmaMs;
    let peak = this.ewmaMs;
    for (let i = 0; i < this._frameSpikes.length; i++) {
      if (this._frameSpikes[i].ms > peak) peak = this._frameSpikes[i].ms;
    }
    return peak;
  }

  renderTelemetryHud(metrics = this._lastMetrics) {
    if (typeof document === 'undefined') return;
    const {
      sceneDrawCalls = 0,
      msaaSamples = 0,
      cacheSize = 0,
      cacheMax = 18,
      generatedCount = 0,
      bypassHDR = false,
      idlePaced = false,
      paceReason = 'active60',
      renderWidth = 0,
      renderHeight = 0,
      gpuTextures = 0,
      gpuGeometries = 0,
    } = metrics || {};
    const measuredMs = idlePaced ? this.displayEwmaMs : this.ewmaMs;
    const fps = Math.round(1000 / Math.max(1, this.displayEwmaMs));
    const worstMs = this.getWorstFrameMs();
    const presetLabel = GRAPHICS_QUALITY_PRESETS[this.qualityPreset]?.label || 'Auto';
    const tierLabels = ['T0 Bloom4', 'T1 Bloom2', 'T2 Direct'];
    const modeTag = bypassHDR
      ? `${presetLabel} · Direct`
      : `${presetLabel} · ${tierLabels[this.qualityTier] || 'T0'}`;
    const resStr = renderWidth > 0 && renderHeight > 0
      ? `${Math.round(renderWidth)}×${Math.round(renderHeight)} (${gpuTextures}t/${gpuGeometries}g)`
      : `0×0 (${gpuTextures}t/${gpuGeometries}g)`;
    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    const paceSuffix = paceReason === 'cap30' ? ' (Cap)' : ' (Idle)';
    setTxt('tele-fps', idlePaced ? `${fps} FPS${paceSuffix}` : `${fps} FPS`);
    setTxt('tele-ms', `${measuredMs.toFixed(1)} ms (max ${Math.round(worstMs)} ms)`);
    setTxt('tele-dpr', `${this.currentDpr.toFixed(2)}× / ${bypassHDR ? 'Direct' : `${msaaSamples}×AA`}`);
    setTxt('tele-draws', `${sceneDrawCalls}`);
    setTxt('tele-res', resStr);
    setTxt('tele-tier', modeTag);
    setTxt('tele-vram', `${cacheSize}/${cacheMax} LRU`);
    setTxt('tele-gen', `${generatedCount} cached`);
  }

  attachLifecycle(canvas, { onPause, onResume, onContextLost, onContextRestored } = {}) {
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        const hidden = document.hidden;
        this.isPaused = hidden;
        if (hidden) onPause?.();
        else onResume?.();
      });
    }

    if (canvas && typeof canvas.addEventListener === 'function') {
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.isPaused = true;
        onContextLost?.();
      }, false);

      canvas.addEventListener('webglcontextrestored', () => {
        this.isPaused = false;
        onContextRestored?.();
      }, false);
    }
  }

  getTelemetry() {
    return {
      fps: Math.round(1000 / Math.max(1, this.displayEwmaMs)),
      ewmaMs: Number(this.ewmaMs.toFixed(1)),
      displayEwmaMs: Number(this.displayEwmaMs.toFixed(1)),
      worstFrameMs: Number(this.getWorstFrameMs().toFixed(1)),
      dpr: this.currentDpr,
      maxDpr: this.maxDpr,
      minDpr: this.minDpr,
      pixelBudget: this.getActivePixelBudget(),
      qualityTier: this.qualityTier,
      qualityPreset: this.qualityPreset,
      lowRamMode: this.lowRamMode,
      idlePaced: Boolean(this._lastMetrics.idlePaced),
      paceReason: this._lastMetrics.paceReason || 'active60',
      hudVisible: this.hudVisible,
      renderWidth: this._lastMetrics.renderWidth || 0,
      renderHeight: this._lastMetrics.renderHeight || 0,
      gpuTextures: this._lastMetrics.gpuTextures || 0,
      gpuGeometries: this._lastMetrics.gpuGeometries || 0,
    };
  }

  tick(dtSeconds, metrics = {}) {
    const m = {
      sceneDrawCalls: metrics.sceneDrawCalls || 0,
      msaaSamples: metrics.msaaSamples || 0,
      cacheSize: metrics.cacheSize || 0,
      cacheMax: metrics.cacheMax || 18,
      generatedCount: metrics.generatedCount || 0,
      bypassHDR: Boolean(metrics.bypassHDR),
      idlePaced: Boolean(metrics.idlePaced),
      paceReason: metrics.paceReason || (metrics.idlePaced ? 'idle30' : 'active60'),
      renderWidth: Number(metrics.renderWidth) || 0,
      renderHeight: Number(metrics.renderHeight) || 0,
      gpuTextures: Number(metrics.gpuTextures) || 0,
      gpuGeometries: Number(metrics.gpuGeometries) || 0,
    };
    this._lastMetrics = m;

    if (!this.bootCleared) {
      this.bootFrames++;
      if (this.bootFrames >= 15) {
        _watchdogRemove(this._bootKey);
        this.bootCleared = true;
      }
    }

    const displayMs = Math.min(250, Math.max(4, dtSeconds * 1000));
    this.displayEwmaMs = this.displayEwmaMs * 0.78 + displayMs * 0.22;

    // Critical watchdog safety: intentional 30 FPS idle/cap pacing must NEVER pollute ewmaMs
    // or trigger false DPR / quality-tier step-downs!
    if (m.idlePaced) {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (this.hudVisible && now - this.lastHudUpdate > 240) {
        this.lastHudUpdate = now;
        this.renderTelemetryHud(m);
      }
      return;
    }

    const ms = Math.min(100, Math.max(4, dtSeconds * 1000));
    this._elapsedMs += ms;
    this.ewmaMs = this.ewmaMs * 0.90 + ms * 0.10;
    this._frameSpikes.push({ atMs: this._elapsedMs, ms });
    while (this._frameSpikes.length > 0 && (this._elapsedMs - this._frameSpikes[0].atMs) > 2000) {
      this._frameSpikes.shift();
    }
    this.framesSinceAdjust++;

    // Closed-loop 60 FPS Dynamic DPR with asymmetric hysteresis + cooldown (prevents ping-pong resizes!)
    if (this.framesSinceAdjust >= this.adjustIntervalFrames) {
      this.framesSinceAdjust = 0;
      const bounds = this.getViewportBounds();
      this.minDpr = bounds.minDpr;
      this.maxDpr = bounds.maxDpr;
      let nextDpr = Math.max(this.minDpr, Math.min(this.maxDpr, this.currentDpr));
      const canStep = (this._elapsedMs - this._lastStepAtMs) >= this.stepDownCooldownMs;
      const tierWindowReady = (this._elapsedMs - this._lastStepAtMs) >= Math.min(this.stepDownCooldownMs, 1500);
      const canRecoverUp = canStep && (this._elapsedMs - this._lastStepDownAtMs) >= this.stepUpCooldownMs;
      let steppedDown = false;

      if (canStep && this.ewmaMs > this.stepDownMs && nextDpr > this.minDpr + 0.04) {
        nextDpr = Math.max(this.minDpr, nextDpr - 0.10);
        steppedDown = true;
      } else if (canRecoverUp && this.ewmaMs < this.stepUpMs && nextDpr < this.maxDpr - 0.04) {
        nextDpr = Math.min(this.maxDpr, nextDpr + 0.06);
      }

      if (Math.abs(nextDpr - this.currentDpr) > 0.05) {
        this.currentDpr = Number(nextDpr.toFixed(2));
        this._lastStepAtMs = this._elapsedMs;
        if (steppedDown) this._lastStepDownAtMs = this._elapsedMs;
        this._userScaleRatio = Math.min(1.0, Math.max(0.5, this.currentDpr / Math.max(0.5, this.maxDpr)));
        _watchdogSet(this._dprKey, this._userScaleRatio.toFixed(2));
        this.onDprChange?.(this.currentDpr);
      }

      // Adaptive Desktop Auto Tier Step-Down (Tier 0 -> Tier 1 Balanced) after 2 sustained < 48 FPS windows
      if (this.qualityPreset === 'auto' && !this.isMobile && this.qualityTier === 0) {
        if (this.ewmaMs > DESKTOP_TIER_STEP_DOWN_MS) {
          if (tierWindowReady) {
            this._slowTierWindows++;
            if (this._slowTierWindows >= 2) {
              this.qualityTier = 1;
              this.maxRenderPixels = Math.min(
                this.maxRenderPixels,
                GRAPHICS_QUALITY_PRESETS.balanced.pixelBudgetDesktop,
              );
              this._slowTierWindows = 0;
              const nextBounds = this.getViewportBounds();
              this.minDpr = nextBounds.minDpr;
              this.maxDpr = nextBounds.maxDpr;
              if (this.currentDpr > this.maxDpr) {
                this.currentDpr = Number(this.maxDpr.toFixed(2));
              }
              this.onTierChange?.(1);
            }
          }
        } else if (this.ewmaMs <= this.stepDownMs) {
          this._slowTierWindows = 0;
        }
      }
    }

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.hudVisible && now - this.lastHudUpdate > 240) {
      this.lastHudUpdate = now;
      this.renderTelemetryHud(m);
    }
  }
}

// Frame-rate independent exponential damping (Abyssal Principle #6)
export function expDamp(current, target, rate, dt) {
  return current + (target - current) * (1 - Math.exp(-dt * rate));
}

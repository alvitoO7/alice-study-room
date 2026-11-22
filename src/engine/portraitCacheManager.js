// ============================================================================
// Bounded LRU GPU Texture Cache for 2.5D Companion Portraits
// - Zero app-layer dependencies (decoupled from prebuilt blobs & UI catalogs)
// - Dynamically resizable VRAM slot budget:
//     * Default: 18 slots (~72 MB VRAM ceiling at 1024x1024 RGBA)
//     * Local-LLM / Low-RAM Mode: 6–8 slots (~24–32 MB VRAM ceiling for WebLLM / LiteRT-LM)
// - Safely calls .dispose() on evicted THREE.Texture instances while skipping
//   currently-bound crossfade textures (protectedTextures = [uTexCurr, uTexPrev])
// - Preserves lightweight WebP thumbnail URLs separately so UI grids/pills stay warm
// - Canonical production outfit keys: 'red' | 'cream' | 'denim' | 'green'
// ============================================================================

export const VRAM_CACHE_CAPACITY = 18;
export const MOBILE_VRAM_CACHE_CAPACITY = 10;
export const LOCAL_LLM_VRAM_CACHE_CAPACITY = 6;
export const MIN_VRAM_CACHE_CAPACITY = 2;
export const PRODUCTION_OUTFIT_KEYS = Object.freeze(['red', 'cream', 'denim', 'green']);

export class PortraitCacheManager {
  /**
   * @param {number|object} [optionsOrCapacity=18] Initial VRAM slot capacity or options object
   * @param {number} [optionsOrCapacity.maxVramSlots=18] Normal-mode LRU GPU texture slot limit
   * @param {number} [optionsOrCapacity.lowRamVramSlots=6] Local-LLM / low-RAM LRU GPU texture slot limit (6–8 recommended)
   * @param {boolean} [optionsOrCapacity.lowRamMode=false] Start directly in low-RAM local-LLM mode
   * @param {function} [optionsOrCapacity.onEvict] Optional callback `(cacheKey, evictedEntry) => void`
   */
  constructor(optionsOrCapacity = VRAM_CACHE_CAPACITY) {
    const opts = typeof optionsOrCapacity === 'object' && optionsOrCapacity !== null
      ? optionsOrCapacity
      : { maxVramSlots: Number(optionsOrCapacity) || VRAM_CACHE_CAPACITY };

    this.defaultVramSlots = Math.max(MIN_VRAM_CACHE_CAPACITY, Math.floor(Number(opts.maxVramSlots) || VRAM_CACHE_CAPACITY));
    this.lowRamVramSlots = Math.max(MIN_VRAM_CACHE_CAPACITY, Math.floor(Number(opts.lowRamVramSlots) || LOCAL_LLM_VRAM_CACHE_CAPACITY));
    this.lowRamMode = Boolean(opts.lowRamMode);
    this.maxVramSlots = this.lowRamMode ? this.lowRamVramSlots : this.defaultVramSlots;
    this.onEvict = typeof opts.onEvict === 'function' ? opts.onEvict : null;

    this.vramMap = new Map();     // cacheKey -> { texture, thumbUrl, aspect, ... }
    this.thumbMap = new Map();    // cacheKey -> thumbUrl (tiny ~2 KB WebP, persists across GPU eviction)
    this.starterMap = new Map();  // `${outfit}::${expr}` -> fallback starter entry
    this.directCutout = null;
  }

  /**
   * Canonical key builder supporting multi-profile production apps (20 profiles x 4 outfits x 37 expressions).
   * Production outfit keys: 'red' | 'cream' | 'denim' | 'green'.
   */
  static buildKey(profileId = 'default', outfitKey = 'red', exprKey = 'warm') {
    return `${profileId}::${outfitKey}::${exprKey}`;
  }

  getCapacity() {
    return this.maxVramSlots;
  }

  getVramCount() {
    return this.vramMap.size;
  }

  getStats() {
    return {
      size: this.vramMap.size,
      capacity: this.maxVramSlots,
      defaultCapacity: this.defaultVramSlots,
      lowRamCapacity: this.lowRamVramSlots,
      lowRamMode: this.lowRamMode,
      thumbCount: this.thumbMap.size,
    };
  }

  setDefaultCapacity(newDefaultCapacity, protectedTextures = []) {
    const clamped = Math.max(MIN_VRAM_CACHE_CAPACITY, Math.floor(Number(newDefaultCapacity) || VRAM_CACHE_CAPACITY));
    this.defaultVramSlots = clamped;
    if (!this.lowRamMode) {
      return this.setCapacity(this.defaultVramSlots, protectedTextures);
    }
    return 0;
  }

  _disposeTexture(tex) {
    if (!tex) return;
    tex.dispose?.();
    const img = tex.image;
    if (img && typeof img.getContext === 'function') {
      try {
        img.width = 0;
        img.height = 0;
      } catch (_) {}
    }
  }

  /**
   * Dynamically resizes LRU VRAM capacity at runtime and immediately evicts & disposes
   * excess GPU textures (e.g. setCapacity(6, room.getActiveTextures()) when loading WebLLM).
   * @param {number} newCapacity
   * @param {Array<THREE.Texture>} [protectedTextures=[]] Currently bound textures to keep resident
   * @returns {number} Number of GPU textures evicted & disposed
   */
  setCapacity(newCapacity, protectedTextures = []) {
    const clamped = Math.max(MIN_VRAM_CACHE_CAPACITY, Math.floor(Number(newCapacity) || this.defaultVramSlots));
    this.maxVramSlots = clamped;
    return this._evictIfNeeded(protectedTextures);
  }

  /**
   * Convenience toggle for local-LLM coexistence (WebLLM / LiteRT-LM):
   * shrinks VRAM cache to lowRamVramSlots (default 6, or optional override 6–8) and immediately
   * disposes excess GPU textures; restores defaultVramSlots (18 desktop / 10 mobile) when disabled.
   * @param {boolean} enabled
   * @param {Array<THREE.Texture>} [protectedTextures=[]]
   * @param {number} [lowRamSlotsOverride] Optional explicit low-RAM slot count (e.g., 6, 7, or 8)
   * @returns {number} Number of GPU textures evicted & disposed
   */
  setLowRamMode(enabled, protectedTextures = [], lowRamSlotsOverride = null) {
    this.lowRamMode = Boolean(enabled);
    if (Number.isFinite(lowRamSlotsOverride)) {
      this.lowRamVramSlots = Math.max(MIN_VRAM_CACHE_CAPACITY, Math.floor(lowRamSlotsOverride));
    }
    const target = this.lowRamMode ? this.lowRamVramSlots : this.defaultVramSlots;
    return this.setCapacity(target, protectedTextures);
  }

  has(key) {
    return this.vramMap.has(key);
  }

  getThumb(key) {
    return this.vramMap.get(key)?.thumbUrl || this.thumbMap.get(key) || null;
  }

  setThumb(key, thumbUrl) {
    if (key && thumbUrl) this.thumbMap.set(key, thumbUrl);
  }

  get(key) {
    if (!this.vramMap.has(key)) return null;
    const entry = this.vramMap.get(key);
    // Refresh LRU recency (Map preserves insertion order; delete + set moves to MRU tail)
    this.vramMap.delete(key);
    this.vramMap.set(key, entry);
    return entry;
  }

  set(key, entry, protectedTextures = []) {
    if (this.vramMap.has(key)) {
      const old = this.vramMap.get(key);
      if (old?.texture && old.texture !== entry?.texture && !protectedTextures.includes(old.texture)) {
        this._disposeTexture(old.texture);
      }
      this.vramMap.delete(key);
    }
    this.vramMap.set(key, entry);
    if (entry?.thumbUrl) this.thumbMap.set(key, entry.thumbUrl);
    this._evictIfNeeded(protectedTextures);
  }

  delete(key, protectedTextures = []) {
    const entry = this.vramMap.get(key);
    if (!entry) return false;
    if (entry.texture && !protectedTextures.includes(entry.texture)) {
      this._disposeTexture(entry.texture);
    }
    this.vramMap.delete(key);
    return true;
  }

  _evictIfNeeded(protectedTextures = []) {
    let evictedCount = 0;
    while (this.vramMap.size > this.maxVramSlots) {
      let evicted = false;
      for (const [k, entry] of this.vramMap.entries()) {
        if (entry?.texture && protectedTextures.includes(entry.texture)) continue;
        this._disposeTexture(entry?.texture);
        this.vramMap.delete(k);
        this.onEvict?.(k, entry);
        evictedCount++;
        evicted = true;
        break;
      }
      if (!evicted) break;
    }
    return evictedCount;
  }

  /**
   * Evicts all non-protected GPU textures (e.g. when switching character profiles)
   * while optionally preserving lightweight thumbnail URLs.
   */
  clear(protectedTextures = [], { clearThumbs = false } = {}) {
    for (const [k, entry] of Array.from(this.vramMap.entries())) {
      if (entry?.texture && protectedTextures.includes(entry.texture)) continue;
      entry?.texture?.dispose?.();
      this.vramMap.delete(k);
      this.onEvict?.(k, entry);
    }
    if (clearThumbs) this.thumbMap.clear();
  }

  disposeAll() {
    for (const entry of this.vramMap.values()) {
      entry?.texture?.dispose?.();
    }
    this.vramMap.clear();
    for (const entry of this.starterMap.values()) {
      entry?.texture?.dispose?.();
    }
    this.starterMap.clear();
    this.directCutout?.texture?.dispose?.();
    this.directCutout = null;
    this.thumbMap.clear();
  }
}

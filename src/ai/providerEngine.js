import { storageGet, storageSet, storageRemove } from '../character/statePersistence.js';

// =========================================================================
// 5. MULTI-PROVIDER AI ENGINE (GEMINI / OPENAI-COMPAT / CLAUDE + NATIVE HTTP)
// =========================================================================
export const GEMINI_KEY_STORAGE = 'alice_gemini_api_key';
export const apiKey = ""; // Provided automatically at runtime by Gemini Canvas
export function hasCanvasFallback() {
  return document.documentElement?.dataset?.canvasFallback === 'true'
    || document.documentElement?.dataset?.canvasOnly === 'true';
}
export function isCanvasOnlyMode() {
  return hasCanvasFallback();
}

export const AI_CONFIG_STORAGE = 'alice_ai_config_v1';
let cachedApiSurface = 'studio'; // 'studio' | 'vertex-express'

export const AI_PROVIDER_META = {
  gemini: {
    label: 'Gemini',
    defaultModel: 'gemini-4-hydrogen',
    defaultImageModel: 'gemini-3.1-flash-lite-image',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    quickModels: ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'],
    keyPlaceholder: 'Paste Gemini API key (AQ... or AIza...)',
  },
  openai: {
    label: 'OpenAI / API',
    defaultModel: 'gpt-4o-mini',
    defaultBaseUrl: 'https://api.openai.com/v1',
    quickModels: ['gpt-4o-mini', 'gpt-4.1-mini', 'google/gemini-3.8-flash', 'llama-3.3-70b-versatile', 'deepseek-chat'],
    keyPlaceholder: 'Paste API key (sk-... / or-... / gsk_... — optional for Ollama)',
  },
  anthropic: {
    label: 'Claude',
    defaultModel: 'claude-sonnet-4-20250514',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    quickModels: ['claude-sonnet-4-20250514', 'claude-3-5-haiku-latest'],
    keyPlaceholder: 'Paste Anthropic API key (sk-ant-...)',
  },
};

export const OPENAI_QUICK_PRESETS = {
  openai: { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  openrouter: { label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'google/gemini-3.8-flash' },
  groq: { label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
  deepseek: { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  ollama: { label: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.2' },
};

export const IMAGE_PROVIDER_TYPES = ['gemini', 'openai', 'off'];

export function createDefaultAiConfig() {
  return {
    provider: 'gemini',
    chatModel: AI_PROVIDER_META.gemini.defaultModel,
    imageProvider: 'gemini', // 'gemini' | 'openai' | 'off'
    imageModel: AI_PROVIDER_META.gemini.defaultImageModel,
    imageBaseUrl: '',
    imageApiKey: '',
    baseUrl: '',
    apiKeys: { gemini: '', openai: '', anthropic: '' },
    temperature: 0.85,
    maxTokens: 600,
    customSystemPrompt: '',
    promptProfile: 'auto', // 'auto' | 'full' | 'compact'
    deepAppraisal: false,  // Optional 2-pass deep affective appraisal (off by default)
  };
}

export let aiConfig = createDefaultAiConfig();

export function loadAiConfig() {
  const defaults = createDefaultAiConfig();
  try {
    const raw = storageGet(AI_CONFIG_STORAGE);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (AI_PROVIDER_META[parsed.provider]) defaults.provider = parsed.provider;
        const storedChatModel = typeof parsed.chatModel === 'string' ? parsed.chatModel.trim().slice(0, 120) : '';
        defaults.chatModel = storedChatModel || AI_PROVIDER_META[defaults.provider].defaultModel;

        if (IMAGE_PROVIDER_TYPES.includes(parsed.imageProvider)) {
          defaults.imageProvider = parsed.imageProvider;
        }
        const storedImgModel = typeof parsed.imageModel === 'string' ? parsed.imageModel.trim().slice(0, 120) : '';
        if (storedImgModel) {
          defaults.imageModel = storedImgModel;
        } else if (defaults.imageProvider === 'openai') {
          defaults.imageModel = 'gpt-image-1';
        }
        if (typeof parsed.imageBaseUrl === 'string') {
          defaults.imageBaseUrl = parsed.imageBaseUrl.trim().slice(0, 260);
        }
        if (typeof parsed.imageApiKey === 'string') {
          defaults.imageApiKey = parsed.imageApiKey.trim();
        }
        if (typeof parsed.baseUrl === 'string') {
          defaults.baseUrl = parsed.baseUrl.trim().slice(0, 260);
        }
        if (parsed.apiKeys && typeof parsed.apiKeys === 'object') {
          for (const p of ['gemini', 'openai', 'anthropic']) {
            if (typeof parsed.apiKeys[p] === 'string') defaults.apiKeys[p] = parsed.apiKeys[p].trim();
          }
        }
        if (Number.isFinite(Number(parsed.temperature))) {
          defaults.temperature = Math.min(1.5, Math.max(0, Number(parsed.temperature)));
        }
        if (Number.isFinite(Number(parsed.maxTokens))) {
          defaults.maxTokens = Math.min(4096, Math.max(128, Math.round(Number(parsed.maxTokens))));
        }
        if (typeof parsed.customSystemPrompt === 'string') {
          defaults.customSystemPrompt = parsed.customSystemPrompt.trim().slice(0, 500);
        }
        if (['auto', 'full', 'compact'].includes(parsed.promptProfile)) {
          defaults.promptProfile = parsed.promptProfile;
        }
        if (typeof parsed.deepAppraisal === 'boolean') {
          defaults.deepAppraisal = parsed.deepAppraisal;
        }
        if (typeof parsed.activeProfileId === 'string') {
          defaults.activeProfileId = parsed.activeProfileId.trim();
        }
      }
    }
  } catch (_) {}

  // Keep legacy GEMINI_KEY_STORAGE synced with aiConfig.apiKeys.gemini
  const legacyGeminiKey = storageGet(GEMINI_KEY_STORAGE).trim();
  if (legacyGeminiKey && !defaults.apiKeys.gemini) {
    defaults.apiKeys.gemini = legacyGeminiKey;
  }
  aiConfig = defaults;
  return aiConfig;
}

export function saveAiConfig(nextCfg = aiConfig) {
  const imgProv = IMAGE_PROVIDER_TYPES.includes(nextCfg?.imageProvider) ? nextCfg.imageProvider : 'gemini';
  aiConfig = {
    ...createDefaultAiConfig(),
    ...nextCfg,
    provider: AI_PROVIDER_META[nextCfg?.provider] ? nextCfg.provider : 'gemini',
    imageProvider: imgProv,
    imageModel: String(nextCfg?.imageModel || (imgProv === 'openai' ? 'gpt-image-1' : AI_PROVIDER_META.gemini.defaultImageModel)).trim().slice(0, 120),
    imageBaseUrl: String(nextCfg?.imageBaseUrl || '').trim().slice(0, 260),
    imageApiKey: String(nextCfg?.imageApiKey || '').trim(),
    baseUrl: String(nextCfg?.baseUrl || '').trim(),
    activeProfileId: String(nextCfg?.activeProfileId || '').trim(),
    promptProfile: ['auto', 'full', 'compact'].includes(nextCfg?.promptProfile) ? nextCfg.promptProfile : 'auto',
    deepAppraisal: Boolean(nextCfg?.deepAppraisal),
    apiKeys: {
      gemini: String(nextCfg?.apiKeys?.gemini || '').trim(),
      openai: String(nextCfg?.apiKeys?.openai || '').trim(),
      anthropic: String(nextCfg?.apiKeys?.anthropic || '').trim(),
    },
  };
  if (aiConfig.apiKeys.gemini) storageSet(GEMINI_KEY_STORAGE, aiConfig.apiKeys.gemini);
  else storageRemove(GEMINI_KEY_STORAGE);
  return storageSet(AI_CONFIG_STORAGE, JSON.stringify(aiConfig));
}

export function resetAiConfig() {
  storageRemove(AI_CONFIG_STORAGE);
  storageRemove(GEMINI_KEY_STORAGE);
  cachedApiSurface = 'studio';
  aiConfig = createDefaultAiConfig();
  return aiConfig;
}

// Saved API Profiles (each profile keeps its own provider, endpoint, model, key & parameters)
export const AI_PROFILES_STORAGE = 'alice_ai_profiles_v1';
export const MAX_AI_PROFILES = 20;
export let aiProfiles = [];

export function sanitizeProfileName(rawName, cfg) {
  const cleaned = String(rawName || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (cleaned) return cleaned;
  const prov = AI_PROVIDER_META[cfg?.provider] ? cfg.provider : 'gemini';
  const meta = AI_PROVIDER_META[prov];
  const shortModel = (cfg?.chatModel || meta.defaultModel).split('/').pop().slice(0, 22);
  return `${meta.label} · ${shortModel}`.slice(0, 40);
}

export function loadAiProfiles() {
  try {
    const raw = storageGet(AI_PROFILES_STORAGE);
    if (!raw) {
      aiProfiles = [];
      return aiProfiles;
    }
    const parsed = JSON.parse(raw);
    const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.items) ? parsed.items : []);
    aiProfiles = arr
      .filter((p) => p && typeof p === 'object' && AI_PROVIDER_META[p.provider])
      .slice(-MAX_AI_PROFILES)
      .map((p, i) => ({
        id: String(p.id || `prof_${Date.now()}_${i}`),
        name: sanitizeProfileName(p.name, p),
        provider: p.provider,
        chatModel: String(p.chatModel || AI_PROVIDER_META[p.provider].defaultModel).trim().slice(0, 120),
        imageProvider: IMAGE_PROVIDER_TYPES.includes(p.imageProvider) ? p.imageProvider : 'gemini',
        imageModel: String(p.imageModel || AI_PROVIDER_META.gemini.defaultImageModel).trim().slice(0, 120),
        imageBaseUrl: String(p.imageBaseUrl || '').trim().slice(0, 260),
        imageApiKey: String(p.imageApiKey || '').trim(),
        baseUrl: String(p.baseUrl || '').trim().slice(0, 260),
        apiKey: String(p.apiKey || '').trim(),
        temperature: Number.isFinite(Number(p.temperature)) ? Math.min(1.5, Math.max(0, Number(p.temperature))) : 0.85,
        maxTokens: Number.isFinite(Number(p.maxTokens)) ? Math.min(4096, Math.max(128, Math.round(Number(p.maxTokens)))) : 600,
        customSystemPrompt: String(p.customSystemPrompt || '').trim().slice(0, 500),
        promptProfile: ['auto', 'full', 'compact'].includes(p.promptProfile) ? p.promptProfile : 'auto',
        deepAppraisal: Boolean(p.deepAppraisal),
        updatedAt: p.updatedAt || new Date().toISOString(),
      }));
    return aiProfiles;
  } catch (_) {
    aiProfiles = [];
    return aiProfiles;
  }
}

export function saveAiProfilesToStorage() {
  return storageSet(
    AI_PROFILES_STORAGE,
    JSON.stringify({
      version: 1,
      items: aiProfiles.slice(-MAX_AI_PROFILES),
    })
  );
}

export function getActiveAiProfile() {
  if (!aiConfig?.activeProfileId) return null;
  return aiProfiles.find((p) => p.id === aiConfig.activeProfileId) || null;
}

export function saveCurrentAsAiProfile(rawName, cfg = aiConfig) {
  const prov = AI_PROVIDER_META[cfg?.provider] ? cfg.provider : 'gemini';
  const meta = AI_PROVIDER_META[prov];
  const name = sanitizeProfileName(rawName, cfg);
  const normName = name.toLowerCase();
  const profileKey = String(cfg?.apiKeys?.[prov] ?? cfg?.apiKey ?? '').trim();
  const imgProv = IMAGE_PROVIDER_TYPES.includes(cfg?.imageProvider) ? cfg.imageProvider : 'gemini';
  const existingIdx = aiProfiles.findIndex((p) => p.name.toLowerCase() === normName);
  const profile = {
    id: existingIdx >= 0 ? aiProfiles[existingIdx].id : `prof_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    provider: prov,
    chatModel: String(cfg?.chatModel || meta.defaultModel).trim().slice(0, 120),
    imageProvider: imgProv,
    imageModel: String(cfg?.imageModel || (imgProv === 'openai' ? 'gpt-image-1' : AI_PROVIDER_META.gemini.defaultImageModel)).trim().slice(0, 120),
    imageBaseUrl: String(cfg?.imageBaseUrl || '').trim().slice(0, 260),
    imageApiKey: String(cfg?.imageApiKey || '').trim(),
    baseUrl: String(cfg?.baseUrl || '').trim().slice(0, 260),
    apiKey: profileKey,
    temperature: Number.isFinite(Number(cfg?.temperature)) ? Math.min(1.5, Math.max(0, Number(cfg.temperature))) : 0.85,
    maxTokens: Number.isFinite(Number(cfg?.maxTokens)) ? Math.min(4096, Math.max(128, Math.round(Number(cfg.maxTokens)))) : 600,
    customSystemPrompt: String(cfg?.customSystemPrompt || '').trim().slice(0, 500),
    promptProfile: ['auto', 'full', 'compact'].includes(cfg?.promptProfile) ? cfg.promptProfile : 'auto',
    deepAppraisal: Boolean(cfg?.deepAppraisal),
    updatedAt: new Date().toISOString(),
  };

  if (existingIdx >= 0) {
    aiProfiles[existingIdx] = profile;
  } else {
    aiProfiles.push(profile);
    if (aiProfiles.length > MAX_AI_PROFILES) {
      aiProfiles = aiProfiles.slice(-MAX_AI_PROFILES);
    }
  }
  saveAiProfilesToStorage();

  // Activate saved profile immediately
  const nextCfg = {
    ...aiConfig,
    ...cfg,
    provider: profile.provider,
    chatModel: profile.chatModel,
    imageProvider: profile.imageProvider,
    imageModel: profile.imageModel,
    imageBaseUrl: profile.imageBaseUrl,
    imageApiKey: profile.imageApiKey,
    baseUrl: profile.baseUrl,
    temperature: profile.temperature,
    maxTokens: profile.maxTokens,
    customSystemPrompt: profile.customSystemPrompt,
    promptProfile: profile.promptProfile,
    deepAppraisal: profile.deepAppraisal,
    activeProfileId: profile.id,
    apiKeys: {
      gemini: aiConfig?.apiKeys?.gemini || '',
      openai: aiConfig?.apiKeys?.openai || '',
      anthropic: aiConfig?.apiKeys?.anthropic || '',
      [profile.provider]: profile.apiKey,
    },
  };
  saveAiConfig(nextCfg);
  return { profile, updated: existingIdx >= 0 };
}

export function applyAiProfileById(id) {
  const profile = aiProfiles.find((p) => p.id === id);
  if (!profile) return null;
  cachedApiSurface = 'studio';
  const nextCfg = {
    ...aiConfig,
    provider: profile.provider,
    chatModel: profile.chatModel,
    imageProvider: IMAGE_PROVIDER_TYPES.includes(profile.imageProvider) ? profile.imageProvider : 'gemini',
    imageModel: profile.imageModel || AI_PROVIDER_META.gemini.defaultImageModel,
    imageBaseUrl: profile.imageBaseUrl || '',
    imageApiKey: profile.imageApiKey || '',
    baseUrl: profile.baseUrl || '',
    temperature: profile.temperature,
    maxTokens: profile.maxTokens,
    customSystemPrompt: profile.customSystemPrompt || '',
    promptProfile: ['auto', 'full', 'compact'].includes(profile.promptProfile) ? profile.promptProfile : 'auto',
    deepAppraisal: Boolean(profile.deepAppraisal),
    activeProfileId: profile.id,
    apiKeys: {
      gemini: aiConfig?.apiKeys?.gemini || '',
      openai: aiConfig?.apiKeys?.openai || '',
      anthropic: aiConfig?.apiKeys?.anthropic || '',
      [profile.provider]: profile.apiKey || '',
    },
  };
  saveAiConfig(nextCfg);
  return profile;
}

export function deleteAiProfileById(id) {
  const before = aiProfiles.length;
  aiProfiles = aiProfiles.filter((p) => p.id !== id);
  if (aiProfiles.length === before) return false;
  saveAiProfilesToStorage();
  if (aiConfig.activeProfileId === id) {
    aiConfig.activeProfileId = '';
    saveAiConfig(aiConfig);
  }
  return true;
}

export function getStoredCustomKey() {
  return (aiConfig?.apiKeys?.gemini || storageGet(GEMINI_KEY_STORAGE) || '').trim();
}

export function getEffectiveGeminiKey() {
  const custom = getStoredCustomKey();
  if (custom) return { key: custom, source: 'custom' };
  const nativeKey = (window.AndroidBridge?.getGeminiApiKey?.() || '').trim();
  if (nativeKey) return { key: nativeKey, source: 'apk' };
  const runtimeKey = (window.ALICE_GEMINI_API_KEY || '').trim();
  if (runtimeKey) return { key: runtimeKey, source: 'runtime' };
  return { key: '', source: 'none' };
}

export function getProviderKeyInfo(provider = aiConfig.provider) {
  if (provider === 'gemini') return getEffectiveGeminiKey();
  const k = (aiConfig?.apiKeys?.[provider] || '').trim();
  return k ? { key: k, source: 'custom' } : { key: '', source: 'none' };
}

/**
 * Returns true when Gemini portrait generation is configured (Canvas runtime,
 * server proxy, custom Gemini key, APK key, or custom Gemini gateway).
 */
export function hasImageGenerationCapability(cfg = aiConfig) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const imgProv = cfg?.imageProvider || 'gemini';
  if (imgProv === 'off') return false;
  if (imgProv === 'openai') {
    const key = String(cfg?.imageApiKey || cfg?.apiKeys?.openai || '').trim();
    const base = String(cfg?.imageBaseUrl || (cfg?.provider === 'openai' ? cfg?.baseUrl : '') || '').trim();
    return Boolean(key || base);
  }
  if (hasCanvasFallback()) return true;
  if (String(cfg?.imageApiKey || '').trim()) return true;
  const { key } = getEffectiveGeminiKey();
  if (key) return true;
  const proxyBase = (window.ALICE_API_PROXY ?? document.documentElement.dataset.apiProxy ?? '').trim();
  if (proxyBase) return true;
  const customGeminiBase = String(cfg?.imageBaseUrl || (cfg?.provider === 'gemini' ? cfg?.baseUrl : '') || '').trim();
  if (customGeminiBase) return true;
  return false;
}

/**
 * Determines whether to use the Compact ~180-token [tag] prompt profile.
 * Auto-activates for small local models (1B-3B or localhost Ollama/LM Studio)
 * unless the user explicitly chooses 'full' or 'compact'.
 */
export function shouldUseCompactPrompt(cfg = aiConfig) {
  if (cfg?.promptProfile === 'compact') return true;
  if (cfg?.promptProfile === 'full') return false;
  const prov = cfg?.provider || 'gemini';
  const model = String(cfg?.chatModel || '').toLowerCase();
  const baseUrl = String(cfg?.baseUrl || '').toLowerCase();
  const isLocalLoopback = prov === 'openai' && /^https?:\/\/(127\.0\.0\.1|localhost|10\.|192\.168\.)/i.test(baseUrl);
  const isSmallParamModel = /(?:^|[-_/:])(?:0\.5|1|1\.5|1\.7|2|3|3\.2|3\.8)b(?:$|[-_/:])|gemma-?[123]b|phi-?3-?mini|qwen2\.5-(?:0\.5|1\.5|3)b|llama3\.2(?:$|:1b|:3b)|tinyllama|smollm/i.test(model);
  return isLocalLoopback || isSmallParamModel;
}

export function resolveGeminiRequest(model, surfaceOverride = null, overrides = {}) {
  const overrideKey = String(overrides?.apiKey || '').trim();
  const overrideBase = String(overrides?.baseUrl || '').trim().replace(/\/+$/, '');
  const eff = overrideKey ? { key: overrideKey, source: 'image-override' } : getEffectiveGeminiKey();
  const key = eff.key;
  const source = eff.source;
  const proxyBase = (window.ALICE_API_PROXY ?? document.documentElement.dataset.apiProxy ?? '').trim();
  const customBase = overrideBase || (aiConfig?.provider === 'gemini' ? (aiConfig.baseUrl || '').trim() : '').replace(/\/+$/, '');

  // Use server proxy when configured and no client-side key/APK bridge or custom base URL is active
  if (proxyBase && !key && !customBase) {
    return {
      url: `${proxyBase.replace(/\/$/, '')}/${encodeURIComponent(model)}`,
      headers: { 'Content-Type': 'application/json' },
      apiKey: '',
      source: 'proxy',
      surface: 'proxy',
    };
  }

  const surface = surfaceOverride || cachedApiSurface;
  if (key || customBase) {
    const defaultRoot = surface === 'vertex-express'
      ? 'https://aiplatform.googleapis.com/v1/publishers/google'
      : 'https://generativelanguage.googleapis.com/v1beta';
    const root = customBase || defaultRoot;
    const url = `${root}/models/${encodeURIComponent(model)}:generateContent`;
    const headers = { 'Content-Type': 'application/json' };
    if (key) headers['x-goog-api-key'] = key;
    return {
      url,
      headers,
      apiKey: key,
      source: customBase && !key ? 'custom-url' : source,
      surface: customBase ? 'custom' : surface,
    };
  }

  // Gemini Canvas runtime fallback (empty key injected by host)
  return {
    url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${apiKey}`,
    headers: { 'Content-Type': 'application/json' },
    apiKey,
    source: 'canvas',
    surface: 'studio',
  };
}

export function resolveGeminiUrl(model) {
  return resolveGeminiRequest(model).url;
}

// Native Android CORS-free JSON HTTP POST bridge (falls back cleanly to browser fetch())
const pendingNativeHttp = new Map();
let nativeHttpSeq = 0;

export function decodeBase64Utf8(b64) {
  if (!b64) return '';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8').decode(bytes) : bin;
}

window.__ALICE_ON_NATIVE_HTTP__ = (reqId, status, retryAfter, bodyB64, errB64) => {
  const pending = pendingNativeHttp.get(reqId);
  if (!pending) return;
  pendingNativeHttp.delete(reqId);
  clearTimeout(pending.timer);
  const errMsg = decodeBase64Utf8(errB64);
  if (errMsg && !status) {
    pending.reject(new Error(errMsg));
    return;
  }
  const text = decodeBase64Utf8(bodyB64);
  pending.resolve({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => (String(name || '').toLowerCase() === 'retry-after' ? (retryAfter || null) : null) },
    text: async () => text,
    json: async () => JSON.parse(text),
  });
};

export async function postJsonTransport(url, headers, payload, { timeoutMs = 15000, preferNative = false } = {}) {
  const useNative = preferNative
    && /^https?:\/\//i.test(url)
    && window.AndroidBridge
    && typeof window.AndroidBridge.httpPostJsonAsync === 'function';

  if (useNative) {
    return new Promise((resolve, reject) => {
      const reqId = `http_${Date.now()}_${++nativeHttpSeq}`;
      const timer = setTimeout(() => {
        if (pendingNativeHttp.has(reqId)) {
          pendingNativeHttp.delete(reqId);
          reject(Object.assign(new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s`), { isTimeout: true }));
        }
      }, timeoutMs + 1500);
      pendingNativeHttp.set(reqId, { resolve, reject, timer });
      try {
        window.AndroidBridge.httpPostJsonAsync(
          reqId,
          url,
          JSON.stringify(headers || {}),
          JSON.stringify(payload),
          timeoutMs
        );
      } catch (e) {
        pendingNativeHttp.delete(reqId);
        clearTimeout(timer);
        reject(e);
      }
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw Object.assign(new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s`), { isTimeout: true });
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function isGeminiThinkingLevelModel(model) {
  const m = String(model || '').trim().toLowerCase();
  if (!m) return false;
  if (/(?:image|tts|embedding|veo|lyria|live)/i.test(m)) return false;
  return /(?:^|\/)gemini-(?:4(?:\.\d+)?|3(?:\.\d+)?)(?:-|$)/.test(m);
}

export function isGemini4ThinkingModel(model) {
  return isGeminiThinkingLevelModel(model);
}

function stripThinkingConfigForModel(targetModel, payload) {
  if (!payload?.generationConfig?.thinkingConfig || isGeminiThinkingLevelModel(targetModel)) {
    return payload;
  }
  const { thinkingConfig: _dropThinking, ...restGenCfg } = payload.generationConfig;
  return { ...payload, generationConfig: restGenCfg };
}

export async function fetchGeminiWithBackoff(model, payload, options = {}) {
  const normalized = typeof options === 'number' ? { maxRetries: options } : options;
  const maxRetries = Math.max(1, normalized.maxRetries ?? 3);
  const timeoutMs = Math.max(1000, normalized.timeoutMs ?? 15000);
  const requestOverrides = normalized.requestOverrides || {};
  let reqInfo = resolveGeminiRequest(model, null, requestOverrides);
  const isCanvasReq = reqInfo.source === 'canvas';
  let triedVertexFallback = false;
  let triedCanvasModelFallback = false;
  let activePayload = payload;
  let triedSchemaFallback = false;
  let triedThinkingFallback = false;

  const canvasFallbackModel = isCanvasReq
    ? (/image/i.test(model)
        ? (model !== 'gemini-2.5-flash-image' ? 'gemini-2.5-flash-image' : null)
        : (model !== 'gemini-3.5-flash-lite' ? 'gemini-3.5-flash-lite' : 'gemini-2.5-flash'))
    : null;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    let retryDelayMs = Math.pow(2, attempt) * 1000;

    try {
      let response = await postJsonTransport(reqInfo.url, reqInfo.headers, activePayload, {
        timeoutMs,
        preferNative: reqInfo.surface === 'custom',
      });
      if (response.ok) return await response.json();

      // Stage 1 (HTTP 400): Strip responseSchema FIRST while preserving thinkingConfig (so reasoning level stays LOW)
      if (
        response.status === 400
        && !triedSchemaFallback
        && activePayload?.generationConfig?.responseSchema
      ) {
        triedSchemaFallback = true;
        const { responseSchema: _omitted, ...restGenCfg } = activePayload.generationConfig;
        activePayload = { ...activePayload, generationConfig: restGenCfg };
        response = await postJsonTransport(reqInfo.url, reqInfo.headers, activePayload, {
          timeoutMs,
          preferNative: reqInfo.surface === 'custom',
        });
        if (response.ok) return await response.json();
      }

      // Stage 2 (HTTP 400): Only strip thinkingConfig on a second 400 retry if still rejected
      if (
        response.status === 400
        && !triedThinkingFallback
        && activePayload?.generationConfig?.thinkingConfig
      ) {
        triedThinkingFallback = true;
        const { thinkingConfig: _omittedThinking, ...restGenCfg } = activePayload.generationConfig;
        activePayload = { ...activePayload, generationConfig: restGenCfg };
        response = await postJsonTransport(reqInfo.url, reqInfo.headers, activePayload, {
          timeoutMs,
          preferNative: reqInfo.surface === 'custom',
        });
        if (response.ok) return await response.json();
      }

      // If Gemini Canvas runtime rejects a model ID (404/403/400) or exhausts rate-limit (429/503), fall back once
      if (
        isCanvasReq
        && canvasFallbackModel
        && !triedCanvasModelFallback
        && (response.status === 404 || response.status === 403 || response.status === 400 || ((response.status === 429 || response.status >= 500) && attempt === maxRetries - 1))
      ) {
        triedCanvasModelFallback = true;
        const altReq = resolveGeminiRequest(canvasFallbackModel, null, requestOverrides);
        const altPayload = stripThinkingConfigForModel(canvasFallbackModel, activePayload);
        const altRes = await postJsonTransport(altReq.url, altReq.headers, altPayload, { timeoutMs });
        if (altRes.ok) return await altRes.json();
      }

      // If an AQ.* key returns 403 on Studio, probe Vertex Express once and cache if it succeeds
      if (
        response.status === 403 &&
        !triedVertexFallback &&
        reqInfo.apiKey.startsWith('AQ.') &&
        reqInfo.surface === 'studio'
      ) {
        triedVertexFallback = true;
        const altReq = resolveGeminiRequest(model, 'vertex-express', requestOverrides);
        const altRes = await postJsonTransport(altReq.url, altReq.headers, activePayload, { timeoutMs });
        if (altRes.ok) {
          cachedApiSurface = 'vertex-express';
          return await altRes.json();
        }
      }

      // Non-429 4xx errors are client/auth errors and must NOT be retried
      if (response.status !== 429 && response.status < 500) {
        const clientErr = new Error(`HTTP ${response.status}`);
        clientErr.status = response.status;
        clientErr.noRetry = true;
        throw clientErr;
      }

      const retryAfter = parseFloat(response.headers?.get?.('Retry-After') || '');
      if (Number.isFinite(retryAfter) && retryAfter > 0) {
        retryDelayMs = Math.min(8000, Math.round(retryAfter * 1000));
      }
      const serverErr = new Error(`HTTP ${response.status}`);
      serverErr.status = response.status;
      throw serverErr;
    } catch (err) {
      if (err?.noRetry) throw err;
      if (attempt === maxRetries - 1) throw err;
    }

    await new Promise((r) => setTimeout(r, retryDelayMs));
  }
  throw new Error('Max retries reached');
}

export function resolveOpenAICompatRequest(cfg = aiConfig) {
  const rawBase = (cfg.baseUrl || AI_PROVIDER_META.openai.defaultBaseUrl).trim().replace(/\/+$/, '');
  const url = /\/chat\/completions$/i.test(rawBase) ? rawBase : `${rawBase}/chat/completions`;
  const apiKey = (cfg.apiKeys?.openai || '').trim();
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  if (/openrouter\.ai/i.test(url)) {
    headers['X-Title'] = "Alice's Study Room";
  }
  return { url, headers, model: (cfg.chatModel || AI_PROVIDER_META.openai.defaultModel).trim() };
}

export function resolveAnthropicRequest(cfg = aiConfig) {
  const rawBase = (cfg.baseUrl || AI_PROVIDER_META.anthropic.defaultBaseUrl).trim().replace(/\/+$/, '');
  const url = /\/messages$/i.test(rawBase) ? rawBase : `${rawBase}/messages`;
  const apiKey = (cfg.apiKeys?.anthropic || '').trim();
  const headers = {
    'Content-Type': 'application/json',
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true',
  };
  if (apiKey) headers['x-api-key'] = apiKey;
  return { url, headers, model: (cfg.chatModel || AI_PROVIDER_META.anthropic.defaultModel).trim() };
}

export async function callActiveChatModel({
  sysPrompt,
  history,
  allowedExprKeys,
  cfg = aiConfig,
  timeoutMs = 20000,
  maxRetries = 2,
  compactMode = false,
}) {
  const provider = cfg.provider || 'gemini';
  const temperature = Number.isFinite(Number(cfg.temperature)) ? Number(cfg.temperature) : 0.85;
  const maxTokens = Number.isFinite(Number(cfg.maxTokens)) ? Math.round(Number(cfg.maxTokens)) : 600;

  if (provider === 'gemini') {
    const model = (cfg.chatModel || AI_PROVIDER_META.gemini.defaultModel).trim();
    const baseMaxTokens = compactMode ? Math.min(maxTokens, 260) : maxTokens;
    const isThinkingModel = isGeminiThinkingLevelModel(model);
    const generationConfig = {
      temperature,
      maxOutputTokens: isThinkingModel ? Math.max(baseMaxTokens, 8192) : baseMaxTokens,
    };
    if (isThinkingModel) {
      generationConfig.thinkingConfig = { thinkingLevel: 'LOW' };
    }
    if (!compactMode) {
      generationConfig.responseMimeType = 'application/json';
      generationConfig.responseSchema = {
        type: 'OBJECT',
        properties: {
          expression: { type: 'STRING', enum: allowedExprKeys },
          reply: { type: 'STRING' },
          new_memories: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
          user_vad: {
            type: 'OBJECT',
            properties: {
              valence: { type: 'NUMBER' },
              arousal: { type: 'NUMBER' },
              control: { type: 'NUMBER' },
              gew_tag: { type: 'STRING' },
            },
          },
        },
        required: ['expression', 'reply'],
      };
    }
    const res = await fetchGeminiWithBackoff(model, {
      contents: history,
      systemInstruction: { parts: [{ text: sysPrompt }] },
      generationConfig,
    }, { maxRetries, timeoutMs });
    const candidate = res?.candidates?.[0];
    const replyParts = candidate?.content?.parts || [];
    const nonThoughtPart = replyParts.find((p) => typeof p?.text === 'string' && p.text.trim() && !p.thought);
    if (nonThoughtPart?.text) return nonThoughtPart.text;
    if (candidate?.finishReason === 'MAX_TOKENS') {
      const maxTokErr = new Error('Gemini output truncated by MAX_TOKENS (thinking token limit)');
      maxTokErr.finishReason = 'MAX_TOKENS';
      throw maxTokErr;
    }
    const fallbackPart = replyParts.find((p) => p?.text);
    return fallbackPart?.text || '';
  }

  if (provider === 'openai') {
    const req = resolveOpenAICompatRequest(cfg);
    const messages = [
      { role: 'system', content: sysPrompt },
      ...history.map((m) => ({
        role: m.role === 'model' ? 'assistant' : 'user',
        content: m.parts?.[0]?.text || '',
      })),
    ];
    const basePayload = {
      model: req.model,
      messages,
      temperature,
      max_tokens: compactMode ? Math.min(maxTokens, 260) : maxTokens,
    };
    if (!compactMode) {
      basePayload.response_format = { type: 'json_object' };
    }

    let response = await postJsonTransport(req.url, req.headers, basePayload, { timeoutMs, preferNative: true });
    // Some custom/local/proxy OpenAI-compatible APIs reject response_format; retry once without it on 400/422
    if ((response.status === 400 || response.status === 422) && !compactMode) {
      const fallbackPayload = { model: req.model, messages, temperature, max_tokens: maxTokens };
      response = await postJsonTransport(req.url, req.headers, fallbackPayload, { timeoutMs, preferNative: true });
    }
    if (!response.ok) {
      const errText = (await response.text?.().catch(() => '')) || '';
      const err = new Error(`HTTP ${response.status}${errText ? `: ${errText.slice(0, 120)}` : ''}`);
      err.status = response.status;
      throw err;
    }
    const extractOpenAiContent = (payload) => {
      const c = payload?.choices?.[0]?.message?.content;
      if (Array.isArray(c)) {
        return c.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('');
      }
      return String(c || '');
    };
    let text = extractOpenAiContent(await response.json());
    // If a third-party proxy accepted response_format=json_object with HTTP 200 but returned empty text, retry once without it
    if (!text.trim() && !compactMode) {
      const fallbackPayload = { model: req.model, messages, temperature, max_tokens: maxTokens };
      const retryResp = await postJsonTransport(req.url, req.headers, fallbackPayload, { timeoutMs, preferNative: true });
      if (retryResp.ok) {
        text = extractOpenAiContent(await retryResp.json());
      }
    }
    return text;
  }

  if (provider === 'anthropic') {
    const req = resolveAnthropicRequest(cfg);
    const messages = history.map((m) => ({
      role: m.role === 'model' ? 'assistant' : 'user',
      content: m.parts?.[0]?.text || '',
    }));
    const payload = {
      model: req.model,
      system: sysPrompt,
      messages,
      temperature: Math.min(1.0, temperature),
      max_tokens: compactMode ? Math.min(maxTokens, 260) : maxTokens,
    };
    const response = await postJsonTransport(req.url, req.headers, payload, { timeoutMs, preferNative: true });
    if (!response.ok) {
      const errText = (await response.text?.().catch(() => '')) || '';
      const err = new Error(`HTTP ${response.status}${errText ? `: ${errText.slice(0, 120)}` : ''}`);
      err.status = response.status;
      throw err;
    }
    const data = await response.json();
    const textBlock = (data?.content || []).find((b) => b?.type === 'text');
    return String(textBlock?.text || '');
  }

  throw new Error(`Unsupported provider: ${provider}`);
}

/**
 * Optional 2-Pass Deep Appraisal helper (only invoked when aiConfig.deepAppraisal === true
 * and compactMode === false). Returns refined { valence, arousal, control, gew_tag } or null.
 */
export async function callDeepAppraisalModel({ userText, cfg = aiConfig, timeoutMs = 8000 }) {
  try {
    const raw = await callActiveChatModel({
      sysPrompt: 'Analyze the emotional subtext (including sarcasm/irony) of the user message. Return ONLY valid JSON: {"valence":-1..1,"arousal":-1..1,"control":-1..1,"gew_tag":"one_word"}.',
      history: [{ role: 'user', parts: [{ text: String(userText || '') }] }],
      allowedExprKeys: ['warm'],
      cfg: { ...cfg, temperature: 0.1, maxTokens: 120 },
      timeoutMs,
      maxRetries: 1,
      compactMode: true,
    });
    const m = String(raw || '').match(/\{[\s\S]*\}/);
    if (!m) return null;
    const obj = JSON.parse(m[0]);
    if (!obj || typeof obj !== 'object') return null;
    if (!Number.isFinite(Number(obj.valence))) return null;
    return {
      valence: Number(obj.valence),
      arousal: Number(obj.arousal ?? 0),
      control: Number(obj.control ?? 0),
      gew_tag: String(obj.gew_tag || 'neutral').slice(0, 32),
    };
  } catch (_) {
    return null;
  }
}

export function resetCachedApiSurface() {
  cachedApiSurface = 'studio';
}

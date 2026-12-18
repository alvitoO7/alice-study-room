// Decoupled Multi-Provider Portrait Image Generator (Gemini / OpenAI / OpenRouter / Off)

import {
  AI_PROVIDER_META,
  aiConfig,
  hasCanvasFallback,
  getEffectiveGeminiKey,
  fetchGeminiWithBackoff,
  resolveOpenAICompatRequest,
  resolveAnthropicRequest,
  hasImageGenerationCapability,
  isGeminiThinkingLevelModel,
} from './providerEngine.js';

export { hasImageGenerationCapability };

export const IMAGE_QUICK_MODELS = {
  gemini: ['gemini-3.1-flash-lite-image', 'gemini-3.1-flash-image', 'gemini-3-pro-image'],
  openai: ['gpt-image-1', 'dall-e-3', 'google/gemini-3.1-flash-lite-image', 'black-forest-labs/flux-1-schnell'],
};

async function fetchImageUrlAsDataUrl(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch generated image (${res.status})`);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function isOpenRouterChatImageTarget(baseUrl, model) {
  const b = String(baseUrl || '').toLowerCase();
  const m = String(model || '').toLowerCase();
  return b.includes('openrouter.ai') || /^google\/.*image|^openai\/gpt-5-image/i.test(m);
}

async function generateViaGemini({ promptText, refObj, cfg }) {
  const parts = [];
  if (refObj?.base64) {
    parts.push({ inlineData: { mimeType: refObj.mimeType || 'image/jpeg', data: refObj.base64 } });
  }
  parts.push({ text: promptText });

  const payload = {
    contents: [{ parts }],
    generationConfig: {
      responseModalities: ['TEXT', 'IMAGE'],
      imageConfig: { aspectRatio: '1:1' },
    },
  };
  const primaryModel = (cfg?.imageModel || AI_PROVIDER_META.gemini.defaultImageModel).trim();
  const requestOverrides = {
    apiKey: cfg?.imageApiKey || '',
    baseUrl: cfg?.imageBaseUrl || (cfg?.provider === 'gemini' ? cfg?.baseUrl : '') || '',
  };

  const candidates = [primaryModel, 'gemini-2.5-flash-image', 'gemini-2.0-flash-preview-image-generation']
    .filter((m, idx, arr) => m && arr.indexOf(m) === idx);

  let lastErr = null;
  for (let i = 0; i < candidates.length; i++) {
    try {
      const data = await fetchGeminiWithBackoff(candidates[i], payload, {
        maxRetries: i === 0 ? 3 : 1,
        timeoutMs: 32000,
        requestOverrides,
      });
      const resParts = data?.candidates?.[0]?.content?.parts || [];
      const imgPart = resParts.find((p) => p.inlineData?.data);
      if (imgPart?.inlineData?.data) {
        return `data:${imgPart.inlineData.mimeType || 'image/png'};base64,${imgPart.inlineData.data}`;
      }
      throw new Error('No image data returned from Gemini');
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || '');
      const isModelFallbackable = /\b(400|404)\b/.test(msg) || /No image data/i.test(msg);
      if (!isModelFallbackable || i === candidates.length - 1) throw err;
    }
  }
  throw lastErr || new Error('Gemini image generation failed');
}

async function generateViaOpenAICompat({ promptText, refObj, cfg }) {
  const rawBase = String(
    cfg?.imageBaseUrl || (cfg?.provider === 'openai' ? cfg?.baseUrl : '') || 'https://api.openai.com/v1'
  ).trim().replace(/\/+$/, '');
  const apiKey = String(cfg?.imageApiKey || cfg?.apiKeys?.openai || '').trim();
  const model = (cfg?.imageModel || 'gpt-image-1').trim();
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  if (isOpenRouterChatImageTarget(rawBase, model)) {
    const content = [];
    if (refObj?.dataUrl) {
      content.push({ type: 'image_url', image_url: { url: refObj.dataUrl } });
    }
    content.push({ type: 'text', text: promptText });
    const res = await fetch(`${rawBase}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        modalities: ['image', 'text'],
        messages: [{ role: 'user', content }],
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Image API ${res.status}: ${errText.slice(0, 140)}`);
    }
    const data = await res.json();
    const msg = data?.choices?.[0]?.message;
    const imgUrl = msg?.images?.[0]?.image_url?.url
      || msg?.images?.[0]?.url
      || (Array.isArray(msg?.content) ? msg.content.find((p) => p?.type === 'image_url')?.image_url?.url : null);
    if (!imgUrl) throw new Error('No image returned from multimodal endpoint');
    return imgUrl.startsWith('data:') ? imgUrl : fetchImageUrlAsDataUrl(imgUrl);
  }

  // Standard OpenAI-compatible /images/generations
  let body = { model, prompt: promptText, size: '1024x1024', n: 1, response_format: 'b64_json' };
  let res = await fetch(`${rawBase}/images/generations`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  if (res.status === 400) {
    // Retry once without response_format if the endpoint rejects it
    const { response_format: _drop, ...fallbackBody } = body;
    res = await fetch(`${rawBase}/images/generations`, {
      method: 'POST',
      headers,
      body: JSON.stringify(fallbackBody),
    });
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Image API ${res.status}: ${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  const item = data?.data?.[0];
  if (item?.b64_json) {
    return `data:image/png;base64,${item.b64_json}`;
  }
  if (item?.url) {
    return item.url.startsWith('data:') ? item.url : fetchImageUrlAsDataUrl(item.url);
  }
  throw new Error('No image payload returned from /images/generations');
}

export async function generatePortraitImageDataUrl({ promptText, refObj = null, cfg = aiConfig } = {}) {
  const imgProv = cfg?.imageProvider || 'gemini';
  if (imgProv === 'off' || !hasImageGenerationCapability(cfg)) {
    throw new Error('Portrait image generation is disabled or unconfigured');
  }
  if (imgProv === 'openai') {
    return generateViaOpenAICompat({ promptText, refObj, cfg });
  }
  return generateViaGemini({ promptText, refObj, cfg });
}

const TEXT_ONLY_CHAT_RE = /(deepseek-r1|deepseek-chat|deepseek-coder|codellama|qwen.*coder|embed|whisper|tts)/i;
const MULTIMODAL_OPENAI_RE = /(gpt-4o|gpt-4\.1|gpt-4\.5|gpt-5|o1|o3|o4|gemini|claude-3|claude-sonnet|claude-opus|vision|-vl\b|pixtral|qvq|llama-3\.2-.*vision|gemma-3)/i;

export function hasVisionDescribeCapability(cfg = aiConfig) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const prov = cfg?.provider || 'gemini';
  if (prov === 'gemini') {
    return Boolean(hasCanvasFallback() || getEffectiveGeminiKey().key || String(cfg?.apiKeys?.gemini || '').trim());
  }
  if (prov === 'openai') {
    const hasEndpoint = Boolean(String(cfg?.apiKeys?.openai || '').trim() || String(cfg?.baseUrl || '').trim());
    if (!hasEndpoint) return false;
    const model = String(cfg?.chatModel || '').trim();
    if (!model || TEXT_ONLY_CHAT_RE.test(model)) return false;
    return MULTIMODAL_OPENAI_RE.test(model);
  }
  if (prov === 'anthropic') {
    return Boolean(String(cfg?.apiKeys?.anthropic || '').trim());
  }
  return false;
}

export function parseVisionDescribeJson(rawText = '') {
  const txt = String(rawText || '').trim();
  if (!txt) return null;
  const stripped = txt.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const obj = JSON.parse(stripped.slice(start, end + 1));
    if (!obj || typeof obj !== 'object') return null;
    const appearancePrompt = String(obj.appearancePrompt || obj.appearance || '').replace(/\s+/g, ' ').trim().slice(0, 420);
    const outfitName = String(obj.outfitName || obj.outfitTitle || '').replace(/\s+/g, ' ').trim().slice(0, 28);
    const outfitPrompt = String(obj.outfitPrompt || obj.outfit || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!appearancePrompt && !outfitPrompt && !outfitName) return null;
    return {
      appearancePrompt,
      outfitName,
      outfitPrompt,
      primaryHex: String(obj.primaryHex || '').trim(),
      accentHex: String(obj.accentHex || '').trim(),
      isGreenOutfit: Boolean(obj.isGreenOutfit),
    };
  } catch (_) {
    return null;
  }
}

export async function describeCompanionReferencePhoto(refObj, cfg = aiConfig) {
  if (!refObj?.base64 || !hasVisionDescribeCapability(cfg)) return null;
  const prov = cfg?.provider || 'gemini';
  const mime = refObj.mimeType || 'image/jpeg';
  const prompt = [
    'Inspect ONLY the person and clothing in this reference image (ignore room/background completely).',
    'Return ONLY a compact JSON object with keys:',
    '"appearancePrompt": physical traits (skin tone, face shape, eye color, hair color/style, plus ANY headwear/hijab/headscarf/veil/hat/glasses/earrings so they stay locked across outfits),',
    '"outfitName": crisp 2-3 word outfit title,',
    '"outfitPrompt": concise waist-up clothing description,',
    '"primaryHex": "#RRGGBB" dominant clothing color,',
    '"accentHex": "#RRGGBB" secondary clothing/trim color,',
    '"isGreenOutfit": boolean (true if top/jacket/dress/hijab clothing is noticeably green/olive/emerald/mint).',
  ].join(' ');

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 12000) : null;
  try {
    if (prov === 'gemini') {
      const model = (cfg?.chatModel || AI_PROVIDER_META.gemini.defaultModel).trim();
      const isThinking = isGeminiThinkingLevelModel(model);
      const generationConfig = {
        temperature: 0.2,
        maxOutputTokens: isThinking ? 4096 : 320,
        responseMimeType: 'application/json',
      };
      if (isThinking) {
        generationConfig.thinkingConfig = { thinkingLevel: 'LOW' };
      }
      const data = await fetchGeminiWithBackoff(model, {
        contents: [{
          parts: [
            { inlineData: { mimeType: mime, data: refObj.base64 } },
            { text: prompt },
          ],
        }],
        generationConfig,
      }, { maxRetries: 1, timeoutMs: isThinking ? 16000 : 12000 });
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const nonThoughtTexts = parts.filter((p) => p?.text && !p.thought).map((p) => p.text);
      const rawText = nonThoughtTexts.length > 0
        ? nonThoughtTexts.join('\n')
        : parts.map((p) => p?.text || '').join('\n');
      return parseVisionDescribeJson(rawText);
    }

    const imageDataUrl = refObj.dataUrl || `data:${mime};base64,${refObj.base64}`;
    if (prov === 'openai') {
      const { url, headers, model } = resolveOpenAICompatRequest(cfg);
      const res = await fetch(url, {
        method: 'POST',
        headers,
        signal: controller?.signal,
        body: JSON.stringify({
          model,
          temperature: 0.2,
          max_tokens: 320,
          messages: [{
            role: 'user',
            content: [
              { type: 'image_url', image_url: { url: imageDataUrl } },
              { type: 'text', text: prompt },
            ],
          }],
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      return parseVisionDescribeJson(data?.choices?.[0]?.message?.content || '');
    }

    if (prov === 'anthropic') {
      const { url, headers, model } = resolveAnthropicRequest(cfg);
      const res = await fetch(url, {
        method: 'POST',
        headers,
        signal: controller?.signal,
        body: JSON.stringify({
          model,
          max_tokens: 320,
          messages: [{
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: mime, data: refObj.base64 } },
              { type: 'text', text: prompt },
            ],
          }],
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const text = Array.isArray(data?.content) ? data.content.map((c) => c?.text || '').join('\n') : '';
      return parseVisionDescribeJson(text);
    }
    return null;
  } catch (_) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

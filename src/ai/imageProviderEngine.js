// Decoupled Multi-Provider Portrait Image Generator (Gemini / OpenAI / OpenRouter / Off)

import {
  AI_PROVIDER_META,
  aiConfig,
  fetchGeminiWithBackoff,
  hasImageGenerationCapability,
} from './providerEngine.js';

export { hasImageGenerationCapability };

export const IMAGE_QUICK_MODELS = {
  gemini: ['gemini-3.1-flash-image', 'gemini-2.5-flash-image', 'gemini-2.0-flash-preview-image-generation'],
  openai: ['gpt-image-1', 'dall-e-3', 'google/gemini-2.5-flash-image-preview', 'black-forest-labs/flux-1-schnell'],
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

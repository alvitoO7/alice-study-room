// UI/DB bridge for exporting and importing .zip / .png Card / ALICEPACK1 Portrait Packs

import {
  ALL_EXPRESSIONS,
  DEFAULT_ALICE_APPEARANCE_PROMPT,
  resolveCharacterOutfits,
  resolveOutfitMeta,
  sanitizeExpressionPromptForCustomRef,
} from './aliceCatalog.js';
import {
  state,
  appHooks,
  getActiveCharacterId,
  getActiveCharacterProfile,
  upsertActiveCharacterOutfit,
  getCacheKey,
  expressionCache,
} from './statePersistence.js';
import { DEFAULT_REFERENCE_DATA_URL } from './portraitPipeline.js';
import {
  saveCharacterBasePhotoToDB,
  loadCharacterBasePhotoFromDB,
  saveCharacterPortraitToDB,
  loadCharacterPortraitsFromDB,
} from './portraitStore.js';
import {
  encodeStoreZip,
  embedZipInPngCard,
  detectAndUnpackPortraitContainer,
  bytesToBase64,
  base64ToBytes,
  encodePackClipboardText,
} from './portraitPackZip.js';

function dataUrlToBytes(dataUrl) {
  const str = String(dataUrl || '');
  const comma = str.indexOf(',');
  if (comma < 0) return { bytes: new Uint8Array(0), mime: 'image/webp' };
  const header = str.slice(0, comma);
  const mimeMatch = header.match(/data:([^;]+)/i);
  const mime = mimeMatch ? mimeMatch[1] : 'image/webp';
  return { bytes: base64ToBytes(str.slice(comma + 1)), mime };
}

function bytesToDataUrl(bytes, mime = 'image/webp') {
  return `data:${mime};base64,${bytesToBase64(bytes)}`;
}

function extFromMime(mime) {
  if (mime.includes('png')) return 'png';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  return 'webp';
}

function mimeFromPath(path) {
  const lower = String(path || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'image/webp';
}

function slugifyName(name) {
  return String(name || 'alice')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'alice';
}

export async function getGeneratedPoseCountsByOutfit(charId = getActiveCharacterId()) {
  const dbPortraits = await loadCharacterPortraitsFromDB(charId);
  const byOutfit = {};
  let total = 0;
  for (let i = 0; i < (dbPortraits || []).length; i++) {
    const rec = dbPortraits[i];
    if (!rec?.dataUrl || !rec.outfit || !rec.exprKey) continue;
    byOutfit[rec.outfit] = (byOutfit[rec.outfit] || 0) + 1;
    total++;
  }
  return { total, byOutfit };
}

export async function buildActiveCharacterPackZip({ outfitFilter = 'all' } = {}) {
  const charId = getActiveCharacterId();
  const profile = getActiveCharacterProfile();
  const charName = profile?.name || 'Alice';

  const allDbPortraits = await loadCharacterPortraitsFromDB(charId);
  const dbPortraits = (outfitFilter && outfitFilter !== 'all')
    ? (allDbPortraits || []).filter((rec) => rec?.outfit === outfitFilter)
    : (allDbPortraits || []);
  const baseRec = await loadCharacterBasePhotoFromDB(charId);
  const baseDataUrl = baseRec?.dataUrl
    || (!state.referencePhoto?.isDefault ? state.referencePhoto?.dataUrl : null)
    || null;

  if (dbPortraits.length === 0 && !baseDataUrl) {
    throw new Error(`No generated portraits or custom base photo found for ${charName} yet.`);
  }

  const entries = [];
  const manifestPortraits = [];
  let basePath = null;

  if (baseDataUrl) {
    const { bytes, mime } = dataUrlToBytes(baseDataUrl);
    if (bytes.length > 0) {
      basePath = `base/reference.${extFromMime(mime)}`;
      entries.push({ name: basePath, data: bytes });
    }
  }

  for (let i = 0; i < dbPortraits.length; i++) {
    const rec = dbPortraits[i];
    if (!rec?.dataUrl || !rec.outfit || !rec.exprKey) continue;
    const { bytes, mime } = dataUrlToBytes(rec.dataUrl);
    if (bytes.length === 0) continue;
    const path = `portraits/${rec.outfit}/${rec.exprKey}.${extFromMime(mime)}`;
    entries.push({ name: path, data: bytes });
    manifestPortraits.push({
      outfit: rec.outfit,
      exprKey: rec.exprKey,
      path,
      chromaHint: rec.chromaHint ?? null,
      aspect: rec.aspect ?? 1.0,
    });
  }

  const manifest = {
    format: 'alice-portrait-pack-v1',
    characterName: charName,
    sourceCharacterId: charId,
    defaultOutfit: (outfitFilter && outfitFilter !== 'all') ? outfitFilter : (state.outfit || 'red'),
    outfitScope: outfitFilter || 'all',
    outfits: resolveCharacterOutfits(profile),
    poseCount: manifestPortraits.length,
    hasBasePhoto: Boolean(basePath),
    basePath,
    portraits: manifestPortraits,
    exportedAt: new Date().toISOString(),
  };

  entries.unshift({
    name: 'manifest.json',
    data: JSON.stringify(manifest, null, 2),
  });

  const zipBytes = encodeStoreZip(entries);
  const scopeSuffix = (outfitFilter && outfitFilter !== 'all') ? `-${slugifyName(outfitFilter)}` : '';
  const filename = `${slugifyName(charName)}${scopeSuffix}-portrait-pack.zip`;
  return { zipBytes, manifest, filename, baseDataUrl };
}

function loadPackImageElement(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function reencodeCompactPackImage(dataUrl, maxSize = 384, quality = 0.64) {
  const img = await loadPackImageElement(dataUrl);
  if (!img) return dataUrlToBytes(dataUrl);
  const scale = Math.min(1, maxSize / Math.max(img.width || maxSize, img.height || maxSize));
  const w = Math.max(64, Math.round((img.width || maxSize) * scale));
  const h = Math.max(64, Math.round((img.height || maxSize) * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) {
      d[i] = 0; d[i + 1] = 0; d[i + 2] = 0;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  const compactUrl = c.toDataURL('image/webp', quality);
  c.width = 0; c.height = 0;
  return dataUrlToBytes(compactUrl);
}

export async function buildCompactClipboardPackZip({ outfitFilter = 'all', maxDim = 384, quality = 0.64 } = {}) {
  const charId = getActiveCharacterId();
  const profile = getActiveCharacterProfile();
  const charName = profile?.name || 'Alice';

  const allDbPortraits = await loadCharacterPortraitsFromDB(charId);
  const dbPortraits = (outfitFilter && outfitFilter !== 'all')
    ? (allDbPortraits || []).filter((rec) => rec?.outfit === outfitFilter)
    : (allDbPortraits || []);
  const baseRec = await loadCharacterBasePhotoFromDB(charId);
  const baseDataUrl = baseRec?.dataUrl
    || (!state.referencePhoto?.isDefault ? state.referencePhoto?.dataUrl : null)
    || null;

  if (dbPortraits.length === 0 && !baseDataUrl) {
    throw new Error(`No generated portraits or custom base photo found for ${charName} yet.`);
  }

  const entries = [];
  const manifestPortraits = [];
  let basePath = null;

  if (baseDataUrl) {
    const { bytes, mime } = await reencodeCompactPackImage(baseDataUrl, maxDim, quality);
    if (bytes.length > 0) {
      basePath = `base/reference.${extFromMime(mime)}`;
      entries.push({ name: basePath, data: bytes });
    }
  }

  for (let i = 0; i < dbPortraits.length; i++) {
    const rec = dbPortraits[i];
    if (!rec?.dataUrl || !rec.outfit || !rec.exprKey) continue;
    const { bytes, mime } = await reencodeCompactPackImage(rec.dataUrl, maxDim, quality);
    if (bytes.length === 0) continue;
    const path = `portraits/${rec.outfit}/${rec.exprKey}.${extFromMime(mime)}`;
    entries.push({ name: path, data: bytes });
    manifestPortraits.push({
      outfit: rec.outfit,
      exprKey: rec.exprKey,
      path,
      chromaHint: rec.chromaHint ?? null,
      aspect: rec.aspect ?? 1.0,
    });
  }

  const manifest = {
    format: 'alice-portrait-pack-v1',
    characterName: charName,
    sourceCharacterId: charId,
    defaultOutfit: (outfitFilter && outfitFilter !== 'all') ? outfitFilter : (state.outfit || 'red'),
    outfitScope: outfitFilter || 'all',
    poseCount: manifestPortraits.length,
    hasBasePhoto: Boolean(basePath),
    basePath,
    portraits: manifestPortraits,
    exportedAt: new Date().toISOString(),
  };

  entries.unshift({
    name: 'manifest.json',
    data: JSON.stringify(manifest),
  });

  const zipBytes = encodeStoreZip(entries);
  return { zipBytes, clipboardCode: encodePackClipboardText(zipBytes), manifest, baseDataUrl };
}

export async function renderPackCardPngDataUrl(manifest, baseDataUrl, zipBytes, clipboardOverride = null) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Warm cozy study card background
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#1a120f');
  grad.addColorStop(1, '#2d1e16');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, size - 28, size - 28);

  // Header
  ctx.fillStyle = '#fcd34d';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ALICE STUDY ROOM • PORTRAIT PACK', size / 2, 48);

  // Avatar frame
  const img = await loadPackImageElement(baseDataUrl);
  const frameX = 116;
  const frameY = 72;
  const frameSize = 280;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(frameX, frameY, frameSize, frameSize, 22);
  ctx.clip();
  if (img) {
    const scale = Math.max(frameSize / img.width, frameSize / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.drawImage(img, frameX + (frameSize - w) / 2, frameY + (frameSize - h) / 2, w, h);
  } else {
    ctx.fillStyle = '#3b281f';
    ctx.fillRect(frameX, frameY, frameSize, frameSize);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText((manifest?.characterName || 'A').slice(0, 1).toUpperCase(), size / 2, frameY + 162);
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(253, 230, 138, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(frameX, frameY, frameSize, frameSize, 22);
  ctx.stroke();

  // Companion Name & Count
  ctx.fillStyle = '#fffbeb';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(String(manifest?.characterName || 'Companion').slice(0, 24), size / 2, 396);

  ctx.fillStyle = '#fbbf24';
  ctx.font = '600 18px sans-serif';
  ctx.fillText(`${manifest?.poseCount || 0} Portrait Poses • Import in Face Studio`, size / 2, 430);

  ctx.fillStyle = 'rgba(254, 243, 199, 0.65)';
  ctx.font = '13px sans-serif';
  ctx.fillText('Save image & import as .png Card or .zip', size / 2, 468);

  const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
  const cardBytes = embedZipInPngCard(pngBytes, zipBytes);
  return {
    cardDataUrl: bytesToDataUrl(cardBytes, 'image/png'),
    clipboardCode: clipboardOverride || encodePackClipboardText(zipBytes),
    filename: `${slugifyName(manifest?.characterName)}-pack-card.png`,
  };
}

async function createThumbDataUrl(dataUrl) {
  const img = await loadPackImageElement(dataUrl);
  if (!img) return dataUrl;
  const maxDim = 256;
  const scale = Math.min(1, maxDim / Math.max(img.width || 256, img.height || 256));
  const c = document.createElement('canvas');
  c.width = Math.max(64, Math.round(img.width * scale));
  c.height = Math.max(64, Math.round(img.height * scale));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/webp', 0.82);
}

export async function importPortraitPackFromSource(source) {
  const entries = await detectAndUnpackPortraitContainer(source);
  const decoder = new TextDecoder('utf-8');
  let manifest = null;
  if (entries.has('manifest.json')) {
    manifest = JSON.parse(decoder.decode(entries.get('manifest.json')));
  }

  const charId = getActiveCharacterId();
  const refId = state.referencePhoto?.id || (charId === 'alice' ? 'default' : `base_${charId}`);
  let importedBase = false;

  // 1. Base Photo import: install onto custom companions (or Alice if she has none)
  const baseKey = manifest?.basePath && entries.has(manifest.basePath)
    ? manifest.basePath
    : Array.from(entries.keys()).find((k) => k.startsWith('base/reference.'));
  if (baseKey && (charId !== 'alice' || !state.referencePhoto || state.referencePhoto.isDefault)) {
    const baseBytes = entries.get(baseKey);
    const baseMime = mimeFromPath(baseKey);
    const baseDataUrl = bytesToDataUrl(baseBytes, baseMime);
    const baseRecord = {
      id: `base_${charId}`,
      name: `${manifest?.characterName || 'Pack'} Reference`,
      mimeType: baseMime,
      dataUrl: baseDataUrl,
      base64: bytesToBase64(baseBytes),
      isDefault: false,
    };
    await saveCharacterBasePhotoToDB(charId, baseRecord);
    const imgEl = await loadPackImageElement(baseDataUrl);
    state.referencePhoto = { ...baseRecord, imgElement: imgEl };
    state.refUseMode = 'ai';
    importedBase = true;
  }

  // 2. Sync custom outfit definitions from manifest if provided
  if (Array.isArray(manifest?.outfits)) {
    for (const o of manifest.outfits) {
      if (o && typeof o === 'object' && !o.builtIn) {
        upsertActiveCharacterOutfit(o);
      }
    }
  }

  // 3. Import portrait poses re-keyed to active companion
  const itemsToImport = [];
  if (Array.isArray(manifest?.portraits) && manifest.portraits.length > 0) {
    for (const p of manifest.portraits) {
      if (p?.path && entries.has(p.path)) {
        itemsToImport.push(p);
      }
    }
  } else {
    for (const key of entries.keys()) {
      const m = key.match(/^portraits\/([^/]+)\/([^/.]+)\.(webp|png|jpg|jpeg)$/i);
      if (m) {
        itemsToImport.push({ outfit: m[1], exprKey: m[2], path: key, chromaHint: null, aspect: 1.0 });
      }
    }
  }

  let importedCount = 0;
  const resolvedRefId = state.referencePhoto?.id || refId;
  for (const item of itemsToImport) {
    const bytes = entries.get(item.path);
    if (!bytes || bytes.length === 0) continue;
    const dataUrl = bytesToDataUrl(bytes, mimeFromPath(item.path));
    const thumbUrl = await createThumbDataUrl(dataUrl);
    await saveCharacterPortraitToDB(charId, item.outfit, item.exprKey, {
      dataUrl,
      thumbUrl,
      chromaHint: item.chromaHint ?? null,
      refId: resolvedRefId,
      aspect: item.aspect ?? 1.0,
    });
    const cacheKey = getCacheKey(item.outfit, item.exprKey, resolvedRefId, charId);
    expressionCache.setGenerated(cacheKey, {
      dataUrl,
      thumbUrl,
      chromaHint: item.chromaHint ?? null,
      characterId: charId,
      outfitKey: item.outfit,
      exprKey: item.exprKey,
      refId: resolvedRefId,
      aspect: item.aspect ?? 1.0,
      createdAt: Date.now(),
    });
    importedCount++;
  }

  appHooks.updateReferenceUI?.();
  appHooks.updateOutfitUI?.(state.outfit);
  appHooks.renderAllExpressionUIs?.();
  appHooks.renderExpressionGrid?.();
  appHooks.selectExpression?.(state.expression, { generateIfMissing: false, silent: true });

  return {
    importedCount,
    importedBase,
    characterName: manifest?.characterName || 'Companion',
  };
}

export async function buildStarterPromptKitZip({ fetchImpl = globalThis.fetch } = {}) {
  const charId = getActiveCharacterId();
  const profile = getActiveCharacterProfile();
  const charName = profile?.name || 'Alice';
  const outfits = resolveCharacterOutfits(profile);
  const activeOutfit = resolveOutfitMeta(profile, state.outfit);
  const isCustomChar = charId !== 'alice';

  const entries = [];
  let basePath = null;
  const dbBase = await loadCharacterBasePhotoFromDB(charId).catch(() => null);
  let refDataUrl = dbBase?.dataUrl
    || (!isCustomChar ? null : (state.referencePhoto?.dataUrl || null));

  if (!refDataUrl && !isCustomChar) {
    if (String(DEFAULT_REFERENCE_DATA_URL || '').startsWith('data:')) {
      refDataUrl = DEFAULT_REFERENCE_DATA_URL;
    } else if (state.referencePhoto?.dataUrl && String(state.referencePhoto.dataUrl).startsWith('data:')) {
      refDataUrl = state.referencePhoto.dataUrl;
    } else if (typeof fetchImpl === 'function') {
      try {
        const res = await fetchImpl(DEFAULT_REFERENCE_DATA_URL);
        if (res?.ok) {
          const buf = await res.arrayBuffer();
          const bytes = new Uint8Array(buf);
          if (bytes.length > 0) {
            basePath = 'base/reference.jpg';
            entries.push({ name: basePath, data: bytes });
          }
        }
      } catch (_) {}
    }
  }

  if (!basePath && refDataUrl && refDataUrl.startsWith('data:')) {
    const { bytes, mime } = dataUrlToBytes(refDataUrl);
    if (bytes.length > 0) {
      basePath = `base/reference.${extFromMime(mime)}`;
      entries.push({ name: basePath, data: bytes });
    }
  }

  const appearanceDesc = (profile?.appearancePrompt || '').trim()
    || (!isCustomChar ? DEFAULT_ALICE_APPEARANCE_PROMPT : `Photorealistic portrait of ${charName}, preserving exact facial traits, hair, eye color, headwear/accessories.`);
  const chromaHex = activeOutfit.chromaKey === 'magenta' ? '#FF00FF' : '#00FF00';
  const chromaName = activeOutfit.chromaKey === 'magenta' ? 'pure neon magenta (#FF00FF)' : 'pure neon green (#00FF00)';

  const guideLines = [
    `ALICE'S STUDY ROOM — STARTER PROMPT KIT (${charName})`,
    '='.repeat(62),
    '',
    '1. FRAMING & CHROMA-KEY SPECS (CRITICAL)',
    '- Aspect Ratio / Resolution: 1:1 square (1024x1024 or 640x640).',
    '- Composition: Straight-on eye-level waist-up portrait; head crown ~14% from top, shoulders ~55% from top, generous empty backdrop margin on LEFT & RIGHT so waving hands/elbows never clip.',
    `- Studio Backdrop (${activeOutfit.short}): Flat solid ${chromaName} with ZERO gradients, floor, desk, or color spill.`,
    '- GREEN CLOTHING RULE: Always use #00FF00 pure neon green backdrop for non-green clothes, and switch strictly to #FF00FF pure neon magenta whenever the outfit/hijab/jacket is green, olive, emerald, sage, or mint.',
    '- PRE-TRANSPARENT PNG/WEBP SUPPORT: Transparent-background PNG/WebP cutouts are also supported directly (alpha is preserved automatically with 1:1 shoulder normalization!).',
    '- BACKGROUND REPLACEMENT: Completely ignore and discard any room/furniture/outdoors from base/reference photo—replace with the flat studio chroma backdrop.',
    '',
    `2. COMPANION LOCK (${charName})`,
    `Appearance & Headwear/Accessories Lock: ${appearanceDesc}`,
    `Persona Note: ${profile?.personaPrompt || ''}`,
    '',
    `3. ACTIVE OUTFIT (${activeOutfit.short} [${activeOutfit.id}])`,
    `- Prompt: ${activeOutfit.prompt}`,
    `- Chroma Key: ${chromaHex} (${activeOutfit.chromaKey})`,
    `- Palette Swatches: ${(activeOutfit.palette || [activeOutfit.primaryColor, activeOutfit.accentColor]).join(' / ')}`,
    '- Configured Companion Outfits:',
    ...outfits.map((o) => `  * ${o.id}: ${o.short} | chroma=${o.chromaKey} | palette=[${(o.palette || []).join(', ')}] | ${o.prompt}`),
    '',
    '4. MASTER PROMPT TEMPLATE',
    `"Photorealistic studio waist-up portrait photograph in a wide 1:1 square frame. ${appearanceDesc} Outfit: wearing ${activeOutfit.prompt}. Expression & Pose: <INSERT POSE DESCRIPTION BELOW>. Straight-on front camera, shoulders at 55% height, crown at 14%, generous empty margins on both sides. Completely ignore any scenery in reference photo and place against a flat solid ${chromaName} studio backdrop. No desk, no chair, no text."`,
    '',
    '5. ALL 37 EXACT EXPRESSION FILENAMES & POSE PROMPTS',
    `Save images as "<exprKey>.png" (or .webp / .jpg) and import via Character -> Upload Pose Pack (or pack into portraits/${activeOutfit.id}/<exprKey>.png inside a .zip):`,
    '',
    ...ALL_EXPRESSIONS.map((e, idx) => {
      const promptDesc = isCustomChar ? sanitizeExpressionPromptForCustomRef(e.prompt) : e.prompt;
      const tierTag = e.category === 'core' ? 'signature' : (e.tier || 'plutchik');
      return `${String(idx + 1).padStart(2, '0')}. ${e.key}.png  [${tierTag}] — ${e.label}: ${promptDesc}`;
    }),
    '',
  ];

  const promptGuideText = guideLines.join('\n');
  const templateManifest = {
    format: 'alice-portrait-pack-v1',
    version: 2,
    characterName: charName,
    sourceCharacterId: charId,
    defaultOutfit: activeOutfit.id,
    outfits,
    hasBasePhoto: Boolean(basePath),
    basePath,
    portraits: ALL_EXPRESSIONS.map((e) => ({
      outfit: activeOutfit.id,
      exprKey: e.key,
      path: `portraits/${activeOutfit.id}/${e.key}.png`,
      chromaHint: activeOutfit.chromaKey,
      aspect: 1.0,
    })),
  };

  entries.push({ name: 'PROMPT_GUIDE.txt', data: promptGuideText });
  entries.push({ name: 'pack-template.json', data: JSON.stringify(templateManifest, null, 2) });

  const zipBytes = encodeStoreZip(entries);
  return {
    zipBytes,
    filename: `${slugifyName(charName)}-starter-prompt-kit.zip`,
    promptGuideText,
    templateManifest,
    hasReferenceImage: Boolean(basePath),
  };
}

// UI/DB bridge for exporting and importing .zip / .png Card / ALICEPACK1 Portrait Packs

import {
  state,
  appHooks,
  getActiveCharacterId,
  getActiveCharacterProfile,
  getCacheKey,
  expressionCache,
} from './statePersistence.js';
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

  // 2. Import portrait poses re-keyed to active companion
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
  appHooks.renderAllExpressionUIs?.();
  appHooks.renderExpressionGrid?.();
  appHooks.selectExpression?.(state.expression, { generateIfMissing: false, silent: true });

  return {
    importedCount,
    importedBase,
    characterName: manifest?.characterName || 'Companion',
  };
}

import * as THREE from 'three';
import { EXPRESSION_MAP, resolveOutfitMeta } from './aliceCatalog.js';
import { state, expressionCache, starterCache, getCacheKey } from './statePersistence.js';
import {
  measurePortraitLandmarks,
  computeNormalizedPortraitTransform,
} from './portraitLandmarks.js';
import {
  detectPreTransparentBorder,
  estimateBorderChromaStats,
  removeEnclosedChromaPockets,
} from './chromaCutoutUtils.js';

export { measurePortraitLandmarks, computeNormalizedPortraitTransform };

// =========================================================================
// 3. HIGH-CRAFT ILLUSTRATED ALICE STARTER PORTRAIT (NEVER BLANK/BROKEN)
// =========================================================================
/**
 * Paints a warm, charming, stylized waist-up portrait of Alice (jet-black bob,
 * blunt bangs, winged eyeliner, ruby-crimson eyes, matching outfit & expression)
 * onto an offscreen canvas so she renders immediately on frame 1 even before AI
 * generation finishes or while offline.
 */
export function createStarterPortrait(outfitKey, exprKey, profile = state.characterProfile) {
  const charId = profile?.id || state.activeCharacterId || 'alice';
  const skey = `${charId}::${outfitKey}::${exprKey}`;
  if (starterCache.has(skey)) return starterCache.get(skey);

  const w = 540, h = 720;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const outfit = resolveOutfitMeta(profile, outfitKey);
  const cx = w * 0.5;

  const exprMeta = EXPRESSION_MAP[exprKey] || EXPRESSION_MAP.warm;
  const fStyle = exprMeta.faceStyle || exprKey;
  const auraHex = exprMeta.color || '#ffceb2';
  // Subtle mood-tinted aura behind hair/shoulders
  const aura = ctx.createRadialGradient(cx, 290, 30, cx, 320, 225);
  aura.addColorStop(0, auraHex + '42');
  aura.addColorStop(1, auraHex + '00');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, w, h);

  if (charId !== 'alice') {
    const primary = outfit.primaryColor || '#64748b';
    const accent = outfit.accentColor || '#e2e8f0';
    ctx.fillStyle = primary;
    ctx.beginPath();
    if (typeof ctx.moveTo === 'function' && typeof ctx.bezierCurveTo === 'function') {
      ctx.moveTo(cx - 142, 720);
      ctx.bezierCurveTo(cx - 152, 560, cx - 128, 466, cx - 52, 444);
      ctx.lineTo(cx + 52, 444);
      ctx.bezierCurveTo(cx + 128, 466, cx + 152, 560, cx + 142, 720);
      ctx.closePath();
    } else {
      ctx.arc(cx, 580, 130, 0, Math.PI * 2);
    }
    ctx.fill();

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(cx, 456, 36, 0, Math.PI, false);
    ctx.fill();

    ctx.fillStyle = 'rgba(244, 224, 212, 0.92)';
    ctx.beginPath();
    ctx.arc(cx, 296, 84, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.stroke();

    if (typeof ctx.fillText === 'function') {
      ctx.font = '64px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(exprMeta.emoji || '✨', cx, 294);
    }

    ctx.globalCompositeOperation = 'destination-in';
    const maskC = ctx.createLinearGradient(0, 0, 0, h);
    maskC.addColorStop(0, 'rgba(0,0,0,1)');
    maskC.addColorStop(0.86, 'rgba(0,0,0,1)');
    maskC.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = maskC;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';

    const customEntry = finalizeCutoutOutputs(c, w, h, null, { encodeWebp: false, generateThumb: true });
    while (starterCache.size >= 4) {
      const oldestKey = starterCache.keys().next().value;
      starterCache.get(oldestKey)?.texture?.dispose?.();
      starterCache.delete(oldestKey);
    }
    starterCache.set(skey, customEntry);
    return customEntry;
  }

  // --- Back Hair (Jet-black sleek chin-length bob curving inward) ---
  ctx.fillStyle = '#14131a';
  ctx.beginPath();
  ctx.moveTo(cx - 122, 235);
  ctx.bezierCurveTo(cx - 146, 330, cx - 126, 415, cx - 70, 424);
  ctx.lineTo(cx + 70, 424);
  ctx.bezierCurveTo(cx + 126, 415, cx + 146, 330, cx + 122, 235);
  ctx.bezierCurveTo(cx + 115, 118, cx - 115, 118, cx - 122, 235);
  ctx.closePath();
  ctx.fill();

  // --- Torso / Outfit ---
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - 145, 720);
  ctx.bezierCurveTo(cx - 156, 560, cx - 130, 468, cx - 54, 444);
  ctx.lineTo(cx + 54, 444);
  ctx.bezierCurveTo(cx + 130, 468, cx + 156, 560, cx + 145, 720);
  ctx.closePath();
  ctx.fillStyle = outfit.primaryColor;
  ctx.fill();

  // Soft fabric shading
  const bodyShade = ctx.createLinearGradient(cx - 140, 450, cx + 140, 680);
  bodyShade.addColorStop(0, 'rgba(255, 240, 225, 0.16)');
  bodyShade.addColorStop(0.55, 'rgba(0, 0, 0, 0)');
  bodyShade.addColorStop(1, 'rgba(15, 8, 12, 0.30)');
  ctx.fillStyle = bodyShade;
  ctx.fill();

  // Outfit-specific details
  if (outfitKey === 'red') {
    // Cable-knit turtleneck collar
    ctx.fillStyle = '#a31d28';
    ctx.beginPath();
    ctx.roundRect(cx - 48, 396, 96, 62, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,205,205,0.22)';
    ctx.lineWidth = 3;
    for (let i = -30; i <= 30; i += 15) {
      ctx.beginPath(); ctx.moveTo(cx + i, 404); ctx.lineTo(cx + i, 450); ctx.stroke();
    }
    // Subtle knit braid down center
    ctx.strokeStyle = 'rgba(72, 8, 14, 0.35)';
    ctx.lineWidth = 5;
    for (let y = 475; y < 685; y += 34) {
      ctx.beginPath(); ctx.ellipse(cx, y, 22, 16, 0, 0, Math.PI * 2); ctx.stroke();
    }
  } else if (outfitKey === 'cream' || outfitKey === 'denim') {
    // Inner pastel pink shirt
    ctx.fillStyle = outfit.accentColor;
    ctx.beginPath();
    ctx.moveTo(cx - 56, 440);
    ctx.lineTo(cx + 56, 440);
    ctx.lineTo(cx + 46, 720);
    ctx.lineTo(cx - 46, 720);
    ctx.closePath();
    ctx.fill();

    // Collar lapel line
    ctx.strokeStyle = outfitKey === 'denim' ? '#4a6b8c' : '#d5c7b2';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cx - 52, 442); ctx.lineTo(cx - 42, 720);
    ctx.moveTo(cx + 52, 442); ctx.lineTo(cx + 42, 720);
    ctx.stroke();
  } else if (outfitKey === 'green') {
    // White crisp collar peeking out
    ctx.fillStyle = '#f6f6f2';
    ctx.beginPath();
    ctx.moveTo(cx - 46, 428); ctx.lineTo(cx, 466); ctx.lineTo(cx - 24, 480); ctx.lineTo(cx - 54, 448); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx + 46, 428); ctx.lineTo(cx, 466); ctx.lineTo(cx + 24, 480); ctx.lineTo(cx + 54, 448); ctx.closePath(); ctx.fill();
  } else {
    ctx.fillStyle = outfit.accentColor || '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(cx - 46, 434); ctx.lineTo(cx, 468); ctx.lineTo(cx + 46, 434); ctx.lineTo(cx + 54, 452); ctx.lineTo(cx, 486); ctx.lineTo(cx - 54, 452); ctx.closePath(); ctx.fill();
  }
  ctx.restore();

  // --- Neck ---
  ctx.fillStyle = '#f0cdb6';
  ctx.beginPath();
  ctx.roundRect(cx - 26, 370, 52, 72, 18);
  ctx.fill();
  ctx.fillStyle = 'rgba(170, 110, 92, 0.25)';
  ctx.beginPath();
  ctx.ellipse(cx, 396, 26, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  // --- Compact Heart-Shaped Face ---
  const faceGrad = ctx.createRadialGradient(cx - 12, 272, 16, cx, 290, 118);
  faceGrad.addColorStop(0, '#fde5d4');
  faceGrad.addColorStop(0.72, '#f5d2bc');
  faceGrad.addColorStop(1, '#e4baa2');
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 88, 255);
  ctx.bezierCurveTo(cx - 94, 336, cx - 58, 384, cx, 396);
  ctx.bezierCurveTo(cx + 58, 384, cx + 94, 336, cx + 88, 255);
  ctx.bezierCurveTo(cx + 85, 184, cx - 85, 184, cx - 88, 255);
  ctx.closePath();
  ctx.fill();

  // Soft warm blush on cheeks
  [cx - 48, cx + 48].forEach((bx) => {
    const bg = ctx.createRadialGradient(bx, 326, 2, bx, 326, 28);
    bg.addColorStop(0, 'rgba(235, 124, 134, 0.32)');
    bg.addColorStop(1, 'rgba(235, 124, 134, 0)');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.arc(bx, 326, 28, 0, Math.PI * 2); ctx.fill();
  });

  // --- Signature Oversized Round Eyes with Ruby-Crimson Irises & Winged Eyeliner ---
  function drawEye(ex, ey, isLeft) {
    const dir = isLeft ? -1 : 1;
    // Double eyelid crease
    ctx.strokeStyle = 'rgba(128, 78, 66, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ex, ey + 4, 24, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    const isWide = ['surprised', 'amazed', 'fearful', 'terrified', 'ecstatic'].includes(fStyle);
    const isHalf = ['bored', 'contempt', 'disgust', 'loathing', 'serene'].includes(fStyle);
    const eyeRy = isWide ? 18.5 : isHalf ? 11.5 : (fStyle === 'excited' ? 14 : 16);
    const gazeX = fStyle === 'distracted' ? 4.5 : fStyle === 'contempt' ? -3.5 : 0;

    // Sclera
    ctx.fillStyle = '#fff9f6';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 21, eyeRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // Deep ruby-crimson iris
    const irisR = fStyle === 'terrified' ? 10.5 : isWide ? 12.5 : 13.5;
    const irisG = ctx.createRadialGradient(ex + gazeX, ey + 2, 3, ex + gazeX, ey, irisR);
    irisG.addColorStop(0, '#c81e38');
    irisG.addColorStop(0.65, '#8f1126');
    irisG.addColorStop(1, '#3b0711');
    ctx.fillStyle = irisG;
    ctx.beginPath();
    ctx.arc(ex + gazeX, ey + 1, irisR, 0, Math.PI * 2);
    ctx.fill();

    // Pupil + twin catchlights
    ctx.fillStyle = '#18050a';
    ctx.beginPath(); ctx.arc(ex + gazeX, ey + 1, fStyle === 'terrified' ? 4.2 : 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255, 250, 248, 0.94)';
    ctx.beginPath(); ctx.arc(ex + gazeX - 4.5, ey - 4, fStyle === 'loving' || fStyle === 'ecstatic' ? 4.4 : 3.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(ex + gazeX + 5, ey + 4, 1.8, 0, Math.PI * 2); ctx.fill();

    // Tear shimmer for sad/grief
    if (fStyle === 'sad' || fStyle === 'grief') {
      ctx.fillStyle = 'rgba(175, 220, 255, 0.72)';
      ctx.beginPath(); ctx.ellipse(ex + dir * 7, ey + 12, 5, 2.8, 0, 0, Math.PI * 2); ctx.fill();
    }

    // Sharp winged black eyeliner
    ctx.strokeStyle = '#131117';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - dir * 19, ey + (isHalf ? -2 : 1));
    ctx.quadraticCurveTo(ex, ey - (eyeRy + 2), ex + dir * 21, ey - 1);
    ctx.lineTo(ex + dir * 29, ey - 6);
    ctx.stroke();

    // Subtle aegyo-sal under eye
    ctx.strokeStyle = 'rgba(182, 122, 108, 0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ex, ey + 8, 17, Math.PI * 0.18, Math.PI * 0.82);
    ctx.stroke();
  }
  drawEye(cx - 39, 294, true);
  drawEye(cx + 39, 294, false);

  // Expression-aware eyebrows
  ctx.strokeStyle = '#1f1b24';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (['angry', 'rage', 'annoyed', 'loathing', 'vigilant'].includes(fStyle)) {
    const drop = fStyle === 'rage' ? 11 : fStyle === 'angry' || fStyle === 'loathing' ? 8 : 5;
    ctx.moveTo(cx - 60, 262); ctx.lineTo(cx - 18, 265 + drop);
    ctx.moveTo(cx + 18, 265 + drop); ctx.lineTo(cx + 60, 262);
  } else if (['sad', 'grief', 'worried', 'fearful', 'terrified', 'shy'].includes(fStyle)) {
    const lift = fStyle === 'grief' || fStyle === 'terrified' ? 9 : 6;
    ctx.moveTo(cx - 60, 270); ctx.lineTo(cx - 20, 265 - lift);
    ctx.moveTo(cx + 20, 265 - lift); ctx.lineTo(cx + 60, 270);
  } else if (['surprised', 'amazed'].includes(fStyle)) {
    ctx.moveTo(cx - 60, 258); ctx.quadraticCurveTo(cx - 40, 248, cx - 20, 258);
    ctx.moveTo(cx + 20, 258); ctx.quadraticCurveTo(cx + 40, 248, cx + 60, 258);
  } else if (fStyle === 'contempt' || fStyle === 'curious') {
    ctx.moveTo(cx - 60, 266); ctx.lineTo(cx - 20, 265);
    ctx.moveTo(cx + 20, 260); ctx.quadraticCurveTo(cx + 40, 253, cx + 60, 261);
  } else {
    ctx.moveTo(cx - 60, 266); ctx.lineTo(cx - 20, 265);
    ctx.moveTo(cx + 20, 265); ctx.lineTo(cx + 60, 266);
  }
  ctx.stroke();

  // Delicate button nose
  ctx.strokeStyle = 'rgba(165, 112, 95, 0.65)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx - 5, 326);
  ctx.quadraticCurveTo(cx, 331, cx + 5, 326);
  ctx.stroke();

  // --- Expression-Specific Mouth & Props ---
  if (['excited', 'happy', 'ecstatic', 'eager'].includes(fStyle)) {
    ctx.fillStyle = '#cf6d6b';
    ctx.beginPath();
    ctx.moveTo(cx - 26, 348);
    ctx.quadraticCurveTo(cx, 353, cx + 26, 348);
    ctx.quadraticCurveTo(cx, fStyle === 'ecstatic' ? 382 : 376, cx - 26, 348);
    ctx.fill();
    ctx.fillStyle = '#fff9f5';
    ctx.beginPath();
    ctx.moveTo(cx - 19, 351);
    ctx.quadraticCurveTo(cx, 354, cx + 19, 351);
    ctx.quadraticCurveTo(cx, 364, cx - 19, 351);
    ctx.fill();
  } else if (['surprised', 'amazed', 'terrified', 'fearful'].includes(fStyle)) {
    ctx.fillStyle = '#b9595c';
    ctx.beginPath();
    ctx.ellipse(cx, 359, fStyle === 'terrified' ? 14 : 11, fStyle === 'surprised' ? 12 : 15, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (['angry', 'rage', 'annoyed', 'disgust', 'loathing'].includes(fStyle)) {
    ctx.strokeStyle = '#a84f53';
    ctx.lineWidth = 4;
    ctx.beginPath();
    if (fStyle === 'rage') {
      ctx.fillStyle = '#993e44';
      ctx.roundRect(cx - 20, 350, 40, 18, 8);
      ctx.fill();
    } else {
      ctx.moveTo(cx - 18, 360);
      ctx.quadraticCurveTo(cx, 349, cx + 18, 361);
      ctx.stroke();
    }
  } else if (['sad', 'grief', 'worried'].includes(fStyle)) {
    ctx.strokeStyle = '#b96566';
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(cx - 17, 361);
    ctx.quadraticCurveTo(cx, 351, cx + 17, 361);
    ctx.stroke();
  } else if (fStyle === 'bored' || fStyle === 'distracted') {
    ctx.strokeStyle = '#be6a6a';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(cx - 14, 356); ctx.lineTo(cx + 14, 356);
    ctx.stroke();
  } else if (fStyle === 'contempt') {
    ctx.strokeStyle = '#b85c60';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx - 16, 358);
    ctx.quadraticCurveTo(cx + 2, 357, cx + 19, 348);
    ctx.stroke();
  } else if (fStyle === 'thinking' || fStyle === 'curious' || fStyle === 'vigilant' || fStyle === 'shy') {
    ctx.strokeStyle = '#be6262';
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(cx - 14, 355);
    ctx.quadraticCurveTo(cx + 2, 360, cx + 15, 352);
    ctx.stroke();
  } else {
    // Plump matte terracotta-rose warm / serene / loving smile
    ctx.fillStyle = '#d17572';
    ctx.beginPath();
    ctx.moveTo(cx - 22, 352);
    ctx.quadraticCurveTo(cx - 8, 346, cx, 350);
    ctx.quadraticCurveTo(cx + 8, 346, cx + 22, 352);
    ctx.quadraticCurveTo(cx, 368, cx - 22, 352);
    ctx.fill();
  }

  // --- Front Hair Framing & Neat Straight Brow-Grazing Bangs ---
  ctx.fillStyle = '#14131a';
  ctx.beginPath();
  ctx.moveTo(cx - 98, 250);
  ctx.bezierCurveTo(cx - 114, 332, cx - 98, 404, cx - 54, 412);
  ctx.bezierCurveTo(cx - 78, 386, cx - 84, 315, cx - 82, 245);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx + 98, 250);
  ctx.bezierCurveTo(cx + 114, 332, cx + 98, 404, cx + 54, 412);
  ctx.bezierCurveTo(cx + 78, 386, cx + 84, 315, cx + 82, 245);
  ctx.closePath();
  ctx.fill();

  // Blunt bangs with soft micro-parting
  ctx.beginPath();
  ctx.moveTo(cx - 102, 254);
  ctx.bezierCurveTo(cx - 96, 152, cx + 96, 152, cx + 102, 254);
  ctx.lineTo(cx + 78, 272);
  ctx.lineTo(cx + 38, 270);
  ctx.lineTo(cx + 26, 250);
  ctx.lineTo(cx + 15, 272);
  ctx.lineTo(cx - 20, 272);
  ctx.lineTo(cx - 32, 252);
  ctx.lineTo(cx - 44, 272);
  ctx.lineTo(cx - 80, 272);
  ctx.closePath();
  ctx.fill();

  // Glossy hair highlight arc
  ctx.strokeStyle = 'rgba(255, 244, 238, 0.16)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, 250, 74, Math.PI * 1.18, Math.PI * 1.82);
  ctx.stroke();

  // Expression Props (Cozy mug, Happy peace sign, Thinking chin rest)
  if (exprKey === 'cozy') {
    ctx.fillStyle = '#2d2524';
    ctx.beginPath(); ctx.roundRect(cx - 44, 498, 88, 96, 16); ctx.fill();
    ctx.strokeStyle = '#3f3533'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.arc(cx + 44, 545, 20, -Math.PI * 0.45, Math.PI * 0.45); ctx.stroke();
    // Hands hugging mug
    ctx.fillStyle = '#f2ceb7';
    ctx.beginPath(); ctx.ellipse(cx - 42, 546, 22, 32, 0.15, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 40, 546, 22, 32, -0.15, 0, Math.PI * 2); ctx.fill();
  } else if (exprKey === 'happy') {
    // Cute peace sign near cheek
    ctx.fillStyle = '#f2ceb7';
    ctx.beginPath(); ctx.roundRect(cx + 76, 336, 14, 56, 7); ctx.fill();
    ctx.save(); ctx.translate(cx + 96, 342); ctx.rotate(0.24);
    ctx.beginPath(); ctx.roundRect(-7, 0, 14, 54, 7); ctx.fill(); ctx.restore();
    ctx.beginPath(); ctx.arc(cx + 86, 404, 24, 0, Math.PI * 2); ctx.fill();
  } else if (exprKey === 'thinking') {
    // Hand gently resting under chin
    ctx.fillStyle = '#f2ceb7';
    ctx.beginPath(); ctx.ellipse(cx - 28, 404, 24, 18, -0.35, 0, Math.PI * 2); ctx.fill();
  }

  // Soft bottom desk fade so torso blends smoothly behind the 3D desk (single full-canvas mask!)
  ctx.globalCompositeOperation = 'destination-in';
  const maskG = ctx.createLinearGradient(0, 0, 0, h);
  maskG.addColorStop(0, 'rgba(0,0,0,1)');
  maskG.addColorStop(0.86, 'rgba(0,0,0,1)');
  maskG.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = maskG;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';

  const entry = finalizeCutoutOutputs(c, w, h, null, { encodeWebp: false, generateThumb: true });
  // Cap starterCache cleanly so fallback textures never grow unbounded in VRAM
  while (starterCache.size >= 4) {
    const oldestKey = starterCache.keys().next().value;
    const oldEntry = starterCache.get(oldestKey);
    oldEntry?.texture?.dispose?.();
    starterCache.delete(oldestKey);
  }
  starterCache.set(skey, entry);
  return entry;
}

/**
 * Downsamples a cutout canvas's alpha channel into a compact 64x64 Uint8Array (4 KB)
 * for instant O(1) alpha-aware 2.5D raycast hit testing with zero GPU readback.
 */
export function buildPortraitAlphaMask(canvas, size = 64) {
  const dim = Math.max(8, Math.min(128, Math.floor(Number(size) || 64)));
  const data = new Uint8Array(dim * dim);
  try {
    const mc = document.createElement('canvas');
    mc.width = dim;
    mc.height = dim;
    const mCtx = mc.getContext('2d', { willReadFrequently: true });
    if (mCtx && typeof mCtx.drawImage === 'function' && typeof mCtx.getImageData === 'function') {
      mCtx.clearRect(0, 0, dim, dim);
      mCtx.drawImage(canvas, 0, 0, dim, dim);
      const rgba = mCtx.getImageData(0, 0, dim, dim)?.data;
      if (rgba && rgba.length >= dim * dim * 4) {
        for (let i = 0; i < dim * dim; i++) {
          data[i] = rgba[i * 4 + 3];
        }
      } else {
        data.fill(255);
      }
    } else {
      data.fill(255);
    }
    mc.width = 0;
    mc.height = 0;
  } catch (_) {
    data.fill(255);
  }
  return { width: dim, height: dim, data };
}

// =========================================================================
// 4. SMART CHROMA-KEY CUTOUT & MOBILE-SAFE PHOTO COMPRESSION
// =========================================================================
export function finalizeCutoutOutputs(
  canvas,
  w,
  h,
  focus = null,
  { encodeWebp = true, generateThumb = true } = {},
) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  // Disable mipmaps on 1:1 portraits (-33% GPU VRAM) and explicitly set LinearFilter
  // so strict WebGL2 drivers treat the texture as 100% complete (never black!).
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 2;
  tex.userData = {
    ...(tex.userData || {}),
    alphaMask: buildPortraitAlphaMask(canvas, 64),
  };

  let thumbUrl = '';
  if (generateThumb) {
    // Compact square headshot thumbnail centered accurately on Alice's face
    const tc = document.createElement('canvas');
    tc.width = 112; tc.height = 112;
    const tCtx = tc.getContext('2d');
    const bg = tCtx.createRadialGradient(56, 48, 8, 56, 56, 68);
    bg.addColorStop(0, '#3a2a3c');
    bg.addColorStop(1, '#18121c');
    tCtx.fillStyle = bg;
    tCtx.fillRect(0, 0, 112, 112);

    const cropSize = Math.min(w, h * 0.68);
    const focusCx = focus ? focus.cx * w : w * 0.5;
    const focusTop = focus ? Math.max(0, (focus.crownY - 0.06) * h) : h * 0.05;
    const sx = Math.max(0, Math.min(w - cropSize, focusCx - cropSize * 0.5));
    const sy = Math.max(0, Math.min(h - cropSize, focusTop));
    tCtx.drawImage(canvas, sx, sy, cropSize, cropSize, 0, 0, 112, 112);
    thumbUrl = tc.toDataURL('image/jpeg', 0.82);
    tc.width = 0;
    tc.height = 0;
  }

  const webpDataUrl = encodeWebp ? encodeCanvasToWebpDataUrl(canvas, 0.86).dataUrl : '';
  return { texture: tex, aspect: w / h, thumbUrl, webpDataUrl };
}

export function processPortraitCutout(
  img,
  algo = 'chroma',
  tolerance = 48,
  featherPasses = 2,
  chromaHint = 'auto',
  outputOpts = {},
) {
  // Mobile WebGL safety cap: 768px max dimension keeps GPU memory lean
  const maxDim = 768;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(2, Math.round(img.width * scale));
  const h = Math.max(2, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  if (algo === 'feather') {
    const cx = w * 0.5, cy = h * 0.45, rx = w * 0.45, ry = h * 0.47;
    const softSpan = 0.22 + featherPasses * 0.04;
    const inner = Math.max(0.55, 1.0 - softSpan);
    for (let y = 0; y < h; y++) {
      const bottomFade = y > h * 0.89 ? Math.max(0, (h - y) / (h * 0.11)) : 1.0;
      for (let x = 0; x < w; x++) {
        const dist = Math.hypot((x - cx) / rx, (y - cy) / ry);
        let a = 1.0;
        if (dist > inner) {
          a = Math.max(0, 1 - (dist - inner) / softSpan);
          a = a * a * (3 - 2 * a);
        }
        const idx = (y * w + x) * 4;
        data[idx + 3] = Math.round(data[idx + 3] * a * bottomFade);
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return finalizeCutoutOutputs(canvas, w, h, null, outputOpts);
  }

  const finishNormalizedCutout = (landmarks, extraMeta = {}) => {
    const outW = 640;
    const outH = 640;
    const normCanvas = document.createElement('canvas');
    normCanvas.width = outW;
    normCanvas.height = outH;
    const nCtx = normCanvas.getContext('2d');
    const tf = computeNormalizedPortraitTransform(landmarks, w, h, outW, outH);
    nCtx.imageSmoothingEnabled = true;
    nCtx.imageSmoothingQuality = 'high';
    nCtx.drawImage(canvas, tf.dx, tf.dy, tf.drawW, tf.drawH);

    // Softly extrude a 4px bottom-torso strip downward if waist stops above 0.96 so torso never floats above the desk
    const normBotPx = Math.round((tf.normBottomY ?? 1.0) * outH);
    if (normBotPx < Math.round(outH * 0.96) && normBotPx > 24) {
      const stripY = Math.max(0, normBotPx - 6);
      const fillH = outH - normBotPx + 6;
      if (fillH > 0) {
        nCtx.drawImage(normCanvas, 0, stripY, outW, 4, 0, normBotPx - 2, outW, fillH);
      }
    }

    canvas.width = 0;
    canvas.height = 0;

    // Uniform bottom desk fade so torso blends smoothly behind the 3D desk across all expressions
    nCtx.globalCompositeOperation = 'destination-in';
    const botGrad = nCtx.createLinearGradient(0, 0, 0, outH);
    botGrad.addColorStop(0, 'rgba(0,0,0,1)');
    botGrad.addColorStop(0.89, 'rgba(0,0,0,1)');
    botGrad.addColorStop(1, 'rgba(0,0,0,0)');
    nCtx.fillStyle = botGrad;
    nCtx.fillRect(0, 0, outW, outH);
    nCtx.globalCompositeOperation = 'source-over';

    if (typeof nCtx.getImageData === 'function') {
      const outImg = nCtx.getImageData(0, 0, outW, outH);
      const od = outImg.data;
      for (let i = 0; i < od.length; i += 4) {
        if (od[i + 3] === 0) {
          od[i] = 0;
          od[i + 1] = 0;
          od[i + 2] = 0;
        }
      }
      nCtx.putImageData(outImg, 0, 0);
    }

    const res = finalizeCutoutOutputs(normCanvas, outW, outH, { cx: 0.5, crownY: tf.normCrownY }, outputOpts);
    return { ...res, landmarks, ...extraMeta };
  };

  // Pre-transparent PNG/WebP pass-through: keep author alpha & green eyes/jewelry untouched
  const preTrans = detectPreTransparentBorder(data, w, h);
  if (preTrans.isPreTransparent) {
    const preAlphaMask = new Float32Array(w * h);
    for (let p = 0; p < w * h; p++) {
      preAlphaMask[p] = data[p * 4 + 3] / 255;
    }
    const preLandmarks = measurePortraitLandmarks(preAlphaMask, w, h);
    return finishNormalizedCutout(preLandmarks, {
      isPreTransparent: true,
      detectedKey: 'alpha',
      preTransStats: preTrans,
    });
  }

  // Robust 4-border quartile/median background chroma stats (vignette-resilient)
  const keyStats = estimateBorderChromaStats(data, w, h, chromaHint);
  const { bgR, bgG, bgB, bgRn, bgGn, bgBn, isGreenKey, isMagentaKey } = keyStats;

  let alphaMask = new Float32Array(w * h);
  alphaMask.fill(1.0);
  const visited = new Uint8Array(w * h);
  const tol = Math.max(14, tolerance);

  function bgScore(r, g, b) {
    const sum = Math.max(1, r + g + b);
    const cDist = Math.hypot((r / sum) - bgRn, (g / sum) - bgGn, (b / sum) - bgBn);
    if (isGreenKey) {
      const ex = g - Math.max(r, b);
      const th = Math.max(16, 62 - tol * 0.65);
      if (ex > th && g > 75) return Math.min(1, (ex - th + 12) / 44);
      if (g > 48 && ex > 18 && g > r * 1.25 && g > b * 1.25 && cDist < 0.14) {
        return Math.min(1, 0.35 + (0.14 - cDist) * 4.5);
      }
      const d = Math.hypot(r - bgR, g - bgG, b - bgB);
      return d < tol * 1.65 ? Math.max(0, 1 - d / (tol * 1.65)) : 0;
    }
    if (isMagentaKey) {
      const ex = Math.min(r, b) - g;
      const th = Math.max(16, 62 - tol * 0.65);
      if (ex > th && Math.abs(r - b) < 95 && r > 85 && b > 85) return Math.min(1, (ex - th + 12) / 44);
      if (Math.min(r, b) > 52 && ex > 18 && Math.abs(r - b) < 85 && cDist < 0.14) {
        return Math.min(1, 0.35 + (0.14 - cDist) * 4.5);
      }
      const d = Math.hypot(r - bgR, g - bgG, b - bgB);
      return d < tol * 1.65 ? Math.max(0, 1 - d / (tol * 1.65)) : 0;
    }
    const d = Math.hypot(r - bgR, g - bgG, b - bgB);
    if (d <= tol * 0.72) return 1.0;
    if (d >= tol * 1.35) return 0.0;
    return 1.0 - (d - tol * 0.72) / (tol * 0.63);
  }

  // 1. Border-Seeded BFS Flood-Fill (top, sides, and bottom corners)
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;

  function seed(x, y) {
    const p = y * w + x;
    if (visited[p]) return;
    const i = p * 4;
    const sc = bgScore(data[i], data[i + 1], data[i + 2]);
    if (sc > 0.16) {
      visited[p] = 1;
      alphaMask[p] = Math.max(0, 1 - sc * 1.35);
      queue[tail++] = p;
    }
  }
  for (let x = 0; x < w; x++) { seed(x, 0); if (h > 1) seed(x, 1); }
  for (let y = 0; y < h; y++) { seed(0, y); if (w > 1) seed(w - 1, y); }
  const bCornerW = Math.max(2, Math.floor(w * 0.14));
  for (let x = 0; x < bCornerW; x++) {
    seed(x, h - 1);
    seed(w - 1 - x, h - 1);
  }

  while (head < tail) {
    const curr = queue[head++];
    const cx = curr % w;
    const cy = (curr - cx) / w;
    for (let d = 0; d < 4; d++) {
      const nx = cx + (d === 0 ? -1 : d === 1 ? 1 : 0);
      const ny = cy + (d === 2 ? -1 : d === 3 ? 1 : 0);
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const np = ny * w + nx;
      if (visited[np]) continue;
      const i = np * 4;
      const sc = bgScore(data[i], data[i + 1], data[i + 2]);
      if (sc > 0.14) {
        visited[np] = 1;
        alphaMask[np] = Math.max(0, 1 - sc * 1.38);
        queue[tail++] = np;
      }
    }
  }

  // 2. Connected-component BFS enclosed-pocket removal (protects irises, jewelry & highlights)
  const pocketStats = removeEnclosedChromaPockets(data, w, h, visited, alphaMask, keyStats);

  // 3. Edge-only feather smoothing
  for (let pass = 0; pass < featherPasses; pass++) {
    const next = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (x === 0 || x === w - 1 || y === 0 || y === h - 1) { next[p] = alphaMask[p]; continue; }
        const c = alphaMask[p];
        const nSum = alphaMask[p - 1] + alphaMask[p + 1] + alphaMask[p - w] + alphaMask[p + w] +
                     alphaMask[p - w - 1] + alphaMask[p - w + 1] + alphaMask[p + w - 1] + alphaMask[p + w + 1];
        next[p] = (c < 0.99 || nSum < 7.92) ? (c * 2.0 + nSum) / 10.0 : 1.0;
      }
    }
    alphaMask = next;
  }

  // Measure anatomical landmarks BEFORE drawing into canonical wide 1:1 canvas
  const landmarks = measurePortraitLandmarks(alphaMask, w, h);
  const sideFadePx = Math.max(10, Math.round(w * 0.045));

  // 4. Final alpha + boundary despill + conditional soft fade ONLY on clipped side edges
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const i = p * 4;
      let a = alphaMask[p];
      if (a < 0.05) a = 0;
      if (a > 0 && (isGreenKey || isMagentaKey)) {
        const nearEdge = a < 0.98 ||
          (x > 1 && alphaMask[p - 2] < 0.8) || (x < w - 2 && alphaMask[p + 2] < 0.8) ||
          (y > 1 && alphaMask[p - w * 2] < 0.8) || (y < h - 2 && alphaMask[p + w * 2] < 0.8);
        if (nearEdge) {
          const r = data[i], g = data[i + 1], b = data[i + 2];
          if (isGreenKey) {
            const lim = Math.max(r, b);
            if (g > lim + 6) data[i + 1] = Math.round(lim + (g - lim) * 0.12);
          } else if (isMagentaKey) {
            const avg = Math.round((r + b) * 0.5);
            if (Math.min(r, b) > g + 10) {
              const target = Math.min(avg, g + 12);
              data[i] = Math.round(r * 0.3 + target * 0.7);
              data[i + 2] = Math.round(b * 0.3 + target * 0.7);
            }
          }
        }
      }
      // Soften hard vertical cutoff ONLY if a sleeve/elbow was cropped against x=0 or x=w-1
      let sideFade = 1.0;
      if (landmarks?.clippedLeft && x < sideFadePx) {
        const t = x / sideFadePx;
        sideFade *= t * t * (3 - 2 * t);
      }
      if (landmarks?.clippedRight && x >= w - sideFadePx) {
        const t = (w - 1 - x) / sideFadePx;
        sideFade *= t * t * (3 - 2 * t);
      }
      data[i + 3] = Math.round(a * sideFade * 255);
    }
  }

  ctx.putImageData(imgData, 0, 0);

  return finishNormalizedCutout(landmarks, {
    isPreTransparent: false,
    detectedKey: isGreenKey ? 'green' : (isMagentaKey ? 'magenta' : 'neutral'),
    keyStats,
    pocketStats,
  });
}

export function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/**
 * Computes a safe 1:1 square crop box for any source aspect ratio (including
 * oversized or extreme panoramas / tall strips) while biasing vertical crop
 * slightly upward so heads & shoulders stay centered in frame.
 */
export function computeSafeSquareCrop(srcW, srcH, targetSize = 640) {
  const w = Math.max(1, Math.round(Number(srcW) || targetSize));
  const h = Math.max(1, Math.round(Number(srcH) || targetSize));
  const outSize = Math.max(64, Math.min(1024, Math.round(Number(targetSize) || 640)));
  const side = Math.min(w, h);
  const sx = Math.max(0, Math.round((w - side) * 0.5));
  // For tall portraits (h > w), bias crop toward top 18% so face/shoulders stay framed cleanly
  const sy = h > w
    ? Math.max(0, Math.min(h - side, Math.round((h - side) * 0.18)))
    : 0;
  return { sx, sy, sw: side, sh: side, outW: outSize, outH: outSize };
}

export function encodeCanvasToWebpDataUrl(canvas, quality = 0.86) {
  try {
    const webpUrl = canvas.toDataURL('image/webp', quality);
    if (typeof webpUrl === 'string' && webpUrl.startsWith('data:image/webp')) {
      return { dataUrl: webpUrl, mimeType: 'image/webp' };
    }
  } catch (_) {}
  const jpegUrl = canvas.toDataURL('image/jpeg', quality);
  return { dataUrl: jpegUrl, mimeType: 'image/jpeg' };
}

/**
 * Auto-crops & downscales uploaded photos (including oversized or extreme-ratio images)
 * into a 640x640 WebP (JPEG fallback if WebP unsupported) so low-RAM phones never crash.
 */
export async function compressMobilePhoto(file, targetSize = 640) {
  const rawUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const img = await loadImageElement(rawUrl);
  const crop = computeSafeSquareCrop(img.width, img.height, targetSize);

  const c = document.createElement('canvas');
  c.width = crop.outW;
  c.height = crop.outH;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.outW, crop.outH);

  const { dataUrl, mimeType } = encodeCanvasToWebpDataUrl(c, 0.86);
  c.width = 0;
  c.height = 0;
  const base64 = dataUrl.split(',')[1] || '';
  const compressedImg = await loadImageElement(dataUrl);

  return {
    id: `ref_${Date.now()}`,
    name: file.name || 'companion_reference.webp',
    base64,
    mimeType,
    dataUrl,
    width: crop.outW,
    height: crop.outH,
    imgElement: compressedImg,
    isDefault: false,
  };
}

export const DEFAULT_REFERENCE_NAME = '12107.png (Default)';
export const DEFAULT_REFERENCE_MIME = 'image/jpeg';
export const DEFAULT_REFERENCE_DATA_URL = './assets/reference.jpg';

export async function loadDefaultReferencePhoto() {
  let dataUrl = DEFAULT_REFERENCE_DATA_URL;
  let mimeType = DEFAULT_REFERENCE_MIME;
  if (!dataUrl.startsWith('data:')) {
    const res = await fetch(dataUrl);
    if (!res.ok) throw new Error(`Reference photo HTTP ${res.status}`);
    const blob = await res.blob();
    if (blob.type) mimeType = blob.type;
    dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
  const base64 = dataUrl.split(',')[1] || '';
  const imgElement = await loadImageElement(dataUrl);
  return {
    id: 'default_ref_12107',
    name: DEFAULT_REFERENCE_NAME,
    base64,
    mimeType,
    dataUrl,
    imgElement,
    isDefault: true,
  };
}

export const PREBUILT_RED_PORTRAITS = {"warm": "./assets/portraits/warm.webp", "happy": "./assets/portraits/happy.webp", "cozy": "./assets/portraits/cozy.webp", "thinking": "./assets/portraits/thinking.webp", "excited": "./assets/portraits/excited.webp", "serenity": "./assets/portraits/serenity.webp", "joy": "./assets/portraits/joy.webp", "ecstasy": "./assets/portraits/ecstasy.webp", "acceptance": "./assets/portraits/acceptance.webp", "trust": "./assets/portraits/trust.webp", "admiration": "./assets/portraits/admiration.webp", "apprehension": "./assets/portraits/apprehension.webp", "fear": "./assets/portraits/fear.webp", "terror": "./assets/portraits/terror.webp", "distraction": "./assets/portraits/distraction.webp", "surprise": "./assets/portraits/surprise.webp", "amazement": "./assets/portraits/amazement.webp", "pensiveness": "./assets/portraits/pensiveness.webp", "sadness": "./assets/portraits/sadness.webp", "grief": "./assets/portraits/grief.webp", "boredom": "./assets/portraits/boredom.webp", "disgust": "./assets/portraits/disgust.webp", "loathing": "./assets/portraits/loathing.webp", "annoyance": "./assets/portraits/annoyance.webp", "anger": "./assets/portraits/anger.webp", "rage": "./assets/portraits/rage.webp", "interest": "./assets/portraits/interest.webp", "anticipation": "./assets/portraits/anticipation.webp", "vigilance": "./assets/portraits/vigilance.webp", "love": "./assets/portraits/love.webp", "submission": "./assets/portraits/submission.webp", "awe": "./assets/portraits/awe.webp", "disappointment": "./assets/portraits/disappointment.webp", "remorse": "./assets/portraits/remorse.webp", "contempt": "./assets/portraits/contempt.webp", "aggressiveness": "./assets/portraits/aggressiveness.webp", "optimism": "./assets/portraits/optimism.webp"};
export const PREBUILT_OUTFIT_PORTRAITS = {
  "cream": {"warm": "./assets/portraits/cream_warm.webp", "happy": "./assets/portraits/cream_happy.webp", "cozy": "./assets/portraits/cream_cozy.webp", "thinking": "./assets/portraits/cream_thinking.webp", "excited": "./assets/portraits/cream_excited.webp", "serenity": "./assets/portraits/cream_serenity.webp", "joy": "./assets/portraits/cream_joy.webp", "ecstasy": "./assets/portraits/cream_ecstasy.webp", "acceptance": "./assets/portraits/cream_acceptance.webp", "trust": "./assets/portraits/cream_trust.webp", "admiration": "./assets/portraits/cream_admiration.webp", "apprehension": "./assets/portraits/cream_apprehension.webp", "fear": "./assets/portraits/cream_fear.webp", "terror": "./assets/portraits/cream_terror.webp", "distraction": "./assets/portraits/cream_distraction.webp", "surprise": "./assets/portraits/cream_surprise.webp", "amazement": "./assets/portraits/cream_amazement.webp", "pensiveness": "./assets/portraits/cream_pensiveness.webp", "sadness": "./assets/portraits/cream_sadness.webp", "grief": "./assets/portraits/cream_grief.webp", "boredom": "./assets/portraits/cream_boredom.webp", "disgust": "./assets/portraits/cream_disgust.webp", "loathing": "./assets/portraits/cream_loathing.webp", "annoyance": "./assets/portraits/cream_annoyance.webp", "anger": "./assets/portraits/cream_anger.webp", "rage": "./assets/portraits/cream_rage.webp", "interest": "./assets/portraits/cream_interest.webp", "anticipation": "./assets/portraits/cream_anticipation.webp", "vigilance": "./assets/portraits/cream_vigilance.webp", "love": "./assets/portraits/cream_love.webp", "submission": "./assets/portraits/cream_submission.webp", "awe": "./assets/portraits/cream_awe.webp", "disappointment": "./assets/portraits/cream_disappointment.webp", "remorse": "./assets/portraits/cream_remorse.webp", "contempt": "./assets/portraits/cream_contempt.webp", "aggressiveness": "./assets/portraits/cream_aggressiveness.webp", "optimism": "./assets/portraits/cream_optimism.webp"},
  "denim": {"warm": "./assets/portraits/denim_warm.webp", "happy": "./assets/portraits/denim_happy.webp", "cozy": "./assets/portraits/denim_cozy.webp", "thinking": "./assets/portraits/denim_thinking.webp", "excited": "./assets/portraits/denim_excited.webp", "serenity": "./assets/portraits/denim_serenity.webp", "joy": "./assets/portraits/denim_joy.webp", "ecstasy": "./assets/portraits/denim_ecstasy.webp", "acceptance": "./assets/portraits/denim_acceptance.webp", "trust": "./assets/portraits/denim_trust.webp", "admiration": "./assets/portraits/denim_admiration.webp", "apprehension": "./assets/portraits/denim_apprehension.webp", "fear": "./assets/portraits/denim_fear.webp", "terror": "./assets/portraits/denim_terror.webp", "distraction": "./assets/portraits/denim_distraction.webp", "surprise": "./assets/portraits/denim_surprise.webp", "amazement": "./assets/portraits/denim_amazement.webp", "pensiveness": "./assets/portraits/denim_pensiveness.webp", "sadness": "./assets/portraits/denim_sadness.webp", "grief": "./assets/portraits/denim_grief.webp", "boredom": "./assets/portraits/denim_boredom.webp", "disgust": "./assets/portraits/denim_disgust.webp", "loathing": "./assets/portraits/denim_loathing.webp", "annoyance": "./assets/portraits/denim_annoyance.webp", "anger": "./assets/portraits/denim_anger.webp", "rage": "./assets/portraits/denim_rage.webp", "interest": "./assets/portraits/denim_interest.webp", "anticipation": "./assets/portraits/denim_anticipation.webp", "vigilance": "./assets/portraits/denim_vigilance.webp", "love": "./assets/portraits/denim_love.webp", "submission": "./assets/portraits/denim_submission.webp", "awe": "./assets/portraits/denim_awe.webp", "disappointment": "./assets/portraits/denim_disappointment.webp", "remorse": "./assets/portraits/denim_remorse.webp", "contempt": "./assets/portraits/denim_contempt.webp", "aggressiveness": "./assets/portraits/denim_aggressiveness.webp", "optimism": "./assets/portraits/denim_optimism.webp"},
  "green": {"warm": "./assets/portraits/green_warm.webp", "happy": "./assets/portraits/green_happy.webp", "cozy": "./assets/portraits/green_cozy.webp", "thinking": "./assets/portraits/green_thinking.webp", "excited": "./assets/portraits/green_excited.webp", "serenity": "./assets/portraits/green_serenity.webp", "joy": "./assets/portraits/green_joy.webp", "ecstasy": "./assets/portraits/green_ecstasy.webp", "acceptance": "./assets/portraits/green_acceptance.webp", "trust": "./assets/portraits/green_trust.webp", "admiration": "./assets/portraits/green_admiration.webp", "apprehension": "./assets/portraits/green_apprehension.webp", "fear": "./assets/portraits/green_fear.webp", "terror": "./assets/portraits/green_terror.webp", "distraction": "./assets/portraits/green_distraction.webp", "surprise": "./assets/portraits/green_surprise.webp", "amazement": "./assets/portraits/green_amazement.webp", "pensiveness": "./assets/portraits/green_pensiveness.webp", "sadness": "./assets/portraits/green_sadness.webp", "grief": "./assets/portraits/green_grief.webp", "boredom": "./assets/portraits/green_boredom.webp", "disgust": "./assets/portraits/green_disgust.webp", "loathing": "./assets/portraits/green_loathing.webp", "annoyance": "./assets/portraits/green_annoyance.webp", "anger": "./assets/portraits/green_anger.webp", "rage": "./assets/portraits/green_rage.webp", "interest": "./assets/portraits/green_interest.webp", "anticipation": "./assets/portraits/green_anticipation.webp", "vigilance": "./assets/portraits/green_vigilance.webp", "love": "./assets/portraits/green_love.webp", "submission": "./assets/portraits/green_submission.webp", "awe": "./assets/portraits/green_awe.webp", "disappointment": "./assets/portraits/green_disappointment.webp", "remorse": "./assets/portraits/green_remorse.webp", "contempt": "./assets/portraits/green_contempt.webp", "aggressiveness": "./assets/portraits/green_aggressiveness.webp", "optimism": "./assets/portraits/green_optimism.webp"}
};

export function getPrebuiltPortraitUrl(outfitKey, exprKey) {
  if (outfitKey === 'red') return PREBUILT_RED_PORTRAITS[exprKey] || null;
  return PREBUILT_OUTFIT_PORTRAITS[outfitKey]?.[exprKey] || null;
}

export function hasPrebuiltRedPortrait(outfitKey, exprKey) {
  // Never leak Alice's prebuilt portraits onto a custom character slot or custom uploaded reference photo
  if (state.activeCharacterId && state.activeCharacterId !== 'alice') return false;
  if (state.referencePhoto && !state.referencePhoto.isDefault) return false;
  return Boolean(getPrebuiltPortraitUrl(outfitKey, exprKey));
}

const inFlightPrebuiltHydrations = new Map();

export async function hydratePrebuiltRedPortrait(exprKey, outfitKey = 'red') {
  if (!hasPrebuiltRedPortrait(outfitKey, exprKey)) return null;
  const url = getPrebuiltPortraitUrl(outfitKey, exprKey);
  if (!url) return null;
  const cacheKey = getCacheKey(outfitKey, exprKey);
  if (expressionCache.has(cacheKey)) return expressionCache.get(cacheKey);
  if (inFlightPrebuiltHydrations.has(cacheKey)) {
    return inFlightPrebuiltHydrations.get(cacheKey);
  }

  const job = (async () => {
    const chromaKey = resolveOutfitMeta(state.characterProfile, outfitKey)?.chromaKey || 'green';
    const img = await loadImageElement(url);
    if (typeof img.decode === 'function') {
      try { await img.decode(); } catch (_) {}
    }
    // Skip redundant synchronous WebP + JPEG thumbnail encoding for prebuilt portraits
    // (direct prebuilt URL already serves instant thumbnails) and omit rawImage to keep mobile RAM lean!
    const processed = processPortraitCutout(
      img,
      state.cutoutAlgo,
      state.tolerance,
      state.feather,
      chromaKey,
      { encodeWebp: false, generateThumb: false },
    );
    const entry = {
      prebuiltUrl: url,
      chromaHint: chromaKey,
      texture: processed.texture,
      thumbUrl: url,
      aspect: processed.aspect,
      isAI: true,
      isPrebuilt: true,
    };
    expressionCache.set(cacheKey, entry);
    return entry;
  })();

  inFlightPrebuiltHydrations.set(cacheKey, job);
  try {
    return await job;
  } finally {
    if (inFlightPrebuiltHydrations.get(cacheKey) === job) {
      inFlightPrebuiltHydrations.delete(cacheKey);
    }
  }
}

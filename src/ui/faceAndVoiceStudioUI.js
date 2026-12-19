// ============================================================================
// Face Lock, 37-Expression Plutchik Studio, Companion Identity & Voice Pack UI
// ============================================================================
import {
  EXPRESSIONS,
  PLUTCHIK_PETALS,
  PLUTCHIK_EXPRESSIONS,
  ALL_EXPRESSIONS,
  EXPRESSION_MAP,
  escapeHtmlText,
} from '../character/aliceCatalog.js';
import {
  state,
  appHooks,
  getActiveCharacterId,
  getActiveCharacterProfile,
  isCustomCharacterActive,
  listCharacterProfiles,
  expressionCache,
  getCacheKey,
  getActiveExpressionList,
} from '../character/statePersistence.js';
import {
  getPrebuiltPortraitUrl,
  hasPrebuiltRedPortrait,
} from '../character/portraitPipeline.js';
import {
  generateExpressionPortrait,
  selectExpression,
  switchActiveCharacterAndHydrate,
} from '../character/portraitController.js';
import {
  audioEngine,
  PREBUILT_VOICE_CLIPS,
  ALL_VOICE_SLOTS,
  customVoiceClips,
  resolveVoiceSlot,
  deleteCustomVoiceClipFromDB,
  invalidateVoiceBufferForKey,
} from '../audio/voiceAndLofiAudio.js';
import { showToast } from './toastAndOverlaysUI.js';
import {
  renderOutfitPickerUI,
  closeOutfitCrudEditor,
} from './characterStudioV2UI.js';
import { renderBioCardUI } from './personaAndMemoryUI.js';

let _exprUiRenderTimer = null;
let pendingVoiceSlotKey = null;

export function getPendingVoiceSlotKey() {
  return pendingVoiceSlotKey;
}

export function setPendingVoiceSlotKey(key) {
  pendingVoiceSlotKey = key;
}

export function renderPlutchikWheelSVG() {
  const svg = document.getElementById('plutchik-svg');
  if (!svg) return;

  svg.setAttribute?.('viewBox', '0 0 480 480');
  const cx = 240;
  const cy = 240;
  const degToRad = (d) => (d * Math.PI) / 180;
  const pt = (r, deg) => [cx + r * Math.cos(degToRad(deg)), cy + r * Math.sin(degToRad(deg))];
  const uprightAngle = (deg) => {
    let r = (((deg + 180) % 360) + 360) % 360 - 180;
    if (r > 90) r -= 180;
    if (r < -90) r += 180;
    return r;
  };

  function sectorPath(rIn, rOut, aStart, aEnd) {
    const [x1, y1] = pt(rIn, aStart);
    const [x2, y2] = pt(rOut, aStart);
    const [x3, y3] = pt(rOut, aEnd);
    const [x4, y4] = pt(rIn, aEnd);
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} A ${rOut} ${rOut} 0 0 1 ${x3.toFixed(1)} ${y3.toFixed(1)} L ${x4.toFixed(1)} ${y4.toFixed(1)} A ${rIn} ${rIn} 0 0 0 ${x1.toFixed(1)} ${y1.toFixed(1)} Z`;
  }

  function tipPath(rIn, rMid, rTip, aStart, aMid, aEnd) {
    const [x1, y1] = pt(rIn, aStart);
    const [x2, y2] = pt(rMid, aStart);
    const [xt, yt] = pt(rTip, aMid);
    const [x3, y3] = pt(rMid, aEnd);
    const [x4, y4] = pt(rIn, aEnd);
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} Q ${x2.toFixed(1)} ${y2.toFixed(1)} ${xt.toFixed(1)} ${yt.toFixed(1)} Q ${x3.toFixed(1)} ${y3.toFixed(1)} ${x3.toFixed(1)} ${y3.toFixed(1)} L ${x4.toFixed(1)} ${y4.toFixed(1)} A ${rIn} ${rIn} 0 0 0 ${x1.toFixed(1)} ${y1.toFixed(1)} Z`;
  }

  let out = `
    <circle cx="${cx}" cy="${cy}" r="180" fill="rgba(255,255,255,0.035)" stroke="rgba(255,255,255,0.10)" stroke-width="1" />
    <circle cx="${cx}" cy="${cy}" r="204" fill="none" stroke="rgba(255,232,214,0.16)" stroke-width="1" stroke-dasharray="3 4" />`;

  const tiers = [
    { tier: 'intense', rIn: 22, rOut: 82, rText: 53, fontSize: 8.0, radial: true },
    { tier: 'primary', rIn: 84, rOut: 132, rText: 108, fontSize: 8.0, radial: false },
    { tier: 'mild', rIn: 134, rOut: 164, rTip: 178, rText: 151, fontSize: 7.8, radial: false },
  ];

  PLUTCHIK_PETALS.forEach((petal) => {
    const a0 = petal.angle - 17;
    const a1 = petal.angle + 17;

    tiers.forEach((tInfo) => {
      const expr = PLUTCHIK_EXPRESSIONS.find((e) => e.petal === petal.id && e.tier === tInfo.tier);
      if (!expr) return;
      const selected = state.expression === expr.key;
      const cKey = getCacheKey(state.outfit, expr.key);
      const cached = expressionCache.has(cKey) || Boolean(expressionCache.hasGenerated?.(cKey)) || hasPrebuiltRedPortrait(state.outfit, expr.key);
      const d = tInfo.tier === 'mild'
        ? tipPath(tInfo.rIn, tInfo.rOut, tInfo.rTip, a0, petal.angle, a1)
        : sectorPath(tInfo.rIn, tInfo.rOut, a0, a1);
      const [tx, ty] = pt(tInfo.rText, petal.angle);
      const rot = tInfo.radial ? uprightAngle(petal.angle) : uprightAngle(petal.angle + 90);
      const darkText = !(tInfo.tier === 'intense' && ['sadness', 'disgust', 'anger', 'fear', 'surprise'].includes(petal.id));
      out += `
        <g data-wheel-expr="${expr.key}" role="button" tabindex="0" aria-pressed="${selected}" aria-label="${expr.label} (${petal.name}, ${tInfo.tier})">
          <path d="${d}" fill="${expr.color}" fill-opacity="${selected ? 1 : 0.9}"
            stroke="${cached && !selected ? '#6ee7b7' : 'rgba(20,16,24,0.75)'}"
            stroke-width="${cached && !selected ? 1.7 : 1.1}"
            class="plutchik-seg ${selected ? 'selected' : ''}" />
          <text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" dominant-baseline="central" text-anchor="middle"
            transform="rotate(${rot.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)})"
            font-size="${tInfo.fontSize}" font-weight="${selected ? '700' : '600'}"
            fill="${darkText ? '#17121b' : '#ffffff'}" pointer-events="none">${expr.label}</text>
        </g>`;
    });
  });

  out += `<circle cx="${cx}" cy="${cy}" r="20" fill="rgba(20,16,24,0.88)" stroke="rgba(255,232,214,0.22)" stroke-width="1.2" />`;

  // 8 primary dyad pills rendered AFTER petals on outer ring r = 204
  const dyadRadius = 204;
  const pillH = 18;
  PLUTCHIK_EXPRESSIONS.filter((e) => e.tier === 'dyad').forEach((dyad) => {
    const [dx, dy] = pt(dyadRadius, dyad.angle);
    const selected = state.expression === dyad.key;
    const cKey = getCacheKey(state.outfit, dyad.key);
    const cached = expressionCache.has(cKey) || Boolean(expressionCache.hasGenerated?.(cKey)) || hasPrebuiltRedPortrait(state.outfit, dyad.key);
    const pillW = Math.max(48, dyad.label.length * 5.0 + 12);
    const px = Math.max(4, Math.min(476 - pillW, dx - pillW / 2));
    const py = Math.max(4, Math.min(458, dy - pillH / 2));
    const textX = px + pillW / 2;
    const textY = py + pillH / 2;
    out += `
      <g class="plutchik-dyad-btn" data-wheel-expr="${dyad.key}" role="button" tabindex="0" aria-pressed="${selected}" aria-label="${dyad.label} (${dyad.combo})">
        <rect x="${px.toFixed(1)}" y="${py.toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH}" rx="9"
          fill="${selected ? '#e84e68' : 'rgba(20,16,24,0.88)'}"
          stroke="${selected ? '#ffffff' : cached ? '#6ee7b7' : 'rgba(255,232,214,0.32)'}"
          stroke-width="${selected ? 1.8 : 1}" />
        <text x="${textX.toFixed(1)}" y="${textY.toFixed(1)}" dominant-baseline="central" text-anchor="middle" font-size="7.8" font-weight="${selected ? '700' : '600'}" fill="${selected ? '#ffffff' : '#f7ece4'}" pointer-events="none">${dyad.label}</text>
      </g>`;
  });

  svg.innerHTML = out;
  svg.querySelectorAll('[data-wheel-expr]').forEach((node) => {
    const activate = () => selectExpression(node.dataset.wheelExpr, { generateIfMissing: false });
    node.addEventListener('click', activate);
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activate();
      }
    });
  });

  const activeMeta = EXPRESSION_MAP[state.expression] || PLUTCHIK_EXPRESSIONS[0];
  const dot = document.getElementById('plutchik-active-dot');
  const nameEl = document.getElementById('plutchik-active-name');
  const metaEl = document.getElementById('plutchik-active-meta');
  if (dot) dot.style.background = activeMeta.color || '#f47284';
  if (nameEl) nameEl.textContent = `${activeMeta.emoji} ${activeMeta.label}`;
  if (metaEl) {
    if (activeMeta.tier === 'dyad') {
      metaEl.textContent = `Dyad • ${activeMeta.combo}`;
    } else if (activeMeta.petal) {
      const pName = activeMeta.petal.charAt(0).toUpperCase() + activeMeta.petal.slice(1);
      const tName = activeMeta.tier.charAt(0).toUpperCase() + activeMeta.tier.slice(1);
      metaEl.textContent = `${pName} Petal • ${tName} Intensity`;
    } else {
      metaEl.textContent = 'Signature Desk Pose';
    }
  }
}

export function updateExpandedModeUI() {
  const title = document.getElementById('pack-section-title');
  const grid = document.getElementById('studio-expr-grid');

  if (title) title.textContent = '3. All 37 Expressions';
  if (grid) {
    grid.className = state.wheelFilter === 'signature' ? 'grid grid-cols-5 gap-1.5' : 'grid grid-cols-4 gap-1.5';
  }

  document.querySelectorAll('.wheel-filter-btn').forEach((b) => {
    const active = b.dataset.wheelFilter === state.wheelFilter;
    b.classList.toggle('active', active);
    b.classList.toggle('text-amber-100/75', !active);
  });
}

export function updateExpressionSelectionUI() {
  const activeKey = state.expression;
  document.querySelectorAll('#quick-expr-scroll [data-expr-pill]').forEach((el) => {
    const on = el.dataset.exprPill === activeKey;
    el.setAttribute('aria-pressed', String(on));
    el.classList.toggle('bg-rose-500/35', on);
    el.classList.toggle('border-rose-300/70', on);
    el.classList.toggle('text-white', on);
    el.classList.toggle('shadow', on);
    el.classList.toggle('bg-white/[0.05]', !on);
    el.classList.toggle('border-white/10', !on);
    el.classList.toggle('text-amber-100/85', !on);
  });
  document.querySelectorAll('#selfie-expr-bar [data-selfie-expr]').forEach((el) => {
    const on = el.dataset.selfieExpr === activeKey;
    el.setAttribute('aria-pressed', String(on));
    el.classList.toggle('bg-rose-500/85', on);
    el.classList.toggle('border-rose-200', on);
    el.classList.toggle('text-white', on);
    el.classList.toggle('bg-black/55', !on);
    el.classList.toggle('border-white/20', !on);
    el.classList.toggle('text-white/85', !on);
  });
  document.querySelectorAll('#studio-expr-grid [data-studio-card]').forEach((card) => {
    const on = card.dataset.studioCard === activeKey;
    const isGenCard = card.dataset.generated === 'true';
    card.classList.toggle('border-rose-400', on);
    card.classList.toggle('ring-1', on);
    card.classList.toggle('ring-rose-400/60', on);
    card.classList.toggle('border-emerald-300/45', !on && isGenCard);
    card.classList.toggle('border-white/12', !on && !isGenCard);
  });
  document.querySelectorAll('#studio-expr-grid [data-studio-lbl]').forEach((lbl) => {
    const on = lbl.dataset.studioLbl === activeKey;
    lbl.classList.toggle('text-rose-200', on);
    lbl.classList.toggle('text-amber-100/70', !on);
  });
  if (state.activeSheet === 'face') {
    renderPlutchikWheelSVG();
  }
}

export function scheduleExpressionUIRender(delayMs = 120) {
  if (_exprUiRenderTimer) clearTimeout(_exprUiRenderTimer);
  _exprUiRenderTimer = setTimeout(() => {
    _exprUiRenderTimer = null;
    renderAllExpressionUIs();
  }, Math.max(16, Number(delayMs) || 120));
}

export function renderAllExpressionUIs() {
  const quickStrip = document.getElementById('quick-expr-scroll');
  const studioGrid = document.getElementById('studio-expr-grid');
  const selfieBar = document.getElementById('selfie-expr-bar');
  if (!quickStrip || !studioGrid || !selfieBar) return;

  const prevQuickScroll = quickStrip.scrollLeft;
  const prevSelfieScroll = selfieBar.scrollLeft;

  quickStrip.innerHTML = '';
  studioGrid.innerHTML = '';
  selfieBar.innerHTML = '';

  updateExpandedModeUI();
  renderPlutchikWheelSVG();

  const allActive = getActiveExpressionList();
  let gridList;
  if (state.wheelFilter === 'signature') {
    gridList = EXPRESSIONS;
  } else if (state.wheelFilter === 'all') {
    gridList = ALL_EXPRESSIONS;
  } else {
    gridList = PLUTCHIK_EXPRESSIONS.filter((e) => e.tier === state.wheelFilter);
  }

  const isCustom = isCustomCharacterActive();
  const customFallbackThumb = isCustom ? (state.referencePhoto?.dataUrl || null) : null;

  let aiReadyCount = 0;
  allActive.forEach((expr) => {
    const key = getCacheKey(state.outfit, expr.key);
    if (expressionCache.has(key) || expressionCache.hasGenerated?.(key) || hasPrebuiltRedPortrait(state.outfit, expr.key)) {
      aiReadyCount++;
    }
  });

  const wheelChip = document.createElement('button');
  wheelChip.type = 'button';
  wheelChip.setAttribute('aria-label', 'Open Plutchik emotion wheel');
  wheelChip.className = 'tap-btn shrink-0 px-2.5 py-1.5 rounded-full border border-amber-300/45 bg-amber-500/20 text-xs font-semibold text-amber-100 flex items-center gap-1';
  wheelChip.innerHTML = '<span aria-hidden="true">🎡</span><span>Wheel</span>';
  wheelChip.addEventListener('click', () => {
    audioEngine.playClick(720);
    appHooks.setActiveSheet?.('face');
  });
  quickStrip.appendChild(wheelChip);

  allActive.forEach((expr) => {
    const key = getCacheKey(state.outfit, expr.key);
    const inCache = expressionCache.has(key);
    const isUserGenerated = Boolean(expressionCache.hasGenerated?.(key));
    const genRec = isUserGenerated ? expressionCache.getGenerated?.(key) : null;
    const cachedThumb = expressionCache.getThumb?.(key) || genRec?.thumbUrl || genRec?.dataUrl || null;
    const prebuilt = hasPrebuiltRedPortrait(state.outfit, expr.key);
    const isReady = Boolean(inCache || isUserGenerated || prebuilt);
    const isGen = state.generatingSlots.has(key);
    const isActive = state.expression === expr.key;
    const thumbSrc = cachedThumb || (prebuilt ? getPrebuiltPortraitUrl(state.outfit, expr.key) : customFallbackThumb);

    const pill = document.createElement('button');
    pill.type = 'button';
    pill.dataset.exprPill = expr.key;
    pill.dataset.generated = isUserGenerated ? 'true' : 'false';
    pill.setAttribute('aria-pressed', String(isActive));
    pill.className = `tap-btn shrink-0 pl-1 pr-2.5 py-1 rounded-full border flex items-center gap-1.5 text-xs font-medium ${
      isActive
        ? 'bg-rose-500/35 border-rose-300/70 text-white shadow'
        : 'bg-white/[0.05] border-white/10 text-amber-100/85'
    }`;
    const dotStyle = expr.color ? `box-shadow: inset 0 0 0 1.5px ${expr.color};` : '';
    const avatarContent = thumbSrc
      ? `<img src="${thumbSrc}" alt="" class="w-full h-full object-cover" />`
      : `<span class="text-xs leading-none" aria-hidden="true">${expr.emoji}</span>`;
    pill.innerHTML = `
      <span class="relative w-6 h-6 rounded-full overflow-hidden border ${isReady ? 'border-emerald-300/75' : 'border-white/25'} shrink-0 flex items-center justify-center bg-[#1c1522]" style="${dotStyle}">
        ${avatarContent}
        ${isGen ? '<span class="absolute inset-0 bg-black/60 flex items-center justify-center"><span class="w-3.5 h-3.5 rounded-full border-2 border-transparent border-t-rose-400 ring-spin"></span></span>' : ''}
      </span>
      <span>${expr.label}</span>
    `;
    pill.addEventListener('click', () => selectExpression(expr.key, { generateIfMissing: false }));
    quickStrip.appendChild(pill);

    const sBtn = document.createElement('button');
    sBtn.type = 'button';
    sBtn.dataset.selfieExpr = expr.key;
    sBtn.setAttribute('aria-pressed', String(isActive));
    sBtn.className = `tap-btn shrink-0 px-2.5 py-1.5 rounded-full text-xs font-semibold backdrop-blur-md border flex items-center gap-1 ${
      isActive ? 'bg-rose-500/85 border-rose-200 text-white' : 'bg-black/55 border-white/20 text-white/85'
    }`;
    sBtn.innerHTML = `<span aria-hidden="true">${expr.emoji}</span><span>${expr.label}</span>`;
    sBtn.addEventListener('click', () => selectExpression(expr.key, { generateIfMissing: false }));
    selfieBar.appendChild(sBtn);
  });

  gridList.forEach((expr) => {
    const key = getCacheKey(state.outfit, expr.key);
    const inCache = expressionCache.has(key);
    const isUserGenerated = Boolean(expressionCache.hasGenerated?.(key));
    const genRec = isUserGenerated ? expressionCache.getGenerated?.(key) : null;
    const cachedThumb = expressionCache.getThumb?.(key) || genRec?.thumbUrl || genRec?.dataUrl || null;
    const prebuilt = hasPrebuiltRedPortrait(state.outfit, expr.key);
    const isReady = Boolean(inCache || isUserGenerated || prebuilt);
    const isGen = state.generatingSlots.has(key);
    const isFailed = state.failedSlots.has(key);
    const isActive = state.expression === expr.key;
    const thumbSrc = cachedThumb || (prebuilt ? getPrebuiltPortraitUrl(state.outfit, expr.key) : customFallbackThumb);

    const slotWrap = document.createElement('div');
    slotWrap.className = 'flex flex-col items-center gap-1';

    const card = document.createElement('div');
    card.dataset.studioCard = expr.key;
    card.dataset.generated = isUserGenerated ? 'true' : 'false';
    card.className = `relative w-full aspect-[3/4] rounded-xl overflow-hidden border bg-[#1a1420] ${
      isActive
        ? 'border-rose-400 ring-1 ring-rose-400/60'
        : (isUserGenerated ? 'border-emerald-300/45' : 'border-white/12')
    }`;

    const mainTap = document.createElement('button');
    mainTap.type = 'button';
    mainTap.setAttribute(
      'aria-label',
      `${expr.label} expression${isUserGenerated ? ' (Generated ✓)' : isReady ? '' : ' (generate AI portrait)'}`,
    );
    mainTap.className = 'tap-btn w-full h-full relative flex items-center justify-center';
    if (thumbSrc) {
      mainTap.innerHTML = `<img src="${thumbSrc}" alt="${expr.label}" class="w-full h-full object-cover ${isReady ? '' : 'opacity-70'}" />`;
    } else {
      const tintBg = expr.color ? `background: radial-gradient(circle at 50% 38%, ${expr.color}40, #1a1420 78%);` : '';
      mainTap.innerHTML = `<div class="w-full h-full flex items-center justify-center text-2xl" aria-hidden="true" style="${tintBg}">${expr.emoji}</div>`;
    }
    if (isUserGenerated && !isGen) {
      mainTap.innerHTML += `<span data-generated-badge="true" class="absolute bottom-1 inset-x-1 font-semibold py-0.5 px-1 rounded bg-black/75 border border-emerald-400/40 text-emerald-200 text-center leading-tight truncate" style="font-size:10px;line-height:1.15;">Generated ✓</span>`;
    } else if (!isReady && !isGen) {
      mainTap.innerHTML += `<span class="absolute bottom-1 inset-x-1 text-xs font-semibold py-0.5 rounded bg-black/70 text-amber-100 text-center leading-tight">${isFailed ? 'Retry' : 'Gen'}</span>`;
    }
    if (isGen) {
      mainTap.innerHTML += `<div class="absolute inset-0 bg-black/60 flex items-center justify-center"><div class="w-5 h-5 rounded-full border-2 border-transparent border-t-rose-400 border-r-amber-300 ring-spin"></div></div>`;
    }
    mainTap.addEventListener('click', () => selectExpression(expr.key, { generateIfMissing: true }));
    card.appendChild(mainTap);

    if (!isGen && state.refUseMode === 'ai' && (isReady || isFailed)) {
      const regen = document.createElement('button');
      regen.type = 'button';
      regen.className = `tap-btn absolute top-1 right-1 w-6 h-6 rounded-full text-xs text-white flex items-center justify-center shadow ${
        isFailed ? 'bg-rose-600' : 'bg-black/70 border border-white/25'
      }`;
      const actionTitle = isFailed ? `Retry ${expr.label}` : `Regenerate ${expr.label}`;
      regen.title = actionTitle;
      regen.setAttribute('aria-label', actionTitle);
      regen.textContent = '↻';
      regen.addEventListener('click', (e) => {
        e.stopPropagation();
        state.expression = expr.key;
        audioEngine.playClick(760);
        generateExpressionPortrait(state.outfit, expr.key, { force: true, applyImmediately: true }).catch(() => {
          showToast(`⚠️ Failed to generate ${expr.label} — tap ↻ to retry`);
        });
      });
      card.appendChild(regen);
    }

    slotWrap.appendChild(card);
    const lbl = document.createElement('span');
    lbl.dataset.studioLbl = expr.key;
    lbl.className = `text-xs font-medium truncate w-full text-center leading-tight ${isActive ? 'text-rose-200' : 'text-amber-100/70'}`;
    lbl.textContent = expr.label;
    slotWrap.appendChild(lbl);
    studioGrid.appendChild(slotWrap);
  });

  quickStrip.scrollLeft = prevQuickScroll;
  selfieBar.scrollLeft = prevSelfieScroll;
  const readyCountEl = document.getElementById('pack-ready-count');
  if (readyCountEl) readyCountEl.textContent = `${aiReadyCount}/${allActive.length} AI Ready`;
}

export function renderCharacterSwitcherUI() {
  const listEl = document.getElementById('character-switcher-list');
  const editorEl = document.getElementById('char-profile-editor');
  const nameInp = document.getElementById('char-name-input');
  const personaInp = document.getElementById('char-persona-input');
  const delBtn = document.getElementById('btn-delete-char');
  if (!listEl) return;

  const activeId = getActiveCharacterId();
  const profiles = listCharacterProfiles();
  listEl.innerHTML = '';

  profiles.forEach((prof) => {
    const active = prof.id === activeId;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.characterId = prof.id;
    btn.setAttribute('aria-pressed', String(active));
    btn.className = `tap-btn shrink-0 px-2.5 py-1 rounded-full border text-xs font-semibold flex items-center gap-1 ${
      active
        ? 'bg-rose-500/35 border-rose-300/70 text-white'
        : 'bg-white/[0.06] border-white/12 text-amber-100/80'
    }`;
    btn.textContent = `${prof.id === 'alice' ? '👩🏻' : '✨'} ${prof.name}`;
    btn.addEventListener('click', async () => {
      if (prof.id === getActiveCharacterId()) return;
      audioEngine.playClick(720);
      await switchActiveCharacterAndHydrate(prof.id);
      showToast(`Switched to ${prof.name}`);
    });
    listEl.appendChild(btn);
  });

  const activeProf = getActiveCharacterProfile();
  const isCustom = activeProf.id !== 'alice';
  const appearInp = document.getElementById('char-appearance-input');
  if (editorEl) editorEl.classList.toggle('hidden', !isCustom);
  if (nameInp && document.activeElement !== nameInp) nameInp.value = activeProf.name;
  if (personaInp && document.activeElement !== personaInp) personaInp.value = activeProf.personaPrompt || '';
  if (appearInp && document.activeElement !== appearInp) appearInp.value = activeProf.appearancePrompt || '';
  if (delBtn) delBtn.classList.toggle('hidden', !isCustom);
  closeOutfitCrudEditor();
  renderOutfitPickerUI(state.outfit);
}

export function updateCharacterIdentityUI() {
  const prof = getActiveCharacterProfile();
  const name = prof?.name || 'Alice';
  const topName = document.getElementById('top-char-name');
  const chatName = document.getElementById('chat-char-name');
  const speechName = document.getElementById('speech-char-name');
  const memHeading = document.getElementById('memory-list-heading');
  const chatInp = document.getElementById('chat-input');

  if (topName) topName.textContent = `${name}'s Room`;
  if (chatName) chatName.textContent = name;
  if (speechName) speechName.textContent = name;
  if (memHeading) memHeading.textContent = `What ${name} Remembers`;
  if (chatInp) chatInp.placeholder = `Message ${name}... (*italic*, **bold**)`;
  renderCharacterSwitcherUI();
  renderBioCardUI();
}

export function updateReferenceUI() {
  const ref = state.referencePhoto;
  const topThumb = document.getElementById('top-ref-thumb');
  const topEmoji = document.getElementById('top-ref-emoji');
  const topDot = document.getElementById('top-lock-dot');
  const uploadCard = document.getElementById('ref-upload-card');
  const restoreBtn = document.getElementById('btn-restore-default-ref');
  const activeCard = document.getElementById('ref-active-card');
  const badge = document.getElementById('face-lock-badge');
  const chatAv = document.getElementById('chat-header-avatar');

  if (ref) {
    if (topThumb) { topThumb.src = ref.dataUrl; topThumb.classList.remove('hidden'); }
    if (topEmoji) topEmoji.classList.add('hidden');
    if (topDot) topDot.className = 'w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0';
    uploadCard?.classList.add('hidden');
    if (restoreBtn) restoreBtn.classList.add('hidden');
    activeCard?.classList.remove('hidden');
    if (badge) {
      badge.classList.remove('hidden');
      badge.classList.add('inline-flex', 'items-center', 'gap-1');
    }
    const prevImg = document.getElementById('ref-preview-img');
    const fileNameEl = document.getElementById('ref-file-name');
    const studioSub = document.getElementById('studio-sub');
    if (prevImg) prevImg.src = ref.dataUrl;
    if (fileNameEl) fileNameEl.textContent = ref.name;
    if (studioSub) {
      studioSub.textContent = state.refUseMode === 'ai' ? 'Face Lock Active • AI Reference' : 'Showing Direct Photo Cutout';
    }
    if (chatAv) chatAv.innerHTML = `<img src="${ref.dataUrl}" class="w-full h-full object-cover" alt="" />`;
  } else {
    topThumb?.classList.add('hidden');
    topEmoji?.classList.remove('hidden');
    if (topDot) topDot.className = 'w-2 h-2 rounded-full bg-rose-400 shrink-0';
    uploadCard?.classList.remove('hidden');
    if (restoreBtn) restoreBtn.classList.toggle('hidden', getActiveCharacterId() === 'alice');
    activeCard?.classList.add('hidden');
    if (badge) {
      badge.classList.add('hidden');
      badge.classList.remove('inline-flex', 'items-center', 'gap-1');
    }
    const studioSub = document.getElementById('studio-sub');
    if (studioSub) studioSub.textContent = 'Attach a photo or describe appearance for AI portraits';
    if (chatAv) chatAv.textContent = '👩🏻';
  }

  const clearRefBtn = document.getElementById('btn-clear-ref');
  if (clearRefBtn) {
    const isCustomSlot = getActiveCharacterId() !== 'alice';
    clearRefBtn.textContent = isCustomSlot ? 'Remove Photo' : 'Alice Default';
    clearRefBtn.title = isCustomSlot
      ? 'Remove reference photo from this companion (keeps slot intact)'
      : "Restore Alice's default reference photo";
  }

  document.querySelectorAll('.ref-mode-btn').forEach((b) => {
    const active = b.dataset.refMode === state.refUseMode;
    b.classList.toggle('active', active);
    b.classList.toggle('text-amber-100/75', !active);
  });
  updateCharacterIdentityUI();
  renderAllExpressionUIs();
}

export function updateOutfitUI(key) {
  renderOutfitPickerUI(key);
  renderAllExpressionUIs();
}

export function setStudioTab(tab = 'face') {
  const nextTab = tab === 'voice' ? 'voice' : 'face';
  state.studioTab = nextTab;
  const facePanel = document.getElementById('studio-panel-face');
  const voicePanel = document.getElementById('studio-panel-voice');
  if (facePanel) facePanel.classList.toggle('hidden', nextTab !== 'face');
  if (voicePanel) voicePanel.classList.toggle('hidden', nextTab !== 'voice');

  document.querySelectorAll('.studio-tab-btn').forEach((btn) => {
    const active = btn.dataset.studioTab === nextTab;
    btn.classList.toggle('active', active);
    btn.classList.toggle('text-amber-100/75', !active);
    btn.setAttribute('aria-selected', String(active));
  });

  if (nextTab === 'voice') {
    updateVoiceControlsUI();
    renderVoiceStudioUI();
  }
}

export function updateVoiceControlsUI() {
  const enabled = Boolean(state.voiceEnabled);
  const volPct = Math.round(Math.max(0.1, Math.min(1.0, Number(state.voiceVolume ?? 0.50))) * 100);

  const chatBtn = document.getElementById('btn-toggle-voice-chat');
  if (chatBtn) {
    chatBtn.textContent = enabled ? '🔊' : '🔇';
    chatBtn.setAttribute('aria-pressed', String(enabled));
    chatBtn.classList.toggle('bg-rose-500/25', enabled);
    chatBtn.classList.toggle('border-rose-300/40', enabled);
    chatBtn.classList.toggle('text-amber-50', enabled);
    chatBtn.classList.toggle('bg-white/[0.07]', !enabled);
    chatBtn.classList.toggle('border-white/10', !enabled);
    chatBtn.classList.toggle('text-amber-100/60', !enabled);
  }

  const studioToggle = document.getElementById('btn-toggle-voice-studio');
  const studioTrack = document.getElementById('voice-toggle-track');
  if (studioToggle) studioToggle.setAttribute('aria-checked', String(enabled));
  if (studioTrack) studioTrack.classList.toggle('on', enabled);

  const mixerToggle = document.getElementById('btn-toggle-voice-mixer');
  const mixerLbl = document.getElementById('voice-mixer-label');
  const mixerSlider = document.getElementById('slider-mixer-voice-vol');
  const mixerVal = document.getElementById('val-mixer-voice-vol');
  if (mixerToggle) mixerToggle.setAttribute('aria-checked', String(enabled));
  if (mixerLbl) mixerLbl.textContent = enabled ? 'ON' : 'OFF';
  if (mixerSlider) mixerSlider.value = String((volPct / 100).toFixed(2));
  if (mixerVal) mixerVal.textContent = `${volPct}%`;

  const customCount = customVoiceClips.size;
  const directUniqueCount = ALL_VOICE_SLOTS.filter(
    (e) => customVoiceClips.has(e.key) || Boolean(PREBUILT_VOICE_CLIPS[e.key]),
  ).length;

  const badge = document.getElementById('voice-pack-badge');
  if (badge) {
    if (customCount > 0) {
      badge.textContent = `${customCount} Custom`;
      badge.className = 'text-xs font-mono px-2 py-0.5 rounded-full bg-rose-500/25 text-rose-100 border border-rose-300/40';
    } else {
      badge.textContent = 'Default Pack';
      badge.className = 'text-xs font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/35';
    }
  }

  const fallbackBanner = document.getElementById('voice-alice-fallback-banner');
  if (fallbackBanner) {
    const isCustomNoVoice = getActiveCharacterId() !== 'alice' && customCount === 0;
    fallbackBanner.classList.toggle('hidden', !isCustomNoVoice);
    if (isCustomNoVoice) {
      const charName = getActiveCharacterProfile()?.name || 'this character';
      fallbackBanner.textContent = `⚠️ No custom voice clips uploaded for ${charName} yet — playing Alice's default voice until you upload custom clips below.`;
    }
  }

  const countEl = document.getElementById('voice-slots-count');
  if (countEl) {
    countEl.textContent = `${directUniqueCount} unique · ${ALL_VOICE_SLOTS.length} mapped`;
  }
}

export function renderVoiceStudioUI() {
  updateVoiceControlsUI();
  const filter = state.voiceSlotFilter || 'all';
  document.querySelectorAll('.voice-filter-btn').forEach((btn) => {
    const active = btn.dataset.voiceFilter === filter;
    btn.classList.toggle('active', active);
    btn.classList.toggle('text-amber-100/75', !active);
  });

  const listEl = document.getElementById('voice-slots-list');
  if (!listEl) return;

  let slots = ALL_VOICE_SLOTS;
  if (filter === 'core') slots = EXPRESSIONS;
  else if (filter === 'plutchik') slots = PLUTCHIK_EXPRESSIONS;
  else if (filter === 'custom') slots = ALL_VOICE_SLOTS.filter((e) => customVoiceClips.has(e.key));

  listEl.innerHTML = '';
  if (slots.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-center text-xs text-amber-100/65 leading-relaxed';
    empty.textContent = 'No custom voice clips uploaded yet. Tap "Upload Pack" above or tap ⬆ next to any emotion slot!';
    listEl.appendChild(empty);
    return;
  }

  const cid = getActiveCharacterId();
  slots.forEach((expr) => {
    const info = resolveVoiceSlot(expr.key, customVoiceClips, cid);
    const hasCustom = customVoiceClips.has(expr.key);
    const row = document.createElement('div');
    row.className = `rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 ${
      hasCustom
        ? 'border-rose-300/35 bg-rose-500/[0.08]'
        : (info.sourceType === 'default'
          ? 'border-emerald-300/20 bg-white/[0.045]'
          : 'border-white/10 bg-white/[0.025]')
    }`;

    let badgeClass = 'bg-white/10 text-amber-100/70 border-white/10';
    let badgeText = info.usedAliceFallback ? `↳ Alice:${info.resolvedKey}` : `↳ ${info.resolvedKey}`;
    if (info.sourceType === 'custom') {
      badgeClass = 'bg-rose-500/25 text-rose-100 border-rose-300/35';
      badgeText = 'Custom';
    } else if (info.sourceType === 'default') {
      badgeClass = info.usedAliceFallback
        ? 'bg-amber-500/20 text-amber-100 border-amber-300/35'
        : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30';
      badgeText = info.usedAliceFallback ? 'Alice Fallback' : 'Default';
    } else if (info.sourceType === 'fallback-custom') {
      badgeClass = 'bg-amber-500/20 text-amber-100 border-amber-300/35';
      badgeText = `↳ ${info.resolvedKey} (Custom)`;
    }

    const left = document.createElement('div');
    left.className = 'min-w-0 flex items-center gap-2 flex-1';
    left.innerHTML = `
      <span class="text-base shrink-0" aria-hidden="true">${expr.emoji}</span>
      <div class="min-w-0 flex-1">
        <div class="text-xs font-semibold text-amber-50 truncate">${escapeHtmlText(expr.label)}</div>
        <div class="flex items-center gap-1.5 mt-0.5 flex-wrap">
          <span class="text-xs font-mono text-amber-100/50">${escapeHtmlText(expr.key)}</span>
          <span class="text-xs px-1.5 py-0.5 rounded-md border ${badgeClass}">${escapeHtmlText(badgeText)}</span>
        </div>
      </div>
    `;

    const actions = document.createElement('div');
    actions.className = 'flex items-center gap-1 shrink-0';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'tap-btn w-8 h-8 rounded-lg bg-white/[0.09] hover:bg-white/20 border border-white/15 flex items-center justify-center text-xs text-amber-50';
    playBtn.setAttribute('aria-label', `Preview ${expr.label} voice`);
    playBtn.title = `Preview ${expr.label}`;
    playBtn.textContent = '▶';
    playBtn.addEventListener('click', () => {
      audioEngine.unlockAndResume();
      audioEngine.playEmotionVoice(expr.key, { force: true });
    });

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'tap-btn w-8 h-8 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-300/30 flex items-center justify-center text-xs text-rose-100';
    upBtn.setAttribute('aria-label', `Upload custom voice for ${expr.label}`);
    upBtn.title = `Upload custom audio for ${expr.label}`;
    upBtn.textContent = '⬆';
    upBtn.addEventListener('click', () => {
      pendingVoiceSlotKey = expr.key;
      const slotInput = document.getElementById('voice-slot-file-input');
      if (slotInput) slotInput.click();
    });

    actions.appendChild(playBtn);
    actions.appendChild(upBtn);

    if (hasCustom) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'tap-btn w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-rose-500/30 border border-white/12 flex items-center justify-center text-xs text-amber-100/80';
      delBtn.setAttribute('aria-label', `Reset ${expr.label} voice to default`);
      delBtn.title = `Reset ${expr.label} to default`;
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', async () => {
        await deleteCustomVoiceClipFromDB(expr.key);
        invalidateVoiceBufferForKey(expr.key);
        renderVoiceStudioUI();
        showToast(`↺ Reset ${expr.label} voice to default`);
      });
      actions.appendChild(delBtn);
    }

    row.appendChild(left);
    row.appendChild(actions);
    listEl.appendChild(row);
  });
}

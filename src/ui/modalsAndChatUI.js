import {
  PLUTCHIK_PETALS,
  EXPRESSION_MAP,
  MODE_META,
  PERSONALITY_ARCHETYPES,
  getScheduleItemForDate,
  formatClockDisplay,
  formatChatRichText,
} from '../character/aliceCatalog.js';
import {
  state,
  appHooks,
  MAX_CHAT_LOG,
  MAX_CHAT_HISTORY,
  MAX_MEMORIES,
  getActiveCharacterProfile,
  addMemories,
  removeMemoryById,
  extractOfflineMemories,
  buildMemoryPromptBlock,
  saveSessionState,
  saveAffectiveState,
  expressionCache,
  getCacheKey,
  getActiveExpressionList,
  isSideBySideLandscape,
  computePortraitChatSheetLayout,
} from '../character/statePersistence.js';
import { hasPrebuiltRedPortrait } from '../character/portraitPipeline.js';
import {
  hasCanvasFallback,
  isCanvasOnlyMode,
  AI_PROVIDER_META,
  aiConfig,
  MAX_AI_PROFILES,
  aiProfiles,
  getActiveAiProfile,
  applyAiProfileById,
  deleteAiProfileById,
  getProviderKeyInfo,
  resolveGeminiRequest,
  shouldUseCompactPrompt,
  callActiveChatModel,
  callDeepAppraisalModel,
} from '../ai/providerEngine.js';
import { IMAGE_QUICK_MODELS } from '../ai/imageProviderEngine.js';
import { selectExpression } from '../character/portraitController.js';
import { audioEngine } from '../audio/voiceAndLofiAudio.js';
import { analyzeUserAffect } from '../affective/vadLexicon.js';
import {
  PLUTCHIK_AXES,
  applyTimeDecay,
  updateAffectiveState,
  reconcileTurnAffect,
  getBaselineForProfile,
  moodToExpressionKey,
} from '../affective/affectiveEngine.js';
import {
  getSanitizedChatHistory,
  buildFullSystemPrompt,
  buildCompactSystemPrompt,
  parseChatReply,
} from '../affective/chatMoodEngine.js';
import {
  syncLayoutOrientationClass,
  getEmotionKinetics,
  spawnEmotionParticles,
} from '../scene/studyRoomV2.js';
import {
  normalizeChatDetent,
  normalizeLandscapePreset,
  calculateLandscapeChatSheetLayout,
  shouldShowChatFormatBar,
} from './chatSheetLayout.js';
import { showToast } from './toastAndOverlaysUI.js';

export function updateChatStatusUI() {
  const badge = document.getElementById('chat-mode-badge');
  const statusSub = document.getElementById('chat-status-sub');
  const baseTitle = MODE_META[state.mode]?.title || 'Evening Decompress';
  const activeProv = aiConfig?.provider || 'gemini';
  const usingCanvas = hasCanvasFallback() && activeProv === 'gemini' && !getProviderKeyInfo('gemini').key && !aiConfig?.baseUrl;
  const provLabel = usingCanvas ? 'Gemini Canvas' : (AI_PROVIDER_META[activeProv]?.label || 'Gemini');
  const shortModel = (aiConfig?.chatModel || 'gemini-3-flash-preview').split('/').pop();
  const compact = shouldUseCompactPrompt(aiConfig);
  if (state.aiOffline) {
    if (badge) {
      badge.textContent = 'Offline Mode';
      badge.className = 'text-xs px-2 py-0.5 rounded-full bg-amber-500/25 text-amber-200 border border-amber-300/35';
    }
    if (statusSub) statusSub.textContent = `${baseTitle} • Offline replies`;
  } else {
    if (badge) {
      badge.textContent = usingCanvas
        ? 'Gemini Canvas'
        : (compact ? `${provLabel} · [tag]` : (activeProv !== 'gemini' ? provLabel : 'Reactive AI'));
      badge.className = 'text-xs px-2 py-0.5 rounded-full bg-rose-500/25 text-rose-200 border border-rose-300/25';
    }
    if (statusSub) statusSub.textContent = `${baseTitle} • ${shortModel}`;
  }
}
// =========================================================================
// 12. REACTIVE LIVE CHAT (AFFECTIVE PIPELINE + FULL JSON / COMPACT [TAG])
// =========================================================================
export const chatMessagesEl = document.getElementById('chat-messages');
export const chatInput = document.getElementById('chat-input');

export function scrollChatToBottom() {
  if (!chatMessagesEl) return;
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      if (chatMessagesEl) chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
    });
  }
}

export function applyChatExpandedUI() {
  const sheet = document.getElementById('sheet-chat');
  const dragHandle = document.getElementById('chat-drag-handle');
  const fmtBar = document.getElementById('chat-format-bar');
  const sideBySide = isSideBySideLandscape();
  const vv = window.visualViewport;
  const inputFocused = Boolean(chatInput && document.activeElement === chatInput);
  const detent = normalizeChatDetent(state.chatDetent, Boolean(state.chatExpanded));
  const landscapePreset = normalizeLandscapePreset(state.chatLandscapePreset, Boolean(state.chatExpanded));
  state.chatDetent = detent;
  state.chatLandscapePreset = landscapePreset;

  let activeHeightPx = 0;
  let activeWidthPx = 0;
  let keyboardOpen = false;

  if (sideBySide) {
    const landLayout = calculateLandscapeChatSheetLayout({
      windowWidth: window.innerWidth,
      chatLandscapePreset: landscapePreset,
      chatExpanded: Boolean(state.chatExpanded),
      chatWidthPx: state.chatWidthPx,
      chatWidthRatio: state.chatWidthRatio,
    });
    activeWidthPx = landLayout.widthPx;
    state.chatExpanded = landLayout.customWidth
      ? landLayout.widthPx >= landLayout.wideWidthPx - 12
      : landscapePreset === 'wide';
    if (document.body?.style) {
      document.body.style.setProperty('--chat-side-width', `${activeWidthPx}px`);
      document.body.style.setProperty('--active-side-width', `${activeWidthPx}px`);
    }
    document.body?.classList?.toggle('chat-narrow', activeWidthPx > 0 && activeWidthPx < 340);
    if (sheet) {
      sheet.classList.toggle('landscape-expanded', state.chatExpanded);
      document.body?.classList?.remove('kb-open');
      const kbOffset = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
      keyboardOpen = state.activeSheet === 'chat' && kbOffset > 60;
      if (keyboardOpen) {
        sheet.style.top = (window.innerHeight <= 620) ? '6px' : '';
        sheet.style.bottom = `${kbOffset + 4}px`;
      } else {
        sheet.style.top = '';
        sheet.style.bottom = '';
      }
      sheet.style.height = '';
      sheet.style.maxHeight = '';
    }
  } else {
    const layout = computePortraitChatSheetLayout({
      windowHeight: window.innerHeight,
      visualViewportHeight: vv?.height || window.innerHeight,
      visualViewportOffsetTop: vv?.offsetTop || 0,
      chatDetent: detent,
      chatExpanded: detent === 'expanded',
      chatHeightPx: state.chatHeightPx,
      chatHeightRatio: state.chatHeightRatio,
      inputFocused: state.activeSheet === 'chat' && inputFocused,
    });
    activeHeightPx = layout.heightPx;
    keyboardOpen = layout.keyboardOpen;
    state.chatExpanded = layout.customHeight
      ? activeHeightPx >= 460
      : detent === 'expanded';
    if (document.body?.style) {
      document.body.style.removeProperty('--chat-side-width');
      document.body.style.removeProperty('--active-side-width');
    }
    document.body?.classList?.remove('chat-narrow');
    if (sheet) {
      sheet.classList.remove('landscape-expanded');
      document.body?.classList?.toggle('kb-open', state.activeSheet === 'chat' && layout.hideBottomNav);
      sheet.style.top = '';
      sheet.style.bottom = layout.bottomPx !== null ? `${layout.bottomPx}px` : '';
      sheet.style.height = `${layout.heightPx}px`;
      sheet.style.maxHeight = `${layout.maxHeightPx}px`;
    }
  }
  syncLayoutOrientationClass();

  if (dragHandle) {
    const sizeNote = sideBySide
      ? (state.chatWidthPx ? `${activeWidthPx}px wide` : `${landscapePreset} width`)
      : (state.chatHeightPx ? `${activeHeightPx}px tall` : `${detent} height`);
    dragHandle.setAttribute('aria-label', `Chat panel size: ${sizeNote}. Drag or tap to resize`);
  }
  if (fmtBar) {
    const showFmt = shouldShowChatFormatBar({
      sideBySide,
      compactLandscape: sideBySide && window.innerHeight <= 620,
      keyboardOpen,
      heightPx: activeHeightPx,
      widthPx: activeWidthPx,
      detent,
      landscapePreset,
    });
    fmtBar.classList.toggle('hidden', !showFmt);
  }
  scrollChatToBottom();
}

export function autoResizeChatInput() {
  if (!chatInput) return;
  if (!chatInput.value) {
    chatInput.style.height = '40px';
    return;
  }
  chatInput.style.height = 'auto';
  const maxH = state.chatExpanded ? 128 : 96;
  const nextH = Math.min(Math.max(chatInput.scrollHeight, 40), maxH);
  chatInput.style.height = `${nextH}px`;
}

export function applyChatFormatAction(fmt) {
  if (!chatInput) return;
  const start = chatInput.selectionStart ?? chatInput.value.length;
  const end = chatInput.selectionEnd ?? chatInput.value.length;
  const val = chatInput.value;
  const selected = val.slice(start, end);

  let inserted = '';
  let cursorStart = start;
  let cursorEnd = end;

  if (fmt === 'newline') {
    inserted = '\n';
    cursorStart = start + 1;
    cursorEnd = cursorStart;
  } else {
    const wrappers = {
      bold: ['**', '**', 'bold'],
      italic: ['*', '*', 'italic'],
      strike: ['~~', '~~', 'strike'],
      code: ['`', '`', 'code'],
    };
    const spec = wrappers[fmt];
    if (!spec) return;
    const [pre, suf, placeholder] = spec;
    const inner = selected || placeholder;
    inserted = `${pre}${inner}${suf}`;
    cursorStart = start + pre.length;
    cursorEnd = cursorStart + inner.length;
  }

  chatInput.value = val.slice(0, start) + inserted + val.slice(end);
  chatInput.focus();
  try {
    chatInput.setSelectionRange(cursorStart, cursorEnd);
  } catch (_) {}
  autoResizeChatInput();
}

export function appendChatMessage(role, text, exprKey = null, offerGenExpr = null, { isOffline = false } = {}) {
  const row = document.createElement('div');
  row.className = role === 'user' ? 'flex justify-end min-w-0' : 'flex justify-start items-end gap-2 min-w-0';

  if (role === 'user') {
    const bubble = document.createElement('div');
    bubble.className = 'max-w-[84%] min-w-0 px-3.5 py-2 rounded-2xl rounded-br-sm bg-gradient-to-tr from-rose-600/85 to-rose-500/85 text-white leading-relaxed break-words';
    bubble.style.overflowWrap = 'anywhere';
    bubble.innerHTML = formatChatRichText(text);
    row.appendChild(bubble);
  } else {
    const av = state.referencePhoto
      ? `<img src="${state.referencePhoto.dataUrl}" class="w-full h-full object-cover" alt="" />`
      : '👩🏻';
    const info = exprKey && EXPRESSION_MAP[exprKey] ? EXPRESSION_MAP[exprKey] : null;
    const offlineBadge = isOffline
      ? `<span class="text-xs px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-300/35 font-medium">Offline reply</span>`
      : '';
    const headerRow = (info || isOffline)
      ? `<div class="flex items-center flex-wrap gap-1.5">${info ? `<span class="text-xs text-rose-200/90 font-semibold">${info.emoji} ${info.label}</span>` : ''}${offlineBadge}</div>`
      : '';

    row.innerHTML = `
      <div class="w-6 h-6 rounded-full bg-rose-900/70 border border-rose-300/30 flex items-center justify-center text-xs shrink-0 overflow-hidden" aria-hidden="true">${av}</div>
      <div class="max-w-[84%] min-w-0 px-3.5 py-2 rounded-2xl rounded-bl-sm bg-white/[0.08] border border-white/10 text-amber-50/95 leading-relaxed space-y-1.5 break-words" style="overflow-wrap:anywhere;">
        ${headerRow}
        <div class="msg-body break-words"></div>
      </div>
    `;
    row.querySelector('.msg-body').innerHTML = formatChatRichText(text);

    if (offerGenExpr && state.refUseMode === 'ai') {
      const genBtn = document.createElement('button');
      genBtn.type = 'button';
      genBtn.className = 'tap-btn mt-1 px-2.5 py-1 rounded-full bg-rose-500/25 border border-rose-300/40 text-xs font-semibold text-rose-100';
      genBtn.textContent = `✨ Generate AI "${EXPRESSION_MAP[offerGenExpr].label}" portrait`;
      genBtn.addEventListener('click', () => {
        genBtn.disabled = true;
        genBtn.textContent = '✨ Generating...';
        selectExpression(offerGenExpr, { generateIfMissing: true }).finally(() => genBtn.remove());
      });
      row.lastElementChild.appendChild(genBtn);
    }
  }

  chatMessagesEl.appendChild(row);
  scrollChatToBottom();
}

export function showTyping() {
  const el = document.createElement('div');
  el.id = 'typing-ind';
  el.className = 'flex justify-start items-end gap-2';
  el.setAttribute('aria-label', `${getActiveCharacterProfile().name} is typing`);
  el.innerHTML = `
    <div class="w-6 h-6 rounded-full bg-rose-900/70 border border-rose-300/30 flex items-center justify-center text-xs shrink-0" aria-hidden="true">✨</div>
    <div class="px-3.5 py-2.5 rounded-2xl rounded-bl-sm bg-white/[0.08] border border-white/10 flex gap-1">
      <span class="typing-dot w-1.5 h-1.5 rounded-full bg-rose-300"></span>
      <span class="typing-dot w-1.5 h-1.5 rounded-full bg-rose-300"></span>
      <span class="typing-dot w-1.5 h-1.5 rounded-full bg-rose-300"></span>
    </div>
  `;
  chatMessagesEl.appendChild(el);
  scrollChatToBottom();
}

export function hideTyping() {
  const el = document.getElementById('typing-ind');
  if (el) el.remove();
}

export async function sendChatMessage(text) {
  const trimmed = text.trim();
  if (!trimmed || state.isTyping) return;
  audioEngine.unlockAndResume();

  const userTs = Date.now();
  state.isTyping = true;
  chatInput.value = '';
  autoResizeChatInput();
  appendChatMessage('user', trimmed);
  showTyping();

  const profile = getActiveCharacterProfile();
  const compactMode = shouldUseCompactPrompt(aiConfig);
  const localVad = analyzeUserAffect(trimmed);

  // Optional 2-Pass Deep Appraisal (only when explicitly enabled in AI Settings for cloud models)
  let effectiveVad = localVad;
  if (aiConfig.deepAppraisal && !compactMode) {
    const deepVad = await callDeepAppraisalModel({ userText: trimmed, cfg: aiConfig });
    if (deepVad) {
      effectiveVad = {
        ...localVad,
        valence: deepVad.valence,
        arousal: deepVad.arousal,
        control: deepVad.control,
        detected_gew_tag: deepVad.gew_tag || localVad.detected_gew_tag,
        source: 'deep_appraisal',
      };
    }
  }

  // Layer 2: Update character-scoped 8-axis Plutchik state with exponential decay + regulation
  updateAffectiveState(state.affective, profile, effectiveVad, localVad.hints);
  saveAffectiveState();

  const requestHistory = getSanitizedChatHistory(
    [...state.chatHistory, { role: 'user', parts: [{ text: trimmed }] }],
    compactMode ? 6 : MAX_CHAT_HISTORY
  );

  const allowedExprKeys = getActiveExpressionList().map((e) => e.key);
  const now = new Date();
  const clockInfo = formatClockDisplay(now);
  const schedItem = getScheduleItemForDate(now);
  const memoryBlock = buildMemoryPromptBlock(Date.now(), { userText: trimmed });
  const customNote = (aiConfig?.customSystemPrompt || '').trim();

  const sysPrompt = compactMode
    ? buildCompactSystemPrompt({
        profile,
        affective: state.affective,
        memories: state.memories,
        userText: trimmed,
        customNote,
      })
    : buildFullSystemPrompt({
        profile,
        affective: state.affective,
        clockInfo,
        schedItem,
        mode: state.mode,
        outfit: state.outfit,
        lampOn: state.lampOn,
        fairyOn: state.fairyOn,
        audioPlaying: state.audioPlaying,
        memoryBlock,
        customNote,
        memoryEnabled: state.memoryEnabled,
        allowedExprKeys,
      });

  let parsed;
  let chatError = null;
  try {
    const raw = await callActiveChatModel({
      sysPrompt,
      history: requestHistory,
      allowedExprKeys,
      cfg: aiConfig,
      timeoutMs: isCanvasOnlyMode() ? 24000 : 20000,
      maxRetries: isCanvasOnlyMode() ? 3 : 2,
      compactMode,
    });
    parsed = parseChatReply(raw, trimmed, false, {
      compactMode,
      vad: effectiveVad,
      affective: state.affective,
      now,
    });
  } catch (err) {
    chatError = err;
    parsed = parseChatReply('', trimmed, true, {
      compactMode,
      vad: effectiveVad,
      affective: state.affective,
      now,
    });
  }

  hideTyping();
  state.isTyping = false;

  if (parsed.isFallback) {
    state.aiOffline = true;
    updateChatStatusUI();
    if (chatError?.status === 429) {
      showToast('⏳ Canvas AI rate-limited (429) — showing local reply for this turn');
    } else if (!state.offlineToastShown) {
      state.offlineToastShown = true;
      const errDetail = chatError?.status ? ` (HTTP ${chatError.status})` : '';
      showToast(`📡 AI offline${errDetail} — local reply shown (not saved to memory)`);
    }
  } else if (state.aiOffline) {
    state.aiOffline = false;
    state.offlineToastShown = false;
    updateChatStatusUI();
  }

  const exprKey = parsed.expression;
  // Post-turn hybrid reconciliation (corrects sarcasm/subtext + applies +0.35 acute turn impulse)
  reconcileTurnAffect(state.affective, profile, parsed.userVad, exprKey);
  saveAffectiveState();
  renderMoodInspectorUI();

  const cacheKey = getCacheKey(state.outfit, exprKey);
  const isAICached = expressionCache.has(cacheKey)
    || Boolean(expressionCache.hasGenerated?.(cacheKey))
    || hasPrebuiltRedPortrait(state.outfit, exprKey);

  appendChatMessage('model', parsed.reply, exprKey, isAICached ? null : exprKey, { isOffline: parsed.isFallback });

  // Never save offline fallback replies unless opt-in allowOfflinePersistence is enabled
  if (!parsed.isFallback) {
    const deterministicMems = extractOfflineMemories(trimmed);
    const memCandidates = !compactMode
      ? [...(parsed.newMemories || []), ...deterministicMems]
      : deterministicMems;
    const savedNewMems = addMemories(memCandidates);
    if (savedNewMems.length > 0) {
      showToast(`🧠 Remembered: ${savedNewMems[0].text}`);
    }
    state.chatLog.push({ role: 'user', text: trimmed, exprKey: null, isOffline: false, ts: userTs });
    state.chatLog.push({ role: 'model', text: parsed.reply, exprKey, isOffline: false, ts: Date.now() });
    if (state.chatLog.length > MAX_CHAT_LOG) state.chatLog = state.chatLog.slice(-MAX_CHAT_LOG);
    state.chatHistory.push({ role: 'user', parts: [{ text: trimmed }] });
    state.chatHistory.push({ role: 'model', parts: [{ text: parsed.reply }] });
    state.chatHistory = getSanitizedChatHistory(state.chatHistory, MAX_CHAT_HISTORY);
    state.lastVisitAt = new Date().toISOString();
    saveSessionState();
    updateMemoryBadgeUI();
  } else if (state.allowOfflinePersistence) {
    const savedNewMems = addMemories(extractOfflineMemories(trimmed));
    if (savedNewMems.length > 0) {
      showToast(`🧠 Remembered: ${savedNewMems[0].text}`);
    }
    state.chatLog.push({ role: 'user', text: trimmed, exprKey: null, isOffline: false, ts: userTs });
    state.chatLog.push({ role: 'model', text: parsed.reply, exprKey, isOffline: true, ts: Date.now() });
    if (state.chatLog.length > MAX_CHAT_LOG) state.chatLog = state.chatLog.slice(-MAX_CHAT_LOG);
    state.chatHistory.push({ role: 'user', parts: [{ text: trimmed }] });
    state.chatHistory.push({ role: 'model', parts: [{ text: parsed.reply }] });
    state.chatHistory = getSanitizedChatHistory(state.chatHistory, MAX_CHAT_HISTORY);
    state.lastVisitAt = new Date().toISOString();
    saveSessionState();
    updateMemoryBadgeUI();
  }

  // Automatically crossfade the 2.5D portrait and play the emotion voice cue!
  selectExpression(exprKey, { generateIfMissing: false, silent: true });
  spawnEmotionParticles(getEmotionKinetics(exprKey).particle, 5);
  if (state.voiceEnabled) {
    audioEngine.playEmotionVoice(exprKey);
  } else {
    audioEngine.playChime();
  }
}

export function maskApiKey(key) {
  if (!key) return '';
  if (key.length <= 10) return 'Configured';
  return `${key.slice(0, 6)}…${key.slice(-4)}`;
}

export function cloneAiConfig(cfg = aiConfig) {
  return {
    ...cfg,
    apiKeys: {
      gemini: cfg?.apiKeys?.gemini || '',
      openai: cfg?.apiKeys?.openai || '',
      anthropic: cfg?.apiKeys?.anthropic || '',
    },
  };
}

export let aiSettingsDraft = cloneAiConfig();

export function commitDraftInputsToMemory() {
  const prov = aiSettingsDraft.provider || 'gemini';
  const chatInp = document.getElementById('ai-chat-model-input');
  const imgInp = document.getElementById('ai-image-model-input');
  const imgBaseInp = document.getElementById('ai-image-baseurl-input');
  const imgKeyInp = document.getElementById('ai-image-apikey-input');
  const baseInp = document.getElementById('ai-baseurl-input');
  const keyInp = document.getElementById('apikey-input');
  const tempInp = document.getElementById('ai-temp-slider');
  const tokInp = document.getElementById('ai-tokens-slider');
  const promptInp = document.getElementById('ai-custom-prompt');

  if (chatInp) aiSettingsDraft.chatModel = chatInp.value.trim();
  if (imgInp) {
    const defImg = (aiSettingsDraft.imageProvider || 'gemini') === 'openai'
      ? 'gpt-image-1'
      : AI_PROVIDER_META.gemini.defaultImageModel;
    aiSettingsDraft.imageModel = imgInp.value.trim() || defImg;
  }
  if (imgBaseInp) aiSettingsDraft.imageBaseUrl = imgBaseInp.value.trim();
  if (imgKeyInp) aiSettingsDraft.imageApiKey = imgKeyInp.value.trim();
  if (baseInp) aiSettingsDraft.baseUrl = baseInp.value.trim();
  if (keyInp && keyInp.value.trim()) {
    aiSettingsDraft.apiKeys[prov] = keyInp.value.trim();
    keyInp.value = '';
  }
  if (tempInp) aiSettingsDraft.temperature = parseFloat(tempInp.value);
  if (tokInp) aiSettingsDraft.maxTokens = Math.round(parseFloat(tokInp.value));
  if (promptInp) aiSettingsDraft.customSystemPrompt = promptInp.value.trim();
}

export function updateApiKeyStatusUI() {
  const pill = document.getElementById('apikey-status-pill');
  if (!pill) return;
  if (hasCanvasFallback() && (aiConfig.provider || 'gemini') === 'gemini' && !getProviderKeyInfo('gemini').key && !aiConfig.baseUrl) {
    const shortModel = (aiConfig.chatModel || AI_PROVIDER_META.gemini.defaultModel).split('/').pop();
    pill.className = 'text-xs font-mono text-emerald-200 truncate';
    pill.textContent = `Canvas · ${shortModel}`;
    return;
  }
  const prov = aiConfig.provider || 'gemini';
  const meta = AI_PROVIDER_META[prov] || AI_PROVIDER_META.gemini;
  const shortModel = (aiConfig.chatModel || meta.defaultModel).split('/').pop();
  const activeProf = getActiveAiProfile();
  const keyInfo = getProviderKeyInfo(prov);
  const hasKeyOrProxy = Boolean(keyInfo.key)
    || (prov === 'gemini' && resolveGeminiRequest(aiConfig.chatModel).source === 'proxy')
    || (prov === 'openai' && /^http:\/\/(127\.0\.0\.1|localhost|10\.|192\.168\.)/i.test(aiConfig.baseUrl || ''));

  pill.className = 'text-xs font-mono truncate';
  pill.classList.add(hasKeyOrProxy ? 'text-emerald-200' : 'text-amber-200');
  pill.textContent = activeProf ? `${activeProf.name} · ${shortModel}` : `${meta.label} · ${shortModel}`;
}

export function renderAiProfilesList() {
  const countEl = document.getElementById('ai-profiles-count');
  if (countEl) countEl.textContent = `${aiProfiles.length} / ${MAX_AI_PROFILES}`;

  const listEl = document.getElementById('ai-profiles-list');
  if (!listEl) return;
  listEl.innerHTML = '';

  if (aiProfiles.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'text-xs text-amber-100/55 leading-snug';
    empty.textContent = 'No saved profiles yet. Configure a provider below and tap Save Profile to switch between APIs in one tap.';
    listEl.appendChild(empty);
    return;
  }

  aiProfiles.forEach((prof) => {
    const isActive = aiConfig.activeProfileId === prof.id;
    const meta = AI_PROVIDER_META[prof.provider] || AI_PROVIDER_META.gemini;
    const shortModel = (prof.chatModel || meta.defaultModel).split('/').pop();
    const row = document.createElement('div');
    row.className = `p-2 rounded-xl border flex items-center justify-between gap-2 ${
      isActive
        ? 'bg-emerald-500/15 border-emerald-300/45'
        : 'bg-white/[0.04] border-white/10'
    }`;

    const selectBtn = document.createElement('button');
    selectBtn.type = 'button';
    selectBtn.className = 'tap-btn flex-1 min-w-0 text-left';
    selectBtn.innerHTML = `
      <div class="flex items-center gap-1.5">
        <span class="text-xs font-semibold ${isActive ? 'text-emerald-100' : 'text-amber-50'} truncate"></span>
        ${isActive ? '<span class="shrink-0 text-xs px-1.5 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 font-semibold">Active</span>' : ''}
      </div>
      <div class="text-xs font-mono text-amber-100/60 truncate mt-0.5"></div>
    `;
    selectBtn.querySelector('span').textContent = prof.name;
    const subText = `${meta.label} · ${shortModel}${prof.apiKey ? ` · ${maskApiKey(prof.apiKey)}` : ''}`;
    selectBtn.lastElementChild.textContent = subText;
    selectBtn.addEventListener('click', () => {
      const applied = applyAiProfileById(prof.id);
      if (!applied) return;
      aiSettingsDraft = cloneAiConfig(aiConfig);
      const nameInp = document.getElementById('ai-profile-name-input');
      if (nameInp) nameInp.value = applied.name;
      state.aiOffline = false;
      state.offlineToastShown = false;
      renderAiSettingsModal();
      updateApiKeyStatusUI();
      updateChatStatusUI();
      audioEngine.playChime();
      showToast(`📁 Switched to "${applied.name}"`);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.setAttribute('aria-label', `Delete profile ${prof.name}`);
    delBtn.className = 'tap-btn shrink-0 w-6 h-6 rounded-full bg-white/10 hover:bg-rose-500/35 text-xs text-amber-100/80 flex items-center justify-center';
    delBtn.textContent = '✕';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteAiProfileById(prof.id);
      if (aiSettingsDraft.activeProfileId === prof.id) aiSettingsDraft.activeProfileId = '';
      renderAiSettingsModal();
      updateApiKeyStatusUI();
      updateChatStatusUI();
      audioEngine.playClick(540);
      showToast(`Deleted profile "${prof.name}"`);
    });

    row.appendChild(selectBtn);
    row.appendChild(delBtn);
    listEl.appendChild(row);
  });
}

export function renderAiSettingsModal() {
  const canvasFallback = hasCanvasFallback();

  const titleEl = document.getElementById('ai-settings-title');
  const subEl = document.getElementById('ai-settings-subtitle');
  if (titleEl) titleEl.textContent = '🤖 AI Model & Provider';
  if (subEl) {
    subEl.textContent = 'Choose chat & image providers, models, endpoints & profiles';
  }

  document.getElementById('ai-canvas-runtime-banner')?.classList.toggle('hidden', !canvasFallback);
  document.getElementById('ai-profiles-card')?.classList.remove('hidden');
  document.getElementById('ai-provider-section')?.classList.remove('hidden');
  document.getElementById('ai-baseurl-wrap')?.classList.remove('hidden');
  document.getElementById('ai-apikey-wrap')?.classList.remove('hidden');

  renderAiProfilesList();
  const prov = aiSettingsDraft.provider || 'gemini';
  const meta = AI_PROVIDER_META[prov] || AI_PROVIDER_META.gemini;

  document.querySelectorAll('.ai-provider-btn').forEach((btn) => {
    const isActive = btn.dataset.aiProvider === prov;
    btn.classList.toggle('active', isActive);
    btn.classList.toggle('text-amber-100/80', !isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });

  const presetsWrap = document.getElementById('ai-openai-presets-wrap');
  if (presetsWrap) presetsWrap.classList.toggle('hidden', prov !== 'openai');

  // Decoupled Portrait Image Generator UI
  const imgProv = aiSettingsDraft.imageProvider || 'gemini';
  document.getElementById('ai-image-model-wrap')?.classList.remove('hidden');
  document.querySelectorAll('.ai-image-provider-btn').forEach((btn) => {
    const isActive = btn.dataset.imageProvider === imgProv;
    btn.classList.toggle('active', isActive);
    btn.classList.toggle('text-amber-100/80', !isActive);
  });
  document.getElementById('ai-image-active-fields')?.classList.toggle('hidden', imgProv === 'off');

  const chatInp = document.getElementById('ai-chat-model-input');
  if (chatInp) {
    chatInp.value = aiSettingsDraft.chatModel || meta.defaultModel;
    chatInp.placeholder = `e.g. ${meta.defaultModel}`;
  }

  const imgInp = document.getElementById('ai-image-model-input');
  if (imgInp) {
    const defaultImgModel = imgProv === 'openai' ? 'gpt-image-1' : AI_PROVIDER_META.gemini.defaultImageModel;
    imgInp.value = aiSettingsDraft.imageModel || defaultImgModel;
    imgInp.placeholder = defaultImgModel;
  }
  const imgBaseInp = document.getElementById('ai-image-baseurl-input');
  if (imgBaseInp && document.activeElement !== imgBaseInp) {
    imgBaseInp.value = aiSettingsDraft.imageBaseUrl || '';
  }
  const imgKeyInp = document.getElementById('ai-image-apikey-input');
  if (imgKeyInp && document.activeElement !== imgKeyInp) {
    imgKeyInp.value = aiSettingsDraft.imageApiKey || '';
  }
  const imgChipsWrap = document.getElementById('ai-image-model-chips');
  if (imgChipsWrap && imgProv !== 'off') {
    imgChipsWrap.innerHTML = '';
    const imgQuick = IMAGE_QUICK_MODELS[imgProv] || IMAGE_QUICK_MODELS.gemini;
    imgQuick.forEach((mName) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      const selected = (aiSettingsDraft.imageModel || '') === mName;
      chip.className = `tap-btn px-2 py-0.5 rounded-full border text-xs font-mono ${
        selected
          ? 'bg-rose-500/35 border-rose-300/60 text-white'
          : 'bg-white/[0.05] border-white/10 text-amber-100/75'
      }`;
      chip.textContent = mName;
      chip.addEventListener('click', () => {
        aiSettingsDraft.imageModel = mName;
        if (imgInp) imgInp.value = mName;
        renderAiSettingsModal();
      });
      imgChipsWrap.appendChild(chip);
    });
  }

  const baseInp = document.getElementById('ai-baseurl-input');
  const baseHint = document.getElementById('ai-baseurl-hint');
  if (baseInp) {
    baseInp.value = aiSettingsDraft.baseUrl || '';
    baseInp.placeholder = meta.defaultBaseUrl;
  }
  if (baseHint) {
    baseHint.textContent = prov === 'gemini' ? 'Optional custom gateway' : 'Endpoint root or full URL';
  }

  // Quick model chips for the selected provider
  const chipsWrap = document.getElementById('ai-model-chips');
  if (chipsWrap) {
    chipsWrap.innerHTML = '';
    meta.quickModels.forEach((mName) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      const selected = (aiSettingsDraft.chatModel || meta.defaultModel) === mName;
      chip.className = `tap-btn px-2 py-0.5 rounded-full border text-xs font-mono ${
        selected
          ? 'bg-rose-500/35 border-rose-300/60 text-white'
          : 'bg-white/[0.05] border-white/10 text-amber-100/75'
      }`;
      chip.textContent = mName;
      chip.addEventListener('click', () => {
        aiSettingsDraft.chatModel = mName;
        if (chatInp) chatInp.value = mName;
        renderAiSettingsModal();
      });
      chipsWrap.appendChild(chip);
    });
  }

  // Per-provider API key status
  const keyInp = document.getElementById('apikey-input');
  const statusBadge = document.getElementById('apikey-modal-status');
  const note = document.getElementById('apikey-source-note');
  if (keyInp) {
    keyInp.value = '';
    keyInp.placeholder = meta.keyPlaceholder;
  }
  if (statusBadge && note) {
    statusBadge.className = 'text-xs font-mono';
    if (prov === 'gemini') {
      const customKey = (aiSettingsDraft.apiKeys.gemini || '').trim();
      const nativeKey = (window.AndroidBridge?.getGeminiApiKey?.() || '').trim();
      const proxyBase = (window.ALICE_API_PROXY ?? document.documentElement.dataset.apiProxy ?? '').trim();
      if (customKey) {
        statusBadge.classList.add('text-emerald-200');
        statusBadge.textContent = `Custom (${maskApiKey(customKey)})`;
        note.textContent = 'Using your custom Gemini API key saved on this device. Paste below to replace or tap Clear for default.';
      } else if (nativeKey) {
        statusBadge.classList.add('text-emerald-200');
        statusBadge.textContent = `APK (${maskApiKey(nativeKey)})`;
        note.textContent = 'Using the Gemini API key bundled in this APK. Paste a new key below anytime to override it.';
      } else if (proxyBase) {
        statusBadge.classList.add('text-sky-200');
        statusBadge.textContent = 'Server Proxy';
        note.textContent = 'Routing through local server proxy (/api/gemini). Paste a key below to call Gemini directly.';
      } else {
        statusBadge.classList.add('text-amber-200');
        statusBadge.textContent = 'Host / None';
        note.textContent = 'No local key set (uses Canvas host injection if available). Paste your Gemini API key below.';
      }
    } else {
      const provKey = (aiSettingsDraft.apiKeys[prov] || '').trim();
      if (provKey) {
        statusBadge.classList.add('text-emerald-200');
        statusBadge.textContent = `Saved (${maskApiKey(provKey)})`;
        note.textContent = `Using your saved ${meta.label} API key. Leave blank to keep it, or paste a new one.`;
      } else if (prov === 'openai' && /^http:\/\/(127\.0\.0\.1|localhost|10\.|192\.168\.)/i.test(aiSettingsDraft.baseUrl || '')) {
        statusBadge.classList.add('text-sky-200');
        statusBadge.textContent = 'Local (No Key)';
        note.textContent = 'Local server detected — API key is optional unless your server requires one.';
      } else {
        statusBadge.classList.add('text-amber-200');
        statusBadge.textContent = 'Key Required';
        note.textContent = `Paste your ${meta.label} API key below to enable chat with this provider.`;
      }
    }
  }

  const tempSlider = document.getElementById('ai-temp-slider');
  const tempVal = document.getElementById('ai-temp-val');
  if (tempSlider) tempSlider.value = aiSettingsDraft.temperature;
  if (tempVal) tempVal.textContent = Number(aiSettingsDraft.temperature).toFixed(2);

  const tokSlider = document.getElementById('ai-tokens-slider');
  const tokVal = document.getElementById('ai-tokens-val');
  if (tokSlider) tokSlider.value = aiSettingsDraft.maxTokens;
  if (tokVal) tokVal.textContent = String(aiSettingsDraft.maxTokens);

  const activePromptProfile = aiSettingsDraft.promptProfile || 'auto';
  document.querySelectorAll('.ai-prompt-profile-btn').forEach((btn) => {
    const isAct = btn.dataset.promptProfile === activePromptProfile;
    btn.classList.toggle('active', isAct);
    btn.classList.toggle('text-amber-100/75', !isAct);
    btn.setAttribute('aria-pressed', String(isAct));
  });

  const deepBtn = document.getElementById('btn-toggle-deep-appraisal');
  const deepTrack = document.getElementById('deep-appraisal-track');
  const deepOn = Boolean(aiSettingsDraft.deepAppraisal);
  if (deepBtn) deepBtn.setAttribute('aria-checked', String(deepOn));
  if (deepTrack) deepTrack.classList.toggle('on', deepOn);

  const promptEl = document.getElementById('ai-custom-prompt');
  if (promptEl) promptEl.value = aiSettingsDraft.customSystemPrompt || '';
}

export function prepareAiSettingsDraft() {
  aiSettingsDraft = cloneAiConfig(aiConfig);
  const testBox = document.getElementById('ai-test-result');
  if (testBox) {
    testBox.classList.add('hidden');
    testBox.textContent = '';
  }
  return aiSettingsDraft;
}

export function openAiSettingsModal() {
  prepareAiSettingsDraft();
  if (typeof appHooks.openSettingsModal === 'function') {
    appHooks.openSettingsModal('ai');
    return;
  }
  renderAiSettingsModal();
}

export function closeAiSettingsModal() {
  if (typeof appHooks.closeSettingsModal === 'function') {
    appHooks.closeSettingsModal();
  }
}

export function updateMemoryBadgeUI() {
  const count = state.memories.length;
  const chatBadge = document.getElementById('chat-memory-count');
  if (chatBadge) chatBadge.textContent = String(count);
  const roomSummary = document.getElementById('room-memory-summary');
  if (roomSummary) {
    const msgCount = state.chatLog.length;
    roomSummary.textContent = count > 0
      ? `${count} mem · ${msgCount} msg`
      : (msgCount > 0 ? `${msgCount} msg saved` : '0 saved');
  }
}

export function renderMoodInspectorUI() {
  const prof = getActiveCharacterProfile();
  const snapshot = {
    user_perception: { ...(state.affective?.user_perception || {}) },
    ai_internal_mood: { ...(state.affective?.ai_internal_mood || {}) },
    last_updated_unix: state.affective?.last_updated_unix || Math.floor(Date.now() / 1000),
  };
  const decayed = applyTimeDecay(snapshot, prof);
  const baseline = getBaselineForProfile(prof);
  const archId = prof?.archetype && PERSONALITY_ARCHETYPES[prof.archetype]
    ? prof.archetype
    : 'cozy_study_buddy';
  const arch = PERSONALITY_ARCHETYPES[archId];
  const domKey = moodToExpressionKey(decayed, { profile: prof });
  const domMeta = EXPRESSION_MAP[domKey] || EXPRESSION_MAP.warm;

  const summaryEl = document.getElementById('mood-inspector-summary');
  if (summaryEl) {
    summaryEl.textContent = `${arch.emoji} ${arch.shortLabel} · Mood: ${domMeta.emoji} ${domMeta.label}`;
  }

  const vadEl = document.getElementById('mood-inspector-vad');
  if (vadEl) {
    const up = decayed.user_perception || {};
    const fmt = (n) => `${Number(n || 0) >= 0 ? '+' : ''}${Number(n || 0).toFixed(2)}`;
    const gew = up.detected_gew_tag || 'neutral';
    const intentPart = up.intent ? ` · ${up.intent}` : '';
    vadEl.textContent = `User VAD: V ${fmt(up.valence)} · A ${fmt(up.arousal)} · C ${fmt(up.control)} · ${gew}${intentPart}`;
  }

  const barsEl = document.getElementById('mood-inspector-bars');
  if (barsEl) {
    barsEl.innerHTML = '';
    const petalMap = Object.fromEntries(PLUTCHIK_PETALS.map((p) => [p.id, p]));
    PLUTCHIK_AXES.forEach((axis) => {
      const val = Math.max(0, Math.min(1, Number(decayed.ai_internal_mood?.[axis] ?? 0)));
      const base = Math.max(0, Math.min(1, Number(baseline?.[axis] ?? 0)));
      const petal = petalMap[axis];
      const color = petal?.colors?.primary || '#f7de48';
      const label = petal?.name || axis;

      const row = document.createElement('div');
      row.className = 'flex items-center gap-2 text-xs';

      const nameEl = document.createElement('span');
      nameEl.className = 'w-20 shrink-0 text-amber-100/80 truncate';
      nameEl.textContent = label;

      const track = document.createElement('div');
      track.className = 'relative flex-1 h-2 rounded-full bg-white/10 overflow-hidden';

      const fill = document.createElement('div');
      fill.className = 'h-full rounded-full transition-all duration-300';
      fill.style.width = `${Math.round(val * 100)}%`;
      fill.style.backgroundColor = color;
      track.appendChild(fill);

      const tick = document.createElement('div');
      tick.title = `Baseline: ${base.toFixed(2)}`;
      tick.className = 'absolute top-0 bottom-0 w-0.5 bg-white/80 pointer-events-none';
      tick.style.left = `${Math.round(base * 100)}%`;
      track.appendChild(tick);

      const numEl = document.createElement('span');
      numEl.className = 'w-9 shrink-0 text-right font-mono text-amber-100/75';
      numEl.textContent = val.toFixed(2);

      row.appendChild(nameEl);
      row.appendChild(track);
      row.appendChild(numEl);
      barsEl.appendChild(row);
    });
  }

  document.querySelectorAll('.archetype-btn').forEach((btn) => {
    const isAct = btn.dataset.archetype === archId;
    btn.classList.toggle('active', isAct);
    btn.classList.toggle('text-amber-100/75', !isAct);
    btn.setAttribute('aria-pressed', String(isAct));
  });
}

export function renderMemoryModal() {
  const charName = getActiveCharacterProfile()?.name || 'Alice';
  const toggleBtn = document.getElementById('btn-toggle-memory');
  const track = document.getElementById('memory-toggle-track');
  if (toggleBtn) toggleBtn.setAttribute('aria-checked', String(state.memoryEnabled));
  if (track) track.classList.toggle('on', state.memoryEnabled);

  const offlineBtn = document.getElementById('btn-toggle-offline-persist');
  const offlineTrack = document.getElementById('offline-persist-track');
  const offlineOn = Boolean(state.allowOfflinePersistence);
  if (offlineBtn) offlineBtn.setAttribute('aria-checked', String(offlineOn));
  if (offlineTrack) offlineTrack.classList.toggle('on', offlineOn);

  const scopeNameEl = document.getElementById('reset-scope-current-name');
  if (scopeNameEl) scopeNameEl.textContent = `Current Companion (${charName})`;

  const headingEl = document.getElementById('memory-list-heading');
  if (headingEl) headingEl.textContent = `What ${charName} Remembers`;

  const countLabel = document.getElementById('memory-count-label');
  if (countLabel) countLabel.textContent = `${state.memories.length} / ${MAX_MEMORIES}`;

  const metaEl = document.getElementById('memory-session-meta');
  if (metaEl) {
    const msgCount = state.chatLog.length;
    metaEl.textContent = `${msgCount} saved chat message${msgCount === 1 ? '' : 's'} • Auto-saves on device`;
  }

  renderMoodInspectorUI();

  const listEl = document.getElementById('memory-list');
  if (!listEl) return;
  listEl.innerHTML = '';

  if (state.memories.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'p-3 rounded-2xl border border-white/10 bg-white/[0.03] text-amber-100/60 text-center leading-relaxed';
    empty.textContent = `No saved memories yet. Chat with ${charName} about your name, studies, or favorites—or add one above!`;
    listEl.appendChild(empty);
    return;
  }

  // Show newest memories first
  [...state.memories].reverse().forEach((mem) => {
    const row = document.createElement('div');
    row.className = 'p-2.5 rounded-2xl border border-white/10 bg-white/[0.05] flex items-start justify-between gap-2';

    const textEl = document.createElement('div');
    textEl.className = 'text-xs text-amber-50/95 leading-snug break-words flex-1';
    textEl.textContent = mem.text;

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.setAttribute('aria-label', `Forget memory: ${mem.text}`);
    delBtn.className = 'tap-btn shrink-0 w-6 h-6 rounded-full bg-white/10 hover:bg-rose-500/35 text-xs text-amber-100/80 flex items-center justify-center';
    delBtn.textContent = '✕';
    delBtn.addEventListener('click', () => {
      removeMemoryById(mem.id);
      renderMemoryModal();
      updateMemoryBadgeUI();
      audioEngine.playClick(540);
      showToast('Forgot memory');
    });

    row.appendChild(textEl);
    row.appendChild(delBtn);
    listEl.appendChild(row);
  });
}

export function openMemoryModal() {
  if (typeof appHooks.openSettingsModal === 'function') {
    appHooks.openSettingsModal('memory');
    return;
  }
  renderMemoryModal();
}

export function closeMemoryModal() {
  if (typeof appHooks.closeSettingsModal === 'function') {
    appHooks.closeSettingsModal();
  }
}

export function applyRestoredControlsUI() {
  const setSlider = (id, vid, val, fmt) => {
    const el = document.getElementById(id);
    const vEl = document.getElementById(vid);
    if (el) el.value = val;
    if (vEl) vEl.textContent = fmt(val);
  };
  setSlider('slider-tolerance', 'val-tolerance', state.tolerance, (v) => Math.round(v));
  setSlider('slider-feather', 'val-feather', state.feather, (v) => Math.round(v));
  setSlider('slider-scale', 'val-scale', state.portraitScale, (v) => `${v.toFixed(2)}×`);
  setSlider('slider-voffset', 'val-voffset', state.verticalOffset, (v) => v.toFixed(2));
  setSlider('slider-curve', 'val-curve', state.curveDepth, (v) => v.toFixed(2));

  document.querySelectorAll('.track-btn').forEach((x) => {
    x.classList.toggle('active', x.dataset.tracking === state.trackingMode);
    x.classList.toggle('text-amber-100/75', x.dataset.tracking !== state.trackingMode);
  });
  document.querySelectorAll('.algo-btn').forEach((x) => {
    x.classList.toggle('active', x.dataset.cutoutAlgo === state.cutoutAlgo);
    x.classList.toggle('text-amber-100/75', x.dataset.cutoutAlgo !== state.cutoutAlgo);
  });
}
export function setAiSettingsDraft(nextDraft) {
  aiSettingsDraft = nextDraft;
}

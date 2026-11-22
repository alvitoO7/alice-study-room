import {
  EXPRESSION_MAP,
  OUTFIT_META,
  MODE_META,
  getScheduleItemForDate,
  formatClockDisplay,
  formatChatRichText,
} from '../character/aliceCatalog.js';
import {
  state,
  MAX_CHAT_LOG,
  MAX_CHAT_HISTORY,
  MAX_MEMORIES,
  addMemories,
  removeMemoryById,
  buildMemoryPromptBlock,
  saveSessionState,
  expressionCache,
  getCacheKey,
  getActiveExpressionList,
  isSideBySideLandscape,
} from '../character/statePersistence.js';
import { hasPrebuiltRedPortrait } from '../character/portraitPipeline.js';
import {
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
  callActiveChatModel,
} from '../ai/providerEngine.js';
import { selectExpression } from '../character/portraitController.js';
import { audioEngine } from '../audio/voiceAndLofiAudio.js';
import { getSanitizedChatHistory, parseChatReply } from '../affective/chatMoodEngine.js';
import {
  syncLayoutOrientationClass,
  getEmotionKinetics,
  spawnEmotionParticles,
} from '../scene/studyRoomV2.js';
import { showToast } from './roomAndStudioUI.js';

export function updateChatStatusUI() {
  const badge = document.getElementById('chat-mode-badge');
  const statusSub = document.getElementById('chat-status-sub');
  const baseTitle = MODE_META[state.mode]?.title || 'Evening Decompress';
  const provLabel = isCanvasOnlyMode() ? 'Gemini Canvas' : (AI_PROVIDER_META[aiConfig?.provider || 'gemini']?.label || 'Gemini');
  const shortModel = (aiConfig?.chatModel || 'gemini-3-flash-preview').split('/').pop();
  if (state.aiOffline) {
    if (badge) {
      badge.textContent = 'Offline Mode';
      badge.className = 'text-xs px-2 py-0.5 rounded-full bg-amber-500/25 text-amber-200 border border-amber-300/35';
    }
    if (statusSub) statusSub.textContent = `${baseTitle} • Offline replies`;
  } else {
    if (badge) {
      badge.textContent = isCanvasOnlyMode()
        ? 'Gemini Canvas'
        : (aiConfig?.provider && aiConfig.provider !== 'gemini' ? provLabel : 'Reactive AI');
      badge.className = 'text-xs px-2 py-0.5 rounded-full bg-rose-500/25 text-rose-200 border border-rose-300/25';
    }
    if (statusSub) statusSub.textContent = `${baseTitle} • ${shortModel}`;
  }
}
// =========================================================================
// 12. REACTIVE LIVE CHAT WITH ALICE (MULTI-LINE RICH TEXT + STRUCTURED JSON)
// =========================================================================
export const chatMessagesEl = document.getElementById('chat-messages');
export const chatInput = document.getElementById('chat-input');

export function applyChatExpandedUI() {
  const sheet = document.getElementById('sheet-chat');
  const expandBtn = document.getElementById('btn-expand-chat');
  const fmtBar = document.getElementById('chat-format-bar');
  const sideBySide = isSideBySideLandscape();
  if (sheet) {
    sheet.classList.toggle('landscape-expanded', sideBySide && state.chatExpanded);
    if (sideBySide) {
      sheet.style.height = '';
    } else {
      sheet.style.height = state.chatExpanded
        ? 'min(calc(100dvh - 152px - var(--safe-top) - var(--safe-bottom)), 660px)'
        : 'min(46dvh, 420px)';
    }
  }
  syncLayoutOrientationClass();
  if (expandBtn) {
    expandBtn.textContent = state.chatExpanded ? '⤡' : '⤢';
    expandBtn.setAttribute('aria-pressed', String(state.chatExpanded));
    expandBtn.setAttribute('aria-label', state.chatExpanded ? 'Compact chat view' : 'Expand chat view');
    expandBtn.classList.toggle('bg-rose-500/30', state.chatExpanded);
    expandBtn.classList.toggle('border-rose-300/50', state.chatExpanded);
  }
  if (fmtBar) {
    fmtBar.classList.toggle('hidden', !state.chatExpanded);
  }
  if (chatMessagesEl) {
    chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
  }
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
  row.className = role === 'user' ? 'flex justify-end' : 'flex justify-start items-end gap-2';

  if (role === 'user') {
    const bubble = document.createElement('div');
    bubble.className = 'max-w-[84%] px-3.5 py-2 rounded-2xl rounded-br-sm bg-gradient-to-tr from-rose-600/85 to-rose-500/85 text-white leading-relaxed break-words';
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
      <div class="max-w-[84%] px-3.5 py-2 rounded-2xl rounded-bl-sm bg-white/[0.08] border border-white/10 text-amber-50/95 leading-relaxed space-y-1.5 break-words">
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
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
}

export function showTyping() {
  const el = document.createElement('div');
  el.id = 'typing-ind';
  el.className = 'flex justify-start items-end gap-2';
  el.setAttribute('aria-label', 'Alice is typing');
  el.innerHTML = `
    <div class="w-6 h-6 rounded-full bg-rose-900/70 border border-rose-300/30 flex items-center justify-center text-xs shrink-0" aria-hidden="true">👩🏻</div>
    <div class="px-3.5 py-2.5 rounded-2xl rounded-bl-sm bg-white/[0.08] border border-white/10 flex gap-1">
      <span class="typing-dot w-1.5 h-1.5 rounded-full bg-rose-300"></span>
      <span class="typing-dot w-1.5 h-1.5 rounded-full bg-rose-300"></span>
      <span class="typing-dot w-1.5 h-1.5 rounded-full bg-rose-300"></span>
    </div>
  `;
  chatMessagesEl.appendChild(el);
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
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

  const requestHistory = getSanitizedChatHistory(
    [...state.chatHistory, { role: 'user', parts: [{ text: trimmed }] }],
    MAX_CHAT_HISTORY
  );

  const allowedExprKeys = getActiveExpressionList().map((e) => e.key);
  const exprSchemaDesc = state.expandedEmotions
    ? `one of Plutchik's 32 emotions (${allowedExprKeys.join(' | ')}) that most accurately matches your nuanced emotional reaction`
    : `"warm" | "happy" | "cozy" | "thinking" | "excited"`;

  const now = new Date();
  const clockInfo = formatClockDisplay(now);
  const schedItem = getScheduleItemForDate(now);
  const memoryBlock = buildMemoryPromptBlock();
  const memorySection = memoryBlock ? `\n${memoryBlock}\n` : '';
  const customNote = (aiConfig?.customSystemPrompt || '').trim();
  const customSection = customNote ? `\nUSER CUSTOM INSTRUCTIONS: ${customNote}\n` : '';
  const memoryRule = state.memoryEnabled
    ? `MEMORY RULE: Include "new_memories" as an array of 0-2 concise third-person facts ONLY if the user just shared a lasting personal detail (name, major/job, exams/goals, hobbies, favorites, pets, or meaningful life event) not already in your long-term memories. Return [] for casual banter.`
    : `MEMORY RULE: Return "new_memories": [].`;

  const sysPrompt = `You are Alice, a vivid, emotionally expressive, witty Indonesian undergraduate student sitting at her cozy dorm desk.
Current local date & time: ${clockInfo.fullDateTime} (Scheduled: ${schedItem.day} — ${schedItem.vibe}).
Current room state: Atmosphere=${MODE_META[state.mode].title}, Outfit=${OUTFIT_META[state.outfit].name}, Desk Lamp=${state.lampOn ? 'ON' : 'OFF'}, Fairy Lights=${state.fairyOn ? 'ON' : 'OFF'}, Lo-Fi Radio=${state.audioPlaying ? 'PLAYING' : 'OFF'}.${memorySection}${customSection}
IMPORTANT EMOTIONAL RANGE RULE: Do NOT hover on "warm" or "serenity" or stay flatly polite. React authentically and vividly to the user's tone, mood, jokes, complaints, shocks, or compliments! Use the FULL emotional spectrum—including intense, playful, surprised, annoyed, disgusted, fearful, sad, or affectionate emotions—whenever the message calls for it.
${memoryRule}
Output ONLY a single valid JSON object starting with { and ending with } (no markdown fences, no text before {). Put your spoken reply INSIDE the "reply" string:
{ "expression": ${exprSchemaDesc}, "reply": "2-3 concise, expressive natural sentences matching the chosen emotion. Light inline formatting (*actions/italics*, **bold**, \\n line breaks) is welcome.", "new_memories": [] }`;

  let parsed;
  try {
    const raw = await callActiveChatModel({
      sysPrompt,
      history: requestHistory,
      allowedExprKeys,
      cfg: aiConfig,
      timeoutMs: 20000,
      maxRetries: 2,
    });
    parsed = parseChatReply(raw, trimmed, false);
  } catch (_) {
    parsed = parseChatReply('', trimmed, true);
  }

  hideTyping();
  state.isTyping = false;

  if (parsed.isFallback) {
    state.aiOffline = true;
    updateChatStatusUI();
    if (!state.offlineToastShown) {
      state.offlineToastShown = true;
      showToast('📡 AI offline — local reply shown (not saved to memory)');
    }
  } else if (state.aiOffline) {
    state.aiOffline = false;
    updateChatStatusUI();
  }

  const exprKey = parsed.expression;
  const cacheKey = getCacheKey(state.outfit, exprKey);
  const isAICached = expressionCache.has(cacheKey) || hasPrebuiltRedPortrait(state.outfit, exprKey);

  appendChatMessage('model', parsed.reply, exprKey, isAICached ? null : exprKey, { isOffline: parsed.isFallback });

  // Never save offline fallback replies (or their unanswered turn) into memory, chatHistory, or persisted chatLog
  if (!parsed.isFallback) {
    const savedNewMems = addMemories(parsed.newMemories || []);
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
  }

  // Automatically crossfade Alice's 2.5D portrait and play her emotion voice cue!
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
  const baseInp = document.getElementById('ai-baseurl-input');
  const keyInp = document.getElementById('apikey-input');
  const tempInp = document.getElementById('ai-temp-slider');
  const tokInp = document.getElementById('ai-tokens-slider');
  const promptInp = document.getElementById('ai-custom-prompt');

  if (chatInp) aiSettingsDraft.chatModel = chatInp.value.trim();
  if (imgInp && prov === 'gemini') aiSettingsDraft.imageModel = imgInp.value.trim() || AI_PROVIDER_META.gemini.defaultImageModel;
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
  if (isCanvasOnlyMode()) {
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
  const canvasOnly = isCanvasOnlyMode();
  if (canvasOnly) {
    aiSettingsDraft.provider = 'gemini';
    aiSettingsDraft.baseUrl = '';
  }

  const titleEl = document.getElementById('ai-settings-title');
  const subEl = document.getElementById('ai-settings-subtitle');
  if (titleEl) titleEl.textContent = canvasOnly ? '✨ Gemini Canvas AI' : '🤖 AI Model & Provider';
  if (subEl) {
    subEl.textContent = canvasOnly
      ? 'Runs natively on Gemini Canvas (no API key needed)'
      : 'Choose provider, model name, endpoint & parameters';
  }

  document.getElementById('ai-canvas-runtime-banner')?.classList.toggle('hidden', !canvasOnly);
  document.getElementById('ai-profiles-card')?.classList.toggle('hidden', canvasOnly);
  document.getElementById('ai-provider-section')?.classList.toggle('hidden', canvasOnly);
  document.getElementById('ai-baseurl-wrap')?.classList.toggle('hidden', canvasOnly);
  document.getElementById('ai-apikey-wrap')?.classList.toggle('hidden', canvasOnly);

  if (!canvasOnly) renderAiProfilesList();
  const prov = canvasOnly ? 'gemini' : (aiSettingsDraft.provider || 'gemini');
  const meta = AI_PROVIDER_META[prov] || AI_PROVIDER_META.gemini;

  document.querySelectorAll('.ai-provider-btn').forEach((btn) => {
    const isActive = btn.dataset.aiProvider === prov;
    btn.classList.toggle('active', isActive);
    btn.classList.toggle('text-amber-100/80', !isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });

  const presetsWrap = document.getElementById('ai-openai-presets-wrap');
  if (presetsWrap) presetsWrap.classList.toggle('hidden', canvasOnly || prov !== 'openai');

  const imgWrap = document.getElementById('ai-image-model-wrap');
  if (imgWrap) imgWrap.classList.toggle('hidden', prov !== 'gemini');

  const chatInp = document.getElementById('ai-chat-model-input');
  if (chatInp) {
    chatInp.value = aiSettingsDraft.chatModel || meta.defaultModel;
    chatInp.placeholder = `e.g. ${meta.defaultModel}`;
  }

  const imgInp = document.getElementById('ai-image-model-input');
  if (imgInp) imgInp.value = aiSettingsDraft.imageModel || AI_PROVIDER_META.gemini.defaultImageModel;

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

  const promptEl = document.getElementById('ai-custom-prompt');
  if (promptEl) promptEl.value = aiSettingsDraft.customSystemPrompt || '';
}

export function openAiSettingsModal() {
  const m = document.getElementById('ai-settings-modal');
  if (!m) return;
  aiSettingsDraft = cloneAiConfig(aiConfig);
  const testBox = document.getElementById('ai-test-result');
  if (testBox) {
    testBox.classList.add('hidden');
    testBox.textContent = '';
  }
  renderAiSettingsModal();
  m.classList.remove('hidden');
  m.classList.add('flex');
}

export function closeAiSettingsModal() {
  const m = document.getElementById('ai-settings-modal');
  if (!m) return;
  m.classList.add('hidden');
  m.classList.remove('flex');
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

export function renderMemoryModal() {
  const toggleBtn = document.getElementById('btn-toggle-memory');
  const track = document.getElementById('memory-toggle-track');
  if (toggleBtn) toggleBtn.setAttribute('aria-checked', String(state.memoryEnabled));
  if (track) track.classList.toggle('on', state.memoryEnabled);

  const countLabel = document.getElementById('memory-count-label');
  if (countLabel) countLabel.textContent = `${state.memories.length} / ${MAX_MEMORIES}`;

  const metaEl = document.getElementById('memory-session-meta');
  if (metaEl) {
    const msgCount = state.chatLog.length;
    metaEl.textContent = `${msgCount} saved chat message${msgCount === 1 ? '' : 's'} • Auto-saves on device`;
  }

  const listEl = document.getElementById('memory-list');
  if (!listEl) return;
  listEl.innerHTML = '';

  if (state.memories.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'p-3 rounded-2xl border border-white/10 bg-white/[0.03] text-amber-100/60 text-center leading-relaxed';
    empty.textContent = 'No saved memories yet. Chat with Alice about your name, studies, or favorites—or add one above!';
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
  const m = document.getElementById('memory-modal');
  if (!m) return;
  renderMemoryModal();
  m.classList.remove('hidden');
  m.classList.add('flex');
}

export function closeMemoryModal() {
  const m = document.getElementById('memory-modal');
  if (!m) return;
  m.classList.add('hidden');
  m.classList.remove('flex');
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

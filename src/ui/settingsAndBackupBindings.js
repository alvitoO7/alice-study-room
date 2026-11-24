// ============================================================================
// Unified 4-Category Settings Hub, Audio Mixer, Quality, AI & Backup Bindings
// ============================================================================
import {
  MODE_META,
  PERSONALITY_ARCHETYPES,
  getScheduleItemForDate,
} from '../character/aliceCatalog.js';
import {
  state,
  CHARACTERS_STORAGE_KEY,
  SESSION_STORAGE_KEY,
  MEMORY_STORAGE_KEY,
  storageRemove,
  expressionCache,
  getActiveCharacterProfile,
  listCharacterProfiles,
  resetActiveCharacterMoodToBaseline,
  setActiveCharacterArchetype,
  restorePersistedState,
  saveMemoriesToStorage,
  addMemories,
  saveSessionState,
  buildBackupPayload,
  buildCompactBackupJson,
  importBackupJson,
  mapExprForMode,
} from '../character/statePersistence.js';
import { deleteCharacterPortraitsFromDB } from '../character/portraitStore.js';
import {
  isCanvasOnlyMode,
  AI_PROVIDER_META,
  OPENAI_QUICK_PRESETS,
  aiConfig,
  saveAiConfig,
  resetAiConfig,
  resetCachedApiSurface,
  saveCurrentAsAiProfile,
  callActiveChatModel,
} from '../ai/providerEngine.js';
import {
  selectExpression,
  switchActiveCharacterAndHydrate,
} from '../character/portraitController.js';
import {
  audioEngine,
  voiceBufferCache,
  clearCustomVoicePackFromDB,
} from '../audio/voiceAndLofiAudio.js';
import {
  transitionCamera,
  rebuildAliceGeometry,
} from '../scene/studyRoomV2.js';
import { mountSecondaryModals } from './secondaryModals.js';
import {
  toggleAmbientAudio,
  toggleVoiceReactions,
  cycleRainMode,
  syncAudioMixerUI,
  setLofiChannelSelection,
  applyGraphicsQualityPreset,
  toggleTelemetryHud,
  setActiveSheet,
  setStudioTab,
  updateVoiceControlsUI,
  renderVoiceStudioUI,
  updateClockUI,
  syncAutoSchedule,
  openSettingsModal,
  closeSettingsModal,
  setSettingsTab,
  openScheduleModal,
  closeScheduleModal,
  renderScheduleTab,
  renderAllExpressionUIs,
  isModalGhostClickBlocked,
  showToast,
} from './roomAndStudioUI.js';
import {
  updateChatStatusUI,
  chatMessagesEl,
  scrollChatToBottom,
  applyChatExpandedUI,
  appendChatMessage,
  cloneAiConfig,
  aiSettingsDraft,
  setAiSettingsDraft,
  commitDraftInputsToMemory,
  updateApiKeyStatusUI,
  renderAiSettingsModal,
  updateMemoryBadgeUI,
  renderMoodInspectorUI,
  renderMemoryModal,
  applyRestoredControlsUI,
} from './modalsAndChatUI.js';

export function bindSettingsAndBackupEvents() {
  mountSecondaryModals();

  // Unified Settings Hub Launchers & Tab Bar
  document.getElementById('btn-top-settings')?.addEventListener('click', (e) => {
    e.stopPropagation();
    audioEngine.playClick(700);
    openSettingsModal(state.settingsTab || 'ai');
  });
  document.getElementById('btn-room-open-av')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.activeSheet !== 'room') return;
    audioEngine.playClick(700);
    openSettingsModal('av');
  });
  document.getElementById('btn-open-memory')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.activeSheet !== 'room') return;
    audioEngine.playClick(700);
    openSettingsModal('memory');
  });
  document.getElementById('btn-open-memory-chat')?.addEventListener('click', (e) => {
    e.stopPropagation();
    audioEngine.playClick(700);
    openSettingsModal('memory');
  });
  document.getElementById('btn-open-ai-settings')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.activeSheet !== 'room') return;
    audioEngine.playClick(700);
    openSettingsModal('ai');
  });
  document.getElementById('btn-open-ai-chat')?.addEventListener('click', (e) => {
    e.stopPropagation();
    audioEngine.playClick(700);
    openSettingsModal('ai');
  });

  const settingsModalEl = document.getElementById('settings-modal');
  document.getElementById('btn-close-settings')?.addEventListener('click', closeSettingsModal);
  settingsModalEl?.addEventListener('click', (e) => {
    if (e.target === settingsModalEl && !isModalGhostClickBlocked()) closeSettingsModal();
  });
  document.querySelectorAll('.settings-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audioEngine.playClick(680);
      setSettingsTab(btn.dataset.settingsTab);
    });
  });

  // Character Settings Tab Shortcuts
  document.getElementById('btn-settings-open-face')?.addEventListener('click', () => {
    audioEngine.playClick(700);
    closeSettingsModal();
    setStudioTab('face');
    setActiveSheet('face');
  });
  document.getElementById('btn-settings-open-voice')?.addEventListener('click', () => {
    audioEngine.playClick(700);
    closeSettingsModal();
    setStudioTab('voice');
    setActiveSheet('face');
  });
  document.getElementById('btn-settings-open-schedule')?.addEventListener('click', () => {
    audioEngine.playClick(700);
    closeSettingsModal();
    openScheduleModal();
  });

  // 4-Bus Audio Mixer & Lo-Fi Channel Controls
  document.getElementById('btn-toggle-music-mixer')?.addEventListener('click', () => toggleAmbientAudio());
  document.querySelectorAll('.lofi-channel-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audioEngine.playClick(700);
      setLofiChannelSelection(btn.dataset.lofiChannel);
    });
  });
  document.getElementById('btn-mixer-rain-mode')?.addEventListener('click', () => {
    cycleRainMode();
    syncAudioMixerUI();
  });
  document.getElementById('btn-toggle-voice-mixer')?.addEventListener('click', toggleVoiceReactions);

  const musicVolSlider = document.getElementById('slider-music-vol');
  if (musicVolSlider) {
    musicVolSlider.addEventListener('input', (e) => {
      const v = Math.max(0, Math.min(1, parseFloat(e.target.value) || 0));
      state.musicVolume = v;
      audioEngine.setMusicVolume(v);
      syncAudioMixerUI();
    });
    musicVolSlider.addEventListener('change', () => saveSessionState());
  }

  const rainVolSlider = document.getElementById('slider-rain-vol');
  if (rainVolSlider) {
    rainVolSlider.addEventListener('input', (e) => {
      const v = Math.max(0, Math.min(1, parseFloat(e.target.value) || 0));
      state.rainVolume = v;
      audioEngine.setRainVolume(v);
      syncAudioMixerUI();
    });
    rainVolSlider.addEventListener('change', () => saveSessionState());
  }

  const mixerVoiceVolSlider = document.getElementById('slider-mixer-voice-vol');
  if (mixerVoiceVolSlider) {
    mixerVoiceVolSlider.addEventListener('input', (e) => {
      const v = Math.max(0.1, Math.min(1.0, parseFloat(e.target.value) || 0.85));
      state.voiceVolume = v;
      audioEngine.setVoiceVolume(v);
      updateVoiceControlsUI();
    });
    mixerVoiceVolSlider.addEventListener('change', () => {
      saveSessionState();
      audioEngine.unlockAndResume();
      audioEngine.playEmotionVoice(state.expression, { force: true });
    });
  }

  const foleyVolSlider = document.getElementById('slider-foley-vol');
  if (foleyVolSlider) {
    foleyVolSlider.addEventListener('input', (e) => {
      const v = Math.max(0, Math.min(1, parseFloat(e.target.value) || 0));
      state.foleyVolume = v;
      audioEngine.setFoleyVolume(v);
      syncAudioMixerUI();
    });
    foleyVolSlider.addEventListener('change', () => {
      audioEngine.unlockAndResume();
      audioEngine.playClick(740);
      saveSessionState();
    });
  }

  // Graphics Quality Presets & Telemetry HUD
  document.querySelectorAll('.quality-preset-card').forEach((card) => {
    card.addEventListener('click', () => {
      audioEngine.playClick(740);
      applyGraphicsQualityPreset(card.dataset.qualityPreset, { announce: true });
    });
  });
  document.getElementById('btn-toggle-telemetry')?.addEventListener('click', () => {
    audioEngine.playClick(680);
    toggleTelemetryHud();
  });
  document.getElementById('btn-close-telemetry-hud')?.addEventListener('click', () => {
    audioEngine.playClick(580);
    toggleTelemetryHud(false, { announce: false });
  });

  // Memory, Mood Inspector, Export / Import & Session Reset
  document.getElementById('btn-toggle-memory')?.addEventListener('click', () => {
    state.memoryEnabled = !state.memoryEnabled;
    saveMemoriesToStorage();
    audioEngine.playClick(state.memoryEnabled ? 760 : 540);
    renderMemoryModal();
    updateMemoryBadgeUI();
    showToast(state.memoryEnabled ? '🧠 Auto-remember ON' : '🧠 Auto-remember paused');
  });

  document.getElementById('memory-add-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = document.getElementById('memory-add-input');
    const val = (inp?.value || '').trim();
    if (!val) return;
    const added = addMemories([val], { respectToggle: false });
    if (inp) inp.value = '';
    renderMemoryModal();
    updateMemoryBadgeUI();
    const charName = getActiveCharacterProfile()?.name || 'Alice';
    if (added.length > 0) {
      audioEngine.playChime();
      showToast(`🧠 Saved to ${charName}'s memory!`);
    } else {
      showToast(`${charName} already remembers that!`);
    }
  });

  document.getElementById('btn-toggle-mood-inspector')?.addEventListener('click', (e) => {
    const panel = document.getElementById('mood-inspector-panel');
    const chev = document.getElementById('mood-inspector-chevron');
    if (!panel) return;
    const willOpen = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !willOpen);
    e.currentTarget.setAttribute('aria-expanded', String(willOpen));
    if (chev) chev.textContent = willOpen ? '▴' : '▾';
    if (willOpen) renderMoodInspectorUI();
    audioEngine.playClick(660);
  });

  document.querySelectorAll('.archetype-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const archId = btn.dataset.archetype;
      if (!PERSONALITY_ARCHETYPES[archId]) return;
      setActiveCharacterArchetype(archId);
      renderMoodInspectorUI();
      audioEngine.playClick(720);
      showToast(`${PERSONALITY_ARCHETYPES[archId].emoji} Archetype: ${PERSONALITY_ARCHETYPES[archId].label}`);
    });
  });

  document.getElementById('btn-reset-mood-baseline')?.addEventListener('click', () => {
    resetActiveCharacterMoodToBaseline();
    state.expression = 'warm';
    selectExpression('warm', { generateIfMissing: false, silent: true });
    renderMoodInspectorUI();
    audioEngine.playClick(600);
    showToast('↺ Mood reset to personality baseline');
  });

  const transferToggleBtn = document.getElementById('btn-toggle-transfer-text');
  const transferPanel = document.getElementById('memory-transfer-panel');
  const transferChevron = document.getElementById('transfer-text-chevron');
  const transferTextarea = document.getElementById('memory-transfer-textarea');
  const importFileInput = document.getElementById('memory-import-file-input');

  const copyTextWithFallback = async (value) => {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(value);
        return true;
      } catch (_) {}
    }
    try {
      if (transferTextarea) {
        transferTextarea.value = value;
        transferTextarea.focus();
        transferTextarea.select();
        return document.execCommand('copy');
      }
    } catch (_) {}
    return false;
  };

  transferToggleBtn?.addEventListener('click', () => {
    if (!transferPanel) return;
    const willOpen = transferPanel.classList.contains('hidden');
    transferPanel.classList.toggle('hidden', !willOpen);
    if (transferChevron) transferChevron.textContent = willOpen ? '▴' : '▾';
    audioEngine.playClick(640);
  });

  document.getElementById('btn-export-memory')?.addEventListener('click', () => {
    const fullJson = JSON.stringify(buildBackupPayload(), null, 2);
    const compact = buildCompactBackupJson();
    if (transferTextarea) transferTextarea.value = compact.json;
    const filename = `alice-memory-session-${new Date().toISOString().slice(0, 10)}.json`;

    if (window.AndroidBridge && typeof window.AndroidBridge.saveBackupJson === 'function') {
      audioEngine.playChime();
      window.AndroidBridge.saveBackupJson(fullJson, filename);
      showToast('💾 Saving backup to Downloads/AliceStudyRoom...');
      return;
    }

    let downloaded = false;
    try {
      const blob = new Blob([fullJson], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      downloaded = true;
    } catch (_) {}

    if (transferPanel?.classList.contains('hidden')) {
      transferPanel.classList.remove('hidden');
      if (transferChevron) transferChevron.textContent = '▴';
    }
    audioEngine.playChime();
    showToast(downloaded
      ? `⬇ Exported ${state.memories.length} memories & ${state.chatLog.length} messages`
      : '📋 Compact backup JSON ready below — tap Copy JSON');
  });

  document.getElementById('btn-copy-memory-json')?.addEventListener('click', async () => {
    const compact = buildCompactBackupJson();
    if (transferTextarea) transferTextarea.value = compact.json;
    const copied = await copyTextWithFallback(compact.json);
    const kb = Math.max(1, Math.round(compact.byteLength / 1024));
    audioEngine.playClick(760);
    if (compact.exceededSafeClipboard) {
      showToast(`⚠️ Backup is ${kb} KB — Android clipboard may truncate it; tap Export JSON File instead!`);
    } else if (copied) {
      showToast(`📋 Copied compact backup (${kb} KB · ${state.memories.length} mem)`);
    } else {
      showToast('Selected compact JSON — press Ctrl/Cmd+C to copy');
    }
  });

  document.getElementById('btn-import-memory-file')?.addEventListener('click', () => {
    audioEngine.playClick(680);
    if (importFileInput) {
      importFileInput.value = '';
      importFileInput.click();
    }
  });

  importFileInput?.addEventListener('change', async (e) => {
    const file = e.target?.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      if (transferTextarea) transferTextarea.value = raw;
      const res = importBackupJson(raw);
      audioEngine.playChime();
      const parts = [`${res.totalMemories} memories`];
      if (res.restoredSession) parts.push(`${res.chatMessages} chat messages`);
      showToast(`✅ Restored ${parts.join(' & ')}!`);
    } catch (err) {
      showToast(`Import failed: ${err.message || 'Invalid JSON file'}`);
    }
  });

  document.getElementById('btn-import-memory-text')?.addEventListener('click', () => {
    const raw = (transferTextarea?.value || '').trim();
    if (!raw) {
      showToast('Paste an exported JSON backup first');
      return;
    }
    try {
      const res = importBackupJson(raw);
      audioEngine.playChime();
      const parts = [`${res.totalMemories} memories`];
      if (res.restoredSession) parts.push(`${res.chatMessages} chat messages`);
      showToast(`✅ Restored ${parts.join(' & ')}!`);
    } catch (err) {
      showToast(`Import failed: ${err.message || 'Invalid JSON'}`);
    }
  });

  document.getElementById('btn-clear-chat')?.addEventListener('click', () => {
    state.chatLog = [];
    state.chatHistory = [];
    if (chatMessagesEl) chatMessagesEl.innerHTML = '';
    const prof = getActiveCharacterProfile();
    const greeting = prof.id === 'alice'
      ? MODE_META[state.mode].greeting
      : `Fresh chat ready! Hi again, I'm ${prof.name}.`;
    appendChatMessage('model', greeting, mapExprForMode('warm'));
    saveSessionState();
    renderMemoryModal();
    updateMemoryBadgeUI();
    audioEngine.playClick(600);
    showToast('💬 Chat cleared (long-term memories kept)');
  });

  let resetConfirmArmed = false;
  let resetConfirmTimer = null;
  const resetSessionBtn = document.getElementById('btn-reset-session');
  if (resetSessionBtn) {
    resetSessionBtn.addEventListener('click', async () => {
      if (!resetConfirmArmed) {
        resetConfirmArmed = true;
        resetSessionBtn.textContent = 'Tap again to confirm';
        clearTimeout(resetConfirmTimer);
        resetConfirmTimer = setTimeout(() => {
          resetConfirmArmed = false;
          resetSessionBtn.textContent = 'Reset All Data';
        }, 3500);
        return;
      }
      resetConfirmArmed = false;
      clearTimeout(resetConfirmTimer);
      resetSessionBtn.textContent = 'Reset All Data';
      const existingCharIds = listCharacterProfiles().map((p) => p.id);
      storageRemove(CHARACTERS_STORAGE_KEY);
      storageRemove(SESSION_STORAGE_KEY);
      storageRemove(MEMORY_STORAGE_KEY);
      audioEngine.stopVoice();
      expressionCache.clear?.({ clearThumbs: true, clearGenerated: true });
      await Promise.all(existingCharIds.map(async (cid) => {
        await deleteCharacterPortraitsFromDB(cid).catch(() => {});
        await clearCustomVoicePackFromDB(cid).catch(() => {});
      }));
      for (const k of Array.from(voiceBufferCache.keys())) {
        if (k.startsWith('custom:')) voiceBufferCache.delete(k);
      }
      restorePersistedState();
      state.memories = [];
      state.memoryEnabled = true;
      state.chatLog = [];
      state.chatHistory = [];
      state.lastVisitAt = null;
      state.userToggledLamp = false;
      state.userToggledFairy = false;
      state.chatDetent = 'half';
      state.chatExpanded = false;
      state.autoSchedule = true;
      state.lastAutoSlotId = '';
      state.outfit = 'red';
      state.expandedEmotions = true;
      state.expression = 'warm';
      state.wheelFilter = 'primary';
      state.cameraPreset = 'desk';
      state.trackingMode = 'follow';
      state.cutoutAlgo = 'chroma';
      state.tolerance = 48; state.feather = 2; state.portraitScale = 1.0; state.verticalOffset = 0.0; state.curveDepth = 0.08;
      state.voiceEnabled = true;
      state.voiceVolume = 0.85;
      state.musicEnabled = true;
      state.musicVolume = 0.50;
      state.rainVolume = 0.70;
      state.foleyVolume = 0.75;
      state.lofiChannel = 'auto';
      state.graphicsQuality = 'auto';
      state.telemetryVisible = false;
      audioEngine.setVolumes({ musicVolume: 0.50, rainVolume: 0.70, voiceVolume: 0.85, foleyVolume: 0.75 });
      audioEngine.setLofiChannel('auto');
      resetActiveCharacterMoodToBaseline();
      await switchActiveCharacterAndHydrate('alice');
      if (chatMessagesEl) chatMessagesEl.innerHTML = '';
      applyRestoredControlsUI();
      applyChatExpandedUI();
      updateVoiceControlsUI();
      renderVoiceStudioUI();
      applyGraphicsQualityPreset('auto', { announce: false });
      toggleTelemetryHud(false, { announce: false });
      syncAudioMixerUI();
      transitionCamera('desk', false);
      rebuildAliceGeometry();
      syncAutoSchedule(new Date(), { force: true, announce: false });
      appendChatMessage('model', MODE_META[state.mode].greeting, state.expression);
      renderAllExpressionUIs();
      renderMemoryModal();
      updateMemoryBadgeUI();
      closeSettingsModal();
      scrollChatToBottom();
      showToast('🧹 Reset chat, memories, companions, voice & room preferences');
    });
  }

  // AI Model & Provider Configuration Controls
  document.querySelectorAll('.ai-provider-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextProv = btn.dataset.aiProvider;
      if (!AI_PROVIDER_META[nextProv]) return;
      audioEngine.playClick(680);
      commitDraftInputsToMemory();
      aiSettingsDraft.provider = nextProv;
      const prevMetaModels = Object.values(AI_PROVIDER_META).map((m) => m.defaultModel);
      if (!aiSettingsDraft.chatModel || prevMetaModels.includes(aiSettingsDraft.chatModel) || nextProv !== aiConfig.provider) {
        aiSettingsDraft.chatModel = nextProv === aiConfig.provider
          ? aiConfig.chatModel
          : AI_PROVIDER_META[nextProv].defaultModel;
        aiSettingsDraft.baseUrl = nextProv === aiConfig.provider
          ? aiConfig.baseUrl
          : (nextProv === 'gemini' ? '' : AI_PROVIDER_META[nextProv].defaultBaseUrl);
      }
      renderAiSettingsModal();
    });
  });

  document.querySelectorAll('.ai-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = OPENAI_QUICK_PRESETS[btn.dataset.aiPreset];
      if (!preset) return;
      audioEngine.playClick(720);
      commitDraftInputsToMemory();
      aiSettingsDraft.provider = 'openai';
      aiSettingsDraft.baseUrl = preset.baseUrl;
      aiSettingsDraft.chatModel = preset.model;
      renderAiSettingsModal();
      showToast(`⚡ Preset: ${preset.label} (${preset.model})`);
    });
  });

  document.getElementById('ai-temp-slider')?.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    aiSettingsDraft.temperature = val;
    const out = document.getElementById('ai-temp-val');
    if (out) out.textContent = val.toFixed(2);
  });
  document.getElementById('ai-tokens-slider')?.addEventListener('input', (e) => {
    const val = Math.round(parseFloat(e.target.value));
    aiSettingsDraft.maxTokens = val;
    const out = document.getElementById('ai-tokens-val');
    if (out) out.textContent = String(val);
  });

  document.querySelectorAll('.ai-prompt-profile-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.promptProfile;
      if (!['auto', 'full', 'compact'].includes(mode)) return;
      commitDraftInputsToMemory();
      aiSettingsDraft.promptProfile = mode;
      audioEngine.playClick(680);
      renderAiSettingsModal();
    });
  });

  document.getElementById('btn-toggle-deep-appraisal')?.addEventListener('click', () => {
    commitDraftInputsToMemory();
    aiSettingsDraft.deepAppraisal = !aiSettingsDraft.deepAppraisal;
    audioEngine.playClick(aiSettingsDraft.deepAppraisal ? 760 : 540);
    renderAiSettingsModal();
  });

  document.getElementById('btn-clear-provider-key')?.addEventListener('click', () => {
    const prov = aiSettingsDraft.provider || 'gemini';
    aiSettingsDraft.apiKeys[prov] = '';
    const inp = document.getElementById('apikey-input');
    if (inp) inp.value = '';
    renderAiSettingsModal();
    audioEngine.playClick(560);
    showToast(prov === 'gemini' ? '🔑 Cleared custom Gemini key (will use default)' : `🔑 Cleared ${AI_PROVIDER_META[prov].label} key`);
  });

  const handleSaveAiProfile = () => {
    commitDraftInputsToMemory();
    const prov = aiSettingsDraft.provider || 'gemini';
    if (!aiSettingsDraft.chatModel) aiSettingsDraft.chatModel = AI_PROVIDER_META[prov].defaultModel;
    const nameInp = document.getElementById('ai-profile-name-input');
    const { profile, updated } = saveCurrentAsAiProfile(nameInp?.value || '', aiSettingsDraft);
    setAiSettingsDraft(cloneAiConfig(aiConfig));
    if (nameInp) nameInp.value = '';
    state.aiOffline = false;
    state.offlineToastShown = false;
    renderAiSettingsModal();
    updateApiKeyStatusUI();
    updateChatStatusUI();
    audioEngine.playChime();
    showToast(updated ? `📁 Updated profile "${profile.name}"` : `📁 Saved profile "${profile.name}"`);
  };
  document.getElementById('btn-save-ai-profile')?.addEventListener('click', handleSaveAiProfile);
  document.getElementById('ai-profile-name-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSaveAiProfile();
    }
  });

  document.getElementById('btn-save-ai')?.addEventListener('click', () => {
    commitDraftInputsToMemory();
    const canvasOnly = isCanvasOnlyMode();
    const prov = canvasOnly ? 'gemini' : (aiSettingsDraft.provider || 'gemini');
    aiSettingsDraft.provider = prov;
    if (!aiSettingsDraft.chatModel) aiSettingsDraft.chatModel = AI_PROVIDER_META[prov].defaultModel;
    saveAiConfig(aiSettingsDraft);
    resetCachedApiSurface();
    state.aiOffline = false;
    state.offlineToastShown = false;
    updateApiKeyStatusUI();
    updateChatStatusUI();
    audioEngine.playChime();
    closeSettingsModal();
    showToast(canvasOnly
      ? `✨ Canvas AI: ${aiConfig.chatModel}`
      : `🤖 Active: ${AI_PROVIDER_META[aiConfig.provider].label} · ${aiConfig.chatModel}`);
  });

  document.getElementById('btn-reset-ai')?.addEventListener('click', () => {
    resetAiConfig();
    setAiSettingsDraft(cloneAiConfig(aiConfig));
    state.aiOffline = false;
    state.offlineToastShown = false;
    renderAiSettingsModal();
    updateApiKeyStatusUI();
    updateChatStatusUI();
    audioEngine.playClick(620);
    showToast(isCanvasOnlyMode() ? '✨ Reset to Gemini Canvas defaults' : '🤖 Reset AI settings to Gemini defaults');
  });

  document.getElementById('btn-test-ai')?.addEventListener('click', async () => {
    commitDraftInputsToMemory();
    const testBtn = document.getElementById('btn-test-ai');
    const box = document.getElementById('ai-test-result');
    if (!box) return;
    const canvasOnly = isCanvasOnlyMode();
    const testCfg = cloneAiConfig(aiSettingsDraft);
    if (canvasOnly) testCfg.provider = 'gemini';
    if (!testCfg.chatModel) testCfg.chatModel = AI_PROVIDER_META[testCfg.provider].defaultModel;
    box.className = 'p-2.5 rounded-xl border border-white/15 bg-white/[0.05] text-amber-100/85 text-xs leading-snug';
    box.textContent = canvasOnly
      ? `Testing Gemini Canvas (${testCfg.chatModel})...`
      : `Testing ${AI_PROVIDER_META[testCfg.provider].label} (${testCfg.chatModel})...`;
    if (testBtn) testBtn.disabled = true;
    const t0 = performance.now();
    try {
      const raw = await callActiveChatModel({
        sysPrompt: 'Reply ONLY as valid JSON: {"expression":"warm","reply":"Hi!","new_memories":[]}',
        history: [{ role: 'user', parts: [{ text: 'Ping! Reply briefly.' }] }],
        allowedExprKeys: ['warm', 'happy', 'cozy', 'thinking', 'excited'],
        cfg: testCfg,
        timeoutMs: 15000,
        maxRetries: 1,
      });
      const ms = Math.round(performance.now() - t0);
      if (!raw || !raw.trim()) throw new Error('Empty response received');
      box.className = 'p-2.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-100 text-xs leading-snug';
      box.textContent = canvasOnly
        ? `✅ Connected via Gemini Canvas (${testCfg.chatModel}) in ${ms}ms!`
        : `✅ Connected to ${testCfg.chatModel} in ${ms}ms! Tap Save to activate.`;
      audioEngine.playChime();
    } catch (err) {
      box.className = 'p-2.5 rounded-xl border border-rose-400/45 bg-rose-500/15 text-rose-100 text-xs leading-snug';
      box.textContent = `⚠️ Failed: ${err?.message || (canvasOnly ? 'Could not reach Gemini Canvas' : 'Could not reach provider')}`;
    } finally {
      if (testBtn) testBtn.disabled = false;
    }
  });

  // Schedule Modal & Clock-Driven Auto-Schedule Controls (with ghost-click guard)
  const schedModalEl = document.getElementById('schedule-modal');
  schedModalEl?.addEventListener('click', (e) => {
    if (isModalGhostClickBlocked()) {
      e.preventDefault();
      e.stopImmediatePropagation?.();
      e.stopPropagation();
    }
  }, true);
  document.getElementById('btn-close-schedule')?.addEventListener('click', closeScheduleModal);
  schedModalEl?.addEventListener('click', (e) => {
    if (e.target === schedModalEl && !isModalGhostClickBlocked()) closeScheduleModal();
  });
  document.querySelectorAll('.sched-tab').forEach((b) => b.addEventListener('click', () => renderScheduleTab(b.dataset.schedTab)));
  document.getElementById('btn-toggle-autoschedule')?.addEventListener('click', () => {
    state.autoSchedule = !state.autoSchedule;
    audioEngine.playClick(state.autoSchedule ? 760 : 540);
    updateClockUI();
    saveSessionState();
    if (state.autoSchedule) {
      syncAutoSchedule(new Date(), { force: true, announce: true });
    } else {
      showToast('🕒 Auto-schedule paused (manual mode)');
    }
  });
  document.getElementById('btn-sync-schedule-now')?.addEventListener('click', () => {
    audioEngine.playChime();
    syncAutoSchedule(new Date(), { force: true, announce: true });
    closeScheduleModal();
  });
}

// ============================================================================
// Unified 4-Category Settings Hub, Audio Mixer, Quality, AI & Backup Bindings
// ============================================================================
import {
  MODE_META,
  OUTFIT_META,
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
  getActiveCharacterId,
  getActiveCharacterProfile,
  listCharacterProfiles,
  resetActiveCharacterMoodToBaseline,
  setActiveCharacterArchetype,
  executeGranularResetState,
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
  getGeneratedPoseCountsByOutfit,
  buildActiveCharacterPackZip,
  buildCompactClipboardPackZip,
  renderPackCardPngDataUrl,
  importPortraitPackFromSource,
} from '../character/portraitPackBridge.js';
import {
  bytesToBase64,
  utf8ToBase64,
  ingestPackClipboardText,
} from '../character/portraitPackZip.js';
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
  toggleQualityAuto,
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
    openSettingsModal(state.settingsTab || 'av');
  });
  document.getElementById('btn-open-memory-chat')?.addEventListener('click', (e) => {
    e.stopPropagation();
    audioEngine.playClick(700);
    openSettingsModal('memory');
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
      const v = Math.max(0.1, Math.min(1.0, parseFloat(e.target.value) || 0.50));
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

  // Graphics Quality Auto Switch + 3-Tier Segmented Bar & Telemetry HUD
  document.getElementById('btn-toggle-quality-auto')?.addEventListener('click', () => {
    audioEngine.playClick(720);
    toggleQualityAuto({ announce: true });
  });
  document.querySelectorAll('.quality-tier-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled || btn.getAttribute('aria-disabled') === 'true' || state.graphicsQuality === 'auto') return;
      audioEngine.playClick(740);
      applyGraphicsQualityPreset(btn.dataset.qualityTier, { announce: true });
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

  const triggerDataUrlDownload = (dataUrl, filename) => {
    try {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      return true;
    } catch (_) {
      return false;
    }
  };

  const isElementVisible = (el) => Boolean(el && el.offsetParent !== null && getComputedStyle(el).display !== 'none');

  const copyTextWithFallback = async (value, visibleTextarea = null) => {
    const str = String(value || '');
    if (window.AndroidBridge && typeof window.AndroidBridge.setClipboardText === 'function') {
      try {
        if (window.AndroidBridge.setClipboardText('AliceStudyRoom', str)) return true;
      } catch (_) {}
    }
    let copied = false;
    // 1. Synchronous non-hidden selection copy FIRST inside user gesture (never select inside display:none!)
    try {
      if (isElementVisible(visibleTextarea)) {
        visibleTextarea.value = str;
        visibleTextarea.focus();
        visibleTextarea.select();
        visibleTextarea.setSelectionRange(0, str.length);
        if (visibleTextarea.selectionEnd > visibleTextarea.selectionStart) {
          copied = document.execCommand('copy');
        }
      } else {
        const tmp = document.createElement('textarea');
        tmp.value = str;
        tmp.setAttribute('readonly', '');
        tmp.style.cssText = 'position:fixed;top:0;left:-9999px;width:2px;height:2px;opacity:0;';
        document.body.appendChild(tmp);
        tmp.focus();
        tmp.select();
        tmp.setSelectionRange(0, str.length);
        if (tmp.selectionEnd > tmp.selectionStart) {
          copied = document.execCommand('copy');
        }
        tmp.remove();
      }
    } catch (_) {}
    // 2. Also invoke async navigator.clipboard.writeText
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(str);
        copied = true;
      } catch (_) {}
    }
    return copied;
  };

  transferToggleBtn?.addEventListener('click', () => {
    if (!transferPanel) return;
    const willOpen = transferPanel.classList.contains('hidden');
    transferPanel.classList.toggle('hidden', !willOpen);
    if (transferChevron) transferChevron.textContent = willOpen ? '▴' : '▾';
    audioEngine.playClick(640);
  });

  document.getElementById('btn-export-memory')?.addEventListener('click', async () => {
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

    // Open paste/copy drawer FIRST so visible transferTextarea is non-hidden for synchronous copy, AND fire data: download!
    if (transferPanel?.classList.contains('hidden')) {
      transferPanel.classList.remove('hidden');
      if (transferChevron) transferChevron.textContent = '▴';
    }
    const copied = await copyTextWithFallback(compact.json, transferTextarea);
    const downloaded = triggerDataUrlDownload(`data:application/json;base64,${utf8ToBase64(fullJson)}`, filename);
    const kb = Math.max(1, Math.round(compact.byteLength / 1024));
    audioEngine.playChime();
    if (downloaded && copied) {
      showToast(`⬇ Exported ${filename} & copied compact JSON (${kb} KB)`);
    } else if (downloaded) {
      showToast(`⬇ Exported ${state.memories.length} memories & ${state.chatLog.length} messages`);
    } else if (copied) {
      showToast(`📋 Copied compact backup (${kb} KB · ${state.memories.length} mem)`);
    } else {
      showToast('📋 Compact backup JSON ready below — tap Copy JSON');
    }
  });

  document.getElementById('btn-toggle-offline-persist')?.addEventListener('click', () => {
    state.allowOfflinePersistence = !state.allowOfflinePersistence;
    saveSessionState();
    renderMemoryModal();
    audioEngine.playClick(state.allowOfflinePersistence ? 760 : 580);
    showToast(state.allowOfflinePersistence
      ? '💾 Offline chats will now save to history & memory'
      : '🔒 Offline chats stay ephemeral (won’t save to history)');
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

  // Customizable Granular Reset (Current Companion vs All Companions)
  let resetScope = 'current';
  let resetConfirmArmed = false;
  let resetConfirmTimer = null;
  const executeResetBtn = document.getElementById('btn-execute-reset');
  const resetScopeBtns = Array.from(document.querySelectorAll('.reset-scope-btn'));
  const resetCheckboxes = Array.from(document.querySelectorAll('.reset-target-cb'));

  const syncResetScopeUI = () => {
    resetScopeBtns.forEach((btn) => {
      const active = btn.dataset.resetScope === resetScope;
      btn.classList.toggle('bg-rose-500/25', active);
      btn.classList.toggle('border-rose-300/50', active);
      btn.classList.toggle('text-white', active);
      btn.classList.toggle('bg-white/[0.05]', !active);
      btn.classList.toggle('border-white/15', !active);
      btn.classList.toggle('text-amber-100/80', !active);
    });
  };
  syncResetScopeUI();

  resetScopeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      resetScope = btn.dataset.resetScope === 'all' ? 'all' : 'current';
      resetConfirmArmed = false;
      clearTimeout(resetConfirmTimer);
      if (executeResetBtn) executeResetBtn.textContent = '🗑 Reset Selected Data';
      audioEngine.playClick(640);
      syncResetScopeUI();
    });
  });

  document.getElementById('btn-reset-select-all')?.addEventListener('click', () => {
    const allChecked = resetCheckboxes.every((cb) => cb.checked);
    resetCheckboxes.forEach((cb) => { cb.checked = !allChecked; });
    audioEngine.playClick(680);
  });

  if (executeResetBtn) {
    executeResetBtn.addEventListener('click', async () => {
      const targets = {};
      resetCheckboxes.forEach((cb) => {
        if (cb.dataset.resetTarget) targets[cb.dataset.resetTarget] = cb.checked;
      });
      const anyChecked = Object.values(targets).some(Boolean);
      if (!anyChecked) {
        showToast('Select at least one category to reset');
        return;
      }
      if (!resetConfirmArmed) {
        resetConfirmArmed = true;
        executeResetBtn.textContent = '⚠️ Tap Again to Confirm Reset';
        clearTimeout(resetConfirmTimer);
        resetConfirmTimer = setTimeout(() => {
          resetConfirmArmed = false;
          executeResetBtn.textContent = '🗑 Reset Selected Data';
        }, 4000);
        return;
      }
      resetConfirmArmed = false;
      clearTimeout(resetConfirmTimer);
      executeResetBtn.textContent = '🗑 Reset Selected Data';

      const existingCharIds = resetScope === 'all'
        ? listCharacterProfiles().map((p) => p.id)
        : [getActiveCharacterId()];

      const { plan } = executeGranularResetState({ scope: resetScope, targets });

      if (plan.assets) {
        audioEngine.stopVoice();
        if (plan.scope === 'all') {
          expressionCache.clear?.({ clearThumbs: true, clearGenerated: true });
          for (const k of Array.from(voiceBufferCache.keys())) {
            if (k.startsWith('custom:')) voiceBufferCache.delete(k);
          }
        } else {
          const cid = getActiveCharacterId();
          for (const [k, entry] of Array.from(expressionCache.entries?.() || [])) {
            const entryCid = entry?.characterId || (k.split('::').length >= 4 ? k.split('::')[0] : 'alice');
            if (entryCid === cid) expressionCache.delete(k);
          }
          for (const k of Array.from(voiceBufferCache.keys())) {
            if (k.startsWith(`custom:${cid}:`)) voiceBufferCache.delete(k);
          }
        }
        await Promise.all(existingCharIds.map(async (cid) => {
          await deleteCharacterPortraitsFromDB(cid).catch(() => {});
          await clearCustomVoicePackFromDB(cid).catch(() => {});
        }));
      }

      if (plan.isFullGlobalReset) {
        state.voiceEnabled = true; state.voiceVolume = 0.50;
        state.musicEnabled = true; state.musicVolume = 0.85;
        state.rainVolume = 0.70; state.foleyVolume = 0.75;
        state.lofiChannel = 'auto';
        state.graphicsQuality = 'auto'; state.lastManualQuality = 'balanced';
        state.telemetryVisible = false;
        audioEngine.setVolumes({ musicVolume: 0.85, rainVolume: 0.70, voiceVolume: 0.50, foleyVolume: 0.75 });
        audioEngine.setLofiChannel('auto');
        await switchActiveCharacterAndHydrate('alice');
        applyGraphicsQualityPreset('auto', { announce: false });
        toggleTelemetryHud(false, { announce: false });
        closeSettingsModal();
      } else if (plan.assets) {
        await switchActiveCharacterAndHydrate(getActiveCharacterId());
      }

      if (plan.chat) {
        if (chatMessagesEl) chatMessagesEl.innerHTML = '';
        const prof = getActiveCharacterProfile();
        const greeting = prof.id === 'alice'
          ? MODE_META[state.mode].greeting
          : `Fresh chat ready! Hi again, I'm ${prof.name}.`;
        appendChatMessage('model', greeting, mapExprForMode('warm'));
        scrollChatToBottom();
      }
      if (plan.room) {
        applyRestoredControlsUI();
        applyChatExpandedUI();
        syncAudioMixerUI();
        transitionCamera(state.cameraPreset || 'desk', false);
        rebuildAliceGeometry();
        syncAutoSchedule(new Date(), { force: true, announce: false });
      }
      renderAllExpressionUIs();
      updateVoiceControlsUI();
      renderVoiceStudioUI();
      renderMemoryModal();
      updateMemoryBadgeUI();
      renderMoodInspectorUI();
      audioEngine.playChime();
      const clearedParts = ['chat', 'memories', 'mood', 'room', 'assets'].filter((k) => plan[k]);
      showToast(`🧹 Reset (${plan.scope === 'all' ? 'All' : getActiveCharacterProfile()?.name || 'Current'}): ${clearedParts.join(', ')}`);
    });
  }

  // Portrait Pack Bridge (.zip / .png Card / ALICEPACK1)
  const MAX_SINGLE_CLIPBOARD_CHARS = 380000;
  const CLIPBOARD_GUARDRAIL_HINT = 'Android clipboard holds ~1 full outfit (37 poses) per copy. Copy each outfit once → tap 📥 Paste Pack in the APK to merge them!';
  const packModalCache = new Map();
  let activePackOutfits = [];
  const exportPackBtn = document.getElementById('btn-export-portrait-pack');
  const importPackBtn = document.getElementById('btn-import-portrait-pack');
  const packImportInput = document.getElementById('pack-import-file-input');
  const pastePackBtn = document.getElementById('btn-paste-portrait-pack');
  const packPastePanel = document.getElementById('pack-paste-panel');
  const packPasteTextarea = document.getElementById('pack-paste-textarea');
  const packCardModal = document.getElementById('pack-card-modal');
  const packCardImg = document.getElementById('pack-card-preview-img');
  const packCardSub = document.getElementById('pack-card-subtitle');
  const packScopeSelect = document.getElementById('pack-export-scope-select');
  const packMethodSelect = document.getElementById('pack-export-method-select');
  const packExportHint = document.getElementById('pack-export-hint');
  const runPackExportBtn = document.getElementById('btn-run-pack-export');

  const triggerZipDownload = (zipBytes, filename) => {
    if (window.AndroidBridge && typeof window.AndroidBridge.saveZipToDownloads === 'function') {
      window.AndroidBridge.saveZipToDownloads(bytesToBase64(zipBytes), filename);
      showToast('📦 Saving Portrait Pack to Downloads/AliceStudyRoom...');
      return true;
    }
    const ok = triggerDataUrlDownload(`data:application/zip;base64,${bytesToBase64(zipBytes)}`, filename);
    if (ok) showToast(`📦 Exported ${filename}`);
    return ok;
  };

  const updateRunPackButtonLabel = () => {
    if (!runPackExportBtn) return;
    const method = packMethodSelect?.value || 'zip';
    const labels = {
      zip: '📦 Download .zip File',
      clipboard: '📋 Copy to Clipboard',
      share: '📤 Share .zip File',
      card: '🖼️ Download Character Card (.png)',
    };
    runPackExportBtn.textContent = labels[method] || '📦 Export Portrait Pack';
  };

  const getCachedPackScope = async (scope, { needCompact = false, needCard = false } = {}) => {
    let entry = packModalCache.get(scope);
    if (!entry) {
      entry = { full: null, compact: null, card: null };
      packModalCache.set(scope, entry);
    }
    if (!entry.full) {
      entry.full = await buildActiveCharacterPackZip({ outfitFilter: scope });
    }
    if (needCompact && !entry.compact) {
      entry.compact = await buildCompactClipboardPackZip({ outfitFilter: scope });
    }
    if (needCard && !entry.card) {
      entry.card = await renderPackCardPngDataUrl(
        entry.full.manifest,
        entry.full.baseDataUrl,
        entry.full.zipBytes,
        entry.compact?.clipboardCode || null
      );
    }
    return entry;
  };

  const syncPackExportModalState = async ({ allowAutoScope = true } = {}) => {
    let scope = packScopeSelect?.value || 'all';
    const method = packMethodSelect?.value || 'zip';
    updateRunPackButtonLabel();
    let showGuardrailHint = false;

    if (method === 'clipboard') {
      let entry = await getCachedPackScope(scope, { needCompact: true, needCard: true });
      if (entry.compact.clipboardCode.length > MAX_SINGLE_CLIPBOARD_CHARS) {
        showGuardrailHint = true;
        if (allowAutoScope && scope === 'all' && activePackOutfits.length > 0) {
          const preferred = activePackOutfits.includes(state.outfit) ? state.outfit : activePackOutfits[0];
          scope = preferred;
          if (packScopeSelect) packScopeSelect.value = scope;
          entry = await getCachedPackScope(scope, { needCompact: true, needCard: true });
        }
      }
      if (packCardImg && entry.card?.cardDataUrl) packCardImg.src = entry.card.cardDataUrl;
      if (packCardSub) {
        packCardSub.textContent = `${entry.full.manifest.characterName} · ${entry.full.manifest.poseCount} poses`;
      }
    } else {
      const entry = await getCachedPackScope(scope, { needCard: true });
      if (packCardImg && entry.card?.cardDataUrl) packCardImg.src = entry.card.cardDataUrl;
      if (packCardSub) {
        packCardSub.textContent = `${entry.full.manifest.characterName} · ${entry.full.manifest.poseCount} poses`;
      }
    }

    if (packExportHint) {
      if (showGuardrailHint) {
        packExportHint.textContent = CLIPBOARD_GUARDRAIL_HINT;
        packExportHint.classList.remove('hidden');
      } else {
        packExportHint.textContent = '';
        packExportHint.classList.add('hidden');
      }
    }
  };

  exportPackBtn?.addEventListener('click', async () => {
    if (exportPackBtn.disabled) return;
    const prevLabel = exportPackBtn.textContent;
    exportPackBtn.disabled = true;
    exportPackBtn.textContent = '⏳ Packing...';
    showToast('⏳ Preparing Portrait Pack...');
    await new Promise((r) => setTimeout(r, 0));
    try {
      audioEngine.playClick(720);
      packModalCache.clear();
      const charId = getActiveCharacterId();
      const counts = await getGeneratedPoseCountsByOutfit(charId);
      activePackOutfits = Object.keys(counts.byOutfit).filter((k) => counts.byOutfit[k] > 0);

      if (packScopeSelect) {
        packScopeSelect.innerHTML = '';
        const allOpt = document.createElement('option');
        allOpt.value = 'all';
        allOpt.textContent = counts.total > 0
          ? `All Outfits (${counts.total} poses)`
          : 'Reference Photo Only';
        packScopeSelect.appendChild(allOpt);
        activePackOutfits.forEach((outfitKey) => {
          const opt = document.createElement('option');
          opt.value = outfitKey;
          const label = OUTFIT_META[outfitKey]?.short || outfitKey;
          opt.textContent = `${label} (${counts.byOutfit[outfitKey]} poses)`;
          packScopeSelect.appendChild(opt);
        });
        packScopeSelect.value = 'all';
      }

      if (packMethodSelect) {
        const canShare = typeof navigator.share === 'function';
        const shareOpt = packMethodSelect.querySelector('option[value="share"]');
        if (shareOpt) {
          shareOpt.hidden = !canShare;
          shareOpt.disabled = !canShare;
        }
        const isNativeApk = Boolean(window.AndroidBridge && typeof window.AndroidBridge.saveZipToDownloads === 'function');
        const isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') || window.innerWidth <= 820;
        packMethodSelect.value = (!isNativeApk && isMobileUa) ? 'clipboard' : 'zip';
      }

      await syncPackExportModalState({ allowAutoScope: true });
      packCardModal?.classList.remove('hidden');
      audioEngine.playChime();
    } catch (err) {
      showToast(err?.message || 'Could not export Portrait Pack');
    } finally {
      exportPackBtn.disabled = false;
      exportPackBtn.textContent = prevLabel;
    }
  });

  packScopeSelect?.addEventListener('change', async () => {
    try {
      await syncPackExportModalState({ allowAutoScope: false });
    } catch (err) {
      showToast(err?.message || 'Could not update Portrait Pack scope');
    }
  });

  packMethodSelect?.addEventListener('change', async () => {
    try {
      await syncPackExportModalState({ allowAutoScope: true });
    } catch (err) {
      showToast(err?.message || 'Could not switch export method');
    }
  });

  const closePackCardModal = () => {
    packCardModal?.classList.add('hidden');
    audioEngine.playClick(560);
  };

  document.getElementById('btn-close-pack-card')?.addEventListener('click', closePackCardModal);
  packCardModal?.addEventListener('click', (e) => {
    if (e.target === packCardModal) closePackCardModal();
  });

  runPackExportBtn?.addEventListener('click', async () => {
    if (runPackExportBtn.disabled) return;
    const prevRunLabel = runPackExportBtn.textContent;
    runPackExportBtn.disabled = true;
    runPackExportBtn.textContent = '⏳ Exporting...';
    const scope = packScopeSelect?.value || 'all';
    const method = packMethodSelect?.value || 'zip';
    try {
      audioEngine.playClick(760);
      if (method === 'zip') {
        const entry = await getCachedPackScope(scope);
        triggerZipDownload(entry.full.zipBytes, entry.full.filename);
        audioEngine.playChime();
        return;
      }
      if (method === 'clipboard') {
        const entry = await getCachedPackScope(scope, { needCompact: true });
        const copied = await copyTextWithFallback(entry.compact.clipboardCode);
        showToast(copied
          ? `📋 Copied ${entry.compact.manifest.poseCount} poses to clipboard — tap 📥 Paste Pack in APK!`
          : 'Could not copy automatically — try Download .zip or Share');
        return;
      }
      if (method === 'share') {
        if (typeof navigator.share !== 'function') {
          showToast('Share is unavailable here — choose Download .zip or Copy to Clipboard');
          return;
        }
        const entry = await getCachedPackScope(scope);
        const zipFile = new File([entry.full.zipBytes], entry.full.filename, { type: 'application/zip' });
        if (navigator.canShare?.({ files: [zipFile] })) {
          await navigator.share({ files: [zipFile], title: 'Alice Study Room Portrait Pack' });
          return;
        }
        showToast('Device does not support sharing .zip files — choose Download .zip');
        return;
      }
      if (method === 'card') {
        const entry = await getCachedPackScope(scope, { needCard: true });
        const ok = triggerDataUrlDownload(entry.card.cardDataUrl, entry.card.filename);
        if (ok) showToast(`🖼️ Exported ${entry.card.filename}`);
      }
    } catch (err) {
      showToast(err?.message || 'Could not export Portrait Pack');
    } finally {
      runPackExportBtn.disabled = false;
      runPackExportBtn.textContent = prevRunLabel;
    }
  });

  importPackBtn?.addEventListener('click', () => {
    audioEngine.playClick(680);
    if (packImportInput) {
      packImportInput.value = '';
      packImportInput.click();
    }
  });

  packImportInput?.addEventListener('change', async (e) => {
    const file = e.target?.files?.[0];
    if (!file) return;
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const res = await importPortraitPackFromSource(buf);
      renderAllExpressionUIs();
      audioEngine.playChime();
      showToast(`✅ Imported ${res.importedCount} poses for ${getActiveCharacterProfile()?.name || 'Companion'}!`);
    } catch (err) {
      showToast(`Pack import failed: ${err?.message || 'Invalid .zip or .png Card'}`);
    }
  });

  const packPasteStatusEl = document.getElementById('pack-paste-status');
  const handlePackTextIngest = async (rawText, { event = null } = {}) => {
    const ingestRes = ingestPackClipboardText(rawText);
    if (event) event.preventDefault();
    if (!ingestRes.complete) {
      if (packPasteTextarea) packPasteTextarea.value = '';
      const nextPart = ingestRes.missingParts[0];
      const statusMsg = `📥 Saved Part ${ingestRes.receivedCount}/${ingestRes.total} ✓ — now copy & paste Part ${nextPart}/${ingestRes.total}`;
      if (packPasteStatusEl) {
        packPasteStatusEl.textContent = statusMsg;
        packPasteStatusEl.classList.remove('hidden');
      }
      audioEngine.playClick(740);
      showToast(`📥 Saved Part ${ingestRes.receivedCount}/${ingestRes.total} — paste Part ${nextPart}/${ingestRes.total} to finish!`);
      return false;
    }
    const res = await importPortraitPackFromSource(ingestRes.zipBytes);
    if (packPasteTextarea) packPasteTextarea.value = '';
    if (packPasteStatusEl) {
      packPasteStatusEl.textContent = '';
      packPasteStatusEl.classList.add('hidden');
    }
    packPastePanel?.classList.add('hidden');
    renderAllExpressionUIs();
    audioEngine.playChime();
    showToast(`✅ Imported ${res.importedCount} poses for ${getActiveCharacterProfile()?.name || 'Companion'}!`);
    return true;
  };

  pastePackBtn?.addEventListener('click', async () => {
    audioEngine.playClick(700);
    packPastePanel?.classList.remove('hidden');
    packPasteTextarea?.focus();
    try {
      const nativeClip = (window.AndroidBridge && typeof window.AndroidBridge.getClipboardText === 'function')
        ? window.AndroidBridge.getClipboardText()
        : '';
      const clipText = nativeClip || (navigator.clipboard?.readText ? await navigator.clipboard.readText() : '');
      const trimmed = (clipText || '').trim();
      if (trimmed.startsWith('ALICEPACK1:') || trimmed.startsWith('ALICEPACK1P:')) {
        await handlePackTextIngest(trimmed);
        return;
      }
    } catch (err) {
      if (err?.message) {
        showToast(`Pack paste failed: ${err.message}`);
        return;
      }
    }
    showToast('Paste ALICEPACK1 text or a Pack Card PNG below');
  });

  packPasteTextarea?.addEventListener('paste', async (e) => {
    const files = Array.from(e.clipboardData?.files || []);
    const imgFile = files.find((f) => f.type === 'image/png' || f.name.endsWith('.png'));
    if (imgFile) {
      e.preventDefault();
      try {
        const buf = new Uint8Array(await imgFile.arrayBuffer());
        const res = await importPortraitPackFromSource(buf);
        if (packPasteStatusEl) { packPasteStatusEl.textContent = ''; packPasteStatusEl.classList.add('hidden'); }
        packPastePanel?.classList.add('hidden');
        renderAllExpressionUIs();
        audioEngine.playChime();
        showToast(`✅ Imported ${res.importedCount} poses from pasted Card PNG!`);
      } catch (err) {
        showToast(`Pack paste failed: ${err?.message || 'Invalid Pack Card PNG'}`);
      }
      return;
    }
    const text = (e.clipboardData?.getData('text/plain') || '').trim();
    if (text.startsWith('ALICEPACK1:') || text.startsWith('ALICEPACK1P:')) {
      try {
        await handlePackTextIngest(text, { event: e });
      } catch (err) {
        showToast(`Pack paste failed: ${err?.message || 'Invalid ALICEPACK1 code'}`);
      }
    }
  });

  document.getElementById('btn-load-pasted-pack')?.addEventListener('click', async () => {
    const raw = (packPasteTextarea?.value || '').trim();
    if (!raw) {
      showToast('Paste an ALICEPACK1:... code first');
      return;
    }
    try {
      await handlePackTextIngest(raw);
    } catch (err) {
      showToast(`Pack paste failed: ${err?.message || 'Invalid ALICEPACK1 code'}`);
    }
  });

  // Decoupled Portrait Image Provider Controls
  document.querySelectorAll('.ai-image-provider-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextImgProv = btn.dataset.imageProvider;
      if (!['gemini', 'openai', 'off'].includes(nextImgProv)) return;
      audioEngine.playClick(680);
      commitDraftInputsToMemory();
      aiSettingsDraft.imageProvider = nextImgProv;
      if (nextImgProv === 'openai' && (!aiSettingsDraft.imageModel || /^gemini-/i.test(aiSettingsDraft.imageModel))) {
        aiSettingsDraft.imageModel = 'gpt-image-1';
      } else if (nextImgProv === 'gemini' && (!aiSettingsDraft.imageModel || !/^gemini-/i.test(aiSettingsDraft.imageModel))) {
        aiSettingsDraft.imageModel = AI_PROVIDER_META.gemini.defaultImageModel;
      }
      renderAiSettingsModal();
    });
  });

  document.getElementById('btn-toggle-image-overrides')?.addEventListener('click', () => {
    const panel = document.getElementById('ai-image-override-panel');
    const chev = document.getElementById('ai-image-override-chevron');
    if (!panel) return;
    const willOpen = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !willOpen);
    if (chev) chev.textContent = willOpen ? '▴' : '▾';
    audioEngine.playClick(640);
  });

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

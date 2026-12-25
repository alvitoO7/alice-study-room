// ============================================================================
// Unified 4-Category Settings Hub, Audio Mixer, Quality, AI & Backup Bindings
// ============================================================================
import {
  MODE_META,
  normalizeAtmosphereMode,
  PERSONALITY_ARCHETYPES,
  getScheduleItemForDate,
} from '../character/aliceCatalog.js';
import {
  state,
  expressionCache,
  getActiveCharacterId,
  getActiveCharacterProfile,
  listCharacterProfiles,
  resetActiveCharacterMoodToBaseline,
  setActiveCharacterArchetype,
  executeGranularResetState,
  saveMemoriesToStorage,
  addMemories,
  saveSessionState,
  buildBackupPayload,
  buildCompactBackupJson,
  importBackupJson,
  mapExprForMode,
} from '../character/statePersistence.js';
import { deleteCharacterPortraitsFromDB } from '../character/portraitStore.js';
import { utf8ToBase64 } from '../character/portraitPackZip.js';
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
  updateVoiceControlsUI,
  renderVoiceStudioUI,
  updateClockUI,
  syncAutoSchedule,
  openSettingsModal,
  closeSettingsModal,
  setSettingsTab,
  closeScheduleModal,
  renderScheduleTab,
  renderAllExpressionUIs,
  isModalGhostClickBlocked,
  showToast,
} from './roomAndStudioUI.js';
import {
  chatMessagesEl,
  scrollChatToBottom,
  applyChatExpandedUI,
  appendChatMessage,
  updateMemoryBadgeUI,
  renderMoodInspectorUI,
  renderMemoryModal,
  applyRestoredControlsUI,
} from './modalsAndChatUI.js';
import { bindPackAndAiEvents } from './packAndAiBindings.js';
import { bindPersonaAndMemoryEvents } from './personaAndMemoryUI.js';

export function triggerDataUrlDownload(dataUrl, filename) {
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
}

const isElementVisible = (el) => Boolean(el && el.offsetParent !== null && getComputedStyle(el).display !== 'none');

export async function copyTextWithFallback(value, visibleTextarea = null) {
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
}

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
    const tierSel = document.getElementById('memory-add-tier');
    const val = (inp?.value || '').trim();
    if (!val) return;
    const chosenTier = tierSel?.value || 'auto';
    const item = chosenTier !== 'auto' ? { text: val, tier: chosenTier } : val;
    const added = addMemories([item], { respectToggle: false });
    if (inp) inp.value = '';
    if (tierSel) tierSel.value = 'auto';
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

  bindPersonaAndMemoryEvents({ onMoodChanged: renderMoodInspectorUI });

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
          ? (MODE_META[normalizeAtmosphereMode(state.mode, 'night')]?.greeting || MODE_META.night.greeting)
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

  bindPackAndAiEvents({ triggerDataUrlDownload, copyTextWithFallback });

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
      showToast('🔒 Lock Time active (auto-clock paused)');
    }
  });
  document.getElementById('btn-sync-schedule-now')?.addEventListener('click', () => {
    audioEngine.playChime();
    syncAutoSchedule(new Date(), { force: true, announce: true });
    closeScheduleModal();
  });
}

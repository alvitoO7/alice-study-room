import {
  EXPRESSION_MAP,
  STD_TO_PLUTCHIK,
  mapPlutchikToStandard,
  MODE_META,
  getScheduleItemForDate,
} from '../character/aliceCatalog.js';
import {
  reducedMotionQuery,
  state,
  markActiveInteraction,
  SESSION_STORAGE_KEY,
  MEMORY_STORAGE_KEY,
  storageRemove,
  saveMemoriesToStorage,
  addMemories,
  saveSessionState,
  buildBackupPayload,
  importBackupJson,
  isSideBySideLandscape,
  isCompactLandscape,
  mapExprForMode,
} from '../character/statePersistence.js';
import {
  compressMobilePhoto,
  loadDefaultReferencePhoto,
  hasPrebuiltRedPortrait,
  hydratePrebuiltRedPortrait,
} from '../character/portraitPipeline.js';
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
  generateExpressionPortrait,
  generateFiveExpressionPack,
  selectExpression,
  applyDirectUploadedCutout,
  reprocessVisibleCutoutSettings,
} from '../character/portraitController.js';
import {
  audioEngine,
  voiceBufferCache,
  matchVoiceFilenameToKey,
  saveCustomVoiceClipToDB,
  clearCustomVoicePackFromDB,
  readAudioFileAsDataUrl,
  invalidateVoiceBufferForKey,
} from '../audio/voiceAndLofiAudio.js';
import {
  getSceneHandles,
  interactables,
  raycaster,
  syncLayoutOrientationClass,
  transitionCamera,
  rebuildAliceGeometry,
  startAnimationLoop,
  stopAnimationLoop,
} from '../scene/studyRoomV2.js';
import {
  toggleLamp,
  toggleFairy,
  triggerMugAction,
  toggleAmbientAudio,
  handleInteractableTap,
  applyAtmosphereMode,
  setActiveSheet,
  enterSelfieMode,
  exitSelfieMode,
  capture916Selfie,
  setPortraitLoading,
  renderAllExpressionUIs,
  updateReferenceUI,
  updateOutfitUI,
  showToast,
  getPendingVoiceSlotKey,
  setPendingVoiceSlotKey,
  setStudioTab,
  updateVoiceControlsUI,
  renderVoiceStudioUI,
  updateClockUI,
  syncAutoSchedule,
  schedModal,
  openScheduleModal,
  closeScheduleModal,
  renderScheduleTab,
} from './roomAndStudioUI.js';
import {
  updateChatStatusUI,
  chatMessagesEl,
  chatInput,
  applyChatExpandedUI,
  autoResizeChatInput,
  applyChatFormatAction,
  appendChatMessage,
  sendChatMessage,
  cloneAiConfig,
  aiSettingsDraft,
  setAiSettingsDraft,
  commitDraftInputsToMemory,
  updateApiKeyStatusUI,
  renderAiSettingsModal,
  openAiSettingsModal,
  closeAiSettingsModal,
  updateMemoryBadgeUI,
  renderMemoryModal,
  openMemoryModal,
  closeMemoryModal,
  applyRestoredControlsUI,
} from './modalsAndChatUI.js';

// =========================================================================
// 13. EVENT LISTENERS (TOUCH DISAMBIGUATION, MOBILE KEYBOARD, ALL CONTROLS)
// =========================================================================
export function bindEvents() {
  // Bottom Nav Tabs
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audioEngine.playClick(700);
      const nav = btn.dataset.nav;
      if (nav === 'selfie') enterSelfieMode();
      else setActiveSheet(nav);
    });
  });

  // Sheet Close Buttons
  document.querySelectorAll('[data-close-sheet]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audioEngine.playClick(560);
      setActiveSheet(null);
    });
  });

  // Face & Voice Studio 2-Tab Switcher
  document.querySelectorAll('.studio-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audioEngine.playClick(680);
      setStudioTab(btn.dataset.studioTab);
    });
  });

  // Voice Reactions Toggle (Chat Header Quick Toggle + Studio Switch)
  const handleToggleVoice = (e) => {
    if (e) e.stopPropagation();
    audioEngine.unlockAndResume();
    state.voiceEnabled = !state.voiceEnabled;
    if (!state.voiceEnabled) audioEngine.stopVoice();
    updateVoiceControlsUI();
    saveSessionState();
    audioEngine.playClick(state.voiceEnabled ? 760 : 480);
    showToast(state.voiceEnabled ? '🔊 Alice voice reactions ON' : '🔇 Alice voice reactions muted');
    if (state.voiceEnabled) {
      audioEngine.playEmotionVoice(state.expression, { force: true });
    }
  };
  document.getElementById('btn-toggle-voice-chat')?.addEventListener('click', handleToggleVoice);
  document.getElementById('btn-toggle-voice-studio')?.addEventListener('click', handleToggleVoice);

  // Voice Volume Slider
  const voiceVolSlider = document.getElementById('slider-voice-vol');
  if (voiceVolSlider) {
    voiceVolSlider.addEventListener('input', (e) => {
      const v = Math.max(0.1, Math.min(1.0, parseFloat(e.target.value) || 0.85));
      state.voiceVolume = v;
      const lbl = document.getElementById('val-voice-vol');
      if (lbl) lbl.textContent = `${Math.round(v * 100)}%`;
    });
    voiceVolSlider.addEventListener('change', () => {
      saveSessionState();
      audioEngine.unlockAndResume();
      audioEngine.playEmotionVoice(state.expression, { force: true });
    });
  }

  // Voice Slot Filter Pills
  document.querySelectorAll('.voice-filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audioEngine.playClick(660);
      state.voiceSlotFilter = btn.dataset.voiceFilter || 'all';
      renderVoiceStudioUI();
    });
  });

  // Bulk Voice Pack Upload (multi-file matched by emotion filename)
  document.getElementById('voice-pack-file-input')?.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    let imported = 0;
    let lastKey = null;
    const unmatched = [];
    for (const file of files) {
      const matchedKey = matchVoiceFilenameToKey(file.name);
      if (!matchedKey) {
        unmatched.push(file.name);
        continue;
      }
      try {
        const dataUrl = await readAudioFileAsDataUrl(file);
        await saveCustomVoiceClipToDB({
          key: matchedKey,
          name: file.name,
          dataUrl,
          updatedAt: Date.now(),
        });
        invalidateVoiceBufferForKey(matchedKey);
        imported++;
        lastKey = matchedKey;
      } catch (_) {
        unmatched.push(file.name);
      }
    }
    renderVoiceStudioUI();
    if (imported > 0) {
      audioEngine.unlockAndResume();
      if (lastKey) audioEngine.playEmotionVoice(lastKey, { force: true });
      const suffix = unmatched.length > 0 ? ` (${unmatched.length} unmatched)` : '';
      showToast(`🎙️ Imported ${imported} custom voice clip${imported === 1 ? '' : 's'}${suffix}`);
    } else {
      showToast('⚠️ Rename audio clips by emotion (e.g. happy.mp3, annoyance.wav)');
    }
  });

  // Single Emotion Slot Custom Voice Upload
  document.getElementById('voice-slot-file-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetKey = getPendingVoiceSlotKey();
    setPendingVoiceSlotKey(null);
    if (!file || !targetKey || !EXPRESSION_MAP[targetKey]) return;
    try {
      const dataUrl = await readAudioFileAsDataUrl(file);
      await saveCustomVoiceClipToDB({
        key: targetKey,
        name: file.name,
        dataUrl,
        updatedAt: Date.now(),
      });
      invalidateVoiceBufferForKey(targetKey);
      renderVoiceStudioUI();
      audioEngine.unlockAndResume();
      audioEngine.playEmotionVoice(targetKey, { force: true });
      showToast(`🎙️ Saved custom voice for ${EXPRESSION_MAP[targetKey].label}`);
    } catch (err) {
      showToast(`⚠️ ${err?.message || 'Could not import audio clip'}`);
    }
  });

  // Restore Default Voice Pack
  document.getElementById('btn-reset-voice-pack')?.addEventListener('click', async () => {
    audioEngine.stopVoice();
    await clearCustomVoicePackFromDB();
    for (const k of Array.from(voiceBufferCache.keys())) {
      if (k.startsWith('custom:')) voiceBufferCache.delete(k);
    }
    renderVoiceStudioUI();
    audioEngine.playClick(600);
    showToast('↺ Restored Alice\'s default 13-clip voice pack');
  });

  // Top Bar Controls
  document.getElementById('btn-top-identity').addEventListener('click', () => {
    audioEngine.playClick(700);
    setActiveSheet('face');
  });
  document.getElementById('btn-top-mode').addEventListener('click', () => {
    const order = ['evening', 'morning', 'weekend'];
    const next = order[(order.indexOf(state.mode) + 1) % order.length];
    state.lastAutoSlotId = getScheduleItemForDate().slotId;
    applyAtmosphereMode(next);
  });
  document.getElementById('btn-top-audio').addEventListener('click', toggleAmbientAudio);
  document.getElementById('btn-top-selfie').addEventListener('click', enterSelfieMode);

  // Mobile-Reliable Reference Photo Upload (<input type="file">)
  document.getElementById('ref-file-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (!file.type.startsWith('image/')) {
      showToast('⚠️ Please pick an image file');
      return;
    }
    try {
      showToast('🔒 Optimizing photo for mobile Face Lock...');
      const ref = await compressMobilePhoto(file);
      state.referencePhoto = ref;
      state.refUseMode = 'ai';
      updateReferenceUI();
      const targetExpr = EXPRESSION_MAP[state.expression] ? state.expression : mapExprForMode('warm');
      showToast(`🔒 Face Lock Active! Generating ${EXPRESSION_MAP[targetExpr].label} look...`);
      generateExpressionPortrait(state.outfit, targetExpr, { force: true, applyImmediately: true }).catch(() => {
        showToast('⚠️ Ready! Tap "Generate Missing Moods" to retry');
      });
    } catch (_) {
      showToast('⚠️ Could not read that photo');
    }
  });

  document.getElementById('btn-clear-ref').addEventListener('click', () => {
    state.referencePhoto = null;
    state.refUseMode = 'ai';
    updateReferenceUI();
    selectExpression(state.expression, { generateIfMissing: false, silent: true });
    showToast('Removed Face Reference');
  });

  document.getElementById('btn-restore-default-ref').addEventListener('click', async () => {
    try {
      state.referencePhoto = await loadDefaultReferencePhoto();
      state.refUseMode = 'ai';
      updateReferenceUI();
      audioEngine.playClick(720);
      showToast('🔒 Restored Default Alice Reference');
      selectExpression(state.expression, { generateIfMissing: true, silent: true });
    } catch (_) {
      showToast('⚠️ Could not restore default reference');
    }
  });

  // AI Face Lock vs Direct Photo Cutout Toggle
  document.querySelectorAll('.ref-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.refUseMode = btn.dataset.refMode;
      updateReferenceUI();
      audioEngine.playClick(720);
      if (state.refUseMode === 'direct') {
        applyDirectUploadedCutout();
        showToast('🖼️ Using direct photo cutout');
      } else {
        selectExpression(state.expression, { generateIfMissing: false, silent: true });
        showToast('✨ Using AI Face Lock mode');
      }
    });
  });

  // Outfit Buttons (Face Studio + Selfie Mode)
  const handleOutfitSwitch = (key) => {
    state.outfit = key;
    updateOutfitUI(key);
    audioEngine.playClick(760);
    saveSessionState();
    if (state.refUseMode === 'ai') {
      selectExpression(state.expression, { generateIfMissing: false, silent: true });
      ['warm', 'happy', 'cozy', 'thinking', 'excited'].forEach((k, idx) => {
        setTimeout(() => {
          if (!hasPrebuiltRedPortrait(key, k)) return;
          hydratePrebuiltRedPortrait(k, key).then(() => renderAllExpressionUIs()).catch(() => {});
        }, 140 * (idx + 1));
      });
    }
  };
  document.querySelectorAll('.outfit-btn').forEach((b) => b.addEventListener('click', () => handleOutfitSwitch(b.dataset.outfit)));
  document.querySelectorAll('[data-selfie-outfit]').forEach((b) => b.addEventListener('click', () => handleOutfitSwitch(b.dataset.selfieOutfit)));

  // Advanced Setting: Toggle Plutchik's 32-Emotion Wheel
  document.getElementById('btn-toggle-plutchik').addEventListener('click', () => {
    state.expandedEmotions = !state.expandedEmotions;
    audioEngine.playChime();
    if (state.expandedEmotions) {
      state.expression = STD_TO_PLUTCHIK[state.expression] || 'serenity';
      showToast('🎡 Plutchik\'s 32-Emotion Wheel enabled!');
    } else {
      state.expression = mapPlutchikToStandard(state.expression);
      showToast('Switched back to 5 Core Moods');
    }
    selectExpression(state.expression, { generateIfMissing: false, silent: true });
    renderAllExpressionUIs();
    saveSessionState();
  });

  document.querySelectorAll('.wheel-filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.wheelFilter = btn.dataset.wheelFilter;
      audioEngine.playClick(700);
      renderAllExpressionUIs();
      saveSessionState();
    });
  });

  document.getElementById('btn-gen-active-plutchik').addEventListener('click', () => {
    audioEngine.playClick(760);
    selectExpression(state.expression, { generateIfMissing: true, silent: true });
  });

  // Generate Expression Pack + Stop
  document.getElementById('btn-generate-pack').addEventListener('click', () => {
    audioEngine.playChime();
    generateFiveExpressionPack();
  });
  document.getElementById('btn-stop-pack').addEventListener('click', () => {
    state.packRunId++;
    state.packRunning = false;
    document.getElementById('btn-generate-pack').disabled = false;
    document.getElementById('pack-progress-wrap').classList.add('hidden');
    setPortraitLoading(false);
    showToast('Stopped pack generation');
  });

  // Collapsible Cutout & 2.5D Sliders
  document.getElementById('btn-toggle-sliders').addEventListener('click', (e) => {
    const body = document.getElementById('cutout-sliders-body');
    const chev = document.getElementById('sliders-chevron');
    const isHidden = body.classList.toggle('hidden');
    e.currentTarget.setAttribute('aria-expanded', String(!isHidden));
    chev.style.transform = isHidden ? 'rotate(0deg)' : 'rotate(180deg)';
  });

  document.querySelectorAll('.track-btn').forEach((b) => {
    b.addEventListener('click', () => {
      state.trackingMode = b.dataset.tracking;
      document.querySelectorAll('.track-btn').forEach((x) => {
        x.classList.toggle('active', x.dataset.tracking === state.trackingMode);
        x.classList.toggle('text-amber-100/75', x.dataset.tracking !== state.trackingMode);
      });
      audioEngine.playClick(700);
      saveSessionState();
    });
  });

  document.querySelectorAll('.algo-btn').forEach((b) => {
    b.addEventListener('click', () => {
      state.cutoutAlgo = b.dataset.cutoutAlgo;
      document.querySelectorAll('.algo-btn').forEach((x) => {
        x.classList.toggle('active', x.dataset.cutoutAlgo === state.cutoutAlgo);
        x.classList.toggle('text-amber-100/75', x.dataset.cutoutAlgo !== state.cutoutAlgo);
      });
      audioEngine.playClick(700);
      reprocessVisibleCutoutSettings();
      saveSessionState();
    });
  });

  const bindSlider = (id, vid, prop, fmt, type) => {
    const el = document.getElementById(id);
    el.addEventListener('input', (e) => {
      markActiveInteraction();
      state[prop] = parseFloat(e.target.value);
      document.getElementById(vid).textContent = fmt(state[prop]);
      if (type === 'geo') rebuildAliceGeometry();
    });
    el.addEventListener('change', () => {
      if (type === 'cutout') reprocessVisibleCutoutSettings();
      saveSessionState();
    });
  };
  bindSlider('slider-tolerance', 'val-tolerance', 'tolerance', (v) => Math.round(v), 'cutout');
  bindSlider('slider-feather', 'val-feather', 'feather', (v) => Math.round(v), 'cutout');
  bindSlider('slider-scale', 'val-scale', 'portraitScale', (v) => `${v.toFixed(2)}×`, 'geo');
  bindSlider('slider-voffset', 'val-voffset', 'verticalOffset', (v) => v.toFixed(2), 'geo');
  bindSlider('slider-curve', 'val-curve', 'curveDepth', (v) => v.toFixed(2), 'geo');

  document.getElementById('btn-reset-cutout').addEventListener('click', () => {
    state.tolerance = 48; state.feather = 2; state.portraitScale = 1.0; state.verticalOffset = 0.0; state.curveDepth = 0.08;
    document.getElementById('slider-tolerance').value = 48; document.getElementById('val-tolerance').textContent = '48';
    document.getElementById('slider-feather').value = 2; document.getElementById('val-feather').textContent = '2';
    document.getElementById('slider-scale').value = 1.0; document.getElementById('val-scale').textContent = '1.00×';
    document.getElementById('slider-voffset').value = 0.0; document.getElementById('val-voffset').textContent = '0.00';
    document.getElementById('slider-curve').value = 0.08; document.getElementById('val-curve').textContent = '0.08';
    rebuildAliceGeometry();
    reprocessVisibleCutoutSettings();
    saveSessionState();
    showToast('Reset cutout & 2.5D settings');
  });

  // Room Controls Sheet Actions
  document.querySelectorAll('.mode-btn').forEach((b) => b.addEventListener('click', () => {
    state.lastAutoSlotId = getScheduleItemForDate().slotId;
    applyAtmosphereMode(b.dataset.mode);
  }));
  document.getElementById('room-toggle-lamp').addEventListener('click', toggleLamp);
  document.getElementById('room-toggle-fairy').addEventListener('click', toggleFairy);
  document.getElementById('room-action-mug').addEventListener('click', triggerMugAction);
  document.getElementById('room-toggle-radio').addEventListener('click', toggleAmbientAudio);
  document.querySelectorAll('.cam-btn').forEach((b) => b.addEventListener('click', () => {
    audioEngine.playClick(680);
    transitionCamera(b.dataset.cam, false);
    saveSessionState();
  }));
  document.getElementById('btn-open-schedule').addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.activeSheet !== 'room') return;
    audioEngine.playClick(700);
    openScheduleModal();
  });

  // Memory & Session Manager Modal Triggers & Actions
  const openMemoryFromRoom = document.getElementById('btn-open-memory');
  if (openMemoryFromRoom) {
    openMemoryFromRoom.addEventListener('click', (e) => {
      e.stopPropagation();
      if (state.activeSheet !== 'room') return;
      audioEngine.playClick(700);
      openMemoryModal();
    });
  }
  const openMemoryFromChat = document.getElementById('btn-open-memory-chat');
  if (openMemoryFromChat) {
    openMemoryFromChat.addEventListener('click', (e) => {
      e.stopPropagation();
      audioEngine.playClick(700);
      openMemoryModal();
    });
  }
  const memoryModalEl = document.getElementById('memory-modal');
  document.getElementById('btn-close-memory')?.addEventListener('click', closeMemoryModal);
  memoryModalEl?.addEventListener('click', (e) => { if (e.target === memoryModalEl) closeMemoryModal(); });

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
    if (added.length > 0) {
      audioEngine.playChime();
      showToast('🧠 Saved to Alice\'s memory!');
    } else {
      showToast('Alice already remembers that!');
    }
  });

  // Export & Import Memory / Session Backup Handlers (File + Canvas-safe Copy/Paste JSON)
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
    const json = JSON.stringify(buildBackupPayload(), null, 2);
    if (transferTextarea) transferTextarea.value = json;

    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `alice-memory-session-${dateStamp}.json`;
    let downloaded = false;
    try {
      const blob = new Blob([json], { type: 'application/json' });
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

    if (transferPanel && transferPanel.classList.contains('hidden')) {
      transferPanel.classList.remove('hidden');
      if (transferChevron) transferChevron.textContent = '▴';
    }
    audioEngine.playChime();
    showToast(downloaded
      ? `⬇ Exported ${state.memories.length} memories & ${state.chatLog.length} messages`
      : '📋 Backup JSON ready below — tap Copy JSON');
  });

  document.getElementById('btn-copy-memory-json')?.addEventListener('click', async () => {
    const json = JSON.stringify(buildBackupPayload(), null, 2);
    if (transferTextarea) transferTextarea.value = json;
    const copied = await copyTextWithFallback(json);
    audioEngine.playClick(760);
    showToast(copied
      ? `📋 Copied ${state.memories.length} memories & session JSON`
      : 'Selected JSON — press Ctrl/Cmd+C to copy');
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
    chatMessagesEl.innerHTML = '';
    const greeting = MODE_META[state.mode].greeting;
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
    resetSessionBtn.addEventListener('click', () => {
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
      storageRemove(SESSION_STORAGE_KEY);
      storageRemove(MEMORY_STORAGE_KEY);
      state.memories = [];
      state.memoryEnabled = true;
      state.chatLog = [];
      state.chatHistory = [];
      state.lastVisitAt = null;
      state.userToggledLamp = false;
      state.userToggledFairy = false;
      state.chatExpanded = false;
      state.autoSchedule = true;
      state.lastAutoSlotId = '';
      state.outfit = 'red';
      state.expandedEmotions = false;
      state.expression = 'warm';
      state.wheelFilter = 'primary';
      state.cameraPreset = 'desk';
      state.trackingMode = 'follow';
      state.cutoutAlgo = 'chroma';
      state.tolerance = 48; state.feather = 2; state.portraitScale = 1.0; state.verticalOffset = 0.0; state.curveDepth = 0.08;
      state.voiceEnabled = true;
      state.voiceVolume = 0.85;
      audioEngine.stopVoice();
      clearCustomVoicePackFromDB().then(() => {
        for (const k of Array.from(voiceBufferCache.keys())) {
          if (k.startsWith('custom:')) voiceBufferCache.delete(k);
        }
        updateVoiceControlsUI();
        renderVoiceStudioUI();
      }).catch(() => {});
      chatMessagesEl.innerHTML = '';
      applyRestoredControlsUI();
      applyChatExpandedUI();
      updateVoiceControlsUI();
      transitionCamera('desk', false);
      rebuildAliceGeometry();
      syncAutoSchedule(new Date(), { force: true, announce: false });
      appendChatMessage('model', MODE_META[state.mode].greeting, state.expression);
      renderAllExpressionUIs();
      renderMemoryModal();
      updateMemoryBadgeUI();
      closeMemoryModal();
      showToast('🧹 Reset chat, memories, voice & room preferences');
    });
  }

  // AI Model & Provider Settings Modal
  const openAiFromRoom = document.getElementById('btn-open-ai-settings');
  if (openAiFromRoom) {
    openAiFromRoom.addEventListener('click', (e) => {
      e.stopPropagation();
      if (state.activeSheet !== 'room') return;
      audioEngine.playClick(700);
      openAiSettingsModal();
    });
  }
  const openAiFromChat = document.getElementById('btn-open-ai-chat');
  if (openAiFromChat) {
    openAiFromChat.addEventListener('click', (e) => {
      e.stopPropagation();
      audioEngine.playClick(700);
      openAiSettingsModal();
    });
  }
  const aiModalEl = document.getElementById('ai-settings-modal');
  document.getElementById('btn-close-ai-settings')?.addEventListener('click', closeAiSettingsModal);
  aiModalEl?.addEventListener('click', (e) => { if (e.target === aiModalEl) closeAiSettingsModal(); });

  document.querySelectorAll('.ai-provider-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextProv = btn.dataset.aiProvider;
      if (!AI_PROVIDER_META[nextProv]) return;
      audioEngine.playClick(680);
      // Stash any pending typed key for the previous draft provider before switching
      commitDraftInputsToMemory();
      aiSettingsDraft.provider = nextProv;
      // Switch to provider default model/baseUrl if still on another provider's default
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
    if (!aiSettingsDraft.chatModel) {
      aiSettingsDraft.chatModel = AI_PROVIDER_META[prov].defaultModel;
    }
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
    if (!aiSettingsDraft.chatModel) {
      aiSettingsDraft.chatModel = AI_PROVIDER_META[prov].defaultModel;
    }
    saveAiConfig(aiSettingsDraft);
    resetCachedApiSurface();
    state.aiOffline = false;
    state.offlineToastShown = false;
    updateApiKeyStatusUI();
    updateChatStatusUI();
    audioEngine.playChime();
    closeAiSettingsModal();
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

  // Schedule Modal & Clock-Driven Auto-Schedule Controls
  document.getElementById('btn-close-schedule').addEventListener('click', closeScheduleModal);
  schedModal.addEventListener('click', (e) => { if (e.target === schedModal) closeScheduleModal(); });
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

  // Selfie Mode & Preview Modal
  document.getElementById('btn-exit-selfie').addEventListener('click', exitSelfieMode);
  document.getElementById('btn-snap-selfie').addEventListener('click', capture916Selfie);
  const closePreview = () => {
    const m = document.getElementById('selfie-preview-modal');
    m.classList.add('hidden'); m.classList.remove('flex');
  };
  document.getElementById('btn-close-selfie-preview').addEventListener('click', closePreview);
  document.getElementById('btn-retake-selfie').addEventListener('click', closePreview);

  const downloadSelfieBtn = document.getElementById('btn-download-selfie');
  if (downloadSelfieBtn) {
    if (window.AndroidBridge && typeof window.AndroidBridge.saveSelfiePng === 'function') {
      downloadSelfieBtn.textContent = 'Save to Gallery';
    }
    downloadSelfieBtn.addEventListener('click', (e) => {
      if (window.AndroidBridge && typeof window.AndroidBridge.saveSelfiePng === 'function') {
        e.preventDefault();
        const href = downloadSelfieBtn.getAttribute('href') || '';
        if (!href.startsWith('data:image/png;base64,')) {
          showToast('⚠️ No selfie ready to save');
          return;
        }
        const b64 = href.slice('data:image/png;base64,'.length);
        const filename = downloadSelfieBtn.getAttribute('download') || 'alice-selfie-9x16.png';
        window.AndroidBridge.saveSelfiePng(b64, filename);
        showToast('💾 Saving to Gallery...');
      }
    });
  }

  // Unified Back handler (Keyboard Escape + Android hardware Back button)
  const handleBackAction = () => {
    const previewModal = document.getElementById('selfie-preview-modal');
    if (previewModal && !previewModal.classList.contains('hidden')) {
      closePreview();
      return true;
    }
    const aiModal = document.getElementById('ai-settings-modal');
    if (aiModal && !aiModal.classList.contains('hidden')) {
      closeAiSettingsModal();
      return true;
    }
    const memModal = document.getElementById('memory-modal');
    if (memModal && !memModal.classList.contains('hidden')) {
      closeMemoryModal();
      return true;
    }
    if (!schedModal.classList.contains('hidden')) {
      closeScheduleModal();
      return true;
    }
    if (state.cameraPreset === 'selfie') {
      exitSelfieMode();
      return true;
    }
    if (state.activeSheet) {
      setActiveSheet(null);
      return true;
    }
    return false;
  };
  window.__ALICE_HANDLE_BACK__ = handleBackAction;
  window.__ALICE_ON_NATIVE_SAVE__ = (ok, msg) => {
    showToast(msg || (ok ? '📸 Saved to Pictures/AliceStudyRoom!' : '⚠️ Could not save photo'));
  };

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    handleBackAction();
  });

  // Live OS Reduced-Motion Preference Listener
  if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
    reducedMotionQuery.addEventListener('change', (e) => {
      state.reducedMotion = e.matches;
      markActiveInteraction();
    });
  }

  // Pause 3D Rendering & Ambient Audio + Flush Session State when Tab/App is Backgrounded
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      saveSessionState();
      stopAnimationLoop();
      audioEngine.stopVoice();
      audioEngine.suspendForBackground();
    } else {
      markActiveInteraction();
      audioEngine.resumeFromBackground();
      startAnimationLoop();
      updateClockUI();
      syncAutoSchedule(new Date(), { force: false, announce: true });
    }
  });
  window.addEventListener('pagehide', () => { saveSessionState(); });
  window.addEventListener('beforeunload', () => { saveSessionState(); });

  // Expanded Chat Toggle, Rich Text Formatting Toolbar & Multi-Line Textarea
  document.getElementById('btn-expand-chat')?.addEventListener('click', (e) => {
    e.stopPropagation();
    state.chatExpanded = !state.chatExpanded;
    audioEngine.playClick(state.chatExpanded ? 740 : 580);
    applyChatExpandedUI();
    autoResizeChatInput();
    if (isSideBySideLandscape() && state.activeSheet === 'chat' && state.cameraPreset !== 'selfie') {
      transitionCamera(state.cameraPreset, false);
    }
    saveSessionState();
  });
  document.querySelectorAll('.fmt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audioEngine.playClick(660);
      applyChatFormatAction(btn.dataset.fmt);
    });
  });
  chatInput?.addEventListener('input', autoResizeChatInput);
  chatInput?.addEventListener('keydown', (e) => {
    // Plain Enter inserts a newline naturally in <textarea>; Ctrl/Cmd+Enter sends immediately
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      sendChatMessage(chatInput.value);
    }
  });

  // Live Chat Form & Chips
  document.getElementById('chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    sendChatMessage(chatInput.value);
  });
  document.querySelectorAll('.chip-btn').forEach((c) => c.addEventListener('click', () => sendChatMessage(c.textContent)));

  // Smooth Mobile On-Screen Keyboard Handling via visualViewport
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      const vv = window.visualViewport;
      const kbOffset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      const chatSheet = document.getElementById('sheet-chat');
      if (!chatSheet) return;
      if (state.activeSheet === 'chat' && kbOffset > 60) {
        if (isSideBySideLandscape()) {
          chatSheet.style.top = isCompactLandscape() ? '6px' : '';
          chatSheet.style.bottom = `${kbOffset + 4}px`;
          chatSheet.style.height = '';
        } else {
          chatSheet.style.top = '';
          chatSheet.style.bottom = `${kbOffset + 8}px`;
          const ratio = state.chatExpanded ? 0.84 : 0.56;
          chatSheet.style.height = `${Math.min(vv.height * ratio, state.chatExpanded ? 540 : 360)}px`;
        }
      } else {
        chatSheet.style.top = '';
        chatSheet.style.bottom = '';
        applyChatExpandedUI();
      }
    });
  }

  // Clean Touch vs. Orbit Gesture Disambiguation on WebGL Canvas (<12px & <350ms)
  const { renderer: activeRenderer } = getSceneHandles();
  const domEl = activeRenderer.domElement;
  domEl.addEventListener('pointermove', (e) => {
    if (!e.isPrimary) return;
    markActiveInteraction();
    const rect = domEl.getBoundingClientRect();
    state.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    state.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }, { passive: true });

  domEl.addEventListener('pointerdown', (e) => {
    markActiveInteraction();
    if (!e.isPrimary || e.target !== domEl || performance.now() < state.uiCooldownUntil) {
      state.tapStart.valid = false;
      return;
    }
    state.tapStart = { x: e.clientX, y: e.clientY, time: performance.now(), valid: true };
  }, { passive: true });

  domEl.addEventListener('pointerup', (e) => {
    markActiveInteraction();
    if (!e.isPrimary || !state.tapStart.valid || e.target !== domEl || state.cameraPreset === 'selfie') return;
    const dist = Math.hypot(e.clientX - state.tapStart.x, e.clientY - state.tapStart.y);
    const elapsed = performance.now() - state.tapStart.time;
    state.tapStart.valid = false;

    if (dist >= 12 || elapsed >= 350 || performance.now() < state.uiCooldownUntil) return;

    // Ignore canvas taps when any full-screen modal is open
    const previewModal = document.getElementById('selfie-preview-modal');
    const memModal = document.getElementById('memory-modal');
    const aiModal = document.getElementById('ai-settings-modal');
    if (
      !schedModal.classList.contains('hidden')
      || (previewModal && !previewModal.classList.contains('hidden'))
      || (memModal && !memModal.classList.contains('hidden'))
      || (aiModal && !aiModal.classList.contains('hidden'))
    ) {
      return;
    }

    const rect = domEl.getBoundingClientRect();
    state.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    state.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    const { camera: activeCamera } = getSceneHandles();
    raycaster.setFromCamera(state.pointer, activeCamera);
    const hits = raycaster.intersectObjects(interactables, true);

    // In portrait mode, tapping the 3D backdrop dismisses the bottom sheet cleanly.
    // In side-by-side landscape mode (PC, tablet & mobile), Alice & desk objects remain directly tappable on the left!
    if (state.activeSheet) {
      if (isSideBySideLandscape() && hits.length > 0 && hits[0].object.userData.interactableId) {
        handleInteractableTap(hits[0].object.userData.interactableId);
      } else {
        setActiveSheet(null);
      }
      return;
    }

    if (hits.length > 0 && hits[0].object.userData.interactableId) {
      handleInteractableTap(hits[0].object.userData.interactableId);
    }
  });

  // Responsive Resize & Orientation Change
  const handleViewportResize = () => {
    markActiveInteraction();
    syncLayoutOrientationClass();
    applyChatExpandedUI();
    const { camera: activeCamera, renderer: activeRenderer } = getSceneHandles();
    activeCamera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    activeCamera.updateProjectionMatrix();
    activeRenderer.setSize(window.innerWidth, window.innerHeight);
    activeRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    transitionCamera(state.cameraPreset, false);
  };
  window.addEventListener('resize', handleViewportResize);
  window.addEventListener('orientationchange', () => setTimeout(handleViewportResize, 90));
}

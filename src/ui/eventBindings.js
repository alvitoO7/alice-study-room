// ============================================================================
// Core Studio, Navigation, Draggable Chat Handle, Desktop Keyboard & 3D Canvas Bindings
// ============================================================================
import {
  EXPRESSION_MAP,
  getScheduleItemForDate,
} from '../character/aliceCatalog.js';
import {
  reducedMotionQuery,
  state,
  appHooks,
  markActiveInteraction,
  expressionCache,
  getActiveCharacterId,
  getActiveCharacterProfile,
  updateActiveCharacterProfile,
  deleteCustomCharacter,
  saveSessionState,
  isSideBySideLandscape,
} from '../character/statePersistence.js';
import {
  hasPrebuiltRedPortrait,
  hydratePrebuiltRedPortrait,
} from '../character/portraitPipeline.js';
import { deleteCharacterPortraitsFromDB } from '../character/portraitStore.js';
import {
  generateFiveExpressionPack,
  selectExpression,
  applyDirectUploadedCutout,
  reprocessVisibleCutoutSettings,
  createCharacterFromUploadedPhoto,
  switchActiveCharacterAndHydrate,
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
  getActivePortraitTexture,
  resolveInteractableHit,
  syncLayoutOrientationClass,
  transitionCamera,
  nudgeOrbitCamera,
  resetCameraToDefault,
  rebuildAliceGeometry,
  resizeStudyRoom,
  startAnimationLoop,
  stopAnimationLoop,
} from '../scene/studyRoomV2.js';
import { mountSecondaryModals } from './secondaryModals.js';
import {
  resolvePortraitDetentHeights,
  resolveClosestChatDetent,
  resolveNextChatDetent,
} from './chatSheetLayout.js';
import {
  toggleLamp,
  toggleFairy,
  triggerMugAction,
  toggleAmbientAudio,
  toggleVoiceReactions,
  cycleRainMode,
  toggleTelemetryHud,
  syncAudioMixerUI,
  handleInteractableTap,
  applyAtmosphereMode,
  setActiveSheet,
  enterSelfieMode,
  exitSelfieMode,
  capture916Selfie,
  setPortraitLoading,
  renderAllExpressionUIs,
  scheduleExpressionUIRender,
  updateReferenceUI,
  updateCharacterIdentityUI,
  updateOutfitUI,
  showToast,
  getPendingVoiceSlotKey,
  setPendingVoiceSlotKey,
  setStudioTab,
  updateVoiceControlsUI,
  renderVoiceStudioUI,
  updateClockUI,
  syncAutoSchedule,
  openScheduleModal,
  closeScheduleModal,
  closeSettingsModal,
  armModalGhostClickGuard,
} from './roomAndStudioUI.js';
import {
  chatInput,
  scrollChatToBottom,
  applyChatExpandedUI,
  autoResizeChatInput,
  applyChatFormatAction,
  sendChatMessage,
  renderMemoryModal,
} from './modalsAndChatUI.js';
import { bindSettingsAndBackupEvents } from './settingsAndBackupBindings.js';

// =========================================================================
// DESKTOP KEYBOARD SHORTCUT GUARD & FIRST-GESTURE AUDIO AUTOPLAY SAFETY
// =========================================================================
export function isKeyboardShortcutAllowed(event, doc = (typeof document !== 'undefined' ? document : null)) {
  if (!event || event.ctrlKey || event.metaKey || event.altKey) return false;
  const checkEditable = (el) => Boolean(
    el
    && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/i.test(String(el.tagName || ''))),
  );
  if (checkEditable(event.target) || checkEditable(doc?.activeElement)) return false;
  if (doc?.querySelector?.('[role="dialog"]:not(.hidden)')) return false;
  return true;
}

let autoMusicArmed = false;
let autoMusicHandlerRef = null;

export function disarmAutoMusicOnFirstGesture() {
  if (!autoMusicArmed || typeof document === 'undefined' || !autoMusicHandlerRef) {
    autoMusicArmed = false;
    return;
  }
  document.removeEventListener('pointerdown', autoMusicHandlerRef, true);
  document.removeEventListener('click', autoMusicHandlerRef, true);
  document.removeEventListener('keydown', autoMusicHandlerRef, true);
  autoMusicArmed = false;
  autoMusicHandlerRef = null;
}
appHooks.disarmAutoMusic = disarmAutoMusicOnFirstGesture;

export function armAutoMusicOnFirstGesture() {
  if (typeof document === 'undefined' || !state.musicEnabled || state.audioPlaying || autoMusicArmed) {
    return false;
  }
  autoMusicArmed = true;
  autoMusicHandlerRef = (e) => {
    const target = e?.target;
    disarmAutoMusicOnFirstGesture();
    if (target?.closest?.('#btn-top-audio, #room-toggle-radio, #btn-toggle-music-mixer')) {
      return;
    }
    if (!state.musicEnabled || state.audioPlaying) return;
    toggleAmbientAudio({ forcePlay: true, persist: false, silent: true });
  };
  document.addEventListener('pointerdown', autoMusicHandlerRef, { capture: true, passive: true });
  document.addEventListener('click', autoMusicHandlerRef, { capture: true, passive: true });
  document.addEventListener('keydown', autoMusicHandlerRef, { capture: true, passive: true });
  return true;
}

// =========================================================================
// ALL STUDIO, SHEET, CHAT DRAG, KEYBOARD & CANVAS EVENT BINDINGS
// =========================================================================
export function bindEvents() {
  mountSecondaryModals();
  bindSettingsAndBackupEvents();

  // Bottom Nav Tabs & Close Buttons
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audioEngine.playClick(700);
      const nav = btn.dataset.nav;
      if (nav === 'selfie') enterSelfieMode();
      else setActiveSheet(nav);
    });
  });

  document.querySelectorAll('[data-close-sheet]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audioEngine.playClick(560);
      setActiveSheet(null);
    });
  });

  // Face & Voice Studio 2-Tab Switcher + Voice Reactions
  document.querySelectorAll('.studio-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audioEngine.playClick(680);
      setStudioTab(btn.dataset.studioTab);
    });
  });

  document.getElementById('btn-toggle-voice-chat')?.addEventListener('click', toggleVoiceReactions);
  document.getElementById('btn-toggle-voice-studio')?.addEventListener('click', toggleVoiceReactions);

  const voiceVolSlider = document.getElementById('slider-voice-vol');
  if (voiceVolSlider) {
    voiceVolSlider.addEventListener('input', (e) => {
      const v = Math.max(0.1, Math.min(1.0, parseFloat(e.target.value) || 0.85));
      state.voiceVolume = v;
      audioEngine.setVoiceVolume(v);
      updateVoiceControlsUI();
    });
    voiceVolSlider.addEventListener('change', () => {
      saveSessionState();
      audioEngine.unlockAndResume();
      audioEngine.playEmotionVoice(state.expression, { force: true });
    });
  }

  document.querySelectorAll('.voice-filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audioEngine.playClick(660);
      state.voiceSlotFilter = btn.dataset.voiceFilter || 'all';
      renderVoiceStudioUI();
    });
  });

  document.getElementById('voice-pack-file-input')?.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    const cid = getActiveCharacterId();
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
        await saveCustomVoiceClipToDB({ key: matchedKey, name: file.name, dataUrl, updatedAt: Date.now() }, cid);
        invalidateVoiceBufferForKey(matchedKey, cid);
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

  document.getElementById('voice-slot-file-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetKey = getPendingVoiceSlotKey();
    setPendingVoiceSlotKey(null);
    if (!file || !targetKey || !EXPRESSION_MAP[targetKey]) return;
    const cid = getActiveCharacterId();
    try {
      const dataUrl = await readAudioFileAsDataUrl(file);
      await saveCustomVoiceClipToDB({ key: targetKey, name: file.name, dataUrl, updatedAt: Date.now() }, cid);
      invalidateVoiceBufferForKey(targetKey, cid);
      renderVoiceStudioUI();
      audioEngine.unlockAndResume();
      audioEngine.playEmotionVoice(targetKey, { force: true });
      showToast(`🎙️ Saved custom voice for ${EXPRESSION_MAP[targetKey].label}`);
    } catch (err) {
      showToast(`⚠️ ${err?.message || 'Could not import audio clip'}`);
    }
  });

  document.getElementById('btn-reset-voice-pack')?.addEventListener('click', async () => {
    const cid = getActiveCharacterId();
    const charName = getActiveCharacterProfile()?.name || 'Alice';
    audioEngine.stopVoice();
    await clearCustomVoicePackFromDB(cid);
    for (const k of Array.from(voiceBufferCache.keys())) {
      if (k.startsWith(`custom:${cid}:`) || k.startsWith('custom:')) voiceBufferCache.delete(k);
    }
    renderVoiceStudioUI();
    audioEngine.playClick(600);
    showToast(cid === 'alice'
      ? '↺ Restored Alice\'s default 13-clip voice pack'
      : `↺ Cleared ${charName}'s custom voices (falls back to Alice's voice with warning)`);
  });

  // Top Bar Controls
  document.getElementById('btn-top-identity')?.addEventListener('click', () => {
    audioEngine.playClick(700);
    setActiveSheet('face');
  });
  document.getElementById('btn-top-mode')?.addEventListener('click', () => {
    const order = ['evening', 'morning', 'weekend'];
    const next = order[(order.indexOf(state.mode) + 1) % order.length];
    state.lastAutoSlotId = getScheduleItemForDate().slotId;
    applyAtmosphereMode(next);
  });
  document.getElementById('btn-top-audio')?.addEventListener('click', () => toggleAmbientAudio());
  document.getElementById('btn-top-selfie')?.addEventListener('click', enterSelfieMode);

  // Reference Photo Upload & Companion Profile
  document.getElementById('ref-file-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (!file.type.startsWith('image/')) {
      showToast('⚠️ Please pick an image file');
      return;
    }
    try {
      showToast('🔒 Normalizing 640×640 1:1 photo & creating companion slot...');
      await createCharacterFromUploadedPhoto(file);
    } catch (_) {
      showToast('⚠️ Could not read that photo');
    }
  });

  document.getElementById('btn-save-char-profile')?.addEventListener('click', () => {
    const nameInp = document.getElementById('char-name-input');
    const personaInp = document.getElementById('char-persona-input');
    const nextName = (nameInp?.value || '').trim();
    const nextPersona = (personaInp?.value || '').trim();
    const updated = updateActiveCharacterProfile({
      ...(nextName ? { name: nextName } : {}),
      personaPrompt: nextPersona,
    });
    updateCharacterIdentityUI();
    renderMemoryModal();
    audioEngine.playChime();
    showToast(`💾 Saved profile for ${updated.name}`);
  });

  document.getElementById('btn-delete-char')?.addEventListener('click', async () => {
    const cid = getActiveCharacterId();
    if (!cid || cid === 'alice') return;
    const prevName = getActiveCharacterProfile()?.name || 'Companion';
    audioEngine.stopVoice();
    expressionCache.clearGenerated?.({ characterId: cid });
    await deleteCharacterPortraitsFromDB(cid).catch(() => {});
    await clearCustomVoicePackFromDB(cid).catch(() => {});
    for (const k of Array.from(voiceBufferCache.keys())) {
      if (k.startsWith(`custom:${cid}:`)) voiceBufferCache.delete(k);
    }
    deleteCustomCharacter(cid);
    await switchActiveCharacterAndHydrate('alice');
    audioEngine.playClick(540);
    showToast(`🗑️ Deleted ${prevName} and switched back to Alice`);
  });

  document.getElementById('btn-clear-ref')?.addEventListener('click', async () => {
    await switchActiveCharacterAndHydrate('alice');
    audioEngine.playClick(640);
    showToast('👩🏻 Switched back to Alice (Default Reference)');
  });

  document.getElementById('btn-restore-default-ref')?.addEventListener('click', async () => {
    try {
      await switchActiveCharacterAndHydrate('alice');
      audioEngine.playClick(720);
      showToast('🔒 Restored Default Alice Reference');
    } catch (_) {
      showToast('⚠️ Could not restore default reference');
    }
  });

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

  // Outfit Switcher (cancellable sequential pre-warm)
  let outfitSwitchSeq = 0;
  let outfitPrewarmTimer = null;
  const handleOutfitSwitch = (key) => {
    const seq = ++outfitSwitchSeq;
    if (outfitPrewarmTimer) {
      clearTimeout(outfitPrewarmTimer);
      outfitPrewarmTimer = null;
    }
    state.outfit = key;
    updateOutfitUI(key);
    audioEngine.playClick(760);
    saveSessionState();
    if (state.refUseMode === 'ai') {
      selectExpression(state.expression, { generateIfMissing: false, silent: true });
      if (getActiveCharacterId() === 'alice') {
        const coreQueue = ['warm', 'happy', 'thinking'].filter((k) => k !== state.expression);
        const scheduleNext = (idx) => {
          if (seq !== outfitSwitchSeq || state.outfit !== key || getActiveCharacterId() !== 'alice') return;
          if (idx >= coreQueue.length) return;
          const exprKey = coreQueue[idx];
          if (!hasPrebuiltRedPortrait(key, exprKey)) {
            scheduleNext(idx + 1);
            return;
          }
          hydratePrebuiltRedPortrait(exprKey, key)
            .then(() => {
              if (seq === outfitSwitchSeq && state.outfit === key) scheduleExpressionUIRender(140);
            })
            .catch(() => {})
            .finally(() => {
              if (seq === outfitSwitchSeq && state.outfit === key && idx + 1 < coreQueue.length) {
                outfitPrewarmTimer = setTimeout(() => scheduleNext(idx + 1), 360);
              }
            });
        };
        outfitPrewarmTimer = setTimeout(() => scheduleNext(0), 340);
      }
    }
  };
  document.querySelectorAll('.outfit-btn').forEach((b) => b.addEventListener('click', () => handleOutfitSwitch(b.dataset.outfit)));
  document.querySelectorAll('[data-selfie-outfit]').forEach((b) => b.addEventListener('click', () => handleOutfitSwitch(b.dataset.selfieOutfit)));

  // 37-Expression Wheel Filters & Pack Controls
  document.querySelectorAll('.wheel-filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.wheelFilter = btn.dataset.wheelFilter;
      audioEngine.playClick(700);
      renderAllExpressionUIs();
      saveSessionState();
    });
  });

  document.getElementById('btn-gen-active-plutchik')?.addEventListener('click', () => {
    audioEngine.playClick(760);
    selectExpression(state.expression, { generateIfMissing: true, silent: true });
  });
  document.getElementById('btn-generate-pack')?.addEventListener('click', () => {
    audioEngine.playChime();
    generateFiveExpressionPack({ packType: 'starter' });
  });
  document.getElementById('btn-generate-pack-full')?.addEventListener('click', () => {
    audioEngine.playChime();
    generateFiveExpressionPack({ packType: 'full32' });
  });
  document.getElementById('btn-stop-pack')?.addEventListener('click', () => {
    state.packRunId++;
    state.packRunning = false;
    const quickBtn = document.getElementById('btn-generate-pack');
    const fullBtn = document.getElementById('btn-generate-pack-full');
    if (quickBtn) quickBtn.disabled = false;
    if (fullBtn) fullBtn.disabled = false;
    document.getElementById('pack-progress-wrap')?.classList.add('hidden');
    setPortraitLoading(false);
    showToast('Stopped pack generation');
  });

  // Cutout & 2.5D Sliders
  document.getElementById('btn-toggle-sliders')?.addEventListener('click', (e) => {
    const body = document.getElementById('cutout-sliders-body');
    const chev = document.getElementById('sliders-chevron');
    if (!body) return;
    const isHidden = body.classList.toggle('hidden');
    e.currentTarget.setAttribute('aria-expanded', String(!isHidden));
    if (chev) chev.style.transform = isHidden ? 'rotate(0deg)' : 'rotate(180deg)';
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
    if (!el) return;
    el.addEventListener('input', (e) => {
      markActiveInteraction();
      state[prop] = parseFloat(e.target.value);
      const valEl = document.getElementById(vid);
      if (valEl) valEl.textContent = fmt(state[prop]);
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

  document.getElementById('btn-reset-cutout')?.addEventListener('click', () => {
    state.tolerance = 48; state.feather = 2; state.portraitScale = 1.0; state.verticalOffset = 0.0; state.curveDepth = 0.08;
    const setSl = (sid, vid, sv, txt) => {
      const s = document.getElementById(sid);
      const v = document.getElementById(vid);
      if (s) s.value = sv;
      if (v) v.textContent = txt;
    };
    setSl('slider-tolerance', 'val-tolerance', 48, '48');
    setSl('slider-feather', 'val-feather', 2, '2');
    setSl('slider-scale', 'val-scale', 1.0, '1.00×');
    setSl('slider-voffset', 'val-voffset', 0.0, '0.00');
    setSl('slider-curve', 'val-curve', 0.08, '0.08');
    rebuildAliceGeometry();
    reprocessVisibleCutoutSettings();
    saveSessionState();
    showToast('Reset cutout & 2.5D settings');
  });

  // Room Controls Sheet
  document.querySelectorAll('.mode-btn').forEach((b) => b.addEventListener('click', () => {
    state.lastAutoSlotId = getScheduleItemForDate().slotId;
    applyAtmosphereMode(b.dataset.mode);
  }));
  document.getElementById('room-toggle-lamp')?.addEventListener('click', toggleLamp);
  document.getElementById('room-toggle-fairy')?.addEventListener('click', toggleFairy);
  document.getElementById('room-action-mug')?.addEventListener('click', triggerMugAction);
  document.getElementById('room-toggle-radio')?.addEventListener('click', () => toggleAmbientAudio());
  document.getElementById('room-toggle-rain')?.addEventListener('click', cycleRainMode);
  document.querySelectorAll('.cam-btn').forEach((b) => b.addEventListener('click', () => {
    audioEngine.playClick(680);
    transitionCamera(b.dataset.cam, false);
    saveSessionState();
  }));
  document.getElementById('btn-open-schedule')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.activeSheet !== 'room') return;
    audioEngine.playClick(700);
    openScheduleModal();
  });

  // Selfie Mode & Preview Modal
  document.getElementById('btn-exit-selfie')?.addEventListener('click', exitSelfieMode);
  document.getElementById('btn-snap-selfie')?.addEventListener('click', capture916Selfie);
  const closePreview = () => {
    const m = document.getElementById('selfie-preview-modal');
    m?.classList.add('hidden');
    m?.classList.remove('flex');
  };
  document.getElementById('btn-close-selfie-preview')?.addEventListener('click', closePreview);
  document.getElementById('btn-retake-selfie')?.addEventListener('click', closePreview);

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

  // Unified Back Handler (Keyboard Escape + Android Back) & Desktop Keyboard Controls
  const handleBackAction = () => {
    const previewModal = document.getElementById('selfie-preview-modal');
    if (previewModal && !previewModal.classList.contains('hidden')) {
      closePreview();
      return true;
    }
    const settingsModal = document.getElementById('settings-modal');
    if (settingsModal && !settingsModal.classList.contains('hidden')) {
      closeSettingsModal();
      return true;
    }
    const schedModalEl = document.getElementById('schedule-modal');
    if (schedModalEl && !schedModalEl.classList.contains('hidden')) {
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
    if (e.key === 'Escape') {
      handleBackAction();
      return;
    }
    if (!isKeyboardShortcutAllowed(e)) return;

    const code = e.code || '';
    const keyLower = String(e.key || '').toLowerCase();

    if (code === 'KeyW' || e.key === 'ArrowUp') {
      e.preventDefault();
      nudgeOrbitCamera({ dPolar: -0.08 });
    } else if (code === 'KeyS' || e.key === 'ArrowDown') {
      e.preventDefault();
      nudgeOrbitCamera({ dPolar: 0.08 });
    } else if (code === 'KeyA' || e.key === 'ArrowLeft') {
      e.preventDefault();
      nudgeOrbitCamera({ dAzimuth: -0.10 });
    } else if (code === 'KeyD' || e.key === 'ArrowRight') {
      e.preventDefault();
      nudgeOrbitCamera({ dAzimuth: 0.10 });
    } else if (code === 'Equal' || code === 'NumpadAdd' || e.key === '+' || e.key === '=') {
      e.preventDefault();
      nudgeOrbitCamera({ dZoom: -0.10 });
    } else if (code === 'Minus' || code === 'NumpadSubtract' || e.key === '-') {
      e.preventDefault();
      nudgeOrbitCamera({ dZoom: 0.10 });
    } else if (code === 'Digit1' || e.key === '1') {
      transitionCamera('desk', false);
      saveSessionState();
    } else if (code === 'Digit2' || e.key === '2') {
      transitionCamera('closeup', false);
      saveSessionState();
    } else if (code === 'Digit3' || e.key === '3') {
      transitionCamera('overview', false);
      saveSessionState();
    } else if (code === 'KeyR' || keyLower === 'r') {
      resetCameraToDefault();
      showToast('📷 Camera reset');
    } else if (code === 'KeyM' || keyLower === 'm') {
      toggleAmbientAudio();
    } else if (code === 'KeyH' || keyLower === 'h') {
      toggleTelemetryHud();
    }
  });

  // OS Reduced Motion & Background Lifecycle
  if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
    reducedMotionQuery.addEventListener('change', (e) => {
      state.reducedMotion = e.matches;
      markActiveInteraction();
    });
  }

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
  window.addEventListener('pagehide', () => saveSessionState());
  window.addEventListener('beforeunload', () => saveSessionState());

  // Draggable Chat Top Capsule Handle (Portrait Drag + Tap-to-Cycle Detents)
  const dragHandle = document.getElementById('chat-drag-handle');
  const chatSheet = document.getElementById('sheet-chat');
  const detentLabelEl = document.getElementById('chat-detent-label');
  if (dragHandle && chatSheet) {
    let dragging = false;
    let dragMoved = false;
    let suppressNextClick = false;
    let startY = 0;
    let startX = 0;
    let startHeight = 360;
    let activePointerId = null;

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      chatSheet.classList.remove('dragging');
      if (activePointerId !== null) {
        dragHandle.releasePointerCapture?.(activePointerId);
        activePointerId = null;
      }
      const sideBySide = isSideBySideLandscape();
      if (dragMoved) {
        if (sideBySide) {
          const dx = (e?.clientX ?? startX) - startX;
          state.chatDetent = dx < -36 ? 'expanded' : dx > 36 ? 'half' : state.chatDetent;
        } else {
          const rectH = chatSheet.getBoundingClientRect().height || startHeight;
          state.chatDetent = resolveClosestChatDetent(rectH, {
            visualViewportHeight: window.visualViewport?.height || window.innerHeight,
          });
        }
        state.chatExpanded = state.chatDetent === 'expanded';
        applyChatExpandedUI();
        autoResizeChatInput();
        if (sideBySide && state.activeSheet === 'chat' && state.cameraPreset !== 'selfie') {
          transitionCamera(state.cameraPreset, false);
        }
        saveSessionState();
        audioEngine.playClick(state.chatExpanded ? 740 : 620);
      }
      dragMoved = false;
    };

    dragHandle.addEventListener('pointerdown', (e) => {
      if (e.button && e.button !== 0) return;
      dragging = true;
      dragMoved = false;
      activePointerId = e.pointerId ?? null;
      startY = e.clientY;
      startX = e.clientX;
      startHeight = chatSheet.getBoundingClientRect().height || 360;
      dragHandle.setPointerCapture?.(e.pointerId);
    });

    dragHandle.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dy = e.clientY - startY;
      const dx = e.clientX - startX;
      if (!dragMoved && Math.hypot(dx, dy) > 6) {
        dragMoved = true;
        suppressNextClick = true;
        chatSheet.classList.add('dragging');
      }
      if (dragMoved && !isSideBySideLandscape()) {
        const vvH = window.visualViewport?.height || window.innerHeight;
        const { maxAvail } = resolvePortraitDetentHeights({ visualViewportHeight: vvH });
        const nextH = Math.max(180, Math.min(maxAvail, Math.round(startHeight - dy)));
        chatSheet.style.height = `${nextH}px`;
        if (detentLabelEl) {
          const preview = resolveClosestChatDetent(nextH, { visualViewportHeight: vvH });
          detentLabelEl.textContent = preview === 'compact' ? 'Compact' : preview === 'expanded' ? 'Full' : 'Half';
        }
      }
    });

    dragHandle.addEventListener('pointerup', endDrag);
    dragHandle.addEventListener('pointercancel', endDrag);
    dragHandle.addEventListener('click', (e) => {
      e.stopPropagation();
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      const sideBySide = isSideBySideLandscape();
      state.chatDetent = resolveNextChatDetent(state.chatDetent, { sideBySide });
      state.chatExpanded = state.chatDetent === 'expanded';
      audioEngine.playClick(state.chatExpanded ? 740 : 620);
      applyChatExpandedUI();
      autoResizeChatInput();
      if (sideBySide && state.activeSheet === 'chat' && state.cameraPreset !== 'selfie') {
        transitionCamera(state.cameraPreset, false);
      }
      saveSessionState();
    });
  }

  // Chat Format Toolbar, Input & Chips
  document.querySelectorAll('.fmt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audioEngine.playClick(660);
      applyChatFormatAction(btn.dataset.fmt);
    });
  });
  chatInput?.addEventListener('input', () => {
    autoResizeChatInput();
    scrollChatToBottom();
  });
  chatInput?.addEventListener('focus', () => {
    setTimeout(() => {
      applyChatExpandedUI();
      scrollChatToBottom();
    }, 90);
  });
  chatInput?.addEventListener('blur', () => {
    setTimeout(() => applyChatExpandedUI(), 120);
  });
  chatInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      sendChatMessage(chatInput.value);
    }
  });

  document.getElementById('chat-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    sendChatMessage(chatInput.value);
  });
  document.querySelectorAll('.chip-btn').forEach((c) => c.addEventListener('click', () => sendChatMessage(c.textContent)));

  if (window.visualViewport) {
    const syncViewportChatLayout = () => {
      if (state.activeSheet === 'chat') applyChatExpandedUI();
    };
    window.visualViewport.addEventListener('resize', syncViewportChatLayout);
    window.visualViewport.addEventListener('scroll', syncViewportChatLayout);
  }

  // WebGL Canvas Touch vs Orbit Gesture Disambiguation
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

    const previewModal = document.getElementById('selfie-preview-modal');
    const settingsModal = document.getElementById('settings-modal');
    const schedModalEl = document.getElementById('schedule-modal');
    if (
      (schedModalEl && !schedModalEl.classList.contains('hidden'))
      || (previewModal && !previewModal.classList.contains('hidden'))
      || (settingsModal && !settingsModal.classList.contains('hidden'))
    ) {
      return;
    }

    if (audioEngine.shouldRainAudioPlay() && !audioEngine.rainPlaying) {
      audioEngine.syncRainAudio({ allowUnlock: true });
    }

    const rect = domEl.getBoundingClientRect();
    state.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    state.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    const { camera: activeCamera } = getSceneHandles();
    raycaster.setFromCamera(state.pointer, activeCamera);
    const hits = raycaster.intersectObjects(interactables, true);
    const hitId = resolveInteractableHit(hits, getActivePortraitTexture(), 0.2);

    if (state.activeSheet) {
      if (isSideBySideLandscape() && hitId) {
        e.preventDefault?.();
        if (hitId === 'time_calendar') armModalGhostClickGuard(450);
        handleInteractableTap(hitId);
      } else {
        setActiveSheet(null);
      }
      return;
    }

    if (hitId) {
      e.preventDefault?.();
      if (hitId === 'time_calendar') armModalGhostClickGuard(450);
      handleInteractableTap(hitId);
    }
  });

  const handleViewportResize = () => {
    markActiveInteraction();
    syncLayoutOrientationClass();
    applyChatExpandedUI();
    resizeStudyRoom();
    transitionCamera(state.cameraPreset, false);
  };
  window.addEventListener('resize', handleViewportResize);
  window.addEventListener('orientationchange', () => setTimeout(handleViewportResize, 90));
}

import './ui/secondaryModals.js';
import { mountSecondaryModals } from './ui/secondaryModals.js';
import {
  MODE_META,
  normalizeAtmosphereMode,
  setActiveScheduleProfileGetter,
} from './character/aliceCatalog.js';
import {
  state,
  appHooks,
  getActiveCharacterId,
  getActiveCharacterProfile,
  formatTimeAway,
  restorePersistedState,
} from './character/statePersistence.js';
import {
  hasPrebuiltRedPortrait,
  hydratePrebuiltRedPortrait,
} from './character/portraitPipeline.js';
import { loadAiConfig, loadAiProfiles } from './ai/providerEngine.js';
import {
  generateExpressionPortrait,
  selectExpression,
  hydrateActiveCharacterAssets,
} from './character/portraitController.js';
import { audioEngine } from './audio/voiceAndLofiAudio.js';
import {
  syncLayoutOrientationClass,
  initThree,
  setTelemetryHudVisible,
  transitionCamera,
  rebuildAliceGeometry,
  applyPortraitTextureToBillboard,
  getProtectedPortraitTextures,
  syncAffectiveToSceneAndAudio,
  updateWallCalendarTexture,
  startAnimationLoop,
} from './scene/studyRoomV2.js';
import {
  applyAtmosphereMode,
  updateEngineControlsUI,
  syncAudioMixerUI,
  setActiveSheet,
  openSettingsModal,
  closeSettingsModal,
  openScheduleModal,
  setPortraitLoading,
  updateMoodBadgeUI,
  updateExpressionSelectionUI,
  renderAllExpressionUIs,
  scheduleExpressionUIRender,
  updateReferenceUI,
  updateCharacterIdentityUI,
  updateOutfitUI,
  showSpeechBubble,
  update3DOverlays,
  showToast,
  setStudioTab,
  updateVoiceControlsUI,
  renderVoiceStudioUI,
  updateClockUI,
  syncAutoSchedule,
} from './ui/roomAndStudioUI.js';
import { updatePhotoModeControlsUI } from './ui/photoModeUI.js';
import {
  updateChatStatusUI,
  chatMessagesEl,
  applyChatExpandedUI,
  autoResizeChatInput,
  appendChatMessage,
  updateApiKeyStatusUI,
  prepareAiSettingsDraft,
  renderAiSettingsModal,
  updateMemoryBadgeUI,
  renderMemoryModal,
  renderMoodInspectorUI,
  applyRestoredControlsUI,
} from './ui/modalsAndChatUI.js';
import { bindEvents, armAutoMusicOnFirstGesture } from './ui/eventBindings.js';
import { recordPassiveMoodSnapshotFromAffective } from './study/moodLogStore.js';
import {
  initStudyDeskUI,
  openStudyPropModal,
  syncLaptopScreenFromState,
} from './ui/studyDeskUI.js';

setActiveScheduleProfileGetter(getActiveCharacterProfile);

function refreshUIAfterCharacterOrBackupChange({ announceGreeting = false } = {}) {
  const prof = getActiveCharacterProfile();
  const normMode = normalizeAtmosphereMode(state.mode, 'night');
  if (chatMessagesEl) {
    chatMessagesEl.innerHTML = '';
    if (state.chatLog.length > 0) {
      state.chatLog.forEach((msg) => {
        appendChatMessage(msg.role, msg.text, msg.exprKey || null, null, { isOffline: Boolean(msg.isOffline) });
      });
    } else {
      const greeting = prof.id === 'alice'
        ? (MODE_META[normMode]?.greeting || MODE_META.night.greeting)
        : `Hi! I'm ${prof.name}. I've got my own memory, mood state, and desk slot ready whenever you want to chat!`;
      appendChatMessage('model', greeting, state.expression);
      if (announceGreeting) showSpeechBubble(greeting, state.expression, 6500);
    }
  }
  applyRestoredControlsUI();
  applyChatExpandedUI();
  updateVoiceControlsUI();
  renderVoiceStudioUI();
  updateEngineControlsUI();
  syncAudioMixerUI();
  syncAffectiveToSceneAndAudio(state.affective);
  updateClockUI();
  updateWallCalendarTexture(new Date(), true);
  updateOutfitUI(state.outfit);
  updateReferenceUI();
  updateCharacterIdentityUI();
  applyAtmosphereMode(normMode, { silent: true, resetLights: false });
  transitionCamera(state.cameraPreset, false);
  rebuildAliceGeometry();
  selectExpression(state.expression, { generateIfMissing: false, silent: true });
  renderAllExpressionUIs();
  renderMemoryModal();
  renderMoodInspectorUI();
  updateMemoryBadgeUI();
  syncLaptopScreenFromState({ force: true });
}

// Wire cross-layer UI/scene hooks once at startup so the module graph stays strictly acyclic
Object.assign(appHooks, {
  applyAtmosphereMode,
  getProtectedPortraitTextures,
  onAffectiveStateChanged: (aff) => {
    syncAffectiveToSceneAndAudio(aff);
    recordPassiveMoodSnapshotFromAffective(aff);
  },
  openStudyPropModal,
  syncLaptopScreen: (opts) => syncLaptopScreenFromState(opts),
  applyNightAndRainPreset: () => {
    state.rainMode = 'on';
    state.autoSchedule = false;
    applyAtmosphereMode('night', { silent: true, resetLights: true });
    syncAudioMixerUI();
  },
  updateEngineControlsUI,
  updatePhotoModeControlsUI,
  update3DOverlays,
  setPortraitLoading,
  updateMoodBadgeUI,
  updateExpressionSelectionUI,
  renderAllExpressionUIs,
  updateReferenceUI,
  updateOutfitUI,
  updateCharacterIdentityUI,
  showToast,
  updateChatStatusUI,
  applyChatExpandedUI,
  autoResizeChatInput,
  setActiveSheet,
  openSettingsModal,
  closeSettingsModal,
  openScheduleModal,
  prepareAiSettingsDraft,
  renderAiSettingsModal,
  renderMemoryManagerModal: renderMemoryModal,
  onCharacterSwitched(_charId, { isNew = false } = {}) {
    refreshUIAfterCharacterOrBackupChange({ announceGreeting: isNew });
  },
  onAliceVoiceFallbackWarn(_charId, charName) {
    showToast(`⚠️ No custom voices for ${charName || 'this character'} yet — playing Alice's default voice`);
  },
  onBackupSessionRestored() {
    hydrateActiveCharacterAssets().finally(() => {
      refreshUIAfterCharacterOrBackupChange({ announceGreeting: false });
    });
  },
  onBackupMemoryUpdated() {
    renderMemoryModal();
    renderMoodInspectorUI();
    updateMemoryBadgeUI();
  },
});

// =========================================================================
// 15. NON-BLOCKING BOOTSTRAP (DOES NOT WAIT ON SLOW EXTERNAL FONTS)
// =========================================================================
export async function bootApp() {
  try {
    mountSecondaryModals();
    loadAiConfig();
    loadAiProfiles();
    const hadSavedSession = restorePersistedState();
    state.telemetryVisible = false;
    syncLayoutOrientationClass();

    // Configure audio bus trims & channel cleanly WITHOUT creating AudioContext before first user gesture
    audioEngine.setVolumes({
      musicVolume: state.musicVolume,
      rainVolume: state.rainVolume,
      voiceVolume: state.voiceVolume,
      foleyVolume: state.foleyVolume,
    });
    audioEngine.setLofiChannel(state.lofiChannel || 'auto');

    initThree();
    setTelemetryHudVisible(false);
    bindEvents();
    initStudyDeskUI();
    syncAudioMixerUI();
    if (state.musicEnabled) {
      armAutoMusicOnFirstGesture();
    }
    window.__ALICE_BOOTED__ = true;

    // Hydrate active character's reference photo (default Alice or persisted custom 640x640 WebP),
    // saved generated portraits, and characterId-scoped voice pack
    await hydrateActiveCharacterAssets();

    applyRestoredControlsUI();
    applyChatExpandedUI();
    setStudioTab(state.studioTab || 'face');
    updateVoiceControlsUI();
    renderVoiceStudioUI();
    updateEngineControlsUI();
    syncAudioMixerUI();
    syncAffectiveToSceneAndAudio(state.affective);
    rebuildAliceGeometry();
    updateReferenceUI();
    updateCharacterIdentityUI();
    updateClockUI();
    if (state.autoSchedule) {
      syncAutoSchedule(new Date(), { force: !hadSavedSession, announce: false });
    }
    updateOutfitUI(state.outfit);
    updateMoodBadgeUI(state.expression);
    updateApiKeyStatusUI();
    updateChatStatusUI();
    updateMemoryBadgeUI();
    renderMoodInspectorUI();
    renderAllExpressionUIs();

    // Idle-safe 60s Auto Real Clock check: resolves silently and only wakes/applies on discrete transitions
    setInterval(() => {
      if (!document.hidden) {
        syncAutoSchedule(new Date(), { force: false, announce: true });
      }
    }, 60000);

    const prof = getActiveCharacterProfile();
    const normBootMode = normalizeAtmosphereMode(state.mode, 'night');
    let bubbleGreeting = prof.id === 'alice'
      ? (MODE_META[normBootMode]?.greeting || MODE_META.night.greeting)
      : `Hey! I'm ${prof.name}, settled in at the study desk. Ready to chat or study whenever you are!`;

    if (hadSavedSession && state.chatLog.length > 0) {
      state.chatLog.forEach((msg) => {
        appendChatMessage(msg.role, msg.text, msg.exprKey || null, null, { isOffline: Boolean(msg.isOffline) });
      });
      const away = formatTimeAway(state.lastVisitAt);
      bubbleGreeting = away
        ? `Welcome back! Picked up right where we left off (${away}).`
        : 'Welcome back! Kept our study room and chat right where you left them.';
    } else {
      appendChatMessage('model', bubbleGreeting, state.expression);
    }

    startAnimationLoop();

    const splash = document.getElementById('loading-screen');
    if (splash) {
      setTimeout(() => {
        splash.style.opacity = '0';
        setTimeout(() => {
          splash.style.display = 'none';
          showSpeechBubble(bubbleGreeting, state.expression, 8500);
        }, 480);
      }, 260);
    }

    // Hydrate active portrait (Alice prebuilt WebPs OR custom character saved WebP / uploaded fallback)
    const bootOutfit = state.outfit;
    const bootExpr = state.expression;
    if (getActiveCharacterId() === 'alice' && hasPrebuiltRedPortrait(bootOutfit, bootExpr)) {
      hydratePrebuiltRedPortrait(bootExpr, bootOutfit).then((entry) => {
        if (entry && getActiveCharacterId() === 'alice' && state.outfit === bootOutfit && state.expression === bootExpr && state.refUseMode === 'ai') {
          const splashVisible = splash && splash.style.display !== 'none';
          applyPortraitTextureToBillboard(entry.texture, entry.aspect, !splashVisible);
          scheduleExpressionUIRender(90);
        }
        const prewarmQueue = ['warm', 'happy', 'thinking'].filter((k) => k !== bootExpr).slice(0, 2);
        const runNextPrewarm = (idx) => {
          if (idx >= prewarmQueue.length) return;
          if (getActiveCharacterId() !== 'alice' || state.outfit !== bootOutfit || state.refUseMode !== 'ai') return;
          const nextKey = prewarmQueue[idx];
          if (!hasPrebuiltRedPortrait(bootOutfit, nextKey)) {
            runNextPrewarm(idx + 1);
            return;
          }
          hydratePrebuiltRedPortrait(nextKey, bootOutfit)
            .then(() => {
              if (state.outfit === bootOutfit) scheduleExpressionUIRender(160);
            })
            .catch(() => {})
            .finally(() => {
              if (idx + 1 < prewarmQueue.length) {
                setTimeout(() => runNextPrewarm(idx + 1), 360);
              }
            });
        };
        setTimeout(() => runNextPrewarm(0), 420);
      }).catch(() => {});
    } else if (getActiveCharacterId() !== 'alice') {
      selectExpression(bootExpr, { generateIfMissing: false, silent: true });
    } else {
      generateExpressionPortrait(bootOutfit, bootExpr, { force: false, applyImmediately: true }).catch(() => {});
    }
  } catch (err) {
    const msg = String(err?.message || err || '');
    const isWebGL = /webgl|context/i.test(msg);
    const title = isWebGL ? 'WebGL Unavailable' : 'Could Not Start Study Room';
    const detail = isWebGL
      ? 'Please enable hardware acceleration or try another mobile browser.'
      : (msg || 'An unexpected initialization error occurred.');
    if (typeof window.__ALICE_SHOW_BOOT_FAILURE__ === 'function') {
      window.__ALICE_BOOTED__ = false;
      window.__ALICE_SHOW_BOOT_FAILURE__(title, detail);
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootApp, { once: true });
} else {
  bootApp();
}

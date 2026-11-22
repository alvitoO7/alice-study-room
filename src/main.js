import { MODE_META } from './character/aliceCatalog.js';
import {
  state,
  appHooks,
  formatTimeAway,
  restorePersistedState,
} from './character/statePersistence.js';
import {
  loadDefaultReferencePhoto,
  hasPrebuiltRedPortrait,
  hydratePrebuiltRedPortrait,
} from './character/portraitPipeline.js';
import { loadAiConfig, loadAiProfiles } from './ai/providerEngine.js';
import { generateExpressionPortrait, selectExpression } from './character/portraitController.js';
import { loadCustomVoicePackFromDB } from './audio/voiceAndLofiAudio.js';
import {
  syncLayoutOrientationClass,
  initThree,
  transitionCamera,
  rebuildAliceGeometry,
  applyPortraitTextureToBillboard,
  startAnimationLoop,
} from './scene/studyRoomV2.js';
import {
  applyAtmosphereMode,
  setPortraitLoading,
  updateMoodBadgeUI,
  updateExpressionSelectionUI,
  renderAllExpressionUIs,
  updateReferenceUI,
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
import {
  updateChatStatusUI,
  chatMessagesEl,
  applyChatExpandedUI,
  autoResizeChatInput,
  appendChatMessage,
  updateApiKeyStatusUI,
  updateMemoryBadgeUI,
  renderMemoryModal,
  applyRestoredControlsUI,
} from './ui/modalsAndChatUI.js';
import { bindEvents } from './ui/eventBindings.js';

// Wire cross-layer UI/scene hooks once at startup so the module graph stays strictly acyclic
Object.assign(appHooks, {
  applyAtmosphereMode,
  update3DOverlays,
  setPortraitLoading,
  updateMoodBadgeUI,
  updateExpressionSelectionUI,
  renderAllExpressionUIs,
  updateReferenceUI,
  showToast,
  updateChatStatusUI,
  applyChatExpandedUI,
  autoResizeChatInput,
  onBackupSessionRestored() {
    if (chatMessagesEl) {
      chatMessagesEl.innerHTML = '';
      if (state.chatLog.length > 0) {
        state.chatLog.forEach((msg) => {
          appendChatMessage(msg.role, msg.text, msg.exprKey || null, null, { isOffline: Boolean(msg.isOffline) });
        });
      } else {
        appendChatMessage('model', MODE_META[state.mode].greeting, state.expression);
      }
    }
    applyRestoredControlsUI();
    applyChatExpandedUI();
    updateVoiceControlsUI();
    updateClockUI();
    updateOutfitUI(state.outfit);
    applyAtmosphereMode(state.mode, { silent: true, resetLights: false });
    transitionCamera(state.cameraPreset, false);
    rebuildAliceGeometry();
    selectExpression(state.expression, { generateIfMissing: false, silent: true });
    renderAllExpressionUIs();
  },
  onBackupMemoryUpdated() {
    renderMemoryModal();
    updateMemoryBadgeUI();
  },
});

// =========================================================================
// 15. NON-BLOCKING BOOTSTRAP (DOES NOT WAIT ON SLOW EXTERNAL FONTS)
// =========================================================================
export async function bootApp() {
  try {
    loadAiConfig();
    loadAiProfiles();
    const hadSavedSession = restorePersistedState();
    syncLayoutOrientationClass();
    initThree();
    window.__ALICE_BOOTED__ = true;
    bindEvents();
    try {
      state.referencePhoto = await loadDefaultReferencePhoto();
      state.refUseMode = 'ai';
    } catch (_) {}
    try {
      await loadCustomVoicePackFromDB();
    } catch (_) {}

    applyRestoredControlsUI();
    applyChatExpandedUI();
    setStudioTab(state.studioTab || 'face');
    updateVoiceControlsUI();
    renderVoiceStudioUI();
    rebuildAliceGeometry();
    updateReferenceUI();
    updateClockUI();
    if (state.autoSchedule) {
      syncAutoSchedule(new Date(), { force: !hadSavedSession, announce: false });
    }
    updateOutfitUI(state.outfit);
    updateMoodBadgeUI(state.expression);
    updateApiKeyStatusUI();
    updateChatStatusUI();
    updateMemoryBadgeUI();
    renderAllExpressionUIs();

    // Keep top HUD clock fresh and automatically transition Alice across weekly schedule boundaries
    setInterval(() => {
      updateClockUI();
      if (!document.hidden) {
        syncAutoSchedule(new Date(), { force: false, announce: true });
      }
    }, 15000);

    let bubbleGreeting = MODE_META[state.mode].greeting;
    if (hadSavedSession && state.chatLog.length > 0) {
      state.chatLog.forEach((msg) => {
        appendChatMessage(msg.role, msg.text, msg.exprKey || null, null, { isOffline: Boolean(msg.isOffline) });
      });
      const away = formatTimeAway(state.lastVisitAt);
      bubbleGreeting = away
        ? `Welcome back! Picked up right where we left off (${away}).`
        : 'Welcome back! I kept our study room and chat right where you left them.';
    } else {
      // Render welcome in chat UI without seeding chatHistory with a leading 'model' turn
      appendChatMessage('model', bubbleGreeting, state.expression);
    }

    startAnimationLoop();

    const splash = document.getElementById('loading-screen');
    setTimeout(() => {
      splash.style.opacity = '0';
      setTimeout(() => {
        splash.style.display = 'none';
        showSpeechBubble(bubbleGreeting, state.expression, 8500);
      }, 480);
    }, 260);

    // Immediately hydrate pre-generated photorealistic portrait for the active (or restored) outfit & expression
    const bootOutfit = state.outfit;
    const bootExpr = state.expression;
    if (hasPrebuiltRedPortrait(bootOutfit, bootExpr)) {
      hydratePrebuiltRedPortrait(bootExpr, bootOutfit).then((entry) => {
        if (entry && state.outfit === bootOutfit && state.expression === bootExpr && state.refUseMode === 'ai') {
          const splashVisible = splash && splash.style.display !== 'none';
          applyPortraitTextureToBillboard(entry.texture, entry.aspect, !splashVisible);
          renderAllExpressionUIs();
        }
      }).catch(() => {});

      // Lazily chroma-key the core portraits for the active outfit so quick-strip pills show clean thumbnails
      ['warm', 'happy', 'cozy', 'thinking', 'excited']
        .filter((k) => k !== bootExpr)
        .forEach((k, idx) => {
          setTimeout(() => {
            if (!hasPrebuiltRedPortrait(bootOutfit, k)) return;
            hydratePrebuiltRedPortrait(k, bootOutfit).then(() => renderAllExpressionUIs()).catch(() => {});
          }, 220 * (idx + 1));
        });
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

// ============================================================================
// Room Atmosphere, 4-Bus Mixer, Quality Presets, Telemetry, Selfie & Settings Hub
// ============================================================================
import * as THREE from 'three';
import {
  resolveOutfitMeta,
  MODE_META,
  SCHEDULE_DATA,
  getCurrentScheduleSlot,
  getScheduleItemForDate,
  formatClockDisplay,
  buildTimeAndDateSpeechLine,
} from '../character/aliceCatalog.js';
import {
  state,
  appHooks,
  markActiveInteraction,
  getActiveCharacterId,
  getActiveCharacterProfile,
  saveSessionState,
  saveAffectiveState,
  mapExprForMode,
} from '../character/statePersistence.js';
import { applyRoomAffectiveEvent } from '../affective/affectiveEngine.js';
import { selectExpression } from '../character/portraitController.js';
import { audioEngine, LOFI_CHANNELS, normalizeLofiChannel } from '../audio/voiceAndLofiAudio.js';
import { GRAPHICS_QUALITY_PRESETS, normalizeGraphicsQuality, resolveGraphicsQualitySettings, isMobileRuntime } from '../engine/watchdog.js';
import {
  getSceneHandles,
  setRadioLightVisuals,
  applySceneAtmosphereLighting,
  updateWallClockHands,
  updateWallCalendarTexture,
  syncLayoutOrientationClass,
  transitionCamera,
  updateAliceRelighting,
  triggerAliceBounce,
  puffExtraSteam,
  spawnEmotionParticles,
  updateLampVisuals,
  updateFairyVisuals,
  setRainMode,
  setBypassHDR,
  setLowRamMode,
  setGraphicsQuality,
  setTelemetryHudVisible,
  capture916SelfieDataUrl,
} from '../scene/studyRoomV2.js';
import { mountSecondaryModals } from './secondaryModals.js';
import {
  showToast,
  setPortraitLoading,
  updateMoodBadgeUI,
  showSpeechBubble,
  hideSpeechBubble,
  update3DOverlays,
  armModalGhostClickGuard,
  isModalGhostClickBlocked,
} from './toastAndOverlaysUI.js';
import {
  renderPlutchikWheelSVG,
  updateExpandedModeUI,
  updateExpressionSelectionUI,
  scheduleExpressionUIRender,
  renderAllExpressionUIs,
  renderCharacterSwitcherUI,
  updateCharacterIdentityUI,
  updateReferenceUI,
  updateOutfitUI,
  setStudioTab,
  updateVoiceControlsUI,
  renderVoiceStudioUI,
  getPendingVoiceSlotKey,
  setPendingVoiceSlotKey,
} from './faceAndVoiceStudioUI.js';

export {
  showToast,
  setPortraitLoading,
  updateMoodBadgeUI,
  showSpeechBubble,
  hideSpeechBubble,
  update3DOverlays,
  armModalGhostClickGuard,
  isModalGhostClickBlocked,
  renderPlutchikWheelSVG,
  updateExpandedModeUI,
  updateExpressionSelectionUI,
  scheduleExpressionUIRender,
  renderAllExpressionUIs,
  renderCharacterSwitcherUI,
  updateCharacterIdentityUI,
  updateReferenceUI,
  updateOutfitUI,
  setStudioTab,
  updateVoiceControlsUI,
  renderVoiceStudioUI,
  getPendingVoiceSlotKey,
  setPendingVoiceSlotKey,
};

export function resolveTwoTapPropAction(tracker, propId, nowMs = performance.now(), windowMs = 5500) {
  if (!tracker || typeof tracker !== 'object' || !propId) {
    return { step: 1, propId: String(propId || ''), openModal: false };
  }
  const key = String(propId);
  const lastMs = Number(tracker[key]) || 0;
  const withinWindow = lastMs > 0 && (nowMs - lastMs) >= 0 && (nowMs - lastMs) <= windowMs;
  if (withinWindow) {
    tracker[key] = 0;
    return { step: 2, propId: key, openModal: true };
  }
  tracker[key] = Number(nowMs) || 0;
  return { step: 1, propId: key, openModal: false };
}

const twoTapPropTracker = {
  laptop: 0,
  notebook: 0,
  time_calendar: 0,
};

export function syncAudioMixerUI() {
  if (typeof document === 'undefined') return;
  const playing = Boolean(state.audioPlaying);
  const musicOn = Boolean(state.musicEnabled);

  const topBtn = document.getElementById('btn-top-audio');
  const roomBtn = document.getElementById('room-toggle-radio');
  const roomState = document.getElementById('room-radio-state');
  if (topBtn) {
    topBtn.setAttribute('aria-pressed', String(playing));
    topBtn.classList.toggle('eq-paused', !playing);
    topBtn.classList.toggle('active', playing);
  }
  if (roomBtn) {
    roomBtn.setAttribute('aria-pressed', String(playing));
    roomBtn.classList.toggle('active', playing);
  }
  if (roomState) roomState.textContent = playing ? 'PLAY' : 'OFF';

  const mixerBtn = document.getElementById('btn-toggle-music-mixer');
  const mixerTrack = document.getElementById('music-mixer-track');
  if (mixerBtn) mixerBtn.setAttribute('aria-checked', String(musicOn));
  if (mixerTrack) mixerTrack.classList.toggle('on', musicOn);

  const setSlider = (id, vid, val, fallback) => {
    const v = Math.max(0, Math.min(1, Number.isFinite(Number(val)) ? Number(val) : fallback));
    const el = document.getElementById(id);
    const vEl = document.getElementById(vid);
    if (el) el.value = v.toFixed(2);
    if (vEl) vEl.textContent = `${Math.round(v * 100)}%`;
  };
  setSlider('slider-music-vol', 'val-music-vol', state.musicVolume, 0.85);
  setSlider('slider-rain-vol', 'val-rain-vol', state.rainVolume, 0.70);
  setSlider('slider-foley-vol', 'val-foley-vol', state.foleyVolume, 0.75);

  const activeChan = normalizeLofiChannel(state.lofiChannel);
  document.querySelectorAll('.lofi-channel-btn').forEach((btn) => {
    const active = btn.dataset.lofiChannel === activeChan;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  const rainLbl = document.getElementById('mixer-rain-mode-label');
  if (rainLbl) rainLbl.textContent = (state.rainMode || 'auto').toUpperCase();

  updateVoiceControlsUI();
}

function resolveAutoTierLabel(survivalInfo = {}) {
  if (survivalInfo.lowRamMode || survivalInfo.bypassHDR || survivalInfo.qualityTier === 2) return 'lite';
  if (survivalInfo.qualityTier === 0) return 'ultra';
  return 'balanced';
}

export function updateEngineControlsUI() {
  if (typeof document === 'undefined') return;
  const rainBtn = document.getElementById('room-toggle-rain');
  const rainLbl = document.getElementById('room-rain-state');
  const rainMode = state.rainMode || 'auto';
  if (rainBtn) {
    rainBtn.classList.toggle('active', rainMode !== 'off');
    rainBtn.classList.toggle('bg-white/[0.04]', rainMode === 'off');
    rainBtn.setAttribute('aria-pressed', String(rainMode !== 'off'));
  }
  if (rainLbl) rainLbl.textContent = rainMode.toUpperCase();
  const mixRainLbl = document.getElementById('mixer-rain-mode-label');
  if (mixRainLbl) mixRainLbl.textContent = rainMode.toUpperCase();

  const activePreset = normalizeGraphicsQuality(state.graphicsQuality, state.lowRamMode ? 'lite' : 'auto');
  const isAuto = activePreset === 'auto';
  if (!isAuto && ['lite', 'balanced', 'ultra'].includes(activePreset)) {
    state.lastManualQuality = activePreset;
  }

  const autoBtn = document.getElementById('btn-toggle-quality-auto');
  const autoTrack = document.getElementById('quality-auto-track');
  if (autoBtn) autoBtn.setAttribute('aria-checked', String(isAuto));
  if (autoTrack) autoTrack.classList.toggle('on', isAuto);

  const handles = getSceneHandles?.() || {};
  const autoResolvedInfo = isAuto
    ? resolveGraphicsQualitySettings('auto', {
      isMobile: handles.survival ? handles.survival.isMobile : isMobileRuntime(),
      hdrSupported: handles.composer ? handles.composer.hdrSupported : !state.bypassHDR,
      oomTier: handles.survival ? handles.survival.qualityTier : null,
    })
    : null;
  const autoResolvedTier = isAuto ? resolveAutoTierLabel({
    lowRamMode: state.lowRamMode,
    bypassHDR: state.bypassHDR,
    qualityTier: handles.survival?.qualityTier ?? autoResolvedInfo?.qualityTier,
  }) : '';

  document.querySelectorAll('.quality-tier-btn').forEach((btn) => {
    const tier = btn.dataset.qualityTier;
    const activeManual = !isAuto && tier === activePreset;
    const isResolved = isAuto && tier === autoResolvedTier;
    btn.classList.toggle('active', activeManual);
    btn.classList.toggle('is-auto-resolved', isResolved);
    btn.classList.toggle('quality-disabled', isAuto);
    btn.setAttribute('aria-checked', String(activeManual));
    btn.setAttribute('aria-disabled', String(isAuto));
    btn.disabled = isAuto;
  });

  const capNote = document.getElementById('quality-capability-note');
  if (capNote) {
    const renderMode = state.bypassHDR ? 'Fast Direct' : 'Filmic HDR';
    if (isAuto) {
      const resolvedLabel = GRAPHICS_QUALITY_PRESETS[autoResolvedTier]?.label || 'Balanced';
      capNote.textContent = `Auto → ${resolvedLabel} · ${renderMode}`;
    } else {
      const pInfo = GRAPHICS_QUALITY_PRESETS[activePreset] || GRAPHICS_QUALITY_PRESETS.balanced;
      capNote.textContent = `${pInfo.label} · ${pInfo.shortDesc} · ${renderMode}`;
    }
  }

  const teleOn = Boolean(state.telemetryVisible);
  const teleBtn = document.getElementById('btn-toggle-telemetry');
  const teleTrack = document.getElementById('telemetry-toggle-track');
  if (teleBtn) teleBtn.setAttribute('aria-checked', String(teleOn));
  if (teleTrack) teleTrack.classList.toggle('on', teleOn);

  const idleOn = Boolean(state.capFps30);
  const idleBtn = document.getElementById('btn-toggle-idle-fps');
  const idleTrack = document.getElementById('idle-fps-track');
  if (idleBtn) idleBtn.setAttribute('aria-checked', String(idleOn));
  if (idleTrack) idleTrack.classList.toggle('on', idleOn);
}

export function setLofiChannelSelection(channelId = 'auto', { announce = true } = {}) {
  markActiveInteraction();
  const next = normalizeLofiChannel(channelId);
  state.lofiChannel = next;
  audioEngine.setLofiChannel(next);
  syncAudioMixerUI();
  saveSessionState();
  if (announce) {
    const label = LOFI_CHANNELS[next]?.label || 'Auto Vibe';
    showToast(`🎵 Lo-Fi Channel: ${label}`);
  }
  return next;
}

export function applyGraphicsQualityPreset(preset = 'auto', { announce = true } = {}) {
  markActiveInteraction();
  const norm = normalizeGraphicsQuality(preset, 'auto');
  if (norm !== 'auto') state.lastManualQuality = norm;
  const res = setGraphicsQuality(norm);
  updateEngineControlsUI();
  saveSessionState();
  if (announce) {
    const label = GRAPHICS_QUALITY_PRESETS[res.preset]?.label || 'Auto';
    showToast(
      `✨ Graphics: ${label} (${res.bypassHDR ? 'Fast Direct' : 'Filmic HDR'} · ${res.capacity}-slot LRU)`,
    );
  }
  return res;
}

export function toggleQualityAuto({ announce = true } = {}) {
  const isCurrentlyAuto = normalizeGraphicsQuality(state.graphicsQuality, 'auto') === 'auto';
  const nextPreset = isCurrentlyAuto
    ? (['lite', 'balanced', 'ultra'].includes(state.lastManualQuality) ? state.lastManualQuality : 'balanced')
    : 'auto';
  return applyGraphicsQualityPreset(nextPreset, { announce });
}

export function toggleTelemetryHud(forceVisible = null, { announce = true } = {}) {
  const target = forceVisible === null ? !state.telemetryVisible : Boolean(forceVisible);
  const next = setTelemetryHudVisible(target);
  updateEngineControlsUI();
  if (announce) {
    showToast(next ? '📊 Engine Telemetry HUD ON (H)' : '📊 Telemetry HUD hidden');
  }
  return next;
}

export function toggleVoiceReactions(e = null) {
  if (e) e.stopPropagation();
  audioEngine.unlockAndResume();
  state.voiceEnabled = !state.voiceEnabled;
  if (!state.voiceEnabled) audioEngine.stopVoice();
  updateVoiceControlsUI();
  saveSessionState();
  audioEngine.playClick(state.voiceEnabled ? 760 : 480);
  const charName = getActiveCharacterProfile()?.name || 'Alice';
  showToast(state.voiceEnabled ? `🔊 ${charName} voice reactions ON` : `🔇 ${charName} voice reactions muted`);
  if (state.voiceEnabled) {
    audioEngine.playEmotionVoice(state.expression, { force: true });
  }
  return state.voiceEnabled;
}

export function cycleRainMode() {
  markActiveInteraction();
  audioEngine.unlockAndResume();
  const order = ['auto', 'on', 'off'];
  const idx = order.indexOf(state.rainMode || 'auto');
  const next = order[(idx + 1) % order.length];
  setRainMode(next, { allowUnlock: true });
  audioEngine.playClick(next === 'off' ? 480 : 720);
  updateEngineControlsUI();
  saveSessionState();
  const msgs = {
    auto: '🌧️ Rain set to Auto (follows time of day)',
    on: '🌧️ Rain Audio & Overcast Weather ON',
    off: '☀️ Rain Audio & Window Rain OFF',
  };
  showToast(msgs[next]);
}

export function toggleHdrMode() {
  markActiveInteraction();
  const wantBypass = !state.bypassHDR;
  if (!wantBypass && state.lowRamMode) setLowRamMode(false);
  const { bypassHDR, hdrSupported } = setBypassHDR(wantBypass);
  state.graphicsQuality = bypassHDR ? 'lite' : 'ultra';
  audioEngine.playClick(bypassHDR ? 520 : 780);
  updateEngineControlsUI();
  saveSessionState();
  if (!hdrSupported && !wantBypass) {
    showToast('⚠️ GPU lacks WebGL2 HalfFloat HDR — staying in Fast Direct mode');
  } else {
    showToast(bypassHDR ? '⚡ Fast Direct rendering (HDR FBOs freed)' : '✨ Filmic HDR + Karis Bloom ON');
  }
}

export function toggleLowRamMode() {
  markActiveInteraction();
  const next = !state.lowRamMode;
  const res = setLowRamMode(next);
  state.graphicsQuality = next ? 'lite' : 'balanced';
  audioEngine.playClick(next ? 560 : 760);
  updateEngineControlsUI();
  saveSessionState();
  showToast(
    next
      ? `⚡ Low-RAM Mode ON (Direct render · ${res.capacity}-slot portrait LRU)`
      : `✨ Standard Mode ON (${res.capacity}-slot portrait LRU)`,
  );
}

export function toggleLamp() {
  markActiveInteraction();
  state.lampOn = !state.lampOn;
  state.userToggledLamp = true;
  audioEngine.playLampSwitch(state.lampOn);
  updateLampVisuals();
  updateAliceRelighting();
  showToast(state.lampOn ? '💡 Desk lamp ON' : '🌑 Desk lamp OFF');
  if (state.mode === 'evening') {
    const prof = getActiveCharacterProfile();
    if (!state.lampOn && !state.fairyOn) {
      applyRoomAffectiveEvent(state.affective, prof, 'lights_off_night');
      saveAffectiveState();
      const m = 'fear';
      selectExpression(m, { generateIfMissing: false, silent: true });
      showSpeechBubble("Whoa—pitch black! Don't sneak up on me in the dark!", m);
      if (state.voiceEnabled) audioEngine.playEmotionVoice(m);
    } else if (!state.lampOn) {
      const m = 'apprehension';
      selectExpression(m, { generateIfMissing: false, silent: true });
      showSpeechBubble("Ooh, dim mood lighting? A little spooky, haha.", m);
      if (state.voiceEnabled) audioEngine.playEmotionVoice(m);
    } else {
      selectExpression('serenity', { generateIfMissing: false, silent: true });
    }
  }
  saveSessionState();
}

export function toggleFairy() {
  markActiveInteraction();
  state.fairyOn = !state.fairyOn;
  state.userToggledFairy = true;
  audioEngine.playClick(state.fairyOn ? 880 : 520);
  updateFairyVisuals();
  updateAliceRelighting();
  showToast(state.fairyOn ? '✨ Fairy lights glowing' : 'Fairy lights dimmed');
  const prof = getActiveCharacterProfile();
  if (state.fairyOn) {
    applyRoomAffectiveEvent(state.affective, prof, 'fairy_lights_on');
    saveAffectiveState();
    const m = 'awe';
    selectExpression(m, { generateIfMissing: false, silent: true });
    showSpeechBubble("Aww, I love how cozy the room looks with the fairy lights twinkling!", m);
    if (state.voiceEnabled) audioEngine.playEmotionVoice(m);
  } else if (!state.lampOn && state.mode === 'evening') {
    applyRoomAffectiveEvent(state.affective, prof, 'lights_off_night');
    saveAffectiveState();
    const m = 'fear';
    selectExpression(m, { generateIfMissing: false, silent: true });
    showSpeechBubble("Hey, all the lights are out! Turning it into a horror movie?", m);
    if (state.voiceEnabled) audioEngine.playEmotionVoice(m);
  }
  saveSessionState();
}

export function triggerMugAction() {
  markActiveInteraction();
  audioEngine.playMugClink();
  puffExtraSteam();
  applyRoomAffectiveEvent(state.affective, getActiveCharacterProfile(), 'mug_tap');
  saveAffectiveState();
  const mood = 'cozy';
  selectExpression(mood, { generateIfMissing: false, silent: true });
  spawnEmotionParticles('sparkle', 4, new THREE.Vector3(0.49, 0.96, 0.34));
  showSpeechBubble("Warm jasmine honey tea! Take a cozy sip and drop your shoulders for a minute.", mood);
  if (state.voiceEnabled) audioEngine.playEmotionVoice(mood);
}

export function toggleAmbientAudio({ forcePlay = null, persist = true, silent = false } = {}) {
  markActiveInteraction();
  appHooks.disarmAutoMusic?.();
  audioEngine.unlockAndResume();
  const nextPlaying = forcePlay === null ? !state.audioPlaying : Boolean(forcePlay);
  state.audioPlaying = nextPlaying;
  state.musicEnabled = nextPlaying;

  if (nextPlaying) {
    audioEngine.setAtmosphere(state.mode);
    audioEngine.setRainMode(state.rainMode || 'auto');
    audioEngine.setLofiChannel(state.lofiChannel || 'auto');
    audioEngine.setVolumes({
      musicVolume: state.musicVolume,
      rainVolume: state.rainVolume,
      voiceVolume: state.voiceVolume,
      foleyVolume: state.foleyVolume,
    });
    audioEngine.setAffectiveState(state.affective);
    audioEngine.startAmbient();
    setRadioLightVisuals(true);
    spawnEmotionParticles('note', 5, new THREE.Vector3(-1.18, 1.35, -1.98));
    if (!silent) showToast('📻 Rhodes Lo-Fi Music playing');
  } else {
    audioEngine.stopAmbient();
    setRadioLightVisuals(false);
    if (!silent) showToast('🔇 Lo-Fi Music paused');
  }
  syncAudioMixerUI();
  if (persist) saveSessionState();
  return nextPlaying;
}

export function handleInteractableTap(id) {
  markActiveInteraction();
  if (id === 'alice') {
    const now = performance.now();
    if (now - state.aliceAnim.lastPokeTime < 2200) {
      state.aliceAnim.pokeCount++;
    } else {
      state.aliceAnim.pokeCount = 1;
    }
    state.aliceAnim.lastPokeTime = now;

    let mood;
    let line;
    if (state.aliceAnim.pokeCount >= 4) {
      applyRoomAffectiveEvent(state.affective, getActiveCharacterProfile(), 'poke_rapid');
      saveAffectiveState();
      mood = 'annoyance';
      line = "Hey! Stop poking me nonstop—I'm trying to look composed here! 😠";
    } else {
      const reactions = [
        ['joy', "Hehe, hi! You caught me in a super good mood today!"],
        ['surprise', "Whoa! You startled me—didn't expect a tap right there!"],
        ['love', "Aww, checking in on me? You're honestly the sweetest."],
        ['optimism', "Today's going to be a great one—I can feel it!"],
        ['admiration', "You've been working so hard lately, I really admire that."],
        ['anticipation', "Ooh, what are we doing next? Chatting or taking selfies?"],
        ['happy', "Hehe, hi! You're doing great today—ready for a cozy break?"],
      ];
      [mood, line] = reactions[Math.floor(Math.random() * reactions.length)];
    }
    selectExpression(mood, { generateIfMissing: false, silent: true });
    showSpeechBubble(line, mood);
    if (state.voiceEnabled) audioEngine.playEmotionVoice(mood);
    else audioEngine.playChime();
  } else if (id === 'lamp') {
    toggleLamp();
  } else if (id === 'fairy') {
    toggleFairy();
  } else if (id === 'mug') {
    triggerMugAction();
  } else if (id === 'laptop') {
    const res = resolveTwoTapPropAction(twoTapPropTracker, 'laptop', performance.now(), 5500);
    if (res.openModal) {
      armModalGhostClickGuard(450);
      audioEngine.playClick(760);
      hideSpeechBubble();
      openStudyPropPreviewModal('laptop');
      return;
    }
    audioEngine.playClick(700);
    const mood = 'thinking';
    selectExpression(mood, { generateIfMissing: false, silent: true });
    spawnEmotionParticles('sparkle', 4, new THREE.Vector3(-0.46, 0.96, 0.30));
    showSpeechBubble("Getting our study desk set up! Tap the laptop again for Study Desk preview.", mood, 6500);
    showToast('💻 Tap laptop again for Study Desk preview');
    if (state.voiceEnabled) audioEngine.playEmotionVoice(mood);
  } else if (id === 'notebook') {
    const res = resolveTwoTapPropAction(twoTapPropTracker, 'notebook', performance.now(), 5500);
    if (res.openModal) {
      armModalGhostClickGuard(450);
      audioEngine.playClick(740);
      hideSpeechBubble();
      openStudyPropPreviewModal('notebook');
      return;
    }
    audioEngine.playChime();
    const mood = 'warm';
    selectExpression(mood, { generateIfMissing: false, silent: true });
    spawnEmotionParticles('sparkle', 4, new THREE.Vector3(0.11, 0.95, 0.38));
    showSpeechBubble("Flipping through our study notes—tap the notebook again for Schedule & Study Log.", mood, 6500);
    showToast('📓 Tap notebook again for Schedule & Study Log');
    if (state.voiceEnabled) audioEngine.playEmotionVoice(mood);
  } else if (id === 'radio') {
    toggleAmbientAudio();
  } else if (id === 'time_calendar') {
    const now = new Date();
    updateWallClockHands(now);
    updateWallCalendarTexture(now);
    const res = resolveTwoTapPropAction(twoTapPropTracker, 'time_calendar', performance.now(), 5500);
    if (res.openModal) {
      armModalGhostClickGuard(450);
      audioEngine.playClick(740);
      hideSpeechBubble();
      openScheduleModal(getCurrentScheduleSlot(now).tab);
      return;
    }
    const item = getScheduleItemForDate(now);
    const hrs = now.getHours();
    const mood = mapExprForMode(hrs >= 23 || hrs < 5 ? 'cozy' : (item.expr || 'happy'));
    selectExpression(mood, { generateIfMissing: false, silent: true });
    spawnEmotionParticles('sparkle', 5, new THREE.Vector3(-0.13, 1.98, -2.48));
    showSpeechBubble(buildTimeAndDateSpeechLine(now), mood, 9000);
    if (state.voiceEnabled) audioEngine.playEmotionVoice(mood);
    else audioEngine.playClockChime();
  }
}

export function applyAtmosphereMode(mode, options = false) {
  markActiveInteraction();
  const opts = typeof options === 'boolean' ? { silent: options, resetLights: false } : (options || {});
  const silent = Boolean(opts.silent);
  const resetLights = Boolean(opts.resetLights);

  state.mode = mode;
  const modeIcon = document.getElementById('top-mode-icon');
  const topSub = document.getElementById('top-subtitle');
  if (modeIcon) modeIcon.textContent = MODE_META[mode].icon;
  if (topSub) topSub.textContent = MODE_META[mode].shortSub;
  appHooks.updateChatStatusUI?.();

  document.querySelectorAll('.mode-btn').forEach((b) => {
    const active = b.dataset.mode === mode;
    b.classList.toggle('active', active);
    b.classList.toggle('text-amber-100/80', !active);
  });

  const { defaultLamp, defaultFairy } = applySceneAtmosphereLighting(mode, { allowAudioUnlock: !silent });

  if (resetLights || !state.userToggledLamp) state.lampOn = defaultLamp;
  if (resetLights || !state.userToggledFairy) state.fairyOn = defaultFairy;

  updateLampVisuals();
  updateFairyVisuals();
  updateAliceRelighting();

  if (!silent) {
    const mood = mapExprForMode(mode === 'morning' ? 'happy' : 'warm');
    if (state.voiceEnabled) audioEngine.playEmotionVoice(mood);
    else audioEngine.playChime();
    triggerAliceBounce();
    showSpeechBubble(MODE_META[mode].greeting, mood);
    saveSessionState();
  }
}

export function setActiveSheet(sheetName) {
  markActiveInteraction();
  const next = state.activeSheet === sheetName ? null : sheetName;
  state.activeSheet = next;
  state.uiCooldownUntil = performance.now() + 350;

  ['chat', 'face', 'room'].forEach((k) => {
    document.getElementById(`sheet-${k}`)?.classList.toggle('open', next === k);
  });
  syncLayoutOrientationClass();

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    const isOpen = btn.dataset.nav === next;
    btn.classList.toggle('active', isOpen);
    if (btn.hasAttribute('aria-expanded')) btn.setAttribute('aria-expanded', String(isOpen));
  });

  document.getElementById('quick-expr-strip')?.classList.toggle('strip-hidden', Boolean(next));

  if (next === 'chat') {
    hideSpeechBubble();
    appHooks.applyChatExpandedUI?.();
    appHooks.autoResizeChatInput?.();
  } else {
    document.body?.classList?.remove('kb-open');
    if (next === 'face') {
      renderPlutchikWheelSVG();
      updateVoiceControlsUI();
      renderVoiceStudioUI();
      appHooks.applySheetLayoutUI?.('face');
    } else if (next === 'room') {
      updateEngineControlsUI();
      syncAudioMixerUI();
      appHooks.applySheetLayoutUI?.('room');
    }
  }

  if (state.cameraPreset !== 'selfie') {
    transitionCamera(state.cameraPreset, false);
  }
}

export function enterSelfieMode() {
  markActiveInteraction();
  if (state.cameraPreset !== 'selfie') state.preSelfieCameraPreset = state.cameraPreset;
  setActiveSheet(null);
  hideSpeechBubble();
  transitionCamera('selfie', false);
  audioEngine.playChime();

  document.getElementById('selfie-overlay')?.classList.add('visible');
  document.getElementById('quick-expr-strip')?.classList.add('strip-hidden');
  ['top-hud', 'bottom-nav'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.style.opacity = '0';
      el.style.visibility = 'hidden';
    }
  });

  selectExpression(mapExprForMode('happy'), { generateIfMissing: false, silent: true });
  renderAllExpressionUIs();
}

export function exitSelfieMode() {
  markActiveInteraction();
  document.getElementById('selfie-overlay')?.classList.remove('visible');
  document.getElementById('quick-expr-strip')?.classList.remove('strip-hidden');
  ['top-hud', 'bottom-nav'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.style.opacity = '1';
      el.style.visibility = 'visible';
    }
  });
  transitionCamera(state.preSelfieCameraPreset || 'desk', false);
}

export function capture916Selfie() {
  mountSecondaryModals();
  audioEngine.playShutter();
  const flash = document.getElementById('shutter-flash');
  if (flash) {
    flash.style.opacity = '0.92';
    setTimeout(() => { flash.style.opacity = '0'; }, 85);
  }

  const pngUrl = capture916SelfieDataUrl();
  if (!pngUrl) return;
  const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const prevImg = document.getElementById('selfie-preview-img');
  if (prevImg) prevImg.src = pngUrl;
  const dl = document.getElementById('btn-download-selfie');
  if (dl) {
    dl.href = pngUrl;
    dl.download = `alice-selfie-9x16-${state.expression}-${ts}.png`;
  }
  const statusEl = document.getElementById('selfie-save-status');
  if (statusEl) {
    statusEl.textContent = '';
    statusEl.classList.add('hidden');
  }

  const modal = document.getElementById('selfie-preview-modal');
  modal?.classList.remove('hidden');
  modal?.classList.add('flex');
}

// =========================================================================
// UNIFIED 3-CATEGORY SETTINGS HUB (Audio & GFX | AI & API | Memory & Data)
// =========================================================================
export function setSettingsTab(tab = 'av') {
  const validTabs = ['av', 'ai', 'memory'];
  const nextTab = validTabs.includes(tab) ? tab : 'av';
  state.settingsTab = nextTab;

  document.querySelectorAll('.settings-tab-btn').forEach((btn) => {
    const active = btn.dataset.settingsTab === nextTab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  validTabs.forEach((t) => {
    const panel = document.getElementById(`settings-panel-${t}`);
    if (panel) panel.classList.toggle('hidden', t !== nextTab);
  });

  if (nextTab === 'ai') appHooks.renderAiSettingsModal?.();
  else if (nextTab === 'av') {
    syncAudioMixerUI();
    updateEngineControlsUI();
  } else if (nextTab === 'memory') {
    appHooks.renderMemoryManagerModal?.();
  }
}

export function openSettingsModal(tab = state.settingsTab || 'av', { guardMs = 450 } = {}) {
  mountSecondaryModals();
  armModalGhostClickGuard(guardMs);
  const modal = document.getElementById('settings-modal');
  if (!modal) return;
  appHooks.prepareAiSettingsDraft?.();
  setSettingsTab(tab);
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

export function closeSettingsModal() {
  state.uiCooldownUntil = performance.now() + 350;
  const modal = document.getElementById('settings-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

// Live Clock, 3D Wall Calendar & Weekly Schedule Modal
export function updateClockUI(now = new Date()) {
  const fmt = formatClockDisplay(now);
  updateWallClockHands(now);
  updateWallCalendarTexture(now);

  const roomStatus = document.getElementById('room-schedule-status');
  if (roomStatus) {
    roomStatus.textContent = state.autoSchedule ? `Auto · ${fmt.compact}` : `Manual · ${fmt.compact}`;
    roomStatus.className = state.autoSchedule
      ? 'text-xs font-mono text-emerald-200 shrink-0'
      : 'text-xs font-mono text-amber-200/75 shrink-0';
  }

  const schedMeta = document.getElementById('schedule-clock-meta');
  if (schedMeta) schedMeta.textContent = `🕒 ${fmt.dateText} • ${fmt.time12}`;

  const toggleBtn = document.getElementById('btn-toggle-autoschedule');
  const toggleTrack = document.getElementById('autoschedule-toggle-track');
  if (toggleBtn) toggleBtn.setAttribute('aria-checked', String(state.autoSchedule));
  if (toggleTrack) toggleTrack.classList.toggle('on', state.autoSchedule);
}

export function applyScheduleItem(item, { announce = false, resetLights = false } = {}) {
  if (!item) return;
  const isAlice = getActiveCharacterId() === 'alice';
  if (isAlice) {
    state.outfit = item.outfit;
    updateOutfitUI(item.outfit);
  }
  applyAtmosphereMode(item.mode, { silent: true, resetLights });
  selectExpression(mapExprForMode(item.expr), { generateIfMissing: false, silent: true });
  updateClockUI();
  saveSessionState();
  if (announce) {
    const activeKey = isAlice ? item.outfit : state.outfit;
    const outfitLabel = resolveOutfitMeta(getActiveCharacterProfile(), activeKey)?.short || activeKey;
    showToast(`🕒 ${item.day} — ${outfitLabel}`);
  }
}

export function syncAutoSchedule(now = new Date(), { force = false, announce = false } = {}) {
  const item = getScheduleItemForDate(now);
  updateClockUI(now);
  if (!force && !state.autoSchedule) return { applied: false, item };
  if (!force && state.lastAutoSlotId === item.slotId) return { applied: false, item };
  state.lastAutoSlotId = item.slotId;
  applyScheduleItem(item, { announce, resetLights: force });
  return { applied: true, item };
}

export function openScheduleModal(tab = getCurrentScheduleSlot().tab, { guardMs = 450 } = {}) {
  mountSecondaryModals();
  armModalGhostClickGuard(guardMs);
  updateClockUI();
  const modal = document.getElementById('schedule-modal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  renderScheduleTab(tab);
}

export function closeScheduleModal() {
  state.uiCooldownUntil = performance.now() + 350;
  const modal = document.getElementById('schedule-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

export function renderScheduleTab(tab) {
  const nowSlot = getCurrentScheduleSlot();
  updateClockUI();
  document.querySelectorAll('.sched-tab').forEach((b) => {
    const active = b.dataset.schedTab === tab;
    b.classList.toggle('active', active);
    b.classList.toggle('text-amber-100/75', !active);
    b.setAttribute('aria-selected', String(active));
  });
  const wrap = document.getElementById('schedule-content');
  if (!wrap) return;
  wrap.innerHTML = '';
  (SCHEDULE_DATA[tab] || []).forEach((item) => {
    const isCurrent = nowSlot.tab === tab && nowSlot.dayIdx === item.dayIdx;
    const displayDay = isCurrent ? `${item.day} (Now)` : item.day;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tap-btn w-full text-left p-3 rounded-2xl border flex items-center justify-between gap-2.5 ${
      isCurrent ? 'bg-rose-500/20 border-rose-300/45' : 'bg-white/[0.04] border-white/10'
    }`;
    btn.innerHTML = `
      <div>
        <div class="font-semibold text-amber-50">${displayDay}</div>
        <div class="text-xs text-rose-200/85 font-medium mt-0.5">${item.vibe}</div>
        <p class="text-xs text-amber-100/70 mt-1 leading-snug">${item.desc}</p>
      </div>
      <span class="shrink-0 text-xs px-2.5 py-1 rounded-xl bg-white/10 text-amber-50">Apply</span>
    `;
    btn.addEventListener('click', (e) => {
      if (isModalGhostClickBlocked()) {
        e?.preventDefault?.();
        e?.stopPropagation?.();
        return;
      }
      state.lastAutoSlotId = getScheduleItemForDate().slotId;
      applyScheduleItem(item, { announce: false, resetLights: false });
      closeScheduleModal();
      showToast(`✨ Applied ${item.day}`);
    });
    wrap.appendChild(btn);
  });
}

export function openStudyPropPreviewModal(propId = 'laptop', { guardMs = 450 } = {}) {
  mountSecondaryModals();
  armModalGhostClickGuard(guardMs);
  const modal = document.getElementById('study-prop-modal');
  const titleEl = document.getElementById('study-prop-title');
  const subEl = document.getElementById('study-prop-subtitle');
  const bodyEl = document.getElementById('study-prop-body');
  if (!modal || !bodyEl) return;

  const isNotebook = propId === 'notebook';
  const prof = getActiveCharacterProfile();
  const name = prof?.name || 'Alice';
  const now = new Date();
  const fmt = formatClockDisplay(now);
  const item = getScheduleItemForDate(now);

  if (titleEl) titleEl.textContent = isNotebook ? '📓 Schedule & Study Log' : '💻 Study Desk Preview';
  if (subEl) {
    subEl.textContent = isNotebook
      ? `${fmt.dateText} • ${fmt.time12}`
      : `Focus companion hook for ${name}`;
  }

  bodyEl.innerHTML = isNotebook
    ? `
      <div class="rounded-2xl border border-amber-300/25 bg-white/[0.04] p-3 space-y-1.5">
        <div class="font-semibold text-amber-50">Current Study Slot: ${item.day}</div>
        <div class="text-rose-200/90 font-medium">${item.vibe}</div>
        <p class="text-amber-100/75 leading-snug">${item.desc}</p>
      </div>
      <div class="rounded-2xl border border-white/10 bg-black/20 p-3 space-y-1">
        <div class="font-semibold text-amber-50">Saved Memories &amp; Study Notes</div>
        <div class="text-amber-100/70">${state.memories.length} saved long-term memories for ${name}. Full VAD Mood Log &amp; Check-Ins arrive in Milestone 6.</div>
      </div>
      <div class="grid grid-cols-2 gap-2 pt-1">
        <button id="btn-prop-open-schedule" type="button" class="tap-btn py-2 px-3 rounded-xl bg-rose-500/30 border border-rose-300/45 font-semibold text-white">📓 Weekly Schedule</button>
        <button id="btn-prop-open-memory" type="button" class="tap-btn py-2 px-3 rounded-xl bg-white/[0.08] border border-white/15 font-semibold text-amber-50">🧠 Memory &amp; Notes</button>
      </div>
    `
    : `
      <div class="rounded-2xl border border-rose-300/25 bg-rose-500/[0.06] p-3 space-y-1.5">
        <div class="font-semibold text-amber-50">🍅 Pomodoro &amp; Study Notes (Milestone 6 Ready)</div>
        <p class="text-amber-100/80 leading-snug">Double-tapping the 3D laptop is wired as your quick Study Desk launcher for offline Pomodoro sprints, break reminders, and live desk notes with ${name}.</p>
      </div>
      <div class="grid grid-cols-2 gap-2 pt-1">
        <button id="btn-prop-start-study-chat" type="button" class="tap-btn py-2 px-3 rounded-xl bg-rose-500/30 border border-rose-300/45 font-semibold text-white">💬 Study in Chat</button>
        <button id="btn-prop-open-schedule" type="button" class="tap-btn py-2 px-3 rounded-xl bg-white/[0.08] border border-white/15 font-semibold text-amber-50">📓 Weekly Schedule</button>
      </div>
    `;

  bodyEl.querySelector('#btn-prop-open-schedule')?.addEventListener('click', (e) => {
    if (isModalGhostClickBlocked()) {
      e.preventDefault();
      return;
    }
    closeStudyPropPreviewModal();
    openScheduleModal(getCurrentScheduleSlot().tab);
  });
  bodyEl.querySelector('#btn-prop-open-memory')?.addEventListener('click', (e) => {
    if (isModalGhostClickBlocked()) {
      e.preventDefault();
      return;
    }
    closeStudyPropPreviewModal();
    openSettingsModal('memory');
  });
  bodyEl.querySelector('#btn-prop-start-study-chat')?.addEventListener('click', (e) => {
    if (isModalGhostClickBlocked()) {
      e.preventDefault();
      return;
    }
    closeStudyPropPreviewModal();
    if (state.activeSheet !== 'chat') setActiveSheet('chat');
    document.getElementById('chat-input')?.focus?.();
  });

  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

export function closeStudyPropPreviewModal() {
  state.uiCooldownUntil = performance.now() + 350;
  const modal = document.getElementById('study-prop-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}


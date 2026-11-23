import * as THREE from 'three';
import {
  EXPRESSIONS,
  PLUTCHIK_PETALS,
  PLUTCHIK_EXPRESSIONS,
  ALL_EXPRESSIONS,
  EXPRESSION_MAP,
  OUTFIT_META,
  MODE_META,
  SCHEDULE_DATA,
  getCurrentScheduleSlot,
  getScheduleItemForDate,
  formatClockDisplay,
  buildTimeAndDateSpeechLine,
  escapeHtmlText,
  formatChatRichText,
} from '../character/aliceCatalog.js';
import {
  state,
  appHooks,
  markActiveInteraction,
  getActiveCharacterId,
  getActiveCharacterProfile,
  isCustomCharacterActive,
  listCharacterProfiles,
  saveSessionState,
  saveAffectiveState,
  expressionCache,
  getCacheKey,
  getActiveExpressionList,
  mapExprForMode,
  isSideBySideLandscape,
  isCompactLandscape,
  getLandscapeSheetWidthPx,
} from '../character/statePersistence.js';
import { applyRoomAffectiveEvent } from '../affective/affectiveEngine.js';
import {
  getPrebuiltPortraitUrl,
  hasPrebuiltRedPortrait,
} from '../character/portraitPipeline.js';
import {
  generateExpressionPortrait,
  selectExpression,
  switchActiveCharacterAndHydrate,
} from '../character/portraitController.js';
import {
  audioEngine,
  PREBUILT_VOICE_CLIPS,
  ALL_VOICE_SLOTS,
  customVoiceClips,
  resolveVoiceSlot,
  deleteCustomVoiceClipFromDB,
  invalidateVoiceBufferForKey,
} from '../audio/voiceAndLofiAudio.js';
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
  capture916SelfieDataUrl,
} from '../scene/studyRoomV2.js';

let lastTimeStationTapMs = 0;

export function updateEngineControlsUI() {
  const rainBtn = document.getElementById('room-toggle-rain');
  const rainLbl = document.getElementById('room-rain-state');
  const rainMode = state.rainMode || 'auto';
  if (rainBtn) {
    rainBtn.classList.toggle('active', rainMode !== 'off');
    rainBtn.classList.toggle('bg-white/[0.04]', rainMode === 'off');
    rainBtn.setAttribute('aria-pressed', String(rainMode !== 'off'));
  }
  if (rainLbl) rainLbl.textContent = rainMode.toUpperCase();

  const hdrOn = !state.bypassHDR;
  const hdrBtn = document.getElementById('room-toggle-hdr');
  const hdrLbl = document.getElementById('room-hdr-state');
  if (hdrBtn) {
    hdrBtn.classList.toggle('active', hdrOn);
    hdrBtn.classList.toggle('bg-white/[0.04]', !hdrOn);
    hdrBtn.setAttribute('aria-pressed', String(hdrOn));
  }
  if (hdrLbl) hdrLbl.textContent = hdrOn ? 'ON' : 'DIRECT';

  const lowRam = Boolean(state.lowRamMode);
  const lrBtn = document.getElementById('room-toggle-lowram');
  const lrLbl = document.getElementById('room-lowram-state');
  if (lrBtn) {
    lrBtn.classList.toggle('active', lowRam);
    lrBtn.classList.toggle('bg-white/[0.04]', !lowRam);
    lrBtn.setAttribute('aria-pressed', String(lowRam));
  }
  if (lrLbl) lrLbl.textContent = lowRam ? 'ON' : 'OFF';
}

export function cycleRainMode() {
  markActiveInteraction();
  // Unlock AudioContext synchronously on user tap so Rain audio starts immediately even when Music is OFF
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
  if (!wantBypass && state.lowRamMode) {
    setLowRamMode(false);
  }
  const { bypassHDR, hdrSupported } = setBypassHDR(wantBypass);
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
  audioEngine.playClick(next ? 560 : 760);
  updateEngineControlsUI();
  saveSessionState();
  showToast(
    next
      ? `⚡ Low-RAM Mode ON (Direct render · ${res.capacity}-slot portrait LRU)`
      : `✨ Standard Mode ON (${res.capacity}-slot portrait LRU)`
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
      const m = 'serenity';
      selectExpression(m, { generateIfMissing: false, silent: true });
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
  const mood = 'cozy'; // Signature Desk Pose: Tea Mug
  selectExpression(mood, { generateIfMissing: false, silent: true });
  spawnEmotionParticles('sparkle', 4, new THREE.Vector3(0.49, 0.96, 0.34));
  showSpeechBubble("Warm jasmine honey tea! Take a cozy sip and drop your shoulders for a minute.", mood);
  if (state.voiceEnabled) audioEngine.playEmotionVoice(mood);
}

export function toggleAmbientAudio() {
  markActiveInteraction();
  // Must unlock AudioContext synchronously inside user click/tap
  audioEngine.unlockAndResume();
  state.audioPlaying = !state.audioPlaying;

  const topBtn = document.getElementById('btn-top-audio');
  const roomBtn = document.getElementById('room-toggle-radio');
  const roomState = document.getElementById('room-radio-state');

  topBtn.setAttribute('aria-pressed', String(state.audioPlaying));
  roomBtn.setAttribute('aria-pressed', String(state.audioPlaying));

  if (state.audioPlaying) {
    audioEngine.setAtmosphere(state.mode);
    audioEngine.setRainMode(state.rainMode || 'auto');
    audioEngine.setAffectiveState(state.affective);
    audioEngine.startAmbient();
    topBtn.classList.remove('eq-paused');
    topBtn.classList.add('active');
    roomBtn.classList.add('active');
    roomState.textContent = 'PLAY';
    setRadioLightVisuals(true);
    spawnEmotionParticles('note', 5, new THREE.Vector3(-1.18, 1.35, -1.98));
    showToast('📻 Rhodes Lo-Fi Music playing');
  } else {
    audioEngine.stopAmbient();
    topBtn.classList.add('eq-paused');
    topBtn.classList.remove('active');
    roomBtn.classList.remove('active');
    roomState.textContent = 'OFF';
    setRadioLightVisuals(false);
    showToast('🔇 Lo-Fi Music paused');
  }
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

    let mood, line;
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
    if (state.voiceEnabled) {
      audioEngine.playEmotionVoice(mood);
    } else {
      audioEngine.playChime();
    }
  } else if (id === 'lamp') {
    toggleLamp();
  } else if (id === 'fairy') {
    toggleFairy();
  } else if (id === 'mug') {
    triggerMugAction();
  } else if (id === 'laptop' || id === 'notebook') {
    audioEngine.playClick(700);
    const mood = 'thinking'; // Signature Desk Pose: Study Focus
    selectExpression(mood, { generateIfMissing: false, silent: true });
    spawnEmotionParticles('sparkle', 4, new THREE.Vector3(0.0, 0.96, 0.34));
    showSpeechBubble("Just wrapping up study notes! Open Room → Weekly Schedule anytime if you want to switch days.", mood);
    if (state.voiceEnabled) audioEngine.playEmotionVoice(mood);
  } else if (id === 'radio') {
    toggleAmbientAudio();
  } else if (id === 'time_calendar') {
    const now = new Date();
    updateWallClockHands(now);
    updateWallCalendarTexture(now);
    const nowMs = performance.now();
    if (nowMs - lastTimeStationTapMs < 5500) {
      lastTimeStationTapMs = 0;
      audioEngine.playClick(740);
      hideSpeechBubble();
      openScheduleModal(getCurrentScheduleSlot(now).tab);
      return;
    }
    lastTimeStationTapMs = nowMs;
    const item = getScheduleItemForDate(now);
    const hrs = now.getHours();
    const mood = mapExprForMode(hrs >= 23 || hrs < 5 ? 'cozy' : (item.expr || 'happy'));
    selectExpression(mood, { generateIfMissing: false, silent: true });
    spawnEmotionParticles('sparkle', 5, new THREE.Vector3(-0.33, 1.98, -2.48));
    showSpeechBubble(buildTimeAndDateSpeechLine(now), mood, 9000);
    if (state.voiceEnabled) {
      audioEngine.playEmotionVoice(mood);
    } else {
      audioEngine.playClockChime();
    }
  }
}

export function applyAtmosphereMode(mode, options = false) {
  markActiveInteraction();
  const opts = typeof options === 'boolean' ? { silent: options, resetLights: false } : (options || {});
  const silent = Boolean(opts.silent);
  const resetLights = Boolean(opts.resetLights);

  state.mode = mode;
  document.getElementById('top-mode-icon').textContent = MODE_META[mode].icon;
  document.getElementById('top-subtitle').textContent = MODE_META[mode].shortSub;
  appHooks.updateChatStatusUI?.();

  document.querySelectorAll('.mode-btn').forEach((b) => {
    const active = b.dataset.mode === mode;
    b.classList.toggle('active', active);
    b.classList.toggle('text-amber-100/80', !active);
  });

  const { defaultLamp, defaultFairy } = applySceneAtmosphereLighting(mode, { allowAudioUnlock: !silent });

  // Preserve user's explicit lamp & fairy light toggles when switching atmosphere modes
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

// Bottom Sheet Controller + Dynamic Framing Shift!
export function setActiveSheet(sheetName) {
  markActiveInteraction();
  const next = (state.activeSheet === sheetName) ? null : sheetName;
  state.activeSheet = next;
  state.uiCooldownUntil = performance.now() + 350;

  ['chat', 'face', 'room'].forEach((k) => {
    document.getElementById(`sheet-${k}`).classList.toggle('open', next === k);
  });
  syncLayoutOrientationClass();

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    const nav = btn.dataset.nav;
    const isOpen = nav === next;
    btn.classList.toggle('active', isOpen);
    if (btn.hasAttribute('aria-expanded')) {
      btn.setAttribute('aria-expanded', String(isOpen));
    }
  });

  // Completely disable quick expression strip & its children when any sheet is open
  const strip = document.getElementById('quick-expr-strip');
  strip.classList.toggle('strip-hidden', Boolean(next));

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
    }
  }

  // Smoothly shift camera framing (upper half in portrait, left half in mobile landscape)!
  if (state.cameraPreset !== 'selfie') {
    transitionCamera(state.cameraPreset, false);
  }
}

export function enterSelfieMode() {
  markActiveInteraction();
  if (state.cameraPreset !== 'selfie') {
    state.preSelfieCameraPreset = state.cameraPreset;
  }
  setActiveSheet(null);
  hideSpeechBubble();
  transitionCamera('selfie', false);
  audioEngine.playChime();

  document.getElementById('selfie-overlay').classList.add('visible');
  document.getElementById('quick-expr-strip').classList.add('strip-hidden');
  ['top-hud', 'bottom-nav'].forEach((id) => {
    const el = document.getElementById(id);
    el.style.opacity = '0';
    el.style.visibility = 'hidden';
  });

  selectExpression(mapExprForMode('happy'), { generateIfMissing: false, silent: true });
  renderAllExpressionUIs();
}

export function exitSelfieMode() {
  markActiveInteraction();
  document.getElementById('selfie-overlay').classList.remove('visible');
  document.getElementById('quick-expr-strip').classList.remove('strip-hidden');
  ['top-hud', 'bottom-nav'].forEach((id) => {
    const el = document.getElementById(id);
    el.style.opacity = '1';
    el.style.visibility = 'visible';
  });
  transitionCamera(state.preSelfieCameraPreset || 'desk', false);
}

export function capture916Selfie() {
  audioEngine.playShutter();
  const flash = document.getElementById('shutter-flash');
  flash.style.opacity = '0.92';
  setTimeout(() => { flash.style.opacity = '0'; }, 85);

  const pngUrl = capture916SelfieDataUrl();
  if (!pngUrl) return;
  const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  document.getElementById('selfie-preview-img').src = pngUrl;
  const dl = document.getElementById('btn-download-selfie');
  dl.href = pngUrl;
  dl.download = `alice-selfie-9x16-${state.expression}-${ts}.png`;

  const modal = document.getElementById('selfie-preview-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

// =========================================================================
// 11. UI RENDERERS (QUICK PILLS, FACE STUDIO, CHAT, SCHEDULE, OVERLAYS)
// =========================================================================
export function setPortraitLoading(isLoading, label = 'Painting Alice...') {
  const el = document.getElementById('portrait-loader');
  document.getElementById('portrait-loader-label').textContent = label;
  el.style.opacity = isLoading ? '1' : '0';
}

export function updateMoodBadgeUI(exprKey) {
  const info = EXPRESSION_MAP[exprKey] || EXPRESSION_MAP.warm;
  document.getElementById('speech-mood-badge').textContent = `${info.emoji} ${info.label}`;
}

export function renderPlutchikWheelSVG() {
  const svg = document.getElementById('plutchik-svg');
  if (!svg) return;

  const cx = 180, cy = 180;
  const degToRad = (d) => (d * Math.PI) / 180;
  const pt = (r, deg) => [cx + r * Math.cos(degToRad(deg)), cy + r * Math.sin(degToRad(deg))];

  // Build annular sector path for each intensity ring
  function sectorPath(rIn, rOut, aStart, aEnd) {
    const [x1, y1] = pt(rIn, aStart);
    const [x2, y2] = pt(rOut, aStart);
    const [x3, y3] = pt(rOut, aEnd);
    const [x4, y4] = pt(rIn, aEnd);
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} A ${rOut} ${rOut} 0 0 1 ${x3.toFixed(1)} ${y3.toFixed(1)} L ${x4.toFixed(1)} ${y4.toFixed(1)} A ${rIn} ${rIn} 0 0 0 ${x1.toFixed(1)} ${y1.toFixed(1)} Z`;
  }

  // Build pointed outer tip path for mild intensity
  function tipPath(rIn, rMid, rTip, aStart, aMid, aEnd) {
    const [x1, y1] = pt(rIn, aStart);
    const [x2, y2] = pt(rMid, aStart);
    const [xt, yt] = pt(rTip, aMid);
    const [x3, y3] = pt(rMid, aEnd);
    const [x4, y4] = pt(rIn, aEnd);
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} Q ${x2.toFixed(1)} ${y2.toFixed(1)} ${xt.toFixed(1)} ${yt.toFixed(1)} Q ${x3.toFixed(1)} ${y3.toFixed(1)} ${x3.toFixed(1)} ${y3.toFixed(1)} L ${x4.toFixed(1)} ${y4.toFixed(1)} A ${rIn} ${rIn} 0 0 0 ${x1.toFixed(1)} ${y1.toFixed(1)} Z`;
  }

  let out = `<circle cx="${cx}" cy="${cy}" r="144" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.14)" stroke-width="1" />`;

  // 8 Dyad chips placed in the outer gray ring between adjacent petals
  PLUTCHIK_EXPRESSIONS.filter((e) => e.tier === 'dyad').forEach((dyad) => {
    const [dx, dy] = pt(124, dyad.angle);
    const selected = state.expression === dyad.key;
    const cKey = getCacheKey(state.outfit, dyad.key);
    const cached = expressionCache.has(cKey) || Boolean(expressionCache.hasGenerated?.(cKey)) || hasPrebuiltRedPortrait(state.outfit, dyad.key);
    const pillW = Math.max(48, dyad.label.length * 5.2 + 10);
    out += `
      <g class="plutchik-dyad-btn" data-wheel-expr="${dyad.key}" role="button" tabindex="0" aria-pressed="${selected}" aria-label="${dyad.label} (${dyad.combo})">
        <rect x="${(dx - pillW / 2).toFixed(1)}" y="${(dy - 9).toFixed(1)}" width="${pillW.toFixed(1)}" height="18" rx="9"
          fill="${selected ? '#e84e68' : 'rgba(20,16,24,0.82)'}"
          stroke="${selected ? '#ffffff' : cached ? '#6ee7b7' : 'rgba(255,232,214,0.28)'}"
          stroke-width="${selected ? 1.8 : 1}" />
        <text x="${dx.toFixed(1)}" y="${(dy + 3).toFixed(1)}" text-anchor="middle" font-size="8" font-weight="${selected ? '700' : '600'}" fill="${selected ? '#ffffff' : '#f7ece4'}">${dyad.label}</text>
      </g>`;
  });

  // 8 Petals × 3 intensity rings (intense inner, primary middle, mild pointed outer)
  PLUTCHIK_PETALS.forEach((petal) => {
    const a0 = petal.angle - 19;
    const a1 = petal.angle + 19;
    const tiers = [
      { tier: 'intense', rIn: 8, rOut: 62, rText: 41, fontSize: 7.8 },
      { tier: 'primary', rIn: 63, rOut: 108, rText: 86, fontSize: 8.5 },
      { tier: 'mild', rIn: 109, rOut: 146, rTip: 170, rText: 132, fontSize: 7.7 },
    ];

    tiers.forEach((tInfo) => {
      const expr = PLUTCHIK_EXPRESSIONS.find((e) => e.petal === petal.id && e.tier === tInfo.tier);
      if (!expr) return;
      const selected = state.expression === expr.key;
      const cKey = getCacheKey(state.outfit, expr.key);
      const cached = expressionCache.has(cKey) || Boolean(expressionCache.hasGenerated?.(cKey)) || hasPrebuiltRedPortrait(state.outfit, expr.key);
      const d = tInfo.tier === 'mild'
        ? tipPath(tInfo.rIn, tInfo.rOut, tInfo.rTip, a0 + 2, petal.angle, a1 - 2)
        : sectorPath(tInfo.rIn, tInfo.rOut, a0, a1);
      const [tx, ty] = pt(tInfo.rText, petal.angle);
      const darkText = !(tInfo.tier === 'intense' && ['sadness', 'disgust', 'anger', 'fear', 'surprise'].includes(petal.id));
      out += `
        <g data-wheel-expr="${expr.key}" role="button" tabindex="0" aria-pressed="${selected}" aria-label="${expr.label} (${petal.name}, ${tInfo.tier})">
          <path d="${d}" fill="${expr.color}" fill-opacity="${selected ? 1 : 0.9}"
            stroke="${cached && !selected ? '#6ee7b7' : 'rgba(20,16,24,0.75)'}"
            stroke-width="${cached && !selected ? 1.7 : 1.1}"
            class="plutchik-seg ${selected ? 'selected' : ''}" />
          <text x="${tx.toFixed(1)}" y="${(ty + 2.5).toFixed(1)}" text-anchor="middle"
            font-size="${tInfo.fontSize}" font-weight="${selected ? '700' : '600'}"
            fill="${darkText ? '#17121b' : '#ffffff'}" pointer-events="none">${expr.label}</text>
        </g>`;
    });
  });

  svg.innerHTML = out;
  svg.querySelectorAll('[data-wheel-expr]').forEach((node) => {
    const activate = () => selectExpression(node.dataset.wheelExpr, { generateIfMissing: false });
    node.addEventListener('click', activate);
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activate();
      }
    });
  });

  // Update active emotion header readout
  const activeMeta = EXPRESSION_MAP[state.expression] || PLUTCHIK_EXPRESSIONS[0];
  const dot = document.getElementById('plutchik-active-dot');
  const nameEl = document.getElementById('plutchik-active-name');
  const metaEl = document.getElementById('plutchik-active-meta');
  if (dot) dot.style.background = activeMeta.color || '#f47284';
  if (nameEl) nameEl.textContent = `${activeMeta.emoji} ${activeMeta.label}`;
  if (metaEl) {
    if (activeMeta.tier === 'dyad') {
      metaEl.textContent = `Dyad • ${activeMeta.combo}`;
    } else if (activeMeta.petal) {
      const pName = activeMeta.petal.charAt(0).toUpperCase() + activeMeta.petal.slice(1);
      const tName = activeMeta.tier.charAt(0).toUpperCase() + activeMeta.tier.slice(1);
      metaEl.textContent = `${pName} Petal • ${tName} Intensity`;
    } else {
      metaEl.textContent = 'Signature Desk Pose';
    }
  }
}

export function updateExpandedModeUI() {
  const title = document.getElementById('pack-section-title');
  const grid = document.getElementById('studio-expr-grid');

  if (title) title.textContent = '3. All 37 Expressions';
  if (grid) {
    grid.className = state.wheelFilter === 'signature' ? 'grid grid-cols-5 gap-1.5' : 'grid grid-cols-4 gap-1.5';
  }

  document.querySelectorAll('.wheel-filter-btn').forEach((b) => {
    const active = b.dataset.wheelFilter === state.wheelFilter;
    b.classList.toggle('active', active);
    b.classList.toggle('text-amber-100/75', !active);
  });
}

export function updateExpressionSelectionUI() {
  const activeKey = state.expression;
  document.querySelectorAll('#quick-expr-scroll [data-expr-pill]').forEach((el) => {
    const on = el.dataset.exprPill === activeKey;
    el.setAttribute('aria-pressed', String(on));
    el.classList.toggle('bg-rose-500/35', on);
    el.classList.toggle('border-rose-300/70', on);
    el.classList.toggle('text-white', on);
    el.classList.toggle('shadow', on);
    el.classList.toggle('bg-white/[0.05]', !on);
    el.classList.toggle('border-white/10', !on);
    el.classList.toggle('text-amber-100/85', !on);
  });
  document.querySelectorAll('#selfie-expr-bar [data-selfie-expr]').forEach((el) => {
    const on = el.dataset.selfieExpr === activeKey;
    el.setAttribute('aria-pressed', String(on));
    el.classList.toggle('bg-rose-500/85', on);
    el.classList.toggle('border-rose-200', on);
    el.classList.toggle('text-white', on);
    el.classList.toggle('bg-black/55', !on);
    el.classList.toggle('border-white/20', !on);
    el.classList.toggle('text-white/85', !on);
  });
  document.querySelectorAll('#studio-expr-grid [data-studio-card]').forEach((card) => {
    const on = card.dataset.studioCard === activeKey;
    const isGenCard = card.dataset.generated === 'true';
    card.classList.toggle('border-rose-400', on);
    card.classList.toggle('ring-1', on);
    card.classList.toggle('ring-rose-400/60', on);
    card.classList.toggle('border-emerald-300/45', !on && isGenCard);
    card.classList.toggle('border-white/12', !on && !isGenCard);
  });
  document.querySelectorAll('#studio-expr-grid [data-studio-lbl]').forEach((lbl) => {
    const on = lbl.dataset.studioLbl === activeKey;
    lbl.classList.toggle('text-rose-200', on);
    lbl.classList.toggle('text-amber-100/70', !on);
  });
  if (state.activeSheet === 'face') {
    renderPlutchikWheelSVG();
  }
}

let _exprUiRenderTimer = null;
export function scheduleExpressionUIRender(delayMs = 120) {
  if (_exprUiRenderTimer) clearTimeout(_exprUiRenderTimer);
  _exprUiRenderTimer = setTimeout(() => {
    _exprUiRenderTimer = null;
    renderAllExpressionUIs();
  }, Math.max(16, Number(delayMs) || 120));
}

export function renderAllExpressionUIs() {
  const quickStrip = document.getElementById('quick-expr-scroll');
  const studioGrid = document.getElementById('studio-expr-grid');
  const selfieBar = document.getElementById('selfie-expr-bar');
  if (!quickStrip || !studioGrid || !selfieBar) return;

  const prevQuickScroll = quickStrip.scrollLeft;
  const prevSelfieScroll = selfieBar.scrollLeft;

  quickStrip.innerHTML = '';
  studioGrid.innerHTML = '';
  selfieBar.innerHTML = '';

  updateExpandedModeUI();
  renderPlutchikWheelSVG();

  const allActive = getActiveExpressionList();
  let gridList;
  if (state.wheelFilter === 'signature') {
    gridList = EXPRESSIONS;
  } else if (state.wheelFilter === 'all') {
    gridList = ALL_EXPRESSIONS;
  } else {
    gridList = PLUTCHIK_EXPRESSIONS.filter((e) => e.tier === state.wheelFilter);
  }

  const isCustom = isCustomCharacterActive();
  const customFallbackThumb = isCustom ? (state.referencePhoto?.dataUrl || null) : null;

  let aiReadyCount = 0;
  allActive.forEach((expr) => {
    const key = getCacheKey(state.outfit, expr.key);
    if (expressionCache.has(key) || expressionCache.hasGenerated?.(key) || hasPrebuiltRedPortrait(state.outfit, expr.key)) {
      aiReadyCount++;
    }
  });

  const wheelChip = document.createElement('button');
  wheelChip.type = 'button';
  wheelChip.setAttribute('aria-label', 'Open Plutchik emotion wheel');
  wheelChip.className = 'tap-btn shrink-0 px-2.5 py-1.5 rounded-full border border-amber-300/45 bg-amber-500/20 text-xs font-semibold text-amber-100 flex items-center gap-1';
  wheelChip.innerHTML = '<span aria-hidden="true">🎡</span><span>Wheel</span>';
  wheelChip.addEventListener('click', () => {
    audioEngine.playClick(720);
    setActiveSheet('face');
  });
  quickStrip.appendChild(wheelChip);

  allActive.forEach((expr) => {
    const key = getCacheKey(state.outfit, expr.key);
    const inCache = expressionCache.has(key);
    const isUserGenerated = Boolean(expressionCache.hasGenerated?.(key));
    const genRec = isUserGenerated ? expressionCache.getGenerated?.(key) : null;
    const cachedThumb = expressionCache.getThumb?.(key) || genRec?.thumbUrl || genRec?.dataUrl || null;
    const prebuilt = hasPrebuiltRedPortrait(state.outfit, expr.key);
    const isReady = Boolean(inCache || isUserGenerated || prebuilt);
    const isGen = state.generatingSlots.has(key);
    const isActive = state.expression === expr.key;
    const thumbSrc = cachedThumb || (prebuilt ? getPrebuiltPortraitUrl(state.outfit, expr.key) : customFallbackThumb);

    const pill = document.createElement('button');
    pill.type = 'button';
    pill.dataset.exprPill = expr.key;
    pill.dataset.generated = isUserGenerated ? 'true' : 'false';
    pill.setAttribute('aria-pressed', String(isActive));
    pill.className = `tap-btn shrink-0 pl-1 pr-2.5 py-1 rounded-full border flex items-center gap-1.5 text-xs font-medium ${
      isActive
        ? 'bg-rose-500/35 border-rose-300/70 text-white shadow'
        : 'bg-white/[0.05] border-white/10 text-amber-100/85'
    }`;
    const dotStyle = expr.color ? `box-shadow: inset 0 0 0 1.5px ${expr.color};` : '';
    const avatarContent = thumbSrc
      ? `<img src="${thumbSrc}" alt="" class="w-full h-full object-cover" />`
      : `<span class="text-xs leading-none" aria-hidden="true">${expr.emoji}</span>`;
    pill.innerHTML = `
      <span class="relative w-6 h-6 rounded-full overflow-hidden border ${isReady ? 'border-emerald-300/75' : 'border-white/25'} shrink-0 flex items-center justify-center bg-[#1c1522]" style="${dotStyle}">
        ${avatarContent}
        ${isGen ? '<span class="absolute inset-0 bg-black/60 flex items-center justify-center"><span class="w-3.5 h-3.5 rounded-full border-2 border-transparent border-t-rose-400 ring-spin"></span></span>' : ''}
      </span>
      <span>${expr.label}</span>
    `;
    pill.addEventListener('click', () => selectExpression(expr.key, { generateIfMissing: false }));
    quickStrip.appendChild(pill);

    const sBtn = document.createElement('button');
    sBtn.type = 'button';
    sBtn.dataset.selfieExpr = expr.key;
    sBtn.setAttribute('aria-pressed', String(isActive));
    sBtn.className = `tap-btn shrink-0 px-2.5 py-1.5 rounded-full text-xs font-semibold backdrop-blur-md border flex items-center gap-1 ${
      isActive ? 'bg-rose-500/85 border-rose-200 text-white' : 'bg-black/55 border-white/20 text-white/85'
    }`;
    sBtn.innerHTML = `<span aria-hidden="true">${expr.emoji}</span><span>${expr.label}</span>`;
    sBtn.addEventListener('click', () => selectExpression(expr.key, { generateIfMissing: false }));
    selfieBar.appendChild(sBtn);
  });

  gridList.forEach((expr) => {
    const key = getCacheKey(state.outfit, expr.key);
    const inCache = expressionCache.has(key);
    const isUserGenerated = Boolean(expressionCache.hasGenerated?.(key));
    const genRec = isUserGenerated ? expressionCache.getGenerated?.(key) : null;
    const cachedThumb = expressionCache.getThumb?.(key) || genRec?.thumbUrl || genRec?.dataUrl || null;
    const prebuilt = hasPrebuiltRedPortrait(state.outfit, expr.key);
    const isReady = Boolean(inCache || isUserGenerated || prebuilt);
    const isGen = state.generatingSlots.has(key);
    const isFailed = state.failedSlots.has(key);
    const isActive = state.expression === expr.key;
    const thumbSrc = cachedThumb || (prebuilt ? getPrebuiltPortraitUrl(state.outfit, expr.key) : customFallbackThumb);

    const slotWrap = document.createElement('div');
    slotWrap.className = 'flex flex-col items-center gap-1';

    const card = document.createElement('div');
    card.dataset.studioCard = expr.key;
    card.dataset.generated = isUserGenerated ? 'true' : 'false';
    card.className = `relative w-full aspect-[3/4] rounded-xl overflow-hidden border bg-[#1a1420] ${
      isActive
        ? 'border-rose-400 ring-1 ring-rose-400/60'
        : (isUserGenerated ? 'border-emerald-300/45' : 'border-white/12')
    }`;

    const mainTap = document.createElement('button');
    mainTap.type = 'button';
    mainTap.setAttribute(
      'aria-label',
      `${expr.label} expression${isUserGenerated ? ' (Generated ✓)' : isReady ? '' : ' (generate AI portrait)'}`,
    );
    mainTap.className = 'tap-btn w-full h-full relative flex items-center justify-center';
    if (thumbSrc) {
      mainTap.innerHTML = `<img src="${thumbSrc}" alt="${expr.label}" class="w-full h-full object-cover ${isReady ? '' : 'opacity-70'}" />`;
    } else {
      const tintBg = expr.color ? `background: radial-gradient(circle at 50% 38%, ${expr.color}40, #1a1420 78%);` : '';
      mainTap.innerHTML = `<div class="w-full h-full flex items-center justify-center text-2xl" aria-hidden="true" style="${tintBg}">${expr.emoji}</div>`;
    }
    if (isUserGenerated && !isGen) {
      mainTap.innerHTML += `<span data-generated-badge="true" class="absolute bottom-1 inset-x-1 font-semibold py-0.5 px-1 rounded bg-black/75 border border-emerald-400/40 text-emerald-200 text-center leading-tight truncate" style="font-size:10px;line-height:1.15;">Generated ✓</span>`;
    } else if (!isReady && !isGen) {
      mainTap.innerHTML += `<span class="absolute bottom-1 inset-x-1 text-xs font-semibold py-0.5 rounded bg-black/70 text-amber-100 text-center leading-tight">${isFailed ? 'Retry' : 'Gen'}</span>`;
    }
    if (isGen) {
      mainTap.innerHTML += `<div class="absolute inset-0 bg-black/60 flex items-center justify-center"><div class="w-5 h-5 rounded-full border-2 border-transparent border-t-rose-400 border-r-amber-300 ring-spin"></div></div>`;
    }
    mainTap.addEventListener('click', () => selectExpression(expr.key, { generateIfMissing: true }));
    card.appendChild(mainTap);

    if (!isGen && state.refUseMode === 'ai' && (isReady || isFailed)) {
      const regen = document.createElement('button');
      regen.type = 'button';
      regen.className = `tap-btn absolute top-1 right-1 w-6 h-6 rounded-full text-xs text-white flex items-center justify-center shadow ${
        isFailed ? 'bg-rose-600' : 'bg-black/70 border border-white/25'
      }`;
      const actionTitle = isFailed ? `Retry ${expr.label}` : `Regenerate ${expr.label}`;
      regen.title = actionTitle;
      regen.setAttribute('aria-label', actionTitle);
      regen.textContent = '↻';
      regen.addEventListener('click', (e) => {
        e.stopPropagation();
        state.expression = expr.key;
        audioEngine.playClick(760);
        generateExpressionPortrait(state.outfit, expr.key, { force: true, applyImmediately: true }).catch(() => {
          showToast(`⚠️ Failed to generate ${expr.label} — tap ↻ to retry`);
        });
      });
      card.appendChild(regen);
    }

    slotWrap.appendChild(card);
    const lbl = document.createElement('span');
    lbl.dataset.studioLbl = expr.key;
    lbl.className = `text-xs font-medium truncate w-full text-center leading-tight ${isActive ? 'text-rose-200' : 'text-amber-100/70'}`;
    lbl.textContent = expr.label;
    slotWrap.appendChild(lbl);
    studioGrid.appendChild(slotWrap);
  });

  quickStrip.scrollLeft = prevQuickScroll;
  selfieBar.scrollLeft = prevSelfieScroll;
  const readyCountEl = document.getElementById('pack-ready-count');
  if (readyCountEl) readyCountEl.textContent = `${aiReadyCount}/${allActive.length} AI Ready`;
}

export function renderCharacterSwitcherUI() {
  const listEl = document.getElementById('character-switcher-list');
  const editorEl = document.getElementById('char-profile-editor');
  const nameInp = document.getElementById('char-name-input');
  const personaInp = document.getElementById('char-persona-input');
  const delBtn = document.getElementById('btn-delete-char');
  if (!listEl) return;

  const activeId = getActiveCharacterId();
  const profiles = listCharacterProfiles();
  listEl.innerHTML = '';

  profiles.forEach((prof) => {
    const active = prof.id === activeId;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.characterId = prof.id;
    btn.setAttribute('aria-pressed', String(active));
    btn.className = `tap-btn shrink-0 px-2.5 py-1 rounded-full border text-xs font-semibold flex items-center gap-1 ${
      active
        ? 'bg-rose-500/35 border-rose-300/70 text-white'
        : 'bg-white/[0.06] border-white/12 text-amber-100/80'
    }`;
    btn.textContent = `${prof.id === 'alice' ? '👩🏻' : '✨'} ${prof.name}`;
    btn.addEventListener('click', async () => {
      if (prof.id === getActiveCharacterId()) return;
      audioEngine.playClick(720);
      await switchActiveCharacterAndHydrate(prof.id);
      showToast(`Switched to ${prof.name}`);
    });
    listEl.appendChild(btn);
  });

  const activeProf = getActiveCharacterProfile();
  const isCustom = activeProf.id !== 'alice';
  if (editorEl) editorEl.classList.toggle('hidden', !isCustom);
  if (nameInp && document.activeElement !== nameInp) nameInp.value = activeProf.name;
  if (personaInp && document.activeElement !== personaInp) personaInp.value = activeProf.personaPrompt || '';
  if (delBtn) delBtn.classList.toggle('hidden', !isCustom);
}

export function updateCharacterIdentityUI() {
  const prof = getActiveCharacterProfile();
  const name = prof?.name || 'Alice';
  const topName = document.getElementById('top-char-name');
  const chatName = document.getElementById('chat-char-name');
  const speechName = document.getElementById('speech-char-name');
  const memTitle = document.getElementById('memory-modal-title');
  const memHeading = document.getElementById('memory-list-heading');
  const chatInp = document.getElementById('chat-input');

  if (topName) topName.textContent = `${name}'s Room`;
  if (chatName) chatName.textContent = name;
  if (speechName) speechName.textContent = name;
  if (memTitle) memTitle.textContent = `🧠 ${name}'s Memory & Session`;
  if (memHeading) memHeading.textContent = `What ${name} Remembers`;
  if (chatInp) chatInp.placeholder = `Message ${name}... (*italic*, **bold**)`;
  renderCharacterSwitcherUI();
}

export function updateReferenceUI() {
  const ref = state.referencePhoto;
  const topThumb = document.getElementById('top-ref-thumb');
  const topEmoji = document.getElementById('top-ref-emoji');
  const topDot = document.getElementById('top-lock-dot');
  const uploadCard = document.getElementById('ref-upload-card');
  const restoreBtn = document.getElementById('btn-restore-default-ref');
  const activeCard = document.getElementById('ref-active-card');
  const badge = document.getElementById('face-lock-badge');
  const chatAv = document.getElementById('chat-header-avatar');

  if (ref) {
    topThumb.src = ref.dataUrl; topThumb.classList.remove('hidden');
    topEmoji.classList.add('hidden');
    topDot.className = 'w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0';
    uploadCard.classList.add('hidden');
    if (restoreBtn) restoreBtn.classList.toggle('hidden', getActiveCharacterId() === 'alice');
    activeCard.classList.remove('hidden');
    badge.classList.remove('hidden');
    document.getElementById('ref-preview-img').src = ref.dataUrl;
    document.getElementById('ref-file-name').textContent = ref.name;
    document.getElementById('studio-sub').textContent =
      state.refUseMode === 'ai' ? 'Face Lock Active • AI Reference' : 'Showing Direct Photo Cutout';
    chatAv.innerHTML = `<img src="${ref.dataUrl}" class="w-full h-full object-cover" alt="" />`;
  } else {
    topThumb.classList.add('hidden');
    topEmoji.classList.remove('hidden');
    topDot.className = 'w-2 h-2 rounded-full bg-rose-400 shrink-0';
    uploadCard.classList.remove('hidden');
    if (restoreBtn) restoreBtn.classList.remove('hidden');
    activeCard.classList.add('hidden');
    badge.classList.add('hidden');
    document.getElementById('studio-sub').textContent = 'Upload 1 photo to create a new character slot';
    chatAv.textContent = '👩🏻';
  }

  document.querySelectorAll('.ref-mode-btn').forEach((b) => {
    const active = b.dataset.refMode === state.refUseMode;
    b.classList.toggle('active', active);
    b.classList.toggle('text-amber-100/75', !active);
  });
  updateCharacterIdentityUI();
  renderAllExpressionUIs();
}

export function updateOutfitUI(key) {
  document.getElementById('chroma-key-badge').textContent = OUTFIT_META[key].chromaLabel;
  document.querySelectorAll('.outfit-btn').forEach((b) => {
    const active = b.dataset.outfit === key;
    b.classList.toggle('active', active);
    b.classList.toggle('text-amber-100/80', !active);
  });
  document.querySelectorAll('[data-selfie-outfit]').forEach((b) => {
    const active = b.dataset.selfieOutfit === key;
    b.classList.toggle('border-white', active);
    b.classList.toggle('border-white/35', !active);
    b.classList.toggle('scale-110', active);
  });
  renderAllExpressionUIs();
}

// Speech Bubble & 3D Tracked Loader (hoisted scratch vectors & element refs for zero per-frame allocations)
const speechEl = document.getElementById('speech-bubble');
const speechTxt = document.getElementById('speech-bubble-text');
const portraitLoaderEl = document.getElementById('portrait-loader');
const _overlayHeadVec = new THREE.Vector3();
const _overlayMidVec = new THREE.Vector3();

export function showSpeechBubble(text, moodKey = state.expression, duration = 7500) {
  if (state.cameraPreset === 'selfie' || state.activeSheet === 'chat') return;
  updateMoodBadgeUI(moodKey);
  speechTxt.innerHTML = formatChatRichText(text);
  speechEl.classList.add('visible');
  clearTimeout(state.speechTimer);
  state.speechTimer = setTimeout(hideSpeechBubble, duration);
}

export function hideSpeechBubble() {
  speechEl.classList.remove('visible');
}
document.getElementById('speech-bubble-inner')?.addEventListener('click', hideSpeechBubble);

export function update3DOverlays() {
  const { alicePivotGroup, camera } = getSceneHandles();
  if (!alicePivotGroup || !camera) return;
  if (speechEl.classList.contains('visible')) {
    _overlayHeadVec.set(0, 0.96 * state.portraitScale, 0);
    alicePivotGroup.localToWorld(_overlayHeadVec);
    _overlayHeadVec.project(camera);
    const x = (_overlayHeadVec.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-_overlayHeadVec.y * 0.5 + 0.5) * window.innerHeight;
    const landscapeSideOpen = isSideBySideLandscape() && Boolean(state.activeSheet);
    const compactLandscape = isCompactLandscape();
    const sheetW = landscapeSideOpen ? getLandscapeSheetWidthPx() : 0;
    const minX = compactLandscape ? 128 : 150;
    const maxX = landscapeSideOpen
      ? Math.max(minX, (window.innerWidth - sheetW) - (compactLandscape ? 115 : 135))
      : window.innerWidth - 150;
    const minY = compactLandscape ? 76 : 120;
    const maxY = window.innerHeight - (compactLandscape ? 72 : 160);
    speechEl.style.left = `${Math.max(minX, Math.min(maxX, x))}px`;
    speechEl.style.top = `${Math.max(minY, Math.min(maxY, y))}px`;
  }
  if (state.generatingSlots.size > 0 && portraitLoaderEl) {
    _overlayMidVec.set(0, 0.54 * state.portraitScale, 0.05);
    alicePivotGroup.localToWorld(_overlayMidVec);
    _overlayMidVec.project(camera);
    portraitLoaderEl.style.left = `${(_overlayMidVec.x * 0.5 + 0.5) * window.innerWidth}px`;
    portraitLoaderEl.style.top = `${(-_overlayMidVec.y * 0.5 + 0.5) * window.innerHeight}px`;
  }
}

export function showToast(msg) {
  const wrap = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = 'glass-pill px-3.5 py-2 rounded-full text-xs font-medium text-amber-50 text-center transition-all duration-250 opacity-0 translate-y-2';
  el.textContent = msg;
  wrap.appendChild(el);
  requestAnimationFrame(() => el.classList.remove('opacity-0', 'translate-y-2'));
  setTimeout(() => {
    el.classList.add('opacity-0', '-translate-y-2');
    setTimeout(() => el.remove(), 300);
  }, 2600);
}

// =========================================================================
// VOICE PACK STUDIO UI (2-Tab Studio Switcher + 37 Emotion Voice Slots)
// =========================================================================
let pendingVoiceSlotKey = null;

export function setStudioTab(tab = 'face') {
  const nextTab = tab === 'voice' ? 'voice' : 'face';
  state.studioTab = nextTab;
  const facePanel = document.getElementById('studio-panel-face');
  const voicePanel = document.getElementById('studio-panel-voice');
  if (facePanel) facePanel.classList.toggle('hidden', nextTab !== 'face');
  if (voicePanel) voicePanel.classList.toggle('hidden', nextTab !== 'voice');

  document.querySelectorAll('.studio-tab-btn').forEach((btn) => {
    const active = btn.dataset.studioTab === nextTab;
    btn.classList.toggle('active', active);
    btn.classList.toggle('text-amber-100/75', !active);
    btn.setAttribute('aria-selected', String(active));
  });

  if (nextTab === 'voice') {
    updateVoiceControlsUI();
    renderVoiceStudioUI();
  }
}

export function updateVoiceControlsUI() {
  const enabled = Boolean(state.voiceEnabled);
  const volPct = Math.round(Math.max(0.1, Math.min(1.0, Number(state.voiceVolume ?? 0.85))) * 100);

  const chatBtn = document.getElementById('btn-toggle-voice-chat');
  if (chatBtn) {
    chatBtn.textContent = enabled ? '🔊' : '🔇';
    chatBtn.setAttribute('aria-pressed', String(enabled));
    chatBtn.classList.toggle('bg-rose-500/25', enabled);
    chatBtn.classList.toggle('border-rose-300/40', enabled);
    chatBtn.classList.toggle('text-amber-50', enabled);
    chatBtn.classList.toggle('bg-white/[0.07]', !enabled);
    chatBtn.classList.toggle('border-white/10', !enabled);
    chatBtn.classList.toggle('text-amber-100/60', !enabled);
  }

  const studioToggle = document.getElementById('btn-toggle-voice-studio');
  const studioTrack = document.getElementById('voice-toggle-track');
  if (studioToggle) studioToggle.setAttribute('aria-checked', String(enabled));
  if (studioTrack) studioTrack.classList.toggle('on', enabled);

  const volSlider = document.getElementById('slider-voice-vol');
  const volVal = document.getElementById('val-voice-vol');
  if (volSlider) volSlider.value = String((volPct / 100).toFixed(2));
  if (volVal) volVal.textContent = `${volPct}%`;

  const customCount = customVoiceClips.size;
  const directUniqueCount = ALL_VOICE_SLOTS.filter(
    (e) => customVoiceClips.has(e.key) || Boolean(PREBUILT_VOICE_CLIPS[e.key])
  ).length;

  const badge = document.getElementById('voice-pack-badge');
  if (badge) {
    if (customCount > 0) {
      badge.textContent = `${customCount} Custom`;
      badge.className = 'text-xs font-mono px-2 py-0.5 rounded-full bg-rose-500/25 text-rose-100 border border-rose-300/40';
    } else {
      badge.textContent = 'Default Pack';
      badge.className = 'text-xs font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/35';
    }
  }

  const fallbackBanner = document.getElementById('voice-alice-fallback-banner');
  if (fallbackBanner) {
    const isCustomNoVoice = getActiveCharacterId() !== 'alice' && customCount === 0;
    fallbackBanner.classList.toggle('hidden', !isCustomNoVoice);
    if (isCustomNoVoice) {
      const charName = getActiveCharacterProfile()?.name || 'this character';
      fallbackBanner.textContent = `⚠️ No custom voice clips uploaded for ${charName} yet — playing Alice's default voice until you upload custom clips below.`;
    }
  }

  const countEl = document.getElementById('voice-slots-count');
  if (countEl) {
    countEl.textContent = `${directUniqueCount} unique · ${ALL_VOICE_SLOTS.length} mapped`;
  }
}

export function renderVoiceStudioUI() {
  updateVoiceControlsUI();
  const filter = state.voiceSlotFilter || 'all';
  document.querySelectorAll('.voice-filter-btn').forEach((btn) => {
    const active = btn.dataset.voiceFilter === filter;
    btn.classList.toggle('active', active);
    btn.classList.toggle('text-amber-100/75', !active);
  });

  const listEl = document.getElementById('voice-slots-list');
  if (!listEl) return;

  let slots = ALL_VOICE_SLOTS;
  if (filter === 'core') slots = EXPRESSIONS;
  else if (filter === 'plutchik') slots = PLUTCHIK_EXPRESSIONS;
  else if (filter === 'custom') slots = ALL_VOICE_SLOTS.filter((e) => customVoiceClips.has(e.key));

  listEl.innerHTML = '';
  if (slots.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-center text-xs text-amber-100/65 leading-relaxed';
    empty.textContent = 'No custom voice clips uploaded yet. Tap "Upload Pack" above or tap ⬆ next to any emotion slot!';
    listEl.appendChild(empty);
    return;
  }

  const cid = getActiveCharacterId();
  slots.forEach((expr) => {
    const info = resolveVoiceSlot(expr.key, customVoiceClips, cid);
    const hasCustom = customVoiceClips.has(expr.key);
    const row = document.createElement('div');
    row.className = `rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 ${
      hasCustom
        ? 'border-rose-300/35 bg-rose-500/[0.08]'
        : (info.sourceType === 'default'
          ? 'border-emerald-300/20 bg-white/[0.045]'
          : 'border-white/10 bg-white/[0.025]')
    }`;

    let badgeClass = 'bg-white/10 text-amber-100/70 border-white/10';
    let badgeText = info.usedAliceFallback ? `↳ Alice:${info.resolvedKey}` : `↳ ${info.resolvedKey}`;
    if (info.sourceType === 'custom') {
      badgeClass = 'bg-rose-500/25 text-rose-100 border-rose-300/35';
      badgeText = 'Custom';
    } else if (info.sourceType === 'default') {
      badgeClass = info.usedAliceFallback
        ? 'bg-amber-500/20 text-amber-100 border-amber-300/35'
        : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30';
      badgeText = info.usedAliceFallback ? 'Alice Fallback' : 'Default';
    } else if (info.sourceType === 'fallback-custom') {
      badgeClass = 'bg-amber-500/20 text-amber-100 border-amber-300/35';
      badgeText = `↳ ${info.resolvedKey} (Custom)`;
    }

    const left = document.createElement('div');
    left.className = 'min-w-0 flex items-center gap-2 flex-1';
    left.innerHTML = `
      <span class="text-base shrink-0" aria-hidden="true">${expr.emoji}</span>
      <div class="min-w-0 flex-1">
        <div class="text-xs font-semibold text-amber-50 truncate">${escapeHtmlText(expr.label)}</div>
        <div class="flex items-center gap-1.5 mt-0.5 flex-wrap">
          <span class="text-xs font-mono text-amber-100/50">${escapeHtmlText(expr.key)}</span>
          <span class="text-xs px-1.5 py-0.5 rounded-md border ${badgeClass}">${escapeHtmlText(badgeText)}</span>
        </div>
      </div>
    `;

    const actions = document.createElement('div');
    actions.className = 'flex items-center gap-1 shrink-0';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'tap-btn w-8 h-8 rounded-lg bg-white/[0.09] hover:bg-white/20 border border-white/15 flex items-center justify-center text-xs text-amber-50';
    playBtn.setAttribute('aria-label', `Preview ${expr.label} voice`);
    playBtn.title = `Preview ${expr.label}`;
    playBtn.textContent = '▶';
    playBtn.addEventListener('click', () => {
      audioEngine.unlockAndResume();
      audioEngine.playEmotionVoice(expr.key, { force: true });
    });

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'tap-btn w-8 h-8 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-300/30 flex items-center justify-center text-xs text-rose-100';
    upBtn.setAttribute('aria-label', `Upload custom voice for ${expr.label}`);
    upBtn.title = `Upload custom audio for ${expr.label}`;
    upBtn.textContent = '⬆';
    upBtn.addEventListener('click', () => {
      pendingVoiceSlotKey = expr.key;
      const slotInput = document.getElementById('voice-slot-file-input');
      if (slotInput) slotInput.click();
    });

    actions.appendChild(playBtn);
    actions.appendChild(upBtn);

    if (hasCustom) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'tap-btn w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-rose-500/30 border border-white/12 flex items-center justify-center text-xs text-amber-100/80';
      delBtn.setAttribute('aria-label', `Reset ${expr.label} voice to default`);
      delBtn.title = `Reset ${expr.label} to default`;
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', async () => {
        await deleteCustomVoiceClipFromDB(expr.key);
        invalidateVoiceBufferForKey(expr.key);
        renderVoiceStudioUI();
        showToast(`↺ Reset ${expr.label} voice to default`);
      });
      actions.appendChild(delBtn);
    }

    row.appendChild(left);
    row.appendChild(actions);
    listEl.appendChild(row);
  });
}

// Live Clock, 3D Wall Calendar & Automated Weekly Schedule Helpers
export function updateClockUI(now = new Date()) {
  const fmt = formatClockDisplay(now);
  const item = getScheduleItemForDate(now);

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
  if (schedMeta) {
    schedMeta.textContent = `🕒 ${fmt.dateText} • ${fmt.time12}`;
  }

  const toggleBtn = document.getElementById('btn-toggle-autoschedule');
  const toggleTrack = document.getElementById('autoschedule-toggle-track');
  if (toggleBtn) toggleBtn.setAttribute('aria-checked', String(state.autoSchedule));
  if (toggleTrack) toggleTrack.classList.toggle('on', state.autoSchedule);
}

export function applyScheduleItem(item, { announce = false, resetLights = false } = {}) {
  if (!item) return;
  state.outfit = item.outfit;
  updateOutfitUI(item.outfit);
  applyAtmosphereMode(item.mode, { silent: true, resetLights });
  const mappedExpr = mapExprForMode(item.expr);
  selectExpression(mappedExpr, { generateIfMissing: false, silent: true });
  updateClockUI();
  saveSessionState();
  if (announce) {
    const outfitLabel = OUTFIT_META[item.outfit]?.short || item.outfit;
    showToast(`🕒 ${item.day} — ${outfitLabel}`);
  }
}

export function syncAutoSchedule(now = new Date(), { force = false, announce = false } = {}) {
  const item = getScheduleItemForDate(now);
  updateClockUI(now);
  if (!force && !state.autoSchedule) {
    return { applied: false, item };
  }
  if (!force && state.lastAutoSlotId === item.slotId) {
    return { applied: false, item };
  }
  state.lastAutoSlotId = item.slotId;
  applyScheduleItem(item, { announce, resetLights: force });
  return { applied: true, item };
}

export function armModalGhostClickGuard(ms = 450) {
  const until = performance.now() + Math.max(0, Number(ms) || 450);
  state.modalGhostGuardUntil = Math.max(Number(state.modalGhostGuardUntil) || 0, until);
  return state.modalGhostGuardUntil;
}

export function isModalGhostClickBlocked(nowMs = performance.now()) {
  return nowMs < (Number(state.modalGhostGuardUntil) || 0);
}

// Schedule Modal
export const schedModal = document.getElementById('schedule-modal');
export function openScheduleModal(tab = getCurrentScheduleSlot().tab, { guardMs = 450 } = {}) {
  armModalGhostClickGuard(guardMs);
  updateClockUI();
  schedModal.classList.remove('hidden');
  schedModal.classList.add('flex');
  renderScheduleTab(tab);
}
export function closeScheduleModal() {
  state.uiCooldownUntil = performance.now() + 350;
  schedModal.classList.add('hidden');
  schedModal.classList.remove('flex');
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
      // Record current clock slot so auto-schedule respects this manual choice until the next time boundary
      state.lastAutoSlotId = getScheduleItemForDate().slotId;
      applyScheduleItem(item, { announce: false, resetLights: false });
      closeScheduleModal();
      showToast(`✨ Applied ${item.day}`);
    });
    wrap.appendChild(btn);
  });
}
export function getPendingVoiceSlotKey() {
  return pendingVoiceSlotKey;
}

export function setPendingVoiceSlotKey(key) {
  pendingVoiceSlotKey = key;
}

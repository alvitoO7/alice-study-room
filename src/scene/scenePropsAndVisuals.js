// ============================================================================
// Study Room 3D Prop, Lighting Visuals, Telemetry & Orbit Nudge Helpers
// (Strictly acyclic leaf helper module used by src/scene/studyRoomV2.js)
// ============================================================================
import * as THREE from 'three';

const _aliceAmb = new THREE.Color();
const _aliceWin = new THREE.Color();

export function createInitialAtmosphereState() {
  return {
    liveAtm: {
      weights: new THREE.Vector3(1, 0, 0),
      rain: 1.0,
      lampStrength: 1.0,
      fairyStrength: 1.0,
      radioGlow: 0.0,
      exposure: 1.08,
      bloom: 0.30,
      vignette: 0.13,
      bgColor: new THREE.Color(0x100c14),
      fogColor: new THREE.Color(0x130e18),
      fogDensity: 0.055,
      shaftColor: new THREE.Color(0x7a98f5),
      shaftOp: 0.048,
      dustColor: new THREE.Color(0xd8e2ff),
      dustOp: 0.16,
    },
    targetAtm: {
      mode: 'evening',
      lampTarget: 1.0,
      fairyTarget: 1.0,
      radioTarget: 0.0,
    },
  };
}

export function updateWallClockHandsOnArch(arch, reducedMotion = false, now = new Date()) {
  if (!arch?.wallClockHourPivot || !arch?.wallClockMinutePivot || !arch?.wallClockSecondPivot) return;
  const secs = now.getSeconds() + (reducedMotion ? 0 : now.getMilliseconds() / 1000);
  const mins = now.getMinutes() + secs / 60;
  const hrs = (now.getHours() % 12) + mins / 60;
  arch.wallClockSecondPivot.rotation.z = -(secs / 60) * Math.PI * 2;
  arch.wallClockMinutePivot.rotation.z = -(mins / 60) * Math.PI * 2;
  arch.wallClockHourPivot.rotation.z = -(hrs / 12) * Math.PI * 2;
}

export function updateWallCalendarTextureOnArch(arch, now = new Date(), force = false) {
  arch?.liveCalendar?.update?.(now, force);
}

export function syncLampButtonDOM(lampOn) {
  if (typeof document === 'undefined') return;
  const btn = document.getElementById('room-toggle-lamp');
  if (btn) {
    btn.classList.toggle('active', Boolean(lampOn));
    btn.setAttribute('aria-pressed', String(Boolean(lampOn)));
  }
  const lbl = document.getElementById('room-lamp-state');
  if (lbl) lbl.textContent = lampOn ? 'ON' : 'OFF';
}

export function syncFairyButtonDOM(fairyOn) {
  if (typeof document === 'undefined') return;
  const btn = document.getElementById('room-toggle-fairy');
  if (btn) {
    btn.classList.toggle('active', Boolean(fairyOn));
    btn.setAttribute('aria-pressed', String(Boolean(fairyOn)));
  }
  const lbl = document.getElementById('room-fairy-state');
  if (lbl) lbl.textContent = fairyOn ? 'ON' : 'OFF';
}

export function applyLampFairyRadioVisuals({ arch, liveAtm, dayRain, t, reducedMotion = false }) {
  if (!arch || !liveAtm) return;

  // Desk lamp + shade glow (warm spotlight angled inward onto workspace; subtly richer on rainy days)
  const lampScale = liveAtm.weights.x * 1.0
    + liveAtm.weights.y * (0.35 + dayRain * 0.28)
    + liveAtm.weights.z * (0.55 + dayRain * 0.22);
  arch.deskLampSpotLight.intensity = 6.2 * lampScale * liveAtm.lampStrength;
  arch.deskLampBounce.intensity = 1.55 * lampScale * liveAtm.lampStrength;
  arch.deskBulbMat.emissiveIntensity = 0.08 + 3.4 * liveAtm.lampStrength;
  arch.shadeInnerMat.emissiveIntensity = 0.04 + 0.90 * liveAtm.lampStrength;
  arch.deskLampGlowSprite.visible = liveAtm.lampStrength > 0.02;
  arch.deskLampGlowSprite.material.opacity = 0.55 * liveAtm.lampStrength * (0.55 + 0.45 * liveAtm.weights.x + dayRain * 0.22);

  // Fairy lights + twinkle
  const fairyScale = liveAtm.weights.x * 1.0 + liveAtm.weights.y * 0.28 + liveAtm.weights.z * 0.65;
  arch.fairyLightPoint.intensity = 1.22 * fairyScale * liveAtm.fairyStrength;
  arch.fairyBulbs.forEach((b) => {
    const tw = reducedMotion ? 1.0 : (0.76 + 0.24 * Math.sin(t * 2.3 + b.phase));
    b.mat.emissiveIntensity = 0.05 + (2.7 * fairyScale * tw) * liveAtm.fairyStrength;
    b.halo.visible = liveAtm.fairyStrength > 0.02;
    b.halo.material.opacity = 0.58 * fairyScale * tw * liveAtm.fairyStrength;
  });

  // Vintage Radio pulsing dial
  const rPulse = reducedMotion ? 1.0 : (0.84 + 0.16 * Math.sin(t * 3.1));
  arch.radioDialMat.emissiveIntensity = 0.28 + liveAtm.radioGlow * 1.95 * rPulse;
  arch.radioGlowLight.intensity = liveAtm.radioGlow * 1.28 * rPulse;
}

export function applyAliceRelightingAndHalo({ aliceUniforms, aliceRimHalo, liveAtm, dayRain }) {
  if (!aliceUniforms || !liveAtm) return;
  const eveW = liveAtm.weights.x;
  const mornW = liveAtm.weights.y;
  const wkW = liveAtm.weights.z;
  const eveDarkFactor = 0.48 + 0.34 * liveAtm.lampStrength + 0.16 * liveAtm.fairyStrength;
  const dayRainTint = 1.0 - dayRain * 0.14;
  _aliceAmb.setRGB(
    (eveW * (0.76 * eveDarkFactor) + mornW * 0.94 + wkW * 0.88) * dayRainTint,
    (eveW * (0.68 * eveDarkFactor) + mornW * 0.95 + wkW * 0.77) * (1.0 - dayRain * 0.10),
    (eveW * (0.70 * eveDarkFactor + (1 - liveAtm.lampStrength) * 0.14) + mornW * 0.98 + wkW * 0.68) * (1.0 - dayRain * 0.04),
  );
  _aliceWin.setRGB(
    eveW * 0.48 + mornW * (0.92 - dayRain * 0.18) + wkW * (1.15 - dayRain * 0.25),
    eveW * 0.62 + mornW * (0.98 - dayRain * 0.12) + wkW * (0.78 - dayRain * 0.12),
    eveW * 1.05 + mornW * 1.08 + wkW * (0.52 + dayRain * 0.22),
  );
  aliceUniforms.uAmbientColor.value.copy(_aliceAmb);
  aliceUniforms.uWindowColor.value.copy(_aliceWin);
  aliceUniforms.uLampStrength.value = liveAtm.lampStrength * (eveW * 1.0 + mornW * (0.25 + dayRain * 0.30) + wkW * (0.50 + dayRain * 0.22));
  aliceUniforms.uFairyStrength.value = liveAtm.fairyStrength * (eveW * 1.0 + mornW * 0.15 + wkW * 0.45);
  aliceUniforms.uWindowStrength.value = (eveW * 0.45 + mornW * 0.85 + wkW * 0.95) * (1.0 - dayRain * 0.20);
  aliceUniforms.uLaptopStrength.value = eveW * 0.72 + mornW * 0.15 + wkW * 0.28;

  if (aliceRimHalo) {
    const haloHex = eveW > 0.5
      ? (liveAtm.lampStrength > 0.5 ? 0xffb86c : liveAtm.fairyStrength > 0.5 ? 0xffd088 : 0x7a96d6)
      : (mornW > 0.5 ? 0xdbeeff : 0xffbd75);
    aliceRimHalo.material.color.setHex(haloHex);
    aliceRimHalo.material.opacity = eveW * (0.14 + 0.10 * liveAtm.lampStrength) + mornW * 0.14 + wkW * 0.22;
  }
}

export function collectEngineTelemetryMetrics({
  renderer,
  composer,
  portraitCacheManager,
  state,
  idlePaced = false,
  paceReason = 'active60',
}) {
  const winW = typeof window !== 'undefined' ? (window.innerWidth || 1) : 1;
  const winH = typeof window !== 'undefined' ? (window.innerHeight || 1) : 1;
  const dw = renderer?.domElement?.width || Math.round(winW * (renderer?.getPixelRatio?.() || 1));
  const dh = renderer?.domElement?.height || Math.round(winH * (renderer?.getPixelRatio?.() || 1));
  const mem = renderer?.info?.memory || {};
  return {
    sceneDrawCalls: composer?.lastSceneDrawCalls || 0,
    msaaSamples: composer ? (composer.isBypassingHDR() ? 0 : composer.msaaSamples) : 0,
    cacheSize: portraitCacheManager.getVramCount(),
    cacheMax: portraitCacheManager.getCapacity(),
    generatedCount: portraitCacheManager.getGeneratedCount(),
    bypassHDR: composer ? composer.isBypassingHDR() : Boolean(state?.bypassHDR),
    idlePaced: Boolean(idlePaced),
    paceReason,
    renderWidth: dw,
    renderHeight: dh,
    gpuTextures: Number(mem.textures) || 0,
    gpuGeometries: Number(mem.geometries) || 0,
  };
}

export function applyOrbitCameraNudge({ camera, controls, camAnim, dAzimuth = 0, dPolar = 0, dZoom = 0 }) {
  if (!camera || !controls) return false;
  if (camAnim) camAnim.active = false;
  const offset = camera.position.clone().sub(controls.target);
  const spherical = new THREE.Spherical().setFromVector3(offset);
  spherical.theta = THREE.MathUtils.clamp(
    spherical.theta + (Number(dAzimuth) || 0),
    controls.minAzimuthAngle ?? -Math.PI * 0.42,
    controls.maxAzimuthAngle ?? Math.PI * 0.42,
  );
  spherical.phi = THREE.MathUtils.clamp(
    spherical.phi + (Number(dPolar) || 0),
    controls.minPolarAngle ?? Math.PI * 0.24,
    controls.maxPolarAngle ?? Math.PI * 0.54,
  );
  spherical.radius = THREE.MathUtils.clamp(
    spherical.radius * (1 + (Number(dZoom) || 0)),
    controls.minDistance ?? 0.78,
    controls.maxDistance ?? 3.55,
  );
  offset.setFromSpherical(spherical);
  camera.position.copy(controls.target).add(offset);
  controls.update();
  return true;
}

export function stepAliceMotionAndBreath({
  alicePivotGroup,
  aliceMotionGroup,
  aliceUniforms,
  aliceRimHalo,
  arch,
  camera,
  state,
  kin,
  t,
  dt,
  expDamp,
}) {
  if (!alicePivotGroup || !aliceMotionGroup || !aliceUniforms || !camera) return;
  const dx = camera.position.x - alicePivotGroup.position.x;
  const dz = camera.position.z - alicePivotGroup.position.z;
  const camAngleY = Math.atan2(dx, dz);

  const targetY = (state.trackingMode === 'follow' || state.cameraPreset === 'selfie')
    ? camAngleY + (state.reducedMotion ? 0 : state.pointer.x * 0.045)
    : THREE.MathUtils.clamp(camAngleY * 0.30, -0.34, 0.34) + (state.reducedMotion ? 0 : state.pointer.x * 0.03);

  const diff = Math.atan2(Math.sin(targetY - alicePivotGroup.rotation.y), Math.cos(targetY - alicePivotGroup.rotation.y));
  alicePivotGroup.rotation.y += diff * (state.reducedMotion ? 1 : (1 - Math.exp(-dt * 7.5)));

  if (arch?.chairSwivelGroup) {
    const chairGoal = THREE.MathUtils.clamp(alicePivotGroup.rotation.y * 0.55, -0.42, 0.42);
    arch.chairSwivelGroup.rotation.y = state.reducedMotion
      ? chairGoal
      : expDamp(arch.chairSwivelGroup.rotation.y, chairGoal, 6.5, dt);
  }

  if (state.reducedMotion) {
    aliceUniforms.uBreathAmp.value = 0;
    aliceMotionGroup.scale.set(1, 1, 1);
    aliceMotionGroup.position.set(0, 0, 0);
    aliceMotionGroup.rotation.z = 0;
    state.aliceAnim.bounceTime = 0;
    state.aliceAnim.shakeTime = 0;
    state.aliceAnim.glowBoost = 0;
    return;
  }

  aliceUniforms.uBreathPhase.value = t * kin.breathRate;
  aliceUniforms.uBreathAmp.value = kin.breathAmp;

  let sy = 1.0 + Math.sin(t * kin.breathRate) * (kin.breathAmp * 0.45);
  let sx = 1.0 - Math.sin(t * kin.breathRate) * (kin.breathAmp * 0.16);
  let py = kin.droopY;
  let px = 0.0;
  let rz = Math.sin(t * 0.95) * kin.swayAmp;

  if (state.aliceAnim.bounceTime > 0) {
    state.aliceAnim.bounceTime = Math.max(0, state.aliceAnim.bounceTime - dt * 1.85);
    const env = Math.sin(state.aliceAnim.bounceTime * Math.PI);
    const hop = Math.sin(state.aliceAnim.bounceTime * Math.PI * 2) * env;
    py += Math.max(0, hop) * kin.hop;
    sy += env * 0.028;
    sx += env * 0.015;
    rz += state.aliceAnim.tiltImpulse * env;
  }
  if (state.aliceAnim.shakeTime > 0 || kin.shake >= 0.010) {
    state.aliceAnim.shakeTime = Math.max(0, state.aliceAnim.shakeTime - dt * 1.25);
    const amp = kin.shake * (0.45 + 0.55 * state.aliceAnim.shakeTime);
    px = Math.sin(t * 42.0) * amp;
    rz += Math.cos(t * 36.0) * amp * 1.4;
  }
  aliceMotionGroup.scale.set(sx, sy, 1.0);
  aliceMotionGroup.position.x = expDamp(aliceMotionGroup.position.x, px, 18, dt);
  aliceMotionGroup.position.y = expDamp(aliceMotionGroup.position.y, py, 10, dt);
  aliceMotionGroup.rotation.z = expDamp(aliceMotionGroup.rotation.z, rz, 8, dt);

  if (state.aliceAnim.glowBoost > 0) {
    state.aliceAnim.glowBoost = Math.max(0, state.aliceAnim.glowBoost - dt * 1.25);
    aliceUniforms.uGlowBoost.value = state.aliceAnim.glowBoost;
    aliceRimHalo?.scale.setScalar(1.05 + state.aliceAnim.glowBoost * 0.22);
  } else {
    aliceUniforms.uGlowBoost.value = 0;
  }

  if (arch?.pothosFoliage) {
    arch.pothosFoliage.rotation.z = Math.sin(t * 1.15) * 0.028;
    arch.pothosFoliage.rotation.x = Math.cos(t * 0.85) * 0.018;
  }
}

export function applyImmediateAtmospherePreset(liveAtm, targetAtm, modePreset, rainGoal) {
  liveAtm.weights.copy(modePreset.weights);
  liveAtm.rain = rainGoal;
  liveAtm.lampStrength = targetAtm.lampTarget;
  liveAtm.fairyStrength = targetAtm.fairyTarget;
  liveAtm.radioGlow = targetAtm.radioTarget;
  liveAtm.exposure = modePreset.exposure;
  liveAtm.bloom = modePreset.bloom;
  liveAtm.vignette = modePreset.vignette;
  liveAtm.bgColor.setHex(modePreset.bgHex);
  liveAtm.fogColor.setHex(modePreset.fogHex);
  liveAtm.fogDensity = modePreset.fogDensity;
  liveAtm.shaftColor.setHex(modePreset.shaftHex);
  liveAtm.shaftOp = modePreset.shaftOp;
  liveAtm.dustColor.setHex(modePreset.dustHex);
  liveAtm.dustOp = modePreset.dustOp;
}

export function applySkyShaftDustUniforms({
  arch,
  liveAtm,
  modePreset,
  dayRain,
  alpha,
  rate,
  blendDt,
  t,
  reducedMotion,
  liteMode = false,
  gpuDust,
  renderer,
  expDamp,
  tmpShaft,
  tmpDust,
}) {
  arch.windowSky.uniforms.uTime.value = reducedMotion ? 0 : t;
  arch.windowSky.uniforms.uModeWeights.value.copy(liveAtm.weights);
  arch.windowSky.uniforms.uLampStrength.value = liveAtm.lampStrength;
  arch.windowSky.uniforms.uRainStrength.value = liveAtm.rain;
  if (arch.windowSky.uniforms.uLiteMode) {
    arch.windowSky.uniforms.uLiteMode.value = liteMode ? 1.0 : 0.0;
  }

  liveAtm.shaftColor.lerp(tmpShaft.setHex(modePreset.shaftHex), alpha);
  liveAtm.shaftOp = expDamp(liveAtm.shaftOp, modePreset.shaftOp * (1.0 - liveAtm.rain * 0.72), rate, blendDt);
  arch.sunShafts.uniforms.uTime.value = reducedMotion ? 0 : t;
  arch.sunShafts.uniforms.uColor.value.copy(liveAtm.shaftColor);
  arch.sunShafts.uniforms.uOpacity.value = liveAtm.shaftOp;

  liveAtm.dustColor.lerp(tmpDust.setHex(modePreset.dustHex), alpha);
  liveAtm.dustOp = expDamp(liveAtm.dustOp, modePreset.dustOp * (1.0 - dayRain * 0.35), rate, blendDt);
  if (gpuDust) {
    gpuDust.uniforms.uTime.value = reducedMotion ? 0 : t;
    gpuDust.uniforms.uColor.value.copy(liveAtm.dustColor);
    gpuDust.uniforms.uOpacity.value = liveAtm.dustOp;
    gpuDust.uniforms.uPixelRatio.value = renderer.getPixelRatio();
  }
}

export function applyLiteFillRateOverridesOnScene({ isLite, renderer, scene, arch, bakeStaticShadows }) {
  const lite = Boolean(isLite);
  if (typeof document !== 'undefined' && document.body?.classList) {
    document.body.classList.toggle('gfx-lite', lite);
  }
  if (arch?.windowSky?.uniforms?.uLiteMode) {
    arch.windowSky.uniforms.uLiteMode.value = lite ? 1.0 : 0.0;
  }
  if (!renderer || !arch) return;

  const targetShadows = !lite;
  const shadowsChanged = Boolean(renderer.shadowMap.enabled) !== targetShadows;
  renderer.shadowMap.enabled = targetShadows;
  if (arch.sunLight) arch.sunLight.castShadow = targetShadows;
  if (arch.deskLampSpotLight) arch.deskLampSpotLight.castShadow = targetShadows;

  if (arch.windowFillLight) arch.windowFillLight.visible = !lite;
  if (arch.deskLampBounce) arch.deskLampBounce.visible = !lite;
  if (arch.laptopScreenLight) arch.laptopScreenLight.visible = !lite;
  if (arch.radioGlowLight) arch.radioGlowLight.visible = !lite;

  if (shadowsChanged && scene) {
    scene.traverse((obj) => {
      if (!obj.isMesh || !obj.receiveShadow || !obj.material) return;
      if (Array.isArray(obj.material)) {
        obj.material.forEach((mat) => { if (mat) mat.needsUpdate = true; });
      } else {
        obj.material.needsUpdate = true;
      }
    });
  }
  if (targetShadows && shadowsChanged) {
    bakeStaticShadows?.();
  }
}

export function configureOrbitControls(controls, { camAnim, markActiveInteraction }) {
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.minDistance = 0.78;
  controls.maxDistance = 3.55;
  controls.minPolarAngle = Math.PI * 0.24;
  controls.maxPolarAngle = Math.PI * 0.54;
  controls.minAzimuthAngle = -Math.PI * 0.42;
  controls.maxAzimuthAngle = Math.PI * 0.42;
  controls.touches = {
    ONE: THREE.TOUCH.ROTATE,
    TWO: THREE.TOUCH.DOLLY_PAN,
  };
  controls.addEventListener('start', () => {
    if (camAnim) camAnim.active = false;
    markActiveInteraction?.();
  });
  controls.addEventListener('change', () => markActiveInteraction?.());
}

export function applyCameraPresetPose({ camera, controls, camAnim, preset, presetName, immediate, reducedMotion }) {
  if (immediate || reducedMotion) {
    camera.position.copy(preset.pos);
    controls.target.copy(preset.target);
    camera.fov = preset.fov;
    camera.updateProjectionMatrix();
    controls.update();
    camAnim.active = false;
  } else {
    camAnim.active = true;
    camAnim.progress = 0;
    camAnim.startPos.copy(camera.position);
    camAnim.endPos.copy(preset.pos);
    camAnim.startTarget.copy(controls.target);
    camAnim.endTarget.copy(preset.target);
    camAnim.startFov = camera.fov;
    camAnim.endFov = preset.fov;
  }
  if (typeof document !== 'undefined') {
    document.querySelectorAll('.cam-btn').forEach((b) => {
      const active = b.dataset.cam === presetName;
      b.classList.toggle('active', active);
      b.classList.toggle('text-amber-100/80', !active);
    });
  }
}

export function stepCameraAnimation(camAnim, camera, controls, dt) {
  if (!camAnim?.active) return;
  camAnim.progress = Math.min(1, camAnim.progress + dt * 2.5);
  const ease = 1 - Math.pow(1 - camAnim.progress, 3);
  camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
  controls.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, ease);
  camera.fov = THREE.MathUtils.lerp(camAnim.startFov, camAnim.endFov, ease);
  camera.updateProjectionMatrix();
  if (camAnim.progress >= 1) camAnim.active = false;
}




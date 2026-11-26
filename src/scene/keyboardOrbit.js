// ============================================================================
// Smooth Damped Desktop Keyboard Camera Orbit Controller
// Pure stateless-geometry / held-key integration helper (zero circular imports).
// ============================================================================

export const ORBIT_KEY_SPEEDS = Object.freeze({
  azimuth: 1.15, // rad/s left/right orbit speed
  polar: 0.85,   // rad/s up/down tilt speed
  zoom: 0.95,    // multiplicative radius rate/s for zoom +/-
  dampingHz: 12, // exponential response rate (s^-1)
});

export function mapKeyboardEventToOrbitAction(e) {
  if (!e) return '';
  const code = e.code || '';
  const key = e.key || '';
  if (code === 'KeyW' || key === 'ArrowUp') return 'up';
  if (code === 'KeyS' || key === 'ArrowDown') return 'down';
  if (code === 'KeyA' || key === 'ArrowLeft') return 'left';
  if (code === 'KeyD' || key === 'ArrowRight') return 'right';
  if (code === 'Equal' || code === 'NumpadAdd' || key === '+' || key === '=') return 'zoomIn';
  if (code === 'Minus' || code === 'NumpadSubtract' || key === '-') return 'zoomOut';
  return '';
}

export function createKeyboardOrbitState() {
  return {
    heldKeys: new Set(),
    velAzimuth: 0,
    velPolar: 0,
    velZoom: 0,
  };
}

export function setOrbitActionPressed(orbitState, action, pressed) {
  if (!orbitState?.heldKeys || !action) return false;
  if (pressed) {
    orbitState.heldKeys.add(action);
  } else {
    orbitState.heldKeys.delete(action);
  }
  return orbitState.heldKeys.has(action);
}

export function clearOrbitActionKeys(orbitState) {
  if (!orbitState) return;
  orbitState.heldKeys?.clear?.();
  orbitState.velAzimuth = 0;
  orbitState.velPolar = 0;
  orbitState.velZoom = 0;
}

export function resetKeyboardOrbitVelocity(orbitState, controls = null) {
  clearOrbitActionKeys(orbitState);
  if (controls && typeof controls.update === 'function') {
    const prevDamp = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = prevDamp;
  }
}

export function stepKeyboardOrbitState(orbitState, dt = 1 / 60) {
  if (!orbitState?.heldKeys) return { active: false, dAzimuth: 0, dPolar: 0, dZoom: 0 };
  const safeDt = Math.max(0.001, Math.min(0.05, Number(dt) || 1 / 60));
  const held = orbitState.heldKeys;

  const targetAz = ((held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0)) * ORBIT_KEY_SPEEDS.azimuth;
  const targetPol = ((held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0)) * ORBIT_KEY_SPEEDS.polar;
  const targetZoom = ((held.has('zoomOut') ? 1 : 0) - (held.has('zoomIn') ? 1 : 0)) * ORBIT_KEY_SPEEDS.zoom;

  const alpha = 1 - Math.exp(-safeDt * ORBIT_KEY_SPEEDS.dampingHz);
  orbitState.velAzimuth += (targetAz - orbitState.velAzimuth) * alpha;
  orbitState.velPolar += (targetPol - orbitState.velPolar) * alpha;
  orbitState.velZoom += (targetZoom - orbitState.velZoom) * alpha;

  if (Math.abs(orbitState.velAzimuth) < 0.0005 && targetAz === 0) orbitState.velAzimuth = 0;
  if (Math.abs(orbitState.velPolar) < 0.0005 && targetPol === 0) orbitState.velPolar = 0;
  if (Math.abs(orbitState.velZoom) < 0.0005 && targetZoom === 0) orbitState.velZoom = 0;

  const active = held.size > 0
    || orbitState.velAzimuth !== 0
    || orbitState.velPolar !== 0
    || orbitState.velZoom !== 0;

  return {
    active,
    dAzimuth: orbitState.velAzimuth * safeDt,
    dPolar: orbitState.velPolar * safeDt,
    dZoom: orbitState.velZoom * safeDt,
  };
}

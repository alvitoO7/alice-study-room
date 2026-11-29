// ============================================================================
// Pure WebAudio PCM Buffer Generators (Strictly Acyclic Leaf Module)
// Extracted from src/audio/abyssalLoFiAudio.js to keep audio engine < 1,200 lines.
// ============================================================================

export function buildSyntheticReverbImpulse(ctx, seconds = 0.85, decay = 3.6) {
  const sr = ctx.sampleRate || 44100;
  const len = Math.max(64, Math.floor(sr * seconds));
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = Math.pow(1 - t, decay);
      const white = (Math.random() * 2 - 1);
      lp = lp * 0.72 + white * 0.28;
      data[i] = lp * env * (ch === 0 ? 1.0 : 0.96);
    }
  }
  return buf;
}

export function buildCrossfadedNoiseBuffer(ctx, seconds = 6.0, fadeSamples = 4096, brownMix = 0.78) {
  const sr = ctx.sampleRate || 44100;
  const len = Math.max(256, Math.floor(sr * seconds));
  const safeFade = Math.min(fadeSamples, Math.floor(len * 0.25));
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const raw = new Float32Array(len + safeFade);
    let b0 = 0, b1 = 0, b2 = 0, brown = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.950 * b2 + w * 0.048;
      const pink = (b0 + b1 + b2 + w * 0.06) * 1.4;
      brown = (brown + 0.02 * w) / 1.02;
      raw[i] = pink * (1 - brownMix) + brown * 3.4 * brownMix;
    }
    const out = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) out[i] = raw[i];
    // Equal-power loop crossfade -> zero seam clicks!
    for (let i = 0; i < safeFade; i++) {
      const p = i / Math.max(1, safeFade);
      const fadeIn = Math.sin(p * Math.PI * 0.5);
      const fadeOut = Math.cos(p * Math.PI * 0.5);
      out[i] = raw[i] * fadeIn + raw[len + i] * fadeOut;
    }
  }
  return buf;
}

export function buildVinylCrackleBuffer(ctx, seconds = 5.0) {
  const sr = ctx.sampleRate || 44100;
  const len = Math.max(256, Math.floor(sr * seconds));
  const buf = ctx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);
  let lp = 0;
  let dustRem = 0;
  let dustAmp = 0;
  for (let i = 0; i < len; i++) {
    if (dustRem <= 0 && Math.random() > 0.99965) {
      dustRem = 5;
      dustAmp = (Math.random() * 0.07 + 0.05) * (Math.random() > 0.5 ? 1 : -1);
    }
    const dust = dustRem > 0 ? dustAmp * Math.sin(((6 - dustRem--) / 6) * Math.PI) : 0;
    lp = lp * 0.82 + (Math.random() * 2 - 1) * 0.009 * 0.18;
    data[i] = Math.max(-0.14, Math.min(0.14, lp + dust));
  }
  return buf;
}

export function playFoleyClick(ctx, dest, freq = 640) {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime?.(freq, now);
  osc.frequency.exponentialRampToValueAtTime?.(freq * 1.24, now + 0.052);
  g.gain.setValueAtTime?.(0.001, now);
  g.gain.linearRampToValueAtTime?.(0.045, now + 0.008);
  g.gain.exponentialRampToValueAtTime?.(0.0008, now + 0.08);
  osc.connect(g);
  g.connect(dest);
  osc.start(now);
  osc.stop(now + 0.09);
}

export function playFoleyLampSwitch(ctx, dest, turningOn = true) {
  const now = ctx.currentTime;
  const buf = ctx.createBuffer(1, Math.max(32, Math.floor((ctx.sampleRate || 44100) * 0.025)), ctx.sampleRate || 44100);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.22));
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = turningOn ? 2400 : 1650;
  bp.Q.value = 2.0;
  const ng = ctx.createGain();
  ng.gain.value = 0.20;
  src.connect(bp);
  bp.connect(ng);
  ng.connect(dest);
  src.start(now);

  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime?.(turningOn ? 880 : 540, now);
  osc.frequency.exponentialRampToValueAtTime?.(turningOn ? 520 : 320, now + 0.045);
  g.gain.setValueAtTime?.(0.055, now);
  g.gain.exponentialRampToValueAtTime?.(0.0008, now + 0.055);
  osc.connect(g);
  g.connect(dest);
  osc.start(now);
  osc.stop(now + 0.06);
}

export function playFoleyMugClink(ctx, dest) {
  const now = ctx.currentTime;
  [1380, 2120].forEach((f, idx) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = f;
    g.gain.setValueAtTime?.(0.001, now + idx * 0.006);
    g.gain.linearRampToValueAtTime?.(idx === 0 ? 0.042 : 0.024, now + 0.01);
    g.gain.exponentialRampToValueAtTime?.(0.0008, now + 0.22);
    osc.connect(g);
    g.connect(dest);
    osc.start(now + idx * 0.006);
    osc.stop(now + 0.24);
  });
  const len = Math.max(64, Math.floor((ctx.sampleRate || 44100) * 0.34));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate || 44100);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const p = i / len;
    d[i] = (Math.random() * 2 - 1) * Math.sin(p * Math.PI);
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1850;
  bp.Q.value = 1.2;
  const g = ctx.createGain();
  g.gain.value = 0.048;
  src.connect(bp);
  bp.connect(g);
  g.connect(dest);
  src.start(now + 0.04);
}

export function playFoleyRadioTune(ctx, dest) {
  const now = ctx.currentTime;
  const len = Math.max(64, Math.floor((ctx.sampleRate || 44100) * 0.26));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate || 44100);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const p = i / len;
    d[i] = (Math.random() * 2 - 1) * Math.sin(p * Math.PI) * 0.7;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime?.(950, now);
  bp.frequency.exponentialRampToValueAtTime?.(2600, now + 0.14);
  bp.frequency.exponentialRampToValueAtTime?.(1200, now + 0.25);
  bp.Q.value = 2.4;
  const g = ctx.createGain();
  g.gain.value = 0.09;
  src.connect(bp);
  bp.connect(g);
  g.connect(dest);
  src.start(now);
}

export function playFoleyClockChime(ctx, dest) {
  const now = ctx.currentTime;
  [587.33, 440.0].forEach((f, i) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = f;
    g.gain.setValueAtTime?.(0.001, now + i * 0.18);
    g.gain.linearRampToValueAtTime?.(0.052, now + i * 0.18 + 0.02);
    g.gain.exponentialRampToValueAtTime?.(0.0006, now + i * 0.18 + 0.65);
    osc.connect(g);
    g.connect(dest);
    osc.start(now + i * 0.18);
    osc.stop(now + i * 0.18 + 0.70);
  });
}

export function playFoleyChime(ctx, dest) {
  const now = ctx.currentTime;
  [523.25, 659.25, 783.99].forEach((f, i) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = f;
    g.gain.setValueAtTime?.(0.001, now + i * 0.065);
    g.gain.linearRampToValueAtTime?.(0.042, now + i * 0.065 + 0.018);
    g.gain.exponentialRampToValueAtTime?.(0.0006, now + i * 0.065 + 0.36);
    osc.connect(g);
    g.connect(dest);
    osc.start(now + i * 0.065);
    osc.stop(now + i * 0.065 + 0.38);
  });
}

export function playFoleyShutter(ctx, dest) {
  const now = ctx.currentTime;
  const sr = ctx.sampleRate || 44100;
  const buf = ctx.createBuffer(1, Math.max(32, Math.floor(sr * 0.075)), sr);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.24));
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 1450;
  const g = ctx.createGain();
  g.gain.value = 0.22;
  src.connect(hp);
  hp.connect(g);
  g.connect(dest);
  src.start(now);
}


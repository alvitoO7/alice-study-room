// ============================================================================
// Abyssal Lo-Fi & Foley Audio Studio Engine v3
// Unmistakable experiential upgrade over basic sine/triangle loops:
//  - Warm Fender Rhodes / Felt Electric Piano synthesis (fundamental sine +
//    bell-tine overtone transient + human arpeggio roll + analog pitch drift)
//  - Warm upright bass root + sparse upper-register pentatonic melody sparkles
//  - 3 Atmosphere-Adaptive Soundscapes + explicit Rain Toggle ('auto'|'on'|'off')
//  - v2.7 Affective-State Modulation (valence/arousal/Plutchik -> warmth & tempo)
//  - Warm 0.85s Cozy Dorm Room Stereo Convolution Reverb + Camera-Orbit Stereo Panning
//  - Independent Music Bus (Lo-Fi Radio) & Rain Bus (Rain Toggle) feeding shared Ducking & Limiter
//  - Dedicated Voice Bus (ducking + subtle 5–8% dorm room reverb) + Tactile Prop Foley SFX
// ============================================================================

import {
  ABYSSAL_CHORD_PROGRESSIONS,
  LOFI_CHANNELS,
  normalizeLofiChannel,
} from './lofiChannels.js';

function _smoothParam(param, target, now, timeConst = 0.15) {
  if (!param) return;
  if (typeof param.setTargetAtTime === 'function') {
    param.setTargetAtTime(target, now, timeConst);
  } else if (typeof param.setValueAtTime === 'function') {
    param.setValueAtTime(target, now);
  } else {
    param.value = target;
  }
}

export class AbyssalLoFiAudioEngine {
  /**
   * @param {object} [options]
   * @param {AudioContext|null} [options.audioContext=null] Optional shared AudioContext
   * @param {number} [options.reverbSeconds=0.85] Cozy dorm room reverb tail duration in seconds (0.7-1.0s)
   * @param {number} [options.reverbDecay=3.6] Exponential reverb decay curve exponent
   * @param {number} [options.defaultDuckLevel=0.28] Ambient bed gain multiplier while voice clip plays
   * @param {number} [options.defaultVoiceReverbWet=0.065] Subtle 5-8% dorm room reverb send for voice clips
   */
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    this._externalCtx = opts.audioContext || null;
    this.reverbSeconds = Math.max(0.4, Math.min(2.5, Number(opts.reverbSeconds) || 0.85));
    this.reverbDecay = Math.max(0.5, Number(opts.reverbDecay) || 3.6);
    this.defaultDuckLevel = Math.max(0.05, Math.min(1.0, Number(opts.defaultDuckLevel) || 0.28));
    this.defaultVoiceReverbWet = Math.max(0.0, Math.min(1.0, Number(opts.defaultVoiceReverbWet ?? 0.065)));
    this.rainHighpassHz = Math.max(320, Math.min(520, Number(opts.rainHighpassHz) || 410));

    this.musicVolume = Math.max(0.0, Math.min(1.0, Number.isFinite(opts.musicVolume) ? Number(opts.musicVolume) : 0.85));
    this.rainVolume = Math.max(0.0, Math.min(1.0, Number.isFinite(opts.rainVolume) ? Number(opts.rainVolume) : 0.70));
    this.voiceVolume = Math.max(0.05, Math.min(1.0, Number.isFinite(opts.voiceVolume) ? Number(opts.voiceVolume) : 0.50));
    this.foleyVolume = Math.max(0.0, Math.min(1.0, Number.isFinite(opts.foleyVolume) ? Number(opts.foleyVolume) : 0.75));
    this.lofiChannel = normalizeLofiChannel(opts.lofiChannel || 'auto');

    this.ctx = null;
    this.musicMaster = null;        // Independent Lo-Fi music fade-in/out gain (0.0001 <-> 0.82)
    this.rainMaster = null;         // Independent Rain/nature fade-in/out gain (0.0001 <-> 0.88)
    this.musicBusGain = null;       // Unified mixer Music bus volume trim (0.0..1.0)
    this.rainBusGain = null;        // Unified mixer Rain bus volume trim (0.0..1.0)
    this.foleyMaster = null;        // Unified mixer Foley SFX bus trim (0.0..1.0)
    this.foleyReverbSend = null;    // Scaled reverb send for foley SFX
    this.master = null;             // Backward-compatible alias for musicMaster
    this.duckGain = null;           // Public ducking GainNode for layering playEmotionVoice()
    this.compressor = null;         // Shared master DynamicsCompressorNode -> ctx.destination
    this.convolver = null;          // Cozy ~0.85s stereo dorm room ConvolverNode
    this.reverbLp = null;           // Warm 2.2 kHz soft-furnishing damping filter after convolver
    this.reverbSend = null;         // Public pre-convolver wet send GainNode (works even if radio is OFF)
    this.ambientReverbSend = null;  // Post-duck ambient reverb send (ducks together with music/rain)
    this.reverbReturn = null;       // Wet reverb return -> compressor
    this.voiceInput = null;         // Optional dry+wet voice bus for playEmotionVoice()
    this.voiceReverbSend = null;    // Voice-to-Convolver send GainNode (default 0.065)

    this.rainPanner = null;
    this.musicPanner = null;
    this.rainHpFilter = null;       // ~410 Hz high-pass preventing desktop bass rumble masking Rhodes
    this.rainFilter = null;
    this.rainGain = null;
    this.vinylGain = null;

    this._rainBuffer = null;        // Cached 6s crossfaded rain PCM buffer (saves mobile RAM on toggles)
    this._vinylBuffer = null;       // Cached 5s vinyl crackle PCM buffer
    this.rainSource = null;
    this.vinylSource = null;
    this.lfo1 = null;
    this.lfo2 = null;
    this._pendingStopNodes = [];
    this._pendingRainStopNodes = [];
    this.stopTimer = null;
    this.rainStopTimer = null;

    this.chordTimer = null;
    this.dropletTimer = null;
    this._duckRestoreTimer = null;
    this._duckToken = 0;
    this.chordIdx = 0;
    this.playing = false;           // Lo-Fi Radio music active
    this.rainPlaying = false;       // Decoupled Rain / nature wash active
    this.pausedForVisibility = false;
    this.mode = 'evening';
    this.rainMode = 'auto';         // 'auto' | 'on' | 'off'

    // Subtle v2.7 affective-state modulation state (valence/arousal/Plutchik -> Rhodes warmth & pacing)
    this.affectiveProfile = {
      lpScale: 1.0,
      tempoMs: 4300,
      melodyChance: 0.75,
      vinylScale: 1.0,
      voiceReverbWet: this.defaultVoiceReverbWet,
    };
  }

  unlockAndResume() {
    if (!this.ctx) {
      if (this._externalCtx) {
        this.ctx = this._externalCtx;
      } else {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        try { this.ctx = new AC({ latencyHint: 'playback' }); } catch (_) { this.ctx = new AC(); }
      }
      this._buildGraph();
    }
    if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  getAudioContext() {
    this.unlockAndResume();
    return this.ctx;
  }

  _buildSyntheticReverbImpulse(seconds = this.reverbSeconds, decay = this.reverbDecay) {
    const sr = this.ctx.sampleRate || 44100;
    const len = Math.max(64, Math.floor(sr * seconds));
    const buf = this.ctx.createBuffer(2, len, sr);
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

  _buildCrossfadedNoiseBuffer(seconds = 6.0, fadeSamples = 4096, brownMix = 0.78) {
    const sr = this.ctx.sampleRate || 44100;
    const len = Math.max(256, Math.floor(sr * seconds));
    const safeFade = Math.min(fadeSamples, Math.floor(len * 0.25));
    const buf = this.ctx.createBuffer(2, len, sr);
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

  _buildVinylCrackleBuffer(seconds = 5.0) {
    const sr = this.ctx.sampleRate || 44100;
    const len = Math.max(256, Math.floor(sr * seconds));
    const buf = this.ctx.createBuffer(1, len, sr);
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

  _buildGraph() {
    const ctx = this.ctx;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      this.compressor = ctx.createDynamicsCompressor();
      if (this.compressor.threshold) this.compressor.threshold.value = -14;
      if (this.compressor.knee) this.compressor.knee.value = 18;
      if (this.compressor.ratio) this.compressor.ratio.value = 4;
      if (this.compressor.attack) this.compressor.attack.value = 0.015;
      if (this.compressor.release) this.compressor.release.value = 0.25;
    } else {
      this.compressor = ctx.createGain();
      this.compressor.gain.value = 1.0;
    }
    this.compressor.connect(ctx.destination);

    // Cozy ~0.85s stereo dorm room convolution reverb feeding compressor directly
    // (stays active for voice clips & prop foley even when ambient radio is OFF!)
    if (typeof ctx.createConvolver === 'function') {
      this.convolver = ctx.createConvolver();
      this.convolver.buffer = this._buildSyntheticReverbImpulse(this.reverbSeconds, this.reverbDecay);
    } else {
      this.convolver = ctx.createGain();
      this.convolver.gain.value = 0.32;
    }

    this.reverbLp = ctx.createBiquadFilter();
    this.reverbLp.type = 'lowpass';
    this.reverbLp.frequency.value = 2200;

    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.28;
    this.reverbReturn = ctx.createGain();
    this.reverbReturn.gain.value = 0.34;
    this.reverbSend.connect(this.convolver);
    this.convolver.connect(this.reverbLp);
    this.reverbLp.connect(this.reverbReturn);
    this.reverbReturn.connect(this.compressor);

    // Independent Music & Rain buses + per-bus mixer trim feeding shared duckGain -> compressor + cozy room reverb
    this.musicMaster = ctx.createGain();
    this.musicMaster.gain.value = 0.0001;
    this.master = this.musicMaster;

    this.rainMaster = ctx.createGain();
    this.rainMaster.gain.value = 0.0001;

    this.musicBusGain = ctx.createGain();
    this.musicBusGain.gain.value = this.musicVolume;

    this.rainBusGain = ctx.createGain();
    this.rainBusGain.gain.value = this.rainVolume;

    this.duckGain = ctx.createGain();
    this.duckGain.gain.value = 1.0;

    this.ambientReverbSend = ctx.createGain();
    this.ambientReverbSend.gain.value = 0.24;

    this.musicMaster.connect(this.musicBusGain);
    this.rainMaster.connect(this.rainBusGain);
    this.musicBusGain.connect(this.duckGain);
    this.rainBusGain.connect(this.duckGain);
    this.duckGain.connect(this.compressor);
    this.duckGain.connect(this.ambientReverbSend);
    this.ambientReverbSend.connect(this.convolver);

    // Dedicated external voice bus for 13-clip playEmotionVoice() layering
    this.voiceInput = ctx.createGain();
    this.voiceInput.gain.value = 1.0;
    this.voiceReverbSend = ctx.createGain();
    this.voiceReverbSend.gain.value = this.defaultVoiceReverbWet;
    this.voiceInput.connect(this.compressor);
    this.voiceInput.connect(this.voiceReverbSend);
    this.voiceReverbSend.connect(this.convolver);

    // Dedicated tactile UI & Prop Foley SFX bus
    this.foleyMaster = ctx.createGain();
    this.foleyMaster.gain.value = this.foleyVolume;
    this.foleyReverbSend = ctx.createGain();
    this.foleyReverbSend.gain.value = 0.26;
    this.foleyMaster.connect(this.compressor);
    this.foleyMaster.connect(this.foleyReverbSend);
    this.foleyReverbSend.connect(this.convolver);

    this.rainPanner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : ctx.createGain();
    this.musicPanner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : ctx.createGain();
    if (this.rainPanner.pan) this.rainPanner.pan.value = -0.35;
    if (this.musicPanner.pan) this.musicPanner.pan.value = 0.14;
    this.rainPanner.connect(this.rainMaster);
    this.musicPanner.connect(this.musicMaster);
  }

  setMusicVolume(v) {
    this.musicVolume = Math.max(0.0, Math.min(1.0, Number.isFinite(Number(v)) ? Number(v) : 0.50));
    if (this.ctx && this.musicBusGain) {
      _smoothParam(this.musicBusGain.gain, this.musicVolume, this.ctx.currentTime, 0.04);
    }
    return this.musicVolume;
  }

  setRainVolume(v) {
    this.rainVolume = Math.max(0.0, Math.min(1.0, Number.isFinite(Number(v)) ? Number(v) : 0.70));
    if (this.ctx && this.rainBusGain) {
      _smoothParam(this.rainBusGain.gain, this.rainVolume, this.ctx.currentTime, 0.04);
    }
    return this.rainVolume;
  }

  setVoiceVolume(v) {
    this.voiceVolume = Math.max(0.05, Math.min(1.0, Number.isFinite(Number(v)) ? Number(v) : 0.85));
    return this.voiceVolume;
  }

  setFoleyVolume(v) {
    this.foleyVolume = Math.max(0.0, Math.min(1.0, Number.isFinite(Number(v)) ? Number(v) : 0.75));
    if (this.ctx && this.foleyMaster) {
      _smoothParam(this.foleyMaster.gain, this.foleyVolume, this.ctx.currentTime, 0.04);
    }
    return this.foleyVolume;
  }

  setVolumes(vols = {}) {
    if (!vols || typeof vols !== 'object') return this.getVolumes();
    if (vols.musicVolume !== undefined) this.setMusicVolume(vols.musicVolume);
    if (vols.rainVolume !== undefined) this.setRainVolume(vols.rainVolume);
    if (vols.voiceVolume !== undefined) this.setVoiceVolume(vols.voiceVolume);
    if (vols.foleyVolume !== undefined) this.setFoleyVolume(vols.foleyVolume);
    return this.getVolumes();
  }

  getVolumes() {
    return {
      musicVolume: this.musicVolume,
      rainVolume: this.rainVolume,
      voiceVolume: this.voiceVolume,
      foleyVolume: this.foleyVolume,
    };
  }

  _getActiveChannelSpec() {
    return LOFI_CHANNELS[this.lofiChannel] || LOFI_CHANNELS.auto;
  }

  setLofiChannel(channelId = 'auto') {
    const next = normalizeLofiChannel(channelId);
    if (this.lofiChannel === next) return next;
    this.lofiChannel = next;
    this._syncAtmosphereAudioParams();
    if (this.playing && !this.pausedForVisibility) {
      this._restartChordTimer();
    }
    return this.lofiChannel;
  }

  getVoiceBus() {
    if (!this.unlockAndResume()) return null;
    return {
      ctx: this.ctx,
      duckGain: this.duckGain,
      voiceInput: this.voiceInput,
      voiceReverbSend: this.voiceReverbSend,
      reverbSend: this.reverbSend,
      foleyMaster: this.foleyMaster,
      convolver: this.convolver,
      compressor: this.compressor,
    };
  }

  duckForVoice(durationSec = null, { level = this.defaultDuckLevel, attackSec = 0.08, releaseSec = 0.45 } = {}) {
    if (!this.unlockAndResume() || !this.duckGain) return () => {};
    const token = ++this._duckToken;
    clearTimeout(this._duckRestoreTimer);
    this._duckRestoreTimer = null;

    const now = this.ctx.currentTime;
    const clampedLevel = Math.max(0.05, Math.min(1.0, level));
    this.duckGain.gain.cancelScheduledValues?.(now);
    _smoothParam(this.duckGain.gain, clampedLevel, now, Math.max(0.01, attackSec / 3));

    const release = () => {
      if (token !== this._duckToken) return;
      this.unduckVoice({ releaseSec });
    };

    if (Number.isFinite(durationSec) && durationSec > 0) {
      this._duckRestoreTimer = setTimeout(release, Math.round(durationSec * 1000) + 40);
    }
    return release;
  }

  unduckVoice({ releaseSec = 0.45 } = {}) {
    clearTimeout(this._duckRestoreTimer);
    this._duckRestoreTimer = null;
    if (!this.ctx || !this.duckGain) return;
    const now = this.ctx.currentTime;
    this.duckGain.gain.cancelScheduledValues?.(now);
    _smoothParam(this.duckGain.gain, 1.0, now, Math.max(0.02, releaseSec / 3));
  }

  setVoiceReverbWet(wetGain = this.defaultVoiceReverbWet) {
    this.defaultVoiceReverbWet = Math.max(0.0, Math.min(1.0, Number(wetGain) || 0));
    this.affectiveProfile.voiceReverbWet = this.defaultVoiceReverbWet;
    if (this.ctx && this.voiceReverbSend) {
      _smoothParam(this.voiceReverbSend.gain, this.defaultVoiceReverbWet, this.ctx.currentTime, 0.05);
    }
  }

  connectVoiceSource(sourceNode, {
    dryGain = 1.0,
    reverbWet = this.affectiveProfile.voiceReverbWet ?? this.defaultVoiceReverbWet,
    autoDuck = true,
    duckLevel = this.defaultDuckLevel,
    durationSec = null,
    attackSec = 0.08,
    releaseSec = 0.45,
  } = {}) {
    if (!this.unlockAndResume() || !sourceNode) {
      return { disconnect: () => {}, releaseDuck: () => {}, dryNode: null, wetNode: null };
    }
    const ctx = this.ctx;
    const dryNode = ctx.createGain();
    dryNode.gain.value = Math.max(0, dryGain);
    const wetNode = ctx.createGain();
    wetNode.gain.value = Math.max(0, reverbWet);

    sourceNode.connect(dryNode);
    dryNode.connect(this.compressor);
    sourceNode.connect(wetNode);
    wetNode.connect(this.convolver);

    const releaseDuck = autoDuck
      ? this.duckForVoice(durationSec, { level: duckLevel, attackSec, releaseSec })
      : () => {};

    const disconnect = () => {
      try { sourceNode.disconnect(dryNode); } catch (_) {}
      try { sourceNode.disconnect(wetNode); } catch (_) {}
      try { dryNode.disconnect(); } catch (_) {}
      try { wetNode.disconnect(); } catch (_) {}
      releaseDuck();
    };

    return { disconnect, releaseDuck, dryNode, wetNode };
  }

  _resolveRainTarget() {
    if (this.rainMode === 'off') {
      return { freq: 520, gain: 0.0001, droplets: false, active: false };
    }
    if (this.rainMode === 'on') {
      return { freq: 1120, gain: 0.105, droplets: true, active: true };
    }
    // 'auto' follows room atmosphere: raining on Evening even if Lo-Fi Music is OFF;
    // soft room breeze / morning birds only layer subtly while Music is playing (~64% gain for desktop clarity).
    if (this.mode === 'evening') return { freq: 1080, gain: 0.102, droplets: true, active: true };
    if (this.mode === 'morning') return { freq: 660, gain: 0.036, droplets: false, active: this.playing };
    return { freq: 760, gain: 0.048, droplets: false, active: this.playing };
  }

  shouldRainAudioPlay() {
    return this._resolveRainTarget().active;
  }

  setRainMode(mode = 'auto', { syncAudio = false, allowUnlock = false } = {}) {
    const normalized = mode === true ? 'on' : mode === false ? 'off' : (['auto', 'on', 'off'].includes(mode) ? mode : 'auto');
    this.rainMode = normalized;
    if (syncAudio) {
      this.syncRainAudio({ allowUnlock });
    } else {
      this._syncAtmosphereAudioParams();
    }
    return this.rainMode;
  }

  setRainEnabled(enabled, opts = {}) {
    return this.setRainMode(enabled ? 'on' : 'off', opts);
  }

  setAtmosphere(mode, { syncRain = false, allowUnlock = false } = {}) {
    this.mode = mode || 'evening';
    if (syncRain) {
      this.syncRainAudio({ allowUnlock });
    } else {
      this._syncAtmosphereAudioParams();
    }
  }

  /**
   * Drives subtle musicality (Rhodes warmth, bar tempo, vinyl texture, voice room reverb)
   * from v2.7's persistent VAD + 8-axis Plutchik affective state.
   */
  setAffectiveState(affective) {
    if (!affective || typeof affective !== 'object') return this.affectiveProfile;
    const mood = affective.ai_internal_mood || {};
    const up = affective.user_perception || {};

    const joy = Number(mood.joy) || 0;
    const trust = Number(mood.trust) || 0;
    const sadness = Number(mood.sadness) || 0;
    const anger = Number(mood.anger) || 0;
    const fear = Number(mood.fear) || 0;
    const anticipation = Number(mood.anticipation) || 0;

    const valence = Number.isFinite(up.valence) ? up.valence : (joy + trust * 0.5 - sadness - anger * 0.7);
    const arousal = Number.isFinite(up.arousal) ? up.arousal : (anticipation + anger * 0.6 + fear * 0.5 - sadness * 0.5);

    const lpScale = Math.max(0.78, Math.min(1.20, 1.0 + valence * 0.14 + (joy - sadness) * 0.12 - anger * 0.08));
    const tempoMs = Math.round(Math.max(3850, Math.min(4800, 4300 - arousal * 280 - anticipation * 180 + sadness * 320)));
    const melodyChance = Math.max(0.45, Math.min(0.92, 0.72 + (joy + trust) * 0.14 - sadness * 0.18));
    const vinylScale = Math.max(0.75, Math.min(1.25, 1.0 + sadness * 0.18 + trust * 0.08 - arousal * 0.12));
    // Keep voice reverb send tightly inside the intimate 5-8% dorm room blend
    const voiceReverbWet = Math.max(0.05, Math.min(0.08, this.defaultVoiceReverbWet + (sadness + trust * 0.4 - arousal * 0.3) * 0.01));

    const prevTempo = this.affectiveProfile.tempoMs;
    this.affectiveProfile = { lpScale, tempoMs, melodyChance, vinylScale, voiceReverbWet };

    if (this.ctx && this.voiceReverbSend) {
      _smoothParam(this.voiceReverbSend.gain, voiceReverbWet, this.ctx.currentTime, 0.15);
    }
    this._syncAtmosphereAudioParams();

    // Update bar scheduler cadence if affective tempo drifted noticeably while playing
    if (this.playing && !this.pausedForVisibility && this.chordTimer && Math.abs(tempoMs - prevTempo) >= 180) {
      this._restartChordTimer();
    }
    return this.affectiveProfile;
  }

  _syncAtmosphereAudioParams() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const rain = this._resolveRainTarget();
    const chan = this._getActiveChannelSpec();
    if (this.rainPlaying && this.rainFilter && this.rainGain) {
      _smoothParam(this.rainFilter.frequency, rain.freq, now, 0.45);
      _smoothParam(this.rainGain.gain, rain.gain, now, 0.45);
    }
    if (this.playing && this.vinylGain) {
      const baseVinyl = this.mode === 'evening' ? 0.042 : 0.018;
      _smoothParam(this.vinylGain.gain, baseVinyl * this.affectiveProfile.vinylScale * (chan.vinylMult || 1), now, 0.5);
    }
  }

  updateSpatialCamera(azimuthRad) {
    if (!this.ctx || !this.rainPanner?.pan || !this.musicPanner?.pan) return;
    const clamped = Math.max(-0.65, Math.min(0.65, azimuthRad * 0.55));
    const now = this.ctx.currentTime;
    _smoothParam(this.rainPanner.pan, Math.max(-0.8, Math.min(0.8, -0.38 - clamped * 0.6)), now, 0.15);
    _smoothParam(this.musicPanner.pan, Math.max(-0.8, Math.min(0.8, 0.12 - clamped * 0.35)), now, 0.15);
  }

  _disposeNodes(nodes) {
    if (!Array.isArray(nodes)) return;
    nodes.forEach((n) => {
      if (!n) return;
      try { n.stop?.(); } catch (_) {}
      try { n.disconnect?.(); } catch (_) {}
    });
  }

  _playBar() {
    if (!this.playing || this.pausedForVisibility || !this.ctx || this.ctx.state !== 'running') return;
    const chan = this._getActiveChannelSpec();
    const progKey = chan.progressionKey || this.mode;
    const prog = ABYSSAL_CHORD_PROGRESSIONS[progKey] || ABYSSAL_CHORD_PROGRESSIONS.evening;
    const chord = prog[this.chordIdx % prog.length];
    this.chordIdx++;
    const t0 = this.ctx.currentTime + 0.06;

    // Warm upright sub-bass note
    this._playWarmBass(chord.bass, t0, 3.85);

    // Human-rolled Rhodes / Felt Piano chord voicing
    chord.notes.forEach((freq, idx) => {
      const strum = idx * (0.045 + Math.random() * 0.025);
      const vel = idx === 0 ? 0.045 : 0.036;
      this._playRhodesVoice(freq, t0 + strum, 3.9, vel);
    });

    // Sparse dreamy upper melody sparkle weighted by affective profile and active Lo-Fi channel
    const melProb = Math.min(0.95, this.affectiveProfile.melodyChance * (chan.melodyMult ?? 1.0));
    if (Math.random() < melProb) {
      const m1 = chord.mel[Math.floor(Math.random() * chord.mel.length)];
      this._playRhodesVoice(m1, t0 + 1.35 + Math.random() * 0.35, 2.1, 0.026, true);
    }
    if (Math.random() < melProb * 0.7) {
      const m2 = chord.mel[Math.floor(Math.random() * chord.mel.length)];
      this._playRhodesVoice(m2, t0 + 2.65 + Math.random() * 0.35, 1.8, 0.022, true);
    }
  }

  _restartChordTimer() {
    if (this.chordTimer) {
      clearInterval(this.chordTimer);
      this.chordTimer = null;
    }
    const chan = this._getActiveChannelSpec();
    const tempo = Math.round((this.affectiveProfile.tempoMs || 4300) * (chan.tempoScale || 1.0));
    this.chordTimer = setInterval(() => this._playBar(), tempo);
  }

  /**
   * Starts the independent Rain / Window Atmosphere bus without starting Lo-Fi Music.
   */
  startRainAudio() {
    if (!this.unlockAndResume()) return false;
    if (this.rainPlaying) {
      this._syncAtmosphereAudioParams();
      return true;
    }
    if (this.rainStopTimer) {
      clearTimeout(this.rainStopTimer);
      this.rainStopTimer = null;
    }
    this._disposeNodes(this._pendingRainStopNodes);
    this._pendingRainStopNodes = [];
    this._disposeNodes([this.rainSource, this.lfo1, this.lfo2]);
    this.rainSource = null;
    this.lfo1 = null;
    this.lfo2 = null;
    if (this.dropletTimer) {
      clearTimeout(this.dropletTimer);
      this.dropletTimer = null;
    }

    this.rainPlaying = true;
    this.pausedForVisibility = false;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    this.rainMaster.gain.cancelScheduledValues?.(now);
    this.rainMaster.gain.setValueAtTime?.(Math.max(0.0001, this.rainMaster.gain.value || 0.0001), now);
    this.rainMaster.gain.linearRampToValueAtTime?.(0.88, now + 0.85);

    // 6s Crossfaded Rain / Room Breeze Wash with Dual Incommensurate LFOs (cached buffer!)
    const rainTarget = this._resolveRainTarget();
    if (!this._rainBuffer) {
      this._rainBuffer = this._buildCrossfadedNoiseBuffer(6.0, 4096, 0.78);
    }
    this.rainSource = ctx.createBufferSource();
    this.rainSource.buffer = this._rainBuffer;
    this.rainSource.loop = true;

    this.rainHpFilter = ctx.createBiquadFilter();
    this.rainHpFilter.type = 'highpass';
    this.rainHpFilter.frequency.value = this.rainHighpassHz;
    if (this.rainHpFilter.Q) this.rainHpFilter.Q.value = 0.707;

    this.rainFilter = ctx.createBiquadFilter();
    this.rainFilter.type = 'bandpass';
    this.rainFilter.frequency.value = rainTarget.freq;
    if (this.rainFilter.Q) this.rainFilter.Q.value = 0.72;

    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = rainTarget.gain;

    this.lfo1 = ctx.createOscillator();
    this.lfo1.frequency.value = 0.07;
    const lfo1Gain = ctx.createGain();
    lfo1Gain.gain.value = 185;
    this.lfo1.connect(lfo1Gain);
    lfo1Gain.connect(this.rainFilter.frequency);

    this.lfo2 = ctx.createOscillator();
    this.lfo2.frequency.value = 0.113;
    const lfo2Gain = ctx.createGain();
    lfo2Gain.gain.value = 0.018;
    this.lfo2.connect(lfo2Gain);
    lfo2Gain.connect(this.rainGain.gain);

    this.rainSource.connect(this.rainHpFilter);
    this.rainHpFilter.connect(this.rainFilter);
    this.rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.rainPanner);
    this.rainSource.start(now);
    this.lfo1.start(now);
    this.lfo2.start(now);

    // Stochastic Window Raindrop Glass Taps / Morning Birdsong Whispers
    const scheduleNatureDetail = () => {
      if (!this.rainPlaying || !this.ctx) return;
      if (!this.pausedForVisibility && this.ctx.state === 'running') {
        const curRain = this._resolveRainTarget();
        if (curRain.droplets) {
          this._playRaindropTap();
        } else if (this.mode === 'morning' && this.rainMode !== 'off' && Math.random() > 0.55) {
          this._playMorningBirdWhisper();
        }
      }
      const nextDelay = this._resolveRainTarget().droplets
        ? (280 + Math.random() * 920)
        : (1800 + Math.random() * 3400);
      this.dropletTimer = setTimeout(scheduleNatureDetail, nextDelay);
    };
    this.dropletTimer = setTimeout(scheduleNatureDetail, 650);
    return true;
  }

  /**
   * Cleanly fades out and stops ONLY the independent Rain bus (leaves Lo-Fi Music untouched).
   */
  stopRainAudio() {
    if (!this.rainPlaying && !this.rainSource) return;
    this.rainPlaying = false;
    if (this.dropletTimer) {
      clearTimeout(this.dropletTimer);
      this.dropletTimer = null;
    }
    if (this.rainStopTimer) {
      clearTimeout(this.rainStopTimer);
      this.rainStopTimer = null;
    }
    this._disposeNodes(this._pendingRainStopNodes);

    const nodesToStop = [this.rainSource, this.lfo1, this.lfo2].filter(Boolean);
    this.rainSource = null;
    this.lfo1 = null;
    this.lfo2 = null;
    this._pendingRainStopNodes = nodesToStop;

    if (this.ctx && this.rainMaster) {
      const now = this.ctx.currentTime;
      this.rainMaster.gain.cancelScheduledValues?.(now);
      this.rainMaster.gain.setValueAtTime?.(Math.max(0.0001, this.rainMaster.gain.value || 0.0001), now);
      this.rainMaster.gain.linearRampToValueAtTime?.(0.0001, now + 0.45);
    }

    this.rainStopTimer = setTimeout(() => {
      this.rainStopTimer = null;
      this._disposeNodes(nodesToStop);
      if (this._pendingRainStopNodes === nodesToStop) {
        this._pendingRainStopNodes = [];
      }
    }, 500);
  }

  /**
   * Synchronizes the decoupled Rain bus with current rainMode + room atmosphere.
   * Only creates/resumes AudioContext when allowUnlock is true (user gesture) or ctx already exists.
   */
  syncRainAudio({ allowUnlock = false } = {}) {
    const wantRain = this.shouldRainAudioPlay();
    if (wantRain) {
      if (!this.ctx && !allowUnlock) return false;
      if (allowUnlock) this.unlockAndResume();
      if (!this.ctx) return false;
      return this.startRainAudio();
    }
    if (this.rainPlaying) {
      this.stopRainAudio();
    }
    return false;
  }

  /**
   * Starts the Lo-Fi Radio music bus (Rhodes, bass, vinyl crackle).
   * Also syncs Rain audio if rainMode/atmosphere wants rain (without forcing rain when rainMode='off').
   */
  startAmbient() {
    if (!this.unlockAndResume() || this.playing) return;
    // Cancel any pending fade-out stop & immediately dispose fading or leftover music sources so loops never stack
    if (this.stopTimer) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    this._disposeNodes(this._pendingStopNodes);
    this._pendingStopNodes = [];
    this._disposeNodes([this.vinylSource]);
    this.vinylSource = null;
    if (this.chordTimer) {
      clearInterval(this.chordTimer);
      this.chordTimer = null;
    }

    this.playing = true;
    this.pausedForVisibility = false;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Brief tactile vintage FM static sweep when turning on the radio
    this.playRadioTune();

    this.musicMaster.gain.cancelScheduledValues?.(now);
    this.musicMaster.gain.setValueAtTime?.(Math.max(0.0001, this.musicMaster.gain.value || 0.0001), now);
    this.musicMaster.gain.linearRampToValueAtTime?.(0.82, now + 1.25);

    // 1. Subtle Warm Vinyl Dust Crackle (5s cached buffer)
    if (!this._vinylBuffer) {
      this._vinylBuffer = this._buildVinylCrackleBuffer(5.0);
    }
    this.vinylSource = ctx.createBufferSource();
    this.vinylSource.buffer = this._vinylBuffer;
    this.vinylSource.loop = true;
    const vBp = ctx.createBiquadFilter();
    vBp.type = 'bandpass';
    vBp.frequency.value = 1150;
    vBp.Q.value = 0.75;
    this.vinylGain = ctx.createGain();
    const isMob = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    this.vinylGain.gain.value = (this.mode === 'evening' ? 0.022 : 0.010) * (isMob ? 0.5 : 1.0) * this.affectiveProfile.vinylScale;
    this.vinylSource.connect(vBp);
    vBp.connect(this.vinylGain);
    this.vinylGain.connect(this.musicPanner);
    this.vinylSource.start(now);

    // 2. Rhodes / Felt Electric Piano + Upright Bass + Sparse Melody Scheduler
    this._playBar();
    this._restartChordTimer();

    // 3. Layer independent Rain/nature bed only if rainMode/atmosphere calls for it
    this.syncRainAudio({ allowUnlock: true });
  }

  _playRhodesVoice(freq, startTime, duration, peakGain = 0.036, isMelody = false) {
    const ctx = this.ctx;
    const drift = (Math.random() - 0.5) * 3.5;

    const oscBody = ctx.createOscillator();
    oscBody.type = 'sine';
    oscBody.frequency.value = freq;
    if (oscBody.detune) oscBody.detune.value = drift;

    const oscWarm = ctx.createOscillator();
    oscWarm.type = 'triangle';
    oscWarm.frequency.value = freq * 2.0;
    if (oscWarm.detune) oscWarm.detune.value = -drift * 0.7;

    const oscTine = ctx.createOscillator();
    oscTine.type = 'sine';
    oscTine.frequency.value = freq * (this.mode === 'morning' ? 4.0 : 3.0);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime?.(0.0001, startTime);
    bodyGain.gain.linearRampToValueAtTime?.(peakGain, startTime + 0.024);
    bodyGain.gain.exponentialRampToValueAtTime?.(peakGain * 0.52, startTime + duration * 0.45);
    bodyGain.gain.exponentialRampToValueAtTime?.(0.0001, startTime + duration);

    const warmGain = ctx.createGain();
    warmGain.gain.setValueAtTime?.(0.0001, startTime);
    warmGain.gain.linearRampToValueAtTime?.(peakGain * 0.16, startTime + 0.03);
    warmGain.gain.exponentialRampToValueAtTime?.(0.0001, startTime + duration * 0.65);

    const tineGain = ctx.createGain();
    tineGain.gain.setValueAtTime?.(0.0001, startTime);
    tineGain.gain.linearRampToValueAtTime?.(peakGain * (isMelody ? 0.38 : 0.24), startTime + 0.008);
    tineGain.gain.exponentialRampToValueAtTime?.(0.0001, startTime + 0.28);

    const chan = this._getActiveChannelSpec();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    const startCutoff = (this.mode === 'morning' ? 2800 : 1850) * this.affectiveProfile.lpScale * (chan.lpMult || 1);
    lp.frequency.setValueAtTime?.(startCutoff, startTime);
    lp.frequency.exponentialRampToValueAtTime?.(Math.max(480, 720 * this.affectiveProfile.lpScale * (chan.lpMult || 1)), startTime + duration);

    oscBody.connect(bodyGain);
    oscWarm.connect(warmGain);
    oscTine.connect(tineGain);
    bodyGain.connect(lp);
    warmGain.connect(lp);
    tineGain.connect(lp);
    lp.connect(this.musicPanner);

    oscBody.start(startTime);
    oscWarm.start(startTime);
    oscTine.start(startTime);
    oscBody.stop(startTime + duration + 0.08);
    oscWarm.stop(startTime + duration + 0.08);
    oscTine.stop(startTime + 0.36);
  }

  _playWarmBass(freq, startTime, duration) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 220;
    const g = ctx.createGain();
    g.gain.setValueAtTime?.(0.0001, startTime);
    g.gain.linearRampToValueAtTime?.(0.075, startTime + 0.08);
    g.gain.exponentialRampToValueAtTime?.(0.0001, startTime + duration);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.musicPanner);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.06);
  }

  _playRaindropTap() {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const baseF = 1150 + Math.random() * 1400;
    osc.type = 'sine';
    osc.frequency.setValueAtTime?.(baseF, now);
    osc.frequency.exponentialRampToValueAtTime?.(baseF * 1.48, now + 0.042);
    const amp = 0.006 + Math.random() * 0.011;
    g.gain.setValueAtTime?.(0.0001, now);
    g.gain.linearRampToValueAtTime?.(amp, now + 0.004);
    g.gain.exponentialRampToValueAtTime?.(0.0001, now + 0.055);
    osc.connect(g);
    g.connect(this.rainPanner);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  _playMorningBirdWhisper() {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const f0 = 2400 + Math.random() * 750;
    osc.type = 'sine';
    osc.frequency.setValueAtTime?.(f0, now);
    osc.frequency.exponentialRampToValueAtTime?.(f0 * 1.24, now + 0.07);
    osc.frequency.exponentialRampToValueAtTime?.(f0 * 0.94, now + 0.16);
    g.gain.setValueAtTime?.(0.0001, now);
    g.gain.linearRampToValueAtTime?.(0.009, now + 0.03);
    g.gain.exponentialRampToValueAtTime?.(0.0001, now + 0.18);
    osc.connect(g);
    g.connect(this.rainPanner);
    osc.start(now);
    osc.stop(now + 0.20);
  }

  /**
   * Stops ONLY the Lo-Fi Music radio bus (Rhodes + bass + vinyl).
   * Decoupled Rain audio remains independent (unless rainMode='auto' in a dry daytime mode).
   */
  stopAmbient({ stopRain = false } = {}) {
    if (stopRain) {
      this.stopRainAudio();
    }
    if (!this.playing && !this.vinylSource) {
      if (!stopRain && !this.shouldRainAudioPlay() && this.rainPlaying) {
        this.stopRainAudio();
      }
      return;
    }
    this.playing = false;
    if (!this.rainPlaying) this.pausedForVisibility = false;
    if (this.chordTimer) {
      clearInterval(this.chordTimer);
      this.chordTimer = null;
    }
    if (this.stopTimer) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    this._disposeNodes(this._pendingStopNodes);

    const nodesToStop = [this.vinylSource].filter(Boolean);
    this.vinylSource = null;
    this._pendingStopNodes = nodesToStop;

    if (this.ctx && this.musicMaster) {
      const now = this.ctx.currentTime;
      this.musicMaster.gain.cancelScheduledValues?.(now);
      this.musicMaster.gain.setValueAtTime?.(Math.max(0.0001, this.musicMaster.gain.value || 0.0001), now);
      this.musicMaster.gain.linearRampToValueAtTime?.(0.0001, now + 0.45);
    }

    this.stopTimer = setTimeout(() => {
      this.stopTimer = null;
      this._disposeNodes(nodesToStop);
      if (this._pendingStopNodes === nodesToStop) {
        this._pendingStopNodes = [];
      }
    }, 500);

    // If rainMode='auto' was only providing soft daytime breeze under music, fade it out cleanly too
    if (!stopRain && !this.shouldRainAudioPlay() && this.rainPlaying) {
      this.stopRainAudio();
    }
  }

  suspendForBackground() {
    if (!this.ctx || (!this.playing && !this.rainPlaying) || this.pausedForVisibility) return;
    this.pausedForVisibility = true;
    if (this.chordTimer) {
      clearInterval(this.chordTimer);
      this.chordTimer = null;
    }
    if (this.ctx.state === 'running' && typeof this.ctx.suspend === 'function') {
      this.ctx.suspend().catch(() => {});
    }
  }

  resumeFromBackground() {
    if (!this.ctx || (!this.playing && !this.rainPlaying) || !this.pausedForVisibility) return;
    this.pausedForVisibility = false;
    if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
      this.ctx.resume().catch(() => {});
    }
    if (this.playing && !this.chordTimer) {
      this._restartChordTimer();
    }
  }

  // --- TACTILE PROP FOLEY SFX ---

  playClick(freq = 640) {
    if (!this.unlockAndResume()) return;
    if (this.foleyVolume <= 0.001) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime?.(freq, now);
    osc.frequency.exponentialRampToValueAtTime?.(freq * 1.24, now + 0.052);
    g.gain.setValueAtTime?.(0.001, now);
    g.gain.linearRampToValueAtTime?.(0.045, now + 0.008);
    g.gain.exponentialRampToValueAtTime?.(0.0008, now + 0.08);
    osc.connect(g);
    g.connect(this.foleyMaster || this.compressor || this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playLampSwitch(turningOn = true) {
    if (!this.unlockAndResume()) return;
    if (this.foleyVolume <= 0.001) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dest = this.foleyMaster || this.compressor || ctx.destination;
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

  playMugClink() {
    if (!this.unlockAndResume()) return;
    if (this.foleyVolume <= 0.001) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dest = this.foleyMaster || this.compressor || ctx.destination;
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

  playRadioTune() {
    if (!this.ctx || this.foleyVolume <= 0.001) return;
    const ctx = this.ctx;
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
    g.connect(this.foleyMaster || this.compressor || ctx.destination);
    src.start(now);
  }

  playClockChime() {
    if (!this.unlockAndResume()) return;
    if (this.foleyVolume <= 0.001) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dest = this.foleyMaster || this.compressor || ctx.destination;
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

  playChime() {
    if (!this.unlockAndResume()) return;
    if (this.foleyVolume <= 0.001) return;
    const now = this.ctx.currentTime;
    const dest = this.foleyMaster || this.compressor || this.ctx.destination;
    [523.25, 659.25, 783.99].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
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

  playShutter() {
    if (!this.unlockAndResume()) return;
    if (this.foleyVolume <= 0.001) return;
    const now = this.ctx.currentTime;
    const sr = this.ctx.sampleRate || 44100;
    const buf = this.ctx.createBuffer(1, Math.max(32, Math.floor(sr * 0.075)), sr);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.24));
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1450;
    const g = ctxSafeGain(this.ctx, 0.22);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.foleyMaster || this.compressor || this.ctx.destination);
    src.start(now);
  }
}

function ctxSafeGain(ctx, val) {
  const g = ctx.createGain();
  g.gain.value = val;
  return g;
}

import { EXPRESSIONS, PLUTCHIK_EXPRESSIONS, EXPRESSION_MAP } from '../character/aliceCatalog.js';
import { state, appHooks } from '../character/statePersistence.js';

// =========================================================================
// 6. MOBILE-SAFE PROCEDURAL WEB AUDIO ENGINE (iOS Safari / Android Chrome)
// =========================================================================
export class MobileCozyAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.rainNode = null;
    this.pendingStopNode = null;
    this.stopTimer = null;
    this.chordTimer = null;
    this.chordIdx = 0;
    this.isPlaying = false;
    this.pausedForVisibility = false;
    this.chords = [
      [174.61, 220.00, 261.63, 329.63], // Fmaj7
      [164.81, 196.00, 246.94, 293.66], // Em7
      [146.83, 174.61, 220.00, 261.63], // Dm7
      [130.81, 164.81, 196.00, 246.94], // Cmaj7
    ];
  }

  // MUST be called synchronously inside a direct user click/tap handler!
  unlockAndResume() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0001;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  _stopRainNodeNow(node = this.rainNode) {
    if (!node) return;
    try { node.stop(); } catch (_) {}
    try { node.disconnect(); } catch (_) {}
    if (this.rainNode === node) this.rainNode = null;
    if (this.pendingStopNode === node) this.pendingStopNode = null;
  }

  startAmbient() {
    if (!this.unlockAndResume() || this.isPlaying) return;
    // Cancel any pending delayed stop and dispose any active or fading rain loop so sources never stack
    if (this.stopTimer) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    this._stopRainNodeNow(this.pendingStopNode);
    this._stopRainNodeNow(this.rainNode);
    if (this.chordTimer) {
      clearInterval(this.chordTimer);
      this.chordTimer = null;
    }

    this.isPlaying = true;
    this.pausedForVisibility = false;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(this.masterGain.gain.value, 0.0001), now);
    this.masterGain.gain.exponentialRampToValueAtTime(0.32, now + 0.9);

    // Soft filtered brown-pink rain noise
    const len = this.ctx.sampleRate * 3;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const out = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      out[i] = (last + 0.04 * w) / 1.04;
      last = out[i];
      out[i] *= 2.3;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 840; bp.Q.value = 0.65;
    const rg = this.ctx.createGain(); rg.gain.value = 0.24;

    noise.connect(bp); bp.connect(rg); rg.connect(this.masterGain);
    noise.start();
    this.rainNode = noise;

    this.playNextChord();
    this.chordTimer = setInterval(() => this.playNextChord(), 4100);
  }

  playNextChord() {
    if (!this.ctx || !this.isPlaying || this.pausedForVisibility) return;
    const notes = this.chords[this.chordIdx % this.chords.length];
    this.chordIdx++;
    const now = this.ctx.currentTime;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 560;
    lp.connect(this.masterGain);

    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = (Math.random() - 0.5) * 5;
      const off = i * 0.065;
      g.gain.setValueAtTime(0.0001, now + off);
      g.gain.linearRampToValueAtTime(0.085, now + off + 0.45);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 4.1);
      osc.connect(g); g.connect(lp);
      osc.start(now + off); osc.stop(now + 4.2);
    });
  }

  stopAmbient() {
    if (!this.ctx || !this.isPlaying) return;
    this.isPlaying = false;
    this.pausedForVisibility = false;
    if (this.chordTimer) {
      clearInterval(this.chordTimer);
      this.chordTimer = null;
    }
    if (this.stopTimer) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    this._stopRainNodeNow(this.pendingStopNode);
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(this.masterGain.gain.value, 0.0001), now);
    this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    const nodeToStop = this.rainNode;
    this.rainNode = null;
    this.pendingStopNode = nodeToStop;
    this.stopTimer = setTimeout(() => {
      this.stopTimer = null;
      this._stopRainNodeNow(nodeToStop);
    }, 500);
  }

  suspendForBackground() {
    if (!this.ctx || !this.isPlaying || this.pausedForVisibility) return;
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
    if (!this.ctx || !this.isPlaying || !this.pausedForVisibility) return;
    this.pausedForVisibility = false;
    if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.chordTimer) {
      this.chordTimer = setInterval(() => this.playNextChord(), 4100);
    }
  }

  playClick(pitch = 680) {
    if (!this.unlockAndResume()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.52, now + 0.055);
    g.gain.setValueAtTime(0.07, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g); g.connect(this.ctx.destination);
    osc.start(now); osc.stop(now + 0.065);
  }

  playChime() {
    if (!this.unlockAndResume()) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = f;
      g.gain.setValueAtTime(0.001, now + i * 0.08);
      g.gain.linearRampToValueAtTime(0.05, now + i * 0.08 + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.08 + 0.4);
      osc.connect(g); g.connect(this.ctx.destination);
      osc.start(now + i * 0.08); osc.stop(now + i * 0.08 + 0.42);
    });
  }

  playShutter() {
    if (!this.unlockAndResume()) return;
    const now = this.ctx.currentTime;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * 0.075), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.25));
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1400;
    const g = this.ctx.createGain(); g.gain.value = 0.2;
    src.connect(hp); hp.connect(g); g.connect(this.ctx.destination);
    src.start(now);
  }

  stopVoice() {
    if (this.activeVoiceSource) {
      try { this.activeVoiceSource.stop(); } catch (_) {}
      try { this.activeVoiceSource.disconnect(); } catch (_) {}
      this.activeVoiceSource = null;
    }
    if (this.activeVoiceHtmlAudio) {
      try { this.activeVoiceHtmlAudio.pause(); this.activeVoiceHtmlAudio.currentTime = 0; } catch (_) {}
      this.activeVoiceHtmlAudio = null;
    }
    if (this.duckRestoreTimer) {
      clearTimeout(this.duckRestoreTimer);
      this.duckRestoreTimer = null;
    }
    if (this.ctx && this.masterGain && this.isPlaying) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.32, now, 0.14);
    }
  }

  async playEmotionVoice(exprKey, { force = false } = {}) {
    if (!force && !state.voiceEnabled) return false;
    const nowMs = performance.now();
    if (!force && this.lastVoiceAtMs && (nowMs - this.lastVoiceAtMs) < 650) {
      return false;
    }
    const charId = state.activeCharacterId || 'alice';
    const resolved = resolveVoiceSlot(exprKey, customVoiceClips, charId);
    if (!resolved || !resolved.url) return false;
    this.lastVoiceAtMs = nowMs;

    // Warn once per custom character session when falling back to Alice's default voice clips
    if (resolved.usedAliceFallback && !state.aliceVoiceFallbackWarned?.has(charId)) {
      state.aliceVoiceFallbackWarned?.add(charId);
      appHooks.onAliceVoiceFallbackWarn?.(charId, state.characterProfile?.name || 'Custom Companion');
    }

    const rateJitter = 0.975 + Math.random() * 0.05;
    const rate = Math.max(0.82, Math.min(1.22, (resolved.playbackRate || 1.0) * rateJitter));
    const vol = Math.max(0.05, Math.min(1.0, Number(state.voiceVolume ?? 0.85)));

    this.stopVoice();

    if (this.unlockAndResume() && this.ctx && typeof this.ctx.decodeAudioData === 'function') {
      try {
        const buf = await loadDecodedVoiceBuffer(this.ctx, resolved.cacheId, resolved.url);
        if (!buf || !this.ctx) return false;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = rate;

        const vg = this.ctx.createGain();
        vg.gain.value = vol;
        src.connect(vg);
        vg.connect(this.ctx.destination);

        // Gently duck Lo-Fi radio while the vocal cue plays
        if (this.isPlaying && this.masterGain) {
          const t0 = this.ctx.currentTime;
          this.masterGain.gain.cancelScheduledValues(t0);
          this.masterGain.gain.setTargetAtTime(0.13, t0, 0.05);
        }

        this.activeVoiceSource = src;
        const restoreRadio = () => {
          if (this.activeVoiceSource === src) this.activeVoiceSource = null;
          if (this.ctx && this.masterGain && this.isPlaying) {
            const t1 = this.ctx.currentTime;
            this.masterGain.gain.cancelScheduledValues(t1);
            this.masterGain.gain.setTargetAtTime(0.32, t1, 0.16);
          }
        };
        src.onended = restoreRadio;
        src.start(0);
        this.duckRestoreTimer = setTimeout(restoreRadio, Math.min(5000, Math.ceil((buf.duration / rate) * 1000) + 180));
        return true;
      } catch (_) {
        // Fall through to HTML5 Audio fallback below
      }
    }

    try {
      if (typeof Audio === 'function') {
        const a = new Audio(resolved.url);
        a.volume = vol;
        a.playbackRate = rate;
        this.activeVoiceHtmlAudio = a;
        a.onended = () => { if (this.activeVoiceHtmlAudio === a) this.activeVoiceHtmlAudio = null; };
        await a.play();
        return true;
      }
    } catch (_) {}
    return false;
  }
}
export const audioEngine = new MobileCozyAudio();

// =========================================================================
// 6B. ALICE VOICE PACK ENGINE (13 BUNDLED CLIPS + 37 UNIQUE EMOTION SLOTS)
// =========================================================================
export const PREBUILT_VOICE_CLIPS = {"annoyance": "./assets/voices/annoyance.mp3", "cozy": "./assets/voices/cozy.mp3", "disgust": "./assets/voices/disgust.mp3", "ecstasy": "./assets/voices/ecstasy.mp3", "excited": "./assets/voices/excited.mp3", "fear": "./assets/voices/fear.mp3", "happy": "./assets/voices/happy.mp3", "joy": "./assets/voices/joy.mp3", "sadness": "./assets/voices/sadness.mp3", "serenity": "./assets/voices/serenity.mp3", "surprise": "./assets/voices/surprise.mp3", "thinking": "./assets/voices/thinking.mp3", "warm": "./assets/voices/warm.mp3"};

// Maps any of the 37 emotion slots without its own dedicated clip to the closest core vocal cue
export const VOICE_FALLBACK_MAP = {
  warm: 'warm',
  happy: 'happy',
  cozy: 'cozy',
  thinking: 'thinking',
  excited: 'excited',
  serenity: 'cozy',
  joy: 'happy',
  ecstasy: 'excited',
  acceptance: 'warm',
  trust: 'warm',
  admiration: 'excited',
  apprehension: 'fear',
  fear: 'fear',
  terror: 'fear',
  distraction: 'thinking',
  surprise: 'surprise',
  amazement: 'surprise',
  pensiveness: 'thinking',
  sadness: 'sadness',
  grief: 'sadness',
  boredom: 'disgust',
  disgust: 'disgust',
  loathing: 'disgust',
  annoyance: 'annoyance',
  anger: 'annoyance',
  rage: 'annoyance',
  interest: 'thinking',
  anticipation: 'excited',
  vigilance: 'thinking',
  love: 'cozy',
  submission: 'sadness',
  awe: 'surprise',
  disappointment: 'sadness',
  remorse: 'sadness',
  contempt: 'annoyance',
  aggressiveness: 'annoyance',
  optimism: 'joy',
};

// Subtle playback-rate coloration when an emotion falls back to a sibling cue
export const VOICE_PITCH_HINT = {
  rage: 1.07,
  anger: 1.03,
  contempt: 0.96,
  aggressiveness: 1.05,
  terror: 1.08,
  apprehension: 0.95,
  grief: 0.92,
  disappointment: 0.95,
  remorse: 0.94,
  submission: 0.97,
  boredom: 0.90,
  loathing: 0.95,
  amazement: 1.05,
  awe: 0.96,
  admiration: 0.98,
  anticipation: 1.04,
  love: 1.02,
  optimism: 1.03,
  interest: 1.03,
  vigilance: 0.96,
  distraction: 1.02,
  pensiveness: 0.95,
  acceptance: 0.98,
  trust: 1.00,
};

export const ALL_VOICE_SLOTS = [...EXPRESSIONS, ...PLUTCHIK_EXPRESSIONS];
export const customVoiceClipsByCharacter = new Map(); // characterId -> Map<exprKey, clip>
export const customVoiceClips = new Map();     // Active character's custom clips (exprKey -> clip)
export const voiceBufferCache = new Map();     // cacheId -> AudioBuffer
export const VOICE_DB_NAME = 'alice_voice_pack_db_v1';
export const VOICE_DB_STORE = 'clips';
export const VOICE_DB_STORE_V2 = 'clips_v2';

export function getVoiceClipMapForCharacter(characterId = state.activeCharacterId || 'alice') {
  const cid = String(characterId || 'alice');
  if (!customVoiceClipsByCharacter.has(cid)) {
    customVoiceClipsByCharacter.set(cid, new Map());
  }
  return customVoiceClipsByCharacter.get(cid);
}

export function syncActiveCustomVoiceClips(characterId = state.activeCharacterId || 'alice') {
  const charMap = getVoiceClipMapForCharacter(characterId);
  customVoiceClips.clear();
  for (const [k, v] of charMap.entries()) {
    customVoiceClips.set(k, v);
  }
  return customVoiceClips;
}

export function makeVoiceRecordId(characterId, exprKey) {
  return `${String(characterId || 'alice')}::${String(exprKey || 'warm')}`;
}

export function resolveVoiceSlot(
  exprKey,
  customMap = customVoiceClips,
  characterId = state.activeCharacterId || 'alice'
) {
  const key = EXPRESSION_MAP[exprKey] ? exprKey : 'warm';
  const cid = String(characterId || 'alice');
  const isCustomChar = cid !== 'alice';

  // 1. Exact custom clip for this emotion slot
  if (customMap && customMap.has(key)) {
    const c = customMap.get(key);
    return {
      key,
      resolvedKey: key,
      sourceType: 'custom',
      usedAliceFallback: false,
      label: c.name || `${key} (Custom)`,
      url: c.dataUrl,
      cacheId: `custom:${cid}:${key}:${c.updatedAt || 1}`,
      playbackRate: 1.0,
    };
  }
  // 2. Exact bundled default clip (all 13 bundled Alice clips)
  if (PREBUILT_VOICE_CLIPS[key]) {
    return {
      key,
      resolvedKey: key,
      sourceType: 'default',
      usedAliceFallback: isCustomChar,
      label: isCustomChar ? `${key}.mp3 (Alice default)` : `${key}.mp3`,
      url: PREBUILT_VOICE_CLIPS[key],
      cacheId: `default:${key}`,
      playbackRate: 1.0,
    };
  }
  // 3. Mapped fallback emotion (custom override of fallback first, then bundled Alice default)
  const fbKey = VOICE_FALLBACK_MAP[key] || 'warm';
  const hintRate = VOICE_PITCH_HINT[key] || 1.0;
  if (customMap && customMap.has(fbKey)) {
    const c = customMap.get(fbKey);
    return {
      key,
      resolvedKey: fbKey,
      sourceType: 'fallback-custom',
      usedAliceFallback: false,
      label: `${fbKey} (Custom)`,
      url: c.dataUrl,
      cacheId: `custom:${cid}:${fbKey}:${c.updatedAt || 1}`,
      playbackRate: hintRate,
    };
  }
  const defaultFbKey = PREBUILT_VOICE_CLIPS[fbKey] ? fbKey : 'warm';
  return {
    key,
    resolvedKey: defaultFbKey,
    sourceType: 'fallback-default',
    usedAliceFallback: isCustomChar,
    label: isCustomChar ? `${defaultFbKey}.mp3 (Alice default)` : `${defaultFbKey}.mp3`,
    url: PREBUILT_VOICE_CLIPS[defaultFbKey] || '',
    cacheId: `default:${defaultFbKey}`,
    playbackRate: hintRate,
  };
}

export function matchVoiceFilenameToKey(filename) {
  const base = String(filename || '')
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!base) return null;
  const validKeys = ALL_VOICE_SLOTS.map((e) => e.key);
  if (validKeys.includes(base)) return base;
  // Match trailing or tokenized emotion name (e.g. "alice_happy", "01_annoyance_v2")
  const tokens = base.split('_').filter(Boolean);
  for (const tok of tokens) {
    if (validKeys.includes(tok)) return tok;
  }
  const aliases = {
    annoyed: 'annoyance', angry: 'anger', mad: 'anger', furious: 'rage',
    sad: 'sadness', cry: 'grief', crying: 'grief', scared: 'fear', afraid: 'fear',
    surprised: 'surprise', amazed: 'amazement', bored: 'boredom', disgusted: 'disgust',
    pensive: 'pensiveness', calm: 'serenity', serene: 'serenity', think: 'thinking',
    loving: 'love', shy: 'submission', disappointed: 'disappointment',
  };
  for (const tok of tokens) {
    if (aliases[tok]) return aliases[tok];
  }
  return null;
}

export async function loadDecodedVoiceBuffer(ctx, cacheId, url) {
  if (voiceBufferCache.has(cacheId)) return voiceBufferCache.get(cacheId);
  let arrayBuf;
  if (String(url).startsWith('data:')) {
    const b64 = url.split(',')[1] || '';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    arrayBuf = bytes.buffer;
  } else {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Voice HTTP ${res.status}`);
    arrayBuf = await res.arrayBuffer();
  }
  const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
  voiceBufferCache.set(cacheId, decoded);
  return decoded;
}

export function openVoicePackDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    try {
      const req = indexedDB.open(VOICE_DB_NAME, 2);
      req.onupgradeneeded = (ev) => {
        const db = req.result;
        if (!db.objectStoreNames.contains(VOICE_DB_STORE)) {
          db.createObjectStore(VOICE_DB_STORE, { keyPath: 'key' });
        }
        let v2Store;
        if (!db.objectStoreNames.contains(VOICE_DB_STORE_V2)) {
          v2Store = db.createObjectStore(VOICE_DB_STORE_V2, { keyPath: 'id' });
          v2Store.createIndex('by_character', 'characterId', { unique: false });
        } else {
          v2Store = req.transaction.objectStore(VOICE_DB_STORE_V2);
        }
        // Automatic one-way migration from v1 flat records into characterId = "alice"
        if (ev.oldVersion < 2 && db.objectStoreNames.contains(VOICE_DB_STORE)) {
          try {
            const legacyStore = req.transaction.objectStore(VOICE_DB_STORE);
            const getAllReq = legacyStore.getAll();
            getAllReq.onsuccess = () => {
              const legacyRows = getAllReq.result || [];
              for (const row of legacyRows) {
                if (row && row.key && typeof row.dataUrl === 'string') {
                  v2Store.put({
                    ...row,
                    id: makeVoiceRecordId('alice', row.key),
                    characterId: 'alice',
                  });
                }
              }
            };
          } catch (_) {}
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (_) {
      resolve(null);
    }
  });
}

export async function loadCustomVoicePackFromDB(characterId = state.activeCharacterId || 'alice') {
  const cid = String(characterId || 'alice');
  const charMap = getVoiceClipMapForCharacter(cid);
  try {
    const db = await openVoicePackDB();
    if (!db) {
      syncActiveCustomVoiceClips(cid);
      return customVoiceClips.size;
    }
    const storeName = db.objectStoreNames.contains(VOICE_DB_STORE_V2) ? VOICE_DB_STORE_V2 : VOICE_DB_STORE;
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = (storeName === VOICE_DB_STORE_V2 && store.indexNames.contains('by_character'))
        ? store.index('by_character').getAll(cid)
        : store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    charMap.clear();
    rows.forEach((row) => {
      const rowCid = row?.characterId || 'alice';
      if (row && rowCid === cid && EXPRESSION_MAP[row.key] && typeof row.dataUrl === 'string' && row.dataUrl.startsWith('data:')) {
        charMap.set(row.key, { ...row, characterId: cid });
      }
    });
    syncActiveCustomVoiceClips(cid);
    return customVoiceClips.size;
  } catch (_) {
    syncActiveCustomVoiceClips(cid);
    return customVoiceClips.size;
  }
}

export async function saveCustomVoiceClipToDB(entry, characterId = state.activeCharacterId || 'alice') {
  const cid = String(characterId || 'alice');
  const scopedEntry = {
    ...entry,
    characterId: cid,
    id: makeVoiceRecordId(cid, entry.key),
  };
  const charMap = getVoiceClipMapForCharacter(cid);
  charMap.set(scopedEntry.key, scopedEntry);
  if (cid === (state.activeCharacterId || 'alice')) {
    customVoiceClips.set(scopedEntry.key, scopedEntry);
  }
  try {
    const db = await openVoicePackDB();
    if (!db) return true;
    const storeName = db.objectStoreNames.contains(VOICE_DB_STORE_V2) ? VOICE_DB_STORE_V2 : VOICE_DB_STORE;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(scopedEntry);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (_) {
    return false;
  }
}

export async function deleteCustomVoiceClipFromDB(exprKey, characterId = state.activeCharacterId || 'alice') {
  const cid = String(characterId || 'alice');
  const charMap = getVoiceClipMapForCharacter(cid);
  charMap.delete(exprKey);
  if (cid === (state.activeCharacterId || 'alice')) {
    customVoiceClips.delete(exprKey);
  }
  try {
    const db = await openVoicePackDB();
    if (!db) return true;
    const storeName = db.objectStoreNames.contains(VOICE_DB_STORE_V2) ? VOICE_DB_STORE_V2 : VOICE_DB_STORE;
    const recordKey = storeName === VOICE_DB_STORE_V2 ? makeVoiceRecordId(cid, exprKey) : exprKey;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(recordKey);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (_) {
    return false;
  }
}

export async function clearCustomVoicePackFromDB(characterId = state.activeCharacterId || 'alice') {
  const cid = String(characterId || 'alice');
  const charMap = getVoiceClipMapForCharacter(cid);
  charMap.clear();
  if (cid === (state.activeCharacterId || 'alice')) {
    customVoiceClips.clear();
  }
  try {
    const db = await openVoicePackDB();
    if (!db) return true;
    const storeName = db.objectStoreNames.contains(VOICE_DB_STORE_V2) ? VOICE_DB_STORE_V2 : VOICE_DB_STORE;
    if (storeName === VOICE_DB_STORE_V2) {
      const rows = await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
      await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        for (const row of rows) {
          if (row && (row.characterId || 'alice') === cid) store.delete(row.id);
        }
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    } else {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).clear();
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    }
    return true;
  } catch (_) {
    return false;
  }
}

export function readAudioFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file || file.size > 3 * 1024 * 1024) {
      return reject(new Error('Audio clip must be under 3 MB'));
    }
    const reader = new FileReader();
    reader.onload = (e) => resolve(String(e.target.result || ''));
    reader.onerror = () => reject(new Error('Could not read audio file'));
    reader.readAsDataURL(file);
  });
}

export function invalidateVoiceBufferForKey(exprKey, characterId = state.activeCharacterId || 'alice') {
  const cid = String(characterId || 'alice');
  const prefixes = [`custom:${cid}:${exprKey}:`, `custom:${exprKey}:`];
  for (const cacheKey of Array.from(voiceBufferCache.keys())) {
    if (prefixes.some((p) => cacheKey.startsWith(p))) voiceBufferCache.delete(cacheKey);
  }
}

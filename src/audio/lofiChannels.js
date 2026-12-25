// ============================================================================
// Lo-Fi Music Channels & Chord Progressions (Abyssal Audio Preset Registry)
// ============================================================================

import { normalizeAtmosphereMode } from '../character/scheduleResolver.js';

const NIGHT_CHORDS = [
  // Fmaj9 -> Em9 -> Dm9 -> Cmaj9 (warm rainy lo-fi jazz)
  { bass: 87.31, notes: [174.61, 220.0, 261.63, 329.63, 392.0], mel: [523.25, 659.25, 587.33, 440.0] },
  { bass: 82.41, notes: [164.81, 196.0, 246.94, 293.66, 369.99], mel: [493.88, 587.33, 659.25, 392.0] },
  { bass: 73.42, notes: [146.83, 174.61, 220.0, 261.63, 329.63], mel: [440.0, 523.25, 587.33, 659.25] },
  { bass: 65.41, notes: [130.81, 164.81, 196.0, 246.94, 293.66], mel: [523.25, 493.88, 392.0, 329.63] },
];

const DAYLIGHT_CHORDS = [
  // Gmaj9 -> Dmaj7 -> Em9 -> Cmaj9 (bright sunlit felt piano)
  { bass: 98.0, notes: [196.0, 246.94, 293.66, 369.99, 440.0], mel: [587.33, 739.99, 659.25, 493.88] },
  { bass: 73.42, notes: [146.83, 220.0, 277.18, 329.63, 369.99], mel: [554.37, 587.33, 659.25, 440.0] },
  { bass: 82.41, notes: [164.81, 196.0, 246.94, 293.66, 369.99], mel: [493.88, 587.33, 739.99, 659.25] },
  { bass: 65.41, notes: [130.81, 196.0, 246.94, 293.66, 329.63], mel: [523.25, 587.33, 659.25, 493.88] },
];

const GOLDEN_HOUR_CHORDS = [
  // Dmaj9 -> Bm9 -> Gmaj9 -> A13sus4 (dreamy golden sunset chillhop)
  { bass: 73.42, notes: [146.83, 185.0, 220.0, 277.18, 329.63], mel: [554.37, 659.25, 587.33, 440.0] },
  { bass: 61.74, notes: [123.47, 185.0, 220.0, 277.18, 293.66], mel: [493.88, 554.37, 587.33, 440.0] },
  { bass: 98.0, notes: [196.0, 246.94, 293.66, 369.99, 440.0], mel: [587.33, 659.25, 739.99, 493.88] },
  { bass: 110.0, notes: [164.81, 220.0, 293.66, 329.63, 369.99], mel: [554.37, 493.88, 440.0, 369.99] },
];

const BLUE_HOUR_CHORDS = [
  // Ebmaj9 -> Cm9 -> Abmaj9 -> Bb13sus4 (cobalt twilight Rhodes)
  { bass: 77.78, notes: [155.56, 196.0, 233.08, 293.66, 349.23], mel: [466.16, 587.33, 523.25, 392.0] },
  { bass: 65.41, notes: [130.81, 155.56, 196.0, 233.08, 293.66], mel: [466.16, 523.25, 587.33, 392.0] },
  { bass: 103.83, notes: [207.65, 246.94, 311.13, 349.23, 392.0], mel: [523.25, 587.33, 466.16, 392.0] },
  { bass: 116.54, notes: [174.61, 233.08, 261.63, 311.13, 349.23], mel: [523.25, 466.16, 392.0, 349.23] },
];

export const ABYSSAL_CHORD_PROGRESSIONS = {
  night: NIGHT_CHORDS,
  daylight: DAYLIGHT_CHORDS,
  golden_hour: GOLDEN_HOUR_CHORDS,
  blue_hour: BLUE_HOUR_CHORDS,
  evening: NIGHT_CHORDS,
  morning: DAYLIGHT_CHORDS,
  weekend: GOLDEN_HOUR_CHORDS,
  midnight_focus: [
    // Am9 -> Fmaj9 -> Cmaj9 -> G6 (calm deep-study Rhodes pads)
    { bass: 55.0, notes: [110.0, 164.81, 196.0, 246.94, 329.63], mel: [440.0, 392.0, 329.63, 293.66] },
    { bass: 87.31, notes: [174.61, 220.0, 261.63, 329.63, 392.0], mel: [440.0, 392.0, 329.63, 261.63] },
    { bass: 65.41, notes: [130.81, 196.0, 246.94, 293.66, 329.63], mel: [392.0, 440.0, 493.88, 329.63] },
    { bass: 98.0, notes: [196.0, 246.94, 293.66, 329.63, 440.0], mel: [392.0, 329.63, 293.66, 246.94] },
  ],
};

export const AUDIO_MODE_PROFILES = Object.freeze({
  night: Object.freeze({
    mode: 'night',
    progressionKey: 'night',
    rainFreq: 1080,
    rainGain: 0.102,
    droplets: true,
    rainAutoActive: true,
    birds: false,
    vinylSync: 0.042,
    vinylStart: 0.022,
    tineMult: 3.0,
    lpCutoff: 1850,
  }),
  blue_hour: Object.freeze({
    mode: 'blue_hour',
    progressionKey: 'blue_hour',
    rainFreq: 860,
    rainGain: 0.062,
    droplets: false,
    rainAutoActive: false,
    birds: false,
    vinylSync: 0.030,
    vinylStart: 0.016,
    tineMult: 3.0,
    lpCutoff: 2050,
  }),
  golden_hour: Object.freeze({
    mode: 'golden_hour',
    progressionKey: 'golden_hour',
    rainFreq: 760,
    rainGain: 0.048,
    droplets: false,
    rainAutoActive: false,
    birds: false,
    vinylSync: 0.022,
    vinylStart: 0.012,
    tineMult: 3.0,
    lpCutoff: 2150,
  }),
  daylight: Object.freeze({
    mode: 'daylight',
    progressionKey: 'daylight',
    rainFreq: 660,
    rainGain: 0.036,
    droplets: false,
    rainAutoActive: false,
    birds: true,
    vinylSync: 0.018,
    vinylStart: 0.010,
    tineMult: 4.0,
    lpCutoff: 2800,
  }),
});

export function resolveAudioModeProfile(mode) {
  const norm = normalizeAtmosphereMode(mode, 'night');
  return AUDIO_MODE_PROFILES[norm] || AUDIO_MODE_PROFILES.night;
}

export const LOFI_CHANNELS = Object.freeze({
  auto: Object.freeze({
    id: 'auto',
    label: 'Auto Room',
    emoji: '🪄',
    desc: 'Adapts chords to Daylight / Golden Hour / Blue Hour / Night',
    progressionKey: null,
    tempoScale: 1.0,
    lpMult: 1.0,
    melodyMult: 1.0,
    vinylMult: 1.0,
  }),
  rainy_jazz: Object.freeze({
    id: 'rainy_jazz',
    label: 'Night Jazz',
    emoji: '🌙',
    desc: 'Warm rainy Rhodes ninths',
    progressionKey: 'night',
    tempoScale: 1.06,
    lpMult: 0.90,
    melodyMult: 1.0,
    vinylMult: 1.15,
  }),
  sunny_campus: Object.freeze({
    id: 'sunny_campus',
    label: 'Bright Campus',
    emoji: '☀️',
    desc: 'Crisp sunlit felt piano',
    progressionKey: 'daylight',
    tempoScale: 0.92,
    lpMult: 1.15,
    melodyMult: 1.08,
    vinylMult: 0.72,
  }),
  golden_chill: Object.freeze({
    id: 'golden_chill',
    label: 'Sunset Chill',
    emoji: '🌇',
    desc: 'Nostalgic vinyl chillhop',
    progressionKey: 'golden_hour',
    tempoScale: 1.0,
    lpMult: 1.02,
    melodyMult: 0.95,
    vinylMult: 1.25,
  }),
  midnight_focus: Object.freeze({
    id: 'midnight_focus',
    label: 'Deep Study',
    emoji: '📚',
    desc: 'Minimalist calm focus pads',
    progressionKey: 'midnight_focus',
    tempoScale: 1.12,
    lpMult: 0.78,
    melodyMult: 0.42,
    vinylMult: 0.85,
  }),
});

export function normalizeLofiChannel(id) {
  const key = String(id || '').trim();
  return LOFI_CHANNELS[key] ? key : 'auto';
}

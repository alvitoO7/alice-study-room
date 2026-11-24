// ============================================================================
// Lo-Fi Music Channels & Chord Progressions (Abyssal Audio Preset Registry)
// ============================================================================

export const ABYSSAL_CHORD_PROGRESSIONS = {
  evening: [
    // Fmaj9 -> Em9 -> Dm9 -> Cmaj9 (warm rainy lo-fi jazz)
    { bass: 87.31, notes: [174.61, 220.0, 261.63, 329.63, 392.0], mel: [523.25, 659.25, 587.33, 440.0] },
    { bass: 82.41, notes: [164.81, 196.0, 246.94, 293.66, 369.99], mel: [493.88, 587.33, 659.25, 392.0] },
    { bass: 73.42, notes: [146.83, 174.61, 220.0, 261.63, 329.63], mel: [440.0, 523.25, 587.33, 659.25] },
    { bass: 65.41, notes: [130.81, 164.81, 196.0, 246.94, 293.66], mel: [523.25, 493.88, 392.0, 329.63] },
  ],
  morning: [
    // Gmaj9 -> Dmaj7 -> Em9 -> Cmaj9 (bright sunlit felt piano)
    { bass: 98.0, notes: [196.0, 246.94, 293.66, 369.99, 440.0], mel: [587.33, 739.99, 659.25, 493.88] },
    { bass: 73.42, notes: [146.83, 220.0, 277.18, 329.63, 369.99], mel: [554.37, 587.33, 659.25, 440.0] },
    { bass: 82.41, notes: [164.81, 196.0, 246.94, 293.66, 369.99], mel: [493.88, 587.33, 739.99, 659.25] },
    { bass: 65.41, notes: [130.81, 196.0, 246.94, 293.66, 329.63], mel: [523.25, 587.33, 659.25, 493.88] },
  ],
  weekend: [
    // Dmaj9 -> Bm9 -> Gmaj9 -> A13sus4 (dreamy golden sunset chillhop)
    { bass: 73.42, notes: [146.83, 185.0, 220.0, 277.18, 329.63], mel: [554.37, 659.25, 587.33, 440.0] },
    { bass: 61.74, notes: [123.47, 185.0, 220.0, 277.18, 293.66], mel: [493.88, 554.37, 587.33, 440.0] },
    { bass: 98.0, notes: [196.0, 246.94, 293.66, 369.99, 440.0], mel: [587.33, 659.25, 739.99, 493.88] },
    { bass: 110.0, notes: [164.81, 220.0, 293.66, 329.63, 369.99], mel: [554.37, 493.88, 440.0, 369.99] },
  ],
  midnight_focus: [
    // Am9 -> Fmaj9 -> Cmaj9 -> G6 (calm deep-study Rhodes pads)
    { bass: 55.0, notes: [110.0, 164.81, 196.0, 246.94, 329.63], mel: [440.0, 392.0, 329.63, 293.66] },
    { bass: 87.31, notes: [174.61, 220.0, 261.63, 329.63, 392.0], mel: [440.0, 392.0, 329.63, 261.63] },
    { bass: 65.41, notes: [130.81, 196.0, 246.94, 293.66, 329.63], mel: [392.0, 440.0, 493.88, 329.63] },
    { bass: 98.0, notes: [196.0, 246.94, 293.66, 329.63, 440.0], mel: [392.0, 329.63, 293.66, 246.94] },
  ],
};

export const LOFI_CHANNELS = Object.freeze({
  auto: Object.freeze({
    id: 'auto',
    label: 'Auto Room',
    emoji: '🪄',
    desc: 'Adapts chords to Evening / Morning / Weekend',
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
    progressionKey: 'evening',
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
    progressionKey: 'morning',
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
    progressionKey: 'weekend',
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

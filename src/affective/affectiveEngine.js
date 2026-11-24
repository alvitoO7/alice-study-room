import {
  EXPRESSIONS,
  PLUTCHIK_EXPRESSIONS,
  EXPRESSION_MAP,
  PERSONALITY_ARCHETYPES,
} from '../character/aliceCatalog.js';

// =========================================================================
// PERSISTENT 8-AXIS PLUTCHIK AFFECTIVE ENGINE (DECAY + REGULATION + MAPPER)
// =========================================================================

export const PLUTCHIK_AXES = [
  'joy', 'trust', 'fear', 'surprise',
  'sadness', 'disgust', 'anger', 'anticipation',
];

export const PLUTCHIK_OPPOSITE_PAIRS = [
  ['joy', 'sadness'],
  ['trust', 'disgust'],
  ['fear', 'anger'],
  ['surprise', 'anticipation'],
];

export const PLUTCHIK_DYADS = [
  { key: 'love', a: 'joy', b: 'trust' },
  { key: 'submission', a: 'trust', b: 'fear' },
  { key: 'awe', a: 'fear', b: 'surprise' },
  { key: 'disappointment', a: 'surprise', b: 'sadness' },
  { key: 'remorse', a: 'sadness', b: 'disgust' },
  { key: 'contempt', a: 'disgust', b: 'anger' },
  { key: 'aggressiveness', a: 'anger', b: 'anticipation' },
  { key: 'optimism', a: 'anticipation', b: 'joy' },
];

export const AXIS_TIER_KEYS = {
  joy: { mild: 'serenity', primary: 'joy', intense: 'ecstasy' },
  trust: { mild: 'acceptance', primary: 'trust', intense: 'admiration' },
  fear: { mild: 'apprehension', primary: 'fear', intense: 'terror' },
  surprise: { mild: 'distraction', primary: 'surprise', intense: 'amazement' },
  sadness: { mild: 'pensiveness', primary: 'sadness', intense: 'grief' },
  disgust: { mild: 'boredom', primary: 'disgust', intense: 'loathing' },
  anger: { mild: 'annoyance', primary: 'anger', intense: 'rage' },
  anticipation: { mild: 'interest', primary: 'anticipation', intense: 'vigilance' },
};

export const ROOM_AFFECTIVE_DELTAS = {
  poke_rapid: { anger: 0.35, trust: -0.08 },
  mug_tap: { trust: 0.15, joy: 0.12, fear: -0.15 },
  lights_off_night: { fear: 0.38, surprise: 0.18 },
  fairy_lights_on: { joy: 0.18, surprise: 0.15 },
  sprint_complete: { joy: 0.25, anticipation: 0.15, trust: 0.10 },
};

export function clamp01(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

export function clampSigned(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-1, Math.min(1, n));
}

export function getBaselineForProfile(profile) {
  const arch = PERSONALITY_ARCHETYPES[profile?.archetype] || PERSONALITY_ARCHETYPES.cozy_study_buddy;
  const src = profile?.baseline_personality || arch.baseline_personality;
  const out = {};
  for (const axis of PLUTCHIK_AXES) {
    out[axis] = clamp01(src[axis] ?? arch.baseline_personality[axis] ?? 0.05);
  }
  return out;
}

export function createInitialAffectiveState(profile = null, nowUnix = Math.floor(Date.now() / 1000)) {
  const base = getBaselineForProfile(profile);
  return {
    user_perception: {
      valence: 0,
      arousal: 0,
      control: 0,
      detected_gew_tag: 'neutral',
      intent: 'general_chat',
      source: 'local_vad',
    },
    ai_internal_mood: { ...base },
    last_updated_unix: nowUnix,
  };
}

export function normalizeAffectiveState(raw, profile = null, nowUnix = Math.floor(Date.now() / 1000)) {
  const init = createInitialAffectiveState(profile, nowUnix);
  if (!raw || typeof raw !== 'object') return init;

  const mood = {};
  for (const axis of PLUTCHIK_AXES) {
    mood[axis] = clamp01(raw.ai_internal_mood?.[axis] ?? init.ai_internal_mood[axis]);
  }
  const up = raw.user_perception || {};
  return {
    user_perception: {
      valence: Number(clampSigned(up.valence ?? 0).toFixed(3)),
      arousal: Number(clampSigned(up.arousal ?? 0).toFixed(3)),
      control: Number(clampSigned(up.control ?? 0).toFixed(3)),
      detected_gew_tag: String(up.detected_gew_tag || 'neutral').slice(0, 32),
      intent: String(up.intent || 'general_chat').slice(0, 32),
      source: String(up.source || 'local_vad').slice(0, 24),
    },
    ai_internal_mood: mood,
    last_updated_unix: Number.isFinite(Number(raw.last_updated_unix)) ? Number(raw.last_updated_unix) : nowUnix,
  };
}

export function applyTimeDecay(aff, profile, nowUnix = Date.now() / 1000) {
  const dtMin = Math.max(0, (nowUnix - (aff.last_updated_unix || nowUnix)) / 60);
  const decayRate = Number.isFinite(Number(profile?.decay_rate)) ? Number(profile.decay_rate) : 0.05;
  const decay = Math.exp(-decayRate * dtMin);
  const mood = aff.ai_internal_mood;
  const base = getBaselineForProfile(profile);

  for (const axis of PLUTCHIK_AXES) {
    const target = base[axis] ?? 0.05;
    mood[axis] = clamp01(target + ((mood[axis] ?? target) - target) * decay);
  }
  return aff;
}

export function applySymmetricOppositeDampening(mood) {
  for (const [a, b] of PLUTCHIK_OPPOSITE_PAIRS) {
    if (mood[a] >= mood[b] && mood[a] > 0.60) {
      mood[b] = clamp01(mood[b] * 0.50);
    } else if (mood[b] > mood[a] && mood[b] > 0.60) {
      mood[a] = clamp01(mood[a] * 0.50);
    }
  }
  return mood;
}

/**
 * Core Layer 2 update:
 * 1. Exponential time decay toward character's baseline personality
 * 2. Complementary VAD regulation + full 8-axis reactive deltas
 * 3. Acute axis hints (disgust jokes, scares, surprises, 3D room interactions)
 * 4. Symmetric 4-pair opposite dampening (order-independent)
 */
export function updateAffectiveState(aff, profile, vad, hints = {}, nowUnix = Date.now() / 1000) {
  applyTimeDecay(aff, profile, nowUnix);
  const mood = aff.ai_internal_mood;

  // Complementary regulation + full 8-axis reactive deltas
  if (vad && typeof vad === 'object') {
    const v = clampSigned(vad.valence ?? 0);
    const a = clampSigned(vad.arousal ?? 0);
    const c = clampSigned(vad.control ?? 0);

    if (v < -0.30) {
      mood.sadness = clamp01(mood.sadness + Math.abs(v) * 0.28);
      mood.trust = clamp01(mood.trust + 0.15);
      if (c < -0.40) {
        // Low V + Low C (Overwhelmed / Helpless): steady trust + structured anticipation
        mood.anticipation = clamp01(mood.anticipation + 0.25);
      } else if (c > 0.35 && a > 0.40) {
        // Low V + High C + High A (Frustrated / Angry in command): assertive solidarity
        mood.anger = clamp01(mood.anger + 0.18);
      } else if (a < -0.40) {
        // Low V + Low A (Drained / Burned out): calm, soothing trust without high arousal
        mood.joy = clamp01(mood.joy + 0.08);
        mood.anticipation = clamp01(mood.anticipation * 0.80);
      }
    } else if (v > 0.30) {
      mood.joy = clamp01(mood.joy + v * 0.35);
      if (a > 0.35) mood.anticipation = clamp01(mood.anticipation + 0.18);
    }
  }

  // Acute axis hints
  if (hints && typeof hints === 'object') {
    for (const [axis, delta] of Object.entries(hints)) {
      if (axis in mood && Number.isFinite(Number(delta))) {
        mood[axis] = clamp01(mood[axis] + Number(delta));
      }
    }
  }

  applySymmetricOppositeDampening(mood);

  if (vad && typeof vad === 'object') {
    aff.user_perception = {
      valence: Number(clampSigned(vad.valence ?? 0).toFixed(3)),
      arousal: Number(clampSigned(vad.arousal ?? 0).toFixed(3)),
      control: Number(clampSigned(vad.control ?? 0).toFixed(3)),
      detected_gew_tag: String(vad.detected_gew_tag || aff.user_perception?.detected_gew_tag || 'neutral'),
      intent: String(vad.intent || aff.user_perception?.intent || 'general_chat'),
      source: String(vad.source || 'local_vad'),
    };
  }
  aff.last_updated_unix = nowUnix;
  return aff;
}

export function applyRoomAffectiveEvent(aff, profile, eventName, nowUnix = Date.now() / 1000) {
  const deltas = ROOM_AFFECTIVE_DELTAS[eventName];
  if (!deltas) return aff;
  return updateAffectiveState(aff, profile, null, deltas, nowUnix);
}

/**
 * Adds a +0.35 acute impulse for a chosen expression (LLM or user reaction)
 * so face & voice stay snappy while carrying emotional afterglow across turns.
 */
export function applyAcuteTurnImpulse(aff, exprKey, amount = 0.35) {
  const mood = aff?.ai_internal_mood;
  if (!mood || !exprKey) return aff;
  const meta = EXPRESSION_MAP[exprKey];
  if (!meta) return aff;

  if (meta.petal && meta.petal in mood) {
    mood[meta.petal] = clamp01(mood[meta.petal] + amount);
  } else if (meta.tier === 'dyad') {
    const dyad = PLUTCHIK_DYADS.find((d) => d.key === exprKey);
    if (dyad) {
      mood[dyad.a] = clamp01(mood[dyad.a] + amount * 0.72);
      mood[dyad.b] = clamp01(mood[dyad.b] + amount * 0.72);
    }
  } else {
    // 5 Signature Desk Poses
    const sigMap = {
      warm: { trust: 0.18, joy: 0.15 },
      happy: { joy: 0.30, trust: 0.12 },
      cozy: { trust: 0.25, joy: 0.16 },
      thinking: { anticipation: 0.22, sadness: 0.08 },
      excited: { joy: 0.32, anticipation: 0.24 },
    };
    const deltas = sigMap[exprKey];
    if (deltas) {
      for (const [axis, d] of Object.entries(deltas)) {
        mood[axis] = clamp01(mood[axis] + d);
      }
    }
  }
  applySymmetricOppositeDampening(mood);
  return aff;
}

/**
 * Layer 3: Unified 37-expression vector mapper.
 * Resolution order:
 *   1. Context / Prop Signature Desk Pose check (cozy, thinking, happy, excited, warm)
 *   2. Primary Dyad check (adjacent petals both >= 0.48 and within 0.16 of each other)
 *   3. Dominant axis intensity tier (mild 0.25-0.44, primary 0.45-0.74, intense >= 0.75)
 */
export function moodToExpressionKey(aff, context = {}) {
  const mood = aff?.ai_internal_mood || {};
  const up = aff?.user_perception || {};

  // 1. Explicit prop / interaction context -> 5 Signature Desk Poses
  if (context.prop === 'selfie') return 'happy';
  if (context.prop === 'mug') return 'cozy';
  if (context.prop === 'laptop' || context.prop === 'notebook') return 'thinking';
  if (context.prop === 'welcome_back') return 'excited';

  // Compute sorted axis strengths
  const ranked = PLUTCHIK_AXES
    .map((axis) => ({ axis, val: clamp01(mood[axis] ?? 0) }))
    .sort((a, b) => b.val - a.val);
  const top = ranked[0];

  // Check intense acute negative/vivid reactions before gentle signature pose overrides
  const hasAcuteNonWarm = ['anger', 'fear', 'disgust', 'surprise', 'sadness'].some(
    (ax) => (mood[ax] ?? 0) >= 0.34
  );

  // Contextual Signature Desk Poses when emotion isn't acutely spiking elsewhere
  if (!hasAcuteNonWarm) {
    if (
      (context.intent === 'tired_unwind' || (context.lateNight && up.arousal <= -0.25)) &&
      (mood.trust ?? 0) >= 0.45
    ) {
      return 'cozy';
    }
    if (
      (context.intent === 'study_stuck' || context.intent === 'exam_prep') &&
      (mood.anticipation ?? 0) >= 0.35 &&
      (mood.joy ?? 0) < 0.72
    ) {
      return 'thinking';
    }
    if (context.intent === 'greeting' && (mood.joy ?? 0) >= 0.55) {
      return (mood.anticipation ?? 0) >= 0.45 ? 'excited' : 'happy';
    }

    // Baseline equilibrium check: when resting near personality baseline with neutral user VAD -> Signature 'warm'
    const base = getBaselineForProfile(context.profile || null);
    let maxDev = 0;
    for (const axis of PLUTCHIK_AXES) {
      maxDev = Math.max(maxDev, Math.abs((mood[axis] ?? 0) - (base[axis] ?? 0)));
    }
    const neutralUser = Math.abs(up.valence ?? 0) < 0.22 && Math.abs(up.arousal ?? 0) < 0.35;
    if (maxDev < 0.10 && neutralUser) {
      return 'warm';
    }
  }

  // 2. Primary Dyad Check: adjacent Plutchik petals both >= 0.48 (love requires >= 0.68 joy & >= 0.70 trust) and within 0.16
  let bestDyad = null;
  let bestDyadScore = 0;
  for (const d of PLUTCHIK_DYADS) {
    const va = clamp01(mood[d.a] ?? 0);
    const vb = clamp01(mood[d.b] ?? 0);
    const minA = d.key === 'love' ? 0.68 : 0.48;
    const minB = d.key === 'love' ? 0.70 : 0.48;
    if (va >= minA && vb >= minB && Math.abs(va - vb) <= 0.16) {
      const pairAvg = (va + vb) * 0.5;
      if (top.val <= Math.max(va, vb) + 0.12 && pairAvg > bestDyadScore) {
        bestDyadScore = pairAvg;
        bestDyad = d.key;
      }
    }
  }
  if (bestDyad) return bestDyad;

  // 3. Calm low-amplitude equilibrium -> Signature 'warm' pose
  if (!hasAcuteNonWarm && top.val < 0.45 && (mood.trust ?? 0) >= 0.35 && (mood.joy ?? 0) >= 0.25) {
    return 'warm';
  }

  // 4. Dominant axis intensity tier
  if (!top || top.val < 0.25) return 'warm';
  const tiers = AXIS_TIER_KEYS[top.axis];
  if (!tiers) return 'warm';
  if (top.val >= 0.75) return tiers.intense;
  if (top.val >= 0.45) return tiers.primary;
  return tiers.mild;
}

/**
 * Layer 4: Vector-to-Prompt Behavioral Translator.
 * Translates active affective thresholds into 2-4 concise behavioral directives.
 * NEVER injects raw float numbers into the prompt.
 */
export function translateAffectToDirectives(aff, profile = null, { maxDirectives = 4 } = {}) {
  const mood = aff?.ai_internal_mood || {};
  const up = aff?.user_perception || {};
  const directives = [];

  // User VAD complementary guidance first (highest impact on tone)
  if (up.valence < -0.30 && up.control < -0.40) {
    directives.push('The user feels overwhelmed or stuck; stay steady and reassuring, validate briefly, and offer one small, concrete next step.');
  } else if (up.valence < -0.30 && up.control > 0.35 && up.arousal > 0.35) {
    directives.push('The user is frustrated yet driven; skip soft pity and match their energy with crisp, direct problem-solving solidarity.');
  } else if (up.valence < -0.25 && up.arousal < -0.40) {
    directives.push('The user feels drained; use soft, low-pressure warmth and encourage rest without assigning chores.');
  } else if (up.valence > 0.45 && up.arousal > 0.40) {
    directives.push('The user is celebrating or energized; match their excitement enthusiastically and highlight their win.');
  }

  // Companion internal Plutchik momentum directives
  if ((mood.anger ?? 0) >= 0.40) {
    directives.push('Carry a sharp, witty edge or playful annoyance while staying supportive.');
  } else if ((mood.fear ?? 0) >= 0.38) {
    directives.push('Show jumpy, alert caution and check in on safety or unsettling details.');
  } else if ((mood.disgust ?? 0) >= 0.38) {
    directives.push('React with vivid playful distaste or mock-horror at whatever grossed you out.');
  } else if ((mood.surprise ?? 0) >= 0.42) {
    directives.push('Lean into genuine amazement and curious follow-up questions.');
  } else if ((mood.sadness ?? 0) >= 0.38) {
    directives.push('Speak tenderly with gentle empathy and unhurried listening.');
  }

  if ((mood.trust ?? 0) >= 0.72 && (mood.joy ?? 0) >= 0.68) {
    directives.push('Express genuine fondness, emotional closeness, and encouraging warmth.');
  } else if ((mood.anticipation ?? 0) >= 0.50) {
    directives.push('Keep forward momentum with curious, focused next-step energy.');
  }

  // Archetype voice flavor
  const archId = profile?.archetype || 'cozy_study_buddy';
  if (archId === 'calm_counselor') {
    directives.push('Maintain a grounded, patient, low-arousal cadence.');
  } else if (archId === 'energetic_sidekick') {
    directives.push('Keep phrasing punchy, upbeat, and lively.');
  } else {
    directives.push('Keep a warm, expressive, witty study-desk companion tone.');
  }

  // Deduplicate and cap to requested count (2 for compact local models, up to 4 for full cloud models)
  const unique = Array.from(new Set(directives));
  return unique.slice(0, Math.max(1, maxDirectives));
}

/**
 * Post-turn hybrid reconciliation: blends LLM-refined user_vad (when supplied)
 * to catch deadpan sarcasm or zero-keyword subtext, and applies an acute turn impulse
 * for the chosen expression.
 */
export function reconcileTurnAffect(aff, profile, llmUserVad = null, chosenExpr = null, nowUnix = Date.now() / 1000) {
  if (llmUserVad && typeof llmUserVad === 'object') {
    const hasNumeric = Number.isFinite(Number(llmUserVad.valence))
      || Number.isFinite(Number(llmUserVad.arousal))
      || Number.isFinite(Number(llmUserVad.control));
    if (hasNumeric) {
      const refined = {
        valence: clampSigned(llmUserVad.valence ?? aff.user_perception?.valence ?? 0),
        arousal: clampSigned(llmUserVad.arousal ?? aff.user_perception?.arousal ?? 0),
        control: clampSigned(llmUserVad.control ?? aff.user_perception?.control ?? 0),
        detected_gew_tag: String(llmUserVad.gew_tag || llmUserVad.detected_gew_tag || aff.user_perception?.detected_gew_tag || 'neutral').slice(0, 32),
        intent: aff.user_perception?.intent || 'general_chat',
        source: 'llm_reconciled',
      };
      updateAffectiveState(aff, profile, refined, {}, nowUnix);
    }
  }
  if (chosenExpr && EXPRESSION_MAP[chosenExpr]) {
    applyAcuteTurnImpulse(aff, chosenExpr, 0.35);
    aff.last_updated_unix = nowUnix;
  }
  return aff;
}

export const ALL_EXPRESSION_COUNT = EXPRESSIONS.length + PLUTCHIK_EXPRESSIONS.length;

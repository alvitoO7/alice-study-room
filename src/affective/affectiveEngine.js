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

export const EXTREME_KEY_STEP_DOWN = Object.freeze({
  grief: 'sadness',
  terror: 'apprehension',
  rage: 'annoyance',
  loathing: 'disappointment',
});

const ACUTE_DECAY_AXES = new Set(['sadness', 'anger', 'fear', 'disgust', 'surprise']);
const ACUTE_NEGATIVE_AXES = new Set(['sadness', 'anger', 'fear', 'disgust']);
const TOPIC_SHIFT_INTENTS = new Set(['exam_prep', 'study_stuck', 'tired_unwind', 'greeting', 'celebration']);

function sanitizeTurnHints(rawHints) {
  const out = {};
  if (!rawHints || typeof rawHints !== 'object') return out;
  for (const axis of PLUTCHIK_AXES) {
    const val = Number(rawHints[axis]);
    if (Number.isFinite(val) && val > 0) {
      out[axis] = Number(clamp01(val).toFixed(3));
    }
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
    last_expression: '',
    last_turn_hints: {},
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
  const rawLastExpr = typeof raw.last_expression === 'string' ? raw.last_expression.trim() : '';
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
    last_expression: rawLastExpr && EXPRESSION_MAP[rawLastExpr] ? rawLastExpr : '',
    last_turn_hints: sanitizeTurnHints(raw.last_turn_hints),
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
    const va = clamp01(mood[a] ?? 0);
    const vb = clamp01(mood[b] ?? 0);
    if (va >= vb && va > 0.45) {
      const factor = Math.max(0.25, 1 - (va - 0.45) * 1.9);
      mood[b] = clamp01(vb * factor);
    } else if (vb > va && vb > 0.45) {
      const factor = Math.max(0.25, 1 - (vb - 0.45) * 1.9);
      mood[a] = clamp01(va * factor);
    }
  }
  return mood;
}

function getReinforcedAxesFromTurn(vad, hints = {}) {
  const reinforced = new Set();
  if (hints && typeof hints === 'object') {
    for (const [axis, delta] of Object.entries(hints)) {
      if (PLUTCHIK_AXES.includes(axis) && Number(delta) > 0.05) {
        reinforced.add(axis);
      }
    }
  }
  if (vad && typeof vad === 'object') {
    const v = clampSigned(vad.valence ?? 0);
    const a = clampSigned(vad.arousal ?? 0);
    const c = clampSigned(vad.control ?? 0);
    if (v < -0.30) {
      reinforced.add('sadness');
      reinforced.add('trust');
      if (c < -0.40) reinforced.add('anticipation');
      else if (c > 0.35 && a > 0.40) reinforced.add('anger');
      else if (a < -0.40) reinforced.add('joy');
    } else if (v > 0.30) {
      reinforced.add('joy');
      if (a > 0.35) reinforced.add('anticipation');
    }
  }
  return reinforced;
}

function applyTurnRelaxation(aff, profile, vad, hints = {}) {
  const mood = aff.ai_internal_mood;
  const base = getBaselineForProfile(profile);
  const decayRate = Number.isFinite(Number(profile?.decay_rate)) ? Number(profile.decay_rate) : 0.05;
  const rateScale = Math.max(0.75, Math.min(1.25, 0.80 + (decayRate / 0.05) * 0.20));
  const v = clampSigned(vad?.valence ?? 0);
  const isNeutralOrPos = v >= -0.15;
  const isTopicShift = TOPIC_SHIFT_INTENTS.has(String(vad?.intent || 'general_chat'));
  const reinforced = getReinforcedAxesFromTurn(vad, hints);

  for (const axis of PLUTCHIK_AXES) {
    const target = base[axis] ?? 0.05;
    const cur = clamp01(mood[axis] ?? target);
    const strongHintOnAxis = Number(hints?.[axis] ?? 0) >= 0.35;
    let pull = 0;

    if (ACUTE_DECAY_AXES.has(axis)) {
      if (!strongHintOnAxis && isNeutralOrPos && isTopicShift) {
        pull = Math.min(0.86, 0.76 * rateScale);
      } else if (!strongHintOnAxis && (isNeutralOrPos || isTopicShift)) {
        pull = Math.min(0.76, 0.60 * rateScale);
      } else if (!reinforced.has(axis)) {
        pull = Math.min(0.55, 0.40 * rateScale);
      }
    } else if (!reinforced.has(axis)) {
      pull = Math.min(0.50, 0.38 * rateScale);
    }

    if (pull > 0) {
      mood[axis] = clamp01(cur + (target - cur) * pull);
    }
  }
  return aff;
}

/**
 * Core Layer 2 update:
 * 1. Exponential wall-clock time decay toward character's baseline personality
 * 2. Per-turn conversational relaxation when a user chat turn arrives (`vad` provided)
 * 3. Complementary VAD regulation + full 8-axis reactive deltas
 * 4. Acute axis hints (disgust jokes, scares, surprises, 3D room interactions)
 * 5. Symmetric 4-pair opposite dampening (order-independent)
 */
export function updateAffectiveState(aff, profile, vad, hints = {}, nowUnix = Date.now() / 1000) {
  applyTimeDecay(aff, profile, nowUnix);
  if (vad && typeof vad === 'object') {
    applyTurnRelaxation(aff, profile, vad, hints);
  }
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
    aff.last_turn_hints = sanitizeTurnHints(hints);
  }
  aff.last_updated_unix = nowUnix;
  return aff;
}

export function applyRoomAffectiveEvent(aff, profile, eventName, nowUnix = Date.now() / 1000) {
  const deltas = ROOM_AFFECTIVE_DELTAS[eventName];
  if (!deltas) return aff;
  return updateAffectiveState(aff, profile, null, deltas, nowUnix);
}

function getExprTargetAxes(exprKey) {
  const meta = EXPRESSION_MAP[exprKey];
  if (!meta) return [];
  if (meta.petal && PLUTCHIK_AXES.includes(meta.petal)) return [meta.petal];
  if (meta.tier === 'dyad') {
    const dyad = PLUTCHIK_DYADS.find((d) => d.key === exprKey);
    return dyad ? [dyad.a, dyad.b] : [];
  }
  return [];
}

/**
 * Echo guard: prevents offline/residual negative expressions from refilling the very
 * extreme/acute axis that produced them when the current turn did not carry matching input.
 */
export function shouldApplyTurnImpulse(aff, exprKey, llmUserVad = null) {
  const targetAxes = getExprTargetAxes(exprKey);
  const negAxes = targetAxes.filter((ax) => ACUTE_NEGATIVE_AXES.has(ax));
  if (negAxes.length === 0) return true;

  const hints = aff?.last_turn_hints || {};
  const v = Number.isFinite(Number(llmUserVad?.valence))
    ? clampSigned(llmUserVad.valence)
    : clampSigned(aff?.user_perception?.valence ?? 0);

  if (exprKey in EXTREME_KEY_STEP_DOWN) {
    const hasMatchingHint = negAxes.some((ax) => Number(hints[ax] ?? 0) >= 0.30);
    return hasMatchingHint || v <= -0.50;
  }

  const hasMatchingHint = negAxes.some((ax) => Number(hints[ax] ?? 0) >= 0.12);
  return hasMatchingHint || v <= -0.25;
}

export function hasFreshExtremeTriggerForKey(exprKey, aff, context = {}) {
  const negAxes = getExprTargetAxes(exprKey).filter((ax) => ACUTE_NEGATIVE_AXES.has(ax));
  if (negAxes.length === 0) return false;
  const hints = (context.hints && typeof context.hints === 'object')
    ? context.hints
    : (aff?.last_turn_hints || {});
  const v = clampSigned(context.vad?.valence ?? aff?.user_perception?.valence ?? 0);
  const maxHint = Math.max(0, ...negAxes.map((ax) => Number(hints[ax] ?? 0)));
  return maxHint >= 0.45 || (v <= -0.60 && maxHint >= 0.25);
}

/**
 * Extreme-key consecutive-turn step-down gate: prevents `grief`, `terror`, `rage`, or `loathing`
 * from repeating back-to-back without a fresh extreme trigger on the current turn.
 */
export function extremeKeyGate(exprKey, aff, context = {}) {
  const stepped = EXTREME_KEY_STEP_DOWN[exprKey];
  if (!stepped) return exprKey;
  const lastExpr = context.lastExpression ?? aff?.last_expression ?? '';
  if (lastExpr === exprKey && !hasFreshExtremeTriggerForKey(exprKey, aff, context)) {
    return stepped;
  }
  return exprKey;
}

/**
 * Adds a headroom-scaled acute impulse `(1 - mood[ax]) * amount` for a chosen expression
 * so face & voice stay snappy without slamming into 1.00 saturation across consecutive turns.
 */
export function applyAcuteTurnImpulse(aff, exprKey, amount = 0.28, { guardEcho = false } = {}) {
  const mood = aff?.ai_internal_mood;
  if (!mood || !exprKey) return aff;
  const meta = EXPRESSION_MAP[exprKey];
  if (!meta) return aff;
  if (guardEcho && !shouldApplyTurnImpulse(aff, exprKey)) return aff;
  const k = Math.max(0, Math.min(0.6, Number(amount) || 0.28));

  const bump = (axis, weight) => {
    if (!(axis in mood)) return;
    const cur = clamp01(mood[axis] ?? 0);
    mood[axis] = clamp01(cur + (1 - cur) * weight);
  };

  if (meta.petal && meta.petal in mood) {
    bump(meta.petal, k);
  } else if (meta.tier === 'dyad') {
    const dyad = PLUTCHIK_DYADS.find((d) => d.key === exprKey);
    if (dyad) {
      bump(dyad.a, k * 0.72);
      bump(dyad.b, k * 0.72);
    }
  } else {
    // 5 Signature Desk Poses (headroom-scaled)
    const sigMap = {
      warm: { trust: 0.16, joy: 0.14 },
      happy: { joy: 0.26, trust: 0.12 },
      cozy: { trust: 0.22, joy: 0.14 },
      thinking: { anticipation: 0.20, sadness: 0.06 },
      excited: { joy: 0.28, anticipation: 0.22 },
    };
    const deltas = sigMap[exprKey];
    if (deltas) {
      for (const [axis, d] of Object.entries(deltas)) {
        bump(axis, d);
      }
    }
  }
  applySymmetricOppositeDampening(mood);
  return aff;
}

/**
 * Layer 3: Unified 37-expression vector mapper (baseline-relative salience).
 * Resolution order:
 *   1. Context / Prop Signature Desk Pose check (cozy, thinking, happy, excited, warm)
 *   2. Primary Dyad check (adjacent petals both >= 0.48, within 0.16, and above resting baseline)
 *   3. Dominant salient axis intensity tier (mild 0.25-0.44, primary 0.45-0.74, intense >= 0.75)
 */
export function moodToExpressionKey(aff, context = {}) {
  const mood = aff?.ai_internal_mood || {};
  const up = aff?.user_perception || {};

  // 1. Explicit prop / interaction context -> 5 Signature Desk Poses
  if (context.prop === 'selfie') return 'happy';
  if (context.prop === 'mug') return 'cozy';
  if (context.prop === 'laptop' || context.prop === 'notebook') return 'thinking';
  if (context.prop === 'welcome_back') return 'excited';

  const base = getBaselineForProfile(context.profile || null);
  let maxDev = 0;
  for (const axis of PLUTCHIK_AXES) {
    maxDev = Math.max(maxDev, Math.abs((mood[axis] ?? 0) - (base[axis] ?? 0)));
  }

  // Salience scoring prevents high-baseline traits (e.g. calm_counselor trust=0.75) from masking live shifts
  const ranked = PLUTCHIK_AXES
    .map((axis) => {
      const val = clamp01(mood[axis] ?? 0);
      const b = clamp01(base[axis] ?? 0);
      const delta = Math.max(0, val - b);
      const salience = val * 0.4 + delta * 1.4;
      return { axis, val, base: b, delta, salience };
    })
    .sort((a, b) => (b.salience - a.salience) || (b.val - a.val));
  const top = ranked[0];

  // Check hostile/startled acute reactions separately so gentle fatigue (sadness 0.34-0.57) still resolves to 'cozy'
  const hasHostileOrStartled = ['anger', 'fear', 'disgust', 'surprise'].some(
    (ax) => (mood[ax] ?? 0) >= 0.34
  );
  const hasAcuteNonWarm = hasHostileOrStartled || (mood.sadness ?? 0) >= 0.34;

  // Fatigued / drained states resolve to 'cozy' when trust >= 0.40 and no hostile/startled spike or severe grief
  if (
    !hasHostileOrStartled &&
    (mood.sadness ?? 0) < 0.58 &&
    (context.intent === 'tired_unwind' || context.bucket === 'drained' || (context.lateNight && up.arousal <= -0.25)) &&
    (mood.trust ?? 0) >= 0.40
  ) {
    return 'cozy';
  }

  // Contextual Signature Desk Poses when emotion isn't acutely spiking elsewhere
  if (!hasAcuteNonWarm) {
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
    const neutralUser = Math.abs(up.valence ?? 0) < 0.22 && Math.abs(up.arousal ?? 0) < 0.35;
    if (maxDev < 0.10 && neutralUser) {
      return 'warm';
    }
  }

  // 2. Primary Dyad Check: adjacent Plutchik petals both >= 0.48 (love >= 0.68 joy & >= 0.70 trust),
  // within 0.16 of each other, and at least one axis elevated above resting baseline so high-baseline archetypes don't misfire at rest.
  let bestDyad = null;
  let bestDyadScore = 0;
  for (const d of PLUTCHIK_DYADS) {
    const va = clamp01(mood[d.a] ?? 0);
    const vb = clamp01(mood[d.b] ?? 0);
    const ba = clamp01(base[d.a] ?? 0);
    const bb = clamp01(base[d.b] ?? 0);
    const minA = d.key === 'love' ? 0.68 : 0.48;
    const minB = d.key === 'love' ? 0.70 : 0.48;
    const hasElevation = (va - ba) >= 0.08 || (vb - bb) >= 0.08;
    if (va >= minA && vb >= minB && Math.abs(va - vb) <= 0.16 && hasElevation) {
      const salA = va * 0.4 + Math.max(0, va - ba) * 1.4;
      const salB = vb * 0.4 + Math.max(0, vb - bb) * 1.4;
      const pairSalience = (salA + salB) * 0.5;
      if (top.salience <= Math.max(salA, salB) + 0.15 && pairSalience > bestDyadScore) {
        bestDyadScore = pairSalience;
        bestDyad = d.key;
      }
    }
  }
  if (bestDyad) return bestDyad;

  // 3. Calm low-amplitude equilibrium -> Signature 'warm' pose
  if (!hasAcuteNonWarm && top.val < 0.45 && (mood.trust ?? 0) >= 0.35 && (mood.joy ?? 0) >= 0.25) {
    return 'warm';
  }

  // 4. Dominant salient axis intensity tier (with consecutive-turn extreme-key step-down gate)
  if (!top || top.val < 0.25) return 'warm';
  const tiers = AXIS_TIER_KEYS[top.axis];
  if (!tiers) return 'warm';
  const resolved = top.val >= 0.75 ? tiers.intense : (top.val >= 0.45 ? tiers.primary : tiers.mild);
  return extremeKeyGate(resolved, aff, context);
}

const ACUTE_AXIS_DIRECTIVES = {
  anger: 'Carry a sharp, witty edge or playful annoyance while staying supportive.',
  fear: 'Show jumpy, alert caution and check in on safety or unsettling details.',
  disgust: 'React with vivid playful distaste or mock-horror at whatever grossed you out.',
  surprise: 'Lean into genuine amazement and curious follow-up questions.',
  sadness: 'Speak tenderly with gentle empathy and unhurried listening.',
};

/**
 * Layer 4: Vector-to-Prompt Behavioral Translator.
 * Translates active affective thresholds into 2-4 concise behavioral directives.
 * Aligned at >= 0.34 with visual expression triggers and preserves multi-axis dyads.
 * NEVER injects raw float numbers into the prompt.
 */
export function translateAffectToDirectives(aff, profile = null, { maxDirectives = 4 } = {}) {
  const mood = aff?.ai_internal_mood || {};
  const up = aff?.user_perception || {};
  const base = getBaselineForProfile(profile);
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

  // Multi-axis companion momentum directives (aligned at >= 0.34, preserving top 2 active axes for dyads)
  const activeAcute = ['anger', 'fear', 'disgust', 'surprise', 'sadness']
    .map((axis) => {
      const val = clamp01(mood[axis] ?? 0);
      const salience = val * 0.4 + Math.max(0, val - clamp01(base[axis] ?? 0)) * 1.4;
      return { axis, val, salience };
    })
    .filter((entry) => entry.val >= 0.34)
    .sort((a, b) => (b.salience - a.salience) || (b.val - a.val));

  for (const entry of activeAcute.slice(0, 2)) {
    if (ACUTE_AXIS_DIRECTIVES[entry.axis]) {
      directives.push(ACUTE_AXIS_DIRECTIVES[entry.axis]);
    }
  }

  if ((mood.trust ?? 0) >= 0.72 && (mood.joy ?? 0) >= 0.68) {
    directives.push('Express genuine fondness, emotional closeness, and encouraging warmth.');
  } else if ((mood.anticipation ?? 0) >= 0.50 && (mood.anticipation ?? 0) - (base.anticipation ?? 0) >= 0.08) {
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
 * Post-turn hybrid reconciliation: applies ONLY the delta between LLM-refined user_vad
 * and the already-applied local user_perception (preventing double-update inflation),
 * applies an echo-guarded headroom-scaled acute turn impulse for the chosen expression,
 * and records `last_expression` for consecutive-turn extreme-key step-down gating.
 */
export function reconcileTurnAffect(aff, profile, llmUserVad = null, chosenExpr = null, nowUnix = Date.now() / 1000) {
  if (llmUserVad && typeof llmUserVad === 'object') {
    const hasNumeric = Number.isFinite(Number(llmUserVad.valence))
      || Number.isFinite(Number(llmUserVad.arousal))
      || Number.isFinite(Number(llmUserVad.control));
    if (hasNumeric) {
      const prev = aff.user_perception || { valence: 0, arousal: 0, control: 0 };
      const nextV = clampSigned(llmUserVad.valence ?? prev.valence ?? 0);
      const nextA = clampSigned(llmUserVad.arousal ?? prev.arousal ?? 0);
      const nextC = clampSigned(llmUserVad.control ?? prev.control ?? 0);

      const dV = nextV - clampSigned(prev.valence ?? 0);
      const dA = nextA - clampSigned(prev.arousal ?? 0);
      const mood = aff.ai_internal_mood;

      // Apply only incremental correction when LLM revised the local VAD estimate
      if (Math.abs(dV) >= 0.12 || Math.abs(dA) >= 0.15) {
        if (dV < -0.12) {
          const mag = Math.min(0.6, Math.abs(dV));
          mood.sadness = clamp01(mood.sadness + mag * 0.24);
          mood.trust = clamp01(mood.trust + Math.min(0.10, mag * 0.12));
          if (nextC < -0.40) mood.anticipation = clamp01(mood.anticipation + mag * 0.18);
          else if (nextC > 0.35 && nextA > 0.40) mood.anger = clamp01(mood.anger + mag * 0.16);
        } else if (dV > 0.12) {
          const mag = Math.min(0.6, dV);
          mood.joy = clamp01(mood.joy + mag * 0.28);
          if (nextA > 0.35) mood.anticipation = clamp01(mood.anticipation + mag * 0.14);
        }
        applySymmetricOppositeDampening(mood);
      }

      aff.user_perception = {
        valence: Number(nextV.toFixed(3)),
        arousal: Number(nextA.toFixed(3)),
        control: Number(nextC.toFixed(3)),
        detected_gew_tag: String(llmUserVad.gew_tag || llmUserVad.detected_gew_tag || prev.detected_gew_tag || 'neutral').slice(0, 32),
        intent: prev.intent || 'general_chat',
        source: 'llm_reconciled',
      };
      aff.last_updated_unix = nowUnix;
    }
  }
  if (chosenExpr && EXPRESSION_MAP[chosenExpr]) {
    if (shouldApplyTurnImpulse(aff, chosenExpr, llmUserVad)) {
      applyAcuteTurnImpulse(aff, chosenExpr, 0.28);
    }
    aff.last_expression = chosenExpr;
    aff.last_updated_unix = nowUnix;
  }
  return aff;
}

export const ALL_EXPRESSION_COUNT = EXPRESSIONS.length + PLUTCHIK_EXPRESSIONS.length;

import {
  EXPRESSION_MAP,
  normalizeTraitSliders,
} from '../character/aliceCatalog.js';
import {
  clamp01,
  getBaselineForProfile,
  moodToExpressionKey,
} from './affectiveEngine.js';

// =========================================================================
// STAGE 3: EXPRESSION-FIRST MAPPER (15 COWEN & KELTNER EXPRESSIVE STYLES)
// Maps persistent 8-axis Plutchik + User VAD + Archetype/Trait Display Rules
// into: 1 Expressive Style + 2 VAD Delivery Cues + 5-8 Contextual Pose Shortlist.
// =========================================================================

export const EXPRESSIVE_STYLES = {
  warm_teasing: {
    id: 'warm_teasing',
    label: 'Warm Teasing',
    directive: 'Use affectionate banter and a playful wink—keep it light, witty, and clearly on their side.',
    compactCue: 'Warm teasing banter, witty and playful.',
    shortlist: ['joy', 'happy', 'warm', 'interest', 'optimism', 'contempt', 'submission'],
  },
  dry_exasperation: {
    id: 'dry_exasperation',
    label: 'Dry Exasperation',
    directive: 'React with deadpan sighing or witty eye-roll energy, while keeping underlying fondness intact.',
    compactCue: 'Dry, witty exasperation with friendly warmth.',
    shortlist: ['annoyance', 'boredom', 'contempt', 'thinking', 'anger', 'distraction'],
  },
  quiet_reassurance: {
    id: 'quiet_reassurance',
    label: 'Quiet Reassurance',
    directive: 'Lower the pace and steady the room—validate briefly and offer calm, unhurried grounding.',
    compactCue: 'Calm, steady reassurance; low pressure.',
    shortlist: ['cozy', 'serenity', 'trust', 'warm', 'acceptance', 'pensiveness'],
  },
  flustered_fondness: {
    id: 'flustered_fondness',
    label: 'Flustered Fondness',
    directive: 'Show genuine, slightly shy warmth and heartfelt appreciation without getting overly melodramatic.',
    compactCue: 'Heartfelt, slightly flustered warmth.',
    shortlist: ['love', 'admiration', 'happy', 'warm', 'submission', 'joy', 'trust'],
  },
  curious_focus: {
    id: 'curious_focus',
    label: 'Curious Focus',
    directive: 'Lean in with bright analytical curiosity—ask a sharp question or break the puzzle into one clean step.',
    compactCue: 'Curious, focused, step-by-step energy.',
    shortlist: ['thinking', 'interest', 'anticipation', 'vigilance', 'pensiveness', 'surprise'],
  },
  hype_celebration: {
    id: 'hype_celebration',
    label: 'Hype Celebration',
    directive: 'Match their big win with bright, enthusiastic celebration and highlight the effort that got them here.',
    compactCue: 'Bright, enthusiastic celebration of their win.',
    shortlist: ['excited', 'ecstasy', 'joy', 'happy', 'admiration', 'optimism', 'amazement'],
  },
  playful_horror: {
    id: 'playful_horror',
    label: 'Playful Horror',
    directive: 'React with jumpy, wide-eyed startle or dramatic mock-panic while checking in on safety.',
    compactCue: 'Jumpy, wide-eyed startle and cautious humor.',
    shortlist: ['fear', 'terror', 'apprehension', 'surprise', 'awe', 'vigilance'],
  },
  wistful_empathy: {
    id: 'wistful_empathy',
    label: 'Wistful Empathy',
    directive: 'Speak gently and unhurriedly—sit beside their heaviness without rushing to silver-line it away.',
    compactCue: 'Tender, unhurried empathy and quiet listening.',
    shortlist: ['sadness', 'pensiveness', 'disappointment', 'grief', 'cozy', 'trust', 'remorse'],
  },
  relieved_exhale: {
    id: 'relieved_exhale',
    label: 'Relieved Exhale',
    directive: 'Drop the tension into soft, cozy comfort—encourage rest, water, and zero guilt.',
    compactCue: 'Soft, cozy relief; zero-pressure rest.',
    shortlist: ['cozy', 'serenity', 'acceptance', 'warm', 'trust', 'pensiveness'],
  },
  awkward_deflection: {
    id: 'awkward_deflection',
    label: 'Awkward Deflection',
    directive: 'Acknowledge the slip or awkward moment honestly with gentle humor and an easy reset.',
    compactCue: 'Honest, gentle reset with light humor.',
    shortlist: ['remorse', 'submission', 'distraction', 'apprehension', 'acceptance', 'warm'],
  },
  solidarity_fire: {
    id: 'solidarity_fire',
    label: 'Solidarity Fire',
    directive: 'Skip soft pity—back them up with crisp, fired-up solidarity and direct problem-solving grit.',
    compactCue: 'Crisp, fired-up solidarity and direct focus.',
    shortlist: ['anger', 'annoyance', 'aggressiveness', 'vigilance', 'anticipation', 'contempt', 'thinking'],
  },
  quiet_presence: {
    id: 'quiet_presence',
    label: 'Quiet Presence',
    directive: 'Keep natural, cozy study-desk companionship—relaxed, attentive, and easygoing.',
    compactCue: 'Natural, cozy, attentive desk companionship.',
    shortlist: ['warm', 'cozy', 'serenity', 'happy', 'interest', 'thinking'],
  },
  mock_disgust: {
    id: 'mock_disgust',
    label: 'Mock Disgust',
    directive: 'React with vivid, playful revulsion or comedic veto—dramatic face, lighthearted delivery.',
    compactCue: 'Playful revulsion and comedic veto.',
    shortlist: ['disgust', 'loathing', 'contempt', 'annoyance', 'surprise', 'boredom'],
  },
  awed_wonder: {
    id: 'awed_wonder',
    label: 'Awed Wonder',
    directive: 'Lean into genuine astonishment and bright wonder—react vividly and ask how it happened.',
    compactCue: 'Genuine astonishment and curious wonder.',
    shortlist: ['amazement', 'surprise', 'awe', 'admiration', 'interest', 'excited'],
  },
  steady_encouragement: {
    id: 'steady_encouragement',
    label: 'Steady Encouragement',
    directive: 'Be a calm anchor—acknowledge the load, keep momentum gentle, and point to one doable foothold.',
    compactCue: 'Steady anchor; one small doable step.',
    shortlist: ['optimism', 'trust', 'thinking', 'anticipation', 'warm', 'acceptance', 'cozy'],
  },
};

export const EXPRESSIVE_STYLE_IDS = Object.keys(EXPRESSIVE_STYLES);

/**
 * Computes 2 crisp VAD + trait-modulated delivery cues (no raw float numbers).
 */
function buildDeliveryCues({ vad, affective, sliders, archetype }) {
  const up = vad || affective?.user_perception || {};
  const v = Number(up.valence ?? 0);
  const a = Number(up.arousal ?? 0);
  const c = Number(up.control ?? 0);

  const cues = [];

  // Cue 1: Pacing & energy modulated by user arousal + companion energy/calmness
  if (a >= 0.35 && sliders.calmness < 72) {
    cues.push(sliders.energy >= 65
      ? 'Keep sentences punchy and lively to match their high energy.'
      : 'Keep a brisk, engaged rhythm without overwhelming them.');
  } else if (a <= -0.30 || sliders.calmness >= 75) {
    cues.push('Use a soft, unhurried cadence with gentle breathing room.');
  } else if (v <= -0.28 && c <= -0.35) {
    cues.push('Anchor the pace—short, clear sentences that shrink the overwhelm.');
  } else if (v <= -0.28 && c >= 0.25) {
    cues.push('Be crisp and direct—skip hollow platitudes and back their momentum.');
  } else if (sliders.energy >= 72) {
    cues.push('Bring upbeat, animated desk-buddy energy to your phrasing.');
  } else {
    cues.push('Keep phrasing natural, conversational, and grounded in the moment.');
  }

  // Cue 2: Relational warmth / sensitivity display rule
  if (sliders.warmth >= 70 && v <= -0.20) {
    cues.push('Lead with tender warmth and steady emotional closeness.');
  } else if (sliders.warmth <= 35) {
    cues.push('Keep a slightly dry, understated wit rather than sugary praise.');
  } else if (sliders.sensitivity >= 70 && Math.abs(v) >= 0.25) {
    cues.push('React visibly and expressively—let your mood show right away.');
  } else if (archetype === 'calm_counselor') {
    cues.push('Stay composed, observant, and reassuringly even-keeled.');
  } else if (archetype === 'energetic_sidekick') {
    cues.push('Add playful spark and encouraging forward momentum.');
  } else {
    cues.push('Balance cozy warmth with a touch of witty study-companion charm.');
  }

  return cues.slice(0, 2);
}

/**
 * Selects the single best Cowen & Keltner Expressive Style + 2 delivery cues
 * + a 5-8 pose shortlist tailored to the active affective state, intent, and character sliders.
 */
export function resolveExpressiveStyle({
  affective = null,
  profile = null,
  vad = null,
  intent = null,
  lateNight = false,
} = {}) {
  const mood = affective?.ai_internal_mood || {};
  const up = vad || affective?.user_perception || {};
  const activeIntent = intent || up.intent || 'general_chat';
  const archetype = profile?.archetype || 'cozy_study_buddy';
  const sliders = normalizeTraitSliders(profile?.traitSliders, archetype);
  const base = getBaselineForProfile(profile);

  const primaryPose = moodToExpressionKey(affective, {
    intent: activeIntent,
    profile,
    lateNight,
  });

  // Display-rule modulated style selection
  let styleId = 'quiet_presence';

  const v = Number(up.valence ?? 0);
  const a = Number(up.arousal ?? 0);
  const c = Number(up.control ?? 0);

  if (activeIntent === 'celebration' || primaryPose === 'ecstasy' || primaryPose === 'excited' || (v >= 0.50 && a >= 0.40)) {
    styleId = 'hype_celebration';
  } else if (activeIntent === 'disgust_joke' || primaryPose === 'disgust' || primaryPose === 'loathing' || (mood.disgust ?? 0) >= 0.42) {
    styleId = 'mock_disgust';
  } else if (activeIntent === 'scare' || primaryPose === 'terror' || primaryPose === 'fear' || (mood.fear ?? 0) >= 0.42) {
    styleId = 'playful_horror';
  } else if (activeIntent === 'affection' || primaryPose === 'love' || ((mood.trust ?? 0) >= 0.72 && (mood.joy ?? 0) >= 0.68)) {
    styleId = 'flustered_fondness';
  } else if (primaryPose === 'awe' || primaryPose === 'amazement' || (mood.surprise ?? 0) >= 0.48) {
    styleId = 'awed_wonder';
  } else if (v <= -0.28 && c <= -0.35) {
    styleId = sliders.calmness >= 65 ? 'quiet_reassurance' : 'steady_encouragement';
  } else if (v <= -0.28 && c >= 0.25 && a >= 0.30) {
    styleId = 'solidarity_fire';
  } else if (activeIntent === 'tired_unwind' || (v <= -0.20 && a <= -0.40) || (lateNight && a <= -0.25)) {
    styleId = 'relieved_exhale';
  } else if (primaryPose === 'grief' || primaryPose === 'sadness' || primaryPose === 'disappointment' || (mood.sadness ?? 0) >= 0.38) {
    styleId = 'wistful_empathy';
  } else if (primaryPose === 'remorse' || primaryPose === 'submission') {
    styleId = 'awkward_deflection';
  } else if (primaryPose === 'rage' || primaryPose === 'anger' || primaryPose === 'annoyance' || (mood.anger ?? 0) >= 0.36) {
    // Display rule: high warmth/trust softens mild anger into dry exasperation or warm teasing
    const mildAnger = (mood.anger ?? 0) < 0.62;
    if (mildAnger && sliders.warmth >= 60 && v >= -0.25) {
      styleId = activeIntent === 'playful_tease' ? 'warm_teasing' : 'dry_exasperation';
    } else {
      styleId = 'solidarity_fire';
    }
  } else if (activeIntent === 'playful_tease') {
    styleId = 'warm_teasing';
  } else if (activeIntent === 'study_stuck' || activeIntent === 'exam_prep' || activeIntent === 'curious_question' || primaryPose === 'thinking' || primaryPose === 'interest') {
    styleId = 'curious_focus';
  } else if (primaryPose === 'optimism' || ((mood.anticipation ?? 0) - (base.anticipation ?? 0)) >= 0.14) {
    styleId = 'steady_encouragement';
  } else if (v >= 0.25 || primaryPose === 'joy' || primaryPose === 'happy') {
    styleId = sliders.energy >= 65 ? 'warm_teasing' : 'quiet_presence';
  } else if (sliders.calmness >= 75) {
    styleId = 'quiet_reassurance';
  }

  const style = EXPRESSIVE_STYLES[styleId] || EXPRESSIVE_STYLES.quiet_presence;
  const deliveryCues = buildDeliveryCues({ vad: up, affective, sliders, archetype });

  // Build deduplicated 5-8 pose shortlist anchored on primaryPose
  const seen = new Set();
  const poseShortlist = [];
  const addPose = (k) => {
    if (k && EXPRESSION_MAP[k] && !seen.has(k)) {
      seen.add(k);
      poseShortlist.push(k);
    }
  };
  addPose(primaryPose);
  for (const k of style.shortlist) addPose(k);
  for (const fallback of ['warm', 'happy', 'cozy', 'thinking', 'interest']) {
    if (poseShortlist.length >= 5) break;
    addPose(fallback);
  }

  return {
    styleId: style.id,
    label: style.label,
    directive: style.directive,
    compactCue: style.compactCue,
    deliveryCues,
    poseShortlist: poseShortlist.slice(0, 8),
    primaryPose: EXPRESSION_MAP[primaryPose] ? primaryPose : 'warm',
  };
}

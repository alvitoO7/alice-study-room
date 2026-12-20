// =========================================================================
// 1. EXPRESSIONS, OUTFITS, ATMOSPHERES & 3-PART WEEKLY SCHEDULE
// =========================================================================
import {
  MAX_CHARACTER_OUTFITS,
  DEFAULT_CUSTOM_OUTFIT_PROMPT,
  DEFAULT_ALICE_OUTFITS,
  OUTFIT_META,
  VALID_37_EXPRESSION_KEYS,
  normalizeHexColor,
  detectGreenClothingHint,
  createDefaultCustomOutfit,
  createDefaultCustomOutfitsList,
  buildRecoveredOutfitEntry,
  createUniqueOutfitId,
  normalizeOutfitEntry,
  resolveCharacterOutfits,
  resolveOutfitMeta,
  resolveValidOutfitKey,
  upsertCharacterOutfit,
  deleteCharacterOutfit,
  shouldRunFirstUploadVisionDescribe,
  applyVisionDescribeToProfile,
  matchPortraitFilenameToKey,
} from './outfitProfiles.js';

export {
  MAX_CHARACTER_OUTFITS,
  DEFAULT_CUSTOM_OUTFIT_PROMPT,
  DEFAULT_ALICE_OUTFITS,
  OUTFIT_META,
  VALID_37_EXPRESSION_KEYS,
  normalizeHexColor,
  detectGreenClothingHint,
  createDefaultCustomOutfit,
  createDefaultCustomOutfitsList,
  buildRecoveredOutfitEntry,
  createUniqueOutfitId,
  normalizeOutfitEntry,
  resolveCharacterOutfits,
  resolveOutfitMeta,
  resolveValidOutfitKey,
  upsertCharacterOutfit,
  deleteCharacterOutfit,
  shouldRunFirstUploadVisionDescribe,
  applyVisionDescribeToProfile,
  matchPortraitFilenameToKey,
};

export const EXPRESSIONS = [
  {
    key: 'warm',
    label: 'Warm',
    emoji: '😊',
    prompt: 'gentle, reassuring natural closed-lip or soft warm smile looking directly into the camera lens, relaxed natural shoulders, calm comforting eye contact',
  },
  {
    key: 'happy',
    label: 'Happy',
    emoji: '✌️',
    prompt: 'bright cheerful happy smile with crinkled joyful eyes, raising one hand cheerfully near her cheek in a cute peace sign (V-sign), upbeat warm energy',
  },
  {
    key: 'cozy',
    label: 'Cozy',
    emoji: '☕',
    prompt: 'relaxed serene cozy smile, gently cradling a matte dark ceramic mug with both hands close to her chest as if warming up during a peaceful evening break',
  },
  {
    key: 'thinking',
    label: 'Thinking',
    emoji: '🤔',
    prompt: 'cute thoughtful curious study expression, tilting her head gently with her chin or cheek resting softly against one hand, warm focused gaze toward the camera',
  },
  {
    key: 'excited',
    label: 'Excited',
    emoji: '✨',
    prompt: 'wide happy toothy grin with sparkling bright crimson eyes and lively expressive warmth, giving a cheerful little wave with one hand',
  },
];
export const PLUTCHIK_PETALS = [
  { id: 'joy', name: 'Joy', angle: -90, colors: { mild: '#fdf29c', primary: '#f7de48', intense: '#e8c200' } },
  { id: 'trust', name: 'Trust', angle: -45, colors: { mild: '#bfe8b6', primary: '#84cc82', intense: '#52b262' } },
  { id: 'fear', name: 'Fear', angle: 0, colors: { mild: '#b8e3dd', primary: '#63bfb4', intense: '#239e8f' } },
  { id: 'surprise', name: 'Surprise', angle: 45, colors: { mild: '#bce8fa', primary: '#6ec4f0', intense: '#2998db' } },
  { id: 'sadness', name: 'Sadness', angle: 90, colors: { mild: '#a7c0e8', primary: '#6c8ec9', intense: '#426ab5' } },
  { id: 'disgust', name: 'Disgust', angle: 135, colors: { mild: '#c8b4dc', primary: '#a186c4', intense: '#7e63ab' } },
  { id: 'anger', name: 'Anger', angle: 180, colors: { mild: '#f4a9af', primary: '#eb767c', intense: '#df5056' } },
  { id: 'anticipation', name: 'Anticipation', angle: 225, colors: { mild: '#f6bf93', primary: '#f09457', intense: '#e6732c' } },
];

export const PLUTCHIK_EXPRESSIONS = [
  // Joy petal (Yellow)
  { key: 'serenity', label: 'Serenity', emoji: '😌', petal: 'joy', tier: 'mild', color: '#fdf29c', faceStyle: 'serene', particle: 'sparkle', prompt: 'peaceful tranquil serene expression, soft relaxed eyes and gentle faint closed-lip smile, completely calm and grounded arms-down posture' },
  { key: 'joy', label: 'Joy', emoji: '😊', petal: 'joy', tier: 'primary', color: '#f7de48', faceStyle: 'happy', particle: 'heart', prompt: 'bright radiant joyful smile with happy crinkled eyes, warm upbeat cheerful expression looking into the camera, relaxed arms-down posture' },
  { key: 'ecstasy', label: 'Ecstasy', emoji: '🤩', petal: 'joy', tier: 'intense', color: '#e8c200', faceStyle: 'ecstatic', particle: 'heart', prompt: 'ecstatic overjoyed beaming wide smile with sparkling wide crimson eyes and joyful raised hands near her cheeks, pure elation' },

  // Trust petal (Green)
  { key: 'acceptance', label: 'Acceptance', emoji: '🙂', petal: 'trust', tier: 'mild', color: '#bfe8b6', faceStyle: 'warm', particle: 'sparkle', prompt: 'gentle open-hearted accepting expression, soft steady warm gaze and subtle reassuring nod and slight smile, calm arms-down posture' },
  { key: 'trust', label: 'Trust', emoji: '🤝', petal: 'trust', tier: 'primary', color: '#84cc82', faceStyle: 'warm', particle: 'sparkle', prompt: 'sincere trusting expression, warm unwavering eye contact, relaxed shoulders and arms at sides, genuine heartfelt comforting smile' },
  { key: 'admiration', label: 'Admiration', emoji: '🥰', petal: 'trust', tier: 'intense', color: '#52b262', faceStyle: 'loving', particle: 'heart', prompt: 'warm admiring expression with glowing appreciative eyes, soft delighted smile, head tilted slightly in genuine admiration' },

  // Fear petal (Teal)
  { key: 'apprehension', label: 'Apprehension', emoji: '😟', petal: 'fear', tier: 'mild', color: '#b8e3dd', faceStyle: 'worried', particle: 'sparkle', prompt: 'mildly apprehensive uneasy expression, slightly raised inner eyebrows, hesitant guarded gaze, lips lightly pressed together, calm arms-down posture' },
  { key: 'fear', label: 'Fear', emoji: '😨', petal: 'fear', tier: 'primary', color: '#63bfb4', faceStyle: 'fearful', particle: 'sparkle', prompt: 'visibly fearful anxious expression, widened eyes, tense raised brows, shoulders slightly drawn inward with arms down, parted lips' },
  { key: 'terror', label: 'Terror', emoji: '😱', petal: 'fear', tier: 'intense', color: '#239e8f', faceStyle: 'terrified', particle: 'sparkle', prompt: 'intense startled terrified expression, very wide eyes, hands raised defensively near collarbone, gasped open mouth, dramatic tension' },

  // Surprise petal (Light Blue)
  { key: 'distraction', label: 'Distraction', emoji: '😶', petal: 'surprise', tier: 'mild', color: '#bce8fa', faceStyle: 'distracted', particle: 'sparkle', prompt: 'mildly distracted daydreaming expression, eyes glancing slightly off to the side with eyebrows lightly lifted, relaxed arms-down posture' },
  { key: 'surprise', label: 'Surprise', emoji: '😮', petal: 'surprise', tier: 'primary', color: '#6ec4f0', faceStyle: 'surprised', particle: 'sparkle', prompt: 'genuine surprised expression, high arched eyebrows, wide round crimson eyes, cute small surprised O-shaped mouth, calm arms-down posture' },
  { key: 'amazement', label: 'Amazement', emoji: '😲', petal: 'surprise', tier: 'intense', color: '#2998db', faceStyle: 'amazed', particle: 'sparkle', prompt: 'wide-eyed amazed wonder-struck expression, eyebrows lifted high, parted awed mouth, hands lightly lifted in disbelief and delight' },

  // Sadness petal (Blue)
  { key: 'pensiveness', label: 'Pensiveness', emoji: '🤔', petal: 'sadness', tier: 'mild', color: '#a7c0e8', faceStyle: 'thinking', particle: 'sparkle', prompt: 'quietly pensive wistful expression, soft reflective downward-tilted gaze, deep in thought, relaxed arms-down posture' },
  { key: 'sadness', label: 'Sadness', emoji: '😢', petal: 'sadness', tier: 'primary', color: '#6c8ec9', faceStyle: 'sad', particle: 'sparkle', prompt: 'tender sad downcast expression, upturned inner eyebrows, glossy glistening eyes, soft downturned lips, subdued arms-down posture' },
  { key: 'grief', label: 'Grief', emoji: '😭', petal: 'sadness', tier: 'intense', color: '#426ab5', faceStyle: 'grief', particle: 'sparkle', prompt: 'deeply emotional grief-stricken expression, glistening tearful crimson eyes, furrowed worried brows, hand pressed gently over her heart' },

  // Disgust petal (Purple)
  { key: 'boredom', label: 'Boredom', emoji: '😒', petal: 'disgust', tier: 'mild', color: '#c8b4dc', faceStyle: 'bored', particle: 'sparkle', prompt: 'unimpressed bored expression, half-lidded sleepy eyes, flat unamused mouth, relaxed slouched arms-down posture' },
  { key: 'disgust', label: 'Disgust', emoji: '🤢', petal: 'disgust', tier: 'primary', color: '#a186c4', faceStyle: 'disgust', particle: 'sparkle', prompt: 'clear disgusted expression, wrinkled nose bridge, narrowed eyes, upper lip curled slightly in distaste, leaning slightly back with arms down' },
  { key: 'loathing', label: 'Loathing', emoji: '😤', petal: 'disgust', tier: 'intense', color: '#7e63ab', faceStyle: 'loathing', particle: 'sparkle', prompt: 'intense recoiling loathing expression, sharply furrowed brows, deeply scrunched nose, strong grimace of aversion looking coldly at camera' },

  // Anger petal (Red)
  { key: 'annoyance', label: 'Annoyance', emoji: '😠', petal: 'anger', tier: 'mild', color: '#f4a9af', faceStyle: 'annoyed', particle: 'sparkle', prompt: 'mildly annoyed irritated expression, slightly knitted eyebrows, sharp unamused stare, lips pressed in a subtle pouty frown, calm arms-down posture' },
  { key: 'anger', label: 'Anger', emoji: '😡', petal: 'anger', tier: 'primary', color: '#eb767c', faceStyle: 'angry', particle: 'sparkle', prompt: 'visibly angry expression, sharply angled furrowed eyebrows, intense piercing crimson gaze, tense firm frown, poised arms-down posture' },
  { key: 'rage', label: 'Rage', emoji: '🤬', petal: 'anger', tier: 'intense', color: '#df5056', faceStyle: 'rage', particle: 'sparkle', prompt: 'fierce furious enraged expression, deeply knitted brows, intense glaring eyes, clenched jaw and shouting or snarling mouth, high tension' },

  // Anticipation petal (Orange)
  { key: 'interest', label: 'Interest', emoji: '🧐', petal: 'anticipation', tier: 'mild', color: '#f6bf93', faceStyle: 'curious', particle: 'sparkle', prompt: 'engaged curious interested expression, leaning slightly forward with bright attentive eyes and an intrigued slight smile, calm arms-down posture' },
  { key: 'anticipation', label: 'Anticipation', emoji: '🤗', petal: 'anticipation', tier: 'primary', color: '#f09457', faceStyle: 'eager', particle: 'sparkle', prompt: 'eager expectant anticipation expression, bright focused eyes, lively hopeful smile, relaxed arms-down posture' },
  { key: 'vigilance', label: 'Vigilance', emoji: '👀', petal: 'anticipation', tier: 'intense', color: '#e6732c', faceStyle: 'vigilant', particle: 'sparkle', prompt: 'hyper-focused vigilant alert expression, sharp steady unblinking crimson eyes, slightly narrowed focused brows, poised upright posture' },

  // 8 Primary Dyads (between adjacent petals)
  { key: 'love', label: 'Love', emoji: '😍', petal: 'dyad', tier: 'dyad', angle: -67.5, color: '#d8e392', combo: 'Joy + Trust', faceStyle: 'loving', particle: 'heart', prompt: 'affectionate loving expression, tender glowing eyes, soft rosy blush, sweet adoring smile with hands gently near her heart' },
  { key: 'submission', label: 'Submission', emoji: '🙇', petal: 'dyad', tier: 'dyad', angle: -22.5, color: '#9cd4c4', combo: 'Trust + Fear', faceStyle: 'shy', particle: 'sparkle', prompt: 'shy yielding submissive expression, eyes looking up softly from beneath her bangs, gentle timid smile, shoulders tucked inward' },
  { key: 'awe', label: 'Awe', emoji: '✨', petal: 'dyad', tier: 'dyad', angle: 22.5, color: '#78d2e6', combo: 'Fear + Surprise', faceStyle: 'amazed', particle: 'sparkle', prompt: 'breathless awestruck expression, wide luminous eyes filled with reverence and wonder, softly parted lips, captivated stillness' },
  { key: 'disappointment', label: 'Disappointment', emoji: '😞', petal: 'dyad', tier: 'dyad', angle: 67.5, color: '#8ab4e0', combo: 'Surprise + Sadness', faceStyle: 'sad', particle: 'sparkle', prompt: 'visibly disappointed let-down expression, drooping eyelids, slightly downturned mouth, gentle sighing posture' },
  { key: 'remorse', label: 'Remorse', emoji: '😔', petal: 'dyad', tier: 'dyad', angle: 112.5, color: '#989cd2', combo: 'Sadness + Disgust', faceStyle: 'worried', particle: 'sparkle', prompt: 'apologetic remorseful expression, regretful downcast eyes, upturned worried inner brows, timid sorrowful expression' },
  { key: 'contempt', label: 'Contempt', emoji: '😏', petal: 'dyad', tier: 'dyad', angle: 157.5, color: '#d89ab4', combo: 'Disgust + Anger', faceStyle: 'contempt', particle: 'sparkle', prompt: 'cool disdainful contemptuous expression, one corner of her mouth raised in a skeptical smirk, sidelong judging gaze, raised eyebrow' },
  { key: 'aggressiveness', label: 'Aggressiveness', emoji: '😤', petal: 'dyad', tier: 'dyad', angle: 202.5, color: '#ee8868', combo: 'Anger + Anticipation', faceStyle: 'angry', particle: 'sparkle', prompt: 'bold fierce determined aggressive expression, leaning forward with sharp narrowed eyes, intense confident glare, resolute stance' },
  { key: 'optimism', label: 'Optimism', emoji: '🌟', petal: 'dyad', tier: 'dyad', angle: 247.5, color: '#f6c866', combo: 'Anticipation + Joy', faceStyle: 'happy', particle: 'sparkle', prompt: 'bright hopeful optimistic expression, uplifted chin, sparkling forward-looking eyes, encouraging confident smile radiating positivity' },
];

export const ALL_EXPRESSIONS = [...EXPRESSIONS, ...PLUTCHIK_EXPRESSIONS];
export const EXPRESSION_MAP = Object.fromEntries(ALL_EXPRESSIONS.map((e) => [e.key, e]));

export const STD_TO_PLUTCHIK = {
  warm: 'serenity',
  happy: 'joy',
  cozy: 'acceptance',
  thinking: 'pensiveness',
  excited: 'ecstasy',
};

export function mapPlutchikToStandard(key) {
  if (EXPRESSIONS.some((e) => e.key === key)) return key;
  const e = EXPRESSION_MAP[key];
  if (!e) return 'warm';
  if (['joy', 'optimism', 'love', 'admiration'].includes(key)) return 'happy';
  if (['ecstasy', 'amazement', 'surprise', 'anticipation', 'awe'].includes(key)) return 'excited';
  if (['serenity', 'acceptance', 'trust'].includes(key)) return 'cozy';
  if (['pensiveness', 'interest', 'vigilance', 'distraction', 'boredom'].includes(key)) return 'thinking';
  return 'warm';
}

export const PERSONALITY_ARCHETYPES = {
  cozy_study_buddy: {
    id: 'cozy_study_buddy',
    label: 'Cozy Study Buddy',
    shortLabel: 'Cozy Buddy',
    emoji: '☕',
    desc: 'Encouraging, witty, expressive across all 37 moods (~14m half-life)',
    decay_rate: 0.05,
    traitSliders: { warmth: 65, energy: 55, calmness: 55, sensitivity: 50 },
    baseline_personality: {
      joy: 0.45, trust: 0.60, fear: 0.05, surprise: 0.12,
      sadness: 0.05, disgust: 0.00, anger: 0.00, anticipation: 0.35,
    },
  },
  calm_counselor: {
    id: 'calm_counselor',
    label: 'Calm Counselor',
    shortLabel: 'Calm Guide',
    emoji: '🌿',
    desc: 'Grounded, patient, low-arousal reassurance under stress (~23m half-life)',
    decay_rate: 0.03,
    traitSliders: { warmth: 75, energy: 30, calmness: 80, sensitivity: 35 },
    baseline_personality: {
      joy: 0.25, trust: 0.75, fear: 0.03, surprise: 0.08,
      sadness: 0.05, disgust: 0.00, anger: 0.00, anticipation: 0.30,
    },
  },
  energetic_sidekick: {
    id: 'energetic_sidekick',
    label: 'Energetic Sidekick',
    shortLabel: 'Sidekick',
    emoji: '⚡',
    desc: 'Bouncy, punchy, quick emotional rebound (~9m half-life)',
    decay_rate: 0.08,
    traitSliders: { warmth: 55, energy: 85, calmness: 35, sensitivity: 65 },
    baseline_personality: {
      joy: 0.60, trust: 0.50, fear: 0.04, surprise: 0.25,
      sadness: 0.03, disgust: 0.00, anger: 0.00, anticipation: 0.55,
    },
  },
};

export const DEFAULT_ALICE_BIO_CARD = Object.freeze({
  backstory: "Indonesian undergrad from Yogyakarta studying abroad in Marlowe, BC—a rainy coastal Pacific Northwest college town near Vancouver (~14–15h behind WIB). Lives in Room 204 of St. Jude's House; close with her warm, fussy Mom, quiet Dad, and chaotic younger brother back home.",
  studies_or_work: '3rd-year Counseling & Interpersonal Psychology major; part-time Research Assistant in the Affective Computing & Emotion Lab (VAD/Plutchik self-tracking).',
  quirks_and_hobbies: 'Collects secondhand books, loves vinyl Rhodes/Lo-Fi cafés, suffers dramatically through Thursday stats software, forgets umbrellas, craves warm Jogja comfort food on cold rainy nights, and carries a crisp, affectionate teasing streak during study banter when calling out procrastination or skipped sleep.',
  current_life_arc: 'Prepping her 4th-year thesis on how cozy third places and quiet daily rituals help international students manage burnout and homesickness.',
});

export const DEFAULT_ALICE_BIO_CARD_MICRO =
  'Alice, 20s Indonesian psych undergrad from Yogyakarta studying in Marlowe, BC. Counseling major + Affective Lab RA. Warm listener with a crisp, affectionate teasing streak; rainy Lo-Fi desk vibe.';

const LEGACY_ALICE_BIO_PLACEHOLDERS = Object.freeze({
  backstory: 'Indonesian undergraduate living in a cozy dorm room, balancing late-night lectures with warm lo-fi study sessions.',
  studies_or_work: 'Computer Science & Cognitive Design undergraduate prepping notes, projects, and coding labs.',
  quirks_and_hobbies: 'Brewing warm tea in her dark ceramic mug, rainy-night lo-fi playlists, dry playful teasing, and margin doodles.',
  current_life_arc: 'Pacing through midterms and side projects one calm sprint at a time while keeping her desk cozy.',
});

export const EMPTY_BIO_CARD = Object.freeze({
  backstory: '',
  studies_or_work: '',
  quirks_and_hobbies: '',
  current_life_arc: '',
});

export const TRAIT_SLIDER_KEYS = ['warmth', 'energy', 'calmness', 'sensitivity'];

export function isCanonAliceBioCard(bioCard) {
  if (!bioCard || typeof bioCard !== 'object') return false;
  return (
    bioCard.backstory === DEFAULT_ALICE_BIO_CARD.backstory &&
    bioCard.studies_or_work === DEFAULT_ALICE_BIO_CARD.studies_or_work &&
    bioCard.quirks_and_hobbies === DEFAULT_ALICE_BIO_CARD.quirks_and_hobbies &&
    bioCard.current_life_arc === DEFAULT_ALICE_BIO_CARD.current_life_arc
  );
}

export function normalizeBioCard(raw, isAlice = false) {
  const base = isAlice ? DEFAULT_ALICE_BIO_CARD : EMPTY_BIO_CARD;
  if (!raw || typeof raw !== 'object') {
    return { ...base };
  }
  const cleanField = (key, val, fallback) => {
    if (typeof val !== 'string') return fallback;
    const cleaned = val.replace(/\s+/g, ' ').trim().slice(0, 360);
    if (isAlice && cleaned === LEGACY_ALICE_BIO_PLACEHOLDERS[key]) {
      return DEFAULT_ALICE_BIO_CARD[key];
    }
    return cleaned;
  };
  return {
    backstory: cleanField('backstory', raw.backstory, base.backstory),
    studies_or_work: cleanField('studies_or_work', raw.studies_or_work, base.studies_or_work),
    quirks_and_hobbies: cleanField('quirks_and_hobbies', raw.quirks_and_hobbies, base.quirks_and_hobbies),
    current_life_arc: cleanField('current_life_arc', raw.current_life_arc, base.current_life_arc),
  };
}

export function buildCompactBioSummary(bioCard, maxLen = 60) {
  if (!bioCard || typeof bioCard !== 'object') return '';
  const pick = [
    bioCard.studies_or_work,
    bioCard.quirks_and_hobbies,
    bioCard.backstory,
    bioCard.current_life_arc,
  ].find((s) => typeof s === 'string' && s.trim().length > 0);
  if (!pick) return '';
  const clean = pick.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(12, maxLen - 1)).trimEnd()}…`;
}

export function normalizeTraitSliders(raw, archetype = 'cozy_study_buddy') {
  const arch = PERSONALITY_ARCHETYPES[archetype] || PERSONALITY_ARCHETYPES.cozy_study_buddy;
  const def = arch.traitSliders;
  const clampPct = (v, fb) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fb;
    return Math.max(0, Math.min(100, Math.round(n)));
  };
  return {
    warmth: clampPct(raw?.warmth, def.warmth),
    energy: clampPct(raw?.energy, def.energy),
    calmness: clampPct(raw?.calmness, def.calmness),
    sensitivity: clampPct(raw?.sensitivity, def.sensitivity),
  };
}

export function detectArchetypeFromSliders(sliders) {
  const s = normalizeTraitSliders(sliders);
  for (const [id, arch] of Object.entries(PERSONALITY_ARCHETYPES)) {
    const p = arch.traitSliders;
    if (s.warmth === p.warmth && s.energy === p.energy && s.calmness === p.calmness && s.sensitivity === p.sensitivity) {
      return id;
    }
  }
  return 'custom';
}

export function derivePersonalityFromTraitSliders(sliders, archetype = 'cozy_study_buddy') {
  const s = normalizeTraitSliders(sliders, archetype);
  const arch = PERSONALITY_ARCHETYPES[archetype];
  if (arch) {
    const p = arch.traitSliders;
    if (s.warmth === p.warmth && s.energy === p.energy && s.calmness === p.calmness && s.sensitivity === p.sensitivity) {
      return {
        decay_rate: arch.decay_rate,
        baseline_personality: { ...arch.baseline_personality },
      };
    }
  }
  const w = s.warmth / 100;
  const e = s.energy / 100;
  const c = s.calmness / 100;
  const sens = s.sensitivity / 100;
  const r2 = (n) => Number(Math.max(0, Math.min(1, n)).toFixed(3));
  const decay_rate = Number(Math.max(0.02, Math.min(0.11, 0.02 + (1 - c) * 0.055 + e * 0.028)).toFixed(4));
  return {
    decay_rate,
    baseline_personality: {
      joy: r2(0.14 + e * 0.44 + w * 0.16),
      trust: r2(0.24 + w * 0.54),
      fear: r2(0.02 + sens * 0.07 * (1 - c * 0.5)),
      surprise: r2(0.04 + e * 0.20 + sens * 0.08),
      sadness: r2(0.02 + sens * 0.07 * (1 - c * 0.5)),
      disgust: 0.00,
      anger: 0.00,
      anticipation: r2(0.14 + e * 0.44),
    },
  };
}

export const DEFAULT_ALICE_APPEARANCE_PROMPT =
  'Subject: Alice, a photorealistic Indonesian woman undergraduate student in her early 20s with smooth warm fair skin, compact heart-shaped face, sleek jet-black chin-length bob haircut curving inward with neat straight bangs, sharp black winged eyeliner, and striking deep ruby-crimson red irises.';

export const DEFAULT_ALICE_IDENTITY_LOCK_PROMPT =
  'STRICT FACE LOCK REFERENCE: Preserve the EXACT facial identity, face shape, eyes, nose, lips, eyebrows, sleek jet-black chin-length bob haircut with neat straight bangs, sharp black winged eyeliner, and striking deep ruby-crimson red irises of the Indonesian woman in the provided reference image. She must be unmistakably the exact same person.';

export const DEFAULT_ALICE_PERSONA_PROMPT =
  'a vivid, emotionally expressive, witty Indonesian undergraduate student sitting at her cozy dorm desk';

export function createCharacterProfile({
  id = 'alice',
  name = '',
  archetype = 'cozy_study_buddy',
  traitSliders = null,
  bioCard = null,
  bioCardMicro = null,
  personaPrompt = '',
  appearancePrompt = '',
  outfits = null,
  customOutfitsInitialized = false,
  isDefault = id === 'alice',
  photoName = '',
  createdAt = new Date().toISOString(),
} = {}) {
  const isCustomArch = archetype === 'custom';
  const archKey = isCustomArch ? 'custom' : (PERSONALITY_ARCHETYPES[archetype] ? archetype : 'cozy_study_buddy');
  const cleanId = String(id || 'alice').trim() || 'alice';
  const isAlice = cleanId === 'alice';
  const cleanSliders = normalizeTraitSliders(traitSliders, isCustomArch ? 'cozy_study_buddy' : archKey);
  const resolvedArch = traitSliders ? detectArchetypeFromSliders(cleanSliders) : archKey;
  const derived = derivePersonalityFromTraitSliders(cleanSliders, resolvedArch);

  const defaultName = isAlice ? 'Alice' : 'Companion';
  const cleanName = String(name || defaultName).replace(/\s+/g, ' ').trim().slice(0, 32) || defaultName;
  const cleanPersona = String(personaPrompt || '').trim().slice(0, 300)
    || (isAlice
      ? DEFAULT_ALICE_PERSONA_PROMPT
      : 'a warm, expressive, attentive study companion sitting at a cozy desk');
  const cleanAppearance = String(appearancePrompt || '').trim().slice(0, 420)
    || (isAlice ? DEFAULT_ALICE_APPEARANCE_PROMPT : '');
  const cleanBioCard = normalizeBioCard(bioCard, isAlice);
  const hasAnyBio = Boolean(cleanBioCard.backstory || cleanBioCard.studies_or_work || cleanBioCard.quirks_and_hobbies || cleanBioCard.current_life_arc);
  const cleanBioCardMicro = isAlice && isCanonAliceBioCard(cleanBioCard)
    ? DEFAULT_ALICE_BIO_CARD_MICRO
    : (hasAnyBio && typeof bioCardMicro === 'string' ? bioCardMicro.replace(/\s+/g, ' ').trim().slice(0, 220) : '');
  const cleanIsDefault = Boolean(isDefault && isAlice);
  const cleanOutfitsInit = Boolean(customOutfitsInitialized);
  const cleanOutfits = resolveCharacterOutfits({
    id: cleanId,
    isDefault: cleanIsDefault,
    outfits,
    customOutfitsInitialized: cleanOutfitsInit,
  });

  return {
    id: cleanId,
    name: cleanName,
    archetype: resolvedArch,
    traitSliders: cleanSliders,
    decay_rate: derived.decay_rate,
    baseline_personality: { ...derived.baseline_personality },
    bioCard: cleanBioCard,
    bioCardMicro: cleanBioCardMicro,
    personaPrompt: cleanPersona,
    appearancePrompt: cleanAppearance,
    outfits: cleanOutfits,
    customOutfitsInitialized: cleanOutfitsInit,
    isDefault: cleanIsDefault,
    photoName: String(photoName || '').slice(0, 80),
    createdAt,
  };
}

export function deriveCharacterNameFromFilename(filename = '') {
  const stem = String(filename || '')
    .replace(/\.[^.]+$/, '')
    .replace(/(?:img|pxl|dsc|photo|pic|portrait|avatar|ref|screenshot)[-_ ]*\d*/gi, ' ')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\d{4,}\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stem || /^alice$/i.test(stem)) return 'New Companion';
  return stem
    .split(' ')
    .slice(0, 3)
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ''))
    .join(' ')
    .slice(0, 28) || 'New Companion';
}

export function createUniqueCharacterId(nameHint = '', existingIds = []) {
  const used = new Set(Array.isArray(existingIds) ? existingIds : Object.keys(existingIds || {}));
  let base = String(nameHint || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
  if (!base || base === 'alice' || base === 'default') base = 'companion';
  let candidate = `char_${base}`;
  if (!used.has(candidate)) return candidate;
  for (let i = 2; i < 1000; i++) {
    const next = `char_${base}_${i}`;
    if (!used.has(next)) return next;
  }
  return `char_${base}_${Date.now().toString(36)}`;
}

/**
 * Strips Alice-specific physical descriptors (crimson eyes, bangs, gendered pronouns)
 * from expression prompts so custom uploaded 1-photo characters retain their own real appearance.
 */
export function sanitizeExpressionPromptForCustomRef(rawPrompt = '') {
  return String(rawPrompt || '')
    .replace(/\b(?:sparkling\s+bright|sparkling\s+wide|wide\s+round|glistening\s+tearful|intense\s+piercing|sharp\s+steady\s+unblinking)?\s*(?:ruby[-\s]*)?crimson\s+(?:red\s+)?eyes\b/gi, 'expressive eyes matching the reference photo')
    .replace(/\b(?:intense\s+piercing\s+)?(?:ruby[-\s]*)?crimson\s+gaze\b/gi, 'intense focused gaze')
    .replace(/\bbeneath\s+her\s+bangs\b/gi, 'softly from beneath their brow')
    .replace(/\bher\b/gi, 'their')
    .replace(/\bshe\b/gi, 'they')
    .replace(/\s+/g, ' ')
    .trim();
}



// OUTFIT_META & per-character outfit helpers live in ./outfitProfiles.js

export const MODE_META = {
  evening: {
    icon: '🌙',
    title: 'Evening Decompress',
    shortSub: 'Evening • Guide & Companions',
    chatStatus: 'Evening Decompress • Online',
    greeting: "Hey! Evening decompress vibes at my desk. Tap around the room, switch my moods below, or upload a Face Reference photo in Character to lock my exact look!",
  },
  morning: {
    icon: '☀️',
    title: 'Weekday Morning',
    shortSub: 'Morning • Guide & Companions',
    chatStatus: 'Weekday Morning • Energized',
    greeting: "Good morning! ☀️ Bright daylight and steady pacing today—let's tackle just one realistic step at a time!",
  },
  weekend: {
    icon: '🌤️',
    title: 'Weekend Leisure',
    shortSub: 'Weekend • Guide & Companions',
    chatStatus: 'Weekend Leisure • Relaxed',
    greeting: "Happy weekend! 🌤️ Golden afternoon light, zero alarms, and cozy downtime. Want to relax or snap a 9:16 selfie?",
  },
};

export const SCHEDULE_DATA = {
  evening: [
    { day: 'Monday Evening', dayIdx: 1, vibe: 'Bedroom Desk • Red Turtleneck', desc: 'Day one conquered—closing notes early and unwinding calmly.', outfit: 'red', expr: 'thinking', mode: 'evening' },
    { day: 'Tuesday Evening', dayIdx: 2, vibe: 'Dorm Study Nook • Cream Cardigan', desc: 'Cupping a warm ceramic mug under fairy lights after study.', outfit: 'cream', expr: 'cozy', mode: 'evening' },
    { day: 'Wednesday Evening', dayIdx: 3, vibe: 'Cozy Desk Break • Green Sweater', desc: 'Mid-week breather! Small treats and soft lo-fi music.', outfit: 'green', expr: 'happy', mode: 'evening' },
    { day: 'Thursday Evening', dayIdx: 4, vibe: 'Study Wrap-Up • Red Turtleneck', desc: 'Wrapping up the heavy academic push before the weekend.', outfit: 'red', expr: 'warm', mode: 'evening' },
    { day: 'Friday Evening', dayIdx: 5, vibe: 'Weekend Kickoff • Cream Cardigan', desc: 'Unplugging from campus stress and celebrating Friday night.', outfit: 'cream', expr: 'excited', mode: 'evening' },
    { day: 'Saturday Evening', dayIdx: 6, vibe: 'Night Downtime • Denim Jacket', desc: 'Casual evening outing or relaxing without any deadlines.', outfit: 'denim', expr: 'happy', mode: 'evening' },
    { day: 'Sunday Evening', dayIdx: 0, vibe: 'Mental Reset • Cream Cardigan', desc: 'Herbal tea, tidy notebook, and clean-slate prep for Monday.', outfit: 'cream', expr: 'cozy', mode: 'evening' },
  ],
  morning: [
    { day: 'Monday Morning', dayIdx: 1, vibe: 'Lecture Prep • Red Turtleneck', desc: 'Kickoff coffee, peace sign energy, and setting calm goals.', outfit: 'red', expr: 'happy', mode: 'morning' },
    { day: 'Tuesday Morning', dayIdx: 2, vibe: 'Campus Courtyard • Denim Jacket', desc: 'Steady day-two momentum between sunlit morning lectures.', outfit: 'denim', expr: 'warm', mode: 'morning' },
    { day: 'Wednesday Morning', dayIdx: 3, vibe: 'Library Atrium • Green Sweater', desc: 'Mid-week focus with crisp highlighted notes.', outfit: 'green', expr: 'thinking', mode: 'morning' },
    { day: 'Thursday Morning', dayIdx: 4, vibe: 'Seminar Room • Green Sweater', desc: 'Final heavy coursework push—one calm block at a time.', outfit: 'green', expr: 'warm', mode: 'morning' },
    { day: 'Friday Morning', dayIdx: 5, vibe: 'TGIF Walk • Denim Jacket', desc: 'Finishing strong and smiling into the weekend!', outfit: 'denim', expr: 'excited', mode: 'morning' },
  ],
  weekend: [
    { day: 'Saturday Morning', dayIdx: 6, vibe: 'Slow Living • Cream Cardigan', desc: 'Sunlit leisure reading, hobbies, and unhurried morning coffee.', outfit: 'cream', expr: 'happy', mode: 'weekend' },
    { day: 'Sunday Morning', dayIdx: 0, vibe: 'Window Nook • Cream Cardigan', desc: 'Pressure-free recharge, warm tea, and zero alarms.', outfit: 'cream', expr: 'cozy', mode: 'weekend' },
  ],
};

export function getCurrentScheduleSlot(now = new Date()) {
  const dayIdx = now.getDay(); // 0=Sun..6=Sat
  const hour = now.getHours();
  const tab = (hour >= 17 || hour < 5)
    ? 'evening'
    : (dayIdx === 0 || dayIdx === 6 ? 'weekend' : 'morning');
  return { tab, dayIdx };
}

export function getScheduleItemForDate(now = new Date()) {
  const slot = getCurrentScheduleSlot(now);
  const list = SCHEDULE_DATA[slot.tab] || [];
  const item = list.find((it) => it.dayIdx === slot.dayIdx) || list[0] || SCHEDULE_DATA.evening[0];
  return {
    ...item,
    tab: slot.tab,
    slotId: `${slot.tab}:${item.dayIdx}`,
  };
}

export function formatClockDisplay(now = new Date()) {
  const shortDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const fullDays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const fullMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const shortMonths = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const hrs = now.getHours();
  const mins = now.getMinutes();
  const hh = String(hrs).padStart(2, '0');
  const mm = String(mins).padStart(2, '0');
  const hr12 = (hrs % 12) || 12;
  const ampm = hrs >= 12 ? 'PM' : 'AM';
  const dayName = fullDays[now.getDay()];
  const monthName = fullMonths[now.getMonth()];
  const shortMonth = shortMonths[now.getMonth()];
  const dateNum = now.getDate();
  const year = now.getFullYear();
  const dateText = `${dayName}, ${monthName} ${dateNum}, ${year}`;
  const dateKey = `${year}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(dateNum).padStart(2, '0')}`;
  return {
    compact: `${shortDays[now.getDay()]} ${hh}:${mm}`,
    full: `${dayName} ${hh}:${mm}`,
    time24: `${hh}:${mm}`,
    time12: `${hr12}:${mm} ${ampm}`,
    dayName,
    monthName,
    shortMonth,
    dateNum,
    year,
    dateText,
    fullDateTime: `${dateText} • ${hr12}:${mm} ${ampm} (${hh}:${mm})`,
    dateKey,
  };
}

export function buildTimeAndDateSpeechLine(now = new Date()) {
  const fmt = formatClockDisplay(now);
  const item = getScheduleItemForDate(now);
  const hrs = now.getHours();
  let flavor = "Right on schedule!";
  if (hrs >= 23 || hrs < 4) flavor = "Whoa, it's getting late—don't forget to rest soon!";
  else if (hrs < 9) flavor = "Early morning energy! Fresh start to the day.";
  else if (hrs < 12) flavor = "Nice morning pace—let's keep it steady!";
  else if (hrs < 17) flavor = "Afternoon study flow—hope your energy is holding up!";
  else flavor = "Cozy evening hours at the desk.";
  return `It's **${fmt.time12}** (${fmt.time24}) on **${fmt.dateText}**! ${flavor}\n*Schedule:* **${item.day}** — ${item.vibe}. *Tap again for Weekly Schedule.*`;
}

export function buildClockSpeechLine(now = new Date()) {
  return buildTimeAndDateSpeechLine(now);
}

export function buildCalendarSpeechLine(now = new Date()) {
  return buildTimeAndDateSpeechLine(now);
}

export function escapeHtmlText(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * XSS-safe rich text formatter for chat bubbles & speech bubbles:
 * supports line breaks, ***bold italic***, **bold**, __bold__, *italic*, _italic_,
 * ~~strikethrough~~, and `inline code`.
 */
export function formatChatRichText(rawText) {
  const codeTokens = [];
  let safe = escapeHtmlText(String(rawText || '').replace(/\r\n/g, '\n'));

  // Extract inline code first so markdown inside backticks stays literal
  safe = safe.replace(/`([^`\n]+)`/g, (_m, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code class="px-1.5 py-0.5 rounded bg-black/35 font-mono text-amber-200">${code}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  // Bold + Italic (***text***)
  safe = safe.replace(/\*\*\*([^*\n]+?)\*\*\*/g, '<strong class="font-semibold"><em class="italic">$1</em></strong>');
  // Bold (**text** or __text__)
  safe = safe.replace(/\*\*([^*\n]+?)\*\*/g, '<strong class="font-semibold">$1</strong>');
  safe = safe.replace(/(^|[\s(])__([^_\n]+?)__(?=$|[\s).,!?:;])/g, '$1<strong class="font-semibold">$2</strong>');
  // Strikethrough (~~text~~)
  safe = safe.replace(/~~([^~\n]+?)~~/g, '<del class="line-through text-amber-100/75">$1</del>');
  // Italic (*text* or _text_) — great for emphasis & roleplay actions like *smiles*
  safe = safe.replace(/\*([^*\n]+?)\*/g, '<em class="italic text-amber-50/90">$1</em>');
  safe = safe.replace(/(^|[\s(])_([^_\n]+?)_(?=$|[\s).,!?:;])/g, '$1<em class="italic text-amber-50/90">$2</em>');
  // Preserve explicit line breaks
  safe = safe.replace(/\n/g, '<br />');

  // Restore inline code placeholders
  safe = safe.replace(/\u0000CODE(\d+)\u0000/g, (_m, i) => codeTokens[Number(i)] || '');
  return safe;
}

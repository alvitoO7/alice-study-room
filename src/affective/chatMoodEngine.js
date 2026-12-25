import {
  ALL_EXPRESSIONS,
  PLUTCHIK_EXPRESSIONS,
  EXPRESSION_MAP,
  resolveOutfitMeta,
  MODE_META,
  normalizeAtmosphereMode,
  mapPlutchikToStandard,
  buildCompactBioSummary,
  DEFAULT_ALICE_BIO_CARD_MICRO,
  isCanonAliceBioCard,
} from '../character/aliceCatalog.js';
import {
  state,
  getActiveCharacterProfile,
  getActiveExpressionList,
  sanitizeMemoryText,
  selectRelevantMemories,
  formatTimeAway,
} from '../character/statePersistence.js';
import { filterEnduringMemories } from '../character/memoryAndResetUtils.js';
import { analyzeUserAffect } from './vadLexicon.js';
import {
  createInitialAffectiveState,
  updateAffectiveState,
  moodToExpressionKey,
  translateAffectToDirectives,
} from './affectiveEngine.js';
import { resolveExpressiveStyle } from './expressionMapper.js';
import { composeOfflineReply } from './offlineComposer.js';

// =========================================================================
// UNIFIED 37-EXPRESSION CHAT MOOD, DUAL PROMPT PROFILES & REPLY PARSER
// =========================================================================

const NEGATED_POSITIVE_RE = /\b(not|no|never|don't|dont|isn't|isnt|aren't|arent|nggak|gak|ga|tidak|bukan|kurang)\s+(?:\w+\s+){0,2}(happy|joy|joyful|excited|glad|great|awesome|good|seneng|senang|bahagia|seru|semangat)\b/i;
const NEGATION_BEFORE_KEY_RE = /\b(?:not|no|zero|never|without|don't|dont|doesn't|doesnt|isn't|isnt|aren't|arent|hardly|barely|nggak|gak|ga|tidak|bukan|tanpa|kurang)\s+(?:\w+\s+){0,2}$/i;

function isNegatedAt(str, idx) {
  const before = str.slice(Math.max(0, idx - 32), idx);
  return NEGATION_BEFORE_KEY_RE.test(before);
}

function hasUnnegated(re, str) {
  const m = re.exec(str);
  return Boolean(m && !isNegatedAt(str, m.index));
}

export function inferMood(text, expanded = true) {
  const raw = String(text || '');
  const q = raw.toLowerCase();

  // Check explicit negation of positive emotions first ("not happy", "nggak senang")
  if (NEGATED_POSITIVE_RE.test(q)) {
    return expanded ? 'sadness' : 'cozy';
  }

  if (expanded) {
    // Direct emotion name match (word-bounded, negation-guarded)
    for (const e of PLUTCHIK_EXPRESSIONS) {
      const m = new RegExp(`\\b${e.key}\\b`, 'i').exec(q);
      if (m && !isNegatedAt(q, m.index)) return e.key;
    }
    // Intense & specific patterns (bilingual EN + ID, word-bounded, negation-guarded)
    if (hasUnnegated(/\b(furious|infuriat\w*|enrag\w*|hate you|shut up|wtf|unacceptable|livid|murka|ngamuk)\b|🤬/, q)) return 'rage';
    if (hasUnnegated(/\b(angry|mad|pissed|unfair|jerk|rude|stupid|marah|kesel|kesal)\b|😡/, q)) return 'anger';
    if (hasUnnegated(/\b(annoy\w*|ugh+|irritat\w*|bother\w*|stop poking|frustrat\w*|sigh\w*|bete|sebel|nyebelin)\b|😠/, q)) return 'annoyance';
    if (hasUnnegated(/\b(terrif(?:y|i)\w*|horror|ghost\w*|monster\w*|scream\w*|nightmare\w*|behind you|horor|hantu|pocong|merinding)\b|😱/, q)) return 'terror';
    if (hasUnnegated(/\b(scar(?:ed|y|ing)|afraid|creepy|panic\w*|freak(?:ing)? out|spooky|dark(?:ness)?|takut|serem|panik)\b|😨/, q)) return 'fear';
    if (hasUnnegated(/\b(nervous|worried|anxious|uneasy|unsure|deadline\w*|stress\w*|stres|cemas|khawatir|grogi|overwhelm\w*|mentok|buntu)\b|😟/, q)) return 'apprehension';
    if (hasUnnegated(/\b(devastat\w*|heartbreak\w*|heartbroken|passed away|funeral|sobbing|crying|patah hati|berduka|nangis)\b|😭/, q)) return 'grief';
    if (hasUnnegated(/\b(sad|lonely|feeling down|so down|downcast|hurt|miss you|feeling blue|depress\w*|sedih|galau|kesepian|kangen)\b|😢/, q)) return 'sadness';
    if (hasUnnegated(/\b(disappoint\w*|let down|failed|didn'?t make it|bummer|flopped|kecewa|gagal)\b|😞/, q)) return 'disappointment';
    if (hasUnnegated(/\b(sorry|apologiz\w*|regret\w*|my fault|guilty|messed up|nyesel|menyesal|maaf)\b|😔/, q)) return 'remorse';
    if (hasUnnegated(/\b(loath\w*|despise\w*|revolting|vile|abhor\w*|detest\w*|najis)\b/, q)) return 'loathing';
    if (hasUnnegated(/\b(ew+|gross|disgust\w*|yuck\w*|nasty|rotten|pineapple on ramen|jijik|ilfeel|mual|jorok)\b|🤢|🤮/, q)) return 'disgust';
    if (hasUnnegated(/\b(pathetic|whatever|ridiculous|eye ?roll\w*|smug|yeah right|excuses)\b/, q)) return 'contempt';
    if (hasUnnegated(/\b(bored|boring|yawn\w*|nothing to do|so slow|dull|bosen|bosan|gabut)\b|😒/, q)) return 'boredom';
    if (/\b(aced|victory|dream come true|best day ever|ecstat\w*|lulus|juara)\b|\bwon\b(?!['’])|🎉|🥳/.test(q)) return 'ecstasy';
    if (/\b(love you|adore|sweetheart|you'?re the best|crush|sayang)\b|❤️|❤|😍|🥰/.test(q)) return 'love';
    if (/\b(admire\w*|proud of you|inspiring|role model|incredible work|respect|kagum|salut|bangga)\b/.test(q)) return 'admiration';
    if (/\b(trust\w*|rely on|count on|secret\w*|confide\w*|honest\w*|percaya)\b/.test(q)) return 'trust';
    if (/\b(accept\w*|it'?s okay|i understand|makes sense|fair enough)\b/.test(q)) return 'acceptance';
    if (/\b(awe|breathtaking|magnificent|aurora|galaxy|miracle|speechless)\b/.test(q)) return 'awe';
    if (/\b(amazed|unbelievable|no way|mind blown|insane|gak nyangka|nggak nyangka)\b|🤯/.test(q)) return 'amazement';
    if (/\b(whoa|wait what|suddenly|plot twist|surpris\w*|did you hear|kaget|astaga|masa sih)\b|😮/.test(q)) return 'surprise';
    if (/\b(distract\w*|zon(?:e|ed|ing) out|wait what were|squirrel|daydream\w*|lost track|bengong|melamun)\b/.test(q)) return 'distraction';
    if (/\b(vigilant|watch out|stay sharp|alert|focus mode|lock in|guard)\b/.test(q)) return 'vigilance';
    if (/\b(fight|crush it|destroy|conquer|let'?s dominate|bring it on|fierce|gaskeun)\b/.test(q)) return 'aggressiveness';
    if (/\b(can'?t wait|looking forward|soon|tomorrow|countdown|hype\w*|ga sabar|gak sabar|nggak sabar)\b/.test(q)) return 'anticipation';
    if (/\b(hope\w*|bright side|better tomorrow|optimis\w*|we got this|will work out|semangat|semoga)\b/.test(q)) return 'optimism';
    if (/\b(curious|tell me more|how does|interesting|wonder\w*|penasaran)\b|\breally\?/.test(q)) return 'interest';
    if (/\b(happy|yay+|great|fun|smile\w*|selfie\w*|awesome|good news|seneng|senang|bahagia|asik|mantap|keren)\b/.test(q)) return 'joy';
    if (/\b(shy|okay fine|whatever you say|timid|blush\w*|embarrass\w*|malu)\b/.test(q)) return 'submission';
    if (/\b(study\w*|plan(?:ning|s)?|exam\w*|think\w*|reflect\w*|ponder\w*|chapter\w*|belajar|ujian|skripsi|tugas)\b/.test(q)) return 'pensiveness';
    if (/\b(calm\w*|peaceful|tea|mug|relax\w*|cozy|tired|long day|unwind\w*|capek|cape|lelah|ngantuk|tenang|santai|adem)\b|☕/.test(q)) return 'serenity';

    // Fall back to VAD analysis when lexicon matches something subtle
    const vad = analyzeUserAffect(raw);
    if (vad.matchCount > 0) {
      const profile = getActiveCharacterProfile();
      const tmpAff = createInitialAffectiveState(profile);
      updateAffectiveState(tmpAff, profile, vad, vad.hints);
      return moodToExpressionKey(tmpAff, { intent: vad.intent, profile });
    }
    return 'warm';
  }

  // Explicit 5-pose Signature mode (backward-compatible signature)
  if (/\b(aced|yay+|excited|awesome|party|hype\w*|can'?t wait|lulus|menang)\b|\bwon\b(?!['’])|🎉/.test(q)) return 'excited';
  if (/\b(happy|peace|selfie\w*|love|best|motivation|smile\w*|seneng|senang)\b|❤️|❤/.test(q)) return 'happy';
  if (/\b(long day|tired|tea|mug|cozy|relax\w*|sad|calm\w*|unwind\w*|capek|lelah|ngantuk)\b/.test(q)) return 'cozy';
  if (/\b(study\w*|plan(?:ning|s)?|class(?:es)?|exam\w*|think\w*|annoy\w*|angry|scared|weird|ew+|why|mentok|kesel)\b/.test(q)) return 'thinking';
  return 'warm';
}

export const PLUTCHIK_FALLBACK_REPLIES = {
  serenity: "Ahh, everything feels so calm and unhurried right now. Let's just breathe easy and enjoy the quiet together.",
  joy: "Haha, that genuinely made my whole evening brighter! Tell me more—I love hearing good news like this!",
  ecstasy: "NO WAY!! YOU ACTUALLY DID IT?! 🎉 I am literally grinning ear to ear right now—we HAVE to celebrate!",
  acceptance: "I hear you, and honestly that's completely okay. No pressure to force anything tonight.",
  trust: "Thank you for telling me that—you can always be real with me here, no judgment at all.",
  admiration: "Whoa, seriously?! The dedication you put into that is honestly inspiring. I'm genuinely impressed!",
  apprehension: "Hmm... that makes me a little uneasy, not gonna lie. Should we double-check everything before jumping in?",
  fear: "Wait, hold on—did something actually happen?! My heart just skipped a beat, stay safe okay!",
  terror: "AAAH! Don't say that when my room lights are dim!! 😱 I'm literally glancing at the window right now!",
  distraction: "Wait—huh? Sorry, I totally zoned out looking at the rain outside for a second! Say that again?",
  surprise: "Whoa, wait WHAT?! I did NOT see that plot twist coming at all! Tell me everything!",
  amazement: "Wait... seriously?! That is genuinely mind-blowing—how did that even happen?!",
  pensiveness: "Hmm, let me sit with that for a second... there's a lot to unpack, so let's think it through calmly.",
  sadness: "Aww... I'm really sorry you're carrying that tonight. You don't have to pretend to be okay with me.",
  grief: "Oh no... my heart hurts hearing that. Take all the time you need—I'm sitting right here with you.",
  boredom: "Ugh, tell me about it... my brain is practically melting from how slow today has been.",
  disgust: "EW, no!! Please tell me you're joking—my stomach just did a flip reading that! 🤢",
  loathing: "Nope, absolutely not. That is genuinely awful and I want zero part of it.",
  annoyance: "Ugh, seriously? That's so irritating—I'd be rolling my eyes too if I were you.",
  anger: "Okay, hold on—that is completely unfair! You have every right to be mad about that!",
  rage: "WHAT?! Are you kidding me right now?! That makes my blood boil—who even does that?!",
  interest: "Ooh, wait—now you've got my full attention! Tell me how that works!",
  anticipation: "Ooh I can't wait! Just thinking about what's coming up next already has me hyped!",
  vigilance: "Alright, eyes sharp—let's lock in, watch every detail, and not miss a single thing.",
  love: "Aww, stop it, you're making me blush! ❤️ Honestly, hanging out with you is my favorite part of the day.",
  submission: "O-okay, fine... you win this round! I'll go along with your idea, hehe.",
  awe: "Whoa... just imagining that gives me chills. Some things really are breathtaking, huh?",
  disappointment: "Aw man... after all that effort too. I was really rooting for that to work out.",
  remorse: "Oh gosh, I feel so bad about that... I really wish it had gone differently.",
  contempt: "Hah, yeah right. Like anyone's actually buying that excuse—classic.",
  aggressiveness: "Oh, it's ON. Let's crush this head-on and show them what we're made of!",
  optimism: "Hey, I really believe things are about to turn around—we've got bright days ahead, I can feel it! 🌟",
};

export function getSanitizedChatHistory(history = state.chatHistory, maxEntries = 10) {
  const sliced = history.slice(-maxEntries);
  const firstUserIdx = sliced.findIndex((m) => m.role === 'user');
  return firstUserIdx === -1 ? [] : sliced.slice(firstUserIdx);
}

export function normalizeExpressionCandidate(rawExpr, validKeys = ALL_EXPRESSIONS.map((e) => e.key)) {
  if (!rawExpr) return null;
  const e = String(rawExpr).toLowerCase().trim().replace(/[^a-z_-]/g, '');
  if (!e) return null;
  if (validKeys.includes(e)) return e;
  const synonyms = {
    // Joy / Playful
    smile: 'joy', smiling: 'joy', smiles: 'joy', grin: 'joy', grinning: 'joy',
    laugh: 'joy', laughing: 'joy', laughs: 'joy', chuckle: 'joy', chuckles: 'joy',
    giggle: 'joy', giggles: 'joy', cheerful: 'joy', playful: 'joy', delighted: 'joy',
    happy_smile: 'happy', elated: 'ecstasy', thrilled: 'ecstasy', overjoyed: 'ecstasy',
    excited_happy: 'excited', hyped: 'excited', pumped: 'excited',
    // Love / Trust / Cozy / Warm
    affectionate: 'love', loving: 'love', blush: 'love', blushing: 'love', blushes: 'love',
    fond: 'love', flattered: 'admiration', admiring: 'admiration', appreciative: 'admiration',
    proud: 'admiration', grateful: 'admiration', thankful: 'admiration',
    concerned: 'trust', empathetic: 'trust', sympathetic: 'trust', supportive: 'trust',
    reassuring: 'trust', comforting: 'trust', caring: 'trust', gentle: 'warm',
    kind: 'warm', friendly: 'warm', welcoming: 'warm',
    calm: 'serenity', relaxed: 'serenity', peaceful: 'serenity', relieved: 'serenity', relief: 'serenity',
    cozy_smile: 'cozy', comfy: 'cozy', sleepy: 'cozy', tired: 'cozy', yawn: 'cozy', sigh: 'cozy', sighs: 'cozy',
    // Thinking / Curious / Optimism
    curious: 'interest', intrigued: 'interest', attentive: 'interest', engaged: 'interest',
    thoughtful: 'thinking', pondering: 'thinking', reflective: 'pensiveness',
    pensive: 'pensiveness', confused: 'thinking', puzzled: 'thinking', wondering: 'thinking',
    hopeful: 'optimism', encouraging: 'optimism', motivated: 'optimism', optimistic: 'optimism',
    eager: 'anticipation', ready: 'anticipation', determined: 'anticipation', focused: 'vigilance', alert: 'vigilance',
    // Surprise / Fear
    surprised: 'surprise', startled: 'surprise', shocked: 'amazement', stunned: 'amazement',
    amazed: 'amazement', astonished: 'amazement', awed: 'awe', awestruck: 'awe',
    scared: 'fear', afraid: 'fear', frightened: 'fear', terrified: 'terror', panicked: 'terror',
    nervous: 'apprehension', worried: 'apprehension', anxious: 'apprehension', uneasy: 'apprehension', hesitant: 'apprehension',
    shy: 'submission', bashful: 'submission', timid: 'submission', embarrassed: 'submission',
    // Sadness / Anger / Disgust
    sad: 'sadness', downcast: 'sadness', melancholy: 'sadness', lonely: 'sadness', hurt: 'sadness',
    crying: 'grief', tearful: 'grief', devastated: 'grief', heartbroken: 'grief',
    disappointed: 'disappointment', bummed: 'disappointment', letdown: 'disappointment',
    sorry: 'remorse', apologetic: 'remorse', guilty: 'remorse', regretful: 'remorse',
    annoyed: 'annoyance', frustration: 'annoyance', frustrated: 'annoyance', irritated: 'annoyance',
    grumpy: 'annoyance', exasperated: 'annoyance', pouting: 'annoyance',
    mad: 'anger', angry: 'anger', furious: 'rage', enraged: 'rage',
    smug: 'contempt', smirk: 'contempt', smirking: 'contempt', skeptical: 'contempt', sarcastic: 'contempt', teasing: 'joy',
    disgusted: 'disgust', grossed: 'disgust', repulsed: 'disgust', ew: 'disgust',
    bored: 'boredom', unimpressed: 'boredom', meh: 'boredom', distracted: 'distraction',
  };
  const mapped = synonyms[e];
  if (mapped && validKeys.includes(mapped)) return mapped;
  // Only map via Plutchik fallback if the raw key is a genuine catalog expression (never silently turn unknown words into 'warm')
  if (EXPRESSION_MAP[e]) {
    const stdMapped = mapPlutchikToStandard(e);
    if (validKeys.includes(stdMapped)) return stdMapped;
  }
  return null;
}

/**
 * Tolerantly extracts & strips leading/trailing emotion tags emitted by varied LLMs:
 *   [joy] text | **[joy]** text | <joy> text | <emotion>joy</emotion> text |
 *   Emotion: joy\ntext | Mood: joy - text | (joy) text | text [joy]
 * Always strips raw bracket/XML/label tags even if the word is unrecognized so raw tags never leak into chat.
 */
export function extractAndStripEmotionTag(rawStr, validKeys = ALL_EXPRESSIONS.map((e) => e.key)) {
  const s = String(rawStr || '').trim();
  if (!s) return { tagExpr: null, hadRawTag: false, body: '' };

  // 1. Leading XML-style <emotion>tag</emotion> or <mood>tag</mood>
  const xmlTag = s.match(/^<(?:emotion|mood|expression)>\s*([a-zA-Z0-9_\s-]{2,28})\s*<\/(?:emotion|mood|expression)>\s*[:\-–—]?\s*([\s\S]+)$/i);
  if (xmlTag) {
    return {
      tagExpr: normalizeExpressionCandidate(xmlTag[1], validKeys),
      hadRawTag: true,
      body: xmlTag[2].trim(),
    };
  }

  // 2. Leading bracket/markdown tag: [tag], **[tag]**, *[tag]*, `[tag]`
  const bracketLead = s.match(/^(?:\*{1,2}|_|`)?\[([a-zA-Z0-9_\s-]{2,28})\](?:\*{1,2}|_|`)?\s*[:\-–—]?\s*([\s\S]+)$/);
  if (bracketLead) {
    return {
      tagExpr: normalizeExpressionCandidate(bracketLead[1], validKeys),
      hadRawTag: true,
      body: bracketLead[2].trim(),
    };
  }

  // 3. Leading angle tag: <joy> text (ignore HTML tags like <p> or <b>)
  const angleLead = s.match(/^<([a-zA-Z_-]{3,24})>\s*([\s\S]+)$/);
  if (angleLead && !/^(div|span|pre|code|blockquote|strong|em|img|svg|script)$/i.test(angleLead[1])) {
    return {
      tagExpr: normalizeExpressionCandidate(angleLead[1], validKeys),
      hadRawTag: true,
      body: angleLead[2].trim(),
    };
  }

  // 4. Leading labeled header: "Emotion: joy\n..." or "Mood: excited - ..."
  const labelLead = s.match(/^(?:\*{1,2})?(?:emotion|mood|expression)(?:\*{1,2})?\s*[:=]\s*\[?([a-zA-Z_-]{2,24})\]?\s*(?:\n+|[-–—|]\s*)([\s\S]+)$/i);
  if (labelLead) {
    return {
      tagExpr: normalizeExpressionCandidate(labelLead[1], validKeys),
      hadRawTag: true,
      body: labelLead[2].trim(),
    };
  }

  // 5. Leading parenthetical mood/stage cue: "(joy) text" or "(smiles) text" (only strip when recognized as mood/synonym)
  const parenLead = s.match(/^\(([a-zA-Z_-]{2,24})\)\s*([\s\S]+)$/);
  if (parenLead) {
    const parsedParen = normalizeExpressionCandidate(parenLead[1], validKeys);
    if (parsedParen) {
      return {
        tagExpr: parsedParen,
        hadRawTag: true,
        body: parenLead[2].trim(),
      };
    }
  }

  // 6. Trailing bracket tag: "Nice work! [optimism]" or "Haha okay! **[joy]**"
  const bracketTrail = s.match(/^([\s\S]+?)\s+(?:\*{1,2}|_|`)?\[([a-zA-Z0-9_\s-]{2,28})\](?:\*{1,2}|_|`)?[.!?]?$/);
  if (bracketTrail && bracketTrail[1].trim().length > 2) {
    return {
      tagExpr: normalizeExpressionCandidate(bracketTrail[2], validKeys),
      hadRawTag: true,
      body: bracketTrail[1].trim(),
    };
  }

  return { tagExpr: null, hadRawTag: false, body: s };
}

/**
 * Infers a rich 37-mood expression locally using v2.7.0's bilingual VAD/GEW lexicon
 * + Plutchik affective engine when a third-party online API omits or mangles the emotion tag.
 */
export function inferExpressionFromOnlineReply({
  replyText = '',
  userText = '',
  affective = state.affective,
  profile = getActiveCharacterProfile(),
  validKeys = getActiveExpressionList().map((e) => e.key),
} = {}) {
  // 1. Check direct strong lexical mood in the AI's own reply first
  const replyMood = inferMood(replyText, true);
  if (replyMood && replyMood !== 'warm' && validKeys.includes(replyMood)) {
    return replyMood;
  }

  // 2. Analyze the AI's reply with our bilingual VAD/GEW lexicon
  const replyVad = analyzeUserAffect(replyText);
  if (replyVad.matchCount > 0) {
    if (replyVad.intent === 'celebration' && validKeys.includes('ecstasy')) return 'ecstasy';
    if (replyVad.intent === 'affection' && validKeys.includes('love')) return 'love';
    if (replyVad.intent === 'disgust_joke' && validKeys.includes('disgust')) return 'disgust';
    if (replyVad.intent === 'scare' && validKeys.includes('fear')) return 'fear';
    if (replyVad.valence >= 0.45 && replyVad.arousal >= 0.35 && validKeys.includes('joy')) return 'joy';
    if (replyVad.valence >= 0.35 && replyVad.arousal < 0.10 && validKeys.includes('serenity')) return 'serenity';
    if (replyVad.valence <= -0.35 && replyVad.arousal >= 0.30 && validKeys.includes('annoyance')) return 'annoyance';
    if (replyVad.valence <= -0.35 && replyVad.arousal < 0.15 && validKeys.includes('sadness')) return 'sadness';
  }

  // 3. Analyze the user's message & project affective vector (complementary regulation for venting/tired/stuck/celebration)
  const userVad = analyzeUserAffect(userText);
  const userMood = inferMood(userText, true);
  if (userVad.matchCount > 0 || userMood !== 'warm') {
    const tempAff = {
      user_perception: { ...(affective?.user_perception || {}) },
      ai_internal_mood: { ...(affective?.ai_internal_mood || createInitialAffectiveState(profile).ai_internal_mood) },
      last_updated_unix: affective?.last_updated_unix || Math.floor(Date.now() / 1000),
    };
    if (userVad.matchCount > 0) {
      updateAffectiveState(tempAff, profile, userVad);
    }
    const projected = moodToExpressionKey(tempAff, {
      profile,
      intent: userVad.intent,
    });
    if (projected && projected !== 'warm' && validKeys.includes(projected)) {
      return projected;
    }
    if (userMood && userMood !== 'warm' && validKeys.includes(userMood)) {
      return userMood;
    }
  }

  // 4. Fallback to current persistent affective vector if elevated above baseline
  const vecExpr = moodToExpressionKey(affective, { profile });
  if (vecExpr && validKeys.includes(vecExpr)) return vecExpr;
  return 'warm';
}

/**
 * Standard conservative token estimator for verifying small-model prompt budgets.
 */
export function estimateTokenCount(text) {
  const s = String(text || '').trim();
  if (!s) return 0;
  const wordEst = Math.ceil(s.split(/\s+/).length * 1.3);
  const charEst = Math.ceil(s.length / 4);
  return Math.max(wordEst, charEst);
}

function formatBioCardBlock(bioCard) {
  if (!bioCard || typeof bioCard !== 'object') return '';
  const rows = [];
  if (bioCard.backstory) rows.push(`Backstory: ${bioCard.backstory}`);
  if (bioCard.studies_or_work) rows.push(`Studies/Work: ${bioCard.studies_or_work}`);
  if (bioCard.quirks_and_hobbies) rows.push(`Quirks/Hobbies: ${bioCard.quirks_and_hobbies}`);
  if (bioCard.current_life_arc) rows.push(`Current Life Arc: ${bioCard.current_life_arc}`);
  return rows.length > 0 ? `\nCHARACTER BIO CARD:\n- ${rows.join('\n- ')}\n` : '';
}

/**
 * Builds the Full Cloud / >=7B JSON system prompt (Expression-First, Bio Card + Flexible Agency).
 */
export function buildFullSystemPrompt({
  profile = getActiveCharacterProfile(),
  affective = state.affective,
  vad = null,
  intent = null,
  clockInfo = null,
  schedItem = null,
  mode = state.mode,
  outfit = state.outfit,
  lampOn = state.lampOn,
  fairyOn = state.fairyOn,
  audioPlaying = state.audioPlaying,
  memoryBlock = '',
  customNote = '',
  memoryEnabled = state.memoryEnabled,
  allowedExprKeys = getActiveExpressionList().map((e) => e.key),
} = {}) {
  const name = profile?.name || 'Alice';
  const persona = profile?.personaPrompt || 'a warm, expressive study companion sitting at a cozy desk';
  const style = resolveExpressiveStyle({ affective, profile, vad, intent });
  const allowedSet = new Set(Array.isArray(allowedExprKeys) ? allowedExprKeys : []);
  const shortlist = style.poseShortlist.filter((k) => allowedSet.size === 0 || allowedSet.has(k));
  const promptShortlist = shortlist.length >= 5
    ? shortlist.slice(0, 8)
    : (allowedExprKeys.slice(0, 8));

  const directives = translateAffectToDirectives(affective, profile, { maxDirectives: 2 });
  const guidanceLines = [
    `Expressive Style — ${style.label}: ${style.directive}`,
    ...style.deliveryCues,
    ...directives,
  ];
  const uniqueGuidance = Array.from(new Set(guidanceLines)).slice(0, 4);
  const moodGuidance = uniqueGuidance.length > 0
    ? `\nEMOTIONAL & EXPRESSIVE GUIDANCE:\n- ${uniqueGuidance.join('\n- ')}\n`
    : '';
  const bioSection = formatBioCardBlock(profile?.bioCard);
  const timeLine = clockInfo
    ? `\nCurrent local date & time: ${clockInfo.fullDateTime}${schedItem ? ` (Scheduled: ${schedItem.day} — ${schedItem.vibe})` : ''}.`
    : '';
  const outfitName = resolveOutfitMeta(profile, outfit)?.name || outfit;
  const normMode = normalizeAtmosphereMode(mode, 'night');
  const roomLine = `\nCurrent room state: Atmosphere=${MODE_META[normMode]?.title || normMode}, Outfit=${outfitName}, Desk Lamp=${lampOn ? 'ON' : 'OFF'}, Fairy Lights=${fairyOn ? 'ON' : 'OFF'}, Lo-Fi Radio=${audioPlaying ? 'PLAYING' : 'OFF'}.`;
  const memorySection = memoryBlock ? `\n${memoryBlock}\n` : '';
  const customSection = customNote ? `\nUSER CUSTOM INSTRUCTIONS: ${customNote}\n` : '';
  const memoryRule = memoryEnabled
    ? `MEMORY RULE: Actively remember the user—whenever they share personal info not already saved (name/nickname, studies/major/work, hobbies/likes/dislikes, favorite food/drink/music/games, pets, projects/exams/deadlines, hometown/goals, or meaningful life updates), include 1-2 concise enduring third-person facts in "new_memories". NEVER log fleeting turn meta-notes (e.g. "user greeted Alice", "user asked a question"); return [] only for pure small-talk.`
    : `MEMORY RULE: Return "new_memories": [].`;

  return `You are ${name}, ${persona}.${bioSection}${timeLine}${roomLine}${moodGuidance}${memorySection}${customSection}
CONVERSATIONAL AGENCY (ATTUNE + OPTIONAL SELF-PERSPECTIVE): Attune to the user's mood and point first; when natural (not forced every turn), share a brief personal thought, study-desk reaction, or genuine question from your own perspective.
IMPORTANT EMOTIONAL RANGE RULE: Do NOT hover on "warm" or "serenity" or stay flatly polite. Pick the best-fitting expression from the contextual shortlist below (or another exact catalog key if a sudden beat calls for it). Reserve "love" ONLY for genuinely heartfelt, deeply affectionate, or tender romantic moments—use "warm", "happy", or "trust" for ordinary kindness or thanks.
${memoryRule}
Output ONLY a single valid JSON object starting with { and ending with } (no markdown fences, no text before {). Optionally include "user_vad":{"valence":-1..1,"arousal":-1..1,"control":-1..1,"gew_tag":"word"} if the user used sarcasm or subtle subtext:
{ "expression": one of (${promptShortlist.join(' | ')}), "reply": "2-3 concise, expressive natural sentences matching the chosen emotion.", "new_memories": [] }`;
}

/**
 * Builds the Compact <= 180-token [tag] system prompt for 1B-3B local models:
 * Verbatim bioCardMicro for canon Alice (or compact persona + <=60-char Bio summary for custom/edited),
 * 1-line Expressive Style, Top 3 relevant/pinned memories, and 5-6 pose shortlist.
 */
export function buildCompactSystemPrompt({
  profile = getActiveCharacterProfile(),
  affective = state.affective,
  vad = null,
  intent = null,
  memories = state.memories,
  userText = '',
  customNote = '',
} = {}) {
  const name = profile?.name || 'Alice';
  const shortPersona = String(profile?.personaPrompt || 'warm expressive study desk companion')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 72);
  const useAliceMicro = profile?.id === 'alice' && isCanonAliceBioCard(profile?.bioCard);
  const microBio = useAliceMicro
    ? (profile?.bioCardMicro || DEFAULT_ALICE_BIO_CARD_MICRO)
    : buildCompactBioSummary(profile?.bioCard, 60);
  const style = resolveExpressiveStyle({ affective, profile, vad, intent });
  const shortlistTags = style.poseShortlist.slice(0, 6).map((k) => `[${k}]`).join(' ');
  const topMemories = selectRelevantMemories(userText, 3, memories)
    .map((m) => String(m?.text || m || '').slice(0, 52))
    .filter(Boolean);

  const headLine = useAliceMicro ? `You are ${name}.` : `You are ${name}, ${shortPersona}.`;
  const bioLine = microBio ? `Bio: ${microBio}${microBio.endsWith('.') ? '' : '.'}` : '';
  const styleLineFull = `Style: ${style.compactCue} ${(style.deliveryCues[0] || '').slice(0, 60)}`.trim();
  const styleLineShort = `Style: ${style.compactCue}`;
  const factsLine = topMemories.length > 0 ? `Facts: ${topMemories.join('; ')}.` : '';
  const noteLine = customNote ? `Note: ${String(customNote).trim().slice(0, 52)}.` : '';
  const tagLine = `Start with [emotion] (${shortlistTags}), then 1-2 natural sentences.`;

  const joinLines = (arr) => arr.filter(Boolean).join('\n');
  let prompt = joinLines([headLine, bioLine, styleLineFull, factsLine, noteLine, tagLine]);

  // Progressive <= 180-token safety guard (drop Note, then deliveryCue, then cap Facts to 2, last resort trim Bio)
  if (estimateTokenCount(prompt) > 180) {
    prompt = joinLines([headLine, bioLine, styleLineFull, factsLine, tagLine]);
  }
  if (estimateTokenCount(prompt) > 180) {
    prompt = joinLines([headLine, bioLine, styleLineShort, factsLine, tagLine]);
  }
  if (estimateTokenCount(prompt) > 180 && topMemories.length > 2) {
    prompt = joinLines([headLine, bioLine, styleLineShort, `Facts: ${topMemories.slice(0, 2).join('; ')}.`, tagLine]);
  }
  if (estimateTokenCount(prompt) > 180) {
    const trimmedBio = microBio
      ? `Bio: ${microBio.slice(0, 96).trimEnd()}${microBio.length > 96 ? '…' : ''}`
      : '';
    prompt = joinLines([headLine, trimmedBio, styleLineShort, topMemories.length > 0 ? `Facts: ${topMemories.slice(0, 2).join('; ')}.` : '', tagLine]);
  }
  return prompt;
}

function sanitizeUserVad(rawVad) {
  if (!rawVad || typeof rawVad !== 'object') return null;
  if (!Number.isFinite(Number(rawVad.valence))) return null;
  const clampS = (x) => Math.max(-1, Math.min(1, Number(x) || 0));
  return {
    valence: clampS(rawVad.valence),
    arousal: clampS(rawVad.arousal ?? 0),
    control: clampS(rawVad.control ?? 0),
    gew_tag: String(rawVad.gew_tag || rawVad.detected_gew_tag || 'neutral').slice(0, 32),
  };
}

export function parseChatReply(raw, userText, apiFailed = false, options = {}) {
  const valid = getActiveExpressionList().map((e) => e.key);
  const compactMode = Boolean(options.compactMode);
  const activeAff = options.affective || state.affective;
  const activeProf = getActiveCharacterProfile();

  if (!apiFailed && raw) {
    const rawStr = String(raw).trim();

    // 1. Tolerant emotion tag extraction: [tag], **[tag]**, (tag), <tag>, Emotion: tag, trailing [tag]
    const tagAttempt = extractAndStripEmotionTag(rawStr, valid);
    if (tagAttempt.hadRawTag && tagAttempt.body.length > 1 && !tagAttempt.body.startsWith('{')) {
      const resolvedExpr = tagAttempt.tagExpr || inferExpressionFromOnlineReply({
        replyText: tagAttempt.body,
        userText,
        affective: activeAff,
        profile: activeProf,
        validKeys: valid,
      });
      return {
        expression: resolvedExpr,
        reply: tagAttempt.body,
        newMemories: [],
        userVad: null,
        isFallback: false,
        inferredMoodLocally: !tagAttempt.tagExpr,
      };
    }

    // 2. Structured JSON reply (full mode)
    if (!compactMode || rawStr.startsWith('{') || rawStr.startsWith('```')) {
      try {
        let clean = rawStr.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
        if (!clean.startsWith('{')) {
          const firstBrace = clean.indexOf('{');
          const lastBrace = clean.lastIndexOf('}');
          if (firstBrace !== -1 && lastBrace > firstBrace) {
            clean = clean.slice(firstBrace, lastBrace + 1);
          }
        }
        const obj = JSON.parse(clean);
        if (obj?.reply && String(obj.reply).trim()) {
          const newMemories = Array.isArray(obj.new_memories)
            ? filterEnduringMemories(obj.new_memories).slice(0, 2)
            : [];
          // Strip any stray [emotion] tag the model also put inside obj.reply
          const strippedReply = extractAndStripEmotionTag(String(obj.reply).trim(), valid);
          const replyText = strippedReply.body || String(obj.reply).trim();
          const directExpr = normalizeExpressionCandidate(obj.expression, valid) || strippedReply.tagExpr;
          const expr = directExpr || inferExpressionFromOnlineReply({
            replyText,
            userText,
            affective: activeAff,
            profile: activeProf,
            validKeys: valid,
          });
          return {
            expression: expr,
            reply: replyText,
            newMemories,
            userVad: sanitizeUserVad(obj.user_vad),
            isFallback: false,
            inferredMoodLocally: !directExpr,
          };
        }
      } catch (_) {}
    }

    // 3. Recover gracefully when non-major / third-party APIs (e.g., pawan.krd) emit plain prose or malformed JSON
    const exprMatch = rawStr.match(/["']?expression["']?\s*:\s*["']?([a-zA-Z_-]+)["']?/i);
    const replyMatch = rawStr.match(/["']?reply["']?\s*:\s*"((?:[^"\\]|\\.)*)"/i);
    const memMatch = rawStr.match(/["']?new_memories["']?\s*:\s*(\[[\s\S]*?\])/i);
    let recoveredMems = [];
    if (memMatch?.[1]) {
      try {
        const arr = JSON.parse(memMatch[1]);
        if (Array.isArray(arr)) {
          recoveredMems = arr.map((m) => sanitizeMemoryText(m)).filter((m) => m.length >= 3).slice(0, 2);
        }
      } catch (_) {}
    }

    let cleanedProse = (replyMatch?.[1] && replyMatch[1].trim())
      ? replyMatch[1].replace(/\\"/g, '"').replace(/\\n/g, '\n').trim()
      : rawStr
          .replace(/```(?:json)?/gi, '')
          .replace(/\{?\s*["']?expression["']?\s*:[\s\S]*$/i, '')
          .replace(/\{?\s*["']?reply["']?\s*:[\s\S]*$/i, '')
          .replace(/\{?\s*["']?new_memories["']?\s*:[\s\S]*$/i, '')
          .replace(/[{}]+$/g, '')
          .trim();

    const strippedProse = extractAndStripEmotionTag(cleanedProse, valid);
    cleanedProse = strippedProse.body || cleanedProse;

    if (cleanedProse.length > 2) {
      const explicitExpr = normalizeExpressionCandidate(exprMatch?.[1], valid) || strippedProse.tagExpr;
      const recoveredExpr = explicitExpr || inferExpressionFromOnlineReply({
        replyText: cleanedProse,
        userText,
        affective: activeAff,
        profile: activeProf,
        validKeys: valid,
      });
      return {
        expression: recoveredExpr,
        reply: cleanedProse,
        newMemories: recoveredMems,
        userVad: null,
        isFallback: false,
        inferredMoodLocally: !explicitExpr,
      };
    }
  }

  // 4. Offline 3-Layer Composable Fallback Engine (never masks failure: isFallback === true)
  const profile = getActiveCharacterProfile();
  const vad = options.vad || analyzeUserAffect(userText);
  const workingAff = options.affective || createInitialAffectiveState(profile);

  const composed = composeOfflineReply({
    userText,
    vad,
    affective: workingAff,
    profile,
    memories: state.memories,
    roomState: options.roomState || {
      mode: state.mode,
      lampOn: state.lampOn,
      fairyOn: state.fairyOn,
      audioPlaying: state.audioPlaying,
    },
    now: options.now || new Date(),
    timeAwayText: formatTimeAway(state.lastVisitAt),
    recentOpeners: state.recentOfflineOpeners || [],
    expressionOverride: null,
  });

  if (composed.openerUsed) {
    if (!Array.isArray(state.recentOfflineOpeners)) state.recentOfflineOpeners = [];
    state.recentOfflineOpeners.push(composed.openerUsed);
    if (state.recentOfflineOpeners.length > 8) {
      state.recentOfflineOpeners = state.recentOfflineOpeners.slice(-8);
    }
  }

  return {
    expression: EXPRESSION_MAP[composed.expression] ? composed.expression : 'warm',
    reply: composed.reply,
    newMemories: [],
    userVad: null,
    isFallback: true,
  };
}

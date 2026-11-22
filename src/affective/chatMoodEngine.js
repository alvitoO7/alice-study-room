import {
  ALL_EXPRESSIONS,
  PLUTCHIK_EXPRESSIONS,
  EXPRESSION_MAP,
  OUTFIT_META,
  MODE_META,
  mapPlutchikToStandard,
} from '../character/aliceCatalog.js';
import {
  state,
  getActiveCharacterProfile,
  getActiveExpressionList,
  sanitizeMemoryText,
  selectRelevantMemories,
  formatTimeAway,
} from '../character/statePersistence.js';
import { analyzeUserAffect } from './vadLexicon.js';
import {
  createInitialAffectiveState,
  updateAffectiveState,
  moodToExpressionKey,
  translateAffectToDirectives,
} from './affectiveEngine.js';
import { composeOfflineReply } from './offlineComposer.js';

// =========================================================================
// UNIFIED 37-EXPRESSION CHAT MOOD, DUAL PROMPT PROFILES & REPLY PARSER
// =========================================================================

const NEGATED_POSITIVE_RE = /\b(not|no|never|don't|dont|isn't|isnt|aren't|arent|nggak|gak|ga|tidak|bukan|kurang)\s+(?:\w+\s+){0,2}(happy|joy|joyful|excited|glad|great|awesome|good|seneng|senang|bahagia|seru|semangat)\b/i;

export function inferMood(text, expanded = true) {
  const raw = String(text || '');
  const q = raw.toLowerCase();

  // Check explicit negation of positive emotions first ("not happy", "nggak senang")
  if (NEGATED_POSITIVE_RE.test(q)) {
    return expanded ? 'sadness' : 'cozy';
  }

  if (expanded) {
    // Direct emotion name match (word-bounded)
    for (const e of PLUTCHIK_EXPRESSIONS) {
      if (new RegExp(`\\b${e.key}\\b`, 'i').test(q)) return e.key;
    }
    // Intense & specific patterns (bilingual EN + ID, word-bounded)
    if (/\b(furious|infuriat\w*|enrag\w*|hate you|shut up|wtf|unacceptable|livid|murka|ngamuk)\b|🤬/.test(q)) return 'rage';
    if (/\b(angry|mad|pissed|unfair|jerk|rude|stupid|marah|kesel|kesal)\b|😡/.test(q)) return 'anger';
    if (/\b(annoy\w*|ugh+|irritat\w*|bother\w*|stop poking|frustrat\w*|sigh\w*|bete|sebel|nyebelin)\b|😠/.test(q)) return 'annoyance';
    if (/\b(terrifi\w*|horror|ghost\w*|monster\w*|scream\w*|nightmare\w*|behind you|horor|hantu|pocong|merinding)\b|😱/.test(q)) return 'terror';
    if (/\b(scared|afraid|creepy|panic\w*|freak(?:ing)? out|spooky|dark(?:ness)?|takut|serem|panik)\b|😨/.test(q)) return 'fear';
    if (/\b(nervous|worried|anxious|uneasy|unsure|deadline\w*|stress\w*|stres|cemas|khawatir|grogi|overwhelm\w*|mentok|buntu)\b|😟/.test(q)) return 'apprehension';
    if (/\b(devastat\w*|heartbreak\w*|heartbroken|passed away|funeral|sobbing|crying|patah hati|berduka|nangis)\b|😭/.test(q)) return 'grief';
    if (/\b(sad|lonely|feeling down|so down|downcast|hurt|miss you|feeling blue|depress\w*|sedih|galau|kesepian|kangen)\b|😢/.test(q)) return 'sadness';
    if (/\b(disappoint\w*|let down|failed|didn'?t make it|bummer|flopped|kecewa|gagal)\b|😞/.test(q)) return 'disappointment';
    if (/\b(sorry|apologiz\w*|regret\w*|my fault|guilty|messed up|nyesel|menyesal|maaf)\b|😔/.test(q)) return 'remorse';
    if (/\b(loath\w*|despise\w*|revolting|vile|abhor\w*|detest\w*|najis)\b/.test(q)) return 'loathing';
    if (/\b(ew+|gross|disgust\w*|yuck\w*|nasty|rotten|pineapple on ramen|jijik|ilfeel|mual|jorok)\b|🤢|🤮/.test(q)) return 'disgust';
    if (/\b(pathetic|whatever|ridiculous|eye ?roll\w*|smug|yeah right|excuses)\b/.test(q)) return 'contempt';
    if (/\b(bored|boring|yawn\w*|nothing to do|so slow|dull|bosen|bosan|gabut)\b|😒/.test(q)) return 'boredom';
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
  if (validKeys.includes(e)) return e;
  const synonyms = {
    frustration: 'annoyance', frustrated: 'annoyance', irritated: 'annoyance', grumpy: 'annoyance',
    mad: 'anger', furious: 'rage', annoyed: 'annoyance',
    scared: 'fear', afraid: 'fear', nervous: 'apprehension', worried: 'apprehension',
    sad: 'sadness', crying: 'grief', lonely: 'sadness',
    cheerful: 'joy', playful: 'joy',
    calm: 'serenity', relaxed: 'serenity',
    curious: 'interest', confused: 'distraction',
    surprised: 'surprise', shocked: 'amazement', affectionate: 'love', loving: 'love',
    disgusted: 'disgust', bored: 'boredom',
  };
  const mapped = synonyms[e];
  if (mapped && validKeys.includes(mapped)) return mapped;
  const stdMapped = mapPlutchikToStandard(mapped || e);
  if (validKeys.includes(stdMapped)) return stdMapped;
  return null;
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

/**
 * Builds the Full Cloud / >=7B JSON system prompt (character-agnostic, behavioral directives only).
 */
export function buildFullSystemPrompt({
  profile = getActiveCharacterProfile(),
  affective = state.affective,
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
  const directives = translateAffectToDirectives(affective, profile, { maxDirectives: 4 });
  const moodGuidance = directives.length > 0
    ? `\nEMOTIONAL & BEHAVIORAL GUIDANCE:\n- ${directives.join('\n- ')}\n`
    : '';
  const timeLine = clockInfo
    ? `\nCurrent local date & time: ${clockInfo.fullDateTime}${schedItem ? ` (Scheduled: ${schedItem.day} — ${schedItem.vibe})` : ''}.`
    : '';
  const roomLine = `\nCurrent room state: Atmosphere=${MODE_META[mode]?.title || mode}, Outfit=${OUTFIT_META[outfit]?.name || outfit}, Desk Lamp=${lampOn ? 'ON' : 'OFF'}, Fairy Lights=${fairyOn ? 'ON' : 'OFF'}, Lo-Fi Radio=${audioPlaying ? 'PLAYING' : 'OFF'}.`;
  const memorySection = memoryBlock ? `\n${memoryBlock}\n` : '';
  const customSection = customNote ? `\nUSER CUSTOM INSTRUCTIONS: ${customNote}\n` : '';
  const memoryRule = memoryEnabled
    ? `MEMORY RULE: Include "new_memories" as an array of 0-2 concise third-person facts ONLY if the user just shared a lasting personal detail (name, major/job, exams/goals, hobbies, favorites, pets, or meaningful life event) not already in your long-term memories. Return [] for casual banter.`
    : `MEMORY RULE: Return "new_memories": [].`;

  return `You are ${name}, ${persona}.${timeLine}${roomLine}${moodGuidance}${memorySection}${customSection}
IMPORTANT EMOTIONAL RANGE RULE: Do NOT hover on "warm" or "serenity" or stay flatly polite. React authentically across all 37 expressions (5 Signature Desk Poses: warm, happy, cozy, thinking, excited + 32 Plutchik emotions).
${memoryRule}
Output ONLY a single valid JSON object starting with { and ending with } (no markdown fences, no text before {). Optionally include "user_vad":{"valence":-1..1,"arousal":-1..1,"control":-1..1,"gew_tag":"word"} if the user used sarcasm or subtle subtext:
{ "expression": one of (${allowedExprKeys.join(' | ')}), "reply": "2-3 concise, expressive natural sentences matching the chosen emotion.", "new_memories": [] }`;
}

/**
 * Builds the Compact <= 180-token [tag] system prompt for 1B-3B local models:
 * Core character persona + Top 2 affective behavioral rules + Top 3 relevant memories.
 */
export function buildCompactSystemPrompt({
  profile = getActiveCharacterProfile(),
  affective = state.affective,
  memories = state.memories,
  userText = '',
  customNote = '',
} = {}) {
  const name = profile?.name || 'Alice';
  const shortPersona = String(profile?.personaPrompt || 'warm expressive study desk companion')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 95);
  const topDirectives = translateAffectToDirectives(affective, profile, { maxDirectives: 2 })
    .map((d) => d.slice(0, 92));
  const topMemories = selectRelevantMemories(userText, 3, memories)
    .map((m) => String(m?.text || m || '').slice(0, 68))
    .filter(Boolean);

  const lines = [
    `You are ${name}, ${shortPersona}.`,
    `Style: ${topDirectives.join(' ')}`,
  ];
  if (topMemories.length > 0) {
    lines.push(`Facts: ${topMemories.join('; ')}.`);
  }
  if (customNote) {
    lines.push(`Note: ${String(customNote).trim().slice(0, 72)}.`);
  }
  lines.push('Start reply with [emotion] (e.g. [joy], [cozy], [thinking], [annoyance], [sadness], [surprise], [trust], [optimism], [love], [fear], [disgust]), then 1-2 natural sentences.');
  return lines.join('\n');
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
  const defaultKey = 'warm';
  const compactMode = Boolean(options.compactMode);

  if (!apiFailed && raw) {
    const rawStr = String(raw).trim();

    // 1. Compact [emotion] tag format (also accepted if any model outputs it cleanly)
    const tagMatch = rawStr.match(/^\[([a-zA-Z_-]{2,24})\]\s*([\s\S]+)$/);
    if (tagMatch) {
      const taggedExpr = normalizeExpressionCandidate(tagMatch[1], valid);
      const body = tagMatch[2].trim();
      if (taggedExpr && body.length > 1) {
        return {
          expression: taggedExpr,
          reply: body,
          newMemories: [],
          userVad: null,
          isFallback: false,
        };
      }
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
            ? obj.new_memories.map((m) => sanitizeMemoryText(m)).filter((m) => m.length >= 3).slice(0, 2)
            : [];
          const expr = normalizeExpressionCandidate(obj.expression, valid) || defaultKey;
          return {
            expression: expr,
            reply: String(obj.reply).trim(),
            newMemories,
            userVad: sanitizeUserVad(obj.user_vad),
            isFallback: false,
          };
        }
      } catch (_) {}
    }

    // 3. Recover gracefully when non-Gemini/local models emit prose + malformed/unquoted JSON tail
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

    if (cleanedProse.length > 2) {
      const recoveredExpr = normalizeExpressionCandidate(exprMatch?.[1], valid)
        || inferMood(`${userText} ${cleanedProse}`, true);
      return {
        expression: recoveredExpr,
        reply: cleanedProse,
        newMemories: recoveredMems,
        userVad: null,
        isFallback: false,
      };
    }
  }

  // 4. Offline 3-Layer Composable Fallback Engine (never masks failure: isFallback === true)
  const profile = getActiveCharacterProfile();
  const vad = options.vad || analyzeUserAffect(userText);
  const workingAff = options.affective || createInitialAffectiveState(profile);
  const directMood = inferMood(userText, true);

  // Use exact inferred mood when there's a strong lexical hit; otherwise resolve via affective vector
  const hasDirectSignal = vad.matchCount > 0 || directMood !== 'warm';
  const exprOverride = hasDirectSignal ? directMood : null;

  const composed = composeOfflineReply({
    userText,
    vad,
    affective: workingAff,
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
    expressionOverride: exprOverride,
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

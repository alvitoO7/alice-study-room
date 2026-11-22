import { PLUTCHIK_EXPRESSIONS, mapPlutchikToStandard } from '../character/aliceCatalog.js';
import { state, getActiveExpressionList, sanitizeMemoryText } from '../character/statePersistence.js';

export function inferMood(text, expanded = state.expandedEmotions) {
  const q = String(text || '').toLowerCase();
  if (expanded) {
    // Direct emotion name match first (word-bounded)
    for (const e of PLUTCHIK_EXPRESSIONS) {
      if (new RegExp(`\\b${e.key}\\b`, 'i').test(q)) return e.key;
    }
    // Intense & specific patterns first (word-bounded so substrings like "new", "made", "won't" never false-match)
    if (/\b(furious|infuriat\w*|enrag\w*|hate you|shut up|wtf|unacceptable|livid)\b/.test(q)) return 'rage';
    if (/\b(angry|mad|pissed|unfair|jerk|rude|stupid)\b/.test(q)) return 'anger';
    if (/\b(annoy\w*|ugh+|irritat\w*|bother\w*|stop poking|frustrat\w*|sigh\w*)\b/.test(q)) return 'annoyance';
    if (/\b(terrifi\w*|horror|ghost\w*|monster\w*|scream\w*|nightmare\w*|behind you)\b|😱/.test(q)) return 'terror';
    if (/\b(scared|afraid|creepy|panic\w*|freak(?:ing)? out|spooky|dark(?:ness)?)\b/.test(q)) return 'fear';
    if (/\b(nervous|worried|anxious|uneasy|unsure|deadline\w*|stress\w*)\b/.test(q)) return 'apprehension';
    if (/\b(devastat\w*|heartbreak\w*|heartbroken|passed away|funeral|sobbing|crying)\b|😭/.test(q)) return 'grief';
    if (/\b(sad|lonely|feeling down|so down|downcast|hurt|miss you|feeling blue|depress\w*)\b|😢/.test(q)) return 'sadness';
    if (/\b(disappoint\w*|let down|failed|didn'?t make it|bummer|flopped)\b/.test(q)) return 'disappointment';
    if (/\b(sorry|apologiz\w*|regret\w*|my fault|guilty|messed up)\b/.test(q)) return 'remorse';
    if (/\b(loath\w*|despise\w*|revolting|vile|abhor\w*|detest\w*)\b/.test(q)) return 'loathing';
    if (/\b(ew+|gross|disgust\w*|yuck\w*|nasty|rotten|pineapple on ramen)\b|🤢/.test(q)) return 'disgust';
    if (/\b(pathetic|whatever|ridiculous|eye ?roll\w*|smug|yeah right|excuses)\b/.test(q)) return 'contempt';
    if (/\b(bored|boring|yawn\w*|nothing to do|so slow|dull)\b/.test(q)) return 'boredom';
    if (/\b(aced|victory|dream come true|best day ever|ecstat\w*)\b|\bwon\b(?!['’])|🎉|🥳/.test(q)) return 'ecstasy';
    if (/\b(love you|adore|sweetheart|you'?re the best|crush)\b|❤️|😍/.test(q)) return 'love';
    if (/\b(admire\w*|proud of you|inspiring|role model|incredible work|respect)\b/.test(q)) return 'admiration';
    if (/\b(trust\w*|rely on|count on|secret\w*|confide\w*|honest\w*)\b/.test(q)) return 'trust';
    if (/\b(accept\w*|it'?s okay|i understand|makes sense|fair enough)\b/.test(q)) return 'acceptance';
    if (/\b(awe|breathtaking|magnificent|aurora|galaxy|miracle|speechless)\b/.test(q)) return 'awe';
    if (/\b(amazed|unbelievable|no way|mind blown|insane)\b|🤯/.test(q)) return 'amazement';
    if (/\b(whoa|wait what|suddenly|plot twist|surpris\w*|did you hear)\b|😮/.test(q)) return 'surprise';
    if (/\b(distract\w*|zon(?:e|ed|ing) out|wait what were|squirrel|daydream\w*|lost track)\b/.test(q)) return 'distraction';
    if (/\b(vigilant|watch out|stay sharp|alert|focus mode|lock in|guard)\b/.test(q)) return 'vigilance';
    if (/\b(fight|crush it|destroy|conquer|let'?s dominate|bring it on|fierce)\b/.test(q)) return 'aggressiveness';
    if (/\b(can'?t wait|looking forward|soon|tomorrow|countdown|hype\w*)\b/.test(q)) return 'anticipation';
    if (/\b(hope\w*|bright side|better tomorrow|optimis\w*|we got this|will work out)\b/.test(q)) return 'optimism';
    if (/\b(curious|tell me more|how does|interesting|wonder\w*)\b|\breally\?/.test(q)) return 'interest';
    if (/\b(happy|yay+|great|fun|smile\w*|selfie\w*|awesome|good news)\b/.test(q)) return 'joy';
    if (/\b(shy|okay fine|whatever you say|timid|blush\w*|embarrass\w*)\b/.test(q)) return 'submission';
    if (/\b(study\w*|plan(?:ning|s)?|exam\w*|think\w*|reflect\w*|ponder\w*|chapter\w*)\b/.test(q)) return 'pensiveness';
    if (/\b(calm\w*|peaceful|tea|mug|relax\w*|cozy|tired|long day|unwind\w*)\b/.test(q)) return 'serenity';
    return 'interest';
  }
  if (/\b(aced|yay+|excited|awesome|party|hype\w*|can'?t wait)\b|\bwon\b(?!['’])|🎉/.test(q)) return 'excited';
  if (/\b(happy|peace|selfie\w*|love|best|motivation|smile\w*)\b|❤️/.test(q)) return 'happy';
  if (/\b(long day|tired|tea|mug|cozy|relax\w*|sad|calm\w*|unwind\w*)\b/.test(q)) return 'cozy';
  if (/\b(study\w*|plan(?:ning|s)?|class(?:es)?|exam\w*|think\w*|annoy\w*|angry|scared|weird|ew+|why)\b/.test(q)) return 'thinking';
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

export function normalizeExpressionCandidate(rawExpr, validKeys) {
  if (!rawExpr) return null;
  const e = String(rawExpr).toLowerCase().trim().replace(/[^a-z_-]/g, '');
  if (validKeys.includes(e)) return e;
  const synonyms = {
    frustration: 'annoyance', frustrated: 'annoyance', irritated: 'annoyance', grumpy: 'annoyance',
    mad: 'anger', furious: 'rage', annoyed: 'annoyance',
    scared: 'fear', afraid: 'fear', nervous: 'apprehension', worried: 'apprehension',
    sad: 'sadness', crying: 'grief', lonely: 'sadness',
    happy: 'joy', cheerful: 'joy', excited: 'ecstasy', playful: 'joy',
    calm: 'serenity', cozy: 'serenity', relaxed: 'serenity',
    thinking: 'pensiveness', curious: 'interest', confused: 'distraction',
    surprised: 'surprise', shocked: 'amazement', affectionate: 'love', loving: 'love',
    warm: 'serenity', disgusted: 'disgust', bored: 'boredom',
  };
  const mapped = synonyms[e];
  if (mapped && validKeys.includes(mapped)) return mapped;
  const stdMapped = mapPlutchikToStandard(mapped || e);
  if (validKeys.includes(stdMapped)) return stdMapped;
  return null;
}

export function parseChatReply(raw, userText, apiFailed = false) {
  const valid = getActiveExpressionList().map((e) => e.key);
  const defaultKey = state.expandedEmotions ? 'interest' : 'warm';
  if (!apiFailed && raw) {
    const rawStr = String(raw).trim();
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
          isFallback: false,
        };
      }
    } catch (_) {}

    // Recover gracefully when non-Gemini/local models emit prose + malformed/unquoted JSON tail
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
        || inferMood(`${userText} ${cleanedProse}`);
      return {
        expression: recoveredExpr,
        reply: cleanedProse,
        newMemories: recoveredMems,
        isFallback: false,
      };
    }
  }
  const mood = inferMood(userText);
  const stdFallbackKey = mapPlutchikToStandard(mood);
  const stdFallbacks = {
    cozy: "Long days really drain your battery—let's drop our shoulders and sip something warm together. What helps you unwind fastest tonight?",
    happy: "You've got this! Every little bit of progress counts more than perfection. Want to pick one tiny win together?",
    thinking: "Hmm, let's think that through together! What's the main thing on your mind right now?",
    excited: "Yay, I love that energy! ✨ Let's ride this wave and make today feel awesome!",
    warm: "I'm right here at my desk keeping you company! How's your energy holding up right now?",
  };
  const fallbackText = state.expandedEmotions
    ? (PLUTCHIK_FALLBACK_REPLIES[mood] || stdFallbacks[stdFallbackKey])
    : stdFallbacks[stdFallbackKey];
  return {
    expression: mood,
    reply: fallbackText,
    newMemories: [],
    isFallback: true,
  };
}

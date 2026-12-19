// =========================================================================
// BILINGUAL (EN + ID) PURE-JS LOCAL VAD/GEW & INTENT ANALYZER (<1 ms)
// =========================================================================

const clampRange = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Group-packed bilingual lexicon: each entry maps word/phrase -> [valence, arousal, control, hintAxis?, hintDelta?]
// Ranges: valence (-1..1), arousal (-1..1), control (-1..1)
const LEXICON_GROUPS = [
  // --- Overwhelmed / Helpless / Stuck (Low V, High A, Very Low C) ---
  {
    v: -0.72, a: 0.60, c: -0.85, hint: 'fear', hd: 0.14,
    words: [
      'overwhelmed', 'overwhelming', 'helpless', 'hopeless', 'powerless', 'drowning', 'swamped',
      'crushed', 'paralyzed', 'trapped', 'suffocating', 'spiraling', 'breakdown', 'meltdown',
      'mentok', 'buntu', 'kewalahan', 'keteteran', 'overload', 'stuck', 'clueless', 'lost',
      'hopelessness', 'impossible', 'unmanageable', 'collapsing', 'crumbling', 'sinking',
      'burnout', 'burntout', 'frazzled', 'frantic', 'desperate', 'desperation', 'panicking',
      'panicked', 'panic', 'panik', 'kelabakan', 'bingung', 'puyeng', 'mumet', 'ribet',
      'kacau', 'berantakan', 'amburadul', 'stres', 'stress', 'stressed', 'stressful', 'stressing',
      'tertekan', 'beban', 'berat', 'nggak sanggup', 'ga sanggup', 'gak sanggup', 'tidak sanggup',
      'nyerah', 'menyerah', 'putus asa', 'pusing banget', 'capek mental',
    ],
  },
  // --- Furious / Rage (Very Low V, Very High A, High C) ---
  {
    v: -0.82, a: 0.90, c: 0.45, hint: 'anger', hd: 0.42,
    words: [
      'furious', 'enraged', 'livid', 'infuriating', 'infuriated', 'outraged', 'outrageous',
      'seething', 'fuming', 'boiling', 'rage', 'raging', 'wrath', 'unacceptable', 'wtf',
      'shut up', 'hate you', 'despise', 'murka', 'ngamuk', 'mengamuk', 'emosi banget',
      'naik darah', 'meledak', 'kurang ajar', 'brengsek', 'parah banget', 'gila aja',
      'toxic', 'bs', 'bullshit', 'ridiculous', 'absurd', 'sabotage', 'betrayed', 'betrayal',
    ],
  },
  // --- Angry / Frustrated / Annoyed (Low V, High A, Moderate-High C) ---
  {
    v: -0.62, a: 0.72, c: 0.38, hint: 'anger', hd: 0.28,
    words: [
      'angry', 'mad', 'pissed', 'annoyed', 'annoying', 'irritated', 'irritating', 'frustrated',
      'frustrating', 'frustration', 'grumpy', 'cranky', 'upset', 'bothered', 'bothering',
      'unfair', 'jerk', 'rude', 'stupid', 'dumb', 'idiotic', 'buggy', 'broken', 'crashed',
      'ugh', 'argh', 'grr', 'sigh', 'whatever', 'pathetic', 'excuses', 'smug', 'eyeroll',
      'kesel', 'kesal', 'marah', 'bete', 'bt', 'sebel', 'sebal', 'jengkel', 'dongkol',
      'gondok', 'emosi', 'nyebelin', 'menyebalkan', 'rese', 'ganggu', 'mengganggu', 'kzl',
      'bikin emosi', 'ngeselin', 'kacau nih', 'error terus', 'bug terus', 'stop poking',
    ],
  },
  // --- Terror / Scare (Very Low V, Very High A, Very Low C) ---
  {
    v: -0.78, a: 0.92, c: -0.80, hint: 'fear', hd: 0.52,
    words: [
      'terrified', 'terrifying', 'horror', 'horrified', 'horrifying', 'nightmare', 'nightmares',
      'ghost', 'ghosts', 'monster', 'monsters', 'scream', 'screaming', 'screamed', 'behind you',
      'haunted', 'demon', 'demonic', 'jumpscare', 'creepy', 'spooky', 'eerie', 'chilling',
      'hantu', 'setan', 'pocong', 'kuntilanak', 'horor', 'serem', 'seram', 'ngeri', 'merinding',
      'ketakutan', 'mimpi buruk', 'jerit', 'teriak', 'gelap banget',
    ],
  },
  // --- Fear / Anxious / Worried / Apprehensive (Low V, Mod-High A, Low C) ---
  {
    v: -0.52, a: 0.55, c: -0.55, hint: 'fear', hd: 0.30,
    words: [
      'scared', 'afraid', 'fear', 'fearful', 'frightened', 'nervous', 'worried', 'worry',
      'worrying', 'anxious', 'anxiety', 'uneasy', 'unsure', 'uncertain', 'tense', 'jittery',
      'dread', 'dreading', 'shaking', 'trembling', 'freaking out', 'freak out', 'paranoid',
      'insecure', 'doubt', 'doubting', 'hesitant', 'scary', 'darkness', 'threat', 'risky',
      'takut', 'cemas', 'khawatir', 'waswas', 'grogi', 'gugup', 'deg-degan', 'degdegan',
      'gelisah', 'ragu', 'khawatir banget', 'takut gagal', 'panik dikit',
    ],
  },
  // --- Exhausted / Drained / Burned Out / Sleepy (Low V, Very Low A, Low C) ---
  {
    v: -0.48, a: -0.82, c: -0.45, hint: 'sadness', hd: 0.14,
    words: [
      'exhausted', 'exhausting', 'drained', 'draining', 'tired', 'sleepy', 'fatigued', 'fatigue',
      'weary', 'worn', 'wiped', 'zonked', 'beat', 'sluggish', 'lethargic', 'numb', 'empty',
      'hollow', 'burnt', 'long day', 'no energy', 'low battery', 'dead tired', 'burnt out',
      'capek', 'cape', 'capeknya', 'lelah', 'letih', 'lesu', 'lemes', 'lemas', 'ngantuk',
      'mengantuk', 'tepar', 'tumbang', 'mager', 'loyo', 'kehabisan tenaga', 'energi habis',
      'begadang', 'kurang tidur', 'pulang malam', 'seharian',
    ],
  },
  // --- Grief / Devastated / Heartbroken (Very Low V, Mod A, Very Low C) ---
  {
    v: -0.90, a: 0.30, c: -0.78, hint: 'sadness', hd: 0.55,
    words: [
      'devastated', 'devastating', 'heartbroken', 'heartbreak', 'grief', 'grieving', 'mourn',
      'mourning', 'passed away', 'funeral', 'sobbing', 'crying', 'weeping', 'tears', 'shattered',
      'crushed', 'tragic', 'tragedy', 'loss', 'bereaved', 'agonizing', 'unbearable', 'brokenhearted',
      'hancur', 'patah hati', 'berduka', 'meninggal', 'nangis', 'menangis', 'sesak', 'pilu',
      'terpuruk', 'sedih banget', 'nangis terus', 'ditinggal', 'kehilangan',
    ],
  },
  // --- Sad / Lonely / Disappointed / Remorse (Low V, Low A, Low C) ---
  {
    v: -0.60, a: -0.35, c: -0.45, hint: 'sadness', hd: 0.32,
    words: [
      'sad', 'sadness', 'lonely', 'alone', 'isolated', 'hurt', 'hurting', 'painful', 'ache',
      'aching', 'miserable', 'gloomy', 'depressed', 'depressing', 'depression', 'blue',
      'downcast', 'melancholy', 'miss you', 'missing', 'homesick', 'unhappy', 'feeling down',
      'so down', 'disappointed', 'disappointing', 'disappointment', 'let down', 'failed',
      'failing', 'flopped', 'bummer', 'sorry', 'apologize', 'regret', 'regretting', 'guilty',
      'guilt', 'remorse', 'my fault', 'messed up', 'ruined', 'mistake', 'mistaken', 'shame',
      'sedih', 'galau', 'kesepian', 'sendirian', 'kecewa', 'gagal', 'kangen', 'rindu',
      'nyesel', 'menyesal', 'maaf', 'salahku', 'bersalah', 'murung', 'sendu', 'sakit hati',
      'down banget', 'lagi down', 'patah semangat',
    ],
  },
  // --- Disgust / Loathing / Gross (Low V, Mod A, Mod C) ---
  {
    v: -0.68, a: 0.42, c: 0.25, hint: 'disgust', hd: 0.48,
    words: [
      'ew', 'eww', 'ewww', 'gross', 'disgusting', 'disgusted', 'disgust', 'yuck', 'yucky',
      'nasty', 'rotten', 'vile', 'revolting', 'repulsive', 'loathing', 'loathe', 'abhor',
      'detest', 'sickening', 'foul', 'filthy', 'slimy', 'moldy', 'stinky', 'putrid', 'cringe',
      'pineapple on ramen', 'gag', 'gagging', 'nauseous', 'puke', 'vomit', 'barf',
      'jijik', 'menjijikkan', 'ilfeel', 'eneg', 'mual', 'bau', 'busuk', 'jorok', 'kotor',
      'najis', 'hoek', 'huek', 'aneh banget', 'parah jijik',
    ],
  },
  // --- Boredom / Distracted / Slow (Mild Low V, Very Low A, Neutral C) ---
  {
    v: -0.22, a: -0.65, c: 0.05, hint: 'disgust', hd: 0.18,
    words: [
      'bored', 'boring', 'boredom', 'yawn', 'yawning', 'dull', 'tedious', 'monotonous',
      'nothing to do', 'so slow', 'dragging', 'unmotivated', 'meh', 'blah', 'staring',
      'distracted', 'distraction', 'zoning out', 'zoned out', 'daydreaming', 'daydream',
      'lost track', 'unfocused', 'procrastinating', 'procrastinate', 'squirrel',
      'bosen', 'bosan', 'gabut', 'boring banget', 'nganggur', 'jenuh', 'bengong', 'melamun',
      'gagal fokus', 'buyar', 'males', 'malas', 'nggak mood', 'ga mood', 'gak mood',
    ],
  },
  // --- Ecstasy / Celebration / Victory (Very High V, Very High A, High C) ---
  {
    v: 0.90, a: 0.86, c: 0.78, hint: 'joy', hd: 0.48,
    words: [
      'aced', 'victory', 'triumph', 'ecstatic', 'ecstasy', 'overjoyed', 'thrilled', 'elated',
      'euphoric', 'dream come true', 'best day ever', 'won', 'winning', 'champion', 'passed',
      'graduated', 'promoted', 'accepted', 'nailed it', 'crushed it', 'woohoo', 'woo', 'yay',
      'yayy', 'yayyy', 'yesss', 'hooray', 'brilliant', 'phenomenal', 'legendary', 'unbelievable win',
      'lulus', 'menang', 'juara', 'berhasil', 'sukses', 'hore', 'yeay', 'mantap banget',
      'akhirnya lulus', 'lolos', 'diterima', 'pecah', 'gokil', 'keren parah', 'top banget',
    ],
  },
  // --- Joy / Happy / Upbeat / Grateful (High V, Mod-High A, Mod-High C) ---
  {
    v: 0.74, a: 0.52, c: 0.56, hint: 'joy', hd: 0.34,
    words: [
      'happy', 'joy', 'joyful', 'glad', 'cheerful', 'delighted', 'excited', 'exciting',
      'awesome', 'amazing', 'great', 'wonderful', 'fantastic', 'fabulous', 'lovely', 'nice',
      'good', 'fun', 'funny', 'haha', 'hahaha', 'hehe', 'lol', 'lmao', 'rofl', 'smile',
      'smiling', 'laugh', 'laughing', 'good news', 'proud', 'bright', 'sunny', 'blessed',
      'grateful', 'thankful', 'thanks', 'thank you', 'appreciate', 'appreciated', 'sweet',
      'cute', 'selfie', 'party', 'celebrate', 'celebrating', 'vibing', 'vibe', 'hype', 'hyped',
      'seneng', 'senang', 'bahagia', 'gembira', 'seru', 'asik', 'asyik', 'mantap', 'mantul',
      'keren', 'bagus', 'hebat', 'lucu', 'ngakak', 'wkwk', 'wkwkwk', 'hehehe', 'makasih',
      'terima kasih', 'makasi', 'tengkyu', 'alhamdulillah', 'bersyukur', 'bangga', 'cakep',
      'kece', 'gemes', 'gemoy', 'sip', 'oke banget', 'aman jaya',
    ],
  },
  // --- Love / Affection / Admiration / Trust (High V, Mod A, High C) ---
  {
    v: 0.80, a: 0.35, c: 0.50, hint: 'trust', hd: 0.38,
    words: [
      'love', 'love you', 'loving', 'adore', 'adoring', 'sweetheart', 'darling', 'crush',
      'youre the best', "you're the best", 'bestie', 'admire', 'admiring', 'admiration',
      'inspiring', 'inspired', 'role model', 'incredible work', 'respect', 'respectful',
      'trust', 'trusting', 'rely on', 'count on', 'secret', 'confide', 'honest', 'sincere',
      'faithful', 'loyal', 'safe with you', 'supportive', 'caring', 'kind', 'gentle',
      'sweetest', 'cherish', 'beloved', 'hug', 'hugs', 'cuddle', 'blush', 'blushing',
      'sayang', 'cinta', 'suka banget', 'kagum', 'percaya', 'nyaman sama kamu', 'terbaik',
      'baik banget', 'perhatian', 'peluk', 'gemesin', 'manis banget', 'salut', 'respect banget',
    ],
  },
  // --- Hate / Distaste / Mild Annoyance (Low V, Mod A, Low-Mod C) ---
  {
    v: -0.58, a: 0.45, c: 0.25, hint: 'anger', hd: 0.36,
    words: [
      'hate', 'hated', 'hating', 'benci', 'membenci', 'can\'t stand', 'cant stand',
    ],
  },
  // --- Serenity / Calm / Cozy / Relief (Mod-High V, Low A, Mod-High C) ---
  {
    v: 0.52, a: -0.50, c: 0.48, hint: 'trust', hd: 0.22,
    words: [
      'calm', 'calmly', 'peaceful', 'peace', 'serene', 'serenity', 'tranquil', 'cozy',
      'comfy', 'comfortable', 'relax', 'relaxed', 'relaxing', 'unwind', 'unwinding', 'chill',
      'chilling', 'mellow', 'gentle', 'quiet', 'still', 'breathe', 'breathing', 'relief',
      'relieved', 'lofi', 'lo-fi',
      'warm', 'warmth', 'soothing', 'soft', 'rest', 'resting', 'recharged', 'refreshed',
      'acceptance', 'accept', 'okay', 'its okay', "it's okay", 'fair enough', 'understand',
      'tenang', 'damai', 'adem', 'nyaman', 'santai', 'rileks', 'lega', 'istirahat',
      'hangat', 'syahdu', 'pw', 'enak banget', 'tentram', 'aman', 'plong',
    ],
  },
  // --- Surprise / Amazement / Awe (Mild-High V, High A, Low-Mod C) ---
  {
    v: 0.35, a: 0.80, c: -0.10, hint: 'surprise', hd: 0.45,
    words: [
      'whoa', 'woah', 'wait what', 'suddenly', 'plot twist', 'surprise', 'surprised',
      'surprising', 'shocked', 'shocking', 'amazed', 'amazingly', 'amazement', 'unbelievable',
      'no way', 'mind blown', 'mindblown', 'insane', 'crazy', 'jaw dropped', 'speechless',
      'awe', 'awestruck', 'breathtaking', 'magnificent', 'aurora', 'galaxy', 'miracle',
      'astounding', 'astonished', 'startled', 'unexpected', 'did you hear', 'guess what',
      'kaget', 'terkejut', 'astaga', 'astagfirullah', 'serius', 'seriusan', 'beneran',
      'masa sih', 'gak nyangka', 'nggak nyangka', 'ga nyangka', 'wah', 'buset', 'anjir',
      'gila sih', 'parah keren', 'kok bisa', 'lah kok', 'hah', 'lho', 'wow',
    ],
  },
  // --- Anticipation / Optimism / Interest / Motivation (Mod-High V, Mod A, High C) ---
  {
    v: 0.42, a: 0.45, c: 0.62, hint: 'anticipation', hd: 0.32,
    words: [
      'cant wait', "can't wait", 'looking forward', 'soon', 'countdown', 'ready',
      'hope', 'hopeful', 'hopefully', 'bright side', 'better tomorrow', 'optimistic', 'optimism',
      'we got this', 'got this', 'will work out', 'curious', 'interesting', 'tell me more',
      'wonder', 'wondering', 'how does', 'explore', 'discover', 'plan', 'planning', 'plans',
      'goal', 'goals', 'focus', 'focused', 'focusing', 'lock in', 'locked in', 'vigilant',
      'vigilance', 'alert', 'sharp', 'determined', 'motivation', 'motivated', 'inspire',
      'fight', 'conquer', 'dominate', 'bring it on', 'fierce', 'crush', 'tackle', 'prepare',
      'semangat', 'optimis', 'yakin', 'bisa yuk', 'gas', 'gaskeun', 'ayo', 'penasaran',
      'fokus', 'rencana', 'target', 'siap', 'tidak sabar', 'ga sabar', 'gak sabar', 'nggak sabar',
      'semoga', 'harap', 'harapan', 'berharap', 'coba yuk',
    ],
  },
  // --- Shy / Submission / Timid (Mild V, Low A, Low C) ---
  {
    v: 0.12, a: -0.15, c: -0.50, hint: 'trust', hd: 0.16,
    words: [
      'shy', 'timid', 'embarrassed', 'embarrassing', 'awkward', 'bashful', 'sheepish',
      'okay fine', 'whatever you say', 'you win', 'submissive', 'submission', 'humble',
      'malu', 'malu-malu', 'canggung', 'grogi dikit', 'iya deh', 'terserah kamu', 'ikut aja',
    ],
  },
];

// Build fast lookup maps once at module load
export const VAD_LEXICON = new Map();
export const PHRASE_LEXICON = [];

for (const group of LEXICON_GROUPS) {
  for (const rawWord of group.words) {
    const key = rawWord.toLowerCase().trim();
    const entry = {
      v: group.v,
      a: group.a,
      c: group.c,
      hint: group.hint || null,
      hd: group.hd || 0,
    };
    if (key.includes(' ')) {
      PHRASE_LEXICON.push({ phrase: key, words: key.split(/\s+/), ...entry });
    } else if (!VAD_LEXICON.has(key)) {
      VAD_LEXICON.set(key, entry);
    }
  }
}

export const EMOJI_LEXICON = {
  '🎉': { v: 0.90, a: 0.85, c: 0.75, hint: 'joy', hd: 0.45 },
  '🥳': { v: 0.90, a: 0.88, c: 0.75, hint: 'joy', hd: 0.48 },
  '✨': { v: 0.65, a: 0.45, c: 0.50, hint: 'joy', hd: 0.22 },
  '🌟': { v: 0.72, a: 0.50, c: 0.60, hint: 'anticipation', hd: 0.25 },
  '😊': { v: 0.70, a: 0.25, c: 0.50, hint: 'joy', hd: 0.28 },
  '😄': { v: 0.80, a: 0.60, c: 0.55, hint: 'joy', hd: 0.35 },
  '😁': { v: 0.78, a: 0.58, c: 0.55, hint: 'joy', hd: 0.34 },
  '🤩': { v: 0.88, a: 0.85, c: 0.65, hint: 'joy', hd: 0.44 },
  '❤': { v: 0.85, a: 0.40, c: 0.50, hint: 'trust', hd: 0.40 },
  '💕': { v: 0.84, a: 0.38, c: 0.48, hint: 'trust', hd: 0.38 },
  '😍': { v: 0.86, a: 0.55, c: 0.45, hint: 'trust', hd: 0.42 },
  '🥰': { v: 0.84, a: 0.35, c: 0.50, hint: 'trust', hd: 0.40 },
  '😌': { v: 0.55, a: -0.50, c: 0.50, hint: 'trust', hd: 0.22 },
  '☕': { v: 0.48, a: -0.35, c: 0.45, hint: 'trust', hd: 0.18 },
  '🙏': { v: 0.45, a: 0.10, c: 0.20, hint: 'trust', hd: 0.20 },
  '😢': { v: -0.68, a: -0.30, c: -0.50, hint: 'sadness', hd: 0.38 },
  '😭': { v: -0.85, a: 0.35, c: -0.75, hint: 'sadness', hd: 0.52 },
  '😔': { v: -0.55, a: -0.45, c: -0.40, hint: 'sadness', hd: 0.30 },
  '😞': { v: -0.58, a: -0.35, c: -0.42, hint: 'sadness', hd: 0.30 },
  '💔': { v: -0.86, a: 0.25, c: -0.70, hint: 'sadness', hd: 0.48 },
  '😱': { v: -0.76, a: 0.92, c: -0.80, hint: 'fear', hd: 0.50 },
  '😨': { v: -0.65, a: 0.72, c: -0.65, hint: 'fear', hd: 0.40 },
  '😰': { v: -0.60, a: 0.65, c: -0.65, hint: 'fear', hd: 0.34 },
  '😟': { v: -0.45, a: 0.35, c: -0.45, hint: 'fear', hd: 0.26 },
  '🤢': { v: -0.72, a: 0.45, c: 0.20, hint: 'disgust', hd: 0.50 },
  '🤮': { v: -0.82, a: 0.60, c: 0.20, hint: 'disgust', hd: 0.55 },
  '😒': { v: -0.30, a: -0.40, c: 0.15, hint: 'disgust', hd: 0.22 },
  '😠': { v: -0.62, a: 0.65, c: 0.35, hint: 'anger', hd: 0.34 },
  '😡': { v: -0.78, a: 0.85, c: 0.42, hint: 'anger', hd: 0.44 },
  '🤬': { v: -0.88, a: 0.95, c: 0.45, hint: 'anger', hd: 0.54 },
  '😤': { v: -0.45, a: 0.65, c: 0.50, hint: 'anger', hd: 0.28 },
  '😮': { v: 0.20, a: 0.75, c: -0.10, hint: 'surprise', hd: 0.42 },
  '😲': { v: 0.30, a: 0.82, c: -0.12, hint: 'surprise', hd: 0.46 },
  '🤯': { v: 0.40, a: 0.90, c: -0.10, hint: 'surprise', hd: 0.50 },
  '🤔': { v: 0.05, a: 0.15, c: 0.30, hint: 'anticipation', hd: 0.20 },
  '😴': { v: -0.15, a: -0.85, c: -0.25, hint: 'sadness', hd: 0.08 },
  '🔥': { v: 0.68, a: 0.78, c: 0.72, hint: 'anticipation', hd: 0.32 },
  '💪': { v: 0.62, a: 0.62, c: 0.80, hint: 'anticipation', hd: 0.30 },
  '👀': { v: 0.18, a: 0.45, c: 0.35, hint: 'anticipation', hd: 0.24 },
};

const NEGATION_WORDS = new Set([
  'not', 'no', 'never', 'hardly', 'barely', 'without', 'neither', 'nor',
  "don't", 'dont', "didn't", 'didnt', "doesn't", 'doesnt', "can't", 'cant',
  "couldn't", 'couldnt', "won't", 'wont', "wouldn't", 'wouldnt', "isn't", 'isnt',
  "aren't", 'arent', "wasn't", 'wasnt', "weren't", 'werent', "haven't", 'havent',
  "hasn't", 'hasnt', 'cannot',
  // Indonesian negations
  'nggak', 'ngga', 'gak', 'ga', 'enggak', 'belum', 'blm', 'bukan', 'tidak', 'tak', 'tiada', 'kurang',
]);

const INTENSIFIER_WORDS = new Set([
  'so', 'very', 'super', 'extremely', 'really', 'totally', 'utterly', 'insanely',
  'incredibly', 'deeply', 'truly', 'completely', 'absolutely', 'way', 'too', 'mega',
  'banget', 'bgt', 'parah', 'sekali', 'pol', 'sumpah', 'beneran', 'amat', 'sungguh',
]);

const POST_INTENSIFIERS = new Set(['banget', 'bgt', 'parah', 'sekali', 'pol', 'amat']);

const DIMINISHER_WORDS = new Set([
  'bit', 'kinda', 'sorta', 'slightly', 'somewhat', 'mildly', 'barely', 'little',
  'agak', 'dikit', 'sedikit', 'lumayan', 'rada',
]);

const CLAUSE_BREAK_RE = /[,.;:!?]/;

function tokenizeWithBreaks(text) {
  const tokens = [];
  const re = /([a-z0-9]+(?:['’-][a-z0-9]+)*)|([,.;:!?]+)/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m[1]) {
      const normalized = m[1].toLowerCase().replace(/’/g, "'");
      tokens.push({ kind: 'word', raw: m[1], word: normalized });
    } else if (m[2]) {
      tokens.push({ kind: 'punct', raw: m[2] });
    }
  }
  return tokens;
}

function hasUnnegatedMatch(q, re) {
  const m = re.exec(q);
  if (!m) return false;
  const before = q.slice(Math.max(0, m.index - 28), m.index);
  // Stop at the most recent clause break
  const clause = before.split(/[,.;:!?]/).pop() || '';
  const prevWords = clause.trim().split(/\s+/).filter(Boolean).slice(-3);
  return !prevWords.some((w) => NEGATION_WORDS.has(w));
}

export function classifyUserIntent(rawText, vad = { valence: 0, arousal: 0, control: 0 }) {
  const safeVad = vad && typeof vad === 'object' ? vad : { valence: 0, arousal: 0, control: 0 };
  vad = safeVad;
  const q = String(rawText || '').toLowerCase().replace(/’/g, "'");

  if (hasUnnegatedMatch(q, /\b(ew+|gross|disgust\w*|yuck\w*|nasty|rotten|pineapple on ramen|jijik|ilfeel|mual|jorok)\b|🤢|🤮/)) {
    return 'disgust_joke';
  }
  if (hasUnnegatedMatch(q, /\b(ghost\w*|monster\w*|horror|nightmare\w*|behind you|scream\w*|terrifi\w*|spooky|creepy|hantu|setan|serem|horor|merinding)\b|😱/)) {
    return 'scare';
  }
  if (vad.valence >= -0.05 && hasUnnegatedMatch(q, /\b(aced|passed|victory|graduated|promoted|nailed it|crushed it|best day ever|got an a|lulus|menang|juara|lolos|diterima|berhasil|sukses|hore|yeay)\b|\bwon\b(?!['’])|🎉|🥳/)) {
    return 'celebration';
  }
  if (vad.valence >= -0.05 && hasUnnegatedMatch(q, /\b(love you|adore|sweetheart|you'?re the best|bestie|miss you|crush|hug\w*|thanks|thank you|appreciate you|sayang|kangen|terima kasih|makasih)\b|❤️|❤|😍|🥰|💕/)) {
    return 'affection';
  }
  if (/\b(exam\w*|midterm\w*|final\w*|quiz\w*|test\w*|flashcard\w*|uts|uas|ujian|skripsi|presentasi)\b/.test(q)) {
    return 'exam_prep';
  }
  if (/\b(stuck|overwhelm\w*|mentok|buntu|kewalahan|can'?t solve|don'?t understand|confused|error|bug\w*|deadline\w*|tugas|skripsi|materi|study\w*|homework|assignment)\b/.test(q)
      && (vad.control < -0.15 || vad.valence < -0.1 || /\b(stuck|mentok|buntu|help|bantu|error|bug|deadline|overwhelm)\b/.test(q))) {
    return 'study_stuck';
  }
  if (hasUnnegatedMatch(q, /\b(tired|exhausted|drained|sleepy|burnout|burnt out|long day|unwind|tea|mug|cozy|relax\w*|capek|cape|lelah|ngantuk|tepar|lemes|mager|istirahat)\b|😴|☕/)) {
    return 'tired_unwind';
  }
  if (hasUnnegatedMatch(q, /\b(poke|poking|teas\w*|boop|heh+|haha+|hehe+|wkwk+|lol|lmao|bet you|dare you|jail|pillow|becanda|canda|iseng)\b/)) {
    return 'playful_tease';
  }
  if (vad.valence < -0.25 && (vad.arousal > 0.20 || /\b(ugh+|vent|rant|unfair|hate|benci|annoy\w*|furious|angry|mad|sad|lonely|crying|kesel|marah|bete|sedih|galau|kecewa)\b|😡|🤬|😠|😢|😭/.test(q))) {
    return 'venting';
  }
  if (/^\s*(hi|hey|hello|halo|hai|pagi|siang|sore|malam|good morning|good evening|good afternoon|good night|yo|sup|what'?s up|apa kabar)\b/i.test(q)) {
    return 'greeting';
  }
  if (/\?|^(how|why|what|when|where|who|can you|could you|do you|gimana|kenapa|mengapa|apa|bagaimana|siapa|kapan)\b/i.test(q)) {
    return 'curious_question';
  }
  return 'general_chat';
}

export function classifyGewTag(vad, hints, intent) {
  const { valence: v, arousal: a, control: c } = vad;
  const topHint = Object.entries(hints || {}).sort((x, y) => y[1] - x[1])[0];

  if (topHint && topHint[1] >= 0.35) {
    if (topHint[0] === 'disgust') return 'disgust';
    if (topHint[0] === 'fear' && a >= 0.65) return 'terror';
    if (topHint[0] === 'fear') return c < -0.55 ? 'helplessness' : 'fear';
    if (topHint[0] === 'surprise') return v >= 0.35 ? 'awe' : 'surprise';
    if (topHint[0] === 'anger') return a >= 0.70 ? 'anger' : 'irritation';
    if (topHint[0] === 'sadness' && v <= -0.75) return 'grief';
    if (topHint[0] === 'joy' && a >= 0.70) return 'elation';
    if (topHint[0] === 'trust' && v >= 0.65) return 'love';
  }

  if (v <= -0.30) {
    if (c <= -0.45 && a >= 0.25) return 'helplessness';
    if (c <= -0.45 && a < 0.25) return 'despair';
    if (c >= 0.25 && a >= 0.40) return 'anger';
    if (a <= -0.45) return 'fatigue';
    return 'sadness';
  }
  if (v >= 0.30) {
    if (a >= 0.65) return 'elation';
    if (a >= 0.25) return intent === 'affection' ? 'love' : 'joy';
    if (a <= -0.25) return 'relief';
    return 'contentment';
  }
  if (a >= 0.50) return 'interest';
  if (a <= -0.45) return 'boredom';
  return intent === 'curious_question' ? 'interest' : 'neutral';
}

/**
 * Pure-JS bilingual (English + Indonesian) local VAD + GEW + Intent analyzer.
 * Runs synchronously in < 1 ms with negation flipping, modifier scaling, and punctuation signals.
 */
export function analyzeUserAffect(rawText) {
  const text = String(rawText || '');
  const lower = text.toLowerCase().replace(/’/g, "'");
  const tokens = tokenizeWithBreaks(text);

  let sumV = 0;
  let sumA = 0;
  let sumC = 0;
  let totalWeight = 0;
  const hints = {};
  let matchCount = 0;

  const addSignal = (v, a, c, weight, hint, hd, negated = false) => {
    const effV = negated ? clampRange(v * -0.75, -1, 1) : v;
    const effA = negated ? clampRange(a * 0.75, -1, 1) : a;
    const effC = negated ? clampRange(c * -0.45 - 0.15, -1, 1) : c;
    sumV += effV * weight;
    sumA += effA * weight;
    sumC += effC * weight;
    totalWeight += weight;
    matchCount++;

    if (hint && hd > 0) {
      if (negated) {
        // Flip primary positive hint into gentle sadness/apprehension; dampen negative hint on negation
        if (hint === 'joy' || hint === 'trust') {
          hints.sadness = clampRange((hints.sadness || 0) + hd * 0.55 * weight, 0, 0.75);
        } else if (hint === 'anger' || hint === 'fear') {
          hints.trust = clampRange((hints.trust || 0) + hd * 0.25, 0, 0.45);
        }
      } else {
        hints[hint] = clampRange((hints[hint] || 0) + hd * Math.min(1.4, weight), 0, 0.85);
      }
    }
  };

  // 1. Token-indexed multi-word phrase matches (only suppresses the exact matched token indices)
  const matchedTokenIndices = new Set();
  for (const item of PHRASE_LEXICON) {
    const pWords = item.words || item.phrase.split(' ');
    const pLen = pWords.length;
    for (let i = 0; i <= tokens.length - pLen; i++) {
      let ok = true;
      for (let k = 0; k < pLen; k++) {
        const tk = tokens[i + k];
        if (!tk || tk.kind !== 'word' || tk.word !== pWords[k] || matchedTokenIndices.has(i + k)) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      // Check up to 2 tokens immediately before the phrase (same clause) for negation
      let negated = false;
      const isNegPhrase = NEGATION_WORDS.has(pWords[0]);
      if (!isNegPhrase) {
        for (let b = i - 1; b >= Math.max(0, i - 2); b--) {
          if (tokens[b].kind === 'punct' && CLAUSE_BREAK_RE.test(tokens[b].raw)) break;
          if (tokens[b].kind === 'word' && NEGATION_WORDS.has(tokens[b].word)) {
            negated = true;
            break;
          }
        }
      }
      addSignal(item.v, item.a, item.c, 1.25, item.hint, item.hd, negated);
      for (let k = 0; k < pLen; k++) matchedTokenIndices.add(i + k);
    }
  }

  // 2. Single-token scan with 1–3 token negation window & pre/post modifiers
  let negWindow = 0;
  let pendingScale = 1.0;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.kind === 'punct') {
      if (CLAUSE_BREAK_RE.test(tok.raw)) {
        negWindow = 0;
        pendingScale = 1.0;
      }
      continue;
    }

    if (matchedTokenIndices.has(i)) {
      pendingScale = 1.0;
      if (negWindow > 0) negWindow--;
      continue;
    }

    const w = tok.word;

    // Handle "a bit" / "kind of" two-word diminishers
    if ((w === 'a' && tokens[i + 1]?.word === 'bit') || (w === 'kind' && tokens[i + 1]?.word === 'of')) {
      pendingScale = Math.min(pendingScale, 0.65);
      i++;
      continue;
    }

    if (NEGATION_WORDS.has(w)) {
      negWindow = 3;
      continue;
    }

    if (INTENSIFIER_WORDS.has(w) && !POST_INTENSIFIERS.has(w)) {
      pendingScale = Math.max(pendingScale, 1.35);
      if (negWindow > 0) negWindow--;
      continue;
    }

    if (DIMINISHER_WORDS.has(w)) {
      pendingScale = Math.min(pendingScale, 0.65);
      if (negWindow > 0) negWindow--;
      continue;
    }

    const entry = VAD_LEXICON.get(w);
    if (entry) {
      let scale = pendingScale;
      // Indonesian post-modifier support (e.g., "capek banget", "kesel parah", "seneng dikit")
      const nextWord = tokens[i + 1]?.kind === 'word' ? tokens[i + 1].word : '';
      if (POST_INTENSIFIERS.has(nextWord)) {
        scale = Math.max(scale, 1.35);
      } else if (DIMINISHER_WORDS.has(nextWord)) {
        scale = Math.min(scale, 0.65);
      }
      const isNegated = negWindow > 0;
      addSignal(entry.v, entry.a, entry.c, scale, entry.hint, entry.hd, isNegated);
      pendingScale = 1.0;
      if (isNegated) negWindow = 0;
    } else {
      pendingScale = 1.0;
      if (negWindow > 0) negWindow--;
    }
  }

  // 3. Emoji signals (strip variation selector U+FE0F so ❤️ never double-counts)
  const normalizedEmojiText = text.replace(/\uFE0F/g, '');
  for (const [emoji, entry] of Object.entries(EMOJI_LEXICON)) {
    const cleanEmoji = emoji.replace(/\uFE0F/g, '');
    if (normalizedEmojiText.includes(cleanEmoji)) {
      addSignal(entry.v, entry.a, entry.c, 1.15, entry.hint, entry.hd, false);
    }
  }

  let valence = totalWeight > 0 ? clampRange(sumV / totalWeight, -1, 1) : 0;
  let arousal = totalWeight > 0 ? clampRange(sumA / totalWeight, -1, 1) : 0;
  let control = totalWeight > 0 ? clampRange(sumC / totalWeight, -1, 1) : 0;

  // Apply mild magnitude boost when an intensifier scaled the match
  if (totalWeight > matchCount * 1.1 && matchCount > 0) {
    valence = clampRange(valence * 1.15, -1, 1);
    arousal = clampRange(arousal * 1.12, -1, 1);
  } else if (totalWeight < matchCount * 0.85 && matchCount > 0) {
    valence = clampRange(valence * 0.72, -1, 1);
    arousal = clampRange(arousal * 0.75, -1, 1);
  }

  // 4. Surface punctuation & ALL-CAPS signals
  const exclamCount = (text.match(/!/g) || []).length;
  if (exclamCount >= 1) {
    arousal = clampRange(arousal + Math.min(0.32, exclamCount * 0.12), -1, 1);
  }

  const alphaWords = (text.match(/[A-Za-z]{3,}/g) || []);
  const capsWords = alphaWords.filter((w) => w === w.toUpperCase());
  if (capsWords.length >= 2 || (alphaWords.length > 0 && capsWords.length / alphaWords.length >= 0.5 && text.length >= 6)) {
    arousal = clampRange(arousal + 0.28, -1, 1);
  }

  if (/\?{2,}|!\?|\?!/.test(text)) {
    arousal = clampRange(arousal + 0.22, -1, 1);
    hints.surprise = clampRange((hints.surprise || 0) + 0.26, 0, 0.85);
    hints.anticipation = clampRange((hints.anticipation || 0) + 0.14, 0, 0.85);
  }

  if (/\.{3,}|…/.test(text)) {
    arousal = clampRange(arousal - 0.22, -1, 1);
  }

  // Detect casual Indonesian presence for natural offline reply alignment
  const isIndonesian = /\b(aku|kamu|gue|gw|lu|elo|nih|sih|dong|deh|banget|bgt|nggak|gak|ga|capek|cape|kesel|sedih|seneng|galau|mentok|buntu|tugas|kuliah|ujian|skripsi|makasih|terima kasih|bosen|gabut|serem|jijik|kaget|lulus|menang|semangat|halo|pagi|malam|gimana|kenapa|yaudah|aduh|duh)\b/i.test(lower);

  const vad = {
    valence: Number(valence.toFixed(3)),
    arousal: Number(arousal.toFixed(3)),
    control: Number(control.toFixed(3)),
  };
  const intent = classifyUserIntent(text, vad);
  const detected_gew_tag = classifyGewTag(vad, hints, intent);

  return {
    ...vad,
    detected_gew_tag,
    intent,
    hints,
    isIndonesian,
    matchCount,
    source: 'local_vad',
  };
}

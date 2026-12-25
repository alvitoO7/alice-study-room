import { MODE_META, formatClockDisplay, getScheduleItemForDate, normalizeAtmosphereMode } from '../character/aliceCatalog.js';
import { moodToExpressionKey } from './affectiveEngine.js';

// =========================================================================
// LAYER 5: 3-LAYER COMPOSABLE CONTEXT-AWARE OFFLINE REPLY ENGINE
//   1. Intent x VAD Quadrant Opener (5-6 variations + 8-turn anti-repeat ring)
//   2. Contextual Memory, Clock/Schedule & Room Lighting Bridge
//   3. Regulated Follow-Up / Micro-Action
// =========================================================================

const OPENER_POOLS = {
  celebration: [
    'NO WAY!! You actually pulled it off!! 🎉',
    'YES!! Look at you crushing it like that—I am grinning ear to ear! 🥳',
    'Whoa, HUGE win!! We are 100% celebrating this moment! ✨',
    'I knew you had it in you—that result is seriously awesome! 🌟',
    'Wait, pause everything—that is genuinely top-tier news! 🎉',
    'Boom!! All that effort just paid off big time! ✨',
    'Standing ovation from this desk right now—you earned every bit of that! 🥳',
    'WOOHOO!! Frame that moment, because you totally nailed it! 🌟',
  ],
  disgust_joke: [
    'EW, hold on—please tell me you are joking right now! 🤢',
    'Nope, hard pass!! My stomach literally just did a backflip reading that!',
    'Wait—who on earth approved that combo?! That is chaotic in the worst way! 🤢',
    'Ugh, I can practically picture it and I want zero part of it!',
    'Okay, officially banning that idea from this desk immediately! 😤',
    'Haha ew!! You really tried to hit me with that out of nowhere!',
    'I need a palate cleanser just from reading that sentence! 🤢',
    'Bold of you to bring that chaos into a peaceful study room—hard veto!',
  ],
  scare: [
    'AAAH—don’t say stuff like that when the room is quiet! 😱',
    'Wait, hold on!! Did you actually hear something, or are you trying to spook me?!',
    'Okay my heart literally just skipped a beat—I’m glancing over my shoulder now!',
    'Whoa, chill! Turning our cozy desk into a horror movie out of nowhere! 😨',
    'Hey! Keep the scary stories for daylight, my nerves are not built for this!',
    'Wait—stay safe okay?! That genuinely gave me chills for a second!',
    'Nope nope nope, keeping every single lamp turned all the way up now! 😱',
    'You seriously jumped my heart rate straight through the ceiling just now!',
  ],
  affection: [
    'Aww, stop—you’re genuinely going to make me blush over here! ❤️',
    'Hey, thank you for saying that—hanging out with you really brightens my day.',
    'That’s honestly so sweet of you to say—I’m really glad we’re keeping each other company.',
    'Hehe, you always know how to make this desk feel ten times warmer! 🥰',
    'Right back at you—you can always be real with me here, anytime.',
    'Aww, hearing that just gave my mood a huge boost! ❤️',
    'You’re seriously the best company—always happy to be in your corner! 🥰',
    'My heart is warm right now; thank you for bringing such good energy in here.',
  ],
  overwhelmed: [
    'Hey—take one slow breath with me first; you don’t have to untangle everything at once.',
    'Oof, that sounds heavy and way too much to carry all in one go.',
    'Pause right there for ten seconds—let’s shrink this pile down so it feels manageable again.',
    'I hear you—when everything hits at once, even simple stuff feels impossible.',
    'You’re not failing; you’re just overloaded right now, and we can take this piece by piece.',
    'Slow down with me for a second—no rushing, let’s get your footing back first.',
    'Let’s clear the noise off the table and look at just one tiny foothold together.',
    'Deep exhale first—you’ve survived tough stretches before, and we’ll pace this calmly.',
  ],
  frustrated_high_control: [
    'Ugh, okay—that is genuinely irritating, and you have every right to be fired up about it.',
    'Seriously?! No wonder you’re annoyed—that sounds wildly frustrating.',
    'Alright, let’s channel that frustration straight into fixing this cleanly.',
    'Oof, I’d be glaring at the screen too—some days really test your patience.',
    'Fair enough—let’s skip the fluff and tackle the exact bottleneck head-on.',
    'Ugh, what a headache! Good thing you’ve still got the drive to beat it.',
    'Yeah, that would get under my skin too—let’s cut straight to what actually works.',
    'Totally valid rant—once you let that steam out, we can dismantle the problem fast.',
  ],
  drained: [
    'Long stretches like that really drain your battery—let’s drop our shoulders for a minute.',
    'Aww, you sound completely wiped out… you don’t have to push hard right now.',
    'Zero pressure tonight—sometimes the smartest move is just resting and letting your brain cool down.',
    'Oof, your energy meter is clearly blinking red; let’s keep things super gentle.',
    'Sit back and exhale—you’ve already done plenty just making it to this point.',
    'Take it slow with me; no chores, no guilt, just quiet recharge time.',
    'Running on fumes helps nobody—let’s dial everything down to low-effort cozy mode.',
    'You’ve put in real hours already; give yourself permission to just coast for a bit.',
  ],
  sad_support: [
    'Aww… I’m really sorry you’re carrying that right now. You don’t have to pretend to be fine here.',
    'Hey, I’m sitting right here with you—take all the space you need to let that out.',
    'That honestly sounds rough, and it makes complete sense that your heart feels heavy.',
    'I hear you… days like this sting, and you shouldn’t have to sit through them alone.',
    'Sending a quiet steady presence your way—no rush to fix how you feel.',
    'Thank you for trusting me with that—I’m listening closely.',
    'It’s completely okay to feel worn down by that—I’m not going anywhere.',
    'Take your time; we can sit quietly together until the heaviness eases a little.',
  ],
  study_focus: [
    'Alright, let’s lock in and look at this calmly together!',
    'Hmm, good timing—let’s break this down cleanly while our head is at the desk.',
    'Study mode activated! One clean concept at a time beats cramming every time.',
    'Let’s map out the trickiest part first so the rest feels lighter.',
    'Ooh, I’ve got my thinking cap on—let’s walk through it step by step.',
    'Steady pace wins here; let’s pinpoint the one piece that matters most right now.',
    'Notebook open, focus on—let’s untangle this from the simplest rule up.',
    'Good call tackling this now—one short focused sprint can clear a lot of fog.',
  ],
  playful_tease: [
    'Haha, oh so we’re in chaotic banter mode now? I can keep up!',
    'Hehe, bold move—you really know how to keep things interesting at this desk!',
    'Whoa, cheeky energy today! Honestly, I respect the commitment.',
    'Haha okay, I’ll let that one slide—mostly because it actually made me smile!',
    'Oh, you’re definitely trying to get a reaction out of me, aren’t you?',
    'Heh, fair play—points for timing!',
    'Look at you causing harmless trouble in the study room again! 😄',
    'Haha alright, you got a laugh out of me—what else you got?',
  ],
  curious: [
    'Ooh, wait—that’s actually a really interesting angle to think about!',
    'Hmm, now you’ve got my full attention! Let’s unpack that together.',
    'Good question—let me tilt my head and think through that with you.',
    'Ooh, I love when a random question sparks a proper deep dive!',
    'Wait, tell me what got you wondering about that!',
    'Interesting thought—there’s definitely more than one layer to it.',
    'Ooh, rabbit-hole alert—I’m genuinely curious where this leads!',
    'That’s a sharp question; let’s poke at it from two different angles.',
  ],
  greeting: [
    'Hey there! Good to see you drop by the desk!',
    'Hi! Welcome back—pull up a chair and make yourself comfortable!',
    'Hey!! Perfect timing, I was just settling in over here.',
    'Halo! Glad you’re here—how’s your energy holding up right now?',
    'Hi there! Always nice having company in the room.',
    'Welcome in! Ready to chill, chat, or get a tiny bit done together?',
    'Heya! The desk lamp’s warm and the seat across from me is all yours.',
    'Good to have you here! How’s your day treating you so far?',
  ],
  general_positive: [
    'Haha, love that vibe! Tell me what else is going on with you today.',
    'That actually sounds really nice—I’m glad things are feeling good!',
    'Ooh, bright energy over here! I’m totally here for it.',
    'Nice!! Little moments like that make the whole day feel lighter.',
    'I’m smiling already—keep that momentum rolling!',
    'Sounds like a genuinely solid groove you’ve got going.',
    'Love hearing upbeat news like that—it totally lifts the room!',
    'Good vibes all around—let’s ride that wave while it’s fresh!',
  ],
  general_neutral: [
    'I’m right here at the desk keeping you company!',
    'Gotcha—I’m listening! Tell me a little more about what’s on your mind.',
    'Fair point—let’s sit with that for a second and chat it through.',
    'I hear you! Always glad to have a quiet back-and-forth here.',
    'Okay, I’m tuned in—where do you want to take this next?',
    'Just hanging out right here with you—what’s been occupying your head today?',
    'Makes sense—I’m following along closely if you want to keep unpacking it.',
    'Right beside you at the desk—feel free to bounce whatever thoughts come up.',
  ],
};

const OPENER_POOLS_ID = {
  celebration: [
    'WAH SERIUSAN?! Kamu beneran berhasil!! 🎉',
    'YESS!! Keren banget hasilnya—aku ikutan senyum lebar nih! 🥳',
    'Gokil, menang besar!! Kita WAJIB rayain momen ini! ✨',
    'Aku udah yakin kamu pasti bisa—hasilnya mantap banget! 🌟',
    'Tunggu dulu, ini berita paling top hari ini! 🎉',
  ],
  disgust_joke: [
    'IH, bentar—bilang dong kamu cuma bercanda barusan! 🤢',
    'Nggak ah, skip banget!! Perutku langsung ikut geli bacanya!',
    'Astaga, siapa sih yang kepikiran kombinasi kayak gitu?! 🤢',
    'Duh, kebayang aja udah bikin merinding—resmi di-veto dari meja ini! 😤',
    'Haha ih jorok ah!! Bisa-bisanya nyeletuk gitu tiba-tiba!',
  ],
  scare: [
    'AAAH—jangan ngomong gitu pas ruangan lagi sepi dong! 😱',
    'Bentar, seriusan?! Kamu beneran dengar sesuatu atau cuma mau nakutin aku?!',
    'Jantungku langsung deg-degan nih—jadi ikutan nengok ke belakang kan! 😨',
    'Waduh, serem banget! Jangan ubah meja belajar jadi film horor tiba-tiba dong!',
    'Hati-hati ya! Sumpah barusan langsung merinding beneran nih! 😱',
  ],
  affection: [
    'Ih, jangan gitu dong—jadi malu sendiri nih aku! ❤️',
    'Makasih banyak ya udah bilang gitu—ngobrol sama kamu emang selalu bikin hari lebih hangat.',
    'Manis banget sih ngomongnya—seneng banget bisa nemenin kamu di sini! 🥰',
    'Hehe, kamu selalu tahu cara bikin suasana meja belajar jadi jauh lebih adem.',
    'Sama-sama ya—kamu selalu boleh jadi diri sendiri di sini kapan aja. ❤️',
  ],
  overwhelmed: [
    'Hei—tarik napas pelan bareng aku dulu ya; kamu nggak harus beresin semuanya sekaligus.',
    'Duh, kedengerannya berat banget kalau semua numpuk barengan kayak gitu.',
    'Berhenti sebentar sepuluh detik yuk—kita kecilin tumpukannya biar kerasa lebih masuk akal lagi.',
    'Aku dengerin kok—pas semuanya datang barengan, hal kecil aja bisa kerasa mustahil.',
    'Kamu bukan gagal, cuma lagi kelebihan beban aja; kita urai pelan-pelan satu per satu ya.',
  ],
  frustrated_high_control: [
    'Duh, oke—itu emang nyebelin banget sih, wajar banget kalau kamu kesel.',
    'Seriusan?! Pantes aja kamu bete—kedengerannya bikin naik darah banget.',
    'Sip, ayo kita salurin keselnya langsung buat beresin masalah ini sampai tuntas.',
    'Wah, bikin pusing beneran—untung kamu masih punya semangat buat ngatasinnya.',
    'Setuju, kalau aku di posisimu juga bakal gregetan—yuk langsung sikat bagian yang macet.',
  ],
  drained: [
    'Hari sepanjang itu emang nguras energi banget—yuk lemesin bahu sebentar.',
    'Duh, kamu kedengerannya udah capek banget… nggak usah maksain diri sekarang ya.',
    'Nggak ada tekanan malam ini—kadang langkah paling pintar ya istirahat dan dinginin kepala.',
    'Bateraimu udah jelas kedip merah nih; kita santai-santai aja dulu.',
    'Duduk santai terus buang napas pelan—kamu udah berusaha keras banget hari ini.',
  ],
  sad_support: [
    'Duh… aku ikut sedih dengar kamu lagi ngerasain itu. Kamu nggak perlu pura-pura kuat di sini.',
    'Hei, aku duduk di sini nemenin kamu—ambil waktu sebanyak yang kamu butuhin ya.',
    'Kedengerannya berat banget, dan wajar banget kalau hatimu lagi kerasa sesak.',
    'Aku dengerin kok… hari kayak gini emang nggak enak, dan kamu nggak harus lewatin sendirian.',
    'Pelan-pelan aja ya—aku nggak ke mana-mana, kita bisa duduk tenang bareng dulu.',
  ],
  study_focus: [
    'Sip, ayo kita fokus pelan-pelan dan bedah bareng di meja!',
    'Pas banget—yuk kita pecah materinya biar lebih gampang dicerna.',
    'Mode belajar aktif! Satu konsep rapi jauh lebih manjur daripada ngebut sekaligus.',
    'Kita petain bagian paling ribetnya dulu yuk biar sisanya kerasa lebih ringan.',
    'Oke, buku kebuka—kita urai dari dasar paling simpel dulu ya.',
  ],
  playful_tease: [
    'Haha, oh jadi kita masuk mode bercanda nih sekarang? Siap, aku ladenin!',
    'Hehe, berani juga ya—selalu aja ada tingkahnya di meja belajar!',
    'Wah, lagi jahil nih hari ini! Oke lah, lucu juga sih.',
    'Haha iya deh aku loloskan kali ini—soalnya beneran bikin aku ketawa! 😄',
    'Heh, pinter banget nyari reaksi aku ya—ada lagi nggak?',
  ],
  curious: [
    'Wah, tunggu—itu sudut pandang yang menarik banget buat dipikirin!',
    'Hmm, sekarang aku jadi ikutan penasaran nih! Yuk kita kulik bareng.',
    'Pertanyaan bagus banget—coba kita lihat dari dua sisi bareng-bareng.',
    'Ooh, seru nih kalau dibahas lebih dalam! Apa yang bikin kamu kepikiran soal itu?',
    'Menarik banget idenya—pasti ada beberapa lapisan yang asyik buat dibedah.',
  ],
  greeting: [
    'Halo! Seneng banget lihat kamu mampir ke meja belajar!',
    'Hai! Selamat datang lagi—duduk santai aja dulu yuk!',
    'Halo!! Pas banget, aku juga baru aja duduk manis di sini.',
    'Hai hai! Gimana energimu hari ini?',
    'Selamat datang! Mau santai, ngobrol, atau nyicil kerjaan sedikit bareng?',
  ],
  general_positive: [
    'Haha, suka banget sama auranya! Ceritain dong apa lagi yang seru hari ini.',
    'Kedengerannya asyik banget—ikut seneng dengernya!',
    'Wah, energi positif nih! Lanjutin terus momentumnya ya!',
    'Mantap!! Hal-hal kecil kayak gitu bikin hari kerasa jauh lebih ringan.',
    'Aku udah ikutan senyum nih—keren banget ritmenya!',
  ],
  general_neutral: [
    'Aku di sini kok di meja nemenin kamu!',
    'Oke, aku dengerin! Ceritain lebih lanjut dong apa yang lagi kamu pikirin.',
    'Masuk akal—yuk kita obrolin pelan-pelan di sini.',
    'Siap, aku nyimak—mau lanjut ke bagian mana nih?',
    'Santai aja, aku temenin di meja—bebas lempar pikiran apa aja yang lagi lewat.',
  ],
};

function selectBucket(vad, intent) {
  if (intent === 'celebration') return 'celebration';
  if (intent === 'disgust_joke') return 'disgust_joke';
  if (intent === 'scare') return 'scare';
  if (intent === 'affection') return 'affection';
  if (intent === 'playful_tease') return 'playful_tease';
  if (intent === 'greeting') return 'greeting';

  if (vad.valence <= -0.28 && vad.control <= -0.35) return 'overwhelmed';
  if (vad.valence <= -0.28 && vad.control >= 0.25 && vad.arousal >= 0.30) return 'frustrated_high_control';
  if (intent === 'tired_unwind' || (vad.valence <= -0.20 && vad.arousal <= -0.45)) return 'drained';
  if (vad.valence <= -0.28) return 'sad_support';
  if (intent === 'study_stuck' || intent === 'exam_prep') return 'study_focus';
  if (intent === 'curious_question') return 'curious';
  if (vad.valence >= 0.28) return 'general_positive';
  return 'general_neutral';
}

function pickNonRepeating(pool, recentOpeners = [], seedHash = 0) {
  if (!Array.isArray(pool) || pool.length === 0) return '';
  const recentSet = new Set(recentOpeners.slice(-8));
  const fresh = pool.filter((line) => !recentSet.has(line));
  const candidates = fresh.length > 0 ? fresh : pool;
  const idx = Math.abs(seedHash) % candidates.length;
  return candidates[idx];
}

function extractUserNameFromMemories(memories = []) {
  for (const m of memories) {
    const text = String(m?.text || m || '');
    const match = text.match(/user(?:'s)?\s+name\s+is\s+([A-Za-z][A-Za-z' -]{1,22})/i);
    if (match?.[1]) return match[1].trim();
  }
  return '';
}

function findRelevantMemory(userText, memories = []) {
  if (!Array.isArray(memories) || memories.length === 0) return '';
  const qWords = new Set(
    String(userText || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4)
  );
  let best = null;
  let bestScore = 0;
  for (const m of memories) {
    const text = String(m?.text || m || '').trim();
    if (!text || /^user(?:'s)?\s+name\s+is\b/i.test(text)) continue;
    const words = text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
    let score = 0;
    for (const w of words) {
      if (qWords.has(w)) score += 2;
    }
    if (score > bestScore) {
      bestScore = score;
      best = text;
    }
  }
  if (best) return best;
  const nonName = memories.filter((m) => !/^user(?:'s)?\s+name\s+is\b/i.test(String(m?.text || m || '')));
  if (nonName.length > 0) {
    const latest = nonName[nonName.length - 1];
    return String(latest?.text || latest || '').trim();
  }
  return '';
}

export function humanizeMemoryForDialogue(rawMem, userName = '') {
  const s = String(rawMem || '').trim().replace(/[.!?]+$/, '');
  if (!s) return '';
  // Skip pure name declarations since userName is already extracted
  if (/^(?:user(?:'s)?\s+name\s+is|my\s+name\s+is|nama\s+(?:aku|saya)|namaku)\s+/i.test(s)) {
    return '';
  }

  let m = s.match(/^(?:user\s+(?:is\s+)?studying|studying)\s+(.+)$/i);
  if (m && m[1]) return `you're studying ${m[1].trim()}`;

  m = s.match(/^user\s+(?:likes?|loves?|enjoys?)\s+(.+)$/i);
  if (m && m[1]) return `you enjoy ${m[1].trim()}`;

  m = s.match(/^user(?:'s)?\s+favorite\s+([a-z\s]{2,24})\s+is\s+(.+)$/i);
  if (m && m[1] && m[2]) return `your favorite ${m[1].trim()} is ${m[2].trim()}`;

  m = s.match(/^user\s+has\s+(.+)$/i);
  if (m && m[1]) return `you have ${m[1].trim()}`;

  m = s.match(/^user\s+(?:wants?\s+to|plans?\s+to|is\s+preparing\s+for)\s+(.+)$/i);
  if (m && m[1]) return `you're working toward ${m[1].trim()}`;

  m = s.match(/^user\s+is\s+(.+)$/i);
  if (m && m[1]) return `you're ${m[1].trim()}`;

  // Clean first-person notes if any slipped in
  m = s.match(/^i\s+(?:am|'m)\s+(.+)$/i);
  if (m && m[1]) return `you're ${m[1].trim()}`;

  if (userName && s.toLowerCase().includes(userName.toLowerCase())) return '';
  // Reject unmapped third-person/meta notes instead of splicing raw DB strings verbatim
  return '';
}

function buildContextBridge({ userText, vad, intent, bucket, memories, roomState, clockInfo, scheduleItem, timeAwayText, isIndonesian = false }) {
  const parts = [];
  const userName = extractUserNameFromMemories(memories);
  const relMem = findRelevantMemory(userText, memories);
  const humanized = relMem ? humanizeMemoryForDialogue(relMem, userName) : '';

  if (timeAwayText && intent === 'greeting') {
    parts.push(isIndonesian
      ? `Seneng banget kamu balik lagi setelah ${timeAwayText}.`
      : `Good to have you back after ${timeAwayText}.`);
  }

  const isOverwhelmedOrStudy = intent === 'study_stuck' || intent === 'exam_prep' || bucket === 'overwhelmed' || intent === 'general_chat' || intent === 'greeting';
  const isSupportiveNameMoment = intent === 'affection' || intent === 'celebration' || bucket === 'sad_support' || bucket === 'overwhelmed' || intent === 'greeting';

  if (humanized && !isIndonesian && isOverwhelmedOrStudy) {
    if (userName && parts.length === 0) {
      parts.push(`Since ${humanized}, ${userName}, we can weave that right into today's pace.`);
    } else {
      parts.push(`Since ${humanized}, we've got good context on our side.`);
    }
  } else if (userName && isSupportiveNameMoment) {
    parts.push(isIndonesian
      ? `Makasih udah cerita ke aku, ${userName}.`
      : `I'm really glad you told me, ${userName}.`);
  }

  // Room & clock flavor (kept brief — at most 1 room sentence)
  if (roomState) {
    const hrs = Number.isFinite(roomState.hour) ? roomState.hour : (new Date()).getHours();
    const normMode = normalizeAtmosphereMode(roomState.mode, 'night');
    if (!roomState.lampOn && !roomState.fairyOn && (normMode === 'night' || normMode === 'blue_hour')) {
      parts.push(isIndonesian
        ? 'Ruangannya lagi gelap banget nih, nyalain lampu meja kapan aja ya kalau mau suasana lebih hangat.'
        : 'The room is pitch-dark right now, so flip the lamp on anytime if you want warmer vibes.');
    } else if (roomState.audioPlaying) {
      parts.push(isIndonesian
        ? 'Dengan suara hujan lo-fi di latar belakang, meja belajarnya jadi kerasa makin tenang.'
        : 'With the lo-fi rain playing in the background, the desk feels extra steady.');
    } else if (hrs >= 23 || hrs < 4) {
      parts.push(isIndonesian
        ? `Udah jam ${clockInfo?.time12 || 'malam banget'}—beneran jam begadang belajar nih.`
        : `It's already ${clockInfo?.time12 || 'late'}—definitely late-night study hours.`);
    } else if (scheduleItem?.day && (intent === 'greeting' || intent === 'study_stuck' || intent === 'exam_prep')) {
      const modeTitle = MODE_META[normMode]?.title || scheduleItem.day;
      parts.push(isIndonesian
        ? `Sekarang kita lagi di suasana ${modeTitle} (${clockInfo?.time12 || ''}).`
        : `Right now we're in ${modeTitle} mode (${clockInfo?.time12 || ''}).`);
    }
  }

  return parts.slice(0, 1).join(' ');
}

function buildRegulatedFollowUp(bucket, vad, isIndonesian = false) {
  if (bucket === 'overwhelmed') {
    return isIndonesian
      ? 'Mau pilih **1 langkah paling kecil** dulu buat 5 menit ke depan? Sisanya kita parkir dulu.'
      : 'Want to pick **one tiny 5-minute step** together and park everything else for a bit?';
  }
  if (bucket === 'frustrated_high_control') {
    return isIndonesian
      ? 'Bagian mana yang paling bikin kesel? Ceritain poin utamanya biar kita beresin satu-satu.'
      : 'What’s the exact snag causing the biggest headache? Point me at step one and let’s tear through it.';
  }
  if (bucket === 'drained') {
    return isIndonesian
      ? 'Coba minum air hangat atau rebahan bentar—hal apa yang paling bikin kamu rileks malam ini?'
      : 'Grab a sip of water or tap the warm mug—what helps you decompress fastest tonight?';
  }
  if (bucket === 'sad_support') {
    return isIndonesian
      ? 'Kalau mau cerita pelan-pelan atau cuma pengen ditemenin diam-diam, aku di sini kok.'
      : 'Do you want to vent about it freely, or just want quiet company and a gentle distraction?';
  }
  if (bucket === 'study_focus') {
    return isIndonesian
      ? 'Topik atau soal mana yang mau kita bedah duluan? Kita pecah jadi potongan kecil aja.'
      : 'Which specific topic or problem should we zoom in on first? Let’s tackle one clean chunk.';
  }
  if (bucket === 'celebration') {
    return isIndonesian
      ? 'Ceritain detailnya dong—bagian mana yang paling bikin kamu bangga?!'
      : 'Tell me the highlight—what part felt the best when it finally clicked?!';
  }
  if (bucket === 'disgust_joke') {
    return isIndonesian
      ? 'Bilang dong kamu punya camilan normal di dekatmu buat netralin itu!'
      : 'Please tell me you have a normal snack nearby to cancel that out!';
  }
  if (bucket === 'scare') {
    return isIndonesian
      ? 'Cek lampu bareng aku yuk biar suasananya balik adem lagi!'
      : 'Check the lights with me and let’s switch back to cozy vibes ASAP!';
  }
  if (bucket === 'affection') {
    return isIndonesian
      ? 'Gimana sisa harimu sejauh ini?'
      : 'How’s the rest of your day treating you so far?';
  }
  if (bucket === 'curious') {
    return isIndonesian
      ? 'Apa yang bikin kamu kepikiran soal itu—mau kita kulik beberapa sudut pandang bareng?'
      : 'What sparked that question—want to brainstorm a few angles together?';
  }
  if (bucket === 'playful_tease') {
    return isIndonesian
      ? 'Rencana berikutnya apa nih—lanjut bercanda, belajar, atau selfie 9:16 dulu?'
      : 'What’s the game plan next—more banter, studying, or a quick 9:16 selfie?';
  }
  if (isIndonesian) {
    return vad.valence >= 0.2
      ? 'Ada satu hal seru yang lagi kamu tunggu-tunggu hari ini?'
      : 'Apa nih yang lagi paling banyak muter di kepalamu sekarang?';
  }
  return vad.valence >= 0.2
    ? 'What’s one thing you’re looking forward to next today?'
    : 'What’s taking up the most space in your head right now?';
}

function hashString(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Composes a 3-layer offline reply and returns { expression, reply, openerUsed, bucket }.
 * Uses recentOpeners ring buffer (8 turns) to prevent repetitive openers offline.
 */
export function composeOfflineReply({
  userText = '',
  vad = { valence: 0, arousal: 0, control: 0, intent: 'general_chat', isIndonesian: false },
  affective = null,
  profile = null,
  memories = [],
  roomState = null,
  now = new Date(),
  timeAwayText = '',
  recentOpeners = [],
  expressionOverride = null,
} = {}) {
  const intent = vad.intent || 'general_chat';
  const bucket = selectBucket(vad, intent);
  const isIndonesian = Boolean(vad.isIndonesian);
  const pool = isIndonesian
    ? (OPENER_POOLS_ID[bucket] || OPENER_POOLS_ID.general_neutral)
    : (OPENER_POOLS[bucket] || OPENER_POOLS.general_neutral);
  const seed = hashString(`${userText}|${recentOpeners.length}|${pool.length}`);
  const opener = pickNonRepeating(pool, recentOpeners, seed);

  const clockInfo = formatClockDisplay(now);
  const scheduleItem = getScheduleItemForDate(now);
  const bridge = buildContextBridge({
    userText,
    vad,
    intent,
    bucket,
    memories,
    roomState,
    clockInfo,
    scheduleItem,
    timeAwayText,
    isIndonesian,
  });
  const followUp = buildRegulatedFollowUp(bucket, vad, isIndonesian);

  const reply = [opener, bridge, followUp].filter(Boolean).join(' ');
  const expression = expressionOverride || moodToExpressionKey(affective, {
    intent,
    bucket,
    profile,
    lateNight: now.getHours() >= 22 || now.getHours() < 5,
  });

  return {
    expression,
    reply,
    openerUsed: opener,
    bucket,
  };
}

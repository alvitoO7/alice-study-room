// =========================================================================
// 3 OFFLINE BILINGUAL (EN/ID) GUIDED CHECK-INS (30-90s, ZERO API CALLS)
// Pure domain module (imports affectiveEngine.js, vadLexicon.js, moodLogStore.js)
// =========================================================================

import { analyzeUserAffect } from '../affective/vadLexicon.js';
import { addMoodLogEntry } from './moodLogStore.js';

const _CHECKIN_ID_WORDS_RE = /\b(aku|saya|kamu|lagi|banget|capek|lelah|sedih|kesal|cemas|bingung|takut|besok|malam|tidur|tugas|ujian|skripsi|kerja|curhat|lega|buntu|kewalahan|hampa|tidak|nggak|gak|aja|dong|nih|ya|sama)\b/i;

export const UNSTUCK_FRICTION_OPTIONS = Object.freeze([
  {
    id: 'too_big',
    en: 'Too big',
    idLabel: 'Terlalu besar',
    v: -0.25, a: 0.20, d: -0.22,
    hintEn: 'Shrink it down until it feels almost laughably small — just 2 minutes counts.',
    hintId: 'Perkecil dulu sampai terasa super ringan — cukup 2 menit saja sudah hebat.',
  },
  {
    id: 'unclear',
    en: 'Unclear',
    idLabel: 'Masih bingung',
    v: -0.18, a: 0.14, d: -0.18,
    hintEn: 'Your first 2-minute step can simply be opening the doc or writing one question.',
    hintId: 'Langkah 2 menit pertama cukup buka filenya atau tulis satu pertanyaan saja.',
  },
  {
    id: 'afraid',
    en: 'Afraid to mess up',
    idLabel: 'Takut salah',
    v: -0.32, a: 0.28, d: -0.28,
    hintEn: 'A messy first draft is allowed. Give yourself permission to make an imperfect start.',
    hintId: 'Draf pertama boleh berantakan. Izinkan dirimu mulai pelan tanpa harus sempurna.',
  },
  {
    id: 'low_energy',
    en: 'Low energy',
    idLabel: 'Lagi kehabisan tenaga',
    v: -0.24, a: -0.34, d: -0.14,
    hintEn: 'Pick the gentlest low-effort task — reading one paragraph or tidying one bullet.',
    hintId: 'Pilih hal yang paling ringan — baca satu paragraf atau rapikan satu poin saja.',
  },
]);

export const VENT_EMOTION_CHIPS = Object.freeze([
  { id: 'overwhelmed', en: 'Overwhelmed', idLabel: 'Kewalahan', v: -0.62, a: 0.56, d: -0.58, distressed: true },
  { id: 'frustrated', en: 'Frustrated', idLabel: 'Kesal', v: -0.54, a: 0.52, d: 0.12, distressed: true },
  { id: 'exhausted', en: 'Exhausted', idLabel: 'Lelah banget', v: -0.46, a: -0.56, d: -0.36, distressed: true },
  { id: 'anxious', en: 'Anxious', idLabel: 'Cemas', v: -0.52, a: 0.62, d: -0.50, distressed: true },
  { id: 'sad', en: 'Sad / Heavy', idLabel: 'Sedih / Berat', v: -0.66, a: -0.32, d: -0.42, distressed: true },
  { id: 'numb', en: 'Numb / Drained', idLabel: 'Hampa / Kosong', v: -0.42, a: -0.58, d: -0.44, distressed: true },
  { id: 'stuck', en: 'Stuck', idLabel: 'Buntu', v: -0.30, a: 0.14, d: -0.32, distressed: false },
  { id: 'relieved', en: 'A bit lighter', idLabel: 'Agak lega', v: 0.24, a: -0.16, d: 0.22, distressed: false },
]);

export const WIND_DOWN_BREATH_PHASES = Object.freeze([
  { id: 'inhale', seconds: 4, en: 'Inhale gently · 4s', idLabel: 'Tarik napas pelan · 4d' },
  { id: 'hold', seconds: 4, en: 'Hold softly · 4s', idLabel: 'Tahan lembut · 4d' },
  { id: 'exhale', seconds: 6, en: 'Exhale slowly · 6s', idLabel: 'Hembuskan perlahan · 6d' },
]);

export function detectCheckInLanguage(text = '', fallbackLang = 'en') {
  const sample = String(text || '').trim();
  if (sample && _CHECKIN_ID_WORDS_RE.test(sample)) return 'id';
  return fallbackLang === 'id' ? 'id' : 'en';
}

function _checkinClamp(val, min = -1, max = 1) {
  return Math.max(min, Math.min(max, Number(val) || 0));
}

export function buildCheckInHandoffPrompt({ type = 'vent', summary = '', chipLabel = '', lang = 'en' } = {}) {
  const cleanSummary = String(summary || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 140);
  const cleanChip = String(chipLabel || '').trim().slice(0, 40);
  if (lang === 'id') {
    if (type === 'unstuck') {
      return cleanSummary
        ? `Aku lagi agak buntu mulai belajar, jadi aku coba langkah kecil 2 menit dulu: "${cleanSummary}". Temenin aku pelan-pelan ya.`
        : 'Aku lagi agak buntu buat mulai belajar. Temenin aku mulai pelan-pelan ya.';
    }
    if (type === 'winddown') {
      return cleanSummary
        ? `Aku lagi mau tenang sebelum tidur malam ini. Rencana kecilku buat besok: ${cleanSummary}.`
        : 'Aku lagi mau tenang dan istirahat malam ini. Temenin aku sebentar sebelum tidur ya.';
    }
    return cleanSummary
      ? `Aku barusan curhat sebentar (${cleanChip || 'lagi berat'}): "${cleanSummary}". Tolong dengarkan saja dulu ya, belum butuh solusi.`
      : `Aku barusan check-in dan lagi merasa ${cleanChip || 'agak berat'}. Tolong dengarkan dan temani aku sebentar ya, belum butuh solusi.`;
  }

  if (type === 'unstuck') {
    return cleanSummary
      ? `I felt stuck getting started, so I picked one tiny 2-minute step: "${cleanSummary}". Keep me company while I ease into it.`
      : 'I am feeling a little stuck getting started. Can you keep me gentle company while I ease into it?';
  }
  if (type === 'winddown') {
    return cleanSummary
      ? `I am winding down for tonight. I parked tomorrow's plan on the laptop: ${cleanSummary}.`
      : 'I am winding down for the night. Keep me cozy company for a minute before I rest.';
  }
  return cleanSummary
    ? `I just did a quick vent (${cleanChip || 'heavy moment'}): "${cleanSummary}". Please just sit with me and listen first—no advice needed yet.`
    : `I just did a quick check-in and I'm feeling ${cleanChip || 'weighed down'}. Please just listen and sit with me for a moment—no advice needed yet.`;
}

export function runUnstuckCheckIn({
  frictionId = 'too_big',
  tinyStep = '',
  lang = 'en',
  companionName = 'Alice',
  logMood = true,
  nowMs = Date.now(),
} = {}) {
  const resolvedLang = detectCheckInLanguage(tinyStep, lang);
  const friction = UNSTUCK_FRICTION_OPTIONS.find((f) => f.id === frictionId) || UNSTUCK_FRICTION_OPTIONS[0];
  const stepToPin = String(tinyStep || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 52);

  // Choosing a concrete 2-minute step lifts sense of agency/control gently
  const loggedEntry = logMood
    ? addMoodLogEntry({
      ts: nowMs,
      v: _checkinClamp(friction.v + (stepToPin ? 0.16 : 0.06)),
      a: _checkinClamp(friction.a),
      d: _checkinClamp(friction.d + (stepToPin ? 0.34 : 0.14)),
      src: 'checkin_unstuck',
      tag: friction.id,
      note: stepToPin,
    })
    : null;

  const message = resolvedLang === 'id'
    ? (stepToPin
      ? `Langkah kecilmu sudah siap: "${stepToPin}". Mulai pelan 2 menit saja sudah dihitung jalan—${companionName} di sini menemani.`
      : `${friction.hintId} Pilih satu hal super kecil lalu kita mulai pelan bareng ${companionName}.`)
    : (stepToPin
      ? `Your tiny 2-minute step is ready: "${stepToPin}". Even two quiet minutes counts as momentum—${companionName} is right here with you.`
      : `${friction.hintEn} Pick one tiny action and ease in gently with ${companionName}.`);

  return {
    lang: resolvedLang,
    friction,
    stepToPin,
    loggedEntry,
    message,
    handoffPrompt: buildCheckInHandoffPrompt({
      type: 'unstuck',
      summary: stepToPin || (resolvedLang === 'id' ? friction.idLabel : friction.en),
      lang: resolvedLang,
    }),
  };
}

/**
 * 30-second vent:
 * - Zero API calls; uses local vadLexicon.js + granular EN/ID emotion chip.
 * - Privacy toggle (`privacyMoodOnly`): omits raw vent text from moodLog when true.
 * - Activates `userFirstLockBuckets` cleanly on affective state when distressed.
 * - 100% warm validation, strictly zero unsolicited advice!
 */
export function runVentCheckIn({
  ventText = '',
  chipId = 'overwhelmed',
  privacyMoodOnly = true,
  lang = 'en',
  companionName = 'Alice',
  affectiveState = null,
  logMood = true,
  nowMs = Date.now(),
} = {}) {
  const cleanVent = String(ventText || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  const resolvedLang = detectCheckInLanguage(cleanVent, lang);
  const chip = VENT_EMOTION_CHIPS.find((c) => c.id === chipId) || VENT_EMOTION_CHIPS[0];
  const scored = cleanVent ? analyzeUserAffect(cleanVent) : null;

  const hasLexSignal = Boolean(scored && scored.matchCount > 0);
  const v = _checkinClamp(hasLexSignal ? (chip.v * 0.6 + scored.valence * 0.4) : chip.v);
  const a = _checkinClamp(hasLexSignal ? (chip.a * 0.6 + scored.arousal * 0.4) : chip.a);
  const d = _checkinClamp(hasLexSignal ? (chip.d * 0.6 + scored.control * 0.4) : chip.d);
  const isDistressed = Boolean(chip.distressed || v <= -0.22);

  // Activate user-first validation lock on affective state when distressed
  let userFirstLockActivated = false;
  if (affectiveState && typeof affectiveState === 'object') {
    if (!affectiveState.user_perception) affectiveState.user_perception = {};
    affectiveState.user_perception.valence = Math.round(v * 1000) / 1000;
    affectiveState.user_perception.arousal = Math.round(a * 1000) / 1000;
    affectiveState.user_perception.control = Math.round(d * 1000) / 1000;
    affectiveState.user_perception.detected_gew_tag = chip.id;
    affectiveState.user_perception.source = 'checkin_vent';
    if (isDistressed) {
      affectiveState.user_perception.intent = 'vent_distress';
      affectiveState.userFirstLockBuckets = ['sad_support', 'overwhelmed', 'vent_distress'];
      affectiveState.userFirstLockTurns = 2;
      userFirstLockActivated = true;
    }
  }

  const storedNote = privacyMoodOnly ? '' : cleanVent.slice(0, 120);
  const loggedEntry = logMood
    ? addMoodLogEntry({
      ts: nowMs,
      v,
      a,
      d,
      src: 'checkin_vent',
      tag: chip.id,
      note: storedNote,
    })
    : null;

  const chipLabel = resolvedLang === 'id' ? chip.idLabel : chip.en;
  const validationMessage = resolvedLang === 'id'
    ? (isDistressed
      ? `Terima kasih sudah mau cerita. Wajar banget kalau rasanya ${chipLabel.toLowerCase()} seperti ini—kamu nggak harus langsung kuat atau beresin semuanya malam ini. ${companionName} dengerin kamu di sini.`
      : `Makasih sudah sempat berhenti sebentar dan jujur sama perasaanmu (${chipLabel.toLowerCase()}). ${companionName} senang kamu mau berbagi di ruang yang tenang ini.`)
    : (isDistressed
      ? `Thank you for letting that out. Feeling ${chipLabel.toLowerCase()} makes complete sense—you do not have to fix anything right this second. ${companionName} hears you and is right here with you.`
      : `Thank you for pausing to check in with yourself (${chipLabel.toLowerCase()}). ${companionName} is glad you took a quiet breath here.`);

  return {
    lang: resolvedLang,
    chip,
    vad: { v: Math.round(v * 1000) / 1000, a: Math.round(a * 1000) / 1000, d: Math.round(d * 1000) / 1000 },
    privacyMoodOnly: Boolean(privacyMoodOnly),
    storedNote,
    isDistressed,
    userFirstLockActivated,
    loggedEntry,
    validationMessage,
    handoffPrompt: buildCheckInHandoffPrompt({
      type: 'vent',
      summary: privacyMoodOnly ? '' : cleanVent.slice(0, 120),
      chipLabel,
      lang: resolvedLang,
    }),
  };
}

export function runWindDownCheckIn({
  tomorrowBullets = [],
  didBreathing = false,
  lang = 'en',
  companionName = 'Alice',
  logMood = true,
  nowMs = Date.now(),
} = {}) {
  const cleanedBullets = (Array.isArray(tomorrowBullets) ? tomorrowBullets : [])
    .map((b) => String(b || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 52))
    .filter(Boolean)
    .slice(0, 3);
  const resolvedLang = detectCheckInLanguage(cleanedBullets.join(' '), lang);

  const v = didBreathing ? 0.28 : 0.18;
  const a = didBreathing ? -0.52 : -0.38;
  const d = cleanedBullets.length > 0 ? 0.36 : 0.24;

  const loggedEntry = logMood
    ? addMoodLogEntry({
      ts: nowMs,
      v,
      a,
      d,
      src: 'checkin_winddown',
      tag: 'wind_down',
      note: cleanedBullets.join(' · ').slice(0, 120),
    })
    : null;

  const message = resolvedLang === 'id'
    ? (cleanedBullets.length > 0
      ? `Rencana besok sudah aman tersimpan di laptop (${cleanedBullets.length} poin). Sekarang pikiranmu boleh istirahat—selamat malam dari ${companionName}.`
      : `Kerja bagus untuk hari ini. Pelankan napas, redupkan layar, dan biarkan dirimu istirahat dengan tenang bersama ${companionName}.`)
    : (cleanedBullets.length > 0
      ? `Tomorrow's ${cleanedBullets.length} note${cleanedBullets.length === 1 ? '' : 's'} are safely parked on the laptop. Your mind can clock out now—rest gently tonight with ${companionName}.`
      : `You did enough for today. Let your shoulders drop and give yourself a soft landing tonight with ${companionName}.`);

  return {
    lang: resolvedLang,
    tomorrowBullets: cleanedBullets,
    didBreathing: Boolean(didBreathing),
    loggedEntry,
    message,
    handoffPrompt: buildCheckInHandoffPrompt({
      type: 'winddown',
      summary: cleanedBullets.join('; '),
      lang: resolvedLang,
    }),
  };
}

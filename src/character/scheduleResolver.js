// ============================================================================
// 4-Preset Symmetrical Time Loop & Character-Agnostic Weekly Schedule Resolver
// (Strictly acyclic pure-logic module; imports only ./outfitProfiles.js)
// ============================================================================

import { resolveCharacterOutfits } from './outfitProfiles.js';

export const ATMOSPHERE_MODE_ORDER = Object.freeze([
  'daylight',
  'golden_hour',
  'blue_hour',
  'night',
]);

export const LEGACY_MODE_ALIASES = Object.freeze({
  morning: 'daylight',
  weekend: 'golden_hour',
  evening: 'night',
  daylight: 'daylight',
  golden_hour: 'golden_hour',
  blue_hour: 'blue_hour',
  night: 'night',
});

/**
 * Losslessly normalizes legacy ('morning', 'weekend', 'evening') and current
 * 4-preset ('daylight', 'golden_hour', 'blue_hour', 'night') atmosphere keys.
 */
export function normalizeAtmosphereMode(mode, fallback = 'night') {
  const raw = String(mode || '').trim().toLowerCase();
  if (LEGACY_MODE_ALIASES[raw]) return LEGACY_MODE_ALIASES[raw];
  return LEGACY_MODE_ALIASES[fallback] || 'night';
}

/**
 * Normalizes persisted lastAutoSlotId values (e.g. 'weekend:6' or 'morning:1')
 * while keeping valid `${tab}:${dayIdx}` slots intact.
 */
export function normalizeScheduleSlotId(slotId) {
  const raw = String(slotId || '').trim();
  if (!raw) return '';
  const [tabRaw, dayRaw] = raw.split(':');
  const dayNum = Number(dayRaw);
  if (!['evening', 'morning', 'weekend'].includes(tabRaw) || !Number.isInteger(dayNum) || dayNum < 0 || dayNum > 6) {
    return raw;
  }
  return `${tabRaw}:${dayNum}`;
}

/**
 * 4-Preset Symmetrical Time Loop:
 * - 04:30–05:29 & 18:30–19:29 -> 'blue_hour' (Pre-Sunrise / Post-Sunset)
 * - 05:30–07:29 & 16:30–18:29 -> 'golden_hour' (Sunrise / Sunset)
 * - 07:30–16:29               -> 'daylight' (Daytime)
 * - 19:30–04:29               -> 'night' (Night)
 */
export function resolveAtmosphereModeForDate(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  const mins = (d.getHours() * 60) + d.getMinutes();
  if (mins >= 270 && mins < 330) return 'blue_hour';     // 04:30 - 05:29
  if (mins >= 330 && mins < 450) return 'golden_hour';   // 05:30 - 07:29
  if (mins >= 450 && mins < 990) return 'daylight';      // 07:30 - 16:29
  if (mins >= 990 && mins < 1110) return 'golden_hour';  // 16:30 - 18:29
  if (mins >= 1110 && mins < 1170) return 'blue_hour';   // 18:30 - 19:29
  return 'night';                                        // 19:30 - 04:29
}

export const ALICE_CANON_SCHEDULE_DATA = Object.freeze({
  evening: [
    { day: 'Monday Evening', dayIdx: 1, vibe: 'Bedroom Desk • Red Turtleneck', desc: 'Day one conquered—closing notes early and unwinding calmly.', outfit: 'red', expr: 'thinking', mode: 'night' },
    { day: 'Tuesday Evening', dayIdx: 2, vibe: 'Dorm Study Nook • Cream Cardigan', desc: 'Cupping a warm ceramic mug under fairy lights after study.', outfit: 'cream', expr: 'cozy', mode: 'night' },
    { day: 'Wednesday Evening', dayIdx: 3, vibe: 'Cozy Desk Break • Green Sweater', desc: 'Mid-week breather! Small treats and soft lo-fi music.', outfit: 'green', expr: 'happy', mode: 'night' },
    { day: 'Thursday Evening', dayIdx: 4, vibe: 'Study Wrap-Up • Red Turtleneck', desc: 'Wrapping up the heavy academic push before the weekend.', outfit: 'red', expr: 'warm', mode: 'night' },
    { day: 'Friday Evening', dayIdx: 5, vibe: 'Weekend Kickoff • Cream Cardigan', desc: 'Unplugging from campus stress and celebrating Friday night.', outfit: 'cream', expr: 'excited', mode: 'night' },
    { day: 'Saturday Evening', dayIdx: 6, vibe: 'Night Downtime • Denim Jacket', desc: 'Casual evening outing or relaxing without any deadlines.', outfit: 'denim', expr: 'happy', mode: 'night' },
    { day: 'Sunday Evening', dayIdx: 0, vibe: 'Mental Reset • Cream Cardigan', desc: 'Herbal tea, tidy notebook, and clean-slate prep for Monday.', outfit: 'cream', expr: 'cozy', mode: 'night' },
  ],
  morning: [
    { day: 'Monday Morning', dayIdx: 1, vibe: 'Lecture Prep • Red Turtleneck', desc: 'Kickoff coffee, peace sign energy, and setting calm goals.', outfit: 'red', expr: 'happy', mode: 'daylight' },
    { day: 'Tuesday Morning', dayIdx: 2, vibe: 'Campus Courtyard • Denim Jacket', desc: 'Steady day-two momentum between sunlit morning lectures.', outfit: 'denim', expr: 'warm', mode: 'daylight' },
    { day: 'Wednesday Morning', dayIdx: 3, vibe: 'Library Atrium • Green Sweater', desc: 'Mid-week focus with crisp highlighted notes.', outfit: 'green', expr: 'thinking', mode: 'daylight' },
    { day: 'Thursday Morning', dayIdx: 4, vibe: 'Seminar Room • Green Sweater', desc: 'Final heavy coursework push—one calm block at a time.', outfit: 'green', expr: 'warm', mode: 'daylight' },
    { day: 'Friday Morning', dayIdx: 5, vibe: 'TGIF Walk • Denim Jacket', desc: 'Finishing strong and smiling into the weekend!', outfit: 'denim', expr: 'excited', mode: 'daylight' },
  ],
  weekend: [
    { day: 'Saturday Leisure', dayIdx: 6, vibe: 'Slow Living • Cream Cardigan', desc: 'Golden-hour leisure reading, hobbies, and unhurried coffee.', outfit: 'cream', expr: 'happy', mode: 'golden_hour' },
    { day: 'Sunday Recharge', dayIdx: 0, vibe: 'Window Nook • Cream Cardigan', desc: 'Pressure-free recharge, warm tea, and zero alarms.', outfit: 'cream', expr: 'cozy', mode: 'golden_hour' },
  ],
});

let _activeScheduleProfileGetter = null;

/**
 * Registers a non-circular callback returning the active characterProfile
 * so legacy single-arg callers (e.g. Wall Calendar, modalsAndChatUI.js)
 * automatically resolve the active companion's schedule.
 */
export function setActiveScheduleProfileGetter(fn) {
  _activeScheduleProfileGetter = typeof fn === 'function' ? fn : null;
}

function _resolveTargetProfile(profile) {
  if (profile && typeof profile === 'object') return profile;
  if (_activeScheduleProfileGetter) {
    try {
      return _activeScheduleProfileGetter() || null;
    } catch (_) {
      return null;
    }
  }
  return null;
}

function _cleanSnippet(text, maxLen = 42) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const firstClause = s.split(/[.;!?\n]/)[0].trim();
  const base = firstClause || s;
  return base.length > maxLen ? `${base.slice(0, maxLen - 1).trimEnd()}…` : base;
}

function _pickOutfitForDay(outfits, dayIdx, offset = 0) {
  if (!Array.isArray(outfits) || outfits.length === 0) {
    return { id: 'signature', short: 'Signature' };
  }
  return outfits[(Math.abs(dayIdx + offset) % outfits.length)] || outfits[0];
}

function _buildCustomScheduleForProfile(profile) {
  const outfits = resolveCharacterOutfits(profile);
  const name = String(profile?.name || 'Companion').trim() || 'Companion';
  const bio = profile?.bioCard && typeof profile.bioCard === 'object' ? profile.bioCard : {};
  const focusTopic = _cleanSnippet(bio.studies_or_work, 36);
  const hobbyTopic = _cleanSnippet(bio.quirks_and_hobbies, 36);
  const arcTopic = _cleanSnippet(bio.current_life_arc, 40);

  const eveningDays = [
    { day: 'Monday Evening', dayIdx: 1, title: 'Desk Reset', expr: 'thinking', desc: focusTopic ? `Winding down after ${focusTopic} and organizing notes.` : 'Closing the day calmly and organizing study notes.' },
    { day: 'Tuesday Evening', dayIdx: 2, title: 'Quiet Focus', expr: 'cozy', desc: 'Warm drink at the desk with unhurried evening pacing.' },
    { day: 'Wednesday Evening', dayIdx: 3, title: 'Mid-Week Breather', expr: 'happy', desc: hobbyTopic ? `Taking a cozy break for ${hobbyTopic}.` : 'Mid-week breather with soft music and zero rush.' },
    { day: 'Thursday Evening', dayIdx: 4, title: 'Steady Wrap-Up', expr: 'warm', desc: arcTopic ? `Checking in on ${arcTopic} before the weekend.` : 'Wrapping up the week’s main tasks one step at a time.' },
    { day: 'Friday Evening', dayIdx: 5, title: 'Friday Unwind', expr: 'excited', desc: `${name} is unplugging from weekday routines for a relaxed night.` },
    { day: 'Saturday Evening', dayIdx: 6, title: 'Night Downtime', expr: 'happy', desc: 'Unhurried night chat and creative downtime with no deadlines.' },
    { day: 'Sunday Evening', dayIdx: 0, title: 'Calm Reset', expr: 'cozy', desc: 'Warm tea, tidy desk, and gentle prep for the week ahead.' },
  ];

  const morningDays = [
    { day: 'Monday Morning', dayIdx: 1, title: 'Fresh Kickoff', expr: 'happy', desc: focusTopic ? `Starting the week strong with ${focusTopic}.` : 'Fresh morning kickoff and setting realistic goals.' },
    { day: 'Tuesday Morning', dayIdx: 2, title: 'Daytime Flow', expr: 'warm', desc: 'Steady daytime rhythm at the study desk.' },
    { day: 'Wednesday Morning', dayIdx: 3, title: 'Deep Work', expr: 'thinking', desc: arcTopic ? `Focused block working toward ${arcTopic}.` : 'Mid-week focus block with crisp notes.' },
    { day: 'Thursday Morning', dayIdx: 4, title: 'Steady Momentum', expr: 'warm', desc: 'Keeping calm momentum through the Thursday stretch.' },
    { day: 'Friday Morning', dayIdx: 5, title: 'Week Wrap', expr: 'excited', desc: 'Finishing strong and smiling into the weekend!' },
  ];

  const weekendDays = [
    { day: 'Saturday Leisure', dayIdx: 6, title: 'Slow Living', expr: 'happy', desc: hobbyTopic ? `Relaxed weekend time for ${hobbyTopic}.` : 'Golden-hour reading, hobbies, and unhurried coffee.' },
    { day: 'Sunday Recharge', dayIdx: 0, title: 'Window Nook', expr: 'cozy', desc: 'Pressure-free recharge, warm drink, and zero alarms.' },
  ];

  return {
    evening: eveningDays.map((row, idx) => {
      const outfit = _pickOutfitForDay(outfits, row.dayIdx, idx % 2);
      return {
        day: row.day,
        dayIdx: row.dayIdx,
        vibe: `${row.title} • ${outfit.short || outfit.id}`,
        desc: row.desc,
        outfit: outfit.id,
        expr: row.expr,
        mode: 'night',
      };
    }),
    morning: morningDays.map((row) => {
      const outfit = _pickOutfitForDay(outfits, row.dayIdx, 0);
      return {
        day: row.day,
        dayIdx: row.dayIdx,
        vibe: `${row.title} • ${outfit.short || outfit.id}`,
        desc: row.desc,
        outfit: outfit.id,
        expr: row.expr,
        mode: 'daylight',
      };
    }),
    weekend: weekendDays.map((row, idx) => {
      const outfit = _pickOutfitForDay(outfits, row.dayIdx, idx + 1);
      return {
        day: row.day,
        dayIdx: row.dayIdx,
        vibe: `${row.title} • ${outfit.short || outfit.id}`,
        desc: row.desc,
        outfit: outfit.id,
        expr: row.expr,
        mode: 'golden_hour',
      };
    }),
  };
}

export function resolveCharacterSchedule(profile = null) {
  const target = _resolveTargetProfile(profile);
  if (!target || target.id === 'alice') {
    return ALICE_CANON_SCHEDULE_DATA;
  }
  return _buildCustomScheduleForProfile(target);
}

export function getCurrentScheduleSlot(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  const dayIdx = d.getDay(); // 0=Sun..6=Sat
  const hour = d.getHours();
  const tab = (hour >= 17 || hour < 5)
    ? 'evening'
    : (dayIdx === 0 || dayIdx === 6 ? 'weekend' : 'morning');
  return { tab, dayIdx };
}

export function getCharacterScheduleItemForDate(now = new Date(), profile = null) {
  const d = now instanceof Date ? now : new Date(now);
  const slot = getCurrentScheduleSlot(d);
  const sched = resolveCharacterSchedule(profile);
  const list = sched[slot.tab] || [];
  const item = list.find((it) => it.dayIdx === slot.dayIdx) || list[0] || sched.evening[0];
  const clockMode = resolveAtmosphereModeForDate(d);
  return {
    ...item,
    mode: clockMode,
    tab: slot.tab,
    slotId: `${slot.tab}:${item.dayIdx}`,
  };
}

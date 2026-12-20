// Pure enduring-memory extraction/filtering, in-place name updates, and granular reset planning

const NAME_TRAILING_STOPWORDS = new Set([
  'and', 'from', 'right', 'please', 'pls', 'ok', 'okay', 'thanks', 'thank',
  'ya', 'nih', 'dong', 'kak', 'dan', 'dari', 'salam', 'kenal', 'lho', 'kok', 'aja', 'yah',
]);

const NON_NAME_WORDS = new Set([
  'not', 'just', 'here', 'tired', 'bored', 'busy', 'fine', 'good', 'okay', 'ok',
  'sad', 'happy', 'studying', 'working', 'capek', 'sibuk', 'baik', 'oke', 'lagi',
  'mau', 'bisa', 'akan', 'sedang', 'sudah', 'belum', 'tidak', 'nggak', 'gak',
]);

const FLEETING_META_PATTERNS = [
  /^(user|alice)\s+(issued|gave|sent|said|asked|greeted|complimented|thanked|tested|chatted|replied|responded|typed|clicked|tapped)\b/i,
  /\b(issued\s+a\s+challenge|tested\s+(?:the|my)\s+(?:system|memory|mood|app)|greeted\s+alice|asked\s+a\s+question|said\s+(?:hello|hi|hey)|casual\s+greeting|in\s+this\s+turn|just\s+now)\b/i,
  /^(?:user\s+is\s+)?(?:chatting|talking|saying\s+hi|saying\s+hello)\s+(?:right\s+now|today)?$/i,
];

export function normalizeMemoryKey(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizeMemoryText(text) {
  let clean = String(text || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  if (clean.length > 160) clean = clean.slice(0, 157).trimEnd() + '...';
  return clean;
}

export function filterEnduringMemories(items) {
  const list = Array.isArray(items) ? items : [items];
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const raw = typeof list[i] === 'string' ? list[i] : list[i]?.text;
    const clean = sanitizeMemoryText(raw);
    if (!clean || clean.length < 4) continue;
    if (FLEETING_META_PATTERNS.some((re) => re.test(clean))) continue;
    out.push(clean);
  }
  return out;
}

export function findNameMemoryIndex(memories) {
  if (!Array.isArray(memories)) return -1;
  for (let i = 0; i < memories.length; i++) {
    const txt = String(memories[i]?.text || memories[i] || '').trim();
    if (/^user(?:'s)?\s+name\s+is\s+/i.test(txt)) return i;
  }
  return -1;
}

function cleanCapturedName(rawName) {
  const words = String(rawName || '')
    .trim()
    .replace(/[.,!?;:"'()]+$/g, '')
    .split(/\s+/)
    .filter(Boolean);
  while (words.length > 1 && NAME_TRAILING_STOPWORDS.has(words[words.length - 1].toLowerCase())) {
    words.pop();
  }
  if (words.length === 0) return '';
  if (words.length === 1 && NON_NAME_WORDS.has(words[0].toLowerCase())) return '';
  const joined = words
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
  return joined.length >= 2 ? joined : '';
}

export function extractOfflineMemories(userText) {
  const raw = String(userText || '').trim();
  if (!raw || raw.length < 4) return [];
  const found = [];

  // Bilingual EN + ID self-introductions
  const namePatterns = [
    /\b(?:my\s+name\s+is|call\s+me|i['’]?m\s+called)\s+([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’-]{1,24}(?:\s+[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’-]{1,24})?)/i,
    /\b(?:nama\s+(?:aku|saya|ku)|namaku|panggil\s+(?:aku|saya))\s+(?:itu\s+|adalah\s+)?([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’-]{1,24}(?:\s+[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’-]{1,24})?)/i,
  ];
  for (const re of namePatterns) {
    const m = raw.match(re);
    if (m && m[1]) {
      const cleanName = cleanCapturedName(m[1]);
      if (cleanName) {
        found.push(`User's name is ${cleanName}`);
        break;
      }
    }
  }

  // Explicit remember requests (EN + ID)
  const remMatch = raw.match(/\b(?:remember\s+that|don['’]?t\s+forget(?:\s+that)?|ingat\s+(?:ya|bahwa)|tolong\s+ingat(?:\s+bahwa)?)\s+([^.!?\n]{4,120})/i);
  if (remMatch && remMatch[1]) {
    found.push(remMatch[1].trim());
  }

  // Major / study focus (EN + ID)
  const majorMatch = raw.match(/\b(?:i\s+(?:am|['’]?m)\s+studying|my\s+major\s+is|jurusan\s+(?:aku|saya|ku)\s+(?:adalah\s+)?|aku\s+kuliah(?:\s+di|\s+jurusan)?)\s+([^.!?\n]{3,70})/i);
  if (majorMatch && majorMatch[1]) {
    found.push(`User is studying ${majorMatch[1].trim()}`);
  }

  // Favorite (EN + ID)
  const favMatch = raw.match(/\bmy\s+favorite\s+([a-z\s]{2,24})\s+is\s+([^.!?\n]{2,60})/i);
  if (favMatch && favMatch[1] && favMatch[2]) {
    found.push(`User's favorite ${favMatch[1].trim()} is ${favMatch[2].trim()}`);
  }
  const idFavMatch = raw.match(/\b(?:favorit\s+(?:aku|saya|ku)|(?:aku|saya)\s+(?:paling\s+)?suka|hobi\s+(?:aku|saya|ku))\s+(?:itu\s+|adalah\s+)?([^.!?\n]{2,70})/i);
  if (idFavMatch && idFavMatch[1]) {
    const val = idFavMatch[1].trim();
    if (!/^(?:kamu|sama\s+kamu|alice|ruangan\s+ini|kamar\s+ini)\b/i.test(val)) {
      found.push(`User likes ${val}`);
    }
  }

  // Likes / hobbies (EN, guarded against "I love you" / "love this room")
  const enLikeMatch = raw.match(/\bi\s+(?:really\s+)?(?:like|love|enjoy)\s+([^.!?\n]{2,70})/i);
  if (enLikeMatch && enLikeMatch[1]) {
    const val = enLikeMatch[1].trim();
    if (!/^(?:you\b|ya\b|u\b|alice\b|this\s+room\b|your\b|it\s+here\b|hanging\s+out\s+with\s+you\b|talking\s+(?:to|with)\s+you\b)/i.test(val)) {
      found.push(`User likes ${val}`);
    }
  }

  // Work / role / projects / exams / deadlines (EN + ID)
  const workMatch = raw.match(/\b(?:i\s+work\s+as\s+(?:a|an)?|i(?:\s+am|['’]m)\s+(?:a|an)\s+(?=(?:student|engineer|developer|designer|teacher|doctor|nurse|writer|artist|researcher|analyst|manager|freelancer|intern|programmer))|aku\s+kerja\s+sebagai)\s*([^.!?\n]{3,65})/i);
  if (workMatch && workMatch[1]) {
    found.push(`User works as ${workMatch[1].trim()}`);
  }
  const projMatch = raw.match(/\b(?:i(?:\s+am|['’]m)\s+working\s+on|lagi\s+ngerjain|skripsi\s+(?:aku|saya|ku)\s+(?:tentang\s+)?)\s*([^.!?\n]{3,80})/i);
  if (projMatch && projMatch[1]) {
    found.push(`User is working on ${projMatch[1].trim()}`);
  }
  const idExamMatch = raw.match(/\b(?:aku|saya)\s+(?:ada|punya)\s+((?:ujian|deadline|sidang|presentasi|proyek|project|tugas\s+akhir)[^.!?\n]{0,60})/i);
  if (idExamMatch && idExamMatch[1]) {
    found.push(`User has ${idExamMatch[1].trim()}`);
  }

  // Location / hometown (EN + ID)
  const locMatch = raw.match(/\b(?:i\s+live\s+in|i['’]?m\s+from|aku\s+tinggal\s+di|asal\s+(?:aku|saya|ku)\s+dari)\s+([^.!?\n]{2,55})/i);
  if (locMatch && locMatch[1]) {
    found.push(`User is from ${locMatch[1].trim()}`);
  }

  // Pets / exams / deadlines (EN)
  const hasMatch = raw.match(/\bi\s+have\s+(?:a|an)\s+((?:cat|dog|pet|exam|test|deadline|interview|project)[^.!?\n]{0,60})/i);
  if (hasMatch && hasMatch[1]) {
    found.push(`User has a ${hasMatch[1].trim()}`);
  }

  return filterEnduringMemories(found);
}

export const MEMORY_TIERS = ['core', 'preference', 'situational'];
export const MEMORY_TIER_QUOTAS = Object.freeze({
  core: 16,
  preference: 24,
  situational: 40,
});
export const DEFAULT_MAX_MEMORIES =
  MEMORY_TIER_QUOTAS.core + MEMORY_TIER_QUOTAS.preference + MEMORY_TIER_QUOTAS.situational; // 80
export const PROMPT_MAX_MEMORIES = 24;
export const PROMPT_CORE_PINNED_CAP = 12;

const CORE_MEMORY_RE = /^(?:user(?:'s)?\s+name\s+is\b)|(?:\b(?:studying|major|jurusan|works?\s+as|kerja\s+sebagai|is\s+from|lives?\s+in|tinggal\s+di|hometown|pronouns?|birthday|pet\b|cat\b|dog\b|sibling|brother|sister|family)\b)/i;
const PREFERENCE_MEMORY_RE = /\b(?:likes?|loves?|enjoys?|favorite|favourite|hobi|hobby|hobbies|suka|favorit|prefers?|dislikes?|hates?|music|coffee|tea|matcha|game|anime|food|drink|playlist|jazz|lofi|lo-fi)\b/i;

export function inferMemoryTier(text) {
  const s = String(text || '').trim();
  if (!s) return 'situational';
  if (CORE_MEMORY_RE.test(s)) return 'core';
  if (PREFERENCE_MEMORY_RE.test(s)) return 'preference';
  return 'situational';
}

export function normalizeMemoryEntry(raw, idx = 0, now = Date.now()) {
  if (!raw) return null;
  const isObj = typeof raw === 'object';
  const text = sanitizeMemoryText(isObj ? raw.text : raw);
  if (!text) return null;
  const tier = (isObj && MEMORY_TIERS.includes(raw.tier)) ? raw.tier : inferMemoryTier(text);
  const entry = {
    id: String((isObj && raw.id) ? raw.id : `mem_${now}_${idx}`),
    text,
    createdAt: (isObj && raw.createdAt) ? raw.createdAt : new Date(now).toISOString(),
    tier,
    pinned: Boolean(isObj && raw.pinned),
  };
  if (isObj && raw.updatedAt) entry.updatedAt = raw.updatedAt;
  return entry;
}

export function countMemoriesByTier(list) {
  const counts = { core: 0, preference: 0, situational: 0, pinned: 0, total: 0 };
  if (!Array.isArray(list)) return counts;
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    if (!m) continue;
    const tier = MEMORY_TIERS.includes(m.tier) ? m.tier : inferMemoryTier(m.text || m);
    counts[tier] += 1;
    if (m.pinned) counts.pinned += 1;
    counts.total += 1;
  }
  return counts;
}

function memoryTimestampMs(entry, fallbackIdx = 0) {
  const ts = entry?.createdAt;
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallbackIdx;
}

function resolveTierQuotas(quotasOrCap) {
  if (quotasOrCap && typeof quotasOrCap === 'object') {
    return {
      core: Math.max(1, Number(quotasOrCap.core) || MEMORY_TIER_QUOTAS.core),
      preference: Math.max(1, Number(quotasOrCap.preference) || MEMORY_TIER_QUOTAS.preference),
      situational: Math.max(1, Number(quotasOrCap.situational) || MEMORY_TIER_QUOTAS.situational),
    };
  }
  return MEMORY_TIER_QUOTAS;
}

/**
 * Independent per-tier pin-protected eviction (Core 16 / Pref 24 / Note 40 = 80):
 * 1. Never auto-evict `pinned === true` or `tier === 'core'` items.
 * 2. Enforce `preference` (24) and `situational` (40) quotas strictly inside each tier:
 *    accumulating core/preference items NEVER evicts situational notes, and vice versa.
 */
export function pruneMemoriesByTier(list, quotas = MEMORY_TIER_QUOTAS) {
  const q = resolveTierQuotas(quotas);
  const out = Array.isArray(list)
    ? list.map((m, i) => normalizeMemoryEntry(m, i)).filter(Boolean)
    : [];

  for (const tier of ['preference', 'situational']) {
    const limit = q[tier];
    const indices = [];
    for (let i = 0; i < out.length; i++) {
      if (out[i].tier === tier) indices.push(i);
    }
    if (indices.length <= limit) continue;

    // Evict oldest unpinned entries strictly within this tier
    const evictable = indices
      .filter((i) => !out[i].pinned)
      .map((i) => ({ idx: i, ts: memoryTimestampMs(out[i], i) }))
      .sort((a, b) => (a.ts - b.ts) || (a.idx - b.idx));

    const toDropCount = Math.min(indices.length - limit, evictable.length);
    if (toDropCount <= 0) continue;
    const dropSet = new Set(evictable.slice(0, toDropCount).map((e) => e.idx));
    for (let i = out.length - 1; i >= 0; i--) {
      if (dropSet.has(i)) out.splice(i, 1);
    }
  }
  return out;
}

export function applyEnduringMemories(
  existingMemories,
  candidates,
  { maxMemories = MEMORY_TIER_QUOTAS, now = Date.now(), defaultTier = null, defaultPinned = false } = {},
) {
  const next = Array.isArray(existingMemories)
    ? existingMemories.map((m, i) => normalizeMemoryEntry(m, i, now)).filter(Boolean)
    : [];
  const rawList = Array.isArray(candidates) ? candidates : [candidates];
  const existingKeys = new Set(next.map((m) => normalizeMemoryKey(m.text)));
  const added = [];
  const updated = [];

  for (let i = 0; i < rawList.length; i++) {
    const rawItem = rawList[i];
    const isObj = rawItem && typeof rawItem === 'object';
    const rawText = isObj ? rawItem.text : rawItem;
    const filtered = filterEnduringMemories([rawText]);
    if (filtered.length === 0) continue;
    const clean = filtered[0];
    const key = normalizeMemoryKey(clean);
    if (!key) continue;

    const itemTier = (isObj && MEMORY_TIERS.includes(rawItem.tier))
      ? rawItem.tier
      : (MEMORY_TIERS.includes(defaultTier) ? defaultTier : inferMemoryTier(clean));
    const itemPinned = isObj && typeof rawItem.pinned === 'boolean'
      ? rawItem.pinned
      : Boolean(defaultPinned);

    // Update existing User's name entry in-place rather than duplicating
    if (/^user(?:'s)?\s+name\s+is\s+/i.test(clean)) {
      const idx = findNameMemoryIndex(next);
      if (idx >= 0) {
        const prevKey = normalizeMemoryKey(next[idx].text);
        if (prevKey === key) continue;
        existingKeys.delete(prevKey);
        next[idx] = {
          ...next[idx],
          text: clean,
          tier: 'core',
          updatedAt: now + i,
        };
        existingKeys.add(key);
        updated.push(next[idx]);
        continue;
      }
    }

    if (existingKeys.has(key)) continue;
    existingKeys.add(key);
    const entry = {
      id: `mem_${now}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      text: clean,
      createdAt: now + i,
      tier: itemTier,
      pinned: itemPinned,
    };
    next.push(entry);
    added.push(entry);
  }

  return { memories: pruneMemoriesByTier(next, maxMemories), added, updated };
}

export function buildResetScopePlan({ scope = 'current', targets = {} } = {}) {
  const cleanScope = scope === 'all' ? 'all' : 'current';
  const plan = {
    scope: cleanScope,
    chat: !!targets.chat,
    memories: !!targets.memories,
    mood: !!targets.mood,
    room: !!targets.room,
    assets: !!targets.assets,
  };
  plan.hasAnyTarget = plan.chat || plan.memories || plan.mood || plan.room || plan.assets;
  plan.isFullGlobalReset = cleanScope === 'all'
    && plan.chat && plan.memories && plan.mood && plan.room && plan.assets;
  return plan;
}

export function formatTimeAway(isoTimestamp, nowMs = Date.now()) {
  if (!isoTimestamp) return '';
  const thenMs = Date.parse(isoTimestamp);
  if (!Number.isFinite(thenMs)) return '';
  const diffMin = Math.floor((nowMs - thenMs) / 60000);
  if (diffMin < 5) return '';
  if (diffMin < 60) return `${diffMin} minutes ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hour${diffHr === 1 ? '' : 's'} ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
}

export function selectRelevantMemories(userText = '', limit = PROMPT_MAX_MEMORIES, memories = []) {
  if (!Array.isArray(memories) || memories.length === 0) return [];
  const cap = Math.max(1, Number(limit) || PROMPT_MAX_MEMORIES);
  const normalized = memories.map((m, i) => normalizeMemoryEntry(m, i)).filter(Boolean);
  if (normalized.length <= cap) return normalized;
  const qTokens = new Set(
    String(userText || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3)
  );
  const scored = normalized.map((m, idx) => {
    const text = String(m?.text || '');
    const words = text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    let score = 0;
    if (m.pinned) score += 6;
    if (m.tier === 'core') score += 4;
    else if (m.tier === 'preference') score += 1;
    if (/user(?:'s)?\s+name\s+is/i.test(text)) score += 3;
    for (const w of words) {
      if (qTokens.has(w)) score += 2;
    }
    score += (idx / Math.max(1, normalized.length)) * 0.5;
    return { m, score, idx };
  });
  scored.sort((a, b) => b.score - a.score || b.idx - a.idx);
  return scored.slice(0, cap).map((s) => s.m);
}

/**
 * Cloud / Full-mode prompt selection decoupled from 16/24/40 storage:
 * Caps injected memories at `<= 24` total with at most `<= 12` pinned/core items,
 * filling the remaining slots with the most relevant/recent preference + situational notes.
 */
export function selectPromptMemories(
  userText = '',
  { maxItems = PROMPT_MAX_MEMORIES, corePinnedCap = PROMPT_CORE_PINNED_CAP } = {},
  memories = [],
) {
  if (!Array.isArray(memories) || memories.length === 0) return [];
  const totalCap = Math.max(1, Math.min(Number(maxItems) || PROMPT_MAX_MEMORIES, PROMPT_MAX_MEMORIES));
  const prioCap = Math.max(0, Math.min(Number(corePinnedCap) ?? PROMPT_CORE_PINNED_CAP, totalCap));
  const normalized = memories.map((m, i) => normalizeMemoryEntry(m, i)).filter(Boolean);
  const qTokens = new Set(
    String(userText || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3)
  );

  const scoreItem = (m, idx) => {
    const text = String(m?.text || '');
    const words = text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    let score = 0;
    if (m.pinned) score += 6;
    if (/user(?:'s)?\s+name\s+is/i.test(text)) score += 5;
    for (const w of words) {
      if (qTokens.has(w)) score += 2;
    }
    const tsScore = (idx / Math.max(1, normalized.length)) * 0.5;
    return score + tsScore;
  };

  const priorityPool = [];
  const contextualPool = [];
  normalized.forEach((m, idx) => {
    const entry = { m, idx, ts: memoryTimestampMs(m, idx), score: scoreItem(m, idx) };
    if (m.pinned || m.tier === 'core') {
      priorityPool.push(entry);
    } else {
      if (m.tier === 'preference') entry.score += 0.6;
      contextualPool.push(entry);
    }
  });

  priorityPool.sort((a, b) => (b.score - a.score) || (b.ts - a.ts) || (b.idx - a.idx));
  contextualPool.sort((a, b) => (b.score - a.score) || (b.ts - a.ts) || (b.idx - a.idx));

  const chosenPriority = priorityPool.slice(0, prioCap);
  const remainingSlots = Math.max(0, totalCap - chosenPriority.length);
  const chosenContextual = contextualPool.slice(0, remainingSlots);
  return [...chosenPriority, ...chosenContextual].map((e) => e.m);
}

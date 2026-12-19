// =========================================================================
// PER-CHARACTER OUTFIT PROFILES, GREEN CHROMA AUTO-DETECTION & FILENAME MATCHING
// Zero-dependency leaf module (safely imported by aliceCatalog.js & UI modules)
// =========================================================================

export const MAX_CHARACTER_OUTFITS = 12;
export const DEFAULT_CUSTOM_OUTFIT_PROMPT = 'their natural signature outfit';

export const DEFAULT_ALICE_OUTFITS = [
  {
    id: 'red',
    short: 'Red Turtleneck',
    label: 'Red Turtleneck',
    name: 'Red Chunky Cable-Knit Turtleneck Sweater',
    prompt: 'a vibrant crimson-red chunky cable-knit turtleneck sweater',
    chromaKey: 'green',
    chromaLabel: 'Key: Green #00FF00',
    palette: ['#b5242f', '#7a121b'],
    primaryColor: '#b5242f',
    accentColor: '#7a121b',
    builtIn: true,
  },
  {
    id: 'cream',
    short: 'Cream Cardigan',
    label: 'Cream Cardigan',
    name: 'Cream Oversized Knit Cardigan over Pastel Pink Top',
    prompt: 'a soft oversized cream-colored knit cardigan worn open over a pastel pink ribbed top',
    chromaKey: 'green',
    chromaLabel: 'Key: Green #00FF00',
    palette: ['#efe6d5', '#f3becb'],
    primaryColor: '#efe6d5',
    accentColor: '#f3becb',
    builtIn: true,
  },
  {
    id: 'denim',
    short: 'Denim Jacket',
    label: 'Denim Jacket',
    name: 'Light Blue Denim Jacket over Pastel Pink Shirt',
    prompt: 'a casual light blue washed denim jacket worn open over a pastel pink shirt',
    chromaKey: 'green',
    chromaLabel: 'Key: Green #00FF00',
    palette: ['#6990b8', '#f3becb'],
    primaryColor: '#6990b8',
    accentColor: '#f3becb',
    builtIn: true,
  },
  {
    id: 'green',
    short: 'Green Sweater',
    label: 'Green Sweater',
    name: 'Forest Green Knit Sweater over White Collared Shirt',
    prompt: 'a cozy dark forest green knitted sweater layered neatly over a crisp white collared shirt',
    chromaKey: 'magenta',
    chromaLabel: 'Key: Magenta #FF00FF',
    palette: ['#285e40', '#f4f4f0'],
    primaryColor: '#285e40',
    accentColor: '#f4f4f0',
    builtIn: true,
  },
];

export const OUTFIT_META = Object.fromEntries(
  DEFAULT_ALICE_OUTFITS.map((o) => [o.id, { ...o, palette: [...o.palette] }])
);

const ALICE_BUILTIN_OUTFIT_IDS = new Set(DEFAULT_ALICE_OUTFITS.map((o) => o.id));

export const VALID_37_EXPRESSION_KEYS = [
  'warm', 'happy', 'cozy', 'thinking', 'excited',
  'serenity', 'joy', 'ecstasy',
  'acceptance', 'trust', 'admiration',
  'apprehension', 'fear', 'terror',
  'distraction', 'surprise', 'amazement',
  'pensiveness', 'sadness', 'grief',
  'boredom', 'disgust', 'loathing',
  'annoyance', 'anger', 'rage',
  'interest', 'anticipation', 'vigilance',
  'love', 'submission', 'awe', 'disappointment',
  'remorse', 'contempt', 'aggressiveness', 'optimism',
];

export function normalizeHexColor(hex, fallback = '#64748b') {
  const raw = String(hex || '').trim();
  const shortMatch = raw.match(/^#?([0-9a-f]{3})$/i);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].toLowerCase().split('');
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  const fullMatch = raw.match(/^#?([0-9a-f]{6})$/i);
  if (fullMatch) return `#${fullMatch[1].toLowerCase()}`;
  return fallback;
}

function hexToRgb(hex) {
  const norm = normalizeHexColor(hex, '#000000');
  return [
    parseInt(norm.slice(1, 3), 16),
    parseInt(norm.slice(3, 5), 16),
    parseInt(norm.slice(5, 7), 16),
  ];
}

export function detectGreenClothingHint({
  name = '',
  short = '',
  prompt = '',
  palette = [],
  isGreenOutfit = false,
} = {}) {
  if (isGreenOutfit === true) return true;
  const text = `${name} ${short} ${prompt}`
    .replace(/\b(?:green|emerald)\s+(?:eyes?|irises?|contacts?)\b/gi, ' ')
    .trim();
  if (/\b(green|emerald|olive|sage|mint|forest|jade|lime|chartreuse|moss|pine|matcha|seafoam|viridian|hijau|zaitun)\b/i.test(text)) {
    return true;
  }
  const colors = Array.isArray(palette) ? palette : [];
  for (const c of colors) {
    if (!c) continue;
    const [r, g, b] = hexToRgb(c);
    if (g >= 86 && (g - Math.max(r, b)) >= 22) return true;
  }
  return false;
}

export function createDefaultCustomOutfit(overrides = {}) {
  const primary = normalizeHexColor(overrides.primaryColor || overrides.palette?.[0], '#64748b');
  const accent = normalizeHexColor(overrides.accentColor || overrides.palette?.[1], '#e2e8f0');
  const short = String(overrides.short || overrides.label || overrides.name || 'Signature').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Signature';
  const name = String(overrides.name || (short === 'Signature' ? 'Signature Outfit' : short)).replace(/\s+/g, ' ').trim().slice(0, 64) || short;
  const prompt = String(overrides.prompt || DEFAULT_CUSTOM_OUTFIT_PROMPT).replace(/\s+/g, ' ').trim().slice(0, 300) || DEFAULT_CUSTOM_OUTFIT_PROMPT;
  const isMag = overrides.chromaKey === 'magenta'
    || (overrides.chromaKey !== 'green' && detectGreenClothingHint({ name, short, prompt, palette: [primary, accent], isGreenOutfit: overrides.isGreenOutfit }));
  const chromaKey = isMag ? 'magenta' : 'green';
  return {
    id: String(overrides.id || 'signature').trim() || 'signature',
    short,
    label: short,
    name,
    prompt,
    chromaKey,
    chromaLabel: chromaKey === 'magenta' ? 'Key: Magenta #FF00FF' : 'Key: Green #00FF00',
    palette: [primary, accent],
    primaryColor: primary,
    accentColor: accent,
    builtIn: false,
  };
}

export function createDefaultCustomOutfitsList(signatureOverrides = {}) {
  return [
    createDefaultCustomOutfit({
      id: 'signature',
      short: 'Signature',
      label: 'Signature',
      name: 'Signature Outfit',
      ...signatureOverrides,
    }),
    ...DEFAULT_ALICE_OUTFITS.map((o) => ({
      ...o,
      palette: [...o.palette],
      builtIn: false,
    })),
  ];
}

export function buildRecoveredOutfitEntry(outfitId = '', chromaHint = 'green') {
  const cleanId = String(outfitId || '').trim();
  if (!cleanId) return createDefaultCustomOutfit();
  if (OUTFIT_META[cleanId]) {
    return {
      ...OUTFIT_META[cleanId],
      palette: [...OUTFIT_META[cleanId].palette],
      builtIn: false,
    };
  }
  const title = cleanId
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ''))
    .join(' ')
    .slice(0, 28) || 'Custom Outfit';
  return normalizeOutfitEntry({
    id: cleanId,
    short: title,
    name: title,
    prompt: DEFAULT_CUSTOM_OUTFIT_PROMPT,
    chromaKey: chromaHint === 'magenta' ? 'magenta' : 'green',
    builtIn: false,
  }, 0, { autoDetectChroma: false });
}

export function createUniqueOutfitId(nameHint = '', existingIds = []) {
  const used = new Set(Array.isArray(existingIds) ? existingIds : []);
  let base = String(nameHint || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
  if (!base || ALICE_BUILTIN_OUTFIT_IDS.has(base)) base = base ? `outfit_${base}` : 'outfit';
  if (!used.has(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base}_${i}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}_${Date.now().toString(36)}`;
}

export function normalizeOutfitEntry(raw = {}, fallbackIdx = 0, { autoDetectChroma = false } = {}) {
  const id = String(raw?.id || `outfit_${fallbackIdx + 1}`)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32) || `outfit_${fallbackIdx + 1}`;
  const short = String(raw?.short || raw?.label || raw?.name || `Outfit ${fallbackIdx + 1}`)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 28) || `Outfit ${fallbackIdx + 1}`;
  const name = String(raw?.name || short).replace(/\s+/g, ' ').trim().slice(0, 64) || short;
  const prompt = String(raw?.prompt || DEFAULT_CUSTOM_OUTFIT_PROMPT)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300) || DEFAULT_CUSTOM_OUTFIT_PROMPT;
  const primary = normalizeHexColor(raw?.palette?.[0] || raw?.primaryColor, '#64748b');
  const accent = normalizeHexColor(raw?.palette?.[1] || raw?.accentColor, '#e2e8f0');
  const palette = [primary, accent];
  const explicitChroma = raw?.chromaKey === 'green' || raw?.chromaKey === 'magenta' ? raw.chromaKey : null;
  const shouldUseMagenta = explicitChroma === 'magenta'
    || ((autoDetectChroma || !explicitChroma) && detectGreenClothingHint({ name, short, prompt, palette, isGreenOutfit: raw?.isGreenOutfit }));
  const chromaKey = explicitChroma === 'green' && !autoDetectChroma
    ? 'green'
    : (shouldUseMagenta ? 'magenta' : 'green');
  return {
    id,
    short,
    label: short,
    name,
    prompt,
    chromaKey,
    chromaLabel: chromaKey === 'magenta' ? 'Key: Magenta #FF00FF' : 'Key: Green #00FF00',
    palette,
    primaryColor: primary,
    accentColor: accent,
    builtIn: Boolean(raw?.builtIn),
  };
}

export function resolveCharacterOutfits(profile = null) {
  const isAlice = !profile || profile.id === 'alice' || Boolean(profile.isDefault);
  const rawList = Array.isArray(profile?.outfits) ? profile.outfits : [];

  if (isAlice) {
    const builtIns = DEFAULT_ALICE_OUTFITS.map((o) => ({ ...o, palette: [...o.palette] }));
    const extras = [];
    const seen = new Set(ALICE_BUILTIN_OUTFIT_IDS);
    for (let i = 0; i < rawList.length && (builtIns.length + extras.length) < MAX_CHARACTER_OUTFITS; i++) {
      const entry = rawList[i];
      if (!entry || typeof entry !== 'object') continue;
      const norm = normalizeOutfitEntry({ ...entry, builtIn: false }, i);
      if (ALICE_BUILTIN_OUTFIT_IDS.has(norm.id) || seen.has(norm.id)) continue;
      seen.add(norm.id);
      extras.push(norm);
    }
    return [...builtIns, ...extras];
  }

  // Custom companion: all outfits are editable/deletable (builtIn: false)
  const customOutfits = [];
  const seen = new Set();
  for (let i = 0; i < rawList.length && customOutfits.length < MAX_CHARACTER_OUTFITS; i++) {
    const entry = rawList[i];
    if (!entry || typeof entry !== 'object') continue;
    const norm = normalizeOutfitEntry({ ...entry, builtIn: false }, i);
    if (seen.has(norm.id)) continue;
    seen.add(norm.id);
    customOutfits.push(norm);
  }

  if (profile?.customOutfitsInitialized) {
    return customOutfits.length > 0 ? customOutfits : [createDefaultCustomOutfit()];
  }

  if (customOutfits.length === 0) {
    return createDefaultCustomOutfitsList();
  }

  // Upgrade v2.10.0-beta single placeholder default_outfit to Signature + 4 editable classics
  if (
    customOutfits.length === 1
    && customOutfits[0].id === 'default_outfit'
    && customOutfits[0].prompt === DEFAULT_CUSTOM_OUTFIT_PROMPT
  ) {
    return createDefaultCustomOutfitsList();
  }

  return customOutfits;
}

export function resolveOutfitMeta(profile = null, outfitKey = '') {
  const list = resolveCharacterOutfits(profile);
  const cleanKey = String(outfitKey || '').trim();
  const found = list.find((o) => o.id === cleanKey);
  return found || list[0];
}

export function resolveValidOutfitKey(profile = null, outfitKey = '') {
  return resolveOutfitMeta(profile, outfitKey).id;
}

export function upsertCharacterOutfit(profile = null, draft = {}) {
  const isAlice = !profile || profile.id === 'alice' || Boolean(profile.isDefault);
  const current = resolveCharacterOutfits(profile);
  const existingIdx = draft?.id ? current.findIndex((o) => o.id === draft.id) : -1;
  if (existingIdx >= 0 && current[existingIdx].builtIn) {
    return { ok: false, reason: 'built_in_protected', outfits: current };
  }
  const existingIds = current.map((o) => o.id);
  const cleanDraftId = String(draft?.id || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const canUseDraftId = Boolean(
    cleanDraftId
    && !existingIds.includes(cleanDraftId)
    && (!isAlice || !ALICE_BUILTIN_OUTFIT_IDS.has(cleanDraftId))
  );
  const targetId = existingIdx >= 0
    ? current[existingIdx].id
    : (canUseDraftId ? cleanDraftId : createUniqueOutfitId(draft?.short || draft?.name || 'Outfit', existingIds));

  const autoDetectChroma = draft?.chromaKey === 'auto' || (!draft?.explicitChromaKey && !draft?.chromaKey);
  const normalized = normalizeOutfitEntry({
    ...draft,
    id: targetId,
    short: draft?.short || draft?.label || draft?.name,
    name: draft?.name || draft?.short || draft?.label,
    builtIn: false,
  }, current.length, { autoDetectChroma });

  let nextList;
  if (existingIdx >= 0) {
    nextList = current.map((o, idx) => (idx === existingIdx ? normalized : o));
  } else {
    if (current.length >= MAX_CHARACTER_OUTFITS) {
      return { ok: false, reason: 'max_outfits_reached', outfits: current };
    }
    nextList = [...current, normalized];
  }
  return { ok: true, outfit: normalized, outfits: nextList };
}

export function deleteCharacterOutfit(profile = null, outfitId = '') {
  const current = resolveCharacterOutfits(profile);
  const idx = current.findIndex((o) => o.id === outfitId);
  if (idx < 0) return { ok: false, reason: 'not_found', outfits: current };
  if (current[idx].builtIn) return { ok: false, reason: 'built_in_protected', outfits: current };
  if (current.length <= 1) return { ok: false, reason: 'last_outfit_protected', outfits: current };
  const remaining = current.filter((o) => o.id !== outfitId);
  return { ok: true, nextOutfitId: remaining[0].id, outfits: remaining };
}

export function shouldRunFirstUploadVisionDescribe(profile = null) {
  if (!profile || profile.id === 'alice' || profile.isDefault) return false;
  const hasAppearance = Boolean(String(profile.appearancePrompt || '').trim());
  const outfits = resolveCharacterOutfits(profile);
  const first = outfits[0];
  const isDefaultPlaceholderOutfit = Boolean(
    first
    && (first.id === 'signature' || first.id === 'default_outfit')
    && first.prompt === DEFAULT_CUSTOM_OUTFIT_PROMPT
  );
  return !hasAppearance || isDefaultPlaceholderOutfit;
}

export function applyVisionDescribeToProfile(profile = null, vision = null) {
  if (!profile || profile.id === 'alice' || !vision || typeof vision !== 'object') return profile;
  const curAppearance = String(profile.appearancePrompt || '').trim();
  const nextAppearance = curAppearance || String(vision.appearancePrompt || '').replace(/\s+/g, ' ').trim().slice(0, 420);

  const curOutfits = resolveCharacterOutfits(profile);
  let nextOutfits = curOutfits;
  const firstOutfit = curOutfits[0];
  const canUpdateFirstOutfit = firstOutfit && firstOutfit.prompt === DEFAULT_CUSTOM_OUTFIT_PROMPT;
  if (canUpdateFirstOutfit && (vision.outfitPrompt || vision.outfitName)) {
    const primaryHex = normalizeHexColor(vision.primaryHex || vision.palette?.[0], firstOutfit.primaryColor);
    const accentHex = normalizeHexColor(vision.accentHex || vision.palette?.[1], firstOutfit.accentColor);
    const updatedFirst = createDefaultCustomOutfit({
      id: firstOutfit.id,
      short: vision.outfitName || 'Signature Outfit',
      name: vision.outfitName || 'Signature Outfit',
      prompt: vision.outfitPrompt || DEFAULT_CUSTOM_OUTFIT_PROMPT,
      primaryColor: primaryHex,
      accentColor: accentHex,
      isGreenOutfit: Boolean(vision.isGreenOutfit),
    });
    nextOutfits = [updatedFirst, ...curOutfits.slice(1)];
  }
  return {
    ...profile,
    appearancePrompt: nextAppearance,
    outfits: nextOutfits,
  };
}

const PORTRAIT_FILENAME_ALIASES = {
  annoyed: 'annoyance',
  irritated: 'annoyance',
  angry: 'anger',
  mad: 'anger',
  furious: 'rage',
  enraged: 'rage',
  sad: 'sadness',
  downcast: 'sadness',
  cry: 'grief',
  crying: 'grief',
  sobbing: 'grief',
  tearful: 'grief',
  scared: 'fear',
  afraid: 'fear',
  anxious: 'apprehension',
  worried: 'apprehension',
  terrified: 'terror',
  shocked: 'amazement',
  amazed: 'amazement',
  surprised: 'surprise',
  distracted: 'distraction',
  daydream: 'distraction',
  bored: 'boredom',
  disgusted: 'disgust',
  loathing: 'loathing',
  pensive: 'pensiveness',
  thoughtful: 'pensiveness',
  calm: 'serenity',
  serene: 'serenity',
  peaceful: 'serenity',
  joyful: 'joy',
  elated: 'ecstasy',
  accepting: 'acceptance',
  trusting: 'trust',
  admiring: 'admiration',
  curious: 'interest',
  interested: 'interest',
  eager: 'anticipation',
  alert: 'vigilance',
  vigilant: 'vigilance',
  think: 'thinking',
  smile: 'warm',
  gentle: 'warm',
  peace: 'happy',
  cheerful: 'happy',
  coffee: 'cozy',
  mug: 'cozy',
  wave: 'excited',
  grin: 'excited',
  loving: 'love',
  heart: 'love',
  shy: 'submission',
  submissive: 'submission',
  awe: 'awe',
  awestruck: 'awe',
  disappointed: 'disappointment',
  remorseful: 'remorse',
  sorry: 'remorse',
  smirk: 'contempt',
  contemptuous: 'contempt',
  aggressive: 'aggressiveness',
  determined: 'aggressiveness',
  optimistic: 'optimism',
  hopeful: 'optimism',
};

export function matchPortraitFilenameToKey(filename = '', validKeys = VALID_37_EXPRESSION_KEYS) {
  const leaf = String(filename || '').split(/[\\/]/).pop() || '';
  const stem = leaf.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!stem) return null;
  const keySet = new Set(validKeys);
  if (keySet.has(stem)) return stem;

  const tokens = stem.split('_').filter(Boolean);
  for (let i = tokens.length - 1; i >= 0; i--) {
    if (keySet.has(tokens[i])) return tokens[i];
  }
  for (let i = tokens.length - 1; i >= 0; i--) {
    const mapped = PORTRAIT_FILENAME_ALIASES[tokens[i]];
    if (mapped && keySet.has(mapped)) return mapped;
  }
  return null;
}

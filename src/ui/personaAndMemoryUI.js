import {
  DEFAULT_ALICE_BIO_CARD,
  EMPTY_BIO_CARD,
  PERSONALITY_ARCHETYPES,
  TRAIT_SLIDER_KEYS,
  normalizeTraitSliders,
  detectArchetypeFromSliders,
} from '../character/aliceCatalog.js';
import {
  state,
  MEMORY_TIER_QUOTAS,
  countMemoriesByTier,
  getActiveCharacterProfile,
  removeMemoryById,
  toggleMemoryPinById,
  setMemoryTierById,
  updateActiveCharacterBioCard,
  updateActiveCharacterTraitSliders,
} from '../character/statePersistence.js';
import { audioEngine } from '../audio/voiceAndLofiAudio.js';
import { showToast } from './toastAndOverlaysUI.js';

// =========================================================================
// PERSONA BIO CARD, 4 PERSONALITY TRAIT SLIDERS & 3-TIER PIN MEMORY UI
// =========================================================================

const TIER_CYCLE = ['core', 'preference', 'situational'];
const TIER_META = {
  core: { label: 'Core', cls: 'mem-tier-core', title: 'Core fact — protected from auto-eviction (tap to change tier)' },
  preference: { label: 'Pref', cls: 'mem-tier-preference', title: 'Preference — evicted only within Preference quota (tap to change tier)' },
  situational: { label: 'Note', cls: 'mem-tier-situational', title: 'Situational note — evicted only within Note quota (tap to change tier)' },
};

const SLIDER_DOM_IDS = {
  warmth: { input: 'trait-slider-warmth', val: 'val-trait-warmth' },
  energy: { input: 'trait-slider-energy', val: 'val-trait-energy' },
  calmness: { input: 'trait-slider-calmness', val: 'val-trait-calmness' },
  sensitivity: { input: 'trait-slider-sensitivity', val: 'val-trait-sensitivity' },
};

export function renderBioCardUI() {
  const prof = getActiveCharacterProfile();
  const bio = prof?.bioCard || {};
  const isAlice = prof?.id === 'alice';

  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (el && document.activeElement !== el) el.value = v || '';
  };
  setVal('bio-backstory-input', bio.backstory);
  setVal('bio-studies-input', bio.studies_or_work);
  setVal('bio-quirks-input', bio.quirks_and_hobbies);
  setVal('bio-arc-input', bio.current_life_arc);

  const summaryEl = document.getElementById('bio-card-summary');
  if (summaryEl) {
    const filled = [bio.backstory, bio.studies_or_work, bio.quirks_and_hobbies, bio.current_life_arc]
      .filter((s) => String(s || '').trim().length > 0).length;
    summaryEl.textContent = filled > 0
      ? `${prof?.name || 'Companion'} · ${filled}/4 bio fields active`
      : `${prof?.name || 'Companion'} · Optional backstory, quirks & life arc`;
  }

  const resetBtn = document.getElementById('btn-reset-bio-card');
  if (resetBtn) {
    resetBtn.textContent = isAlice ? '↺ Canon Defaults' : 'Clear';
  }
}

export function renderTraitSlidersUI() {
  const prof = getActiveCharacterProfile();
  const archId = prof?.archetype || 'cozy_study_buddy';
  const sliders = normalizeTraitSliders(prof?.traitSliders, archId);
  const detected = detectArchetypeFromSliders(sliders);
  const presetDefaults = PERSONALITY_ARCHETYPES[detected]?.traitSliders
    || PERSONALITY_ARCHETYPES.cozy_study_buddy.traitSliders;

  for (const key of TRAIT_SLIDER_KEYS) {
    const ids = SLIDER_DOM_IDS[key];
    const inp = document.getElementById(ids.input);
    const valEl = document.getElementById(ids.val);
    if (inp) {
      inp.value = String(sliders[key]);
      inp.dataset.default = String(presetDefaults[key] ?? 50);
    }
    if (valEl) valEl.textContent = `${sliders[key]}%`;
  }

  const customBadge = document.getElementById('mood-archetype-custom-badge');
  if (customBadge) {
    customBadge.classList.toggle('hidden', detected !== 'custom');
  }

  document.querySelectorAll('.archetype-btn').forEach((btn) => {
    const isAct = detected !== 'custom' && btn.dataset.archetype === detected;
    btn.classList.toggle('active', isAct);
    btn.classList.toggle('text-amber-100/75', !isAct);
    btn.setAttribute('aria-pressed', String(isAct));
  });
}

export function renderTieredMemoryList(onChanged = null) {
  const tierCountsEl = document.getElementById('memory-tier-counts');
  if (tierCountsEl) {
    const c = countMemoriesByTier(state.memories);
    tierCountsEl.textContent = `Core ${c.core}/${MEMORY_TIER_QUOTAS.core} · Pref ${c.preference}/${MEMORY_TIER_QUOTAS.preference} · Note ${c.situational}/${MEMORY_TIER_QUOTAS.situational}`;
  }
  const listEl = document.getElementById('memory-list');
  if (!listEl) return;
  const charName = getActiveCharacterProfile()?.name || 'Alice';
  listEl.innerHTML = '';

  if (state.memories.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'p-3 rounded-2xl border border-white/10 bg-white/[0.03] text-amber-100/60 text-center leading-relaxed';
    empty.textContent = `No saved memories yet. Chat with ${charName} about your name, studies, or favorites—or add one above!`;
    listEl.appendChild(empty);
    return;
  }

  // Sort pinned first, then core, then newest first
  const sorted = [...state.memories].sort((a, b) => {
    if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
    const rank = (t) => (t === 'core' ? 2 : (t === 'preference' ? 1 : 0));
    if (rank(b.tier) !== rank(a.tier)) return rank(b.tier) - rank(a.tier);
    return (b.createdAt || 0) - (a.createdAt || 0);
  });

  sorted.forEach((mem) => {
    const tier = TIER_META[mem.tier] ? mem.tier : 'situational';
    const meta = TIER_META[tier];
    const isPinned = Boolean(mem.pinned);

    const row = document.createElement('div');
    row.className = `p-2.5 rounded-2xl border flex items-start justify-between gap-2 ${
      isPinned
        ? 'border-emerald-400/40 bg-emerald-500/10'
        : 'border-white/10 bg-white/[0.05]'
    }`;

    const bodyCol = document.createElement('div');
    bodyCol.className = 'flex-1 min-w-0 space-y-1';

    const textEl = document.createElement('div');
    textEl.className = 'text-xs text-amber-50/95 leading-snug break-words';
    textEl.textContent = mem.text;

    const metaRow = document.createElement('div');
    metaRow.className = 'flex items-center gap-1.5';

    const tierBtn = document.createElement('button');
    tierBtn.type = 'button';
    tierBtn.className = `tap-btn mem-tier-badge ${meta.cls}`;
    tierBtn.title = meta.title;
    tierBtn.textContent = meta.label;
    tierBtn.addEventListener('click', () => {
      const nextTier = TIER_CYCLE[(TIER_CYCLE.indexOf(tier) + 1) % TIER_CYCLE.length];
      setMemoryTierById(mem.id, nextTier);
      audioEngine.playClick(680);
      if (typeof onChanged === 'function') onChanged();
    });

    metaRow.appendChild(tierBtn);
    if (isPinned) {
      const pinNote = document.createElement('span');
      pinNote.className = 'text-xs text-emerald-200';
      pinNote.textContent = 'Pinned';
      metaRow.appendChild(pinNote);
    }

    bodyCol.appendChild(textEl);
    bodyCol.appendChild(metaRow);

    const actions = document.createElement('div');
    actions.className = 'flex items-center gap-1 shrink-0';

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.setAttribute('aria-label', `${isPinned ? 'Unpin' : 'Pin'} memory: ${mem.text}`);
    pinBtn.setAttribute('aria-pressed', String(isPinned));
    pinBtn.title = isPinned ? 'Unpin memory' : 'Pin memory (never auto-evicted)';
    pinBtn.className = `tap-btn mem-pin-btn ${isPinned ? 'is-pinned' : ''}`;
    pinBtn.textContent = '📌';
    pinBtn.addEventListener('click', () => {
      const nowPinned = toggleMemoryPinById(mem.id);
      audioEngine.playClick(nowPinned ? 780 : 560);
      showToast(nowPinned ? '📌 Pinned memory (protected)' : 'Unpinned memory');
      if (typeof onChanged === 'function') onChanged();
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.setAttribute('aria-label', `Forget memory: ${mem.text}`);
    delBtn.className = 'tap-btn shrink-0 w-6 h-6 rounded-full bg-white/10 hover:bg-rose-500/35 text-xs text-amber-100/80 flex items-center justify-center';
    delBtn.textContent = '✕';
    delBtn.addEventListener('click', () => {
      removeMemoryById(mem.id);
      audioEngine.playClick(540);
      showToast('Forgot memory');
      if (typeof onChanged === 'function') onChanged();
    });

    actions.appendChild(pinBtn);
    actions.appendChild(delBtn);
    row.appendChild(bodyCol);
    row.appendChild(actions);
    listEl.appendChild(row);
  });
}

let personaBindingsAttached = false;

export function bindPersonaAndMemoryEvents({ onMoodChanged = null } = {}) {
  if (personaBindingsAttached || typeof document === 'undefined') return;
  personaBindingsAttached = true;

  // Collapsible Bio Card section in Character Studio
  document.getElementById('btn-toggle-bio-card')?.addEventListener('click', (e) => {
    const panel = document.getElementById('bio-card-panel');
    const chev = document.getElementById('bio-card-chevron');
    if (!panel) return;
    const willOpen = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !willOpen);
    e.currentTarget.setAttribute('aria-expanded', String(willOpen));
    if (chev) chev.textContent = willOpen ? '▴' : '▾';
    if (willOpen) renderBioCardUI();
    audioEngine.playClick(660);
  });

  document.getElementById('btn-save-bio-card')?.addEventListener('click', () => {
    updateActiveCharacterBioCard({
      backstory: document.getElementById('bio-backstory-input')?.value || '',
      studies_or_work: document.getElementById('bio-studies-input')?.value || '',
      quirks_and_hobbies: document.getElementById('bio-quirks-input')?.value || '',
      current_life_arc: document.getElementById('bio-arc-input')?.value || '',
    });
    renderBioCardUI();
    audioEngine.playChime();
    const charName = getActiveCharacterProfile()?.name || 'Companion';
    showToast(`📖 Saved ${charName}'s Bio Card`);
  });

  document.getElementById('btn-reset-bio-card')?.addEventListener('click', () => {
    const prof = getActiveCharacterProfile();
    const nextBio = prof?.id === 'alice' ? { ...DEFAULT_ALICE_BIO_CARD } : { ...EMPTY_BIO_CARD };
    updateActiveCharacterBioCard(nextBio);
    renderBioCardUI();
    audioEngine.playClick(600);
    showToast(prof?.id === 'alice' ? '↺ Restored Alice canon Bio Card' : 'Cleared companion Bio Card');
  });

  // 4 Personality Trait Sliders (live baseline + decay sync)
  for (const key of TRAIT_SLIDER_KEYS) {
    const ids = SLIDER_DOM_IDS[key];
    const inp = document.getElementById(ids.input);
    if (!inp) continue;
    const onSlide = () => {
      const val = Number(inp.value);
      const valEl = document.getElementById(ids.val);
      if (valEl) valEl.textContent = `${Math.round(val)}%`;
      updateActiveCharacterTraitSliders({ [key]: val });
      renderTraitSlidersUI();
      if (typeof onMoodChanged === 'function') onMoodChanged();
    };
    inp.addEventListener('input', onSlide);
    inp.addEventListener('change', onSlide);
  }
}

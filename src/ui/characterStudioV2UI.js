// ============================================================================
// Character Studio v2: Dynamic Per-Companion Outfit Picker & CRUD,
// Multi-File Pose Pack Upload & Starter Prompt Kit Export UI
// (Strictly acyclic leaf UI module — zero import of eventBindings/modals/faceUI)
// ============================================================================
import {
  resolveCharacterOutfits,
  resolveOutfitMeta,
  detectGreenClothingHint,
} from '../character/aliceCatalog.js';
import {
  state,
  getActiveCharacterProfile,
  upsertActiveCharacterOutfit,
  deleteActiveCharacterOutfit,
  saveSessionState,
} from '../character/statePersistence.js';
import {
  importManualPosePackFiles,
} from '../character/portraitController.js';
import {
  buildStarterPromptKitZip,
} from '../character/portraitPackBridge.js';
import {
  bytesToBase64,
} from '../character/portraitPackZip.js';
import { audioEngine } from '../audio/voiceAndLofiAudio.js';
import { showToast } from './toastAndOverlaysUI.js';

let _outfitEditorMode = 'add';
let _editingOutfitId = '';
let _boundStudioV2 = false;
let _onSelectOutfitCb = null;

function syncEditorChromaPreview() {
  const nameInp = document.getElementById('outfit-name-input');
  const promptInp = document.getElementById('outfit-prompt-input');
  const chromaSel = document.getElementById('outfit-chroma-select');
  const primaryInp = document.getElementById('outfit-primary-color');
  const accentInp = document.getElementById('outfit-accent-color');
  const chromaBadge = document.getElementById('chroma-key-badge');
  if (!chromaSel) return;
  const val = chromaSel.value;
  if (val === 'magenta') {
    if (chromaBadge) chromaBadge.textContent = 'Key: Magenta #FF00FF';
    return;
  }
  if (val === 'green') {
    if (chromaBadge) chromaBadge.textContent = 'Key: Green #00FF00';
    return;
  }
  const greenHit = detectGreenClothingHint({
    name: nameInp?.value || '',
    short: nameInp?.value || '',
    prompt: promptInp?.value || '',
    palette: [primaryInp?.value || '#64748b', accentInp?.value || '#e2e8f0'],
  });
  if (chromaBadge) {
    chromaBadge.textContent = greenHit ? 'Key: Magenta #FF00FF (Auto)' : 'Key: Green #00FF00 (Auto)';
  }
}

export function closeOutfitCrudEditor() {
  const editor = document.getElementById('outfit-crud-editor');
  if (editor) editor.classList.add('hidden');
  _editingOutfitId = '';
  const active = resolveOutfitMeta(getActiveCharacterProfile(), state.outfit);
  const chromaBadge = document.getElementById('chroma-key-badge');
  if (chromaBadge && active) chromaBadge.textContent = active.chromaLabel;
}

export function openOutfitCrudEditor(mode = 'add') {
  const editor = document.getElementById('outfit-crud-editor');
  if (!editor) return;
  const prof = getActiveCharacterProfile();
  const outfits = resolveCharacterOutfits(prof);
  const active = resolveOutfitMeta(prof, state.outfit);

  if (mode === 'edit' && active?.builtIn) {
    showToast('🔒 Alice built-in outfits are locked — tap ➕ Add for a custom outfit');
    return;
  }

  _outfitEditorMode = mode === 'edit' ? 'edit' : 'add';
  _editingOutfitId = _outfitEditorMode === 'edit' ? active.id : '';

  const titleEl = document.getElementById('outfit-editor-title');
  const nameInp = document.getElementById('outfit-name-input');
  const promptInp = document.getElementById('outfit-prompt-input');
  const chromaSel = document.getElementById('outfit-chroma-select');
  const primaryInp = document.getElementById('outfit-primary-color');
  const accentInp = document.getElementById('outfit-accent-color');
  const delBtn = document.getElementById('btn-delete-outfit');

  if (_outfitEditorMode === 'edit') {
    if (titleEl) titleEl.textContent = `Edit "${active.short}"`;
    if (nameInp) nameInp.value = active.short || '';
    if (promptInp) promptInp.value = active.prompt || '';
    if (chromaSel) chromaSel.value = active.chromaKey === 'magenta' ? 'magenta' : 'auto';
    if (primaryInp) primaryInp.value = active.primaryColor || '#64748b';
    if (accentInp) accentInp.value = active.accentColor || '#e2e8f0';
    if (delBtn) delBtn.classList.toggle('hidden', outfits.length <= 1 || Boolean(active.builtIn));
  } else {
    if (titleEl) titleEl.textContent = 'Add Custom Outfit';
    if (nameInp) nameInp.value = '';
    if (promptInp) promptInp.value = '';
    if (chromaSel) chromaSel.value = 'auto';
    if (primaryInp) primaryInp.value = '#64748b';
    if (accentInp) accentInp.value = '#e2e8f0';
    if (delBtn) delBtn.classList.add('hidden');
  }

  editor.classList.remove('hidden');
  syncEditorChromaPreview();
  nameInp?.focus();
}

export function renderOutfitPickerUI(activeKey = state.outfit) {
  const prof = getActiveCharacterProfile();
  const outfits = resolveCharacterOutfits(prof);
  const resolved = resolveOutfitMeta(prof, activeKey);
  const currentId = resolved?.id || outfits[0]?.id || 'red';

  const chromaBadge = document.getElementById('chroma-key-badge');
  if (chromaBadge && resolved) {
    chromaBadge.textContent = resolved.chromaLabel;
  }

  const editBtn = document.getElementById('btn-edit-outfit');
  if (editBtn) {
    const canEdit = Boolean(resolved && !resolved.builtIn);
    editBtn.disabled = !canEdit;
    editBtn.style.opacity = canEdit ? '1' : '0.45';
    editBtn.title = canEdit ? `Edit ${resolved.short}` : 'Built-in Alice outfits are protected (tap ➕ Add to customize)';
  }

  const grid = document.getElementById('outfit-picker-grid');
  if (grid) {
    grid.innerHTML = '';
    outfits.forEach((outfit) => {
      const active = outfit.id === currentId;
      const [c1, c2] = outfit.palette || [outfit.primaryColor || '#64748b', outfit.accentColor || '#e2e8f0'];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.outfit = outfit.id;
      btn.setAttribute('aria-pressed', String(active));
      btn.className = `outfit-btn tap-btn px-3 py-2.5 rounded-xl border border-white/12 flex items-center gap-2 text-left text-xs font-medium${
        active ? ' active' : ' text-amber-100/80'
      }`;

      const swatch = document.createElement('span');
      swatch.className = 'w-4 h-4 rounded-full shrink-0 border border-white/40';
      swatch.setAttribute('aria-hidden', 'true');
      swatch.style.background = `linear-gradient(135deg, ${c1} 55%, ${c2} 55%)`;

      const labelSpan = document.createElement('span');
      labelSpan.className = 'truncate flex-1';
      labelSpan.textContent = outfit.short || outfit.name;

      btn.appendChild(swatch);
      btn.appendChild(labelSpan);

      if (outfit.chromaKey === 'magenta') {
        const badge = document.createElement('span');
        badge.className = 'shrink-0 px-1.5 py-0.5 rounded border text-xs font-semibold';
        badge.style.cssText = 'background:rgba(217,70,239,0.22);border-color:rgba(240,171,252,0.45);color:#fae8ff;';
        badge.title = 'Magenta #FF00FF chroma key';
        badge.textContent = 'M';
        btn.appendChild(badge);
      }

      grid.appendChild(btn);
    });
  }

  const selfieBar = document.getElementById('selfie-outfit-bar');
  if (selfieBar) {
    selfieBar.innerHTML = '';
    outfits.forEach((outfit) => {
      const active = outfit.id === currentId;
      const [c1, c2] = outfit.palette || [outfit.primaryColor || '#64748b', outfit.accentColor || '#e2e8f0'];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.selfieOutfit = outfit.id;
      btn.setAttribute('aria-label', `${outfit.short} outfit`);
      btn.setAttribute('aria-pressed', String(active));
      btn.title = `${outfit.short} (${outfit.chromaLabel})`;
      btn.className = `tap-btn w-6 h-6 rounded-full border-2 ${
        active ? 'border-white scale-110' : 'border-white/35'
      }`;
      btn.style.background = `linear-gradient(135deg, ${c1} 55%, ${c2} 55%)`;
      selfieBar.appendChild(btn);
    });
  }
}

export function bindCharacterStudioV2Events({
  onSelectOutfit,
  triggerDataUrlDownload,
  copyTextWithFallback,
} = {}) {
  if (typeof onSelectOutfit === 'function') _onSelectOutfitCb = onSelectOutfit;
  if (_boundStudioV2) {
    renderOutfitPickerUI(state.outfit);
    return;
  }
  _boundStudioV2 = true;

  // Event delegation for dynamic #outfit-picker-grid & #selfie-outfit-bar
  document.getElementById('outfit-picker-grid')?.addEventListener('click', (e) => {
    const btn = e.target?.closest?.('.outfit-btn[data-outfit]');
    if (!btn) return;
    _onSelectOutfitCb?.(btn.dataset.outfit);
  });

  document.getElementById('selfie-outfit-bar')?.addEventListener('click', (e) => {
    const btn = e.target?.closest?.('[data-selfie-outfit]');
    if (!btn) return;
    _onSelectOutfitCb?.(btn.dataset.selfieOutfit);
  });

  document.getElementById('btn-add-outfit')?.addEventListener('click', () => {
    audioEngine.playClick(740);
    openOutfitCrudEditor('add');
  });

  document.getElementById('btn-edit-outfit')?.addEventListener('click', () => {
    audioEngine.playClick(720);
    openOutfitCrudEditor('edit');
  });

  document.getElementById('btn-cancel-outfit-edit')?.addEventListener('click', () => {
    audioEngine.playClick(620);
    closeOutfitCrudEditor();
  });

  ['outfit-name-input', 'outfit-prompt-input', 'outfit-chroma-select', 'outfit-primary-color', 'outfit-accent-color']
    .forEach((id) => {
      document.getElementById(id)?.addEventListener('input', syncEditorChromaPreview);
      document.getElementById(id)?.addEventListener('change', syncEditorChromaPreview);
    });

  document.getElementById('btn-save-outfit')?.addEventListener('click', () => {
    const nameInp = document.getElementById('outfit-name-input');
    const promptInp = document.getElementById('outfit-prompt-input');
    const chromaSel = document.getElementById('outfit-chroma-select');
    const primaryInp = document.getElementById('outfit-primary-color');
    const accentInp = document.getElementById('outfit-accent-color');

    const short = (nameInp?.value || '').trim();
    const prompt = (promptInp?.value || '').trim();
    if (!short && !prompt) {
      showToast('⚠️ Enter an outfit name or clothing description first');
      return;
    }

    const chromaVal = chromaSel?.value || 'auto';
    const res = upsertActiveCharacterOutfit({
      id: _outfitEditorMode === 'edit' ? _editingOutfitId : '',
      short: short || 'Custom Outfit',
      name: short || 'Custom Outfit',
      prompt: prompt || short,
      chromaKey: chromaVal,
      explicitChromaKey: chromaVal === 'green' || chromaVal === 'magenta',
      primaryColor: primaryInp?.value || '#64748b',
      accentColor: accentInp?.value || '#e2e8f0',
    });

    if (!res.ok) {
      const msg = res.reason === 'built_in_protected'
        ? '🔒 Built-in outfits cannot be overwritten'
        : res.reason === 'max_outfits_reached'
          ? '⚠️ Maximum 12 outfits reached for this companion'
          : '⚠️ Could not save outfit';
      showToast(msg);
      return;
    }

    closeOutfitCrudEditor();
    audioEngine.playChime();
    _onSelectOutfitCb?.(res.outfit.id);
    showToast(`👗 Saved "${res.outfit.short}" (${res.outfit.chromaLabel})`);
  });

  document.getElementById('btn-delete-outfit')?.addEventListener('click', () => {
    const targetId = _editingOutfitId || state.outfit;
    const res = deleteActiveCharacterOutfit(targetId);
    if (!res.ok) {
      const msg = res.reason === 'last_outfit_protected'
        ? '⚠️ Keep at least 1 outfit per companion'
        : res.reason === 'built_in_protected'
          ? '🔒 Alice built-in outfits are protected'
          : '⚠️ Could not delete outfit';
      showToast(msg);
      return;
    }
    closeOutfitCrudEditor();
    audioEngine.playClick(560);
    _onSelectOutfitCb?.(res.nextOutfitId || state.outfit);
    saveSessionState();
    showToast('🗑️ Deleted custom outfit');
  });

  // Multi-File Expression Pose Pack Upload
  const uploadPoseBtn = document.getElementById('btn-upload-pose-pack');
  const poseInput = document.getElementById('pose-pack-file-input');
  uploadPoseBtn?.addEventListener('click', () => {
    audioEngine.playClick(740);
    poseInput?.click();
  });

  poseInput?.addEventListener('change', async (e) => {
    const files = Array.from(e.target?.files || []);
    if (files.length === 0) return;
    if (e.target) e.target.value = '';
    const prevText = uploadPoseBtn?.innerHTML;
    if (uploadPoseBtn) uploadPoseBtn.disabled = true;
    showToast(`⬆️ Processing ${files.length} pose image(s)...`);
    try {
      const res = await importManualPosePackFiles(files, { outfitKey: state.outfit });
      audioEngine.playChime();
      const unmNote = res.unmatchedCount > 0 ? ` (${res.unmatchedCount} unmatched)` : '';
      showToast(`✅ Imported ${res.matchedCount} pose(s) for ${resolveOutfitMeta(getActiveCharacterProfile(), res.outfitKey).short}${unmNote}`);
    } catch (_) {
      showToast('⚠️ Could not import those pose images');
    } finally {
      if (uploadPoseBtn) {
        uploadPoseBtn.disabled = false;
        if (prevText) uploadPoseBtn.innerHTML = prevText;
      }
    }
  });

  // Starter Prompt Kit (.zip + clipboard summary) Export
  const promptKitBtn = document.getElementById('btn-export-prompt-kit');
  promptKitBtn?.addEventListener('click', async () => {
    if (promptKitBtn.disabled) return;
    const prevHtml = promptKitBtn.innerHTML;
    promptKitBtn.disabled = true;
    promptKitBtn.textContent = '⏳ Exporting...';
    try {
      audioEngine.playClick(740);
      const kit = await buildStarterPromptKitZip();
      const b64 = bytesToBase64(kit.zipBytes);
      let savedNative = false;
      if (window.AndroidBridge && typeof window.AndroidBridge.saveZipToDownloads === 'function') {
        savedNative = Boolean(window.AndroidBridge.saveZipToDownloads(b64, kit.filename));
      }
      if (!savedNative && typeof triggerDataUrlDownload === 'function') {
        triggerDataUrlDownload(`data:application/zip;base64,${b64}`, kit.filename);
      }
      await copyTextWithFallback?.(kit.promptGuideText).catch(() => false);
      audioEngine.playChime();
      showToast(`📜 Downloaded ${kit.filename} & copied PROMPT_GUIDE!`);
    } catch (_) {
      showToast('⚠️ Could not export Starter Prompt Kit');
    } finally {
      promptKitBtn.disabled = false;
      promptKitBtn.innerHTML = prevHtml;
    }
  });

  renderOutfitPickerUI(state.outfit);
}

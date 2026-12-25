// ============================================================================
// Portrait Pack Bridge (.zip / .png Card / ALICEPACK1), Decoupled Image
// Provider & AI Model / Provider Event Bindings (extracted for <700 headroom)
// ============================================================================
import { resolveOutfitMeta } from '../character/aliceCatalog.js';
import {
  state,
  getActiveCharacterId,
  getActiveCharacterProfile,
} from '../character/statePersistence.js';
import {
  getGeneratedPoseCountsByOutfit,
  buildActiveCharacterPackZip,
  buildCompactClipboardPackZip,
  renderPackCardPngDataUrl,
  importPortraitPackFromSource,
} from '../character/portraitPackBridge.js';
import {
  importManualPosePackFiles,
  switchActiveCharacterAndHydrate,
} from '../character/portraitController.js';
import {
  bytesToBase64,
  extractZipFromPngCard,
  ingestPackClipboardText,
} from '../character/portraitPackZip.js';
import {
  buildCharacterBundleZip,
  importCharacterBundleFromZip,
  detectZipArchiveKind,
} from '../character/characterBundleZip.js';
import {
  isCanvasOnlyMode,
  AI_PROVIDER_META,
  OPENAI_QUICK_PRESETS,
  aiConfig,
  saveAiConfig,
  resetAiConfig,
  resetCachedApiSurface,
  saveCurrentAsAiProfile,
  callActiveChatModel,
} from '../ai/providerEngine.js';
import { audioEngine } from '../audio/voiceAndLofiAudio.js';
import {
  renderAllExpressionUIs,
  closeSettingsModal,
  showToast,
} from './roomAndStudioUI.js';
import {
  updateChatStatusUI,
  cloneAiConfig,
  aiSettingsDraft,
  setAiSettingsDraft,
  commitDraftInputsToMemory,
  updateApiKeyStatusUI,
  renderAiSettingsModal,
} from './modalsAndChatUI.js';

export function bindPackAndAiEvents({ triggerDataUrlDownload, copyTextWithFallback } = {}) {
  const safeTriggerDataDownload = triggerDataUrlDownload || ((dataUrl, filename) => {
    try {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      return true;
    } catch (_) {
      return false;
    }
  });

  // Portrait Pack Bridge (.zip / .png Card / ALICEPACK1)
  const MAX_SINGLE_CLIPBOARD_CHARS = 380000;
  const CLIPBOARD_GUARDRAIL_HINT = 'Android clipboard holds ~1 full outfit (37 poses) per copy. Copy each outfit once → tap 📥 Paste Pack in the APK to merge them!';
  const packModalCache = new Map();
  let activePackOutfits = [];
  const exportPackBtn = document.getElementById('btn-export-portrait-pack');
  const importPackBtn = document.getElementById('btn-import-portrait-pack');
  const packImportInput = document.getElementById('pack-import-file-input');
  const pastePackBtn = document.getElementById('btn-paste-portrait-pack');
  const packPastePanel = document.getElementById('pack-paste-panel');
  const packPasteTextarea = document.getElementById('pack-paste-textarea');
  const packCardModal = document.getElementById('pack-card-modal');
  const packCardImg = document.getElementById('pack-card-preview-img');
  const packCardSub = document.getElementById('pack-card-subtitle');
  const packExportTypeSelect = document.getElementById('pack-export-type-select');
  const bundleExportOptions = document.getElementById('bundle-export-options');
  const packOnlyExportOptions = document.getElementById('pack-only-export-options');
  const bundleIncludeMemChk = document.getElementById('bundle-include-memories-chk');
  const packScopeSelect = document.getElementById('pack-export-scope-select');
  const packMethodSelect = document.getElementById('pack-export-method-select');
  const packExportHint = document.getElementById('pack-export-hint');
  const runPackExportBtn = document.getElementById('btn-run-pack-export');

  const triggerZipDownload = (zipBytes, filename, toastLabel = 'Portrait Pack') => {
    if (window.AndroidBridge && typeof window.AndroidBridge.saveZipToDownloads === 'function') {
      window.AndroidBridge.saveZipToDownloads(bytesToBase64(zipBytes), filename);
      showToast(`📦 Saving ${toastLabel} to Downloads/AliceStudyRoom...`);
      return true;
    }
    const ok = safeTriggerDataDownload(`data:application/zip;base64,${bytesToBase64(zipBytes)}`, filename);
    if (ok) showToast(`📦 Exported ${filename}`);
    return ok;
  };

  const updateRunPackButtonLabel = () => {
    if (!runPackExportBtn) return;
    const exportType = packExportTypeSelect?.value || 'bundle';
    if (exportType === 'bundle') {
      runPackExportBtn.textContent = '🎒 Download Full Character Bundle (.zip)';
      return;
    }
    const method = packMethodSelect?.value || 'zip';
    const labels = {
      zip: '📦 Download .zip File',
      clipboard: '📋 Copy to Clipboard',
      share: '📤 Share .zip File',
      card: '🖼️ Download Character Card (.png)',
    };
    runPackExportBtn.textContent = labels[method] || '📦 Export Portrait Pack';
  };

  const getCachedPackScope = async (scope, { needCompact = false, needCard = false } = {}) => {
    let entry = packModalCache.get(scope);
    if (!entry) {
      entry = { full: null, compact: null, card: null };
      packModalCache.set(scope, entry);
    }
    if (!entry.full) {
      entry.full = await buildActiveCharacterPackZip({ outfitFilter: scope });
    }
    if (needCompact && !entry.compact) {
      entry.compact = await buildCompactClipboardPackZip({ outfitFilter: scope });
    }
    if (needCard && !entry.card) {
      entry.card = await renderPackCardPngDataUrl(
        entry.full.manifest,
        entry.full.baseDataUrl,
        entry.full.zipBytes,
        entry.compact?.clipboardCode || null
      );
    }
    return entry;
  };

  const syncPackExportModalState = async ({ allowAutoScope = true } = {}) => {
    const exportType = packExportTypeSelect?.value || 'bundle';
    const isBundle = exportType === 'bundle';
    bundleExportOptions?.classList.toggle('hidden', !isBundle);
    packOnlyExportOptions?.classList.toggle('hidden', isBundle);
    updateRunPackButtonLabel();

    if (isBundle) {
      const charId = getActiveCharacterId();
      const profile = getActiveCharacterProfile();
      const charName = profile?.name || 'Companion';
      const outfitCount = Array.isArray(profile?.outfits) ? profile.outfits.length : 1;
      const previewSrc = state.referencePhoto?.dataUrl || '';
      if (packCardImg) {
        if (previewSrc) {
          packCardImg.src = previewSrc;
          packCardImg.classList.remove('hidden');
        } else {
          packCardImg.classList.add('hidden');
        }
      }
      if (packCardSub) {
        const prebuiltNote = charId === 'alice' ? ' · 148 prebuilt poses' : '';
        packCardSub.textContent = `${charName} · ${outfitCount} outfit${outfitCount === 1 ? '' : 's'}${prebuiltNote}`;
      }
      if (packExportHint) {
        packExportHint.textContent = '';
        packExportHint.classList.add('hidden');
      }
      if (runPackExportBtn) runPackExportBtn.disabled = false;
      return;
    }

    let scope = packScopeSelect?.value || 'all';
    const method = packMethodSelect?.value || 'zip';
    let showGuardrailHint = false;
    try {
      if (method === 'clipboard') {
        let entry = await getCachedPackScope(scope, { needCompact: true, needCard: true });
        if (entry.compact.clipboardCode.length > MAX_SINGLE_CLIPBOARD_CHARS) {
          showGuardrailHint = true;
          if (allowAutoScope && scope === 'all' && activePackOutfits.length > 0) {
            const preferred = activePackOutfits.includes(state.outfit) ? state.outfit : activePackOutfits[0];
            scope = preferred;
            if (packScopeSelect) packScopeSelect.value = scope;
            entry = await getCachedPackScope(scope, { needCompact: true, needCard: true });
          }
        }
        if (packCardImg && entry.card?.cardDataUrl) {
          packCardImg.src = entry.card.cardDataUrl;
          packCardImg.classList.remove('hidden');
        }
        if (packCardSub) {
          packCardSub.textContent = `${entry.full.manifest.characterName} · ${entry.full.manifest.poseCount} poses`;
        }
      } else {
        const entry = await getCachedPackScope(scope, { needCard: true });
        if (packCardImg && entry.card?.cardDataUrl) {
          packCardImg.src = entry.card.cardDataUrl;
          packCardImg.classList.remove('hidden');
        }
        if (packCardSub) {
          packCardSub.textContent = `${entry.full.manifest.characterName} · ${entry.full.manifest.poseCount} poses`;
        }
      }
      if (runPackExportBtn) runPackExportBtn.disabled = false;
      if (packExportHint) {
        if (showGuardrailHint) {
          packExportHint.textContent = CLIPBOARD_GUARDRAIL_HINT;
          packExportHint.classList.remove('hidden');
        } else {
          packExportHint.textContent = '';
          packExportHint.classList.add('hidden');
        }
      }
    } catch (err) {
      if (packExportHint) {
        packExportHint.textContent = err?.message || 'No generated portraits yet — use Full Character Bundle (.zip) instead.';
        packExportHint.classList.remove('hidden');
      }
      if (runPackExportBtn) runPackExportBtn.disabled = true;
    }
  };

  exportPackBtn?.addEventListener('click', async () => {
    if (exportPackBtn.disabled) return;
    const prevLabel = exportPackBtn.textContent;
    exportPackBtn.disabled = true;
    exportPackBtn.textContent = '⏳ Packing...';
    showToast('⏳ Preparing Portrait Pack...');
    await new Promise((r) => setTimeout(r, 0));
    try {
      audioEngine.playClick(720);
      packModalCache.clear();
      const charId = getActiveCharacterId();
      const counts = await getGeneratedPoseCountsByOutfit(charId);
      activePackOutfits = Object.keys(counts.byOutfit).filter((k) => counts.byOutfit[k] > 0);

      if (packScopeSelect) {
        packScopeSelect.innerHTML = '';
        const allOpt = document.createElement('option');
        allOpt.value = 'all';
        allOpt.textContent = counts.total > 0
          ? `All Outfits (${counts.total} poses)`
          : 'Reference Photo Only';
        packScopeSelect.appendChild(allOpt);
        activePackOutfits.forEach((outfitKey) => {
          const opt = document.createElement('option');
          opt.value = outfitKey;
          const label = resolveOutfitMeta(getActiveCharacterProfile(), outfitKey)?.short || outfitKey;
          opt.textContent = `${label} (${counts.byOutfit[outfitKey]} poses)`;
          packScopeSelect.appendChild(opt);
        });
        packScopeSelect.value = 'all';
      }

      if (packMethodSelect) {
        const canShare = typeof navigator.share === 'function';
        const shareOpt = packMethodSelect.querySelector('option[value="share"]');
        if (shareOpt) {
          shareOpt.hidden = !canShare;
          shareOpt.disabled = !canShare;
        }
        const isNativeApk = Boolean(window.AndroidBridge && typeof window.AndroidBridge.saveZipToDownloads === 'function');
        const isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') || window.innerWidth <= 820;
        packMethodSelect.value = (!isNativeApk && isMobileUa) ? 'clipboard' : 'zip';
      }

      if (packExportTypeSelect) packExportTypeSelect.value = 'bundle';
      if (bundleIncludeMemChk) bundleIncludeMemChk.checked = false;

      await syncPackExportModalState({ allowAutoScope: true });
      packCardModal?.classList.remove('hidden');
      audioEngine.playChime();
    } catch (err) {
      showToast(err?.message || 'Could not open Export modal');
    } finally {
      exportPackBtn.disabled = false;
      exportPackBtn.textContent = prevLabel;
    }
  });

  packExportTypeSelect?.addEventListener('change', async () => {
    try {
      await syncPackExportModalState({ allowAutoScope: true });
    } catch (err) {
      showToast(err?.message || 'Could not switch export type');
    }
  });

  packScopeSelect?.addEventListener('change', async () => {
    try {
      await syncPackExportModalState({ allowAutoScope: false });
    } catch (err) {
      showToast(err?.message || 'Could not update Portrait Pack scope');
    }
  });

  packMethodSelect?.addEventListener('change', async () => {
    try {
      await syncPackExportModalState({ allowAutoScope: true });
    } catch (err) {
      showToast(err?.message || 'Could not switch export method');
    }
  });

  const closePackCardModal = () => {
    packCardModal?.classList.add('hidden');
    audioEngine.playClick(560);
  };

  document.getElementById('btn-close-pack-card')?.addEventListener('click', closePackCardModal);
  packCardModal?.addEventListener('click', (e) => {
    if (e.target === packCardModal) closePackCardModal();
  });

  runPackExportBtn?.addEventListener('click', async () => {
    if (runPackExportBtn.disabled) return;
    const prevRunLabel = runPackExportBtn.textContent;
    runPackExportBtn.disabled = true;
    runPackExportBtn.textContent = '⏳ Exporting...';
    const exportType = packExportTypeSelect?.value || 'bundle';
    const scope = packScopeSelect?.value || 'all';
    const method = packMethodSelect?.value || 'zip';
    try {
      audioEngine.playClick(760);
      if (exportType === 'bundle') {
        showToast('⏳ Packing Full Character Bundle (.zip)...');
        await new Promise((r) => setTimeout(r, 0));
        const includeMemories = Boolean(bundleIncludeMemChk?.checked);
        const { zipBytes, filename, manifest } = await buildCharacterBundleZip({ includeMemories });
        if (window.AndroidBridge && typeof window.AndroidBridge.saveZipToDownloads === 'function') {
          window.AndroidBridge.saveZipToDownloads(bytesToBase64(zipBytes), filename);
          showToast(`🎒 Saving ${filename} to Downloads/AliceStudyRoom...`);
        } else {
          const ok = safeTriggerDataDownload(`data:application/zip;base64,${bytesToBase64(zipBytes)}`, filename);
          if (ok) {
            const memTag = manifest.includeMemories ? `, ${manifest.memoryCount} memories` : '';
            showToast(`🎒 Exported ${filename} (${manifest.outfitCount} outfits, ${manifest.portraitCount} poses, ${manifest.voiceCount} voices${memTag})`);
          }
        }
        audioEngine.playChime();
        return;
      }
      if (method === 'zip') {
        const entry = await getCachedPackScope(scope);
        triggerZipDownload(entry.full.zipBytes, entry.full.filename);
        audioEngine.playChime();
        return;
      }
      if (method === 'clipboard') {
        const entry = await getCachedPackScope(scope, { needCompact: true });
        const copied = await copyTextWithFallback?.(entry.compact.clipboardCode);
        showToast(copied
          ? `📋 Copied ${entry.compact.manifest.poseCount} poses to clipboard — tap 📥 Paste Pack in APK!`
          : 'Could not copy automatically — try Download .zip or Share');
        return;
      }
      if (method === 'share') {
        if (typeof navigator.share !== 'function') {
          showToast('Share is unavailable here — choose Download .zip or Copy to Clipboard');
          return;
        }
        const entry = await getCachedPackScope(scope);
        const zipFile = new File([entry.full.zipBytes], entry.full.filename, { type: 'application/zip' });
        if (navigator.canShare?.({ files: [zipFile] })) {
          await navigator.share({ files: [zipFile], title: 'Alice Study Room Portrait Pack' });
          return;
        }
        showToast('Device does not support sharing .zip files — choose Download .zip');
        return;
      }
      if (method === 'card') {
        const entry = await getCachedPackScope(scope, { needCard: true });
        const ok = safeTriggerDataDownload(entry.card.cardDataUrl, entry.card.filename);
        if (ok) showToast(`🖼️ Exported ${entry.card.filename}`);
      }
    } catch (err) {
      showToast(err?.message || 'Could not export pack');
    } finally {
      runPackExportBtn.disabled = false;
      runPackExportBtn.textContent = prevRunLabel;
    }
  });

  importPackBtn?.addEventListener('click', () => {
    audioEngine.playClick(680);
    if (packImportInput) {
      packImportInput.value = '';
      packImportInput.click();
    }
  });

  const formatBundleImportToast = (res) => {
    const parts = [
      `${res.outfitCount} outfit${res.outfitCount === 1 ? '' : 's'}`,
      `${res.portraitCount} pose${res.portraitCount === 1 ? '' : 's'}`,
    ];
    if (res.voiceCount > 0) parts.push(`${res.voiceCount} voice${res.voiceCount === 1 ? '' : 's'}`);
    if (res.memoryCount > 0) parts.push(`${res.memoryCount} memor${res.memoryCount === 1 ? 'y' : 'ies'}`);
    return `✅ Imported ${res.characterName}: ${parts.join(', ')}!`;
  };

  packImportInput?.addEventListener('change', async (e) => {
    const files = Array.from(e.target?.files || []);
    if (files.length === 0) return;
    const prevLabel = importPackBtn?.textContent;
    if (importPackBtn) {
      importPackBtn.disabled = true;
      importPackBtn.textContent = '⏳ Importing...';
    }
    try {
      const containerBuffers = [];
      const looseImages = [];
      for (const file of files) {
        const buf = new Uint8Array(await file.arrayBuffer());
        const isZipMagic = buf.length >= 2 && buf[0] === 0x50 && buf[1] === 0x4b;
        const isAlpkCard = !isZipMagic && extractZipFromPngCard(buf) !== null;
        if (isZipMagic || isAlpkCard) {
          containerBuffers.push(buf);
        } else {
          looseImages.push(file);
        }
      }

      let totalImported = 0;
      let totalUnmatched = 0;
      let importedBase = false;
      let lastBundleRes = null;
      for (const buf of containerBuffers) {
        const kind = await detectZipArchiveKind(buf).catch(() => 'portrait-pack');
        if (kind === 'character-bundle') {
          lastBundleRes = await importCharacterBundleFromZip(buf, {
            importMemories: true,
            onSwitchCharacter: switchActiveCharacterAndHydrate,
          });
        } else {
          const res = await importPortraitPackFromSource(buf);
          totalImported += res.importedCount || 0;
          if (res.importedBase) importedBase = true;
        }
      }
      if (looseImages.length > 0) {
        const res = await importManualPosePackFiles(looseImages, { outfitKey: state.outfit });
        totalImported += res.matchedCount || 0;
        totalUnmatched += res.unmatchedCount || 0;
      }

      renderAllExpressionUIs();
      audioEngine.playChime();
      if (lastBundleRes && totalImported === 0 && !importedBase) {
        showToast(formatBundleImportToast(lastBundleRes));
      } else {
        const charName = getActiveCharacterProfile()?.name || 'Companion';
        const outfitShort = resolveOutfitMeta(getActiveCharacterProfile(), state.outfit)?.short || state.outfit;
        const unmNote = totalUnmatched > 0 ? ` (${totalUnmatched} unmatched)` : '';
        const baseNote = totalImported === 0 && importedBase ? 'reference photo' : `${totalImported} pose(s)`;
        showToast(`✅ Imported ${baseNote} for ${charName} (${outfitShort})${unmNote}!`);
      }
    } catch (err) {
      showToast(`Import failed: ${err?.message || 'Invalid .zip, Card, or Pose Images'}`);
    } finally {
      if (importPackBtn) {
        importPackBtn.disabled = false;
        if (prevLabel) importPackBtn.textContent = prevLabel;
      }
    }
  });

  const packPasteStatusEl = document.getElementById('pack-paste-status');
  const handlePackTextIngest = async (rawText, { event = null } = {}) => {
    const ingestRes = ingestPackClipboardText(rawText);
    if (event) event.preventDefault();
    if (!ingestRes.complete) {
      if (packPasteTextarea) packPasteTextarea.value = '';
      const nextPart = ingestRes.missingParts[0];
      const statusMsg = `📥 Saved Part ${ingestRes.receivedCount}/${ingestRes.total} ✓ — now copy & paste Part ${nextPart}/${ingestRes.total}`;
      if (packPasteStatusEl) {
        packPasteStatusEl.textContent = statusMsg;
        packPasteStatusEl.classList.remove('hidden');
      }
      audioEngine.playClick(740);
      showToast(`📥 Saved Part ${ingestRes.receivedCount}/${ingestRes.total} — paste Part ${nextPart}/${ingestRes.total} to finish!`);
      return false;
    }
    const res = await importPortraitPackFromSource(ingestRes.zipBytes);
    if (packPasteTextarea) packPasteTextarea.value = '';
    if (packPasteStatusEl) {
      packPasteStatusEl.textContent = '';
      packPasteStatusEl.classList.add('hidden');
    }
    packPastePanel?.classList.add('hidden');
    renderAllExpressionUIs();
    audioEngine.playChime();
    showToast(`✅ Imported ${res.importedCount} poses for ${getActiveCharacterProfile()?.name || 'Companion'}!`);
    return true;
  };

  pastePackBtn?.addEventListener('click', async () => {
    audioEngine.playClick(700);
    packPastePanel?.classList.remove('hidden');
    packPasteTextarea?.focus();
    try {
      const nativeClip = (window.AndroidBridge && typeof window.AndroidBridge.getClipboardText === 'function')
        ? window.AndroidBridge.getClipboardText()
        : '';
      const clipText = nativeClip || (navigator.clipboard?.readText ? await navigator.clipboard.readText() : '');
      const trimmed = (clipText || '').trim();
      if (trimmed.startsWith('ALICEPACK1:') || trimmed.startsWith('ALICEPACK1P:')) {
        await handlePackTextIngest(trimmed);
        return;
      }
    } catch (err) {
      if (err?.message) {
        showToast(`Pack paste failed: ${err.message}`);
        return;
      }
    }
    showToast('Paste ALICEPACK1 text or a Pack Card PNG below');
  });

  packPasteTextarea?.addEventListener('paste', async (e) => {
    const files = Array.from(e.clipboardData?.files || []);
    const imgFile = files.find((f) => f.type === 'image/png' || f.name.endsWith('.png'));
    if (imgFile) {
      e.preventDefault();
      try {
        const buf = new Uint8Array(await imgFile.arrayBuffer());
        const res = await importPortraitPackFromSource(buf);
        if (packPasteStatusEl) { packPasteStatusEl.textContent = ''; packPasteStatusEl.classList.add('hidden'); }
        packPastePanel?.classList.add('hidden');
        renderAllExpressionUIs();
        audioEngine.playChime();
        showToast(`✅ Imported ${res.importedCount} poses from pasted Card PNG!`);
      } catch (err) {
        showToast(`Pack paste failed: ${err?.message || 'Invalid Pack Card PNG'}`);
      }
      return;
    }
    const text = (e.clipboardData?.getData('text/plain') || '').trim();
    if (text.startsWith('ALICEPACK1:') || text.startsWith('ALICEPACK1P:')) {
      try {
        await handlePackTextIngest(text, { event: e });
      } catch (err) {
        showToast(`Pack paste failed: ${err?.message || 'Invalid ALICEPACK1 code'}`);
      }
    }
  });

  document.getElementById('btn-load-pasted-pack')?.addEventListener('click', async () => {
    const raw = (packPasteTextarea?.value || '').trim();
    if (!raw) {
      showToast('Paste an ALICEPACK1:... code first');
      return;
    }
    try {
      await handlePackTextIngest(raw);
    } catch (err) {
      showToast(`Pack paste failed: ${err?.message || 'Invalid ALICEPACK1 code'}`);
    }
  });

  // Decoupled Portrait Image Provider Controls
  document.querySelectorAll('.ai-image-provider-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextImgProv = btn.dataset.imageProvider;
      if (!['gemini', 'openai', 'off'].includes(nextImgProv)) return;
      audioEngine.playClick(680);
      commitDraftInputsToMemory();
      aiSettingsDraft.imageProvider = nextImgProv;
      if (nextImgProv === 'openai' && (!aiSettingsDraft.imageModel || /^gemini-/i.test(aiSettingsDraft.imageModel))) {
        aiSettingsDraft.imageModel = 'gpt-image-1';
      } else if (nextImgProv === 'gemini' && (!aiSettingsDraft.imageModel || !/^gemini-/i.test(aiSettingsDraft.imageModel))) {
        aiSettingsDraft.imageModel = AI_PROVIDER_META.gemini.defaultImageModel;
      }
      renderAiSettingsModal();
    });
  });

  document.getElementById('btn-toggle-image-overrides')?.addEventListener('click', () => {
    const panel = document.getElementById('ai-image-override-panel');
    const chev = document.getElementById('ai-image-override-chevron');
    if (!panel) return;
    const willOpen = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !willOpen);
    if (chev) chev.textContent = willOpen ? '▴' : '▾';
    audioEngine.playClick(640);
  });

  // AI Model & Provider Configuration Controls
  document.querySelectorAll('.ai-provider-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextProv = btn.dataset.aiProvider;
      if (!AI_PROVIDER_META[nextProv]) return;
      audioEngine.playClick(680);
      commitDraftInputsToMemory();
      aiSettingsDraft.provider = nextProv;
      const prevMetaModels = Object.values(AI_PROVIDER_META).map((m) => m.defaultModel);
      if (!aiSettingsDraft.chatModel || prevMetaModels.includes(aiSettingsDraft.chatModel) || nextProv !== aiConfig.provider) {
        aiSettingsDraft.chatModel = nextProv === aiConfig.provider
          ? aiConfig.chatModel
          : AI_PROVIDER_META[nextProv].defaultModel;
        aiSettingsDraft.baseUrl = nextProv === aiConfig.provider
          ? aiConfig.baseUrl
          : (nextProv === 'gemini' ? '' : AI_PROVIDER_META[nextProv].defaultBaseUrl);
      }
      renderAiSettingsModal();
    });
  });

  document.querySelectorAll('.ai-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = OPENAI_QUICK_PRESETS[btn.dataset.aiPreset];
      if (!preset) return;
      audioEngine.playClick(720);
      commitDraftInputsToMemory();
      aiSettingsDraft.provider = 'openai';
      aiSettingsDraft.baseUrl = preset.baseUrl;
      aiSettingsDraft.chatModel = preset.model;
      renderAiSettingsModal();
      showToast(`⚡ Preset: ${preset.label} (${preset.model})`);
    });
  });

  document.getElementById('ai-temp-slider')?.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    aiSettingsDraft.temperature = val;
    const out = document.getElementById('ai-temp-val');
    if (out) out.textContent = val.toFixed(2);
  });
  document.getElementById('ai-tokens-slider')?.addEventListener('input', (e) => {
    const val = Math.round(parseFloat(e.target.value));
    aiSettingsDraft.maxTokens = val;
    const out = document.getElementById('ai-tokens-val');
    if (out) out.textContent = String(val);
  });

  document.querySelectorAll('.ai-prompt-profile-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.promptProfile;
      if (!['auto', 'full', 'compact'].includes(mode)) return;
      commitDraftInputsToMemory();
      aiSettingsDraft.promptProfile = mode;
      audioEngine.playClick(680);
      renderAiSettingsModal();
    });
  });

  document.getElementById('btn-toggle-deep-appraisal')?.addEventListener('click', () => {
    commitDraftInputsToMemory();
    aiSettingsDraft.deepAppraisal = !aiSettingsDraft.deepAppraisal;
    audioEngine.playClick(aiSettingsDraft.deepAppraisal ? 760 : 540);
    renderAiSettingsModal();
  });

  document.getElementById('btn-clear-provider-key')?.addEventListener('click', () => {
    const prov = aiSettingsDraft.provider || 'gemini';
    aiSettingsDraft.apiKeys[prov] = '';
    const inp = document.getElementById('apikey-input');
    if (inp) inp.value = '';
    renderAiSettingsModal();
    audioEngine.playClick(560);
    showToast(prov === 'gemini' ? '🔑 Cleared custom Gemini key (will use default)' : `🔑 Cleared ${AI_PROVIDER_META[prov].label} key`);
  });

  const handleSaveAiProfile = () => {
    commitDraftInputsToMemory();
    const prov = aiSettingsDraft.provider || 'gemini';
    if (!aiSettingsDraft.chatModel) aiSettingsDraft.chatModel = AI_PROVIDER_META[prov].defaultModel;
    const nameInp = document.getElementById('ai-profile-name-input');
    const { profile, updated } = saveCurrentAsAiProfile(nameInp?.value || '', aiSettingsDraft);
    setAiSettingsDraft(cloneAiConfig(aiConfig));
    if (nameInp) nameInp.value = '';
    state.aiOffline = false;
    state.offlineToastShown = false;
    renderAiSettingsModal();
    updateApiKeyStatusUI();
    updateChatStatusUI();
    audioEngine.playChime();
    showToast(updated ? `📁 Updated profile "${profile.name}"` : `📁 Saved profile "${profile.name}"`);
  };
  document.getElementById('btn-save-ai-profile')?.addEventListener('click', handleSaveAiProfile);
  document.getElementById('ai-profile-name-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSaveAiProfile();
    }
  });

  document.getElementById('btn-save-ai')?.addEventListener('click', () => {
    commitDraftInputsToMemory();
    const canvasOnly = isCanvasOnlyMode();
    const prov = canvasOnly ? 'gemini' : (aiSettingsDraft.provider || 'gemini');
    aiSettingsDraft.provider = prov;
    if (!aiSettingsDraft.chatModel) aiSettingsDraft.chatModel = AI_PROVIDER_META[prov].defaultModel;
    saveAiConfig(aiSettingsDraft);
    resetCachedApiSurface();
    state.aiOffline = false;
    state.offlineToastShown = false;
    updateApiKeyStatusUI();
    updateChatStatusUI();
    audioEngine.playChime();
    closeSettingsModal();
    showToast(canvasOnly
      ? `✨ Canvas AI: ${aiConfig.chatModel}`
      : `🤖 Active: ${AI_PROVIDER_META[aiConfig.provider].label} · ${aiConfig.chatModel}`);
  });

  document.getElementById('btn-reset-ai')?.addEventListener('click', () => {
    resetAiConfig();
    setAiSettingsDraft(cloneAiConfig(aiConfig));
    state.aiOffline = false;
    state.offlineToastShown = false;
    renderAiSettingsModal();
    updateApiKeyStatusUI();
    updateChatStatusUI();
    audioEngine.playClick(620);
    showToast(isCanvasOnlyMode() ? '✨ Reset to Gemini Canvas defaults' : '🤖 Reset AI settings to Gemini defaults');
  });

  document.getElementById('btn-test-ai')?.addEventListener('click', async () => {
    commitDraftInputsToMemory();
    const testBtn = document.getElementById('btn-test-ai');
    const box = document.getElementById('ai-test-result');
    if (!box) return;
    const canvasOnly = isCanvasOnlyMode();
    const testCfg = cloneAiConfig(aiSettingsDraft);
    if (canvasOnly) testCfg.provider = 'gemini';
    if (!testCfg.chatModel) testCfg.chatModel = AI_PROVIDER_META[testCfg.provider].defaultModel;
    box.className = 'p-2.5 rounded-xl border border-white/15 bg-white/[0.05] text-amber-100/85 text-xs leading-snug';
    box.textContent = canvasOnly
      ? `Testing Gemini Canvas (${testCfg.chatModel})...`
      : `Testing ${AI_PROVIDER_META[testCfg.provider].label} (${testCfg.chatModel})...`;
    if (testBtn) testBtn.disabled = true;
    const t0 = performance.now();
    try {
      const raw = await callActiveChatModel({
        sysPrompt: 'Reply ONLY as valid JSON: {"expression":"warm","reply":"Hi!","new_memories":[]}',
        history: [{ role: 'user', parts: [{ text: 'Ping! Reply briefly.' }] }],
        allowedExprKeys: ['warm', 'happy', 'cozy', 'thinking', 'excited'],
        cfg: testCfg,
        timeoutMs: 15000,
        maxRetries: 1,
      });
      const ms = Math.round(performance.now() - t0);
      if (!raw || !raw.trim()) throw new Error('Empty response received');
      box.className = 'p-2.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-100 text-xs leading-snug';
      box.textContent = canvasOnly
        ? `✅ Connected via Gemini Canvas (${testCfg.chatModel}) in ${ms}ms!`
        : `✅ Connected to ${testCfg.chatModel} in ${ms}ms! Tap Save to activate.`;
      audioEngine.playChime();
    } catch (err) {
      box.className = 'p-2.5 rounded-xl border border-rose-400/45 bg-rose-500/15 text-rose-100 text-xs leading-snug';
      box.textContent = `⚠️ Failed: ${err?.message || (canvasOnly ? 'Could not reach Gemini Canvas' : 'Could not reach provider')}`;
    } finally {
      if (testBtn) testBtn.disabled = false;
    }
  });
}

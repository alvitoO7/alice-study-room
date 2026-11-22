# Project Backlog & Milestone Queue (`BACKLOG.md`)

> Canonical issue tracker & feature queue harmonized to **Milestones 1–8** (see [`CONTEXT.md`](./CONTEXT.md) for standing workflow rules and empirically validated technical constraints).
> **Design Review Gate:** Every queued milestone (**Milestones 4–8**) requires a brief **Design Review** (4-Line Spec / UX alignment) before implementation starts.

---

## Milestone 1 — Modularize `v2.6.2` *(Checkpoint A · Completed & merged to `main`, tagged `v2.6.2-checkpoint-a`)*

- [x] Split monolithic `public/index.html` (`9,396` → `< 1,500` lines) into strictly acyclic ES modules under `src/`.
- [x] Built zero-dependency single-file flat bundler (`scripts/bundle-modules.mjs`) + persistent Drive-backed Android signing keystore.

---

## Milestone 2 — Unified 37-Mood Affective Core & Mobile UX *(Checkpoint B + `v2.7.1-beta` · Completed & merged to `main`, tagged `v2.7.0` & `v2.7.1-beta` / `vc16`)*

- [x] Always-on 37-expression pool + 13-clip 37-slot Voice Pack + `characterId`-namespaced VAD/GEW & 8-axis Plutchik affective engine + bilingual EN/ID composable offline replies.
- [x] Custom 1-photo character upload & slot isolation (`640×640` WebP crop, zero Alice physical traits on custom `refObj`, clean offline fallback).
- [x] **[P0 - Data] Android WebView JSON backup export & clipboard truncation:** Native `AndroidBridge.saveBackupJson()` (`Downloads/AliceStudyRoom/`) + minified compact clipboard JSON (`buildCompactBackupJson`).
- [x] **[P1 - Mobile UI] Long chat messages & expanded chat view clipped at bottom:** Added `min-h-0` + `computePortraitChatSheetLayout()`, keyboard-safe `kb-open` CSS, `overflow-wrap: anywhere`, and double-pass scroll.
- [x] **[P1 - AI Compatibility] Tolerant emotion-tag parsing for non-major OpenAI-compatible APIs:** Added `extractAndStripEmotionTag()`, `inferExpressionFromOnlineReply()` fallback to `v2.7.0`'s local lexicon, and `422`/empty retry.

---

## Milestone 3 — Abyssal `v3` Engine & Stabilization Pass *(Checkpoint C · Active on `feat/abyssal-v3-engine`, `v2.8.0-beta.3` / `vc19`)*

### Core Checkpoint C Integration (`v2.8.0-beta` / `vc17`)
- [x] Enclosed 3D PBR room architecture (`Et` beveled furniture + Vertex AO) + 10/10 GLSL Window Sky & Rain-on-Glass shader.
- [x] Zero-Warp Single-Mesh 2.5D portrait shader + resizable `PortraitCacheManager` LRU + Single-MSAA Filmic HDR composer + Dual-Kawase bloom + `bypassHDR` & `Low-RAM` toggles.
- [x] Dual-mode (HDR & Fast Direct) 9:16 selfie capture + Rhodes/Reverb/Foley audio layered under 13-clip Voice Pack.
- [x] **[P2 - Build DX] Versioned build output filenames:** `scripts/build-apk.sh` and `scripts/build-singlefile.mjs` automatically emit `AliceStudyRoom-v<ver>-vc<code>.apk` and `alice_study_room_v<ver>.html`.

### Real-Device Stabilization Pass (`v2.8.0-beta.2` / `vc18` → `v2.8.0-beta.3` / `vc19` — Ready for Final Verification)
- [x] **[Blocker 1 - Mobile RAM]** Reduced mobile WebView RAM footprint without degrading visuals: mobile `10`-slot portrait LRU (`6` in Low-RAM), `1.45 MP` mobile pixel cap (`1.1 MP` Low-RAM), Tier 1 `2× MSAA` HDR FBO, `512×512` mobile shadow maps, `256×256` mobile PBR maps, no-mipmap portraits with explicit `THREE.LinearFilter` (WebGL2 safe), skipped redundant WebP/thumb encodes & `rawImage` retention on prebuilt Alice portraits, immediate Canvas2D backing-store release on cutout finish & LRU eviction, bounded `starterCache` (`4`), and cached shorter `6s` rain / `5s` vinyl PCM buffers.
- [x] **[Blocker 2 - Swap Lag & Black Blinks]** Eliminated outfit-swap freezes, rapid-pose black blinks, laptop-tap black stutter, and desktop Gemini Canvas DPR/resize black blinks: pre-upload textures via `renderer.initTexture(tex)` BEFORE assigning `uTexCurr`, removed shadow-map re-bakes & redundant geometry rebuilds from `applyPortraitTextureToBillboard()`, deduplicated in-flight prebuilt hydrations, added cancellable `outfitSwitchSeq` sequential idle pre-warming, queued DPR resizes (`pendingDprResize`) strictly BEFORE `composer.render()`, added `2s`/`6s` DPR cooldowns + `12.5 ms` step-up hysteresis + `0.05` deadband, capped embedded desktop iframes at `2× MSAA` (retaining 4-level Karis bloom), skipped unchanged `setSize()` FBO reallocations, and rendered synchronously after external resizes.
- [x] **[Blocker 3 - Dorm Room Reverb]** Replaced cave-like `4.5s` hall reverb with a cozy `0.85s` dorm room impulse (`reverbDecay: 3.6`, warm `2.2 kHz` LP damping, gentler return `0.34` / ambient send `0.24`, and subtle `5–8%` voice wet blend).
- [x] **[Blocker 4 - Mug Steam]** Spawned steam strictly above the `0.902` ceramic mug rim (`y = 0.922`, `depthTest: true`, `depthWrite: false`) with delicate `16`-wisp idle curl (`0.042` alpha) and dedicated `8`-wisp pre-Abyssal billowing tap puff (`triggerPuff`).
- [x] **[Blocker 5 - Curtain Clipping & Desk Lamp]** Moved curtain rod (`2.26`), brass wall brackets, and drapes (`x = ±0.98`) forward to `z = +0.185` clearing the `+0.16` windowsill lip; angled desk lamp inward (`rotation.y = -0.48` at `(-0.76, 0.782, 0.14)`), disabled `shadeOuter.castShadow`, and aligned `deskLampSpotLight` cleanly beneath the shade mouth onto the workspace.
- [x] **[Blocker 6 - Decoupled Rain Audio & Window Scenery]** Split `AbyssalLoFiAudioEngine` into independent `musicMaster` and `rainMaster` buses, added a `410 Hz` high-pass filter & `~64%` gain balance so desktop Rhodes rings clearly alongside rain, added exterior falling `rainStreakCurtain` + misty Night/Evening rain haze and overcast silver streaks on Morning & Weekend Afternoon.
- [x] **[Blocker 7 - Alpha-Aware Hitbox & Calendar Ghost-Click Guard]** Added compact `64×64` (`4 KB`) `alphaMask` pass-through (`resolveInteractableHit`) excluding `aliceRimHalo`, plus `450 ms` ghost-click capture guard (`armModalGhostClickGuard` + `preventDefault()`) preventing double-tapped mobile 3D Calendar opens from auto-selecting Monday.

---

## Milestone 4 — `fix/memory-and-reset-ux` *(Queued · Design Review Required Before Starting)*

- [ ] **[P1 - Memory Accuracy] Auto-memory misses explicit facts (e.g., user's name) & saves vague behavioral notes**
  - Tighten the `MEMORY RULE` prompt in `src/affective/chatMoodEngine.js` & `src/ui/modalsAndChatUI.js` to prioritize concrete enduring facts (name, nickname, preferences, studies/work, goals, pets) over fleeting meta-notes (`"user issued a challenge"`).
  - Add a lightweight local bilingual EN/ID safety-net detector for explicit self-introductions (`"my name is ..."`, `"call me ..."`, `"nama aku ..."`, `"panggil aku ..."`).
- [ ] **[P2 - Offline Memory] Optional toggle to save offline chats into chat history & memory**
  - Add an opt-in toggle **"Allow offline chats to save to chat history & memory"** (disabled by default to preserve `v2.4.0`'s safe default).
- [ ] **[P2 - Reset UX] Granular customizable Reset checklist**
  - Replace all-or-nothing reset with a customizable checklist: **Chat History**, **Long-Term Memories**, **Mood/Affective State**, **Room/Schedule State**, **Custom Portraits/Voices**, or **All Data**, scoped to **Current Character** vs. **All Characters / Everything**.

---

## Milestone 5 — `refactor/settings-ia` *(Queued · Design Review Required Before Starting)*

- [ ] **[P2 - UX] Reorganize UI controls & settings modals into 4 logical categories**
  - Group scattered sheets & modals cleanly into: **Character**, **AI / APIs**, **Audio / Graphics**, and **Memory / Backup**.
- [ ] **[P2 - Graphics UX] Unify `HDR` and `Low-RAM` toggles into an intent-based Graphics Quality preset**
  - Once real PC & Android FPS/RAM metrics from `v2.8.0-beta.2` are confirmed, unify `HDR` (`bypassHDR`) and `Low-RAM` into a single **Graphics Quality** selector (`Auto / Lite / Balanced / Ultra`).
- [ ] **[P2 - Audio UX] Independent Audio Mix Sliders & Ambient Music Options**
  - Add per-bus volume controls (**Lo-Fi Music**, **Rain / Atmosphere**, **Companion Voice**, **Prop Foley**) and explore optional Lo-Fi mood/channel selection or custom ambient audio track loading.

---

## Milestone 6 — `feat/character-studio-v2` *(Queued · Design Review Required Before Starting)*

- [ ] **[P0 - Architecture] Decouple Image Generation provider/key from active Chat provider + manual expression pack uploads**
  - Allow chatting via any OpenAI-compatible/Claude/Ollama/OpenRouter provider while generating portraits with a separately configured Gemini/image-capable key.
  - Add manual multi-file expression pack uploads in Face Studio (filename-matched by emotion key, mirroring Voice Studio's bulk uploader) for 100% offline custom packs.
- [ ] **[P1 - Quality] Vision auto-describe on uploaded reference photo & per-character outfits**
  - Run an optional one-time vision auto-describe pass on first photo upload to preserve headgear (hijab, glasses, hats, accessories) and lock the photo's own clothing as default **Outfit 1**.
  - Move `outfits[]` per-character inside `characterProfile` instead of globally applying Alice's 4 outfits to custom companions.
- [ ] **[P2 - Packaging] Optional `.zip` Character Bundle export/import**
  - Keep text-only JSON backups lean while adding an optional `.zip` companion bundle export/import carrying portraits, custom voices, and profile metadata together.

---

## Milestone 7 — `feat/offline-pomodoro-pwa` *(Queued · Design Review Required Before Starting)*

- [ ] **[P2 - Study Companion] Offline Pomodoro Timer & Study Check-Ins**
  - Built-in focus/break timer synced with the 3D wall clock, gentle companion check-ins, focus streaks, and cozy break prompts.
- [ ] **[P2 - Offline-First PWA] Service Worker Caching & WebLLM / Chrome Nano Coexistence**
  - Full offline PWA installability plus local browser LLM integration wired automatically to `Low-RAM` (`6–8`-slot portrait LRU + `bypassHDR` + `20 FPS` streaming throttle).
- [ ] **[P2 - Room Polish] Interactive Room Micro-Details**
  - Optional live laptop-screen study notes/Pomodoro readout, real-clock atmosphere auto-sync refinements, and subtle ambient idle animations.

---

## Milestone 8 — `feat/multi-location-litert` *(Queued · Design Review Required Before Starting)*

- [ ] **[P2 - Multi-Location Worlds] Swappable Enclosed 3D Locations (`locationConfig`)**
  - *Cozy Café:* Fixed enclosed 3D shell + date/visit-seeded pre-validated floor slots (background tables/props/visitors).
  - *Outdoors (Park / Courtyard):* Protected foreground clearing + `Hr` GPU-instanced swaying foliage perimeter.
- [ ] **[P2 - Native On-Device LLM] Android LiteRT-LM Integration**
  - Native Android `AndroidBridge` hook for on-device LiteRT-LM inference coexisting smoothly with `Low-RAM` VRAM budgets.

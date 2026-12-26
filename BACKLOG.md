# Project Backlog & Milestone Queue (`BACKLOG.md`)

> Canonical issue tracker & feature queue harmonized to **Milestones 1–8** (see [`CONTEXT.md`](./CONTEXT.md) for standing workflow rules and empirically validated technical constraints).
> **Pre-Milestone Review Gate:** Every queued milestone (**Milestones 4a–8**) requires a brief **Pre-Milestone Review** (4-Line Spec, headroom check, and Exit Criteria) before implementation starts.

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

## Milestone 3 — Abyssal `v3` Engine & Stabilization Pass *(Checkpoint C · Completed & merged to `main`, tagged `v2.8.0` / `vc20`)*

### Core Checkpoint C Integration (`v2.8.0-beta` / `vc17`)
- [x] Enclosed 3D PBR room architecture (`Et` beveled furniture + Vertex AO) + 10/10 GLSL Window Sky & Rain-on-Glass shader.
- [x] Zero-Warp Single-Mesh 2.5D portrait shader + resizable `PortraitCacheManager` LRU + Single-MSAA Filmic HDR composer + Dual-Kawase bloom + `bypassHDR` & `Low-RAM` toggles.
- [x] Dual-mode (HDR & Fast Direct) 9:16 selfie capture + Rhodes/Reverb/Foley audio layered under 13-clip Voice Pack.
- [x] **[P2 - Build DX] Versioned build output filenames:** `scripts/build-apk.sh` and `scripts/build-singlefile.mjs` automatically emit `AliceStudyRoom-v<ver>-vc<code>.apk` and `alice_study_room_v<ver>.html`.

### Real-Device Stabilization Pass (`v2.8.0-beta.2` → `v2.8.0` / `vc20` — Completed)
- [x] **[Blocker 1 - Mobile RAM]** Reduced mobile WebView RAM footprint without degrading visuals: mobile `10`-slot portrait LRU (`6` in Low-RAM), `1.45 MP` mobile pixel cap (`1.1 MP` Low-RAM), Tier 1 `2× MSAA` HDR FBO, `512×512` mobile shadow maps, `256×256` mobile PBR maps, no-mipmap portraits with explicit `THREE.LinearFilter` (WebGL2 safe), skipped redundant WebP/thumb encodes & `rawImage` retention on prebuilt Alice portraits, immediate Canvas2D backing-store release on cutout finish & LRU eviction, bounded `starterCache` (`4`), and cached shorter `6s` rain / `5s` vinyl PCM buffers.
- [x] **[Blocker 2 - Swap Lag & Black Blinks]** Eliminated outfit-swap freezes, rapid-pose black blinks, laptop-tap black stutter, and desktop Gemini Canvas DPR/resize black blinks: pre-upload textures via `renderer.initTexture(tex)` BEFORE assigning `uTexCurr`, removed shadow-map re-bakes & redundant geometry rebuilds from `applyPortraitTextureToBillboard()`, deduplicated in-flight prebuilt hydrations, added cancellable `outfitSwitchSeq` sequential idle pre-warming, queued DPR resizes (`pendingDprResize`) strictly BEFORE `composer.render()`, added `2s`/`6s` DPR cooldowns + `12.5 ms` step-up hysteresis + `0.05` deadband, capped embedded desktop iframes at `2× MSAA` (retaining 4-level Karis bloom), skipped unchanged `setSize()` FBO reallocations, and rendered synchronously after external resizes.
- [x] **[Blocker 3 - Dorm Room Reverb]** Replaced cave-like `4.5s` hall reverb with a cozy `0.85s` dorm room impulse (`reverbDecay: 3.6`, warm `2.2 kHz` LP damping, gentler return `0.34` / ambient send `0.24`, and subtle `5–8%` voice wet blend).
- [x] **[Blocker 4 - Mug Steam]** Spawned steam strictly above the `0.902` ceramic mug rim (`y = 0.922`, `depthTest: true`, `depthWrite: false`) with delicate golden-angle spread across the mug opening (`16` idle wisps at `0.030` alpha) and dedicated `8`-wisp pre-Abyssal billowing tap puff (`triggerPuff`, `0.215` peak alpha).
- [x] **[Blocker 5 - Curtain Clipping & Desk Lamp]** Moved curtain rod (`2.26`), brass wall brackets, and drapes (`x = ±0.98`) forward to `z = +0.185` clearing the `+0.16` windowsill lip; angled desk lamp inward (`rotation.y = -0.48` at `(-0.76, 0.782, 0.14)`), disabled `shadeOuter.castShadow`, and aligned `deskLampSpotLight` cleanly beneath the shade mouth onto the workspace.
- [x] **[Blocker 6 - Decoupled Rain Audio & Window Scenery]** Split `AbyssalLoFiAudioEngine` into independent `musicMaster` and `rainMaster` buses, added a `410 Hz` high-pass filter & `~64%` gain balance so desktop Rhodes rings clearly alongside rain, and added exterior falling `rainStreakCurtain` + misty Night/Evening rain haze and overcast silver streaks on Morning & Weekend Afternoon.
- [x] **[Blocker 7 - Alpha-Aware Hitbox & Calendar Ghost-Click Guard]** Added compact `64×64` (`4 KB`) `alphaMask` pass-through (`resolveInteractableHit`) excluding `aliceRimHalo`, plus `450 ms` ghost-click capture guard (`armModalGhostClickGuard` + `preventDefault()`) preventing double-tapped mobile 3D Calendar opens from auto-selecting Monday.
- [x] **[Blocker 8 - Generated-Status / LRU Persistence & Canvas Proxy Resilience (`v2.8.0` / `vc20`)]** Decoupled `PortraitCacheManager.generatedMap` from bounded GPU VRAM LRU eviction alongside multi-tier `portraitStore.js` persistence (`IndexedDB` + `localStorage` fallback + in-memory sandbox fallback), so evicted or reloaded user-generated portraits stay marked `"Generated ✓"` with warm thumbnails and re-hydrate on demand with zero extra API calls. Hardened `data-canvas-only="true"` with non-Gemini model sanitization, automatic `gemini-2.5-flash` / `gemini-2.5-flash-image` 1-shot Canvas fallback, `responseSchema` HTTP 400 retry, and clear `429` rate-limit status feedback.

---

## Hotfix `v2.8.1` (`vc21`) — Landscape Resize & Mobile Nav Spacing *(Completed & merged to `main`, tagged `v2.8.1`)*

- [x] **[P0 - Rendering Regression] Landscape rotation leaves WebGL canvas pinned to portrait left half with vertical stretch**
  - **Root Cause:** `init3DScene()` (`initThree()`) in `src/scene/studyRoomV2.js` called `renderer.setSize(window.innerWidth, window.innerHeight)` with default `updateStyle = true`, stamping inline portrait pixel styles onto `<canvas>` that overrode `#canvas-container canvas { width: 100%; height: 100%; }` on rotation.
  - **Fix:** Set `renderer.setPixelRatio(bootDpr)` before `renderer.setSize(window.innerWidth, window.innerHeight, false)` at boot in `src/scene/studyRoomV2.js`, ensured zero `domElement.style.width/height` mutations across `src/`, and added Test 39 verifying all `(renderer|r).setSize(..., ..., false)` calls and portrait → landscape → portrait rotation metrics (`390×844` ↔ `844×390`).
- [x] **[P1 - Mobile Landscape UI] Expression strip overlaps `#bottom-nav` in compact mobile landscape**
  - **Root Cause:** In `body.landscape-mobile`, `"Face & Pack"` wrapped onto 2 lines inside the `max-width: 340px` `#bottom-nav` container, making `#bottom-nav` taller than the hardcoded `bottom: calc(52px + var(--safe-bottom))` offset on `#quick-expr-strip`.
  - **Fix:** Prevented label wrapping on `body.landscape-mobile #bottom-nav .nav-btn` (`white-space: nowrap`), widened container to `max-width: 400px`, and raised `#quick-expr-strip` clearance (`bottom: calc(58px + var(--safe-bottom)) !important`).

---

## Milestone 4a (`v2.9.0` / `vc24`) — `refactor/settings-ia` *(Completed & merged to `main`, tagged `v2.9.0`)*

- [x] **[P0 - Guardrail Prep (Step 1)] Modularize `public/index.html` & Oversized UI Modules**
  - Split `public/index.html` (`1,461` → `649` lines), extracted `public/styles/app.css` (`656` lines) & `src/ui/secondaryModals.js` (`418` lines), split `src/ui/roomAndStudioUI.js` (`toastAndOverlaysUI.js`, `faceAndVoiceStudioUI.js`, `roomAndStudioUI.js`), `src/ui/eventBindings.js` (`settingsAndBackupBindings.js`, `eventBindings.js`), `src/ui/chatSheetLayout.js`, `src/audio/lofiChannels.js`, `src/scene/roomPresets.js`, and `src/scene/keyboardOrbit.js` so all 34 ES modules stay strictly acyclic and `< 1,200` lines each.
- [x] **[P2 - UX] De-Duplicated Settings IA (3-Tab `⚙️ Settings` + `Character` Bottom Tab)**
  - Renamed `#bottom-nav` `"🔒 Face & Pack"` → **`"👩🏻 Character"`** (housing Companions, Outfits, 37-Pose Studio & Voice Pack, removing duplicate Voice Volume slider).
  - Made top-right **`⚙️ Settings`** a clean **3-tab modal** (**`Audio & GFX`** default, **`AI & API`**, **`Memory & Data`** — zero hollow redirect tabs), stripped redundant settings redirect buttons from `#sheet-room` and `#sheet-chat` (`🤖`), while keeping the quick `🧠` Memory pill in the Chat header.
- [x] **[P2 - Graphics UX] `Auto` Toggle + 3-Segment Quality Bar (`Auto / Lite / Balanced / Ultra`) & Upgraded Telemetry HUD**
  - Modeled Graphics Quality (`Auto / Lite / Balanced / Ultra`) as a master **`Auto-Optimize Quality (60 FPS)`** toggle above a 3-segment **`[ Lite | Balanced | Ultra ]`** bar (dimmed & disabled when `Auto` is ON while highlighting the active resolved tier).
  - Added optional **Engine Telemetry HUD** (`Key H` / Settings toggle, OFF by default) showing FPS, avg + rolling 2s worst-spike `ms`, effective render resolution + DPR/MSAA, draw calls, live GPU `Tex/Geo` count, portrait LRU, and generated cache count.
- [x] **[P2 - Audio UX] Unified 4-Bus Volume Mixer (`Lo-Fi 85%` / `Voice 50%` Defaults) & Lo-Fi Channels**
  - Added per-bus volume controls (**Lo-Fi Music** default ON at **`85%`** with first-gesture autoplay safety, **Rain / Atmosphere** `70%`, **Companion Voice** **`50%`**, **Prop Foley** `75%`) + 5 procedural **Lo-Fi mood/channel selections**.
- [x] **[P2 - Mobile & Landscape UX] Dynamic Draggable Chat Capsule Handle**
  - Replaced `⤢` with a clean text-free capsule handle (`#chat-drag-handle`): continuous free-height drag in portrait & free-width drag in landscape (throttled via `rAF`, RGBA italic text color with zero `opacity < 1` `backdrop-filter` flicker, `contain: layout paint` on `#chat-messages`), plus tap-to-cycle presets (`Compact / Half / Full` in portrait; **`Narrow / Standard / Wide`** in landscape) and non-clipping flex compact mobile-landscape `#bottom-nav`.
- [x] **[P2 - Desktop UX] Smooth `rAF`/`dt` Desktop Keyboard Controls**
  - Continuous `dt`-damped `WASD` / Arrow orbit & `+/-` zoom via held-key `Set` inside `animate(dt)` (`src/scene/keyboardOrbit.js`) with `blur`/`visibilitychange` clearing, cached `canvasRect` mouse orbit, plus `1`/`2`/`3` presets, `R` reset, `M` audio, `H` telemetry — strictly disabled while typing or inside open modals.

---

## Milestone 4b (`v2.9.1` / `vc30`) — `feat/memory-reset-zip-bridge` *(Completed & merged to `main`, tagged `v2.9.1`)*

- [x] **[P1 - Memory Accuracy] Auto-Memory Explicit Facts & Bilingual Self-Intro Safety Net**
  - Tighten the `MEMORY RULE` prompt in `src/affective/chatMoodEngine.js` & filter fleeting behavioral meta-notes (`"user issued a challenge"`, `"user greeted..."`) so memories prioritize concrete enduring facts (name, nickname, preferences, studies/work, goals, pets).
  - Run the local bilingual EN/ID safety-net detector (`"my name is ..."`, `"call me ..."`, `"nama aku ..."`, `"namaku ..."`, `"nama saya ..."`, `"panggil aku ..."`) in **both** full JSON and compact `[tag]` modes (updating prior name entries cleanly rather than duplicating).
- [x] **[P2 - Offline Memory] Optional Toggle to Save Offline Chats to History & Memory**
  - Add an opt-in toggle **"Allow offline chats to save to chat history & memory"** inside `⚙️ Settings → Memory & Data` (OFF by default to preserve `v2.4.0`'s safe default; when ON, offline turns persist to `chatLog`/`chatHistory` and run `extractOfflineMemories`).
- [x] **[P2 - Reset UX] Granular Customizable Reset Checklist**
  - Replace all-or-nothing reset inside `⚙️ Settings → Memory & Data` with a customizable checklist: **Chat History**, **Long-Term Memories**, **Mood/Affective State**, **Room/Schedule State**, **Custom Portraits/Voices**, or **All Data**, scoped to **Current Companion** vs. **All Companions / Everything**.
- [x] **[P2 - Affective Tuning] Tone Down Plutchik `love` Threshold**
  - Raise the `love` (`joy + trust`) dyad floor in `src/affective/affectiveEngine.js` (`moodToExpressionKey` & prompt guidance) above Alice's baseline (`joy >= 0.68 && trust >= 0.72`) so polite `"thanks!"` stays `warm`/`happy`/`serenity` instead of jumping prematurely to `love`.
- [x] **[P0 Bridge - Packaging] `.zip` Portrait Pack Bridge, `data:` Desktop Canvas Downloads & Mobile Clipboard Bridge**
  - Build a zero-dependency uncompressed `STORE`-mode `.zip` packer/unpacker (`src/character/portraitPackZip.js`, CRC32) + native `AndroidBridge.saveZipToDownloads()` + `.zip`/`.png` chooser support in `MainActivity.java` (`Downloads/AliceStudyRoom/`), plus native `AndroidBridge.getClipboardText()` / `setClipboardText()`.
  - **Desktop Canvas (`data:` `<a download>`) + Mobile Gemini WebView Bridge:**
    1. Trigger **`data:application/json;base64,...`** and **`data:application/zip;base64,...`** `<a download>` (avoiding `blob:null/...` opaque-origin drops so Desktop Gemini Canvas downloads immediately just like Selfie!) **and** simultaneously copy/populate clipboard fallback for mobile in-app WebViews lacking `DownloadListener`.
    2. Fix `copyTextWithFallback` (never select hidden `display: none` inputs) + scroll-safe (`max-h-[85dvh]`) 2-dropdown **Outfit Scope + Export Method** modal (`380k` single-clipboard guardrail) + Pack Card `.png` (`alPk` chunk) + **`✨ Clean Frame`** Selfie mode for mobile Gemini WebView.
- [x] **[P0 - AI & Character Unification] Unified HTML/APK AI Settings (With Canvas Fallback), Decoupled Chat vs. Image Provider & Slot-First Companion Creation**
  - Unify standalone `.html` and `.apk` `AI & API` Settings (removing `data-canvas-only` UI lockouts so `.html` supports full API Profiles, OpenAI/OpenRouter/Groq/Claude/Ollama, and custom keys, while automatically falling back to Gemini Canvas runtime when Gemini key is blank).
  - **Decouple Chat (Text) Provider from Portrait Image Provider** (`Gemini` multimodal Face Lock, `OpenAI / OpenRouter / Custom Image API` via `/images/generations` & multimodal `/chat/completions`, or `Off`) so users can chat on any text provider while generating portraits via Gemini API, Gemini Canvas fallback, or an OpenAI/OpenRouter image model.
  - Allow creating **Companion Slots first without requiring a photo upfront** (`+ New Companion`), attaching/updating a reference photo or generating from Appearance Prompt afterward.

---

## Milestone 4c (`v2.9.2` / `vc33`) — `feat/room-sheet-icon-polish` *(Completed & merged to `main`, tagged `v2.9.2`)*

- [x] **[P0 - Guardrail Prep (Step 0)] Extract `scenePropsAndVisuals.js` & `sessionBackup.js` (`< 1,200`-Line Headroom)**
  - Extract ~230+ lines from `src/scene/studyRoomV2.js` (`1,194` → `<= 960` lines via `roomPresets.js` + `src/scene/scenePropsAndVisuals.js`) and ~220 lines of backup helpers from `src/character/statePersistence.js` (`1,173` → `<= 960` lines via `src/character/sessionBackup.js`), while keeping `settingsAndBackupBindings.js` / `abyssalLoFiAudio.js` safely `< 1,200` lines by placing new sheet/shortcut/slider bindings in `src/ui/sheetAndShortcutBindings.js`.
- [x] **[P2 - Sheet UX] Universal Draggable Bottom/Side Sheets**
  - Generalize `#chat-drag-handle`'s `rAF` free-drag + tap-to-cycle resize behavior (`src/ui/chatSheetLayout.js`) into a shared `bindResizableSheet()` helper so **all** non-modal sheets (`Chat`, `Character`, and `Room`) resize dynamically with one consistent shared size across tabs and trigger portrait & landscape camera framing.
- [x] **[P2 - HUD & Studio UX] HUD De-Duplication, Top-Left Quick Guide / Companion Pill & Slider Double-Tap Reset**
  - Unify `📸` Camera/Selfie exclusively under `#bottom-nav` (removing duplicate `#btn-top-selfie` while **keeping** `#btn-top-mode` `🌙/☀️/🌤️` in `#top-hud` and **keeping** `#btn-open-memory-chat` `🧠` in `#sheet-chat`), plus smart `Offline`-only `#chat-mode-badge`.
  - Rewire `#btn-top-identity` (top-left pill) to open the **`?` Quick Guide & Companion Status** modal (with quick active-companion switcher pills, moved `🎛️ Inspect Mood State` panel, and controls/prop cheat-sheet) instead of duplicating the bottom `Character` tab, and rename leftover `"Face & Pack"` copy (`public/index.html` sub-tab → `🖼️ Appearance & Poses`; `aliceCatalog.js` & `portraitController.js` → `Character`).
  - Update `#btn-clear-ref` on custom companions to **`Remove Photo`** (clearing only that custom slot's reference photo back to photo-less Appearance mode rather than switching active character back to Alice).
  - Add delegated double-tap / `dblclick` reset on every `<input type="range" data-default>` slider (Audio 4-bus mixer, AI temp/tokens, and Cutout/2.5D fine-tune sliders).
- [x] **[P2 - Desktop & Onboarding UX] Expanded Desktop Keyboard Shortcuts + `?` End-User Quick Guide**
  - Add non-conflicting shortcuts (`P` Selfie + `Space` shutter, `C` Chat / `/` focus input, `K` Character, `O` Room, `,` Settings, `L` Lamp, `F` Fairy Lights, `N` Rain, `V` Voice mute, `?` Quick Guide — strictly suppressed inside inputs/textareas and open modals unless closing/navigating) paired with a dismissible first-run / `?` **End-User Quick Guide & Companion Status** modal (`max-h-[85dvh] flex flex-col`).
- [x] **[P2 - Staging Polish] Waist/Abdomen Desk Tuck + Chair & `Close-Up`/Orbit Camera Framing**
  - Soft bottom-edge portrait feathering (`src/shaders/alice25DShader.js`) + natural waist/abdomen desk tuck + ergonomic chair backrest clearance & orbit swivel (`chairSwivelGroup`) + `19.5:9` ultrawide FOV/dolly proportion preservation + wall clock curtain clearance.
- [x] **[P2 - Visual Polish] Pre-Abyssal Fluffy Coffee Steam**
  - Restore the 1:1 pre-Abyssal soft fluffy radial-cloud mug steam look & billowing tap-puff (`src/shaders/atmosphereShaders.js`) strictly above the `0.902` mug rim using a zero-GC pre-allocated `THREE.Sprite` pool (`SRGBColorSpace`, simultaneous `delay=0` center puff).
- [x] **[P2 - Mobile Polish & Study Prep] Android Adaptive Icon + 2-Tap Laptop & Notebook Framework + Nov 2026 Gemini 4 Defaults**
  - Fix Samsung One UI squircle crop with a `72dp` safe-zone cozy study-room Adaptive Icon emblem across `android/res/mipmap-*`, replace combined Laptop/Notebook stubs with a distinct, unit-tested 2-tap interaction framework (`'laptop'` vs. `'notebook'`, `450 ms` ghost-click guard) + visible `z-[80]` selfie save banner + warm EN/ID auto-memory recovery + smoothed APK `playback` audio + Nov 2026 Gemini 4 / Nano Banana 2 Lite defaults.

---

## Milestone 4d (`v2.9.3` / `vc36`) — `feat/perf-lite-fillrate-pacing` *(Completed & merged to `main`, tagged `v2.9.3`)*

- [x] **[P1 - Legacy Mobile GPU] True Legacy-Phone `Lite` Fill-Rate Mode & Audio DSP Bypass**
  - Validated against 2017 Samsung Galaxy A5 (`Mali-T830`, `< 300 MB` RAM yet fragment-shader bound): added `body.gfx-lite` (`backdrop-filter: none` + opaque dark-glass fallback), disabled shadow maps (`renderer.shadowMap.enabled = false` + `castShadow = false` + one-time `receiveShadow` material refresh) + 3 secondary `PointLight`s (`windowFillLight`, `deskLampBounce`, `laptopScreenLight` + dim `radioGlowLight`) with subtle ambient compensation in `Lite`, cut `windowSkyShader.js` FBM octaves (`4 → 2` via `uLiteMode`) & secondary rain layers, enforced `MOBILE_LITE_MAX_RENDER_PIXELS = 500_000` (`0.50 MP` / `0.65×` DPR floor) on mobile `Lite` while keeping `LOW_RAM_MAX_RENDER_PIXELS = 1_100_000` for desktop `Lite`, and added Lite WebAudio DSP bypass (`src/audio/audioBuffers.js` split, bypassing `ConvolverNode` FFT & audio-rate `rainFilter` LFO on legacy CPUs).
- [x] **[P2 - Thermal & Battery Pacing] Adaptive Desktop `Auto` Tier Step-Down + Always-On `30 FPS` Idle Pacing & `Lock 30 FPS Cap`**
  - Stepped Desktop `Auto` down (`Tier 0 → Tier 1 Balanced`, `2× MSAA` + 2-level bloom) when sustained `< 48 FPS` (`ewmaMs > 20.8 ms`) persists across 2 consecutive evaluation windows on integrated GPUs (no automatic ping-pong back up).
  - Made `> 5s` Idle `30 FPS` pacing always-on (with `OrbitControls` `'end'` + `< 4px` desktop mouse jitter guard and instant `60 FPS` wake on input/camera/crossfade) + opt-in **`🔋 Lock 30 FPS Cap`** toggle (`#btn-toggle-idle-fps`) with real measured `displayEwmaMs` telemetry (`ewmaMs` frozen on `idlePaced`), export-pack `⏳ Exporting...` double-tap lock, and delicate idle wisps vs. lush tap mug steam.

---

## Milestone 5a (`v2.10.0` / `vc39`) — `feat/character-studio-v2` *(Completed & merged to `main`, tagged `v2.10.0`)*

- [x] **[P0 - Step 0 Hygiene] Split `settingsAndBackupBindings.js` & Decouple Fresh-Clone `npm test`:**
  - Extract Portrait Pack Bridge & AI/Image Provider bindings (`~548` lines) from `src/ui/settingsAndBackupBindings.js` (`1,175` → `< 700` lines) into `src/ui/packAndAiBindings.js`, and keep `modalsAndChatUI.js` (`1,089` lines) untouched by placing new Studio v2 UI in `faceAndVoiceStudioUI.js` or a dedicated `src/ui/characterStudioV2UI.js`.
  - Lazy-load `dist/*.html` & `dist/*.apk` in `tests/evaluation.test.mjs` (decoupling Test `35`'s doc-sync assertions from APK presence) so `npm test` runs cleanly on a fresh clone (`t.skip` only on missing `dist/*` checks), paired with `"test:release": "STRICT_DIST_TESTS=1 node --test tests/evaluation.test.mjs"` enforcing `0 failed, 0 skipped` on Coding Session handoffs.
- [x] **[P1 - Wardrobe Schema & Vision] Custom Outfit Profiles (`outfits[]` With `palette`) & First-Upload Vision Auto-Describe:**
  - Define per-character `outfits[]` schema (`id`, `short`, `name`, `prompt`, `chromaKey`, `palette: [primaryHex, accentHex]`, `builtIn`) inside `characterProfile` (`resolveCharacterOutfits` / `resolveOutfitMeta` across studio, selfie bar, pack export scope, backups, and chat context). Default Alice preserves exact `red`/`cream`/`denim`/`green` 148-WebP offline parity; custom companions get isolated outfits (zero Alice sweater leakage) with `Saved API Profiles`-style CRUD.
  - *Dependency & Combinatorial Guardrails:* Stabilize `outfits[]` before rendering outfit swatches; custom outfits use **on-demand single-pose generation** or explicit `Quick Starter (5)` (never auto-queueing `37 × N` billed calls).
  - Optional 1-shot vision auto-describe on first custom photo upload (gracefully skipped offline) to preserve headwear/accessories (hijab, glasses, hats) in `appearancePrompt` and lock the photo's own clothing as default **Outfit 1** (auto-selecting `#FF00FF` magenta key if clothing is green).
- [x] **[P1 - Cutout & Prompt Quality] Chroma-Key Quartile/Island Upgrade & Tier-Proportional Pose Restraint:**
  - Upgrade `processPortraitCutout()` with border median/quartile chroma estimation + connected-component enclosed-loop `#00FF00`/`#FF00FF` pocket removal (clearing arm-waist/hair gaps without eroding green irises, jewelry, or interior clothing details) + pass-through preservation for already-transparent PNG/WebP uploads (`1:1` shoulder landmarks still normalized).
  - Add reference-background ignore instructions + calm arms-down facial-first prompts for Mild/Primary moods so poses don't jump theatrically between turns. *Cost Guardrail:* Validate live prompt/cutout changes on **1 single pose (`✨ Paint AI`)** or free Canvas first.
- [x] **[P1 - Offline Assets & Creator Kit] Manual Multi-File Expression Pack Uploads & Starter Prompt Kit Export:**
  - Add multi-file image pack upload in `Character → Appearance & Poses` auto-matching filenames/aliases (`happy.png`, `01_warm.webp`, etc.) to the 37 emotion keys for the active `outfit` (`IndexedDB` persisted across reloads), paired with a 1-tap **Starter Prompt Kit** export (`PROMPT_GUIDE.txt` + `pack-template.json` + Alice default `reference.jpg` via `.zip`/`data:` + clipboard bridge).

> **Locked Beat 0 Exit Criteria:** (1) All ES modules acyclic & `< 1,090` lines (`settingsAndBackupBindings.js` `< 700`); fresh-clone `npm test` green & `npm run test:release` `100%` (`0` skipped). (2) Custom companions have isolated `outfits[]` CRUD + optional vision Outfit-1/headgear lock while Alice's 148 prebuilt WebPs stay instant offline. (3) Border-quartile + enclosed-loop cutout passes synthetic pixel tests (uneven border, arm loop, protected green iris) & calm Mild/Primary pose check. (4) Multi-file pack upload & Starter Prompt Kit work offline across reloads.

---

## Milestone 5b (`v2.10.1` / `vc43`) — `feat/soul-emotion-memory-bundle` *(Completed & merged to `main`, tagged `v2.10.1` / `vc43`)*

- [x] **[P0 - Step 0 Hygiene] New Dedicated Modules (`expressionMapper.js` & `personaAndMemoryUI.js`):**
  - Keep `src/ui/modalsAndChatUI.js` (`<= 1,091` lines) untouched/shrunk and `public/index.html` `< 850` lines by placing the 14–16 Expressive Styles + archetype/slider display rules + 5–8 pose shortlists in `src/affective/expressionMapper.js` and the Bio Card, 4 Trait Sliders, and 3-Tier Pin Memory UI in `src/ui/personaAndMemoryUI.js`. Place all new custom CSS (slider accents, tier/pin badges, Bio Card textarea heights) in `public/styles/app.css` (do **not** rely on uncompiled Tailwind classes like `accent-*-400` or `text-amber-300`; reuse `text-amber-200` and existing `max-h-[85dvh]` in `app.css`).
- [x] **[P1 - Affective Architecture] Expression-First Emotion Engine Refactor & 11-Bug Fix Pass:**
  - Execute the verified 4-stage upgrade in [`docs/audits/v2.9.3-emotion-engine-audit.md`](./docs/audits/v2.9.3-emotion-engine-audit.md): fix all 11 bugs across `vadLexicon.js`, `affectiveEngine.js`, `chatMoodEngine.js`, and `offlineComposer.js` (including full EN/ID offline parity), and introduce Cowen & Keltner-inspired Expressive Styles + 5–8 contextual pose shortlists in prompts while keeping all 37 catalog keys accepted in `parseChatReply()` as an escape hatch. *(Stabilized in `beta.2`/`beta.3`: `cozy` fatigue pose fix + per-turn conversational decay, echo-guard no-refill & `extremeKeyGate` breaking multi-turn `grief` locks.)*
- [x] **[P1 - Persona & Agency] Grounded Bio Card, 4 Personality Trait Sliders & Flexible Conversational Agency:**
  - Editable per-character **Bio Card** (`backstory`, `studies_or_work`, `quirks & hobbies`, `current_life_arc` — canon Marlowe, BC / Yogyakarta Alice defaults + `bioCardMicro` only on Alice; custom companions start empty and never inherit Alice's canon bio), **4 Personality Trait Sliders** (`Warmth`, `Energy / Playfulness`, `Calmness / Recovery`, `Sensitivity` mapped to `baseline_personality` + `decay_rate` with `65/55/55/50` default + 3 Archetype presets + `Custom`), and **Flexible Conversational Agency** (*Attune + Optional Self-Perspective*—attune fully when the user vents/needs help, weave in authentic self-perspective during banter/casual chat, preserving `<= 180`-token compact mode).
- [x] **[P1 - Memory Continuity] 3-Tier Smart Memory Eviction & `📌 Pin` Protection:**
  - Replace blind `MAX_MEMORIES = 40` FIFO `shift()` and **all** raw `.slice(-MAX_MEMORIES)` / `.slice(-maxMemories)` calls across `src/character/memoryAndResetUtils.js`, `src/character/statePersistence.js`, and `src/character/sessionBackup.js` with shared `pruneMemoriesByTier()` enforcing independent per-tier quotas (`Core 16 / Pref 24 / Note 40 = 80` + `📌 Pin` protection, lossless `v2.10.0` JSON backup migration). Cap full-mode `buildMemoryPromptBlock()` injection at `<= 24` items (`<= 12` core/pinned) so prompts never dump all `80` stored memories.

> **Locked Beat 0 Exit Criteria (`5b` — All Passed):** (1) All `50` ES modules strictly acyclic & `< 1,090` lines (`modalsAndChatUI.js` `1,057`, `public/index.html` `733`), `expressionMapper.js` & `personaAndMemoryUI.js` extracted, fresh-clone `npm test` green (`72 pass, 9 skip`), `npm run test:release` `81/81` (`0` skipped), and 3-viewport WebGL CDP clean. (2) All 11 audit bugs + 7 Phase-4 regression scenarios + sequential 4-turn grief recovery green, 5–8 pose prompt shortlists active while `parseChatReply()` accepts all 37 keys, compact prompt `<= 180` tokens, and cohesive EN/ID offline parity. (3) Per-character `bioCard` (zero Alice bleed on custom companions) + 4 Trait Sliders persist under `characterId`, modulate affective baseline/decay live, and drive Flexible Agency. (4) Independent `16/24/40=80` 3-Tier + `📌 Pin` memory protects pinned/`core` facts with zero raw `.slice(-MAX_MEMORIES)` drops, caps full-mode prompt injection at `<= 24`, and migrates `v2.10.0` JSON backups losslessly.

---

## Milestone 5b.2 (`v2.10.2` / `vc46` · *Micro*) — `feat/character-bundle-zip` *(Completed & merged to `main`, tagged `v2.10.2` / `vc46`)*

- [x] **[P2 - Packaging] Full Character Bundle `.zip` Export / Import (`alice-character-bundle-v1`):**
  - Dedicated `src/character/characterBundleZip.js` (reusing `portraitPackZip.js` `STORE`-mode ZIP/CRC32 & `zipInflateRaw.js`, keeping `modalsAndChatUI.js` untouched at `1,057` lines and all `51` modules `< 1,090` lines) to export/import a portable companion `.zip` bundling `characterProfile` (`outfits[]`, `bioCard`, `bioCardMicro`, `traitSliders`, `appearancePrompt`), optional tiered/pinned `memories` (default-OFF `Include Memories` toggle, normalized via `16 / 24 / 40` `pruneMemoriesByTier()`), compressed base `reference.*`, custom `voices/`, and generated `portraits/<outfitId>/<exprKey>.webp` (including built-in Alice's 148 prebuilt WebPs with IndexedDB override precedence), while keeping text-only JSON backups lean.
  - *Safety, UX & Compatibility Guardrails:* Never destructively overwrite built-in `alice` (imports safely as `Alice (Imported)` custom slot); unified Option A Export modal & single smart `⬆ Import` button auto-detecting `alice-character-bundle-v1` vs. legacy `5a` Portrait Pack `.zip` files; strict `node --check` ESM flat-bundle parse gate in `scripts/bundle-modules.mjs` + Test `85`; delivers via `AndroidBridge.saveZipToDownloads()` on APK and `data:application/zip;base64,...` `<a download>` on Desktop `.html`.

> **Locked Beat 0 Exit Criteria (`5b.2` — All Passed):** (1) Dedicated `src/character/characterBundleZip.js` (`814` lines) strictly acyclic & `< 1,090` lines (`modalsAndChatUI.js` `1,057`, `public/index.html` `733`), fresh-clone `npm test` green (`75 pass, 10 skip`), `npm run test:release` `85/85` (`0` skipped), and 3-viewport CDP + built single-file HTML boot clean. (2) Full round-trip `.zip` bundle export/import preserves `outfits[]`, `bioCard`, `bioCardMicro`, `traitSliders`, optional tiered/pinned `memories` (`16/24/40`), base photo, voices, and portraits (incl. Alice 148 prebuilts) without breaking legacy `5a` Portrait Pack `.zip` imports or overwriting built-in `alice`. (3) Verified `v2.10.2` (`vc46`) `.html` + signed `.apk`.

---

## Milestone 5c (`v2.10.3` / `vc48`) — `feat/time-schedule-photo-mode` *(Completed & merged to `main`, tagged `v2.10.3` / `vc48`)*

- [x] **[P0 - Step 0 Hygiene & Dev Proxy] Extract `scheduleResolver.js` & `photoModeUI.js` + Refresh `server.mjs` `ALLOWED_MODELS`:**
  - Extract `src/character/scheduleResolver.js` (`231`) and `src/ui/photoModeUI.js` (`209`) so `src/ui/modalsAndChatUI.js` (`1,057`) & `src/scene/studyRoomArchitecture.js` (`1,053`) remain untouched, `src/audio/abyssalLoFiAudio.js` (`1,063`) stays `0` net lines (routing all 7 `this.mode` audio checks & 4-preset chord progressions through `resolveAudioModeProfile(mode)` in `src/audio/lofiChannels.js`), `src/ui/roomAndStudioUI.js` drops to `850` (`< 860`) lines, `public/index.html` stays `759` (`< 820`) lines, and all `53` ES modules stay strictly acyclic & `< 1,090` lines (zero duplicate top-level identifiers per Lesson `4.19`).
  - Refresh `ALLOWED_MODELS` in `server.mjs` to include current `gemini-4-*` and active `gemini-3.*` defaults (`gemini-4-hydrogen`, `gemini-4-carbon`, `gemini-4-neon`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite-image`) so local dev proxy (`npm start`) stops rejecting Gemini 4 calls with HTTP `400`.
- [x] **[P2 - Lighting Terminology & Migration] Rename `"Weekend"` → `"Golden Hour"` + Lossless Legacy Migration:**
  - Decouple lighting preset naming cleanly from the day of the week via a shared `normalizeAtmosphereMode(mode)` helper mapping `'morning' → 'daylight'`, `'weekend' → 'golden_hour'`, and `'evening' → 'night'` losslessly across `localStorage`, `SharedPreferences`, `statePersistence.js`, `sessionBackup.js`, `characterBundleZip.js`, `lofiChannels.js`, and `scheduleResolver.js`.
- [x] **[P1 - Robust Time System] 4-Preset Symmetrical Time Loop (+ Blue Hour) & Idle-Safe Auto Real Clock vs. Lock Time:**
  - Support 4 astronomically symmetrical lighting presets driven by real clock windows while keeping the 3D Wall Clock, Wall Calendar, and chat time-awareness always reading live `new Date()`:
    - `daylight` (**☀️ Daylight**, `07:30–16:29` Morning & Afternoon · `uModeWeights = (0, 1, 0)` · Lamp OFF, Fairy OFF),
    - `golden_hour` (**🌅 Golden Hour**, `05:30–07:29` Sunrise & `16:30–18:29` Sunset · `uModeWeights = (0, 0, 1)` · Lamp OFF, Fairy ON),
    - `blue_hour` (**🌆 Blue Hour**, `04:30–05:29` Pre-Sunrise & `18:30–19:29` Post-Sunset · **zero new GLSL shader branches** in `src/shaders/windowSkyShader.js` — achieved via blended `vec3 uModeWeights` `~(0.62, 0.28, 0.10)` + tuned cobalt-violet `bgHex`/`fogHex`/window key light in `roomPresets.js` · Lamp ON, Fairy ON),
    - `night` (**🌙 Night**, `19:30–04:29` Evening & Late Night · `uModeWeights = (1, 0, 0)` · Lamp ON, Fairy ON).
  - *Guardrails:* Unify **Auto Real Clock vs. Lock Time** cleanly inside `#sheet-room` without duplicate conflicting toggles alongside `autoSchedule` (Lesson `3.9`; tapping `#btn-top-mode` cycles all 4 presets and enters `Lock Time`). Keep the 60s Auto Real Clock tick **idle-safe** — only call `applyAtmosphereMode()` / `markActiveInteraction()` when the resolved preset actually changes (never waking `> 5s` Idle `30 FPS` pacing on no-op minute ticks). Reuse the single static shadow map via `_bakeStaticShadows()` once (`~4 ms`) only on discrete preset transitions (never per frame, never extra VRAM shadow maps). Put any custom CSS not in `public/vendor/tailwind.css` into `public/styles/app.css` (do not re-declare `.max-h-[85dvh]`).
- [x] **[P1 - Character-Agnostic Schedule] Character-Agnostic Weekly Schedule:**
  - Lift **BOTH** hidden `alice`-only schedule gates — `src/main.js` (`~L199` `&& getActiveCharacterId() === 'alice'`) AND `src/ui/roomAndStudioUI.js` (`~L783` `const isAlice = getActiveCharacterId() === 'alice'`) — so automatic schedule ticking runs cleanly for custom companions too.
  - Drive the Weekly Schedule modal (`secondaryModals.js` / `roomAndStudioUI.js`), 3D Wall Calendar (`proceduralTextures.js`), and chat time/schedule context dynamically from `characterProfile`, `outfits[]` (via valid outfit key resolution), and `bioCard` via `src/character/scheduleResolver.js`, preserving canon Alice's curated schedule for `id === 'alice'` with zero Alice sweater/campus bleed on custom companions.
- [x] **[P2 - Photo Mode] Rename Selfie → Photo Mode With `1× / 2× / 3×` Quality Tiers & Framing Controls:**
  - Upgrade Selfie capture to **Photo Mode** (`src/ui/photoModeUI.js` + `capture916SelfieFromComposer()` in `src/engine/postProcessing.js` `L511–581`) with explicit bounded output tiers **`1× = 720×1280` / `2× = 1080×1920` / `3× = 1440×2560`** (QHD+) and compact framing controls (angle presets + zoom/pan + reset; preserving `✨ Clean Frame` and `P`/`Space` shortcuts).
  - *Guardrails:* Keep `AndroidBridge.saveSelfiePng` in `MainActivity.java` untouched (`1440×2560` keeps Base64 PNG strings safe across Android JNI). Hard-cap `3×` to **`2×` max** on `Lite` / `lowRamMode` (with clear UI annotation), bound temporary WebGL capture pixel area (`<= 3.2 MP` mobile / `<= 5.5 MP` desktop), explicitly release `out.width = out.height = 0` inside `finally`, and keep `r.setSize(w, h, false)` inside `try/finally` (Test `39`).

> **Locked Beat 0/1 Exit Criteria (`5c` — All Passed):** (1) `scheduleResolver.js` & `photoModeUI.js` extracted, `modalsAndChatUI.js` (`1,057`) & `studyRoomArchitecture.js` (`1,053`) untouched, `abyssalLoFiAudio.js` `0` net lines via `resolveAudioModeProfile()` in `lofiChannels.js`, all `53` ES modules acyclic & `< 1,090` lines (zero duplicate top-level identifiers), `server.mjs` `ALLOWED_MODELS` accepts `gemini-4-*`, fresh-clone `npm test` green (`79 pass, 10 skip`) & `npm run test:release` `89/89` (`0` skipped) + 3-viewport CDP & built single-file `.html` boot clean. (2) 4-Preset Symmetrical Time Loop (`daylight`, `golden_hour`, `blue_hour`, `night`) renders distinctly with zero new GLSL shader branches (`Lite` 2-octave preserved), lossless `'morning'`/`'weekend'`/`'evening'` migration, 4-preset audio adaptation, single static shadow-map re-bake on transition only, and idle-safe 60s **Auto Real Clock vs. Lock Time** (zero idle wake on no-op minute ticks). (3) Character-Agnostic Weekly Schedule runs automatically for custom companions (both `src/main.js` & `src/ui/roomAndStudioUI.js` `alice`-only gates lifted) with dynamic `outfits[]`/`bioCard` resolution and zero Alice bleed while preserving canon Alice's schedule. (4) Photo Mode (`1× 720×1280` / `2× 1080×1920` / `3× 1440×2560`) + framing controls work cleanly in HDR & Direct modes with `AndroidBridge.saveSelfiePng` untouched, strict `2×` cap on `Lite`/Low-RAM, Canvas2D cleanup, and zero DPR/rotation regressions.

---

## Milestone 6a (`v2.11.0`) — `feat/study-desk-pomodoro-checkins` *(Beat 0/1 Locked · Ready to Branch)*

- [ ] **[P0 - Step 0 Automated Guardrails, Legacy CSS & Clean Custom Wardrobe]:**
  - Clean up the 16 pre-existing uncompiled zero-CDN Tailwind classes (`accent-rose-400` in `src/ui/secondaryModals.js:434–450`, `z-[24]`, `max-w-[58vw]`, `max-w-[88vw]`, `bg-rose-500/18`, `bg-[#100c14]`, `bg-[#1a1420]`, `bg-emerald-500/30`, `border-emerald-300/30`, `border-emerald-400/25`, `border-emerald-400/70`, `border-rose-400/70`, `border-amber-300/25`, `border-amber-300/30`, `border-amber-300/70`, `text-emerald-50`) and update the stale `#btn-top-mode` `aria-label`/`title` (`public/index.html:137`) to reflect Daylight / Golden Hour / Blue Hour / Night.
  - Add an automated zero-CDN Tailwind guardrail test in `tests/evaluation.test.mjs` scanning `public/index.html` & `src/ui/**/*.js` against `public/vendor/tailwind.css` + `public/styles/app.css`, and upgrade Test `35a` from the hardcoded `M5A_REQUIRED_MODULES` array to a recursive `src/**/*.js` walk enforcing `< 1,090` lines & acyclicity across every module (including new `src/study/`).
  - Update `createDefaultCustomOutfitsList()` in `src/character/outfitProfiles.js` so brand-new custom companions start with `[Signature]` only (preventing `5c` schedule bleed from Alice's 4 classic sweaters), while preserving `buildRecoveredOutfitEntry()` IndexedDB recovery for legacy `red`/`cream`/`denim`/`green` portraits and updating Test `70` accordingly.
- [ ] **[P2 - Study Desk (2-Tap 3D Laptop)] Offline Pomodoro / Flowtime, Rolling Rhythm & Live 3D Laptop Notes:**
  - Create pure leaf `src/study/pomodoroEngine.js` supporting 4 modes (**`15/3` Quick Start**, **`25/5` Classic**, **`50/10` Deep Work**, and **Flowtime Count-Up** auto-computing `5/8/10m` earned breaks), gentle Foley-bus completion chime with negotiated **Start Break** vs. **`+5 min` (Stay in Flow)**, guilt-free **Rolling Rhythm** (*sprints today, focused minutes today, active days in last 7, lifetime sprints* — zero punitive streak resets), and a Live Laptop Note model (`1` title `<= 40` chars + up to `4` bullets `<= 52` chars) anchored to live Wall Clock finish time (`Until HH:MM`) with a compact corner `MM:SS` HUD pill while running.
  - Upgrade `createLaptopScreenTexture()` in `src/engine/proceduralTextures.js` to cache `{ canvas, ctx, tex, lastSignature }` with `generateMipmaps = false`, `minFilter = THREE.LinearFilter`, `SRGBColorSpace` (`512×320`, `512×256` Lite) and export `updateLaptopScreenTexture(viewModel)` (**`0` edits to frozen `studyRoomArchitecture.js`**).
  - *Guardrail (Lesson 4.20):* `1 Hz` DOM countdown updates never call `markActiveInteraction()`, and `tex.needsUpdate = true` fires at most once per minute (whole-minute display) plus immediately on Start / Pause / Phase Change / Note Save.
- [ ] **[P2 - Wellness & Mood Log (2-Tap 3D Notebook)] One-Tap Guided Check-Ins & Non-Judgmental 2D Mood Weather + OWASP CSV Export:**
  - Create pure leaves `src/study/moodLogStore.js` and `src/study/guidedCheckInEngine.js` plus UI leaf `src/ui/studyDeskUI.js` (replacing `openStudyPropPreviewModal` stubs; **`0` edits to frozen `modalsAndChatUI.js`, `abyssalLoFiAudio.js`, `studyRoomArchitecture.js`, `portraitController.js`, and `chatMoodEngine.js`**).
  - Implement all 3 offline bilingual EN/ID micro-interventions (`30–90s`, zero API calls, optional explicit 1-turn *"Talk it through with {Name}"* handoff): **1. Help me get unstuck** (friction pill + 2-min step pinned to line 1 of the 3D Laptop Note + optional `15m` sprint), **2. 30-second vent** (time-boxed box + native EN/ID granular emotion chip + mood-only privacy toggle + `userFirstLockBuckets` activation + zero unsolicited advice), and **3. Wind down tonight** (1–3 tomorrow bullets saved to 3D Laptop Note + optional 3-cycle `4-4-6` breathing with `reducedMotion` static fallback + 1-tap *Dim to Night + Soft Rain*).
  - Render a non-judgmental **2D Mood Weather** view (*Heaviness ↔ Ease*, *Low Energy ↔ Activated*, Control ring/badge) with raw V/A/C floats tucked inside a collapsible *"Inspect Raw VAD & Export"* accordion, backed by a `characterId`-namespaced rolling store (`MAX_MOOD_LOG_ENTRIES = 180`, lossless `v2.10.x` backup migration, toggleable passive chat-turn auto-logging, Delete Entry & Clear controls).
  - Export **lossless JSON** and **column-typed OWASP CWE-1236 sanitized CSV** (bare finite floats for numeric columns; single-quote prefix on leading ASCII/full-width formula triggers `^[=+\-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]` + RFC 4180 quoting on text columns), adding `@JavascriptInterface saveCsvToDownloads(csvText, filename)` (`MIME_TYPE = "text/csv"`) in `MainActivity.java` (leaving `saveBackupJson` untouched) and `data:text/csv;charset=utf-8;base64,...` `<a download>` on Desktop `.html`.

> **Locked Beat 0/1 Exit Criteria (`6a`):** (1) All 16 uncompiled Tailwind classes + `#btn-top-mode` label cleaned up; automated zero-CDN Tailwind guardrail test + recursive `src/**/*.js` `< 1,090`-line walk active; `abyssalLoFiAudio.js` (`1,063`), `modalsAndChatUI.js` (`1,057`), `studyRoomArchitecture.js` (`1,053`), `portraitController.js` (`1,042`), and `chatMoodEngine.js` (`654`) untouched; `public/index.html < 850`; new custom companions start with `[Signature]` only while preserving `buildRecoveredOutfitEntry()` IndexedDB recovery. (2) 2-tap Laptop opens Study Desk (`15/3`, `25/5`, `50/10`, `Flowtime`, soft `+5m`, Rolling Rhythm, Live Laptop Notes); `proceduralTextures.js` repaints in place (`generateMipmaps = false`, `<= 1/min` + event triggers) and `1 Hz` DOM ticks never wake `> 5s` Idle `30 FPS` pacing. (3) 2-tap Notebook runs all 3 bilingual EN/ID offline check-ins and non-judgmental 2D Mood Weather backed by a `180`-entry per-character store (lossless `v2.10.x` backup migration), lossless JSON export, and OWASP CWE-1236 CSV export (`saveCsvToDownloads` on APK + `data:` download on `.html`). (4) `v2.11.0-beta` (`vc49`) passes fresh-clone `npm test`, `npm run test:release` (`0` fail, `0` skipped, incl. Test `85`), 3-viewport CDP + built single-file `.html` Chrome boot, persistent keystore signing, and self-documenting commit body.

---

## Milestone 6b (`v2.11.1`) — `feat/living-companion-presence` *(Queued · Beat 0R Complete, Pre-Milestone Review Required)*

- [ ] **[P2 - Living Companion] Zero-API Autonomous Idle Reactions & 5-Tier Anti-Guilt Time-Away Greetings:**
  - Add pure leaf `src/affective/livingCompanionEngine.js` with **5 hard idle suppression gates** (active `6a` Pomodoro/Flowtime Focus sprint, typing/open sheet/modal/Photo Mode, `document.hidden`, `userFirstLockBuckets`, or `Quiet Companion` DND toggle), stepped backoff (`3m → 7m → 15m`, max `3` murmurs/idle stretch), and Lesson `4.20` idle-safe pacing (speech-bubble-only or `{ silentIdle: true }` skipping `markActiveInteraction()` & `saveSessionState()`).
  - Upgrade `state.lastVisitAt` / `formatTimeAway()` into a **5-tier bilingual EN/ID anti-guilt Time-Away greeting table** (`<15m`, `15m–3h`, `3h–18h`, `18h–72h`, `>72h`) rejecting guilt/FOMO/abandonment dark patterns with strict custom-companion isolation (zero Alice bleed).
- [ ] **[P2 - Context & Agency] Single-Call `0 ms` Pass-1 Boot Awareness & Distress-Locked Light Pushback:**
  - Build a deterministic `0 ms` local Pass-1 context header (`state.pendingBootContext`, valid `10m` or until consumed) tail-appended inside `src/affective/chatMoodEngine.js` (`~86` tokens Full; semantic Mood Weather tag with **zero raw floats** in Compact `[CTX]` inside the `<= 180`-token shedding ladder) — strictly 1 LLM call, never two sequential calls.
  - Implement session-ephemeral `ignoredNudgeCount` (**Light Pushback & Temporary "Hands-Off" Posture** wired to dismissed `6a` `+5m` break nudges): Rung `2` fond call-out (`warm_teasing` / `dry_exasperation`), Rung `>= 3` autonomy-supportive `hands_off` prompt posture modifier (zero `expressionMapper.js` enum mutation, zero grudge persistence), unconditionally reset to `0` & locked off under `userFirstLockBuckets`.

---

## Milestone 6c (`v2.11.2`) — `feat/voice-library-tts` *(Queued · Beat 0R + Pre-Milestone Review Required)*

- [ ] **[P1 - Audio Architecture] Reusable Voice Preset Library & Expanded Vocal Cues:**
  - Add a **Reusable Voice Preset Library** (e.g., *Alice Female* + *Default Male / Albert*), per-character custom voice binding (persisted in `characterProfile` & `characterBundleZip.js`), and expanded vocal cues across Plutchik expressions.
  - *Guardrail (Beat 0R Bundle Budget):* Verify single-file `.html` Base64 size math before adding raw MP3 packs (`13` MP3s = `152 KB`; avoid bloating `.html` with `37 × 2` unbudgeted clips when smart fallback maps work).
- [ ] **[P1 - Optional Full TTS] Decoupled Non-Blocking Cloud BYOK / Local Custom Endpoint Full TTS:**
  - Add an optional decoupled TTS Provider (`Off (Vocal Cues Only)` / `Gemini TTS` / `OpenAI TTS` / `Custom / Local Endpoint`) steered by `expressionMapper.js` Expressive Styles, keeping Full TTS strictly non-blocking with instant offline vocal-cue fallback if TTS `> 1.5s` or offline.

---

## Milestone 7 (`v3.0.0`) — `feat/room-v2-multispot-affinity` *(Queued · Pre-Milestone Review Required)*

- [ ] **[P2 - Room v2] Door, Balcony & Layered 2.5D Parallax Exterior**
  - Expand the enclosed study room with a Door and Balcony opening onto a layered 2.5D parallax exterior.
- [ ] **[P2 - Multi-Spot Positioning] Room Spot Anchors (Desk / Window / Bed / Balcony)**
  - Allow the companion to occupy multiple spots inside the room before attempting separate multi-location worlds.
  - *Guardrail 1 (Spike First):* Run a 15-minute `spike/` branch first to prove 2.5D cutouts look grounded where no desk hides the waist/legs.
  - *Guardrail 2 (Combinatorial Explosion Cap):* Use a **5–8 core expression subset** (or on-demand generation) for secondary room spots rather than `37 × 4` packs per spot.
- [ ] **[P2 - Progression] Affinity / Intimacy Progression**
  - Add structured long-term Affinity progression integrated cleanly with per-character saved state.
- [ ] **[P2 - Camera Spike] Multi-Angle / Full-Body Framing Spike**
  - Run a lightweight multi-angle / full-body camera framing spike before committing to multi-angle portrait packs.

---

## Milestone 8 (`v3.1+`) — `feat/offline-pwa-worlds-litert` *(Queued · Pre-Milestone Review Required)*

- [ ] **[P2 - Offline-First PWA] Service Worker Caching & Desktop WebLLM / Chrome Nano Coexistence**
  - Full offline PWA installability plus local browser LLM integration wired automatically to `Lite` / Low-RAM (`6–8`-slot portrait LRU + `bypassHDR` + `20 FPS` streaming throttle).
- [ ] **[P2 - Multi-Location Worlds] Swappable Enclosed 3D Locations (`locationConfig`) — "Open-Feel Connected Nodes"**
  - **Cozy Café:** Run a `360°` photo skybox vs. full 3D shell architectural spike using `locationConfig` enclosed shells & date/visit-seeded pre-validated floor slots (background tables/props/visitors).
  - **Sunlit Park / Courtyard:** Protected foreground clearing around character/camera + `Hr` GPU-instanced swaying foliage perimeter.
  - **Audio & VRAM Lifecycle:** Switch per-world acoustic reverb IR + ambient bed dynamically and run clean `.dispose()` VRAM unloading (geometries, materials, textures, FBOs) whenever traveling between locations.
- [ ] **[P2 - Native On-Device LLM] Android LiteRT-LM Integration**
  - Native Android `AndroidBridge` hook for on-device LiteRT-LM inference strictly coupled to `Lite` graphics mode (`bypassHDR: true`, `6`-slot portrait LRU, `20 FPS` streaming throttle).

---

## Idea Pool *(Unassigned — Triage & Re-Slice in Post-Milestone Assessments)*

> **Standing Rule:** Every brand-new idea or non-blocking test wish lands here first tagged **`[Minor]`** or **`[Major]`** (see [`docs/PLAYBOOK.md`](./docs/PLAYBOOK.md)). Promoted items move cleanly into their assigned Milestone—never leave duplicates here.
> *Note: Earlier `v2.8.0` Idea Pool entries were triaged and promoted into Milestones `4a`–`7` per [`docs/audits/v2.8.0-audit.md`](./docs/audits/v2.8.0-audit.md).*

- [ ] **[Major - Strategic]** Optional `"Sim Mode"` (more realistic person pacing/dynamics vs. study partner — parked for deep strategic reassessment).
- [ ] **[Minor - Candidate for 6c]** Custom ambient audio track file loading into the Lo-Fi player (deferred from Milestone 4a).
- [ ] **[Minor - Candidate for 6c]** Revisit Music vs. Voice volume contrast once the Unified Volume Mixer (Milestone 4a) & expanded Voice Library (Milestone 6c) are live.
- [ ] **[Minor - Post-5b.2]** Companion Bundle UX extras *(core `.zip` bundle scope lives in Milestone 5b.2 → **Full Character Bundle `.zip` Export / Import**; only the non-duplicated extras are parked here)*: `Import / Export Companion` `.png Card` variant, modular Pose/Voice merge actions kept inside Outfit/Voice sections, and optional long-press quick-export menu on companion pills (`>= 500 ms` stationary hold, cancel on `> 8px` `touchmove` so horizontal scrolling never misfires).
- [ ] **[Major - Candidate for 8]** `"External Brain"` Two-Tier Companion Memory Architecture: keep `~15` Pinned Core Facts + `~25` Rolling Active Memories in prompt context, and evict older memories into a searchable on-device **Cold Archive** (`IndexedDB`/JSON, `500–1,000+` entries) retrieved dynamically per turn via `0.2 ms` keyword/tag scoring instead of FIFO-deleting old memories.
- [ ] **[Minor - Candidate for 7]** Interactable 3D Window (Time & Weather Reaction): 1-tap makes the companion remark on current time/weather/rain (paired with the 4-Preset Time Loop); pair with Milestone `7` Room v2 (`studyRoomArchitecture.js` currently at `1,053` lines) to avoid hollow stubs.
- [ ] **[Major - Candidate for 6d / Android Spike]** Zero-Background Companion Reminders & Away Check-Ins: Android OS-scheduled notifications via native `AlarmManager` / `BroadcastReceiver` (`0%` always-on background drain; app stays completely closed until OS fires the alarm and launches straight into an in-character check-in message), paired with in-tab/on-return overdue reminders on `.html`/Canvas.
- [ ] **[Minor - Candidate for 7]** Opt-In Subtle Gyroscope Parallax (`±6°–10°` gentle depth sway layered over touch orbit—NOT full 360° gyro orbit which causes fatigue/motion sickness): works on Android APK (`SensorManager` / `deviceorientation`) & standalone mobile HTTPS/PWA, gracefully hidden when sandboxed Gemini Canvas iframes block motion sensors.
- [ ] **[Major - v4+ R&D]** True free-roam open world (explicitly parked beyond Milestone 8's Connected-Node architecture).
- [ ] **[Minor - Candidate for 7]** Autonomous Multi-Spot Room Presence ("Living Room States"): when Multi-Spot Room lands in Milestone 7, let the companion occupy Desk / Bed / Window / Balcony via deterministic time-block + session seed (`>= 15–30m` dwell time rather than chaotic per-tap RNG), paired with a 1-tap Chat camera glide so finding her feels cozy rather than tedious.
- [ ] **[Major - Strategic / Post-v3]** Out-of-Room "Away Messenger" Phone UI (Campus / Café / Lecture Hall Selfie + Chat): parked at back of queue for deep strategic assessment alongside Milestone 8 Multi-Worlds—simulate a phone-messenger mode where Alice sends a situational selfie when away from her dorm, balancing zero-surprise image API costs (pre-baked vs. opt-in) and preserving the 3D study room as the core differentiator.
- [ ] **[Major - Strategic / v4+ Vision]** Introductory Story Mode Prologue + Cozy Sandbox Study Mode Split (`Multi-Spot Room [M7] → Multi-Location [M8] → Story Mode [v4+]`): structured first-meeting narrative & relationship-shaping arc built once Lore, Affective Display Rules, Affinity, and Multi-Location nodes are mature, while keeping the current free-form desk setup as infinite-replay **Cozy Sandbox Mode**.
- [ ] **[Major - Candidate for 8]** Ultra-Lightweight Offline Full-TTS Add-On (`sanoTTS` / `sanotts-web` JS+WASM): investigate optional on-demand downloadable offline neural TTS (`~215 KB` `110k` nano voices to `3.44 MB` `888k` `heart` voice + IndexedDB-cached `espeak-ng` WASM phonemizer so the base `.html`/`.apk` stays lean) to complement Alice's pre-baked vocal cues; evaluate English readiness vs. current Indonesian quality lag and verify `GPL-3.0` licensing / plugin isolation before adopting.
- [ ] **[Major - Candidate for 8]** On-Device Android Native-Bridge TTS (`NeuTTS Mini 1`): evaluate Neuphonic's `81 MB` Q8_0 GGUF on-device TTS via native Android bridge + portable `.mtv` cloned voice files (directly compatible with `characterBundleZip` bundles) under the indie-friendly NeuTTS Open License 1.1; English/CJK/EU ready (no Indonesian yet) — auto-gate OFF in `Lite` mode to protect legacy-phone RAM/CPU.

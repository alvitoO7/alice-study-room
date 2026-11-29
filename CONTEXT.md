# Project Context & Standing Engineering Rules (`CONTEXT.md`)

> **Instructions for any AI assistant opening this repository:**
> Start with [`AGENTS.md`](./AGENTS.md) (Single-Writer Lanes & mandatory `git pull` sync), then read this file before proposing plans or writing code. Enforce every rule in **Sections 2 & 3** automatically, and update **Section 1** + the **Section 4** status column at the end of each completed milestone.

---

## 1. Current Baseline & Canonical Repository

- **Canonical Repo:** `alice-study-room` (`main` branch is the single source of truth; Milestones 1–4c completed, merged, and tagged on `main` through `v2.9.2`)
- **Active Build:** `v2.9.2` (`Android versionCode 33` on `main`, `60/60` automated tests passing) · **Automated Tests:** `tests/evaluation.test.mjs` · **Sole Live Task Queue & Idea Pool:** [`BACKLOG.md`](./BACKLOG.md)
- **Governance, Process & Learning Guides:** [`AGENTS.md`](./AGENTS.md) (Single-Writer Lanes & doc ownership) · [`docs/PLAYBOOK.md`](./docs/PLAYBOOK.md) (workflow & glossary) · [`docs/QA_TESTING_GUIDE.md`](./docs/QA_TESTING_GUIDE.md) (3-layer testing pyramid, bug→test ledger & real-device QA checklist) · [`docs/DEVELOPER_FIELD_GUIDE.md`](./docs/DEVELOPER_FIELD_GUIDE.md) (living engineering notebook — auto-append new lessons!) · [`docs/AUDIT_GUIDE.md`](./docs/AUDIT_GUIDE.md) (read-only audit checklist & prompts) · Latest Audit: [`docs/audits/v2.9.1-audit.md`](./docs/audits/v2.9.1-audit.md)
- **Deliverables (Versioned Outputs):**
  - Native Android APK: `dist/AliceStudyRoom-v<versionName>-vc<versionCode>.apk` (zero-CDN local bundle including `assets/www/src/**/*.js` + `AndroidBridge` for `SharedPreferences`, CORS-free `httpPostJsonAsync`, `MediaStore` selfie saving, `saveBackupJson` / `saveZipToDownloads` to `Downloads/AliceStudyRoom/`, native `getClipboardText`/`setClipboardText`, multi-file image/audio/JSON/`.zip`/`.png` picker; signed via persistent user-space keystore `~/.android/alice-study-room-debug.keystore` or `ANDROID_KEYSTORE_PATH`)
  - Portable Gemini Canvas / Web Single-File HTML: `dist/alice_study_room_v<versionName>.html` (`scripts/build-singlefile.mjs` + `scripts/bundle-modules.mjs`, `data-canvas-fallback="true"`)
- **Already Shipped in Milestones 1–4c (`v2.6.2` – `v2.9.2`, Do Not Regress):**
  - **Milestone 1 (`v2.6.2`):** Strictly acyclic modular ES codebase under `src/` (`< 1,500` lines/file) + zero-dep `scripts/bundle-modules.mjs` single-file flat bundler + Drive-backed persistent signing keystore
  - **Milestone 2 (`v2.7.0` – `v2.7.1-beta`):** Always-on 37-expression pool (Core 5 Signature Desk Poses + 32 Plutchik wheel), 148 prebuilt Alice WebP portraits (`4` outfits: `red`, `cream`, `denim`, `green`), persistent `characterId`-namespaced VAD/GEW + 8-axis Plutchik engine (`src/affective/`), bilingual EN+ID lexicon, 3-layer composable offline replies, compact `<= 180`-token `[tag]` mode + optional Deep Appraisal, multi-character 1-photo upload & isolation (`640×640` WebP safe crop, zero Alice traits on custom `refObj`), native `Downloads/AliceStudyRoom/` JSON backup + compact clipboard JSON, keyboard-safe mobile chat scroll, tolerant third-party API emotion-tag fallback, 13-clip 37-slot Voice Pack, 3-Provider AI Engine + 20 Saved API Profiles, 3D Wall Clock & Calendar, and Universal Side-by-Side Landscape layout
  - **Milestone 3 (`v2.8.0` / `vc20` + Hotfix `v2.8.1` / `vc21`):** Enclosed 3D PBR room architecture (`Et` beveled furniture + Vertex AO + window curtain clearance + inward desk lamp), 10/10 GLSL Window Sky & Rain-on-Glass shader with exterior falling rain streaks across Night/Evening/Morning/Afternoon & cohesive overcast lighting, Zero-Warp Single-Mesh 2.5D portrait shader + `64×64` alpha-aware raycast pass-through (`resolveInteractableHit`), atomic GPU texture upload (`initTexture`) & cancellable non-blocking outfit switching, decoupled `PortraitCacheManager.generatedMap` + multi-tier persistence (`IndexedDB` + `localStorage` + sandbox memory fallback) keeping evicted/reloaded portraits marked `"Generated ✓"` with zero-API on-demand re-hydration, Canvas proxy model/429 fallback resilience, mobile-tuned RAM budget (`10`-slot mobile LRU / `6` low-RAM, `1.45 MP` mobile cap, Tier 1 `2× MSAA`, `512` shadow / `256` PBR maps, no-mipmap `THREE.LinearFilter` portraits), desktop iframe-safe Single-MSAA Filmic HDR composer (pre-render DPR queue + cooldown hysteresis + no-op resize guard + `2× MSAA` desktop iframe cap) + Dual-Kawase bloom + `bypassHDR` & `Low-RAM` toggles, dual-mode (HDR & Direct) 9:16 selfie capture, rim-safe GPU mug steam (`depthTest: true`, full-mouth spread) with billowing pre-Abyssal tap puff, mobile schedule ghost-click capture guard, cozy `0.85s` dorm-room reverb (`5–8%` voice wet) with decoupled Lo-Fi Music & `410 Hz` high-passed Rain buses, and `v2.8.1` responsive canvas rotation (`setSize(..., false)`) + non-wrapping compact landscape `#bottom-nav` / `#quick-expr-strip` clearance
  - **Milestone 4a (`v2.9.0` / `vc24`):** Clean `< 1,200`-line modular UI & CSS split (`public/index.html` `649` lines, `public/styles/app.css`, `secondaryModals.js`, `chatSheetLayout.js`, `toastAndOverlaysUI.js`, `faceAndVoiceStudioUI.js`, `roomAndStudioUI.js`, `settingsAndBackupBindings.js`, `lofiChannels.js`, `roomPresets.js`, `keyboardOrbit.js`; 34 acyclic ES modules), de-duplicated 3-tab `⚙️ Settings` hub (`Audio & GFX` default / `AI & API` / `Memory & Data`) + `👩🏻 Character` bottom tab, `Auto-Optimize Quality (60 FPS)` toggle + 3-segment `[ Lite | Balanced | Ultra ]` bar, optional `Key H` Engine Telemetry HUD (OFF by default; rolling 2s worst-frame spike + render Res / GPU `Tex/Geo` counts), unified 4-bus Audio Mixer (Lo-Fi Music default ON at `85%` with first-gesture autoplay safety, Rain `70%`, Voice `50%`, Foley `75%` + 5 procedural Lo-Fi channels), flicker-free RGBA italic chat formatting + `rAF`-throttled continuous free-drag chat capsule (portrait height & landscape width persistence + `Narrow / Standard / Wide` tap presets + non-clipping mobile-landscape flex `#bottom-nav`), and smooth `rAF`/`dt` held-key desktop keyboard orbit with cached `canvasRect` (`42/42` tests)
  - **Milestone 4b (`v2.9.1` / `vc30`):** Accurate enduring auto-memories + bilingual EN/ID self-intro safety net + humanized offline memory dialogue, opt-in offline chat persistence switch (OFF by default), granular per-companion vs. global Reset checklist, tuned Plutchik `love` dyad threshold, zero-dep `.zip` (`STORE`) + PNG `alPk` Card + outfit-scoped 2-dropdown Export Modal (`#pack-card-modal`, `max-h-[85dvh]`, `380k` clipboard guardrail) + native `AndroidBridge.saveZipToDownloads` / `getClipboardText` / `setClipboardText` + `data:` desktop Canvas downloads + `✨ Clean Frame` selfie mode, unified HTML/APK AI Settings (`data-canvas-fallback="true"`), decoupled Chat vs. Portrait Image Provider (`Gemini` / `OpenAI` / `OpenRouter` / `Off`), slot-first companion creation, landmark invariance (`portraitLandmarks.js`), and smooth `OrbitControls.update()` camera transitions + damping flush (`54/54` tests)
  - **Milestone 4c (`v2.9.2` / `vc33`):** `< 1,200`-line headroom splits (`scenePropsAndVisuals.js`, `sessionBackup.js`, `sheetAndShortcutBindings.js`), unified shared-size draggable sheets (`Chat`, `Character`, `Room`) with 1-click pill cycling & portrait+landscape camera shift, HUD de-duplication + smart `Offline`-only badge + `?` Quick Guide with moved `🎛️ Inspect Mood State` & companion switcher, non-destructive `Remove Photo` + double-tap slider reset + expanded desktop shortcuts, `19.5:9` ultrawide FOV/dolly proportion preservation + swivel chair on orbit + wall clock curtain clearance + desk tuck/alpha feathering, 1:1 pre-Abyssal zero-GC `THREE.Sprite` mug steam, Samsung One UI squircle-safe Adaptive Icons, reliable 2-tap Laptop & Notebook hitboxes, visible `z-[80]` selfie save banner, warm EN/ID auto-memory recovery, smoothed APK `playback` audio, and Nov 2026 Gemini 4 / Nano Banana 2 Lite defaults (`60/60` tests)

---

## 2. The 5 Standing Workflow Rules (AI Must Enforce Automatically)

1. **One Repo, Git Branches Only:** Never start new prototypes from exported single-file HTML snapshots in isolated folders. Always branch risky experiments off the latest `main` (`git checkout -b exp/<topic>`), test them, and either merge cleanly or delete the branch.
2. **Keep Source Files Modular (< ~1,500 lines):** Treat single-file `.html` strictly as a **build output** (`scripts/build-singlefile.mjs`), not the authoring format. Keep source modules clean and single-purpose (`src/affective/`, `src/engine/`, `src/scene/`, `src/shaders/`, `src/audio/`, `src/ai/`, `src/character/`, `src/ui/`).
3. **Separate Content/Config From Engine Code:** Never hardcode character-specific names, physical descriptions, outfits, or storage keys into engine code. Keep all character traits, prompts, schedules, personality archetypes, and storage namespaces inside a swappable `characterProfile` (`characterId`-namespaced persistence, default `"alice"`), and rooms inside `locationConfig`.
4. **Run Tiny Spikes & Pre-Milestone Reviews Before Major Milestones:** Before rewriting a large subsystem or starting any queued milestone (**Milestones 4a–8**), run a **Pre-Milestone Review** (see [`docs/PLAYBOOK.md`](./docs/PLAYBOOK.md) & [`docs/AUDIT_GUIDE.md`](./docs/AUDIT_GUIDE.md): 4-Line Spec, `< 1,500`-line headroom check, dependency order, and hard Exit Criteria) and run small isolated empirical `spike/` branches (~100–200 lines) for risky visual, shader, or performance changes.
5. **Keep Docs Alive, Tag Every Milestone & Log Lessons (Beat 4 & Beat 5):** After shipping or merging any milestone into `main`, update `CONTEXT.md` and `BACKLOG.md` (and `docs/PROJECT_HISTORY_AND_CHANGELOG.md`), create & push an annotated Git version tag (e.g., `git tag -a v2.8.0 -m "..." && git push --tags`), attach the versioned APK/HTML to a GitHub Release, delete the finished feature branch, and run a **Post-Milestone Assessment**. Whenever a new real-world engineering lesson is encountered, automatically append it to [`docs/DEVELOPER_FIELD_GUIDE.md`](./docs/DEVELOPER_FIELD_GUIDE.md) and push it.

---

## 3. Empirically Validated Technical Rules (Do Not Violate)

### Character Rendering (2.5D)
- **NO synthetic vertex depth-warping (`Neural Relief`) on varied-pose 2D portraits.** Empirically tested in Prototype `v2` and confirmed uncanny across varied hand/prop poses, with normal-based rim halos turning dark hair milky gray.
- **USE:** Zero-warp smooth cylindrical curvature (`curveDepth = 0.08`) + **Single-Mesh 150 ms GPU Crossfade** (`uTexPrev` → `uTexCurr`) + **Positional Room Relighting** + `v2.6.0`'s shoulder-locked `1:1` landmark normalization.
- **Strict WebGL2 Portrait Texture Completeness & Atomic Swaps:** When disabling mipmaps on portrait `CanvasTexture`s (`tex.generateMipmaps = false` to save 33% VRAM), **always explicitly set `tex.minFilter = THREE.LinearFilter` and `tex.magFilter = THREE.LinearFilter`** so strict mobile WebGL2 drivers never sample black. Always call `renderer.initTexture(tex)` BEFORE swapping `uTexCurr`, never re-bake static shadow maps on portrait swaps, and only rebuild portrait geometry when aspect actually changes.
- **Alpha-Aware Hitbox:** Keep `'alice'` raycast registration strictly on `alicePortraitMesh` (not `aliceRimHalo`) and test the `64×64` `tex.userData.alphaMask` (`alpha < 0.2` passes straight through to 3D props behind her).
- **Custom 1-Photo Characters:** Strip hardcoded Alice physical traits from the `refObj` branch of `generateExpressionPortrait()` so any uploaded reference photo preserves that person's exact identity.

### Environment & Multi-Location Rendering
- **NO single-image room backdrops in a black void.** Empirically tested in `v2` and confirmed spatially uncomfortable on orbit.
- **USE:** Real **enclosed 3D architectural shells** enhanced with Abyssal procedural PBR textures, `Et` beveled furniture geometry, baked Vertex AO, and the **GLSL Window Sky & Rain-on-Glass shader** (zero CPU Canvas2D redraws).
- **Future Locations (`Location Recipes`):**
  - *Home Study Room:* 100% fixed enclosed 3D layout.
  - *Cozy Café:* Fixed enclosed 3D shell + date/visit-seeded pre-validated floor slots (background tables/props/visitors).
  - *Outdoors (Park/Courtyard):* Protected foreground clearing around character/camera + `Hr` GPU-instanced swaying foliage perimeter.

### 60 FPS, Fill-Rate & Mobile RAM / Local-LLM Coexistence
- **Pixel Cap:** Bound offscreen FBO pixels to `MAX_RENDER_PIXELS = 2,200,000` on desktop (`dpr <= 1.75`), `MOBILE_MAX_RENDER_PIXELS = 1,450,000` on mobile (`dpr <= 1.5`, initial Tier 1 `2× MSAA` + `512` shadows + `256` PBR maps), and `LOW_RAM_MAX_RENDER_PIXELS = 1,100,000` in Low-RAM mode.
- **Single MSAA Only:** When rendering to a WebGL2 offscreen HDR `WebGLRenderTarget` (`4× MSAA` Tier 0 desktop / `2× MSAA` Tier 1 mobile), set `antialias: false` on the outer `WebGLRenderer`.
- **Watchdog & Lifecycle:** Dynamic DPR step-down trigger at `18.5 ms` (~54 FPS); keep `renderer.shadowMap.autoUpdate = false`, `preserveDrawingBuffer: false`, selective `receiveShadow = true` (floor/rug/desk/bed/lower back wall only), `visibilitychange` render/audio pause, and `webglcontextlost` recovery.
- **VRAM LRU & Mobile RAM Discipline:** Cap active GPU portrait textures via `PortraitCacheManager` LRU (`18` desktop default, `10` mobile default, **`6–8` slots** + `bypassHDR` direct-canvas mode + `20 FPS` streaming throttle whenever Low-RAM / WebLLM / LiteRT-LM is active). Immediately release intermediate Canvas2D backing stores (`canvas.width = canvas.height = 0`) on cutout finish and texture eviction, and skip retaining `rawImage` / redundant WebP encodes on prebuilt Alice portraits.

### Audio Architecture
- **Never overwrite `v2.6.0`'s 13-clip 37-slot Voice Pack.** Layer Abyssal's procedural **Fender Rhodes / Felt Piano + cozy `0.85s` Dorm Room Stereo Convolution Reverb (`2.2 kHz` LP) + `6s` cached loop-crossfaded dual-LFO rain + 3D prop foley** *underneath* `playEmotionVoice()` with smooth ducking and subtle `5–8%` dorm room reverb send on voice cues.
- **Decoupled Buses:** Keep **Lo-Fi Music** (`musicMaster`) and **Rain / Window Atmosphere** (`rainMaster`) completely independent so Rain audio works with Music OFF and Music works with Rain OFF.

### Android APK Signing & Versioning
- **Always reuse the exact same signing keystore** so Android APKs update cleanly in-place without uninstalling:
  - Local persistent path (never committed to git): `~/.android/alice-study-room-debug.keystore` (overrideable via `ANDROID_KEYSTORE_PATH`).
  - Cross-session private backup (Google Drive, owner-only): folder `AliceStudyRoom-Signing` → file `alice-study-room-debug.keystore` (alias `alicestudyroom`, expected cert SHA-256 `DF:CF:11:C7:D2:62:DD:15:73:FF:9A:78:21:FD:3A:99:7A:DB:C4:1F:52:46:49:39:9A:6B:42:61:1B:5C:DE:0D`).
  - **Before running `npm run build:apk` in a fresh session:** if `~/.android/alice-study-room-debug.keystore` does not exist yet and the `gdrive` plugin is connected, restore it first via `gdrive readonly search --name-exact "alice-study-room-debug.keystore"` → `gdrive readonly download <FILE_ID> --out ~/.android/alice-study-room-debug.keystore && chmod 600 ~/.android/alice-study-room-debug.keystore` rather than generating a new key.
- Keep `android:versionCode` and `android:versionName` in sync across `android/AndroidManifest.xml` and `package.json`, incrementing `versionCode` for every phone-installable release.

### Reliability & Testing
- Keep `tests/evaluation.test.mjs` (`100%` passing) at every milestone and add regression tests for every bug fix and new subsystem.
- Never silently mask API failures as online chat; never save offline fallback replies into `memories` or `chatHistory` unless the user explicitly opts in (Milestone 4b).

---

## 4. Harmonized Roadmap Index — Milestones 1–8

> **Single Source of Truth:** All granular Milestone checklists, guardrails, and the unassigned `## Idea Pool` live exclusively in [`BACKLOG.md`](./BACKLOG.md)—never duplicated here.
> **Standing Gate:** Every queued milestone (**Milestones 4a–8**) requires a **Pre-Milestone Review** ([`docs/PLAYBOOK.md`](./docs/PLAYBOOK.md) · [`docs/AUDIT_GUIDE.md`](./docs/AUDIT_GUIDE.md)) before branching.

| Milestone | Scope Theme / Branch | Status |
| :--- | :--- | :--- |
| **Milestone 1** (`v2.6.2`) | Modular Foundation (`Checkpoint A`) | ✅ Merged on `main`, tagged `v2.6.2-checkpoint-a` |
| **Milestone 2** (`v2.7.0`–`v2.7.1-beta`) | 37-Mood Affective Core, 1-Photo Custom Characters & Mobile UX | ✅ Merged on `main`, tagged `v2.7.0` & `v2.7.1-beta` |
| **Milestone 3** (`v2.8.0` + Hotfix `v2.8.1`) | Abyssal 3D Room, Shaders, Audio Engine & Landscape Resize Fix | ✅ Merged on `main`, tagged `v2.8.0` & `v2.8.1` (`vc21`) |
| **Milestone 4a** (`v2.9.0`) | UI Modularization, Settings IA, Quality Presets, Volume Mixer & Controls (`refactor/settings-ia`) | ✅ Merged on `main`, tagged `v2.9.0` (`vc24`) |
| **Milestone 4b** (`v2.9.1`) | Memory/Reset, `.zip` & `data:` Bridge, Unified HTML/APK AI Settings, Decoupled Image Gen & Slot-First Companions (`feat/memory-reset-zip-bridge`) | ✅ Merged on `main`, tagged `v2.9.1` (`vc30`) |
| **Milestone 4c** (`v2.9.2`) | Universal Draggable Sheets, HUD De-Duplication, Slider Reset, Shortcuts/Quick Guide, Desk Tuck, Fluffy Steam, Adaptive Icon & 2-Tap Props (`feat/room-sheet-icon-polish`) | ✅ Merged on main, tagged `v2.9.2` (`vc33`) |
| **Milestone 4d** (`v2.9.3`) | Legacy-Phone `Lite` Fill-Rate Mode, Desktop `Auto` Tier Step-Down & Optional `30 FPS` Idle Pacing (`feat/perf-lite-fillrate-pacing`) | 🔜 Next Up *(Pre-Milestone Review Complete — Ready to Branch)* |
| **Milestone 5a** (`v2.10.0`) | Character Studio v2: Chroma-Key & Pose Restraint, Manual Pack Uploads, `outfits[]` CRUD & Bio Card (`feat/character-studio-v2`) | ⏳ Queued |
| **Milestone 5b** (`v2.10.1`) | Golden Hour / Robust Time System, Generic Schedule & Photo Mode (`feat/time-schedule-photo-mode`) | ⏳ Queued |
| **Milestone 6** (`v2.11.0`) | Voice Library/TTS, Living Companion, Pomodoro & Guided Check-Ins (`feat/voice-living-pomodoro`) | ⏳ Queued |
| **Milestone 7** (`v3.0.0`) | Room v2 (Door/Balcony), Multi-Spot Anchors & Affinity (`feat/room-v2-multispot-affinity`) | ⏳ Queued |
| **Milestone 8** (`v3.1+`) | Offline PWA/WebLLM, Connected-Node Multi-Worlds & Android LiteRT-LM (`feat/offline-pwa-worlds-litert`) | ⏳ Queued |

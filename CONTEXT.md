# Project Context & Standing Engineering Rules (`CONTEXT.md`)

> **Instructions for any AI assistant opening this repository:**
> Read this file first before proposing plans or writing code. Enforce every rule in **Sections 2 & 3** automatically, and update **Section 1 & Section 4** at the end of each completed milestone so the user never has to track state manually.

---

## 1. Current Baseline & Canonical Repository

- **Canonical Repo:** `alice-study-room` (`main` branch is the single source of truth; Milestone 1 & Milestone 2 merged & tagged onto `main`; Milestone 3 final candidate `v2.8.0` active on `feat/abyssal-v3-engine` awaiting verification before merge)
- **Active Build:** `v2.8.0` (`Android versionCode 20` on `feat/abyssal-v3-engine`; `main` currently at `v2.7.1-beta` / `vc16`) · **Automated Tests:** `tests/evaluation.test.mjs` · **Full Backlog & Milestones 1–8 + Idea Pool:** [`BACKLOG.md`](./BACKLOG.md)
- **Deliverables (Versioned Outputs):**
  - Native Android APK: `dist/AliceStudyRoom-v<versionName>-vc<versionCode>.apk` (zero-CDN local bundle including `assets/www/src/**/*.js` + `AndroidBridge` for `SharedPreferences`, CORS-free `httpPostJsonAsync`, `MediaStore` selfie saving, `saveBackupJson` to `Downloads/AliceStudyRoom/`, multi-file image/audio/JSON picker; signed via persistent user-space keystore `~/.android/alice-study-room-debug.keystore` or `ANDROID_KEYSTORE_PATH`)
  - Portable Gemini Canvas / Web Single-File HTML: `dist/alice_study_room_v<versionName>.html` (`scripts/build-singlefile.mjs` + `scripts/bundle-modules.mjs`, `data-canvas-only="true"`)
- **Already Shipped in Milestones 1–3 (`v2.6.2` – `v2.8.0`, Do Not Regress):**
  - **Milestone 1 (`v2.6.2`):** Strictly acyclic modular ES codebase under `src/` (`< 1,500` lines/file) + zero-dep `scripts/bundle-modules.mjs` single-file flat bundler + Drive-backed persistent signing keystore
  - **Milestone 2 (`v2.7.0` – `v2.7.1-beta`):** Always-on 37-expression pool (Core 5 Signature Desk Poses + 32 Plutchik wheel), 148 prebuilt Alice WebP portraits (`4` outfits: `red`, `cream`, `denim`, `green`), persistent `characterId`-namespaced VAD/GEW + 8-axis Plutchik engine (`src/affective/`), bilingual EN+ID lexicon, 3-layer composable offline replies, compact `<= 180`-token `[tag]` mode + optional Deep Appraisal, multi-character 1-photo upload & isolation (`640×640` WebP safe crop, zero Alice traits on custom `refObj`), native `Downloads/AliceStudyRoom/` JSON backup + compact clipboard JSON, keyboard-safe mobile chat scroll, tolerant third-party API emotion-tag fallback, 13-clip 37-slot Voice Pack, 3-Provider AI Engine + 20 Saved API Profiles, 3D Wall Clock & Calendar, and Universal Side-by-Side Landscape layout
  - **Milestone 3 (`v2.8.0`):** Enclosed 3D PBR room architecture (`Et` beveled furniture + Vertex AO + window curtain clearance + inward desk lamp), 10/10 GLSL Window Sky & Rain-on-Glass shader with exterior falling rain streaks across Night/Evening/Morning/Afternoon & cohesive overcast lighting, Zero-Warp Single-Mesh 2.5D portrait shader + `64×64` alpha-aware raycast pass-through (`resolveInteractableHit`), atomic GPU texture upload (`initTexture`) & cancellable non-blocking outfit switching, decoupled `PortraitCacheManager.generatedMap` + multi-tier persistence (`IndexedDB` + `localStorage` + sandbox memory fallback) keeping evicted/reloaded portraits marked `"Generated ✓"` with zero-API on-demand re-hydration, Canvas proxy model/429 fallback resilience, mobile-tuned RAM budget (`10`-slot mobile LRU / `6` low-RAM, `1.45 MP` mobile cap, Tier 1 `2× MSAA`, `512` shadow / `256` PBR maps, no-mipmap `THREE.LinearFilter` portraits), desktop iframe-safe Single-MSAA Filmic HDR composer (pre-render DPR queue + cooldown hysteresis + no-op resize guard + `2× MSAA` desktop iframe cap) + Dual-Kawase bloom + `bypassHDR` & `Low-RAM` toggles, dual-mode (HDR & Direct) 9:16 selfie capture, rim-safe GPU mug steam (`depthTest: true`, full-mouth spread) with billowing pre-Abyssal tap puff, mobile schedule ghost-click capture guard, and cozy `0.85s` dorm-room reverb (`5–8%` voice wet) with decoupled Lo-Fi Music & `410 Hz` high-passed Rain buses

---

## 2. The 5 Standing Workflow Rules (AI Must Enforce Automatically)

1. **One Repo, Git Branches Only:** Never start new prototypes from exported single-file HTML snapshots in isolated folders. Always branch risky experiments off the latest `main` (`git checkout -b exp/<topic>`), test them, and either merge cleanly or delete the branch.
2. **Keep Source Files Modular (< ~1,500 lines):** Treat single-file `.html` strictly as a **build output** (`scripts/build-singlefile.mjs`), not the authoring format. Keep source modules clean and single-purpose (`src/affective/`, `src/engine/`, `src/scene/`, `src/shaders/`, `src/audio/`, `src/ai/`, `src/character/`, `src/ui/`).
3. **Separate Content/Config From Engine Code:** Never hardcode character-specific names, physical descriptions, outfits, or storage keys into engine code. Keep all character traits, prompts, schedules, personality archetypes, and storage namespaces inside a swappable `characterProfile` (`characterId`-namespaced persistence, default `"alice"`), and rooms inside `locationConfig`.
4. **Run Tiny Spikes & Design Reviews Before Major Milestones:** Before rewriting a large subsystem or starting any queued milestone (**Milestones 4–8**), pause for a quick **Design Review** (or `/grill-me` / 4-Line Spec alignment) and run small isolated empirical spikes (~100–200 lines) for risky visual, shader, or performance changes.
5. **Keep This File Alive & Tag Every Milestone (Beat 4):** After shipping or merging any milestone into `main`, update `CONTEXT.md` (and `BACKLOG.md` / `PROJECT_HISTORY_AND_CHANGELOG.md`), create & push an annotated Git version tag (e.g., `git tag -a v2.8.0 -m "..." && git push --tags`), and optionally attach the versioned APK/HTML to a GitHub Release before deleting the finished feature branch.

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
- Never silently mask API failures as online chat; never save offline fallback replies into `memories` or `chatHistory` unless the user explicitly opts in (Milestone 4).

---

## 4. Harmonized Roadmap — Milestones 1–8

> See [`BACKLOG.md`](./BACKLOG.md) for detailed issue breakdowns and acceptance notes for every milestone.
> **Standing Gate:** Milestones 4–8 are all flagged for a brief **Design Review** before implementation begins.

1. **Milestone 1 — Modularize `v2.6.2` (Checkpoint A · Completed & merged to `main`, tagged `v2.6.2-checkpoint-a`):** Split `public/index.html` into strictly acyclic `< 1,500`-line ES modules under `src/`, added zero-dep flat bundler `scripts/bundle-modules.mjs`, and established Drive-backed persistent APK signing.
2. **Milestone 2 — Unified 37-Mood Affective Core & Mobile UX Polish (Checkpoint B + `v2.7.1-beta` · Completed & merged to `main`, tagged `v2.7.0` & `v2.7.1-beta`):** Always-on 37-expression pool + 13 voice clips, `characterId`-namespaced VAD/GEW + 8-axis Plutchik engine, bilingual EN+ID offline composer, custom 1-photo upload & isolation, native `Downloads/AliceStudyRoom/` JSON backup + compact clipboard JSON, keyboard-safe mobile chat scroll, and tolerant third-party API emotion-tag fallback.
3. **Milestone 3 — Abyssal `v3` Engine Integration & Stabilization Pass (Checkpoint C · Final Candidate on `feat/abyssal-v3-engine`, `v2.8.0` / `vc20`):** Enclosed 3D PBR room + GLSL Window Sky/Rain shader, Zero-Warp Single-Mesh 2.5D portrait shader, resizable `PortraitCacheManager` LRU with decoupled `generatedMap` source-of-truth & zero-API re-hydration, Canvas proxy model/429 resilience, 60 FPS fill-rate + Filmic HDR / `bypassHDR` / `Low-RAM` modes, Rhodes/Reverb/Foley audio, plus Stabilization Pass fixing mobile RAM, atomic swaps & outfit lag, cozy `0.85s` dorm reverb, rim-safe spread mug steam, curtain clearance & inward desk lamp, decoupled Rain vs Music audio + rainy overcast mood, alpha-aware 2.5D Alice hitbox, and mobile schedule ghost-click guard.
4. **Milestone 4 — `fix/memory-and-reset-ux` *(Queued · Design Review Required)*:** Auto-memory explicit fact accuracy + local EN/ID self-intro safety net, optional offline-chat persistence toggle, and granular customizable Reset checklist (scoped to current character vs everything).
5. **Milestone 5 — `refactor/settings-ia` *(Queued · Design Review Required)*:** Reorganize controls & settings into 4 logical categories (Character, AI/APIs, Audio/Graphics, Memory/Backup), unify `HDR` + `Low-RAM` into an intent-based Graphics Quality preset (`Auto / Lite / Balanced / Ultra`), and add independent audio mix sliders + music options.
6. **Milestone 6 — `feat/character-studio-v2` *(Queued · Design Review Required)*:** Decouple Image Generation provider/key from active Chat provider, manual multi-file expression pack uploads, optional vision auto-describe for headgear/traits/default Outfit 1, per-character `outfits[]`, and optional `.zip` character bundle export/import.
7. **Milestone 7 — `feat/offline-pomodoro-pwa` *(Queued · Design Review Required)*:** Offline Pomodoro & study check-ins synced with 3D room cues, interactive laptop/room micro-polish, and Offline-First PWA (Service Worker + Chrome Nano / WebLLM coexistence in Low-RAM mode).
8. **Milestone 8 — `feat/multi-location-litert` *(Queued · Design Review Required)*:** Multi-Location Worlds via `locationConfig` (Cozy Café + Outdoors Park/Courtyard with GPU-instanced foliage) and native Android LiteRT-LM on-device LLM bridge.

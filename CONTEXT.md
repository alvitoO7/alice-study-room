# Project Context & Standing Engineering Rules (`CONTEXT.md`)

> **Instructions for any AI assistant opening this repository:**
> Read this file first before proposing plans or writing code. Enforce every rule in **Sections 2 & 3** automatically, and update **Section 1 & Section 4** at the end of each completed milestone so the user never has to track state manually.

---

## 1. Current Baseline & Canonical Repository

- **Canonical Repo:** `alice-study-room` (`main` branch is the single source of truth; Checkpoints A, B, and `v2.7.1-beta` mobile UX polish merged onto `main`)
- **Current Release:** `v2.7.1-beta` (`Android versionCode 16`) · **Automated Tests:** `tests/evaluation.test.mjs` (`29/29` passing) · **Known Issues & Queued Branches:** [`BACKLOG.md`](./BACKLOG.md)
- **Deliverables:**
  - Native Android APK: `dist/AliceStudyRoom-v2.apk` (zero-CDN local bundle including `assets/www/src/**/*.js` + `AndroidBridge` for `SharedPreferences`, CORS-free `httpPostJsonAsync`, `MediaStore` selfie saving, `saveBackupJson` to `Downloads/AliceStudyRoom/`, multi-file image/audio/JSON picker; signed via persistent user-space keystore `~/.android/alice-study-room-debug.keystore` or `ANDROID_KEYSTORE_PATH`)
  - Portable Gemini Canvas / Web Single-File HTML: `dist/alice_s_study_room_mobile_2_5d_edition.html` (`scripts/build-singlefile.mjs` + `scripts/bundle-modules.mjs`, `data-canvas-only="true"`)
- **Already Shipped in `v2.6.2` – `v2.7.1-beta` (Do Not Regress):**
  - Always-on 37-expression pool (Core 5 as Signature Desk Poses + 32 Plutchik wheel) + Quick-5 & Full-32 batch pack generators + 148 prebuilt Alice WebP portraits (`4 outfits × 37 expressions`: keys `red`, `cream`, `denim`, `green`)
  - Persistent `characterId`-namespaced VAD/GEW + 8-axis Plutchik decay/regulation/opposite-dampening engine (`src/affective/vadLexicon.js`, `affectiveEngine.js`, `offlineComposer.js`), bilingual EN+ID lexicon, 3D room deltas, 3-layer composable offline replies (8-turn anti-repeat buffer), compact `<= 180`-token `[tag]` mode for small `1B–3B` local LLMs, optional 2-pass Deep Appraisal, and collapsible *"Inspect Mood State"* drawer inside `#memory-modal`
  - Multi-character 1-photo upload & isolation (`src/character/portraitStore.js`, `alice_study_characters_v2`, `clips_v2` voice store): `640×640` WebP safe square crop, zero Alice physical traits injected on custom `refObj`, clean uploaded-photo fallback across all 37 moods when offline/unkeyed, Alice voice fallback with warning when no custom voices exist yet, and automatic one-way `v2.6.x` migration
  - Mobile & API polish (`v2.7.1-beta`): native `AndroidBridge.saveBackupJson` export (`Downloads/AliceStudyRoom/`) + compact minified clipboard JSON (`buildCompactBackupJson`), mobile keyboard-safe long chat scroll (`min-h-0`, `computePortraitChatSheetLayout`), and tolerant third-party API emotion-tag stripping + automatic `v2.7.0` local affective lexicon fallback (`extractAndStripEmotionTag`, `inferExpressionFromOnlineReply`, `422`/empty retry)
  - Shoulder-locked `1:1` (`640×640`) landmark portrait normalization (`measurePortraitLandmarks`)
  - Always-on 13-clip bundled Voice Pack mapped across 37 emotion slots + per-character custom upload + Lo-Fi radio ducking
  - 3-Provider AI Engine (Gemini, OpenAI-compat/OpenRouter/Groq/DeepSeek/Ollama, Claude) + 20 Saved API Profiles
  - Persistent Session & Long-Term Memory (`SharedPreferences` + `localStorage`) + `v2` JSON Backup Export/Import (`v1` compatible) + offline fallback memory isolation
  - Physical 3D Wall Clock & Calendar, `syncAutoSchedule()`, Rich-Text Chat, and Universal Side-by-Side Landscape layout

---

## 2. The 5 Standing Workflow Rules (AI Must Enforce Automatically)

1. **One Repo, Git Branches Only:** Never start new prototypes from exported single-file HTML snapshots in isolated folders. Always branch risky experiments off the latest `main` (`git checkout -b exp/<topic>`), test them, and either merge cleanly or delete the branch.
2. **Keep Source Files Modular (< ~1,500 lines):** Treat single-file `.html` strictly as a **build output** (`scripts/build-singlefile.mjs`), not the authoring format. Keep source modules clean and single-purpose (`src/affective/`, `src/scene/`, `src/shaders/`, `src/audio/`, `src/ai/`, `src/character/`).
3. **Separate Content/Config From Engine Code:** Never hardcode character-specific names, physical descriptions, outfits, or storage keys into engine code. Keep all character traits, prompts, schedules, personality archetypes, and storage namespaces inside a swappable `characterProfile` (`characterId`-namespaced persistence, default `"alice"`), and rooms inside `locationConfig`.
4. **Run Tiny Spikes Before Full Remakes:** Before rewriting a large subsystem to test a risky visual, shader, or performance idea, build a small isolated test (~100–200 lines) to validate it empirically on real desktop and mobile hardware first.
5. **Keep This File Alive & Tag Every Milestone (Beat 4):** After shipping or merging any milestone into `main`, update `CONTEXT.md` (and `BACKLOG.md` / `PROJECT_HISTORY_AND_CHANGELOG.md`), create & push an annotated Git version tag (e.g., `git tag -a v2.8.0 -m "..." && git push --tags`), and optionally attach the versioned APK/HTML to a GitHub Release before deleting the finished feature branch.

---

## 3. Empirically Validated Technical Rules (Do Not Violate)

### Character Rendering (2.5D)
- **NO synthetic vertex depth-warping (`Neural Relief`) on varied-pose 2D portraits.** Empirically tested in Prototype `v2` and confirmed uncanny across varied hand/prop poses, with normal-based rim halos turning dark hair milky gray.
- **USE:** Zero-warp smooth cylindrical curvature (`curveDepth = 0.08`) + **Single-Mesh 150 ms GPU Crossfade** (`uTexPrev` → `uTexCurr`) + **Positional Room Relighting** + `v2.6.0`'s shoulder-locked `1:1` landmark normalization.
- **Custom 1-Photo Characters:** Strip hardcoded Alice physical traits from the `refObj` branch of `generateExpressionPortrait()` so any uploaded reference photo preserves that person's exact identity.

### Environment & Multi-Location Rendering
- **NO single-image room backdrops in a black void.** Empirically tested in `v2` and confirmed spatially uncomfortable on orbit.
- **USE:** Real **enclosed 3D architectural shells** enhanced with Abyssal procedural PBR textures, `Et` beveled furniture geometry, baked Vertex AO, and the **GLSL Window Sky & Rain-on-Glass shader** (zero CPU Canvas2D redraws).
- **Future Locations (`Location Recipes`):**
  - *Home Study Room:* 100% fixed enclosed 3D layout.
  - *Cozy Café:* Fixed enclosed 3D shell + date/visit-seeded pre-validated floor slots (background tables/props/visitors).
  - *Outdoors (Park/Courtyard):* Protected foreground clearing around character/camera + `Hr` GPU-instanced swaying foliage perimeter.

### 60 FPS, Fill-Rate & Mobile VRAM / Local-LLM Coexistence
- **Pixel Cap:** Bound offscreen FBO pixels to `MAX_RENDER_PIXELS = 2,200,000` (~1080p) in addition to `dpr <= 1.75`.
- **Single MSAA Only:** When rendering to a WebGL2 `4× MSAA` offscreen HDR `WebGLRenderTarget`, set `antialias: false` on the outer `WebGLRenderer`.
- **Watchdog & Lifecycle:** Dynamic DPR step-down trigger at `18.5 ms` (~54 FPS); keep `renderer.shadowMap.autoUpdate = false`, `preserveDrawingBuffer: false`, selective `receiveShadow = true` (floor/rug/desk/bed/lower back wall only), `visibilitychange` render/audio pause, and `webglcontextlost` recovery.
- **VRAM LRU & Local-LLM Coexistence:** Cap active GPU portrait textures via `PortraitCacheManager` LRU (`18` slots default; automatically drop to **`6–8` slots** + enable `bypassHDR` direct-canvas mode + `20 FPS` streaming throttle whenever WebLLM or Android LiteRT-LM is loaded).

### Audio Architecture
- **Never overwrite `v2.6.0`'s 13-clip 37-slot Voice Pack.** Layer Abyssal's procedural **Fender Rhodes / Felt Piano + 4.5s Stereo Convolution Reverb + 11s loop-crossfaded dual-LFO rain + 3D prop foley** *underneath* `playEmotionVoice()` with smooth Lo-Fi radio ducking (and an optional subtle `10–15%` reverb send on voice cues).

### Android APK Signing & Versioning
- **Always reuse the exact same signing keystore** so Android APKs update cleanly in-place without uninstalling:
  - Local persistent path (never committed to git): `~/.android/alice-study-room-debug.keystore` (overrideable via `ANDROID_KEYSTORE_PATH`).
  - Cross-session private backup (Google Drive, owner-only): folder `AliceStudyRoom-Signing` → file `alice-study-room-debug.keystore` (alias `alicestudyroom`, expected cert SHA-256 `DF:CF:11:C7:D2:62:DD:15:73:FF:9A:78:21:FD:3A:99:7A:DB:C4:1F:52:46:49:39:9A:6B:42:61:1B:5C:DE:0D`).
  - **Before running `npm run build:apk` in a fresh session:** if `~/.android/alice-study-room-debug.keystore` does not exist yet and the `gdrive` plugin is connected, restore it first via `gdrive readonly search --name-exact "alice-study-room-debug.keystore"` → `gdrive readonly download <FILE_ID> --out ~/.android/alice-study-room-debug.keystore && chmod 600 ~/.android/alice-study-room-debug.keystore` rather than generating a new key.
- Keep `android:versionCode` and `android:versionName` in sync across `android/AndroidManifest.xml` and `scripts/build-apk.sh`, incrementing `versionCode` for every phone-installable release.

### Reliability & Testing
- Keep `tests/evaluation.test.mjs` (`20/20`+) passing at every checkpoint and add tests for new systems.
- Never silently mask API failures as online chat; never save offline fallback replies into `memories` or `chatHistory`.

---

## 4. Active Convergence Roadmap

1. **Checkpoint A — Modularize `v2.6.2` (Completed & merged to `main`):** Split `public/index.html` (`9,396` → `1,447` lines) into 13 strictly acyclic ES modules under `src/` (every file `< 1,500` lines), added zero-dep `scripts/bundle-modules.mjs`, updated `server.mjs`, `scripts/build-apk.sh`, `scripts/build-singlefile.mjs`, and `tests/evaluation.test.mjs` (`21/21` passing).
2. **Checkpoint B — `v2.7.0-beta` → `v2.7.1-beta` Unified 37-Mood Affective & Offline Core (Completed & merged to `main`):** Always-on 37-expression pool (Core 5 as Signature Desk Poses) + 13 voice clips, persistent `characterId`-namespaced VAD/GEW + 8-axis Plutchik decay/regulation engine (`17` acyclic ES modules, all `< 1,500` lines), bilingual EN+ID lexicon, 3-layer composable offline replies, compact `<= 180`-token `[tag]` mode + optional 2-pass Deep Appraisal, collapsible *"Inspect Mood State"* panel in `#memory-modal`, full 4-Line Spec custom 1-photo upload (`640×640` WebP safe crop, zero Alice traits on custom `refObj`, clean offline fallback, Alice voice fallback warning, complete slot isolation), persistent Drive-backed signing keystore, and `fix/v2.7-mobile-ux` (`Android versionCode 16`: native `AndroidBridge.saveBackupJson` + compact clipboard JSON, mobile keyboard-safe chat scroll, tolerant third-party API emotion parsing + local lexicon fallback; `29/29` passing tests).
   - **Queued Quick-Fix Branch (`fix/memory-and-reset-ux`, see [`BACKLOG.md`](./BACKLOG.md)):** `[P1]` Auto-memory explicit fact accuracy + local EN/ID self-intro detector, `[P2]` optional offline-chat persistence toggle, `[P2]` granular customizable Reset checklist, and `[P2]` versioned build output filenames.
3. **Checkpoint C — Integrate Validated Abyssal `v3` Modules:** Port `PortraitCacheManager` LRU, GLSL Window Sky/Rain shader, Zero-Warp Single-Mesh 2.5D shader, `Et` PBR enclosed room, desktop 60 FPS fill-rate + HDR-bypass fixes, and Rhodes/Reverb/Foley audio wired to the `v2.7.0` affective vector.
   - **Post-Checkpoint C Queued Branches (see [`BACKLOG.md`](./BACKLOG.md)):** `refactor/settings-ia` (reorganize UI controls/modals into Character, AI/APIs, Audio/Graphics, Memory/Backup) and `feat/character-studio-v2` (decouple Image Generation provider/key from Chat provider, manual expression pack uploads, vision auto-describe for headgear/traits/default Outfit 1, per-character outfits).
4. **Checkpoint D — Expansion:** Offline Pomodoro & Check-Ins → Offline-First PWA (Service Worker + Chrome Nano / WebLLM) → Multi-Location Worlds (Café + Outdoors) → Native Android LiteRT-LM.

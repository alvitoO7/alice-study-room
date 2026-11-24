# QA, Testing & Problem-Retrace Guide (`docs/QA_TESTING_GUIDE.md`)

> **Purpose:** Single source of truth for **how `alice-study-room` is tested**, what real-world bugs we hit across `v2.6.2` → `v2.9.0-beta.2`, **which test layer caught each bug**, and the **5-minute real-device QA protocol** to run before every Beat 4 merge.
> See [`PLAYBOOK.md`](./PLAYBOOK.md) for the Beat 0–5 workflow, [`AUDIT_GUIDE.md`](./AUDIT_GUIDE.md) for read-only audits, and [`DEVELOPER_FIELD_GUIDE.md`](./DEVELOPER_FIELD_GUIDE.md) for the engineering principles behind each lesson.

---

## 1. The 3-Layer Testing Pyramid (Know What Each Layer Can—and Cannot—Catch)

```mermaid
flowchart TB
    L3["Layer 3: Real-Device Human QA\n(Android APK + Desktop Chrome / Gemini Canvas)\nCatches: speaker/headphone EQ, touch/keyboard feel,\nbackdrop-filter flicker, WebView RAM, UX redundancy, visual taste"]
    L2["Layer 2: Headless Chrome + WebGL CDP Smoke\n(390x844 · 844x390 · 1440x900 via server.mjs)\nCatches: boot failures, missing CSS, console/AudioContext errors,\ncanvas CSS/backing mismatches, DOM overlap, focus guards"]
    L1["Layer 1: Automated Node Test Suite (npm test)\n(tests/evaluation.test.mjs — 42 tests as of v2.9.0-beta.2)\nCatches: state/backup regressions, API fallbacks, shader/engine math,\nfile-size & acyclic-graph guardrails, APK/HTML bundle integrity"]
    L1 --> L2 --> L3
```

| Layer | Speed | What It Proves | Blind Spots (Why It Is Never Enough Alone) |
| :--- | :---: | :--- | :--- |
| **1. `npm test` (`tests/evaluation.test.mjs`)** | ~1–2s | Pure logic, JSON/session migrations, third-party API parsing, LRU eviction, shader/composer invariants, `< 1,500`-line & acyclic-graph caps, APK + single-file bundle contents. | Mocked WebGL/Audio/DOM cannot detect GPU driver quirks, real CSS layout overlap, compositor flicker, or human UX feel. |
| **2. Headless Chrome + WebGL CDP** | ~15–30s | Real browser boot, extracted CSS loading (`app.css` + `tailwind.css`), zero console/page/AudioContext warnings, real `getBoundingClientRect()` geometry across `390×844` / `844×390` / `1440×900`, pointer drag & keyboard focus guards. | Software WebGL (SwiftShader) does not match real mobile GPU memory/thermals, Android WebView soft-keyboard (`visualViewport`) bounce, OS key-repeat choppiness, or real speaker acoustics. |
| **3. Real-Device Human QA** | ~5–10m | Real Android APK in-place upgrade, real touch/keyboard ergonomics, actual `350–450 MB` WebView RAM & 60 FPS feel, desktop iframe DPR stability, phone vs. headphone audio balance, visual/aesthetic taste, menu clarity. | Manual and unrepeatable unless every defect found here gets turned into a Layer 1 or Layer 2 regression test! |

> **Golden Rule:** Every real-device bug fixed on a Stabilization Pass **must** graduate down into a Layer 1 (`npm test`) or Layer 2 (CDP) check so it can never silently regress in a future Milestone.

---

## 2. Retraced Problem Ledger (`v2.6.2` → `v2.9.0-beta.2`)

Every major real-world problem encountered while building `alice-study-room`, how it was caught, its root cause, and the permanent test guarding it today:

### Milestone 1 (`v2.6.2`) — Modular Foundation
| Problem Encountered | Caught By | Root Cause & Fix | Permanent Guard |
| :--- | :--- | :--- | :--- |
| `~9,400`-line monolithic `public/index.html` made merges risky & fragile | Architecture Review | Split into acyclic ES modules under `src/` + zero-dep flat bundler (`scripts/bundle-modules.mjs`) | **Test 21** (`< 1,500` / `< 1,200`-line cap + acyclic graph + bundle parity) |
| Fresh session generated new Android debug keystore, blocking in-place APK update | Real Android Phone | Stored one persistent keystore in private Google Drive (`AliceStudyRoom-Signing/`) and documented restore steps in `CONTEXT.md` | **Test 10** (signed APK integrity) + `CONTEXT.md` keystore SHA-256 rule |

### Milestone 2 (`v2.7.0` → `v2.7.1-beta`) — Affective Core, 1-Photo Custom Characters & Mobile UX
| Problem Encountered | Caught By | Root Cause & Fix | Permanent Guard |
| :--- | :--- | :--- | :--- |
| `<a download>` on `blob:` URL silently failed on Android WebView; clipboard copy hit Android's truncation cap | Real Android Phone | Added native `AndroidBridge.saveBackupJson()` (`Downloads/AliceStudyRoom/`) + minified compact clipboard JSON (`buildCompactBackupJson`) | **Test 28** |
| Long chat messages & expanded chat view clipped at bottom under Android soft keyboard | Real Android Phone | Added `flex-1 min-h-0`, `computePortraitChatSheetLayout()`, keyboard-safe `kb-open` CSS, `overflow-wrap: anywhere`, double-pass scroll | **Test 29** |
| Third-party OpenAI proxies (`pawan.krd`) returned `422` or mangled/omitted `[emotion]` tags | Real API Testing | Added tolerant `extractAndStripEmotionTag()`, local affective lexicon fallback (`inferExpressionFromOnlineReply`), and `422`/empty retry | **Test 29** |
| Custom 1-photo character prompts leaked Alice's hair/eye/outfit traits | Real Device + Spec Review | Stripped hardcoded Alice traits from `refObj` generation path + isolated state by `characterId` + `640×640` safe crop | **Test 27** |
| Offline fallback replies polluted long-term memories & chat history | Real Usage | Strictly excluded `isFallback === true` turns from `memories`, `chatHistory`, and persisted `chatLog` | **Test 14** |

### Milestone 3 (`v2.8.0-beta` → `v2.8.0` / `vc20`) — Abyssal 3D Room, Shaders & Audio Engine
| Problem Encountered | Caught By | Root Cause & Fix | Permanent Guard |
| :--- | :--- | :--- | :--- |
| Desktop HiDPI fill-rate collapsed `< 30 FPS`; outer + FBO double MSAA wasted GPU | Real Desktop Monitor | Single-MSAA Filmic HDR composer (`antialias: false` on outer renderer), `2.2 MP` desktop pixel cap, hysteresis Dynamic DPR watchdog | **Tests 30, 32** |
| Mobile RAM ballooned to `450–600 MB` | Real Android Phone | Tuned mobile budgets: `10`-slot LRU (`6` Low-RAM), `1.45 MP` cap (`1.1 MP` Low-RAM), Tier 1 `2× MSAA`, `512` shadows / `256` PBR, no-mipmap `THREE.LinearFilter`, immediate Canvas2D release | **Tests 31, 36** |
| Outfit-swap freezes, rapid-pose black frames, laptop-tap stutter | Real Android Phone | Pre-uploaded textures via `renderer.initTexture(tex)` before swapping `uTexCurr`; removed shadow-map re-bakes & redundant geometry rebuilds on portrait swap; cancellable idle pre-warm | **Test 36** |
| Desktop Gemini Canvas blinked black inside iframe | Real Desktop Canvas | Queued DPR resizes (`pendingDprResize`) strictly before `composer.render()`, added `2s`/`6s` cooldowns + `0.05` deadband, capped desktop iframes at `2× MSAA`, skipped no-op `setSize()` | **Test 37** |
| Cave-like `4.5s` hall reverb; rain drowned out Rhodes on desktop speakers/headphones (hidden on phone speakers!) | Real Phone + Desktop Speakers | Replaced with cozy `0.85s` dorm reverb (`2.2 kHz` LP, `5–8%` voice wet); decoupled `musicMaster` & `rainMaster` buses; added `410 Hz` high-pass filter on rain | **Tests 34, 36, 37** |
| Curtains clipped windowsill; desk lamp self-shadowed; mug steam floated below rim | Real Device Visual QA | Moved curtain rod/drapes forward to `z = +0.185`; disabled `shadeOuter.castShadow` & angled lamp inward; spawned `depthTest: true` steam above rim `y = 0.922` with tap puff | **Tests 36, 37, 38** |
| Double-tapping 3D Wall Calendar on mobile auto-clicked "Monday" underneath finger; transparent portrait border blocked desk taps | Real Android Phone | Added `64×64` `alphaMask` raycast pass-through (`resolveInteractableHit`, excluding `aliceRimHalo`) + `450 ms` `armModalGhostClickGuard` | **Tests 36, 37** |
| Evicting GPU LRU portrait slot wiped `"Generated ✓"` status & wasted API calls | Real Gemini Canvas | Decoupled `PortraitCacheManager.generatedMap` from bounded VRAM LRU + multi-tier persistence (`IndexedDB` + `localStorage` + sandbox fallback) | **Test 38** |

### Hotfix `v2.8.1` (`vc21`) — Landscape Canvas & Mobile Nav Regression
| Problem Encountered | Caught By | Root Cause & Fix | Permanent Guard |
| :--- | :--- | :--- | :--- |
| Rotating phone to landscape left 3D room pinned to left half (~46%) with black right void & `~4.7×` vertical stretch | Real Android Phone | Initial boot called `renderer.setSize(w, h)` (default `updateStyle = true`), pinning portrait inline pixels onto `<canvas>`, while `resizeStudyRoom()` passed `false`. Fixed boot to `setSize(w, h, false)` so CSS `100%` owns display size | **Test 39** + CDP rotation check |
| Expression strip overlapped `#bottom-nav` in compact mobile landscape | Real Android Phone | `"Face & Pack"` wrapped onto 2 lines inside `max-width: 340px`, exceeding `#quick-expr-strip`'s `bottom: 52px`. Widened bar (`400px`), added `white-space: nowrap`, raised strip to `58px` | **Test 39** + CDP layout geometry check |
| Parallel coding session branched off stale `main` (`5f6523f`), hiding a Test 35 doc-wording mismatch until Advisor diff check | Advisor Real-Diff Audit | Added mandatory `git pull --ff-only origin main` & zero-copy-paste commit handoff rules in `AGENTS.md` | `AGENTS.md` + Test 35 updated |

### Milestone 4a (`v2.9.0-beta` → `v2.9.0-beta.2` / `vc23`) — Modularization, Settings IA, Mixer & Controls
| Problem Encountered | Caught By | Root Cause & Fix | Permanent Guard |
| :--- | :--- | :--- | :--- |
| `*Italic*` chat text flickered while dragging chat capsule handle | Real Device QA | `<em class="italic opacity-90">` spawned an isolated GPU transparency layer over `backdrop-filter: blur(14px)` during unthrottled `pointermove` height reflows. Replaced with RGBA text color (`text-amber-50/90`), `rAF`-throttled drag writes, `contain: layout paint` | **Test 42** + CDP drag check |
| Fixed 3-detent snap felt rigid; needed continuous drag + narrow landscape mode + no pill text label | Real Device QA | Free continuous drag persists exact height/width; tap-without-drag cycles presets (`compact/half/expanded` portrait; `narrow/standard/wide` landscape); removed visible `#chat-detent-label` | **Test 42** |
| Adding 4-tab `⚙️ Settings` without removing old Room/Chat/Voice controls felt redundant; `Character` tab was hollow redirects | Real Device QA | Renamed `#bottom-nav` to `👩🏻 Character`; streamlined `⚙️ Settings` to 3 real tabs (`Audio & GFX`, `AI & API`, `Memory & Data`); removed redundant Room/Chat-AI/Voice-slider controls while keeping Chat `🧠` Memory pill | **Test 42** |
| `2×2` Graphics Quality grid mixed `Auto` controller with `Lite/Balanced/Ultra` tiers | Real Device QA | Redesigned into master **`Auto-Optimize (60 FPS)`** toggle over a clean 3-segment **`[ Lite | Balanced | Ultra ]`** bar (dimmed when `Auto` is ON) | **Tests 40, 42** |
| Desktop `WASD`/Arrow camera orbiting felt choppy | Real Desktop QA | `keydown` stepped `camera.position` directly on OS key-repeat (`~500 ms` delay + discrete `5.7°` jumps), and `pointermove` called uncached `getBoundingClientRect()`. Moved to held-key `Set` + smooth `rAF`/`dt` velocity damping (`src/scene/keyboardOrbit.js`) + cached `canvasRect` | **Test 42** |
| Default volume balance felt inverted (`Music 50%` / `Voice 85%`) | Real Device Listening | Swapped fresh-boot defaults to `musicVolume: 0.85` (`85%`) and `voiceVolume: 0.50` (`50%`) | **Test 41** |
| Telemetry HUD lacked stutter visibility & GPU memory leak counter | Real Device QA | Added rolling 2s **worst-frame spike (`max ms`)** and replaced static `Shadows: Baked (1)` with **Render Res + GPU `Tex/Geo` count** | **Test 40** |

---

## 3. Repeatable 5-Minute Pre-Merge Real-Device QA Checklist (Beat 2 & 3)

Run this exact quick pass on **every** release candidate before giving the Beat 4 *"Merge & Tag"* sign-off:

### A. Android Phone APK (`dist/AliceStudyRoom-vX.Y.Z-vcN.apk`)
- [ ] **In-Place Install:** Installs cleanly over the previous release without uninstalling (proves Drive keystore parity).
- [ ] **Boot & Styles:** Opens cleanly with zero unstyled flash; first tap fades Lo-Fi music in cleanly (no double-toggle if tapping the audio button first).
- [ ] **Rotation & Layout:** Rotate **Portrait → Landscape → Portrait** — canvas fills `100%` immediately with zero stretching/black void, bottom nav stays single-line, and expression strip clears `#bottom-nav`.
- [ ] **Chat & Soft Keyboard:** Drag chat capsule smoothly (zero italic text flicker, holds dragged height/width on release), tap capsule to cycle presets (including `Narrow` landscape), open soft keyboard and confirm latest messages stay scrollable and unclipped.
- [ ] **3D Props & Ghost-Click Guard:** Tap Alice, mug (steam puff), lamp, fairy lights, and **double-tap 3D Wall Calendar** (confirm Schedule modal opens without auto-clicking Monday).
- [ ] **Settings, Quality & Audio:** Open `⚙️ Settings` — check all 3 tabs (`Audio & GFX`, `AI & API`, `Memory & Data`), toggle `Auto` quality ON/OFF, toggle Telemetry HUD (`FPS`, `max ms`, `Res`, `Tex/Geo`), verify Rain works with Music muted and Voice ducks Music cleanly.
- [ ] **Data Safety:** Test JSON Backup export (`Downloads/AliceStudyRoom/`) if persistence or schema changed.

### B. Desktop Chrome / Gemini Canvas (`dist/alice_study_room_vX.Y.Z.html`)
- [ ] **Zero-CDN Boot & Console:** Open built single-file `.html` (or Gemini Canvas), open DevTools (`F12`) → **0 console errors, 0 AudioContext warnings**.
- [ ] **Smooth Controls:** Drag mouse to orbit, hold `WASD` / Arrow keys & `+/-` to confirm silky `rAF`/`dt` motion; press `1`/`2`/`3`/`R`/`M`/`H`; then focus `#chat-input` and type `wasdrmh123` to confirm **zero shortcuts fire while typing**.
- [ ] **Audio Balance (Speakers / Headphones):** Play Rain + Lo-Fi Music + Voice together — confirm Rhodes stays clear (no muddy bass wash) and voice cues remain crisp.
- [ ] **Window Resize & Stability:** Resize browser window wider/narrower — confirm zero black blinks and zero canvas distortion.

---

## 4. Coding Session Automated Verification Standard (Layers 1 & 2)

Before pushing a branch for human QA, every coding session runs:
1. **Fresh `main` Sync:** `git fetch origin && git checkout main && git pull --ff-only origin main` (per [`AGENTS.md`](../AGENTS.md)).
2. **Build Both Targets:** `npm run build:singlefile && npm run build:apk` (verifying `apksigner` signature with persistent Drive keystore).
3. **Layer 1 (`npm test`):** `100%` green (`0` failed, `0` skipped) including new regression tests for every bug fixed or feature added, plus `< 1,500`-line (`< 1,200` target) & acyclic-graph checks.
4. **Layer 2 (Headless Chrome WebGL CDP via `server.mjs`):** Automated verification across `390×844` (mobile portrait), `844×390` (mobile landscape), and `1440×900` (desktop) confirming zero console/page/AudioContext errors, CSS loaded, canvas rect matches viewport, and interactive flows work.
5. **Zero-Copy-Paste Commit Handoff:** Record `npm test` count, max line counts, built artifact sizes, and CDP summary directly inside the pushed branch's commit message body (or Draft PR) so the Advisor can audit via `git fetch`.

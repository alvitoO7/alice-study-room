# Alice's Study Room (Mobile 2.5D Edition) — Project History, Design Rationale & Changelog

**Repository:** [`alice-study-room`](../CONTEXT.md) · **Current Release:** **`v2.10.3` (`versionCode 48`)** · **Verification Suite:** [`tests/evaluation.test.mjs`](../tests/evaluation.test.mjs) (**`89/89` release tests passing**)  
**Deliverables:** `dist/AliceStudyRoom-v<versionName>-vc<versionCode>.apk` · `dist/alice_study_room_v<versionName>.html`  
**Live Roadmap & Backlog:** [`CONTEXT.md`](../CONTEXT.md) · [`BACKLOG.md`](../BACKLOG.md)

---

## 1. Project Genesis & Core Design Philosophy

### 1.1 The Original Vision (`v1.0.0` Prototype)
Alice's Study Room began as an ambitious single-file HTML prototype (`alice_s_study_room_mobile_2_5d_edition.html`, `911 KB`, `4,682` lines) created for **Gemini Canvas**. The goal was to build a cozy, tactile virtual dorm study room where an AI companion—**Alice**, a witty Indonesian undergraduate student with a jet-black bob, blunt bangs, winged eyeliner, and ruby-crimson eyes—sits at her desk to study, chat, react emotionally, and take 9:16 selfies with the user.

### 1.2 The Core Architectural Bet: Why "2.5D Billboard" Instead of Full 3D?
A pivotal early design decision was how to render Alice inside a Three.js 3D room on mobile hardware:
- **The Problem with Full 3D Characters on Mobile WebGL:** Fully rigged 3D avatars (glTF/VRM with skeletal facial blendshapes, hair physics, and cloth simulation) are heavy to download, expensive on mobile GPUs, hard to customize with a user's own reference photo, and frequently suffer from stiff "uncanny valley" facial expressions.
- **The 2.5D Solution:** Render the **study room in true 3D** (desk, warm lamp, fairy lights, steaming ceramic tea mug, bookshelves, window sky, dust motes, and orbiting camera), while rendering **Alice as a curved 2.5D chroma-keyed portrait billboard** (`createCurvedPortraitGeometry()` in [`src/shaders/alice25DShader.js`](../src/shaders/alice25DShader.js)) that:
  1. **Curves gently in 3D space** (`PlaneGeometry` deformed along a parabolic Z-curve) so orbiting the camera feels dimensional rather than paper-flat.
  2. **Relights dynamically** (`updateAliceRelighting()` in [`src/scene/studyRoomV2.js`](../src/scene/studyRoomV2.js)) to match the 3D room's atmosphere (Evening Decompress, Morning Focus, Weekend Golden Hour) and active lights (desk lamp + fairy lights).
  3. **Breathes and moves procedurally** via emotion-driven kinetics (`breatheRate`, `breatheAmp`, `tilt`, `droop`, `shake`, `hop`, and single-mesh GPU expression crossfading).
  4. **Supports live AI Face Lock** (`generateExpressionPortrait()` in [`src/character/portraitController.js`](../src/character/portraitController.js)) by generating studio portraits against a pure `#00FF00` green screen (or `#FF00FF` magenta screen for the green sweater) and stripping the background in real time via a flood-fill + spill-suppression chroma-key pipeline (`processPortraitCutout()` in [`src/character/portraitPipeline.js`](../src/character/portraitPipeline.js)).

---

## 2. Evolutionary Timeline at a Glance

```mermaid
flowchart TD
    V1["v1.0.0: Gemini Canvas Single-File Prototype (4.7k lines, 37 Red Portraits)"] --> E0["Phase 0: Technical Evaluation & 10-Point Audit"]
    E0 --> V20["v2.0.0 (vc 1-2): Hardened Core, Zero-CDN Bundle, Node Proxy & Native Android APK"]
    V20 --> V21["v2.1.0 (vc 3-4): Complete 148-Portrait Offline Wardrobe (4 Outfits x 37 Moods)"]
    V21 --> V22["v2.2.0 (vc 5-6): Persistent Session & Long-Term Memory System (SharedPreferences)"]
    V22 --> V23["v2.3.0 (vc 7-8): Multi-Provider AI (Gemini / OpenAI / Claude / Ollama) + Native HTTP Bridge"]
    V23 --> V24["v2.4.0 (vc 9): 20 Saved API Profiles + Offline Reply Memory Isolation"]
    V24 --> V25["v2.5.0-2.5.3 (vc 10-11): Rich-Text Chat, 3D Wall Clock & Calendar, Feathered Sunbeam & Auto-Schedule"]
    V25 --> V26["v2.6.0-2.6.2 (vc 12-14): 13-Clip Voice Pack, 1:1 Landmark Framing, JSON Backup, Landscape & ES Modularization"]
    V26 --> V27["v2.7.0-2.8.1 (vc 15-21): 37-Mood VAD/Plutchik Core, Custom 1-Photo Companions, Abyssal 3D Room, HDR & Dorm Reverb"]
    V27 --> V29["v2.9.0-2.9.1 (vc 24-30): <1,200-Line UI Split, Quality Tiers, 4-Bus Mixer, .zip/PNG Pack Bridge & Decoupled Image Gen"]
    V29 --> NEXT["v2.9.2+ (Milestones 4c-8): Universal Sheets, Character Studio v2, Living Companion, Room v2 & Local LLMs"]
```

---

## 3. Chronological Changelog & The Thought Behind Every Milestone

### Phase 0 — Initial Evaluation & Architectural Audit (original session artifact `evaluation.md` — not stored in repo)
Before writing new features, the original `v1.0.0` prototype was audited statically and in headless Chromium.
- **Key Findings:**
  1. **Silent API Failures & 4xx Retry Bug:** Client errors (`HTTP 400/401/403`) were thrown inside the retry `try` block and caught by the backoff loop, wasting ~7 seconds retrying fatal auth errors before silently substituting a canned regex reply—leaving users unaware the AI was offline.
  2. **Substring Regex False Positives:** [`inferMood()`](../public/index.html) lacked word boundaries (`\b`), causing `"What's new?"` to match `ew` (`disgust`), `"I made dinner"` to match `mad` (`anger`), and `"I won't"` to match `won` (`ecstasy`).
  3. **Mobile GPU & Battery Drain:** A shadow-casting `PointLight` rendered a 6-face cubemap shadow every frame (7 total shadow passes per frame), `preserveDrawingBuffer: true` penalized mobile tile GPUs, and the WebGL loop ran at 60 FPS even when idle or backgrounded.
  4. **Hard CDN & Canvas Lock-In:** Blocking `cdn.tailwindcss.com` or `jsDelivr` broke the page completely, and `const apiKey = ""` only functioned inside Gemini Canvas.
  5. **Accessibility & UX Gaps:** Pinch-zoom was locked out (`user-scalable=no`), fonts dropped to `8–11px`, 67 of 68 buttons lacked ARIA attributes, rain audio loops stacked on rapid toggle, and `"Thursday Evening (Now)"` was hardcoded in the schedule.

---

### `v2.0.0` (`versionCode 1–2`) — Production Hardening, Zero-CDN Bundle & Native Android APK
- **What Changed:**
  - **Asset Extraction & Dual Build Pipeline:** Extracted 38 base64 images (~74% of HTML size) into `public/assets/`, created a zero-dependency Node.js server & Gemini proxy ([server.mjs](../server.mjs)), and built [build-singlefile.mjs](../scripts/build-singlefile.mjs) to compile back to a standalone single-file HTML whenever needed.
  - **Zero-CDN Vendor Bundle:** Compiled Tailwind CSS locally (`public/vendor/tailwind.css`) and vendored Three.js r160 + `OrbitControls` (`public/vendor/three/`) so the app boots 100% offline.
  - **All 10 Evaluation Fixes:** Fast-fail on non-429 4xx errors + `Retry-After` + `AbortController` timeouts ([`fetchGeminiWithBackoff()`](../public/index.html)); honest `Offline Mode` badge + toast; `\b` word-bounded regexes in [`inferMood()`](../public/index.html); rain-loop token cancellation in [`MobileCozyAudio`](../public/index.html); removal of point-light shadows + single static shadow bake (`renderer.shadowMap.autoUpdate = false`); `visibilitychange` render/audio pause + idle frame throttling; full WCAG ARIA roles, `:focus-visible`, `>=12px` typography, and `prefers-reduced-motion`.
  - **Standalone Signed Android APK:** Created a custom native Android WebView wrapper ([MainActivity.java](../android/java/com/alicestudyroom/app/MainActivity.java), [build-apk.sh](../scripts/build-apk.sh)) serving bundled assets from `https://appassets.androidplatform.net/` with native gallery selfie saving (`MediaStore` → `Pictures/AliceStudyRoom/`), native file chooser, hardware Back navigation, and `AndroidBridge` API key support (including Vertex AI Express `AQ.` key auto-failover).
- **The Thought Behind It:**
  > To move beyond a fragile browser demo, the app needed a **single source of truth (`public/index.html`)** that compiles cleanly into both a **zero-CDN native Android APK** and a **single-file HTML**, while treating mobile battery life and user trust (never faking online AI replies silently) as first-class requirements.

---

### `v2.1.0` (`versionCode 3–4`) — Full 148-Portrait Offline Wardrobe (4 Outfits × 37 Expressions)
- **What Changed:**
  - Expanded prebuilt offline portraits from 37 (Red Turtleneck only) to **148 WebP portraits** (`4 outfits × 37 expressions`) in `public/assets/portraits/`:
    1. **Red Turtleneck** (`37` portraits, `#00FF00` chroma key)
    2. **Cream Cardigan** (`37` portraits, `#00FF00` chroma key)
    3. **Denim Jacket** (`37` portraits, `#00FF00` chroma key)
    4. **Forest Green Sweater** (`37` portraits, `#FF00FF` magenta chroma key to prevent green sweater erosion)
  - Wired [`PREBUILT_OUTFIT_PORTRAITS`](../public/index.html) and [`hydratePrebuiltRedPortrait()`](../public/index.html) so all 4 outfits load instantaneously offline across both 5-Core and 32-Plutchik modes.
- **The Thought Behind It:**
  > In `v1.0–2.0`, switching Alice's outfit to Cream, Denim, or Green degraded her from a photorealistic 2.5D portrait to a fallback 2D canvas drawing unless the user spent 37 live Gemini Image API calls per outfit. Pre-generating and bundling all 148 portraits made wardrobe changes and schedule outfit transitions instant, free, and 100% offline.

---

### `v2.2.0` (`versionCode 5–6`) — Persistent Session & Long-Term Memory System (`🧠 Alice's Memory`)
- **What Changed:**
  - Built a dual-backed storage layer ([`storageGet()`](../public/index.html), [`storageSet()`](../public/index.html)) that writes atomically to both `localStorage` and Android native `SharedPreferences` (`AndroidBridge.getPersistentItem` / `setPersistentItem`).
  - Added **Long-Term Memory extraction & management** ([`addMemories()`](../public/index.html), [`buildMemoryPromptBlock()`](../public/index.html)): Alice automatically extracts 0–2 concise third-person facts (`new_memories`) when the user shares lasting personal details (name, major, exams, hobbies, favorites), deduplicating near-identical entries up to 40 memories.
  - Added the **🧠 Alice's Memory & Session** modal (`#memory-modal`) allowing users to view, manually teach (`+ Add`), delete individual memories, toggle Auto-Remember, clear chat while keeping memories, or reset all data.
  - Added time-aware welcome-back greetings ([`formatTimeAway()`](../public/index.html)).
- **The Thought Behind It:**
  > A companion app lives or dies by continuity. Having Alice remember your name, what exam you're studying for, and how you left the desk lamp last night transforms her from a stateless chatbot into a persistent companion. Backing storage with Android `SharedPreferences` ensures memories survive even if Android WebView clears browser cache.

---

### `v2.3.0` (`versionCode 7–8`) — Multi-Provider AI Engine & Native CORS-Free Android HTTP Bridge
- **What Changed:**
  - Replaced the Gemini-only chat pipeline with a **3-Provider AI Engine** ([`callActiveChatModel()`](../public/index.html)):
    1. **Google Gemini** (`gemini-3-flash-preview`, `gemini-2.5-flash`, `gemini-2.5-pro`, or any custom model + image model).
    2. **OpenAI-Compatible APIs** ([`resolveOpenAICompatRequest()`](../public/index.html)) with 1-tap presets for **OpenAI, OpenRouter, Groq, DeepSeek, and local Ollama** (`http://127.0.0.1:11434/v1`), plus automatic retry without `response_format` if a custom model returns `HTTP 400`.
    3. **Anthropic Claude** ([`resolveAnthropicRequest()`](../public/index.html)).
  - Added [`AndroidBridge.httpPostJsonAsync()`](../android/java/com/alicestudyroom/app/MainActivity.java) in Java so the Android APK executes cross-origin API requests natively on a background thread pool without browser CORS restrictions.
  - Built the **🤖 AI Model & Provider Settings** modal with Temperature, Max Output Tokens, Custom Persona/Language Instructions, and a live **Test Connection** latency checker.
- **The Thought Behind It:**
  > Free or single-provider API keys hit quota limits (`HTTP 429`), and many users prefer specific roleplay models on OpenRouter, ultra-fast inference on Groq, Claude Sonnet, or local models via Ollama. Moving the HTTP transport into Java `HttpURLConnection` on Android eliminated CORS headaches permanently.

---

### `v2.4.0` (`versionCode 9`) — Saved API Profiles & Offline Reply Memory Isolation
- **What Changed:**
  - Added **📁 Saved API Profiles** ([`saveCurrentAsAiProfile()`](../public/index.html), [`applyAiProfileById()`](../public/index.html)): users can save up to 20 named configurations (e.g., *"Gemini Default"*, *"OpenRouter RP"*, *"Groq Fast"*, *"Local Ollama"*), each preserving its own dedicated API key, endpoint, model, and parameters for 1-tap switching.
  - **Strict Offline Reply Isolation:** Updated [`sendChatMessage()`](../public/index.html) and [`saveSessionState()`](../public/index.html) so offline fallback replies (`parsed.isFallback === true`) are **never** written to `state.memories`, `state.chatHistory`, or persisted `state.chatLog`.
- **The Thought Behind It:**
  > First, users initially thought saving a profile only bookmarked the model name while sharing one global key; binding the API key *inside* each profile made 1-tap provider switching seamless. Second, when an API call failed offline, saving the canned fallback reply into `chatHistory` caused the real LLM to imitate canned one-liners once it came back online and wasted precious memory slots.

---

### `v2.5.0–v2.5.3` (`versionCode 10–11`) — Expanded Rich-Text Chat, 3D Wall Clock & Calendar Station, Feathered Sunbeam & Auto-Schedule
- **What Changed:**
  - **Expanded Multi-Line Rich-Text Chat:** Replaced the single-line `<input>` with an auto-resizing multi-line `<textarea>` (`Enter` = newline, `Ctrl/Cmd+Enter` or Send button = submit), added the `⤢` Expand Chat view toggle, and built [`formatChatRichText()`](../public/index.html) + a formatting toolbar supporting `**bold**`, `*italic/action*`, `~~strikethrough~~`, `` `inline code` ``, and line breaks with strict XSS HTML escaping.
  - **Physical 3D Wall Clock & Wall Calendar Station:** Built an interactable 3D analog Wall Clock (`wallClockGroup` with live hour/minute hands) paired side-by-side with a dynamic 3D tear-off Wall Calendar (`wallCalendarMesh` rendering live month, weekday, date number, and schedule slot onto a 2D canvas texture) on the upper-left back wall (`wallTimeStationGroup`, interactable `'time_calendar'`).
    - **Single-tap:** Alice looks up and speaks the current time, full date, and what she's working on ([`buildTimeAndDateSpeechLine()`](../public/index.html)).
    - **Second tap within 5.5s:** Opens the full **📅 Weekly Schedule** modal.
  - **Automated Clock-Driven Weekly Schedule:** Added [`syncAutoSchedule()`](../public/index.html) (checked every 15s and on tab resume) so Alice automatically transitions her outfit, room atmosphere, and mood across Morning (`05:00–16:59`), Evening (`17:00–04:59`), and Weekend (`Sat/Sun 05:00–16:59`) slots while respecting manual overrides until the next schedule boundary.
  - **Visual Polish:** Replaced the harsh, untextured rectangular window sunbeam box with a soft radial- and vertical-feathered gradient texture ([`createSunShaftTexture()`](../public/index.html)), restored the missing `<span class="toggle-thumb"></span>` knobs on toggle switches, and iteratively tuned the wall decorations + clock/calendar placement away from the window frame based on live device screenshots.
- **The Thought Behind It:**
  > Companion chat naturally involves multi-paragraph messages and `*roleplay action cues*`. On the 3D side, putting a digital clock pill in the top HUD crowded small phone screens; turning the clock and calendar into **physical 3D objects hanging on Alice's study room wall** decluttered the UI and rewarded users for exploring the 3D space.

---

### `v2.6.0–v2.6.2` (`versionCode 12–14`) — Emotion Voice Pack System, Shoulder-Locked `1:1` Framing, JSON Backup & Universal Landscape Mode
- **What Changed:**
  1. **Alice Emotion Voice Pack System (13 Bundled Clips → 37 Emotion Slots + Custom Pack Upload):**
     - Processed, silence-trimmed, and loudness-normalized (`-15.4..-19.2 dB` mean) all 13 user-provided vocal cues from `alice_sound.zip` (`annoyance`, `cozy`, `disgust`, `ecstasy`, `excited`, `fear`, `happy`, `joy`, `sadness`, `serenity`, `surprise`, `thinking`, `warm`, `122.6 KB` total) into `public/assets/voices/`.
     - Built [`resolveVoiceSlot()`](../public/index.html) and [`MobileCozyAudio.playEmotionVoice()`](../public/index.html) with **37 unique emotion slots** (falling back cleanly to the 13 core clips via [`VOICE_FALLBACK_MAP`](../public/index.html)), subtle pitch jitter (`±2.5%`), 650 ms spam protection, and smooth Lo-Fi radio ducking.
     - Converted `#sheet-face` into a 2-tab **Face & Voice Studio** (`🔒 Face & Pack` | `🎙️ Voice Pack`) with a Chat-header mute button (`🔊`/`🔇`), volume slider, multi-file **Upload Pack** (auto-matching filenames/aliases via [`matchVoiceFilenameToKey()`](../public/index.html)), per-slot preview/upload/reset, IndexedDB persistence, and Android WebView multi-file `audio/*` picker support.
  2. **Shoulder-Locked Portrait Normalization & Widened `1:1` Framing:**
     - Outpainted all 4 cropped `happy` portraits (`happy.webp`, `cream_happy.webp`, `denim_happy.webp`, `green_happy.webp`) to square `512×512` (`1:1`) so Alice's raised peace-sign hand and elbow are never cut off.
     - Built [`measurePortraitLandmarks()`](../public/index.html) and [`computeNormalizedPortraitTransform()`](../public/index.html) inside [`processPortraitCutout()`](../public/index.html) to measure Alice's head crown, upper-head width, and bilateral shoulder line directly from the alpha mask and lock every portrait onto a canonical `1:1` (`640×640`) canvas (collapsing shoulder vertical variance across all 148 portraits from `32.5%` down to `2.3%` with zero floating torsos).
  3. **Portable Memory/Session JSON Export & Import + Native Gemini Canvas HTML Mode (`v2.6.1`):**
     - Added **Export JSON (`⬇`)**, **Import File (`⬆`)**, and a collapsible **Copy / Paste Backup JSON (Canvas-safe)** panel inside `#memory-modal` ([`buildBackupPayload()`](../public/index.html), [`importBackupJson()`](../public/index.html)).
     - Configured [build-singlefile.mjs](../scripts/build-singlefile.mjs) to inline all 148 portraits + 13 voice MP3s and set `data-canvas-only="true"` (`const apiKey = ""`) so the single-file HTML runs natively on Gemini Canvas with a streamlined **✨ Gemini Canvas AI** modal while the APK retains full multi-provider settings.
  4. **Universal Side-by-Side Landscape Layout for PC, Tablet & Mobile (`v2.6.2`):**
     - Added [`isSideBySideLandscape()`](../public/index.html), [`getLandscapeSheetWidthPx()`](../public/index.html), `body.landscape-side` + `body.landscape-mobile` CSS rules, and horizontal camera framing in [`getResponsiveCameraPreset()`](../public/index.html) so any landscape screen (PC monitor, tablet, or rotated phone) docks the active menu on the right while keeping Alice centered and directly interactive on the left.
- **The Thought Behind It:**
  > - **Why Vocal Cues over Full TTS?** We evaluated browser `speechSynthesis`, cloud TTS, and custom voice cloning (ElevenLabs/XTTS). Full TTS is either robotic offline or costly/complex online, and even short phrases get repetitive if replayed verbatim on every turn. Short, expressive non-verbal vocal cues (*"hmph"*, *"hehe"*, *"wah!"*, *"hmm..."*) feel natural every time, work 100% offline in `122 KB`, and pair with custom user uploads just like Face Lock.
  > - **Why Landmark Normalization?** AI-generated portraits naturally vary in zoom and crop height, causing Alice to "jump" or shrink when changing expressions. Measuring her actual head width and bilateral shoulder expansion from the cutout mask aligns all 148 portraits mathematically at cutout time.
  > - **Why Universal Landscape?** Both mobile landscape and PC desktop windows have wide aspect ratios (`width > height`); docking menus on the right half prevents UI sheets from covering Alice's face on PC and phone alike.

---

## 4. Complete Release & Version Summary Table

| Version | Android `versionCode` | Key Milestone Summary | Automated Tests |
|---|---|---|---|
| **`v1.0.0`** | — *(Canvas HTML)* | Original 4,682-line Gemini Canvas prototype (3D study room, 2.5D curved billboard, 37 red portraits, 5-mood & 32-Plutchik wheel, Lo-Fi synth, 9:16 selfie) | — |
| **`v2.0.0`** | `1–2` | Full evaluation hardening: extracted assets, Node proxy (`server.mjs`), zero-CDN local Tailwind/Three.js bundle, 4xx fast-fail + timeouts, word-bounded regexes, WCAG ARIA/zoom, static shadow bake, and standalone signed Android APK | `10 / 10` |
| **`v2.1.0`** | `3–4` | Complete 148-portrait offline wardrobe (`4 outfits × 37 expressions`: Red, Cream, Denim, and Magenta-keyed Green Sweater) | `10 / 10` |
| **`v2.2.0`** | `5–6` | Persistent session & long-term memory system (`🧠 Alice's Memory` modal, auto-extraction, deduplication, time-away greetings, Android `SharedPreferences` bridge) | `11 / 11` |
| **`v2.3.0`** | `7–8` | Multi-provider AI engine (Gemini, OpenAI-compatible/OpenRouter/Groq/DeepSeek/Ollama, Anthropic Claude) + CORS-free Java `httpPostJsonAsync` bridge | `12 / 12` |
| **`v2.4.0`** | `9` | Up to 20 Saved API Profiles (with per-profile keys & 1-tap switching) + strict exclusion of offline fallback replies from memory/history | `14 / 14` |
| **`v2.5.0–2.5.3`** | `10–11` | Expanded multi-line rich-text chat (`**bold**`, `*italic*`, `~~strike~~`, `` `code` ``), physical 3D Wall Clock & Calendar station, feathered window sunbeam, and automated weekly schedule | `16 / 16` |
| **`v2.6.0`** | `12` | 13-clip bundled Voice Pack mapped across 37 emotion slots + custom Voice Pack Studio, shoulder-locked `1:1` portrait normalization, outpainted `happy` portraits, and mobile landscape mode | `19 / 19` |
| **`v2.6.1`** | `13` | Portable Memory/Session JSON Export & Import (File + Canvas-safe Copy/Paste) + native Gemini Canvas-only HTML mode (`data-canvas-only="true"`) | `20 / 20` |
| **`v2.6.2`** | `14` | Universal side-by-side landscape layout extended to all landscape viewports (PC monitors, tablets, and mobile phones) | `20 / 20` |
| **`v2.7.0–v2.8.1`** | `15–21` | Milestone 2 & 3: 37-Mood VAD/Plutchik affective core, 1-photo custom companions, enclosed Abyssal 3D room, 10/10 Window Sky & Rain shader, Single-MSAA HDR composer, dorm reverb, and landscape canvas resize fix | `39 / 39` |
| **`v2.9.0`** | `24` | Milestone 4a: `<1,200`-line UI/CSS modularization, 3-tab Settings hub, Auto/Lite/Balanced/Ultra presets, `Key H` Telemetry HUD, 4-bus Audio Mixer, continuous free-drag chat capsule, and smooth `rAF`/`dt` desktop orbit | `42 / 42` |
| **`v2.9.1`** | `30` | Milestone 4b: Enduring auto-memories + EN/ID self-intro safety net, opt-in offline persistence, granular Reset checklist, tuned `love` dyad, `.zip`/PNG Card/`ALICEPACK1` outfit-scoped 2-dropdown export modal + `AndroidBridge` clipboard, unified HTML/APK AI Settings (`data-canvas-fallback`), decoupled Image Provider, slot-first companions, and smooth `OrbitControls.update()` transitions | `54 / 54` |
| **`v2.9.2`** | `33` | Milestone 4c: `<1,200`-line headroom splits (`scenePropsAndVisuals.js`, `sessionBackup.js`, `sheetAndShortcutBindings.js`), universal shared-size draggable sheets (`Chat`/`Character`/`Room`) + 1-click pill cycling & portrait+landscape camera shift, HUD cleanup + `Offline`-only badge + `?` Quick Guide with moved `Inspect Mood State`, non-destructive `Remove Photo` + double-tap slider reset + expanded desktop shortcuts, `19.5:9` ultrawide FOV compensation + swivel chair + clock curtain clearance + desk tuck, 1:1 pre-Abyssal `THREE.Sprite` mug steam, One UI squircle-safe Adaptive Icons, 2-tap Laptop & Notebook props, `z-[80]` selfie save banner, EN/ID auto-memory recovery, crackle-free APK audio & Nov 2026 Gemini 4 / Nano Banana 2 Lite defaults | `60 / 60` |
| **`v2.9.3`** | `36` | Milestone 4d: Legacy-phone `Lite` fill-rate mode (`body.gfx-lite` zero-blur, `0.50 MP` / `0.65×` DPR mobile cap, shadows & 3 secondary `PointLight`s off, 2-octave `windowSkyShader`), Lite WebAudio DSP bypass (`src/audio/audioBuffers.js` split, bypassing `ConvolverNode` FFT & audio-rate `rainFilter` LFO), Desktop `Auto` tier step-down (`< 48 FPS`), always-on `> 5s` Idle `30 FPS` pacing (`OrbitControls` `'end'` + `< 4px` mouse jitter guard) + `🔋 Lock 30 FPS Cap` with real measured `displayEwmaMs` telemetry, export-pack `⏳ Exporting...` double-tap lock, and delicate idle wisps vs. lush tap mug steam | `63 / 63` |
| **`v2.10.0`** | `39` | Milestone 5a: Character Studio v2 — `packAndAiBindings.js` split & fresh-clone `npm test` decoupling (`test:release` `STRICT_DIST_TESTS=1`), per-character `outfits[]` CRUD (`Signature` + 4 editable/deletable classics on custom companions, `IndexedDB` orphan-outfit auto-recovery), optional 1-shot vision auto-describe (headwear lock + `#FF00FF` green auto-switch), border-quartile + BFS enclosed-loop cutout + pre-transparent PNG pass-through, unified `Portrait Packs` hub (`⬆ Import Pack` `.zip`/`alPk`/loose images + RFC 1951 `DEFLATE` `zipInflateRaw.js` + `Starter Prompt Kit`), Gemini 4/3.x `thinkingLevel: 'LOW'` + `8192` token floor (`MAX_TOKENS` fix), and overlap-free `480×480` Plutchik wheel | `75 / 75` |
| **`v2.10.1`** | `43` | Milestone 5b: Soul & Continuity — Expression-First Emotion Engine (`expressionMapper.js`, 15 Expressive Styles + 5–8 pose shortlists + 37-key escape hatch, 11 audit bug fixes + EN/ID offline parity, `cozy` fatigue pose fix, per-turn conversational decay + echo-guard + `extremeKeyGate` breaking multi-turn `grief` locks), locked Marlowe, BC / Yogyakarta canon Alice Bio Card + `bioCardMicro` (custom companions blank), 4 Trait Sliders (`65/55/55/50` default) + Flexible Agency (`personaAndMemoryUI.js`), and independent per-tier Pin-protected Memory quotas (`Core 16 / Pref 24 / Note 40 = 80`, Cloud prompt cap `<= 24`, compact `<= 180` tokens, lossless `v2.10.0` migration) | `81 / 81` |
| **`v2.10.2`** | `46` | Micro-Milestone 5b.2: Full Character Bundle `.zip` (`characterBundleZip.js`, `alice-character-bundle-v1` bundling `profile.json`, `outfits[]`, `bioCard`, `traitSliders`, optional `memories.json` with `16/24/40` pruning, `reference.*`, `voices/*`, and `portraits/*` incl. built-in Alice's 148 prebuilt WebPs with IndexedDB override precedence), built-in `alice` collision protection (`Alice (Imported)`), Option A unified Export modal & single smart `⬆ Import` button, legacy `5a` Portrait Pack `.zip` compatibility, and strict ES-module `node --check` flat-bundle syntax gate in `scripts/bundle-modules.mjs` + Test `85` | `85 / 85` |
| **`v2.10.3`** | `48` *(Current)* | Milestone 5c: 4-Preset Symmetrical Time Loop (`daylight`, `golden_hour`, `blue_hour`, `night` with zero new GLSL branches via blended `uModeWeights`, `resolveAudioModeProfile()` audio adaptation & lossless `'morning'`/`'weekend'`/`'evening'` migration), idle-safe 60s **Auto Real Clock vs. Lock Time** (zero idle wake on no-op ticks, discrete shadow re-bake), character-agnostic Weekly Schedule (`scheduleResolver.js`, both `alice`-only gates lifted), `1×/2×/3×` **Photo Mode** (`photoModeUI.js`, `720×1280` / `1080×1920` / `1440×2560`, `Lite` `2×` cap, framing presets + zoom/pan nudge), and refreshed `server.mjs` Gemini 4/3.x `ALLOWED_MODELS` | `89 / 89` |

---

## 5. Current Codebase Map (`v2.10.3`)

- **[`public/index.html`](../public/index.html)** (`759` lines) & **[`public/styles/app.css`](../public/styles/app.css)** (`974` lines) — Lean semantic HTML shell + extracted glassmorphism/layout stylesheet (`< 1,200`-line guardrail enforced).
- **[`src/`](../src/)** (`53` strictly acyclic ES modules, all `< 1,090` lines) — Modular runtime organized into `src/affective/` (including `expressionMapper.js`), `src/ai/`, `src/audio/` (including `src/audio/audioBuffers.js`), `src/character/` (including `characterBundleZip.js`, `scheduleResolver.js`), `src/engine/`, `src/scene/`, `src/shaders/`, and `src/ui/` (including `personaAndMemoryUI.js`, `photoModeUI.js`, entry point [`src/main.js`](../src/main.js)).
- **[`public/assets/portraits/`](../public/assets/portraits/)** & **[`public/assets/voices/`](../public/assets/voices/)** — 148 pre-generated chroma-keyed WebP portraits (`4 outfits × 37 expressions`) + 13 loudness-normalized Alice vocal cue MP3s (`122.6 KB` total).
- **[`public/vendor/`](../public/vendor/)** — Precompiled `tailwind.css` + local Three.js r160 ES modules (`zero` runtime CDN dependency).
- **[`android/`](../android/)** — Native Android APK wrapper ([`MainActivity.java`](../android/java/com/alicestudyroom/app/MainActivity.java) providing `AndroidBridge` for `SharedPreferences`, CORS-free `httpPostJsonAsync`, `MediaStore` selfie saving, `saveBackupJson` / `saveZipToDownloads`, native clipboard read/write, and `.zip`/`.png`/image/audio file pickers) + One UI safe-zone Adaptive Icons across `mdpi`–`xxxhdpi`.
- **[`scripts/bundle-modules.mjs`](../scripts/bundle-modules.mjs)**, **[`scripts/build-singlefile.mjs`](../scripts/build-singlefile.mjs)** & **[`scripts/build-apk.sh`](../scripts/build-apk.sh)** — Zero-dependency flat ES bundler (with strict `node --check` ESM parse gate) and reproducible builders emitting versioned `dist/AliceStudyRoom-v<ver>-vc<code>.apk` and `dist/alice_study_room_v<ver>.html` (`data-canvas-fallback="true"`).
- **[`tests/evaluation.test.mjs`](../tests/evaluation.test.mjs)** — `89` automated unit, architectural guardrail, and bundle-verification tests.
- **[`CONTEXT.md`](../CONTEXT.md)** & **[`BACKLOG.md`](../BACKLOG.md)** — Canonical active build baseline, technical guardrails, and live Milestone `1–8` + `## Idea Pool` queue.

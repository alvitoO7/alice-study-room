# Human QA & Problem-Retraced Testing Guide (`docs/QA_TESTING_GUIDE.md`)

> **Purpose:** Your hands-on **Human Testing Handbook** built directly from every real-device bug report across `v2.6.2` → `v2.10.3`. Every test below (`HT-01` – `HT-23`) maps a real problem you previously hit to the exact **step-by-step action** and **Pass/Fail check** on your Android phone and PC.
> See [`PLAYBOOK.md`](./PLAYBOOK.md) for Beat 0–5 workflow, [`AUDIT_GUIDE.md`](./AUDIT_GUIDE.md) for read-only audits, and [`DEVELOPER_FIELD_GUIDE.md`](./DEVELOPER_FIELD_GUIDE.md) for engineering lessons.

---

## 1. Quick Selector: Which Human Tests Should You Run?

| Release Type | Time | Run These Tests |
| :--- | :---: | :--- |
| **Tiny Hotfix / Targeted Fix** | ~2–3 min | `HT-01`, `HT-02`, `HT-03`, `HT-04` + the specific `HT-##` for the changed area |
| **Milestone Release Candidate (e.g. `v2.10.3`)** | ~8–10 min | Full pass **`HT-01` → `HT-23`** across Android APK + Desktop `.html` / Canvas |
| **Milestone 5c (`v2.10.3`) Primary Focus** | ~4–5 min | `HT-01`, **`HT-23`** |

> **Why Human Testing Still Matters (3-Layer Pyramid):**
> - **Layer 1 (`npm test`, `89+` tests):** Proves logic, migrations, API fallbacks, LRU/shader math, `< 1,200`-line & acyclic-graph caps, and bundle contents.
> - **Layer 2 (Headless Chrome WebGL CDP across `390×844` / `844×390` / `1440×900`):** Proves real boot, CSS loading, zero console/AudioContext errors, and bounding-box geometry.
> - **Layer 3 (This Guide — Real Phone + PC):** The **only** layer that catches real Android WebView RAM/thermals, soft-keyboard bounce, `backdrop-filter` flicker, touch ghost-clicks, speaker vs. headphone acoustics, smooth feel, and UX clutter.

---

## 2. Step-by-Step Human Testing Methods (Compiled From Your Real Bug Reports)

### Station A — Install, Boot & First-Touch Audio *(Android APK + Desktop `.html`)*

#### `HT-01` — In-Place Android APK Upgrade
- **Originating Bug Report:** Fresh session generated a new Android debug keystore, blocking in-place updates over `v2.6.2`. *(Automated guard: Test 10)*
- **How to Test:** Tap the new `AliceStudyRoom-vX.Y.Z-vcN.apk` on your phone **without** uninstalling the previous version.
- **Pass Criteria:** Android offers **Update** cleanly (zero signature conflict), and all prior chats, memories, API profiles, and custom characters remain intact.

#### `HT-02` — Styled Boot & First-Gesture Music Autoplay
- **Originating Bug Report:** Extracting `app.css` risks unstyled APK boots; WebView `AudioContext` autoplay policy + double-toggle risk when default Music is ON. *(Automated guards: Tests 21, 41)*
- **How to Test:**
  1. Cold-launch the app and tap an empty spot in the 3D room as your **first gesture**.
  2. Force-close, relaunch, and tap the top-right **`🎵` Audio button** directly as your **first gesture**.
- **Pass Criteria:** App boots fully styled (zero unstyled flash); test (1) smoothly fades Lo-Fi music ON at default volume; test (2) turns music OFF cleanly in a single tap (never toggles ON→OFF or OFF→ON twice).

---

### Station B — Orientation, Rotation & Responsive Layout *(Android APK + Desktop)*

#### `HT-03` — Portrait → Landscape → Portrait Canvas Scaling
- **Originating Bug Report (`v2.8.1`):** Rotating phone to landscape left the 3D room pinned to the left ~46% of the screen with a black void on the right and `~4.7×` vertical stretch (`renderer.setSize` boot inline style trap). *(Automated guard: Test 39)*
- **How to Test:** Boot in **Portrait** → rotate phone to **Landscape** → pause 1 second → rotate back to **Portrait**. On PC, drag the browser window narrow ↔ wide.
- **Pass Criteria:** 3D room fills `100%` of the viewport edge-to-edge immediately in every orientation—zero right-side black void, zero stretched Alice/clock, zero black flash.

#### `HT-04` — Compact Landscape Bottom Bar & Expression Strip Clearance
- **Originating Bug Report (`v2.8.1`):** `"Face & Pack"` wrapped onto 2 lines in phone landscape, causing `#quick-expr-strip` to overlap the top of `#bottom-nav`. *(Automated guard: Test 39)*
- **How to Test:** In phone **Landscape** with all sheets closed, inspect the bottom navigation bar and the expression pill strip above it.
- **Pass Criteria:** All 4 nav buttons (`Chat`, `Character`, `Room`, `Selfie`) stay strictly **single-line**, with clear breathing room between the expression strip and `#bottom-nav`.

---

### Station C — Chat Capsule Drag, Rich Text & Soft Keyboard *(Android APK + Desktop)*

#### `HT-05` — Dynamic Capsule Drag, Tap-to-Cycle & Italic Flicker Test
- **Originating Bug Report (`v2.9.0-beta`):** Dragging the chat capsule made `*italic*` text flicker (`opacity-90` over `backdrop-filter`); fixed 3-detent snap felt rigid; landscape needed a narrower right-side preset; pill text label (`Compact/Half/Full`) looked noisy. *(Automated guard: Test 42)*
- **How to Test:**
  1. Open **Chat** and ensure a visible message has `*italic action*`, `**bold**`, and `~~strike~~`.
  2. Grab the top capsule pill and **drag slowly up & down** (Portrait) and **left & right** (Landscape); release at an arbitrary mid-height / mid-width.
  3. Close & reopen Chat, then **tap** the capsule (without dragging) 3 times in a row in Portrait and 3 times in Landscape.
- **Pass Criteria:**
  - Zero shimmer or flicker on `*italic*` text while dragging.
  - Releasing a drag holds the **exact dragged size** (and remembers it on reopen).
  - Tapping cycles `Compact → Half → Full` (Portrait) and **`Narrow → Standard → Wide`** (Landscape).
  - Clean capsule bar only (no visible `"Compact / Half / Full"` text next to the pill).

#### `HT-06` — Android Soft Keyboard & Long-Message Scroll
- **Originating Bug Report (`v2.7.1-beta`):** Long chat replies and expanded chat view got clipped at the bottom when the Android soft keyboard opened. *(Automated guard: Test 29)*
- **How to Test:** In Android **Portrait**, have 2–3 long multi-paragraph messages in Chat, tap the message box to raise the soft keyboard, type 3 lines (`Enter` = newline), and scroll the chat log up and down.
- **Pass Criteria:** `#bottom-nav` tucks away cleanly, the input bar sits neatly above the keyboard, and scrolling reaches the very last line of the newest message with zero clipping.

---

### Station D — 3D Room, Hitboxes, Controls & Performance *(Android APK + Desktop/Canvas)*

#### `HT-07` — Rapid Outfit Swap, Pose Cycling & Laptop Tap Stutter
- **Originating Bug Report (`v2.8.0-beta`):** Switching outfits froze the UI, rapid pose taps flashed black frames, and tapping the laptop stuttered due to shadow-map re-bakes. *(Automated guard: Test 36)*
- **How to Test:** Rapidly tap 5 different expressions on the quick ribbon, switch through all 4 outfits (`Red → Cream → Denim → Green`), and tap the 3D Laptop on the desk.
- **Pass Criteria:** Crisp `~150 ms` crossfades with **zero black frames**, **zero UI hang**, and smooth prop reactions.

#### `HT-08` — Transparent Portrait Hitbox Pass-Through & Calendar Double-Tap Ghost-Click
- **Originating Bug Report (`v2.8.0-beta` / `beta.3`):** Transparent portrait rim blocked desk prop taps; double-tapping the 3D Wall Calendar on mobile opened Weekly Schedule and immediately auto-clicked **"Monday"** underneath your finger. *(Automated guards: Tests 36, 37)*
- **How to Test:**
  1. Tap 3D props sitting near Alice's outline (lamp, coffee mug, laptop, wall clock).
  2. Quickly **double-tap** the 3D Wall Calendar on your phone touchscreen.
- **Pass Criteria:** (1) Taps in transparent space around Alice pass cleanly to the 3D prop behind her. (2) Double-tapping the calendar opens the Weekly Schedule modal cleanly **without** auto-selecting Monday.

#### `HT-09` — 3D Room Visual Craft (Curtains, Desk Lamp, Mug Steam, Window Rain)
- **Originating Bug Report (`v2.8.0-beta`):** Curtains clipped through the windowsill; desk lamp pointed backward and self-shadowed its bulb; mug steam spawned below the rim; daytime rain lacked exterior streaks/overcast mood. *(Automated guards: Tests 36, 37, 38)*
- **How to Test:** Orbit left/right around the window and desk in **Evening + Rain ON** and **Morning + Rain ON**, then tap the ceramic coffee mug.
- **Pass Criteria:** Curtains hang cleanly in front of the windowsill; desk lamp aims inward lighting the desk cleanly; subtle idle steam rises strictly *above* the mug rim and billows cleanly on tap; exterior falling rain streaks & atmosphere look cohesive in both night and day modes.

#### `HT-10` — Desktop Orbit Smoothness, Keyboard Focus Guard & Canvas Iframe Stability
- **Originating Bug Report (`v2.8.0-beta.3` & `v2.9.0-beta`):** Desktop Gemini Canvas blinked black inside iframes; desktop `WASD`/Arrow orbiting felt choppy due to OS key-repeat steps. *(Automated guards: Tests 37, 42)*
- **How to Test:** Open `dist/alice_study_room_vX.Y.Z.html` in PC Chrome (and/or Gemini Canvas) with DevTools (`F12`) open:
  1. Drag mouse smoothly around the room, then **hold** `W`/`A`/`S`/`D`, Arrow keys, and `+`/`-`; tap `1`/`2`/`3`/`R`/`M`/`H`.
  2. Click inside the **Chat input** (and inside a **Settings** text input) and type `wasdrmh123`.
  3. Resize the browser window slowly & quickly.
- **Pass Criteria:**
  - Mouse and held-key orbiting glides smoothly at 60 FPS (zero 500 ms repeat stutter or stepped jumps).
  - Typing `wasdrmh123` inside any text field or open modal triggers **zero** camera/audio/HUD shortcuts.
  - **0 console errors, 0 AudioContext warnings, 0 black blinks** during iframe rendering or window resizing.

#### `HT-11` — Graphics Quality (`Auto` Switch), Telemetry HUD & Mobile RAM
- **Originating Bug Report (`v2.8.0` & `v2.9.0-beta`):** Mobile RAM doubled to `450–600 MB`; `2×2` Quality grid felt clunky; Telemetry HUD lacked worst-spike visibility & GPU memory count. *(Automated guards: Tests 30, 31, 36, 40)*
- **How to Test:**
  1. Open `⚙️ Settings → Audio & GFX`. Confirm **`Auto-Optimize (60 FPS)`** starts ON and dims `[ Lite | Balanced | Ultra ]` while highlighting the active resolved tier.
  2. Toggle `Auto` OFF, switch `Lite → Balanced → Ultra`, then back to `Auto`.
  3. Enable **Engine Telemetry HUD** (`Key H` on desktop), orbit + swap 5 expressions for ~10s, and inspect readings (check Android App Info / Memory if testing major rendering changes).
- **Pass Criteria:** Instant clean switch across `Lite` (Direct) and `Balanced`/`Ultra` (HDR) with zero black screen; Telemetry HUD displays live `FPS`, avg + rolling 2s **`max ms`** spike, render **`Res`** + DPR/MSAA, draw calls, **`Tex/Geo`** count, and bounded LRU (`≤ 10` mobile / `≤ 6` Lite / `≤ 18` desktop); mobile RAM stays near `~350 MB` (`Lite`) / `~450 MB` (`HDR`).

---

### Station E — Audio Mix & Cross-Device Acoustics *(Phone Speakers + PC Speakers/Headphones)*

#### `HT-12` — 4-Bus Mixer Independence, Defaults & Phone-vs-Desktop EQ
- **Originating Bug Report (`v2.8.0-beta` & `v2.9.0-beta`):** `4.5s` hall reverb sounded like a cave; rain sounded fine on phone speakers but drowned out Rhodes on desktop speakers/headphones; `50%/85%` Music/Voice defaults felt inverted. *(Automated guards: Tests 34, 37, 41)*
- **How to Test:**
  1. Check fresh-boot slider defaults: **Lo-Fi Music `85%`**, **Companion Voice `50%`**, **Rain `70%`**, **Foley `75%`**.
  2. Test independent buses: **(a) Music OFF + Rain ON**, **(b) Music ON + Rain OFF**, **(c) switch Lo-Fi Channels**.
  3. Trigger a Voice line (tap Alice or send chat) while Lo-Fi Music + Rain play, listening on **both phone speakers AND desktop speakers/headphones**.
- **Pass Criteria:** Rain and Music toggle/scale independently; Voice cleanly ducks Music with a short cozy dorm reverb (no cave echo); on desktop speakers/headphones, Rhodes piano rings clearly over the high-passed rain.

---

### Station F — Menu Clarity, Characters, Cache & Backups *(Android APK + Desktop Canvas)*

#### `HT-13` — Menu De-Duplication & Zero-Redundancy Scan
- **Originating Bug Report (`v2.9.0-beta`):** Adding 4-tab `⚙️ Settings` without removing old Room/Chat/Voice buttons created triple redundancy and a hollow `Character` redirect tab. *(Automated guard: Test 42)*
- **How to Test:** Tap through all 4 bottom tabs (`Chat`, `Character`, `Room`, `Selfie`) and top-right **`⚙️ Settings`**.
- **Pass Criteria:**
  - `⚙️ Settings` opens directly to **3 real tabs** (`Audio & GFX`, `AI & API`, `Memory & Data`) with zero hollow redirect tabs.
  - `Room` contains only Atmosphere, Room Props, Camera Presets, and Weekly Schedule.
  - `Chat` header keeps `🔊`, **`🧠` Memory**, and `✕` (no duplicate `🤖`).
  - `Character` (renamed from `Face & Pack`) has no duplicate Voice Volume slider inside its Voice tab.

#### `HT-14` — Custom 1-Photo Isolation & Generated-Portrait LRU Persistence
- **Originating Bug Report (`v2.7.0` & `v2.8.0`):** Custom photo generation leaked Alice's hair/eyes; GPU LRU eviction wiped `"Generated ✓"` status in Gemini Canvas and forced redundant regeneration. *(Automated guards: Tests 27, 38)*
- **How to Test:** Switch to/add a custom 1-photo character (verify zero Alice traits, isolated chat/memories, voice fallback warning). If generating `> 10` expressions on mobile/Canvas, reload the app and tap an earlier generated expression.
- **Pass Criteria:** Custom character stays strictly isolated; evicted/reloaded generated expressions remain marked **`"Generated ✓"`** with warm thumbnails and re-hydrate on demand with **zero extra API calls**.

#### `HT-15` — Offline Memory Isolation & Third-Party API Fallback
- **Originating Bug Report (`v2.4.0` & `v2.7.1-beta`):** Offline replies polluted long-term memories; third-party proxies (`pawan.krd`) returned `422` or omitted/mangled `[emotion]` tags. *(Automated guards: Tests 14, 29)*
- **How to Test:** (1) Disconnect internet (or clear API key), send a chat message, then check `⚙️ Settings → Memory & Data`. (2) If testing a third-party OpenAI-compatible API, send a chat message and check Alice's expression & bubble text.
- **Pass Criteria:** Offline replies show `"Offline reply"` badge and add **zero** entries to Memories or persisted Chat History; third-party replies still update Alice's mood cleanly and never leak raw control tags into visible chat text.

#### `HT-16` — Native Android JSON Backup, Compact Copy & Dual-Mode 9:16 Selfie
- **Originating Bug Report (`v2.7.1-beta` & `v2.8.0`):** `<a download>` on `blob:` silently failed on Android WebView; clipboard truncated huge backups; 9:16 selfie needed to work in both HDR and Direct/Lite modes. *(Automated guards: Tests 28, 33)*
- **How to Test:** On Android APK:
  1. Open `⚙️ Settings → Memory & Data` → tap **Export JSON** (verify file appears in `Downloads/AliceStudyRoom/` with zero photos/API keys), then test **Copy JSON** → **Load Pasted**.
  2. Enter **Selfie** mode in `Auto`/`Balanced` (HDR) AND in `Lite` (Direct), snap a 9:16 photo, and tap **Save to Gallery**.
- **Pass Criteria:** Backup saves cleanly to `Downloads/AliceStudyRoom/` and imports cleanly via clipboard paste; 9:16 selfie captures sharply (zero blank/black image) in both HDR and Lite modes and saves to `Pictures/AliceStudyRoom/`.

#### `HT-17` — Gemini Mobile App / Canvas Bridge, 2-Dropdown Export Modal, Landmark Lock & Auto-Memory
- **Originating Bug Report (`v2.9.1-beta` – `beta.5`):** `Copy Pack` inside hidden modal copied `0` chars; Gboard truncated pasted chips at `20,000` chars; dynamic multi-part button walls pushed `✕` off-screen; Selfie lacked visible save toast (`z-58` behind `z-60` modal); center loader blocked Alice; offline replies spliced raw 3rd-person memories; over-strict `ONLY/NEVER` prompt muted auto-memories. *(Automated guards: Tests 43–54)*
- **How to Test:**
  1. **Custom Companion + `Remove Photo` + Pack Progress:** Create a companion slot (`➕ New Companion`), attach 1 photo (`🖼️ Appearance & Poses`), verify **`Remove Photo`** clears only that slot's photo without switching back to Alice, and verify `#portrait-loader` stays top-left during `Quick Starter (5)`.
  2. **2-Dropdown Pack Export & Bridge:** Tap **⬇ Export Pack** → verify clean **Outfit Scope + Export Method** 2-dropdown modal (`max-h-[85dvh]`), copy 1 outfit (`≤ 37` poses) on Gemini mobile app → **`📥 Paste Pack`** in APK (1-tap via `AndroidBridge.getClipboardText()`), or `.zip` / `.png` Card for multi-outfit packs.
  3. **Memory & Offline Grammar:** Share a personal fact online (e.g. name, major, favorite drink) and check `🧠` memory count increments; go offline and verify natural second-person memory phrasing.
- **Pass Criteria:** Clean scrollable 2-dropdown modal; 1-tap APK clipboard import; non-destructive `Remove Photo`; steady `1:1` head/shoulder landmarks; visible Selfie save confirmation; natural offline phrasing and responsive online auto-memory capture.

#### `HT-18` — Universal 3-Sheet Resize, HUD/`?` Quick Guide, Slider Reset, `19.5:9` Framing, Fluffy Steam & 2-Tap Props
- **Originating Bug Report (`v2.9.2-beta.1`):** Portrait sheet resize didn't shift camera; first pill tap after free-drag took 2 clicks; Chat `Narrow` landscape header overlapped `#chat-mode-badge`; `19.5:9` phone landscape wide-angle FOV stretched off-center Alice; chair stayed static on orbit; `gl_PointSize` clamped mug tap-puff; wafer-thin Notebook/speech-bubble made 2-tap props inconsistent. *(Automated guards: Tests 55–57+)*
- **How to Test:**
  1. **3-Sheet Drag & 1-Click Pill Cycle (Portrait + `19.5:9` Landscape):** Drag `Chat`, `Character`, and `Room` handles to custom sizes, then tap each capsule pill **once** (verify 1-click preset jump every time, camera shifts smoothly in *both* portrait & landscape, and `Chat` header never overlaps in Landscape `Narrow`).
  2. **HUD, `?` Quick Guide, Shortcuts & Slider Reset:** Tap top-left `Alice's Room` pill (opens `?` Quick Guide & Companion switcher; `📸` lives only in `#bottom-nav`; `🌙` & Chat `🧠` intact). Double-tap / double-click any modified Audio/AI/Cutout slider (`↺` snaps to default). On PC, test `P`/`Space`, `C`, `/`, `K`, `O`, `,`, `L`, `F`, `N`, `V`, `?`, `Esc` (and type those letters inside `#chat-input` to confirm zero misfires).
  3. **3D Staging, Chair Swivel, Fluffy Steam, Adaptive Icon & 2-Tap Props:** Compare Alice's proportions in `19.5:9` phone landscape against her `Character` thumbnails; orbit left/right watching the desk tuck, swivel chair, and wall clock clearance from the curtain; tap the **Coffee Mug** (billowing pre-Abyssal puff), double-tap **Laptop** (`💻 Study Desk`) and **Notebook** (`📓 Schedule & Study Log`), and check the **Samsung One UI launcher icon** for zero squircle crop.
- **Pass Criteria:** Smooth 1-tap preset cycling & camera framing in both orientations; zero `Narrow` badge overlap; natural `19.5:9` proportions & subtle chair swivel; lush billowing mug steam above the rim; reliable 2-tap Laptop & Notebook modals; clean squircle-safe launcher icon.

#### `HT-19` — Legacy-Phone `Lite` Fill-Rate, Lite Audio DSP Bypass, Desktop `Auto` Step-Down & Idle `30 FPS` Pacing
- **Originating Bug Report (`v2.9.3-beta.1` – `beta.3`):** 2017 Galaxy A5 (`Mali-T830`) stuttered in `Lite` despite low RAM (fragment-shader bound by `backdrop-filter` glass, shadows & 4-octave sky FBM); Rain ON caused audio crackle (`ConvolverNode` + audio-rate `rainFilter` LFO starving the CPU); Telemetry HUD showed a hardcoded `30 FPS` during idle; a Windows `40 Hz` panel read `20 FPS` idle; double-tapping **⬇ Export Pack** fired twice. *(Automated guards: Tests 61–63)*
- **How to Test:**
  1. **Legacy Phone `Lite`:** On the oldest available Android phone, set `⚙️ Settings → Audio & GFX` to `Auto` OFF → **`Lite`**, enable Telemetry HUD, orbit + swap 5 expressions with **Rain ON** and Lo-Fi playing for ~30s.
  2. **Idle Pacing & Honest Telemetry:** Stop touching the screen/mouse for `> 5s` and watch HUD FPS; then touch/orbit once. Toggle **`🔋 Lock 30 FPS Cap`** ON and OFF.
  3. **Desktop `Auto` Step-Down:** On an integrated-GPU laptop with `Auto` ON, keep the room busy (orbit) for ~10s while watching the resolved tier.
  4. **Export Lock & Steam:** Double-tap **⬇ Export Pack**, then compare the idle mug steam with a mug tap.
- **Pass Criteria:** `Lite` glass panels are opaque (no blur), there are no shadows, and both visuals and audio stay smooth and crackle-free with Rain ON. Idle HUD shows a **measured** FPS (≈ `30`, or an `rAF` divisor such as `20` on a `40 Hz` panel) and wakes to full FPS instantly on input. Desktop `Auto` steps down to `Balanced` once under sustained `< 48 FPS` and never ping-pongs back. Export shows `⏳ Exporting...` and fires only once. Idle steam is delicate wisps; a tap produces a lush puff.

#### `HT-20` — Character Studio v2 (`outfits[]` CRUD, Unified `⬆ Import Pack`, `gemini-4-hydrogen` Online Chat & Overlap-Free Plutchik Wheel)
- **Originating Bug Reports (`v2.10.0-beta` – `beta.3`):** Pre-update custom companion portraits disappeared; external `DEFLATE` `.zip` packs hung or missed `#00FF00` cutout; `gemini-4-hydrogen` hit `MAX_TOKENS` thinking-token starvation and fell back to `"Offline reply"`; Plutchik wheel labels/dyads overlapped and `max-w-[330px]` was missing from precompiled `tailwind.css`. *(Automated guards: Tests 64–75)*
- **How to Test:**
  1. **Wardrobe & Orphan Recovery:** Open **Character**, confirm new custom companions start with `Signature` + 4 editable/deletable classics (`Red Turtleneck`, `Cream Cardigan`, `Denim Jacket`, `Green Sweater`), and pre-update custom companions auto-recover saved portraits.
  2. **Unified `Portrait Packs` Hub:** Tap `⬆ Import Pack` inside **Portrait Packs** and import both a `DEFLATE` `.zip` pack (e.g. `#00FF00` green-screen PNGs under `portraits/orange/*.png`) and loose pose images; confirm `#00FF00` keys out cleanly and `Orange Outer` auto-activates.
  3. **`gemini-4-hydrogen` Chat & Plutchik Wheel:** Send a chat message with `gemini-4-hydrogen` (verify online reply, not Offline fallback), then open **Character → Appearance & Poses** on Portrait + Desktop to verify zero overlapping text/dyads (`<= 330px` on PC) and crisp taps on `Aggressiveness` + `Admiration`.
- **Pass Criteria:** Custom outfits persist cleanly, `.zip` and loose pose imports both succeed with chroma cutout, `gemini-4-hydrogen` replies online cleanly, and all 32 Plutchik labels/dyads render without overlap.

#### `HT-21` — Soul & Continuity (Multi-Turn Grief Recovery, `cozy` Pose, Canon Bio Card, 4 Trait Sliders & `16/24/40` Pinned Memory)
- **Originating Bug Reports (`v2.10.1-beta` – `beta.3`):** Low-valence fatigue blocked `'cozy'` pose; placeholder Alice Bio Card lacked locked Marlowe, BC / Yogyakarta canon; single shared memory pool risked `core`/`preference` evicting `situational` notes; sequential neutral/topic-shift turns stayed locked in `grief` after `"I am heartbroken and exhausted"`. *(Automated guards: Tests 76–81)*
- **How to Test:**
  1. **Multi-Turn Offline Recovery (Zero Resets):** With no API key, send `"I am heartbroken and exhausted"` → `"What exam do we study tomorrow?"` → `"I am so tired tonight"` → `"Good morning! Ready to study?"`.
  2. **Bio Card & Custom Isolation:** Open **Character → Bio Card** on Alice (verify Yogyakarta / Marlowe, BC / Counseling & Affective Lab canon), then switch to a custom companion (verify all 4 fields start blank).
  3. **Trait Sliders & Double-Tap Reset:** Open **Settings → Mood Inspector**, move the 4 sliders (`Warmth`, `Energy`, `Calmness`, `Sensitivity`), verify `Custom` badge appears, then double-tap each slider to snap back to **`65 / 55 / 55 / 50`**.
  4. **Per-Tier Memory Quotas & Pin Protection:** Open **Settings → Memory & Data**, verify readout `Core X/16 · Pref Y/24 · Note Z/40` (`T / 80`), toggle `📌 Pin` on a note, and confirm `v2.10.0` JSON backups import losslessly.
- **Pass Criteria:** Turn sequence resolves **`😭 Grief` → `🤔 Thinking` → `☕ Cozy` → `✨ Excited`/`Warm`/`Happy`** with no grief lock; Alice Bio Card shows Marlowe/Yogyakarta canon with zero bleed onto custom companions; sliders reset to `65/55/55/50`; memory tier counts and pins persist cleanly.

#### `HT-22` — Full Character Bundle (`.zip`), Option A Unified Export/Import & Single-File `.html` Boot Verification
- **Originating Bug Reports (`v2.10.2-beta` – `beta.2`):** Duplicate top-level `bytesToDataUrl` caused a `SyntaxError` inside flat-bundled `dist/alice_study_room_*.html` (`"Required libraries did not load."`); built-in Alice bundle export skipped her 148 prebuilt WebP portraits; duplicate bundle button row cluttered `#portrait-packs-card`. *(Automated guards: Tests 82–85)*
- **How to Test:**
  1. **Single-File `.html` Boot:** Open `dist/alice_study_room_v2.10.2.html` directly in a desktop browser (or Gemini Canvas) with DevTools open.
  2. **Option A Unified Export Modal:** Open **Character → Portrait Packs**, verify only `⬇ Export`, `⬆ Import`, `📥 Paste Pack`, and `📜 Starter Prompt Kit (.zip)` appear, tap `⬇ Export`, and toggle **Export Type** between `Full Character Bundle (.zip)` (default-OFF `Include Memories`) and `Portrait Pack (Poses Only)`.
  3. **Built-in Alice Bundle & Collision Protection:** Export built-in Alice as a Full Character Bundle `.zip` (with `Include Memories` OFF, then optionally ON), then tap `⬆ Import` with that `.zip` and reload.
  4. **Legacy `5a` Portrait Pack Compatibility:** Tap `⬆ Import` with a legacy `5a` Portrait Pack `.zip`.
- **Pass Criteria:** Single-file `.html` boots cleanly with zero library banner or `SyntaxError`; built-in Alice remains untouched while `Alice (Imported)` receives all 148 prebuilt poses + reference photo offline across reload; legacy `5a` Portrait Packs still load poses onto the active companion without creating a duplicate slot.

#### `HT-23` — 4-Preset Time Loop (+ Blue Hour), Auto Real Clock vs. Lock Time, Character-Agnostic Schedule & `1×/2×/3×` Photo Mode
- **Originating Scope (`v2.10.3-beta` / `vc47`):** Lighting `"Weekend"` conflated day-of-week with sunset light; custom companions were gated out of automatic schedule ticking; Photo Mode lacked bounded `1×/2×/3×` resolution tiers and framing controls; `server.mjs` rejected Gemini 4 calls. *(Automated guards: Tests 86–89)*
- **How to Test:**
  1. **4 Lighting Presets & Lock Time:** Open **Room**, tap through **Daylight / Golden / Blue Hr / Night** (and top-right mode icon), then tap **🔒 Lock Time → 🕒 Auto Real Clock**.
  2. **Character-Agnostic Weekly Schedule:** Switch to a custom companion with a custom outfit & Bio Card, then open **Weekly Schedule** from **Room** or the 3D Wall Calendar.
  3. **Photo Mode `1× / 2× / 3×` & Framing:** Tap bottom-nav **📸 Photo** (or press `P`), test **Portrait / Desk / Wide** + zoom/orbit nudges + `↺`, and capture PNGs at `1×` (`720×1280`), `2×` (`1080×1920`), and `3×` (`1440×2560`).
  4. **`Lite` Mode `2×` Cap:** Switch Graphics Quality to **Lite** (or Low-RAM) and re-enter **Photo Mode**.
- **Pass Criteria:** **Blue Hour** renders cobalt-violet twilight with Lamp + Fairy ON; **Golden Hour** renders warm amber with Lamp OFF / Fairy ON; **Auto Real Clock** snaps to the real clock window without waking `30 FPS` idle pacing on no-op ticks; custom companion schedule uses only its own `outfits[]` / `bioCard` with zero Alice bleed; `1×/2×/3×` PNGs save cleanly and **`Lite`** caps `3×` to **`2×` (`1080×1920`)** with the `Lite 2× max` note.

---

## 3. Coding Session Pre-Handoff Standard (Layers 1 & 2)

Before pushing any branch for your Human QA pass above, every coding session must complete:
1. **Fresh `main` Sync:** `git fetch origin && git checkout main && git pull --ff-only origin main` (per [`AGENTS.md`](../AGENTS.md)).
2. **Dual Target Builds:** `npm run build:singlefile && npm run build:apk` (signed via Drive keystore `AliceStudyRoom-Signing`, `apksigner` v2+v3 verified).
3. **Layer 1 (Dual Test Suites):**
   - **Fresh-clone check:** `ALICE_DIST_DIR_OVERRIDE=/tmp/empty-alice-dist npm test` (`0` failed; skips only unbuilt `dist/*` assertions).
   - **Strict release check:** `npm run test:release` (`STRICT_DIST_TESTS=1`, **`100%` passing, `0` failed, `0` skipped**) including new regression tests, `< 1,090`-line acyclic module caps, and Test `85` flat-bundle ESM `node --check`.
4. **Layer 2 (3-Viewport WebGL CDP + Built Single-File `.html` Boot):** Verified across `390×844`, `844×390`, and `1440×900` **AND** live Headless Chrome boot of `dist/alice_study_room_v*.html` (`booted: true`, `hasLibError: false`, `overflowX: false`, `0` console/page/AudioContext errors).
5. **Zero-Copy-Paste Commit Handoff:** Record BOTH the 5-bullet engineering summary (`npm test` / `test:release` counts, max module line counts, artifact sizes, CDP + built-`.html` boot) **and the 3–6 atomic Human QA steps** inside the pushed commit message body (and print both directly in chat).

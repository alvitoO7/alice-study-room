# Alice's Study Room — Historical `v2.7.0+` Architecture Spec *(Archived Reference)*

> [!WARNING]
> **Historical Design Archive (Do Not Use as Live Task Queue):** Milestones 1–4b (`v2.6.2` → `v2.9.1`) from this spec are already shipped, and remaining Offline PWA / WebLLM / LiteRT-LM work is tracked in **Milestone 8**. Always read [`../CONTEXT.md`](../CONTEXT.md) and [`../BACKLOG.md`](../BACKLOG.md) as the **sole live source of truth**.

**Original Baseline When Written:** `v2.6.2` (`versionCode 14` · `20/20` tests)  
**Core Files:** [`public/index.html`](../public/index.html) · [`scripts/build-singlefile.mjs`](../scripts/build-singlefile.mjs) · [`scripts/build-apk.sh`](../scripts/build-apk.sh) · [`MainActivity.java`](../android/java/com/alicestudyroom/app/MainActivity.java) · [`server.mjs`](../server.mjs) · [`tests/evaluation.test.mjs`](../tests/evaluation.test.mjs)

> [!IMPORTANT]
> **Consolidated Canonical Plan (Pre-Implementation Freeze):** All parallel R&D branches (including validated rendering modules from `abyssal-v3-modules.zip`) are consolidated into this single `alice-study-room` thread. All open design decisions are resolved below, and four zero-rewrite architectural guardrails are locked in before coding begins.

---

## 0. Finalized Decisions & Locked-In Architectural Rules

### 0.1 Finalized Design Decisions
1. **Mood UI Visibility:** Place the **8-Axis Mood Meter + Personality Archetype Selector** inside a collapsible **"Inspect Mood State"** panel inside `#memory-modal`, keeping the main 3D HUD completely clean and uncluttered.
2. **Finalized Execution Sequence:**
   - **Step 0 (Pre-`v2.7.0` Modularization + Abyssal Rendering Integration):** Split [index.html](file:///home/antigravity/alice-study-room/public/index.html) (`~9.4k` lines) into clean ES modules (`src/affective/`, `src/scene/`, `src/shaders/`, `src/audio/`, `src/ai/`, `src/character/`) and integrate validated Abyssal rendering modules while keeping `20/20` tests, `build-apk.sh`, and `build-singlefile.mjs` green.
   - **Phase 1 (`v2.7.0`):** Unified Always-On 37-Expression Pool + Character-Agnostic Affective Engine (VAD/GEW + 8-Axis Plutchik Decay + Composable Offline Brain + Collapsible "Inspect Mood State" in `#memory-modal`).
   - **Phase 2A (Offline Activities — formerly Phase 5):** Built-in Pomodoro / Focus Timer synced to 3D desk clock & affective vector + guided one-tap emotional check-ins.
   - **Phase 2B (Offline PWA — formerly Phase 2):** Service Worker precaching + `manifest.json` + Multi-Provider Web Unification (leaving Gemini Canvas cleanly).
   - **Phase 3 (In-Browser Local AI):** Dedicated Web Worker WebLLM (`WebGPU`) + Chrome Built-In Prompt API (`LanguageModel` / Gemini Nano).
   - **Phase 4 (Native Android Local AI):** Android Gradle migration + LiteRT-LM (`.litertlm` / `.task`, Google AI Edge Gallery ecosystem) + streaming `AndroidBridge`.

### 0.2 Four Zero-Rewrite Architectural Guardrails

#### Rule 1 — Modular ES Architecture First (Step 0)
Before adding `v2.7.0` features, decompose the monolithic `~9,400`-line [index.html](file:///home/antigravity/alice-study-room/public/index.html) into clean, independently testable ES modules under `src/`:

```text
src/
├── affective/   # VAD/GEW bilingual analyzer, 8-axis Plutchik decay/regulation, dyad/pose mapper, prompt translator, composable offline replies
├── scene/       # Enclosed 3D room shell(s), lighting/sky, wall clock & calendar, interactable props, responsive landscape/portrait camera, performance-tier hook
├── shaders/     # Validated GLSL shaders & optional HDR/post-processing pipeline (from abyssal-v3-modules.zip) with low-RAM bypass
├── audio/       # MobileCozyAudio Web Audio Lo-Fi synth, 37-slot Voice Pack engine, IndexedDB custom pack store (scoped by characterId)
├── ai/          # Multi-provider adapters (Gemini, OpenAI-compat, Claude, Canvas-only, Ollama, future WebLLM & LiteRT-LM), Saved Profiles, dual prompt profiles
└── character/   # Character registry, characterId-scoped persistence & JSON backup, chroma-key + shoulder-locked 1:1 landmark normalizer, VRAM LRU cache, Face-Lock generator
```

- **Build & Test Continuity Contract:**
  - [evaluation.test.mjs](file:///home/antigravity/alice-study-room/tests/evaluation.test.mjs) must continue passing **all 20 existing tests** (plus new modular unit tests), importing real ES module exports cleanly.
  - [scripts/build-apk.sh](file:///home/antigravity/alice-study-room/scripts/build-apk.sh) must stage/bundle the modular `src/` assets into `assets/www/` with zero CDN dependencies.
  - [scripts/build-singlefile.mjs](file:///home/antigravity/alice-study-room/scripts/build-singlefile.mjs) must inline the bundled JS modules, compiled Tailwind CSS, 148 portraits, and 13 MP3 voice clips into a valid standalone single-file HTML (`dist/alice_s_study_room_mobile_2_5d_edition.html`).

#### Rule 2 — Character-Agnostic Persistence & Face-Lock Prompts from Day 1 of `v2.7.0`
- **Namespace All Companion Data Under `characterId` (Default: `"alice"`):**
  - Session state, long-term memories, affective state (`user_perception`, `ai_internal_mood`, `baseline_personality`, `last_updated_unix`), and custom voice packs in IndexedDB are keyed by `characterId` (e.g., `characters["alice"]` / IndexedDB key `[characterId, exprKey]`), with automatic one-way migration from legacy flat `v2.6.x` keys (`alice_study_session_v1`, `alice_memories_v1`, `alice_voice_pack_db_v1`) and backward-compatible JSON Export/Import.
- **Bind Personality Archetype to the Character Profile:**
  - Each character record owns its `archetype`, `baseline_personality`, `decay_rate`, `name`, `personaSummary`, and active outfit/voice metadata—so switching characters later automatically swaps memories, voice pack, mood history, and temperament with zero schema migration.
- **Remove Hardcoded Alice Physical Traits from the Custom-Reference Branch of [`generateExpressionPortrait()`](file:///home/antigravity/alice-study-room/public/index.html#L3850):**
  - Currently, line [`3880–3881`](file:///home/antigravity/alice-study-room/public/index.html#L3880-L3881) injects Alice's jet-black bob, bangs, winged eyeliner, and ruby-crimson eyes *even when `refObj` is a user-uploaded custom photo*.
  - In `v2.7.0`, when a custom reference photo (`refObj && !refObj.isDefault`) is supplied, `identityInstruction` becomes strictly **character-agnostic** (*"Preserve the EXACT facial identity, skin tone, face shape, hair color, hairstyle, eye color, eyebrows, nose, lips, and distinctive physical traits of the person in the provided reference image. They must be unmistakably the exact same person."*). Alice's specific physical description is kept only in the default `"alice"` character profile / no-reference fallback.

#### Rule 3 — Validated 3D / 2.5D Rendering Rules (from Abyssal R&D Prototype)
- **Hard Prohibition (NEVER Do):**
  - **NEVER** apply synthetic vertex depth-warping (depth-map displacement meshes) to 2D character portraits.
  - **NEVER** render single-image room dioramas floating inside a black void.
- **Required Rendering Architecture (ALWAYS Keep):**
  - Maintain a **real enclosed 3D room shell** (Study Room now; extensible to future enclosed environments such as a Café or a protected-clearing Outdoors shell later).
  - Render characters using **zero-warp cylindrical 2.5D portrait geometry (`curveDepth = 0.08`)** combined with our **v2.6.0 shoulder-locked `1:1` (`640×640`) landmark normalization** ([`measurePortraitLandmarks()`](file:///home/antigravity/alice-study-room/public/index.html#L2551), [`computeNormalizedPortraitTransform()`](file:///home/antigravity/alice-study-room/public/index.html#L2657)).

#### Rule 4 — Unified Local-LLM + Graphics Coexistence Performance-Tier Hook
Reserve a centralized **Performance-Tier Controller** (`src/scene/performanceTier.js`) queried by the renderer, portrait texture cache, and AI backends:

| Performance Tier | Trigger Condition | Portrait VRAM LRU Cache | HDR / Post-Processing FBOs | 3D Render Loop Policy |
|---|---|---|---|---|
| **`high`** | PC desktop or high-RAM device with cloud/offline mode | Up to `24` decoded WebGL textures | Enabled (when supported) | Normal adaptive 60 FPS + idle throttle |
| **`balanced`** | Standard mobile device (cloud/offline mode) | Up to `12` decoded WebGL textures | Optional / lightweight | Normal adaptive FPS + idle throttle |
| **`llm_coexist`** | Active **WebLLM** or **LiteRT-LM** session loaded in RAM/VRAM | **Tightened LRU cap: `6–8` slots** (auto-disposes oldest `THREE.Texture`s safely) | **Bypassed on low-RAM mobile** (direct-to-backbuffer render, zero extra FBO memory) | Throttles to `20 FPS` while tokens actively stream + idle auto-unload timeout for local LLM |

---

## 1. Current Baseline & Subsystem Gap Audit (`v2.6.2`)

| Subsystem | Current Implementation (`v2.6.2`) | Current Limitation |
|---|---|---|
| **Code Structure** | Single `~9,396`-line [index.html](file:///home/antigravity/alice-study-room/public/index.html) | Too monolithic for clean multi-character, shader/rendering, PWA, and local-LLM expansion |
| **Visual Emotions** | 5 Core ([`EXPRESSIONS`](file:///home/antigravity/alice-study-room/public/index.html#L1452)) + 32 Plutchik ([`PLUTCHIK_EXPRESSIONS`](file:///home/antigravity/alice-study-room/public/index.html#L1495)) backed by `148` shoulder-locked `1:1` WebP portraits across 4 outfits | Stateless per turn; `state.expandedEmotions` defaults to `false` (locking Alice to 5 positive/neutral moods and blocking 6 of 13 voice clips); unbounded `expressionCache` texture growth |
| **Face-Lock Prompting** | [`generateExpressionPortrait()`](file:///home/antigravity/alice-study-room/public/index.html#L3850) (`1:1` aspect ratio) | Hardcodes Alice's physical traits inside the `refObj` branch, interfering with custom uploaded characters |
| **Voice Cues** | 13 normalized MP3 cues mapped across 37 slots ([`PREBUILT_VOICE_CLIPS`](file:///home/antigravity/alice-study-room/public/index.html#L4434), [`VOICE_FALLBACK_MAP`](file:///home/antigravity/alice-study-room/public/index.html#L4437)) + IndexedDB custom packs | Triggered per turn/tap only; not namespaced per `characterId` |
| **Mood Inference** | [`inferMood()`](file:///home/antigravity/alice-study-room/public/index.html#L7324-L7434) word-bounded regex rules | Flat single-label classification; no negation flipping (`"not happy"`), no intensifiers, no Arousal vs. Control distinction |
| **Offline Replies** | [`parseChatReply()`](file:///home/antigravity/alice-study-room/public/index.html#L7436-L7518) + static `PLUTCHIK_FALLBACK_REPLIES` (1 line per emotion) | Repetitive offline; ignores memories, clock, room lighting, and user helplessness/control |
| **Persistence & Backup** | [`buildSessionPayload()`](file:///home/antigravity/alice-study-room/public/index.html#L2070), [`buildBackupPayload()`](file:///home/antigravity/alice-study-room/public/index.html#L2165), [`importBackupJson()`](file:///home/antigravity/alice-study-room/public/index.html#L2178) + `AndroidBridge` prefs | Flat Alice-only keys; no persistent affective mood vector or personality baseline |
| **Local AI Support** | OpenAI-compatible HTTP endpoint (Ollama / LM Studio / Termux `llama.cpp`) | Requires external local server; single-file Canvas build locks to `data-canvas-only="true"` |

---

## 2. End-to-End Affective, Rendering & Local LLM Pipeline

```mermaid
flowchart TD
    U["User Input (Chat Text or 3D Room Tap)"] --> P["Step 1: Bilingual Local VAD/GEW + Intent Analyzer (<1 ms)"]
    T["Elapsed Time & Weekly Clock Schedule"] --> D["Step 2: Character-Scoped 8-Axis Plutchik State + Exponential Decay"]
    P --> D
    D --> M["Step 3A: Unified 37-Expression Mapper (5 Signature Poses + 32 Plutchik)"]
    D --> PT["Step 3B: Vector-to-Prompt Behavioral Translator"]

    PT --> R{"Active AI Backend (Performance-Tier Aware)"}
    R -- "Cloud / >=7B Local LLM" --> C1["Full JSON Schema Mode (Reply + Memories + Refined user_vad)"]
    R -- "1B-3B Local LLM (WebLLM / LiteRT-LM / Ollama)" --> C2["Compact ~180-Token [tag] Streaming Mode + llm_coexist Tier"]
    R -- "Offline Mode (No LLM)" --> C3["3-Layer Composable Context-Aware Offline Engine"]

    C1 --> SYNC["Post-Turn State Reconciliation (Corrects Sarcasm / Subtext)"]
    C2 --> SYNC
    C3 --> OUT["Update Cylindrical 2.5D Portrait (VRAM LRU), Voice Cue, Particles & Chat"]
    SYNC --> D
    SYNC --> OUT
    M --> OUT
```

---

# Part I: Upgraded Offline Affective Emotion Engine (`v2.7.0`)

## 3. Dual-Model Separation (VAD/GEW Input ↔ Plutchik 8-Axis Output)

Rather than mirroring the user's surface label one-for-one, the engine decouples **how the user feels** from **the companion's evolving internal state**:

| Layer | Framework | Axes & Range | Purpose |
|---|---|---|---|
| **User Perception (Input)** | **VAD + Geneva Emotion Wheel (GEW)** | `valence` (`-1..1`), `arousal` (`-1..1`), `control` (`-1..1`) + `detected_gew_tag` + `intent` | Distinguishes *how bad* a user feels (`Valence`) from *how powerless/overwhelmed* they feel (`Control`) and *how activated/urgent* they are (`Arousal`). |
| **Companion Internal Mood (Output)** | **Plutchik's 8-Axis Emotion Vector** | `joy ↔ sadness`, `trust ↔ disgust`, `fear ↔ anger`, `surprise ↔ anticipation` (`0.0..1.0`) | Tracks persistent emotional momentum, decays smoothly toward the character's baseline personality over time, blends dyads, and drives portraits + voice cues. |

### Complementary Regulation + Full Companion Range
- **`Low V + Low C` *(Overwhelmed / Helpless)*:** Boosts **`trust`** + **`anticipation`** (+ gentle empathic **`sadness`**) to respond calmly and offer **one small, structured next step** rather than panic or toxic positivity.
- **`Low V + High C` *(Frustrated / Angry at a bug or unfair task, still in command)*:** Engages **`anger`/`vigilance`** + **`trust`** with crisp, direct problem-solving energy rather than soft pity.
- **`Low V + Low A` *(Drained / Burned out / Numb)*:** Softens into **`serenity` / `cozy`** comfort without demanding high-effort action.
- **Playful / Vivid Companion Moments *(Full 8-Axis Range)*:** Teasing, gross food jokes, scary noises, shocks, and rapid 3D pokes still drive **`surprise`**, **`disgust`**, **`fear`**, and playful **`annoyance`/`anger`**.

---

## 4. Character-Agnostic Persistent Schema (Session, Memory, Affective & Backup JSON)

All state is namespaced under `activeCharacterId` (default `"alice"`), automatically migrating legacy `v2.6.x` storage & JSON backups on load:

```json
{
  "format": "alice-study-room-backup",
  "version": 2,
  "activeCharacterId": "alice",
  "characters": {
    "alice": {
      "profile": {
        "id": "alice",
        "name": "Alice",
        "archetype": "cozy_study_buddy",
        "decay_rate": 0.05,
        "baseline_personality": {
          "joy": 0.45, "trust": 0.60, "fear": 0.05, "surprise": 0.12,
          "sadness": 0.05, "disgust": 0.00, "anger": 0.00, "anticipation": 0.35
        }
      },
      "affective": {
        "user_perception": {
          "valence": -0.65,
          "arousal": 0.50,
          "control": -0.80,
          "detected_gew_tag": "helplessness",
          "intent": "study_stuck",
          "source": "local_vad"
        },
        "ai_internal_mood": {
          "joy": 0.22, "trust": 0.78, "fear": 0.08, "surprise": 0.05,
          "sadness": 0.36, "disgust": 0.00, "anger": 0.00, "anticipation": 0.44
        },
        "last_updated_unix": 1795285298
      },
      "memory": { "enabled": true, "items": [] },
      "session": { "mode": "evening", "outfit": "red", "expression": "trust", "voiceEnabled": true, "voiceVolume": 0.85, "chatLog": [], "chatHistory": [] }
    }
  }
}
```

### Selectable Personality Archetypes (Bound to Character Profile)

| Archetype | Baseline Bias | `decay_rate` | Personality Feel |
|---|---|---|---|
| **Cozy Study Buddy** *(Default for `"alice"`)* | Warm `joy: 0.45`, `trust: 0.60`, `anticipation: 0.35` | `0.05` (~14 min half-life) | Encouraging, witty, expressive across all 37 moods |
| **Calm Counselor** | Steady `trust: 0.75`, `joy: 0.25`, `anticipation: 0.30` | `0.03` (~23 min half-life) | Grounded, patient, low-arousal reassurance under stress |
| **Energetic Sidekick** | High `joy: 0.60`, `anticipation: 0.55`, `surprise: 0.25` | `0.08` (~9 min half-life) | Bouncy, punchy, quick emotional rebound |

### Mood UI Placement (Finalized)
- Main 3D HUD stays clean and minimal.
- Inside `#memory-modal`, add a collapsible **"🎛️ Inspect Mood State"** drawer containing:
  - Compact 8-axis Plutchik live bars (showing current values vs. baseline tick marks + detected user VAD/GEW tag).
  - **Personality Archetype** 3-pill selector (`Cozy Study Buddy` | `Calm Counselor` | `Energetic Sidekick`) bound to the active `characterId`, plus a 1-tap *"Reset Mood to Baseline"* button.

---

## 5. Core Affective Math & Five Execution Layers

### 5.1 Layer 1: Bilingual Pure-JS Local VAD/GEW & Intent Analyzer (`< 1 ms`, ~20–25 KB)
1. **Weighted Bilingual Lexicon (600–800 entries + emojis, English & casual Indonesian):**
   - Each entry carries `[V, A, C]` weights + optional acute Plutchik axis hints (e.g., `"overwhelmed"` / `"mentok"` → `V: -0.70, A: +0.60, C: -0.85`; `"furious"` / `"kesel"` → `V: -0.75, A: +0.85, C: +0.40`; `"exhausted"` / `"capek banget"` → `V: -0.50, A: -0.80, C: -0.45`; `"aced"` / `"lulus"` / `"🎉"` → `V: +0.90, A: +0.85, C: +0.75`; `"ew"` / `"jijik"` / `"🤢"` → `disgust +0.45`).
2. **Negation & Modifier Window:**
   - Negation cues (`not`, `don't`, `can't`, `never`, `hardly`, `no`, `nggak`, `belum`, `bukan`) invert valence (`× -0.75`) and dampen control across the next 1–3 tokens.
   - Degree modifiers (`so`, `very`, `super`, `extremely`, `banget` × `1.35`; `a bit`, `kinda`, `slightly`, `dikit` × `0.65`) scale magnitude.
   - Surface signals: `!` / `ALL CAPS` boost Arousal; `???` boosts `surprise`/`anticipation`; `...` lowers Arousal toward pensiveness.
3. **Intent Classifier:** `greeting`, `study_stuck`, `exam_prep`, `venting`, `celebration`, `tired_unwind`, `affection`, `playful_tease`, `disgust_joke`, `scare`, `curious_question`, `general_chat`.
4. **Honest Local Boundary (~75–80% Offline):** Deadpan sarcasm and zero-keyword emotional facts are corrected automatically via Post-Turn LLM Reconciliation whenever an online or local LLM is active.

### 5.2 Layer 2: State Update, Exponential Decay & Symmetric Opposite Dampening

```javascript
export const PLUTCHIK_OPPOSITE_PAIRS = [
  ['joy', 'sadness'],
  ['trust', 'disgust'],
  ['fear', 'anger'],
  ['surprise', 'anticipation'],
];

export function updateAffectiveState(aff, profile, vad, hints = {}, nowUnix = Date.now() / 1000) {
  const dtMin = Math.max(0, (nowUnix - (aff.last_updated_unix || nowUnix)) / 60);
  const decay = Math.exp(-(profile.decay_rate ?? 0.05) * dtMin);
  const mood = aff.ai_internal_mood;
  const base = profile.baseline_personality;

  // 1. Exponential time decay toward character's baseline personality
  for (const axis of Object.keys(mood)) {
    const target = base[axis] ?? 0.05;
    mood[axis] = clamp01(target + (mood[axis] - target) * decay);
  }

  // 2. Complementary regulation + full 8-axis reactive deltas
  if (vad.valence < -0.30) {
    mood.sadness = clamp01(mood.sadness + Math.abs(vad.valence) * 0.28);
    mood.trust = clamp01(mood.trust + 0.15);
    if (vad.control < -0.40) {
      mood.anticipation = clamp01(mood.anticipation + 0.25);
    } else if (vad.control > 0.35 && vad.arousal > 0.40) {
      mood.anger = clamp01(mood.anger + 0.18);
    }
  } else if (vad.valence > 0.30) {
    mood.joy = clamp01(mood.joy + vad.valence * 0.35);
    if (vad.arousal > 0.35) mood.anticipation = clamp01(mood.anticipation + 0.18);
  }

  // 3. Apply acute axis hints (disgust jokes, scares, surprises, 3D room interactions)
  for (const [axis, delta] of Object.entries(hints)) {
    if (axis in mood) mood[axis] = clamp01(mood[axis] + delta);
  }

  // 4. Symmetric 4-pair opposite dampening (order-independent)
  for (const [a, b] of PLUTCHIK_OPPOSITE_PAIRS) {
    if (mood[a] >= mood[b] && mood[a] > 0.60) {
      mood[b] *= 0.50;
    } else if (mood[b] > mood[a] && mood[b] > 0.60) {
      mood[a] *= 0.50;
    }
  }

  aff.user_perception = { ...vad };
  aff.last_updated_unix = nowUnix;
  return aff;
}
```

#### Exact Numeric Deltas for 3D Room & Schedule Interactions

| 3D Room / Schedule Event | Plutchik Vector Deltas | Resulting Mood Shift |
|---|---|---|
| **Poke Character 4× rapidly** | `anger: +0.35`, `trust: -0.08` | Spikes into `annoyance`, then decays naturally |
| **Tap Mug (Warm Jasmine Tea)** | `trust: +0.15`, `joy: +0.12`, `fear: -0.15` | Settles into warm `serenity` / `cozy` |
| **Turn Off All Lights at Night** | `fear: +0.38`, `surprise: +0.18` | Jumps to `fear` / `apprehension` |
| **Turn On Fairy Lights** | `joy: +0.18`, `surprise: +0.15` | Shifts into `awe` / `optimism` |
| **Complete Study / Pomodoro Sprint** | `joy: +0.25`, `anticipation: +0.15`, `trust: +0.10` | Celebrates with `joy` / `optimism` |

### 5.3 Layer 3: Unified Always-On 37-Expression Pool & Vector Mapper (`moodToExpressionKey()`)
- **Phase Out Restrictive 5-Mode Toggle:** All 32 Plutchik emotions, all 5 Signature Desk Poses, and all 13 bundled voice cues are always active from boot (`expandedEmotions` mode lock removed).
- **Repurpose the 5 Core Portraits as Signature Desk & Prop Poses:**
  - `cozy` *(tea mug pose)* → tea tap, late-night wind-down, low-arousal high-trust calm.
  - `thinking` *(chin-on-hand pose)* → laptop/notebook tap, study/problem-solving focus.
  - `happy` *(`✌️` peace-sign pose)* → 9:16 Selfie mode & upbeat casual greetings.
  - `excited` *(cheerful wave)* → welcome-back & high-energy greetings.
  - `warm` *(relaxed eye-contact smile)* → neutral baseline equilibrium.
- **Studio & Quick Strip UX:**
  - Quick Expression Strip displays **Pinned Favorites** (5 signature poses + active Plutchik moods).
  - Face-Lock Studio keeps **`⚡ Generate Quick Starter (5 Poses)`** vs. **`🎡 Generate Full 32 Pack`** batch buttons for custom uploaded character photos so users can still control image API quota.
- **Vector Resolution Order:**
  1. **Context / Prop Pose Check** (`cozy`, `thinking`, `happy`, `excited`, `warm` when context/equilibrium matches).
  2. **Primary Dyad Check:** Adjacent Plutchik petals both `>= 0.48` (within `0.16` of each other) → `love` (`joy+trust`), `submission` (`trust+fear`), `awe` (`fear+surprise`), `disappointment` (`surprise+sadness`), `remorse` (`sadness+disgust`), `contempt` (`disgust+anger`), `aggressiveness` (`anger+anticipation`), `optimism` (`anticipation+joy`).
  3. **Intensity Tier Check:** Dominant axis mapped to `mild` (`0.25–0.44`), `primary` (`0.45–0.74`), or `intense` (`>= 0.75`).
  4. **Acute Turn Impulse:** Sudden LLM/user reactions add a `+0.35` turn impulse so face & voice cue stay snappy while carrying emotional afterglow across later turns.

### 5.4 Layer 4: Vector-to-Prompt Translator & Hybrid Online Sync
- Translates active affective thresholds into 2–4 concise behavioral directives (never injecting raw float vectors into prompts).
- **Hybrid Single-Pass (Default, 0 extra latency/API calls):** Local VAD runs pre-turn; existing structured JSON call returns optional `user_vad` to reconcile sarcasm/subtext post-turn.
- **Optional 2-Pass Deep Appraisal Toggle:** Available in AI Settings for strict decoupled perception on high-quota cloud APIs.

### 5.5 Layer 5: 3-Layer Composable Offline Reply Engine
1. **Intent × VAD Quadrant Opener** (4–6 variations per bucket + 8-turn anti-repeat ring buffer).
2. **Contextual Memory & Room Bridge** (weaves in active character's `memories`, clock/schedule slot, lamp/fairy/radio state, time away).
3. **Regulated Follow-up / Micro-Action** (tiny grounding step for low control; crisp challenge for frustrated high control; cozy hook for calm states).

---

# Part II: Post-Canvas Deployment, Rendering Integration & Local LLM Path

## 6. Hosting & Runtime Targets

| Delivery Target | Offline Media Caching | Local LLM Support | Notes |
|---|---|---|---|
| **Static Offline PWA (PC & Mobile Web)** | Service Worker precaches HTML + ES modules + CSS + Three.js + 148 portraits + 13 MP3s | **WebLLM (WebGPU)** + **Chrome `LanguageModel` (Gemini Nano)** + Loopback (`Ollama` / `LM Studio`) | Replaces raw `file://` HTML (which blocks Web Workers, SW, and OPFS model caches) |
| **Native Android APK (`AliceStudyRoom-v2.apk`)** | Bundled in `assets/www/` | **LiteRT-LM** (`.litertlm` / `.task`, Google AI Edge Gallery ecosystem) + Termux `llama-server` | Weights never bundled in APK; imported from phone storage or downloaded once |
| **Single-File HTML (`dist/*.html`)** | Base64-inlined portraits, voices, CSS & bundled JS | Cloud APIs / Gemini Canvas / `localhost` Ollama | Maintained continuously via [build-singlefile.mjs](file:///home/antigravity/alice-study-room/scripts/build-singlefile.mjs) |

## 7. Small Local Model Prompting & Graphics Coexistence
- **Dual Prompt Profile (`src/ai/`):**
  - **Cloud / `>= 7B` Local:** Full single-pass JSON schema (`expression`, `reply`, `new_memories`, optional `user_vad`).
  - **Compact `1B–3B` Local (`<= 180` tokens):** Core character persona + **Top 2 affective rules** + **Top 3 relevant memories**; streams plain dialogue optionally prefixed with `[emotion]` while JS handles mood state, portrait/voice triggers, and offline memory extraction.
- **Performance-Tier Integration (`llm_coexist`):** Activating WebLLM or LiteRT-LM triggers `setPerformanceTier('llm_coexist')` → trims portrait VRAM LRU cache to `6–8` textures, bypasses HDR post-processing FBOs on low-RAM mobile devices, throttles 3D FPS during active token streaming, and auto-unloads the LLM after idle inactivity.

---

## 8. Finalized Execution Roadmap

```mermaid
flowchart LR
    S0["Step 0: ES Modularization + Abyssal Rendering Integration"] --> P1["Phase 1 (v2.7.0): Unified 37-Mood Affective Engine & Character-Agnostic Core"]
    P1 --> P2A["Phase 2A: Offline Study Tools (Pomodoro & Check-Ins)"]
    P2A --> P2B["Phase 2B: Offline PWA + Multi-Provider Web Unification"]
    P2B --> P3["Phase 3: In-Browser Local AI (WebLLM / Chrome Nano)"]
    P2B --> P4["Phase 4: Native Android Gradle + LiteRT-LM"]
```

| Milestone | Scope & Deliverables | Gate / Verification |
|---|---|---|
| **Step 0 — Modularization & Abyssal Rendering Integration** *(Starts once `abyssal-v3-modules.zip` is attached)* | • Split `public/index.html` into `src/{affective,scene,shaders,audio,ai,character}/`<br>• Integrate validated rendering modules from `abyssal-v3-modules.zip` obeying **Rule 3** (enclosed 3D room shell + zero-warp cylindrical 2.5D portrait `curveDepth = 0.08`, no synthetic portrait depth-warping or black-void dioramas)<br>• Add centralized Performance-Tier hook (`high` / `balanced` / `llm_coexist`) & bounded VRAM LRU portrait cache (`6–8` slots in `llm_coexist` + HDR FBO bypass)<br>• Update `scripts/build-singlefile.mjs` & `scripts/build-apk.sh` for clean module bundling | **20/20** tests passing, clean signed APK & single-file HTML |
| **Phase 1 (`v2.7.0`) — Unified Affective Engine & Character-Agnostic Core** | • Namespace session, memories, affective state & voice packs under `characterId` (default `"alice"`, seamless migration from `v2.6.x`)<br>• Bind Personality Archetype to character profile & remove hardcoded Alice physical traits from `generateExpressionPortrait()` custom `refObj` branch<br>• Unify all 37 expressions as Always-On (5 Signature Desk Poses + 32 Plutchik; Quick-5 vs. Full-32 batch buttons for custom Face-Lock)<br>• Implement Bilingual VAD/GEW analyzer, 8-axis Plutchik decay/regulation, 3D room numeric deltas, Vector-to-Prompt Translator, Hybrid LLM sync, Compact `~180`-token `[tag]` mode, and 3-Layer Composable Offline Replies<br>• Add collapsible **"Inspect Mood State"** (8-Axis Mood Meter + Archetype selector) inside `#memory-modal` | Expanded unit test suite passing + verified APK & HTML |
| **Phase 2A — Offline Companion Activities** | • Built-in 25/5 Pomodoro / Focus Sprint timer synced to 3D desk clock, Plutchik vector, and voice cues<br>• One-tap guided emotional check-in flows & exportable VAD mood log | Offline interaction tests + APK & HTML |
| **Phase 2B — Offline PWA & Leaving Gemini Canvas** | • `manifest.json` + Service Worker precaching (`148` portraits, `13` MP3s, Three.js, modules, CSS)<br>• Unify Web AI Settings (Gemini Key, OpenRouter/Groq/Claude, Ollama, or Canvas fallback) while retaining `build:singlefile` export | Offline PWA audit + installable PC/Mobile verification |
| **Phase 3 — In-Browser Local AI (WebLLM & Nano)** | • Dedicated Web Worker WebLLM provider + Chrome `LanguageModel` auto-detection<br>• Token streaming UI, download progress bar, OPFS cache, `llm_coexist` tier hook & idle-unload | PC & mobile WebGPU smoke tests |
| **Phase 4 — Native Android Gradle + LiteRT-LM** | • Migrate `android/` build to Gradle + `LiteRT-LM` native wrapper (`arm64-v8a`)<br>• Local `.litertlm`/`.task` file picker (shared with Edge Gallery) & in-app downloader<br>• `AndroidBridge` token streaming + `llm_coexist` VRAM/FBO/FPS guard & idle RAM unload | Signed Gradle APK + on-device verification |

---

**Current Status:** Plan finalized and frozen. **Standing by (no code changes made)** for `abyssal-v3-modules.zip` to begin **Step 0**.

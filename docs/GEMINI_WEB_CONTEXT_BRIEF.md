# Gemini Web Context Brief — Alice's Study Room (`v2.10.3` Technical Boundaries)

> **Role Split (1-Way Handoff — Zero Split-Brain):**
> - **Gemini Web** acts as **Creative Director, Lore Writer & Deep Research Partner** (psychology, narrative design, character writing, bilingual EN/ID voice, onboarding loops).
> - **GitHub + Antigravity** owns live source code, [`CONTEXT.md`](../CONTEXT.md), and [`BACKLOG.md`](../BACKLOG.md). Never recreate or maintain duplicate task backlogs or copies of repo docs inside Google Drive.

---

## 1. What Alice's Study Room Is (`v2.10.3` Baseline)
An offline-capable **2.5D companion + enclosed 3D dorm study room** built in vanilla Three.js + modular ES JavaScript (`53` modules, zero CDN runtime deps), shipping as both a native **Android APK** and a **portable Single-File HTML** (with Gemini Canvas fallback). Canon Marlowe, BC / Yogyakarta Alice `bioCard` (+ `bioCardMicro`), **15 Expressive Styles**, per-character `outfits[]` CRUD, 3-Tier Pin-protected Memory (`16/24/40 = 80`), portable `.zip` Character Bundles (`alice-character-bundle-v1`), **4-Preset Symmetrical Time Loop** (`Daylight / Golden Hour / Blue Hour / Night`), **Character-Agnostic Weekly Schedule**, and **`1× / 2× / 3×` Photo Mode** are now live:
- **3D Study Space:** Enclosed PBR dorm room with desk, warm lamp, fairy lights, steaming ceramic mug, laptop & notebook props, analog wall clock & tear-off calendar, and a real-time GLSL Window Sky & Rain-on-Glass shader.
- **Audio Engine:** 4-bus procedural WebAudio mixer (**Lo-Fi Rhodes/Felt Piano + dorm reverb + Rain + 3D Prop Foley**) layered smoothly beneath short **non-verbal vocal cues**.
- **Multi-Companion & Affective Core:** `characterId`-namespaced state (`localStorage` + Android `SharedPreferences` + `IndexedDB`), bilingual **English + Indonesian** local VAD perception + continuous 8-axis Plutchik emotional decay & complementary regulation.

---

## 2. Non-Negotiable Technical Guardrails (Design Within These!)

1. **2.5D Curved Billboard — Not a Rigged 3D Avatar:**
   - Companions render as waist-up 2D portraits (`640×640` `1:1` shoulder-locked, chroma-keyed `#00FF00` or `#FF00FF`) crossfaded smoothly (`150 ms`) on a curved 3D mesh with dynamic room relighting.
   - **Never propose** skeletal bone rigs, Live2D mesh deformers, facial blendshape sliders, or free-roam walking animations.
2. **Fixed 37-Expression Catalog (Zero Forced Asset Regeneration):**
   - Alice ships **148 prebuilt offline WebP portraits** (`4 outfits`: `red`, `cream`, `denim`, `green` × `37` expressions). Every emotional/expressive model, story beat, or dialogue style must map cleanly onto these exact **37 keys**:
     - **5 Signature Desk Poses:** `warm`, `happy`, `cozy`, `thinking`, `excited`
     - **24 Plutchik Wheel States (`Mild / Primary / Intense`):**
       - *Joy:* `serenity`, `joy`, `ecstasy`
       - *Trust:* `acceptance`, `trust`, `admiration`
       - *Fear:* `apprehension`, `fear`, `terror`
       - *Surprise:* `distraction`, `surprise`, `amazement`
       - *Sadness:* `pensiveness`, `sadness`, `grief`
       - *Disgust:* `boredom`, `disgust`, `loathing`
       - *Anger:* `annoyance`, `anger`, `rage`
       - *Anticipation:* `interest`, `anticipation`, `vigilance`
     - **8 Primary Dyads:** `love`, `submission`, `awe`, `disappointment`, `remorse`, `contempt`, `aggressiveness`, `optimism`
3. **13-Clip Vocal Cue System (Not Mandatory Cloud TTS):**
   - Alice uses **13 short non-verbal vocal cues** (`annoyance`, `cozy`, `disgust`, `ecstasy`, `excited`, `fear`, `happy`, `joy`, `sadness`, `serenity`, `surprise`, `thinking`, `warm`) mapped across all 37 slots `100%` offline. Any speech design should work cleanly with brief vocal reactions rather than assuming real-time TTS streaming.
4. **Dual Prompt Budgets + Offline Parity + Bilingual EN/ID:**
   - Every conversational improvement must work across three tiers:
     1. **Full Cloud JSON prompt** (frontier/cloud LLMs),
     2. **Compact `<= 180`-token `[emotion]` prompt** (`1B–3B` local/on-device models), and
     3. **3-layer zero-API Offline Composer** — with natural **English and Indonesian** phrasing (`aku/kamu` casual campus register, never stiff machine-translated Indonesian).
5. **Character-Agnostic Engine (`alice` Default + Custom Companions):**
   - **Canon Alice** is a witty Indonesian undergraduate student with a sleek jet-black chin-length bob, blunt bangs, sharp black winged eyeliner, and ruby-crimson eyes — yet every schema (`outfits[]`, `bioCard`, `schedule`, `traitSliders`, `memories`) must remain completely swappable for user-created companions.
6. **Combinatorial & Zero-Surprise-Cost Discipline:**
   - Always multiply dimensions (`outfits × expressions × room spots × locations`). Never design ambient/background features that silently fire paid LLM or image-generation API calls without explicit user trigger or clear fallback art.

---

## 3. High-Value Brainstorming Tracks for Gemini Web

- **Track 1 (Immediate — Milestones `6a` & `6b`):**
  - Milestone `5` (`5a`–`5c`) is 100% shipped; focus next on **`6a` (Living Companion & Study Desk)** — bilingual EN/ID autonomous zero-API idle reactions, tiered Time-Away greetings, Pomodoro sprint/break encouragement, and One-Tap Guided Check-Ins (*unstuck / 30s vent / wind down*) — plus **`6b` (Voice Library & Optional Full TTS)** vocal cue script/tone specs for *Alice Female* & *Default Male (Albert)*.
- **Track 2 (Horizon — Milestones `7`–`8` & `v4+`):**
  - **Multi-Spot Room States (`M7`):** Cozy Desk / Window / Bed / Balcony behaviors using a compact `5–8` pose subset.
  - **Connected-Node Worlds (`M8`):** Dorm Study Room ↔ Cozy Café ↔ Sunlit Courtyard.
  - **Introductory Story Mode Prologue (`v4+`):** How first meeting Alice shapes initial relationship/Affinity across a 20–40 min narrative arc before seamlessly handing off into infinite-replay **Cozy Sandbox Study Mode**.

---

## 4. Handoff Deliverable Format (End Every Session With This)
When a Gemini Web session reaches a solid proposal, output a single clean Markdown document saved in `Alice's Study Room/Gemini-Web-Brainstorming/`:
1. **Executive Summary** *(what problem this solves & user feel)*
2. **Proposed Data / Schema Fields** *(concrete JSON keys, ranges, defaults)*
3. **Bilingual Sample Lines / Mapping Tables** *(EN + ID, mapped strictly to the 37 expression keys)*
4. **Open Trade-Offs & Questions for Engineering Advisor** *(so Antigravity can audit against live code)*

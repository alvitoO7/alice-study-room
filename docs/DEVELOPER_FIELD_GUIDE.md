# The Practical Developer Field Guide
*Real software engineering lessons learned while building Alice's Study Room — in plain English.*

> [!NOTE]
> **Living Document:** Keep [`PLAYBOOK.md`](./PLAYBOOK.md) as your short step-by-step action checklist, and use **this guide** as your growing developer notebook. Every time a new real-world engineering concept comes up in our conversation, it gets added here automatically, tied to the exact moment you ran into it.

---

## 1. Git, GitHub & Version History

### 1.1 One Single Source of Truth (`main`) — Never Branch From Old Copies
- **How you hit it:** Abyssal `v3` was built from an older single-file export instead of `v2.6.2`, causing missing features (Voice Pack, landscape, tests) and mismatched outfit keys (`Default_White` vs `red`/`cream`/`denim`/`green`).
- **The Rule:** Always start new work by branching off the latest `main` in **one** GitHub repo—never from downloaded zips or isolated copies.

### 1.2 Source Code vs. Build Artifacts ("The Recipe vs. The Cooked Meal")
- **How you hit it:** Opening your `feat/v2.7-affective-core` branch on GitHub and wondering why you couldn't find the `.apk` or `.html` to test, plus hitting Antigravity's 100-file zip limit.
- **The Rule:** GitHub stores the **source code** (the recipe), not generated binaries (`dist/`, `.apk`, `node_modules/`, `.zip`). Built apps are generated from the code and distributed as downloadable artifacts or attached to **GitHub Releases**.

### 1.3 Commit vs. Push vs. Pull Request vs. Merge
- **How you hit it:** Seeing *"uncommitted on `feat/v2.7-affective-core`"* (so it wasn't on GitHub yet), then seeing GitHub's yellow **`Compare & pull request`** banner after pushing.
- **The Rule:**
  - **`commit`** = save a checkpoint locally on your current branch.
  - **`push`** = upload your current branch to GitHub safely (leaving `main` untouched as long as you're on a feature branch).
  - **Pull Request (PR)** = GitHub's side-by-side visual review screen (green additions / red removals) comparing your branch against `main`.
  - **`merge`** = promote tested work from your branch into `main`.

### 1.4 Git Tags & GitHub Releases (Archive Built Apps Without Bloating Git)
- **How you hit it:** Looking for `v2.6.2` on GitHub to roll back and asking whether built `.apk` and `.html` files are archived in GitHub.
- **The Rule:** Never commit multi-MB `.apk`/`.html` binaries into Git commits (it bloats repo history). Instead, tag every merged Milestone (`v2.8.0`) and publish a text-only **GitHub Release** (`gh release create vX.Y.Z --notes ...`) and attach the built `.apk` and `.html` via GitHub web **Edit Release** as permanent 1-click download archives.

### 1.5 Put Version Numbers in Built Filenames
- **How you hit it:** Downloading multiple `AliceStudyRoom-v2.apk` files and struggling to tell which build was which.
- **The Rule:** Include the version and build code right inside the generated filename (e.g., `AliceStudyRoom-v2.8.0-vc20.apk`), and increment `versionCode` on every release.

### 1.6 Semantic Versioning (`MAJOR.MINOR.PATCH`) vs. Android `versionCode`
- **How you hit it:** Asking how industry version naming works across `v2.7.1-beta`, `v2.8.0-beta.3`, `v2.8.0`, and `versionCode 20`.
- **The Rule:**
  - **`MAJOR.MINOR.PATCH`** (SemVer): bump **MAJOR** (`2 → 3`) for a huge redesign/breaking era; **MINOR** (`7 → 8`) for new features; **PATCH** (`0 → 1`) for bug-fix-only updates.
  - **Pre-release tags** (`-beta`, `-beta.2`): used while testing on a branch; drop `-beta` once merged cleanly to `main` (`v2.8.0`).
  - **Android `versionCode`:** Android ignores text names and **only** checks this integer—always increment it (`19 → 20`) so phone updates install cleanly in place.

### 1.7 Always `git pull origin main` Before Branching or Merging (Parallel Sessions!)
- **How you hit it:** While our advisor session pushed `docs/` and updated `BACKLOG.md` / `CONTEXT.md` to `origin/main`, your coding session's local `main` was still on `v2.8.0` (`5f6523f`) when it branched `fix/v2.8.1-landscape-resize` — so it passed `39/39` tests against the *older* `BACKLOG.md`, hiding a Test 35 wording mismatch (`Design Review Required` vs. `Pre-Milestone Review Required`) that would have surfaced on merge!
- **The Rule:** Whenever multiple sessions (or teammates) share one repo, always run `git fetch origin && git checkout main && git pull --ff-only origin main` **before creating a branch** and **again before merging & running final `npm test`** so every branch tests against the true latest `main`.

---

## 2. Planning, Scope & Developer Habits

### 2.1 External Shared Memory (`CONTEXT.md`) Over Chat History
- **How you hit it:** Separate AI chats forgetting what other chats had decided or built.
- **The Rule:** Never rely on a single chat thread's memory. Maintain a living [`CONTEXT.md`](../CONTEXT.md) at the repo root with the current baseline, guardrails, and roadmap so *any* fresh session (or human teammate) gets up to speed in seconds.

### 2.2 Stop & Spec Before Coding (The 4-Line Spec Habit)
- **How you hit it:** Catching yourself right before reflexively replying "yes" to *"should I start coding?"*, and writing a 4-Line Spec (*Goal / Saved Data / Edge Cases / Done Check*) first.
- **The Rule:** Spending 60 seconds writing what "done" and "edge cases" look like *before* code is written catches product decisions early (like silent default voices for custom characters or what goes into backups) when changing your mind costs seconds instead of hours.

### 2.3 One Branch = One Job (Protect Finished Work)
- **How you hit it:** Spotting the Gemini-only image-gen flaw right after verifying `v2.7.0-beta`, and spotting 4 memory/reset ideas right after verifying `fix/v2.7-mobile-ux`.
- **The Rule:** Never pile newly discovered bugs or ideas onto an already-tested branch. **Merge the working win into `main` first**, log the new findings, and tackle them cleanly on their own branch.

### 2.4 Bug Backlog, Triage & Dependency Ordering (`BACKLOG.md`)
- **How you hit it:** Finding 6 bugs during phone testing and asking: *"Should we pool these into a 'known problems' list and pick a good time to fix them?"* — you literally reinvented **Backlog Triage**!
- **The Rule:**
  1. Dump every discovered bug/idea into one central [`BACKLOG.md`](../BACKLOG.md) (or GitHub Issues) so nothing is forgotten.
  2. Tag severity: **`P0`** (data loss / broken core), **`P1`** (painful usability bug), **`P2`** (nice-to-have polish).
  3. **Respect dependency order:** Don't redesign the Settings UI *before* a big engine feature (Milestone 3) that adds new settings—or build Outfit Picker SVG icons before defining the `outfits[]` data schema—or you'll build it twice.

### 2.5 Validate Risky Ideas With Tiny Spikes — Trust Real Devices Over Theory
- **How you hit it:** AI-suggested `2.5D+ Neural Relief` depth-warping and single-image room dioramas sounded brilliant on paper but failed visual QA in `v2`; HiDPI desktop fill-rate dropped `< 30 FPS` in `v3` until measured on real screens.
- **The Rule:** Treat architectural advice—especially from AI—as a **hypothesis to test**, never guaranteed truth. Test risky ideas in a tiny throwaway `spike/` branch (~100–200 lines) on real hardware before rewriting the whole app.

### 2.6 Separate "Fix Before Merge" Regressions From Future Ideas
- **How you hit it:** Testing Milestone 3 (`v2.8.0-beta`) on mobile surfaced both **Release Blockers** (doubled RAM, black-frame stutter, outfit-swap lag, cave echo, clipped curtains) and **new feature ideas** (Photo Mode, Draggable Chat Handle, Room Spots, Affinity Levels).
- **The Rule:** Never merge a branch onto `main` while it introduces regressions—run a **Stabilization Pass** on the same branch first, and send *every* new idea or non-blocking wish straight to [`BACKLOG.md`](../BACKLOG.md).

### 2.7 Build Stepping Stones Before Giant Leaps
- **How you hit it:** Deciding to test moving between spots *inside* the existing room (Desk → Window → Bed → Balcony) before building whole separate worlds (Café / Park).
- **The Rule:** Before building a massive new system, look for a smaller stepping stone that validates the hardest mechanics (camera anchors, lighting zones, multi-pose packs) inside what you already have at a fraction of the risk.

### 2.8 Lock Down One Shared Vocabulary ("Ubiquitous Language")
- **How you hit it:** Noticing our docs had started mixing *"Checkpoint"*, *"Phase"*, and *"Wave"* for the same concept, and asking for one harmonized glossary.
- **The Rule:** In real software engineering (Domain-Driven Design calls this **Ubiquitous Language**), pick **one** official name for every concept (e.g., **Milestone**, **Branch**, **Stabilization Pass**, **Release Blocker**, **Pre-Milestone Review**, **Post-Milestone Assessment**) and define it in a central glossary so humans, docs, and AI agents never talk past each other. See Section 1 of [`PLAYBOOK.md`](./PLAYBOOK.md).

### 2.9 Use an Idea Pool, Pre/Post-Milestone Reviews & Hard Exit Criteria
- **How you hit it:** After an external audit showed Milestones 4 and 5 getting overloaded (7–8 big systems each) and Milestone 3 running 3 stabilization rounds, you proposed parking new ideas in an **Idea Pool** (tagged **Minor** vs. **Major**) and doing full **Pre-Milestone** and **Post-Milestone** assessments.
- **The Rule:**
  1. **Idea Pool first:** Never assign brand-new ideas straight into upcoming Milestones—park them in an unassigned Idea Pool tagged **Minor** (quick polish) or **Major** (needs deep design assessment).
  2. **Hard Exit Criteria (Definition of Done):** Before stabilizing a branch, write down the exact checklist that triggers a merge so polish passes don't loop forever.
  3. **Post-Milestone Assessment:** Right *after* merging a Milestone, inspect health/debt, review the Idea Pool, re-prioritize the whole timeline, and keep the *next* Milestone small (**~3–4 cohesive items max**).

### 2.10 Single Source of Truth Applies to Docs Too (Prevent Doc Drift)
- **How you hit it:** An external review revealed that our local playbook had 9 roadmap ideas the GitHub repo's `BACKLOG.md` had never been told about—recreating the old split-brain problem in documentation instead of code.
- **The Rule:** Never maintain the same task list in two separate files. Let **the repo's [`CONTEXT.md`](../CONTEXT.md) + [`BACKLOG.md`](../BACKLOG.md)** be the *one* live source of truth for state and tasks, and keep process guides inside the repo's `docs/` folder so every session reads the exact same files.

### 2.11 80/20 Engineering: Ship a Lightweight Bridge Before the Heavy System
- **How you hit it:** Realizing you could delay full multi-provider Image Generation APIs on the APK if you first add **`.zip` Generated Portrait Pack Export/Import**—letting you generate expressions free in Gemini Canvas and drop them straight into your APK.
- **The Rule:** When a big architectural feature is far away or complex, look for a small **bridge feature** (20% of the code that unlocks 80% of the daily user workflow immediately) and pull that bridge forward first.

### 2.12 Multi-AI Governance: `AGENTS.md`, Single-Writer Lanes & Never Trust `exit 0` Summaries
- **How you hit it:** Running parallel AI sessions across `alice-study-room` (Advisor vs. Coding session on `v2.8.1`) and your separate `Neo KP` manuscript project revealed two recurring multi-agent failure modes: agents drifting across file boundaries or branching off stale state, and plausible *"all checks passed (`exit 0`)"* reports hiding real defects (`v2.8.1`'s stale-branch Test 35 mismatch; `Neo KP`'s 5 citation/logic flaws).
- **The Rule:**
  1. Put a tiny ~30-line [`AGENTS.md`](../AGENTS.md) at the repo root assigning **Single-Writer Lanes** (one writer per file class, read-only auditors, Single-Responsibility doc ownership) so every AI session is disposable.
  2. **Never trust self-reported `exit 0` summaries alone**—inspect actual `git diff`, branch ancestry (`git log --graph` vs. fresh `origin/main`), and live `npm test` output before merging.
  3. Watch out for **"governance gravity"**: once your control contract is crisp, stop polishing process docs and ship real engineering work!

### 2.13 Two-Bucket & Quota-Aware Tool Split (GitHub for Code, Drive Project for Private Assets)
- **How you hit it:** Weighing how to use Google Drive's new **Projects** tab alongside GitHub without causing doc drift or burning Antigravity's tighter agentic quota on non-code creative prep.
- **The Rule:** Split tools along a strict boundary with **zero overlap**:
  - **GitHub + Antigravity** owns code, `tests/`, `AGENTS.md`, `CONTEXT.md`, `BACKLOG.md`, `docs/`, and Release binaries.
  - **Gemini App + Google Drive Project** owns private secrets (`AliceStudyRoom-Signing/` keystore), raw character art, moodboards, QA screenshots, personal `.zip`/JSON backups, and creative non-code brainstorming—with superseded Drive media moved into an `_ARCHIVE/` subfolder so Drive AI retrieval never gets polluted by stale files.

### 2.14 Respect the "Autonomy Horizon" (Automate One Bounded Branch, Never Chain Unverified Milestones)
- **How you hit it:** Wondering before a week-long break whether an AI agent could autonomously ship Milestones `4a` through `8` end-to-end while you're away—and rightly worrying about real-device testing.
- **The Rule:** Automated tests and headless browsers verify *code logic*, not *human feel, visual/audio taste, or real-phone hardware quirks* (like Samsung squircle crops, soft-keyboard bounce, speaker EQ, or `450 MB` WebView RAM pressure). Chaining 6 unverified Milestones together compounds early UX or schema mistakes under thousands of lines of code. Keep unattended AI runs strictly inside **one bounded Milestone on an isolated feature branch** (`main` untouched), so a real human tests on a real phone before the next foundation layer is built on top.

### 2.15 Guard Against AI Scope Eagerness & Lighter-Model "Silent Exit" Syndrome
- **How you hit it:** Two real workflow friction points during Milestone `4b`: (1) floating an architectural question (*"how about separating image and text providers? Wdyt?"*) during a Stabilization Pass caused the Advisor to eagerly pull Milestone `5a` scope straight into `4b` without triaging first; and (2) stepping the Coding Session down to a lighter/cheaper model completed all 51 tests and Git commits cleanly, yet skipped reporting results and human test recommendations back in chat.
- **The Rule:**
  1. **Enforce an Intake Triage Gate (`AGENTS.md` §4):** Helpful AI assistants naturally bias toward *"do everything right now."* Counteract that by requiring explicit 3-bucket triage (`NOW` active bugfix vs. `NEXT` milestone vs. `LATER` Idea Pool) and parking new ideas in `BACKLOG.md` until the human explicitly promotes them.
  2. **Match model tier to task & tail-anchor the output contract:** Lighter models are cost-effective for well-scoped stabilization passes, but after 30+ tool calls they often treat `git push` as the finish line and skip prose summaries. Put a 3-line **Final Chat Output Contract** at the *very bottom* of coding prompts (exploiting recency bias), and reserve top-tier reasoning models for complex 3D math, shaders, or multi-module architecture.

---

## 3. Software Architecture & Data Design

### 3.1 Author Modular, Build Single-File (Kill the Monolith)
- **How you hit it:** Editing a `~9,400`-line `public/index.html` made merges terrifying; splitting it in Milestone 1 (`statePersistence.js`, `chatMoodEngine.js`, `providerEngine.js`, `modalsAndChatUI.js`) made `fix/v2.7-mobile-ux` clean and surgical.
- **The Rule:** Treat a single-file `.html` purely as a **compiled output**, never the file you edit by hand. Keep source files small, focused, and single-purpose.

### 3.2 Separate Content & Configuration From Engine Code
- **How you hit it:** Hardcoding Alice's hair/eyes/outfits inside `generateExpressionPortrait()` and global storage keys prevented 1-photo custom characters from working cleanly.
- **The Rule:** Never hardcode character traits, names, outfits, or storage keys inside engine logic. Namespace persisted data by `characterId` and drive character/room behavior from swappable config profiles.

### 3.3 Decouple Independent Capabilities
- **How you hit it:** Chat became multi-provider (`v2.3.0`), while image generation remained coupled to Gemini—breaking expression/selfie generation on the APK whenever using OpenRouter, Groq, Claude, or Ollama.
- **The Rule:** Independent features (Chat LLM, Image Generator, Voice Pack, Offline Affective Engine) should never assume they all come from the same provider or API key.

### 3.4 Pick the Right Data Format & Keep Secrets Out of Backups
- **How you hit it:** Checking what belonged inside the JSON backup after hitting Android's clipboard truncation limit.
- **The Rule:**
  - **JSON** is the gold standard for lightweight text backups (memories, chat log, profiles, mood state)—keep it minified and free of duplicate mirrors.
  - **Never** stuff base64 images/audio into text JSON backups (use a `.zip` bundle if you ever export full media packs later).
  - **Never** include API keys or secrets in shareable backups or Git repos.
  - **Don't over-engineer storage early:** `localStorage` + `SharedPreferences` is great for dozens of memories; only graduate live text storage to `IndexedDB`/SQLite when you reach thousands of searchable messages.

### 3.5 Defensive Parsing & Deterministic Fallbacks (Never Trust External APIs)
- **How you hit it:** Third-party OpenAI proxies (`pawan.krd`) returning `422` or omitting/mangling emotion tags, and LLMs occasionally forgetting to save obvious facts like your name into memory.
- **The Rule:** External APIs and LLMs are unpredictable. Parse permissively, strip unknown control tags so raw markup never leaks into the UI, and pair probabilistic AI outputs with lightweight deterministic fallbacks (like a local affective lexicon or explicit EN/ID name-intro detector).

### 3.6 Expose Intent-Based Presets, Not Raw Engine Knobs (and Measure First)
- **How you hit it:** Asking during Milestone 3 whether to add a Quality setting on top of `HDR` and `Low-RAM` toggles to support both lightweight phones and heavier future visuals.
- **The Rule:** Instead of exposing 6 cryptic graphics switches (`bypassHDR`, `MAX_RENDER_PIXELS`, `LRU slots`, shadow resolution), bundle them behind 3–4 clean intent-based presets (**Auto / Lite / Balanced / Ultra**) driven by one config table—and **measure real FPS & heat on actual devices first** before deciding where each tier's defaults belong.

### 3.7 Never Confuse a Cache With the Source of Truth
- **How you hit it:** After bounding `PortraitCacheManager` to 10 GPU texture slots in Milestone 3, already-generated portraits in Gemini Canvas lost their "Generated" status and reverted to the placeholder photo once evicted.
- **The Rule:** A **cache** (like GPU VRAM slots) is disposable speed memory—it must **never** be the app's source of truth for whether user data exists. Keep lightweight saved assets/flags separate from GPU texture eviction so evicted portraits reload seamlessly without losing user work or wasting API calls.

### 3.8 Do the Multiplication Early (Avoid "Combinatorial Explosion")
- **How you hit it:** Exploring multi-angle side-profile sprites (`3 angles`) and multiple room positions (`4 spots`) on top of `4 outfits × 37 expressions`.
- **The Rule:** Content dimensions multiply fast (`4 × 37 = 148` → `× 3 angles = 444` → `× 4 spots = 1,776` images!). Always multiply dimensions on paper before committing to an asset architecture, and break the multiplication using shared presets, smaller core subsets per spot, or on-demand generation.

### 3.9 Consolidation ≠ Duplication (One Canonical Home, Zero Redirect Tabs & Separate `Auto` From Tiers)
- **How you hit it:** Testing Milestone 4a (`v2.9.0-beta`) revealed that adding a 4-tab `⚙️ Settings` modal *without* removing the old Room/Chat/Voice settings buttons created triple redundancy and a hollow `Character` tab made only of redirect links—while putting `Auto` as a 4th box beside `Lite / Balanced / Ultra` made Graphics Quality harder to scan.
- **The Rule:**
  1. **Move, don't duplicate:** Every setting belongs in **one canonical home**—keep bottom sheets purely for in-scene play (`Chat`, `Studio`, `Room` props/lighting/camera), and put setup controls (`Audio & Graphics`, `AI & API`, `Memory & Data`) inside `⚙️ Settings` with zero hollow redirect tabs.
  2. **Separate "Who chooses?" from "What level?":** `Auto` is a controller, not a quality tier—model it as an **`Auto` toggle** above a clean 3-segment `[Lite | Balanced | Ultra]` bar (dimming manual tiers while highlighting whichever tier `Auto` picked).

### 3.10 Never Splice Raw Database Strings Verbatim Into Conversational Prose
- **How you hit it:** In `v2.9.1-beta`, the offline chat composer (`buildContextBridge`) injected stored memory entries straight into a sentence template (`"Remembering [memory word for word], we can weave that right into today's pace"`). Because memories are stored as **third-person database notes** (`"User's name is Alex"`, `"User likes matcha"`, `"Studying thermodynamics"`), pasting them verbatim into second-person dialogue sounded like broken mad-libs.
- **The Rule:** Data schemas and human dialogue use different grammar. Before referencing stored facts in deterministic/template replies, **parse and grammaticalize** third-person notes into natural second-person phrasing (`"User likes X"` → `"you enjoy X"`, skipping redundant `"User's name is ..."` facts when `userName` is already known)—or fall back to clean context-free phrasing whenever a note doesn't map cleanly.

### 3.11 Respect Cloud Image API Unit Economics & Verify Billing Setup Before Batch Runs
- **How you hit it:** Generating ~70 custom expression portraits (`~2` full 37-pose outfits) burned roughly **\$5 USD**—and a billing-account/tier configuration mistake doubled the real-world charge from `~Rp 100,000` to **`Rp 200,000`** before it showed up!
- **The Rule:**
  1. **Image APIs cost ~200–500× more per call than text chat:** At `~\$0.04–\$0.08` per image, batch loops (`Full 32 Pack` × multiple outfits) add up to real money fast.
  2. **Audit billing & set a hard monthly spend cap FIRST:** Before running any batch generator on a paid key, double-check which billing account, currency, tax/tier rules, and free-credit pool your API key belongs to, and set a hard budget cap (`\$2`–`\$5`).
  3. **Test `1` pose → `Quick 5` → `Full 32`, and export `.zip` immediately:** Never batch-generate 32+ poses until 1 test pose nails face lock and chroma-keying; prototype in free Gemini Canvas when possible, and export `.zip` right away so paid generations are backed up forever.

### 3.12 Beware Capitalized `ONLY / NEVER` Refusal Bias in LLM Prompts (and Design Hot + Cold "External Brain" Memory)
- **How you hit it:** After tightening Milestone `4b`'s `MEMORY RULE` prompt with capitalized **`ONLY if ... NEVER log ... Return []`** to stop junk meta-notes, online LLMs over-corrected into near-100% refusal—returning `"new_memories": []` across real chats while the local regex safety net only knew 5 narrow sentence templates! You also spotted the architectural limit behind `MAX_MEMORIES = 40`: FIFO-deleting slot 1 when slot 41 arrives throws away long-term companion history.
- **The Rule:**
  1. **Frame LLM extraction rules positively with concrete examples, then filter deterministically in code:** Heavy `ONLY / NEVER` legalese makes instruction-tuned models play it safe by emitting `[]`. Encourage capturing genuine personal facts (preferences, studies/work, projects, pets, milestones) and let `filterEnduringMemories()` strip fleeting meta-notes afterward—paired with a broader bilingual EN/ID local catcher so `[tag]`-mode models remember facts too.
  2. **Evict to a Cold Archive ("External Brain"), not `/dev/null`:** Just like `CONTEXT.md` + `docs/`, keep a small **Pinned + Rolling Hot Window** in the prompt (`~25–40` items) and move older memories into an on-device **Cold Archive** (`IndexedDB`/JSON) retrieved on demand via `0.2 ms` keyword/tag scoring (`0` extra LLM calls, zero lost history).

---

## 4. Mobile, Android & Quality Assurance

### 4.1 Guard Your Signing Keystore Like a House Key
- **How you hit it:** Switching to a fresh Antigravity session generated a new signing key, causing Android to block updating the new APK over your existing `v2.6.2` install.
- **The Rule:** Android verifies app ownership using the **signing keystore** (not the app name). Keep **one** persistent keystore safely backed up in private storage (e.g., private Google Drive — **never** committed to GitHub!) so every future `versionCode` updates smoothly in-place.

### 4.2 WebView ≠ Full Browser (Test on Real Phones & Bridge OS Features)
- **How you hit it:** `<a download>` on a `blob:` URL silently failed on Android WebView, copy-paste hit Android's clipboard cap, and mobile keyboards clipped flex chat layouts (`min-h-0`).
- **The Rule:** Android WebView behaves differently from desktop Chrome. Always test on a real phone, and route OS-level features (saving files to `Downloads`, saving selfies to Gallery, CORS-free HTTP, persistent storage) through a native bridge (`AndroidBridge`).

### 4.3 Automated Regression Tests (`npm test`) Are Your Safety Net
- **How you hit it:** Growing your test suite from `20/20` → `27/27` → `29/29` → `35/35` → `38/38` → `39/39` let you split 9,400 lines into modules and ship engine/mobile/API/landscape upgrades without silently breaking older features.
- **The Rule:** Every time you fix a real bug, add an automated test that reproduces it. Once tested, that exact bug can never quietly sneak back in later.

### 4.4 Use Guardrail Tests — and Test the Real Goal, Not Brittle Code Strings
- **How you hit it:** During Milestone 3 planning, your automated `< 1,500`-line guardrail test automatically caught a `1,894`-line upstream file and forced a clean split into `studyRoomArchitecture.js` + `studyRoomV2.js`. Meanwhile, Test 1's old string check (`!includes('deskSpotLight.castShadow')`) had to evolve to test the *real goal* (static-baked shadows + zero shadow-casting `PointLight`s) instead of banning a safe static-baked `SpotLight`.
- **The Rule:** Add automated **guardrail tests** (file-size caps, no circular imports, canonical key names) so bad habits get caught before merge—and when updating an old test, never just delete it; rewrite it to check the true underlying rule.

### 4.5 Diagnose the Root Cause Before Patching Symptoms
- **How you hit it:** Asking for a root-cause diagnosis before coding Milestone 3's Stabilization Pass uncovered exact smoking guns (shadow maps accidentally re-baking on every tap, the lamp shade aiming backward and self-shadowing its own bulb, and `aliceRimHalo` sitting inside the click hitbox) instead of guessing with crude workarounds.
- **The Rule:** Always ask *"Why is this actually happening?"* and trace the exact offending lines before writing fixes—true root-cause fixes are usually cleaner, faster, and smaller than symptom band-aids.

### 4.6 Watch for Mobile "Ghost Clicks" (Tap-Through) When Opening Modals From a Canvas
- **How you hit it:** Double-tapping the 3D Wall Calendar on mobile opened the Weekly Schedule modal and immediately auto-clicked **"Monday (Red Turtleneck)"** underneath your finger.
- **The Rule:** On touchscreens, firing UI navigation on `pointerup`/`touchend` can let the browser's delayed synthetic `click` event (~50–300 ms later) land on whatever button just appeared under the same `(x, y)` coordinates. Always guard newly opened modals against tap-through (defer opening until after the click cycle or ignore clicks for ~300 ms).

### 4.7 Test Audio & Graphics Across *Both* Phone and Desktop (Hardware Lies!)
- **How you hit it:** Rain audio sounded balanced on phone speakers (which physically roll off bass) but drowned out the Rhodes piano on desktop speakers/headphones; meanwhile Desktop Gemini Canvas blinked black inside an iframe while Mobile Gemini Canvas ran butter-smooth.
- **The Rule:** Phone speakers hide low-mid frequency mud (use a high-pass filter on ambient rain/noise so it balances on headphones too), and WebGL inside desktop iframes behaves differently from mobile WebView (avoid mid-frame DPR/FBO resizing). Always test both platforms before declaring a Milestone done.

### 4.8 Understand AI Workspace / Sandbox Isolation Limits
- **How you hit it:** Connecting GitHub mid-session didn't mount into an already-provisioned VM, fresh sessions lost local VM signing keys until backed up to Drive, and `gh release create` hit an `HTTP 401` proxy error on `uploads.github.com` inside the VM sandbox.
- **The Rule:**
  - **Attach GitHub at session start** (mid-session repo connects don't retrofit onto an older VM).
  - **Never rely on VM disk for irreplaceable secrets** — store your Android signing keystore in private Google Drive (`AliceStudyRoom-Signing`) and restore it at build time.
  - **Skip CLI binary uploads on GitHub Releases:** `uploads.github.com` always returns `401` inside the VM proxy, so create the tag + text release notes via `gh release create` (no file args) and go straight to attaching the `.apk` and `.html` via **Edit Release** on GitHub web.

### 4.9 Give One System Ownership of Canvas CSS Size (The Three.js `setSize(..., false)` Trap)
- **How you hit it:** Rotating `v2.8.0` to landscape on Android left the 3D room squished into the left half of the screen with a black void on the right and vertically stretched proportions—because initial boot called `renderer.setSize(w, h)` (default `updateStyle = true`, stamping inline portrait `style="width: ...px; height: ...px"` onto `<canvas>`), while `resizeStudyRoom()` later called `renderer.setSize(w, h, false)` and never updated those inline styles!
- **The Rule:** Never mix JS inline pixel sizing with CSS `width: 100%; height: 100%` layout—inline styles always win in CSS specificity. Let CSS own display dimensions exclusively, pass `updateStyle = false` to **every** `renderer.setSize(w, h, false)` call (including boot!), and test portrait ↔ landscape rotation on a real device after any resize refactor.

### 4.10 Drive Continuous Motion via `rAF`/`dt` (Never OS `keydown` Repeat) & Avoid `opacity < 1` Inline Text Over `backdrop-filter`
- **How you hit it:** Testing `v2.9.0-beta` surfaced two subtle browser/GPU behaviors: (1) desktop `WASD`/Arrow camera orbiting felt choppy because it stepped `camera.position` directly inside `keydown` (inheriting the OS's `~500 ms` repeat delay + discrete `15–30 Hz` jumps), and (2) `*italic*` chat text (`<em class="italic opacity-90">`) flickered when dragging the chat capsule because `opacity < 1` spawned an offscreen compositing group over `backdrop-filter: blur(14px)` during unthrottled `pointermove` height reflows.
- **The Rule:**
  1. For continuous keyboard movement/orbiting, track held keys in a `Set` (`keydown` / `keyup` / `blur`) and integrate smooth `dt`-scaled velocity inside `requestAnimationFrame`.
  2. Throttle pointer-drag layout resizes with `requestAnimationFrame`, and style dimmed text inside blurred glass panels using **RGBA text color** (`color: rgba(...)`) rather than `opacity < 1`.

### 4.11 Desktop Canvas `data:` Downloads vs. Mobile In-App WebView `DownloadListener` (`blob:null` Trap)
- **How you hit it:** Testing `v2.9.1-beta` revealed a critical split between **Desktop Gemini Canvas** and the **Android Gemini mobile app**: on Desktop Gemini Canvas, Selfie (`<a href="data:image/png;base64,..." download>`) **immediately downloaded** to disk, while `Export JSON` (`URL.createObjectURL(blob)` → `blob:null/...` inside an opaque-origin `sandbox="allow-scripts allow-downloads"` iframe, plus our `isCanvasOnlyMode()` early return) did not download! Meanwhile, on the **Android Gemini mobile app**, *both* `<a download>` and long-press `<img>` failed because Google's native Android WebView omits a `DownloadListener` and image context menu.
- **The Rule:**
  1. Inside opaque-origin (`null`) sandboxed iframes on desktop, `URL.createObjectURL(blob)` (`blob:null/...`) can be dropped while **`data:<mime>;base64,...` on `<a download>` succeeds** whenever `allow-downloads` is present! Never skip `<a download>` with a blanket Canvas flag—trigger a `data:` download **and** populate clipboard/paste fallback simultaneously so Desktop Canvas gets instant file downloads while Mobile Gemini WebView gets instant clipboard copy.
  2. Unify standalone `.html` and `.apk` features instead of crippling `.html` behind `data-canvas-only`: give `.html` the **full multi-provider Settings UI** with **automatic Gemini Canvas fallback** whenever the Gemini key is left blank.

### 4.12 Three Silent Traps in Mobile WebViews & Keyboards: `display: none` Copy, **Gboard's Exact `20,000`-Char Truncation**, & Mobile Selfie Share
- **How you hit it:** Testing `v2.9.1-beta`–`beta.3` across Android Gemini Canvas, Gboard, Windows Shared Clipboard, and the APK uncovered a remarkable forensic chain:
  1. **`Copy Pack` showed `"Copied!"` yet left the clipboard empty** when `copyTextWithFallback` selected `#memory-transfer-textarea` inside a closed (`display: none`) `#settings-modal` (Blink's `execCommand('copy')` returns `true` on 0 selected chars!).
  2. **Gboard's Clipboard Tray Hard-Chops Pasted Chips at Exactly `20,000` Characters!** Diffing the pasted files proved Android's OS `ClipboardManager` held all **`89,989` + `44,557` chars** intact (syncing cleanly to PC via Windows Connected Devices!), while tapping the chip on **Gboard's Android keyboard** truncated both lines to **exactly `20,000` chars** (`40,002` bytes)—and `file://` inside the APK blocked `navigator.clipboard.readText()`, forcing manual keyboard paste!
  3. **Selfie download on Android Gemini mobile app:** Because Google's Android WebView lacks a `DownloadListener`, `<a href="data:..." download>` works on Desktop Canvas yet fails on the mobile app.
- **The Rule:**
  1. Never select inside `display: none` for `execCommand('copy')`.
  2. **Never render dynamic `Part 1..N` button walls** (74 poses spawned **81 buttons** that pushed the modal's `✕` close button completely off-screen!). Instead, use a clean **Method + Scope Dropdown** (`Download .zip` / `Share File` for multi-outfit packs; **1-tap single-clipboard `Copy Pack` scoped per outfit (`≤ 37` poses)** read directly via `@JavascriptInterface getClipboardText()` in the APK!).
  3. Keep `data:` `<a download>` active on desktop while routing mobile WebView selfies through `AndroidBridge` → `navigator.share({ files })` → **`✨ Clean Frame`**.

### 4.13 Low RAM Usage ≠ High FPS: Spot GPU Fill-Rate & `backdrop-filter` Bottlenecks on Legacy Phones
- **How you hit it:** Testing `Lite` mode on a **2017 Samsung Galaxy A5** (`Exynos 7880` / 3-core `Mali-T830 MP3`, 3 GB RAM) stayed comfortably **under `300 MB` RAM** (proving texture/FBO memory caps worked!), yet still ran choppy even on the lowest setting.
- **The Rule:** Memory pressure (RAM/VRAM) and **per-pixel fragment cost (fill-rate)** are completely separate bottlenecks. Even with `bypassHDR: true` (`0` HDR bloom FBOs), older mobile GPUs choke on **(a) multi-light GGX PBR (`MeshStandardMaterial` × 6 lights + shadow lookups at `1.1 MP`)**, **(b) procedural multi-octave FBM noise shaders**, and **(c) CSS `backdrop-filter: blur()`** over a live 1080p WebGL canvas (which forces a full-screen compositor blur pass every frame). True low-end `Lite` modes must cut **shader & compositor work per pixel** (`backdrop-filter: none`, baking/disabling secondary `PointLight`s & shadows, and dropping pixel budget to `~0.5 MP`), not just texture count.

### 4.14 Never Skip `OrbitControls.update()` During Camera Lerps—and Always Cap Modal Height (`max-h-[85dvh]`)
- **How you hit it:** Two sharp regressions in `v2.9.1-beta.4`: (1) changing `else { controls.update(); }` to `else if (!camAnim.active) { controls.update(); }` broke every camera transition (opening Chat/Character, rotating phone, pressing `R`) because Three.js **`OrbitControls.update()` is what calls `camera.lookAt(controls.target)`**—skipping it translated the camera while staring sideways off-bounds, then violently snapped on the final frame! And (2) `#pack-card-modal` lacked `max-h-[85dvh]` + scrollable body, trapping the user when content grew tall.
- **The Rule:**
  1. Keep `controls.update()` running every frame during `camAnim`; to flush leftover mouse damping before a preset transition, toggle `controls.enableDamping = false; controls.update(); controls.enableDamping = true;` **once** at transition start.
  2. **Every** modal shell must have `max-h-[85dvh] flex flex-col` with a `shrink-0` header (`✕` always reachable!) and an `overflow-y-auto` body.

### 4.15 Five Classic Device-vs-Code Blindspots (`z-index` Toasts, `19.5:9` Wide-Angle Stretch, `gl_PointSize` Caps, Phone Speaker Crackle & Single-Branch `git fetch`)
- **How you hit it:** Real-phone QA on `v2.9.2-beta.1` (`19.5:9` Android screen) caught 5 textbook cross-layer bugs in a single pass:
  1. **Invisible "Saved!" Toast:** `#toast-container` (`z-[58]`) fired cleanly *behind* `#selfie-preview-modal` (`z-[60]`), making Gallery saves look silent.
  2. **`19.5:9` Landscape Edge Stretch:** A `44°` *vertical* FOV becomes an **`~83°` wide-angle horizontal FOV** on a `2.17:1` (`19.5:9`) phone in landscape—so shifting Alice into the left half of the screen when a right-side sheet opens stretches her horizontally compared to flat `1:1` UI thumbnails!
  3. **Mobile `gl_PointSize` Clamp:** `THREE.Points` steam puffs looked tiny and faint because mobile GPUs clamp `ALIASED_POINT_SIZE_RANGE` (~`63px`), whereas world-space `THREE.Sprite` billboards scale cleanly at any resolution.
  4. **Phone-Speaker "Vinyl Crackle" = Static:** Routing 1-sample digital pops through a `1.9 kHz` high-pass filter with no low-pass roll-off sounds like lo-fi dust on bass-rich headphones, but reads as harsh speaker crackling on bass-less phone speakers (especially without `AudioContext({ latencyHint: 'playback' })`).
  5. **Single-Branch Cloud Clones:** Cloud sandboxes cloned with `+refs/heads/main:refs/remotes/origin/main` hide remote feature branches from `git fetch origin` until you check `git ls-remote --heads origin` or widen `remote.origin.fetch` to `+refs/heads/*:refs/remotes/origin/*`.
- **The Rule:** Keep global toast layers above every modal (`z-[80]+`), dolly back with a narrower vertical FOV on `aspect > 1.95` ultrawide screens, use world-space sprites/quads instead of oversized `gl_PointSize` particles, low-pass procedural noise transients for phone speakers, and verify `git ls-remote` before assuming a remote branch wasn't pushed.

### 4.16 VSync Harmonics (`40 Hz ÷ 2 = 20 FPS`), Real vs. Watchdog Telemetry & Legacy WebAudio DSP Starvation
- **How you hit it:** Milestone `4d` (`v2.9.3`) uncovered 3 crisp real-hardware physics lessons:
  1. **VSync Harmonics Explained Both `40 FPS` & `20 FPS` Idle:** When a Windows laptop panel runs at `40 Hz` (`25 ms` per `requestAnimationFrame` vsync — common on battery / Intel Display Power Saving), forcing the discrete GPU has zero effect because the *display itself* ticks every `25 ms`. Then our `33 ms` idle skip skips tick 1 (`25 < 33`) and renders tick 2 (`50 >= 33`), producing an exact `40 ÷ 2 = 20 FPS` idle harmonic!
  2. **Separate *Display* Telemetry From *Watchdog* EWMA:** Hardcoding `fps = idlePaced ? 30 : ...` hid real performance (`22 FPS` on a legacy phone) and made idle pacing unverifiable. Tracking a separate `displayEwmaMs` on every rendered frame while freezing `ewmaMs` during intentional pacing shows exact real FPS without triggering false DPR drops.
  3. **WebAudio `ConvolverNode` + Audio-Rate `BiquadFilter` Starves Legacy CPUs:** On the 2017 Galaxy A5 (`Exynos 7880`), running a `0.85s` stereo FFT `ConvolverNode` alongside an `OscillatorNode` modulating `rainFilter.frequency` at audio-rate (`48,000` coefficient recalcs/sec) caused audio underrun crackling when Rain turned on; bypassing both in `Lite` mode eliminated crackling completely and even lifted frame smoothness.
- **The Rule:** Never hardcode telemetry numbers (always measure `displayEwmaMs` separately from closed-loop watchdog state), recognize `rAF` divisors (`40 Hz → 20 FPS`, `60 Hz → 30 FPS`), and strip `ConvolverNode` + audio-rate filter modulation in `Lite` mode for legacy CPUs.

### 4.17 Gemini 4 / 3.x Thinking-Token `MAX_TOKENS` Starvation & Precompiled `tailwind.css` Arbitrary Classes
- **How you hit it:** During Milestone `5a` (`v2.10.0-beta.2`), two subtle platform traps surfaced:
  1. **Thinking Tokens Eat `maxOutputTokens`:** On `gemini-4-*` (`gemini-4-hydrogen`, etc.) and thinking-level `gemini-3.*` models (`gemini-3.8-flash`, `gemini-3.5-flash-lite`), internal reasoning tokens count against `maxOutputTokens`. With a `600`-token chat cap and default `HIGH` thinking, the model spent all `600` tokens on `thought: true` parts and returned `finishReason: 'MAX_TOKENS'` with zero reply text—silently triggering `"Offline reply"`.
  2. **Uncompiled Tailwind Arbitrary Classes:** Adding `max-w-[330px]` to `public/index.html` worked only if Tailwind CDN ran, because our offline `public/vendor/tailwind.css` is precompiled and did not contain `.max-w-[330px]`.
- **The Rule:**
  1. For `isGeminiThinkingLevelModel(model)`, always set `thinkingConfig: { thinkingLevel: 'LOW' }` (never `'MINIMAL'` or deprecated `thinkingBudget`, which return `400`), enforce `maxOutputTokens >= 8192` (`4096` for vision describe), strip `responseSchema` *before* `thinkingConfig` on `400`, and strip `thinkingConfig` when falling back to `gemini-2.5-*`.
  2. Always place custom sizing rules (like `#plutchik-svg { max-width: 330px; }`) in `public/styles/app.css` unless verified in `public/vendor/tailwind.css`.

### 4.18 Single-Turn Tests Hide Multi-Turn Affective Locks (Turn Decay, Echo Guard & Extreme-Key Step-Down)
- **How you hit it:** During Milestone `5b` (`v2.10.1-beta.2`), `"I am heartbroken and exhausted"` spiked `sadness >= 0.75` (`grief`). Every isolated single-turn test passed, yet real sequential chatting (`"What exam do we study tomorrow?"` → `"I am so tired tonight"` seconds later) stayed permanently locked in `grief` because wall-clock `0.05/min` decay barely moved across 10 seconds, `moodToExpressionKey()` returned `grief` again, and `reconcileTurnAffect()` pumped `+0.28` back into `sadness` for the expression that had just echoed out.
- **The Rule:**
  1. Combine wall-clock decay with **per-turn conversational relaxation** (`applyTurnRelaxation`) scaled by `decay_rate`, pulling non-reinforced acute axes briskly toward baseline on neutral/positive turns and topic shifts.
  2. **Echo-guard post-turn impulses:** Never call `applyAcuteTurnImpulse()` on extreme/acute negative axes unless the *current* turn's input carried matching VAD or hint signals.
  3. **Gate consecutive extreme faces (`extremeKeyGate`):** Track `last_expression` and step `grief→sadness`, `terror→apprehension`, `rage→annoyance`, and `loathing→disappointment` on back-to-back turns lacking a fresh extreme trigger—and always test a **single shared-state multi-turn sequence** (`+10s` apart, zero resets).

### 4.19 Flat-Bundle Top-Level Identifier Collisions (`vm.Script` vs. `<script type="module">`)
- **How you hit it:** In `v2.10.2-beta`, both `characterBundleZip.js` and `portraitPackBridge.js` declared a private top-level `function bytesToDataUrl(...)`. Separate native ES modules (Android APK / `server.mjs`) and `vm.Script()` syntax checks all passed silently—yet when `scripts/bundle-modules.mjs` flattened all 51 modules into one `<script type="module">` inside `dist/alice_study_room_v2.10.2-beta.html`, browsers threw `SyntaxError: Identifier 'bytesToDataUrl' has already been declared`, displaying `"Required libraries (Three.js or Tailwind CSS) did not load."` on every launch.
- **The Rule:**
  1. Never duplicate private helper function names across flat-bundled `src/**/*.js` modules—share them from a single leaf module (e.g., `bytesToDataUrl` exported from `portraitPackZip.js`).
  2. Always validate flat-bundled output with **strict ES-module parsing** (`node --check` on a temp `.mjs` file inside `scripts/bundle-modules.mjs`), plus a test (Test `85`) extracting and checking the `<script type="module">` directly from the built single-file `.html` and a live Headless Chrome boot check.

### 4.20 Zero-Branch Shader Blending, Leaf Lookup Routing & Idle-Safe Periodic Clock Ticks
- **How you hit it:** Milestone `5c` (`v2.10.3`) added a 4th twilight preset (**Blue Hour**), 4-preset audio tuning, and a 60s **Auto Real Clock** without touching `windowSkyShader.js`, growing `abyssalLoFiAudio.js` (`1,063` lines), or waking `30 FPS` idle pacing every minute.
- **The Rule:**
  1. **Blend existing shader weight vectors before adding GLSL branches:** Encoding `Blue Hour` as `uModeWeights = (0.62, 0.28, 0.10)` with tuned cobalt-violet room lights kept `windowSkyShader.js` completely zero-branch and preserved the `Lite` 2-octave fill-rate win.
  2. **Route mode switches through a leaf lookup table (`resolveAudioModeProfile()`):** Replacing 7 scattered `this.mode === 'evening'/'morning'` checks in a near-cap module (`abyssalLoFiAudio.js`) with one leaf profile helper kept net line growth at **`0` lines**.
  3. **Guard periodic clock timers against no-op wakeups:** A 60s `Auto Real Clock` interval must compare the resolved preset/slot against current state silently and only call `applyAtmosphereMode()` / `markActiveInteraction()` on a real transition—otherwise it permanently defeats `> 5s` idle pacing.








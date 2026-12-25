# Alice's Study Room — Mobile & Web 2.5D Study Companion (`v2.10.3`)

A cozy, interactive **2.5D-character + enclosed-3D study room companion** built across **53 acyclic ES modules** (`< 1,090` lines each), compiled with **zero runtime CDN dependencies** into a standalone **Android APK**, a **portable single-file HTML** (with Gemini Canvas fallback), and a **local Node dev server & proxy**.

### Key Highlights (`v2.10.3` / `vc48`)
- **Enclosed 3D PBR Room & 4-Preset Time Loop (`5c`):** Beveled study desk, bookshelves, analog Wall Clock & tear-off Calendar, 2-tap Laptop & Notebook, glowing mug with fluffy sprite steam, live GLSL Window Sky & Rain-on-Glass shader with a symmetrical 4-preset time loop (**`Daylight` / `Golden Hour` / `Blue Hour` / `Night`**, idle-safe 60s **Auto Real Clock vs. Lock Time**), **character-agnostic Weekly Schedule**, and **`1× / 2× / 3×` Photo Mode** (`720×1280` / `1080×1920` / `1440×2560`, `Lite` `2×` cap, framing presets & nudges) across portrait and universal side-by-side landscape (`19.5:9` aware).
- **Character Studio v2 (`5a`) & Full Character Bundle `.zip` (`5b.2`):** Zero-warp cylindrical portrait shader with `150 ms` GPU crossfade, positional room relighting, `64×64` alpha-aware raycast pass-through, **148 prebuilt Alice WebP portraits** (`4 outfits × 37 moods`), per-character `outfits[]` CRUD + optional 1-shot vision auto-describe, border-quartile + enclosed-loop chroma cutout, multi-file pack upload + Starter Prompt Kit, and portable `alice-character-bundle-v1` `.zip` Export/Import (bundling profile, `outfits[]`, `bioCard`, `traitSliders`, optional tiered/pinned memories, reference photo, voices, and portraits with built-in Alice protection).
- **Soul & Continuity (`5b`) & Multi-Provider AI:** Expression-First Emotion Engine (15 Expressive Styles, 5–8 contextual pose shortlists, 37-key escape hatch, per-turn conversational decay & `extremeKeyGate`), bilingual EN+ID VAD/GEW perception + 3-layer composable offline replies, canon Marlowe/Yogyakarta Alice `bioCard` + 4 Trait Sliders + Flexible Agency, independent 3-Tier Pin-protected Memory (`Core 16 / Pref 24 / Note 40 = 80`, cloud prompt cap `<= 24`), and decoupled Chat (`Gemini`, `OpenAI`-compatible / `OpenRouter` / `Groq` / `DeepSeek` / `Ollama`, `Claude` + 20 Saved API Profiles) and Portrait Image Providers with automatic Gemini Canvas fallback.
- **4-Bus Audio & Mobile Performance:** Layered **Lo-Fi Rhodes/Felt Piano + dorm reverb + high-passed Rain + 3D Prop Foley** underneath Alice's 13-clip 37-slot Voice Pack; **`Auto` / `Lite` / `Balanced` / `Ultra`** presets (legacy-phone `0.50 MP` fill-rate + WebAudio DSP bypass), always-on `30 FPS` idle pacing, and `Key H` Engine Telemetry HUD.

---

## Quick Start (3 Targets)

### Option A — Local Dev Server + Secure Gemini Proxy
```bash
cp .env.example .env
# Edit .env and set GEMINI_API_KEY=...
npm start   # or: node server.mjs
```
Open `http://127.0.0.1:3000`. Serves `public/` and `src/` ES modules directly while keeping `GEMINI_API_KEY` server-side via `POST /api/gemini/:model`.

### Option B — Standalone Signed Android APK (`dist/AliceStudyRoom-v<ver>-vc<code>.apk`)
```bash
npm run build:apk
# Optional build-time key override for personal sideloading:
GEMINI_API_KEY="your-key" npm run build:apk
```
- Bundles locally compiled Tailwind CSS (`public/vendor/tailwind.css`), Three.js r160 (`public/vendor/three/`), all **148 WebP portraits**, and **13 vocal clips** under `https://appassets.androidplatform.net/` (zero CDN dependencies).
- Native [`AndroidBridge`](./android/java/com/alicestudyroom/app/MainActivity.java) provides `SharedPreferences` dual storage, CORS-free `httpPostJsonAsync`, `MediaStore` 9:16 selfies (`Pictures/AliceStudyRoom/`), `Downloads/AliceStudyRoom/` JSON & `.zip` backups, native clipboard read/write, and `.zip`/`.png`/image/audio file pickers.

> **Security note:** Embedding a Gemini API key at build time is for personal sideloading only. Never distribute public APKs containing a live key.

### Option C — Portable Single-File HTML (`dist/alice_study_room_v<ver>.html`)
```bash
npm run build:singlefile
```
Compiles all `src/` modules (`scripts/bundle-modules.mjs` with strict `node --check` ESM flat-bundle syntax gate), CSS, 148 portraits, and 13 vocal clips into a single self-contained HTML supporting full multi-provider API profiles alongside automatic Gemini Canvas runtime fallback (`data-canvas-fallback="true"`).

---

## Automated Verification (`npm test` & `npm run test:release`)
[`tests/evaluation.test.mjs`](./tests/evaluation.test.mjs) verifies affective/lexicon logic, architectural invariants (`< 1,090`-line & acyclic module caps), and built `dist/` bundle integrity (**`89/89`** passing via `npm run test:release`; **`79 pass, 10 skip`** on a fresh clone before building `dist/`):
```bash
npm run build:singlefile
npm run build:apk
npm run test:release
```
*(Fresh-clone `npm test` runs all `79` pure-logic, doc-sync, and module tests immediately while skipping unbuilt `dist/*.html` / `dist/*.apk` checks; `npm run test:release` sets `STRICT_DIST_TESTS=1` to enforce `89/89` with `0` skips.)*

---

## Governance & Engineering Documentation
- [`AGENTS.md`](./AGENTS.md) — Multi-AI git sync, Single-Writer Lanes, Intake Triage Gate & doc ownership
- [`CONTEXT.md`](./CONTEXT.md) — Active build baseline (`v2.10.3` / `vc48`), standing rules & validated technical guardrails
- [`BACKLOG.md`](./BACKLOG.md) — Canonical Milestone `1–8` roadmap & `## Idea Pool`
- [`docs/PLAYBOOK.md`](./docs/PLAYBOOK.md) — Glossary & Beat 0–5 development workflow
- [`docs/QA_TESTING_GUIDE.md`](./docs/QA_TESTING_GUIDE.md) — 3-Layer Testing Pyramid & `HT-01`–`HT-23` human QA manual
- [`docs/DEVELOPER_FIELD_GUIDE.md`](./docs/DEVELOPER_FIELD_GUIDE.md) — Real-device engineering lessons (`1.1`–`4.20`)
- [`docs/AUDIT_GUIDE.md`](./docs/AUDIT_GUIDE.md) — Read-only 6-Pillar audit checklist & archived reports under [`docs/audits/`](./docs/audits/)
- [`docs/PROJECT_HISTORY_AND_CHANGELOG.md`](./docs/PROJECT_HISTORY_AND_CHANGELOG.md) — Release history (`v1.0.0` → `v2.10.3`) & codebase map

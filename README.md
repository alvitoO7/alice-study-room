# Alice's Study Room — Mobile & Web 2.5D Study Companion (`v2.9.3`)

A cozy, interactive **2.5D-character + enclosed-3D study room companion** built across **43 acyclic ES modules** (`< 1,200` lines each), compiled with **zero runtime CDN dependencies** into a standalone **Android APK**, a **portable single-file HTML** (with Gemini Canvas fallback), and a **local Node dev server & proxy**.

### Key Highlights (`v2.9.3` / `vc36`)
- **Enclosed 3D PBR Room & Shaders:** Beveled study desk, bookshelves, analog Wall Clock & tear-off Calendar, 2-tap Laptop & Notebook, glowing mug with sprite steam, and a live GLSL Window Sky & Rain-on-Glass shader (`Evening`, `Morning`, `Weekend`), framed across portrait and universal side-by-side landscape (`19.5:9` aware).
- **2.5D Character & 148-Portrait Offline Wardrobe:** Zero-warp cylindrical portrait shader with `150 ms` GPU crossfade, positional room relighting, `64×64` alpha-aware raycast pass-through, and **148 prebuilt WebP portraits** (`4 outfits × 37 moods`: 5 Signature Desk Poses + 32 Plutchik wheel), plus 1-photo Face-Lock custom companions and `.zip` / PNG `alPk` pack transfer.
- **Persistent 37-Mood Affective Engine & Multi-Provider AI:** Bilingual EN+ID VAD/GEW perception + 8-axis Plutchik decay/regulation engine (`characterId`-namespaced), 3-layer composable offline replies, decoupled Chat (`Gemini`, `OpenAI`-compatible / `OpenRouter` / `Groq` / `DeepSeek` / `Ollama`, `Claude` + 20 Saved API Profiles) and Portrait Image Providers, plus automatic Gemini Canvas fallback.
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
Compiles all `src/` modules (`scripts/bundle-modules.mjs`), CSS, 148 portraits, and 13 vocal clips into a single self-contained HTML supporting full multi-provider API profiles alongside automatic Gemini Canvas runtime fallback (`data-canvas-fallback="true"`).

---

## Automated Verification (`npm test`)
[`tests/evaluation.test.mjs`](./tests/evaluation.test.mjs) verifies affective/lexicon logic, architectural invariants (`< 1,200`-line & acyclic module caps), and built `dist/` bundle integrity (`63/63` passing):
```bash
npm run build:singlefile
npm run build:apk
npm test
```
*(Fresh clones require building both gitignored `dist/*.html` and `dist/*.apk` artifacts before running `npm test`.)*

---

## Governance & Engineering Documentation
- [`AGENTS.md`](./AGENTS.md) — Multi-AI git sync, Single-Writer Lanes, Intake Triage Gate & doc ownership
- [`CONTEXT.md`](./CONTEXT.md) — Active build baseline (`v2.9.3` / `vc36`), standing rules & validated technical guardrails
- [`BACKLOG.md`](./BACKLOG.md) — Canonical Milestone `1–8` roadmap & `## Idea Pool`
- [`docs/PLAYBOOK.md`](./docs/PLAYBOOK.md) — Glossary & Beat 0–5 development workflow
- [`docs/QA_TESTING_GUIDE.md`](./docs/QA_TESTING_GUIDE.md) — 3-Layer Testing Pyramid & `HT-01`–`HT-19` human QA manual
- [`docs/DEVELOPER_FIELD_GUIDE.md`](./docs/DEVELOPER_FIELD_GUIDE.md) — Real-device engineering lessons (`1.1`–`4.16`)
- [`docs/AUDIT_GUIDE.md`](./docs/AUDIT_GUIDE.md) — Read-only 6-Pillar audit checklist & archived reports under [`docs/audits/`](./docs/audits/)
- [`docs/PROJECT_HISTORY_AND_CHANGELOG.md`](./docs/PROJECT_HISTORY_AND_CHANGELOG.md) — Release history (`v1.0.0` → `v2.9.3`) & codebase map

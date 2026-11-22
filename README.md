# Alice's Study Room — Mobile 2.5D Edition (Hardened)

Upgraded from the single-file prototype to execute every recommendation in the project evaluation.

## Quick Start

### Option A: Self-hosted with secure API proxy (zero `npm install` needed to run)
```bash
cp .env.example .env
# Edit .env and set GEMINI_API_KEY=...
node server.mjs
```
Then open `http://127.0.0.1:3000`.
- `GEMINI_API_KEY` stays strictly server-side (`POST /api/gemini/:model` forwards via `x-goog-api-key`).
- All 37 WebP portraits and the reference JPEG are served as cacheable files from `public/assets/`.

### Option B: Android APK (offline assets + integrated Gemini API)
The prebuilt, aligned, signed APK is located at `dist/AliceStudyRoom-v2.apk`. To rebuild it after edits:
```bash
npm run build:apk
# Or override the embedded key at build time:
GEMINI_API_KEY="your-key" npm run build:apk
```
APK highlights:
- Bundles locally compiled Tailwind CSS (`public/vendor/tailwind.css`), Three.js r160 (`public/vendor/three/`), and all 37 WebP portraits + reference photo inside the APK (zero CDN dependencies at runtime).
- Serves bundled files from virtual HTTPS origin `https://appassets.androidplatform.net/` via `WebViewClient.shouldInterceptRequest`.
- **Multi-Provider AI & Saved API Profiles:** Supports Google Gemini (with bundled APK key), OpenAI-compatible APIs (OpenAI, OpenRouter, Groq, DeepSeek, local Ollama, or custom endpoints via CORS-free native Android HTTP), and Anthropic Claude — with customizable model names, temperature, max tokens, extra persona instructions, live connection testing, and up to 20 named **📁 Saved API Profiles** (each storing its own dedicated API key) for 1-tap switching.
- **Persistent Session & Long-Term Memory:** Auto-saves chat history, room atmosphere, outfit, mood, Plutchik toggle, lights, camera preset, and Alice's long-term memories atomically to Android `SharedPreferences` (plus `localStorage`), with an in-app **🧠 Memory & Session** manager to inspect, add, delete, toggle auto-remember, or reset data.
- Native file picker (`onShowFileChooser`), native 9:16 selfie gallery save (`Pictures/AliceStudyRoom/` via `MediaStore`), hardware Back button handling, dark `#100C14` system bars, and adaptive launcher icons.

> **Security note:** Embedding a Gemini API key directly inside an APK is suitable for personal sideloading only. Do not distribute an APK containing a live key publicly—rotate/restrict the key or route requests through `server.mjs` instead.

### Option C: Drop-in Gemini Canvas single-file HTML
Use `dist/alice_s_study_room_mobile_2_5d_edition.html` (rebuilt anytime via `npm run build:singlefile`). It has all fixes applied, inlines the precompiled Tailwind CSS, and keeps the embedded portraits and Canvas runtime API key hook intact.

## Tests
```bash
npm test
```

## Evaluation Fixes Applied
1. **Retry logic & timeouts:** `fetchGeminiWithBackoff` no longer retries non-429 4xx client errors, respects `Retry-After`, and enforces `AbortController` timeouts (15s chat, 30s image generation).
2. **Honest offline mode & mood matching:** Offline/fallback chat replies are visibly badged (`Offline Mode` header + `Offline reply` tag + one-time toast). `inferMood` uses word-bounded regexes so substrings (`new`, `made`, `won't`, `wonder`) no longer false-match.
3. **Mobile performance:** Removed the 6-pass cubemap `PointLight` shadow, baked the static directional shadow map once (`shadowMap.autoUpdate = false`), disabled `preserveDrawingBuffer`, added `visibilitychange` render/audio pause and idle frame throttling, eliminated per-frame `Vector3`/kinetics allocations, and fixed the `puffExtraSteam()` texture leak.
4. **Accessibility:** Re-enabled pinch-zoom (WCAG 1.4.4), added `aria-label`/`aria-pressed`/`aria-expanded`/`role="dialog"`/`role="switch"` and keyboard `Escape`/SVG controls, associated slider `<label>` elements, added `:focus-visible` outlines, raised minimum UI font size to 12px (`text-xs`), and added CSS + JS `prefers-reduced-motion` support.
5. **Deployment outside Canvas:** Extracted 38 base64 images (~74% HTML size reduction) into `public/assets/`, added a zero-dependency Node.js Gemini proxy (`server.mjs`), and added local Tailwind + Three.js bundling scripts.
6. **Bug fixes:** Fixed `MobileCozyAudio` rain-loop stacking on rapid toggle, preserved explicit lamp/fairy toggles across atmosphere switches, fixed Plutchik selfie mood mapping and previous camera preset restore, skipped already-cached/prebuilt slots during Expression Pack generation with accurate status reporting, sanitized chat history to always start with a `user` turn, computed the current Weekly Schedule slot dynamically from `new Date()`, and added honest boot/CDN failure UI.

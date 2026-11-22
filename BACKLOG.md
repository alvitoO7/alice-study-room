# Project Backlog & Real-Device Testing Queue (`BACKLOG.md`)

> Tracked issues and planned improvements discovered during real-device APK and web testing on `v2.7.x`.
> See [`CONTEXT.md`](./CONTEXT.md) for standing workflow rules, architecture constraints, and the overall Checkpoint roadmap.

---

## Completed — `fix/v2.7-mobile-ux` *(Merged to `main` in `v2.7.1-beta` / `versionCode 16`)*

- [x] **[P0 - Data] Android WebView JSON backup export & clipboard truncation** *(Done)*
  - **Fix:** Added native `AndroidBridge.saveBackupJson()` in `MainActivity.java` saving full text-only JSON directly to `Downloads/AliceStudyRoom/<filename>.json` via `MediaStore.Downloads` (API 29+) / external Downloads fallback; added minified `buildCompactBackupJson()` omitting redundant v1 mirrors & `chatHistory` (rebuilt cleanly on import) with a `~90 KB` clipboard-cap warning toast.

- [x] **[P1 - Mobile UI] Long chat messages & expanded chat view clipped at bottom** *(Done)*
  - **Fix:** Added `min-h-0` + `pb-4` on `#chat-messages` (compiled into `public/vendor/tailwind.css`), safe `max-height` clamping + `computePortraitChatSheetLayout()` handling both `visualViewport` overlay keyboards and Android `adjustResize`, `kb-open` bottom-nav tuck-away CSS, `min-w-0` + `overflow-wrap: anywhere` on bubbles, and double-pass `scrollChatToBottom()`.

- [x] **[P1 - AI Compatibility] Tolerant emotion-tag parsing for non-major OpenAI-compatible APIs** *(Done)*
  - **Fix:** Fixed `normalizeExpressionCandidate()` so unknown mood words return `null` instead of silently collapsing to `'warm'`, expanded LLM mood synonyms, added `extractAndStripEmotionTag()` (`[tag]`, `**[tag]**`, `(tag)`, `<tag>`, `Emotion: tag`, trailing `[tag]`, stripping unrecognized raw tags cleanly), added `inferExpressionFromOnlineReply()` backed by `v2.7.0`'s bilingual VAD/GEW lexicon + Plutchik engine, and broadened OpenAI-compatible `response_format` retry to cover HTTP `422` and empty `200` responses.

---

## Queued Branch 1 — `fix/memory-and-reset-ux` *(Quality-of-life & memory accuracy fixes — can run next or alongside Checkpoint C)*

- [ ] **[P1 - Memory Accuracy] Auto-memory misses explicit facts like user's name & saves vague behavioral notes**
  - **Problem:** Auto-memory sometimes misses obvious explicit identity facts (such as the user's name, even on Gemini) while saving vague meta/behavioral notes like `"user issued a challenge"`.
  - **Planned Fix:**
    - Investigate why `new_memories` missed explicit identity facts in `src/affective/chatMoodEngine.js` and `src/ui/modalsAndChatUI.js`.
    - Tighten the `MEMORY RULE` prompt to explicitly prioritize concrete enduring facts (name, nickname, preferences, studies/work, goals, pets) over fleeting conversational actions or challenges.
    - Add a lightweight local bilingual EN/ID safety-net detector for explicit self-introductions (`"my name is ..."`, `"call me ..."`, `"nama aku ..."`, `"panggil aku ..."`) when auto-memory is active.

- [ ] **[P2 - Offline Memory] Optional toggle to save offline chats into chat history & memory**
  - **Problem:** Offline replies are strictly excluded from persisted `chatLog`, `chatHistory`, and `memories` by default (`v2.4.0` safety rule), even though `v2.7`'s composable offline engine now produces genuinely helpful conversations.
  - **Planned Fix:**
    - Add an optional toggle **"Allow offline chats to save to chat history & memory"** (disabled by default to preserve `v2.4.0`'s safe default while allowing users to opt in).

- [ ] **[P2 - Reset UX] Granular customizable Reset checklist**
  - **Problem:** `Reset All Data` is currently all-or-nothing, making it risky to clear only chat history, memories, mood state, or custom assets.
  - **Planned Fix:**
    - Replace the single all-or-nothing reset gap with a customizable Reset checklist allowing any combination of: **Chat History**, **Long-Term Memories**, **Mood/Affective State**, **Room/Schedule State**, **Custom Portraits/Voices**, or **All Data**, plus clear scope selection (**Current Character** vs. **All Characters / Everything**).

- [x] **[P2 - Build DX] Versioned build output filenames** *(Done in `feat/abyssal-v3-engine` / `v2.8.0-beta`)*
  - **Fix:** `scripts/build-apk.sh` and `scripts/build-singlefile.mjs` now read `versionName` / `versionCode` from `android/AndroidManifest.xml` and emit versioned filenames (`dist/AliceStudyRoom-v2.8.0-beta-vc17.apk` and `dist/alice_study_room_v2.8.0-beta.html`).

---

## Queued Branch 2 — `refactor/settings-ia` *(Do AFTER Checkpoint C so new graphics/audio settings are included)*

- [ ] **[P2 - UX] Reorganize UI controls & settings modals into logical categories**
  - **Problem:** As Face Studio, Voice Studio, AI Settings, Memory, Mood Inspector, and Checkpoint C graphics/audio controls grow, settings are scattered across separate sheets and modals.
  - **Planned Fix:**
    - Consolidate and group controls and settings modals into four clean, logical categories once Checkpoint C lands:
      1. **Character** (Companion switcher, 1-photo upload, outfits, 37-mood wheel, voice clips)
      2. **AI / APIs** (Chat provider/profiles, decoupled Image Generation provider, Prompt Mode, Deep Appraisal)
      3. **Audio / Graphics** (Lo-Fi/Rhodes/Rain/Reverb/Voice mix, 3D quality, DPR/FPS/HDR controls, 2.5D cutout tuning)
      4. **Memory / Backup** (Long-term memories, collapsible Mood State Inspector & archetypes, native Export/Import, Reset)

- [ ] **[P2 - Graphics UX] Unify `HDR` and `Low-RAM` toggles into an intent-based Graphics Quality preset**
  - **Problem:** Checkpoint C keeps separate compact `HDR` (`bypassHDR`) and `Low-RAM` toggles in Room Controls so we can independently measure real PC and Android WebView FPS/VRAM behavior first.
  - **Planned Fix:**
    - Once real-device PC & phone benchmarks are gathered on `v2.8.0-beta`, unify `HDR` and `Low-RAM` into a single user-friendly **Graphics Quality** selector (`Auto / Lite / Balanced / Ultra`) inside the reorganized Audio / Graphics settings panel.

---

## Queued Branch 3 — `feat/character-studio-v2` *(Dedicated feature branch)*

- [ ] **[P0 - Architecture] Decouple Image Generation provider/key from active Chat provider + manual expression pack uploads**
  - **Problem:** Image generation (expression packs and portrait generation) breaks on the APK whenever the active chat provider is not Gemini (e.g., OpenRouter, Groq, Ollama, Claude, or OpenAI-compatible endpoints).
  - **Planned Fix:**
    - Decouple the **Image Generation** provider/model/API key configuration from the active **Chat** provider inside `src/ai/providerEngine.js` and `src/character/portraitController.js` so users can chat via any provider while still generating portraits with their configured Gemini (or image-capable) key.
    - Add **manual multi-file expression pack uploads** in Face Studio (filename-matched by emotion key, mirroring Voice Studio's bulk uploader) so users can bring pre-generated or custom-drawn expression images completely offline.

- [ ] **[P1 - Quality] Vision auto-describe on uploaded reference photo & per-character outfits**
  - **Problem:** Custom character image generation can lose consistency—especially with headgear (hijab, glasses, hats, accessories)—and currently forces Alice's 4 hardcoded outfits (`red`, `cream`, `denim`, `green`) onto every character.
  - **Planned Fix:**
    - Run an optional one-time **vision auto-describe step** when a new character's first reference photo is uploaded to extract and lock their real physical traits, headgear/accessories, and their photo's own clothing as default **Outfit 1** inside `characterProfile`.
    - Make outfit lists (`outfits[]`) per-character inside `characterProfile` instead of globally applying Alice's outfits to custom companions.

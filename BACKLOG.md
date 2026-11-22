# Project Backlog & Real-Device Testing Queue (`BACKLOG.md`)

> Tracked issues and planned improvements discovered during real-device APK and web testing on `v2.7.0-beta` (`Android versionCode 15`).
> See [`CONTEXT.md`](./CONTEXT.md) for standing workflow rules, architecture constraints, and the overall Checkpoint roadmap.

---

## Queued Branch 1 — `fix/v2.7-mobile-ux` *(Next quick fix before Checkpoint C)*

- **[P0 - Data] Android WebView JSON backup export & clipboard truncation**
  - **Problem:** Mobile JSON backup export (`<a download>` blob link) fails to save a file on Android WebView, and the Copy/Paste JSON fallback gets truncated by Android's clipboard size limit (`TransactionTooLargeException` / silent truncation on large backups).
  - **Planned Fix:**
    - Add a native `AndroidBridge` file export path (e.g., `MediaStore` Downloads / Storage Access Framework `ACTION_CREATE_DOCUMENT`) so tapping Export saves a `.json` file reliably on Android.
    - Offer a compact JSON export option (excluding heavy base64 blobs / keeping text memories, profiles, affective state, and chat history lean) so clipboard Copy/Paste stays well below Android's clipboard cap.

- **[P1 - Mobile UI] Long chat messages & expanded chat view clipped at bottom**
  - **Problem:** Long chat messages and the expanded chat view get clipped at the bottom on mobile screens and cannot be seen or scrolled cleanly.
  - **Planned Fix:**
    - Audit `#sheet-chat`, `#chat-messages`, safe-area bottom insets, flex `min-h-0` / `overflow-y-auto`, and `visualViewport` resize heights so both normal and expanded chat scroll cleanly all the way to the latest message without bottom clipping.

- **[P1 - AI Compatibility] Tolerant emotion-tag parsing for non-major OpenAI-compatible APIs**
  - **Problem:** Non-major OpenAI-compatible endpoints (e.g., `pawan.krd`) frequently omit emotion tags, return plain prose, or format `[emotion]` / JSON fields improperly.
  - **Planned Fix:**
    - Broaden tolerant parsing in `src/affective/chatMoodEngine.js` (handle markdown wrappers, `(emotion)`, `Emotion: ...`, inline/trailing tags, partial JSON) and automatically fall back to `v2.7.0`'s local bilingual affective lexicon + Plutchik engine whenever a reply lacks a valid emotion tag—without marking a valid online reply as offline fallback.

---

## Queued Branch 2 — `refactor/settings-ia` *(Do AFTER Checkpoint C so new graphics/audio settings are included)*

- **[P2 - UX] Reorganize UI controls & settings modals into logical categories**
  - **Problem:** As Face Studio, Voice Studio, AI Settings, Memory, Mood Inspector, and upcoming Checkpoint C graphics/audio controls grow, settings are scattered across separate sheets and modals.
  - **Planned Fix:**
    - Consolidate and group controls and settings modals into four clean, logical categories once Checkpoint C lands:
      1. **Character** (Companion switcher, 1-photo upload, outfits, 37-mood wheel, voice clips)
      2. **AI / APIs** (Chat provider/profiles, decoupled Image Generation provider, Prompt Mode, Deep Appraisal)
      3. **Audio / Graphics** (Lo-Fi/Rhodes/Rain/Reverb/Voice mix, 3D quality, DPR/FPS/HDR controls, 2.5D cutout tuning)
      4. **Memory / Backup** (Long-term memories, collapsible Mood State Inspector & archetypes, native Export/Import, Reset)

---

## Queued Branch 3 — `feat/character-studio-v2` *(Dedicated feature branch)*

- **[P0 - Architecture] Decouple Image Generation provider/key from active Chat provider + manual expression pack uploads**
  - **Problem:** Image generation (expression packs and portrait generation) breaks on the APK whenever the active chat provider is not Gemini (e.g., OpenRouter, Groq, Ollama, Claude, or OpenAI-compatible endpoints).
  - **Planned Fix:**
    - Decouple the **Image Generation** provider/model/API key configuration from the active **Chat** provider inside `src/ai/providerEngine.js` and `src/character/portraitController.js` so users can chat via any provider while still generating portraits with their configured Gemini (or image-capable) key.
    - Add **manual multi-file expression pack uploads** in Face Studio (filename-matched by emotion key, mirroring Voice Studio's bulk uploader) so users can bring pre-generated or custom-drawn expression images completely offline.

- **[P1 - Quality] Vision auto-describe on uploaded reference photo & per-character outfits**
  - **Problem:** Custom character image generation can lose consistency—especially with headgear (hijab, glasses, hats, accessories)—and currently forces Alice's 4 hardcoded outfits (`red`, `cream`, `denim`, `green`) onto every character.
  - **Planned Fix:**
    - Run an optional one-time **vision auto-describe step** when a new character's first reference photo is uploaded to extract and lock their real physical traits, headgear/accessories, and their photo's own clothing as default **Outfit 1** inside `characterProfile`.
    - Make outfit lists (`outfits[]`) per-character inside `characterProfile` instead of globally applying Alice's outfits to custom companions.

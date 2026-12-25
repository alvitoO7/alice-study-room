// ============================================================================
// Secondary Modals & 4-Category Settings Hub Markup (Extracted from index.html)
// - Mounts #selfie-preview-modal, #schedule-modal, and unified #settings-modal
//   (Character | AI / APIs | Audio / Visual | Memory & Backup) into #modals-root
// - Preserves every control ID, aria attribute, and form label idempotently.
// ============================================================================

export function buildSecondaryModalsMarkup() {
  return `
  <!-- PHOTO MODE PREVIEW MODAL (Tap Download OR Long-Press to Save to Photos!) -->
  <div id="selfie-preview-modal" role="dialog" aria-modal="true" aria-labelledby="selfie-preview-title" class="fixed inset-0 z-[60] hidden items-center justify-center p-4 bg-black/80 backdrop-blur-md">
    <div class="glass-surface rounded-3xl p-4 w-full max-w-xs flex flex-col items-center gap-3 border border-amber-200/20">
      <div class="w-full flex items-center justify-between">
        <span id="selfie-preview-title" class="text-xs font-semibold text-amber-50">📸 9:16 Photo Captured</span>
        <button id="btn-close-selfie-preview" type="button" aria-label="Close photo preview" class="tap-btn w-7 h-7 rounded-full bg-white/10 text-xs text-white flex items-center justify-center">✕</button>
      </div>
      <div class="w-full max-h-[60dvh] rounded-2xl overflow-hidden border border-white/20 bg-black flex items-center justify-center">
        <img id="selfie-preview-img" src="" alt="9:16 Photo Mode Capture" class="w-full h-auto max-h-[60dvh] object-contain select-auto" style="-webkit-touch-callout: default;" />
      </div>
      <p class="text-xs text-amber-100/75 text-center leading-snug">
        Tap <strong>Download PNG</strong> below, or <strong>long-press the photo</strong> to save straight to your Camera Roll.
      </p>
      <div id="selfie-save-status" role="status" aria-live="polite" class="hidden w-full px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-300/35 text-xs font-medium text-emerald-100 text-center"></div>
      <div class="w-full grid grid-cols-3 gap-1.5">
        <button id="btn-retake-selfie" type="button" class="tap-btn py-2.5 rounded-xl bg-white/10 text-xs font-semibold text-amber-50">Retake</button>
        <button id="btn-preview-clean-frame" type="button" class="tap-btn py-2.5 rounded-xl bg-white/10 text-xs font-semibold text-amber-100">✨ Clean Frame</button>
        <a id="btn-download-selfie" href="#" download="companion-photo-9x16.png" class="tap-btn py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-rose-500 text-xs font-semibold text-white text-center">Download PNG</a>
      </div>
    </div>
  </div>

  <!-- CHARACTER-AGNOSTIC WEEKLY SCHEDULE MODAL -->
  <div id="schedule-modal" role="dialog" aria-modal="true" aria-labelledby="schedule-modal-title" class="fixed inset-0 z-[55] hidden items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
    <div class="glass-surface rounded-3xl w-full max-w-md max-h-[82dvh] flex flex-col overflow-hidden border border-amber-200/20">
      <div class="px-4 py-3.5 border-b border-white/10 flex items-center justify-between">
        <div>
          <h2 id="schedule-modal-title" class="text-sm font-semibold text-amber-50 flex items-center gap-1.5">📓 Alice's Weekly Schedule</h2>
          <p id="schedule-clock-meta" class="text-xs text-amber-100/65 mt-0.5">Live clock • Tap any day to apply its vibe</p>
        </div>
        <button id="btn-close-schedule" type="button" aria-label="Close weekly schedule" class="tap-btn w-8 h-8 rounded-full bg-white/10 text-xs text-white flex items-center justify-center">✕</button>
      </div>

      <div class="px-4 pt-3 space-y-2">
        <div class="flex items-center gap-1.5">
          <button id="btn-toggle-autoschedule" type="button" role="switch" aria-checked="true" class="tap-btn flex-1 min-w-0 px-3 py-2 rounded-2xl border border-white/15 bg-white/[0.04] flex items-center justify-between gap-2 text-left">
            <div class="min-w-0">
              <div class="text-xs font-semibold text-amber-50">🕒 Auto Real Clock</div>
              <div class="text-xs text-amber-100/60 leading-snug">Syncs Daylight / Golden / Blue Hour / Night &amp; outfits</div>
            </div>
            <span id="autoschedule-toggle-track" class="toggle-track on shrink-0" aria-hidden="true"><span class="toggle-thumb"></span></span>
          </button>
          <button id="btn-sync-schedule-now" type="button" class="tap-btn shrink-0 px-3 py-2.5 rounded-2xl bg-emerald-500/20 border border-emerald-300/35 text-xs font-semibold text-emerald-100 whitespace-nowrap" title="Apply current time slot now">Sync Now</button>
        </div>
      </div>

      <div class="px-4 pt-2.5 flex gap-1.5" role="tablist" aria-label="Schedule period">
        <button type="button" role="tab" aria-selected="true" data-sched-tab="evening" class="sched-tab tap-btn active flex-1 py-2 rounded-xl text-xs font-semibold border border-white/10">🌙 Evenings</button>
        <button type="button" role="tab" aria-selected="false" data-sched-tab="morning" class="sched-tab tap-btn flex-1 py-2 rounded-xl text-xs font-semibold border border-white/10 text-amber-100/75">☀️ Weekdays</button>
        <button type="button" role="tab" aria-selected="false" data-sched-tab="weekend" class="sched-tab tap-btn flex-1 py-2 rounded-xl text-xs font-semibold border border-white/10 text-amber-100/75">🌅 Weekends</button>
      </div>

      <div id="schedule-content" class="p-4 overflow-y-auto custom-scroll space-y-2 text-xs"></div>
    </div>
  </div>

  <!-- UNIFIED 3-CATEGORY SETTINGS HUB (Audio & GFX | AI & API | Memory & Data) -->
  <div id="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-modal-title" class="fixed inset-0 settings-backdrop hidden items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
    <div class="glass-surface settings-modal-shell rounded-3xl w-full max-w-md flex flex-col overflow-hidden border border-rose-300/25">
      <div class="px-4 pt-3.5 pb-3 border-b border-white/10 space-y-2.5 shrink-0">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <h2 id="settings-modal-title" class="text-sm font-semibold text-amber-50 flex items-center gap-1.5 truncate">⚙️ Settings</h2>
            <p id="settings-modal-subtitle" class="text-xs text-amber-100/65 mt-0.5 truncate">Audio, graphics, AI providers &amp; session backup</p>
          </div>
          <button id="btn-close-settings" type="button" aria-label="Close settings" class="tap-btn w-8 h-8 rounded-full bg-white/10 text-xs text-white flex items-center justify-center shrink-0">✕</button>
        </div>

        <div class="settings-tabs-grid" role="tablist" aria-label="Settings categories">
          <button type="button" role="tab" aria-selected="true" data-settings-tab="av" class="settings-tab-btn tap-btn active">
            <span aria-hidden="true">🎛️</span><span>Audio &amp; GFX</span>
          </button>
          <button type="button" role="tab" aria-selected="false" data-settings-tab="ai" class="settings-tab-btn tap-btn">
            <span aria-hidden="true">🤖</span><span>AI &amp; API</span>
          </button>
          <button type="button" role="tab" aria-selected="false" data-settings-tab="memory" class="settings-tab-btn tap-btn">
            <span aria-hidden="true">🧠</span><span>Memory &amp; Data</span>
          </button>
        </div>
      </div>

      <!-- TAB 1: AI & API SETTINGS -->
      <div id="settings-panel-ai" role="tabpanel" class="hidden flex-1 min-h-0 flex flex-col overflow-hidden">
        <div class="p-4 overflow-y-auto custom-scroll space-y-3.5 text-xs flex-1">
          <div id="ai-canvas-runtime-banner" class="hidden rounded-2xl border border-emerald-300/25 bg-emerald-500/10 p-3 flex items-center justify-between gap-2">
            <div>
              <div class="font-semibold text-emerald-100">✨ Gemini Canvas Fallback Ready</div>
              <div class="text-xs text-emerald-100/75 mt-0.5">Leave Gemini API Key blank to authenticate automatically in Gemini Canvas, or configure any custom key / provider below.</div>
            </div>
            <span class="shrink-0 px-2 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-300/35 text-xs font-mono text-emerald-100">Canvas</span>
          </div>

          <div id="ai-profiles-card" class="rounded-2xl border border-white/10 bg-white/[0.03] p-3 space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold uppercase tracking-wider text-amber-100/75">📁 Saved API Profiles</span>
              <span id="ai-profiles-count" class="text-xs font-mono text-rose-200">0 / 20</span>
            </div>
            <div id="ai-profiles-list" class="space-y-1.5"></div>
            <div class="flex items-center gap-1.5 pt-1">
              <label for="ai-profile-name-input" class="sr-only">Profile name</label>
              <input id="ai-profile-name-input" type="text" maxlength="40" autocomplete="off" placeholder="Profile name (e.g. OpenRouter RP, Groq Fast)..." class="flex-1 bg-white/[0.08] border border-white/15 focus:border-rose-400/70 focus:outline-none rounded-xl px-3 py-2 text-xs text-amber-50 placeholder-amber-100/45" />
              <button id="btn-save-ai-profile" type="button" class="tap-btn shrink-0 px-3 py-2 rounded-xl bg-emerald-500/25 border border-emerald-300/40 text-xs font-semibold text-emerald-100">Save Profile</button>
            </div>
          </div>

          <div id="ai-provider-section" class="space-y-1.5">
            <span class="text-xs font-semibold uppercase tracking-wider text-amber-100/70 block">Chat Provider</span>
            <div class="grid grid-cols-3 gap-1.5" role="tablist" aria-label="AI Provider">
              <button type="button" role="tab" aria-selected="true" data-ai-provider="gemini" class="ai-provider-btn tap-btn active py-2 px-2 rounded-xl border border-white/12 text-xs font-semibold">✨ Gemini</button>
              <button type="button" role="tab" aria-selected="false" data-ai-provider="openai" class="ai-provider-btn tap-btn py-2 px-2 rounded-xl border border-white/12 text-xs font-semibold text-amber-100/80">⚡ OpenAI / API</button>
              <button type="button" role="tab" aria-selected="false" data-ai-provider="anthropic" class="ai-provider-btn tap-btn py-2 px-2 rounded-xl border border-white/12 text-xs font-semibold text-amber-100/80">🧠 Claude</button>
            </div>
          </div>

          <div id="ai-openai-presets-wrap" class="hidden space-y-1.5">
            <span class="text-xs font-semibold uppercase tracking-wider text-amber-100/70 block">Quick Presets (OpenAI-Compatible)</span>
            <div class="flex flex-wrap gap-1.5">
              <button type="button" data-ai-preset="openai" class="ai-preset-btn tap-btn px-2.5 py-1 rounded-full bg-white/[0.08] border border-white/12 text-xs font-medium text-amber-50">OpenAI</button>
              <button type="button" data-ai-preset="openrouter" class="ai-preset-btn tap-btn px-2.5 py-1 rounded-full bg-white/[0.08] border border-white/12 text-xs font-medium text-amber-50">OpenRouter</button>
              <button type="button" data-ai-preset="groq" class="ai-preset-btn tap-btn px-2.5 py-1 rounded-full bg-white/[0.08] border border-white/12 text-xs font-medium text-amber-50">Groq</button>
              <button type="button" data-ai-preset="deepseek" class="ai-preset-btn tap-btn px-2.5 py-1 rounded-full bg-white/[0.08] border border-white/12 text-xs font-medium text-amber-50">DeepSeek</button>
              <button type="button" data-ai-preset="ollama" class="ai-preset-btn tap-btn px-2.5 py-1 rounded-full bg-white/[0.08] border border-white/12 text-xs font-medium text-amber-50">Ollama (Local)</button>
            </div>
          </div>

          <div class="space-y-1.5">
            <label for="ai-chat-model-input" class="text-xs font-semibold uppercase tracking-wider text-amber-100/70 block">Chat Model Name</label>
            <input id="ai-chat-model-input" type="text" autocomplete="off" spellcheck="false" placeholder="e.g. gemini-3-flash-preview" class="w-full bg-white/[0.08] border border-white/15 focus:border-rose-400/70 focus:outline-none rounded-xl px-3 py-2 text-xs font-mono text-amber-50 placeholder-amber-100/45" />
            <div id="ai-model-chips" class="flex flex-wrap gap-1"></div>
          </div>

          <div id="ai-image-model-wrap" class="rounded-2xl border border-white/10 bg-white/[0.03] p-3 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold uppercase tracking-wider text-amber-100/70">🎨 Portrait Image Generator</span>
              <span class="text-xs text-amber-100/55">Decoupled</span>
            </div>
            <div class="grid grid-cols-3 gap-1.5" role="group" aria-label="Portrait image provider">
              <button type="button" data-image-provider="gemini" class="ai-image-provider-btn tap-btn active py-1.5 px-2 rounded-xl border border-white/15 text-xs font-semibold">✨ Gemini</button>
              <button type="button" data-image-provider="openai" class="ai-image-provider-btn tap-btn py-1.5 px-2 rounded-xl border border-white/15 text-xs font-semibold text-amber-100/80">🖼️ OpenAI / API</button>
              <button type="button" data-image-provider="off" class="ai-image-provider-btn tap-btn py-1.5 px-2 rounded-xl border border-white/15 text-xs font-semibold text-amber-100/80">🚫 Off</button>
            </div>
            <div id="ai-image-active-fields" class="space-y-2">
              <label for="ai-image-model-input" class="sr-only">Image Generation Model</label>
              <input id="ai-image-model-input" type="text" autocomplete="off" spellcheck="false" placeholder="gemini-3.1-flash-image" class="w-full bg-white/[0.08] border border-white/15 focus:border-rose-400/70 focus:outline-none rounded-xl px-3 py-2 text-xs font-mono text-amber-50 placeholder-amber-100/45" />
              <div id="ai-image-model-chips" class="flex flex-wrap gap-1"></div>
              <button id="btn-toggle-image-overrides" type="button" class="tap-btn w-full py-1 px-2 rounded-lg bg-white/[0.05] border border-white/10 text-xs text-amber-100/75 flex items-center justify-between">
                <span>Optional Image Endpoint / Key Override</span>
                <span id="ai-image-override-chevron">▾</span>
              </button>
              <div id="ai-image-override-panel" class="hidden space-y-1.5 pt-1">
                <input id="ai-image-baseurl-input" type="url" autocomplete="off" spellcheck="false" placeholder="Optional Image Base URL (inherits OpenAI URL if blank)" class="w-full bg-white/[0.08] border border-white/15 focus:border-rose-400/70 focus:outline-none rounded-xl px-3 py-1.5 text-xs font-mono text-amber-50 placeholder-amber-100/45" />
                <input id="ai-image-apikey-input" type="password" autocomplete="off" spellcheck="false" placeholder="Optional Image API Key (inherits provider key / Canvas if blank)" class="w-full bg-white/[0.08] border border-white/15 focus:border-rose-400/70 focus:outline-none rounded-xl px-3 py-1.5 text-xs font-mono text-amber-50 placeholder-amber-100/45" />
              </div>
            </div>
          </div>

          <div id="ai-baseurl-wrap" class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label for="ai-baseurl-input" class="text-xs font-semibold uppercase tracking-wider text-amber-100/70">API Base URL</label>
              <span id="ai-baseurl-hint" class="text-xs text-amber-100/50">Optional override</span>
            </div>
            <input id="ai-baseurl-input" type="url" autocomplete="off" spellcheck="false" placeholder="https://generativelanguage.googleapis.com/v1beta" class="w-full bg-white/[0.08] border border-white/15 focus:border-rose-400/70 focus:outline-none rounded-xl px-3 py-2 text-xs font-mono text-amber-50 placeholder-amber-100/45" />
          </div>

          <div id="ai-apikey-wrap" class="space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <label for="apikey-input" class="text-xs font-semibold uppercase tracking-wider text-amber-100/70">API Key</label>
              <span id="apikey-modal-status" class="text-xs font-mono text-emerald-200">Configured</span>
            </div>
            <p id="apikey-source-note" class="text-xs text-amber-100/65 leading-snug">Active key configured. Leave blank to keep current key, or paste a new key below.</p>
            <div class="flex items-center gap-1.5">
              <input id="apikey-input" type="password" autocomplete="off" spellcheck="false" placeholder="Paste API key (kept saved per provider)" class="flex-1 bg-white/[0.08] border border-white/15 focus:border-rose-400/70 focus:outline-none rounded-xl px-3 py-2 text-xs text-amber-50 placeholder-amber-100/45" />
              <button id="btn-clear-provider-key" type="button" class="tap-btn shrink-0 px-2.5 py-2 rounded-xl bg-white/[0.07] border border-white/12 text-xs font-medium text-amber-100/85">Clear</button>
            </div>
          </div>

          <div class="rounded-2xl border border-white/10 bg-white/[0.03] p-3 space-y-2.5">
            <span class="text-xs font-semibold uppercase tracking-wider text-amber-100/70 block">Model Parameters</span>
            <div class="space-y-1">
              <div class="flex justify-between text-xs text-amber-100/80"><label for="ai-temp-slider">Temperature (Creativity)</label><span id="ai-temp-val" class="font-mono text-rose-200">0.85</span></div>
              <input id="ai-temp-slider" type="range" min="0" max="1.5" step="0.05" value="0.85" data-default="0.85" title="Double-tap to reset to 0.85" class="w-full" />
            </div>
            <div class="space-y-1">
              <div class="flex justify-between text-xs text-amber-100/80"><label for="ai-tokens-slider">Max Output Tokens</label><span id="ai-tokens-val" class="font-mono text-rose-200">600</span></div>
              <input id="ai-tokens-slider" type="range" min="256" max="2048" step="64" value="600" data-default="600" title="Double-tap to reset to 600" class="w-full" />
            </div>
            <div class="space-y-1 pt-1">
              <span class="text-xs text-amber-100/80 block">Prompt Mode (Compact ~180t [tag] for 1B–3B local LLMs)</span>
              <div class="grid grid-cols-3 gap-1" role="group" aria-label="Prompt profile">
                <button type="button" data-prompt-profile="auto" class="ai-prompt-profile-btn tap-btn active py-1.5 rounded-xl border border-white/15 text-xs font-semibold">Auto</button>
                <button type="button" data-prompt-profile="full" class="ai-prompt-profile-btn tap-btn py-1.5 rounded-xl border border-white/15 text-xs font-semibold text-amber-100/75">Full JSON</button>
                <button type="button" data-prompt-profile="compact" class="ai-prompt-profile-btn tap-btn py-1.5 rounded-xl border border-white/15 text-xs font-semibold text-amber-100/75">Compact [tag]</button>
              </div>
            </div>
            <button id="btn-toggle-deep-appraisal" type="button" role="switch" aria-checked="false" class="tap-btn w-full pt-1 flex items-center justify-between gap-2 text-left">
              <span class="text-xs text-amber-100/80">2-Pass Deep Appraisal (extra cloud call for subtle sarcasm)</span>
              <span id="deep-appraisal-track" class="toggle-track shrink-0" aria-hidden="true"><span class="toggle-thumb"></span></span>
            </button>
            <div class="space-y-1 pt-1">
              <label for="ai-custom-prompt" class="text-xs text-amber-100/80 block">Extra Persona / Language Instructions (Optional)</label>
              <textarea id="ai-custom-prompt" rows="2" maxlength="500" placeholder="e.g. Speak in casual Indonesian-English mix, or help me drill Biology flashcards..." class="w-full bg-white/[0.08] border border-white/15 focus:border-rose-400/70 focus:outline-none rounded-xl px-3 py-2 text-xs text-amber-50 placeholder-amber-100/45 resize-none"></textarea>
            </div>
          </div>

          <div id="ai-test-result" role="status" aria-live="polite" class="hidden p-2.5 rounded-xl border text-xs leading-snug"></div>
        </div>

        <div class="px-4 py-3 border-t border-white/10 bg-black/25 grid grid-cols-3 gap-1.5 shrink-0">
          <button id="btn-test-ai" type="button" class="tap-btn py-2 px-2 rounded-xl bg-white/[0.08] border border-white/15 text-xs font-semibold text-amber-50">Test</button>
          <button id="btn-reset-ai" type="button" class="tap-btn py-2 px-2 rounded-xl bg-white/[0.06] border border-white/12 text-xs font-medium text-amber-100/80">Defaults</button>
          <button id="btn-save-ai" type="button" class="tap-btn py-2 px-2 rounded-xl bg-rose-500/40 border border-rose-300/50 text-xs font-semibold text-white">Save</button>
        </div>
      </div>

      <!-- TAB 2: AUDIO, GRAPHICS & TELEMETRY -->
      <div id="settings-panel-av" role="tabpanel" class="p-4 overflow-y-auto custom-scroll space-y-3.5 text-xs flex-1">
        <!-- 4-Bus Unified Audio Mixer -->
        <div class="rounded-2xl border border-white/15 bg-white/[0.04] p-3 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-semibold uppercase tracking-wider text-amber-100/75">🎵 4-Bus Audio Mixer</span>
            <button id="btn-toggle-music-mixer" type="button" role="switch" aria-checked="true" class="tap-btn px-2.5 py-1 rounded-full border border-white/15 flex items-center gap-2 text-xs font-semibold text-amber-50">
              <span>Lo-Fi Music</span>
              <span id="music-mixer-track" class="toggle-track on shrink-0" aria-hidden="true"><span class="toggle-thumb"></span></span>
            </button>
          </div>

          <div class="space-y-1">
            <div class="flex justify-between text-xs text-amber-100/80">
              <label for="slider-music-vol">Music Volume</label>
              <span id="val-music-vol" class="font-mono text-rose-200">85%</span>
            </div>
            <input id="slider-music-vol" type="range" min="0" max="1" step="0.05" value="0.85" data-default="0.85" title="Double-tap to reset to 85%" class="w-full" />
          </div>

          <div class="space-y-1.5">
            <span class="text-xs text-amber-100/70 block">Lo-Fi Channel</span>
            <div class="lofi-channel-row" role="group" aria-label="Lo-Fi Music Channel">
              <button type="button" data-lofi-channel="auto" class="lofi-channel-btn tap-btn active px-2.5 py-1 rounded-full border border-white/15 text-xs font-medium">✨ Auto Vibe</button>
              <button type="button" data-lofi-channel="rainy_jazz" class="lofi-channel-btn tap-btn px-2.5 py-1 rounded-full border border-white/15 text-xs font-medium">🎷 Rainy Jazz</button>
              <button type="button" data-lofi-channel="sunny_campus" class="lofi-channel-btn tap-btn px-2.5 py-1 rounded-full border border-white/15 text-xs font-medium">☀️ Sunny Campus</button>
              <button type="button" data-lofi-channel="golden_chill" class="lofi-channel-btn tap-btn px-2.5 py-1 rounded-full border border-white/15 text-xs font-medium">🌇 Golden Chill</button>
              <button type="button" data-lofi-channel="midnight_focus" class="lofi-channel-btn tap-btn px-2.5 py-1 rounded-full border border-white/15 text-xs font-medium">🌙 Midnight Focus</button>
            </div>
          </div>

          <div class="space-y-1 pt-2 border-t border-white/10">
            <div class="flex items-center justify-between text-xs text-amber-100/80">
              <label for="slider-rain-vol">Rain Ambience</label>
              <div class="flex items-center gap-2">
                <button id="btn-mixer-rain-mode" type="button" class="tap-btn px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-xs font-medium text-amber-100">Rain: <span id="mixer-rain-mode-label">AUTO</span></button>
                <span id="val-rain-vol" class="font-mono text-rose-200">70%</span>
              </div>
            </div>
            <input id="slider-rain-vol" type="range" min="0" max="1" step="0.05" value="0.70" data-default="0.70" title="Double-tap to reset to 70%" class="w-full" />
          </div>

          <div class="space-y-1 pt-2 border-t border-white/10">
            <div class="flex items-center justify-between text-xs text-amber-100/80">
              <label for="slider-mixer-voice-vol">Companion Voice</label>
              <div class="flex items-center gap-2">
                <button id="btn-toggle-voice-mixer" type="button" role="switch" aria-checked="true" class="tap-btn px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-xs font-medium text-amber-100"><span id="voice-mixer-label">ON</span></button>
                <span id="val-mixer-voice-vol" class="font-mono text-rose-200">50%</span>
              </div>
            </div>
            <input id="slider-mixer-voice-vol" type="range" min="0.1" max="1" step="0.05" value="0.50" data-default="0.50" title="Double-tap to reset to 50%" class="w-full" />
          </div>

          <div class="space-y-1 pt-2 border-t border-white/10">
            <div class="flex justify-between text-xs text-amber-100/80">
              <label for="slider-foley-vol">Desk Foley &amp; SFX</label>
              <span id="val-foley-vol" class="font-mono text-rose-200">75%</span>
            </div>
            <input id="slider-foley-vol" type="range" min="0" max="1" step="0.05" value="0.75" data-default="0.75" title="Double-tap to reset to 75%" class="w-full" />
          </div>
        </div>

        <!-- Intent-Based Graphics Quality: Auto Switch + 3-Tier Segmented Bar + Status Readout -->
        <div class="rounded-2xl border border-white/15 bg-white/[0.04] p-3 space-y-2.5">
          <span class="text-xs font-semibold uppercase tracking-wider text-amber-100/75 block">✨ Graphics Quality</span>

          <button id="btn-toggle-quality-auto" type="button" role="switch" aria-checked="true" class="quality-auto-row tap-btn w-full flex items-center justify-between gap-2 text-left">
            <div class="min-w-0">
              <div class="text-xs font-semibold text-amber-50">Auto-Optimize Quality (60 FPS)</div>
              <div class="text-xs text-amber-100/60 mt-0.5">Tunes HDR, bloom, DPR &amp; portrait cache dynamically</div>
            </div>
            <span id="quality-auto-track" class="toggle-track on shrink-0" aria-hidden="true"><span class="toggle-thumb"></span></span>
          </button>

          <div id="quality-segment-bar" class="quality-segment-bar" role="radiogroup" aria-label="Manual graphics quality tier">
            <button type="button" role="radio" aria-checked="false" aria-disabled="true" disabled data-quality-tier="lite" class="quality-tier-btn tap-btn quality-disabled">Lite</button>
            <button type="button" role="radio" aria-checked="false" aria-disabled="true" disabled data-quality-tier="balanced" class="quality-tier-btn tap-btn quality-disabled is-auto-resolved">Balanced</button>
            <button type="button" role="radio" aria-checked="false" aria-disabled="true" disabled data-quality-tier="ultra" class="quality-tier-btn tap-btn quality-disabled">Ultra</button>
          </div>

          <div id="quality-capability-note" class="text-xs font-mono text-emerald-200 truncate">Auto → Balanced · Filmic HDR</div>

          <div class="pt-2 border-t border-white/10">
            <button id="btn-toggle-idle-fps" type="button" role="switch" aria-checked="false" class="tap-btn w-full flex items-center justify-between gap-2 text-left">
              <div class="min-w-0">
                <div class="text-xs font-semibold text-amber-50">🔋 Lock 30 FPS Cap</div>
                <div class="text-xs text-amber-100/60 mt-0.5">Constant 30 FPS for battery &amp; legacy phones (idle auto-30 FPS is always on)</div>
              </div>
              <span id="idle-fps-track" class="toggle-track shrink-0" aria-hidden="true"><span class="toggle-thumb"></span></span>
            </button>
          </div>
        </div>

        <!-- Telemetry HUD Switch & Desktop Keyboard Shortcuts -->
        <div class="rounded-2xl border border-white/15 bg-white/[0.04] p-3 space-y-2.5">
          <button id="btn-toggle-telemetry" type="button" role="switch" aria-checked="false" class="tap-btn w-full flex items-center justify-between gap-2 text-left">
            <div class="min-w-0">
              <div class="text-xs font-semibold text-amber-50">📊 Engine Telemetry HUD</div>
              <div class="text-xs text-amber-100/65 mt-0.5">Live FPS, DPR, draw calls, MSAA &amp; cache (toggle with H)</div>
            </div>
            <span id="telemetry-toggle-track" class="toggle-track shrink-0" aria-hidden="true"><span class="toggle-thumb"></span></span>
          </button>

          <div class="pt-2 border-t border-white/10 space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold uppercase tracking-wider text-amber-100/70">Desktop Keyboard Controls</span>
              <button id="btn-open-quick-guide-settings" type="button" class="tap-btn px-2.5 py-1 rounded-full bg-rose-500/25 border border-rose-300/40 text-xs font-semibold text-rose-100">? Quick Guide</button>
            </div>
            <div class="shortcut-grid text-xs text-amber-100/80">
              <div class="bg-black/20 rounded-xl px-2.5 py-1.5"><span class="font-mono text-rose-200">WASD / +/-</span> Orbit &amp; Zoom</div>
              <div class="bg-black/20 rounded-xl px-2.5 py-1.5"><span class="font-mono text-rose-200">1 / 2 / 3 / R</span> Views &amp; Reset</div>
              <div class="bg-black/20 rounded-xl px-2.5 py-1.5"><span class="font-mono text-rose-200">C / / / K / O</span> Panels &amp; Focus</div>
              <div class="bg-black/20 rounded-xl px-2.5 py-1.5"><span class="font-mono text-rose-200">P / Space / ?</span> Selfie &amp; Guide</div>
            </div>
          </div>
        </div>
      </div>

      <!-- TAB 4: MEMORY & SESSION BACKUP -->
      <div id="settings-panel-memory" role="tabpanel" class="hidden flex-1 min-h-0 flex flex-col overflow-hidden">
        <div class="p-4 overflow-y-auto custom-scroll space-y-3.5 text-xs flex-1">
          <p id="memory-session-meta" class="text-xs text-amber-100/65">Session auto-saves locally on this device</p>

          <button id="btn-toggle-memory" type="button" role="switch" aria-checked="true" class="tap-btn w-full p-3 rounded-2xl border border-white/15 bg-white/[0.04] flex items-center justify-between gap-2.5 text-left">
            <div class="min-w-0">
              <div class="font-semibold text-amber-50">Auto-Remember From Chat</div>
              <div class="text-xs text-amber-100/65 mt-0.5">Alice saves your name, goals, study topics &amp; preferences across restarts</div>
            </div>
            <span id="memory-toggle-track" class="toggle-track on shrink-0" aria-hidden="true"><span class="toggle-thumb"></span></span>
          </button>

          <button id="btn-toggle-offline-persist" type="button" role="switch" aria-checked="false" class="tap-btn w-full p-3 rounded-2xl border border-white/15 bg-white/[0.04] flex items-center justify-between gap-2.5 text-left">
            <div class="min-w-0">
              <div class="font-semibold text-amber-50">Allow offline chats to save to history &amp; memory</div>
              <div class="text-xs text-amber-100/65 mt-0.5">Opt-in: keep fallback replies (badged Offline) &amp; extract memories without an API key</div>
            </div>
            <span id="offline-persist-track" class="toggle-track shrink-0" aria-hidden="true"><span class="toggle-thumb"></span></span>
          </button>

          <form id="memory-add-form" class="flex items-center gap-1.5">
            <select id="memory-add-tier" aria-label="Memory tier" class="mem-tier-select">
              <option value="auto">Auto</option>
              <option value="core">Core</option>
              <option value="preference">Pref</option>
              <option value="situational">Note</option>
            </select>
            <input
              id="memory-add-input"
              type="text"
              maxlength="140"
              aria-label="Add a memory for Alice"
              placeholder="Teach Alice something (e.g. My name is Alex, studying CS)..."
              class="flex-1 min-w-0 bg-white/[0.08] border border-white/15 focus:border-rose-400/70 focus:outline-none rounded-xl px-3 py-2 text-xs text-amber-50 placeholder-amber-100/45"
            />
            <button type="submit" class="tap-btn shrink-0 px-3 py-2 rounded-xl bg-rose-500/35 border border-rose-300/45 text-xs font-semibold text-white">Add</button>
          </form>

          <div class="space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <span id="memory-list-heading" class="text-xs font-semibold uppercase tracking-wider text-amber-100/70">What Alice Remembers</span>
              <span id="memory-count-label" class="text-xs font-mono text-rose-200 shrink-0">0 / 80</span>
            </div>
            <div id="memory-tier-counts" class="mem-tier-summary font-mono text-amber-100/70">Core 0/16 · Pref 0/24 · Note 0/40</div>
            <div id="memory-list" class="space-y-1.5"></div>
          </div>

          <div class="p-3 rounded-2xl border border-white/15 bg-white/[0.04] space-y-2.5">
            <div>
              <div class="font-semibold text-amber-50">Export &amp; Import Session</div>
              <div class="text-xs text-amber-100/60 mt-0.5">Save or restore memories, mood state, chat &amp; characters across devices</div>
            </div>
            <div class="grid grid-cols-2 gap-1.5">
              <button id="btn-export-memory" type="button" class="tap-btn py-2 px-2.5 rounded-xl bg-rose-500/25 border border-rose-300/35 text-xs font-semibold text-rose-100">⬇ Export JSON</button>
              <button id="btn-import-memory-file" type="button" class="tap-btn py-2 px-2.5 rounded-xl bg-white/[0.08] border border-white/15 text-xs font-semibold text-amber-50">⬆ Import File</button>
            </div>
            <input id="memory-import-file-input" type="file" accept=".json,application/json" class="hidden" />
            <button id="btn-toggle-transfer-text" type="button" class="tap-btn w-full py-1.5 px-2.5 rounded-xl bg-white/[0.05] border border-white/10 text-xs font-medium text-amber-100/80 flex items-center justify-between">
              <span>📋 Copy / Paste Backup JSON (Canvas-safe)</span>
              <span id="transfer-text-chevron" class="text-amber-100/60">▾</span>
            </button>
            <div id="memory-transfer-panel" class="hidden space-y-2">
              <textarea
                id="memory-transfer-textarea"
                rows="4"
                spellcheck="false"
                aria-label="Memory and session backup JSON"
                placeholder="Click 'Copy JSON' to generate a backup, or paste an exported JSON backup here to restore..."
                class="w-full bg-black/35 border border-white/15 focus:border-rose-400/70 focus:outline-none rounded-xl p-2.5 text-xs font-mono text-amber-50/90 placeholder-amber-100/45"
              ></textarea>
              <div class="grid grid-cols-2 gap-1.5">
                <button id="btn-copy-memory-json" type="button" class="tap-btn py-1.5 px-2.5 rounded-xl bg-white/[0.08] border border-white/15 text-xs font-semibold text-amber-50">📋 Copy JSON</button>
                <button id="btn-import-memory-text" type="button" class="tap-btn py-1.5 px-2.5 rounded-xl bg-emerald-500/25 border border-emerald-300/35 text-xs font-semibold text-emerald-100">📥 Load Pasted</button>
              </div>
            </div>
          </div>
          <div class="p-3 rounded-2xl border border-rose-300/25 bg-rose-500/[0.06] space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <div class="font-semibold text-rose-100">Customizable Reset</div>
              <button id="btn-reset-select-all" type="button" class="tap-btn px-2 py-0.5 rounded-lg bg-white/10 border border-white/15 text-xs font-semibold text-amber-100">Select All</button>
            </div>
            <div class="grid grid-cols-2 gap-1.5" role="group" aria-label="Reset scope">
              <button id="btn-reset-scope-current" type="button" data-reset-scope="current" class="reset-scope-btn tap-btn py-1.5 px-2 rounded-xl border border-rose-300/50 bg-rose-500/25 text-xs font-semibold text-white truncate">
                <span id="reset-scope-current-name">Current Companion (Alice)</span>
              </button>
              <button id="btn-reset-scope-all" type="button" data-reset-scope="all" class="reset-scope-btn tap-btn py-1.5 px-2 rounded-xl border border-white/15 bg-white/[0.05] text-xs font-semibold text-amber-100/80">
                All Companions / Everything
              </button>
            </div>
            <div class="grid grid-cols-2 gap-1.5 text-xs text-amber-50/90">
              <label class="flex items-center gap-2 px-2 py-1.5 rounded-xl bg-black/20 border border-white/10 cursor-pointer">
                <input type="checkbox" data-reset-target="chat" class="reset-target-cb accent-rose-400" checked />
                <span>Chat History</span>
              </label>
              <label class="flex items-center gap-2 px-2 py-1.5 rounded-xl bg-black/20 border border-white/10 cursor-pointer">
                <input type="checkbox" data-reset-target="memories" class="reset-target-cb accent-rose-400" />
                <span>Long-Term Memories</span>
              </label>
              <label class="flex items-center gap-2 px-2 py-1.5 rounded-xl bg-black/20 border border-white/10 cursor-pointer">
                <input type="checkbox" data-reset-target="mood" class="reset-target-cb accent-rose-400" />
                <span>Mood / Affective State</span>
              </label>
              <label class="flex items-center gap-2 px-2 py-1.5 rounded-xl bg-black/20 border border-white/10 cursor-pointer">
                <input type="checkbox" data-reset-target="room" class="reset-target-cb accent-rose-400" />
                <span>Room &amp; Schedule</span>
              </label>
              <label class="col-span-2 flex items-center gap-2 px-2 py-1.5 rounded-xl bg-black/20 border border-white/10 cursor-pointer">
                <input type="checkbox" data-reset-target="assets" class="reset-target-cb accent-rose-400" />
                <span>Custom Portraits &amp; Voices</span>
              </label>
            </div>
            <button id="btn-execute-reset" type="button" class="tap-btn w-full py-2 px-3 rounded-xl bg-rose-500/25 border border-rose-300/45 text-xs font-semibold text-rose-100">🗑 Reset Selected Data</button>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- Unified Export Modal (Option A: Full Character Bundle .zip vs Portrait Pack) -->
  <div id="pack-card-modal" role="dialog" aria-modal="true" aria-label="Export Character or Portrait Pack" class="hidden fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
    <div class="glass-panel rounded-3xl w-full max-w-sm max-h-[85dvh] border border-amber-300/30 shadow-2xl overflow-hidden flex flex-col">
      <div class="px-4 py-3 border-b border-white/10 flex items-center justify-between shrink-0">
        <div class="min-w-0 pr-2">
          <h3 class="text-sm font-semibold text-amber-50">📦 Export Character / Pack</h3>
          <p id="pack-card-subtitle" class="text-xs text-amber-100/65 truncate">Choose export type &amp; options</p>
        </div>
        <button id="btn-close-pack-card" type="button" aria-label="Close Export Modal" class="tap-btn shrink-0 w-8 h-8 rounded-full bg-white/10 text-amber-100 flex items-center justify-center text-sm">✕</button>
      </div>
      <div class="p-4 overflow-y-auto custom-scroll flex flex-col items-center gap-3">
        <img id="pack-card-preview-img" alt="Portrait Pack Card" style="-webkit-touch-callout: default;" class="w-36 h-36 rounded-2xl border border-amber-300/30 shadow-xl object-contain bg-black/30 select-auto shrink-0" />
        <div class="w-full space-y-1">
          <label for="pack-export-type-select" class="text-xs font-semibold uppercase tracking-wider text-amber-100/70 block">Export Type</label>
          <select id="pack-export-type-select" class="w-full bg-white/[0.08] border border-white/15 focus:border-amber-300/70 focus:outline-none rounded-xl px-3 py-2 text-xs text-amber-50">
            <option value="bundle">🎒 Full Character Bundle (.zip) — Profile, Outfits, Poses &amp; Voices</option>
            <option value="pack">🖼️ Portrait Pack (Poses Only) — .zip / Card / Clipboard</option>
          </select>
        </div>
        <div id="bundle-export-options" class="w-full space-y-2 rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.08] p-3">
          <label for="bundle-include-memories-chk" class="flex items-center gap-2 text-xs text-amber-50 cursor-pointer select-none">
            <input id="bundle-include-memories-chk" type="checkbox" class="bundle-chk" />
            <span>Include Memories (OFF by default for safe sharing)</span>
          </label>
          <p class="text-xs text-amber-100/70 leading-snug">File-only .zip export (saved to Downloads/AliceStudyRoom on Android; never uses clipboard).</p>
        </div>
        <div id="pack-only-export-options" class="hidden w-full space-y-3">
          <div class="w-full space-y-1">
            <label for="pack-export-scope-select" class="text-xs font-semibold uppercase tracking-wider text-amber-100/70 block">Outfit Scope</label>
            <select id="pack-export-scope-select" class="w-full bg-white/[0.08] border border-white/15 focus:border-amber-300/70 focus:outline-none rounded-xl px-3 py-2 text-xs text-amber-50"></select>
          </div>
          <div class="w-full space-y-1">
            <label for="pack-export-method-select" class="text-xs font-semibold uppercase tracking-wider text-amber-100/70 block">Export Method</label>
            <select id="pack-export-method-select" class="w-full bg-white/[0.08] border border-white/15 focus:border-amber-300/70 focus:outline-none rounded-xl px-3 py-2 text-xs text-amber-50">
              <option value="zip">📦 Download .zip File (Desktop Canvas / Browser / APK)</option>
              <option value="clipboard">📋 Copy to Clipboard (Mobile Canvas → 1-Tap APK Paste)</option>
              <option value="share">📤 Share .zip File (Drive / Files)</option>
              <option value="card">🖼️ Download Character Card (.png)</option>
            </select>
          </div>
        </div>
        <p id="pack-export-hint" class="hidden w-full rounded-xl bg-amber-500/15 border border-amber-300/30 px-3 py-2 text-xs text-amber-100/90 leading-snug"></p>
        <button id="btn-run-pack-export" type="button" class="tap-btn w-full py-2.5 px-3 rounded-xl bg-emerald-500/30 border border-emerald-300/45 text-xs font-semibold text-emerald-50 shrink-0">🎒 Download Full Character Bundle (.zip)</button>
      </div>
    </div>
  </div>

  <!-- END-USER QUICK GUIDE & COMPANION STATUS MODAL (?) -->
  <div id="quick-guide-modal" role="dialog" aria-modal="true" aria-labelledby="quick-guide-title" class="fixed inset-0 z-[58] hidden items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
    <div class="glass-surface rounded-3xl w-full max-w-md max-h-[85dvh] flex flex-col overflow-hidden border border-amber-200/20">
      <div class="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div class="min-w-0">
          <h2 id="quick-guide-title" class="text-sm font-semibold text-amber-50 flex items-center gap-1.5 truncate">✨ Quick Guide &amp; Companions</h2>
          <p id="quick-guide-status-meta" class="text-xs text-amber-100/65 truncate mt-0.5">Active companion status, touch props &amp; shortcuts</p>
        </div>
        <button id="btn-close-quick-guide" type="button" aria-label="Close Quick Guide" class="tap-btn shrink-0 w-8 h-8 rounded-full bg-white/10 text-xs text-white flex items-center justify-center">✕</button>
      </div>
      <div class="flex-1 overflow-y-auto custom-scroll p-4 space-y-3.5 text-xs">
        <!-- (a) Active Companion Quick-Switcher -->
        <div class="rounded-2xl border border-rose-300/25 bg-rose-500/[0.06] p-3 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-semibold uppercase tracking-wider text-amber-100/80">Active Companion</span>
            <button id="btn-quick-guide-open-character" type="button" class="tap-btn px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-amber-50">👩🏻 Character Studio</button>
          </div>
          <div id="quick-guide-active-summary" class="text-xs text-amber-100/85 leading-snug">Alice • Warm • Red Turtleneck</div>
          <div id="quick-guide-companions" class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5" role="group" aria-label="Quick switch companion"></div>
          <div class="rounded-xl border border-amber-300/20 bg-black/20 overflow-hidden">
            <button id="btn-toggle-mood-inspector" type="button" aria-expanded="false" aria-controls="mood-inspector-panel" class="tap-btn w-full px-3 py-2 flex items-center justify-between gap-2 text-left">
              <div class="min-w-0">
                <div class="font-semibold text-amber-50">🎛️ Inspect Mood State</div>
                <div id="mood-inspector-summary" class="text-xs text-amber-100/60 mt-0.5 truncate">8-Axis Plutchik vector &amp; personality archetype</div>
              </div>
              <span id="mood-inspector-chevron" class="text-amber-100/60 shrink-0" aria-hidden="true">▾</span>
            </button>
            <div id="mood-inspector-panel" class="hidden px-3 pb-3 pt-2 border-t border-white/10 space-y-2.5">
              <div id="mood-inspector-vad" class="text-xs font-mono text-amber-100/75 bg-black/25 rounded-xl px-2.5 py-1.5">User VAD: V 0.00 · A 0.00 · C 0.00 · neutral</div>
              <div id="mood-inspector-bars" class="space-y-1.5"></div>
              <div class="space-y-1.5 pt-1 border-t border-white/10">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-1.5">
                    <span class="text-xs font-semibold uppercase tracking-wider text-amber-100/70">Personality Archetype</span>
                    <span id="mood-archetype-custom-badge" class="archetype-custom-badge hidden">Custom</span>
                  </div>
                  <button id="btn-reset-mood-baseline" type="button" class="tap-btn px-2 py-0.5 rounded-lg bg-white/10 border border-white/15 text-xs text-amber-50">↺ Reset Mood</button>
                </div>
                <div class="grid grid-cols-3 gap-1" role="group" aria-label="Personality archetype">
                  <button type="button" data-archetype="cozy_study_buddy" class="archetype-btn tap-btn active py-1.5 px-1.5 rounded-xl border border-white/15 text-xs font-semibold">☕ Cozy Buddy</button>
                  <button type="button" data-archetype="calm_counselor" class="archetype-btn tap-btn py-1.5 px-1.5 rounded-xl border border-white/15 text-xs font-semibold text-amber-100/75">🌿 Calm Guide</button>
                  <button type="button" data-archetype="energetic_sidekick" class="archetype-btn tap-btn py-1.5 px-1.5 rounded-xl border border-white/15 text-xs font-semibold text-amber-100/75">⚡ Sidekick</button>
                </div>
                <div id="trait-sliders-panel" class="space-y-2 pt-2 border-t border-white/10">
                  <div class="space-y-0.5">
                    <div class="flex justify-between text-xs text-amber-100/80"><label for="trait-slider-warmth">Warmth</label><span id="val-trait-warmth" class="font-mono text-rose-200">65%</span></div>
                    <input id="trait-slider-warmth" type="range" min="0" max="100" step="1" value="65" data-default="65" title="Double-tap to reset" class="trait-slider w-full" />
                  </div>
                  <div class="space-y-0.5">
                    <div class="flex justify-between text-xs text-amber-100/80"><label for="trait-slider-energy">Energy / Playfulness</label><span id="val-trait-energy" class="font-mono text-rose-200">55%</span></div>
                    <input id="trait-slider-energy" type="range" min="0" max="100" step="1" value="55" data-default="55" title="Double-tap to reset" class="trait-slider w-full" />
                  </div>
                  <div class="space-y-0.5">
                    <div class="flex justify-between text-xs text-amber-100/80"><label for="trait-slider-calmness">Calmness / Recovery</label><span id="val-trait-calmness" class="font-mono text-rose-200">55%</span></div>
                    <input id="trait-slider-calmness" type="range" min="0" max="100" step="1" value="55" data-default="55" title="Double-tap to reset" class="trait-slider w-full" />
                  </div>
                  <div class="space-y-0.5">
                    <div class="flex justify-between text-xs text-amber-100/80"><label for="trait-slider-sensitivity">Sensitivity</label><span id="val-trait-sensitivity" class="font-mono text-rose-200">50%</span></div>
                    <input id="trait-slider-sensitivity" type="range" min="0" max="100" step="1" value="50" data-default="50" title="Double-tap to reset" class="trait-slider w-full" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- (b) Touch, Sheets & 3D Props -->
        <div class="rounded-2xl border border-white/12 bg-white/[0.04] p-3 space-y-2">
          <span class="text-xs font-semibold uppercase tracking-wider text-amber-100/80 block">Touch, 3D Props &amp; Resizable Sheets</span>
          <ul class="space-y-1.5 text-amber-100/85 leading-snug">
            <li>• <strong>Draggable Sheets:</strong> Drag the top capsule bar on <strong>Chat</strong>, <strong>Character</strong>, or <strong>Room</strong> (or tap it to cycle sizes in portrait &amp; landscape).</li>
            <li>• <strong>Double-Tap Slider Reset:</strong> Double-tap (or double-click) any slider in Settings or Cutout Studio to snap it right back to its default value.</li>
            <li>• <strong>3D Desk &amp; Wall Props:</strong> Tap <strong>Lamp</strong>, <strong>Fairy Lights</strong>, <strong>Warm Mug</strong> (steam puff), or <strong>Lo-Fi Radio</strong> directly in 3D.</li>
            <li>• <strong>2-Tap Study Props:</strong> Tap <strong>Wall Clock / Calendar</strong> twice for Weekly Schedule, <strong>Laptop</strong> twice for Study Desk preview, or <strong>Notebook</strong> twice for Schedule &amp; Study Log.</li>
          </ul>
        </div>

        <!-- (c) Desktop Keyboard Shortcuts -->
        <div class="rounded-2xl border border-white/12 bg-white/[0.04] p-3 space-y-2">
          <span class="text-xs font-semibold uppercase tracking-wider text-amber-100/80 block">Desktop Keyboard Shortcuts</span>
          <div class="shortcut-grid text-xs text-amber-100/85">
            <div class="bg-black/25 rounded-xl px-2.5 py-1.5"><span class="font-mono text-rose-200">WASD / Arrows</span> Orbit Camera</div>
            <div class="bg-black/25 rounded-xl px-2.5 py-1.5"><span class="font-mono text-rose-200">+ / -</span> Zoom In / Out</div>
            <div class="bg-black/25 rounded-xl px-2.5 py-1.5"><span class="font-mono text-rose-200">1 / 2 / 3</span> Desk / Close-Up / Room</div>
            <div class="bg-black/25 rounded-xl px-2.5 py-1.5"><span class="font-mono text-rose-200">R</span> Reset Camera</div>
            <div class="bg-black/25 rounded-xl px-2.5 py-1.5"><span class="font-mono text-rose-200">C / /</span> Chat / Focus Input</div>
            <div class="bg-black/25 rounded-xl px-2.5 py-1.5"><span class="font-mono text-rose-200">K / O / ,</span> Character / Room / Settings</div>
            <div class="bg-black/25 rounded-xl px-2.5 py-1.5"><span class="font-mono text-rose-200">P / Space</span> Selfie / Snap Photo</div>
            <div class="bg-black/25 rounded-xl px-2.5 py-1.5"><span class="font-mono text-rose-200">L / F / N</span> Lamp / Fairy / Rain</div>
            <div class="bg-black/25 rounded-xl px-2.5 py-1.5"><span class="font-mono text-rose-200">M / V</span> Music / Companion Voice</div>
            <div class="bg-black/25 rounded-xl px-2.5 py-1.5"><span class="font-mono text-rose-200">H / ? / Esc</span> Telemetry / Guide / Close</div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- 2-TAP STUDY PROP PREVIEW MODAL (Laptop Study Desk & Notebook Study Log Hook) -->
  <div id="study-prop-modal" role="dialog" aria-modal="true" aria-labelledby="study-prop-title" class="fixed inset-0 z-[56] hidden items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
    <div class="glass-surface rounded-3xl w-full max-w-sm max-h-[85dvh] flex flex-col overflow-hidden border border-amber-200/25">
      <div class="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div class="min-w-0">
          <h2 id="study-prop-title" class="text-sm font-semibold text-amber-50 truncate">💻 Study Desk Preview</h2>
          <p id="study-prop-subtitle" class="text-xs text-amber-100/65 truncate mt-0.5">Focus session &amp; study tools</p>
        </div>
        <button id="btn-close-study-prop" type="button" aria-label="Close study prop preview" class="tap-btn shrink-0 w-8 h-8 rounded-full bg-white/10 text-xs text-white flex items-center justify-center">✕</button>
      </div>
      <div id="study-prop-body" class="flex-1 overflow-y-auto custom-scroll p-4 space-y-3 text-xs text-amber-100/85"></div>
    </div>
  </div>
  `;
}

export function mountSecondaryModals() {
  if (typeof document === 'undefined') return false;
  const root = document.getElementById('modals-root');
  if (!root) return false;
  if (root.dataset.mounted === '1' && document.getElementById('settings-modal')) {
    return true;
  }
  root.innerHTML = buildSecondaryModalsMarkup();
  root.dataset.mounted = '1';
  return true;
}

mountSecondaryModals();

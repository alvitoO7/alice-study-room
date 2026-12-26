# Project Audit & Milestone Assessment Guide (`AUDIT_GUIDE.md`)

> **Purpose:** Use this guide whenever you want a blunt, honest, **read-only** health check of the codebase, documentation, and roadmap. You can run these audits yourself or hand this guide to **any** AI session (even a fresh second-opinion session!) so every audit checks the same high-value engineering criteria.

---

## 1. The 3 Audit Cadences (When to Run Which)

| Audit Type | When to Run It | Duration | Main Goal |
| :--- | :--- | :--- | :--- |
| **1. Pre-Milestone Review** | *Before* creating a new feature branch | 5–10 min | Keep scope lean (`3–4` items), catch dependency traps, decide if a `spike/` is needed, and lock in hard **Exit Criteria**. |
| **2. Post-Milestone Assessment** | Right *after* merging & tagging a Milestone on `main` | 10–15 min | Verify release health/housekeeping, triage the `## Idea Pool`, and re-prioritize the timeline. |
| **3. Full Project Audit** | Every 2–3 Milestones (or before a `MAJOR` bump like `v3.0.0`) | 15–20 min | Deep check on technical debt, file-size ceilings, performance/RAM trends, doc drift, and strategic direction. |

---

## 2. The 6-Pillar Audit Checklist

Every thorough audit checks these 6 pillars—never skip a pillar just because tests are green:

### Pillar A — Code & Module Health
- [ ] **Guardrail Headroom:** Are any `src/**/*.js` files approaching the `< 1,090`-line target (`< 1,200` hard cap: `> 1,000` = yellow warning, `>= 1,090` = red blocker before adding features; `public/index.html < 850`)?
- [ ] **Acyclic Architecture & Flat-Bundle Gate:** Are module boundaries strictly acyclic with zero duplicate top-level identifiers (verified live via `scripts/bundle-modules.mjs` + `node --check` ESM gate / Test `85`)?
- [ ] **Zero-CDN CSS & Dev Proxy Parity:** Are all Tailwind utility classes in `public/index.html` and `src/ui/` compiled in `public/vendor/tailwind.css` or defined in `public/styles/app.css`? Does `server.mjs` `ALLOWED_MODELS` match current defaults in `src/ai/providerEngine.js`?
- [ ] **Test Quality:** Are both fresh-clone `npm test` and `npm run test:release` (`STRICT_DIST_TESTS=1`, `0` skipped) 100% green, testing *real behavior & invariants* rather than brittle code strings?

### Pillar B — Real-Device Performance & Platform Parity
- [ ] **Mobile RAM & FPS:** Measured on an actual Android phone (both `HDR` and `Lite`/`Low-RAM`)? Any creeping memory leaks, Canvas2D backing-store leaks (`width = height = 0`), or periodic timers waking `> 5s` Idle `30 FPS` pacing?
- [ ] **Desktop Parity:** Verified on desktop browser / Gemini Canvas (HiDPI DPR scaling, zero black-frame blinks, live built single-file `.html` Headless Chrome boot, speaker/headphone audio balance)?
- [ ] **WebView Quirks:** File saves routed via `AndroidBridge`? Touch/keyboard/ghost-click edge cases tested?

### Pillar C — Data Integrity & Security
- [ ] **Cache vs. Source of Truth:** Can any bounded LRU cache eviction accidentally erase or un-mark user-generated data?
- [ ] **Backup & Migration Safety:** Do older JSON backups & `.zip` bundles still import cleanly after schema changes? Are API keys & keystores strictly excluded from backups and Git?
- [ ] **Combinatorial Math Check:** For any upcoming asset/content feature (portraits, voices, spots, presets), multiply the dimensions and verify single-file `.html` Base64 size budget before coding.

### Pillar D — Release & Repository Hygiene
- [ ] **Branch Cleanliness & Real Diff Verification:** Is `main` clean with zero lingering merged branches? Before merging any feature branch, did we verify actual `git diff`, branch ancestry (`git log --graph` against fresh `origin/main`), and live `npm test` rather than trusting a self-reported `exit 0` summary?
- [ ] **Version & GitHub Release Asset Parity:** Do `package.json`, `android/AndroidManifest.xml` (`versionCode`), Git tags (`git tag -l`), and **`gh release view vX.Y.Z --json assets`** all match—with BOTH final `alice_study_room_vX.Y.Z.html` AND `AliceStudyRoom-vX.Y.Z-vcN.apk` attached and zero accidental `-beta` duplicates?
- [ ] **Signing Keystore:** Is the persistent Android keystore verified (`apksigner` SHA-256 `dfcf11c7...`) and safely backed up privately outside Git?

### Pillar E — Single Source of Truth & Multi-AI Lane Hygiene
- [ ] **Zero Split-Brain Docs:** Do [`AGENTS.md`](../AGENTS.md), [`CONTEXT.md`](../CONTEXT.md), [`BACKLOG.md`](../BACKLOG.md), [`README.md`](../README.md), and `docs/` respect Single-Responsibility ownership (including [`AI_ROLES_AND_PROMPTS.md`](./AI_ROLES_AND_PROMPTS.md) & [`GEMINI_WEB_CONTEXT_BRIEF.md`](./GEMINI_WEB_CONTEXT_BRIEF.md) version sync) with zero duplicate task lists and zero repo doc copies drifting in Google Drive?
- [ ] **No Dropped Items or Stale Tags:** Were any previously agreed items accidentally overwritten, and are `## Idea Pool` `Candidate for X` tags clean of already-shipped milestones?
- [ ] **Vocabulary Consistency:** Do all docs use the harmonized glossary in [`PLAYBOOK.md`](./PLAYBOOK.md) (**Milestone**, **Idea Pool**, **Release Blocker**, **Stabilization Pass**, **Exit Criteria**, **Pre-Milestone Review**, **Post-Milestone Assessment**, **Spike**)?

### Pillar F — Roadmap & Dependency Sequencing
- [ ] **Scope Ceiling:** Does the next Milestone contain **≤ 4 cohesive items**? (If `> 4–5`, split into `Xa` / `Xb`!)
- [ ] **Dependency Order:** Are data schemas built *before* UI that renders them? Are settings shells built *before* new settings controls?
- [ ] **80/20 Bridge Check:** Is there a lightweight bridge (like `.zip` pack export/import) that unblocks users now while a heavy system waits cleanly?
- [ ] **Strategic Fit:** Should any `[Major - Strategic]` item in the `## Idea Pool` be promoted, held, or dropped?

---

## 3. Ready-to-Paste Audit Prompts

### A. Full Read-Only Project Audit (Give to Any GitHub-Connected Session)
```text
Please run a blunt, read-only Full Project Audit following `docs/AUDIT_GUIDE.md`.
Do NOT modify any code files—inspect the repo directly (`CONTEXT.md`, `BACKLOG.md`, `git log -n 10`, `git tag -l`, `gh release view` assets, line counts of `public/index.html`, `public/styles/app.css`, and `src/**/*.js`, zero-CDN Tailwind class coverage, flat-bundle ESM gate, and live `npm test`) and produce a single Markdown audit report covering:
1. Executive Scorecard (A–F grades across Pillars A–F)
2. Hidden risks, near-capacity files (> 1,000 / >= 1,090 lines), and unverified release/housekeeping items
3. Documentation drift, stale Idea Pool tags, or dropped items across `CONTEXT.md`, `BACKLOG.md`, `README.md`, and `docs/`
4. Milestone-by-Milestone critique of the forward plan (overloaded scopes, dependency traps, combinatorial/bundle-size risks)
5. Top 5 actionable recommendations before starting the next branch.
```

### B. Quick Pre-Milestone Review (Before Creating a Branch)
```text
Before we create a branch for our next Milestone, let's run a 5-minute Pre-Milestone Review following `docs/AUDIT_GUIDE.md`:
1. Check `public/index.html` (< 850) and every target `src/` file for `< 1,090`-line headroom (and plan Step 0 splits if any file is > 1,000 lines).
2. Confirm the scope is lean (3–4 cohesive items max) and check for dependency-ordering, audio/shader, and zero-CDN Tailwind CSS traps.
3. Tell me if any item is risky enough to need a Beat 0R research step or a 15-minute `spike/` branch first.
4. Propose a strict 4-bullet **Exit Criteria (Definition of Done)** checklist so we know exactly when to merge.
Do not edit code yet.
```

### C. Quick Post-Milestone Assessment (Right After Merging & Tagging)
```text
We just merged and tagged our latest Milestone on `main`. Please run a read-only Post-Milestone Assessment following `docs/AUDIT_GUIDE.md`:
1. Verify `main` health (live `npm test`, line counts, Git tags, `gh release view` attached `.html` + `.apk` parity, keystore status).
2. Audit `BACKLOG.md` and `## Idea Pool` (`[Minor]` vs `[Major]`)—flag stale `Candidate for X` tags, dependency traps, overloaded Milestones, or `[Major]` ideas ready for deep assessment.
3. Recommend whether we should keep our current Milestone order, split a Milestone (`Xa`/`Xb`), or re-prioritize the timeline.
```

---

## 4. Golden Rules of Honest Auditing
1. **Always run audits read-only first**—never mix auditing with silent edits, so you see the exact unfiltered state.
2. **Use a fresh second-opinion session periodically**—a fresh session has zero emotional attachment to past decisions and spots doc drift immediately.
3. **Save major audit reports in `docs/audits/`** (e.g., [`docs/audits/v2.8.0-audit.md`](./audits/v2.8.0-audit.md)) so you can measure how your engineering discipline improves across releases.

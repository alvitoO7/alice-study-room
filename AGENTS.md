# Universal Multi-AI Entry Contract (`AGENTS.md`)

> **Every AI session is disposable.** Read this 1-page contract first, then read [`CONTEXT.md`](./CONTEXT.md) (active build & technical guardrails) and [`BACKLOG.md`](./BACKLOG.md) (live Milestone queue & Idea Pool).

## 1. Mandatory Parallel-Session Git Sync (Do This First!)
Before creating a branch **and** again before merging or running final `npm test`:
```bash
git fetch origin && git checkout main && git pull --ff-only origin main
```
Never branch off a stale local `main`. Never trust another agent's self-reported `exit 0` summary alone—inspect real `git diff`, branch ancestry (`git log --graph`), and live `npm test` output.
- **Zero-Copy-Paste Handoffs:** Coding sessions must record BOTH their concise Beat 2/3 summary (`npm test` count, line-count max, key changes, CDP checks) **and the 3–6 atomic Human QA Checklist steps** directly inside the **branch commit message body** (or a **Draft PR** via `gh pr create --draft`) and push the branch to `origin`, so the Advisor session can inspect everything via `git fetch` / `gh pr view` without the human copy-pasting chat logs or QA lists. The Gemini Web Advisor Session now has live **GitHub MCP** access to inspect branches, commits, diffs, and PRs directly—so Antigravity only needs to push branches/Draft PRs to `origin` (no chat log copy-pasting or manual repo `.zip` uploads needed).
- **Build & Release Invariant (Zero Hallucinations):** This repo uses **no Gradle** (`android/app/build.gradle` does not exist — version bumps live strictly in `package.json`, `android/AndroidManifest.xml`, and `tests/evaluation.test.mjs`). Feature branches always use `-beta` (`2.X.Y-beta`); Beat 4 stamps final `2.X.Y`, creates text-only `gh release create` notes, and Human Lead attaches BOTH final `.html` and `.apk` via web **Edit Release** (verified via `gh release view` in Beat 5).

## 2. Single-Writer Lane Matrix

| Role / Platform | Owns Exclusively (Write Lane) | Must Never Touch |
| :--- | :--- | :--- |
| **Human Lead** | Pre-Milestone scope & 4-Line Spec, real-device QA, GitHub Release binary upload (via web **Edit Release**), private Drive secrets | — |
| **Advisor Session — Chat Mode** *(Chief Architect · Gemini Web `Neon High`/`Carbon` + Gem)* | Design critiques, Intake Triage, Beat 0R/1 architecture, Beat 3 QA root-cause synthesis & final `/goal` prompts *(read-only on code; avoid overwriting `> 30 KB` docs like `BACKLOG.md` via MCP if truncated)* | `src/`, `public/`, `tests/`, `scripts/`, `android/`, `package.json` (never emit `.patch` files) |
| **Advisor Session — Task Mode / Shell Auditor** *(Repo Mechanic · Gemini Web Task Mode MCP / Periodic Antigravity Audit)* | Full-file static recon (exact line counts, cross-file `search_code`, `tailwind.css` checks) + approved doc-lane commits (`AGENTS.md`, `CONTEXT.md`, `BACKLOG.md`, `README.md`, `docs/**`) **strictly on `main`**; periodic live shell-backed Beat 5 `npm test` audits | Never push doc commits onto an active coding branch; never touch `src/`, `public/`, `tests/`, `scripts/`, `android/`, `package.json` |
| **Coding & Build Session** *(Feature/Fix Branches)* | `src/`, `public/`, `tests/`, `scripts/`, `android/`, `package.json` on a branch; Beat 4 status tick in `CONTEXT.md` & `BACKLOG.md` on merge | Never experiment directly on `main`; never commit secrets/keystores or built `.apk`/`.html` binaries |
| **Gemini App + Google Drive Project** *(Non-Code Creative & Vault)* | Private keystore (`AliceStudyRoom-Signing/`), raw character photos, moodboards, icon concepts, QA screenshots, personal backups (keep old media in `_ARCHIVE/`) | Never store copies of `CONTEXT.md`, `BACKLOG.md`, `docs/`, or app source code |

## 3. Single-Responsibility Doc Ownership (Zero Duplicates)

| File | Exclusive Owner Of | Never Duplicates |
| :--- | :--- | :--- |
| [`AGENTS.md`](./AGENTS.md) | Multi-AI routing, Single-Writer Lanes & Git sync rule | Technical guardrails or task lists |
| [`CONTEXT.md`](./CONTEXT.md) | Active Build version/test state, Standing Workflow Rules, Empirically Validated Technical Guardrails & compact Milestone 1–8 index | Granular Milestone checklists |
| [`BACKLOG.md`](./BACKLOG.md) | Sole live task queue (Hotfixes, Milestones 1–8, `## Idea Pool`) | Process rules or glossary |
| [`docs/PLAYBOOK.md`](./docs/PLAYBOOK.md) | Harmonized vocabulary & Beat 0–5 workflow checklists | Live version numbers or duplicate task lists |
| [`docs/AI_ROLES_AND_PROMPTS.md`](./docs/AI_ROLES_AND_PROMPTS.md) | Copy-pasteable Gem instructions (`@alice-architect`, `@alice-mechanic`) & reusable Coding Session standing contract | Live roadmap or technical guardrails |
| [`docs/DEVELOPER_FIELD_GUIDE.md`](./docs/DEVELOPER_FIELD_GUIDE.md) | Living engineering lessons (auto-append real-world lessons & push) | Active task queue |
| [`docs/AUDIT_GUIDE.md`](./docs/AUDIT_GUIDE.md) | Read-only 6-Pillar audit checklist & prompts (`docs/audits/` archives) | Live task queue |
| [`docs/QA_TESTING_GUIDE.md`](./docs/QA_TESTING_GUIDE.md) | 3-Layer Testing Pyramid, retraced bug→test ledger & 5-minute pre-merge real-device QA checklist | Live task queue or workflow glossary |

## 4. Mandatory Intake Triage Gate & Mode Tags (Zero Silent Scope Creep)

- **Never Bump Scope Unilaterally:** When an active Milestone or Stabilization Pass is in flight, the Advisor **must never** pull new feature ideas or future-milestone items into the active branch without explicit Human Lead approval. Always classify incoming items into 3 buckets first and ask before promoting:
  1. **`[NOW — Active Stabilization]`:** Regressions, broken flows, or tiny (`< 15`-line) UX paper-cuts strictly inside the active Milestone's existing scope.
  2. **`[NEXT — Target Milestone]`:** Scoped enhancements belonging to an upcoming Milestone (`4c`–`8`) in [`BACKLOG.md`](./BACKLOG.md).
  3. **`[LATER — ## Idea Pool]`:** New ideas, polish wishes, or architectural explorations → park in [`BACKLOG.md`](./BACKLOG.md) `## Idea Pool` until a Pre-Milestone Review promotes them.
- **Optional Shorthand Tags (Human → AI):** Even if omitted, agents must infer the right mode; when included, obey strictly:
  - **`[idea]` / `[consult]`:** Assess trade-offs, answer technical questions, and log to `## Idea Pool` **only** (do **not** generate a coding `/goal` prompt unless asked).
  - **`[qa]` / `[bug]`:** Diagnose root causes, triage `NOW` vs. `LATER`, and prepare a Stabilization `/goal` prompt (or Beat 4 Merge if clean).
  - **`[audit]`:** Read-only 6-Pillar Health Audit ([`docs/AUDIT_GUIDE.md`](./docs/AUDIT_GUIDE.md))—zero code/scope edits.
- **Smaller-Model Chat Report Contract:** Coding prompts must end with a tail-anchored **Final Chat Output Contract** requiring the Coding Session to print a concise 5-bullet engineering result summary + **3–6 atomic human QA steps** (proportional to changed surfaces, 1 clear check per area — not only in the Git commit body).

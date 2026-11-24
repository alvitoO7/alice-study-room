# Universal Multi-AI Entry Contract (`AGENTS.md`)

> **Every AI session is disposable.** Read this 1-page contract first, then read [`CONTEXT.md`](./CONTEXT.md) (active build & technical guardrails) and [`BACKLOG.md`](./BACKLOG.md) (live Milestone queue & Idea Pool).

## 1. Mandatory Parallel-Session Git Sync (Do This First!)
Before creating a branch **and** again before merging or running final `npm test`:
```bash
git fetch origin && git checkout main && git pull --ff-only origin main
```
Never branch off a stale local `main`. Never trust another agent's self-reported `exit 0` summary alone—inspect real `git diff`, branch ancestry (`git log --graph`), and live `npm test` output.
- **Zero-Copy-Paste Handoffs:** Coding sessions must record their concise Beat 2/3 summary (`npm test` count, line-count max, key changes, CDP checks) directly inside the **branch commit message body** (or a **Draft PR** via `gh pr create --draft`) and push the branch to `origin`, so the Advisor session can inspect everything via `git fetch` / `gh pr view` without the human copy-pasting chat logs.

## 2. Single-Writer Lane Matrix

| Role / Platform | Owns Exclusively (Write Lane) | Must Never Touch |
| :--- | :--- | :--- |
| **Human Lead** | Pre-Milestone scope & 4-Line Spec, real-device QA, GitHub Release binary drag-and-drop (if `gh` hits `401`), private Drive secrets | — |
| **Advisor Session** *(Strategy, Architecture & Audits)* | `AGENTS.md`, `CONTEXT.md`, `BACKLOG.md`, `docs/**` | `src/`, `public/`, `tests/`, `scripts/`, `android/`, `package.json` (read-only code inspection unless explicitly asked) |
| **Coding & Build Session** *(Feature/Fix Branches)* | `src/`, `public/`, `tests/`, `scripts/`, `android/`, `package.json` on a branch; Beat 4 status tick in `CONTEXT.md` & `BACKLOG.md` on merge | Never experiment directly on `main`; never commit secrets/keystores or built `.apk`/`.html` binaries |
| **Gemini App + Google Drive Project** *(Non-Code Creative & Vault)* | Private keystore (`AliceStudyRoom-Signing/`), raw character photos, moodboards, icon concepts, QA screenshots, personal backups (keep old media in `_ARCHIVE/`) | Never store copies of `CONTEXT.md`, `BACKLOG.md`, `docs/`, or app source code |

## 3. Single-Responsibility Doc Ownership (Zero Duplicates)

| File | Exclusive Owner Of | Never Duplicates |
| :--- | :--- | :--- |
| [`AGENTS.md`](./AGENTS.md) | Multi-AI routing, Single-Writer Lanes & Git sync rule | Technical guardrails or task lists |
| [`CONTEXT.md`](./CONTEXT.md) | Active Build version/test state, Standing Workflow Rules, Empirically Validated Technical Guardrails & compact Milestone 1–8 index | Granular Milestone checklists |
| [`BACKLOG.md`](./BACKLOG.md) | Sole live task queue (Hotfixes, Milestones 1–8, `## Idea Pool`) | Process rules or glossary |
| [`docs/PLAYBOOK.md`](./docs/PLAYBOOK.md) | Harmonized vocabulary & Beat 0–5 workflow checklists | Live version numbers or duplicate task lists |
| [`docs/DEVELOPER_FIELD_GUIDE.md`](./docs/DEVELOPER_FIELD_GUIDE.md) | Living engineering lessons (auto-append real-world lessons & push) | Active task queue |
| [`docs/AUDIT_GUIDE.md`](./docs/AUDIT_GUIDE.md) | Read-only 6-Pillar audit checklist & prompts (`docs/audits/` archives) | Live task queue |
| [`docs/QA_TESTING_GUIDE.md`](./docs/QA_TESTING_GUIDE.md) | 3-Layer Testing Pyramid, retraced bug→test ledger & 5-minute pre-merge real-device QA checklist | Live task queue or workflow glossary |

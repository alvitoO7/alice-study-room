# Your Developer Playbook

> [!IMPORTANT]
> **Single Source of Truth Rule:**
> - **This Playbook** owns your **process, glossary, and Pre/Post-Milestone checklists**.
> - **Your GitHub repo's [`CONTEXT.md`](../CONTEXT.md) + [`BACKLOG.md`](../BACKLOG.md)** own the **live task list, Idea Pool, and exact test/version state**. Never maintain duplicate roadmap lists in two places!
> - For the deeper engineering lessons behind every habit, see [`DEVELOPER_FIELD_GUIDE.md`](./DEVELOPER_FIELD_GUIDE.md).
> - For read-only project health checks and audit prompts, see [`AUDIT_GUIDE.md`](./AUDIT_GUIDE.md).

---

## 1. Official Project Glossary (Harmonized Vocabulary)

| Official Term | Plain-English Meaning |
| :--- | :--- |
| **Milestone** | A focused, shippable release stage on `main` (keep each Milestone lean: **~3–4 cohesive items max**; legacy map: `M1 = Checkpoint A`, `M2 = Checkpoint B`, `M3 = Checkpoint C`). |
| **Idea Pool** | The **unassigned** intake section inside [`BACKLOG.md`](../BACKLOG.md) where every new idea lands first—tagged **Minor** (small tweak/polish) or **Major** (touches architecture, data schema, or core vision; requires deeper assessment). |
| **Pre-Milestone Review** | Planning gate *before* branching: freeze a small Milestone scope, check dependency order (e.g., data schema before UI), run a **Spike** if risky, and write hard **Exit Criteria**. |
| **Post-Milestone Assessment** | Review gate *after* merging & tagging a Milestone: check app health/debt/housekeeping, deeply assess **Major** Idea Pool items, re-prioritize the timeline, and select the next Milestone. |
| **Exit Criteria (Definition of Done)** | The exact checklist that says *"this Milestone is done—merge now!"* so Stabilization Passes never loop forever. |
| **Branch** | A temporary copy of the repo (`feat/...`, `fix/...`, `refactor/...`) where one Milestone is built without risking `main`. |
| **4-Line Spec** | Your pre-coding contract (**Goal / Saved Data / Edge Cases / Done Check**) written before letting the AI edit code. |
| **Stabilization Pass** | Fixing **Release Blockers** found during real-device testing on the *current* branch before merging to `main`. |
| **Release Blocker** | A bug, data-loss issue, or regression introduced by the current branch that **must** be fixed before merging. |
| **Triage** | Sorting test findings into **Release Blocker** (fix now on current branch) vs. **Idea Pool** (park in [`BACKLOG.md`](../BACKLOG.md) as Minor/Major). |
| **Spike** | A tiny throwaway branch (`spike/...`, ~100–200 lines) used to test a risky idea on real hardware before committing to a full Milestone. |
| **`main`** | Your safe, always-working production branch. Never experiment directly here. |
| **`commit` / `push`** | `commit` saves a snapshot locally on your current branch; `push` uploads your current branch to GitHub (leaving `main` untouched as long as you are on a feature branch). |
| **Pull Request (PR)** | GitHub's visual diff page showing every added (green) and removed (red) line before merging. |
| **Tag / Release** | A named version bookmark on `main` (e.g., `v2.8.0`) for 1-click GitHub history/rollback and archiving built `.apk`/`.html` files. |

---

## 2. Your Complete Milestone Lifecycle (The Upgraded 4-Beat Loop)

```mermaid
flowchart LR
    RES["0R. Deep Research (Optional)\n(Gemini Web on Major topics)"] -.-> PRE["0. Pre-Milestone Review\n(Pick 3-4 items + Exit Criteria)"]
    PRE --> B1["1. Branch + 4-Line Spec\n(Draft it yourself first!)"]
    B1 --> B2["2. Build & Test\n(PC + Phone + npm test)"]
    B2 --> B3["3. Triage & Stabilize\n(Blockers -> fix now;\nIdeas -> Idea Pool)"]
    B3 --> B4["4. Merge, Tag & Push\n(Update CONTEXT + BACKLOG)"]
    B4 --> POST["5. Post-Milestone Assessment\n(Audit health + Idea Pool\n+ Re-prioritize timeline)"]
    POST --> PRE
    POST -.-> RES
```

### Beat 0R — Deep Research & Creative Brainstorming *(Optional — `[Major]` Topics Only)*
- Run on **Gemini Web (Deep Research / Canvas)** *only* for `[Major]` design, psychology, lore, or architectural leaps (e.g., Emotion Engine theory, Canon Lore, Memory Tiers, Story Mode)—skip directly to **Beat 0** for straightforward UI/CRUD/bug-fix milestones to avoid analysis paralysis.
- Give Gemini Web [`GEMINI_WEB_CONTEXT_BRIEF.md`](./GEMINI_WEB_CONTEXT_BRIEF.md) (synced in Google Drive `Alice's Study Room/Gemini-Web-Brainstorming/`), save raw outputs in Drive, and bring mature findings back to the Advisor to verify against live code before promoting to [`BACKLOG.md`](../BACKLOG.md).
- **Session Hygiene (`/compact` vs. Fresh Session):** Use `/compact` *within* a single Milestone (`Beat 0 → Beat 3`) when a thread grows long; start a **Fresh Session** *between* Milestones and for **Full Audits** so stale line numbers or summary bias never carry over.

### Beat 0 — Pre-Milestone Review *(Before Creating a Branch)*
1. Pick **one focused Milestone scope** (~3–4 cohesive items max—split oversized Milestones into `4a` / `4b`!).
2. Check **dependency order** (always build data schemas before UI that depends on them).
3. Run a 15-minute **`spike/`** if anything is visually or technically unproven.
4. Write explicit **Exit Criteria (Definition of Done)** before coding starts.

### Beat 1 — Sync `main`, Branch & Write Your 4-Line Spec
*(Always sync first so parallel sessions never branch off stale history: `git fetch origin && git checkout main && git pull --ff-only origin main`.)*
*(Growth habit: try drafting the 4-Line Spec yourself first, then have an advisor review it!)*
- **Goal:** *(1 sentence — what should the user see or feel?)*
- **Saved Data:** *(what stays compatible/saved under `characterId`?)*
- **Edge Cases:** *(offline, low-RAM phone, custom photo, third-party API?)*
- **Done Check:** *(automated tests + PC & phone checks = Exit Criteria)*

### Beat 2 & 3 — Build, Real-Device Test, Triage & Stabilize
- Have the coding session push the branch with a detailed commit message (or Draft PR)—then you only need to tell the Advisor *"Branch `<name>` is pushed, here is what I noticed on phone/PC"* (no copy-pasting needed!).
- Check `npm test` + real `git diff --stat` + branch ancestry (`git log --graph` — never rely solely on an agent's summary!), then test the versioned `.html` (PC Chrome `F12`) and `.apk` (Android phone).
- **Triage strictly:**
  - **Release Blocker** (breaks existing functionality, loses data, or regresses the current branch) → fix in a **Stabilization Pass** on the current branch.
  - **Anything else** (new feature, cosmetic idea, pre-existing wish) → park in **`BACKLOG.md` → `Idea Pool`** tagged **Minor** or **Major**.
- Stop stabilizing the instant every **Exit Criterion** is checked off!

### Beat 4 — Sync `main`, Merge, Tag, Promote/Publish Release & Push
- **Zero-Rebuild Binary Promotion Rule:** When the final `-beta` / Release Candidate passes real-device QA with **zero code changes**, you do **not** need to bump `versionCode` again or force a redundant APK rebuild/reinstall—either promote the verified artifacts directly (or stamp final `vX.Y.Z` once on RC when ready to archive). Only rebuild & increment `versionCode` if code actually changed after QA.
```text
Looks good! All Exit Criteria are met. Please:
1. Sync with latest `origin/main` first (`git fetch origin && git checkout main && git pull --ff-only origin main`), merge this branch into `main`, and confirm `npm test` is 100% green on the merged `main` (promoting the verified build without a redundant rebuild if zero code changed, or building final `vX.Y.Z` / `vcN` archives once for GitHub Releases).
2. Create & push the annotated release tag (`git push origin main --tags`), create the text-only GitHub Release notes (`gh release create vX.Y.Z --title ... --notes ...` with **no** binary arguments—do NOT attempt CLI binary uploads), delete the finished branch (locally and on `origin`), and hand off to the Human Lead to attach the `.apk` and `.html` via **Edit Release** on GitHub web.
3. Update `CONTEXT.md` (Active Build & index status) and `BACKLOG.md` (checkboxes + any new Idea Pool entries) and push to GitHub.
```
> *Release Binary Rule:* Never pass `.apk` or `.html` files to `gh release create`/`upload` (`uploads.github.com` is blocked by the VM proxy). Always create the text release shell only and let the Human Lead attach the built binaries via **Edit Release** on GitHub web (15 seconds).

### Beat 5 — Post-Milestone Assessment *(Before Starting the Next Milestone)*
1. **Health & Housekeeping Check:** Verify test count, mobile RAM/FPS, Git tags exist on GitHub, and Android signing keystore is backed up privately.
2. **Idea Pool Review:** Deeply assess **Major** ideas (feasibility, product direction, combinatorial math), promote ready items, and consciously **hold or drop** ideas that don't fit yet.
3. **Timeline Re-Prioritization:** Reorder upcoming Milestones in [`BACKLOG.md`](../BACKLOG.md) based on what matters *most* right now, then enter Beat 0R (if `[Major]`) or Beat 0 for the next Milestone.

---

## 3. Where Live State & Assets Live (Two-Bucket, Quota-Aware Split)

> [!TIP]
> **Zero Duplicate State:** This Playbook never duplicates live version numbers or task lists.
> - **Current Active Build & Guardrails:** [`CONTEXT.md`](../CONTEXT.md)
> - **Live Milestone Queue & `## Idea Pool`:** [`BACKLOG.md`](../BACKLOG.md)
> - **Multi-AI Single-Writer Lanes:** [`AGENTS.md`](../AGENTS.md)

| Bucket / Platform | Use It For (Quota-Smart Split) | Never Put Here |
| :--- | :--- | :--- |
| **Gemini Web — Chat Mode** *(`Neon High` / `Carbon` + Architect Gem)* | Beat 0R/1 architecture debates, Idea Pool triage, Beat 3 QA diagnosis & writing final `/goal` prompts (explicit thinking tier + strict prompt contract) | Large-file (`> 30 KB`) `BACKLOG.md` MCP overwrites or 20-file line-count sweeps |
| **Gemini Web — Task Mode** *(Computer + GitHub MCP Mechanic)* | Beat 0 full-repo recon (exact line counts, cross-file `search_code`, `tailwind.css` scans) & atomic Beat 0/5 doc-lane commits on `main` (`BACKLOG.md`, `CONTEXT.md`, `README.md`, `docs/**`) | High-level creative/architectural debates or final `/goal` prompts without checking template completeness |
| **GitHub + Antigravity** *(Coding & Periodic Deep Audits)* | Feature/fix branches (`src/`, `tests/`, APK/HTML builds, CDP, Beat 4 merge/tag) + periodic live shell-backed Beat 5 `npm test` audits every 1–2 major milestones | Private signing keystores, API keys, raw photo dumps |
| **Gemini App + Google Drive Project** *(Private Vault & Creative Prep)* | `AliceStudyRoom-Signing/` keystore, `Gemini-Web-Brainstorming/` (holding [`GEMINI_WEB_CONTEXT_BRIEF.md`](./GEMINI_WEB_CONTEXT_BRIEF.md) + lore/research drafts), custom character reference photos, `.zip` portrait/voice packs, Adaptive Icon & Room v2 moodboards, QA screenshots *(keep superseded media inside an `_ARCHIVE/` subfolder so Drive Gemini search stays clean)* | Copies of `CONTEXT.md`, `BACKLOG.md`, `docs/`, or app source code |

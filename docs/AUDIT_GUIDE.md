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
- [ ] **Guardrail Headroom:** Are any files approaching the `1,500`-line cap (`> 1,250` lines = yellow warning, `> 1,400` lines = red blocker before adding features)?
- [ ] **Acyclic Architecture:** Are module boundaries clean with zero circular imports and zero symbol collisions in the flat bundle?
- [ ] **Test Quality:** Are automated tests (`npm test`) 100% green, and do they test *real behavior & invariants* rather than brittle code strings?

### Pillar B — Real-Device Performance & Platform Parity
- [ ] **Mobile RAM & FPS:** Measured on an actual Android phone (both `HDR` and `Lite`/`Low-RAM`)? Any creeping memory leaks or GC stutters?
- [ ] **Desktop Parity:** Verified on desktop browser / Gemini Canvas (HiDPI DPR scaling, zero black-frame blinks, speaker/headphone audio balance)?
- [ ] **WebView Quirks:** File saves routed via `AndroidBridge`? Touch/keyboard/ghost-click edge cases tested?

### Pillar C — Data Integrity & Security
- [ ] **Cache vs. Source of Truth:** Can any bounded LRU cache eviction accidentally erase or un-mark user-generated data?
- [ ] **Backup & Migration Safety:** Do older JSON backups still import cleanly after schema changes? Are API keys & keystores strictly excluded from backups and Git?
- [ ] **Combinatorial Math Check:** For any upcoming asset/content feature, multiply the dimensions (`outfits × expressions × angles × spots`). If the number explodes, redesign before coding.

### Pillar D — Release & Repository Hygiene
- [ ] **Branch Cleanliness & Real Diff Verification:** Is `main` clean with zero lingering merged branches? Before merging any feature branch, did we verify actual `git diff`, branch ancestry (`git log --graph` against fresh `origin/main`), and live `npm test` rather than trusting a self-reported `exit 0` summary?
- [ ] **Version & Archive Parity:** Do `package.json`, `AndroidManifest.xml` (`versionCode`), Git tags (`git tag -l`), and **GitHub Releases** (attached `.apk` + `.html`) all match?
- [ ] **Signing Keystore:** Is the persistent Android keystore verified and safely backed up privately outside Git?

### Pillar E — Single Source of Truth & Multi-AI Lane Hygiene
- [ ] **Zero Split-Brain Docs:** Do [`AGENTS.md`](../AGENTS.md), [`CONTEXT.md`](../CONTEXT.md), [`BACKLOG.md`](../BACKLOG.md), and `docs/` respect Single-Responsibility ownership with zero duplicate task lists and zero repo doc copies drifting in Google Drive?
- [ ] **No Dropped Items:** Were any previously agreed items accidentally overwritten or omitted during doc edits?
- [ ] **Vocabulary Consistency:** Do all docs use the harmonized glossary in [`PLAYBOOK.md`](./PLAYBOOK.md) (**Milestone**, **Idea Pool**, **Release Blocker**, **Stabilization Pass**, **Exit Criteria**, **Pre-Milestone Review**, **Post-Milestone Assessment**, **Spike**)?

### Pillar F — Roadmap & Dependency Sequencing
- [ ] **Scope Ceiling:** Does the next Milestone contain **≤ 4–5 cohesive items**? (If `> 5`, split into `Xa` / `Xb`!)
- [ ] **Dependency Order:** Are data schemas built *before* UI that renders them? Are settings shells built *before* new settings controls?
- [ ] **80/20 Bridge Check:** Is there a lightweight bridge (like `.zip` pack export/import) that unblocks users now while a heavy system waits cleanly?
- [ ] **Strategic Fit:** Should any `[Major - Strategic]` item in the `## Idea Pool` be promoted, held, or dropped?

---

## 3. Ready-to-Paste Audit Prompts

### A. Full Read-Only Project Audit (Give to Any GitHub-Connected Session)
```text
Please run a blunt, read-only Full Project Audit following `docs/AUDIT_GUIDE.md`.
Do NOT modify any code files—inspect the repo directly (`CONTEXT.md`, `BACKLOG.md`, `git log -n 10`, `git tag -l`, line counts of `public/index.html` and `src/**/*.js`, and `npm test` status) and produce a single Markdown audit report covering:
1. Executive Scorecard (A–F grades across Engineering, Performance, Process, Docs, and Forward Plan)
2. Hidden risks, near-capacity files (>1,250 lines), and unverified housekeeping
3. Documentation drift or dropped items between `CONTEXT.md`, `BACKLOG.md`, and recent commits
4. Milestone-by-Milestone critique of the forward plan (overloaded scopes, dependency traps, combinatorial math risks)
5. Top 5 actionable recommendations before starting the next branch.
```

### B. Quick Pre-Milestone Review (Before Creating a Branch)
```text
Before we create a branch for our next Milestone, let's run a 5-minute Pre-Milestone Review following `docs/AUDIT_GUIDE.md`:
1. Check `public/index.html` and any target `src/` files for `< 1,500`-line headroom.
2. Confirm the scope is lean (3–5 cohesive items max) and check for dependency-ordering traps.
3. Tell me if any item is risky enough to need a 15-minute `spike/` branch first.
4. Propose a strict 4-bullet **Exit Criteria (Definition of Done)** checklist so we know exactly when to merge.
Do not edit code yet.
```

### C. Quick Post-Milestone Assessment (Right After Merging & Tagging)
```text
We just merged and tagged our latest Milestone on `main`. Please run a read-only Post-Milestone Assessment following `docs/AUDIT_GUIDE.md`:
1. Verify `main` health (`npm test`, line counts, Git tags, GitHub Release archive, keystore status).
2. Audit `BACKLOG.md` and `## Idea Pool` (`[Minor]` vs `[Major]`)—flag any dependency traps, overloaded Milestones, or `[Major]` ideas ready for deep assessment.
3. Recommend whether we should keep our current Milestone order, split a Milestone, or re-prioritize the timeline.
```

---

## 4. Golden Rules of Honest Auditing
1. **Always run audits read-only first**—never mix auditing with silent edits, so you see the exact unfiltered state.
2. **Use a fresh second-opinion session periodically**—a fresh session has zero emotional attachment to past decisions and spots doc drift immediately.
3. **Save major audit reports in `docs/audits/`** (e.g., [`docs/audits/v2.8.0-audit.md`](./audits/v2.8.0-audit.md)) so you can measure how your engineering discipline improves across releases.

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
    PRE["0. Pre-Milestone Review\n(Pick 3-4 items + Exit Criteria)"] --> B1["1. Branch + 4-Line Spec\n(Draft it yourself first!)"]
    B1 --> B2["2. Build & Test\n(PC + Phone + npm test)"]
    B2 --> B3["3. Triage & Stabilize\n(Blockers -> fix now;\nIdeas -> Idea Pool)"]
    B3 --> B4["4. Merge, Tag & Push\n(Update CONTEXT + BACKLOG)"]
    B4 --> POST["5. Post-Milestone Assessment\n(Audit health + Idea Pool\n+ Re-prioritize timeline)"]
    POST --> PRE
```

### Beat 0 — Pre-Milestone Review *(Before Creating a Branch)*
1. Pick **one focused Milestone scope** (~3–4 cohesive items max—split oversized Milestones into `4a` / `4b`!).
2. Check **dependency order** (always build data schemas before UI that depends on them).
3. Run a 15-minute **`spike/`** if anything is visually or technically unproven.
4. Write explicit **Exit Criteria (Definition of Done)** before coding starts.

### Beat 1 — Branch & Your 4-Line Spec
*(Growth habit: try drafting the 4-Line Spec yourself first, then have an advisor review it!)*
- **Goal:** *(1 sentence — what should the user see or feel?)*
- **Saved Data:** *(what stays compatible/saved under `characterId`?)*
- **Edge Cases:** *(offline, low-RAM phone, custom photo, third-party API?)*
- **Done Check:** *(automated tests + PC & phone checks = Exit Criteria)*

### Beat 2 & 3 — Build, Real-Device Test, Triage & Stabilize
- Check `npm test` + `git diff --stat`, then test the versioned `.html` (PC Chrome `F12`) and `.apk` (Android phone).
- **Triage strictly:**
  - **Release Blocker** (breaks existing functionality, loses data, or regresses the current branch) → fix in a **Stabilization Pass** on the current branch.
  - **Anything else** (new feature, cosmetic idea, pre-existing wish) → park in **`BACKLOG.md` → `Idea Pool`** tagged **Minor** or **Major**.
- Stop stabilizing the instant every **Exit Criterion** is checked off!

### Beat 4 — Merge, Tag, Publish Release & Push
```text
Looks good! All Exit Criteria are met. Please:
1. Confirm `npm test` is 100% green and final versioned artifacts (`vX.Y.Z` / `vcN`) are built.
2. Merge this branch into `main`, create & push the release tag (`git push --tags`), publish a GitHub Release attaching the `.apk` and `.html` as permanent download archives, and delete the finished branch.
3. Update `CONTEXT.md` and `BACKLOG.md` (including any new Idea Pool entries) and push to GitHub.
```
> *Release Upload Tip:* If `gh release create` hits an `HTTP 401` proxy error on `uploads.github.com` inside the VM, drag-and-drop the `.apk` and `.html` onto the GitHub web Release page manually (15 seconds).

### Beat 5 — Post-Milestone Assessment *(Before Starting the Next Milestone)*
1. **Health & Housekeeping Check:** Verify test count, mobile RAM/FPS, Git tags exist on GitHub, and Android signing keystore is backed up privately.
2. **Idea Pool Review:** Deeply assess **Major** ideas (feasibility, product direction, combinatorial math), promote ready items, and consciously **hold or drop** ideas that don't fit yet.
3. **Timeline Re-Prioritization:** Reorder upcoming Milestones in [`BACKLOG.md`](../BACKLOG.md) based on what matters *most* right now, then enter Beat 0 for the next Milestone.

---

## 3. Current Milestone Status Snapshot

- **Milestone 1 (`v2.6.2`)** — Modular Foundation ✅ *Merged on `main`, tagged `v2.6.2-checkpoint-a`*
- **Milestone 2 (`v2.7.1-beta`)** — Affective Core, 1-Photo Custom Characters & Mobile UX Fixes ✅ *Merged on `main`, tagged `v2.7.0` & `v2.7.1-beta`*
- **Milestone 3 (`v2.8.0` / `vc20`, `38/38` tests) + Hotfix `v2.8.1` (`vc21`, `39/39` tests)** — Abyssal 3D Room, Shaders, Audio Engine & Landscape Resize Fix ✅ *Merged on `main`, tagged `v2.8.0` & `v2.8.1` with `.apk` + `.html` archived on GitHub Releases*
- **Next Up — Milestone 4a (`v2.9.0` · `refactor/settings-ia`):** Step 1: split `public/index.html` (`1,462 / 1,500`), `src/ui/roomAndStudioUI.js` (`1,366 / 1,500`), and `src/ui/eventBindings.js` (`1,330 / 1,500`), then ship 4-category Settings IA, Graphics Quality presets, Volume Mixer, Draggable Chat Handle & Desktop Keyboard Controls.

> [!TIP]
> **Single Source of Truth:** All granular Milestone task lists and the unassigned `## Idea Pool` live strictly in your GitHub repo's **[`BACKLOG.md`](../BACKLOG.md)**—never duplicated here.

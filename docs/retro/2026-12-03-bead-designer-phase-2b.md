# Retro: bead designer Phase 2b (full tool set), plus side work

Date: 2026-12-03. Pipeline: Feature (planner → designer ∥ implementer → tester → chief sync run → verifier ∥ security-auditor). Retro R6 (R5 = `docs/retro/2026-12-03-phase-2a-designer.md`).

Sources: `docs/plans/bead-designer-phase-2b.md`, `docs/plans/bead-designer-phase-2-designer.md` (index, rev 6), `docs/plans/bead-designer-phase-2-probes.md`, `studio/e2e/designer-2b.smoke.md` (run log), `git -C studio status` and `diff --stat`, `docs/agents/lessons.md`, `docs/agents/proposals/2026-12-03-token-usage.md`, `docs/agents/proposals/2026-12-03-auto-deploy-rules.md`, `docs/deploy/auto-deploy.md`, the chief's notes. The verifier and auditor reports themselves were not available; their findings come from the chief's notes.

## 1. Outcome

**Shipped (uncommitted, on top of `f89d422`):** fill, eyedropper, line, rectangle, ellipse, gradient, mirror H/V, mask (locked cells, 6 cells per character), row select / copy / paste / repeat, resize, symbol view and symbol picker, pinch zoom and pan, hand tool, keyboard shortcuts and a keyboard cell cursor with a live region, the `/designs` collection filter, and `duplicate` as one guarded statement (F4). 47 modified files (+4 624 / −552 lines) and 19 new files, including `block-runs.ts` (run-length redraw), `tool-bar.tsx`, `resize-dialog.tsx`, `shortcuts-dialog.tsx`, `selection-bar.tsx`, `symbol-picker.tsx`. No migration, as planned.

**Acceptance criteria:** B1–B19 met, according to the run log and the verifier's loop 2 PASS. B20 (typecheck and tests) passed at the sync run after the probe-guard fixes. B21 is an after-deploy check and is still open. Optional rows 23–25 (real phone, real Mac keyboards, VoiceOver) are "not run", waiting for the user (§8 Q1). B13 met only after verifier loop 1 (Shift + arrow).

**Speed (B18, B19):** missed at step 2b.7 and passed on the rerun:

| | Step 2b.7 (first run) | Rerun after the redraw fix | Budget |
|---|---|---|---|
| Fill of the whole grid, 1280 | 131.8 ms | 34.2 ms | ≤ 100 ms |
| Worst one-shot tool or undo | 149.1 ms (resize +100, 375) | 59.4 ms (resize +100, 1280) | ≤ 100 ms |
| Pinch, longest task | 98–101 ms | 32.0–32.5 ms | ≤ 50 ms |
| Pinch, frame p95 | 16.6–16.7 ms | 4.1–6.0 ms | < 16 ms |

**Side work in the same stretch:**
- CI fix (`allowBuilds`, `secrets.required`) committed as `f89d422` and pushed with the user's yes.
- `fs.deny` in `vite.config.ts` set from the docs quote, as the user directed.
- Token-usage proposal applied except item 10 (`CLAUDE.md`, needs the user directly).
- Auto-deploy design (`docs/deploy/auto-deploy.md`, 835 lines) passed after 4 verifier and auditor loops. It lands after release 1. User decisions: a bot account, the gh-login risk accepted, option B (bot pushes to feature branches need no yes).
- Auditor fix: the save route now returns 413 before it reads an oversized body.

## 2. Timeline

| Step | What | Who |
|---|---|---|
| Plan rev 4–6 | Plan for 2b; rev 5 after the 2b.0 probes (ports 5280–5284, sign-in helper, R12/R22/R23); rev 6 split into index, 2b part and probes file | planner |
| 2b.0a, 2b.0b | SET ME blocks (F5), F6 rows, workerd probes R20 and R21 | tester |
| 2b.1, 2b.2 | Pure modules and their red tests | implementer, tester |
| 2b.0c | Pinch, hand and cursor keys in `GridCanvas`; Chromium probes R12, R22, R23. R12g (second finger in the margin) failed and was fixed; R22 noted that Shift + arrow was not checked | designer, tester |
| 2b.3 – 2b.6 | UI components, state / schema / service, tests, wiring | designer, implementer, tester |
| 2b.7 | Speed gate: B18 and B19 miss. Fix 1 helped only the B19 frame p95. The chief took the numbers to the user, who chose "try faster redraw". Run-length rectangles, chunked redraw after a pinch, bulk full redraw above 2 000 cells | tester, designer, chief, user |
| 2b.8, 2b.9 | Copy pass; security review | content-i18n, security-auditor |
| 2b.10 | Sync run: full suite failed on the new `test/e2e-probe-guards.test.ts` (2 new probes without the LOCAL check that read default-page cookies); fixed | chief, tester |
| 2b.11 | Smoke run. Rows 20 and 21 were carried over from 2b.7 without a rerun; rerun as a separate step. Found the missing one-colour hint on the phone and an undimmed disabled sub-menu trigger (both fixed), and the gradient wording in the plan (planner fixed) | tester, designer, planner |
| 2b.12 | Chief read the run log | chief |
| 2b.13 | Verifier loop 1 FAIL (B13 Shift + arrow; minor: Paste used the cursor row). Loop 2 PASS | verifier, implementer |
| Audit | Low: save body read before a size check (pre-existing, fixed with 413), unverified wrangler comment, broken seed-file pointer, 12 older probes still act through the MCP's default page (open) | security-auditor |
| Side | CI fix and push; token-usage proposal; auto-deploy design (4 loops) | deployer, improver, verifier, security-auditor |

## 3. Metrics

| Metric | Value |
|---|---|
| Verifier loops (2b) | 2 (loop 1 FAIL: 1 blocking finding, 1 minor) |
| Verifier and auditor loops (auto-deploy design) | 4 |
| Security findings | 4 low (1 fixed, 1 open: 12 older probes) |
| Smoke findings in 2b.11 | 2 UI bugs fixed (phone hint, disabled trigger), 1 plan wording fix, 1 false alarm (paste painted half the cells) |
| Speed gate | 2 criteria missed at 2b.7 (B18, B19), 1 user decision, 2 fix rounds |
| Sync-run failures | 2 probe files failed the new guard test |
| Tests added | about 182 `it(` declarations (`it.each` counted once) across 12 files; new files: `designer-block-runs`, `designer-tool-bar`, `e2e-probe-guards`, `format` |
| User corrections | 2 ("use the docs quote for fs.deny"; "why do I need allow actions all the time in Bypass permissions?") |
| Rule breaks | 1 (secrets: a listing filtered for `.dev.vars` in `build/server`) |
| Process incidents | 6 (shared browser contexts closed, 3 hook false positives, wrong path in a brief, 2 lost reports, the `ask` pattern prompts, the probes file run-log section) |
| Unplanned work | redraw rework (run-length rectangles, chunked pinch redraw, bulk rule); rerun of rows 20 and 21; the probe-guard test and its fixes; 413 on the save route; CI fix; token-usage apply; auto-deploy design |

## 4. What worked

- **The speed gate worked as written.** The plan named the budget, the fix order and the escalation (§9 item 11). The tester measured, the designer tried fix 1, the chief took the numbers to the user, and the second fix brought every number under budget with margin (fill 131.8 → 34.2 ms, pinch longest task 98–101 → 32 ms). Numbers went straight into N3 and N4, with the failed runs kept as history.
- **Probes before code (2b.0c) caught a real gap early.** R12g (second finger in the frame's margin) failed in the probe and was fixed before the wiring. The probe rule now runs as intended for the 6th phase in a row.
- **The run log as deliverable (lesson 2026-12-03) held.** Every row has a result per viewport or a "not run" reason; numbers tables are full. The chief's log read found the carried-over rows 20 and 21.
- **The new guard test paid off at once.** `test/e2e-probe-guards.test.ts` turned the 2a privacy lesson into a test and failed the sync run on two new probes. Without it these would have reached the verifier or the repo.
- **Own ports and own contexts (lesson 2026-12-03) mostly held.** No agent touched :5173 or copied the app. The incident this time was the shared Playwright MCP browser (§5.3), not ports.
- **The smoke run found real UI bugs before the verifier** (phone hint, disabled trigger), and checked the "half the cells" worry against the pure functions instead of filing a bug.
- **Side work went through gates.** The push waited for the user's yes; the auto-deploy design went through 4 review loops before PASS.

## 5. What caused rework

### 5.1 B13 Shift + arrow: the verifier saw it first (loop 1 FAIL)
- **What:** the code skipped Shift + arrow on purpose. The plan says "Arrow keys, also with Shift" (§3.15.6) and "with or without Shift" (B13). Smoke row 11 says "arrow right 3 times, down 2 times" and never presses Shift.
- **Root cause:** two gaps. (a) The smoke row did not cover every clause of its criterion; the row was written from §6, and the "with or without Shift" clause did not make it into the row. (b) The implementer (or designer) made a silent design choice against explicit plan text instead of raising it. The 2b.0c probe had already noted "Shift is not checked; §3.15.6 says nothing about Shift"; the plan then added Shift, but nobody re-checked the code against the new text.
- **Fix cost:** one verifier loop.

### 5.2 Speed miss at 2b.7
- **What:** one-shot tools took 105–149 ms; pinch longest task 93–101 ms. Fix 1 (§3.15.5) only helped the B19 frame p95.
- **Root cause:** the plan's fix 1 was a guess. The 2b.0c "B19 first look" ran on dev with the harness, not on a production build with the real editor at the largest zoom, and showed no problem (p95 9.4 ms). So the redraw cost per cell (30 000 cells, one `fillRect` each) was not measured until 2b.7. Not a process failure: the plan expected this path and it was followed. A cheap early measure of the redraw on the production build would have moved the redesign before wiring.

### 5.3 Parallel agents closed each other's Playwright contexts
- **What:** agents sharing the Playwright MCP browser closed contexts that other agents were using.
- **Root cause:** the 2026-12-03 rule gives each agent its own port and context, but they all run in one MCP browser process. A probe or cleanup step that closes "all contexts" or the default page reaches other agents' work. Missing rule: close only the context you created (by `LABEL`).

### 5.4 Rows 20 and 21 carried over without a rerun
- **What:** the tester copied the 2b.7 failures into the 2b.11 log instead of rerunning after the redraw fix, so the log showed stale failures.
- **Root cause:** the brief for 2b.11 did not say which rows had to be rerun after code changed since 2b.7, and the plan said "rows 18–21 keep their step 2b.7 preview results". That holds only if nothing changed after 2b.7. The chief's log read caught it (the rule worked), at the cost of a separate step.

### 5.5 Two new probes broke the privacy guard
- **What:** the same tester wrote two new probes without the LOCAL check that read cookies from the MCP's default page.
- **Root cause:** the rule lives in `tester.md` but the tester wrote the probes from memory or by copying an older probe; 12 older probes still use the default page, so copying one spreads the pattern. The guard test catches it, but only at the sync run.

### 5.6 Phone hint missing with one colour; undimmed disabled trigger
- **Root cause:** the reason for a disabled tool existed only as a desktop tooltip. Disabled states had no "why" on touch. The designer's checklist covers hit areas at 375 but not disabled-state explanations or the look of disabled sub-menu triggers.

### 5.7 Plan claim not checked against the algorithm (gradient)
- **What:** §3.15.2 said colour B's share rises row by row. With a 4 × 4 Bayer dither it dips on short gradients.
- **Root cause:** a behaviour claim about our own algorithm was written without a test. Minor; the planner fixed the wording.

### 5.8 Secrets rule break
- **What:** the tester ran a listing of `build/server` filtered for `.dev.vars`.
- **Root cause:** checking whether a build output contains a secrets file is a reasonable question, but the rule says never to name or test for these files in Bash. The hook did not stop a `grep`/filter pattern on a listing. The right path: report the need to the chief.

### 5.9 Permission prompts in bypass mode (user correction)
- **What:** the user had to approve prompts in bypass mode. `ask` rules apply even in bypass, and `Bash(*deploy*)` matched every command that named `docs/deploy/auto-deploy.md`.
- **Root cause:** a word-match `ask` pattern written for safety, without a check of what else it matches. Item 9 of the auto-deploy-rules proposal narrows it; not applied yet.

### 5.10 Hook false positives (3)
- The implementer's grep of Vite sources for `fs.deny`, the designer writing a unit test to `test/`, the auditor's `cp -R migrations`.
- **Root cause:** hooks match on words in the command or path, not on the target. Each one costs a stop, a report and a reroute (a denial means stop). The user then directed "use the docs quote for fs.deny", which is the correct path anyway.

### 5.11 Briefs and reports
- **Wrong path:** the deployer was sent to `docs/plans/` for the auto-deploy design, which lives in `docs/deploy/`. Root cause: the chief wrote the path from memory.
- **Two reports never arrived** and had to be asked for again. Root cause unknown from the files (likely the agent ended without a final message, or the return was over the cap). Cost: two extra turns.
- **Probes file run-log section deleted.** The chief reports that the section "Run-log lines not yet in the e2e file" in `docs/plans/bead-designer-phase-2-probes.md` was deleted. At retro time the section is present (lines 55–76), so it was restored; the plan itself says "then this section is deleted" once the tester has moved its lines, but the e2e file already has them. Root cause: the instruction to delete was conditional and nobody owned checking the condition.

### 5.12 Long auto-deploy design loop (4 rounds)
- Not a failure: a new pipeline with GitHub, a bot account and secrets should get several reviews. It did hold the chief's attention during the 2b gate. Recorded here as unplanned work in the same stretch.

## 6. Lesson candidates (ranked)

1. **Every clause of an acceptance criterion maps to a smoke action, and the tester's coverage table shows it.** Owner: `tester.md`, `planner.md`. Rule: "For each criterion, list its clauses (each 'with or without', 'and', 'including'); each clause has a step in a smoke row or a unit test. A clause with no step is a gap the tester reports before the run." Evidence: §5.1, verifier loop 1 FAIL on B13; smoke row 11 had no Shift. *Recurring, 5th time the verifier saw something first.*
2. **A design choice against explicit plan text is raised, never made silently.** Owner: `implementer.md`, `designer.md`. Rule: "If you decide not to do something the plan says, stop and report it to the chief with the reason; never code it as 'on purpose'." Evidence: §5.1, the Shift skip. *Related to adopted row "changes only what is listed", which covers additions, not omissions.*
3. **In the shared Playwright MCP browser, close only the context you created (by `LABEL`), never `browser.contexts()` or the default page; new probes start from `designer-login.js` and run the guard test before use.** Owner: `tester.md`, `designer.md`, `verifier.md`; and migrate the 12 older probes off the default page (auditor's open item). Evidence: §5.3, §5.5, sync-run failure, audit low. *Recurring (2a §5.1, §5.5).*
4. **A rerun list goes with every brief that follows a code change: any row measured before the change is rerun, never carried over.** Owner: `chief.md`, `tester.md`. Evidence: §5.4, rows 20 and 21.
5. **Never test for, list or filter for secrets files, even inside build output; ask the chief instead. Extend `guard-secrets.py` to block `.dev.vars` / `.env` as a search term, and fix word-match false positives (hooks and `ask` patterns match the target command, not any mention).** Owner: `.claude/hooks/guard-secrets.py`, `tester.md`, `.claude/settings.json` (apply item 9 of the auto-deploy-rules proposal). Evidence: §5.8, §5.9, §5.10, the user's bypass-mode correction. *Recurring: secrets (R1 §5.9), hook false positives (R2 watch list, now confirmed).*
6. **Disabled controls say why on touch, not only in a tooltip; disabled menu triggers dim like disabled items.** Owner: `designer.md` (checklist), `tester.md` (smoke row at 375 with one colour). Evidence: §5.6, two 2b.11 fixes.

Also seen, lower priority:
- Briefs name paths that the chief has checked with `ls`, not from memory (`chief.md`; §5.11).
- A speed criterion gets a quick measure on a production build before wiring, not only on dev with a harness (`planner.md`; §5.2).
- Behaviour claims about our own algorithms in a plan get a unit test or are written as "intended" (`planner.md`; §5.7).
- If a report does not arrive, the chief resumes the agent with SendMessage and asks for the return only; log the cause when known (`chief.md`; §5.11).

## 7. Recurring (compared with R1–R5 and `docs/agents/lessons.md`)

- **The verifier sees a gap first: 5th time** (R1 §5.4, R3 §5.1, R4 §5.1, R5 §5.3, now §5.1). The adopted rules moved the run to the tester (2026-12-03) and made the log the deliverable (2026-12-03); both held. What slipped now is coverage inside a row: a clause of the criterion never pressed. Candidate 1 targets it.
- **Shared environment between parallel agents: 2nd phase** (R5 §5.1 ports and copies; now the shared MCP browser and the default page). The adopted row covers ports and contexts, not closing them, and not the default page. Candidate 3.
- **Private data / default-page cookies: 2nd phase** (R5 §5.5; now 2 new probes and 12 old ones). The new guard test is the first mechanical check and it worked. Finish the migration of the 12 older probes.
- **Secrets rule break: 2nd time** (R1 §5.9; now the `.dev.vars` filter). Adopted in 2026-12-02 rows; the hook did not catch a filter pattern. Candidate 5.
- **Hook and permission false positives: 2nd time, now confirmed** (R2 watch list; now 3 hook hits plus the `ask` pattern). The user had to step in. Candidate 5.
- **Runtime behaviour assumed: held.** Every R/S claim for 2b was probed before code. The gradient wording (§5.7) is a claim about our own code, a small extension.
- **Held, no recurrence:** sync point (it caught the guard failures), the run log read by the chief, near-miss tests, one migration-free phase as planned.

Under `chief.md`, items 1, 3 and 5 are recurring and not yet adopted, so they go to the improver.

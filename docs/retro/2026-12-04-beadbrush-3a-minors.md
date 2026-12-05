# Retro: BeadBrush 3a minor findings

Date: 2026-12-04. Pipeline: small fix (implementer ∥ tester, sync, smoke, verifier). Follow-up to R11 (`docs/retro/2026-12-04-beadbrush-parity-phase-3a.md` §8). Studio base `b9ec0bf` (the 3a commit); nothing committed yet. Run log: `studio/e2e/designer-3a-minors.smoke.md`.

Sources: the chief's brief, the run log, `git -C studio status` and diff against `b9ec0bf`, file times, `docs/agents/lessons.md`, `.claude/agents/tester.md`. Verifier reports are not saved to files; their findings come from the chief's brief.

## 1. Outcome

Shipped (uncommitted, 10 changed and 3 new files, not counting the other task's `e2e/staging/`):
- The word chart dialog returns focus to its opener on close.
- Outdated "before DesignStitch widens" comments removed; `type Rect` moved in `grid-canvas.tsx`.
- In the copied chart, names, legend labels and codes stay on one line (the auditor's info item from 3a). Legend labels were added mid-run (§5.2).
- Missing tests from 3a: `toDesignStitch` directly (`test/domain-stitch.test.ts`), and peyote and brick at the full size limit.

All R11 §8 minors and missing tests in scope are closed. Verifier PASS in loop 2.

## 2. Timeline

| # | Step | Who |
|---|---|---|
| 1 | Asked the user whether another session was working in `studio/` before the first pnpm step (new rule, first use) | chief |
| 2 | Fixes and mutation checks (red as expected: 18 tests, then 3), in parallel with the new tests, without "red first" (new rule, first use) | implementer ∥ tester |
| 3 | Scope grew: legend labels get the same line normalisation, found by the implementer | implementer |
| 4 | Sync run: green, 1789 | chief |
| 5 | Smoke F1 to F8, all pass; new probe `f-wordchart-focus.js` saved at 13:42 | tester |
| 6 | Verifier loop 1: FAIL (probe without the standard `LOCAL` guard; `e2e-probe-guards.test.ts` failed), plus a minor (outdated guard count in the log) | verifier |
| 7 | Guard added; guard test 98 → 100 passed; log corrected | tester |
| 8 | Verifier loop 2: PASS | verifier |

## 3. Metrics

| Metric | Value |
|---|---|
| Verifier loops | 2 (FAIL, PASS) |
| Findings | 1 blocker (probe guard), 1 minor (guard count in the log), 1 open nit |
| Tests added | 18 `it(...)` blocks against `b9ec0bf` (word chart 11, designs 3, domain-stitch 4) |
| Mutation checks | 2, both red as expected (18 tests, then 3) |
| Smoke rows | F1 to F8, all pass |
| User corrections | 0 |
| Unplanned work | Legend label normalisation |

## 4. What worked

1. **Item 1 (one session changes `studio/`) held on first use.** The chief asked before the first pnpm step. No outside install broke the run.
2. **Item 2 (no parallel "red first") held on first use.** The implementer's mutation checks showed the tests fail on broken code, and nobody copied `studio/`. This settles the R11 §5.1 conflict.
3. **The implementer reported the scope growth** (legend labels) instead of leaving it out or adding it silently. This is the A10 rule.
4. **The mechanical guard test caught the probe**, which is what it was built for in R6.

## 5. What caused rework

### 5.1 New probe without the `LOCAL` guard (second phase in a row)

- **What happened.** The tester saved `f-wordchart-focus.js` during the smoke run without the standard `LOCAL` guard. The verifier's full suite ran `test/e2e-probe-guards.test.ts` and failed. The run log's own note says the guard test showed 98 passed *before the probe was saved*. After the fix it showed 100 passed.
- **Root cause.** The rule exists but its timing lets this through. `tester.md:38` says to run the guard test "before its first use". The tester ran it before *saving* the probe, which proves nothing about the new file. The chief's sync run (step 3a.8 style) runs before the smoke run that creates probes, so no full suite runs between the last probe write and the verifier.
- **3a had the same failure** (R11 §5.8). There it was caught at the sync run, because the probes predated it.
- **Type:** rule wording, and a sequencing gap in the pipeline.

### 5.2 Scope grew mid-run (legend labels)

The 3a auditor note named only names in the chart. The implementer found that legend labels have the same problem. This was small, reported, and covered by the smoke run. It is not rework, but the brief could have said "every free-text field that goes into the chart".

## 6. Lesson candidates

1. **tester + chief: the probe guard test runs after the last probe write** (recurring, 2nd phase in a row: R11, R12).
   - `tester.md:38`: change "before its first use" to "after saving the probe and before running it, and again as the last step of any smoke run that added or changed a probe; quote the pass count in the log".
   - `chief.md` run-log gate (3a.11 style): if the smoke run added or changed anything under `e2e/designer-probes/`, run `pnpm --dir studio exec vitest run test/e2e-probe-guards.test.ts` before briefing the verifier.
   - Lives in: `tester.md`, `chief.md`.
   - Evidence: §5.1. The guard test passed 98 before the save, and the verifier's loop 1 failed on it.
2. **chief: a fix brief for unsafe text names the whole class** ("every user text that goes into the chart: names, labels, codes"), not only the field in the finding. Seen once.
   - Lives in: `chief.md`.
   - Evidence: §5.2.

## 7. Recurring

- **Probe without the `LOCAL` guard: 2nd phase in a row (R11, R12).** A15 (new probes start from `designer-login.js`) and `tester.md:38` (run the guard test before first use) are adopted. Both phases still failed, so the rule's timing does not hold. Candidate 1 fixes the wording and adds a chief gate check.
- **Shared environment across sessions:** held on the first use of item 1.
- **Copies of the app and parallel red first:** held on the first use of item 2.

**Improver threshold: reached.** The probe-guard problem has recurred while an adopted rule exists, so the rule needs changing (candidate 1). The fix is small: one line in `tester.md`, one in `chief.md`.

## 8. Open follow-ups

- **Nit:** the opener can be hidden after a resize, so focus has nowhere to return (`word-chart-dialog.tsx:119`). Not a regression.
- **Existing bug:** the Settings, Resize, Shortcuts and Delete dialogs in the editor also lose focus on close. Fix them in one place, for example a shared focus-return helper.
- **Commit** the 13 files on top of `b9ec0bf`. Keep `studio/e2e/staging/` (another task) out.
- **Housekeeping:** the status line of `docs/agents/proposals/2026-12-04-after-3a.md` still says "proposed, nothing applied", but `lessons.md` has its rows (applied at 13:20). The improver should update it.

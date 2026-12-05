# Retro: BeadBrush parity, analysis and Phase 3a (peyote, brick, word chart)

Date: 2026-12-04. Pipeline: research, then plan, then feature (full pipeline with designer, content-i18n and a speed gate). Plans: `docs/plans/beadbrush-parity.md` (index), `-research.md`, `-phase-3a.md`, `-probes.md`. Run log: `studio/e2e/designer-3a.smoke.md`. Studio base `454b6fb`; nothing committed yet.

Sources: the chief's brief, the plan files, the smoke run log, `git -C studio status` and diff against `454b6fb`, file times, `docs/agents/lessons.md`, the proposal `docs/agents/proposals/2026-12-04-consolidated.md`, and earlier retros R1 to R10. Verifier and auditor reports are not saved to files; their findings come from the chief's brief.

## 1. Outcome

**Analysis and planning.** The user asked (in Polish) for an analysis of beadbrush.com, a demo account, an analysis of every feature, and an implementation plan. The chief did not create the account, because sign-up needs a password and accepting a third party's terms, which agents may not do for the user. The researcher explored the designer anonymously and covered the signed-in parts (Bead Mode, Inventory, Patterns list, PDF export, Share, Settings) from the public User Guide and the user's 17 screenshots. Those parts are marked **[guide/screens only]** in research §0. The planner then wrote a 125-line index (phases 3a, 4, 5, 3b, 6, later), a 280-line research copy with a 64-row gap table, a 319-line 3a plan, and a probes file (P1 to P7 for runtime, D1 to D4 for beading rules). The user confirmed D1 to D4 with "Rules OK, start 3a".

**Phase 3a.** This is ready to ship but not committed: about 52 changed or new files on top of `454b6fb` (35 tracked files: +1768 / −327, plus the new `stitches/` module, `word-chart.ts`, `word-chart-dialog.tsx`, 4 new test files and 8 probe scripts).
- Stitch geometry for peyote (1-drop, even and odd count) and brick (1-drop). Loom and stringing now sit behind the same interface in `app/lib/beading/stitches/`, and `layout.ts` is deleted.
- Reading order `chart(corner)` with valid start corners, and a word chart dialog with a corner picker and Copy.
- Peyote and brick in `/designs/new`, in the editor (stagger, hit test, 6-neighbour fill, resize, paste, repeat and mirror pair rules, mirror offset hint) and on the list card.
- No migration (P6 cited, P7 confirmed).

**Acceptance criteria.** G1 to G18 met (verifier PASS in loop 1, smoke rows 1 to 15 plus extra rows a to i pass, sync run green with 1703 tests). G16 (speed) was met only after two fixes (see §5.2). G19 (Copy in real Safari over https) is an after-deploy check and has not run.

## 2. Timeline

Exact times were not recorded for most steps. File times put code work at about 09:28 to 12:31, the run log at 12:36, and the A1 to A18 lesson rows at 12:01, in the middle of the run.

| # | Step | Who |
|---|---|---|
| 1 | Account question: declined, reason explained, anonymous route chosen | chief |
| 2 | BeadBrush inventory: anonymous app, User Guide, marketing pages, screenshots | researcher |
| 3 | Index, research copy, 3a plan, probes file (plan at 09:34) | planner |
| 4 | User confirms D1 to D4 ("Rules OK, start 3a") | user |
| 5 | 3a.0 probes (P1 clipboard) and seed, 3a.2 unit tests and empty smoke file, in parallel with 3a.1 pure modules | tester ∥ implementer |
| 6 | 3a.3 UI, in parallel with 3a.4 state, schema and service | designer ∥ implementer |
| 7 | 3a.5 tests for 3a.4 | tester |
| 8 | 3a.6 wiring, plus the G10 mirror hint that the 3a.3 hand-off missed | implementer |
| 9 | 3a.7 copy pass, which led to a component follow-up (`countRowPairs`) | content-i18n, then implementer |
| 10 | 3a.8 sync run: green, 1703 tests; the guard test failed first on probe scripts without a `LOCAL` guard | chief |
| 11 | 3a.9 speed gate: N2 and N3 failed. The neighbour table fixed fill. The column atlas fixed redraw. N3 was re-measured with ≥ 60 frames and was noise | tester, designer (atlas), tester (re-measure) |
| 12 | 3a.10 smoke run: interrupted by an API rate limit and resumed. Row 3 rounding fixed | tester, fix loop |
| 13 | Interruption (12:09 to 12:14): `studio/node_modules/.modules.yaml` pointed at another task's staging install, and every `pnpm --dir studio` script failed | outside agent or session; restored |
| 14 | 3a.11 gate on the run log, then 3a.12 verifier (PASS, loop 1) in parallel with the security auditor (no issues) | chief, verifier ∥ security-auditor |

## 3. Metrics

| Metric | Value |
|---|---|
| Verifier loops | 1 (PASS) |
| Verifier findings | 0 blocking; 4 minor (see §8) |
| Security findings | 0 issues; 1 info (line breaks in names add lines to the copied chart) and 3 missing tests |
| Smoke and speed failures before the verifier | 3: Row 3 (rounding, pre-existing), N2 (fill and redraw speed, real), N3 (scroll, measurement noise) |
| Tests added | 146 `it(...)` blocks (counted per file against `454b6fb`; `it.each` counts once). New files: `beading-stitches` 46, `beading-word-chart` 15, `beading-neighbour-table` 6, `designer-card-length` 3. Sync run: 1703 |
| Probe scripts added | 8 (`p1-clipboard`, `p3a-hits`, `p3a-perf`, `p3a-n2-split`, `p3a-n3-scroll`, `p5-word-chart-perf`, `s3a-smoke`, `run-node.cjs`) |
| User corrections | 0 |
| Chief decisions on plan gaps | 4: legend empty line, mirror hint wording and placement, peyote cursor readout of grid rows, 0.1 cm rounding everywhere |
| Unplanned work | Column atlas renderer; G10 hint added in 3a.6; `countRowPairs` follow-up; Row 3 rounding fix (pre-existing bug); `LOCAL` guards added to probes; recovery from the outside `node_modules` change; smoke resume after rate limit |
| Process incidents | 5: hook block on the designer's hand-off write; designer's typecheck claim made with the wrong command; red-first tests checked on `rsync` copies; the outside `node_modules` change; rate-limit cut |
| Agents over 150k tokens | tester 186k to 201k, designer 157k to 218k, verifier 228k |

## 4. What worked

1. **The safety rules held on the account, and the research did not suffer much.** The chief explained why it would not sign up. The researcher used the anonymous app, the guide and the screenshots, and marked every signed-in feature `[guide/screens only]`. The plan's Phase 4 scope cites the guide, not guesses.
2. **Domain rules were gated by the user before chart code was kept.** D1 to D4 were written as claims a beader confirms, the §3.3 fixtures turned them into examples, and the user confirmed them in one line. No chart rule changed after that.
3. **The split plan held** (lesson 2026-12-03, plans over about 500 lines are split): index, research, phase plan, probes. Briefs could cite sections.
4. **The probe rule held.** P1 found that Playwright cannot make WebKit refuse the clipboard, so the refusal row runs in Chromium only, and the plan says so. P6 was cited and P7 confirmed before code depended on them.
5. **The speed gate ran before the verifier**, on a production build with 4× CPU. It caught a real miss (N2), and the plan's §7 "Performance" section had already named the neighbour-table fix. The atlas fix kept the output pixel-identical.
6. **N3 was not "fixed" without cause.** The re-run with ≥ 60 frames showed every frame under budget. Calling it noise had evidence behind it, as the 2026-12-02 rule requires ("no failure is flaky" without proof).
7. **The run log worked as the gate** (lesson 2026-12-03): Row 3 and N2 were found there, and the verifier found only minors. This is the first feature phase since R1 where the verifier did not see a real gap first.
8. **The mechanical probe-guard test from R6 caught probes without a `LOCAL` guard** at the sync run, before any of them ran against a wrong host.
9. **The smoke caught a pre-existing inconsistency** (Row 3: card rounded to 0.5 cm, summary to 0.1 cm) because G5 asked for the same value in three places.

## 5. What caused rework

### 5.1 Red-first tests were never red on the real code (3a.1 and 3a.5)

- **What happened.** In both parallel pairs the implementer finished first, so the tester's "red first" tests met finished code and passed at once. To show the tests can fail, testers and the verifier broke scratch copies, and the tester made an `rsync` copy of `studio/`.
- **Root cause.** The plan put "red first" tests in parallel with the code they test (3a.1 ∥ 3a.2, and 3a.5 "red first, run after 3a.4"). In a parallel step, red first cannot be shown. The copy conflicts with the 2026-12-03 row ("no copies of the app") and with A11 (mutation checks are the implementer's, in `studio/`, with the restore shown), which `chief.md:57` now states. A11 was applied at 12:01. The 3a.1 and 3a.5 test files date from about 09:37 to 09:53, so the copy most likely happened before A11. The time of the copy was not recorded.
- **Type:** unclear plan (a step order that cannot meet its own test rule) plus a rule conflict.

### 5.2 Speed budget N2 missed twice (fill, then redraw)

- **What happened.** Peyote fill at 1280 measured 99.9, 166.5 and 129.5 ms against ≤ 100 ms. The neighbour table cut fill to 2.5 ms, but the redraw stayed at about 117 ms (17 000 `drawImage` calls). The designer's column atlas brought it to about 72 to 87 ms.
- **Root cause.** P4 framed the cost as the fill (one callback per visit) and planned its fix. The cost of redrawing every staggered cell after a full-grid fill was not a separate claim, so it had no planned fix. P3's "Fix 2" (cached offscreen image) was meant for zoomed-out scroll.
- **Type:** a wrong assumption about where the time goes. It was caught by the gate, as designed. The only cost was an extra designer and tester loop.

### 5.3 N3 looked like a miss because of too few samples

- **What happened.** The two N3 runs had 2 to 8 frames each. The p95 of 2 to 8 frames is the maximum frame, so one slow frame decided the result.
- **Root cause.** P3 and §6 row 15 give budgets but no minimum sample size or run count.
- **Type:** missing detail in the plan.

### 5.4 Plan gaps the chief decided mid-run, and G10 missing from the 3a.3 hand-off

- **What happened.** The plan did not say whether the legend's empty line shows, how the mirror hint is worded and placed, or whether the peyote cursor reads out grid rows. G10's key `editor.mirrorOffsetHint` was not in the designer's hand-off, so the implementer added the hint in 3a.6.
- **Root cause.** §4 assigns files to steps, but not acceptance criteria to steps. G10 needs UI (a hint), and 3a.3's list ("resize and selection hints") does not name it. §3.9 lists the i18n key prefix, but not each key with its owner.
- **Type:** unclear plan.

### 5.5 The designer's hand-off note was blocked by a hook

- **What happened.** The designer wrote its hand-off to `docs/plans/`. The designer's `restrict-paths.sh` prefixes do not include `docs/plans/` (they are `studio/app/components/`, `studio/app/routes/`, `studio/app/app.css`, `studio/app/root.tsx`, `studio/public/`, `studio/DESIGN.md`, `DESIGN.md` and `docs/design/`). The chief passed the hand-off on in the next brief.
- **Root cause.** Step 3a.3 says "Hands the implementer the new props" without naming a file. A1 (briefs name the output file inside the agent's prefixes) was applied at 12:01, after 3a.3 ran. A1 covers briefs, but not hand-offs that a plan step defines.
- **Type:** missing context (path). This is the fourth time (§7).

### 5.6 The designer's typecheck claim used the wrong command

- **What happened.** The designer reported that typecheck passed after running `tsc --noEmit`, not `pnpm --dir studio typecheck` (the definition of done in `CLAUDE.md`). The chief caught it.
- **Root cause.** `designer.md` does not name the exact command or ask for its output in the return.
- **Type:** missing instruction. Seen once.

### 5.7 Another session's install broke `studio/` (12:09 to 12:14)

- **What happened.** `studio/node_modules/.modules.yaml` was rewritten to point at `e2e/.tmp/staging-probe-0d`, which is the staging task's install. Every `pnpm --dir studio` script failed for 5 minutes. No agent of ours ran an install.
- **Root cause.** The staging work (`docs/plans/studio-staging*.md`) installs inside `studio/e2e/.tmp/`, under the same project, and another session ran it at the same time. The rules on ports, contexts and copies (2026-12-03, A15) cover agents of one session, not two sessions that share one `studio/` tree.
- **Type:** shared environment (§7).

### 5.8 Smaller items

- **Probe scripts without a `LOCAL` guard.** The guard test failed at the sync run. A15 (new probes start from `designer-login.js`) was applied at 12:01, and most probes were written before it (10:07 to 12:31).
- **Rate limit.** The tester's smoke run was cut off and resumed. The run log kept the finished rows, so nothing was redone. The run-log rule paid off here.
- **Token use.** Three agents went past 150k tokens even though the chief started fresh agents for follow-ups (`tester-3a`, `-3a5`, `-smoke-3a`, `-fix-3a`, `-close-3a`). The smoke run (15 rows plus 9 extra rows, 3 viewports, 5 speed tables) and the verifier's full-phase review are each too big for one run.
- **Rule adopted mid-run but not applied to this phase.** A9 (no verifier loop without a current coverage table at `studio/e2e/<slug>.coverage.md`) was applied at 12:01, before the verifier ran. There is no `studio/e2e/designer-3a.coverage.md`. The verifier passed without one. The 2026-12-03 row re-checks plans against new lessons "before code starts", and has nothing for rules that arrive while a phase is running.
- **Mixed tree.** `studio/e2e/staging/` is untracked and belongs to another task. It must stay out of the 3a commit, and nothing is committed yet.

## 6. Lesson candidates

Recurring items come first.

1. **chief + `CLAUDE.md`: one `studio/` tree, one session that changes it** (recurring: shared environment, 4th phase after R1, R5, R6).
   - Before a pipeline starts, the chief checks that no other session is running installs or builds in `studio/`. Work that needs its own install (staging probes) runs in a separate clone outside the project, never in `studio/e2e/.tmp/`.
   - If `pnpm --dir studio` fails with a store or modules path the chief did not expect, stop all agents and report. Do not reinstall.
   - Lives in: `chief.md`, `CLAUDE.md` (needs the user directly), `docs/plans/studio-staging*.md` (planner).
   - Evidence: §5.7.
2. **planner + chief: "red first" never runs in parallel with the code it tests** (recurring: copies of the app and mutation checks, R5, R8, R11).
   - Either the tests come first and the implementer starts after they are red against stubs, or the steps run in parallel and the plan drops "red first". In that case the implementer does a mutation check under A11 after the sync run, for the named tests.
   - Nobody copies `studio/` to show a test can fail. The verifier asks for the implementer's mutation record and does not make its own.
   - Lives in: `planner.md` (step table rule), `chief.md`, `verifier.md`.
   - Evidence: §5.1.
3. **planner: every acceptance criterion names the step that delivers it, and every new i18n key names its owner** (related to the recurring "verifier sees a gap first" family. This time the chief, not the verifier, found the gap).
   - Add a column "Steps" to §5, or a criterion-to-step table. A criterion that needs UI names the designer's step. A hand-off between agents names its file inside the receiver's and the sender's `restrict-paths.sh` prefixes, for example `docs/design/<slug>-handoff.md`.
   - Lives in: `planner.md`. A1's wording in `chief.md` is extended to plan-defined hand-offs.
   - Evidence: §5.4, §5.5 (4th time for a path outside the prefixes: R6, R8, R10, R11).
4. **chief: a lesson adopted while a phase is running applies to that phase's remaining gates.** When `lessons.md` changes mid-run, the chief lists the new rows that touch steps still ahead (here A9, the coverage table) and adds them to the next briefs.
   - Lives in: `chief.md`, next to the 2026-12-03 "re-check plans before code starts" row.
   - Evidence: §5.8 (A9 applied at 12:01; no coverage table when the verifier ran). This is the 2nd time after R4's "plans written before a rule change" item.
5. **planner + tester: every speed budget states its sample size.** For example "p95 over ≥ 60 frames, 3 runs, report n". Any miss with fewer samples is re-measured before a fix is planned. Every budget also lists each phase it covers (input, compute, redraw), and a fix plan exists for each.
   - Lives in: `planner.md`, `tester.md`, `docs/agents/browser-checks.md`.
   - Evidence: §5.2, §5.3. Part of the runtime-assumption family (8th time).
6. **designer (and every agent that claims done): run exactly `pnpm --dir studio typecheck` and `pnpm --dir studio test -- <files>`, and quote the command line and the summary line in the return.**
   - Lives in: `designer.md`, `docs/agents/README.md`.
   - Evidence: §5.6. Seen once.
7. **chief: split big smoke and review runs.** A smoke run with more than about 15 rows, or with speed tables, goes to two testers (functional rows, speed rows). The verifier gets a diff split by area when the phase is over about 40 files.
   - Lives in: `chief.md`.
   - Evidence: §5.8 (tester 186k to 201k, designer 157k to 218k, verifier 228k).

## 7. Recurring

- **Shared environment (4th phase: R1 port 5173, R5 ports and copies, R6 shared MCP browser, now R11 `node_modules` across sessions).** Not adopted for sessions: every rule so far covers agents of one chief. Candidate 1.
- **Copies of the app and mutation checks (R5, R8, R11).** Adopted as A11 at 12:01, probably after the copy. The parallel "red first" step that caused the copy is not covered by any rule. Candidate 2.
- **Path outside an agent's prefixes (R6, R8, R10, R11).** Adopted as A1 at 12:01, after 3a.3 ran. A1 covers briefs, not hand-offs defined in a plan. Candidate 3 extends it. Check in the next phase whether A1 held.
- **Rules arriving while work is in flight (R4, R11).** The 2026-12-03 row covers plans before code. Candidate 4 covers rules that arrive during a run.
- **Runtime or measurement assumptions (8th time).** The probe rule held for P1, P6 and P7. The new forms are a cost placed in the wrong phase (N2) and a sample that was too small (N3). Candidate 5.
- **Verifier sees a gap first (8 times through R9).** It did **not** recur: the speed gate and the smoke caught everything real before the verifier. Partly offset by the missing coverage table (A9).
- **Held:** the run-log rule (it survived a rate-limit cut), the probe-guard test (R6), the split plans, the sync run, the auditor running in parallel with the verifier, and the rule that a denial means stop (the chief did not work around the account rule or the hook block).

**The improver should run.** Candidates 1 and 2 are recurring problems that no rule covers, and candidate 1 needs a `CLAUDE.md` change, which the user applies directly.

## 8. Open follow-ups

- **Commit.** About 52 files on top of `454b6fb`, in themed commits. Keep `studio/e2e/staging/` (another task) out of them.
- **Verifier minors:**
  - Focus is not returned on Esc in the dialog (`design-editor.tsx:483`).
  - Outdated "before DesignStitch widens" comments in 5 components.
  - The misplaced `type Rect` in `grid-canvas.tsx:218`.
- **Auditor info:** line breaks in names add lines to the copied chart text. Decide whether to flatten them in `formatWordChart`.
- **Missing tests:**
  - `toDesignStitch` directly.
  - A name with HTML, and a name with a line break, in the chart.
  - A peyote create at the full size limit.
- **After deploy:** G19 (Copy in real Safari over https, P1). Optional rows on real devices.
- **Coverage table:** write `studio/e2e/designer-3a.coverage.md` (A9) before or with the commit, so Phase 4 starts from a current map.
- **Plan housekeeping:** mark 3a done in the index and move `beadbrush-parity-phase-3a.md` to `docs/plans/archive/` (2026-12-03 row).

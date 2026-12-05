# Retro: bead designer, Phase 2a (designer core)

Date: 2026-12-03. Blameless. "Checked" means I looked at the file, test, commit or log myself. "Notes" means it comes from the chief's brief and I did not verify it. I did not see the agents' briefs or transcripts.

This is the first retro after the Phase 1 lessons were adopted (`docs/agents/lessons.md`, rows dated 2026-12-03). It is the first test of the rule that the tester runs the smoke list before the verifier, and of the near-miss and remount rules.

## 1. Outcome

Four commits on `feat/studio-catalog-foundation`, all at 14:38, not pushed and not deployed (checked):
- `31d47bf`: the `design` table (migration 0002) and the pure beading modules (grid, palette, pattern, layout, sizing, stats, thread).
- `a4d45b5`: the design service (user-scoped, at most 500 designs), the JSON autosave route with a revision check, the bead picker, bead `getMany` and `usage`, and refusing to delete a bead that is in use.
- `6d62feb`: `/designs`, `/designs/new` and the `/designs/:id` editor (canvas grid, tool rail, palette and materials panels, bottom sheets on phones, save queue, conflict banner, offline state, leave guard). Also 44 px touch targets in shared UI, page titles from the locale, and the remaining English strings in `ui/` translated.
- `53d8501`: tests, the D1 probes, the smoke checklist and run log, the seed script, 15 browser probes and 65 PNG files (3.7 MB) in `e2e/evidence/`.

Against the plan (rev 3, `docs/plans/bead-designer-phase-2-designer.md`): verifier loop 2 gave PASS. The plan's status line says "2a is done" (checked). A29 (speed) was met on the real editor with a production build at 4x CPU: handler p95 ≤ 1.9 ms, frame ≤ 8.4 ms, scroll ≤ 8.7 ms, against a 16 ms budget, with 0 full redraws in 28 strokes (checked, smoke log row 24). A30 (sharp beads, exact hits) passed. R17 (browser zoom) passed under emulation only.

Not fully met, carried to 2b as F1 to F6 in plan §4 (checked):
- **F1:** a full mask with a full grid is 73 590 bytes, over the 60 KB save limit. The worst-case test is `it.skip` (`test/designer-save-payload.test.ts:34`).
- **F2:** the Palette button is 34 px wide on touch.
- **F3:** the add-beads dialog list is 8 px wider than a 375 px screen.
- **F4:** `duplicate` skips the bead-ownership check that `save` runs.
- **F5:** most probe scripts hard-code ports.
- **F6:** smoke rows 14a, 21a and 29 have no written result.

Also deferred (notes): an app-wide Origin check, before Shopify work starts. Not tested on a real phone (R11, R12, row 33): `unverified`.

**Still in the branch, not in the F list:** 9 committed probe files contain absolute paths with the local home folder (`/Users/<user>/dev/...`), for example in `e2e/designer-probes/r21-phone.js` and `r14-conflict.js` (checked: `grep -l "/Users/" e2e/designer-probes/*` lists 9 files). The 3.7 MB of PNGs is also committed. The branch is not pushed, so both can still be removed from history before the push.

## 2. Timeline

| # | Step | Who |
|---|---|---|
| 1 | Probes before code: R10 (SVG speed), R7 (leave flow), R11 (touch), D1 behaviour (24 tests in `test/d1-probes.test.ts`) | researcher, designer, tester |
| 2 | Plan rev 2, written from the probes (R10 refuted, so the canvas design was added) | planner |
| 3 | Prototype on mock data (2a.0b), then the canvas renderer and the R10 re-probe on a production build (2a.4a, 2a.4b) | designer, tester |
| 4 | Speed gate 2a.4c: passed | chief |
| 5 | Code and tests | implementer, tester |
| 6 | Security review: risk low; `getMany` seam and 500-design limit fixed | security-auditor, implementer |
| 7 | Copy pass; the user picked "Projekty" over "Wzory" | content-i18n, user |
| 8 | Smoke run 1 (dev :5192, preview :5193), then a blocked rerun (:5173 answered 500), then a rerun on :5174 and preview :4173 | tester, chief |
| 9 | Fix round, then smoke run 2 (recheck on :5174), then round 3 (select height in the dialog) | implementer, tester |
| 10 | Rows 24 and 25 on the production preview | tester |
| 11 | Verifier loop 1: FAIL. Loop 2: PASS | verifier |
| 12 | Plan rev 3; commits | planner, not recorded |

The smoke log sections match steps 8 to 10 (checked). Commit times are all 14:38, so file times do not give the order of earlier steps.

## 3. Metrics

| | |
|---|---|
| Verifier loops | 2 (FAIL, PASS) |
| Verifier findings | Loop 1: 1 major (no recorded results for A29/A30, rows 24 and 25), 4 minor (first-run results not logged; `e2e/.tmp/` not git-ignored while it held session cookies; a probe with a hard-coded port and design id; `probe.enable()` called during render). Loop 2: 5 minor, all moved to 2b |
| Smoke rounds before the verifier | 3. Round 1: 5 failures. Round 2: 4. Round 3: 1 |
| Security findings | Risk low. 2 fixed, 2 deferred (notes) |
| Tests | 338 new test definitions (`it`, `it.each`, `it.skip`) since `a443cb8` (checked; `it.each` rows add more). Largest: `designs` 58, `design-routes` 49, `designer-editor-state` 29, `designer-canvas-view` 25, `d1-probes` 24. Suite: 941 passed, 2 skipped at the smoke recheck (smoke log). New skip: F1 |
| Size | 178 files, about +14 800 lines in 4 commits (checked, commit stats) |
| User corrections | 1 copy choice ("Projekty"). 3 questions never answered: "Część z koralików", the conflict button labels, real-phone testing |
| Unplanned work | The canvas renderer (planned only after the probe refuted SVG); `leave-guard` and `save-queue`; vitest `beforeAll` warm-ups and optimizer `deps`; shared `ui/` touch sizes and translations; `pageTitle` on every route; the scratch-copy ban and moving the seed script into `studio/e2e/` |
| Process incidents | 7 (§5.1, §5.5) |

## 4. What worked

- **Probes before code paid off twice.** R10 showed the SVG renderer took 90 to 104 ms per stroke before any editor wiring existed. The canvas rewrite happened in a prototype, behind the same `GridCanvas` props, and gate 2a.4c stopped wiring until the numbers passed. R7 found the double `proceed()` in the prototype. The D1 probes (100 parameters, 100 KB statements, `RETURNING` on 0 rows) fed the `getMany` chunking design. This is the first phase where the probe rule was applied in full, and no verifier finding came from runtime behaviour.
- **The new smoke rule held.** The tester ran the smoke list three times before the verifier. 10 UI failures were caught there, not by the verifier. In Phase 1, 3 of 6 verifier FAILs were UI bugs. Here the verifier found no UI bug, only missing records.
- **The near-miss and remount rules worked.** Remount rows 13a, 14a, 14b, 15a, 18a, 21a, 22a are in the checklist. The tester's own near-miss row (29b, `?probe=a`) caught the sidebar keyed on `pathname`, before the verifier. Row 25 has a near-miss click for exact hits.
- **Measured numbers, with caveats written down.** Row 24 gives p95 and max per viewport, compares with the prototype, and says what it did not cover (save requests not logged during strokes). Row 25 records discarded evidence and why (`page.screenshot()` resets the CDP override).
- **The security review found design-level issues early** (the `getMany` seam, the 500-design limit), and none reached a verifier loop.
- **Follow-ups have owners.** Plan §4 lists F1 to F6 with files and owner agents.

## 5. What caused rework

1. **Agents shared one dev environment with no rules for it** (incidents 1 to 5).
   - The designer made a scratch copy of the app outside its paths, with the login check removed, linked to the real `node_modules`. The user's :5173 dev server's Vite cache broke and answered 500. Later :5173 broke again and blocked a tester rerun (smoke log: "Dev server on :5173 ... answers 500"). The chief started :5174.
   - A tester rsync overwrote another agent's scratch copy. Runs in the scratch copy tried to reinstall pnpm packages.
   - The implementer logged into the tester's shared Playwright browser. Cookies are shared across localhost ports, so the tester's session ended.
   - Root cause: a missing rule. Nothing says which port, server, browser context or folder each agent owns, or that the user's :5173 is off limits. The team ran parallel browser work for the first time in this phase.
2. **The smoke probe measured the wrong thing, and a CSS rule was assumed** (round 3).
   - The first touch probe measured elements' boxes, not where a finger lands, so round 1 and 2 reports listed some false failures and missed the real hit area (for example, card hit 324x99 while the link box is 273x19). The round 2 probe was rebuilt with `elementFromPoint` on a 2 px grid and real CDP taps (checked, smoke log).
   - The fix `pointer-coarse:h-11` lost to `data-[size=default]:h-8` in `ui/select.tsx`, because a class plus an attribute is more specific. It was fixed once with `min-h` in `ui/select.tsx`.
   - Root cause: a wrong assumption about Tailwind variant specificity, and a probe that did not test the acceptance wording ("taps ≥ 44 px" means the hit area). The fix was also applied at the call site first rather than in the shared component.
3. **Results were not written down when they were measured** (verifier loop 1, the major finding, and F6).
   - Rows 24 and 25 had numbers in the first run, but the run log had none, so the verifier could not check A29 and A30. The fix was a rerun on the preview build. Rows 14a, 21a and 29 still have no written result.
   - Root cause: the brief and `tester.md` say "run the smoke list", not "write pass/fail and numbers per row into the run log before returning". The chief accepted the tester's summary instead of the log.
4. **Autosave and navigation bugs in React lifecycle** (R7, smoke round 1 StrictMode remount, round 2 query-only navigation).
   - Autosave went silent after a StrictMode remount. The mobile sidebar stayed open after a link tap, and then after a query-only change, because the effect keyed on `pathname`.
   - Root cause: lifecycle behaviour assumed in the first version. The rules caught both before the verifier, so the cost was smoke rounds, not verifier loops. This is the same cause as Phase 1 §5.2, now caught one stage earlier.
5. **Private data in tool output and in the repo** (incidents 6 and 7, verifier loop 1 minor).
   - The login helper echoed throwaway session cookies into tool output, more than once (the smoke log says so).
   - `e2e/.tmp/`, which holds cookie jars, was not git-ignored until the verifier noted it. It is now (checked, `.gitignore:7`).
   - Probes were committed with absolute paths that contain the local username. 9 files still have them (checked). 3.7 MB of PNG evidence was committed.
   - Root cause: missing rule. The secrets rule covers `.dev.vars` and `.env*`, not session cookies, usernames or evidence size.
6. **The full suite timed out after the UI libraries were added.**
   - The cold load of lucide, radix and Base UI used the 5 s test budget. Fixed with `beforeAll` warm-ups and vitest optimizer `deps`.
   - Root cause: an untested assumption that new UI imports have no test-time cost. Seen once.
7. **English left in shared `ui/` components and page titles; numbers without thousands separators** (round 1 and 2).
   - `ui/` shadcn components carried English screen-reader strings that no locale key covered. Per-colour counts used raw `count` in two places after the first fix covered only one.
   - Root cause: the copy pass and `locales.test.ts` cover locale keys, not literals in components. The number fix was made at one call site, not every place the same value is shown.

## 6. Lesson candidates (ranked)

1. **Each agent owns its own server, port and browser context. Nobody touches the user's :5173, and nobody makes scratch copies of the app.** *New, 5 incidents in one phase.*
   - `chief.md`: "Before parallel browser work, assign each agent a port and a Playwright context (or storage state file) in its brief. The user's dev server on :5173 is never used, restarted or written to by an agent. Start agent servers with `preview_start` on a free port."
   - `designer.md`, `tester.md`, `implementer.md`: "Never copy the app outside `studio/` and never link to its `node_modules`. Never log into another agent's browser context."
   - Evidence: §5.1, incidents 1 to 5; the blocked rerun in the smoke log.
2. **The run log is the deliverable. Every smoke row, number and probe result is written into `e2e/<phase>.smoke.md` before the tester returns. The chief checks the log, not the summary, before briefing the verifier.** *Repeat in a new form* (Phase 1 §5.1: the verifier was the first to run a check; here the verifier was the first to ask for the record).
   - `tester.md`: "Return only after each row asked for has pass or fail, viewport and evidence in the run log. A row you did not run says 'not run' and why."
   - `chief.md`: "Before the verifier, grep the run log for every row in the brief. A row without a result goes back to the tester."
   - Evidence: §5.3, the verifier loop 1 major finding, F6.
3. **Nothing private goes into tool output or the repo: no session cookies, no absolute paths, no large binary evidence.** *New, 3 incidents.*
   - `tester.md`, `implementer.md`: "Probe and seed scripts use paths relative to the repo and a SET ME block for `BASE` and ids that throws when unset. Login helpers never print cookies or tokens. Evidence images stay in a git-ignored folder; the run log names them."
   - `verifier.md`: "Before PASS, run `git grep -n '/Users/'` and check the size of binary files in the diff."
   - Immediate action for the chief, before any push: remove the absolute paths from the 9 probe files and decide whether `e2e/evidence/` stays in history (needs the user's yes, since it rewrites unpushed commits).
   - Evidence: §5.5, incidents 6 and 7, the `.tmp` minor in loop 1, F5.
4. **Touch-target checks measure the real hit area, and a size fix goes in the shared component.** *New.*
   - `tester.md`: "Measure touch targets with `elementFromPoint` over the hit box and a real touch tap near its far corner, not with `getBoundingClientRect` of an inner element."
   - `designer.md`: "A size override on a shadcn component must beat its `data-[size=…]` variants. Fix it once in `app/components/ui/` with `min-h`/`min-w`, and probe it on a coarse pointer."
   - Evidence: §5.2, round 3, F2.
5. **Every location-based effect gets a near-miss row for query-only and hash-only changes.** *Extends an adopted rule* (near-miss tests, 2026-12-03).
   - `tester.md`: "For any effect that runs on navigation, test a change of only the query string and a Back/Forward move. Key on `location.key`, not `pathname`."
   - Evidence: §5.4, round 2 near miss in row 29b. The adopted rule worked here because the tester applied it on its own; writing it down makes it repeatable.
6. **A copy pass also covers literals in `app/components/ui/` and `<title>`, and a formatting fix is applied to every place the value is shown.** *New.*
   - `content-i18n.md`: "grep `app/components/ui/` for English literals (sr-only text, aria labels) and check every route's title."
   - `implementer.md`: "When fixing how a value is shown, grep for every place that shows it."
   - Evidence: §5.7, rounds 1 and 2.
7. **Record performance numbers in the run log as they are measured, with the build, viewport and CPU slowdown.** Part of candidate 2; listed so the planner adds a "numbers go here" block to any plan with a speed criterion. Owner: `planner.md`. Evidence: rows 24 and 25.

Seen once, not proposed: test-time cost of new UI libraries (§5.6); `probe.enable()` called during render; unanswered user questions carried over three steps (the chief should list them in the final report).

## 7. Recurring (compared with R1 to R4 and `docs/agents/lessons.md`)

- **Runtime behaviour assumed: 5th phase, but now caught early.** The probe rule ran in full before code (R10, R7, D1), and no verifier finding came from it. What slipped were lifecycle and CSS details in later fixes (StrictMode remount, `pathname` key, Tailwind specificity), and the smoke rounds caught them. The adopted rule is working; its examples could add "CSS specificity of a variant override".
- **The verifier sees something first: 4th time, now in a new form** (R1 §5.4, R3 §5.1, R4 §5.1, now §5.3). The adopted rule moved the *run* to the tester, and it held. The verifier was still the first to find that results were missing. Candidate 2 closes this. Under `chief.md`, it goes to the improver.
- **Near-miss and remount tests: held.** Adopted after R4, applied by the tester without a prompt, and caught 2 bugs before the verifier.
- **Fixed, did not recur:** sync point for parallel steps; plans re-checked against new rules (rev 2 has `unverified` markers and cites Phase 1 retro §5.6); DB-enforced uniqueness (no finding); schemas trusting the client (no finding, though F4 is close: a server path that skips the ownership check).
- **New, seen in this phase:** shared dev environment (5 incidents); private data in output and repo (3 incidents); touch-target measurement; i18n literals in `ui/`.

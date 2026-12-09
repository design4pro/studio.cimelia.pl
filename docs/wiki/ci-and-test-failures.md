# Recurring problem: CI limits and test failures that hide

- On 2026-12-06 CI run 47702109215 on PR #56 was cancelled at the `check` job's 15-minute limit; recent `develop` runs had taken 11 to 13.6 minutes. The cancel hid a real e2e race in `e2e/tests/print.spec.ts` (a single read after a URL change). Both fixed in `design4pro/studio.cimelia.pl@8b542d8`. On 2026-12-07 the green run took 13.5 minutes.
- On 2026-12-06 builder #48 saw one failing test on a first `pnpm test` run (code at `a7ef613`); four reruns passed and the test name was lost to a truncated output. Unexplained.
- On 2026-12-06 an integrator committed a truncated `app/routes.ts` conflict resolution, then amended it before pushing (`fd0bb26`).
- On 2026-12-07, during the [Phase 3b build](2026-12-07-phase-3b-build.md) (head `8aaf86a`), machine load from another project caused unit and E2E timeouts, including dev-server start timeouts; the failing files passed alone or on a quieter machine. The final tree passed `pnpm test` (3633, 2 skipped) and `pnpm test:e2e` (95).
- On 2026-12-08, during the [Phase 6b build](2026-12-08-phase-6b-build.md) (final tip `design4pro/studio.cimelia.pl@183e00a`), builder #84 saw one `pnpm test` exit 1 on its branch at `9a95fdf`; the output was truncated, so no test name. Later full runs passed. Unexplained.
- The same day builder #88 (at `db4f178`) had two 5000 ms timeouts at a load of about 10, in `entry-app-env.test.ts` and `cross-origin-writes.test.ts`; both took under 0.5 s alone and later runs passed. That load caused them was an inference.
- On 2026-12-08 CI run 48149475508 ([CI e2e shards](2026-12-08-ci-e2e-shards.md), as reported) failed on a race in `e2e/tests/design-export.spec.ts`: a click before the server-rendered 0x0 canvas had a size. Sharding exposed it; fixed in `design4pro/studio.cimelia.pl@abbf703`. Open then: other specs may measure and then click the same way (for example `middleOfGrid` in `reference-image.spec.ts`), not checked.
- On 2026-12-09, during [issue 151](2026-12-09-ruler-centre-guides.md) (`9856558`, merged as `3817ccf`), a machine load average of 200-270 from other sessions made the builder's full `pnpm test` take 30 min and fail 8 test files and 110 e2e tests on timeouts (as relayed); CI was the first clean full run.
- On 2026-12-09 (PR #129 era, as relayed) the CI `check` job once failed in 1 s with no log and passed on re-run: a runner glitch. See [Design size cap](2026-12-09-design-size-cap.md).

## Plan 3c build (2026-12-09, `25c907e`)

On 2026-12-09 machine load of 150-290 (Spotlight indexing of worktrees) made builders skip full suites and e2e; `editor-ruler-grid.spec.ts` (phone) failed on develop alone, fixed in `648e93f`; an e2e run under load found a missing memo dependency (`25c907e`). See [Plan 3c](2026-12-09-plan-3c-multi-drop.md).

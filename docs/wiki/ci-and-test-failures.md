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
- On 2026-12-09 ([Bead 3D build](2026-12-09-bead-3d-build.md), `eb71f90`, as relayed): on a throwaway CI PR `gh pr checks` returned nothing until checks registered and the first wait loop exited early; the first probe PR (#188) went red on lint from the probe spec, not the probe. A bundle-budget check with text markers only missed 3D code that carried no marker until the spec reviewer found it.
- On 2026-12-09 (PR #161, merged as `design4pro/studio.cimelia.pl@e02ea93`, as relayed) CI e2e shard 4 was cancelled at its 12-minute limit after about 10 minutes of runner setup and passed on rerun in 4m4s; locally, full e2e was never clean at load average 150-180 (sign-up timeouts, 120 s `webServer` start-up). See [Palette row preview popover](2026-12-09-palette-row-preview-popover.md).

- On 2026-12-09 ([loom Warps build](2026-12-10-loom-warps-cone-build.md), PR #187, merged as `design4pro/studio.cimelia.pl@924ff5d`) `e2e (4)` was cancelled at the 12-minute limit and passed on re-run. PR #167, which raises the limit, was still open on 2026-12-10.
- On 2026-12-10 it was recorded that release run 48403928216 (`2686bfe`) had failed in one e2e shard on `playwright install --with-deps` (apt font packages); it looked transient. See [Unblocking the release](2026-12-10-release-unblock.md#recurring-problem-playwright-system-packages-fail-to-install).

## Design 3D view build (2026-12-10, `3f5dcc2`)

On 2026-12-10, during the [Design 3D view](2026-12-10-design-3d-view.md) build, load from other projects' test runs (`money-tracker.online` worktrees; up to several hundred) made local e2e unusable: one full run at load about 186 passed only 95 tests in 20.3 minutes, a later one failed 116 and passed 114, with 108 timeouts. The user let CI be the e2e gate for PR #221 only; CI passed. Separately, some Worn tests hit the 30 s timeout under software GL in parallel runs and passed alone in about 7 s; they got a longer timeout in `4874f8f`.

## Signup limits build (2026-12-11, `5f372b7`)

On 2026-12-11, during the [signup limits build](2026-12-11-signup-limits.md), load of 40-220 on a 16-core machine caused unit and e2e timeouts, and CI was the first full e2e run. One `pnpm test` run took the load from 5 at 14:08 UTC to 155 at 14:12 UTC, so the repo's own suite can overload the machine without other projects. Evidence and a proposed worker limit are in [the retro](../retro/2026-12-11-signup-limits.md).

## Plan 3c build (2026-12-09, `25c907e`)

On 2026-12-09 machine load of 150-290 (Spotlight indexing of worktrees) made builders skip full suites and e2e; `editor-ruler-grid.spec.ts` (phone) failed on develop alone, fixed in `648e93f`; an e2e run under load found a missing memo dependency (`25c907e`). See [Plan 3c](2026-12-09-plan-3c-multi-drop.md).

## Agent change gate build (2026-12-11, `41ab63c`)

On 2026-12-11, during the [agent change gate build](2026-12-11-agent-change-gate.md), one local `pnpm test` run saw the load go from 22 to 225, and 5 test files failed on timeouts; e2e was not run then. A later run at normal load passed, as did CI on PR #237. The worker limit offered after the signup limits build was not in `vitest.config.ts`. See [the retro](../retro/2026-12-11-agent-change-gate.md).

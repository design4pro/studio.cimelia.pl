# Recurring problem: CI limits and test failures that hide

- On 2026-12-06 CI run 47702109215 on PR #56 was cancelled at the `check` job's 15-minute limit; recent `develop` runs had taken 11 to 13.6 minutes. The cancel hid a real e2e race in `e2e/tests/print.spec.ts` (a single read after a URL change). Both fixed in `design4pro/studio.cimelia.pl@8b542d8`. On 2026-12-07 the green run took 13.5 minutes.
- On 2026-12-06 builder #48 saw one failing test on a first `pnpm test` run (code at `a7ef613`); four reruns passed and the test name was lost to a truncated output. Unexplained.
- On 2026-12-06 an integrator committed a truncated `app/routes.ts` conflict resolution, then amended it before pushing (`fd0bb26`).
- On 2026-12-07, during the [Phase 3b build](2026-12-07-phase-3b-build.md) (head `8aaf86a`), machine load from another project caused unit and E2E timeouts, including dev-server start timeouts; the failing files passed alone or on a quieter machine. The final tree passed `pnpm test` (3633, 2 skipped) and `pnpm test:e2e` (95).

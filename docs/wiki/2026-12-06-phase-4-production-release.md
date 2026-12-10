# Phase 4 in production, and the squash-merge lesson

On 2026-12-06 (code at `design4pro/studio.cimelia.pl@d19d74e`, `main`) Phase 4 (Bead Mode, Deduction, shopping list, read-only MCP design tools) went live on production. Build history: [Phase 4 build](2026-12-06-phase-4-build.md). Deploy record: `docs/deploy/2026-12-06-phase-4-production.md`.

## What shipped

- On 2026-12-06 the user merged release PR #53 (`develop` into `main`) as merge commit `d19d74e`. The Worker is version `d10f8b8e-587c-4e5b-a6a7-0e62183068a9`; the rollback target is `96b2fc38-f5dd-4c59-97de-168ec29f4fa4`.
- On 2026-12-06 migration 0003 was applied to production D1 by the deploy run.
- On 2026-12-06 Matt's user closed issues #26-#37 after the deploy, with a comment naming the release (closing keywords do not fire on PRs into `develop`).

## Recurring problem: squash-merging a release PR

- On 2026-12-06 the user squash-merged release PR #50 (commit `1e4330b`). The production deploy's staged gate (`.github/scripts/staged-gate.mjs@d19d74e`, `stagedGateProblems`) requires a merge commit with exactly 2 parents, `HEAD^2` on `develop`, the same tree as `HEAD^2`, and a successful staging deploy of `HEAD^2`. A squash commit has 1 parent, so `deploy-production` stopped at the `staged gate` step before any write (run `47694883156`). The Worker stayed on `96b2fc38`.
- On 2026-12-06 the fix needed no file change: the workflow had already opened release PR #53, and the user merged it with "Create a merge commit". Main's tree already equalled `develop`'s, and the deploy ran.
- Rule for Matt, from 2026-12-06: when asking the user to merge a release PR, say "Create a merge commit" every time, never squash.
- Open, not asked (needs the user's yes): a repo setting or ruleset that allows only merge commits on `main`, so a squash cannot happen.
- Update 2026-12-10: it happened again with release PR #189 (`7add88a`). See [Unblocking the release](2026-12-10-release-unblock.md).
- Update 2026-12-10: it happened again with release PR #189 (squashed or rebased, `7add88a`), and the ruleset was proposed again, not done. See [Release PR 197](2026-12-10-release-197-production.md).

## GitGuardian incident 42623819

- On 2026-12-06 GitGuardian flagged a throwaway test password in old commit `876d7e5` (`test/cross-origin-writes.test.ts`), and the incident blocked #50's checks. The user dismissed it as a false positive.
- Lesson: test passwords use non-random literals, which has been the code style since the fix. Earlier note: [Phase 4 build](2026-12-06-phase-4-build.md), update section.

## Still open after the release (2026-12-06)

- The user's iPad Safari smoke run W1-W7 (`e2e/bead-mode.smoke.md`).
- The follow-ups on the [Phase 4 build](2026-12-06-phase-4-build.md) page: UI polish ticket, `jsonAction` in `design-save.ts`, move the deduction, undo and shopping routes out of the app layout, an e2e for skipped colours, the keyed-fetcher audit, split `designService`, optional `develop` protection requiring `check` ([rules page](2026-12-06-auto-push-and-merge-rules.md)), Phase 5.

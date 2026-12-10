# Release PR 197 in production, after two failed release runs

On 2026-12-10 release PR #197 went live on production (merge `design4pro/studio.cimelia.pl@1eb5a05`, run 48508008422, Worker version `082f69d1-5aab-483a-a73c-d7a4a8d75ad1`). It carried releases #159, #189 and #197, and migrations 0007 and 0008 were applied. Checks, what was not verified (signed-in flows) and the rollback command: [deploy record](../deploy/2026-12-10-multi-drop-warps-bead-3d-production.md).

## Recurring problem: release PR merged without a merge commit

- On 2026-12-10 it was recorded that run 48494419946 (`7add88a`, release PR #189) had failed because #189 was squashed or rebased into `main`; the staged gate needs a merge commit with 2 parents. Earlier case and the "Create a merge commit" rule: [Phase 4 production release](2026-12-06-phase-4-production-release.md#recurring-problem-squash-merging-a-release-pr).
- On 2026-12-10 the repo allowed squash and rebase merges. The releaser proposed limiting `main` to merge commits in its ruleset; on that date it was not done and needed the user.

## Recurring problem: Playwright system packages fail to install

- On 2026-12-10 it was recorded that run 48403928216 (`2686bfe`, release PR #159) had failed in one e2e shard because `playwright install --with-deps` could not install apt font packages. It looked transient. Other CI failures: [CI and test failures](ci-and-test-failures.md).

## The release PR head moved during the wait

- On 2026-12-10 a release PR's head moved while it waited for the user's merge, so the preflight had to be redone, and the first watcher timed out after 45 minutes. Watcher background: [Automatic follow-up after a release merge](2026-12-09-auto-release-followup.md).

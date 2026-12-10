# Unblocking the release: PR 197 in production, after two failed release runs (2026-12-10)

On 2026-12-10 release PR #197 went live on production (merge `design4pro/studio.cimelia.pl@1eb5a05`, run 48508008422, Worker version `082f69d1-5aab-483a-a73c-d7a4a8d75ad1`). It carried releases #159, #189 and #197, and migrations 0007 and 0008 were applied. Checks, what was not verified and the rollback command: [deploy record](../deploy/2026-12-10-multi-drop-warps-bead-3d-production.md). Retro: [release unblock](../retro/2026-12-10-release-unblock.md).

## What happened (2026-12-10)

- Release #159 (`2686bfe`) never deployed: the e2e browser install failed (run 48403928216, below).
- The next release PR, #189, landed on `main` as the single-parent commit `7add88a`. The production staged gate refused it: "HEAD must be a merge commit with exactly 2 parents, has 1" (run 48494419946).
- `main` and `develop` then diverged, and release PR #197 conflicted in `.claude/agents/matt.md`.
- PR #199 merged `main` back into `develop` with a merge commit (`9f98618`), tree unchanged.
- The user merged #197 with a merge commit (`1eb5a05`), and it deployed.

## Recurring problem: release PR merged without a merge commit

- A release merge uses "Create a merge commit" (`--merge`). Earlier case and the rule: [Phase 4 production release](2026-12-06-phase-4-production-release.md#recurring-problem-squash-merging-a-release-pr).
- Recovery on 2026-12-10 (`9f98618`): merge `main` back into `develop` through a PR, with a merge commit and no file change; wait for the staging deploy of the new head; then release. On 2026-12-06 no such PR was needed.
- On 2026-12-10 the repo allowed squash and rebase merges. The releaser proposed limiting `main` to merge commits in its ruleset; on that date it was not done and needed the user.

## Recurring problem: Playwright system packages fail to install

- On 2026-12-10 it was recorded that run 48403928216 (`2686bfe`, release PR #159) had failed in one e2e shard because `playwright install --with-deps` could not install apt font packages. It looked transient. Other CI failures: [CI and test failures](ci-and-test-failures.md).

## Rules and cautions

- Before handing the user the merge command, check open PRs into `develop` for auto-merge. On 2026-12-10 the release PR head moved while it waited for the user's merge, and the preflight went stale twice: #200 merged by auto-merge before the user's command ran, and later #214 and #167 merged.
- The user's first attempt on 2026-12-10 was refused by branch policy because checks were still running.
- `watch-release.sh` waits 45 minutes for the merge. On 2026-12-10 (`04ea4e2`) it timed out before the user merged at 08:47:35Z; the next preflight request found #197 already merged and deployed. Watcher background: [Automatic follow-up after a release merge](2026-12-09-auto-release-followup.md).

## Spec #170

On 2026-12-10 another session closed spec #170 and ticket #184 at the user's request, with the real-tablet box unticked.

## Open (2026-12-10)

- Signed-in flows are not verified on production (deploy record, rows 6a-6e).
- The deploy record found no open issue tracking the real-tablet check of the Bead 3D view.

# Unblocking the release after a second squash (2026-12-10)

State: production runs `design4pro/studio.cimelia.pl@1eb5a05` (version `082f69d1`) since 2026-12-10. Deploy record: `docs/deploy/2026-12-10-bead-3d-and-drop-count-production.md`. Retro: [release unblock](../retro/2026-12-10-release-unblock.md).

## What happened (2026-12-10)

- The release #159 (`2686bfe`) never deployed: the e2e browser install failed (run `48403928216`).
- The next release PR, #189, landed on `main` as a squash, single-parent commit `7add88a`. The production staged gate refused it: "HEAD must be a merge commit with exactly 2 parents, has 1" (run `48494419946`).
- `main` and `develop` then diverged, and release PR #197 conflicted in `.claude/agents/matt.md`.
- PR #199 merged `main` back into `develop` with a merge commit (`9f98618`), tree unchanged.
- The user merged #197 with a merge commit (`1eb5a05`); it deployed (run `48508008422`).

## How to recover from a squashed release

On 2026-12-10 (`9f98618`): merge `main` back into `develop` through a PR, with a merge commit and no file change; wait for the staging deploy of the new head; then release. On [2026-12-06](2026-12-06-phase-4-production-release.md#recurring-problem-squash-merging-a-release-pr) no such PR was needed.

## Rules and cautions

- A release merge uses "Create a merge commit" (`--merge`). On 2026-12-10 squash and rebase were still enabled in the repo.
- Before handing the user the merge command, check open PRs into `develop` for auto-merge. On 2026-12-10 the preflight went stale twice: #200 merged by auto-merge before the user's command ran, and later #214 and #167 merged.
- The user's first attempt on 2026-12-10 was refused by branch policy because checks were still running.
- `watch-release.sh` waits 45 minutes for the merge. On 2026-12-10 (`04ea4e2`) it timed out before the user merged at 08:47:35Z; the next preflight request found #197 already merged and deployed.

## Spec #170

On 2026-12-10 another session closed spec #170 and ticket #184 at the user's request, with the real-tablet box unticked.

## Open (2026-12-10)

- Signed-in flows are not verified on production (deploy record, rows 6a-6e).
- The deploy record found no open issue tracking the real-tablet check of the Bead 3D view.

# Automatic follow-up after a release merge (2026-12-09)

## What the user said

On 2026-12-09, after the Design size cap release ([page](2026-12-09-design-size-cap.md)), the user was annoyed that Matt waited for "Deploy finished" to be said to it, and asked for automatic monitoring and follow-up after a release merge. See [user preferences](user-preferences.md#automatic-follow-up-after-a-release-merge-2026-12-09).

## What was built

PR #131 (branch `chore/auto-release-followup`, tip `design4pro/studio.cimelia.pl@dfe6c6f`, as of 2026-12-09):

- `.claude/scripts/watch-release.sh`, a read-only watcher bounded at 45 minutes. It polls `gh` every 30 s inside the script, because `gh event listen` returns 403 for the account ([tooling friction](agent-tooling-friction.md)).
- rules in `.claude/agents/matt.md` and `.claude/agents/releaser.md`.

The warden review found two problems, both fixed: unsanitised `gh` values in the one-line output, and a version not tied to the merge commit.

Not yet exercised by a real background run as of 2026-12-09.

Update 2026-12-10 (`04ea4e2`): a real run timed out in phase `merge` after 45 minutes, before the user merged. See [Unblocking the release](2026-12-10-release-unblock.md).

## Wait points still open (2026-12-09)

- the develop-flow merge on green: no signal when CI turns green; Auto-fix wakes only on failures; auto-merge only when the user asks;
- list-L PRs, merged by the user;
- the staging deploy after Matt's own merge into `develop`.

## Suggested, not applied

Add `.claude/scripts/**` to `.github/list-l.txt` and wire `test-watch-release.sh` into `ci.yml`. Both are under `.github/`, so the user merges them.

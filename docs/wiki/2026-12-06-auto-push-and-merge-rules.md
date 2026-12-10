# Decision: auto push, PR and develop merge; what still needs a yes

On 2026-12-06 (code at `design4pro/studio.cimelia.pl@18b9c4b`) the user answered "option 1, option 2" to Matt's two offers. Merged as PR #40 (`ce88892`).

## Matt does without asking

- On 2026-12-06 Matt pushes a finished branch with green local checks, opens its PR into `develop`, turns on Auto-fix, and merges on green without asking.
- The staging deploy and staging migrations that the merge into `develop` triggers run with it.
- On 2026-12-06 the user said yes to turning on the repo setting "Allow auto-merge"; it was done with `gh api`.
- On 2026-12-10 (`173607f`) the user added that Matt turns on auto-merge himself, or watches CI with a background script where it cannot be used: [auto-merge preference](2026-12-10-auto-merge-preference.md).

## Still needs the user's yes, every time

- Merges into `main` (the merge of the release PR is the production yes).
- Production deploy and production migrations.
- A manual staging migration.
- Secrets, Cloudflare changes.
- Force-pushes, and direct pushes to `develop` or `main`.
- Deleting data.

## Recurring problem: the list L exception is missing from the merge rules

- On 2026-12-07 (code at `design4pro/studio.cimelia.pl@bca8c11`) `.github/list-l.txt` said the user always merges a PR into `develop` that touches its paths (`migrations/**`, `vitest.config.ts`, `.github/**`, `package.json` and others), and agents never do.
- On 2026-12-07, at the same commit, `CLAUDE.md` and `.claude/agents/matt.md` said merge on green and did not mention it. The wrapper the file names, `.claude/scripts/merge-into-develop.sh`, was absent from `origin/develop`.
- On 2026-12-07 another session warned Matt before the Phase 3b PR; Matt checked and left the merge of [PR #71](2026-12-07-phase-3b-build.md) to the user.
- This qualifies the 2026-12-06 claim above that Matt merges on green without asking. Fix offered in the [Phase 3b retro](../retro/2026-12-07-phase-3b-photo-pattern.md), not applied when this was written.
- On 2026-12-07 PR #71 was merged into `develop` (`design4pro/studio.cimelia.pl@8c1b897`).
- On 2026-12-08 `design4pro/studio.cimelia.pl@910fcdd` wrote the exception into `CLAUDE.md` and `matt.md`, which supersedes the 2026-12-07 claim that they did not mention it. At `183e00a` the wrapper script was still absent, and PR #95 (a migration) was left for the user to merge.

## Open option

- On 2026-12-06 `develop` has no branch protection, so GitHub auto-merge does not wait for checks when none are pending. Adding a required `check` rule is an open option and needs the user's yes. Not decided.
- Superseded: on 2026-12-10 (`design4pro/studio.cimelia.pl@173607f`) a ruleset on `develop` required a PR and the `check` status. When it was added is not recorded here.
- Superseded on 2026-12-10: a ruleset on `develop` required the `check` status, so auto-merge waited for it ([evidence](2026-12-10-auto-merge-preference.md#state-when-this-was-written)).

## Waiting for CI (2026-12-10)

- On 2026-12-10 the user asked Matt to merge without being asked, by auto-merge or a CI watcher: [user preference](user-preferences.md#merge-without-being-asked-auto-merge-or-a-ci-watcher-2026-12-10).
- On 2026-12-09, for PR #169 (a migration, `design4pro/studio.cimelia.pl@3257062`), Matt's hand-typed List L check left out `migrations/**` and reported no List L path. The PR was merged from the user's account, not by that session. The wrapper script `.claude/scripts/merge-into-develop.sh` was still absent at `173607f`. See the [retro](../retro/2026-12-10-loom-warps-cone.md).

Related: [user preferences](user-preferences.md), [Phase 4 build](2026-12-06-phase-4-build.md).

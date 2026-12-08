# Retro: CI e2e shards, 2026-12-08

Scope: session `fae48e63`, branch `chore/ci-e2e-shards` (`58273e6`..`5e4a461`). Sources: the diff, the reports of the two builders and two reviewers, and the tool results in the logs.

## What happened

A small clear change: a builder, standards and spec reviews, a fix builder, then [PR 121](https://github.com/design4pro/studio.cimelia.pl/pull/121) into `develop`, open for the user to merge (list L) and not released. Subagent tokens as relayed: builder 149k, standards 88k, spec 96k, fix builder 123k. Shard times were not read for this retro.

## Candidates, most severe first

### 1. The required check rests on an unproven claim
Category: automated check.
Evidence: `check` reads `needs.e2e.result`, and `.github/workflows/ci.yml` at `5e4a461` says that one failed shard failing it is `unverified`. The standards reviewer flagged the missing source. The spec reviewer stated the behaviour as fact with no source. The fix builder found the docs list the values only. The develop ruleset and the deploy both wait for `check`.
Proposed change: one run with a shard made to fail, on a draft PR that is closed without merging (the user's yes first). If `check` fails, replace the "unverified" sentences in `ci.yml` with: "One failed shard fails the whole job for `check`: run <run id>."

### 2. A refused call was left out of a report
Category: safety rule.
Evidence: "gave no verdict" refusals from `rtk` rewrites in the logs: lead 4, fix builder 1, this retrospector 2 (each reissued once with the quoted input). The fix builder's report does not name its refusal. Prefixing `git` with `rtk` does not avoid them: this retrospector's two came from `cat` and `grep` rewrites. A search of `CLAUDE.md`, `CODING_STANDARDS.md`, `.claude/agents/` and `docs/agents/` found no exception written.
Proposed change, as in earlier retros, `CLAUDE.md`, after "When a tool call is denied, stop and report what was denied and why you needed it." (the user's own edit): "A "gave no verdict" refusal that says a hook changed the input, or that another call in the response was changed, is the one exception: issue that input once and name it in your report; a second refusal is a denial."

### 3. The time limit and the after-times are still open
Category: follow-up.
Evidence: the spec review: the task asked for before and after job times and a limit to match; 15 minutes and the floor `toBeGreaterThanOrEqual(15)` were set before any shard ran. The app wakes a session on a CI failure and not on success.
Proposed change: once the PR 121 run finishes, add to the PR body "After: e2e shards took <min> to <max> minutes (run <run id>).", and move the limit and its test floor in one commit if the slowest shard calls for it.

### 4. A fix on `develop` had not reached the session
Category: navigation.
Evidence: `docs/agents/issue-tracker.md` has said since `19641db` that `gh event listen` answers 403. PR 118 merged that line about two minutes before this session's first `gh event listen`. The session's checkout was at `9434026`, which lacks it, and a `gh` hint proposed the command.
Proposed change: none new; this is the [stale base](../wiki/stale-worktree-base.md) problem.

## Smaller notes

- The first builder's Context7 call answered "Monthly quota exceeded".
- This retrospector had one command refused by the worktree guard (`git -C .` after a search, to reread the `check` job in `ci.yml` and look for a reissue rule). It was not retried; nothing above depends on it.

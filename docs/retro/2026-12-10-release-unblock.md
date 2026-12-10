# Retro: unblocking the release (2026-12-10)

Scope: the release part of the session only. Sources: the session transcript, the deploy record `docs/deploy/2026-12-10-multi-drop-warps-bead-3d-production.md`, `deploy.yml`, `staged-gate.mjs`, `release-pr-body.mjs`, `watch-release.sh`, `matt.md`, `releaser.md`. Wiki: `docs/wiki/2026-12-10-release-unblock.md`.

## What happened

A status check of spec #170 found production stuck: release #159 never deployed (e2e browser install failed, run 48403928216) and release #189 was squashed (`7add88a`), so the staged gate refused it (run 48494419946) and release PR #197 conflicted. PR #199 merged `main` back into `develop`. After two stale preflights and a watcher timeout, the user merged #197 (`1eb5a05`) and it deployed (run 48508008422).

Agent runs: integrator 43k tokens, releaser preflight (resumed 3 times) 99k, releaser record 78k.

## Candidates, most severe first

### 1. `main` accepts a squash

- Category: automated check (guardrail).
- Evidence: run 48494419946, "HEAD must be a merge commit with exactly 2 parents, has 1"; the same failure on 2026-12-06 (#50, run 47694883156), where the wiki left the setting as "open, not asked". The staged gate (`.github/scripts/staged-gate.mjs:37-40`) only catches it after the merge.
- Proposed change (a GitHub setting, run by the user): "Add a ruleset on `main` that requires a pull request and sets the allowed merge methods to Merge only." Leave the repo-wide squash setting as it is. Not checked against current GitHub docs (Context7 quota exceeded).

### 2. The documented merge command has no `--merge`

- Category: mechanical mistake in agent instructions.
- Evidence: `.claude/agents/releaser.md:22` and `.claude/agents/matt.md:65` both give `gh pr merge <pr> --match-head-commit <sha>`. In this session the commands handed to the user had `--merge` only because the agents added it.
- Proposed change: in `releaser.md:22` write `gh pr merge <pr> --merge --match-head-commit <sha-of-the-checked-head>`; in `matt.md:65` write `gh pr merge <pr> --merge --match-head-commit <sha>`.

### 3. The release PR does not say how to merge it

- Category: automated check (List L path, the user merges it).
- Evidence: `.github/scripts/release-pr-body.mjs:60` ends the body with "Merging this PR deploys production at once (D1). Only the user merges it (D7)." Nothing in the body names the merge method.
- Proposed change: replace that string with "Merge with **Create a merge commit** (never squash or rebase: the production deploy refuses them). Merging this PR deploys production at once (D1). Only the user merges it (D7)."

### 4. The preflight goes stale while `develop` keeps moving

- Category: rule for the `releaser` agent.
- Evidence: transcript 07:49Z, the first GO came while #200 (auto-merge on, one check pending) and #167 (auto-merge on) were open; #200 merged before the user's command at 07:51Z, which was then refused by branch policy with checks running. The command chained the `--disable-auto` calls with `;` in front of the merge. Later #214 and #167 merged and voided the second command.
- Proposed change, appended to the `preflight` paragraph of `releaser.md`: "Before giving GO, list open PRs into `develop` (`gh pr list --base develop --state open --json number,autoMergeRequest`). If one has auto-merge on, label `gh pr merge <n> --disable-auto` as its own write, and give the merge command only after a fresh read shows auto-merge off, the head unchanged and every check finished."

### 5. After a merge timeout nothing watches

- Category: rule for `matt`.
- Evidence: watcher started 07:49:11Z, `result=timeout pr=197 phase=merge` at 08:34Z; the user merged at 08:47:35Z; Matt learned of it at 08:56:59Z from a resumed releaser preflight. `matt.md:68` restarts the watcher only "when the user says they merged"; `watch-release.sh:39` sets 2700 s.
- Proposed change, in `matt.md:68`, replace "A `timeout` in phase `merge` means the merge has not happened: say so, and start the watcher again when the user says they merged;" with "A `timeout` in phase `merge` means the merge has not happened yet: say so and start the watcher again at once with `WATCH_MAX_SECONDS=14400`. Before any new preflight, read `gh pr view <pr> --json state`; on `MERGED`, go to `record`;"

### 6. Two forms of the rollback command

- Category: pointer.
- Evidence: the preflight reports gave `wrangler rollback 91873ea9-... --env production`; one of the two deploy records (since merged) gave `--name cimelia-inventory`. `releaser.md:22-24` fixes no form. Neither was run.
- Proposed change, in `releaser.md` under **Facts**: "Rollback command (runbook row Y13), from the repo root: `env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler rollback <version-id> --env production --message "<why>" --env-file /dev/null`."

## Not verified

This retro did not read the repo's merge settings or the rules on `main`: auto mode gave no verdict for those Bash calls and they were not reissued. "Squash and rebase are still enabled" comes from the brief.

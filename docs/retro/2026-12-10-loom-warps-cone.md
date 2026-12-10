# Retro: loom Warps and Cone ending (spec #153)

2026-12-10. Spec #153, tickets #154-#157, PRs #169, #186, #187, #190, all merged into `develop` (last merge `173607f`). Sources: the lead's session log `4edadaaa-1de3-4ca5-a2f5-91504d81c21f` with its subagent logs, `gh` reads of the PRs and the `develop` rules.

## What happened

Grill, spec, four tickets, a builder per ticket, two reviewers and one fix builder each, a PR into `develop` per ticket. The reviews earned their cost: they caught a no-change test that compared empty to empty (#155), byte-cap fixtures left at Design file version 1 (#156) and a print cover that silently drew no cone (#155). The weak part was the last step, merging: three times the user was asked, or had to come back, for a PR that only waited on CI, and the List L check was typed by hand and missed a path.

## Candidates, most severe first

### 1. The List L check is a hand-typed grep, and it missed `migrations/**` (automated check)

Evidence:
- #169 changed `migrations/0008_amused_doorman.sql`. `.github/list-l.txt` lists `migrations/**`.
- The lead's check (log, 2026-12-09 20:29 and 20:37 UTC) grepped `.github/`, `package.json`, `pnpm-lock`, `wrangler.jsonc`, `vite.config`, `vitest.config`, printed `no list-L paths`, and the lead told the user so. It then planned to merge on green.
- #169 was merged at 20:43 UTC from the user's account, not by this session, so no agent merged it.
- The pattern differed on every PR: only `^\.github/` for #186, a third variant for #187.
- `.github/list-l.txt` names `.claude/scripts/merge-into-develop.sh` as the merge wrapper. At `173607f` that file does not exist (first recorded 2026-12-07 in the wiki).

Proposed change, for a `builder` (then `warden`, since it is under `.claude/`):

> Add `.claude/scripts/merge-into-develop.sh <pr>`, with a test in the style of `test-watch-release.sh`. It reads the globs from `origin/develop:.github/list-l.txt` and matches them against `gh pr diff <pr> --name-only`; on any match it prints the paths and exits without merging or enabling auto-merge. Otherwise it runs `gh pr merge <pr> --auto --merge`; if GitHub refuses, it waits until the `check` run exists and all checks finish, and merges with `--match-head-commit` on the head it checked. It re-runs the List L match if the head moved. It ends with one result line; non-zero exit on a List L path, a failed check, a timeout or a `gh` error.

### 2. Nothing wakes the lead when CI passes (steering)

Evidence:
- #158: the lead ended its turn with "Say \"merge #158\" once the checks are green".
- #169: same, ending `Next: Say "merge #169" once its checks on 3614172 are green`.
- #190: opened 2026-12-09 21:41 UTC, left unmerged until the user wrote at 06:49 UTC on 2026-12-10, about nine hours.
- The user then set the rule (wiki, user preferences, 2026-12-10).
- `.claude/agents/matt.md` **Production rules** already said to merge on green, but gave no way to wait. `docs/agents/issue-tracker.md` **Waiting for a merge** says "For any other PR use the PR monitor", and the monitor wakes only on CI failures, conflicts and review comments.

Correction to what the session concluded: auto-merge was not refused because `develop` has no required checks. On 2026-12-10 `gh api repos/design4pro/studio.cimelia.pl/rules/branches/develop` showed a ruleset requiring the `check` status, and `allow_auto_merge` is `true`. The refusal ("Pull request is in clean status") came because `check` had passed hours earlier, so there was nothing left to wait for. Enabled in the turn that opens the PR, auto-merge should be accepted; unverified, no PR in this session tried it then. The watcher is the fallback.

Proposed change 2a, `.claude/agents/matt.md`, in the "develop flow needs no yes" bullet. Replace the text from "and merge it once its checks are green" up to and including `without asking "merge on green?".` with:

> and merge it. When CI is the only thing pending, you never ask the user to merge or to say "merge" (user, 2026-12-10). In the turn that opens the PR, after the List L check below, run `gh pr merge <pr> --auto --merge`. If GitHub refuses, start this with Bash `run_in_background`: `H=$(gh pr view <pr> --json headRefOid --jq .headRefOid); for i in $(seq 60); do gh pr checks <pr> | grep -q '^check' && break; sleep 30; done; gh pr checks <pr> --watch --fail-fast && gh pr merge <pr> --merge --match-head-commit "$H"`. When it exits non-zero, read the checks, have a `builder` fix a failure, push and start it again. Auto-fix stays on; it wakes you only on failures, so it does not replace the watcher.

The command is unrun; the `builder` who applies it tries it on a real PR. Once candidate 1 lands, the two commands become `.claude/scripts/merge-into-develop.sh <pr>`.

Proposed change 2b, `docs/agents/issue-tracker.md`, replace "For any other PR use the PR monitor, or ask the session that owns the PR." with:

> For a PR into `develop`, follow `.claude/agents/matt.md` **Production rules** (auto-merge, else a background CI watcher); the PR monitor wakes a session on failures only. For a PR another session owns, ask that session.

### 3. No browser check, because agent worktrees have no `.dev.vars` (information access)

Evidence: `stylist` for #154 stopped before starting a server (worktree has no `.dev.vars`). No browser check ran for #155 (a new Select) or #157. The Warps, the cone and the printed cover reached `develop` unseen. The e2e server needs no `.dev.vars`: `playwright.config.ts` sets a throwaway `BETTER_AUTH_SECRET` and uses `e2e/wrangler.e2e.jsonc` with its own local D1.

Proposed change, `.claude/agents/stylist.md`, add under **Browser work**:

> In a worktree without `.dev.vars`, serve the app the way `playwright.config.ts` `webServer` does: the same migration and `react-router dev` commands with your port as `E2E_PORT`, and the same `env`. It uses an empty local D1 and a throwaway secret, so no secrets file is needed.

Untried: a `builder` or the first `stylist` run should confirm it.

### 4. The e2e shard limit cancelled a healthy run again (CI)

Evidence: #187, run 48407585318, `e2e (4)` started 21:18:26 and was cancelled at 21:30:38 UTC on 2026-12-09 with "The operation was canceled"; the re-run passed. `.github/workflows/ci.yml` has `timeout-minutes: 12`. The same happened on #161 (wiki, CI and test failures). PR #167 raises it to 20 and was open on 2026-12-10.

Proposed: the user merges #167 (it touches `.github/**`).

### 5. A brief stated as decided a fact that changed seconds later (steering)

Evidence: at 20:59:05 UTC the lead counted `version: 2` in `origin/main:app/lib/beading/design-file.ts`: 0. Release PR #159 was merged at 20:59:22. The #156 brief (20:59:21) said "Decision already taken at build time: Version 2 is NOT on `main`". The builder re-checked, found version 2 on `main` and built version 3; nothing was lost. The lead later said its check "grepped the wrong file". The file does hold that string at `2686bfe` (line 103), so the likelier cause is timing: the open release PR was merged just after the check. The version constant itself is `DESIGN_FILE_VERSION` in `app/lib/schemas.ts`.

Proposed change, `.claude/agents/matt.md` **Briefs**, add:

> A fact an open PR can change (what `main` holds, whether a release is merged) goes into a brief as a check for the agent to run, with the command, not as a decision.

### 6. A new Design file field can leave the byte-cap fixtures behind (automated check)

Evidence: Standards review of #156, finding 1: the schema gained three fields while `largestDesignFile` and `widestDesignFile` in `test/design-import-fixtures.ts` stayed at version 1, so the byte-cap proofs no longer covered the widest file. The `CODING_STANDARDS.md` byte-cap rule caught it only in review.

Proposed, for a `builder`:

> Add a test that the keys of `largestDesignFile` equal the keys the Design file schema accepts, so a new field fails the test until the fixture carries it.

## Not proposed

- "No verdict" refusals from the `rtk` hook and worktree-guard refusals recurred in the subagent logs; already recorded in the wiki.
- Builders peaked at 140k-146k tokens on three runs, under the 150k mark.

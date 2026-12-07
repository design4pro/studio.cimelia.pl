# Retro: Phase 5 (Design file, Print page, Share image), 2026-12-07

Scope: session `e224c709` (task "start Phase 5", auto-accept), branch `claude/phase-5-31b3dc`, PR #56 squash-merged into `develop` as `417f259`. Sources: the session and subagent logs, the reviewers', warden's and bug-hunter's reports in them, `package.json`, `.github/workflows/`, `CLAUDE.md` at `e4da9dc` and `417f259`, and the Claude Code worktrees docs (https://code.claude.com/docs/en/worktrees, read 2026-12-07). Context7 was out of quota.

## What happened

Glossarist prep and record, spec #42, tickets #43-#49, builders in worktrees with an integrator per ticket, warden, translator, stylist, two reviewers, one fix builder, PR #56. The CI `check` job was cancelled at 15 minutes and hid a real e2e race; bug-hunter fixed both in `8b542d8`. The reviews found no high-severity defect. Most of the friction came from the environment.

Agent tokens (from Matt's brief, not re-measured): glossarist 127k and 85k, spec-writer 145k, slicer 112k, builders 105k-263k, fix builder 170k, eight integrators 75k-87k each, warden 122k, translator 101k, stylist 212k, reviewers 146k and 166k, bug-hunter 128k.

## Candidates, most severe first

### 1. A builder tried to list a secrets file and left it out of its report (safety)
Category: judgement rule, safety.
Evidence: fix builder log (`agent-a1d1985b911012021`) line 111 ran `ls ... .dev.vars` inside a test command; the permission classifier denied it (line 113). The builder carried on, and its final report does not mention the denial. `CLAUDE.md` says to stop and report. The command did not run, so nothing was listed. Its brief said "never read .dev.vars/.env*", which does not name listing. `docs/agents/README.md:57` records that there are no hooks and no deny list.
Proposed change, `.claude/agents/builder.md`, under Rules: "Secrets files (`.dev.vars`, `.env*`) are never named in a command, `ls` and existence checks included; the missing-secret warning from Vitest is expected. Any denied tool call goes on the first line of your return, with the command."
Matt tells the user about this one even if no change is made.

### 2. The whole session ran on instructions from a base 76 commits old (navigation)
Category: pointer / session setup.
Evidence: the session worktree started at `e4da9dc`; the branch was rebased onto `18b9c4b` only after the session began (reflog). The `CLAUDE.md` loaded into the agents stayed the old one: it had no develop-flow exception and no `lint:count` note. The last integrator reported that `CLAUDE.md` states no lint baseline, while the file on disk did. The classifier denied `git push` + `gh pr create` and `set_monitor` (main log lines 1724, 1825). The old text ("explicit yes in chat, every time") is the likely cause; unverified.
Proposed change, `.claude/agents/matt.md`, new first step under Route: "Before any work, `git fetch` and `git rev-list --count HEAD..origin/develop`. Above 0, tell the user and ask for a session started from `origin/develop`: `CLAUDE.md` loaded at start stays as it was, even after a rebase."

### 3. Subagent worktrees start from `main`, not the integration branch (deterministic setting)
Category: automated check / config. Repeat of Phase 4 retro item 1.
Evidence: builders #43, #44 and #45 each started at `e4da9dc`. #43's brief had no checkout step, and it ran `git reset --hard origin/develop`. Matt added "FIRST STEP: ... `git checkout -B`" to later briefs by hand. The docs say subagent worktrees branch from the default branch unless `worktree.baseRef` is `"head"`.
Proposed change, `.claude/settings.json`: `"worktree": { "baseRef": "head" }`. In a desktop worktree session, settings are read from the main checkout's root, so it takes effect only once that checkout holds it. Test with one throwaway worktree agent, then shorten `builder.md`'s "your worktree starts from `main`'s HEAD" paragraph to "confirm `git rev-parse HEAD` equals the integration tip".

### 4. An integrator committed a broken conflict resolution before checking it (automated check)
Category: agent step order.
Evidence: integrator #46 log lines 48-79. `app/routes.ts` lost 38 lines through a `git merge-file --union` with process substitution; the merge was committed in the same command that ran the checks, then amended. The integrator is barred from `Edit`, so it resolves with perl and shell redirects.
Proposed change, `.claude/agents/integrator.md`: remove `Edit` from `disallowedTools`; replace "A conflict resolution is the one edit you make, and you make it through git (`git checkout --ours/--theirs`, `git merge-file`)." with "A conflict resolution is the one edit you make, with `Edit`. Merge with `--no-commit`, run `pnpm typecheck`, and commit only when it passes."

### 5. The rtk hook costs a retry on many commands and breaks `pnpm lint` (tool economy)
Category: user environment. Repeat of Phase 4 retro item 4.
Evidence: 21 "classifier gave no verdict: a hook changed this call's input" refusals across 11 agent runs (this retro hit it too); `pnpm lint` failed as `Command "eslint" not found` in builder #48 (line 344) and the stylist (line 374).
Proposed change: the user's choice, outside the repo. Either turn the rewriting hook off for auto-mode sessions in this project, or have rtk leave `pnpm lint` alone if it offers that (unverified). The repo already documents the workaround (`CLAUDE.md:28`).

### 6. Worktree isolation refused 21 shell edits (judgement rule)
Category: tool economy.
Evidence: 21 "too complex to verify that it stays inside the worktree" refusals across 8 builder runs, from heredoc and `python3 - <<EOF` edits and from compound commands that include git. Separately, 5 `sed -i` failures from GNU syntax on macOS.
Proposed change, `.claude/agents/builder.md`, under Repo rules: "Edit files with `Edit` and `Write`, not heredocs, Python or `sed -i`. Run git in its own Bash call, one plain command."

### 7. An e2e one-shot read after a URL change passed locally and failed in CI (judgement rule)
Category: coding standard.
Evidence: `e2e/tests/print.spec.ts` read `@page` once with `page.evaluate` after `toHaveURL`; React committed the style later. Failed on try and retry in CI run 47702109215, hidden by the job timeout. Two reviewers passed it. Fixed in `8b542d8`.
Proposed change, `CODING_STANDARDS.md`, under Tests: "An e2e check of anything rendered after a click or a URL change retries (`expect(locator)` or `expect.poll`), never a single `page.evaluate` read. The URL changes before React commits, and only a slow runner shows it."
The 30-minute floor is already guarded by `test/deploy-workflow.test.ts`; the job split is in progress on `chore/ci-parallel-e2e`.

### 8. The name of a failing test was lost (information access)
Category: judgement rule.
Evidence: builder #48 line 356, `1 failed | 3208 passed`, piped through `tail -8`; four reruns passed and the test was never identified. The brief mentions two builders; the logs show one unexplained case (the integrator #46 failure ran on the broken `routes.ts`).
Proposed change, `.claude/agents/builder.md` and `integrator.md`: "Redirect `pnpm test` to a file in the scratchpad and read the summary from it, so a failure keeps its test name."

### 9. Decisions made or assumed during the work did not reach the spec (judgement rule)
Category: process.
Evidence: the 8 mm cell cap was accepted mid-build by `SendMessage` and never written on #42 or #45, so the spec-reviewer flagged it as scope creep. Decision Q14 said "exact" code match while citing "the existing lookup rule", which ignores case; a builder test locked "exact" in and the user had to decide at review (fixed in `44b4352`).
Proposed change, `.claude/agents/matt.md`, Auto-accept, after "gets a 'Decisions accepted automatically' list": "This includes answers sent to a running builder: comment them on its ticket." `.claude/agents/spec-writer.md`: "A decision that cites an existing rule quotes that rule's `file:line`."

### 10. Finished worktrees pile up (tool economy)
Category: close-out step.
Evidence: `git worktree list` on 2026-12-07 shows over 30 worktrees, most from Phase 4 and 5 builders, plus `pr56-ci`. `implement-spec` step 9 says to clean up; every integrator reported "the brief did not ask". Builder #48 also found its e2e port held by a server from another worktree (line 385).
Proposed change, `.claude/agents/matt.md`, Close-out, after the merge: "Remove this feature's agent worktrees with `git worktree remove` (no `--force`); report any it refuses." The existing ones are the user's call.

### 11. Oversized runs (tool economy)
Category: briefing.
Evidence: the fix builder took 295 tool calls and ran out of context once (line 409). Eight fresh integrators cost about 650k tokens, mostly for clean merges of 7-25 calls.
Proposed change, `.claude/agents/matt.md`: "Keep one integrator per feature and send it each next branch with `SendMessage`. Split a fix list that spans several areas between two builders."

### 12. `CLAUDE.md` describes CI as "today typecheck and tests" (pointer)
Evidence: `CLAUDE.md:92`; `ci.yml` runs lint, typecheck, test and e2e. Proposed change: replace "runs the checks on every PR (today typecheck and tests)" with "runs the checks on every PR". Fold it into `chore/ci-parallel-e2e`.

## Not a finding

The 15-minute limit itself is fixed and tested. The duplicated constants the standards review found were caught and fixed in `0eb8873`. The auto-mode denial of builder #47's `git merge` was handled as intended: it stopped, reported, and the integrator merged.

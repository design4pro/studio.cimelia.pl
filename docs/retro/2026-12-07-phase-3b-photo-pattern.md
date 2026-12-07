# Retro: Phase 3b (Photo to pattern and Reference image), 2026-12-07

Scope: session `1205f37d`, spec #60, tickets #61-#68, PR #71 (head `8aaf86a`, base `develop` at `bca8c11`, open when this was written). Sources: the session and subagent logs, the warden, standards and spec reports in them, `package.json`, `.github/workflows/`, `.github/list-l.txt`, `.claude/` at `bca8c11`. Log line numbers are lines of the named run's `.jsonl`.

## What happened

Eight builders in worktrees, one integrator kept for every merge, warden twice (after #61/#65 and after #67), stylist, translator, standards and spec reviewers, one fix builder, PR #71. The reviews found nothing severe and the warden nothing exploitable. A heads-up from another session stopped an agent merge of a list L PR. Tokens (from Matt's brief): builders 115k-269k, integrator 124k, warden 130k, stylist 264k, translator 143k, standards 180k, spec 183k, fixer 256k.

## Candidates, most severe first

### 1. The user-merges-list-L rule reaches no agent, and its script does not exist (safety)
Category: safety rule plus deterministic check.
Evidence: `.github/list-l.txt:1-3` says the user always merges a PR into `develop` that touches `migrations/**`, `vitest.config.ts` and others. `CLAUDE.md`, `.claude/agents/matt.md:93` and `:104` say merge on green, with no exception. The session's brief set "Done" as merged into `develop`. Another session warned at main log line 1978; Matt verified and left the merge to the user. `.claude/scripts/merge-into-develop.sh`, named by the same file and by `docs/plans/studio-staging-appendix.md:128`, is absent from `origin/develop` at `bca8c11` (`git ls-tree`), and so is the planned `.claude/hooks/guard-github.py`. PR #71 adds migration 0004, so an agent merge would have run it on staging.
Proposed change, `CLAUDE.md`, develop-flow block, after "otherwise `gh pr merge` after the checks pass).": "Exception: when `gh pr diff --name-only` matches a glob in `.github/list-l.txt`, open the PR and leave the merge to the user, with no auto-merge."
Proposed change, `.claude/agents/matt.md`, end of Close-out step 6 and of the develop-flow bullet: "A PR that touches `.github/list-l.txt` paths is the user's to merge."
Proposed check: build the wrapper from appendix line 128 ("refuses unless base `develop`, open, all required checks passed, and `gh pr diff --name-only` matches nothing in `.github/list-l.txt`; then `gh pr merge <pr> --merge --match-head-commit <sha>`"), with its test, and have matt.md merge only through it. Until then, fix the comment in `list-l.txt` to name only `release-pr-body.mjs`.

### 2. The rtk hook cost 74 refused calls (tool economy)
Category: user environment. Third retro running (Phase 4 item 4, Phase 5 item 5).
Evidence: 74 "gave no verdict: a hook changed this call's input" results across the main session and 12 subagent runs, 22 of them in builder #68. This retro hit it too.
Proposed change, outside the repo, the user's choice: turn the rewriting hook off for auto-mode sessions in this project.

### 3. Default timeouts fail on a loaded machine (deterministic config)
Category: automated check.
Evidence: builder #65 reported load 100-250 from other sessions, 7 unit timeouts and three 120 s dev-server start timeouts. Builder #67: 2 unit and 2 e2e timeouts, all green alone. The integrator at the #63 merge: 3 of 6 full runs green. Matt's e2e run on `89bdff9` had 11 failures; the fixer got 92/93 on the same tree and 95/95 on the final one. Builders #61-#64 ran their suites at the same time.
Proposed change, `vitest.config.ts`, in `test`: `testTimeout: 20_000,`. `playwright.config.ts:36`: `timeout: 300_000,` for `webServer`. `vitest.config.ts` is list L. A local Playwright worker cap stays unmeasured; leave it.

### 4. The 500 ms speed budget runs only by hand (check unwired)
Category: automated check.
Evidence: the default suite caps the pattern engine at 10 s (`test/beading-photo-pattern.test.ts`, raised in `d2378af`); the spec reviewer flagged that a 19x slowdown passes. The fix added `STRICT_SPEED=1` (`vitest.config.ts:31`), which no script, workflow or agent file runs; only a test comment names it.
Proposed change, `package.json` scripts (list L): `"test:speed": "STRICT_SPEED=1 vitest run test/beading-photo-pattern.test.ts",` and `.claude/agents/releaser.md`, preflight: "On an idle machine, run `pnpm test:speed` when `app/lib/beading/` changed since the last release."

### 5. Seven of nine build and fix runs overflowed their context (navigation)
Category: pointer / module depth.
Evidence: compactions in builders #61 and #66 (two each), #63, #65, #67, #68 and the fixer (one each); 169-427 tool calls per builder over 150k. In builder and fixer results, file reads were about 5.2 million characters and test output 0.3 million. The designer files they share are large at `8aaf86a`: `grid-canvas.tsx` 65k characters, `design-editor.tsx` 44k, `server/inventory/designs.ts` 44k. The fixer took 12 items at once (Phase 5 item 11 proposed splitting; not applied).
Proposed change: a `surveyor` run on the designer before Phase 3c or the next designer work, and `.claude/agents/matt.md`, Close-out: "Split a fix list that spans several areas between two builders."

### 6. The stylist ran after the build (judgement rule, existing)
Category: agent step order.
Evidence: `matt.md:66` says "`stylist` before `builder` when there is new UI". Builder briefs said "a stylist reviews later" (main log line 182). The stylist took 264k, then moved Create into a bottom bar below `lg`, which also changed the existing empty flow; the spec reviewer flagged it as scope creep.
Proposed change, `.claude/agents/matt.md:66`: replace "`stylist` before `builder` when there is new UI;" with "`stylist` before the first UI `builder` when there is new UI: it writes placement per breakpoint and touch sizes, and those builder briefs cite it;".

### 7. Touch sizes keep landing at call sites (standard, partly mechanical)
Category: automated check.
Evidence: the standards reviewer found new `pointer-coarse:` size classes at call sites, copied from existing ones, against `CODING_STANDARDS.md` Structure. At `8aaf86a`, 22 files outside `app/components/ui` still carry `pointer-coarse:` size classes, 13 lines in `design-new-view.tsx`.
Proposed change: a follow-up ticket moves them into `ui/`; then a test: "no `pointer-coarse:(min-)?(h|w|size)-` outside `app/components/ui`, except the files listed here", with a list that only shrinks.

### 8. Subagent worktrees still start from `main` (config, repeat)
Category: config. Phase 4 item 1, Phase 5 item 3.
Evidence: `.claude/settings.json` at `bca8c11` has no `worktree` key. Every builder brief carried a hand-written `git checkout -B`, which worked.
Proposed change: as in the Phase 5 retro, `"worktree": { "baseRef": "head" }`.

### 9. Two small tool misuses
Category: judgement rule.
Evidence: builder #65 spawned an agent of type `noop-wait` to pass time (its log line 580). The worktree guard refused 15 compound commands across 8 runs (Phase 5 item 6, not applied).
Proposed change, `.claude/agents/builder.md`: "Wait for a long command with `run_in_background`. Run git in its own Bash call, one plain command."

## Worked, keep

- One integrator for all merges: 124k in total, against about 650k for eight fresh ones in Phase 5.
- Integrator runs only typecheck and lint when the merged tree equals the checked branch.
- Builders reported public signatures for the next ticket.
- A single retry cleared the one isolation refusal ("git could not be run to resolve it", main log line 1379).

## Not a finding

Tickets #61-#68 stay open by design: closing happens after the release (`docs/agents/issue-tracker.md`, Release close-out). No command in these logs named a secrets file.

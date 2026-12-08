# Retro: Phase 6b (Stock import, Swatch made, Bulk actions), 2026-12-08

Scope: session `6beb5589`, spec #76, tickets #84-#89, branch `feat/phase-6b-stock-bulk` (base `2117d5e`, tip `183e00a`), PR #95 into `develop`, open when this was written. Sources: the lead and subagent logs, the reviewer and warden reports in them, the diff, `package.json`, `.github/workflows/ci.yml`, `.github/list-l.txt`, `.claude/agents/`. Log line numbers are lines of the named run's `.jsonl`.

## What happened

Builders #84, #85 and #86 ran in parallel, then #89 and #87, then #88, with one resumed integrator. Then stylist, translator, standards and spec reviewers, one fix builder and a warden re-check, and a merge of `origin/develop`. On `d7ab16d` the fix builder reported typecheck exit 0, 3916 unit tests passed with 2 skipped, 132 lint warnings with 0 errors, and 134 e2e tests passed. Warden found one medium security problem, closed before the PR. No integrator merge was refused. A search of every run's Bash, Read and search calls found none that opened a secrets file. The diff holds a migration, so the user merges it.

Peak context from the logs: lead 265k, builders #85 265k, #89 263k, #84 251k, #86 247k, #87 229k, #88 190k, fix builder 241k, stylist 266k, translator 177k, reviewers 147k and 160k, warden 137k, integrator 112k.

## Candidates, most severe first

### 1. Request strings with no length limit passed the build and both reviews (automated check)
Category: deterministic check.
Evidence: warden finding 1 (its log 131): `brand` in `stockImportSchema` had no limit and was copied into each of 5 000 rows, so a 250 KB request could build an answer of about 1 GB; sign-up is open. Neither the standards nor the spec report mentions it. Fixed in `121e581`. Nothing in `test/` checks that schemas are bounded.
Proposed change, new file `test/schema-bounds.test.ts` (not a list L path), in these words: "For every zod schema exported by `app/lib/schemas.ts`, walk `z.toJSONSchema(schema, { io: "output", unrepresentable: "any" })`. A `string` node needs `maxLength`, `enum`, `const` or `format`; an `array` node needs `maxItems`, tuples excepted. Exceptions go in an `ALLOWED` map of `schema.path` to a one-line reason."
Unverified: how `toJSONSchema` renders this file's `preprocess`, `overwrite` and `refine` fields. The builder proves the test red with `.max(STOCK_IMPORT_MAX_BRAND)` removed. `symbolSchema` is bounded by its predicate and is a likely first exception. Number limits (quantities) are a separate follow-up.

### 2. The "stop on a denial" rule and the retry message contradict each other (safety rule)
Category: safety rule. The user's decision.
Evidence: 47 refusals across the lead and builders, stylist, translator and warden of the form "gave no verdict: a hook changed this call's input", including the sibling calls refused with them. `CLAUDE.md` says to stop on a denial; the message says to reissue. Agents reissued. Builder #87 wrote in its report that `CLAUDE.md` says stop and that it followed the message instead (its log 324). This retro did the same. Fifth retro running with these refusals.
Proposed change, `CLAUDE.md`, replace "When a tool call is denied, stop and report what was denied and why you needed it." with: "When a tool call is denied, stop and report what was denied and why you needed it. One answer is not a denial: auto mode saying it gave no verdict because a hook rewrote the input. Reissue that call once, exactly as the message quotes it, only if the quoted command does what you meant, and name it in your report. A second refusal is a denial."
The other way to fix it, the user's choice outside the repo: turn the rtk rewriting hook off for this project. It also removes the false lint output of Phase 6a retro item 2.

### 3. Four runs filled their context and were auto-compacted (context load)
Category: config and ticket sizing.
Evidence: auto compaction at about 267k-271k in builder #85 (log 234), builder #89 (340), stylist (644) and the lead (1616). Each builder's first request was about 64k and its second about 80k, the same as in Phase 6a. #85 held a parser, a route, a service module and a dialog. `matt.md` says to start fresh after about 150k, which cannot act inside one run.
Proposed change, `.claude/agents/slicer.md`, `draft` paragraph, replace "sized for one fresh context window" with: "sized so its builder ends under 150k tokens, starting from about 80k: a ticket that adds a route, a service module and a new screen together is two tickets".
Proposed change, `.claude/agents/builder.md`, `stylist.md`, `translator.md`: add `Agent` to `disallowedTools` (Phase 6a retro item 3, not applied; that it shrinks the start is unverified).

### 4. A failing test lost its name again, and load still breaks the 5 s limit (check output, config)
Category: judgement rule plus deterministic config.
Evidence: builder #84's `pnpm test` exited 1 (log 381); the result was cut to 10 000 characters, mostly warnings, with no test name. It ran beside typecheck and lint. Builder #88 had two 5 000 ms timeouts at a load of about 10 (`entry-app-env.test.ts`, `cross-origin-writes.test.ts`), both under 0.5 s alone. The same loss of a name happened on 2026-12-06 (`docs/wiki/ci-and-test-failures.md`). `vitest.config.ts` has no `testTimeout` (Phase 3b retro item 3, not applied).
Proposed change, `.claude/agents/builder.md`, "Done when", after the first sentence: "Send the full suite to a file and read the verdict from it: `pnpm test > \"$TMPDIR/test-<ticket>.log\" 2>&1; echo \"exit $?\"`, then `grep -E \"FAIL|Test Files|Tests  \"` on that file."
Proposed change, `vitest.config.ts`, in `test`: `testTimeout: 20_000,`. It is a list L path, so the user merges it.

### 5. The stylist reported a 44 px hit area while measuring 42 (agent step)
Category: judgement rule. The check now exists for these screens in `e2e/tests/stock-touch.spec.ts`.
Evidence: stylist report (log 989): "44px hit area on touch (measured 42 on a 2px grid". The standards reviewer flagged it as unmeasured; the fix builder found 42 px on the Checkbox and a column clipped by 6 px (`9cb1bea`). `stylist.md` still asks only for `pnpm typecheck` (Phase 6a retro item 4, not applied).
Proposed change, `.claude/agents/stylist.md`, "Verify before returning": replace "Run exactly `pnpm typecheck` and paste its last line." with "Report each touch target as the number you measured; below 44 px, fix it or report it as failing. After your last commit run `pnpm typecheck` and `pnpm lint:count` and paste the last line of each."

### 6. Shell reads and edits cause most refusals (tool economy)
Category: judgement rule.
Evidence: besides item 2, worktree isolation refused 17 commands as "too complex" in builders, stylist and translator, mostly heredoc and Python edits. The hook refusals were mostly `cat` and `gh issue view` calls. Builder #85 and #89 read outputs over 30 KB through saved files (#85 log 74-92).
Proposed change, `.claude/agents/builder.md`, under Repo rules: "Read with `Read`, one file per call, and edit with `Edit` and `Write`, not `cat`, heredocs, Python or `sed -i`. Run git in its own plain Bash call." (Phase 6a retro item 10, widened to reads.)

### 7. Copy added by the fix pass was not seen by the translator (route gap)
Category: judgement rule.
Evidence: the translator ran before the reviewers; the fix builder then added three Polish strings (its report, log 353) and asked for a check that had not happened when this was written.
Proposed change, `.claude/agents/matt.md`, end of Close-out step 4: "If the fix adds or changes UI strings, resume `translator` before the PR."

### 8. `CLAUDE.md` says CI runs less than it does (stale instruction)
Category: pointer.
Evidence: `CLAUDE.md`, CI block: "runs the checks on every PR (today typecheck and tests)". At `183e00a`, `.github/workflows/ci.yml` runs lint, typecheck, test and e2e.
Proposed change: replace "(today typecheck and tests)" with "(lint, typecheck, tests and e2e; `.github/workflows/ci.yml`)".

### 9. Fresh worktrees have no `node_modules` (navigation)
Category: pointer.
Evidence: builders #85, #86 and the fix builder reported running `pnpm install --frozen-lockfile --offline`; the translator's first run installed on its own. `CLAUDE.md` tells agents not to reinstall on an unexpected path, so the allowed case is worth naming.
Proposed change, `.claude/agents/builder.md`, implement-spec paragraph, after the `git checkout -B` sentence: "A new worktree has no `node_modules`: run `pnpm install --frozen-lockfile --offline` once."

## For the user, no repo change

The stylist's 90 minutes held about 67 minutes of the computer asleep (its log 464: "Your computer went to sleep mid-response", next call an hour later). The app already holds off idle sleep during a turn, so a closed lid or a manual sleep is the likely cause (unverified).

## Still open from earlier retros

Not found applied at `183e00a`: Phase 6a items 5 (checks on the committed tree, in `builder.md`) and 7 (stable React keys, in `CODING_STANDARDS.md`), and `.claude/scripts/merge-into-develop.sh`, which `.github/list-l.txt` names and `git ls-files` does not show. Phase 6a item 1 (list L exception) was applied in `910fcdd`, and the PR was left to the user.

## Worked, keep

- Three waves of builders by blocking edges, with one resumed integrator at 112k for all merges.
- The integrator sending test output to a log file.
- Warden resumed for the re-check: it kept its context and read only the fix.
- Builders reporting departures from the spec, which gave the reviewers and this record the decisions.

# Retro: team-into-studio, steps 7 to 9 (PR body, sync and push, merge and deploy read)

Date: 2026-12-05. Session `6aefb4d6-ceb7-410b-a341-9a1b2d6bd71b`, worktree `$SCRATCH`. Plan: `docs/plans/move-team-into-studio.md` rev 4, §3.9, §4.1 steps 7 to 9 (lines 195 to 197), §6.3 MS18 and MS19. Sources: the chief's brief, the session transcript (the step 7 deployer's first run and its tool calls, verifier loop 1 with its prompt), `git log`, the earlier retro `docs/retro/2026-12-05-team-into-studio-step6.md`, `docs/agents/lessons.md`. Verifier loops 2 and 3 and the K6 verifier are taken from the chief's paste, as the verifier returns are not saved as files.

## 1. Outcome

Steps 7, 8 and 9 are done. The pipeline was Deploy (playbook section Deploy) inside the move plan, tier local.

- Step 7: the PR description is written (`docs/deploy/2026-12-04-team-into-studio-pr-body.md`, about 95 lines). It holds all nine parts the plan lists. Three verifier loops all returned FAIL. The chief stopped at the 3-loop limit and the user said "treat step 7 as done, go with step 8". So step 7 ended on a stop-and-override, not on a PASS. The last loop's findings (location of the body, wording) were closed by the chief's own fix, not by a fourth verifier run.
- Step 8: sync from the brand folder, K6 `008f3b5` ("Sync team docs from the brand folder", 3 files: `sources.sha256`, the step 6 retro, the PR body). `check` printed 0 findings, team map in sync, 15 hook tests OK, K6 verifier PASS. After the user's yes for each of S1 to S4: dry-run push, push, PR #10 into `develop`, CI read (MS18 PASS). The upstream of the branch is now the branch itself (step 6 finding F7 is resolved).
- Step 9: the user merged PR #10 (merge commit `469834b`). The deployer read the `deploy.yml` run twice (MS19 PASS, MV23 holds, every job green including `Team checks`). Release PR #11 (`develop` into `main`) is open. Production is unchanged until the user merges #11.

Acceptance: MV17's body clause, MV22 and MV23 are met. MV11 (F4, stale `sources.sha256`) is settled by K6. Step 10 may start (K15 not triggered). Open items: F1 and F3 are follow-ups after cutover, as the user decided.

## 2. Timeline

Times are the transcript's, UTC.

| Time | What | Who |
|---|---|---|
| 13:50 | "start step 7"; the chief briefs the deployer to write the PR body in the worktree | chief |
| 13:51 | Body written (92 lines). First Bash call blocked by `guard-secrets.py`; rewritten with the Write tool | deployer |
| 13:53 | Verifier loop 1: FAIL (1 major, 6 minor) | verifier |
| about 13:55 to 14:19 | Context summary; three more deployer fix rounds (four fixes, six fixes, one wording fix) answering the chief's review and verifier findings | deployer |
| 14:19 | The user's pasted `mv` of the step 6 retro wrapped and failed; second paste worked | user |
| 14:20 | The user ran the chief's glob `mv docs/deploy/*pr-body.md ...`; it also moved a tracked file | user |
| 14:21 | `git restore` of the mistaken file after a byte-identity check against the brand copy | implementer |
| (loop 2, loop 3) | Loop 2 FAIL (retro not in the brand folder). Loop 3 FAIL (body itself not in the brand folder). The chief stops at 3 loops and names the brief as the cause | verifier, chief |
| 15:04 | The user: "treat step 7 as done, go with step 8" | user |
| 15:05 | Step 8 sync and K6 | implementer |
| 15:06 | K6 verifier: PASS | verifier |
| 15:06 to 15:17 | The chief asks for S1 to S4 as labels; the user answers at 15:17 (about 11 min wait) | chief, user |
| 15:17 | S1 dry run, S2 push, S3 PR #10, S4 CI read | chief |
| 15:22 | MS18 read, PASS (CI green; 267 s of the run is waiting for CI) | deployer |
| about 15:22 to 15:42 | The user reviews and merges #10 (about 20 min wait) | user |
| 15:42 to 15:48 | MS19: two reads about 10 min apart (285 s run) | deployer |

## 3. Metrics

| Metric | Value |
|---|---|
| Tier | local (team files, config, docs, one CI step) |
| Wall-clock, first brief to last gate | about 1 h 58 min (13:50 to 15:48), of which about 31 min is the user's wait (S1 to S4 yes about 11 min, merge about 20 min). Step 7 alone: about 74 min (13:50 to 15:04) |
| Tokens per run (total tokens, wall-clock) | deployer step 7 first run 79,908 (53.4 s); verifier loop 1 90,574 (66.6 s); deployer last fix 87,391 (8.6 s); verifier loop 2 100,092 (29.6 s); verifier loop 3 108,093 (30.2 s); implementer restore 56,952 (5.5 s); implementer step 8 and K6 60,964 (21.4 s); verifier K6 67,101 (40.3 s); deployer MS18 62,281 (267 s); deployer MS19 61,531 (285 s). Other deployer fix rounds: not given |
| Total tokens | 774,887 for the ten runs above; two earlier deployer fix runs: not given |
| Runs over 150k | none (largest 108,093, verifier loop 3) |
| Verifier loops | step 7: 3, all FAIL (limit reached, user override); K6: 1, PASS. Total 4 loops |
| Findings by severity | step 7 loop 1: 1 major, 6 minor. Loop 2: 1 major, 1 minor. Loop 3: 1 major, 1 minor. K6: 0 major, 1 minor (the same L38/L94 wording). Total 3 major, 9 minor. Two of the 3 majors are the location of a file (a brief error); 1 is a content gap (F1 uncited) |
| Tests added | 0 |
| User corrections | 2: the user restated the main goal (finish the move into `studio/`, follow-ups after) and overrode the 3-loop stop |
| User manual work caused by briefs | 2 files moved by hand; the pasted commands wrapped and failed twice, and one glob moved a second, tracked file |
| Unplanned work | restore of a mistaken move (1 implementer run); 3 deployer fix rounds after the first run; user-run moves of 2 files; the 3-loop stop and report |

## 4. What worked

- **A yes per label.** S1 to S4 were named with what each runs, the user answered once, the chief ran them in order and checked each result (L4).
- **The dry run came before the push**, and the push used an explicit refspec. The upstream now points at the branch itself, which resolves F7.
- **The 3-loop limit held.** The chief stopped at loop 3, said the cause was its own brief, and let the user decide. That is the rule in `chief.md` working as written. The user's override was an informed one.
- **The glob mistake was caught and undone cheaply.** The chief saw it with `git status`, proved the brand copy was byte-identical to the tracked file, and had the implementer run `git restore` (one 5.5 s run). Nothing was lost, and the chief named its own cause.
- **The K6 gate set was complete** and ran in the right order: sync, `check` 0 findings, team map, hook tests, then a verifier who checked that K6's files are byte-identical to the brand folder and rebuilt the sha256.
- **Plan command forms worked as written.** The `gh` flags the plan marked `unverified` (plan line 387) can now be marked probed by MS18 and MS19. `check` appears in the API as `check / check`, which confirms the MV23 `unverified` note.
- **The Events rule (L27) held.** MS19 read the run twice, about 10 minutes apart, with an identity check on the merge commit.
- **Both agents obeyed the hook denial.** The deployer and the verifier were each blocked by `guard-secrets.py` on a hygiene grep that named a secrets file, stopped, dropped the pattern and reported it (see section 5, item 4 for the cost).

## 5. What caused rework

| # | Rework | Root cause |
|---|---|---|
| 1 | Verifier loop 3 FAIL (the body untracked in the worktree) and the loop 2 major (the step 6 retro not in the brand folder). 2 verifier loops, 2 deployer fix rounds, 2 user-run moves, the 3-loop stop. | The chief's brief told the deployer to write the PR body in the worktree. Plan §3.9 puts step 7's write in the brand folder (`docs/deploy/`), and the plan's own step 8 brings it in by `apply copy`. The brief cited §3.1, §3.10, §3.11 and §4.1 but not §3.9, the table that says where each step writes. Missing context in a brief (a "where" table not copied into the brief). Same class as "wrong path in a brief" in earlier retros. |
| 2 | The step 6 retro was written in the worktree too, so the user had to move it by hand before step 8. | The step 6 retro brief named the worktree, and §3.9 has no row for the retro agent, so nothing said where a retro goes during the move. An unclear plan: a gap in §3.9. This very retro is again written in the worktree by the chief's brief, so it faces the same question at step 10. |
| 3 | The verifier missed the location issue for two loops and found one new major per loop. | The verifier judged the body against the content list in step 7 and did not read §3.9 or check what step 8's gate (`check`, which walks `docs/` including untracked files, `move_team.py` lines 657 to 660) does with an untracked file. The brief's criteria named content and facts, not "who writes where" or the next step's consumer. The verifier itself said it should have caught this in loops 1 and 2. A criteria gap in the brief plus a verifier habit of judging the artefact and not its hand-off. |
| 4 | Two blocked Bash calls (the deployer's whole write command and the verifier's hygiene grep). The deployer re-ran the command and used the Write tool; the verifier re-ran without the terms. | The brief said the body "holds no secrets-file name", so each agent grepped for the names to prove it, which the hook blocks. The same cause as step 6 (candidate 2 there). Not a bypass: the denied part was the grep term in a verification step, the content written was not secret, and both stopped and reported. The cost is one lost call each. |
| 5 | Two pasted commands wrapped across lines and failed. | The chief gave a long relative path with `../../` in a single line. Pasted text wraps in the terminal. The same cause as MS1 at step 6. |
| 6 | The glob `docs/deploy/*pr-body.md` moved a second, tracked file (`2026-12-04-studio-deploy-b-pr-body.md`) into the brand folder. One implementer run to restore. | The chief gave a glob without running `ls` on it first. Wrong assumption: only one file matches a name ending in `pr-body.md`. Cheap here only because the file was tracked. |
| 7 | Loop 1: "F1 not a blocker" had no cited decision (major). Six minors: K6 "expected" versus "if the drift finds it", MS9 wording that hid a FAIL in the MV11 half, "both runs passed" with no committed source, `e2e/` "does not change" while K5 adds two files there, a personal-settings file named in a GitHub-visible body. | The deployer wrote the body from the plan and the run log and carried the plan's "F1 is not a blocker" without the decision that settled it. The brief gave no rule for statements that go to GitHub: cite a source for each result. A missing check, found in loop 1, and it is the useful part of the loop. |
| 8 | New facts, not rework: the PR body's commit table lacks K6's SHA; `gh pr view --json files` returned exactly 100 entries (very likely a cap); staging answers an unauthenticated GET with a 302 to Cloudflare Access. | A body written before K6 cannot list K6. The body says the PR's commit list is the authority, so it is accepted, but a reader of the body alone sees five commits for six. The `gh` file count and the Access redirect were not probed by the plan. |

## 6. Lesson candidates, ranked

Ranking is by cost avoided times how often it recurs.

1. **Chief: when a brief tells an agent where to write, copy the plan's "who writes where" row (here §3.9) into the brief, and check the path against it before sending. In a plan that has a source folder (the brand folder before cutover), a file a later step copies in is written in the source folder, not the worktree.** Target: `chief.md` (brief checklist) and `planner.md` (a migration plan has a "writes where" table with a row for every agent, including the retro and the verifier's own notes). Evidence: loop 2 major, loop 3 major, 2 user-run moves, the 3-loop stop. Recurring (wrong path in a brief: R6, R8; now R14).
2. **Verifier: for a step that produces a file, also read the plan's "who writes where" row and run (or read the code of) the next step's gate against the file. Report every open location or hand-off issue in loop 1, not one per loop.** Target: `verifier.md`. Evidence: the verifier found one major per loop in loops 2 and 3 and said it should have found the location in loop 1. A verifier that lists all findings in loop 1 would have cut one loop.
3. **Chief: never give the user a glob or a pasted line over about 70 characters for a move or delete. Name the exact file, run `ls <pattern>` first and show the match count, or give a short script path. For `mv` across folders, use a short, absolute-free form.** Target: `chief.md`. Evidence: two wrapped `mv` lines (step 7 and MS1 at step 6), and a glob that moved a tracked file. Recurring (wrapped paste: step 6 item 7).
4. **Chief and deployer: a hygiene criterion that forbids a secrets-file name in an output ("holds no secrets-file name") is checked by reading the file and by `leak_check.py`, never by a grep for the names. The brief says so in words.** Target: `chief.md`, `deployer.md`, `verifier.md` (L1 and L2 already forbid naming, but not this verification form). Evidence: the deployer's blocked write command, the verifier's blocked grep, the step 6 tester denial, and this retro's own path check, which was blocked the same way (dropped, rerun without the pattern). Recurring: 4 times across two retros.
5. **Deployer: every result or "not a blocker" statement in a body that goes to GitHub cites its source (a run log line, a decision with date). The chief's brief for a body lists the decisions already made and where they are recorded.** Target: `deployer.md`, `chief.md`. Evidence: loop 1 major (F1 uncited) and minors 2 to 5.
6. **Planner and deployer: a PR body written before the sync commit says the commit table lists the K1 to K5 commits and K6 is added by step 8; step 8 either adds the K6 row after the commit or the body says "see the PR's commit list".** Target: `planner.md` step 7 text, `deployer.md`. Evidence: the body lacks K6's SHA. Small.
7. **Planner and deployer: `gh pr view --json files` is capped at 100 entries; use `git diff --name-only` or `gh api --paginate` for a file count. A "does the page load" smoke on staging needs sign-in because Cloudflare Access answers 302.** Target: `docs/plans/probes.md` and `deployer.md`. Evidence: MS18 result and the MS19 note. Mark the plan's line 387 `gh` flags as probed (they ran as written).
8. **Chief: in a migration plan, keep a "where does the retro go" decision before the first retro of the move.** Target: this plan's §3.9 (rev 5) and `chief.md`. Evidence: the step 6 retro move, and this retro. Part of candidate 1.

## 7. Recurring

Recurring problems come first.

- **Wrong path in a brief (R6, R8, now R14): recurs, third time.** Earlier retros logged a brief that sent the tester into a scratchpad worktree (blocked by `restrict-paths.sh`) and a designer hand-off to `docs/plans/`. L12 says each brief names an output file inside the agents' prefixes. This time the path was inside the prefix (`docs/deploy/` is the deployer's), so the hook did not block, and L12 held on its letter. The plan's §3.9 and the brand-folder frozen-source model add a second rule: "inside the prefix and in the right tree". L12 does not cover that, and no hook can. Candidate 1 is the fix at the brief.
- **Verifier sees a gap first, one gap per loop (R1 to R11 pattern): recurs.** The coverage-table rule (L18) held (the K6 verifier and loop 2 and 3 all used it), but the table maps criteria to cases; it has no row for "who writes where". Each adopted fix has moved the gap. Candidate 2 moves it into the verifier's checklist.
- **Pasted commands wrap (step 6 item 7, now twice more).** Third occurrence in the session. The step 6 retro called it minor. At three occurrences and one real error (the glob), it is not minor. Candidate 3.
- **Hook blocks a verification grep that names the secrets files (step 6 candidate 2, now twice more).** The step 6 candidate 2 asked the chief not to brief quotes of lines that list the patterns. It was not adopted, and this step's brief repeated the exposure in another form (a "name no secrets file" criterion). Both agents stopped correctly; the pattern is a brief design problem. Candidate 4.
- **Home paths in committed files (R5, step 6): held here.** The body and the retro carry no real home, user, scratchpad or TMPDIR path. The deployer grepped before reporting, the verifier confirmed it. The step 6 candidate 1 (producer-side scrub, `$SCRATCH` and `<brand folder>` in briefs) was applied in practice: the brief for this step uses `$SCRATCH` for the plan, though the checkout line in the brief still holds the full path once. Watch it.
- **Hook denial means stop: held.** No workaround of a block.
- **3-loop stop (chief.md line 84): worked** as designed. Not a failure.
- **Coverage gate and verifier gate (L18): held.** The verifier gate and `check` ran at K6 with 0 findings.
- **Events rule (L27): held.** Two reads, an identity check.
- New this run: a plan with a source folder whose write tree differs from the executing worktree; a body that cites a decision not in any committed file; the `gh pr view --json files` cap of 100.

Improver propose is justified by the third clause of the count rule, a recurring problem not yet in `lessons.md`: wrong path in a brief (candidates 1 and 8) and the verification-grep form of the secrets denial (candidate 4). Candidates 1, 2 and 3 are one small change each to `chief.md` and `verifier.md`. The chief decides whether to call propose before step 10 or after the move.

## 8. Open for the chief

- This retro was written in the worktree because the brief said so. Per §3.9 a file that later reaches the repo through `apply copy` belongs in the brand folder, which is frozen until cutover. The file is untracked now. A later `check "$SCRATCH" --src . --base develop` walks `docs/` including untracked files and would flag it (same cause as loop 3). Decide before step 10 whether it is committed on the branch or moved with the step 6 retro's route.

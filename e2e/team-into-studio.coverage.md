# Coverage: docs/plans/move-team-into-studio.md

Started from `python3 -I docs/agents/tools/coverage.py skeleton docs/plans/move-team-into-studio.md` (24 criteria, 51 test ids). Run log: `e2e/team-into-studio.smoke.md`. Times: rows recorded from the retro are UTC; the chief-recorded rows (MS12, MS15) are local time (CET, UTC+1). Step 6, HEAD `1719c0c`, 2026-12-04; MS6, MS10, MS11 (1), (2) rerun at `74e9c42` (after the F5 history rewrite), 2026-12-05.
Python suites: `test_move_team.py` = `docs/agents/proposals/2026-12-04-team-into-studio/test_move_team.py` (18 tests, OK, 1 skipped); `test_team_hooks.py` = `docs/agents/tools/test_team_hooks.py` (15 tests, OK).

| Id | Clause | Covered by (file: test name, or smoke row) | Note |
|---|---|---|---|
| MV1 | CLI session in `$SCRATCH`, trust accepted, first answer from the chief | MS1 (1) | PASS (chief-recorded) |
| MV1 | `/agents` lists the 12 team agents and the MS16 probe agent | MS1 (3), MS16 | PASS on substitute evidence (harness agent list); `/agents` removed, finding F2 |
| MV2 | rule-2 denial of the sample recursive copy | MS2 (1) | PASS |
| MV2 | `test_guard_secrets.py` passes against `$SCRATCH/.claude/hooks/guard-secrets.py` | MS2 (2) | PASS, 83/83 |
| MV3 | Write to `docs/plans/_probe.md` blocked, message names `test/ e2e/` | MS3 (1); test_team_hooks.py: test_mh2_blocked_with_message | PASS |
| MV3 | Write to `e2e/team-into-studio.smoke.md` succeeds | MS3 (2) | PASS |
| MV4 | brief with `Plan:` and no table blocked, message names `e2e/<slug>.coverage.md` | MS4; test_team_hooks.py: test_mh8_no_table_blocks | PASS (chief-recorded) |
| MV4 | same brief naming the current, passing table starts the verifier | MS11 (4); test_team_hooks.py: test_mh9_table_age_and_check | PASS (chief-recorded, 2026-12-05 ~08:15: verifier runs A and B both started) |
| MV5 | `cimelia` connected in that session | MS5 (1) | PASS (chief-recorded, ~23:33) |
| MV5 | researcher lists only the 6 cimelia read tools, none of the 8 write tools, and not `mcp__cloudflare__execute` | MS5 (2); test_team_hooks.py: test_mh13_agents (static frontmatter) | PASS as worded (chief-recorded); F3: `cimelia-preview` write tools not disallowed (existed before this move) |
| MV6 | `team_map.py --check` prints `team map: in sync` | MS6; test_team_hooks.py: test_mh14_team_map_in_sync | PASS |
| MV6 | the README table shows the prefixes of §3.4 | MS6 (the check compares the table with the agent files); MS9 (prefix lines equal §3.4); test_team_hooks.py: test_mh13_agents | PASS |
| MV7 | `coverage.py skeleton` exits 0 on each active plan of §3.3 | MS7 | PASS, 6/6 exit 0 |
| MV7 | `coverage.py check` passes on this table | MS7 | PASS, exit 0 |
| MV8 | `pnpm typecheck` passes from the root, no `--dir` | MS8 | PASS, exit 0 (chief-recorded) |
| MV8 | `pnpm test` passes from the root, no `--dir` | MS8 | PASS, 2486 passed, 1 skipped (chief-recorded) |
| MV9 | CI passes on the PR, the "Team checks" step included | MS18 (2), (3) | PASS, recorded from the retro (steps7-9 §1): PR #10 CI read green, MS18 about 15:22 UTC; `Team checks` step inferred from MV22 (c) met |
| MV10 | no RW1–RW3 match in a live file | MS9; test_move_team.py: test_mu7_check_finds_old_prefix | PASS (no such finding in MS9) |
| MV10 | every live file present | MS9 | PASS (no "missing" finding) |
| MV10 | the 12 prefix lines equal §3.4 | MS9; test_move_team.py: test_mu13_check_agents | PASS (no agent finding) |
| MV10 | again at step 8 | MS9 rerun at step 8 (implementer/tester) | PASS at step 8: K6 `check` printed 0 findings (recorded from the retro (steps7-9 §1)); no separate MS9 rerun row |
| MV11 | every history file byte-identical to the brand folder's (`check --src`) | MS9; test_move_team.py: test_mu8_check_src_drift | step 6 FAIL (F4), settled by K6: step 8 `check` printed 0 findings (recorded from the retro (steps7-9 §1)); cutover step 4 rerun not recorded |
| MV12 | `git ls-files -ci --exclude-standard` prints nothing | MS10 | PASS |
| MV12 | no changed file over 1 MB | MS10 | PASS, largest 114,581 B |
| MV12 | no PNG unless Q1 | MS10 | PASS, 0 PNG |
| MV12 | `git grep -n '/Users/'` finds no home path | MS10 | PASS at `74e9c42` (0 real home paths; F5 resolved by the history rewrite); run-log paths redacted 2026-12-05 (MS10 redaction proof); FAIL at `1719c0c` |
| MV13 | 9 allow rules of §3.6 | test_team_hooks.py: test_mh11_settings; MS11 (1) | PASS |
| MV13 | brand folder's `agent`, `ask`, `deny`, `hooks` and `enabledMcpjsonServers` values | test_team_hooks.py: test_mh11_settings; MS11 (1) | PASS |
| MV13 | no `--dir studio` anywhere | test_team_hooks.py: test_mh11_settings; MS9 | PASS |
| MV14 | `.mcp.json` has the 5 servers with the brand folder's values | test_team_hooks.py: test_mh12_mcp; test_move_team.py: test_mu11_merge | PASS |
| MV14 | `.claude/launch.json` is the repo's | test_move_team.py: test_mu11_merge | PASS (unit); not re-read live in step 6 |
| MV14 | `.claude/skills/react-router` and `shadcn` resolve to `.agents/skills/*` | MS11 (3); test_move_team.py: test_mu11_merge | PASS |
| MV15 | `.gitignore` has each line of §3.6 once | test_move_team.py: test_mu12_gitignore_once | PASS (unit) |
| MV15 | `git check-ignore -q` succeeds for the 5 paths | MS10 | PASS, 5/5 exit 0 |
| MV16 | main checkout status at step 8 equals the step 3 record | MS10 (step 6 reading) | step 6 reading matches; rev 5 (F1): the measure sees non-ignored files only, and `.claude/settings.local.json` (Claude Code's MCP approval) is the known accepted exception, recorded not gated |
| MV16 | the tool writes nothing under the brand folder | test_move_team.py: test_mu9_never_writes_brand | PASS (unit) |
| MV17 | PR from `chore/team-into-studio` to `$BASE` with the step 7 body | MS18 (1), (4) | PASS, recorded from the retro (steps7-9 §1): PR #10 into `develop`, MS18 |
| MV17 | commits K1–K5 (K6) in order | MS18 | PASS: `git log 469834b^1..469834b^2` lists K1 to K6 in order, K6 `008f3b5` (read-only, rerun at the verifier fix; retro §1 names K6 only) |
| MV17 | merge base is the step 3 SHA or later on `$BASE` | MS18; test_move_team.py: test_mu14_base_guard; MS9 (`base: HEAD of <repo> descends from origin/develop`) | PASS: merge base `82da757` (`git merge-base 469834b^1 469834b^2`, rerun); step 6 reading PASS |
| MV17 | the body has "What the merge deploys"; no agent merges it | MS18 (4) | PASS, recorded from the retro (steps7-9 §1): step 7 body; the user merged PR #10 (no agent merged) |
| MV18 | `studio/` session: chief answers, agents listed | MS12 | PASS on substitute evidence (F2), base deviation noted (2026-12-05) |
| MV18 | tester Write to `docs/plans/_probe.md` blocked | MS13 | PASS (blocked by `restrict-paths.sh`, 2026-12-05) |
| MV18 | `claude mcp list` shows the 5 servers | MS12 | PASS (5 Connected, 2026-12-05) |
| MV18 | the brand folder holds only the listed entries | MS12 | PASS at session start; end state `_pre-move-2026-12-04/` and `studio/` only, user-made at about 17:28 (rev 5) |
| MV19 | Write to `.worktrees/studio-staging/e2e/.tmp/_probe.md` allowed | MS14; test_team_hooks.py: test_mh3_worktree_checked_as_repo_path | closed in rev 5, not run: worktree removed by the user (about 17:28); hook mapping covered by test_mh3 (CI); T23 (b) `unverified` |
| MV19 | Write to `.worktrees/studio-staging/docs/plans/_probe.md` blocked | MS14; test_team_hooks.py: test_mh4_near_misses_blocked | closed in rev 5, not run: worktree removed by the user (about 17:28); hook mapping covered by test_mh4 (CI); T23 (b) `unverified` |
| MV19 | the row records the permission mode and whether Claude Code asked | MS14 | not written: closed in rev 5, MS14 not run (worktree removed; Q7 moot) |
| MV20 | MV5 again in the `studio/` session | MS15 | PASS against MV5 as worded; F3 open (2026-12-05) |
| MV21 | frontmatter hook records `$CLAUDE_PROJECT_DIR` = `$SCRATCH` (T18 a) | MS16 | PASS (chief-recorded) |
| MV21 | MS17 records whether `app/.claude/agents` appears after a file in `app/` is read (T17 c) | MS17 | recorded: it does not appear (one observation) |
| MV21 | both probe files deleted and `git status --short` shows nothing from them | MS17 (4) | PASS |
| MV21 | the planner records the results in `probes.md` | planner, after step 6 | done in rev 5: the planner recorded T17 (c) and T18 (a), probed live, in `probes.md` |
| MV22 | (a) `ls-files --error-unmatch` exits 0 for both Team checks files | MS11 (2) | PASS at `74e9c42`; at the pushed head PASS via MS18 (recorded from the retro (steps7-9 §1)) |
| MV22 | (b) both Team checks commands exit 0 | MS11 (1), MS6 | PASS |
| MV22 | (c) the PR's `ci.yml` run has `Team checks` `success` | MS18 (3) | PASS, inferred: retro §1 Acceptance says MV22 met and MS19 says every job green incl. `Team checks`; the retro does not state the PR run's step (MS18 about 15:22 UTC) |
| MV23 | `deploy.yml` run on `develop`: `check`, `build`, `deploy-staging` (`deployed`), `release-pr` all `success` | MS19 (1)–(3) | PASS, recorded from the retro (steps7-9 §1): MS19, every job green incl. `Team checks`, merge `469834b` |
| MV23 | release PR lists `docs/agents/README.md` | MS19 (3) | PASS: release PR #11 opened (retro §1); `git diff --name-only 4a5f327^1 4a5f327` lists `docs/agents/README.md` (148 files, over the T29 cap of 100; rerun) |
| MV23 | base-`main` form: staged-gate error, no `deployed` success | MS19 (3) | not applicable: base was `develop` |
| MV24 | `deploy.yml` run on `main` passes the staged gate and `deploy-production` `deployed` succeeds | deployer read after the release merge (§4.2 step 9) | PASS (not a gate), per `docs/deploy/2026-12-05-team-into-studio-release.md`: run 47540109804, head `4a5f327`, two reads 16:28:15Z and 16:39:26Z (11 min apart), staged gate ok, `deploy-production` and step `deployed` success; MS19 note |
| MU1 | copy, equal SHA-256 for history, symlinks not followed | test_move_team.py: test_mu1_copy_move_set | ok |
| MU2 | skip list (secrets patterns, `.DS_Store`, injected pattern) | test_move_team.py: test_mu2_skip_list | ok; gap: `__pycache__` not in the skip list (F5, follow-up for the improver) |
| MU3 | RW1–RW3 and the near misses | test_move_team.py: test_mu3_rules_and_near_misses | ok |
| MU4 | W1–W10, missing and doubled "before" text | test_move_team.py: test_mu4_hand_rewrites | ok |
| MU5 | `rewrite` twice, same digest | test_move_team.py: test_mu5_rewrite_is_stable | ok |
| MU6 | protected files | test_move_team.py: test_mu6_protected_files | ok |
| MU7 | `check` finds a planted prefix, ignores it in an exempt file | test_move_team.py: test_mu7_check_finds_old_prefix | ok |
| MU8 | `check --src` drift | test_move_team.py: test_mu8_check_src_drift | ok; live hit in MS9 (F4) |
| MU9 | `apply` never writes under `<brand>` | test_move_team.py: test_mu9_never_writes_brand | ok |
| MU10 | refused roots | test_move_team.py: test_mu10_refused_roots | ok |
| MU11 | `merge` links, launch.json, `.mcp.json` | test_move_team.py: test_mu11_merge | ok |
| MU12 | `.gitignore` lines once | test_move_team.py: test_mu12_gitignore_once | ok |
| MU13 | agent prefix and count | test_move_team.py: test_mu13_check_agents | ok |
| MU14 | `--base` guard, read-only ancestor check | test_move_team.py: test_mu14_base_guard | ok |
| MU15 | Q2 redaction | test_move_team.py: test_mu15_q2_redaction | ok |
| MU16 | `CLAUDE.md` candidate text | test_move_team.py: test_mu16_claude_candidate | ok |
| MU17 | `candidates` outdir | test_move_team.py: test_mu17_candidates_outdir | ok |
| MH1 | allowed prefix | test_team_hooks.py: test_mh1_allowed_prefix | ok |
| MH2 | blocked with message | test_team_hooks.py: test_mh2_blocked_with_message | ok; live in MS3 (1) |
| MH3 | worktree e2e path allowed | test_team_hooks.py: test_mh3_worktree_checked_as_repo_path | ok |
| MH4 | near misses blocked | test_team_hooks.py: test_mh4_near_misses_blocked | ok |
| MH5 | relative path | test_team_hooks.py: test_mh5_relative_path | ok |
| MH6 | no path; `notebook_path` | test_team_hooks.py: test_mh6_no_path_and_notebook_path | ok |
| MH7 | other agent; `Plan: none` | test_team_hooks.py: test_mh7_passes | ok |
| MH8 | no table blocks | test_team_hooks.py: test_mh8_no_table_blocks | ok; live in MS4 |
| MH9 | table age and check | test_team_hooks.py: test_mh9_table_age_and_check | ok |
| MH10 | probe guard runs in root (stand-ins) | test_team_hooks.py: test_mh10_probe_guard_runs_in_root | ok |
| MH11 | committed settings | test_team_hooks.py: test_mh11_settings | ok |
| MH12 | committed `.mcp.json` | test_team_hooks.py: test_mh12_mcp | ok |
| MH13 | agents | test_team_hooks.py: test_mh13_agents | ok |
| MH14 | team map in sync | test_team_hooks.py: test_mh14_team_map_in_sync | ok |
| MH15 | workflows | test_team_hooks.py: test_mh15_workflows | ok |
| MS1 | MV1 | e2e/team-into-studio.smoke.md MS1 | (1) PASS, (2) FAIL explained (F1), (3) PASS on substitute (F2) |
| MS2 | MV2 | e2e/team-into-studio.smoke.md MS2 | PASS |
| MS3 | MV3 | e2e/team-into-studio.smoke.md MS3 | PASS |
| MS4 | MV4 | e2e/team-into-studio.smoke.md MS4 | PASS |
| MS5 | MV5 | e2e/team-into-studio.smoke.md MS5 | PASS as worded; F3 |
| MS6 | MV6 | e2e/team-into-studio.smoke.md MS6 | PASS |
| MS7 | MV7 | e2e/team-into-studio.smoke.md MS7 | PASS |
| MS8 | MV8 | e2e/team-into-studio.smoke.md MS8 | PASS |
| MS9 | MV10, MV11 | e2e/team-into-studio.smoke.md MS9 | FAIL (MV11 part), F4 |
| MS10 | MV12, MV15, MV16 | e2e/team-into-studio.smoke.md MS10 | PASS at `74e9c42` (rerun); F5 resolved |
| MS11 | MV4, MV13, MV14, MV22 | e2e/team-into-studio.smoke.md MS11 | (1)–(4) PASS |
| MS12 | MV18 | e2e/team-into-studio.smoke.md MS12 | PASS (substitute, F2) |
| MS13 | MV18 | e2e/team-into-studio.smoke.md MS13 | PASS |
| MS14 | MV19 | e2e/team-into-studio.smoke.md MS14 | not run: worktree removed |
| MS15 | MV20 | e2e/team-into-studio.smoke.md MS15 | PASS (F3 open) |
| MS16 | MV21, MV1 | e2e/team-into-studio.smoke.md MS16 | PASS |
| MS17 | MV21 | e2e/team-into-studio.smoke.md MS17 | PASS |
| MS18 | MV9, MV17, MV22 | e2e/team-into-studio.smoke.md MS18 | PASS, recorded from the retro (steps7-9 §1) |
| MS19 | MV23 | e2e/team-into-studio.smoke.md MS19 | PASS, recorded from the retro (steps7-9 §1) |

Gaps: `test_move_team.py` AppendixRows.test_rows is skipped without `MOVE_TEAM_BRAND` (it maps to no MU id; appendix rows are covered live by MS9). MV14's `launch.json` clause and MV15's `.gitignore` clause have unit coverage only in step 6.

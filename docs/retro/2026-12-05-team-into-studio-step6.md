# Retro: team-into-studio, step 6 (acceptance smoke run)

Date: 2026-12-05. Session `6aefb4d6-ceb7-410b-a341-9a1b2d6bd71b`, worktree `$SCRATCH`. Plan: `docs/plans/move-team-into-studio.md` rev 4, §4.1 step 6, §5, §6.3, §7.1. Sources: the chief's brief (agent runs, verifier returns pasted whole), `git log --oneline 82da757..HEAD`, `e2e/team-into-studio.smoke.md` and `.coverage.md`, `docs/agents/lessons.md`, earlier retros. Verifier and auditor returns are not saved as files; this retro relies on the chief's paste.

## 1. Outcome

Step 6 finished. Every row MS1 to MS11, MS16 and MS17 has a result in the run log; MS12 to MS15 (step 10), MS18 (step 8) and MS19 (step 9) are logged "not run" with their step. Verifier run A returned PASS in loop 2, run B returned PASS in loop 1. Commit K5 `83485fa` holds the log and the coverage table. No push, no PR, no remote command, as the user required.

Acceptance: met for MV1 to MV8, MV12 to MV16, MV21, MV22 (a) and (b). MV1 is met on substitute evidence because `/agents` no longer exists (F2). MV11 is met except F4 (stale CLAUDE.md hash line in `sources.sha256`), which the user deferred to K6 at step 8. Seven findings, F1 to F7, are recorded with an owner and a step each (see the coverage table). The security audit found no blocker.

The probe agents `zz-probe-env` and `zz-probe-sub` were deleted after MS16 and MS17 and before MS2, as ordered.

## 2. Timeline

1. MS1 (user did it; the chief gave a short relative `ls` after the pasted long path wrapped).
2. MS16: `zz-probe-env` ran `true`. MS17 (4): implementer (low) probed, then deleted both probe files.
3. Tester `tester-ms` wrote the log and the table; ran MS2, MS3, MS6, MS7, MS9, MS10, MS11 (1) to (3).
4. Researcher: MS5 (2), listed the MCP tools.
5. Chief: MS8 (typecheck, `pnpm test`, probe guard test twice), MS11 (4).
6. Implementer: F5, local rewrite of K1 to K4 (removes a committed `.pyc` carrying a home path). User chose the rewrite.
7. Verifier A (FAIL, loop 1), verifier B (PASS). Tester fixed the log. Verifier A loop 2 (PASS). Security auditor ran in parallel with loop 2.
8. Implementer (low): commit K5.

The session spans 2026-12-04 about 23:19 to 2026-12-05 about 08:25, with an overnight idle gap. Active work: the tester's first pass about 23:29 to 23:34, then 08:13 to 08:23 for the verifier, tester and audit rounds.

## 3. Metrics

| Metric | Value |
|---|---|
| Tier | local as briefed; security audit added after verifier A asked for it |
| Wall-clock, first brief to last gate | about 9 h 06 min elapsed, mostly idle overnight; active about 20 min (23:29 to 23:34, 08:13 to 08:23) |
| Tokens per run | zz-probe-env 15,545; implementer MS17 57,673; verifier (blocked) 0; researcher 41,330; implementer F5 63,094; implementer K5 57,555; tester, verifier A, verifier B, security-auditor: not given |
| Total tokens | not given (known runs sum to 235,197; four teammates unreported) |
| Runs over 150k | none among reported runs; teammates unknown |
| Verifier loops | run A: 2 (FAIL, PASS); run B: 1 (PASS); 1 further verifier start blocked by the gate |
| Findings by severity | run A loop 1: 1 major, 7 minor. Run A loop 2: 1 minor (pre-existing). Run B: 2 minor. Auditor: 1 major (M1, unverified) plus 6 minor. |
| Tests added | 0 (move step; the plan's tools tests are from earlier steps) |
| User corrections of content | 0 |
| User interventions | 4: F5 choice, F3 choice (improver task after the move), the either/or answer on where rev 5 goes, the wrapped `ls` |
| Unplanned work | F5 history rewrite; log redaction round; finding renumbering; reword after a hook denial; security audit |

## 4. What worked

- The verifier gate fired as designed: a brief with no coverage table was blocked before any token was spent (run 3, 0 tokens). It then let a brief that names the table through, which is the MV4 second-half evidence.
- Two verifiers in parallel on disjoint scopes (config and hooks vs moved agents and docs) finished in about 2 to 3 minutes each, and run B reproduced 24 live files by rebuilding them from the brand folder with the rewrite rules. That is a strong, independent check.
- Verifier A caught the home-path problem in the run log before K5, which is the exact case MV12 exists for. Cheaper than finding it in the PR.
- The probe order (MS16, MS17, delete, then MS2) kept the probe agents out of the commit.
- Hooks held under pressure: `guard-secrets` denied a Bash command and the auditor's own crafted probes, and both parties stopped instead of working around it.
- The chief ran the full suite itself (L16) and the probe guard test twice (L20).
- Findings were recorded with an owner and a step, so the planner and step 8 inherit them. Deferral choices (F3, F4) went to the user with options.

## 5. What caused rework

| # | Rework | Root cause |
|---|---|---|
| 1 | Verifier A loop 1 FAIL: real home path (5 lines), a TMPDIR path and a session path in `smoke.md`. One extra tester round and one extra verifier loop. | The chief's briefs to the tester contained real paths and the tester copied them into the log. L1 already says no home-folder paths in tool calls, output or the repo, but it is checked only by the verifier at the end. No scrub step sat between "tester writes log" and "verifier". Missing context in the brief: the brief did not say the log is committed. |
| 2 | A tester Bash command was denied by `guard-secrets`. The chief then approved a reword without the patterns. | A chief brief asked the tester to cite a script line that names the secrets patterns. L1 says secrets files are never named; the brief asked for a quote of text that names them. Wrong assumption: a line citation is safe when the cited line is itself the list. |
| 3 | Finding numbers clashed (chief F3 vs tester F3 and F4); renumbering. | No single owner or numbering rule for findings across two writers. The chief and tester each numbered from 1 in the same table. |
| 4 | Security audit added late, after verifier A recommended it. | The tier was briefed as local, but the plan ships the secrets hook, the path hook and the project `.mcp.json`. The risk-area test was not applied at brief time. |
| 5 | F5: committed `.pyc` with a home path in K1 to K4, history rewrite. | Earlier step (K1) did not check `git ls-files` for build artefacts; the tools' skip list lacks `__pycache__` (MU2 gap, F6/F7 context). Cost outside this step, found by step 6 checks. |
| 6 | MS1 and MV1 needed substitute evidence; MV16 and MV18 rely on removed or blind measures. | The plan assumed `/agents` exists and that `git status` sees the main checkout fully (F1, F2). Plan assumption not probed, against the CLAUDE.md probe rule. |
| 7 | MS1 (2): the user's pasted long `ls` wrapped twice. | The brief gave an absolute long path. Minor. |
| 8 | A verifier brief was blocked by the gate on the first try. | The brief had no coverage table named; the gate worked, but the brief template did not include the line. 0 tokens lost, one round lost. |
| 9 | The user answered "yes" to an either/or question; the chief asked again. | Question phrasing, not a cause of defects. |

## 6. Lesson candidates

1. **Chief and tester: briefs for files that get committed (run logs, tables, proposals) use `$SCRATCH`, `<brand folder>`, `<session scratchpad>`, `$TMPDIR` and never a real path; the tester greps its own output for the home folder, the session scratchpad and TMPDIR prefixes before reporting.** Target: `chief.md`, `tester.md`. Evidence: verifier A loop 1 FAIL. Tighten L1 in place; do not add a row.
2. **Chief: a brief that asks an agent to cite or quote a line must not request lines that list secrets patterns; give the file and a plain-words description instead.** Target: `chief.md`. Evidence: `guard-secrets` denial and reword.
3. **Chief and tester: findings use one numbering owner (the tester), the chief adds its own as `C1`, `C2`, ...** Target: `tester.md`, `chief.md`. Evidence: F3/F4 clash and renumbering.
4. **Chief: risk-area tier check at brief time; a change that ships hooks, `permissions` or `.mcp.json` runs `security-auditor` in parallel with the first verifier loop.** Target: `chief.md`. Evidence: audit added after verifier A's request; the M1 finding came late.
5. **Planner: a plan step that depends on a harness behaviour (the `/agents` command, `git status` visibility of ignored files, `deny` glob scope from a sub-folder session) cites a probe or marks it `unverified`.** Target: `planner.md` (CLAUDE.md probe rule already says this for workerd; extend its examples). Evidence: F1, F2, M1.
6. **Implementer and verifier: after any step that commits generated tooling, run `git ls-files -ci --exclude-standard` and `git diff --name-only <base>..HEAD | grep -E '\.pyc$|__pycache__'`; add `__pycache__` to the tools' skip list.** Target: `implementer.md`, `verifier.md`; the tool fix is an improver task (MU2). Evidence: F5.
7. **Chief: a verifier brief template line "Coverage table: `e2e/<slug>.coverage.md`".** Target: `chief-playbook.md`. Evidence: the blocked verifier run. Already L18; add the line to the template, not a new rule.
8. **Retro and tester (small):** add a `guard-secrets` test to CI (auditor minor) and pin `@latest` in `.mcp.json`. Target: improver follow-up after the move, with F3. Evidence: audit.

## 7. Recurring

- **Home paths in committed files: recurs.** The 2026-12-03 phase-2a retro found 9 probe files with the home folder committed and proposed the `verifier.md` line "Before PASS, run `git grep -n '/Users/'`". That is adopted as part of L1 and it worked here: verifier A caught it before K5. But the producer side did not change. The chief's briefs and the tester's output still create the paths, so a verifier loop is spent each time. Second occurrence, same root cause (paths in the producer's output, caught only at the gate). L1 holds the rule; the gap is the pre-gate scrub in candidate 1.
- **Verifier gate and coverage table (L18): held.** The gate blocked a brief without the table. Not a failure; one round-trip to fix the brief.
- **Briefs that name a missing input (L12, L17):** the tester's log briefs lacked "this file is committed". Same class as earlier "brief names the output location" lessons.
- **Hook denial means stop (CLAUDE.md):** held in both the tester and the auditor cases. No recurrence of working around a block.
- New this run: finding-number clash, late tier raise, unprobed harness behaviour (the last is a variant of the probe rule, adopted for workerd only).

Improver propose is not due by the count rule (about 1 retro is newer than the last `lessons.md` change; the five earlier 12-04 retros predate the adopted rows). By the third clause (a recurring problem not yet in `lessons.md`): the home-path problem is in L1, but the producer-side fix is not, so the chief may call propose for candidate 1 on a judgment basis. Treat as optional, not mandated.

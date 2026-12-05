# Retro: workstreams optimization, batches 1 and 2 plus CI wiring

Date: 2026-12-05. Session `92e307b7-40f3-4cd7-8b96-1c732ad05548`. Pipeline: team change (improver propose, then apply per batch), tier risk area (team guards, the secrets scan, and `ci.yml`, whose `check` job gates deploys). No plan file: the proposal `docs/agents/proposals/2026-12-05-workstreams-optimization.md` and its Apply record stand in for it. Sources: the chief's brief, the session transcript (agent calls, the usage line of every agent run, the chief's messages, the verifier's batch-1 loop 3 return, the compaction summary), the Apply record, `git log` and `git diff --shortstat 28ba3c8 e830038`, `docs/agents/lessons.md`, the retro memory. The other verifier and auditor returns are taken from the chief's messages and the Apply record, as they are not saved as files. Times are the transcript's, UTC.

## 1. Outcome

PR #14 (https://github.com/design4pro/studio.cimelia.pl/pull/14) into `develop`, 4 commits (`ef3885a`, `c9e3248`, `ea2da0f`, `e830038`), 61 files, +3,461 / -77. It also carries older uncommitted work: the guard-secret-paths hook and the team-move retros. The user chose to put it on the same branch ("Same branch (Recommended)").

- **Batch 1 (B1, C1, E1, I1, O1):** applied (B1 partly, the later-batch parts held back). `docs/agents/briefs.md` and `docs/agents/checks.md` are new. `chief.md`, `verifier.md` and `implementer.md` are edited. Lessons L12 and L17 are amended, and L38 and L39 are new. Verifier PASS on loop 3 of 3.
- **Batch 2 (P1, X2, L1, M1 retro mode):** `plan_lint.py`, `hygiene.py` with `hygiene-baseline.txt`, `lessons_lint.py`, `metrics.py` and `templates/plan.md` are applied. `test_team_tools.py` has 71 tests, each round with a red record (L33). Verifier PASS on loops 1, 2 and 3. Security audit RISK medium (S1 to S10), then a fix round, then a re-audit at RISK low.
- **CI wiring:** the deployer added `fetch-depth: 0` and the four tool commands to the Team checks step in `ci.yml`. The lockstep `TEAM_CHECKS` hunk in `test_team_hooks.py` (MH15) is green.

Against the proposal's acceptance: each applied item is in the Apply record with the user's quoted words (L31). The CI claims C1 to C10 (`ci-lines.md` §5) stay `unverified` until the first PR run, which was pending when this retro was written. Not done yet: CI proof of C1 to C10; batches 3 to 5; U4 (the user's `CLAUDE.md` change); the L4 "8 write tools" row; the L34 `none` warning. Only the last commit passes the checks on its own, so the PR body asks for a squash merge.

## 2. Timeline

| Time | What | Who |
|---|---|---|
| 19:09 | The user's request (in Polish): study money-tracker, Factory Workstreams and humanlayer/skills, find weak points, prepare an optimization | user |
| 19:10 to 19:11 | money-tracker analysis and Factory/humanlayer research, in parallel | Explore, researcher |
| 19:11 to 19:21 | Proposal: weak points W1 to W11, items in 5 batches | improver |
| 19:35 | "Apply batch 1" (about 14 min after the proposal was shown) | user |
| 19:35 to 19:37 | Batch 1 applied (the propose improver resumed at 216k) | improver |
| 19:37 to 19:39 | Loop 1 FAIL: 1 major (check:hygiene could never pass on 5 older hits), 11 minor | verifier |
| 19:40 | Fix round 1 (resumed) | improver |
| 19:41 | Loop 2 FAIL: 1 major (the known-hit paths lack `probes/`, from the chief's shortened brief), 2 minor | verifier |
| 19:41 | Fix round 2 (resumed, 243k) | improver |
| 19:42 | Loop 3 PASS, 1 minor | verifier |
| 19:53 | "Start batch 2" | user |
| 19:53 | Resumed the 240k improver, then stopped it with TaskStop (it had written nothing) and started a fresh one | chief |
| 19:53 to 20:05 | Batch 2 scripts and 44 tests, red record | improver |
| 20:06 to 20:10 | Batch 2 loop 1 PASS, 10 minor | verifier |
| 20:18 | "Prepare CI branch"; the AskUserQuestion answers: same branch, no other session | user |
| 20:19 to 20:22 | Fix round for the 10 minors plus `TEAM_CHECKS` (53 tests) | improver |
| 20:22 to 20:23 | `ci.yml` wiring | deployer |
| 20:23 | Team checks loop: quoting error, run again command by command | chief |
| 20:24 to 20:28 | Loop 2 PASS, 4 minor (V1 to V4) | verifier |
| 20:28 to 20:31 | Audit RISK medium: S1 to S3 medium, S4 to S10 low | security-auditor |
| 20:31 to 20:39 | Security fix round (S1 to S5, S9, S10, V1 to V4; 71 tests) | improver |
| 20:40 | Context compaction; the Team checks loop had a quoting error again and was run again | chief |
| 20:40 to 20:41 | `checks.md` hygiene outputs; `ci.yml` comment C1 to C10 | improver, deployer |
| 20:41 to 20:44 | Loop 3 PASS (4 minor) and re-audit RISK low (3 low, 1 info), in parallel | verifier, security-auditor |
| 20:45 | Batch 5 candidates recorded | improver |
| 20:45 | STOPPED at the pre-commit gate (`leak_check.py --repo .` not clean); the chief chose "(a) hygiene.py is the gate" | implementer, chief |
| 20:46 | 4 commits | implementer |
| 20:46 | "Yes, push and open PR"; PR #14 opened | user, chief |

## 3. Metrics

`python3 -I docs/agents/tools/metrics.py` (retro mode, without `--since`). It reads only finished retros, so this pipeline is not in it.

```
Retros: 15 · loops read: 11 (unparsed 3, not given 1) · median loops: 2 · cap hits: 4 · total tokens not given: 14
BREACH loops: cap hit in 2026-12-02-fix-import-url-guard
BREACH loops: cap hit in 2026-12-03-phase-1-catalog
BREACH loops: cap hit in 2026-12-03-studio-deploy-a
BREACH loops: cap hit in 2026-12-05-team-into-studio-steps7-9
BREACH findings: major in loop >= 2 in 2026-12-03-studio-deploy-a
BREACH findings: major in loop >= 2 in 2026-12-05-team-into-studio-steps7-9
BREACH tokens: run over 150k in 2026-12-04-beadbrush-parity-phase-3a
BREACH tokens: total not given in 14 retros
n/a in retro mode: brief-gate blocks (B2), user wait (R1); they need run records (batch 3-4)
```

This pipeline would add three breaches: a cap hit (batch 1), a major in loop 2 (batch 1), and 9 runs over 150k.

| Metric | Value |
|---|---|
| Tier | risk area (team guards, the secrets scan, CI that gates deploys) |
| Wall-clock, first brief to last gate | about 1 h 37 min (19:10 to 20:47, the PR opened), of which about 33 min is the user's wait (about 14, 11 and 8 min before "Apply batch 1", "Start batch 2" and "Prepare CI branch"; under 1 min for the push yes) |
| Tokens per run (total tokens, wall-clock) | researcher 104,413 (64 s); Explore 113,637 (60 s); improver propose 216,264 (570 s) **over 150k**; improver batch 1 apply, resumed, 232,076 (103 s) **over 150k**; verifier batch 1 loop 1 143,392 (140 s); improver fix 1, resumed, 240,201 (46 s) **over 150k**; verifier loop 2, resumed, 156,218 (37 s) **over 150k**; improver fix 2, resumed, 242,723 (20 s) **over 150k**; verifier loop 3, resumed, 163,218 (87 s) **over 150k**; improver batch 2, resumed and stopped: not given; improver batch 2, fresh, 241,376 (702 s) **over 150k**; verifier batch 2 loop 1 180,287 (244 s) **over 150k**; improver fix round 142,896 (212 s); deployer `ci.yml` 89,761 (44 s); verifier loop 2 148,686 (247 s); security-auditor 112,784 (180 s); improver security fix 170,635 (492 s) **over 150k**; deployer comment 80,040 (9 s); improver checks.md 95,192 (39 s); security re-audit 115,357 (170 s); verifier loop 3 142,446 (175 s); improver batch 5 bookkeeping 93,741 (22 s); implementer commits 98,980 (39 s, two runs) |
| Total tokens | 3,324,323 for the 22 runs above (a resumed run's figure is its whole context, so the total counts shared context more than once); the stopped improver run: not given |
| Runs over 150k | 9 (the largest is 242,723, improver fix 2, resumed) |
| Verifier loops | 6 (batch 1: 3, cap reached, PASS on the third; batch 2: 3, PASS each time, the third after the security fix round) |
| Findings by severity | Batch 1 loop 1: 1 major, 11 minor; loop 2: 1 major, 2 minor; loop 3: 0 major, 1 minor. Batch 2 loop 1: 0 major, 10 minor; loop 2: 0 major, 4 minor; loop 3: 0 major, 4 minor. Security audit: 3 medium, 7 low; re-audit: 3 low, 1 info |
| Majors first seen in loop 2 or later | 1 (batch 1, loop 2: wrong paths that the chief's own brief introduced). Also 3 medium security findings came after two verifier PASS loops on the same scripts |
| Tests added | 71 in `test_team_tools.py` (44 + 9 + 18, each set with a red record); `test_team_hooks.py` stays at 55, with MH15 now checking the 6 CI commands |
| User corrections | 0 |
| User wait | about 33 min (above) |
| Unplanned work | 1 resumed improver stopped and replaced; 2 Team-checks loops re-run after quoting errors; 1 implementer stop on a gate that could not pass; 2 doc-gap runs (checks.md outputs, ci.yml comment); a batch 1 fix round caused only by the chief's paths |

## 4. What worked

- **Each apply carried the user's quoted words** ("Apply batch 1", "Start batch 2", "Prepare CI branch"), and the Apply record keeps them per item (L31).
- **The red record held in all three rounds** (L33): 44/44 red before the scripts existed, then 6 and 23 reds before the fixes, plus a mutation per script for the tests that pass on old code.
- **The security audit paid for itself.** S1 to S3 were real ways for a secret to pass `hygiene.py`, a check that gates deploys: a whole-file `KNOWN` skip, a baseline keyed by path and line only, and a partial scan that reported ok. The auditor shipped a repro (`demo.sh`) run on copies, and the re-audit re-ran it.
- **The 150k rule was applied at batch 2.** The chief stopped the 240k improver before it wrote anything and started a fresh one. It started fresh verifiers for batch 2 too.
- **I1 held on first use.** The commit implementer stopped with `STOPPED at` plus Expected, Found and Why, instead of committing past a gate it could not meet or weakening it. The chief took the cause on itself and decided in one message (E1, L39).
- **Deferral was explicit.** S6 to S8 (history scan, CODEOWNERS, `event.before`) change the CI design or GitHub settings, so they went to the user as batch 5 and were not decided by the chief. The open minors (V3-1 to V3-4, A2-1 to A2-4) are listed with a file:line and a fix each.
- **Unverified CI claims stayed marked.** C1 to C10 are `unverified` in `ci-lines.md`, and the verifier's V1 caught two places that stated them as fact (L9).
- **The production yes held** (L4): nothing was pushed before "Yes, push and open PR".
- **The verifier listed all it saw in one loop:** batch 1 loop 1 returned 12 findings at once (L18).

## 5. What caused rework

| # | Rework | Root cause | Class |
|---|---|---|---|
| 1 | Batch 1 loop 2 FAIL (1 major) and fix round 2: the known-hit paths in `checks.md` lacked `probes/` | The chief retyped the loop 1 finding into the improver's brief from memory and shortened the paths. The improver copied them. B1 (copy, do not retell) had landed minutes before, but it covers the plan's "writes where" line, not evidence relayed from a verifier | `brief` |
| 2 | Batch 1 loop 1 major: `check:hygiene` could never pass, because `leak_check.py --repo .` exits 1 on 5 committed hits in `e2e/staging/` | `checks.candidate.md` defined check:hygiene as "leak_check clean" without running it on the current tree. An unprobed claim about the tree's state | `assumption` |
| 3 | 3 medium security findings after two verifier PASS loops, then a whole fix round that used up loop 3 | `hygiene.py` is a secrets control from the moment it exists, but the chief named the auditor only when the CI wiring came up (20:10: "because ci.yml also gates deploys"). `chief.md` line 37 puts the auditor after the verifier, so its findings arrived after two loops had been spent, and the verifier does not test a scanner adversarially | `plan` |
| 4 | The implementer stopped before the first commit | The commit brief gated on `leak_check.py --repo .` being clean. After S1 removed `KNOWN`, that command lists every hit, and the baseline lives in `hygiene.py`, so the gate could not pass. The brief was written from the pre-S1 check | `brief` |
| 5 | The improver was resumed past 150k three times in batch 1 (232k, 240k, 243k) and the verifier twice (156k, 163k). A fourth resume at 240k was stopped | L30 says resume only below about 150k. The chief saw the token figure only at batch 2. Nothing checks the figure before a SendMessage | `agent` |
| 6 | The chief's own Team-checks loop failed twice with `can't open file` (20:23, 20:40) | A hand-written bash loop over six commands with arguments, quoted wrong. Twice in one session, the second after the first was seen. There is no one-command runner for the Team checks | `tool` |
| 7 | Two doc gaps closed by extra runs before loop 3 (`checks.md` hygiene outputs, `ci.yml` comment C1–C8 to C1–C10) | The security fix round changed `hygiene.py`'s outputs and added C9 and C10, but its brief did not list `checks.md` and `ci.yml` as files to keep in step (`ci.yml` is outside the improver's write list) | `brief` |
| 8 | Only the last commit passes the checks on its own; the PR asks for a squash merge | Older uncommitted work was committed with this work, and `test_team_hooks.py` holds hunks of both. A choice the user made, not rework, but a cost in review | (not rework) |

## 6. Lesson candidates, ranked

1. **chief: relay verifier and auditor findings verbatim.** When a finding goes to the agent that fixes it, paste the finding's block as the reviewer wrote it, with its paths and lines. Never retype or shorten evidence. If the fixing agent needs the exact output of a command, the brief names the command for it to run (as fix round 2 finally did). Target: `chief.md` §Briefs and the B1 rule in `briefs.md` ("copy, do not retell" covers findings too). Evidence: batch 1 loop 2 FAIL, a major introduced by the brief itself, minutes after B1 landed. Recurring (wrong path in a brief: R6, R8, R15, now R16).
2. **chief: when a change creates or edits a security control (a scanner, a guard hook, a CI gate), run `security-auditor` in parallel with verifier loop 1, not after the verifier.** Send both reviews' findings to the fixer in one round. Target: `chief.md` line 37 (the risk-area row) and the team-change pipeline. Evidence: 3 medium findings after two verifier PASS loops; the security fix round took loop 3. R4 had the auditor before the verifier gate, and it caught 6 issues.
3. **chief, and a check: read the agent's token figure before every resume; at 150k or more, start a fresh agent with a brief.** Better as a check than a prompt rule: B2 or R1 (batch 3) could block a SendMessage to an agent whose last usage line is at 150k or more. Target: `chief.md` (L30), and the batch 3 hook spec. Evidence: 5 resumes over 150k in batch 1 (up to 243k); 9 runs over 150k in all.
4. **tool: one command for the Team checks.** Add `docs/agents/tools/team_checks.py`, which runs `TEAM_CHECKS` from `test_team_hooks.py` in order and prints each exit code. The chief, makers and CI call it instead of a hand-written loop, and MH15 stays the lockstep test. Target: improver (batch 5), `checks.md` check:team. Evidence: 2 quoting failures in one session.
5. **chief: a gate in a brief names the current gate command, read from `checks.md` when the brief is written, not one remembered from an earlier round.** When a fix round changes what a check prints or which script holds the baseline, the same round updates `checks.md`, and every brief written later cites the check id (`check:hygiene`), not a raw command. Target: `chief.md` §Briefs (`Checks:` ids only), `briefs.md`. Evidence: the implementer's stop at the pre-commit gate, and the two doc-gap runs (rework 7).
6. **improver (proposal author): a proposed check is run on the current tree before it is proposed, and its known hits are listed in the proposal.** Target: `improver.md` propose step. Evidence: batch 1 loop 1 major. This is the L9 family (an unprobed tool claim), applied to the team's own checks.

## 7. Recurring

Recurring problems come first.

- **Wrong path in a brief: recurs, 4th time (R6, R8, R15, now this retro).** L12 held on its letter: output files were inside prefixes and in the right tree. This time the wrong paths were evidence relayed from a verifier finding, a form L12 and B1 do not cover. Candidate 1. L12 recurred in spirit; it needs the "relay verbatim" clause.
- **Agents over 150k / resume past the limit: recurs (R11 watch list: tester 201k, designer 218k, verifier 228k; now 9 runs over 150k).** L30 says to resume only below about 150k. It was broken five times in batch 1 and applied at batch 2. L30 recurred. With two retros now, L40 asks for a check: candidate 3.
- **Unprobed tool or tree behaviour (L9 family, 6x or more in memory): recurs** as check:hygiene that could not pass (rework 2). L9 held for the CI claims (C1 to C10 marked `unverified`, V1 caught two slips), so the gap is only in the improver's own candidate checks. Candidate 6.
- **Security findings arriving after verifier loops: seen before as the opposite.** R4's auditor ran before the verifier gate and caught 6 issues ("re-audit after fixes" is in Fixed). Here the auditor ran after two PASS loops, and the cost was one fix round and loop 3. Candidate 2.
- **Shell commands that break on paste or quoting (R14 MS1, R15 twice, now the chief's own loop twice).** L36 covers commands for the user to paste, not the chief's own loops. A new form of a recurring problem. Candidate 4.
- **Held:** L4 (a yes before the push), L31 (quoted approvals), L33 (red records in all three rounds), L17 and I1 (the implementer's stop format, on first use), L39 and E1 (the chief chose (a) and recorded it; it left S6 to S8, which are security, to the user), L18 (12 findings in batch 1 loop 1), L2 (absence shown by `leak_check.py` and `hygiene.py`; no agent's return quoted in the chief's messages reports a hook denial).
- **New this run:** a check's gate command going stale inside one pipeline (rework 4 and 7); a commit series in which only the last commit passes the checks.

Recurring problems not yet in `lessons.md`: relaying findings verbatim (the 4th "wrong path in a brief", in a form no lesson covers); the auditor's order for security controls; a one-command runner for the Team checks. The improver should run (L31's last clause, L40's check rule).

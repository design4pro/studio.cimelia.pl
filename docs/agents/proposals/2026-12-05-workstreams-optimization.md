# Proposal 2026-12-05: workstreams optimization (briefs, run record, loops, metrics)

Phase: batch 1 (B1, C1, E1, I1, O1) and batch 2 (P1, X2, L1, M1 retro mode) applied 2026-12-05 (Apply record at the end); batch 2's CI lines are in `.github/workflows/ci.yml` on `chore/team-move-lessons` (the deployer's change, not yet run in CI: claims C1–C10 in `ci-lines.md` §5); batches 3–5 and U4 are proposed, not applied. Asked by the user (via the chief): study the agent-workflow changes in money-tracker.online, Factory Workstreams and humanlayer/skills, find our weak points, propose an optimization.

Diffs and candidates are in `docs/agents/proposals/2026-12-05-workstreams-optimization/`:
`agents.diff` (prompt hunks), `docs.diff` (README, OPTIMIZATION.md), `CLAUDE.diff` (U4, for the user), `briefs.candidate.md`, `checks.candidate.md`, `templates/plan.md`, `templates/run.md`, `hooks-spec.md` (R1, B2, probe rows T40–T43), `tools-spec.md` (P1, X2, L1, M1, Q1).

Sources read: `.claude/agents/*.md`, `CLAUDE.md`, `docs/agents/{README,chief-playbook,lessons,OPTIMIZATION}.md`, `docs/agents/proposals/2026-12-04-optimization.md`, `.claude/settings.json` (keys only), `.mcp.json`, `.github/workflows/ci.yml`, `.claude/hooks/verifier-gate.py`, the 15 retros' Metrics and Recurring sections, two retros in full (step 6, steps 7–9), the heads of the big plans. money-tracker.online (read-only): `docs/agents/SDLC.md`, `docs/agents/templates/{spec,run,findings}.md`, `.claude/skills/agent-handoff/{briefs,checks}.md`, `.claude/skills/agent-ops/SKILL.md`, `agent-docs.mjs` (decay logic), `docs/agents/LEARNINGS.md`, `CLAUDE.md`. humanlayer: `build-iterated-agentic-loop` SKILL.md. Factory Workstreams: the chief's researcher summary only (not re-read).

## 1. Weak points

| W | Weak point | Verdict | Evidence |
|---|---|---|---|
| W1 | Briefs lose context (rows, sections, paths), causing FAIL loops | **confirmed**, the costliest | `docs/retro/2026-12-05-team-into-studio-steps7-9.md` §5 rows 1 and 3 (brief cited §3.1, §3.10, §3.11, §4.1 but not §3.9 "who writes where"): 2 of 3 majors, loops 2–3, 2 user-run moves, the cap stop. §7: "wrong path in a brief", third time (R6, R8, R15). Step 6 retro §5 rows 1, 2, 8 (real paths, a secrets-quote request, a missing table line, all brief errors). The brief rules are prompt-only: `chief.md` lines 57–68; L12 is enforced only for prefixes, not trees (`lessons.md` L12) |
| W2 | No durable run state: returns, loop counter, findings live in chat | **confirmed** | steps 7–9 retro line 3 ("verifier returns are not saved as files"), line 44 ("Other deployer fix rounds: not given"); step 6 retro §3 ("four teammates unreported"); `chief.md` line 92 makes the chief paste every return whole; the 3-loop count exists only in the chief's context (`chief.md` line 84) |
| W3 | Plans mix contract, progress and appendix; 500–845 lines | **partly confirmed** | Size: `studio-domain-switch.md` 845, `bead-designer-phase-1-catalog.md` 676, `bead-designer-phase-2b.md` 557, `move-team-into-studio.md` 500, `studio-staging.md` 500. The split rule exists (L13, `planner.md` line 47) but nothing checks it. Progress is a small share (domain switch: status and changelog are lines 3–46 of 845); the growth is revision accretion (§3.14–§3.17 "new in rev 3/4"). So: enforce size and shape, keep one plan file (no three-file split) |
| W4 | Every verifier loop is a full re-review; cap often hit; unrelated findings widen scope | **confirmed**, with a correction | Loops per pipeline from retro Metrics: 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 1, 0: the cap was hit in 4 of 13 (fix-import, phase 1, deploy A, steps 7–9). Steps 7–9: 90k → 100k → 108k per loop. `chief.md` line 77 requires a full re-check. Step 6 loop 2 had only a pre-existing minor. **Correction:** a diff-only loop 2 would *not* have found the steps 7–9 location majors (they existed at loop 1). The fix is an exhaustive loop 1 (hand-off check always on) plus delta later loops |
| W5 | Prompt-only lessons recur; lessons grow with no decay | **confirmed** | `lessons.md` L9 "none: recurred 8 times" (prompt only), L18 the same (now partly enforced by `coverage.py` and the gate). No Review-by date has come due (earliest 2027-01-04), so the decay rule has never run; nothing counts which lessons retros still need |
| W6 | No cross-pipeline metrics | **confirmed** | `OPTIMIZATION.md` G8; `docs/retro/2026-12-04-studio-staging.md` lines 38–39 and step 6 line 33 ("not given"); P5 (`docs/retro/metrics.md`) never applied: the file does not exist |
| W7 | Nothing tracks what waits on the user or what runs in parallel | **confirmed** | steps 7–9 §3: 31 of 118 min was user wait; open user items (U1, U2, H1, H6 …) are spread over 5 proposals and the improver's memory; no list or WIP limit exists |
| W8 | Repeated findings do not become checks | **confirmed** | Home paths: R5, step 6, steps 7–9 (the verifier greps by hand, `verifier.md` line 28). Secrets names in verification greps: 4 times (steps 7–9 §7). `leak_check.py` exists but CI's `Team checks` step runs only `team_map.py` and `test_team_hooks.py` (`ci.yml` lines 47–50) |
| W9 | `OPTIMIZATION.md` draft half-applied and stale | **confirmed** | line 1 "DRAFT — paused"; line 7 "the root stays unversioned" (false since the move); `docs/agents/README.md` line 26 says settings has no `ask` list, while it has 17 entries. Status of each item: O1 below |
| W10 | (new) Procedures are duplicated across prompts | **new** | sweep: `chief.md` line 86 and `verifier.md` line 26; hygiene: `chief.md` line 66, `verifier.md` line 28, L1, L2; clean install: `verifier.md` line 16. Each copy drifts and costs context on every run |
| W11 | (new) The user is asked about reversible choices | **new** | step 6 retro §3: 4 user interventions, 2 of them option picks (F5, F3) and one either/or asked twice; `2026-12-02-fix-import-url-guard.md` line 47: "The user took the default answer to every question" |

## 2. Items

Effort estimates are rough; token effects are estimates from the steps 7–9 numbers unless marked measured. "Enforced" means a script, test or hook fails when the rule is broken.

### B1. Brief fields per role (W1, W10) — batch 1
- **Problem:** a brief's completeness depends on the chief's memory of a 12-line rule block; the step that failed (steps 7–9) had every rule written and still left out the row.
- **Change:** new `docs/agents/briefs.md` (`briefs.candidate.md`, adapted from money-tracker `agent-handoff/briefs.md`: role rows, `STATUS: blocked — missing <field>`; adds humanlayer's neutral research question as the researcher row). `chief.md` §Briefs gets labelled fields, a `Writes:` field that carries the plan's row verbatim and a `Checks:` field (`agents.diff`, B1 hunks). README Files list (`docs.diff`).
- **Enforcement:** prompt in batch 1; enforced by B2 (labels, `Writes:` against the plan table). The "blocked — missing" return is U4 (`CLAUDE.md`).
- **Expected effect:** steps 7–9's loops 2–3 and two deployer fix rounds came from one missing row: about 208k verifier tokens (measured) plus the fix rounds (not given), two user moves and about 45 min. Briefs shrink where `Checks:` replaces pasted procedures.
- **Risk:** a longer template for Trivial work; mitigated by `none` values.
- **Overlap:** none in OPTIMIZATION.md; extends L12.

### B2. Brief gate hook (W1, W5, W8) — batch 3, user applies
- **Problem:** L12 and L2 are prompt-only at the brief; the `restrict-paths.sh` hook sees a wrong tree as valid.
- **Change:** `.claude/hooks/brief-gate.py` replaces `verifier-gate.py` (keeps all its cases) and blocks a team brief that lacks a field, whose `Writes:` does not match the plan's who-writes-where row, that would start a 4th verifier loop without `Loop override:`, or that names secrets files. Spec and 8+ test cases: `hooks-spec.md` §B2.
- **Enforcement:** hook (fails closed), cases in `test_team_hooks.py` run by CI.
- **Expected effect:** the steps 7–9 brief would have been blocked before the deployer ran (0 tokens). L2's four lost calls (steps 7–9 §7) become one blocked brief each.
- **Risk:** risk area (team guards): plan, red-first tests, `security-auditor`. False blocks on free-form briefs; the `none` value and the team-agent filter limit them.
- **Overlap:** supersedes the brief part of OPTIMIZATION R10; uses H10's fail-closed setting.

### C1. Check ids (W10, W1) — batch 1
- **Problem:** procedures are copied into prompts and briefs and drift (W10).
- **Change:** new `docs/agents/checks.md` (`checks.candidate.md`, adapted from money-tracker `checks.md`: When/By/Run/Evidence per id; ids for our own procedures: gate, clean-install, coverage, probe-guards, hygiene, sweep, handoff, ui, before-router, i18n, team). `verifier.md` steps 3, 5, 6 point at ids; `check:hygiene` and `check:handoff` always run in loop 1. `chief.md` lines 66 and 86 shrink to the id (`agents.diff`).
- **Enforcement:** prompt; each id's Run is a script where one exists (`coverage.py`, `leak_check.py`, later `hygiene.py`).
- **Expected effect:** about 10 prompt lines fewer in `chief.md` and `verifier.md`; `check:handoff` in loop 1 would have caught the steps 7–9 location majors in loop 1 (that retro §6 candidate 2).
- **Risk:** one more file to open; the verifier reads only the ids it runs.
- **Overlap:** none.

### E1. Decide reversible choices, ask only for the listed classes (W11, W7) — batch 1
- **Problem:** option picks go to the user (W11).
- **Change:** a **Decisions** paragraph in `chief.md` (adapted from money-tracker `SDLC.md` §Escalation): reversible in-scope choices take the recommendation, recorded in the next brief and the report; the user is asked for scope/criteria/non-goal changes, production, irreversible or spending actions, security, data risk, a 4th loop (`agents.diff`, E1).
- **Enforcement:** prompt.
- **Expected effect:** fewer round trips (step 6: 2 of 4 interventions); no effect on production yeses (L4 unchanged).
- **Risk:** a wrong default; limited to reversible, in-scope choices, and reported.
- **Overlap:** none. Needs the user's agreement (open question 4).

### I1. Implementer stop format (W1) — batch 1
- **Change:** `implementer.md` Return: `STOPPED at <step>` with Expected / Found / Why this matters (humanlayer `implement_plan`) (`agents.diff`, I1).
- **Enforcement:** prompt. **Effect:** a stop the chief can turn into a plan fix without a second read. **Risk:** none. **Overlap:** none.

### O1. Close the OPTIMIZATION.md draft (W9) — batch 1
- **Change:** a superseded banner on `OPTIMIZATION.md` line 1 and the stale `ask` sentence in `README.md` line 26 (`docs.diff`). Status of every 2026-12-04 item:

| Item | Status | Here |
|---|---|---|
| H6 `ask` for production | partly: MCP writes asked (L34); production Bash commands not | carry to batch 5 (user) |
| H7 `guard-git.py` | open | carry to batch 5; its tests use pre-move paths, so a new propose round refreshes them |
| H8 `protect-config.py` | drop: team config is versioned now (history, PR review, CI `Team checks`) | re-propose only on a retro showing an unreviewed config write |
| H9 `tree-lock.py` | open (L5 prompt-only, 4 recurrences) | carry to batch 5, after its probe O3 |
| H10 fail closed | open | carry to batch 5; B2 follows the same rule |
| M1 pin MCP servers | **applied** (`.mcp.json`: `shadcn@4.23.1`, `@playwright/mcp@0.0.86`; MH12) | done |
| X1 + P6 build on PRs | open (`ci.yml` runs no build) | carry to batch 5 |
| U3 `CLAUDE.md` rewrite | superseded by the move's `CLAUDE.md` (33 lines) | U1 (team-move retros) and U4 remain |
| P1 implementer path hook | open (README: "anything") | carry to batch 5 |
| P2 Cloudflare tools | open: subagents deny only `execute`; whether `d1_studio`, `usage_alert`, `submit_feedback` change state is `unverified` | carry: probe row first |
| P3 implementer trees and commits | drop: `CLAUDE.md` CI and deploy rules cover the base; no retro since asks for more | — |
| P4 refactor pipeline | drop: no retro needed one | — |
| P5 `metrics.md` | merged into M1 (a script, not a file) | M1 |
| P7 README `ask` sentence | here | O1 |
| D1 `git-workflow.md` | drop: `CLAUDE.md` "CI and deploys" holds base branch and merges | — |

- **Enforcement:** none needed. **Effect:** one place for open team items. **Risk:** none.

### P1. Plan template and `plan_lint.py` (W3, W5/L9, W1) — batch 2
- **Problem:** L13 (split over 500 lines) and L9 (`unverified` claims carry an id) are prompt-only and broken (W3); the who-writes-where table has no fixed shape a gate can read.
- **Change:** `docs/agents/templates/plan.md` (`templates/plan.md`: status ≤ 5 lines, revision notes last, fixed who-writes-where columns, AC ids never renumbered). `docs/agents/tools/plan_lint.py` (`tools-spec.md` §P1: size for changed plans, sections, status length, AC ids stable against the base, the table when a step names a second tree, an id on every `unverified`; `--brief` mode used by B2). `planner.md` hunks (`agents.diff`, P1). CI: one line in `Team checks` (deployer or user).
- **Enforcement:** script in CI (`--changed`, so old plans are grandfathered until touched) and inside B2.
- **Expected effect:** briefs cite smaller files; the verifier reads less (its inputs are AC and Tests sections). L9 gets its first mechanical check after 8 recurrences.
- **Risk:** churn in active plans when touched; mitigated by `--changed`.
- **Overlap:** none. Not adopted: money-tracker's frozen spec plus separate run file per task, see §3.

### X2. `hygiene.py` in CI (W8) — batch 2
- **Change:** one script for home paths, binaries and `leak_check.py --repo`, with a reasoned baseline file for the 5 known hits in `e2e/staging/` (`tools-spec.md` §X2); `check:hygiene` points at it; one CI line.
- **Enforcement:** CI. **Effect:** the verifier's hand grep (`verifier.md` line 28) and the makers' greps become one command; a home path fails the PR, not loop 1. **Risk:** false hits from docs quoting a path form; the baseline holds reasons. **Overlap:** L1's prompt part (its Review-by can then drop the prompt part).

### L1. `lessons_lint.py` and citation decay (W5) — batch 2
- **Change:** `tools-spec.md` §L1 (shape check; `--due`; `--stale N`: prompt-only rows no recent retro cites, adapted from money-tracker `agent-docs.mjs --stale`; `--enforce`: prompt-only rows recurred ≥ 3 times). `retro.md` cites L-ids in Recurring; `improver.md` step 2 prefers a check for recurring problems and step 3 runs the lint (`agents.diff`).
- **Enforcement:** script (CI for shape; the improver for the listings).
- **Expected effect:** L9 and L18 are listed for enforcement on every propose round until they have a check; rows no retro needs leave the prompts.
- **Risk:** citations need a few retros before `--stale` means anything; it reports, it never deletes.
- **Overlap:** replaces the manual Review-by pass in `improver.md` step 3.

### M1. `metrics.py` (W6) — batch 2 (retro mode), batch 4 (run-record mode)
- **Change:** `tools-spec.md` §M1: reads run records and, for older work, the retros' Metrics tables; prints per-pipeline loops, cap hits, majors first seen in loop ≥ 2, brief-caused rework, tokens, runs over 150k, with breach rules (adapted from money-tracker `agent-ops/metrics.mjs`). `retro.md` uses it and classifies rework causes (`agents.diff`).
- **Enforcement:** script; breaches feed the improver's trigger.
- **Expected effect:** "not given" disappears once R1 records tokens; the improver sees trends instead of 15 separate tables.
- **Risk:** parsing old retro tables is fuzzy; reports "unparsed" instead of guessing.
- **Overlap:** merges OPTIMIZATION P5 and G8.

### R1. Run record hook (W2, W6, W7) — batch 3, user applies
- **Problem:** W2.
- **Change:** `.claude/hooks/run-ledger.py` writes `docs/runs/<slug>/` (git-ignored): every brief and return verbatim (home prefix scrubbed), a `run.md` (`templates/run.md`) with loop count, last verdict, stage, waiting-on-user and an append-only findings table (ids F<loop>.<k>, decisions from the next brief's `Open:` line). Spec and tests: `hooks-spec.md` §R1. Chief and retro hunks marked [after R1] in `agents.diff`; README line in `docs.diff`; `CLAUDE.md` pointer in U4.
- **Enforcement:** hook (fails open: it records; the cap lives in B2).
- **Probes first:** T40–T43 (`hooks-spec.md`): the hook depends on `SubagentStop` input fields and transcript usage, all `unverified`. If T40 is refuted, the fallback is to let the verifier write its return to `docs/runs/` only (a wider write path: the user's call, open question 6).
- **Expected effect:** the retro brief drops pasted returns (3 verifier returns in steps 7–9); tokens are always recorded; the loop count survives context summaries and session changes. Adapted from money-tracker `templates/run.md`, written by a hook instead of by agents, because our chief and verifier cannot write files.
- **Risk:** risk area (hooks). Raw briefs may hold paths: git-ignored and scrubbed. A worktree session keeps its own `docs/runs/`.
- **Overlap:** none.

### K1. Persisted loop cap and fix/defer decisions (W4) — batch 3
- **Change:** `chief.md` line 84 (`agents.diff`, K1): decide each finding fix or defer (pre-existing or unrelated findings are deferred to the retro brief, adapted from money-tracker `findings.md`); a brief-caused finding is fixed in the brief; the count comes from `run.md`; B2 blocks a 4th loop without the user's words.
- **Enforcement:** hook (B2 part 4). **Effect:** the cap holds across context summaries; unrelated findings stop widening a change. **Risk:** a deferred finding is forgotten; the retro brief carries it and `status.py` lists open runs. **Overlap:** OPTIMIZATION R15 (3 loops per gate) is the same cap; this enforces the verifier part. We keep 3 loops (= 1 assessment + 2 repairs, money-tracker's budget).

### D1. Delta re-review from loop 2 (W4) — batch 4, after R1
- **Change:** `verifier.md` §Later loops and the return's `Reviewed:` line; `chief.md` line 77 (`agents.diff`, D1). Loop 1 stays exhaustive (C1 makes hand-off and hygiene always-on). From loop 2: rerun every check, check the open findings, review only the diff since the last review point, re-check the criteria that diff touches; older problems are still reported as `missed in loop 1` (a major still fails); pre-existing ones are reported with `defer`.
- **Enforcement:** prompt; the review point is recorded by R1; `metrics.py` counts `missed in loop 1`.
- **Expected effect:** loop 2 and 3 cost about half of loop 1 (estimate: 100–108k → 50–60k in steps 7–9 terms).
- **Risk:** a regression outside the diff that the checks miss; mitigated by running all checks and the full suite each loop. The review point depends on T43 or on WIP commits (open question 1).
- **Overlap:** none.

### Q1. `status.py` and a WIP cap (W7) — batch 4
- **Change:** `tools-spec.md` §Q1 (open runs, stage, loop, last verdict; proposals without an apply record; "Needs the user directly" items; waiting-on-user lines). `chief.md` Reporting: run it at session start, at most 2 open pipelines, a `Waiting:` brief line (`agents.diff`, Q1). Adapted from Factory's task ledger (`todo → in_progress → in_review`) and the humanlayer/Factory WIP cap of 1–2 open PRs per loop.
- **Enforcement:** script (read-only); the cap is prompt. **Effect:** one list of what waits on the user. **Risk:** stale runs show as open until a PASS or done; `status.py` shows their age. **Overlap:** none.

## 3. Not adopted

| From | What | Why not |
|---|---|---|
| money-tracker | Three files per task (frozen spec, run, findings) written by agents | Our chief and verifier cannot write; the hook writes one run folder instead (R1). Plans stay one file with a lint (P1) |
| money-tracker | AC frozen before implementation | Our plans are revised by verifier findings before code is done (L17). P1 keeps AC ids stable and needs a recorded decision for a change instead |
| money-tracker | 2 repair cycles | Same as our 3 loops (1 assessment + 2 repairs). Kept at 3 until `metrics.py` shows otherwise |
| money-tracker | Each state change is a commit; PASS bound to a head SHA | Commits need the user's ask here (`chief.md` line 89). Open question 1 |
| money-tracker | `<important if>` blocks in `CLAUDE.md` | Ours is 33 lines with one short rule list; money-tracker's verifier found triggers that would not fire. No gain worth the risk now |
| money-tracker | Reviewers in their own worktrees and ports per role; `worktree.mjs` | One session changes this checkout (`CLAUDE.md`); ports per agent already exist (L6). Revisit with H9 |
| money-tracker | Agents merge low-risk PRs into `develop`; `guard.mjs` merge gate | Only the user merges here (`CLAUDE.md`). H7 covers destructive git |
| money-tracker | `sdlc-state.mjs` executable model of the rules | Costly to keep in step with the prompts; the hook tests already exercise the enforced rules |
| Factory | `tasks/<id>/task.json` JSON ledger, never deleted | A markdown run record read by scripts does the same job in one checkout |
| Factory | Orchestrator-owned shared folder for all notes and handoffs | We have it: `docs/plans/`, `e2e/`, hand-off files under prefixes (L12) |
| Factory | PR auto-fix routing, cron/webhook automations | Subagents are not long-lived; the chief resumes owners with SendMessage already. No agent runs in CI, by choice (no secrets in Actions for agents) |
| humanlayer | `build-iterated-agentic-loop`: an agent in GitHub Actions per loop with a memory file | Needs an API key in CI and an autonomous PR author; out of scope for a user-merged single-checkout team |
| humanlayer | RPI with 7 numbered artifacts per slug, each phase in a fresh context | Our subagents already give each phase a fresh context; 7 files per task is more than our plans need. Adopted parts: neutral research questions (B1), the stop format (I1) |
| humanlayer | Checkboxes in the plan that the implementer ticks | The implementer would edit the plan; progress belongs in the run record (R1) |
| humanlayer | Detection-pattern files per review comment | Covered more cheaply by `lessons_lint.py --enforce` and `improver.md` step 2 (a check for each recurring problem) |

## 4. Rollout

Each batch applies alone; later ones only add to earlier ones.

| Batch | Items | Who applies | Depends on |
|---|---|---|---|
| 1 | B1, C1, E1, I1, O1 | improver (prompts and docs) | nothing. **Recommended first** |
| 2 | P1, X2, L1, M1 (retro mode) | improver writes the scripts with red-first tests; one CI line each by `deployer` or the user | batch 1 for the check ids (soft) |
| 3 | R1, B2, K1 | the user (hooks, settings, `.gitignore`), as a risk-area plan with `security-auditor`; improver applies the [after R1] prompt hunks | probes T40–T43 (tester), P1 (`--brief` mode) |
| 4 | D1, Q1, M1 (run mode) | improver | batch 3 |
| 5 | H6 rest, H7, H9, H10, X1 + P6, P1 (implementer hook), P2 | a new propose round with refreshed paths, then the user | none of the above |

After each batch: `python3 -I docs/agents/tools/team_map.py --write` then `--check`, `lessons.md` rows (Team process, Planning), and the next retro checks the numbers in M1.

## 5. Needs the user directly (`CLAUDE.md`)

- **U4** (`CLAUDE.diff`): a "Run records" pointer on line 5 (only once R1 lands) and a working rule: a brief that lacks a field the role needs gets `STATUS: blocked — missing <field>` back. Independent of the pending U1 diff (`proposals/2026-12-05-team-move-retros/U1-claude-md.diff`).

## 6. Open questions for the user

1. Review point for delta loops (D1): allow WIP commits on the task branch before each verifier loop, or use `git stash create` (no commit, probe T43)?
2. Loop cap: keep 3 (recommended until metrics exist) or lower to 2?
3. Run records: git-ignored local state (recommended), or committed on the task branch after a scrub?
4. E1: may the chief take the recommended option for reversible in-scope choices without asking?
5. WIP cap: at most 2 open pipelines at once?
6. If probe T40 fails: may the verifier write its own return to `docs/runs/` only (a wider write path)?

## Apply record

2026-12-05, batch 1. The user's words, relayed by the chief after it showed this proposal with batch 1 named as B1, C1, E1, I1, O1: "Apply batch 1".

| Item | Status | Notes |
|---|---|---|
| B1 | applied, partly | `chief.md` §Briefs hunks; `docs/agents/briefs.md` from `briefs.candidate.md` without the later-batch parts: the `CLAUDE.md` U4 pointer, the verifier row's `Reviewed:`/`Open:` (D1, K1), the retro row's `Run:` folder (R1), the brief-gate sentence (B2). README Files line, without the `templates/` part (P1, batch 2). Lessons L12 |
| C1 | applied | `docs/agents/checks.md` from `checks.candidate.md` (header line only changed); `chief.md` lines 66 and 86; `verifier.md` steps 3, 5, 6. `check:hygiene` names `hygiene.py` with its fallback until X2. Verifier loops 1–2: `checks.md` header now says which copies moved and which remain; hygiene fallback restored (cookies, tokens, binaries only when the plan asks); known-hits line with the 5 `leak_check.py` `HIT` locations and the HIT evidence rule; `verifier.md` return shape gained the `Check ids:` line. New L38 |
| E1 | applied | `chief.md` **Decisions** paragraph before §Gates. The user approved E1 with "Apply batch 1", which the chief sent after showing a batch list that named E1. Verifier loop 1: "only" limited to choices that can be undone; existing required asks kept. New L39 |
| I1 | applied | `implementer.md` Return. Lessons L17 |
| O1 | applied | `OPTIMIZATION.md` line 1 banner; `README.md` line 26. Log row only |

Batch-2 follow-up (from verifier loop 1): full copies of check procedures remain in `deployer.md` lines 45 and 47, `planner.md` line 50, `tester.md` line 39; point them at `checks.md` ids in batch 2.

Not applied: batches 2–5 and U4. Checks: `team_map.py --check`, `test_team_hooks.py` (results in the improver's return).

2026-12-05, batch 2. The user's words, relayed by the chief after it reported batch 1 and asked "move on to batch 2, the CI scripts (P1, X2, L1, M1)?": "Start batch 2".

| Item | Status | Notes |
|---|---|---|
| P1 | applied, partly | `docs/agents/templates/plan.md` from `templates/plan.md` (header comment rewritten; the `docs/runs/` status sentence dropped until R1; the §7 placeholder gets example ids so the template itself lints clean). `docs/agents/tools/plan_lint.py` to `tools-spec.md` §P1, with `--brief` for B2. `planner.md` both hunks, without "and the brief gate compares them" (B2, batch 3). Departures from the spec: a plan with a `## Parts` heading is a split index and needs only Goal; the plan's own `P-n` ids count as claim ids (the staging plans use them); `--changed` also reads uncommitted and untracked plans locally; a base git cannot resolve exits 2 with a message. Lessons L13, L9 |
| X2 | applied | `docs/agents/tools/hygiene.py` and `hygiene-baseline.txt`: the 5 `leak` hits in `e2e/staging/` and 2 `home` hits (fake paths in `test/deploy-scripts.test.ts:214` and `proposals/2026-12-04-team-into-studio/test_move_team.py:110`), each with its reason. The regex needs a name after the prefix, so `checks.md`'s quoted `'/Users/'` and `/Users/<name>` placeholders are not hits and need no entry. `checks.md` check:hygiene now runs the script; its known-hits list moved to the baseline; check:team lists the new scripts. Lessons L1, L38 |
| L1 | applied | `docs/agents/tools/lessons_lint.py` to §L1; `improver.md` steps 2 and 3; `retro.md` step 7 (L-id citations). `--stale` counts L-ids only inside a retro's Recurring section (older retros use `L58` for line numbers). Departure: "Review by" also accepts `when <event>` (L7), and a bare `none` is a warning, not an error (L34), so the plain form passes on today's file with L4 untouched; the next propose round should give L34 a reason. New L40 |
| M1 | applied, partly (retro mode) | `docs/agents/tools/metrics.py` (retro mode; run mode, brief-gate blocks and user wait wait for R1/B2). `retro.md` steps 3 and 5; step 3 keeps "the brief lacks" instead of "neither the run folder nor the brief". Not applied: the `retro.md` Inputs hunk (run folder, R1). Lessons L32 |

Not applied by the improver in batch 2: the CI lines (`ci-lines.md`, applied by the `deployer` later, see the row after the fix round; the lockstep `TEAM_CHECKS` hunk was applied in the fix round below), the de-duplication of the check copies in `deployer.md`, `planner.md`, `tester.md` (the batch-1 follow-up above), and B2, R1, K1, D1, Q1, U4.

**Red record (L33).** `docs/agents/tools/test_team_tools.py`, 44 tests. Written first and run before any script existed: `Ran 44 tests`, `FAILED (failures=44)`. After the scripts: `Ran 44 tests`, `OK`. Mutations, one per script, each restored: `plan_lint.py` `MAX_LINES = 5000` → `test_touched_big_plan_fails_on_size` red; `hygiene.py` home regex on `/Nope/` → `test_home_path_reported_without_text` and `test_baseline_hits_pass_and_stale_entries_are_noted` red; `lessons_lint.py` `--enforce` at n >= 1 → `test_enforce` red; `metrics.py` cap at 4 → `test_json_values` red. After restore: `OK`.

**CI form on this tree** (2026-12-05, working tree of `chore/team-move-lessons`; HEAD = `origin/develop`, so only uncommitted and untracked files differ):
```
$ python3 -I docs/agents/tools/test_team_tools.py          -> Ran 44 tests ... OK (exit 0)
$ python3 -I docs/agents/tools/lessons_lint.py             -> docs/agents/lessons.md:52: warning: L34: "Review by" is `none` with no reason
                                                              lessons_lint: 40 rows, 0 error(s), 1 warning(s) (exit 0)
$ python3 -I docs/agents/tools/plan_lint.py --changed --base origin/develop
                                                           -> skipped: docs/plans/probes.md
                                                              plan_lint: 1 plan(s), 0 error(s), 0 warning(s) (exit 0)
$ python3 -I docs/agents/tools/hygiene.py --base origin/develop
                                                           -> 7 `known` lines, then hygiene: ok (exit 0)
$ python3 -I docs/agents/tools/team_map.py --check         -> team map: in sync
$ python3 -I docs/agents/tools/test_team_hooks.py          -> Ran 55 tests ... OK
```
The plain form of `plan_lint.py` on all 14 live plans reports 39 errors in old plans (`plan_lint: 14 plan(s), 39 error(s), 0 warning(s)`, re-run 2026-12-05 in the fix round; the first count, 53, was wrong) (status blocks of 12–65 lines, `unverified` without an id, one missing retro row in `move-team-into-studio.md`): grandfathered by `--changed` until a plan is touched.

**Fix round (verifier loop 1, 10 minor findings), 2026-12-05.** The user's words, relayed by the chief after it reported loop 1 and asked "Prepare the CI wiring for batch 2 on a new branch, with the 10 minor fixes?": "Prepare CI branch"; then kept on `chore/team-move-lessons`.

| # | Finding | Fix |
|---|---|---|
| 1 | deleted binary reported as `new binary` | `hygiene.py` diff gets `--diff-filter=AM`; test `test_deleted_binary_is_not_a_hit` |
| 2 | non-ASCII plan names dropped by `--changed` | `diff -z` and `ls-files -z`; test `test_non_ascii_plan_names_count` (committed and untracked) |
| 3 | "fetch depth 1 has no origin/develop" stated as fact | wording softened in both docstrings and messages; `ci-lines.md` §1 and new C8 `unverified`. Also: a base with no merge base with HEAD (a shallow history) now exits 2 with `no merge base ...` instead of a traceback; tests `test_no_merge_base_is_explicit` (both scripts) |
| 4 | "53 errors" | re-run: 39 (above) |
| 5 | template names the brief gate (B2) | dropped from `templates/plan.md` |
| 6 | undeclared departures | declared below |
| 7 | `retro.md` `--since` never covers the pipeline; "counts the classes" | step 3 runs `metrics.py` without `--since` until R1; step 5 says it counts the `brief` items |
| 8 | baseline commit for `secret-pipe.test.sh:50-51` | reason lines name f2965d0 for those two and 521ad21 for the p48 probes (`git blame`) |
| 9 | `## 3. Moving parts` treated as an index | `is_index()` matches the heading text `Parts` exactly; test `test_moving_parts_heading_is_not_an_index` |
| 10 | test gaps | tests for the skip list, metrics `limit reached`/`override`, plain-mode `--base`, `leak_check.py` failing (now exit 2 with `hygiene: leak_check.py failed: ...`, was a traceback with exit 1) |

Departures from `tools-spec.md`, declared: (a) `--changed` defaults to `origin/develop`, not `develop`: a CI checkout may have no local `develop` branch (C9, `unverified`). (b) `hygiene.py` compares the merge base with the working tree plus untracked files, not `<base>...HEAD`, so a local run sees uncommitted work; if the CI tree is clean after checkout (C10, `unverified`), the two are the same. (c) `metrics.py` counts majors the findings row gives for loop 2 or later, not majors first seen there: the retros do not say when a major was first seen.

Companion files (finding 10): the skip list stays name-based (`archive/`, `probes.md`, `-probes`, `-research`, `-appendix`). `-rewrites` and `-security` are not added: each has one file, and a broader rule (any `<plan>-<word>.md`) would also skip the part files of a split plan, which must be linted. Instead the template says a companion file ends in one of the three suffixes. `move-team-into-studio-rewrites.md` and `studio-staging-security.md` fail 7 and 9 checks in the plain form; `--changed` grandfathers them, and whoever next touches one renames it to `-appendix` first (follow-up for the planner).

Red record (L33): 9 new tests (53 in all). Before the fixes: `Ran 53 tests`, `FAILED (failures=6)`: the deleted binary, non-ASCII names, `Moving parts`, `leak_check.py` failure, and no merge base in both scripts. The 3 gap tests that pass on the old code were made red by a mutation each, then restored: `skipped()` returns False → `test_skip_list_patterns` red; plain mode ignores `--base` → `test_plain_mode_with_base_checks_ac_ids` red; metrics flag regex on `NOPE` → `test_cap_hit_by_limit_reached_or_override` red; `is_index` by `endswith("parts")` → `test_moving_parts_heading_is_not_an_index` red. After: `Ran 53 tests`, `OK`. `test_team_hooks.py`: `Ran 55 tests`, 1 failure, MH15, only on the 4 `TEAM_CHECKS` lines missing from `ci.yml` (`ci-lines.md` §2, the deployer's change; MH15 is green since that change, row below). CI form on this tree: `plan_lint.py --changed --base origin/develop` → 1 plan, 0 errors (exit 0); `hygiene.py --base origin/develop` → 7 known, `hygiene: ok` (exit 0); `lessons_lint.py` → 40 rows, 0 errors, 1 warning (exit 0); `team_map.py --check` → in sync.

**CI lines (deployer), 2026-12-05.** Under the same "Prepare CI branch".

| Item | Status | Notes |
|---|---|---|
| `ci.yml` | applied by the `deployer` | `actions/checkout` gets `fetch-depth: 0` (`ci.yml:24-29`, with a comment naming `ci-lines.md` §1 and C1, C7, C8); the Team checks step gets the four commands of `ci-lines.md` §2 (`ci.yml:52-59`). Not yet run in CI; C1–C10 stay `unverified` until the first PR run |

**Fix round 2 (security-auditor medium and low findings, verifier loop 2 minors), 2026-12-05.** Under the same "Prepare CI branch". Goal: `hygiene.py` cannot pass with a real secret in the tree.

| # | Finding | Fix | Tests (`test_team_tools.py` unless named) |
|---|---|---|---|
| S1 | `leak_check.py` `KNOWN` skipped a (file, pattern) pair for the whole file | `KNOWN` removed; its 3 files (`.dev.vars.example:2`, `vitest.config.ts:16`, `e2e/staging/probes/p46-headers.sh:59`) are now baseline entries, one line each, with reasons | `LeakCheck.test_former_known_file_is_scanned`, `Hygiene.test_former_known_file_is_scanned` |
| S2 | a baseline entry was `kind path:line` only | a hit is `<kind> <path>[:<line>] <hash>`, kind `home`, `binary`, `large` or `leak:<pattern>`, hash the first 12 hex of the sha256 of the line (binary, large: of the file); never the text. A stale entry exits 1 (last line `hygiene: <n> new, <m> stale`). `--candidates` prints new hits in baseline form without a reason; with `--baseline /dev/null` it lists every hit. Baseline regenerated, reasons kept | `test_swapped_value_on_a_baselined_line_fails`, `test_second_pattern_on_a_baselined_line_fails`, `test_stale_entry_fails`, `test_baseline_hits_pass`, `test_old_baseline_format_is_a_usage_error`, `test_candidates_print_keys_only` |
| S3, V3 | a partial `leak_check.py` run passed: (a) a crash after only known hits, (b) a newline in a file name split a HIT line | (a) `hygiene.py` requires the summary line as the last line, its count equal to the HIT lines, every other line a HIT under the repo prefix, and an exit code that agrees; else exit 2. (b) `leak_check.py` prints names with control characters, spaces and backslashes as `\xNN` (`hygiene.py` escapes `home` and `binary` names the same way) | `test_leak_check_crash_after_a_baselined_hit_is_a_usage_error`, `test_leak_check_summary_count_must_match`, `test_newline_in_a_file_name_is_reported`, `LeakCheck.test_control_characters_in_names_are_escaped`; `leak_check.py --self-test` (an odd name) |
| S4 | text files over 2 MB skipped silently | `leak_check.py` reports a `large-file` hit (line 0, hash of the file); `hygiene.py` calls it `large <path> <hash>`, which needs an entry. Binaries over 2 MB stay with the `binary` kind | `LeakCheck.test_large_text_file_is_a_hit`, `Hygiene.test_large_text_file_needs_an_entry` |
| S5 | JSON keys and lowercase names missed | `assigned-secret` is case-insensitive and takes `["']?\s*[:=]` after the name. No new hits on this tree (probe of old vs new regex over every file git would commit) | `test_json_key_is_a_hit`, `test_lowercase_name_is_a_hit`, `test_short_or_plain_values_are_not_hits`; `--self-test` (a lowercase JSON key) |
| S9 | `plan_lint.py` skip words matched anywhere in the name | only `docs/plans/archive/` as a path prefix, `probes.md`, and the suffixes `-(appendix\|research\|probes).md`. Consequence: `docs/plans/studio-staging-probes-0e.md` is linted when next touched (rename it to `...-0e-probes.md` then; follow-up for the planner) | `test_skip_list_matches_suffix_and_archive_prefix_only`; `test_skip_list_patterns` lost its `x-probes-0e.md` case |
| S10 | `lessons_lint.py` looked up absolute and `..` names | such a name (or one starting `~`) is an error, `is not a repo-relative name`, with no lookup | `test_lives_in_outside_the_root` |
| V1 | unverified CI claims stated as fact | `plan_lint.py` docstring and departure (a) cite C9; departure (b) and `ci-lines.md` §4 cite C10; both added to `ci-lines.md` §5 as `unverified` | — |
| V2 | stale status | Phase line, the "Not applied" line, the MH15 note and `ci-lines.md` §3 updated; the CI-lines row above | — |
| V4 | `in {repo}.` | `in '{repo}'.` in both scripts' base and merge-base messages | the four `missing_base` / `no_merge_base` tests assert it |
| X2 docs | `checks.md` check:hygiene listed only `hygiene: ok` and `hygiene: <n> new` | the entry now names the hit key `<kind> <path>[:<line>] <hash12>`, the `stale baseline entry:` line, every last-line form (`ok` exit 0; `<n> new`, `<m> stale`, `<n> new, <m> stale` exit 1), exit 2 with its stderr causes, and `--candidates`; read from `hygiene.py` `main()` | — |

Red record (L33): 18 new tests (71 in all), written before the fixes: `Ran 71 tests`, `FAILED (failures=23)`: 17 of the 18 new ones (`test_short_or_plain_values_are_not_hits` is a guard that passes on the old code too) and 6 changed ones (`test_leak_reported` and `test_baseline_hits_pass` read the new hit format; the four V4 asserts). `test_leak_check_failure_is_a_usage_error` kept its exit 2 and got the new message text after the fix. Some hygiene reds came from the new baseline format (old code: exit 2); each has a `LeakCheck` twin that was red for the finding itself. After: `Ran 71 tests`, `OK`. `leak_check.py --self-test`: `self-test ok`. `test_team_hooks.py`: `Ran 55 tests`, `OK` (MH15 included). The auditor's `demo.sh` on copies: every case exits 1 or 2 (its old-format baselines are now a usage error).

CI form on this tree (2026-12-05, working tree of `chore/team-move-lessons`), each exit 0: `team_map.py --check` → in sync; `test_team_hooks.py` → 55 OK; `test_team_tools.py` → 71 OK; `lessons_lint.py` → 40 rows, 0 errors, 1 warning; `plan_lint.py --changed --base origin/develop` → 1 plan, 0 errors; `hygiene.py --base origin/develop` → 10 `known`, `hygiene: ok`.

Batch 5 candidates from the security review (not in this round; the auditor's reasons, paraphrased):
- **S6. Scan the added lines of the PR's commits.** `hygiene.py` reads the tree as it is now, so a secret added in one commit of a PR and removed in a later one passes, yet stays in the history that the merge brings in.
- **S7. CODEOWNERS plus a required code-owner review** for `docs/agents/tools/`, `hygiene-baseline.txt` and `.github/`. The scripts and the baseline gate deploys, and the same PR that adds a secret can add its baseline entry or weaken a script; a required owner review makes that a second person's decision. Branch protection is the user's setting.
- **S8. `--base ${{ github.event.before }}` on push runs.** On a push to `develop` the base `origin/develop` is HEAD itself (C3), so the binary check sees an empty diff; the previous tip of the pushed branch gives the pushed range.

Batch 5 candidates left open by verifier loop 3 (PASS) and the security re-audit (RISK low), all minor:
- **V3-1.** `hygiene.py:95-99`: a file it cannot read raises an uncaught `PermissionError` (traceback, exit 1) where the contract says exit 2 with one stderr line. It fails closed, so nothing passes. Fix: catch `OSError` in `main()` and exit 2 with one line.
- **V3-2 / A2-3.** `leak_check.py:29-30`: `assigned-secret` misses camelCase and hyphenated names (`apiKey`, `api-key`, `x-api-key`) and `Authorization: Bearer <token>`. Fix: `API[_-]?KEY` in the name group plus a bearer pattern, with one test per form.
- **V3-3.** `metrics.py:110-125`: a total whose text says "not given" for some runs is read as a full total, which hides the "total not given" breach. Fix: report such a total as partial.
- **V3-4.** `test_team_tools.py:630-636`: `test_lives_in_outside_the_root` has no case for a name starting `~`. Fix: add it.
- **A2-1.** `hygiene.py:108-109` and `leak_check.py:62-63`: a binary whose name holds a tab is dropped by `split("\t")`, and a binary over 2 MB is never scanned. Fix: `split("\t", 2)`; report every file over 2 MB, binary or not.
- **A2-2.** `hygiene.py:107`: the binary check trusts `--numstat`, which `.gitattributes` can override. Fix: decide binary with `is_binary()` on the names from `git diff --name-only -z --diff-filter=AM`.
- **A2-4.** `lessons_lint.py:55`: a repo-relative "Lives in" name gets an existence lookup even when git ignores it. Fix: reject git-ignored names before the lookup.

| Item | Status | Notes |
|---|---|---|
| Batch 2 | closed | Verifier loop 3 PASS, security re-audit RISK low; open minors moved to the batch 5 candidates above (V3-1 to V3-4, A2-1 to A2-4) |

**`metrics.py` on the 15 retros** (retro mode):

| Retro | Loops | Cap hit | Majors in loop >= 2 | Brief rework | Total tokens | Over 150k |
|---|---|---|---|---|---|---|
| 2026-12-02-body-size-limit | 2 | no | not given | not classified | not given | not given |
| 2026-12-02-fix-import-url-guard | 3 | yes | not given | not classified | not given | not given |
| 2026-12-02-low-stock-restock-cost | not given | not given | not given | not classified | not given | not given |
| 2026-12-03-bead-designer-phase-2b | 2 | no | not given | not classified | not given | not given |
| 2026-12-03-phase-1-catalog | 3 | yes | unparsed | not classified | not given | not given |
| 2026-12-03-phase-2a-designer | 2 | no | 0 | not classified | not given | not given |
| 2026-12-03-release-1-deploy | 0 | no | 0 | not classified | not given | not given |
| 2026-12-03-studio-deploy-a | 3 | yes | 1 | not classified | not given | not given |
| 2026-12-04-beadbrush-3a-minors | 2 | no | not given | not classified | not given | not given |
| 2026-12-04-beadbrush-parity-phase-3a | 1 | no | 0 | not classified | not given | yes |
| 2026-12-04-oauth-revoke | 2 | no | not given | not classified | not given | not given |
| 2026-12-04-studio-deploy-b | 2 | no | not given | not classified | not given | not given |
| 2026-12-04-studio-staging | unparsed | unparsed | not given | not classified | not given | not given |
| 2026-12-05-team-into-studio-step6 | unparsed | unparsed | 0 | not classified | not given | not given |
| 2026-12-05-team-into-studio-steps7-9 | unparsed | yes | 2 | not classified | 774887 | no |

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

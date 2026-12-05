# Hook specs (items R1, B2): for the user to apply

Hooks and `.claude/settings.json` are user-owned (`improver.md` Never). These are specs with test cases, not code. Tier: **risk area** (the team's guards): a plan in `docs/plans/`, red-first cases added to `docs/agents/tools/test_team_hooks.py`, `security-auditor` after the verifier.

Every claim about the harness below is `unverified` until the probe rows exist and pass (CLAUDE.md probe rule). Proposed new rows for `docs/plans/probes.md` (the planner adds them):

| Id | Claim | Why it matters |
|---|---|---|
| T40 | A `SubagentStop` hook fires when a background subagent ends, and its input names the agent type (or id) and a transcript path the hook can read | R1 records returns from it |
| T41 | `PostToolUse` on `Agent` for a background subagent gets only the launch acknowledgement, not the final text | If false, R1 can use `PostToolUse` instead (simpler) |
| T42 | The subagent transcript holds per-message `usage`, so the hook can sum total tokens | R1's Tokens column; otherwise the chief keeps passing tokens |
| T43 | `git stash create` returns a commit of the tracked working tree without changing refs, the index or files; untracked files are left out | D1's review point. Doc: git-stash(1) `create` ("without storing it anywhere in the ref namespace") |

## R1. `.claude/hooks/run-ledger.py`

**Events.** `PreToolUse` matcher `Agent` (after `verifier-gate.py`/`brief-gate.py`), and `SubagentStop` (or `PostToolUse` `Agent` if T41 is refuted).

**Slug.** From the brief's `Plan: docs/plans/<slug>.md` line; with `Plan: none`, from a `Run: <slug>` line; else `adhoc-<yyyy-mm-dd>`. Subagent types outside the team (`Explore`, `web-fetch`, `general-purpose`, plugin agents) are recorded under the same slug only when a slug line exists; otherwise skipped.

**Writes** (only under `docs/runs/`, created if missing; `docs/runs/` is added to `.gitignore` in the same change):
- On start: `docs/runs/<slug>/<NN>-<agent>.brief.md` (the prompt verbatim, the home prefix replaced by `~`), a new row in `run.md` (template: `templates/run.md`), `Loop` = verifier starts since the last PASS + 1 for a verifier.
- On stop: `<NN>-<agent>.return.md` (the last assistant text), Tokens (T42) and Verdict (the `VERDICT:` line) in that row; each `N. [blocker|major|minor] file:line: …` line of a verifier return appended to Findings as `F<loop>.<k>`. The next verifier brief's `Open: F1.1 fix, F1.2 defer (reason)` line fills the Decision column.
- Header lines (Stage, Last verdict, Loops, Waiting on user) recomputed on each write.

**Failure mode.** Fails open (exit 0, one line on stderr): it is a record, not a guard. A crash never blocks an agent. The loop cap lives in B2, which fails closed.

**Tests (red first, in `test_team_hooks.py`, fake project dir):**
1. Verifier brief with `Plan: docs/plans/x.md` → `docs/runs/x/01-verifier.brief.md` exists, `run.md` row 01, Loop 1.
2. Stop event with a FAIL return holding 1 major + 2 minor → Verdict FAIL, Findings F1.1–F1.3.
3. Second verifier brief with `Open: F1.1 fix, F1.2 defer (pre-existing)` → Decision cells filled; Loop 2.
4. PASS return → Loops resets to 0/3 for the next start.
5. A brief holding `/Users/<name>/x` → stored as `~/x`.
6. `Explore` brief with no slug line → nothing written.
7. Malformed input JSON → exit 0, nothing written.
8. Path traversal in the slug (`Plan: docs/plans/../../x.md`) → rejected, nothing written outside `docs/runs/`.

## B2. `.claude/hooks/brief-gate.py` (replaces `verifier-gate.py`, keeps all its cases)

**Event.** `PreToolUse` matcher `Agent`, as today. Applies to the 11 team subagent types; other types pass.

**Blocks (exit 2, with the reason and the fix) when:**
1. *(all of `verifier-gate.py` today: coverage table, freshness, `coverage.py check`, probe guards.)*
2. **Fields.** A team brief lacks one of `Goal:`, `Tier:`, `Plan:`, `Writes:`, `Done when:`, `Return:` (`none` is a value). Trivial briefs pass with `Plan: none` and `Writes: none`.
3. **Who writes where.** The plan named by `Plan:` has a `### … Who writes where` table, and the brief's `Writes:` line does not contain one of the table's rows for that agent (cells compared after trimming backticks and spaces). The check is `python3 -I docs/agents/tools/plan_lint.py --brief <plan> -` (item P1) reading the brief on stdin, so one parser serves both.
4. **Loop cap.** A verifier start would be loop 4 for the slug (count from `docs/runs/<slug>/run.md`, written by R1) and the brief has no `Loop override: "<the user's words>"` line.
5. **Secrets names in a brief.** The prompt matches the patterns `guard-secrets.py` uses for file names (imported from it, not copied), except the committed `.example` names. This moves L2 from the prompt to the gate.

**Failure mode.** Fails closed on its own crash (exit 2 with "brief-gate crashed: <error>; tell the user"), with `onFailure: "block"` if O6/H10 confirms the key; a missing `run.md` counts as loop 1.

**Tests (red first):** each block above with one passing and one blocked brief; near misses: a `Writes:` row with different spacing passes, a row for another agent blocks; `Loop override:` with empty quotes blocks; a brief that names the committed example file passes; a non-team agent type passes untouched; all MH cases of `verifier-gate.py` still pass.

**Settings change (user):** replace the `Agent` matcher's command with `brief-gate.py` and add `run-ledger.py` after it; add the `SubagentStop` entry. `.gitignore`: `docs/runs/`.

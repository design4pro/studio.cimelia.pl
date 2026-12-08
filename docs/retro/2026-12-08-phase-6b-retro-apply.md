# Retro: applying the Phase 6b retro, 2026-12-08

Scope: session `dc87110b`, the approved items of [the Phase 6b retro](2026-12-08-phase-6b-stock-bulk.md), branch `chore/retro-6b-checks` (tip `0d0d3f3`), PR #96 into `develop`, open when this was written. PR #95 merged on 2026-12-08. Short pass: error results, `CLAUDE.md` exchanges and context peaks in the logs, not the diff. Log line numbers are lines of the named run's `.jsonl`.

## What happened

Builder, standards, spec and warden reviews, a fix builder, then a retrospector that stopped on a refusal. Peak context: lead 191k, builder 173k, fix builder 128k, warden 93k, spec 92k, standards 89k, first retrospector 81k.

## Candidates, most severe first

### 1. No agent applies an approved `CLAUDE.md` change (route gap)
Category: judgement rule.
Evidence: the user answered "Fix it" (lead log 138). The builder declined an approval relayed in a brief (its report, log 300), and so did the fix builder (log 124). `matt` has no `Edit` tool. The user ran the command; the line landed in `0d0d3f3`. `.claude/agents/matt.md`, Close-out step 7, and `.claude/agents/retrospector.md` both send the change to a `builder`.
Proposed change, `.claude/agents/matt.md`, replace the last sentence of Close-out step 7 with: "When the user approves a change from its report to `.claude/agents/`, `CODING_STANDARDS.md` or the checks, a fresh `builder` applies it. A `CLAUDE.md` change is the user's own edit: give them one command that makes it."
Proposed change, `.claude/agents/retrospector.md`, replace "once the user approves one, a fresh `builder` applies it, not you." with: "once the user approves one, a fresh `builder` applies it (a `CLAUDE.md` change: the user), not you."

### 2. One rewritten Bash call refuses the edits sent beside it (tool economy)
Category: judgement rule.
Evidence: 8 "gave no verdict" refusals. Builder: 5 `Edit` calls and 1 test run from one response (log 128-141), then a stop and a question to the user. Fix builder: 1 (log 24). The fix builder's brief already said to keep edits apart from Bash; `builder.md` does not.
Proposed change, `.claude/agents/builder.md`, under Repo rules, after "Run git in its own plain Bash call.": "Send `Edit` and `Write` calls in a response that holds no Bash call: a hook rewrite of one call also refuses the calls beside it."

### 3. The retrospector chains shell reads and stops (tool economy)
Category: judgement rule.
Evidence: first retrospector, two `cd ...; cat ...` calls in one response (log 19-20), refusal at log 24, run ended at 81k with no record. The rule `builder.md` has for reads is not in `retrospector.md`.
Proposed change, `.claude/agents/retrospector.md`, under Rules: "Read files with `Read`, one per call, and run each git command in a Bash call of its own: a hook rewrites chained shell commands and auto mode then refuses them."

## Not a candidate

The user allowed one reissue of a "gave no verdict" call, per run, and added no rule to `CLAUDE.md`. Item 2 of the earlier retro is answered that way.

## Open

MCP tool schemas in `app/server/mcp/` have unbounded strings that the bounds test does not cover (`0d0d3f3`). A separate session has it, to start after #96 merges.

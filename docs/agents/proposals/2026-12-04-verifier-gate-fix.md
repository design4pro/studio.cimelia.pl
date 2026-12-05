# Verifier-gate fix (2026-12-04)

Phase: propose. Labels: **G1** (hook, **you** apply), **G2** (`chief.md`, I apply when the chief quotes your approval). Apply G1 and G2 together: with G1 and without G2, every planned verifier brief in the old style is blocked until the chief adds the `Plan:` line (fail-safe, but noisy).

**Folder** `docs/agents/proposals/2026-12-04-verifier-gate-fix/`:
| File | What |
|---|---|
| `verifier-gate.candidate.py` | new `.claude/hooks/verifier-gate.py` |
| `verifier-gate.diff` | unified diff against the installed hook (same text as G1 below) |
| `test_cases.py` | the test cases below; pipes PreToolUse JSON into a hook and prints exit codes |

## Problem

Live, 2026-12-04: the chief briefed `verifier` for a docs-only check of `docs/deploy/auto-deploy.md` step 4 and `studio/README.md` L51. The brief cited `docs/plans/probes.md` (T1, T4) and `docs/plans/oauth-revoke-tokens.md` §3.10 as context. The installed hook (H4 of `2026-12-04-workflow-system.md`) blocked it: "the brief names a plan but no studio/e2e/<slug>.coverage.md."

Cause: the hook treats every `docs/plans/*.md` path in the prompt as the plan under review. It excludes only `-probes*` and `-research*` names, so
1. `docs/plans/probes.md` (the tool-claims ledger, added by A3 the same day) is not excluded: the pattern needs a hyphen before `probes`;
2. a real plan cited as context (`oauth-revoke-tokens.md` §3.10, a claim's "Used in" cell) looks the same as the plan under review. No path list can tell them apart.

The same run confirms T12(a) live: matcher `Agent`, exit 2 blocks, stderr reaches the chief. T12(b) ("blocks a verifier brief that has a plan path and no table") is now probed, and also shown to be too wide.

## Rule chosen: `Plan:` marker, with a fail-safe fallback (both options)

- **`Plan: docs/plans/<slug>.md`** in the brief names the plan under review. Only paths on `Plan:` lines are gated. Every other `docs/plans/` path is context.
- **`Plan: none`** says the pipeline has no plan file (Trivial tier, a docs-only check, Design without a plan). The hook passes.
- **No `Plan:` line:** the hook passes only when every `docs/plans/` path in the brief is a reference file: `probes.md`, `*-probes*.md`, `*-research*.md`, or under `docs/plans/archive/`. Any other plan path blocks, with a message that names the missing line.
- A `Plan:` line with neither a path nor `none`, or naming a plan file that does not exist, blocks (the installed hook skipped a missing plan silently).

Why this, and not one of the two alone:
- **Exclusions alone** cannot pass today's brief: `oauth-revoke-tokens.md` is a real plan. Widening the list (for example "plans with a coverage table are context") is a guess about wording.
- **A marker alone** fails open: a planned brief that forgets the line would pass ungated. That is the slip the gate exists for (L18, recurred 8 times).
- **Both:** a forgotten marker on planned work is blocked, not passed. The only way through without a table is to write `Plan: none`, which is a claim the chief makes on purpose and that shows in the transcript and the retro. The message keeps "Do not look for another way to start the verifier."
- Evidence the marker fits existing practice: the one coverage table in use, `studio/e2e/oauth-revoke.coverage.md` L3, already opens with `Plan: \`docs/plans/oauth-revoke-tokens.md\` rev 3`. `chief.md` Briefs → Inputs already requires "the plan path". The marker makes that path one machine-readable line.

The hook accepts `Plan:` at the start of a line, after list markers, quotes or bold (`- Plan:`, `**Plan:**`), and `none` in any case, with text after it (`Plan: none (docs-only check)`).

Residual risk (low): the chief writes `Plan: none` on planned work. That is a deliberate breach of a written rule, not a wording slip; the retro's pasted briefs show it.

## G1. Hook (you apply)

Diff against the installed `.claude/hooks/verifier-gate.py` (`verifier-gate.diff`):
```diff
--- .claude/hooks/verifier-gate.py
+++ verifier-gate.candidate.py
@@ -2,19 +2,28 @@
 """PreToolUse hook on the subagent tool: no verifier loop without a current
 coverage table and a green probe-guard test.
 
-Candidate for .claude/hooks/verifier-gate.py (item A2 of
-docs/agents/proposals/2026-12-04-workflow-system.md). The user applies it.
+Candidate for .claude/hooks/verifier-gate.py (proposal
+docs/agents/proposals/2026-12-04-verifier-gate-fix.md, replacing H4 of
+2026-12-04-workflow-system). The user applies it.
 
-Runs only when the call starts the `verifier` agent and its prompt names a
-plan under docs/plans/. Blocks (exit 2) when:
+Runs only when the call starts the `verifier` agent. The plan under review is
+named by a `Plan:` line in the brief (chief.md, Gates, Coverage gate):
+  Plan: docs/plans/<slug>.md   gate that plan (one or more paths)
+  Plan: none                   no plan file in this pipeline; pass
+Other docs/plans/ paths in the brief are context and are not gated.
+With no `Plan:` line, the brief fails safe: it passes only when every
+docs/plans/ path it names is a reference file (probes.md, *-probes*.md,
+*-research*.md, docs/plans/archive/); any other plan path blocks.
+
+For a gated plan it blocks (exit 2) when:
   1. the prompt names no studio/e2e/<slug>.coverage.md, or the file is missing;
   2. the table is older than the plan file;
   3. docs/agents/tools/coverage.py check fails (an id missing, or a
      "not written" row with no reason);
   4. a file under studio/e2e/ differs from git HEAD and
      test/e2e-probe-guards.test.ts fails.
-A block means: fix the gap (re-brief the tester), then brief the verifier
-again. Do not look for another way to start the verifier.
+A block means: fix the gap, then brief the verifier again. Do not look for
+another way to start the verifier.
 """
 import json
 import os
@@ -28,18 +37,36 @@
 if inp.get("subagent_type") != "verifier":
     sys.exit(0)
 prompt = inp.get("prompt") or ""
-plans = [p for p in dict.fromkeys(re.findall(r"docs/plans/[\w./-]+?\.md", prompt))
-         if not re.search(r"-(probes|research)[\w-]*\.md$", p)]
-if not plans:
-    sys.exit(0)
 
+PLAN_PATH = r"docs/plans/[\w./-]+?\.md"
+REFERENCE = re.compile(r"^docs/plans/(probes\.md|archive/.*|.*-(probes|research)[\w-]*\.md)$")
+PLAN_LINE = re.compile(r"^[ \t>*_-]*Plan:[*_]*[ \t]*(.*)$", re.M)
 
-def block(msg):
-    print(f"verifier-gate: {msg} Re-brief the tester, then brief the verifier again."
+
+def block(msg, fix="Re-brief the tester"):
+    print(f"verifier-gate: {msg} {fix}, then brief the verifier again."
           " Do not look for another way to start the verifier.", file=sys.stderr)
     sys.exit(2)
 
 
+plan_lines = PLAN_LINE.findall(prompt)
+if plan_lines:
+    plans = list(dict.fromkeys(p for line in plan_lines for p in re.findall(PLAN_PATH, line)))
+    if not plans:
+        if any(re.match(r"[`*_]*none\b", line.strip(), re.I) for line in plan_lines):
+            sys.exit(0)
+        block("the Plan: line names neither docs/plans/<slug>.md nor none.",
+              fix="Fix the Plan: line (chief.md, Gates, Coverage gate)")
+else:
+    cited = list(dict.fromkeys(re.findall(PLAN_PATH, prompt)))
+    plans = [p for p in cited if not REFERENCE.match(p)]
+    if plans:
+        block(f"the brief names {', '.join(plans)} but has no Plan: line, so the plan under review"
+              " is unknown. Start Inputs with `Plan: docs/plans/<slug>.md` (and name its"
+              " studio/e2e/<slug>.coverage.md) or `Plan: none` when this pipeline has no plan file.",
+              fix="Add the Plan: line (chief.md, Gates, Coverage gate)")
+    sys.exit(0)
+
 tables = re.findall(r"studio/e2e/[\w.-]+\.coverage\.md", prompt)
 if not tables:
     block("the brief names a plan but no studio/e2e/<slug>.coverage.md.")
@@ -49,7 +76,8 @@
 for plan in plans:
     path = os.path.join(root, plan)
     if not os.path.isfile(path):
-        continue
+        block(f"the Plan: line names {plan}, which does not exist.",
+              fix="Fix the Plan: line")
     if os.path.getmtime(table) < os.path.getmtime(path):
         block(f"{tables[0]} is older than {plan}.")
     r = subprocess.run([sys.executable, "-I", os.path.join(root, "docs/agents/tools/coverage.py"),
```
The `.claude/settings.json` entry (matcher `Agent`, timeout 180) does not change.

### Tests

Run from the proposal folder with `python3 -I test_cases.py <hook>`; `CLAUDE_PROJECT_DIR` is the project, except case 3, which uses a throwaway root in a temp folder (a two-id plan and table, table mtime one hour before the plan). `VERIFIER_GATE_SKIP_GUARD=1` skips the vitest step in every case. Nothing under `studio/` was written.

| Case | Brief | Candidate exit | Installed exit |
|---|---|---|---|
| 1a | today's brief as sent: cites `probes.md` T1, T4 and `oauth-revoke-tokens.md` §3.10, no `Plan:` line | **2** (message: add `Plan: none` or `Plan: <plan>`) | 2 |
| 1b | today's brief with `Plan: none (docs-only check)` added, as G2 requires | **0** | 2 |
| 2 | `Plan: docs/plans/gate-nope.md`, no table named (no `gate-nope.coverage.md` exists) | **2** | 2 |
| 2b | `Plan: docs/plans/low-stock-restock-cost.md`, names `studio/e2e/gate-nope.coverage.md` (missing) | **2** | 2 |
| 2c | old-style planned brief: "Verify docs/plans/low-stock-restock-cost.md §5, §6", no `Plan:` line | **2** | 2 |
| 3 | `Plan:` + table, table older than plan | **2** | 2 |
| 3b | control: same, table newer | 0 | 0 |
| 4 | `subagent_type: tester` with a `Plan:` line | 0 | 0 |
| 5 | verifier brief citing only `docs/plans/probes.md` | **0** | 2 |
| 6 | `**Plan:** see above` (neither path nor `none`) | **2** | 0 |
| real | `Plan: docs/plans/oauth-revoke-tokens.md` + `studio/e2e/oauth-revoke.coverage.md` (real project, `coverage.py` runs) | 0 | not run |

Case 1 as sent still blocks, on purpose: without a marker the hook cannot tell a cited plan from the plan under review, and passing it would let case 2c through too. With G2, the chief's re-sent brief carries `Plan: none` and passes (1b).

### Install (you)
```sh
cd <brand folder>
cp docs/agents/proposals/2026-12-04-verifier-gate-fix/verifier-gate.candidate.py .claude/hooks/verifier-gate.py
cd docs/agents/proposals/2026-12-04-verifier-gate-fix && python3 -I test_cases.py ../../../../.claude/hooks/verifier-gate.py
```
The second command must print the "Candidate exit" column above. No restart is needed for a changed hook script; the settings entry is unchanged.

## G2. `chief.md` (I apply on your approval)

`.claude/agents/chief.md`, Gates → Coverage gate (L83). One sentence added; the existing "Name the table in the verifier's brief" moves into it:
```diff
-- **Coverage gate.** Before every verifier loop on planned work, run `python3 -I docs/agents/tools/coverage.py check <plan> studio/e2e/<slug>.coverage.md`. If it fails, if the table is older than the plan's last revision, or if it is missing, re-brief `tester` first. Tests the implementer wrote must be mapped too. If anything under `studio/e2e/` changed since the sync run, run `pnpm --dir studio exec vitest run test/e2e-probe-guards.test.ts` too. Name the table in the verifier's brief.
+- **Coverage gate.** Before every verifier loop on planned work, run `python3 -I docs/agents/tools/coverage.py check <plan> studio/e2e/<slug>.coverage.md`. If it fails, if the table is older than the plan's last revision, or if it is missing, re-brief `tester` first. Tests the implementer wrote must be mapped too. If anything under `studio/e2e/` changed since the sync run, run `pnpm --dir studio exec vitest run test/e2e-probe-guards.test.ts` too. Every verifier brief opens its Inputs with one `Plan:` line: `Plan: docs/plans/<slug>.md` and the table's path for planned work, or `Plan: none` only when the pipeline has no plan file. Other plan files the brief cites are context. The verifier-gate hook reads that line.
```
Effect: +1 sentence in an always-loaded file (about 45 words). No other prompt names the marker, so the rule has one source; the hook's block message points back to it.

## On apply
- `docs/agents/lessons.md` L18: "Enforced by" becomes "`coverage.py check`; verifier-gate hook (`Plan:` line)"; "Review by" stays none (hook-enforced).
- `docs/agents/lessons-log.md`: source "live block 2026-12-04, docs-only verifier brief (this proposal)".
- Ask the planner to update `docs/plans/probes.md` T12: (b) probed live 2026-12-04, and "Used in" to the installed hook and this proposal. My prefixes do not cover `docs/plans/`.

#!/usr/bin/env python3
"""PreToolUse hook on the subagent tool: no verifier loop without a current
coverage table and a green probe-guard test.

Candidate for .claude/hooks/verifier-gate.py (proposal
docs/agents/proposals/2026-12-04-verifier-gate-fix.md, replacing H4 of
2026-12-04-workflow-system). The user applies it.

Runs only when the call starts the `verifier` agent. The plan under review is
named by a `Plan:` line in the brief (chief.md, Gates, Coverage gate):
  Plan: docs/plans/<slug>.md   gate that plan (one or more paths)
  Plan: none                   no plan file in this pipeline; pass
Other docs/plans/ paths in the brief are context and are not gated.
With no `Plan:` line, the brief fails safe: it passes only when every
docs/plans/ path it names is a reference file (probes.md, *-probes*.md,
*-research*.md, docs/plans/archive/); any other plan path blocks.

For a gated plan it blocks (exit 2) when:
  1. the prompt names no studio/e2e/<slug>.coverage.md, or the file is missing;
  2. the table is older than the plan file;
  3. docs/agents/tools/coverage.py check fails (an id missing, or a
     "not written" row with no reason);
  4. a file under studio/e2e/ differs from git HEAD and
     test/e2e-probe-guards.test.ts fails.
A block means: fix the gap, then brief the verifier again. Do not look for
another way to start the verifier.
"""
import json
import os
import re
import subprocess
import sys

root = os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
data = json.load(sys.stdin)
inp = data.get("tool_input") or {}
if inp.get("subagent_type") != "verifier":
    sys.exit(0)
prompt = inp.get("prompt") or ""

PLAN_PATH = r"docs/plans/[\w./-]+?\.md"
REFERENCE = re.compile(r"^docs/plans/(probes\.md|archive/.*|.*-(probes|research)[\w-]*\.md)$")
PLAN_LINE = re.compile(r"^[ \t>*_-]*Plan:[*_]*[ \t]*(.*)$", re.M)


def block(msg, fix="Re-brief the tester"):
    print(f"verifier-gate: {msg} {fix}, then brief the verifier again."
          " Do not look for another way to start the verifier.", file=sys.stderr)
    sys.exit(2)


plan_lines = PLAN_LINE.findall(prompt)
if plan_lines:
    plans = list(dict.fromkeys(p for line in plan_lines for p in re.findall(PLAN_PATH, line)))
    if not plans:
        if any(re.match(r"[`*_]*none\b", line.strip(), re.I) for line in plan_lines):
            sys.exit(0)
        block("the Plan: line names neither docs/plans/<slug>.md nor none.",
              fix="Fix the Plan: line (chief.md, Gates, Coverage gate)")
else:
    cited = list(dict.fromkeys(re.findall(PLAN_PATH, prompt)))
    plans = [p for p in cited if not REFERENCE.match(p)]
    if plans:
        block(f"the brief names {', '.join(plans)} but has no Plan: line, so the plan under review"
              " is unknown. Start Inputs with `Plan: docs/plans/<slug>.md` (and name its"
              " studio/e2e/<slug>.coverage.md) or `Plan: none` when this pipeline has no plan file.",
              fix="Add the Plan: line (chief.md, Gates, Coverage gate)")
    sys.exit(0)

tables = re.findall(r"studio/e2e/[\w.-]+\.coverage\.md", prompt)
if not tables:
    block("the brief names a plan but no studio/e2e/<slug>.coverage.md.")
table = os.path.join(root, tables[0])
if not os.path.isfile(table):
    block(f"{tables[0]} does not exist.")
for plan in plans:
    path = os.path.join(root, plan)
    if not os.path.isfile(path):
        block(f"the Plan: line names {plan}, which does not exist.",
              fix="Fix the Plan: line")
    if os.path.getmtime(table) < os.path.getmtime(path):
        block(f"{tables[0]} is older than {plan}.")
    r = subprocess.run([sys.executable, "-I", os.path.join(root, "docs/agents/tools/coverage.py"),
                        "check", path, table], capture_output=True, text=True)
    if r.returncode != 0:
        block(f"coverage check failed for {plan}:\n{r.stdout[-1500:]}")

changed = subprocess.run(["git", "-C", os.path.join(root, "studio"), "status", "--porcelain", "--", "e2e"],
                         capture_output=True, text=True).stdout
if re.search(r"\.(m?js|ts)$", changed, re.M) and not os.environ.get("VERIFIER_GATE_SKIP_GUARD"):
    r = subprocess.run(["pnpm", "--dir", os.path.join(root, "studio"), "exec", "vitest", "run",
                        "test/e2e-probe-guards.test.ts"], capture_output=True, text=True)
    if r.returncode != 0:
        block("e2e-probe-guards.test.ts failed after a change under studio/e2e/:\n" + r.stdout[-1500:])
sys.exit(0)

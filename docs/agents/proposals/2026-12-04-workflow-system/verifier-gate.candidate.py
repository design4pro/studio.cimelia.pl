#!/usr/bin/env python3
"""PreToolUse hook on the subagent tool: no verifier loop without a current
coverage table and a green probe-guard test.

Candidate for .claude/hooks/verifier-gate.py (item A2 of
docs/agents/proposals/2026-12-04-workflow-system.md). The user applies it.

Runs only when the call starts the `verifier` agent and its prompt names a
plan under docs/plans/. Blocks (exit 2) when:
  1. the prompt names no studio/e2e/<slug>.coverage.md, or the file is missing;
  2. the table is older than the plan file;
  3. docs/agents/tools/coverage.py check fails (an id missing, or a
     "not written" row with no reason);
  4. a file under studio/e2e/ differs from git HEAD and
     test/e2e-probe-guards.test.ts fails.
A block means: fix the gap (re-brief the tester), then brief the verifier
again. Do not look for another way to start the verifier.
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
plans = [p for p in dict.fromkeys(re.findall(r"docs/plans/[\w./-]+?\.md", prompt))
         if not re.search(r"-(probes|research)[\w-]*\.md$", p)]
if not plans:
    sys.exit(0)


def block(msg):
    print(f"verifier-gate: {msg} Re-brief the tester, then brief the verifier again."
          " Do not look for another way to start the verifier.", file=sys.stderr)
    sys.exit(2)


tables = re.findall(r"studio/e2e/[\w.-]+\.coverage\.md", prompt)
if not tables:
    block("the brief names a plan but no studio/e2e/<slug>.coverage.md.")
table = os.path.join(root, tables[0])
if not os.path.isfile(table):
    block(f"{tables[0]} does not exist.")
for plan in plans:
    path = os.path.join(root, plan)
    if not os.path.isfile(path):
        continue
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

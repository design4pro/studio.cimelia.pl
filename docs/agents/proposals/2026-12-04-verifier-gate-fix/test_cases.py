"""Pipe sample PreToolUse JSON into a verifier-gate hook and print exit codes.

  cd docs/agents/proposals/2026-12-04-verifier-gate-fix
  python3 -I test_cases.py verifier-gate.candidate.py
  python3 -I test_cases.py ../../../../.claude/hooks/verifier-gate.py   # installed, for comparison
Case 3 uses a throwaway root in a temp folder; the others use the project.
"""
import json, os, shutil, subprocess, sys, tempfile

P = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../../.."))
S = tempfile.mkdtemp(prefix="vg-")
for d in ("docs/plans", "studio/e2e", "docs/agents/tools"):
    os.makedirs(os.path.join(S, d))
shutil.copy(os.path.join(P, "docs/agents/tools/coverage.py"), os.path.join(S, "docs/agents/tools"))
plan, table = os.path.join(S, "docs/plans/gate-demo.md"), os.path.join(S, "studio/e2e/gate-demo.coverage.md")
open(plan, "w").write("# Demo\n## 5. Acceptance criteria\n- **A1.** x\n## 6. Tests\n| Id | Case |\n|---|---|\n| D1 | y |\n")
open(table, "w").write("| Id | Covered by |\n|---|---|\n| A1 | t1 |\n| D1 | t2 |\n")
t = os.path.getmtime(plan)
os.utime(table, (t - 3600, t - 3600))

TODAY = ("Goal: docs-only check of two edits.\nInputs: tier local, docs only. Context: docs/plans/probes.md rows T1 and T4; "
         "docs/plans/oauth-revoke-tokens.md §3.10.\nScope: docs/deploy/auto-deploy.md step 4, studio/README.md L51.")
DEMO = "Plan: docs/plans/gate-demo.md\nTable: studio/e2e/gate-demo.coverage.md"
cases = [
    ("1a", "today's brief as sent (no Plan: line)", P, "verifier", TODAY),
    ("1b", "today's brief with `Plan: none`", P, "verifier", "Plan: none (docs-only check)\n" + TODAY),
    ("2", "Plan: line, slug with no coverage file, no table named", P, "verifier", "Plan: docs/plans/gate-nope.md\nGoal: verify."),
    ("2b", "Plan: line, named table missing", P, "verifier", "Plan: docs/plans/low-stock-restock-cost.md\nTable: studio/e2e/gate-nope.coverage.md"),
    ("2c", "planned brief in the old style (no Plan: line)", P, "verifier", "Verify docs/plans/low-stock-restock-cost.md §5, §6."),
    ("3", "table older than plan", S, "verifier", DEMO),
    ("3b", "control: table newer than plan", S, "verifier", DEMO),
    ("4", "non-verifier agent", P, "tester", "Plan: docs/plans/gate-nope.md\nRun §6."),
    ("5", "cites only docs/plans/probes.md", P, "verifier", "Check docs/deploy/x.md against docs/plans/probes.md T1."),
    ("6", "**Plan:** with neither path nor none", P, "verifier", "**Plan:** see above"),
]
for cid, name, root, agent, prompt in cases:
    if cid == "3b":
        os.utime(table, (t + 60, t + 60))
    env = dict(os.environ, CLAUDE_PROJECT_DIR=root, VERIFIER_GATE_SKIP_GUARD="1")
    inp = json.dumps({"hook_event_name": "PreToolUse", "tool_name": "Agent",
                      "tool_input": {"subagent_type": agent, "description": "t", "prompt": prompt}})
    r = subprocess.run([sys.executable, "-I", sys.argv[1]], input=inp, capture_output=True, text=True, env=env)
    print(f"{cid}\t{r.returncode}\t{name}\t{r.stderr.strip()[:110]}")
shutil.rmtree(S)

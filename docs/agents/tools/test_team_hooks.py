#!/usr/bin/env python3
"""Tests for the team hooks and the shipped team config (plan
docs/plans/move-team-into-studio.md §6.2, MH1-MH15).

  python3 -I docs/agents/tools/test_team_hooks.py [<repo root>]

Run from the repo root (CI does, in the "Team checks" step); the root defaults
to the cwd. MH1-MH10 run the hooks against temp folders; MH11-MH15 read the
committed files of the root. Needs bash and jq (restrict-paths.sh uses jq).
This file is live (the move tool scans it for old paths), so old-form strings
below are built by concatenation.
"""
import json
import os
import re
import stat
import subprocess
import sys
import tempfile
import time
import unittest

ROOT = os.path.abspath(sys.argv.pop(1) if len(sys.argv) > 1 and not sys.argv[1].startswith("-") else os.getcwd())
HOOKS = os.path.join(ROOT, ".claude", "hooks")
RESTRICT = os.path.join(HOOKS, "restrict-paths.sh")
GATE = os.path.join(HOOKS, "verifier-gate.py")
COVERAGE = os.path.join(ROOT, "docs", "agents", "tools", "coverage.py")

OLD_DIR = "--dir" + " studio"                   # the old form, never in a shipped value
OLD_TABLE = "studio" + "/e2e/demo.coverage.md"  # an old-form table path

# Plan §3.4 (a copy: this test runs in CI after the move tool is history).
PREFIXES = {
    "chief": None, "researcher": None, "verifier": None, "security-auditor": None, "implementer": None,
    "planner": "docs/plans/",
    "retro": "docs/retro/ .claude/agent-memory/retro/",
    "tester": "test/ e2e/",
    "content-i18n": "app/locales/ docs/content/",
    "deployer": ".github/ wrangler.jsonc docs/deploy/",
    "designer": "app/components/ app/routes/ app/app.css app/root.tsx public/ DESIGN.md docs/design/",
    "improver": ".claude/agents/ .claude/skills/ .claude/agent-memory/improver/ CLAUDE.md docs/agents/",
}
CIMELIA_WRITES = ["mcp__cimelia__" + t for t in (
    "adjust_stock", "archive_item", "create_category", "create_item", "create_location",
    "import_from_url", "import_to_catalog", "update_item")]
ALLOW = ["Bash(pnpm typecheck)", "Bash(pnpm test*)", "Bash(pnpm build)", "Bash(pnpm dev)",
         "Bash(pnpm db:generate)", "Bash(pnpm db:migrate:local)", "Bash(pnpm exec vitest *)",
         "mcp__playwright__*", "mcp__shadcn__*"]
DENY = ["Read(**/.dev.vars)", "Read(**/.env)", "Read(**/.env.local)", "Read(**/.env.production)",
        "Edit(**/.dev.vars)", "Edit(**/.env)"]
ADDITIONAL_DIRECTORIES = []  # plan Q7: none in the PR
TEAM_CHECKS = ["python3 -I docs/agents/tools/team_map.py --check",
               "python3 -I docs/agents/tools/test_team_hooks.py"]


def env_with(**kw):
    env = {k: v for k, v in os.environ.items() if k not in ("CLAUDE_PROJECT_DIR", "VERIFIER_GATE_SKIP_GUARD")}
    env.update({k: v for k, v in kw.items() if v is not None})
    return env


# --- restrict-paths.sh (MH1-MH6) ----------------------------------------------------

class RestrictPaths(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.parent = os.path.join(self.tmp.name, "brand")
        self.root = os.path.join(self.parent, "repo")
        os.makedirs(self.root)

    def tearDown(self):
        self.tmp.cleanup()

    def run_hook(self, tool_input, cwd=None, project=True):
        env = env_with(CLAUDE_PROJECT_DIR=self.root if project else None)
        return subprocess.run(["bash", RESTRICT, "test/", "e2e/"], input=json.dumps({"tool_input": tool_input}),
                              capture_output=True, text=True, env=env, cwd=cwd or self.root)

    def test_mh1_allowed_prefix(self):
        self.assertEqual(self.run_hook({"file_path": f"{self.root}/test/x.ts"}).returncode, 0)

    def test_mh2_blocked_with_message(self):
        r = self.run_hook({"file_path": f"{self.root}/docs/plans/x.md"})
        self.assertEqual(r.returncode, 2)
        self.assertIn("may only write to: test/ e2e/", r.stderr)
        self.assertIn("Got: docs/plans/x.md", r.stderr)

    def test_mh3_worktree_checked_as_repo_path(self):
        self.assertEqual(self.run_hook({"file_path": f"{self.parent}/.worktrees/wt/e2e/x.md"}).returncode, 0)

    def test_mh4_near_misses_blocked(self):
        for path in (f"{self.parent}/.worktrees/x.md", f"{self.parent}/.worktreesX/a/b",
                     f"{self.root}/../.worktrees/wt/e2e/x", f"{self.parent}/other/e2e/x",
                     f"{self.parent}/.worktrees/wt/docs/plans/x.md"):
            with self.subTest(path=path):
                self.assertEqual(self.run_hook({"file_path": path}).returncode, 2)

    def test_mh5_relative_path(self):
        self.assertEqual(self.run_hook({"file_path": "e2e/x"}).returncode, 0)
        self.assertEqual(self.run_hook({"file_path": "e2e/x"}, cwd=self.root, project=False).returncode, 0)
        self.assertEqual(self.run_hook({"file_path": "docs/x"}, cwd=self.root, project=False).returncode, 2)

    def test_mh6_no_path_and_notebook_path(self):
        self.assertEqual(self.run_hook({"command": "ls"}).returncode, 0)
        self.assertEqual(self.run_hook({"notebook_path": f"{self.root}/test/n.ipynb"}).returncode, 0)
        self.assertEqual(self.run_hook({"notebook_path": f"{self.root}/docs/n.ipynb"}).returncode, 2)


# --- verifier-gate.py (MH7-MH10) ------------------------------------------------------

PLAN = """# Demo

## 5. Acceptance criteria

- **D1.** The demo works.

## 6. Tests

| Id | Case |
|---|---|
| DT1 | the demo case |
"""
TABLE_OK = "| Id | Clause | Covered by | Note |\n|---|---|---|---|\n| D1 | works | smoke row 1 | |\n| DT1 | case | t.test.ts: demo | |\n"
TABLE_BAD = "| Id | Clause | Covered by | Note |\n|---|---|---|---|\n| D1 | works | smoke row 1 | |\n"
SHIM = """#!/bin/sh
printf '%s\\n' "$*" >> "$SHIM_LOG/$(basename "$0").log"
if [ "$(basename "$0")" = git ]; then printf '?? e2e/x.js\\n'; exit 0; fi
exit "${SHIM_EXIT:-0}"
"""


class VerifierGate(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = os.path.join(self.tmp.name, "repo")
        os.makedirs(os.path.join(self.root, "docs", "plans"))
        os.makedirs(os.path.join(self.root, "docs", "agents", "tools"))
        os.makedirs(os.path.join(self.root, "e2e"))
        with open(COVERAGE, encoding="utf-8") as f:
            self.write("docs/agents/tools/coverage.py", f.read())
        self.write("docs/plans/demo.md", PLAN)

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, rel, text, mtime=None):
        path = os.path.join(self.root, rel)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        if mtime is not None:
            os.utime(path, (mtime, mtime))

    def gate(self, prompt, subagent="verifier", path_prefix=None, **env):
        e = env_with(CLAUDE_PROJECT_DIR=self.root, **env)
        if path_prefix:
            e["PATH"] = path_prefix + os.pathsep + e.get("PATH", "")
        data = {"tool_input": {"subagent_type": subagent, "prompt": prompt, "description": "d"}}
        return subprocess.run([sys.executable, "-I", GATE], input=json.dumps(data), capture_output=True,
                              text=True, env=e, cwd=self.root)

    def shims(self):
        d = os.path.join(self.tmp.name, "bin")
        os.makedirs(d)
        for name in ("git", "pnpm"):
            p = os.path.join(d, name)
            with open(p, "w") as f:
                f.write(SHIM)
            os.chmod(p, os.stat(p).st_mode | stat.S_IEXEC)
        return d

    def test_mh7_passes(self):
        with open(GATE, encoding="utf-8") as f:
            self.assertNotIn("Candidate for", f.read(), "the shipped hook is not a candidate (App. §A.5, rev 4)")
        self.assertEqual(self.gate("Plan: docs/plans/demo.md", subagent="tester").returncode, 0)
        self.assertEqual(self.gate("Plan: none\nCheck the docs.").returncode, 0)

    def test_mh8_no_table_blocks(self):
        r = self.gate("Plan: docs/plans/demo.md\nReview it.")
        self.assertEqual(r.returncode, 2)
        self.assertIn("e2e/<slug>.coverage.md", r.stderr)
        self.write(OLD_TABLE.split("/", 1)[1], TABLE_OK)  # a real table at e2e/demo.coverage.md
        r = self.gate(f"Plan: docs/plans/demo.md\nTable: {OLD_TABLE}")
        self.assertEqual(r.returncode, 2, "an old-form table path must not count as naming the table")

    def test_mh9_table_age_and_check(self):
        now = time.time()
        prompt = "Plan: docs/plans/demo.md\nTable: e2e/demo.coverage.md"
        self.write("docs/plans/demo.md", PLAN, mtime=now)
        self.write("e2e/demo.coverage.md", TABLE_OK, mtime=now - 60)
        self.assertEqual(self.gate(prompt, VERIFIER_GATE_SKIP_GUARD="1").returncode, 2)
        self.write("e2e/demo.coverage.md", TABLE_OK, mtime=now + 60)
        self.assertEqual(self.gate(prompt, VERIFIER_GATE_SKIP_GUARD="1").returncode, 0)
        self.write("e2e/demo.coverage.md", TABLE_BAD, mtime=now + 60)
        self.assertEqual(self.gate(prompt, VERIFIER_GATE_SKIP_GUARD="1").returncode, 2)

    def test_mh10_probe_guard_runs_in_root(self):
        now = time.time()
        self.write("docs/plans/demo.md", PLAN, mtime=now)
        self.write("e2e/demo.coverage.md", TABLE_OK, mtime=now + 60)
        self.write("e2e/x.js", "// probe\n")
        bin_dir, log = self.shims(), os.path.join(self.tmp.name, "log")
        os.makedirs(log)
        prompt = "Plan: docs/plans/demo.md\nTable: e2e/demo.coverage.md"
        r = self.gate(prompt, path_prefix=bin_dir, SHIM_LOG=log)
        self.assertEqual(r.returncode, 0, r.stderr)
        with open(os.path.join(log, "git.log")) as f:
            self.assertIn(f"-C {self.root} status --porcelain -- e2e", f.read())
        with open(os.path.join(log, "pnpm.log")) as f:
            self.assertIn(f"--dir {self.root} exec vitest run test/e2e-probe-guards.test.ts", f.read())
        r = self.gate(prompt, path_prefix=bin_dir, SHIM_LOG=log, SHIM_EXIT="1")
        self.assertEqual(r.returncode, 2)


# --- shipped config (MH11-MH15) ------------------------------------------------------

def read(rel):
    with open(os.path.join(ROOT, rel), encoding="utf-8") as f:
        return f.read()


def frontmatter(text):
    m = re.match(r"---\n(.*?)\n---\n", text, re.S)
    return m.group(1) if m else ""


def block(lines, header, indent):
    """Lines after the line equal to `header` at `indent` spaces, up to the next line at that indent or less."""
    out, inside = [], False
    for line in lines:
        bare = line.strip()
        lead = len(line) - len(line.lstrip(" "))
        if inside:
            if bare and lead <= indent and not bare.startswith("#"):
                break
            out.append(line)
        elif lead == indent and bare == header:
            inside = True
    return out


class ShippedConfig(unittest.TestCase):
    def test_mh11_settings(self):
        s = json.loads(read(".claude/settings.json"))
        p = s["permissions"]
        self.assertEqual(p["allow"], ALLOW)
        self.assertEqual(p["ask"], CIMELIA_WRITES)
        self.assertEqual(p["deny"], DENY)
        self.assertEqual(p.get("additionalDirectories", []), ADDITIONAL_DIRECTORIES)
        self.assertEqual(s["agent"], "chief")
        self.assertEqual(s["enabledMcpjsonServers"], ["shadcn", "cloudflare", "playwright"])
        pre = {e["matcher"]: e["hooks"] for e in s["hooks"]["PreToolUse"]}
        self.assertEqual(pre["Bash"], [{"type": "command",
                                        "command": 'python3 -I "$CLAUDE_PROJECT_DIR"/.claude/hooks/guard-secrets.py'}])
        self.assertEqual(pre["Agent"], [{"type": "command", "timeout": 180,
                                         "command": 'python3 -I "$CLAUDE_PROJECT_DIR"/.claude/hooks/verifier-gate.py'}])
        self.assertNotIn(OLD_DIR, json.dumps(s))

    def test_mh12_mcp(self):
        servers = json.loads(read(".mcp.json"))["mcpServers"]
        self.assertEqual(sorted(servers), ["cimelia", "cimelia-preview", "cloudflare", "playwright", "shadcn"])
        self.assertEqual(servers["cimelia"]["url"], "https://studio.cimelia.pl/mcp")
        self.assertEqual(servers["cimelia-preview"]["url"], "https://preview-studio.cimelia.pl/mcp")

    def test_mh13_agents(self):
        d = os.path.join(ROOT, ".claude", "agents")
        names = sorted(n[:-3] for n in os.listdir(d) if n.endswith(".md"))
        self.assertEqual(names, sorted(PREFIXES))
        for name, want in PREFIXES.items():
            with self.subTest(agent=name):
                fm = frontmatter(read(f".claude/agents/{name}.md"))
                m = re.search(r'restrict-paths\.sh ([^"\\]+)', fm)
                got = " ".join(m.group(1).split()) if m else None
                self.assertEqual(got, want)
                self.assertFalse(got and any(p.startswith("studio" + "/") for p in got.split()))
                denied = {t.strip() for t in (re.search(r"^disallowedTools:(.*)$", fm, re.M) or [None, ""])[1].split(",")}
                if name != "chief":
                    self.assertLessEqual(set(CIMELIA_WRITES), denied)
                if name not in ("chief", "deployer"):
                    self.assertIn("mcp__cloudflare__execute", denied)

    def test_mh14_team_map_in_sync(self):
        r = subprocess.run([sys.executable, "-I", "docs/agents/tools/team_map.py", "--check"], cwd=ROOT,
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_mh15_workflows(self):
        ci = read(".github/workflows/ci.yml").splitlines()
        on = [l.strip() for l in block(ci, "on:", 0)]
        self.assertIn("pull_request:", on)
        self.assertIn("workflow_call:", on)
        job = block(block(ci, "jobs:", 0), "check:", 2)
        self.assertTrue(job, "ci.yml has no job `check`")
        names = [l.strip() for l in job if l.strip().startswith("- name:")]
        self.assertIn("- name: Test", names)
        self.assertIn("- name: Team checks", names)
        self.assertGreater(names.index("- name: Team checks"), names.index("- name: Test"))
        step = job[[l.strip() for l in job].index("- name: Team checks") + 1:]
        self.assertTrue(step and step[0].strip() == "run: |", "Team checks needs a `run: |` block")
        indent = len(step[0]) - len(step[0].lstrip())
        cmds = []
        for line in step[1:]:
            if line.strip() and len(line) - len(line.lstrip()) <= indent:
                break
            if line.strip():
                cmds.append(line.strip())
        self.assertEqual(cmds, TEAM_CHECKS)
        deploy = block(read(".github/workflows/deploy.yml").splitlines(), "jobs:", 0)
        self.assertIn("uses: ./.github/workflows/ci.yml", [l.strip() for l in block(deploy, "check:", 2)])
        needs = [l.strip() for l in block(deploy, "build:", 2) if l.strip().startswith("needs:")]
        self.assertTrue(needs and re.search(r"\bcheck\b", needs[0]), "deploy.yml build must need check")
        for cmd in TEAM_CHECKS:
            self.assertTrue(os.path.isfile(os.path.join(ROOT, cmd.split()[2])), cmd)


if __name__ == "__main__":
    unittest.main(verbosity=1)

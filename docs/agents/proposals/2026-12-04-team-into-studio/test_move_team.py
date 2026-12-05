#!/usr/bin/env python3
"""Tests for move_team.py (plan docs/plans/move-team-into-studio.md §6.1, MU1-MU13,
plus MU14-MU17 for rev 3 and rev 4 and the Q defaults).

  python3 -I test_move_team.py
  MOVE_TEAM_BRAND=<copy of the brand folder> python3 -I test_move_team.py
      also runs AppendixRows: every line the rewrite changes in that copy is a
      RW/W/gen row of the rewrites appendix, and no keep row changes.

Fixtures are built in temp folders. No secrets-named file is ever created:
MU2 injects its own skip pattern.
"""
import contextlib
import hashlib
import io
import json
import os
import re
import shutil
import stat
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import move_team as mt  # noqa: E402

TEAM_MAP_SRC = os.path.join(HERE, "..", "..", "tools", "team_map.py")

OLD = {
    "chief": None, "researcher": None, "verifier": None, "security-auditor": None, "implementer": None,
    "planner": "docs/plans/",
    "retro": "docs/retro/ .claude/agent-memory/retro/",
    "tester": "studio/test/ studio/e2e/",
    "content-i18n": "studio/app/locales/ docs/content/",
    "deployer": "studio/.github/ studio/wrangler.jsonc docs/deploy/",
    "designer": "studio/app/components/ studio/app/routes/ studio/app/app.css studio/app/root.tsx"
                " studio/public/ studio/DESIGN.md DESIGN.md docs/design/",
    "improver": ".claude/agents/ .claude/skills/ .claude/agent-memory/improver/ CLAUDE.md studio/CLAUDE.md docs/agents/",
}
BODY_W = {wid: (path, before) for wid, path, before, _ in mt.W}


def agent_text(name):
    hook = ""
    if OLD[name]:
        hook = ("hooks:\n  PreToolUse:\n    - matcher: \"Edit|Write|MultiEdit|NotebookEdit\"\n      hooks:\n"
                "        - type: command\n          command: \"\\\"$CLAUDE_PROJECT_DIR\\\"/.claude/hooks/restrict-paths.sh "
                f"{OLD[name]}\"\n")
    body = [f"You are {name}. Run `pnpm --dir studio test` and `git -C studio diff`."]
    for wid, (path, before) in BODY_W.items():
        if path == f".claude/agents/{name}.md" and wid not in ("W5", "W6"):
            body.append(before)
    return (f"---\nname: {name}\ndescription: Does {name} work. More text.\nmodel: sonnet\neffort: medium\n"
            f"disallowedTools: mcp__cimelia__adjust_stock\n{hook}---\n\n" + "\n".join(body) + "\n")


README = """# team

{w8} (`.claude/settings.json`).

{w7}

<!-- team-map:start -->
stale table with studio/test/
<!-- team-map:end -->
"""


def put(root, rel, text, mode=None):
    path = os.path.join(root, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    if mode:
        os.chmod(path, mode)
    return path


def make_brand(root):
    for name in OLD:
        put(root, f".claude/agents/{name}.md", agent_text(name))
    put(root, ".claude/agent-memory/retro/MEMORY.md", "- ran `git -C studio log`\n")
    put(root, ".claude/settings.json", '{"allow": ["Bash(pnpm --dir studio test*)"]}\n')
    put(root, ".claude/hooks/guard-secrets.py", "# guard\n", 0o755)
    put(root, ".claude/hooks/restrict-paths.sh", "# old\n", 0o755)
    put(root, ".claude/hooks/verifier-gate.py", "# old gate\n")
    put(root, ".claude/launch.json", '{"brand": true}\n')
    os.makedirs(os.path.join(root, ".claude", "skills"))
    os.symlink("../../studio/.agents/skills/shadcn", os.path.join(root, ".claude", "skills", "shadcn"))
    put(root, ".mcp.json", '{"mcpServers": {"cimelia": {}}}\n')
    put(root, "CLAUDE.md", "# brand\n")
    put(root, "studio/CLAUDE.md", "# app\n")
    put(root, "docs/agents/README.md", README.format(w8=BODY_W["W8"][1], w7=BODY_W["W7"][1]))
    put(root, "docs/agents/browser-checks.md", "Start `pnpm --dir studio dev`; save studio/e2e/evidence/x.png.\n")
    put(root, "docs/agents/chief-playbook.md", "No paths.\n")
    put(root, "docs/agents/lessons.md", "| L5 | outside `studio/` | studio/e2e/<slug>.coverage.md |\n")
    with open(TEAM_MAP_SRC, encoding="utf-8") as f:
        put(root, "docs/agents/tools/team_map.py", f.read())
    put(root, "docs/agents/tools/coverage.py", "# coverage\n")
    put(root, "docs/agents/tools/test_team_hooks.py", "# hooks test\n")
    put(root, "docs/plans/probes.md", "| T1 | `studio/package.json` |\n")
    for rel in mt.ACTIVE_PLANS:
        put(root, rel, "See studio/wrangler.jsonc.\n")
    put(root, "docs/plans/beadbrush-parity.md", BODY_W["W10"][1] + "\nstudio/e2e/x.md\n")
    put(root, "docs/deploy/studio-staging-runbook.md", BODY_W["W9"][1] + "\n`pnpm --dir studio dev`\n")
    put(root, "docs/plans/move-team-into-studio.md", "Exempt: `pnpm --dir studio test`.\n")
    put(root, "docs/retro/r1.md", "History: pnpm --dir studio test, studio/e2e/x.\n")
    put(root, mt.REDACT[0], "Install\ncd /Users/someone/dev/brand\nnext\n")
    put(root, "docs/design/catalog/shot.png", "png")
    put(root, "docs/design/notes.md", "notes\n")
    put(root, "docs/.DS_Store", "finder")
    put(root, "docs/plans/.gitkeep", "")
    os.symlink("retro/r1.md", os.path.join(root, "docs", "link.md"))
    return root


def make_repo(root):
    os.makedirs(os.path.join(root, ".git"))
    put(root, "package.json", '{"name": "cimelia-studio"}\n')
    put(root, ".gitignore", "/node_modules/\n")
    put(root, ".claude/launch.json", '{"repo": true}\n')
    put(root, ".mcp.json", '{"mcpServers": {"shadcn": {}}}\n')
    put(root, "CLAUDE.md", "# repo\n")
    for s in ("shadcn", "react-router"):
        put(root, f".agents/skills/{s}/SKILL.md", s)
    os.makedirs(os.path.join(root, ".claude", "skills"))
    os.symlink("../../.agents/skills/shadcn", os.path.join(root, ".claude", "skills", "shadcn"))
    return root


CLAUDE_CAND = "candidate for CLAUDE.md\n\n## Working rules (all agents)\n\n- r1\n"


def make_candidates(root, brand):
    os.makedirs(root)
    for dest, (cand, _) in mt.PROTECTED.items():
        if cand:
            put(root, cand, f"candidate for {dest}\n")
    put(root, "CLAUDE.candidate.md", CLAUDE_CAND)
    lines = [f"{mt.sha256(mt.read_bytes(os.path.join(brand, r)))}  {r}" for r in mt.SOURCES]
    put(root, "sources.sha256", "\n".join(lines) + "\n")
    return root


def tree_digest(root):
    h = hashlib.sha256()
    for d, dirs, files in sorted(os.walk(root)):
        dirs.sort()
        for n in sorted(files):
            p = os.path.join(d, n)
            h.update(os.path.relpath(p, root).encode())
            h.update(os.readlink(p).encode() if os.path.islink(p) else mt.read_bytes(p))
    return h.hexdigest()


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        t = self.tmp.name
        self.brand = make_brand(os.path.join(t, "brand"))
        self.repo = make_repo(os.path.join(t, "scratch", "repo"))
        self.saved = mt.CANDIDATES
        mt.CANDIDATES = make_candidates(os.path.join(t, "cand"), self.brand)
        # The fixture repo is no git repo: a `git` shim answers the --base ancestor check.
        self.bin = os.path.join(t, "bin")
        self.shim = put(self.bin, "git", '#!/bin/sh\nprintf "%s\\n" "$*" > "$SHIM_LOG"\nexit "${SHIM_EXIT:-0}"\n', 0o755)
        self.env = dict(os.environ)
        os.environ["PATH"] = self.bin + os.pathsep + os.environ["PATH"]
        os.environ["SHIM_LOG"] = self.shim + ".log"
        os.environ.pop("SHIM_EXIT", None)

    def tearDown(self):
        mt.CANDIDATES = self.saved
        os.environ.clear()
        os.environ.update(self.env)
        self.tmp.cleanup()

    def run_tool(self, *args):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = mt.main(["move_team.py", *args])
        return code, out.getvalue(), err.getvalue()

    def apply(self, stage, repo=None):
        code, out, err = self.run_tool("apply", stage, self.brand, repo or self.repo)
        self.assertEqual(code, 0, out + err)
        return [l[6:] for l in out.splitlines() if l.startswith("wrote ")]

    def all_stages(self):
        return {s: self.apply(s) for s in ("copy", "rewrite", "merge", "protected")}

    def r(self, rel):
        return open(os.path.join(self.repo, rel), encoding="utf-8").read()


class MoveTool(Base):
    def test_mu1_copy_move_set(self):
        self.apply("copy")
        want = [f for f in mt.move_set(self.brand) if f not in mt.PROTECTED]
        self.assertIn("docs/retro/r1.md", want)
        self.assertIn(".claude/agent-memory/retro/MEMORY.md", want)
        for rel in want:
            self.assertTrue(os.path.isfile(os.path.join(self.repo, rel)), rel)
        self.assertEqual(mt.read_bytes(os.path.join(self.repo, "docs/retro/r1.md")),
                         mt.read_bytes(os.path.join(self.brand, "docs/retro/r1.md")))
        self.assertFalse(os.path.lexists(os.path.join(self.repo, "docs/link.md")), "symlink followed")
        self.assertFalse(os.path.exists(os.path.join(self.repo, "docs/design/catalog/shot.png")), "Q1: PNG copied")
        self.assertTrue(os.path.isfile(os.path.join(self.repo, "docs/design/notes.md")))
        self.assertTrue(os.path.isfile(os.path.join(self.repo, "docs/plans/.gitkeep")))

    def test_mu2_skip_list(self):
        for p in (".dev.vars*", ".env*", ".DS_Store", "__pycache__", "*.pyc"):
            self.assertIn(p, mt.SKIP)
        put(self.brand, "docs/agents/x.skipme", "skip me")
        put(self.brand, "docs/agents/tools/__pycache__/x.cpython-314.pyc", "bytes")
        put(self.brand, "docs/agents/tools/y.pyc", "bytes")
        saved = list(mt.SKIP)
        mt.SKIP.append("*.skipme")
        try:
            self.apply("copy")
        finally:
            mt.SKIP[:] = saved
        self.assertFalse(os.path.exists(os.path.join(self.repo, "docs/agents/x.skipme")))
        self.assertFalse(os.path.exists(os.path.join(self.repo, "docs/.DS_Store")))
        self.assertFalse(os.path.exists(os.path.join(self.repo, "docs/agents/tools/__pycache__")))
        self.assertFalse(os.path.exists(os.path.join(self.repo, "docs/agents/tools/y.pyc")))

    def test_mu3_rules_and_near_misses(self):
        rows = {
            "pnpm --dir studio test": "pnpm test",
            "a `pnpm --dir studio` script": "a `pnpm` script",
            "git -C studio diff": "git diff",
            "`studio/e2e/<slug>.coverage.md`": "`e2e/<slug>.coverage.md`",
            "(studio/app/locales/en/*)": "(app/locales/en/*)",
            "restrict-paths.sh studio/test/ studio/e2e/\"": "restrict-paths.sh test/ e2e/\"",
            "studio/.github/": ".github/",
            "studio/.wrangler/deploy/": ".wrangler/deploy/",
        }
        for before, after in rows.items():
            self.assertEqual(mt.rewrite_text("x.md", before), after, before)
        for same in ("studio.cimelia.pl", "preview-studio.cimelia.pl", "design4pro/studio.cimelia.pl",
                     "feat/studio-staging", "docs/plans/studio-staging.md", "Cimelia Studio",
                     "`studio/` alone", "outside `studio/`:", "end studio/", 'pnpm --dir "$X" test',
                     "git -C ../x status", "e2e/studio/x"):
            self.assertEqual(mt.rewrite_text("x.md", same), same, same)

    def test_mu4_hand_rewrites(self):
        self.apply("rewrite")
        for wid, path, before, after in mt.W:
            text = self.r(path)
            self.assertNotIn(before, text, wid)
            self.assertEqual(text.count(after.replace("studio/", "") if wid == "W6" else after), 1, wid)
        put(self.brand, ".claude/agents/planner.md", agent_text("planner").replace(BODY_W["W2"][1], "gone"))
        code, _, err = self.run_tool("apply", "rewrite", self.brand, self.repo)
        self.assertEqual(code, 1)
        self.assertIn("planner.md W2", err)
        put(self.brand, ".claude/agents/planner.md", agent_text("planner") + BODY_W["W2"][1] + "\n")
        code, _, err = self.run_tool("apply", "rewrite", self.brand, self.repo)
        self.assertEqual(code, 1)
        self.assertIn("found 2 times", err)

    def test_mu5_rewrite_is_stable(self):
        self.apply("copy")
        self.apply("rewrite")
        first = tree_digest(self.repo)
        self.assertEqual(self.apply("rewrite"), [])
        self.assertEqual(tree_digest(self.repo), first)
        self.assertEqual(self.apply("copy"), [], "a rerun of copy must leave rewritten live files alone")

    def test_mu6_protected_files(self):
        wrote = self.all_stages()
        for stage in ("copy", "rewrite", "merge"):
            for rel in wrote[stage]:
                self.assertNotIn(rel, mt.PROTECTED, stage)
                self.assertFalse(rel.startswith(".claude/hooks/"), stage)
        self.assertEqual(sorted(wrote["protected"]), sorted(mt.PROTECTED))
        self.assertEqual(self.r("CLAUDE.md"), CLAUDE_CAND)
        self.assertEqual(self.r(".claude/hooks/guard-secrets.py"), "# guard\n")
        self.assertTrue(os.stat(os.path.join(self.repo, ".claude/hooks/restrict-paths.sh")).st_mode & stat.S_IXUSR)

    def test_mu7_check_finds_old_prefix(self):
        for stage in ("copy", "rewrite", "merge"):
            self.apply(stage)
        code, out, _ = self.run_tool("check", self.repo)  # MV10 at step 4: exactly the 5 protected files
        self.assertEqual(code, 1)
        found = [l for l in out.splitlines() if l.startswith("finding: ")]
        self.assertEqual(sorted(l.split()[2] for l in found), sorted(mt.PROTECTED), out)
        self.assertTrue(all(l.startswith("finding: missing: ") for l in found), out)
        self.apply("protected")
        code, out, _ = self.run_tool("check", self.repo)
        self.assertEqual(code, 0, out)
        self.assertIn("check: 0 findings", out)
        with open(os.path.join(self.repo, "docs/agents/lessons.md"), "a") as f:
            f.write("Run pnpm --dir studio test.\n")
        code, out, _ = self.run_tool("check", self.repo)
        self.assertEqual(code, 1)
        self.assertIn("RW1: docs/agents/lessons.md", out)
        self.assertNotIn("docs/retro/r1.md", out)
        self.assertNotIn("move-team-into-studio.md", out)

    def test_mu8_check_src_drift(self):
        self.all_stages()
        code, out, _ = self.run_tool("check", self.repo, "--src", self.brand)
        self.assertEqual(code, 0, out)
        with open(os.path.join(self.brand, "docs/retro/r1.md"), "a") as f:
            f.write("later\n")
        with open(os.path.join(self.brand, ".claude/hooks/verifier-gate.py"), "a") as f:
            f.write("# later\n")
        put(self.brand, "docs/agents/browser-checks.md", "changed\n")
        os.remove(os.path.join(self.brand, "docs/design/notes.md"))
        code, out, _ = self.run_tool("check", self.repo, "--src", self.brand)
        self.assertEqual(code, 1)
        self.assertIn("history differs from <brand>: docs/retro/r1.md", out)
        self.assertIn("candidate source changed since the candidates were written: .claude/hooks/verifier-gate.py", out)
        self.assertIn("live file differs from rewrite(<brand>): docs/agents/browser-checks.md", out)
        self.assertIn("in <repo> but not in <brand>: docs/design/notes.md", out)
        code, _, err = self.run_tool("apply", "protected", self.brand, self.repo)
        self.assertEqual(code, 1, "protected must refuse a stale candidate")
        self.assertIn("verifier-gate.py", err)

    def test_mu9_never_writes_brand(self):
        before = tree_digest(self.brand)
        self.all_stages()
        self.run_tool("check", self.repo, "--src", self.brand)
        self.assertEqual(tree_digest(self.brand), before)

    def test_mu10_refused_roots(self):
        shutil.rmtree(os.path.join(self.repo, ".git"))
        self.assertEqual(self.run_tool("apply", "copy", self.brand, self.repo)[0], 2)
        put(self.repo, ".git", "gitdir: elsewhere\n")  # a worktree's .git is a file: accepted
        self.assertEqual(self.run_tool("apply", "merge", self.brand, self.repo)[0], 0)
        put(self.repo, "package.json", '{"name": "other"}\n')
        self.assertEqual(self.run_tool("apply", "copy", self.brand, self.repo)[0], 2)
        for sub in ("docs/x", ".claude/x", "studio-copy"):
            inner = make_repo(os.path.join(self.brand, sub))
            code, _, err = self.run_tool("apply", "copy", self.brand, inner)
            self.assertEqual(code, 2, sub)
            self.assertIn("inside", err)
        self.assertEqual(self.run_tool("apply", "copy", os.path.join(self.brand, "docs"), self.repo)[0], 2)

    def test_mu11_merge(self):
        launch = self.r(".claude/launch.json")
        self.apply("merge")
        link = os.path.join(self.repo, ".claude/skills/react-router")
        self.assertEqual(os.readlink(link), "../../.agents/skills/react-router")
        self.assertTrue(os.path.isfile(os.path.join(link, "SKILL.md")))
        self.assertEqual(os.readlink(os.path.join(self.repo, ".claude/skills/shadcn")), "../../.agents/skills/shadcn")
        self.assertEqual(self.r(".claude/launch.json"), launch)
        self.assertEqual(mt.read_bytes(os.path.join(self.repo, ".mcp.json")),
                         mt.read_bytes(os.path.join(self.brand, ".mcp.json")))

    def test_mu12_gitignore_once(self):
        self.apply("merge")
        text = self.r(".gitignore")
        for line in mt.gitignore_lines():
            self.assertEqual(text.splitlines().count(line), 1, line)
        self.assertIn("/docs/design/**/*.png", text)
        self.assertNotIn("/.claude/agent-memory/\n", text)
        self.assertEqual(self.apply("merge"), [])
        self.assertEqual(self.r(".gitignore"), text)

    def test_mu13_check_agents(self):
        self.all_stages()
        put(self.repo, ".claude/agents/tester.md", self.r(".claude/agents/tester.md").replace("test/ e2e/", "test/ e2e/ docs/"))
        put(self.repo, ".claude/agents/zz-probe.md", "---\nname: zz-probe\n---\n")
        code, out, _ = self.run_tool("check", self.repo)
        self.assertEqual(code, 1)
        self.assertIn("prefix: tester", out)
        self.assertIn("agents: 13 files", out)

    def test_mu14_base_guard(self):
        self.assertEqual(mt.BASE, "develop", "Q4 was answered develop")
        self.assertEqual(self.run_tool("check", self.repo, "--base", "staging")[0], 2)
        self.assertEqual(self.run_tool("apply", "copy", self.brand, self.repo, "--base", "")[0], 2)
        self.assertEqual(self.run_tool("check", self.repo)[0], 1)  # no stages yet: findings, but the base passed
        with open(self.shim + ".log") as f:
            self.assertEqual(f.read().split(), ["-C", self.repo, "merge-base", "--is-ancestor", "origin/develop", "HEAD"])
        self.run_tool("check", self.repo, "--base", "main")
        with open(self.shim + ".log") as f:
            self.assertIn("origin/main", f.read())
        os.environ["SHIM_EXIT"] = "1"
        code, _, err = self.run_tool("apply", "copy", self.brand, self.repo)
        self.assertEqual(code, 1)
        self.assertIn("does not descend from origin/develop", err)
        self.assertFalse(os.path.exists(os.path.join(self.repo, "docs")), "nothing written after a failed base check")
        os.environ["SHIM_EXIT"] = "128"
        self.assertEqual(self.run_tool("apply", "copy", self.brand, self.repo)[0], 1, "unreadable base stops apply")

    def test_mu15_q2_redaction(self):
        self.apply("copy")
        text = self.r(mt.REDACT[0])
        self.assertEqual(text, "Install\ncd <brand folder>\nnext\n")
        self.assertNotIn("/Users/", text)
        code, out, _ = self.run_tool("check", self.repo, "--src", self.brand)
        self.assertNotIn(mt.REDACT[0], out, "the redacted copy is the expected history")

    def test_mu16_claude_candidate(self):
        rules = ["- pnpm only. Never npm/yarn.",
                 "- **One session changes `studio/` at a time.** Scratch (`../cimelia-scratch/<slug>/`, with its"
                 " own `--store-dir`), never under `studio/`. A `pnpm --dir studio` script.",
                 "- Done = `pnpm --dir studio typecheck`.", "- r4", "- r5", "- `pnpm --dir studio db:generate`",
                 "- r7", "- Production (`db:migrate:remote`).", "- r9", "- r10", "- r11",
                 "- CI: whatever it says today, even after the A.8.4 paste."]
        brand_md = "# x\n\n| table |\n\n## Working rules (all agents)\n\n" + "\n".join(rules) + "\n"
        app = ["- **A:** `pnpm --dir studio test`."] + [f"- **B{i}:** b" for i in range(6)] + \
              ["- **Skills:** in `.agents/skills/` (and linked from the root `.claude/skills/`). End."]
        out = mt.claude_candidate(brand_md, "# app\n\nTeam rules are in `../CLAUDE.md`.\n\n" + "\n".join(app) + "\n")
        self.assertTrue(out.startswith("# Cimelia Studio\n"))
        lines = out.split("## Working rules (all agents)\n\n")[1].splitlines()
        self.assertEqual(len(lines), 12)
        self.assertEqual(lines[-1], mt.CLAUDE_CI_LINE)
        self.assertIn("One session changes this checkout at a time.", lines[1])
        self.assertIn("A `pnpm` script.", lines[1])
        self.assertIn("`pnpm db:migrate:remote`", lines[7])
        self.assertEqual(lines[3:5], ["- r4", "- r5"])
        self.assertNotIn("Team rules are in", out)
        self.assertNotIn("| table |", out)
        self.assertIn("in `.agents/skills/`, linked from `.claude/skills/`. End.", out)
        with self.assertRaises(mt.Stop):
            mt.claude_candidate(brand_md.replace("- CI:", "- Other:"), "\n".join(app))

    def test_mu17_candidates_outdir(self):
        own = mt.CANDIDATES
        before = tree_digest(own)
        link = os.path.join(self.tmp.name, "link-to-own")
        os.symlink(own, link)
        for outdir in (os.path.join(self.tmp.name, "elsewhere"), self.repo, os.path.join(self.repo, ".claude"),
                       os.path.join(self.brand, "docs"), os.path.join(own, "sub"), os.path.dirname(own)):
            code, out, err = self.run_tool("candidates", self.brand, outdir)
            self.assertEqual(code, 2, outdir)
            self.assertIn("refused: ", err)
            self.assertEqual(out, "", outdir)
        self.assertFalse(os.path.exists(os.path.join(self.tmp.name, "elsewhere")), "refused before any write")
        self.assertEqual(tree_digest(own), before)
        for outdir in (own, link):  # its own folder, also through a symlink: past the guard
            code, _, err = self.run_tool("candidates", self.brand, outdir)
            self.assertNotIn("refused", err, outdir)
            self.assertIn("stopped: CLAUDE.md", err, "the fixture brand has no rules section")


@unittest.skipUnless(os.environ.get("MOVE_TEAM_BRAND"), "set MOVE_TEAM_BRAND to a copy of the brand folder")
class AppendixRows(unittest.TestCase):
    """Every changed line of the rewrite is a RW/W/gen row of the appendix (§A.4, §A.6, §A.7);
    keep rows stay. Line numbers are matched with the text, so a shifted file reports its offset."""

    def test_rows(self):
        brand = os.environ["MOVE_TEAM_BRAND"]
        app = open(os.path.join(brand, "docs/plans/move-team-into-studio-rewrites.md"), encoding="utf-8").read()
        short = {"agents/": "docs/agents/", "plans/": "docs/plans/", "deploy/": "docs/deploy/"}
        rows = {}
        for sec in ("A.4", "A.6", "A.7"):
            body = app.split(f"## {sec}", 1)[1].split("\n## ", 1)[0]
            for m in re.finditer(r"^\| ([^|]+?) \| (\d+) \| (\w+) \|", body, re.M):
                f, line, kind = m.group(1).strip(), int(m.group(2)), m.group(3)
                f = ".claude/agents/" + f if "/" not in f else f
                for a, b in short.items():
                    f = b + f[len(a):] if f.startswith(a) else f
                rows.setdefault(f, {})[line] = kind
        new = mt.rewritten(brand)
        changed_files = {rel for rel, data in new.items()
                         if data != mt.read_bytes(os.path.join(brand, rel))}
        self.assertEqual(changed_files - set(rows), set(), "files changed that the appendix does not list")
        offsets = {}
        for f, kinds in rows.items():
            a = mt.read_text(os.path.join(brand, f)).split("\n")
            b = new[f].decode("utf-8").split("\n")
            self.assertEqual(len(a), len(b), f)
            changed = {i + 1 for i in range(len(a)) if a[i] != b[i]}
            want = {n for n, k in kinds.items() if k != "keep"}
            keep = {n for n, k in kinds.items() if k == "keep"}
            if changed != want:
                shift = {c - w for c, w in zip(sorted(changed), sorted(want))}
                self.assertEqual(len(changed), len(want), f"{f}: changed {sorted(changed)}, appendix {sorted(want)}")
                self.assertEqual(len(shift), 1, f"{f}: changed {sorted(changed)}, appendix {sorted(want)}")
                offsets[f] = shift.pop()
            off = offsets.get(f, 0)
            self.assertFalse({n + off for n in keep} & changed, f"{f}: a keep row changed")
        if offsets:
            print(f"\nAppendixRows: line numbers shifted (file: offset): {offsets}")


if __name__ == "__main__":
    unittest.main(verbosity=1)

#!/usr/bin/env python3
"""Tests for the batch-2 team checks of docs/agents/proposals/2026-12-05-workstreams-optimization.md:
plan_lint.py (P1), hygiene.py (X2), lessons_lint.py (L1), metrics.py (M1, retro mode).

  python3 -I docs/agents/tools/test_team_tools.py [<repo root>]

Run from the repo root; the root defaults to the cwd. Fixtures are in docs/agents/tools/fixtures/;
git cases build throwaway repos in a temp folder. Home paths and token-shaped strings are built by
concatenation, so this file never holds one.
"""
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.abspath(sys.argv.pop(1) if len(sys.argv) > 1 and not sys.argv[1].startswith("-") else os.getcwd())
TOOLS = os.path.join(ROOT, "docs", "agents", "tools")
FIX = os.path.join(TOOLS, "fixtures")
PLAN_LINT = os.path.join(TOOLS, "plan_lint.py")
HYGIENE = os.path.join(TOOLS, "hygiene.py")
LESSONS_LINT = os.path.join(TOOLS, "lessons_lint.py")
LEAK = os.path.join(TOOLS, "leak_check.py")
METRICS = os.path.join(TOOLS, "metrics.py")

HOME = "/Us" + "ers/alice"           # a home prefix, never written whole in this file
TOKEN = "gh" + "p_" + "B" * 36       # a token shape leak_check.py reports
TOKEN2 = "gh" + "p_" + "Z" * 40      # another one
GIT_ENV = {"GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.invalid",
           "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.invalid",
           "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}


def run(script, *args, cwd=None, stdin=None):
    r = subprocess.run([sys.executable, "-I", script, *args], cwd=cwd or ROOT, input=stdin,
                       capture_output=True, text=True, env={**os.environ, **GIT_ENV})
    return r.returncode, r.stdout + r.stderr


def sha12(line):
    """The baseline's content pin: sha256 of the line without its line end, first 12 hex."""
    return hashlib.sha256(line.encode()).hexdigest()[:12]


def last(out):
    lines = [l for l in out.splitlines() if l.strip()]
    return lines[-1] if lines else ""


class Repo:
    """A throwaway git repo on branch `develop`."""

    def __init__(self):
        self.dir = tempfile.mkdtemp()
        self.git("init", "-q", "-b", "develop")

    def git(self, *args):
        return subprocess.run(["git", "-C", self.dir, *args], check=True, capture_output=True, text=True,
                              env={**os.environ, **GIT_ENV}).stdout

    def put(self, rel, text, mode="w"):
        path = os.path.join(self.dir, rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, mode) as fh:
            fh.write(text)

    def commit(self, msg="c"):
        self.git("add", "-A")
        self.git("commit", "-q", "--allow-empty", "-m", msg)

    def branch(self, name):
        self.git("checkout", "-q", "-b", name)

    def close(self):
        shutil.rmtree(self.dir, ignore_errors=True)


def clean_plan():
    with open(os.path.join(FIX, "plans", "clean.md"), encoding="utf-8") as fh:
        return fh.read()


# --- plan_lint.py (P1) -------------------------------------------------------------------------

class PlanLint(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.probes = os.path.join(FIX, "plans", "probes.md")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def lint(self, text, name="p.md", *extra):
        path = os.path.join(self.tmp, name)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(text)
        return run(PLAN_LINT, "--probes", self.probes, *extra, path)

    def test_clean_plan_passes(self):
        code, out = run(PLAN_LINT, "--probes", self.probes, os.path.join(FIX, "plans", "clean.md"))
        self.assertEqual(code, 0, out)
        self.assertEqual(last(out), "plan_lint: 1 plan(s), 0 error(s), 0 warning(s)")

    def test_e2_missing_section(self):
        code, out = self.lint(clean_plan().replace("## 6. Tests", "## 6. Checks"))
        self.assertEqual(code, 1, out)
        self.assertIn("missing section: Tests", out)

    def test_e3_long_status(self):
        code, out = self.lint(clean_plan().replace("Status: rev 1", "a\nb\nc\nd\nStatus: rev 1"))
        self.assertEqual(code, 1, out)
        self.assertIn("lines between the title and the first section", out)

    def test_e4_ac_defined_twice(self):
        code, out = self.lint(clean_plan().replace("- AC-2 (step 2)", "- AC-1 (step 2)"))
        self.assertEqual(code, 1, out)
        self.assertIn("AC-1 defined twice", out)

    def test_e5_two_trees_without_table(self):
        text = clean_plan()
        start = text.index("### 3.1 Who writes where")
        text = text[:start] + text[text.index("## 4. Steps"):]
        code, out = self.lint(text)
        self.assertEqual(code, 1, out)
        self.assertIn("no \"Who writes where\" table", out)

    def test_e5_table_misses_a_writer(self):
        lines = [l for l in clean_plan().splitlines(True) if not l.startswith("| 4.2 | tester")]
        code, out = self.lint("".join(lines))
        self.assertEqual(code, 1, out)
        self.assertIn("no row for tester", out)

    def test_e6_unverified_without_id(self):
        code, out = self.lint(clean_plan().replace("`unverified`, T1.", "`unverified`."))
        self.assertEqual(code, 1, out)
        self.assertIn("`unverified` with no claim id", out)

    def test_warning_implementer_step_on_unverified_claim(self):
        code, out = self.lint(clean_plan().replace("in the worktree (T2).", "in the worktree (T1)."))
        self.assertEqual(code, 0, out)
        self.assertIn("warning: T1 is unverified", out)
        self.assertEqual(last(out), "plan_lint: 1 plan(s), 0 error(s), 1 warning(s)")

    def test_index_plan_needs_only_goal(self):
        code, out = self.lint("# Index\n\nStatus: split.\n\n## Parts\n| Part | File |\n|---|---|\n"
                              "| A | `docs/plans/x-a.md` |\n\n## 1. Goal\nDo it.\n")
        self.assertEqual(code, 0, out)

    def test_skipped_names(self):
        code, out = run(PLAN_LINT, os.path.join(FIX, "plans", "probes.md"))
        self.assertEqual(code, 0, out)
        self.assertIn("skipped", out)

    def test_skip_list_patterns(self):
        broken = "# Not a plan\n\nNo sections here.\n"
        names = ["archive/old.md", "x-research.md", "x-appendix.md", "x-probes.md"]
        paths = []
        for n in names:
            path = os.path.join(self.tmp, "docs", "plans", n)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w", encoding="utf-8") as fh:
                fh.write(broken)
            paths.append(path)
        code, out = run(PLAN_LINT, "--probes", self.probes, *paths)
        self.assertEqual(code, 0, out)
        self.assertEqual(out.count("skipped: "), len(names), out)
        self.assertEqual(last(out), "plan_lint: 0 plan(s), 0 error(s), 0 warning(s)")
        code, out = self.lint(broken, "x-rewrites.md")
        self.assertEqual(code, 1, out)
        self.assertIn("missing section: Goal", out)

    def test_skip_list_matches_suffix_and_archive_prefix_only(self):
        # S9: a skip word inside the name, or an archive/ folder outside docs/plans/, is still linted.
        broken = "# Not a plan\n\nNo sections here.\n"
        names = ["docs/plans/x-probes-0e.md", "docs/plans/x-research-notes.md", "docs/plans/x-appendixes.md",
                 "docs/plans/sub/archive/old.md", "docs/other/archive/old.md"]
        paths = []
        for n in names:
            path = os.path.join(self.tmp, n)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w", encoding="utf-8") as fh:
                fh.write(broken)
            paths.append(path)
        code, out = run(PLAN_LINT, "--probes", self.probes, *paths)
        self.assertEqual(code, 1, out)
        self.assertNotIn("skipped: ", out)
        self.assertEqual(out.count("missing section: Goal"), len(names), out)

    def test_moving_parts_heading_is_not_an_index(self):
        code, out = self.lint("# Plan\n\nStatus: rev 1.\n\n## 1. Goal\nDo it.\n\n## 2. Moving parts\nA, B.\n")
        self.assertEqual(code, 1, out)
        self.assertIn("missing section: Scope", out)

    def test_brief_row_verbatim_passes(self):
        brief = ("Goal: x\nWrites: | 4.1 | implementer | worktree `.worktrees/x` | `app/server/x.ts` "
                 "| commit on the task branch |\nChecks: gate\n")
        code, out = run(PLAN_LINT, "--brief", os.path.join(FIX, "plans", "clean.md"), "-", stdin=brief)
        self.assertEqual(code, 0, out)

    def test_brief_without_the_row_fails(self):
        brief = "Goal: x\nWrites: `app/server/x.ts` in the main checkout\nChecks: gate\n"
        code, out = run(PLAN_LINT, "--brief", os.path.join(FIX, "plans", "clean.md"), "-", stdin=brief)
        self.assertEqual(code, 1, out)
        self.assertIn("carries no row", out)

    def test_brief_without_writes_fails(self):
        code, out = run(PLAN_LINT, "--brief", os.path.join(FIX, "plans", "clean.md"), "-", stdin="Goal: x\n")
        self.assertEqual(code, 1, out)
        self.assertIn("no Writes:", out)


class PlanLintChanged(unittest.TestCase):
    """--changed: size only for changed plans (old ones grandfathered), AC ids against the base."""

    def setUp(self):
        self.repo = Repo()
        big = clean_plan().replace("## 6. Tests", "".join(f"filler {i}\n" for i in range(810)) + "## 6. Tests")
        self.big = big
        self.repo.put("docs/plans/big.md", big)
        self.repo.put("docs/plans/small.md", clean_plan())
        self.repo.commit("base")
        self.repo.branch("task")

    def tearDown(self):
        self.repo.close()

    def changed(self, *extra):
        return run(PLAN_LINT, "--changed", "--base", "develop", "--repo", self.repo.dir, *extra)

    def test_big_plan_passes_plain(self):
        self.assertGreater(self.big.count("\n"), 800)
        code, out = run(PLAN_LINT, os.path.join(self.repo.dir, "docs/plans/big.md"))
        self.assertEqual(code, 0, out)

    def test_untouched_big_plan_is_grandfathered(self):
        code, out = self.changed()
        self.assertEqual(code, 0, out)
        self.assertEqual(last(out), "plan_lint: 0 plan(s), 0 error(s), 0 warning(s)")

    def test_touched_big_plan_fails_on_size(self):
        self.repo.put("docs/plans/big.md", self.big + "one more line\n")
        self.repo.commit("touch")
        code, out = self.changed()
        self.assertEqual(code, 1, out)
        self.assertIn("lines > 500", out)

    def test_uncommitted_and_untracked_plans_count(self):
        self.repo.put("docs/plans/new.md", clean_plan().replace("## 6. Tests", "## 6. Checks"))
        code, out = self.changed()
        self.assertEqual(code, 1, out)
        self.assertIn("new.md", out)

    def test_dropped_ac_without_note_fails(self):
        self.repo.put("docs/plans/small.md", clean_plan().replace("- AC-2 (step 2): the thing is tested.\n", ""))
        code, out = self.changed()
        self.assertEqual(code, 1, out)
        self.assertIn("AC-2 is at the base", out)

    def test_dropped_ac_with_note_passes(self):
        text = clean_plan().replace("- AC-2 (step 2): the thing is tested.\n", "")
        text = text.replace("- rev 1: first draft.", "- rev 2: AC-2 dropped (the user, 2026-01-02).\n- rev 1: first draft.")
        self.repo.put("docs/plans/small.md", text)
        code, out = self.changed()
        self.assertEqual(code, 0, out)

    def test_missing_base_is_explicit(self):
        code, out = run(PLAN_LINT, "--changed", "--base", "origin/nope", "--repo", self.repo.dir)
        self.assertEqual(code, 2, out)
        self.assertIn("base 'origin/nope' not found", out)
        self.assertIn("fetch-depth", out)
        self.assertIn(f"in '{self.repo.dir}'.", out)  # V4: the repo is quoted

    def test_no_merge_base_is_explicit(self):
        self.repo.git("checkout", "-q", "--orphan", "lone")
        self.repo.commit("lone")
        self.repo.git("checkout", "-q", "task")
        code, out = run(PLAN_LINT, "--changed", "--base", "lone", "--repo", self.repo.dir)
        self.assertEqual(code, 2, out)
        self.assertIn("no merge base", out)
        self.assertIn(f"in '{self.repo.dir}'.", out)  # V4

    def test_non_ascii_plan_names_count(self):
        broken = clean_plan().replace("## 6. Tests", "## 6. Checks")
        self.repo.put("docs/plans/\u0105\u0119.md", broken)
        self.repo.commit("committed")
        self.repo.put("docs/plans/za\u017c\u00f3\u0142\u0107.md", broken)
        code, out = self.changed()
        self.assertEqual(code, 1, out)
        self.assertIn("docs/plans/\u0105\u0119.md:1: error: missing section: Tests", out)
        self.assertIn("docs/plans/za\u017c\u00f3\u0142\u0107.md:1: error: missing section: Tests", out)

    def test_plain_mode_with_base_checks_ac_ids(self):
        self.repo.put("docs/plans/small.md", clean_plan().replace("- AC-2 (step 2): the thing is tested.\n", ""))
        path = os.path.join(self.repo.dir, "docs/plans/small.md")
        code, out = run(PLAN_LINT, "--base", "develop", "--repo", self.repo.dir, path)
        self.assertEqual(code, 1, out)
        self.assertIn("AC-2 is at the base", out)
        code, out = run(PLAN_LINT, path)
        self.assertEqual(code, 0, out)


# --- hygiene.py (X2) ---------------------------------------------------------------------------

class Hygiene(unittest.TestCase):
    def setUp(self):
        self.repo = Repo()
        self.repo.put("README.md", "clean\n")
        self.repo.put(".gitignore", "ignored.txt\n")
        self.repo.commit("base")
        self.repo.branch("task")

    def tearDown(self):
        self.repo.close()

    def hy(self, *extra):
        return run(HYGIENE, "--base", "develop", "--repo", self.repo.dir, *extra)

    def test_clean_tree(self):
        code, out = self.hy()
        self.assertEqual(code, 0, out)
        self.assertEqual(last(out), "hygiene: ok")

    def test_home_path_reported_without_text(self):
        self.repo.put("notes.md", "line one\nsee " + HOME + "/dev/x\n")
        code, out = self.hy()
        self.assertEqual(code, 1, out)
        self.assertIn("new home notes.md:2", out)
        self.assertNotIn("alice", out)
        self.assertEqual(last(out), "hygiene: 1 new")

    def test_ci_home_and_placeholders_are_not_hits(self):
        self.repo.put("ci.md", "/home/runner/work/x\n/" + "Users/<name>/x\n'/" + "Users/'\n")
        code, out = self.hy()
        self.assertEqual(code, 0, out)

    def test_other_linux_home_is_a_hit(self):
        self.repo.put("ci.md", "/home/" + "bob/x\n")
        code, out = self.hy()
        self.assertEqual(code, 1, out)

    def test_ignored_file_never_scanned(self):
        self.repo.put("ignored.txt", HOME + "/x\n")
        code, out = self.hy()
        self.assertEqual(code, 0, out)

    def test_binary_in_diff(self):
        self.repo.put("img.png", "\x89PNG\x00\x01\x02", mode="w")
        self.repo.commit("bin")
        code, out = self.hy()
        self.assertEqual(code, 1, out)
        self.assertIn("new binary img.png", out)

    def test_deleted_binary_is_not_a_hit(self):
        self.repo.git("checkout", "-q", "develop")
        self.repo.put("old.png", "\x89PNG\x00\x01\x02")
        self.repo.commit("bin on develop")
        self.repo.git("checkout", "-q", "task")
        self.repo.git("merge", "-q", "--ff-only", "develop")
        self.repo.git("rm", "-q", "old.png")
        self.repo.commit("drop bin")
        code, out = self.hy()
        self.assertEqual(code, 0, out)
        self.assertNotIn("old.png", out)

    def test_leak_check_failure_is_a_usage_error(self):
        tools = tempfile.mkdtemp()
        try:
            shutil.copy(HYGIENE, tools)
            with open(os.path.join(tools, "leak_check.py"), "w") as fh:
                fh.write("import sys\nprint('boom', file=sys.stderr)\nsys.exit(3)\n")
            code, out = run(os.path.join(tools, "hygiene.py"), "--base", "develop", "--repo", self.repo.dir)
        finally:
            shutil.rmtree(tools, ignore_errors=True)
        self.assertEqual(code, 2, out)
        self.assertIn("hygiene: leak_check.py failed (exit 3, 0 HIT line(s)): boom", out)
        self.assertNotIn("Traceback", out)

    def test_no_merge_base_is_explicit(self):
        self.repo.git("checkout", "-q", "--orphan", "lone")
        self.repo.commit("lone")
        self.repo.git("checkout", "-q", "task")
        code, out = run(HYGIENE, "--base", "lone", "--repo", self.repo.dir)
        self.assertEqual(code, 2, out)
        self.assertIn("no merge base", out)
        self.assertIn(f"in '{self.repo.dir}'.", out)  # V4

    def test_untracked_binary(self):
        self.repo.put("img.bin", "a\x00b")
        code, out = self.hy()
        self.assertEqual(code, 1, out)
        self.assertIn("new binary img.bin", out)

    def test_leak_reported(self):
        self.repo.put("leak.txt", "X=" + TOKEN + "\n")
        code, out = self.hy()
        self.assertEqual(code, 1, out)
        self.assertIn("new leak:github-token leak.txt:1", out)
        self.assertNotIn(TOKEN, out)

    def base(self, *entries):
        path = os.path.join(self.repo.dir, "base.txt")
        with open(path, "w", encoding="utf-8") as fh:
            fh.write("# kind path[:line] hash — reason\n" + "".join(e + "\n" for e in entries))
        return "--baseline", path

    def test_baseline_hits_pass(self):
        self.repo.put("notes.md", "x\n" + HOME + "/dev\n")
        self.repo.put("leak.txt", "X=" + TOKEN + "\n")
        code, out = self.hy(*self.base(f"home notes.md:2 {sha12(HOME + '/dev')} — a fake path in a fixture",
                                       f"leak:github-token leak.txt:1 {sha12('X=' + TOKEN)} — a fake token"))
        self.assertEqual(code, 0, out)
        self.assertIn(f"known home notes.md:2 {sha12(HOME + '/dev')}", out)
        self.assertEqual(last(out), "hygiene: ok")
        self.assertNotIn(TOKEN, out)

    def test_stale_entry_fails(self):
        # S2: an entry that no longer matches (file gone, or its line moved) exits 1.
        self.repo.put("leak.txt", "X=" + TOKEN + "\n")
        entry = f"leak:github-token leak.txt:1 {sha12('X=' + TOKEN)} — a fake token"
        code, out = self.hy(*self.base(entry, f"home gone.md:3 {'0' * 12} — removed since"))
        self.assertEqual(code, 1, out)
        self.assertIn(f"stale baseline entry: home gone.md:3 {'0' * 12}", out)
        self.assertEqual(last(out), "hygiene: 1 stale")
        self.repo.put("leak.txt", "moved down\nX=" + TOKEN + "\n")
        code, out = self.hy(*self.base(entry))
        self.assertEqual(code, 1, out)
        self.assertIn("new leak:github-token leak.txt:2", out)
        self.assertIn("stale baseline entry: leak:github-token leak.txt:1", out)

    def test_swapped_value_on_a_baselined_line_fails(self):
        # S2: the entry is pinned to the line's content, so a new value on the same line is new.
        self.repo.put("p.sh", "X=" + TOKEN + "\n")
        args = self.base(f"leak:github-token p.sh:1 {sha12('X=' + TOKEN)} — a fake token")
        code, out = self.hy(*args)
        self.assertEqual(code, 0, out)
        self.repo.put("p.sh", "X=" + TOKEN2 + "\n")
        code, out = self.hy(*args)
        self.assertEqual(code, 1, out)
        self.assertIn(f"new leak:github-token p.sh:1 {sha12('X=' + TOKEN2)}", out)
        self.assertNotIn(TOKEN2, out)

    def test_second_pattern_on_a_baselined_line_fails(self):
        # S2: each pattern on a line needs its own entry.
        line = "X=" + TOKEN + " PASSWORD=" + "q" * 30
        self.repo.put("p.sh", line + "\n")
        code, out = self.hy(*self.base(f"leak:github-token p.sh:1 {sha12(line)} — a fake token"))
        self.assertEqual(code, 1, out)
        self.assertIn(f"new leak:assigned-secret p.sh:1 {sha12(line)}", out)
        self.assertIn(f"known leak:github-token p.sh:1 {sha12(line)}", out)

    def test_old_baseline_format_is_a_usage_error(self):
        code, out = self.hy(*self.base("home notes.md:2 — no hash"))
        self.assertEqual(code, 2, out)
        self.assertIn("no reason", out)

    def test_baseline_entry_needs_a_reason(self):
        code, out = self.hy(*self.base(f"home notes.md:2 {'0' * 12}"))
        self.assertEqual(code, 2, out)
        self.assertIn("no reason", out)

    def test_candidates_print_keys_only(self):
        self.repo.put("leak.txt", "X=" + TOKEN + "\n")
        code, out = self.hy("--candidates")
        self.assertEqual(code, 0, out)
        self.assertEqual(out.strip(), f"leak:github-token leak.txt:1 {sha12('X=' + TOKEN)}")

    def stub(self, body):
        tools = tempfile.mkdtemp()
        try:
            shutil.copy(HYGIENE, tools)
            with open(os.path.join(tools, "leak_check.py"), "w") as fh:
                fh.write("import sys\nrepo = sys.argv[sys.argv.index('--repo') + 1]\n" + body)
            return run(os.path.join(tools, "hygiene.py"), "--base", "develop", "--repo", self.repo.dir,
                       *self.base(f"leak:github-token leak.txt:1 {sha12('X=' + TOKEN)} — a fake token"))
        finally:
            shutil.rmtree(tools, ignore_errors=True)

    def test_leak_check_crash_after_a_baselined_hit_is_a_usage_error(self):
        # S3a / V3: a partial scan that printed only known hits must not pass.
        self.repo.put("leak.txt", "X=" + TOKEN + "\n")
        code, out = self.stub(f"print(f'HIT {{repo}}/leak.txt:1 github-token {sha12('X=' + TOKEN)}')\n"
                              "sys.exit(3)\n")
        self.assertEqual(code, 2, out)
        self.assertIn("leak_check.py failed", out)

    def test_leak_check_summary_count_must_match(self):
        self.repo.put("leak.txt", "X=" + TOKEN + "\n")
        code, out = self.stub(f"print(f'HIT {{repo}}/leak.txt:1 github-token {sha12('X=' + TOKEN)}')\n"
                              "print(f'ok: {repo}: 0 hit(s)')\n")
        self.assertEqual(code, 2, out)
        self.assertIn("leak_check.py failed", out)

    def test_newline_in_a_file_name_is_reported(self):
        # S3b: the name is escaped, so the HIT line stays whole and the hit is new.
        self.repo.put("known.sh", "X=" + TOKEN + "\n")
        self.repo.put("evil\nname.sh", "X=" + TOKEN2 + "\n")
        code, out = self.hy(*self.base(f"leak:github-token known.sh:1 {sha12('X=' + TOKEN)} — a fake token"))
        self.assertEqual(code, 1, out)
        self.assertIn("new leak:github-token evil\\x0aname.sh:1", out)

    def test_large_text_file_needs_an_entry(self):
        # S4: a text file over 2 MB is not scanned, so it is a hit of its own.
        self.repo.put("big.txt", "x" * 2_000_001 + "\nX=" + TOKEN + "\n")
        code, out = self.hy()
        self.assertEqual(code, 1, out)
        self.assertIn("new large big.txt ", out)
        self.assertNotIn(TOKEN, out)

    def test_former_known_file_is_scanned(self):
        # S1: leak_check.py had a file-wide skip for vitest.config.ts; a new secret there is a hit.
        self.repo.put("vitest.config.ts", "a\nBETTER_AUTH_SECRET=" + "k" * 40 + "\n")
        code, out = self.hy()
        self.assertEqual(code, 1, out)
        self.assertIn("new leak:assigned-secret vitest.config.ts:2", out)

    def test_missing_base_is_explicit(self):
        code, out = run(HYGIENE, "--base", "origin/nope", "--repo", self.repo.dir)
        self.assertEqual(code, 2, out)
        self.assertIn("base 'origin/nope' not found", out)
        self.assertIn(f"in '{self.repo.dir}'.", out)  # V4


# --- leak_check.py (S1, S3b, S4, S5 of the batch-2 security review) ----------------------------

class LeakCheck(unittest.TestCase):
    def setUp(self):
        self.repo = Repo()

    def tearDown(self):
        self.repo.close()

    def lc(self):
        return run(LEAK, "--repo", self.repo.dir)

    def test_json_key_is_a_hit(self):
        self.repo.put("c.json", '{"CLOUDFLARE_API_TOKEN": "' + "m" * 40 + '"}\n')
        code, out = self.lc()
        self.assertEqual(code, 1, out)
        self.assertIn("c.json:1 assigned-secret", out)
        self.assertNotIn("m" * 24, out)

    def test_lowercase_name_is_a_hit(self):
        self.repo.put("c.yml", 'secret: "' + "n" * 40 + '"\n')
        code, out = self.lc()
        self.assertEqual(code, 1, out)
        self.assertIn("c.yml:1 assigned-secret", out)

    def test_short_or_plain_values_are_not_hits(self):
        self.repo.put("c.ts", "const tokenTtl = 3600;\npassword: z.string().min(8),\n")
        code, out = self.lc()
        self.assertEqual(code, 0, out)

    def test_former_known_file_is_scanned(self):
        self.repo.put("vitest.config.ts", "a\nBETTER_AUTH_SECRET=" + "k" * 40 + "\n")
        code, out = self.lc()
        self.assertEqual(code, 1, out)
        self.assertIn("vitest.config.ts:2 assigned-secret", out)

    def test_control_characters_in_names_are_escaped(self):
        self.repo.put("evil\nname.sh", "X=" + TOKEN + "\n")
        code, out = self.lc()
        self.assertEqual(code, 1, out)
        hits = [l for l in out.splitlines() if l.startswith("HIT ")]
        self.assertEqual(len(hits), 1, out)
        self.assertIn("evil\\x0aname.sh:1 github-token", hits[0])
        self.assertNotIn("\nname.sh", out)

    def test_large_text_file_is_a_hit(self):
        self.repo.put("big.txt", "x" * 2_000_001 + "\n")
        code, out = self.lc()
        self.assertEqual(code, 1, out)
        self.assertIn("big.txt:0 large-file", out)


# --- lessons_lint.py (L1) ----------------------------------------------------------------------

class LessonsLint(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.root = os.path.join(FIX, "lessons")
        with open(os.path.join(self.root, "ok.md"), encoding="utf-8") as fh:
            self.ok = fh.read()

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def ll(self, *extra, text=None):
        path = os.path.join(self.root, "ok.md")
        if text is not None:
            path = os.path.join(self.tmp, "lessons.md")
            with open(path, "w", encoding="utf-8") as fh:
                fh.write(text)
        return run(LESSONS_LINT, "--file", path, "--root", self.root,
                   "--retros", os.path.join(FIX, "retros"), *extra)

    def test_shape_ok_with_bare_none_warning(self):
        code, out = self.ll()
        self.assertEqual(code, 0, out)
        self.assertIn("warning: L6", out)
        self.assertEqual(last(out), "lessons_lint: 7 rows, 0 error(s), 1 warning(s)")

    def test_five_cells(self):
        code, out = self.ll(text=self.ok.replace("| L2 | 01-01 |", "| L2 |"))
        self.assertEqual(code, 1, out)
        self.assertIn("L2: 5 cells", out)

    def test_id_twice(self):
        code, out = self.ll(text=self.ok.replace("| L3 |", "| L2 |"))
        self.assertEqual(code, 1, out)
        self.assertIn("L2 twice", out)

    def test_enforced_by_empty(self):
        code, out = self.ll(text=self.ok.replace("`exists.md` | prompt | 2026-01-10", "`exists.md` |  | 2026-01-10"))
        self.assertEqual(code, 1, out)
        self.assertIn("L2: \"Enforced by\" is empty", out)

    def test_bad_review_by(self):
        code, out = self.ll(text=self.ok.replace("| 2026-01-10 |", "| soon |"))
        self.assertEqual(code, 1, out)
        self.assertIn("L2: \"Review by\"", out)

    def test_lives_in_missing(self):
        code, out = self.ll(text=self.ok.replace("`exists.md` | prompt | 2026-01-10", "`missing.md` | prompt | 2026-01-10"))
        self.assertEqual(code, 1, out)
        self.assertIn("L2: \"Lives in\" names missing.md", out)

    def test_lives_in_outside_the_root(self):
        # S10: absolute and `..` names are rejected without a lookup, even when the file exists.
        absolute = os.path.join(self.root, "exists.md")
        for name in (absolute, "../lessons/exists.md"):
            code, out = self.ll(text=self.ok.replace("`exists.md` | prompt | 2026-01-10", f"`{name}` | prompt | 2026-01-10"))
            self.assertEqual(code, 1, out)
            self.assertIn(f"L2: \"Lives in\" names {name}, which is not a repo-relative name", out)

    def test_due(self):
        code, out = self.ll("--due", "2026-02-01")
        self.assertEqual(code, 0, out)
        self.assertIn("due L2", out)
        self.assertNotIn("due L1", out)
        code, out = self.ll("--due", "2026-03-01")
        self.assertIn("due L1", out)

    def test_stale(self):
        code, out = self.ll("--stale")
        self.assertEqual(code, 0, out)
        stale = sorted(l.split()[1] for l in out.splitlines() if l.startswith("stale "))
        self.assertEqual(stale, ["L3", "L7"])
        code, out = self.ll("--stale", "1")
        stale = sorted(l.split()[1] for l in out.splitlines() if l.startswith("stale "))
        self.assertEqual(stale, ["L2", "L3", "L4", "L7"])

    def test_enforce(self):
        code, out = self.ll("--enforce")
        self.assertEqual(code, 0, out)
        hits = [l.split()[1] for l in out.splitlines() if l.startswith("enforce ")]
        self.assertEqual(hits, ["L4"])

    def test_real_lessons_file_passes(self):
        code, out = run(LESSONS_LINT)
        self.assertEqual(code, 0, out)


# --- metrics.py (M1, retro mode) ---------------------------------------------------------------

class Metrics(unittest.TestCase):
    def m(self, *extra):
        return run(METRICS, "--retros", os.path.join(FIX, "retros"), *extra)

    def test_json_values(self):
        code, out = self.m("--format", "json")
        self.assertEqual(code, 0, out)
        data = json.loads(out)
        rows = {r["retro"]: r for r in data["retros"]}
        a, b, g = rows["2026-01-01-alpha"], rows["2026-01-05-beta"], rows["2026-01-09-gamma"]
        self.assertEqual((a["loops"], a["cap_hit"], a["majors_loop2plus"]), (3, "yes", 1))
        self.assertEqual((a["brief_rework"], a["total_tokens"], a["over_150k"]), (1, "not given", "yes"))
        self.assertEqual((b["loops"], b["cap_hit"], b["majors_loop2plus"]), (2, "no", "not given"))
        self.assertEqual((b["brief_rework"], b["total_tokens"], b["over_150k"]), (1, 300000, "no"))
        self.assertEqual((g["loops"], g["majors_loop2plus"]), ("unparsed", "unparsed"))
        self.assertEqual((g["brief_rework"], g["total_tokens"], g["over_150k"]), ("not classified", "not given", "not given"))
        breaches = "\n".join(data["breaches"])
        for part in ("median 2.5 > 2", "cap hit in 2026-01-01-alpha", "major in loop >= 2 in 2026-01-01-alpha",
                     "`brief` in 2 retros", "run over 150k in 2026-01-01-alpha", "total not given in 2 retros"):
            self.assertIn(part, breaches)

    def test_markdown_and_since(self):
        code, out = self.m("--since", "2026-01-05")
        self.assertEqual(code, 0, out)
        self.assertNotIn("alpha", out)
        self.assertIn("| 2026-01-09-gamma | unparsed |", out)
        self.assertIn("Retros: 2", out)

    def test_cap_hit_by_limit_reached_or_override(self):
        tmp = tempfile.mkdtemp()
        try:
            for name, loops in (("2026-02-01-lim", "2 (limit reached, chief stopped)"),
                                ("2026-02-02-ovr", "two loops, then an override by the user"),
                                ("2026-02-03-plain", "2")):
                with open(os.path.join(tmp, name + ".md"), "w", encoding="utf-8") as fh:
                    fh.write(f"# R\n\n## Metrics\n| Item | Value |\n|---|---|\n| Verifier loops | {loops} |\n")
            code, out = run(METRICS, "--retros", tmp, "--format", "json")
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
        self.assertEqual(code, 0, out)
        rows = {r["retro"]: (r["loops"], r["cap_hit"]) for r in json.loads(out)["retros"]}
        self.assertEqual(rows, {"2026-02-01-lim": (2, "yes"), "2026-02-02-ovr": ("unparsed", "yes"),
                                "2026-02-03-plain": (2, "no")})

    def test_real_retros_report_gaps(self):
        code, out = run(METRICS)
        self.assertEqual(code, 0, out)
        self.assertTrue("unparsed" in out or "not given" in out, out)


if __name__ == "__main__":
    unittest.main(verbosity=1)

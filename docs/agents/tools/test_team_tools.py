#!/usr/bin/env python3
"""Tests for the team checks that remain: hygiene.py and leak_check.py.

  python3 -I docs/agents/tools/test_team_tools.py [<repo root>]

Run from the repo root; the root defaults to the cwd. Git cases build throwaway repos in a temp folder. Home paths and token-shaped strings are built by
concatenation, so this file never holds one.
"""
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.abspath(sys.argv.pop(1) if len(sys.argv) > 1 and not sys.argv[1].startswith("-") else os.getcwd())
TOOLS = os.path.join(ROOT, "docs", "agents", "tools")
HYGIENE = os.path.join(TOOLS, "hygiene.py")
LEAK = os.path.join(TOOLS, "leak_check.py")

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


if __name__ == "__main__":
    unittest.main(verbosity=1)

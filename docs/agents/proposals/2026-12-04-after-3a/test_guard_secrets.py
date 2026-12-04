#!/usr/bin/env python3
"""Cases for .claude/hooks/guard-secrets.py: the 41 cases of
docs/agents/proposals/2026-12-03-phase-2b-retro/test_guard_secrets.py (loaded
from that file, one source) plus the copy-rule cases below. Each command is a
string piped to the hook as JSON; nothing is executed and no file is read.

Usage (from the project root):
  python3 -I docs/agents/proposals/2026-12-04-after-3a/test_guard_secrets.py <hook.py> [<old-hook.py>]
Prints one line per case; exits 1 if any case gets the wrong result.
"""
import json
import os
import subprocess
import sys

H = "\n"
R = "rs" + "ync"  # spelled in two parts so this file can be shown with cat

here = os.path.dirname(os.path.abspath(__file__))
old_tests = os.path.join(here, "..", "2026-12-03-phase-2b-retro", "test_guard_secrets.py")
ns = {}
exec(open(old_tests).read().split("\ndef run")[0], ns)
CASES = list(ns["CASES"])

CASES += [
    # --- allowed: the word in text the shell does not run (false alarms today) ---
    ("allow", "retro memory edit, python heredoc (12-04 block)",
     "cd .claude/agent-memory/retro; python3 - <<'EOF'" + H
     + "s=open('MEMORY.md').read()" + H
     + "s=s.replace('A', '''- tester " + R + "-copies studio/ to break code." + H
     + "- **Parallel red first + copies of the app (R5, R8, R11).**''')" + H
     + "open('MEMORY.md','w').write(s)" + H + "EOF"),
    ("allow", "markdown table in a cat heredoc",
     "cat > docs/agents/x.md <<'EOF'" + H + "| Item | Fix |" + H + "| " + R + " copy | no |" + H + "EOF"),
    ("allow", "heredoc line starts with the word",
     "cat > docs/agents/x.md <<'EOF'" + H + R + " copies of the app conflict with A11." + H + "EOF"),
    ("allow", "word after ( in heredoc prose",
     "cat > docs/agents/x.md <<'EOF'" + H + "Copies (" + R + " to a scratch dir) are out." + H + "EOF"),
    ("allow", "tee heredoc", "tee notes.md >/dev/null <<'EOF'" + H + "; " + R + " -a a b" + H + "EOF"),
    ("allow", "grep for the word", "grep -rn " + R + " docs/retro .claude/agents"),
    ("allow", "rg for the word, quoted", 'rg -n "' + R + '" .claude/hooks'),
    ("allow", "echo prose", "echo 'red first on " + R + " copies'"),
    ("allow", "commit message names it", "git -C studio commit -m 'Explain " + R + " excludes'"),
    ("allow", "commit heredoc names it",
     "git -C studio commit -m \"$(cat <<'EOF'" + H + "Use " + R + " with excludes" + H + "EOF" + H + ')"'),
    ("allow", "with both excludes, after cd",
     "cd /x && " + R + " -a --exclude '.dev.vars*' --exclude '.env*' --exclude node_modules studio/ ../s/"),
    ("allow", "tar extract", "tar xzf archive.tgz -C ../s"),
    ("allow", "plain cp", "cp a.txt b.txt"),
    # --- blocked: copies the shell runs ---
    ("block", "after cd", "cd studio && " + R + " -a ./ ../copy/"),
    ("block", "full path", "/usr/bin/" + R + " -a a/ b/"),
    ("block", "sudo -u", "sudo -u me " + R + " -a a/ b/"),
    ("block", "env assignment", "env FOO=1 " + R + " -a a/ b/"),
    ("block", "bare assignment", "FOO=1 " + R + " -a a/ b/"),
    ("block", "timeout", "timeout 60 " + R + " -a a/ b/"),
    ("block", "xargs -n 1", "ls | xargs -n 1 " + R + " -a"),
    ("block", "find -exec", "find studio -maxdepth 0 -exec " + R + " -a {} ../c/ \\;"),
    ("block", "bash -c", "bash -c '" + R + " -a studio/ ../c/'"),
    ("block", "bash -lc, after &&", 'bash -lc "cd x && ' + R + ' -a a b"'),
    ("block", "eval", 'eval "' + R + ' -a a b"'),
    ("block", "$( ) in double quotes", 'echo "$(' + R + ' -a a b)"'),
    ("block", "backticks", "echo `" + R + " -a a b`"),
    ("block", "heredoc fed to bash", "bash <<'EOF'" + H + R + " -a a/ b/" + H + "EOF"),
    ("block", "heredoc script, then run",
     "cat > s.sh <<'EOF'" + H + R + " -a a/ b/" + H + "EOF" + H + "bash s.sh"),
    ("block", "unquoted heredoc runs $( )", "cat <<EOF" + H + "$(" + R + " -a a b)" + H + "EOF"),
    ("block", "heredoc without its end line", "cat > f <<'EOF'" + H + R + " -a a/ b/"),
    ("block", "for loop", "for d in a b; do " + R + " -a $d c/; done"),
    ("block", "brace group", "{ " + R + " -a a b; }"),
    ("block", "subshell", "(cd x; " + R + " -a a b)"),
    ("block", "if/then", "if true; then " + R + " -a a b; fi"),
    ("block", "next line", "ls" + H + R + " -a a b"),
    ("block", "unbalanced quote (fallback)", R + " -a a 'b"),
    ("block", "cp -R", "cp -R studio ../c"),
    ("block", "tar czf", "tar czf x.tgz studio"),
    ("block", "zip -r", "zip -r x.zip studio"),
    ("block", "ditto", "ditto studio ../c"),
    ("block", "scp -r", "scp -r studio host:/tmp/"),
    ("block", "only one exclude", R + " -a --exclude '.env*' studio/ ../c/"),
]


def run(hook, command):
    p = subprocess.run([sys.executable, "-I", hook], input=json.dumps({"tool_input": {"command": command}}),
                       capture_output=True, text=True)
    return "block" if p.returncode == 2 else "allow" if p.returncode == 0 else f"exit {p.returncode}"


def main():
    hook = sys.argv[1]
    old = sys.argv[2] if len(sys.argv) > 2 else None
    bad = 0
    for want, why, command in CASES:
        got = run(hook, command)
        was = run(old, command) if old else ""
        ok = got == want
        bad += not ok
        flag = "ok " if ok else "BAD"
        change = f" (today: {was})" if old and was != got else ""
        print(f"{flag} {want:5} {why}{change}")
    print(f"{len(CASES) - bad}/{len(CASES)} as expected")
    sys.exit(1 if bad else 0)


main()

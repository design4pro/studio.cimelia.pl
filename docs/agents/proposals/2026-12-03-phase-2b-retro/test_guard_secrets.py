#!/usr/bin/env python3
"""Cases for .claude/hooks/guard-secrets.py. Each command is a string piped to the
hook as JSON; nothing is executed and no file is read.

Usage: python3 -I test_guard_secrets.py <hook.py> [<old-hook.py>]
Prints one line per case; exits 1 if any case gets the wrong result.
"""
import json
import subprocess
import sys

H = "\n"
CASES = [
    # (expected, why, command)
    # --- blocked: names a secrets file as a path ---
    ("block", "read", "cat studio/.dev.vars"),
    ("block", "read .env variant", "grep -n API_KEY studio/.env.local"),
    ("block", "print a line", "sed -n 1p studio/.dev.vars"),
    ("block", "test for it", "test -e studio/.dev.vars && echo yes"),
    ("block", "git check-ignore", "git -C studio check-ignore -v .dev.vars"),
    ("block", "git log of the file", "git -C studio log --oneline -- .dev.vars"),
    ("block", "upper case (macOS)", "cat studio/.ENV"),
    ("block", "split by quotes", "cat studio/.de'v.va'rs"),
    # --- blocked: as a search or filter term (new) ---
    ("block", "retro 5.8 shape", "ls -la studio/build/server | grep dev.vars"),
    ("block", "escaped dot", "ls studio/build/server | grep -c 'dev\\.vars'"),
    ("block", "bracket dot", "ls -a studio | grep '[.]env'"),
    ("block", "find glob", "find studio/build -name '*.dev.vars*'"),
    ("block", "find .env*", "find studio -name '.env*' -not -path '*/node_modules/*'"),
    ("block", "grep regex \\.env", "grep -rl '\\.env' studio/build"),
    ("block", "rg glob", "rg --files -g '*.env*' studio"),
    ("block", "git log search", "git -C studio log --oneline -S '.dev.vars'"),
    ("block", "grep Vite source for .env (by design)", "grep -rn \"'.env'\" studio/node_modules/vite/dist"),
    # --- blocked: commit commands that still reach the file ---
    ("block", "path after the message", "git -C studio commit -m 'Deny secrets' -- .dev.vars"),
    ("block", "message runs a command", 'git -C studio commit -m "$(cat .dev.vars)"'),
    ("block", "message runs a command (backticks)", "git -C studio commit -m \"`cat .dev.vars`\""),
    ("block", "command after the commit", "git -C studio commit -m 'ok' && cat studio/.dev.vars"),
    ("block", "message from the file", "git -C studio commit -F .dev.vars"),
    ("block", "add before the commit", "git -C studio add .dev.vars && git -C studio commit -m 'x'"),
    ("block", "unquoted heredoc can expand",
     'git -C studio commit -m "$(cat <<EOF' + H + "Deny .dev.vars" + H + "EOF" + H + ')"'),
    ("block", "command after the heredoc",
     "git -C studio commit -m \"$(cat <<'EOF'" + H + "msg" + H + "EOF" + H + "cat .dev.vars" + H + "EOF" + H + ')"'),
    ("block", "commit text inside echo", "echo 'git commit -m ' && cat .dev.vars && echo ''"),
    # --- blocked: copy rule unchanged ---
    ("block", "copy without excludes", "rsync -a studio/ ../copy/"),
    # --- allowed: commit messages that name the file (new) ---
    ("allow", "retro case, single quotes",
     "git -C studio commit -m 'Deny .dev.vars and .env* in Vite fs.deny' vite.config.ts"),
    ("allow", "double quotes", 'git -C studio commit -m "Deny .dev.vars in fs.deny"'),
    ("allow", "Claude Code heredoc form",
     "git -C studio commit -m \"$(cat <<'EOF'" + H + "Deny .dev.vars and .env* in Vite fs.deny" + H + H
     + "Co-Authored-By: Claude <noreply@anthropic.com>" + H + "EOF" + H + ')"'),
    ("allow", "two -m paragraphs", "git -C studio commit -m 'Deny .dev.vars' -m 'Also .env.local'"),
    ("allow", "-am and --message=", "git -C studio commit -am 'Deny .env' && git -C studio commit --amend --message='Deny .dev.vars'"),
    ("allow", "add, then commit", "git -C studio add vite.config.ts && git -C studio commit -m 'Deny .dev.vars in fs.deny'"),
    # --- allowed: no secrets file named ---
    ("allow", "example file", "cat studio/.dev.vars.example"),
    ("allow", "rsync with both excludes", "rsync -a --exclude '.dev.vars*' --exclude '.env*' studio/ ../copy/"),
    ("allow", "process\\.env search", "grep -rn 'process\\.env' studio/app"),
    ("allow", "import.meta.env", "grep -rn import.meta.env studio/app"),
    ("allow", "env word in a message", "git -C studio commit -am 'Fix env parsing'"),
    ("allow", "rg exclude glob", "rg -g '!.env*' TODO studio"),
    ("allow", "plain test run", "pnpm --dir studio test"),
    ("allow", "vite config read", "grep -n 'fs' studio/vite.config.ts"),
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

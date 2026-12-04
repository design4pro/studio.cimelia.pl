#!/usr/bin/env python3
"""PreToolUse hook for Bash: keep .dev.vars and .env files out of every command.

Blocks (exit 2):
  1. Any command that names a secrets file (.dev.vars, .env, .env.local, ...),
     also as a search or filter term (grep dev.vars, find -name '*.env*',
     '\\.env', '[.]env'), except the committed examples (.dev.vars.example,
     .env.example), names inside --exclude arguments, and names inside a
     literal git commit message (-m '...', -m "...", or
     -m "$(cat <<'EOF' ... EOF)"). The rest of a commit command is scanned.
  2. Recursive copies or archives (rsync, cp -r/-R/-a, ditto, tar, zip -r,
     scp -r), where a command starts, that do not exclude both .dev.vars*
     and .env*.
A denial means: stop and report to the chief. Do not look for another way.
"""
import json
import re
import shlex
import sys

STOP = (
    " A denied command means stop: do not try another way to reach the same"
    " file. Report to the chief what you needed and why."
)

data = json.load(sys.stdin)
cmd = (data.get("tool_input") or {}).get("command") or ""

# Remove --exclude arguments and the committed example files before scanning.
EXCLUDE_ARG = re.compile(r"""--exclude(?:=|\s+)(?:'[^']*'|"[^"]*"|\S+)""")
scan = EXCLUDE_ARG.sub(" ", cmd)
scan = re.sub(r"\.(?:dev\.vars|env)\.example\b", " ", scan, flags=re.I)

# Blank literal git commit messages: a message is text, not a command.
# Tokenize like the shell; if that fails, scan the command as it is.
SEP = {";", "&", "&&", "|", "||", "(", ")"}
HEREDOC = re.compile(r"""\$\(cat\s+<<\s*'(\w+)'\n(?:.*\n)?\1\n?\s*\)""", re.S)


def literal(msg):
    """True if the shell cannot run anything from this message."""
    if "$" not in msg and "`" not in msg:
        return True
    m = HEREDOC.fullmatch(msg)
    # Quoted delimiter: the body is literal. The delimiter line must appear
    # once, so no command can follow the heredoc inside $( ).
    return bool(m) and msg.split("\n").count(m.group(1)) == 1


def blank_commit_messages(text):
    lex = shlex.shlex(text, posix=True, punctuation_chars=True)
    lex.whitespace_split = True
    lex.commenters = ""
    toks = list(lex)
    i = 0
    while i < len(toks):
        start = i == 0 or toks[i - 1] in SEP
        if start and toks[i] == "git":
            j = i + 1
            while j < len(toks) and toks[j].startswith("-"):
                j += 2 if toks[j] in ("-C", "-c") else 1
            if j < len(toks) and toks[j] == "commit":
                k = j + 1
                while k < len(toks) and toks[k] not in SEP:
                    t = toks[k]
                    if re.fullmatch(r"-[a-zA-Z]*m|--message", t) and k + 1 < len(toks):
                        if literal(toks[k + 1]):
                            toks[k + 1] = "''"
                        k += 2
                        continue
                    m = re.fullmatch(r"(-[a-zA-Z]*m|--message=)(.+)", t, re.S)
                    if m and literal(m.group(2)):
                        toks[k] = m.group(1) + "''"
                    k += 1
                i = k
                continue
        i += 1
    return " ".join(toks)


try:
    scan = blank_commit_messages(scan)
except ValueError:
    pass  # unbalanced quotes: keep the plain scan (fails closed)

# A secrets-file name, also as a search pattern: .env, \.env, [.]env, *.env*,
# .dev.vars, dev.vars, dev\.vars, dev[.]vars. The name must start after
# start, space, / quote = ( : * ^ { , or |, so `process.env`, `process\.env`
# and `import.meta.env` do not match. Case-insensitive: macOS paths are.
DOT = r"""(?:\\{0,2}\.|\[\.\])"""
SECRET = re.compile(
    r"""(?:^|[\s/'"=(:*^{,|])""" + DOT + r"""(?:dev""" + DOT + r"""vars|env)[.\w-]*"""
    r"""(?=$|[\s'";|&)*/$\\,}\]?+])""",
    re.I,
)
DEV_VARS = re.compile(r"""dev(?:\\{0,2}\.|\[\.\]|[?*])vars""", re.I)
if SECRET.search(scan) or DEV_VARS.search(scan):
    sys.stderr.write(
        "Blocked: this command names a secrets file (.dev.vars / .env), "
        "as a path or as a search term. Agents never read, copy, list, "
        "search for, test or print these files." + STOP + "\n"
    )
    sys.exit(2)

# Recursive copy or archive without both excludes. Match only where a command
# starts (line start, ; & | ( ` $( or find -exec, then optional wrappers such
# as sudo, env, xargs, timeout, bash -c), so the word "rsync" in prose inside a
# heredoc is not a copy. A heredoc fed to a shell still starts its lines there.
COPY = re.compile(
    r"""(?:^|[;&|(`]|\$\(|\s-exec(?:dir)?\s)\s*['"]?"""
    r"""(?:(?:sudo|env|xargs|nohup|time|nice|command|exec|eval|timeout|(?:ba|z)?sh)\b[^;&|\n]*?\s['"]?)*"""
    r"""(?:rsync\b|ditto\b|scp\s+(?:-\w*\s+)*-\w*r|cp\s+(?:-\w*\s+)*-\w*[rRa]|tar\s+(?:-?\w*c)|zip\s+(?:-\w*\s+)*-\w*r)""",
    re.M,
)
if COPY.search(cmd):
    excludes = " ".join(m.group(0) for m in EXCLUDE_ARG.finditer(cmd))
    if not (".dev.vars" in excludes and ".env" in excludes):
        sys.stderr.write(
            "Blocked: recursive copy or archive without excluding secrets. "
            "Use rsync with --exclude '.dev.vars*' --exclude '.env*' "
            "(cp -r, ditto, zip and scp cannot exclude; use rsync instead)." + STOP + "\n"
        )
        sys.exit(2)

sys.exit(0)

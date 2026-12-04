#!/usr/bin/env python3
"""PreToolUse hook for Bash: keep .dev.vars and .env files out of every command.

Blocks (exit 2):
  1. Any command that names a secrets file (.dev.vars, .env, .env.local, ...),
     also as a search or filter term (grep dev.vars, find -name '*.env*',
     '\\.env', '[.]env'), except the committed examples (.dev.vars.example,
     .env.example), names inside --exclude arguments, and names inside a
     literal git commit message (-m '...', -m "...", or
     -m "$(cat <<'EOF' ... EOF)"). The rest of a commit command is scanned.
     Heredoc bodies ARE scanned for this rule.
  2. Recursive copies or archives (rsync, ditto, cp -r/-R/-a, scp -r, tar c,
     zip -r) that do not exclude both .dev.vars* and .env*. Only a copy
     command the shell would run counts: the word at the start of a command
     (after ; & | ( $( ` newline, -exec, wrappers such as sudo, env, xargs,
     timeout, and inside sh/bash/zsh -c '...' and eval). Text the shell only
     passes on (arguments, quoted strings, the body of a heredoc with a quoted
     delimiter fed to anything but a shell) is not a copy. If the command
     cannot be parsed, the old word match decides (fails closed).
A denial means: stop and report to the chief. Do not look for another way.

Candidate 2026-12-04-after-3a. Rule 1 is unchanged from
docs/agents/proposals/2026-12-03-consolidated/guard-secrets.candidate.py.
"""
import json
import os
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
SEP = {";", "&", "&&", "|", "||", "(", ")", "|&", ";;"}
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

# ---------------------------------------------------------------------------
# Rule 2: recursive copy or archive without both excludes.

SHELLS = {"sh", "bash", "zsh", "dash", "ksh", "fish"}
WRAPPERS = {"sudo", "env", "xargs", "nohup", "time", "nice", "command",
            "exec", "timeout", "caffeinate", "stdbuf"}
# Options of a wrapper that take a separate value.
WRAPPER_VALUE_OPTS = {"-u", "-g", "-I", "-n", "-P", "-L", "-s", "-d", "-E",
                      "-k", "-S", "-C"}
KEYWORDS = {"{", "}", "!", "if", "then", "else", "elif", "do", "while",
            "until", "time", "in"}
OLD_COPY = re.compile(
    r"""(?:^|[\s;&|(`'"])(?:rsync\b|ditto\b|scp\s+(?:-\w*\s+)*-\w*r|cp\s+(?:-\w*\s+)*-\w*[rRa]|tar\s+(?:-?\w*c)|zip\s+(?:-\w*\s+)*-\w*r)"""
)
HD = re.compile(r"""(?<!<)<<(?!<)(-?)\s*(?:'([^'\n]+)'|"([^"\n]+)"|\\(\w+)|(\w+))""")


def receiver(line, start, end):
    """Base name of the command that reads the heredoc opened at line[start:end]."""
    before = re.split(r"""\$\(|[;&|(`]""", line[:start])[-1].split()
    words = [w for w in before if not re.fullmatch(r"\w+=.*|[0-9]*[<>].*", w)]
    if not words:  # e.g. `<<'EOF' cat > f`
        words = line[end:].split()
    while words and os.path.basename(words[0]) in WRAPPERS:
        words = [w for w in words[1:] if not w.startswith("-")]
    return os.path.basename(words[0].strip("'\"")) if words else ""


def substitutions(text):
    """The command substitutions in text, each from its $( or ` onwards."""
    return [text[m.end():] for m in re.finditer(r"\$\(|`", text)]


def strip_heredocs(text):
    """Drop heredoc bodies the shell does not run. Fails closed: a heredoc
    without its end line, or one fed to a shell, keeps its body."""
    lines = text.split("\n")
    out = []
    i = 0
    while i < len(lines):
        line = lines[i]
        out.append(line)
        i += 1
        for m in HD.finditer(line):
            dash = m.group(1)
            delim = next(g for g in m.groups()[1:] if g)
            quoted = m.group(5) is None
            body = []
            while i < len(lines) and (lines[i].lstrip("\t") if dash else lines[i]) != delim:
                body.append(lines[i])
                i += 1
            if i >= len(lines):  # no end line: keep everything
                out.extend(body)
                return "\n".join(out)
            i += 1  # the end line
            if receiver(line, m.start(), m.end()) in SHELLS | {"eval", "source", "."}:
                out.extend(body)
            elif not quoted:  # $( ) and backticks still run in the body
                for b in body:
                    out.extend(substitutions(b))
    return "\n".join(out)


def tokens(text):
    lex = shlex.shlex(text.replace("\n", " ; "), posix=True, punctuation_chars=True)
    lex.whitespace_split = True
    lex.commenters = ""
    return list(lex)


def runs_script(text):
    """True if text may run a shell or a script file (which this hook cannot
    read). Any such word counts, not only at a command start (fails closed)."""
    try:
        toks = tokens(text)
    except ValueError:
        return True
    for k, t in enumerate(toks):
        name = os.path.basename(t)
        if name in SHELLS | {"source", "eval"} or t.startswith("./") or t.endswith(".sh"):
            return True
        if t == "." and (k == 0 or toks[k - 1] in SEP):
            return True
    return False


def is_copy(name, args):
    if name in ("rsync", "ditto"):
        return True
    flags = [a for a in args if a.startswith("-")]
    if name == "cp":
        return any(re.fullmatch(r"-[A-Za-z]*[rRa][A-Za-z]*", f) or f in ("--recursive", "--archive") for f in flags)
    if name == "scp":
        return any(re.fullmatch(r"-[A-Za-z]*r[A-Za-z]*", f) for f in flags)
    if name == "zip":
        return any(re.fullmatch(r"-[A-Za-z]*r[A-Za-z]*", f) or f == "--recurse-paths" for f in flags)
    if name == "tar":
        return bool(args) and (bool(re.fullmatch(r"-?[A-Za-z]*c[A-Za-z]*", args[0])) or "--create" in args)
    return False


def runs_copy(text, depth=0, strip=True):
    """True if the shell would run a recursive copy or archive from text."""
    if depth > 4:
        return True  # nested too deep to judge: fail closed
    if strip:
        stripped = strip_heredocs(text)
        if stripped != text and runs_script(stripped):
            # A heredoc may have written a script this command then runs:
            # judge the heredoc bodies as commands (fails closed).
            return runs_copy(text, depth, strip=False)
        text = stripped
    try:
        toks = tokens(text)
    except ValueError:
        return bool(OLD_COPY.search(text))  # unparsable: fail closed
    # Command substitutions run wherever they appear, quoted or not.
    for t in toks:
        if ("$(" in t or "`" in t) and t not in ("$(", "`"):
            if any(runs_copy(s, depth + 1) for s in substitutions(t)):
                return True
    start = True
    i = 0
    while i < len(toks):
        t = toks[i]
        if t in SEP or t in ("-exec", "-execdir", "$", "`"):
            start = True
            i += 1
            continue
        if not start:
            i += 1
            continue
        if t in KEYWORDS or re.fullmatch(r"\w+=.*", t, re.S):
            i += 1
            continue
        name = os.path.basename(t.lstrip("`"))
        if name in WRAPPERS:
            i += 1
            while i < len(toks) and toks[i] not in SEP and (
                toks[i].startswith("-") or re.fullmatch(r"\w+=.*|[0-9.]+[smhd]?", toks[i], re.S)
            ):
                i += 2 if toks[i] in WRAPPER_VALUE_OPTS else 1
            continue
        args = []
        j = i + 1
        while j < len(toks) and toks[j] not in SEP and toks[j] not in ("-exec", "-execdir"):
            args.append(toks[j])
            j += 1
        if is_copy(name, args):
            return True
        if name in SHELLS:
            for k, a in enumerate(args[:-1]):
                if re.fullmatch(r"-[A-Za-z]*c[A-Za-z]*", a) and runs_copy(args[k + 1], depth + 1):
                    return True
        if name == "eval" and runs_copy(" ".join(args), depth + 1):
            return True
        start = False
        i += 1
    return False


if runs_copy(cmd):
    excludes = " ".join(m.group(0) for m in EXCLUDE_ARG.finditer(cmd))
    if not (".dev.vars" in excludes and ".env" in excludes):
        sys.stderr.write(
            "Blocked: recursive copy or archive without excluding secrets. "
            "Use rsync with --exclude '.dev.vars*' --exclude '.env*' "
            "(cp -r, ditto, zip and scp cannot exclude; use rsync instead)." + STOP + "\n"
        )
        sys.exit(2)

sys.exit(0)

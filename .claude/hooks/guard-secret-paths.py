#!/usr/bin/env python3
"""Blocks file tools on secrets files in any folder (proposal 2026-12-05-team-move-retros H1).
The settings `deny` globs may not reach folders beside the project (probes.md T28).
Grep `glob` / `type` and Glob `pattern`: docs/plans/guard-secret-paths.md §3."""
import fnmatch
import json
import os
import re
import sys
import unicodedata

PATTERNS = (".dev.vars*", ".env*")
# Sample secrets names, built from the PATTERNS stems, for matching a Grep `glob` the other way round.
SAMPLES = tuple(p.rstrip("*") + s for p in PATTERNS
                for s in ("", ".local", ".production", ".staging", ".preview", ".development", ".test"))
PATH_KEYS = ("file_path", "notebook_path", "path")
TYPES = ("ts", "js", "json", "md", "css", "html", "py", "yaml", "toml", "sql")  # Grep `type` allow list
GLOB_CHARS = r"[A-Za-z0-9._\-/*?{},! ]*"  # G1: anything else (backslash, classes, tab, non-ASCII) blocks
CAP = 64  # most brace alternatives
HINT = " End a Grep glob with a file pattern such as `**/*.ts`."


def parts_of(path):
    # NFKC + casefold: macOS disks are case-insensitive and `ſ` folds to `s`.
    return [unicodedata.normalize("NFKC", x).casefold() for x in path.replace("\\", "/").split("/")]


def forward(parts):
    # A part ending `.example` is a committed template (guard-secrets.py skips these too).
    return any(fnmatch.fnmatchcase(part, p) for part in parts if not part.endswith(".example") for p in PATTERNS)


def bad_path(path):
    # Check the path as given and with symlinks resolved.
    return forward(parts_of(path)) or forward(parts_of(os.path.realpath(path)))


def split_commas(s):
    """Split on commas outside braces; ValueError if the braces are unbalanced (G2)."""
    out, depth, cur = [], 0, ""
    for c in s:
        if c == "," and depth == 0:
            out.append(cur)
            cur = ""
            continue
        depth += (c == "{") - (c == "}")
        if depth < 0:
            raise ValueError("unbalanced braces")
        cur += c
    if depth:
        raise ValueError("unbalanced braces")
    return out + [cur]


def expand(s):
    """Expand braces fully, nested included; ValueError if unbalanced or over CAP alternatives."""
    i = s.find("{")
    if i < 0:
        if "}" in s:
            raise ValueError("unbalanced braces")
        return [s]
    depth = 0
    for j in range(i, len(s)):
        depth += (s[j] == "{") - (s[j] == "}")
        if depth == 0:
            break
    else:
        raise ValueError("unbalanced braces")
    alts = [a for opt in split_commas(s[i + 1:j]) for a in expand(opt)]
    rest = expand(s[j + 1:])
    if len(alts) * len(rest) > CAP:
        raise ValueError("too many alternatives")
    return [s[:i] + a + r for a in alts for r in rest]


def bad_grep_glob(glob):
    if not re.fullmatch(GLOB_CHARS, glob):
        return True
    try:
        for chunk in glob.split():  # G2: runs of spaces, then commas outside braces
            for piece in filter(None, split_commas(chunk)):
                if piece.startswith("!"):  # G3: an exclude only narrows the search
                    if piece[1:2] in ("", "!"):
                        return True
                    continue
                for alt in expand(piece):  # G4
                    parts = parts_of(alt)
                    if (forward(parts) or parts[-1] == ""
                            or any(fnmatch.fnmatchcase(s, parts[-1]) for s in SAMPLES)):
                        return True
    except ValueError:
        return True
    return False


def bad_glob_pattern(pattern):
    # Glob returns names, never contents: forward check only, after brace expansion.
    try:
        return any(forward(parts_of(alt)) for alt in expand(pattern))
    except ValueError:
        return True


def check(data):
    """None if the call may go on, else the text to add to the block message."""
    if not isinstance(data, dict):
        return ""
    ti = data.get("tool_input") or {}
    if not isinstance(ti, dict):
        return ""
    tool = data.get("tool_name")
    # Glob's `pattern` is a file glob; Grep's `pattern` is a content regex (`process.env`) and is not checked.
    keys = list(PATH_KEYS) + ["glob"] + (["pattern"] if tool == "Glob" else []) + (["type"] if tool == "Grep" else [])
    for k in keys:
        v = ti.get(k)
        if v is None:
            continue
        if not isinstance(v, str):
            return ""
        if k in PATH_KEYS:
            bad = bad_path(v)
        elif k == "type":
            bad = v not in TYPES
        elif k == "glob" and tool == "Grep":
            if bad_grep_glob(v):
                return HINT
            bad = False
        elif k == "pattern":
            bad = bad_glob_pattern(v)
        else:
            bad = forward(parts_of(v))
        if bad:
            return ""
    return None


try:
    msg = check(json.load(sys.stdin))
except Exception:  # fail closed: input we cannot read is blocked
    msg = ""
if msg is not None:
    print("Blocked: secrets files are off limits (CLAUDE.md). Stop and report what you needed." + msg, file=sys.stderr)
    sys.exit(2)

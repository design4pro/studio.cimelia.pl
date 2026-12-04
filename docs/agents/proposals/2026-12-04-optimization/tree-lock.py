#!/usr/bin/env python3
"""PreToolUse hook (Edit, Write, MultiEdit, NotebookEdit, Bash): one session per
working tree. A working tree is `studio/` or `.worktrees/<name>/`.

Candidate for .claude/hooks/tree-lock.py (proposal
docs/agents/proposals/2026-12-04-optimization.md, item H9). The user applies it,
only after probe O3 shows that a session's subagents report the session's own
session_id (otherwise one chief's agents would lock each other out).

A write into a tree (Edit/Write path; Bash running pnpm, or a git command that
changes the tree, against it) takes the tree's lock for this session_id, or
refreshes it. If another session holds a lock younger than TTL, the call is
blocked (exit 2). Locks live in <project>/../cimelia-scratch/.locks/ (outside
the project). Reads never lock. A stale lock: the user deletes the file the
message names.
"""
import json
import os
import re
import shlex
import sys
import time

ROOT = os.path.realpath(os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd())
LOCKS = os.environ.get("CIMELIA_LOCK_DIR") or os.path.join(os.path.dirname(ROOT), "cimelia-scratch", ".locks")
TTL = int(os.environ.get("CIMELIA_LOCK_TTL", 4 * 3600))
GIT_WRITES = {"add", "commit", "checkout", "switch", "merge", "rebase", "cherry-pick", "revert", "stash",
              "reset", "restore", "rm", "mv", "pull", "am", "apply", "clean", "worktree"}

data = json.load(sys.stdin)
sid = data.get("session_id") or "unknown"
tool = data.get("tool_name") or ""
inp = data.get("tool_input") or {}
cwd = data.get("cwd") or ROOT


def tree_of(path):
    p = os.path.realpath(path if os.path.isabs(path) else os.path.join(cwd, path))
    if not p.startswith(ROOT + os.sep):
        return None
    r = p[len(ROOT) + 1:]
    if r == "studio" or r.startswith("studio/"):
        return "studio"
    m = re.match(r"\.worktrees/([^/]+)(/|$)", r)
    return f".worktrees/{m.group(1)}" if m else None


trees = set()
if tool in ("Edit", "Write", "MultiEdit", "NotebookEdit"):
    t = tree_of(inp.get("file_path") or inp.get("notebook_path") or "")
    if t:
        trees.add(t)
elif tool == "Bash":
    cmd = inp.get("command") or ""
    try:
        lex = shlex.shlex(cmd.replace("\n", " ; "), posix=True, punctuation_chars=True)
        lex.whitespace_split = True
        lex.commenters = ""
        toks = list(lex)
    except ValueError:
        toks = cmd.split()
    here = tree_of(cwd)
    seg_start = True
    for i, t in enumerate(toks):
        if t in {";", "&", "&&", "|", "||", "(", ")"}:
            seg_start = True
            continue
        if seg_start and t == "cd" and i + 1 < len(toks):
            here = tree_of(toks[i + 1])
        if seg_start and os.path.basename(t) in ("pnpm", "git"):
            rest = toks[i + 1:]
            rest = rest[:next((k for k, x in enumerate(rest) if x in {";", "&", "&&", "|", "||", ")"}), len(rest))]
            target = here
            for k, x in enumerate(rest[:-1]):
                if x in ("--dir", "-C"):
                    target = tree_of(rest[k + 1])
            if os.path.basename(t) == "git":
                sub = next((x for k, x in enumerate(rest) if not x.startswith("-") and (k == 0 or rest[k - 1] not in ("-C", "-c"))), "")
                if sub not in GIT_WRITES:
                    target = None
            if target:
                trees.add(target)
        seg_start = False

os.makedirs(LOCKS, exist_ok=True)
for tree in sorted(trees):
    f = os.path.join(LOCKS, tree.replace("/", "__") + ".json")
    try:
        lock = json.load(open(f))
    except (OSError, ValueError):
        lock = None
    if lock and lock.get("session_id") != sid and time.time() - lock.get("ts", 0) < TTL:
        age = int((time.time() - lock["ts"]) / 60)
        sys.stderr.write(
            f"tree-lock: blocked: session {lock['session_id'][:8]} wrote to {tree}/ {age} min ago, and one"
            f" session changes a working tree at a time. Use your own tree (.worktrees/<slug>/), or ask"
            f" the user. If that session has ended, the user deletes {f}. Do not look for another way.\n")
        sys.exit(2)
    json.dump({"session_id": sid, "ts": time.time(), "tree": tree}, open(f, "w"))
sys.exit(0)

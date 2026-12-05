#!/usr/bin/env python3
"""Team config guard and snapshots. The project root is not a git repo, so
this hook is what keeps agent prompts, hooks and settings from changing
without the owner, and what lets the user roll a change back.

Candidate for .claude/hooks/protect-config.py (proposal
docs/agents/proposals/2026-12-04-optimization.md, item H8). The user applies it.

Modes:
  PreToolUse (Edit, Write, MultiEdit, NotebookEdit, Bash), no argument:
    USER_ONLY paths: no agent writes them (settings, hooks, scripts, .mcp.json,
      any .worktreeinclude). Only a session the user started with
      CIMELIA_CONFIG_EDIT=1 in its environment may.
    OWNED paths: only the named agent writes them, with Edit or Write
      (.claude/agents/, .claude/skills/, CLAUDE.md files, docs/agents/:
      improver; studio/.github/ and .worktrees/*/.github/: deployer).
    Before an allowed write to either set, the file's current text is saved
    to $SNAP/edits/<UTC>-<agent>-<path>, and one line goes to $SNAP/changes.log.
    Bash: a redirect, tee, sed -i, perl -i, cp, mv, rm, ln, chmod, truncate,
    install, rsync or dd whose target is a USER_ONLY or OWNED path is blocked
    for every agent (owners use Edit or Write, so the write is snapshotted).
  --snapshot (SessionStart): copies the team config to $SNAP/<UTC>/ when it
    differs from the newest snapshot, and keeps the newest KEEP snapshots.
$SNAP defaults to <project>/../cimelia-config-snapshots (outside the project).
"""
import datetime
import hashlib
import json
import os
import re
import shlex
import shutil
import sys

ROOT = os.path.realpath(os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd())
SNAP = os.environ.get("CIMELIA_SNAPSHOT_DIR") or os.path.join(os.path.dirname(ROOT), "cimelia-config-snapshots")
KEEP = 30
USER_OVERRIDE = os.environ.get("CIMELIA_CONFIG_EDIT") == "1"

USER_ONLY = [
    r"\.claude/settings(\.local)?\.json", r"\.claude/hooks/.*", r"\.claude/scripts/.*", r"\.mcp\.json",
    r"(.*/)?\.worktreeinclude", r"studio/\.claude/settings(\.local)?\.json", r"studio/\.mcp\.json",
    r"\.worktrees/[^/]+/\.claude/settings(\.local)?\.json", r"\.worktrees/[^/]+/\.mcp\.json",
]
OWNED = [  # (pattern, owner agent_type)
    (r"\.claude/agents/.*", "improver"), (r"\.claude/skills/.*", "improver"),
    (r"CLAUDE\.md", "improver"), (r"studio/CLAUDE\.md", "improver"), (r"docs/agents/.*", "improver"),
    (r"studio/\.github/.*", "deployer"), (r"\.worktrees/[^/]+/\.github/.*", "deployer"),
]
# The team config copied by --snapshot (relative to ROOT; dirs are walked).
SNAPSHOT_SET = [".claude/settings.json", ".claude/hooks", ".claude/scripts", ".claude/agents",
                "CLAUDE.md", "studio/CLAUDE.md", ".mcp.json", "docs/agents"]
SNAPSHOT_SKIP = re.compile(r"(^|/)(\.dev\.vars|\.env)|/proposals/")


def now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")


def rel(path):
    p = os.path.realpath(path if os.path.isabs(path) else os.path.join(ROOT, path))
    if p == ROOT or not p.startswith(ROOT + os.sep):
        return None
    return p[len(ROOT) + 1:]


def classify(r):
    """Return ('user', None), ('owned', owner) or (None, None)."""
    if r is None:
        return None, None
    if any(re.fullmatch(p, r) for p in USER_ONLY):
        return "user", None
    for p, owner in OWNED:
        if re.fullmatch(p, r):
            return "owned", owner
    return None, None


def block(msg):
    sys.stderr.write(f"protect-config: blocked: {msg} The project root has no git, so team config"
                     " changes only through its owner. A denial means stop: report to the chief"
                     " what you needed. Do not look for another way.\n")
    sys.exit(2)


def save_pre_image(r, agent):
    src = os.path.join(ROOT, r)
    os.makedirs(os.path.join(SNAP, "edits"), exist_ok=True)
    stamp = now()
    if os.path.isfile(src):
        dst = os.path.join(SNAP, "edits", f"{stamp}-{agent}-{r.replace('/', '__')}")
        shutil.copy2(src, dst)
        digest = hashlib.sha256(open(src, "rb").read()).hexdigest()[:16]
    else:
        digest = "new-file"
    with open(os.path.join(SNAP, "changes.log"), "a") as f:
        f.write(f"{stamp}\t{agent}\t{r}\tbefore={digest}\n")


# ----------------------------------------------------------------- snapshot mode
def snapshot():
    files = {}
    for item in SNAPSHOT_SET:
        p = os.path.join(ROOT, item)
        if os.path.isfile(p):
            files[item] = p
        elif os.path.isdir(p):
            for d, dirs, names in os.walk(p, followlinks=False):
                for n in names:
                    full = os.path.join(d, n)
                    r = os.path.relpath(full, ROOT)
                    if not SNAPSHOT_SKIP.search("/" + r) and not os.path.islink(full):
                        files[r] = full
    h = hashlib.sha256()
    for r in sorted(files):
        h.update(r.encode() + b"\0" + open(files[r], "rb").read() + b"\0")
    digest = h.hexdigest()
    os.makedirs(SNAP, exist_ok=True)
    snaps = sorted(d for d in os.listdir(SNAP) if re.fullmatch(r"\d{8}T\d+Z", d))
    if snaps:
        try:
            if open(os.path.join(SNAP, snaps[-1], "DIGEST")).read().strip() == digest:
                return
        except OSError:
            pass
    dest = os.path.join(SNAP, now())
    for r, full in files.items():
        os.makedirs(os.path.dirname(os.path.join(dest, r)), exist_ok=True)
        shutil.copy2(full, os.path.join(dest, r))
    open(os.path.join(dest, "DIGEST"), "w").write(digest + "\n")
    for old in (snaps + [os.path.basename(dest)])[:-KEEP]:
        shutil.rmtree(os.path.join(SNAP, old), ignore_errors=True)


if sys.argv[1:] == ["--snapshot"]:
    try:
        snapshot()
    except Exception as e:  # never stop a session from starting
        sys.stderr.write(f"protect-config --snapshot failed: {e}\n")
    sys.exit(0)

# ----------------------------------------------------------------- PreToolUse mode
data = json.load(sys.stdin)
tool = data.get("tool_name") or ""
inp = data.get("tool_input") or {}
agent = data.get("agent_type") or "main"

if tool in ("Edit", "Write", "MultiEdit", "NotebookEdit"):
    r = rel(inp.get("file_path") or inp.get("notebook_path") or "")
    kind, owner = classify(r)
    if kind is None:
        sys.exit(0)
    if USER_OVERRIDE:
        save_pre_image(r, "user")
        sys.exit(0)
    if kind == "user":
        block(f"{r} is changed only by the user (settings, hooks, scripts, MCP config, .worktreeinclude).")
    if agent != owner:
        block(f"{r} belongs to the {owner}; this is {agent}.")
    save_pre_image(r, agent)
    sys.exit(0)

if tool != "Bash":
    sys.exit(0)

# Bash: find write targets. Text-level, like guard-secrets; owners use Edit or Write.
cmd = inp.get("command") or ""
cwd = data.get("cwd") or ROOT
WRITERS = {"tee", "cp", "mv", "rm", "ln", "chmod", "chown", "truncate", "install", "rsync", "dd",
           "unlink", "rmdir", "touch"}
INPLACE = {"sed", "perl", "gsed"}


def target_rel(t):
    t = t.strip("'\"")
    if t.startswith("of="):
        t = t[3:]
    return rel(t if os.path.isabs(t) else os.path.join(cwd, t))


targets = []
try:
    lex = shlex.shlex(cmd.replace("\n", " ; "), posix=True, punctuation_chars=True)
    lex.whitespace_split = True
    lex.commenters = ""
    toks = list(lex)
except ValueError:
    toks = cmd.split()
COPY_LIKE = {"cp", "rsync", "install", "ln", "dd"}  # only the last operand is written


def flush(name, args):
    pos = [a for a in args if not a.startswith("-") or a.startswith("of=")]
    if name in COPY_LIKE:
        targets.extend([a for a in pos if a.startswith("of=")] or pos[-1:])
    elif name in WRITERS:
        targets.extend(pos)
    elif name in INPLACE and any(re.fullmatch(r"-[a-zA-Z]*i.*", a) for a in args):
        targets.extend(pos)


cur, args, skip = None, [], False
for i, t in enumerate(toks):
    if skip:
        skip = False
        continue
    if t in {";", "&", "&&", "|", "||", "(", ")", "|&"}:
        flush(cur, args)
        cur, args = None, []
        continue
    if t in (">", ">>", ">|", "&>", "&>>"):
        if i + 1 < len(toks):
            targets.append(toks[i + 1])
        skip = True
        continue
    m = re.fullmatch(r"\d?>>?(.+)", t)
    if m:
        targets.append(m.group(1))
        continue
    if cur is None:
        if re.fullmatch(r"\w+=.*", t, re.S) or os.path.basename(t) in ("sudo", "env", "xargs", "command", "exec", "nohup", "timeout"):
            continue
        cur = os.path.basename(t)
        continue
    args.append(t)
flush(cur, args)

for t in targets:
    r = target_rel(t)
    kind, owner = classify(r)
    if kind and not USER_OVERRIDE:
        block(f"this command writes {r} through Bash. "
              + ("Only the user changes it." if kind == "user" else f"The {owner} changes it with Edit or Write."))
sys.exit(0)

#!/usr/bin/env python3
"""PreToolUse hook for Bash: git, GitHub and production commands.

Candidate for .claude/hooks/guard-git.py (proposal
docs/agents/proposals/2026-12-04-optimization.md, items H6 and H7). The user
applies it. It implements the hook part of docs/plans/studio-staging-appendix.md
App. A3 (probe P29) in two stages.

Classes, most severe wins across every simple command in the line:
  DENY (exit 2)   never done by an agent:
                  force push, push that deletes, push to main or develop,
                  --mirror/--all; reset --hard/--merge; clean -f; checkout
                  of paths, restore of the work tree, switch --discard-changes;
                  branch -D/-f/-M; stash drop/clear; worktree remove --force;
                  update-ref -d, reflog expire/delete, gc --prune,
                  filter-branch, filter-repo; gh pr merge, gh pr review
                  --approve, any API merge or review; gh auth
                  token/login/switch/refresh/logout/setup-git; gh repo delete;
                  security find-*-password.
  SETTINGS        rulesets, branch protection, environments, Actions secrets,
                  variables and permissions, run approve/rerun/cancel,
                  workflow run/enable/disable, repo edit. Stage A: ASK (the
                  staging setup rows Y9 part 2 and Y10b still need them, each
                  with the user's yes). Stage B (after staging plan step 14):
                  DENY. Change STAGE below.
  ASK (prompt)    production and publishing: any other git push; wrangler
                  except a read-only allow-list or --local; pnpm deploy and
                  db:migrate:remote; other gh api writes.
Unparsable input fails closed (DENY if a deny word appears, else ASK).
A denial means stop and report. Do not look for another way.
"""
import json
import os
import re
import shlex
import subprocess
import sys

STAGE = os.environ.get("GUARD_GIT_STAGE", "A")  # set by the user only (hook env)
PROTECTED_BRANCHES = {"main", "develop"}
ALLOW, ASK, DENY = 0, 1, 2
STOP = (" A denial means stop: do not try another way to reach the same result."
        " Report to the chief what you needed and why.")

SEP = {";", "&", "&&", "|", "||", "(", ")", "|&", ";;", "\n"}
SHELLS = {"sh", "bash", "zsh", "dash", "ksh"}
WRAPPERS = {"sudo", "env", "xargs", "nohup", "time", "nice", "command", "exec",
            "timeout", "caffeinate", "stdbuf"}

data = json.load(sys.stdin)
cmd = (data.get("tool_input") or {}).get("command") or ""
cwd = data.get("cwd") or os.getcwd()
verdicts = []  # (level, reason)


def add(level, reason):
    verdicts.append((level, reason))


def tokens(text):
    lex = shlex.shlex(text.replace("\n", " ; "), posix=True, punctuation_chars=True)
    lex.whitespace_split = True
    lex.commenters = ""
    return list(lex)


def segments(toks):
    seg = []
    for t in toks:
        if t in SEP:
            if seg:
                yield seg
            seg = []
        else:
            seg.append(t)
    if seg:
        yield seg


def strip_prefix(seg):
    """Drop VAR=x assignments and wrappers such as sudo, env, timeout 5."""
    i = 0
    while i < len(seg):
        t = seg[i]
        if re.fullmatch(r"\w+=.*", t, re.S):
            i += 1
        elif os.path.basename(t) in WRAPPERS:
            i += 1
            while i < len(seg) and (seg[i].startswith("-") or re.fullmatch(r"[0-9.]+[smhd]?|\w+=.*", seg[i], re.S)):
                i += 1
        else:
            break
    return seg[i:]


def settings(reason):
    add(DENY if STAGE == "B" else ASK, reason + (" (staging stage A: needs your yes)" if STAGE != "B" else ""))


# ----------------------------------------------------------------- git
def git_dir_and_args(args):
    """Return (dir, rest) after global options such as -C dir and -c k=v."""
    d = cwd
    i = 0
    while i < len(args) and args[i].startswith("-"):
        a = args[i]
        if a == "-C" and i + 1 < len(args):
            d = os.path.join(d, args[i + 1])
            i += 2
        elif a in ("-c", "--git-dir", "--work-tree", "--namespace") and i + 1 < len(args):
            i += 2
        else:
            i += 1
    return d, args[i:]


def current_branch(d):
    try:
        r = subprocess.run(["git", "-C", d, "rev-parse", "--abbrev-ref", "HEAD"],
                           capture_output=True, text=True, timeout=5)
        return r.stdout.strip() if r.returncode == 0 else None
    except Exception:
        return None


def check_push(d, args):
    flags = [a for a in args if a.startswith("-")]
    pos = [a for a in args if not a.startswith("-")]
    for f in flags:
        if f in ("-f", "--force", "--mirror", "--all", "--delete", "-d", "--prune", "--force-if-includes") \
                or f.startswith("--force-with-lease") or re.fullmatch(r"-[a-zA-Z]*f[a-zA-Z]*", f):
            return add(DENY, f"git push {f} rewrites or deletes remote history")
    refspecs = pos[1:]
    for r in refspecs:
        if r.startswith("+"):
            return add(DENY, f"git push {r}: a + refspec is a force push")
        if r.startswith(":"):
            return add(DENY, f"git push {r}: deletes a remote branch")
        dst = r.split(":")[-1]
        dst = re.sub(r"^refs/heads/", "", dst)
        if dst in PROTECTED_BRANCHES or (dst == "HEAD" and current_branch(d) in PROTECTED_BRANCHES):
            return add(DENY, f"git push to {dst}: only pull requests change {dst}")
    if not refspecs:
        b = current_branch(d)
        if b is None or b in PROTECTED_BRANCHES:
            return add(DENY, f"git push with no refspec on branch {b!r}: name the branch")
    add(ASK, "git push is a production action: needs your yes")


def check_git(args):
    d, rest = git_dir_and_args(args)
    if not rest:
        return
    sub, a = rest[0], rest[1:]
    fl = set(x for x in a if x.startswith("-"))
    if sub == "push":
        return check_push(d, a)
    if sub == "reset" and fl & {"--hard", "--merge", "--keep"}:
        return add(DENY, "git reset --hard discards uncommitted work (other sessions keep work in these trees)")
    if sub == "clean" and not fl & {"-n", "--dry-run"} and any(re.fullmatch(r"-[a-zA-Z]*f[a-zA-Z]*|--force", x) for x in fl):
        return add(DENY, "git clean -f deletes untracked files")
    if sub == "checkout" and ("--" in a or "." in a or fl & {"-f", "--force", "-p", "--patch"}):
        return add(DENY, "git checkout of paths overwrites uncommitted work")
    if sub == "restore" and not (fl & {"-S", "--staged"} and not fl & {"-W", "--worktree"}):
        return add(DENY, "git restore of the work tree discards uncommitted work")
    if sub == "switch" and fl & {"--discard-changes", "-f", "--force", "-C", "--force-create"}:
        return add(DENY, "git switch that discards changes or resets a branch")
    if sub == "branch" and (fl & {"-D", "-f", "--force", "-M", "-C"} or ("--delete" in fl and "--force" in fl)):
        return add(DENY, "git branch -D/-f/-M deletes or moves a branch")
    if sub == "stash" and a[:1] and a[0] in ("drop", "clear"):
        return add(DENY, "git stash drop/clear deletes stashed work")
    if sub == "worktree" and a[:1] == ["remove"] and fl & {"-f", "--force"}:
        return add(DENY, "git worktree remove --force deletes uncommitted work")
    if sub == "update-ref" and "-d" in fl:
        return add(DENY, "git update-ref -d deletes a ref")
    if sub == "reflog" and a[:1] and a[0] in ("expire", "delete"):
        return add(DENY, "git reflog expire/delete removes recovery points")
    if sub == "gc" and any(x.startswith("--prune") for x in fl):
        return add(DENY, "git gc --prune removes recovery points")
    if sub in ("filter-branch", "filter-repo"):
        return add(DENY, f"git {sub} rewrites history")


# ----------------------------------------------------------------- gh / GitHub API
SETTINGS_EP = re.compile(r"(rulesets|branches/[^/]+/protection|environments|deployment-branch-policies|"
                         r"actions/(secrets|variables|permissions)|actions/runs/\d+/(approve|rerun|cancel|rerun-failed-jobs)|"
                         r"/hooks|collaborators|/keys)(/|$|\?)")
MERGE_EP = re.compile(r"(pulls/\d+/(merge|reviews)|/merges)(/|$|\?)")


def api_verdict(method, endpoint, what):
    if method in ("GET", "HEAD"):
        return
    if MERGE_EP.search(endpoint):
        return add(DENY, f"{what} {method} {endpoint}: merges and approvals are the user's")
    if SETTINGS_EP.search(endpoint):
        return settings(f"{what} {method} {endpoint} changes repository settings")
    if re.search(r"/repos/[^/]+/[^/]+/?$", endpoint) and method == "DELETE":
        return add(DENY, f"{what} DELETE of a repository")
    add(ASK, f"{what} {method} {endpoint} writes to GitHub: needs your yes")


def check_gh_api(a):
    method, endpoint, has_fields = None, None, False
    i = 0
    while i < len(a):
        t = a[i]
        if t in ("-X", "--method") and i + 1 < len(a):
            method = a[i + 1].upper(); i += 2; continue
        m = re.fullmatch(r"(?:-X|--method=)(\w+)", t)
        if m:
            method = m.group(1).upper(); i += 1; continue
        if t in ("-f", "-F", "--field", "--raw-field", "--input") or re.match(r"--(raw-)?field=|--input=|-[fF].", t):
            has_fields = True
            i += 1 if "=" in t or (t.startswith(("-f", "-F")) and len(t) > 2) else 2
            continue
        if t in ("-H", "--header", "-q", "--jq", "-t", "--template", "--hostname", "--cache", "-p", "--preview"):
            i += 2; continue
        if not t.startswith("-") and endpoint is None:
            endpoint = t
        i += 1
    if endpoint == "graphql":
        if re.search(r"\bmutation\b", " ".join(a)):
            add(ASK, "gh api graphql mutation writes to GitHub: needs your yes")
        return
    method = method or ("POST" if has_fields else "GET")
    api_verdict(method, endpoint or "", "gh api")


def check_gh(a):
    if not a:
        return
    sub, rest = a[0], a[1:]
    verb = rest[0] if rest else ""
    if sub == "api":
        return check_gh_api(rest)
    if sub == "pr" and verb == "merge":
        return add(DENY, "gh pr merge: the user merges (agents merge into develop only through the wrapper, stage B)")
    if sub == "pr" and verb == "review" and any(x in ("--approve", "-a") for x in rest):
        return add(DENY, "gh pr review --approve: approvals are the user's")
    if sub == "auth" and verb in ("token", "login", "switch", "refresh", "logout", "setup-git"):
        return add(DENY, f"gh auth {verb}: agents never read or change the GitHub login")
    if sub == "repo" and verb in ("delete", "archive", "rename"):
        return add(DENY, f"gh repo {verb}")
    if sub == "repo" and verb == "edit":
        return settings("gh repo edit changes repository settings")
    if sub in ("secret", "variable") and verb in ("set", "delete", "remove"):
        return settings(f"gh {sub} {verb} changes Actions {sub}s")
    if sub == "workflow" and verb in ("run", "enable", "disable"):
        return settings(f"gh workflow {verb} starts or changes a workflow")
    if sub == "run" and verb in ("rerun", "cancel", "approve", "delete"):
        return settings(f"gh run {verb} changes a workflow run (a deploy run included)")
    if sub == "release" and verb in ("create", "delete", "edit", "upload"):
        return add(ASK, f"gh release {verb} publishes: needs your yes")


def check_curl(a):
    joined = " ".join(a)
    if "api.github.com" not in joined:
        return
    method = None
    for i, t in enumerate(a):
        if t in ("-X", "--request") and i + 1 < len(a):
            method = a[i + 1].upper()
        elif re.fullmatch(r"-X\w+", t):
            method = t[2:].upper()
    if method is None and any(t in ("-d", "--data", "--data-raw", "--data-binary", "-F", "--form", "--json") or t.startswith("--data") for t in a):
        method = "POST"
    ep = next((t for t in a if "api.github.com" in t), "")
    api_verdict(method or "GET", ep, "curl")


# ----------------------------------------------------------------- production (wrangler, pnpm scripts)
WRANGLER_READ = [
    ("whoami",), ("--version",), ("-v",), ("help",), ("--help",), ("types",), ("dev",), ("check",),
    ("d1", "info"), ("d1", "list"), ("d1", "migrations", "list"), ("deployments", "list"),
    ("deployments", "status"), ("versions", "list"), ("versions", "view"), ("tail",),
    ("r2", "bucket", "list"), ("r2", "bucket", "info"), ("secret", "list"),
    ("kv", "namespace", "list"), ("kv", "key", "list"), ("kv", "key", "get"), ("d1", "export"),
]


def check_wrangler(a):
    pos = [x for x in a if not x.startswith("-")]
    if "--local" in a or "--help" in a or "-h" in a:
        return
    if not pos and a[:1] and a[0] in ("--version", "-v", "--help"):
        return
    for ro in WRANGLER_READ:
        if tuple(pos[:len(ro)]) == ro or tuple(a[:len(ro)]) == ro:
            if ro == ("d1", "export") and "--remote" in a:
                return add(ASK, "wrangler d1 export --remote reads production data: needs your yes")
            return
    if pos[:2] == ["d1", "execute"] and "--remote" not in a:
        return
    add(ASK, f"wrangler {' '.join(pos[:3])}: may change Cloudflare state, needs your yes")


def check_pnpm(a):
    rest = []
    i = 0
    while i < len(a):
        if a[i] in ("--dir", "-C", "--filter", "-F") and i + 1 < len(a):
            i += 2; continue
        rest.append(a[i]); i += 1
    if rest[:1] == ["run"]:
        rest = rest[1:]
    if rest[:1] in (["deploy"], ["db:migrate:remote"]):
        return add(ASK, f"pnpm {rest[0]} is a production action: needs your yes")
    if rest[:1] in (["exec"], ["dlx"]) and len(rest) > 1:
        return judge(rest[1:])


def judge(seg, depth=0):
    seg = strip_prefix(seg)
    if not seg:
        return
    name = os.path.basename(seg[0])
    args = seg[1:]
    if name in SHELLS:
        for k, x in enumerate(args[:-1]):
            if re.fullmatch(r"-[a-zA-Z]*c[a-zA-Z]*", x):
                return judge_text(args[k + 1], depth + 1)
    if name == "eval":
        return judge_text(" ".join(args), depth + 1)
    if name == "git":
        return check_git(args)
    if name == "gh":
        return check_gh(args)
    if name == "curl":
        return check_curl(args)
    if name == "wrangler":
        return check_wrangler(args)
    if name in ("pnpm",):
        return check_pnpm(args)
    if name in ("npx", "pnpx") and args:
        return judge([a for a in args if a not in ("-y", "--yes")], depth + 1)
    if name == "security" and args[:1] and re.fullmatch(r"find-\w+-password", args[0]):
        return add(DENY, "security find-*-password reads a stored credential")


DENY_WORDS = re.compile(r"\b(reset\s+--hard|clean\s+-\w*f|push\s+.*(--force|-f\b|--mirror|--delete)|pr\s+merge|"
                        r"auth\s+token|filter-branch|filter-repo|find-\w+-password|branch\s+-D|stash\s+(drop|clear))")


def judge_text(text, depth=0):
    if depth > 4:
        return add(ASK, "nested too deep to judge")
    try:
        toks = tokens(text)
    except ValueError:
        return add(DENY if DENY_WORDS.search(text) else ASK, "could not parse the command")
    # Command substitutions run too: judge their text.
    for t in toks:
        for m in re.finditer(r"\$\((.*)\)|`([^`]*)`", t, re.S):
            judge_text(m.group(1) or m.group(2) or "", depth + 1)
    for seg in segments(toks):
        judge(seg, depth)


judge_text(cmd)
if not verdicts:
    sys.exit(0)
level = max(v[0] for v in verdicts)
reasons = "; ".join(r for lv, r in verdicts if lv == level)
if level == DENY:
    sys.stderr.write(f"guard-git: blocked: {reasons}.{STOP}\n")
    sys.exit(2)
print(json.dumps({"hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "permissionDecision": "ask",
    "permissionDecisionReason": f"guard-git: {reasons}. Approve only if you said yes to this exact action in chat.",
}}))
sys.exit(0)

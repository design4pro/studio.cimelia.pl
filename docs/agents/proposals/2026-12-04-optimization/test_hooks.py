#!/usr/bin/env python3
"""Pipe sample PreToolUse JSON into the three candidate hooks and check the verdicts.
Usage: python3 -I test_hooks.py  (runs from any folder; uses a temp fake project root,
never studio/ or the real project). Prints failures and a pass count.
Verdicts: allow (exit 0, no JSON), ask (exit 0, permissionDecision ask), deny (exit 2).
"""
import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
base = tempfile.mkdtemp(prefix="hooktest-")
ROOT = os.path.join(base, "proj")
for d in (".claude/agents", ".claude/hooks", "docs/agents", "studio/.github/workflows", "studio/app",
          ".worktrees/wt1/.github", "elsewhere"):
    os.makedirs(os.path.join(ROOT, d), exist_ok=True)
open(os.path.join(ROOT, "CLAUDE.md"), "w").write("rules\n")
open(os.path.join(ROOT, ".claude/agents/chief.md"), "w").write("chief\n")
open(os.path.join(ROOT, ".claude/settings.json"), "w").write("{}\n")
ENV = dict(os.environ, CLAUDE_PROJECT_DIR=ROOT, CIMELIA_SNAPSHOT_DIR=os.path.join(base, "snap"),
           CIMELIA_LOCK_DIR=os.path.join(base, "locks"))
ENV.pop("CIMELIA_CONFIG_EDIT", None)
ENV.pop("GUARD_GIT_STAGE", None)


def run(hook, payload, env=None, args=()):
    r = subprocess.run([sys.executable, "-I", os.path.join(HERE, hook), *args], input=json.dumps(payload),
                       capture_output=True, text=True, env=env or ENV)
    if r.returncode == 2:
        return "deny", r.stderr
    if r.returncode != 0:
        return f"error{r.returncode}", r.stderr
    out = r.stdout.strip()
    if out and json.loads(out)["hookSpecificOutput"]["permissionDecision"] == "ask":
        return "ask", out
    return "allow", out


def bash(cmd, agent="implementer", sid="s1", cwd=None):
    return {"tool_name": "Bash", "tool_input": {"command": cmd}, "agent_type": agent, "session_id": sid,
            "cwd": cwd or os.path.join(ROOT, "elsewhere"), "hook_event_name": "PreToolUse"}


def edit(path, agent="implementer", sid="s1", tool="Edit"):
    return {"tool_name": tool, "tool_input": {"file_path": path}, "agent_type": agent, "session_id": sid,
            "cwd": ROOT, "hook_event_name": "PreToolUse"}


GIT = [
    # destructive local git
    ("git -C studio reset --hard HEAD", "deny"), ("git reset --soft HEAD~1", "allow"),
    ("git clean -fd", "deny"), ("git clean -n", "allow"), ("git clean -nd", "allow"),
    ("git checkout -- README.md", "deny"), ("git checkout .", "deny"), ("git checkout feat/x", "allow"),
    ("git checkout -b feat/new", "allow"), ("git restore app/x.ts", "deny"), ("git restore --staged app/x.ts", "allow"),
    ("git switch --discard-changes main", "deny"), ("git switch feat/x", "allow"),
    ("git branch -D old", "deny"), ("git branch -d merged", "allow"), ("git branch --list", "allow"),
    ("git stash drop", "deny"), ("git stash clear", "deny"), ("git stash pop", "allow"), ("git stash", "allow"),
    ("git worktree remove --force ../.worktrees/x", "deny"), ("git worktree add ../.worktrees/x -b feat/x", "allow"),
    ("git reflog expire --expire=now --all", "deny"), ("git gc --prune=now", "deny"), ("git filter-branch", "deny"),
    ("git update-ref -d refs/heads/x", "deny"),
    # push
    ("git push --force origin feat/x", "deny"), ("git push -f origin feat/x", "deny"),
    ("git push --force-with-lease origin feat/x", "deny"), ("git push origin +feat/x", "deny"),
    ("git push origin :feat/x", "deny"), ("git push origin --delete feat/x", "deny"),
    ("git push origin main", "deny"), ("git push origin HEAD:develop", "deny"),
    ("git push origin feat/x:refs/heads/main", "deny"), ("git push --mirror", "deny"),
    ("git push", "deny"),  # no refspec and no branch known (temp dir is not a repo)
    ("git push origin feat/x", "ask"), ("git -C studio push -u origin fix/y", "ask"),
    ("cd studio && git push origin feat/x", "ask"),
    ("bash -c 'git push --force origin x'", "deny"), ("echo $(git push origin main)", "deny"),
    ("sudo git reset --hard", "deny"),
    # reads and prose
    ("git status && git log --oneline -5", "allow"), ("git diff main...HEAD", "allow"),
    ("echo 'never git push --force'", "allow"), ("grep -n 'reset --hard' docs/agents/x.md", "allow"),
    ("git commit -m 'docs: why we never git push -f'", "allow"),
    # gh
    ("gh pr merge 12 --merge", "deny"), ("gh pr merge 12 --auto", "deny"), ("gh pr view 12", "allow"),
    ("gh pr create --base develop --title t --body-file b.md", "allow"),
    ("gh pr review 12 --approve", "deny"), ("gh auth token", "deny"), ("gh auth status", "allow"),
    ("gh repo delete design4pro/x --yes", "deny"),
    ("gh api repos/o/r/rulesets", "allow"), ("gh api repos/o/r/rules/branches/main --jq .", "allow"),
    ("gh api -X PUT repos/o/r/rulesets/1 --input body.json", "ask"),
    ("gh api repos/o/r/environments/staging -X PUT -f wait_timer=0", "ask"),
    ("gh api repos/o/r/actions/variables -f name=X -f value=1", "ask"),
    ("gh api -X PUT repos/o/r/pulls/3/merge", "deny"), ("gh api repos/o/r/merges -f base=main -f head=x", "deny"),
    ("gh api -X POST repos/o/r/issues/3/comments -f body=hi", "ask"),
    ("gh api -X GET repos/o/r/rulesets -f per_page=100", "allow"),
    ("gh secret set TOKEN", "ask"), ("gh secret list", "allow"), ("gh variable set X --body 1", "ask"),
    ("gh workflow run deploy.yml", "ask"), ("gh run rerun 99", "ask"), ("gh run view 99 --log", "allow"),
    ("gh run list --json conclusion", "allow"),
    ("curl -X PUT -H 'Authorization: x' https://api.github.com/repos/o/r/rulesets/1", "ask"),
    ("curl -s https://api.github.com/repos/o/r", "allow"),
    ("security find-generic-password -s x -w", "deny"),
    # production
    ("pnpm --dir studio run deploy", "ask"), ("pnpm --dir studio deploy", "ask"),
    ("pnpm --dir studio db:migrate:remote", "ask"), ("pnpm --dir studio db:migrate:local", "allow"),
    ("pnpm --dir studio test", "allow"), ("pnpm --dir studio typecheck", "allow"),
    ("pnpm --dir studio exec wrangler deploy", "ask"), ("npx wrangler versions deploy x@100", "ask"),
    ("pnpm --dir studio exec wrangler secret put X", "ask"), ("pnpm --dir studio exec wrangler secret list", "allow"),
    ("pnpm --dir studio exec wrangler d1 migrations list cimelia-inventory --remote", "allow"),
    ("pnpm --dir studio exec wrangler d1 migrations apply cimelia-inventory --remote", "ask"),
    ("pnpm --dir studio exec wrangler d1 execute db --remote --command 'SELECT 1'", "ask"),
    ("pnpm --dir studio exec wrangler d1 execute db --local --command 'DELETE FROM x'", "allow"),
    ("./node_modules/.bin/wrangler whoami", "allow"), ("wrangler deployments list", "allow"),
    ("wrangler rollback", "ask"), ("wrangler r2 object put b/k --file f", "ask"),
    ("wrangler --version", "allow"), ("wrangler tail cimelia-inventory", "allow"),
    ("cat docs/deploy/auto-deploy.md", "allow"), ("grep -rn 'wrangler deploy' docs", "allow"),
]
GIT_STAGE_B = [
    ("gh api -X PUT repos/o/r/rulesets/1 --input body.json", "deny"), ("gh secret set TOKEN", "deny"),
    ("gh run rerun 99", "deny"), ("git push origin feat/x", "ask"),
]

CFG = [
    (edit(f"{ROOT}/.claude/settings.json", "improver"), "deny"),
    (edit(f"{ROOT}/.claude/hooks/guard-git.py", "improver"), "deny"),
    (edit(f"{ROOT}/.mcp.json", "deployer"), "deny"),
    (edit(f"{ROOT}/studio/.worktreeinclude", "implementer", tool="Write"), "deny"),
    (edit(f"{ROOT}/.claude/agents/chief.md", "improver"), "allow"),
    (edit(f"{ROOT}/.claude/agents/chief.md", "implementer"), "deny"),
    (edit(f"{ROOT}/.claude/agents/chief.md", "main"), "deny"),
    (edit(f"{ROOT}/CLAUDE.md", "improver"), "allow"),
    (edit(f"{ROOT}/CLAUDE.md", "tester"), "deny"),
    (edit(f"{ROOT}/docs/agents/lessons.md", "improver"), "allow"),
    (edit(f"{ROOT}/docs/agents/lessons.md", "retro"), "deny"),
    (edit(f"{ROOT}/studio/.github/workflows/ci.yml", "deployer"), "allow"),
    (edit(f"{ROOT}/studio/.github/workflows/ci.yml", "implementer"), "deny"),
    (edit(f"{ROOT}/.worktrees/wt1/.github/x.yml", "implementer"), "deny"),
    (edit(f"{ROOT}/studio/app/x.ts", "implementer"), "allow"),
    (edit(f"{ROOT}/docs/plans/x.md", "planner"), "allow"),
    (edit(f"{ROOT}/studio/../CLAUDE.md", "tester"), "deny"),
    (bash("echo x > .claude/settings.json", cwd=ROOT), "deny"),
    (bash("sed -i '' s/a/b/ CLAUDE.md", "improver", cwd=ROOT), "deny"),
    (bash("tee -a .claude/agents/chief.md < x", cwd=ROOT), "deny"),
    (bash("cp /tmp/x .claude/hooks/guard-git.py", cwd=ROOT), "deny"),
    (bash("rm -f .claude/hooks/guard-git.py", cwd=ROOT), "deny"),
    (bash("mv .claude/agents/chief.md /tmp/", cwd=ROOT), "deny"),
    (bash("cat CLAUDE.md .claude/settings.json", cwd=ROOT), "allow"),
    (bash("grep -n ask .claude/settings.json > /tmp/out.txt", cwd=ROOT), "allow"),
    (bash("cp CLAUDE.md /tmp/claude-copy.md", cwd=ROOT), "allow"),
    (bash("python3 -I docs/agents/tools/team_map.py --write", "improver", cwd=ROOT), "allow"),
    (bash("echo x > studio/app/y.ts", cwd=ROOT), "allow"),
    (bash("echo x > ../.claude/agents/z.md", cwd=os.path.join(ROOT, "studio")), "deny"),
]

LOCK = [  # run in order: state carries over
    (edit(f"{ROOT}/studio/app/x.ts", sid="A"), "allow"),
    (edit(f"{ROOT}/studio/app/y.ts", sid="A"), "allow"),
    (edit(f"{ROOT}/studio/app/x.ts", sid="B"), "deny"),
    (edit(f"{ROOT}/.worktrees/wt1/app/x.ts", sid="B"), "allow"),
    (bash("pnpm --dir studio install", sid="B", cwd=ROOT), "deny"),
    (bash("pnpm --dir .worktrees/wt1 install", sid="B", cwd=ROOT), "allow"),
    (bash("git -C studio status", sid="B", cwd=ROOT), "allow"),
    (bash("git -C studio log --oneline", sid="B", cwd=ROOT), "allow"),
    (bash("git -C studio commit -m x", sid="B", cwd=ROOT), "deny"),
    (bash("cd studio && pnpm test", sid="B", cwd=ROOT), "deny"),
    (bash("cat studio/app/x.ts", sid="B", cwd=ROOT), "allow"),
    (edit(f"{ROOT}/docs/plans/p.md", sid="B"), "allow"),
    (edit(f"{ROOT}/.worktrees/wt1/app/z.ts", sid="A"), "deny"),
]

fails, total = [], 0
for cmd, want in GIT:
    total += 1
    got, msg = run("guard-git.py", bash(cmd))
    if got != want:
        fails.append(f"guard-git A: {cmd!r}: want {want}, got {got}: {msg[:160]}")
envb = dict(ENV, GUARD_GIT_STAGE="B")
for cmd, want in GIT_STAGE_B:
    total += 1
    got, msg = run("guard-git.py", bash(cmd), env=envb)
    if got != want:
        fails.append(f"guard-git B: {cmd!r}: want {want}, got {got}")
for payload, want in CFG:
    total += 1
    got, msg = run("protect-config.py", payload)
    if got != want:
        fails.append(f"protect-config: {payload['tool_input']} as {payload['agent_type']}: want {want}, got {got}: {msg[:160]}")
# user override
total += 1
got, _ = run("protect-config.py", edit(f"{ROOT}/.claude/settings.json", "main"), env=dict(ENV, CIMELIA_CONFIG_EDIT="1"))
if got != "allow":
    fails.append(f"protect-config override: got {got}")
# pre-images and log were written for the allowed owned edits
total += 1
log = open(os.path.join(base, "snap", "changes.log")).read()
if "improver\t.claude/agents/chief.md" not in log or "user\t.claude/settings.json" not in log:
    fails.append("protect-config: changes.log is missing entries")
# snapshot mode: first run writes, second (no change) does not, third (changed) does
for step, change in ((1, None), (1, None), (2, "rules v2\n")):
    total += 1
    if change:
        open(os.path.join(ROOT, "CLAUDE.md"), "w").write(change)
    subprocess.run([sys.executable, "-I", os.path.join(HERE, "protect-config.py"), "--snapshot"], env=ENV, check=True)
    snaps = [d for d in os.listdir(os.path.join(base, "snap")) if d[:1].isdigit()]
    if len(snaps) != step:
        fails.append(f"snapshot: want {step} snapshots, got {len(snaps)}")
for payload, want in LOCK:
    total += 1
    got, msg = run("tree-lock.py", payload)
    if got != want:
        fails.append(f"tree-lock: {payload['tool_input']} sid {payload['session_id']}: want {want}, got {got}: {msg[:160]}")

print("\n".join(fails))
print(f"{total - len(fails)}/{total} as expected")
sys.exit(1 if fails else 0)

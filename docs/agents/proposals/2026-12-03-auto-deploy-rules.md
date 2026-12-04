# Proposal 2026-12-03: team rules for auto-deploy

Status: **proposed, nothing applied.**

**What this is for.** Auto-deploy (`docs/deploy/auto-deploy.md`, revision 4) lands in its own PR after release 1. Once it is merged, a merge to `studio` `main` deploys to production. These are the rule changes that go with it. Item 9 is not about auto-deploy. You can approve it on its own, at any time.

**Evidence:**
- `docs/deploy/auto-deploy.md`: §4c–4e (ruleset, CODEOWNERS, bot account), §6a (accepted risks; N2 is "your own `gh` login stays on this machine") and §8 (the list of team-rule changes).
- Your decisions, word for word: "GitHub Action (Recommended)", "Yes, migrate first (Recommended)", "Merge is the approval (Recommended)", "After release 1 (Recommended)", "Separate bot account (Recommended)", "Accept the risk".
- `git -C studio remote -v` gives `https://github.com/design4pro/studio.cimelia.pl.git`. `deployer.md` L21 and `CLAUDE.md` L7 still say `inventory.cimelia.pl`.
- There is no retro for this yet. The source is the design doc plus your decisions.

**When each item goes live:**
- Items 1–5 and 8 describe the world after the auto-deploy PR merges. Apply them **in the same sitting as that merge**: after §4 is done, and before the next agent task. If they land earlier, they describe a workflow that does not exist yet.
- Items 6 and 7 (hook, `env`) can go in as soon as the bot account (§4e) exists. That should be before the auto-deploy PR, because that PR is itself pushed by the bot.
- Item 9 can be applied now.
- Until items 1–5 are applied, today's rule in `CLAUDE.md` still holds: every `git push` needs a yes in chat.

**Who applies what:**

| # | Change | File | Applied by |
|---|---|---|---|
| 1 | Production-actions rule, CI line, repo name | `CLAUDE.md` | **You directly** |
| 2 | Does pushing a feature branch with the bot login need a yes each time? **Decided: B, no yes needed** | feeds 1, 3, 5 | Decided |
| 3 | Deploy pipeline 6 and the Gates section | `chief.md` | Improver, on your quoted approval |
| 4 | Deployer: repo name, preflight on the PR, execute = watch, smoke, rollback on a yes; CI section | `deployer.md` | Improver |
| 5 | Implementer pushes only with the bot login | `implementer.md` | Improver |
| 6 | New hook `guard-github.py`: blocks merge, approve, the review and merge API paths, and switching login | `.claude/hooks/`, `.claude/settings.json` | **You** (the improver never changes hooks or settings) |
| 7 | `GH_CONFIG_DIR` in the project `env`; `ask` rules for re-running the Deploy workflow | `.claude/settings.json` | **You** |
| 8 | Deployer write paths: no change (recommended) | `deployer.md` frontmatter | — |
| 9 | Narrow the `ask` patterns for deploy and remote wrangler (separate from 1–8) | `.claude/settings.json` | **You** |
| 10 | Lessons rows, written when items are applied | `docs/agents/lessons.md` | Improver |

---

## 1. `CLAUDE.md`: production actions, CI, repo name (needs you directly)

A relayed yes does not cover `CLAUDE.md`. Paste this in yourself, or tell the improver directly in a session where it is the main agent.

```diff
-| `studio/` | **Cimelia Studio** (formerly Cimelia Inventory): an app at https://inventory.cimelia.pl (own git repo: github.com/design4pro/inventory.cimelia.pl). Details are in `studio/CLAUDE.md` and `studio/README.md` |
+| `studio/` | **Cimelia Studio** (formerly Cimelia Inventory): an app at https://inventory.cimelia.pl (own git repo: github.com/design4pro/studio.cimelia.pl). Details are in `studio/CLAUDE.md` and `studio/README.md` |
```

```diff
-- Production actions (`pnpm run deploy`, `db:migrate:remote`, `wrangler secret`, `git push`, anything in Cloudflare that changes state) need the user's explicit yes in chat, every time.
+- **A merge to `studio` `main` is a production action.** It runs remote migrations and a deploy. Only the user approves and merges PRs. Agents never merge, never approve, and work on GitHub only as the bot (`GH_CONFIG_DIR=$HOME/.config/gh-cimelia-bot`), never as the user.
+- Production actions need the user's explicit yes in chat, every time:
+  - a push to `main`;
+  - a manual `pnpm run deploy`, `db:migrate:remote` or `wrangler d1 execute --remote` (only for a rollback, a hand-run parent-table rebuild, or a deploy the workflow cannot do; see `docs/deploy/auto-deploy.md` §3, §5);
+  - `wrangler rollback`, `wrangler secret`, re-running the Deploy workflow, and anything else in Cloudflare that changes state.
+- Agents push feature branches as the bot, never with `--force` (item 2, option B).
```

```diff
-- CI: `studio/.github/workflows/ci.yml` runs typecheck and tests on push/PR. There is no automatic deploy.
+- CI: `studio/.github/workflows/ci.yml` runs the config and migration guards, typecheck and tests on push/PR. `deploy.yml` runs after CI passes on `main`: remote migrations, then deploy, then a smoke check (`docs/deploy/auto-deploy.md`).
```

The repo-name fix (first diff) is true today. You can paste it before the rest.

**Expected effect:** every agent reads one rule. A merge deploys, so only you merge. Manual remote commands are for the exceptions only. "There is no automatic deploy" stops being false.

## 2. Feature-branch pushes with the bot login (your decision)

**Today:** every `git push` needs a yes in chat (`CLAUDE.md` L23, `chief.md` L73–74), and `settings.json` has `ask: git push*`.

**What changes after auto-deploy:**
- A feature-branch push cannot reach production. The ruleset blocks direct pushes to `main` (§4c, empty bypass list).
- Deploy runs only on a `push` to `main` (§1).
- The bot's own workflow files cannot read the token (§4b branch rule).
- So the merge is now the production gate, not the push.

| Option | Rule | Plus | Minus |
|---|---|---|---|
| A. A yes per push (as now) | No change in wording, apart from "as the bot" | Most control | One extra round trip per FAIL loop. It also gates something that no longer reaches production |
| **B. No chat yes for feature branches (recommended)** | Agents push branches other than `main`, as the bot, without `--force`, only when the brief allows commits. The chief reports each push. `main` still needs a yes | Loops run without waiting. The gate sits where the risk is (merge, item 6 hook) | Code reaches GitHub (private repo) without a chat yes |
| C. One yes per branch | Your yes for a named branch covers every push to it for that task | Middle ground | The chief has to track which branches you said yes to |

**Decided: B.** The user's words, relayed by the chief: "B: no yes needed". The diffs in items 1, 3 and 5 are written for B. B removes only the *chat* yes. The `ask: git push*` rule in `settings.json` still shows a permission prompt for each push until you change it, and that is your call.

## 3. `chief.md`: deploy pipeline and gates

```diff
-6. **Deploy** → `deployer` in phase `preflight` → you show the user its report and ask for a yes → `deployer` in phase `execute` with the user's exact words quoted → `retro`. Both deployer briefs list every open after-deploy check from audits, `docs/plans/` and `docs/retro/` (search for "after deploy").
+6. **Deploy** (a merge to `studio` `main` deploys) → `deployer` in phase `preflight` on the open PR → you show the user its report and ask them to approve and merge the PR themselves → after they say it is merged, `deployer` in phase `execute` (watch the Deploy run, smoke check) → `retro`. Both deployer briefs list every open after-deploy check from audits, `docs/plans/` and `docs/retro/` (search for "after deploy"). A rollback or a hand-run remote command (`docs/deploy/auto-deploy.md` §3, §5) needs its own yes, quoted in the brief.
```

```diff
-- Production actions (deploy, remote migrations, secrets, `git push`, state changes in Cloudflare) happen only after the user says yes in chat for that specific action. A yes from earlier, from a plan or from another agent does not count.
-- Commits: let `implementer` commit to a branch in `studio/` only when the user asked for commits. Never push without a yes.
+- Production actions (a push to `main`, a manual deploy or remote migration, rollback, secrets, state changes in Cloudflare) happen only after the user says yes in chat for that specific action. A yes from earlier, from a plan or from another agent does not count.
+- Merges: only the user approves and merges PRs. You and your agents never run `gh pr merge` or `gh pr review --approve`, and never use the user's `gh` login. All GitHub writes go through the bot (`GH_CONFIG_DIR=$HOME/.config/gh-cimelia-bot`).
+- Commits: let `implementer` commit to a feature branch in `studio/` only when the user asked for commits. It may then push that branch as the bot, never with `--force`. Tell the user about each push.
```

**Expected effect:** the chief never asks for "a yes to deploy". It asks you to merge, which is the approval you chose. Rollbacks still go through chat.

## 4. `deployer.md`: repo, phases, CI

Frontmatter description:
```diff
-description: Release and infrastructure for cimelia.pl on Cloudflare. GitHub Actions CI, deploy preflight, Worker deploy and D1 remote migrations (only after the user's explicit yes, passed in by the chief), smoke checks on inventory.cimelia.pl, rollback, DNS and bindings. Two phases, preflight and execute.
+description: Release and infrastructure for cimelia.pl on Cloudflare. GitHub Actions CI and the Deploy workflow, preflight on a PR before the user merges it, watching the Deploy run, smoke checks on inventory.cimelia.pl, rollback and hand-run remote commands (only after the user's yes, passed in by the chief), DNS and bindings. Two phases, preflight and execute.
```

Body, L18 onwards:
```diff
-You ship cimelia.pl. Production is `cimelia-inventory` on Cloudflare Workers (custom domain `inventory.cimelia.pl`, D1 `cimelia-inventory`, R2 `cimelia-inventory-images`, secret `BETTER_AUTH_SECRET`). Use the Cloudflare MCP for account state (deployments, D1, R2, DNS, logs) and `wrangler` through `pnpm --dir studio exec wrangler`.
+You ship cimelia.pl. Production is `cimelia-inventory` on Cloudflare Workers (custom domain `inventory.cimelia.pl`, D1 `cimelia-inventory`, R2 `cimelia-inventory-images`, secret `BETTER_AUTH_SECRET`). The code is in GitHub repo `design4pro/studio.cimelia.pl`. A merge to `main` deploys: `deploy.yml` runs after CI passes and does remote migrations, the deploy and a smoke check (`docs/deploy/auto-deploy.md`). Use the Cloudflare MCP for account state (deployments, D1, R2, DNS, logs), `wrangler` through `pnpm --dir studio exec wrangler`, and `gh` only as the bot (`GH_CONFIG_DIR=$HOME/.config/gh-cimelia-bot`).
 
-## Phase `preflight` (default: changes nothing in production)
-1. `git -C studio status` must be clean, and note the branch and commit. Check that CI is green for that commit if it has been pushed (`gh run list -R design4pro/inventory.cimelia.pl`).
-2. `pnpm --dir studio typecheck`, `pnpm --dir studio test` and `pnpm --dir studio build`.
-3. Migrations: list `studio/migrations/` against `wrangler d1 migrations list cimelia-inventory --remote` (read-only). For each pending migration, say what it does and whether it is safe on existing data (destructive, locking, backfill).
-4. Config diff: `wrangler.jsonc` compared with the last deployed version (bindings, vars, compatibility date).
-5. Note the current deployment id, for rollback.
-
-Return a **Release report**: commit, checks, pending migrations and risk, config changes, rollback plan, and the exact commands phase `execute` will run. End with: "Waiting for the user's yes."
+## Phase `preflight` (on the open PR, before the user merges; changes nothing in production)
+1. Note the PR number, its head commit, and that CI is green on it (`gh pr checks <n> -R design4pro/studio.cimelia.pl`).
+2. `pnpm --dir studio typecheck`, `pnpm --dir studio test` and `pnpm --dir studio build`.
+3. Migrations: list `studio/migrations/` against `wrangler d1 migrations list cimelia-inventory --remote` (read-only). For each pending migration, give the guard's result (`node studio/.github/scripts/migration-guard.mjs`), say what it does, and say whether it is safe on existing data: destructive, locking, backfill, or a cascade or SET NULL on a parent table (§3).
+4. Config: the route allowlist check (`wrangler-config-check.mjs`), `wrangler.jsonc` compared with the last deployed version (bindings, vars, compatibility date), and any new name in `secrets.required` (it needs `wrangler secret put`, with a yes, before the merge).
+5. Note the current version id, for rollback.
+
+Return a **Release report**: PR and commit, checks, pending migrations, guard result and risk, config and secret changes, rollback plan. End with: "Ready for the user to approve and merge PR #<n>." If anything must be hand-run first (a parent-table rebuild, a secret), list it with its exact command, marked "needs the user's yes".
 
-## Phase `execute` (only when the brief quotes the user's yes for this release)
-1. Remote migrations first, if any: `pnpm --dir studio db:migrate:remote`.
-2. `pnpm --dir studio run deploy`.
-3. Smoke check: `https://inventory.cimelia.pl` returns 200; the login page renders; `/.well-known/oauth-authorization-server` is valid JSON; `/mcp` without a token returns 401 with a `WWW-Authenticate` header. Check Worker logs and errors for 2 minutes through the Cloudflare MCP.
+## Phase `execute` (after the user has merged; watch, check, report)
+1. Find the Deploy run for the merge commit (`gh run list -R design4pro/studio.cimelia.pl --workflow Deploy`) and wait for it (`gh run watch <id>`). Report its result, the migrations it applied, the new and previous version ids from the run summary, and whether it skipped as stale.
+2. If the run failed: report the failing step and the rollback command from the summary. Change nothing.
+3. Smoke check, after a green run: `https://inventory.cimelia.pl/` returns 200 or 302 and the login page renders; `/.well-known/oauth-authorization-server/api/auth` is JSON with `issuer` = `https://inventory.cimelia.pl/api/auth`; `/.well-known/oauth-protected-resource/mcp` returns 200; `/mcp` without a token returns 401 with a `WWW-Authenticate` header. Check Worker logs and errors for 2 minutes through the Cloudflare MCP.
    Then run every after-deploy check the brief lists. After any deploy that changes `workers/app.ts` or `app/server/body-limit.ts`, also send a bodiless POST `/logout` and DELETE `/mcp` with `curl --http1.1`, `--http2` and `--http3`: neither may get 411. The macOS system curl has no HTTP/3; if it rejects `--http3`, report HTTP/3 as "not run". Report each check as pass, fail or not run.
-4. If the smoke check fails: report it and give the rollback command (`wrangler rollback <id>`). Do not roll back without a yes either, unless the brief already allows it.
+4. If the smoke check fails: report it and give the rollback command (`pnpm --dir studio exec wrangler rollback <previous-version-id> --message "<reason>"`). Run it only when the brief quotes the user's yes for that rollback. D1 is not rolled back: a schema fix is a new forward migration.
+5. Hand-run remote commands (a manual migration from `docs/deploy/manual-migrations/`, a manual deploy) only when the brief quotes the user's yes for that exact command.
 
 ## CI
-You own `studio/.github/workflows/`. Keep CI to: install with pnpm (frozen lockfile), typecheck, test. No deploy from CI unless the user asks for it.
+You own `studio/.github/` (workflows, scripts, CODEOWNERS). `ci.yml` keeps `name: CI` and the job `check`: install with pnpm (frozen lockfile), the config and migration guards, typecheck, test. `deploy.yml` is the only deploy path. Changes under `.github/` need the user's code-owner review: they always go through a bot PR.
 
 ## Never
-Read `.dev.vars` or print secrets; run `wrangler secret put` without a yes; delete D1 databases, R2 buckets or DNS records; `git push --force`.
+Read `.dev.vars` or print secrets; run `wrangler secret put` without a yes; delete D1 databases, R2 buckets or DNS records; `git push --force`; merge or approve a PR; use the user's `gh` login.
```

Two changes here fix the current smoke check, not only the auto-deploy flow:
- `/` returns 302 today, not 200.
- `/.well-known/oauth-authorization-server` returns 404 today; the live path ends in `/api/auth`.

Both come from the "Production endpoints today" table in `auto-deploy.md`, and they match the workflow's own smoke step.

**Expected effect:** the deployer no longer runs deploys by hand. It checks the PR, watches the run, and holds every remote change until there is a quoted yes.

## 5. `implementer.md`: push as the bot

```diff
-- Do not deploy, run remote migrations, push or touch secrets. Commit only if the brief says so, on a feature branch in `studio/`, with a plain imperative message.
+- Do not deploy, run remote migrations or touch secrets. Commit only if the brief says so, on a feature branch in `studio/`, with a plain imperative message. Push only that branch, only when the brief allows it, as the bot (the local credential helper in `studio/`), never to `main` and never with `--force`. Open PRs with `GH_CONFIG_DIR=$HOME/.config/gh-cimelia-bot gh pr create`. Never merge or approve.
```

## 6. New hook `guard-github.py` (you apply)

The improver never edits `.claude/hooks/*` or `settings.json`. This is the exact text to add.

**What it blocks (exit 2), for every Bash call by every agent, the chief included:**
- `gh pr merge` (including `--auto`);
- `gh pr review` with `--approve` or `-a`;
- `gh api` calls that reach a review or merge: REST `/pulls/<n>/reviews`, `/pulls/<n>/merge`, `/merges`, and GraphQL `mergePullRequest`, `enablePullRequestAutoMerge`, `addPullRequestReview`, `submitPullRequestReview`, `approve`;
- switching or overriding the login: `gh auth login|switch|token|refresh|setup-git`, a `GH_TOKEN=` or `GITHUB_TOKEN=` assignment, and `GH_CONFIG_DIR=` set to anything other than the bot's folder;
- changing git credentials: `git config ... credential`;
- `git push` to `main`, or with `--force` or `-f`.

**What it cannot do (§6a N2):** it matches command text. A command shape it does not foresee gets through, for example a script file that calls `gh`. It is a second line behind the rule in items 1 and 3, not a lock.

`.claude/hooks/guard-github.py`:
```python
#!/usr/bin/env python3
"""PreToolUse hook for Bash: agents never merge, approve or act as the user on GitHub.

Blocks (exit 2): gh pr merge; gh pr review --approve/-a; gh api review/merge paths;
gh auth login/switch/token/refresh/setup-git; GH_TOKEN=/GITHUB_TOKEN= assignments;
GH_CONFIG_DIR= other than the bot's; git config credential changes;
git push to main or with --force.
A denial means: stop and report to the chief. Do not look for another way.
"""
import json
import re
import sys

BOT_DIR = re.compile(r"""GH_CONFIG_DIR=["']?(?:\$HOME|~|\$\{HOME\})/\.config/gh-cimelia-bot["']?(?=\s|$)""")
STOP = (
    " Only the user approves and merges, in GitHub. A denied command means stop:"
    " do not try another way. Report to the chief what you needed and why."
)

data = json.load(sys.stdin)
cmd = (data.get("tool_input") or {}).get("command") or ""

RULES = [
    (r"\bgh\s+(?:\S+\s+)*pr\s+merge\b", "gh pr merge"),
    (r"\bgh\s+(?:\S+\s+)*pr\s+review\b[^;&|]*(?:--approve\b|\s-a\b)", "gh pr review --approve"),
    (r"\bgh\s+(?:\S+\s+)*api\b[^;&|]*(?:/pulls/\d+/(?:reviews|merge)\b|/merges\b"
     r"|mergePullRequest|enablePullRequestAutoMerge|addPullRequestReview|submitPullRequestReview|\bAPPROVE\b)",
     "gh api review or merge"),
    (r"\bgh\s+(?:\S+\s+)*auth\s+(?:login|switch|token|refresh|setup-git)\b", "gh auth login/switch/token"),
    (r"(?:^|[\s;&|(])(?:export\s+)?(?:GH_TOKEN|GITHUB_TOKEN|GH_ENTERPRISE_TOKEN)=", "a GitHub token override"),
    (r"\bgit\s+(?:-C\s+\S+\s+)?config\b[^;&|]*\bcredential", "a git credential change"),
    (r"\bgit\s+(?:-C\s+\S+\s+)?push\b[^;&|]*(?:\s--force\b|\s--force-with-lease\b|\s-f\b|\s\+)", "git push --force"),
    (r"\bgit\s+(?:-C\s+\S+\s+)?push\b[^;&|]*(?:\s|:)main\b", "git push to main"),
]
for pattern, what in RULES:
    if re.search(pattern, cmd):
        sys.stderr.write(f"Blocked: {what}." + STOP + "\n")
        sys.exit(2)

# GH_CONFIG_DIR may only point at the bot's folder.
for m in re.finditer(r"""(?:^|[\s;&|(])(?:export\s+)?GH_CONFIG_DIR=\S*""", cmd):
    if not BOT_DIR.search(m.group(0).lstrip(" ;&|(").replace("export ", "")):
        sys.stderr.write("Blocked: GH_CONFIG_DIR must be the bot's ($HOME/.config/gh-cimelia-bot)." + STOP + "\n")
        sys.exit(2)

sys.exit(0)
```

`.claude/settings.json`, in `hooks.PreToolUse`, next to the existing Bash entry:
```diff
         "hooks": [
           {
             "type": "command",
             "command": "python3 -I \"$CLAUDE_PROJECT_DIR\"/.claude/hooks/guard-secrets.py"
-          }
+          },
+          {
+            "type": "command",
+            "command": "python3 -I \"$CLAUDE_PROJECT_DIR\"/.claude/hooks/guard-github.py"
+          }
         ]
```

**Not yet probed (`unverified`):** the regexes have not been run against real commands. Before you turn it on, have `tester` run the hook with sample JSON on stdin. It should block each case in the list above. It should let these through: `gh pr create`, `gh pr view`, `gh pr checks`, `gh run watch`, `gh api repos/.../pulls/3/comments`, `git -C studio push origin feat/x`, and `GH_CONFIG_DIR=$HOME/.config/gh-cimelia-bot gh pr create`. Two known limits of the `push ... main` rule:
- It also blocks a branch whose name starts with `main-`. Avoid that prefix, or tighten the rule to `main(?=\s|$)`.
- It does not catch `git push origin HEAD` while on `main`. The ruleset (§4c) blocks that push on GitHub's side.

If a GitHub MCP server is ever enabled, its merge and review tools need `deny` rules too. This hook sees only Bash.

## 7. `settings.json`: bot login by default, ask before re-running Deploy (you apply)

```diff
 {
   "$schema": "https://json.schemastore.org/claude-code-settings.json",
   "agent": "chief",
+  "env": {
+    "GH_CONFIG_DIR": "$HOME/.config/gh-cimelia-bot"
+  },
   "permissions": {
```

`unverified`: whether Claude Code expands `$HOME` inside `env` values. If it does not, write the absolute path, `/Users/<you>/.config/gh-cimelia-bot`. Check with `gh auth status` in a new session: it should show `cimelia-bot`. §4e step 6 already plans this check.

Add to `ask`. Re-running Deploy, or starting it by hand, deploys again:
```diff
       "Bash(gh pr merge*)",
+      "Bash(*gh run rerun*)",
+      "Bash(*gh workflow run*)",
+      "Bash(*gh workflow enable*)",
+      "Bash(*gh workflow disable*)",
       "mcp__cloudflare"
```

**Expected effect:** `gh` uses the bot unless someone overrides it, and the hook blocks the override. Re-running Deploy asks you first.

## 8. Deployer write paths: no change (recommended)

- `restrict-paths.sh studio/.github/ studio/wrangler.jsonc docs/deploy/` already allows `docs/deploy/`, which includes `docs/deploy/manual-migrations/`.
- `docs/plans/` belongs to `planner`. A parent-table rebuild starts with a planner plan (§3 rule 3.1).
- The improver may not widen write paths. If you want the deployer to write plans anyway, add ` docs/plans/` to that hook line in `deployer.md` yourself.

## 9. Narrow the `ask` patterns (separate item, you apply)

**Problem:** `ask` rules prompt even in bypass mode. Two of them match on any mention of a word, not on the command:
- `Bash(*deploy*)` asks on every `cat`, `grep` or `sed` of `docs/deploy/*.md`, and even on a commit message that says "deploy".
- `Bash(*wrangler*--remote*)` asks on the read-only `wrangler d1 migrations list --remote` that preflight uses.

Too many prompts teach people to click "allow" without reading.

```diff
     "ask": [
-      "Bash(*deploy*)",
+      "Bash(*pnpm* deploy)",
+      "Bash(*pnpm* deploy *)",
+      "Bash(*wrangler deploy*)",
+      "Bash(*wrangler versions deploy*)",
       "Bash(*db:migrate:remote*)",
-      "Bash(*wrangler*--remote*)",
+      "Bash(*wrangler d1 migrations apply*--remote*)",
+      "Bash(*wrangler d1 execute*--remote*)",
+      "Bash(*wrangler d1 time-travel restore*)",
+      "Bash(*wrangler r2 object put*)",
       "Bash(*wrangler secret*)",
       "Bash(*wrangler*delete*)",
       "Bash(*wrangler rollback*)",
       "Bash(git push*)",
       "Bash(git -C * push*)",
       "Bash(gh pr merge*)",
       "mcp__cloudflare"
     ],
```

Unchanged: the secret, delete, rollback, push and merge rules, and `mcp__cloudflare`.

**What each pattern still catches.** I checked this with Python `fnmatch`, where `*` matches any text, spaces and slashes included. That `fnmatch` behaves like Claude Code's own matcher is `unverified`. Script: `/private/tmp/claude-501/-Users-rafalwolak-dev-projects-cimelia-pl/7415fdb2-9f67-41de-8db8-581782a8c841/scratchpad/ask_probe.py`.

| Command | Old | New | Caught by (new) |
|---|---|---|---|
| `pnpm --dir studio run deploy` | ask | ask | `*pnpm* deploy` |
| `pnpm --dir studio deploy` / `pnpm -C studio deploy` | ask | ask | `*pnpm* deploy` |
| `cd studio && pnpm run deploy` | ask | ask | `*pnpm* deploy` |
| `pnpm --dir studio exec wrangler deploy` | ask | ask | `*wrangler deploy*` |
| `pnpm --dir studio exec wrangler versions deploy 1234@100%` | ask | ask | `*wrangler versions deploy*` |
| `pnpm --dir studio db:migrate:remote` | ask | ask | `*db:migrate:remote*` |
| `... wrangler d1 migrations apply cimelia-inventory --remote` | ask | ask | `*wrangler d1 migrations apply*--remote*` |
| `... wrangler d1 execute cimelia-inventory --remote --file docs/deploy/manual-migrations/0003_x.sql` | ask | ask | `*wrangler d1 execute*--remote*` |
| `... wrangler d1 time-travel restore cimelia-inventory --timestamp ...` | **no ask** | ask | `*wrangler d1 time-travel restore*` (a gap today) |
| `... wrangler r2 object put cimelia-inventory-images/x.png --file x.png --remote` | ask | ask | `*wrangler r2 object put*` |
| `... wrangler rollback abc --message x` | ask | ask | `*wrangler rollback*` |
| `... wrangler secret put BETTER_AUTH_SECRET` | ask | ask | `*wrangler secret*` |
| `git -C studio push origin feat/x` | ask | ask | `git -C * push*` |
| `gh pr merge 12` | ask | ask | `gh pr merge*` |
| `cat docs/deploy/auto-deploy.md` | ask | — | |
| `grep -n smoke docs/deploy/auto-deploy.md` | ask | — | |
| `sed -n 1,80p docs/deploy/auto-deploy.md` | ask | — | |
| `git -C studio commit -m 'Document deploy steps'` | ask | — | |
| `pnpm --dir studio exec vitest run test/deploy.test.ts` | ask | — | |
| `... wrangler d1 migrations list cimelia-inventory --remote` (read-only) | ask | — | |

**What it still misses, on purpose or not:**
- `wrangler d1 execute --remote --command "SELECT ..."` (read-only) still asks. That is fine.
- A command that runs `wrangler` through a script file, or under another name, is caught by neither the old list nor the new one.
- No hook guards deploy commands. Unlike GitHub writes (item 6), wrangler has only this `ask` list as its technical gate, so the list must stay wide enough for every real deploy form. That is why there are two `pnpm` patterns, plus `versions deploy`.
- The rule in item 1, or in `CLAUDE.md` today, is still the main line.

**Check after you apply it:** in a new session, `cat docs/deploy/auto-deploy.md` should not prompt. Then open `/permissions` and confirm the `ask` list. Do not test by running a real deploy.

**Expected effect:** no prompts when reading the deploy docs. Every real deploy, remote migration, remote execute, restore, rollback, secret, push and merge still asks. One state change that never asked before (time-travel restore) now does.

## 10. `lessons.md` rows (written by the improver when items are applied)

| Date | Lesson | Lives in | Source |
|---|---|---|---|
| (apply date) | After auto-deploy, a merge to `studio` `main` is the production action. Only the user approves and merges; agents work on GitHub only as the bot; manual remote commands are for rollback and hand-run rebuilds, each with a yes | `CLAUDE.md` (once you apply item 1), `chief.md`, `deployer.md`, `implementer.md`, `guard-github.py` | this proposal; `docs/deploy/auto-deploy.md` §4c–4e, §6a |
| (apply date) | The deployer's execute phase watches the Deploy run and smoke-checks; rollback only on a quoted yes | `deployer.md` | same |
| (apply date) | Correction to the 2026-12-02 rename row: the GitHub repo is now `design4pro/studio.cimelia.pl` (the domain and Cloudflare names are unchanged) | `CLAUDE.md`, `deployer.md` | `git -C studio remote -v`, 2026-12-03 |
| (apply date, item 9 only) | `ask` patterns match the production command, not a word in it | `.claude/settings.json` | this proposal, item 9 |

---

**How to approve:** by number, for example "apply 3, 4, 5 from 2026-12-03-auto-deploy-rules.md, option B". Items 1, 6, 7 and 9 change `CLAUDE.md`, a hook or settings. You apply those yourself, or tell the improver directly for item 1.

DRAFT — paused for the move into studio/

# Proposal 2026-12-04: optimization (guards, trees, git workflow, metrics)

Status: **proposed, nothing applied.** Phase `propose`. Report: `docs/agents/OPTIMIZATION.md` (audit, gaps G1–G9, rules, workflows). Design case: **the root stays unversioned** (user: "Studio parts only"); only `studio/` changes go through a branch and a PR.

**Approve by label**, for example "apply P1–P7, D1 of 2026-12-04-optimization". Labels are stable.
- **P1–P7, D1, L1:** I apply them when the chief quotes your words.
- **H6–H10, M1 (settings, hooks, `.mcp.json`):** you apply them. I never change `.claude/settings.json`, `.claude/hooks/*` or `.mcp.json`.
- **U3 (`CLAUDE.md`):** you paste it in, or tell me in your own message.
- **X1 (`studio/` CI):** the deployer writes it on a branch, the user merges the PR (list L).

**Folds in, and closes when applied:** H1 and H3 of `2026-12-04-consolidated.md` (into H6); C1–C6 of the same file and U1, U2 of `2026-12-04-workflow-system.md` (into U3). **Supplies** the hook part of staging plan step 12 (`docs/plans/studio-staging-appendix.md` App. A3, probe P29) as H7 stage A; the merge wrapper, the deploy-flow text for `CLAUDE.md` and stage B stay with the step-12 proposal.

**Folder** `docs/agents/proposals/2026-12-04-optimization/`:
| File | What |
|---|---|
| `guard-git.py`, `protect-config.py`, `tree-lock.py` | hook candidates (H7, H8, H9) |
| `test_hooks.py` | 148 piped-JSON cases on a temp fake root: `TMPDIR=<scratch> python3 -I test_hooks.py` prints `148/148 as expected` (run 2026-12-04) |
| `settings.candidate.json`, `settings.diff` | the whole `.claude/settings.json` after H6, H7–H10 |
| `CLAUDE.candidate.md`, `CLAUDE.diff` | `CLAUDE.md` after U3 |
| `git-workflow.candidate.md` | new `docs/agents/git-workflow.md` (D1) |
| `agents.diff` | P1–P7, before-texts checked by script against today's files |
| `ci.diff` | X1 |

## Summary

| Label | Gap | Change | File | Enforcement | Risk |
|---|---|---|---|---|---|
| H6 | G1, G9 | `ask` for production Bash commands (H1 as approved), 4 state-changing Cloudflare MCP tools; `deny` the desktop auto-merge tool; H3 `dev --port` | `.claude/settings.json` | permission rule | low: extra prompts (by design) |
| H7 | G1, G2 | `guard-git.py`: deny destructive git, force/protected pushes, merges, approvals, `gh auth token`; ask for pushes, wrangler writes, GitHub writes; GitHub settings writes ask (stage A) then deny (stage B) | `.claude/hooks/`, settings | hook | med: a false block costs a turn (O2) |
| H8 | G3 | `protect-config.py`: owners-only writes to team config (Bash included), pre-image copy and `changes.log` on each allowed write; SessionStart snapshot | `.claude/hooks/`, settings | hook | med: depends on `agent_type` (O4); fails safe |
| H9 | G4 | `tree-lock.py`: one session per working tree, on Edit/Write and pnpm/git writes | `.claude/hooks/`, settings | hook | **high until O3**: if subagents get other session ids, one chief's agents block each other. Apply only after O3 |
| H10 | G6 | `onFailure: "block"` on the Bash and write hooks (a crashing guard fails closed) | settings | hook config | low: a broken hook blocks all Bash until fixed (O6) |
| M1 | G9 | pin `shadcn` and `@playwright/mcp` to exact versions | `.mcp.json` | config | low |
| X1 | G6 | CI builds on every PR | `studio/.github/workflows/ci.yml` | CI | low (O10) |
| U3 | G5, G4 | one `CLAUDE.md` rewrite: C1–C6, U1, U2, trees, team-config rule, hook names | `CLAUDE.md` | prompt + names its hooks | low |
| P1 | G3 | implementer gets the write-path hook (`studio/`) | `implementer.md` | hook (frontmatter) | low |
| P2 | G9 | two new Cloudflare tools disallowed for the 10 non-deployer agents | 10 agent files | frontmatter | low (O11) |
| P3 | G7 | implementer: trees, branch, commits per D1 | `implementer.md` | prompt | low |
| P4 | G4, G7, G8 | chief: refactor pipeline; tree choice replaces the per-pipeline question (with H9 only); round limits; git-workflow pointer; metrics trigger | `chief.md` | prompt (+H9) | low |
| P5 | G8 | retro appends a row to `docs/retro/metrics.md` (CI causes, reverts, hook blocks) | `retro.md` | prompt | low |
| P6 | G6, G7 | deployer: CI includes build; PR pointer | `deployer.md` | prompt | low |
| P7 | G3 | fix README's stale `ask` sentence; name the hooks | `docs/agents/README.md` | doc | none |
| D1 | G7 | `docs/agents/git-workflow.md`: base branch, `<type>/<slug>`, worktrees, commits, PRs, hand-off | new doc | prompt (pointer) | low |
| L1 | all | `lessons.md` rows (below) | `lessons.md` | n/a | none |

**Apply order:** H10 with H6–H8 (one settings file); then U3, P1–P7, D1 (they name the hooks). H9, and P4's tree paragraph, only after probe O3. H7 stage B (`GUARD_GIT_STAGE=B` in the hook command) after staging step 14, with the step-12 proposal. X1 any time; U3's CI sentence says "typecheck and tests" until X1 merges.

## Items you apply (settings, hooks, `.mcp.json`)

### H6. `ask` and `deny` (high; G1, G9). Folds H1 and H3
**Evidence:** today's `ask` has only the 8 cimelia tools (H5). Every production Bash command and the Cloudflare `execute` tool run without a prompt; sessions run in `bypassPermissions`, where `allow` does nothing and only `deny`, `ask` and hooks bind (docs check, brief). H1 has been open since 12-03 (R6 §5.9); L4's "Enforced by" still says "H1, open".
Diff: `settings.diff`, `permissions` part. H1's Bash list unchanged; `"mcp__cloudflare"` (whole server) becomes four tools, so `search`, `docs` and `whoami` stay unprompted; `mcp__cloudflare__d1_studio` and `usage_alert` are new since C1 (O11); `submit_feedback` sends data out. `deny` adds `mcp__ccd_pr__set_auto_merge` (O12). `allow` adds H3.
**Check:** `/permissions` lists them; `cat docs/deploy/auto-deploy.md` does not prompt.

### H7. `guard-git.py` (high; G1, G2)
**Evidence:** agents act with the user's admin `gh` login (staging plan §3.10, Q8: "the team rule and the guard hook, nothing on the GitHub side"); P29 has no hook yet. `studio/` carries other tasks' uncommitted work (today `README.md` modified and `e2e/staging/` untracked; R11 §8 and R12 §8 both say "keep `e2e/staging/` out"), so one `git checkout .` or `reset --hard` loses it. No hook checks any git command.
Classes and cases: the file's docstring and `test_hooks.py`. Parses each simple command (also inside `bash -c`, `$( )`, after `cd`, `sudo`, `env`); prose and commit messages pass. **Stage A** (now): GitHub settings writes (rulesets, environments, secrets, variables, run rerun/approve) **ask**, so the remaining staging rows Y9 part 2 and Y10b still run on your yes. **Stage B** (after staging step 14): change the command to `GUARD_GIT_STAGE=B python3 -I …/guard-git.py` and they are denied.
Install: copy to `.claude/hooks/guard-git.py`; settings as in `settings.diff`.

### H8. `protect-config.py` (high; G3)
**Evidence:** the root has no git, so a wrong edit to a prompt or hook has no history and no undo. Two writers have no path hook: `implementer` (README table: "**anything**") and Bash in every agent. The improver's propose/apply gate is prompt-only; the only technical piece is Claude Code refusing a relayed `CLAUDE.md` yes.
What it does: `USER_ONLY` (settings, hooks, `.claude/scripts/`, `.mcp.json`, any `.worktreeinclude`) no agent writes; `OWNED` (`.claude/agents/`, `.claude/skills/`, both `CLAUDE.md`, `docs/agents/` → improver; `studio/.github/`, `.worktrees/*/.github/` → deployer) only the owner writes, with Edit or Write. Each allowed write first copies the old file to `../cimelia-config-snapshots/edits/` and logs `time, agent, path, sha`. Bash redirects, `tee`, `sed -i`, `cp`/`mv`/`rm` and the like into those paths are blocked for everyone. `--snapshot` on SessionStart copies the whole team config when it changed (keeps 30). You edit with `CIMELIA_CONFIG_EDIT=1 claude` (O8), or by hand.
**Not covered:** your own edits outside Claude; a session opened in `studio/` (it loads no root hooks; the next root session's snapshot records the result); Bash writes through interpreters (`python -c`). Restore: copy a file back from the snapshot folder.

### H9. `tree-lock.py` (medium; G4). Only after O3
**Evidence:** shared environment, 4th time (R1, R5, R6, R11 §5.7: another session's install broke `studio/` for 5 minutes). Today's control is the chief asking you before each pipeline (`chief.md`), which is a question per pipeline and did not stop R11.
A write into `studio/` or `.worktrees/<name>/` takes that tree's lock for the session; another session's write within 4 hours is blocked, with the lock file path to delete if that session ended. Locks live in `../cimelia-scratch/.locks/`.

### H10. Fail closed (low; G6)
`onFailure: "block"` on `guard-secrets`, `guard-git`, `protect-config`, `tree-lock` (in `settings.diff`). Today a crash in `guard-secrets.py` (any exit but 2) lets the command run. Placement on the hook entry is O6.

### M1. Pin MCP servers (low; G9)
```diff
-      "args": ["shadcn@latest", "mcp"]
+      "args": ["shadcn@<x.y.z>", "mcp"]
-      "args": ["-y", "@playwright/mcp@latest", "--headless", "--isolated"]
+      "args": ["-y", "@playwright/mcp@<x.y.z>", "--headless", "--isolated"]
```
`<x.y.z>` = the version each resolves to today (`pnpm view shadcn version`, `pnpm view @playwright/mcp version`; pnpm only). Each session start otherwise runs whatever `latest` is, with your files and browser. Bump on purpose, like any dependency.

## Item for `studio/` (deployer writes, you merge)

### X1. Build on every PR (medium; G6)
`ci.diff`, against the staging branch's `ci.yml` (8d0a6cd). Today a build break shows only in `deploy.yml`'s build job, after the merge into `develop`. **Rulesets:** no new body. `main`'s required checks are staging row Y10b, already planned; nothing else is proposed, because approvals cannot gate agents that share your GitHub identity (staging R14).

## Items that need you directly (`CLAUDE.md`)

### U3. One rewrite of the working rules (high; G5, G4). Replaces C1–C6, U1, U2
`CLAUDE.diff` (full text: `CLAUDE.candidate.md`). Net +200 words (496 → 697); applying C1–C6, U1 and U2 one by one would add about 310. What changes:
- C3: studio URL, repo name. C1 + U1: the wider probe rule (8 recurrences, R1–R11), with the ledger. C2: secrets as search terms; cookies, passwords, home paths. C4: Write and Edit, not Bash. C5 + C6: one environment per agent; who runs the full suite. U2: a cimelia write tool is a production action.
- New: one session **per working tree** (was "one session changes `studio/`"), `.worktrees/<slug>/` in the table; "team config has no git" with its owners; the production rule names the hooks that enforce it.
- Apply after H6–H8, since it names them. If H9 is not in, replace "(`tree-lock.py` blocks a second one)" with "(the chief checks with the user)".

## Items I apply after your approval
Diffs: `agents.diff` (P1–P7) and `git-workflow.candidate.md` (D1).
- **P1** implementer write-path hook `studio/` (covers `.worktrees/*` through `restrict-paths.sh`). **Evidence:** README table; the only writing agent without one.
- **P2** `mcp__cloudflare__d1_studio`, `mcp__cloudflare__usage_alert` added to the 10 non-deployer `disallowedTools` lines (L34 extended). They appeared in this session's tool list after C1.
- **P3** implementer: create the brief's tree; commit per D1. **Evidence:** R11 §8, R12 §8 (mixed tree).
- **P4** chief: refactor pipeline (none today); tree choice (with H9 only, replaces the question to you); a limit of 3 for smoke repeats, plan revisions after code, re-audits and red CI runs (OAuth revoke had 3 plan revisions after code, R9 §3); git-workflow pointer; improver trigger on metrics.
- **P5** retro writes one row per pipeline to `docs/retro/metrics.md` (in its own prefix): loops, causes, red CI runs with the failing step, reverts, hook blocks, tokens, time.
- **P6** deployer: CI includes build (with X1); PR pointer.
- **P7** README line 48 (says there is no `ask` list; there is).
- **D1** `docs/agents/git-workflow.md`. **Evidence:** no prompt says which base branch, branch name, which files to stage or who pushes; R11/R12 commit notes; the staging plan changes the base to `develop` at step 14.

### L1. `lessons.md` on apply
| Row | Change |
|---|---|
| L4 | Enforced by: "settings `ask` (H6), `guard-git.py` (H7)" once H6/H7 are in |
| L5 | widen to "one session per working tree"; Enforced by `tree-lock.py` once H9 is in |
| L31 | Enforced by adds `protect-config.py` (owners only) |
| L34 | widen to the two new Cloudflare tools (P2) |
| new L35 (Safety) | Team config has no git: owners only, Bash writes blocked, every change copied to `../cimelia-config-snapshots/` · `CLAUDE.md`, `README.md` · `protect-config.py` · none: never removed |
| new L36 (Building) | One task, one branch `<type>/<slug>`, one tree; stage only the task's files; agents never merge or rewrite history · `git-workflow.md`, `implementer.md`, `chief.md`, `deployer.md` · `guard-git.py` (merge, history); prompt (naming, staging) · 2027-01-04 |
| new L37 (Team process) | One metrics row per pipeline; the improver runs when one cause appears in 3 rows · `retro.md`, `chief.md` · prompt · 2027-01-04 |

**Bloat check.** No `lessons.md` row is past its Review-by date (all 2027-01-04 or none). Removed: the chief's per-pipeline question about other sessions (P4, replaced by H9), README's stale sentence (P7). U3 drops "formerly Cimelia Inventory" and the duplicate copy instruction. Kept: the deployer's and security-auditor's secrets lines (B2 hand lines; the hook blocks the edit command, dropped by the chief).

## Needs probing
All `unverified` until probed. Researcher quotes the docs; the user runs the live checks after applying.
| ID | Claim | Who, how | Blocks |
|---|---|---|---|
| O1 | Permission `*` matches like `fnmatch`, including a leading `*` (`Bash(*wrangler deploy*)`); a single MCP tool is named `mcp__server__tool` (= T11) | researcher (docs), then `/permissions` | H6 |
| O2 | A settings `ask` rule and a hook's `permissionDecision: "ask"` both show you a prompt in `bypassPermissions` mode, also for a subagent's call, instead of passing or failing silently | researcher, then one `git push --dry-run origin <branch>` by you | H6, H7 |
| O3 | A subagent's hook input carries its parent session's `session_id` | researcher; then log `session_id` from one chief and one subagent call | H9, P4 tree paragraph |
| O4 | `agent_type` in hook input is the subagent's frontmatter `name`; what the main thread (`agent: chief`) sends | researcher; one improver Edit with H8 installed | H8 (fails safe: owners blocked) |
| O5 | `claude -w` and `isolation: worktree` need the session folder to be a git repo | researcher | D1 sentence only |
| O6 | `onFailure` goes on each command hook entry; values | researcher | H10 |
| O7 | SessionStart without a matcher runs on startup and resume | researcher | H8 snapshot |
| O8 | A hook process inherits the environment `claude` was started with (`CIMELIA_CONFIG_EDIT`) | researcher; one run | H8 override |
| O9 | `pnpm install` in `.worktrees/<slug>/` (a sibling of `studio/`, no parent workspace file) leaves `studio/node_modules` alone | tester, in a scratch tree | D1 |
| O10 | X1 passes T8 (`test/deploy-workflow.test.ts`); its added time | deployer on the PR | X1 |
| O11 | What `mcp__cloudflare__d1_studio` and `usage_alert` do (read or write) | researcher (`cloudflare` `docs`) | P2 wording only (both stay asked) |
| O12 | Permission rules apply to desktop-app tools such as `mcp__ccd_pr__set_auto_merge` | researcher | H6 deny line |

## Needs the user directly
- U3 (`CLAUDE.md`).
- H6–H10, M1: copy the files and settings; run `test_hooks.py` first.
- X1: merge the PR (list L).
- The open questions at the end of `OPTIMIZATION.md` (bypass mode, sandbox, commit policy).

## Gates this loosens
- **U3 + P4:** "one session changes `studio/`" becomes "one session per working tree". Parallel sessions become possible in separate trees. It is enforced by `tree-lock.py` (H9), where today it is a question; without H9, keep today's paragraph in `chief.md`.
- **H6 against H1's text:** H1 asked on the whole `cloudflare` server; H6 asks on 4 tools, so `search`, `docs`, `whoami` do not prompt. H1 was never applied, so against today's settings nothing loosens.
Nothing else: every other item adds a check.

## Considered and not proposed
- **`git init` of the root:** the user decided against it.
- **Claude GitHub Action** (`anthropics/claude-code-action`): it would add an API key secret and a write-capable bot to a repo whose rulesets cannot tell agents from you; no retro asks for review in CI. Revisit when a second human reviews PRs.
- **CODEOWNERS or required approvals:** agents use your identity (Q8), so they gate nothing.
- **A hook that runs typecheck and tests on `git commit`:** about as slow as the suite; CI's required `check` gates the merge.
- **Commit-message lint in CI:** no retro shows harm from messages.
- **A SubagentStop telemetry hook:** the event's fields are not in the docs check; the chief already passes tokens and time (L32). Revisit after O3/O4.
- **A ConfigChange hook:** what it fires on is beyond the docs facts; H8's snapshot covers settings anyway.
- **Model or effort changes:** no retro shows a wrong model; the >150k runs (R11) are a split problem, handled by playbook §Big phases.

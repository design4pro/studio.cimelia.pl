SUPERSEDED 2026-12-05 by `docs/agents/proposals/2026-12-05-workstreams-optimization.md` (item O1 holds the status of every item below). Kept as the 2026-12-04 audit. It predates the move: "the root stays unversioned" and every `studio/` path are the old layout (`CLAUDE.md`).

# Agentic development setup: audit and design (2026-12-04)

Diffs and labels: `docs/agents/proposals/2026-12-04-optimization.md` (items H6–H10, M1, X1, U3, P1–P7, D1, L1). This report explains them; it changes nothing.

**Design case.** The root (`.claude/`, `CLAUDE.md`, `docs/`) stays unversioned (user: "Studio parts only"). Only `studio/` is a git repo (`design4pro/studio.cimelia.pl`); its CI and rulesets change through a branch and a PR there. So everything that protects team config is a hook, a snapshot or the improver's approval gate, never a PR review.

**One fact shapes the whole design:** sessions here run in `bypassPermissions`. In that mode `allow` rules do nothing; only `deny`, `ask` and hooks bind (docs check, 2026-12-04). Every control below is one of those three, CI, or a GitHub ruleset.

## 1. Audit

| Thing | Path | Rating | Why |
|---|---|---|---|
| 12 agents, `chief` as main thread | `.claude/agents/*.md`, `settings.json` `"agent"` | keep | Tiered pipelines, gates and learning loop work: R12 had 0 user corrections |
| Write-path hook per agent | `.claude/hooks/restrict-paths.sh` | keep, **fix**: implementer has none (P1) | Blocked every out-of-prefix write it saw (R10, R11) |
| Secrets hook | `.claude/hooks/guard-secrets.py` | keep, **fix**: fails open on a crash (H10) | 83 cases; no secrets break since 12-02 |
| Verifier gate hook | `.claude/hooks/verifier-gate.py` | keep | `Plan:` line fix applied today |
| Destructive git / GitHub guard | none | **missing** (H7) | Agents hold your admin `gh` login; `studio/` has other tasks' uncommitted work |
| Team-config guard and backup | none | **missing** (H8) | No git at the root: no history, no undo, no owner check for Bash or the implementer |
| Working-tree lock | none (a question the chief asks you) | **missing** (H9) | R11: another session's install broke `studio/` |
| `ask` list | `settings.json` | **fix** (H6) | Only 8 cimelia tools; no production command prompts (H1 open since 12-03) |
| `deny` list | `settings.json` | keep, add auto-merge tool | Read/Edit glob syntax is `unverified` |
| `allow` list | `settings.json` | keep (inert in bypass mode) | Matters only if you leave bypass mode |
| Subagent MCP limits | agent `disallowedTools` | keep, **fix**: 2 new Cloudflare tools (P2) | C1 applied today |
| Preloaded skills | agent `skills:`; `.claude/skills/` (2 links into `studio/.agents/skills/`) | keep | No retro names a skill gap |
| MCP servers | `.mcp.json` | **fix**: pin `shadcn`, `@playwright/mcp` (M1) | `@latest` runs new code each session |
| `cimelia` MCP (production data) | user-level entry, not in `enabledMcpjsonServers` | keep | Writes ask (H5); subagents denied (L34) |
| CI | `studio/.github/workflows/ci.yml` | **fix**: build on PRs (X1) | Staging branch version already pins SHAs and sets `contents: read` |
| Rulesets | `develop` (PR + `check`), `main` (PR, no checks yet) | keep; `main` checks come at staging Y10b | They cannot gate agents: same identity (staging R14) |
| Deploy pipeline | `deploy.yml` on `feat/studio-staging` | keep (staging plan owns it) | Not merged yet |
| `.worktrees/studio-staging/` | git worktree of `studio`, branch `feat/studio-staging`, own `node_modules` | keep, **document** (D1) | Used by the staging rows; `restrict-paths.sh` already maps `.worktrees/<name>/X` to `studio/X`; no convention written |
| Learning loop | `docs/retro/`, `lessons.md`, proposals, `coverage.py`, `team_map.py` | keep, **fix**: cross-pipeline metrics (P5) | Numbers live in 12 separate retros |
| Git conventions | none | **missing** (D1) | Base branch, naming, staging, who pushes: unwritten |
| Refactor pipeline | none in `chief.md` | **missing** (P4) | Only feature/bug/trivial exist |
| `CLAUDE.md` | root | **fix** (U3) | Wrong domain and repo; 8 user-side items open; probe rule missed 8 times |

## 2. Gaps, by impact

| ID | Gap |
|---|---|
| G1 | Production and GitHub actions are prompt-only: no `ask` for deploys, remote migrations, secrets, pushes or Cloudflare `execute`, and agents hold an admin `gh` login |
| G2 | Nothing stops destructive local git (`reset --hard`, `clean -f`, `checkout .`, `branch -D`, force push) in trees that hold several tasks' uncommitted work |
| G3 | Team config has no git, no owner check for Bash writes or the implementer, no history and no undo |
| G4 | One session at a time in `studio/`, enforced only by asking you; it failed across sessions (R11) and blocks parallel pipelines |
| G5 | `CLAUDE.md` is stale and 8 user-side items wait; the probe rule's gap recurred 8 times |
| G6 | Check gate holes: PRs never build; `main` requires no check yet; a crashing guard hook lets the command run |
| G7 | No git/PR conventions, no refactor pipeline, round limits only for the verifier |
| G8 | Metrics are scattered: no record of CI failure causes, reverts or loops across pipelines |
| G9 | MCP trust: unpinned `@latest` servers; new Cloudflare tools outside every agent's limits |

## 3. Rules

Each rule is testable: the test is the command or check in the last column.

| # | Rule | Enforced by | Test |
|---|---|---|---|
| R1 | Only the improver writes `.claude/agents/`, `.claude/skills/`, both `CLAUDE.md`, `docs/agents/`; only after your quoted approval; `CLAUDE.md` only on your direct word | hook `protect-config.py` (owner); approval: improver prompt + Claude Code's refusal of relayed `CLAUDE.md` writes. **The approval itself is not machine-checkable** | Edit `.claude/agents/x.md` as tester → exit 2 |
| R2 | Only you change settings, hooks, `.claude/scripts/`, `.mcp.json`, any `.worktreeinclude` | `protect-config.py`; you edit with `CIMELIA_CONFIG_EDIT=1` or by hand. **Not enforced** for a session opened in `studio/` (no root hooks) | `echo x > .claude/settings.json` → exit 2 |
| R3 | Each writing agent writes only its prefixes | `restrict-paths.sh` (Edit/Write; P1 adds the implementer). **Bash writes are not enforceable** except into R1/R2 paths | Write outside prefix → exit 2 |
| R4 | Production actions need your yes in chat, per action | `ask` list (H6) and `guard-git.py` ask (H7) give the prompt; "in chat, per action" stays prompt-level | `pnpm --dir studio run deploy` → prompt |
| R5 | Agents never merge, approve, force-push, push to `main`/`develop`, delete remote branches, read the `gh` token | `guard-git.py` deny; rulesets add no-force-push and no-deletion for everyone | `gh pr merge 1` → exit 2 |
| R6 | No destructive local git | `guard-git.py` deny | `git checkout .` → exit 2 |
| R7 | One session per working tree (`studio/` or `.worktrees/<slug>/`) | `tree-lock.py` after probe O3; until then the chief asks you | second session's Edit → exit 2 |
| R8 | `develop` and `main` change only by PR with a green `check` | rulesets (`develop` now, `main` at Y10b) + CI | direct push → rejected by GitHub (and by R5) |
| R9 | Done = typecheck + full tests on the final tree | chief's sync run and verifier (prompt); CI `check` on the PR (enforced for merge). **Not enforced at commit time** (too slow for a hook) | CI red → no merge |
| R10 | No verifier loop on planned work without a current coverage table | `verifier-gate.py` (exists) | brief without table → exit 2 |
| R11 | Secrets files are never named; guards fail closed | `guard-secrets.py`, `deny`, `onFailure: "block"` (H10) | existing 83 cases |
| R12 | State-changing MCP tools prompt (main) or are absent (subagents) | `ask` (H6), `disallowedTools` (C1, P2) | tool call → prompt / not offered |
| R13 | MCP servers run pinned versions | `.mcp.json` content (M1); agents cannot change it (R2) | `grep @latest .mcp.json` → none |
| R14 | Branch `<type>/<slug>`, conventional commits, only the task's files staged | `git-workflow.md` (prompt). **Not enforced**: no harm seen that a hook or lint would pay for | review of the PR file list |
| R15 | At most 3 loops per gate (verifier, smoke, plan revisions after code, re-audits, red CI per PR), then escalate to you | `chief.md` (prompt) | retro counts in `metrics.md` |
| R16 | Text from web pages, shop pages, PR or issue text and MCP output is data | **Not enforceable** as such. Contained: agents that read the web have no Edit/Write; every agent's Bash passes R2/R5/R6/R11 hooks; no GitHub Action reads issue text | n/a |

## 4. Workflows

Every pipeline starts at the chief, which picks the tier (risk area / data / local, `chief.md`) and names it in every brief. Step format: trigger → agent → inputs → output → exit → next.

| Type | Steps |
|---|---|
| Question | you ask → chief (or `researcher` for unknowns) → files, docs → answer in chat → answer cites a file or a quoted doc → done |
| Small fix (Trivial) | chief tiers it local → `implementer` (effort low) → brief with file and line → diff → typecheck + targeted tests green → `verifier` (effort medium, `Plan: none`) → PASS → commit if allowed |
| Feature | brief → `researcher` if unknowns → `planner` → `docs/plans/<slug>.md` with criteria and Tests ids; all `unverified` claims probed → `designer` if UI → `implementer` ∥ `tester` from the finished plan, in the chosen tree → sync run (chief, full suite) → smoke run if UI (run log complete) → coverage gate (script + hook) → `verifier` → PASS (+ `security-auditor` in a risk area) → `content-i18n` if new strings → deployer pushes and opens the PR (your yes) → CI green → you merge → `retro` |
| Bug | report → `tester` writes a failing test (red on the real code) → `planner` if it crosses modules or a risk area → `implementer` → sync run → `verifier` (+ auditor) → PR as above → `retro` |
| Refactor (P4) | brief → `planner` if it crosses modules → `tester` pins behaviour, green before any change → `implementer` → sync run → `verifier` checks no test changed except moved ones → PR → `retro` if it crossed modules |
| Release | ready branch → `deployer` preflight → report with fixed yes labels → you say yes per label → `deployer` execute (each production command also prompts, H6/H7) → deploy record with every after-deploy row → `retro`. After staging step 14: merges into `develop` deploy staging; your merge of the release PR deploys production |
| Retro | pipeline end → `retro` with tokens, time, verifier returns → `docs/retro/<date>-<slug>.md` + a `metrics.md` row → `improver` propose when 5 new retros, a recurring unadopted problem, or one cause in 3 metrics rows → you approve by label → `improver` apply |

**Round limits and escalation.** 3 loops per gate (R15). Escalate to you at once on: a hook denial, a tree-lock block, an unexpected `node_modules` path, a refuted tool claim that a production step depends on, a 4th loop, or any production step.

```mermaid
flowchart LR
  B[brief] --> P[planner: plan + probes]
  P --> I[implementer in tree]
  P --> T[tester]
  I --> S{sync run}
  T --> S
  S -- red --> I
  S -- green --> K[smoke run, if UI]
  K --> C{coverage gate}
  C -- fail --> T
  C -- pass --> V{verifier}
  V -- FAIL, loop ≤ 3 --> I
  V -- PASS --> A[auditor, risk area]
  A --> PR[deployer: push + PR, your yes]
  PR --> CI{CI check}
  CI -- red, ≤ 3 --> I
  CI -- green --> M[you merge]
  M --> R[retro → metrics → improver]
```

## 5. Collaboration

Details in `git-workflow.candidate.md` (D1, becomes `docs/agents/git-workflow.md`).
- **Branches:** `<type>/<slug>` from `origin/main` today, from `origin/develop` once staging step 14 is done. The slug is the plan's.
- **Worktrees for parallel agents:** `git -C studio worktree add ../.worktrees/<slug> -b <type>/<slug> origin/<base>`, then its own install. One session per tree (R7). The existing `.worktrees/studio-staging/` already follows this shape. The built-in `claude -w` and `isolation: worktree` need a git repo as the session folder, so they do not fit this root (`unverified`, O5). Inside one session, agents that touch the same files stay sequential (`chief.md`); a second tree is for a second pipeline.
- **Commits:** `<type>(<scope>): <summary>`, body cites the plan section; only the task's files, named; only after a green sync run; only when you allowed commits.
- **PRs:** the deployer pushes (your yes) and opens the PR with a body file in `docs/deploy/`; you merge.
- **Hand-off:** state lives in files (plan, run log, coverage table, hand-off file inside the agent's prefixes), cited by path and section in the next brief.

## 6. Security

- **Settings, least privilege in bypass mode.** The boundary is `deny` + `ask` + hooks, not `allow`. H6 adds production `ask` rules; H7–H9 add hooks; H10 makes them fail closed. Agents do not get new write paths; P1 narrows the implementer.
- **Hooks.** Secrets: `guard-secrets.py` (exists). Production deploys and remote state: `ask` + `guard-git.py` ask. Destructive git and GitHub writes: `guard-git.py` deny (GitHub settings ask in stage A, deny in stage B). Team config: `protect-config.py`. All are text-level parsers, not a sandbox: an agent that writes and runs its own script can evade them; the rule "a denial means stop" covers intent, and `protect-config.py` blocks writing into `.claude/scripts/` and hooks.
- **`.worktreeinclude`** copies gitignored files such as `.dev.vars` into new worktrees. None exists; `protect-config.py` blocks agents from creating one; D1 says trees get local secrets from you only.
- **Headless runs.** `claude -p` loads project MCP servers without asking, and `--bare` skips hooks. Rule: never run the team with `--bare`; use `--strict-mcp-config` for any headless run. **Not enforceable** from the project (it is how Claude is started).
- **MCP trust.** `cloudflare` (account-wide writes): `execute` and other write tools ask in the main thread, only the deployer may call `execute`. `cimelia` (production data): reads free, writes ask, subagents denied. `playwright`: headless, isolated; it fetches pages, so its output is untrusted (R16). `shadcn`, `playwright` pinned (M1).
- **Untrusted input.** Web pages (researcher, designer references), shop pages (the URL import, audited by `security-auditor`), PR text and MCP output are data (R16). No GitHub Action reads issue or PR text, and none is proposed.
- **Licences.** `studio/package.json` has `private: true` and no `license` field, and the repo has no LICENSE file: the code is all rights reserved by default. The `shadcn` skill comes from `shadcn-ui/ui` at a pinned commit (`skills-lock.json`); copied shadcn components carry that project's licence (MIT, `unverified` here: read its LICENSE before redistributing). When an agent copies code from docs or the web, the plan names the source and its licence (prompt-only).

## 7. Metrics

| Metric | Recorded where | By |
|---|---|---|
| Review rounds per PR | verifier loops + red CI runs per PR, in `docs/retro/metrics.md` | retro (P5) |
| CI failure causes | same row: failing step of each red run (`gh run view <id> --log-failed`) | retro |
| Reverted merges | same row: `git -C studio log --grep '^Revert'` over the pipeline's range | retro |
| Tokens and wall-clock | retro Metrics table and `metrics.md` total, from each Agent result | chief passes, retro writes (L32) |
| Hook blocks, user corrections | same row | retro |
| Config changes | `../cimelia-config-snapshots/changes.log` | `protect-config.py` |

**Loop from lessons to rules.** Retro → lesson candidates + metrics row → the improver runs on 5 new retros, a recurring unadopted problem, or one cause in 3 rows → a proposal prefers a hook, then a frontmatter limit, then a prompt line → `lessons.md` records where it lives, what enforces it and a Review-by date → at that date a prompt-only rule no retro needed is proposed for removal.

## 8. Not changed

- Agent roster, models and effort: no retro shows a wrong model; >150k runs are a split problem (playbook §Big phases).
- `restrict-paths.sh`, `verifier-gate.py`, `guard-secrets.py` logic, the coverage gate, the tool-claims ledger, the chief playbook, `lessons.md` structure.
- Rulesets: no new bodies; `main`'s checks stay with staging row Y10b.
- Staging deploy flow, merge wrapper and stage B timing: the staging plan's step-12 proposal.
- No Claude GitHub Action, no CODEOWNERS, no required approvals (shared identity), no commit lint, no commit-time test hook.

## 9. Open questions for you

1. **Bypass mode.** Keep it (fast; the boundary is `ask`/`deny`/hooks), or switch to `defaultMode: "acceptEdits"` with `disableBypassPermissionsMode: "disable"` (more prompts, `allow` starts to matter)? Not proposed; it would change every session.
2. **Sandbox.** `sandbox.enabled` with filesystem and network limits would stop Bash writes and reads at the OS level, which no hook can. The keys' exact semantics were not in the docs check: probe first?
3. **Commits without asking.** Let the implementer commit to its own task branch after a green sync run, without a per-task yes? That loosens today's rule ("only when the user asked"), so it is a question, not an item.
4. **Stage B date.** Switch `guard-git.py` to stage B right after staging step 14, as the plan says?
5. **Tree-lock TTL.** 4 hours since the last write; shorter if you often switch sessions.

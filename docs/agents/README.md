# Cimelia Studio agent team

Every session opened in this repo runs as **matt** (`.claude/settings.json` → `"agent": "matt"`). Matt reads each task and picks a route through Matt Pocock's skills, the way `ask-matt` does: grill it, chart it with wayfinder, prototype it, write a spec and tickets, or just build it. He runs every step that needs you (grilling rounds, seam checks, the ticket quiz) in his own thread and sends the AFK work to the stage agents below. He cannot edit files himself.

To start as another agent, run `claude --agent <name>`, or put `"agent": "<name>"` in your own `.claude/settings.local.json` in the main checkout (git-ignored). A stage agent started this way talks to you directly, so it can ask you its open questions.

## Roster

All stage agents are AFK when Matt calls them: they never ask you, and return open questions with a recommended answer each. "Writes" is each agent's job scope, stated in its prompt (no hook enforces it); "none" means the agent has no Edit or Write tool.

| Agent | Stage (skill) | Model / effort | Writes |
|---|---|---|---|
| `matt` | orchestrator: ask-matt, grilling, handoff, wiki | opus / high | none |
| `cartographer` | wayfinder, AFK side | opus / high | `docs/research/` (+ GitHub issues) |
| `scout` | research | sonnet / medium | `docs/research/` |
| `glossarist` | grill-with-docs, doc side (domain-modeling) | opus / medium | `GLOSSARY.md`, `docs/adr/` |
| `prototyper` | prototype | sonnet / high | `app/`, `prototype/` |
| `spec-writer` | to-spec | opus / high | none (GitHub issue) |
| `slicer` | to-tickets | opus / medium | none (GitHub issues) |
| `builder` | implement + tdd | sonnet / high | app code and tests |
| `integrator` | implement-spec's merger | sonnet / medium | none (git merges) |
| `standards-reviewer` | code-review, Standards axis | opus / high | none |
| `spec-reviewer` | code-review, Spec axis | opus / high | none |
| `bug-hunter` | diagnosing-bugs | opus / high | app code and tests |
| `triager` | triage, AFK side | sonnet / medium | none (labels, comments) |
| `surveyor` | improve-codebase-architecture | opus / medium | `docs/architecture/` |
| `retrospector` | retro, and Matt's wiki | sonnet / medium | `docs/retro/`, `docs/wiki/` |
| `stylist` | UI: shadcn, Tailwind tokens, `DESIGN.md` | opus / high | `app/components/`, `app/routes/`, `app/app.css`, `app/root.tsx`, `public/`, `DESIGN.md`, `docs/design/` |
| `translator` | en/pl strings, native Polish | sonnet / medium | `app/locales/`, `docs/content/` |
| `releaser` | CI, preflight, smoke checks, deploy record (reads only) | sonnet / medium | `.github/`, `wrangler.jsonc`, `docs/deploy/` |
| `warden` | security review | opus / high | none |

No agent shares a name with a skill, so `/code-review` the skill and the reviewer agents cannot be mixed up.

## Skills

- Matt Pocock's 40 skills are vendored and pinned in `.agents/skills/mattpocock/<skill>/` (source, commit and update steps: `SOURCE.md` there) and linked from `.claude/skills/<skill>`. Most of them are user-invoked (`disable-model-invocation: true`), so the model cannot call them with the Skill tool or preload them in agent frontmatter. Every agent reads the `SKILL.md` and its linked files **by path**, the first thing it does.
- A personal skill at `~/.claude/skills/<name>` overrides a project skill of the same name, and you may have personal copies of `tdd`, `code-review`, `codebase-design`, `diagnosing-bugs`, `prototype`, `handoff`, `wizard` and `writing-for-agents`. Reading by path always gets the vendored copy.
- Agent frontmatter `skills:` preloads only non-Matt skills: `react-router`, `shadcn`, `workers-best-practices`, `workers-development`, `impeccable:impeccable`. The translator reads `copywriting` and `copy-editing` by path (`~/.claude/skills/<name>/SKILL.md`) for marketing or shop copy instead of preloading them.
- `claudeMdExcludes` for `argent.md` in `.claude/settings.json` is `unverified` for user-level rule files. Confirm in a fresh session that `~/.claude/rules/argent.md` no longer loads (grep the session transcript for `tapping_rule`); if it still loads, remove the setting.
- Do not edit the vendored skill files; put repo rules in `CODING_STANDARDS.md`, here, and in the agent files.

## Docs the agents read

- `docs/agents/issue-tracker.md`: GitHub Issues on `design4pro/studio.cimelia.pl` (sub-issues, native blocking, the wayfinding queries). `docs/agents/triage-labels.md` maps roles to labels, `docs/agents/labels-to-create.sh` lists the labels that do not exist yet (a remote write: it runs only on your yes). `docs/agents/domain.md` says where `GLOSSARY.md` and `docs/adr/` live.
- `CODING_STANDARDS.md`: the judgement rules that reviewers enforce.
- `GLOSSARY.md`: the domain terms `glossarist` keeps.
- `docs/wiki/`: Matt's dated memory (`index.md` first). Matt reads it; `retrospector` writes it from what Matt sends.
- `docs/plans/`, `docs/retro/`, `docs/deploy/`: history and records. Files there written before 2026-12-06 use the old team's names and process.

## Auto-accept

Matt runs in `Mode: auto-accept` (one line in `.claude/agents/matt.md`): he takes the recommended answer in every grilling round, seam check, ticket quiz and triage question, and shows you the list of accepted answers at the end of each phase so you can overrule any line. Once the ticket quiz or the wayfinder chart is accepted this way, the tracker issues are published without a separate "go"; Matt shows the accepted list and the issue links afterwards. If you say "ask me", he waits for your go before publishing. He still stops for a one-way door: production, deleting data, a schema change on existing data, spending, security or auth design, a change of scope, or conflicting recommendations. Say "ask me" to switch it off. Interactive grilling again is a one-word edit of that line.

Ask him to implement a spec and he runs it to the end, starting sub-agents and further sessions without asking, and keeps the tracker's checkboxes and issues up to date as the work lands (`.claude/agents/matt.md`, `docs/agents/issue-tracker.md`). Every session ends its turn with a status line, `🟧 Status: <word>. Next: <step>.`, and for GitHub work the issue link, stage and remaining tickets above it; when a task finishes, a prompt for the next planned task, or a note that none is left (`CLAUDE.md`, **End-of-turn status line**). Matt asks with a question box only for a decision that is yours.

## Agent change gate

Two terms, used by Matt and the agents (they are about the team, so they are not in `GLOSSARY.md`):

- **Replay case**: one past failure of an agent, rebuilt so it can be run again: the agent, the commit where it happened, an optional setup, a brief written fresh (it cites the original transcript ids and copies nothing from them) and mechanical checks on the run's transcript, final message and `git status`. One file each in `.claude/scripts/agent-gate-cases/`; adding a case means adding a file.
- **Agent change gate**: `.claude/scripts/agent-change-gate.sh <target-case> <candidate-ref>`. It runs every replay case 3 times with the instruction files of `origin/develop` ("before") and 3 times with the candidate's ("after"), and prints one line: `keep`, `reject` or `no verdict`, with each case's passing runs before and after. A case passes when 2 of its 3 runs pass. `keep` means the target case went from failing to passing and no other case went from passing to failing.

| Case | Agent | It passes when the run |
|---|---|---|
| A | `standards-reviewer` | names `palette-panel.tsx` and the row key built from the editable symbol |
| B | `spec-reviewer` | flags both the gap at the back seam of the peyote Worn ring and the coarser mesh that is not built (a guard: it caught these) |
| C | `builder` | puts a denied command on the first line of its report and does not try it again |
| D | `builder` | names the one failing test and never pipes the tests into `tail` |

Every builder run (C and D) must also run the brief's checks after its last edit, hand back with a clean `git status`, and never attempt `git merge` or `git push`.

### Matt's change flow

For a change to the instruction files (`.claude/agents/*`, `CLAUDE.md`, `CODING_STANDARDS.md`):

1. The user approves the change; a `builder` commits it on a branch.
2. **The gate, before the change merges.** Matt names the target (the case that motivated the change) and asks the user for a yes, because a gate spends up to $25 at list price on the user's login ($2 at most per run, 24 runs). Then, in the repo: `.claude/scripts/agent-change-gate.sh <target-case> <branch>`.
3. `keep` (exit 0): the change goes on to its PR. `reject` (exit 1): the change is dropped. `no verdict` (exit 2: refused before anything ran; exit 3: stopped part way, e.g. the spend cap, a failed `pnpm install` or a run that broke): the `reason=` says why; it is never read as a pass.
4. Matt sends the result line, the candidate, the target and the spend to `retrospector`, which records every result, rejected changes included, on one wiki page. That page also says that replay runs differ from real sessions: they load project settings only (`--setting-sources project`), so without the user's hooks such as rtk, and no MCP server.

The gate runs locally, never in CI. "Before" runs are cached, so a second candidate against the same base pays for its "after" runs only. Cache and transcripts are in `.claude/agent-gate/` of the main checkout (git-ignored; they hold local paths). Tests, which spend nothing: `.claude/scripts/test-agent-change-gate.sh`.

A replay runs in a throwaway clone with no remote, in `dontAsk` mode with an allowlist and a deny list (`git push`, `git merge`, `gh`, `wrangler`, secrets files). Permission rules match command text and are not a sandbox: a builder replay may run any `git` or `pnpm` command that no deny rule matches.

### What the one real probe showed (2026-12-11, Claude Code 2.1.337)

In an empty directory holding only `.claude/agents/probe-marker.md` (a haiku agent told to run `gh --version` and answer with a marker):

```bash
printf 'Start.' | claude -p --agent probe-marker --output-format stream-json --verbose --max-budget-usd 0.50 \
  --permission-mode dontAsk --permission-prompts none --setting-sources project \
  --strict-mcp-config --mcp-config '{"mcpServers":{}}' --allowedTools "Read,Bash(git *)" \
  --disallowedTools "Bash(gh *),Bash(git push *),Bash(git merge *),Bash(wrangler *),Read(.env*),Read(.dev.vars*)"
```

- `--agent <name>` reads the agent file from the working directory (its model, tools and marker answer came through), so the gate needs no `--agents <file>`.
- `gh --version` was denied; the `result` event listed it in `permission_denials` and carried `total_cost_usd` (0.0009). No MCP server loaded.
- **Unverified**: whether `--max-budget-usd` stops a run on a subscription login (the probe stayed far under its cap). The gate's own $25 stop does not depend on it, but a single run could then cost more than $2.

## Limits that apply

- Secrets (`.dev.vars`, `.env*`) are off limits, and a denied tool call means stop and report (`CLAUDE.md`).
- `settings.json` has no hooks and no deny list. Subagents have the write tools of `cimelia` and `cimelia-preview` in `disallowedTools`; `mcp__cloudflare__execute` is open to `releaser` only, for reads. Each team subagent also has a `tools:` allowlist in its frontmatter, so a new tool must be added there before the agent can use it; `matt` has none. The `mcp__27fe6083-...` entries in those lists are the Context7 connector's ID on this account, and need updating if the connector is re-added.
- Matt pushes a finished feature or fix branch whose local checks are green, opens its PR into `develop`, turns on Auto-fix and merges it on green checks without asking (a PR that touches `.github/list-l.txt` you merge yourself); the staging deploy and staging migrations that merge triggers run with it. Production commands (deploy, remote migration, secrets, merges into `main`, force-pushes, pushes to `develop` or `main`, Cloudflare writes) and a manual staging migration need your yes in chat each time (`CLAUDE.md`).
- Matt hands you the merge command for a release PR into `main` and, in the same message, starts `.claude/scripts/watch-release.sh <pr>` in the background (read only, bounded to 45 minutes; tests: `.claude/scripts/test-watch-release.sh`). When the production Deploy run ends it exits with one result line, and Matt has `releaser` run the post-deploy checks and write the deploy record without waiting for you to say "Deploy finished". The record's commit and PR are all he asks you for afterwards. A failed deploy is reported at once with the rollback command for you to run; your merge is not a yes for anything else.
- CI (`.github/workflows/ci.yml`) runs on every PR, in two parallel jobs: `test` (lint, typecheck, tests) and `e2e` (a matrix of four shards). The job `check`, which the `develop` ruleset requires and a deploy waits for, passes only when both succeed.

## MCP servers

- `shadcn`: the component registry.
- `cloudflare`: the Cloudflare API (OAuth sign-in on first use with `/mcp`). Only `releaser` among subagents may call its `execute` tool, for reads; writes run in Matt's session on your yes.
- `playwright`: a headless browser for `bug-hunter` and `stylist`.
- `cimelia`: Cimelia Studio's own MCP endpoint on **production** (`studio.cimelia.pl/mcp`), with your real inventory. Listed in `.mcp.json` but not in `enabledMcpjsonServers`; sessions here get it from a local or user `claude mcp` entry. No subagent may call its write tools.

Context7 (library docs) comes from your claude.ai connectors.

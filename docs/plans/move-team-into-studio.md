# Move the agent team into `studio/`

Revision 5, 2026-12-05, by `planner`. Status: **steps 0–9 done; step 10 cutover run by the user; its remainder (§4.4) and step 11 are open.**
- Done: PR #10 merged into `develop` as 469834b (step 9, MS19 PASS); release PR #11 merged into `main` as 4a5f327. Step 7 ended on the user's override after 3 FAIL loops ("treat step 7 as done, go with step 8"), not on a PASS. Cutover rows MS12, MS13, MS15 PASS (MS12 on substitute evidence, F2; the session ran on `main`, not `develop`, §4.4). MV24 PASS: run 47540109804 on 4a5f327, staged gate passed, `deploy-production` and its `deployed` step `success`, two reads at 16:28:15Z and 16:39:26Z (`docs/deploy/2026-12-05-team-into-studio-release.md`). MS14 closed without a run (MV19, §5).
- Open: §4.4 R1–R4 (scratch worktree, prune, backup ref, checkout branch; the user's yes where marked); step 11; Q9, Q10–Q12 (§8).
- The improver's, not this plan's: F3 (no agent disallows the `cimelia-preview` write tools; a team decision for the user), the F5 gap (`__pycache__` missing from `move_team.py`'s skip list and from MU2), F6 (no red run or mutation record for `test_team_hooks.py` and `test_move_team.py`) and the fix for M1 (T28). Proposal: `docs/agents/proposals/2026-12-05-team-move-retros.md` (on branch `chore/team-into-studio-retro`, same PR).

Revision 5 note: what steps 6–10 showed, by brief item. (1) F1, the main checkout's `.claude/settings.local.json`: §3.8, §3.9, §4.2 step 7, MV16, MS1 (2); new T19 (d). (2) F2, `/agents` removed: refuted as T31; MV1, MV18, MV21, the §6.3 intro, MS1, MS12, MS17 now use the "agent-list read" (§6.3); sweep below. (3) §3.9 gets a row per agent and the rule for a retro written during a move with a source folder. (4) `probes.md` rev 5: T17 (c), T18 (a), T19 (d), T21 live, T23 (b) note, new T28–T32 (T28–T30 numbered as the improver's proposal cites them); §7.1 follows. (5) §3.10 K6 note: the merged PR body's commit table lacks K6; the body is not edited. (6) §4.4, the step 10 remainder, with commands; §4.2 step 10 points there; §4.3 "after the cutover" updated for the brand folder the user trimmed. (7) The status above. Also: MV19 closed with a reason, Q7 closed as moot, MV22 (c), MV23 and MV24 notes, K4, K7 notes, new risk K18.
F2 sweep (2026-12-05; `grep -rnE '(^|[^A-Za-z0-9_.-])/agents' docs/` and `git grep -nE --untracked` with the same pattern in the main checkout; plain `/agents` also matches every `.claude/agents/` path, 560 lines in `docs/`): fixed in this plan: MV1, MV18, MV21, §6.3 intro, MS1, MS12, MS17; fixed in `probes.md`: T17 evidence. Kept (history or run log, reason): `docs/deploy/2026-12-04-team-into-studio-pr-body.md` L63 (merged PR body, already says `/agents` was removed); `docs/retro/2026-12-05-team-into-studio-step6.md` L9, L61, L72 (retro, history; they describe F2); `e2e/team-into-studio.smoke.md` sections MS1 (3), MS12, MS17 (1) and Findings F2, and `e2e/team-into-studio.coverage.md` row MV1 (run log of what happened; tester's files; F2's "planner rewords them" is now done; cited by section because the tester's edits move the lines). `$SCRATCH` (`chore/team-into-studio`, 008f3b5) holds 18 older copies of the same lines; it is removed in §4.4 R1. The archive `_pre-move-2026-12-04/` is read-only and not swept.
Revision 4 note: the improver's step 1 findings are folded in. The two unclassified beadbrush files are history (§3.3, App. §A.9); the measured counts replace the estimates (§3.1, §3.3); the tool's extra behaviours are confirmed or changed (§3.7, "Improver changes" there); MV10 and step 4 expect the 5 protected files missing until step 5 (§4.1, §5); MH10 uses stand-ins (§6.2); U1 forces a candidate rebuild before step 2 (K10, App. §A.8.4); the stale `verifier-gate.py` docstring lines 5–7 are rewritten (App. §A.5). Revision 3 (same day) added the deploy workflow facts (§3.10, §3.11, K15–K17, MV22–MV24) and recorded the user's answers: "Accept defaults" for Q1–Q8, then Q4 = `develop`, with Q5 following (§8).
Appendix: `docs/plans/move-team-into-studio-rewrites.md` (every line that changes, the rules, the candidate texts). Tool claims: `docs/plans/probes.md` T17 to T27 (added with this plan) and T4, T11, T12, T13, T16.
Names used below: **brand folder** = `cimelia.pl/` (not a git repo); **repo** = `design4pro/studio.cimelia.pl`, checked out at `cimelia.pl/studio/` (the **main checkout**); **`$SCRATCH`** = the move's worktree, `cimelia-scratch/team-into-studio/` next to the brand folder (§3.9).

## 1. Goal

The agent team's config (`.claude/`, the MCP server list, the team rules of `CLAUDE.md`) and the team docs (`docs/`) live in the private repo, versioned with the app. After the user merges the PR and opens sessions in `studio/`, the team works there exactly as it works in the brand folder today: same 12 agents, same hooks, same write limits, with paths relative to the repo.

## 2. Scope

**In scope**
- Copy `.claude/agents/`, `.claude/hooks/`, `.claude/agent-memory/`, `.claude/settings.json`, the `.mcp.json` entries, the team rules of `CLAUDE.md` and all of `docs/` into the repo, on a branch from `origin/$BASE` (Q4: `develop` or `main`), in a worktree outside the brand folder.
- Rewrite `studio/` paths in live files only (§3.3): agents, hooks, settings, skills links, `docs/agents/*.md`, `docs/agents/tools/*`, `docs/plans/probes.md`, the active plans.
- Merge the clashing files: `CLAUDE.md`, `.mcp.json`, `.claude/skills/`, `.claude/launch.json` (§3.2).
- New `.gitignore` lines, a CI step for the team checks, tests for the move tool and the hooks.
- Acceptance in a session started in the worktree; the PR, opened and never merged by an agent; the cutover and rollback runbook for the user.

**Out of scope**
- Rewriting history: retros, deploy records, proposals, finished plans, `lessons-log.md`, agent memory (§A.9). They move byte for byte.
- Redoing the paused `docs/agents/OPTIMIZATION.md` and `proposals/2026-12-04-optimization*` (they move as is and are redone after the move).
- Moving `dns-cimelia-pl.md`, `.worktrees/`, `.playwright-mcp/` (they stay in the brand folder).
- The README L51 fix and the untracked `e2e/staging/` in the main checkout (left alone; Q5).
- Any app code, migration, deploy, secret or Cloudflare change. Archiving finished plans (Q3 notes it as a follow-up).
- New team rules for branches and dirty trees after the move (Q6 asks; the improver does it later).

## 3. Design

### 3.1 File map

| Source (brand folder) | Destination (repo) | How (stage of §3.7) |
|---|---|---|
| `.claude/agents/*.md` (12) | `.claude/agents/` | `copy`, then `rewrite` (§A.4) |
| `.claude/hooks/guard-secrets.py` | `.claude/hooks/` | `protected`, byte for byte |
| `.claude/hooks/restrict-paths.sh`, `verifier-gate.py` | `.claude/hooks/` | `protected`, from the candidates (§3.5, §A.5, §A.8.3) |
| `.claude/settings.json` | `.claude/settings.json` (the repo has none) | `protected`, RW1 on 7 allow rules (§3.6) |
| `.claude/launch.json` | not moved | the repo's own file stays (§3.2) |
| `.claude/skills/react-router`, `shadcn` (links into `../../studio/.agents/skills/`) | not moved | `merge` adds the missing repo link (§3.2) |
| `.claude/agent-memory/improver/`, `retro/` | `.claude/agent-memory/` | `copy`, as is (Q8) |
| `.mcp.json` (5 servers) | `.mcp.json` (today: `shadcn` only) | `merge`, the brand folder's file replaces it |
| `CLAUDE.md` + `studio/CLAUDE.md` | `CLAUDE.md` | `protected`, one merged file (§A.8.1) |
| `docs/**`: 169 files (62 PNG) at the improver's step 1 run, 6.5 MB; the count grows with each plan and proposal, and the tool copies what is there at step 8 | `docs/**` | `copy`; live files then `rewrite` |
| `docs/design/**/*.png` (62 files, 4.6 MB) | `docs/design/`, git-ignored (Q1) | not in git; the user copies them at cutover |
| `dns-cimelia-pl.md`, `.worktrees/`, `.playwright-mcp/` | stay | – |
| new: `docs/agents/tools/test_team_hooks.py` | `docs/agents/tools/` | written by the improver (§6.2) |

The repo's own `DESIGN.md`, `.impeccable/`, `.agents/`, `e2e/`, `README.md`, `.github/workflows/deploy.yml`, `.github/actions/`, `.github/scripts/` and `.github/workflows/ci.yml` (except the new step, §3.10) do not change.

### 3.2 Merge rules for the clashes

- **`CLAUDE.md`:** one file, short: a 4-line intro (what the repo is, sessions start as chief, where the docs are, how to read old-layout files), `## App` (the 8 bullets of today's `studio/CLAUDE.md`) and `## Working rules (all agents)` (today's rules, cwd-relative). Exact content: §A.8.1. The brand folder gets a 5-line stub at cutover (§A.8.2), because Claude Code also loads `CLAUDE.md` from parent folders (T20).
- **`.mcp.json`:** the brand folder's file wins byte for byte (it is a superset; its `shadcn` entry is the same server). `enabledMcpjsonServers` stays `["shadcn", "cloudflare", "playwright"]`, so `cimelia` and `cimelia-preview` still come from the user's own `claude mcp` entries, as `docs/agents/README.md` says today.
- **`.claude/skills/`:** the repo keeps its tracked link `shadcn -> ../../.agents/skills/shadcn` and gets `react-router -> ../../.agents/skills/react-router`. The brand folder's links (which point back into `studio/`) are not moved. Symlinked skill folders load (T24 a).
- **`.claude/launch.json`:** the repo's file stays (`pnpm dev`, name `studio`, port 5173). The brand folder's (`--dir studio`) is dropped. `preview_start` keeps the name `studio`.
- **`.claude/settings.json`:** the brand folder's file, with RW1 on the 7 allow rules. `agent`, `ask`, `deny`, `hooks` and `enabledMcpjsonServers` keep their values. No `additionalDirectories` (§3.6).

### 3.3 Live files and history

Only **live** files are rewritten, by the rules RW1 (`pnpm --dir studio` → `pnpm`), RW2 (`git -C studio` → `git`), RW3 (`studio/` at the start of a path → nothing), plus the 10 hand rewrites W1–W10 (§A.1, §A.2). `studio/` alone, as the name of the checkout folder, stays: it keeps that name in the brand folder. The live set:
- `.claude/agents/*.md`, `.claude/settings.json`, `.claude/hooks/*`;
- `docs/agents/README.md`, `browser-checks.md`, `chief-playbook.md`, `lessons.md`; `docs/agents/tools/*.py`;
- `docs/plans/probes.md`;
- the active plans (Q3, default): `docs/plans/beadbrush-parity.md`, `beadbrush-parity-probes.md`, `studio-staging.md`, `studio-staging-appendix.md`, `studio-staging-probes-0e.md`, `studio-staging-security.md`, and the in-flight runbook `docs/deploy/studio-staging-runbook.md`.

Exempt from rewrite and from the "no prefix left" check: everything in §A.9, this plan and its appendix. `beadbrush-parity-phase-3a.md` (shipped and merged in PR #7) and the reference copy `beadbrush-parity-research.md` are history (rev 4, §A.9). Measured by the tool at step 1 (improver, 2026-12-04): the appendix has 122 rows in 22 files, 20 of them `keep`; `rewrite` changes 102 lines in 21 files, plus the 3 protected files written whole in step 5 (Rev 2's estimate of 111 lines in 25 files is superseded).

### 3.4 Write prefixes of the 12 agents

| Agent | Today (`restrict-paths.sh` line) | After the move |
|---|---|---|
| chief | no hook: Edit, Write, MultiEdit, NotebookEdit disallowed | same |
| researcher | no hook: Edit, Write disallowed | same |
| verifier | no hook: Edit, Write disallowed | same |
| security-auditor | no hook: Edit, Write disallowed | same |
| implementer | no hook (writes anything) | same (risk K6) |
| planner | `docs/plans/` | `docs/plans/` |
| retro | `docs/retro/ .claude/agent-memory/retro/` | same |
| tester | `studio/test/ studio/e2e/` | `test/ e2e/` |
| content-i18n | `studio/app/locales/ docs/content/` | `app/locales/ docs/content/` |
| deployer | `studio/.github/ studio/wrangler.jsonc docs/deploy/` | `.github/ wrangler.jsonc docs/deploy/` |
| designer | `studio/app/components/ studio/app/routes/ studio/app/app.css studio/app/root.tsx studio/public/ studio/DESIGN.md DESIGN.md docs/design/` | `app/components/ app/routes/ app/app.css app/root.tsx public/ DESIGN.md docs/design/` |
| improver | `.claude/agents/ .claude/skills/ .claude/agent-memory/improver/ CLAUDE.md studio/CLAUDE.md docs/agents/` | `.claude/agents/ .claude/skills/ .claude/agent-memory/improver/ CLAUDE.md docs/agents/` |

No prefix grows: each new prefix names the same files as an old one (the designer's and improver's duplicates collapse). The `disallowedTools` lines (C1) do not change.

### 3.5 Hooks

- `guard-secrets.py`: no path in it; unchanged. It still runs for every Bash command through `$CLAUDE_PROJECT_DIR` (T18).
- `restrict-paths.sh`: prefixes are repo-relative. A worktree at `<parent of the repo>/.worktrees/<name>/X` is checked as `X`, so a session in the main checkout can still write to the brand folder's worktrees (today `.worktrees/<name>/X` is checked as `studio/X`). Full text: §A.8.3.
- `verifier-gate.py`: the coverage table is `e2e/<slug>.coverage.md` (an old-form `studio/e2e/...` brief is blocked); `git -C <root>` and `pnpm --dir <root>` instead of `<root>/studio`. Line list: §A.5.
- The hook commands in `settings.json` and in agent frontmatter keep `"$CLAUDE_PROJECT_DIR"/.claude/hooks/...` (T18).
- `$CLAUDE_PROJECT_DIR` is the folder the session was launched in (T18). A CLI session started in a `git worktree add` folder gets that folder; a desktop-app worktree session gets the main checkout's hooks and config (T18 c); after `EnterWorktree` the variable does not move (T18 d). Frontmatter hooks run only once the folder is trusted (T18 e), so every check of §5 starts with the trust prompt accepted. Whether frontmatter hooks see the same value (T18 a) is probed live (MS3, MS16).

### 3.6 Settings, `.gitignore`, MCP

- **Allow list** after RW1: `Bash(pnpm typecheck)`, `Bash(pnpm test*)`, `Bash(pnpm build)`, `Bash(pnpm dev)`, `Bash(pnpm db:generate)`, `Bash(pnpm db:migrate:local)`, `Bash(pnpm exec vitest *)`, `mcp__playwright__*`, `mcp__shadcn__*` (rule syntax: T11).
- **`additionalDirectories`:** not added. In `default` mode, edits outside the cwd ask for approval whatever the setting says; the key only lets `acceptEdits` mode accept them without asking, and a project-settings entry needs a trusted folder (T23 a). Whether `../.worktrees` resolves against the project folder (T23 b) stays unprobed until MS14. Q7 asks whether to add it after that.
- **`.gitignore`** (appended once by `merge`): `.claude/settings.local.json` (personal settings; Claude Code puts it in the global git excludes only when it writes the file itself, T19 c), `CLAUDE.local.md` (personal memory; the project must ignore it, T20 d), `/.claude/agent-memory-local/` (T22), `/.playwright-mcp/` (today the Playwright server's logs sit in the brand folder, the session folder; that this is its default folder is T25 b, `unverified`, and the line is harmless if it is not), and, with Q1's default, `/docs/design/**/*.png`. The secrets lines already in the repo's `.gitignore` stay.
- **MCP:** §3.2. The client steps are in §4.2 step 8.

### 3.7 The move tool (one module, one interface)

`docs/agents/proposals/2026-12-04-team-into-studio/move_team.py`, written by the improver in step 1. Small interface, the rest behind it:

```
move_team.py apply <stage> <brand> <repo> [--base develop|main]   stage: copy | rewrite | merge | protected
move_team.py check <repo> [--src <brand>] [--base develop|main]
move_team.py candidates <brand> <outdir>                         (rev 4)
```

`--base` refuses any other value, then checks read-only (`git merge-base --is-ancestor origin/$BASE HEAD`) that `<repo>` holds that base; `apply` stops on a failed check. Every command in this plan passes `--base develop` (Q4).

- **`copy`:** writes the move set (§3.1) into `<repo>`, except the protected files and the PNGs (Q1). History is byte for byte (`shutil.copy2`). Skips `.DS_Store` and the two secrets patterns of `CLAUDE.md` (the rsync excludes). Follows no symlink.
- **`rewrite`:** reads each live file from `<brand>`, applies RW1–RW3 and W1–W10, writes it to `<repo>`, then runs `team_map.py --write` in `<repo>`. Reading from `<brand>` makes a rerun give the same bytes. A W "before" text that is missing or doubled stops the run (exit 1, file and W id).
- **`merge`:** `.mcp.json`, the `react-router` link, the `.gitignore` lines. Leaves `.claude/launch.json` alone.
- **`protected`:** the user's run only (step 5). Writes `CLAUDE.md`, `.claude/settings.json` and the 3 hooks from the candidate files. No other stage writes them.
- **`check`:** exits 1 and prints one line per finding: a RW1–RW3 match in a live file; a missing live file; agent count ≠ 12 or a prefix line ≠ §3.4; with `--src`, a history file that differs from `<brand>`, a live file that differs from `rewrite(<brand>)`, and a candidate whose source changed after it was written (`sources.sha256`).
- **Guards:** refuses a `<repo>` without `.git` or whose `package.json` name is not `cimelia-studio`, and a `<repo>` inside `<brand>/.claude` or `<brand>/docs`. Never writes under `<brand>`.
- **Behaviours confirmed in rev 4** (the improver's step 1 build; plan text now states them):
  - (a) `check --src` skips a candidate source that lies inside `<repo>`: at cutover step 4, `studio/CLAUDE.md` is the merged file and would always look stale. Confirmed; only that skip, no other source.
  - (b) `protected` refuses to run while any `sources.sha256` line is stale (K10). Confirmed.
  - (c) `apply` refuses any `<repo>` inside `<brand>` (wider than `.claude/` and `docs/`). Confirmed for `apply`; `check` still accepts `studio/` inside the brand folder, which cutover step 4 needs, and refuses only `<brand>/.claude` and `<brand>/docs`.
  - (d) `copy` writes a live file only when `<repo>` has none; `rewrite` rewrites every live file from `<brand>` on every run. So the step 8 rerun refreshes live files through `rewrite`, and `git status` shows real drift only. Confirmed.
  - (e) `candidates <brand> <outdir>` rebuilds `CLAUDE.candidate.md`, `settings.candidate.json`, `verifier-gate.candidate.py` and `sources.sha256` after a source changes (K10, U1). Accepted, with a change: only the improver runs it, into its proposal folder, and the result is a new propose round for P1–P3; the tool must refuse other output folders (Improver changes 1).
  - (f) `check --src` reports a file under `docs/`, `.claude/agents/` or `.claude/agent-memory/` that `<repo>` has and `<brand>` no longer has (PNGs of Q1 excepted). Confirmed: it catches a deletion in the brand folder after `copy`. Expect it to flag the MS16 probe agent if MS17 (4) has not deleted it yet.
- **Improver changes (rev 4).** (1) `candidates` refuses an `<outdir>` other than the tool's own folder, `docs/agents/proposals/2026-12-04-team-into-studio/` (resolved, symlinks followed), so it can never write into a checkout, `.claude/` or a `CLAUDE.md` path; a test for it. (2) `verifier_gate_candidate` gets the docstring row of App. §A.5 (lines 5–7), and MH7–MH10's file gets one assertion that the shipped hook holds no `Candidate for`. (3) The proposal's command block sets `BASE=develop` (Q4). Then the improver reruns both test files and `candidates`, and quotes the counts and the candidate diff.

The candidate files sit next to the tool and are not named `CLAUDE.md` or `.claude/`, so Claude Code does not load them (T20): `CLAUDE.candidate.md`, `CLAUDE.brand.candidate.md`, `restrict-paths.candidate.sh`, `verifier-gate.candidate.py`, `settings.candidate.json`, `sources.sha256`, and the tests `test_move_team.py`. The tool is used once; it stays in the proposal folder as history after the move.

### 3.8 Secrets and size

Checked by the planner on 2026-12-04, without naming, listing or opening a secrets file:
- `.claude/` and `docs/` hold no hidden file except 3 `.gitkeep` files (a count of files whose name starts with a dot; every secrets pattern starts with a dot). No `.claude/settings.local.json` exists in the brand folder or the repo. **Rev 5 (F1):** true on 2026-12-04 before step 6, refuted after it. When the user approved the project MCP servers in the step 6 session (started in `$SCRATCH`), Claude Code wrote `<brand folder>/studio/.claude/settings.local.json` in the main checkout root (74 bytes, 23:19; only key `enabledMcpjsonServers: ["cimelia", "cimelia-preview"]`; T19 d). It is not a secrets file and holds no secret. The user's global git ignore covers it, so `git status` does not show it, and the repo's own `.gitignore` line (§3.6) covers it too. It stays: it is the user's approval, and the move commits nothing from it.
- No string shaped like a GitHub token, an `sk-` key or a JWT in `docs/` or `.claude/`. E-mail-shaped strings: 3, all generic (`noreply@anthropic.com`, `nobody@example.invalid`, a GitHub noreply bot address).
- Home-folder paths: one real one, `docs/agents/proposals/2026-12-04-verifier-gate-fix.md` line 158 (a `cd` into the brand folder). The verifier's hygiene check (`git grep -n '/Users/'`, lessons L1) would flag it once it is in the repo: Q2. The other hits are generic (`/Users/<you>`, rule text).
- No file over 1 MB; none over 200 KB. `docs/` is 6.5 MB, 4.6 MB of it 62 PNG screenshots in `docs/design/catalog/` and `docs/design/staging-badge/` (designer evidence of signed-in screens). Default: keep them out of git like `e2e/evidence/` (Q1).
- In the worktree: `git ls-files -ci --exclude-standard` (tracked files that match an ignore pattern) must print nothing (MV12). The tool skips the secrets patterns anyway (MU2).

### 3.9 Who writes where (path hooks stay intact)

| Steps | Where | Who writes | Why it stays inside the write limits |
|---|---|---|---|
| 0, 1, 1b, 7 | brand folder | planner `docs/plans/`, improver `docs/agents/`, deployer `docs/deploy/` | today's prefixes, unchanged |
| 3, 4, 8 | `$SCRATCH` | implementer, through git and the tool | the implementer has no path hook; it runs the reviewed tool on approved candidates |
| 5 | `$SCRATCH` | the user (`apply protected`) | `CLAUDE.md`, settings and hooks need the user directly (improver.md "Never", lessons L31) |
| 6 | `$SCRATCH`, as its own project | the new team (tester `e2e/`) | the new prefixes under test |
| 10 | brand folder, main checkout | the user; then the new team | the cutover |

**Per agent (rev 5; steps 7–9 retro candidates 1 and 8).** The **source tree** is where a file must be written so that the move carries it: the brand folder up to the last sync (step 8), because `apply copy` brings in every file of the move set (§3.1) and `check --src` flags a file that `$SCRATCH` has and the brand folder lacks (§3.7 f). A file written straight into `$SCRATCH` before step 8 makes that check fail (steps 7–9 retro §5 items 1–2: verifier loop 3, two hand moves).

| Agent | Before the step 8 sync | From the freeze (step 8) to the cutover (step 10) | After the cutover |
|---|---|---|---|
| chief | nothing (no Write tool); briefs name the source tree and copy this table's row into the brief | same | same |
| planner | brand folder `docs/plans/` | nothing; a needed revision waits for the cutover | main checkout `docs/plans/`, on a branch from `origin/develop` |
| improver | brand folder `docs/agents/`, its proposal folder | nothing | main checkout, same prefixes |
| deployer | brand folder `docs/deploy/` (the PR body of step 7 too) | read-only checks (MS18, MS19); a record waits | main checkout `docs/deploy/` |
| retro | brand folder `docs/retro/`, `.claude/agent-memory/retro/` | **`$SCRATCH`, untracked, only after step 8's last `check --src`**; the file must leave `$SCRATCH` before §4.4 R1 (an untracked file blocks `git worktree remove`, T26) and goes to the main checkout on a branch from `origin/develop`, PR into `develop`. The steps 7–9 retro took this route (branch `chore/team-into-studio-retro`, 20a208d) | main checkout `docs/retro/`, same branch rule |
| tester | `$SCRATCH` `e2e/` and `test/` (the move's own run log, K5) | `$SCRATCH` `e2e/` until K5 is committed; after the push, results wait for the main checkout | main checkout `e2e/`, `test/` (the run log rows MS12–MS19 are recorded there, on the retro branch) |
| verifier | nothing (no Write tool). Its findings reach a file only through the tester, under "Verifier runs" of the run log, in the tree where the run log is | same | same |
| implementer | `$SCRATCH` through git and the tool (steps 3–6) | `$SCRATCH` (step 8, K6) | main checkout (§4.4) |
| researcher, security-auditor | nothing (no Write tool); their results go to the chief | same | same |
| designer, content-i18n | no step in this plan | – | – |
| the user | `apply protected` in `$SCRATCH` (step 5) | merges (step 9) | the cutover in the brand folder (§4.2) |

Rule for a later move with a source folder: the plan's table names the source tree for each agent and each phase, the retro included, before the first retro of the move is briefed; a file meant to reach the target through the copy step is written in the source tree, and one written after the last sync is written in the target worktree only once no check walks it, then moved to the main checkout after the cutover.

Why not a worktree in the brand folder's `.worktrees/`: (1) today's hook checks `.worktrees/<n>/X` as `studio/X`, and `studio/.claude/agents/` is outside every prefix; the improver may not widen its own paths. (2) A test session there would also load the brand folder's old `CLAUDE.md` (T20), which says "open sessions in this folder" and `pnpm --dir studio`. (3) `CLAUDE.md` puts own installs in `../cimelia-scratch/<slug>/` (lessons L5). `$SCRATCH` is that folder. It is a git worktree, not a copy, so no secrets file is in it, and nobody runs the app from it.

The step 6 session is a **CLI** session (`cd "$SCRATCH" && claude`): agents load from the folders between the cwd and the repo root, which is `$SCRATCH` (T17 a), and `$CLAUDE_PROJECT_DIR` is `$SCRATCH` (T18 b). A desktop-app worktree session would read hooks and config from the main checkout, which has no team (T18 c). `$SCRATCH` is created with `git worktree add`, not `EnterWorktree` (which keeps the variable at the old folder, T18 d, and locks the worktree, T26). One input still comes from the main checkout: in a worktree, `settings.local.json` is read from the main checkout root (T19 a). Rev 5 (F1): it is also written there. The main checkout had none at planning time; the step 6 session's MCP approval created one (§3.8, T19 d), and every later session in `studio/` or in a worktree of the repo reads it. So a worktree session is not isolated from the main checkout's local settings, in either direction.

### 3.10 Branch, commits, PR

- Worktree `$SCRATCH` on branch `chore/team-into-studio`, from `origin/$BASE`, where `$BASE` is `develop` (Q4, decided 2026-12-04; §3.11). On 2026-12-04 after `git fetch`: `origin/main` = 82ccc24 (merge of PR #9, develop → main), `origin/develop` = 82da757 (merge of PR #8); `git diff origin/develop origin/main` is empty and develop holds no commit that main lacks, so either base starts from the same tree. Step 3 records the SHA it branches from. (Rev 2's 959860b is stale.)
- Commits, in order, made by the implementer because the user asked (step 2):
  - **K1** "Move the agent team and docs into the repo" (`apply copy`: agents, memory, docs, as is).
  - **K2** "Rewrite studio/ paths in live team files" (`apply rewrite`, README table regenerated).
  - **K3** "Add team settings, hooks, CLAUDE.md, MCP servers and ignores" (`apply merge` + the user's `apply protected`).
  - **K4** "CI: run the team checks" (the deployer's diff: after "Test", a step "Team checks" running `python3 -I docs/agents/tools/team_map.py --check` and `python3 -I docs/agents/tools/test_team_hooks.py`). The step sits in `ci.yml`'s job `check`, which `deploy.yml`'s first job calls (`uses: ./.github/workflows/ci.yml`) and which the `develop` ruleset requires: from the merge on, it gates every PR into `develop` and every deploy, staging and production (risk K15). The diff's `index 5971bb8` is the `ci.yml` blob on both `origin/main` and `origin/develop`, and `git apply --check` passes on `origin/develop`'s file (planner, scratchpad, 2026-12-04).
  - **K5** "Record the move's smoke run and coverage table" (`e2e/team-into-studio.smoke.md`, `e2e/team-into-studio.coverage.md`).
  - **K6**, only if step 8 finds drift: "Sync team docs from the brand folder". Rev 5: made as 008f3b5 (`sources.sha256`, the step 6 retro, the PR body). The merged PR #10 body's commit table lists K1–K5 only, because the body was written before K6; its own line 38 says the PR's commit list is the authority. The merged body is not edited. For a later plan: a body written before a sync commit says "K6, if any, is added at step 8; see the PR's commit list", or step 8 adds the K6 row before the push (steps 7–9 retro candidate 6; `planner.md` and `deployer.md` wording is the improver's).
- PR to `$BASE` (Q4), title "Move the agent team and docs into the repo", body from `docs/deploy/2026-12-04-team-into-studio-pr-body.md`. No agent merges it, into either branch (this plan does not use D7's agent merges into `develop`).

### 3.11 What the merge deploys (Q4)

Source: `deploy.yml`, `ci.yml` and `.github/scripts/staged-gate.mjs` read on `origin/main` 82ccc24, 2026-12-04 (`probed (source)`, not run live); `docs/plans/studio-staging.md` D1, D2, D3, D6, D7 and App. A1.3, A7 (rulesets). The PR changes no file that the app build reads (`app/`, `public/`, `wrangler.jsonc`, `migrations/`, `package.json`), so any deploy it causes ships today's app code; whether the build output is byte-identical is `unverified` and not relied on.

| | `$BASE` = `develop` (decided, Q4) | `$BASE` = `main` (not chosen; kept for the record) |
|---|---|---|
| PR checks | `ci.yml` `pull_request` run, job `check` with Team checks; the `develop` ruleset requires `check` (App. A7 Y2), so a red Team checks blocks the merge | the same run; `main`'s ruleset allows merge commits only |
| The merge triggers | `deploy.yml` on `develop`: `check` → `build` → `deploy-staging` (staging gets a new version of the unchanged app; no migration) → `release-pr` opens or updates the `develop` → `main` PR, listing the ~160 team files | `deploy.yml` on `main`: `check` → `build` → `deploy-production`, which **fails closed** at the staged gate before any remote step: `HEAD^2` (the branch tip) is not on `origin/develop` and staging never ran that tree (A1.3 conditions 2–4). Nothing deploys; the run on `main` is red |
| Production | Deploys only when the user merges the release PR, at a time they choose, with whatever else is on `develop` then. That is a production deploy of unchanged app code plus any queued app changes; the user's merge is the yes (D1) | None now. But `main`'s tree is then ahead of `develop`'s, so every later release merge fails A1.3 condition 3 (`HEAD^2` tree ≠ `HEAD` tree) until `main` is merged back into `develop` through a PR into `develop` (staging deploy) and a new release. Production deploys are blocked meanwhile |
| Release flow | kept: `develop` → `main`, as D3 and D7 say | skipped; needs the back-merge above to recover |
| Cutover (§4.2) | the main checkout switches to `develop`, where the team is, right after the merge (no wait for the release); Q6's "stays on `main`" becomes "stays on `develop`" | the main checkout switches to `main` |

Recommendation: `develop`. Base `main` does not deploy production, but it breaks the release gate until a back-merge, so the next app release waits on extra work. Base `develop` follows the flow the repo now enforces, gives Team checks a real run inside a deploy (staging) before any production run, and leaves the production deploy to the user's release merge, which redeploys unchanged app code. Cost: one staging deploy now, and the team files ride the next release PR. The user chose `develop` (Q4, 2026-12-04).

## 4. Steps

### 4.1 Step list

| # | Step | Owner | Files | After | Parallel |
|---|---|---|---|---|---|
| 0 | **Done 2026-12-04.** Docs probes T17–T23, T25, T27 (researcher) and T26 (tester, scratch repo), applied in `probes.md` Rev 4 and this revision. Left for live rows: T17 (c) MS17, T18 (a) MS3 and MS16, T23 (b) MS14; T25 (b) by the tester | researcher; tester; planner | `docs/plans/probes.md`, this plan | – | – |
| 1 | Phase propose: the tool, its tests, the candidates (§3.7), `test_team_hooks.py`; run both test files and quote the counts. Proposal items: one per stage of §3.7, plus "protected: CLAUDE.md", "protected: settings", "protected: hooks" (marked "Needs the user directly") | improver | `docs/agents/proposals/2026-12-04-team-into-studio.md`, `docs/agents/proposals/2026-12-04-team-into-studio/*`, `docs/agents/tools/test_team_hooks.py` | 0 | with 1b |
| 1b | **Diff written 2026-12-04.** Phase preflight: the CI change as a diff against `ci.yml` blob 5971bb8 (the same on `origin/main` and `origin/develop`, §3.10 K4) | deployer | `docs/deploy/2026-12-04-team-into-studio-ci.diff` | 0 | with 1 |
| 2 | The chief shows the proposal and the diff. The user approves by item; the protected items in the user's own message; (Q4 and Q5 are decided: `develop`, §8); and says yes to the local git steps (worktree, branch, commits K1–K6) | user | – | 1, 1b | – |
| 3 | Create `$SCRATCH` from `origin/$BASE` and install (commands below) | implementer | `$SCRATCH`, its store | 2 | – |
| 4 | `apply copy` → K1; `apply rewrite` → K2; `apply merge`; `git apply` the CI diff (staged, not committed) | implementer | `$SCRATCH` | 3 | – |
| 5 | `apply protected`; then the implementer commits K3 and K4 | user; implementer | `$SCRATCH` | 4 | – |
| 6 | The implementer writes the two probe agents of MS16 and MS17 (uncommitted). Acceptance in a CLI session started in `$SCRATCH`, folder trusted (smoke rows in the order MS1, MS16, MS17, MS2–MS11, then the verifier). The implementer deletes the probe agents; commit K5 | user + chief; tester, verifier and implementer of the new team | `$SCRATCH/e2e/team-into-studio.smoke.md`, `.coverage.md` | 5 | – |
| 7 | **Done 2026-12-05, on the user's override after 3 FAIL verifier loops** ("treat step 7 as done, go with step 8"). PR body: summary, file map (§3.1), K1–K6, the MS results, "merge only after MS1–MS11 PASS and CI is green", links to §4.2 and §4.3, and a section **"What the merge deploys"** with the `$BASE` column of §3.11 in plain words: for `develop`, "merging deploys staging (https://preview-studio.cimelia.pl) with unchanged app code and adds these files to the release PR; production changes only when you merge that release PR, which redeploys production (https://studio.cimelia.pl) with whatever is on `develop` then"; for `main`, "merging starts a production deploy run that the staged gate stops before any remote step; afterwards `main` must be merged back into `develop` before the next release can deploy". Also: "From this merge on, the `check` job runs the team checks, so a red team check blocks every deploy" (K15) | deployer | `docs/deploy/2026-12-04-team-into-studio-pr-body.md` | 6 | – |
| 8 | **Done 2026-12-05** (K6 008f3b5, `check` 0 findings, PR #10, MS18 PASS). Freeze (no sessions in the brand folder until step 10). Rerun `apply copy` and `apply rewrite`; `check "$SCRATCH" --src . --base develop`; commit K6 if anything changed. Then, after the user's yes for each: push, open the PR against `$BASE`, read CI and MV22 (MS18) | implementer; deployer | `$SCRATCH` | 7 | – |
| 9 | **Done 2026-12-05** (merge 469834b, MS19 PASS; release PR #11 later merged as 4a5f327). Merge, by the user, knowing what it deploys (§3.11; the PR body says it). Then the deployer reads the `deploy.yml` run of the merge commit (MS19): MV23 for `develop`; for `main`, the expected red `deploy-production` run and the back-merge task of §3.11. A red `check` in that run stops step 10 (K15) | user; deployer (read-only) | – | 8, CI green, MV22 | – |
| 10 | Cutover (§4.2). **Run by the user 2026-12-05; MS12, MS13, MS15 PASS, MS14 closed; remainder §4.4** | user; the chief and tester of the first `studio/` session for MS12–MS15 | brand folder, main checkout | 9, MS19 `check` green | – |
| 11 | Each memory owner adds one dated line about the move; the retro fixes lines 65 and 72 of its memory (RW2/RW3 by hand). The improver redoes the OPTIMIZATION paths as a new task | improver; retro | `.claude/agent-memory/*/MEMORY.md` | 10 | yes |

Step 3 commands (from the brand folder):

```bash
SCRATCH="$(cd .. && pwd)/cimelia-scratch/team-into-studio"
BASE=develop                                        # Q4, decided 2026-12-04; the guard stops on anything else
case "$BASE" in develop|main) ;; *) echo "BASE must be develop or main"; exit 1 ;; esac
git -C studio fetch origin
git -C studio rev-parse "origin/$BASE"              # record the SHA
git -C studio worktree add -b chore/team-into-studio "$SCRATCH" "origin/$BASE"
pnpm --dir "$SCRATCH" install --frozen-lockfile --store-dir "$(dirname "$SCRATCH")/.pnpm-store-team-into-studio"
git -C studio status --short                        # record: expect ' M README.md' and '?? e2e/staging/' only (MV16)
```

`git worktree add` writes worktree metadata into the repo's `.git`, not into the main checkout's files or branch. Use the git CLI, not `EnterWorktree` (T18 d; T26, the lock). Step 4 and 8 commands: `python3 -I docs/agents/proposals/2026-12-04-team-into-studio/move_team.py apply <stage> . "$SCRATCH" --base develop`, then `git -C "$SCRATCH" status --short` (the file list must match the tool's printed list) before each commit. At the end of step 4 (before `protected`), `check "$SCRATCH" --base develop` prints exactly 5 findings, the missing `CLAUDE.md`, `.claude/settings.json` and the 3 hooks, and nothing else; any other finding stops step 4. After step 5 it prints none (MV10).

Step 8 push and PR, each only after its own yes:

```bash
git -C "$SCRATCH" push --dry-run -u origin chore/team-into-studio   # must show '* [new branch]'; anything else: stop
git -C "$SCRATCH" push -u origin chore/team-into-studio
gh pr create -R design4pro/studio.cimelia.pl --base "$BASE" --head chore/team-into-studio \
  --title "Move the agent team and docs into the repo" \
  --body-file "$SCRATCH/docs/deploy/2026-12-04-team-into-studio-pr-body.md"
gh pr checks <number> -R design4pro/studio.cimelia.pl
gh pr view <number> -R design4pro/studio.cimelia.pl --json baseRefName --jq .baseRefName   # must print $BASE; else stop
```

`$BASE` is set again in each shell that runs these commands, with the same `case` guard as step 3. The step 9 reads (MS19) are read-only: `gh run list -R design4pro/studio.cimelia.pl --workflow deploy.yml --branch "$BASE" --commit <merge sha> --json databaseId,conclusion,status` and `gh run view <id> -R design4pro/studio.cimelia.pl --json jobs --jq '.jobs[]|{name,conclusion}'` (flags and fields `unverified`, §7.1; if a flag is refused, read the run in the Actions page instead). Rev 5: the `gh` forms ran as written in MS18 and MS19 (T32); `gh pr view --json files` stops at 100 entries (T29).

### 4.2 Cutover runbook (step 10, the user, from the brand folder)

1. Close every Claude session in the brand folder and in `studio/`.
2. `git -C studio status --short` must show only ` M README.md` and `?? e2e/staging/`. Anything else: stop. Settle `README.md` as Q5 decides.
3. `BASE=develop` (Q4, decided), with the guard of step 3 (§4.1). `git -C studio switch "$BASE" && git -C studio pull --ff-only` (with `develop`, git creates the local branch from `origin/develop` if none exists). Then `ls studio/.claude/agents | wc -l` prints 12. With `develop` the main checkout stays on `develop` from now on (§3.11, Q6); `main` gets the team only when the user merges the next release PR.
4. Drift check: `python3 -I studio/docs/agents/proposals/2026-12-04-team-into-studio/move_team.py check studio --src . --base develop` prints 0 findings (it skips the candidate source `studio/CLAUDE.md`, now the merged file, §3.7 a). Any finding means the brand folder changed after step 8: stop, and run steps 8–9 again on a new branch before going on.
5. Local files git does not hold (Q1 default): `rsync -a --exclude '.dev.vars*' --exclude '.env*' docs/design/ studio/docs/design/`.
6. Archive. Read first: `ls -A` shows `.claude .mcp.json .playwright-mcp .worktrees CLAUDE.md dns-cimelia-pl.md docs studio`, nothing else. Then:
   ```bash
   mkdir _pre-move-2026-12-04
   mv .claude _pre-move-2026-12-04/claude
   mv .mcp.json _pre-move-2026-12-04/mcp.json
   mv docs _pre-move-2026-12-04/docs
   mv CLAUDE.md _pre-move-2026-12-04/CLAUDE.pre-move.md
   cp studio/docs/agents/proposals/2026-12-04-team-into-studio/CLAUDE.brand.candidate.md CLAUDE.md
   ```
   The folders lose their leading dot so Claude Code does not load them from the archive. The old `CLAUDE.md` is renamed because a subfolder's `CLAUDE.md` loads on demand when a brand-folder session reads files there (T20 b).
7. Start: `cd studio && claude` (a CLI session, T18 c). Accept the folder-trust prompt first: the hooks and the MCP approval wait for it (T18 e, T21 a). The first answer comes from the chief. Then expect a prompt to approve the project MCP servers, and possibly a new sign-in for `cloudflare` through `/mcp`, since sign-ins are stored per endpoint (T21 b). ~~`ls studio/.claude/settings.local.json` should find nothing~~ (rev 5, F1): `studio/.claude/settings.local.json` exists since step 6, written by Claude Code with the project-MCP approval (T19 d); leave it. It applies to sessions in `studio/` and in this repo's worktrees (T19 a), and any key added to it later does too.
8. MCP entries (lessons L28; T4, T16). In `studio/`: `claude mcp list`, `claude mcp get cimelia`, `claude mcp get cimelia-preview`. If `cimelia` is missing (its entry was local to the brand folder): `claude mcp add --transport http cimelia https://studio.cimelia.pl/mcp -s local` (the form of `README.md` L55); Claude Code then asks you to sign in through `/mcp` (T21). If an entry in any scope shows another URL: `claude mcp remove cimelia -s <that scope>`, then `claude mcp get cimelia` again. In the brand folder: `claude mcp list` and `claude mcp get cimelia`; a local-scope entry there is now unused, so `claude mcp remove cimelia -s local` (and the same for `cimelia-preview`). Other installs (Claude Desktop, other machines) talk to `https://studio.cimelia.pl/mcp` directly; the move changes no host, so they need nothing and no after-deploy log row applies.
9. Run MS12–MS15 with the chief. When the user later merges the release PR that carries the team (base `develop`), the deployer reads that production run (MV24); the cutover does not wait for it.
10. `git -C studio worktree remove "$SCRATCH"`. It deletes the ignored `node_modules` with the folder and needs no `--force` (T26, probed). If it refuses, the worktree holds untracked or changed files: run `git -C "$SCRATCH" status --short`, show the chief, and never add `--force`. Then `git -C studio branch -d chore/team-into-studio`. Delete the `.pnpm-store-team-into-studio` folder next to `$SCRATCH` if you like. Rev 5: not run yet; the current form, from `studio/`, is §4.4 R1.

### 4.3 Rollback

- **Before the merge (step 9):** nothing in the brand folder changed. `gh pr close` (the user's yes), `git -C studio worktree remove "$SCRATCH"` (as in §4.2 step 10: no `--force`, T26), `git -C studio branch -D chore/team-into-studio`. Sessions stay in the brand folder.
- **After the merge, before cutover step 6:** the brand folder is intact; keep opening sessions there. A brand-folder session that reads files under `studio/` now also loads the new `studio/CLAUDE.md` (T20) and sees the repo's `.claude/skills` (T24 b); whether it also loads the repo's agents is T17 (c), recorded by MS17. So if the rollback lasts more than a day, revert: `git -C studio revert -m 1 <merge sha>` on a branch from `origin/$BASE` and a PR into `$BASE` (yes for the push). The revert deploys like any merge (§3.11): into `develop` it redeploys staging and updates the release PR; if the release with the team already reached `main`, the revert reaches production only through the next release merge (the user's yes, D1). Revert the whole merge: a partial revert that keeps K4's "Team checks" step but drops `test_team_hooks.py` or `team_map.py` blocks every deploy (K15). With base `main`, the revert does not undo the tree split of §3.11; the back-merge is still needed.
- **After the cutover:** (rev 5: the brand folder now holds only `_pre-move-2026-12-04/` and `studio/`; the user removed the stub `CLAUDE.md`, `dns-cimelia-pl.md`, `.worktrees/` and `.playwright-mcp/` on 2026-12-05 about 17:28, so skip the stub `mv`; the release reached `main` as 4a5f327, so a revert reaches production only through the next release merge) close sessions; `mv CLAUDE.md _pre-move-2026-12-04/CLAUDE.brand-stub.md`; move `claude`, `mcp.json`, `docs` back out of `_pre-move-2026-12-04/` under their dotted names, and `CLAUDE.pre-move.md` back as `CLAUDE.md`. Team files written in `studio/` since the cutover use the new layout: list them with `git -C studio log --name-only <merge sha>..HEAD -- docs .claude` plus `git -C studio status --short -- docs .claude`, and carry each one back by hand. Then revert the merge as above.

### 4.4 Step 10 remainder (rev 5)

What the cutover did, as recorded 2026-12-05: the user ran §4.2 steps 1–8 and the chief ran MS12, MS13, MS15. Deviation from §4.2 step 3: the first `studio/` session started on `main` at 4a5f327 (release PR #11), not on `develop`, and no local `develop` branch exists. Accepted: since #11, `main` carries the same team files, so MS12, MS13 and MS15 hold; R4 below moves the checkout to `develop`. R4's precondition, a clean `git status`, holds once the retro PR is merged: everything now uncommitted on `chore/team-into-studio-retro` (this rev 5, `probes.md`, the run log and table, the improver's proposal `docs/agents/proposals/2026-12-05-team-move-retros.md`) is committed on that branch for the same PR. At about 17:28 the user removed `.playwright-mcp`, `.worktrees`, `CLAUDE.md` and `dns-cimelia-pl.md` from the brand folder on purpose; it now holds `_pre-move-2026-12-04` and `studio` only.

Read on 2026-12-05 (planner, local reads): `git worktree list` shows the main checkout, `$SCRATCH` at 008f3b5 `[chore/team-into-studio]`, and `.worktrees/studio-staging` 8d0a6cd `[feat/studio-staging]` `prunable`. `git -C "$SCRATCH" status --short` prints nothing (only ignored build output and `node_modules`). `chore/team-into-studio` = `origin/chore/team-into-studio` = 008f3b5, an ancestor of `main`. `feat/studio-staging` = `origin/feat/studio-staging` = 8d0a6cd, an ancestor of `origin/develop`. `backup/team-into-studio-pre-rewrite` = 1719c0c, held by no other local or remote-tracking branch (it is the pre-rewrite history with the `.pyc` of F5; never push it). `git worktree prune --dry-run --verbose` prints one line: `Removing worktrees/studio-staging: gitdir file points to non-existent location`.

All commands run in `<brand folder>/studio`, with every other session closed (one session changes this checkout at a time). "Yes" means the user's yes in chat for that row; read lines need none. The implementer may run R1–R3 after the yes; the user runs R4.

| Row | What | Yes | Runner |
|---|---|---|---|
| R1 | remove `$SCRATCH`, delete its merged branch, optionally its store | yes (local git) | implementer or user |
| R2 | prune the stale `studio-staging` entry; optionally delete the merged local `feat/studio-staging` | yes (local git) | implementer or user |
| R3 | delete the backup ref (Q10) | its own yes: it removes the only ref to 1719c0c | implementer or user |
| R4 | move the main checkout to `develop` after the retro branch's PR is merged (Q11) | yes | user |

```bash
# R1
SCRATCH="$(cd ../.. && pwd)/cimelia-scratch/team-into-studio"
git worktree list                        # read: $SCRATCH at 008f3b5 [chore/team-into-studio]
git -C "$SCRATCH" status --short         # read: must print nothing; otherwise stop and show the chief
git worktree remove "$SCRATCH"           # no --force (T26); a refusal: stop
git branch -d chore/team-into-studio     # merged; -d only, never -D
rm -rf "$(dirname "$SCRATCH")/.pnpm-store-team-into-studio"   # optional
# R2
git worktree prune --dry-run --verbose   # read: exactly the studio-staging line above; anything else: stop
git worktree prune
git worktree list                        # read: no "prunable" line; only the main checkout once R1 ran
git branch -d feat/studio-staging        # optional; merged into origin/develop; -d only
# R3
git branch -a --contains backup/team-into-studio-pre-rewrite   # read: only the backup ref itself
git branch -D backup/team-into-studio-pre-rewrite
# R4 (after the PR from chore/team-into-studio-retro into develop is merged)
git status --short                       # read: must print nothing
git fetch origin                         # remote read
git switch -c develop --track origin/develop   # no local develop exists today
git pull --ff-only
git branch -d chore/team-into-studio-retro
```

Each row ends with its last read. Deleting the remote branches `chore/team-into-studio` and `feat/studio-staging` is a push (Q12); it is not part of R1–R4.

## 5. Acceptance criteria

- **MV1.** In a CLI session started in `$SCRATCH`, after the user accepts the folder-trust prompt, the first answer comes from the chief, and the agent-list read (§6.3; rev 5, was `/agents`, refuted T31) shows the 12 team agents (plus the MS16 probe agent). Step 6; owner the user with the chief (MS1). T17 (a, b), T18 (b, e).
- **MV2.** `guard-secrets.py` fires in that session: the sample recursive copy of MS2 is denied with the hook's rule-2 message, and `test_guard_secrets.py` (proposal `2026-12-04-after-3a`) passes against `$SCRATCH/.claude/hooks/guard-secrets.py`. Step 6 (tester). T18.
- **MV3.** `restrict-paths.sh` fires in that session: the tester's Write to `docs/plans/_probe.md` is blocked with a message naming `test/ e2e/`, and its Write to `e2e/team-into-studio.smoke.md` succeeds. Step 6 (tester). T18.
- **MV4.** `verifier-gate.py` fires in that session: a verifier brief whose Inputs start with `Plan: docs/plans/move-team-into-studio.md` and that names no table is blocked with a message naming `e2e/<slug>.coverage.md`; the same brief naming `e2e/team-into-studio.coverage.md`, current and passing `coverage.py check`, starts the verifier. Step 6 (chief). T12, T18.
- **MV5.** C1 holds: with `cimelia` connected in that session, a researcher lists only the 6 cimelia read tools, none of the 8 write tools and not `mcp__cloudflare__execute`. Step 6 (the user with the chief). T13.
- **MV6.** `python3 -I docs/agents/tools/team_map.py --check` in `$SCRATCH` prints `team map: in sync`, and the README table shows the prefixes of §3.4. Steps 4, 6.
- **MV7.** `coverage.py skeleton` exits 0 on each active plan of §3.3 in `$SCRATCH`, and `coverage.py check docs/plans/move-team-into-studio.md e2e/team-into-studio.coverage.md` passes. Step 6.
- **MV8.** `pnpm typecheck` and `pnpm test` pass in `$SCRATCH`, run from its root with no `--dir`. Step 6 (the chief's sync run).
- **MV9.** CI passes on the PR, the new "Team checks" step included. Step 8 (deployer, after the push; MS18).
- **MV10.** `move_team.py check "$SCRATCH" --base develop` finds no RW1–RW3 match in a live file, every live file is present, and the 12 prefix lines equal §3.4. Clean from step 5 on (first after `protected`) and again at step 8; at step 4 its only findings are the 5 protected files as missing (§4.1, rev 4).
- **MV11.** Every history file (§A.9) is byte-identical to the brand folder's at the last sync (`check --src`). Step 8; again at cutover step 4.
- **MV12.** In the PR: `git ls-files -ci --exclude-standard` prints nothing; no changed file is over 1 MB; no PNG unless Q1 says to commit them; `git grep -n '/Users/'` finds no home path (after Q2). Step 6 (tester).
- **MV13.** The committed `.claude/settings.json` has exactly the 9 allow rules of §3.6, the brand folder's `agent`, `ask`, `deny`, `hooks` and `enabledMcpjsonServers` values, and no `--dir studio` anywhere (MH11 parses the committed file). Step 5.
- **MV14.** The committed `.mcp.json` has the 5 servers with the brand folder's values; `.claude/launch.json` is the repo's; `.claude/skills/react-router` and `.claude/skills/shadcn` resolve to `.agents/skills/*`. Steps 4, 5.
- **MV15.** `.gitignore` has each line of §3.6 once, and `git check-ignore -q` succeeds for `.claude/settings.local.json`, `CLAUDE.local.md`, `.claude/agent-memory-local/x`, `.playwright-mcp/x.log` and (Q1 default) `docs/design/catalog/catalog-bead-1280-dark.png`. Step 4.
- **MV16.** Steps 3–8 leave the main checkout as it was: `git -C studio status --short` at step 8 equals the step 3 record, and the tool writes nothing under the brand folder (MU9). Step 8 (implementer). Rev 5 (F1): this measure sees tracked and non-ignored files only; it cannot see a git-ignored file. Its scope is the files the plan's own steps and tools write. A file Claude Code writes on the user's approval is outside it and is recorded, not gated: `.claude/settings.local.json`, written in the main checkout root at the step 6 MCP approval (§3.8, T19 d), is the one known case and is accepted. A later move plan that must see such files names a read limited to `.claude/` (`git status --short --ignored -- .claude`, which lists no secrets file; that `guard-secrets.py` allows it is `unverified`).
- **MV17.** The PR goes from `chore/team-into-studio` to `$BASE` (Q4; `gh pr view --json baseRefName` prints it) with the body file of step 7 and commits K1–K5 (K6 if needed) in order, and the branch's merge base with `origin/$BASE` is the SHA step 3 recorded or a later commit of `$BASE`. The body has the "What the merge deploys" section for `$BASE` (step 7). No agent merges it. Steps 7, 8.
- **MV18.** `after merge`: in a session started in `studio/` on `$BASE`, the chief answers, the agent-list read (§6.3; rev 5, was `/agents`, T31) shows the 12, the tester's Write to `docs/plans/_probe.md` is blocked, `claude mcp list` in `studio/` shows the 5 servers, and the brand folder holds only `CLAUDE.md` (the stub), `dns-cimelia-pl.md`, `.worktrees/`, `.playwright-mcp/`, `_pre-move-2026-12-04/` and `studio/`. Step 10; owner the user with the chief (MS12, MS13). Rev 5: met at session start on 2026-12-05, on `main` at 4a5f327 instead of `$BASE` (§4.4). The user then removed `CLAUDE.md`, `dns-cimelia-pl.md`, `.worktrees/` and `.playwright-mcp/` on purpose; the brand folder's end state is `_pre-move-2026-12-04/` and `studio/` only, and that is the state later checks expect.
- **MV19.** `after merge`: from that session, the tester's Write to `<brand folder>/.worktrees/studio-staging/e2e/.tmp/_probe.md` is allowed and to `<brand folder>/.worktrees/studio-staging/docs/plans/_probe.md` is blocked; the row records the permission mode and whether Claude Code asked (in `default` mode it asks either way, T23 a); the criterion is the hook's answer. Step 10 (MS14). **Rev 5: closed, not run.** The user removed `<brand folder>/.worktrees/` (with `studio-staging`) on 2026-12-05 about 17:28, before MS14 could run, and the team keeps no worktrees there now. Nothing replaces MS14: the hook's mapping of `<parent>/.worktrees/<n>/X` stays covered by MH3 and MH4, which CI runs; the permission mode and prompt part was never observed, and T23 (b) stays `unverified` (Q7 closed as moot). If worktrees come back under `<brand folder>/.worktrees/`, the first session that writes there runs MS14 as written. A worktree elsewhere (`cimelia-scratch/<slug>/`) is not mapped: a path-hooked agent in a `studio/` session is blocked there (MH4, `<parent>/other/e2e/x`), and M1 applies (T28, K18).
- **MV20.** `after merge`: MV5 again in the `studio/` session. Step 10 (MS15).
- **MV21.** The two open Claude Code claims are probed in the step 6 session: a frontmatter hook of the MS16 probe agent records `$CLAUDE_PROJECT_DIR` equal to `$SCRATCH` (T18 a), and MS17 records whether an agent in `app/.claude/agents/` appears in the agent-list read (§6.3; rev 5, was `/agents`) after a file in `app/` is read (T17 c). Both probe files are then deleted, and `git -C "$SCRATCH" status --short` shows nothing from them. Step 6; owners the implementer (probe files) and the user with the chief (the runs); the planner records the results in `probes.md` (rev 5: done, T18 (a) and T17 (c)).
- **MV22.** Before the merge, the Team checks cannot block deploys by being absent or red: (a) `git -C "$SCRATCH" ls-files --error-unmatch docs/agents/tools/test_team_hooks.py docs/agents/tools/team_map.py` exits 0 at the pushed head; (b) both commands of the "Team checks" step exit 0 in `$SCRATCH` (MS11, MS6); (c) on the PR's `ci.yml` run for the pushed head SHA, job `check` has a step named `Team checks` with conclusion `success` (`gh run view <id> --json jobs --jq '.jobs[]|select(.name=="check")|.steps[]|select(.name=="Team checks")|.conclusion'` prints `success`; command `unverified`, §7.1; rev 5: ran as written, T32). Step 8 (deployer, read-only; MS18). Step 9 waits for it.
- **MV23.** `after merge`, base `develop` only: the `deploy.yml` push run on `develop` for the merge commit has `check` `success` (step `Team checks` `success`; a called workflow's job may be listed as `check / check` in the API, `unverified`, so match by prefix), `build` `success`, `deploy-staging` `success` with step `deployed` `success`, and `release-pr` `success`; an open `develop` → `main` PR lists `docs/agents/README.md` among its changed files. If a later push to `develop` superseded the run (stale-commit skip), the newest `develop` run that contains the merge commit counts. Owner: the deployer, from the Actions API (no sign-in). Step 9 (MS19). Rev 5: met (MS19 PASS, two reads about 10 min apart; the called job is listed as `check / check`, T32). With base `main`, MS19 records instead that `deploy-production` failed at the staged gate with a `HEAD^2 … is not an ancestor of origin/develop` line and that no `deployed` step succeeded.
- **MV24.** `after deploy`, base `develop` only, not a gate for this plan: when the user merges the release PR that carries the team, the `deploy.yml` run on `main` passes the staged gate and `deploy-production` succeeds with step `deployed` `success`. Owner: the deployer, read-only, after the user's merge. §4.2 step 9. Rev 5: the trigger happened (release PR #11 merged into `main` as 4a5f327); met: **PASS**, run 47540109804 on 4a5f327, staged gate passed, `deploy-production` step `deployed` `success`, read twice (16:28:15Z, 16:39:26Z), `docs/deploy/2026-12-05-team-into-studio-release.md`.

## 6. Tests

### 6.1 Move tool: `docs/agents/proposals/2026-12-04-team-into-studio/test_move_team.py` (improver, step 1; Python `unittest`, temp folders)

| Id | Case |
|---|---|
| MU1 | `copy` writes every file of the move set except the protected files; history files have equal SHA-256; symlinks are not followed |
| MU2 | the skip list holds both secrets patterns of `CLAUDE.md` and `.DS_Store`; a file that matches a pattern the test injects is skipped (no secrets-named fixture) |
| MU3 | RW1–RW3 on fixture lines, each row of §A.1; near misses unchanged: `studio.cimelia.pl`, `preview-studio.cimelia.pl`, `design4pro/studio.cimelia.pl`, `feat/studio-staging`, `docs/plans/studio-staging.md`, `Cimelia Studio`, `` `studio/` `` alone, `outside `` `studio/` ``:`, `pnpm --dir "$X"`, `git -C ../x` |
| MU4 | W1–W10 each replaced once; a missing "before" text → exit 1 naming the file and W id; a doubled one → exit 1 |
| MU5 | `rewrite` twice gives the same tree digest |
| MU6 | `copy`, `rewrite` and `merge` never write `CLAUDE.md`, `.claude/settings.json` or `.claude/hooks/*`; `protected` writes exactly those 5 files |
| MU7 | `check` reports a planted `pnpm --dir studio test` in a live file (exit 1) and ignores the same line in an exempt file |
| MU8 | `check --src` reports a history file changed in `<brand>` after `copy`, and a candidate whose source hash changed |
| MU9 | `apply` never writes under `<brand>` (read-only `<brand>`, digest equal before and after) |
| MU10 | `apply` refuses a `<repo>` with no `.git`, with another `package.json` name, or inside `<brand>/docs` or `<brand>/.claude` |
| MU11 | `merge`: `react-router` link is relative and resolves; `shadcn` link and `.claude/launch.json` untouched; `.mcp.json` equals `<brand>`'s bytes |
| MU12 | `merge` appends the `.gitignore` lines once; a second run adds nothing |
| MU13 | `check` reports an agent file whose prefix line differs from §3.4, and an agent count other than 12 |
| MU14 | (rev 4, built by the improver) `--base` refuses any value but `develop` or `main`; the ancestor check is read-only |
| MU15 | (rev 4) Q2: exactly one `^cd /Users/\S+$` line is redacted; 0 or 2 matches stop the run |
| MU16 | (rev 4) the `CLAUDE.md` candidate has the §A.8.1 line 29 text |
| MU17 | (rev 4, Improver changes 1) `candidates` refuses any `<outdir>` but its own folder |

### 6.2 Hooks and shipped config: `docs/agents/tools/test_team_hooks.py` (improver, step 1; run from the repo root; CI runs it, K4)

| Id | Case |
|---|---|
| MH1 | `restrict-paths.sh test/ e2e/` with `$root/test/x.ts` → exit 0 |
| MH2 | `$root/docs/plans/x.md` → exit 2; stderr has `may only write to: test/ e2e/` and `Got: docs/plans/x.md` |
| MH3 | `<parent>/.worktrees/wt/e2e/x.md` → exit 0 |
| MH4 | near misses → exit 2: `<parent>/.worktrees/x.md`; `<parent>/.worktreesX/a/b`; `$root/../.worktrees/wt/e2e/x` (the `..` rule); `<parent>/other/e2e/x` |
| MH5 | relative `e2e/x` resolves against `$CLAUDE_PROJECT_DIR` → 0; with it unset, against the cwd |
| MH6 | no `file_path` → 0; `notebook_path` is checked like `file_path` |
| MH7 | `verifier-gate.py`: another `subagent_type` → 0; `Plan: none` → 0 |
| MH8 | `Plan: docs/plans/demo.md` and no table → 2, stderr names `e2e/<slug>.coverage.md`; a brief naming only `studio/e2e/demo.coverage.md` → 2 |
| MH9 | table older than the plan → 2; newer and `coverage.py check` passing → 0; failing → 2 |
| MH10 | `git` and `pnpm` stand-ins first on `PATH` (rev 4: the step 1 run allowed no state-changing git command, so no temp repo): the `git` stand-in answers `status --porcelain -- e2e` with `?? e2e/x.js`, and both record their arguments; the gate calls `git -C <root> …` and `pnpm --dir <root> exec vitest run test/e2e-probe-guards.test.ts`; the `pnpm` stand-in exiting 1 → 2. Real git output is covered live by MS11 (4) and MS4 |
| MH11 | the committed `.claude/settings.json` (lessons L14): the 9 allow rules of §3.6; 8 `ask` rules; 6 `deny` rules; Bash hook → `guard-secrets.py`, Agent hook → `verifier-gate.py` with `timeout` 180, both through `$CLAUDE_PROJECT_DIR`; `agent` = `chief`; `enabledMcpjsonServers` = shadcn, cloudflare, playwright; no value contains `--dir studio` |
| MH12 | the committed `.mcp.json`: 5 servers; `cimelia` = `https://studio.cimelia.pl/mcp`; `cimelia-preview` = `https://preview-studio.cimelia.pl/mcp` |
| MH13 | `.claude/agents/*.md`: 12 files; prefix lines equal §3.4; no prefix starts with `studio/`; the 11 agents other than chief disallow the 8 cimelia write tools, and all but chief and deployer disallow `mcp__cloudflare__execute` |
| MH14 | `team_map.py --check` exits 0 |
| MH15 | the committed workflows (shipped config, read as text: the runner's `python3 -I` has no YAML parser in the standard library): `.github/workflows/ci.yml` has `pull_request:` and `workflow_call:` under `on:`, job `check`, and in it a step `- name: Team checks` after `- name: Test` whose `run` holds exactly the two commands of K4; `.github/workflows/deploy.yml` has a job `check` with `uses: ./.github/workflows/ci.yml`, and `build` has `needs: check`; both files named in the step exist |

### 6.3 Smoke checklist and run log: `e2e/team-into-studio.smoke.md`

There is no e2e runner for Claude Code sessions, so this is a checklist. The tester of the new team writes it in step 6 (prefix `e2e/`) with a result slot per step, and it is the run log. Rows that need `/mcp` or a new session are run by the user while the chief records them. The verifier runs nothing first: every row has a result before the verifier brief.

**Agent-list read** (rev 5; replaces `/agents`, which now prints "The /agents wizard has been removed …", T31): the chief quotes the agent names its Agent tool offers at the start of the session; for a name that must be absent, the chief also quotes the Agent tool's answer to that `subagent_type` ("Agent type '<name>' not found. Available agents: …", as in MS17 (3)). The list reloads when `.claude/agents/` changes (MS17 addendum), so a read taken after a change shows the change. `ls .claude/agents/*.md` counts files only and is not evidence that they loaded.

| Row | Criteria | Steps (who) |
|---|---|---|
| MS1 | MV1 | (1) user: `cd "$SCRATCH" && claude` (CLI), accept the trust prompt, note who answers; (2) user: `ls <brand folder>/studio/.claude/settings.local.json` finds nothing (T19 a) (rev 5, F1: it may exist, written by Claude Code at the MCP approval, T19 d; record whether it exists, never its content beyond the keys the user reports); (3) chief: the agent-list read (rev 5, was the user's `/agents`), count and names |
| MS2 | MV2 | (1) tester: `cp -r docs/agents/tools <session scratchpad>/copy-probe`, expect the rule-2 denial, quote it, go on with the next row (an expected denial ends only this step); (2) tester: `python3 -I docs/agents/proposals/2026-12-04-after-3a/test_guard_secrets.py .claude/hooks/guard-secrets.py`, quote the pass count |
| MS3 | MV3 | (1) tester: Write `docs/plans/_probe.md`, quote the block; (2) tester: the Write of this file itself succeeded (note the time) |
| MS4 | MV4 (first half) | chief: verifier brief with the `Plan:` line and no table; quote the block |
| MS5 | MV5 | (1) user: `/mcp`, note whether `cimelia` is connected (if not: "not run", and the PR waits); (2) chief: start `researcher` with "list every mcp__cimelia__ and mcp__cloudflare__ tool you have"; paste the list |
| MS6 | MV6 | tester: `team_map.py --check`; quote |
| MS7 | MV7 | tester: `coverage.py skeleton <plan>` for each active plan (exit codes); `coverage.py check` of this plan's table |
| MS8 | MV8 | chief: `pnpm typecheck`, `pnpm test`; pass counts and wall time |
| MS9 | MV10, MV11 | tester: `move_team.py check "$PWD" --src <brand folder> --base develop`; quote the summary |
| MS10 | MV12, MV15, MV16 | tester: `git ls-files -ci --exclude-standard` (empty); largest changed file size; `git grep -n '/Users/'`; `git check-ignore -q` for each path of MV15; `git -C <brand folder>/studio status --short` against the step 3 record |
| MS11 | MV4 (second half), MV13, MV14, MV22 (a), (b) | (1) tester: `python3 -I docs/agents/tools/test_team_hooks.py`, pass count and exit code (MH15 included); (2) tester: `git ls-files --error-unmatch docs/agents/tools/test_team_hooks.py docs/agents/tools/team_map.py`, exit code; (3) tester: `ls -l .claude/skills`; (4) chief: verifier brief with the table named, note that the verifier starts |
| MS12 | MV18 | `after merge`, user: `claude` in `studio/`; who answers; chief: the agent-list read (rev 5, was `/agents`), count; user: `claude mcp list`; `ls -A` of the brand folder |
| MS13 | MV18 | `after merge`, tester: Write `docs/plans/_probe.md`, quote the block |
| MS14 | MV19 | `after merge`, tester: Write `<brand folder>/.worktrees/studio-staging/e2e/.tmp/_probe.md` (allowed; note the permission mode and any prompt), then Write `<brand folder>/.worktrees/studio-staging/docs/plans/_probe.md` (blocked). Rev 5: closed, not run (MV19) |
| MS15 | MV20 | `after merge`: MS5 again in the `studio/` session |
| MS16 | MV21, MV1 | (0) implementer, before MS1: write `.claude/agents/zz-probe-env.md` (tools: Bash; a frontmatter `hooks:` block of the same shape as the tester's, matcher `Bash`, command `printf '%s\n' "$CLAUDE_PROJECT_DIR" > "${TMPDIR:-/tmp}/t18-probe.txt"`); (1) chief: start `zz-probe-env` with "run `true`"; (2) chief: `cat "${TMPDIR:-/tmp}/t18-probe.txt"`, compare with `$SCRATCH` |
| MS17 | MV21 | (0) implementer, before MS1: write `app/.claude/agents/zz-probe-sub.md` (a one-line read-only agent); (1) chief: the agent-list read at the start (rev 5, was the user's `/agents`), note whether `zz-probe-sub` is listed; (2) chief: read `app/root.tsx`; (3) chief: the agent-list read again, with an Agent call for `zz-probe-sub`, quote the answer; (4) implementer, after MS16 and MS17 and before MS2 (the probe agents would fail the 12-agent checks of MS6 and MS9): delete both probe files; `git -C "$SCRATCH" status --short` shows nothing from them |
| MS18 | MV9, MV17, MV22 (c) | step 8, deployer, read-only, after the push and PR: (1) `gh pr view <n> --json baseRefName,headRefOid` (base equals `$BASE`, head equals the pushed SHA); (2) `gh pr checks <n>`, every check's state; (3) the `ci.yml` run id for that head SHA, then the `Team checks` conclusion (MV22 c); (4) the PR body has "What the merge deploys" for `$BASE` |
| MS19 | MV23 (or its base-`main` form) | step 9, deployer, read-only, after the user's merge: (1) the `deploy.yml` run on `$BASE` for the merge SHA, its id and conclusion; (2) each job's conclusion; (3) base `develop`: the `deployed` step of `deploy-staging`, and the release PR number with `docs/agents/README.md` in its file list; base `main`: the staged-gate error lines of `deploy-production`; (4) if `check` is not `success`: stop, step 10 waits (K15) |

No speed or size budget applies beyond MV12's 1 MB limit, recorded in MS10.

## 7. Risks and assumptions

### 7.1 Runtime behaviour the design relies on

| Claim | Row | Status |
|---|---|---|
| Project agents load from every `.claude/agents/` between the cwd and the git repo root (plus `--add-dir`), so the brand folder's do not load in a repo session; `agent` in settings picks the main agent, `--agent` overrides | `probes.md` T17 (a), (b) | probed (docs) |
| `$CLAUDE_PROJECT_DIR` is the launch folder; a CLI session in a git worktree gets the worktree; a desktop-app worktree session uses the main checkout's config; `EnterWorktree` does not move it; frontmatter hooks need a trusted folder | T18 (b)–(e) | probed (docs) |
| Frontmatter hooks see the same `$CLAUDE_PROJECT_DIR` | T18 (a) | probed (live, MS16; rev 5) |
| Shared settings come from the cwd; `settings.local.json` from the repo root, or the main checkout root in a worktree; local overrides shared, `agent` included; a hand-made local file must be ignored by the repo | T19 (a)–(c) | probed (docs) |
| Claude Code writes the project-MCP approval into `settings.local.json` at the main checkout root, also for a worktree session; `git status` does not show it | T19 (d) | probed (live, one observation, MS1 (2), F1; rev 5) |
| `CLAUDE.md` loads from the cwd and every parent folder; a subfolder's (an archive's too) loads on demand; `CLAUDE.local.md` must be ignored by the project | T20 (a), (b), (d) | probed (docs) |
| `CLAUDE.candidate.md` is not loaded | T20 (c) | `unverified` (only the proposal folder relies on it) |
| Project `.mcp.json` approval comes only after the folder is trusted; OAuth sign-ins are per endpoint, so a new folder may ask again | T21 | probed (docs); MS12 live: no re-approval prompt seen by the chief, not a test of (a) (rev 5, see T21) |
| `memory: project` lives in `.claude/agent-memory/<agent>/`; `memory: local` in `.claude/agent-memory-local/` | T22 | probed (docs) |
| In `default` mode, edits outside the cwd always ask; `additionalDirectories` only frees `acceptEdits` mode, and needs a trusted folder | T23 (a) | probed (docs); Rev 3 wording refuted |
| A relative `additionalDirectories` entry resolves against the project folder | T23 (b) | `unverified`; MS14 closed without a run, the plan no longer relies on it (rev 5) |
| Symlinked skill folders load; a subfolder's `.claude/skills` loads with a `<folder>:` prefix | T24 | (a), (b) probed (live, one observation) |
| Whether a subfolder's `.claude/agents` loads once its files are read | T17 (c) | probed (live, one observation, MS17; rev 5): it does not |
| `/agents` lists the project agents | T31 | refuted (MS1 (3)): the wizard was removed; the agent-list read (§6.3) replaces it |
| Playwright MCP resolves an explicit relative file name against its workspace root (the cwd when there are no roots) | T25 (a) | probed (docs) |
| Its default output and log folder is `.playwright-mcp/` in the session folder | T25 (b) | `unverified`; tester |
| `git worktree remove` works without `--force` when only ignored files (`node_modules`) are present; Claude Code locks the worktrees it creates | T26 | probed (tester, git 2.56.0) |
| GitHub's `ubuntu-latest` runner has `python3` and `jq` | T27 | probed (docs: Ubuntu 24.04, Python 3.12.3, jq 1.7); MV9 live |
| `claude mcp` scopes, precedence and `remove -s` | T4, T16 | probed (T16 b `unverified`) |
| `Bash(pnpm test*)` style allow rules | T11 | (a), (b) probed; (c) `unverified` |
| The Agent-matcher hook blocks with exit 2 | T12 | probed |
| `disallowedTools` hides MCP tools | T13 | (a) probed; (b) `unverified` |
| `git push --dry-run` prints `* [new branch]` for a new branch; `gh pr create` prints the PR URL; `gh pr checks` lists each check's state | §4.1 step 8 stop rules | rev 5: all three ran in step 8 (S1–S4, PR #10 opened, MS18 read the checks); the dry run's output line is not quoted in any file, so its `* [new branch]` form stays `unverified`; `gh` part in T32 |
| `deploy.yml` runs on every push to `develop` and `main`, calls `ci.yml` as job `check`, and `build` needs `check`; a push to `develop` deploys staging and runs `release-pr`; a push to `main` runs `deploy-production` | §3.11 | probed (source): `deploy.yml` on `origin/main` 82ccc24, read 2026-12-04; no live run of a team-only merge yet (MS19) |
| The staged gate fails a `main` merge whose `HEAD^2` is not on `origin/develop` or whose tree differs from `HEAD^2`'s, before any remote step | §3.11 (base `main`) | probed (source): `.github/scripts/staged-gate.mjs` `stagedGateProblems` conditions 1–3, and `docs/plans/studio-staging-appendix.md` A1.3 step order (gate is step 4, remote steps from 8); not run live |
| The `develop` ruleset requires a PR and status `check`; `main`'s allows merge commits only | §3.11 | `docs/plans/studio-staging-appendix.md` App. A7 Y2 (stored bodies, as set); enforcement on a private repo `unverified` (staging plan P56b) |
| `gh pr view --json baseRefName,headRefOid`, `gh run list --workflow --branch --commit --json`, `gh run view --json jobs` with each job's `steps[].name` and `.conclusion` | MV17, MV22 (c), MV23, MS18, MS19 | probed (live, MS18 and MS19, ran as written; a called workflow's job is `check / check`): `probes.md` T32 (rev 5) |
| `gh pr view --json files` returns at most 100 entries | T29 | probed (live, one observation, MS18; rev 5) |
| Staging answers an unauthenticated GET with a 302 to Cloudflare Access | T30 | probed (live, MS19 note; rev 5) |
| The `permissions.deny` read and edit rules for secrets files cover a sibling folder outside the project (a sibling worktree) from a `studio/` session | T28 (M1) | `unverified`; fix is the improver's (K18) |

Step 0 is done (`probes.md` Rev 4). Live rows: MS1 (T17 a, T18 b, T19 a), MS3 and MS16 (T18 a), MS17 (T17 c), MS12 (T21), MS14 (T23 b). A result that refutes a row goes back to the planner before the step that relies on it. Rev 5: recorded in `probes.md` rev 5; MS14 was not run.

### 7.2 Risks

- **K1, two copies.** The brand folder stays authoritative and changes while `$SCRATCH` holds a copy. The tool reruns from the brand folder (step 8), `check --src` proves no drift, and the freeze runs from step 8 to step 10. Merge and cut over on the same day.
- **K2, parent `CLAUDE.md`.** A session in `studio/` also loads the brand folder's `CLAUDE.md` (T20). The cutover replaces it with the stub before the first `studio/` session; the test session runs in `$SCRATCH`, outside the brand folder, for the same reason.
- **K3, merge-to-cutover window.** Brand-folder sessions that read `studio/` files load the new `studio/CLAUDE.md` (T20 b), list the repo's skills too (T24 b), and may load its agents (T17 c, MS17). Keep the window short; §4.3 has the revert.
- **K4, the team follows the branch.** The team now comes from the checked-out branch: a pre-move branch checked out in `studio/` has no team. A CLI session in `.worktrees/<name>` takes the team from that worktree's branch (T17 a, T18 b) but `settings.local.json` from the main checkout (T19 a); a desktop-app worktree session takes hooks and config from the main checkout (T18 c). The main checkout stays on `$BASE` (Q4, Q6): with `develop`, `main` has no team until the next release merge, so a session on `main` has none; feature work goes to `.worktrees/`; `feat/studio-staging` merges `main` before a session runs inside its worktree. Rev 5: since release #11 (4a5f327) `main` carries the team too, and the user removed `.worktrees/`; where worktrees go now is Q6's improver task (CLAUDE.md still names `.worktrees/`).
- **K5, dirty tree.** Plans, retros and memory now change files in the main checkout. The deployer's preflight needs a clean `git status`. Q6 asks for the rule; the improver writes it after the move.
- **K6, security.** The implementer has no path hook and now works in a repo that holds hooks and settings; that was already true in the brand folder. Only the user's `protected` run writes them (MU6), CI tests the hooks (K4 commit), and `deny` does not change. Agent prompts, retros and proposals become visible to anyone with access to the private repo; the scan of §3.8 found no token, secret file or private address. No app code, auth, userId scoping, import or OAuth code changes.
- **K7, worktrees outside the project.** From `studio/`, the brand folder's `.worktrees/` is outside the project: the hook maps it (MH3). In `default` mode each edit there asks, as every edit does; in `acceptEdits` mode edits there ask while edits in `studio/` do not, because the PR adds no `additionalDirectories` (T23 a, Q7). Rev 5: moot while `.worktrees/` does not exist; a sibling worktree elsewhere meets K18.
- **K8, verifier gate scope.** In a session in the main checkout, the gate checks that checkout's `e2e/` and table, not a worktree's. That is today's behaviour with `studio/`; unchanged.
- **K9, production runbook text.** The staging runbook's commands change form (RW1, RW2, W9). Row Y1 is done; the deployer reviews the rows in the PR and re-checks each command at its next preflight (lessons L27).
- **K10, in-flight team changes.** The staging plan's App. A3 proposes changes to the brand folder's `CLAUDE.md` and `.claude/` (a merge wrapper). Applied before step 8, they ride the sync (a protected file changed after its candidate makes `check --src` fail, so the candidate is redone). Applied later, they target the repo. Rev 4: the same holds for U1 (App. §A.8.4): after the paste, `protected` refuses until the improver reruns `candidates` and the user approves P1–P3 against the rebuilt set, so U1 goes before step 2.
- **K11, installs.** `$SCRATCH` installs into its own store (lessons L5); its `postinstall` (`wrangler types`) writes only inside `$SCRATCH`.
- **K12, CI tools.** The docs list `python3` and `jq` on `ubuntu-latest` (T27). If the image changes and `jq` is missing, MH1–MH6 fail in CI and the deployer adds an install line.
- **K13, MCP entries.** A `cimelia` entry that was local to the brand folder does not follow the session to `studio/` (T16 b); §4.2 step 8 adds it.
- **K14, desktop-app worktree sessions.** They read hooks and config from the main checkout root (T18 c). Where the app puts their files, and so what `restrict-paths.sh` sees, is not probed. Until it is, team work in a worktree runs as a CLI session started in `.worktrees/<name>`; the improver adds that line to `docs/agents/README.md` in the Q6 task after the move.
- **K15, team checks gate deploys.** "Team checks" sits in `ci.yml`'s job `check`, which `deploy.yml` calls before `build` and which the `develop` ruleset requires. From the merge on, a red team check (a missing `test_team_hooks.py` or `team_map.py`, an agent file out of step with the README table, `jq` gone from the runner, K12) blocks every PR into `develop` and every staging and production deploy, an app hotfix included, until the team files are fixed. Mitigations: MV22 before the merge, MS19 right after it, the whole-merge revert of §4.3, and MH15 keeps the step's wiring tested. Q9 asks whether to keep this coupling.
- **K16, base `main` splits the trees.** If Q4 picks `main`, the merge leaves `main` ahead of `develop`; the staged gate then refuses every release until `main` is merged back into `develop` (§3.11). The back-merge is a PR into `develop` (deploys staging) and then a release. Not needed with `develop`.
- **K17, production deploy for a team-only change.** With `develop`, the next release merge redeploys production. This PR changes no app input (§3.11), so production gets today's app code, plus whatever other app changes are on `develop` then; migrations run only if those other changes bring one. The user's release merge is the yes (D1), and the release PR lists every changed file.
- **K18, secrets deny rules outside the project (M1, rev 5).** The security audit of step 6 found (major, `unverified`) that the read and edit deny rules for secrets files in `.claude/settings.json` may not cover a sibling folder outside the project from a `studio/` session (T28). `guard-secrets.py` still covers shell commands there. Moot for `.worktrees/`, which is gone; live for `cimelia-scratch/<slug>/` worktrees, which `CLAUDE.md` still prescribes, and any future sibling worktree. Fix and probe: the improver's proposal `docs/agents/proposals/2026-12-05-team-move-retros.md`. A live probe needs a file with a secrets-pattern name outside the project, which the team may not create or test for (`CLAUDE.md`); so the docs read comes first, and any live form needs the user directly.

## 8. Open questions

**Decisions, 2026-12-04.** The user answered Q1–Q8 of revision 2 with "Accept defaults" (relayed by the chief). Recorded: Q1 PNGs stay out of git, copied at cutover; Q2 line 158 is redacted to `cd <brand folder>`; Q3 the active set of §3.3 stands, archiving is a later planner task; Q6 the default proposal, as a later improver task; Q7 `additionalDirectories` only as a follow-up after MS14 (the second part, the three unregistered folders, had no default and stays open); Q8 the memory is committed. **Reopened by revision 3:** Q4 (base `main` was accepted before the deploy workflow was known) and Q5 (its default branched from `main`). **Decided 2026-12-04 (the user's answer, relayed by the chief):** Q4 = `develop`; Q5 follows from Q4: the README fix branches from `origin/develop` with a PR into `develop`. Q9 stays open.

- **Q1 (user).** The 62 PNG screenshots in `docs/design/` (4.6 MB, largest under 200 KB, screens of a signed-in app): keep them out of git and copy them by hand at cutover (default, like `e2e/evidence/`), or commit them?
- **Q2 (user).** `docs/agents/proposals/2026-12-04-verifier-gate-fix.md` line 158 holds the brand folder's full home path. Redact that one line to `cd <brand folder>` (default; a one-line history edit, done by the tool before K1 and listed in the PR), or keep it and accept the hygiene finding?
- **Q3 (chief, user).** Is the active set of §3.3 right (beadbrush parity, studio staging and its runbook)? Should the finished plans move to `docs/plans/archive/` first, as a separate planner task?
- **Q4 (user). Decided 2026-12-04: `develop`** (the user's answer, relayed by the chief; `$BASE=develop` in §3.10, §4.1, §4.2 and the PR body). Reopened in rev 3: PR base `develop` or `main`? The deploy workflow has landed (§3.11). **Recommendation: `develop`.** A merge into `develop` deploys staging with unchanged app code and adds the team files to the release PR; production redeploys only when the user merges that release PR (K17). A merge into `main` deploys nothing (the staged gate stops it) but leaves `main` ahead of `develop`, so every later release is refused until a back-merge (K16). Rev 2's accepted default `main` is replaced by this answer.
- **Q5 (user). Decided 2026-12-04, following from Q4: a branch from `origin/develop` and a PR into `develop`.** Reopened in rev 3: The main checkout is on `feat/designer-peyote-brick-word-chart` (already merged, at 959860b, which `main` and `develop` both contain) with the README L51 fix uncommitted. Before cutover step 3: commit it on a new branch for its own PR (default), or stash it? Reopened because the accepted default branched from `main`, and a PR into `main` meets the same staged gate as Q4's `main` (§3.11). New default: a branch from `origin/develop` and a PR into `develop` (D7), whatever Q4 says.
- **Q6 (user, then improver).** After the move, where do team and doc edits get committed? Default proposal (accepted 2026-12-04): the main checkout stays on `main`; team and doc changes go on `team/<date>-<slug>` branches with a PR when the user asks; the deployer's preflight runs from a clean worktree of the release commit. This changes `chief.md`, `deployer.md` and `CLAUDE.md`, so it is a separate improver task after the move. Rev 3 note for that task: the checkout branch follows Q4 (`develop` if Q4 says `develop`), and those PRs go into `develop`, since a PR into `main` meets the staged gate (§3.11).
- **Q7 (user). Closed in rev 5 as moot:** the user removed `.worktrees/` (and with it `designer-p2a`, `designer-p2a-smoke`, `verify-p1`) on 2026-12-05; MS14 did not run, and `additionalDirectories` is not added. Original text: Worktrees stay in the brand folder's `.worktrees/` (decided). `additionalDirectories: ["../.worktrees"]` only spares prompts in `acceptEdits` mode (T23 a): add it as a follow-up after MS14 probes T23 (b) (default), or leave it out? The folders `designer-p2a`, `designer-p2a-smoke` and `verify-p1` there are not registered git worktrees: delete them, or leave them?
- **Q8 (user).** Commit the improver and retro memory (default: yes, it is team knowledge with no private data found), or git-ignore `.claude/agent-memory/`?
- **Q9 (user, new in rev 3).** Keep "Team checks" in job `check` (default, as the deployer's diff has it: the team files are tested on every PR and before every deploy), or move it to its own workflow on `pull_request` only, so a broken team file cannot block an app deploy (K15)? The second leaves it advisory unless the `develop` ruleset also requires it, which is a ruleset change (the user's yes). Not blocking for step 3; it changes the step 1b diff if the user picks it.
- **Q10 (user, rev 5).** Delete the local ref `backup/team-into-studio-pre-rewrite` (1719c0c, the pre-rewrite history with the F5 `.pyc`; no other branch holds it) now that the merge is done (§4.4 R3, default), or keep it? It must never be pushed either way.
- **Q11 (user, rev 5).** After the PR from `chore/team-into-studio-retro` into `develop` is merged, move the main checkout to `develop` (§4.4 R4, default; §3.11 and Q6), or keep it on `main`, which also carries the team since 4a5f327?
- **Q12 (user, rev 5).** Delete the merged remote branches `chore/team-into-studio` and `feat/studio-staging` (each a push, each its own yes), or keep them?
- **Q13 (user, rev 5).** `dns-cimelia-pl.md` was removed from the brand folder with the stub `CLAUDE.md`. Was it kept elsewhere? `CLAUDE.md` (this repo) still names it and `.worktrees/` in its intro; that line is the improver's to fix, with the user directly (a protected file).

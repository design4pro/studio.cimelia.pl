# Move the agent team and docs into the repo

## Summary

Cimelia's agent team (12 agents, hooks, settings, MCP servers, agent memory, plans, retros, deploy records) lives today in the brand folder, next to this repo. This PR moves it into the repo, so that a session opened in `studio/` has the whole team. It changes no app code, migration, secret or Cloudflare setting. It adds one CI step (K4, see "What the merge deploys").

Plan: `docs/plans/move-team-into-studio.md` (rev 4). Base: `develop`.

## File map

| Source (brand folder) | Destination (repo) | How |
|---|---|---|
| `.claude/agents/*.md` (12) | `.claude/agents/` | copy, then rewrite `studio/` paths |
| `.claude/hooks/` (secrets guard, path restriction, verifier gate) | `.claude/hooks/` | protected: guard byte for byte, the other two from reviewed candidates |
| `.claude/settings.json` | `.claude/settings.json` (the repo had none) | protected |
| `.claude/launch.json` | not moved | the repo's own file stays |
| `.claude/skills/react-router`, `shadcn` | not moved | the missing repo link is added |
| `.claude/agent-memory/improver/`, `retro/` | `.claude/agent-memory/` | copy, as is |
| `.mcp.json` (5 servers) | `.mcp.json` (was `shadcn` only) | merge |
| `CLAUDE.md` + `studio/CLAUDE.md` | `CLAUDE.md` | one merged file |
| `docs/**` | `docs/**` | copy; live files then rewrite |
| `docs/design/**/*.png` (62 files, 4.6 MB) | `docs/design/`, git-ignored | not in git; the user copies them at cutover |
| `dns-cimelia-pl.md`, `.worktrees/`, `.playwright-mcp/` | stay in the brand folder | not moved |
| new: `docs/agents/tools/test_team_hooks.py` | `docs/agents/tools/` | tests for the hooks and the CI wiring |

The repo's own `DESIGN.md`, `.impeccable/`, `.agents/`, the repo's existing `e2e/` files, `README.md`, `deploy.yml`, `.github/actions/` and `.github/scripts/` do not change. `ci.yml` changes by one step (K4).

## Commits

| | SHA | Message |
|---|---|---|
| K1 | `276d744` | Move the agent team and docs into the repo |
| K2 | `73d810b` | Rewrite studio/ paths in live team files |
| K3 | `7135130` | Add team settings, hooks, CLAUDE.md, MCP servers and ignores |
| K4 | `74e9c42` | CI: run the team checks |
| K5 | `83485fa` | Record the move's smoke run and coverage table |

K6 ("Sync team docs from the brand folder") is expected: it carries the refreshed `sources.sha256` (F4 below) and the step 6 retro written after K1. Step 8 adds it after the drift check. The SHAs above may change if the branch is rewritten before the push; the PR's commit list is the authority.

## Step 6 results (smoke run)

Full log: `e2e/team-into-studio.smoke.md`. Coverage table: `e2e/team-into-studio.coverage.md`. The run was a CLI session in a worktree of this branch. Run B passed. Run A failed on loop 1 (home paths in the run log, fixed before K5) and passed on loop 2; the loop 2 result is recorded in the step 6 retro, `docs/retro/2026-12-05-team-into-studio-step6.md`, which K6 carries.

| Row | Checks | Result |
|---|---|---|
| MS1 | CLI session starts, trust prompt, chief answers, agent list | PASS; part (2) fails the row's wording, explained (F1); part (3) passes on substitute evidence (F2) |
| MS2 | secrets guard blocks a copy of the tools folder | PASS |
| MS3 | path restriction blocks a write outside the agent's prefixes | PASS |
| MS4 | verifier gate blocks a brief without the plan table | PASS |
| MS5 | with both MCP servers connected, a specialist agent sees only the 6 read tools of `cimelia` and no `mcp__cloudflare__execute` (F3 is under follow-ups) | PASS |
| MS6 | `team_map.py --check` | PASS |
| MS7 | `coverage.py skeleton` on existing plans | PASS |
| MS8 | `pnpm typecheck`, `pnpm test` (57 files, 2486 passed, 1 skipped) | PASS |
| MS9 | file-map and drift check | MV10 part PASS; MV11 part FAIL (F4), cleared at step 8: `check --src` must print 0 findings after K6, before the push |
| MS10 | tracked files, ignores, no real paths | PASS after the F5 fix (a committed `.pyc` was dropped by rewriting K1-K4 before any push) |
| MS11 | `test_team_hooks.py` (15 tests) and the remaining checks | PASS |
| MS12-MS15 | first `studio/` session after cutover: agent list, tester, staging worktree write, MCP | later: step 10, after the merge |
| MS16 | agents load from the worktree root; project dir is the worktree | PASS |
| MS17 | a subfolder's `.claude/agents` does not load | PASS |
| MS18 | CI and PR checks read after the push | later: step 8 |
| MS19 | `deploy.yml` run of the merge commit | later: step 9 |

Notes, not blockers: F1 (a local, git-ignored personal-settings file in the main checkout, which Claude Code wrote with the project-MCP approval at session start; it holds only that approval) and F2 (`/agents` was removed from Claude Code; the agent list is checked another way). Source: the user decided on 2026-12-05, in chat with the chief, to finish the move first and handle F1 as a note at cutover; the wording of MV16 and plan §3.8/§3.9 are corrected in plan revision 5 after cutover.

## Merge rule

**Merge only after MS1-MS11 PASS and CI is green.** MS1-MS11 are recorded above. CI means the `check` job on this PR, including the new "Team checks" step (MS18).

MS1 (2) is an explained note (F1). MS9's `sources.sha256` part is settled in step 8, where the drift check is rerun after K6 and must print 0 findings before the push.

## Cutover and rollback

- Cutover runbook (after the merge, by the user): `docs/plans/move-team-into-studio.md` §4.2 (cutover runbook)
- Rollback: `docs/plans/move-team-into-studio.md` §4.3 (rollback)

## What the merge deploys

Merging deploys staging (https://preview-studio.cimelia.pl) with unchanged app code and adds these files to the release PR; production changes only when you merge that release PR, which redeploys production (https://studio.cimelia.pl) with whatever is on `develop` then.

Details: the PR changes no file the app build reads (`app/`, `public/`, `wrangler.jsonc`, `migrations/`, `package.json`). The merge runs `deploy.yml` on `develop`: `check`, `build`, `deploy-staging` (no migration), then `release-pr` opens or updates the `develop` to `main` PR, which lists the 146 files of this PR (and K6's files if added). The user's merge of that release PR is the production yes.

From this merge on, the `check` job runs the team checks, so a red team check blocks every deploy.

## Known follow-ups after cutover

Done in `studio/` after the move, together with plan revision 5 and the retro lessons. None blocks this PR.

- **M1 (major, unverified):** the read and edit deny rules for secrets files in `settings.json` may not cover the sibling `.worktrees/` folder from a session started in `studio/`. The secrets guard on shell commands still applies there.
- **`restrict-paths.sh`:** paths with `//` or `/./` segments, fail-open on errors, and a file prefix that also matches longer names.
- **Secrets guard coverage:** no CI test for the guard; `.gitignore` covers only the plain env file name, not its variants; the MCP server packages are unpinned (`@latest`).
- **F3 (existed before the move):** the `cimelia-preview` write tools are not hidden from the specialist agents.
- **F6:** no red run (mutation record) of the new team-check tests.
- **F5 remainder:** the `move_team.py` skip list lacks `__pycache__`.
- **F4:** the brand folder's `CLAUDE.md` edit at 23:16 is the planned paste of `docs/plans/move-team-into-studio-rewrites.md` §A.8.4 (the "CI and deploys" line). §A.8.4 predicts the candidate comes out byte-identical and only `sources.sha256` changes; the repo's `CLAUDE.md` already has the merged form of that line (§A.8.1). No `CLAUDE.md` decision is open: K6 carries only the hash file (and the retro).
- **F1:** the main checkout's local personal-settings file (see the step 6 notes) is not caught by MV16's `git status` measure. Owner: planner, plan revision 5.

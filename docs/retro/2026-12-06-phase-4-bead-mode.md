# Retro: Phase 4 (Bead Mode), 2026-12-06

Scope: session `91e98545` (task "Start Phase 4", then "Start the build", under auto-accept), branch `feat/phase-4-bead-mode`, PR #38 into `develop`, code at `34ea027`. Sources: the session log, the reviewers' reports quoted in it, `.github/workflows/ci.yml`, `package.json`, `biome.json`, `playwright.config.ts`, `.gitignore`.

## What happened

Route 5 ran end to end: glossarist prep and record, three grilled one-way doors (data-delete rules, all recommended options taken), spec #26, tickets #27-#37, then parallel builders in worktrees merged `--no-ff` by the integrator. Close-out: translator, stylist, standards-reviewer, spec-reviewer, warden, one fix builder (193 tool uses, 22 min), translator and stylist again, a PR drafter. The spec review found a real violation (decision 33) that a builder test had locked in. The warden raised a CSRF gap; the user chose per-route `application/json`.

Agent runs (tokens, from the log notifications): grilling prep 130k/137k/139k; spec draft 150k then 166k (274 s); tickets draft 121k; ticket builders #29 130k, #27 178k, #28 176k, #31 218k (106 tool uses), #30 262k then 137k wire-up (139 tool uses, 21 min), #33 200k, #32 100k (132 tool uses), #36 102k (138), #34 100k (131), #35 160k, #37 95k (146); 17 integrator runs, 46k-160k each (the 160k one was the #30 merge); close-out as in the brief (fix builder 222k, stylist 117k + 247k, spec-reviewer 188k, standards 151k, warden 150k, translators 107k/95k/97k, drafter 103k). Builders cost 100k-260k and 20 min each; integrators cost 75k-95k for a few tool calls, so context size, not work, dominates their cost.

## Candidates, most severe first

### 1. Builder worktrees start on the wrong base (Automated checks / Navigation)
Evidence: log, builders reported a worktree on `e4da9dc` (a develop merge, same tree as `146cf11`), not the integration branch; they ran `git checkout -B <branch> feat/phase-4-bead-mode`. One could not use `feat/p4-30-bead-mode` (checked out elsewhere), so its auto-named branch `worktree-agent-a8d92a784b6cab085` was merged directly. `builder.md:18` and `implement-spec/SKILL.md:30` already say "confirm and reset", so the rule exists and relies on each builder remembering it.
Category: automated check.
Proposed change: matt's brief template for a builder carries the exact first command, and the builder returns its `git rev-parse HEAD` and `git merge-base HEAD feat/phase-4-bead-mode` before any edit. Text for `.claude/agents/builder.md` after line 18: "First command in implement-spec mode: `git checkout -B <your branch> <integration branch>`; if git says the branch is checked out elsewhere, stop and report it. Report `git rev-parse HEAD` as your first line."

### 2. A builder's lint claim was wrong (Automated checks)
Evidence: log, the #30 merge added 4 format errors and 8 warnings, fixed in `30b88db`; the builder had reported lint clean. Cause chain: item 3 and 4 below make `pnpm lint` unreliable, so a builder can read a truncated or rewritten result as clean.
Category: automated check. Proposed change: one repo script that prints the verdict as a single line, e.g. `"lint:count": "biome check . --reporter=summary"`, and the builder's done-report quotes that line verbatim. The integrator runs it again; its output, not the builder's summary, gates the merge.

### 3. Lint fails in the main checkout because of agent worktrees (Automated checks)
Evidence: log, "nested `biome.json` files sit in the agent worktrees under `.claude/worktrees/`"; `git status` at session start shows `?? .claude/worktrees/`; `.gitignore` has no entry for it, and `biome.json` has `vcs.useIgnoreFile: true`, so ignoring it in git would also hide it from Biome.
Category: automated check. Proposed change: add `/.claude/worktrees/` to `.gitignore`.

### 4. The rtk hook rewrites `pnpm lint` and hides errors (Tool economy)
Evidence: log, "eslint not found", or errors hidden; the workaround was `rtk bypass pnpm run lint`; agents still printed truncated output without an error count. CI runs `pnpm lint` unaffected (`ci.yml`), so this is local only.
Category: tool economy. Proposed change in `CLAUDE.md`, command table: "`pnpm lint` | Biome check; locally run `rtk bypass pnpm run lint` and quote the last lines (errors and warnings count; baseline 0 errors / 132 warnings)". The user-global `RTK.md` is outside the repo; the cleaner fix is an rtk exclusion for `pnpm lint`, which the user owns.

### 5. A spec decision was locked in by a builder's test (Coding standards / Automated checks)
Evidence: log, spec-reviewer finding 1: an empty Deduction (every line subtracts 0) was accepted, then blocked a real one until Undo (decision 33); the builder's test asserted the wrong behaviour. Fixed in `1274680`.
Category: judgement call, with a cheap structural aid. Proposed change in `.claude/agents/builder.md`: "Name each spec decision you implement in the test's title (`decision 33: ...`) and list decision numbers with no test in your report." A deterministic decision-to-test mapping check is not worth building yet: one occurrence, and the spec-reviewer caught it.

### 6. e2e port 5180 collides (Automated checks)
Evidence: log, parallel builders' runs collided, once with another project's dev server ("http://localhost:5180/login is already used"); `playwright.config.ts` hard-codes `PORT = 5180` with `--strictPort` and `reuseExistingServer: false`. The brief's workaround "wait and retry" serialises builders.
Category: automated check. Proposed change: `const PORT = Number(process.env.E2E_PORT ?? 5180)` and the state dir `e2e/.tmp/state-${PORT}`; matt gives each parallel builder its own `E2E_PORT` (5181+). This also removes item 8.

### 7. e2e cold-start flakes (Information access)
Evidence: log, `categories.spec.ts:54` failed three times on cold start and under load, with "Failed to fetch manifest patches" and "Failed to fetch dynamically imported module .../entry.client.tsx" in the dev-server log. Vite dev server optimising deps on first request. Not diagnosed.
Category: information access. Proposed change: hand it to `bug-hunter` (already queued); candidate fix to test first is a warm-up request in the `webServer` command before tests start, and `retries: 1` locally as in CI.

### 8. Stale `e2e/.tmp/state` breaks sign-up (Automated checks)
Evidence: log, "Failed to decrypt private key". The webServer command does `rm -rf e2e/.tmp/state`, so the stale state came from a run on another secret or from two runs sharing the directory; the per-port state dir in item 6 prevents the sharing.
Category: automated check. Proposed change: covered by item 6; add to the e2e troubleshooting note in `CLAUDE.md` only if it recurs.

### 9. Closing keywords do not fire for PRs into `develop` (Navigation)
Evidence: GitHub closes issues only for the default branch (`main`). Issues #26-#37 stay open until the release PR.
Category: navigation. Proposed change in `docs/agents/issue-tracker.md`: "A PR into `develop` does not close issues; after the release to `main`, `gh issue close` each issue the release PR lists." Offer the user a release-time step for the releaser agent.

### 10. Plan status lines go stale (Navigation)
Evidence: existing wiki page `plan-status-lines-go-stale.md`, 2026-12-06. Category: automated check. Proposed change: the slicer and builder update the plan's status line in the ticket's last commit; or drop status lines from `docs/plans/` and let git be the record.

### 11. `docs/deploy/auto-deploy.md` header says "draft, not active" (Navigation)
Evidence: `docs/deploy/auto-deploy.md:3`, while `deploy.yml` and `ci.yml` are live (CLAUDE.md describes them). Proposed change: the releaser rewrites the status line to "Active since PR #<n>, see `.github/workflows/deploy.yml`", or the line at `:614` the log queued.

## Not a finding

Integrator runs were cheap in calls but each cost 75k-95k tokens of context; no change proposed. Auto mode denied one Bash call because the rtk hook rewrote it after review; re-issuing as instructed worked.

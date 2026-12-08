# Retro: Phase 6a (palette tools), 2026-12-08

Scope: session `09ed9311`, spec #75, tickets #77-#83, branch `feat/phase-6a-palette-tools` (base `fcb96a6`, tip `3c23fe1`, not pushed when this was written). Sources: the session and subagent logs, the standards and spec reports in them, the diff, `package.json`, `.github/workflows/`, `.github/list-l.txt`, `.claude/`. Log line numbers are lines of the named run's `.jsonl`.

## What happened

A stylist built the menu shell first, then one builder per ticket in its own worktree (#78-#81 in parallel), one integrator resumed for every merge, translator, stylist pass, two reviewers, one fix builder. On `3c23fe1` the lead's run showed lint 0 errors and 132 warnings, typecheck exit 0 and 116 e2e tests passed (main log 1456). The reviews found nothing blocking. The integrator backed out two trial merges and both were fixed. No command in the logs named a secrets file. The diff touches no list L path.

Agent tokens (from Matt's brief): builders 135k-248k, stylist 223k and 219k, integrator 112k, translator 147k, reviewers 136k and 155k, fixer 197k.

## Candidates, most severe first

### 1. The list L rule still reaches no agent, and Phase 6b has a migration (safety, repeat)
Category: safety rule plus deterministic check. Phase 3b retro item 1, not applied.
Evidence: at `3c23fe1`, `CLAUDE.md` and `.claude/agents/matt.md` say merge into `develop` on green with no exception; `.github/list-l.txt` says the user merges, and names `.claude/scripts/merge-into-develop.sh`, which `git ls-files .claude/scripts` does not show. This session was safe because its brief named list L by hand. #86 adds a migration (`docs/wiki/2026-12-07-phase-6-planning.md`).
Proposed change, `CLAUDE.md`, develop-flow block, after "otherwise `gh pr merge` after the checks pass).": "Exception: when `gh pr diff --name-only` matches a glob in `.github/list-l.txt`, open the PR and leave the merge to the user, with no auto-merge."
Proposed change, `.claude/agents/matt.md`, end of Close-out step 6: "A PR that touches `.github/list-l.txt` paths is the user's to merge."
The wrapper script proposed in Phase 3b is the deterministic version.

### 2. The rtk hook reported "No issues found" while Biome had errors (tool economy, false green)
Category: user environment plus pointer.
Evidence: a rewritten `pnpm exec biome ...` returned `Lint: No issues found` beside `Found 1 error` or `Found 2 errors`, or with exit code 1: builder #77 (log 112), #79 (310), #82 (276, 287), stylist shell (491, 508), translator (85). In builder #77 `biome format --write` did not write; the same command under `rtk bypass` fixed the file (110, then 116). The hook also caused 44 "gave no verdict: a hook changed this call's input" refusals across 11 runs (fourth retro running; this retro hit it too).
Proposed change, `CLAUDE.md`, commands table, end of the `pnpm lint` row: "Any direct Biome call is `rtk bypass pnpm exec biome ...`; without it the output can read `No issues found` while errors remain. Errors only: `rtk bypass pnpm exec biome check . --diagnostic-level=error`."
The user's choice, outside the repo: turn the rewriting hook off for this project, which removes both problems.

### 3. A builder starts with about 81k tokens in context (context load)
Category: config and pointer.
Evidence: every builder's first request was 63k-64k; builder #77's second was 81k (its log 19, 36). Builder #77 made 25 tool calls and ended at 134k. `matt.md` says to start fresh after about 150k. The lead's first request was 101k. Visible parts for a builder, in characters: skill listing 30k (134 skills), MCP server instructions 28k, agent list 25k, deferred tool names 23k, instruction files 22k (of which the user's mobile-only `argent.md` is 14k), and two preloaded skills. The rest was not broken down.
Proposed changes, each to be measured with one no-op builder before and after:
- `.claude/agents/builder.md`, `stylist.md`, `translator.md`: add `Agent` to `disallowedTools`. A builder has no job that spawns. That this also drops the agent list is unverified.
- `.claude/settings.json`: `"skillOverrides": { "copywriting": "user-invocable-only", "copy-editing": "user-invocable-only", "marketing-loops": "user-invocable-only", "marketing-psychology": "user-invocable-only", "offers": "user-invocable-only", "lead-magnets": "user-invocable-only", "video": "user-invocable-only", "image": "user-invocable-only", "brandkit": "user-invocable-only", "imagegen-frontend-web": "user-invocable-only", "imagegen-frontend-mobile": "user-invocable-only" }` (setting documented at https://code.claude.com/docs/en/skills; effect on plugin skills unverified).
- The user's choice: leave `argent.md` and unused connectors (figcraft, Polar) out of this project. Whether `claudeMdExcludes` covers user rule files is unverified.

### 4. The stylist is not asked to lint, and guessed which file failed (check unwired)
Category: automated check.
Evidence: `.claude/agents/stylist.md`, "Verify before returning", asks only for `pnpm typecheck`. The stylist pass saw `Found 1 error` (log 637), grepped diagnostic headers into `head`, which showed only warnings (649), and reported a `noArrayIndexKey` in `ui/field.tsx` that it had not changed. The error was its own format error in `match-to-beads.tsx`. The integrator caught it and reset the trial merge.
Proposed change, `.claude/agents/stylist.md`: replace "Run exactly `pnpm typecheck` and paste its last line." with "After your last commit run `pnpm typecheck` and `pnpm lint:count` and paste the last line of each. On any lint error, `rtk bypass pnpm exec biome check . --diagnostic-level=error` names the file; fix it before you return."

### 5. A builder reported a typecheck from before its last edit (agent step order)
Category: judgement rule. The integrator's gate is the deterministic check and it worked.
Evidence: builder #80 added an e2e line after its typecheck run and said so after the merge was refused (`TS7006`, `palette-reorder.spec.ts:123`). Cost: one trial merge, one reset, one resume. The fix builder's brief said "Final checks AFTER your last edit" and it complied.
Proposed change, `.claude/agents/builder.md`, "Done when", after the first sentence: "Run them on the committed tree, after your last edit, and put `git rev-parse --short HEAD` beside the results."

### 6. The session worktree started behind `origin/develop` again (navigation, repeat)
Category: pointer / session setup. Phase 5 item 2, not applied. History: `docs/wiki/stale-worktree-base.md`.
Evidence: start at `4f7874c`; the lead moved to `fcb96a6` (main log 62, 109). Until then the Phase 6 wiki page and glossary section from PR #90 were missing. It cost little this time because the brief said where to start.
Proposed change, `.claude/agents/matt.md`, new first step under Route: "Before reading `docs/` or briefing anyone, `git fetch` and `git rev-list --count HEAD..origin/develop`. Above 0 with a clean tree and no own commits, `git checkout -B <branch> origin/develop` and re-read `CLAUDE.md`."

### 7. A row keyed by an editable field passed both reviews (coding standard)
Category: judgement rule.
Evidence: at `fcb96a6`, `palette-panel.tsx:97` keyed Custom colour rows by symbol. Sort made symbols re-assignable, so a changed symbol remounted the row and lost focus. Builder #79 raised it as a side note; neither reviewer did. Fixed in `27ed59a`.
Proposed change, `CODING_STANDARDS.md`, under Runtime behaviour: "A list row's React key is something no action can change, never an editable field such as a symbol or a label. A key that changes remounts the row and drops focus. When a change makes a field editable, search for keys built from it."

### 8. Parallel builders collide in two large designer files (module depth, repeat)
Category: navigation. Phase 3b item 5, not applied.
Evidence: at `3c23fe1`, `design-editor.tsx` is 48.7k characters and `editor-state.ts` 35.5k. All builders read both; #78, #79, #80 and #82 resolved merge conflicts there. The menu shell kept menu edits to one object per ticket, which helped.
Proposed change: a `surveyor` run on the designer before the next designer feature.

### 9. Touch sizes still land at call sites (standard, partly mechanical, repeat)
Category: automated check. Phase 3b item 7, not applied.
Evidence: standards finding 1; at `3c23fe1`, 26 files outside `app/components/ui` match `pointer-coarse:(min-)?(h|w|size)-` (the Phase 3b retro counted 22 with `pointer-coarse:` size classes; its pattern may differ).
Proposed change: a ticket that moves the checkbox and label sizing into `ui/field.tsx`, then a test: "no `pointer-coarse:(min-)?(h|w|size)-` outside `app/components/ui`, except the files listed here", with a list that only shrinks.

### 10. Worktree isolation refused 13 shell edits (tool economy, repeat)
Category: judgement rule. Phase 5 item 6, not applied.
Evidence: 13 "too complex to verify" refusals in builders, both stylist runs and the fixer, mostly heredoc and Python edits.
Proposed change, `.claude/agents/builder.md`, under Repo rules: "Edit files with `Edit` and `Write`, not heredocs, Python or `sed -i`. Run git in its own Bash call, one plain command."

## Worked, keep

- The stylist shell before the builders: each ticket added one menu item (Phase 3b item 6, followed here).
- One resumed integrator: 112k for all merges, and both refused merges were real.
- A fix brief with a "Leave alone (decided)" list and "Final checks AFTER your last edit".

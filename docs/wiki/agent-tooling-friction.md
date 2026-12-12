# Recurring problem: local tooling blocks or rewrites agent commands

Unless it says otherwise, each claim is from the Phase 5 session of 2026-12-06 and 2026-12-07 (merged as `design4pro/studio.cimelia.pl@417f259`). Evidence is in the [Phase 5 retro](../retro/2026-12-07-phase-5-print-share-design-file.md).

- On 2026-12-06 `pnpm lint` was rewritten by the rtk hook into a failing `eslint` call (also seen in Phase 4). `pnpm lint:count` and `rtk bypass pnpm run lint` worked.
- On 2026-12-06 auto mode gave no verdict on calls the rtk hook rewrote; re-issuing the quoted input worked.
- On 2026-12-06 worktree isolation refused heredoc and Python edits and compound commands with git.
- On 2026-12-06 the permission classifier denied `git push` with `gh pr create`, despite the develop-flow rule; the user then said "Yes, push and PR". It also denied `set_monitor` (Auto-fix) and a builder's `git merge` of the integration branch. A likely cause for the first two is the stale `CLAUDE.md` ([stale base](stale-worktree-base.md)); unverified.
- On 2026-12-06 the classifier denied a fix builder's `ls` of a secrets file, and the builder left the denial out of its report.
- On 2026-12-07, during the CI split (PR #57, head `e3fed98`), a fix builder briefed to edit another agent's worktree was refused: "Do not write to other worktrees' files from this session". What worked: a new builder with its own worktree that started a branch from the reviewed commit; it needed `pnpm install --frozen-lockfile --offline` there.
- On 2026-12-07 (Phase 3b, head `8aaf86a`) one `Agent` call with worktree isolation was refused: "git could not be run to resolve it". A single retry worked.
- On 2026-12-07 (same session) the rtk hook's rewriting of Bash input gave "no verdict" refusals 74 times; counts are in the [Phase 3b retro](../retro/2026-12-07-phase-3b-photo-pattern.md).
- On 2026-12-07 (same session) seven of nine build and fix runs overflowed their context, with builders far over 150k tokens.
- On 2026-12-07 (same session) the stylist ran after the build instead of before it.
- On 2026-12-07 to 2026-12-08 ([Phase 6a build](2026-12-08-phase-6a-build.md), `design4pro/studio.cimelia.pl@3c23fe1`) rtk-rewritten Biome commands printed `Lint: No issues found` while errors remained, and one `biome format --write` did not write; `rtk bypass pnpm exec biome ...` worked. Evidence in the [Phase 6a retro](../retro/2026-12-08-phase-6a-palette-tools.md).
- Same session: 44 "no verdict" refusals from rtk rewrites, 13 worktree-isolation refusals of shell edits, and builders starting at about 81k tokens of context.
- On 2026-12-08 ([Phase 6b build](2026-12-08-phase-6b-build.md), `design4pro/studio.cimelia.pl@183e00a`): 47 "no verdict" refusals from rtk rewrites and 17 worktree-isolation refusals; builders #85 and #89, the stylist and the lead were auto-compacted at about 267k tokens; fresh worktrees needed `pnpm install --frozen-lockfile --offline`; the computer slept for about 67 minutes during the stylist run. Evidence in the [Phase 6b retro](../retro/2026-12-08-phase-6b-stock-bulk.md).
- On 2026-12-08 ([applying that retro](2026-12-08-phase-6b-retro-apply.md), `design4pro/studio.cimelia.pl@0d0d3f3`): 8 "no verdict" refusals, 6 of them from one builder response where edits sat beside a Bash call, and one retrospector run stopped on one. Both builders declined to edit `CLAUDE.md` on a relayed approval. Evidence in [its retro](../retro/2026-12-08-phase-6b-retro-apply.md).
- On 2026-12-08 ([MCP tool input bounds](2026-12-08-mcp-schema-bounds.md), `design4pro/studio.cimelia.pl@212d545`) `gh event listen` returned HTTP 403, event subscriptions not enabled for this account, so the session could not be told of a merge.
- On 2026-12-08 ([number input bounds](2026-12-08-mcp-number-bounds.md), `design4pro/studio.cimelia.pl@fe7904a`) auto mode gave "no verdict" on read-only Bash calls after the rtk hook rewrote input: 13 times by the logs, in the main thread (1), the builder (8), the standards reviewer (1), the fix builder (1) and the retrospector (2). Some of those refusals named another call in the same response as the changed one. The fix builder reissued its call as the message said and reported it. Evidence in [its retro](../retro/2026-12-08-mcp-number-bounds.md).
- On 2026-12-08 ([stock integrity gaps](2026-12-08-stock-integrity-gaps.md), `design4pro/studio.cimelia.pl@aa676c2`) the rtk hook made auto mode return "no verdict" and the calls had to be re-issued: lead 1, spec reviewer 1, builder 1, fix builder 3, retrospector 2. `gh event listen` returned HTTP 403 again. Evidence in [its retro](../retro/2026-12-08-stock-integrity-gaps.md).
- On 2026-12-08 ([colourways planning](2026-12-08-colourways-planning.md), `design4pro/studio.cimelia.pl@df3b930`, as reported) a retrospector run stopped when auto mode gave no verdict on a shell command that the rtk hook rewrote.
- On 2026-12-08 ([colourways build](2026-12-08-colourways-build.md), `design4pro/studio.cimelia.pl@0cb26a5`), by the logs: 54 "no verdict" refusals from rtk rewrites (lead 5, builders 46, translator 2, stylist 1, plus 2 in the retrospector), 13 worktree-guard refusals of heredoc, Python or compound commands, and false `Lint: No issues found` output again. `gh event listen` returned HTTP 403 on PR 115. Evidence in [its retro](../retro/2026-12-08-colourways-build.md).
- Same session: all eight ticket builders and the fix builder passed 150k tokens of context (peaks 176k to 266k, starting at about 63k); builders #106 and #109 and the lead were auto-compacted.
- On 2026-12-08 ([CI e2e shards](2026-12-08-ci-e2e-shards.md), `design4pro/studio.cimelia.pl@5e4a461`) the Bash hook that rewrites commands to `rtk` got calls refused as "no verdict" in auto mode: lead 4, fix builder 1, retrospector 2 (from `cat` and `grep` rewrites, with `git` already prefixed). `gh event listen` returned HTTP 403 again on PR 117, from a checkout at `9434026` that lacked the note added to `docs/agents/issue-tracker.md` in `19641db`.
- Same session: the app woke a session on a CI failure and not on success (as reported by the lead), so after-times need someone to say the run finished. Evidence for both bullets is in [its retro](../retro/2026-12-08-ci-e2e-shards.md).
- On 2026-12-08 ([Bash-only comparison](2026-12-08-bash-only-comparison.md), `design4pro/studio.cimelia.pl@5c848d6`) worktree isolation refused a `python3` heredoc edit script in both Bash-only runs as "too complex to verify that it stays inside the worktree", and both stopped there.
- On 2026-12-08 a separate session estimated that role agents started at about 73-89k tokens of context, untested: [subagent starting context](2026-12-08-subagent-starting-context.md).
- On 2026-12-09 (Design size cap, [page](2026-12-09-design-size-cap.md), PR #129 head `design4pro/studio.cimelia.pl@fb1e6f0`, as relayed): a builder resumed in a foreign isolated worktree was blocked by a PreToolUse hook; a fresh builder cannot write another builder's worktree, but continuing the original builder with SendMessage worked.
- Same day: auto mode gave "no verdict" on Agent and Bash calls when the rtk hook rewrote a command in the same response.
- Same day: the `gh event listen` 403 led to a polling watcher, see [automatic follow-up](2026-12-09-auto-release-followup.md).
- On 2026-12-09 ([Bead 3D build](2026-12-09-bead-3d-build.md), `eb71f90`, as relayed): builders sent "waiting on background work" interim notices and builder #179 delivered the same hand-back three times, costing turns. Ticking boxes with `sed` by line number ticked nothing on #181 (a List L paragraph shifts lines); tick by text.

## Loom Warps build (2026-12-09, `173607f`)

- On 2026-12-09 ([loom Warps build](2026-12-10-loom-warps-cone-build.md), `design4pro/studio.cimelia.pl@173607f`) agent worktrees had no `.dev.vars`, so `stylist` stopped and the Warps and cone were never checked in a browser.
- The same day a check of whether Design file version 2 was on `main` gave an answer that was wrong by the time the builder started. Matt reported that it had grepped the wrong file; the version constant is `DESIGN_FILE_VERSION` in `app/lib/schemas.ts`. The log also shows release PR #159 merged at 20:59:22 UTC, 17 seconds after the check, and the grepped file (`app/lib/beading/design-file.ts`) holding the searched string at that merge (`2686bfe`), so timing is the likelier cause. The builder re-checked and built version 3.

## Design 3D view build (2026-12-10, `3f5dcc2`)

From the [Design 3D view](2026-12-10-design-3d-view.md) logs, evidence in [its retro](../retro/2026-12-10-design-3d-view.md):

- Auto mode denied the #207 builder's `git merge` of the integration branch ("Destructive or Unwanted Actions"). The user then approved the `integrator` merging it.
- Two integrators that ended their turn to wait for a background e2e run were told by the harness to hand back at once, so the runs gave no result.
- A 5-hour usage limit stopped a builder mid-run; `SendMessage` after the reset resumed it.
- 24 "gave no verdict" refusals from rtk rewrites in the other subagents' logs.

## Writing in another agent's worktree (2026-12-10, `5bfe76e`)

A brief that sends a subagent to write in another agent's worktree is denied by the worktree guard. Give the subagent its own worktree.

On 2026-12-11, during the [first gate run session](2026-12-11-agent-change-gate.md) (`design4pro/studio.cimelia.pl@4326cea`, as Matt reported it), it happened again: a second subagent, briefed by Matt to work in another agent's worktree, was denied the write by the isolation hook. Resume the agent that owns the worktree, or give the new one a fresh worktree.

## A brief that names a wrong set to change (2026-12-11, `f9983a4`)

On 2026-12-11 Matt's cleanup brief for the [agent change gate](2026-12-11-agent-change-gate.md) said three checks in `.claude/scripts/test-agent-change-gate.sh` shared one label (as Matt reported it). The builder renamed all three, which mislabelled two, and `warden` caught it. `design4pro/studio.cimelia.pl@f9983a4` gave those two their own cause.

## Signup limits build (2026-12-11, `5f372b7`)

On 2026-12-11, during the [signup limits build](2026-12-11-signup-limits.md), auto mode gave "no verdict" 14 times after the rtk hook rewrote `cat`, `gh` and other Bash calls, starting with the lead's first commands; the retrospector hit one more. The Context7 monthly quota was exhausted. See [the retro](../retro/2026-12-11-signup-limits.md).

## Plan 3c build (2026-12-09, `25c907e`)

On 2026-12-09 the `rtk` hook rewrote `pnpm exec biome format`; `rtk bypass pnpm exec biome check --write` worked. The classifier twice refused an Agent call sent with other calls in one message. See [Plan 3c](2026-12-09-plan-3c-multi-drop.md).

## Agent change gate build (2026-12-11, `41ab63c`)

On 2026-12-11, during the [agent change gate build](2026-12-11-agent-change-gate.md), auto mode gave "no verdict" 8 times after the rtk hook rewrote Bash calls (lead 2, builder 2, fix builder 2, spec reviewer 1, standards reviewer 1), and 3 more in the retrospector. The Context7 monthly quota was still exhausted. See [the retro](../retro/2026-12-11-agent-change-gate.md).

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

# Recurring problem: worktrees start on a stale commit

- On 2026-12-06 (Phase 4, `design4pro/studio.cimelia.pl@34ea027`) builder worktrees started at `e4da9dc`, not the integration branch. See the [Phase 4 retro](../retro/2026-12-06-phase-4-bead-mode.md).
- On 2026-12-06 (Phase 5) it happened again at `e4da9dc`; each later builder brief carried a `git checkout -B <branch> <integration branch>` step. The session's own worktree also started there, 76 commits behind `origin/develop`, so the loaded `CLAUDE.md` was old for the whole session (code at `417f259` after the merge).
- On 2026-12-07 the Claude Code docs said subagent worktrees branch from the default branch unless `worktree.baseRef` is `"head"`. Offered in the [Phase 5 retro](../retro/2026-12-07-phase-5-print-share-design-file.md), not applied when this was written.
- On 2026-12-07 ([Phase 3b planning](2026-12-07-phase-3b-planning.md), code at `design4pro/studio.cimelia.pl@5ec93d4`) the session's worktree again started behind `origin/develop`, at the `main` merge `50f31b1` on branch `claude/clever-lalande-5c1eb8`. Fixed by branching from `origin/develop`.

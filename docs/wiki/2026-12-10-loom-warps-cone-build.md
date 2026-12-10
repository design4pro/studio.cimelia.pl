# Loom Warps and Cone ending build (2026-12-09 to 2026-12-10)

- On 2026-12-10, at `design4pro/studio.cimelia.pl@173607f` (`develop`), spec #153 and tickets #154-#157 were closed. PRs: #169 (`3257062`), #186 (`4912c70`), #187 (`924ff5d`), #190 (`173607f`).
- At the same commit the cone ending was recorded in ADR 0012 (`docs/adr/0012-cone-ending-drawn-beyond-the-grid.md`): drawn beyond the grid, covering no rows.
- At the same commit the Design file was at version 3 (`DESIGN_FILE_VERSION` in `app/lib/schemas.ts`); ADR 0011 was amended for it.
- On 2026-12-09 version 2 was already on `main` through release PR #159 (`2686bfe`), so #156 added version 3.
- On 2026-12-10 the Warps, the cone and the printed cover had not been checked in a browser: the agent worktrees had no `.dev.vars` ([tooling friction](agent-tooling-friction.md#loom-warps-build-2026-12-09-173607f)).
- On 2026-12-10 the staging deploy of `173607f` had not been checked.

Related: [auto-merge rule](user-preferences.md#merge-without-being-asked-auto-merge-or-a-ci-watcher-2026-12-10), [CI and test failures](ci-and-test-failures.md), [retro](../retro/2026-12-10-loom-warps-cone.md).

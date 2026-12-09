# Palette row preview popover (#149)

Built on 2026-12-09. Source: issue #149, PR #161 (as relayed by the brief). Squash-merged into `develop` as `design4pro/studio.cimelia.pl@e02ea93` after green CI, on the user's instruction to merge on green. Not released to `main` as of that commit.

## Route

- The user asked for an issue; Matt created #149 (popover) and #150 (3D prototype, status pending, still open).
- Then "build 149": builder (260k tokens, about 110 min wall under machine load average 150-180), translator (21k), two reviewers (Standards 45k, Spec 47k), a fix builder (122k), PR, merge on green.

## Decisions (2026-12-09)

- Hover-opened Radix Popover, not the shadcn hover-card, so a screen reader announces it.
- An info button is the touch trigger and stays visible on fine pointers too.
- `PickerBead` carries the same facts, which widens the `/designs/bead-picker` and candidates routes.
- Shop links are kept only when http(s).
- Materials rows come from the stats-panel via `PaletteView`, not from `DesignMaterials`.
- The Bead Mode bead list has no popover.

## Problems

- Local full e2e was never clean under the load: sign-up timeouts and a 120 s `webServer` start-up limit. See [CI and test failures](ci-and-test-failures.md).
- The lead's own background check chain died when its shell ended. Use `run_in_background` on one command, not a detached subshell. See [Agent tooling friction](agent-tooling-friction.md).
- CI e2e shard 4 was cancelled at its 12-minute limit after about 10 minutes of runner setup, then passed on rerun (4m4s). Whether the limit needs headroom is open; see [CI e2e shards](2026-12-08-ci-e2e-shards.md).

## Not verified

A real touch device, a screen reader, the phone layout. No browser MCP was available (playwright and shadcn timed out).

## Follow-ups open

- #150 3D prototype.
- A named palette-bead type (Data Clumps).
- A shared `formatStock` helper.
- Reuse `httpUrl` in `bead-new-view`.
- A Bead Mode popover.

Retro: [Palette preview popover retro](../retro/2026-12-09-palette-row-preview-popover.md).

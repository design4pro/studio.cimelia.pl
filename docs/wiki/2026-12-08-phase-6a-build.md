# Phase 6a build (palette tools)

On 2026-12-08 Phase 6a (spec #75, tickets #77-#83) was built on branch `feat/phase-6a-palette-tools`, tip `design4pro/studio.cimelia.pl@3c23fe1`, from `develop` at `fcb96a6`. On 2026-12-08 the PR was still to follow and nothing was released. See [Phase 6 planning](2026-12-07-phase-6-planning.md) and the [retro](../retro/2026-12-08-phase-6a-palette-tools.md).

## Checks (2026-12-08, `3c23fe1`)

- Lint 0 errors, 132 warnings; typecheck exit 0; `pnpm test:e2e` 116 passed.
- Unit tests: the integrator reported 3707 passed, 2 skipped.
- The diff from `fcb96a6` held no migration and no list L path.
- The stylist did not check screen readers, reduced motion or a real phone.

## Decisions accepted automatically (2026-12-08, `3c23fe1`)

- Remove unused falls back to the first Palette entry for a removed selected colour. Spec #75 said "none".
- Beads with no code sort after coded Beads and before Custom colours.
- Move up and Move down are also row-menu items.
- Undo and Redo keep the selected colours on their entries for every palette change.
- ΔE is shown cut to one decimal.
- A Match to beads tick is cleared when "In stock only" changes that row's Bead.
- The Remove button stays in the palette row.

## Open follow-ups (2026-12-08, `3c23fe1`)

- At 375 px the palette row leaves about 77 px for the colour name. The stylist recommended moving the symbol picker into the row menu on phones.
- No auto-scroll while dragging a palette row.
- The Sort direction toggle was hard to read in dark mode (shared `ui/toggle-group`).
- Touch sizing was set per call site instead of in `ui/field`.
- `removeColorIndex` in `app/lib/beading/grid.ts` had no caller in `app/`; only its tests used it.
- Spec #76 (Phase 6b) was not started.

## Later (2026-12-08)

- The claim above that spec #76 was not started is superseded: see the [Phase 6b build](2026-12-08-phase-6b-build.md) (`design4pro/studio.cimelia.pl@183e00a`). Phase 6a had been merged into `develop` as `2117d5e` (PR #92).

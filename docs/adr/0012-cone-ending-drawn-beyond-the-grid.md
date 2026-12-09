# The Cone ending is drawn beyond the grid and covers no rows

A loom **Design** has an **Ending**, Square or Cone (`design.loom_ending`, `'square'` by default), and may show its **Warps** (`design.warp_shown`, off by default) in one colour (`design.warp_hex`, null meaning black). The **Cone ending** is a drawing only: the bare **Warps** gather from the band's width to the cord beyond the last row. It covers no grid rows, so bead counts, `app/lib/beading/thread.ts` and the **Deduction** stay as they are. A beaded taper is empty cells the user draws in the grid. Decided by the user on 2026-12-09, from reference photos that show bare warp at the cone. This overrules issue #152's "cone rows counted as **Design** rows".

## Considered Options

- Cone rows counted as **Design** rows (the issue's first text): rejected. The cone in the reference photos is bare **Warp**, not beads, so counting rows would put beads, grams and **Deduction** lines on a part of the piece that has none, and a row count that depends on the **Ending** would change the grid when the user switches it.
- A cone made of grid rows the app fills or masks itself: left for a later "taper helper" that draws the empty cells for the user, so the grid stays the one place where beads live.

## Consequences

- Switching the **Ending** never changes the grid, its size, the **Design size** or any count, so it is safe to flip at any time.
- The **Design file** must carry `ending`, `warpShown` and `warpHex`, or a Cone **Design** comes back Square (ADR 0011 has the version rules).

## Decisions accepted automatically (2026-12-09, the user may overrule)

- Where it shows in v1: the **Design thumbnail** only (design card and **Print page** cover; the cover passes the step-1 loom preview; the card draws the cone, and the **Edge warps** when the preview is downsampled). Why: one drawing component first; the editor canvas and the **Share image** follow in their own ticket.
- Storage: three additive `design` columns, `loom_ending` (`'square'|'cone'`, default `'square'`), `warp_shown` (boolean, default false), `warp_hex` (nullable, null = black); set in the loom-only part of the settings dialog through `designSettingsSchema`; the migration is generated after 3c's. Why: additive columns with defaults need no backfill, and existing designs read as Square with no **Warps** shown.
- **Design file**: add `ending`, `warpShown` and `warpHex` to version 2 if version 2 is not yet on `main` when #152 is built (a version 1 file reads as Square, **Warps** off); otherwise add version 3, moved forward in code like version 1. #152 is built after #140 merges. Why: a format version that never shipped can still change; a shipped one cannot.
- Words: **Warp** (column count + 1), **Edge warp**, **Ending** (Square or Cone), **Cone ending**, **Design thumbnail**; avoid "end style", "taper", "preview" and "bracelet view". Why: one word per concept, matching `thread.ts`.
- One **Warp** colour for all **Warps**, a fixed **Edge warp** to inner **Warp** thickness ratio, and no MCP change. Why: the smallest drawing that shows the threads; more settings can come when someone asks for them.

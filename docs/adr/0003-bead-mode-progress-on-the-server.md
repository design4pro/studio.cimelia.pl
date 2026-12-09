# Bead Mode progress is stored on the design, last write wins

**Progress** lives on the server in a nullable `design.tracker_state` JSON column, one per **Design**. It is not kept per device in local storage, so the user can switch between the tablet and another device. Only `designs.saveTracker` writes it, with its own schema, never through `designSaveSchema`. The service checks the **Start corner** against the stitch's valid corners and clamps **Line** and **Bead step** to the reading order. Writes have no revision check: the last write wins, and each tab reloads progress on focus. The design save uses an optimistic revision; progress skips it, because it is one person's cursor and a conflict prompt mid-stitch costs more than a lost step. Only a change of cols or rows resets progress (view settings stay). A grid-content-only save keeps it, because the line count and order are unchanged. Duplicating a design does not copy its progress.

## Decisions accepted automatically

- Target device: a tablet first, still usable at 375 px. Keyboard stepping is secondary. Why: the user beads beside a mat.
- Empty cells are skipped by bead steps, so counters count beads only. Why: an empty cell has no bead to pick.
- Stringing opens in Bead Mode with bead steps only, and the strand is one line. Why: the reading order has a single strand line.
- Progress fields: start corner, line, bead step, done lines (encoded like the mask), rotate, flip, auto-turn, view. Done lines over 4 000 lines are refused (2 000 until ADR 0010). Why: a peyote starter strip on 1 000 rows has 2 000 lines, and the Fringe strands of a brick design come on top.
- Two tabs: last write wins. Why: see above.
- Wake Lock and Fullscreen: feature-detected; Bead Mode works without them; `unverified` until probed on iPad Safari.
- Rotate and flip change only the view; arrow keys and swipes follow the view, and stored progress stays in chart terms.
- Lines with no beads are skipped by line stepping, and numbering keeps the chart's line numbers. Why: the counter must match the printed chart.
- Changing the Start corner while Progress exists asks first, then resets Line, Bead step and Done lines; view settings are kept. Why: the reading order changes with the corner.
- The length of Done lines comes from `chart(corner).length`. Why: one source for the line count per stitch.

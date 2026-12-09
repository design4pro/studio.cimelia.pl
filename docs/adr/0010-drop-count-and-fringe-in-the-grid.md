# Drop count and Fringe live on the design row; a cell stays one bead

Plan 3c adds 2- and 3-drop peyote and brick, a second **Start method** for each, and brick **Fringe**. We keep the grid a dense rectangle where one cell is one bead, and group neighbouring beads into a **Stitch group** only in the stitch geometry (`app/lib/beading/stitches/`), the same seam as 3a. The **Drop count** is a new column `design.drop` (integer NOT NULL DEFAULT 1, 1 to 3), set on `/designs/new` only and never in settings or the save body, because changing it would re-stagger every bead. **Fringe** is a new column `design.fringe_rows` (integer NOT NULL DEFAULT 0): the last that many grid rows of a brick **Design** are its **Fringe**, read as one **Fringe strand** under each bead of the body's bottom row, top to bottom, with an empty cell ending a strand early. Both columns are additive and existing rows read as drop 1 with no **Fringe**. The **Start method** is stored in **Progress** next to the **Start corner** (no migration), today's starts are the default, and changing it resets **Progress** as a corner change does. The **Design file** goes to `version: 2` with `drop` and `fringeRows`; a version 1 file is still imported, read as drop 1 with no **Fringe**. MCP `list_designs` gains the output fields `drop` and `fringeRows`; `get_design_materials` is unchanged, because **Fringe** beads are grid cells and already counted. Decided by the user on 2026-12-09.

## Considered Options

- One cell per **Stitch group**: rejected. A **Stitch group** may hold beads of different colours, so palette, **Colourways**, **Locked cells**, stats, the **Deduction**, the **Design size** and **Photo to pattern** would all need a second cell shape.
- Stitch values such as `peyote-2` instead of a column: rejected. It would multiply `DESIGN_STITCHES` and the MCP `stitch` values, and every stitch check would have to parse the value.
- A separate `fringe` text column with its own cells: rejected. It doubles every grid path (draw, fill, undo, mask, **Palette** counts, materials, **Design size**), while **Fringe** rows in the grid get all of these for free.
- Adding `drop` and `fringeRows` to **Design file** version 1: rejected. `designFileSchema` drops unknown keys, so an older reader would silently lose them and import a 2-drop pattern as 1-drop, the half-read file the **Design file** format refuses (ADR 0011).

## Consequences

- The column count of a peyote or brick **Design** must be a multiple of its **Drop count**; the valid **Start corners** follow the parity of the number of **Stitch groups** in a row (claim D10, `docs/plans/beadbrush-parity-probes.md`).
- The old rule "only version 1 is accepted" is replaced by "versions 1 and 2 are accepted, 1 moved forward in code", as the first **Design file** ADR itself foresaw. ADR 0011 holds the format and replaces that ADR, keeping its other rules (no ids, brand + code matching, no **Progress** or **Deduction**).
- `MAX_DONE_LINES` (`app/lib/beading/bead-mode.ts`) rises from 2000 to 4000: a peyote starter strip on 1000 rows already gives 2000 **Lines**, and **Fringe strands** add more.
- Out of 3c: a project type (ring, necklace, earrings); it stays a Later item of the parity index.

## Decisions accepted automatically (2026-12-09, the user may overrule)

- Does **Bead Mode** step by **Stitch group** or by bead? By bead; the chart view groups beads into **Stitch groups** for display only. Why: **Progress** storage stays as it is (ADR 0003), and a **Bead step** stays one bead.
- Do word chart runs count beads or "(2A)" **Stitch groups**? Beads. Why: a run is what the beader counts off the strand, the same for every **Drop count**.
- How does the word chart show **Fringe**? One **Fringe strand** per **Line**, and identical neighbouring strands merged ("Strands 2-10"). Why: a strand is worked as one unit, and merging keeps a 150-strand fringe readable.
- How does resize work? Brick: the top edge moves in pairs of rows; the left and right edges in steps of the **Drop count** N; rows added or removed at the bottom edge of a brick **Design** with **Fringe** change the **Fringe** length. Peyote: the left edge moves in steps of 2N and the right edge in steps of N. The column count stays a multiple of the **Drop count**. Why: these steps keep the stagger of every bead and the **Start corners** where they are, as the 1-drop step of 2 does today (amended 2026-12-09).
- Where is the **Fringe** length set? In the editor, for brick only, saved with cols and rows (not in settings); changing it resets **Progress**, as a change of cols or rows does. Why: it changes the **Lines**, like a resize (ADR 0003).
- Default bead per **Drop count**? Today's default for every **Drop count**. Why: nothing about the bead changes with how many are picked up.
- `MAX_DONE_LINES` 2000 or more? 4000. Why: the starter strip on 1000 rows reaches 2000 already, leaving no room for **Fringe strands**.

## Decided by the user (2026-12-09)

- Round 1 (Q1-Q10 of the 3c prep, as recommended): 3c covers 2- and 3-drop peyote and brick, both **Start methods** and brick **Fringe** (the last slice, which can be cut); a cell stays one bead; `design.drop` column; **Drop count** fixed at create; **Fringe** as `design.fringe_rows`; **Start method** in **Progress**; **Design file** version 2; additive MCP `list_designs` fields; project type stays out; beading claims D10-D14 confirmed by the user before chart code is kept (confirmed 2026-12-09).
- The one-way doors: the additive migration (`design.drop` 1-3 default 1, `design.fringe_rows` default 0), the **Design file** v1 to v2 change, and the additive MCP `list_designs` fields `drop` and `fringeRows`.

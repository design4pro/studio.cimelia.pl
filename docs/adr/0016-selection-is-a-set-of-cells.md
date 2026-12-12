# A Selection is a set of cells; a Stamp is a per-user motif for one Stitch and Drop count

A **Selection** becomes a set of grid cells (a bitmask the size of the grid, like Locked cells), so rectangle, by-colour, add, subtract and invert only build the same thing. Selected empty cells are transparent: a move or paste places beads only. Today's row selection, row paste and Repeat keep their behaviour. A plain drag (New selection, no Shift or Alt) that starts on a selected cell of a Selection holding beads moves it (#251); a press without a drag selects there as before. A **Stamp** is a named motif saved per user (at most 100), usable only on a Design with the same Stitch and Drop count. Placing it reuses its beads in the Palette or adds them as new entries, as one undo step. Decided by the owner on 2026-12-12 (spec #247).

A move, paste or stamp placement keeps the stagger of every bead. These are the steps resize and row paste already follow:

| Stitch | Rows | Columns |
|---|---|---|
| Brick | even | multiples of Drop count |
| Peyote | any | multiples of 2 × Drop count |
| Loom, stringing | any | any |

Brick Fringe rows and body rows never move into each other. Inside the brick Fringe a move or paste may shift by any number of columns, because all Fringe rows are drawn at one offset.

## Considered options

- Rectangle-only selection: rejected, no by-colour and no subtract.
- Empty cells overwrite, or a toggle: rejected, a motif would punch holes.
- Stamps on any stitch: rejected, the motif would distort.
- Stamps inside one Design or only in the browser: rejected, no reuse across Designs.

## Consequences

- A new table and migration for Stamps, user-scoped, with a security review.
- A Stamp stores its cells from a stagger boundary (padded if needed), so the steps above hold wherever it was cut from.

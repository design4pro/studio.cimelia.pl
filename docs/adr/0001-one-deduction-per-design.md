# One deduction per design, undone by reverse movements

A **Design** has at most one **Deduction**. A unique index on the design id of `design_deduction` enforces this. The **Deduction** subtracts the whole design's bead counts, whatever the **Progress**, and never takes stock below zero. Stock movements are the audit trail. So an **Undo** deletes the `design_deduction` row and writes positive `adjustment` movements, noted "Undo: <design name>", that add back exactly the deduction's lines. After an undo, a new **Deduction** is allowed. Deleting a design cascades to its `design_deduction` row, and the delete dialog warns that the undo is lost. The stock movements stay.

## Exception to the stock limit

**Undo** is the one exception to the limit of 1 000 000 in stock per **Item**: it never refuses, so it may leave an **Item** over the limit. It still adds only what that **Deduction** subtracted.

## Considered Options

- Repeatable deduction (one per piece made): dropped. The goal is "subtract once", and a unique index is the only race-safe guard.
- Keep the row with an `undone_at` column: dropped. It needs a partial unique index and duplicates the movement history.
- Block deleting a design that has a deduction: dropped. The user chose cascade with a warning.

## Consequences

The deduction's lines are a stored JSON format keyed by item id and amount (beads can be deleted, items only archived). Changing that format later means migrating existing rows. Palette edits after a deduction show a "differs" note and never trigger a top-up deduction.

## Decisions accepted automatically

- Undo allowed? Yes: delete the row and write reverse `adjustment` movements. Why: movements already keep the history, and no new movement reason is needed.
- What does a deduction subtract? The full design, once. Why: decision 3 of the roadmap; tracker progress does not affect stock.
- Colours that cannot be subtracted (no linked item, no beads per gram on a gram item, a unit other than g/pcs, an archived item): skipped and listed with the reason. Why: never guess a conversion.
- Undo after stock has dropped: add back the amounts in the deduction's lines, never refuse; an archived item still gets its beads. Why: an undo only adds, so it cannot go below zero.
- Format of the deduction's lines: item id, bead id (nullable), code, label, unit, amount subtracted, amount short, and skipped colours with reasons. Why: a deleted bead must not lose the item to add back to.
- Each stock movement is written with insert-select before its item update, so the movement equals the real change, clamped at zero in SQL. Why: `adjustStock`'s check in JS can race.
- The deduction's lines are computed from a read before the batch. A concurrent stock change in that window can make them differ slightly from the movements; this is accepted and documented. Why: the movements stay the source of truth, and the window is one request.
- A deduction with nothing to subtract is refused with `invalid` and writes no row. Why: an empty deduction would block a real one later.
- Palette edited after a deduction: show "Subtracted on <date>" and a "differs" note, no top-up. Why: undo and deduct again covers it.

## Confirmed by the user

- Design delete cascades to the deduction, with a warning (round 1, Q5).

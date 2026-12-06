# Shopping list holds catalog beads only, one row per bead

A **Shopping list item** is always a catalog **Bead**, never free text. `shopping_item.bead_id` is NOT NULL, with a unique index on (`user_id`, `bead_id`). Adding a **Shortfall** for a bead already on the list adds to the open quantity, and the source design becomes the latest one. "Add bought to stock" is one D1 batch in a new service method: the item update and a `purchase` **Stock movement**, both guarded by `exists` on the shopping list row, then the row delete. A race test covers two concurrent adds. When no item is linked or matches by brand + code, the method creates the item with that quantity. It does not use `beads.addToStock`, which drops the quantity for a linked bead. Deleting a **Bead** cascades to its shopping list item.

## Considered Options

- Free-text items (thread, findings) on the list: moved to Later, to keep Phase 4 small and every row tied to a bead with a unit.
- Keep bought rows on the list: dropped. Stock movements are the purchase record.
- Rounding the shortfall to whole packages: dropped. The exact amount is stored, and packs are shown as a hint.

## Decisions accepted automatically

- Beads only in Phase 4? Yes. Why: custom colours and non-bead supplies have no bead to key on.
- Shortfall amount: the exact amount in the bead's unit, with packs as a hint from a new pure restock function. Why: `restockOf` is keyed on the alert level, not on a design's need.
- Add bought to stock: one D1 batch (item update + `purchase` movement, both guarded by `exists` on the list row, then the row delete), with a race test. This replaces "through `adjustStock`", with the same intent. Why: `addToStock` ignores the quantity for a linked bead, and only a guarded batch stops a double add.
- Shortfall unit: the linked item's unit when it is g or pcs, otherwise the bead's unit. A gram bead with no item and no beads per gram cannot be listed, and the reason is shown. Why: never guess a conversion.
- Add-to-stock refuses with `invalid` when the list unit differs from the item's unit. Why: adding grams to a pieces item corrupts stock.
- Adding onto an archived linked item unarchives it. Why: a bought bead is in use again.
- An unlinked item that matches by brand + code is linked to the bead. Why: same rule as `addToStock` and `create_item`.
- `source_design_id` is a foreign key with on delete set null. Why: deleting a design must not remove what the user still has to buy.
- Re-adding a listed bead adds to the open quantity. Why: two designs short of the same bead need both amounts.

## Confirmed by the user

- Add-to-stock deletes the shopping list item (round 2, Q8).
- Bead delete cascades to its shopping list item (round 2, Q9).

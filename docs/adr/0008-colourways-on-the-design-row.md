# Colourways live on the design row, with the current one in `design.palette`

A **Design** may have up to ten **Colourways**. We store them as two nullable columns on `design`: `colorways`, a JSON array `[{name, palette}]` of the **Colourways** that are not current, and `colorway_name`, the name of the **Current colourway**. The **Current colourway**'s **Palette** stays in `design.palette`, and switching swaps it with an entry of `colorways`. So every reader of `design.palette` (materials, **Shortfalls**, **Bead Mode**, the **Print page**, the **Share image**, the **Design file**, the **Deduction**, MCP `get_design_materials`) keeps working unchanged and sees the **Current colourway**. Null in both columns means one **Colourway**; existing designs get no backfill. Decided by the user on 2026-12-08.

The **Design file** carries the **Current colourway** only, so Colourways add nothing to its format (ADR 0011, which replaced ADR 0004). One save carries all **Colourways**; the body cap rises to 256 KiB for the design save route only, and the keepalive send is still skipped above 60 KiB (`MAX_SAVE_BYTES`), as today. The raised cap needs a security review.

## Considered Options

- A `design_colorway` table, one row per **Colourway**: rejected by the user. It would mean a join or a second query for every reader of the palette, a new place for the `userId` scope, and a save that writes several rows under one revision, while a **Colourway** is never read without its **Design**.
- Moving every **Colourway**, the current one included, into the new column: rejected, because every reader of `design.palette` would have to change.
- A **Design file** version 2 with all **Colourways**: left out of v1 (see below).

## Consequences

- Bead ownership and usage must look into `colorways` as well as `design.palette`: `namesMissingBead` in `designs.ts` (save, duplicate, import), `beads.usage` (`designUses`) and the bead delete dialog. Otherwise a **Bead** used only by a non-current **Colourway** can be deleted, or a save can name another user's **Bead**.
- One **Deduction** per **Design** (ADR 0001 stands), taken from the **Current colourway**; its "differs" note compares against the **Current colourway**. The **Colourway**'s name fits in the deduction's lines without a new column or migration: `design_deduction.lines` is a JSON text column typed as `DeductionLines` and read without a schema parse, so an optional `colorwayName` field is enough; old rows read as having no name.
- A JSON column cannot be indexed or joined per **Colourway**; that is acceptable because no query looks up a **Colourway** on its own.
- Name uniqueness has no unique index: none is possible inside one JSON column. The save schema checks the whole set of names, and one revision-checked `UPDATE` writes it, so two saves cannot both pass with a clash.
- Refusing the default labels "Original" and "Oryginalna" as names is an editor rule only; the server accepts them.
- A save without the **Colourway** fields (a page loaded before them) is refused `conflict` when the **Design** has other **Colourways**, because it may have moved or dropped **Palette entries** they are tied to by place.

## Decisions accepted automatically (2026-12-08, the user may overrule)

- `design.palette` is always the **Current colourway**; switching swaps it. Why: every existing reader works unchanged.
- Shared by all **Colourways**: grid, mask, size, the number and order of **Palette entries**, symbols, **Progress** and **Reference image**. Owned by each **Colourway**: its name, and per **Palette entry** a **Bead** or **Custom colour**. Why: a **Colourway** recolours one pattern, it does not change it.
- Changes to the **Palette entries** (add, remove, reorder, sort, remove unused, symbol re-assign, **Photo to pattern**) apply the same order to all **Colourways**; a new entry copies the current one's colour into the others; each is one undo step. Why: cells point at a place in the **Palette**, so all **Palettes** must keep the same places.
- With two or more **Colourways**, **Replace** never joins entries, so one **Bead** may sit in several **Palette entries** of a **Colourway**; with one **Colourway** today's join stays. **Shortfalls** must sum the need per **Bead**. Why: joining in one **Colourway** would remove a place the others still use.
- One **Deduction** per **Design**, from the **Current colourway**, with its name in the deduction's lines. Why: ADR 0001's race-safe unique index stays.
- **Bead Mode**, materials, the shopping list, the list preview, the **Share image** and MCP `get_design_materials` use the **Current colourway** (MCP adds its name); the **Print page** takes `?colorway=` and defaults to the current one; duplicating a **Design** copies all **Colourways**.
- Up to ten **Colourways**, the current one included; names trimmed, 1 to 40 characters, unique ignoring case; an unnamed one shows the default "Original" (the Polish wording is the translator's).
- Deleting a **Colourway**: the last one cannot be deleted; deleting the **Current colourway** makes the first remaining one current.
- Left out of v1: a harmony or palette creator, printing all **Colourways** at once, **Design file** version 2, MCP **Colourway** parameters, **Progress** or **Deduction** per **Colourway**, and side-by-side comparison.

## Decided by the user

- Deleting a **Colourway** has no confirm dialog, only Undo (confirmed by the user 2026-12-08).

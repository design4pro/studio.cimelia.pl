# One Design is capped at 256 KiB of stored data, with no per-user budget

Issue #119 (the security review that ADR 0008 asked for) found that a stored **Design** has no bound of its own: the 256 KiB body cap of the design save route (`DESIGN_SAVE_MAX_BYTES`, `app/lib/design-save-limit.ts`) bounds one request, not the row it writes. With **Bead** names, codes and brands copied into every **Palette entry** of ten **Colourways**, the worst case is about 1.09 MB with control characters, 603 KB with 3-byte UTF-8 text and 275 KB with ASCII only; a realistic large **Design** is about 130 KB. D1 refuses a row over 2,000,000 bytes, and a database holds 10 GB. We decided to bound each **Design**: its **Design size** may be at most 256 KiB, the count cap of 500 **Designs** per user (`MAX_DESIGNS_PER_USER`, `app/server/inventory/designs.ts`) stays, and there is no per-user storage budget. Decided by the user on 2026-12-09.

**Bead** names, codes and brands have control characters and lone surrogates stripped, not refused, by the same rule as **Custom colour** labels (`cleanText`, `stripControls` in `app/lib/beading/palette.ts`): in the **Bead** create and update schemas (`beadCreateSchema`, `beadUpdateSchema` in `app/lib/schemas.ts`) and again when a **Bead** is copied into a **Palette entry**, so **Beads** stored before this change are covered too. Brand + code matching compares the stripped text. This takes the worst case down to the 3-byte UTF-8 one. Decided by the user on 2026-12-09.

## Considered Options

- A per-user storage budget (a running total in a new column or table, checked on every write): rejected by the user. It needs a migration and a total kept in step with every create, save, duplicate, import and delete, while 500 **Designs** of at most 256 KiB each is already a known bound (about 128 MB per user).
- Refusing a **Bead** whose name, code or brand has control characters: rejected by the user. Stripping matches the **Custom colour** label rule, and refusing would leave existing **Bead** rows that cannot be saved unchanged.
- Relying on the body caps alone: rejected. Duplicate and **Design file import** write a **Design** whose size the request body does not bound, because the **Palette entries** take their text from the user's stored **Beads**.

## Consequences

- One helper in `app/server/inventory/designs.ts` measures the **Design size** and is called before the write in `save`, `create`, `duplicate` and `importDesign`. Routes do not check it; the body caps in `app/server/body-limit.ts` stay as they are.
- Over the cap the service throws a new `InventoryError` code, `too_large` (`app/server/inventory/items.ts`), which the routes map to HTTP 413.
- Existing rows are not backfilled or trimmed. A save is accepted when its **Design size** is at most the larger of the cap and the stored **Design size**, so an old **Design** over the cap can still be edited but never grow.
- The allowance of an old **Design** over the cap is measured on the columns a save writes (grid, mask, **Palette**, **Colourways**, preview) alone. **Progress** and **Reference image** count toward the cap but never become **Palette** room: a **Progress** save is never refused, and a resize clears **Progress**, so counting it in the allowance would let a loop of "save **Progress**, resize with a larger **Palette**" raise a **Design**'s size step by step.
- **Bead** rows stored before this change may still hold control characters in brand or code, and are not backfilled. Brand + code matching compares the stripped text on both sides: a stored value is read without its control characters when it holds any (`sameText`, `app/server/inventory/sql.ts`), so those rows are found by the stripped text and by the raw text, and a **Design file** written from one still matches it. A **Bead** update that changes neither brand nor code skips the duplicate check, so an old **Bead** is not refused for a stripped twin made before.
- **Items** were not stripped by this decision. The follow-up (issue #230) strips **Item** brand and code the same way, and the **Item** brand + code lookup (duplicate checks, **Bead** linking) now compares the stripped input with the stored text as it is. **Item** rows stored before are not backfilled: one whose brand or code holds control characters does not link to a stripped **Bead** and is not found by the stripped text, and, as for a **Bead**, an update that changes neither skips the duplicate check.
- No migration: no new column or table.
- ADR 0008's open item ("The raised cap needs a security review") is resolved by this decision. The **Design file** format (ADR 0011, which replaced ADR 0004) does not change for it.
- Out of scope, for a separate follow-up issue: open-signup abuse in general. Sign-up needs no email verification, no rate limit is set, and **Beads**, **Items**, **Stock movements** and R2 images have no cap per user.

## Decisions accepted automatically (2026-12-09, the user may overrule)

- What does the cap measure? The **Design size**: the UTF-8 bytes of a **Design**'s stored grid, mask, **Palette**, **Colourways**, preview, **Progress** and **Reference image** fields, measured as written. Why: it is what the row costs, and it counts the **Bead** text copied into each **Palette entry**, which the request body does not show. The term says "user", not "account", and does not reuse "limit", which **Palette limit** already means.
- Where is it enforced? In the service layer, one helper called before the write in `save`, `create`, `duplicate` and `importDesign`; not in routes; the body caps stay. Why: business rules live in `app/server/inventory/*` (CLAUDE.md), and duplicate and import write rows no route body bounds.
- What does the user see over the cap? A new `InventoryError` code `too_large`, mapped to HTTP 413, so the editor shows its existing message "Design is too large to save" (en and pl). Duplicate and **Design file import** get new en and pl toast messages that suggest fewer **Colourways** or shorter **Bead** names; the translator writes them in the build. Why: the editor already handles 413, and the two other paths need a message that says what to change.
- What happens to rows already over the cap? Nothing: they are kept, with no backfill, and a save is accepted up to the larger of the cap and the stored **Design size**. Why: refusing every save of an old **Design** would lock the user out of their own work, and a row cannot grow past what it already is.
- Is open-signup abuse handled here? No; it goes to a separate follow-up issue. Why: it concerns every table and R2, not the **Design** row, and needs its own decisions.

## Decided by the user

- **Bead** names, codes and brands are stripped of control characters and lone surrogates, in the **Bead** schemas and when copied into a **Palette entry**; brand + code matching compares stripped text (confirmed by the user 2026-12-09).
- The cap bounds one **Design**: 256 KiB per **Design**, the 500-**Designs** count stays, no per-user storage budget, no running-total column or table, no migration (confirmed by the user 2026-12-09).

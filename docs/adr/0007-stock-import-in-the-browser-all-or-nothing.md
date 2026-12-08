# Stock import: parsed in the browser, previewed read-only, applied all or nothing

A **Stock import** (pasted codes or a CSV file, at most 5 000 rows) is parsed in the browser and sent as JSON to one new signed-in route with its own exact-path body limit of 256 KiB, like `/designs/import` (ADR 0004); the server never reads a CSV. The same route answers two calls. The preview is read-only: it matches each row and returns the outcome per row, with **Unmatched rows** and their reason (`not_in_catalog`, `ambiguous`, `bad_quantity`, `duplicate_row`, `archived`, and `over_limit` for a row that would take its **Item** past 1 000 000 in stock). The apply call matches every row again on the server, never trusting the preview, and writes only the matched rows, all or nothing, in one D1 batch of set-based statements over JSON (spec #76, research note `docs/research/2026-12-07-d1-limits-stock-import.md`). A row matches an **Item** by brand + code (trimmed, case ignored, scoped by `userId`), else a **Bead** with no **Item**; that **Item** is created inside the same batch with the fields `addToStock` would give it, but with no photo, not through `addToStock`. A code found under two or more brands is `ambiguous`. If a **Bead** gains an **Item** elsewhere between matching and the batch, the unique index on (user, bead) rolls the whole batch back and apply returns `conflict` ("stock changed, preview again"). The same happens when, in that window, a new **Item**'s brand + code is taken, its suggested **Category** or its **Bead** is deleted, or a matched **Item** is archived or no longer has room under the stock limit for its row: the batch rolls back rather than apply the other rows. An **Unmatched row** never creates a **Bead**. "Add" (the default) writes a `purchase` **Stock movement**; "Set" writes an `adjustment` movement that brings the quantity to the given value. There is no import table and no import id: a double submit is prevented in the UI (the button is disabled while the request runs, and the preview is cleared on success).

## Considered Options

- Upload the CSV and parse it on the server: dropped. The body limit and Workers CPU would have to cover any CSV dialect, while the browser can parse and show errors before anything is sent.
- Apply what the preview returned: dropped. Stock or the catalog may change between preview and apply, and the client must not decide what matched.
- Apply the matched rows one by one and report failures: dropped. A half-applied list is hard to see and to retry without adding twice.
- `beads.addToStock` and `items.adjustStock` per row: dropped. Each commits on its own and makes several queries (50 per invocation on Workers Free), and `addToStock` copies the photo in R2, outside the transaction and at two subrequests per row. Sharing the **Bead**'s photo key instead is unsafe, because deleting either photo deletes the object.
- Create a **Bead** for an unmatched code: dropped. A **Bead** needs a colour and size that a code alone does not give, and a typo would fill the catalog.
- An import record with an idempotency id: dropped. It needs a table and a migration for a single user's double click; **Stock movements** already record what each import did.
- An aliases column for other spellings of a code, and extra code normalisation: dropped for now, see `docs/plans/beadbrush-parity.md` §6 decision 6.

## Consequences

A second submit after success, from another tab or a replayed request, adds the quantities again under "Add"; this is accepted. Everything a row needs to match must fit in 256 KiB for 5 000 rows, so the JSON shape must be compact. All writes for one apply go into one D1 batch, so the apply call reuses neither `items.adjustStock` nor `beads.addToStock`, and their **Item** fields must be kept in step by hand. **Items** created by a **Stock import** have no photo.

## Confirmed by the user (2026-12-07)

- U3: "Add" (default, `purchase` movement) and "Set" (`adjustment` movement, overwrites the quantity), with a preview before apply.
- U4: JSON to one new signed-in route with its own 256 KiB exact-path body limit.

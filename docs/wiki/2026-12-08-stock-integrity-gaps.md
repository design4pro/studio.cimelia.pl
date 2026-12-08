# Stock integrity gaps after the number limits

On 2026-12-08 three stock integrity gaps were fixed on branch `fix/stock-integrity-gaps`, tip of the code `design4pro/studio.cimelia.pl@aa676c2`. They were the open items of [number input bounds](2026-12-08-mcp-number-bounds.md). See the [retro of this run](../retro/2026-12-08-stock-integrity-gaps.md).

## Branch and PR (2026-12-08, `aa676c2`)

The branch was built on PR 99's head `deb2e19`, not on `develop`: sibling sessions said the user had held merges into `develop` until release PR 94 was done. The user did not say so in this session. No PR had been opened and nothing pushed on 2026-12-08.

PR 100 was later merged into `develop` on 2026-12-08 (`design4pro/studio.cimelia.pl@4b60ce8`), which supersedes "No PR had been opened and nothing pushed" above.

## Decisions accepted automatically (2026-12-08, `aa676c2`)

- The movement that repairs a non-finite quantity counts the previous stock as 0, so its delta is the new quantity; it is written even when the new quantity is 0.
- `adjust_stock` on a non-finite Item is refused, adding and removing, with a message to set the counted quantity in the app.
- `packageSize` is 0 (no package size) or at least 0.001; the inventory summary treats a stored value under 0.001 as none.

## Not done (2026-12-08, `aa676c2`)

- Deduction, Undo, bulk top-up and Shopping were not changed for non-finite rows.
- `adjust_stock` accepted a delta under 0.001: a history row, stock unchanged.
- `packOf` in the stock import rounded a stored 0.0005-0.0009 up to a 0.001 package.
- A huge finite stock swallowed a small removal.

## Production data (2026-12-08)

A read-only count of production D1, asked for by the user, found no negative or infinite Item quantity, no infinite stock movement and no `package_size` above 0 that rounds to 0 at 3 decimals. A further read-only count the same day found 0 Items and 0 Beads with `package_size` above 0 and below 0.001, the minimum above. It was a snapshot: see [the production data check](2026-12-08-mcp-number-bounds.md#production-data-check-2026-12-08-limits-of-6b4494d).


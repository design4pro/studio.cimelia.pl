# Number input bounds and the stock limit

On 2026-12-08 the number inputs were bounded on branch `fix/mcp-number-bounds`, tip of the code `design4pro/studio.cimelia.pl@fe7904a`, no PR then. It follows the [string bounds](2026-12-08-mcp-schema-bounds.md). See the [retro of this run](../retro/2026-12-08-mcp-number-bounds.md).

## Reproduced (2026-12-08)

Before the fix, two `adjust_stock` calls with `delta` 1e308 stored Infinity in an Item's quantity, which was read back as null. The test is in `test/stock-limits.test.ts` (`@fe7904a`).

## Decisions accepted automatically (2026-12-08, `@fe7904a`)

- Stock amounts and the resulting total of an Item: at most 1,000,000, the same as the Shopping list.
- Additions past the limit are refused; removals are allowed.
- `price` at most 1,000,000; `sizeMm`, `holeMm` and `packages` at most 1,000; offsets at most 1,000,000.
- Design Deduction Undo may exceed the stock limit, because ADR 0001 says Undo never refuses. The ADR names the exception.

The builder reported on 2026-12-08 (`@865f739`) that "removals are allowed" did not reach a row already at Infinity: `adjust_stock` answered `insufficient_stock`, and setting a quantity was the way to repair it.

## Open (2026-12-08, `@fe7904a`, older than this change)

- Two removals at once could take stock below zero.
- Repairing an Infinity row wrote a -Infinity movement delta.
- `packageSize` had no minimum above 0, so the value in the summary could be Infinity.
- Production data had not been checked for rows over the limits. A read-only check needs the user's yes.

Superseded in part on 2026-12-08: the first three items were addressed at `aa676c2`, on a branch not pushed then. See [stock integrity gaps](2026-12-08-stock-integrity-gaps.md).

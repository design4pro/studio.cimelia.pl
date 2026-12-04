# Low stock: estimated restock cost

All paths are relative to `inventory/` unless they start with `docs/`.
Baseline: `main` at `b8e1658`. `.github/` and `CLAUDE.md` were already untracked; leave them alone.

## 1. Goal

The Low stock page shows what each item costs to restock and a total at the top. It also says how many items were left out because they have no price or no package size. The MCP tool `low_stock_report` returns the same numbers, because both use one calculation in the service layer.

## 2. Scope

**In scope**
- Move the to-buy and packs calculation into the service layer.
- Add the cost per item, the total per currency and the skipped count.
- Show these on the Low stock page, in English and Polish.
- Return them from `low_stock_report`.
- Include every low-stock item. Today both callers stop at 200 without saying so.

**Out of scope**
- Changing the restock formula (buy up to twice the alert level).
- Currency conversion, shipping, discounts, tax.
- Grouping by supplier, export, sorting by cost, filters, paging.
- `summary().estimatedValue`, which adds different currencies together (`app/server/inventory/items.ts:209`). Existing behavior; do not touch.
- Changing other MCP tools, the README or the item form.
- Schema or migration changes: none needed.
- Commits, push, deploy, remote commands.

## 3. Decisions

| Question | Decision | Evidence or reason |
|---|---|---|
| What is `price`? | Price of one package, in whole currency units (4.3 means 4.30 PLN, not cents). | `app/server/mcp/server.ts:32`; `app/locales/en/translation.ts:103`; `app/server/db/schema.ts:80`; `test/import-parse.test.ts:26` |
| Which currencies? | Each item has its own: PLN, EUR, USD or null. Null counts as PLN. | `app/server/db/schema.ts:81`; `app/lib/domain.ts:29-30`; `formatPrice` uses PLN for null, `app/lib/format.ts:16` |
| Mixed currencies | One total per currency, in `CURRENCIES` order (PLN, EUR, USD). Never added together. | No exchange rates exist in the app |
| When is an item skipped? | When it has no usable price or no usable package size. Its `restockCost` is `null`. | User request |
| Usable package size | A number above 0. Null, 0 and negative mean "no package size", so `packs` is `null`. | The schema allows 0: `app/lib/schemas.ts:21,43` |
| Usable price | A number of 0 or more. Null and negative mean "no price". | The schema allows 0: `app/lib/schemas.ts:46` |
| Price of 0 | It is a price. Cost is 0 and the item is **not** skipped. | An empty form field is stored as null, so 0 was entered on purpose |
| `toBuy` of 0 | Happens only when the alert level and the stock are both 0. With price and size: `packs` 0, cost 0, not skipped. Without: skipped. | `app/routes/low-stock.tsx:55`; low-stock rule at `app/server/inventory/items.ts:50` |
| Skipped count | The number of report items where `restockCost` is `null`. An item missing both price and size counts once. | One rule, easy to check |
| Price but no package size | `packs` null, cost null, skipped. | User request |
| Package size but no price | `packs` is still a number; cost null, skipped. | Packs do not need a price |
| Number noise in quantity | Round `toBuy` to 3 decimals, as stock is. | `app/server/inventory/items.ts:151,161` |
| Number noise in packs | Remove noise before rounding up. Example: min 0.2, stock 0.1, pack 0.3 needs 1 pack, but today's code says 2. If `toBuy` is above 0, packs is at least 1. | Checked by running today's formula |
| Money | Round each item to cents. Add the cents as whole numbers, then divide by 100. The total always equals the sum of the rows. | Avoids 0.1 + 0.2 = 0.30000000000000004 |
| 200-item limit | The report has no limit. Both callers use limit 200 today, so a total would silently be too low. | `app/routes/low-stock.tsx:20`; `app/server/mcp/server.ts:284` |
| MCP output | Only new fields are added. `items[].toBuy` stays; its value now has at most 3 decimals. The tool has no `outputSchema` to change. | `app/server/mcp/server.ts:274-292` |

## 4. Design

### 4.1 `app/server/inventory/restock.ts` (new)

A pure function: no database, no translation, no formatting. This is where the calculation lives and where most tests aim.

```ts
import type { Currency } from "~/lib/domain";
import type { Item } from "../db/schema";

export type Money = { amount: number; currency: Currency };

export type RestockInput = Pick<Item, "quantity" | "minQuantity" | "packageSize" | "price" | "currency">;

export type Restock = {
  /** In the item's unit, 0 or more, at most 3 decimals. */
  toBuy: number;
  /** null = no package size. */
  packs: number | null;
  /** null = no price or no package size, so the item is skipped in the totals. */
  restockCost: Money | null;
};

export type RestockReport<T extends RestockInput> = {
  /** Same items, same order, with the restock fields added. */
  items: (T & Restock)[];
  /** One per currency with at least one costed item, in CURRENCIES order. Empty if every item is skipped. */
  totals: Money[];
  /** Items whose restockCost is null. */
  skippedCount: number;
};

export function restockReport<T extends RestockInput>(items: readonly T[]): RestockReport<T>;
```

Calculation for each item:

```ts
const denoise = (n: number) => Math.round(n * 1e6) / 1e6;

const toBuy = Math.max(0, Math.round(((minQuantity ?? 0) * 2 - quantity) * 1000) / 1000);
const packs =
  packageSize == null || packageSize <= 0 ? null
  : toBuy === 0 ? 0
  : Math.max(1, Math.ceil(denoise(toBuy / packageSize)));
const cents = packs == null || price == null || price < 0 ? null : Math.round(denoise(packs * price * 100));
// restockCost = cents == null ? null : { amount: cents / 100, currency: currency ?? "PLN" }
```

A currency whose only items cost 0 still appears in `totals`, with amount 0.

### 4.2 `app/server/inventory/items.ts`

Add one method to `itemService`:

```ts
lowStockReport(): Promise<RestockReport<ItemWithNames>>
```

- It selects this user's active low-stock items with category and location names, no limit, ordered by quantity then name (the current order), and passes them to `restockReport`.
- Reuse, do not copy: pull the low-stock condition (line 50) and the joined select (lines 82-92) out of `search` into private helpers used by both. `search` keeps its interface and behavior.
- Both conditions must stay: `own` (the `userId` filter) and `active` (not archived).
- Do not get all rows by looping over `search` pages. Its sort order has ties, so rows could repeat or go missing between pages.

`RestockReport` and `Money` are exported from `restock.ts`. Nothing else in `index.ts` changes.

### 4.3 `app/server/mcp/server.ts`, tool `low_stock_report`

```ts
{
  items: [{ ...serializeItem(i, baseUrl), toBuy, packs, restockCost }],
  totals,        // Money[]
  skippedCount,  // number
}
```

- The handler calls `inv.items.lowStockReport()` and does no math.
- The description must say: `packs` is null without a package size; `restockCost` is packs × package price; it is null if price or package size is missing; `totals` has one entry per currency; `skippedCount` is the number of items without a cost.
- `items[].currency` stays as stored (it can be null). `restockCost.currency` is never null.

### 4.4 `app/routes/low-stock.tsx`

- Loader: `return inventory(getDb(), user.id).items.lowStockReport();`
- Component: delete the `toBuy` and `packs` math (lines 55-56) and read the fields from `item`. Keep `min` (line 54); it is only displayed.
- New "cost" column after "To buy", right-aligned: `formatPrice(restockCost.amount, restockCost.currency, i18n.language)`. If null: a muted `–`, with `lowStock.costMissing` as screen-reader text (and as a tooltip if the designer wants one).
- Total block between the page header and the table:
  - the label `lowStock.total` and every entry of `totals`, each formatted with `formatPrice`; with several currencies, each stays a separate value;
  - if `totals` is empty: a `–`;
  - if `skippedCount > 0`: `t("lowStock.skipped", { count: skippedCount })`; otherwise no note.
- The empty state stays as it is: no total block, no note.

### 4.5 i18n keys, under `lowStock`

Content-i18n may improve the wording. Key names and `{{count}}` are fixed.

| Key | en | pl |
|---|---|---|
| `cost` | Est. cost | Szac. koszt |
| `total` | Estimated restock cost | Szacowany koszt zakupów |
| `costMissing` | No price or package size | Brak ceny lub wielkości opakowania |
| `skipped_one` | {{count}} item skipped: no price or package size | Pominięto {{count}} produkt bez ceny lub wielkości opakowania |
| `skipped_few` | (pl only) | Pominięto {{count}} produkty bez ceny lub wielkości opakowania |
| `skipped_many` | (pl only) | Pominięto {{count}} produktów bez ceny lub wielkości opakowania |
| `skipped_other` | {{count}} items skipped: no price or package size | Pominięto {{count}} produktu bez ceny lub wielkości opakowania |

Pattern to copy: `items_one` and the rest, at `app/locales/en/translation.ts:166` and `app/locales/pl/translation.ts:171-174`.

## 5. Steps and file ownership

| # | Owner | Files (only these) | Work | When |
|---|---|---|---|---|
| 1 | content-i18n | `app/locales/en/translation.ts`, `app/locales/pl/translation.ts` | Add the keys from 4.5 | Parallel with 2 and 3 |
| 2 | implementer | `app/server/inventory/restock.ts` (new), `app/server/inventory/items.ts`, `app/server/mcp/server.ts`, `app/routes/low-stock.tsx` (loader and math removal only) | 4.1 to 4.3 and the data half of 4.4 | Parallel with 1 and 3 |
| 3 | tester | `test/restock.test.ts` (new), `test/low-stock-report.test.ts` (new) | Write the tests in section 7 against the types in 4.1 to 4.3 | Parallel with 1 and 2 |
| 4 | designer | `app/routes/low-stock.tsx` (markup only) | Cost column and total block from 4.4; light and dark, en and pl, 375px and 1280px | After 1 and 2 |
| 5 | tester | none | Run everything, then the smoke check in 7.4 | After 3 and 4 |
| 6 | verifier | none | Check section 6 | After 5 |

- `low-stock.tsx` has two owners, one after the other: first the implementer, then the designer. Never at the same time.
- The designer does not touch the loader or `app/server/`. The implementer does not touch locales or tests.
- Until step 2 lands, the tests in step 3 fail because `restock.ts` does not exist. That is expected. Test files are not part of `pnpm typecheck` (`tsconfig.json` references only the node and cloudflare configs), so they cannot break it.
- The security-auditor should run alongside the verifier, since a query and an MCP tool change. Expected to be quick.

## 6. Acceptance criteria

1. Each Low stock row shows its estimated cost in its own currency, equal to packs × package price rounded to cents.
2. A row without a price or package size shows `–` with accessible text, not 0.
3. The top of the page shows one total per currency, and each total equals the sum of that currency's rows.
4. Different currencies are never added together.
5. With skipped items, the page shows the correct count with the right plural form: en 1 and 2; pl 1, 2 and 5. With none, there is no note.
6. With no low-stock items, the page shows the existing empty state and no total.
7. `low_stock_report` returns `items[].toBuy`, `items[].packs`, `items[].restockCost`, `totals` and `skippedCount`. The values match the page for the same user.
8. Every field `low_stock_report` returned before is still there with the same name and type.
9. With more than 200 low-stock items, the page and the tool include all of them.
10. The math exists only in `restock.ts`. `grep -rnE '\* 2 -|Math\.ceil' app/routes app/server/mcp` finds nothing.
11. `lowStockReport` filters by `userId` and excludes archived items.
12. No change under `migrations/`, `app/server/db/` or in `package.json`.
13. `pnpm --dir inventory typecheck`, `pnpm --dir inventory test` and `pnpm --dir inventory build` pass.
14. At 375px the page body does not scroll sideways (the table may scroll inside its own box). No console errors in en or pl, light or dark.

## 7. Tests

### 7.1 `test/restock.test.ts`: pure function, one item per case

Default currency is PLN. `m` = minQuantity, `q` = quantity, `size` = packageSize.

| # | m | q | size | price | currency | toBuy | packs | restockCost |
|---|---|---|---|---|---|---|---|---|
| R1 | 5 | 4 | 10 | 4.3 | PLN | 6 | 1 | 4.3 PLN |
| R2 | 12 | 3 | 10 | 4.3 | PLN | 21 | 3 | 12.9 PLN |
| R3 | 5 | 0 | 10 | 4.3 | PLN | 10 | 1 (exact fit) | 4.3 PLN |
| R4 noise | 0.2 | 0.1 | 0.3 | 2 | PLN | 0.3 | 1 (today: 2) | 2 PLN |
| R5 noise | 0.2 | 0.1 | 0.1 | 2 | PLN | 0.3 | 3 (today: 4) | 6 PLN |
| R6 tiny need | 0.001 | 0 | 10000 | 5 | PLN | 0.002 | 1 | 5 PLN |
| R7 no price | 5 | 4 | 10 | null | PLN | 6 | 1 | null |
| R8 no size | 5 | 4 | null | 4.3 | PLN | 6 | null | null |
| R9 size 0 | 5 | 4 | 0 | 4.3 | PLN | 6 | null | null |
| R10 size below 0 | 5 | 4 | -10 | 4.3 | PLN | 6 | null | null |
| R11 price 0 | 5 | 4 | 10 | 0 | PLN | 6 | 1 | 0 PLN |
| R12 price below 0 | 5 | 4 | 10 | -1 | PLN | 6 | 1 | null |
| R13 nothing to buy | 0 | 0 | 10 | 4.3 | PLN | 0 | 0 | 0 PLN |
| R14 nothing to buy, no price | 0 | 0 | 10 | null | PLN | 0 | 0 | null |
| R15 no currency | 5 | 4 | 10 | 4.3 | null | 6 | 1 | 4.3 PLN |
| R16 cents | 5 | 4 | 10 | 1.005 | PLN | 6 | 1 | 1.01 PLN |
| R17 cents, 3 packs | 12 | 3 | 10 | 1.335 | PLN | 21 | 3 | 4.01 PLN |
| R18 min is null | null | 0 | 10 | 4.3 | PLN | 0 | 0 | 0 PLN |
| R19 stock above target | 5 | 11 | 10 | 4.3 | PLN | 0 | 0 | 0 PLN |

### 7.2 `test/restock.test.ts`: whole report

- T1: `[]` gives `{ items: [], totals: [], skippedCount: 0 }`.
- T2: items R2 (12.9 PLN), R1 in EUR (4.3 EUR), R15 (4.3, null currency), R7 and R8, passed in that order. Expected `totals`: `[{ amount: 17.2, currency: "PLN" }, { amount: 4.3, currency: "EUR" }]`. Expected `skippedCount`: 2. Item order unchanged.
- T3: USD, EUR and PLN items in that order give totals ordered PLN, EUR, USD.
- T4: two items with m 5, q 4, size 10 and prices 0.1 and 0.2 give a total of exactly 0.3 (`toBe`).
- T5: an item with neither price nor size gives `skippedCount` 1 and `totals` `[]`.
- T6: only R11 (price 0) gives `totals` `[{ amount: 0, currency: "PLN" }]` and `skippedCount` 0.
- T7: extra fields on the input (such as `name`) are kept on the output.

### 7.3 `test/low-stock-report.test.ts`: D1 and MCP

Copy `makeUser` from `test/inventory.test.ts:11-14`.

- D1: one costed item (m 12, q 3, size 10, price 4.3 PLN), one skipped item (m 5, q 4, size 10, no price) and one well-stocked item (m 5, q 20). The report has 2 items, the costed one first (quantity 3 before 4), totals `[{ amount: 12.9, currency: "PLN" }]` and `skippedCount` 1.
- D2: after archiving the costed item, totals are `[]` and the report has 1 item.
- D3: with alice's items in place, bob's report is `{ items: [], totals: [], skippedCount: 0 }`.
- D4: 205 items (no code, q 0, m 5, size 10, price 1, PLN). Each needs 10, so 1 pack. The report has 205 items, totals `[{ amount: 205, currency: "PLN" }]` and `skippedCount` 0.
- D5: `search({ lowStock: true, sort: "quantity", limit: 200, offset: 0 })` on the D4 data still returns 200 items and `total` 205.
- M1: for the D1 data, `low_stock_report` has the same `totals` and `skippedCount` as `items.lowStockReport()`. For each item, `toBuy`, `packs` and `restockCost` also match.
- M2: the costed MCP item still has `id`, `name`, `quantity`, `minQuantity`, `price`, `currency`, `packageSize`, `lowStock` (true), `archived` (false), `imageUrl`, `appUrl`, `updatedAt` and `toBuy` (21). It has no `userId`.
- M3: bob's `low_stock_report` has no items.

How to call the tool without OAuth (checked in Node with a small test server; not yet run inside workerd):

```ts
const handler = createMcpHandler(() => buildMcpServer(db, userId, "http://localhost:5173"), { legacy: "stateless" });
const res = await handler.fetch(new Request("http://localhost/mcp", {
  method: "POST",
  headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "low_stock_report", arguments: {} } }),
}));
// The body is an event stream: parse the JSON after the line's "data: " and read result.structuredContent.
```

`test/locales.test.ts` covers key parity unchanged. It ignores plural endings, so criterion 5 needs the smoke check.

### 7.4 Smoke check (local dev server, throwaway user)

1. Create low-stock items: one PLN, one EUR, one without a price. Check the rows, the two totals and "1 item skipped".
2. Add skipped items to reach 2, then 5. Check the English and Polish wording.
3. Remove the low-stock state from all items. Check the empty state.
4. Check 375px and 1280px, light and dark, and the console.

## 8. Risks

- **User data:** the new query must keep the `userId` filter. Covered by D3 and M3.
- **Changing `search`:** the inventory list and `search_items` use it too. Pull out helpers only; do not change behavior. Covered by the existing tests and D5.
- **No limit:** a user with thousands of low-stock items would get a large page and a large MCP reply. Unlikely for one person's supplies, and better than a wrong total.
- **Small number change:** `toBuy` and `packs` can differ from today when today's value was number noise (R4, R5). This is a fix.
- **Migrations:** none.
- **Import and OAuth:** not touched.

## 9. Open questions

For the user. Work can start with the defaults.

1. Does a price of 0 mean free or unknown? **Default: free.** Cost 0, not skipped.
2. May the page and the MCP tool list more than 200 items? **Default: yes**, so the total is complete.

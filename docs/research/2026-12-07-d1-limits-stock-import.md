# D1 limits and an all-or-nothing Stock import of 5 000 rows

Date: 2026-12-07. Question: can one Worker request apply a **Stock import** of up to 5 000 rows atomically on D1 (ADR 0007)?

## Answer

Yes for the D1 writes, with set-based statements over `json_each` in one `db.batch()`. Three things need care: the query plan (the naive join is quadratic), the Drizzle batch API (raw SQL with parameters fails in it), and `addToStock` (it cannot run per row, and its R2 photo copy cannot be part of the transaction).

## Limits (Cloudflare docs, read 2026-12-07)

[D1 limits](https://developers.cloudflare.com/d1/platform/limits/) (`dateModified` 2026-11-30):

| Limit | Value |
| --- | --- |
| Queries per Worker invocation | 1000 Paid / 50 Free |
| Bound parameters per query | 100 |
| SQL statement length | 100,000 bytes |
| String, BLOB or table row | 2,000,000 bytes |
| SQL query duration | 30 seconds; footnote 3: it "also applies to the entire batch call" |
| Query result size | 50 MB |

- Batch counting, same page: "a `db.batch()` call counts as a single query against it, not one query per statement." Every other per-query limit applies to each statement in the batch.
- Batch semantics, [D1Database](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch) (2026-11-30): statements run in order in one SQLite transaction; "If a statement fails or D1 cannot commit the transaction, none of the changes in the batch take effect." The same page says an `UPDATE` matching no rows still succeeds and does not roll back.
- `json_each`: supported, [Query JSON](https://developers.cloudflare.com/d1/sql-api/query-json/) (2026-11-20): "Use `json_each` to expand an array into multiple rows."
- Workers, [limits](https://developers.cloudflare.com/workers/platform/limits/) (2026-11-25): CPU per HTTP request 10 ms Free, 30 s default Paid (up to 5 min); no wall-clock limit for HTTP requests; waiting on database queries does not count as CPU. Subrequests, D1 and R2 included: Free 50, and 1,000 "to internal services"; Paid 10,000 by default.
- Daily quotas, [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/): Free 100,000 rows written and 5 million rows read per day; each index touched by a write adds a written row.

`wrangler.jsonc` sets no `limits` block. Which plan the account is on is not recorded in the repo (unknown).

## Local probes

wrangler 4.170.0 `getPlatformProxy`, in-memory D1, the repo's `migrations/`, no remote bindings, no env files. 5 000 items and 5 000 beads for one user. Timings are local and say nothing exact about production.

| Probe | Result |
| --- | --- |
| 101 bound parameters | `too many SQL variables` (100 passes) |
| 101,000-byte statement | `statement too long` (99,000 passes) |
| 2,001,000-byte bound string | accepted: local D1 does **not** enforce the documented 2 MB |
| Failing second statement in a batch | first statement rolled back |
| JSON of 5 000 `[itemId, qty, movementId]` | 420,001 bytes |
| Naive `join ... and i.user_id = ?`, 5 000 existing items | 25 million rows read per statement, 4.5 s each |
| Naive, 5 000 new items from beads | statements of 4.2, 9.2 and 9.3 s (about 23 s of the 30 s limit) |
| `cross join` / `+user_id`, 5 000 existing | whole batch 26 ms; rows written 15,000 (movements) + 5,000 (update) |
| `cross join` / `+user_id`, 5 000 new from beads | whole batch 42 ms; rows written 30,000 + 15,000 + 5,000 |
| 5 000 single-row `UPDATE`s in one batch | accepted, 1.6 s |
| Drizzle 0.45.4 `db.batch([db.run(sql\`... ${x}\`)])` | `Cannot read properties of undefined (reading 'bind')` |

The cause of the quadratic plan: SQLite picks the `user_id` index and scans `json_each` once per item. `EXPLAIN QUERY PLAN` shows `SCAN j` then `SEARCH ... sqlite_autoindex_item_1 (id=?)` with either fix. SQLite documents both: [CROSS JOIN](https://www.sqlite.org/optoverview.html#manual_control_of_query_plans_using_cross_join) is never reordered, and a [unary `+`](https://www.sqlite.org/optoverview.html#disqualifying_where_clause_terms_using_unary_) stops a term from using an index (documented as a last resort). That the remote planner chooses the same plan is `unverified`.

The Drizzle failure follows from the source: `d1/session.js` `batch()` calls `preparedQuery.stmt.bind` when there are parameters, and a raw query (`sqlite-core/query-builders/raw.js`) has no `stmt`.

## Recommendation: three set-based statements, one batch

In `app/server/inventory/`, after matching in the service (two or three read queries: items, beads, categories):

1. `INSERT INTO item ... SELECT` from `json_each(?)` `CROSS JOIN bead`, for matched Beads with no Item: quantity 0, columns as in `beadToItemInput`, ids and `categoryId` supplied in the JSON.
2. `INSERT INTO stock_movement ... SELECT` from `json_each(?)` `CROSS JOIN item`, computing `delta` and `quantity_after` from the quantity before the change. "Set" leaves out rows with delta 0.
3. `UPDATE item SET quantity = ..., updated_at = ? FROM json_each(?)` with `+item.user_id = ?`.

All three filter by `userId`. The order matters: 2 reads the old quantity. A mode parameter or two SQL variants cover "Add" and "Set".

- Send it through the D1 client (`env.DB.batch` of prepared statements) or Drizzle query builders, not `db.run(sql)`. Whether the builders can express these exact statements is `unverified`.
- Deduplicate by **resolved item id**, not only by input text. Two rows can resolve to one Item, and then `UPDATE ... FROM` uses one of them, [arbitrarily](https://www.sqlite.org/lang_update.html#update_from), while statement 2 writes two movements.
- A Bead that gets an Item elsewhere between matching and the batch hits `item_user_bead_uq`: the whole batch rolls back. Map it to `conflict`.
- Keep each JSON parameter under 2 MB. The compact shapes above are about 0.4 MB. Full item rows built in JS for 5 000 new items could pass 2 MB and would need chunking.
- Test the plan: assert `meta.rows_read` stays linear, or a later edit brings the quadratic join back unnoticed in small fixtures.

## Consequences for ADR 0007

- `addToStock` per row does not fit: each call makes several queries (50 Free / 1000 Paid per invocation) and commits on its own, so it breaks all-or-nothing.
- `addToStock` also copies the photo in R2 (`copyImage`: one get, one put). R2 is outside the D1 transaction, and 5 000 copies are 10,000 internal subrequests. Recommended: imported Items get no photo (`image_key` null). Sharing the Bead's key is unsafe, because deleting either photo deletes the object.

## Unknown

- Free or Paid. On Free, 10 ms CPU for parsing 256 KiB, matching 5 000 rows and generating ids is at risk (`unverified`, not measured). Rows written fit the daily 100,000 once or a few times (20,000 to 50,000 per maximal import).
- Production timings and query plan.

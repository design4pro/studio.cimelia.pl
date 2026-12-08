import { sql, type SQL, type SQLWrapper } from "drizzle-orm";

/** True when `test` holds for the message of `e` or of one of its causes: Drizzle wraps the D1 error in `cause`. */
function someMessage(e: unknown, test: (message: string) => boolean) {
  let cur: unknown = e;
  for (let depth = 0; cur instanceof Error && depth < 5; depth++) {
    if (test(cur.message)) return true;
    cur = cur.cause;
  }
  return false;
}

/** True for a SQLite UNIQUE constraint failure. With `column` (e.g. "item.bead_id"), only one that names that column. */
export function isUniqueViolation(e: unknown, column?: string) {
  return someMessage(e, (message) => {
    const m = /UNIQUE constraint failed:?([^\n]*)/i.exec(message);
    return m !== null && (!column || m[1].includes(column));
  });
}

/** True for a SQLite FOREIGN KEY constraint failure (a row the write points at is gone). */
export function isForeignKeyViolation(e: unknown) {
  return someMessage(e, (message) => /FOREIGN KEY constraint failed/i.test(message));
}

/** True for a SQLite NOT NULL constraint failure on `column` (e.g. "item.name"). */
export function isNotNullViolation(e: unknown, column: string) {
  return someMessage(e, (message) => /NOT NULL constraint failed: ([\w.]+)/i.exec(message)?.[1] === column);
}

/** Escapes `\`, `%` and `_` for a LIKE pattern used with `escape '\'`, so user text is matched literally. */
export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * True when `matches`, a test of the Palette entry `p.value`, holds for an entry of `palette` or of any Palette in
 * `colorways` (ADR 0008). Each of the two is JSON text or its `design` column; `colorways` may be null.
 */
export const anyPaletteEntry = (palette: unknown, colorways: unknown, matches: SQL) => sql`(
  exists (select 1 from json_each(${palette}) p where ${matches})
  or exists (select 1 from json_each(${colorways}) c, json_each(c.value, '$.palette') p where ${matches})
)`;

/** The rule of `countedStock`, written once for its two forms. */
const countedWith = <Q, R>(tag: (strings: TemplateStringsArray, ...values: Q[]) => R, q: Q) =>
  tag`case when abs(${q}) = 9e999 then 0 else ${q} end`;

/**
 * The stock as a movement counts from it. A stored infinity (the old inputs could write one) is no amount of anything,
 * so it counts as 0, and the movement that repairs it keeps a finite delta.
 */
export const countedStock = (quantity: SQLWrapper) => countedWith(sql<number>, quantity);

/** `countedStock` as SQL text, for the statements written by hand (Stock import). */
export const countedStockText = (quantity: string) => countedWith(String.raw, quantity);

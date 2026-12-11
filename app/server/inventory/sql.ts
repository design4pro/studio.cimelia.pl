import { sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { stripControls } from "~/lib/beading/palette";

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

/** The code points `stripControls` drops that a SQLite text can hold: C0 (without NUL, which ends a text there) and C1. */
const CONTROL_CODES = [...Array.from({ length: 31 }, (_, i) => i + 1), ...Array.from({ length: 33 }, (_, i) => i + 0x7f)];

/** SQL: `text` without control characters, as `stripControls` leaves it. */
const withoutControls = (text: SQLWrapper): SQL =>
  CONTROL_CODES.reduce<SQL>((acc, code) => sql`replace(${acc}, char(${sql.raw(String(code))}), '')`, sql`${text}`);

/**
 * `column` as an Item stores a brand or code (without control characters, trimmed, null when blank), as SQL text for
 * the statements written by hand (Stock import copies them from a Bead, which may be a row from before ADR 0009).
 */
export const storedItemText = (column: string) =>
  `nullif(trim(${CONTROL_CODES.reduce((acc, code) => `replace(${acc}, char(${code}), '')`, column)}), '')`;

/** SQL: `text` holds a control character. A glob, so the rows that hold none are not run through `withoutControls`. */
const hasControls = (text: SQLWrapper): SQL =>
  sql`${text} glob ('*[' || char(1) || '-' || char(31) || char(127) || '-' || char(159) || ']*')`;

/**
 * SQL: `column` is `wanted`, ignoring ASCII case. A Bead's brand and code are stored without control characters
 * (ADR 0009), but rows from before are not backfilled, so such a row is compared without them too: the one rule of
 * brand + code matching is the stripped text on both sides. `wanted` is already stripped and lower case.
 */
export function sameText(column: SQLWrapper, wanted: SQLWrapper): SQL {
  return sql`(lower(${column}) = ${wanted} or (${hasControls(column)} and lower(${withoutControls(column)}) = ${wanted}))`;
}

/**
 * SQL conditions for a Bead row with this brand + code, compared by `sameText` on the stripped, lower case input. A
 * brand that is blank once stripped is no condition, like no brand.
 */
export function brandAndCode(columns: { brand: SQLWrapper; code: SQLWrapper }, rawCode: string, rawBrand?: string | null): SQL[] {
  const wanted = (raw: string) => sql`${stripControls(raw).toLowerCase()}`;
  const conds = [sameText(columns.code, wanted(rawCode))];
  if (rawBrand && stripControls(rawBrand)) conds.push(sameText(columns.brand, wanted(rawBrand)));
  return conds;
}

/**
 * True when an update posts a brand or code as it is stored, compared without control characters: an edit form posts
 * both every time, already stripped, so a row from before that holds them gets them back equal once stripped. That is
 * no change: an update leaves the column out of the write (no backfill) and does not refuse the row for a stripped twin
 * made since.
 */
export function repostsStoredText(posted: string | null | undefined, stored: string | null) {
  return posted !== undefined && (posted === null ? stored === null : stored !== null && stripControls(stored) === posted);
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

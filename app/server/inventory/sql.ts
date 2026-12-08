/**
 * True for a SQLite UNIQUE constraint failure, also when Drizzle wraps the D1 error in `cause`.
 * With `column` (e.g. "item.bead_id"), only a failure that names that column.
 */
export function isUniqueViolation(e: unknown, column?: string) {
  let cur: unknown = e;
  for (let depth = 0; cur instanceof Error && depth < 5; depth++) {
    const m = /UNIQUE constraint failed:?([^\n]*)/i.exec(cur.message);
    if (m && (!column || m[1].includes(column))) return true;
    cur = cur.cause;
  }
  return false;
}

/** True for a SQLite FOREIGN KEY constraint failure (a row the write points at is gone), also when Drizzle wraps the D1 error in `cause`. */
export function isForeignKeyViolation(e: unknown) {
  let cur: unknown = e;
  for (let depth = 0; cur instanceof Error && depth < 5; depth++) {
    if (/FOREIGN KEY constraint failed/i.test(cur.message)) return true;
    cur = cur.cause;
  }
  return false;
}

/** True for a SQLite NOT NULL constraint failure on `column` (e.g. "item.name"), also when Drizzle wraps the D1 error in `cause`. */
export function isNotNullViolation(e: unknown, column: string) {
  let cur: unknown = e;
  for (let depth = 0; cur instanceof Error && depth < 5; depth++) {
    const m = /NOT NULL constraint failed: ([\w.]+)/i.exec(cur.message);
    if (m?.[1] === column) return true;
    cur = cur.cause;
  }
  return false;
}

/** Escapes `\`, `%` and `_` for a LIKE pattern used with `escape '\'`, so user text is matched literally. */
export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

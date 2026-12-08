/**
 * The constraint helpers of `app/server/inventory/sql.ts`: Drizzle wraps the D1 error in `cause`, so each one
 * reads the whole chain. What they match is what the services map to `conflict`, `duplicate` and `not_found`.
 */
import { describe, expect, it } from "vitest";
import { isForeignKeyViolation, isNotNullViolation, isUniqueViolation } from "~/server/inventory/sql";

/** `Failed query: …` on the outside, the D1 message on the inside, as Drizzle throws it. */
const wrapped = (inner: string) => new Error("Failed query: insert into …", { cause: new Error(inner) });

describe("isForeignKeyViolation", () => {
  it("matches a plain error and one wrapped by Drizzle", () => {
    expect(isForeignKeyViolation(new Error("FOREIGN KEY constraint failed"))).toBe(true);
    expect(isForeignKeyViolation(wrapped("D1_ERROR: FOREIGN KEY constraint failed: SQLITE_CONSTRAINT"))).toBe(true);
  });

  it("matches whatever the letter case of the message", () => {
    expect(isForeignKeyViolation(new Error("foreign key constraint failed"))).toBe(true);
  });

  it("does not match a unique violation, another error or a value that is not an error (near misses)", () => {
    expect(isForeignKeyViolation(wrapped("UNIQUE constraint failed: item.bead_id"))).toBe(false);
    expect(isForeignKeyViolation(new Error("FOREIGN KEY mismatch"))).toBe(false);
    expect(isForeignKeyViolation("FOREIGN KEY constraint failed")).toBe(false);
    expect(isForeignKeyViolation(null)).toBe(false);
  });

  it("gives up on a chain that never ends", () => {
    const loop = new Error("loop");
    loop.cause = loop;
    expect(isForeignKeyViolation(loop)).toBe(false);
  });
});

describe("isUniqueViolation", () => {
  it("matches any unique failure, and with a column only a failure that names it", () => {
    const e = wrapped("UNIQUE constraint failed: design_deduction.design_id");
    expect(isUniqueViolation(e)).toBe(true);
    expect(isUniqueViolation(e, "design_deduction.design_id")).toBe(true);
    expect(isUniqueViolation(e, "item.bead_id")).toBe(false);
  });

  it("does not match a foreign key violation (near miss)", () => {
    expect(isUniqueViolation(wrapped("FOREIGN KEY constraint failed"))).toBe(false);
  });
});

describe("isNotNullViolation", () => {
  it("matches a failure on the named column, wrapped by Drizzle or not", () => {
    expect(isNotNullViolation(new Error("D1_ERROR: NOT NULL constraint failed: item.name: SQLITE_CONSTRAINT"), "item.name")).toBe(true);
    expect(isNotNullViolation(wrapped("NOT NULL constraint failed: item.name"), "item.name")).toBe(true);
  });

  it("does not match another column, a longer name or another constraint (near misses)", () => {
    expect(isNotNullViolation(new Error("NOT NULL constraint failed: item.quantity"), "item.name")).toBe(false);
    expect(isNotNullViolation(new Error("NOT NULL constraint failed: item.name_pl"), "item.name")).toBe(false);
    expect(isNotNullViolation(new Error("NOT NULL constraint failed: bead.name"), "item.name")).toBe(false);
    expect(isNotNullViolation(new Error("UNIQUE constraint failed: item.name"), "item.name")).toBe(false);
    expect(isNotNullViolation("NOT NULL constraint failed: item.name", "item.name")).toBe(false);
  });
});

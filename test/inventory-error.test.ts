import { describe, expect, it } from "vitest";
import { INVENTORY_ERROR_STATUS, toHttp, toMcp } from "~/server/inventory-error";
import { InventoryError } from "~/server/inventory";

type Code = InventoryError["code"];

// Typed as a Record over every code: a new code without a row here fails typecheck.
const EXPECTED: Record<Code, number> = {
  not_found: 404,
  invalid: 400,
  insufficient_stock: 400,
  duplicate: 409,
  already_linked: 409,
  in_use: 409,
  conflict: 409,
  limit: 409,
  unreadable_stock: 409,
  // ADR 0009: the editor's save queue reads 413 as "Design is too large to save", not as the 409 conflict dialog.
  too_large: 413,
};
const CODES = Object.keys(EXPECTED) as Code[];

describe("InventoryError -> HTTP", () => {
  it("the status map covers exactly the known codes", () => {
    expect(Object.keys(INVENTORY_ERROR_STATUS).sort()).toEqual([...CODES].sort());
  });

  it.each(CODES)("%s maps to its status and a { error: code } body", (code) => {
    expect(INVENTORY_ERROR_STATUS[code]).toBe(EXPECTED[code]);
    const res = toHttp(new InventoryError(code, "boom"));
    expect(res.status).toBe(EXPECTED[code]);
    expect(res.body).toEqual({ error: code });
    expect("field" in res.body).toBe(false);
    expect("fields" in res.body).toBe(false);
  });

  it("includes field when set", () => {
    expect(toHttp(new InventoryError("invalid", "Category not found", "categoryId"))).toEqual({
      status: 400,
      body: { error: "invalid", field: "categoryId" },
    });
  });

  it("includes field and fields when both are set", () => {
    const fields = { name: ["Too small"], unit: ["Required", "Bad"] };
    expect(toHttp(new InventoryError("invalid", "Invalid input", "name", fields))).toEqual({
      status: 400,
      body: { error: "invalid", field: "name", fields },
    });
  });
});

describe("InventoryError -> MCP tool result", () => {
  it.each(CODES)("%s becomes an isError result carrying the message", (code) => {
    expect(toMcp(new InventoryError(code, "Something went wrong"))).toEqual({
      isError: true,
      content: [{ type: "text", text: "Something went wrong" }],
    });
  });

  it("a message with a field but no fields stays the plain message", () => {
    expect(toMcp(new InventoryError("invalid", "Category not found", "categoryId")).content[0].text).toBe("Category not found");
  });

  it("lists every failing field when fields is set", () => {
    const e = new InventoryError("invalid", "Invalid input", "name", { name: ["Too small", "Bad"], unit: ["Required"] });
    expect(toMcp(e)).toEqual({
      isError: true,
      content: [{ type: "text", text: "Invalid input: name: Too small, Bad; unit: Required" }],
    });
  });
});

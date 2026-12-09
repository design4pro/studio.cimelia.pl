import type { InventoryError } from "./inventory";

type Code = InventoryError["code"];

/**
 * The one table from an `InventoryError` code to an HTTP status, shared by the UI routes and the MCP guard.
 * `Record<Code, number>`: a new code without a row here fails typecheck.
 */
export const INVENTORY_ERROR_STATUS: Record<Code, number> = {
  not_found: 404,
  invalid: 400,
  insufficient_stock: 400,
  duplicate: 409,
  already_linked: 409,
  in_use: 409,
  conflict: 409,
  limit: 409,
  unreadable_stock: 409,
  too_large: 413,
};

/** The status and JSON body a route answers with. `field` and `fields` are present only when the error has them. */
export function toHttp(e: InventoryError) {
  const body: { error: Code; field?: string; fields?: Record<string, string[]> } = { error: e.code };
  if (e.field !== undefined) body.field = e.field;
  if (e.fields !== undefined) body.fields = e.fields;
  return { status: INVENTORY_ERROR_STATUS[e.code], body };
}

/** The MCP tool result for a refused call: an `isError` result, not a JSON-RPC error. */
export function toMcp(e: InventoryError) {
  // A refused input names every failing field, like the SDK's own validation message does.
  const text = e.fields
    ? `Invalid input: ${Object.entries(e.fields)
        .map(([field, msgs]) => `${field}: ${msgs.join(", ")}`)
        .join("; ")}`
    : e.message;
  return { isError: true as const, content: [{ type: "text" as const, text }] };
}

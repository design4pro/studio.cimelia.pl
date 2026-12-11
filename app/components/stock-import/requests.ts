// The dialog's requests to `POST /stock-import` (spec #76, ADR 0007). Every rule about the rows is on the server.
import type { StockImportInput } from "~/lib/schemas";
import { stockImportBody, type StockImportIntent } from "~/lib/stock-import";
import { capOf, type UserCap } from "~/lib/user-caps";
import type { StockImportPreview, StockImportResult } from "~/server/inventory/stock-import";

type Refused = "too_large" | "invalid" | "failed";
export type PreviewResult = { ok: true; preview: StockImportPreview } | { ok: false; reason: Refused };
/**
 * `conflict`: the stock changed under the apply, nothing was written. A cap's name: the apply would pass that per-user
 * cap, nothing was written. `failed`: no way to tell what was written.
 */
export type ApplyResult = { ok: true; result: StockImportResult } | { ok: false; reason: Refused | "conflict" | UserCap };

type Answer = { reason: Refused } | { status: number; ok: boolean; body: unknown };

/** Posts the rows with `send` (fetch): the answer's status and JSON body, or why there is none. */
async function post(intent: StockImportIntent, input: StockImportInput, send: typeof fetch): Promise<Answer> {
  try {
    const res = await send("/stock-import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: stockImportBody(intent, input),
    });
    if (res.status === 413) return { reason: "too_large" };
    if (res.status === 400) return { reason: "invalid" };
    return { status: res.status, ok: res.ok, body: await res.json() };
  } catch {
    // A network failure, or an answer that is not JSON (a sign-in page): neither is a refusal of the list.
    return { reason: "failed" };
  }
}

/** The preview of the rows, or why there is none. */
export async function requestStockPreview(input: StockImportInput, send: typeof fetch = fetch): Promise<PreviewResult> {
  const answer = await post("preview", input, send);
  if ("reason" in answer) return { ok: false, reason: answer.reason };
  const preview = answer.body as Partial<StockImportPreview>;
  if (answer.ok && Array.isArray(preview.rows) && preview.counts) return { ok: true, preview: preview as StockImportPreview };
  return { ok: false, reason: "failed" };
}

/** What applying the rows did, or why it is not known to have been done. */
export async function requestStockApply(input: StockImportInput, send: typeof fetch = fetch): Promise<ApplyResult> {
  const answer = await post("apply", input, send);
  if ("reason" in answer) return { ok: false, reason: answer.reason };
  if (answer.status === 409) return { ok: false, reason: capOf(answer.body) ?? "conflict" };
  const result = answer.body as Partial<StockImportResult>;
  if (answer.ok && typeof result.changed === "number" && Array.isArray(result.unmatched)) {
    return { ok: true, result: result as StockImportResult };
  }
  return { ok: false, reason: "failed" };
}

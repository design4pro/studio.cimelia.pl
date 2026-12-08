// The dialog's request to `POST /stock-import` (spec #76, ADR 0007). Every rule about the rows is on the server.
import type { StockImportInput } from "~/lib/schemas";
import { stockImportBody } from "~/lib/stock-import";
import type { StockImportPreview } from "~/server/inventory/stock-import";

export type PreviewResult = { ok: true; preview: StockImportPreview } | { ok: false; reason: "too_large" | "invalid" | "failed" };

/** Sends the rows with `send` (fetch), and returns the preview or why there is none. */
export async function requestStockPreview(input: StockImportInput, send: typeof fetch = fetch): Promise<PreviewResult> {
  try {
    const res = await send("/stock-import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: stockImportBody("preview", input),
    });
    if (res.status === 413) return { ok: false, reason: "too_large" };
    if (res.status === 400) return { ok: false, reason: "invalid" };
    const answer = (await res.json()) as Partial<StockImportPreview>;
    if (res.ok && Array.isArray(answer.rows) && answer.counts) return { ok: true, preview: answer as StockImportPreview };
  } catch {
    // A network failure, or an answer that is not JSON (a sign-in page): neither is a refusal of the list.
  }
  return { ok: false, reason: "failed" };
}

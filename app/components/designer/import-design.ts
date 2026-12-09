// The browser's half of the Design file import (spec #42): read the chosen file and post it as compact JSON to
// `POST /designs/import`. Every rule about the file is on the server; this only keeps a file that cannot pass from being
// read or sent at all, and says why the answer was a refusal.
import { DESIGN_FILE_MAX_BYTES } from "~/lib/design-file-limit";
import { DESIGN_SIZE_FIELD } from "~/lib/design-save-limit";
import type { UnmatchedColour } from "~/server/inventory/designs";

/**
 * A chosen file larger than this is not read: a Design file is compact JSON of at most `DESIGN_FILE_MAX_BYTES`, and a
 * file saved with indentation can be several times that before it is compacted.
 */
export const MAX_FILE_BYTES = 1024 * 1024;

export type ImportResult =
  | { ok: true; id: string; unmatched: UnmatchedColour[] }
  | {
      ok: false;
      /**
       * `invalid`: the server's `message` says what is wrong with the file. `limit`: 500 designs. `too_large`: the file is
       * over the size limit of a Design file. `design_too_large`: the Design it makes would be over the Design size cap.
       */
      reason: "not_json" | "too_large" | "design_too_large" | "invalid" | "limit" | "failed";
      message?: string;
    };

const failed = (reason: Exclude<ImportResult, { ok: true }>["reason"], message?: string): ImportResult => ({
  ok: false,
  reason,
  ...(message ? { message } : {}),
});

const isUnmatched = (v: unknown): v is UnmatchedColour =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as UnmatchedColour).symbol === "string" &&
  typeof (v as UnmatchedColour).label === "string" &&
  typeof (v as UnmatchedColour).hex === "string";

/** Reads `file`, sends it as compact JSON with `send` (fetch), and returns the new design or the reason it was refused. */
export async function importDesignFile(file: Pick<File, "size" | "text">, send: typeof fetch = fetch): Promise<ImportResult> {
  if (file.size > MAX_FILE_BYTES) return failed("too_large");
  let body: string;
  try {
    body = JSON.stringify(JSON.parse(await file.text()));
  } catch {
    return failed("not_json");
  }
  if (new TextEncoder().encode(body).byteLength > DESIGN_FILE_MAX_BYTES) return failed("too_large");
  try {
    const res = await send("/designs/import", { method: "POST", headers: { "content-type": "application/json" }, body });
    if (res.status === 413) {
      // The file under the limit can still make a Design over the cap (ADR 0009): the service says so with `DESIGN_SIZE_FIELD`.
      const refusal = (await res.json().catch(() => null)) as { field?: unknown } | null;
      return failed(refusal?.field === DESIGN_SIZE_FIELD ? "design_too_large" : "too_large");
    }
    if (res.status === 409) return failed("limit");
    const answer = (await res.json()) as { id?: unknown; unmatched?: unknown; message?: unknown };
    if (res.status === 400) return failed("invalid", typeof answer.message === "string" ? answer.message : undefined);
    if (res.ok && typeof answer.id === "string" && Array.isArray(answer.unmatched) && answer.unmatched.every(isUnmatched)) {
      return { ok: true, id: answer.id, unmatched: answer.unmatched };
    }
  } catch {
    // A network failure, or an answer that is not JSON (a sign-in page): neither is a refusal of the file.
  }
  return failed("failed");
}

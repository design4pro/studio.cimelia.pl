// The editor's calls to /designs/:id/reference-image (spec #60 decision U2, ticket #61). A plain `fetch`, not a
// fetcher: a fetcher posts to the `.data` path, which keeps the 64 KB body cap. Every rule about the picture is on the
// server; this only says why the answer was a refusal.
import type { ReferencePlacement } from "~/lib/beading/reference-image";

export type ReferenceResult = "ok" | "too_large" | "not_image" | "failed";

const path = (designId: string) => `/designs/${designId}/reference-image`;

async function call(url: string, init: RequestInit, send: typeof fetch): Promise<ReferenceResult> {
  try {
    const res = await send(url, init);
    if (res.status === 413) return "too_large";
    const answer = (await res.json()) as { ok?: unknown; error?: unknown };
    if (res.ok && answer.ok === true) return "ok";
    return answer.error === "not_image" ? "not_image" : "failed";
  } catch {
    // A network failure, or an answer that is not JSON (a sign-in page).
    return "failed";
  }
}

/** Sets or replaces the design's Reference image with `jpeg`, lying at `placement`. */
export function uploadReference(
  designId: string,
  jpeg: Blob,
  placement: ReferencePlacement,
  send: typeof fetch = fetch,
): Promise<ReferenceResult> {
  const form = new FormData();
  form.set("x", String(placement.x));
  form.set("y", String(placement.y));
  form.set("scale", String(placement.scale));
  form.set("image", jpeg, "reference.jpg");
  return call(path(designId), { method: "POST", body: form }, send);
}

export function removeReference(designId: string, send: typeof fetch = fetch): Promise<ReferenceResult> {
  return call(path(designId), { method: "DELETE" }, send);
}

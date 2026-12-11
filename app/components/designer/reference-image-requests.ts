// The editor's calls to /designs/:id/reference-image and its /placement (spec #60 decisions 10 and U2, tickets #61 and
// #65). A plain `fetch`, not a fetcher: a fetcher posts to the `.data` path, which keeps the 64 KB body cap, and a
// placement save must not reload the editor's data. Every rule about the picture is on the server; this only says why
// the answer was a refusal.
import type { ReferencePlacement, ReferenceSettings } from "~/lib/beading/reference-image";
import { capOf } from "~/lib/user-caps";

/** `image_cap`: the user has as many images as one account can. */
export type ReferenceResult = "ok" | "too_large" | "not_image" | "image_cap" | "failed";

const path = (designId: string) => `/designs/${designId}/reference-image`;

async function call(url: string, init: RequestInit, send: typeof fetch): Promise<ReferenceResult> {
  try {
    const res = await send(url, init);
    if (res.status === 413) return "too_large";
    const answer = (await res.json()) as { ok?: unknown; error?: unknown };
    if (res.ok && answer.ok === true) return "ok";
    if (capOf(answer) === "images") return "image_cap";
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

/** `refused`: sending the same again cannot help (the picture is gone, or the settings are wrong). */
export type PlacementResult = "ok" | "refused" | "failed";

/** Saves the image's place, scale, opacity and lock (decision 10). `keepalive` is for a page that is going away. */
export async function saveReferencePlacement(
  designId: string,
  settings: ReferenceSettings,
  send: typeof fetch = fetch,
  { keepalive }: { keepalive?: boolean } = {},
): Promise<PlacementResult> {
  try {
    const res = await send(`${path(designId)}/placement`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(settings),
      keepalive,
    });
    if (res.status === 400 || res.status === 404) return "refused";
    const answer = (await res.json()) as { ok?: unknown };
    return res.ok && answer.ok === true ? "ok" : "failed";
  } catch {
    return "failed";
  }
}

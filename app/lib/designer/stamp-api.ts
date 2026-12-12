// The editor's calls to the Stamp routes (/stamps). Plain `fetch`, like autosave, so no page loader runs again.
import type { PickerBead } from "~/components/designer/types";
import type { StampView } from "~/server/inventory/stamps";
import type { StampDraft } from "./stamp-cut";

/** A Stamp as the routes answer it: the fields of `StampView` the editor reads. */
export type LibraryStamp = Pick<StampView, "id" | "name" | "stitch" | "drop" | "cols" | "rows" | "cells" | "fromFringe" | "colors">;

/** A refused or failed call. `answer` is the route's JSON body, null when there is none (offline, signed out). */
export class StampRequestError extends Error {
  constructor(
    readonly status: number,
    readonly answer: unknown,
  ) {
    super("stamp request failed");
  }
}

async function send<T>(url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(
      url,
      body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
    );
  } catch {
    throw new StampRequestError(0, null);
  }
  // Signed out, the route redirects to /login, which `fetch` follows to a page.
  const json: unknown = res.redirected ? null : await res.json().catch(() => null);
  if (!res.ok || json === null) throw new StampRequestError(res.status, json);
  return json as T;
}

const stampUrl = (id: string) => `/stamps/${encodeURIComponent(id)}`;

export const listStamps = async ({ stitch, drop }: { stitch: string; drop: number }) =>
  (await send<{ stamps: LibraryStamp[] }>(`/stamps?${new URLSearchParams({ stitch, drop: String(drop) })}`)).stamps;

/** One Stamp to place, with the Beads of its colours that are still there. */
export const readStamp = (id: string) => send<{ stamp: LibraryStamp; beads: PickerBead[] }>(stampUrl(id));

export const createStamp = async (name: string, draft: StampDraft) =>
  (await send<{ stamp: LibraryStamp }>("/stamps", { name, ...draft })).stamp;

export const renameStamp = async (id: string, name: string) =>
  (await send<{ stamp: LibraryStamp }>(stampUrl(id), { intent: "rename", name })).stamp;

export const deleteStamp = async (id: string) => void (await send(stampUrl(id), { intent: "delete" }));

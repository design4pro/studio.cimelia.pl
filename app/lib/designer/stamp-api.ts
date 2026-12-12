// The editor's calls to the Stamp routes (/stamps). Plain `fetch`, like autosave, so no page loader runs again.
import type { StampColor } from "~/lib/beading/stamp";
import type { StampDraft } from "./stamp-cut";
import type { StampShape } from "./stamp-preview";

/** A Stamp as the routes answer it (`StampView`, the fields the editor reads). */
export type LibraryStamp = StampShape & { id: string; name: string; colors: StampColor[] };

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

export const createStamp = async (name: string, draft: StampDraft) =>
  (await send<{ stamp: LibraryStamp }>("/stamps", { name, ...draft })).stamp;

export const renameStamp = async (id: string, name: string) =>
  (await send<{ stamp: LibraryStamp }>(stampUrl(id), { intent: "rename", name })).stamp;

export const deleteStamp = async (id: string) => void (await send(stampUrl(id), { intent: "delete" }));

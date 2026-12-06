import type { RouterContextProvider } from "react-router";
import { InventoryError } from "./inventory";
import { toHttp } from "./inventory-error";
import { readBounded } from "./read-bounded";
import { requireUser } from "./session";

const tooLarge = () => Response.json({ error: "too_large" }, { status: 413 });

/**
 * The text of a JSON body, parsed, for an action built with `jsonAction`. Reads chunk by chunk and stops at `limit`
 * bytes, and never reads at all when `content-length` already says it is over. Throws the answer when it refuses:
 * 413 `too_large` over the limit, 400 `invalid` for broken JSON. An empty body is broken JSON, so a caller that sends
 * none sends `{}`.
 */
export async function readJsonBody(request: Request, limit: number): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > limit) throw tooLarge();
  const text = await readBounded(request, limit);
  if (text === null) throw tooLarge();
  try {
    return JSON.parse(text);
  } catch {
    throw Response.json({ error: "invalid" }, { status: 400 });
  }
}

export type DesignActionArgs = {
  request: Request;
  params: { id: string };
  context: Readonly<RouterContextProvider>;
};

/**
 * The action of a resource route that changes a design's data from a plain `fetch` or fetcher (the Deduction, its Undo,
 * the shopping list's "add Shortfalls", Bead Mode Progress). One place for what they share, in this order:
 * - signed-in user (`requireUser`; the handler gets `userId` and never takes one from the request),
 * - POST only, else 405,
 * - `application/json` only, else 415, and the handler never runs. This is the cross-site guard (as in `design-save`):
 *   a form or text/plain POST from another page is not JSON, and a JSON POST from another origin needs a CORS preflight,
 *   which this app never grants outside /mcp and /.well-known. A caller with nothing to send posts `{}`.
 * - the handler's result as JSON; an `InventoryError` as its status and body (`toHttp`); a `Response` the handler
 *   throws (`readJsonBody`) as it is.
 */
export function jsonAction<R>(handler: (ctx: { userId: string; request: Request; params: { id: string } }) => Promise<R>) {
  return async ({ request, params, context }: DesignActionArgs): Promise<Response> => {
    const user = requireUser(context);
    if (request.method !== "POST") return Response.json({ error: "method_not_allowed" }, { status: 405, headers: { allow: "POST" } });
    const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (type !== "application/json") return Response.json({ error: "unsupported_media_type" }, { status: 415 });
    try {
      return Response.json(await handler({ userId: user.id, request, params }));
    } catch (e) {
      if (e instanceof Response) return e;
      if (e instanceof InventoryError) {
        const { status, body } = toHttp(e);
        return Response.json(body, { status });
      }
      throw e;
    }
  };
}

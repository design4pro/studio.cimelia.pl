import { env } from "cloudflare:workers";
import { ownsImage } from "~/server/images";
import { sessionContext } from "~/server/session";
import type { Route } from "./+types/images";

/** Serves item photos from R2, only to their owner. */
export async function loader({ params, context }: Route.LoaderArgs) {
  const session = context.get(sessionContext);
  const key = params["*"] ?? "";
  if (!session || !ownsImage(session.user.id, key)) return new Response("Not found", { status: 404 });
  const object = await env.IMAGES.get(key);
  if (!object) return new Response("Not found", { status: 404 });
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  headers.set("Cache-Control", "private, max-age=31536000, immutable");
  return new Response(object.body, { headers });
}

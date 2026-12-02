import { serveImage } from "~/server/images";
import { sessionContext } from "~/server/session";
import type { Route } from "./+types/images";

/** Serves item photos from R2, only to their owner. */
export async function loader({ params, context }: Route.LoaderArgs) {
  const session = context.get(sessionContext);
  return serveImage(session?.user.id ?? null, params["*"] ?? "");
}

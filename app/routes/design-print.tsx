// The Print page (spec #42, ticket #44) at /designs/:id/print, outside the app layout like /designs/:id/work, so the
// printout holds the pattern and nothing else. The loader reads, never writes. The markup lives in
// `app/components/print/`.
import { data, type ShouldRevalidateFunctionArgs } from "react-router";
import { PrintPage } from "~/components/print/print-page";
import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/design-print";

/** The design's name alone: Save as PDF suggests it as the file name (spec #42, Q12). */
export const meta: Route.MetaFunction = ({ loaderData }) => [{ title: loaderData?.design.name ?? "" }];

/**
 * The design, its Legend and the Start corner the word chart is read from, all from the one `designs.legend` read: a
 * design deleted while the page loads is a 404 like another user's, never a 500. Nothing is written: no save, no
 * Progress. Nothing of stock, a linked item or a Shortfall is read into the page: the service cuts the design, the
 * palette and the Legend rows down to what the printout shows.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  try {
    const { design, rows, corner } = await inventory(getDb(), user.id).designs.legend(params.id);
    return { design, legend: rows, corner };
  } catch (e) {
    if (e instanceof InventoryError && e.code === "not_found") throw data(null, { status: 404 });
    throw e;
  }
}

/** The sections and the paper are search params the page reads on its own: changing them loads nothing again. */
export function shouldRevalidate({ currentUrl, nextUrl, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  return currentUrl.pathname === nextUrl.pathname ? false : defaultShouldRevalidate;
}

export default function DesignPrint({ loaderData }: Route.ComponentProps) {
  return <PrintPage design={loaderData.design} legend={loaderData.legend} corner={loaderData.corner} />;
}

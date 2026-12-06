// The Print page (spec #42, ticket #44) at /designs/:id/print, outside the app layout like /designs/:id/work, so the
// printout holds the pattern and nothing else. The loader reads, never writes. The markup lives in
// `app/components/print/`.
import { data, type ShouldRevalidateFunctionArgs } from "react-router";
import { PrintPage } from "~/components/print/print-page";
import { designBeadGeometry } from "~/lib/beading/sizing";
import { toDesignStitch } from "~/lib/domain";
import { getDb } from "~/server/db/client";
import { inventory } from "~/server/inventory";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/design-print";

/** The design's name alone: Save as PDF suggests it as the file name (spec #42, Q12). */
export const meta: Route.MetaFunction = ({ loaderData }) => [{ title: loaderData?.design.name ?? "" }];

/**
 * The design, its Legend and the Start corner the word chart is read from. Another user's design is a 404. Nothing is
 * written: no save, no Progress. Nothing of stock, a linked item or a Shortfall is read into the page: the Legend rows
 * come from `designs.legend`, and the palette is cut down to what the cover's size and the charts need.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const inv = inventory(getDb(), user.id);
  const doc = await inv.designs.get(params.id);
  if (!doc) throw data(null, { status: 404 });
  const { rows, corner } = await inv.designs.legend(params.id);
  const geometry = designBeadGeometry({ beadSize: doc.beadSize, beadShape: doc.beadShape });
  return {
    design: {
      id: doc.id,
      name: doc.name,
      stitch: toDesignStitch(doc.stitch),
      cols: doc.cols,
      rows: doc.rows,
      grid: doc.grid,
      beadSize: doc.beadSize,
      beadShape: doc.beadShape,
      cord: doc.cord,
      claspMm: doc.claspMm,
      /** Palette order is the cell value: entry v is the colour of cells holding v. */
      palette: doc.palette.map((p) => ({
        symbol: p.symbol,
        hex: p.hex,
        label: p.label,
        code: p.kind === "bead" ? p.code : null,
        beadsPerGram: p.bead ? p.bead.geometry.beadsPerGram : geometry.beadsPerGram,
        lengthMm: p.bead?.geometry.lengthMm ?? null,
      })),
    },
    legend: rows,
    corner,
  };
}

/** The sections and the paper are search params the page reads on its own: changing them loads nothing again. */
export function shouldRevalidate({ currentUrl, nextUrl, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  return currentUrl.pathname === nextUrl.pathname ? false : defaultShouldRevalidate;
}

export default function DesignPrint({ loaderData }: Route.ComponentProps) {
  return <PrintPage design={loaderData.design} legend={loaderData.legend} corner={loaderData.corner} />;
}

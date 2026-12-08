// View types for the catalog screens. The geometry, stock, colour-sample and link-candidate shapes
// are aliases of the service and `beading` types (plan §3.8 "Prototype handover" point 2), so the
// views cannot drift from what the loaders return. A `BeadWithStock` satisfies `BeadListItem` and
// `BeadDetail`.
import type { BeadGeometry } from "~/lib/beading/geometry";
import type { ColorSample } from "~/lib/beading/color";
import type { BeadUnit, ColorFamily, ColorSource, Currency, Finish, Shape } from "~/lib/domain";
import type { BeadStock, LinkCandidate as ServiceLinkCandidate } from "~/server/inventory/beads";

export type { GeometryField } from "~/lib/beading/geometry";
export type { ColorSource } from "~/lib/domain";

export type BeadGeometryView = BeadGeometry;

/** The linked stock item, with its name for the stock panel. */
export type BeadStockView = BeadStock;

/** What the list (grid and table) needs. A `BeadWithStock` satisfies it. */
export type BeadListItem = {
  id: string;
  name: string;
  brand: string | null;
  series: string | null;
  manufacturerCode: string | null;
  shape: Shape | null;
  sizeLabel: string | null;
  finish: Finish | null;
  colorName: string | null;
  colorFamily: ColorFamily | null;
  colorHex: string | null;
  imageKey: string | null;
  packageSize: number | null;
  unit: BeadUnit;
  archivedAt: Date | null;
  stock: BeadStockView | null;
  geometry: BeadGeometryView;
};

/** What the detail page needs. A `BeadWithStock` satisfies it. */
export type BeadDetail = BeadListItem & {
  material: string | null;
  colorSource: ColorSource | null;
  diameterMm: number | null;
  lengthMm: number | null;
  holeMm: number | null;
  beadsPerGram: number | null;
  price: number | null;
  currency: Currency | null;
  supplier: string | null;
  sourceUrl: string | null;
  notes: string | null;
  swatchMadeAt: Date | null;
};

export type CatalogFacets = { brands: string[]; sizes: string[] };

export type ColorSampleView = ColorSample;
/** `sampleImageColor` from `~/lib/beading/sample-image.client` fits this. */
export type ColorSampler = (src: string) => Promise<ColorSampleView | null>;

/** An item without a bead link, offered in "Link existing item". */
export type LinkCandidate = ServiceLinkCandidate;

/** Result the `addToStock` action returns to the fetcher (plan §3.8). */
export type AddToStockResult = { itemId: string; created: boolean } | { error: string };

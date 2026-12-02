// View types for the catalog screens. They mirror the plan's service types
// (docs/plans/bead-designer-phase-1-catalog.md §3.2, §3.3, §3.5), so a real
// `BeadWithStock` from `beads.search` / `beads.get` can be passed straight in.
// When `~/lib/beading/geometry` and `~/server/db/schema` export the real types,
// the implementer can alias these to them.
import type { ColorFamily, Currency, Finish, Shape, Unit } from "~/lib/domain";

export type GeometryField = "diameterMm" | "lengthMm" | "holeMm" | "beadsPerGram";

export type BeadGeometryView = {
  diameterMm: number | null;
  lengthMm: number | null;
  holeMm: number | null;
  beadsPerGram: number | null;
  source: Record<GeometryField, "custom" | "default" | "none">;
  match: "line" | "generic" | "none";
  ranges: Partial<Record<GeometryField, [number, number]>>;
  uncertain: GeometryField[];
};

/** `BeadStock` from the plan, plus the item's name for the detail page (see the return note: data gap). */
export type BeadStockView = {
  itemId: string;
  quantity: number;
  unit: Unit;
  lowStock: boolean;
  archived: boolean;
  itemName?: string;
};

export type ColorSource = "photo" | "manual";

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
  unit: "g" | "pcs";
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
};

export type CatalogFacets = { brands: string[]; sizes: string[] };

/** Same shape as `ColorSample` in `~/lib/beading/color`. */
export type ColorSampleView = { hex: string; alternatives: string[]; usedPixels: number };
/** `sampleImageColor` from `~/lib/beading/sample-image.client` fits this. */
export type ColorSampler = (src: string) => Promise<ColorSampleView | null>;

/** An item without a bead link, offered in "Link existing item". */
export type LinkCandidate = { id: string; name: string; manufacturerCode: string | null; imageKey: string | null };

/** Result the `addToStock` action returns to the fetcher (plan §3.8). */
export type AddToStockResult = { itemId: string; created: boolean } | { error: string };

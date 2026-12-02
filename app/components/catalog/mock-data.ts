// DESIGN MOCK. Loader-shaped sample data so the catalog screens render before the service exists.
// The implementer deletes this file when the routes get their loaders and actions (plan step 12).
import type { BeadDetail, BeadGeometryView, CatalogFacets, ColorSampler, LinkCandidate } from "./types";
import type { CatalogListViewProps } from "./catalog-list-view";

const def = (d: number, h: number, hole: number, bpg: number, extra: Partial<BeadGeometryView> = {}): BeadGeometryView => ({
  diameterMm: d,
  lengthMm: h,
  holeMm: hole,
  beadsPerGram: bpg,
  source: { diameterMm: "default", lengthMm: "default", holeMm: "default", beadsPerGram: "default" },
  match: "line",
  ranges: {},
  uncertain: [],
  ...extra,
});

const base = {
  brand: "TOHO",
  series: "Round",
  shape: "round" as const,
  imageKey: null,
  packageSize: 10,
  unit: "g" as const,
  archivedAt: null,
  stock: null,
  material: "Glass",
  colorSource: "photo" as const,
  diameterMm: null,
  lengthMm: null,
  holeMm: null,
  beadsPerGram: null,
  price: 4.3,
  currency: "PLN" as const,
  supplier: "Royal-Stone",
  sourceUrl: "https://royal-stone.pl/pl/products/toho-round-8-0-transparent-cobalt",
  notes: null,
};

export const MOCK_BEADS: BeadDetail[] = [
  { ...base, id: "b1", name: "Toho Round 8/0 Transparent Cobalt", manufacturerCode: "TR-08-8", sizeLabel: "8/0", finish: "transparent", colorName: "Cobalt", colorFamily: "blue", colorHex: "#1f3a93", imageKey: null, geometry: def(3, 2.5, 0.95, 42), stock: { itemId: "i1", quantity: 10, unit: "g", lowStock: false, archived: false, itemName: "Toho Round 8/0 Transparent Cobalt" } },
  { ...base, id: "b2", name: "Toho Round 11/0 Opaque Jet", manufacturerCode: "TR-11-49", sizeLabel: "11/0", finish: "opaque", colorName: "Jet", colorFamily: "black", colorHex: "#111111", geometry: def(2.2, 1.5, 0.75, 106), stock: { itemId: "i2", quantity: 3, unit: "g", lowStock: true, archived: false } },
  { ...base, id: "b3", name: "Toho Round 11/0 Opaque White", manufacturerCode: "TR-11-41", sizeLabel: "11/0", finish: "opaque", colorName: "White", colorFamily: "white", colorHex: "#f8f8f5", geometry: def(2.2, 1.5, 0.75, 106) },
  { ...base, id: "b4", brand: "Miyuki", series: "Delica", shape: "cylinder", name: "Miyuki Delica 11/0 Galvanized Gold", manufacturerCode: "DB-0031", sizeLabel: "11/0", finish: "galvanized", colorName: "24kt Gold Plated", colorFamily: "gold", colorHex: "#c9a646", packageSize: 5, geometry: def(1.6, 1.3, 0.8, 193), stock: { itemId: "i4", quantity: 0, unit: "g", lowStock: true, archived: false } },
  { ...base, id: "b5", brand: "Miyuki", name: "Miyuki Round 8/0 Silver-Lined Crystal", manufacturerCode: "8-1", sizeLabel: "8/0", finish: "silver-lined", colorName: "Crystal", colorFamily: "clear", colorHex: "#dfe4e6", geometry: def(3, 2.45, 1.1, 38, { ranges: { lengthMm: [2.2, 2.7] } }) },
  { ...base, id: "b6", name: "Toho Round 8/0 Transparent Rainbow Rosaline", manufacturerCode: "TR-08-165", sizeLabel: "8/0", finish: "ab", colorName: "Rosaline", colorFamily: "pink", colorHex: "#e7a1b5", geometry: def(3, 2.5, 0.95, 42) },
  { ...base, id: "b7", name: "Toho Round 6/0 Opaque Turquoise", manufacturerCode: "TR-06-55", sizeLabel: "6/0", finish: "opaque", colorName: "Turquoise", colorFamily: "teal", colorHex: "#2fb3b4", geometry: def(4, 3, 1.15, 17), archivedAt: new Date("2026-11-20") },
  { ...base, id: "b8", brand: "Miyuki", name: "Miyuki Round 11/0 Matte Opaque Moss", manufacturerCode: "11-2311", sizeLabel: "11/0", finish: "matte", colorName: "Moss", colorFamily: "green", colorHex: "#5c6b3a", geometry: { ...def(2, 1.36, 0.7, 109), diameterMm: 2.1, source: { diameterMm: "custom", lengthMm: "default", holeMm: "default", beadsPerGram: "default" } } },
  { ...base, id: "b9", brand: "Preciosa", series: null, name: "Preciosa Rocaille 10/0 Terra Intensive Red", manufacturerCode: null, sizeLabel: "10/0", finish: "opaque", colorName: "Red", colorFamily: "red", colorHex: null, imageKey: null, geometry: { ...def(0, 0, 0, 0), diameterMm: null, lengthMm: null, holeMm: null, beadsPerGram: null, match: "none", source: { diameterMm: "none", lengthMm: "none", holeMm: "none", beadsPerGram: "none" } } },
  { ...base, id: "b10", name: "Toho Round 15/0 Metallic Hematite", manufacturerCode: "TR-15-81", sizeLabel: "15/0", finish: "metallic", colorName: "Hematite", colorFamily: "gray", colorHex: "#4a4d52", geometry: def(1.5, 1, 0.4, 278, { ranges: { beadsPerGram: [269, 287] } }) },
];

export const MOCK_FACETS: CatalogFacets = { brands: ["Miyuki", "Preciosa", "TOHO"], sizes: ["6/0", "8/0", "10/0", "11/0", "15/0"] };

/** Applies the URL filters to the mock list. `?demo=empty` shows the empty catalog. */
export function mockCatalogList(params: URLSearchParams): CatalogListViewProps {
  if (params.get("demo") === "empty") return { beads: [], total: 0, facets: { brands: [], sizes: [] }, limit: 60 };
  const q = params.get("q")?.toLowerCase();
  const beads = MOCK_BEADS.filter((b) => {
    if (!params.get("showArchived") && b.archivedAt) return false;
    if (params.get("inStock") && !(b.stock && b.stock.quantity > 0 && !b.stock.archived)) return false;
    if (params.get("brand") && b.brand?.toLowerCase() !== params.get("brand")?.toLowerCase()) return false;
    for (const key of ["sizeLabel", "finish", "colorFamily"] as const) if (params.get(key) && b[key] !== params.get(key)) return false;
    if (q && ![b.name, b.manufacturerCode, b.brand, b.series, b.colorName].some((v) => v?.toLowerCase().includes(q))) return false;
    return true;
  });
  return { beads, total: beads.length, facets: MOCK_FACETS, limit: 60, archivedCount: MOCK_BEADS.filter((b) => b.archivedAt).length };
}

export const MOCK_LINK_CANDIDATES: LinkCandidate[] = [
  { id: "i10", name: "Toho 8/0 kobalt (stary zapas)", manufacturerCode: "TR-08-8", imageKey: null },
  { id: "i11", name: "Miyuki Delica DB-0010 Black", manufacturerCode: "DB-0010", imageKey: null },
];

/** Fake sampler: waits like the real canvas pass, then returns cobalt with alternatives. */
export const mockSampler: ColorSampler = async () => {
  await new Promise((r) => setTimeout(r, 700));
  return { hex: "#22409a", alternatives: ["#22409a", "#6d86c9", "#0f1d4d"], usedPixels: 2140 };
};

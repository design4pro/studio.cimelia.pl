import { z } from "zod";
import { resolveGeometry } from "~/lib/beading/geometry";
import { COLOR_FAMILIES, FINISHES, SHAPES } from "~/lib/domain";
import { beadFilterSchema, MAX_BRAND, MAX_QUERY, MAX_SIZE_LABEL, MAX_URL } from "~/lib/schemas";
import type { Bead } from "../db/schema";
import { importFromUrl } from "../import";
import type { Inventory } from "../inventory";
import type { BeadWithStock } from "../inventory/beads";

/**
 * MCP-facing filter for search_catalog: plain types with descriptions, parsed again with `beadFilterSchema`. The texts are
 * trimmed before their limit, as that schema trims.
 */
export const searchCatalogArgs = {
  query: z
    .string()
    .trim()
    .max(MAX_QUERY)
    .optional()
    .describe("Free text: name, code, brand, series or colour name, e.g. 'cobalt', 'DB-0010'"),
  brand: z.string().trim().max(MAX_BRAND).optional().describe("e.g. TOHO, Miyuki (any letter case)"),
  sizeLabel: z.string().trim().max(MAX_SIZE_LABEL).optional().describe("e.g. 8/0, 11/0"),
  finish: z.enum(FINISHES).optional(),
  colorFamily: z.enum(COLOR_FAMILIES).optional(),
  shape: z.enum(SHAPES).optional(),
  inStockOnly: z.boolean().optional().describe("Only beads whose linked stock item has quantity above 0"),
  includeArchived: z.boolean().optional().describe("Also list archived beads (default false)"),
  limit: z.number().int().min(1).max(200).optional(),
  offset: z.number().int().min(0).optional(),
};
export type SearchCatalogArgs = z.infer<z.ZodObject<typeof searchCatalogArgs>>;

export const importToCatalogArgs = {
  url: z.url().max(MAX_URL),
  save: z.boolean().default(false).describe("false: preview only, nothing is written. true: save the bead to the catalog"),
};

/** A bead for MCP clients: no userId, image key or Swatch made, `archived` instead of archivedAt, absolute URLs, resolved geometry. */
export function serializeBead(bead: Bead & Partial<Pick<BeadWithStock, "stock" | "geometry">>, baseUrl: string) {
  const { userId: _u, imageKey, archivedAt, swatchMadeAt: _s, createdAt: _c, updatedAt, geometry, stock, ...rest } = bead;
  const g = geometry ?? resolveGeometry(bead);
  return {
    ...rest,
    archived: archivedAt != null,
    geometry: {
      diameterMm: g.diameterMm,
      lengthMm: g.lengthMm,
      holeMm: g.holeMm,
      beadsPerGram: g.beadsPerGram,
      source: g.source,
      approximate: true,
    },
    ...(stock !== undefined ? { stock } : {}),
    imageUrl: imageKey ? `${baseUrl}/images/${imageKey}` : null,
    appUrl: `${baseUrl}/catalog/${bead.id}`,
    updatedAt: updatedAt.toISOString(),
  };
}

/**
 * Handlers for the catalog MCP tools. They throw InventoryError, ImportError or ZodError (the filters are parsed
 * here; the services parse the rest of their input); `server.ts` registers them behind its `guard`. The page is
 * fetched only through `deps.fetchProduct` (importFromUrl) and the photo only through storeRemoteImage, both on safeFetch.
 */
export function catalogTools(inv: Inventory, baseUrl: string, deps = { fetchProduct: importFromUrl }) {
  return {
    async searchCatalog(args: SearchCatalogArgs) {
      const { query, inStockOnly, includeArchived, ...rest } = args;
      const filter = beadFilterSchema.parse({ ...rest, q: query, inStock: inStockOnly, showArchived: includeArchived });
      const { total, beads } = await inv.beads.search(filter);
      return { total, beads: beads.map((b) => serializeBead(b, baseUrl)) };
    },

    async importToCatalog(args: { url: string; save?: boolean }): Promise<unknown> {
      const product = await deps.fetchProduct(args.url);
      if (!args.save) {
        const { existingBead, matchingItem } = await inv.beads.previewImport(product);
        return {
          product,
          existingBead: existingBead ? serializeBead(existingBead, baseUrl) : null,
          matchingItem: matchingItem
            ? {
                id: matchingItem.id,
                name: matchingItem.name,
                manufacturerCode: matchingItem.manufacturerCode,
                appUrl: `${baseUrl}/items/${matchingItem.id}`,
              }
            : null,
        };
      }
      const { created, bead, linkedItemId, imageStored } = await inv.beads.saveImported(product);
      return { created, bead: serializeBead(bead, baseUrl), linkedItemId, imageStored };
    },
  };
}

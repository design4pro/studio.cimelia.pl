import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { COLOR_FAMILIES, FINISHES, SHAPES } from "~/lib/domain";
import {
  adjustStockSchema,
  categoryInputSchema,
  designFilterSchema,
  exactText,
  itemCreateSchema,
  itemFilterSchema,
  itemUpdateSchema,
  locationInputSchema,
  MAX_BRAND,
  MAX_CODE,
  MAX_COLLECTION,
  MAX_ID,
  MAX_OFFSET,
  MAX_PACKAGES,
  MAX_QUERY,
  MAX_SIZE_LABEL,
  MAX_URL,
  SORTS,
  trimmedText,
} from "~/lib/schemas";
import type { Db } from "../db/client";
import type { Item } from "../db/schema";
import { importFromUrl, ImportError } from "../import";
import { inventory, InventoryError } from "../inventory";
import { toMcp } from "../inventory-error";
import type { DesignMaterials, DesignSummary } from "../inventory/designs";
import { saveImported, suggestCategoryId } from "../inventory/import-item";
import { catalogTools, importToCatalogArgs, searchCatalogArgs } from "./catalog-tools";

function serializeItem(item: Item & { categoryName?: string | null; locationName?: string | null }, baseUrl: string) {
  const { userId: _u, imageKey, archivedAt, createdAt, updatedAt, ...rest } = item;
  return {
    ...rest,
    lowStock: item.minQuantity != null && item.quantity <= item.minQuantity,
    archived: archivedAt != null,
    imageUrl: imageKey ? `${baseUrl}/images/${imageKey}` : null,
    appUrl: `${baseUrl}/items/${item.id}`,
    updatedAt: updatedAt.toISOString(),
  };
}

/** A design for MCP clients: no grid, preview, palette or userId. */
function serializeDesign(d: DesignSummary) {
  return {
    id: d.id,
    name: d.name,
    stitch: d.stitch,
    size: { cols: d.cols, rows: d.rows, beadSize: d.beadSize },
    drop: d.drop,
    fringeRows: d.fringeRows,
    collection: d.collection,
    updatedAt: d.updatedAt.toISOString(),
  };
}

/** What a design needs, per colour: no grid, palette or ids, only what an assistant needs to say what to buy. */
function serializeMaterials({ colorwayName, rows, deduction }: DesignMaterials) {
  return {
    colorway: colorwayName,
    colors: rows.map((r) => ({
      code: r.code,
      label: r.label,
      count: r.count,
      approxGrams: r.grams,
      stock: r.stock != null && r.unit ? { quantity: r.stock, unit: r.unit } : null,
      shortfall: r.shortfall ? { amount: r.shortfall.amount, unit: r.shortfall.unit, packs: r.shortfall.packs } : null,
      skipReason: r.skipReason,
    })),
    deducted: deduction != null,
    deductedAt: deduction ? deduction.createdAt.toISOString() : null,
  };
}

function ok(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
    structuredContent: (Array.isArray(data) ? { items: data } : data) as Record<string, unknown>,
  };
}
function fail(message: string) {
  return { isError: true, content: [{ type: "text" as const, text: message }] };
}
async function guard<T>(fn: () => Promise<T>) {
  try {
    return ok(await fn());
  } catch (e) {
    if (e instanceof InventoryError) return toMcp(e);
    if (e instanceof ImportError) return fail(e.message);
    if (e instanceof z.ZodError) return fail(`Invalid input: ${z.prettifyError(e)}`);
    throw e;
  }
}

export function buildMcpServer(db: Db, userId: string, baseUrl: string) {
  const inv = inventory(db, userId);
  const server = new McpServer(
    { name: "cimelia-studio", version: "1.0.0" },
    {
      instructions:
        "Inventory of jewelry-making supplies (Toho/Miyuki seed beads, threads, cords, findings, tools) for the signed-in user. " +
        "Quantities are in each item's `unit` (usually grams for beads). Use search_items before creating to avoid duplicates; " +
        "use adjust_stock (never update_item) to change quantities so history is kept. import_from_url reads shop product pages such as royal-stone.pl. " +
        "The bead catalog (beads the user uses or wants, with colour and size geometry) is separate from stock: use search_catalog before import_to_catalog. " +
        "create_item links the new item to the catalog bead with the same brand + code automatically. " +
        "Bead designs are read-only here: list_designs finds a design, get_design_materials says what it needs, has and lacks per colour; subtracting from stock is done in the app.",
    },
  );

  server.registerTool(
    "search_items",
    {
      title: "Search inventory",
      description: "Find items by text (name, code, color, notes) and filters. Returns matching items with stock levels.",
      inputSchema: z.object({
        query: trimmedText(MAX_QUERY).optional().describe("Free text, e.g. 'cobalt', 'TR-08', '11/0 silver-lined'"),
        categoryId: trimmedText(MAX_ID).optional().describe("Includes subcategories"),
        locationId: trimmedText(MAX_ID).optional(),
        colorFamily: z.enum(COLOR_FAMILIES).optional(),
        finish: z.enum(FINISHES).optional(),
        shape: z.enum(SHAPES).optional(),
        sizeLabel: trimmedText(MAX_SIZE_LABEL).optional().describe("e.g. 8/0"),
        lowStockOnly: z.boolean().optional(),
        sort: z.enum(SORTS).optional(),
        limit: z.number().int().min(1).max(200).optional(),
        offset: z.number().int().min(0).max(MAX_OFFSET).optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    ({ query, lowStockOnly, ...rest }) =>
      guard(async () => {
        const filter = itemFilterSchema.parse({ ...rest, q: query, lowStock: lowStockOnly });
        const { total, items } = await inv.items.search(filter);
        return { total, items: items.map((i) => serializeItem(i, baseUrl)) };
      }),
  );

  server.registerTool(
    "get_item",
    {
      title: "Get item",
      description: "Get one item by id or manufacturer code, with its recent stock history.",
      inputSchema: z.object({
        id: exactText(MAX_ID).optional(),
        manufacturerCode: exactText(MAX_CODE).optional(),
        brand: exactText(MAX_BRAND).optional().describe("Narrows a manufacturerCode lookup"),
      }),
      annotations: { readOnlyHint: true },
    },
    ({ id, manufacturerCode, brand }) =>
      guard(async () => {
        const item = id ? await inv.items.get(id) : manufacturerCode ? await inv.items.findByCode(manufacturerCode, brand) : null;
        if (!item) throw new InventoryError("not_found", "Item not found");
        const history = await inv.items.movements(item.id, 20);
        return {
          ...serializeItem(item, baseUrl),
          history: history.map((m) => ({
            delta: m.delta,
            quantityAfter: m.quantityAfter,
            reason: m.reason,
            note: m.note,
            at: m.occurredAt.toISOString(),
          })),
        };
      }),
  );

  server.registerTool(
    "create_item",
    {
      title: "Create item",
      description: "Add a new item. `quantity` is the starting stock (recorded as a purchase). Fails if the brand + code already exists.",
      // The photo and the catalog link are set by the service, never by a tool caller.
      inputSchema: itemCreateSchema.omit({ imageKey: true, beadId: true }),
    },
    (args) => guard(async () => serializeItem(await inv.items.create(args), baseUrl)),
  );

  server.registerTool(
    "update_item",
    {
      title: "Update item",
      description: "Change item details. Only the given fields change. Quantity cannot be changed here; use adjust_stock.",
      inputSchema: z
        .object({ id: exactText(MAX_ID) })
        .extend(itemUpdateSchema.omit({ imageKey: true, beadId: true, quantity: true }).shape),
      annotations: { idempotentHint: true },
    },
    ({ id, ...fields }) => guard(async () => serializeItem(await inv.items.update(id, fields), baseUrl)),
  );

  server.registerTool(
    "adjust_stock",
    {
      title: "Adjust stock",
      description:
        "Add (positive delta) or remove (negative delta) stock, in the item's unit, and record it in the history. " +
        "Use reason 'purchase' for buying, 'used' for consumption in a project, 'adjustment' for corrections after counting.",
      inputSchema: z.object({ id: exactText(MAX_ID) }).extend(adjustStockSchema.shape),
    },
    ({ id, ...input }) =>
      guard(async () => {
        const { item, previousQuantity } = await inv.items.adjustStock(id, input);
        return { previousQuantity, ...serializeItem(item, baseUrl) };
      }),
  );

  server.registerTool(
    "archive_item",
    {
      title: "Archive item",
      description: "Hide an item from the inventory (reversible with archived=false). Nothing is deleted.",
      inputSchema: z.object({ id: exactText(MAX_ID), archived: z.boolean().default(true) }),
      annotations: { idempotentHint: true },
    },
    ({ id, archived }) => guard(async () => serializeItem(await inv.items.setArchived(id, archived), baseUrl)),
  );

  server.registerTool(
    "import_from_url",
    {
      title: "Import from shop URL",
      description:
        "Read a shop product page (e.g. royal-stone.pl) and return the parsed product. With save=true, add `packages` packages " +
        "to the existing item with the same code, or create a new item (photo copied, category suggested).",
      inputSchema: z.object({
        url: z.url().max(MAX_URL),
        save: z.boolean().default(false),
        packages: z.number().positive().max(MAX_PACKAGES).default(1).describe("Number of shop packages bought"),
        categoryId: trimmedText(MAX_ID).optional(),
        locationId: trimmedText(MAX_ID).optional(),
      }),
    },
    ({ url, save, packages, categoryId, locationId }) =>
      guard(async () => {
        const product = await importFromUrl(url);
        if (!save) {
          const existing = product.manufacturerCode ? await inv.items.findByCode(product.manufacturerCode, product.brand) : null;
          return {
            product,
            suggestedCategoryId: await suggestCategoryId(inv, product),
            existingItem: existing ? serializeItem(existing, baseUrl) : null,
          };
        }
        const { created, item } = await saveImported(inv, userId, product, { packages, categoryId, locationId });
        return { created, item: serializeItem(item, baseUrl) };
      }),
  );

  const catalog = catalogTools(inv, baseUrl);

  server.registerTool(
    "search_catalog",
    {
      title: "Search bead catalog",
      description:
        "Find beads in the user's catalog (beads they use or want, separate from stock) by text and filters. " +
        "Each bead has its colour (colorHex), approximate geometry (diameter D, length along the hole H, hole, beads per gram; " +
        "source 'default' = typical value for the brand, line and size, 'custom' = the user's own value) and its linked stock item, if any.",
      inputSchema: z.object(searchCatalogArgs),
      annotations: { readOnlyHint: true },
    },
    (args) => guard(() => catalog.searchCatalog(args)),
  );

  server.registerTool(
    "import_to_catalog",
    {
      title: "Import bead to catalog",
      description:
        "Read a shop product page (e.g. royal-stone.pl) as a catalog bead. With save=false (default) returns the parsed product, " +
        "the existing catalog bead with the same brand + code (if any) and a stock item that would be linked. With save=true saves the bead " +
        "(photo copied; an existing bead with the same brand + code is returned unchanged) and links an unlinked stock item with the same code. " +
        "The colour is not set by this tool: it is sampled from the photo in the app.",
      inputSchema: z.object(importToCatalogArgs),
    },
    (args) => guard(() => catalog.importToCatalog(args)),
  );

  server.registerTool(
    "list_designs",
    {
      title: "List bead designs",
      description:
        "The user's bead designs (loom, peyote, brick, stringing), newest first, with text search on name and collection and paging. " +
        "Per design: id, name, stitch, size (columns, rows and bead size), drop (how many beads one stitch group holds, 1 to 3; 1 for loom and stringing), " +
        "fringeRows (how many of its rows are the fringe under a brick design, 0 for none), collection and updatedAt. Read-only; the pattern grid is not returned.",
      inputSchema: z.object({
        query: trimmedText(MAX_QUERY).optional().describe("Free text matched against the design name and collection"),
        collection: trimmedText(MAX_COLLECTION).optional().describe("Exact collection name"),
        limit: z.number().int().min(1).max(100).optional().describe("Default 24"),
        offset: z.number().int().min(0).max(MAX_OFFSET).optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    ({ query, ...rest }) =>
      guard(async () => {
        const filter = designFilterSchema.parse({ ...rest, q: query });
        const { total, designs } = await inv.designs.list(filter);
        return { total, designs: designs.map(serializeDesign) };
      }),
  );

  server.registerTool(
    "get_design_materials",
    {
      title: "Get design materials",
      description:
        "What one bead design needs, has and lacks, per colour (bead code), for a design id from list_designs. " +
        "The figures are for the design's current colourway (one named way of colouring it); colorway is its name, null when it has none. " +
        "A bead the design's palette holds more than once is one colour, with the counts added up. " +
        "Per colour: code (null for a custom colour), label, count of beads, approxGrams (≈, from beads per gram; null when unknown), " +
        "stock (the linked stock item's quantity and unit, null without an item), shortfall (how much more is needed than is in stock, exact, " +
        "in the stock item's unit when it is g or pcs, else the bead's unit; packs is a hint of whole packages to buy, null without a package size; " +
        "shortfall is null when the need cannot be worked out) and skipReason (why this colour cannot be subtracted from stock: " +
        "no_item, archived_item, unsupported_unit or no_beads_per_gram; null when it can). " +
        "deducted says whether the design's beads were already subtracted from stock, and deductedAt when. Read-only; the pattern grid is not returned.",
      inputSchema: z.object({ id: exactText(MAX_ID).describe("Design id from list_designs") }),
      annotations: { readOnlyHint: true },
    },
    ({ id }) => guard(async () => serializeMaterials(await inv.designs.materials(id))),
  );

  server.registerTool(
    "list_categories",
    {
      title: "List categories",
      description: "All categories with parentId (tree) and active item counts.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    () => guard(() => inv.categories.list()),
  );

  server.registerTool(
    "create_category",
    {
      title: "Create category",
      description: "Add a category, optionally under a parent category.",
      inputSchema: categoryInputSchema,
    },
    (input) => guard(() => inv.categories.create(input)),
  );

  server.registerTool(
    "list_locations",
    {
      title: "List locations",
      description: "Storage locations (boxes, drawers, organizer cells) with item counts.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    () => guard(() => inv.locations.list()),
  );

  server.registerTool(
    "create_location",
    {
      title: "Create location",
      description: "Add a storage location.",
      inputSchema: locationInputSchema,
    },
    (input) => guard(() => inv.locations.create(input)),
  );

  server.registerTool(
    "low_stock_report",
    {
      title: "Low stock report",
      description:
        "Items at or below their alert level, with how much to buy to get back above it (up to twice the alert level). Useful as a shopping list. " +
        "Per item: toBuy is in the item's unit; packs is the number of packages to buy, null without a usable package size; " +
        "restockCost is packs x package price (amount in whole currency units, with its currency), null if it cannot be costed (price or package size missing, or the values are unusable). " +
        "totals has one entry per currency (never added together); skippedCount is the number of items without a restockCost.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    () =>
      guard(async () => {
        const { items, totals, skippedCount } = await inv.items.lowStockReport();
        return {
          items: items.map(({ toBuy, packs, restockCost, ...i }) => ({
            ...serializeItem(i, baseUrl),
            toBuy,
            packs,
            restockCost,
          })),
          totals,
          skippedCount,
        };
      }),
  );

  server.registerResource(
    "inventory-summary",
    "inventory://summary",
    { title: "Inventory summary", description: "Item counts, low stock count and counts per category.", mimeType: "application/json" },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(await inv.items.summary(), null, 2) }],
    }),
  );

  return server;
}

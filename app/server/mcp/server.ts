import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { COLOR_FAMILIES, CURRENCIES, FINISHES, MOVEMENT_REASONS, SHAPES, UNITS } from "~/lib/domain";
import { itemFilterSchema, itemInputSchema, itemUpdateSchema } from "~/lib/schemas";
import type { Db } from "../db/client";
import type { Item } from "../db/schema";
import { importFromUrl, ImportError } from "../import";
import { inventory, InventoryError } from "../inventory";
import { saveImported, suggestCategoryId } from "../inventory/import-item";
import { catalogTools, importToCatalogArgs, searchCatalogArgs } from "./catalog-tools";

// MCP-facing schemas: plain types with descriptions (no form preprocessing),
// validated again with the shared app schemas before reaching the service.
const itemFields = {
  name: z.string().min(1).describe("Display name, e.g. 'Toho Round 8/0 Transparent Cobalt'"),
  categoryId: z.string().nullable().optional().describe("Category id from list_categories"),
  locationId: z.string().nullable().optional().describe("Location id from list_locations"),
  brand: z.string().nullable().optional().describe("Manufacturer, e.g. TOHO, Miyuki"),
  series: z.string().nullable().optional().describe("Product line, e.g. Round, Treasure, Delica"),
  manufacturerCode: z.string().nullable().optional().describe("Manufacturer/shop code, e.g. TR-08-8"),
  sku: z.string().nullable().optional(),
  sizeLabel: z.string().nullable().optional().describe("Seed bead size, e.g. 8/0, 11/0"),
  sizeMm: z.number().nonnegative().nullable().optional(),
  holeMm: z.number().nonnegative().nullable().optional(),
  shape: z.enum(SHAPES).nullable().optional(),
  material: z.string().nullable().optional(),
  colorName: z.string().nullable().optional().describe("Manufacturer color name, e.g. 'Transparent Cobalt'"),
  colorFamily: z.enum(COLOR_FAMILIES).nullable().optional(),
  finish: z.enum(FINISHES).nullable().optional(),
  unit: z.enum(UNITS).optional().describe("Stock unit; default g"),
  packageSize: z.number().nonnegative().nullable().optional().describe("Amount in one shop package, in `unit`"),
  minQuantity: z.number().nonnegative().nullable().optional().describe("Low stock alert threshold, in `unit`"),
  price: z.number().nonnegative().nullable().optional().describe("Price per package"),
  currency: z.enum(CURRENCIES).nullable().optional(),
  supplier: z.string().nullable().optional(),
  sourceUrl: z.url().nullable().optional(),
  notes: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
};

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
    if (e instanceof InventoryError || e instanceof ImportError) return fail(e.message);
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
        "create_item links the new item to the catalog bead with the same brand + code automatically.",
    },
  );

  server.registerTool(
    "search_items",
    {
      title: "Search inventory",
      description: "Find items by text (name, code, color, notes) and filters. Returns matching items with stock levels.",
      inputSchema: z.object({
        query: z.string().optional().describe("Free text, e.g. 'cobalt', 'TR-08', '11/0 silver-lined'"),
        categoryId: z.string().optional().describe("Includes subcategories"),
        locationId: z.string().optional(),
        colorFamily: z.enum(COLOR_FAMILIES).optional(),
        finish: z.enum(FINISHES).optional(),
        shape: z.enum(SHAPES).optional(),
        sizeLabel: z.string().optional().describe("e.g. 8/0"),
        lowStockOnly: z.boolean().optional(),
        sort: z.enum(["name", "updated", "quantity", "code"]).optional(),
        limit: z.number().int().min(1).max(200).optional(),
        offset: z.number().int().min(0).optional(),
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
        id: z.string().optional(),
        manufacturerCode: z.string().optional(),
        brand: z.string().optional().describe("Narrows a manufacturerCode lookup"),
      }),
      annotations: { readOnlyHint: true },
    },
    ({ id, manufacturerCode, brand }) =>
      guard(async () => {
        const item = id
          ? await inv.items.get(id)
          : manufacturerCode
            ? await inv.items.findByCode(manufacturerCode, brand)
            : null;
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
      inputSchema: z.object({ ...itemFields, quantity: z.number().nonnegative().optional() }),
    },
    (args) => guard(async () => serializeItem(await inv.items.create(itemInputSchema.parse(args)), baseUrl)),
  );

  server.registerTool(
    "update_item",
    {
      title: "Update item",
      description: "Change item details. Only the given fields change. Quantity cannot be changed here; use adjust_stock.",
      inputSchema: z.object({ id: z.string(), ...z.object(itemFields).partial().shape }),
      annotations: { idempotentHint: true },
    },
    ({ id, ...fields }) =>
      guard(async () => serializeItem(await inv.items.update(id, itemUpdateSchema.parse(fields)), baseUrl)),
  );

  server.registerTool(
    "adjust_stock",
    {
      title: "Adjust stock",
      description:
        "Add (positive delta) or remove (negative delta) stock, in the item's unit, and record it in the history. " +
        "Use reason 'purchase' for buying, 'used' for consumption in a project, 'adjustment' for corrections after counting.",
      inputSchema: z.object({
        id: z.string(),
        delta: z.number().refine((n) => n !== 0, "delta must not be 0"),
        reason: z.enum(MOVEMENT_REASONS),
        note: z.string().max(500).optional(),
      }),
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
      inputSchema: z.object({ id: z.string(), archived: z.boolean().default(true) }),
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
        url: z.url(),
        save: z.boolean().default(false),
        packages: z.number().positive().default(1).describe("Number of shop packages bought"),
        categoryId: z.string().optional(),
        locationId: z.string().optional(),
      }),
    },
    ({ url, save, packages, categoryId, locationId }) =>
      guard(async () => {
        const product = await importFromUrl(url);
        if (!save) {
          const existing = product.manufacturerCode
            ? await inv.items.findByCode(product.manufacturerCode, product.brand)
            : null;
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
      inputSchema: z.object({ name: z.string().min(1).max(80), parentId: z.string().optional() }),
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
      inputSchema: z.object({ name: z.string().min(1).max(80), description: z.string().max(300).optional() }),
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

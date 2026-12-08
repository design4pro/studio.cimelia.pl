import { normalizeSizeLabel } from "~/lib/beading/geometry";
import { MAX_STOCK_NOTE, type BeadInput, type ItemInput } from "~/lib/schemas";
import type { Bead } from "../db/schema";
import type { ImportedProduct } from "../import";
import type { Inventory } from "./index";

type Suggestion = Pick<ImportedProduct, "brand" | "series" | "categoryPath">;

/** Picks the user's category that best matches the shop breadcrumb or brand + series. */
export async function suggestCategoryId(inv: Pick<Inventory, "categories">, product: Suggestion) {
  return matchCategoryId(await inv.categories.list(), product);
}

/** `suggestCategoryId` over categories already read, for a caller that suggests many (`stockImport.apply`). */
export function matchCategoryId(categories: { id: string; name: string }[], product: Suggestion) {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const candidates = [
    ...(product.brand && product.series ? [`${product.brand} ${product.series}`] : []),
    ...[...product.categoryPath].reverse(),
  ].map(norm);
  for (const candidate of candidates) {
    const hit = categories.find((c) => norm(c.name) === candidate);
    if (hit) return hit.id;
  }
  return null;
}

/** A catalog bead as the input of its first stock item (the bead's fields; the photo is copied by the caller). */
export function beadToItemInput(b: Bead, extra: { categoryId: string | null; locationId: string | null; quantity: number }): ItemInput {
  return {
    name: b.name,
    beadId: b.id,
    categoryId: extra.categoryId,
    locationId: extra.locationId,
    brand: b.brand,
    series: b.series,
    manufacturerCode: b.manufacturerCode,
    sizeLabel: b.sizeLabel,
    sizeMm: b.diameterMm,
    holeMm: b.holeMm,
    shape: b.shape,
    finish: b.finish,
    colorName: b.colorName,
    colorFamily: b.colorFamily,
    material: b.material,
    unit: b.unit,
    packageSize: b.packageSize,
    price: b.price,
    currency: b.currency,
    supplier: b.supplier,
    sourceUrl: b.sourceUrl,
    quantity: extra.quantity,
  };
}

export function importedToItemInput(product: ImportedProduct) {
  return {
    name: product.name ?? "",
    brand: product.brand,
    series: product.series,
    manufacturerCode: product.manufacturerCode,
    sku: product.sku,
    sizeLabel: product.sizeLabel,
    sizeMm: product.sizeMm,
    holeMm: product.holeMm,
    shape: product.shape,
    material: product.material,
    colorName: product.colorName,
    colorFamily: product.colorFamily,
    finish: product.finish,
    unit: product.unit ?? "g",
    packageSize: product.packageSize,
    price: product.price,
    currency: product.currency,
    supplier: product.supplier,
    sourceUrl: product.sourceUrl,
  };
}

/** A parsed shop product as catalog bead input. The shop's size and hole become geometry overrides. */
export function importedToBeadInput(product: ImportedProduct): BeadInput {
  return {
    name: product.name ?? "",
    brand: product.brand,
    series: product.series,
    manufacturerCode: product.manufacturerCode,
    shape: product.shape,
    sizeLabel: normalizeSizeLabel(product.sizeLabel) ?? product.sizeLabel,
    finish: product.finish,
    colorName: product.colorName,
    colorFamily: product.colorFamily,
    material: product.material,
    diameterMm: product.sizeMm,
    holeMm: product.holeMm,
    unit: product.unit === "pcs" ? "pcs" : "g",
    packageSize: product.packageSize,
    price: product.price,
    currency: product.currency,
    supplier: product.supplier,
    sourceUrl: product.sourceUrl,
  };
}

/**
 * Saves an imported product: adds stock to the existing item with the same
 * code, or creates a new item with the image copied into R2.
 */
export async function saveImported(
  inv: Inventory,
  _userId: string,
  product: ImportedProduct,
  opts: { packages?: number; categoryId?: string | null; locationId?: string | null } = {},
) {
  const packages = opts.packages ?? 1;
  const quantity = (product.packageSize ?? 1) * packages;
  const existing = product.manufacturerCode ? await inv.items.findByCode(product.manufacturerCode, product.brand) : null;
  if (existing) {
    const { item } = await inv.items.adjustStock(existing.id, {
      delta: quantity,
      reason: "purchase",
      // A long URL is clipped to the note limit rather than failing the import.
      note: `Import: ${product.sourceUrl}`.slice(0, MAX_STOCK_NOTE),
    });
    return { created: false, item };
  }
  // The item service parses first and copies the photo only when the input is valid.
  const item = await inv.items.create(
    {
      ...importedToItemInput(product),
      categoryId: opts.categoryId ?? (await suggestCategoryId(inv, product)),
      locationId: opts.locationId ?? null,
      quantity,
    },
    { remoteImageUrl: product.imageUrl },
  );
  return { created: true, item };
}

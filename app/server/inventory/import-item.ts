import { normalizeSizeLabel } from "~/lib/beading/geometry";
import type { BeadInput } from "~/lib/schemas";
import type { ImportedProduct } from "../import";
import { deleteImage, ImageError, storeRemoteImage } from "../images";
import type { Inventory } from "./index";

/** Picks the user's category that best matches the shop breadcrumb or brand + series. */
export async function suggestCategoryId(
  inv: Pick<Inventory, "categories">,
  product: Pick<ImportedProduct, "brand" | "series" | "categoryPath">,
) {
  const categories = await inv.categories.list();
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
  userId: string,
  product: ImportedProduct,
  opts: { packages?: number; categoryId?: string | null; locationId?: string | null } = {},
) {
  const packages = opts.packages ?? 1;
  const quantity = (product.packageSize ?? 1) * packages;
  const existing = product.manufacturerCode
    ? await inv.items.findByCode(product.manufacturerCode, product.brand)
    : null;
  if (existing) {
    const { item } = await inv.items.adjustStock(existing.id, {
      delta: quantity,
      reason: "purchase",
      note: `Import: ${product.sourceUrl}`,
    });
    return { created: false, item };
  }
  let imageKey: string | null = null;
  if (product.imageUrl) {
    try {
      imageKey = await storeRemoteImage(userId, product.imageUrl);
    } catch (e) {
      if (!(e instanceof ImageError)) throw e;
    }
  }
  try {
    const item = await inv.items.create({
      ...importedToItemInput(product),
      categoryId: opts.categoryId ?? (await suggestCategoryId(inv, product)),
      locationId: opts.locationId ?? null,
      imageKey,
      quantity,
    });
    return { created: true, item };
  } catch (e) {
    // Don't leave the copied photo behind in R2 when the item isn't created.
    if (imageKey) await deleteImage(userId, imageKey);
    throw e;
  }
}

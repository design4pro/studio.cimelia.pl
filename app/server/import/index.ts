import { parseProductPage, type ImportedProduct } from "./parse";
import { ImportError, readCapped, safeFetch } from "./url-guard";

export type { ImportedProduct } from "./parse";
export { assertImportableUrl, ImportError, readCapped, safeFetch } from "./url-guard";

const MAX_BYTES = 3 * 1024 * 1024;

/** Fetches a shop product page and extracts product data from it. */
export async function importFromUrl(raw: string): Promise<ImportedProduct> {
  // One deadline for the whole fetch: redirects, headers and the body read.
  const signal = AbortSignal.timeout(10_000);
  const { response: res, url } = await safeFetch(raw, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; CimeliaStudio/1.0; +https://inventory.cimelia.pl)",
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "pl,en;q=0.8",
    },
    signal,
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new ImportError(`The page answered with HTTP ${res.status}`);
  }
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("html")) {
    await res.body?.cancel();
    throw new ImportError("The link is not an HTML page");
  }
  const buf = await readCapped(res, MAX_BYTES, signal);
  const charset = type.match(/charset=([\w-]+)/i)?.[1] ?? "utf-8";
  let html: string;
  try {
    html = new TextDecoder(charset).decode(buf);
  } catch {
    html = new TextDecoder().decode(buf);
  }
  const product = parseProductPage(html, url.toString());
  if (!product.name) throw new ImportError("No product found on this page");
  return product;
}

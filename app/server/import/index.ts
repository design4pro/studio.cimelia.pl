import { parseProductPage, type ImportedProduct } from "./parse";

export type { ImportedProduct } from "./parse";

const MAX_BYTES = 3 * 1024 * 1024;

export class ImportError extends Error {}

export function assertImportableUrl(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ImportError("Invalid URL");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new ImportError("Only http(s) links are supported");
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|\[?::1\]?$)/.test(url.hostname)) throw new ImportError("Private addresses are not allowed");
  return url;
}

/** Fetches a shop product page and extracts product data from it. */
export async function importFromUrl(raw: string): Promise<ImportedProduct> {
  const url = assertImportableUrl(raw);
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; CimeliaInventory/1.0; +https://inventory.cimelia.pl)",
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "pl,en;q=0.8",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new ImportError(`The page answered with HTTP ${res.status}`);
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("html")) throw new ImportError("The link is not an HTML page");
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) throw new ImportError("The page is too large");
  const charset = type.match(/charset=([\w-]+)/i)?.[1] ?? "utf-8";
  let html: string;
  try {
    html = new TextDecoder(charset).decode(buf);
  } catch {
    html = new TextDecoder().decode(buf);
  }
  const product = parseProductPage(html, res.url || url.toString());
  if (!product.name) throw new ImportError("No product found on this page");
  return product;
}

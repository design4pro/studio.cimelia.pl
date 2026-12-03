import { isNoProductPage, parseProductPage, type ImportedProduct } from "./parse";
import { ImportError, readCapped, safeFetch } from "./url-guard";

export type { ImportedProduct } from "./parse";
export { assertImportableUrl, ImportError, readCapped, safeFetch, type ImportErrorCode } from "./url-guard";

const MAX_BYTES = 3 * 1024 * 1024;

/** Fetches a shop product page and extracts product data from it. Every failure is an ImportError with a code. */
export async function importFromUrl(raw: string): Promise<ImportedProduct> {
  // One deadline for the whole fetch: redirects, headers and the body read.
  const signal = AbortSignal.timeout(10_000);
  let page: { buf: Uint8Array; type: string; url: URL };
  try {
    page = await fetchPage(raw, signal);
  } catch (e) {
    if (e instanceof ImportError) throw e;
    // A deadline that passes before the headers arrive rejects fetch with the signal's TimeoutError.
    if (signal.aborted) throw new ImportError("timeout", "The page took too long to respond");
    // fetch rejects with a TypeError on DNS, connection and TLS failures.
    if (e instanceof TypeError) throw new ImportError("unreachable", "The page could not be reached");
    throw e;
  }
  const { buf, type, url } = page;
  const charset = type.match(/charset=([\w-]+)/i)?.[1] ?? "utf-8";
  let html: string;
  try {
    html = new TextDecoder(charset).decode(buf);
  } catch {
    html = new TextDecoder().decode(buf);
  }
  const product = parseProductPage(html, url.toString());
  if (!product.name || isNoProductPage(html, url.toString(), product.name)) {
    throw new ImportError("no_product", "No product found on this page");
  }
  return product;
}

async function fetchPage(raw: string, signal: AbortSignal) {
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
    throw new ImportError("http_status", `The page answered with HTTP ${res.status}`, res.status);
  }
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("html")) {
    await res.body?.cancel();
    throw new ImportError("not_html", "The link is not an HTML page");
  }
  const buf = await readCapped(res, MAX_BYTES, signal);
  return { buf, type, url };
}

/**
 * SSRF guard for anything the server fetches on a user's behalf (shop pages, shop images).
 *
 * Only http(s) URLs whose host is a domain name are allowed: a shop is always reached by
 * name, so every IP-literal host (IPv4 or bracketed IPv6, public or not) is refused, as are
 * `localhost` and `*.localhost`. Every redirect hop is checked again (see `safeFetch`).
 *
 * Accepted risk: DNS rebinding and public names that resolve to private IPs pass this guard.
 * Workers cannot resolve DNS before `fetch`, and this Worker's egress is the public internet
 * only (no Tunnel or VPC bindings). If such a binding is ever added, this guard is not enough.
 */

/** Stable reason for an import failure. The UI shows one message per code; MCP keeps the English message. */
export type ImportErrorCode =
  | "invalid_url" // not a URL, or not http(s)
  | "blocked_host" // IP literal, localhost, empty label; also on a redirect hop
  | "redirect" // redirect without Location, invalid Location, too many redirects
  | "http_status" // the page answered non-2xx; `status` is set
  | "not_html" // content-type is not HTML
  | "too_large" // page over the size cap (declared or while reading)
  | "timeout" // the 10 s deadline passed (headers or body)
  | "unreachable" // network failure: DNS, connection refused, TLS
  | "no_product"; // HTML read, but no product name found

export class ImportError extends Error {
  constructor(
    readonly code: ImportErrorCode,
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function isBlockedHost(hostname: string) {
  // The URL parser writes IPv6 literals in brackets.
  if (hostname.startsWith("[")) return true;
  // An empty label (`0x7f.1../`, `a..b`) is never a real shop host, and some such spellings
  // reach the IPv4 parser in other stacks. Refuse them outright.
  if (hostname.includes("..")) return true;
  // Strip every trailing dot: `localhost..` and `127.0.0.1..` must not slip past the checks below.
  const host = hostname.toLowerCase().replace(/\.+$/, "");
  if (!host) return true;
  // Digits and dots only means an IPv4 literal (decimal, hex and octal spellings are already
  // normalised by the URL parser). Fail closed on any such host, whatever its shape.
  if (/^[\d.]+$/.test(host)) return true;
  return host === "localhost" || host.endsWith(".localhost");
}

/** Throws ImportError unless `raw` is an http(s) URL whose host is a public domain name. */
export function assertImportableUrl(raw: string | URL) {
  let url: URL;
  try {
    url = new URL(raw.toString());
  } catch {
    throw new ImportError("invalid_url", "Invalid URL");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new ImportError("invalid_url", "Only http(s) links are supported");
  if (isBlockedHost(url.hostname)) throw new ImportError("blocked_host", "Private addresses are not allowed");
  return url;
}

/**
 * GET that follows redirects itself so every hop passes `assertImportableUrl`.
 * Always sends method GET with redirect "manual"; callers can only set headers and a signal.
 * Returns the final response and the URL it came from. Throws ImportError on a blocked
 * URL or hop, a redirect without Location, or more than `maxRedirects` redirects.
 */
export async function safeFetch(
  input: string | URL,
  init: Pick<RequestInit, "headers" | "signal"> = {},
  { maxRedirects = 3 }: { maxRedirects?: number } = {},
): Promise<{ response: Response; url: URL }> {
  let url = assertImportableUrl(input);
  for (let hop = 0; ; hop++) {
    const response = await fetch(url, { ...init, method: "GET", redirect: "manual" });
    if (!REDIRECT_STATUSES.has(response.status)) return { response, url };
    await response.body?.cancel();
    const location = response.headers.get("location");
    if (!location) throw new ImportError("redirect", "Redirect without a location");
    if (hop >= maxRedirects) throw new ImportError("redirect", "Too many redirects");
    let next: URL;
    try {
      next = new URL(location, url);
    } catch {
      throw new ImportError("redirect", "Invalid redirect");
    }
    url = assertImportableUrl(next);
  }
}

/**
 * Reads a response body into memory, refusing more than `maxBytes`. An oversize
 * Content-Length is rejected before reading; otherwise the stream is cancelled as soon
 * as it passes the cap. Both throw ImportError("The page is too large"); callers outside
 * the page import turn it into their own error.
 *
 * With `signal`, each read races the signal: once it aborts the reader is cancelled and
 * ImportError("The page took too long to respond") is thrown, so a fetch deadline also
 * covers a body that trickles in.
 */
export async function readCapped(response: Response, maxBytes: number, signal?: AbortSignal): Promise<Uint8Array> {
  const tooLarge = () => new ImportError("too_large", "The page is too large");
  const timedOut = () => new ImportError("timeout", "The page took too long to respond");
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel();
    throw tooLarge();
  }
  if (!response.body) return new Uint8Array(0);
  if (signal?.aborted) {
    await response.body.cancel();
    throw timedOut();
  }
  const reader = response.body.getReader();
  let onAbort: (() => void) | undefined;
  const aborted = signal
    ? new Promise<never>((_, reject) => {
        onAbort = () => reject(timedOut());
        signal.addEventListener("abort", onAbort, { once: true });
      })
    : null;
  // The abort can fire while no read is pending (e.g. during cancel); keep that rejection handled.
  aborted?.catch(() => {});
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      let result: ReadableStreamReadResult<Uint8Array>;
      try {
        result = await (aborted ? Promise.race([reader.read(), aborted]) : reader.read());
      } catch (e) {
        // A fetch body can also error with the signal's own AbortError/TimeoutError.
        if (signal?.aborted) {
          await reader.cancel().catch(() => {});
          throw timedOut();
        }
        throw e;
      }
      const { done, value } = result;
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    if (signal && onAbort) signal.removeEventListener("abort", onAbort);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

# Fix: shop-link import URL guard

All paths are relative to `studio/` unless they start with `docs/`. Commands run from the repo root as `pnpm --dir studio <script>`.
This must be merged before `docs/plans/bead-designer-phase-1-catalog.md` starts. That plan adds `import_to_catalog` and `copyImage`, which build on `safeFetch` and `readCapped`.

**Revision 2 (after review loop 1: verifier FAIL and security audit).** What changed from revision 1:
- The guard now blocks every IP-literal host, not a list of ranges. Public IPs such as `93.184.216.34` are now blocked.
- `safeFetch` has a fixed interface. It always sends GET, and a 3xx without `Location` throws. There is no `fetchFn` parameter: tests mock the global `fetch`.
- New `readCapped` puts a size cap on response bodies while they stream in.
- `storeRemoteImage` turns every failure into `ImageError`.
- Stored images are checked by their magic bytes. The image route sends `nosniff` and a strict CSP.
- New: a client-supplied `imageKey` must belong to the user, and `deleteImage` checks ownership.
- The User-Agent goes back to `+https://inventory.cimelia.pl`.

## 1. Goal

Importing from a shop link can only reach public host names. It cannot reach IP addresses or `localhost`, directly or through a redirect. Responses have a size cap, and stored photos are real images that only their owner can attach, view or delete. Normal shop links (royal-stone.pl and its image CDN) work as before.

## 2. Scope

**In scope**
- `app/server/import/url-guard.ts`:
  - `assertImportableUrl` blocks every IP-literal host, plus `localhost` and `*.localhost`.
  - `safeFetch` gets the fixed interface from §3.1.
  - New `readCapped`.
- `importFromUrl` uses `safeFetch` and `readCapped` (3 MB cap). The User-Agent goes back to `+https://inventory.cimelia.pl`.
- `app/server/images.ts`:
  - `storeRemoteImage` uses `safeFetch` and `readCapped` (5 MB cap) and throws only `ImageError`.
  - `storeImage` checks magic bytes.
  - `deleteImage` checks ownership.
  - New `serveImage` holds the logic of the image route.
- `app/routes/images.ts` calls `serveImage`. Responses get `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`.
- An authz bug that already exists: the service layer rejects an `imageKey` that does not belong to the user. This covers `/items/new`, the `update` action in `item.tsx` and the MCP `create_item` and `update_item` tools.
- Tests in `test/import-guard.test.ts` (rewritten) and `test/images.test.ts` (new).

**Out of scope**
- **Accepted risk:** DNS names that resolve to private IPs, and DNS rebinding. Workers `fetch` goes out to the public internet only. This Worker has no Tunnel or VPC bindings, and Workers cannot resolve DNS before a fetch. See §7.
- `fetchClientMetadataResource` in `app/server/auth-options.ts`. It is HTTPS-only, already uses `redirect: "manual"`, and belongs to the OAuth flow.
- Limiting ports.
- Network errors and timeouts in `importFromUrl`. Today they surface as a 500 or an MCP error, and that stays the same. Only the image path changes (decision 4).
- Re-checking images already stored in R2. Before this fix, `storeImage` accepted only the five image MIME types, so the risk from old objects is low. The new headers on the image route cover them anyway.
- Making `ownsImage` stricter (for example a regex on the key format).
- UI and i18n. Error texts stay in English and are not shown as-is. The UI already shows a generic "import failed" message for any `ImportError`. A tampered `imageKey` gets a plain 400.

## 3. Design

### 3.1 Module `app/server/import/url-guard.ts`

The interface has three functions and one error class. All parsing and stream handling stays inside.

```ts
export class ImportError extends Error {}

/**
 * Parses the URL and returns it. Throws ImportError for a bad URL, a non-http(s) scheme,
 * an IP-literal host, or localhost / *.localhost.
 */
export function assertImportableUrl(raw: string | URL): URL;

/**
 * Always a GET with redirect: "manual". Every hop is checked with assertImportableUrl.
 * Follows at most opts.maxRedirects (default 3) redirects. A relative Location is resolved
 * against the current hop.
 * Throws ImportError when:
 *   - a hop is blocked
 *   - a 3xx has no Location ("Redirect without a location")
 *   - the Location cannot be parsed ("Invalid redirect")
 *   - there are too many redirects ("Too many redirects")
 * Errors from fetch itself (TypeError, a TimeoutError from the signal) pass through unchanged.
 * Returns the final non-3xx response and the URL it came from.
 * init.signal covers the whole chain, not each hop.
 */
export async function safeFetch(
  url: string | URL,
  init?: { headers?: HeadersInit; signal?: AbortSignal },
  opts?: { maxRedirects?: number },
): Promise<{ response: Response; url: URL }>;

/**
 * Reads the whole body, but never more than maxBytes.
 * - Content-Length above maxBytes: cancels the body and throws without reading it.
 * - Otherwise: reads the stream and counts bytes. Once the count goes over maxBytes,
 *   cancels the reader and throws.
 * The error is ImportError("The page is too large"). Callers outside the page import
 * turn it into their own error.
 * A null body returns an empty array.
 */
export async function readCapped(response: Response, maxBytes: number): Promise<Uint8Array>;
```

`app/server/import/index.ts` re-exports `ImportError`, `assertImportableUrl`, `safeFetch` and `readCapped`. Existing imports from `"../import"` and `"~/server/import"` keep working.

### 3.2 `assertImportableUrl` rules

The WHATWG URL parser (the one workerd uses) rewrites every IPv4 spelling to dotted decimal: `2130706433`, `0x7f.1`, `0177.0.0.1` and `127.1` all become `127.0.0.1`. It also drops a trailing dot after an IPv4 address. It writes IPv6 in brackets. So once the URL is parsed, an IP literal always looks one of two ways, and the guard only has to recognise those two shapes.

1. `new URL(raw)` fails → `ImportError("Invalid URL")`.
2. The scheme is not `http:` or `https:` → `ImportError("Only http(s) links are supported")`.
3. Take `url.hostname`, lowercase it, and remove trailing dots. If nothing is left → blocked.
4. The host starts with `[` (any IPv6, including `[::ffff:8.8.8.8]` and `[2002:7f00:1::]`) → blocked.
5. The host contains only digits and dots (any IPv4 after parsing) → blocked.
6. The host is `localhost` or ends in `.localhost` → blocked.
7. Any other host name → allowed.

Blocked hosts throw `ImportError("Private addresses are not allowed")`. The CIDR tables and the IPv6 parser in today's `url-guard.ts` are deleted. Once every IP literal is blocked, they would be dead code. Rule 5 fails closed, so a dotted string the parser somehow lets through is blocked too. The parser pin test (§6) catches it if workerd ever stops normalising.

### 3.3 `safeFetch` loop

```
current = assertImportableUrl(url)
for hop in 0..maxRedirects:
  res = await fetch(current, { headers, signal, method: "GET", redirect: "manual" })
  if res.status is not 3xx: return { response: res, url: current }
  location = res.headers.get("location")
  await res.body?.cancel()
  if !location: throw ImportError("Redirect without a location")
  if hop == maxRedirects: throw ImportError("Too many redirects")
  next = new URL(location, current)  → parse fails: ImportError("Invalid redirect")
  current = assertImportableUrl(next)
```

With the default of 3, a chain of 3 redirects and then a 200 makes 4 requests and returns the 200. A chain of 4 redirects throws after 4 requests and never asks for the 5th URL. The caller cannot set `method`, `body` or `redirect`, because the type of `init` leaves them out.

### 3.4 Callers in the import module

**`importFromUrl`** (`app/server/import/index.ts`):
1. `safeFetch(raw, { headers, signal: AbortSignal.timeout(10_000) })`.
2. Check the status, then the content type. These checks are unchanged.
3. `readCapped(response, 3 * 1024 * 1024)`.
4. Decode the charset as today, then call `parseProductPage(html, url.toString())`.

The User-Agent is `Mozilla/5.0 (compatible; CimeliaStudio/1.0; +https://inventory.cimelia.pl)` until the domain switch is deployed.

### 3.5 `app/server/images.ts`

```ts
export class ImageError extends Error {}

/**
 * Stores image bytes in R2 under users/<userId>/ and returns the key.
 * The type comes from the magic bytes, not from a header or the file name.
 * Accepted: JPEG, PNG, WebP, GIF, AVIF. Anything else throws ImageError("Unsupported image type").
 */
export async function storeImage(userId: string, bytes: Uint8Array | ArrayBuffer): Promise<string>;

/** Downloads an image from a shop and stores it. Every failure throws ImageError, never anything else. */
export async function storeRemoteImage(userId: string, url: string): Promise<string>;

/** Deletes the key only if it belongs to userId. Otherwise it does nothing. */
export async function deleteImage(userId: string, key: string | null | undefined): Promise<void>;

/** The whole image route: ownership check, R2 read, headers. Returns 404 for a missing session, a foreign key or a missing object. */
export async function serveImage(userId: string | null, key: string): Promise<Response>;

export function ownsImage(userId: string, key: string): boolean;   // unchanged
```

- **Magic bytes** (private helper `sniffImageType(bytes): string | null`):

  | Type | Bytes |
  |---|---|
  | JPEG | `FF D8 FF` |
  | PNG | `89 50 4E 47 0D 0A 1A 0A` |
  | GIF | `GIF87a` or `GIF89a` |
  | WebP | `RIFF` at 0 and `WEBP` at 8 |
  | AVIF | `ftyp` at 4, and `avif` or `avis` at 8 |

  The sniffed type is the stored `contentType` and picks the key extension. `storeImage` no longer takes a `contentType` parameter, and the upload in `item.tsx` stops passing `file.type`.
- **`storeRemoteImage`**:
  1. `safeFetch(url, { headers: { Accept: "image/*" }, signal: AbortSignal.timeout(10_000) })`.
  2. Check `res.ok`.
  3. `readCapped(res, 5 * 1024 * 1024)`.
  4. `storeImage(userId, bytes)`.

  It does not look at the response's `content-type`. The magic bytes decide. Every failure, whatever threw it (`ImportError`, `TypeError`, a `DOMException` `TimeoutError`/`AbortError`, a stream error), becomes `ImageError`. Suggested messages:
  - blocked URL or bad redirect: "Image URL not allowed";
  - over the cap: "Image is too large";
  - not ok: "Image download failed (HTTP n)";
  - network error or timeout: "Image download failed";
  - wrong bytes: "Unsupported image type".

  `saveImported` and `/items/new` already catch only `ImageError`, so the item is saved without a photo.
- **`serveImage`** keeps today's headers (`writeHttpMetadata`, `ETag`, `Cache-Control: private, max-age=31536000, immutable`) and adds `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`. `app/routes/images.ts` becomes a thin adapter: `return serveImage(session?.user.id ?? null, params["*"] ?? "")`.

### 3.6 `imageKey` ownership (service layer)

Today a client can send any `imageKey` string: through `itemInputSchema` (`app/lib/schemas.ts:50`), the hidden field in `item-form.tsx`, and the MCP tools. It can point at another user's R2 object. The `removeImage` action in `item.tsx` then deletes that object.

- `itemService` (`app/server/inventory/items.ts`): extend `assertRefs` to also check `imageKey`. A non-null `imageKey` that fails `ownsImage(userId, key)` throws `InventoryError("invalid", "Image not found")`. `create` and `update` already call `assertRefs`, so the `/items/new` form, the `update` action in `item.tsx` and the MCP tools are all covered, whatever the MCP SDK does with unknown keys. Do not check whether the object exists in R2.
- `deleteImage(userId, key)` is a no-op for a foreign key. This protects the victim even if a row already holds a foreign key from before the fix.
- `item.tsx` `image` and `removeImage` actions: pass `user.id` to `deleteImage`.
- `item-new.tsx` `create` action: today it handles only `InventoryError` with code `"duplicate"`. Add a case for `"invalid"` that returns `data({ intent: "create", values, errors: { imageKey: ["invalid"] } }, { status: 400 })`. Without it, the request ends in a 500.

No data model, migration, MCP tool schema or i18n changes. There are no new routes.

## 4. Steps

Owners: **T** tester, **I** implementer, **S** security-auditor, **V** verifier. Steps 1 and 2 can run at the same time (∥), because §3 fixes the interfaces.

| # | Step | Files | Owner | Depends on |
|---|---|---|---|---|
| 1 ∥ | Tests from §6, red first. Rewrite the allow/block tables. Mock the global `fetch` with `vi.spyOn(globalThis, "fetch")`. | `test/import-guard.test.ts`, `test/images.test.ts` (new) | T | – |
| 2a ∥ | Guard: IP-literal rule (delete the CIDR tables and the IPv6 parser), new `safeFetch` (GET, narrow `init`, throw on 3xx without `Location`), `readCapped`, re-exports | `app/server/import/url-guard.ts`, `app/server/import/index.ts` | I | – |
| 2b | `importFromUrl` uses `readCapped`; User-Agent back to `inventory.cimelia.pl` | `app/server/import/index.ts` | I | 2a |
| 2c | Images: `storeImage` sniffs magic bytes (drops `contentType`), `storeRemoteImage` maps every error to `ImageError`, `deleteImage(userId, key)`, `serveImage` | `app/server/images.ts`, `app/routes/images.ts`, `app/routes/item.tsx` | I | 2a |
| 2d | `imageKey` ownership in `assertRefs`; `item-new.tsx` handles `"invalid"` | `app/server/inventory/items.ts`, `app/routes/item-new.tsx` | I | – (can run with 2a) |
| 3 | Typecheck and tests green. Existing `import-parse.test.ts` and `inventory.test.ts` pass unchanged. | – | I | 1, 2a–2d |
| 4 | Review: IP-literal rule, redirect loop, `readCapped` cancel, magic bytes, image headers, `imageKey` checks, no other `fetch` of user URLs | read-only | S | 3 |
| 5 | Gate: typecheck, tests, and a manual royal-stone.pl import in dev with the photo stored. Check the image response headers in the browser. | – | V | 4 |

## 5. Acceptance criteria

**Guard**
1. `assertImportableUrl` throws `ImportError` for each of these:
   - IPv4 in any spelling: `http://127.0.0.1/`, `http://10.0.0.1/`, `http://192.168.1.1/`, `http://169.254.169.254/`, `http://172.16.0.1/`, `http://100.64.0.1/`, `http://0.0.0.0/`, `http://0/`, `http://2130706433/`, `http://0x7f.1/`, `http://0177.0.0.1/`, `http://127.1/`, `http://127.0.0.1./`;
   - public IPv4, now blocked: `http://93.184.216.34/`, `http://8.8.8.8/`, `http://172.15.0.1/`;
   - IPv6 in any form: `http://[::1]/`, `http://[::]/`, `http://[fd00::1]/`, `http://[fe80::1]/`, `http://[::ffff:127.0.0.1]/`, `http://[::ffff:8.8.8.8]/`, `http://[2002:7f00:1::]/`, `http://[64:ff9b::7f00:1]/`, `https://[2606:4700::1111]/`;
   - local names: `http://localhost/`, `http://LOCALHOST/`, `http://localhost./`, `http://foo.localhost/`, `http://a.b.localhost./`;
   - bad input: `ftp://royal-stone.pl/`, `file:///etc/passwd`, `not a url`.
2. It allows these, and the returned `URL` has the expected `hostname`: `https://royal-stone.pl/pl/products/...`, `http://royal-stone.pl/`, `https://cdn.royal-stone.pl/img/a.jpg`, `https://shop.example/x`, `https://localhost.pl/`, `https://my-localhost.example/`, `https://1password.com/`.
3. It accepts a `URL` object as well as a string.

**`safeFetch`**

4. Every `fetch` call it makes has `method: "GET"` and `redirect: "manual"`.
5. A public URL that redirects to a blocked one (absolute or relative `Location`) throws `ImportError`, and the blocked URL is never requested.
6. 3 public redirects and then a 200 → returns that response, and `url` is the last URL in the chain. 4 redirects → `ImportError("Too many redirects")` after exactly 4 requests.
7. A relative `Location` (`/next`, `next`, `//other.example/x`) resolves against the current hop.
8. A 3xx without `Location` throws `ImportError("Redirect without a location")`.

**`readCapped`**

9. A `Content-Length` above the cap throws before the body is read.
10. A body without `Content-Length` that grows past the cap throws, and the stream's `cancel` is called.
11. A body at or under the cap is returned whole.
12. `importFromUrl` on an oversized page throws `ImportError("The page is too large")`.

**Images**

13. `storeImage` stores JPEG, PNG, GIF, WebP and AVIF bytes with the sniffed `contentType`. Other bytes (HTML, SVG, empty) throw `ImageError`, and nothing is written to R2.
14. `storeRemoteImage` throws only `ImageError` for: a blocked URL, a redirect to a blocked URL, a fetch that throws `TypeError` or `TimeoutError`, an image over 5 MB, non-image bytes labelled `image/png`, and an HTTP error.
15. `saveImported` with a product whose image fetch throws `TypeError` creates the item with `imageKey: null`.
16. `serveImage` for the owner returns 200 with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`. For another user, or with no session, it returns 404.

**`imageKey` ownership**

17. `items.create` and `items.update` with another user's `imageKey` throw `InventoryError` with code `"invalid"`. Their own key and `null` are accepted.
18. `deleteImage(bob, aliceKey)` leaves Alice's R2 object in place. `deleteImage(alice, aliceKey)` deletes it.
19. `/items/new` with a foreign `imageKey` answers 400, not 500.

**Code shape**

20. In `app/server/import/` and `app/server/images.ts`, only `url-guard.ts` calls `fetch`. `grep -rn 'redirect: "follow"' app` finds nothing. `grep -rn "studio.cimelia.pl" app/server/import` finds nothing.
21. `pnpm --dir studio typecheck` and `pnpm --dir studio test` pass.

## 6. Tests

All tests run in workerd, so they check workerd's own URL parser. Mock the network with `vi.spyOn(globalThis, "fetch")` and restore it in `afterEach`. No test uses the real network.

**`test/import-guard.test.ts`** (rewrite the existing file)
- **Block table** (`it.each`): every URL in acceptance 1 throws `ImportError`. It must include `[::ffff:8.8.8.8]`, `[2002:7f00:1::]` and `93.184.216.34`. The existing allow rows for `93.184.216.34`, `172.15.0.1`, `172.32.0.1`, `100.63.255.255` and `[2606:4700::1111]` move into this table.
- **Allow table** (`it.each`): every URL in acceptance 2 is allowed, and `hostname` matches. It includes the long royal-stone.pl product URL already in the file.
- `assertImportableUrl(new URL("https://royal-stone.pl/"))` works.
- **Parser pin:** `new URL("http://2130706433/").hostname === "127.0.0.1"`, `new URL("http://0x7f.1/").hostname === "127.0.0.1"`, and `new URL("http://[::ffff:127.0.0.1]/").hostname === "[::ffff:7f00:1]"`. If workerd ever stops normalising, these fail first.
- **`safeFetch`** with a fake network that records each URL and `init`:
  - 200 straight away → returned, 1 request;
  - public → 302 `Location: http://127.0.0.1/` → `ImportError`, 1 request;
  - public → 307 `Location: http://[::ffff:7f00:1]/` → `ImportError`, 1 request;
  - public → 301 `Location: /next` → 200: returned `url` is `https://shop.example/next`, 2 requests;
  - `Location: next` from `https://shop.example/a/b` → `https://shop.example/a/next`;
  - 3 redirects → 200: response returned, `url` is the final URL, 4 requests;
  - 4 redirects → `ImportError("Too many redirects")`, exactly 4 requests;
  - 302 without `Location` → `ImportError("Redirect without a location")`;
  - every recorded call has `method === "GET"` and `redirect === "manual"`;
  - `fetch` throws `TypeError` → `safeFetch` rejects with that `TypeError`.
- **`readCapped`**:
  - a 10-byte body with cap 100 → 10 bytes;
  - a body of exactly the cap → returned;
  - `Content-Length: 10485760` with cap 1 MB → throws, and the body's `pull` was never called. If workerd overwrites a hand-set `Content-Length` on `new Response`, pass a stub `{ headers, body }` cast to `Response`;
  - an endless `ReadableStream` (64 KB chunks forever, no `Content-Length`) with cap 1 MB → throws, and the stream's `cancel` callback was called.
- **`importFromUrl`**:
  - public → private redirect → `ImportError`, private URL never requested (keep the existing test);
  - public → public redirect → product parsed (keep the existing test);
  - endless HTML stream → `ImportError` with message `"The page is too large"`;
  - the request's `User-Agent` contains `+https://inventory.cimelia.pl`.

**`test/images.test.ts`** (new, D1 + R2 integration; build users like `makeUser` in `inventory.test.ts`)
- **Magic bytes:** tiny valid headers for JPEG, PNG, GIF, WebP and AVIF are each stored. `env.IMAGES.head(key)` shows the sniffed `contentType`, and the key ends in the right extension. HTML bytes, `<svg ...>` bytes and an empty buffer → `ImageError`, and `env.IMAGES.list({ prefix: "users/<id>/" })` is empty.
- **`storeRemoteImage`**, each case → `ImageError`:
  - `http://10.0.0.1/a.jpg`;
  - a redirect to `http://127.0.0.1/` (keep the existing test);
  - `fetch` throws `TypeError`;
  - `fetch` throws `new DOMException("timeout", "TimeoutError")`;
  - an endless body;
  - `<html>` bytes with `content-type: image/png`;
  - HTTP 404.
- **`storeRemoteImage`** with real PNG bytes behind `content-type: application/octet-stream` → stored as `image/png`.
- **`saveImported`:** a product with `imageUrl`, where `fetch` throws `TypeError` for that URL → `{ created: true }`, and `item.imageKey === null`.
- **Cross-user `imageKey`:**
  - Alice stores a PNG and gets `aliceKey`;
  - `bob.items.create({ ..., imageKey: aliceKey })` → `InventoryError` with code `"invalid"`;
  - Bob creates his own item; `bob.items.update(id, { imageKey: aliceKey })` → `"invalid"`;
  - `bob.items.update(id, { imageKey: null })` works;
  - `deleteImage(bobId, aliceKey)` → `env.IMAGES.get(aliceKey)` is still not null;
  - `deleteImage(aliceId, aliceKey)` → null.
- **`serveImage`:**
  - `serveImage(aliceId, aliceKey)` → 200, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Content-Type: image/png`;
  - `serveImage(bobId, aliceKey)` → 404;
  - `serveImage(null, aliceKey)` → 404;
  - a missing own key → 404.

**Manual check (step 5, no e2e file):** in dev, import a royal-stone.pl product link with `save`. The item has a photo. The `/images/...` response shows both new headers in devtools.

## 7. Risks

- **Accepted risk, DNS:** a public name that resolves to a private IP (`127.0.0.1.nip.io`, DNS rebinding) passes the guard. Workers cannot resolve DNS before `fetch`. This Worker's egress is the public internet only, with no Tunnel or VPC bindings, so private networks cannot be reached anyway. If such a binding is ever added, this guard is not enough. Write that into the comment at the top of `url-guard.ts`.
- **False positives:** a shop or CDN served from a bare IP is now refused. Real shops use domain names (chief's decision). The allow table pins the look-alikes (`localhost.pl`, `1password.com`) so the rules do not reach too far.
- **Behaviour change in redirects:** before, redirects had no limit. Now there are at most 3. Shop pages normally redirect 0 to 2 times (http to https, trailing slash).
- **Behaviour change in images:** the stored type now comes from the bytes. A CDN that sends `application/octet-stream` used to fail and now works. An SVG used to be refused and still is.
- **`readCapped` and memory:** the image cap is 5 MB and the page cap is 3 MB, both well under the 128 MB Worker limit. The stream is read in chunks, and reading stops at the cap. Today the whole body is buffered before the size check.
- **`Response.url` in manual mode:** the base URL for parsing comes from the `url` that `safeFetch` returns, not from `res.url`.
- **Timeout:** one `AbortSignal.timeout(10_000)` covers the whole chain and the body read.
- **`imageKey` check and old rows:** a row that already holds a foreign key (only possible through tampering) can no longer be saved through the edit form until its photo is removed. `removeImage` still works and no longer deletes the other user's file.
- **Migrations:** none. **Bindings:** none new.

## 8. Open questions

None. Revision 1's question (IP-literal rule versus range lists) is settled: block every IP literal.

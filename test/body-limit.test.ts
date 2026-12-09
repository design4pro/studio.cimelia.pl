/**
 * Request body size limit at the Worker entry (workers/app.ts).
 *
 * The route actions read the body with request.formData(), which buffers all of it. The Worker
 * must refuse an oversize or unsized POST to an app route before React Router runs, so no route
 * action ever pulls the body:
 *   - no Content-Length            -> 411
 *   - Content-Length over 64 KB    -> 413
 *   - POST /items/:id and POST /catalog/:id (image uploads) keep their own cap of
 *     MAX_IMAGE_BYTES + 64 KB, over it -> 413
 *
 * These tests call the real Worker default export. The React Router server build is a virtual
 * module that only the React Router Vite plugin provides, so it is mocked below with a build made
 * from the real route modules (root middleware, app layout guard, /login, /items/:id, /catalog/new
 * and /catalog/:id) and a
 * stub document renderer. Everything between the Worker and the route action is real.
 */
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { encodeMask } from "~/lib/beading/grid";
import { SYMBOLS } from "~/lib/beading/palette";
import { DESIGN_FILE_MAX_BYTES } from "~/lib/design-file-limit";
import { designCreateSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { bodyLimitFor } from "~/server/body-limit";
import { MAX_IMAGE_BYTES } from "~/server/images";
import { inventory } from "~/server/inventory";
import { largestDesignFile, widestDesignFile } from "./design-import-fixtures";

vi.mock("virtual:react-router/server-build", async () => {
  const root = await import("~/root");
  const layout = await import("~/routes/app-layout");
  const login = await import("~/routes/login");
  const item = await import("~/routes/item");
  const itemNew = await import("~/routes/item-new");
  const signup = await import("~/routes/signup");
  const logout = await import("~/routes/logout");
  const catalogNew = await import("~/routes/catalog-new");
  const catalogBead = await import("~/routes/catalog-bead");
  // Phase 2a routes (plan bead-designer-phase-2 §3.12). Loaded tolerantly so the rest of this file still runs
  // while step 2a.10 builds them; the design tests below fail on their own if a module is missing.
  const design = await import("~/routes/design").catch(() => ({}));
  const designSave = await import("~/routes/design-save").catch(() => ({}));
  const designImport = await import("~/routes/design-import").catch(() => ({}));
  const designReferenceImage = await import("~/routes/design-reference-image");
  const designNew = await import("~/routes/design-new");
  const stockImport = await import("~/routes/stock-import");
  // Read loosely and keep only the handlers a module really exports, so this mock still loads
  // while the catalog routes are being built.
  const handlers = (mod: object) =>
    Object.fromEntries(Object.entries(mod).filter(([k, v]) => (k === "loader" || k === "action") && typeof v === "function"));
  const routes = {
    root: { id: "root", path: "", module: { middleware: root.middleware, loader: root.loader } },
    "routes/login": { id: "routes/login", parentId: "root", path: "login", module: { loader: login.loader, action: login.action } },
    "routes/signup": { id: "routes/signup", parentId: "root", path: "signup", module: { loader: signup.loader, action: signup.action } },
    "routes/logout": { id: "routes/logout", parentId: "root", path: "logout", module: { loader: logout.loader, action: logout.action } },
    "routes/app-layout": { id: "routes/app-layout", parentId: "root", module: { middleware: layout.middleware } },
    "routes/item-new": {
      id: "routes/item-new",
      parentId: "routes/app-layout",
      path: "items/new",
      module: { loader: itemNew.loader, action: itemNew.action },
    },
    "routes/item": {
      id: "routes/item",
      parentId: "routes/app-layout",
      path: "items/:id",
      module: { loader: item.loader, action: item.action },
    },
    "routes/catalog-new": { id: "routes/catalog-new", parentId: "routes/app-layout", path: "catalog/new", module: handlers(catalogNew) },
    "routes/catalog-bead": { id: "routes/catalog-bead", parentId: "routes/app-layout", path: "catalog/:id", module: handlers(catalogBead) },
    "routes/stock-import": {
      id: "routes/stock-import",
      parentId: "routes/app-layout",
      path: "stock-import",
      module: handlers(stockImport),
    },
    "routes/design-new": { id: "routes/design-new", parentId: "routes/app-layout", path: "designs/new", module: handlers(designNew) },
    "routes/design": { id: "routes/design", parentId: "routes/app-layout", path: "designs/:id", module: handlers(design) },
    "routes/design-save": {
      id: "routes/design-save",
      parentId: "routes/app-layout",
      path: "designs/:id/save",
      module: handlers(designSave),
    },
    "routes/design-import": {
      id: "routes/design-import",
      parentId: "routes/app-layout",
      path: "designs/import",
      module: handlers(designImport),
    },
    "routes/design-reference-image": {
      id: "routes/design-reference-image",
      parentId: "routes/app-layout",
      path: "designs/:id/reference-image",
      module: handlers(designReferenceImage),
    },
  };
  const assetRoutes = Object.fromEntries(
    Object.values(routes).map((r) => [
      r.id,
      {
        id: r.id,
        parentId: "parentId" in r ? r.parentId : undefined,
        path: r.path,
        module: "",
        hasAction: "action" in r.module,
        hasLoader: "loader" in r.module,
        hasClientAction: false,
        hasClientLoader: false,
        hasClientMiddleware: false,
        hasErrorBoundary: false,
      },
    ]),
  );
  return {
    entry: {
      module: {
        // Stub renderer: keep the status React Router chose, skip React rendering.
        default: (_req: Request, status: number, headers: Headers) => new Response(`document ${status}`, { status, headers }),
      },
    },
    routes,
    assets: { entry: { module: "", imports: [] }, routes: assetRoutes, url: "", version: "test" },
    publicPath: "/",
    assetsBuildDirectory: "build/client",
    future: {},
    ssr: true,
    isSpaMode: false,
    prerender: [],
    routeDiscovery: { mode: "lazy", manifestPath: "/__manifest" },
    // vi.mock throws on any missing export, so the optional build fields are listed explicitly.
    basename: undefined,
    allowedActionOrigins: undefined,
    unstable_apiOnly: undefined,
    unstable_apiServerOrigin: undefined,
    unstable_getCriticalCss: undefined,
  };
});

const { default: worker } = await import("../workers/app");

const ORIGIN = "http://localhost:5173";
const KB = 1024;
const APP_ROUTE_LIMIT = 64 * KB;
const ITEM_ROUTE_LIMIT = MAX_IMAGE_BYTES + 64 * KB;
const CHUNK = 64 * KB;
const enc = new TextEncoder();

async function callWorker(request: Request) {
  const ctx = createExecutionContext();
  const res = await worker.fetch!(request as never, env as never, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

/**
 * A body of `head`, then `padBytes` filler bytes, then `tail`. `meter.pulled` counts the bytes
 * anyone has read from the stream. `length` is the exact size.
 */
function meteredBody(head: Uint8Array, padBytes: number, tail: Uint8Array, contentType: string, fill = 0) {
  const length = head.byteLength + padBytes + tail.byteLength;
  const meter = { pulled: 0 };
  let sentHead = false;
  let sentPad = 0;
  let sentTail = false;
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        let chunk: Uint8Array;
        if (!sentHead) {
          sentHead = true;
          chunk = head;
        } else if (sentPad < padBytes) {
          const n = Math.min(CHUNK, padBytes - sentPad);
          sentPad += n;
          chunk = new Uint8Array(n).fill(fill);
        } else if (!sentTail) {
          sentTail = true;
          chunk = tail;
        } else {
          return controller.close();
        }
        meter.pulled += chunk.byteLength;
        controller.enqueue(chunk);
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, meter, length, contentType };
}

/** A real multipart body: the given text fields, then a file part of `file.bytes` zeros. */
function meteredMultipart(fields: Record<string, string>, file: { name: string; filename: string; type: string; bytes: number }) {
  const boundary = `----cimelia${crypto.randomUUID().replaceAll("-", "")}`;
  let headText = "";
  for (const [k, v] of Object.entries(fields)) {
    headText += `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`;
  }
  headText += `--${boundary}\r\nContent-Disposition: form-data; name="${file.name}"; filename="${file.filename}"\r\nContent-Type: ${file.type}\r\n\r\n`;
  return meteredBody(enc.encode(headText), file.bytes, enc.encode(`\r\n--${boundary}--\r\n`), `multipart/form-data; boundary=${boundary}`);
}

/** A JSON object whose string field `pad` is filled with "a" so the body is exactly `totalBytes` long. */
function paddedJson(fields: Record<string, unknown>, totalBytes: number) {
  const head = enc.encode(`${JSON.stringify(fields).slice(0, -1)},"pad":"`);
  const tail = enc.encode(`"}`);
  const padBytes = totalBytes - head.byteLength - tail.byteLength;
  if (padBytes < 0) throw new Error("totalBytes too small for the JSON fields");
  return meteredBody(head, padBytes, tail, "application/json", 0x61);
}

const LOGIN_FIELDS = { email: "nobody@example.test", password: "not-a-real-password" };

/** A form post padded with an extra file field, so the body is exactly `totalBytes` long. */
function paddedForm(totalBytes: number, fields: Record<string, string> = LOGIN_FIELDS) {
  const probe = meteredMultipart(fields, { name: "pad", filename: "pad.bin", type: "application/octet-stream", bytes: 0 });
  const padBytes = totalBytes - probe.length;
  if (padBytes < 0) throw new Error("totalBytes too small for the login fields");
  const body = meteredMultipart(fields, { name: "pad", filename: "pad.bin", type: "application/octet-stream", bytes: padBytes });
  expect(body.length).toBe(totalBytes);
  return body;
}

function postWithLength(path: string, body: ReturnType<typeof meteredBody>, headers: Record<string, string> = {}) {
  const request = new Request(`${ORIGIN}${path}`, {
    method: "POST",
    body: body.stream,
    headers: { origin: ORIGIN, "content-type": body.contentType, "content-length": String(body.length), ...headers },
  });
  expect(request.headers.get("content-length")).toBe(String(body.length)); // runtime kept the header
  return request;
}

/** Signs a new user up through the Worker (Better Auth) and returns their id and session cookie. */
async function signUp() {
  const email = `body-limit+${crypto.randomUUID()}@example.test`;
  // Explicit Content-Length, as a real client sends it (workerd does not add one to a constructed Request).
  const json = enc.encode(JSON.stringify({ name: "Body Limit", email, password: "test-password-123" }));
  const res = await callWorker(
    new Request(`${ORIGIN}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { origin: ORIGIN, "content-type": "application/json", "content-length": String(json.byteLength) },
      body: json,
    }),
  );
  expect(res.status).toBe(200);
  const { user } = (await res.json()) as { user: { id: string } };
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  expect(cookie).toContain("session_token");
  return { userId: user.id, cookie };
}

async function itemFor(userId: string) {
  const inv = inventory(createDb(env.DB), userId);
  return inv.items.create({ name: "Miyuki Delica DB-0010", unit: "g" });
}

// Load the server build (root + every route module above) once, outside any test's 5 s budget.
// The first request to reach React Router pays that cold load; in a full parallel run it took
// ~4 s even with the barrels pre-bundled, so it landed on the first /login control test.
beforeAll(async () => {
  await callWorker(new Request(`${ORIGIN}/login`));
}, 30_000);

describe("Worker refuses oversize or unsized POST bodies on app routes before reading them", () => {
  it("POST /login with Content-Length 10 MB: 413 and 0 bytes pulled", async () => {
    const body = paddedForm(10 * 1024 * KB);
    const res = await callWorker(postWithLength("/login", body));
    expect.soft(res.status).toBe(413);
    expect(body.meter.pulled).toBe(0);
  });

  it("POST /login just over 64 KB: 413 and 0 bytes pulled", async () => {
    const body = paddedForm(APP_ROUTE_LIMIT + 1);
    const res = await callWorker(postWithLength("/login", body));
    expect.soft(res.status).toBe(413);
    expect(body.meter.pulled).toBe(0);
  });

  it("POST /login with no Content-Length (streamed body): 411 and 0 bytes pulled", async () => {
    const body = paddedForm(32 * KB);
    const request = new Request(`${ORIGIN}/login`, {
      method: "POST",
      body: body.stream,
      headers: { origin: ORIGIN, "content-type": body.contentType },
    });
    expect(request.headers.get("content-length")).toBeNull(); // precondition: really unsized
    const res = await callWorker(request);
    expect.soft(res.status).toBe(411);
    expect(body.meter.pulled).toBe(0);
  });

  it("control: a normal small POST /login still reaches the action (wrong password, not 411/413)", async () => {
    const form = new FormData();
    form.set("email", "nobody@example.test");
    form.set("password", "not-a-real-password");
    // Serialise the form with an exact Content-Length, as a browser form post sends it.
    // (workerd does not add Content-Length to a Request built from a FormData body.)
    const encoded = new Response(form);
    const bytes = await encoded.arrayBuffer();
    const request = new Request(`${ORIGIN}/login`, {
      method: "POST",
      body: bytes,
      headers: { origin: ORIGIN, "content-type": encoded.headers.get("content-type")!, "content-length": String(bytes.byteLength) },
    });
    expect(request.headers.get("content-length")).toBe(String(bytes.byteLength));
    const res = await callWorker(request);
    expect([411, 413]).not.toContain(res.status);
    // The action ran: unknown credentials come back as a 400 form error, not a redirect.
    expect(res.status).toBe(400);
  });

  it("control: GET /login is unaffected", async () => {
    const res = await callWorker(new Request(`${ORIGIN}/login`));
    expect(res.status).toBe(200);
  });
});

describe("Worker keeps the larger image cap for POST /items/:id", () => {
  const image = (bytes: number) => ({ name: "image", filename: "big.png", type: "image/png", bytes });

  it("image upload just under MAX_IMAGE_BYTES + 64 KB: not 411/413, and the body reaches the action", async () => {
    const { userId, cookie } = await signUp();
    const item = await itemFor(userId);
    const probe = meteredMultipart({ intent: "image" }, image(0));
    const body = meteredMultipart({ intent: "image" }, image(ITEM_ROUTE_LIMIT - probe.length));
    expect(body.length).toBe(ITEM_ROUTE_LIMIT);
    const res = await callWorker(postWithLength(`/items/${item.id}`, body, { cookie }));
    expect([411, 413]).not.toContain(res.status);
    expect(body.meter.pulled).toBe(body.length);
  });

  it("image upload over MAX_IMAGE_BYTES + 64 KB: 413 and 0 bytes pulled", async () => {
    const { userId, cookie } = await signUp();
    const item = await itemFor(userId);
    const probe = meteredMultipart({ intent: "image" }, image(0));
    const body = meteredMultipart({ intent: "image" }, image(ITEM_ROUTE_LIMIT + 1 - probe.length));
    expect(body.length).toBe(ITEM_ROUTE_LIMIT + 1);
    const res = await callWorker(postWithLength(`/items/${item.id}`, body, { cookie }));
    expect.soft(res.status).toBe(413);
    expect(body.meter.pulled).toBe(0);
  });

  it("control: GET /items/:id for the owner is unaffected", async () => {
    const { userId, cookie } = await signUp();
    const item = await itemFor(userId);
    const res = await callWorker(new Request(`${ORIGIN}/items/${item.id}`, { headers: { cookie } }));
    expect(res.status).toBe(200);
  });
});

describe("Worker body limit: gap cases", () => {
  it("(a) POST /items/new at 64 KB + 1 gets the 64 KB limit, not the image cap: 413 and 0 bytes pulled", async () => {
    const { cookie } = await signUp();
    const body = paddedForm(APP_ROUTE_LIMIT + 1, { intent: "create", name: "Miyuki Delica DB-0010", unit: "g" });
    const res = await callWorker(postWithLength("/items/new", body, { cookie }));
    expect.soft(res.status).toBe(413);
    expect(body.meter.pulled).toBe(0);
  });

  it("(b) a bodiless POST /logout with no Content-Length is not refused with 411", async () => {
    const request = new Request(`${ORIGIN}/logout`, { method: "POST", headers: { origin: ORIGIN } });
    expect(request.body).toBeNull(); // precondition: really bodiless
    expect(request.headers.get("content-length")).toBeNull(); // precondition: no header
    const res = await callWorker(request);
    expect(res.status).not.toBe(411);
    expect(res.status).not.toBe(413);
  });

  it.each(["abc", "-1"])("(c) POST /login with Content-Length %j: 400 and 0 bytes pulled", async (value) => {
    const body = paddedForm(1 * KB);
    const request = new Request(`${ORIGIN}/login`, {
      method: "POST",
      body: body.stream,
      headers: { origin: ORIGIN, "content-type": body.contentType, "content-length": value },
    });
    expect(request.headers.get("content-length")).toBe(value); // runtime kept the bad header
    const res = await callWorker(request);
    expect.soft(res.status).toBe(400);
    expect(body.meter.pulled).toBe(0);
  });

  it("(d) POST /api/auth/sign-in/email at 64 KB + 1: 413 and 0 bytes pulled", async () => {
    const body = paddedJson(LOGIN_FIELDS, APP_ROUTE_LIMIT + 1);
    const res = await callWorker(postWithLength("/api/auth/sign-in/email", body));
    expect.soft(res.status).toBe(413);
    expect(body.meter.pulled).toBe(0);
  });

  it("control: POST /api/auth/sign-in/email with a small body still reaches Better Auth (401, not 411/413)", async () => {
    const json = enc.encode(JSON.stringify(LOGIN_FIELDS));
    const res = await callWorker(
      new Request(`${ORIGIN}/api/auth/sign-in/email`, {
        method: "POST",
        body: json,
        headers: { origin: ORIGIN, "content-type": "application/json", "content-length": String(json.byteLength) },
      }),
    );
    expect(res.status).toBe(401);
  });

  it("(e) POST /mcp at 64 KB + 1: 413 and 0 bytes pulled", async () => {
    const body = paddedJson({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }, APP_ROUTE_LIMIT + 1);
    const res = await callWorker(postWithLength("/mcp", body, { accept: "application/json, text/event-stream" }));
    expect.soft(res.status).toBe(413);
    expect(body.meter.pulled).toBe(0);
  });

  it("(e) DELETE /mcp with no body is not refused with 411", async () => {
    const request = new Request(`${ORIGIN}/mcp`, { method: "DELETE", headers: { origin: ORIGIN } });
    expect(request.body).toBeNull();
    const res = await callWorker(request);
    expect(res.status).not.toBe(411);
  });

  it("control: OPTIONS /mcp preflight still answers 204 with CORS headers", async () => {
    const res = await callWorker(
      new Request(`${ORIGIN}/mcp`, {
        method: "OPTIONS",
        headers: { origin: "https://inspector.example", "access-control-request-method": "POST" },
      }),
    );
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("(f) POST /signup at 10 MB: 413 and 0 bytes pulled", async () => {
    const body = paddedForm(10 * 1024 * KB, { name: "Nobody", ...LOGIN_FIELDS });
    const res = await callWorker(postWithLength("/signup", body));
    expect.soft(res.status).toBe(413);
    expect(body.meter.pulled).toBe(0);
  });
});

describe("bodyLimitFor(method, path): which requests get the image cap", () => {
  // Independent literals: 64 KB, and the 5 MB photo cap plus 64 KB for the other form fields.
  const DEFAULT = 64 * 1024;
  const IMAGE = 5 * 1024 * 1024 + 64 * 1024;

  it.each([
    ["POST", "/items/x"],
    ["POST", "/items/x.data"],
    ["POST", "/items/x/_.data"],
    ["POST", "/items/x/"],
    ["POST", "/catalog/x"],
    ["POST", "/catalog/x.data"],
    ["POST", "/catalog/x/_.data"],
    ["POST", "/catalog/x/"],
  ])("%s %s gets the image cap", (method, path) => {
    expect(bodyLimitFor(method, path)).toBe(IMAGE);
  });

  it.each([
    ["POST", "/items/new"],
    ["POST", "/items/new.data"],
    ["POST", "/items/new/_.data"],
    ["POST", "/items/NEW"],
    ["POST", "/items/%6Eew"],
    ["POST", "/items/new/"],
    ["PUT", "/items/x"],
    ["PATCH", "/items/x"],
    ["DELETE", "/items/x"],
    ["POST", "/login"],
    ["POST", "/items"],
    ["POST", "/items/x/extra"],
    ["POST", "/catalog/new"],
    ["POST", "/catalog/new.data"],
    ["POST", "/catalog/new/_.data"],
    ["POST", "/catalog/NEW"],
    ["POST", "/catalog/%6Eew"],
    ["POST", "/catalog/new/"],
    ["POST", "/catalog/link-candidates"],
    ["POST", "/catalog/link-candidates.data"],
    ["POST", "/catalog/LINK-CANDIDATES"],
    ["POST", "/catalog"],
    ["POST", "/catalog.data"],
    ["POST", "/catalog/x/extra"],
    ["PUT", "/catalog/x"],
    ["PATCH", "/catalog/x"],
    ["DELETE", "/catalog/x"],
    // Phase 2a (plan bead-designer-phase-2 §3.12, A16): these /designs/... POSTs keep the 64 KB cap.
    ["POST", "/designs/x/save.data"],
    ["POST", "/designs/x/save/"],
    ["POST", "/designs/x/save/_.data"],
    ["POST", "/designs/x"],
    ["POST", "/designs/x.data"],
    ["POST", "/designs/x/_.data"],
    ["POST", "/designs/new"],
    ["POST", "/designs/new.data"],
    ["POST", "/designs/bead-picker"],
    ["POST", "/designs/import.data"],
    ["POST", "/designs/IMPORT"],
    ["POST", "/designs"],
    ["POST", "/designs.data"],
    // The Bulk action post of the stock list (spec #76), as a document post and as a fetcher sends it.
    ["POST", "/"],
    ["POST", "/_root.data"],
    // Near misses: look like an upload route's /<prefix>/:id but are not one.
    ["POST", "/items/x/save"],
    ["POST", "/catalog/x/save"],
    ["POST", "/designs-catalog/x"],
    ["POST", "/my-items/x"],
  ])("%s %s gets 64 KB", (method, path) => {
    expect(bodyLimitFor(method, path)).toBe(DEFAULT);
  });
});

describe("bodyLimitFor: POST /designs/import takes a Design file", () => {
  // Independent literal: 128 KiB.
  it("decision 3 (review): POST /designs/import gets 128 KiB", () => {
    expect(bodyLimitFor("POST", "/designs/import")).toBe(128 * 1024);
    expect(DESIGN_FILE_MAX_BYTES).toBe(128 * 1024);
  });

  it.each([
    ["GET", "/designs/import"],
    ["PUT", "/designs/import"],
    ["POST", "/designs/import/extra"],
    ["POST", "/designs/x/import"],
    ["POST", "/designs/imports"],
    ["POST", "/designs/important"],
    ["POST", "/my-designs/import"],
  ])("near miss: %s %s keeps 64 KB", (method, path) => {
    expect(bodyLimitFor(method, path)).toBe(64 * 1024);
  });
});

describe("bodyLimitFor: POST /designs/:id/save carries every Colourway", () => {
  it("spec #105 save: POST /designs/<id>/save gets 256 KiB", () => {
    expect(bodyLimitFor("POST", "/designs/abc-123/save")).toBe(256 * 1024);
  });

  it.each([
    ["GET", "/designs/x/save"],
    ["PUT", "/designs/x/save"],
    ["PATCH", "/designs/x/save"],
    ["DELETE", "/designs/x/save"],
    ["POST", "/designs/x/save.data"],
    ["POST", "/designs/x/save/"],
    ["POST", "/designs/x/save/_.data"],
    ["POST", "/designs/x/save/extra"],
    ["POST", "/designs/x/Save"],
    ["POST", "/Designs/x/save"],
    ["POST", "/designs/x/saves"],
    ["POST", "/designs/x/tracker"],
    ["POST", "/designs//save"],
    ["POST", "/designs/save"],
    ["POST", "/designs/x/y/save"],
    ["POST", "/my-designs/x/save"],
    ["POST", "/designs/x/save-all"],
  ])("spec #105 save: near miss, %s %s keeps 64 KB", (method, path) => {
    expect(bodyLimitFor(method, path)).toBe(64 * 1024);
  });
});

describe("bodyLimitFor: POST /stock-import takes a list of rows", () => {
  it("decision U4: POST /stock-import gets 256 KiB", () => {
    expect(bodyLimitFor("POST", "/stock-import")).toBe(256 * 1024);
  });

  it.each([
    ["GET", "/stock-import"],
    ["PUT", "/stock-import"],
    ["POST", "/stock-import/"],
    ["POST", "/stock-import/extra"],
    ["POST", "/stock-import.data"],
    ["POST", "/Stock-Import"],
    ["POST", "/stock-imports"],
    ["POST", "/designs/stock-import"],
  ])("decision U4: near miss, %s %s keeps 64 KB", (method, path) => {
    expect(bodyLimitFor(method, path)).toBe(64 * 1024);
  });
});

/** As above: these Requests carry an explicit Content-Length, so how a browser frames its fetch is an after-deploy check. */
describe("Worker: stock import body size", () => {
  const LIMIT = 256 * 1024;
  const PREVIEW = { intent: "preview", mode: "add", rows: [["DB-0010", 5]] };

  it("decision U4: POST /stock-import at exactly 256 KiB: 200 and the whole body read", async () => {
    const { cookie } = await signUp();
    const body = paddedJson(PREVIEW, LIMIT);
    const res = await callWorker(postWithLength("/stock-import", body, { cookie }));
    expect(res.status).toBe(200);
    expect(body.meter.pulled).toBe(body.length);
    expect(await res.json()).toMatchObject({ counts: { unmatched: 1 } });
  });

  it("decision U4: POST /stock-import at 256 KiB + 1: 413 and 0 bytes pulled", async () => {
    const { cookie } = await signUp();
    const body = paddedJson(PREVIEW, LIMIT + 1);
    const res = await callWorker(postWithLength("/stock-import", body, { cookie }));
    expect.soft(res.status).toBe(413);
    expect(body.meter.pulled).toBe(0);
  });

  it("a POST /stock-import from another origin is refused", async () => {
    const { cookie } = await signUp();
    const body = paddedJson(PREVIEW, 1 * KB);
    const res = await callWorker(postWithLength("/stock-import", body, { cookie, origin: "https://evil.example" }));
    expect(res.status).toBe(403);
    expect(body.meter.pulled).toBe(0);
  });
});

describe("bodyLimitFor: POST /designs/:id/reference-image takes a photo", () => {
  // Independent literal: 5 MiB of image plus 64 KiB for the boundaries and the placement fields.
  const IMAGE = 5 * 1024 * 1024 + 64 * 1024;

  it("decision U2: POST /designs/<id>/reference-image gets the image cap", () => {
    expect(bodyLimitFor("POST", "/designs/abc-123/reference-image")).toBe(IMAGE);
  });

  it.each([
    ["GET", "/designs/x/reference-image"],
    ["PUT", "/designs/x/reference-image"],
    ["DELETE", "/designs/x/reference-image"],
    ["POST", "/designs/x/Reference-Image"],
    ["POST", "/Designs/x/reference-image"],
    ["POST", "/designs/x/reference-image/"],
    ["POST", "/designs/x/reference-image/extra"],
    ["POST", "/designs/x/reference-image.data"],
    ["POST", "/designs/x/reference-images"],
    ["POST", "/designs//reference-image"],
    ["POST", "/designs/reference-image"],
    ["POST", "/designs/x/y/reference-image"],
    ["POST", "/my-designs/x/reference-image"],
  ])("near miss: %s %s keeps 64 KB", (method, path) => {
    expect(bodyLimitFor(method, path)).toBe(64 * 1024);
  });

  it("decision U2: POST /designs/import keeps its own 128 KiB", () => {
    expect(bodyLimitFor("POST", "/designs/import")).toBe(128 * 1024);
  });
});

describe("Worker: single-fetch image upload (what the UI's fetcher posts)", () => {
  it("POST /items/<id>.data with an image just under the cap: not 411/413, and the body reaches the action", async () => {
    const { userId, cookie } = await signUp();
    const item = await itemFor(userId);
    const image = (bytes: number) => ({ name: "image", filename: "big.png", type: "image/png", bytes });
    const probe = meteredMultipart({ intent: "image" }, image(0));
    const body = meteredMultipart({ intent: "image" }, image(ITEM_ROUTE_LIMIT - probe.length));
    expect(body.length).toBe(ITEM_ROUTE_LIMIT);
    const res = await callWorker(postWithLength(`/items/${item.id}.data`, body, { cookie }));
    expect([411, 413]).not.toContain(res.status);
    expect(body.meter.pulled).toBe(body.length);
  });
});

async function beadFor(userId: string) {
  const inv = inventory(createDb(env.DB), userId);
  return inv.beads.create({ name: "Miyuki Delica DB-0010", brand: "Miyuki", manufacturerCode: "DB-0010" });
}

/**
 * Rev 2 (plan §3.12, acceptance 26): the bead photo upload posts to /catalog/<id>.data (the photo
 * panel's fetcher). Needs an after-deploy check: these Requests are built in JS with an explicit
 * Content-Length; how a real browser upload is framed over HTTP/2 or HTTP/3 is not shown here.
 */
describe("Worker: catalog photo upload", () => {
  const image = (bytes: number) => ({ name: "image", filename: "big.png", type: "image/png", bytes });

  it("POST /catalog/<id>.data with intent=image at exactly the cap: not 411/413, and the whole body reaches the action", async () => {
    const { userId, cookie } = await signUp();
    const bead = await beadFor(userId);
    const probe = meteredMultipart({ intent: "image" }, image(0));
    const body = meteredMultipart({ intent: "image" }, image(ITEM_ROUTE_LIMIT - probe.length));
    expect(body.length).toBe(ITEM_ROUTE_LIMIT);
    const res = await callWorker(postWithLength(`/catalog/${bead.id}.data`, body, { cookie }));
    expect([411, 413]).not.toContain(res.status);
    expect(body.meter.pulled).toBe(body.length);
  });

  it("POST /catalog/<id> (plain path) at exactly the cap: not 411/413, and the whole body reaches the action", async () => {
    const { userId, cookie } = await signUp();
    const bead = await beadFor(userId);
    const probe = meteredMultipart({ intent: "image" }, image(0));
    const body = meteredMultipart({ intent: "image" }, image(ITEM_ROUTE_LIMIT - probe.length));
    const res = await callWorker(postWithLength(`/catalog/${bead.id}`, body, { cookie }));
    expect([411, 413]).not.toContain(res.status);
    expect(body.meter.pulled).toBe(body.length);
  });

  it("POST /catalog/<id>.data one byte over the cap: 413 and 0 bytes pulled", async () => {
    const { userId, cookie } = await signUp();
    const bead = await beadFor(userId);
    const probe = meteredMultipart({ intent: "image" }, image(0));
    const body = meteredMultipart({ intent: "image" }, image(ITEM_ROUTE_LIMIT + 1 - probe.length));
    expect(body.length).toBe(ITEM_ROUTE_LIMIT + 1);
    const res = await callWorker(postWithLength(`/catalog/${bead.id}.data`, body, { cookie }));
    expect.soft(res.status).toBe(413);
    expect(body.meter.pulled).toBe(0);
  });

  it("POST /catalog/new.data with a 65 KB body: 413 and 0 bytes pulled", async () => {
    const { cookie } = await signUp();
    const body = paddedForm(65 * KB, { intent: "create", name: "Miyuki Delica DB-0010", unit: "g" });
    const res = await callWorker(postWithLength("/catalog/new.data", body, { cookie }));
    expect.soft(res.status).toBe(413);
    expect(body.meter.pulled).toBe(0);
  });

  it("POST /catalog/<id>.data from another signed-in user: not 413, and the bead keeps no photo", async () => {
    const owner = await signUp();
    const other = await signUp();
    const bead = await beadFor(owner.userId);
    const body = meteredMultipart({ intent: "image" }, image(1024));
    const res = await callWorker(postWithLength(`/catalog/${bead.id}.data`, body, { cookie: other.cookie }));
    expect([411, 413]).not.toContain(res.status);
    const after = await inventory(createDb(env.DB), owner.userId).beads.get(bead.id);
    expect(after?.imageKey).toBeNull();
  });
});

/**
 * Phase 2a (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.8 "Size", §3.12, §6 "test/body-limit.test.ts
 * (add)"; acceptance A15, A16). The editor's autosave is a plain fetch("/designs/<id>/save") with a JSON body, capped
 * at 256 KiB since spec #105 (only the pagehide keepalive send stops at MAX_SAVE_BYTES, 60 KiB); the settings dialog
 * posts through a fetcher to /designs/<id>.data.
 *
 * Needs an after-deploy check (A28): these Requests are built in JS with an explicit Content-Length (workerd adds
 * none to a body built in JS). How a browser's fetch and keepalive fetch are framed over HTTP/2 or HTTP/3 is not
 * shown here.
 */
describe("Worker: design save body size (A15, A16)", () => {
  const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

  /** A signed-up user's 150 × 200 design and the 2a worst-case save body for it (30 000 cells, 62 custom colours, 80-char Polish labels). */
  async function worstCase() {
    const owner = await signUp();
    const inv = inventory(createDb(env.DB), owner.userId);
    const d = await inv.designs.create(designCreateSchema.parse({ name: "Big", stitch: "loom", bead: "round-11", cols: 150, rows: 200 }));
    let grid = "";
    for (let i = 0; i < 30_000; i++) grid += ALPHABET[i % 62];
    const label = "żółćęśąźń".repeat(9).slice(0, 80);
    const palette = SYMBOLS.map((symbol, i) => ({ kind: "custom", symbol, hex: `#${(0xabc000 + i).toString(16)}`, label }));
    const fields = { revision: d.revision, cols: 150, rows: 200, grid, mask: null, palette };
    expect(enc.encode(JSON.stringify(fields)).byteLength).toBeLessThan(60 * KB); // precondition: the real worst case fits
    return { ...owner, inv, design: d, fields };
  }

  it("POST /designs/<id>/save, 2a worst case padded to 60 KiB (explicit Content-Length): 200, whole body read, the save lands", async () => {
    const { cookie, inv, design, fields } = await worstCase();
    const body = paddedJson(fields, 60 * KB);
    const res = await callWorker(postWithLength(`/designs/${design.id}/save`, body, { cookie }));
    expect([411, 413]).not.toContain(res.status);
    expect(res.status).toBe(200);
    expect(body.meter.pulled).toBe(body.length);
    const after = await inv.designs.get(design.id);
    expect(after?.revision).not.toBe(design.revision);
    expect(after?.palette).toHaveLength(62);
  }, 20_000);

  it("near miss: POST /designs/<id>/save at exactly 64 KB is not refused with 411/413", async () => {
    const { cookie, design, fields } = await worstCase();
    const body = paddedJson(fields, APP_ROUTE_LIMIT);
    const res = await callWorker(postWithLength(`/designs/${design.id}/save`, body, { cookie }));
    expect([411, 413]).not.toContain(res.status);
  }, 20_000);

  // Independent literal: 256 KiB.
  const SAVE_LIMIT = 256 * 1024;

  it("spec #105 save: POST /designs/<id>/save at exactly 256 KiB: 200, the whole body read, the save lands", async () => {
    const { cookie, inv, design, fields } = await worstCase();
    const body = paddedJson(fields, SAVE_LIMIT);
    const res = await callWorker(postWithLength(`/designs/${design.id}/save`, body, { cookie }));
    expect(res.status).toBe(200);
    expect(body.meter.pulled).toBe(body.length);
    expect((await inv.designs.get(design.id))?.revision).not.toBe(design.revision);
  }, 20_000);

  it("spec #105 save: POST /designs/<id>/save at 256 KiB + 1: 413 and 0 bytes pulled; the design is unchanged", async () => {
    const { cookie, inv, design, fields } = await worstCase();
    const body = paddedJson(fields, SAVE_LIMIT + 1);
    const res = await callWorker(postWithLength(`/designs/${design.id}/save`, body, { cookie }));
    expect.soft(res.status).toBe(413);
    expect(body.meter.pulled).toBe(0);
    expect((await inv.designs.get(design.id))?.revision).toBe(design.revision);
  }, 20_000);

  it("spec #105 save: near miss, POST /designs/<id>/save.data at 64 KB + 1: 413 and 0 bytes pulled", async () => {
    const { cookie, inv, design, fields } = await worstCase();
    const body = paddedJson(fields, APP_ROUTE_LIMIT + 1);
    const res = await callWorker(postWithLength(`/designs/${design.id}/save.data`, body, { cookie }));
    expect.soft(res.status).toBe(413);
    expect(body.meter.pulled).toBe(0);
    expect((await inv.designs.get(design.id))?.revision).toBe(design.revision);
  }, 20_000);

  it("spec #105 save: the origin check comes before the size check: another origin is 403, not 413", async () => {
    const { cookie, design, fields } = await worstCase();
    const body = paddedJson(fields, SAVE_LIMIT + 1);
    const request = postWithLength(`/designs/${design.id}/save`, body, { cookie, origin: "https://evil.example" });
    const res = await callWorker(request);
    expect(res.status).toBe(403);
    expect(body.meter.pulled).toBe(0);
  }, 20_000);

  it("spec #105 save: without a session the raised cap reads nothing and saves nothing", async () => {
    const { inv, design, fields } = await worstCase();
    const body = paddedJson(fields, SAVE_LIMIT);
    const res = await callWorker(postWithLength(`/designs/${design.id}/save`, body));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toMatch(/^\/login/);
    expect(body.meter.pulled).toBe(0);
    expect((await inv.designs.get(design.id))?.revision).toBe(design.revision);
  }, 20_000);

  it("POST /designs/<id>/save with no Content-Length (streamed body): 411 and 0 bytes pulled", async () => {
    const { cookie, design, fields } = await worstCase();
    const body = paddedJson(fields, 50 * KB);
    const request = new Request(`${ORIGIN}/designs/${design.id}/save`, {
      method: "POST",
      body: body.stream,
      headers: { origin: ORIGIN, "content-type": "application/json", cookie },
    });
    expect(request.headers.get("content-length")).toBeNull(); // precondition: really unsized
    const res = await callWorker(request);
    expect.soft(res.status).toBe(411);
    expect(body.meter.pulled).toBe(0);
  }, 20_000);

  it("POST /designs/<id>.data (the settings fetcher) at 64 KB + 1 gets the 64 KB cap, not the image cap: 413 and 0 bytes pulled", async () => {
    const { cookie } = await signUp();
    const body = paddedForm(APP_ROUTE_LIMIT + 1, { intent: "settings", name: "Renamed" });
    const res = await callWorker(postWithLength("/designs/some-id.data", body, { cookie }));
    expect.soft(res.status).toBe(413);
    expect(body.meter.pulled).toBe(0);
  });
});

/**
 * Spec #105, ticket #114: one save carries every Colourway. As above: these Requests carry an explicit Content-Length,
 * so how a browser frames its own fetch is an after-deploy check; e2e/tests/colourways-large.spec.ts sends one from a
 * real browser to the dev server.
 */
describe("Worker: a full Design with ten Colourways saves (spec #105, story 49)", () => {
  const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

  /**
   * The save body of a 150 × 200 Design with every cell painted and locked, and ten Colourways of 62 Custom colours with
   * Polish labels of `labelLength` characters (two bytes each) and Polish names of 40.
   */
  function fullSave(revision: string, labelLength: number) {
    const label = "żółćęśąźń".repeat(9).slice(0, labelLength);
    const entries = SYMBOLS.map((_, i) => ({ kind: "custom" as const, hex: `#${(0xabc000 + i).toString(16)}`, label }));
    const name = (i: number) => `${i} `.padEnd(40, "ż");
    return {
      revision,
      cols: 150,
      rows: 200,
      grid: Array.from({ length: 30_000 }, (_, i) => ALPHABET[i % 62]).join(""),
      mask: encodeMask(new Uint8Array(30_000).fill(1)),
      palette: entries.map((entry, i) => ({ ...entry, symbol: SYMBOLS[i] })),
      colorwayName: name(0),
      colorways: Array.from({ length: 9 }, (_, i) => ({ name: name(i + 1), palette: entries })),
    };
  }

  async function fullDesign() {
    const owner = await signUp();
    const inv = inventory(createDb(env.DB), owner.userId);
    const d = await inv.designs.create(designCreateSchema.parse({ name: "Full", stitch: "loom", bead: "round-11", cols: 150, rows: 200 }));
    return { ...owner, inv, design: d };
  }

  // 40 characters is the size the spec names; 80 is the longest label a Custom colour may have.
  it.each([40, 80])(
    "story 49: with %i-character labels the body is over 64 KB, is read whole and every Colourway lands",
    async (labelLength) => {
      const { cookie, inv, design } = await fullDesign();
      const sent = fullSave(design.revision, labelLength);
      const bytes = enc.encode(JSON.stringify(sent));
      expect(bytes.byteLength).toBeGreaterThan(APP_ROUTE_LIMIT); // precondition: the default cap would refuse it
      const body = meteredBody(bytes, 0, new Uint8Array(0), "application/json");

      const res = await callWorker(postWithLength(`/designs/${design.id}/save`, body, { cookie }));

      expect(res.status).toBe(200);
      expect(body.meter.pulled).toBe(body.length);
      const after = (await inv.designs.get(design.id))!;
      expect(after).toMatchObject({ grid: sent.grid, mask: sent.mask, colorwayName: sent.colorwayName });
      expect(after.colorways!.map((c) => c.name)).toEqual(sent.colorways.map((c) => c.name));
      for (const palette of [after.palette, ...after.colorways!.map((c) => c.palette)]) {
        expect(palette.map((p) => p.label)).toEqual(sent.palette.map((p) => p.label));
      }
    },
    20_000,
  );
});

/**
 * Spec #42, ticket #47 (seam C): the browser posts a Design file to /designs/import as compact JSON, and the largest
 * design must pass the Worker's size check (128 KiB for this route). As above: these Requests carry an explicit Content-Length (workerd adds none
 * to a body built in JS), so how a browser frames its own fetch is an after-deploy check.
 */
describe("Worker: design file import body size", () => {
  const json = (value: unknown) => {
    const bytes = enc.encode(JSON.stringify(value));
    return meteredBody(bytes, 0, new Uint8Array(0), "application/json");
  };

  it("POST /designs/import with the largest design file (30 000 cells, 62 colours, Polish labels): 200, the whole body read, the Design lands", async () => {
    const { cookie, userId } = await signUp();
    const body = json(largestDesignFile());
    expect(body.length).toBeLessThan(APP_ROUTE_LIMIT); // precondition: the real worst case fits
    const res = await callWorker(postWithLength("/designs/import", body, { cookie }));
    expect(res.status).toBe(200);
    expect(body.meter.pulled).toBe(body.length);
    const { id, unmatched } = (await res.json()) as { id: string; unmatched: unknown[] };
    expect(unmatched).toHaveLength(62);
    expect((await inventory(createDb(env.DB), userId).designs.get(id))?.palette).toHaveLength(62);
  }, 20_000);

  it("decision 3 (review): POST /designs/import with the widest legal file (over 64 KiB, labels, brand and code at their longest): 200, the whole body read", async () => {
    const { cookie, userId } = await signUp();
    const body = json(widestDesignFile());
    expect(body.length).toBeGreaterThan(APP_ROUTE_LIMIT); // precondition: the default cap would have refused it
    expect(body.length).toBeLessThanOrEqual(DESIGN_FILE_MAX_BYTES);
    const res = await callWorker(postWithLength("/designs/import", body, { cookie }));
    expect(res.status).toBe(200);
    expect(body.meter.pulled).toBe(body.length);
    const { id } = (await res.json()) as { id: string };
    expect((await inventory(createDb(env.DB), userId).designs.get(id))?.palette).toHaveLength(62);
  }, 20_000);

  it("near miss: POST /designs/import at exactly 128 KiB is not refused with 411/413", async () => {
    const { cookie } = await signUp();
    const body = paddedJson(largestDesignFile() as never, DESIGN_FILE_MAX_BYTES);
    const res = await callWorker(postWithLength("/designs/import", body, { cookie }));
    expect([411, 413]).not.toContain(res.status);
    expect(body.meter.pulled).toBe(body.length);
  }, 20_000);

  it("POST /designs/import at 128 KiB + 1: 413 and 0 bytes pulled; nothing is written", async () => {
    const { cookie, userId } = await signUp();
    const body = paddedJson(largestDesignFile() as never, DESIGN_FILE_MAX_BYTES + 1);
    const res = await callWorker(postWithLength("/designs/import", body, { cookie }));
    expect.soft(res.status).toBe(413);
    expect(body.meter.pulled).toBe(0);
    expect((await inventory(createDb(env.DB), userId).designs.list({ limit: 1, offset: 0 })).total).toBe(0);
  }, 20_000);

  it("POST /designs/import with no Content-Length (streamed body): 411 and 0 bytes pulled", async () => {
    const { cookie } = await signUp();
    const body = json(largestDesignFile());
    const request = new Request(`${ORIGIN}/designs/import`, {
      method: "POST",
      body: body.stream,
      headers: { origin: ORIGIN, "content-type": "application/json", cookie },
    });
    expect(request.headers.get("content-length")).toBeNull(); // precondition: really unsized
    const res = await callWorker(request);
    expect.soft(res.status).toBe(411);
    expect(body.meter.pulled).toBe(0);
  }, 20_000);
});

/**
 * Ticket #67: Start from a photo posts the whole pattern with the /designs/new form, urlencoded, so it must pass the
 * default 64 KB cap. As above: this Request carries an explicit Content-Length, so how a browser frames the form post
 * is an after-deploy check.
 */
describe("Worker: new design from a photo body size", () => {
  it("decision 8: the largest pattern, 30 000 cells in 62 Beads with a Polish name and collection, passes and lands", async () => {
    const { cookie, userId } = await signUp();
    const inv = inventory(createDb(env.DB), userId);
    const beads = await Promise.all(
      SYMBOLS.map((_, i) => inv.beads.create({ name: `Bead ${i}`, brand: "TOHO", manufacturerCode: `${i}` })),
    );
    const palette = beads.map((b, i) => ({ kind: "bead", beadId: b.id, symbol: SYMBOLS[i] }));
    const grid = Array.from({ length: 30_000 }, (_, i) => "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"[i % 62]).join(
      "",
    );
    const longest = "ż".repeat(80); // every letter costs six bytes urlencoded
    const fields = new URLSearchParams({
      intent: "create",
      name: longest,
      collection: longest,
      stitch: "loom",
      bead: "round-11",
      cols: "150",
      rows: "200",
      cord: "",
      pattern: JSON.stringify({ grid, palette }),
    });
    const bytes = enc.encode(fields.toString());
    const body = meteredBody(bytes, 0, new Uint8Array(0), "application/x-www-form-urlencoded;charset=UTF-8");
    expect(body.length).toBeLessThan(APP_ROUTE_LIMIT); // precondition: the real worst case fits

    const res = await callWorker(postWithLength("/designs/new.data", body, { cookie }));

    expect([400, 411, 413]).not.toContain(res.status);
    expect(body.meter.pulled).toBe(body.length);
    const { designs } = await inv.designs.list({ limit: 2, offset: 0 });
    expect(designs).toHaveLength(1);
    expect((await inv.designs.get(designs[0].id))?.palette).toHaveLength(62);
  }, 20_000);
});

/**
 * Ticket #61 (seam F, and the route over seam E): the editor posts the Reference image to
 * /designs/<id>/reference-image with a plain fetch. Needs an after-deploy check: these Requests are built in JS with an
 * explicit Content-Length; how a real browser upload is framed over HTTP/2 or HTTP/3 is not shown here.
 */
describe("Worker: Reference image upload", () => {
  const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const PLACEMENT = { x: "1.5", y: "0", scale: "0.02" };

  /** A PNG signature followed by zeros: the server only sniffs the first bytes. */
  const png = (bytes: number) => {
    const out = new Uint8Array(bytes);
    out.set(PNG_MAGIC);
    return out;
  };

  /** The editor's multipart POST, with the Content-Length a browser would add. */
  async function upload(designId: string, cookie: string, file: Uint8Array, fields: Record<string, string> = PLACEMENT) {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.set(k, v);
    form.set("image", new File([file], "reference.png", { type: "image/png" }));
    const encoded = new Response(form);
    const body = new Uint8Array(await encoded.arrayBuffer());
    return callWorker(
      new Request(`${ORIGIN}/designs/${designId}/reference-image`, {
        method: "POST",
        headers: {
          origin: ORIGIN,
          cookie,
          "content-type": encoded.headers.get("content-type")!,
          "content-length": String(body.byteLength),
        },
        body,
      }),
    );
  }

  const remove = (designId: string, cookie: string, origin = ORIGIN) =>
    callWorker(new Request(`${ORIGIN}/designs/${designId}/reference-image`, { method: "DELETE", headers: { origin, cookie } }));

  async function designFor() {
    const { userId, cookie } = await signUp();
    const { designs } = inventory(createDb(env.DB), userId);
    const design = await designs.create(designCreateSchema.parse({ name: "Cuff", stitch: "loom", bead: "round-11", cols: 10, rows: 40 }));
    const referenceOf = async () => (await designs.get(design.id))?.referenceImage ?? null;
    return { cookie, id: design.id, referenceOf };
  }

  it("decision U2: an image of exactly 5 MiB is stored with the placement sent with it", async () => {
    const d = await designFor();

    const res = await upload(d.id, d.cookie, png(MAX_IMAGE_BYTES));

    expect(res.status).toBe(200);
    expect(await d.referenceOf()).toMatchObject({ x: 1.5, y: 0, scale: 0.02, opacity: 0.6, locked: false });
  });

  it("decision U2: an image one byte over 5 MiB is refused as too large and nothing is stored", async () => {
    const d = await designFor();

    const res = await upload(d.id, d.cookie, png(MAX_IMAGE_BYTES + 1));

    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "too_large" });
    expect(await d.referenceOf()).toBeNull();
  });

  it("decision U2: a body over the cap is refused before it is read", async () => {
    const d = await designFor();
    const body = paddedForm(ITEM_ROUTE_LIMIT + 1, PLACEMENT);

    const res = await callWorker(postWithLength(`/designs/${d.id}/reference-image`, body, { cookie: d.cookie }));

    expect(res.status).toBe(413);
    expect(body.meter.pulled).toBe(0);
  });

  it("decision 19: bytes that are not an image are refused, whatever the file claims to be", async () => {
    const d = await designFor();

    const res = await upload(d.id, d.cookie, enc.encode("<svg xmlns='http://www.w3.org/2000/svg'/>"));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "not_image" });
    expect(await d.referenceOf()).toBeNull();
  });

  it("decision U2: an upload with no placement is refused", async () => {
    const d = await designFor();

    const res = await upload(d.id, d.cookie, png(64), {});

    expect(res.status).toBe(400);
    expect(await d.referenceOf()).toBeNull();
  });

  it("decision U3: DELETE removes it; another user's upload and delete get 404", async () => {
    const owner = await designFor();
    const other = await signUp();
    await upload(owner.id, owner.cookie, png(64));
    const stored = await owner.referenceOf();
    expect(stored).not.toBeNull();

    expect((await upload(owner.id, other.cookie, png(64))).status).toBe(404);
    expect((await remove(owner.id, other.cookie)).status).toBe(404);
    expect(await owner.referenceOf()).toEqual(stored);

    expect((await remove(owner.id, owner.cookie)).status).toBe(200);
    expect(await owner.referenceOf()).toBeNull();
  });

  it("a DELETE from another origin is refused", async () => {
    const d = await designFor();
    await upload(d.id, d.cookie, png(64));

    expect((await remove(d.id, d.cookie, "https://evil.example")).status).toBe(403);
    expect(await d.referenceOf()).not.toBeNull();
  });
});

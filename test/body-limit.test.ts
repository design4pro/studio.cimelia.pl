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
import { describe, expect, it, vi } from "vitest";
import { beadInputSchema, itemInputSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { bodyLimitFor } from "~/server/body-limit";
import { MAX_IMAGE_BYTES } from "~/server/images";
import { inventory } from "~/server/inventory";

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
    "routes/item-new": { id: "routes/item-new", parentId: "routes/app-layout", path: "items/new", module: { loader: itemNew.loader, action: itemNew.action } },
    "routes/item": { id: "routes/item", parentId: "routes/app-layout", path: "items/:id", module: { loader: item.loader, action: item.action } },
    "routes/catalog-new": { id: "routes/catalog-new", parentId: "routes/app-layout", path: "catalog/new", module: handlers(catalogNew) },
    "routes/catalog-bead": { id: "routes/catalog-bead", parentId: "routes/app-layout", path: "catalog/:id", module: handlers(catalogBead) },
  };
  const assetRoutes = Object.fromEntries(
    Object.values(routes).map((r) => [
      r.id,
      { id: r.id, parentId: "parentId" in r ? r.parentId : undefined, path: r.path, module: "", hasAction: "action" in r.module, hasLoader: "loader" in r.module, hasClientAction: false, hasClientLoader: false, hasClientMiddleware: false, hasErrorBoundary: false },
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
  return inv.items.create(itemInputSchema.parse({ name: "Miyuki Delica DB-0010", unit: "g" }));
}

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
      new Request(`${ORIGIN}/mcp`, { method: "OPTIONS", headers: { origin: "https://inspector.example", "access-control-request-method": "POST" } }),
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
  ])("%s %s gets 64 KB", (method, path) => {
    expect(bodyLimitFor(method, path)).toBe(DEFAULT);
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
  return inv.beads.create(beadInputSchema.parse({ name: "Miyuki Delica DB-0010", brand: "Miyuki", manufacturerCode: "DB-0010" }));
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

import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loader as imageLoader } from "~/routes/images";
import { action as itemAction } from "~/routes/item";
import { action as newItemAction } from "~/routes/item-new";
import { createDb } from "~/server/db/client";
import { user } from "~/server/db/schema";
import type { ImportedProduct } from "~/server/import";
import { deleteImage, ImageError, imageResponseHeaders, MAX_IMAGE_BYTES, serveImage, storeImage, storeRemoteImage } from "~/server/images";
import { inventory, InventoryError } from "~/server/inventory";
import { saveImported } from "~/server/inventory/import-item";
import { sessionContext } from "~/server/session";

const db = createDb(env.DB);

async function makeUser(id: string) {
  await db
    .insert(user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  return inventory(db, id);
}

/** 1x1 transparent PNG. */
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) =>
  c.charCodeAt(0),
);
/** Smallest JPEG shape: SOI + JFIF APP0 + EOI. Enough for a magic-byte check. */
const JPEG = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
]);
const HTML = new TextEncoder().encode("<!doctype html><html><script>alert(document.cookie)</script></html>");

const IMAGE_URL = "https://shop.example/img/bead.png";

function serve(body: BodyInit | null, contentType: string) {
  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation((async () => new Response(body, { status: 200, headers: { "content-type": contentType } })) as typeof fetch);
}

function product(overrides: Partial<ImportedProduct> = {}): ImportedProduct {
  return {
    name: "Toho Round 8/0 Transparent Cobalt",
    brand: "TOHO",
    series: "Round",
    manufacturerCode: `TR-08-${crypto.randomUUID().slice(0, 8)}`,
    sku: null,
    sizeLabel: "8/0",
    sizeMm: 3,
    holeMm: null,
    shape: null,
    material: null,
    colorName: null,
    colorFamily: null,
    finish: null,
    unit: "g",
    packageSize: 10,
    price: null,
    currency: null,
    supplier: null,
    sourceUrl: "https://shop.example/product.html",
    imageUrl: IMAGE_URL,
    categoryPath: [],
    ...overrides,
  };
}

afterEach(() => vi.restoreAllMocks());

// Decision 4: a network failure while copying the shop image is an ImageError, and the
// import still saves the item, just without a photo.
describe("storeRemoteImage network failure", () => {
  it("turns a fetch TypeError into ImageError", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Network connection lost."));
    await expect(storeRemoteImage("user-a", IMAGE_URL)).rejects.toBeInstanceOf(ImageError);
  });

  it("saveImported creates the item with imageKey null when the image fetch fails", async () => {
    const id = `imp-${crypto.randomUUID()}`;
    const inv = await makeUser(id);
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Network connection lost."));
    const { created, item } = await saveImported(inv, id, product());
    expect(created).toBe(true);
    expect(item.imageKey).toBeNull();
    expect(item.quantity).toBe(10);
  });
});

// Decision 5: the bytes must actually be an image, whatever Content-Type the shop sends.
describe("storeRemoteImage checks the bytes", () => {
  it("rejects HTML labelled image/png", async () => {
    serve(HTML, "image/png");
    await expect(storeRemoteImage("user-a", IMAGE_URL)).rejects.toBeInstanceOf(ImageError);
  });

  it("rejects an empty body labelled image/jpeg", async () => {
    serve(new Uint8Array(0), "image/jpeg");
    await expect(storeRemoteImage("user-a", IMAGE_URL)).rejects.toBeInstanceOf(ImageError);
  });

  it("stores a real PNG under the user's prefix", async () => {
    serve(PNG, "image/png");
    const key = await storeRemoteImage("user-a", IMAGE_URL);
    expect(key).toMatch(/^users\/user-a\/[^/]+\.png$/);
    const obj = await env.IMAGES.get(key);
    expect(obj?.httpMetadata?.contentType).toBe("image/png");
    expect(new Uint8Array(await obj!.arrayBuffer())).toEqual(PNG);
  });

  it("stores a real JPEG", async () => {
    serve(JPEG, "image/jpeg; charset=binary");
    const key = await storeRemoteImage("user-a", IMAGE_URL);
    expect(key).toMatch(/\.jpg$/);
  });
});

// Decision 6: image responses must never be rendered as a document.
describe("image response headers", () => {
  const CSP = "default-src 'none'; sandbox";

  it("imageResponseHeaders() sets nosniff and a sandboxing CSP", () => {
    const headers = new Headers(imageResponseHeaders());
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Content-Security-Policy")).toBe(CSP);
  });

  function contextFor(userId: string | null) {
    const context = new RouterContextProvider();
    context.set(sessionContext, userId ? ({ user: { id: userId }, session: {} } as never) : null);
    return context;
  }

  async function load(userId: string | null, key: string) {
    return (await imageLoader({
      request: new Request(`http://localhost/images/${key}`),
      params: { "*": key },
      context: contextFor(userId),
    } as never)) as Response;
  }

  it("the /images route serves the owner's image with nosniff and the CSP", async () => {
    const owner = `img-${crypto.randomUUID()}`;
    const key = await storeImage(owner, PNG.slice().buffer);
    const res = await load(owner, key);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Content-Security-Policy")).toBe(CSP);
    await res.body?.cancel();
  });

  it("the /images route answers 404 to another user and to a signed-out request", async () => {
    const owner = `img-${crypto.randomUUID()}`;
    const key = await storeImage(owner, PNG.slice().buffer);
    expect((await load(`other-${crypto.randomUUID()}`, key)).status).toBe(404);
    expect((await load(null, key)).status).toBe(404);
  });
});

// Decision 7: an image key is only usable by the user it belongs to.
describe("image keys are scoped to their owner", () => {
  let aliceId: string;
  let bobId: string;
  let alice: Awaited<ReturnType<typeof makeUser>>;
  let bobKey: string;

  beforeEach(async () => {
    aliceId = `alice-${crypto.randomUUID()}`;
    bobId = `bob-${crypto.randomUUID()}`;
    alice = await makeUser(aliceId);
    await makeUser(bobId);
    bobKey = await storeImage(bobId, PNG.slice().buffer);
  });

  const input = (extra: Record<string, unknown> = {}) => ({ name: "Miyuki Delica DB-0010", brand: "Miyuki", unit: "g", ...extra });

  it("user A cannot create an item pointing at user B's image", async () => {
    const attempt = (async () => alice.items.create(input({ imageKey: bobKey })))();
    await expect(attempt).rejects.toSatisfy(
      (e: unknown) => (e instanceof InventoryError && e.code === "invalid") || (e as Error)?.name === "ZodError",
    );
  });

  it("user A cannot update an item to point at user B's image", async () => {
    const item = await alice.items.create(input());
    const attempt = (async () => alice.items.update(item.id, { imageKey: bobKey }))();
    await expect(attempt).rejects.toSatisfy(
      (e: unknown) => (e instanceof InventoryError && e.code === "invalid") || (e as Error)?.name === "ZodError",
    );
    expect((await alice.items.get(item.id))?.imageKey).toBeNull();
  });

  it("user A cannot use a path-traversal key that starts with their own prefix", async () => {
    const sneaky = `users/${aliceId}/../${bobId}/${bobKey.split("/").pop()}`;
    const attempt = (async () => alice.items.create(input({ imageKey: sneaky })))();
    await expect(attempt).rejects.toSatisfy(
      (e: unknown) => (e instanceof InventoryError && e.code === "invalid") || (e as Error)?.name === "ZodError",
    );
  });

  it("user A can still create and update with their own image key, and clear it", async () => {
    const aliceKey = await storeImage(aliceId, PNG.slice().buffer);
    const item = await alice.items.create(input({ imageKey: aliceKey }));
    expect(item.imageKey).toBe(aliceKey);
    const other = await storeImage(aliceId, PNG.slice().buffer);
    expect((await alice.items.update(item.id, { imageKey: other })).imageKey).toBe(other);
    expect((await alice.items.update(item.id, { imageKey: null })).imageKey).toBeNull();
  });

  it("deleteImage refuses a key owned by another user, and B's object stays in R2", async () => {
    await deleteImage(aliceId, bobKey).catch(() => {}); // refusing may throw or no-op; either is fine
    expect(await env.IMAGES.head(bobKey)).not.toBeNull();
  });

  it("deleteImage deletes the owner's own key", async () => {
    await deleteImage(bobId, bobKey);
    expect(await env.IMAGES.head(bobKey)).toBeNull();
  });

  it("deleteImage with no key is a no-op", async () => {
    await expect(deleteImage(aliceId, null)).resolves.toBeUndefined();
  });
});

// Review loop 3: plan §5 acceptance 13, 14, 16 and §6 cases not yet covered.

/** GIF89a header plus a logical screen descriptor. */
const GIF = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x3b]);
/** RIFF....WEBPVP8 header. */
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20, 0x0e, 0x00, 0x00, 0x00,
]);
/** ISO BMFF ftyp box with major brand avif. */
const AVIF = new Uint8Array([
  0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66, 0x00, 0x00, 0x00, 0x00, 0x61, 0x76, 0x69, 0x66, 0x6d, 0x69, 0x66,
  0x31, 0x6d, 0x69, 0x61, 0x66,
]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

async function objectsUnder(userId: string) {
  return (await env.IMAGES.list({ prefix: `users/${userId}/` })).objects;
}

describe("storeImage sniffs the type from the bytes", () => {
  it.each([
    ["JPEG", JPEG, "image/jpeg", "jpg"],
    ["PNG", PNG, "image/png", "png"],
    ["GIF", GIF, "image/gif", "gif"],
    ["WebP", WEBP, "image/webp", "webp"],
    ["AVIF", AVIF, "image/avif", "avif"],
  ])("stores %s with the sniffed content type and extension", async (_label, bytes, contentType, ext) => {
    const owner = `sniff-${crypto.randomUUID()}`;
    const key = await storeImage(owner, bytes.slice());
    expect(key).toMatch(new RegExp(`^users/${owner}/[^/]+\\.${ext}$`));
    expect((await env.IMAGES.head(key))?.httpMetadata?.contentType).toBe(contentType);
  });

  it.each([
    ["HTML", HTML],
    ["SVG", SVG],
    ["empty", new Uint8Array(0)],
  ])("rejects %s bytes with ImageError and writes nothing to R2", async (_label, bytes) => {
    const owner = `reject-${crypto.randomUUID()}`;
    await expect(storeImage(owner, bytes.slice())).rejects.toBeInstanceOf(ImageError);
    expect(await objectsUnder(owner)).toHaveLength(0);
  });
});

describe("storeRemoteImage, plan §6 cases added in review loop 3", () => {
  it("stores a real PNG served as application/octet-stream as image/png", async () => {
    const owner = `oct-${crypto.randomUUID()}`;
    serve(PNG, "application/octet-stream");
    const key = await storeRemoteImage(owner, IMAGE_URL);
    expect(key).toMatch(/\.png$/);
    expect((await env.IMAGES.head(key))?.httpMetadata?.contentType).toBe("image/png");
  });

  it("rejects SVG bytes labelled image/svg+xml and writes nothing to R2", async () => {
    const owner = `svg-${crypto.randomUUID()}`;
    serve(SVG, "image/svg+xml");
    await expect(storeRemoteImage(owner, IMAGE_URL)).rejects.toBeInstanceOf(ImageError);
    expect(await objectsUnder(owner)).toHaveLength(0);
  });

  it("rejects HTML labelled image/png and writes nothing to R2", async () => {
    const owner = `html-${crypto.randomUUID()}`;
    serve(HTML, "image/png");
    await expect(storeRemoteImage(owner, IMAGE_URL)).rejects.toBeInstanceOf(ImageError);
    expect(await objectsUnder(owner)).toHaveLength(0);
  });

  it("maps a fetch TimeoutError to ImageError", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new DOMException("timeout", "TimeoutError"));
    await expect(storeRemoteImage("user-a", IMAGE_URL)).rejects.toBeInstanceOf(ImageError);
  });

  it("maps HTTP 404 to ImageError and writes nothing to R2", async () => {
    const owner = `404-${crypto.randomUUID()}`;
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (async () => new Response(PNG, { status: 404, headers: { "content-type": "image/png" } })) as typeof fetch,
    );
    await expect(storeRemoteImage(owner, IMAGE_URL)).rejects.toBeInstanceOf(ImageError);
    expect(await objectsUnder(owner)).toHaveLength(0);
  });

  it("maps a direct private URL to ImageError without any request", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    await expect(storeRemoteImage("user-a", "http://10.0.0.1/a.jpg")).rejects.toBeInstanceOf(ImageError);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("serveImage", () => {
  it("answers 404 for a missing key under the user's own prefix", async () => {
    const owner = `serve-${crypto.randomUUID()}`;
    const res = await serveImage(owner, `users/${owner}/${crypto.randomUUID()}.png`);
    expect(res.status).toBe(404);
  });

  it("serves the owner's image and answers 404 to another user and to no session", async () => {
    const owner = `serve-${crypto.randomUUID()}`;
    const key = await storeImage(owner, PNG.slice());
    const res = await serveImage(owner, key);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Content-Security-Policy")).toBe("default-src 'none'; sandbox");
    await res.body?.cancel();
    expect((await serveImage(`other-${crypto.randomUUID()}`, key)).status).toBe(404);
    expect((await serveImage(null, key)).status).toBe(404);
  });
});

// Review loop 3, fix (c): InventoryError names the offending field so /items/new can
// put the error under the right input.
describe("items.create names the invalid reference field", () => {
  const input = (extra: Record<string, unknown> = {}) => ({ name: "Miyuki Delica DB-0010", brand: "Miyuki", unit: "g", ...extra });

  async function errorOf(p: Promise<unknown>) {
    return p.then(
      () => {
        throw new Error("expected a rejection");
      },
      (e: unknown) => e,
    );
  }

  it.each([
    ["categoryId", { categoryId: "no-such-category" }],
    ["locationId", { locationId: "no-such-location" }],
    ["imageKey", { imageKey: "users/someone-else/x.png" }],
  ])("an unknown %s throws InventoryError invalid with field set", async (field, extra) => {
    const inv = await makeUser(`field-${crypto.randomUUID()}`);
    const err = await errorOf(inv.items.create(input(extra)));
    expect(err).toBeInstanceOf(InventoryError);
    expect((err as InventoryError).code).toBe("invalid");
    expect((err as InventoryError & { field?: string }).field).toBe(field);
  });

  it("another user's category and location are reported on categoryId and locationId", async () => {
    const alice = await makeUser(`field-a-${crypto.randomUUID()}`);
    const bob = await makeUser(`field-b-${crypto.randomUUID()}`);
    const cat = await alice.categories.create({ name: "Beads" });
    const loc = await alice.locations.create({ name: "Drawer 1" });
    const catErr = await errorOf(bob.items.create(input({ categoryId: cat.id })));
    expect((catErr as InventoryError & { field?: string }).field).toBe("categoryId");
    const locErr = await errorOf(bob.items.create(input({ locationId: loc.id })));
    expect((locErr as InventoryError & { field?: string }).field).toBe("locationId");
  });

  it("items.update with another user's imageKey reports field imageKey", async () => {
    const alice = await makeUser(`field-u-${crypto.randomUUID()}`);
    const item = await alice.items.create(input());
    const err = await errorOf(alice.items.update(item.id, { imageKey: "users/someone-else/x.png" }));
    expect((err as InventoryError).code).toBe("invalid");
    expect((err as InventoryError & { field?: string }).field).toBe("imageKey");
  });
});

describe("/items/new maps an invalid reference to its own field", () => {
  function contextFor(userId: string) {
    const context = new RouterContextProvider();
    context.set(sessionContext, { user: { id: userId }, session: {} } as never);
    return context;
  }

  async function submit(userId: string, fields: Record<string, string>) {
    const body = new FormData();
    for (const [k, v] of Object.entries({ intent: "create", name: "Miyuki Delica DB-0010", brand: "Miyuki", unit: "g", ...fields })) {
      body.set(k, v);
    }
    const result = (await newItemAction({
      request: new Request("http://localhost/items/new", { method: "POST", body }),
      params: {},
      context: contextFor(userId),
    } as never)) as { data: { errors?: Record<string, unknown> }; init: { status?: number } | null };
    return result;
  }

  it.each([
    ["categoryId", { categoryId: "no-such-category" }],
    ["locationId", { locationId: "no-such-location" }],
    ["imageKey", { imageKey: "users/someone-else/x.png" }],
  ])("an unknown %s answers 400 with the error under that field only", async (field, extra) => {
    const id = `route-${crypto.randomUUID()}`;
    await makeUser(id);
    const res = await submit(id, extra);
    expect(res.init?.status).toBe(400);
    expect(Object.keys(res.data.errors ?? {})).toEqual([field]);
  });
});

// ---------------------------------------------------------------------------
// Hardening follow-up.
// ---------------------------------------------------------------------------

describe("serveImage 404s carry the same safety headers", () => {
  const CSP = "default-src 'none'; sandbox";

  function expectSafe(res: Response) {
    expect(res.status).toBe(404);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Content-Security-Policy")).toBe(CSP);
  }

  it("a missing key under the user's own prefix", async () => {
    const owner = `s404-${crypto.randomUUID()}`;
    expectSafe(await serveImage(owner, `users/${owner}/${crypto.randomUUID()}.png`));
  });

  it("another user's key and a signed-out request", async () => {
    const owner = `s404-${crypto.randomUUID()}`;
    const key = await storeImage(owner, PNG.slice());
    expectSafe(await serveImage(`other-${crypto.randomUUID()}`, key));
    expectSafe(await serveImage(null, key));
  });
});

function sessionFor(userId: string) {
  const context = new RouterContextProvider();
  context.set(sessionContext, { user: { id: userId }, session: {} } as never);
  return context;
}

type ActionOut = {
  data: { errors?: Record<string, unknown>; values?: Record<string, unknown>; error?: string; ok?: boolean };
  init: { status?: number } | null;
};

/** Calls an action and normalises the result: a thrown Response (redirect) or data() or a plain object. */
async function runAction(fn: () => Promise<unknown>): Promise<ActionOut> {
  let out: unknown;
  try {
    out = await fn();
  } catch (e) {
    if (e instanceof Response) return { data: {}, init: { status: e.status } };
    throw e;
  }
  if (out && typeof out === "object" && "data" in out && "init" in out) return out as ActionOut;
  return { data: out as ActionOut["data"], init: null };
}

describe("item.tsx image upload refuses an oversize Content-Length before reading", () => {
  const CHUNK = 64 * 1024;
  const enc = new TextEncoder();

  /**
   * A real multipart body (intent=image plus a file of `fileBytes` zeros) that counts how
   * much of it is pulled. Content-Length is exact, so reading the body would succeed.
   */
  function meteredMultipart(fileBytes: number) {
    const boundary = `----cimelia${crypto.randomUUID().replaceAll("-", "")}`;
    const head = enc.encode(
      `--${boundary}\r\nContent-Disposition: form-data; name="intent"\r\n\r\nimage\r\n` +
        `--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="big.png"\r\nContent-Type: image/png\r\n\r\n`,
    );
    const tail = enc.encode(`\r\n--${boundary}--\r\n`);
    const length = head.byteLength + fileBytes + tail.byteLength;
    const meter = { pulled: 0 };
    let sentHead = false;
    let sentFile = 0;
    let sentTail = false;
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          let chunk: Uint8Array;
          if (!sentHead) {
            sentHead = true;
            chunk = head;
          } else if (sentFile < fileBytes) {
            const n = Math.min(CHUNK, fileBytes - sentFile);
            sentFile += n;
            chunk = new Uint8Array(n);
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
    return { stream, meter, length, contentType: `multipart/form-data; boundary=${boundary}` };
  }

  it("answers 400 and pulls nothing from the body", async () => {
    const id = `upl-${crypto.randomUUID()}`;
    const inv = await makeUser(id);
    const item = await inv.items.create({ name: "Miyuki Delica DB-0010", unit: "g" });
    const { stream, meter, length, contentType } = meteredMultipart(4 * MAX_IMAGE_BYTES);
    const request = new Request(`http://localhost/items/${item.id}`, {
      method: "POST",
      body: stream,
      headers: { "content-type": contentType, "content-length": String(length) },
    });
    expect(request.headers.get("content-length")).toBe(String(length)); // runtime kept the header
    const res = await runAction(() => itemAction({ request, params: { id: item.id }, context: sessionFor(id) } as never));
    expect(res.init?.status).toBe(400);
    expect(meter.pulled).toBe(0);
    expect(await objectsUnder(id)).toHaveLength(0);
  });

  it("control: a small real PNG upload is still stored and attached", async () => {
    const id = `upl-${crypto.randomUUID()}`;
    const inv = await makeUser(id);
    const item = await inv.items.create({ name: "Miyuki Delica DB-0010", unit: "g" });
    const body = new FormData();
    body.set("intent", "image");
    body.set("image", new File([PNG], "bead.png", { type: "image/png" }));
    const request = new Request(`http://localhost/items/${item.id}`, { method: "POST", body });
    const res = await runAction(() => itemAction({ request, params: { id: item.id }, context: sessionFor(id) } as never));
    expect(res.init?.status ?? 200).toBe(200);
    const after = await inv.items.get(item.id);
    expect(after?.imageKey).toMatch(new RegExp(`^users/${id}/[^/]+\\.png$`));
  });
});

describe("/items/new removes the copied shop photo when the item is not created", () => {
  it("bad categoryId with importImageUrl: 400 and nothing left in R2 under the user", async () => {
    const id = `new-${crypto.randomUUID()}`;
    await makeUser(id);
    serve(PNG, "image/png");
    const body = new FormData();
    for (const [k, v] of Object.entries({
      intent: "create",
      name: "Miyuki Delica DB-0010",
      brand: "Miyuki",
      unit: "g",
      categoryId: "no-such-category",
      importImageUrl: IMAGE_URL,
    })) {
      body.set(k, v);
    }
    const res = await runAction(() =>
      newItemAction({
        request: new Request("http://localhost/items/new", { method: "POST", body }),
        params: {},
        context: sessionFor(id),
      } as never),
    );
    expect(globalThis.fetch).not.toHaveBeenCalled(); // the service refuses the category before it downloads the photo
    expect(res.init?.status).toBe(400);
    expect(Object.keys(res.data.errors ?? {})).toEqual(["categoryId"]);
    expect(await objectsUnder(id)).toHaveLength(0);
  });
});

// The duplicate check runs before the photo is copied, so only a conflict that appears while the photo
// downloads reaches the DB insert after the photo is in R2. The conflicting item is written from inside
// the fetch mock to simulate that race.
describe("the copied shop photo is removed when the DB insert refuses the item after the photo is stored", () => {
  function raceDuplicateDuringDownload(inv: Awaited<ReturnType<typeof makeUser>>, brand: string, code: string) {
    return vi.spyOn(globalThis, "fetch").mockImplementation((async () => {
      await inv.items.create({ name: "Raced", brand, manufacturerCode: code, unit: "g" });
      return new Response(PNG, { status: 200, headers: { "content-type": "image/png" } });
    }) as typeof fetch);
  }

  it("/items/new: the photo was downloaded and stored, then removed", async () => {
    const id = `new-dup-${crypto.randomUUID()}`;
    const inv = await makeUser(id);
    const fetchSpy = raceDuplicateDuringDownload(inv, "Miyuki", "DB-0010");
    const body = new FormData();
    for (const [k, v] of Object.entries({
      intent: "create",
      name: "Miyuki Delica DB-0010",
      brand: "Miyuki",
      manufacturerCode: "DB-0010",
      unit: "g",
      importImageUrl: IMAGE_URL,
    })) {
      body.set(k, v);
    }
    await runAction(() =>
      newItemAction({
        request: new Request("http://localhost/items/new", { method: "POST", body }),
        params: {},
        context: sessionFor(id),
      } as never),
    ).then(
      () => undefined,
      () => undefined,
    );
    expect(fetchSpy).toHaveBeenCalled();
    expect(await objectsUnder(id)).toHaveLength(0);
  });

  it("saveImported: the photo was downloaded and stored, then removed", async () => {
    const id = `si-dup-${crypto.randomUUID()}`;
    const inv = await makeUser(id);
    const p = product();
    const fetchSpy = raceDuplicateDuringDownload(inv, p.brand!, p.manufacturerCode!);
    await expect(saveImported(inv, id, p)).rejects.toBeDefined();
    expect(fetchSpy).toHaveBeenCalled();
    expect(await objectsUnder(id)).toHaveLength(0);
  });
});

describe("item.tsx update maps an invalid reference to its own field", () => {
  async function update(userId: string, itemId: string, fields: Record<string, string>) {
    const body = new FormData();
    for (const [k, v] of Object.entries({ intent: "update", name: "Miyuki Delica DB-0010", unit: "g", ...fields })) body.set(k, v);
    return runAction(() =>
      itemAction({
        request: new Request(`http://localhost/items/${itemId}`, { method: "POST", body }),
        params: { id: itemId },
        context: sessionFor(userId),
      } as never),
    );
  }

  async function aliceAndBob() {
    const aliceId = `upd-a-${crypto.randomUUID()}`;
    const bobId = `upd-b-${crypto.randomUUID()}`;
    const alice = await makeUser(aliceId);
    const bob = await makeUser(bobId);
    const item = await alice.items.create({ name: "Miyuki Delica DB-0010", unit: "g" });
    return { aliceId, bobId, alice, bob, item };
  }

  it("another user's category: 400 with an error under categoryId only, item unchanged", async () => {
    const { aliceId, bob, alice, item } = await aliceAndBob();
    const bobCat = await bob.categories.create({ name: "Bob's beads" });
    const res = await update(aliceId, item.id, { categoryId: bobCat.id });
    expect(res.init?.status).toBe(400);
    expect(Object.keys(res.data.errors ?? {})).toEqual(["categoryId"]);
    expect((await alice.items.get(item.id))?.categoryId).toBeNull();
  });

  it("another user's imageKey: 400 with an error under imageKey and the bad key dropped from values", async () => {
    const { aliceId, bobId, alice, item } = await aliceAndBob();
    const bobKey = await storeImage(bobId, PNG.slice());
    const res = await update(aliceId, item.id, { imageKey: bobKey });
    expect(res.init?.status).toBe(400);
    expect(Object.keys(res.data.errors ?? {})).toEqual(["imageKey"]);
    expect(res.data.values).toBeDefined();
    expect(res.data.values).not.toHaveProperty("imageKey");
    expect(JSON.stringify(res.data.values)).not.toContain(bobKey);
    expect((await alice.items.get(item.id))?.imageKey).toBeNull();
  });
});

describe("saveImported removes the copied photo when create fails", () => {
  it("bad categoryId: rejects with InventoryError invalid and leaves nothing in R2", async () => {
    const id = `si-${crypto.randomUUID()}`;
    const inv = await makeUser(id);
    serve(PNG, "image/png");
    const err = await saveImported(inv, id, product(), { categoryId: "no-such-category" }).then(
      () => null,
      (e: unknown) => e,
    );
    expect(globalThis.fetch).not.toHaveBeenCalled(); // the service refuses the category before it downloads the photo
    expect(err).toBeInstanceOf(InventoryError);
    expect((err as InventoryError).code).toBe("invalid");
    expect(await objectsUnder(id)).toHaveLength(0);
  });

  it("another user's category: same cleanup (userId isolation)", async () => {
    const aliceId = `si-a-${crypto.randomUUID()}`;
    const bobId = `si-b-${crypto.randomUUID()}`;
    const alice = await makeUser(aliceId);
    const bob = await makeUser(bobId);
    const bobCat = await bob.categories.create({ name: "Bob's beads" });
    serve(PNG, "image/png");
    await expect(saveImported(alice, aliceId, product(), { categoryId: bobCat.id })).rejects.toBeInstanceOf(InventoryError);
    expect(await objectsUnder(aliceId)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Rev 2 of docs/plans/bead-designer-phase-1-catalog.md §3.12: the /catalog/:id action has the same
// in-action backstop as item.tsx (content-length over IMAGE_BODY_LIMIT -> 400 before formData()),
// and runs requireUser before reading the body (risk §7).
// These Requests are built in JS with an explicit Content-Length: needs an after-deploy check.
// ---------------------------------------------------------------------------

describe("catalog-bead.tsx image upload refuses an oversize Content-Length before reading", () => {
  // Load the route module once, outside any test's 5 s budget: its first import pulls the UI
  // component tree and took up to ~1.7 s in a full parallel run. A load failure is left to the
  // tests themselves, which import the module again.
  beforeAll(async () => {
    await import("~/routes/catalog-bead").catch(() => undefined);
  }, 30_000);

  const CHUNK = 64 * 1024;
  const enc = new TextEncoder();
  // Independent literal: the 5 MB photo cap plus 64 KB for the other fields.
  const IMAGE_LIMIT = 5 * 1024 * 1024 + 64 * 1024;

  async function catalogBeadAction() {
    const mod = (await import("~/routes/catalog-bead")) as Record<string, unknown>;
    expect(typeof mod.action, "routes/catalog-bead exports an action").toBe("function");
    return mod.action as (args: unknown) => Promise<unknown>;
  }

  async function aliceBead(id: string) {
    const inv = await makeUser(id);
    return (inv as unknown as { beads: { create: (i: unknown) => Promise<{ id: string; imageKey: string | null }> } }).beads.create({
      name: "Miyuki Delica DB-0010",
    });
  }

  function metered(fileBytes: number) {
    const boundary = `----cimelia${crypto.randomUUID().replaceAll("-", "")}`;
    const head = enc.encode(
      `--${boundary}\r\nContent-Disposition: form-data; name="intent"\r\n\r\nimage\r\n` +
        `--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="big.png"\r\nContent-Type: image/png\r\n\r\n`,
    );
    const tail = enc.encode(`\r\n--${boundary}--\r\n`);
    const length = head.byteLength + fileBytes + tail.byteLength;
    const meter = { pulled: 0 };
    let step = 0;
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          let chunk: Uint8Array;
          if (step === 0) {
            step = 1;
            chunk = head;
          } else if (sent < fileBytes) {
            const n = Math.min(CHUNK, fileBytes - sent);
            sent += n;
            chunk = new Uint8Array(n);
          } else if (step === 1) {
            step = 2;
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
    return { stream, meter, length, contentType: `multipart/form-data; boundary=${boundary}` };
  }

  it("content-length over IMAGE_BODY_LIMIT: 400 and nothing pulled from the body", async () => {
    const id = `cat-upl-${crypto.randomUUID()}`;
    const bead = await aliceBead(id);
    const action = await catalogBeadAction();
    const { stream, meter, length, contentType } = metered(IMAGE_LIMIT + 1);
    const request = new Request(`http://localhost/catalog/${bead.id}`, {
      method: "POST",
      body: stream,
      headers: { "content-type": contentType, "content-length": String(length) },
    });
    expect(request.headers.get("content-length")).toBe(String(length));
    const res = await runAction(() => action({ request, params: { id: bead.id }, context: sessionFor(id) }));
    expect(res.init?.status).toBe(400);
    expect(meter.pulled).toBe(0);
    expect(await objectsUnder(id)).toHaveLength(0);
  });

  it("a signed-out request is redirected to /login without reading the body", async () => {
    const id = `cat-anon-${crypto.randomUUID()}`;
    const bead = await aliceBead(id);
    const action = await catalogBeadAction();
    const { stream, meter, length, contentType } = metered(1024);
    const request = new Request(`http://localhost/catalog/${bead.id}`, {
      method: "POST",
      body: stream,
      headers: { "content-type": contentType, "content-length": String(length) },
    });
    const context = new RouterContextProvider();
    context.set(sessionContext, null);
    let thrown: unknown;
    try {
      await action({ request, params: { id: bead.id }, context });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).headers.get("location")).toBe("/login");
    expect(meter.pulled).toBe(0);
  });

  it("control: a small real PNG upload is stored under the user's prefix and attached to the bead", async () => {
    const id = `cat-upl-${crypto.randomUUID()}`;
    const bead = await aliceBead(id);
    const action = await catalogBeadAction();
    const body = new FormData();
    body.set("intent", "image");
    body.set("image", new File([PNG], "bead.png", { type: "image/png" }));
    const request = new Request(`http://localhost/catalog/${bead.id}`, { method: "POST", body });
    const res = await runAction(() => action({ request, params: { id: bead.id }, context: sessionFor(id) }));
    expect(res.init?.status ?? 200).toBe(200);
    const inv = inventory(db, id) as unknown as { beads: { get: (id: string) => Promise<{ imageKey: string | null } | null> } };
    expect((await inv.beads.get(bead.id))?.imageKey).toMatch(new RegExp(`^users/${id}/[^/]+\\.png$`));
  });
});

/**
 * Writes from another origin to the Phase 4 POST routes (W1, spec #26): the Deduction, its Undo, "add Shortfalls to the
 * shopping list", Bead Mode Progress and the shopping list's own actions; and to the Reference image routes (spec #60,
 * tickets #61, #65): upload, remove and placement; and to the Stamp routes (issue #254). A signed-in user's Lax cookie goes with a
 * POST from a same-site host (`https://www.cimelia.pl`), so the Worker entry must refuse it with a 403 before the route
 * runs (`app/server/origin-check.ts`, which these tests do not change), and nothing may change.
 *
 * Each case sends the request twice with the same cookie and body: from `https://www.cimelia.pl` (403, state
 * unchanged) and from its own origin (the near miss: not 403, and the state changes), so a 403 is the origin check
 * and not a missing session, a bad body or a 415. The Requests are built in JS with their `content-length` set by hand,
 * as test/domain-switch.test.ts does; how a browser frames the same POST on the wire is not shown here.
 *
 * The React Router server build is a virtual module, mocked as in test/domain-switch.test.ts with the real route
 * modules (root, app layout, the seven routes) and a stub renderer.
 */
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { callAuth } from "~/server/auth-call";
import { createDb } from "~/server/db/client";
import { inventory } from "~/server/inventory";
import { makeBead, makeDesign } from "./design-materials-fixtures";

vi.mock("virtual:react-router/server-build", async () => {
  const root = await import("~/root");
  const layout = await import("~/routes/app-layout");
  const deduction = await import("~/routes/design-deduction");
  const undo = await import("~/routes/design-deduction-undo");
  const shopping = await import("~/routes/design-shopping");
  const tracker = await import("~/routes/design-tracker");
  const list = await import("~/routes/shopping-list");
  const reference = await import("~/routes/design-reference-image");
  const placement = await import("~/routes/design-reference-placement");
  const stamps = await import("~/routes/stamps");
  const stamp = await import("~/routes/stamp");
  const routes = {
    root: { id: "root", path: "", module: { middleware: root.middleware, loader: root.loader } },
    "routes/design-tracker": {
      id: "routes/design-tracker",
      parentId: "root",
      path: "designs/:id/tracker",
      module: { loader: tracker.loader, action: tracker.action },
    },
    "routes/app-layout": { id: "routes/app-layout", parentId: "root", module: { middleware: layout.middleware } },
    "routes/design-deduction": {
      id: "routes/design-deduction",
      parentId: "routes/app-layout",
      path: "designs/:id/deduction",
      module: { action: deduction.action },
    },
    "routes/design-deduction-undo": {
      id: "routes/design-deduction-undo",
      parentId: "routes/app-layout",
      path: "designs/:id/deduction/undo",
      module: { action: undo.action },
    },
    "routes/design-shopping": {
      id: "routes/design-shopping",
      parentId: "routes/app-layout",
      path: "designs/:id/shopping",
      module: { action: shopping.action },
    },
    "routes/design-reference-image": {
      id: "routes/design-reference-image",
      parentId: "routes/app-layout",
      path: "designs/:id/reference-image",
      module: { action: reference.action },
    },
    "routes/design-reference-placement": {
      id: "routes/design-reference-placement",
      parentId: "routes/app-layout",
      path: "designs/:id/reference-image/placement",
      module: { action: placement.action },
    },
    "routes/stamps": {
      id: "routes/stamps",
      parentId: "routes/app-layout",
      path: "stamps",
      module: { loader: stamps.loader, action: stamps.action },
    },
    "routes/stamp": {
      id: "routes/stamp",
      parentId: "routes/app-layout",
      path: "stamps/:id",
      module: { action: stamp.action },
    },
    "routes/shopping-list": {
      id: "routes/shopping-list",
      parentId: "routes/app-layout",
      path: "shopping-list",
      module: { loader: list.loader, action: list.action },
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
    basename: undefined,
    allowedActionOrigins: undefined,
    unstable_apiOnly: undefined,
    unstable_apiServerOrigin: undefined,
    unstable_getCriticalCss: undefined,
  };
});

const { default: worker } = await import("../workers/app");

// vitest.config.ts sets BETTER_AUTH_URL = http://localhost:5173.
const CANONICAL = "http://localhost:5173";
const SAME_SITE = "https://www.cimelia.pl";
const db = createDb(env.DB);

async function callWorker(request: Request) {
  const ctx = createExecutionContext();
  const res = await worker.fetch!(request as never, env as never, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

/** Signs a new user up and returns their id, a handle on their data and the session cookie header. */
async function signedIn() {
  const email = `cross-origin+${crypto.randomUUID()}@example.test`;
  const res = await callAuth<{ user: { id: string } }>(new Request(`${CANONICAL}/signup`), "/sign-up/email", {
    body: { name: "Cross origin", email, password: "test-password-123" },
  });
  if (!res.ok) throw new Error("sign-up failed");
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { id: res.data.user.id, inv: inventory(db, res.data.user.id), cookie };
}
type Me = Awaited<ReturnType<typeof signedIn>>;

/** A POST as a browser sends it: a sized body (a Request built in JS has no Content-Length, and the entry refuses that with 411). */
function post(path: string, me: Me, origin: string, body: string, contentType: string) {
  const length = String(new TextEncoder().encode(body).byteLength);
  return new Request(`${CANONICAL}${path}`, {
    method: "POST",
    headers: { origin, cookie: me.cookie, "content-type": contentType, "content-length": length },
    body,
  });
}
const json = (path: string, me: Me, origin: string, body = "{}") => post(path, me, origin, body, "application/json");
const form = (path: string, me: Me, origin: string, fields: Record<string, string>) =>
  post(path, me, origin, new URLSearchParams(fields).toString(), "application/x-www-form-urlencoded");

/** A design with 2.5 g of one bead needed, 10 g in stock: Subtract takes 2.5 g, and no Shortfall. */
async function stocked(me: Me, quantity = 10) {
  const { bead, itemId } = await makeBead(me, { code: "CO-01", bpg: 100, item: { quantity } });
  const design = await makeDesign(me, [{ kind: "bead", beadId: bead.id }], [250]);
  return { itemId: itemId!, design };
}
const quantityOf = async (me: Me, itemId: string) => (await me.inv.items.get(itemId))!.quantity;

describe("POST from another origin to the Phase 4 routes: 403, and nothing changes", () => {
  it("/designs/:id/deduction", async () => {
    const me = await signedIn();
    const { itemId, design } = await stocked(me);
    const path = `/designs/${design.id}/deduction`;

    const refused = await callWorker(json(path, me, SAME_SITE));

    expect(refused.status).toBe(403);
    expect(await quantityOf(me, itemId)).toBe(10);
    expect((await me.inv.designs.materials(design.id)).deduction).toBeNull();

    const own = await callWorker(json(path, me, CANONICAL));
    expect(own.status).toBe(200);
    expect(await quantityOf(me, itemId)).toBe(7.5);
  });

  it("/designs/:id/deduction/undo", async () => {
    const me = await signedIn();
    const { itemId, design } = await stocked(me);
    await me.inv.designs.deductStock(design.id);
    const path = `/designs/${design.id}/deduction/undo`;

    const refused = await callWorker(json(path, me, SAME_SITE));

    expect(refused.status).toBe(403);
    expect(await quantityOf(me, itemId)).toBe(7.5);
    expect((await me.inv.designs.materials(design.id)).deduction).not.toBeNull();

    const own = await callWorker(json(path, me, CANONICAL));
    expect(own.status).toBe(200);
    expect(await quantityOf(me, itemId)).toBe(10);
  });

  it("/designs/:id/shopping", async () => {
    const me = await signedIn();
    const { design } = await stocked(me, 1); // 1 g in stock, 2.5 g needed: 1.5 g short
    const path = `/designs/${design.id}/shopping`;

    const refused = await callWorker(json(path, me, SAME_SITE));

    expect(refused.status).toBe(403);
    expect(await me.inv.shopping.list()).toEqual([]);

    const own = await callWorker(json(path, me, CANONICAL));
    expect(own.status).toBe(200);
    expect(await me.inv.shopping.list()).toHaveLength(1);
  });

  it("/designs/:id/tracker", async () => {
    const me = await signedIn();
    const { design } = await stocked(me);
    const path = `/designs/${design.id}/tracker`;
    const body = JSON.stringify({ corner: "top-left", line: 3, bead: 0 });

    const refused = await callWorker(json(path, me, SAME_SITE, body));

    expect(refused.status).toBe(403);
    expect(await me.inv.designs.tracker(design.id)).toBeNull();

    const own = await callWorker(json(path, me, CANONICAL, body));
    expect(own.status).toBe(200);
    expect(await me.inv.designs.tracker(design.id)).toMatchObject({ line: 3 });
  });

  it("/shopping-list (delete and tick a row)", async () => {
    const me = await signedIn();
    const { design } = await stocked(me, 1);
    await me.inv.shopping.addShortfalls(design.id);
    const [row] = await me.inv.shopping.list();

    const deleted = await callWorker(form("/shopping-list", me, SAME_SITE, { intent: "delete", id: row.id }));
    const ticked = await callWorker(form("/shopping-list", me, SAME_SITE, { intent: "bought", id: row.id, bought: "true" }));

    expect(deleted.status).toBe(403);
    expect(ticked.status).toBe(403);
    expect(await me.inv.shopping.list()).toMatchObject([{ id: row.id, bought: false }]);

    const own = await callWorker(form("/shopping-list", me, CANONICAL, { intent: "bought", id: row.id, bought: "true" }));
    expect(own.status).toBe(200);
    expect(await me.inv.shopping.list()).toMatchObject([{ id: row.id, bought: true }]);
  });
});

/** 1x1 transparent PNG. */
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) =>
  c.charCodeAt(0),
);

/** The upload as a browser frames it: the multipart bytes, their type and their length. */
async function upload(path: string, me: Me, origin: string) {
  const fields = new FormData();
  for (const [name, value] of Object.entries({ x: "7", y: "0", scale: "0.02" })) fields.set(name, value);
  fields.set("image", new Blob([PNG], { type: "image/png" }), "reference.png");
  const encoded = new Response(fields);
  const body = await encoded.arrayBuffer();
  const headers = {
    origin,
    cookie: me.cookie,
    "content-type": encoded.headers.get("content-type")!,
    "content-length": `${body.byteLength}`,
  };
  return new Request(`${CANONICAL}${path}`, { method: "POST", headers, body });
}

describe("a write from another origin to the Reference image routes: 403, and nothing changes", () => {
  const first = { x: 1.5, y: 0, scale: 0.02 };
  const referenceOf = async (me: Me, id: string) => (await me.inv.designs.get(id))?.referenceImage ?? null;

  it("POST /designs/:id/reference-image", async () => {
    const me = await signedIn();
    const { design } = await stocked(me);
    const path = `/designs/${design.id}/reference-image`;

    const refused = await callWorker(await upload(path, me, SAME_SITE));

    expect(refused.status).toBe(403);
    expect(await referenceOf(me, design.id)).toBeNull();

    const own = await callWorker(await upload(path, me, CANONICAL));
    expect(own.status).toBe(200);
    expect(await referenceOf(me, design.id)).toMatchObject({ x: 7 });
  });

  it("DELETE /designs/:id/reference-image", async () => {
    const me = await signedIn();
    const { design } = await stocked(me);
    await me.inv.designs.setReferenceImage(design.id, PNG, first);
    const remove = (origin: string) =>
      new Request(`${CANONICAL}/designs/${design.id}/reference-image`, { method: "DELETE", headers: { origin, cookie: me.cookie } });

    const refused = await callWorker(remove(SAME_SITE));

    expect(refused.status).toBe(403);
    expect(await referenceOf(me, design.id)).not.toBeNull();

    const own = await callWorker(remove(CANONICAL));
    expect(own.status).toBe(200);
    expect(await referenceOf(me, design.id)).toBeNull();
  });

  it("POST /designs/:id/reference-image/placement", async () => {
    const me = await signedIn();
    const { design } = await stocked(me);
    await me.inv.designs.setReferenceImage(design.id, PNG, first);
    const path = `/designs/${design.id}/reference-image/placement`;
    const body = JSON.stringify({ x: 7, y: 0, scale: 0.02, opacity: 0.4, locked: true });

    const refused = await callWorker(json(path, me, SAME_SITE, body));

    expect(refused.status).toBe(403);
    expect(await referenceOf(me, design.id)).toMatchObject({ x: 1.5, opacity: 0.6, locked: false });

    const own = await callWorker(json(path, me, CANONICAL, body));
    expect(own.status).toBe(200);
    expect(await referenceOf(me, design.id)).toMatchObject({ x: 7, opacity: 0.4, locked: true });
  });
});

describe("a write from another origin to the Stamp routes: 403, and nothing changes", () => {
  const draft = {
    name: "Leaf",
    stitch: "loom" as const,
    drop: 1,
    col: 0,
    row: 0,
    cols: 1,
    rows: 1,
    designRows: 1,
    fringeRows: 0,
    cells: "0",
    colors: [{ kind: "custom" as const, hex: "#ff0000", label: "Red" }],
  };
  const namesOf = async (me: Me) => (await me.inv.stamps.list({ stitch: "loom", drop: 1 })).map((s) => s.name);

  it("POST /stamps", async () => {
    const me = await signedIn();
    const body = JSON.stringify(draft);

    const refused = await callWorker(json("/stamps", me, SAME_SITE, body));

    expect(refused.status).toBe(403);
    expect(await namesOf(me)).toEqual([]);

    const own = await callWorker(json("/stamps", me, CANONICAL, body));
    expect(own.status).toBe(200);
    expect(await namesOf(me)).toEqual(["Leaf"]);
  });

  it.each([
    [{ intent: "rename", name: "Fern" }, ["Fern"]],
    [{ intent: "delete" }, []],
  ])("POST /stamps/:id %j", async (change, after) => {
    const me = await signedIn();
    const { id } = await me.inv.stamps.create(draft);
    const body = JSON.stringify(change);

    const refused = await callWorker(json(`/stamps/${id}`, me, SAME_SITE, body));

    expect(refused.status).toBe(403);
    expect(await namesOf(me)).toEqual(["Leaf"]);

    const own = await callWorker(json(`/stamps/${id}`, me, CANONICAL, body));
    expect(own.status).toBe(200);
    expect(await namesOf(me)).toEqual(after);
  });
});

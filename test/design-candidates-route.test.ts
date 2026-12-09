/**
 * `GET /designs/:id/candidates` (spec #60, ticket #62): the Bead source of a Design as JSON for the Photo to pattern
 * wizard. D1 integration: the loader is called directly with a signed-in context, like test/design-export-route.test.ts.
 * Which Beads are candidates is test/bead-candidates.test.ts; this proves the route's own part: the Design's bead entry,
 * the `inStock` flag, the response shape and who may read.
 */
import { RouterContextProvider } from "react-router";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionContext } from "~/server/session";
import { loom, makeUser, type U } from "./design-materials-fixtures";

function sessionFor(userId: string) {
  const context = new RouterContextProvider();
  context.set(sessionContext, { user: { id: userId }, session: {} } as never);
  return context;
}
function signedOut() {
  const context = new RouterContextProvider();
  context.set(sessionContext, null);
  return context;
}

type Loader = (args: unknown) => Promise<Response>;
async function candidatesFor(context: RouterContextProvider, id: string, query = ""): Promise<Response> {
  const { loader } = (await import("~/routes/design-candidates")) as unknown as { loader: Loader };
  const request = new Request(`http://localhost/designs/${id}/candidates${query}`);
  try {
    return await loader({ params: { id }, context, request });
  } catch (e) {
    if (e instanceof Response) return e;
    throw e;
  }
}
const body = async (res: Response) => (await res.json()) as { beads: { id: string; name: string }[] };

beforeAll(async () => {
  await import("~/routes/design-candidates");
}, 30_000);

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

const delica = (u: U, code: string) =>
  u.inv.beads.create({ name: `Delica ${code}`, brand: "Miyuki", manufacturerCode: code, colorHex: "#aa0000" });

describe("/designs/:id/candidates", () => {
  it("decision 2: answers the candidates of the Design's own bead size and shape, with what a palette entry needs", async () => {
    const d = await alice.inv.designs.create(loom({ bead: "cyl-11" }));
    const bead = await delica(alice, "DB-0001");
    await delica(alice, "DBL-0001");

    const res = await candidatesFor(sessionFor(alice.id), d.id);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      beads: [
        {
          id: bead.id,
          name: "Delica DB-0001",
          code: "DB-0001",
          colorHex: "#aa0000",
          imageKey: null,
          sizeLabel: null,
          archived: false,
          beadsPerGram: 193,
          stock: null,
          geometry: expect.objectContaining({ diameterMm: 1.6, lengthMm: 1.3 }),
          // The facts the Palette row's preview shows (issue #149), so a bead added in the editor has them at once.
          brand: "Miyuki",
          finish: null,
          colorFamily: null,
          shape: null,
          supplier: null,
          price: null,
          currency: "PLN",
          notes: null,
          sourceUrl: null,
        },
      ],
    });
  });

  it("decision 2: ?inStock=1 keeps only the Beads In stock", async () => {
    const d = await alice.inv.designs.create(loom({ bead: "cyl-11" }));
    const held = await delica(alice, "DB-0001");
    await delica(alice, "DB-0002");
    const item = await alice.inv.items.create({ name: "Stock", unit: "g", quantity: 3 });
    await alice.inv.beads.linkItem(held.id, item.id);

    const only = await body(await candidatesFor(sessionFor(alice.id), d.id, "?inStock=1"));
    const all = await body(await candidatesFor(sessionFor(alice.id), d.id, "?inStock=0"));

    expect(only.beads.map((b) => b.id)).toEqual([held.id]);
    expect(all.beads).toHaveLength(2);
  });

  it("decision 2: another user's design id is refused, and so is an unknown one", async () => {
    const d = await alice.inv.designs.create(loom({ bead: "cyl-11" }));
    await delica(alice, "DB-0001");
    await delica(bob, "DB-0001");

    for (const [context, id] of [
      [sessionFor(bob.id), d.id],
      [sessionFor(alice.id), crypto.randomUUID()],
    ] as const) {
      const res = await candidatesFor(context, id);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "not_found" });
    }
  });

  it("signed out goes to /login", async () => {
    const d = await alice.inv.designs.create(loom({ bead: "cyl-11" }));

    const res = await candidatesFor(signedOut(), d.id);

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/login");
  });
});

describe("designs.candidates, the service the route maps", () => {
  it("decision 2: answers the Design's candidates, and is not_found for another user's Design", async () => {
    const d = await alice.inv.designs.create(loom({ bead: "cyl-11" }));
    const bead = await delica(alice, "DB-0001");
    await delica(bob, "DB-0002");

    expect((await alice.inv.designs.candidates(d.id)).map((b) => b.id)).toEqual([bead.id]);
    expect(await alice.inv.designs.candidates(d.id, { inStockOnly: true })).toEqual([]);
    await expect(bob.inv.designs.candidates(d.id)).rejects.toMatchObject({ code: "not_found" });
  });
});

/** `/designs/new` has no Design yet (ticket #67), so the wizard asks by the bead it will use. */
async function candidatesByBead(context: RouterContextProvider, query: string): Promise<Response> {
  const { loader } = (await import("~/routes/design-bead-candidates")) as unknown as { loader: Loader };
  try {
    return await loader({ params: {}, context, request: new Request(`http://localhost/designs/candidates${query}`) });
  } catch (e) {
    if (e instanceof Response) return e;
    throw e;
  }
}

describe("/designs/candidates?bead=", () => {
  it("decision 2: answers the user's own candidates of that bead size and shape, never another user's", async () => {
    const own = await delica(alice, "DB-0001");
    await delica(alice, "DBL-0001"); // 8/0
    await delica(bob, "DB-0002");

    const res = await candidatesByBead(sessionFor(alice.id), "?bead=cyl-11");

    expect(res.status).toBe(200);
    expect((await body(res)).beads).toEqual([expect.objectContaining({ id: own.id, colorHex: "#aa0000" })]);
    // The same size, another shape: the Delica is a cylinder.
    expect((await body(await candidatesByBead(sessionFor(alice.id), "?bead=round-11"))).beads).toEqual([]);
  });

  it("decision 2: ?inStock=1 keeps only the Beads In stock", async () => {
    const held = await delica(alice, "DB-0001");
    await delica(alice, "DB-0002");
    const item = await alice.inv.items.create({ name: "Stock", unit: "g", quantity: 3 });
    await alice.inv.beads.linkItem(held.id, item.id);

    const only = await body(await candidatesByBead(sessionFor(alice.id), "?bead=cyl-11&inStock=1"));

    expect(only.beads.map((b) => b.id)).toEqual([held.id]);
  });

  it("a bead that is not one of the design beads is a 400, as is none", async () => {
    for (const query of ["?bead=cyl-12", "?bead=CYL-11", "?bead=constructor", ""]) {
      const res = await candidatesByBead(sessionFor(alice.id), query);
      expect(res.status, query).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid" });
    }
  });

  it("signed out goes to /login", async () => {
    const res = await candidatesByBead(signedOut(), "?bead=cyl-11");

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/login");
  });
});

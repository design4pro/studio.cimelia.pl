/**
 * `/designs/:id/print` loader and title (Print page, spec #42, ticket #44, seam C). D1 integration: the loader is called
 * directly with a signed-in context, like test/design-work-route.test.ts. The Legend and the corner come from
 * `designs.legend` (test/design-legend.test.ts proves its rules); what this proves is the route's own part: who may
 * open the page, what the page is given (and what it is never given), that opening it writes nothing, and the title.
 */
import { RouterContextProvider } from "react-router";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { designCreateSchema } from "~/lib/schemas";
import { sessionContext } from "~/server/session";
import { makeBead, makeDesign, makeUser, type U } from "./design-materials-fixtures";

function sessionFor(userId: string) {
  const context = new RouterContextProvider();
  context.set(sessionContext, { user: { id: userId }, session: {} } as never);
  return context;
}

type LoaderData = {
  design: { id: string; name: string; stitch: string; cols: number; rows: number; grid: string; palette: { symbol: string }[] };
  legend: { symbol: string; label: string; count: number }[];
  corner: string;
  method: string | null;
  colorways: { name: string | null; swatches: string[] }[];
  colorwayName: string | null;
};
type Loader = (args: unknown) => Promise<LoaderData>;
async function loaderFor(u: U, id: string, query = ""): Promise<LoaderData> {
  const { loader } = (await import("~/routes/design-print")) as unknown as { loader: Loader };
  return loader({ params: { id }, context: sessionFor(u.id), request: new Request(`http://localhost/designs/${id}/print${query}`) });
}
/** The status of a refused loader: React Router's `data(...)` carries it in `init`, a Response in `status`. */
async function refusedStatus(run: () => Promise<unknown>): Promise<number | null> {
  try {
    await run();
    return null;
  } catch (e) {
    const err = e as { status?: number; init?: { status?: number } | null };
    return err.init?.status ?? err.status ?? -1;
  }
}

beforeAll(async () => {
  await import("~/routes/design-print");
}, 30_000);

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

const red = { kind: "custom", hex: "#c0392b", label: "Red" } as const;

describe("/designs/:id/print loader: whose design", () => {
  it("story 45: another user's design is a 404, and so is an unknown id; the owner gets the page", async () => {
    const d = await makeDesign(alice, [red], [10]);

    expect(await refusedStatus(() => loaderFor(bob, d.id))).toBe(404);
    expect(await refusedStatus(() => loaderFor(alice, crypto.randomUUID()))).toBe(404);
    expect((await loaderFor(alice, d.id)).design.id).toBe(d.id);
  });
});

describe("/designs/:id/print loader: what the page is given", () => {
  it("decision 21: gives the design, its Legend in palette order (used colours only) and the corner", async () => {
    const d = await makeDesign(alice, [{ kind: "custom", hex: "#00ff00", label: "Unused green" }, red], [0, 25], "Print me");

    const data = await loaderFor(alice, d.id);

    expect([data.design.name, data.design.stitch, data.design.cols, data.design.rows]).toEqual(["Print me", "loom", 10, 50]);
    expect(data.design.palette.map((p) => p.symbol)).toHaveLength(2);
    expect(data.legend.map((l) => [l.label, l.count])).toEqual([["Red", 25]]);
    expect(data.corner).toBe("top-left");
  });

  it("story 43: gives nothing of stock, a linked item or a Shortfall, though the bead has them", async () => {
    const { bead } = await makeBead(alice, {
      code: "TR-10",
      bpg: 100,
      packageSize: 10,
      price: 4,
      item: { quantity: 1, packageSize: 10, price: 4 },
    });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [500]);
    // The arrangement: the same user's Bead Mode data does carry them.
    const [material] = (await alice.inv.designs.materials(d.id)).rows;
    expect([material.stock, material.item?.name]).toEqual([1, "Stock TR-10"]);

    const text = JSON.stringify(await loaderFor(alice, d.id));

    expect(text).not.toContain("Stock TR-10");
    expect(text).not.toMatch(/shortfall|stock|"need"|skipReason|"item"|deduction|quantity|price/i);
    // Nor does it name the bead row: the page needs the colour, not the catalog entry.
    expect(text).not.toContain(bead.id);
  });

  it("decision 9: the corner is the saved Progress's, else the stitch's first corner", async () => {
    const d = await makeDesign(alice, [red], [10]);
    expect((await loaderFor(alice, d.id)).corner).toBe("top-left");

    await alice.inv.designs.saveTracker(d.id, { corner: "bottom-right" });
    expect((await loaderFor(alice, d.id)).corner).toBe("bottom-right");
  });

  it("decision 9: user B's Progress never decides user A's corner", async () => {
    const mine = await makeDesign(alice, [red], [10]);
    const theirs = await makeDesign(bob, [red], [10]);
    await bob.inv.designs.saveTracker(theirs.id, { corner: "bottom-left" });

    expect((await loaderFor(alice, mine.id)).corner).toBe("top-left");
    expect((await loaderFor(bob, theirs.id)).corner).toBe("bottom-left");
  });

  it("story 30: the page is given the saved Start method, else the stitch's default, and user B's never decides user A's", async () => {
    const make = (u: U, stitch: string) =>
      u.inv.designs.create(designCreateSchema.parse({ name: stitch, stitch, bead: "round-11", cols: 4, rows: 4 }));
    const mine = await make(alice, "peyote");
    const theirs = await make(bob, "peyote");
    expect((await loaderFor(alice, mine.id)).method).toBe("rows-1-2");

    await bob.inv.designs.saveTracker(theirs.id, { method: "starter-strip" });
    expect((await loaderFor(alice, mine.id)).method).toBe("rows-1-2");
    expect((await loaderFor(bob, theirs.id)).method).toBe("starter-strip");

    await alice.inv.designs.saveTracker(mine.id, { method: "starter-strip" });
    expect((await loaderFor(alice, mine.id)).method).toBe("starter-strip");
    expect((await loaderFor(alice, (await make(alice, "loom")).id)).method).toBeNull();
  });

  it("story 46: loom, peyote, brick and stringing designs all load, each with its own first corner", async () => {
    const make = (stitch: string, cols: number, rows: number) =>
      alice.inv.designs.create(designCreateSchema.parse({ name: stitch, stitch, bead: "round-11", cols, rows }));
    const designs = {
      loom: await make("loom", 4, 4),
      peyote: await make("peyote", 4, 4),
      brick: await make("brick", 4, 4),
      stringing: await make("stringing", 1, 20),
    };

    const loaded = Object.fromEntries(
      await Promise.all(Object.entries(designs).map(async ([stitch, d]) => [stitch, await loaderFor(alice, d.id)] as const)),
    );

    expect(Object.fromEntries(Object.entries(loaded).map(([stitch, data]) => [stitch, [data.design.stitch, data.corner]]))).toEqual({
      loom: ["loom", "top-left"],
      peyote: ["peyote", "bottom-left"],
      brick: ["brick", "bottom-left"],
      stringing: ["stringing", expect.any(String)],
    });
  });
});

describe("/designs/:id/print loader: the Colourway (spec #105, ticket #113)", () => {
  /** "Blue" is current, the unnamed one and "Gold" are not. */
  async function threeColorways() {
    const d = await makeDesign(alice, [red], [10]);
    const saved = (await alice.inv.designs.get(d.id))!;
    const entry = (label: string) => ({ kind: "custom" as const, hex: "#c0392b", label });
    await alice.inv.designs.save(d.id, {
      revision: saved.revision,
      cols: saved.cols,
      rows: saved.rows,
      grid: saved.grid,
      mask: null,
      palette: [{ ...entry("in Blue"), symbol: "A" }],
      colorwayName: "Blue",
      colorways: [
        { name: null, palette: [entry("in the unnamed one")] },
        { name: "Gold", palette: [entry("in Gold")] },
      ],
    } as never);
    return d;
  }

  it("story 37: `colorway` picks the Colourway; absent is the current one, empty the unnamed one", async () => {
    const d = await threeColorways();
    const printed = async (query: string) => {
      const data = await loaderFor(alice, d.id, query);
      return [data.colorwayName, data.legend[0].label];
    };

    expect(await printed("")).toEqual(["Blue", "in Blue"]);
    expect(await printed("?colorway=gold&paper=letter")).toEqual(["Gold", "in Gold"]);
    expect(await printed("?colorway=")).toEqual([null, "in the unnamed one"]);
    expect(await printed("?colorway=Silver")).toEqual(["Blue", "in Blue"]);
    // Another parameter that only looks like it asks for nothing.
    expect(await printed("?colorways=Gold")).toEqual(["Blue", "in Blue"]);
  });

  it("story 37: gives the page every Colourway to choose from", async () => {
    const d = await threeColorways();

    const data = await loaderFor(alice, d.id);

    expect(data.colorways.map((c) => c.name)).toEqual(["Blue", null, "Gold"]);
  });
});

describe("/designs/:id/print: what reloads the page's data", () => {
  type Revalidate = (args: { currentUrl: URL; nextUrl: URL; defaultShouldRevalidate: boolean }) => boolean;
  async function reloads(from: string, to: string) {
    const { shouldRevalidate } = (await import("~/routes/design-print")) as unknown as { shouldRevalidate: Revalidate };
    const url = (query: string) => new URL(`http://localhost/designs/d1/print${query}`);
    return shouldRevalidate({ currentUrl: url(from), nextUrl: url(to), defaultShouldRevalidate: true });
  }

  it("story 38: a change of `colorway` loads the data again, absent to empty included", async () => {
    expect(await reloads("", "?colorway=Gold")).toBe(true);
    expect(await reloads("?colorway=Gold", "?colorway=Blue")).toBe(true);
    expect(await reloads("?colorway=Gold", "")).toBe(true);
    expect(await reloads("", "?colorway=")).toBe(true);
    expect(await reloads("?colorway=&paper=letter", "?paper=letter")).toBe(true);
  });

  it("story 38: the sections, the paper and any other parameter still load nothing", async () => {
    expect(await reloads("", "?paper=letter")).toBe(false);
    expect(await reloads("?colorway=Gold", "?colorway=Gold&off=words")).toBe(false);
    expect(await reloads("?paper=letter&colorway=Gold", "?colorway=Gold")).toBe(false);
    expect(await reloads("", "?colorways=Gold")).toBe(false);
  });
});

describe("/designs/:id/print loader: it writes nothing", () => {
  it("story 44: revision and updatedAt are unchanged after a load, and no Progress appears", async () => {
    const d = await makeDesign(alice, [red], [10]);
    const before = await alice.inv.designs.get(d.id);

    await loaderFor(alice, d.id);
    await loaderFor(alice, d.id);

    const after = await alice.inv.designs.get(d.id);
    expect([after?.revision, after?.updatedAt]).toEqual([before?.revision, before?.updatedAt]);
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
  });

  it("story 44: a saved Progress is left as it was (the same corner, line and Done lines)", async () => {
    const d = await makeDesign(alice, [red], [100]);
    const saved = await alice.inv.designs.saveTracker(d.id, { corner: "top-right", line: 2, bead: 3 });

    await loaderFor(alice, d.id);

    expect(await alice.inv.designs.tracker(d.id)).toEqual(saved);
  });
});

describe("/designs/:id/print title", () => {
  it("story 27: the page is titled with the design's name alone, so Save as PDF suggests it", async () => {
    const d = await makeDesign(alice, [red], [10], "Bransoletka Żółta");
    const { meta } = (await import("~/routes/design-print")) as unknown as {
      meta: (args: { loaderData?: LoaderData }) => { title?: string }[];
    };

    expect(meta({ loaderData: await loaderFor(alice, d.id) })).toEqual([{ title: "Bransoletka Żółta" }]);
    // No data (the loader threw): an empty title, not "undefined".
    expect(meta({})).toEqual([{ title: "" }]);
  });
});

/**
 * `/designs/:id/work` loader (Bead Mode), spec #26 ticket #33: the bead list's data. D1 integration: the loader is called
 * directly with a signed-in context, like test/design-tracker-route.test.ts. The rows come from `designs.materials`
 * (test/design-materials.test.ts proves the need rules); what this proves is the route's own part: the rows reach the
 * screen with each colour's swatch hex in the right place, and only the signed-in user's design is read.
 */
import { RouterContextProvider } from "react-router";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionContext } from "~/server/session";
import { makeBead, makeDesign, makeUser, type U } from "./design-materials-fixtures";

function sessionFor(userId: string) {
  const context = new RouterContextProvider();
  context.set(sessionContext, { user: { id: userId }, session: {} } as never);
  return context;
}

type LoaderData = {
  materials: { label: string; colorHex: string; count: number; grams: number | null; stock: number | null }[];
  subtractableCount: number;
  deduction: { createdAt: string; differs: boolean; lines: { items: { subtracted: number; short: number }[] } } | null;
};
type Loader = (args: unknown) => Promise<LoaderData>;
async function loaderFor(u: U, id: string): Promise<LoaderData> {
  const { loader } = (await import("~/routes/design-work")) as unknown as { loader: Loader };
  return loader({ params: { id }, context: sessionFor(u.id), request: new Request(`http://localhost/designs/${id}/work`) });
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
  await import("~/routes/design-work");
}, 30_000);

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

describe("/designs/:id/work loader: the bead list", () => {
  it("lists each used colour with its own hex, skipping a palette colour with no beads", async () => {
    const { bead } = await makeBead(alice, { code: "TR-01", bpg: 100, item: { quantity: 1 } });
    await alice.inv.beads.update(bead.id, { colorHex: "#2980b9" });
    const d = await makeDesign(
      alice,
      [
        { kind: "custom", hex: "#00ff00", label: "Unused green" },
        { kind: "bead", beadId: bead.id },
        { kind: "custom", hex: "#c0392b", label: "Red" },
      ],
      [0, 300, 100],
    );

    const { materials } = await loaderFor(alice, d.id);

    // The unused first colour is not listed, so the blue and the red keep their own hex.
    expect(materials.map((m) => [m.label, m.colorHex, m.count, m.stock])).toEqual([
      ["Bead TR-01", "#2980b9", 300, 1],
      ["Red", "#c0392b", 100, null],
    ]);
    expect(materials[0].grams).toBe(3);
  });

  it("hands the screen how many colours Subtract would take, so it does not work the rule out again", async () => {
    const ok = await makeBead(alice, { code: "TR-05", bpg: 100, item: { quantity: 5 } });
    const bare = await makeBead(alice, { code: "TR-06", bpg: 100 });
    const d = await makeDesign(
      alice,
      [
        { kind: "bead", beadId: ok.bead.id },
        { kind: "bead", beadId: bare.bead.id },
      ],
      [100, 100],
    );

    expect((await loaderFor(alice, d.id)).subtractableCount).toBe(1);
  });

  it("is not_found for another user's design: user B never sees user A's bead list", async () => {
    const { bead } = await makeBead(alice, { code: "TR-02", bpg: 100, item: { quantity: 5 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [100]);

    expect(await refusedStatus(() => loaderFor(bob, d.id))).toBe(404);
    expect((await loaderFor(alice, d.id)).materials).toHaveLength(1);
  });
});

// Spec #26, ticket #34: the bead list's "Subtracted on <date>" and the differs note come from the same loader.
describe("/designs/:id/work loader: the Deduction", () => {
  it("has no deduction before Subtract, then its date (as text, for the client), lines and whether the design differs", async () => {
    const { bead } = await makeBead(alice, { code: "TR-03", bpg: 100, item: { quantity: 1 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [300]);
    expect((await loaderFor(alice, d.id)).deduction).toBeNull();

    const { createdAt } = await alice.inv.designs.deductStock(d.id);
    const { deduction, materials } = await loaderFor(alice, d.id);

    expect(deduction).toMatchObject({ createdAt: createdAt.toISOString(), differs: false });
    expect(deduction?.lines.items).toEqual([expect.objectContaining({ subtracted: 1, short: 2 })]);
    // The list is read after the Deduction: the stock it shows is what is left.
    expect(materials[0].stock).toBe(0);
  });

  it("never gives user B user A's Deduction", async () => {
    const { bead } = await makeBead(alice, { code: "TR-04", bpg: 100, item: { quantity: 5 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [100]);
    await alice.inv.designs.deductStock(d.id);

    expect(await refusedStatus(() => loaderFor(bob, d.id))).toBe(404);
    expect((await loaderFor(alice, d.id)).deduction).not.toBeNull();
  });
});

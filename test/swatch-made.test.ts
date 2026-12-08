/**
 * Swatch made (spec #76, ticket #86): the mark on a Bead that the user has beaded a test piece with it. D1 integration;
 * every test that reads or writes user data has a second user who must not see or change the first user's rows.
 */
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { beadFilterSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { user } from "~/server/db/schema";
import { inventory } from "~/server/inventory";
import { catalogTools } from "~/server/mcp/catalog-tools";

const db = createDb(env.DB);

async function makeUser(prefix: string) {
  const id = `${prefix}-${crypto.randomUUID()}`;
  await db.insert(user).values({ id, name: id, email: `${id}@example.com` });
  return { id, inv: inventory(db, id) };
}
type U = Awaited<ReturnType<typeof makeUser>>;

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

describe("marking a Bead", () => {
  it("decision U2: a new Bead has no mark, ticking dates it now and unticking clears it", async () => {
    const { id } = await alice.inv.beads.create({ name: "Cobalt" });
    expect((await alice.inv.beads.get(id))?.swatchMadeAt).toBeNull();

    const before = Date.now();
    await alice.inv.beads.setSwatchMade(id, true);
    const at = (await alice.inv.beads.get(id))?.swatchMadeAt?.getTime();
    expect(at).toBeGreaterThanOrEqual(before);
    expect(at).toBeLessThanOrEqual(Date.now());

    await alice.inv.beads.setSwatchMade(id, false);
    expect((await alice.inv.beads.get(id))?.swatchMadeAt).toBeNull();
  });

  it("another user cannot set or clear the mark", async () => {
    const { id } = await alice.inv.beads.create({ name: "Cobalt" });
    await expect(bob.inv.beads.setSwatchMade(id, true)).rejects.toMatchObject({ code: "not_found" });
    expect((await alice.inv.beads.get(id))?.swatchMadeAt).toBeNull();

    await alice.inv.beads.setSwatchMade(id, true);
    await expect(bob.inv.beads.setSwatchMade(id, false)).rejects.toMatchObject({ code: "not_found" });
    expect((await alice.inv.beads.get(id))?.swatchMadeAt).toBeInstanceOf(Date);
  });
});

describe("the catalog filter", () => {
  async function found(u: U, params: Record<string, string>) {
    const { beads, total } = await u.inv.beads.search(beadFilterSchema.parse(params));
    expect(total).toBe(beads.length);
    return beads.map((b) => b.name);
  }

  it("decision U2: finds the Beads with the mark, those without it, or all of them", async () => {
    const made = await alice.inv.beads.create({ name: "A made" });
    await alice.inv.beads.create({ name: "B never" });
    const cleared = await alice.inv.beads.create({ name: "C cleared" });
    await alice.inv.beads.setSwatchMade(made.id, true);
    await alice.inv.beads.setSwatchMade(cleared.id, true);
    await alice.inv.beads.setSwatchMade(cleared.id, false);
    const other = await bob.inv.beads.create({ name: "D bob's" });
    await bob.inv.beads.setSwatchMade(other.id, true);

    expect(await found(alice, { swatchMade: "yes" })).toEqual(["A made"]);
    expect(await found(alice, { swatchMade: "no" })).toEqual(["B never", "C cleared"]);
    expect(await found(alice, {})).toEqual(["A made", "B never", "C cleared"]);
    expect(await found(alice, { swatchMade: "" })).toEqual(["A made", "B never", "C cleared"]);
    expect(await found(bob, { swatchMade: "no" })).toEqual([]);
  });

  it("takes only yes or no", () => {
    for (const swatchMade of ["Yes", "1", "true", "made"]) expect(beadFilterSchema.safeParse({ swatchMade }).success).toBe(false);
  });
});

describe("MCP", () => {
  it("decision 2: search_catalog does not show Swatch made", async () => {
    const { id } = await alice.inv.beads.create({ name: "Cobalt" });
    await alice.inv.beads.setSwatchMade(id, true);
    const { beads } = await catalogTools(alice.inv, "https://studio.example").searchCatalog({});
    expect(beads).toHaveLength(1);
    expect(beads[0]).not.toHaveProperty("swatchMadeAt");
  });
});

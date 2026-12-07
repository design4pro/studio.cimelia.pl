/**
 * Candidate Beads for a Design, its Bead source (spec #60, ticket #62, seam C). D1 integration on the bead service:
 * `beads.candidates(entry, opts)`, where `entry` is a Design's `beadSize` + `beadShape`.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { makeUser, type U } from "./design-materials-fixtures";

const round11 = { beadSize: "11/0", beadShape: "round" } as const;

/** A coloured round 11/0 catalog bead unless `extra` says otherwise. */
const make = (u: U, name: string, extra: Record<string, unknown> = {}) =>
  u.inv.beads.create({ name, sizeLabel: "11/0", shape: "round", colorHex: "#112233", ...extra });

const names = (beads: { name: string }[]) => beads.map((b) => b.name);

/** A candidate bead with a linked stock item holding `quantity`. */
async function stocked(u: U, name: string, quantity: number) {
  const b = await make(u, name);
  const item = await u.inv.items.create({ name: `Stock ${name}`, unit: "g", quantity });
  await u.inv.beads.linkItem(b.id, item.id);
  return item;
}

let alice: U;
beforeEach(async () => {
  alice = await makeUser("alice");
});

describe("beads.candidates", () => {
  it("decision 2: only Beads of the Design's size and shape, by name", async () => {
    await make(alice, "B round 11");
    await make(alice, "A round 11");
    await make(alice, "round 8", { sizeLabel: "8/0" });
    await make(alice, "round 15", { sizeLabel: "15/0" });
    await make(alice, "cylinder 11", { shape: "cylinder" });
    await make(alice, "cube 11", { shape: "cube" });
    await make(alice, "no size", { sizeLabel: null });

    expect(names(await alice.inv.beads.candidates(round11))).toEqual(["A round 11", "B round 11"]);
  });

  it("decision 2: archived Beads and Beads without a colour are out", async () => {
    const archived = await make(alice, "archived");
    await alice.inv.beads.setArchived(archived.id, true);
    await make(alice, "no colour", { colorHex: null });
    await make(alice, "black", { colorHex: "#000000" });

    expect(names(await alice.inv.beads.candidates(round11))).toEqual(["black"]);
  });

  it("decision 2: in stock only keeps Beads whose linked, non-archived Item holds more than zero", async () => {
    await stocked(alice, "a little", 0.1);
    await stocked(alice, "empty", 0);
    const archived = await stocked(alice, "item archived", 5);
    await alice.inv.items.setArchived(archived.id, true);
    await make(alice, "unlinked");

    expect(names(await alice.inv.beads.candidates(round11, { inStockOnly: true }))).toEqual(["a little"]);
    expect(names(await alice.inv.beads.candidates(round11))).toEqual(["a little", "empty", "item archived", "unlinked"]);
  });

  it("decision 2: another user's Beads are never returned", async () => {
    const bob = await makeUser("bob");
    await stocked(bob, "bob's", 5);
    await stocked(alice, "alice's", 5);

    expect(names(await alice.inv.beads.candidates(round11))).toEqual(["alice's"]);
    expect(names(await alice.inv.beads.candidates(round11, { inStockOnly: true }))).toEqual(["alice's"]);
    expect(names(await bob.inv.beads.candidates(round11))).toEqual(["bob's"]);
  });

  it("decision 2: more than 200 candidates are all returned", async () => {
    for (let i = 0; i < 201; i++) await make(alice, `bead ${String(i).padStart(3, "0")}`);

    const all = await alice.inv.beads.candidates(round11);

    expect(all).toHaveLength(201);
    expect(all[200].name).toBe("bead 200");
  });

  it("decision 18: a Bead without a shape counts as round, not as cylinder", async () => {
    await make(alice, "no shape", { shape: null });

    expect(names(await alice.inv.beads.candidates(round11))).toEqual(["no shape"]);
    expect(await alice.inv.beads.candidates({ beadSize: "11/0", beadShape: "cylinder" })).toEqual([]);
  });

  it("decision 18: a Delica code without a size label gives cylinder 11/0, 10/0 or 8/0", async () => {
    const delica = { brand: "Miyuki", sizeLabel: null, shape: null };
    await make(alice, "DB", { ...delica, manufacturerCode: "DB-0010" });
    await make(alice, "DBM", { ...delica, manufacturerCode: "DBM-0010" });
    await make(alice, "DBL", { ...delica, manufacturerCode: "dbl-0010" });
    await make(alice, "no brand", { ...delica, brand: null, manufacturerCode: "DB-0020" });
    const cylinder = async (beadSize: string) => names(await alice.inv.beads.candidates({ beadSize, beadShape: "cylinder" }));

    expect(await cylinder("11/0")).toEqual(["DB", "no brand"]);
    expect(await cylinder("10/0")).toEqual(["DBM"]);
    expect(await cylinder("8/0")).toEqual(["DBL"]);
    expect(await alice.inv.beads.candidates(round11)).toEqual([]);
  });

  it("decision 18: near misses of a Delica code stay what their own fields say", async () => {
    // Another brand's DB- code, a code without the hyphen, and a code that only contains "DB-".
    await make(alice, "Toho DB-", { brand: "TOHO", manufacturerCode: "DB-0010", shape: null });
    await make(alice, "no hyphen", { brand: "Miyuki", manufacturerCode: "DB0010", shape: null });
    await make(alice, "inside", { brand: "Miyuki", manufacturerCode: "XDB-0010", shape: null });

    expect(await alice.inv.beads.candidates({ beadSize: "11/0", beadShape: "cylinder" })).toEqual([]);
    expect(names(await alice.inv.beads.candidates(round11))).toEqual(["Toho DB-", "inside", "no hyphen"]);
  });
});

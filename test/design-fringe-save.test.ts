/**
 * The Fringe length in the save body (spec #137, ticket #148; ADR 0010 "Where is the Fringe length set?"). D1
 * integration through `inventory(db, userId)`: the save takes `fringeRows` beside cols and rows, refuses it for a
 * stitch with no Fringe and when it leaves no body row, resets Progress when it changes, and never touches another
 * user's design. The spec has user stories, not numbered decisions: titles name the story they cover.
 */
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createDb } from "~/server/db/client";
import { user } from "~/server/db/schema";
import { inventory, InventoryError } from "~/server/inventory";

const db = createDb(env.DB);

async function makeUser(prefix: string) {
  const id = `${prefix}-${crypto.randomUUID()}`;
  await db
    .insert(user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  return { id, inv: inventory(db, id) };
}
type U = Awaited<ReturnType<typeof makeUser>>;

async function errorOf(p: Promise<unknown>) {
  return p.then(
    () => {
      throw new Error("expected a rejection");
    },
    (e: unknown) => e,
  );
}

/** A refused save: `invalid`, with the field a caller is told about. */
async function refusedField(p: Promise<unknown>): Promise<string | undefined> {
  const e = await errorOf(p);
  expect(e).toBeInstanceOf(InventoryError);
  expect((e as InventoryError).code).toBe("invalid");
  return (e as InventoryError).field;
}

const create = (u: U, extra: Record<string, unknown> = {}) =>
  u.inv.designs.create({ name: "Earrings", stitch: "brick", bead: "cyl-11", cols: 4, rows: 6, ...extra } as never);

/** A save of the design as it stands, with `extra` over it (a size, a `fringeRows`). The grid is empty at any size. */
async function saveWith(u: U, id: string, extra: Record<string, unknown> = {}) {
  const d = (await u.inv.designs.get(id))!;
  const cols = (extra.cols as number | undefined) ?? d.cols;
  const rows = (extra.rows as number | undefined) ?? d.rows;
  return u.inv.designs.save(id, {
    revision: d.revision,
    cols,
    rows,
    grid: ".".repeat(cols * rows),
    mask: null,
    palette: [],
    ...extra,
  } as never);
}

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

describe("story 36: a save sets the Fringe length of a brick Design", () => {
  it("stores the Fringe length beside cols and rows", async () => {
    const d = await create(alice);

    await saveWith(alice, d.id, { fringeRows: 2 });

    expect((await alice.inv.designs.get(d.id))!).toMatchObject({ cols: 4, rows: 6, fringeRows: 2 });
  });

  it("0 takes the Fringe away", async () => {
    const d = await create(alice);
    await saveWith(alice, d.id, { fringeRows: 3 });

    await saveWith(alice, d.id, { fringeRows: 0 });

    expect((await alice.inv.designs.get(d.id))!.fringeRows).toBe(0);
  });

  it("a save that leaves fringeRows out keeps the stored Fringe", async () => {
    const d = await create(alice);
    await saveWith(alice, d.id, { fringeRows: 2 });

    await saveWith(alice, d.id);

    expect((await alice.inv.designs.get(d.id))!.fringeRows).toBe(2);
  });
});

describe("story 36: the Fringe is refused where it has no place", () => {
  for (const stitch of ["peyote", "loom"] as const) {
    it(`a ${stitch} Design refuses fringeRows above 0, and takes 0`, async () => {
      const d = await create(alice, { stitch });

      expect(await refusedField(saveWith(alice, d.id, { fringeRows: 1 }))).toBe("fringeRows");
      await saveWith(alice, d.id, { fringeRows: 0 });

      expect((await alice.inv.designs.get(d.id))!.fringeRows).toBe(0);
    });
  }

  it("a stringing Design refuses fringeRows above 0", async () => {
    const d = await alice.inv.designs.create({ name: "Strand", stitch: "stringing", bead: "cyl-11", cols: 1, rows: 10 } as never);

    expect(await refusedField(saveWith(alice, d.id, { fringeRows: 1 }))).toBe("fringeRows");
  });

  it("a Fringe that leaves no body row is refused; one row less is taken (near miss)", async () => {
    const d = await create(alice, { rows: 6 });

    expect(await refusedField(saveWith(alice, d.id, { fringeRows: 6 }))).toBe("fringeRows");
    expect(await refusedField(saveWith(alice, d.id, { fringeRows: 7 }))).toBe("fringeRows");
    await saveWith(alice, d.id, { fringeRows: 5 });

    expect((await alice.inv.designs.get(d.id))!.fringeRows).toBe(5);
  });

  it("a save that shrinks the rows under the stored Fringe is refused", async () => {
    const d = await create(alice, { rows: 6 });
    await saveWith(alice, d.id, { fringeRows: 4 });

    expect(await refusedField(saveWith(alice, d.id, { rows: 4 }))).toBe("fringeRows");
    expect((await alice.inv.designs.get(d.id))!.rows).toBe(6);
  });

  it("a negative or fractional Fringe length is refused", async () => {
    const d = await create(alice);

    expect(await refusedField(saveWith(alice, d.id, { fringeRows: -1 }))).toBe("fringeRows");
    expect(await refusedField(saveWith(alice, d.id, { fringeRows: 1.5 }))).toBe("fringeRows");
  });
});

describe("story 43: a change of the Fringe length resets Progress, as a change of cols or rows does", () => {
  async function withProgress(extra: Record<string, unknown> = {}) {
    const d = await create(alice, extra);
    const grid = "0".repeat(d.cols * d.rows);
    await alice.inv.designs.save(d.id, {
      revision: d.revision,
      cols: d.cols,
      rows: d.rows,
      grid,
      mask: null,
      palette: [{ kind: "custom", symbol: "A", hex: "#ff0000", label: "red" }],
    } as never);
    await alice.inv.designs.saveTracker(d.id, { line: 1, bead: 1 });
    expect(await alice.inv.designs.tracker(d.id)).not.toBeNull();
    return d;
  }
  const keepPalette = { palette: [{ kind: "custom", symbol: "A", hex: "#ff0000", label: "red" }] };

  it("a new Fringe length clears the saved Progress", async () => {
    const d = await withProgress();

    await saveWith(alice, d.id, { ...keepPalette, grid: "0".repeat(24), fringeRows: 2 });

    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
  });

  it("the same Fringe length keeps it (near miss)", async () => {
    const d = await withProgress();
    await saveWith(alice, d.id, { ...keepPalette, grid: "0".repeat(24), fringeRows: 2 });
    await alice.inv.designs.saveTracker(d.id, { line: 1, bead: 1 });

    await saveWith(alice, d.id, { ...keepPalette, grid: "0".repeat(24), fringeRows: 2 });

    expect(await alice.inv.designs.tracker(d.id)).not.toBeNull();
  });

  it("a save that leaves fringeRows out keeps it as well", async () => {
    const d = await withProgress();

    await saveWith(alice, d.id, { ...keepPalette, grid: "0".repeat(24) });

    expect(await alice.inv.designs.tracker(d.id)).not.toBeNull();
  });
});

describe("userId scoping: a Fringe save never reaches another user's Design", () => {
  it("user B cannot set the Fringe of user A's Design, and A's Fringe stays", async () => {
    const d = await create(alice);
    await saveWith(alice, d.id, { fringeRows: 1 });

    const e = await errorOf(
      bob.inv.designs.save(d.id, {
        revision: d.revision,
        cols: 4,
        rows: 6,
        grid: ".".repeat(24),
        mask: null,
        palette: [],
        fringeRows: 3,
      } as never),
    );

    expect(e).toMatchObject({ code: "not_found" });
    expect((await alice.inv.designs.get(d.id))!.fringeRows).toBe(1);
  });
});

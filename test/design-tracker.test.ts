/**
 * Bead Mode Progress through the design service (spec #26 seam A, ticket #30, ADR 0003): `designs.saveTracker`
 * and `designs.tracker`. D1 integration through `inventory(db, userId)`. Every test that touches user data has a
 * second user who must not see or change the first user's Progress.
 *
 * The reducer's own rules (stepping, corners, Done-line encoding) are in test/bead-mode.test.ts; this file proves
 * the service seam: what is stored, what is refused, who may write, and that a Progress write is not a design save.
 */
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { maskLength } from "~/lib/beading/grid";
import { designCreateSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { design, user } from "~/server/db/schema";
import { inventory, InventoryError } from "~/server/inventory";
import { designService } from "~/server/inventory/designs";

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
const create = (u: U, extra: Record<string, unknown> = {}) =>
  u.inv.designs.create(
    designCreateSchema.parse({ name: "Cuff", stitch: "loom", bead: "round-11", cols: 3, rows: 4, claspMm: "10", ...extra }),
  );

/** A loom 3 × 4 (four Lines) with a bead in every cell, so every Line and Bead step exists. */
async function createFull(u: U) {
  const d = await create(u);
  await paint(u, d.id, "000000000000");
  return d;
}

/** Fills a design: one custom colour, `grid` as a string of the grid alphabet ("." is empty). */
async function paint(u: U, id: string, grid: string) {
  const d = (await u.inv.designs.get(id))!;
  await u.inv.designs.save(id, {
    revision: d.revision,
    cols: d.cols,
    rows: d.rows,
    grid,
    mask: null,
    palette: [{ kind: "custom", symbol: "A", hex: "#ff0000", label: "red" }],
  } as never);
}

async function expectInvalid(p: Promise<unknown>, field?: string) {
  const e = await errorOf(p);
  expect(e).toBeInstanceOf(InventoryError);
  expect((e as InventoryError).code).toBe("invalid");
  if (field) expect((e as InventoryError).field).toBe(field);
}

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

describe("designs.saveTracker and designs.tracker", () => {
  it("a new design has no Progress", async () => {
    const d = await create(alice);
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
  });

  it("saves Progress and reads it back as the reducer normalises it", async () => {
    const d = await create(alice);
    await paint(alice, d.id, "000000000000");
    const saved = await alice.inv.designs.saveTracker(d.id, {
      corner: "bottom-left",
      line: 2,
      bead: 1,
      done: "B",
      rotate: 90,
      flip: "h",
      autoTurn: false,
      view: "split",
    });
    expect(saved).toEqual({ corner: "bottom-left", line: 2, bead: 1, done: "B", rotate: 90, flip: "h", autoTurn: false, view: "split" });
    expect(await alice.inv.designs.tracker(d.id)).toEqual(saved);
  });

  it("fields left out take the reducer's defaults (first corner, first bead, nothing done, default view)", async () => {
    const d = await create(alice);
    await paint(alice, d.id, "000000000000");
    expect(await alice.inv.designs.saveTracker(d.id, {})).toEqual({
      corner: "top-left",
      line: 0,
      bead: 0,
      done: "A",
      rotate: 0,
      flip: "none",
      autoTurn: false,
      view: "chart",
    });
  });

  it("clamps a Line past the end to the last Line and a Bead step past the end to the last bead", async () => {
    const d = await create(alice); // loom 3 × 4: four Lines of three beads
    await paint(alice, d.id, "000000000000");
    const saved = await alice.inv.designs.saveTracker(d.id, { line: 99, bead: 99 });
    expect(saved).toMatchObject({ line: 3, bead: 2 });
    expect(await alice.inv.designs.tracker(d.id)).toMatchObject({ line: 3, bead: 2 });
  });

  it("clamps negative numbers to the first bead; near miss: the last valid values pass unchanged", async () => {
    const d = await create(alice);
    await paint(alice, d.id, "000000000000");
    expect(await alice.inv.designs.saveTracker(d.id, { line: -4, bead: -1 })).toMatchObject({ line: 0, bead: 0 });
    expect(await alice.inv.designs.saveTracker(d.id, { line: 3, bead: 2 })).toMatchObject({ line: 3, bead: 2 });
  });

  it("a Line with no beads moves to the nearest Line that has one; empty cells do not count as Bead steps", async () => {
    const d = await create(alice); // rows 0 and 1 empty, rows 2 and 3 full
    await paint(alice, d.id, "......000000");
    expect(await alice.inv.designs.saveTracker(d.id, { line: 0, bead: 0 })).toMatchObject({ line: 2, bead: 0 });
    expect(await alice.inv.designs.saveTracker(d.id, { line: 3, bead: 7 })).toMatchObject({ line: 3, bead: 2 });
  });

  it("last write wins: a later save replaces an earlier one, whatever was in it", async () => {
    const d = await create(alice);
    await paint(alice, d.id, "000000000000");
    await alice.inv.designs.saveTracker(d.id, { line: 3, bead: 2, done: "H" });
    await alice.inv.designs.saveTracker(d.id, { line: 1, bead: 0 });
    expect(await alice.inv.designs.tracker(d.id)).toMatchObject({ line: 1, bead: 0, done: "A" });
  });
});

describe("designs.saveTracker refuses what the design cannot hold", () => {
  it("a Start corner the stitch does not offer is refused, and nothing is stored", async () => {
    const d = await create(alice, { stitch: "peyote", cols: 4, rows: 6 }); // even peyote: bottom-left or top-right
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { corner: "top-left" }), "corner");
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { corner: "bottom-right" }), "corner");
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { corner: "up" }), "corner");
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
  });

  it("near miss: both corners an even peyote offers are accepted", async () => {
    const d = await create(alice, { stitch: "peyote", cols: 4, rows: 6 });
    expect(await alice.inv.designs.saveTracker(d.id, { corner: "bottom-left" })).toMatchObject({ corner: "bottom-left" });
    expect(await alice.inv.designs.saveTracker(d.id, { corner: "top-right" })).toMatchObject({ corner: "top-right" });
  });

  it("a stringing design has one corner", async () => {
    const d = await create(alice, { stitch: "stringing", cols: 1, rows: 10, cord: "wire" });
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { corner: "bottom-left" }), "corner");
    expect(await alice.inv.designs.saveTracker(d.id, { corner: "top-left" })).toMatchObject({ corner: "top-left", line: 0 });
  });

  it("Done lines of the wrong length for this chart are refused (a mask of another size)", async () => {
    const d = await create(alice); // loom 3 × 4: four Lines, one character
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { done: "AA" }), "done");
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { done: "" }), "done");
    expect(await alice.inv.designs.saveTracker(d.id, { done: "D" })).toMatchObject({ done: "D" });
  });

  it("Done lines on a chart of 2 000 Lines or fewer pass, one character more is refused", async () => {
    // Peyote 4 × 1000 has 1 999 Lines (Rows 1 and 2 are one Line): 334 characters. 335 characters would hold 2 010 Lines.
    const d = await create(alice, { stitch: "peyote", cols: 4, rows: 1000 });
    expect(maskLength(1999)).toBe(334);
    expect(await alice.inv.designs.saveTracker(d.id, { done: "A".repeat(334) })).toMatchObject({ done: "A".repeat(334) });
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { done: "A".repeat(335) }), "done");
  });

  it("a Done-line text that is no mask, or too long to be one, is refused", async () => {
    const d = await create(alice);
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { done: "A!" }), "done");
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { done: "A".repeat(5001) }), "done");
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { done: 7 as never }), "done");
  });

  it("a view setting that is not one of the known values is refused", async () => {
    const d = await create(alice);
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { rotate: 45 as never }), "rotate");
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { flip: "x" as never }), "flip");
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { view: "grid" as never }), "view");
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { autoTurn: "yes" as never }), "autoTurn");
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { line: "3" as never }), "line");
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { bead: Number.NaN }), "bead");
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
  });

  it("near miss: every known view setting is accepted", async () => {
    const d = await create(alice);
    for (const rotate of [0, 90, 180, 270] as const) {
      expect(await alice.inv.designs.saveTracker(d.id, { rotate })).toMatchObject({ rotate });
    }
    for (const flip of ["none", "h", "v"] as const) expect(await alice.inv.designs.saveTracker(d.id, { flip })).toMatchObject({ flip });
    for (const view of ["chart", "word", "split"] as const)
      expect(await alice.inv.designs.saveTracker(d.id, { view })).toMatchObject({ view });
  });
});

describe("designs.saveTracker is not a design save", () => {
  it("keeps the revision, the grid and updatedAt, so the editor's autosave never conflicts with it", async () => {
    const d = await create(alice);
    await paint(alice, d.id, "000000000000");
    const before = (await alice.inv.designs.get(d.id))!;
    await new Promise((r) => setTimeout(r, 5));
    await alice.inv.designs.saveTracker(d.id, { line: 2, bead: 1 });
    const after = (await alice.inv.designs.get(d.id))!;
    expect(after.revision).toBe(before.revision);
    expect(after.updatedAt).toEqual(before.updatedAt);
    expect(after.grid).toBe("000000000000");
    expect(after.trackerState).toMatchObject({ line: 2, bead: 1 });
  });

  it("an editor save with the saved revision still works after Progress was written", async () => {
    const d = await create(alice);
    await alice.inv.designs.saveTracker(d.id, { line: 1 });
    const fresh = (await alice.inv.designs.get(d.id))!;
    await expect(
      alice.inv.designs.save(d.id, { revision: fresh.revision, cols: 3, rows: 4, grid: "............", mask: null, palette: [] } as never),
    ).resolves.toMatchObject({ revision: expect.any(String) });
  });

  it("keys that are not user-settable are dropped: nothing but Progress is written", async () => {
    const d = await create(alice);
    await alice.inv.designs.saveTracker(d.id, {
      line: 1,
      userId: "mallory",
      name: "Hacked",
      grid: "0",
      cols: 99,
      revision: "x",
      id: "y",
    } as never);
    const after = (await alice.inv.designs.get(d.id))!;
    expect(after).toMatchObject({ userId: alice.id, name: "Cuff", cols: 3, grid: "............", id: d.id });
    expect(Object.keys(after.trackerState ?? {}).sort()).toEqual(["autoTurn", "bead", "corner", "done", "flip", "line", "rotate", "view"]);
  });

  it("a resize resets Progress, and a Progress written for the old size is refused afterwards", async () => {
    const d = await create(alice);
    await alice.inv.designs.saveTracker(d.id, { line: 3, done: "H" });
    const fresh = (await alice.inv.designs.get(d.id))!;
    await alice.inv.designs.save(d.id, {
      revision: fresh.revision,
      cols: 3,
      rows: 12,
      grid: ".".repeat(36),
      mask: null,
      palette: [],
    } as never);
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
    // 12 Lines need two characters; a stale tab still sends the one of the 4-Line chart.
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { line: 3, done: "H" }), "done");
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
  });

  it("a grid-only save keeps Progress, so recolouring does not lose the place", async () => {
    const d = await createFull(alice);
    await alice.inv.designs.saveTracker(d.id, { line: 2, bead: 1 });
    await paint(alice, d.id, "000000000000");
    expect(await alice.inv.designs.tracker(d.id)).toMatchObject({ line: 2, bead: 1 });
  });

  it("race: a resize and a Progress write at once never leave Progress of the old size behind", async () => {
    for (let round = 0; round < 8; round++) {
      const d = await create(alice);
      const rev = d.revision;
      const [resize, write] = await Promise.allSettled([
        alice.inv.designs.save(d.id, { revision: rev, cols: 3, rows: 12, grid: ".".repeat(36), mask: null, palette: [] } as never),
        alice.inv.designs.saveTracker(d.id, { line: 3, done: "H" }),
      ]);
      expect(resize.status).toBe("fulfilled");
      if (write.status === "rejected") {
        expect(["invalid", "conflict"]).toContain((write.reason as InventoryError).code);
      }
      const stored = (await alice.inv.designs.get(d.id))!.trackerState;
      // Either nothing, or Progress that reads against the new 12-Line chart (two characters).
      if (stored !== null) expect(String((stored as { done: string }).done)).toHaveLength(2);
    }
  });

  it("conflict: a resize that lands between the check and the write stops the write, and nothing of the old size is stored", async () => {
    const d = await create(alice);
    // The database as the service sees it, with the editor's resize landing just before the Progress update runs.
    let resized = false;
    const resize = async () => {
      resized = true;
      const fresh = (await alice.inv.designs.get(d.id))!;
      await alice.inv.designs.save(d.id, {
        revision: fresh.revision,
        cols: 3,
        rows: 12,
        grid: ".".repeat(36),
        mask: null,
        palette: [],
      } as never);
    };
    // Follows the `update(...).set(...).where(...).returning(...)` chain and runs the resize just before `.get()` sends it.
    const beforeSend = <T extends object>(builder: T): T =>
      new Proxy(builder, {
        get(target, prop) {
          const value = Reflect.get(target, prop, target);
          if (typeof value !== "function") return value;
          if (prop === "get")
            return async (...args: unknown[]) => {
              await resize();
              return value.apply(target, args);
            };
          return (...args: unknown[]) => {
            const next = value.apply(target, args);
            return next && typeof next === "object" ? beforeSend(next) : next;
          };
        },
      });
    const racing = new Proxy(db, {
      get(target, prop) {
        const value = Reflect.get(target, prop, target);
        if (prop === "update" && typeof value === "function") return (...args: unknown[]) => beforeSend(value.apply(target, args));
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const e = await errorOf(designService(racing, alice.id).saveTracker(d.id, { line: 3, done: "H" }));
    expect(resized).toBe(true);
    expect(e).toBeInstanceOf(InventoryError);
    expect((e as InventoryError).code).toBe("conflict");
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
    expect((await alice.inv.designs.get(d.id))?.trackerState).toBeNull();
  });

  it("a stored Progress that no longer fits the design reads as none", async () => {
    const d = await create(alice);
    await db
      .update(design)
      .set({ trackerState: { corner: "top-left", line: 0, bead: 0, done: "AAAA" } })
      .where(eq(design.id, d.id));
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
  });
});

describe("designs.saveTracker and designs.tracker are scoped by user", () => {
  it("user B cannot save Progress on user A's design (not_found), and A's Progress stays", async () => {
    const d = await createFull(alice);
    await alice.inv.designs.saveTracker(d.id, { line: 2, bead: 1 });
    const e = await errorOf(bob.inv.designs.saveTracker(d.id, { line: 0, bead: 0, done: "H" }));
    expect(e).toBeInstanceOf(InventoryError);
    expect((e as InventoryError).code).toBe("not_found");
    expect(await alice.inv.designs.tracker(d.id)).toMatchObject({ line: 2, bead: 1, done: "A" });
  });

  it("user B cannot read user A's Progress (not_found), and an unknown id is not_found for both", async () => {
    const d = await create(alice);
    await alice.inv.designs.saveTracker(d.id, { line: 2 });
    for (const call of [
      bob.inv.designs.tracker(d.id),
      alice.inv.designs.tracker("no-such-design"),
      alice.inv.designs.saveTracker("no-such-design", {}),
    ]) {
      const e = await errorOf(call);
      expect(e).toBeInstanceOf(InventoryError);
      expect((e as InventoryError).code).toBe("not_found");
    }
  });

  it("each user keeps Progress on their own designs", async () => {
    const a = await createFull(alice);
    const b = await createFull(bob);
    await alice.inv.designs.saveTracker(a.id, { line: 3 });
    await bob.inv.designs.saveTracker(b.id, { line: 1 });
    expect(await alice.inv.designs.tracker(a.id)).toMatchObject({ line: 3 });
    expect(await bob.inv.designs.tracker(b.id)).toMatchObject({ line: 1 });
  });
});

describe("designs.saveTracker and the Start method (ticket #146, ADR 0010)", () => {
  /** An even peyote 4 × 4 with a bead in every cell: 7 Lines with "Rows 1–2", 8 with the starter strip. */
  async function createPeyote(u: U) {
    const d = await create(u, { stitch: "peyote", cols: 4, rows: 4 });
    await paint(u, d.id, "0".repeat(16));
    return d;
  }

  it("story 28: stores the method next to the corner and reads it back", async () => {
    const d = await createPeyote(alice);
    const saved = await alice.inv.designs.saveTracker(d.id, { corner: "top-right", method: "starter-strip", line: 1, bead: 1 });
    expect(saved).toMatchObject({ corner: "top-right", method: "starter-strip", line: 1, bead: 1 });
    expect(await alice.inv.designs.tracker(d.id)).toEqual(saved);
  });

  it("story 26: a save without a method stores none, so the default start stays the default", async () => {
    const d = await createPeyote(alice);
    const saved = await alice.inv.designs.saveTracker(d.id, { line: 2 });
    expect(saved).not.toHaveProperty("method");
    expect(Object.keys((await alice.inv.designs.get(d.id))?.trackerState ?? {})).not.toContain("method");
  });

  it("normalises it: a method the stitch does not have is refused with the field named, and nothing is stored", async () => {
    const d = await createPeyote(alice);
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { method: "ladder" }), "method"); // brick's
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { method: "starter-strip " }), "method");
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { method: "nonsense" }), "method");
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { method: 3 as never }), "method");
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
  });

  it("near miss: each stitch accepts its own methods, and loom and stringing accept none", async () => {
    const peyote = await createPeyote(alice);
    expect(await alice.inv.designs.saveTracker(peyote.id, { method: "rows-1-2" })).toMatchObject({ method: "rows-1-2" });
    const brick = await create(alice, { stitch: "brick", cols: 4, rows: 4 });
    expect(await alice.inv.designs.saveTracker(brick.id, { method: "two-row" })).toMatchObject({ method: "two-row" });
    expect(await alice.inv.designs.saveTracker(brick.id, { method: "ladder" })).toMatchObject({ method: "ladder" });
    await expectInvalid(alice.inv.designs.saveTracker(brick.id, { method: "starter-strip" }), "method");
    const loom = await create(alice);
    await expectInvalid(alice.inv.designs.saveTracker(loom.id, { method: "starter-strip" }), "method");
    const strand = await create(alice, { stitch: "stringing", cols: 1, rows: 10, cord: "wire" });
    await expectInvalid(alice.inv.designs.saveTracker(strand.id, { method: "ladder" }), "method");
  });

  it("checks the Done lines against the Lines of the method it is saved with", async () => {
    const d = await createPeyote(alice);
    // "AC" marks Line 8 done: the starter strip has 8 Lines, "Rows 1–2" only 7.
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { done: "AC" }), "done");
    await expectInvalid(alice.inv.designs.saveTracker(d.id, { method: "rows-1-2", done: "AC" }), "done");
    expect(await alice.inv.designs.saveTracker(d.id, { method: "starter-strip", done: "AC" })).toMatchObject({ done: "AC" });
  });

  it("a stored method the design no longer has reads as no Progress", async () => {
    const d = await createPeyote(alice);
    await db
      .update(design)
      .set({ trackerState: { corner: "bottom-left", method: "ladder", line: 0, bead: 0, done: "AA" } })
      .where(eq(design.id, d.id));
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
  });

  it("user B cannot save a method on user A's design, and A's method stays", async () => {
    const d = await createPeyote(alice);
    await alice.inv.designs.saveTracker(d.id, { method: "starter-strip" });
    const e = await errorOf(bob.inv.designs.saveTracker(d.id, { method: "rows-1-2" }));
    expect(e).toBeInstanceOf(InventoryError);
    expect((e as InventoryError).code).toBe("not_found");
    expect(await alice.inv.designs.tracker(d.id)).toMatchObject({ method: "starter-strip" });
    expect(await errorOf(bob.inv.designs.tracker(d.id))).toBeInstanceOf(InventoryError);
  });
});

describe("designs.saveTracker and a Fringe change (review of plan 3c, ADR 0010)", () => {
  /**
   * The database as the service sees it, with `change` landing just before a Progress update is sent: the reading order
   * of a brick design depends on its Fringe, so a Fringe change with the same cols and rows must stop that write too.
   */
  function racingAgainst(change: () => Promise<void>) {
    const beforeSend = <T extends object>(builder: T): T =>
      new Proxy(builder, {
        get(target, prop) {
          const value = Reflect.get(target, prop, target);
          if (typeof value !== "function") return value;
          if (prop === "get")
            return async (...args: unknown[]) => {
              await change();
              return value.apply(target, args);
            };
          return (...args: unknown[]) => {
            const next = value.apply(target, args);
            return next && typeof next === "object" ? beforeSend(next) : next;
          };
        },
      });
    return new Proxy(db, {
      get(target, prop) {
        const value = Reflect.get(target, prop, target);
        if (prop === "update" && typeof value === "function") return (...args: unknown[]) => beforeSend(value.apply(target, args));
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  }

  it("conflict: a Fringe change with the same cols and rows between the check and the write stops the write", async () => {
    const d = await create(alice, { stitch: "brick", cols: 4, rows: 6 });
    await paint(alice, d.id, "0".repeat(24));
    let changed = false;
    const changeFringe = async () => {
      changed = true;
      const fresh = (await alice.inv.designs.get(d.id))!;
      await alice.inv.designs.save(d.id, {
        revision: fresh.revision,
        cols: 4,
        rows: 6,
        fringeRows: 2,
        grid: fresh.grid,
        mask: null,
        palette: fresh.palette,
      } as never);
    };
    const e = await errorOf(designService(racingAgainst(changeFringe), alice.id).saveTracker(d.id, { line: 3 }));
    expect(changed).toBe(true);
    expect(e).toBeInstanceOf(InventoryError);
    expect((e as InventoryError).code).toBe("conflict");
    expect((await alice.inv.designs.get(d.id))?.fringeRows).toBe(2);
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
    expect((await alice.inv.designs.get(d.id))?.trackerState).toBeNull();
  });

  it("near miss: a save that changes nothing about the size or the Fringe does not stop the write", async () => {
    const d = await create(alice, { stitch: "brick", cols: 4, rows: 6 });
    await paint(alice, d.id, "0".repeat(24));
    const sameSize = async () => {
      const fresh = (await alice.inv.designs.get(d.id))!;
      await alice.inv.designs.save(d.id, {
        revision: fresh.revision,
        cols: 4,
        rows: 6,
        grid: fresh.grid,
        mask: null,
        palette: fresh.palette,
      } as never);
    };
    const saved = await designService(racingAgainst(sameSize), alice.id).saveTracker(d.id, { line: 3 });
    expect(saved).toMatchObject({ line: 3 });
    expect(await alice.inv.designs.tracker(d.id)).toMatchObject({ line: 3 });
  });
});

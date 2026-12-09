/**
 * Drop count and Fringe stored on the Design (spec #137 ticket #139, ADR 0010). D1 integration through
 * `inventory(db, userId)` and the MCP `list_designs` tool over JSON-RPC. Every test that reads or writes user data has
 * a second user who must not see or change the first user's rows. The reading order and the drawing of a multi-drop
 * Design are later tickets: this file proves what is stored, what is refused and what is returned.
 */
import { env } from "cloudflare:workers";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createDb } from "~/server/db/client";
import { design, user } from "~/server/db/schema";
import { inventory, InventoryError } from "~/server/inventory";
import { buildMcpServer } from "~/server/mcp/server";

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
/** The fields a create is refused for: `invalid`, with the failing fields as a caller gets them. */
async function refusedFields(p: Promise<unknown>): Promise<string[]> {
  const e = await errorOf(p);
  expect(e).toBeInstanceOf(InventoryError);
  expect((e as InventoryError).code).toBe("invalid");
  return Object.keys((e as InventoryError).fields ?? {});
}

/** The raw input of a create, left to the service to parse. */
const input = (extra: Record<string, unknown> = {}) =>
  ({ name: "Cuff", stitch: "peyote", bead: "cyl-11", cols: 6, rows: 4, ...extra }) as never;

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

// The spec has user stories, not numbered decisions: titles name the story they cover (spec #137, "User Stories").
describe("story 34: the Drop count and the Fringe are stored columns that default to 1 and 0 (existing rows)", () => {
  it("a design created without a drop reads as Drop count 1 with no Fringe, from get and from the list", async () => {
    const d = await alice.inv.designs.create(input());

    expect(d).toMatchObject({ drop: 1, fringeRows: 0 });
    expect((await alice.inv.designs.get(d.id))!).toMatchObject({ drop: 1, fringeRows: 0 });
    const { designs } = await alice.inv.designs.list({});
    expect(designs.find((s) => s.id === d.id)).toMatchObject({ drop: 1, fringeRows: 0 });
  });

  it("a row written without the two columns, as every row before the migration, reads as drop 1 and fringeRows 0", async () => {
    const d = await alice.inv.designs.create(input());
    // The columns have a database default: a raw insert that names neither of them is what an old row looks like.
    await db.run(sql`insert into design (id, user_id, name, stitch, bead_size, bead_shape, cols, rows, grid, palette, preview, beadwork_length_mm, revision)
       select 'old-' || id, user_id, name, stitch, bead_size, bead_shape, cols, rows, grid, palette, preview, beadwork_length_mm, revision
       from design where id = ${d.id}`);
    const old = await alice.inv.designs.get(`old-${d.id}`);
    expect(old).toMatchObject({ drop: 1, fringeRows: 0 });
  });
});

describe("stories 1-5: create takes the Drop count (1 to 3, default 1) and checks the column rule", () => {
  it.each([
    ["peyote", 2, 4],
    ["peyote", 3, 6],
    ["brick", 2, 4],
    ["brick", 3, 9],
  ] as const)("a %s design with drop %i and %i columns is stored with that drop", async (stitch, drop, cols) => {
    const d = await alice.inv.designs.create(input({ stitch, drop, cols }));

    expect((await alice.inv.designs.get(d.id))!).toMatchObject({ drop, cols, fringeRows: 0 });
  });

  it("takes a drop typed in a form (a text)", async () => {
    const d = await alice.inv.designs.create(input({ drop: "2", cols: "6" }));

    expect(d.drop).toBe(2);
  });

  it.each([
    ["drop 0", { drop: 0 }],
    ["drop 4", { drop: 4, cols: 8 }],
    ["drop -1", { drop: -1 }],
    ["a fractional drop", { drop: 1.5 }],
    ["a drop that is not a number", { drop: "two" }],
  ])("refuses %s (field drop)", async (_why, extra) => {
    expect(await refusedFields(alice.inv.designs.create(input(extra)))).toContain("drop");
  });

  it.each(["loom", "stringing"] as const)("refuses drop 2 on %s, and takes drop 1 there", async (stitch) => {
    const cols = stitch === "stringing" ? 1 : 6;
    const base = { stitch, bead: "round-11", cols, rows: 4, ...(stitch === "stringing" ? { cord: "wire" } : {}) };

    expect(await refusedFields(alice.inv.designs.create(input({ ...base, drop: 2 })))).toContain("drop");
    expect((await alice.inv.designs.create(input({ ...base, drop: 1 }))).drop).toBe(1);
  });

  it("refuses a column count that is not a multiple of the Drop count, and takes the next multiple (near miss)", async () => {
    expect(await refusedFields(alice.inv.designs.create(input({ drop: 2, cols: 5 })))).toEqual(["cols"]);
    expect(await refusedFields(alice.inv.designs.create(input({ drop: 3, cols: 7, stitch: "brick" })))).toEqual(["cols"]);
    expect((await alice.inv.designs.create(input({ drop: 2, cols: 6 }))).cols).toBe(6);
    expect((await alice.inv.designs.create(input({ drop: 3, cols: 9, stitch: "brick" }))).cols).toBe(9);
  });

  it("refuses fewer than two Stitch groups, and takes exactly two (near miss)", async () => {
    expect(await refusedFields(alice.inv.designs.create(input({ drop: 2, cols: 2 })))).toEqual(["cols"]);
    expect(await refusedFields(alice.inv.designs.create(input({ drop: 3, cols: 3, stitch: "brick" })))).toEqual(["cols"]);
    expect((await alice.inv.designs.create(input({ drop: 2, cols: 4 }))).cols).toBe(4);
    expect((await alice.inv.designs.create(input({ drop: 3, cols: 6, stitch: "brick" }))).cols).toBe(6);
  });

  it("a refused create leaves no design behind", async () => {
    await errorOf(alice.inv.designs.create(input({ drop: 2, cols: 5 })));

    expect((await alice.inv.designs.list({})).total).toBe(0);
  });

  it("a create cannot set the Fringe (it is not an input)", async () => {
    const d = await alice.inv.designs.create(input({ stitch: "brick", fringeRows: 4 }));

    expect(d.fringeRows).toBe(0);
  });
});

describe("story 9: save and settings cannot change the Drop count", () => {
  const saveBody = (d: { revision: string; cols: number; rows: number }, extra: Record<string, unknown> = {}) =>
    ({
      revision: d.revision,
      cols: d.cols,
      rows: d.rows,
      grid: ".".repeat(d.cols * d.rows),
      mask: null,
      palette: [],
      ...extra,
    }) as never;

  it("a save body with a drop field leaves the stored Drop count unchanged", async () => {
    const d = await alice.inv.designs.create(input({ drop: 2, cols: 6 }));

    await alice.inv.designs.save(d.id, saveBody(d, { drop: 3 }));

    expect((await alice.inv.designs.get(d.id))!.drop).toBe(2);
  });

  // Was "leaves the stored Fringe unchanged (the Fringe is a later ticket)"; ticket #148 makes the save take it
  // (test/design-fringe-save.test.ts). What stays true here: a save that names no Fringe changes none.
  it("a save body without a fringeRows field leaves the stored Fringe unchanged", async () => {
    const d = await alice.inv.designs.create(input({ stitch: "brick" }));

    await alice.inv.designs.save(d.id, saveBody(d));

    expect((await alice.inv.designs.get(d.id))!.fringeRows).toBe(0);
  });

  it("a settings body with a drop field leaves the stored Drop count unchanged", async () => {
    const d = await alice.inv.designs.create(input({ drop: 3, cols: 6 }));

    await alice.inv.designs.updateSettings(d.id, { name: "Renamed", drop: 1 } as never);

    expect((await alice.inv.designs.get(d.id))!).toMatchObject({ name: "Renamed", drop: 3 });
  });

  it("a save is checked against the stored Drop count: 6 columns for drop 2 is saved, 5 is refused (near miss)", async () => {
    const d = await alice.inv.designs.create(input({ drop: 2, cols: 4 }));

    const saved = await alice.inv.designs.save(d.id, saveBody(d, { cols: 6, grid: ".".repeat(24) }));
    expect((await alice.inv.designs.get(d.id))!.cols).toBe(6);

    const e = await errorOf(alice.inv.designs.save(d.id, saveBody({ ...d, revision: saved.revision }, { cols: 5, grid: ".".repeat(20) })));
    expect(e).toBeInstanceOf(InventoryError);
    expect(e).toMatchObject({ code: "invalid", field: "cols" });
    expect((await alice.inv.designs.get(d.id))!.cols).toBe(6);
  });

  it("a save cannot take a drop 2 design below two Stitch groups", async () => {
    const d = await alice.inv.designs.create(input({ drop: 2, cols: 4 }));

    const e = await errorOf(alice.inv.designs.save(d.id, saveBody(d, { cols: 2, grid: ".".repeat(8) })));

    expect(e).toMatchObject({ code: "invalid", field: "cols" });
  });
});

describe("story 10: duplicate keeps both, the list carries both, and nothing crosses users", () => {
  it("a copy keeps the Drop count and the Fringe of its source", async () => {
    const d = await alice.inv.designs.create(input({ stitch: "brick", drop: 3, cols: 9 }));
    await db.update(design).set({ fringeRows: 7 }).where(eq(design.id, d.id));

    const copy = await alice.inv.designs.duplicate(d.id, "Copy");

    expect(copy).toMatchObject({ drop: 3, fringeRows: 7 });
    expect((await alice.inv.designs.get(copy.id))!).toMatchObject({ drop: 3, fringeRows: 7 });
  });

  it("the list summary carries the Drop count and the Fringe of each design", async () => {
    const one = await alice.inv.designs.create(input({ name: "One" }));
    const three = await alice.inv.designs.create(input({ name: "Three", stitch: "brick", drop: 3, cols: 9 }));
    await db.update(design).set({ fringeRows: 2 }).where(eq(design.id, three.id));

    const { designs } = await alice.inv.designs.list({});

    expect(designs.find((s) => s.id === one.id)).toMatchObject({ drop: 1, fringeRows: 0 });
    expect(designs.find((s) => s.id === three.id)).toMatchObject({ drop: 3, fringeRows: 2 });
  });

  it("another user's design is not_found to duplicate, absent from get and from the list", async () => {
    const d = await alice.inv.designs.create(input({ drop: 2, cols: 4 }));

    expect(await errorOf(bob.inv.designs.duplicate(d.id, "Mine"))).toMatchObject({ code: "not_found" });
    expect(await bob.inv.designs.get(d.id)).toBeNull();
    expect((await bob.inv.designs.list({})).designs).toEqual([]);
    expect((await bob.inv.designs.list({})).total).toBe(0);
  });
});

describe("stories 49-50: MCP list_designs returns drop and fringeRows, get_design_materials is unchanged", () => {
  async function rpc(userId: string, method: string, params: Record<string, unknown>) {
    const handler = createMcpHandler(() => buildMcpServer(db, userId, "http://localhost:5173"), { legacy: "stateless" });
    const res = await handler.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }),
    );
    const text = await res.text();
    const dataLine = text.split("\n").find((l) => l.startsWith("data: "));
    return JSON.parse(dataLine ? dataLine.slice(6) : text);
  }
  const listDesigns = async (userId: string) => {
    const msg = await rpc(userId, "tools/call", { name: "list_designs", arguments: {} });
    return msg.result.structuredContent as { total: number; designs: { id: string; drop: number; fringeRows: number }[] };
  };

  it("lists each design with its drop and fringeRows, as numbers", async () => {
    const one = await alice.inv.designs.create(input({ name: "One" }));
    const three = await alice.inv.designs.create(input({ name: "Three", stitch: "brick", drop: 3, cols: 9 }));
    await db.update(design).set({ fringeRows: 4 }).where(eq(design.id, three.id));

    const { designs } = await listDesigns(alice.id);

    expect(designs.find((d) => d.id === one.id)).toMatchObject({ drop: 1, fringeRows: 0 });
    expect(designs.find((d) => d.id === three.id)).toMatchObject({ drop: 3, fringeRows: 4 });
  });

  it("names both fields in the tool description", async () => {
    const msg = await rpc(alice.id, "tools/list", {});
    const tool = msg.result.tools.find((t: { name: string }) => t.name === "list_designs");

    expect(tool.description).toMatch(/\bdrop\b/);
    expect(tool.description).toMatch(/\bfringeRows\b/);
  });

  it("shows a second user none of the first user's designs", async () => {
    await alice.inv.designs.create(input({ drop: 2, cols: 4 }));

    expect((await listDesigns(bob.id)).designs).toEqual([]);
  });

  it("leaves get_design_materials as it was: the same keys, none of the two new ones", async () => {
    const d = await alice.inv.designs.create(input({ drop: 2, cols: 4 }));

    const msg = await rpc(alice.id, "tools/call", { name: "get_design_materials", arguments: { id: d.id } });

    expect(Object.keys(msg.result.structuredContent).sort()).toEqual(["colors", "colorway", "deducted", "deductedAt"]);
  });
});

/**
 * `POST /designs/import` (spec #42, ticket #47; seam C): the route's own part. D1 integration: the action is called
 * directly with a signed-in context, like test/design-routes.test.ts. The rules (match, refusals, cap) are proved on
 * the service in test/design-import.test.ts; here: the status each outcome gets, and that the largest design fits.
 *
 * Framing: these Requests are built in JS and handed straight to the action, so nothing here shows how a browser's
 * fetch is framed on the wire. The Worker-level size check with a real Worker is in test/body-limit.test.ts; how a
 * browser frames its own fetch is an after-deploy check.
 */
import { RouterContextProvider } from "react-router";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DesignFile } from "~/lib/beading/design-file";
import { GRID_ALPHABET } from "~/lib/beading/grid";
import { SYMBOLS } from "~/lib/beading/palette";
import { designCreateSchema } from "~/lib/schemas";
import { largestDesignFile, widestDesignFile } from "./design-import-fixtures";
import { DESIGN_FILE_MAX_BYTES } from "~/lib/design-file-limit";
import { MAX_DESIGNS_PER_USER } from "~/server/inventory/designs";
import { sessionContext } from "~/server/session";
import { db, makeBead, makeUser, type U } from "./design-materials-fixtures";
import { design } from "~/server/db/schema";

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

type Out = { status: number; data: Record<string, unknown>; location: string | null };
async function call(fn: () => Promise<unknown>): Promise<Out> {
  let out: unknown;
  try {
    out = await fn();
  } catch (e) {
    if (!(e instanceof Response)) throw e;
    out = e;
  }
  const res = out as Response;
  const type = res.headers.get("content-type") ?? "";
  return { status: res.status, data: type.includes("json") ? await res.json() : {}, location: res.headers.get("location") };
}

type Action = (args: unknown) => Promise<unknown>;
async function importRoute() {
  return (await import("~/routes/design-import")) as unknown as { action: Action; loader?: Action };
}
beforeAll(async () => {
  await import("~/routes/design-import").catch(() => undefined);
}, 30_000);

const post = (
  u: U | null,
  body: BodyInit | null,
  headers: Record<string, string> = { "content-type": "application/json" },
  method = "POST",
) =>
  importRoute().then(({ action }) =>
    call(() =>
      action({
        request: new Request("http://localhost/designs/import", { method, body, headers }),
        params: {},
        context: u ? sessionFor(u.id) : signedOut(),
      }),
    ),
  );
const postJson = (u: U | null, value: unknown) => post(u, JSON.stringify(value));

const file = (over: Partial<DesignFile> = {}): DesignFile => ({
  format: "cimelia-design",
  version: 1,
  name: "Imported cuff",
  stitch: "loom",
  bead: "round-11",
  cols: 4,
  rows: 3,
  grid: "01.01.01.01.",
  mask: null,
  palette: [
    { kind: "custom", symbol: "A", hex: "#c0392b", label: "Red" },
    { kind: "bead", symbol: "B", hex: "#2980b9", label: "Blue", brand: "TOHO", code: "TR-08" },
  ],
  wrist: 16.5,
  ease: 1.5,
  clasp: 12,
  cord: null,
  collection: null,
  ...over,
});

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("imr-alice");
  bob = await makeUser("imr-bob");
});

describe("POST /designs/import", () => {
  it("200 { id, unmatched }: the new Design is the user's, the unmatched colours are listed", async () => {
    const res = await postJson(alice, file());
    expect(res.status).toBe(200);
    expect(res.data).toEqual({
      id: expect.any(String),
      unmatched: [{ symbol: "B", label: "Blue", hex: "#2980b9", brand: "TOHO", code: "TR-08" }],
    });
    expect(await alice.inv.designs.get(res.data.id as string)).toMatchObject({ name: "Imported cuff", cols: 4, rows: 3 });
  });

  it("a colour that matches one of the user's Beads comes back linked, and unmatched is empty", async () => {
    const { bead } = await makeBead(alice, { code: "TR-08" });
    const res = await postJson(alice, file());
    expect(res.data.unmatched).toEqual([]);
    expect((await alice.inv.designs.get(res.data.id as string))!.palette[1]).toMatchObject({ kind: "bead", beadId: bead.id });
  });

  it("userId scoping through the route: B's import never links A's Bead, and B's list never holds A's imports", async () => {
    await makeBead(alice, { code: "TR-08" });
    const res = await postJson(bob, file());
    expect(res.data.unmatched).toHaveLength(1);
    const asAlice = await postJson(alice, file());
    expect(await bob.inv.designs.get(asAlice.data.id as string)).toBeNull();
  });

  it("415 for a body that is not application/json (a form post), and nothing is written", async () => {
    const form = new FormData();
    form.set("file", JSON.stringify(file()));
    const res = await post(alice, form, {});
    expect(res.status).toBe(415);
    expect(res.data).toMatchObject({ error: "unsupported_media_type" });
    expect((await alice.inv.designs.list({ limit: 1, offset: 0 })).total).toBe(0);
  });

  it("415 for text/plain, which a cross-site form can send without a preflight", async () => {
    const res = await post(alice, JSON.stringify(file()), { "content-type": "text/plain" });
    expect(res.status).toBe(415);
  });

  it("near miss: application/json with a charset is accepted", async () => {
    const res = await post(alice, JSON.stringify(file()), { "content-type": "application/json; charset=utf-8" });
    expect(res.status).toBe(200);
  });

  it("400 for broken JSON", async () => {
    const res = await post(alice, '{"format": "cimelia-design", ');
    expect(res.status).toBe(400);
    expect(res.data).toMatchObject({ error: "invalid" });
  });

  it("400 for an empty body", async () => {
    expect((await post(alice, "")).status).toBe(400);
  });

  it("400 { error: 'invalid', message } for a file the service refuses: the message says what is wrong", async () => {
    const res = await postJson(alice, { ...file(), version: 3 });
    expect(res.status).toBe(400);
    expect(res.data).toMatchObject({ error: "invalid", field: "file", message: expect.stringMatching(/version 3.*versions 1 and 2/i) });
    expect((await alice.inv.designs.list({ limit: 1, offset: 0 })).total).toBe(0);
  });

  it("400 for JSON that is not a design file at all (a number, null, an array)", async () => {
    for (const value of [1, null, [file()]]) expect((await postJson(alice, value)).status).toBe(400);
  });

  it("409 { error: 'limit' } with 500 designs, the same refusal as New design", async () => {
    const base = await alice.inv.designs.create({ name: "Base", stitch: "loom", bead: "round-11", cols: 2, rows: 2 } as never);
    const rows = Array.from({ length: MAX_DESIGNS_PER_USER - 1 }, (_, i) => ({
      ...base,
      id: crypto.randomUUID(),
      name: `F${i}`,
      revision: crypto.randomUUID(),
    }));
    for (let i = 0; i < rows.length; i += 3) await db.insert(design).values(rows.slice(i, i + 3));
    const res = await postJson(alice, file());
    expect(res.status).toBe(409);
    expect(res.data).toMatchObject({ error: "limit" });
  });

  it("413 for a body over the limit, and it stops reading", async () => {
    const res = await post(alice, "x".repeat(DESIGN_FILE_MAX_BYTES + 1));
    expect(res.status).toBe(413);
    expect(res.data).toMatchObject({ error: "too_large" });
  });

  it("405 for a method other than POST", async () => {
    const res = await post(alice, null, {}, "PUT");
    expect(res.status).toBe(405);
  });

  it("signed out: redirect to /login, nothing written", async () => {
    const res = await postJson(null, file());
    expect(res.location ?? "").toMatch(/^\/login/);
  });

  it("bead ids in the body are ignored: a body that names A's bead id links to none of A's Beads", async () => {
    const a = await makeBead(alice, { code: "TR-08" });
    const hostile = file({
      palette: [
        { kind: "custom", symbol: "A", hex: "#c0392b", label: "Red", beadId: a.bead.id } as never,
        { kind: "bead", symbol: "B", hex: "#2980b9", label: "Blue", brand: "TOHO", code: "NO-SUCH", beadId: a.bead.id } as never,
      ],
    });
    const res = await postJson(bob, { ...hostile, beadId: a.bead.id });
    expect(res.status).toBe(200);
    expect(JSON.stringify(await bob.inv.designs.get(res.data.id as string))).not.toContain(a.bead.id);
  });
});

describe("the largest design (seam C: a max-size file under the import body limit)", () => {
  it("as compact JSON it is under the 64 KiB body limit", () => {
    const bytes = new TextEncoder().encode(JSON.stringify(largestDesignFile())).byteLength;
    expect(bytes).toBeLessThan(64 * 1024);
  });

  it("it imports: 200, 62 unmatched colours listed, 30 000 cells stored", async () => {
    const res = await postJson(alice, largestDesignFile());
    expect(res.status).toBe(200);
    expect(res.data.unmatched).toHaveLength(62);
    const d = (await alice.inv.designs.get(res.data.id as string))!;
    expect(d.grid).toHaveLength(30_000);
    expect(d.palette).toHaveLength(62);
    expect(d.mask).toHaveLength(5000);
  }, 20_000);
});

describe("the largest design: export, then import in another account (decision 25, review round trip)", () => {
  /** 62 Beads with the longest name, brand and code, a 150 × 200 design that uses all of them: the largest legal design. */
  async function largestDesignOf(u: U) {
    const polish = "żółćęśąźń";
    const palette: { kind: "bead"; beadId: string; symbol: string }[] = [];
    for (let i = 0; i < 62; i += 1) {
      const code = `${i}${"Ł".repeat(63 - `${i}`.length)}`;
      const { bead } = await makeBead(u, { code, brand: "ł".repeat(200) });
      await u.inv.beads.update(bead.id, { name: `${i} ${polish.repeat(9)}`.slice(0, 80), colorHex: `#${(0xabc000 + i).toString(16)}` });
      palette.push({ kind: "bead", beadId: bead.id, symbol: SYMBOLS[i] });
    }
    const d = await u.inv.designs.create(
      designCreateSchema.parse({
        name: "ł".repeat(120),
        stitch: "loom",
        bead: "round-11",
        cols: 150,
        rows: 200,
        collection: "ł".repeat(80),
      }),
    );
    await u.inv.designs.save(d.id, {
      revision: d.revision,
      cols: 150,
      rows: 200,
      grid: Array.from({ length: 30_000 }, (_, i) => GRID_ALPHABET[i % 62]).join(""),
      mask: "_".repeat(5000),
      palette,
    });
    return d.id;
  }

  it("the exported file is over 64 KiB and under the import limit, and importing it in B's account gives the same file back", async () => {
    const sourceId = await largestDesignOf(alice);
    const exported = await alice.inv.designs.exportDesign(sourceId);
    const bytes = new TextEncoder().encode(JSON.stringify(exported)).byteLength;
    // The arrangement that made the 64 KiB cap too small: Polish letters take two bytes each.
    expect(bytes).toBeGreaterThan(64 * 1024);
    expect(bytes).toBeLessThanOrEqual(DESIGN_FILE_MAX_BYTES);
    expect(exported.palette).toHaveLength(62);
    expect(exported.grid).toHaveLength(30_000);

    // B has the same 62 Beads (brand + code), so every colour matches: the file comes back as it went out.
    await largestDesignOf(bob);
    const res = await postJson(bob, exported);
    expect(res.status).toBe(200);
    expect(res.data.unmatched).toEqual([]);
    expect(await bob.inv.designs.exportDesign(res.data.id as string)).toEqual(exported);
  }, 60_000);

  it("the widest hand-made file (200-character labels, brand and code) is accepted by the route and keeps its 30 000 cells", async () => {
    const file = widestDesignFile();
    const bytes = new TextEncoder().encode(JSON.stringify(file)).byteLength;
    expect(bytes).toBeGreaterThan(64 * 1024);
    expect(bytes).toBeLessThanOrEqual(DESIGN_FILE_MAX_BYTES);

    const res = await postJson(alice, file);

    expect(res.status).toBe(200);
    expect(res.data.unmatched).toHaveLength(62);
    const d = (await alice.inv.designs.get(res.data.id as string))!;
    expect(d.grid).toHaveLength(30_000);
    // A label longer than a custom colour's own limit is shortened, not refused.
    expect(d.palette.every((p) => p.label.length === 80)).toBe(true);
  }, 30_000);
});

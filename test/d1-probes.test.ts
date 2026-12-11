/**
 * Runtime probes for the Phase 2a designer (plan docs/plans/bead-designer-phase-2-designer.md,
 * §7 "Runtime behaviour the design relies on", step 2a.0a). Each test states one claim and asserts
 * the behaviour actually observed, so the file documents what D1 and Better Auth do here.
 *
 * WHAT THESE PROBES SHOW: behaviour of local D1 (Miniflare, SQLite inside workerd) and of the app's
 * Better Auth config inside workerd. They do NOT show production D1 limits or timing. Anything that
 * holds only locally is marked "LOCAL ONLY" and needs the after-deploy check named next to it.
 *
 * The probe tables (probe_design, probe_bead) are created here, not by a migration. They mirror the
 * columns the §3.9 save and the §3.10 bead delete touch, with the same SQL shapes.
 */
import { env } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { and, eq, getTableColumns, sql } from "drizzle-orm";
import { sqliteTable, text } from "drizzle-orm/sqlite-core";
import { beforeAll, describe, expect, it } from "vitest";
import { buildAuthOptions } from "~/server/auth-options";
import { getAuth } from "~/server/auth";
import { createDb } from "~/server/db/client";
import * as schema from "~/server/db/schema";
import { designService } from "~/server/inventory/designs";

const D1 = env.DB;
const db = createDb(D1);

/** Drizzle view of the probe table, so the §3.9 Drizzle form (update().where(sql`...`).returning()) is probed too. */
const probeDesign = sqliteTable("probe_design", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  palette: text("palette").notNull(),
  grid: text("grid").notNull(),
  revision: text("revision").notNull(),
});

beforeAll(async () => {
  await D1.batch([
    D1.prepare("CREATE TABLE IF NOT EXISTS probe_bead (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, image_key TEXT)"),
    D1.prepare(
      "CREATE TABLE IF NOT EXISTS probe_design (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, palette TEXT NOT NULL, grid TEXT NOT NULL, revision TEXT NOT NULL)",
    ),
  ]);
});

const uid = (p: string) => `${p}-${crypto.randomUUID()}`;
const beadEntry = (beadId: string, symbol: string) => ({ kind: "bead", beadId, symbol, hex: "#112233", code: null, label: "x" });
const customEntry = (symbol: string) => ({ kind: "custom", symbol, hex: "#ff0000", label: "red" });

async function addBead(userId: string, id = uid("bead")) {
  await D1.prepare("INSERT INTO probe_bead (id, user_id, image_key) VALUES (?, ?, ?)").bind(id, userId, `img/${id}`).run();
  return id;
}
async function addDesign(userId: string, palette: unknown[] = [], grid = "..") {
  const id = uid("design");
  const revision = crypto.randomUUID();
  await D1.prepare("INSERT INTO probe_design (id, user_id, palette, grid, revision) VALUES (?, ?, ?, ?, ?)")
    .bind(id, userId, JSON.stringify(palette), grid, revision)
    .run();
  return { id, revision };
}

/** The §3.9 save statement, raw. Bound params: grid, next, id, uid, base, palette, uid. */
const SAVE_SQL = `
  UPDATE probe_design SET grid = ?1, palette = ?6, revision = ?2
  WHERE id = ?3 AND user_id = ?4 AND revision = ?5
    AND NOT EXISTS (
      SELECT 1 FROM json_each(?6) p
      WHERE json_extract(p.value, '$.kind') = 'bead'
        AND NOT EXISTS (SELECT 1 FROM probe_bead b WHERE b.user_id = ?4 AND b.id = json_extract(p.value, '$.beadId'))
    )
  RETURNING revision`;

function save(d: { id: string; userId: string; base: string; palette: unknown[]; grid?: string }) {
  const next = crypto.randomUUID();
  return D1.prepare(SAVE_SQL)
    .bind(d.grid ?? "AA", next, d.id, d.userId, d.base, JSON.stringify(d.palette))
    .all<{ revision: string }>();
}

/** The §3.10 bead delete statement, raw. */
const DELETE_BEAD_SQL = `
  DELETE FROM probe_bead
  WHERE id = ?1 AND user_id = ?2
    AND NOT EXISTS (
      SELECT 1 FROM probe_design d, json_each(d.palette) p
      WHERE d.user_id = ?2 AND json_extract(p.value, '$.beadId') = probe_bead.id
    )
  RETURNING image_key`;

function deleteBead(id: string, userId: string) {
  return D1.prepare(DELETE_BEAD_SQL).bind(id, userId).all<{ image_key: string }>();
}

// ---------------------------------------------------------------------------------------------
describe("R1: D1 supports json_each / json_extract on bound parameters and on columns", () => {
  it("R1: json_each over a bound JSON parameter, with json_extract on $.kind and $.beadId, filters rows", async () => {
    const palette = [beadEntry("b1", "A"), customEntry("B"), beadEntry("b10", "C"), { kind: "beads", beadId: "b2", symbol: "D" }];
    const { results } = await D1.prepare(
      "SELECT json_extract(p.value, '$.beadId') AS bead_id FROM json_each(?) p WHERE json_extract(p.value, '$.kind') = 'bead' ORDER BY p.key",
    )
      .bind(JSON.stringify(palette))
      .all<{ bead_id: string }>();
    // Near misses: kind "beads" is not "bead"; the custom entry has no beadId.
    expect(results.map((r) => r.bead_id)).toEqual(["b1", "b10"]);
  });

  it("R1: the §3.9 conditional UPDATE writes when every bead entry is one of the user's own beads", async () => {
    const userId = uid("r1-owner");
    const [b1, b2] = [await addBead(userId), await addBead(userId)];
    const d = await addDesign(userId);
    const { results, meta } = await save({
      id: d.id,
      userId,
      base: d.revision,
      palette: [beadEntry(b1, "A"), customEntry("B"), beadEntry(b2, "C")],
    });
    expect(results).toHaveLength(1);
    expect(meta.changes).toBe(1);
  });

  it("R1: the §3.9 conditional UPDATE writes nothing when a bead entry's bead is missing", async () => {
    const userId = uid("r1-missing");
    const b1 = await addBead(userId);
    const d = await addDesign(userId);
    const { results, meta } = await save({
      id: d.id,
      userId,
      base: d.revision,
      palette: [beadEntry(b1, "A"), beadEntry("no-such-bead", "B")],
    });
    expect(results).toEqual([]);
    expect(meta.changes).toBe(0);
  });

  it("R1: the §3.9 conditional UPDATE writes nothing when a bead entry names another user's bead (isolation)", async () => {
    const alice = uid("r1-alice");
    const bob = uid("r1-bob");
    const aliceBead = await addBead(alice);
    const bobDesign = await addDesign(bob);
    const { results } = await save({ id: bobDesign.id, userId: bob, base: bobDesign.revision, palette: [beadEntry(aliceBead, "A")] });
    expect(results).toEqual([]);
    const row = await D1.prepare("SELECT palette, revision FROM probe_design WHERE id = ?")
      .bind(bobDesign.id)
      .first<{ palette: string; revision: string }>();
    expect(row).toEqual({ palette: "[]", revision: bobDesign.revision });
  });

  it("R1: the bead check matches $.beadId exactly (near miss: an id that is a prefix of an owned id does not pass)", async () => {
    const userId = uid("r1-prefix");
    const owned = await addBead(userId, `${uid("p")}-10`);
    const prefix = owned.slice(0, -1); // "...-1": looks like the owned id but is not one
    const d = await addDesign(userId);
    const { results } = await save({ id: d.id, userId, base: d.revision, palette: [beadEntry(prefix, "A")] });
    expect(results).toEqual([]);
  });

  it("R1: a palette with only custom entries (or empty) needs no beads and writes", async () => {
    const userId = uid("r1-custom");
    const d = await addDesign(userId);
    const first = await save({ id: d.id, userId, base: d.revision, palette: [customEntry("A")] });
    expect(first.results).toHaveLength(1);
    const second = await save({ id: d.id, userId, base: first.results[0].revision, palette: [] });
    expect(second.results).toHaveLength(1);
  });

  it("R1: the same statement written with Drizzle (update().where(and(..., sql`not exists (... json_each(${palette}) ...)`)).returning()) binds and filters", async () => {
    const userId = uid("r1-drizzle");
    const b1 = await addBead(userId);
    const d = await addDesign(userId);
    const run = (base: string, palette: unknown[]) => {
      const json = JSON.stringify(palette);
      return db
        .update(probeDesign)
        .set({ palette: json, grid: "AA", revision: crypto.randomUUID() })
        .where(
          and(
            eq(probeDesign.userId, userId),
            eq(probeDesign.id, d.id),
            eq(probeDesign.revision, base),
            sql`not exists (
              select 1 from json_each(${json}) p
              where json_extract(p.value, '$.kind') = 'bead'
                and not exists (select 1 from probe_bead b where b.user_id = ${userId} and b.id = json_extract(p.value, '$.beadId'))
            )`,
          ),
        )
        .returning({ revision: probeDesign.revision });
    };
    expect(await run(d.revision, [beadEntry("missing", "A")])).toEqual([]);
    const ok = await run(d.revision, [beadEntry(b1, "A")]);
    expect(ok).toHaveLength(1);
  });

  it("R1: json_each over a column (design.palette) in a correlated NOT EXISTS works in a DELETE", async () => {
    const userId = uid("r1-delete");
    const used = await addBead(userId);
    const unused = await addBead(userId);
    await addDesign(userId, [beadEntry(used, "A"), customEntry("B")]);

    const blocked = await deleteBead(used, userId);
    expect(blocked.results).toEqual([]);
    expect(await D1.prepare("SELECT id FROM probe_bead WHERE id = ?").bind(used).first()).not.toBeNull();

    const gone = await deleteBead(unused, userId);
    expect(gone.results).toEqual([{ image_key: `img/${unused}` }]);
    expect(await D1.prepare("SELECT id FROM probe_bead WHERE id = ?").bind(unused).first()).toBeNull();
  });

  it("R1: the DELETE check matches $.beadId exactly (near miss: a design using bead '<id>0' does not block bead '<id>')", async () => {
    const userId = uid("r1-delete-prefix");
    const bead = await addBead(userId);
    await addBead(userId, `${bead}0`);
    await addDesign(userId, [beadEntry(`${bead}0`, "A")]);
    const res = await deleteBead(bead, userId);
    expect(res.results).toHaveLength(1);
  });

  it("R1: only the user's own designs block the DELETE (another user's design naming the same id does not)", async () => {
    const alice = uid("r1-del-alice");
    const bob = uid("r1-del-bob");
    const bead = await addBead(alice);
    await addDesign(bob, [beadEntry(bead, "A")]); // a hand-made palette in Bob's design
    const res = await deleteBead(bead, alice);
    expect(res.results).toHaveLength(1);
  });

  it("R1: the DELETE never removes another user's bead", async () => {
    const alice = uid("r1-del2-alice");
    const bob = uid("r1-del2-bob");
    const bead = await addBead(alice);
    const res = await deleteBead(bead, bob);
    expect(res.results).toEqual([]);
    expect(await D1.prepare("SELECT id FROM probe_bead WHERE id = ?").bind(bead).first()).not.toBeNull();
  });

  it("R1: usage() shape: json_each join with count(*) over the user's designs", async () => {
    const userId = uid("r1-usage");
    const bead = await addBead(userId);
    await addDesign(userId, [beadEntry(bead, "A")]);
    await addDesign(userId, [customEntry("A"), beadEntry(bead, "B")]);
    await addDesign(userId, [beadEntry(`${bead}0`, "A")]); // near miss
    await addDesign(uid("r1-usage-other"), [beadEntry(bead, "A")]); // other user
    const row = await D1.prepare(
      "SELECT count(*) AS n FROM probe_design d, json_each(d.palette) p WHERE d.user_id = ? AND json_extract(p.value, '$.beadId') = ?",
    )
      .bind(userId, bead)
      .first<{ n: number }>();
    expect(row?.n).toBe(2);
  });
});

// ---------------------------------------------------------------------------------------------
describe("R2: one statement at a time, so one of two saves with the same base revision wins", () => {
  it("R2: two conditional UPDATEs with the same `revision = ?` run through Promise.allSettled: one changes a row, the other changes none", async () => {
    // LOCAL ONLY: Miniflare runs D1 in one SQLite instance. Production timing: after-deploy check (A9/A11).
    for (let i = 0; i < 25; i++) {
      const userId = uid("r2");
      const d = await addDesign(userId);
      const [a, b] = await Promise.allSettled([
        save({ id: d.id, userId, base: d.revision, palette: [customEntry("A")], grid: "AA" }),
        save({ id: d.id, userId, base: d.revision, palette: [customEntry("B")], grid: "BB" }),
      ]);
      expect(a.status).toBe("fulfilled");
      expect(b.status).toBe("fulfilled");
      const ra = (a as PromiseFulfilledResult<D1Result<{ revision: string }>>).value;
      const rb = (b as PromiseFulfilledResult<D1Result<{ revision: string }>>).value;
      expect(ra.meta.changes + rb.meta.changes).toBe(1);
      const winner = ra.meta.changes === 1 ? ra : rb;
      const row = await D1.prepare("SELECT grid, palette, revision FROM probe_design WHERE id = ?")
        .bind(d.id)
        .first<{ grid: string; palette: string; revision: string }>();
      // The stored grid and palette both come from the winner: the two writes never mix.
      expect(row?.revision).toBe(winner.results[0].revision);
      expect([
        ["AA", "A"],
        ["BB", "B"],
      ]).toContainEqual([row?.grid, JSON.parse(row!.palette)[0].symbol]);
    }
  });

  it("R2: a save that adds a bead and a delete of that bead at once: never both succeed", async () => {
    // LOCAL ONLY, as above.
    const outcomes = new Set<string>();
    for (let i = 0; i < 25; i++) {
      const userId = uid("r2-race");
      const bead = await addBead(userId);
      const d = await addDesign(userId);
      const [s, del] = await Promise.all([
        save({ id: d.id, userId, base: d.revision, palette: [beadEntry(bead, "A")] }),
        deleteBead(bead, userId),
      ]);
      const saved = s.results.length === 1;
      const deleted = del.results.length === 1;
      expect(saved && deleted).toBe(false);
      expect(saved || deleted).toBe(true);
      outcomes.add(saved ? "save won" : "delete won");
    }
    // Which one wins depends on order; record it, but do not require both orders.
    expect(outcomes.size).toBeGreaterThanOrEqual(1);
  });
});

// ---------------------------------------------------------------------------------------------
describe("R3: UPDATE ... RETURNING with no matched row", () => {
  it("R3: an UPDATE ... RETURNING with 0 matched rows returns an empty array (no error)", async () => {
    const userId = uid("r3");
    const d = await addDesign(userId);
    const stale = crypto.randomUUID();
    const stmt = () => D1.prepare("UPDATE probe_design SET grid = 'ZZ' WHERE id = ? AND revision = ? RETURNING revision").bind(d.id, stale);

    const all = await stmt().all();
    expect(all.success).toBe(true);
    expect(all.results).toEqual([]);
    expect(all.meta.changes).toBe(0);

    expect(await stmt().first()).toBeNull();
    const raw = await stmt().raw();
    expect(raw).toEqual([]);
  });

  it("R3: the Drizzle form (.returning()) gives [] and (.returning().get()) gives undefined", async () => {
    const userId = uid("r3-drizzle");
    const d = await addDesign(userId);
    const q = () =>
      db
        .update(probeDesign)
        .set({ grid: "ZZ" })
        .where(and(eq(probeDesign.id, d.id), eq(probeDesign.revision, "stale")))
        .returning({ revision: probeDesign.revision });
    expect(await q()).toEqual([]);
    expect(await q().get()).toBeUndefined();
    const row = await D1.prepare("SELECT grid FROM probe_design WHERE id = ?").bind(d.id).first<{ grid: string }>();
    expect(row?.grid).toBe("..");
  });
});

// ---------------------------------------------------------------------------------------------
describe("R4: large bound text values (LOCAL ONLY; production statement limit: after-deploy check A28)", () => {
  /** 30 000 cells using every grid character class (§3.2: '.', the 62 symbols' index alphabet). */
  const ALPHABET = ".ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789+*#@%&";
  const grid30k = Array.from({ length: 30_000 }, (_, i) => ALPHABET[(i * 7) % ALPHABET.length]).join("");

  it("R4: a 30 000-character text and a 10 KB JSON text bind and round-trip unchanged", async () => {
    const palette = Array.from({ length: 62 }, (_, i) => ({
      kind: "custom",
      symbol: ALPHABET[i + 1],
      hex: "#a1b2c3",
      label: `Kolor ${i} – żółć "quoted" \\ ${"x".repeat(100)}`,
    }));
    const paletteJson = JSON.stringify(palette);
    expect(paletteJson.length).toBeGreaterThan(10_000);
    const id = uid("r4");
    await D1.prepare("INSERT INTO probe_design (id, user_id, palette, grid, revision) VALUES (?, ?, ?, ?, ?)")
      .bind(id, "r4", paletteJson, grid30k, "r")
      .run();
    const row = await D1.prepare("SELECT grid, palette, length(grid) AS n FROM probe_design WHERE id = ?")
      .bind(id)
      .first<{ grid: string; palette: string; n: number }>();
    expect(row?.n).toBe(30_000);
    expect(row?.grid).toBe(grid30k);
    expect(row?.palette).toBe(paletteJson);
  });

  it("R4: a ~45 KB bound text in the §3.9 UPDATE runs (LOCAL ONLY)", async () => {
    const userId = uid("r4-45");
    const d = await addDesign(userId);
    const big = "A".repeat(45_000);
    const res = await save({ id: d.id, userId, base: d.revision, palette: [customEntry("A")], grid: big });
    expect(res.results).toHaveLength(1);
    const row = await D1.prepare("SELECT length(grid) AS n FROM probe_design WHERE id = ?").bind(d.id).first<{ n: number }>();
    expect(row?.n).toBe(45_000);
  });

  it("R4: a ~120 KB bound text (over the documented 100 KB statement length) also runs locally (LOCAL ONLY: says nothing about production)", async () => {
    const userId = uid("r4-120");
    const d = await addDesign(userId);
    const big = "B".repeat(120_000);
    const res = await save({ id: d.id, userId, base: d.revision, palette: [customEntry("A")], grid: big });
    expect(res.results).toHaveLength(1);
    const row = await D1.prepare("SELECT length(grid) AS n FROM probe_design WHERE id = ?").bind(d.id).first<{ n: number }>();
    expect(row?.n).toBe(120_000);
  });

  /** Runs `SELECT length('<n chars>')`, a statement whose own text is n + 20 bytes. */
  async function inlineLiteral(n: number) {
    try {
      const r = await D1.prepare(`SELECT length('${"C".repeat(n)}') AS n`).first<{ n: number }>();
      return `ok:${r?.n}`;
    } catch (e) {
      return `error:${(e as Error).message}`;
    }
  }

  it("R4: local D1 refuses a statement whose TEXT is over the limit (SQLITE_TOOBIG): 100 001 bytes run, 100 002 bytes are refused", async () => {
    // `SELECT length('` (15 bytes) + n + `') AS n` (8 bytes) = n + 23 bytes of statement text.
    // Observed boundary (bisected 90 000..120 000): 100 001 bytes ok, 100 002 refused. Docs say 100 000 bytes;
    // the off-by-one is local and not relied on.
    expect(await inlineLiteral(100_001 - 23)).toBe(`ok:${100_001 - 23}`);
    expect(await inlineLiteral(100_002 - 23)).toBe("error:D1_ERROR: statement too long: SQLITE_TOOBIG");
    expect(await inlineLiteral(120_000)).toBe("error:D1_ERROR: statement too long: SQLITE_TOOBIG");
  });

  it("R4: bound values do not count toward the statement length locally: a 300 KB bound text runs where a 100 001-byte statement text does not", async () => {
    const r = await D1.prepare("SELECT length(?) AS n").bind("D".repeat(300_000)).first<{ n: number }>();
    expect(r?.n).toBe(300_000);
  });

  it("R4: 100 bound parameters run and 101 are refused locally (docs: max 100 per query)", async () => {
    const run = async (n: number) => {
      try {
        const cols = Array.from({ length: n }, (_, i) => `?${i + 1}`).join(", ");
        await D1.prepare(`SELECT ${cols}`)
          .bind(...Array.from({ length: n }, (_, i) => i))
          .raw();
        return "ok";
      } catch (e) {
        return `error:${(e as Error).message}`;
      }
    };
    expect(await run(100)).toBe("ok");
    const over = await run(101);
    console.log(`[d1-probes] R4 101 bound params locally -> ${over}`);
    expect(over).toMatch(/^error:/);
  });
});

// ---------------------------------------------------------------------------------------------
describe("R13: the session cookie's SameSite attribute", () => {
  async function signUpAndIn(auth: { handler: (r: Request) => Promise<Response> }, origin: string) {
    const email = `d1probe+${crypto.randomUUID()}@example.test`;
    const password = "test-password-123";
    const post = (path: string, body: unknown) => {
      const json = JSON.stringify(body);
      // Explicit Content-Length: workerd adds none to a JS-built Request. Better Auth does not depend on it.
      return auth.handler(
        new Request(`${origin}/api/auth${path}`, {
          method: "POST",
          headers: { origin, "content-type": "application/json", "content-length": String(new TextEncoder().encode(json).byteLength) },
          body: json,
        }),
      );
    };
    const up = await post("/sign-up/email", { name: "Probe", email, password });
    const inn = await post("/sign-in/email", { email, password });
    return { up, inn };
  }

  function sessionCookies(res: Response) {
    return res.headers.getSetCookie().filter((c) => /session_token=/.test(c.split(";")[0]));
  }

  it("R13: sign-up and sign-in with the app's auth (BETTER_AUTH_URL http://localhost:5173) set session_token with SameSite=Lax", async () => {
    const { up, inn } = await signUpAndIn(getAuth(), "http://localhost:5173");
    expect(up.status).toBe(200);
    expect(inn.status).toBe(200);
    for (const res of [up, inn]) {
      const cookies = sessionCookies(res);
      expect(cookies.length).toBeGreaterThan(0);
      for (const c of cookies) {
        expect(c).toMatch(/;\s*SameSite=Lax/i);
        expect(c).toMatch(/;\s*HttpOnly/i);
      }
    }
  });

  it("R13: with the production-shaped https base URL, session_token is __Secure-, Secure, HttpOnly, SameSite=Lax", async () => {
    // Same buildAuthOptions as the Worker; only baseURL differs (https, like inventory.cimelia.pl).
    const origin = "https://inventory.example.test";
    const auth = betterAuth(
      buildAuthOptions({
        database: drizzleAdapter(createDb(env.DB), { provider: "sqlite", schema }),
        baseURL: origin,
        secret: env.BETTER_AUTH_SECRET,
        signupOpen: true,
        rateLimit: false,
      }),
    );
    const { up, inn } = await signUpAndIn(auth, origin);
    expect(up.status).toBe(200);
    expect(inn.status).toBe(200);
    for (const res of [up, inn]) {
      const cookies = sessionCookies(res);
      expect(cookies.length).toBeGreaterThan(0);
      for (const c of cookies) {
        expect(c.startsWith("__Secure-")).toBe(true);
        expect(c).toMatch(/;\s*SameSite=Lax/i);
        expect(c).toMatch(/;\s*Secure/i);
        expect(c).toMatch(/;\s*HttpOnly/i);
        expect(c).not.toMatch(/;\s*Domain=/i); // crossSubDomainCookies disabled: host-only cookie
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Phase 2b probes (plan rev 4, §7 R20/R21, step 2b.0b). These use the real `design` and `bead` tables
// (migrations applied by test/apply-migrations.ts), so the statement shapes match what `duplicate` will run.
// ---------------------------------------------------------------------------------------------

async function makeUser(prefix: string) {
  const id = uid(prefix);
  await db
    .insert(schema.user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  return id;
}
async function makeBead(userId: string) {
  const [row] = await db.insert(schema.bead).values({ userId, name: "probe bead" }).returning({ id: schema.bead.id });
  return row.id;
}
async function makeDesign(userId: string, palette: unknown[], collection: string | null = null) {
  const [row] = await db
    .insert(schema.design)
    .values({
      userId,
      name: "Source",
      stitch: "loom",
      beadSize: "11/0",
      beadShape: "round",
      cols: 2,
      rows: 1,
      grid: "AB",
      mask: null,
      palette: palette as schema.Design["palette"],
      preview: { cells: [] } as unknown as schema.Design["preview"],
      beadworkLengthMm: 12.5,
      revision: crypto.randomUUID(),
      collection,
    })
    .returning();
  return row;
}
const NOW_MS = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

/** The §3.15.4 duplicate statement, raw SQL. Binds: newId, name, revision, id, uid. */
const DUPLICATE_SQL = `
  INSERT INTO design (id, user_id, name, stitch, bead_size, bead_shape, cols, rows, grid, mask, palette, preview,
                      beadwork_length_mm, revision, wrist_cm, ease_cm, clasp_mm, cord, collection, created_at, updated_at)
  SELECT ?1, src.user_id, ?2, src.stitch, src.bead_size, src.bead_shape, src.cols, src.rows, src.grid, src.mask, src.palette, src.preview,
         src.beadwork_length_mm, ?3, src.wrist_cm, src.ease_cm, src.clasp_mm, src.cord, src.collection,
         cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer)
  FROM design src
  WHERE src.id = ?4 AND src.user_id = ?5
    AND NOT EXISTS (
      SELECT 1 FROM json_each(src.palette) p
      WHERE json_extract(p.value, '$.kind') = 'bead'
        AND NOT EXISTS (SELECT 1 FROM bead b WHERE b.user_id = ?5 AND b.id = json_extract(p.value, '$.beadId'))
    )
  RETURNING id, user_id, name, grid, palette, revision`;

type DupRow = { id: string; userId: string; name: string; grid: string; palette: unknown; revision: string };

async function duplicateRaw(id: string, userId: string, name: string): Promise<DupRow[]> {
  const newId = crypto.randomUUID();
  const { results } = await D1.prepare(DUPLICATE_SQL)
    .bind(newId, name, crypto.randomUUID(), id, userId)
    .all<{ id: string; user_id: string; name: string; grid: string; palette: string; revision: string }>();
  return results.map((r) => ({
    id: r.id,
    userId: r.user_id,
    name: r.name,
    grid: r.grid,
    palette: JSON.parse(r.palette),
    revision: r.revision,
  }));
}

/**
 * The same statement in Drizzle: db.insert(design).select(db.select({...every column, in table order...}).from(design).where(...)).
 * Drizzle 0.45 refuses a select whose keys differ from the table's columns or their order, so the field map is built
 * from getTableColumns(design), overriding id, name, revision and the two timestamps.
 */
function duplicateDrizzleQuery(id: string, userId: string, name: string) {
  const d = schema.design;
  const fields = {
    ...getTableColumns(d),
    id: sql<string>`${crypto.randomUUID()}`.as("id"),
    name: sql<string>`${name}`.as("name"),
    revision: sql<string>`${crypto.randomUUID()}`.as("revision"),
    createdAt: NOW_MS.as("created_at"),
    updatedAt: NOW_MS.as("updated_at"),
  };
  return db
    .insert(d)
    .select(
      db
        .select(fields)
        .from(d)
        .where(
          and(
            eq(d.id, id),
            eq(d.userId, userId),
            sql`not exists (
              select 1 from json_each(${d.palette}) p
              where json_extract(p.value, '$.kind') = 'bead'
                and not exists (select 1 from ${schema.bead} b where b.user_id = ${userId} and b.id = json_extract(p.value, '$.beadId'))
            )`,
          ),
        ),
    )
    .returning({ id: d.id, userId: d.userId, name: d.name, grid: d.grid, palette: d.palette, revision: d.revision });
}
const duplicateDrizzle = (id: string, userId: string, name: string): Promise<DupRow[]> => duplicateDrizzleQuery(id, userId, name);

describe("R20: the Drizzle form builds one statement", () => {
  it("R20: db.insert(design).select(...) compiles to a single INSERT … SELECT … RETURNING with the guard inside", () => {
    const q = duplicateDrizzleQuery("src", "uid", "Copy").toSQL().sql;
    console.log(`[d1-probes] R20 drizzle SQL: ${q.replace(/\s+/g, " ")}`);
    expect(q).toMatch(/^insert into "design" \("id", "user_id", "name",[^)]*"updated_at"\) select /);
    expect(q).toMatch(/not exists \(\s*select 1 from json_each\("design"."palette"\)/);
    expect(q).toMatch(/ returning /);
    expect(q.split(";").length).toBe(1);
  });
});

const designCount = async (userId: string) =>
  (await D1.prepare("SELECT count(*) AS n FROM design WHERE user_id = ?").bind(userId).first<{ n: number }>())!.n;

for (const [form, duplicate] of [
  ["raw sql", duplicateRaw],
  ["Drizzle insert().select()", duplicateDrizzle],
] as const) {
  describe(`R20 (${form}): one-statement duplicate, INSERT … SELECT with the json_each NOT EXISTS bead guard`, () => {
    it(`R20 (${form}): INSERT … SELECT with the json_each NOT EXISTS guard copies a row when every bead exists`, async () => {
      const alice = await makeUser("r20-ok");
      const [b1, b2] = [await makeBead(alice), await makeBead(alice)];
      const src = await makeDesign(alice, [beadEntry(b1, "A"), customEntry("B"), beadEntry(b2, "C")]);
      const rows = await duplicate(src.id, alice, "Copy");
      expect(rows).toHaveLength(1);
      expect(rows[0].id).not.toBe(src.id);
      expect(rows[0].userId).toBe(alice);
      expect(rows[0].name).toBe("Copy");
      expect(rows[0].grid).toBe("AB");
      expect(rows[0].revision).not.toBe(src.revision);
      expect(rows[0].palette).toEqual(src.palette);
      expect(await designCount(alice)).toBe(2);
      // The copy is a full row: read it back through the public service.
      const copy = await designService(db, alice).get(rows[0].id);
      expect(copy?.name).toBe("Copy");
      expect(copy?.beadworkLengthMm).toBe(12.5);
      expect(copy?.stitch).toBe("loom");
    });

    it(`R20 (${form}): a palette with only custom entries (or none) copies`, async () => {
      const alice = await makeUser("r20-custom");
      const a = await makeDesign(alice, [customEntry("A")]);
      const b = await makeDesign(alice, []);
      expect(await duplicate(a.id, alice, "Copy A")).toHaveLength(1);
      expect(await duplicate(b.id, alice, "Copy B")).toHaveLength(1);
    });

    it(`R20 (${form}): … copies nothing and RETURNING gives [] when one bead is missing`, async () => {
      const alice = await makeUser("r20-missing");
      const b1 = await makeBead(alice);
      const src = await makeDesign(alice, [beadEntry(b1, "A"), beadEntry("no-such-bead", "B")]);
      expect(await duplicate(src.id, alice, "Copy")).toEqual([]);
      expect(await designCount(alice)).toBe(1);
    });

    it(`R20 (${form}): near miss: a bead id that is a prefix of an owned bead's id does not pass the guard`, async () => {
      const alice = await makeUser("r20-prefix");
      const owned = await makeBead(alice);
      const src = await makeDesign(alice, [beadEntry(owned.slice(0, -1), "A")]);
      expect(await duplicate(src.id, alice, "Copy")).toEqual([]);
    });

    it(`R20 (${form}): near miss: kind "beads" (not "bead") is not checked, so it copies`, async () => {
      const alice = await makeUser("r20-kind");
      const src = await makeDesign(alice, [{ kind: "beads", beadId: "no-such-bead", symbol: "A" }]);
      expect(await duplicate(src.id, alice, "Copy")).toHaveLength(1);
    });

    it(`R20 (${form}): … copies nothing for another user's source row`, async () => {
      const alice = await makeUser("r20-iso-a");
      const bob = await makeUser("r20-iso-b");
      const src = await makeDesign(alice, [customEntry("A")]);
      expect(await duplicate(src.id, bob, "Stolen")).toEqual([]);
      expect(await designCount(bob)).toBe(0);
      expect(await designCount(alice)).toBe(1);
    });

    it(`R20 (${form}): … copies nothing when a bead entry names another user's bead (the guard checks the caller's beads)`, async () => {
      const alice = await makeUser("r20-iso2-a");
      const bob = await makeUser("r20-iso2-b");
      const bobBead = await makeBead(bob);
      const src = await makeDesign(alice, [beadEntry(bobBead, "A")]);
      expect(await duplicate(src.id, alice, "Copy")).toEqual([]);
      expect(await designCount(alice)).toBe(1);
    });

    it(`R20 (${form}): a source id that does not exist gives [] (no error), same as a missing bead`, async () => {
      const alice = await makeUser("r20-none");
      expect(await duplicate("no-such-design", alice, "Copy")).toEqual([]);
    });
  });
}

describe("R21: collection matching is case-sensitive (SQLite BINARY collation on D1)", () => {
  it("R21: `collection = 'Lato'` does not match 'lato'", async () => {
    const alice = await makeUser("r21-eq");
    await makeDesign(alice, [], "Lato");
    await makeDesign(alice, [], "lato");
    await makeDesign(alice, [], "Lato "); // near miss: trailing space
    await makeDesign(alice, [], "LATO"); // near miss: all caps
    const svc = designService(db, alice);
    const hit = await svc.list({ collection: "Lato", limit: 24, offset: 0 });
    expect(hit.total).toBe(1);
    expect(hit.designs.map((d) => d.collection)).toEqual(["Lato"]);
    const lower = await svc.list({ collection: "lato", limit: 24, offset: 0 });
    expect(lower.designs.map((d) => d.collection)).toEqual(["lato"]);
    // Raw check of the engine default, independent of the service.
    const raw = await D1.prepare("SELECT count(*) AS n FROM design WHERE user_id = ? AND collection = 'Lato'")
      .bind(alice)
      .first<{ n: number }>();
    expect(raw?.n).toBe(1);
  });

  it("R21: `selectDistinct` on collection keeps 'Lato' and 'lato' as two rows", async () => {
    const alice = await makeUser("r21-distinct");
    const bob = await makeUser("r21-distinct-b");
    await makeDesign(alice, [], "Lato");
    await makeDesign(alice, [], "Lato");
    await makeDesign(alice, [], "lato");
    await makeDesign(alice, [], "Zima");
    await makeDesign(alice, [], null);
    await makeDesign(bob, [], "Wiosna"); // isolation: Bob's collection is not Alice's
    // BINARY order: uppercase before lowercase ('L' 0x4C < 'Z' 0x5A < 'l' 0x6C).
    expect(await designService(db, alice).collections()).toEqual(["Lato", "Zima", "lato"]);
    expect(await designService(db, bob).collections()).toEqual(["Wiosna"]);
  });

  it("R21: observation: the free-text `q` search (LIKE) is case-insensitive for ASCII, unlike the collection filter", async () => {
    const alice = await makeUser("r21-like");
    await makeDesign(alice, [], "Lato");
    const res = await designService(db, alice).list({ q: "lato", limit: 24, offset: 0 });
    expect(res.total).toBe(1);
  });
});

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
import { and, eq, sql } from "drizzle-orm";
import { sqliteTable, text } from "drizzle-orm/sqlite-core";
import { beforeAll, describe, expect, it } from "vitest";
import { buildAuthOptions } from "~/server/auth-options";
import { getAuth } from "~/server/auth";
import { createDb } from "~/server/db/client";
import * as schema from "~/server/db/schema";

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
    D1.prepare(
      "CREATE TABLE IF NOT EXISTS probe_bead (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, image_key TEXT)",
    ),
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
    const { results, meta } = await save({ id: d.id, userId, base: d.revision, palette: [beadEntry(b1, "A"), customEntry("B"), beadEntry(b2, "C")] });
    expect(results).toHaveLength(1);
    expect(meta.changes).toBe(1);
  });

  it("R1: the §3.9 conditional UPDATE writes nothing when a bead entry's bead is missing", async () => {
    const userId = uid("r1-missing");
    const b1 = await addBead(userId);
    const d = await addDesign(userId);
    const { results, meta } = await save({ id: d.id, userId, base: d.revision, palette: [beadEntry(b1, "A"), beadEntry("no-such-bead", "B")] });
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
    const row = await D1.prepare("SELECT palette, revision FROM probe_design WHERE id = ?").bind(bobDesign.id).first<{ palette: string; revision: string }>();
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
      const row = await D1.prepare("SELECT grid, palette, revision FROM probe_design WHERE id = ?").bind(d.id).first<{ grid: string; palette: string; revision: string }>();
      // The stored grid and palette both come from the winner: the two writes never mix.
      expect(row?.revision).toBe(winner.results[0].revision);
      expect([["AA", "A"], ["BB", "B"]]).toContainEqual([row?.grid, JSON.parse(row!.palette)[0].symbol]);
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
    await D1.prepare("INSERT INTO probe_design (id, user_id, palette, grid, revision) VALUES (?, ?, ?, ?, ?)").bind(id, "r4", paletteJson, grid30k, "r").run();
    const row = await D1.prepare("SELECT grid, palette, length(grid) AS n FROM probe_design WHERE id = ?").bind(id).first<{ grid: string; palette: string; n: number }>();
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
        await D1.prepare(`SELECT ${cols}`).bind(...Array.from({ length: n }, (_, i) => i)).raw();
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

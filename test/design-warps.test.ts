/**
 * Ticket #154 (spec #153): loom Warps on the Design thumbnail. Seam 1: the `/designs/:id` action with intent
 * `settings` and form strings, then the design service's list (what the `/designs` loader hands the card), then the
 * design card rendered to HTML with react-dom/server. The spec has user stories, not numbered decisions, so the test
 * titles name the story they cover ("story 1: ...").
 *
 * Markers: `data-warp="edge|inner"` on each Warp. The Warp count and the colour are read from the markup; no path
 * geometry is parsed.
 */
import { env } from "cloudflare:workers";
import i18next from "i18next";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { MemoryRouter, RouterContextProvider } from "react-router";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { DesignCard } from "~/components/designer/design-card";
import { designCreateSchema, designFilterSchema } from "~/lib/schemas";
import resources from "~/locales";
import { createDb } from "~/server/db/client";
import { design, user } from "~/server/db/schema";
import { inventory } from "~/server/inventory";
import { sessionContext } from "~/server/session";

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

function sessionFor(userId: string) {
  const context = new RouterContextProvider();
  context.set(sessionContext, { user: { id: userId }, session: {} } as never);
  return context;
}

type ActionResult = { ok?: boolean } | { data: unknown; init: { status?: number } | null } | Response;
type Action = (args: unknown) => Promise<ActionResult>;
let designAction: Action;
beforeAll(async () => {
  designAction = (await import("~/routes/design")).action as unknown as Action;
}, 30_000);

/** The settings dialog's post: form strings through the route's action. Returns the HTTP status. */
async function postSettings(u: U, id: string, fields: Record<string, string>) {
  const body = new FormData();
  body.set("intent", "settings");
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  const request = new Request(`http://localhost/designs/${id}`, { method: "POST", body });
  const out = await designAction({ request, params: { id }, context: sessionFor(u.id) });
  if (out instanceof Response) return out.status;
  return "init" in out ? (out.init?.status ?? 200) : 200;
}

const make = (u: U, stitch: "loom" | "peyote" | "brick" | "stringing", extra: Record<string, unknown> = {}) =>
  u.inv.designs.create(
    designCreateSchema.parse(
      stitch === "stringing"
        ? { name: `A ${stitch}`, stitch, bead: "round-11", cols: 1, rows: 10, ...extra }
        : { name: `A ${stitch}`, stitch, bead: "round-11", cols: 4, rows: 6, ...extra },
    ),
  );

async function summaryOf(u: U, id: string) {
  const { designs } = await u.inv.designs.list(designFilterSchema.parse({}));
  const found = designs.find((d) => d.id === id);
  if (!found) throw new Error("design not in the list");
  return found;
}

async function cardHtml(u: U, id: string) {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ resources, lng: "en", fallbackLng: "en", interpolation: { escapeValue: false } });
  const noop = () => {};
  return renderToString(
    createElement(
      MemoryRouter,
      null,
      createElement(
        I18nextProvider,
        { i18n },
        createElement(DesignCard, { design: await summaryOf(u, id), onDuplicate: noop, onDelete: noop }),
      ),
    ),
  );
}

/** The Warps of a card: kind and stroke colour, in document order. */
const warpsIn = (html: string) =>
  [...html.matchAll(/<(?:line|path)\b[^>]*\bdata-warp="(edge|inner)"[^>]*>/g)].map((m) => ({
    kind: m[1],
    stroke: /\bstroke="([^"]+)"/.exec(m[0])?.[1] ?? null,
    width: Number(/\bstroke-width="([\d.]+)"/.exec(m[0])?.[1] ?? Number.NaN),
  }));

let alice: U;
let bob: U;
beforeAll(async () => {
  alice = await makeUser("warps-a");
  bob = await makeUser("warps-b");
});

describe("story 15: the settings intent saves Warps shown and the Warp colour on a loom Design", () => {
  it("form strings reach the list summary; a new Design reads as Square, Warps off, no colour", async () => {
    const d = await make(alice, "loom");
    expect(await summaryOf(alice, d.id)).toMatchObject({ loomEnding: "square", warpShown: false, warpHex: null });
    expect(await postSettings(alice, d.id, { name: "A loom", warpShown: "true", warpHex: "#AA0000" })).toBe(200);
    expect(await summaryOf(alice, d.id)).toMatchObject({ loomEnding: "square", warpShown: true, warpHex: "#aa0000" });
  });

  it('a field left out is not changed; an empty Warp colour clears it to null; Warps shown goes off with "false"', async () => {
    const d = await make(alice, "loom");
    await postSettings(alice, d.id, { warpShown: "true", warpHex: "#00ff00" });
    expect(await postSettings(alice, d.id, { name: "Renamed" })).toBe(200);
    expect(await summaryOf(alice, d.id)).toMatchObject({ name: "Renamed", warpShown: true, warpHex: "#00ff00" });
    await postSettings(alice, d.id, { warpShown: "false", warpHex: "" });
    expect(await summaryOf(alice, d.id)).toMatchObject({ warpShown: false, warpHex: null });
  });

  it("the Ending is accepted by the service, with no dialog control yet", async () => {
    const d = await make(alice, "loom");
    expect(await postSettings(alice, d.id, { loomEnding: "cone" })).toBe(200);
    expect(await summaryOf(alice, d.id)).toMatchObject({ loomEnding: "cone" });
  });

  it("near misses are refused with a 400 and change nothing: a short hex, a name for a colour, an unknown Ending", async () => {
    const d = await make(alice, "loom");
    await postSettings(alice, d.id, { warpHex: "#112233" });
    for (const fields of [{ warpHex: "#123" }, { warpHex: "red" }, { warpHex: "#12345g" }, { loomEnding: "round" }]) {
      expect(await postSettings(alice, d.id, fields), JSON.stringify(fields)).toBe(400);
    }
    expect(await summaryOf(alice, d.id)).toMatchObject({ loomEnding: "square", warpHex: "#112233" });
  });
});

describe("story 13: the three fields are dropped on peyote, brick and stringing, not refused", () => {
  for (const stitch of ["peyote", "brick", "stringing"] as const) {
    it(`${stitch}: 200 and the defaults stay`, async () => {
      const d = await make(alice, stitch);
      expect(await postSettings(alice, d.id, { name: "Kept", loomEnding: "cone", warpShown: "true", warpHex: "#ff0000" })).toBe(200);
      expect(await summaryOf(alice, d.id)).toMatchObject({ name: "Kept", loomEnding: "square", warpShown: false, warpHex: null });
    });
  }
});

describe("an unknown stored stitch counts as loom, as everywhere else (toDesignStitch)", () => {
  it("the settings intent saves the Warp fields on it, and its card draws the Warps", async () => {
    const d = await make(alice, "loom");
    await db.update(design).set({ stitch: "ribbon" }).where(eq(design.id, d.id));
    expect(await postSettings(alice, d.id, { warpShown: "true", warpHex: "#ff0000" })).toBe(200);
    expect(await summaryOf(alice, d.id)).toMatchObject({ warpShown: true, warpHex: "#ff0000" });
    expect(warpsIn(await cardHtml(alice, d.id)).length).toBe(5);
  });
});

describe("stories 1 to 5: the card draws Warps behind the beads of a loom Design", () => {
  it("story 1, 2: at step 1 it draws column count + 1 Warps, the two outer ones Edge warps and thicker", async () => {
    const d = await make(alice, "loom"); // 4 columns, 6 rows: the preview is the whole grid
    await postSettings(alice, d.id, { warpShown: "true" });
    const warps = warpsIn(await cardHtml(alice, d.id));
    expect(warps.map((w) => w.kind)).toEqual(["edge", "inner", "inner", "inner", "edge"]);
    const [edge, inner] = [warps[0], warps[1]];
    expect(edge.width).toBeGreaterThan(inner.width);
    expect(warps[4].width).toBe(edge.width);
    expect(warps.filter((w) => w.kind === "inner").every((w) => w.width === inner.width)).toBe(true);
  });

  it("story 3: they are drawn behind the beads, before the bead paths in the markup", async () => {
    const d = await make(alice, "loom");
    await postSettings(alice, d.id, { warpShown: "true" });
    const html = await cardHtml(alice, d.id);
    expect(html.indexOf('data-warp="edge"')).toBeGreaterThan(-1);
    expect(html.indexOf('data-warp="edge"')).toBeLessThan(html.indexOf("<use"));
  });

  it("story 5: the Warp colour is black while it is null, and the saved colour once set", async () => {
    const d = await make(alice, "loom");
    await postSettings(alice, d.id, { warpShown: "true" });
    expect(new Set(warpsIn(await cardHtml(alice, d.id)).map((w) => w.stroke))).toEqual(new Set(["#000000"]));
    await postSettings(alice, d.id, { warpHex: "#C0392B" });
    expect(new Set(warpsIn(await cardHtml(alice, d.id)).map((w) => w.stroke))).toEqual(new Set(["#c0392b"]));
  });

  it("story 20: a downsampled preview draws only the two Edge warps (4 columns, 200 rows: step 5, 1 preview column)", async () => {
    const d = await make(alice, "loom", { cols: 4, rows: 200 });
    await postSettings(alice, d.id, { warpShown: "true" });
    expect(warpsIn(await cardHtml(alice, d.id)).map((w) => w.kind)).toEqual(["edge", "edge"]);
  });

  it("near miss: a preview that is one step above 48 on the long side is downsampled (49 rows), 48 rows is not", async () => {
    const full = await make(alice, "loom", { cols: 4, rows: 48 });
    const down = await make(alice, "loom", { cols: 4, rows: 49 });
    for (const d of [full, down]) await postSettings(alice, d.id, { warpShown: "true" });
    expect(warpsIn(await cardHtml(alice, full.id)).length).toBe(5);
    expect(warpsIn(await cardHtml(alice, down.id)).map((w) => w.kind)).toEqual(["edge", "edge"]);
  });

  it("a one-column loom at step 1 has two Warps, both Edge warps", async () => {
    const d = await make(alice, "loom", { cols: 1, rows: 5 });
    await postSettings(alice, d.id, { warpShown: "true" });
    expect(warpsIn(await cardHtml(alice, d.id)).map((w) => w.kind)).toEqual(["edge", "edge"]);
  });
});

describe("story 12, 14: default markup is unchanged and other stitches ignore the settings", () => {
  it("story 12: a loom Design with Warps off draws no Warp, whatever its colour", async () => {
    const d = await make(alice, "loom");
    await postSettings(alice, d.id, { warpHex: "#ff0000" });
    const html = await cardHtml(alice, d.id);
    expect(html).not.toContain("data-warp");
    expect(html).not.toContain("#ff0000");
  });

  it("story 12: the band's viewBox is the grid's own while Warps are off, and grows only when they are on", async () => {
    const d = await make(alice, "loom"); // 6 rows x 27 wide, 4 cols x 20 high
    expect(await cardHtml(alice, d.id)).toContain('viewBox="0 0 162 80"');
    await postSettings(alice, d.id, { warpShown: "true" });
    expect(await cardHtml(alice, d.id)).not.toContain('viewBox="0 0 162 80"');
  });

  for (const stitch of ["peyote", "brick", "stringing"] as const) {
    it(`story 14: a ${stitch} card has no Warps and the same markup as before`, async () => {
      const d = await make(alice, stitch);
      const before = await cardHtml(alice, d.id);
      await postSettings(alice, d.id, { warpShown: "true", warpHex: "#ff0000", loomEnding: "cone" });
      const after = await cardHtml(alice, d.id);
      expect(after).not.toContain("data-warp");
      expect(after.replace(/design-preview-[\w-]+/g, "id")).toBe(before.replace(/design-preview-[\w-]+/g, "id"));
    });
  }
});

describe("user isolation: another user's Design is never changed or listed", () => {
  it("user B's settings post on user A's Design is a 404 and changes nothing; B's list never holds it", async () => {
    const d = await make(alice, "loom");
    expect(await postSettings(bob, d.id, { warpShown: "true", warpHex: "#ff0000" })).toBe(404);
    expect(await summaryOf(alice, d.id)).toMatchObject({ warpShown: false, warpHex: null });
    const { designs } = await bob.inv.designs.list(designFilterSchema.parse({}));
    expect(designs.map((x) => x.id)).not.toContain(d.id);
  });
});

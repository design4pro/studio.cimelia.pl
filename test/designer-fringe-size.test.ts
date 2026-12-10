/**
 * The size of a brick Design with Fringe, as the card and the Materials panel show it (spec #137, ticket #148; "Row count
 * shown for a brick Design with Fringe": the body's rows, and the Fringe as its number of strands). The list card is fed
 * by the design service as the `/designs` loader does, the panel is rendered with react-dom/server, as in
 * designer-drop-label.test.ts. The spec has user stories, not numbered decisions: titles name the story they cover.
 */
import { env } from "cloudflare:workers";
import i18next from "i18next";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { MemoryRouter } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";
import { DesignCard } from "~/components/designer/design-card";
import { StatsPanel } from "~/components/designer/stats-panel";
import { createGrid } from "~/lib/beading/grid";
import { designBeadGeometry } from "~/lib/beading/sizing";
import { designStats } from "~/lib/beading/stats";
import { designCreateSchema, designFilterSchema } from "~/lib/schemas";
import resources from "~/locales";
import { createDb } from "~/server/db/client";
import { user } from "~/server/db/schema";
import { inventory } from "~/server/inventory";

const db = createDb(env.DB);

async function makeUser(prefix: string) {
  const id = `${prefix}-${crypto.randomUUID()}`;
  await db
    .insert(user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  return { id, inv: inventory(db, id) };
}

async function i18nFor(lng: "en" | "pl") {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ resources, lng, fallbackLng: "en", interpolation: { escapeValue: false } });
  return i18n;
}

/** Visible text of rendered HTML: tags dropped, React's text separators and entities undone, spaces collapsed. */
function text(html: string) {
  return html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

describe("story 36: the design card shows a brick Design's body rows and its Fringe strands", () => {
  let alice: Awaited<ReturnType<typeof makeUser>>;
  const ids: Record<string, string> = {};
  beforeAll(async () => {
    alice = await makeUser("fringe-card");
    for (const [key, cols, fringeRows] of [
      ["fringe", 5, 2],
      ["plain", 5, 0],
      ["twelve", 12, 3],
      ["four", 4, 3],
      ["twentyOne", 21, 1],
      ["twentyTwo", 22, 1],
    ] as const) {
      const made = await alice.inv.designs.create(designCreateSchema.parse({ name: key, stitch: "brick", bead: "cyl-11", cols, rows: 6 }));
      if (fringeRows) {
        await alice.inv.designs.save(made.id, {
          revision: made.revision,
          cols,
          rows: 6,
          fringeRows,
          grid: ".".repeat(cols * 6),
          mask: null,
          palette: [],
        } as never);
      }
      ids[key] = made.id;
    }
  });

  async function card(id: string, lng: "en" | "pl" = "en") {
    const i18n = await i18nFor(lng);
    const [summary] = (await alice.inv.designs.list(designFilterSchema.parse({}))).designs.filter((d) => d.id === id);
    const noop = () => {};
    return text(
      renderToString(
        createElement(
          MemoryRouter,
          null,
          createElement(I18nextProvider, { i18n }, createElement(DesignCard, { design: summary, onDuplicate: noop, onDelete: noop })),
        ),
      ),
    );
  }

  it("5 columns, 6 rows of which 2 are Fringe: 4 body rows and 5 strands", async () => {
    expect(await card(ids.fringe)).toContain("5 × 4 + 5 strands");
  });

  it("near miss: the same size with no Fringe shows its 6 rows and no strands", async () => {
    const plain = await card(ids.plain);

    expect(plain).toContain("5 × 6");
    expect(plain).not.toMatch(/strand/i);
  });

  it("pl: the strands take the Polish plural of the count (2-4 frędzle, 5 and more frędzli; 1 frędzel is in the panel test)", async () => {
    expect(await card(ids.four, "pl")).toContain("4 × 3 + 4 frędzle");
    expect(await card(ids.fringe, "pl")).toContain("5 × 4 + 5 frędzli");
    expect(await card(ids.twelve, "pl")).toContain("12 × 3 + 12 frędzli");
  });

  it("pl near miss: 21 is many (21 frędzli, not frędzel) and 22 is few (22 frędzle), 4 is not 5", async () => {
    const twentyOne = await card(ids.twentyOne, "pl");
    const twentyTwo = await card(ids.twentyTwo, "pl");

    expect(twentyOne).toContain("21 × 5 + 21 frędzli");
    expect(twentyOne).not.toContain("frędzel");
    expect(twentyTwo).toContain("22 × 5 + 22 frędzle");
    expect(twentyTwo).not.toContain("frędzli");
    expect(await card(ids.four, "pl")).not.toContain("frędzli");
    expect(await card(ids.fringe, "pl")).not.toContain("frędzle ");
  });
});

describe("story 36: the Materials panel shows the same size", () => {
  async function materials(fringeRows: number, lng: "en" | "pl" = "en", cols = 5) {
    const i18n = await i18nFor(lng);
    const rows = 6;
    const stats = designStats({
      stitch: "brick",
      fringeRows,
      cord: null,
      cols,
      rows,
      claspMm: null,
      grid: createGrid(cols, rows),
      design: designBeadGeometry({ beadSize: "11/0", beadShape: "cylinder" }),
      palette: [],
    });
    return text(
      renderToString(
        createElement(
          I18nextProvider,
          { i18n },
          createElement(StatsPanel, {
            stats,
            palette: [],
            stitch: "brick",
            cols,
            rows,
            fringeRows,
            design: { beadSize: "11/0", beadShape: "cylinder" },
          }),
        ),
      ),
    );
  }

  it("shows the body rows and the strands", async () => {
    expect(await materials(2)).toContain("5 × 4 + 5 strands");
    expect(await materials(2, "pl")).toContain("5 × 4 + 5 frędzli");
  });

  it("pl: the panel takes the Polish plural of the count (1 frędzel, 2 and 4 frędzle, 5 frędzli)", async () => {
    expect(await materials(2, "pl", 1)).toContain("1 × 4 + 1 frędzel");
    expect(await materials(2, "pl", 2)).toContain("2 × 4 + 2 frędzle");
    expect(await materials(2, "pl", 4)).toContain("4 × 4 + 4 frędzle");
    expect(await materials(2, "pl", 5)).toContain("5 × 4 + 5 frędzli");
    expect(await materials(2, "pl", 4)).not.toContain("frędzli");
  });

  it("near miss: with no Fringe it shows the rows alone", async () => {
    const plain = await materials(0);

    expect(plain).toContain("5 × 6");
    expect(plain).not.toMatch(/strand/i);
  });
});

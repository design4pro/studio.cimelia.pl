/**
 * The Drop count shown with the stitch (spec #137, ticket #143; ADR 0010): "Peyote stitch, 2-drop" on the design card, in
 * the editor's Materials panel and on the Print page cover, so a 2-drop design is told from a 1-drop one at a glance. A
 * 1-drop design reads as before (no "1-drop"). The list card is fed by the design service as the `/designs` loader does;
 * the panel and the cover are rendered with react-dom/server, as in designer-card-length.test.ts and print-charts.test.ts.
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
import { PrintSheet, type PrintDesign } from "~/components/print/print-sheet";
import { createGrid } from "~/lib/beading/grid";
import { designBeadGeometry } from "~/lib/beading/sizing";
import { designStats } from "~/lib/beading/stats";
import type { PrintSection } from "~/lib/beading/print-sections";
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

const EN = { drop2: "Peyote stitch, 2-drop", drop3: "Peyote stitch, 3-drop", plain: "Peyote stitch" };
const PL = { drop2: "Ścieg peyote, nabieranie po 2", plain: "Ścieg peyote" };

describe("decision 8: the Drop count shows with the stitch on the design card", () => {
  let alice: Awaited<ReturnType<typeof makeUser>>;
  const ids: Record<string, string> = {};
  beforeAll(async () => {
    alice = await makeUser("drop-card");
    for (const drop of [1, 2, 3]) {
      const made = await alice.inv.designs.create(
        designCreateSchema.parse({ name: `Card ${drop}`, stitch: "peyote", bead: "cyl-11", cols: 12, rows: 10, drop }),
      );
      ids[`d${drop}`] = made.id;
    }
    ids.loom = (
      await alice.inv.designs.create(designCreateSchema.parse({ name: "Card loom", stitch: "loom", bead: "cyl-11", cols: 12, rows: 10 }))
    ).id;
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

  it("a 2-drop and a 3-drop peyote design name their Drop count after the stitch", async () => {
    expect(await card(ids.d2)).toContain(EN.drop2);
    expect(await card(ids.d3)).toContain(EN.drop3);
  });

  it("a 2-drop brick design names its Drop count after the stitch as well", async () => {
    const made = await alice.inv.designs.create(
      designCreateSchema.parse({ name: "Card brick", stitch: "brick", bead: "cyl-11", cols: 12, rows: 10, drop: 2 }),
    );
    expect(await card(made.id)).toContain("Brick stitch, 2-drop");
  });

  it("near miss: a 1-drop design reads as before, with no Drop count, and so does a loom design", async () => {
    const one = await card(ids.d1);
    expect(one).toContain(`${EN.plain} ·`);
    expect(one).not.toMatch(/drop/i);
    expect(await card(ids.loom)).not.toMatch(/drop/i);
  });

  it("pl: the card names the Drop count in Polish, and a 1-drop card stays as before", async () => {
    expect(await card(ids.d2, "pl")).toContain(PL.drop2);
    const one = await card(ids.d1, "pl");
    expect(one).toContain(PL.plain);
    expect(one).not.toContain("nabieranie");
  });
});

describe("decision 8: the Drop count shows with the stitch in the Materials panel", () => {
  async function materials(stitch: "peyote" | "loom", drop: number, lng: "en" | "pl" = "en") {
    const i18n = await i18nFor(lng);
    const cols = 12;
    const rows = 10;
    const stats = designStats({
      stitch,
      drop,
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
            stitch,
            drop,
            cols,
            rows,
            design: { beadSize: "11/0", beadShape: "cylinder" },
          }),
        ),
      ),
    );
  }

  it("2-drop and 3-drop peyote name the stitch with the Drop count", async () => {
    expect(await materials("peyote", 2)).toContain(EN.drop2);
    expect(await materials("peyote", 3)).toContain(EN.drop3);
  });

  it("near miss: 1-drop peyote and a loom design show no Drop count", async () => {
    expect(await materials("peyote", 1)).not.toMatch(/drop/i);
    expect(await materials("loom", 1)).not.toMatch(/drop/i);
  });

  it("pl: the Polish Materials panel has the Drop count too", async () => {
    expect(await materials("peyote", 2, "pl")).toContain(PL.drop2);
    expect(await materials("peyote", 1, "pl")).not.toContain("nabieranie");
  });
});

describe("decision 8: the Drop count shows with the stitch on the Print page cover", () => {
  const NONE: Record<PrintSection, boolean> = { cover: false, colour: false, symbol: false, legend: false, words: false, thread: false };

  function printDesign(stitch: PrintDesign["stitch"], drop: number): PrintDesign {
    const cols = 12;
    const rows = 4;
    return {
      id: "d1",
      name: "Cover test",
      stitch,
      cols,
      rows,
      drop,
      grid: ".".repeat(cols * rows),
      beadSize: "11/0",
      beadShape: "cylinder",
      cord: null,
      claspMm: null,
      palette: [{ symbol: "A", hex: "#c0392b", label: "Red", code: null, beadsPerGram: null, lengthMm: null }],
    };
  }

  async function cover(d: PrintDesign, lng: "en" | "pl" = "en") {
    const i18n = await i18nFor(lng);
    return text(
      renderToString(
        createElement(
          I18nextProvider,
          { i18n },
          createElement(PrintSheet, {
            design: d,
            legend: [],
            corner: "top-left",
            method: null,
            sections: { ...NONE, cover: true },
            paper: "a4",
            colourway: null,
          }),
        ),
      ),
    );
  }

  it("a 2-drop and a 3-drop peyote cover name the Drop count after the stitch", async () => {
    expect(await cover(printDesign("peyote", 2))).toContain(`Stitch ${EN.drop2}`);
    expect(await cover(printDesign("peyote", 3))).toContain(`Stitch ${EN.drop3}`);
  });

  it("near miss: a 1-drop peyote cover and a loom cover read as before", async () => {
    const one = await cover(printDesign("peyote", 1));
    expect(one).toContain(`Stitch ${EN.plain} Bead`);
    expect(one).not.toMatch(/drop/i);
    expect(await cover(printDesign("loom", 1))).not.toMatch(/drop/i);
  });

  it("pl: the Polish cover names the Drop count", async () => {
    expect(await cover(printDesign("peyote", 2), "pl")).toContain(`Technika ${PL.drop2}`);
    expect(await cover(printDesign("peyote", 1), "pl")).not.toContain("nabieranie");
  });
});

/**
 * Row 3 of the 3a smoke run (plan docs/plans/beadbrush-parity-phase-3a.md §5 G2/G5, §6 row 3): the list card and the
 * Materials panel show the same finished length, to 0.1 cm (chief's decision, 2026-12-04, after the 3a.10 run saw
 * card ≈ 17.5 cm against summary ≈ 17.6 cm for the wrist-mode peyote).
 *
 * D1 integration through public seams: the design service stores the design and lists it (DesignSummary, what the
 * `/designs` loader hands the card); the card and the Materials panel (`StatsPanel`, fed by `designStats` as the
 * editor does) are rendered to HTML with react-dom/server. Expected text "17.6" is the plan's worked example
 * (§3.6: peyote, wrist 16, ease 1.5, clasp 10, 10 columns → 103 grid rows, 175.6 mm finished), not recomputed.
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

/** The "≈ … cm" numbers in the text, in order (the decimal is "." in en and "," in pl). */
const cmValues = (t: string) => [...t.matchAll(/≈\s*([\d\s.,]+?)\s*cm/g)].map((m) => m[1].trim());

/** Wrist mode, peyote, Cylinder 11/0, 10 columns: what the new-design form posts (rows 103 = 206 peyote rows). */
const wristPeyote = (extra: Record<string, unknown> = {}) =>
  designCreateSchema.parse({ name: "Wrist peyote", stitch: "peyote", bead: "cyl-11", cols: 10, rows: 103, claspMm: "10", ...extra });

async function renderBoth(owner: Awaited<ReturnType<typeof makeUser>>, designId: string, lng: "en" | "pl") {
  const i18n = await i18nFor(lng);
  const [summary] = (await owner.inv.designs.list(designFilterSchema.parse({}))).designs.filter((d) => d.id === designId);
  const doc = await owner.inv.designs.get(designId);
  const noop = () => {};
  const card = renderToString(
    createElement(
      MemoryRouter,
      null,
      createElement(I18nextProvider, { i18n }, createElement(DesignCard, { design: summary, onDuplicate: noop, onDelete: noop })),
    ),
  );
  // The editor's stats call (design-editor.tsx): empty grid, no palette, the design bead's geometry (designBeadGeometry, as the loader gives it).
  const grid = { cols: doc.cols, rows: doc.rows, cells: new Int8Array(doc.cols * doc.rows).fill(-1) };
  const stats = designStats({
    stitch: "peyote",
    cord: doc.cord,
    cols: doc.cols,
    rows: doc.rows,
    claspMm: doc.claspMm,
    grid: grid as never,
    design: designBeadGeometry({ beadSize: doc.beadSize, beadShape: doc.beadShape as never }),
    palette: [],
  });
  const materials = renderToString(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(StatsPanel, {
        stats,
        palette: [],
        stitch: "peyote",
        cols: doc.cols,
        rows: doc.rows,
        design: { beadSize: "11/0", beadShape: "cylinder" },
      }),
    ),
  );
  return { card: text(card), materials: text(materials) };
}

describe("list card and Materials show the same finished length (row 3, 0.1 cm)", () => {
  let alice: Awaited<ReturnType<typeof makeUser>>;
  let id: string;
  beforeAll(async () => {
    alice = await makeUser("card-len");
    id = (await alice.inv.designs.create(wristPeyote())).id;
  });

  it("wrist-mode peyote (175.6 mm): card shows ≈ 17.6 cm, the same string as Materials' finished length", async () => {
    const { card, materials } = await renderBoth(alice, id, "en");
    expect(card).toContain("10 × 206");
    expect(cmValues(card)).toEqual(["17.6"]);
    // Materials: finished first, beadwork second (165.6 mm → 16.6), then the thread total.
    expect(cmValues(materials).slice(0, 2)).toEqual(["17.6", "16.6"]);
    expect(cmValues(card)[0]).toBe(cmValues(materials)[0]);
    // Near miss: the old 0.5 cm rounding gave 17.5, which must not appear.
    expect(card).not.toContain("17.5");
  });

  it("pl: the card uses the locale's decimal comma, the same as Materials (17,6)", async () => {
    const { card, materials } = await renderBoth(alice, id, "pl");
    expect(cmValues(card)).toEqual(["17,6"]);
    expect(cmValues(materials)[0]).toBe("17,6");
  });

  it("a second wrist length (rows 99: 158.4 + 0.8 + clasp 10 = 169.2 mm) shows ≈ 16.9 cm on both", async () => {
    const d = await alice.inv.designs.create(wristPeyote({ name: "Other", rows: 99 }));
    const { card, materials } = await renderBoth(alice, d.id, "en");
    expect(cmValues(card)).toEqual(["16.9"]);
    expect(cmValues(materials)[0]).toBe("16.9");
  });
});

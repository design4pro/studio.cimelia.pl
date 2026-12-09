/**
 * The Design card thumbnail draws a 2- or 3-drop peyote or brick Design with its Stitch groups (ADR 0010, spec #137).
 * Pure: `buildPaths` is the geometry behind the SVG. Round beads (r = 7): a bead box is shrunk by GAP 2 + r 7 = 9 on every
 * side, so a bead at drawing position (x, y) starts its path at `M(x+9) (y+9)`. Peyote beads are 28 wide (along the band)
 * and 20 high; brick beads are 20 wide and 28 high; half a bead is 14.
 */
import { env } from "cloudflare:workers";
import i18next from "i18next";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { MemoryRouter } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";
import { DesignCard } from "~/components/designer/design-card";
import { buildPaths } from "~/components/designer/design-preview";
import { type Preview, makePreview, previewDrop } from "~/lib/beading/preview";
import { designCreateSchema, designFilterSchema } from "~/lib/schemas";
import resources from "~/locales";
import { createDb } from "~/server/db/client";
import { user } from "~/server/db/schema";
import { inventory } from "~/server/inventory";

const ROUND = 7;
const INSET = 9;

/** One colour, every cell filled: `cols` x `rows` beads. */
function solid(cols: number, rows: number): Preview {
  return { cols, rows, cells: "0".repeat(cols * rows), colors: ["#ff0000"] };
}

/** Drawing position (x, y) of every bead of the first colour's path, in cell order. */
function positions(preview: Preview, stitch: "peyote" | "brick", groupCells: number) {
  const { paths } = buildPaths(preview, stitch, ROUND, groupCells);
  const d = paths[0]?.d ?? "";
  return [...d.matchAll(/M(\d+) (\d+)/g)].map((m) => [Number(m[1]) - INSET, Number(m[2]) - INSET]);
}

describe("DesignPreview geometry: brick Stitch groups", () => {
  it("decision 12: a 2-drop brick preview draws odd rows half a Stitch group (28) further across", () => {
    // Rows are drawn side by side (x = 20 per row); the odd row sits one bead (half of 2 x 28) further down.
    expect(positions(solid(2, 2), "brick", 2)).toEqual([
      [0, 0],
      [0, 28],
      [20, 28],
      [20, 56],
    ]);
  });

  it("decision 12: a 3-drop brick preview draws odd rows 42 further across", () => {
    expect(positions(solid(3, 2), "brick", 3)).toEqual([
      [0, 0],
      [0, 28],
      [0, 56],
      [20, 42],
      [20, 70],
      [20, 98],
    ]);
  });

  it("decision 12: drop 1 keeps the half bead (14) offset of 1-drop brick", () => {
    expect(positions(solid(2, 3), "brick", 1)).toEqual([
      [0, 0],
      [0, 28],
      [20, 14],
      [20, 42],
      [40, 0],
      [40, 28],
    ]);
  });

  it("decision 12: the height gains the offset only when there is an odd row (near miss: one row is straight)", () => {
    expect(buildPaths(solid(4, 2), "brick", ROUND, 2)).toMatchObject({ width: 2 * 20, height: 4 * 28 + 28 });
    expect(buildPaths(solid(4, 1), "brick", ROUND, 2)).toMatchObject({ width: 20, height: 4 * 28 });
  });
});

describe("DesignPreview geometry: peyote Stitch groups", () => {
  it("decision 10: a 2-drop peyote preview staggers by group of 2 columns, not by every column", () => {
    // 4 columns, 1 row. Columns are drawn down (y = 20 per column); groups {0,1} and {2,3}; the odd group sits 14 further along (x).
    expect(positions(solid(4, 1), "peyote", 2)).toEqual([
      [0, 0],
      [0, 20],
      [14, 40],
      [14, 60],
    ]);
  });

  it("decision 10: a 3-drop peyote preview staggers the second group of 3 columns", () => {
    expect(positions(solid(6, 1), "peyote", 3)).toEqual([
      [0, 0],
      [0, 20],
      [0, 40],
      [14, 60],
      [14, 80],
      [14, 100],
    ]);
  });

  it("decision 10: drop 1 keeps the one-column stagger of 1-drop peyote", () => {
    expect(positions(solid(3, 1), "peyote", 1)).toEqual([
      [0, 0],
      [14, 20],
      [0, 40],
    ]);
  });

  it("decision 10: the width gains the half bead only when there is an odd group (near miss: one group alone is straight)", () => {
    // 4 beads of 28 along the band, plus 14 for the odd group; the height is 3 columns of 20.
    expect(buildPaths(solid(3, 4), "peyote", ROUND, 2)).toMatchObject({ width: 4 * 28 + 14, height: 3 * 20 });
    // Two columns are one group of a 2-drop: nothing is staggered, so no half bead is added.
    expect(buildPaths(solid(2, 4), "peyote", ROUND, 2)).toMatchObject({ width: 4 * 28, height: 2 * 20 });
  });
});

describe("previewDrop: the Drop count in preview cells", () => {
  // `makePreview` takes a block of `step` x `step` beads per preview cell, step = ceil(long side / 48).
  it("decision 10: a grid of at most 48 on the long side is not downsampled, so the Drop count is kept", () => {
    expect(previewDrop(2, 20, 48)).toBe(2);
    expect(previewDrop(3, 48, 12)).toBe(3);
    expect(previewDrop(1, 20, 48)).toBe(1);
  });

  it("decision 10: a downsampled grid shows the Drop count in preview cells, rounded, never below 1", () => {
    // 49 long: step 2, so a 3-drop group is 1.5 cells (2) and a 2-drop group is 1 cell.
    expect(previewDrop(3, 12, 49)).toBe(2);
    expect(previewDrop(2, 12, 49)).toBe(1);
    // 97 long: step 3, a cell is as wide as the biggest group.
    expect(previewDrop(3, 12, 97)).toBe(1);
    expect(previewDrop(1, 12, 200)).toBe(1);
  });

  it("decision 10: the long side decides, in either direction", () => {
    expect(previewDrop(3, 49, 12)).toBe(2);
    expect(previewDrop(3, 12, 49)).toBe(2);
  });
});

/**
 * What a caller does: a real grid -> `makePreview` -> `previewDrop(design.drop, ...)` -> `buildPaths`. A caller that
 * forgets to pass `groupCells` (or passes `design.drop` instead) draws the 1-drop stagger and fails here.
 */
function drawn(stitch: "peyote" | "brick", cols: number, rows: number, designDrop: number) {
  const grid = { cols, rows, cells: new Int8Array(cols * rows).fill(0) };
  const preview = makePreview(grid, [{ hex: "#ff0000" }]);
  const groupCells = previewDrop(designDrop, cols, rows);
  return { preview, groupCells, at: positions(preview, stitch, groupCells) };
}

/** x of each bead along the first preview row (peyote), the y of the first bead of each preview row (brick). */
const peyoteXs = (d: ReturnType<typeof drawn>) => d.at.slice(0, d.preview.cols).map(([x]) => x);
const brickYs = (d: ReturnType<typeof drawn>) => Array.from({ length: d.preview.rows }, (_, k) => d.at[k * d.preview.cols][1]);

describe("DesignPreview wiring: grid -> makePreview -> previewDrop -> buildPaths", () => {
  it("decision 10: a 2- and a 3-drop peyote grid at step 1 stagger by its group, unlike the 1-drop drawing", () => {
    const one = drawn("peyote", 12, 6, 1);
    const two = drawn("peyote", 12, 6, 2);
    const three = drawn("peyote", 12, 6, 3);
    expect(two.preview.cols).toBe(12); // step 1: not downsampled
    expect(peyoteXs(one).slice(0, 6)).toEqual([0, 14, 0, 14, 0, 14]);
    expect(peyoteXs(two).slice(0, 6)).toEqual([0, 0, 14, 14, 0, 0]);
    expect(peyoteXs(three).slice(0, 6)).toEqual([0, 0, 0, 14, 14, 14]);
    expect(peyoteXs(two)).not.toEqual(peyoteXs(one));
    expect(peyoteXs(three)).not.toEqual(peyoteXs(one));
  });

  it("decision 12: a 2- and a 3-drop brick grid at step 1 offset odd rows by its group, unlike the 1-drop drawing", () => {
    expect(brickYs(drawn("brick", 12, 4, 1))).toEqual([0, 14, 0, 14]);
    expect(brickYs(drawn("brick", 12, 4, 2))).toEqual([0, 28, 0, 28]);
    expect(brickYs(drawn("brick", 12, 4, 3))).toEqual([0, 42, 0, 42]);
  });

  it("decision 10: a downsampled peyote grid (49 wide, step 2) staggers by the converted group, 3-drop -> 2 cells", () => {
    const three = drawn("peyote", 49, 12, 3);
    expect(three.preview.cols).toBe(25);
    expect(three.groupCells).toBe(2);
    expect(peyoteXs(three).slice(0, 8)).toEqual([0, 0, 14, 14, 0, 0, 14, 14]);
    // 2-drop is one cell at step 2: the same drawing as 1-drop (near miss: it must not take the 2-cell stagger).
    const two = drawn("peyote", 49, 12, 2);
    expect(two.groupCells).toBe(1);
    expect(peyoteXs(two)).toEqual(peyoteXs(drawn("peyote", 49, 12, 1)));
    expect(peyoteXs(two)).not.toEqual(peyoteXs(three));
  });

  it("decision 12: a downsampled brick grid (49 wide, step 2) offsets by the converted group, 3-drop -> 2 cells (28)", () => {
    const three = drawn("brick", 49, 12, 3);
    expect(three.preview.rows).toBe(6);
    expect(brickYs(three)).toEqual([0, 28, 0, 28, 0, 28]);
    // Near misses: neither the undownsampled 42 nor the 1-drop 14.
    expect(brickYs(three)).not.toEqual(brickYs(drawn("brick", 12, 6, 3)));
    expect(brickYs(three)).not.toEqual(brickYs(drawn("brick", 49, 12, 1)));
    expect(brickYs(drawn("brick", 49, 12, 2))).toEqual(brickYs(drawn("brick", 49, 12, 1)));
  });
});

describe("DesignCard thumbnail follows design.drop", () => {
  const db = createDb(env.DB);
  let summary: Awaited<ReturnType<ReturnType<typeof inventory>["designs"]["list"]>>["designs"][number];

  beforeAll(async () => {
    const id = `card-drop-${crypto.randomUUID()}`;
    await db
      .insert(user)
      .values({ id, name: id, email: `${id}@example.com` })
      .onConflictDoNothing();
    const inv = inventory(db, id);
    const created = await inv.designs.create(
      designCreateSchema.parse({ name: "Drop card", stitch: "peyote", bead: "cyl-11", cols: 12, rows: 12 }),
    );
    summary = (await inv.designs.list(designFilterSchema.parse({}))).designs.filter((d) => d.id === created.id)[0];
  });

  /** The thumbnail's path data: what changes when the Stitch groups do (the rest of the card does not depend on drop). */
  async function thumbnail(drop: number) {
    const i18n = i18next.createInstance();
    await i18n.use(initReactI18next).init({ resources, lng: "en", fallbackLng: "en", interpolation: { escapeValue: false } });
    const html = renderToString(
      createElement(
        MemoryRouter,
        null,
        createElement(
          I18nextProvider,
          { i18n },
          createElement(DesignCard, { design: { ...summary, drop }, onDuplicate: () => {}, onDelete: () => {} }),
        ),
      ),
    );
    return [...html.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).filter((d) => d.startsWith("M"));
  }

  it("decisions 10, 12: the card's SVG differs between design.drop 1 and 2, and is stable for the same drop", async () => {
    const one = await thumbnail(1);
    expect(one.length).toBeGreaterThan(0);
    expect(await thumbnail(2)).not.toEqual(one);
    expect(await thumbnail(1)).toEqual(one);
  });
});

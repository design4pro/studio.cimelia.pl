/**
 * Print page charts (spec #42, ticket #49; seam: the sheet's rendered markup): the Colour chart and the Symbol chart
 * drawn as SVG, one block per printed page. `PrintSheet` is rendered to HTML with react-dom/server, as the list card
 * is in designer-card-length.test.ts. The positions themselves are proved in beading-print-chart.test.ts; this file
 * proves what is drawn from them: the block count, the colours and symbols, the ruler and row numbers, the toggles.
 *
 * Expected counts are literals: a loom 10 × 130 with the 11/0 cylinder bead (Delica, H 1.3 × D 1.6 mm) prints 26 rows a page on A4
 * (5 pages) and 24 on Letter (6 pages), worked in beading-print-pages.test.ts.
 *
 * Spec stories covered (#42): 31 (Colour chart in the palette colours), 32 (Symbol chart with each colour's symbol),
 * 34 (ruler and row numbers on every block), 35 (every cell once), 40 and 41 (toggles), 42 (paper), 43 (no stock),
 * 46 (every stitch), 54 and 55 (en and pl).
 */
import i18next from "i18next";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { describe, expect, it } from "vitest";
import { PrintSheet, type PrintDesign } from "~/components/print/print-sheet";
import { chartPages } from "~/lib/beading/print-pages";
import type { Paper, PrintSection } from "~/lib/beading/print-sections";
import { designBeadGeometry } from "~/lib/beading/sizing";
import { stitchLayout } from "~/lib/beading/stitches";
import resources from "~/locales";

const PALETTE = [
  { symbol: "A", hex: "#c0392b", label: "Red", code: null, beadsPerGram: null, lengthMm: null },
  { symbol: "B", hex: "#2980b9", label: "Blue", code: null, beadsPerGram: null, lengthMm: null },
];

/** Cells alternate A, B; with `empty`, every cell whose index is a multiple of 3 is left empty. */
function design(stitch: PrintDesign["stitch"], cols: number, rows: number, empty = false): PrintDesign {
  const grid = Array.from({ length: cols * rows }, (_, i) => (empty && i % 3 === 0 ? "." : String(i % 2))).join("");
  return {
    id: "d1",
    name: "Test design",
    stitch,
    cols,
    rows,
    drop: 1,
    fringeRows: 0,
    grid,
    beadSize: "11/0",
    beadShape: "cylinder",
    cord: null,
    claspMm: null,
    palette: PALETTE,
  };
}

const NONE: Record<PrintSection, boolean> = { cover: false, colour: false, symbol: false, legend: false, words: false, thread: false };

async function render(d: PrintDesign, on: PrintSection[], opts: { paper?: Paper; lng?: "en" | "pl" } = {}) {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ resources, lng: opts.lng ?? "en", fallbackLng: "en", interpolation: { escapeValue: false } });
  const sections = { ...NONE, ...Object.fromEntries(on.map((s) => [s, true])) };
  return renderToString(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(PrintSheet, { design: d, legend: [], corner: "top-left", sections, paper: opts.paper ?? "a4" }),
    ),
  );
}

/** The page blocks of the html, one string each. */
const blocksOf = (html: string) => html.split('data-slot="chart-block"').slice(1);
const textsOf = (html: string) => [...html.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
const count = (html: string, needle: string) => html.split(needle).length - 1;

describe("Colour chart", () => {
  it("story 31 and 35: one block per page, filled with the palette's colours, and no symbols on it", async () => {
    const html = await render(design("loom", 10, 130), ["colour"]);
    const blocks = blocksOf(html);
    expect(blocks).toHaveLength(5);
    for (const b of blocks) {
      expect(count(b, 'fill="#c0392b"'), "one path for the red beads").toBe(1);
      expect(count(b, 'fill="#2980b9"'), "one path for the blue beads").toBe(1);
      expect(textsOf(b).filter((t) => t === "A" || t === "B")).toEqual([]);
    }
    expect(html).not.toContain("Symbol chart");
  });

  it("story 31: empty cells are drawn as an outline only, never filled", async () => {
    const html = await render(design("loom", 6, 4, true), ["colour"]);
    // 24 cells, 8 of them empty (indices 0, 3 ... 21): 16 painted rectangles in the two colour paths, 24 in the outline.
    const [block] = blocksOf(html);
    const rects = (re: RegExp) => [...block.matchAll(re)].reduce((n, m) => n + count(m[1], "z"), 0);
    expect(rects(/<path[^>]*fill="#[0-9a-f]{6}"[^>]*d="([^"]*)"/g) + rects(/<path[^>]*d="([^"]*)"[^>]*fill="#[0-9a-f]{6}"/g)).toBe(16);
    expect(rects(/<path[^>]*fill="none"[^>]*d="([^"]*)"/g) + rects(/<path[^>]*d="([^"]*)"[^>]*fill="none"/g)).toBe(24);
  });
});

describe("Symbol chart", () => {
  it("story 32: each painted cell shows its colour's symbol, and nothing is filled with a colour", async () => {
    const html = await render(design("loom", 10, 130), ["symbol"]);
    const blocks = blocksOf(html);
    expect(blocks).toHaveLength(5);
    const symbols = blocks.flatMap(textsOf).filter((t) => t === "A" || t === "B");
    expect(symbols.filter((t) => t === "A")).toHaveLength(650);
    expect(symbols.filter((t) => t === "B")).toHaveLength(650);
    expect(html).not.toContain("#c0392b");
    expect(html).not.toContain("Colour chart");
  });

  it("near miss: an empty cell has no symbol", async () => {
    const html = await render(design("loom", 6, 4, true), ["symbol"]);
    // 24 cells, 8 empty: 16 symbols (indices not a multiple of 3: A for even, B for odd).
    expect(textsOf(html).filter((t) => t === "A" || t === "B")).toHaveLength(16);
  });
});

describe("ten-bead guide lines", () => {
  const guides = (b: string) => count(b, 'data-guide="');
  // (The positions are proved in beading-print-chart.test.ts; this proves the sheet draws what printChart says.)

  it("a loom block draws one heavier line per guide of printChart, in one path each way", async () => {
    // 11 columns (bead box 8 mm, the cap): one column guide, after column 10. 130 rows on 5 pages of 26: 2, 3, 2, 3, 2 row
    // guides (rows 10, 20 | 30, 40, 50 | 60, 70 | 80, 90, 100 | 110, 120).
    const blocks = blocksOf(await render(design("loom", 11, 130), ["colour"]));
    expect(blocks.map((b) => count(b, 'data-guide="columns"'))).toEqual([1, 1, 1, 1, 1]);
    expect(blocks.map((b) => count(b, 'data-guide="rows"'))).toEqual([1, 1, 1, 1, 1]);
    expect(blocks.map((b) => [...b.matchAll(/data-guide="columns"[^>]* d="([^"]*)"/g)].reduce((n, m) => n + count(m[1], "M"), 0))).toEqual([
      1, 1, 1, 1, 1,
    ]);
    expect(blocks.map((b) => [...b.matchAll(/data-guide="rows"[^>]* d="([^"]*)"/g)].reduce((n, m) => n + count(m[1], "M"), 0))).toEqual([
      2, 3, 2, 3, 2,
    ]);
  });

  it("near miss: peyote has column lines only and brick row lines only", async () => {
    const peyote = await render(design("peyote", 24, 30), ["colour"]);
    expect(count(peyote, 'data-guide="columns"')).toBeGreaterThan(0);
    expect(count(peyote, 'data-guide="rows"')).toBe(0);
    const brick = await render(design("brick", 24, 30), ["colour"]);
    expect(count(brick, 'data-guide="rows"')).toBeGreaterThan(0);
    expect(count(brick, 'data-guide="columns"')).toBe(0);
  });

  it("near miss: a chart with fewer than eleven columns and rows has none", async () => {
    expect(guides(await render(design("loom", 10, 10), ["colour"]))).toBe(0);
  });

  it("the Symbol chart has them too", async () => {
    // 24 × 30: two pages (28 rows a page); the first has row guides after rows 10 and 20, both have column guides.
    const html = await render(design("loom", 24, 30), ["symbol"]);
    expect(count(html, 'data-guide="columns"')).toBe(2);
    expect(count(html, 'data-guide="rows"')).toBe(1);
  });
});

describe("page blocks", () => {
  it("story 34: every block has the column ruler and its own row numbers, counted from the top of the chart", async () => {
    const html = await render(design("loom", 10, 130), ["colour"]);
    const blocks = blocksOf(html);
    blocks.forEach((b, p) => {
      const labels = textsOf(b);
      expect(labels.slice(0, 10), `block ${p} ruler`).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
      expect(labels.slice(10), `block ${p} row numbers`).toEqual(Array.from({ length: 26 }, (_, k) => String(p * 26 + k + 1)));
    });
  });

  it("story 34: the header names the design, the chart, the rows and the page", async () => {
    const [, second] = blocksOf(await render(design("loom", 10, 130), ["colour"]));
    expect(second).toContain("Test design");
    expect(second).toContain("Colour chart");
    expect(second).toContain("Rows 27–52");
    expect(second).toContain("Page 2 of 5");
  });

  it("story 54: pl has its own words for the same header", async () => {
    const [, second] = blocksOf(await render(design("loom", 10, 130), ["colour"], { lng: "pl" }));
    expect(second).toContain("Schemat kolorowy");
    expect(second).toContain("Rzędy 27–52");
    expect(second).toContain("Strona 2 z 5");
  });

  it("story 42: Letter paper holds fewer rows a page, so the same design takes 6 blocks, not 5", async () => {
    expect(blocksOf(await render(design("loom", 10, 130), ["colour"], { paper: "letter" }))).toHaveLength(6);
  });

  it("story 36: a block's SVG is as wide as the page's chart box: 10 beads of 8 mm and the 8 mm row-number gutter", async () => {
    const [block] = blocksOf(await render(design("loom", 10, 130), ["colour"]));
    expect(block).toContain('width="88mm"');
  });

  it("story 40: chart toggles are independent: both on gives both charts, each with its own blocks", async () => {
    const html = await render(design("loom", 10, 130), ["colour", "symbol"]);
    expect(count(html, 'data-slot="chart-block"')).toBe(10);
    expect(html.indexOf("Colour chart")).toBeLessThan(html.indexOf("Symbol chart"));
  });

  it("story 43: the charts show no stock, item or shortfall words", async () => {
    const html = await render(design("loom", 10, 130), ["colour", "symbol"]);
    expect(html).not.toMatch(/stock|shortfall|short of/i);
  });
});

describe("e2e/tests/print.spec.ts expectations", () => {
  it("the e2e's tall loom (10 × 130, round 11/0) is 6 pages on A4 and 7 on Letter, by chartPages", () => {
    const { beadW, beadH } = designBeadGeometry("round-11");
    const layout = stitchLayout({ stitch: "loom", cols: 10, rows: 130, beadW, beadH });
    expect(chartPages({ layout, paper: "a4" }).pages).toHaveLength(6);
    expect(chartPages({ layout, paper: "letter" }).pages).toHaveLength(7);
  });
});

describe("story 46: every stitch", () => {
  it("peyote and brick draw every cell once, with the stagger as drawn positions", async () => {
    for (const stitch of ["peyote", "brick"] as const) {
      const html = await render(design(stitch, 8, 12), ["symbol"]);
      expect(
        textsOf(html).filter((t) => t === "A" || t === "B"),
        stitch,
      ).toHaveLength(96);
    }
  });

  it("peyote: odd columns are drawn lower than even ones (the symbols of cells 0 and 1 have different y)", async () => {
    const html = await render(design("peyote", 8, 12), ["symbol"]);
    const ys = [...html.matchAll(/<text[^>]*\by="([\d.]+)"[^>]*>(A|B)<\/text>/g)].map((m) => Number(m[1]));
    // Cell 0 (A, even column) and cell 1 (B, odd column) sit in the same grid row.
    expect(ys[1] - ys[0]).toBeGreaterThan(0);
  });

  it("stringing: drawn as a strand in lines, headed by the beads it holds", async () => {
    const html = await render(design("stringing", 1, 100), ["colour"]);
    const [block] = blocksOf(html);
    expect(blocksOf(html)).toHaveLength(1);
    expect(block).toContain("Beads 1–100");
    // 100 beads in lines of 40: the ruler counts 40 places (every 2nd or 5th number is shown) and the gutter numbers the lines' first beads.
    expect(textsOf(block)).toContain("81");
  });
});

/**
 * Stats, preview and palette symbols (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.5, §3.6;
 * §6 "test/beading-stats.test.ts"; acceptance A6). Pure modules.
 */
import { describe, expect, it } from "vitest";
import { createGrid, type Grid } from "~/lib/beading/grid";
import { NO_COLOR_HEX, nextSymbol, SYMBOLS } from "~/lib/beading/palette";
import { makePreview } from "~/lib/beading/preview";
import { designStats } from "~/lib/beading/stats";

function gridOf(cols: number, rows: number, cells: number[]): Grid {
  const g = createGrid(cols, rows);
  cells.forEach((v, i) => (g.cells[i] = v));
  return g;
}
const filled = (cols: number, rows: number, counts: number[]) => {
  const cells: number[] = [];
  counts.forEach((n, color) => cells.push(...new Array(n).fill(color)));
  while (cells.length < cols * rows) cells.push(-1);
  return gridOf(cols, rows, cells);
};

type PaletteStat = Parameters<typeof designStats>[0]["palette"][number];
const entry = (p: Partial<PaletteStat> = {}): PaletteStat => ({ beadsPerGram: null, lengthMm: null, stock: null, ...p });

const loom = (grid: Grid, palette: PaletteStat[], claspMm: number | null = 10) =>
  designStats({ stitch: "loom", cord: null, cols: grid.cols, rows: grid.rows, claspMm, grid, design: { beadW: 1.43, beadH: 2.1 }, palette });

describe("designStats: counts and grams (A6)", () => {
  it("counts each colour and gives grams from its beads per gram (rounded to 0.1 g)", () => {
    const s = loom(filled(10, 10, [50, 30, 3]), [entry({ beadsPerGram: 100 }), entry({ beadsPerGram: 100 }), entry({ beadsPerGram: null })]);
    expect(s.colors.map((c) => c.count)).toEqual([50, 30, 3]);
    expect(s.colors.map((c) => c.index)).toEqual([0, 1, 2]);
    expect(s.colors[0].grams).toBeCloseTo(0.5, 9);
    expect(s.colors[1].grams).toBeCloseTo(0.3, 9);
    expect(s.colors[2].grams).toBeNull();
    expect(s.totalBeads).toBe(83);
  });

  it("totalGrams is the sum when every used colour has beads per gram", () => {
    const s = loom(filled(10, 10, [50, 30]), [entry({ beadsPerGram: 100 }), entry({ beadsPerGram: 100 })]);
    expect(s.totalGrams).toBeCloseTo(0.8, 9);
  });

  it("an unused colour counts 0 beads", () => {
    const s = loom(filled(4, 1, [2]), [entry({ beadsPerGram: 100 }), entry({ beadsPerGram: 100 })]);
    expect(s.colors[1].count).toBe(0);
  });
});

describe("designStats: stock against need (A6)", () => {
  const grams = (quantity: number) => ({ quantity, unit: "g", archived: false });
  const pcs = (quantity: number) => ({ quantity, unit: "pcs", archived: false });
  // 50 beads at 100 per gram = 0.5 g.
  const need = (stock: PaletteStat["stock"], beadsPerGram: number | null = 100) =>
    loom(filled(10, 10, [50]), [entry({ beadsPerGram, stock })]).colors[0];

  it("grams item exactly equal to the need is ok; 0.1 g less is short (near miss)", () => {
    expect(need(grams(0.5)).stockState).toBe("ok");
    expect(need(grams(0.4)).stockState).toBe("short");
    expect(need(grams(10)).stockState).toBe("ok");
  });

  it("pieces item compares bead counts: 50 for 50 is ok, 49 is short", () => {
    expect(need(pcs(50)).stockState).toBe("ok");
    expect(need(pcs(49)).stockState).toBe("short");
  });

  it("pieces item needs no beads per gram", () => {
    expect(need(pcs(50), null).stockState).toBe("ok");
  });

  it("beads per gram unknown: grams null and a gram item is 'unknown'", () => {
    const c = need(grams(100), null);
    expect(c.grams).toBeNull();
    expect(c.stockState).toBe("unknown");
  });

  it("no linked item, or any other unit, is 'unknown'", () => {
    expect(need(null).stockState).toBe("unknown");
    expect(need({ quantity: 100, unit: "m", archived: false }).stockState).toBe("unknown");
  });

  it("the stock is passed through", () => {
    expect(need(grams(3)).stock).toMatchObject({ quantity: 3, unit: "g", archived: false });
  });
});

describe("designStats: lengths", () => {
  it("loom: beadwork = rows x beadH (D), width = cols x beadW (H), finished = beadwork + clasp", () => {
    const s = loom(createGrid(10, 50), [], 10);
    expect(s.beadworkLengthMm).toBeCloseTo(50 * 2.1, 6);
    expect(s.widthMm).toBeCloseTo(10 * 1.43, 6);
    expect(s.finishedLengthMm).toBeCloseTo(50 * 2.1 + 10, 6);
  });

  it("a null clasp counts as 0", () => {
    const s = loom(createGrid(10, 50), [], null);
    expect(s.finishedLengthMm).toBeCloseTo(s.beadworkLengthMm, 9);
  });

  it("stringing: sums each colour's own H, the design's H for the rest, and skips empty cells", () => {
    // Beads: colour 0 (own H 2.0), empty, colour 1 (no H -> design's 1.5), colour 1, empty.
    const grid = gridOf(1, 5, [0, -1, 1, 1, -1]);
    const s = designStats({
      stitch: "stringing",
      cord: "wire",
      cols: 1,
      rows: 5,
      claspMm: 10,
      grid,
      design: { beadW: 1.5, beadH: 2.2 },
      palette: [entry({ lengthMm: 2.0 }), entry({ lengthMm: null })],
    });
    expect(s.beadworkLengthMm).toBeCloseTo(2.0 + 1.5 + 1.5, 9);
    expect(s.finishedLengthMm).toBeCloseTo(15, 9);
    expect(s.totalBeads).toBe(3);
    expect(s.thread.kind).toBe("wire");
  });

  it("a new stringing design has length 0 and a finished length equal to the clasp", () => {
    const s = designStats({
      stitch: "stringing",
      cord: "elastic",
      cols: 1,
      rows: 40,
      claspMm: 10,
      grid: createGrid(1, 40),
      design: { beadW: 1.5, beadH: 2.2 },
      palette: [],
    });
    expect(s.beadworkLengthMm).toBe(0);
    expect(s.finishedLengthMm).toBe(10);
  });

  it("includes the loom thread estimate for the same sizes", () => {
    const s = loom(createGrid(10, 79), []);
    expect(s.thread.kind).toBe("loom");
    expect(s.thread.warps?.count).toBe(11);
  });
});

describe("makePreview", () => {
  it("a 150 x 200 grid gives at most 48 cells on the long side", () => {
    const p = makePreview(createGrid(150, 200), []);
    expect(Math.max(p.cols, p.rows)).toBeLessThanOrEqual(48);
    expect(p.cols).toBeGreaterThan(0);
    expect(p.cells).toHaveLength(p.cols * p.rows);
  });

  it("a small grid is not scaled up", () => {
    const p = makePreview(gridOf(3, 2, [0, 1, -1, -1, 0, 1]), [{ hex: "#ff0000" }, { hex: "#00ff00" }]);
    expect(p).toMatchObject({ cols: 3, rows: 2, cells: "01..01" });
  });

  it("blocks: one coloured cell in an empty block shows the colour; an all-empty block stays empty; the most common colour wins", () => {
    // 4 x 4 grid, max 2 -> 2 x 2 blocks of 2 x 2 cells.
    // Block TL: one cell of colour 1, rest empty. Block TR: all empty.
    // Block BL: three of colour 2, one of colour 0. Block BR: all colour 0.
    const g = gridOf(4, 4, [
      1, -1, -1, -1,
      -1, -1, -1, -1,
      2, 2, 0, 0,
      0, 2, 0, 0,
    ]);
    const colors = [{ hex: "#000000" }, { hex: "#111111" }, { hex: "#222222" }];
    const p = makePreview(g, colors, 2);
    expect(p).toMatchObject({ cols: 2, rows: 2, cells: "1.20" });
    expect(p.colors).toEqual(["#000000", "#111111", "#222222"]);
  });
});

describe("palette symbols (§3.5)", () => {
  it("62 unique symbols, without I, O, l and o (near misses: J, P, k, p are in)", () => {
    expect(SYMBOLS).toHaveLength(62);
    expect(new Set(SYMBOLS).size).toBe(62);
    for (const s of ["I", "O", "l", "o", "0", "1"]) expect(SYMBOLS, s).not.toContain(s);
    for (const s of ["J", "P", "k", "p", "2", "9", "+", "&"]) expect(SYMBOLS, s).toContain(s);
  });

  it("nextSymbol gives the first unused symbol, and null when all 62 are used", () => {
    expect(nextSymbol([])).toBe("A");
    expect(nextSymbol(["A", "C"])).toBe("B");
    expect(nextSymbol(["a"])).toBe("A"); // case matters: "a" is another symbol
    expect(nextSymbol(SYMBOLS)).toBeNull();
    expect(nextSymbol(SYMBOLS.slice(0, 61))).toBe(SYMBOLS[61]);
  });

  it("NO_COLOR_HEX is the grey of §3.5", () => {
    expect(NO_COLOR_HEX).toBe("#9ca3af");
  });
});

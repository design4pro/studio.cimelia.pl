/**
 * Stats, preview and palette symbols (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.5, §3.6;
 * §6 "test/beading-stats.test.ts"; acceptance A6). Pure modules.
 */
import { describe, expect, it } from "vitest";
import { createGrid, type Grid } from "~/lib/beading/grid";
import { NO_COLOR_HEX, nextSymbol, SYMBOLS } from "~/lib/beading/palette";
import { makePreview } from "~/lib/beading/preview";
import { designStats } from "~/lib/beading/stats";
import { threadEstimate } from "~/lib/beading/thread";

function gridOf(cols: number, rows: number, cells: number[]): Grid {
  const g = createGrid(cols, rows);
  cells.forEach((v, i) => {
    g.cells[i] = v;
  });
  return g;
}
const filled = (cols: number, rows: number, counts: number[]) => {
  const cells: number[] = [];
  counts.forEach((n, color) => {
    cells.push(...new Array(n).fill(color));
  });
  while (cells.length < cols * rows) cells.push(-1);
  return gridOf(cols, rows, cells);
};

type PaletteStat = Parameters<typeof designStats>[0]["palette"][number];
const entry = (p: Partial<PaletteStat> = {}): PaletteStat => ({ beadsPerGram: null, lengthMm: null, stock: null, ...p });

const loom = (grid: Grid, palette: PaletteStat[], claspMm: number | null = 10) =>
  designStats({
    stitch: "loom",
    cord: null,
    cols: grid.cols,
    rows: grid.rows,
    claspMm,
    grid,
    design: { beadW: 1.43, beadH: 2.1 },
    palette,
  });

describe("designStats: counts and grams (A6)", () => {
  it("counts each colour and gives grams from its beads per gram (rounded to 0.1 g)", () => {
    const s = loom(filled(10, 10, [50, 30, 3]), [
      entry({ beadsPerGram: 100 }),
      entry({ beadsPerGram: 100 }),
      entry({ beadsPerGram: null }),
    ]);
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

  // The entries of one Bead share its linked item.
  const states = (counts: number[], stocks: PaletteStat["stock"][]) =>
    loom(
      filled(10, 10, counts),
      stocks.map((stock) => entry({ beadsPerGram: 100, stock })),
    ).colors.map((c) => c.stockState);

  it("spec #105 story 29: entries of one Bead are compared with their summed need, so one stock never covers two", () => {
    const g = { itemId: "i1", ...grams(0.5) };
    expect(states([30, 30], [g, g])).toEqual(["short", "short"]);
    const p = { itemId: "i1", ...pcs(59) };
    expect(states([30, 30], [p, p])).toEqual(["short", "short"]);
    const enough = { itemId: "i1", ...pcs(60) };
    expect(states([30, 30], [enough, enough])).toEqual(["ok", "ok"]);
  });

  it("spec #105 story 29: grams come from the summed count, as in the materials", () => {
    // 28 beads are 0.3 g; 14 and 14 rounded apart would give 0.2 g.
    const g = { itemId: "i1", ...grams(0.2) };
    expect(states([14, 14], [g, g])).toEqual(["short", "short"]);
  });

  it("near miss: two Beads with their own items are compared apart", () => {
    expect(
      states(
        [30, 30],
        [
          { itemId: "i1", ...grams(0.5) },
          { itemId: "i2", ...grams(0.5) },
        ],
      ),
    ).toEqual(["ok", "ok"]);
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
    const g = gridOf(4, 4, [1, -1, -1, -1, -1, -1, -1, -1, 2, 2, 0, 0, 0, 2, 0, 0]);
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

// ─── Phase 3a (plan docs/plans/beadbrush-parity-phase-3a.md §3.6; §6 "test/beading-stats.test.ts"; G5, G6) ──
// Written red first in step 3a.2. Cylinder 11/0: H (beadW) 1.3 mm, D (beadH) 1.6 mm.
describe("designStats: peyote and brick sizes (3a)", () => {
  const stats = (stitch: "peyote" | "brick", cols: number, rows: number) =>
    designStats({
      stitch,
      cord: null,
      cols,
      rows,
      claspMm: 10,
      grid: createGrid(cols, rows),
      design: { beadW: 1.3, beadH: 1.6 },
      palette: [],
    });

  it("peyote 10 × 10: beadwork rows·D + D/2 = 16.8 mm, width cols·H = 13 mm, finished + clasp", () => {
    const s = stats("peyote", 10, 10);
    expect(s.beadworkLengthMm).toBeCloseTo(16.8, 9);
    expect(s.widthMm).toBeCloseTo(13, 9);
    expect(s.finishedLengthMm).toBeCloseTo(26.8, 9);
  });

  it("brick 10 × 10: beadwork rows·H = 13 mm, width cols·D + D/2 = 16.8 mm", () => {
    const s = stats("brick", 10, 10);
    expect(s.beadworkLengthMm).toBeCloseTo(13, 9);
    expect(s.widthMm).toBeCloseTo(16.8, 9);
  });

  it("near miss: brick with one row has no half-bead in the width (10 × 1 → 16 mm)", () => {
    expect(stats("brick", 10, 1).widthMm).toBeCloseTo(16, 9);
  });

  it("peyote and brick get a needle thread estimate", () => {
    expect(stats("peyote", 10, 10).thread.kind).toBe("needle");
    expect(stats("brick", 10, 10).thread.kind).toBe("needle");
  });

  // Spec #137, ticket #142 (story 19, D12): the finished width of a brick design holds the stagger drop·D/2.
  it("decision D12: a 2-drop brick 10 × 10 is cols·D + 2·D/2 = 17.6 mm wide, a 3-drop one 18.4 mm; the length stays rows·H", () => {
    const withDrop = (drop: number | undefined, rows = 10) =>
      designStats({
        stitch: "brick",
        cord: null,
        cols: 10,
        rows,
        drop,
        claspMm: 10,
        grid: createGrid(10, rows),
        design: { beadW: 1.3, beadH: 1.6 },
        palette: [],
      });
    expect(withDrop(2).widthMm).toBeCloseTo(17.6, 9);
    expect(withDrop(3).widthMm).toBeCloseTo(18.4, 9);
    expect(withDrop(2).beadworkLengthMm).toBeCloseTo(13, 9);
    // near miss: no Drop count is 1-drop, and one row has no stagger at any Drop count
    expect(withDrop(undefined).widthMm).toBeCloseTo(16.8, 9);
    expect(withDrop(3, 1).widthMm).toBeCloseTo(16, 9);
  });
});

describe("threadEstimate: needle (peyote, brick; 3a §3.6 examples)", () => {
  it("peyote 40 rows, width 13 mm → 155 cm, 1 thread", () => {
    const t = threadEstimate({ stitch: "peyote", cord: null, cols: 10, rows: 40, beadworkLengthMm: 64.8, widthMm: 13 });
    expect(t).toMatchObject({ kind: "needle", threads: 1, totalCm: 155 });
    expect(t.warps).toBeUndefined();
    expect(t.weftCm).toBeUndefined();
  });

  it("brick 50 rows, width 21 mm → 160 cm, 1 thread", () => {
    const t = threadEstimate({ stitch: "brick", cord: null, cols: 13, rows: 50, beadworkLengthMm: 65, widthMm: 21 });
    expect(t).toMatchObject({ kind: "needle", threads: 1, totalCm: 160 });
  });

  it("peyote 100 rows, width 13 mm → 405 cm, 3 threads (1.5 m working lengths)", () => {
    const t = threadEstimate({ stitch: "peyote", cord: null, cols: 10, rows: 100, beadworkLengthMm: 160.8, widthMm: 13 });
    expect(t).toMatchObject({ kind: "needle", threads: 3, totalCm: 405 });
  });

  it("near miss: peyote counts 2·rows − 1 passes, brick counts rows (same rows and width differ)", () => {
    // peyote 40 × 13: 79 passes → 1232.4 mm → 155 cm; brick 40 × 13: 40 passes → 624 mm → (624 + 300) / 10 = 92.4 → 95 cm
    expect(threadEstimate({ stitch: "brick", cord: null, cols: 10, rows: 40, beadworkLengthMm: 52, widthMm: 13 }).totalCm).toBe(95);
  });

  it("loom and stringing are unchanged", () => {
    expect(threadEstimate({ stitch: "loom", cord: null, cols: 10, rows: 79, beadworkLengthMm: 165.9, widthMm: 14.3 }).kind).toBe("loom");
    expect(threadEstimate({ stitch: "stringing", cord: "wire", cols: 1, rows: 115, beadworkLengthMm: 165, widthMm: 2.1 })).toMatchObject({
      kind: "wire",
      totalCm: 40,
    });
  });
});

// Spec #137, ticket #143: the Drop count changes how a design is drawn and read, not what it is made of or how big it is.
describe("designStats: N-drop peyote (decision 19, ADR 0010)", () => {
  // Cylinder 11/0 (H 1.3 mm, D 1.6 mm), 12 × 10, 70 red and 30 blue beads, 100 beads per gram.
  const nDrop = (drop: number, cols = 12, rows = 10) =>
    designStats({
      stitch: "peyote",
      drop,
      cord: null,
      cols,
      rows,
      claspMm: 10,
      grid: filled(cols, rows, [Math.min(70, cols * rows), 30]),
      design: { beadW: 1.3, beadH: 1.6 },
      palette: [entry({ beadsPerGram: 100 }), entry({ beadsPerGram: 100 })],
    });

  it("decision 19: finished size, bead count and grams of a 2- and 3-drop design are the 1-drop numbers", () => {
    for (const drop of [1, 2, 3]) {
      const s = nDrop(drop);
      expect(s.beadworkLengthMm, `${drop}-drop length`).toBeCloseTo(16.8, 9);
      expect(s.widthMm, `${drop}-drop width`).toBeCloseTo(15.6, 9);
      expect(s.finishedLengthMm, `${drop}-drop finished`).toBeCloseTo(26.8, 9);
      expect(s.totalBeads, `${drop}-drop beads`).toBe(100);
      expect(s.totalGrams, `${drop}-drop grams`).toBe(1);
      expect(s.colors.map((c) => c.count)).toEqual([70, 30]);
    }
  });

  it("decision 19: the thread estimate does not change with the Drop count", () => {
    const one = nDrop(1).thread;
    expect(one.kind).toBe("needle");
    expect(nDrop(2).thread).toEqual(one);
    expect(nDrop(3).thread).toEqual(one);
  });

  it("near miss: a bigger grid still changes the numbers, so the equality above is not a constant", () => {
    expect(nDrop(2, 12, 20).beadworkLengthMm).toBeCloseTo(32.8, 9);
    expect(nDrop(2, 18, 10).widthMm).toBeCloseTo(23.4, 9);
    expect(nDrop(2, 12, 20).thread.totalCm).toBeGreaterThan(nDrop(2).thread.totalCm);
  });
});

// ─── Brick Fringe (spec #137 ticket #147, claim D14) ─────────────────────────────────────────────────
// A Fringe bead is a grid cell: it counts in the bead list and the grams, and the finished length includes its rows.
describe("decision D14: stats include the Fringe", () => {
  const brick = (grid: Grid, fringeRows: number | undefined, claspMm: number | null = 10) =>
    designStats({
      stitch: "brick",
      cord: null,
      cols: grid.cols,
      rows: grid.rows,
      fringeRows,
      claspMm,
      grid,
      design: { beadW: 1.3, beadH: 1.6 },
      palette: [entry({ beadsPerGram: 100 }), entry({ beadsPerGram: 50 })],
    });

  it("4 × 5 with 2 Fringe rows, 12 body beads of colour 0 and 8 Fringe beads of colour 1: counts, grams and the length of all 5 rows", () => {
    const grid = gridOf(4, 5, [...new Array(12).fill(0), ...new Array(8).fill(1)]);
    const s = brick(grid, 2);
    expect(s.colors.map((c) => c.count)).toEqual([12, 8]);
    expect(s.totalBeads).toBe(20);
    expect(s.colors[1].grams).toBeCloseTo(0.2, 9); // 8 beads at 50 per gram = 0.16 g, rounded to 0.1 g
    expect(s.colors[0].grams).toBeCloseTo(0.1, 9); // 12 beads at 100 per gram = 0.12 g
    expect(s.totalGrams).toBeCloseTo(0.3, 9);
    expect(s.beadworkLengthMm).toBeCloseTo(6.5, 9);
    expect(s.finishedLengthMm).toBeCloseTo(16.5, 9);
    expect(s.widthMm).toBeCloseTo(7.2, 9);
  });

  it("a Fringe is length: the same grid read as no Fringe is the same length, and the width carries the body's offset either way", () => {
    const grid = gridOf(4, 5, new Array(20).fill(0));
    expect(brick(grid, 0).beadworkLengthMm).toBeCloseTo(brick(grid, 2).beadworkLengthMm, 9);
    expect(brick(grid, undefined).widthMm).toBeCloseTo(7.2, 9);
  });

  it("near miss: a body of one row has no offset row, so the width is cols · D only (6.4 mm), while the length still counts every row", () => {
    const grid = gridOf(4, 3, new Array(12).fill(0));
    expect(brick(grid, 2).widthMm).toBeCloseTo(6.4, 9);
    expect(brick(grid, 2).beadworkLengthMm).toBeCloseTo(3.9, 9);
    // one row fewer of Fringe gives the body its second row, and the offset is back
    expect(brick(grid, 1).widthMm).toBeCloseTo(7.2, 9);
  });
});

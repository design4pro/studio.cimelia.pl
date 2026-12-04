/**
 * Word chart (plan docs/plans/beadbrush-parity-phase-3a.md §3.4; §6 "test/beading-word-chart.test.ts"; acceptance G12).
 * Pure module, written red first in step 3a.2.
 *
 * Run tests build ChartRows by hand, so they do not depend on the stitch rules. The two exact-text tests use the
 * 6 × 4 peyote seed pattern (`e2e/designer-2a-seed.mjs` mode "peyote6x4", the same grid) with the §3.3 order.
 */
import { describe, expect, it } from "vitest";
import { stitchRules, type ChartRow } from "~/lib/beading/stitches";
import { formatWordChart, wordChart, type WordChartWords } from "~/lib/beading/word-chart";

const E = -1;
const row = (rows: number[], dir: "ltr" | "rtl", cells: number[]): ChartRow => ({ rows, dir, cells: Int32Array.from(cells) });
const runs = (line: { runs: { count: number; symbol: string | null }[] }) => line.runs.map((r) => [r.count, r.symbol]);

const words: WordChartWords = {
  row: (n) => `Row ${n}`,
  rows: (from, to) => `Rows ${from}–${to}`,
  strand: "Strand",
  empty: "_ = empty cell",
};

describe("wordChart: runs along the pick-up order", () => {
  it("equal neighbours along the pick-up order merge into one run", () => {
    // cells (index → value): 0:A 1:A 2:B 3:B 4:B 5:A ; picked up 0…5
    const cells = Int8Array.from([0, 0, 1, 1, 1, 0]);
    const [line] = wordChart([row([1], "ltr", [0, 1, 2, 3, 4, 5])], cells, ["A", "B"]);
    expect(runs(line)).toEqual([[2, "A"], [3, "B"], [1, "A"]]);
    expect(line).toMatchObject({ rows: [1], dir: "ltr" });
  });

  it("runs follow the pick-up order, not the index order (near miss: index-adjacent but not pick-up-adjacent)", () => {
    // Index order would be A A B B; pick-up order 0, 2, 1, 3 gives A B A B.
    const cells = Int8Array.from([0, 0, 1, 1]);
    const [line] = wordChart([row([3], "rtl", [0, 2, 1, 3])], cells, ["A", "B"]);
    expect(runs(line)).toEqual([[1, "A"], [1, "B"], [1, "A"], [1, "B"]]);
    expect(line.dir).toBe("rtl");
  });

  it("empty cells are runs with symbol null", () => {
    const cells = Int8Array.from([0, E, E, 1]);
    const [line] = wordChart([row([1], "ltr", [0, 1, 2, 3])], cells, ["A", "B"]);
    expect(runs(line)).toEqual([[1, "A"], [2, null], [1, "B"]]);
  });

  it("a line of only empty cells is one null run", () => {
    const cells = Int8Array.from([E, E, E]);
    const [line] = wordChart([row([1], "ltr", [0, 1, 2])], cells, ["A"]);
    expect(runs(line)).toEqual([[3, null]]);
  });

  it("runs do not carry over from one line to the next", () => {
    const cells = Int8Array.from([0, 0, 0, 0]);
    const lines = wordChart([row([1], "ltr", [0, 1]), row([2], "rtl", [3, 2])], cells, ["A"]);
    expect(lines.map(runs)).toEqual([[[2, "A"]], [[2, "A"]]]);
  });

  it("one line per ChartRow, rows kept", () => {
    const cells = Int8Array.from([0, 1, 0, 1]);
    const lines = wordChart([row([1, 2], "ltr", [0, 1, 2, 3])], cells, ["A", "B"]);
    expect(lines).toHaveLength(1);
    expect(lines[0].rows).toEqual([1, 2]);
  });
});

describe("formatWordChart: text", () => {
  const legend = [
    { symbol: "A", code: "DB-0010", label: "Black", count: 34 },
    { symbol: "C", code: null, label: "Sea green", count: 12 },
  ];

  it("title, legend (with and without a code), the empty line, a blank line, then the chart; every line ends with \\n", () => {
    const text = formatWordChart(
      {
        title: "Test",
        legend,
        lines: [
          { rows: [1, 2], dir: "ltr", runs: [{ count: 3, symbol: "A" }, { count: 2, symbol: "C" }, { count: 1, symbol: null }] },
          { rows: [3], dir: "rtl", runs: [{ count: 2, symbol: "A" }, { count: 1, symbol: null }] },
        ],
      },
      words,
    );
    expect(text).toBe(
      [
        "Test",
        "A = DB-0010 Black (34)",
        "C = Sea green (12)",
        "_ = empty cell",
        "",
        "Rows 1–2 (→): 3A, 2C, 1_",
        "Row 3 (←): 2A, 1_",
        "",
      ].join("\n"),
    );
  });

  it("word chart legend omits the empty line when no cell is empty (§3.4)", () => {
    const text = formatWordChart(
      {
        title: "Full",
        legend,
        lines: [
          { rows: [1, 2], dir: "ltr", runs: [{ count: 3, symbol: "A" }, { count: 3, symbol: "C" }] },
          { rows: [3], dir: "rtl", runs: [{ count: 3, symbol: "A" }] },
        ],
      },
      words,
    );
    expect(text).toBe(["Full", "A = DB-0010 Black (34)", "C = Sea green (12)", "", "Rows 1–2 (→): 3A, 3C", "Row 3 (←): 3A", ""].join("\n"));
    expect(text).not.toContain("_ = empty cell");
  });

  it("near miss: one empty cell in the last line brings the empty line back", () => {
    const text = formatWordChart(
      {
        title: "One gap",
        legend,
        lines: [
          { rows: [1, 2], dir: "ltr", runs: [{ count: 3, symbol: "A" }, { count: 3, symbol: "C" }] },
          { rows: [3], dir: "rtl", runs: [{ count: 2, symbol: "A" }, { count: 1, symbol: null }] },
        ],
      },
      words,
    );
    expect(text.split("\n").slice(0, 5)).toEqual(["One gap", "A = DB-0010 Black (34)", "C = Sea green (12)", "_ = empty cell", ""]);
  });

  it("strand line: `Strand (→): 4A, 1B`", () => {
    const text = formatWordChart(
      { title: "S", legend: [], lines: [{ rows: [], dir: "ltr", runs: [{ count: 4, symbol: "A" }, { count: 1, symbol: "B" }] }] },
      words,
    );
    expect(text.split("\n")).toContain("Strand (→): 4A, 1B");
  });

  it("uses the words it is given (pl)", () => {
    const pl: WordChartWords = { row: (n) => `Rząd ${n}`, rows: (a, b) => `Rzędy ${a}–${b}`, strand: "Sznur", empty: "_ = puste" };
    const text = formatWordChart(
      { title: "T", legend: [], lines: [{ rows: [1, 2], dir: "rtl", runs: [{ count: 1, symbol: "A" }] }, { rows: [3], dir: "ltr", runs: [{ count: 1, symbol: "A" }] }] },
      pl,
    );
    expect(text).toContain("Rzędy 1–2 (←): 1A\n");
    expect(text).toContain("Rząd 3 (→): 1A\n");
  });
});

// ─── The 6 × 4 peyote seed pattern (e2e/designer-2a-seed.mjs "peyote6x4") ─────────────────────────────
//   k0: A A B B C C      cells  0…5
//   k1: A B B C C _      cells  6…11 (11 empty)
//   k2: C C C A A A      cells 12…17
//   k3: B B A A A A      cells 18…23
const SEED = Int8Array.from([0, 0, 1, 1, 2, 2, 0, 1, 1, 2, 2, E, 2, 2, 2, 0, 0, 0, 1, 1, 0, 0, 0, 0]);
const SEED_SYMBOLS = ["A", "B", "C"];
const SEED_LEGEND = [
  { symbol: "A", code: null, label: "Black", count: 10 },
  { symbol: "B", code: null, label: "Red", count: 6 },
  { symbol: "C", code: null, label: "Blue", count: 7 },
];
const head = ["E2E peyote 6x4", "A = Black (10)", "B = Red (6)", "C = Blue (7)", "_ = empty cell", ""];

describe("word chart of the 6 × 4 peyote seed (§3.3 order)", () => {
  const text = (corner: "bottom-left" | "top-right") =>
    formatWordChart(
      { title: "E2E peyote 6x4", legend: SEED_LEGEND, lines: wordChart(stitchRules("peyote", 6, 4).chart(corner), SEED, SEED_SYMBOLS) },
      words,
    );

  it("bottom-left: exact text", () => {
    expect(text("bottom-left")).toBe(
      [
        ...head,
        "Rows 1–2 (→): 2B, 4A",
        "Row 3 (←): 2A, 1C",
        "Row 4 (→): 2C, 1A",
        "Row 5 (←): 1_, 1C, 1B",
        "Row 6 (→): 1A, 1B, 1C",
        "Row 7 (←): 1C, 1B, 1A",
        "Row 8 (→): 1A, 1B, 1C",
        "",
      ].join("\n"),
    );
  });

  it("top-right: exact text", () => {
    expect(text("top-right")).toBe(
      [
        ...head,
        "Rows 1–2 (←): 2C, 2B, 2A",
        "Row 3 (→): 1A, 1B, 1C",
        "Row 4 (←): 1_, 1C, 1B",
        "Row 5 (→): 2C, 1A",
        "Row 6 (←): 2A, 1C",
        "Row 7 (→): 1B, 2A",
        "Row 8 (←): 2A, 1B",
        "",
      ].join("\n"),
    );
  });

  it("no line has trailing spaces", () => {
    for (const corner of ["bottom-left", "top-right"] as const)
      for (const line of text(corner).split("\n")) expect(line, `${corner}: "${line}"`).toBe(line.trimEnd());
  });
});

describe("worst case size (speed is P5, not here)", () => {
  it("a 30 × 1 000 peyote with every bead differing from its neighbour builds: 1 999 lines, 30 000 runs", () => {
    const cols = 30;
    const rows = 1000;
    const cells = new Int8Array(cols * rows);
    // Colour by (column + 2·row) % 3: neighbours along any pick-up line always differ.
    for (let i = 0; i < cells.length; i++) cells[i] = ((i % cols) + 2 * Math.floor(i / cols)) % 3;
    const lines = wordChart(stitchRules("peyote", cols, rows).chart("bottom-left"), cells, ["A", "B", "C"]);
    expect(lines).toHaveLength(1999);
    expect(lines.reduce((n, l) => n + l.runs.length, 0)).toBe(30000);
    const out = formatWordChart({ title: "Big", legend: [], lines }, words);
    expect(out.split("\n").length).toBeGreaterThan(1999);
  });
});

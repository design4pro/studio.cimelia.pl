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
  strandN: (n) => `Strand ${n}`,
  strands: (from, to) => `Strands ${from}–${to}`,
  empty: "_ = empty cell",
};

describe("wordChart: runs along the pick-up order", () => {
  it("equal neighbours along the pick-up order merge into one run", () => {
    // cells (index → value): 0:A 1:A 2:B 3:B 4:B 5:A ; picked up 0…5
    const cells = Int8Array.from([0, 0, 1, 1, 1, 0]);
    const [line] = wordChart([row([1], "ltr", [0, 1, 2, 3, 4, 5])], cells, ["A", "B"]);
    expect(runs(line)).toEqual([
      [2, "A"],
      [3, "B"],
      [1, "A"],
    ]);
    expect(line).toMatchObject({ rows: [1], dir: "ltr" });
  });

  it("runs follow the pick-up order, not the index order (near miss: index-adjacent but not pick-up-adjacent)", () => {
    // Index order would be A A B B; pick-up order 0, 2, 1, 3 gives A B A B.
    const cells = Int8Array.from([0, 0, 1, 1]);
    const [line] = wordChart([row([3], "rtl", [0, 2, 1, 3])], cells, ["A", "B"]);
    expect(runs(line)).toEqual([
      [1, "A"],
      [1, "B"],
      [1, "A"],
      [1, "B"],
    ]);
    expect(line.dir).toBe("rtl");
  });

  it("empty cells are runs with symbol null", () => {
    const cells = Int8Array.from([0, E, E, 1]);
    const [line] = wordChart([row([1], "ltr", [0, 1, 2, 3])], cells, ["A", "B"]);
    expect(runs(line)).toEqual([
      [1, "A"],
      [2, null],
      [1, "B"],
    ]);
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
          {
            rows: [1, 2],
            dir: "ltr",
            runs: [
              { count: 3, symbol: "A" },
              { count: 2, symbol: "C" },
              { count: 1, symbol: null },
            ],
          },
          {
            rows: [3],
            dir: "rtl",
            runs: [
              { count: 2, symbol: "A" },
              { count: 1, symbol: null },
            ],
          },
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
          {
            rows: [1, 2],
            dir: "ltr",
            runs: [
              { count: 3, symbol: "A" },
              { count: 3, symbol: "C" },
            ],
          },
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
          {
            rows: [1, 2],
            dir: "ltr",
            runs: [
              { count: 3, symbol: "A" },
              { count: 3, symbol: "C" },
            ],
          },
          {
            rows: [3],
            dir: "rtl",
            runs: [
              { count: 2, symbol: "A" },
              { count: 1, symbol: null },
            ],
          },
        ],
      },
      words,
    );
    expect(text.split("\n").slice(0, 5)).toEqual(["One gap", "A = DB-0010 Black (34)", "C = Sea green (12)", "_ = empty cell", ""]);
  });

  it("strand line: `Strand (→): 4A, 1B`", () => {
    const text = formatWordChart(
      {
        title: "S",
        legend: [],
        lines: [
          {
            rows: [],
            dir: "ltr",
            runs: [
              { count: 4, symbol: "A" },
              { count: 1, symbol: "B" },
            ],
          },
        ],
      },
      words,
    );
    expect(text.split("\n")).toContain("Strand (→): 4A, 1B");
  });

  it("uses the words it is given (pl)", () => {
    const pl: WordChartWords = {
      row: (n) => `Rząd ${n}`,
      rows: (a, b) => `Rzędy ${a}–${b}`,
      strand: "Sznur",
      strandN: (n) => `Nitka ${n}`,
      strands: (a, b) => `Nitki ${a}–${b}`,
      empty: "_ = puste",
    };
    const text = formatWordChart(
      {
        title: "T",
        legend: [],
        lines: [
          { rows: [1, 2], dir: "rtl", runs: [{ count: 1, symbol: "A" }] },
          { rows: [3], dir: "ltr", runs: [{ count: 1, symbol: "A" }] },
        ],
      },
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
      {
        title: "E2E peyote 6x4",
        legend: SEED_LEGEND,
        lines: wordChart(stitchRules({ stitch: "peyote", cols: 6, rows: 4 }).chart(corner), SEED, SEED_SYMBOLS),
      },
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
    const lines = wordChart(stitchRules({ stitch: "peyote", cols, rows }).chart("bottom-left"), cells, ["A", "B", "C"]);
    expect(lines).toHaveLength(1999);
    expect(lines.reduce((n, l) => n + l.runs.length, 0)).toBe(30000);
    const out = formatWordChart({ title: "Big", legend: [], lines }, words);
    expect(out.split("\n").length).toBeGreaterThan(1999);
  });
});

// ─── Design name on one line (security audit gap; rule given by the chief on 2026-12-04) ─────────────
// formatWordChart puts the name on the title line only: every run of whitespace or control characters
// (\r\n, \n, \t, U+2028, U+2029, other C0 and C1 controls) becomes one space, then the result is trimmed.
// A name that is empty after that behaves like the nameless case (title ""), which today gives an empty first line.
describe("formatWordChart: the design name stays on one line", () => {
  const LINES = [{ rows: [1], dir: "ltr" as const, runs: [{ count: 1, symbol: "A" }] }];
  const fmt = (title: string) => formatWordChart({ title, legend: [], lines: LINES }, words);
  // title, blank line, one chart line, then "" after the final "\n"
  const lines = (title: string) => fmt(title).split("\n");

  it.each([
    ["CRLF", "Evil\r\nRow 1 (→): 99Z", "Evil Row 1 (→): 99Z"],
    ["LF", "Evil\nRow 1 (→): 99Z", "Evil Row 1 (→): 99Z"],
    ["CR alone", "Evil\rRow 1 (→): 99Z", "Evil Row 1 (→): 99Z"],
    ["a run of blank lines", "a\n\n\nb", "a b"],
    ["tab", "a\tb", "a b"],
    ["U+2028 line separator", "a\u2028b", "a b"],
    ["U+2029 paragraph separator", "a\u2029b", "a b"],
    ["C0 NUL", "a\u0000b", "a b"],
    ["C0 vertical tab and form feed", "a\u000b\u000cb", "a b"],
    ["C0 unit separator U+001F", "a\u001fb", "a b"],
    ["C1 U+0080", "a\u0080b", "a b"],
    ["C1 NEL U+0085", "a\u0085b", "a b"],
    ["C1 U+009F", "a\u009fb", "a b"],
    ["mixed run of spaces and controls", "a \r\n\t\u2028 \u0085 b", "a b"],
    ["leading and trailing whitespace and controls", " \r\n\t Cuff \u2029\u0000 ", "Cuff"],
  ])("%s becomes one space and the name is trimmed", (_label, name, expected) => {
    const l = lines(name);
    expect(l).toHaveLength(4);
    expect(l).toEqual([expected, "", "Row 1 (→): 1A", ""]);
  });

  it("text injected after a newline in the name never starts a line of its own", () => {
    const injected = "Row 1 (→): 99Z";
    const l = lines(`Cuff\r\n${injected}\n_ = empty cell\u2028A = Fake (9)`);
    expect(l).toHaveLength(4);
    for (const line of l.slice(1)) {
      expect(line.startsWith(injected), line).toBe(false);
      expect(line.startsWith("_ = empty cell"), line).toBe(false);
      expect(line.startsWith("A = Fake"), line).toBe(false);
    }
    expect(l[0]).toBe(`Cuff ${injected} _ = empty cell A = Fake (9)`);
  });

  it.each([
    ["empty", ""],
    ["spaces only", "   "],
    ["controls only", "\r\n\t\u0000\u0085"],
    ["line separators only", "\u2028\u2029"],
  ])("a name that is empty after normalising (%s) gives the nameless output", (_label, name) => {
    expect(fmt(name)).toBe(fmt(""));
    expect(lines(name)).toEqual(["", "", "Row 1 (→): 1A", ""]);
  });

  it.each([
    ["<b>x</b>", "<b>x</b>"],
    ["<script>alert(1)</script>", "<script>alert(1)</script>"],
    ["&lt;b&gt; & \"q\" 'a'", "&lt;b&gt; & \"q\" 'a'"],
  ])("HTML in the name stays literal text: %s", (name, expected) => {
    expect(lines(name)).toEqual([expected, "", "Row 1 (→): 1A", ""]);
  });

  it("near miss: a plain name with single spaces and non-ASCII letters is unchanged", () => {
    expect(lines("Łańcuszek z koralików ✨ nr 2")[0]).toBe("Łańcuszek z koralików ✨ nr 2");
  });

  it("near miss: chart-like text in a one-line name stays on the title line", () => {
    expect(lines("Row 1 (→): 99Z")).toEqual(["Row 1 (→): 99Z", "", "Row 1 (→): 1A", ""]);
  });

  it("the legend and the empty-cell line still follow the normalised title, with the expected line count", () => {
    const text = formatWordChart(
      {
        title: "Two\nlines",
        legend: [{ symbol: "A", code: null, label: "Black", count: 1 }],
        lines: [
          {
            rows: [1],
            dir: "ltr",
            runs: [
              { count: 1, symbol: "A" },
              { count: 1, symbol: null },
            ],
          },
        ],
      },
      words,
    );
    expect(text.split("\n")).toEqual(["Two lines", "A = Black (1)", "_ = empty cell", "", "Row 1 (→): 1A, 1_", ""]);
  });
});

// ─── Legend labels on one line (custom colour labels are user text; same rule as the design name) ─────
// An unlabeled colour today (label "" or blank) shows only the code, or nothing, before the count:
// `A = DB-0010 (3)` with a code, `A = (3)` without. A label that is empty after normalising does the same.
describe("formatWordChart: legend labels stay on one line", () => {
  const LS = String.fromCharCode(0x2028); // written this way so the source never holds the raw character
  const LINES = [{ rows: [1], dir: "ltr" as const, runs: [{ count: 3, symbol: "A" }] }];
  const fmt = (legend: { symbol: string; code: string | null; label: string; count: number }[]) =>
    formatWordChart({ title: "T", legend, lines: LINES }, words).split("\n");

  it("a label with CRLF, LF, U+2028, a tab and HTML is one legend line, HTML literal; line count unchanged; injected text never starts a line", () => {
    const label = `Red\r\nRow 1 (→): 99Z\nB = Fake (9)${LS}<b>x</b>\t<script>alert(1)</script>`;
    const l = fmt([{ symbol: "A", code: null, label, count: 3 }]);
    expect(l).toEqual(["T", "A = Red Row 1 (→): 99Z B = Fake (9) <b>x</b> <script>alert(1)</script> (3)", "", "Row 1 (→): 3A", ""]);
    expect(l).toHaveLength(5);
    for (const line of [l[0], ...l.slice(2)]) {
      for (const injected of ["Row 1 (→): 99Z", "B = Fake", "<b>", "<script>"]) expect(line.startsWith(injected), line).toBe(false);
    }
  });

  it("with a code, the code and the one-line label share the legend line", () => {
    const l = fmt([{ symbol: "A", code: "DB-0010", label: "Sea\r\ngreen", count: 3 }]);
    expect(l).toEqual(["T", "A = DB-0010 Sea green (3)", "", "Row 1 (→): 3A", ""]);
  });

  it("a label empty after normalising falls back to the unlabeled output (with and without a code)", () => {
    for (const blank of ["\r\n", `\t${LS}\n`, String.fromCharCode(0, 0x85)]) {
      expect(fmt([{ symbol: "A", code: null, label: blank, count: 3 }])).toEqual(fmt([{ symbol: "A", code: null, label: "", count: 3 }]));
      expect(fmt([{ symbol: "A", code: null, label: blank, count: 3 }])[1]).toBe("A = (3)");
      expect(fmt([{ symbol: "A", code: "DB-0010", label: blank, count: 3 }])[1]).toBe("A = DB-0010 (3)");
    }
  });

  it("near miss: a plain one-line label is unchanged", () => {
    expect(fmt([{ symbol: "A", code: null, label: "Złoty połysk", count: 3 }])[1]).toBe("A = Złoty połysk (3)");
  });
});

// ─── Start methods (ticket #145, claim D13): the labels of the Lines ──────────────────────────────────
describe("formatWordChart: Start method labels", () => {
  const text = (title: string, legend: string[], rows: ChartRow[], cells: number[]) => {
    const lines = wordChart(rows, Int8Array.from(cells), legend);
    const entries = legend.map((symbol, v) => ({
      symbol,
      code: null,
      label: `Colour ${symbol}`,
      count: cells.filter((c) => c === v).length,
    }));
    return formatWordChart({ title, legend: entries, lines }, words).split("\n");
  };

  it("the peyote starter strip labels Row 1 and Row 2 on their own, then Row 3 on", () => {
    // 6 × 4 peyote, columns 0–2 are A and 3–5 are B.
    const cells = Array.from({ length: 24 }, (_, i) => (i % 6 < 3 ? 0 : 1));
    const chart = stitchRules({ stitch: "peyote", cols: 6, rows: 4 }).chart("bottom-left", "starter-strip");
    expect(text("Strip", ["A", "B"], chart, cells)).toEqual([
      "Strip",
      "A = Colour A (12)",
      "B = Colour B (12)",
      "",
      "Row 1 (→): 1A, 2B",
      "Row 2 (←): 1B, 2A",
      "Row 3 (→): 1A, 2B",
      "Row 4 (←): 1B, 2A",
      "Row 5 (→): 1A, 2B",
      "Row 6 (←): 1B, 2A",
      "Row 7 (→): 1A, 2B",
      "Row 8 (←): 1B, 2A",
      "",
    ]);
  });

  it("near miss: the same peyote without a method still labels 'Rows 1–2' as one line", () => {
    const cells = Array.from({ length: 24 }, () => 0);
    const chart = stitchRules({ stitch: "peyote", cols: 6, rows: 4 }).chart("bottom-left");
    expect(text("Today", ["A"], chart, cells).slice(3, 6)).toEqual(["Rows 1–2 (→): 6A", "Row 3 (←): 3A", "Row 4 (→): 3A"]);
  });

  it("the brick two-row start labels 'Rows 1–2' as one line, the beads of both rows in pick-up order", () => {
    // 5 × 3 brick, grid row k is colour k (A, B, C).
    const cells = Array.from({ length: 15 }, (_, i) => Math.floor(i / 5));
    const chart = stitchRules({ stitch: "brick", cols: 5, rows: 3 }).chart("bottom-left", "two-row");
    expect(text("Pair", ["A", "B", "C"], chart, cells)).toEqual([
      "Pair",
      "A = Colour A (5)",
      "B = Colour B (5)",
      "C = Colour C (5)",
      "",
      "Rows 1–2 (→): 1C, 1B, 1C, 1B, 1C, 1B, 1C, 1B, 1C, 1B",
      "Row 3 (←): 5A",
      "",
    ]);
  });

  it("near miss: the brick ladder still labels Row 1, Row 2 and Row 3 separately", () => {
    const cells = Array.from({ length: 15 }, (_, i) => Math.floor(i / 5));
    const chart = stitchRules({ stitch: "brick", cols: 5, rows: 3 }).chart("bottom-left", "ladder");
    expect(text("Ladder", ["A", "B", "C"], chart, cells).slice(5)).toEqual(["Row 1 (→): 5C", "Row 2 (←): 5B", "Row 3 (→): 5A", ""]);
  });
});

// ─── Brick Fringe (spec #137 ticket #147, claim D14) ─────────────────────────────────────────────────
// A 4 × 5 brick with 2 Fringe rows: the body is grid rows 0-2, the Fringe rows 3 and 4, one strand per column.
describe("decision D14: the word chart labels Fringe strands and merges identical neighbours (text only)", () => {
  const FRINGE_SYMBOLS = ["A", "B", "C"];
  /** `rows` as strings of A, B, C and `.` (empty), top row first, all the same width. */
  const grid = (rows: string[]) =>
    Int8Array.from(
      rows
        .join("")
        .split("")
        .map((ch) => (ch === "." ? E : ch.charCodeAt(0) - 65)),
    );
  const body = ["AAAA", "AAAA", "AAAA"];
  const chartOf = (fringe: string[], corner: "top-left" | "top-right" = "top-left") => {
    const rows = [...body, ...fringe];
    const cols = rows[0].length;
    return { cells: grid(rows), chart: stitchRules({ stitch: "brick", cols, rows: rows.length, fringeRows: fringe.length }).chart(corner) };
  };
  const text = (fringe: string[], corner: "top-left" | "top-right" = "top-left") => {
    const { cells, chart } = chartOf(fringe, corner);
    return formatWordChart({ title: "F", legend: [], lines: wordChart(chart, cells, FRINGE_SYMBOLS) }, words)
      .split("\n")
      .slice(2, -1);
  };

  it("wordChart gives one line per strand, numbered, read top to bottom: runs along the strand", () => {
    // columns: c0 B B, c1 B B, c2 B C, c3 C A
    const { cells, chart } = chartOf(["BBBC", "BBCA"]);
    const strands = wordChart(chart, cells, FRINGE_SYMBOLS).filter((l) => l.strands !== undefined);
    expect(strands.map((l) => l.strands)).toEqual([
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
    ]);
    expect(strands.map((l) => [l.dir, l.rows.length])).toEqual([
      ["down", 0],
      ["down", 0],
      ["down", 0],
      ["down", 0],
    ]);
    expect(strands.map(runs)).toEqual([
      [[2, "B"]],
      [[2, "B"]],
      [
        [1, "B"],
        [1, "C"],
      ],
      [
        [1, "C"],
        [1, "A"],
      ],
    ]);
  });

  it("identical neighbouring strands merge into 'Strands a–b'; the body lines come first", () => {
    expect(text(["BBBC", "BBCA"])).toEqual([
      "Row 1 (→): 4A",
      "Row 2 (←): 4A",
      "Row 3 (→): 4A",
      "Strands 1–2 (↓): 2B",
      "Strand 3 (↓): 1B, 1C",
      "Strand 4 (↓): 1C, 1A",
    ]);
  });

  it("near miss: strands that differ in one bead do not merge (2B beside 1B, 1C; and 3B beside 2B)", () => {
    // c0 B B B, c1 B B B, c2 B B ., c3 B B .  → strands 3 and 4 are one bead shorter than 1 and 2 (the empty cell ends them)
    expect(text(["BBBB", "BBBB", "BB.."]).slice(3)).toEqual(["Strands 1–2 (↓): 3B", "Strands 3–4 (↓): 2B"]);
    // c0 B B, c1 B B, c2 B C: strand 2 and 3 share their first bead only
    expect(text(["BBB.", "BBC."]).slice(3)).toEqual(["Strands 1–2 (↓): 2B", "Strand 3 (↓): 1B, 1C", "Strand 4 (↓):"]);
  });

  it("near miss: equal strands that are not neighbours stay apart (B, C, B)", () => {
    expect(text(["BCBB", "BCBB"]).slice(3)).toEqual(["Strand 1 (↓): 2B", "Strand 2 (↓): 2C", "Strands 3–4 (↓): 2B"]);
  });

  it("near miss: the same colours in another order are another strand (B then C, C then B)", () => {
    expect(text(["BCBC", "CBCB"]).slice(3)).toEqual([
      "Strand 1 (↓): 1B, 1C",
      "Strand 2 (↓): 1C, 1B",
      "Strand 3 (↓): 1B, 1C",
      "Strand 4 (↓): 1C, 1B",
    ]);
  });

  it("an empty cell ends a strand: the beads below the gap are not read, and the gap itself is not a run", () => {
    // c0 B . B: reads 1B only; c1 B B B; c2 . . B: no bead at all; c3 B B .
    expect(text(["BB.B", ".BBB", "BBB."]).slice(3)).toEqual(["Strand 1 (↓): 1B", "Strand 2 (↓): 3B", "Strand 3 (↓):", "Strand 4 (↓): 2B"]);
  });

  it("an empty cell inside the body is still a '_' run, as ever (only strands end at a gap)", () => {
    const rows = ["A.AA", "AAAA", "AAAA", "BBBB"];
    const chart = stitchRules({ stitch: "brick", cols: 4, rows: 4, fringeRows: 1 }).chart("top-left");
    const out = formatWordChart({ title: "F", legend: [], lines: wordChart(chart, grid(rows), FRINGE_SYMBOLS) }, words).split("\n");
    expect(out).toContain("Row 1 (→): 1A, 1_, 2A");
    expect(out).toContain("_ = empty cell");
  });

  it("from a right corner strands are numbered from the right and merged in that order", () => {
    // columns left to right: c0 B, c1 B, c2 C, c3 C → from top-right: strand 1 = c3 (C), 2 = c2 (C), 3 = c1 (B), 4 = c0 (B)
    expect(text(["BBCC"], "top-right").slice(3)).toEqual(["Strands 1–2 (↓): 1C", "Strands 3–4 (↓): 1B"]);
  });

  it("the empty-cell legend line is not added by a strand that ended at a gap", () => {
    const { cells, chart } = chartOf(["B.BB", "BBBB"]);
    const out = formatWordChart({ title: "F", legend: [], lines: wordChart(chart, cells, FRINGE_SYMBOLS) }, words);
    expect(out).not.toContain("_ = empty cell");
  });

  it("uses the words it is given (pl): Nitka 3, Nitki 1–2", () => {
    const pl: WordChartWords = {
      row: (n) => `Rząd ${n}`,
      rows: (a, b) => `Rzędy ${a}–${b}`,
      strand: "Sznur",
      strandN: (n) => `Nitka ${n}`,
      strands: (a, b) => `Nitki ${a}–${b}`,
      empty: "_ = puste",
    };
    const { cells, chart } = chartOf(["BBCC", "BBCC"]);
    const out = formatWordChart({ title: "F", legend: [], lines: wordChart(chart, cells, FRINGE_SYMBOLS) }, pl);
    expect(out).toContain("Nitki 1–2 (↓): 2B\n");
    expect(out).toContain("Nitki 3–4 (↓): 2C\n");
  });

  it("a stringing strand keeps its own label 'Strand' (no number)", () => {
    const text = formatWordChart({ title: "S", legend: [], lines: [{ rows: [], dir: "ltr", runs: [{ count: 2, symbol: "A" }] }] }, words);
    expect(text.split("\n")).toContain("Strand (→): 2A");
  });
});

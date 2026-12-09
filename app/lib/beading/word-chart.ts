// Word chart: the row-by-row bead list read from a start corner (plan beadbrush-parity-phase-3a §3.4). Pure.
// Built from `stitchRules(...).chart(corner)`; the editor's dialog shows it and copies the text.
import { EMPTY } from "./grid";
import { type ChartRow, readCells } from "./stitches";

/** `symbol` null = empty cells. */
export type Run = { count: number; symbol: string | null };
export type WordChartLine = {
  rows: readonly number[];
  dir: ChartRow["dir"];
  runs: Run[];
  /**
   * A Fringe strand line (brick, D14): the strand numbers it covers, [n, n] from `wordChart`, [a, b] once `mergeStrands`
   * joined identical neighbours. Absent on every other line.
   */
  strands?: readonly [from: number, to: number];
};

/**
 * One line per ChartRow; runs of equal values along the pick-up order. `symbols[v]` is palette entry v's
 * symbol. A value with no symbol (cannot happen for a decoded grid) shows as "?". A Fringe strand ends at its first
 * empty cell (D14): the runs stop there and the beads below the gap are not read.
 */
export function wordChart(rows: readonly ChartRow[], cells: Int8Array, symbols: readonly string[]): WordChartLine[] {
  const out: WordChartLine[] = [];
  for (const row of rows) {
    const runs: Run[] = [];
    let prev = 0;
    let count = 0;
    const read = readCells(row, cells);
    for (let j = 0; j < read.length; j++) {
      const v = cells[read[j]];
      if (count > 0 && v === prev) {
        count++;
        continue;
      }
      if (count > 0) runs.push(run(count, prev, symbols));
      prev = v;
      count = 1;
    }
    if (count > 0) runs.push(run(count, prev, symbols));
    out.push({ rows: row.rows, dir: row.dir, runs, ...(row.strand === undefined ? {} : { strands: [row.strand, row.strand] as const }) });
  }
  return out;
}

const sameRuns = (a: readonly Run[], b: readonly Run[]) =>
  a.length === b.length && a.every((x, i) => x.count === b[i].count && x.symbol === b[i].symbol);

/**
 * Joins Fringe strand lines that sit next to each other and have the same runs into one ("Strands 2–10"). Text only: a
 * strand is still its own Line in Bead Mode, so `wordChart` never merges. A strand that differs by one bead stays apart,
 * and so does an equal strand with another strand between.
 */
export function mergeStrands(lines: readonly WordChartLine[]): WordChartLine[] {
  const out: WordChartLine[] = [];
  for (const line of lines) {
    const last = out[out.length - 1];
    if (line.strands && last?.strands && sameRuns(last.runs, line.runs)) {
      out[out.length - 1] = { ...last, strands: [last.strands[0], line.strands[1]] };
    } else {
      out.push(line);
    }
  }
  return out;
}

function run(count: number, v: number, symbols: readonly string[]): Run {
  return { count, symbol: v === EMPTY || v < 0 ? null : (symbols[v] ?? "?") };
}

/**
 * The words the text uses, from i18n: `row(3)` "Row 3", `rows(1, 2)` "Rows 1–2", `strand` "Strand" (the stringing strand),
 * `strandN(3)` "Strand 3" and `strands(2, 10)` "Strands 2–10" (Fringe strands), `empty` "_ = empty".
 */
export type WordChartWords = {
  row(n: number): string;
  rows(from: number, to: number): string;
  strand: string;
  strandN(n: number): string;
  strands(from: number, to: number): string;
  empty: string;
};

const ARROW = { ltr: "→", rtl: "←", down: "↓" } as const;

/**
 * Runs of whitespace (`\s` includes \t, \r, \n, U+2028, U+2029 and the Unicode spaces) or C0/C1 control
 * characters (`\p{Cc}`: U+0000–001F, U+007F–009F).
 */
const NAME_BREAKS = /[\s\p{Cc}]+/gu;

/** The design name as one line: each run of whitespace or control characters becomes one space, then trimmed. */
function oneLine(name: string): string {
  return name.replace(NAME_BREAKS, " ").trim();
}

/**
 * Identical neighbouring Fringe strands are one line there ("Strands 2–10", `mergeStrands`). Plain text for the clipboard: title line (the name on one line, see `oneLine`; empty for a blank name, as
 * before), legend lines (the last one is `words.empty`, explaining `_`, only
 * when the chart has at least one empty cell), a blank line, then one line per chart line: `Rows 1–2 (→): 3A, 2B, 1_`. Legend line: `A = DB-0010 Black (34)`,
 * or `C = Sea green (12)` without a code. Every line ends with "\n"; no trailing spaces.
 */
export function formatWordChart(
  input: {
    title: string;
    legend: { symbol: string; code: string | null; label: string; count: number }[];
    lines: WordChartLine[];
  },
  words: WordChartWords,
): string {
  const out: string[] = [oneLine(input.title)];
  for (const l of input.legend) {
    // Code and label are user text (catalog bead, custom colour): one line each, like the name. Empty ones drop out.
    const name = [l.code, l.label]
      .map((s) => (s == null ? "" : oneLine(s)))
      .filter((s) => s !== "")
      .join(" ");
    out.push(`${l.symbol} = ${name ? `${name} ` : ""}(${l.count})`.trimEnd());
  }
  if (input.lines.some((line) => line.runs.some((x) => x.symbol === null))) out.push(words.empty.trimEnd());
  out.push("");
  for (const line of mergeStrands(input.lines)) {
    const r = line.rows;
    const label = line.strands
      ? line.strands[0] === line.strands[1]
        ? words.strandN(line.strands[0])
        : words.strands(line.strands[0], line.strands[1])
      : r.length === 0
        ? words.strand
        : r.length === 1
          ? words.row(r[0])
          : words.rows(r[0], r[r.length - 1]);
    const runs = line.runs.map((x) => `${x.count}${x.symbol ?? "_"}`).join(", ");
    out.push(`${label} (${ARROW[line.dir]}):${runs ? ` ${runs}` : ""}`);
  }
  return out.map((l) => `${l}\n`).join("");
}

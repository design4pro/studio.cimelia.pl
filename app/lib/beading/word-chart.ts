// Word chart: the row-by-row bead list read from a start corner (plan beadbrush-parity-phase-3a §3.4). Pure.
// Built from `stitchRules(...).chart(corner)`; the editor's dialog shows it and copies the text.
import { EMPTY } from "./grid";
import type { ChartRow } from "./stitches";

/** `symbol` null = empty cells. */
export type Run = { count: number; symbol: string | null };
export type WordChartLine = { rows: readonly number[]; dir: "ltr" | "rtl"; runs: Run[] };

/**
 * One line per ChartRow; runs of equal values along the pick-up order. `symbols[v]` is palette entry v's
 * symbol. A value with no symbol (cannot happen for a decoded grid) shows as "?".
 */
export function wordChart(rows: readonly ChartRow[], cells: Int8Array, symbols: readonly string[]): WordChartLine[] {
  const out: WordChartLine[] = [];
  for (const row of rows) {
    const runs: Run[] = [];
    let prev = 0;
    let count = 0;
    for (let j = 0; j < row.cells.length; j++) {
      const v = cells[row.cells[j]];
      if (count > 0 && v === prev) {
        count++;
        continue;
      }
      if (count > 0) runs.push(run(count, prev, symbols));
      prev = v;
      count = 1;
    }
    if (count > 0) runs.push(run(count, prev, symbols));
    out.push({ rows: row.rows, dir: row.dir, runs });
  }
  return out;
}

function run(count: number, v: number, symbols: readonly string[]): Run {
  return { count, symbol: v === EMPTY || v < 0 ? null : (symbols[v] ?? "?") };
}

/** The words the text uses, from i18n: `row(3)` "Row 3", `rows(1, 2)` "Rows 1–2", `strand` "Strand", `empty` "_ = empty". */
export type WordChartWords = { row(n: number): string; rows(from: number, to: number): string; strand: string; empty: string };

const ARROW = { ltr: "→", rtl: "←" } as const;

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
 * Plain text for the clipboard: title line (the name on one line, see `oneLine`; empty for a blank name, as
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
  for (const line of input.lines) {
    const r = line.rows;
    const label = r.length === 0 ? words.strand : r.length === 1 ? words.row(r[0]) : words.rows(r[0], r[r.length - 1]);
    const runs = line.runs.map((x) => `${x.count}${x.symbol ?? "_"}`).join(", ");
    out.push(`${label} (${ARROW[line.dir]}):${runs ? ` ${runs}` : ""}`);
  }
  return out.map((l) => `${l}\n`).join("");
}

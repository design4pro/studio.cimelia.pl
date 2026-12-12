/**
 * What "Save as stamp" sends for a Selection (issue #254, spec #247): the box of the selected beads of the Current
 * colourway, with the Design's `designRows` and `fringeRows`, so the server can tell body rows from Fringe rows.
 */
import { describe, expect, it } from "vitest";
import { decodeGrid } from "~/lib/beading/grid";
import { rectSelection, rowsSelection } from "~/lib/beading/selection";
import { stampCreateSchema } from "~/lib/schemas";
import { selectionStamp, type StampSource } from "~/lib/designer/stamp-cut";
import type { PaletteView } from "~/lib/designer/editor-state";

const custom = (symbol: string, hex: string, label = hex) => ({ kind: "custom", symbol, hex, label, bead: null }) as PaletteView;
const beadEntry = (symbol: string, beadId: string, bead: unknown = {}) =>
  ({ kind: "bead", symbol, beadId, hex: "#123456", label: "Miyuki", code: "1", bead }) as PaletteView;

const palette = [custom("A", "#ff0000", "Red"), custom("B", "#00ff00", "Green"), custom("C", "#0000ff", "Blue")];

/** `lines`: one string of grid characters per row. */
const source = (lines: string[], over: Partial<StampSource> = {}): StampSource => ({
  stitch: "loom",
  drop: 1,
  grid: decodeGrid(lines.join(""), lines[0].length, lines.length, 62)!,
  fringeRows: 0,
  palette,
  ...over,
});

const whole = (s: StampSource) => rectSelection(s.grid.cols, s.grid.rows, 0, s.grid.cols * s.grid.rows - 1);

describe("selectionStamp", () => {
  it("cuts the box of the selected beads, with only the colours they use, renumbered", () => {
    const s = source(["....", ".2..", "..0.", "...."]);

    expect(selectionStamp(s, whole(s))).toEqual({
      cut: {
        stitch: "loom",
        drop: 1,
        col: 1,
        row: 1,
        cols: 2,
        rows: 2,
        designRows: 4,
        fringeRows: 0,
        cells: "0..1",
        colors: [
          { kind: "custom", hex: "#0000ff", label: "Blue" },
          { kind: "custom", hex: "#ff0000", label: "Red" },
        ],
      },
      hexes: ["#0000ff", "#ff0000"],
      fromFringe: false,
    });
  });

  it("leaves a cell outside the Selection empty, even inside the box", () => {
    const s = source(["010", "101"]);
    const selection = new Uint8Array([1, 0, 0, 0, 0, 1]);

    const result = selectionStamp(s, selection);
    expect(result.cut).toMatchObject({ col: 0, row: 0, cols: 3, rows: 2, cells: "0....1" });
  });

  it("sends a Bead by its id, and a Palette entry whose Bead is gone as a custom colour", () => {
    const s = source(["01"], { palette: [beadEntry("A", "b1"), beadEntry("B", "gone", null)] });

    expect(selectionStamp(s, whole(s)).cut?.colors).toEqual([
      { kind: "bead", beadId: "b1" },
      { kind: "custom", hex: "#123456", label: "Miyuki" },
    ]);
  });

  it("sends designRows and fringeRows with a cut from the Fringe", () => {
    // A brick Design of 6 rows, the last 3 Fringe.
    const s = source(["0000", "0000", "0000", "..0.", "..1.", "..2."], { stitch: "brick", fringeRows: 3 });

    const result = selectionStamp(s, rectSelection(4, 6, 3 * 4, 5 * 4 + 3));
    expect(result.cut).toMatchObject({ row: 3, rows: 3, col: 2, cols: 1, designRows: 6, fringeRows: 3 });
    expect(result.fromFringe).toBe(true);
    // The schema the server parses it with takes it: the cut ends on the Design's last row, not past it.
    expect(stampCreateSchema.safeParse({ name: "x", ...result.cut }).success).toBe(true);
    // The same cut sent one row lower ends past the Design's last row, and is refused.
    const past = stampCreateSchema.safeParse({ name: "x", ...result.cut, row: 4 });
    expect(past.error?.issues.map((i) => i.message)).toContain("The cut ends below its Design");
  });

  it("refuses a Selection with no bead", () => {
    const s = source(["0.", ".."]);
    expect(selectionStamp(s, rowsSelection(2, 2, 1, 1))).toEqual({ blocked: "empty" });
  });

  it("refuses beads from both body rows and Fringe rows", () => {
    const s = source(["00", "00", "0.", "0."], { stitch: "brick", fringeRows: 2 });
    expect(selectionStamp(s, whole(s))).toEqual({ blocked: "region" });
  });

  it("judges the region by the beads: empty selected Fringe rows do not block a body cut", () => {
    const s = source(["00", "00", "..", ".."], { stitch: "brick", fringeRows: 2 });
    expect(selectionStamp(s, whole(s)).cut).toMatchObject({ row: 0, rows: 2 });
  });

  it("has nothing to cut for no Selection, or one of another grid size", () => {
    expect(selectionStamp(source(["00"]), null)).toEqual({ blocked: "empty" });
    expect(selectionStamp(source(["00"]), new Uint8Array(5).fill(1))).toEqual({ blocked: "empty" });
  });
});

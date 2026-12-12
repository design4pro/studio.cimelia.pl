/**
 * Cut, copy and paste of a Selection (issue #250, spec #247, ADR 0016): the reducer. Pure modules.
 */
import { describe, expect, it } from "vitest";
import { editorReducer, initEditor, pasteRefusal, type EditorAction, type EditorState } from "~/lib/designer/editor-state";
import { customColor, makeDoc } from "./designer-fixtures";

const run = (s: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, s);
/** The grid as one string per row: "." empty, else the palette index. */
function picture(s: EditorState): string[] {
  const { cols, rows, cells } = s.doc.grid;
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => (cells[r * cols + c] < 0 ? "." : String(cells[r * cols + c]))).join(""),
  );
}
/** A design with the given picture, `locked` marking Locked cells with "L", with the select tool in rectangle mode. */
function design(rows: string[], over: Parameters<typeof makeDoc>[0] = {}, locked?: string[]) {
  const cols = rows[0].length;
  const s = initEditor(makeDoc({ cols, rows: rows.length, palette: [customColor("A"), customColor("B", "#0000ff", "blue")], ...over }));
  const cells = Int8Array.from(rows.join(""), (ch) => (ch === "." ? -1 : Number(ch)));
  const mask = locked ? Uint8Array.from(locked.join(""), (ch) => (ch === "L" ? 1 : 0)) : null;
  return run(
    { ...s, doc: { ...s.doc, grid: { cols, rows: rows.length, cells }, mask } },
    { type: "setTool", tool: "select" },
    {
      type: "setSelectMode",
      mode: "rect",
    },
  );
}
/** Selects the rectangle between two cells given as [row, column]. */
function select(s: EditorState, a: [number, number], b: [number, number] = a): EditorState {
  const at = ([r, c]: [number, number]) => r * s.doc.grid.cols + c;
  return run(s, { type: "strokeStart", cell: at(a) }, { type: "strokeMove", cell: at(b) }, { type: "strokeEnd" });
}
const paste = (s: EditorState, atRow: number, atCol: number) => run(s, { type: "paste", atRow, atCol });

const loom = () => design(["01...", ".1...", ".....", "11111"]);

describe("copy and paste of a Selection", () => {
  it("places the beads only: a selected empty cell leaves what is under it", () => {
    const s = run(select(loom(), [0, 0], [1, 1]), { type: "copy" });
    expect(picture(paste(s, 2, 2))).toEqual(["01...", ".1...", "..01.", "11111"]);
    // The copied empty cell lands on a bead, which stays.
    expect(picture(paste(s, 3, 1))).toEqual(["01...", ".1...", ".....", "10111"]);
  });

  it("copy changes nothing and takes no undo step; a paste is one", () => {
    const before = select(loom(), [0, 0], [0, 1]);
    const copied = run(before, { type: "copy" });
    expect(picture(copied)).toEqual(picture(before));
    expect(copied.undo).toHaveLength(0);
    const pasted = paste(copied, 2, 0);
    expect(pasted.undo).toHaveLength(1);
    expect(picture(run(pasted, { type: "undo" }))).toEqual(picture(before));
  });

  it("is cut off at the right and bottom edges", () => {
    const s = run(select(loom(), [0, 0], [1, 1]), { type: "copy" });
    expect(picture(paste(s, 3, 4))).toEqual(["01...", ".1...", ".....", "11110"]);
  });

  it("leaves a Locked cell untouched", () => {
    const s = design(["01...", "....."], {}, [".....", "..L.."]);
    expect(picture(paste(run(select(s, [0, 0], [0, 1]), { type: "copy" }), 1, 2))).toEqual(["01...", "...1."]);
  });

  it("copy takes a locked bead, which copying leaves where it is", () => {
    const s = design(["01...", "....."], {}, ["L....", "....."]);
    expect(picture(paste(run(select(s, [0, 0], [0, 1]), { type: "copy" }), 1, 0))).toEqual(["01...", "01..."]);
  });

  it("a Selection with no bead keeps what was copied before: a copy of one empty cell, a cut of an empty row", () => {
    const copied = run(select(loom(), [0, 0]), { type: "copy" });
    expect(run(select(copied, [2, 2]), { type: "copy" }).clipboard).toBe(copied.clipboard);
    expect(run(select(copied, [2, 0], [2, 4]), { type: "cut" }).clipboard).toBe(copied.clipboard);
  });

  it("a copy of an empty whole row replaces what was copied before, and pasting it empties a row", () => {
    const copied = run(select(loom(), [0, 0]), { type: "copy" });
    const again = run(select(copied, [2, 0], [2, 4]), { type: "copy" });
    expect(again.clipboard).toMatchObject({ cols: 5, rows: 1, fromRow: 2, wholeRows: true, transparent: false });
    expect(picture(paste(again, 0, 0))).toEqual([".....", ".1...", ".....", "11111"]);
  });
});

describe("cut", () => {
  it("takes the selected beads as one undo step, and they paste elsewhere", () => {
    const before = select(loom(), [0, 0], [1, 1]);
    const cut = run(before, { type: "cut" });
    expect(picture(cut)).toEqual([".....", ".....", ".....", "11111"]);
    expect(cut.undo).toHaveLength(1);
    expect(picture(paste(cut, 1, 3))).toEqual([".....", "...01", "....1", "11111"]);
    expect(picture(run(cut, { type: "undo" }))).toEqual(picture(before));
    expect(picture(run(cut, { type: "undo" }, { type: "redo" }))).toEqual(picture(cut));
  });

  it("leaves a locked bead where it is and does not take it", () => {
    const s = design(["01...", "....."], {}, ["L....", "....."]);
    const cut = run(select(s, [0, 0], [0, 1]), { type: "cut" });
    expect(picture(cut)).toEqual(["0....", "....."]);
    expect(picture(paste(cut, 1, 0))).toEqual(["0....", ".1..."]);
  });

  it("of locked beads only, or of empty cells, does nothing", () => {
    const s = design(["01...", "....."], {}, ["LL...", "....."]);
    for (const to of [1, 0] as const) {
      const selected = select(s, [to, 0], [to, 1]);
      const cut = run(selected, { type: "cut" });
      expect(picture(cut)).toEqual(picture(s));
      expect(cut.undo).toHaveLength(0);
      expect(cut.clipboard).toBeNull();
    }
  });

  it("of whole rows takes the beads; its empty and locked cells are transparent", () => {
    const s = design(["0.1..", "11111"], {}, ["..L..", "....."]);
    const cut = run(select(s, [0, 0], [0, 4]), { type: "cut" });
    expect(picture(cut)).toEqual(["..1..", "11111"]);
    // Whole rows paste as rows, from the first column, whatever column is asked for.
    expect(picture(paste(cut, 1, 3))).toEqual(["..1..", "01111"]);
  });
});

describe("row copy and paste behave as before", () => {
  it("copied whole rows paste their empty cells too", () => {
    const s = run(select(loom(), [0, 0], [0, 4]), { type: "copy" });
    expect(picture(paste(s, 3, 2))).toEqual(["01...", ".1...", ".....", "01..."]);
  });
});

describe("the stagger of a paste", () => {
  const beads = ["0.0.0.0.", "........", "........", "........", "........"];

  it("peyote: refused at a column that flips the stagger, and says why", () => {
    const s = run(select(design(beads, { stitch: "peyote" }), [0, 0], [0, 2]), { type: "copy" });
    expect(pasteRefusal(s, { row: 1, col: 1 })).toBe("stagger");
    expect(paste(s, 1, 1)).toBe(s);
    expect(pasteRefusal(s, { row: 1, col: 2 })).toBeNull();
    expect(picture(paste(s, 1, 2))[1]).toBe("..0.0...");
  });

  it("brick, Drop count 2: an even number of rows and a multiple of 2 columns", () => {
    const s = run(select(design(beads, { stitch: "brick", drop: 2 }), [0, 0], [0, 2]), { type: "cut" });
    expect(pasteRefusal(s, { row: 1, col: 0 })).toBe("stagger");
    expect(pasteRefusal(s, { row: 2, col: 1 })).toBe("stagger");
    expect(paste(s, 2, 1)).toBe(s);
    expect(picture(paste(s, 2, 2))[2]).toBe("..0.0...");
  });

  it("brick with Fringe: body beads do not move into the Fringe, and are cut off where it starts", () => {
    // Rows 3-4 are the Fringe.
    const s = design(["00......", "00......", "........", "........", "........"], { stitch: "brick", fringeRows: 2 });
    const copied = run(select(s, [0, 0], [1, 1]), { type: "copy" });
    expect(pasteRefusal(copied, { row: 4, col: 0 })).toBe("fringe");
    expect(paste(copied, 4, 0)).toBe(copied);
    expect(picture(paste(copied, 2, 3))).toEqual(["00......", "00......", "...00...", "........", "........"]);
  });

  it("brick with Fringe: Fringe beads move by any step inside the Fringe, never into the body", () => {
    const s = design(["........", "........", "00......", "........", "........"], { stitch: "brick", fringeRows: 3 });
    const copied = run(select(s, [2, 0], [2, 1]), { type: "copy" });
    expect(pasteRefusal(copied, { row: 1, col: 0 })).toBe("fringe");
    expect(picture(paste(copied, 3, 3))[3]).toBe("...00...");
  });

  it("brick with Fringe: beads of both sides move sideways only", () => {
    const s = design(["........", "........", "00......", "00......", "........"], { stitch: "brick", fringeRows: 2 });
    const copied = run(select(s, [2, 0], [3, 1]), { type: "copy" });
    expect(pasteRefusal(copied, { row: 0, col: 0 })).toBe("fringe");
    expect(picture(paste(copied, 2, 4))).toEqual(["........", "........", "00..00..", "00..00..", "........"]);
  });
});

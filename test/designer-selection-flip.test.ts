/**
 * Flip a Selection (issue #252, spec #247, ADR 0016): the reducer. Pure modules.
 */
import { describe, expect, it } from "vitest";
import {
  editorReducer,
  flipHalfBeadOff,
  flipRefusal,
  flippedOff,
  initEditor,
  type EditorAction,
  type EditorState,
} from "~/lib/designer/editor-state";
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
  const palette = [customColor("A"), customColor("B", "#0000ff", "blue"), customColor("C", "#00ff00", "green")];
  const s = initEditor(makeDoc({ cols, rows: rows.length, palette, ...over }));
  const cells = Int8Array.from(rows.join(""), (ch) => (ch === "." ? -1 : Number(ch)));
  const mask = locked ? Uint8Array.from(locked.join(""), (ch) => (ch === "L" ? 1 : 0)) : null;
  return run(
    { ...s, doc: { ...s.doc, grid: { cols, rows: rows.length, cells }, mask } },
    { type: "setTool", tool: "select" },
    { type: "setSelectMode", mode: "rect" },
  );
}
/** Selects the rectangle between two cells given as [row, column]. */
function select(s: EditorState, a: [number, number], b: [number, number] = a): EditorState {
  const at = ([r, c]: [number, number]) => r * s.doc.grid.cols + c;
  return run(s, { type: "strokeStart", cell: at(a) }, { type: "strokeMove", cell: at(b) }, { type: "strokeEnd" });
}
const flip = (s: EditorState, axis: "h" | "v") => run(s, { type: "flip", axis });

const loom = () => design(["01...", "2....", ".....", "11111"]);

describe("flip a Selection", () => {
  it("left to right, within the Selection's columns, empty cells included", () => {
    expect(picture(flip(select(loom(), [0, 0], [1, 2]), "h"))).toEqual([".10..", "..2..", ".....", "11111"]);
  });

  it("top to bottom, within the Selection's rows", () => {
    expect(picture(flip(select(loom(), [0, 0], [2, 1]), "v"))).toEqual([".....", "2....", "01...", "11111"]);
  });
});

describe("a Selection that is not a rectangle (#249)", () => {
  it("flips its beads and its own shape within the block around it", () => {
    const s = run(
      design(["00.1.", "0...."]),
      { type: "setSelectMode", mode: "color" },
      { type: "strokeStart", cell: 0 },
      { type: "strokeEnd" },
    );
    const flipped = flip(s, "h");
    // Three "0" beads in an L two columns wide; the "1" is outside the Selection.
    expect(picture(flipped)).toEqual(["00.1.", ".0..."]);
    expect(Array.from(flipped.selection!)).toEqual([1, 1, 0, 0, 0, 0, 1, 0, 0, 0]);
    expect(picture(flip(flipped, "h"))).toEqual(picture(s));
  });
});

describe("Locked cells and undo", () => {
  it("a Locked bead stays, and so does the bead that would land on it", () => {
    const s = design(["012..", "....."], {}, ["..L..", "....."]);
    // Columns 0 ↔ 2 are a pair with a Locked cell; column 1 is the centre.
    expect(picture(flip(select(s, [0, 0], [0, 2]), "h"))).toEqual(["012..", "....."]);
    const free = design(["01...", "....."], {}, ["L....", "....."]);
    expect(picture(flip(select(free, [0, 0], [0, 3]), "h"))).toEqual(["0.1..", "....."]);
  });

  it("is one undo step, and nothing changes the history when no bead moves", () => {
    const before = select(loom(), [0, 0], [1, 2]);
    const flipped = flip(before, "h");
    expect(flipped.undo).toHaveLength(1);
    expect(picture(run(flipped, { type: "undo" }))).toEqual(picture(before));
    expect(flip(select(loom(), [2, 0], [2, 4]), "h").undo).toHaveLength(0);
  });

  it("does nothing without a Selection", () => {
    const s = loom();
    expect(flip(s, "h")).toBe(s);
  });
});

describe("a brick Fringe (ADR 0010, ADR 0016)", () => {
  // Two body rows over two Fringe rows.
  const fringed = () => design(["01..", "....", "2...", "1..."], { stitch: "brick", fringeRows: 2 });

  it("body beads and Fringe beads never move into each other", () => {
    const s = select(fringed(), [0, 0], [3, 3]);
    expect(flipRefusal(s, "v")).toBe("fringe");
    expect(picture(flip(s, "v"))).toEqual(["01..", "....", "2...", "1..."]);
    expect(flipRefusal(s, "h")).toBeNull();
    expect(picture(flip(s, "h"))).toEqual(["..10", "....", "...2", "...1"]);
  });

  it("top to bottom stays allowed within the Fringe, within the body, and where no bead would cross", () => {
    expect(picture(flip(select(fringed(), [2, 0], [3, 0]), "v"))).toEqual(["01..", "....", "1...", "2..."]);
    expect(flipRefusal(select(fringed(), [0, 0], [1, 1]), "v")).toBeNull();
    // Rows 2 to 3 span both, but the selected cells that would cross are empty.
    expect(flipRefusal(select(fringed(), [1, 2], [2, 3]), "v")).toBeNull();
  });

  it("a bead that stays because of a Locked cell does not count as crossing", () => {
    const rows = ["....", "....", "2...", "1..."];
    const s = design(rows, { stitch: "brick", fringeRows: 2 }, ["....", "....", "L...", "L..."]);
    expect(flipRefusal(select(s, [0, 0], [3, 0]), "v")).toBeNull();
  });
});

describe("the half-bead hint", () => {
  const off = (stitch: "loom" | "peyote" | "brick", from: [number, number], to: [number, number], axis: "h" | "v", drop = 1) => {
    const s = design(
      Array.from({ length: 6 }, () => "0".repeat(8)),
      { stitch, drop },
    );
    return flipHalfBeadOff(select(s, from, to), axis);
  };

  it("loom is always exact", () => {
    expect([off("loom", [0, 0], [3, 3], "h"), off("loom", [0, 0], [3, 3], "v")]).toEqual([false, false]);
  });

  it("peyote: off left to right across an even number of columns, top to bottom across any two columns", () => {
    expect(off("peyote", [0, 0], [2, 3], "h")).toBe(true);
    expect(off("peyote", [0, 1], [2, 3], "h")).toBe(false);
    expect(off("peyote", [0, 1], [2, 2], "v")).toBe(true);
    expect(off("peyote", [0, 1], [2, 1], "v")).toBe(false);
  });

  it("peyote 2-drop counts Stitch groups, and a block that cuts one in half", () => {
    expect(off("peyote", [0, 0], [0, 5], "h", 2)).toBe(false);
    expect(off("peyote", [0, 0], [0, 3], "h", 2)).toBe(true);
    expect(off("peyote", [0, 1], [0, 2], "h", 2)).toBe(true);
    expect(off("peyote", [0, 2], [2, 3], "v", 2)).toBe(false);
  });

  it("brick: off left to right across two rows or more, top to bottom across an even number of rows", () => {
    expect(off("brick", [0, 0], [1, 3], "h")).toBe(true);
    expect(off("brick", [1, 0], [1, 3], "h")).toBe(false);
    expect(off("brick", [0, 0], [1, 3], "v")).toBe(true);
    expect(off("brick", [1, 0], [3, 3], "v")).toBe(false);
  });

  it("brick: Fringe rows hang straight under the bottom body row", () => {
    const s = design(
      Array.from({ length: 5 }, () => "0000"),
      { stitch: "brick", fringeRows: 2 },
    );
    expect(flipHalfBeadOff(select(s, [2, 0], [4, 3]), "h")).toBe(false);
    expect(flipHalfBeadOff(select(s, [1, 0], [4, 3]), "h")).toBe(true);
    expect(flipHalfBeadOff(select(s, [3, 0], [4, 3]), "v")).toBe(false);
  });

  it("is said after a flip that lands half a bead off, until the next change", () => {
    const s = design(["01..", "...."], { stitch: "peyote" });
    const flipped = flip(select(s, [0, 0], [0, 1]), "h");
    expect(flippedOff(flipped)).toBe(true);
    expect(flippedOff(run(flipped, { type: "undo" }))).toBe(false);
    expect(flippedOff(run(flipped, { type: "select", rows: null }))).toBe(false);
    expect(flippedOff(flip(select(s, [0, 0], [0, 2]), "h"))).toBe(false);
  });
});

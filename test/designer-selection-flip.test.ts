/**
 * Flip a Selection (issue #252, spec #247, ADR 0016): the reducer. Pure modules.
 */
import { describe, expect, it } from "vitest";
import { editorReducer, flipRefusal, flippedOff, initEditor, type EditorAction, type EditorState } from "~/lib/designer/editor-state";
import { flip as flipBlock } from "~/lib/beading/flip";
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
/** Whether flipping the Selection lands half a bead off the true reflection. */
function halfBeadOff(s: EditorState, axis: "h" | "v"): boolean {
  const { grid, mask, fringeRows } = s.doc;
  const input = { stitch: s.stitch, drop: s.drop, cols: grid.cols, rows: grid.rows, fringeRows };
  const result = flipBlock(input, grid, s.selection!, mask, axis);
  if ("refusal" in result) throw new Error(result.refusal);
  return result.halfBeadOff;
}
/** Selects, in Colour mode, every cell of the colour at [row, column] joined to it. */
function selectColor(s: EditorState, [r, c]: [number, number]): EditorState {
  return run(s, { type: "setSelectMode", mode: "color" }, { type: "strokeStart", cell: r * s.doc.grid.cols + c }, { type: "strokeEnd" });
}
const chosen = (s: EditorState) => s.selection && Array.from(s.selection).join("");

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

describe("an unselected bead", () => {
  it("is never erased: the bead that would land on it stays put", () => {
    // Colour select takes the "0" beads at cells 0, 1 and 3, not the "1" between them.
    const s = selectColor(design(["0010"]), [0, 0]);
    // The other two swap with each other, so nothing changes, the Selection included.
    expect(flip(s, "h")).toBe(s);
  });

  it("an unselected empty cell is filled", () => {
    // Cells 0, 1 and 3 selected: the bead in cell 1 lands on the empty, unselected cell 2.
    const s = run(
      select(design([".0.."]), [0, 0], [0, 1]),
      { type: "setSelectOp", op: "add" },
      { type: "strokeStart", cell: 3 },
      { type: "strokeEnd" },
    );
    expect(picture(flip(s, "h"))).toEqual(["..0."]);
  });
});

describe("a bead that stays keeps its own cell selected", () => {
  /** Selects exactly the cells given by index. */
  function pick(s: EditorState, ...cells: number[]): EditorState {
    const one = (state: EditorState, cell: number) => run(state, { type: "strokeStart", cell }, { type: "strokeEnd" });
    return cells.slice(1).reduce((state, cell) => one(run(state, { type: "setSelectOp", op: "add" }), cell), one(s, cells[0]));
  }
  /** The selected cells by index. */
  const picked = (s: EditorState) => Array.from(s.selection!).flatMap((v, i) => (v ? [i] : []));

  it("and leaves the unselected bead it would have landed on out", () => {
    // Cells 0 and 3 swap; the bead in cell 1 stays, since cell 2 holds an unselected bead.
    const flipped = flip(pick(design(["2010"]), 0, 1, 3), "h");
    expect(picture(flipped)).toEqual(["0012"]);
    expect(picked(flipped)).toEqual([0, 1, 3]);
  });

  it("when a Locked cell it would have landed on is outside the Selection", () => {
    const flipped = flip(pick(design(["20.1"], {}, ["..L."]), 0, 1, 3), "h");
    expect(picture(flipped)).toEqual(["10.2"]);
    expect(picked(flipped)).toEqual([0, 1, 3]);
  });

  it("when its own cell is Locked", () => {
    const flipped = flip(pick(design(["20.1."], {}, [".L..."]), 0, 1, 3), "h");
    expect(picture(flipped)).toEqual(["10.2."]);
    expect(picked(flipped)).toEqual([0, 1, 3]);
  });

  it("an empty selected cell does not take in an unselected bead either", () => {
    // Cell 1 is empty and selected, cell 2 holds an unselected bead.
    const flipped = flip(pick(design(["2.10"]), 0, 1, 3), "h");
    expect(picture(flipped)).toEqual(["0.12"]);
    expect(picked(flipped)).toEqual([0, 1, 3]);
  });

  // The bead in cell 0 stays (cell 2 holds an unselected bead), the one in cell 5 moves to cell 3: the Selection is
  // then one column wide, narrower than the block that was flipped.
  const narrowing = () => pick(design(["0.1", "..2"]), 0, 5);

  it("a second flip restores the beads and the Selection, though the Selection got narrower", () => {
    const before = narrowing();
    const once = flip(before, "h");
    expect(picture(once)).toEqual(["0.1", "2.."]);
    expect(picked(once)).toEqual([0, 3]);
    const twice = flip(once, "h");
    expect(picture(twice)).toEqual(picture(before));
    expect(picked(twice)).toEqual([0, 5]);
  });

  it("so does a flip after Undo and Redo", () => {
    const before = narrowing();
    const once = flip(before, "h");
    const undone = run(once, { type: "undo" });
    expect(picture(undone)).toEqual(picture(before));
    expect(picked(undone)).toEqual([0, 5]);
    expect(picture(flip(undone, "h"))).toEqual(picture(once));
    const redone = run(undone, { type: "redo" });
    expect(picked(redone)).toEqual([0, 3]);
    const back = flip(redone, "h");
    expect(picture(back)).toEqual(picture(before));
    expect(picked(back)).toEqual([0, 5]);
  });

  // Cells 0 and 7: the bead in 0 stays (cell 2 is unselected), the one in 7 goes to 5.
  const stayed = () => pick(design(["0.1..", "..2..", "....."]), 0, 7);
  /** A flip left to right puts the beads of `flip(stayed(), "h")`, and its Selection, back where they started. */
  const expectStart = (s: EditorState) => {
    const back = flip(s, "h");
    expect(picture(back)).toEqual(picture(stayed()));
    expect(picked(back)).toEqual([0, 7]);
  };

  it("Undo of the flip back leaves the flip back possible", () => {
    const once = flip(stayed(), "h");
    const undone = run(flip(once, "h"), { type: "undo" });
    expect(picked(undone)).toEqual([0, 5]);
    expectStart(undone);
  });

  it("so does Undo of a flip the other way", () => {
    const before = pick(design(["0.1..", "..2..", ".....", "..0.."]), 0, 7, 17);
    const once = flip(before, "h");
    const both = flip(once, "v");
    expect(picked(both)).not.toEqual(picked(once));
    const back = flip(run(both, { type: "undo" }), "h");
    expect(picture(back)).toEqual(picture(before));
    expect(picked(back)).toEqual([0, 7, 17]);
  });

  // Both ways of moving: the arrow key and the drag, one column to the right. Picking the cells left Add, and only
  // New selection moves.
  const MOVES: [string, EditorAction[]][] = [
    ["an arrow key", [{ type: "move", rows: 0, cols: 1 }]],
    ["a drag", [{ type: "strokeStart", cell: 0 }, { type: "strokeMove", cell: 1 }, { type: "strokeEnd" }]],
  ];
  it.each(MOVES)("so does Undo back past a move by %s and a later flip", (_, move) => {
    const once = flip(stayed(), "h");
    const moved = run(once, { type: "setSelectOp", op: "replace" }, ...move);
    expect(picture(moved)).not.toEqual(picture(once));
    const again = flip(moved, "v");
    expect(picture(again)).not.toEqual(picture(moved));
    const undone = run(again, { type: "undo" }, { type: "undo" });
    expect(picture(undone)).toEqual(picture(once));
    expectStart(undone);
  });

  it("a Selection picked afresh flips within its own block", () => {
    const once = flip(narrowing(), "h");
    // The same two cells, selected again: one column, so nothing moves left to right.
    const again = pick(run(once, { type: "select", rows: null }), 0, 3);
    expect(flip(again, "h")).toBe(again);
  });
});

describe("Undo and Redo of a flip", () => {
  // Colour select takes the L of "0" beads; flipped left to right, its shape changes.
  const shape = () => selectColor(design(["00.1.", "0...."]), [0, 0]);

  it("take the Selection back and forth with the beads", () => {
    const before = shape();
    const flipped = flip(before, "h");
    const undone = run(flipped, { type: "undo" });
    expect(picture(undone)).toEqual(picture(before));
    expect(chosen(undone)).toBe(chosen(before));
    const redone = run(undone, { type: "redo" });
    expect(picture(redone)).toEqual(picture(flipped));
    expect(chosen(redone)).toBe(chosen(flipped));
  });

  it("leave a Selection chosen after the flip", () => {
    const later = select(flip(shape(), "h"), [1, 3], [1, 4]);
    expect(chosen(run(later, { type: "undo" }))).toBe(chosen(later));
  });

  it("a flip that moves no bead changes nothing, the Selection included", () => {
    const s = run(select(design(["....", "...."]), [0, 0]), { type: "setSelectOp", op: "add" });
    const two = run(s, { type: "strokeStart", cell: 5 }, { type: "strokeEnd" });
    expect(flip(two, "h")).toBe(two);
  });
});

describe("a strand", () => {
  it("flips top to bottom; left to right changes nothing", () => {
    const s = select(design(["0", "1", ".", "2"], { stitch: "stringing" }), [0, 0], [3, 0]);
    const flipped = flip(s, "v");
    expect(picture(flipped)).toEqual(["2", ".", "1", "0"]);
    expect(flippedOff(flipped)).toBe(false);
    expect(flip(s, "h")).toBe(s);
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
    return halfBeadOff(select(s, from, to), axis);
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

  it("looks at the selected cells, not the block around them", () => {
    const rows = ["0101", "0101"];
    // Columns 0 and 2 both sit high: flipped top to bottom the reflection is exact.
    const peyote = selectColor(design(rows, { stitch: "peyote" }), [0, 0]);
    const columns = run(peyote, { type: "setSelectOp", op: "add" }, { type: "strokeStart", cell: 2 }, { type: "strokeEnd" });
    expect(halfBeadOff(columns, "v")).toBe(false);
    expect(halfBeadOff(columns, "h")).toBe(false);
    // Rows 0 and 2 of brick both sit left: flipped left to right the reflection is exact.
    const brick = select(design(["01", "..", "10", ".."], { stitch: "brick" }), [0, 0], [0, 1]);
    const apart = run(
      brick,
      { type: "setSelectOp", op: "add" },
      { type: "strokeStart", cell: 4 },
      { type: "strokeMove", cell: 5 },
      { type: "strokeEnd" },
    );
    expect(halfBeadOff(apart, "h")).toBe(false);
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
    expect(halfBeadOff(select(s, [2, 0], [4, 3]), "h")).toBe(false);
    expect(halfBeadOff(select(s, [1, 0], [4, 3]), "h")).toBe(true);
    expect(halfBeadOff(select(s, [3, 0], [4, 3]), "v")).toBe(false);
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

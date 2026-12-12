/**
 * Moving a Selection (issue #251, spec #247, ADR 0016): the reducer, by arrow key and by drag. Pure modules.
 */
import { describe, expect, it } from "vitest";
import { canMove, editorReducer, initEditor, type EditorAction, type EditorState } from "~/lib/designer/editor-state";
import { customColor, makeDoc } from "./designer-fixtures";

const run = (s: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, s);
/** The grid as one string per row: "." empty, else the palette index. */
function picture(s: EditorState): string[] {
  const { cols, rows, cells } = s.doc.grid;
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => (cells[r * cols + c] < 0 ? "." : String(cells[r * cols + c]))).join(""),
  );
}
/** The Selection the same way: "#" selected. */
function outline(s: EditorState): string[] {
  const { cols, rows } = s.doc.grid;
  return Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => (s.selection?.[r * cols + c] ? "#" : ".")).join(""));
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
    { type: "setSelectMode", mode: "rect" },
  );
}
const at = (s: EditorState, [r, c]: [number, number]) => r * s.doc.grid.cols + c;
/** A press on `a`, a drag through each of the other cells, and the release. */
const drag = (s: EditorState, a: [number, number], ...path: [number, number][]) =>
  run(s, { type: "strokeStart", cell: at(s, a) }, ...path.map((c): EditorAction => ({ type: "strokeMove", cell: at(s, c) })), {
    type: "strokeEnd",
  });
/** Selects the rectangle between two cells given as [row, column]. */
const select = (s: EditorState, a: [number, number], b: [number, number] = a) => drag(s, a, b);
const move = (s: EditorState, rows: -1 | 0 | 1, cols: -1 | 0 | 1) => run(s, { type: "move", rows, cols });

const empty = (cols: number, rows: number) => Array.from({ length: rows }, () => ".".repeat(cols));

describe("arrow keys move the Selection", () => {
  const loom = () => select(design(["01...", "1....", ".....", "....."]), [0, 0], [1, 1]);

  it("by one cell, clearing the cells it left, and the Selection goes along", () => {
    const s = move(loom(), 0, 1);
    expect(picture(s)).toEqual([".01..", ".1...", ".....", "....."]);
    expect(outline(s)).toEqual([".##..", ".##..", ".....", "....."]);
    expect(picture(move(s, 1, 0))).toEqual([".....", ".01..", ".1...", "....."]);
  });

  it("is one undo step per move, which puts the Selection back too", () => {
    const before = loom();
    const twice = move(move(before, 0, 1), 0, 1);
    expect(twice.undo).toHaveLength(2);
    const once = run(twice, { type: "undo" });
    expect(picture(once)).toEqual([".01..", ".1...", ".....", "....."]);
    expect(outline(once)).toEqual([".##..", ".##..", ".....", "....."]);
    const back = run(once, { type: "undo" });
    expect(picture(back)).toEqual(picture(before));
    expect(outline(back)).toEqual(outline(before));
    const again = run(back, { type: "redo" });
    expect(picture(again)).toEqual(picture(once));
    expect(outline(again)).toEqual(outline(once));
  });

  it("undo leaves a Selection made since the move alone", () => {
    const s = run(select(move(loom(), 0, 1), [3, 3]), { type: "undo" });
    expect(outline(s)).toEqual([".....", ".....", ".....", "...#."]);
  });

  it("stops at every edge", () => {
    const s = loom();
    expect(move(s, -1, 0)).toBe(s);
    expect(move(s, 0, -1)).toBe(s);
    const corner = move(move(move(move(move(s, 0, 1), 0, 1), 0, 1), 1, 0), 1, 0);
    expect(picture(corner)).toEqual([".....", ".....", "...01", "...1."]);
    expect(move(corner, 0, 1)).toBe(corner);
    expect(move(corner, 1, 0)).toBe(corner);
  });

  it("places the beads only: a bead under a selected empty cell stays, also on the next move", () => {
    const s = select(design(["0.1..", "....."]), [0, 0], [0, 1]);
    const once = move(s, 0, 1);
    expect(picture(once)).toEqual([".01..", "....."]);
    const under = select(design(["0..1.", "....."]), [0, 0], [0, 2]);
    const onto = move(under, 0, 1);
    // The bead at column 3 is now inside the Selection, under one of its empty cells.
    expect(picture(onto)).toEqual([".0.1.", "....."]);
    expect(picture(move(onto, 1, 0))).toEqual(["...1.", ".0..."]);
  });

  it("after a paint inside the Selection, takes every selected bead again", () => {
    const s = run(move(select(design(["0....", "....."]), [0, 0], [0, 1]), 0, 1), { type: "setTool", tool: "pencil" });
    const painted = run(s, { type: "strokeStart", cell: 2 }, { type: "strokeEnd" }, { type: "setTool", tool: "select" });
    expect(picture(move(painted, 1, 0))).toEqual([".....", ".00.."]);
  });

  it("leaves a Locked bead where it is and does not take it", () => {
    const s = select(design(["01...", "....."], {}, ["L....", "....."]), [0, 0], [0, 1]);
    expect(picture(move(s, 1, 0))).toEqual(["0....", ".1..."]);
  });

  it("does not move a bead onto a Locked cell", () => {
    const s = select(design(["01...", "....."], {}, ["..L..", "....."]), [0, 0], [0, 1]);
    expect(move(s, 0, 1)).toBe(s);
    expect(picture(move(s, 1, 0))).toEqual([".....", "01..."]);
  });

  it("does nothing without a bead to take, or without a Selection", () => {
    const blank = select(design(["0....", "....."]), [1, 1], [1, 2]);
    expect(move(blank, 0, 1)).toBe(blank);
    const none = design(["0....", "....."]);
    expect(move(none, 0, 1)).toBe(none);
  });

  it("does not change the clipboard", () => {
    const s = run(loom(), { type: "copy" });
    expect(move(s, 0, 1).clipboard).toBe(s.clipboard);
  });
});

describe("the allowed steps of a move", () => {
  const beads = ["00......", ...empty(8, 5)];

  it("peyote: any rows, 2 × Drop count columns", () => {
    const s = select(design(beads, { stitch: "peyote" }), [0, 0], [0, 1]);
    expect(picture(move(s, 0, 1))[0]).toBe("..00....");
    expect(picture(move(s, 1, 0))[1]).toBe("00......");
    const two = select(design(beads, { stitch: "peyote", drop: 2 }), [0, 0], [0, 1]);
    expect(picture(move(two, 0, 1))[0]).toBe("....00..");
  });

  it("brick: two rows, Drop count columns", () => {
    const s = select(design(beads, { stitch: "brick", drop: 2 }), [0, 0], [0, 1]);
    expect(picture(move(s, 1, 0))[2]).toBe("00......");
    expect(picture(move(s, 0, 1))[0]).toBe("..00....");
  });

  it("brick: no half step at the last row", () => {
    const s = select(design(["00..", "....", "....", "...."], { stitch: "brick" }), [0, 0], [0, 1]);
    const low = move(s, 1, 0);
    expect(move(low, 1, 0)).toBe(low);
  });

  it("brick with Fringe: body beads stop where the Fringe starts", () => {
    // Rows 3-5 are the Fringe.
    const s = select(design(beads, { stitch: "brick", fringeRows: 3 }), [0, 0], [0, 1]);
    const low = move(s, 1, 0);
    expect(picture(low)[2]).toBe("00......");
    expect(move(low, 1, 0)).toBe(low);
  });

  it("brick with Fringe: a block of body beads stops while all of it is above the Fringe", () => {
    // 8 rows of which 3 are the Fringe, so the body is rows 0-4. The block is two rows tall.
    const block = design(["0.......", "0.......", ...empty(8, 6)], { stitch: "brick", fringeRows: 3 });
    const s = select(block, [0, 0], [1, 0]);
    // By arrow: down two to rows 2-3; two more would put its lower row in row 5, which is Fringe.
    const low = move(s, 1, 0);
    expect(picture(low)).toEqual(["........", "........", "0.......", "0.......", "........", "........", "........", "........"]);
    expect(move(low, 1, 0)).toBe(low);
    // By drag, however far: it goes no farther than the arrows.
    expect(picture(drag(s, [0, 0], [4, 0]))).toEqual(picture(low));
    expect(picture(drag(s, [0, 0], [7, 0]))).toEqual(picture(low));
  });

  it("stringing: one bead at a time along the strand, stopping at its ends", () => {
    const s = select(design(["0", "1", ".", "."], { stitch: "stringing" }), [0, 0], [1, 0]);
    const once = move(s, 1, 0);
    expect(picture(once)).toEqual([".", "0", "1", "."]);
    const end = move(once, 1, 0);
    expect(picture(end)).toEqual([".", ".", "0", "1"]);
    expect(move(end, 1, 0)).toBe(end);
    expect(move(s, -1, 0)).toBe(s);
    expect(picture(drag(s, [0, 0], [3, 0]))).toEqual(picture(end));
  });

  it("brick with Fringe: Fringe beads move by one row and one column, and never into the body", () => {
    const s = select(
      design(["........", "........", "........", "00......", "........", "........"], { stitch: "brick", drop: 2, fringeRows: 3 }),
      [3, 0],
      [3, 1],
    );
    expect(picture(move(s, 0, 1))[3]).toBe(".00.....");
    expect(picture(move(s, 1, 0))[4]).toBe("00......");
    expect(move(s, -1, 0)).toBe(s);
  });

  it("brick with Fringe: beads of both sides move sideways only", () => {
    const s = select(
      design(["........", "........", "0.......", "0.......", "........"], { stitch: "brick", fringeRows: 2 }),
      [2, 0],
      [3, 0],
    );
    expect(move(s, 1, 0)).toBe(s);
    expect(move(s, -1, 0)).toBe(s);
    expect(picture(move(s, 0, 1))).toEqual(["........", "........", ".0......", ".0......", "........"]);
  });
});

describe("a drag moves the Selection", () => {
  const loom = () => select(design(["01....", "1.....", "......", "......"]), [0, 0], [1, 1]);

  it("from any selected cell, by the distance dragged, as one undo step", () => {
    const s = drag(loom(), [1, 1], [1, 2], [2, 3]);
    expect(picture(s)).toEqual(["......", "..01..", "..1...", "......"]);
    expect(outline(s)).toEqual(["......", "..##..", "..##..", "......"]);
    expect(s.undo).toHaveLength(1);
    expect(picture(run(s, { type: "undo" }))).toEqual(picture(loom()));
  });

  it("passes over beads without wiping them until it is let go", () => {
    const s = select(design(["0..1..", "......"]), [0, 0], [0, 0]);
    expect(picture(drag(s, [0, 0], [0, 3], [0, 4]))).toEqual(["...10.", "......"]);
  });

  it("stops at the edge", () => {
    expect(picture(drag(loom(), [0, 0], [3, 5]))).toEqual(["......", "......", "....01", "....1."]);
  });

  it("back to where it started changes nothing and takes no undo step", () => {
    const before = loom();
    const s = drag(before, [0, 0], [2, 2], [0, 0]);
    expect(picture(s)).toEqual(picture(before));
    expect(outline(s)).toEqual(outline(before));
    expect(s.undo).toHaveLength(0);
  });

  it("moves in whole allowed steps only", () => {
    const s = select(design(["00......", ...empty(8, 3)], { stitch: "peyote" }), [0, 0], [0, 1]);
    expect(picture(drag(s, [0, 0], [0, 1]))[0]).toBe("00......");
    expect(picture(drag(s, [0, 0], [1, 3]))[1]).toBe("..00....");
  });

  it("jumps over a Locked cell, and stays put while it would land on one", () => {
    const s = select(design(["0.....", "......"], {}, ["..L...", "......"]), [0, 0]);
    expect(picture(drag(s, [0, 0], [0, 1], [0, 2]))[0]).toBe(".0....");
    expect(picture(drag(s, [0, 0], [0, 3]))[0]).toBe("...0..");
  });

  it("is undone by a second finger, Selection and all", () => {
    const before = loom();
    const s = run(before, { type: "strokeStart", cell: 0 }, { type: "strokeMove", cell: at(before, [2, 2]) }, { type: "strokeCancel" });
    expect(picture(s)).toEqual(picture(before));
    expect(outline(s)).toEqual(outline(before));
    expect(s.undo).toHaveLength(0);
  });

  it("outside the Selection selects again, as before", () => {
    const s = drag(loom(), [2, 2], [3, 3]);
    expect(picture(s)).toEqual(picture(loom()));
    expect(outline(s)).toEqual(["......", "......", "..##..", "..##.."]);
  });

  it("a press inside the Selection with no drag selects that cell, as before", () => {
    const s = drag(loom(), [0, 1]);
    expect(outline(s)).toEqual([".#....", "......", "......", "......"]);
    expect(s.undo).toHaveLength(0);
  });

  it("inside a Selection with no bead selects again", () => {
    const s = drag(select(design(["0.....", "......"]), [1, 0], [1, 3]), [1, 1], [1, 2]);
    expect(outline(s)).toEqual(["......", ".##..."]);
  });
});

describe("the beads of the last move", () => {
  // The bead at column 3 ends up under an empty cell of the Selection after one step.
  const carried = () => move(move(select(design(["0..1.", "....."]), [0, 0], [0, 2]), 0, 1), 1, 0);

  it.each([
    ["a drag that comes back", (s: EditorState) => drag(s, [0, 1], [1, 1], [0, 1])],
    [
      "a cancelled drag",
      (s: EditorState) => run(s, { type: "strokeStart", cell: 1 }, { type: "strokeMove", cell: 6 }, { type: "strokeCancel" }),
    ],
  ])("are still the ones it takes after %s", (_, again) => {
    const s = move(select(design(["0..1.", "....."]), [0, 0], [0, 2]), 0, 1);
    expect(picture(move(again(s), 1, 0))).toEqual(picture(carried()));
    expect(picture(carried())).toEqual(["...1.", ".0..."]);
  });
});

describe("a drag with the other select choices", () => {
  const two = () => select(design(["01...", ".....", "....."]), [0, 0], [0, 1]);

  it.each(["add", "subtract"] as const)("changes the Selection instead of moving it: %s", (op) => {
    const before = two();
    const s = drag(run(before, { type: "setSelectOp", op }), [0, 1], [1, 1]);
    expect(picture(s)).toEqual(picture(before));
    expect(s.undo).toHaveLength(0);
  });

  it.each(["add", "subtract"] as const)("leaves the arrow keys to the cursor, so they can build the Selection: %s", (op) => {
    const s = run(two(), { type: "setSelectOp", op });
    expect(canMove(s)).toBe(false);
    expect(move(s, 1, 0)).toBe(s);
    expect(canMove(run(s, { type: "setSelectOp", op: "replace" }))).toBe(true);
  });

  it("changes the Selection with a modifier key held too", () => {
    const before = two();
    const s = run(before, { type: "strokeStart", cell: 1, op: "add" }, { type: "strokeMove", cell: 6 }, { type: "strokeEnd" });
    expect(picture(s)).toEqual(picture(before));
    expect(outline(s)).toEqual(["##...", ".#...", "....."]);
  });

  it("moves a colour Selection, and a press with no drag selects the colour", () => {
    const colour = run(design(["0.0..", "1....", "....."]), { type: "setSelectMode", mode: "color" });
    const picked = drag(colour, [0, 0]);
    expect(picture(drag(picked, [0, 2], [1, 3]))).toEqual([".....", "10.0.", "....."]);
    expect(outline(drag(picked, [0, 2]))).toEqual(["#.#..", ".....", "....."]);
  });
});

/**
 * The Selection as a cell mask (issue #248, spec #247, ADR 0016): the reducer's select tool in Rows and Rectangle
 * mode, and what row copy, paste and Repeat do with it. Pure modules.
 */
import { describe, expect, it } from "vitest";
import { describeSelection } from "~/lib/beading/selection";
import { editorReducer, initEditor, type EditorAction, type EditorState } from "~/lib/designer/editor-state";
import { customColor, makeDoc } from "./designer-fixtures";

const run = (s: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, s);
const cells = (s: EditorState) => [...s.doc.grid.cells];
/** The Selection as one string per grid row: "x" selected, "." not. */
function picture(s: EditorState): string[] | null {
  const { selection } = s;
  if (!selection) return null;
  const { cols, rows } = s.doc.grid;
  return Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => (selection[r * cols + c] ? "x" : ".")).join(""));
}
const drag = (from: number, ...to: number[]): EditorAction[] => [
  { type: "strokeStart", cell: from },
  ...to.map((cell) => ({ type: "strokeMove", cell }) as const),
  { type: "strokeEnd" },
];

/** 5 x 4 loom, two colours, select tool. Row 0 holds colour 0 in its first two cells. */
function ready(over: Parameters<typeof makeDoc>[0] = {}) {
  const s = initEditor(makeDoc({ palette: [customColor("A"), customColor("B", "#0000ff", "blue")], ...over }));
  return run(s, ...drag(0, 1), { type: "setTool", tool: "select" });
}
const rect = (s: EditorState) => run(s, { type: "setSelectMode", mode: "rect" });

describe("Rows mode (the default)", () => {
  it("a drag selects every cell of the rows between its ends", () => {
    const s = run(ready(), ...drag(17, 6));
    expect(picture(s)).toEqual([".....", "xxxxx", "xxxxx", "xxxxx"]);
  });

  it("the select action builds the same full-width mask", () => {
    expect(picture(run(ready(), { type: "select", rows: { top: 2, bottom: 1 } }))).toEqual([".....", "xxxxx", "xxxxx", "....."]);
  });
});

describe("Rectangle mode", () => {
  it("a drag selects the rectangle between its ends, whichever way it goes, and changes no bead", () => {
    const before = rect(ready());
    for (const [from, to] of [
      [6, 13],
      [13, 6],
      [8, 11],
    ]) {
      const s = run(before, ...drag(from, to));
      expect(picture(s), `${from} -> ${to}`).toEqual([".....", ".xxx.", ".xxx.", "....."]);
      expect(cells(s)).toEqual(cells(before));
      expect(s.undo).toHaveLength(before.undo.length);
    }
  });

  it("a press selects one cell, empty or not", () => {
    expect(picture(run(rect(ready()), ...drag(19)))).toEqual([".....", ".....", ".....", "....x"]);
  });

  it("a drag back over the start shrinks the rectangle", () => {
    expect(picture(run(rect(ready()), ...drag(0, 19, 1)))).toEqual(["xx...", ".....", ".....", "....."]);
  });

  it("switching the mode keeps the Selection", () => {
    const s = run(rect(ready()), ...drag(6, 7), { type: "setSelectMode", mode: "rows" });
    expect(picture(s)).toEqual([".....", ".xx..", ".....", "....."]);
  });
});

describe("row copy, paste and Repeat on a cell mask", () => {
  it("a full-width rectangle is a row Selection: it copies and repeats", () => {
    const s = run(rect(ready()), ...drag(0, 4), { type: "copy" });
    expect(s.clipboard).toMatchObject({ rows: 1, fromRow: 0 });
    expect(cells(run(s, { type: "repeat", times: 1 })).slice(5, 10)).toEqual([0, 0, -1, -1, -1]);
  });

  it("near miss: a rectangle one cell short of the width does not repeat, and is not copied as rows", () => {
    const before = run(rect(ready()), ...drag(0, 3));
    const s = run(before, { type: "copy" }, { type: "repeat", times: 1 });
    expect(s.clipboard).toMatchObject({ cols: 4, wholeRows: false });
    expect(cells(s)).toEqual(cells(before));
  });
});

describe("a resize drops the Selection", () => {
  it("also a rectangle", () => {
    const s = run(rect(ready()), ...drag(6, 7), { type: "resize", edges: { top: 0, bottom: 1, left: 0, right: 0 } });
    expect(s.selection).toBeNull();
  });
});

// The canvas caches the outline per mask, so a drag must keep the same mask while the picked cells stay the same.
describe("an unchanged Selection keeps its identity", () => {
  it("a drag along a row, and back into it, keeps the mask until another row is picked", () => {
    const pressed = run(ready(), { type: "strokeStart", cell: 6 });
    const along = run(pressed, { type: "strokeMove", cell: 7 }, { type: "strokeMove", cell: 9 });
    expect(along.selection).toBe(pressed.selection);
    const down = run(along, { type: "strokeMove", cell: 12 });
    expect(down.selection).not.toBe(along.selection);
    expect(run(down, { type: "strokeMove", cell: 13 }).selection).toBe(down.selection);
  });

  it("pressing inside the same rows again keeps it", () => {
    const first = run(ready(), ...drag(6));
    expect(run(first, ...drag(8)).selection).toBe(first.selection);
  });

  it("a rectangle drag changes it with every new cell", () => {
    const pressed = run(rect(ready()), { type: "strokeStart", cell: 6 });
    const moved = run(pressed, { type: "strokeMove", cell: 7 });
    expect(picture(moved)).toEqual([".....", ".xx..", ".....", "....."]);
  });
});

/** A drag held with a modifier key. */
const held = (op: "add" | "subtract", from: number, ...to: number[]): EditorAction[] => [
  { type: "strokeStart", cell: from, op },
  ...drag(from, ...to).slice(1),
];
const color = (s: EditorState) => run(s, { type: "setSelectMode", mode: "color" });

/** Colour 0 in cells 0, 1 and 12, colour 1 in cell 7; the rest empty. */
function mixed() {
  return ready({ grid: "00..." + "..1.." + "..0.." + "....." });
}

describe("Colour mode", () => {
  it("a press selects every cell of the clicked Palette entry, wherever it is, and changes no bead", () => {
    const before = color(mixed());
    const s = run(before, ...drag(12));
    expect(picture(s)).toEqual(["xx...", ".....", "..x..", "....."]);
    expect(cells(s)).toEqual(cells(before));
    expect(s.undo).toHaveLength(before.undo.length);
  });

  it("the press decides: a drag on to another colour keeps the first one", () => {
    expect(picture(run(color(mixed()), ...drag(0, 7)))).toEqual(["xx...", ".....", "..x..", "....."]);
  });

  it("an empty cell has no Palette entry: the Selection goes", () => {
    expect(run(color(mixed()), ...drag(0), ...drag(4)).selection).toBeNull();
  });

  it("a press off the grid waits for the first cell the drag enters", () => {
    expect(picture(run(color(mixed()), ...drag(-1, 7, 0)))).toEqual([".....", "..x..", ".....", "....."]);
  });

  it("a locked cell of the colour is selected too", () => {
    const locked = run(mixed(), { type: "setTool", tool: "mask" }, ...drag(12), { type: "setTool", tool: "select" });
    expect(picture(run(color(locked), ...drag(0)))).toEqual(["xx...", ".....", "..x..", "....."]);
  });
});

describe("add and subtract", () => {
  it("add joins a drag to the Selection, whatever the modes were", () => {
    const s = run(color(mixed()), ...drag(7), { type: "setSelectMode", mode: "rect" }, { type: "setSelectOp", op: "add" }, ...drag(15, 16));
    expect(picture(s)).toEqual([".....", "..x..", ".....", "xx..."]);
  });

  it("subtract takes a drag out of the Selection", () => {
    const s = run(rect(ready()), ...drag(0, 7), { type: "setSelectOp", op: "subtract" }, ...drag(1, 6));
    expect(picture(s)).toEqual(["x.x..", "x.x..", ".....", "....."]);
  });

  it("subtracting everything, or from no Selection, leaves none", () => {
    const sub = run(rect(ready()), { type: "setSelectOp", op: "subtract" });
    expect(run(sub, ...drag(6)).selection).toBeNull();
    expect(run(rect(ready()), ...drag(6, 7), ...held("subtract", 0, 19)).selection).toBeNull();
  });

  it("a modifier key holds for its own drag only, and beats the control", () => {
    const s = run(rect(ready()), { type: "setSelectOp", op: "subtract" }, ...held("add", 0, 1), ...held("add", 3));
    expect(picture(s)).toEqual(["xx.x.", ".....", ".....", "....."]);
    expect(s.selectOp).toBe("subtract");
    expect(picture(run(s, ...drag(0)))).toEqual([".x.x.", ".....", ".....", "....."]);
  });

  it("a drag back shrinks only what that drag adds", () => {
    const s = run(rect(ready()), ...drag(0), ...held("add", 2, 4, 2));
    expect(picture(s)).toEqual(["x.x..", ".....", ".....", "....."]);
  });

  it("works in Rows and Colour modes too", () => {
    const rows = run(ready(), ...drag(0), ...held("add", 10), ...held("add", 15), ...held("subtract", 11));
    expect(picture(rows)).toEqual(["xxxxx", ".....", ".....", "xxxxx"]);
    const colours = run(color(mixed()), ...drag(0), ...held("add", 7), ...held("subtract", 12));
    expect(picture(colours)).toEqual([".....", "..x..", ".....", "....."]);
  });

  it("adding an empty cell's colour changes nothing", () => {
    const first = run(color(mixed()), ...drag(0));
    expect(run(first, ...held("add", 4)).selection).toBe(first.selection);
  });

  it("a stroke cancelled by a pinch puts the Selection back", () => {
    const first = run(rect(ready()), ...drag(6, 7));
    const s = run(first, { type: "strokeStart", cell: 0, op: "add" }, { type: "strokeCancel" });
    expect(s.selection).toBe(first.selection);
    expect(s.version).toBe(first.version);
    expect(run(rect(ready()), { type: "strokeStart", cell: 0 }, { type: "strokeCancel" }).selection).toBeNull();
  });
});

describe("invert and clear", () => {
  it("invert selects the other cells, and again the first ones, with no undo step", () => {
    const before = run(rect(ready()), ...drag(0, 13));
    const s = run(before, { type: "invertSelection" });
    expect(picture(s)).toEqual(["....x", "....x", "....x", "xxxxx"]);
    expect(s.undo).toHaveLength(before.undo.length);
    expect(picture(run(s, { type: "invertSelection" }))).toEqual(picture(before));
  });

  it("inverting everything leaves no Selection, and no Selection inverts to everything", () => {
    const all = run(ready(), { type: "invertSelection" });
    expect(picture(all)).toEqual(["xxxxx", "xxxxx", "xxxxx", "xxxxx"]);
    expect(run(all, { type: "invertSelection" }).selection).toBeNull();
  });

  it("clear drops the Selection and goes back from add or subtract", () => {
    const s = run(rect(ready()), ...drag(0), { type: "setSelectOp", op: "subtract" }, { type: "select", rows: null });
    expect(s.selection).toBeNull();
    expect(s.selectOp).toBe("replace");
  });
});

describe("add and subtract end with the Selection", () => {
  const subtract = { type: "setSelectOp", op: "subtract" } as const;
  const selected = () => run(rect(ready()), ...drag(6, 7), subtract);
  const brick = () => run(ready({ stitch: "brick" }), { type: "select", rows: { top: 0, bottom: 1 } }, subtract);

  it.each<[string, () => EditorState]>([
    ["subtracting everything", () => run(selected(), ...drag(0, 19))],
    ["inverting a full Selection", () => run(ready(), { type: "invertSelection" }, subtract, { type: "invertSelection" })],
    ["a resize", () => run(selected(), { type: "resize", edges: { top: 0, bottom: 1, left: 0, right: 0 } })],
    ["a Fringe change", () => run(brick(), { type: "setFringe", rows: 2 })],
  ])("%s goes back to a new Selection", (_, after) => {
    const s = after();
    expect(s.selection).toBeNull();
    expect(s.selectOp).toBe("replace");
  });

  // A pinch or pan cancels the stroke its first finger started.
  it.each(["add", "subtract"] as const)("a cancelled press keeps %s picked with nothing selected", (op) => {
    const s = run(rect(ready()), { type: "setSelectOp", op }, { type: "strokeStart", cell: 0 }, { type: "strokeCancel" });
    expect(s.selection).toBeNull();
    expect(s.selectOp).toBe(op);
  });

  it("subtract picked with nothing selected gives way after one press", () => {
    const s = run(rect(ready()), subtract, ...drag(0));
    expect(s.selectOp).toBe("replace");
    expect(picture(run(s, ...drag(0)))).toEqual(["x....", ".....", ".....", "....."]);
  });

  it("a drag that empties the Selection and comes back keeps subtract", () => {
    const s = run(
      rect(ready()),
      ...drag(1),
      subtract,
      { type: "strokeStart", cell: 0 },
      { type: "strokeMove", cell: 1 },
      { type: "strokeMove", cell: 0 },
      { type: "strokeEnd" },
    );
    expect(s.selection).not.toBeNull();
    expect(s.selectOp).toBe("subtract");
  });
});

describe("describeSelection", () => {
  const of = (s: EditorState) => describeSelection(s.selection!, s.doc.grid.cols);

  it("whole rows with no gap are rows; a full rectangle is not; scattered cells are neither", () => {
    expect(of(run(ready(), ...drag(5, 10)))).toEqual({
      bounds: { top: 1, bottom: 2, left: 0, right: 4 },
      rows: { top: 1, bottom: 2 },
      rectangle: true,
      count: 10,
    });
    expect(of(run(rect(ready()), ...drag(6, 12)))).toMatchObject({ rows: null, rectangle: true, count: 4 });
    expect(of(run(color(mixed()), ...drag(0)))).toEqual({
      bounds: { top: 0, bottom: 2, left: 0, right: 2 },
      rows: null,
      rectangle: false,
      count: 3,
    });
  });
});

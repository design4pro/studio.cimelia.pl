/**
 * The Selection as a cell mask (issue #248, spec #247, ADR 0016): the reducer's select tool in Rows and Rectangle
 * mode, and what row copy, paste and Repeat do with it. Pure modules.
 */
import { describe, expect, it } from "vitest";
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

  it("near miss: a rectangle one cell short of the width neither copies nor repeats", () => {
    const before = run(rect(ready()), ...drag(0, 3));
    const s = run(before, { type: "copy" }, { type: "repeat", times: 1 });
    expect(s.clipboard).toBeNull();
    expect(cells(s)).toEqual(cells(before));
  });

  it("copying a rectangle keeps the rows copied before", () => {
    const s = run(ready(), { type: "select", rows: { top: 0, bottom: 0 } }, { type: "copy" }, { type: "setSelectMode", mode: "rect" });
    const t = run(s, ...drag(6, 7), { type: "copy" });
    expect(t.clipboard).toBe(s.clipboard);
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

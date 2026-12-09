/**
 * The editor reducer on a 2-drop and 3-drop peyote Design (spec #137, ticket #141; ADR 0010; D10, D11). Pure module.
 * The Drop count comes from the stored design and never changes in the editor. Cell i is row ⌊i / cols⌋, column i % cols.
 */
import { describe, expect, it } from "vitest";
import { editorReducer, initEditor, rulesFor, type EditorAction, type EditorState } from "~/lib/designer/editor-state";
import { customColor, makeDoc } from "./designer-fixtures";

const run = (s: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, s);
const A = (a: Record<string, unknown>) => a as unknown as EditorAction;
const cells = (s: EditorState) => [...s.doc.grid.cells];
const edges = (e: Partial<Record<"top" | "bottom" | "left" | "right", number>>) => ({ top: 0, bottom: 0, left: 0, right: 0, ...e });
const palette = [customColor("A"), customColor("B", "#0000ff", "blue")];

function stroke(s: EditorState, path: number[]): EditorState {
  const [first, ...rest] = path;
  return run(s, A({ type: "strokeStart", cell: first }), ...rest.map((cell) => A({ type: "strokeMove", cell })), A({ type: "strokeEnd" }));
}
const peyote = (drop: number, cols: number, rows: number, grid = ".".repeat(cols * rows)) =>
  initEditor(makeDoc({ stitch: "peyote", drop, cols, rows, grid, palette }));

describe("initEditor keeps the stored Drop count", () => {
  it("a 2-drop and a 3-drop design open with their Drop count; a design without one opens as 1", () => {
    expect(peyote(2, 4, 2).drop).toBe(2);
    expect(peyote(3, 6, 2).drop).toBe(3);
    expect(initEditor(makeDoc({ stitch: "peyote", cols: 4, rows: 2 })).drop).toBe(1);
  });

  it("near miss: an out-of-range stored value (0, 4, 1.5) opens as 1, as an unknown stitch opens as loom", () => {
    for (const drop of [0, 4, 1.5, -1])
      expect(initEditor(makeDoc({ stitch: "peyote", cols: 4, rows: 2, drop })).drop, String(drop)).toBe(1);
  });

  it("loom and brick editors read their Drop count as 1 for loom, whatever was stored (loom has none)", () => {
    expect(initEditor(makeDoc({ stitch: "loom", cols: 4, rows: 2, drop: 3 })).drop).toBe(1);
  });
});

describe("decision D11: fill spreads only to beads that touch (2-drop 4 × 3)", () => {
  // Cells: row 0 = 0..3, row 1 = 4..7, row 2 = 8..11. Group 0 = c0 c1 (high), group 1 = c2 c3 (low).
  const filled = (drop: number, grid: string, from: number) =>
    stroke(run(peyote(drop, 4, 3, grid), A({ type: "setTool", tool: "fill" }), A({ type: "setColor", index: 1 })), [from]);

  it("from 5 (c1 k1) the fill reaches 2 through the low group's upper bead, as one undo step", () => {
    // Colour A at 5 and at 2: they share an edge (the high bead at k1 touches the low bead at k0, D/2 above its bottom).
    const s = filled(2, "..0..0......", 5);
    expect(cells(s)).toEqual([-1, -1, 1, -1, -1, 1, -1, -1, -1, -1, -1, -1]);
    expect(s.undo).toHaveLength(1);
  });

  it("near miss: 1-drop, the same grid, does not join 2 to 5 (cell 2 is not a 1-drop neighbour of 5)", () => {
    // 1-drop peyote 4 × 3: neighbours of 5 are {1, 4, 6, 8, 9, 10}; 2 is not one.
    expect(cells(filled(1, "..0..0......", 5))).toEqual([-1, -1, 0, -1, -1, 1, -1, -1, -1, -1, -1, -1]);
  });

  it("near miss: 2-drop, cell 0 (c0 k0) shares no edge with 5 (c1 k1), so a fill from 5 leaves it alone", () => {
    expect(cells(filled(2, "0....0......", 5))).toEqual([0, -1, -1, -1, -1, 1, -1, -1, -1, -1, -1, -1]);
  });

  it("2-drop: a bead of the same group at the same row (4, left of 5) is joined", () => {
    expect(cells(filled(2, "....00......", 5))).toEqual([-1, -1, -1, -1, 1, 1, -1, -1, -1, -1, -1, -1]);
  });

  it("the memo does not carry a 1-drop answer to a 2-drop design of the same size (the key holds the Drop count)", () => {
    const one = filled(1, "..0..0......", 5);
    const two = filled(2, "..0..0......", 5);
    const again = filled(1, "..0..0......", 5);
    expect(cells(one)).not.toEqual(cells(two));
    expect(cells(again)).toEqual(cells(one));
  });

  it("rulesFor answers per Drop count for the same size", () => {
    const a = rulesFor(peyote(1, 6, 2));
    const b = rulesFor(peyote(2, 6, 2));
    const c = rulesFor(peyote(3, 6, 2));
    expect(a.startCorners).toEqual(["bottom-left", "top-right"]);
    expect(b.startCorners).toEqual(["top-left", "top-right"]);
    expect(c.startCorners).toEqual(["bottom-left", "top-right"]);
  });
});

describe("decision D11: resize keeps the stagger (the left edge in steps of 2 × Drop count, the right edge in steps of Drop count)", () => {
  const size = (s: EditorState) => [s.doc.grid.cols, s.doc.grid.rows];
  /** 2-drop 8 × 2 with colour A at cell 9 (row 1, column 1). */
  const doc = () => peyote(2, 8, 2, ".........0......");

  it("a left change that is not a multiple of 4 is refused: same state, no history", () => {
    for (const left of [1, 2, -2, 3]) {
      const before = doc();
      const s = run(before, A({ type: "resize", edges: edges({ left }) }));
      expect(s, `left ${left}`).toBe(before);
      expect(s.undo).toHaveLength(0);
    }
  });

  it("left +4 is allowed and keeps the bead's group parity: (1,1) moves to (5,1), still in a high group", () => {
    const s = run(doc(), A({ type: "resize", edges: edges({ left: 4 }) }));
    expect(size(s)).toEqual([12, 2]);
    expect(cells(s).flatMap((v, i) => (v === 0 ? [i] : []))).toEqual([12 + 5]);
    expect(s.undo).toHaveLength(1);
    expect(size(run(doc(), A({ type: "resize", edges: edges({ left: -4 }) })))).toEqual([4, 2]);
  });

  it("a right change in steps of 2 is allowed; near miss: 1 and 3 are refused", () => {
    expect(size(run(doc(), A({ type: "resize", edges: edges({ right: 2 }) })))).toEqual([10, 2]);
    expect(size(run(doc(), A({ type: "resize", edges: edges({ right: -2 }) })))).toEqual([6, 2]);
    for (const right of [1, -1, 3]) {
      const before = doc();
      expect(run(before, A({ type: "resize", edges: edges({ right }) })), `right ${right}`).toBe(before);
    }
  });

  it("a resize that leaves one Stitch group is refused; near miss: two groups is allowed", () => {
    const before = doc();
    expect(run(before, A({ type: "resize", edges: edges({ right: -6 }) }))).toBe(before);
    expect(size(run(doc(), A({ type: "resize", edges: edges({ right: -4 }) })))).toEqual([4, 2]);
  });

  it("3-drop: left in steps of 6, right in steps of 3", () => {
    const d = () => peyote(3, 12, 2);
    expect(size(run(d(), A({ type: "resize", edges: edges({ left: 6 }) })))).toEqual([18, 2]);
    expect(size(run(d(), A({ type: "resize", edges: edges({ right: -3 }) })))).toEqual([9, 2]);
    const before = d();
    expect(run(before, A({ type: "resize", edges: edges({ left: 3 }) }))).toBe(before);
    expect(run(before, A({ type: "resize", edges: edges({ right: 2 }) }))).toBe(before);
  });

  it("the top and the bottom still move one row at a time", () => {
    expect(size(run(doc(), A({ type: "resize", edges: edges({ top: 1 }) })))).toEqual([8, 3]);
    expect(size(run(doc(), A({ type: "resize", edges: edges({ bottom: -1 }) })))).toEqual([8, 1]);
  });
});

describe("decision D11: Locked cells, paste and repeat work on a 2-drop design as on a 1-drop one", () => {
  it("a locked cell is not changed by pencil or fill on a 2-drop design", () => {
    let s = peyote(2, 4, 3);
    s = run(s, A({ type: "setTool", tool: "mask" }));
    s = stroke(s, [1]);
    s = run(s, A({ type: "setTool", tool: "pencil" }), A({ type: "setColor", index: 0 }));
    s = stroke(s, [0, 1, 2]);
    expect(cells(s).slice(0, 3)).toEqual([0, -1, 0]);
  });

  it("paste and repeat accept any row shift (peyote rows never flip the stagger), as for 1-drop", () => {
    const s0 = peyote(2, 4, 4, "00..............");
    const s = run(s0, A({ type: "select", rows: { top: 0, bottom: 0 } }), A({ type: "copy" }), A({ type: "paste", atRow: 1 }));
    expect(cells(s).slice(4, 8)).toEqual([0, 0, -1, -1]);
    const r = run(s0, A({ type: "select", rows: { top: 0, bottom: 0 } }), A({ type: "repeat", times: 2 }));
    expect(cells(r).slice(4, 12)).toEqual([0, 0, -1, -1, 0, 0, -1, -1]);
  });

  it("a Colourway switch on a 2-drop design keeps the Drop count and the grid", () => {
    const s = run(peyote(2, 4, 2, "0......."), A({ type: "addColorway", name: "Night" }), A({ type: "switchColorway", name: null }));
    expect(s.drop).toBe(2);
    expect(cells(s)[0]).toBe(0);
  });
});

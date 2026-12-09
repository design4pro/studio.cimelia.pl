/**
 * The Fringe length in the editor reducer and the save payload (spec #137, ticket #148; ADR 0010). Pure modules. The
 * Fringe length is part of the document, so one undo step takes it back with the grid it changed. Cell i is row
 * ⌊i / cols⌋, column i % cols. The spec has user stories, not numbered decisions: titles name the story they cover.
 */
import { describe, expect, it } from "vitest";
import { encodeMask } from "~/lib/beading/grid";
import { editorReducer, initEditor, rulesFor, type EditorAction, type EditorState } from "~/lib/designer/editor-state";
import { toSavePayload } from "~/lib/designer/save-payload";
import { designSaveSchema } from "~/lib/schemas";
import { customColor, makeDoc } from "./designer-fixtures";

const run = (s: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, s);
const A = (a: Record<string, unknown>) => a as unknown as EditorAction;
const edges = (e: Partial<Record<"top" | "bottom" | "left" | "right", number>>) => ({ top: 0, bottom: 0, left: 0, right: 0, ...e });
const palette = [customColor("A"), customColor("B", "#0000ff", "blue")];

/** A brick design of `cols` × `rows` with `fringeRows` Fringe rows; `grid` defaults to empty. */
const brick = (cols: number, rows: number, fringeRows: number, grid = ".".repeat(cols * rows), drop = 1) =>
  initEditor(makeDoc({ stitch: "brick", drop, cols, rows, fringeRows, grid, palette }));
const size = (s: EditorState) => ({ cols: s.doc.grid.cols, rows: s.doc.grid.rows, fringeRows: s.doc.fringeRows });

describe("story 36: the editor opens with the stored Fringe length", () => {
  it("a brick design opens with its Fringe; one stored without it opens with none", () => {
    expect(brick(4, 6, 2).doc.fringeRows).toBe(2);
    expect(initEditor(makeDoc({ stitch: "brick", cols: 4, rows: 6 })).doc.fringeRows).toBe(0);
  });

  it("near miss: a peyote or loom design opens with none, whatever was stored", () => {
    expect(initEditor(makeDoc({ stitch: "peyote", cols: 4, rows: 6, fringeRows: 2 })).doc.fringeRows).toBe(0);
    expect(initEditor(makeDoc({ stitch: "loom", cols: 4, rows: 6, fringeRows: 2 })).doc.fringeRows).toBe(0);
  });

  it("the stitch rules the editor asks read the Fringe from the document", () => {
    expect(rulesFor(brick(4, 6, 2)).fringeStrands).toBe(4);
    expect(rulesFor(brick(4, 6, 0)).fringeStrands).toBe(0);
  });
});

describe("story 43: the Fringe length is set as one undo step", () => {
  // The control sets the Fringe length by adding or removing rows at the bottom, so the body keeps its rows (ADR 0010): the
  // body is `rows - fringeRows` before and after, and a body row never turns into Fringe.
  const body = (s: EditorState) => s.doc.grid.rows - s.doc.fringeRows;

  it("setFringe 0 → 2 adds two empty rows at the bottom: the grid keeps its cells, the body its rows, and it is one undo entry", () => {
    const before = brick(4, 6, 0, "0".repeat(24));

    const after = run(before, A({ type: "setFringe", rows: 2 }));

    expect(size(after)).toEqual({ cols: 4, rows: 8, fringeRows: 2 });
    expect(body(after)).toBe(body(before));
    expect([...after.doc.grid.cells]).toEqual([...before.doc.grid.cells, ...Array(8).fill(-1)]);
    expect(after.undo).toHaveLength(1);
    expect(after.version).toBe(before.version + 1);
  });

  it("a longer Fringe keeps the beads already in it, below the same body", () => {
    const grid = "0000" + "0000" + "1111";
    const after = run(brick(4, 3, 1, grid), A({ type: "setFringe", rows: 3 }));

    expect(size(after)).toEqual({ cols: 4, rows: 5, fringeRows: 3 });
    expect([...after.doc.grid.cells]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, -1, -1, -1, -1, -1, -1, -1, -1]);
  });

  it("a shorter Fringe removes its last rows and leaves the body", () => {
    const grid = "0000" + "0000" + "1111" + "1111";
    const after = run(brick(4, 4, 2, grid), A({ type: "setFringe", rows: 1 }));

    expect(size(after)).toEqual({ cols: 4, rows: 3, fringeRows: 1 });
    expect([...after.doc.grid.cells]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1]);
  });

  it("undo gives the old size and length back together, redo the new ones", () => {
    const set = run(brick(4, 6, 1), A({ type: "setFringe", rows: 3 }));

    expect(size(set)).toEqual({ cols: 4, rows: 8, fringeRows: 3 });
    expect(size(run(set, A({ type: "undo" })))).toEqual({ cols: 4, rows: 6, fringeRows: 1 });
    expect(size(run(set, A({ type: "undo" }), A({ type: "redo" })))).toEqual({ cols: 4, rows: 8, fringeRows: 3 });
  });

  it("the same length is no change and no undo entry (near miss)", () => {
    const s = brick(4, 6, 2);

    expect(run(s, A({ type: "setFringe", rows: 2 }))).toBe(s);
  });

  it("0 takes the Fringe away, with its rows, and the body is what is left", () => {
    const after = run(brick(4, 6, 2), A({ type: "setFringe", rows: 0 }));

    expect(size(after)).toEqual({ cols: 4, rows: 4, fringeRows: 0 });
  });

  it("not a whole number or below 0 is refused", () => {
    const s = brick(4, 6, 1);

    for (const rows of [-1, 1.5, Number.NaN, Infinity]) expect(run(s, A({ type: "setFringe", rows })), String(rows)).toBe(s);
  });

  it("a length that would take the grid over its limit is refused, and the longest one that fits is taken (near miss)", () => {
    // 150 columns × 200 rows is the 30 000 cell limit
    const s = brick(150, 100, 0);

    expect(run(s, A({ type: "setFringe", rows: 101 }))).toBe(s);
    expect(size(run(s, A({ type: "setFringe", rows: 100 })))).toEqual({ cols: 150, rows: 200, fringeRows: 100 });
  });

  it("a locked cell stays locked above the new Fringe rows", () => {
    const s = initEditor(makeDoc({ stitch: "brick", cols: 4, rows: 3, mask: encodeMask(new Uint8Array(12).fill(1)), palette }));

    const after = run(s, A({ type: "setFringe", rows: 2 }));

    expect(after.doc.mask).toHaveLength(20);
    expect([...after.doc.mask!.slice(0, 12)]).toEqual(Array(12).fill(1));
    expect([...after.doc.mask!.slice(12)]).toEqual(Array(8).fill(0));
  });

  it("only a brick design has Fringe: peyote and loom refuse it", () => {
    for (const stitch of ["peyote", "loom"]) {
      const s = initEditor(makeDoc({ stitch, cols: 4, rows: 6, palette }));

      expect(run(s, A({ type: "setFringe", rows: 1 })), stitch).toBe(s);
    }
  });

  it("while a stroke is on, nothing changes", () => {
    const s = run(brick(4, 6, 0, "0".repeat(24)), A({ type: "strokeStart", cell: 0 }));

    expect(run(s, A({ type: "setFringe", rows: 2 })).doc.fringeRows).toBe(0);
  });

  it("a 3-drop brick design takes a Fringe as well", () => {
    expect(size(run(brick(6, 5, 0, ".".repeat(30), 3), A({ type: "setFringe", rows: 2 })))).toEqual({ cols: 6, rows: 7, fringeRows: 2 });
  });
});

describe("ADR 0010 resize: the bottom edge of a brick design with Fringe changes the Fringe length", () => {
  it("rows added at the bottom lengthen the Fringe, and undo restores the size and the length together", () => {
    const before = brick(4, 6, 2);

    const after = run(before, A({ type: "resize", edges: edges({ bottom: 3 }) }));

    expect(size(after)).toEqual({ cols: 4, rows: 9, fringeRows: 5 });
    expect(after.undo).toHaveLength(1);
    expect(size(run(after, A({ type: "undo" })))).toEqual({ cols: 4, rows: 6, fringeRows: 2 });
  });

  it("rows removed at the bottom shorten it, never below 0: the rest is cut from the body", () => {
    const before = brick(4, 6, 2);

    expect(size(run(before, A({ type: "resize", edges: edges({ bottom: -1 }) })))).toEqual({ cols: 4, rows: 5, fringeRows: 1 });
    expect(size(run(before, A({ type: "resize", edges: edges({ bottom: -2 }) })))).toEqual({ cols: 4, rows: 4, fringeRows: 0 });
    expect(size(run(before, A({ type: "resize", edges: edges({ bottom: -4 }) })))).toEqual({ cols: 4, rows: 2, fringeRows: 0 });
  });

  it("the body keeps its beads: the Fringe beads are the cells that go, not the body's", () => {
    // 2 body rows of A over 2 Fringe rows of B
    const grid = "0000" + "0000" + "1111" + "1111";
    const after = run(brick(4, 4, 2, grid), A({ type: "resize", edges: edges({ bottom: -1 }) }));

    expect([...after.doc.grid.cells]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1]);
    expect(after.doc.fringeRows).toBe(1);
  });

  it("added rows are empty Fringe rows below the old ones, so no old row changes what it is", () => {
    const grid = "0000" + "0000" + "1111" + "1111";
    const after = run(brick(4, 4, 2, grid), A({ type: "resize", edges: edges({ bottom: 2 }) }));
    const rules = rulesFor(after);

    expect(after.doc.fringeRows).toBe(4);
    // the old body rows 0-1 are still the body: the first strand starts at row 2, and the rows above stay 2 rows
    expect(rules.chartRowCount).toBe(2);
    const strand = rules.chart("top-left").find((l) => l.strand === 1)!;
    expect([...strand.cells].map((i) => Math.floor(i / 4))).toEqual([2, 3, 4, 5]);
  });

  it("the top edge keeps the Fringe length (near miss), and still moves in pairs", () => {
    const before = brick(4, 6, 2);

    expect(size(run(before, A({ type: "resize", edges: edges({ top: 2 }) })))).toEqual({ cols: 4, rows: 8, fringeRows: 2 });
    expect(run(before, A({ type: "resize", edges: edges({ top: 1 }) }))).toBe(before);
  });

  it("a resize that would leave no body row is refused, so Fringe rows never become body rows", () => {
    // 6 rows, 4 Fringe, body of 2: cutting the 2 top rows would leave only Fringe
    const before = brick(4, 6, 4);

    expect(run(before, A({ type: "resize", edges: edges({ top: -2 }) }))).toBe(before);
    // near miss: a body of 3 loses 2 rows and keeps 1
    const three = brick(4, 6, 3);
    expect(size(run(three, A({ type: "resize", edges: edges({ top: -2 }) })))).toEqual({ cols: 4, rows: 4, fringeRows: 3 });
  });

  it("a brick design with no Fringe resizes at the bottom as before: body rows, no Fringe appears", () => {
    expect(size(run(brick(4, 6, 0), A({ type: "resize", edges: edges({ bottom: 2 }) })))).toEqual({ cols: 4, rows: 8, fringeRows: 0 });
  });

  it("peyote resizes at the bottom as before", () => {
    const s = initEditor(makeDoc({ stitch: "peyote", cols: 4, rows: 6, palette }));

    expect(size(run(s, A({ type: "resize", edges: edges({ bottom: 2 }) })))).toEqual({ cols: 4, rows: 8, fringeRows: 0 });
  });

  it("columns change as before, the Fringe length stays (a strand per column)", () => {
    expect(size(run(brick(4, 6, 2), A({ type: "resize", edges: edges({ right: 2 }) })))).toEqual({ cols: 6, rows: 6, fringeRows: 2 });
    expect(rulesFor(run(brick(4, 6, 2), A({ type: "resize", edges: edges({ right: 2 }) }))).fringeStrands).toBe(6);
  });
});

describe("story 36: the save payload carries the Fringe length beside cols and rows", () => {
  it("a brick design sends fringeRows, and the save schema takes it", () => {
    const payload = toSavePayload(brick(4, 6, 2));

    expect(payload).toMatchObject({ cols: 4, rows: 6, fringeRows: 2 });
    expect(designSaveSchema.safeParse(payload).success).toBe(true);
  });

  it("a brick design with none sends 0, so that taking the Fringe away is saved", () => {
    expect(toSavePayload(brick(4, 6, 0))).toMatchObject({ fringeRows: 0 });
  });

  it("the payload follows a change: set, then resize at the bottom", () => {
    const s = run(brick(4, 6, 0), A({ type: "setFringe", rows: 2 }), A({ type: "resize", edges: edges({ bottom: 1 }) }));

    expect(toSavePayload(s)).toMatchObject({ cols: 4, rows: 9, fringeRows: 3 });
  });

  it("a design of another stitch sends no fringeRows (near miss: the size of its payload stays what it was)", () => {
    for (const stitch of ["loom", "peyote", "stringing"]) {
      const payload = toSavePayload(initEditor(makeDoc({ stitch, cols: stitch === "stringing" ? 1 : 4, rows: 6, palette })));

      expect(payload, stitch).not.toHaveProperty("fringeRows");
    }
  });
});

// Review of plan 3c, ADR 0010: Paste and Repeat keep body rows in the body (they are staggered) and Fringe rows in the Fringe
// (they are straight): rows never move from one into the other, and a copy that runs on is cut off where its side ends.
describe("ADR 0010 paste and repeat with Fringe", () => {
  // 4 columns, 8 rows, 2 of them Fringe: body rows 0-5, Fringe rows 6-7. Each row holds its own colour so a moved row shows.
  const rowsText = (rows: string[]) => rows.map((r) => r.repeat(4)).join("");
  const filled = (first: string[]) => rowsText([...first, ...Array(8 - first.length).fill(".")]);
  const doc = (rows: string[]) => brick(4, 8, 2, filled(rows));
  const row = (s: EditorState, k: number) => [...s.doc.grid.cells.slice(k * 4, k * 4 + 4)];
  const select = (top: number, bottom = top) => A({ type: "select", rows: { top, bottom } });

  it("a body row is pasted into another body row, an even number of rows away", () => {
    const s = run(doc(["0", "1"]), select(0), A({ type: "copy" }), A({ type: "paste", atRow: 2 }));

    expect(row(s, 2)).toEqual([0, 0, 0, 0]);
    expect(s.undo).toHaveLength(1);
  });

  it("a body row is not pasted into a Fringe row: nothing changes and no undo entry is made", () => {
    const before = run(doc(["0", "1"]), select(0), A({ type: "copy" }));

    for (const atRow of [6, 7]) {
      const s = run(before, A({ type: "paste", atRow }));
      expect(s.doc.grid.cells, `at row ${atRow}`).toBe(before.doc.grid.cells);
      expect(s.undo).toHaveLength(0);
    }
  });

  it("a Fringe row is not pasted into a body row (even or odd distance), but into the other Fringe row at any distance", () => {
    const before = run(doc(["0", "1", "0", "1", "0", "1", "0"]), select(6), A({ type: "copy" }));

    for (const atRow of [0, 3, 5]) {
      expect(run(before, A({ type: "paste", atRow })).doc.grid.cells, `at row ${atRow}`).toBe(before.doc.grid.cells);
    }
    const into = run(before, A({ type: "paste", atRow: 7 })); // one row away: odd, and fine in the straight Fringe
    expect(row(into, 7)).toEqual([0, 0, 0, 0]);
  });

  it("a pasted block that runs past the end of the body is cut off there, not continued into the Fringe", () => {
    // Rows 0-2 pasted at row 4 would reach row 6; the Fringe row stays empty.
    const s = run(doc(["0", "1", "0"]), select(0, 2), A({ type: "copy" }), A({ type: "paste", atRow: 4 }));

    expect(row(s, 4)).toEqual([0, 0, 0, 0]);
    expect(row(s, 5)).toEqual([1, 1, 1, 1]);
    expect(row(s, 6)).toEqual([-1, -1, -1, -1]);
  });

  it("a block of both body and Fringe rows is not pasted", () => {
    const before = run(doc(["0", "1", "0", "1", "0", "1", "0"]), select(5, 6), A({ type: "copy" }));

    expect(run(before, A({ type: "paste", atRow: 2 })).doc.grid.cells).toBe(before.doc.grid.cells);
  });

  it("repeat copies body rows down to the end of the body and leaves the Fringe empty", () => {
    const s = run(doc(["0", "1"]), select(0, 1), A({ type: "repeat", times: 9 }));

    expect([2, 3, 4, 5].map((k) => row(s, k)[0])).toEqual([0, 1, 0, 1]);
    expect(row(s, 6)).toEqual([-1, -1, -1, -1]);
    expect(row(s, 7)).toEqual([-1, -1, -1, -1]);
  });

  it("near miss: a repeat of body rows is cut off at the end of the body even when the copy would end inside the Fringe", () => {
    // Rows 2-4 (3 rows, so odd) are refused; rows 2-3 repeated twice would fill 4-5 and then 6-7.
    const s = run(doc(["0", "1", "0", "1"]), select(2, 3), A({ type: "repeat", times: 2 }));

    expect(row(s, 4)).toEqual([0, 0, 0, 0]);
    expect(row(s, 5)).toEqual([1, 1, 1, 1]);
    expect(row(s, 6)).toEqual([-1, -1, -1, -1]);
  });

  it("repeat of a Fringe row fills the rest of the Fringe, with any selection height; repeat across both sides is refused", () => {
    const s = run(doc(["0", "1", "0", "1", "0", "1", "1"]), select(6), A({ type: "repeat", times: 5 }));
    expect(row(s, 7)).toEqual([1, 1, 1, 1]);

    const before = run(doc(["0", "1", "0", "1", "0", "1", "1"]), select(5, 6));
    expect(run(before, A({ type: "repeat", times: 1 })).doc.grid.cells).toBe(before.doc.grid.cells);
  });

  it("a repeat whose first copy would start in the Fringe is refused", () => {
    // Rows 4-5 repeated would start at row 6.
    const before = run(doc(["0", "1", "0", "1", "0", "1"]), select(4, 5));

    expect(run(before, A({ type: "repeat", times: 1 })).doc.grid.cells).toBe(before.doc.grid.cells);
  });

  it("a brick design with no Fringe pastes and repeats as before: to the last row, even shifts only (near miss)", () => {
    const plain = initEditor(makeDoc({ stitch: "brick", cols: 4, rows: 8, grid: filled(["0", "1"]), palette }));
    const repeated = run(plain, select(0, 1), A({ type: "repeat", times: 9 }));

    expect([2, 3, 4, 5, 6, 7].map((k) => row(repeated, k)[0])).toEqual([0, 1, 0, 1, 0, 1]);
    const odd = run(plain, select(0), A({ type: "copy" }));
    expect(run(odd, A({ type: "paste", atRow: 3 })).doc.grid.cells).toBe(odd.doc.grid.cells);
  });
});

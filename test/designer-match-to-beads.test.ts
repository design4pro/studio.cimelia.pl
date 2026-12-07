/**
 * Match to beads, spec #75, ticket #83: the editor reducer's `matchToBeads`. Pure module.
 */
import { describe, expect, it } from "vitest";
import { editorReducer, initEditor, type EditorAction, type EditorState } from "~/lib/designer/editor-state";
import { toSavePayload } from "~/lib/designer/save-payload";
import { designSaveSchema } from "~/lib/schemas";
import { beadColor, customColor, makeDoc } from "./designer-fixtures";

const run = (s: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, s);
const cells = (s: EditorState) => [...s.doc.grid.cells];
/** "symbol label" per Palette entry. */
const entries = (s: EditorState) => s.doc.palette.map((p) => `${p.symbol} ${p.label}`);

/** `matchToBeads` of [Palette index, bead id] pairs; each Bead arrives with no symbol, as from the Bead source. */
const match = (...pairs: [number, string][]): EditorAction => ({
  type: "matchToBeads",
  rows: pairs.map(([index, beadId]) => {
    const { symbol: _, ...entry } = beadColor(beadId, "Z") as Extract<ReturnType<typeof beadColor>, { kind: "bead" }>;
    return { index, entry };
  }),
});

/** 6 x 1: red (A), Bead x (B), blue (C), green (D), red again, empty. Red, blue and green are Custom colours. */
function ready() {
  const palette = [customColor("A"), beadColor("x", "B"), customColor("C", "#0000ff", "blue"), customColor("D", "#00ff00", "green")];
  return initEditor(makeDoc({ cols: 6, rows: 1, grid: "01230.", palette }));
}

describe("matchToBeads", () => {
  it("stories 23 and 26: only the rows given change, each to its Bead with its symbol kept; cells stay put", () => {
    const s = run(ready(), match([0, "n"], [3, "m"]));
    expect(entries(s)).toEqual(["A Bead n", "B Bead x", "C blue", "D Bead m"]);
    expect(cells(s)).toEqual([0, 1, 2, 3, 0, -1]);
  });

  it("story 25: all rows are one history entry, so one Undo reverts the whole match; clipboard cleared", () => {
    const before = run(ready(), { type: "select", rows: { top: 0, bottom: 0 } }, { type: "copy" });
    const s = run(before, match([0, "n"], [2, "m"], [3, "o"]));
    expect(s.undo).toHaveLength(1);
    expect(s.undo[0].kind).toBe("doc");
    expect(s.version).toBe(before.version + 1);
    expect(s.clipboard).toBeNull();

    const undone = run(s, { type: "undo" });
    expect(undone.doc).toEqual(before.doc);
    expect(undone.undo).toHaveLength(0);
    expect(run(undone, { type: "redo" }).doc).toEqual(s.doc);
  });

  it("story 26: two Custom colours matching one Bead merge into the first, and later rows still hit their own colour", () => {
    const s = run(ready(), match([0, "n"], [2, "n"], [3, "m"]));
    expect(entries(s)).toEqual(["A Bead n", "B Bead x", "D Bead m"]);
    expect(cells(s)).toEqual([0, 1, 0, 2, 0, -1]);
  });

  it("story 26: a Bead already in the Palette takes the cells, whatever the order of its entry and the row", () => {
    const s = run(ready(), match([0, "x"], [2, "x"], [3, "m"]));
    expect(entries(s)).toEqual(["B Bead x", "D Bead m"]);
    expect(cells(s)).toEqual([0, 0, 0, 1, 0, -1]);
  });

  it("story 7: the selected and second colours follow their entry into the merged one", () => {
    const picked = run(ready(), { type: "setColor", index: 2 }, { type: "setColor2", index: 3 });
    // Blue joins Bead x (index 0 once red has joined it too); green moves down to index 1.
    expect(run(picked, match([0, "x"], [2, "x"]))).toMatchObject({ color: 0, color2: 1 });
  });

  it("story 5: Locked cells change colour with their entry and stay locked", () => {
    // Lock cell 2 (blue) with the mask tool.
    const before = run(ready(), { type: "setTool", tool: "mask" }, { type: "strokeStart", cell: 2 }, { type: "strokeEnd" });
    const s = run(before, match([2, "x"]));
    expect(cells(s)).toEqual([0, 1, 1, 2, 0, -1]);
    expect([...s.doc.mask!]).toEqual([0, 0, 1, 0, 0, 0]);
  });

  it("a second row for an entry already replaced is skipped; empty cells stay empty", () => {
    const s = run(ready(), match([0, "n"], [0, "x"]));
    expect(entries(s)).toEqual(["A Bead n", "B Bead x", "C blue", "D green"]);
    expect(cells(s)).toEqual([0, 1, 2, 3, 0, -1]);
  });

  it("no rows, a row outside the Palette and a running stroke change nothing", () => {
    const s = ready();
    for (const action of [match(), match([-1, "n"]), match([4, "n"]), match([1, "x"])]) expect(run(s, action)).toBe(s);
    const drawing = run(s, { type: "strokeStart", cell: 5 });
    expect(run(drawing, match([0, "n"]))).toBe(drawing);
  });

  it("story 45: the Design after a merging match passes the save schema", () => {
    const payload = toSavePayload(run(ready(), match([0, "n"], [2, "n"], [3, "x"])));
    expect(designSaveSchema.safeParse(payload).error).toBeUndefined();
    expect(payload.grid).toBe("01010.");
    expect(payload.palette).toEqual([
      { kind: "bead", beadId: "n", symbol: "A" },
      { kind: "bead", beadId: "x", symbol: "B" },
    ]);
  });
});

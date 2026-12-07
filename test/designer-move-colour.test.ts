/**
 * Reorder Palette entries (spec #75, ticket #80): the `moveColor` reducer action. Pure module.
 */
import { describe, expect, it } from "vitest";
import { encodeMask } from "~/lib/beading/grid";
import { editorReducer, initEditor, type EditorAction, type EditorState } from "~/lib/designer/editor-state";
import { toSavePayload } from "~/lib/designer/save-payload";
import { designSaveSchema } from "~/lib/schemas";
import { customColor, makeDoc } from "./designer-fixtures";

const run = (s: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, s);
const cells = (s: EditorState) => [...s.doc.grid.cells];
const symbols = (s: EditorState) => s.doc.palette.map((p) => p.symbol);
const hexes = (s: EditorState) => s.doc.palette.map((p) => p.hex);
/** What the user sees: the colour of each cell (null when empty). */
const painted = (s: EditorState) => cells(s).map((v) => (v < 0 ? null : s.doc.palette[v].hex));

const RED = "#ff0000";
const GREEN = "#00ff00";
const BLUE = "#0000ff";

/** One row: red, green, blue, empty, red. Palette A red, B green, C blue. */
const ready = (over: Parameters<typeof makeDoc>[0] = {}) =>
  initEditor(
    makeDoc({
      cols: 5,
      rows: 1,
      grid: "012.0",
      palette: [customColor("A", RED), customColor("B", GREEN), customColor("C", BLUE)],
      ...over,
    }),
  );

describe("moveColor (spec #75, reorder)", () => {
  it("decisions 35, 36 (stories): the entry goes down to its new place; cells keep their colours and entries their symbols", () => {
    const s = run(ready(), { type: "moveColor", from: 0, to: 2 });
    expect(hexes(s)).toEqual([GREEN, BLUE, RED]);
    expect(symbols(s)).toEqual(["B", "C", "A"]);
    expect(painted(s)).toEqual([RED, GREEN, BLUE, null, RED]);
  });

  it("decisions 35, 36 (stories): the entry goes up to its new place, before the ones it passes", () => {
    const s = run(ready(), { type: "moveColor", from: 2, to: 0 });
    expect(symbols(s)).toEqual(["C", "A", "B"]);
    expect(painted(s)).toEqual([RED, GREEN, BLUE, null, RED]);
  });

  /** The two painting colours, by what they look like. */
  const selected = (s: EditorState) => [s.doc.palette[s.color]?.hex, s.doc.palette[s.color2]?.hex];

  it("decision 41 (story): the selected and second colour stay the same colours", () => {
    const before = run(ready(), { type: "setColor", index: 0 }, { type: "setColor2", index: 1 });
    const moved = run(before, { type: "moveColor", from: 0, to: 2 }); // the selected one moves, the second shifts
    expect(selected(moved)).toEqual([RED, GREEN]);
  });

  it("decision 40 (story): one move is one history entry; Undo and Redo restore it, with the same colours selected", () => {
    const before = run(ready(), { type: "setColor", index: 0 }, { type: "setColor2", index: 2 });
    const moved = run(before, { type: "moveColor", from: 0, to: 2 });
    expect(moved.undo).toHaveLength(1);
    expect(moved.version).toBe(before.version + 1);

    const undone = run(moved, { type: "undo" });
    expect(hexes(undone)).toEqual([RED, GREEN, BLUE]);
    expect(cells(undone)).toEqual(cells(before));
    expect(selected(undone)).toEqual([RED, BLUE]);

    const redone = run(undone, { type: "redo" });
    expect(hexes(redone)).toEqual([GREEN, BLUE, RED]);
    expect(cells(redone)).toEqual(cells(moved));
    expect(selected(redone)).toEqual([RED, BLUE]);
  });

  it("decision locked cells: the mask is untouched, and the copied rows are dropped (they hold palette numbers)", () => {
    const masked = ready({ mask: encodeMask(Uint8Array.from([1, 0, 1, 0, 0])) });
    const copied = run(masked, { type: "select", rows: { top: 0, bottom: 0 } }, { type: "copy" });
    expect(copied.clipboard).not.toBeNull();
    const s = run(copied, { type: "moveColor", from: 0, to: 2 });
    expect([...s.doc.mask!]).toEqual([1, 0, 1, 0, 0]);
    expect(s.clipboard).toBeNull();
  });

  it("decision 45 (story): the moved design passes the save schema", () => {
    const payload = toSavePayload(run(ready(), { type: "moveColor", from: 0, to: 2 }));
    expect(designSaveSchema.safeParse(payload).success).toBe(true);
    expect(payload.grid).toBe("201.2");
    expect(payload.palette.map((p) => p.symbol)).toEqual(["B", "C", "A"]);
  });

  it("near miss: a move to the same place, or from or to outside the Palette, changes nothing", () => {
    const before = ready();
    const moves = [
      [1, 1],
      [-1, 0],
      [0, -1],
      [3, 0],
      [0, 3],
      [0.5, 1],
      [0, 1.5],
    ];
    for (const [from, to] of moves) {
      expect(run(before, { type: "moveColor", from, to }), `${from} -> ${to}`).toBe(before);
    }
  });
});

/** "Remove unused" through the editor reducer (spec #75, ticket #81). Pure module. */
import { describe, expect, it } from "vitest";
import { editorReducer, initEditor, type EditorAction, type EditorState } from "~/lib/designer/editor-state";
import { toSavePayload } from "~/lib/designer/save-payload";
import { designSaveSchema } from "~/lib/schemas";
import { customColor, makeDoc } from "./designer-fixtures";

const run = (s: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, s);
const symbols = (s: EditorState) => s.doc.palette.map((p) => p.symbol);
/** What each cell shows: its entry's hex, or null when empty. */
const shown = (s: EditorState) => [...s.doc.grid.cells].map((v) => s.doc.palette[v]?.hex ?? null);

const RED = "#ff0000";
const GREEN = "#00ff00";
const BLUE = "#0000ff";
const BLACK = "#000000";

/** 4 x 1 loom, entries A (unused), B, C (unused), D; the cells show B, D, empty, B. */
function ready() {
  return initEditor(
    makeDoc({
      cols: 4,
      rows: 1,
      grid: "13.1",
      palette: [customColor("A", RED), customColor("B", GREEN), customColor("C", BLUE), customColor("D", BLACK)],
    }),
  );
}

describe("removeUnused", () => {
  it("user story 35, 36: drops the entries no cell uses; every cell keeps its colour and the rest keep their symbols", () => {
    const s = run(ready(), { type: "removeUnused" });
    expect(symbols(s)).toEqual(["B", "D"]);
    expect(shown(s)).toEqual([GREEN, BLACK, null, GREEN]);
    expect([...s.doc.grid.cells]).toEqual([0, 1, -1, 0]);
  });

  it("user story 40: is one doc history entry: one Undo restores grid and Palette, the mask stays, the version rises, the clipboard goes", () => {
    const base = ready();
    // Cell 0 is locked and filled, cell 2 locked and empty.
    const locked = run(
      base,
      { type: "setTool", tool: "mask" },
      { type: "strokeStart", cell: 0 },
      { type: "strokeEnd" },
      { type: "strokeStart", cell: 2 },
      { type: "strokeEnd" },
    );
    const before = run(locked, { type: "select", rows: { top: 0, bottom: 0 } }, { type: "copy" });
    expect(before.clipboard).not.toBeNull();

    const s = run(before, { type: "removeUnused" });
    expect(s.undo).toHaveLength(before.undo.length + 1);
    expect(s.undo.at(-1)?.kind).toBe("doc");
    expect(s.version).toBeGreaterThan(before.version);
    expect(s.clipboard).toBeNull();
    expect([...s.doc.mask!]).toEqual([1, 0, 1, 0]);

    const back = run(s, { type: "undo" });
    expect(symbols(back)).toEqual(["A", "B", "C", "D"]);
    expect([...back.doc.grid.cells]).toEqual([1, 3, -1, 1]);
    expect([...back.doc.mask!]).toEqual([1, 0, 1, 0]);
    expect(symbols(run(back, { type: "redo" }))).toEqual(["B", "D"]);
  });

  it("user story 39: when every entry is used it changes nothing: no history entry, no version bump", () => {
    const before = run(ready(), { type: "removeUnused" });
    const s = run(before, { type: "removeUnused" });
    expect(s).toBe(before);
  });

  it("keeps the selected colour and second colour on the same colour (user story 41)", () => {
    const before = run(ready(), { type: "setColor", index: 3 }, { type: "setColor2", index: 1 });
    const s = run(before, { type: "removeUnused" });
    expect(s.doc.palette[s.color].hex).toBe(BLACK);
    expect(s.doc.palette[s.color2].hex).toBe(GREEN);
  });

  it("when the selected colours are removed as unused, the first entry is selected and the second colour becomes none", () => {
    const before = run(ready(), { type: "setColor", index: 2 }, { type: "setColor2", index: 0 });
    const s = run(before, { type: "removeUnused" });
    expect(s.color).toBe(0);
    expect(s.color2).toBe(-1);
  });

  it("waits while a stroke is in progress", () => {
    const before = run(ready(), { type: "setTool", tool: "pencil" }, { type: "strokeStart", cell: 2 });
    expect(before.stroke).not.toBeNull();
    expect(run(before, { type: "removeUnused" })).toBe(before);
  });

  it("an empty grid leaves an empty Palette and no selected colour", () => {
    const s = run(initEditor(makeDoc({ palette: [customColor("A"), customColor("B")] })), { type: "removeUnused" });
    expect(s.doc.palette).toEqual([]);
    expect(s.color).toBe(-1);
  });

  it("user story 45: the result is a save payload the save schema accepts", () => {
    const payload = toSavePayload(run(ready(), { type: "removeUnused" }));
    expect(designSaveSchema.safeParse(payload).success).toBe(true);
  });
});

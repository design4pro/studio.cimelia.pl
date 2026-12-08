/**
 * Replace (a colour), spec #75, ticket #78: the editor reducer's `replaceColor`. Pure module.
 */
import { describe, expect, it } from "vitest";
import { editorReducer, initEditor, type EditorAction, type EditorState } from "~/lib/designer/editor-state";
import { toSavePayload } from "~/lib/designer/save-payload";
import { designSaveSchema } from "~/lib/schemas";
import { beadColor, customColor, makeDoc } from "./designer-fixtures";

const run = (s: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, s);
const cells = (s: EditorState) => [...s.doc.grid.cells];

/** `replaceColor` with the picker's Bead `beadId`, which arrives with no symbol of its own. */
const replace = (index: number, beadId: string, hex = "#00ff00"): EditorAction => {
  const { symbol: _, ...entry } = beadColor(beadId, "Z", hex) as Extract<ReturnType<typeof beadColor>, { kind: "bead" }>;
  return { type: "replaceColor", index, entry };
};

/** 4 x 1: a Custom colour (A), Bead x (B), Bead y (C), empty. */
function ready(over: Parameters<typeof makeDoc>[0] = {}) {
  const palette = [customColor("A"), beadColor("x", "B"), beadColor("y", "C")];
  return initEditor(makeDoc({ cols: 4, rows: 1, grid: "012.", palette, ...over }));
}

describe("replaceColor", () => {
  it("stories 1 and 2: the entry takes the new Bead and keeps its symbol; every cell stays on the entry", () => {
    const s = run(ready(), replace(1, "new"));
    expect(s.doc.palette[1]).toMatchObject({ kind: "bead", beadId: "new", symbol: "B", hex: "#00ff00", label: "Bead new" });
    expect(s.doc.palette.map((p) => p.symbol)).toEqual(["A", "B", "C"]);
    expect(cells(s)).toEqual([0, 1, 2, -1]);
  });

  it("stories 3 and 9: one history entry, the version goes up and the row clipboard is cleared; Undo and Redo", () => {
    const before = run(ready(), { type: "select", rows: { top: 0, bottom: 0 } }, { type: "copy" });
    const s = run(before, replace(1, "new"));
    expect(s.undo).toHaveLength(1);
    expect(s.undo[0].kind).toBe("doc");
    expect(s.version).toBe(before.version + 1);
    expect(s.clipboard).toBeNull();

    const undone = run(s, { type: "undo" });
    expect(undone.doc).toEqual(before.doc);
    expect(undone.undo).toHaveLength(0);
    expect(run(undone, { type: "redo" }).doc).toEqual(s.doc);
  });

  it("story 4: a Bead that already has an entry takes the cells, the old entry goes, and one Undo puts both back", () => {
    const before = ready();
    const s = run(before, replace(1, "y"));
    expect(s.doc.palette).toEqual([before.doc.palette[0], before.doc.palette[2]]);
    expect(cells(s)).toEqual([0, 1, 1, -1]);
    expect(s.undo).toHaveLength(1);
    expect(run(s, { type: "undo" }).doc).toEqual(before.doc);
  });

  it("stories 4 and 45: merging into an earlier or a later entry keeps every cell on a colour inside the Palette", () => {
    const palette = [beadColor("x", "A"), beadColor("y", "B"), beadColor("z", "C")];
    const earlier = run(ready({ palette }), replace(2, "x"));
    expect(cells(earlier)).toEqual([0, 1, 0, -1]);
    expect(earlier.doc.palette.map((p) => p.symbol)).toEqual(["A", "B"]);
    const later = run(ready({ palette }), replace(0, "z"));
    expect(cells(later)).toEqual([1, 0, 1, -1]);
    expect(later.doc.palette.map((p) => p.symbol)).toEqual(["B", "C"]);
  });

  it("story 7: the selected and second colours stay on their entry, and follow it into the merged one", () => {
    const picked = run(ready(), { type: "setColor", index: 1 }, { type: "setColor2", index: 2 });
    expect(run(picked, replace(1, "new"))).toMatchObject({ color: 1, color2: 2 });
    // Bead x joins Bead y, which moves down to index 1.
    expect(run(picked, replace(1, "y"))).toMatchObject({ color: 1, color2: 1 });
    // The Custom colour at 0 goes, so both selections move down with their entries.
    expect(run(picked, replace(0, "y"))).toMatchObject({ color: 0, color2: 1 });
  });

  it("story 5: Locked cells change colour with their entry and stay locked", () => {
    // Lock cell 1 (Bead x) with the mask tool.
    const before = run(ready(), { type: "setTool", tool: "mask" }, { type: "strokeStart", cell: 1 }, { type: "strokeEnd" });
    const s = run(before, replace(1, "y"));
    expect(cells(s)).toEqual([0, 1, 1, -1]);
    expect([...s.doc.mask!]).toEqual([0, 1, 0, 0]);
    expect([...run(before, replace(1, "new")).doc.mask!]).toEqual([0, 1, 0, 0]);
  });

  it("story 6: a Custom colour becomes a Bead entry", () => {
    const s = run(ready(), replace(0, "new"));
    expect(s.doc.palette[0]).toMatchObject({ kind: "bead", beadId: "new", symbol: "A" });
    expect(cells(s)).toEqual([0, 1, 2, -1]);
  });

  it("the entry's own Bead, an index outside the Palette and a running stroke change nothing", () => {
    const s = ready();
    for (const action of [replace(1, "x"), replace(-1, "new"), replace(3, "new"), replace(0.5, "new")]) expect(run(s, action)).toBe(s);
    const drawing = run(s, { type: "strokeStart", cell: 3 });
    expect(run(drawing, replace(1, "new"))).toBe(drawing);
  });

  describe("one Bead already in two entries (spec #105)", () => {
    const palette = [beadColor("x", "A"), beadColor("x", "B"), beadColor("y", "C")];

    it("spec #105: each entry's own Bead changes nothing, so the two are not joined", () => {
      const s = ready({ palette });
      for (const action of [replace(0, "x"), replace(1, "x")]) expect(run(s, action)).toBe(s);
    });

    it("spec #105 story 24: with one Colourway, another entry replaced with that Bead still joins", () => {
      const s = run(ready({ palette }), replace(2, "x"));
      expect(s.doc.palette.map((p) => p.symbol)).toEqual(["A", "B"]);
      expect(cells(s)).toEqual([0, 1, 0, -1]);
    });

    it("spec #105: the save payload keeps both entries and passes the save schema", () => {
      const payload = toSavePayload(ready({ palette }));
      expect(designSaveSchema.safeParse(payload).error).toBeUndefined();
      expect(payload.palette).toEqual([
        { kind: "bead", beadId: "x", symbol: "A" },
        { kind: "bead", beadId: "x", symbol: "B" },
        { kind: "bead", beadId: "y", symbol: "C" },
      ]);
    });
  });

  it("story 45: the Design after a Replace passes the save schema, with the new Bead in the payload", () => {
    const merged = run(ready(), replace(0, "new"), replace(1, "new"));
    const payload = toSavePayload(merged);
    expect(designSaveSchema.safeParse(payload).error).toBeUndefined();
    expect(payload.grid).toBe("001.");
    expect(payload.palette).toEqual([
      { kind: "bead", beadId: "new", symbol: "A" },
      { kind: "bead", beadId: "y", symbol: "C" },
    ]);
  });
});

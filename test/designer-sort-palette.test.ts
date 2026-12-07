/**
 * Sort the Palette (ticket #79, spec #75; titles name the spec's user stories). Reducer seam.
 */
import { describe, expect, it } from "vitest";
import { SYMBOLS } from "~/lib/beading/palette";
import { editorReducer, initEditor, type EditorAction, type EditorState } from "~/lib/designer/editor-state";
import { toSavePayload } from "~/lib/designer/save-payload";
import { designSaveSchema } from "~/lib/schemas";
import { beadColor, customColor, makeDoc, type PaletteViewT } from "./designer-fixtures";

type Sort = Extract<EditorAction, { type: "sortPalette" }>;

const run = (s: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, s);
const sort = (by: Sort["by"], direction: Sort["direction"] = "asc", reassignSymbols = false): Sort => ({
  type: "sortPalette",
  by,
  direction,
  reassignSymbols,
});
const labels = (s: EditorState) => s.doc.palette.map((p) => p.label);
const symbols = (s: EditorState) => s.doc.palette.map((p) => p.symbol);
/** What each cell shows: its colour's name, "." when empty. */
const shown = (s: EditorState) => [...s.doc.grid.cells].map((v) => (v < 0 ? "." : s.doc.palette[v].label));

/** red is on 1 cell, green on 3, blue on 2. */
function counted() {
  return initEditor(
    makeDoc({
      cols: 7,
      rows: 1,
      grid: "012112.",
      palette: [customColor("A", "#ff0000", "red"), customColor("B", "#00ff00", "green"), customColor("C", "#0000ff", "blue")],
    }),
  );
}

describe("sort by count", () => {
  it("story 29, 35, 36: puts the most used colour first; cells keep their colour and symbols stay with their entries", () => {
    const s = run(counted(), sort("count", "desc"));
    expect(labels(s)).toEqual(["green", "blue", "red"]);
    expect(symbols(s)).toEqual(["B", "C", "A"]);
    expect(shown(s)).toEqual(["red", "green", "blue", "green", "green", "blue", "."]);
  });

  it("story 40: is one undo step, and marks the design as changed", () => {
    const before = counted();
    const sorted = run(before, sort("count", "desc"));
    expect(sorted.undo).toHaveLength(1);
    expect(sorted.version).toBe(before.version + 1);
    const back = run(sorted, { type: "undo" });
    expect(labels(back)).toEqual(["red", "green", "blue"]);
    expect([...back.doc.grid.cells]).toEqual([0, 1, 2, 1, 1, 2, -1]);
    expect(labels(run(back, { type: "redo" }))).toEqual(["green", "blue", "red"]);
  });
});

/** An entry of a bead with this code (null for a bead without one). */
const coded = (code: string | null, symbol: string, label = code ?? "") => ({ ...beadColor(label, symbol), code, label }) as PaletteViewT;
const custom = (label: string, symbol: string) => customColor(symbol, "#ff0000", label);
const sorted = (palette: PaletteViewT[], by: Sort["by"], direction: Sort["direction"]) =>
  labels(run(initEditor(makeDoc({ palette })), sort(by, direction)));

describe("ties and selected colours", () => {
  // y and z are on no cell, x on one.
  const tied = () => initEditor(makeDoc({ cols: 1, rows: 1, grid: "1", palette: [custom("y", "A"), custom("x", "B"), custom("z", "C")] }));

  it("story 32: equal counts keep their current order, ascending and descending", () => {
    expect(labels(run(tied(), sort("count", "asc")))).toEqual(["y", "z", "x"]);
    expect(labels(run(tied(), sort("count", "desc")))).toEqual(["x", "y", "z"]);
  });

  it("story 41: the painting colour and the second colour stay the same colours", () => {
    const s = run(counted(), { type: "setColor", index: 0 }, { type: "setColor2", index: 2 }, sort("count", "desc"));
    expect(s.doc.palette[s.color].label).toBe("red");
    expect(s.doc.palette[s.color2].label).toBe("blue");
  });
});

describe("re-assign symbols", () => {
  it("story 37: ticked, the sorted Palette gets the list's symbols in order, in the same undo step", () => {
    const s = run(counted(), sort("count", "desc", true));
    expect(labels(s)).toEqual(["green", "blue", "red"]);
    expect(symbols(s)).toEqual(["A", "B", "C"]);
    expect(shown(s)).toEqual(["red", "green", "blue", "green", "green", "blue", "."]);
    expect(s.undo).toHaveLength(1);
    expect(symbols(run(s, { type: "undo" }))).toEqual(["A", "B", "C"]);
    expect(labels(run(s, { type: "undo" }))).toEqual(["red", "green", "blue"]);
  });

  it("story 37: keeping the current order re-assigns symbols only, from the 62-symbol list", () => {
    // 25 colours with the symbols back to front: the 25th symbol of the list is "a", after A–Z without I and O.
    const palette = Array.from({ length: 25 }, (_, i) => custom(`c${i}`, SYMBOLS[24 - i]));
    const before = initEditor(makeDoc({ palette }));
    const s = run(before, sort("keep", "asc", true));
    expect(labels(s)).toEqual(labels(before));
    expect(symbols(s).join("")).toBe("ABCDEFGHJKLMNPQRSTUVWXYZa");
    expect(symbols(run(s, { type: "undo" }))).toEqual(symbols(before));
  });

  it("a sort that changes nothing adds no undo step", () => {
    const before = counted();
    for (const action of [sort("keep"), sort("keep", "asc", true)]) {
      const s = run(before, action);
      expect(s.undo).toHaveLength(0);
      expect(s.version).toBe(before.version);
    }
  });
});

describe("undo and redo of a sort that re-assigns symbols", () => {
  const selected = (s: EditorState) => [s.doc.palette[s.color].label, s.doc.palette[s.color2].label];

  it("story 41: the painting colour and the second colour stay the same colours", () => {
    const s = run(counted(), { type: "setColor", index: 0 }, { type: "setColor2", index: 2 }, sort("count", "desc", true));
    const back = run(s, { type: "undo" });
    expect(selected(back)).toEqual(["red", "blue"]);
    expect(selected(run(back, { type: "redo" }))).toEqual(["red", "blue"]);
  });

  it("story 41: follows the colours picked after the sort, and leaves an unset second colour unset", () => {
    const s = run(counted(), sort("count", "desc", true), { type: "setColor", index: 0 });
    const back = run(s, { type: "undo" });
    expect(back.doc.palette[back.color].label).toBe("green");
    expect(back.color2).toBe(-1);
  });
});

describe("what a sort clears and where it works", () => {
  it("story 40: clears the row clipboard, which holds palette numbers", () => {
    const copied = run(counted(), { type: "select", rows: { top: 0, bottom: 0 } }, { type: "copy" });
    expect(copied.clipboard).not.toBeNull();
    expect(run(copied, sort("count", "desc")).clipboard).toBeNull();
  });

  it("story 44: sorts a peyote design the same way, cells keeping their colour", () => {
    const palette = [custom("red", "A"), custom("green", "B")];
    const before = initEditor(makeDoc({ stitch: "peyote", cols: 3, rows: 2, grid: "011.11", palette }));
    expect(before.stitch).toBe("peyote");
    const s = run(before, sort("count", "desc"));
    expect(labels(s)).toEqual(["green", "red"]);
    expect(shown(s)).toEqual(["red", "green", "green", ".", "green", "green"]);
    expect(designSaveSchema.safeParse(toSavePayload(s)).success).toBe(true);
  });
});

describe("what a sort leaves alone", () => {
  it("story 45: locked cells stay, and the result is a document the save schema accepts", () => {
    const start = run(counted(), { type: "setTool", tool: "mask" }, { type: "strokeStart", cell: 0 }, { type: "strokeEnd" });
    const s = run(start, sort("count", "desc", true));
    expect(s.doc.mask).toEqual(start.doc.mask);
    expect(designSaveSchema.safeParse(toSavePayload(s)).success).toBe(true);
  });
});

describe("sort by code", () => {
  // As numbers: 2 before 10. Case ignored: tr-5 sits between TR-2 and TR-10.
  const mixed = () => [custom("zielony", "A"), coded("TR-10", "B"), coded("tr-5", "C"), custom("Beż", "D"), coded("TR-2", "E")];

  it("story 30, 31: beads by code in natural order, case ignored, then custom colours by name", () => {
    expect(sorted(mixed(), "code", "asc")).toEqual(["TR-2", "tr-5", "TR-10", "Beż", "zielony"]);
  });

  it("story 30, 31: descending reverses each group; custom colours stay after the beads", () => {
    expect(sorted(mixed(), "code", "desc")).toEqual(["TR-10", "tr-5", "TR-2", "zielony", "Beż"]);
  });

  it("story 32: the same code in another case is a tie and keeps its order; a code with a suffix is not a tie", () => {
    const palette = [coded("TR-8F", "A"), coded("tr-8", "B", "first"), coded("TR-8", "C", "second")];
    expect(sorted(palette, "code", "asc")).toEqual(["first", "second", "TR-8F"]);
    expect(sorted(palette, "code", "desc")).toEqual(["TR-8F", "first", "second"]);
  });

  it("story 31: a bead without a code comes after the coded beads and before custom colours", () => {
    const palette = [custom("a custom", "A"), coded(null, "B", "no code"), coded("TR-1", "C")];
    expect(sorted(palette, "code", "asc")).toEqual(["TR-1", "no code", "a custom"]);
    expect(sorted(palette, "code", "desc")).toEqual(["TR-1", "no code", "a custom"]);
  });
});

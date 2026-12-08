/**
 * Colourways in the editor (spec #105, ticket #109): add, rename, delete and switch in the editor reducer, and what
 * the save payload sends. The stories are those of spec #105. Pure modules.
 */
import { describe, expect, it } from "vitest";
import { colourwayNameError } from "~/lib/designer/colorways";
import { editorReducer, initEditor, type EditorAction, type EditorState } from "~/lib/designer/editor-state";
import { toSavePayload } from "~/lib/designer/save-payload";
import { designSaveSchema } from "~/lib/schemas";
import { beadColor, customColor, makeDoc } from "./designer-fixtures";

const RED = "#ff0000";
const GREEN = "#00ff00";
const BLUE = "#0000ff";
const GOLD = "#ffd700";

/** One row of two cells, entries A and B. The Current colourway is the unnamed one, red and green. */
const single = (over: Parameters<typeof makeDoc>[0] = {}) =>
  initEditor(makeDoc({ cols: 2, rows: 1, grid: "01", palette: [customColor("A", RED), customColor("B", GREEN)], ...over }));

/** The same with a second Colourway "Blue", a blue custom colour and a gold Bead. */
const two = (over: Parameters<typeof makeDoc>[0] = {}) =>
  single({ colorways: [{ name: "Blue", palette: [customColor("A", BLUE), beadColor("gold", "B", GOLD)] }], ...over });

const savable = (s: EditorState) => {
  const payload = toSavePayload(s);
  expect(designSaveSchema.safeParse(payload).error?.issues).toBeUndefined();
  return payload;
};

const run = (s: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, s);
/** What the user sees: the current name, and the colour of each Palette entry. */
const current = (s: EditorState) => [s.doc.colorwayName, ...s.doc.palette.map((p) => p.hex)];
/** The other Colourways the same way, by name (their order in the document says nothing). */
const others = (s: EditorState) =>
  s.doc.colorways.map((c) => [c.name, ...c.palette.map((p) => p.hex)]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
const symbols = (s: EditorState) => s.doc.palette.map((p) => p.symbol);

describe("a name with control characters (as the save schema reads it)", () => {
  it("spec #105 names: add and rename keep the name without them", () => {
    const added = run(single(), { type: "addColorway", name: " Ea\u0001rth\u009f " });
    expect(added.doc.colorwayName).toBe("Earth");
    expect(run(added, { type: "renameColorway", name: "Sea\u0007 " }).doc.colorwayName).toBe("Sea");
  });

  it("spec #105 names: one that is then empty or taken is refused", () => {
    expect(colourwayNameError("\u0001\u0002", [])).toEqual({ kind: "empty" });
    expect(colourwayNameError("Bl\u0001ue", ["Blue"])).toEqual({ kind: "taken", name: "Blue" });
    expect(colourwayNameError(`${"n".repeat(40)}\u0001`, [])).toBeNull();
    const s = two();
    expect(run(s, { type: "addColorway", name: "\u0001" })).toBe(s);
  });
});

describe("switch", () => {
  const before = run(two(), { type: "setColor", index: 1 }, { type: "select", rows: { top: 0, bottom: 0 } }, { type: "copy" });
  const switched = run(before, { type: "switchColorway", name: "Blue" });

  it("stories 6 and 7: the other Colourway's Palette becomes the Palette, over the same cells and selected place", () => {
    expect(current(switched)).toEqual(["Blue", BLUE, GOLD]);
    expect(others(switched)).toEqual([[null, RED, GREEN]]);
    expect([...switched.doc.grid.cells]).toEqual([0, 1]);
    expect(switched.color).toBe(1);
  });

  it("stories 12 and 14: one undo step that marks the Design changed and drops the copied rows; Undo and Redo restore it", () => {
    expect(switched.undo).toHaveLength(1);
    expect(switched.version).toBe(before.version + 1);
    expect(before.clipboard).not.toBeNull();
    expect(switched.clipboard).toBeNull();

    const undone = run(switched, { type: "undo" });
    expect([current(undone), others(undone), undone.color]).toEqual([[null, RED, GREEN], [["Blue", BLUE, GOLD]], 1]);
    const redone = run(undone, { type: "redo" });
    expect([current(redone), others(redone), redone.color]).toEqual([["Blue", BLUE, GOLD], [[null, RED, GREEN]], 1]);
  });

  it("story 26: the symbols stay the current ones, whatever the other Colourway held", () => {
    const s = run(two(), { type: "setSymbol", index: 0, symbol: "Z" }, { type: "switchColorway", name: "Blue" });
    expect(symbols(s)).toEqual(["Z", "B"]);
    expect(savable(s).colorways).toHaveLength(1);
  });

  it("goes back to the unnamed one by its null name", () => {
    const s = run(switched, { type: "switchColorway", name: null });
    expect(current(s)).toEqual([null, RED, GREEN]);
  });

  it("does nothing for the current one or a name no Colourway has", () => {
    const s = two();
    expect(run(s, { type: "switchColorway", name: null })).toBe(s);
    // Near miss: another name in another case is not the Colourway.
    expect(run(s, { type: "switchColorway", name: "blue " })).toBe(s);
  });

  it("does nothing during a stroke", () => {
    const stroking = run(two(), { type: "strokeStart", cell: 0 });
    expect(run(stroking, { type: "switchColorway", name: "Blue" })).toBe(stroking);
  });
});

describe("add", () => {
  const added = run(single(), { type: "setColor", index: 1 }, { type: "addColorway", name: "  Złoty żar " });

  it("stories 1, 2 and 3: the new Colourway is a copy of the Current Palette under the trimmed name, and is current", () => {
    expect(current(added)).toEqual(["Złoty żar", RED, GREEN]);
    expect(symbols(added)).toEqual(["A", "B"]);
    expect(others(added)).toEqual([[null, RED, GREEN]]);
    expect(added.color).toBe(1);
    expect(savable(added)).toMatchObject({ colorwayName: "Złoty żar", colorways: [{ name: null }] });
  });

  it("stories 12 and 14: one undo step that marks the Design changed; Undo and Redo restore it", () => {
    expect([added.undo.length, added.version]).toEqual([1, 1]);
    const undone = run(added, { type: "undo" });
    expect([current(undone), others(undone)]).toEqual([[null, RED, GREEN], []]);
    expect(savable(undone)).toMatchObject({ colorwayName: null, colorways: null });
    const redone = run(undone, { type: "redo" });
    expect([current(redone), others(redone)]).toEqual([["Złoty żar", RED, GREEN], [[null, RED, GREEN]]]);
  });

  it("story 4: a name another Colourway has is refused, ignoring case; one that differs in accents only is not", () => {
    for (const name of ["Blue", " BLUE ", "blue"]) {
      const s = two();
      expect(run(s, { type: "addColorway", name })).toBe(s);
    }
    const s = two({ colorwayName: "Łąka" });
    expect(run(s, { type: "addColorway", name: "ŁĄKA" })).toBe(s);
    expect(run(s, { type: "addColorway", name: "Laka" }).doc.colorwayName).toBe("Laka");
  });

  it("story 3: a name is 1 to 40 characters once trimmed", () => {
    const s = single();
    for (const name of ["", "   ", "x".repeat(41)]) expect(run(s, { type: "addColorway", name })).toBe(s);
    expect(run(s, { type: "addColorway", name: ` ${"x".repeat(40)} ` }).doc.colorwayName).toBe("x".repeat(40));
  });

  it("story 13: ten Colourways are the most", () => {
    const names = ["b", "c", "d", "e", "f", "g", "h", "i", "j"];
    const nine = names.slice(0, 8).reduce((s, name) => run(s, { type: "addColorway", name }), single());
    const ten = run(nine, { type: "addColorway", name: names[8] });
    expect(ten.doc.colorways).toHaveLength(9);
    expect(run(ten, { type: "addColorway", name: "k" })).toBe(ten);
    expect(savable(ten).colorways).toHaveLength(9);
  });

  it("does nothing during a stroke", () => {
    const stroking = run(single(), { type: "strokeStart", cell: 0 });
    expect(run(stroking, { type: "addColorway", name: "Sea" })).toBe(stroking);
  });
});

describe("rename", () => {
  const renamed = run(two(), { type: "renameColorway", name: " Sea " });

  it("story 8: the Current colourway takes the trimmed name; the others and the colours stay", () => {
    expect(current(renamed)).toEqual(["Sea", RED, GREEN]);
    expect(others(renamed)).toEqual([["Blue", BLUE, GOLD]]);
    expect(savable(renamed)).toMatchObject({ colorwayName: "Sea" });
  });

  it("stories 12 and 14: one undo step that marks the Design changed; Undo and Redo restore it", () => {
    expect([renamed.undo.length, renamed.version]).toEqual([1, 1]);
    const undone = run(renamed, { type: "undo" });
    expect(undone.doc.colorwayName).toBeNull();
    expect(run(undone, { type: "redo" }).doc.colorwayName).toBe("Sea");
  });

  it("a given name can be changed, in case only too, but not cleared", () => {
    expect(run(renamed, { type: "renameColorway", name: "SEA" }).doc.colorwayName).toBe("SEA");
    for (const name of ["", "   "]) expect(run(renamed, { type: "renameColorway", name })).toBe(renamed);
  });

  it("story 4: a name another Colourway has is refused, ignoring case; a longer one that starts with it is not", () => {
    expect(run(renamed, { type: "renameColorway", name: "bLUE" })).toBe(renamed);
    expect(run(renamed, { type: "renameColorway", name: "Blue 2" }).doc.colorwayName).toBe("Blue 2");
  });

  it("the same name, and a name over 40 characters, change nothing", () => {
    expect(run(renamed, { type: "renameColorway", name: "Sea " })).toBe(renamed);
    expect(run(renamed, { type: "renameColorway", name: "x".repeat(41) })).toBe(renamed);
  });

  it("does nothing during a stroke", () => {
    const stroking = run(two(), { type: "strokeStart", cell: 0 });
    expect(run(stroking, { type: "renameColorway", name: "Sea" })).toBe(stroking);
  });
});

describe("delete", () => {
  /** "Blue 2" current, with "Blue 10" and "Amber", added in an order that is not the list order. */
  const named = () =>
    single({
      colorwayName: "Blue 2",
      colorways: [
        { name: "Blue 10", palette: [customColor("A", BLUE), customColor("B", BLUE)] },
        { name: "Amber", palette: [customColor("A", GOLD), customColor("B", GOLD)] },
      ],
    });

  it("story 9: the Current colourway goes, and the first remaining one in list order is current", () => {
    const s = run(named(), { type: "deleteColorway" });
    expect(current(s)).toEqual(["Amber", GOLD, GOLD]);
    expect(others(s)).toEqual([["Blue 10", BLUE, BLUE]]);
    expect([...s.doc.grid.cells]).toEqual([0, 1]);
  });

  it("story 9: the unnamed one is first in list order, before any name", () => {
    const s = run(named(), { type: "addColorway", name: "Zinc" });
    const withUnnamed = initEditor(
      makeDoc({
        cols: 2,
        rows: 1,
        grid: "01",
        palette: s.doc.palette,
        colorwayName: "Zinc",
        colorways: [...s.doc.colorways, { name: null, palette: [customColor("A", GREEN), customColor("B", GREEN)] }],
      }),
    );
    expect(run(withUnnamed, { type: "deleteColorway" }).doc.colorwayName).toBeNull();
  });

  it("stories 10, 12 and 14: one undo step; Undo brings the deleted one back as current, Redo deletes it again", () => {
    const before = named();
    const deleted = run(before, { type: "deleteColorway" });
    expect([deleted.undo.length, deleted.version]).toEqual([1, 1]);
    const undone = run(deleted, { type: "undo" });
    expect([current(undone), others(undone)]).toEqual([current(before), others(before)]);
    expect([current(run(undone, { type: "redo" })), others(run(undone, { type: "redo" }))]).toEqual([current(deleted), others(deleted)]);
  });

  it("the symbols stay the current ones", () => {
    const s = run(named(), { type: "setSymbol", index: 1, symbol: "Z" }, { type: "deleteColorway" });
    expect(symbols(s)).toEqual(["A", "Z"]);
  });

  it("story 11: the last Colourway cannot be deleted", () => {
    const s = single();
    expect(run(s, { type: "deleteColorway" })).toBe(s);
    const one = run(two(), { type: "deleteColorway" });
    expect(run(one, { type: "deleteColorway" })).toBe(one);
    expect(savable(one)).toMatchObject({ colorwayName: "Blue", colorways: null });
  });

  it("does nothing during a stroke", () => {
    const stroking = run(two(), { type: "strokeStart", cell: 0 });
    expect(run(stroking, { type: "deleteColorway" })).toBe(stroking);
  });
});

describe("name check of the controls", () => {
  it("a default label of either language is never saved: typing it is refused, ignoring case, when no Colourway shows it", () => {
    for (const typed of ["Original", " ORIGINAL "]) {
      expect(colourwayNameError(typed, ["Sea"])).toEqual({ kind: "reserved", name: "Original" });
    }
    for (const typed of ["Oryginalna", " oryginalna "]) {
      expect(colourwayNameError(typed, ["Sea"])).toEqual({ kind: "reserved", name: "Oryginalna" });
    }
    // Near misses: a longer name, and a word that only starts like one of them.
    for (const typed of ["Original 2", "Oryginalna 2", "Origina", "Oryginalny"]) {
      expect(colourwayNameError(typed, ["Sea"])).toBeNull();
    }
    expect(run(single(), { type: "addColorway", name: "Original" }).undo).toHaveLength(0);
    expect(run(two(), { type: "renameColorway", name: "oryginalna" }).undo).toHaveLength(0);
  });

  it("story 4: a name another Colourway shows is named as taken, the unnamed one's label included", () => {
    expect(colourwayNameError("original", ["Original"])).toEqual({ kind: "taken", name: "Original" });
    expect(colourwayNameError("sea", ["Original", "Sea"])).toEqual({ kind: "taken", name: "Sea" });
  });
});

describe("save payload", () => {
  it("story 15: a Design with one Colourway sends both fields as null", () => {
    expect(savable(single())).toMatchObject({ colorwayName: null, colorways: null });
  });

  it("story 14: the current name and the other Colourways are sent, their entries without symbols", () => {
    expect(savable(two({ colorwayName: "Sea" }))).toMatchObject({
      colorwayName: "Sea",
      colorways: [
        {
          name: "Blue",
          palette: [
            { kind: "custom", hex: BLUE, label: "red" },
            { kind: "bead", beadId: "gold" },
          ],
        },
      ],
    });
    const [other] = toSavePayload(two()).colorways!;
    expect(other.palette.map((p) => "symbol" in p)).toEqual([false, false]);
  });
});

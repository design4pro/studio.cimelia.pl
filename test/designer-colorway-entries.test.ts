/**
 * Palette entry actions keep the same places in every Colourway (spec #105, ticket #110): the editor reducer.
 * The stories are those of spec #105. Pure modules.
 */
import { describe, expect, it } from "vitest";
import { decodeGrid } from "~/lib/beading/grid";
import { SYMBOLS } from "~/lib/beading/palette";
import { editorReducer, initEditor, type EditorAction, type EditorState, type NewPaletteView } from "~/lib/designer/editor-state";
import { toSavePayload } from "~/lib/designer/save-payload";
import { designSaveSchema } from "~/lib/schemas";
import { beadColor, customColor, makeDoc } from "./designer-fixtures";

const RED = "#ff0000";
const GREEN = "#00ff00";
const WHITE = "#ffffff";
const BLUE = "#0000ff";
const GOLD = "#ffd700";
const BLACK = "#000000";
const PINK = "#ff00ff";
const CYAN = "#00ffff";

/**
 * One row of six cells over entries A, B, C: one cell of A, three of B, two of C. The Current colourway is the unnamed
 * one (red, green, white); "Sea" is blue, a gold Bead and black. The current labels sort B, C, A; Sea's sort A, B, C.
 */
const two = (over: Parameters<typeof makeDoc>[0] = {}) =>
  initEditor(
    makeDoc({
      cols: 6,
      rows: 1,
      grid: "011122",
      palette: [customColor("A", RED, "cherry"), customColor("B", GREEN, "apple"), customColor("C", WHITE, "banana")],
      colorways: [{ name: "Sea", palette: [customColor("A", BLUE, "a"), beadColor("gold", "B", GOLD), customColor("C", BLACK, "c")] }],
      ...over,
    }),
  );

const run = (s: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, s);
const cells = (s: EditorState) => [...s.doc.grid.cells];
const hexes = (palette: EditorState["doc"]["palette"]) => palette.map((p) => p.hex);
const symbols = (s: EditorState) => s.doc.palette.map((p) => p.symbol);
/** The colour at each place, of the Current colourway and of every other one. */
const places = (s: EditorState) => [hexes(s.doc.palette), ...s.doc.colorways.map((c) => hexes(c.palette))];

/** The doc as the save builder sends it, checked against the save schema. */
const savable = (s: EditorState) => {
  const payload = toSavePayload(s);
  expect(designSaveSchema.safeParse(payload).error?.issues).toBeUndefined();
  return payload;
};

/** One undo step that restores every Colourway; Redo gives the change back; both docs can be saved. */
const expectOneStep = (before: EditorState, after: EditorState) => {
  expect(after.undo).toHaveLength(before.undo.length + 1);
  const undone = run(after, { type: "undo" });
  expect(undone.doc).toEqual(before.doc);
  expect(run(undone, { type: "redo" }).doc).toEqual(after.doc);
  savable(after);
  savable(undone);
};

/** A Bead as the picker hands it over, with no symbol of its own. */
const pickedBead = (beadId: string, hex: string): Extract<NewPaletteView, { kind: "bead" }> => {
  const { symbol: _, ...entry } = beadColor(beadId, "Z", hex) as Extract<ReturnType<typeof beadColor>, { kind: "bead" }>;
  return entry;
};

describe("add", () => {
  const custom: NewPaletteView = { kind: "custom", hex: PINK, label: "pink", bead: null };

  it.each([
    ["a Bead", pickedBead("pink", PINK)],
    ["a Custom colour", custom],
  ])("story 17: %s goes to the same new place in every Colourway, with the picked colour", (_, entry) => {
    const before = two();
    const s = run(before, { type: "addColor", entry });
    expect(places(s)).toEqual([
      [RED, GREEN, WHITE, PINK],
      [BLUE, GOLD, BLACK, PINK],
    ]);
    expect(symbols(s)).toEqual(["A", "B", "C", "D"]);
    expectOneStep(before, s);
  });

  it("story 17: a Bead another Colourway already has is added all the same, so that one then has it twice", () => {
    const s = run(two(), { type: "addColor", entry: pickedBead("gold", PINK) });
    expect(s.doc.colorways[0].palette.map((p) => p.kind === "bead" && p.beadId)).toEqual([false, "gold", false, "gold"]);
    savable(s);
  });

  it("story 17: the new place is there after a switch, with the added entry's symbol", () => {
    const s = run(two(), { type: "addColor", entry: custom }, { type: "switchColorway", name: "Sea" });
    expect(hexes(s.doc.palette)).toEqual([BLUE, GOLD, BLACK, PINK]);
    expect(symbols(s)).toEqual(["A", "B", "C", "D"]);
  });
});

describe("remove, reorder, sort and remove unused", () => {
  const moved = [
    [GREEN, WHITE, RED],
    [GOLD, BLACK, BLUE],
  ];

  it.each<[string, EditorAction, string[][], number[]]>([
    [
      "story 18: removing an entry removes its place",
      { type: "removeColor", index: 1 },
      [
        [RED, WHITE],
        [BLUE, BLACK],
      ],
      [0, -1, -1, -1, 1, 1],
    ],
    ["story 19: moving an entry moves its place", { type: "moveColor", from: 0, to: 2 }, moved, [2, 0, 0, 0, 1, 1]],
    [
      "story 20: sort by count follows the Current colourway's counts",
      { type: "sortPalette", by: "count", direction: "asc", reassignSymbols: false },
      [
        [RED, WHITE, GREEN],
        [BLUE, BLACK, GOLD],
      ],
      [0, 2, 2, 2, 1, 1],
    ],
    // By "Sea"'s own codes and names the order would be B, A, C.
    [
      "story 20: sort by code follows the Current colourway's codes",
      { type: "sortPalette", by: "code", direction: "asc", reassignSymbols: false },
      moved,
      [2, 0, 0, 0, 1, 1],
    ],
  ])("%s in every Colourway", (_, action, expected, expectedCells) => {
    const before = two();
    const s = run(before, action);
    expect(places(s)).toEqual(expected);
    expect(cells(s)).toEqual(expectedCells);
    expectOneStep(before, s);
  });

  it("story 19: remove unused drops the same place from every Colourway", () => {
    const before = two({ grid: "000022" });
    const s = run(before, { type: "removeUnused" });
    expect(places(s)).toEqual([
      [RED, WHITE],
      [BLUE, BLACK],
    ]);
    expect(cells(s)).toEqual([0, 0, 0, 0, 1, 1]);
    expectOneStep(before, s);
  });

  it("story 19: symbols given out again after a sort mean the same place in every colour set", () => {
    const before = two();
    const s = run(before, { type: "sortPalette", by: "count", direction: "desc", reassignSymbols: true });
    expect([symbols(s), places(s)]).toEqual([["A", "B", "C"], moved]);
    expectOneStep(before, s);

    const sea = run(s, { type: "switchColorway", name: "Sea" });
    expect([symbols(sea), hexes(sea.doc.palette), cells(sea)]).toEqual([
      ["A", "B", "C"],
      [GOLD, BLACK, BLUE],
      [2, 0, 0, 0, 1, 1],
    ]);
  });

  it("story 19: a third and later Colourway moves too", () => {
    const rose = { name: "Rose", palette: [customColor("A", PINK), customColor("B", PINK), customColor("C", GOLD)] };
    const s = two({ colorways: [...two().doc.colorways, rose] });
    expect(places(run(s, { type: "removeColor", index: 2 }))).toEqual([
      [RED, GREEN],
      [BLUE, GOLD],
      [PINK, PINK],
    ]);
  });
});

describe("symbol", () => {
  it("story 26: a symbol set in one Colourway is the symbol of that place in every one", () => {
    const before = two();
    const s = run(before, { type: "setSymbol", index: 1, symbol: "Z" });
    expect(places(s)).toEqual(places(before));
    expectOneStep(before, s);
    expect(symbols(run(s, { type: "switchColorway", name: "Sea" }))).toEqual(["A", "Z", "C"]);
  });
});

describe("Replace, Similar colours and Match to beads", () => {
  /** Entry B is Bead x and entry C is Bead y; "Sea" is as in `two`. */
  const beads = (over: Parameters<typeof makeDoc>[0] = {}) =>
    two({ palette: [customColor("A", RED), beadColor("x", "B", GREEN), beadColor("y", "C", WHITE)], ...over });
  const beadIds = (palette: EditorState["doc"]["palette"]) => palette.map((p) => (p.kind === "bead" ? p.beadId : null));
  /** Similar colours picks dispatch the same action. */
  const replace = (index: number, beadId: string): EditorAction => ({ type: "replaceColor", index, entry: pickedBead(beadId, PINK) });

  it("stories 22 and 25: a Replace (or a Similar colours pick) changes the Current colourway's entry only", () => {
    const before = beads();
    const s = run(before, replace(0, "new"));
    expect(places(s)).toEqual([
      [PINK, GREEN, WHITE],
      [BLUE, GOLD, BLACK],
    ]);
    expect(s.doc.colorways).toEqual(before.doc.colorways);
    expect(symbols(s)).toEqual(["A", "B", "C"]);
    expectOneStep(before, s);
  });

  it("story 23: a Bead that already sits in another entry is kept in both, and no cell moves", () => {
    const before = run(beads(), { type: "setColor", index: 1 }, { type: "setColor2", index: 2 });
    const s = run(before, replace(1, "y"));
    expect(beadIds(s.doc.palette)).toEqual([null, "y", "y"]);
    expect(places(s)[1]).toEqual([BLUE, GOLD, BLACK]);
    expect([cells(s), s.color, s.color2]).toEqual([[0, 1, 1, 1, 2, 2], 1, 2]);
    expect(symbols(s)).toEqual(["A", "B", "C"]);
    expectOneStep(before, s);
  });

  it("story 23: the entry that already has the picked Bead is left as it is", () => {
    const s = beads();
    expect(run(s, replace(2, "y"))).toBe(s);
  });

  it("story 24: with one Colourway the two entries join as before", () => {
    const before = beads({ colorways: null });
    const s = run(before, replace(1, "y"));
    expect(beadIds(s.doc.palette)).toEqual([null, "y"]);
    expect(cells(s)).toEqual([0, 1, 1, 1, 1, 1]);
    expectOneStep(before, s);
  });

  it("story 24: after the other Colourways are deleted a Replace joins again", () => {
    // The Current colourway goes, "Sea" is left: its entries A (custom), B (Bead gold), C (custom).
    const s = run(beads(), { type: "deleteColorway" }, replace(0, "gold"));
    expect(beadIds(s.doc.palette)).toEqual(["gold", null]);
    savable(s);
  });

  it("story 25: Match to beads changes the Current colourway only, and two colours on one Bead stay two entries", () => {
    const before = two();
    const s = run(before, {
      type: "matchToBeads",
      rows: [
        { index: 0, entry: pickedBead("pink", PINK) },
        { index: 2, entry: pickedBead("pink", PINK) },
      ],
    });
    expect(beadIds(s.doc.palette)).toEqual(["pink", null, "pink"]);
    expect(s.doc.colorways).toEqual(before.doc.colorways);
    expect(cells(s)).toEqual([0, 1, 1, 1, 2, 2]);
    expectOneStep(before, s);
  });

  it("stories 24 and 25: with one Colourway, Match to beads on one Bead joins them", () => {
    const s = run(two({ colorways: null }), {
      type: "matchToBeads",
      rows: [
        { index: 0, entry: pickedBead("pink", PINK) },
        { index: 2, entry: pickedBead("pink", PINK) },
      ],
    });
    expect(beadIds(s.doc.palette)).toEqual(["pink", null]);
    expect(cells(s)).toEqual([0, 1, 1, 1, 0, 0]);
  });
});

describe("Photo to pattern", () => {
  /** A one-row result of `text` cells over Beads named by their colour. */
  const apply = (mode: "replace" | "fill", text: string, ...beads: [string, string][]): EditorAction => ({
    type: "applyPattern",
    mode,
    pattern: {
      grid: decodeGrid(text, text.length, 1, beads.length)!,
      palette: beads.map(([id, hex]) => pickedBead(id, hex)),
    },
  });

  it("story 21: the new places are in every Colourway, with the new colours copied in", () => {
    const before = two();
    const s = run(before, apply("replace", "000111", ["pink", PINK], ["cyan", CYAN]));
    expect(places(s)).toEqual([
      [RED, GREEN, WHITE, PINK, CYAN],
      [BLUE, GOLD, BLACK, PINK, CYAN],
    ]);
    expect(cells(s)).toEqual([3, 3, 3, 4, 4, 4]);
    expect(symbols(s)).toEqual(["A", "B", "C", "D", "E"]);
    expectOneStep(before, s);
  });

  it("story 21: a Bead the Current colourway already has takes its place, which keeps each Colourway's colour", () => {
    const before = two({ palette: [customColor("A", RED), beadColor("x", "B", GREEN), customColor("C", WHITE)] });
    const s = run(before, apply("replace", "000000", ["x", GREEN]));
    expect(cells(s)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(places(s)).toEqual(places(before));
    expectOneStep(before, s);
  });

  it("story 21: at a full Palette, the places no cell uses go from every Colourway", () => {
    const full = (hex: (i: number) => string) => SYMBOLS.map((symbol, i) => customColor(symbol, hex(i)));
    const before = two({
      grid: "01....",
      palette: full((i) => (i === 0 ? RED : GREEN)),
      colorways: [{ name: "Sea", palette: full((i) => (i === 0 ? BLUE : GOLD)) }],
    });
    const s = run(before, apply("fill", "..0000", ["pink", PINK]));
    expect(places(s)).toEqual([
      [RED, GREEN, PINK],
      [BLUE, GOLD, PINK],
    ]);
    expect(cells(s)).toEqual([0, 1, 2, 2, 2, 2]);
    expectOneStep(before, s);
  });
});

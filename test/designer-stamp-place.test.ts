/**
 * Placing a Stamp (issue #255, spec #247, ADR 0016): the reducer and what it would place. Pure modules.
 */
import { describe, expect, it } from "vitest";
import type { PickerBead } from "~/components/designer/types";
import { resolveGeometry } from "~/lib/beading/geometry";
import { SYMBOLS } from "~/lib/beading/palette";
import { editorReducer, initEditor, type EditorAction, type EditorState } from "~/lib/designer/editor-state";
import { placingStamp, planStamp, type PlacingStamp } from "~/lib/designer/stamp-place";
import { beadColor, customColor, makeDoc } from "./designer-fixtures";

const run = (s: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, s);
/** The grid as one string per row: "." empty, else the palette index. */
function picture(s: EditorState): string[] {
  const { cols, rows, cells } = s.doc.grid;
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => (cells[r * cols + c] < 0 ? "." : String(cells[r * cols + c]))).join(""),
  );
}
/** A design with the given picture, `locked` marking Locked cells with "L". */
function design(rows: string[], over: Parameters<typeof makeDoc>[0] = {}, locked?: string[]): EditorState {
  const cols = rows[0].length;
  const s = initEditor(makeDoc({ cols, rows: rows.length, palette: [customColor("A"), beadColor("moss", "B", "#00aa00")], ...over }));
  const cells = Int8Array.from(rows.join(""), (ch) => (ch === "." ? -1 : Number(ch)));
  const mask = locked ? Uint8Array.from(locked.join(""), (ch) => (ch === "L" ? 1 : 0)) : null;
  return { ...s, doc: { ...s.doc, grid: { cols, rows: rows.length, cells }, mask } };
}

const BLANK = (cols: number, rows: number) => Array.from({ length: rows }, () => ".".repeat(cols));

/** A Stamp's colour as the editor adds it to a Palette: no symbol yet. */
const entry = ({ symbol: _symbol, ...rest }: ReturnType<typeof customColor>) => rest as PlacingStamp["colors"][number];
const red = entry(customColor("x"));
const moss = entry(beadColor("moss", "x", "#00aa00"));
const gold = entry(beadColor("gold", "x", "#ccaa00"));

/** A loom Stamp drawn as one string per row: "." empty, else the index of its colour. */
function stamp(picture: string[], colors: PlacingStamp["colors"] = [red], over: Partial<PlacingStamp> = {}): PlacingStamp {
  const cells = picture.join("");
  return {
    name: "Leaf",
    stitch: "loom",
    drop: 1,
    cols: picture[0].length,
    rows: picture.length,
    cells,
    fromFringe: false,
    colors,
    ...over,
  };
}

/** Places `s` with the pointer on [row, col]. */
const place = (state: EditorState, s: PlacingStamp, row: number, col: number) =>
  run(state, { type: "placeStamp", stamp: s, at: row * state.doc.grid.cols + col });

describe("placing a Stamp", () => {
  it("puts its beads down from the pointed cell, its empty cells transparent", () => {
    const start = design(["....", "....", "1111"]);
    expect(picture(place(start, stamp(["0.", ".0"]), 1, 1))).toEqual(["....", ".0..", "1101"]);
  });

  it("decision 6: adds a colour the Palette does not have, the same in every Colourway, as one undo step", () => {
    const winter = [customColor("A", "#ffffff", "snow"), beadColor("ice", "B")];
    const start = design(BLANK(3, 1), { colorways: [{ name: "Winter", palette: winter }] });
    const placed = place(start, stamp(["012"], [gold, moss, red]), 0, 0);

    // gold is new and takes the next symbol; moss and red are the entries the Palette has.
    expect(picture(placed)).toEqual(["210"]);
    expect(placed.doc.palette.map((p) => [p.label, p.symbol])).toEqual([
      ["red", "A"],
      ["Bead moss", "B"],
      ["Bead gold", "C"],
    ]);
    expect(placed.doc.colorways[0].palette.map((p) => p.label)).toEqual(["snow", "Bead ice", "Bead gold"]);
    expect(placed.undo).toHaveLength(1);

    const undone = run(placed, { type: "undo" });
    expect(picture(undone)).toEqual(["..."]);
    expect(undone.doc.palette).toHaveLength(2);
    expect(undone.doc.colorways[0].palette).toHaveLength(2);
  });

  it("decision 6: is refused whole when the Palette would pass 62, and lands when it reaches 62", () => {
    const palette = (n: number) => Array.from({ length: n }, (_, i) => customColor(SYMBOLS[i], "#123456", `colour ${i}`));
    const two = stamp(["01"], [gold, moss]);

    const full = design(BLANK(2, 1), { palette: palette(61) });
    expect(planStamp(full, two, 0)).toEqual({ refusal: "palette-full" });
    expect(place(full, two, 0, 0)).toBe(full);

    const room = design(BLANK(2, 1), { palette: palette(60) });
    expect(place(room, two, 0, 0).doc.palette).toHaveLength(62);
  });

  it.each([
    // stitch, drop, pointed [row, col], where the one-bead Stamp lands
    ["loom", 1, [3, 3], [3, 3]],
    ["brick", 1, [3, 3], [2, 3]],
    ["brick", 3, [1, 5], [0, 3]],
    ["peyote", 1, [3, 3], [3, 2]],
    ["peyote", 2, [1, 7], [1, 4]],
  ] as const)("goes down in the stagger's steps: %s, %i-drop", (stitch, drop, [row, col], landed) => {
    const start = design(BLANK(8, 4), { stitch, drop });
    const placed = place(start, stamp(["0"], [red], { stitch, drop }), row, col);
    expect([...placed.doc.grid.cells].findIndex((cell) => cell >= 0)).toBe(landed[0] * 8 + landed[1]);
  });

  it("decision 2: cuts off what falls outside the grid, and a colour cut off does not join the Palette", () => {
    // Past the right edge nothing wraps onto the next row; gold is only in cells past an edge.
    const placed = place(design(BLANK(3, 3)), stamp(["01", "0.", "1."], [red, gold]), 1, 2);
    expect(picture(placed)).toEqual(["...", "..0", "..0"]);
    expect(placed.doc.palette).toHaveLength(2);
  });

  it("decision 3: leaves Locked cells as they are, and a colour only they would get does not join the Palette", () => {
    const start = design(BLANK(3, 1), {}, [".L."]);
    const placed = place(start, stamp(["010"], [red, gold]), 0, 0);
    expect(picture(placed)).toEqual(["0.0"]);
    expect(placed.doc.palette).toHaveLength(2);
  });

  it("is refused when nothing of it would land", () => {
    const start = design(BLANK(3, 1), {}, ["LL."]);
    expect(planStamp(start, stamp(["00"]), 0)).toEqual({ refusal: "empty" });
    expect(place(start, stamp(["00"]), 0, 0)).toBe(start);
  });

  it("is refused on another Stitch or another Drop count", () => {
    const start = design(BLANK(4, 4), { stitch: "peyote", drop: 2 });
    for (const other of [stamp(["0"], [red], { stitch: "brick", drop: 2 }), stamp(["0"], [red], { stitch: "peyote" })]) {
      expect(planStamp(start, other, 0)).toEqual({ refusal: "other-stitch" });
      expect(place(start, other, 0, 0)).toBe(start);
    }
  });

  // Brick, 2-drop, rows 0-3 the body and rows 4-6 the Fringe.
  const fringed = () => design(BLANK(6, 7), { stitch: "brick", drop: 2, fringeRows: 3 });
  const brick = (picture: string[], fromFringe: boolean) => stamp(picture, [red], { stitch: "brick", drop: 2, fromFringe });

  it("places a body Stamp only in body rows, and cuts it off at the Fringe", () => {
    const body = brick(["00", "00", "00"], false);
    expect(planStamp(fringed(), body, 4 * 6)).toEqual({ refusal: "body-only" });
    expect(picture(place(fringed(), body, 3, 0))).toEqual(["......", "......", "00....", "00....", "......", "......", "......"]);
  });

  it("places a Fringe Stamp only in Fringe rows", () => {
    const fringe = brick(["0"], true);
    expect(planStamp(fringed(), fringe, 3 * 6)).toEqual({ refusal: "fringe-only" });
    expect(picture(place(fringed(), fringe, 4, 0))[4]).toBe("0.....");
    const plain = design(BLANK(6, 7), { stitch: "brick", drop: 2 });
    expect(planStamp(plain, fringe, 6 * 6)).toEqual({ refusal: "fringe-only" });
  });

  it("moves a Fringe Stamp by any column and row, its padding left behind", () => {
    // Cut from an odd column, so the Stamp starts with a column of padding.
    const fringe = brick([".0", ".0"], true);
    expect(picture(place(fringed(), fringe, 5, 3)).slice(4)).toEqual(["......", "...0..", "...0.."]);
    expect(picture(place(fringed(), fringe, 4, 0)).slice(4)).toEqual(["0.....", "0.....", "......"]);
  });

  it("decision 6: reuses an entry only for the same Bead, or a Custom colour of the same colour and label", () => {
    const custom = (hex: string, label: string) => entry(customColor("x", hex, label));
    const added = (c: PlacingStamp["colors"][number]) => place(design(BLANK(1, 1)), stamp(["0"], [c]), 0, 0).doc.palette.length - 2;

    // The design has the Custom colour "red" (#ff0000) and the Bead "moss" (#00aa00).
    expect(added(custom("#ff0000", "red"))).toBe(0);
    expect(added(custom("#FF0000", "red"))).toBe(0);
    expect(added(custom("#ff0000", "Red velvet"))).toBe(1);
    expect(added(custom("#fe0000", "red"))).toBe(1);
    expect(added(custom("#00aa00", "Bead moss"))).toBe(1);
    expect(added(moss)).toBe(0);
    expect(added(entry(beadColor("fern", "x", "#00aa00")))).toBe(1);
  });

  it("adds one entry for two Stamp colours that are the same", () => {
    const placed = place(design(BLANK(2, 1)), stamp(["01"], [gold, gold]), 0, 0);
    expect(picture(placed)).toEqual(["22"]);
    expect(placed.doc.palette).toHaveLength(3);
  });

  it("previews the beads that would land, each in the colour it would get", () => {
    const start = design(BLANK(3, 2), { palette: [customColor("A", "#ffffff", "red")] });
    const plan = planStamp(start, stamp(["012"], [entry(customColor("x", "#ffffff", "red")), gold, moss]), 3);
    expect(plan.refusal === undefined && plan.beads).toEqual([
      { cell: 3, hex: "#ffffff" },
      { cell: 4, hex: "#ccaa00" },
      { cell: 5, hex: "#00aa00" },
    ]);
  });

  it("decision 5: takes each Bead as it is now, and a colour whose Bead is gone as a Custom colour", () => {
    const saved = { brand: "TOHO", code: "TR-11-8" };
    const fern = { id: "fern", name: "Fern", code: "8", colorHex: "#114411", sizeLabel: "11/0", archived: false };
    const got = placingStamp(
      {
        id: "s1",
        name: "Leaf",
        stitch: "loom",
        drop: 1,
        cols: 3,
        rows: 1,
        cells: "012",
        fromFringe: false,
        colors: [
          { kind: "bead", beadId: "fern", hex: "#000000", label: "old name", ...saved },
          { kind: "bead", beadId: "gone", hex: "#445566", label: "Gone", ...saved },
          { kind: "custom", hex: "#ff0000", label: "red" },
        ],
      },
      [{ ...fern, geometry: resolveGeometry({ sizeLabel: "11/0", shape: "round" }), stock: null } as unknown as PickerBead],
    );
    expect(got).toMatchObject({ name: "Leaf", stitch: "loom", cells: "012", fromFringe: false });
    expect(got.colors).toMatchObject([
      { kind: "bead", beadId: "fern", hex: "#114411", label: "Fern", bead: { id: "fern" } },
      { kind: "custom", hex: "#445566", label: "Gone", bead: null },
      { kind: "custom", hex: "#ff0000", label: "red", bead: null },
    ]);
  });
});

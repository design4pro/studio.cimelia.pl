/**
 * Editor reducer (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.7; §6 "test/designer-editor-state.test.ts";
 * acceptance A19, A20, A23). Pure module.
 */
import { describe, expect, it } from "vitest";
import { resolveGeometry } from "~/lib/beading/geometry";
import { decodeGrid, GRID_ALPHABET } from "~/lib/beading/grid";
import { NO_COLOR_HEX, SYMBOLS } from "~/lib/beading/palette";
import { selectedRows } from "~/lib/beading/selection";
import { beadPaletteEntry } from "~/lib/designer/bead-entry";
import { MAX_ZOOM, MIN_ZOOM } from "~/lib/designer/canvas-view";
import {
  editorReducer,
  gradientColor2,
  initEditor,
  isDirty,
  pasteRow,
  patternRefusal,
  type EditorAction,
  type EditorState,
  type PatternResult,
} from "~/lib/designer/editor-state";
import { beadColor, customColor, makeDoc } from "./designer-fixtures";

const run = (s: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, s);
const cells = (s: EditorState) => [...s.doc.grid.cells];

/** A full stroke through the given cells (start, moves, end). */
function stroke(s: EditorState, path: number[]): EditorState {
  const [first, ...rest] = path;
  return run(s, { type: "strokeStart", cell: first }, ...rest.map((cell) => ({ type: "strokeMove", cell }) as EditorAction), {
    type: "strokeEnd",
  });
}

/** 5 x 4 loom with two custom colours (0 red, 1 blue), pencil, colour 0. */
function ready(over: Parameters<typeof makeDoc>[0] = {}) {
  const s = initEditor(makeDoc({ palette: [customColor("A"), customColor("B", "#0000ff", "blue")], ...over }));
  return run(s, { type: "setTool", tool: "pencil" }, { type: "setColor", index: 0 });
}

describe("strokes (A19)", () => {
  it("start -> move skipping cells -> end paints the gap cells, as one undo entry", () => {
    // Row 0 of a 5-column grid: start at 0, jump straight to 4.
    const s = stroke(ready(), [0, 4]);
    expect(cells(s).slice(0, 5)).toEqual([0, 0, 0, 0, 0]);
    expect(cells(s).slice(5)).toEqual(new Array(15).fill(-1));
    expect(s.undo).toHaveLength(1);
    expect(s.stroke).toBeNull();
  });

  it("a stroke pressed outside the grid paints from the first cell the pointer enters", () => {
    // -1: the press landed in the frame's padding (pointToCell found no cell); then the drag reaches 1 and 3.
    const s = stroke(ready(), [-1, 1, 3]);
    expect(cells(s).slice(0, 5)).toEqual([-1, 0, 0, 0, -1]);
    expect(s.undo).toHaveLength(1);
    expect(s.stroke).toBeNull();
  });

  it("a stroke pressed and released outside the grid changes nothing and adds no undo entry", () => {
    const before = ready();
    const s = stroke(before, [-1, -1]);
    expect(cells(s)).toEqual(cells(before));
    expect(s.undo).toHaveLength(0);
    expect(s.stroke).toBeNull();
    expect(isDirty(s)).toBe(false);
  });

  it("a press outside the grid with an empty palette starts no stroke", () => {
    const s = run(initEditor(makeDoc({ palette: [] })), { type: "setTool", tool: "pencil" }, { type: "strokeStart", cell: -1 });
    expect(s.stroke).toBeNull();
  });

  it("a fast diagonal drag leaves no holes", () => {
    const s = stroke(ready(), [0, 18]); // (0,0) -> (3,3)
    for (const i of [0, 6, 12, 18]) expect(cells(s)[i], `cell ${i}`).toBe(0);
  });

  it("eraser empties cells along the drag", () => {
    let s = stroke(ready(), [0, 4]);
    s = run(s, { type: "setTool", tool: "eraser" });
    s = stroke(s, [1, 3]);
    expect(cells(s).slice(0, 5)).toEqual([0, -1, -1, -1, 0]);
    expect(s.undo).toHaveLength(2);
  });

  it("a stroke that changes nothing adds no undo entry and does not change version", () => {
    let s = stroke(ready(), [0, 4]);
    const v = s.version;
    s = stroke(s, [1, 3]); // already colour 0
    expect(s.undo).toHaveLength(1);
    expect(s.version).toBe(v);
  });
});

describe("undo and redo (A19)", () => {
  it("undo then redo returns to the same grid", () => {
    const painted = stroke(ready(), [0, 4]);
    const undone = run(painted, { type: "undo" });
    expect(cells(undone)).toEqual(new Array(20).fill(-1));
    const redone = run(undone, { type: "redo" });
    expect(cells(redone)).toEqual(cells(painted));
  });

  it("undo steps back one stroke at a time", () => {
    let s = stroke(ready(), [0, 1]);
    s = run(s, { type: "setColor", index: 1 });
    s = stroke(s, [5, 6]);
    s = run(s, { type: "undo" });
    expect(cells(s).slice(0, 7)).toEqual([0, 0, -1, -1, -1, -1, -1]);
    s = run(s, { type: "undo" });
    expect(cells(s).slice(0, 7)).toEqual([-1, -1, -1, -1, -1, -1, -1]);
  });

  it("a new stroke after undo clears redo", () => {
    let s = stroke(ready(), [0, 1]);
    s = run(s, { type: "undo" });
    expect(s.redo).toHaveLength(1);
    s = stroke(s, [10, 11]);
    expect(s.redo).toHaveLength(0);
    const after = run(s, { type: "redo" });
    expect(cells(after)).toEqual(cells(s));
  });

  it("undo and redo with empty history change nothing", () => {
    const s = ready();
    expect(cells(run(s, { type: "undo" }))).toEqual(cells(s));
    expect(run(s, { type: "undo" }).version).toBe(s.version);
    expect(run(s, { type: "redo" }).version).toBe(s.version);
  });

  it("history is capped at 100: after 105 strokes only the last 100 can be undone", () => {
    let s = ready({ cols: 15, rows: 10 });
    for (let i = 0; i < 105; i++) s = stroke(s, [i]);
    expect(s.undo).toHaveLength(100);
    for (let i = 0; i < 110; i++) s = run(s, { type: "undo" });
    const c = cells(s);
    expect(c.slice(0, 5)).toEqual([0, 0, 0, 0, 0]); // the 5 oldest strokes fell off the history
    expect(c.slice(5, 105)).toEqual(new Array(100).fill(-1));
  });
});

describe("palette (A20)", () => {
  it("addColor appends the entry and assigns nextSymbol", () => {
    const s0 = initEditor(makeDoc({ palette: [customColor("A"), customColor("C")] }));
    const s = run(s0, { type: "addColor", entry: customColor("", "#00ff00", "green") });
    expect(s.doc.palette).toHaveLength(3);
    expect(s.doc.palette[2].symbol).toBe("B");
    expect(s.doc.palette[2].hex).toBe("#00ff00");
  });

  it("addColor refuses a bead already in the palette (no change)", () => {
    const s0 = initEditor(makeDoc({ palette: [beadColor("bead-1", "A")] }));
    const s = run(s0, { type: "addColor", entry: beadColor("bead-1", "") });
    expect(s.doc.palette).toHaveLength(1);
    expect(s.version).toBe(s0.version);
    expect(s.undo).toHaveLength(0);
  });

  it("near miss: a different bead, and a custom colour with the same hex, are added", () => {
    const s0 = initEditor(makeDoc({ palette: [beadColor("bead-1", "A", "#112233")] }));
    const s = run(s0, { type: "addColor", entry: beadColor("bead-10", "") }, { type: "addColor", entry: customColor("", "#112233") });
    expect(s.doc.palette).toHaveLength(3);
  });

  it("addColor refuses a 63rd colour (no change)", () => {
    const full = SYMBOLS.map((sym, i) => customColor(sym, `#0000${i.toString(16).padStart(2, "0")}`));
    const s0 = initEditor(makeDoc({ palette: full }));
    expect(s0.doc.palette).toHaveLength(62);
    const s = run(s0, { type: "addColor", entry: customColor("", "#ffffff") });
    expect(s.doc.palette).toHaveLength(62);
    expect(s.version).toBe(s0.version);
  });

  it("removeColor empties its cells, shifts the colours above it, and is one undo step that brings everything back", () => {
    const doc = makeDoc({
      cols: 3,
      rows: 1,
      grid: "012",
      palette: [customColor("A", "#ff0000"), customColor("B", "#00ff00"), customColor("C", "#0000ff")],
    });
    const s0 = initEditor(doc);
    const removed = run(s0, { type: "removeColor", index: 1 });
    expect(cells(removed)).toEqual([0, -1, 1]);
    expect(removed.doc.palette.map((p) => p.symbol)).toEqual(["A", "C"]);
    expect(removed.undo).toHaveLength(1);
    const back = run(removed, { type: "undo" });
    expect(cells(back)).toEqual([0, 1, 2]);
    expect(back.doc.palette.map((p) => p.symbol)).toEqual(["A", "B", "C"]);
    expect(back.doc.palette.map((p) => p.hex)).toEqual(["#ff0000", "#00ff00", "#0000ff"]);
    const again = run(back, { type: "redo" });
    expect(cells(again)).toEqual([0, -1, 1]);
  });

  it("addColor is undoable", () => {
    const s0 = initEditor(makeDoc());
    const s = run(s0, { type: "addColor", entry: customColor("") }, { type: "undo" });
    expect(s.doc.palette).toHaveLength(0);
  });
});

describe("version and dirty state", () => {
  it("version goes up on paint, undo, redo, add and remove", () => {
    let s = ready();
    const seen = [s.version];
    s = stroke(s, [0, 1]);
    seen.push(s.version);
    s = run(s, { type: "undo" });
    seen.push(s.version);
    s = run(s, { type: "redo" });
    seen.push(s.version);
    s = run(s, { type: "addColor", entry: customColor("") });
    seen.push(s.version);
    s = run(s, { type: "removeColor", index: 2 });
    seen.push(s.version);
    for (let k = 1; k < seen.length; k++) expect(seen[k], `step ${k}`).toBeGreaterThan(seen[k - 1]);
    expect(isDirty(s)).toBe(true);
  });

  it("setTool and setColor do not change version", () => {
    const s = ready();
    const v = s.version;
    expect(run(s, { type: "setTool", tool: "eraser" }, { type: "setColor", index: 1 }).version).toBe(v);
  });

  it("saved with the version sent clears dirty and stores the new revision", () => {
    const painted = stroke(ready(), [0, 1]);
    const s = run(painted, { type: "saved", version: painted.version, revision: "rev-2" });
    expect(isDirty(s)).toBe(false);
    expect(s.revision).toBe("rev-2");
    expect(s.savedVersion).toBe(painted.version);
  });

  it("saved with an older version leaves the state dirty (a change made while the save was in flight)", () => {
    const first = stroke(ready(), [0, 1]);
    const sent = first.version;
    const more = stroke(first, [10, 11]);
    const s = run(more, { type: "saved", version: sent, revision: "rev-2" });
    expect(isDirty(s)).toBe(true);
    expect(s.revision).toBe("rev-2");
    expect(isDirty(run(s, { type: "saved", version: more.version, revision: "rev-3" }))).toBe(false);
  });
});

describe("remount (A23)", () => {
  it("initEditor from the same DesignDoc twice gives equal state, not dirty (no save on mount)", () => {
    const doc = makeDoc({ grid: "01" + ".".repeat(18), palette: [customColor("A"), beadColor("bead-1", "B")] });
    const a = initEditor(doc);
    const b = initEditor(doc);
    expect(b).toEqual(a);
    expect(isDirty(a)).toBe(false);
    expect(a.revision).toBe("rev-1");
    expect(cells(a).slice(0, 3)).toEqual([0, 1, -1]);
    expect(a.undo).toHaveLength(0);
    expect(a.redo).toHaveLength(0);
  });

  it("initEditor does not change the DesignDoc it is given", () => {
    const doc = makeDoc({ palette: [customColor("A")] });
    const copy = structuredClone(doc);
    run(initEditor(doc), { type: "setColor", index: 0 }, { type: "strokeStart", cell: 0 }, { type: "strokeEnd" });
    expect(doc).toEqual(copy);
  });
});

describe("rebase ('Keep mine')", () => {
  it("changes revision only; a dirty state stays dirty", () => {
    const dirty = stroke(ready(), [0, 1]);
    const s = run(dirty, { type: "rebase", revision: "rev-9" });
    expect(s.revision).toBe("rev-9");
    expect(s.version).toBe(dirty.version);
    expect(s.savedVersion).toBe(dirty.savedVersion);
    expect(isDirty(s)).toBe(true);
    expect(cells(s)).toEqual(cells(dirty));
  });

  it("a clean state stays clean", () => {
    const clean = ready();
    const s = run(clean, { type: "rebase", revision: "rev-9" });
    expect(isDirty(s)).toBe(false);
    expect(s.revision).toBe("rev-9");
  });
});

describe("zoom", () => {
  it("clamps every value to MIN_ZOOM..MAX_ZOOM", () => {
    const s = ready();
    expect(run(s, { type: "zoom", to: 1000 }).zoom).toBe(MAX_ZOOM);
    expect(run(s, { type: "zoom", to: 0 }).zoom).toBe(MIN_ZOOM);
    expect(run(s, { type: "zoom", to: -5 }).zoom).toBe(MIN_ZOOM);
    expect(run(s, { type: "zoom", to: 7.3 }).zoom).toBe(7.3);
  });

  it("in and out at the limits leave the zoom unchanged; in the middle they move it", () => {
    const atMax = run(ready(), { type: "zoom", to: MAX_ZOOM });
    expect(run(atMax, { type: "zoom", to: "in" }).zoom).toBe(MAX_ZOOM);
    const atMin = run(ready(), { type: "zoom", to: MIN_ZOOM });
    expect(run(atMin, { type: "zoom", to: "out" }).zoom).toBe(MIN_ZOOM);
    const mid = run(ready(), { type: "zoom", to: 8 });
    expect(run(mid, { type: "zoom", to: "in" }).zoom).toBeGreaterThan(8);
    expect(run(mid, { type: "zoom", to: "out" }).zoom).toBeLessThan(8);
  });

  it("zoom does not change version or dirty state", () => {
    const s = ready();
    const z = run(s, { type: "zoom", to: 12 }, { type: "zoom", to: "in" });
    expect(z.version).toBe(s.version);
    expect(isDirty(z)).toBe(false);
  });
});

// =============================================================================================
// Phase 2b (plan rev 4, §3.15.3; §6 2b "test/designer-editor-state.test.ts"; acceptance B1–B7, B13).
// Written red against the plan's signatures before step 2b.4 lands. The new actions and state fields are
// reached through the loose helpers below, so this file typechecks both before and after 2b.4.
// =============================================================================================

type Rows = { top: number; bottom: number };
/** The 2b fields of EditorState (§3.15.3). */
type State2b = EditorState & {
  symmetry: { h: boolean; v: boolean };
  shapeFilled: boolean;
  color2: number;
  selection: Uint8Array | null;
  clipboard: { cols: number; rows: number; cells: Int8Array } | null;
};
const x = (s: EditorState) => s as unknown as State2b;
/** A 2b action, typed loosely on purpose (see above). */
const A = (a: Record<string, unknown>) => a as unknown as EditorAction;
const tool = (t: string) => A({ type: "setTool", tool: t });
const locked = (s: EditorState) => {
  const m = s.doc.mask;
  return Array.from({ length: s.doc.grid.cells.length }, (_, i) => (m && m[i] ? 1 : 0));
};
const kinds = (s: EditorState) => s.undo.map((e) => (e as { kind: string }).kind);
const EMPTY20 = new Array(20).fill(-1);
/** The whole rows the Selection holds (issue #248: it is a cell mask). */
const rowsOf = (s: EditorState) => s.selection && selectedRows(s.selection, s.doc.grid.cols);

/** 5 × 4 loom, colours 0 (A) and 1 (B), with cells 0–4 (row 0) painted 0 and cell 10 painted 1. */
function painted() {
  return ready({ grid: "00000" + "....." + "1...." + "....." });
}

describe("2b: each new tool is one undo step, and undo puts back the exact grid and mask", () => {
  const cases: [string, (s: EditorState) => EditorState][] = [
    ["fill", (s) => stroke(run(s, tool("fill")), [7])],
    ["line", (s) => stroke(run(s, tool("line")), [0, 18])],
    ["rect", (s) => stroke(run(s, tool("rect")), [0, 18])],
    ["ellipse", (s) => stroke(run(s, tool("ellipse")), [0, 19])],
    ["gradient", (s) => stroke(run(s, A({ type: "setColor2", index: 1 }), tool("gradient")), [0, 15])],
    ["mask", (s) => stroke(run(s, tool("mask")), [5, 9])],
    ["paste", (s) => run(s, A({ type: "select", rows: { top: 0, bottom: 0 } }), A({ type: "copy" }), A({ type: "paste", atRow: 3 }))],
    ["repeat", (s) => run(s, A({ type: "select", rows: { top: 0, bottom: 0 } }), A({ type: "repeat", times: 2 }))],
  ];
  for (const [name, act] of cases) {
    it(name, () => {
      const before = painted();
      const after = act(before);
      const changed = JSON.stringify([cells(after), locked(after)]) !== JSON.stringify([cells(before), locked(before)]);
      expect(changed, `${name} changed something`).toBe(true);
      expect(after.undo, `${name} undo entries`).toHaveLength(1);
      expect(after.stroke).toBeNull();
      expect(after.version).toBeGreaterThan(before.version);
      const back = run(after, { type: "undo" });
      expect(cells(back)).toEqual(cells(before));
      expect(locked(back)).toEqual(locked(before));
      const again = run(back, { type: "redo" });
      expect(cells(again)).toEqual(cells(after));
      expect(locked(again)).toEqual(locked(after));
    });
  }
});

describe("2b: fill, shapes and gradient through the reducer (B1, B2)", () => {
  it("fill on an empty grid fills every joined empty cell; move and end add nothing", () => {
    const s = run(ready(), tool("fill"), { type: "strokeStart", cell: 0 }, { type: "strokeMove", cell: 19 }, { type: "strokeEnd" });
    expect(cells(s)).toEqual(new Array(20).fill(0));
    expect(s.undo).toHaveLength(1);
  });

  it("fill with the cell's own colour changes nothing and adds no undo entry", () => {
    const before = painted();
    const s = stroke(run(before, tool("fill")), [2]);
    expect(cells(s)).toEqual(cells(before));
    expect(s.undo).toHaveLength(0);
    expect(s.version).toBe(before.version);
  });

  it("rect outline from (0,0) to (3,3) on 5 × 4, and filled with shapeFilled", () => {
    const outline = stroke(run(ready(), tool("rect")), [0, 18]);
    const on = [0, 1, 2, 3, 5, 8, 10, 13, 15, 16, 17, 18];
    expect(cells(outline).flatMap((v, i) => (v === 0 ? [i] : []))).toEqual(on);
    const filled = stroke(run(ready(), tool("rect"), A({ type: "setShapeFilled", filled: true })), [0, 18]);
    expect(cells(filled).flatMap((v, i) => (v === 0 ? [i] : []))).toEqual([...on, 6, 7, 11, 12].sort((a, b) => a - b));
  });

  it("shape preview: start, 3 moves, end gives the shape for the last position only, as one undo step", () => {
    // Moves to (1,1), (2,2), then back up to (2,0): the final rect is row 0, columns 0–2.
    const s = run(
      ready(),
      tool("rect"),
      { type: "strokeStart", cell: 0 },
      { type: "strokeMove", cell: 6 },
      { type: "strokeMove", cell: 12 },
      { type: "strokeMove", cell: 2 },
      { type: "strokeEnd" },
    );
    expect(cells(s)).toEqual([0, 0, 0, ...new Array(17).fill(-1)]);
    expect(s.undo).toHaveLength(1);
    expect(cells(run(s, { type: "undo" }))).toEqual(EMPTY20);
  });

  it("line preview over painted cells puts the old colours back where the line moved away", () => {
    // Row 0 is colour 0. A colour-1 line first goes down column 0, then ends along row 1.
    const s = run(
      painted(),
      { type: "setColor", index: 1 },
      tool("line"),
      { type: "strokeStart", cell: 5 },
      { type: "strokeMove", cell: 0 },
      { type: "strokeMove", cell: 9 },
      { type: "strokeEnd" },
    );
    expect(cells(s).slice(0, 5)).toEqual([0, 0, 0, 0, 0]);
    expect(cells(s).slice(5, 10)).toEqual([1, 1, 1, 1, 1]);
    expect(s.undo).toHaveLength(1);
  });

  it("gradient over rows 0–3: the first row is all colour A, the last all colour B, only those two appear", () => {
    const s = stroke(run(ready(), A({ type: "setColor2", index: 1 }), tool("gradient")), [2, 17]);
    const c = cells(s);
    expect(c.slice(0, 5)).toEqual([0, 0, 0, 0, 0]);
    expect(c.slice(15, 20)).toEqual([1, 1, 1, 1, 1]);
    expect(new Set(c)).toEqual(new Set([0, 1]));
    // Same input, same cells (no seed).
    expect(cells(stroke(run(ready(), A({ type: "setColor2", index: 1 }), tool("gradient")), [2, 17]))).toEqual(c);
  });

  it("mirror h with the pencil paints column c and cols − 1 − c; setSymmetry does not change version", () => {
    const s0 = run(ready(), A({ type: "setSymmetry", h: true }));
    expect(s0.version).toBe(ready().version);
    expect(x(s0).symmetry).toEqual({ h: true, v: false });
    const s = stroke(s0, [5]);
    expect(cells(s).flatMap((v, i) => (v === 0 ? [i] : []))).toEqual([5, 9]);
    expect(s.undo).toHaveLength(1);
  });
});

describe("2b: strokeCancel", () => {
  it("during a pencil stroke: the grid is back to the start, no undo entry, version went up", () => {
    const before = painted();
    const mid = run(before, { type: "setColor", index: 1 }, { type: "strokeStart", cell: 5 }, { type: "strokeMove", cell: 9 });
    expect(cells(mid)).not.toEqual(cells(before));
    const s = run(mid, A({ type: "strokeCancel" }));
    expect(cells(s)).toEqual(cells(before));
    expect(s.undo).toHaveLength(0);
    expect(s.stroke).toBeNull();
    expect(s.version).toBeGreaterThan(mid.version);
  });

  it("during a rect preview: the grid is back to the start, no undo entry, version never goes down", () => {
    const before = painted();
    const mid = run(before, tool("rect"), { type: "strokeStart", cell: 0 }, { type: "strokeMove", cell: 18 });
    const s = run(mid, A({ type: "strokeCancel" }));
    expect(cells(s)).toEqual(cells(before));
    expect(s.undo).toHaveLength(0);
    expect(s.version).toBeGreaterThan(mid.version);
    // The next stroke starts fresh.
    const next = stroke(run(s, tool("pencil")), [19]);
    expect(next.undo).toHaveLength(1);
    expect(cells(run(next, { type: "undo" }))).toEqual(cells(before));
  });

  it("near miss: strokeCancel with no stroke changes nothing", () => {
    const before = painted();
    const s = run(before, A({ type: "strokeCancel" }));
    expect(cells(s)).toEqual(cells(before));
    expect(s.undo).toHaveLength(0);
  });
});

describe("2b: eyedropper", () => {
  it("on a coloured cell sets color and goes back to the last painting tool", () => {
    const s = run(painted(), tool("line"), tool("eyedropper"), { type: "strokeStart", cell: 10 }, { type: "strokeEnd" });
    expect(s.color).toBe(1);
    expect(s.tool).toBe("line");
    expect(s.undo).toHaveLength(0);
    expect(s.version).toBe(painted().version);
  });

  it("with no painting tool chosen yet it goes back to the pencil", () => {
    const s = run(initEditor(makeDoc({ grid: "1" + ".".repeat(19), palette: [customColor("A"), customColor("B")] })), tool("eyedropper"));
    const after = run(s, { type: "strokeStart", cell: 0 }, { type: "strokeEnd" });
    expect(after.color).toBe(1);
    expect(after.tool).toBe("pencil");
  });

  it("on an empty cell nothing changes", () => {
    const s0 = run(painted(), tool("eyedropper"));
    const s = run(s0, { type: "strokeStart", cell: 19 }, { type: "strokeEnd" });
    expect(s.color).toBe(s0.color);
    expect(s.tool).toBe("eyedropper");
    expect(cells(s)).toEqual(cells(s0));
  });
});

describe("2b: mask tool (B4)", () => {
  it("a stroke from a free cell locks every cell it crosses; one mask entry; version goes up", () => {
    const before = ready();
    const s = stroke(run(before, tool("mask")), [5, 7]);
    expect(locked(s).flatMap((v, i) => (v ? [i] : []))).toEqual([5, 6, 7]);
    expect(kinds(s)).toEqual(["mask"]);
    expect(s.version).toBeGreaterThan(before.version);
    expect(cells(s)).toEqual(EMPTY20);
  });

  it("a stroke from a locked cell frees the cells it crosses (and leaves free ones free)", () => {
    let s = stroke(run(ready(), tool("mask")), [5, 7]);
    s = stroke(s, [6, 9]);
    expect(locked(s).flatMap((v, i) => (v ? [i] : []))).toEqual([5]);
    expect(kinds(s)).toEqual(["mask", "mask"]);
  });

  it("locked cells are not changed by pencil, fill or rect", () => {
    let s = stroke(run(ready(), tool("mask")), [5, 9]); // row 1 locked
    s = stroke(run(s, tool("pencil")), [0, 15]); // down column 0
    expect(cells(s)[5]).toBe(-1);
    expect(cells(s)[10]).toBe(0);
    s = stroke(run(s, tool("fill"), { type: "setColor", index: 1 }), [1]);
    // Row 1 is a wall: the fill from (1,0) reaches only row 0 (cell 0 is colour 0, so not joined).
    expect(cells(s).slice(0, 5)).toEqual([0, 1, 1, 1, 1]);
    expect(cells(s).slice(5, 10)).toEqual([-1, -1, -1, -1, -1]);
  });
});

describe("2b: rows, clipboard, paste and repeat (B5)", () => {
  it("select sets the rows; the select tool sets the rows between the start and the current row", () => {
    const s = run(painted(), A({ type: "select", rows: { top: 1, bottom: 2 } }));
    expect(rowsOf(s)).toEqual({ top: 1, bottom: 2 });
    expect(s.version).toBe(painted().version);
    const t = run(painted(), tool("select"), { type: "strokeStart", cell: 17 }, { type: "strokeMove", cell: 6 });
    expect(rowsOf(t)).toEqual({ top: 1, bottom: 3 });
    expect(cells(t)).toEqual(cells(painted()));
  });

  it("near miss: copy, then paint, then paste still pastes the copied rows", () => {
    let s = run(painted(), A({ type: "select", rows: { top: 0, bottom: 0 } }), A({ type: "copy" }));
    expect(x(s).clipboard).not.toBeNull();
    s = stroke(run(s, { type: "setColor", index: 1 }), [0, 4]); // row 0 is now colour 1
    s = run(s, A({ type: "paste", atRow: 3 }));
    expect(cells(s).slice(15, 20)).toEqual([0, 0, 0, 0, 0]);
  });

  it("copy, then add a colour -> the clipboard is empty", () => {
    const s = run(painted(), A({ type: "select", rows: { top: 0, bottom: 0 } }), A({ type: "copy" }), {
      type: "addColor",
      entry: customColor(""),
    });
    expect(x(s).clipboard).toBeNull();
  });

  it("copy, remove a colour, undo -> the clipboard is empty", () => {
    let s = run(painted(), { type: "addColor", entry: customColor("", "#00ff00", "green") });
    s = run(s, A({ type: "select", rows: { top: 0, bottom: 0 } }), A({ type: "copy" }), { type: "removeColor", index: 2 });
    expect(x(s).clipboard).toBeNull();
    s = run(s, A({ type: "select", rows: { top: 0, bottom: 0 } }), A({ type: "copy" }), { type: "undo" });
    expect(x(s).clipboard).toBeNull();
  });

  it("paste is cut off at the bottom edge", () => {
    const s = run(painted(), A({ type: "select", rows: { top: 0, bottom: 2 } }), A({ type: "copy" }), A({ type: "paste", atRow: 2 }));
    expect(s.doc.grid.rows).toBe(4);
    expect(cells(s).slice(10, 15)).toEqual([0, 0, 0, 0, 0]); // block row 0
    expect(cells(s).slice(15, 20)).toEqual([-1, -1, -1, -1, -1]); // block row 1 (empty pastes as empty)
    expect(s.undo).toHaveLength(1);
  });

  it("paste and repeat skip locked cells", () => {
    let s = stroke(run(painted(), tool("mask")), [15]); // lock (3,0)
    s = run(s, A({ type: "select", rows: { top: 0, bottom: 0 } }), A({ type: "copy" }), A({ type: "paste", atRow: 3 }));
    expect(cells(s).slice(15, 20)).toEqual([-1, 0, 0, 0, 0]);
    let r = stroke(run(painted(), tool("mask")), [6]); // lock (1,1)
    r = run(r, A({ type: "select", rows: { top: 0, bottom: 0 } }), A({ type: "repeat", times: 1 }));
    expect(cells(r).slice(5, 10)).toEqual([0, -1, 0, 0, 0]);
  });

  it("repeat copies the selected rows below themselves and stops at the last row (near miss: no row past it)", () => {
    const s = run(painted(), A({ type: "select", rows: { top: 0, bottom: 0 } }), A({ type: "repeat", times: 5 }));
    expect(s.doc.grid.rows).toBe(4);
    expect(cells(s)).toEqual(new Array(20).fill(0));
    expect(s.undo).toHaveLength(1);
  });

  it("repeat with no selection does nothing", () => {
    const before = painted();
    const s = run(before, A({ type: "repeat", times: 2 }));
    expect(cells(s)).toEqual(cells(before));
    expect(s.undo).toHaveLength(0);
    expect(s.version).toBe(before.version);
  });

  it("paste with an empty clipboard does nothing", () => {
    const before = painted();
    const s = run(before, A({ type: "paste", atRow: 2 }));
    expect(cells(s)).toEqual(cells(before));
    expect(s.undo).toHaveLength(0);
  });
});

describe("2b: pasteRow, where Paste puts the rows (§3.15.6)", () => {
  const sel = { top: 4, bottom: 6 };

  it("⌘V / Ctrl+V pastes at the cursor's row, else at the selection's top row", () => {
    expect(pasteRow("shortcut", 9, sel)).toBe(9);
    expect(pasteRow("shortcut", 0, sel)).toBe(0);
    expect(pasteRow("shortcut", null, sel)).toBe(4);
    expect(pasteRow("shortcut", 9, null)).toBe(9);
  });

  it("the selection bar's Paste button pastes at the selection's top row, even after the keyboard cursor was used", () => {
    expect(pasteRow("button", 9, sel)).toBe(4);
    expect(pasteRow("button", null, sel)).toBe(4);
  });

  it("-1 when there is nowhere to paste", () => {
    expect(pasteRow("shortcut", null, null)).toBe(-1);
    expect(pasteRow("button", 9, null)).toBe(-1);
  });
});

describe("2b: resize (B6)", () => {
  const edges = (e: Partial<Record<"top" | "bottom" | "left" | "right", number>>) => ({ top: 0, bottom: 0, left: 0, right: 0, ...e });

  it("adds rows at the top: one doc entry; cells and mask move down; undo restores grid, mask and size", () => {
    let s = stroke(run(painted(), tool("mask")), [10]); // lock (2,0), which holds colour 1
    const before = s;
    s = run(s, A({ type: "resize", edges: edges({ top: 2 }) }));
    expect([s.doc.grid.cols, s.doc.grid.rows]).toEqual([5, 6]);
    expect(cells(s).slice(0, 10)).toEqual(new Array(10).fill(-1));
    expect(cells(s).slice(10, 15)).toEqual([0, 0, 0, 0, 0]);
    expect(cells(s)[20]).toBe(1);
    expect(locked(s)[20]).toBe(1);
    expect(locked(s).reduce((a, b) => a + b, 0)).toBe(1);
    expect(kinds(s)).toEqual(["mask", "doc"]);
    expect(s.version).toBeGreaterThan(before.version);
    const back = run(s, { type: "undo" });
    expect([back.doc.grid.cols, back.doc.grid.rows]).toEqual([5, 4]);
    expect(cells(back)).toEqual(cells(before));
    expect(locked(back)).toEqual(locked(before));
  });

  it("removing columns on the right keeps the others in place", () => {
    const s = run(painted(), A({ type: "resize", edges: edges({ right: -2 }) }));
    expect([s.doc.grid.cols, s.doc.grid.rows]).toEqual([3, 4]);
    expect(cells(s)).toEqual([0, 0, 0, -1, -1, -1, 1, -1, -1, -1, -1, -1]);
  });

  it("clears the selection and the clipboard", () => {
    const s = run(
      painted(),
      A({ type: "select", rows: { top: 0, bottom: 0 } }),
      A({ type: "copy" }),
      A({ type: "resize", edges: edges({ bottom: 1 }) }),
    );
    expect(x(s).selection).toBeNull();
    expect(x(s).clipboard).toBeNull();
  });

  it("exactly at the limits is accepted: 150 columns, and 150 × 200 = 30 000 cells", () => {
    const wide = run(ready(), A({ type: "resize", edges: edges({ right: 145 }) }));
    expect([wide.doc.grid.cols, wide.doc.grid.rows]).toEqual([150, 4]);
    const full = run(ready(), A({ type: "resize", edges: edges({ right: 145, bottom: 196 }) }));
    expect([full.doc.grid.cols, full.doc.grid.rows]).toEqual([150, 200]);
    expect(full.doc.grid.cells.length).toBe(30_000);
  });

  it("near misses over the limits do nothing: 151 columns, 150 × 201 cells, 0 columns", () => {
    for (const e of [edges({ right: 146 }), edges({ right: 145, bottom: 197 }), edges({ left: -5 })]) {
      const before = painted();
      const s = run(before, A({ type: "resize", edges: e }));
      expect([s.doc.grid.cols, s.doc.grid.rows], JSON.stringify(e)).toEqual([5, 4]);
      expect(s.undo).toHaveLength(0);
      expect(s.version).toBe(before.version);
    }
  });

  it("stringing: left or right does nothing; top and bottom add beads", () => {
    const strand = () => initEditor(makeDoc({ stitch: "stringing", cols: 1, rows: 6, grid: "0.....", palette: [customColor("A")] }));
    for (const e of [edges({ left: 1 }), edges({ right: 1 })]) {
      const s = run(strand(), A({ type: "resize", edges: e }));
      expect([s.doc.grid.cols, s.doc.grid.rows]).toEqual([1, 6]);
      expect(s.undo).toHaveLength(0);
    }
    const longer = run(strand(), A({ type: "resize", edges: edges({ top: 2 }) }));
    expect([longer.doc.grid.cols, longer.doc.grid.rows]).toEqual([1, 8]);
    expect(cells(longer).slice(0, 3)).toEqual([-1, -1, 0]);
  });
});

describe("2b: setSymbol and color2 (B7)", () => {
  it("refuses a symbol not in SYMBOLS and one used by another colour; a free one is one undo step", () => {
    const before = ready();
    for (const symbol of ["I", "O", "l", "o", "AA", "", "B"]) {
      const s = run(before, A({ type: "setSymbol", index: 0, symbol }));
      expect(s.doc.palette[0].symbol, symbol).toBe("A");
      expect(s.undo).toHaveLength(0);
      expect(s.version).toBe(before.version);
    }
    const s = run(before, A({ type: "setSymbol", index: 0, symbol: "C" }));
    expect(s.doc.palette.map((p) => p.symbol)).toEqual(["C", "B"]);
    expect(kinds(s)).toEqual(["doc"]);
    expect(s.version).toBeGreaterThan(before.version);
    expect(run(s, { type: "undo" }).doc.palette.map((p) => p.symbol)).toEqual(["A", "B"]);
  });

  it("near miss: the symbol 'b' is free when 'B' is used (symbols compare exactly)", () => {
    const s = run(ready(), A({ type: "setSymbol", index: 0, symbol: "b" }));
    expect(s.doc.palette[0].symbol).toBe("b");
  });

  it("removeColor moves color2 like color: removing a lower index shifts it down", () => {
    let s = initEditor(makeDoc({ palette: [customColor("A"), customColor("B"), customColor("C")] }));
    s = run(s, A({ type: "setColor2", index: 2 }), { type: "removeColor", index: 0 });
    expect(x(s).color2).toBe(1);
    expect(s.doc.palette[x(s).color2].symbol).toBe("C");
  });

  it("removeColor of color2 itself leaves color2 pointing at a colour that exists, or -1", () => {
    let s = initEditor(makeDoc({ palette: [customColor("A"), customColor("B"), customColor("C")] }));
    s = run(s, A({ type: "setColor2", index: 2 }), { type: "removeColor", index: 2 });
    expect(x(s).color2).toBeGreaterThanOrEqual(-1);
    expect(x(s).color2).toBeLessThan(s.doc.palette.length);
  });
});

// Brief 2026-12-03: a gradient drag always does something. With no second colour picked, the gradient uses the
// next palette colour after the active one, wrapping around; with one colour the gradient cannot paint.
describe("2b: the gradient's default second colour", () => {
  const three = () => initEditor(makeDoc({ palette: [customColor("A"), customColor("B", "#0000ff"), customColor("C", "#00ff00")] }));

  it("with no second colour picked, a drag paints from the active colour to the next one", () => {
    const before = ready();
    expect(x(before).color2).toBe(-1);
    expect(gradientColor2(before)).toBe(1);
    const s = stroke(run(before, tool("gradient")), [2, 17]);
    expect(cells(s).slice(0, 5)).toEqual([0, 0, 0, 0, 0]);
    expect(cells(s).slice(15, 20)).toEqual([1, 1, 1, 1, 1]);
    expect(s.undo).toHaveLength(1);
  });

  it("the default wraps around: from the last colour it is the first", () => {
    const s0 = run(three(), { type: "setColor", index: 2 });
    expect(gradientColor2(s0)).toBe(0);
    const s = stroke(run(s0, tool("gradient")), [2, 17]);
    expect(cells(s).slice(0, 5)).toEqual([2, 2, 2, 2, 2]);
    expect(cells(s).slice(15, 20)).toEqual([0, 0, 0, 0, 0]);
  });

  it("near miss: a picked second colour wins over the default", () => {
    const s0 = run(three(), A({ type: "setColor2", index: 2 }));
    expect(gradientColor2(s0)).toBe(2);
    const s = stroke(run(s0, tool("gradient")), [2, 17]);
    expect(cells(s).slice(15, 20)).toEqual([2, 2, 2, 2, 2]);
  });

  it("with one colour there is no second colour: a gradient drag starts no stroke and changes nothing", () => {
    const before = initEditor(makeDoc({ palette: [customColor("A")] }));
    expect(gradientColor2(before)).toBe(-1);
    // Even a picked second colour (the only one there is) does not make a gradient.
    for (const s0 of [before, run(before, A({ type: "setColor2", index: 0 }))]) {
      const started = run(s0, tool("gradient"), { type: "strokeStart", cell: 2 });
      expect(started.stroke).toBeNull();
      const ended = run(started, { type: "strokeMove", cell: 17 }, { type: "strokeEnd" });
      expect(cells(ended)).toEqual(cells(before));
      expect(ended.undo).toHaveLength(0);
    }
    expect(gradientColor2(initEditor(makeDoc({ palette: [] })))).toBe(-1);
  });

  it("removing the picked second colour falls back to the default", () => {
    let s = run(three(), A({ type: "setColor2", index: 2 }), { type: "removeColor", index: 2 });
    expect(x(s).color2).toBe(-1);
    expect(s.color).toBe(0);
    expect(gradientColor2(s)).toBe(1);
    s = stroke(run(s, tool("gradient")), [2, 17]);
    expect(cells(s).slice(15, 20)).toEqual([1, 1, 1, 1, 1]);
  });

  it("removing the picked second colour while it is also the active colour: both fall back", () => {
    const s = run(three(), { type: "setColor", index: 2 }, A({ type: "setColor2", index: 2 }), { type: "removeColor", index: 2 });
    expect(s.color).toBe(0);
    expect(x(s).color2).toBe(-1);
    expect(gradientColor2(s)).toBe(1);
  });
});

describe("2b: remount and keyboard painting", () => {
  it("initEditor from the doc saved after a resize gives the new size and is not dirty", async () => {
    const { encodeGrid, encodeMask } = await import("~/lib/beading/grid");
    let s = stroke(run(painted(), tool("mask")), [10]);
    s = run(s, A({ type: "resize", edges: { top: 0, bottom: 3, left: 0, right: 1 } }));
    const saved = makeDoc({
      cols: s.doc.grid.cols,
      rows: s.doc.grid.rows,
      grid: encodeGrid(s.doc.grid),
      mask: encodeMask(s.doc.mask),
      palette: s.doc.palette,
      revision: "rev-2",
    });
    const fresh = initEditor(saved);
    expect([fresh.doc.grid.cols, fresh.doc.grid.rows]).toEqual([6, 7]);
    expect(cells(fresh)).toEqual(cells(s));
    expect(locked(fresh)).toEqual(locked(s));
    expect(isDirty(fresh)).toBe(false);
  });

  it("a keyboard paint (start and end on one cell) is one undo step, also for a shape tool", () => {
    const p = run(painted(), { type: "strokeStart", cell: 17 }, { type: "strokeEnd" });
    expect(p.undo).toHaveLength(1);
    expect(cells(p)[17]).toBe(0);
    const r = run(painted(), tool("rect"), { type: "strokeStart", cell: 17 }, { type: "strokeEnd" });
    expect(r.undo).toHaveLength(1);
    expect(cells(r).flatMap((v, i) => (v === 0 ? [i] : []))).toEqual([0, 1, 2, 3, 4, 17]);
  });
});

// Choices the implementer made where plan rev 4 is silent (coordinator note, 2026-12-03). Pinned so a change is
// a decision, not an accident.
describe("2b: implementer choices where the plan is silent", () => {
  it("changing tool mid-stroke ends the stroke first: its cells stay, as one undo step", () => {
    const s = run(ready(), { type: "strokeStart", cell: 0 }, { type: "strokeMove", cell: 2 }, tool("eraser"));
    expect(s.stroke).toBeNull();
    expect(s.tool).toBe("eraser");
    expect(cells(s).slice(0, 3)).toEqual([0, 0, 0]);
    expect(s.undo).toHaveLength(1);
  });

  it("undo and redo of a size change clear the selection; undo of a same-size change keeps it", () => {
    const edges = { top: 0, bottom: 1, left: 0, right: 0 };
    let s = run(painted(), A({ type: "resize", edges }), A({ type: "select", rows: { top: 0, bottom: 1 } }));
    s = run(s, { type: "undo" });
    expect(x(s).selection).toBeNull();
    s = run(s, A({ type: "select", rows: { top: 0, bottom: 1 } }), { type: "redo" });
    expect(x(s).selection).toBeNull();
    // Near miss: undo of a symbol change (same size) keeps the selection.
    let t = run(painted(), A({ type: "setSymbol", index: 0, symbol: "C" }), A({ type: "select", rows: { top: 1, bottom: 2 } }));
    t = run(t, { type: "undo" });
    expect(rowsOf(t)).toEqual({ top: 1, bottom: 2 });
  });

  it("the eyedropper returns to lastPaintTool; select and hand do not change it", () => {
    const s = run(
      painted(),
      tool("ellipse"),
      tool("select"),
      tool("hand"),
      tool("eyedropper"),
      { type: "strokeStart", cell: 0 },
      { type: "strokeEnd" },
    );
    expect(s.tool).toBe("ellipse");
  });

  it("a mask stroke's undo entry and the stored mask hold only 0 and 1", () => {
    const s = stroke(run(ready(), tool("mask")), [0, 4]);
    expect(new Set(s.doc.mask)).toEqual(new Set([0, 1]));
    const e = s.undo[0] as unknown as { kind: string; before: Uint8Array; after: Uint8Array };
    expect(e.kind).toBe("mask");
    expect([...e.before, ...e.after].every((v) => v === 0 || v === 1)).toBe(true);
  });
});

// =============================================================================================
// Phase 3a: peyote and brick in the editor (plan docs/plans/beadbrush-parity-phase-3a.md §3.5, §6
// "test/designer-editor-state.test.ts", G7, G8, G9). Cell i is row floor(i / cols), column i % cols.
// A refused action returns the same state object: no history entry, no version change.
// =============================================================================================

describe("3a: initEditor keeps the stored stitch", () => {
  it("peyote and brick stay peyote and brick (2b mapped them to loom); loom and stringing unchanged", () => {
    for (const stitch of ["peyote", "brick", "loom"]) expect(initEditor(makeDoc({ stitch })).stitch).toBe(stitch);
    expect(initEditor(makeDoc({ stitch: "stringing", cols: 1, rows: 4 })).stitch).toBe("stringing");
  });

  it('near miss: an unknown stored stitch ("kite", "Peyote") opens as loom', () => {
    for (const stitch of ["kite", "Peyote"]) expect(initEditor(makeDoc({ stitch })).stitch, stitch).toBe("loom");
  });
});

describe("3a: fill follows the stitch's neighbours (G7)", () => {
  const filled = (stitch: string, grid: string) =>
    stroke(
      run(
        initEditor(makeDoc({ stitch, cols: 4, rows: 3, grid, palette: [customColor("A"), customColor("B", "#0000ff", "blue")] })),
        tool("fill"),
        {
          type: "setColor",
          index: 1,
        },
      ),
      [5],
    );

  it("peyote 4 × 3: fill from 5 joins 8 through the lower offset neighbour (not a 4-neighbour), as one undo step", () => {
    // Colour 0 at cells 0, 5, 8. Peyote neighbours of 5: {1, 4, 6, 8, 9, 10}; 0 is not one (near miss).
    const s = filled("peyote", "0....0..0...");
    expect(cells(s)).toEqual([0, -1, -1, -1, -1, 1, -1, -1, 1, -1, -1, -1]);
    expect(s.undo).toHaveLength(1);
    expect(cells(run(s, { type: "undo" }))).toEqual([0, -1, -1, -1, -1, 0, -1, -1, 0, -1, -1, -1]);
  });

  it("brick 4 × 3: fill from 5 joins 2 through the upper offset neighbour; 0 is not a neighbour (near miss)", () => {
    // Brick neighbours of 5: {1, 2, 4, 6, 9, 10}.
    const s = filled("brick", "0.0..0......");
    expect(cells(s)).toEqual([0, -1, 1, -1, -1, 1, -1, -1, -1, -1, -1, -1]);
    expect(s.undo).toHaveLength(1);
  });

  it("near miss: loom with the same grids fills only cell 5 (4 neighbours, unchanged)", () => {
    expect(cells(filled("loom", "0....0..0..."))).toEqual([0, -1, -1, -1, -1, 1, -1, -1, 0, -1, -1, -1]);
    expect(cells(filled("loom", "0.0..0......"))).toEqual([0, -1, 0, -1, -1, 1, -1, -1, -1, -1, -1, -1]);
  });
});

describe("3a: resize keeps the stagger (G8)", () => {
  const edges = (e: Partial<Record<"top" | "bottom" | "left" | "right", number>>) => ({ top: 0, bottom: 0, left: 0, right: 0, ...e });
  /** 4 × 3 with colour 0 at cell 5 (row 1, column 1). */
  const doc4x3 = (stitch: string) => initEditor(makeDoc({ stitch, cols: 4, rows: 3, grid: ".....0......", palette: [customColor("A")] }));
  const size = (s: EditorState) => [s.doc.grid.cols, s.doc.grid.rows];

  it("peyote: an odd change on the left edge (+1, −1) is refused: same state, no history", () => {
    for (const left of [1, -1]) {
      const before = doc4x3("peyote");
      const s = run(before, A({ type: "resize", edges: edges({ left }) }));
      expect(s, `left ${left}`).toBe(before);
      expect(s.undo).toHaveLength(0);
    }
  });

  it("peyote: left +2 and −2 are allowed; +2 moves cell (1,1) to (1,3), so its column parity is kept", () => {
    const wider = run(doc4x3("peyote"), A({ type: "resize", edges: edges({ left: 2 }) }));
    expect(size(wider)).toEqual([6, 3]);
    expect(cells(wider).flatMap((v, i) => (v === 0 ? [i] : []))).toEqual([1 * 6 + 3]);
    expect(wider.undo).toHaveLength(1);
    expect(size(run(doc4x3("peyote"), A({ type: "resize", edges: edges({ left: -2 }) })))).toEqual([2, 3]);
  });

  it("near miss: peyote accepts an odd change on the other edges (right +1, top +1, bottom −1)", () => {
    expect(size(run(doc4x3("peyote"), A({ type: "resize", edges: edges({ right: 1 }) })))).toEqual([5, 3]);
    expect(size(run(doc4x3("peyote"), A({ type: "resize", edges: edges({ top: 1 }) })))).toEqual([4, 4]);
    expect(size(run(doc4x3("peyote"), A({ type: "resize", edges: edges({ bottom: -1 }) })))).toEqual([4, 2]);
  });

  it("peyote: a resize that leaves 1 column is refused (minCols 2), even on the right edge", () => {
    const before = doc4x3("peyote");
    expect(run(before, A({ type: "resize", edges: edges({ right: -3 }) }))).toBe(before);
  });

  it("brick: an odd change on the top edge (+1, −1) is refused: same state, no history", () => {
    for (const top of [1, -1]) {
      const before = doc4x3("brick");
      const s = run(before, A({ type: "resize", edges: edges({ top }) }));
      expect(s, `top ${top}`).toBe(before);
      expect(s.undo).toHaveLength(0);
    }
  });

  it("brick: top +2 and −2 are allowed; +2 moves cell (1,1) to (3,1), so its row parity is kept", () => {
    const taller = run(doc4x3("brick"), A({ type: "resize", edges: edges({ top: 2 }) }));
    expect(size(taller)).toEqual([4, 5]);
    expect(cells(taller).flatMap((v, i) => (v === 0 ? [i] : []))).toEqual([3 * 4 + 1]);
    expect(size(run(doc4x3("brick"), A({ type: "resize", edges: edges({ top: -2 }) })))).toEqual([4, 1]);
  });

  it("near miss: brick accepts an odd change on the other edges (bottom +1, left +1, right −1)", () => {
    expect(size(run(doc4x3("brick"), A({ type: "resize", edges: edges({ bottom: 1 }) })))).toEqual([4, 4]);
    expect(size(run(doc4x3("brick"), A({ type: "resize", edges: edges({ left: 1 }) })))).toEqual([5, 3]);
    expect(size(run(doc4x3("brick"), A({ type: "resize", edges: edges({ right: -1 }) })))).toEqual([3, 3]);
  });
});

describe("3a: brick paste and repeat keep row parity (G9)", () => {
  /** 4 × 6, colour 0 on row 1 (cells 4–7). */
  const six = (stitch: string) =>
    initEditor(makeDoc({ stitch, cols: 4, rows: 6, grid: "...." + "0000" + ".".repeat(16), palette: [customColor("A")] }));
  const rowOf0 = (s: EditorState) => [...new Set(cells(s).flatMap((v, i) => (v === 0 ? [Math.floor(i / 4)] : [])))];
  const copied = (stitch: string, top: number, bottom = top) =>
    run(six(stitch), A({ type: "select", rows: { top, bottom } }), A({ type: "copy" }));

  it("copy stores the first copied row as fromRow", () => {
    expect((copied("brick", 1).clipboard as { fromRow?: number } | null)?.fromRow).toBe(1);
    expect((copied("loom", 2, 4).clipboard as { fromRow?: number } | null)?.fromRow).toBe(2);
  });

  it("brick: paste at an odd distance from the copied row is refused (row 1 -> rows 2, 4, 0): same state, no history", () => {
    // Distances +1, +3, −1. Rows 2 and 4 are even, so a rule on the target row alone would let them through.
    for (const atRow of [2, 4, 0]) {
      const before = copied("brick", 1);
      const s = run(before, A({ type: "paste", atRow }));
      expect(s, `atRow ${atRow}`).toBe(before);
      expect(s.undo).toHaveLength(0);
    }
  });

  it("brick: paste at an even distance is allowed (row 1 -> row 3, odd target row; and -> row 5)", () => {
    for (const atRow of [3, 5]) {
      const s = run(copied("brick", 1), A({ type: "paste", atRow }));
      expect(rowOf0(s), `atRow ${atRow}`).toEqual([1, atRow]);
      expect(s.undo).toHaveLength(1);
    }
  });

  it("near miss: loom and peyote paste at an odd distance as in 2b", () => {
    for (const stitch of ["loom", "peyote"]) {
      const s = run(copied(stitch, 1), A({ type: "paste", atRow: 2 }));
      expect(rowOf0(s), stitch).toEqual([1, 2]);
    }
  });

  it("brick: repeat of an odd-height selection (1 row, 3 rows) is refused: same state, no history", () => {
    for (const bottom of [1, 3]) {
      const before = run(six("brick"), A({ type: "select", rows: { top: 1, bottom } }));
      const s = run(before, A({ type: "repeat", times: 1 }));
      expect(s, `height ${bottom}`).toBe(before);
      expect(s.undo).toHaveLength(0);
    }
  });

  it("brick: repeat of a 2-row selection is allowed (rows 1–2 copied to rows 3–4)", () => {
    const s = run(six("brick"), A({ type: "select", rows: { top: 1, bottom: 2 } }), A({ type: "repeat", times: 1 }));
    expect(rowOf0(s)).toEqual([1, 3]);
    expect(s.undo).toHaveLength(1);
  });

  it("near miss: loom and peyote repeat a 1-row selection as in 2b", () => {
    for (const stitch of ["loom", "peyote"]) {
      const s = run(six(stitch), A({ type: "select", rows: { top: 1, bottom: 1 } }), A({ type: "repeat", times: 1 }));
      expect(rowOf0(s), stitch).toEqual([1, 2]);
    }
  });
});

// =============================================================================================
// Phase 3b: applying a Photo to pattern result (spec #60 seam D, decisions 3 and 7; ticket #64).
// =============================================================================================

/** A result of cols × rows: `text` is a grid string whose indices name `beadIds`, "." empty. */
function pattern(cols: number, rows: number, text: string, beadIds: string[]): PatternResult {
  return {
    grid: decodeGrid(text, cols, rows, beadIds.length)!,
    palette: beadIds.map((id) => beadColor(id, "") as PatternResult["palette"][number]),
  };
}
const apply = (mode: "replace" | "fill", p: PatternResult): EditorAction => ({ type: "applyPattern", mode, pattern: p });
/** What each cell shows: the bead's id, the custom colour's symbol, or "" for empty. */
const shown = (s: EditorState) =>
  cells(s).map((v) => {
    if (v < 0) return "";
    const p = s.doc.palette[v];
    return p.kind === "bead" ? p.beadId : p.symbol;
  });

/** 3 × 2 loom: custom colour A at cells 0 and 1, the rest empty. */
const small = () => initEditor(makeDoc({ cols: 3, rows: 2, grid: "00....", palette: [customColor("A")] }));

describe("3b: apply a pattern, replace all", () => {
  it("decision 7: every cell takes the result (empty empties), as one doc undo entry that autosave picks up", () => {
    const before = small();
    const s = run(before, apply("replace", pattern(3, 2, ".01.10", ["bead-1", "bead-2"])));
    expect(shown(s)).toEqual(["", "bead-1", "bead-2", "", "bead-2", "bead-1"]);
    expect(s.doc.palette.map((p) => p.symbol)).toEqual(["A", "B", "C"]);
    expect(kinds(s)).toEqual(["doc"]);
    expect(isDirty(s)).toBe(true);
    const back = run(s, { type: "undo" });
    expect(cells(back)).toEqual([0, 0, -1, -1, -1, -1]);
    expect(back.doc.palette).toEqual(before.doc.palette);
    expect(back.doc.mask).toBeNull();
    expect(shown(run(back, { type: "redo" }))).toEqual(shown(s));
  });
});

describe("3b: apply a pattern, Locked cells", () => {
  it('decision 7: "replace all" leaves Locked cells as they are, painted or empty, and Undo restores grid and mask', () => {
    // Lock cell 0 (colour A) and cell 3 (empty).
    const before = stroke(stroke(run(small(), tool("mask")), [0]), [3]);
    const s = run(before, apply("replace", pattern(3, 2, "000000", ["bead-1"])));
    expect(shown(s)).toEqual(["A", "bead-1", "bead-1", "", "bead-1", "bead-1"]);
    expect(locked(s)).toEqual([1, 0, 0, 1, 0, 0]);
    const back = run(s, { type: "undo" });
    expect(cells(back)).toEqual(cells(before));
    expect(locked(back)).toEqual(locked(before));
  });
});

describe("3b: apply a pattern, fill empty", () => {
  it('decision 7: "fill empty" paints only empty cells: drawn cells and Locked empty cells stay', () => {
    const before = stroke(run(small(), tool("mask")), [3]); // lock an empty cell
    const s = run(before, apply("fill", pattern(3, 2, "00000.", ["bead-1"])));
    expect(shown(s)).toEqual(["A", "A", "bead-1", "", "bead-1", ""]);
    expect(kinds(s)).toEqual(["mask", "doc"]);
    expect(cells(run(s, { type: "undo" }))).toEqual(cells(before));
  });
});

describe("3b: apply a pattern that changes nothing", () => {
  it('"fill empty" with no empty cell adds no undo entry, whether the result\'s Bead is in the palette or new', () => {
    const full = initEditor(makeDoc({ cols: 2, rows: 1, grid: "00", palette: [beadColor("bead-1", "A")] }));
    expect(run(full, apply("fill", pattern(2, 1, "00", ["bead-1"])))).toBe(full);
    expect(run(full, apply("fill", pattern(2, 1, "00", ["bead-2"])))).toBe(full);
  });
});

describe("3b: apply a pattern, a Bead that lands on no cell", () => {
  const palette = (s: EditorState) => s.doc.palette.map((p) => (p.kind === "bead" ? p.beadId : p.symbol));

  it('decision 3: "replace all": a Bead whose cells are all Locked is not added to the palette', () => {
    const before = stroke(run(small(), tool("mask")), [0]); // lock cell 0 (colour A)
    const s = run(before, apply("replace", pattern(3, 2, "011111", ["bead-1", "bead-2"])));
    expect(palette(s)).toEqual(["A", "bead-2"]);
    expect(s.doc.palette.map((p) => p.symbol)).toEqual(["A", "B"]);
    expect(shown(s)).toEqual(["A", "bead-2", "bead-2", "bead-2", "bead-2", "bead-2"]);
  });

  it('decision 3: "fill empty": a Bead only on drawn cells is not added; near miss: on one empty cell it is', () => {
    // Cells 0 and 1 are drawn.
    expect(palette(run(small(), apply("fill", pattern(3, 2, "001111", ["bead-1", "bead-2"]))))).toEqual(["A", "bead-2"]);
    expect(palette(run(small(), apply("fill", pattern(3, 2, "001101", ["bead-1", "bead-2"]))))).toEqual(["A", "bead-1", "bead-2"]);
  });
});

describe("3b: apply a pattern, palette", () => {
  it("decision 3: the entry of a Bead already in the palette is reused; a near-miss id and a custom colour of the same hex are not", () => {
    const s0 = initEditor(makeDoc({ cols: 3, rows: 1, grid: "0..", palette: [beadColor("bead-1", "A"), customColor("B", "#112233")] }));
    const s = run(s0, apply("replace", pattern(3, 1, "01.", ["bead-1", "bead-10"])));
    expect(s.doc.palette.map((p) => (p.kind === "bead" ? p.beadId : p.kind))).toEqual(["bead-1", "custom", "bead-10"]);
    expect(s.doc.palette.map((p) => p.symbol)).toEqual(["A", "B", "C"]);
    expect(cells(s)).toEqual([0, 2, -1]);
  });

  /** 4 × 1 with 62 custom colours in the palette; `grid` is the stored grid string. */
  const fullPalette = (grid: string) => initEditor(makeDoc({ cols: 4, rows: 1, grid, palette: SYMBOLS.map((sym) => customColor(sym)) }));

  it("decision 3: past 62, entries no cell uses after applying are dropped and cells keep their colour", () => {
    // Colour 5 ("F") is locked at cell 0, colour 61 ("&") stays drawn at cell 1 under "fill empty".
    const s0 = stroke(run(fullPalette("5z.."), tool("mask")), [0]);
    const [f, last] = [s0.doc.palette[5], s0.doc.palette[61]];
    const s = run(s0, apply("fill", pattern(4, 1, "..01", ["bead-1", "bead-2"])));
    expect(shown(s)).toEqual([f.symbol, last.symbol, "bead-1", "bead-2"]);
    expect(s.doc.palette).toHaveLength(4);
    expect(new Set(s.doc.palette.map((p) => p.symbol)).size).toBe(4);
    expect(s.doc.palette.slice(0, 2)).toEqual([f, last]);
    const back = run(s, { type: "undo" });
    expect(cells(back)).toEqual(cells(s0));
    expect(back.doc.palette).toEqual(s0.doc.palette);
    expect(locked(back)).toEqual(locked(s0));
  });

  it("decision 3: the active and second colour follow their entry when others are dropped, or are reset", () => {
    const s0 = fullPalette("5z..");
    const p = pattern(4, 1, "..0.", ["bead-1"]);
    const kept = run(s0, { type: "setColor", index: 61 }, { type: "setColor2", index: 5 }, apply("fill", p));
    expect([kept.color, kept.color2]).toEqual([1, 0]);
    const gone = run(s0, { type: "setColor", index: 30 }, { type: "setColor2", index: 31 }, apply("fill", p));
    expect([gone.color, gone.color2]).toEqual([0, -1]);
  });

  it("decision 3: near miss: a merged palette of exactly 62 keeps its unused entries", () => {
    const s0 = initEditor(makeDoc({ cols: 4, rows: 1, palette: SYMBOLS.slice(0, 61).map((sym) => customColor(sym)) }));
    const s = run(s0, apply("replace", pattern(4, 1, "0...", ["bead-1"])));
    expect(s.doc.palette).toHaveLength(62);
    expect(cells(s)).toEqual([61, -1, -1, -1]);
  });
});

describe("3b: a catalog bead as a palette entry", () => {
  const geometry = resolveGeometry({ sizeLabel: "11/0", shape: "round" });
  const stock = { itemId: "item-1", itemName: "Jet 11/0", quantity: 12, unit: "g" as const, lowStock: false, archived: false };
  const picked = {
    id: "bead-7",
    name: "Opaque Jet",
    code: "TR-11-49",
    colorHex: "#101010",
    imageKey: "beads/7.jpg",
    sizeLabel: "11/0",
    archived: false,
    beadsPerGram: 110,
    stock,
    geometry,
    // What the row's preview popover shows (issue #149); the entry keeps it, so a bead added in the editor has it at once.
    brand: "TOHO",
    finish: "opaque" as const,
    colorFamily: "black" as const,
    shape: "round" as const,
    supplier: "Royal Stone",
    price: 9.9,
    currency: "PLN" as const,
    notes: null,
    sourceUrl: "https://royal-stone.pl/jet",
  };

  it("keeps the bead's name, code, colour, geometry, stock and preview facts; a bead without a colour gets the placeholder", () => {
    expect(beadPaletteEntry(picked)).toEqual({
      kind: "bead",
      beadId: "bead-7",
      hex: "#101010",
      code: "TR-11-49",
      label: "Opaque Jet",
      bead: {
        id: "bead-7",
        name: "Opaque Jet",
        colorHex: "#101010",
        code: "TR-11-49",
        sizeLabel: "11/0",
        archived: false,
        geometry,
        stock,
        imageKey: "beads/7.jpg",
        brand: "TOHO",
        finish: "opaque",
        colorFamily: "black",
        shape: "round",
        supplier: "Royal Stone",
        price: 9.9,
        currency: "PLN",
        notes: null,
        sourceUrl: "https://royal-stone.pl/jet",
      },
    });
    expect(beadPaletteEntry({ ...picked, colorHex: null }).hex).toBe(NO_COLOR_HEX);
  });
});

describe("3b: apply a pattern, refusal", () => {
  /** 63 × 1 with 62 palette entries: the first `used` cells use one entry each, the rest are empty. */
  const crowded = (used: number) =>
    initEditor(
      makeDoc({
        cols: 63,
        rows: 1,
        grid: GRID_ALPHABET.slice(0, used) + ".".repeat(63 - used),
        palette: SYMBOLS.map((sym) => customColor(sym)),
      }),
    );
  const oneNewBead = pattern(63, 1, `${".".repeat(62)}0`, ["bead-1"]);

  it("decision 3: still over 62 with every entry used is refused: same state, and the reason is told", () => {
    const before = crowded(62);
    expect(patternRefusal(before, "fill", oneNewBead)).toBe("palette-full");
    expect(run(before, apply("fill", oneNewBead))).toBe(before);
  });

  it("decision 3: near miss: one unused entry is enough room, and nothing is refused", () => {
    const before = crowded(61);
    expect(patternRefusal(before, "fill", oneNewBead)).toBeNull();
    const s = run(before, apply("fill", oneNewBead));
    expect(s.doc.palette).toHaveLength(62);
    expect(shown(s)[62]).toBe("bead-1");
  });

  it("a result of another size is refused, even with the same number of cells (2 × 3 on a 3 × 2 design)", () => {
    const before = small();
    for (const p of [pattern(2, 3, "000000", ["bead-1"]), pattern(3, 1, "000", ["bead-1"])]) {
      expect(patternRefusal(before, "replace", p), `${p.grid.cols} × ${p.grid.rows}`).toBe("size");
      expect(run(before, apply("replace", p))).toBe(before);
    }
  });
});

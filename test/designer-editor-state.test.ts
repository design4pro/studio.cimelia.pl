/**
 * Editor reducer (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.7; §6 "test/designer-editor-state.test.ts";
 * acceptance A19, A20, A23). Pure module.
 */
import { describe, expect, it } from "vitest";
import { SYMBOLS } from "~/lib/beading/palette";
import { MAX_ZOOM, MIN_ZOOM } from "~/lib/designer/canvas-view";
import { editorReducer, initEditor, isDirty, type EditorAction, type EditorState } from "~/lib/designer/editor-state";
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

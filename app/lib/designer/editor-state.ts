// The editor's document and its history, in one pure reducer (plan bead-designer-phase-2 §3.7, §3.15.3).
// Tested in workerd like the other pure modules. The editor component is rendered with key={design.id},
// and the reducer owns the document after mount: a later loaderData change does not reset it.
import {
  countColors,
  createGrid,
  decodeGrid,
  decodeMask,
  EMPTY,
  MAX_COLORS,
  resizeGrid,
  resizeMask,
  type Edges,
  type Grid,
} from "~/lib/beading/grid";
import {
  isSymbol,
  nextSymbol,
  paletteOrder,
  remapPalette,
  replaceEntry,
  symbolsInOrder,
  type PaletteSortBy,
  type SortDirection,
} from "~/lib/beading/palette";
import {
  applyPatch,
  applyTool,
  cellsBetween,
  concatPatches,
  EMPTY_PATCH,
  eyedropper,
  type Patch,
  type ToolOp,
} from "~/lib/beading/pattern";
import { flip, type FlipAxis, type FlipBlock } from "~/lib/beading/flip";
import { clipboardRefusal, copyCells, cutCells, pastePatch, type Cell, type Clipboard } from "~/lib/beading/clipboard";
import { allowedShift, movableBeads, moveLift, stepShift, type Lift, type Shift } from "~/lib/beading/move";
import {
  colorSelection,
  combineSelection,
  describeSelection,
  invertSelection,
  rectSelection,
  rowsSelection,
  sameSelection,
  type RowRange,
  type Selection,
  type SelectOp,
} from "~/lib/beading/selection";
import {
  dropOf,
  fringeAfterResize,
  fringeRowsOf,
  NEIGHBOUR_STRIDE,
  neighbourTable,
  stitchRules,
  type StitchRules,
} from "~/lib/beading/stitches";
import { toDesignStitch, type DesignStitch } from "~/lib/domain";
import { MAX_COLORWAYS } from "~/lib/schemas";
import { cleanColourwayName, colourwayNameError, orderColourways, replaceJoinsEntries } from "./colorways";
import type { ColorwayView, DesignDoc, PaletteView } from "~/server/inventory/designs";
import { clampZoom, MAX_ZOOM, MIN_ZOOM } from "./canvas-view";
import { planStamp, type PlacingStamp } from "./stamp-place";

export type { ColorwayView, DesignDoc, Edges, PaletteView, Selection };

export type EditorTool =
  | "pencil"
  | "eraser"
  | "fill"
  | "eyedropper"
  | "line"
  | "rect"
  | "ellipse"
  | "gradient"
  | "select"
  | "hand"
  | "mask";

/** Tools that paint colours. The eyedropper switches back to the last one of these. */
const PAINT_TOOLS: ReadonlySet<EditorTool> = new Set<EditorTool>(["pencil", "eraser", "fill", "line", "rect", "ellipse", "gradient"]);
/** Tools whose stroke is a preview from `stroke.base`: each move replaces the last preview. */
const SHAPE_TOOLS: ReadonlySet<EditorTool> = new Set<EditorTool>(["line", "rect", "ellipse", "gradient"]);

/** A palette entry before the reducer gives it a symbol (any symbol on it is replaced). */
export type NewPaletteView = PaletteView extends infer P
  ? P extends PaletteView
    ? Omit<P, "symbol"> & { symbol?: string }
    : never
  : never;

/** A Photo to pattern result at the design's size. `grid` cells index `palette` (EMPTY for none). */
export type PatternResult = { grid: Grid; palette: Extract<NewPaletteView, { kind: "bead" }>[] };
/** "replace": every cell takes the result. "fill": only empty cells do. Locked cells change in neither. */
export type PatternMode = "replace" | "fill";
export type PatternRefusal = "palette-full" | "size";

/**
 * What a gesture with the select tool picks: whole rows, the rectangle between a drag's ends, or every cell of the
 * pressed cell's Palette entry.
 */
export type SelectMode = "rows" | "rect" | "color";

export type { RowRange, SelectOp };

/**
 * The document, and what one doc undo step keeps of it. `palette` and `colorwayName` are the Current colourway's;
 * `colorways` the other ones, empty when there is one Colourway (spec #105, ADR 0008). Symbols are shared and `palette`
 * is their one source: nobody reads those in `colorways`, and a switch puts the current ones on the new Palette.
 */
type DocSnapshot = {
  grid: Grid;
  /**
   * The Fringe length (ADR 0010, #148): the last this many rows of a brick design are Fringe strands; 0 for none and for every
   * other stitch. Part of the document, not of the design's fixed facts, so that a change of it, and a bottom-edge resize that
   * moves it, is one undo step with the grid it goes with.
   */
  fringeRows: number;
  mask: Uint8Array | null;
  palette: PaletteView[];
  colorwayName: string | null;
  colorways: ColorwayView[];
};
/**
 * The Selection a move or a flip left or started from; a move also says which beads its next step takes, and `block` is
 * that Selection's `lastFlip` block, if it has one.
 */
type Landing = Pick<Lift, "selection"> & Partial<Lift> & { block?: FlipBlock };
export type HistoryEntry =
  /** `moved` is set for a move and a flip: Undo and Redo take the Selection back and forth with the beads. */
  | { kind: "cells"; patch: Patch; moved?: { before: Landing; after: Landing } }
  | { kind: "mask"; index: Int32Array; before: Uint8Array; after: Uint8Array }
  /**
   * Palette, symbol and resize changes. `order` is set when entries moved or went (see `remapPalette`): Undo and Redo
   * find a selected colour through it, because a re-assigned symbol makes its entry a new object.
   */
  | { kind: "doc"; before: DocSnapshot; after: DocSnapshot; order?: readonly number[] };

export type EditorState = {
  doc: DocSnapshot;
  /** From the design; never changes. Stringing designs keep one column; resize, paste and repeat follow its rules. */
  stitch: DesignStitch;
  /** From the design; never changes (ADR 0010). Beads picked up together in peyote and brick (1 to 3); 1 for every other stitch. */
  drop: number;
  tool: EditorTool;
  /** The painting tool the eyedropper goes back to (pencil until another one is picked). */
  lastPaintTool: EditorTool;
  /** Active palette index, or -1 when the palette is empty. */
  color: number;
  /** The gradient's second colour as picked, -1 when not set. Read it with gradientColor2, which supplies the default. */
  color2: number;
  /** View setting: mirror copies for pencil, eraser, line, rect and ellipse. Not saved. */
  symmetry: { h: boolean; v: boolean };
  /** View setting: rect and ellipse are filled. Not saved. */
  shapeFilled: boolean;
  /** View setting of the select tool. Not saved. */
  selectMode: SelectMode;
  /** View setting of the select tool: what a gesture without a modifier key does to the Selection. Not saved. */
  selectOp: SelectOp;
  /** The selected cells (ADR 0016), the size of the grid; null for none. Not saved. */
  selection: Selection | null;
  /** What `copy` or `cut` took. The editor's own, never the system clipboard. */
  clipboard: Clipboard | null;
  /** The last flip that landed half a bead off (`flippedOff`): the Selection it left, and the version it made. */
  offFlip: { selection: Selection; version: number } | null;
  /**
   * The block the last flip reflected within, so that flipping the Selection it left flips back, even where that
   * Selection is narrower (a bead stayed). It counts only while the Selection is that one. Undo and Redo bring it back
   * with the Selection (`Landing.block`).
   */
  lastFlip: { selection: Selection; block: FlipBlock } | null;
  /**
   * The last move: the Selection it left and the beads it took there, so the next move takes the same beads and not
   * one that now lies under an empty cell of the Selection. It counts only while the Selection and `grid` are still the
   * ones it left.
   */
  lift: (Lift & { grid: Grid }) | null;
  /**
   * The stroke being drawn: every cell along the drag so far, and what it changed. `base` is the grid when the
   * stroke started (shape previews are painted from it); `from` is the first cell inside the grid, -1 for none yet.
   * For the mask tool `patch` holds mask values (0 free, 1 locked).
   * `selection` is the Selection when the stroke started and `op` what the select tool does to it.
   */
  stroke: { cells: number[]; patch: Patch; base: Grid; from: number; selection: Selection | null; op: SelectOp; move?: MoveStroke } | null;
  /** At most HISTORY_LIMIT entries; the oldest are dropped. */
  undo: HistoryEntry[];
  redo: HistoryEntry[];
  /** +1 on every change to doc. */
  version: number;
  /** The version the server has. */
  savedVersion: number;
  /** The server revision the next save is based on. */
  revision: string;
  /** CSS px per mm, clamped to MIN_ZOOM–MAX_ZOOM. Never saved. */
  zoom: number;
};

/** A select stroke that started on the Selection: what it moves, where that is now, and whether the drag left its cell. */
type MoveStroke = { from: Lift; to: Lift; dragged: boolean };

export type EditorAction =
  /** `op` is the modifier key held with the press; without one the select tool follows `selectOp`. */
  | { type: "strokeStart"; cell: number; op?: SelectOp }
  | { type: "strokeMove"; cell: number }
  | { type: "strokeEnd" }
  /** A second finger landed during a stroke: put back what it changed, no undo entry. */
  | { type: "strokeCancel" }
  | { type: "setTool"; tool: EditorTool }
  | { type: "setColor"; index: number }
  | { type: "setColor2"; index: number }
  | { type: "setSymmetry"; h?: boolean; v?: boolean }
  | { type: "setShapeFilled"; filled: boolean }
  | { type: "addColor"; entry: NewPaletteView }
  | { type: "removeColor"; index: number }
  /** Moves a Palette entry from one place to another (a drag drop, or one keyboard step) as one undo step. */
  | { type: "moveColor"; from: number; to: number }
  /** Replace (a colour): the entry at `index` takes another Bead and keeps its symbol (see `replaceEntry`). */
  | { type: "replaceColor"; index: number; entry: Extract<NewPaletteView, { kind: "bead" }> }
  /** Match to beads: a Replace per row, together one undo step. Each `index` is in the Palette as it is now. */
  | { type: "matchToBeads"; rows: { index: number; entry: Extract<NewPaletteView, { kind: "bead" }> }[] }
  /** Drops every Palette entry that no cell shows (spec #75). */
  | { type: "removeUnused" }
  | { type: "setSymbol"; index: number; symbol: string }
  /** Sorts the Palette as one undo step. */
  | { type: "sortPalette"; by: PaletteSortBy; direction: SortDirection; reassignSymbols: boolean }
  /** Applies a Photo to pattern result as one undo step. */
  | { type: "applyPattern"; mode: PatternMode; pattern: PatternResult }
  /** Makes another Colourway current, named by its stored name (null for the unnamed one). */
  | { type: "switchColorway"; name: string | null }
  /** Adds a Colourway, a copy of the current one, and makes it current. A name the save would refuse does nothing. */
  | { type: "addColorway"; name: string }
  /** Renames the Current colourway. A name, once given, can be changed but not cleared. */
  | { type: "renameColorway"; name: string }
  /** Deletes the Current colourway; the first remaining one in list order becomes current. Never the last one. */
  | { type: "deleteColorway" }
  | { type: "setSelectMode"; mode: SelectMode }
  | { type: "setSelectOp"; op: SelectOp }
  /** Selects the other cells of the grid instead. */
  | { type: "invertSelection" }
  /** Selects the whole rows, or clears the Selection with null (which also ends add and subtract). */
  | { type: "select"; rows: RowRange | null }
  | { type: "copy" }
  /** Copy that also takes the beads off the grid, as one undo step. Locked beads stay and are not taken. */
  | { type: "cut" }
  /** Flips the Selection's beads, and the Selection, within its bounds, as one undo step; nothing when no bead moves. */
  | { type: "flip"; axis: FlipAxis }
  /** `atCol` (default 0) is ignored for copied whole rows, which paste from the first column. */
  | { type: "paste"; atRow: number; atCol?: number }
  /** One allowed step of the Selection's beads (an arrow key): `rows` and `cols` give the direction. */
  | { type: "move"; rows: -1 | 0 | 1; cols: -1 | 0 | 1 }
  | { type: "repeat"; times: number }
  /** Places a Stamp with the pointer on the cell `at`, its colours joining the Palette as needed, as one undo step. */
  | { type: "placeStamp"; stamp: PlacingStamp; at: number }
  | { type: "resize"; edges: Edges }
  /**
   * Sets the Fringe length of a brick design (ADR 0010, #148) as one undo step; 0 for none. The grid gains or loses rows at the
   * bottom by the difference, so the body keeps its rows.
   */
  | { type: "setFringe"; rows: number }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "saved"; version: number; revision: string }
  /** "Keep mine": the next save is based on this revision. */
  | { type: "rebase"; revision: string }
  /** "fit" is a number the component computes with fitZoom (canvas-view.ts). */
  | { type: "zoom"; to: number | "in" | "out" };

export const HISTORY_LIMIT = 100;
/** Placeholder until the editor dispatches the fit zoom on mount (before the first canvas paint). */
export const INITIAL_ZOOM = 8;
/** Zoom in/out steps, CSS px per mm. */
export const ZOOM_STEPS: readonly number[] = [1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64].filter((z) => z >= MIN_ZOOM && z <= MAX_ZOOM);

export function initEditor(design: DesignDoc): EditorState {
  const palette = design.palette.slice();
  const grid = decodeGrid(design.grid, design.cols, design.rows, palette.length) ?? createGrid(design.cols, design.rows);
  return {
    doc: {
      grid,
      fringeRows: fringeRowsOf({ stitch: toDesignStitch(design.stitch), rows: design.rows, fringeRows: design.fringeRows }),
      mask: decodeMask(design.mask, design.cols * design.rows),
      palette,
      colorwayName: design.colorwayName,
      colorways: design.colorways ?? [],
    },
    stitch: toDesignStitch(design.stitch),
    drop: dropOf(toDesignStitch(design.stitch), design.drop),
    tool: "pencil",
    lastPaintTool: "pencil",
    color: palette.length ? 0 : -1,
    color2: -1,
    symmetry: { h: false, v: false },
    shapeFilled: false,
    selectMode: "rows",
    selectOp: "replace",
    selection: null,
    clipboard: null,
    offFlip: null,
    lastFlip: null,
    lift: null,
    stroke: null,
    undo: [],
    redo: [],
    version: 0,
    savedVersion: 0,
    revision: design.revision,
    zoom: INITIAL_ZOOM,
  };
}

/**
 * The row Paste puts the clipboard at; -1 for none (plan §3.15.6). ⌘V / Ctrl+V ("shortcut") uses the keyboard
 * cursor's row, else the selection's top row. The selection bar's button always uses the selection's top row.
 */
export function pasteRow(from: "shortcut" | "button", cursorRow: number | null, selection: RowRange | null): number {
  if (from === "shortcut" && cursorRow != null) return cursorRow;
  return selection ? selection.top : -1;
}

/** version !== savedVersion */
export function isDirty(state: EditorState): boolean {
  return state.version !== state.savedVersion;
}

/** The current grid as the stitch geometry reads it. */
function rulesInput({ stitch, drop, doc }: Pick<EditorState, "stitch" | "drop" | "doc">) {
  return { stitch, drop, cols: doc.grid.cols, rows: doc.grid.rows, fringeRows: doc.fringeRows };
}

/** Why the clipboard may not be pasted with its top-left corner at `at`, or null; null too with nothing copied. */
export function pasteRefusal(state: Pick<EditorState, "stitch" | "drop" | "doc" | "clipboard">, at: Cell) {
  return state.clipboard && clipboardRefusal(rulesInput(state), state.clipboard, at);
}

/** The row (exclusive) a repeat that starts in `row` stops at: a brick body ends where its Fringe starts, the Fringe and every other design at the last row. */
function copyLimit(state: Pick<EditorState, "stitch" | "doc">, row: number): number {
  const { rows } = state.doc.grid;
  const body = rows - fringeRowsOf({ stitch: state.stitch, rows, fringeRows: state.doc.fringeRows });
  return row < body ? body : rows;
}

/** The last rules built, reused while stitch, Drop count, cols and rows stay the same (the reducer asks on every fill). */
let rulesMemo: { drop: number; fringeRows: number | undefined; rules: StitchRules } | null = null;

/** The stitch's grid rules for the current grid size, Drop count and Fringe (plan beadbrush-parity-phase-3a §3.5; spec #137). */
export function rulesFor(state: Pick<EditorState, "stitch" | "drop" | "doc">): StitchRules {
  const { stitch, drop } = state;
  const { fringeRows } = state.doc;
  const { cols, rows } = state.doc.grid;
  const m = rulesMemo;
  if (m && m.drop === drop && m.fringeRows === fringeRows && m.rules.stitch === stitch && m.rules.cols === cols && m.rules.rows === rows)
    return m.rules;
  const rules = stitchRules({ stitch, cols, rows, drop, fringeRows });
  rulesMemo = { drop, fringeRows, rules };
  return rules;
}

/** Fill's neighbour table for the last (stitch, drop, cols, rows), built once like `rulesMemo` (plan 3a §7, P4). */
let tableMemo: {
  stitch: EditorState["stitch"];
  drop: number;
  fringeRows: number | undefined;
  cols: number;
  rows: number;
  table: Int32Array | null;
} | null = null;

/** Peyote and brick: the cached neighbour table for the current grid size; null for loom and stringing. */
function neighbourTableFor(state: Pick<EditorState, "stitch" | "drop" | "doc">): Int32Array | null {
  const { stitch, drop } = state;
  const { fringeRows } = state.doc;
  const { cols, rows } = state.doc.grid;
  const m = tableMemo;
  if (m && m.stitch === stitch && m.drop === drop && m.fringeRows === fringeRows && m.cols === cols && m.rows === rows) return m.table;
  tableMemo = { stitch, drop, fringeRows, cols, rows, table: neighbourTable({ stitch, cols, rows, drop, fringeRows }) };
  return tableMemo.table;
}

const isCellOf = (grid: Grid, cell: number) => Number.isInteger(cell) && cell >= 0 && cell < grid.cells.length;
const rowOf = (grid: Grid, cell: number) => Math.floor(cell / grid.cols);

/** The block a flip of this Selection reflects within, when the last flip left it. */
const blockOf = (state: Pick<EditorState, "lastFlip">, selection: Selection) =>
  state.lastFlip?.selection === selection ? state.lastFlip.block : undefined;

/** The flip of the Selection along `axis`, within the block of the flip that left it, if one did. */
function flipSelection(
  state: Pick<EditorState, "stitch" | "drop" | "doc" | "selection" | "lastFlip">,
  selection: Selection,
  axis: FlipAxis,
) {
  return flip(rulesInput(state), state.doc.grid, selection, state.doc.mask, axis, blockOf(state, selection));
}

/** Why the Selection may not be flipped along `axis`, or null; null too with no Selection. */
export function flipRefusal(state: Pick<EditorState, "stitch" | "drop" | "doc" | "selection" | "lastFlip">, axis: FlipAxis) {
  if (!state.selection) return null;
  const result = flipSelection(state, state.selection, axis);
  return "refusal" in result ? result.refusal : null;
}

/** True right after a flip that landed half a bead off, until the grid or the Selection changes. */
export function flippedOff(state: Pick<EditorState, "offFlip" | "selection" | "version">): boolean {
  return state.offFlip?.version === state.version && state.offFlip.selection === state.selection;
}

/** A mask with nothing locked is null, so undo gives back exactly what was there. */
function normMask(mask: Uint8Array | null): Uint8Array | null {
  return mask && mask.some((v) => v !== 0) ? mask : null;
}

function pushHistory(state: EditorState, entry: HistoryEntry): EditorState {
  const undo = state.undo.length >= HISTORY_LIMIT ? state.undo.slice(state.undo.length - HISTORY_LIMIT + 1) : state.undo.slice();
  undo.push(entry);
  return { ...state, undo, redo: [] };
}

/** A one-shot change to the cells (fill, cut, paste, repeat): one undo entry, nothing when the patch is empty. */
function commitCells(state: EditorState, patch: Patch, moved?: { before: Landing; after: Landing }): EditorState {
  if (patch.index.length === 0) return state;
  const next = { ...state, doc: { ...state.doc, grid: applyPatch(state.doc.grid, patch, "forward") }, version: state.version + 1 };
  return pushHistory(next, { kind: "cells", patch, moved });
}

/** A new mask with the patch's mask values applied forward or back. */
function applyMaskValues(mask: Uint8Array | null, cells: number, index: ArrayLike<number>, values: ArrayLike<number>): Uint8Array | null {
  const out = mask ? mask.slice() : new Uint8Array(cells);
  for (let k = 0; k < index.length; k++) out[index[k]] = values[k] ? 1 : 0;
  return normMask(out);
}

/** Pencil and eraser: paints `cells` into the running stroke. */
function paintStroke(state: EditorState, cells: number[]): EditorState {
  const stroke = state.stroke!;
  const op: ToolOp = state.tool === "pencil" ? { tool: "pencil", cells, color: state.color } : { tool: "eraser", cells };
  const patch = applyTool(state.doc.grid, op, { mask: state.doc.mask, symmetry: state.symmetry });
  const nextStroke = { ...stroke, cells: stroke.cells.concat(cells), patch: concatPatches(stroke.patch, patch) };
  if (patch.index.length === 0) return { ...state, stroke: nextStroke };
  return {
    ...state,
    doc: { ...state.doc, grid: applyPatch(state.doc.grid, patch, "forward") },
    stroke: nextStroke,
    version: state.version + 1,
  };
}

/**
 * Mask tool: locks (or frees) `cells` in the running stroke. The first cell the stroke reaches decides: a free
 * cell locks, a locked one frees. Each cell is recorded once (a changed cell already has the target value).
 */
function maskStroke(state: EditorState, cells: number[]): EditorState {
  const stroke = state.stroke!;
  const { grid, mask } = state.doc;
  const at = (i: number) => (mask ? mask[i] : 0);
  const target = stroke.patch.index.length ? stroke.patch.after[0] : cells.length && at(cells[0]) ? 0 : 1;
  const index: number[] = [];
  const seen = new Set<number>();
  for (const i of cells) {
    if (!isCellOf(grid, i) || seen.has(i)) continue;
    seen.add(i);
    if (at(i) !== target) index.push(i);
  }
  const nextStroke = { ...stroke, cells: stroke.cells.concat(cells) };
  if (index.length === 0) return { ...state, stroke: nextStroke };
  const patch: Patch = {
    index: Int32Array.from(index),
    before: Int8Array.from(index, (i) => at(i)),
    after: new Int8Array(index.length).fill(target),
  };
  return {
    ...state,
    doc: { ...state.doc, mask: applyMaskValues(mask, grid.cells.length, patch.index, patch.after) },
    stroke: { ...nextStroke, patch: concatPatches(stroke.patch, patch) },
    version: state.version + 1,
  };
}

/**
 * The colour the gradient ends with: the picked `color2`, else the palette colour after the active one (wrapping
 * around). -1 with fewer than two colours: then the gradient cannot paint.
 */
export function gradientColor2(state: Pick<EditorState, "color" | "color2" | "doc">): number {
  const n = state.doc.palette.length;
  if (n < 2) return -1;
  const { color, color2 } = state;
  if (Number.isInteger(color2) && color2 >= 0 && color2 < n) return color2;
  return color >= 0 ? (color + 1) % n : -1;
}

/** Line, rect, ellipse, gradient: the patch from `base` for the shape from `from` to `cell`, or null when the tool cannot paint. */
function shapeOp(state: EditorState, from: number, cell: number): ToolOp | null {
  const { tool, color, shapeFilled } = state;
  if (tool === "gradient") {
    const color2 = gradientColor2(state);
    return color >= 0 && color2 >= 0 ? { tool, from, to: cell, colors: [color, color2] } : null;
  }
  if (tool === "line" || tool === "rect" || tool === "ellipse")
    return color >= 0 ? { tool, from, to: cell, color, filled: shapeFilled } : null;
  return null;
}

/** Replaces the running shape preview with the shape from `stroke.from` to `cell`. */
function previewShape(state: EditorState, cell: number): EditorState {
  const stroke = state.stroke!;
  const from = stroke.from >= 0 ? stroke.from : cell;
  const op = shapeOp(state, from, cell);
  if (!op) return state;
  const patch = applyTool(stroke.base, op, { mask: state.doc.mask, symmetry: state.symmetry });
  const changed = patch.index.length > 0 || stroke.patch.index.length > 0;
  return {
    ...state,
    doc: changed ? { ...state.doc, grid: applyPatch(stroke.base, patch, "forward") } : state.doc,
    stroke: { ...stroke, from, cells: [from, cell], patch },
    version: changed ? state.version + 1 : state.version,
  };
}

/**
 * Select: what the stroke picks (the rows or the rectangle between its first cell and `cell`, or the first cell's
 * colour), alone, added to the Selection the stroke started from or taken out of it.
 */
function selectCells(state: EditorState, cell: number): EditorState {
  const stroke = state.stroke!;
  const from = stroke.from >= 0 ? stroke.from : cell;
  const { grid } = state.doc;
  const picked =
    state.selectMode === "color"
      ? colorSelection(grid.cells, grid.cells[from])
      : state.selectMode === "rect"
        ? rectSelection(grid.cols, grid.rows, from, cell)
        : rowsSelection(grid.cols, grid.rows, rowOf(grid, from), rowOf(grid, cell));
  const next = combineSelection(stroke.selection, picked, stroke.op);
  // The canvas caches the outline per mask: a drag within the picked rows must not build it again.
  const selection = state.selection && next && sameSelection(state.selection, next) ? state.selection : next;
  return { ...state, selection, stroke: { ...stroke, from, cells: [from, cell] } };
}

/** What a move of the Selection would take: the beads of the last move while nothing changed, else every selected one. */
function liftOf(state: EditorState): Lift | null {
  const { selection, lift } = state;
  const { grid, mask } = state.doc;
  if (!selection) return null;
  const last = lift && lift.selection === selection && lift.grid === grid ? lift.beads : selection;
  const beads = movableBeads(grid, last, mask);
  return beads && { selection, beads };
}

/**
 * Whether the arrow keys move the Selection: it holds a bead a move would take, and the choice is New selection. With Add
 * or Subtract on they stay the cursor's, which is how the keyboard builds a Selection.
 */
export function canMove(state: EditorState): boolean {
  return state.selectOp === "replace" && liftOf(state) !== null;
}

/** One arrow key: one allowed step, one undo entry; nothing at an edge, at the Fringe or before a Locked cell. */
function moveSelection(state: EditorState, direction: Shift): EditorState {
  const from = !state.stroke && canMove(state) ? liftOf(state) : null;
  if (!from) return state;
  const { grid, mask } = state.doc;
  const input = rulesInput(state);
  const shift = allowedShift(input, from, stepShift(input, from.beads, direction));
  const moved = (shift.rows || shift.cols) && moveLift(grid, from, mask, shift);
  if (!moved) return state;
  const next = commitCells(state, moved.patch, { before: { ...from, block: blockOf(state, from.selection) }, after: moved.lift });
  return { ...next, selection: moved.lift.selection, lift: { ...moved.lift, grid: next.doc.grid } };
}

/**
 * Drag of the Selection to `cell`: the beads move from where the stroke found them, by the distance dragged. A place
 * where a bead would land on a Locked cell is passed over: the Selection stays where it was until the drag leaves it.
 */
function dragSelection(state: EditorState, cell: number): EditorState {
  const stroke = state.stroke!;
  const move = stroke.move!;
  const { from } = stroke;
  const { mask } = state.doc;
  const { cols } = stroke.base;
  const asked = { rows: Math.floor(cell / cols) - Math.floor(from / cols), cols: (cell % cols) - (from % cols) };
  const shift = allowedShift(rulesInput(state), move.from, asked);
  const stay = { ...state, stroke: { ...stroke, cells: [from, cell], move: { ...move, dragged: true } } };
  const home = !shift.rows && !shift.cols;
  const moved = home ? { patch: EMPTY_PATCH, lift: move.from } : moveLift(stroke.base, move.from, mask, shift);
  if (!moved || sameSelection(moved.lift.selection, move.to.selection)) return stay;
  return {
    ...stay,
    // Back where it started, the grid is the same object as before: the last move still counts (`liftOf`).
    doc: { ...state.doc, grid: home ? stroke.base : applyPatch(stroke.base, moved.patch, "forward") },
    selection: moved.lift.selection,
    stroke: { ...stay.stroke, patch: moved.patch, move: { ...move, to: moved.lift, dragged: true } },
    version: state.version + 1,
  };
}

function endStroke(state: EditorState): EditorState {
  const stroke = state.stroke;
  if (!stroke) return state;
  const { patch, move } = stroke;
  const done = { ...state, stroke: null };
  // A press on the Selection that never left its cell is not a move: it selects there, as any press does.
  if (move && !move.dragged) return { ...selectCells(state, stroke.from), stroke: null };
  if (patch.index.length === 0) return done;
  if (move) {
    const next = pushHistory(done, {
      kind: "cells",
      patch,
      moved: { before: { ...move.from, block: blockOf(state, move.from.selection) }, after: move.to },
    });
    return { ...next, lift: { ...move.to, grid: next.doc.grid } };
  }
  if (state.tool === "mask") {
    return pushHistory(done, {
      kind: "mask",
      index: patch.index,
      before: Uint8Array.from(patch.before),
      after: Uint8Array.from(patch.after),
    });
  }
  return pushHistory(done, { kind: "cells", patch });
}

/**
 * Puts back every cell (or mask cell) the running stroke changed, and the Selection a select stroke started from.
 * No undo entry; `version` goes up when the document changed.
 */
function cancelStroke(state: EditorState): EditorState {
  const stroke = state.stroke;
  if (!stroke) return state;
  const done = { ...state, stroke: null, selection: state.tool === "select" ? stroke.selection : state.selection };
  if (stroke.patch.index.length === 0) return done;
  const { grid, mask } = state.doc;
  if (stroke.move) return { ...done, doc: { ...state.doc, grid: stroke.base }, version: state.version + 1 };
  const doc =
    state.tool === "mask"
      ? { ...state.doc, mask: applyMaskValues(mask, grid.cells.length, stroke.patch.index, stroke.patch.before) }
      : { ...state.doc, grid: applyPatch(grid, stroke.patch, "back") };
  return { ...done, doc, version: state.version + 1 };
}

/** Puts a snapshot in place. The colour indices are kept in range; the selection goes when the size changed. */
function withDoc(state: EditorState, snap: DocSnapshot): EditorState {
  const n = snap.palette.length;
  const color = n === 0 ? -1 : Math.min(Math.max(state.color, 0), n - 1);
  const color2 = state.color2 < n ? state.color2 : -1;
  const sameSize = snap.grid.cols === state.doc.grid.cols && snap.grid.rows === state.doc.grid.rows;
  return {
    ...state,
    doc: snap,
    color,
    color2,
    selection: sameSize ? state.selection : null,
  };
}

/** A doc change (palette, symbol, resize): one undo entry, and the clipboard is cleared (it stores palette numbers). */
function commitDoc(state: EditorState, after: DocSnapshot, over: Partial<EditorState> = {}, order?: readonly number[]): EditorState {
  const before = state.doc;
  const next = { ...withDoc(state, after), ...over, clipboard: null, version: state.version + 1 };
  return pushHistory(next, { kind: "doc", before, after, order });
}

/** The stored names of the Colourways that have one, the current one's among them when `current` says so. */
const colorwayNames = (doc: DocSnapshot, current: boolean) =>
  [...(current ? [doc.colorwayName] : []), ...doc.colorways.map((c) => c.name)].filter((name) => name != null);

/** The other Colourways with the same change to their Palettes: every Palette keeps the same places (spec #105). */
const inEveryColorway = (doc: DocSnapshot, change: (palette: PaletteView[]) => PaletteView[]): ColorwayView[] =>
  doc.colorways.map((c) => ({ name: c.name, palette: change(c.palette) }));

/** `target`, one of `colorways`, as the Current colourway's two fields; `kept` are the other ones from then on. */
function makeCurrent(doc: DocSnapshot, target: ColorwayView, kept: ColorwayView[]) {
  return { palette: withSymbols(target.palette, doc.palette), colorwayName: target.name, colorways: kept };
}

/** A change of which Colourways there are, or of a name. No Palette place moves, so the selected colours stay put. */
function commitColorways(state: EditorState, change: Pick<DocSnapshot, "palette" | "colorwayName" | "colorways">): EditorState {
  return commitDoc(state, { ...state.doc, ...change }, {}, [...change.palette.keys()]);
}

/** The Palette of a Colourway that becomes current, with the shared symbols: those of the Palette it takes over from. */
function withSymbols(palette: PaletteView[], from: PaletteView[]): PaletteView[] {
  return palette.map((p, i) => (p.symbol === from[i].symbol ? p : ({ ...p, symbol: from[i].symbol } as PaletteView)));
}

/**
 * Puts every Colourway's Palette in `order` (`remapPalette`: cells and selected colours follow their entries) and,
 * when asked, gives the symbols out again. The same state when that changes nothing.
 */
function commitOrder(state: EditorState, order: readonly number[], reassignSymbols = false): EditorState {
  const { color, color2, ...after } = remapPalette({ ...state.doc, color: state.color, color2: state.color2 }, order);
  const doc = {
    ...state.doc,
    ...after,
    palette: reassignSymbols ? symbolsInOrder(after.palette) : after.palette,
    colorways: inEveryColorway(state.doc, (other) => order.map((from) => other[from])),
  };
  // Unmoved, unchanged entries are the same objects: then the cells are the same too, and there is nothing to undo.
  return sameDoc(state.doc, doc) ? state : commitDoc(state, doc, { color, color2 }, order);
}

/**
 * A Replace per row, as one doc change to the Current colourway; entries join only while it is the one Colourway. Each
 * `index` names an entry of the Palette as it is before the first row; a merge moves later entries down, so each row's
 * entry is found again by identity. A row whose entry is not there, or already has that Bead, is skipped; the same
 * state when no row applies.
 */
function replaceColors(state: EditorState, rows: Extract<EditorAction, { type: "matchToBeads" }>["rows"]): EditorState {
  if (state.stroke) return state;
  const original = state.doc.palette;
  const join = replaceJoinsEntries(state.doc);
  const start = { grid: state.doc.grid, palette: original, color: state.color, color2: state.color2 };
  let next = start;
  for (const { index, entry } of rows) {
    const target = original[index];
    const k = target ? next.palette.indexOf(target) : -1;
    if (k < 0) continue;
    const bead = { ...entry, symbol: target.symbol } as Extract<PaletteView, { kind: "bead" }>;
    next = replaceEntry(next, k, bead, join) ?? next;
  }
  if (next === start) return state;
  // The mask is untouched: Locked cells change with their entry and stay locked.
  const { color, color2, ...after } = next;
  return commitDoc(state, { ...state.doc, ...after }, { color, color2 });
}

/** Same cells and the same palette entries (applying a pattern keeps the size and the mask). */
const sameDoc = (a: DocSnapshot, b: DocSnapshot) =>
  a.palette.length === b.palette.length &&
  a.palette.every((p, i) => p === b.palette[i]) &&
  a.grid.cells.every((v, i) => v === b.grid.cells[i]);

/** `moved` maps an old palette index to its new one; a dropped entry is not in it. */
type PatternPlan = { refusal: PatternRefusal } | { refusal: null; doc: DocSnapshot; moved: Map<number, number> };

/** The document after a Photo to pattern result is applied, or why it cannot be. */
function planPattern(state: Pick<EditorState, "doc">, mode: PatternMode, pattern: PatternResult): PatternPlan {
  const { grid, mask, palette } = state.doc;
  if (pattern.grid.cols !== grid.cols || pattern.grid.rows !== grid.rows) return { refusal: "size" };
  const takesResult = (old: number, i: number) => !(mask?.[i] || (mode === "fill" && old !== EMPTY));
  // The result's Beads that some cell takes; one that lands only on Locked or drawn cells is not added.
  const landed = new Set<number>();
  grid.cells.forEach((old, i) => {
    if (takesResult(old, i)) landed.add(pattern.grid.cells[i]);
  });
  // At most 62 old entries and 62 new ones, so a merged index still fits an Int8Array cell.
  const merged: NewPaletteView[] = palette.slice();
  const indexOf = pattern.palette.map((entry, v) => {
    const same = merged.findIndex((p) => p.kind === "bead" && p.beadId === entry.beadId);
    if (same >= 0) return same;
    return landed.has(v) ? merged.push(entry) - 1 : EMPTY;
  });
  const cells = grid.cells.map((old, i) => {
    if (!takesResult(old, i)) return old;
    const v = pattern.grid.cells[i];
    return v === EMPTY ? EMPTY : indexOf[v];
  });

  // Past the palette's size, entries no cell uses go (a Locked cell's entry is used, so it stays).
  let kept = merged.map((_, i) => i);
  if (merged.length > MAX_COLORS) {
    const counts = countColors({ ...grid, cells }, merged.length);
    kept = kept.filter((i) => counts[i] > 0);
    if (kept.length > MAX_COLORS) return { refusal: "palette-full" };
  }
  // Old entries keep their symbols; new ones take the first free ones.
  const taken = kept.flatMap((i) => (i < palette.length ? [palette[i].symbol] : []));
  const nextPalette = kept.map((i) => {
    if (i < palette.length) return palette[i];
    const symbol = nextSymbol(taken)!;
    taken.push(symbol);
    return { ...merged[i], symbol } as PaletteView;
  });
  const moved = new Map(kept.map((i, n) => [i, n]));
  const nextCells = cells.map((v) => (v === EMPTY ? EMPTY : moved.get(v)!));
  // The other Colourways take the same places; a new one gets the new entry itself.
  const colorways = inEveryColorway(state.doc, (other) => kept.map((i, n) => (i < palette.length ? other[i] : nextPalette[n])));
  return { refusal: null, doc: { ...state.doc, grid: { ...grid, cells: nextCells }, palette: nextPalette, colorways }, moved };
}

/**
 * Why `applyPattern` would refuse this result, or null. "palette-full": the cells would still need more than 62
 * colours. "size": the result is not the design's size. The reducer returns the same state on a refusal, so ask this
 * before dispatching to tell the user.
 */
export function patternRefusal(state: Pick<EditorState, "doc">, mode: PatternMode, pattern: PatternResult): PatternRefusal | null {
  return planPattern(state, mode, pattern).refusal;
}

function applyEntry(state: EditorState, entry: HistoryEntry, direction: "forward" | "back"): EditorState {
  if (entry.kind === "cells") {
    const grid = applyPatch(state.doc.grid, entry.patch, direction);
    const next = { ...state, doc: { ...state.doc, grid } };
    const { moved } = entry;
    if (!moved) return next;
    const [left, back] = direction === "forward" ? [moved.before, moved.after] : [moved.after, moved.before];
    // Only the Selection the move or flip left, or an equal one, goes back with the beads: a later choice stays.
    if (!state.selection || !sameSelection(state.selection, left.selection)) return next;
    const lift = back.beads ? { selection: back.selection, beads: back.beads, grid } : next.lift;
    const lastFlip = back.block ? { selection: back.selection, block: back.block } : next.lastFlip;
    return { ...next, selection: back.selection, lift, lastFlip };
  }
  if (entry.kind === "mask") {
    const values = direction === "forward" ? entry.after : entry.before;
    return { ...state, doc: { ...state.doc, mask: applyMaskValues(state.doc.mask, state.doc.grid.cells.length, entry.index, values) } };
  }
  const snap = direction === "back" ? entry.before : entry.after;
  const next = withDoc(state, snap);
  // A selected colour follows its entry to its place in the restored Palette (Undo of a reorder keeps the colour).
  const { order } = entry;
  const follow = (index: number, otherwise: number) => {
    // `order[new] = old`. Without one, entries that stayed are still the same objects.
    const at = !order ? snap.palette.indexOf(state.doc.palette[index]) : direction === "back" ? (order[index] ?? -1) : order.indexOf(index);
    return at < 0 ? otherwise : at;
  };
  return { ...next, color: follow(state.color, next.color), color2: follow(state.color2, next.color2), clipboard: null };
}

function zoomStep(z: number, dir: "in" | "out"): number {
  const eps = 1e-6;
  if (dir === "in") return ZOOM_STEPS.find((s) => s > z + eps) ?? MAX_ZOOM;
  return [...ZOOM_STEPS].reverse().find((s) => s < z - eps) ?? MIN_ZOOM;
}

function startStroke(state: EditorState, cell: number, op?: SelectOp): EditorState {
  const base = endStroke(state);
  const { tool, doc } = base;
  const inGrid = isCellOf(doc.grid, cell);

  // One-shot tools act on the press; move and end do nothing.
  if (tool === "hand") return base;
  if (tool === "eyedropper") {
    if (!inGrid) return base;
    const v = eyedropper(doc.grid, cell);
    if (v === EMPTY || v >= doc.palette.length) return base;
    return { ...base, color: v, tool: base.lastPaintTool };
  }
  if (tool === "fill") {
    if (!inGrid || base.color < 0) return base;
    // Fill follows touching beads: 6 neighbours on peyote and brick (from the cached table), 4 on loom (plan §3.5).
    const { forEachNeighbour } = rulesFor(base);
    const table = neighbourTableFor(base);
    return commitCells(
      base,
      applyTool(
        doc.grid,
        { tool: "fill", at: cell, color: base.color },
        { mask: doc.mask, neighbours: forEachNeighbour, neighbourTable: table ? { table, stride: NEIGHBOUR_STRIDE } : undefined },
      ),
    );
  }

  // Tools that need a colour start no stroke without one.
  if (tool === "pencil" && base.color < 0) return base; // empty palette: nothing to paint with
  if (SHAPE_TOOLS.has(tool) && !shapeOp(base, 0, 0)) return base;

  const started: EditorState = {
    ...base,
    stroke: { cells: [], patch: EMPTY_PATCH, base: doc.grid, from: inGrid ? cell : -1, selection: base.selection, op: op ?? base.selectOp },
  };
  // A press outside the grid (the frame's padding) still starts the stroke: it paints from the first
  // cell the pointer enters. Ended without entering one, it leaves no undo entry (endStroke).
  if (!inGrid) return started;
  if (tool === "select") {
    // Shift, Alt, Add and Subtract change the Selection; only a plain press on it takes it along.
    const from = started.stroke!.op === "replace" && base.selection?.[cell] ? liftOf(base) : null;
    return from ? { ...started, stroke: { ...started.stroke!, move: { from, to: from, dragged: false } } } : selectCells(started, cell);
  }
  if (tool === "mask") return maskStroke(started, [cell]);
  if (SHAPE_TOOLS.has(tool)) return previewShape(started, cell);
  return paintStroke(started, [cell]);
}

function moveStroke(state: EditorState, cell: number): EditorState {
  const stroke = state.stroke;
  if (!stroke || !isCellOf(state.doc.grid, cell)) return state;
  const last = stroke.cells[stroke.cells.length - 1];
  if (last === cell) return state;
  const { tool } = state;
  // A stroke that moves the Selection is dragged; in Colour mode the first cell decides what is picked.
  if (tool === "select") {
    if (stroke.move) return dragSelection(state, cell);
    return state.selectMode === "color" && stroke.from >= 0 ? state : selectCells(state, cell);
  }
  if (SHAPE_TOOLS.has(tool)) return previewShape(state, cell);
  // Fill the gap of a fast drag (the first cell of the line is already painted).
  const path = last == null ? [cell] : cellsBetween(state.doc.grid.cols, last, cell).slice(1);
  return tool === "mask" ? maskStroke(state, path) : paintStroke(state, path);
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const next = reduce(state, action);
  // Once a Selection is gone, or a select stroke ends with none, add and subtract end too: subtracting from nothing
  // would make every press select nothing, with no selection bar to say why. Not mid-stroke: a drag may come back.
  // A cancelled stroke (a pinch or pan) puts the Selection back, so only one it started with can be lost.
  const had =
    action.type === "strokeCancel"
      ? state.stroke?.selection
      : (state.selection ?? state.stroke?.selection ?? (state.tool === "select" && state.stroke));
  return had && !next.selection && !next.stroke && next.selectOp !== "replace" ? { ...next, selectOp: "replace" } : next;
}

function reduce(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "strokeStart":
      return startStroke(state, action.cell, action.op);
    case "strokeMove":
      return moveStroke(state, action.cell);
    case "strokeEnd":
      return endStroke(state);
    case "strokeCancel":
      return cancelStroke(state);
    case "setTool": {
      if (state.tool === action.tool) return state;
      const base = endStroke(state);
      return { ...base, tool: action.tool, lastPaintTool: PAINT_TOOLS.has(action.tool) ? action.tool : base.lastPaintTool };
    }
    case "setColor": {
      const n = state.doc.palette.length;
      if (!(Number.isInteger(action.index) && action.index >= 0 && action.index < n)) return state;
      return { ...state, color: action.index };
    }
    case "setColor2": {
      const n = state.doc.palette.length;
      if (!(Number.isInteger(action.index) && action.index >= 0 && action.index < n)) return state;
      return state.color2 === action.index ? state : { ...state, color2: action.index };
    }
    case "setSymmetry": {
      const h = action.h ?? state.symmetry.h;
      const v = action.v ?? state.symmetry.v;
      return h === state.symmetry.h && v === state.symmetry.v ? state : { ...state, symmetry: { h, v } };
    }
    case "setShapeFilled":
      return state.shapeFilled === action.filled ? state : { ...state, shapeFilled: action.filled };
    case "addColor": {
      if (state.stroke) return state;
      const { palette } = state.doc;
      const e = action.entry;
      if (palette.length >= MAX_COLORS) return state;
      if (e.kind === "bead" && palette.some((p) => p.kind === "bead" && p.beadId === e.beadId)) return state;
      const symbol = nextSymbol(palette.map((p) => p.symbol));
      if (!symbol) return state;
      const added = { ...e, symbol } as PaletteView;
      const nextPalette = [...palette, added];
      return commitDoc(
        state,
        { ...state.doc, palette: nextPalette, colorways: inEveryColorway(state.doc, (other) => [...other, added]) },
        { color: nextPalette.length - 1, tool: "pencil", lastPaintTool: "pencil" },
      );
    }
    case "removeColor": {
      if (state.stroke) return state;
      const { palette } = state.doc;
      const k = action.index;
      if (!(Number.isInteger(k) && k >= 0 && k < palette.length)) return state;
      // A removed second colour is unset, so the gradient falls back to its default (gradientColor2).
      return commitOrder(
        state,
        [...palette.keys()].filter((i) => i !== k),
      );
    }
    case "moveColor": {
      if (state.stroke) return state;
      const { palette } = state.doc;
      const { from, to } = action;
      const inPalette = (i: number) => Number.isInteger(i) && i >= 0 && i < palette.length;
      if (!inPalette(from) || !inPalette(to) || from === to) return state;
      const order = [...palette.keys()].filter((i) => i !== from);
      order.splice(to, 0, from);
      return commitOrder(state, order);
    }
    case "replaceColor":
      return replaceColors(state, [action]);
    case "matchToBeads":
      return replaceColors(state, action.rows);
    case "sortPalette": {
      if (state.stroke) return state;
      const { grid, palette } = state.doc;
      // The same counts `designStats` shows in the panels.
      const order = paletteOrder(palette, countColors(grid, palette.length), action.by, action.direction);
      return commitOrder(state, order, action.reassignSymbols);
    }
    case "removeUnused": {
      if (state.stroke) return state;
      const counts = countColors(state.doc.grid, state.doc.palette.length);
      return commitOrder(
        state,
        [...counts.keys()].filter((i) => counts[i] > 0),
      );
    }
    case "applyPattern": {
      if (state.stroke) return state;
      const plan = planPattern(state, action.mode, action.pattern);
      if (plan.refusal || sameDoc(state.doc, plan.doc)) return state;
      const color = plan.moved.get(state.color) ?? (plan.doc.palette.length ? 0 : -1);
      return commitDoc(state, plan.doc, { color, color2: plan.moved.get(state.color2) ?? -1 });
    }
    case "setSymbol": {
      if (state.stroke) return state;
      const { palette } = state.doc;
      const k = action.index;
      if (!(Number.isInteger(k) && k >= 0 && k < palette.length)) return state;
      if (!isSymbol(action.symbol) || palette[k].symbol === action.symbol) return state;
      if (palette.some((p, i) => i !== k && p.symbol === action.symbol)) return state;
      const nextPalette = palette.map((p, i) => (i === k ? ({ ...p, symbol: action.symbol } as PaletteView) : p));
      return commitDoc(state, { ...state.doc, palette: nextPalette });
    }
    case "switchColorway": {
      if (state.stroke) return state;
      const { palette, colorwayName, colorways } = state.doc;
      const target = colorways.find((c) => c.name === action.name);
      if (!target) return state;
      const kept = colorways.map((c) => (c === target ? { name: colorwayName, palette } : c));
      return commitColorways(state, makeCurrent(state.doc, target, kept));
    }
    case "addColorway": {
      const { palette, colorwayName, colorways } = state.doc;
      if (state.stroke || colorways.length >= MAX_COLORWAYS - 1) return state;
      if (colourwayNameError(action.name, colorwayNames(state.doc, true))) return state;
      return commitColorways(state, {
        palette,
        colorwayName: cleanColourwayName(action.name),
        colorways: [...colorways, { name: colorwayName, palette }],
      });
    }
    case "renameColorway": {
      const name = cleanColourwayName(action.name);
      const { palette, colorwayName, colorways } = state.doc;
      if (state.stroke || name === colorwayName || colourwayNameError(name, colorwayNames(state.doc, false))) return state;
      return commitColorways(state, { palette, colorwayName: name, colorways });
    }
    case "deleteColorway": {
      const { colorways } = state.doc;
      const [next] = orderColourways(colorways);
      if (state.stroke || !next) return state;
      const kept = colorways.filter((c) => c !== next);
      return commitColorways(state, makeCurrent(state.doc, next, kept));
    }
    case "setSelectMode":
      return state.selectMode === action.mode ? state : { ...endStroke(state), selectMode: action.mode };
    case "setSelectOp":
      return state.selectOp === action.op ? state : { ...endStroke(state), selectOp: action.op };
    case "invertSelection":
      if (state.stroke) return state;
      return { ...state, selection: invertSelection(state.selection, state.doc.grid.cells.length) };
    case "select": {
      const r = action.rows;
      if (r === null)
        return state.selection === null && state.selectOp === "replace" ? state : { ...state, selection: null, selectOp: "replace" };
      const { cols, rows } = state.doc.grid;
      const ok = (v: number) => Number.isInteger(v) && v >= 0 && v < rows;
      if (!ok(r.top) || !ok(r.bottom)) return state;
      return { ...state, selection: rowsSelection(cols, rows, r.top, r.bottom) };
    }
    case "copy": {
      const clipboard = state.selection && copyCells(state.doc.grid, state.selection);
      return clipboard ? { ...state, clipboard } : state;
    }
    case "cut": {
      const { grid, mask } = state.doc;
      const cut = !state.stroke && state.selection ? cutCells(grid, state.selection, mask) : null;
      return cut ? commitCells({ ...state, clipboard: cut.clipboard }, cut.patch) : state;
    }
    case "flip": {
      if (state.stroke || !state.selection) return state;
      const result = flipSelection(state, state.selection, action.axis);
      // No bead moves: nothing happens, so the Selection stays as it is too.
      if ("refusal" in result || !result.patch.index.length) return state;
      const selection = sameSelection(state.selection, result.selection) ? state.selection : result.selection;
      const { block } = result;
      const done = commitCells({ ...state, selection }, result.patch, {
        before: { selection: state.selection, block },
        after: { selection, block },
      });
      const flipped = { ...done, lastFlip: { selection, block } };
      return result.halfBeadOff ? { ...flipped, offFlip: { selection, version: done.version } } : flipped;
    }
    case "paste": {
      const { clipboard } = state;
      const { grid, mask } = state.doc;
      const at = { row: action.atRow, col: action.atCol ?? 0 };
      const inGrid = (v: number, n: number) => Number.isInteger(v) && v >= 0 && v < n;
      if (state.stroke || !clipboard || !inGrid(at.row, grid.rows) || !inGrid(at.col, grid.cols)) return state;
      return commitCells(state, pastePatch(rulesInput(state), grid, clipboard, at, mask));
    }
    case "move":
      return moveSelection(state, action);
    case "repeat": {
      const sel = describeSelection(state.selection, state.doc.grid.cols)?.rows;
      if (state.stroke || !sel) return state;
      // Every copy is shifted by a multiple of the selection height h, so h decides; the copies stop where the selection's side ends.
      if (!rulesFor(state).rowShiftAllowed(sel.bottom - sel.top + 1, sel)) return state;
      const { grid, mask } = state.doc;
      const until = copyLimit(state, sel.top);
      return commitCells(state, applyTool(grid, { tool: "repeat", block: sel, times: action.times, until }, { mask }));
    }
    case "placeStamp": {
      if (state.stroke) return state;
      const plan = planStamp(state, action.stamp, action.at);
      if (plan.refusal !== undefined) return state;
      const { patch, added } = plan;
      if (!added.length) return commitCells(state, patch);
      // New entries go on the end of every Colourway's Palette: one doc change with the beads that use them.
      return commitDoc(state, {
        ...state.doc,
        grid: applyPatch(state.doc.grid, patch, "forward"),
        palette: [...state.doc.palette, ...added],
        colorways: inEveryColorway(state.doc, (other) => [...other, ...added]),
      });
    }
    case "resize": {
      if (state.stroke) return state;
      const { edges } = action;
      if (edges.top === 0 && edges.bottom === 0 && edges.left === 0 && edges.right === 0) return state;
      // Stringing keeps one column; peyote (left edge) and brick (top edge) move by pairs so the stagger stays.
      if (!rulesFor(state).resizeAllowed(edges)) return state;
      const { grid, mask } = state.doc;
      let after: DocSnapshot;
      try {
        after = {
          ...state.doc,
          grid: resizeGrid(grid, edges),
          // The bottom edge of a brick design with Fringe moves the Fringe length, so no row changes what it is (ADR 0010).
          fringeRows: fringeAfterResize({ stitch: state.stitch, rows: grid.rows, fringeRows: state.doc.fringeRows }, edges),
          mask: normMask(resizeMask(mask, grid.cols, grid.rows, edges)),
        };
      } catch (e) {
        if (e instanceof RangeError) return state; // outside the limits
        throw e;
      }
      return commitDoc(state, after, { selection: null });
    }
    case "setFringe": {
      const { rows } = action;
      const { grid, mask, fringeRows } = state.doc;
      // Brick only; a whole number, 0 for none; the same length is no change.
      if (state.stroke || state.stitch !== "brick" || !Number.isInteger(rows) || rows < 0 || rows === fringeRows) return state;
      // The length is set by adding or removing rows at the bottom, so the body keeps its rows and no body row turns into
      // Fringe (ADR 0010). The cells that go are the last rows', which undo gives back.
      const edges: Edges = { top: 0, bottom: rows - fringeRows, left: 0, right: 0 };
      let after: DocSnapshot;
      try {
        after = {
          ...state.doc,
          grid: resizeGrid(grid, edges),
          fringeRows: rows,
          mask: normMask(resizeMask(mask, grid.cols, grid.rows, edges)),
        };
      } catch (e) {
        if (e instanceof RangeError) return state; // outside the limits
        throw e;
      }
      return commitDoc(state, after, { selection: null });
    }
    case "undo": {
      const entry = state.undo[state.undo.length - 1];
      if (!entry || state.stroke) return state;
      const next = applyEntry(state, entry, "back");
      return { ...next, undo: state.undo.slice(0, -1), redo: [...state.redo, entry], version: state.version + 1 };
    }
    case "redo": {
      const entry = state.redo[state.redo.length - 1];
      if (!entry || state.stroke) return state;
      const next = applyEntry(state, entry, "forward");
      return { ...next, redo: state.redo.slice(0, -1), undo: [...state.undo, entry], version: state.version + 1 };
    }
    case "saved":
      return { ...state, savedVersion: Math.max(state.savedVersion, action.version), revision: action.revision };
    case "rebase":
      return { ...state, revision: action.revision };
    case "zoom": {
      const to = action.to === "in" || action.to === "out" ? zoomStep(state.zoom, action.to) : clampZoom(action.to);
      return to === state.zoom ? state : { ...state, zoom: to };
    }
  }
}

/** Empty cell marker, re-exported for the editor components. */
export { EMPTY };

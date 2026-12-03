// The editor's document and its history, in one pure reducer (plan bead-designer-phase-2 §3.7).
// Tested in workerd like the other pure modules. The editor component is rendered with key={design.id},
// and the reducer owns the document after mount: a later loaderData change does not reset it.
import { createGrid, decodeGrid, decodeMask, EMPTY, MAX_COLORS, removeColorIndex, type Grid } from "~/lib/beading/grid";
import { nextSymbol } from "~/lib/beading/palette";
import { applyPatch, applyTool, cellsBetween, concatPatches, type Patch } from "~/lib/beading/pattern";
import type { DesignDoc, PaletteView } from "~/server/inventory/designs";
import { clampZoom, MAX_ZOOM, MIN_ZOOM } from "./canvas-view";

export type { DesignDoc, PaletteView };

export type EditorTool = "pencil" | "eraser"; // 2b: | "fill" | ...

/** A palette entry before the reducer gives it a symbol (any symbol on it is replaced). */
export type NewPaletteView = PaletteView extends infer P ? (P extends PaletteView ? Omit<P, "symbol"> & { symbol?: string } : never) : never;

type DocSnapshot = { grid: Grid; palette: PaletteView[] };
export type HistoryEntry = { kind: "cells"; patch: Patch } | { kind: "doc"; before: DocSnapshot; after: DocSnapshot };

export type EditorState = {
  doc: { grid: Grid; mask: Uint8Array | null; palette: PaletteView[] };
  tool: EditorTool;
  /** Active palette index, or -1 when the palette is empty. */
  color: number;
  /** The stroke being drawn: every cell along the drag so far, and what it changed. */
  stroke: { cells: number[]; patch: Patch } | null;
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

export type EditorAction =
  | { type: "strokeStart" | "strokeMove"; cell: number }
  | { type: "strokeEnd" }
  | { type: "setTool"; tool: EditorTool }
  | { type: "setColor"; index: number }
  | { type: "addColor"; entry: NewPaletteView }
  | { type: "removeColor"; index: number }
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
export const ZOOM_STEPS: readonly number[] = [1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64].filter(
  (z) => z >= MIN_ZOOM && z <= MAX_ZOOM,
);

export function initEditor(design: DesignDoc): EditorState {
  const palette = design.palette.slice();
  const grid = decodeGrid(design.grid, design.cols, design.rows, palette.length) ?? createGrid(design.cols, design.rows);
  return {
    doc: { grid, mask: decodeMask(design.mask, design.cols * design.rows), palette },
    tool: "pencil",
    color: palette.length ? 0 : -1,
    stroke: null,
    undo: [],
    redo: [],
    version: 0,
    savedVersion: 0,
    revision: design.revision,
    zoom: INITIAL_ZOOM,
  };
}

/** version !== savedVersion */
export function isDirty(state: EditorState): boolean {
  return state.version !== state.savedVersion;
}

function pushHistory(state: EditorState, entry: HistoryEntry): EditorState {
  const undo = state.undo.length >= HISTORY_LIMIT ? state.undo.slice(state.undo.length - HISTORY_LIMIT + 1) : state.undo.slice();
  undo.push(entry);
  return { ...state, undo, redo: [] };
}

/** Paints `cells` with the active tool into the running stroke. */
function paintStroke(state: EditorState, cells: number[]): EditorState {
  const stroke = state.stroke!;
  const op =
    state.tool === "pencil" ? { tool: "pencil" as const, cells, color: state.color } : { tool: "eraser" as const, cells };
  const patch = applyTool(state.doc.grid, op, { mask: state.doc.mask });
  const nextStroke = { cells: stroke.cells.concat(cells), patch: concatPatches(stroke.patch, patch) };
  if (patch.index.length === 0) return { ...state, stroke: nextStroke };
  return {
    ...state,
    doc: { ...state.doc, grid: applyPatch(state.doc.grid, patch, "forward") },
    stroke: nextStroke,
    version: state.version + 1,
  };
}

function endStroke(state: EditorState): EditorState {
  if (!state.stroke) return state;
  const { patch } = state.stroke;
  const done = { ...state, stroke: null };
  return patch.index.length === 0 ? done : pushHistory(done, { kind: "cells", patch });
}

function withDoc(state: EditorState, snap: DocSnapshot): EditorState {
  const n = snap.palette.length;
  const color = n === 0 ? -1 : Math.min(Math.max(state.color, 0), n - 1);
  return { ...state, doc: { ...state.doc, grid: snap.grid, palette: snap.palette }, color };
}

function applyEntry(state: EditorState, entry: HistoryEntry, direction: "forward" | "back"): EditorState {
  if (entry.kind === "cells") return { ...state, doc: { ...state.doc, grid: applyPatch(state.doc.grid, entry.patch, direction) } };
  return withDoc(state, direction === "back" ? entry.before : entry.after);
}

function zoomStep(z: number, dir: "in" | "out"): number {
  const eps = 1e-6;
  if (dir === "in") return ZOOM_STEPS.find((s) => s > z + eps) ?? MAX_ZOOM;
  return [...ZOOM_STEPS].reverse().find((s) => s < z - eps) ?? MIN_ZOOM;
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "strokeStart": {
      const base = endStroke(state);
      if (base.tool === "pencil" && base.color < 0) return base; // empty palette: nothing to paint with
      const cell = action.cell;
      const started = { ...base, stroke: { cells: [], patch: { index: new Int32Array(0), before: new Int8Array(0), after: new Int8Array(0) } } };
      // A press outside the grid (the frame's padding) still starts the stroke: it paints from the first
      // cell the pointer enters. Ended without entering one, it leaves no undo entry (endStroke).
      if (!(cell >= 0 && cell < base.doc.grid.cells.length)) return started;
      return paintStroke(started, [cell]);
    }
    case "strokeMove": {
      const stroke = state.stroke;
      const cell = action.cell;
      if (!stroke || !(cell >= 0 && cell < state.doc.grid.cells.length)) return state;
      const last = stroke.cells[stroke.cells.length - 1];
      if (last === cell) return state;
      // Fill the gap of a fast drag (the first cell of the line is already painted).
      const path = last == null ? [cell] : cellsBetween(state.doc.grid.cols, last, cell).slice(1);
      return paintStroke(state, path);
    }
    case "strokeEnd":
      return endStroke(state);
    case "setTool":
      return state.tool === action.tool ? state : { ...state, tool: action.tool };
    case "setColor": {
      const n = state.doc.palette.length;
      if (!(Number.isInteger(action.index) && action.index >= 0 && action.index < n)) return state;
      return { ...state, color: action.index };
    }
    case "addColor": {
      if (state.stroke) return state;
      const { palette } = state.doc;
      const e = action.entry;
      if (palette.length >= MAX_COLORS) return state;
      if (e.kind === "bead" && palette.some((p) => p.kind === "bead" && p.beadId === e.beadId)) return state;
      const symbol = nextSymbol(palette.map((p) => p.symbol));
      if (!symbol) return state;
      const nextPalette = [...palette, { ...e, symbol } as PaletteView];
      const before = { grid: state.doc.grid, palette };
      const after = { grid: state.doc.grid, palette: nextPalette };
      const next = withDoc(state, after);
      return pushHistory(
        { ...next, color: nextPalette.length - 1, tool: "pencil", version: state.version + 1 },
        { kind: "doc", before, after },
      );
    }
    case "removeColor": {
      if (state.stroke) return state;
      const { palette } = state.doc;
      const k = action.index;
      if (!(Number.isInteger(k) && k >= 0 && k < palette.length)) return state;
      const after = { grid: removeColorIndex(state.doc.grid, k), palette: palette.filter((_, i) => i !== k) };
      const color = state.color === k ? (after.palette.length ? 0 : -1) : state.color > k ? state.color - 1 : state.color;
      const next = { ...withDoc(state, after), color, version: state.version + 1 };
      return pushHistory(next, { kind: "doc", before: { grid: state.doc.grid, palette }, after });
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

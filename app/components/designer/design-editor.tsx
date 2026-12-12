import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  CopyIcon,
  DownloadIcon,
  DropletIcon,
  EllipsisVerticalIcon,
  Rotate3dIcon,
  Grid3x3Icon,
  ImageDownIcon,
  ImageOffIcon,
  ImageUpIcon,
  KeyboardIcon,
  ListOrderedIcon,
  MoveHorizontalIcon,
  PaletteIcon,
  PlayIcon,
  PlusIcon,
  PrinterIcon,
  Redo2Icon,
  ReplaceIcon,
  RulerIcon,
  ScalingIcon,
  SettingsIcon,
  StampIcon,
  SwatchBookIcon,
  Trash2Icon,
  TypeIcon,
  Undo2Icon,
  WandSparklesIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Separator } from "~/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "~/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "~/components/ui/tooltip";
import { paletteBeadIds } from "~/lib/beading/palette";
import { describeSelection } from "~/lib/beading/selection";
import { fringeGapStrands, mirrorHalfBeadOff, placementSteps, stitchLayout, type Corner } from "~/lib/beading/stitches";
import { designBeadKey, type DesignBeadGeometry } from "~/lib/beading/sizing";
import { designStats, type StatsPaletteEntry } from "~/lib/beading/stats";
import { beadPaletteEntry } from "~/lib/designer/bead-entry";
import { FIT_BEAD_PX, FIT_BEAD_PX_TOUCH, fitZoom } from "~/lib/designer/canvas-view";
import { replaceJoinsEntries } from "~/lib/designer/colorways";
import {
  canMove,
  editorReducer,
  gradientColor2,
  initEditor,
  INITIAL_ZOOM,
  pasteRefusal,
  pasteRow,
  rulesFor,
  type EditorAction,
  type EditorState,
  type SelectMode,
  flippedOff,
  flipRefusal,
  type SelectOp,
} from "~/lib/designer/editor-state";
import { downloadFrom } from "~/lib/designer/download-file";
import { selectionStamp } from "~/lib/designer/stamp-cut";
import type { PlacingStamp } from "~/lib/designer/stamp-place";
import { useAutosave } from "~/lib/designer/use-autosave";
import { GRID_KEY, RULER_KEY } from "~/lib/designer/view-prefs";
import { toDesignStitch } from "~/lib/domain";
import { countParams } from "~/lib/format";
import { BeadPickerDialog, CustomColorDialog, type PickerQuery } from "./add-color-dialogs";
import { DeleteDesignDescription } from "./delete-design-description";
import { GridCanvas, type CursorReason, type GridCanvasProps, type StrokePhase } from "./grid-canvas";
import type { CursorDir } from "~/lib/designer/canvas-view";
import type { PaletteMenuAction } from "./palette-menu";
import { useMatchToBeads } from "./match-to-beads";
import { useRemoveUnused } from "./remove-unused";
import { PalettePanel } from "./palette-panel";
import { probe } from "./perf-probe";
import { KeepPhotoOffer } from "./photo-pattern/keep-photo-offer";
import { PhotoPatternDialog } from "./photo-pattern/photo-pattern-dialog";
import { useSimilarColors } from "./similar-colors";
import { PHOTO_ACCEPT } from "./photo-pattern/photo-source";
import { ReferenceBar } from "./reference-bar";
import { FringeDialog } from "./fringe-dialog";
import { ResizeDialog } from "./resize-dialog";
import { ConflictBanner, LeaveDialog, SaveStatusIndicator } from "./save-status";
import { SelectionBar } from "./selection-bar";
import { SettingsDialog } from "./settings-dialog";
import { ShareImageDialog } from "./share-image-dialog";
import { Design3dDialog } from "./design-3d-dialog";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { SortPaletteDialog } from "./sort-palette-dialog";
import { StampPlacementBar, useStampPlacement } from "./stamp-placement";
import { type StampChoice, StampDialogs } from "./stamps";
import { StatsPanel } from "./stats-panel";
import { sizeLabel } from "./size-label";
import { stitchLabel } from "./stitch-label";
import { needsMoreColors, ToolBar, TOOLS } from "./tool-bar";
import { useColourways } from "./use-colourways";
import { useReferenceImage } from "./use-reference-image";
import { useReferencePlacement } from "./use-reference-placement";
import { useViewPrefs } from "./use-view-prefs";
import { WordChartDialog } from "./word-chart-dialog";
import type { DesignDoc, EditorTool, PaletteView, PickerBead } from "./types";

export type DesignEditorProps = {
  /** Read once on mount for the document (plan §3.7); later loader data only updates the name and settings. */
  design: DesignDoc;
  /** Cell size and beads per gram of the design's bead (`designBeadGeometry`). */
  geometry: DesignBeadGeometry;
  /** Bead picker: the route runs the search (fetcher on `/designs/bead-picker`) and passes the results back. */
  picker: { sizes: string[]; results: PickerBead[]; onSearch: (q: PickerQuery) => void };
  onSettings: (form: FormData) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  /** The design has a Deduction: the delete dialog warns that deleting drops the Undo (ticket #35). */
  deducted: boolean;
  /** "Reload" in the conflict banner: navigate to the same URL with `?reload=<n>` so the editor remounts. */
  onReload: () => void;
};

/** Cells passed to the closed word chart dialog (it builds nothing while closed). */
const NO_CELLS = new Int8Array(0);

/** 100 % zoom in the top bar: the editor's starting zoom, in CSS px per mm. */
const ZOOM_BASE = INITIAL_ZOOM;

/** What `designStats` needs per palette entry: the bead's own geometry and stock, else the design bead's. */
function statsPalette(palette: PaletteView[], geometry: DesignBeadGeometry): StatsPaletteEntry[] {
  return palette.map((p) => ({
    beadsPerGram: p.bead ? p.bead.geometry.beadsPerGram : geometry.beadsPerGram,
    lengthMm: p.bead?.geometry.lengthMm ?? null,
    stock: p.bead?.stock ?? null,
  }));
}

type Panel = "palette" | "stats";
type GridView = "color" | "symbol";

/** Tool shortcut keys (plan §3.15.6), lower-cased, from the same list the tool bar and the help dialog show. */
const TOOL_KEYS: ReadonlyMap<string, EditorTool> = new Map(TOOLS.flatMap((s) => (s.key ? [[s.key.toLowerCase(), s.id] as const] : [])));

/** Focus is where typing or a popup owns the keys: a field, or an open dialog, sheet, popover, menu or list. */
const KEY_OWNERS =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

/** The keyboard cell cursor, tied to the grid size it was set on (a resize drops it). `n` counts announcements. */
type CursorState = { cell: number; cols: number; rows: number; n: number };

/** What the shortcut listener needs from the editor; read from a ref, so the listener is added once. */
type ShortcutContext = {
  state: EditorState;
  dispatch: (action: EditorAction) => void;
  colorCount: number;
  /** Where ⌘V pastes: the cursor's cell, else the selection's top-left cell; row -1 for none. */
  pasteAt: { row: number; col: number };
  /** Why ⌘V may not paste there, to say so; null when it may. */
  pasteHint: string | null;
  openShortcuts: () => void;
  /** Ruler and Grid keys (issue #151); null where the stitch has no grid to show them on. */
  viewToggles: { ruler: () => void; grid: () => void } | null;
};

/**
 * One `keydown` listener on `window` for every shortcut except arrows and Space, which the canvas frame handles
 * itself (plan §3.15.6). Added on mount and removed on unmount; skips any event the canvas already used.
 */
function useEditorShortcuts(ctx: ShortcutContext) {
  const ref = useRef(ctx);
  ref.current = ctx;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.isComposing) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(KEY_OWNERS)) return;
      const { state, dispatch, colorCount, pasteAt, pasteHint, openShortcuts, viewToggles } = ref.current;
      const key = e.key.toLowerCase();
      const act = (action: EditorAction) => {
        e.preventDefault();
        dispatch(action);
      };

      if (e.metaKey || e.ctrlKey) {
        if (key === "z") return act({ type: e.shiftKey ? "redo" : "undo" });
        if (key === "y" && e.ctrlKey) return act({ type: "redo" });
        // Without a selection (or nothing copied) the browser keeps its own cut, copy and paste.
        if (key === "x" && !e.shiftKey && state.selection) return act({ type: "cut" });
        if (key === "c" && !e.shiftKey && state.selection) return act({ type: "copy" });
        if (key === "v" && !e.shiftKey && state.clipboard && pasteAt.row >= 0) {
          if (!pasteHint) return act({ type: "paste", atRow: pasteAt.row, atCol: pasteAt.col });
          e.preventDefault();
          toast.error(pasteHint);
          return;
        }
        return; // ⌘B (sidebar), ⌘R and the rest stay the browser's and the app's
      }

      if (key === "?") {
        e.preventDefault();
        openShortcuts();
        return;
      }
      if (key === "escape") {
        if (state.selection || state.selectOp !== "replace") act({ type: "select", rows: null });
        return;
      }
      if (key === "[" || key === "]") {
        const n = state.doc.palette.length;
        if (n === 0) return;
        const step = key === "]" ? 1 : -1;
        return act({ type: "setColor", index: (Math.max(state.color, 0) + step + n) % n });
      }
      if (key === "+" || key === "=") return act({ type: "zoom", to: "in" });
      if (key === "-") return act({ type: "zoom", to: "out" });
      // View helpers, not edits: no action reaches the reducer, so no undo entry and no save.
      if (viewToggles && (key === RULER_KEY || key === GRID_KEY)) {
        e.preventDefault();
        (key === RULER_KEY ? viewToggles.ruler : viewToggles.grid)();
        return;
      }
      const tool = TOOL_KEYS.get(key);
      if (tool && !needsMoreColors(tool, colorCount)) act({ type: "setTool", tool });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}

/**
 * `/designs/:id` (plan §3.12). Render with `key={design.id}`: the editor owns the document after mount.
 * Desktop (lg+): top bar, tool rail, canvas, side panel with Palette and Materials tabs.
 * Phone: top bar, canvas, bottom bar with tools; palette and materials open in a bottom sheet.
 */
export function DesignEditor({ design, geometry, picker, onSettings, onDuplicate, onDelete, deducted, onReload }: DesignEditorProps) {
  const { t, i18n } = useTranslation();
  const [keepingMine, setKeepingMine] = useState(false);
  const [state, dispatch] = useReducer(editorReducer, design, initEditor);
  const { status, flush, overwrite, leave } = useAutosave({ designId: design.id, state, dispatch });
  // `leave` is a new object each render; its functions are stable. Memos below depend on the parts.
  const { open: leaveOpen, confirm: confirmLeave, cancel: cancelLeave } = leave;
  // The same mapping initEditor uses, so the reducer's rules and the view agree.
  const stitch = toDesignStitch(design.stitch);
  const meta = { name: design.name, collection: design.collection };
  const palette = state.doc.palette;

  const [panel, setPanel] = useState<Panel>("palette");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [resizeOpen, setResizeOpen] = useState(false);
  const [fringeOpen, setFringeOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [wordChartOpen, setWordChartOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [view3dOpen, setView3dOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [stampsOpen, setStampsOpen] = useState(false);
  // The cut being named in "Save as stamp", taken when the dialog opens.
  const [savingStamp, setSavingStamp] = useState<StampChoice | null>(null);
  // Where focus goes when the word chart closes: the bar button, or the More trigger when opened from its menu.
  const wordChartOpenerRef = useRef<HTMLElement | null>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const [view, setView] = useState<GridView>("color");
  // Ruler and Grid lines with Centre guides (issue #151): view helpers kept per browser, outside the document.
  const { ruler, grid: gridOn, toggleRuler, toggleGrid } = useViewPrefs();

  // The grid size comes from the state, not the loader: a resize changes it (plan §3.15.7).
  const { cols, rows } = state.doc.grid;
  const { drop } = state;
  // The Fringe length is part of the document (one undo step with the grid it goes with, #148).
  const { fringeRows } = state.doc;
  const layout = useMemo(
    () => stitchLayout({ stitch, cols, rows, drop, fringeRows, beadW: geometry.beadW, beadH: geometry.beadH }),
    [stitch, cols, rows, drop, fringeRows, geometry.beadW, geometry.beadH],
  );
  // Grid rules for the current size: the same object the reducer asks (paste, repeat, resize, fill).
  const rules = rulesFor(state);
  const isGrid = layout.kind === "grid";
  // Reference image (#61): grid stitches only (spec #60, decision 1). Its place, opacity and lock (#65) are saved on
  // their own, outside the document.
  const referenceImage = isGrid ? design.referenceImage : null;
  const placement = useReferencePlacement(design.id, referenceImage, state.tool);
  const { flush: flushPlacement, setMoving: setMovingImage } = placement;
  const {
    fileRef: referenceFileRef,
    busy: referenceBusy,
    choose: chooseReference,
    add: addReference,
    onFile: onReferenceFile,
    remove: removeReference,
  } = useReferenceImage(design.id, layout, flushPlacement);
  const hasReference = referenceImage != null;
  /** Rows as a beader counts them (peyote: 2 per grid row). */
  const chartRows = rules.chartRowCount;
  // G10: a mirror axis that is on puts its copy half a bead off the true reflection (peyote, brick).
  const mirrorOffset =
    (state.symmetry.h && mirrorHalfBeadOff({ stitch, cols, rows, drop, fringeRows, axis: "h" })) ||
    (state.symmetry.v && mirrorHalfBeadOff({ stitch, cols, rows, drop, fringeRows, axis: "v" }));
  // The same words say that a flip of the Selection landed half a bead off (#252).
  const offsetHint = mirrorOffset || flippedOff(state);

  // Word chart start corner, kept for the session (plan 3a §3.5): the first valid corner until the user picks
  // one; back to that default when a resize makes the picked one invalid (peyote column parity).
  const [corner, setCorner] = useState<Corner>(() => rules.startCorners[0] ?? "top-left");
  const defaultCorner = rules.startCorners[0] ?? "top-left";
  const cornerValid = rules.startCorners.length === 0 || rules.startCorners.includes(corner);
  useEffect(() => {
    if (!cornerValid) setCorner(defaultCorner);
  }, [cornerValid, defaultCorner]);

  // Panels read a deferred copy, so counting 30 000 cells never delays the next painted bead.
  const deferred = useDeferredValue(state.doc);
  const stats = useMemo(
    () =>
      designStats({
        stitch,
        cord: design.cord,
        cols: deferred.grid.cols,
        rows: deferred.grid.rows,
        drop,
        fringeRows: deferred.fringeRows,
        claspMm: design.claspMm,
        grid: deferred.grid,
        design: geometry,
        palette: statsPalette(deferred.palette, geometry),
      }),
    [deferred.grid, deferred.palette, stitch, drop, deferred.fringeRows, design.cord, design.claspMm, geometry],
  );
  // Beads below an empty cell of a Fringe strand are counted but never read: say so while there are any.
  const fringeGaps = useMemo(
    () =>
      fringeGapStrands(
        { stitch, cols: deferred.grid.cols, rows: deferred.grid.rows, fringeRows: deferred.fringeRows },
        deferred.grid.cells,
      ),
    [stitch, deferred.grid, deferred.fringeRows],
  );

  const onStroke = useCallback(
    (phase: StrokePhase, cell: number, op?: SelectOp) => {
      const action: EditorAction =
        phase === "end"
          ? { type: "strokeEnd" }
          : phase === "cancel"
            ? { type: "strokeCancel" }
            : phase === "start"
              ? { type: "strokeStart", cell, op }
              : { type: "strokeMove", cell };
      // Probe mode commits each move synchronously, so the handler time includes React's render and commit.
      if (probe.enabled) flushSync(() => dispatch(action));
      else dispatch(action);
    },
    [dispatch],
  );

  // --- Zoom ---------------------------------------------------------------------------------------
  const frameRef = useRef<HTMLDivElement>(null);
  const fitWidth = useCallback(() => {
    const el = frameRef.current;
    if (!el) return;
    const touch = window.matchMedia("(pointer: coarse)").matches;
    dispatch({ type: "zoom", to: fitZoom(layout.width, el.clientWidth, geometry.beadW, touch ? FIT_BEAD_PX_TOUCH : FIT_BEAD_PX) });
  }, [dispatch, layout.width, geometry.beadW]);
  useLayoutEffect(() => {
    fitWidth();
    // Fit once on open; after that the user owns the zoom.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const zoomPercent = Math.round((state.zoom / ZOOM_BASE) * 100);
  // Pinch: the canvas keeps the design point under the fingers itself, so only the zoom is needed here.
  const onZoomGesture = useCallback((to: number) => dispatch({ type: "zoom", to }), [dispatch]);

  // --- Keyboard cell cursor and its live region (plan §3.15.6) ---------------------------------------
  const [cursorState, setCursorState] = useState<CursorState | null>(null);
  const cursor = cursorState && cursorState.cols === cols && cursorState.rows === rows ? cursorState.cell : null;
  const onCursor = useCallback(
    (cell: number, _reason: CursorReason) => setCursorState((prev) => ({ cell, cols, rows, n: (prev?.n ?? 0) + 1 })),
    [cols, rows],
  );
  // --- Placing a Stamp (#255): while one is in hand, the grid's presses place it instead of using the tool -----
  const placing = useStampPlacement(state, dispatch);
  const { start: startPlacing, stop: stopPlacing, onCursor: placingCursor } = placing;
  const onGridCursor = useCallback(
    (cell: number, reason: CursorReason) => {
      onCursor(cell, reason);
      placingCursor(cell, reason);
    },
    [onCursor, placingCursor],
  );
  const onPlaceStamp = useCallback(
    (stamp: PlacingStamp) => {
      setMovingImage(false);
      startPlacing(stamp);
    },
    [setMovingImage, startPlacing],
  );
  // Read only when the cursor moves or Space paints (a new `cursorState`), not when a mouse stroke elsewhere
  // changes the cell. Space dispatches the paint and the cursor update in one event, so the text has the new colour.
  const cursorText = useMemo(() => {
    if (cursor == null) return "";
    const v = state.doc.grid.cells[cursor];
    const color = v >= 0 && v < palette.length ? palette[v].label : t("designs.editor.cursorEmpty");
    return isGrid
      ? t("designs.editor.cursorCell", { row: Math.floor(cursor / cols) + 1, col: (cursor % cols) + 1, color })
      : t("designs.editor.cursorBead", { n: cursor + 1, color });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- announce per cursor event only
  }, [cursorState, cursor, t]);

  // --- Selection, clipboard ------------------------------------------------------------------------------
  // With the select tool and New selection the arrow keys move a Selection that holds beads (`canMove`); else they stay
  // the keyboard cursor's. A strand has one column, so left and right go along it, like up and down.
  const movableRef = useRef(false);
  movableRef.current = state.tool === "select" && canMove(state);
  const moveByArrow = useCallback(
    (dir: CursorDir) => {
      if (!movableRef.current) return false;
      const step = dir === "up" || dir === "left" ? -1 : 1;
      const alongRows = !isGrid || dir === "up" || dir === "down";
      dispatch({ type: "move", rows: alongRows ? step : 0, cols: alongRows ? 0 : step });
      return true;
    },
    [isGrid],
  );
  const selection = useMemo(() => describeSelection(state.selection, cols), [state.selection, cols]);
  // "Save as stamp" (#254): the selected beads of the Current colourway.
  const stampCut = useMemo(
    () => (state.selection ? selectionStamp({ stitch, drop, grid: state.doc.grid, fringeRows, palette }, state.selection) : null),
    [state.selection, stitch, drop, state.doc.grid, fringeRows, palette],
  );
  // Paste lands with the clipboard's top-left on one cell. The button always takes the selection's; ⌘V the cursor's first.
  const shortcutPaste = {
    row: pasteRow("shortcut", cursor != null ? Math.floor(cursor / cols) : null, selection?.bounds ?? null),
    col: cursor != null ? cursor % cols : (selection?.bounds.left ?? 0),
  };
  const buttonPaste = { row: pasteRow("button", null, selection?.bounds ?? null), col: selection?.bounds.left ?? 0 };
  // Why Paste may not go there (the reducer refuses it too): it would break the stagger, or cross into or out of the Fringe.
  const pasteHintAt = (at: { row: number; col: number }) => {
    const reason = at.row >= 0 ? pasteRefusal(state, at) : null;
    if (!reason) return null;
    // Copied rows keep the row rules, and their words.
    if (!state.clipboard!.transparent)
      return t(reason === "fringe" ? "designs.selection.brickFringeRows" : "designs.selection.brickRowPairs");
    if (reason === "fringe") return t("designs.selection.pasteFringe");
    const { cols: step } = placementSteps({ stitch, cols, rows, drop });
    if (stitch === "peyote") return t("designs.selection.pastePeyote", { cols: step });
    return step > 1 ? t("designs.selection.pasteBrickColumns", { cols: step }) : t("designs.selection.pasteBrick");
  };
  // Brick: Repeat moves whole rows; an odd distance would flip the stagger, and rows may not move between the body and the
  // Fringe.
  const repeatRows = selection?.rows;
  const repeatShift = repeatRows ? repeatRows.bottom - repeatRows.top + 1 : 0;
  const repeatHint =
    !repeatRows || rules.rowShiftAllowed(repeatShift, repeatRows)
      ? null
      : t(rules.rowShiftAllowed(repeatShift) ? "designs.selection.brickFringeRows" : "designs.selection.brickRowPairs");
  const openShortcuts = useCallback(() => setShortcutsOpen(true), []);
  const viewToggles = useMemo(() => (isGrid ? { ruler: toggleRuler, grid: toggleGrid } : null), [isGrid, toggleRuler, toggleGrid]);
  useEditorShortcuts({
    state,
    dispatch,
    colorCount: palette.length,
    pasteAt: shortcutPaste,
    pasteHint: pasteHintAt(shortcutPaste),
    openShortcuts,
    viewToggles,
  });

  // --- Leaving: useAutosave saves before an in-app navigation and opens `leave` if that save failed ---
  useEffect(() => () => probe.r7("unmount", window.location.pathname), []);

  // Duplicate copies what the server has, so save first. Delete drops the design: the unsaved changes go
  // with it, so mark them saved and the redirect to /designs is not held by the leave guard.
  const stateRef = useRef(state);
  stateRef.current = state;
  const duplicate = useCallback(async () => {
    await Promise.all([flush(), flushPlacement()]);
    onDuplicate();
  }, [flush, flushPlacement, onDuplicate]);
  // The Design file is what the server has (spec #42, Q18), so save first; a failed save gives no file that would look current.
  const exportFile = useCallback(async () => {
    if (!(await flush())) {
      toast.error(t("designs.editor.exportUnsaved"));
      return;
    }
    downloadFrom(`/designs/${encodeURIComponent(design.id)}/export`);
  }, [flush, design.id, t]);
  const remove = useCallback(() => {
    const s = stateRef.current;
    dispatch({ type: "saved", version: s.version, revision: s.revision });
    onDelete();
  }, [onDelete]);

  // --- Palette ----------------------------------------------------------------------------------------
  const addedIds = useMemo(() => paletteBeadIds(palette), [palette]);
  const joins = replaceJoinsEntries(state.doc);
  const addBead = useCallback((b: PickerBead) => dispatch({ type: "addColor", entry: beadPaletteEntry(b) }), [dispatch]);
  // Palette tools (spec #75): each tool adds its one item to one of these lists; `PaletteMenu` orders them by
  // `group`. A menu with no items is not shown. Row: Replace…, Similar colours…, Move up, Move down.
  // Tools: Match to beads…, Sort…, Remove unused…. Dialog guidance: DESIGN.md "Palette tools".
  const moveColor = useCallback((from: number, to: number) => dispatch({ type: "moveColor", from, to }), []);
  // Replace (#78). The entry itself is kept, not its index, so the dialog keeps its title while it closes.
  const [replaceTarget, setReplaceTarget] = useState<PaletteView | null>(null);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const replaceWith = useCallback(
    (b: PickerBead) => {
      if (replaceTarget) dispatch({ type: "replaceColor", index: palette.indexOf(replaceTarget), entry: beadPaletteEntry(b) });
      setReplaceOpen(false);
    },
    [replaceTarget, palette],
  );
  // Similar colours (#82): a pick is a Replace.
  const similar = useSimilarColors(design.id, palette, (index, b) => dispatch({ type: "replaceColor", index, entry: beadPaletteEntry(b) }));
  const paletteRowActions = useCallback(
    (index: number): PaletteMenuAction[] => {
      const actions: PaletteMenuAction[] = [
        {
          id: "replace",
          group: "colour",
          label: t("designs.palette.actions.replace"),
          icon: ReplaceIcon,
          onSelect: () => {
            setReplaceTarget(palette[index]);
            setReplaceOpen(true);
          },
        },
        similar.action(index),
      ];
      const move = (id: string, label: string, icon: PaletteMenuAction["icon"], to: number) =>
        actions.push({ id, group: "order", label, icon, onSelect: () => moveColor(index, to) });
      if (index > 0) move("move-up", t("designs.palette.actions.moveUp"), ArrowUpIcon, index - 1);
      if (index < palette.length - 1) move("move-down", t("designs.palette.actions.moveDown"), ArrowDownIcon, index + 1);
      return actions;
    },
    [palette, moveColor, similar.action, t],
  );
  const matchToBeads = useMatchToBeads(
    design.id,
    palette,
    (rows) => dispatch({ type: "matchToBeads", rows: rows.map(({ index, bead }) => ({ index, entry: beadPaletteEntry(bead) })) }),
    joins,
  );
  const removeUnused = useRemoveUnused(stats.colors, () => dispatch({ type: "removeUnused" }));
  const [sortOpen, setSortOpen] = useState(false);
  const sortable = palette.length > 0;
  const paletteToolActions = useMemo((): PaletteMenuAction[] => {
    const actions: PaletteMenuAction[] = [matchToBeads.action, removeUnused.action];
    if (sortable) {
      const label = t("designs.palette.actions.sort");
      actions.push({ id: "sort", group: "order", label, icon: ArrowUpDownIcon, onSelect: () => setSortOpen(true) });
    }
    return actions;
  }, [matchToBeads.action, removeUnused.action, sortable, t]);
  const colourways = useColourways(state, dispatch);
  const paletteEmpty = palette.length === 0;
  const active = state.color >= 0 ? palette[state.color] : undefined;
  const openPanel = useCallback((p: Panel) => {
    setPanel(p);
    setSheetOpen(true);
  }, []);

  const canvasLabel = isGrid
    ? t(rules.fringeStrands > 0 ? "designs.editor.canvasFringe" : "designs.editor.canvas", { cols, rows: chartRows })
    : t("designs.editor.canvasStrand", { rows });
  // From the deferred stats, so the summary never delays a painted bead.
  const counted = (count: number) => countParams(count, i18n.language);
  const gridSummary = t("designs.editor.gridSummary", {
    beads: t("designs.editor.gridBeads", counted(stats.totalBeads)),
    colors: t("designs.editor.gridColors", counted(stats.colors.filter((c) => c.count > 0).length)),
    empty: t("designs.editor.gridEmpty", counted(deferred.grid.cells.length - stats.totalBeads)),
  });
  // A stable array while the palette is unchanged, so the memoised canvas skips renders it does not need.
  const colors = useMemo(() => palette.map((p) => p.hex), [palette]);
  const symbols = useMemo(() => (view === "symbol" ? palette.map((p) => p.symbol) : null), [view, palette]);
  const beadKey = designBeadKey(design.beadSize, design.beadShape);
  const beadLabel = beadKey ? t(`designs.bead.${beadKey}`) : design.beadSize;

  // Everything below is memoised on what it shows: a stroke changes only `cells`, so painting a bead
  // re-renders the canvas and nothing else (the profile showed the panels and dialogs costing most of
  // each pointer move).
  const panels = useMemo(
    () => (
      <Tabs value={panel} onValueChange={(v) => setPanel(v as Panel)} className="flex min-h-0 flex-1 flex-col gap-0">
        <div className="px-4 pt-3 pb-3">
          <TabsList className="w-full">
            <TabsTrigger value="palette" className="tap-target">
              {t("designs.editor.palette")}
            </TabsTrigger>
            <TabsTrigger value="stats" className="tap-target">
              {t("designs.editor.stats")}
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="palette" className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {colourways.menu}
          <PalettePanel
            palette={palette}
            stats={stats.colors}
            active={state.color}
            design={{ beadSize: design.beadSize, beadShape: design.beadShape }}
            onSelect={(index) => dispatch({ type: "setColor", index })}
            onRemove={(index) => dispatch({ type: "removeColor", index })}
            onAddBead={() => setPickerOpen(true)}
            onAddCustom={() => setCustomOpen(true)}
            onSymbol={(index, symbol) => dispatch({ type: "setSymbol", index, symbol })}
            onMove={moveColor}
            rowActions={paletteRowActions}
            toolActions={paletteToolActions}
          />
        </TabsContent>
        <TabsContent value="stats" className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          <StatsPanel
            stats={stats}
            palette={deferred.palette}
            stitch={stitch}
            drop={drop}
            fringeRows={deferred.fringeRows}
            cols={deferred.grid.cols}
            rows={deferred.grid.rows}
            design={{ beadSize: design.beadSize, beadShape: design.beadShape }}
          />
        </TabsContent>
      </Tabs>
    ),
    [
      panel,
      palette,
      state.color,
      stats,
      deferred.palette,
      deferred.grid.cols,
      deferred.grid.rows,
      deferred.fringeRows,
      design.beadSize,
      design.beadShape,
      stitch,
      drop,
      dispatch,
      t,
      moveColor,
      paletteRowActions,
      paletteToolActions,
      colourways.menu,
    ],
  );

  const topBar = useMemo(
    () => (
      <>
        {/* Top bar */}
        <div className="flex h-14 shrink-0 items-center gap-1 border-b px-2 sm:px-3">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="shrink-0" asChild>
                <Link to="/designs" aria-label={t("designs.editor.back")}>
                  <ArrowLeftIcon />
                </Link>
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t("designs.editor.back")}</TooltipContent>
          </Tooltip>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="tap-target flex min-w-0 flex-col items-start justify-center rounded-md px-1.5 py-1 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="max-w-full truncate text-sm font-medium">{meta.name}</span>
              <span className="hidden max-w-full truncate text-xs text-muted-foreground md:block">
                {stitchLabel(t, stitch, drop)} · {beadLabel}
                {isGrid && <> · {sizeLabel(t, i18n.language, rules)}</>}
              </span>
            </button>
            <SaveStatusIndicator status={status} className="shrink" />
          </div>

          <IconButton label={t("designs.editor.undo")} onClick={() => dispatch({ type: "undo" })} disabled={state.undo.length === 0}>
            <Undo2Icon />
          </IconButton>
          <IconButton label={t("designs.editor.redo")} onClick={() => dispatch({ type: "redo" })} disabled={state.redo.length === 0}>
            <Redo2Icon />
          </IconButton>

          <div className="hidden items-center gap-0.5 full-bar:flex">
            <Separator orientation="vertical" className="mx-1.5 data-[orientation=vertical]:h-5" />
            <IconButton label={t("designs.editor.zoomOut")} onClick={() => dispatch({ type: "zoom", to: "out" })}>
              <ZoomOutIcon />
            </IconButton>
            <span className="w-12 text-center text-xs text-muted-foreground tabular-nums" aria-live="polite">
              <span className="sr-only">{t("designs.editor.zoomLevel", { percent: zoomPercent })}</span>
              <span aria-hidden>{zoomPercent}%</span>
            </span>
            <IconButton label={t("designs.editor.zoomIn")} onClick={() => dispatch({ type: "zoom", to: "in" })}>
              <ZoomInIcon />
            </IconButton>
            <IconButton label={t("designs.editor.zoomFit")} onClick={fitWidth}>
              <MoveHorizontalIcon />
            </IconButton>
            <Separator orientation="vertical" className="mx-1.5 data-[orientation=vertical]:h-5" />
            <ToggleGroup
              type="single"
              value={view}
              onValueChange={(v) => v && setView(v as GridView)}
              aria-label={t("designs.editor.view")}
            >
              <ViewItem value="color" label={t("designs.editor.viewColor")}>
                <DropletIcon />
              </ViewItem>
              <ViewItem value="symbol" label={t("designs.editor.viewSymbol")}>
                <TypeIcon />
              </ViewItem>
            </ToggleGroup>
            {/* Ruler and Grid: each on its own, so the group takes several pressed items. A strand has no grid. */}
            {isGrid && (
              <ToggleGroup
                type="multiple"
                value={[...(ruler ? ["ruler"] : []), ...(gridOn ? ["grid"] : [])]}
                onValueChange={(next) => {
                  if (next.includes("ruler") !== ruler) toggleRuler();
                  if (next.includes("grid") !== gridOn) toggleGrid();
                }}
                aria-label={t("designs.editor.helpers")}
              >
                <ViewItem value="ruler" label={t("designs.editor.ruler")} keys={RULER_KEY}>
                  <RulerIcon />
                </ViewItem>
                <ViewItem value="grid" label={t("designs.editor.gridLines")} keys={GRID_KEY}>
                  <Grid3x3Icon />
                </ViewItem>
              </ToggleGroup>
            )}
            <IconButton
              label={t("designs.editor.wordChart")}
              onClick={(e) => {
                wordChartOpenerRef.current = e.currentTarget;
                setWordChartOpen(true);
              }}
            >
              <ListOrderedIcon />
            </IconButton>
            <IconButton label={t("designs.editor.shortcuts.title")} aria-keyshortcuts="?" onClick={openShortcuts}>
              <KeyboardIcon />
            </IconButton>
            <Separator orientation="vertical" className="mx-1.5 data-[orientation=vertical]:h-5" />
          </div>

          <Button variant="outline" className="mr-1 hidden shrink-0 full-bar:inline-flex" asChild>
            <Link to={`/designs/${design.id}/work`}>
              <PlayIcon data-icon="inline-start" />
              {t("beadMode.open")}
            </Link>
          </Button>

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button ref={moreTriggerRef} variant="ghost" size="icon" className="shrink-0" aria-label={t("designs.editor.more")}>
                <EllipsisVerticalIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-48">
              {/* Below `full-bar` Bead Mode opens from here; with room for it, it is a button in the bar. */}
              <DropdownMenuGroup className="full-bar:hidden">
                <DropdownMenuItem asChild>
                  <Link to={`/designs/${design.id}/work`}>
                    <PlayIcon />
                    {t("beadMode.open")}
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator className="full-bar:hidden" />
              <DropdownMenuGroup>
                <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
                  <SettingsIcon />
                  {t("designs.editor.settings")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={fitWidth} className="full-bar:hidden">
                  <MoveHorizontalIcon />
                  {t("designs.editor.zoomFit")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setResizeOpen(true)}>
                  <ScalingIcon />
                  {t("designs.editor.resizeGrid")}
                </DropdownMenuItem>
                {/* Fringe is brick only (ADR 0010), and is set here, not in the settings. */}
                {stitch === "brick" && (
                  <DropdownMenuItem onSelect={() => setFringeOpen(true)}>
                    <RulerIcon />
                    {t("designs.editor.fringe.menu")}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={duplicate}>
                  <CopyIcon />
                  {t("designs.list.duplicate")}
                </DropdownMenuItem>
                {/* A link, like Bead Mode's: autosave saves pending edits before an in-app navigation, so the page prints what is on screen. */}
                <DropdownMenuItem asChild>
                  <Link to={`/designs/${design.id}/print`}>
                    <PrinterIcon />
                    {t("designs.editor.print")}
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={exportFile}>
                  <DownloadIcon />
                  {t("designs.editor.exportFile")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setShareOpen(true)}>
                  <ImageDownIcon />
                  {t("designs.editor.shareImage")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setView3dOpen(true)}>
                  <Rotate3dIcon />
                  {t("designs.view3d.menu")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setStampsOpen(true)}>
                  <StampIcon />
                  {t("designs.stamps.menu")}
                </DropdownMenuItem>
              </DropdownMenuGroup>
              {/* The photo actions together: both are for grid stitches only (a strand shows no picture). */}
              {isGrid && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuItem onSelect={() => setPhotoOpen(true)}>
                      <WandSparklesIcon />
                      {t("designs.editor.photoPattern")}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={chooseReference} disabled={referenceBusy}>
                      <ImageUpIcon />
                      {t(hasReference ? "designs.editor.reference.replace" : "designs.editor.reference.add")}
                    </DropdownMenuItem>
                    {hasReference && (
                      <DropdownMenuItem onSelect={removeReference} disabled={referenceBusy}>
                        <ImageOffIcon />
                        {t("designs.editor.reference.remove")}
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuGroup>
                </>
              )}
              {/* Below `full-bar` the view toggle and the shortcuts help live here; with room for them, they are in the bar. */}
              <DropdownMenuSeparator className="full-bar:hidden" />
              <DropdownMenuRadioGroup value={view} onValueChange={(v) => setView(v as GridView)} className="full-bar:hidden">
                <DropdownMenuRadioItem value="color">
                  <DropletIcon />
                  {t("designs.editor.viewColor")}
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="symbol">
                  <TypeIcon />
                  {t("designs.editor.viewSymbol")}
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              {isGrid && (
                <DropdownMenuGroup className="full-bar:hidden">
                  <DropdownMenuCheckboxItem checked={ruler} onCheckedChange={toggleRuler}>
                    <RulerIcon />
                    {t("designs.editor.ruler")}
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem checked={gridOn} onCheckedChange={toggleGrid}>
                    <Grid3x3Icon />
                    {t("designs.editor.gridLines")}
                  </DropdownMenuCheckboxItem>
                </DropdownMenuGroup>
              )}
              <DropdownMenuGroup className="full-bar:hidden">
                <DropdownMenuItem
                  onSelect={() => {
                    wordChartOpenerRef.current = moreTriggerRef.current;
                    setWordChartOpen(true);
                  }}
                >
                  <ListOrderedIcon />
                  {t("designs.editor.wordChart")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={openShortcuts}>
                  <KeyboardIcon />
                  {t("designs.editor.shortcuts.title")}
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)}>
                  <Trash2Icon />
                  {t("designs.list.delete")}
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </>
    ),
    [
      design.id,
      meta.name,
      status,
      state.undo.length,
      state.redo.length,
      zoomPercent,
      fitWidth,
      beadLabel,
      stitch,
      drop,
      isGrid,
      rules,
      i18n.language,
      view,
      ruler,
      gridOn,
      toggleRuler,
      toggleGrid,
      openShortcuts,
      duplicate,
      exportFile,
      hasReference,
      referenceBusy,
      chooseReference,
      removeReference,
      dispatch,
      t,
    ],
  );

  const onTool = useCallback(
    (tool: EditorTool) => {
      // Picking the tool already in use is also the way back from "Move image", and from a Stamp in hand.
      setMovingImage(false);
      stopPlacing();
      dispatch({ type: "setTool", tool });
    },
    [dispatch, setMovingImage, stopPlacing],
  );
  const onZoom = useCallback((to: "in" | "out") => dispatch({ type: "zoom", to }), [dispatch]);
  const onSymmetry = useCallback((next: { h?: boolean; v?: boolean }) => dispatch({ type: "setSymmetry", ...next }), [dispatch]);
  const onShapeFilled = useCallback((filled: boolean) => dispatch({ type: "setShapeFilled", filled }), [dispatch]);
  const onSelectMode = useCallback((mode: SelectMode) => dispatch({ type: "setSelectMode", mode }), []);
  const onSelectOp = useCallback((op: SelectOp) => dispatch({ type: "setSelectOp", op }), []);
  const onColor2 = useCallback((index: number) => dispatch({ type: "setColor2", index }), [dispatch]);
  // The 2b options, the same for both placements.
  const options = {
    symmetry: state.symmetry,
    onSymmetry,
    mirrorH: isGrid,
    shapeFilled: state.shapeFilled,
    onShapeFilled,
    selectMode: state.selectMode,
    onSelectMode,
    selectOp: state.selectOp,
    onSelectOp,
    // A strand has one column, where a rectangle is the same beads as rows.
    strand: !isGrid,
    palette,
    color2: gradientColor2(state),
    onColor2,
  };
  const toolRail = useMemo(
    () => (
      <ToolBar
        placement="rail"
        tool={state.tool}
        colorCount={palette.length}
        active={active}
        onTool={onTool}
        onPanel={setPanel}
        onZoom={onZoom}
        {...options}
      />
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `options` is listed by its parts
    [
      state.tool,
      active,
      onTool,
      onZoom,
      state.symmetry,
      state.shapeFilled,
      state.selectMode,
      state.selectOp,
      state.color,
      state.color2,
      palette,
      stitch,
      onSymmetry,
      onShapeFilled,
      onSelectMode,
      onSelectOp,
      onColor2,
    ],
  );

  const bottomBar = useMemo(
    () => (
      <ToolBar
        placement="bottom"
        tool={state.tool}
        colorCount={palette.length}
        active={active}
        onTool={onTool}
        onPanel={openPanel}
        onZoom={onZoom}
        {...options}
      />
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `options` is listed by its parts
    [
      state.tool,
      active,
      onTool,
      onZoom,
      openPanel,
      state.symmetry,
      state.shapeFilled,
      state.selectMode,
      state.selectOp,
      state.color,
      state.color2,
      palette,
      stitch,
      onSymmetry,
      onShapeFilled,
      onSelectMode,
      onSelectOp,
      onColor2,
    ],
  );

  const overlays = useMemo(
    () => (
      <>
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent
            side="bottom"
            className="flex max-h-[85dvh] flex-col gap-0 rounded-t-xl pb-[env(safe-area-inset-bottom)] lg:hidden"
            // A tap on a toast (the Colourway delete's Undo) is not a tap outside the sheet.
            onInteractOutside={(e) => {
              if (e.target instanceof Element && e.target.closest("[data-sonner-toaster]")) e.preventDefault();
            }}
          >
            <SheetHeader className="sr-only">
              <SheetTitle>{t("designs.editor.panels")}</SheetTitle>
              <SheetDescription>{meta.name}</SheetDescription>
            </SheetHeader>
            <div className="flex min-h-0 flex-1 flex-col pt-8">{panels}</div>
          </SheetContent>
        </Sheet>

        <BeadPickerDialog
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          designSize={design.beadSize}
          sizes={picker.sizes}
          results={picker.results}
          addedIds={addedIds}
          onSearch={picker.onSearch}
          onAdd={addBead}
        />
        <BeadPickerDialog
          open={replaceOpen}
          onOpenChange={setReplaceOpen}
          designSize={design.beadSize}
          sizes={picker.sizes}
          results={picker.results}
          addedIds={addedIds}
          onSearch={picker.onSearch}
          onAdd={replaceWith}
          replacing={
            replaceTarget
              ? { label: replaceTarget.label, beadId: replaceTarget.kind === "bead" ? replaceTarget.beadId : null, joins }
              : undefined
          }
        />
        <CustomColorDialog
          open={customOpen}
          onOpenChange={setCustomOpen}
          onAdd={({ hex, label }) => dispatch({ type: "addColor", entry: { kind: "custom", hex, label, bead: null } })}
        />
        <SortPaletteDialog open={sortOpen} onOpenChange={setSortOpen} onSort={(sort) => dispatch({ type: "sortPalette", ...sort })} />
        <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} design={design} onSubmit={onSettings} />
        <ResizeDialog
          open={resizeOpen}
          onOpenChange={setResizeOpen}
          stitch={stitch}
          drop={drop}
          cols={cols}
          rows={rows}
          fringeRows={fringeRows}
          onApply={(edges) => dispatch({ type: "resize", edges })}
        />
        {stitch === "brick" && (
          <FringeDialog
            open={fringeOpen}
            onOpenChange={setFringeOpen}
            drop={drop}
            cols={cols}
            rows={rows}
            fringeRows={fringeRows}
            onApply={(length) => dispatch({ type: "setFringe", rows: length })}
          />
        )}
        <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
        <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("designs.list.deleteConfirm")}</AlertDialogTitle>
              <DeleteDesignDescription name={meta.name} deducted={deducted} hasReferenceImage={design.referenceImage != null} />
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("designs.settings.cancel")}</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={remove}>
                {t("designs.list.delete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <LeaveDialog
          open={leaveOpen}
          onStay={cancelLeave}
          onLeave={() => {
            probe.r7("proceedAfterLeave");
            confirmLeave();
          }}
        />
      </>
    ),
    [
      sheetOpen,
      panels,
      meta.name,
      pickerOpen,
      customOpen,
      sortOpen,
      settingsOpen,
      resizeOpen,
      fringeOpen,
      shortcutsOpen,
      stitch,
      drop,
      cols,
      rows,
      fringeRows,
      deleteOpen,
      deducted,
      leaveOpen,
      confirmLeave,
      cancelLeave,
      design,
      picker,
      addedIds,
      addBead,
      replaceOpen,
      replaceTarget,
      replaceWith,
      joins,
      onSettings,
      remove,
      dispatch,
      t,
    ],
  );

  // Its own memo: it reads the cells only while open, so a stroke with the dialog closed does not re-render it.
  const chartCells = wordChartOpen ? state.doc.grid.cells : NO_CELLS;
  const wordChartDialog = useMemo(
    () => (
      <WordChartDialog
        open={wordChartOpen}
        onOpenChange={setWordChartOpen}
        name={meta.name}
        stitch={stitch}
        drop={drop}
        fringeRows={fringeRows}
        cols={cols}
        rows={rows}
        cells={chartCells}
        palette={palette}
        corner={corner}
        onCornerChange={setCorner}
        returnFocusRef={wordChartOpenerRef}
      />
    ),
    [wordChartOpen, meta.name, stitch, drop, fringeRows, cols, rows, chartCells, palette, corner],
  );

  // Share image (#48): opens only from the More menu, so focus goes back to its trigger.
  const shareCells = shareOpen ? state.doc.grid.cells : NO_CELLS;
  const shareImageDialog = useMemo(
    () => (
      <ShareImageDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        name={meta.name}
        layout={layout}
        cells={shareCells}
        palette={palette}
        shape={design.beadShape}
        returnFocusRef={moreTriggerRef}
      />
    ),
    [shareOpen, meta.name, layout, shareCells, palette, design.beadShape],
  );

  // Design 3D view (#203): like Share image, it opens only from the More menu and draws the grid in memory.
  const view3dCells = view3dOpen ? state.doc.grid.cells : NO_CELLS;
  const design3dDialog = useMemo(
    () => (
      <Design3dDialog
        open={view3dOpen}
        onOpenChange={setView3dOpen}
        name={meta.name}
        design={{
          stitch,
          cols,
          rows,
          drop,
          fringeRows,
          cells: view3dCells,
          bead: { beadSize: design.beadSize, beadShape: design.beadShape },
          palette,
        }}
        returnFocusRef={moreTriggerRef}
      />
    ),
    [view3dOpen, meta.name, design.beadSize, design.beadShape, stitch, cols, rows, drop, fringeRows, view3dCells, palette],
  );

  // What the grid does with input. A Stamp in hand is placed by it: the tool, the hand and the Selection's arrows stand
  // aside (the arrows move the Stamp's preview).
  const gridInput: Pick<GridCanvasProps, "disabled" | "onStroke" | "onArrow" | "mode" | "onAim"> = placing.stamp
    ? { disabled: false, onStroke: placing.onStroke, onArrow: undefined, mode: "paint", onAim: placing.onAim }
    : {
        disabled: needsMoreColors(state.tool, palette.length),
        onStroke,
        onArrow: state.tool === "select" ? moveByArrow : undefined,
        mode: state.tool === "hand" ? "pan" : "paint",
        onAim: undefined,
      };

  return (
    <div className="-m-4 flex h-[calc(100dvh-3.5rem)] min-h-0 flex-col md:-m-6">
      {topBar}
      <div className="flex min-h-0 flex-1">
        {toolRail}
        {/* Canvas */}
        <div className="relative flex min-w-0 flex-1 flex-col">
          {status === "conflict" && (
            <div className="absolute inset-x-3 top-3 z-10 mx-auto max-w-xl">
              <ConflictBanner
                busy={keepingMine}
                onReload={onReload}
                onKeepMine={async () => {
                  setKeepingMine(true);
                  try {
                    await overwrite();
                  } finally {
                    setKeepingMine(false);
                  }
                }}
              />
            </div>
          )}
          {isGrid && !hasReference && <KeepPhotoOffer busy={referenceBusy} onKeep={addReference} />}
          {placement.image && (
            <ReferenceBar
              settings={placement.image}
              layout={layout}
              moving={placement.moving}
              busy={referenceBusy}
              onMoving={placement.setMoving}
              onLocked={placement.setLocked}
              onAdjust={placement.adjust}
            />
          )}
          <GridCanvas
            ref={frameRef}
            className="flex-1"
            layout={layout}
            shape={design.beadShape}
            cells={state.doc.grid.cells}
            colors={colors}
            pxPerMm={state.zoom}
            guideEvery={isGrid ? 10 : 0}
            ruler={isGrid && ruler}
            grid={isGrid && gridOn}
            {...gridInput}
            label={canvasLabel}
            summary={gridSummary}
            cursor={cursor}
            onCursor={onGridCursor}
            preview={placing.preview}
            onZoomGesture={onZoomGesture}
            mask={state.doc.mask}
            symbols={symbols}
            selection={state.selection}
            reference={placement.image}
            onReferenceAdjust={placement.moving && !referenceBusy ? placement.adjust : undefined}
          />
          <input
            ref={referenceFileRef}
            type="file"
            accept={PHOTO_ACCEPT}
            className="hidden"
            onChange={(e) => onReferenceFile(e.currentTarget)}
          />
          {/* The cursor's cell, read after each cursor move or paint. A new key per announcement, so a repeat is read too. */}
          <div aria-live="polite" className="sr-only">
            {cursorState && cursorText && <span key={cursorState.n}>{cursorText}</span>}
          </div>
          {placing.stamp && (
            <StampPlacementBar
              name={placing.stamp.name}
              hint={placing.hint}
              showKeys={placing.showKeys}
              onStop={() => {
                stopPlacing();
                frameRef.current?.focus();
              }}
            />
          )}
          {!placing.stamp && (selection || paletteEmpty || offsetHint || fringeGaps > 0) && (
            // Centred over the bottom of the canvas frame; below lg the frame ends above the bottom bar.
            <div className="pointer-events-none @container absolute inset-x-3 bottom-3 flex flex-col items-center gap-2">
              {offsetHint && (
                <p
                  role="status"
                  className="max-w-md rounded-md bg-background/90 px-2 py-1 text-center text-xs text-muted-foreground shadow-sm"
                >
                  {/* A brick row is drawn half a Stitch group (drop·D/2) aside, so with a Drop count above 1 the copy is that far off. */}
                  {t(stitch === "brick" && drop > 1 ? "designs.editor.mirrorOffsetHintGroup" : "designs.editor.mirrorOffsetHint")}
                </p>
              )}
              {fringeGaps > 0 && (
                <p
                  role="status"
                  className="max-w-md rounded-md bg-background/90 px-2 py-1 text-center text-xs text-muted-foreground shadow-sm"
                >
                  {t("designs.editor.fringeGapHint")}
                </p>
              )}
              {selection && (
                <SelectionBar
                  className="pointer-events-auto"
                  selection={selection}
                  stitch={stitch}
                  canPaste={!!state.clipboard && buttonPaste.row >= 0}
                  pasteHint={pasteHintAt(buttonPaste)}
                  repeatHint={repeatHint}
                  onCut={() => dispatch({ type: "cut" })}
                  stampBlocked={stampCut?.blocked}
                  onSaveStamp={() => stampCut?.cut && setSavingStamp(stampCut)}
                  onCopy={() => dispatch({ type: "copy" })}
                  onPaste={() => dispatch({ type: "paste", atRow: buttonPaste.row, atCol: buttonPaste.col })}
                  onRepeat={(times) => dispatch({ type: "repeat", times })}
                  flipHint={flipRefusal(state, "v") ? t("designs.selection.flipFringe") : null}
                  onFlip={(axis) => dispatch({ type: "flip", axis })}
                  onInvert={() => dispatch({ type: "invertSelection" })}
                  onClear={() => dispatch({ type: "select", rows: null })}
                />
              )}
              {paletteEmpty && (
                <Alert className="pointer-events-auto max-w-md shadow-md">
                  <PaletteIcon />
                  <AlertTitle>{t("designs.editor.addColorFirst")}</AlertTitle>
                  <AlertDescription>
                    <p>{t("designs.editor.addColorFirstHint")}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => setPickerOpen(true)}>
                        <SwatchBookIcon data-icon="inline-start" />
                        {t("designs.palette.addBead")}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setCustomOpen(true)}>
                        <PlusIcon data-icon="inline-start" />
                        {t("designs.palette.addCustom")}
                      </Button>
                    </div>
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}
        </div>

        {/* Side panel (desktop) */}
        <aside aria-label={t("designs.editor.panels")} className="hidden w-80 shrink-0 flex-col border-l lg:flex xl:w-88">
          {panels}
        </aside>
      </div>

      {bottomBar}
      {overlays}
      {removeUnused.dialog}
      {similar.dialog}
      {matchToBeads.dialog}
      {wordChartDialog}
      {shareImageDialog}
      {design3dDialog}
      <StampDialogs
        stitch={stitch}
        drop={drop}
        geometry={geometry}
        saving={savingStamp}
        onSavingChange={setSavingStamp}
        libraryOpen={stampsOpen}
        onLibraryOpenChange={setStampsOpen}
        returnFocusRef={moreTriggerRef}
        onPlace={onPlaceStamp}
        gridRef={frameRef}
      />
      {/* Photo to pattern (#66): mounted only while open, so each opening starts empty. */}
      {photoOpen && stitch !== "stringing" && (
        <PhotoPatternDialog
          designId={design.id}
          stitch={stitch}
          drop={drop}
          beadSize={design.beadSize}
          beadShape={design.beadShape}
          referenceUrl={referenceImage?.url ?? null}
          doc={state.doc}
          onApply={(mode, pattern) => dispatch({ type: "applyPattern", mode, pattern })}
          onClose={() => setPhotoOpen(false)}
          returnFocusRef={moreTriggerRef}
        />
      )}
    </div>
  );
}

/** One item of the colour/symbol view toggle in the top bar (lg and up). */
function ViewItem({
  value,
  label,
  keys,
  children,
}: {
  value: GridView | "ruler" | "grid";
  label: string;
  keys?: string;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <ToggleGroupItem value={value} aria-label={label} aria-keyshortcuts={keys}>
          {children}
        </ToggleGroupItem>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function IconButton({ label, children, ...props }: React.ComponentProps<typeof Button> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" className="shrink-0" aria-label={label} {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

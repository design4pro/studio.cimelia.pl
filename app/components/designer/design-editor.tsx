import {
  ArrowLeftIcon,
  CopyIcon,
  EllipsisVerticalIcon,
  EraserIcon,
  ListChecksIcon,
  MoveHorizontalIcon,
  PaletteIcon,
  PencilIcon,
  PlusIcon,
  Redo2Icon,
  SettingsIcon,
  SwatchBookIcon,
  Trash2Icon,
  Undo2Icon,
  ZoomInIcon,
  ZoomOutIcon,
} from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Separator } from "~/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "~/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "~/components/ui/tooltip";
import { stitchLayout } from "~/lib/beading/layout";
import { NO_COLOR_HEX } from "~/lib/beading/palette";
import { designBeadKey, type DesignBeadGeometry } from "~/lib/beading/sizing";
import { designStats, type StatsPaletteEntry } from "~/lib/beading/stats";
import { FIT_BEAD_PX, FIT_BEAD_PX_TOUCH, fitZoom } from "~/lib/designer/canvas-view";
import { editorReducer, initEditor, INITIAL_ZOOM } from "~/lib/designer/editor-state";
import { useAutosave } from "~/lib/designer/use-autosave";
import { countParams } from "~/lib/format";
import { cn } from "~/lib/utils";
import { BeadPickerDialog, CustomColorDialog, type PickerQuery } from "./add-color-dialogs";
import { GridCanvas, type StrokePhase } from "./grid-canvas";
import { PalettePanel } from "./palette-panel";
import { PaletteSwatch } from "./palette-swatch";
import { probe } from "./perf-probe";
import { ConflictBanner, LeaveDialog, SaveStatusIndicator } from "./save-status";
import { SettingsDialog } from "./settings-dialog";
import { StatsPanel } from "./stats-panel";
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
  /** "Reload" in the conflict banner: navigate to the same URL with `?reload=<n>` so the editor remounts. */
  onReload: () => void;
};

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

/**
 * `/designs/:id` (plan §3.12). Render with `key={design.id}`: the editor owns the document after mount.
 * Desktop (lg+): top bar, tool rail, canvas, side panel with Palette and Materials tabs.
 * Phone: top bar, canvas, bottom bar with tools; palette and materials open in a bottom sheet.
 */
export function DesignEditor({ design, geometry, picker, onSettings, onDuplicate, onDelete, onReload }: DesignEditorProps) {
  const { t, i18n } = useTranslation();
  const [keepingMine, setKeepingMine] = useState(false);
  const [state, dispatch] = useReducer(editorReducer, design, initEditor);
  const { status, flush, overwrite, leave } = useAutosave({ designId: design.id, state, dispatch });
  // `leave` is a new object each render; its functions are stable. Memos below depend on the parts.
  const { open: leaveOpen, confirm: confirmLeave, cancel: cancelLeave } = leave;
  const stitch = design.stitch === "stringing" ? "stringing" : "loom";
  const meta = { name: design.name, collection: design.collection };
  const palette = state.doc.palette;

  const [panel, setPanel] = useState<Panel>("palette");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const layout = useMemo(
    () => stitchLayout({ stitch, cols: design.cols, rows: design.rows, beadW: geometry.beadW, beadH: geometry.beadH }),
    [stitch, design.cols, design.rows, geometry.beadW, geometry.beadH],
  );

  // Panels read a deferred copy, so counting 30 000 cells never delays the next painted bead.
  const deferred = useDeferredValue(state.doc);
  const stats = useMemo(
    () =>
      designStats({
        stitch,
        cord: design.cord,
        cols: design.cols,
        rows: design.rows,
        claspMm: design.claspMm,
        grid: deferred.grid,
        design: geometry,
        palette: statsPalette(deferred.palette, geometry),
      }),
    [deferred.grid, deferred.palette, stitch, design.cord, design.cols, design.rows, design.claspMm, geometry],
  );

  const onStroke = useCallback(
    (phase: StrokePhase, cell: number) => {
      const action = phase === "end" ? ({ type: "strokeEnd" } as const) : ({ type: phase === "start" ? "strokeStart" : "strokeMove", cell } as const);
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

  // --- Leaving: useAutosave saves before an in-app navigation and opens `leave` if that save failed ---
  useEffect(() => () => probe.r7("unmount", window.location.pathname), []);

  // Duplicate copies what the server has, so save first. Delete drops the design: the unsaved changes go
  // with it, so mark them saved and the redirect to /designs is not held by the leave guard.
  const stateRef = useRef(state);
  stateRef.current = state;
  const duplicate = useCallback(async () => {
    await flush();
    onDuplicate();
  }, [flush, onDuplicate]);
  const remove = useCallback(() => {
    const s = stateRef.current;
    dispatch({ type: "saved", version: s.version, revision: s.revision });
    onDelete();
  }, [onDelete]);

  // --- Palette ----------------------------------------------------------------------------------------
  const addedIds = useMemo(() => new Set(palette.flatMap((p) => (p.kind === "bead" ? [p.beadId] : []))), [palette]);
  const addBead = useCallback(
    (b: PickerBead) =>
      dispatch({
        type: "addColor",
        entry: {
          kind: "bead",
          beadId: b.id,
          hex: b.colorHex ?? NO_COLOR_HEX,
          code: b.code,
          label: b.name,
          bead: {
            id: b.id,
            name: b.name,
            colorHex: b.colorHex,
            code: b.code,
            sizeLabel: b.sizeLabel,
            archived: b.archived,
            geometry: b.geometry,
            stock: b.stock,
          },
        },
      }),
    [dispatch],
  );
  const paletteEmpty = palette.length === 0;
  const active = state.color >= 0 ? palette[state.color] : undefined;
  const openPanel = useCallback((p: Panel) => {
    setPanel(p);
    setSheetOpen(true);
  }, []);

  const canvasLabel =
    stitch === "loom"
      ? t("designs.editor.canvas", { cols: design.cols, rows: design.rows })
      : t("designs.editor.canvasStrand", { rows: design.rows });
  // From the deferred stats, so the summary never delays a painted bead.
  const counted = (count: number) => countParams(count, i18n.language);
  const gridSummary = t("designs.editor.gridSummary", {
    beads: t("designs.editor.gridBeads", counted(stats.totalBeads)),
    colors: t("designs.editor.gridColors", counted(stats.colors.filter((c) => c.count > 0).length)),
    empty: t("designs.editor.gridEmpty", counted(deferred.grid.cells.length - stats.totalBeads)),
  });
  // A stable array while the palette is unchanged, so the memoised canvas skips renders it does not need.
  const colors = useMemo(() => palette.map((p) => p.hex), [palette]);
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
        <PalettePanel
          palette={palette}
          stats={stats.colors}
          active={state.color}
          designSize={design.beadSize}
          onSelect={(index) => dispatch({ type: "setColor", index })}
          onRemove={(index) => dispatch({ type: "removeColor", index })}
          onAddBead={() => setPickerOpen(true)}
          onAddCustom={() => setCustomOpen(true)}
        />
      </TabsContent>
      <TabsContent value="stats" className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <StatsPanel stats={stats} palette={deferred.palette} stitch={stitch} cols={design.cols} rows={design.rows} />
      </TabsContent>
    </Tabs>
      ),
    [panel, palette, state.color, stats, deferred.palette, design.beadSize, stitch, design.cols, design.rows, dispatch, t],
  );

  const topBar = useMemo(
    () => (
      <>
      {/* Top bar */}
      <div className="flex h-14 shrink-0 items-center gap-1 border-b px-2 sm:px-3">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" className="tap-target shrink-0" asChild>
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
              {t(`designs.stitch.${stitch}`)} · {beadLabel}
              {stitch === "loom" && <> · {t("designs.list.size", { cols: design.cols, rows: design.rows })}</>}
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

        <div className="hidden items-center gap-0.5 lg:flex">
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
        </div>

        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="tap-target shrink-0" aria-label={t("designs.editor.more")}>
              <EllipsisVerticalIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            <DropdownMenuGroup>
              <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
                <SettingsIcon />
                {t("designs.editor.settings")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={fitWidth} className="lg:hidden">
                <MoveHorizontalIcon />
                {t("designs.editor.zoomFit")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={duplicate}>
                <CopyIcon />
                {t("designs.list.duplicate")}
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
    [meta.name, status, state.undo.length, state.redo.length, zoomPercent, fitWidth, beadLabel, stitch, design.cols, design.rows, duplicate, dispatch, t],
  );

  const toolRail = useMemo(
    () => (
      <>
        {/* Tool rail (desktop) */}
        <div className="hidden w-14 shrink-0 flex-col items-center gap-2 border-r py-3 lg:flex">
          <ToolToggle tool={state.tool} paletteEmpty={paletteEmpty} orientation="vertical" onChange={(tool) => dispatch({ type: "setTool", tool })} />
          <Separator className="my-1 w-8" />
          {active ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => setPanel("palette")}
                  className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  aria-label={t("designs.editor.activeColor", { name: active.label })}
                >
                  <PaletteSwatch hex={active.hex} symbol={active.symbol} className={cn(state.tool === "eraser" && "opacity-40")} />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">
                {state.tool === "eraser" ? t("designs.editor.eraserActive") : t("designs.editor.activeColor", { name: active.label })}
              </TooltipContent>
            </Tooltip>
          ) : null}
        </div>

      </>
    ),
    [state.tool, paletteEmpty, active, dispatch, t],
  );

  const bottomBar = useMemo(
    () => (
      <>
      {/* Bottom bar (phone, tablet) */}
      <div className="flex shrink-0 items-center gap-1 border-t bg-background px-2 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] lg:hidden">
        <ToolToggle tool={state.tool} paletteEmpty={paletteEmpty} orientation="horizontal" onChange={(tool) => dispatch({ type: "setTool", tool })} />
        <Separator orientation="vertical" className="mx-1 data-[orientation=vertical]:h-6" />
        <Button
          variant="ghost"
          className="tap-target min-w-0 gap-2 px-2"
          onClick={() => openPanel("palette")}
          aria-label={active ? `${t("designs.editor.palette")}: ${active.label}` : t("designs.editor.palette")}
        >
          {active ? <PaletteSwatch hex={active.hex} symbol={active.symbol} className="size-7 text-xs" /> : <PaletteIcon />}
          <span className="hidden truncate min-[420px]:inline">{t("designs.editor.palette")}</span>
        </Button>
        <IconButton label={t("designs.editor.stats")} onClick={() => openPanel("stats")}>
          <ListChecksIcon />
        </IconButton>
        <div className="ml-auto flex items-center">
          <IconButton label={t("designs.editor.zoomOut")} onClick={() => dispatch({ type: "zoom", to: "out" })}>
            <ZoomOutIcon />
          </IconButton>
          <IconButton label={t("designs.editor.zoomIn")} onClick={() => dispatch({ type: "zoom", to: "in" })}>
            <ZoomInIcon />
          </IconButton>
        </div>
      </div>

      </>
    ),
    [state.tool, paletteEmpty, active, openPanel, dispatch, t],
  );

  const overlays = useMemo(
    () => (
      <>
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="bottom" className="flex max-h-[85dvh] flex-col gap-0 rounded-t-xl pb-[env(safe-area-inset-bottom)] lg:hidden">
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
      <CustomColorDialog
        open={customOpen}
        onOpenChange={setCustomOpen}
        onAdd={({ hex, label }) =>
          dispatch({ type: "addColor", entry: { kind: "custom", hex, label, bead: null } })
        }
      />
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        design={design}
        onSubmit={onSettings}
      />
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("designs.list.deleteConfirm")}</AlertDialogTitle>
            <AlertDialogDescription>{t("designs.list.deleteDescription", { name: meta.name })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="tap-target">{t("designs.settings.cancel")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" className="tap-target" onClick={remove}>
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
    [sheetOpen, panels, meta.name, pickerOpen, customOpen, settingsOpen, deleteOpen, leaveOpen, confirmLeave, cancelLeave, design, picker, addedIds, addBead, onSettings, remove, dispatch, t],
  );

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
          <GridCanvas
            ref={frameRef}
            className="flex-1"
            layout={layout}
            shape={design.beadShape}
            cells={state.doc.grid.cells}
            colors={colors}
            pxPerMm={state.zoom}
            guideEvery={stitch === "loom" ? 10 : 0}
            disabled={state.tool === "pencil" && paletteEmpty}
            onStroke={onStroke}
            label={canvasLabel}
            summary={gridSummary}
          />
          {paletteEmpty && (
            <div className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center">
              <Alert className="pointer-events-auto max-w-md shadow-md">
                <PaletteIcon />
                <AlertTitle>{t("designs.editor.addColorFirst")}</AlertTitle>
                <AlertDescription>
                  <p>{t("designs.editor.addColorFirstHint")}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button size="sm" className="tap-target" onClick={() => setPickerOpen(true)}>
                      <SwatchBookIcon data-icon="inline-start" />
                      {t("designs.palette.addBead")}
                    </Button>
                    <Button size="sm" variant="outline" className="tap-target" onClick={() => setCustomOpen(true)}>
                      <PlusIcon data-icon="inline-start" />
                      {t("designs.palette.addCustom")}
                    </Button>
                  </div>
                </AlertDescription>
              </Alert>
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
    </div>
  );
}

function IconButton({ label, children, ...props }: React.ComponentProps<typeof Button> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" className="tap-target shrink-0" aria-label={label} {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function ToolToggle({
  tool,
  paletteEmpty,
  orientation,
  onChange,
}: {
  tool: EditorTool;
  paletteEmpty: boolean;
  orientation: "horizontal" | "vertical";
  onChange: (tool: EditorTool) => void;
}) {
  const { t } = useTranslation();
  const tools = [
    { id: "pencil" as const, icon: PencilIcon, label: t("designs.editor.tools.pencil"), disabled: paletteEmpty },
    { id: "eraser" as const, icon: EraserIcon, label: t("designs.editor.tools.eraser"), disabled: false },
  ];
  return (
    <ToggleGroup
      type="single"
      size="lg"
      orientation={orientation}
      spacing={1}
      value={tool}
      onValueChange={(v) => v && onChange(v as EditorTool)}
      aria-label={t("designs.editor.tools.label")}
    >
      {tools.map(({ id, icon: Icon, label, disabled }) => (
        <Tooltip key={id}>
          <TooltipTrigger asChild>
            {/* The span keeps the tooltip working on a disabled tool, which explains why it's disabled. */}
            <span className="inline-flex">
              {/* `size="lg"` sets min-w-9, which beats tap-target's min-width; the variant restores 44 px on touch. */}
              <ToggleGroupItem value={id} disabled={disabled} aria-label={label} className="tap-target pointer-coarse:min-w-11">
                <Icon />
              </ToggleGroupItem>
            </span>
          </TooltipTrigger>
          <TooltipContent side={orientation === "vertical" ? "right" : "top"}>
            {disabled ? t("designs.editor.addColorFirst") : label}
          </TooltipContent>
        </Tooltip>
      ))}
    </ToggleGroup>
  );
}

import { useEffect, useRef, useState, type RefObject } from "react";
import { BoxIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia } from "~/components/ui/empty";
import { Spinner } from "~/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import type { Design3dEntry } from "~/lib/beading/design-3d";
import type { Design3dHandle } from "~/lib/beading/design-3d.client";
import { type Design3dMode, design3dModes } from "~/lib/beading/design-3d-modes";
import type { BeadShapeForDesign, DesignStitch } from "~/lib/domain";

export type Design3dDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The Design's name, part of the canvas's accessible name. */
  name: string;
  /** The Design's bead size and shape (a `Design` fits). */
  beadSize: string;
  beadShape: BeadShapeForDesign;
  stitch: DesignStitch;
  cols: number;
  rows: number;
  /** The Drop count (peyote and brick). */
  drop: number;
  /** Rows of Fringe at the bottom of a brick Design. */
  fringeRows: number;
  /** The current grid (`state.doc.grid.cells`), unsaved edits included. */
  cells: Int8Array;
  /** `state.doc.palette`, the Current colourway's, in palette order (cell value v is entry v). */
  palette: readonly Design3dEntry[];
  /** The control that opened the dialog; focus goes back to it on close (the dialog has no `DialogTrigger`). */
  returnFocusRef?: RefObject<HTMLElement | null>;
};

/**
 * The Design 3D view (spec #201, ADR 0014): a full-screen dialog with the whole Design in 3D, Flat or Worn; it opens in Flat
 * every time. The 3D code is its own chunk, `design-3d.client`, imported when the dialog opens. Closing the dialog loses the
 * GL context and removes the canvas.
 * Without WebGL2, on a lost context or when the chunk does not load, the dialog shows only a message and a Close button.
 */
export function Design3dDialog({ open, onOpenChange, returnFocusRef, ...stage }: Design3dDialogProps) {
  const { t } = useTranslation();

  const returnFocus = (event: Event) => {
    const el = returnFocusRef?.current;
    if (!el?.isConnected) return;
    event.preventDefault();
    el.focus();
  };

  // The canvas is not there yet when the dialog opens (its chunk loads first), so Radix would focus Flat and draw its ring as
  // if it were picked. Focus the dialog itself instead: Tab then reaches the canvas first.
  const focusDialog = (event: Event) => {
    event.preventDefault();
    (event.currentTarget as HTMLElement).focus();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={focusDialog}
        onCloseAutoFocus={returnFocus}
        aria-describedby={undefined}
        className="top-0 left-0 flex h-dvh max-w-full translate-x-0 translate-y-0 touch-none flex-col rounded-none ring-0 sm:max-w-full"
      >
        <DialogHeader>
          <DialogTitle>{t("designs.view3d.title")}</DialogTitle>
        </DialogHeader>
        <Design3dBody {...stage} />
      </DialogContent>
    </Dialog>
  );
}

type ViewProps = Omit<Design3dDialogProps, "open" | "onOpenChange" | "returnFocusRef">;

/** The key under `designs.view3d` of the message that says why there is no 3D view. */
type Failure = "needsWebgl2" | "loadFailed";

/** The 3D view, or only the message why there is none. It unmounts with the dialog's content, so the next opening tries again. */
function Design3dBody(view: ViewProps) {
  const { t } = useTranslation();
  const [failure, setFailure] = useState<Failure>();
  if (!failure) return <Design3dStage {...view} onFailed={setFailure} />;
  // In the stage's place: why there is no view, and the way out the message names (the catalog's empty state shape).
  return (
    <Empty className="min-h-0 border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <BoxIcon />
        </EmptyMedia>
        <EmptyDescription role="alert">{t(`designs.view3d.${failure}`)}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <DialogClose asChild>
          <Button variant="outline">{t("ui.close")}</Button>
        </DialogClose>
      </EmptyContent>
    </Empty>
  );
}

type StageProps = ViewProps & { onFailed: (why: Failure) => void };

/** The box the canvas fills, with a spinner until the Design is drawn, and the control bar under it. */
function Design3dStage({ name, beadSize, beadShape, stitch, cols, rows, drop, fringeRows, cells, palette, onFailed }: StageProps) {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  // Held here and nowhere else, so the next opening starts in Flat again.
  const [mode, setMode] = useState<Design3dMode>("flat");
  const label = t("designs.view3d.canvas", { name, mode: t(`designs.view3d.mode.${mode}`) });
  // The Design as it was when the dialog opened (it is modal, so nothing is edited under it). Later props are ignored: while
  // the dialog animates out, the editor already passes no cells, and drawing again then would open a second GL context.
  const [design] = useState(() => ({
    stitch,
    mode: "flat" as Design3dMode,
    cols,
    rows,
    drop,
    fringeRows,
    cells,
    bead: { beadSize, beadShape },
    palette,
  }));
  // The latest callback, without drawing the Design again when a parent renders.
  const failed = useRef(onFailed);
  failed.current = onFailed;
  const view = useRef<Design3dHandle>(undefined);
  // What is chosen now, for a chunk that arrives after the choice.
  const shown = useRef({ mode, label });
  shown.current = { mode, label };
  const modes = design3dModes(design);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let cancelled = false;
    setReady(false);
    let loaded = false;
    import("~/lib/beading/design-3d.client")
      .then(({ mountDesign3d }) => {
        loaded = true;
        if (cancelled) return;
        view.current = mountDesign3d(el, design, { label: shown.current.label, onLost: () => failed.current("needsWebgl2") });
        view.current.setMode(shown.current.mode, shown.current.label);
        setReady(true);
      })
      // No chunk, or `mountDesign3d` threw, as it does without WebGL2.
      .catch(() => {
        if (!cancelled) failed.current(loaded ? "needsWebgl2" : "loadFailed");
      });
    return () => {
      cancelled = true;
      view.current?.dispose();
      view.current = undefined;
    };
  }, [design]);

  useEffect(() => view.current?.setMode(mode, label), [mode, label]);

  return (
    <>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-lg bg-muted">
        {/* The canvas's keyboard focus: the same inset ring as the Bead 3D view's. */}
        <div
          ref={host}
          className="absolute inset-0 [&>canvas:focus-visible]:outline-2 [&>canvas:focus-visible]:outline-foreground [&>canvas:focus-visible]:outline-solid"
        />
        {!ready && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <Spinner aria-label={t("designs.view3d.loading")} className="size-6 text-muted-foreground" />
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 flex-1 basis-60 text-sm text-muted-foreground">{t("designs.view3d.hint")}</p>
        {modes.length > 1 && (
          <ToggleGroup
            type="single"
            variant="outline"
            spacing={1}
            value={mode}
            // An empty value is the chosen item pressed again: one mode is always shown.
            onValueChange={(v) => v && setMode(v as Design3dMode)}
            aria-label={t("designs.view3d.modeLabel")}
          >
            {modes.map((m) => (
              <ToggleGroupItem key={m} value={m}>
                {t(`designs.view3d.mode.${m}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
        <Button variant="outline" onClick={() => view.current?.resetView()}>
          {t("designs.view3d.reset")}
        </Button>
      </div>
    </>
  );
}

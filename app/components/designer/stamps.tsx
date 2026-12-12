// Stamps in the editor (issues #254, #255): "Save as stamp" for the Selection, and the library of the Stamps this Design
// can use, where one is picked to be placed (stamp-placement.tsx).
import { CheckIcon, PencilIcon, Trash2Icon, XIcon } from "lucide-react";
import { type FormEvent, type RefObject, useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";
import { padToStagger } from "~/lib/beading/stamp";
import { capMessage } from "~/lib/cap-message";
import {
  createStamp,
  deleteStamp,
  type LibraryStamp,
  listStamps,
  readStamp,
  renameStamp,
  StampRequestError,
} from "~/lib/designer/stamp-api";
import type { StampDraft } from "~/lib/designer/stamp-cut";
import { type PlacingStamp, placingStamp } from "~/lib/designer/stamp-place";
import { stampDrawing, type StampShape } from "~/lib/designer/stamp-preview";
import type { DesignStitch } from "~/lib/domain";
import { formatNumber } from "~/lib/format";
import { MAX_STAMP_NAME } from "~/lib/schemas";
import { cn } from "~/lib/utils";
import { returnFocusTo } from "./return-focus";

/** A cut picked to be saved: what the save sends, and its colours to show. */
export type StampChoice = { cut: StampDraft; hexes: string[]; fromFringe: boolean };

type Geometry = { beadW: number; beadH: number };

export type StampDialogsProps = {
  stitch: DesignStitch;
  drop: number;
  geometry: Geometry;
  /** The cut being named; null while the save dialog is closed. */
  saving: StampChoice | null;
  onSavingChange: (saving: null) => void;
  libraryOpen: boolean;
  onLibraryOpenChange: (open: boolean) => void;
  /** The control that opened the library (a menu item, gone by the time it closes): focus goes back here. */
  returnFocusRef: RefObject<HTMLElement | null>;
  /** A Stamp of the library was picked to be placed: the library closes and focus goes to the grid. */
  onPlace: (stamp: PlacingStamp) => void;
  gridRef: RefObject<HTMLElement | null>;
};

export function StampDialogs({
  stitch,
  drop,
  geometry,
  saving,
  onSavingChange,
  libraryOpen,
  onLibraryOpenChange,
  returnFocusRef,
  onPlace,
  gridRef,
}: StampDialogsProps) {
  return (
    <>
      {saving && <SaveStampDialog choice={saving} geometry={geometry} onClose={() => onSavingChange(null)} />}
      {libraryOpen && (
        <StampLibraryDialog
          stitch={stitch}
          drop={drop}
          geometry={geometry}
          onClose={() => onLibraryOpenChange(false)}
          returnFocusRef={returnFocusRef}
          onPlace={onPlace}
          gridRef={gridRef}
        />
      )}
    </>
  );
}

/** A Stamp drawn as the editor draws its beads; empty cells show the tile behind. */
function StampPreview({ stamp, geometry, className }: { stamp: StampShape; geometry: Geometry; className?: string }) {
  const { width, height, paths } = stampDrawing(stamp, geometry, Math.min(geometry.beadW, geometry.beadH) * 0.06);
  return (
    <div className={cn("flex shrink-0 items-center justify-center rounded-md bg-muted p-1.5", className)}>
      {/* "size-" keeps a Button around the preview from sizing the picture like an icon. */}
      <svg viewBox={`0 0 ${width} ${height}`} aria-hidden className="size-full">
        {paths.map((p) => (
          <path key={p.index} d={p.d} fill={p.fill} stroke="var(--swatch-edge)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
    </div>
  );
}

/** What a failed call says: the cap's words for a full library, else `fallback`. */
function useStampErrorText() {
  const { t, i18n } = useTranslation();
  return useCallback(
    (e: unknown, fallback: string) => (e instanceof StampRequestError && capMessage(t, i18n.language, e.answer)) || fallback,
    [t, i18n.language],
  );
}

function SaveStampDialog({ choice, geometry, onClose }: { choice: StampChoice; geometry: Geometry; onClose: () => void }) {
  const { t } = useTranslation();
  const errorText = useStampErrorText();
  const id = useId();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { cut, hexes, fromFringe } = choice;
  // The dialog has no DialogTrigger: read on the first render, before the name field takes focus.
  const [openerRef] = useState(() => ({ current: document.activeElement as HTMLElement | null }));
  // As it will be stored: padded to the stagger boundary, like the server does.
  const preview: StampShape = {
    stitch: cut.stitch,
    drop: cut.drop,
    fromFringe,
    ...padToStagger({ ...cut, fromFringe }),
    colors: hexes.map((hex) => ({ hex })),
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await createStamp(name, cut);
      toast.success(t("designs.stamps.saved", { name: saved.name }));
      onClose();
    } catch (err) {
      setError(errorText(err, t("designs.stamps.errors.save")));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-md" onCloseAutoFocus={returnFocusTo(openerRef)}>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t("designs.stamps.saveTitle")}</DialogTitle>
            <DialogDescription>{t("designs.stamps.saveDescription")}</DialogDescription>
          </DialogHeader>
          <StampPreview stamp={preview} geometry={geometry} className="h-40 w-full" />
          <Field data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor={id}>{t("designs.stamps.name")}</FieldLabel>
            <Input
              id={id}
              autoFocus
              required
              autoComplete="off"
              maxLength={MAX_STAMP_NAME}
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={error ? true : undefined}
            />
            {error && <FieldError>{error}</FieldError>}
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              {t("designs.settings.cancel")}
            </Button>
            <Button type="submit" disabled={busy || !name.trim()}>
              {busy && <Spinner data-icon="inline-start" />}
              {t("designs.stamps.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Mounted only while open, so each opening reads the list again. */
function StampLibraryDialog({
  stitch,
  drop,
  geometry,
  onClose,
  returnFocusRef,
  onPlace,
  gridRef,
}: {
  stitch: DesignStitch;
  drop: number;
  geometry: Geometry;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
  onPlace: (stamp: PlacingStamp) => void;
  gridRef: RefObject<HTMLElement | null>;
}) {
  const { t, i18n } = useTranslation();
  const errorText = useStampErrorText();
  const [stamps, setStamps] = useState<LibraryStamp[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  // Kept while the confirm closes, so its title does not go blank.
  const [target, setTarget] = useState<LibraryStamp | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // The Stamp being read to be placed.
  const [picking, setPicking] = useState<string | null>(null);
  // Set by a pick, so focus then goes to the grid rather than back to the menu.
  const picked = useRef(false);
  const sizeId = useId();
  // A read still under way when the dialog closes places nothing.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    setFailed(false);
    setStamps(null);
    try {
      setStamps(await listStamps({ stitch, drop }));
    } catch {
      setFailed(true);
    }
  }, [stitch, drop]);
  useEffect(() => {
    void load();
  }, [load]);

  /** A Stamp deleted elsewhere is `not_found`: say so and read the list again. */
  function onFailed(e: unknown, fallback: string) {
    if (e instanceof StampRequestError && e.status === 404) {
      toast.error(t("designs.stamps.errors.gone"));
      setRenaming(null);
      void load();
    } else toast.error(errorText(e, fallback));
  }

  async function rename(id: string, name: string) {
    try {
      const saved = await renameStamp(id, name);
      setStamps((list) => list?.map((s) => (s.id === id ? saved : s)) ?? null);
      setRenaming(null);
    } catch (e) {
      onFailed(e, t("designs.stamps.errors.rename"));
    }
  }

  async function remove(id: string) {
    try {
      await deleteStamp(id);
      setStamps((list) => list?.filter((s) => s.id !== id) ?? null);
    } catch (e) {
      onFailed(e, t("designs.stamps.errors.delete"));
    }
  }

  /**
   * Reads the Stamp and its colours' Beads as they are now, then hands it to the grid. One at a time: a press during a
   * read does nothing, and no row is disabled, which would give no reason.
   */
  async function pick(id: string) {
    if (picking) return;
    setPicking(id);
    try {
      const { stamp, beads } = await readStamp(id);
      if (!open.current) return;
      picked.current = true;
      onPlace(placingStamp(stamp, beads));
      onClose();
    } catch (e) {
      if (!open.current) return;
      onFailed(e, t("designs.stamps.errors.place"));
      setPicking(null);
    }
  }

  const format = (n: number) => formatNumber(n, i18n.language, 0);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="flex max-h-[calc(100svh-2rem)] flex-col sm:max-w-md"
        onCloseAutoFocus={(e) => returnFocusTo(picked.current ? gridRef : returnFocusRef)(e)}
        // While a name is being edited, Escape leaves the field, not the dialog. Radix reads the key before the field does.
        onEscapeKeyDown={(e) => {
          if (!renaming) return;
          e.preventDefault();
          setRenaming(null);
        }}
      >
        {/* On touch the close button is 44 px and would sit on the description's first line. */}
        <DialogHeader className="pointer-coarse:pr-10">
          <DialogTitle>{t("designs.stamps.title")}</DialogTitle>
          <DialogDescription>{t("designs.stamps.description")}</DialogDescription>
        </DialogHeader>
        <div className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4">
          {failed ? (
            <div role="alert" className="flex flex-col items-start gap-2 py-4">
              <p className="text-muted-foreground">{t("designs.stamps.errors.load")}</p>
              <Button variant="outline" onClick={() => void load()}>
                {t("designs.stamps.retry")}
              </Button>
            </div>
          ) : !stamps ? (
            <div className="flex justify-center py-8">
              <Spinner aria-label={t("designs.stamps.loading")} className="size-6 text-muted-foreground" />
            </div>
          ) : stamps.length === 0 ? (
            <p className="rounded-lg border border-dashed px-4 py-8 text-center text-pretty text-muted-foreground">
              {t("designs.stamps.empty")}
            </p>
          ) : (
            <ul aria-label={t("designs.stamps.title")} className="flex flex-col divide-y">
              {stamps.map((s) => (
                <li key={s.id} className="flex items-center gap-3 py-2">
                  {renaming === s.id ? (
                    <>
                      <StampPreview stamp={s} geometry={geometry} className="size-16" />
                      <RenameForm stamp={s} onSave={(name) => rename(s.id, name)} onCancel={() => setRenaming(null)} />
                    </>
                  ) : (
                    <>
                      {/* The picture and the name pick the Stamp to place it. */}
                      <Button
                        variant="ghost"
                        className="h-auto min-w-0 flex-1 justify-start gap-3 px-1 py-1 text-left whitespace-normal"
                        aria-label={t("designs.stamps.place.action", { name: s.name })}
                        aria-describedby={`${sizeId}-${s.id}`}
                        aria-busy={picking === s.id || undefined}
                        onClick={() => void pick(s.id)}
                      >
                        <StampPreview stamp={s} geometry={geometry} className="size-16" />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate font-medium">{s.name}</span>
                          <span id={`${sizeId}-${s.id}`} className="text-xs font-normal text-muted-foreground tabular-nums">
                            {t("designs.stamps.size", { cols: format(s.cols), rows: format(s.rows) })}
                            {s.fromFringe && ` · ${t("designs.stamps.fringe")}`}
                          </span>
                        </span>
                        {picking === s.id && <Spinner aria-label={t("designs.stamps.loading")} />}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t("designs.stamps.rename", { name: s.name })}
                        onClick={() => setRenaming(s.id)}
                      >
                        <PencilIcon />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t("designs.stamps.delete", { name: s.name })}
                        onClick={() => {
                          setTarget(s);
                          setConfirmOpen(true);
                        }}
                      >
                        <Trash2Icon />
                      </Button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("designs.stamps.delete", { name: target?.name })}</AlertDialogTitle>
              <AlertDialogDescription>{t("designs.stamps.deleteDescription")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("designs.settings.cancel")}</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => target && void remove(target.id)}>
                {t("designs.list.delete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}

/** The name field in a library row. */
function RenameForm({ stamp, onSave, onCancel }: { stamp: LibraryStamp; onSave: (name: string) => Promise<void>; onCancel: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState(stamp.name);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex min-w-0 flex-1 items-center gap-1"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !name.trim()) return;
        setBusy(true);
        await onSave(name);
        setBusy(false);
      }}
    >
      <Input
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        aria-label={t("designs.stamps.name")}
        autoComplete="off"
        maxLength={MAX_STAMP_NAME}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Button type="submit" variant="ghost" size="icon" aria-label={t("designs.stamps.saveName")} disabled={busy || !name.trim()}>
        <CheckIcon />
      </Button>
      <Button type="button" variant="ghost" size="icon" aria-label={t("designs.settings.cancel")} onClick={onCancel}>
        <XIcon />
      </Button>
    </form>
  );
}

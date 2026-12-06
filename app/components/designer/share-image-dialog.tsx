import { DownloadIcon } from "lucide-react";
import { useId, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "~/components/ui/field";
import { Spinner } from "~/components/ui/spinner";
import type { StitchLayout } from "~/lib/beading/stitches";
import type { BeadShapeForDesign } from "~/lib/domain";
import { fileSlug } from "~/lib/file-slug";

export type ShareImageDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The design's name: the file is `<slug>.png`. */
  name: string;
  /** The stitch layout the editor draws (strand included), so the image looks like the screen. */
  layout: StitchLayout;
  /** The current grid (`state.doc.grid.cells`), unsaved edits included. */
  cells: Int8Array;
  /** `state.doc.palette`, in palette order (cell value v is entry v). */
  palette: readonly { hex: string; symbol: string }[];
  shape: BeadShapeForDesign;
  /** The control that opened the dialog; focus goes back to it on close (the dialog has no `DialogTrigger`). */
  returnFocusRef?: RefObject<HTMLElement | null>;
};

/**
 * Share image (spec #42, ticket #48): symbols on or off, then Download. The PNG is drawn in the browser from the
 * editor's own grid and layout (long side at most 4096 px) and saved as `<slug>.png`; nothing goes to the server.
 * The drawing code loads only when the user presses Download.
 */
export function ShareImageDialog({ open, onOpenChange, name, layout, cells, palette, shape, returnFocusRef }: ShareImageDialogProps) {
  const { t } = useTranslation();
  const symbolsId = useId();
  const [symbols, setSymbols] = useState(false);
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    try {
      const { shareImageBlob, downloadBlob } = await import("~/lib/beading/share-image.client");
      const blob = await shareImageBlob({ layout, cells, palette, shape, symbols });
      downloadBlob(blob, `${fileSlug(name)}.png`);
      onOpenChange(false);
    } catch {
      toast.error(t("designs.share.failed"));
    } finally {
      setBusy(false);
    }
  };

  const returnFocus = (event: Event) => {
    const el = returnFocusRef?.current;
    if (!el?.isConnected) return;
    event.preventDefault();
    el.focus();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onCloseAutoFocus={returnFocus} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("designs.share.title")}</DialogTitle>
          <DialogDescription>{t("designs.share.description")}</DialogDescription>
        </DialogHeader>

        <Field orientation="horizontal" className="pointer-coarse:min-h-11">
          <Checkbox id={symbolsId} checked={symbols} onCheckedChange={(c) => setSymbols(c === true)} />
          <div className="flex min-w-0 flex-col gap-1">
            <FieldLabel htmlFor={symbolsId} className="font-normal">
              {t("designs.share.symbols")}
            </FieldLabel>
            <FieldDescription className="text-xs">{t("designs.share.symbolsHint")}</FieldDescription>
          </div>
        </Field>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("ui.close")}
          </Button>
          <Button type="button" onClick={download} disabled={busy}>
            {busy ? <Spinner data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
            {t("designs.share.download")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

import { cn } from "cn";
import { DownloadIcon } from "lucide-react";
import { useId, useMemo, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "~/components/ui/field";
import { Spinner } from "~/components/ui/spinner";
import { inkFor } from "~/lib/beading/color";
import {
  BEAD_CORNER,
  BEAD_EDGE_WIDTH,
  BEAD_INSET,
  IMAGE_BACKGROUND,
  IMAGE_EDGE,
  IMAGE_EMPTY,
  SYMBOL_FONT,
  SYMBOL_HEIGHT_SHARE,
  SYMBOL_WIDTH_SHARE,
  shareImageSize,
} from "~/lib/beading/share-image";
import type { StitchLayout } from "~/lib/beading/stitches";
import type { BeadShapeForDesign } from "~/lib/domain";
import { downloadBlob } from "~/lib/designer/download-file";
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
  // The file's size in pixels, as Download will make it; a layout with no size has no readout.
  const size = useMemo(() => (layout.width > 0 && layout.height > 0 ? shareImageSize(layout) : null), [layout]);

  const download = async () => {
    setBusy(true);
    try {
      const { shareImageBlob } = await import("~/lib/beading/share-image.client");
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

        <SharePreview layout={layout} cells={cells} palette={palette} shape={shape} symbols={symbols} />
        {size && (
          <p data-slot="share-size" className="text-center text-xs text-muted-foreground tabular-nums">
            {t("designs.share.size", { w: size.width, h: size.height })}
          </p>
        )}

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

/** The preview's box in CSS px (the dialog on a phone, `max-h-48`); it decides whether a bead is big enough for its symbol. */
const BOX_W_PX = 280;
const BOX_H_PX = 192;
/** A bead shows its symbol from this many CSS px, as on the editor grid. */
const SYMBOL_MIN_PX = 10;
/** Path numbers are mm; two decimals are finer than the preview's pixels and keep the markup short. */
const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * A small picture of the PNG Download saves: the same white page, margin, bead shape, empty-bead grey and symbols, drawn
 * as SVG (one path per colour) from the editor's layout, so it needs no canvas and follows the symbols checkbox at once.
 * Symbols show only when a bead is big enough in the preview to read one. Decorative: the dialog's text says what it is.
 * Photo to pattern shows its result with it too.
 */
export function SharePreview({
  layout,
  cells,
  palette,
  shape,
  symbols,
  className,
}: Pick<ShareImageDialogProps, "layout" | "cells" | "palette" | "shape"> & { symbols: boolean; className?: string }) {
  const drawing = useMemo(() => {
    const n = layout.cols * layout.rows;
    if (n === 0 || !(layout.width > 0) || !(layout.height > 0)) return null;
    const { pad, scale } = shareImageSize(layout);
    const padMm = pad / scale;
    const width = layout.width + 2 * padMm;
    const height = layout.height + 2 * padMm;
    // Bead shape as `drawShareImage` draws it: inset by 6 % of the short side, corners 45 % (round) or 14 % (cylinder).
    const first = layout.box(0);
    const short = Math.min(first.w, first.h);
    const gap = short * BEAD_INSET;
    const r = Math.min(first.w - 2 * gap, first.h - 2 * gap) * BEAD_CORNER[shape];
    // Each bead is its box shrunk by gap + r; a stroke of 2r in round joins grows it back with round corners.
    const paths = new Map<number, string>();
    for (let i = 0; i < n; i++) {
      const b = layout.box(i);
      const v = cells[i] >= 0 && palette[cells[i]] ? cells[i] : -1;
      const x = padMm + b.x + gap + r;
      const y = padMm + b.y + gap + r;
      const d = `M${r2(x)} ${r2(y)}h${r2(b.w - 2 * (gap + r))}v${r2(b.h - 2 * (gap + r))}h${r2(-(b.w - 2 * (gap + r)))}z`;
      paths.set(v, (paths.get(v) ?? "") + d);
    }
    const pxPerMm = Math.min(BOX_W_PX / width, BOX_H_PX / height);
    const readable = (Math.min(first.w, first.h) - 2 * gap) * pxPerMm >= SYMBOL_MIN_PX;
    return { width, height, r, edge: short * BEAD_EDGE_WIDTH, paths: [...paths], padMm, gap, readable, n };
  }, [layout, cells, palette, shape]);

  if (!drawing) return null;
  const { width, height, r, edge, paths, padMm, gap, readable, n } = drawing;
  const fill = (v: number) => (v >= 0 ? palette[v].hex : IMAGE_EMPTY);

  return (
    <div className="flex justify-center rounded-md bg-muted p-3">
      <svg
        aria-hidden
        data-slot="share-preview"
        viewBox={`0 0 ${r2(width)} ${r2(height)}`}
        className={cn("block h-auto max-h-48 w-auto max-w-full rounded-sm shadow-sm", className)}
        style={{ aspectRatio: `${width} / ${height}` }}
      >
        <rect width={width} height={height} fill={IMAGE_BACKGROUND} />
        <g strokeLinejoin="round">
          {paths.map(([v, d]) => (
            <path key={`edge${v}`} d={d} fill="none" stroke={IMAGE_EDGE} strokeWidth={2 * r + edge} />
          ))}
          {paths.map(([v, d]) => (
            <path key={v} d={d} fill={fill(v)} stroke={fill(v)} strokeWidth={2 * r} />
          ))}
        </g>
        {symbols && readable && (
          <g fontFamily={SYMBOL_FONT} fontWeight={600} textAnchor="middle" dominantBaseline="central">
            {Array.from({ length: n }, (_, i) => {
              const entry = cells[i] >= 0 ? palette[cells[i]] : undefined;
              if (!entry) return null;
              const b = layout.box(i);
              const bw = b.w - 2 * gap;
              const bh = b.h - 2 * gap;
              return (
                <text
                  // biome-ignore lint/suspicious/noArrayIndexKey: a cell is its index in the grid.
                  key={i}
                  x={r2(padMm + b.x + b.w / 2)}
                  y={r2(padMm + b.y + b.h / 2)}
                  fontSize={r2(Math.min(bh * SYMBOL_HEIGHT_SHARE, bw * SYMBOL_WIDTH_SHARE))}
                  fill={inkFor(entry.hex)}
                >
                  {entry.symbol}
                </text>
              );
            })}
          </g>
        )}
      </svg>
    </div>
  );
}

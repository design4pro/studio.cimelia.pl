import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { SharePreview } from "~/components/designer/share-image-dialog";
import { Spinner } from "~/components/ui/spinner";
import type { PhotoPattern } from "~/lib/beading/photo-pattern";
import { designBeadGeometry } from "~/lib/beading/sizing";
import { stitchLayout } from "~/lib/beading/stitches";
import { countParams } from "~/lib/format";
import type { PatternTarget, PhotoBead, PhotoStatus } from "./use-photo-pattern";

type PatternPreviewProps = Omit<PatternTarget, "size"> & {
  pattern: PhotoPattern<PhotoBead> | null;
  status: PhotoStatus;
  inStockOnly: boolean;
};

/** The pattern as the grid will draw it (half-bead offsets included), or why there is none yet. */
export function PatternPreview({ pattern, status, inStockOnly, stitch, drop, fringeRows, beadSize, beadShape }: PatternPreviewProps) {
  const { t, i18n } = useTranslation();
  const grid = pattern?.grid;
  const layout = useMemo(() => {
    if (!grid) return null;
    const { beadW, beadH } = designBeadGeometry({ beadSize, beadShape });
    return stitchLayout({ stitch, cols: grid.cols, rows: grid.rows, drop, fringeRows, beadW, beadH });
  }, [grid, stitch, drop, fringeRows, beadSize, beadShape]);
  const colors = useMemo(() => pattern?.palette.map(({ hex }) => ({ hex, symbol: "" })) ?? [], [pattern]);

  const message =
    status === "beads-failed"
      ? t("designs.photoPattern.beadsFailed")
      : status === "no-beads"
        ? t(inStockOnly ? "designs.photoPattern.noBeadsInStock" : "designs.photoPattern.noBeads")
        : status === "no-photo"
          ? t("designs.photoPattern.pickFirst")
          : status === "failed"
            ? t("designs.photoPattern.failed")
            : status === "working"
              ? t("designs.photoPattern.working")
              : status === "ready" && pattern
                ? t("designs.photoPattern.colors", countParams(pattern.palette.length, i18n.language))
                : "";

  return (
    <div className="flex min-w-0 flex-col justify-center gap-2">
      {pattern && layout && (
        <div role="img" aria-label={t("designs.photoPattern.preview")}>
          <SharePreview
            layout={layout}
            cells={pattern.grid.cells}
            palette={colors}
            shape={beadShape}
            symbols={false}
            className="max-h-64"
          />
        </div>
      )}
      <p aria-live="polite" className="flex items-center justify-center gap-2 text-center text-sm text-muted-foreground">
        {status === "working" && <Spinner />}
        {message}
      </p>
    </div>
  );
}

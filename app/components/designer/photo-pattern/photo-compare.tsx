import { PatternPreview } from "./pattern-preview";
import { PhotoFraming } from "./photo-framing";
import type { PatternTarget, usePhotoPattern } from "./use-photo-pattern";

type PhotoCompareProps = {
  wizard: ReturnType<typeof usePhotoPattern>;
  target: Pick<PatternTarget, "stitch" | "drop" | "fringeRows" | "beadSize" | "beadShape">;
};

/** The photo with its framing beside the pattern made from it; before there is a photo, only the pattern's state. */
export function PhotoCompare({ wizard, target }: PhotoCompareProps) {
  return (
    <div className={wizard.photo ? "grid gap-4 sm:grid-cols-2" : "grid gap-4"}>
      {wizard.photo && (
        <PhotoFraming
          photo={wizard.photo}
          framing={wizard.framing}
          shape={wizard.shape}
          onTurn={wizard.turn}
          onFlip={wizard.flip}
          onShape={wizard.pickShape}
          onCrop={wizard.setCrop}
        />
      )}
      <PatternPreview
        pattern={wizard.pattern}
        status={wizard.status}
        inStockOnly={wizard.settings.inStockOnly}
        stitch={target.stitch}
        drop={target.drop}
        fringeRows={target.fringeRows}
        beadSize={target.beadSize}
        beadShape={target.beadShape}
      />
    </div>
  );
}

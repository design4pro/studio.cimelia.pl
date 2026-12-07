import { FlipHorizontal2Icon, RotateCwIcon } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "cn";
import { Button } from "~/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import type { Pixels } from "~/lib/beading/color";
import {
  CROP_SHAPES,
  moveCrop,
  orientPhoto,
  resizeCrop,
  type Crop,
  type CropCorner,
  type CropShape,
  type Framing,
} from "~/lib/beading/photo-frame";

type PhotoFramingProps = {
  photo: Pixels;
  framing: Framing;
  shape: CropShape;
  onTurn: () => void;
  onFlip: () => void;
  onShape: (shape: CropShape) => void;
  /** Called when a drag ends or a key moves the box, not while dragging. */
  onCrop: (crop: Crop) => void;
};

/**
 * A corner handle: the span is the hit area (24 px, 44 px on touch), inside the box's 2 px edge; its `after` draws an
 * L-shaped white bracket in the corner, with a thin dark halo so it shows on a white photo too.
 */
const HANDLE =
  "absolute size-6 pointer-coarse:size-11 after:absolute after:size-4 after:border-white after:drop-shadow-[0_0_1px_rgb(0_0_0/0.8)] pointer-coarse:after:size-6";
const CORNERS: [CropCorner, string][] = [
  ["nw", "top-0 left-0 cursor-nwse-resize after:top-0 after:left-0 after:border-t-4 after:border-l-4"],
  ["ne", "top-0 right-0 cursor-nesw-resize after:top-0 after:right-0 after:border-t-4 after:border-r-4"],
  ["sw", "bottom-0 left-0 cursor-nesw-resize after:bottom-0 after:left-0 after:border-b-4 after:border-l-4"],
  ["se", "right-0 bottom-0 cursor-nwse-resize after:right-0 after:bottom-0 after:border-r-4 after:border-b-4"],
];

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const KEY_STEP = 0.02;

type Drag = { corner: CropCorner | null; from: { x: number; y: number }; start: Crop; next: Crop };

/** The turned and flipped photo with the crop box on it, and the controls for both (spec #60, decision 5). */
export function PhotoFraming({ photo, framing, shape, onTurn, onFlip, onShape, onCrop }: PhotoFramingProps) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [dragged, setDragged] = useState<Crop | null>(null);
  const { turns, flipped } = framing;
  const width = turns % 2 ? photo.height : photo.width;
  const height = turns % 2 ? photo.width : photo.height;
  const crop = dragged ?? framing.crop;

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const shown = orientPhoto(photo, turns, flipped);
    canvas.width = shown.width;
    canvas.height = shown.height;
    const image = context.createImageData(shown.width, shown.height);
    image.data.set(shown.data);
    context.putImageData(image, 0, 0);
    // iOS counts canvas memory until the canvas is emptied.
    return () => {
      canvas.width = 0;
    };
  }, [photo, turns, flipped]);

  /** The pointer's place in fractions of the photo. */
  const at = (e: PointerEvent) => {
    const rect = areaRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
  };
  const startDrag = (e: PointerEvent<HTMLElement>, corner: CropCorner | null) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { corner, from: at(e), start: framing.crop, next: framing.crop };
  };
  const moveDrag = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const to = at(e);
    d.next = d.corner ? resizeCrop(d.start, d.corner, to, shape, width, height) : moveCrop(d.start, to.x - d.from.x, to.y - d.from.y);
    setDragged(d.next);
  };
  const endDrag = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setDragged(null);
    if (d.next !== d.start) onCrop(d.next);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const arrow = ARROWS[e.key];
    if (!arrow) return;
    e.preventDefault();
    const [dx, dy] = [arrow[0] * KEY_STEP, arrow[1] * KEY_STEP];
    if (!e.shiftKey) return onCrop(moveCrop(framing.crop, dx, dy));
    // A fixed shape grows or shrinks as a whole; a free box changes the side the arrow points along.
    const grow = shape === "free" ? { x: dx, y: dy } : { x: dx + dy, y: dx + dy };
    const corner = { x: framing.crop.x + framing.crop.w + grow.x, y: framing.crop.y + framing.crop.h + grow.y };
    onCrop(resizeCrop(framing.crop, "se", corner, shape, width, height));
  };

  const percent = (v: number) => `${v * 100}%`;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div
        ref={areaRef}
        className="relative mx-auto overflow-hidden rounded-md bg-muted"
        style={{ aspectRatio: `${width} / ${height}`, width: `min(100%, ${(16 * width) / height}rem)` }}
      >
        <canvas ref={canvasRef} aria-hidden className="block size-full" />
        <button
          type="button"
          aria-label={t("designs.photoPattern.cropBox")}
          data-slot="photo-crop"
          className="absolute cursor-move touch-none border-2 border-white shadow-[0_0_0_100vmax_rgb(0_0_0/0.5)] outline-none focus-visible:inset-ring-3 focus-visible:inset-ring-black/60"
          style={{ left: percent(crop.x), top: percent(crop.y), width: percent(crop.w), height: percent(crop.h) }}
          onPointerDown={(e) => startDrag(e, null)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={onKeyDown}
        >
          {CORNERS.map(([corner, place]) => (
            <span key={corner} aria-hidden data-corner={corner} className={cn(HANDLE, place)} onPointerDown={(e) => startDrag(e, corner)} />
          ))}
        </button>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onTurn}>
          <RotateCwIcon data-icon="inline-start" />
          {t("designs.photoPattern.rotate")}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onFlip}>
          <FlipHorizontal2Icon data-icon="inline-start" />
          {t("designs.photoPattern.flip")}
        </Button>
      </div>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        spacing={1}
        value={shape}
        onValueChange={(v) => v && onShape(v as CropShape)}
        aria-label={t("designs.photoPattern.cropShape")}
        className="flex-wrap justify-center self-center"
      >
        {CROP_SHAPES.map((value) => (
          <ToggleGroupItem key={value} value={value} className="pointer-coarse:min-h-11">
            {value === "free" ? t("designs.photoPattern.cropFree") : value}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

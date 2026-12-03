import { CircleDotIcon } from "lucide-react";
import { cn } from "~/lib/utils";
import { beadPhotoSrc } from "./format";

const SIZES = {
  xs: "size-5 rounded-sm",
  sm: "size-9 rounded-md",
  md: "size-12 rounded-md",
  fill: "w-full rounded-lg",
} as const;

/**
 * The bead's identity tile, used everywhere a bead appears (card, table, detail, chips, later the designer palette).
 * - colour and photo: colour fills the tile, the photo sits as a small round inset (only at size "fill");
 * - colour only: flat colour;
 * - photo only: photo fills the tile;
 * - neither: muted placeholder.
 * A 1 px inner edge (`--swatch-edge`) keeps white and black beads visible on both themes.
 */
export function BeadSwatch({
  hex,
  imageKey,
  label,
  size = "fill",
  className,
}: {
  hex: string | null;
  imageKey: string | null;
  /** Accessible name, e.g. "Transparent Cobalt, #1f3a93". Leave out when a visible name sits next to it. */
  label?: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const photo = beadPhotoSrc(imageKey);
  return (
    <div
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("relative shrink-0 overflow-hidden bg-muted", SIZES[size], className)}
      style={hex ? { backgroundColor: hex } : undefined}
    >
      {!hex && photo && <img src={photo} alt="" loading="lazy" className="size-full object-cover" />}
      {!hex && !photo && <CircleDotIcon className="absolute inset-0 m-auto size-1/3 max-h-8 max-w-8 text-muted-foreground/70" />}
      {hex && photo && size === "fill" && (
        <img
          src={photo}
          alt=""
          loading="lazy"
          className="absolute right-2 bottom-2 aspect-square w-1/4 max-w-16 rounded-full object-cover shadow-sm ring-2 ring-background"
        />
      )}
      <span className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-swatch-edge ring-inset" />
    </div>
  );
}

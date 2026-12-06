import { hexToRgb, rgbToLab } from "~/lib/beading/color";
import { cn } from "~/lib/utils";

/** Black or white text, whichever reads better on this bead colour (CIELAB lightness). */
export function inkFor(hex: string) {
  const rgb = hexToRgb(hex);
  return rgb && rgbToLab(rgb).l > 62 ? "#111111" : "#ffffff";
}

/**
 * A palette colour with its chart symbol on top, the way a printed bead chart shows it.
 * Same hairline edge as `BeadSwatch`, so white and black beads stay visible on both themes.
 */
export function PaletteSwatch({ hex, symbol, className }: { hex: string; symbol?: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-flex size-9 shrink-0 items-center justify-center rounded-md font-mono text-sm font-semibold",
        className,
      )}
      style={{ backgroundColor: hex, color: inkFor(hex) }}
    >
      {symbol}
      <span className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-swatch-edge ring-inset" />
    </span>
  );
}

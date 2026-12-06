import { inkFor } from "~/lib/beading/color";
import { cn } from "~/lib/utils";

// The rule lives in lib (the Share image draws symbols too); the editor's components keep importing it from here.
export { inkFor };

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

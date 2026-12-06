import type { Corner } from "~/lib/beading/stitches";
import { cn } from "~/lib/utils";

const DOT: Record<Corner, [number, number]> = {
  "top-left": [7.5, 7.5],
  "top-right": [16.5, 7.5],
  "bottom-left": [7.5, 16.5],
  "bottom-right": [16.5, 16.5],
};

/**
 * A chart outline with a dot in the start corner. Drawn like a lucide icon (24 × 24, 2 px stroke, round caps), so
 * it sits in buttons next to them and takes the button's icon size.
 */
export function CornerGlyph({ corner, className }: { corner: Corner; className?: string }) {
  const [cx, cy] = DOT[corner];
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={cn("size-4", className)}
    >
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx={cx} cy={cy} r="2.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

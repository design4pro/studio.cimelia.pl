import { type CSSProperties, useId, useMemo } from "react";
import { GRID_ALPHABET } from "~/lib/beading/grid";
import { previewDrop } from "~/lib/beading/preview";
import { type BeadShapeForDesign, DEFAULT_WARP_HEX, type LoomLook, loomLookOf, type Stitch } from "~/lib/domain";
import { cn } from "~/lib/utils";
import type { Preview } from "./types";

/** Beads per line when a strand is drawn coiled. */
const STRAND_WRAP = 24;

// Drawing units. Whole numbers keep the path data short: a full 48 × 48 preview stays near 50 KB of markup.
/** Across the work: one cell's width (loom) or one bead's step along a strand line (stringing). */
const ACROSS = 20;
/** Along the work a cell is about 1.35 times its width (D / H for 11/0 beads). */
const ALONG = 27;
/**
 * Peyote and brick: a bead's diameter (D) is 28 rather than 27, so the half-bead stagger is a whole number (14).
 * Across the work a peyote bead is still ACROSS (its hole runs across); a brick bead turns, so it is STAGGER_D
 * across and ACROSS along.
 */
const STAGGER_D = 28;
/** Distance between two strand lines: a bead plus the space between lines. */
const LINE_PITCH = 43;
/** Space between a bead and the edge of its cell, on each side. */
const GAP = 2;
/** Corner radius. Round beads get round corners; cylinders stay squarer. */
const RADIUS = { round: 7, cylinder: 2 } as const;
/** Outline around each bead in `--swatch-edge`, so white beads show on a light tile and black ones on a dark tile. */
const EDGE = 1.5;
/** A loom's inner Warp: a thin line between two bead columns. It fits the 2 × GAP between beads. */
const INNER_WARP = 2;
/** An Edge warp is this many times thicker than an inner Warp (spec #153: a fixed ratio). */
const EDGE_WARP_RATIO = 2;
const EDGE_WARP = INNER_WARP * EDGE_WARP_RATIO;
/** The look of a caller that passes none: a Square end and no Warps. */
const SQUARE_LOOK: LoomLook = { loomEnding: "square", warpShown: false, warpHex: null };

type Warp = { at: number; kind: "edge" | "inner" };

/** The stroke of one Warp line: the Warp colour, thicker for an Edge warp. */
function warpStroke(w: Warp, warpHex: string | null) {
  return { stroke: warpHex ?? DEFAULT_WARP_HEX, strokeWidth: w.kind === "edge" ? EDGE_WARP : INNER_WARP };
}

/**
 * The `DesignPreview` props that come from the design rather than from its `Preview`: one place for the card and the print
 * cover. `max` is the preview's `max` (`makePreview`), so `groupCells` is counted in the same cells; omit it for the default.
 */
export function designPreviewProps(
  design: LoomLook & { stitch: Stitch; drop: number; cols: number; rows: number; beadShape: BeadShapeForDesign },
  max?: number,
) {
  return {
    stitch: design.stitch,
    groupCells: previewDrop(design.drop, design.cols, design.rows, max),
    round: design.beadShape === "round",
    look: loomLookOf(design),
    designCols: design.cols,
  };
}

/**
 * Thumbnail of a design, drawn from its downsampled `Preview` (never the full grid).
 * A loom bracelet is drawn lying down: its rows run left to right, so a long, narrow band fills a wide tile.
 * A strand is drawn as a few lines of beads, like a coiled string.
 * Peyote and brick keep their half-bead stagger, by the preview's own column (peyote) or row (brick):
 * peyote columns are grouped `groupCells` at a time and odd groups sit half a bead further along the band; odd brick
 * rows sit half a group (groupCells × half a bead) further across it. At 1 that is every other column or row.
 * Their empty beads are drawn one by one in `--bead-empty` (no outline), so the zig-zag edge shows instead of
 * a filled background rectangle.
 *
 * A loom whose `look` has `warpShown` gets its Warps behind the beads: one `<line data-warp="edge|inner">` per Warp, the two
 * Edge warps thicker. At step 1 (`designCols` equals the preview's columns) every column boundary has one; a downsampled
 * preview keeps only the two Edge warps, as an inner one would no longer line up with a real column (ADR 0012).
 * A loom with the Cone `loomEnding` also gets, whether Warps are shown or not, a `<g data-ending="cone">` at each end: the
 * same lines (in the Warp colour) running beyond the first and last rows to one point on the centre line, a band width out.
 *
 * Plan §3.13: one `<path>` per colour (at most 62 plus the background), never one element per cell.
 * Each bead is a small rectangle with a same-colour stroke and round joins. The stroke grows it to its full
 * size and rounds its corners, so a bead costs only `M x yh w v h h-w z` in the path data.
 * The outline (like the editor canvas's `--swatch-edge`) is one `<use>` of the same paths, drawn first with a
 * wider stroke. Its paint comes in through CSS variables, which reach into the `<use>` copy.
 */
export function DesignPreview({
  preview,
  stitch,
  groupCells = 1,
  round = true,
  look = SQUARE_LOOK,
  designCols = preview.cols,
  className,
}: {
  preview: Preview;
  /** The design's stitch: loom, peyote, brick or stringing. */
  stitch: Stitch;
  /**
   * Peyote and brick: preview cells per Stitch group (`previewDrop(design.drop, ...)`), so a 2- or 3-drop design keeps its
   * groups. Cells of the downsampled preview, not beads, so it is not `design.drop`.
   */
  groupCells?: number;
  /** Round beads get round corners; cylinders stay squarer. */
  round?: boolean;
  /**
   * Loom only: the Ending, whether the Warps are shown and their colour (null is black). A Cone draws bare Warps in the Warp
   * colour, beyond the first and last rows, gathering to one point a band width out; Warps shown or not (ADR 0012). It
   * covers no grid rows. Other stitches ignore it. Defaults to a Square end with no Warps.
   */
  look?: LoomLook;
  /**
   * The design's real column count. A preview with as many columns is at step 1, so each Warp lines up with a bead
   * column and all of them are drawn; a downsampled one draws only the two Edge warps. Defaults to the preview's own.
   */
  designCols?: number;
  className?: string;
}) {
  const r = round ? RADIUS.round : RADIUS.cylinder;
  const { width, height, paths, empty } = useMemo(() => buildPaths(preview, stitch, r, groupCells), [preview, stitch, r, groupCells]);
  const step1 = preview.cols === designCols;
  const loom = stitch === "loom";
  const lines = loom ? warpLines(preview.cols, step1) : [];
  const warps = look.warpShown ? lines : [];
  const cone = loom && look.loomEnding === "cone";
  // The Cone's apex lies one band width (`height`) beyond each end, on the centre line.
  const reach = cone ? height : 0;
  // The Edge warps sit on the band's long edges, half outside the grid: the viewBox grows to show them whole, for the
  // Warps and for the Cone's Edge lines alike.
  const pad = warps.length > 0 || cone ? EDGE_WARP / 2 : 0;
  const beadsId = `design-preview-${useId().replace(/[^\w-]/g, "")}`;
  const edge = { "--bead-fill": "none", "--bead-stroke": "var(--swatch-edge)", "--bead-stroke-width": r * 2 + EDGE * 2 } as CSSProperties;

  return (
    <svg
      viewBox={`${-reach} ${-pad} ${width + 2 * reach} ${height + 2 * pad}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden
      className={cn("block max-h-full max-w-full", className)}
    >
      {cone &&
        [
          { from: 0, apex: -reach },
          { from: width, apex: width + reach },
        ].map(({ from, apex }) => (
          <g key={from} data-ending="cone">
            {lines.map((w) => (
              <line key={w.at} x1={from} y1={w.at * ACROSS} x2={apex} y2={height / 2} {...warpStroke(w, look.warpHex)} />
            ))}
          </g>
        ))}
      {loom && <rect width={width} height={height} rx={r} fill="var(--bead-empty)" />}
      {warps.map((w) => (
        <line key={w.at} data-warp={w.kind} x1={0} x2={width} y1={w.at * ACROSS} y2={w.at * ACROSS} {...warpStroke(w, look.warpHex)} />
      ))}
      {empty && (
        <path d={empty} strokeLinejoin="round" style={{ fill: "var(--bead-empty)", stroke: "var(--bead-empty)", strokeWidth: r * 2 }} />
      )}
      <use href={`#${beadsId}`} style={edge} />
      <g id={beadsId} strokeLinejoin="round">
        {paths.map((p) => (
          <path
            key={p.index}
            d={p.d}
            style={{
              fill: `var(--bead-fill, ${p.fill})`,
              stroke: `var(--bead-stroke, ${p.fill})`,
              strokeWidth: `var(--bead-stroke-width, ${r * 2})`,
            }}
          />
        ))}
      </g>
    </svg>
  );
}

/**
 * The Warps of a loom band, as the bead column boundary each one lies on (0 to `cols`): the two Edge warps on the long
 * edges, and at step 1 an inner Warp between every two columns, so `cols + 1` in all.
 */
function warpLines(cols: number, step1: boolean): Warp[] {
  if (!step1)
    return [
      { at: 0, kind: "edge" },
      { at: cols, kind: "edge" },
    ];
  return Array.from({ length: cols + 1 }, (_, at) => ({ at, kind: at === 0 || at === cols ? "edge" : "inner" }));
}

/** `groupCells`: how many neighbouring preview cells make one Stitch group (peyote and brick; see `previewDrop`). */
export function buildPaths(preview: Preview, stitch: Stitch, r: number, groupCells = 1) {
  const n = preview.rows * preview.cols;
  // Each bead is drawn as its box shrunk by GAP + r on every side; the stroke (width 2r) adds r back.
  const inset = GAP + r;
  let width: number;
  let height: number;
  let beadW: number;
  let beadH: number;
  let place: (i: number) => [number, number];

  if (stitch === "stringing") {
    const wrap = Math.max(1, Math.min(STRAND_WRAP, n));
    width = wrap * ACROSS;
    height = Math.max(1, Math.ceil(n / wrap)) * LINE_PITCH - (LINE_PITCH - ALONG);
    beadW = ACROSS;
    beadH = ALONG;
    place = (i) => [(i % wrap) * ACROSS, Math.floor(i / wrap) * LINE_PITCH];
  } else if (stitch === "peyote") {
    // Transposed like loom; the odd Stitch groups (group = column ÷ groupCells) sit half a bead further along (x).
    const half = preview.cols > groupCells ? STAGGER_D / 2 : 0;
    width = Math.max(1, preview.rows) * STAGGER_D + half;
    height = Math.max(1, preview.cols) * ACROSS;
    beadW = STAGGER_D;
    beadH = ACROSS;
    place = (i) => {
      const c = i % preview.cols;
      return [Math.floor(i / preview.cols) * STAGGER_D + (Math.floor(c / groupCells) % 2 === 1 ? half : 0), c * ACROSS];
    };
  } else if (stitch === "brick") {
    // Transposed; a brick bead's hole runs along the band. Odd preview rows sit half a Stitch group further across (y).
    const half = preview.rows > 1 ? (groupCells * STAGGER_D) / 2 : 0;
    width = Math.max(1, preview.rows) * ACROSS;
    height = Math.max(1, preview.cols) * STAGGER_D + half;
    beadW = ACROSS;
    beadH = STAGGER_D;
    place = (i) => {
      const k = Math.floor(i / preview.cols);
      return [k * ACROSS, (i % preview.cols) * STAGGER_D + (k % 2 === 1 ? half : 0)];
    };
  } else {
    // Transposed: preview row → x, preview column → y.
    width = Math.max(1, preview.rows) * ALONG;
    height = Math.max(1, preview.cols) * ACROSS;
    beadW = ALONG;
    beadH = ACROSS;
    place = (i) => [Math.floor(i / preview.cols) * ALONG, (i % preview.cols) * ACROSS];
  }

  const w = Math.max(0, beadW - 2 * inset);
  const h = Math.max(0, beadH - 2 * inset);
  const bead = `h${w}v${h}h${-w}z`;
  const byColor = new Map<number, string[]>();
  const staggered = stitch === "peyote" || stitch === "brick";
  let empty = "";
  for (let i = 0; i < n; i++) {
    const index = GRID_ALPHABET.indexOf(preview.cells[i] ?? ".");
    if (index < 0 || !preview.colors[index]) {
      if (staggered) {
        const [x, y] = place(i);
        empty += `M${x + inset} ${y + inset}${bead}`;
      }
      continue;
    }
    const [x, y] = place(i);
    let parts = byColor.get(index);
    if (!parts) byColor.set(index, (parts = []));
    parts.push(`M${x + inset} ${y + inset}${bead}`);
  }

  const paths = [...byColor].map(([index, parts]) => ({ index, fill: preview.colors[index], d: parts.join("") }));
  return { width, height, paths, empty };
}

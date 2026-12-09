import { type CSSProperties, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Flip, Rotate } from "~/lib/beading/bead-mode";
import { viewTransform } from "~/lib/beading/bead-view";
import type { ChartRow, StitchLayout } from "~/lib/beading/stitches";
import { CHART_PAD } from "~/lib/beading/strand-wrap";
import type { BeadShapeForDesign } from "~/lib/domain";
import { round3 } from "~/lib/round";
import { cn } from "~/lib/utils";

/** Space around the drawing inside the frame, in CSS px (the designer's FRAME_PAD). */
const PAD = CHART_PAD;
/** A bead's short side is never drawn smaller than this, so a wide design scrolls rather than shrinking to dots. */
const MIN_BEAD_PX = 18;
/** Nor larger than this, so a small design does not get huge beads (the designer's touch fit). */
const MAX_BEAD_PX = 44;
/** Bead inset from its cell, and corner radius, as parts of the short side (the designer grid's proportions). */
const INSET = 0.06;
const RADIUS: Record<BeadShapeForDesign, number> = { round: 0.45, cylinder: 0.14 };
/** Beads of a Done line are covered by the canvas colour at this opacity, so they fade evenly, outline included. */
const DONE_VEIL = 0.7;
/** When the current bead comes closer than this to the frame's edge, the frame scrolls it back to the middle. */
const FOLLOW_MARGIN = 0.2;

export type BeadChartProps = {
  /** `stitchLayout(...)` of the design: where each cell is drawn, in mm. */
  layout: StitchLayout;
  shape: BeadShapeForDesign;
  /** Palette index per cell, -1 = empty (the decoded grid's `cells`). */
  cells: Int8Array;
  /** Hex per palette index. */
  colors: readonly string[];
  /** `rules.chart(corner)`: the Lines in reading order. */
  lines: readonly ChartRow[];
  /** Per Line of `lines`, true when it is a Done line. A new array when one changes. */
  doneLines: readonly boolean[];
  /** Index into `lines` of the current Line. */
  currentLine: number;
  /** Grid cell of the current bead; -1 for none. */
  currentCell: number;
  /**
   * The beads of the current Stitch group (`stitchGroup(...)` of the current cell, empty cells left out), marked by a dashed
   * outline. Display only: a Bead step stays one bead. None or one bead (1-drop, loom, stringing, a Fringe bead) marks nothing.
   */
  group?: readonly number[];
  /**
   * The view as shown now (`mode.effectiveView(progress)`, auto-turn's half turn included): the drawing is flipped, then
   * turned clockwise, the way the reducer maps keys and swipes. Only the picture changes. A strand is always 0 and none.
   */
  rotate?: Rotate;
  flip?: Flip;
  /** Accessible name of the drawing (what is outlined and why). */
  label: string;
  /** Accessible name of the scrolling frame. */
  regionLabel: string;
  /** Called with the frame's width in CSS px, on mount and whenever it changes: a strand lays itself out to fit it. */
  onFrameWidth?: (px: number) => void;
  className?: string;
};

type Box = { x: number; y: number; w: number; h: number };

/**
 * The chart in Bead Mode: the design in real bead proportions on `bg-canvas`, as an SVG in a scrolling frame.
 * One `<path>` per colour (and per Done state), never one element per bead, as in `DesignPreview`.
 * The current Line is outlined by a band (grid stitches; a strand is one Line, so it has none), the current bead
 * by a ring. Both are stroked twice (background, then foreground) so they show on any bead colour, in both themes.
 * Beads of Done lines are faded under a veil of the canvas colour. The frame scrolls the current bead back towards the middle when it nears an edge.
 */
export function BeadChart({
  layout,
  shape,
  cells,
  colors,
  lines,
  doneLines,
  currentLine,
  currentCell,
  group,
  rotate = 0,
  flip = "none",
  label,
  regionLabel,
  onFrameWidth,
  className,
}: BeadChartProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [frameWidth, setFrameWidth] = useState(0);
  const beadsId = `bead-chart-${useId().replace(/[^\w-]/g, "")}`;

  const reportWidth = useRef(onFrameWidth);
  reportWidth.current = onFrameWidth;
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const measure = () => {
      setFrameWidth(frame.clientWidth);
      reportWidth.current?.(frame.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const sample = layout.cols * layout.rows > 0 ? layout.box(0) : { w: 1, h: 1 };
  const short = Math.min(sample.w, sample.h);
  const turned = useMemo(() => viewTransform(rotate, flip, layout.width, layout.height), [rotate, flip, layout.width, layout.height]);
  const fit = frameWidth > 0 ? (frameWidth - 2 * PAD) / Math.max(turned.width, 1e-6) : MAX_BEAD_PX / short;
  const pxPerMm = Math.min(Math.max(fit, MIN_BEAD_PX / short), MAX_BEAD_PX / short);
  const radius = RADIUS[shape] * short;
  const inset = INSET * short;

  /** Per cell: 1 when it belongs to a Done line. */
  const doneCells = useMemo(() => {
    const out = new Uint8Array(cells.length);
    lines.forEach((line, i) => {
      if (doneLines[i]) for (const cell of line.cells) out[cell] = 1;
    });
    return out;
  }, [cells.length, lines, doneLines]);

  const paths = useMemo(
    () => beadPaths(layout, cells, colors, doneCells, inset, radius),
    [layout, cells, colors, doneCells, inset, radius],
  );

  const band = useMemo(() => {
    if (layout.kind === "strand") return null;
    const line = lines[currentLine];
    if (!line || line.cells.length === 0) return null;
    return grow(bounds(layout, line.cells), short * 0.12);
  }, [layout, lines, currentLine, short]);

  const groupBox = useMemo(() => {
    if (!group || group.length < 2) return null;
    return grow(bounds(layout, Int32Array.from(group)), short * 0.03);
  }, [layout, group, short]);

  const ring = currentCell >= 0 && currentCell < cells.length ? grow(layout.box(currentCell), short * 0.06) : null;

  // Keep the current bead in view: scroll it back to the middle when it comes near an edge (instantly on first show).
  const shown = useRef(false);
  const [ringX, ringY] = ring ? turned.point(ring.x + ring.w / 2, ring.y + ring.h / 2) : [-1, -1];
  const cx = ring ? PAD + ringX * pxPerMm : -1;
  const cy = ring ? PAD + ringY * pxPerMm : -1;
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || cx < 0 || frameWidth === 0) return;
    const mx = frame.clientWidth * FOLLOW_MARGIN;
    const my = frame.clientHeight * FOLLOW_MARGIN;
    const left = cx - frame.scrollLeft;
    const top = cy - frame.scrollTop;
    const outX = left < mx || left > frame.clientWidth - mx;
    const outY = top < my || top > frame.clientHeight - my;
    if (outX || outY) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      frame.scrollTo({
        left: outX ? cx - frame.clientWidth / 2 : frame.scrollLeft,
        top: outY ? cy - frame.clientHeight / 2 : frame.scrollTop,
        behavior: shown.current && !reduce ? "smooth" : "instant",
      });
    }
    shown.current = true;
  }, [cx, cy, frameWidth]);

  const w = turned.width * pxPerMm;
  const h = turned.height * pxPerMm;
  const edge = {
    "--bead-fill": "none",
    "--bead-stroke": "var(--swatch-edge)",
    "--bead-stroke-width": radius * 2 + 1.5 / pxPerMm,
  } as CSSProperties;

  return (
    <section
      ref={frameRef}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable by keyboard (WCAG 2.1.1).
      tabIndex={0}
      aria-label={regionLabel}
      className={cn(
        "relative min-h-0 min-w-0 overflow-auto overscroll-contain bg-canvas outline-none [scrollbar-gutter:stable] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
        className,
      )}
    >
      <div className="grid min-h-full min-w-full place-items-center" style={{ padding: PAD, width: "max-content", height: "max-content" }}>
        <svg
          role="img"
          aria-label={label}
          width={w}
          height={h}
          viewBox={`0 0 ${turned.width} ${turned.height}`}
          className="block overflow-visible"
        >
          <g transform={`matrix(${turned.matrix.join(" ")})`}>
            {paths.empty && (
              <path
                d={paths.empty}
                strokeLinejoin="round"
                style={{ fill: "var(--bead-empty)", stroke: "var(--bead-empty)", strokeWidth: radius * 2 }}
              />
            )}
            <use href={`#${beadsId}`} style={edge} />
            <g id={beadsId} strokeLinejoin="round">
              {paths.colors.map((p) => (
                <path
                  key={p.index}
                  d={p.d}
                  style={{
                    fill: `var(--bead-fill, ${p.fill})`,
                    stroke: `var(--bead-stroke, ${p.fill})`,
                    strokeWidth: `var(--bead-stroke-width, ${radius * 2})`,
                  }}
                />
              ))}
            </g>
            {paths.done && (
              <path
                d={paths.done}
                strokeLinejoin="round"
                opacity={DONE_VEIL}
                style={{ fill: "var(--canvas)", stroke: "var(--canvas)", strokeWidth: radius * 2 + 2 / pxPerMm }}
              />
            )}
            {band && <Outline box={band} rx={short * 0.3} outer={6} inner={2.5} />}
            {groupBox && (
              <g data-stitch-group={group?.length}>
                <Outline box={groupBox} rx={short * 0.4} outer={5} inner={2} dash="5 4" />
              </g>
            )}
            {ring && <Outline box={ring} rx={radius + short * 0.06} outer={6} inner={3} />}
          </g>
        </svg>
      </div>
    </section>
  );
}

/** A rectangle stroked twice, in screen px whatever the zoom: a wide background stroke, then the foreground on top. */
function Outline({ box, rx, outer, inner, dash }: { box: Box; rx: number; outer: number; inner: number; dash?: string }) {
  const common = { x: box.x, y: box.y, width: box.w, height: box.h, rx, fill: "none", vectorEffect: "non-scaling-stroke" } as const;
  return (
    <g aria-hidden>
      <rect {...common} stroke="var(--background)" strokeWidth={outer} />
      <rect {...common} stroke="var(--foreground)" strokeWidth={inner} strokeDasharray={dash} />
    </g>
  );
}

function grow(b: Box, by: number): Box {
  return { x: b.x - by, y: b.y - by, w: b.w + 2 * by, h: b.h + 2 * by };
}

function bounds(layout: StitchLayout, cells: Int32Array): Box {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const cell of cells) {
    const b = layout.box(cell);
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Path data per colour, one path of the empty cells, and one of the beads in Done lines (drawn again on top as a veil). Each bead is its box shrunk by the inset
 * plus the corner radius; the stroke (2 × radius, round joins) grows it back and rounds its corners.
 */
function beadPaths(layout: StitchLayout, cells: Int8Array, colors: readonly string[], done: Uint8Array, inset: number, radius: number) {
  const byColor = new Map<number, string[]>();
  let empty = "";
  let doneBeads = "";
  const shrink = inset + radius;
  for (let i = 0; i < cells.length; i++) {
    const b = layout.box(i);
    const w = round3(Math.max(0, b.w - 2 * shrink));
    const h = round3(Math.max(0, b.h - 2 * shrink));
    const d = `M${round3(b.x + shrink)} ${round3(b.y + shrink)}h${w}v${h}h${-w}z`;
    const v = cells[i];
    if (v < 0 || !colors[v]) {
      empty += d;
      continue;
    }
    if (done[i]) doneBeads += d;
    let parts = byColor.get(v);
    if (!parts) {
      parts = [];
      byColor.set(v, parts);
    }
    parts.push(d);
  }
  const list = [...byColor].map(([index, parts]) => ({ index, fill: colors[index], d: parts.join("") }));
  return { colors: list, empty, done: doneBeads };
}

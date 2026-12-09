// Bead Mode: Progress and its reducer (spec #26 seam B, ticket #28, ADR 0003). Pure; the UI and the server
// (`designs.saveTracker`) both use it, so the two never disagree about a Line, a Bead step or a Done line.
//
// The reading order is `rules.chart(corner, method)`: Lines, each a list of cells in pick-up order. Progress is stored in
// chart terms only: a Line index into that chart, a Bead step counted over the beads of the Line (empty cells
// skipped), Done lines as a mask over the Lines. Rotate, flip, auto-turn and the view are display settings: they
// never change where the place is, only how a key or swipe direction on screen maps to a step.
//
// View transform (the drawing code must use the same order): flip first (`h` mirrors left and right, `v` top and
// bottom, in chart space), then rotate clockwise by `rotate` degrees. Auto-turn adds a 180° turn on every Line whose
// reading direction differs from the first Line's, so the chart is always read the way Line 1 is read.
import { EMPTY, type Grid, isMaskText, MASK_ALPHABET, maskLength } from "./grid";
import { type ChartRow, type Corner, readCells, type StartMethod, type StitchRules } from "./stitches";
import { firstDir, isTop } from "./stitches/shared";

/**
 * Done lines over this many Lines are refused. Peyote on 1 000 rows has 1 999 with "Rows 1–2" and 2 000 with a starter
 * strip, and the Fringe strands of a brick Design come on top (ADR 0010).
 */
export const MAX_DONE_LINES = 4000;

export const ROTATIONS = [0, 90, 180, 270] as const;
export type Rotate = (typeof ROTATIONS)[number];
export const FLIPS = ["none", "h", "v"] as const;
export type Flip = (typeof FLIPS)[number];
export const BEAD_VIEWS = ["chart", "word", "split"] as const;
export type BeadView = (typeof BEAD_VIEWS)[number];
export const SCREEN_DIRS = ["up", "down", "left", "right"] as const;
export type ScreenDir = (typeof SCREEN_DIRS)[number];

export type Progress = {
  corner: Corner;
  /**
   * The Start method (ADR 0010), kept next to the Start corner. Absent is the stitch's default (today's start), so
   * Progress stored before the Start method existed reads as it always did; loom and stringing never have one.
   */
  method?: StartMethod;
  /** Index into `chart(corner, method)`. Always a Line that holds a bead (or 0 when the grid has none). */
  line: number;
  /** Index of the bead within the Line, empty cells not counted. */
  bead: number;
  /** Done lines: the mask encoding of the grid module (6 per character), one bit per Line of `chart(corner, method)`. */
  done: string;
  rotate: Rotate;
  flip: Flip;
  autoTurn: boolean;
  view: BeadView;
};

export type ProgressAction =
  | { type: "nextBead" }
  | { type: "prevBead" }
  | { type: "nextLine" }
  | { type: "prevLine" }
  /** A key or swipe: the direction on screen, mapped through the effective rotate and flip. */
  | { type: "move"; dir: ScreenDir }
  /** Marks (or unmarks) a Line done; the current Line when `line` is left out. */
  | { type: "setDone"; done: boolean; line?: number }
  /** Back to the first bead, no Done lines; keeps the Start corner and the view settings. */
  | { type: "reset" }
  /** Another valid corner resets the place and the Done lines and keeps the view; anything else changes nothing. */
  | { type: "setCorner"; corner: Corner }
  /** Another valid Start method (one of the stitch's `startMethods`) resets as `setCorner` does; anything else changes nothing. */
  | { type: "setMethod"; method: StartMethod }
  /** Display settings only. A strand ignores rotate, flip and auto-turn. */
  | { type: "setView"; rotate?: Rotate; flip?: Flip; autoTurn?: boolean; view?: BeadView };

export type NormaliseResult =
  | { ok: true; progress: Progress }
  /**
   * corner: not a Start corner of this stitch; method: not a Start method of this stitch; done: not a well-formed
   * mask of the Lines; lines: more than MAX_DONE_LINES.
   */
  | { ok: false; reason: "corner" | "method" | "done" | "lines" };

/** Where the place is, for counters and highlighting. */
export type Where = {
  /** Grid cell of the current bead; -1 when the grid holds no bead. */
  cell: number;
  /** The chart's numbers for this Line ([3], [1, 2] for peyote's first Line, [] for a strand). */
  rows: readonly number[];
  dir: ChartRow["dir"];
  /** 1-based number of the Fringe strand when the Line is one (ADR 0010); absent on a body Line. */
  strand?: number;
  /** 1-based; 0 when the grid holds no bead. */
  beadNumber: number;
  /** Beads in this Line. */
  beadCount: number;
  lineDone: boolean;
};

export type BeadMode = {
  /** Valid Start corners; [0] is the default. */
  corners: readonly Corner[];
  /** Valid Start methods; [0] is the default (today's start). Empty for loom and stringing. */
  methods: readonly StartMethod[];
  /** First Line with a bead, first bead, nothing done, default view. */
  initial(): Progress;
  /**
   * Stored or submitted Progress against the chart and the grid. Null or a non-object gives `initial()`. The corner
   * and the Done lines are checked and refused when wrong; the Line and Bead step are clamped to a bead that exists
   * (a Line that has no beads moves to the nearest one); a view setting that is not a known value takes its default.
   */
  normalise(raw: unknown): NormaliseResult;
  reduce(progress: Progress, action: ProgressAction): Progress;
  where(progress: Progress): Where;
  /** Rotate and flip as shown on the current Line: the stored ones plus auto-turn's half turn. */
  effectiveView(progress: Progress): { rotate: Rotate; flip: Flip };
  isDone(progress: Progress, line: number): boolean;
};

type Course = {
  lines: ChartRow[];
  /** Per Line, the cells that hold a bead, in pick-up order. */
  beads: Int32Array[];
  /** Indices of the Lines that hold at least one bead, ascending. */
  filled: number[];
};

type Vec = readonly [number, number];
const VEC: Record<ScreenDir, Vec> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const DIR_OF = (v: Vec): ScreenDir => (v[0] === 1 ? "right" : v[0] === -1 ? "left" : v[1] === 1 ? "down" : "up");

/** One quarter turn clockwise on a screen with y pointing down. */
const quarterTurn = ([x, y]: Vec): Vec => [-y, x];

/** The chart direction that shows as `dir` on screen under the view: undo the rotation, then the flip. */
function chartDirection(dir: ScreenDir, rotate: Rotate, flip: Flip): ScreenDir {
  let v = VEC[dir];
  for (let q = 0; q < (4 - rotate / 90) % 4; q++) v = quarterTurn(v);
  if (flip === "h") v = [-v[0], v[1]];
  if (flip === "v") v = [v[0], -v[1]];
  return DIR_OF(v);
}

const asEnum = <T extends string | number>(allowed: readonly T[], value: unknown, fallback: T): T =>
  (allowed as readonly unknown[]).includes(value) ? (value as T) : fallback;

const toInt = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : 0);

const lineBit = (done: string, line: number): boolean => {
  const v = MASK_ALPHABET.indexOf(done[Math.floor(line / 6)] ?? "A");
  return v >= 0 && (v & (1 << (line % 6))) !== 0;
};

function withLineBit(done: string, line: number, on: boolean): string {
  const k = Math.floor(line / 6);
  const v = MASK_ALPHABET.indexOf(done[k] ?? "A");
  const next = on ? v | (1 << (line % 6)) : v & ~(1 << (line % 6));
  return done.slice(0, k) + MASK_ALPHABET[next] + done.slice(k + 1);
}

/**
 * Bead Mode for one design: the stitch rules (reading order) and the grid (which cells hold a bead). Cheap to make;
 * keeps the reading order of each corner it has been asked about, so build it once per design and reuse it.
 * Throws RangeError when the grid and the rules are not the same size.
 */
export function beadMode(rules: StitchRules, grid: Grid): BeadMode {
  if (rules.cols !== grid.cols || rules.rows !== grid.rows)
    throw new RangeError(`Grid ${grid.cols} × ${grid.rows} does not match rules ${rules.cols} × ${rules.rows}`);
  const strand = rules.kind === "strand";
  const courses = new Map<string, Course>();

  function course(corner: Corner, method: StartMethod | undefined): Course {
    // An absent method is the stitch's default, which `chart` reads as `startMethods[0]`.
    const key = `${corner}/${method ?? ""}`;
    let c = courses.get(key);
    if (!c) {
      const lines = rules.chart(corner, method);
      // A Fringe strand ends at its first empty cell, so the beads below a gap are not part of its Line (D14).
      const beads = lines.map((line) => readCells(line, grid.cells).filter((cell) => grid.cells[cell] !== EMPTY));
      const filled: number[] = [];
      beads.forEach((b, i) => {
        if (b.length > 0) filled.push(i);
      });
      c = { lines, beads, filled };
      courses.set(key, c);
    }
    return c;
  }

  const courseOf = (p: Progress) => course(p.corner, p.method);

  /** The nearest bead at or after (line, bead): a Line without beads moves to the next one that has, else the last. */
  function snap(c: Course, lineIn: number, beadIn: number): { line: number; bead: number } {
    if (c.filled.length === 0) return { line: 0, bead: 0 };
    const want = Math.min(Math.max(toInt(lineIn), 0), c.lines.length - 1);
    const next = c.filled.find((i) => i >= want);
    const line = next ?? c.filled[c.filled.length - 1];
    const count = c.beads[line].length;
    if (line === want) return { line, bead: Math.min(Math.max(toInt(beadIn), 0), count - 1) };
    return { line, bead: next === undefined ? count - 1 : 0 };
  }

  const initialView = { rotate: 0 as Rotate, flip: "none" as Flip, autoTurn: false, view: "chart" as BeadView };

  function fresh(corner: Corner, method: StartMethod | undefined, view: Pick<Progress, "rotate" | "flip" | "autoTurn" | "view">): Progress {
    const c = course(corner, method);
    const { line, bead } = snap(c, 0, 0);
    // The key is left out when there is no method, so Progress without one stays as it was stored.
    return { corner, ...(method === undefined ? {} : { method }), line, bead, done: "A".repeat(maskLength(c.lines.length)), ...view };
  }

  const viewOf = (p: Progress) => ({ rotate: p.rotate, flip: p.flip, autoTurn: p.autoTurn, view: p.view });

  /** The method Progress reads as: the one it holds, else the stitch's default. */
  const methodOf = (p: Progress): StartMethod | undefined => p.method ?? rules.startMethods[0];

  function moveTo(p: Progress, line: number, bead: number): Progress {
    return p.line === line && p.bead === bead ? p : { ...p, line, bead };
  }

  function nextBead(p: Progress): Progress {
    const c = courseOf(p);
    const at = snap(c, p.line, p.bead);
    if (c.filled.length === 0) return p;
    if (at.bead + 1 < c.beads[at.line].length) return moveTo(p, at.line, at.bead + 1);
    const next = c.filled.find((i) => i > at.line);
    return next === undefined ? moveTo(p, at.line, at.bead) : moveTo(p, next, 0);
  }

  function prevBead(p: Progress): Progress {
    const c = courseOf(p);
    const at = snap(c, p.line, p.bead);
    if (c.filled.length === 0) return p;
    if (at.bead > 0) return moveTo(p, at.line, at.bead - 1);
    const before = c.filled.filter((i) => i < at.line);
    const prev = before[before.length - 1];
    return prev === undefined ? moveTo(p, at.line, at.bead) : moveTo(p, prev, c.beads[prev].length - 1);
  }

  function nextLine(p: Progress): Progress {
    const c = courseOf(p);
    const at = snap(c, p.line, p.bead);
    const next = c.filled.find((i) => i > at.line);
    return next === undefined ? moveTo(p, at.line, at.bead) : moveTo(p, next, 0);
  }

  function prevLine(p: Progress): Progress {
    const c = courseOf(p);
    const at = snap(c, p.line, p.bead);
    const before = c.filled.filter((i) => i < at.line);
    const prev = before[before.length - 1];
    return prev === undefined ? moveTo(p, at.line, at.bead) : moveTo(p, prev, 0);
  }

  function effectiveView(p: Progress): { rotate: Rotate; flip: Flip } {
    if (strand) return { rotate: 0, flip: "none" };
    const c = courseOf(p);
    const line = snap(c, p.line, p.bead).line;
    // A Fringe strand runs down whichever way the body was read, so auto-turn leaves it alone (D14).
    const turned =
      rules.canAutoTurn &&
      p.autoTurn &&
      c.lines[line] !== undefined &&
      c.lines[line].strand === undefined &&
      c.lines[line].dir !== c.lines[0].dir;
    return { rotate: turned ? (((p.rotate + 180) % 360) as Rotate) : p.rotate, flip: p.flip };
  }

  function move(p: Progress, dir: ScreenDir): Progress {
    const c = courseOf(p);
    const line = c.lines[snap(c, p.line, p.bead).line];
    if (!line) return p;
    const view = effectiveView(p);
    const chartDir = chartDirection(dir, view.rotate, view.flip);
    if (line.strand !== undefined) {
      // A Fringe strand runs down the chart: the vertical keys step its beads. The strands lie side by side, left to right
      // from a left corner and right to left from a right one, so the sideways keys step to the next or previous strand.
      if (chartDir === "down") return nextBead(p);
      if (chartDir === "up") return prevBead(p);
      return (chartDir === "right") === (firstDir(p.corner) === "ltr") ? nextLine(p) : prevLine(p);
    }
    if (chartDir === "left" || chartDir === "right") return (chartDir === "right") === (line.dir === "ltr") ? nextBead(p) : prevBead(p);
    if (strand) return p; // one Line: vertical keys have nowhere to go
    // Lines advance down the grid from a top corner and up from a bottom one.
    return (chartDir === "down") === isTop(p.corner) ? nextLine(p) : prevLine(p);
  }

  function setDone(p: Progress, done: boolean, lineIn: number | undefined): Progress {
    const c = courseOf(p);
    const line = lineIn === undefined ? snap(c, p.line, p.bead).line : lineIn;
    if (!Number.isInteger(line) || line < 0 || line >= c.lines.length || lineBit(p.done, line) === done) return p;
    return { ...p, done: withLineBit(p.done, line, done) };
  }

  function setView(p: Progress, a: Extract<ProgressAction, { type: "setView" }>): Progress {
    const next = {
      ...p,
      rotate: strand ? 0 : asEnum(ROTATIONS, a.rotate, p.rotate),
      flip: strand ? "none" : asEnum(FLIPS, a.flip, p.flip),
      autoTurn: strand ? false : typeof a.autoTurn === "boolean" ? a.autoTurn : p.autoTurn,
      view: asEnum(BEAD_VIEWS, a.view, p.view),
    } satisfies Progress;
    return next.rotate === p.rotate && next.flip === p.flip && next.autoTurn === p.autoTurn && next.view === p.view ? p : next;
  }

  const defaultCorner = rules.startCorners[0];

  return {
    corners: rules.startCorners,
    methods: rules.startMethods,
    initial: () => fresh(defaultCorner, undefined, initialView),
    normalise(raw) {
      if (typeof raw !== "object" || raw === null) return { ok: true, progress: fresh(defaultCorner, undefined, initialView) };
      const r = raw as Record<string, unknown>;
      const corner = r.corner === undefined ? defaultCorner : rules.startCorners.find((k) => k === r.corner);
      if (corner === undefined) return { ok: false, reason: "corner" };
      // Absent stays absent (the default start); a method the stitch does not have is refused like a foreign corner.
      const method = r.method === undefined ? undefined : rules.startMethods.find((m) => m === r.method);
      if (r.method !== undefined && method === undefined) return { ok: false, reason: "method" };
      const c = course(corner, method);
      if (c.lines.length > MAX_DONE_LINES) return { ok: false, reason: "lines" };
      const done = r.done === undefined ? "A".repeat(maskLength(c.lines.length)) : r.done;
      if (typeof done !== "string") return { ok: false, reason: "done" };
      if (done.length > maskLength(MAX_DONE_LINES)) return { ok: false, reason: "lines" };
      if (!isMaskText(done, c.lines.length)) return { ok: false, reason: "done" };
      const { line, bead } = snap(c, toInt(r.line), toInt(r.bead));
      const view = strand
        ? { ...initialView, view: asEnum(BEAD_VIEWS, r.view, initialView.view) }
        : {
            rotate: asEnum(ROTATIONS, r.rotate, initialView.rotate),
            flip: asEnum(FLIPS, r.flip, initialView.flip),
            autoTurn: r.autoTurn === true,
            view: asEnum(BEAD_VIEWS, r.view, initialView.view),
          };
      return { ok: true, progress: { corner, ...(method === undefined ? {} : { method }), line, bead, done, ...view } };
    },
    reduce(p, a) {
      switch (a.type) {
        case "nextBead":
          return nextBead(p);
        case "prevBead":
          return prevBead(p);
        case "nextLine":
          return nextLine(p);
        case "prevLine":
          return prevLine(p);
        case "move":
          return move(p, a.dir);
        case "setDone":
          return setDone(p, a.done, a.line);
        case "reset":
          return fresh(p.corner, p.method, viewOf(p));
        case "setCorner":
          return a.corner === p.corner || !rules.startCorners.includes(a.corner) ? p : fresh(a.corner, p.method, viewOf(p));
        case "setMethod":
          return a.method === methodOf(p) || !rules.startMethods.includes(a.method) ? p : fresh(p.corner, a.method, viewOf(p));
        case "setView":
          return setView(p, a);
      }
    },
    where(p) {
      const c = courseOf(p);
      const at = snap(c, p.line, p.bead);
      const line = c.lines[at.line];
      const beads = c.beads[at.line];
      if (!line || !beads) return { cell: -1, rows: [], dir: "ltr", beadNumber: 0, beadCount: 0, lineDone: false };
      return {
        cell: beads.length > 0 ? beads[at.bead] : -1,
        rows: line.rows,
        dir: line.dir,
        ...(line.strand !== undefined ? { strand: line.strand } : {}),
        beadNumber: beads.length > 0 ? at.bead + 1 : 0,
        beadCount: beads.length,
        lineDone: lineBit(p.done, at.line),
      };
    },
    effectiveView,
    isDone: (p, line) => Number.isInteger(line) && line >= 0 && line < courseOf(p).lines.length && lineBit(p.done, line),
  };
}

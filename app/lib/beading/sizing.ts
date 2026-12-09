// Bead sizes a design can use, and planning a design's size from a wrist or from bead counts
// (plan bead-designer-phase-2 §3.6; research §2, §4). Pure.
import type { BeadShapeForDesign, Cord, Stitch } from "~/lib/domain";
import { normalizeSizeLabel, resolveGeometry } from "./geometry";
import { MAX_CELLS, MAX_COLS, MAX_ROWS } from "./grid";
import { dropOf, minCols, stitchLayout } from "./stitches";

export const DESIGN_BEAD_KEYS = ["round-15", "round-11", "round-8", "round-6", "cyl-11", "cyl-10", "cyl-8"] as const;
export type DesignBeadKey = (typeof DESIGN_BEAD_KEYS)[number];

/** UI labels are translated under `designs.bead.<key>`. Each has a generic geometry row, so D and H are never null. */
export const DESIGN_BEADS: Record<DesignBeadKey, { beadSize: string; beadShape: BeadShapeForDesign }> = {
  "round-15": { beadSize: "15/0", beadShape: "round" },
  "round-11": { beadSize: "11/0", beadShape: "round" },
  "round-8": { beadSize: "8/0", beadShape: "round" },
  "round-6": { beadSize: "6/0", beadShape: "round" },
  "cyl-11": { beadSize: "11/0", beadShape: "cylinder" },
  "cyl-10": { beadSize: "10/0", beadShape: "cylinder" },
  "cyl-8": { beadSize: "8/0", beadShape: "cylinder" },
};

/** The key for a stored bead size and shape, or null when it is not one of DESIGN_BEADS. */
export function designBeadKey(beadSize: string, beadShape: string): DesignBeadKey | null {
  const size = normalizeSizeLabel(beadSize);
  for (const key of DESIGN_BEAD_KEYS) {
    const b = DESIGN_BEADS[key];
    if (b.beadSize === size && b.beadShape === beadShape) return key;
  }
  return null;
}

/** Fallback when the geometry table has no D or H (cannot happen for DESIGN_BEADS): 2 × 1.5 mm. */
const FALLBACK_D = 2;
const FALLBACK_H = 1.5;

export type DesignBeadGeometry = {
  /** mm across a loom row (H, the length along the hole); along the strand for stringing. */
  beadW: number;
  /** mm along a loom work (D, the diameter); the drawn height for stringing. */
  beadH: number;
  beadsPerGram: number | null;
};

/** Cell size and beads per gram of a design's bead, from the generic geometry row (P1 §3.2). */
export function designBeadGeometry(bead: { beadSize: string; beadShape: BeadShapeForDesign } | DesignBeadKey): DesignBeadGeometry {
  const { beadSize, beadShape } = typeof bead === "string" ? DESIGN_BEADS[bead] : bead;
  const g = resolveGeometry({ sizeLabel: beadSize, shape: beadShape });
  return { beadW: g.lengthMm ?? FALLBACK_H, beadH: g.diameterMm ?? FALLBACK_D, beadsPerGram: g.beadsPerGram };
}

export type SizeInput =
  | {
      mode: "wrist";
      stitch: Stitch;
      bead: DesignBeadKey;
      wristCm: number;
      easeCm: number;
      claspMm: number;
      /** Loom, peyote, brick: one of widthMm / cols. Stringing: neither. */
      widthMm?: number;
      cols?: number;
      /** Peyote and brick: beads picked up together (1 to 3, default 1); the columns come out a multiple of it. */
      drop?: number;
    }
  | {
      mode: "count";
      stitch: Stitch;
      bead: DesignBeadKey;
      cols: number;
      /** Peyote and brick: beads picked up together (1 to 3, default 1); the columns come out a multiple of it. */
      drop?: number;
      /** Grid rows (peyote: half the peyote rows; the form converts). */
      rows: number;
      /** For the finished length only. Default: defaultsFor(stitch, null).claspMm. */
      claspMm?: number;
    };

export type SizeProblem = "too_long" | "too_wide" | "too_big" | "too_small";

export type SizePlan = {
  cols: number;
  rows: number;
  beadworkLengthMm: number;
  finishedLengthMm: number;
  widthMm: number;
  /**
   * Set when a limit was hit: "too_long" (rows > 1000), "too_wide" (cols > 150), "too_big" (cells > 30 000),
   * "too_small" (rows < 1, or cols < minCols({ stitch })).
   */
  problem: null | SizeProblem;
};

/** Ease 1.5 cm and clasp 10 mm; elastic (stringing): ease 0.5 cm and clasp 0. */
export function defaultsFor(stitch: Stitch, cord: Cord | null): { easeCm: number; claspMm: number } {
  return stitch === "stringing" && cord === "elastic" ? { easeCm: 0.5, claspMm: 0 } : { easeCm: 1.5, claspMm: 10 };
}

/**
 * Rules (research §4, §2; plan beadbrush-parity-phase-3a §3.6): finished length = wrist + ease;
 * target beadwork T = finished − clasp.
 * Loom: rows = round(T / D), cols = round(widthMm / H) or the given cols.
 * Peyote: rows = round((T − D/2) / D), cols = round(widthMm / H) or the given cols.
 * Brick: rows = round(T / H), cols = round((widthMm − drop·D/2) / D) or the given cols.
 * Stringing: cols = 1, rows = round(T / H).
 * The target picks the rows. The returned lengths and width are what the whole rows give, from
 * `stitchLayout` (lengthMm, widthMm; finished = beadwork + clasp), so /designs/new, the Materials panel and
 * the list card show the same number (A35).
 */
export function planSize(input: SizeInput): SizePlan {
  const { beadW: h, beadH: d } = designBeadGeometry(input.bead);
  const stringing = input.stitch === "stringing";
  // Peyote and brick count columns in whole Stitch groups (D10): the width is rounded to the nearest multiple of the
  // Drop count, a tie going up. Loom and stringing have no Drop count.
  const drop = dropOf(input.stitch, input.drop);
  const wholeGroups = (n: number) => (drop > 1 ? Math.round(n / drop) * drop : n);
  let cols: number;
  let rows: number;
  let claspMm: number;
  if (input.mode === "wrist") {
    claspMm = input.claspMm;
    // The target beadwork picks the rows; the returned lengths are what those whole rows give.
    const target = (input.wristCm + input.easeCm) * 10 - input.claspMm;
    const widthMm = input.widthMm ?? 0;
    if (stringing) {
      cols = 1;
      rows = Math.round(target / h);
    } else if (input.stitch === "peyote") {
      rows = Math.round((target - d / 2) / d);
      cols = wholeGroups(input.cols != null ? Math.round(input.cols) : Math.round(widthMm / h));
    } else if (input.stitch === "brick") {
      rows = Math.round(target / h);
      cols = wholeGroups(input.cols != null ? Math.round(input.cols) : Math.round((widthMm - (drop * d) / 2) / d));
    } else {
      rows = Math.round(target / d);
      cols = input.cols != null ? Math.round(input.cols) : Math.round(widthMm / h);
    }
  } else {
    cols = stringing ? 1 : wholeGroups(Math.round(input.cols));
    rows = Math.round(input.rows);
    claspMm = input.claspMm ?? defaultsFor(input.stitch, null).claspMm;
  }
  const layout = stitchLayout({ stitch: input.stitch, cols, rows, drop, beadW: h, beadH: d });
  const beadworkLengthMm = layout.lengthMm;
  const finishedLengthMm = beadworkLengthMm + (claspMm || 0);
  const widthMm = layout.widthMm;

  let problem: SizePlan["problem"] = null;
  if (!Number.isFinite(rows) || !Number.isFinite(cols) || rows < 1 || cols < minCols({ stitch: input.stitch, drop })) problem = "too_small";
  else if (cols > MAX_COLS) problem = "too_wide";
  else if (rows > MAX_ROWS) problem = "too_long";
  else if (cols * rows > MAX_CELLS) problem = "too_big";

  return { cols, rows, beadworkLengthMm, finishedLengthMm, widthMm, problem };
}

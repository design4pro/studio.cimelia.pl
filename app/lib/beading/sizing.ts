// Bead sizes a design can use, and planning a design's size from a wrist or from bead counts
// (plan bead-designer-phase-2 §3.6; research §2, §4). Pure.
import type { BeadShapeForDesign, Cord, DesignStitch } from "~/lib/domain";
import { normalizeSizeLabel, resolveGeometry } from "./geometry";
import { MAX_CELLS, MAX_COLS, MAX_ROWS } from "./grid";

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
      stitch: DesignStitch;
      bead: DesignBeadKey;
      wristCm: number;
      easeCm: number;
      claspMm: number;
      /** Loom: one of widthMm / cols. Stringing: neither. */
      widthMm?: number;
      cols?: number;
    }
  | {
      mode: "count";
      stitch: DesignStitch;
      bead: DesignBeadKey;
      cols: number;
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
  /** Set when a limit was hit: "too_long" (rows > 1000), "too_wide" (cols > 150), "too_big" (cells > 30 000), "too_small". */
  problem: null | SizeProblem;
};

/** Ease 1.5 cm and clasp 10 mm; elastic (stringing): ease 0.5 cm and clasp 0. */
export function defaultsFor(stitch: DesignStitch, cord: Cord | null): { easeCm: number; claspMm: number } {
  return stitch === "stringing" && cord === "elastic" ? { easeCm: 0.5, claspMm: 0 } : { easeCm: 1.5, claspMm: 10 };
}

/**
 * Rules (research §4, §2): finished length = wrist + ease; beadwork = finished − clasp.
 * Loom: rows = round(beadwork / D), cols = round(widthMm / H) or the given cols, width = cols × H.
 * Stringing: cols = 1, rows = round(beadwork / H), width = D.
 * The target beadwork picks the rows. The returned lengths are what the whole rows give (loom rows × D,
 * stringing rows × H; finished = that + clasp), so /designs/new, the Materials panel and the list card
 * show the same number (A35).
 */
export function planSize(input: SizeInput): SizePlan {
  const { beadW: h, beadH: d } = designBeadGeometry(input.bead);
  const stringing = input.stitch === "stringing";
  let cols: number;
  let rows: number;
  let claspMm: number;
  if (input.mode === "wrist") {
    claspMm = input.claspMm;
    // The target beadwork picks the rows; the returned lengths are what those whole rows give.
    const target = (input.wristCm + input.easeCm) * 10 - input.claspMm;
    if (stringing) {
      cols = 1;
      rows = Math.round(target / h);
    } else {
      rows = Math.round(target / d);
      cols = input.cols != null ? Math.round(input.cols) : Math.round((input.widthMm ?? 0) / h);
    }
  } else {
    cols = stringing ? 1 : Math.round(input.cols);
    rows = Math.round(input.rows);
    claspMm = input.claspMm ?? defaultsFor(input.stitch, null).claspMm;
  }
  const beadworkLengthMm = stringing ? rows * h : rows * d;
  const finishedLengthMm = beadworkLengthMm + (claspMm || 0);
  const widthMm = stringing ? d : cols * h;

  let problem: SizePlan["problem"] = null;
  if (!Number.isFinite(rows) || !Number.isFinite(cols) || rows < 1 || cols < 1) problem = "too_small";
  else if (cols > MAX_COLS) problem = "too_wide";
  else if (rows > MAX_ROWS) problem = "too_long";
  else if (cols * rows > MAX_CELLS) problem = "too_big";

  return { cols, rows, beadworkLengthMm, finishedLengthMm, widthMm, problem };
}

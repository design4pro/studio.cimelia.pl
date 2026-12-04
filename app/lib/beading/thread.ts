// Thread and cord estimate (plan bead-designer-phase-2 §3.6; research §3.1). Pure. The UI always shows "≈".
import type { Cord, Stitch } from "~/lib/domain";

export type ThreadEstimate = {
  kind: "loom" | "wire" | "elastic" | "needle";
  /**
   * Loom: warp count and the length of each; weft total. Stringing: one length. Needle (peyote, brick): the
   * total and the number of 1.5 m working threads. All lengths in cm, rounded up to 5 cm.
   */
  warps?: { count: number; eachCm: number };
  weftCm?: number;
  /** Needle only: working threads of NEEDLE_THREAD_MM. */
  threads?: number;
  totalCm: number;
};

/** Tail left on each end of a warp thread, cm. */
const WARP_TAIL_CM = 25;
const WEFT_FACTOR = 1.15;
const WIRE_EXTRA_CM = 20;
const ELASTIC_EXTRA_CM = 15;
/** Needle stitches: thread per pass = width × 1.2. */
const NEEDLE_FACTOR = 1.2;
/** One working length of thread, mm. */
const NEEDLE_THREAD_MM = 1500;
/** Tails per working thread: 2 × 15 cm, in mm. */
const NEEDLE_TAILS_MM = 300;

/** Rounded up to the next 5 cm (float noise below 1e-9 cm is ignored, so 60.0000000001 stays 60). */
const up5 = (cm: number) => Math.max(0, Math.ceil(cm / 5 - 1e-9) * 5);

/**
 * Loom: warps = cols + 1, each = beadwork length + 2 × 25 cm tail; weft = rows × 2 × width × 1.15.
 * Stringing: wire = length + 20 cm, elastic = length + 15 cm (no cord yet counts as wire).
 * Peyote and brick (plan beadbrush-parity-phase-3a §3.6): passes = peyote 2 × rows − 1 (rows 1–2 are one
 * pass), brick rows; beaded = passes × width × 1.2; threads = max(1, ⌈beaded / 1.5 m⌉);
 * total = beaded + threads × 30 cm of tails.
 */
export function threadEstimate(input: {
  stitch: Stitch;
  cord: Cord | null;
  cols: number;
  rows: number;
  beadworkLengthMm: number;
  widthMm: number;
}): ThreadEstimate {
  const beadworkCm = input.beadworkLengthMm / 10;
  if (input.stitch === "stringing") {
    const kind = input.cord ?? "wire";
    const extra = kind === "elastic" ? ELASTIC_EXTRA_CM : WIRE_EXTRA_CM;
    return { kind, totalCm: up5(beadworkCm + extra) };
  }
  if (input.stitch === "peyote" || input.stitch === "brick") {
    const passes = input.stitch === "peyote" ? 2 * input.rows - 1 : input.rows;
    const beadedMm = Math.max(0, passes) * input.widthMm * NEEDLE_FACTOR;
    const threads = Math.max(1, Math.ceil(beadedMm / NEEDLE_THREAD_MM));
    return { kind: "needle", threads, totalCm: up5((beadedMm + threads * NEEDLE_TAILS_MM) / 10) };
  }
  const warps = { count: input.cols + 1, eachCm: up5(beadworkCm + 2 * WARP_TAIL_CM) };
  const weftCm = up5((input.rows * 2 * input.widthMm * WEFT_FACTOR) / 10);
  return { kind: "loom", warps, weftCm, totalCm: warps.count * warps.eachCm + weftCm };
}

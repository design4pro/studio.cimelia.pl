// Thread and cord estimate (plan bead-designer-phase-2 §3.6; research §3.1). Pure. The UI always shows "≈".
import type { Cord, DesignStitch } from "~/lib/domain";

export type ThreadEstimate = {
  kind: "loom" | "wire" | "elastic";
  /** Loom: warp count and the length of each; weft total. Stringing: one length. All in cm, rounded up to 5 cm. */
  warps?: { count: number; eachCm: number };
  weftCm?: number;
  totalCm: number;
};

/** Tail left on each end of a warp thread, cm. */
const WARP_TAIL_CM = 25;
const WEFT_FACTOR = 1.15;
const WIRE_EXTRA_CM = 20;
const ELASTIC_EXTRA_CM = 15;

/** Rounded up to the next 5 cm (float noise below 1e-9 cm is ignored, so 60.0000000001 stays 60). */
const up5 = (cm: number) => Math.max(0, Math.ceil(cm / 5 - 1e-9) * 5);

/**
 * Loom: warps = cols + 1, each = beadwork length + 2 × 25 cm tail; weft = rows × 2 × width × 1.15.
 * Stringing: wire = length + 20 cm, elastic = length + 15 cm (no cord yet counts as wire).
 */
export function threadEstimate(input: {
  stitch: DesignStitch;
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
  const warps = { count: input.cols + 1, eachCm: up5(beadworkCm + 2 * WARP_TAIL_CM) };
  const weftCm = up5((input.rows * 2 * input.widthMm * WEFT_FACTOR) / 10);
  return { kind: "loom", warps, weftCm, totalCm: warps.count * warps.eachCm + weftCm };
}

// Bead geometry defaults (research §1.1) and how a catalog bead's own values override them.
// Pure: no server imports, so the UI, the service and later the designer can all use it.
import type { Finish, Shape } from "~/lib/domain";
import { round3 } from "~/lib/round";

export type GeometryField = "diameterMm" | "lengthMm" | "holeMm" | "beadsPerGram";

export type BeadGeometry = {
  diameterMm: number | null; // D
  lengthMm: number | null; // H, along the hole
  holeMm: number | null;
  beadsPerGram: number | null;
  /** Per field: "custom" = the bead's own value, "default" = from the table, "none" = unknown. */
  source: Record<GeometryField, "custom" | "default" | "none">;
  /** Which table row matched: brand + line + size, a generic shape + size row, or nothing. */
  match: "line" | "generic" | "none";
  /** Display ranges from the research, e.g. lengthMm [2.2, 2.7]. Only for default values. */
  ranges: Partial<Record<GeometryField, [number, number]>>;
  /** True when the research marks the default as uncertain (Miyuki 6/0 bpg, Toho Aiko bpg). */
  uncertain: GeometryField[];
};

type GeometryInput = {
  brand?: string | null;
  series?: string | null;
  manufacturerCode?: string | null;
  sizeLabel?: string | null;
  shape?: Shape | null;
  diameterMm?: number | null;
  lengthMm?: number | null;
  holeMm?: number | null;
  beadsPerGram?: number | null;
};

const FIELDS: GeometryField[] = ["diameterMm", "lengthMm", "holeMm", "beadsPerGram"];

/** A value from the research: a single number, or a [min, max] range whose middle is used for calculations. */
type Spec = number | [number, number];
type Row = { values: Record<GeometryField, number>; ranges: Partial<Record<GeometryField, [number, number]>>; uncertain: GeometryField[] };

function row(d: Spec, h: Spec, hole: Spec, bpg: Spec, uncertain: GeometryField[] = []): Row {
  const specs: Record<GeometryField, Spec> = { diameterMm: d, lengthMm: h, holeMm: hole, beadsPerGram: bpg };
  const values = {} as Record<GeometryField, number>;
  const ranges: Row["ranges"] = {};
  for (const f of FIELDS) {
    const s = specs[f];
    if (Array.isArray(s)) {
      values[f] = round3((s[0] + s[1]) / 2);
      ranges[f] = s;
    } else {
      values[f] = s;
    }
  }
  return { values, ranges, uncertain };
}

// Research §1.1. Key: `${brand} ${line} ${size}`, all lowercase. "~3.0" in the research is a single value.
const LINE_ROWS: Record<string, Row> = {
  "miyuki round 15/0": row(1.5, 1.0, 0.7, 250),
  "miyuki round 11/0": row(2.0, 1.36, 0.7, 109),
  "miyuki round 8/0": row(3.0, [2.2, 2.7], 1.1, 38),
  "miyuki round 6/0": row([3.8, 4.0], 3.0, [1.2, 1.5], [10, 13], ["beadsPerGram"]),
  "toho round 15/0": row(1.5, 1.0, 0.4, [269, 287]),
  "toho round 11/0": row(2.2, 1.5, [0.7, 0.8], 106),
  "toho round 8/0": row(3.0, 2.5, [0.9, 1.0], 42),
  "toho round 6/0": row(4.0, 3.0, [1.1, 1.2], 17),
  "miyuki delica 11/0": row(1.6, 1.3, 0.8, 193),
  "miyuki delica 10/0": row(2.15, 1.7, 1.0, 100),
  "miyuki delica 8/0": row(3.0, 2.7, 1.45, 30),
  "toho aiko 11/0": row(1.6, 1.3, 0.8, [155, 199], ["beadsPerGram"]),
  "toho treasure 11/0": row(1.7, 1.3, 0.7, 200),
};

/** Generic round = average of the Miyuki and Toho round rows; the range spans both. Generic cylinder = Delica (research §1.2). */
function average(a: Row, b: Row): Row {
  const values = {} as Record<GeometryField, number>;
  const ranges: Row["ranges"] = {};
  for (const f of FIELDS) {
    values[f] = round3((a.values[f] + b.values[f]) / 2);
    const lo = Math.min(a.ranges[f]?.[0] ?? a.values[f], b.ranges[f]?.[0] ?? b.values[f]);
    const hi = Math.max(a.ranges[f]?.[1] ?? a.values[f], b.ranges[f]?.[1] ?? b.values[f]);
    if (lo !== hi) ranges[f] = [lo, hi];
  }
  return { values, ranges, uncertain: [...new Set([...a.uncertain, ...b.uncertain])] };
}

const GENERIC_ROWS: Record<string, Row> = {
  ...Object.fromEntries(
    ["15/0", "11/0", "8/0", "6/0"].map((size) => [
      `round ${size}`,
      average(LINE_ROWS[`miyuki round ${size}`], LINE_ROWS[`toho round ${size}`]),
    ]),
  ),
  "cylinder 11/0": LINE_ROWS["miyuki delica 11/0"],
  "cylinder 10/0": LINE_ROWS["miyuki delica 10/0"],
  "cylinder 8/0": LINE_ROWS["miyuki delica 8/0"],
};

/** Miyuki Delica codes name their size: DB- 11/0, DBM- 10/0, DBL- 8/0. Another brand's code says nothing. */
function delicaSizeFromCode(bead: Pick<GeometryInput, "brand" | "manufacturerCode">) {
  const brand = bead.brand?.trim().toLowerCase() || null;
  if (brand !== null && brand !== "miyuki") return null;
  const c = bead.manufacturerCode?.trim().toUpperCase() ?? "";
  if (c.startsWith("DBM-")) return "10/0";
  if (c.startsWith("DBL-")) return "8/0";
  if (c.startsWith("DB-")) return "11/0";
  return null;
}

/** The size and shape a bead counts as: a Delica code names both; else its own size label, and an empty shape is round. */
export function resolveSizeAndShape(bead: Pick<GeometryInput, "brand" | "manufacturerCode" | "sizeLabel" | "shape">): {
  sizeLabel: string | null;
  shape: Shape;
} {
  const codeSize = delicaSizeFromCode(bead);
  if (codeSize) return { sizeLabel: codeSize, shape: "cylinder" };
  return { sizeLabel: normalizeSizeLabel(bead.sizeLabel), shape: bead.shape ?? "round" };
}

function findRow(bead: GeometryInput): { row: Row; match: "line" | "generic" } | null {
  const brand = bead.brand?.trim().toLowerCase() || null;
  const series = bead.series?.trim().toLowerCase() || null;
  const size = normalizeSizeLabel(bead.sizeLabel);

  const codeSize = delicaSizeFromCode(bead);
  if (codeSize) {
    const hit = LINE_ROWS[`miyuki delica ${codeSize}`];
    if (hit) return { row: hit, match: "line" };
  }
  if (!size) return null;
  if (brand && series) {
    const hit = LINE_ROWS[`${brand} ${series} ${size}`];
    if (hit) return { row: hit, match: "line" };
  }
  const shape = bead.shape ?? "round";
  if (shape === "round" || shape === "cylinder") {
    const hit = GENERIC_ROWS[`${shape} ${size}`];
    if (hit) return { row: hit, match: "generic" };
  }
  return null;
}

/** Bead values where set, table defaults for the rest. Never throws. */
export function resolveGeometry(bead: GeometryInput): BeadGeometry {
  const found = findRow(bead);
  const out: BeadGeometry = {
    diameterMm: null,
    lengthMm: null,
    holeMm: null,
    beadsPerGram: null,
    source: { diameterMm: "none", lengthMm: "none", holeMm: "none", beadsPerGram: "none" },
    match: found?.match ?? "none",
    ranges: {},
    uncertain: [],
  };
  for (const f of FIELDS) {
    const own = bead[f];
    if (own != null && Number.isFinite(own)) {
      out[f] = own;
      out.source[f] = "custom";
    } else if (found) {
      out[f] = found.row.values[f];
      out.source[f] = "default";
      const range = found.row.ranges[f];
      if (range) out.ranges[f] = range;
      if (found.row.uncertain.includes(f)) out.uncertain.push(f);
    }
  }
  return out;
}

/** "11/0", "11/o", "11o", "11 / 0", "size 11" → "11/0"; anything else → null. */
export function normalizeSizeLabel(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const m = /^(?:size\s*)?(\d{1,2})\s*(?:\/\s*[0o]|o|\.0)?$/i.exec(raw.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return n > 0 ? `${n}/0` : null;
}

const usableBpg = (g: Pick<BeadGeometry, "beadsPerGram">) =>
  g.beadsPerGram != null && Number.isFinite(g.beadsPerGram) && g.beadsPerGram > 0 ? g.beadsPerGram : null;

/** Grams for `count` beads, rounded to 0.1. Null when beadsPerGram is unknown. */
export function beadsToGrams(count: number, g: Pick<BeadGeometry, "beadsPerGram">): number | null {
  const bpg = usableBpg(g);
  return bpg == null ? null : Math.round((count / bpg) * 10) / 10;
}

/** Beads in `grams`, rounded to whole beads. Null when beadsPerGram is unknown. */
export function gramsToBeads(grams: number, g: Pick<BeadGeometry, "beadsPerGram">): number | null {
  const bpg = usableBpg(g);
  return bpg == null ? null : Math.round(grams * bpg);
}

/** Finishes the research says are heavier (metallic, galvanized, *-lined). UI shows a hint, values are not changed. */
export function isHeavyFinish(finish: Finish | null | undefined): boolean {
  if (!finish) return false;
  return finish === "metallic" || finish === "galvanized" || finish.endsWith("-lined");
}

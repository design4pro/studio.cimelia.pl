/**
 * Bead geometry defaults (plan docs/plans/bead-designer-phase-1-catalog.md §3.2, §6).
 * Expected values come from research §1.1 (docs/plans/bead-designer-research.md): where the
 * research gives a range, the default is the middle of it and the range is kept for display.
 */
import { describe, expect, it } from "vitest";
import {
  beadsToGrams,
  type BeadGeometry,
  type GeometryField,
  gramsToBeads,
  isHeavyFinish,
  normalizeSizeLabel,
  resolveGeometry,
} from "~/lib/beading/geometry";

const FIELDS: GeometryField[] = ["diameterMm", "lengthMm", "holeMm", "beadsPerGram"];

/** Values within 0.01 (the table has at most two decimals; generic rows are averages). */
function expectValues(g: BeadGeometry, want: Record<GeometryField, number>) {
  for (const f of FIELDS) {
    expect(g[f], f).not.toBeNull();
    expect(Math.abs((g[f] as number) - want[f]), `${f}: got ${g[f]}, want ${want[f]}`).toBeLessThanOrEqual(0.01);
  }
}

type Row = {
  brand: string;
  series: string;
  size: string;
  want: Record<GeometryField, number>;
  ranges?: Partial<Record<GeometryField, [number, number]>>;
};

// Research §1.1, one row per brand + line + size. Middle of each range; "~x" counts as x.
const TABLE: Row[] = [
  { brand: "Miyuki", series: "Round", size: "15/0", want: { diameterMm: 1.5, lengthMm: 1.0, holeMm: 0.7, beadsPerGram: 250 } },
  { brand: "Miyuki", series: "Round", size: "11/0", want: { diameterMm: 2.0, lengthMm: 1.36, holeMm: 0.7, beadsPerGram: 109 } },
  {
    brand: "Miyuki",
    series: "Round",
    size: "8/0",
    want: { diameterMm: 3.0, lengthMm: 2.45, holeMm: 1.1, beadsPerGram: 38 },
    ranges: { lengthMm: [2.2, 2.7] },
  },
  {
    brand: "Miyuki",
    series: "Round",
    size: "6/0",
    want: { diameterMm: 3.9, lengthMm: 3.0, holeMm: 1.35, beadsPerGram: 11.5 },
    ranges: { diameterMm: [3.8, 4.0], holeMm: [1.2, 1.5], beadsPerGram: [10, 13] },
  },
  {
    brand: "Toho",
    series: "Round",
    size: "15/0",
    want: { diameterMm: 1.5, lengthMm: 1.0, holeMm: 0.4, beadsPerGram: 278 },
    ranges: { beadsPerGram: [269, 287] },
  },
  {
    brand: "Toho",
    series: "Round",
    size: "11/0",
    want: { diameterMm: 2.2, lengthMm: 1.5, holeMm: 0.75, beadsPerGram: 106 },
    ranges: { holeMm: [0.7, 0.8] },
  },
  {
    brand: "Toho",
    series: "Round",
    size: "8/0",
    want: { diameterMm: 3.0, lengthMm: 2.5, holeMm: 0.95, beadsPerGram: 42 },
    ranges: { holeMm: [0.9, 1.0] },
  },
  {
    brand: "Toho",
    series: "Round",
    size: "6/0",
    want: { diameterMm: 4.0, lengthMm: 3.0, holeMm: 1.15, beadsPerGram: 17 },
    ranges: { holeMm: [1.1, 1.2] },
  },
  { brand: "Miyuki", series: "Delica", size: "11/0", want: { diameterMm: 1.6, lengthMm: 1.3, holeMm: 0.8, beadsPerGram: 193 } },
  { brand: "Miyuki", series: "Delica", size: "10/0", want: { diameterMm: 2.15, lengthMm: 1.7, holeMm: 1.0, beadsPerGram: 100 } },
  { brand: "Miyuki", series: "Delica", size: "8/0", want: { diameterMm: 3.0, lengthMm: 2.7, holeMm: 1.45, beadsPerGram: 30 } },
  {
    brand: "Toho",
    series: "Aiko",
    size: "11/0",
    want: { diameterMm: 1.6, lengthMm: 1.3, holeMm: 0.8, beadsPerGram: 177 },
    ranges: { beadsPerGram: [155, 199] },
  },
  { brand: "Toho", series: "Treasure", size: "11/0", want: { diameterMm: 1.7, lengthMm: 1.3, holeMm: 0.7, beadsPerGram: 200 } },
];

describe("resolveGeometry: research §1.1 table rows", () => {
  it.each(TABLE.map((r) => [`${r.brand} ${r.series} ${r.size}`, r] as const))("%s", (_label, row) => {
    const g = resolveGeometry({ brand: row.brand, series: row.series, sizeLabel: row.size });
    expect(g.match).toBe("line");
    expectValues(g, row.want);
    for (const f of FIELDS) expect(g.source[f]).toBe("default");
    for (const [f, range] of Object.entries(row.ranges ?? {})) {
      expect(g.ranges[f as GeometryField], `range of ${f}`).toEqual(range);
    }
  });

  it("acceptance 4: TOHO Round 8/0 gives D 3.0, H 2.5, hole 0.95, bpg 42, all defaults", () => {
    const g = resolveGeometry({ brand: "TOHO", series: "Round", sizeLabel: "8/0" });
    expect(g.match).toBe("line");
    expect(g.diameterMm).toBeCloseTo(3.0, 5);
    expect(g.lengthMm).toBeCloseTo(2.5, 5);
    expect(g.holeMm).toBeCloseTo(0.95, 5);
    expect(g.beadsPerGram).toBeCloseTo(42, 5);
    expect(g.source).toEqual({ diameterMm: "default", lengthMm: "default", holeMm: "default", beadsPerGram: "default" });
  });
});

describe("resolveGeometry: matching rules", () => {
  it("brand is compared case-insensitively: TOHO, Toho and toho give the same row", () => {
    const a = resolveGeometry({ brand: "TOHO", series: "Round", sizeLabel: "11/0" });
    const b = resolveGeometry({ brand: "Toho", series: "Round", sizeLabel: "11/0" });
    const c = resolveGeometry({ brand: "toho", series: "round", sizeLabel: "11/0" });
    expect(a.match).toBe("line");
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });

  it.each([
    ["DB-0010", { diameterMm: 1.6, lengthMm: 1.3, holeMm: 0.8, beadsPerGram: 193 }],
    ["DBM-0010", { diameterMm: 2.15, lengthMm: 1.7, holeMm: 1.0, beadsPerGram: 100 }],
    ["DBL-0010", { diameterMm: 3.0, lengthMm: 2.7, holeMm: 1.45, beadsPerGram: 30 }],
  ])("Miyuki code %s resolves to its Delica size with no series and no size label", (code, want) => {
    const g = resolveGeometry({ brand: "Miyuki", manufacturerCode: code, sizeLabel: null });
    expect(g.match).toBe("line");
    expectValues(g, want);
  });

  it("generic round 11/0 (no brand, no shape) is the average of the Miyuki and Toho rows", () => {
    const g = resolveGeometry({ sizeLabel: "11/0" });
    expect(g.match).toBe("generic");
    // (2.0 + 2.2) / 2, (1.36 + 1.5) / 2, (0.7 + 0.75) / 2, (109 + 106) / 2
    expectValues(g, { diameterMm: 2.1, lengthMm: 1.43, holeMm: 0.725, beadsPerGram: 107.5 });
    for (const f of FIELDS) expect(g.source[f]).toBe("default");
  });

  it("null shape is treated as round, explicit round gives the same generic row", () => {
    const none = resolveGeometry({ sizeLabel: "11/0", shape: null });
    const round = resolveGeometry({ sizeLabel: "11/0", shape: "round" });
    expect(round.match).toBe("generic");
    expect(none).toEqual(round);
  });

  it("generic cylinder 11/0 gets the Delica 11/0 values", () => {
    const g = resolveGeometry({ sizeLabel: "11/0", shape: "cylinder" });
    expect(g.match).toBe("generic");
    expectValues(g, { diameterMm: 1.6, lengthMm: 1.3, holeMm: 0.8, beadsPerGram: 193 });
  });

  it("an unknown brand with a known size falls back to the generic row", () => {
    const g = resolveGeometry({ brand: "Preciosa", series: "Rocaille", sizeLabel: "8/0" });
    expect(g.match).toBe("generic");
  });

  it.each([["3mm"], [null]])("unknown size %j: match none, fields null, source none", (sizeLabel) => {
    const g = resolveGeometry({ brand: "TOHO", series: "Round", sizeLabel });
    expect(g.match).toBe("none");
    for (const f of FIELDS) {
      expect(g[f]).toBeNull();
      expect(g.source[f]).toBe("none");
    }
  });

  it("unknown size still returns the bead's own values as custom", () => {
    const g = resolveGeometry({ sizeLabel: "3mm", diameterMm: 3, beadsPerGram: 20 });
    expect(g.match).toBe("none");
    expect(g.diameterMm).toBe(3);
    expect(g.source.diameterMm).toBe("custom");
    expect(g.beadsPerGram).toBe(20);
    expect(g.source.beadsPerGram).toBe("custom");
    expect(g.lengthMm).toBeNull();
    expect(g.source.lengthMm).toBe("none");
  });

  it("acceptance 6: one override is custom, the other three keep their defaults", () => {
    const g = resolveGeometry({ brand: "TOHO", series: "Round", sizeLabel: "8/0", lengthMm: 2.8 });
    expect(g.lengthMm).toBe(2.8);
    expect(g.source).toEqual({ diameterMm: "default", lengthMm: "custom", holeMm: "default", beadsPerGram: "default" });
    expect(g.diameterMm).toBeCloseTo(3.0, 5);
    expect(g.holeMm).toBeCloseTo(0.95, 5);
    expect(g.beadsPerGram).toBeCloseTo(42, 5);
  });

  it("ranges and uncertain: Miyuki 8/0 length range, Miyuki 6/0 and Toho Aiko bpg uncertain", () => {
    expect(resolveGeometry({ brand: "Miyuki", series: "Round", sizeLabel: "8/0" }).ranges.lengthMm).toEqual([2.2, 2.7]);
    expect(resolveGeometry({ brand: "Miyuki", series: "Round", sizeLabel: "6/0" }).uncertain).toContain("beadsPerGram");
    expect(resolveGeometry({ brand: "Toho", series: "Aiko", sizeLabel: "11/0" }).uncertain).toContain("beadsPerGram");
    expect(resolveGeometry({ brand: "Toho", series: "Round", sizeLabel: "8/0" }).uncertain).toEqual([]);
  });

  it("never throws on odd input", () => {
    expect(() => resolveGeometry({})).not.toThrow();
    expect(() => resolveGeometry({ brand: "", series: "", sizeLabel: "", manufacturerCode: "" })).not.toThrow();
    expect(resolveGeometry({}).match).toBe("none");
  });
});

describe("normalizeSizeLabel", () => {
  it.each(["11/0", "11/o", "11o", "11 / 0", "size 11"])("%j -> 11/0", (raw) => {
    expect(normalizeSizeLabel(raw)).toBe("11/0");
  });

  it('"8.0" -> 8/0', () => {
    expect(normalizeSizeLabel("8.0")).toBe("8/0");
  });

  it.each([["3mm"], [""], [null], [undefined]])("%j -> null", (raw) => {
    expect(normalizeSizeLabel(raw)).toBeNull();
  });
});

describe("beadsToGrams / gramsToBeads", () => {
  it("1000 beads at 42/g is 23.8 g (rounded to 0.1)", () => {
    expect(beadsToGrams(1000, { beadsPerGram: 42 })).toBe(23.8);
  });

  it("10 g at 42/g is 420 beads (whole number)", () => {
    expect(gramsToBeads(10, { beadsPerGram: 42 })).toBe(420);
  });

  it("rounds beads to a whole number", () => {
    expect(gramsToBeads(1, { beadsPerGram: 107.5 })).toBe(108);
  });

  it("null beadsPerGram gives null", () => {
    expect(beadsToGrams(1000, { beadsPerGram: null })).toBeNull();
    expect(gramsToBeads(10, { beadsPerGram: null })).toBeNull();
  });
});

describe("isHeavyFinish", () => {
  it.each(["metallic", "galvanized", "silver-lined"] as const)("%s is heavy", (finish) => {
    expect(isHeavyFinish(finish)).toBe(true);
  });

  it.each(["transparent", "matte"] as const)("%s is not heavy", (finish) => {
    expect(isHeavyFinish(finish)).toBe(false);
  });

  it("null and undefined are not heavy", () => {
    expect(isHeavyFinish(null)).toBe(false);
    expect(isHeavyFinish(undefined)).toBe(false);
  });
});

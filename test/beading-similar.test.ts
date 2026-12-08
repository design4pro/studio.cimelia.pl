// Similar colours, spec #75, ticket #82: the ΔE bands and which Beads are offered.
import { describe, expect, it } from "vitest";
import { deltaEBand, matchSuggestions, similarColors } from "~/lib/beading/similar";

describe("story 12: ΔE bands", () => {
  it.each([
    [0, "nearIdentical"],
    [0.999, "nearIdentical"],
    [1, "veryClose"],
    [1.999, "veryClose"],
    [2, "close"],
    [4.999, "close"],
    [5, "similar"],
    [9.999, "similar"],
    [10, null],
    [100, null],
  ] as const)("ΔE %s is %s", (deltaE, band) => {
    expect(deltaEBand(deltaE)).toBe(band);
  });
});

// Greys, so the expected differences follow by hand from the lightness term alone (ΔE = ΔL / SL) against #808080:
// #818181 ≈ 0.4, #848484 ≈ 1.5, #898989 ≈ 3.3, #8f8f8f ≈ 5.4, #949494 ≈ 7.0, #a0a0a0 ≈ 10.9.
const bead = (id: string, colorHex: string | null) => ({ id, colorHex });
const ids = (groups: ReturnType<typeof similarColors<ReturnType<typeof bead>>>) =>
  groups.map((g) => [g.band, ...g.matches.map((m) => m.bead.id)]);

describe("similar colours of one colour", () => {
  it("stories 12 and 13: groups the Beads under ΔE 10 into the bands, closest first inside a band", () => {
    const candidates = [
      bead("7.0", "#949494"),
      bead("10.9", "#a0a0a0"),
      bead("1.5", "#848484"),
      bead("5.4", "#8f8f8f"),
      bead("3.3", "#898989"),
      bead("0.4", "#818181"),
      bead("0", "#808080"),
    ];
    const groups = similarColors("#808080", candidates, null);
    expect(ids(groups)).toEqual([
      ["nearIdentical", "0", "0.4"],
      ["veryClose", "1.5"],
      ["close", "3.3"],
      ["similar", "5.4", "7.0"],
    ]);
    expect(groups[1].matches[0].deltaE).toBeCloseTo(1.5, 1);
  });

  it("story 16: leaves out the entry's own Bead, not another Bead of the very same colour", () => {
    const candidates = [bead("own", "#808080"), bead("twin", "#808080")];
    expect(ids(similarColors("#808080", candidates, "own"))).toEqual([["nearIdentical", "twin"]]);
  });

  it("story 19: is empty when no Bead lies within ΔE 10, and offers no Bead without a colour", () => {
    expect(similarColors("#808080", [bead("far", "#a0a0a0"), bead("none", null)], null)).toEqual([]);
  });
});

describe("match to beads suggestions (ticket #83)", () => {
  const custom = (label: string, hex: string) => ({ kind: "custom" as const, label, hex });
  const pairs = (rows: { entry: { label: string }; bead: { id: string } }[]) => rows.map((r) => [r.entry.label, r.bead.id]);

  it("story 22: pairs each Custom colour, in Palette order, with its nearest Bead and the ΔE; a Bead entry gets no row", () => {
    const palette = [custom("grey", "#808080"), { kind: "bead" as const, label: "own", hex: "#808080" }, custom("light", "#a0a0a0")];
    // The nearest wins, not the first candidate that is close.
    const rows = matchSuggestions(palette, [bead("3.3", "#898989"), bead("1.5", "#848484"), bead("same", "#a0a0a0")]);
    expect(pairs(rows)).toEqual([
      ["grey", "1.5"],
      ["light", "same"],
    ]);
    expect(rows[0].entry).toBe(palette[0]);
    expect(rows[0].deltaE).toBeCloseTo(1.5, 1);
    expect(rows[1].deltaE).toBe(0);
  });

  it("story 23: has no threshold, so a far Bead is still offered", () => {
    expect(pairs(matchSuggestions([custom("black", "#000000")], [bead("white", "#ffffff")]))).toEqual([["black", "white"]]);
  });

  it("story 15: never offers a Bead with no colour, and suggests nothing when no Bead has one", () => {
    const grey = [custom("grey", "#808080")];
    expect(pairs(matchSuggestions(grey, [bead("none", null), bead("far", "#000000")]))).toEqual([["grey", "far"]]);
    expect(matchSuggestions(grey, [bead("none", null)])).toEqual([]);
    expect(matchSuggestions(grey, [])).toEqual([]);
  });
});

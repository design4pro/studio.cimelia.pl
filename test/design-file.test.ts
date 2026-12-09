/**
 * Design file module (spec #42, ticket #43; ADR 0011; seam B, pure). `toDesignFile` builds the file
 * from a design's stored row and the current data of its Beads; `readDesignFile` checks any parsed JSON and gives
 * back a file or a message. No database, no network. Decisions are the spec's Q1 to Q21.
 */
import { describe, expect, it } from "vitest";
import { readDesignFile, toDesignFile } from "~/lib/beading/design-file";
import { GRID_ALPHABET, MAX_CELLS } from "~/lib/beading/grid";
import { SYMBOLS } from "~/lib/beading/palette";

type Source = Parameters<typeof toDesignFile>[0];
type Beads = Parameters<typeof toDesignFile>[1];

/** A 4 × 3 loom design: one linked bead (b1), one whose bead is gone (b-gone) and one custom colour. */
function source(over: Partial<Source> = {}): Source {
  return {
    name: "Loom cuff",
    stitch: "loom",
    beadSize: "11/0",
    beadShape: "round",
    cols: 4,
    rows: 3,
    drop: 1,
    fringeRows: 0,
    grid: "01.2" + "0120" + "....",
    mask: "BA",
    palette: [
      { kind: "bead", beadId: "b1", symbol: "A", hex: "#1a2b3c", code: "TR-11-8", label: "Toho Round 11/0 Cobalt" },
      { kind: "bead", beadId: "b-gone", symbol: "B", hex: "#aa0000", code: "DB-0001", label: "Delica Red" },
      { kind: "custom", symbol: "*", hex: "#00ff00", label: "Green" },
    ],
    wristCm: 16,
    easeCm: 1.5,
    claspMm: 10,
    cord: null,
    loomEnding: "square",
    warpShown: false,
    warpHex: null,
    collection: "Winter",
    ...over,
  };
}

const beads = (): Beads => new Map([["b1", { brand: "TOHO", manufacturerCode: "TR-11-8" }]]);

describe("toDesignFile", () => {
  it("decision Q1: holds the format, version and exactly the pattern fields, in a fixed order", () => {
    const file = toDesignFile(source(), beads());
    expect(Object.keys(file)).toEqual([
      "format",
      "version",
      "name",
      "stitch",
      "bead",
      "cols",
      "rows",
      "drop",
      "fringeRows",
      "grid",
      "mask",
      "palette",
      "wrist",
      "ease",
      "clasp",
      "cord",
      "ending",
      "warpShown",
      "warpHex",
      "collection",
    ]);
    expect(file).toMatchObject({
      format: "cimelia-design",
      version: 3,
      name: "Loom cuff",
      stitch: "loom",
      bead: "round-11",
      cols: 4,
      rows: 3,
      drop: 1,
      fringeRows: 0,
      grid: "01.20120....",
      mask: "BA",
      wrist: 16,
      ease: 1.5,
      clasp: 10,
      cord: null,
      ending: "square",
      warpShown: false,
      warpHex: null,
      collection: "Winter",
    });
  });

  it("spec #153 story 17: a loom Design's Ending, Warps shown and Warp colour are written under ending, warpShown and warpHex", () => {
    const file = toDesignFile(source({ loomEnding: "cone", warpShown: true, warpHex: "#c0392b" }), beads());
    expect(file).toMatchObject({ ending: "cone", warpShown: true, warpHex: "#c0392b" });
  });

  it("spec #153 story 17: a Design that is not a loom is written with the defaults, whatever its row holds", () => {
    const row = { loomEnding: "cone", warpShown: true, warpHex: "#c0392b" } as const;
    const rows: Partial<Source>[] = [
      { ...row, stitch: "peyote", beadSize: "8/0", beadShape: "round" },
      { ...row, stitch: "brick", beadSize: "11/0", beadShape: "cylinder" },
      {
        ...row,
        stitch: "stringing",
        beadSize: "6/0",
        beadShape: "round",
        cols: 1,
        rows: 12,
        grid: ".".repeat(12),
        mask: null,
        palette: [],
      },
    ];
    for (const over of rows) {
      expect(toDesignFile(source(over), beads())).toMatchObject({ ending: "square", warpShown: false, warpHex: null });
    }
  });

  it("decision Q1: leaves out ids, revision, preview, Progress and Deduction even when the row carries them", () => {
    const row = {
      ...source(),
      id: "design-1",
      userId: "user-1",
      revision: "rev-9",
      preview: { w: 1 },
      trackerState: { line: 3, done: "AA" },
      beadworkLengthMm: 12,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as Source;
    const text = JSON.stringify(toDesignFile(row, beads()));
    for (const word of [
      "design-1",
      "user-1",
      "rev-9",
      "preview",
      "trackerState",
      "tracker",
      "done",
      "deduction",
      "beadId",
      "b1",
      "b-gone",
    ]) {
      expect(text).not.toContain(word);
    }
  });

  it("decision Q7: a bead colour carries its brand and code from the current Bead, with its hex and label", () => {
    const file = toDesignFile(source(), new Map([["b1", { brand: "Toho", manufacturerCode: "TR-11-8B" }]]));
    expect(file.palette[0]).toEqual({
      kind: "bead",
      symbol: "A",
      hex: "#1a2b3c",
      label: "Toho Round 11/0 Cobalt",
      brand: "Toho",
      code: "TR-11-8B",
    });
  });

  it("decision Q17: a colour whose Bead was deleted is a custom colour with its stored hex and label", () => {
    const file = toDesignFile(source(), beads());
    expect(file.palette[1]).toEqual({ kind: "custom", symbol: "B", hex: "#aa0000", label: "Delica Red" });
    expect(file.palette[2]).toEqual({ kind: "custom", symbol: "*", hex: "#00ff00", label: "Green" });
  });

  it("a Bead with no brand or no code is still a bead colour, with only what it has", () => {
    const file = toDesignFile(source(), new Map([["b1", { brand: null, manufacturerCode: "TR-11-8" }]]));
    expect(file.palette[0]).toEqual({
      kind: "bead",
      symbol: "A",
      hex: "#1a2b3c",
      label: "Toho Round 11/0 Cobalt",
      code: "TR-11-8",
    });
  });

  it("maps a stored bead size and shape to the bead key, and refuses one that is not a design bead", () => {
    expect(toDesignFile(source({ beadSize: "10/0", beadShape: "cylinder" }), beads()).bead).toBe("cyl-10");
    expect(() => toDesignFile(source({ beadSize: "9/0", beadShape: "round" }), beads())).toThrow(RangeError);
  });

  it("shortens a Bead name longer than a colour label may be, so the file stays readable", () => {
    const long = "ł".repeat(150);
    const row = source({ palette: [{ kind: "bead", beadId: "b1", symbol: "A", hex: "#1a2b3c", code: "X", label: long }] });
    expect(toDesignFile(row, beads()).palette[0].label).toBe("ł".repeat(80));
  });
});

/** Writes a file and reads it back through text, the way a download and an upload do. */
function viaText(file: unknown): unknown {
  return JSON.parse(JSON.stringify(file));
}

function readOk(json: unknown) {
  const result = readDesignFile(json);
  if (!result.ok) throw new Error(`expected a file, got: ${result.message}`);
  return result.file;
}

describe("readDesignFile: a good file", () => {
  it("toDesignFile then readDesignFile gives back the same design", () => {
    const written = toDesignFile(source(), beads());
    expect(readOk(viaText(written))).toEqual(written);
  });

  it("gives back the same design for every stitch and bead key", () => {
    const rows: Partial<Source>[] = [
      { stitch: "peyote", beadSize: "8/0", beadShape: "round" },
      { stitch: "brick", beadSize: "11/0", beadShape: "cylinder" },
      { stitch: "stringing", beadSize: "6/0", beadShape: "round", cols: 1, rows: 12, grid: ".".repeat(12), mask: null, palette: [] },
    ];
    for (const row of rows) {
      const written = toDesignFile(source(row), beads());
      expect(readOk(viaText(written))).toEqual(written);
    }
  });

  it("decision Q2: ignores a bead id, and a field of ours, that a file carries", () => {
    const written = viaText(toDesignFile(source(), beads())) as Record<string, unknown>;
    const palette = (written.palette as Record<string, unknown>[]).map((e) => ({ ...e, beadId: "someone-elses-bead" }));
    const file = readOk({
      ...written,
      palette,
      id: "x",
      userId: "u",
      revision: "r",
      preview: {},
      trackerState: { done: "A" },
      deduction: {},
    });
    const text = JSON.stringify(file);
    for (const word of ["someone-elses-bead", "userId", "revision", "preview", "trackerState", "deduction"]) {
      expect(text).not.toContain(word);
    }
    expect(file).toEqual(readOk(written));
  });

  it("writes compact JSON, with the keys in the order of the file", () => {
    const text = JSON.stringify(toDesignFile(source(), beads()));
    expect(text).toMatch(
      /^\{"format":"cimelia-design","version":3,"name":"Loom cuff","stitch":"loom","bead":"round-11","cols":4,"rows":3,"drop":1,"fringeRows":0,"grid":/,
    );
    expect(text).not.toContain("\n");
  });

  it("a settings field that is null stays null, and a collection with only spaces becomes null", () => {
    const written = viaText(toDesignFile(source({ wristCm: null, easeCm: null, claspMm: null, collection: null }), beads())) as Record<
      string,
      unknown
    >;
    const file = readOk({ ...written, collection: "   " });
    expect(file).toMatchObject({ wrist: null, ease: null, clasp: null, cord: null, collection: null });
  });

  it("decision 45: a 2-drop peyote design and a brick design with Fringe come back with their drop and fringeRows", () => {
    const rows: [Partial<Source>, number, number][] = [
      [{ stitch: "peyote", cols: 4, rows: 3, drop: 2, grid: ".".repeat(12), mask: null }, 2, 0],
      [{ stitch: "peyote", cols: 6, rows: 3, drop: 3, grid: ".".repeat(18), mask: null }, 3, 0],
      [{ stitch: "brick", cols: 6, rows: 4, drop: 3, fringeRows: 3, grid: ".".repeat(24), mask: null }, 3, 3],
      // Near miss of "leaves no body row": one body row is enough.
      [{ stitch: "brick", cols: 4, rows: 4, drop: 1, fringeRows: 3, grid: ".".repeat(16), mask: null }, 1, 3],
    ];
    for (const [row, drop, fringeRows] of rows) {
      const written = toDesignFile(source(row), beads());
      expect(written).toMatchObject({ version: 3, drop, fringeRows });
      expect(readOk(viaText(written))).toEqual(written);
    }
  });

  it("spec #153 story 17: a Cone Design with Warps and a Warp colour comes back with all three, and so does one with no colour", () => {
    for (const over of [
      { loomEnding: "cone", warpShown: true, warpHex: "#c0392b" },
      { loomEnding: "cone", warpShown: false, warpHex: null },
      { loomEnding: "square", warpShown: true, warpHex: null },
    ] as const) {
      const written = toDesignFile(source(over), beads());
      expect(readOk(viaText(written))).toEqual(written);
      expect(readOk(viaText(written))).toMatchObject({ ending: over.loomEnding, warpShown: over.warpShown, warpHex: over.warpHex });
    }
  });

  it("spec #153 story 17: a Warp colour in capitals is read in lower case, as the settings form does", () => {
    expect(readOk({ ...good({ loomEnding: "cone", warpShown: true, warpHex: "#C0392B" }) })).toMatchObject({ warpHex: "#c0392b" });
  });

  it("spec #153 story 17: a Warp colour with a space around it is trimmed, as the settings form does", () => {
    for (const spaced of [" #c0392b", "#c0392b ", " #C0392B\n"]) {
      expect(readOk({ ...good({ loomEnding: "cone", warpShown: true }), warpHex: spaced })).toMatchObject({ warpHex: "#c0392b" });
    }
    // Near miss: the trim does not make a colour of five digits one.
    expect(refusal({ ...good(), warpHex: " #c0392 " })).toMatch(/^warpHex: Warp colour must be a hex colour/);
    expect(refusal({ ...good(), warpHex: "#c0392" })).toMatch(/^warpHex: Warp colour must be a hex colour/);
  });
});

describe("readDesignFile: a version 2 file", () => {
  /** A file as Studio wrote it before the Ending and Warps: version 2, with drop and fringeRows and none of the three. */
  const v2 = (over: Json = {}): Json => {
    const { ending: _ending, warpShown: _warpShown, warpHex: _warpHex, ...rest } = good();
    return { ...rest, version: 2, ...over };
  };

  it("spec #153 story 18: is read as version 3 with a Square ending, Warps off and no Warp colour", () => {
    const file = readOk(v2());
    expect(file).toMatchObject({ version: 3, ending: "square", warpShown: false, warpHex: null, name: "Loom cuff", grid: "01.20120...." });
    expect(file).toEqual(readOk(good()));
  });

  it("spec #153 story 18: keeps the Drop count and Fringe a version 2 file carries (a 2-drop brick design)", () => {
    const brick = v2({ stitch: "brick", cols: 4, rows: 4, drop: 2, fringeRows: 1, grid: ".".repeat(16), mask: null });
    expect(readOk(brick)).toMatchObject({ version: 3, stitch: "brick", drop: 2, fringeRows: 1, ending: "square", warpShown: false });
  });

  it("spec #153 story 18: an ending, warpShown or warpHex key in a version 2 file is not read (version 2 never had one)", () => {
    expect(readOk(v2({ ending: "cone", warpShown: true, warpHex: "#c0392b" }))).toMatchObject({
      ending: "square",
      warpShown: false,
      warpHex: null,
    });
  });

  it("spec #153 story 18: a version 2 file is held to the rules of its pattern (a grid of the wrong length is refused)", () => {
    expect(refusal(v2({ grid: "01.20120..." }))).toMatch(/^grid: Grid length must be cols × rows/);
  });
});

describe("readDesignFile: a version 1 file", () => {
  /** A file as Studio wrote it before version 2: no drop, no fringeRows, and none of the Ending and Warps. */
  const v1 = (over: Json = {}): Json => {
    const { drop: _drop, fringeRows: _fringeRows, ending: _ending, warpShown: _warpShown, warpHex: _warpHex, ...rest } = good();
    return { ...rest, version: 1, ...over };
  };

  it("decision 46: is read as version 3 with Drop count 1, no Fringe, a Square ending and Warps off", () => {
    const file = readOk(v1());
    expect(file).toMatchObject({
      version: 3,
      drop: 1,
      fringeRows: 0,
      ending: "square",
      warpShown: false,
      warpHex: null,
      name: "Loom cuff",
      cols: 4,
      rows: 3,
      grid: "01.20120....",
    });
    // The same design the current file of the same pattern gives.
    expect(file).toEqual(readOk(good()));
  });

  it("spec #153 story 18: a version 1 file never has the Ending and Warps (an ending key in it is not read)", () => {
    expect(readOk(v1({ ending: "cone", warpShown: true, warpHex: "#c0392b" }))).toMatchObject({
      ending: "square",
      warpShown: false,
      warpHex: null,
    });
  });

  it("decision 46: a peyote or brick file of version 1 is read as 1-drop", () => {
    const peyote = readOk(v1({ stitch: "peyote", cols: 3, rows: 4, grid: ".".repeat(12), mask: null }));
    expect(peyote).toMatchObject({ stitch: "peyote", cols: 3, drop: 1, fringeRows: 0 });
    expect(readOk(v1({ stitch: "brick", cols: 3, rows: 4, grid: ".".repeat(12), mask: null }))).toMatchObject({ drop: 1, fringeRows: 0 });
  });

  it("decision 46: a drop or fringeRows key in a version 1 file is not read (version 1 never had one)", () => {
    expect(readOk(v1({ drop: 3, fringeRows: 2 }))).toMatchObject({ drop: 1, fringeRows: 0 });
  });

  it("decision 47: a version 1 file is held to the version 1 rules (a grid of the wrong length is refused)", () => {
    expect(refusal(v1({ grid: "01.20120..." }))).toMatch(/^grid: Grid length must be cols × rows/);
  });

  it("decision 48: a version 1 file does not make the version number lenient (1 to 3 only)", () => {
    expect(refusal(v1({ version: 4 }))).toMatch(/^version: /);
    expect(refusal(v1({ version: "1" }))).toMatch(/^version: /);
  });
});

// ---------------------------------------------------------------------------------------------
// Refusals. Every case is a near miss of a good file: one thing changed, the rest still right.

type Json = Record<string, unknown>;
const good = (over: Partial<Source> = {}) => viaText(toDesignFile(source(over), beads())) as Json;

function refusal(json: unknown): string {
  const result = readDesignFile(json);
  if (result.ok) throw new Error("expected a refusal, the file was read");
  expect(result.message.length).toBeGreaterThan(5);
  return result.message;
}

/** The first palette entry of a good file with one field changed. */
function withEntry(index: number, change: Json): Json {
  const file = good();
  const palette = (file.palette as Json[]).map((e, i) => (i === index ? { ...e, ...change } : e));
  return { ...file, palette };
}

describe("readDesignFile: a file that is not good is refused with a message that says why", () => {
  const cases: [string, Json, RegExp][] = [
    ["a grid one cell short", { ...good(), grid: "01.20120..." }, /grid: Grid length must be cols × rows/],
    ["a grid one cell long", { ...good(), grid: "01.20120....." }, /grid: Grid length must be cols × rows/],
    ["a grid with a character outside the alphabet", { ...good(), grid: "01!20120...." }, /grid: Grid has a character/],
    ["a grid with a space", { ...good(), grid: "01 20120...." }, /grid: Grid has a character/],
    ["a colour index past the palette", { ...good(), grid: "01.30120...." }, /grid: Grid uses a colour that is not in the palette/],
    ["a mask one character short", { ...good(), mask: "B" }, /mask: Mask must be/],
    ["a mask one character long", { ...good(), mask: "BAA" }, /mask: Mask must be/],
    [
      "a mask with a bit set after the last cell",
      { ...good({ cols: 5, rows: 3, grid: ".".repeat(15), mask: "AAH" }), mask: "AAI" },
      /mask: Mask must be/,
    ],
    ["a mask with a character outside base64url", { ...good(), mask: "B+" }, /mask: Mask has a character/],
    ["an unknown bead key", { ...good(), bead: "round-9" }, /bead: Unknown bead key/],
    ["a bead given as size and shape instead of the key", { ...good(), bead: "11/0" }, /bead: Unknown bead key/],
    ["an unknown stitch", { ...good(), stitch: "herringbone" }, /stitch: Unknown stitch/],
    ["too many cells (150 × 201)", { ...good(), cols: 150, rows: 201, grid: ".".repeat(150 * 201), mask: null }, /30000 cells/],
    ["more columns than the limit", { ...good(), cols: 151, rows: 1, grid: ".".repeat(151), mask: null }, /cols: Columns must be/],
    ["more rows than the limit", { ...good(), cols: 1, rows: 1001, grid: ".".repeat(1001), mask: null }, /rows: Rows must be/],
    ["a size that is not a whole number", { ...good(), cols: 2.5 }, /cols: Columns must be a whole number/],
    [
      "a stringing design with 2 columns",
      { ...good({ stitch: "stringing", cols: 2, rows: 6, grid: ".".repeat(12), mask: null }) },
      /cols: A stringing design has one column/,
    ],
    [
      "a peyote design with 1 column",
      { ...good({ stitch: "peyote", cols: 1, rows: 12, grid: ".".repeat(12), mask: null }) },
      /cols: At least 2 columns/,
    ],
    ["another format", { ...good(), format: "beadtool" }, /format.*"cimelia-design"/i],
    ["no format", Object.fromEntries(Object.entries(good()).filter(([k]) => k !== "format")), /format.*"cimelia-design"/i],
    ["spec #153 story 18: version 4", { ...good(), version: 4 }, /^version: .*version 4.*versions 1 to 3/i],
    ["version 0", { ...good(), version: 0 }, /^version: .*version 0/i],
    ["version 1.5", { ...good(), version: 1.5 }, /^version: /i],
    ["a version that is text", { ...good(), version: "3" }, /^version: /i],
    [
      "spec #153 story 17: a version 3 file with no ending",
      Object.fromEntries(Object.entries(good()).filter(([k]) => k !== "ending")),
      /^ending: Ending must be square or cone/,
    ],
    [
      "spec #153 story 17: a version 3 file with no warpShown",
      Object.fromEntries(Object.entries(good()).filter(([k]) => k !== "warpShown")),
      /^warpShown: Warps shown must be true or false/,
    ],
    [
      "spec #153 story 17: a version 3 file with no warpHex",
      Object.fromEntries(Object.entries(good()).filter(([k]) => k !== "warpHex")),
      /^warpHex: Warp colour must be a hex colour/,
    ],
    ["spec #153 story 17: an ending that is not square or cone", { ...good(), ending: "round" }, /^ending: Ending must be square or cone/],
    ["spec #153 story 17: an ending in capitals", { ...good(), ending: "Cone" }, /^ending: Ending must be square or cone/],
    ["spec #153 story 17: warpShown given as text", { ...good(), warpShown: "true" }, /^warpShown: Warps shown must be true or false/],
    ["spec #153 story 17: warpShown given as 1", { ...good(), warpShown: 1 }, /^warpShown: Warps shown must be true or false/],
    ["spec #153 story 17: a Warp colour that is not a hex", { ...good(), warpHex: "red" }, /^warpHex: Warp colour must be a hex colour/],
    ["spec #153 story 17: a Warp colour of 3 digits", { ...good(), warpHex: "#abc" }, /^warpHex: Warp colour must be a hex colour/],
    [
      "spec #153 story 17: a Warp colour with a digit too many",
      { ...good(), warpHex: "#1a2b3c0" },
      /^warpHex: Warp colour must be a hex colour/,
    ],
    [
      "spec #153 story 17: a Warp colour with a character that is not hex",
      { ...good(), warpHex: "#12345g" },
      /^warpHex: Warp colour must be a hex colour/,
    ],
    [
      "spec #153 story 17: an empty Warp colour (null is how a file says none)",
      { ...good(), warpHex: "" },
      /^warpHex: Warp colour must be a hex colour/,
    ],
    ["no version", Object.fromEntries(Object.entries(good()).filter(([k]) => k !== "version")), /^version: /i],
    [
      "decision 45: a version 2 file with no drop",
      Object.fromEntries(Object.entries(good()).filter(([k]) => k !== "drop")),
      /^drop: Drop count must be a number/,
    ],
    [
      "decision 45: a version 2 file with no fringeRows",
      Object.fromEntries(Object.entries(good()).filter(([k]) => k !== "fringeRows")),
      /^fringeRows: Fringe rows must be a number/,
    ],
    ["decision 47: a drop of 4", { ...good(), drop: 4 }, /^drop: Drop count must be 1 to 3/],
    ["decision 47: a drop of 0", { ...good(), drop: 0 }, /^drop: Drop count must be 1 to 3/],
    ["decision 47: a drop of 1.5", { ...good(), drop: 1.5 }, /^drop: Drop count must be a whole number/],
    ["decision 47: a drop given as text", { ...good(), drop: "2" }, /^drop: Drop count must be a number/],
    ["decision 47: a drop of 2 on loom", { ...good(), drop: 2 }, /^drop: Only peyote and brick have a Drop count above 1/],
    [
      "decision 47: a drop of 2 on stringing",
      { ...good({ stitch: "stringing", cols: 1, rows: 12, grid: ".".repeat(12), mask: null, palette: [] }), drop: 2 },
      /^drop: Only peyote and brick have a Drop count above 1/,
    ],
    [
      "decision 47: 5 columns of 2-drop peyote (not a multiple of the Drop count)",
      good({ stitch: "peyote", cols: 5, rows: 3, drop: 2, grid: ".".repeat(15), mask: null }),
      /^cols: Columns must be a multiple of 2/,
    ],
    [
      "decision 47: 2 columns of 2-drop brick (one Stitch group)",
      good({ stitch: "brick", cols: 2, rows: 3, drop: 2, grid: ".".repeat(6), mask: null }),
      /^cols: At least 4 columns/,
    ],
    ["decision 47: fringeRows of -1", { ...good(), fringeRows: -1 }, /^fringeRows: Fringe rows must be 0 or more/],
    ["decision 47: fringeRows of 0.5", { ...good(), fringeRows: 0.5 }, /^fringeRows: Fringe rows must be a whole number/],
    ["decision 47: fringeRows given as text", { ...good(), fringeRows: "1" }, /^fringeRows: Fringe rows must be a number/],
    ["decision 47: Fringe on loom", { ...good(), fringeRows: 1 }, /^fringeRows: Only a brick design has Fringe/],
    [
      "decision 47: Fringe on peyote",
      good({ stitch: "peyote", cols: 4, rows: 3, fringeRows: 1, grid: ".".repeat(12), mask: null }),
      /^fringeRows: Only a brick design has Fringe/,
    ],
    [
      "decision 47: Fringe that takes every row of a brick design",
      good({ stitch: "brick", cols: 4, rows: 3, fringeRows: 3, grid: ".".repeat(12), mask: null }),
      /^fringeRows: Fringe leaves no body row/,
    ],
    [
      "decision 47: Fringe longer than the brick design",
      good({ stitch: "brick", cols: 4, rows: 3, fringeRows: 9, grid: ".".repeat(12), mask: null }),
      /^fringeRows: Fringe leaves no body row/,
    ],
    ["duplicate symbols", withEntry(2, { symbol: "A" }), /palette\.2\.symbol: This symbol is already used/],
    ["a symbol that is not one of ours", withEntry(0, { symbol: "O" }), /palette\.0\.symbol: Unknown symbol/],
    ["a symbol of two characters", withEntry(0, { symbol: "AB" }), /palette\.0\.symbol: Unknown symbol/],
    ["a colour that is not a hex", withEntry(0, { hex: "red" }), /palette\.0\.hex: Colour must be a hex colour/],
    ["a hex colour with a digit too many", withEntry(0, { hex: "#1a2b3c0" }), /palette\.0\.hex: Colour must be a hex colour/],
    ["a colour with no label", withEntry(0, { label: "  " }), /palette\.0\.label: Colour label is empty/],
    ["a colour of an unknown kind", withEntry(0, { kind: "gem" }), /palette\.0\.kind: Colour kind must be/],
    [
      "more colours than the limit",
      { ...good(), palette: Array.from({ length: 63 }, () => ({ kind: "custom", symbol: "A", hex: "#000000", label: "x" })) },
      /palette: At most 62 colours/,
    ],
    ["an empty name", { ...good(), name: "   " }, /name: Name is empty/],
    ["a name of 121 characters", { ...good(), name: "x".repeat(121) }, /name: Name is longer than 120/],
    ["a wrist of 0", { ...good(), wrist: 0 }, /wrist: Wrist must be above 0/],
    ["a wrist given as text", { ...good(), wrist: "16" }, /wrist: Wrist must be a number/],
    ["a negative ease", { ...good(), ease: -1 }, /ease: Ease must not be negative/],
    ["a clasp of 101 mm", { ...good(), clasp: 101 }, /clasp: Clasp must be at most 100/],
    ["an unknown cord", { ...good(), cord: "rope" }, /cord: Cord must be one of/],
    ["a collection of 81 characters", { ...good(), collection: "x".repeat(81) }, /collection:/],
  ];

  it.each(cases)("%s", (_name, json, message) => {
    expect(refusal(json)).toMatch(message);
  });

  it("decision Q3: another format or version is refused whatever else the file holds", () => {
    expect(readDesignFile({ ...good(), version: 4 }).ok).toBe(false);
    expect(readDesignFile({ ...good(), format: "cimelia-design-2" }).ok).toBe(false);
    expect(readDesignFile({ format: "cimelia-design", version: 1 }).ok).toBe(false);
  });

  it("decision Q4: a palette whose symbols repeat is refused, even when the colours differ", () => {
    const message = refusal(withEntry(1, { symbol: "A", hex: "#123456", label: "Another" }));
    expect(message).toMatch(/symbol is already used/);
  });

  it("near misses that must still be read: 62 colours, the last symbol, the biggest size, a mask with nothing locked", () => {
    const all = [...SYMBOLS].slice(0, 62).map((symbol, i) => ({ kind: "custom", symbol, hex: "#000000", label: `c${i}` }));
    expect(readDesignFile({ ...good(), palette: all }).ok).toBe(true);
    expect(readDesignFile({ ...good(), cols: 150, rows: 200, grid: ".".repeat(30000), mask: null, palette: all }).ok).toBe(true);
    expect(readDesignFile({ ...good(), mask: "AA" }).ok).toBe(true);
    expect(readDesignFile({ ...good(), mask: null }).ok).toBe(true);
    expect(readDesignFile({ ...good(), name: "x".repeat(120) }).ok).toBe(true);
  });

  it("is refused, and never throws, for JSON that is not an object or is empty", () => {
    for (const json of [null, undefined, "text", 12, true, [], [good()], {}]) {
      expect(readDesignFile(json).ok).toBe(false);
    }
    expect(refusal(null)).toMatch(/not a Cimelia design file/i);
    expect(refusal([good()])).toMatch(/not a Cimelia design file/i);
  });

  it("fuzz: every top-level field of a good file, replaced by a value of another type, is refused or read as the same design", () => {
    const base = good();
    const values: unknown[] = [null, 0, 1.5, "", true, [], {}, [1]];
    const numeric = ["wrist", "ease", "clasp"]; // a number is the right type there
    for (const key of Object.keys(base)) {
      for (const value of values) {
        if (numeric.includes(key) && typeof value === "number") continue;
        if (key === "fringeRows" && value === 0) continue; // the value the good file has
        if (key === "warpShown" && value === true) continue; // a boolean is the right type there
        const result = readDesignFile({ ...base, [key]: value });
        if (result.ok) {
          // Only a field that allows null and the value null (or an empty text for the collection) is read.
          expect(["mask", "wrist", "ease", "clasp", "cord", "warpHex", "collection"]).toContain(key);
          expect(value === null || (key === "collection" && value === "")).toBe(true);
        } else {
          expect(result.message.length).toBeGreaterThan(5);
        }
      }
    }
  });

  it("fuzz: a grid or a mask that is cut, stretched or spoiled at a random place is always refused", () => {
    let seed = 20261206;
    const random = (n: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % n;
    };
    const base = good();
    const grid = base.grid as string;
    const mask = base.mask as string;
    /** `text` with the character at `at` replaced by `put` (nothing to cut it, a longer text to insert before it). */
    const replace = (text: string, at: number, put: string) => [text.slice(0, at), put, text.slice(at + 1)].join("");
    const insert = (text: string, at: number, put: string) => [text.slice(0, at), put, text.slice(at)].join("");
    for (let i = 0; i < 300; i++) {
      const at = random(grid.length);
      const spoiledGrids = [
        replace(grid, at, ""),
        insert(grid, at, "0"),
        replace(grid, at, "!"),
        replace(grid, at, "z"), // index 61, past a palette of 3
      ];
      for (const bad of spoiledGrids) expect(readDesignFile({ ...base, grid: bad }).ok).toBe(false);
      const m = random(mask.length);
      const spoiledMasks = [replace(mask, m, ""), insert(mask, mask.length, "A"), replace(mask, m, "*")];
      for (const bad of spoiledMasks) expect(readDesignFile({ ...base, mask: bad }).ok).toBe(false);
    }
  });
});

describe("the largest design", () => {
  /** 150 × 200 = 30 000 cells, 62 colours (each a Bead with a Polish name of the longest label), every cell set, every cell locked. */
  function largest() {
    const polish = "Zażółć gęślą jaźń: półprzezroczysty głęboki turkus z połyskiem, ręcznie barwiony";
    const palette = [...SYMBOLS].slice(0, 62).map((symbol, i): Source["palette"][number] => ({
      kind: "bead",
      beadId: `bead-${i}`,
      symbol,
      hex: "#1a2b3c",
      code: `DB-${String(i).padStart(4, "0")}`,
      label: `${i} ${polish}`.slice(0, 80),
    }));
    const grid = Array.from({ length: MAX_CELLS }, (_, i) => GRID_ALPHABET[(i * 7) % 62]).join("");
    const known = new Map(
      palette.map((p, i) => [(p as { beadId: string }).beadId, { brand: "Miyuki", manufacturerCode: `DB-${String(i).padStart(4, "0")}` }]),
    );
    const row = source({ name: polish.slice(0, 120), cols: 150, rows: 200, grid, mask: "_".repeat(5000), palette });
    return { row, known };
  }

  it("serialises as compact JSON under 64 KiB, and reads back the same", () => {
    const { row, known } = largest();
    const file = toDesignFile(row, known);
    const text = JSON.stringify(file);
    expect(file.palette).toHaveLength(62);
    expect(file.palette.every((e) => e.label.length === 80)).toBe(true);
    expect(new TextEncoder().encode(text).length).toBeLessThan(64 * 1024);
    expect(readOk(JSON.parse(text))).toEqual(file);
  });

  it("stays under 64 KiB even when every colour has the longest brand and code a Bead can have", () => {
    const { row } = largest();
    const known = new Map(
      row.palette.map((p) => [(p as { beadId: string }).beadId, { brand: "B".repeat(200), manufacturerCode: "C".repeat(64) }]),
    );
    const text = JSON.stringify(toDesignFile(row, known));
    expect(new TextEncoder().encode(text).length).toBeLessThan(64 * 1024);
    expect(readDesignFile(JSON.parse(text)).ok).toBe(true);
  });
});

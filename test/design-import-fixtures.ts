// Shared by test/design-import-route.test.ts and test/body-limit.test.ts: the largest Design file there can be.
import type { DesignFile } from "~/lib/beading/design-file";
import { SYMBOLS } from "~/lib/beading/palette";
import { DESIGN_FILE_VERSION } from "~/lib/schemas";

/**
 * 150 × 200 = 30 000 cells (the cap), 62 colours (the cap; each a Bead colour with brand, code and a Polish label of the
 * longest length), every cell set and locked, every setting at its largest. Its compact JSON is about 50 KB: under the
 * 64 KiB body limit (spec #42). It is the current version (3) with all of its keys: a loom has one Drop and no Fringe,
 * and its look at the widest the schema takes (the longer Ending, Warps off, a hex Warp colour).
 */
export function largestDesignFile(): DesignFile {
  const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  const grid = Array.from({ length: 30_000 }, (_, i) => alphabet[i % 62]).join("");
  const label = "żółćęśąźń".repeat(9).slice(0, 80);
  return {
    format: "cimelia-design",
    version: DESIGN_FILE_VERSION,
    name: "ł".repeat(120),
    stitch: "loom",
    bead: "round-11",
    cols: 150,
    rows: 200,
    drop: 1,
    fringeRows: 0,
    grid,
    mask: "_".repeat(5000),
    palette: SYMBOLS.map((symbol, i): DesignFile["palette"][number] => ({
      kind: "bead",
      symbol,
      hex: `#${(0xabc000 + i).toString(16)}`,
      label,
      brand: "Miyuki",
      code: `DB-${String(i).padStart(4, "0")}`,
    })),
    wrist: 40,
    ease: 10,
    clasp: 100,
    cord: null,
    ending: "square",
    warpShown: false,
    warpHex: "#abcdef",
    collection: "ł".repeat(80),
  };
}

/**
 * The widest Design file the schema accepts: the largest design, but with the longest text in every field (a colour
 * label of 200 characters, a brand of 200, a code of 64, a name of 120, a collection of 80), each character of the
 * kind that takes three bytes in UTF-8. A hand-made file can look like this; its compact JSON is over 64 KiB and under
 * 128 KiB (`DESIGN_FILE_MAX_BYTES`).
 */
export function widestDesignFile(): DesignFile {
  const wide = (n: number) => "€".repeat(n);
  return {
    ...largestDesignFile(),
    name: wide(120),
    collection: wide(80),
    palette: SYMBOLS.map((symbol, i): DesignFile["palette"][number] => ({
      kind: "bead",
      symbol,
      hex: `#${(0xabc000 + i).toString(16)}`,
      label: wide(200),
      brand: wide(200),
      code: `${i}${wide(63 - `${i}`.length)}`,
    })),
  };
}

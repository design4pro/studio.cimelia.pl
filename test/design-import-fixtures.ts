// Shared by test/design-import-route.test.ts and test/body-limit.test.ts: the largest Design file there can be.
import type { DesignFile } from "~/lib/beading/design-file";
import { SYMBOLS } from "~/lib/beading/palette";

/**
 * 150 × 200 = 30 000 cells (the cap), 62 colours (the cap; each a Bead colour with brand, code and a Polish label of the
 * longest length), every cell set and locked, every setting at its largest. Its compact JSON is about 50 KB: under the
 * 64 KiB body limit (spec #42).
 */
export function largestDesignFile(): DesignFile {
  const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  const grid = Array.from({ length: 30_000 }, (_, i) => alphabet[i % 62]).join("");
  const label = "żółćęśąźń".repeat(9).slice(0, 80);
  return {
    format: "cimelia-design",
    version: 1,
    name: "ł".repeat(120),
    stitch: "loom",
    bead: "round-11",
    cols: 150,
    rows: 200,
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
    collection: "ł".repeat(80),
  };
}

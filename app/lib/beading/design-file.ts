// The Design file (spec #42, ADR 0011): a design as a compact JSON file that holds the pattern and nothing of one user's
// database. Pure. `toDesignFile` writes it, `readDesignFile` checks any parsed JSON; the service layer and the routes
// call these two and know nothing of the format, the version, the bead key or the palette mapping.
import type { Cord, LoomEnding, Stitch } from "~/lib/domain";
import { DESIGN_FILE_FORMAT as FORMAT, DESIGN_FILE_VERSION as VERSION, designFileSchema, MAX_LABEL, type DesignFile } from "~/lib/schemas";
import type { PaletteEntry } from "./palette";
import { designBeadKey } from "./sizing";

export type { DesignFile };

/** A design as stored: the fields of its row that go into a file (the others are never read). */
export type DesignFileSource = {
  name: string;
  stitch: Stitch;
  beadSize: string;
  beadShape: string;
  cols: number;
  rows: number;
  /** The Drop count (ADR 0010), 1 to 3. */
  drop: number;
  /** The Fringe rows of a brick design, 0 for none. */
  fringeRows: number;
  grid: string;
  mask: string | null;
  palette: PaletteEntry[];
  wristCm: number | null;
  easeCm: number | null;
  claspMm: number | null;
  cord: Cord | null;
  /** The loom look (ADR 0012): the Ending, whether the Warps are shown and their colour (null for black). Only a loom's are written. */
  loomEnding: LoomEnding;
  warpShown: boolean;
  warpHex: string | null;
  collection: string | null;
};

/** What a file says about a Bead: the user's own current row, found by the bead id of a palette entry. */
export type DesignFileBead = { brand: string | null; manufacturerCode: string | null };

/** Cuts a label to `MAX_LABEL` characters without leaving half of a surrogate pair. */
export function shortLabel(label: string): string {
  if (label.length <= MAX_LABEL) return label;
  const cut = label.slice(0, MAX_LABEL);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

/**
 * The file of a design. A bead colour takes its brand and code from the current Bead (`beadsById`, keyed by bead id);
 * a colour whose Bead is gone is written as a custom colour with its stored hex and label, so a file never names a
 * Bead that does not exist (Q17). Bead ids are never written. Throws RangeError for a design whose bead size and
 * shape are not one of the design beads (a design cannot be made like that).
 */
export function toDesignFile(design: DesignFileSource, beadsById: ReadonlyMap<string, DesignFileBead>): DesignFile {
  const bead = designBeadKey(design.beadSize, design.beadShape);
  if (!bead) throw new RangeError(`Bead ${design.beadSize} ${design.beadShape} is not a design bead`);
  const loom = design.stitch === "loom";
  return {
    format: FORMAT,
    version: VERSION,
    name: design.name,
    stitch: design.stitch,
    bead,
    cols: design.cols,
    rows: design.rows,
    drop: design.drop,
    fringeRows: design.fringeRows,
    grid: design.grid,
    mask: design.mask,
    palette: design.palette.map((entry): DesignFile["palette"][number] => {
      const label = shortLabel(entry.label);
      const current = entry.kind === "bead" ? beadsById.get(entry.beadId) : undefined;
      if (entry.kind === "custom" || !current) return { kind: "custom", symbol: entry.symbol, hex: entry.hex, label };
      return {
        kind: "bead",
        symbol: entry.symbol,
        hex: entry.hex,
        label,
        ...(current.brand ? { brand: current.brand } : {}),
        ...(current.manufacturerCode ? { code: current.manufacturerCode } : {}),
      };
    }),
    wrist: design.wristCm,
    ease: design.easeCm,
    clasp: design.claspMm,
    cord: design.cord,
    ending: loom ? design.loomEnding : "square",
    warpShown: loom ? design.warpShown : false,
    warpHex: loom ? design.warpHex : null,
    collection: design.collection,
  };
}

export type ReadDesignFileResult = { ok: true; file: DesignFile } | { ok: false; message: string };

const refuse = (message: string): ReadDesignFileResult => ({ ok: false, message });

const READS = "versions 1 to 3";

/**
 * The place an older version is brought forward to the current one: a file of version n becomes a file of version n + 1
 * here, step by step, before the schema reads it. Version 1 had no Drop count and no Fringe, so it becomes version 2
 * with Drop count 1 and no Fringe, whatever `drop` or `fringeRows` it carried (version 1 never had them). Version 2 had
 * no Ending and no Warps, so it becomes version 3 with a Square ending, Warps off and no Warp colour, whatever
 * `ending`, `warpShown` or `warpHex` it carried. Any other version is refused, with the `version` field named.
 */
function migrateForward(file: Record<string, unknown>): Record<string, unknown> | string {
  const version = file.version;
  if (typeof version !== "number" || !Number.isInteger(version)) {
    return `version: The design file has no version number (this Studio reads ${READS})`;
  }
  let migrated = file;
  if (version === 1) migrated = { ...migrated, version: 2, drop: 1, fringeRows: 0 };
  if (version === 1 || version === 2) migrated = { ...migrated, version: 3, ending: "square", warpShown: false, warpHex: null };
  if (migrated.version !== VERSION) return `version: This design file is version ${version}; this Studio reads ${READS}`;
  return migrated;
}

/**
 * Checks any parsed JSON. Never throws: a file that is not good comes back as a message that says what is wrong, led by
 * the field (`palette.2.symbol: This symbol is already used`). Fields that are not part of the format are dropped.
 */
export function readDesignFile(json: unknown): ReadDesignFileResult {
  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    return refuse("This is not a Cimelia design file (a JSON object was expected)");
  }
  const object = json as Record<string, unknown>;
  if (object.format !== FORMAT) return refuse(`This is not a Cimelia design file: format must be "${FORMAT}"`);
  const migrated = migrateForward(object);
  if (typeof migrated === "string") return refuse(migrated);
  const parsed = designFileSchema.safeParse(migrated);
  if (parsed.success) return { ok: true, file: parsed.data };
  const issue = parsed.error.issues[0];
  return refuse(issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message);
}

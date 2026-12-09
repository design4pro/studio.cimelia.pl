// Stable enum keys shared by the UI, the database and the MCP tools.
// Labels are translated in app/locales/*/common.json under "enums.*".

export const UNITS = ["g", "pcs", "m", "spool", "pack"] as const;
export type Unit = (typeof UNITS)[number];

export const SHAPES = [
  "round",
  "cube",
  "cylinder",
  "bugle",
  "drop",
  "triangle",
  "hex",
  "magatama",
  "peanut",
  "bicone",
  "rondelle",
  "other",
] as const;
export type Shape = (typeof SHAPES)[number];

export const FINISHES = [
  "transparent",
  "opaque",
  "matte",
  "metallic",
  "galvanized",
  "permanent-finish",
  "silver-lined",
  "gold-lined",
  "color-lined",
  "inside-color",
  "ab",
  "luster",
  "ceylon",
  "rainbow",
  "frosted",
  "gilt-lined",
  "other",
] as const;
export type Finish = (typeof FINISHES)[number];

export const COLOR_FAMILIES = [
  "white",
  "black",
  "gray",
  "silver",
  "gold",
  "bronze",
  "brown",
  "beige",
  "red",
  "pink",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "purple",
  "clear",
  "multi",
] as const;
export type ColorFamily = (typeof COLOR_FAMILIES)[number];

/** Units a catalog bead's package size can be in. */
export const BEAD_UNITS = ["g", "pcs"] as const;
export type BeadUnit = (typeof BEAD_UNITS)[number];

/** Where a catalog bead's colour came from. */
export const COLOR_SOURCES = ["photo", "manual"] as const;
export type ColorSource = (typeof COLOR_SOURCES)[number];

export const MOVEMENT_REASONS = ["purchase", "used", "adjustment", "gift"] as const;
export type MovementReason = (typeof MOVEMENT_REASONS)[number];

export const CURRENCIES = ["PLN", "EUR", "USD"] as const;
export type Currency = (typeof CURRENCIES)[number];

/** Every stitch, for labels. */
export const STITCHES = ["loom", "peyote", "brick", "stringing"] as const;
export type Stitch = (typeof STITCHES)[number];
/** Stitches a design can have (Phase 3a: peyote and brick are 1-drop, flat). */
export const DESIGN_STITCHES = ["loom", "peyote", "brick", "stringing"] as const;
export type DesignStitch = (typeof DESIGN_STITCHES)[number];

/** The stored stitch when it is a design stitch, else "loom" (the `stitch` column is unconstrained text). */
export function toDesignStitch(value: string): DesignStitch {
  return (DESIGN_STITCHES as readonly string[]).includes(value) ? (value as DesignStitch) : "loom";
}

/** Bead shapes a design grid can use: cylinder = Delica-type beads. */
export const BEAD_SHAPES_FOR_DESIGN = ["round", "cylinder"] as const;
export type BeadShapeForDesign = (typeof BEAD_SHAPES_FOR_DESIGN)[number];

/** Stringing cords. */
export const CORDS = ["wire", "elastic"] as const;
export type Cord = (typeof CORDS)[number];

/** How a loom band ends in its Design thumbnail (GLOSSARY: Ending): a Square end, or a Cone of bare Warps beyond the last row. */
export const LOOM_ENDINGS = ["square", "cone"] as const;
export type LoomEnding = (typeof LOOM_ENDINGS)[number];

/** The Warp colour while a Design has none (`warpHex` null): black. The one place that says so. */
export const DEFAULT_WARP_HEX = "#000000";

/** What only a loom Design has of how its thumbnail looks: its Ending, whether its Warps are shown, and their colour (#rrggbb, null for the default). */
export type LoomLook = { loomEnding: LoomEnding; warpShown: boolean; warpHex: string | null };

/** The loom look of a Design that has none of its own: a Square ending, Warps off, no Warp colour (black). What every Design that is not a loom has. */
export const LOOM_LOOK_DEFAULTS: LoomLook = { loomEnding: "square", warpShown: false, warpHex: null };

/** The loom look of anything that has it (a `design` row, a summary), and nothing else of it. */
export function loomLookOf({ loomEnding, warpShown, warpHex }: LoomLook): LoomLook {
  return { loomEnding, warpShown, warpHex };
}

/**
 * The one rule for "the loom look is a loom's": `look` as it is for a loom, and the defaults for any other stitch (an
 * unknown stitch is a loom, as `toDesignStitch` has it). A partial `look` gives back the same keys and no others, so a
 * settings update changes only what it was given.
 */
export function loomLookFor(stitch: string, look: LoomLook): LoomLook;
export function loomLookFor(stitch: string, look: Partial<LoomLook>): Partial<LoomLook>;
export function loomLookFor(stitch: string, look: Partial<LoomLook>): Partial<LoomLook> {
  const source: LoomLook = toDesignStitch(stitch) === "loom" ? { ...LOOM_LOOK_DEFAULTS, ...look } : LOOM_LOOK_DEFAULTS;
  return {
    ...(look.loomEnding !== undefined ? { loomEnding: source.loomEnding } : {}),
    ...(look.warpShown !== undefined ? { warpShown: source.warpShown } : {}),
    ...(look.warpHex !== undefined ? { warpHex: source.warpHex } : {}),
  };
}

export const LOCALES = ["en", "pl"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

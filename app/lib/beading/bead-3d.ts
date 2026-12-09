// The pure model of the Bead 3D view (issue #174, spec #170, ADR 0013). No OGL and no DOM: the renderer and the
// fallback sprite both read the Bead 3D spec from here, so they cannot disagree. The editor imports this module, so it holds
// only the spec and its material table; the mesh, passes and turning are in `bead-3d-render.ts`, imported by `.client` code
// alone. Not imported by server code.
import type { BeadFacts } from "./bead-facts";
import { type BeadGeometry, resolveGeometry } from "./geometry";
import type { BeadShapeForDesign, Finish } from "~/lib/domain";

/** The part of a Palette entry the Bead 3D spec reads (a `PaletteView` fits). */
export type Bead3dEntry = {
  /** The entry's colour: the colour block's hex. */
  hex: string;
  bead: ({ name: string; colorHex: string | null; geometry: BeadGeometry } & Pick<BeadFacts, "shape" | "finish">) | null;
};

/** The part of a Design the Bead 3D spec reads: its bead size and shape (a `Design` fits). */
export type Bead3dDesign = { beadSize: string; beadShape: BeadShapeForDesign };

export type BeadShape3d = BeadShapeForDesign;

/** How a Finish takes light, 0 to 1 each (opacity above 0). Tuned against royal-stone.pl shop photos (issue #182). */
export type FinishMaterial = {
  roughness: number;
  metalness: number;
  clearcoat: number;
  iridescence: number;
  opacity: number;
  /** How much the specular is tinted by the bead colour (metals). */
  tint: number;
};

const material = (roughness: number, metalness = 0, clearcoat = 0, iridescence = 0, opacity = 1, tint = metalness): FinishMaterial => ({
  roughness,
  metalness,
  clearcoat,
  iridescence,
  opacity,
  tint,
});

/**
 * One material per Finish: the compiler asks for every Finish, so a new one fails the build until it has a look. Each line
 * says what the shop photo of that Finish shows (royal-stone.pl, TOHO and Miyuki 11/0, issue #182).
 */
export const FINISH_MATERIAL: Record<Finish, FinishMaterial> = {
  // Deep, saturated glass with small sharp highlights; the colour is densest at the rim.
  transparent: material(0.08, 0, 0.7, 0, 0.8),
  // Glossy glass you cannot see through: a clear soft-box highlight over a flat, strong colour.
  opaque: material(0.3, 0, 0.45),
  // Etched: no highlight at all, only a wide, dull sheen.
  matte: material(0.95),
  // Mirror-like plating in the bead's own colour, tinted highlights, never grey.
  metallic: material(0.22, 1),
  // Bright plating, a little softer than metallic.
  galvanized: material(0.32, 0.9),
  // Galvanized under a hard clear coat (TOHO PermaFinish): metal with a glassy top highlight.
  "permanent-finish": material(0.3, 0.85, 0.35),
  // Glass over a mirror lining: brilliant, the lining's sparkle in the glass colour.
  "silver-lined": material(0.1, 0.45, 0.9, 0, 1, 0.9),
  "gold-lined": material(0.1, 0.4, 0.9, 0, 1, 0.6),
  "gilt-lined": material(0.1, 0.4, 0.9, 0, 1, 0.6),
  // Clear or tinted glass with the colour in the hole: glassy, but the lining hides the far wall, so drawn opaque.
  "color-lined": material(0.12, 0, 0.85),
  "inside-color": material(0.12, 0, 0.8),
  // A thin-film coat on glass: rainbow glints in the highlights and at the rim, the body keeps its colour.
  ab: material(0.15, 0, 0.9, 0.8),
  rainbow: material(0.18, 0, 0.75, 0.8),
  // A pearly coat: very glossy, a faint sheen of colour.
  luster: material(0.12, 0, 1, 0.12),
  // Milky, pearl-like glass: soft gloss with a faint sheen.
  ceylon: material(0.35, 0, 0.6, 0.1),
  // Frosted glass: as rough as matte, with no gloss.
  frosted: material(0.88),
  other: material(0.45, 0, 0.3),
};

export type Bead3dSpec = {
  shape: BeadShape3d;
  /** mm along the hole. */
  lengthMm: number;
  /** mm across. */
  diameterMm: number;
  /** mm, at most 0.8 of the diameter. */
  holeMm: number;
  /** The Bead's colour, else the Palette entry's: what the colour block shows. */
  colorHex: string;
  /** The Finish's material; a Bead with no Finish gets the opaque one. */
  material: FinishMaterial;
  /** What the accessible label is built from; the UI words them. `finish` is null when the Bead has none. */
  label: { name: string; finish: Finish | null };
};

/** Last resort for a size neither the Bead nor the Design knows (the prototype's constants). */
const FALLBACK_LENGTH_MM = 1.3;
const FALLBACK_DIAMETER_MM = 1.6;
const FALLBACK_HOLE_MM = 0.7;
/** The hole radius stays under this share of the outer radius, so the wall keeps a thickness. */
export const MAX_HOLE_SHARE = 0.8;

const usable = (mm: number | null | undefined): mm is number => mm != null && Number.isFinite(mm) && mm > 0;

/** What a renderer draws for a Palette entry, or null for a Custom colour (no shape or Finish to draw). */
export function bead3dSpec(entry: Bead3dEntry, design: Bead3dDesign): Bead3dSpec | null {
  const bead = entry.bead;
  if (!bead) return null;
  const own = bead.shape;
  const defaults = resolveGeometry({ sizeLabel: design.beadSize, shape: design.beadShape });
  const pick = (field: "lengthMm" | "diameterMm" | "holeMm", fallback: number) => {
    for (const from of [bead.geometry[field], defaults[field]]) if (usable(from)) return from;
    return fallback;
  };
  const diameterMm = pick("diameterMm", FALLBACK_DIAMETER_MM);
  return {
    shape: own === "round" || own === "cylinder" ? own : design.beadShape,
    lengthMm: pick("lengthMm", FALLBACK_LENGTH_MM),
    diameterMm,
    holeMm: Math.min(pick("holeMm", FALLBACK_HOLE_MM), MAX_HOLE_SHARE * diameterMm),
    colorHex: bead.colorHex || entry.hex,
    material: FINISH_MATERIAL[bead.finish ?? "opaque"],
    label: { name: bead.name, finish: bead.finish },
  };
}

/**
 * Whether two specs draw the same bead (equal by value, not by identity), so a view keeps its canvas when a parent builds
 * the same spec again. `bead3dSpec` always writes its keys in one order, so the JSON texts agree exactly when the values do.
 */
export function sameBead3dSpec(a: Bead3dSpec | null, b: Bead3dSpec | null): boolean {
  return a === b || (a !== null && b !== null && JSON.stringify(a) === JSON.stringify(b));
}

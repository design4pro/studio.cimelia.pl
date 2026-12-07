// Similar colours (spec #75): which Beads lie close to one colour. Pure; the maths is `deltaE2000` of ./color.
import { deltaE2000, hexToRgb, type Lab, rgbToLab } from "./color";

/** The ΔE bands (GLOSSARY.md), closest first. A difference falls in the first band it is under. */
const BANDS = [
  { band: "nearIdentical", under: 1 },
  { band: "veryClose", under: 2 },
  { band: "close", under: 5 },
  { band: "similar", under: 10 },
] as const;

export type DeltaEBand = (typeof BANDS)[number]["band"];

/** The band of a CIEDE2000 difference, or null at 10 and above: not similar. */
export function deltaEBand(deltaE: number): DeltaEBand | null {
  return BANDS.find((b) => deltaE < b.under)?.band ?? null;
}

export type SimilarBand<B> = { band: DeltaEBand; matches: { bead: B; deltaE: number }[] };

const labOf = (hex: string | null): Lab | null => {
  const rgb = hex === null ? null : hexToRgb(hex);
  return rgb && rgbToLab(rgb);
};

/**
 * The candidates within ΔE 10 of `hex`, as the bands that have any, closest band and closest Bead first (ties keep the
 * candidates' order). `ownBeadId` (the entry's own Bead, null for a Custom colour) and candidates without a colour are
 * left out. Empty when nothing is close, or when `hex` is not a colour.
 */
export function similarColors<B extends { id: string; colorHex: string | null }>(
  hex: string,
  candidates: readonly B[],
  ownBeadId: string | null,
): SimilarBand<B>[] {
  const target = labOf(hex);
  if (!target) return [];
  const matches = candidates.flatMap((bead) => {
    const lab = bead.id === ownBeadId ? null : labOf(bead.colorHex);
    return lab ? [{ bead, deltaE: deltaE2000(target, lab) }] : [];
  });
  matches.sort((a, b) => a.deltaE - b.deltaE);
  return BANDS.map(({ band }) => ({ band, matches: matches.filter((m) => deltaEBand(m.deltaE) === band) })).filter(
    (group) => group.matches.length > 0,
  );
}

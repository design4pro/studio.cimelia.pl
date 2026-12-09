// What a Bead's preview shows beyond the row it opens from (issue #149): the photo, the catalog facts and the shop link.
// Read-side only: a Design file never holds any of it. The service (`viewPalette`) and the bead picker both build it
// here, so a Palette entry added in the editor has the same facts as one the loader read.
import type { ColorFamily, Currency, Finish, Shape } from "~/lib/domain";

export type BeadFacts = {
  /** The photo in R2 (`/images/<key>`); null when the Bead has none. */
  imageKey: string | null;
  brand: string | null;
  finish: Finish | null;
  colorFamily: ColorFamily | null;
  shape: Shape | null;
  supplier: string | null;
  price: number | null;
  currency: Currency | null;
  notes: string | null;
  /** The shop page; only an http(s) link, anything else is null. */
  sourceUrl: string | null;
};

/** Only http and https go into an `href`: a stored `javascript:` or `data:` link would run or load from a click. */
export function httpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

/** Takes a Bead row (any object with these fields), so a field cannot be left out of the preview unnoticed. */
export function beadFacts(b: BeadFacts): BeadFacts {
  return {
    imageKey: b.imageKey,
    brand: b.brand,
    finish: b.finish,
    colorFamily: b.colorFamily,
    shape: b.shape,
    supplier: b.supplier,
    price: b.price,
    currency: b.currency,
    notes: b.notes,
    sourceUrl: httpUrl(b.sourceUrl),
  };
}

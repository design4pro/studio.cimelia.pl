// The photo of a Design about to be made from it, on its way from /designs/new to the editor, which offers to keep it as
// the Reference image (spec #60, decision 9). Browser memory only, filled from an event handler: nothing is stored
// unless she says yes there.
import type { Pixels } from "~/lib/beading/color";

let held: { offer: number; photo: Pixels } | null = null;

/** Holds `photo`, as framed, under `offer`: the number the new-design form sends as `offerPhoto`. */
export function holdPhoto(offer: number, photo: Pixels): void {
  held = { offer, photo };
}

/** The photo held under `offer` (the editor's `?photo=`), once; null for any other, or after a page load. */
export function takePhoto(offer: string | null): Pixels | null {
  if (!held || String(held.offer) !== offer) return null;
  const { photo } = held;
  held = null;
  return photo;
}

import type { CandidateBeads, PickerBead } from "~/components/designer/types";
import { beadFacts } from "~/lib/beading/bead-facts";
import type { BeadWithStock } from "./inventory/beads";

/** A catalog bead trimmed to what the editor needs to show it and to add it to a palette (plan §3.12). */
export function toPickerBead(b: BeadWithStock): PickerBead {
  return {
    id: b.id,
    name: b.name,
    code: b.manufacturerCode,
    colorHex: b.colorHex,
    sizeLabel: b.sizeLabel,
    archived: b.archivedAt != null,
    beadsPerGram: b.geometry.beadsPerGram,
    stock: b.stock,
    geometry: b.geometry,
    ...beadFacts(b),
  };
}

/** The answer of the two candidate routes. */
export const candidatesResponse = (found: BeadWithStock[]) => Response.json({ beads: found.map(toPickerBead) } satisfies CandidateBeads);

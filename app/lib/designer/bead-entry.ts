// A catalog bead as the editor's palette holds it. The bead picker and Photo to pattern both add Beads, so the
// mapping is here once.
import type { PickerBead } from "~/components/designer/types";
import { beadFacts } from "~/lib/beading/bead-facts";
import { NO_COLOR_HEX } from "~/lib/beading/palette";
import type { NewPaletteView } from "./editor-state";

export function beadPaletteEntry(bead: PickerBead): Extract<NewPaletteView, { kind: "bead" }> {
  const { id, name, code, colorHex, sizeLabel, archived, geometry, stock } = bead;
  return {
    kind: "bead",
    beadId: id,
    hex: colorHex ?? NO_COLOR_HEX,
    code,
    label: name,
    bead: { id, name, colorHex, code, sizeLabel, archived, geometry, stock, ...beadFacts(bead) },
  };
}

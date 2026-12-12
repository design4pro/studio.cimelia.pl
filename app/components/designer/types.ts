// View types for the designer screens (plan §3.12). Each one is an alias of the service, `beading` or
// `designer` type the loaders and the editor use, so the views cannot drift from what the loaders return
// (the same handover as the catalog's `types.ts`).
import type { BeadFacts } from "~/lib/beading/bead-facts";
import type { BeadGeometry } from "~/lib/beading/geometry";
import type { BeadStock } from "~/server/inventory/beads";
import type { DesignSummary } from "~/server/inventory/designs";

export { DESIGN_STITCHES, CORDS } from "~/lib/domain";
export type { BeadShapeForDesign, Cord, DesignStitch } from "~/lib/domain";
export { DESIGN_BEAD_KEYS } from "~/lib/beading/sizing";
export type { DesignBeadKey, SizePlan, SizeProblem } from "~/lib/beading/sizing";
export type { Preview } from "~/lib/beading/preview";
export type { BeadBox, StitchLayout } from "~/lib/beading/stitches";
export type { ThreadEstimate } from "~/lib/beading/thread";
export type { ColorStat, DesignStats } from "~/lib/beading/stats";
export type { DesignDoc, PaletteView } from "~/server/inventory/designs";
export type { EditorTool, SelectMode, SelectOp } from "~/lib/designer/editor-state";
export type { AutosaveStatus as SaveStatus } from "~/lib/designer/use-autosave";

/** One card on `/designs`: a `designs.list` summary. */
export type DesignListItem = DesignSummary;

/** The linked stock item of a catalog bead. */
export type StockView = BeadStock;

/** A catalog bead as the bead picker shows it: what `/designs/bead-picker` returns. */
export type PickerBead = BeadFacts & {
  id: string;
  name: string;
  code: string | null;
  colorHex: string | null;
  sizeLabel: string | null;
  archived: boolean;
  beadsPerGram: number | null;
  stock: BeadStock | null;
  /** The bead's resolved geometry, so a palette entry added from the picker has it like one from the loader. */
  geometry: BeadGeometry;
};

/** What `/designs/:id/candidates` and `/designs/candidates` answer with. */
export type CandidateBeads = { beads: PickerBead[] };

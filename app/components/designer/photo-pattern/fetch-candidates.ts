import type { DesignBeadKey } from "~/lib/beading/sizing";
import type { CandidateBeads, PickerBead } from "../types";

/** The Bead source's candidates: of an open Design, or of the bead a new one will use. Throws when refused. */
export async function fetchCandidates(source: { designId: string } | { bead: DesignBeadKey }, inStockOnly: boolean): Promise<PickerBead[]> {
  const query = new URLSearchParams("bead" in source ? { bead: source.bead } : {});
  if (inStockOnly) query.set("inStock", "1");
  const path = "designId" in source ? `/designs/${source.designId}/candidates` : "/designs/candidates";
  const response = await fetch(`${path}?${query}`);
  if (!response.ok) throw new Error(`Candidates: ${response.status}`);
  return ((await response.json()) as CandidateBeads).beads;
}

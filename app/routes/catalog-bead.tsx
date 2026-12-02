import { useSearchParams } from "react-router";
import { BeadDetailView } from "~/components/catalog/bead-detail-view";
import { MOCK_BEADS, MOCK_LINK_CANDIDATES, mockSampler } from "~/components/catalog/mock-data";
import type { Route } from "./+types/catalog-bead";

export const meta: Route.MetaFunction = () => [{ title: "Bead · Cimelia" }];

// TODO(implementer, plan §3.8): add `loader` (beads.get, 404 when null; link candidates) and `action`
// (update, color, geometry, image, removeImage, addToStock, linkItem, unlinkItem, archive, unarchive, delete).
// Pass `heavyFinish={isHeavyFinish(bead.finish)}` and `sampler` = a lazy wrapper around
// `sampleImageColor` from ~/lib/beading/sample-image.client, then delete the mock.
export default function CatalogBead({ params }: Route.ComponentProps) {
  const [search] = useSearchParams();
  const bead = MOCK_BEADS.find((b) => b.id === params.id) ?? MOCK_BEADS[0];
  const heavyFinish = ["metallic", "galvanized", "silver-lined", "gold-lined", "color-lined", "gilt-lined"].includes(bead.finish ?? "");
  return (
    <BeadDetailView
      key={bead.id}
      bead={bead}
      heavyFinish={heavyFinish}
      sampler={mockSampler}
      autoSample={search.get("sample") === "1"}
      linkCandidates={MOCK_LINK_CANDIDATES}
    />
  );
}

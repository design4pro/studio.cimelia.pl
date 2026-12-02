import { BeadNewView, type NewBeadActionData } from "~/components/catalog/bead-new-view";
import type { Route } from "./+types/catalog-new";

export const meta: Route.MetaFunction = () => [{ title: "New bead · Cimelia" }];

// TODO(implementer, plan §3.8): add `action` with intents import, saveImport and create. It must return
// `NewBeadActionData` (see components/catalog/bead-new-view.tsx); saveImport and create redirect on success.
export default function CatalogNew({ actionData }: Route.ComponentProps) {
  return <BeadNewView actionData={actionData as NewBeadActionData | undefined} />;
}

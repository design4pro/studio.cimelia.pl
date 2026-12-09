// PROTOTYPE (issue #150), throwaway route at /prototype/bead-3d, outside the app layout; no loader, no auth, no data.
import { Bead3dPrototype } from "~/components/designer/prototype-bead-3d/bead-3d-prototype";

export const meta = () => [{ title: "PROTOTYPE bead 3D" }];

export default function PrototypeBead3d() {
  return <Bead3dPrototype />;
}

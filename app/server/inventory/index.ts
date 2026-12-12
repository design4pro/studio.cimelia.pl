import type { Db } from "../db/client";
import { images, type ImageStore } from "../images";
import { beadService } from "./beads";
import { bulkActions } from "./bulk";
import { userCaps, type CapLimits } from "./caps";
import { categoryService } from "./categories";
import { connectedAppService } from "./connected-apps";
import { designService } from "./designs";
import { itemService } from "./items";
import { locationService } from "./locations";
import { shoppingService } from "./shopping";
import { stampService } from "./stamps";
import { stockImportService } from "./stock-import";

export { capOfError } from "./caps";
export { InventoryError } from "./items";

/**
 * All inventory operations for one user. Used by route loaders/actions and MCP tools.
 * `opts.images`: where photos are stored and deleted; defaults to the user's R2 images (tests pass a fake).
 * `opts.caps`: smaller per-user caps than `USER_CAPS` (tests).
 */
export function inventory(db: Db, userId: string, opts: { images?: ImageStore; caps?: CapLimits } = {}) {
  const store = opts.images ?? images(userId, opts.caps?.images);
  const caps = userCaps(db, userId, opts.caps);
  const designs = designService(db, userId, { images: store, caps });
  return {
    items: itemService(db, userId, store, caps),
    bulk: bulkActions(db, userId, caps),
    categories: categoryService(db, userId),
    locations: locationService(db, userId),
    beads: beadService(db, userId, store, caps),
    designs,
    stamps: stampService(db, userId, undefined, opts.caps?.stamps),
    shopping: shoppingService(db, userId, designs, store, caps),
    stockImport: stockImportService(db, userId, caps),
    connectedApps: connectedAppService(db, userId),
  };
}
export type Inventory = ReturnType<typeof inventory>;

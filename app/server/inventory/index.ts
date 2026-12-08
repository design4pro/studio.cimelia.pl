import type { Db } from "../db/client";
import { images, type ImageStore } from "../images";
import { beadService } from "./beads";
import { bulkActions } from "./bulk";
import { categoryService } from "./categories";
import { connectedAppService } from "./connected-apps";
import { designService } from "./designs";
import { itemService } from "./items";
import { locationService } from "./locations";
import { shoppingService } from "./shopping";
import { stockImportService } from "./stock-import";

export { InventoryError } from "./items";

/**
 * All inventory operations for one user. Used by route loaders/actions and MCP tools.
 * `opts.images`: where photos are stored and deleted; defaults to the user's R2 images (tests pass a fake).
 */
export function inventory(db: Db, userId: string, opts: { images?: ImageStore } = {}) {
  const store = opts.images ?? images(userId);
  const designs = designService(db, userId, { images: store });
  return {
    items: itemService(db, userId, store),
    bulk: bulkActions(db, userId),
    categories: categoryService(db, userId),
    locations: locationService(db, userId),
    beads: beadService(db, userId, store),
    designs,
    shopping: shoppingService(db, userId, designs, store),
    stockImport: stockImportService(db, userId),
    connectedApps: connectedAppService(db, userId),
  };
}
export type Inventory = ReturnType<typeof inventory>;

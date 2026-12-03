import type { Db } from "../db/client";
import { beadService } from "./beads";
import { categoryService } from "./categories";
import { connectedAppService } from "./connected-apps";
import { designService } from "./designs";
import { itemService } from "./items";
import { locationService } from "./locations";

export { InventoryError } from "./items";

/** All inventory operations for one user. Used by route loaders/actions and MCP tools. */
export function inventory(db: Db, userId: string) {
  return {
    items: itemService(db, userId),
    categories: categoryService(db, userId),
    locations: locationService(db, userId),
    beads: beadService(db, userId),
    designs: designService(db, userId),
    connectedApps: connectedAppService(db, userId),
  };
}
export type Inventory = ReturnType<typeof inventory>;

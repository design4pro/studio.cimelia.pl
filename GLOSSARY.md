# Glossary

Domain terms of Cimelia Studio, each with where it lives. Tables are in `app/server/db/schema.ts`; modules in `app/server/inventory/`.

**Item**: a stock entry: something the user holds, with a quantity in its `unit` (`UNITS`: g, pcs, m, spool, pack) and an optional low-stock alert level. Table `item`, module `items.ts`. Brand + code is unique per user; an item links to at most one bead (`item_user_bead_uq`).

**Bead**: a catalog bead: a bead the user uses or wants, with colour and size geometry, kept apart from stock. Table `bead`, module `beads.ts`. Can be linked to one item ("add to stock").

**Stock movement**: one change of an item's quantity, with its reason (`MOVEMENT_REASONS` in `app/lib/domain.ts`: purchase, used, adjustment, gift) and the quantity after it. Table `stockMovement`, written by `items.adjustStock` and `items.create`.

**Category**: a user's grouping of items, a tree through `parentId`. Table `category`, module `categories.ts`.

**Location**: a place where items are stored (box, drawer, organizer cell). Table `location`, module `locations.ts`.

**Design**: a bead pattern (loom, peyote, brick or stringing) with its grid and palette of catalog beads or custom colours. Table `design`, module `designs.ts`.

**Core schema**: the one zod schema per entity that an inventory module parses its input with, also given to MCP as the tool `inputSchema`. Plain types only, no string coercion. `app/lib/schemas.ts`.

**Form adapter**: turns form strings into values for a core schema (empty string to null, `"2,5"` to 2.5, comma-separated tags) before the module parses them; used only by UI routes. `app/lib/form-input.ts` (planned in `docs/plans/2026-12-06-service-input-parsing.md`).

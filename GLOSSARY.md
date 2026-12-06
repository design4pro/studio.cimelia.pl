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

## Bead Mode and stock

**Bead Mode**:
The full-screen view for following a **Design** bead by bead while beading it.
_Avoid_: tracker, work mode

**Start corner**:
The corner of a **Design** where reading begins; each stitch allows only some corners.
_Avoid_: origin, start point

**Line**:
One step of the reading order from a **Start corner**: one row as a beader counts it, two for peyote's first line ("Rows 1–2"), or the whole strand for stringing.
_Avoid_: row (a row is one row of the grid), round

**Bead step**:
One bead picked up in a **Line**. "Stitch" stays the technique of a **Design** (loom, peyote, brick, stringing).
_Avoid_: stitch, cell

**Done line**:
A **Line** marked finished in **Progress**.
_Avoid_: completed row

**Progress**:
The saved place in **Bead Mode** for one **Design**: its **Start corner**, **Line**, **Bead step**, **Done lines** and view settings.
_Avoid_: tracker state, session

**Deduction**:
The one subtraction of a **Design**'s beads from stock, at most once per **Design**, recorded as **Stock movements** with reason "used". Its record is "the deduction's lines": per **Item**, the amount subtracted and the amount short, plus the colours skipped and why.
_Avoid_: consumption, usage, snapshot

**Undo (of a Deduction)**:
Adding back the amounts in the deduction's lines as **Stock movements** with reason "adjustment"; afterwards the **Design** may have a new **Deduction**.
_Avoid_: revert, refund

**Shortfall**:
How much more of a **Bead** a **Design** needs than its linked **Item** holds, in the bead's unit.
_Avoid_: deficit, missing stock

**Shopping list item**:
One catalog **Bead** to buy, with a quantity; a user has at most one per **Bead**.
_Avoid_: order, cart item

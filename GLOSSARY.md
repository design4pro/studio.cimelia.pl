# Glossary

Domain terms of Cimelia Studio, each with where it lives. Tables are in `app/server/db/schema.ts`; modules in `app/server/inventory/`.

When a ticket adds a term, add its Polish word in the same commit (**Ruler** is "Linijka", not "Miarka"), so the UI copy has one agreed word.

**Item**: a stock entry: something the user holds, with a quantity in its `unit` (`UNITS`: g, pcs, m, spool, pack) and an optional low-stock alert level. Table `item`, module `items.ts`. Brand + code is unique per user; an item links to at most one bead (`item_user_bead_uq`).

**Bead**: a catalog bead: a bead the user uses or wants, with colour and size geometry, kept apart from stock. Table `bead`, module `beads.ts`. Can be linked to one item ("add to stock").

**Stock movement**: one change of an item's quantity, with its reason (`MOVEMENT_REASONS` in `app/lib/domain.ts`: purchase, used, adjustment, gift) and the quantity after it. Table `stockMovement`, written by `items.adjustStock` and `items.create`.

**Category**: a user's grouping of items, a tree through `parentId`. Table `category`, module `categories.ts`.

**Location**: a place where items are stored (box, drawer, organizer cell). Table `location`, module `locations.ts`.

**Design**: a bead pattern (loom, peyote, brick or stringing) with its grid and one to ten **Colourways** of catalog beads or custom colours. Table `design`, module `designs.ts`.

**Design size**:
The UTF-8 bytes of a **Design**'s stored grid, mask, **Palette**, **Colourways**, preview, **Progress** and **Reference image** fields, measured as written; at most 256 KiB per **Design** (ADR 0009). It is a bound on one **Design**, not on a user.
_Avoid_: design limit, size limit, quota, storage budget, account size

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
One step of the reading order from a **Start corner**: one row as a beader counts it, two for peyote's first line when the **Start method** is "Rows 1–2", one **Fringe strand**, or the whole strand for stringing.
_Avoid_: row (a row is one row of the grid), round

**Bead step**:
One bead picked up in a **Line**. "Stitch" stays the technique of a **Design** (loom, peyote, brick, stringing).
_Avoid_: stitch, cell

**Done line**:
A **Line** marked finished in **Progress**.
_Avoid_: completed row

**Progress**:
The saved place in **Bead Mode** for one **Design**: its **Start corner**, **Start method**, **Line**, **Bead step**, **Done lines** and view settings.
_Avoid_: tracker state, session

**Deduction**:
The one subtraction of a **Design**'s beads from stock, at most once per **Design** whatever its number of **Colourways**, taken from the **Current colourway** and recorded as **Stock movements** with reason "used". Its record is "the deduction's lines": the **Colourway**'s name, per **Item** the amount subtracted and the amount short, plus the colours skipped and why.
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

## Multi-drop and fringe

**Drop count**:
How many beads a peyote or brick **Design** picks up together as one **Stitch group**: 1, 2 or 3, set when the **Design** is created and never changed (`design.drop`, ADR 0010). Loom and stringing always have 1. "Drop" alone stays the bead shape.
_Avoid_: drop, drops, multi-drop (as a noun)

**Stitch group**:
The **Drop count** of neighbouring beads picked up together in one stitch of a peyote or brick **Design**; each of its beads is still one grid cell and one **Bead step**.
_Avoid_: stitch, unit

**Fringe**:
The beads hanging below a brick **Design**'s body: its last `design.fringe_rows` grid rows (0 means no Fringe), read as **Fringe strands**, not as rows (ADR 0010).
_Avoid_: dangles, tassel, fringe rows (as a user word)

**Fringe strand**:
One strand of **Fringe** under one bead of the body's bottom row, read top to bottom, ended early by an empty cell; each is one **Line**.
_Avoid_: strand (that is the stringing **Line**), dangle, fringe line

**Start method**:
How the first **Lines** of a peyote or brick **Design** are worked: for peyote "Rows 1–2" together or a starter strip (Row 1, then Row 2); for brick a ladder or a two-row start. Kept in **Progress** next to the **Start corner**, which says where reading begins, not how.
_Avoid_: start, start type, start corner

## Print, share and design files

**Print page**:
The printable view of one **Design** at `/designs/:id/print`, outside the app layout, printed with the browser's print; it holds the cover, **Colour chart**, **Symbol chart**, **Legend**, word chart and thread, each switched on or off in the URL. It shows one **Colourway**, the **Current colourway** unless the URL names another. Shows no stock or **Shortfall**.
_Avoid_: PDF, booklet

**Colour chart**:
The grid of a **Design** drawn in its palette colours, as an SVG on the **Print page**, split by rows into page-sized blocks with the column ruler and row numbers on each page.
_Avoid_: preview, pattern image

**Symbol chart**:
The grid of a **Design** drawn with each palette entry's symbol instead of its colour, laid out like the **Colour chart**.
_Avoid_: black-and-white chart

**Legend**:
The table of a **Design**'s palette on the **Print page**: symbol, code, name, bead count and approximate grams per entry.
_Avoid_: key, colour list

**Share image**:
A PNG of a **Design**'s grid made in the browser, with symbols on or off, for download only.
_Avoid_: export, screenshot

**Design file**:
A portable JSON copy of one **Design** (`format: "cimelia-design"`, `version: 3`; a version 1 file is read as **Drop count** 1 with no **Fringe**, and a version 1 or 2 file as Square with **Warps** off, ADR 0010 and 0011), saved as `<slug>.cimelia.json`; it carries the grid, mask, **Drop count**, **Fringe** rows, a loom's **Ending**, **Warps** shown and **Warp** colour, the **Current colourway**'s **Palette** and size settings, never the other **Colourways**, ids, revision, preview, **Progress** or **Deduction**.
_Avoid_: backup, JSON export

**Design file import**:
Creating a new **Design** from a **Design file**; a bead entry matches one of the user's **Beads** by brand + code (both trimmed, case ignored, like the other brand + code lookups), else it becomes a custom colour. Plain "import" stays the shop-URL import of `app/server/import/`.
_Avoid_: import, restore, upload

## Editor view helpers

**Ruler**:
Numbered column and row bands along the top and left of the editor's grid, counted as the **Colour chart**'s column ruler and row numbers are (from 1, columns from the left, rows from the top). An editor view helper: kept per browser, not part of the **Design**, and never in the **Design file**, **Print page**, **Share image** or **Bead Mode**.
_Avoid_: measure, scale, axis

**Centre guides**:
The middle column and middle row of the editor's grid, drawn in their own colour with the grid lines between beads (one toggle, "Grid and centre lines"). With an odd count the guide runs through the middle bead, with an even count along the line between the two middle beads; only where the beads line up straight (loom both ways, peyote the column, brick the row). An editor view helper, like the **Ruler**.
_Avoid_: crosshair, centre mark, symmetry axis (the mirror tools' axis is part of an edit)

## Photo to pattern and reference image

**Photo to pattern**:
Making a **Design**'s grid and palette from a photo, matched to the user's **Beads**: either a new **Design** or into an existing one (replacing all cells or filling empty ones). For loom, peyote and brick only.
_Avoid_: import, photo import, conversion, auto-pattern

**Bead source**:
The set of **Beads** that **Photo to pattern**, **Similar colours** and **Match to beads** may pick from for a **Design**: all of the user's non-archived **Beads** that have a colour and fit the **Design**'s bead size and shape, or only those **In stock**.
_Avoid_: catalog mode, colour source

**In stock (of a Bead)**:
A **Bead** whose linked **Item** is not archived and holds a quantity above zero. It says nothing about whether there is enough for a **Design**; that is the **Shortfall**.
_Avoid_: owned, available, have

**Palette limit**:
The most distinct **Beads** a **Photo to pattern** result may use (24 by default, at most 62, the number of palette symbols).
_Avoid_: colour count, max colours, number of colours

**Locked cells**:
Grid cells of a **Design** that drawing tools and **Photo to pattern** leave unchanged; the editor's "Lock beads" tool sets them. **Replace** and **Match to beads** change a **Palette entry** rather than cells, so they change Locked cells too, and those cells stay locked. "Mask" is the code's name for the stored set, not a word for users.
_Avoid_: mask, frozen cells, protected cells

**Reference image**:
One photo shown under a **Design**'s grid in the editor to trace or compare against, with its own opacity, place, scale and lock; at most one per **Design**. It is not part of the pattern: no **Design file**, **Print page**, **Share image** or **Bead Mode** shows it.
_Avoid_: background, overlay, underlay, photo layer, tracing image

**Selection**:
The set of cells of a **Design**'s grid that the editor's select tool has picked, empty cells included (ADR 0016); the tool picks whole rows, a rectangle or every cell of one **Palette entry**, and a pick can be added to the Selection, subtracted from it, or the whole Selection inverted. Any Selection can be cut, copied and pasted; only its beads are placed, so its empty cells are transparent. Copied whole rows are the exception: they paste as rows, empty cells included, and Repeat works on whole rows only. A plain drag from a selected cell, or an arrow key with the select tool, moves its beads in the allowed steps of the **Stitch**, stopping at the edge; **Locked cells** never change. It is not saved. Selecting changes no bead, unlike **Locked cells**. A flip reflects its beads within the rows and columns holding it, as one undo step: a Locked bead stays, so does a bead that would land on one or on a bead outside the Selection, a bead that stays keeps its cell selected, and body and **Fringe** beads never cross.
_Polish_: zaznaczenie
_Avoid_: marquee, region, highlight

## Palette tools

**Palette**:
The ordered list of one **Colourway**'s **Palette entries**, at most 62, one per symbol. All **Colourways** of a **Design** share the symbols and their order, so a cell shows the entry at the same place in each.
_Avoid_: colour list, colours

**Palette entry**:
One colour of a **Palette**: either a **Bead** or a **Custom colour**, with its own symbol.
_Avoid_: colour slot, swatch

**Custom colour**:
A **Palette entry** that is only a colour and a label, with no **Bead** behind it, so it has no stock.
_Avoid_: free colour, own colour

**Replace (a colour)**:
Changing one **Palette entry**'s **Bead** for another, so every cell of that entry shows the new **Bead**, as one undo step. When the new **Bead** already has its own **Palette entry**, the cells join that entry and the old entry goes. With two or more **Colourways** the entries never join, so one **Bead** may sit in several **Palette entries** of a **Colourway**.
_Avoid_: swap, recolour, replace everywhere

**Similar colours**:
The **Beads** whose colour lies within a **ΔE band** of one **Palette entry**, taken from the **Design**'s **Bead source**; picking one is a **Replace**.
_Avoid_: alternatives, near colours

**ΔE band**:
How close two colours look, by their CIEDE2000 difference: under 1 near-identical, under 2 very close, under 5 close, under 10 similar.
_Avoid_: tolerance, distance, match level

**Match to beads**:
Turning the **Custom colours** the user ticks into their nearest **Beads**, each as a **Replace**, all in one undo step.
_Avoid_: auto-match, convert, snap to beads

**Colourway**:
One named way of colouring a **Design**: its own **Palette** over the shared grid, symbols, **Locked cells**, **Progress** and **Reference image**. A **Design** has one to ten, with names unique ignoring case.
_Avoid_: variant, colour set, palette version

**Current colourway**:
The **Colourway** a **Design** shows and works from: the editor, **Bead Mode**, materials, **Shortfalls**, the **Share image**, the **Design file** and the **Deduction** all use it. Switching makes another **Colourway** current.
_Avoid_: active colourway, selected colourway, main palette

## Stock import and bulk actions

**Stock import**:
Adding a list of codes and quantities, pasted or from a CSV file, to the user's stock in one step: each row matches an **Item** or a **Bead**, and the user sees every row's outcome before applying it. "Add" adds each quantity as a purchase; "Set" makes it the **Item**'s quantity.
_Avoid_: import, CSV import, bulk import, paste list

**Unmatched row**:
A row of a **Stock import** that matches no **Item** or **Bead**, or cannot be applied, shown with its reason and never applied.
_Avoid_: error row, failed row, skipped row

**Swatch made**:
A mark on a **Bead** that the user has beaded a test piece with it, so its real colour is known.
_Avoid_: sample, swatch, tested

**Bulk action**:
One change applied at once to the **Items** the user selects in the stock list.
_Avoid_: batch edit, mass edit, bulk edit

## Stamps

**Stamp**:
A named motif a user saves from a **Design**, at most 100 per user, usable only on a **Design** with the same stitch and **Drop count**. It holds its cells, starting on a stagger boundary, and their colours, and is cut from body rows or from **Fringe** rows, never both; a colour keeps its **Bead**'s brand, code and hex, so deleting a **Bead** is never blocked by a Stamp. Placing it puts its beads on a **Design** in the stitch's stagger steps, only in the rows it was cut from (body or **Fringe**), and adds the colours the **Palette** does not have. Table `stamp`, module `stamps.ts`.
_Polish_: stempel
_Avoid_: motif (as a user word), template, brush

## Loom threads and endings

**Design thumbnail**:
The small drawing of a **Design** on its design card and on the **Print page** cover, made from the stored downsampled preview, never the full grid (`DesignPreview`). "Preview" stays the code's name for the stored field.
_Avoid_: preview, bracelet view

**Warp**:
One of the lengthwise threads of a loom **Design**; a loom **Design** has its column count + 1 of them, one between each two beads and one at each side (`app/lib/beading/thread.ts`).
_Polish_: osnowa (a single thread: nić osnowy; the UI says "nici osnowy" for all of them)
_Avoid_: thread (the word for all thread of a **Design**), string, warp line

**Edge warp**:
One of the two outer **Warps** of a loom **Design**, drawn thicker than the inner ones by a fixed ratio.
_Polish_: skrajna nić osnowy
_Avoid_: border thread, side thread

**Ending**:
How the **Warps** of a loom **Design** finish beyond its last row: Square (cut straight at the band) or Cone (`design.loom_ending`, Square by default). Loom only.
_Polish_: wykończenie osnowy ("zakończenia" in Polish shops are end caps, so avoid the bare word)
_Avoid_: end style, taper, finish

**Cone ending**:
An **Ending** where the bare **Warps** gather from the band's width to the cord, drawn beyond the last row; it covers no grid rows, so it changes no bead count, thread length or **Deduction** (ADR 0012). A beaded taper is empty cells the user draws in the grid.
_Polish_: stożek z nici osnowy (the UI option reads "Stożkowe", an adjective that agrees with "Proste" under "Wykończenie osnowy")
_Avoid_: taper, cone rows, pointed end

## Bead preview and 3D view

**Finish**:
The surface of a **Bead** that sets how it takes light (matte, metallic, silver-lined, AB and the other catalog kinds); a **Bead** has one or none known, and none is drawn as plain opaque. Not the **Ending** of a loom **Design**, which avoids the word.
_Polish_: wykończenie (the **Ending** is always "wykończenie osnowy")
_Avoid_: coating, surface, effect

**Bead preview**:
The popover a **Palette entry**'s row opens in the editor, showing the entry's photo or colour block, its name and, for a **Bead**, its details. Always the two words: "preview" alone stays avoided, and the small drawing of a whole **Design** is its **Design thumbnail**. `designs.preview` stays the code's name for its strings.
_Avoid_: hover card, preview, tooltip, bead card

**Bead 3D view**:
A turnable drawing of one **Bead** in its shape, colour and **Finish**, shown in the **Bead preview** in place of the photo or colour block when the user turns it on (ADR 0013). Only for a **Palette entry** with a **Bead**, never a **Custom colour**; a whole **Design** in 3D is its **Design 3D view**.
_Avoid_: 3D preview, 3D render, bead model

**Design 3D view**:
A turnable, zoomable drawing of a whole **Design**'s beads in 3D from the editor's grid and the **Current colourway**, shown **Flat** or **Worn** (ADR 0014). Empty cells draw nothing; **Warps** and the **Cone ending** are not drawn. Not part of **Bead Mode**, the **Print page** or the **Share image**.
_Polish_: widok 3D wzoru
_Avoid_: 3D preview, finished view, render, bracelet view

**Flat**:
The **Design 3D view** mode that lays the beadwork out as a flat strip.
_Polish_: płasko
_Avoid_: unrolled, strip view

**Worn**:
The **Design 3D view** mode that rolls the beadwork's length into a closed ring whose circumference is the beadwork length (for peyote, rows × bead height, so the staggered ends interlock; ADR 0014), the two ends meeting, with no clasp drawn; a strung **Design** becomes a closed strand. Not offered for a brick **Design** with **Fringe**.
_Polish_: na ręce
_Avoid_: finished (that word is the **Finish**'s), rolled, cuff, tube

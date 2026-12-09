# Design file format: versions 1 and 2, version 1 moved forward in code, matched by brand + code, ids never trusted

A **Design file** is compact JSON `{format: "cimelia-design", version: 2, name, stitch, bead key, cols, rows, drop, fringeRows, grid, mask, palette[{kind, symbol, hex, label, brand?, code?}], wrist, ease, clasp, cord, collection}`. Studio writes version 2. `drop` is the **Drop count** (1 to 3) and `fringeRows` the **Fringe** rows of a brick **Design** (0 for none), both written after the size fields (ADR 0010). It carries no ids, revision, preview, **Progress** or **Deduction**, because those belong to one user's database and one **Design**'s history, not to the pattern. It carries the **Current colourway** only (ADR 0008).

Import reads versions 1 and 2. `readDesignFile` (`app/lib/beading/design-file.ts`) moves an older file forward in code before the schema reads it: a version 1 file becomes version 2 with `drop: 1` and `fringeRows: 0`, whatever `drop` or `fringeRows` it carried, because version 1 never had them. Any other `version` (3, 0, 1.5, text, none) is refused as `invalid` with a message that starts with the field (`version: This design file is version 3; this Studio reads versions 1 and 2`), as is any other `format`. A later version is moved forward the same way, one step at a time. A version 2 file whose `drop` or `fringeRows` does not fit its stitch or size is refused with a message that names the field: a `drop` above 1 on loom or stringing (`drop`), a column count that is not a multiple of the **Drop count** or is under two **Stitch groups** (`cols`), **Fringe** on a stitch other than brick, or **Fringe** that leaves no body row (`fringeRows`). The import service creates the **Design** with the file's **Drop count** and **Fringe**.

A **Design file import** never reads bead ids from the file: a bead entry matches a **Bead** of the importing user by brand + code, both trimmed and compared ignoring case, like the app's other brand + code lookups (scoped by `userId`), and an unmatched entry becomes a custom colour (hex + label), listed to the user after the import. The browser reads the file and posts JSON to `/designs/import`; `designs.importDesign` parses it with its own schema (the `designSaveSchema` pattern rules plus `format`, `version`, `drop` and `fringeRows`) and always creates a new **Design**, under the 500-design cap. This matches ADR 0003, where duplicating a design does not copy its **Progress**: an imported design starts with no **Progress** and no **Deduction**. Two entries that resolve to one **Bead** are accepted, since one **Bead** may sit in several **Palette entries** (ADR 0008).

## Considered Options

- Version 1 only, as ADR 0004 had it (the first design of this format): dropped, because **Drop count** and **Fringe** must travel with the pattern, and a 2-drop file read as 1-drop would be a half-read pattern.
- Adding `drop` and `fringeRows` to version 1 without a new version: rejected. `designFileSchema` drops unknown keys, so an older reader would silently lose them and import a 2-drop pattern as 1-drop.
- Trusting bead ids from the file: rejected, because ids are per user and per database, so a file from another account or a restored backup would point at the wrong or a foreign **Bead**.
- A full backup with **Progress** and **Deduction**: rejected, because a **Deduction** is tied to **Stock movements** that the file cannot carry, and a copied **Progress** would be one person's cursor on someone else's work.
- Accepting unknown versions on a best-effort basis: rejected, because a silently half-read grid is worse than a clear refusal.
- Keeping the version 1 schema beside a version 2 one: rejected. One schema, with version 1 stepped forward before it, keeps a single set of rules for the pattern.

## Decisions accepted automatically (2026-12-06, the user may overrule)

These are ADR 0004's, which this ADR replaces, and stand.

- Matching a bead entry: brand and code both ignore case and are trimmed (user decided 2026-12-06: case-insensitive code, the same rule as `beads.findByCode` and `items.findByCode`). Why: one brand + code rule across the app, so `tr-08` in a hand-edited file still finds `TR-08`. An entry without a brand is not looked up; an archived **Bead** matches.
- Palette symbols clash in the file: keep the file's symbols and reject duplicates as `invalid`. Why: the **Symbol chart** needs one symbol per entry, and renaming would change the printed chart.
- Name clash with an existing **Design**: keep the name as is, no suffix. Why: names are not unique today.
- Entry points: the editor menu (Print, Share image, Export design file) and an "Import design file" button on the design list. Why: one place per **Design**, one place for a new one.
- One spec, three tracer bullets in order: **Design file**, **Print page**, **Share image**. Why: the file fixes the data shape the other two read.
- The **Print page** is a route, not a dialog; section toggles are URL search params; Print calls `window.print()`. Why: a URL can be reopened and printed again with the same sections.
- The word chart on the **Print page** reads from the saved **Progress** **Start corner** if any, else the stitch's first corner; the page saves nothing.
- Paper size A4 by default, Letter as a toggle through `@page`; no guess from the locale.
- The **Share image** is made in the browser, long side capped near 4096 px; download only.
- File names are `<ascii-slug>.cimelia.json` and `<slug>.png`; the **Print page** title is the design name.
- No new MCP design tools in Phase 5.

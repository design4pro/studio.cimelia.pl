# Design file format v1: versioned, matched by brand + code, ids never trusted

A **Design file** is compact JSON `{format: "cimelia-design", version: 1, name, stitch, bead key, cols, rows, grid, mask, palette[{kind, symbol, hex, label, brand?, code?}], wrist, ease, clasp, cord, collection}`. It carries no ids, revision, preview, **Progress** or **Deduction**, because those belong to one user's database and one **Design**'s history, not to the pattern. A **Design file import** never reads bead ids from the file: a bead entry matches a **Bead** of the importing user by brand + code, both trimmed and compared ignoring case, like the app's other brand + code lookups (scoped by `userId`), and an unmatched entry becomes a custom colour (hex + label), listed to the user after the import. The browser reads the file and posts JSON to `/designs/import`; `designs.importDesign` parses it with its own schema (the `designSaveSchema` refinements plus `format` and `version`) and always creates a new **Design**, under the 500-design cap. Only version 1 is accepted; any other `format` or `version` is rejected as `invalid` with a clear message, and a later version will be migrated forward in code to the current shape. This matches ADR 0003, where duplicating a design does not copy its **Progress**: an imported design starts with no **Progress** and no **Deduction**.

## Considered Options

- Trusting bead ids from the file: rejected, because ids are per user and per database, so a file from another account or a restored backup would point at the wrong or a foreign **Bead**.
- A full backup with **Progress** and **Deduction**: rejected, because a **Deduction** is tied to **Stock movements** that the file cannot carry, and a copied **Progress** would be one person's cursor on someone else's work.
- Accepting unknown versions on a best-effort basis: rejected, because a silently half-read grid is worse than a clear refusal.

## Decisions accepted automatically (2026-12-06, the user may overrule)

- Matching a bead entry: brand and code both ignore case and are trimmed (user decided 2026-12-06: case-insensitive code, the same rule as `beads.findByCode` and `items.findByCode`; this replaces the first draft's exact code). Why: one brand + code rule across the app, so `tr-08` in a hand-edited file still finds `TR-08`. An entry without a brand is not looked up; an archived **Bead** matches; two entries that resolve to one **Bead** are `invalid` (amended 2026-12-08, see below).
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

## Amendment (2026-12-08, accepted automatically, the user may overrule)

- Two entries that resolve to one **Bead** are no longer `invalid`: since ADR 0008 (**Colourways**, spec #105) one **Bead** may sit in several **Palette entries**, so import accepts such files. The format stays version 1.

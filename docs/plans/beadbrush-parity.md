# BeadBrush parity: index

Bring Cimelia Studio to feature parity with BeadBrush (https://beadbrush.com) where it makes sense for Cimelia, a single-user jewellery studio. This file is the roadmap: goal, phase table, a scope paragraph with design notes and risks for each later phase, and the decisions the user has not answered yet. Each phase gets its own full plan when its turn comes.

All paths are relative to the repo root.

**Status: Phases 3a, 4, 5, 3b and 6 (6a spec #75, 6b spec #76) are released (2026-12-08).** Phase 6 went to production at 80488dd on 2026-12-08, with follow-up limits and fixes at 9434026 the same day. Colourways are being built (spec #105, tickets #106-#114, ADR 0008): #106 (one Bead in several Palette entries), #108 (Colourways stored on the Design), #109 (add, rename, delete and switch Colourways in the editor), #110 (Palette entry actions keep the same places in every Colourway), #111 (bead usage and delete check see every Colourway), #112 (Deduction and MCP name the Current colourway; the name in the editor is left open), #113 (the Print page prints a chosen Colourway) and #114 (the design save takes up to 256 KiB, so a full Design with ten Colourways saves; its security review, issue #119, is built from ADR 0009: each Design's Design size is capped at 256 KiB and Bead text is stripped of control characters) are built, not released. Q1 answered (§7). The decisions in §6 use their defaults until answered.

**Supersedes** the Phase 3–6 order of the old roadmap (`~/.claude/plans/maj-c-aplikacj-do-zarz-dzania-bubbly-unicorn-of-7415fdb2-9f67-41de-8db8-581782a8c841.md`). Phases A, 0, 1 and 2 of that roadmap are done and stay as written. Mapping: old 3 (peyote, brick, photo) → new 3a + 3b; old 4 (tracker) → new 4; old 5 (export and print) → new 5; old 6 (stock link) → its deduction, shopping list and MCP design tools move into new 4, its materials view already exists (Phase 2 Materials panel).

## Parts

| Part | File | Lines | Status |
|---|---|---|---|
| Index | this file | – | live |
| Research copy (feature inventory, 64-row gap table, phase order, open questions) | `docs/plans/beadbrush-parity-research.md`, cited as "research-BB §n" | 280 | reference |
| Phase 3a plan | `docs/plans/beadbrush-parity-phase-3a.md` | 319 | planned |
| Runtime and domain claims | `docs/plans/beadbrush-parity-probes.md` (P1–P7, D1–D4 for 3a; D10–D14 for 3c; later phases append) | 44 | live |
| Phase 3c (2- and 3-drop peyote and brick, Start methods, brick Fringe): decisions | `docs/adr/0010-drop-count-and-fringe-in-the-grid.md`; plan `docs/plans/beadbrush-parity-phase-3c.md` | – | decided 2026-12-09; plan to write |
| 3a smoke checklist and run log | `e2e/designer-3a.smoke.md` (written by the tester in step 3a.2) | – | to write |

Earlier plans this builds on: `docs/plans/bead-designer-phase-1-catalog.md` (P1), `docs/plans/bead-designer-phase-2-designer.md` (index), `docs/plans/archive/bead-designer-phase-2a.md`, `docs/plans/bead-designer-phase-2b.md`, `docs/plans/bead-designer-research.md`.

## 1. Goal

The user designs loom, peyote, brick and strung pieces, follows them bead by bead while making them, subtracts the beads used from stock, prints the pattern, turns a photo into a pattern, and manages palettes and stock imports, all in Studio, with no paid tiers or limits. Features that only serve a multi-user product (plans, credits, referrals, public sharing) and the costly radial work stay out. A 3D view of the whole Design was out too, until the user asked for it on 2026-12-10: it is being built as the Design 3D view (spec #201, ADR 0014).

## 2. Phase table

Order: 3a → 4 → 5 → 3b → 6 → Later (research-BB §3, with the stock deduction moved into 4 by decision 3). Size: S ≤ 2 days, M ≈ 1 week, L > 1 week. "Gap rows" are rows of research-BB §2.

| Phase | Scope | Gap rows | Size | Depends on | Migration |
|---|---|---|---|---|---|
| **3a** | Stitch geometry (peyote 1-drop even and odd count, brick 1-drop; loom and stringing moved behind the same interface), reading order and valid start corners, peyote and brick in the designer, word chart with start corner and Copy | 3, 4, 42 | L | Phase 2 (done) | **No** |
| **4** | Bead Mode tracker (stitch and row stepping, direction, rotate and flip, mark rows done, progress saved), subtract from stock once per design, shopping list from shortfalls, read-only MCP tools for designs | 43, 44, 45, 63 | L | 3a (`chart()`) | **Yes**: `design.tracker_state`, table `design_deduction`, table `shopping_item` |
| **5** | Print page with print CSS (cover, colour and symbol charts, legend, word chart, thread, A4 and Letter, one Cimelia look) and the browser's Save as PDF; share PNG; design JSON export and import | 47, 48, 51 | M | 3a; 4 for the saved start corner | No |
| **3b** | Photo → pattern in the browser (crop ratio, size presets with cm, catalog or in-stock beads, palette limit 24, optional dithering, preview, regenerate, accept); reference image layer under the grid | 40, 41 | L | 3a (bead aspect per stitch) | **Yes** for the reference image (`design.reference_image`); none for photo → pattern alone |
| **6** | Palette depth (similar colours, replace everywhere, match custom colours to real beads, sort, remove unused, reorder), colourways (≤ 10 palettes per design), inventory paste-a-list and CSV import, swatch-made flag and bulk stock actions | 36, 37, 38, 39, 57, 58 | M + M | 3a; 5 for export of colourways | **Yes** for colourways; maybe `bead.aliases` for code aliases in imports |
| **Later** | See §4 | the rest | – | – | per item |

## 3. Phases

### 3a. Peyote and brick, word chart

Full plan: `docs/plans/beadbrush-parity-phase-3a.md`. The grid stays a dense rectangle for every stitch; the half-bead stagger lives only in `app/lib/beading/stitches/`, which every later phase reads (tracker, print, photo sizing). No migration. Q1 (§7) answered 2026-12-04: the user confirmed the reading rules D1–D4.

### 4. Bead Mode, stock deduction, shopping list

**Scope.** A full-screen tracker at `/designs/:id/work`, outside `app-layout`: the chart with the current line highlighted and the current bead outlined, a word chart view and a split view, buttons and keys that step one stitch or one line (rolling over at line ends), counters, the beading direction for peyote and brick, rotate (quarter turns) and flip of the view only, auto-turn for peyote and brick, mark line done, start-corner setup on first open (only `startCorners`), reset progress. A bead list for the design with **Subtract from stock** (once per design) and **Add shortfalls to the shopping list**. A shopping list page: tick bought, change amounts, add bought to stock. MCP tools `list_designs` and `get_design_materials` (read-only), from the old roadmap's Phase 6.

**Design notes.**
- Reading order comes only from `stitchRules(...).chart(corner)` (3a). A stitch is one bead in 1-drop; peyote's "Rows 1–2" line counts as one line.
- `design.tracker_state` (JSON text, nullable): corner, line, stitch, done lines (bit string like the mask), rotate, flip, auto-turn, view. Written only by a new `designs.saveTracker(id, input)` with its own schema (user-settable: those fields; the service checks the corner against `startCorners` of the stored stitch and clamps line and stitch to the chart). It stays out of `designSaveSchema`. A save that changes the grid size resets the position (rule written in the 4 plan).
- **At most one deduction per design**: table `design_deduction` (id, user_id, design_id, created_at, lines JSON of what was subtracted) with unique index `design_deduction_design_uq` on `design_id` (text ids, case-sensitive equality, NOT NULL, so no NULL or case question). `designs.deductStock(id)` inserts that row and, in the same D1 batch, writes `stock_movement` rows (reason `used`, note = design name) and the new `item.quantity` values. Never below zero: subtract `min(have, need)` and report the shortfall (today `itemService.adjustStock` throws `insufficient_stock` below zero, so the batch builds its own statements). Unique violation → `InventoryError("conflict")`. Test: two deductions at once with `Promise.allSettled`, exactly one succeeds. Undo (Q6) deletes the row and writes reverse movements.
- Materials: per palette bead → linked item, g ↔ pieces via beads per gram (≈), custom colours and beads with no item listed but skipped. Reuses `designStats` and `restock.ts` for packs and cost.
- **Shopping list**: table `shopping_item` (id, user_id, bead_id NOT NULL, quantity, unit, bought_at, source_design_id, timestamps) with unique index `shopping_item_user_bead_uq` on (`user_id`, `bead_id`): one row per bead, re-adding updates it (`ON CONFLICT DO UPDATE`). Custom colours cannot be added (no bead). "Add bought to stock" goes through `itemService.adjustStock` (reason `purchase`) or `beads.addToStock` when no item exists.
- Input schemas: `saveTracker` and `addToShoppingList` take only user-settable fields; `bead_id` on the list comes from the design's palette on the server, never from free input on the deduction path.

**Risks.** Double deduction (unique index plus race test); D1 batch atomicity (runtime claim, cite the D1 docs or probe in workerd); Wake Lock and Fullscreen APIs on iPad and iPhone Safari (claims, `unverified`; the tracker must work without them); progress lost on a closed tab (debounced save plus `pagehide`, as R8/R9 in the Phase 2 probes); unit conversion is approximate (show "≈"); `security-auditor` on the new tables, the MCP tools and userId scoping of every new query. Q2 (§7) sets the target device.

### 5. Print, share image, design files

**Scope.** `/designs/:id/print`: a print-friendly page and the browser's Save as PDF (decision 5). Sections with toggles: cover (name, preview, stitch, bead, finished size, bead count), colour chart, symbol chart, legend (symbol, code, name, count, ≈ grams), word chart from the saved start corner (default corner until Phase 4 has saved one), thread and finished size. A4 and Letter. One Cimelia look, no themes. Share PNG of the chart (with or without symbols) via download. Design JSON export and import (versioned).

**Design notes.** Charts render as SVG or a high-resolution canvas image for print; long charts split into pages by rows with a repeated header. JSON format `{ format: "cimelia-design", version: 1, stitch, bead, cols, rows, grid, mask, palette }`; import creates a new design through a new `designs.importDesign(input)` with its own schema: bead palette entries are matched by brand + code inside the user's own catalog (bead ids from a file are never trusted), unmatched ones become custom colours. The existing body-size check covers the upload. No migration.

**Risks.** `@page size` and page-break behaviour differ across Chrome, Safari and Firefox (claims, probe per browser); very long designs (1 000 rows) and page count; `canvas.toBlob` memory on iOS for big PNGs; JSON import validation (fuzz the schema, cross-user bead ids). After-deploy check: print preview on the user's Safari.

### 3b. Photo → pattern, reference image

**Scope.** A wizard on `/designs/new` ("start from a photo") and in the editor (replace or fill empty cells): pick an image, rotate, flip, crop with ratio presets (free, 1:1, 4:5, 3:2, 16:9), size presets plus typed width with aspect lock, cm readout for the chosen bead, bead source (catalog by default, or only beads in stock), palette limit (default 24, max 62), dithering toggle (off by default), preview side by side, regenerate, accept (one undo step). A reference image layer in the editor: opacity, move, scale, lock, show under the beads.

**Design notes.** Everything runs in the browser (decision 4): decode with `createImageBitmap`, downscale to ≤ 1 024 px, colour reduction in Lab (median cut or k-means to the limit), then nearest bead by CIEDE2000 from `app/lib/beading/color.ts`, with Lab values precomputed and a cache per quantised colour. The bead aspect and stagger come from `stitchLayout` (3a), so peyote and brick photos come out in proportion. Heavy work runs in a Web Worker. The reference image uploads through the existing R2 image route (`app/server/images.ts`, user-scoped keys); `design.reference_image` (JSON: key, opacity, x, y, scale, locked) is server-owned and set only by its own service method.

**Risks.** HEIC decoding is missing in Chrome and Firefox; EXIF orientation handling of `createImageBitmap`; memory on iPhones; Vite worker bundling under the React Router build (all runtime claims to probe); speed of 30 000 cells × 24 colours (budget in the 3b plan); colour fidelity depends on catalog hex values.

### 6. Palette tools, colourways, stock imports

**Scope.** In the palette: similar colours (ΔE bands: < 1 near-identical, < 2 very close, < 5 close, < 10 similar; owned or not), replace a colour everywhere (one undo step), match custom colours to the nearest real bead, sort, remove unused, reorder, re-assign symbols. Colourways: up to 10 named palettes per design with the same slots and symbols. Inventory: paste a list of codes, CSV import (code, quantity; up to 5 000 rows) with unmatched rows and reasons, swatch-made flag, bulk actions.

**Design notes.** Replace is a new `ToolOp` in `pattern.ts`, so undo works as for every tool. Colourways change the palette model: either `design.colorways` JSON or a `design_colorway` table with unique index on (`design_id`, `name`) (case rule decided in the 6 plan); the save schema changes, so 6's plan starts with a migration design. Imports go through `itemService` and `beadService`; matching uses the existing unique (user, brand, code) indexes; aliases may need a `bead.aliases` column.

**Risks.** Palette model migration of existing designs (backfill one colourway per design); CSV parsing on Workers within the body limit (or parse in the browser and send JSON); formula injection if a CSV export is added; ΔE results depend on catalog hex quality.

## 4. Later or never

| Item | Gap rows | Why not now | Promote when |
|---|---|---|---|
| 3c: 2- and 3-drop peyote and brick, brick fringe, starter-strip and two-row starts in the word chart | 5, 6 | Decision 2 | **promoted 2026-12-09** (Q5 answered in part; decisions in ADR 0010) |
| Advanced select (lasso, by colour, by area, move, flip, cross-design paste), stamps | 20, 21 | M each, editing works without them | after 6 |
| Multi-stop gradients, saved gradients, "mirror existing work", 2D repeat with flip, insert rows at a spot | 13, 15, 16, 23 | nice to have | after 6 |
| History panel, lock design, rotate view, rulers in cm, hold-to-paint touch mode, symbol schemes beyond 62 | 25, 26, 28, 29, 30, 33 | small, low value now | any time as S items |
| Finish rendering (metallic, matte, AB) | 31 | M, cosmetic | after 6 |
| Project type (ring, necklace, earrings) beyond bracelet sizing | 8 | sizing exists for bracelets | with 3c |
| Shade filter and finish groups in the catalog | 54 | S | with 6 |
| Import Beadographer, BeadTool 4, pasted word charts | 50 | M each; Cimelia has no files in those formats | the user asks |
| Radial shapes (warped square, triangle, kite, star, kaleidocycle), radial symmetry | 7, 17 | Decision 2; new non-rectangular geometry, L each | the user asks |
| 3D preview | 46 | L, new dependency | **promoted 2026-12-10** (the user's request): being built as the Design 3D view (spec #201, ADR 0014), with no new dependency |
| Public shared pattern pages | 49 | single-user tool; new public routes and a security review | never by default (Q4) |
| Bulk catalog seed (10 000 beads, aliases, discontinued flag) | 53 | Decision 6: licensing unclear | licensing is clear |
| Paid tiers, credits, trial, referral | 62 | Decision 1 | never |

## 5. Out of scope for the whole parity work

Paid plans and limits, multi-user features (sharing, collections across users, community photo contributions), server-side image processing and server-side PDF rendering, bulk third-party catalog data, and any production action (deploy, remote migration, secrets) without the user's explicit yes.

## 6. Decisions for the user (defaults in force until answered)

| # | Decision | Default (used by the plans) | If the user answers otherwise |
|---|---|---|---|
| 1 | Paid tiers or usage limits | None: every feature available, no credits, no watermark | A plan/limits module, a usage table (migration) and a check in every gated feature: about M, and every later phase grows |
| 2 | Pattern types now | Loom, stringing (built), peyote flat even and odd count, brick (3a); radial and 3D later | Multi-drop or fringe now: 3c moves before 4 (+M, migration for `drop` and fringe). Any radial shape: a new geometry family whose grid is not a rectangle, a migration of the grid format, L per shape |
| 3 | Stock deduction | In the tracker's bead list (Phase 4), once per design (unique index), writes `stock_movement` rows; shopping list from shortfalls | At "Start work" in the editor instead: same service method, different button. Once per piece made (repeatable): the unique index goes, a pieces count is stored, and the guard becomes "confirm again" |
| 4 | Photo → pattern | In the browser; catalog by default, option "only beads in stock"; palette limit 24; no dithering by default, with a toggle | Server-side: Workers CPU limits and a WASM image decoder, needs research first. Stock-only by default: the default flips, nothing else |
| 5 | PDF | Print page plus the browser's Save as PDF; no themes in the first version | Booklet for selling patterns (themes, licence and credits page, cover photo): Phase 5 grows from M to L and needs cover uploads to R2. Server PDF: Cloudflare Browser Rendering (paid product), research first |
| 6 | Bulk catalog import (10 000 beads) | Out of scope until the data licence is clear | A seed pipeline, `aliases` and `discontinued` columns, and a decision on global versus user-scoped beads (schema change): L |
| 7 | Polish term for brick stitch | "ścieg ceglany" (already in `app/locales/pl`), content-i18n confirms in step 3a.7 | Another term (for example "ścieg cegiełkowy" or the English "brick stitch"): one locale string |

## 7. Open questions

- **Q1 (answered 2026-12-04: "Rules OK, start 3a")**: confirm the beading rules D1–D4 in `docs/plans/beadbrush-parity-probes.md` and the worked examples in 3a §3.3 (peyote two-row start: even count starts bottom-left or top-right, odd count top-left or top-right; brick from any corner with alternating rows; loom rows all read the same way).
- **Q2 (Phase 4)**: which device is Bead Mode for: a tablet beside the beading mat (default), a phone, or a desktop? Sets the layout and whether keyboard stepping matters.
- **Q3 (Phase 6, answered 2026-12-07: colourways deferred, the recommended option)**: are colourways needed for the shop's product line (one design in several colour sets)? If yes, the palette model change moves before Phase 5, so print can show each colourway. Now planned: spec #105, tickets #106-#114, ADR 0008; not built.
- **Q4 (3D answered 2026-12-10)**: confirm that public sharing and 3D preview stay out. 3D: no longer out, the user asked for it, and it is being built as the Design 3D view (spec #201, ADR 0014). Public sharing: still out by default.
- **Q5 (answered in part 2026-12-09)**: are earrings (brick fringe) or multi-drop peyote wanted soon? If yes, 3c moves up. Multi-drop: yes, the user asked for Plan 3c, which also covers brick Fringe as its last slice (ADR 0010). Earrings as a project type: not yet, it stays a Later item.
- **Q6 (Phase 4)**: may a stock deduction be undone (default yes: reverse movements and allow a new deduction)?

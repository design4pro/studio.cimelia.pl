# BeadBrush feature inventory and gap analysis against Cimelia Studio

Date: 2026-12-04. Researcher, read-only. Copied into the repo by the planner on 2026-12-04 so the plans can cite it; the research scratch folder (raw notes, screenshots, the working copy of the User Guide) was not kept. Section numbers are the researcher's and stay stable: the parity plans cite them as "research-BB §n" (for example "research-BB §2 row 42").

Index: `docs/plans/beadbrush-parity.md`. Text below is the researcher's report, unchanged except for the scratch-folder paths in §0 and the screenshot names in §1.5.

## 0. Method, sources and limits

- **Live app, anonymous** (https://beadbrush.app, no account): every pattern type in the new-pattern wizard (both steps), every tool and its floating toolbar, symmetry modes, gradient sub-panels, select options, Edit Palette, Add beads (Find beads), Resize, Pattern settings, word chart, menu, Help, catalog (filters, bead line, similar colours, bead detail), the photo-to-pattern wizard up to "Pattern generated" (with a synthetic gradient PNG made in the browser), and a 390 px mobile layout. Creating a pattern anonymously keeps it in the page only ("Your work won't be saved until you sign in"); nothing was saved to an account.
- **Public User Guide** at https://beadbrush.app/user-guide (about 113 k characters; it documents the signed-in features in detail). (Third-party text: cite and summarise, never reuse its wording.)
- **Marketing pages**: beadbrush.com home + FAQ, /inventory, /pdf-export, /pattern-tracker, /pricing.
- **User's screenshots** (17, of which 3 viewed here: 8, 12, 15) and the brief's description of them.
- **Not reached (sign-in or paid)**: Bead Mode, Inventory page, Patterns list, Collections, Export PDF setup form, 3D preview, Share dialog, Settings. These are described from the User Guide and screenshots and marked **[guide/screens only]**.
- Tooling note: the shared Playwright MCP browser closed contexts between calls (other sessions use it), so each probe launched its own short-lived headless browser and closed it. No account, no email/password, no form with personal data, cookies declined, no purchase/trial.
- Raw notes and 9 screenshots stayed in the research scratch folder and are not in the repo.

---

## 1. Feature inventory

### 1.1 Pattern types and geometry

New pattern is a two-step wizard: **1 Type** (8 tiles + "Import from another app") then **2 Details**.

| Type | Sizing | Extra options | Default size → beads |
|---|---|---|---|
| Peyote Flat | Columns 1–200, Rows 1–500 | **Drop** 1/2/3; Start from Blank grid / From a photo; Project type | 10×20 → 200 |
| Loom | Columns 1–200, Rows 1–500 | Start from Blank / Photo; Project type (no Drop) | 10×20 → 200 |
| Brick Stitch | Columns 1–200, Rows 1–500 | Drop 1/2/3; **Add fringe** (strand of 1–50 beads off every bottom-row bead); Start from; Project type | 20×10 → 200 |
| Peyote Warped Square | Rows (rings): 5/10/15/20/Custom | – | 10 rows → 220 |
| Peyote Triangle | Rows | **Add connector round** (extra outer round to join triangles, not counted in Rows) | 10 rows → 165 |
| Peyote Kite | Rows 3–50 | herringbone spine; widens 2 beads every 2nd row; mirror only | 10 rows → 60 |
| Peyote Star | Rows; **Star points 5–7** | **Draw on all faces** (front/back); Flat vs Assembled view | 10 rows → 1100 |
| Kaleidocycle | Rows | Draw on all faces; 4 faces × 6 triangles; views Face 1–4, Assembly: Net, Assembly: Jellyfish | 10 rows → 3960 |

Common details fields: Pattern name (required); **Project type** Bracelet / Ring / Necklace / Earrings / Pendant / Flat piece (flat types only; drives the 3D wrap); **Bead brand** John Bead Cylin, Miyuki Delica, Miyuki Rounds, Preciosa Rocailles, Toho Aiko, Toho Rounds, Toho Treasure, All cylinders, All rounds; **Bead size** 15/0, 11/0, 10/0, 8/0, 6/0, 5/0, 2/0, Other; **Default palette** "Basic Rainbow", matched to the chosen bead line. A live summary line reads e.g. "Peyote Flat · 10×20 · 200 beads".

Geometry rules (guide): a pattern never mixes cylinders with rounds or sizes; round lines draw round beads, cylinder lines rectangular; Toho Treasure/Aiko 11/0 draw wider beads; changing brand/size in settings removes palette colours that no longer fit (confirmed, irreversible). Multi-drop peyote/brick highlights a stitch (2–3 beads) as one unit. Radial corners pick up two beads as one stitch.

### 1.2 Designer layout and canvas

- Top bar: app tabs (Designer, Bead Mode, Patterns, Collections, Inventory, Catalog), feedback, New, Open (folder grid of saved patterns with collection filter), Import, Export PDF, word chart, 3D preview, Share, Pattern settings, Undo/Redo, Save.
- Left panel: TOOLS (Paint, Fill, Shapes, Erase, Gradient / Select / Image, Symmetry, All faces for star and kaleidocycle) and PALETTE (palette switcher, swatches with symbol letters, eyedropper, Edit palette, Add beads, open catalog). Divider between tools and palette is draggable.
- Each tool opens a **floating, draggable rail** over the canvas (position remembered).
- Bottom dock: Pan (hand), Center, Zoom out / slider 0.25–3 / Zoom in, Rotate view −90° / wheel (any angle, snaps within 3°, saved per pattern) / +90°, Symbols toggle (T), Rulers (cm/in, finished size highlighted, "≈" when a default bead is assumed), Finishes toggle (metallic/matte/AB rendering on/off), Resize pattern, pop-out.
- Row numbers on both sides (odd/even split for peyote), grid size label ("49 × 215 grid"), selection size tag ("22 × 4 · 0 colors").
- **History panel**: named steps (Brush, Fill, Canvas Size), click to jump. Resize and type changes are undoable.
- **Lock pattern** (settings): blocks edits; chip on canvas.
- Autosave when signed in; anonymous work is lost on close.
- Touch: Drag to paint (one finger paints, two pan/zoom) or Hold to paint (one finger pans, press-and-hold paints); trackpad pinch and Alt+scroll zoom.

### 1.3 Designer tools

| Tool | What it does / UI | Notable details |
|---|---|---|
| Paint (P) | click/drag | touch mode chip "Drag to paint / Hold to paint" |
| Fill (G) | flood fill connected same-colour area | on star/kaleido with All faces copies to other faces |
| Erase (E) | clear beads | – |
| Eyedropper (I) | pick colour from canvas | – |
| Shapes | one grouped button; rail: Line / Rectangle / Ellipse + **Fill / Outline** | square drag = circle |
| Gradient (D) | rail: ramp swatch with **2–8 stops** (add/remove, drag position, hue picker + hex), 5 types **Linear, Radial, Angle, Reflected, Diamond** (keys 1–5), Shift snaps 15°, length/angle readout | **Fill colors from**: pattern bead line (e.g. Miyuki Delica 11/0), My inventory, or Current palette. **Max colors between stops** (ceiling per gap; 0 = hard bands; gaps trimmed to the shortest). On release asks "Proceed" (adds N beads to palette) or "Just my palette". **Saved gradients**: 7 starters (Sunset Wrap, Deep Water, Moss Line, Night Bloom, Desert Dusk, Ash to Chalk, Rainbow) + own named gradients (free: 3) |
| Select | rail: **By Bead / By color / By area / By lasso**; mode **Normal / Additive / Subtractive** (Alt = add once); Invert; Clear (Esc) | Ctrl/Cmd+A all, Ctrl/Cmd+D clear; drag to move, arrows nudge (Shift = far); Cut/Copy/Paste (paste follows pointer, works **across patterns**); Paste in place (Ctrl+Alt+V); **Flip H/V** (Shift+H/V); More: Delete beads, Invert, Deselect; **Repeat on paste** 1–10 copies with [ ] (paid). Selection changes are undo steps |
| Stamp | save a selection as a named motif ("Save as stamp"), place it anywhere; saved per account per stitch+drop; recolour via "Colors" mapping | [guide only] |
| Image | reference image layer (see 1.6) | – |
| Symmetry | Off / **Mirror** (Vertical, Horizontal, Both) / **Radial** (radial shapes) / **Repeat** (tile a section; optional flip on alternate tiles for loom) + **Mirror existing work** (click the source half/quarter/point) | Free: Mirror on loom/peyote/brick only; Radial, Repeat, symmetry on other types paid. "Remember mirror axes" setting |
| Clear | empties view or whole pattern, optional clear palette | undoable |
| Resize | tabs **Size** (type W/H, add to Left/Both/Right, Top/Both/Bottom), **Edges** (+/− per edge), **Insert** (rows/columns at a picked spot; pairs for peyote/brick to keep the stagger) | radial: Rows with Outside/Center (stretch); kite Top/Bottom; preview shows added (green) and deleted (red) beads |

### 1.4 Palette, colourways, symbols

- Palette panel: named palette dropdown ("Original"), swatches labelled A, B, C...; finish-rendered swatches.
- **Edit Palette** dialog: Add colors (+ From Catalog, + From Inventory, + Custom Color); Sort (Quantity in pattern or Color code, asc/desc, optional re-assign symbols); Palette tools (Palette editor, Auto-assign symbols, Remove unused (N), Match to real beads); bulk select with Remove; drag reorder. Columns COLOR, SYMBOL, CODE, NAME, IN PATTERN, IN INVENTORY with chips **Enough / Short N / Not in inventory / Not needed**. Row actions Edit, Replace, Similar, Remove. Footer "18 colors · 0 beads · 18 unused" and **Add N to shopping list**.
- **Symbols**: auto A–Z then AA–ZZ (702 max), custom up to 3 chars; settings for case (upper/lower/both) and punctuation after letters.
- **Colourways** (multiple palettes): up to 10 per pattern, same slots and symbols, switch recolours the pattern; **palette creator** bar with Current, Color shift, Monochromatic, Analogous, Complementary, Split-Complementary, Triadic, Tetradic + Hue/Saturation sliders, Match to bead line or My inventory. Free: 1 credit/month.
- **Match to real beads**: proposes nearest catalog/inventory bead per custom colour; close matches ready to apply, loose shown only.
- **Similar colors**: ranked ΔE list (Near-identical, Very close, Close, Similar; ΔE ≥ 10 dropped), owned/not owned, Hide finishes chips, Swap (replace everywhere, undo) or Add. Probed: DB-0010 → #401 ΔE 0.2 ... CY11-1003 ΔE 9.2; cross-brand within the same size.
- **Find beads** (Add beads) dialog: tabs My inventory / Catalog; search; sort Code/Color/Name; bead line (fixed to pattern line, "Change"); filters colour family (Red, Orange, Yellow, Green, Teal, Blue, Purple, Pink, Brown, Neutral), shade (Light/Medium/Dark), finish (about 33 grouped Body/Lining/Surface/Effect), Hide discontinued; multi-select or double-click to add; "already in your palette" marked; "12 of 1,286 shown" for Delica 11/0.

### 1.5 Photo → pattern (wizard) — algorithm as far as observable

Entry: Details step "Start from: From a photo" (loom, peyote flat, brick), or the Image tool's **Transfer** on an existing pattern.

Wizard ("Photo → pattern", one screen, 4 numbered sections):
1. **Frame**: Reset, Rotate ±90°, Flip H/V, **Straighten** slider (0.0°), **Crop ratio drives the bead count**: Free, 1:1, 4:5, 3:2, 16:9.
2. **Mask** (paid or monthly credit): Erase / Keep brush, brush size (56 px default), Undo/Redo, Clear mask, "% removed"; masked areas become empty cells.
3. **Bead Source** ("Needs your input"): Match colors from **My inventory** (signed in) or **Catalog** (the pattern's bead line); **Limit palette** checkbox + number (default **24**).
4. **Size** ("Needs your input"): presets **Simple / Balanced / Detailed / Maximum** with bead counts (for a 300×200 px image: 1,350 / 5,247 / 11,771 / 21,400; for the default crop 1,353 / 5,265 / 11,956 / 32,000), or typed Width/Height with aspect lock (unlockable); readout Grid "50 × 27", Beads, **Finished size in cm** for the bead size.
- "Preview my pattern" (disabled until size and source chosen, hover explains) → **Pattern generated**: Grid, Beads, Colors; side by side "Your photo (cropped · masked)" vs "Beaded result (catalog)"; **Bead list** with code, colour name, count ("order what you need"); buttons **Adjust settings / Regenerate / Accept & open in designer**.

Inferred algorithm:
- **Grid size from crop**: width chosen (preset or typed), height follows the crop's aspect corrected for bead proportions; presets scale with crop; the largest preset is capped by the grid limit (200 columns).
- **Colour matching runs server-side**: the browser POSTs to `api.beadbrush.app/api/patterns/auto-fill-match` (and `palette-beads` with `{source: "catalog", colors: [...]}`).
- **Palette limit**: a cap on distinct beads (24 default); our 3-hue gradient test produced 14 colours, including 3 near-unused beads (counts 3, 2, 1) — consistent with nearest-bead per cell after a colour reduction, not a strict k-means to N.
- **No dithering**: a smooth horizontal gradient came out as clean vertical bands, no error-diffusion noise.
- Mask is a per-pixel keep/erase layer applied before matching.
- In the designer the **Image → Transfer** form has: Palette source (bead line / My inventory / Current palette), **Max colors**, **Apply to** (Fill empty cells only / Overwrite all), **Component** (star point, kaleidocycle face); generating is undoable.

### 1.6 Reference image

Image tool: upload JPG/PNG/HEIC, resized to 1024 px and converted to JPG; rail with Replace, Lock, Size to grid (Fit / Fill / Actual + scale slider), Center on grid, rotation dial, flip H/V, Move, Erase mask / Paint mask (paid), **Opacity** (60% default), Send to back/front, Reset, Remove, **Transfer** to beads. Images count chip on canvas ("1 image"). Free 1 image per pattern, Hobby 5. Saved with the pattern when signed in.

### 1.7 Word chart

- Dialog "Word Chart for <name>", **Start from** Top-left / Top-right / Bottom-left / Bottom-right, Copy.
- Format: run-length with symbols, `Row 10 (→): (2_, 2N, 1_)`; `_` empty; peyote combines `Rows 1-2 (→)`; multi-char symbols `(2AB)`; PDF variant writes "skip X spaces".
- Peyote: rectangular charts cover both starts (starter strip "Row 1, Row 2" vs "OR Rows 1-2"); brick ladder vs two-row start; kite shows herringbone pairs in parentheses; triangle connector round on its own line; brick fringe section "Strand 1: (1A, 1K, 2J, 8A)", identical strands merged ("Strands 2-10").
- Start corner is remembered and shared with Bead Mode and PDF.

### 1.8 Bead Mode (tracker) [guide/screens only]

- Full-screen follow-along; opened from the pattern card spool button or the Bead Mode tab (greyed until the pattern is saved). Views: word chart / split / diagram, last view remembered.
- Bottom bar: inner buttons step one **stitch** (multi-drop = group), outer buttons step a **row/round**; counters stitch/row; rolls over rows; **Prev/Next side** on radial shapes (Shift+←/→); badge "Side n / N · Round".
- Diagram opens zoomed on the current bead, current row highlighted; "Show symbols on current row only"; "Keep current bead centered" (respects reduced motion); finished rows show a checkmark.
- **Mark row done** toggle; tapping any bead marks/unmarks; "Mark beads as I navigate" (account preference).
- **Beading direction** indicator and **travel direction** (Up/Down, Left/Right) for peyote/brick; **Rotate** (quarter turns or half wedge), **Flip**, **Auto-turn** (peyote/brick) / **Auto-rotate** (radial); loom has no auto. View state saved per pattern; direction and auto saved per account.
- **First-open setup questions** (newer patterns): start corner (only valid corners; 2 of 4 for most peyote grids, all 4 for loom), start on the **longest row** (works outward: 12+13, 11, 14, 10...), bead first two rows together (peyote) / two-row vs ladder start (brick). Changing an answer resets progress (confirm). **Reset tracking** (piece or whole pattern).
- **Group by bead color** toggle (buttons become Prev/Next color group).
- Component picker for star/kaleidocycle; "finished" message per piece with Restart / Go to next component.
- **Bead list** per pattern or component: symbol, name, code, count (incl. fringe); **Subtract from inventory** (preview need / have / will subtract, never below zero, "Short by", skips custom and untracked, max 100 bead types, Undo toast, not remembered — use once); **Add N to shopping list**.
- Free: 1 Bead Mode credit per month (rolls over to 3).

### 1.9 3D preview [guide only; paid]

Rotate (drag/arrows), zoom, Reset view. Real finishes (metallic, matte, AB, transparent, lined). Loom/Peyote Flat/Brick with bracelet/ring/necklace project type wrapped into a loop, **Flat / Finished** switch; warped square with lifted corners; star puffed two-sided with **Pull apart** slider; kaleidocycle as an assembled ring with Turn slider and Prev/Next face, clear join beads. Needs at least one painted bead.

### 1.10 PDF export [guide/screens only]

- Free: "Download free PDF" with Diagram and/or Word chart + bead list (symbol + code, no quantities), watermarked; sign-in required.
- Hobby booklet: single setup form, **Generate** then **Download**; **live page count**; Letter or A4; **five themes** (Craft Minimal default; editorial, warm artisan, minimalist and others).
- Always: cover (title, photo or rotatable diagram, difficulty, finished size editable with "Use calculated size", "by" designer), chart, materials list (product codes when linked).
- Optional: table of contents, stitch diagrams, word charts (skip-spaces toggle, top-down copy), credits & licence page (designer, artist, links, email, licence: Personal use only / Contact for commercial / Commercial with credit; copyright footer with years), text pages (About ≤3,000 chars, Introduction ≤5,000, Instructions per part ≤3,000, Finishing ≤5,000).
- Diagrams card: Colors + letters / Colors only / Both; Hide uncolored cells; split large diagrams into lettered sections (Auto or Custom up to 10×10) with a section map; assembly map; radial patterns never split.
- Colourways card: each selected colourway gets its own bead list and diagrams.
- **PDF Templates** (settings): per pattern type text templates with variables (`{patternName}`, `{finishedSize}`, `{beadCount}`, `{difficulty}`, `{designerName}`, `{year}` ...) and default sections.
- Star points with identical designs print once ("Make 5"); kaleidocycle adds unique-triangle charts, face rosettes and assembly diagram (Net or Jellyfish).

### 1.11 Share [guide only]

Share menu: **Share image** (preview, Symbols on/off, Finishes on/off, Copy image or Download PNG), **Copy word chart**, Share to Facebook (mobile share sheet). Shared pattern pages exist ("On a shared pattern's page, press Add N to shopping list").

### 1.12 Catalog

- Public at /catalog: "10,487 beads catalogued"; 20 per page, 525 pages; brands Miyuki (Delica, Rounds), Toho (Rounds, Aiko, Treasure), Preciosa Rocailles, John Bead Cylin; sizes 2/0–15/0.
- Top bar: **Bead line** (brand + size), search (name, colour, any printed code alias: DB10 = DB-0010, TT-01-1), **Filters** (colour family, shade, finish groups Body / Lining / Surface / Effect with ~33 finishes, Hide discontinued, sort Code/Color/Name), filter tags with X.
- Card: photo or swatch, code, brand · line · size, colour, finish tags, **See similar colors**, Add to inventory (signed in; then "480 in inventory" with pencil), palette icon "add to open pattern" (disabled if line does not match).
- Bead page: manufacturer, line, size, finish, product code, **Also known as** (aliases).
- Discontinued beads show a warning triangle; setting to hide them. Community **photo contributions** (moderated, credited). "Missing beads? Let us know" link.

### 1.13 Inventory and shopping list [guide/screens only]

- Per bead: count or grams (toggle; grams estimated from published weights per brand), inline edit with Enter/Esc, ± one tube, Undo toast; **Swatch made** checkbox; bulk select (top up a tube, set amount, mark swatch, remove).
- Card / table views (table only on wide screens), search, bead line button (only owned lines), filters as catalog + **Low stock only** with **Change threshold**; "Running low" button; sort Code/Color/Name/Quantity with a "Re-sort list" button.
- **Add Beads**: pick line, size and package size once (or Manual grams), search or **paste a list of codes** (commas, spaces, newlines), unmatched codes called out; per-colour package count; **Custom beads** tab (colour + name + manufacturer required); **Import CSV** (up to 5,000 rows, columns code then quantity, alias-tolerant, unmatched rows with reasons, "Create custom beads" queue persisted, "Find in catalog").
- Inventory card "Add to Palette" while a pattern is open; See similar colors.
- **Shopping list** (free): fed from Edit Palette, Bead Mode, pattern card bag button, shared page; adds only shortfalls; re-adding updates; tick bought, ±, filter by pattern, search, **Export CSV**, **Add N bought to inventory**.
- Export of inventory (Import/Export buttons in the screenshot).

### 1.14 Import and export formats

- Import: **Beadographer** `.bead` (≤5 MB; loom, peyote 1–3 drop, brick 1–3 drop, warped square, star, triangle); **BeadTool 4** (word chart .txt + pattern .png, both required, exact export settings); **Paste text** word chart ((2A) or (2)A, (R)/(L) or arrows; not kite); Delica codes auto-linked to catalog; review "In the catalog / Not in the catalog" then Confirm. PDF import not supported.
- Export: PDF (free watermarked / paid booklet), PNG share image, word chart text, shopping list CSV, inventory export.

### 1.15 Collections, patterns list [guide only; paid]

Named collections, add/remove patterns, choose collection in the new-pattern wizard, filter in Open dialog. Patterns page cards with spool (Bead Mode) and bag (shopping list) buttons. Free plan opens only the 5 most recently updated patterns.

### 1.16 Account, plans, settings, mobile

- Sign-in: email + password or Google (Facebook for some); email confirmation; newsletter opt-in ticked by default; email topic preferences; **Refer a Friend**.
- Settings: display name, email, password, Designer defaults (type, line, size, starting palette, remember mirror axes, touch mode), Catalog (hide discontinued), Bead Mode prefs, Designer Credits (artist, licence, copyright), PDF Templates, Linked accounts.
- **Dark mode** toggle in the menu.
- Plans: Free vs **Hobby** USD 5/month or 45/year, 7-day trial without card. Limits: open last 5 patterns, collections paid, reference photos 1 vs 5, symmetry mirror-only vs all, saved gradients 3 vs unlimited, palettes / masking / Bead Mode 1 pattern per month each (credits roll over up to 3), PDF watermarked vs full booklet, 3D paid, paste-repeat paid.
- **Mobile (390 px probe)**: top bar with menu, feedback, share, settings, undo/redo; Drag/Hold to paint chip; tools as a horizontal scrolling toolbar; "Display options" sheet (rulers, finishes, rotate); colour button at the right ("DB1261 (Brown) selected. Change color"); app tabs at the bottom; palette in a bottom sheet; on-canvas resize tiles.
- Help: in-app User Guide overlay and Keyboard shortcuts dialog (could not open the shortcuts dialog in the probe; known keys from the guide: P, G, E, D, I, T, A, 1–5, [ ], Shift+H/V, Ctrl/Cmd+A/D/X/C/V, Ctrl+Alt+V, arrows, Esc, Shift+←/→ in Bead Mode).

---

## 2. Gap table: BeadBrush feature vs Cimelia Studio

Studio refs: code under `studio/app/`, plans under `docs/plans/`. "2a §" = `docs/plans/archive/bead-designer-phase-2a.md`, "2b §" = `docs/plans/bead-designer-phase-2b.md`, "P1 §" = `docs/plans/bead-designer-phase-1-catalog.md`, "Roadmap" = `~/.claude/plans/maj-c-...md`. Size: S ≤ 2 days, M ≈ 1 week, L > 1 week.

| # | Feature | Studio status | Evidence | Size | Depends on |
|---|---|---|---|---|---|
| 1 | Loom pattern type | built | `lib/domain.ts:43` DESIGN_STITCHES | – | – |
| 2 | Stringing type (BB has none) | built (Studio extra) | `lib/domain.ts:43` | – | – |
| 3 | Peyote flat (1-drop) | missing (Roadmap Phase 3) | `lib/domain.ts:40-43` peyote not in DESIGN_STITCHES | L | stitch geometry module, renderer offsets |
| 4 | Brick stitch | missing (Phase 3) | same | M | #3 module |
| 5 | 2-/3-drop peyote and brick | missing | – | M | #3, #4 |
| 6 | Brick fringe | missing | – | M | #4 |
| 7 | Radial shapes: warped square, triangle (+connector), kite, star (5–7 pts, faces), kaleidocycle | missing, out of scope v1 | Roadmap "Out of scope for v1" | L each (XL together) | new radial geometry, renderer, tracker |
| 8 | Project type (bracelet/ring/necklace...) | partly: wrist sizing for bracelets only | `lib/beading/sizing.ts:97` planSize; 2a §3.6 | S | – |
| 9 | Bead line rules (no mixing cylinder/round, sizes; round vs cylinder drawing) | partly: bead key per design, shape drawn | `lib/beading/sizing.ts:7-44`, `server/db/schema.ts:192` beadShape | S | – |
| 10 | Paint / erase / fill / eyedropper | built | `lib/beading/pattern.ts:236,279` | – | – |
| 11 | Line / rectangle / ellipse | built (no Fill/Outline toggle) | `pattern.ts` applyTool; 2b §2 | S (outline) | – |
| 12 | Gradient 2 colours, row-based | built (Bayer dithering) | `pattern.ts:186-200` | – | – |
| 13 | Gradient multi-stop (≤8), 5 types, bead-line fill, max colours between stops, saved gradients | missing | – | M | #12, catalog nearest colour (`lib/beading/color.ts:121`) |
| 14 | Mirror H/V live | built | `pattern.ts:69` mirrored(); 2b §2 | – | – |
| 15 | "Mirror existing work" | missing | – | S | #14 |
| 16 | Repeat | partly: repeat rows block | `pattern.ts:219` repeat() | S–M (2D tiles, flip) | – |
| 17 | Radial symmetry | missing (out of scope) | 2a index §2 | M | #7 |
| 18 | Mask (lock cells) | built (BB has no cell lock; BB "mask" = photo mask) | `lib/designer/editor-state.ts:35` | – | – |
| 19 | Select rows + copy/paste | built (rows only, editor-local clipboard) | `editor-state.ts:71-108`, `components/designer/selection-bar.tsx` | – | – |
| 20 | Select by bead/colour/area/lasso, add/subtract/invert, move, cut, flip H/V, paste in place, cross-pattern paste, paste-repeat | missing | 2b §2 "Out of scope": system clipboard | M | #19 |
| 21 | Stamps (saved motifs) | missing | – | M | #20, new table |
| 22 | Resize (edges) | built | `components/designer/resize-dialog.tsx` | – | – |
| 23 | Resize "Insert rows/cols at a spot" | missing | – | S | #22 |
| 24 | Undo/redo + shortcuts | built | 2b §3.15.6 | – | – |
| 25 | History panel (named steps) | missing | – | S | #24 |
| 26 | Lock pattern | missing | – | S | – |
| 27 | Colour / symbol view, symbol editing | built | `design-editor.tsx:99,343,441`, `symbol-picker.tsx` | – | – |
| 28 | Symbol schemes (AA–ZZ, case, punctuation) | partly: auto symbols, ≤62 colours | 2b §9 dec. 4 | S | – |
| 29 | Rotate view (90° / any angle) | missing | – | S–M | – |
| 30 | Rulers in cm/in | missing (stats show finished size) | `lib/beading/stats.ts:44` | S | – |
| 31 | Finish rendering (metallic/matte/AB) | missing | – | M | finish field on bead (P1 §3.1) |
| 32 | Zoom/pan/pinch | built | 2b §3.15.5 | – | – |
| 33 | Touch "hold to paint" mode | missing | – | S | – |
| 34 | Palette from catalog + custom colour, stock shortfall per colour | built | `components/designer/palette-panel.tsx`, `stats-panel.tsx`; 2a §3.5–3.6 | – | – |
| 35 | Palette from inventory items without catalog bead | missing by decision | 2a index §9 dec. 1 | – | – |
| 36 | Edit Palette: sort, bulk select, remove unused, reorder, Replace (swap everywhere) | partly: remove, symbol edit | `palette-panel.tsx` | S–M | – |
| 37 | Similar colours (ΔE ranked) | missing (math exists: CIEDE2000, nearestColor) | `lib/beading/color.ts:65,121` | S–M | catalog colorHex (`server/db/schema.ts:86`) |
| 38 | Match custom colours to real beads | missing | same | S | #37 |
| 39 | Colourways (≤10 palettes) + palette creator (harmony schemes) | missing | – | M (colourways) + M (creator) | palette model change |
| 40 | Photo → pattern wizard (frame, crop ratio, mask, source, palette limit, size presets, preview, regenerate) | missing (Roadmap Phase 3) | Roadmap Phase 3 | L | #37 nearest colour, colour reduction, client canvas |
| 41 | Reference image layer (opacity, transform, trace, transfer) | missing | – | M | R2 images (`server/images.ts`) |
| 42 | Word chart (start corner, copy, run-length) | missing (Roadmap Phase 5) | Roadmap Phase 5 | S for loom; M with peyote/brick rules | #3/#4 reading order |
| 43 | Bead Mode / tracker (stitch & row stepping, direction, auto-turn, rotate/flip, setup questions, mark row done, colour groups, progress saved) | missing (Roadmap Phase 4) | Roadmap Phase 4; `trackerState` not in schema | L | reading order per stitch (#3/#4), word chart (#42) |
| 44 | Subtract from inventory after finishing | missing (Roadmap Phase 6) | Roadmap Phase 6; `stockDeductedAt` deferred (2a index §9 dec. 5) | M | stock movements exist (`itemService.adjustStock`) |
| 45 | Shopping list (from shortfalls, tick bought, add to inventory, CSV) | partly: low-stock page with restock cost | `routes/low-stock.tsx`, `server/inventory/restock.ts` | M | #44 materials calc |
| 46 | 3D preview | missing, not planned | – | L | three.js or similar (new dependency) |
| 47 | PDF booklet (themes, cover, materials, word chart, credits, page count, A4/Letter) | missing (Roadmap Phase 5: print CSS + window.print, one theme) | Roadmap Phase 5 | M (print CSS) / L (themes, templates, splitting) | #42 |
| 48 | Share image (PNG, symbols/finishes) | missing | – | S | canvas renderer |
| 49 | Public shared pattern page | missing, out of scope | 2a index §2 "sharing" | M | auth/public routes, security review |
| 50 | Import Beadographer / BeadTool 4 / paste word chart | missing | – | M (paste text) / M each (file formats) | #3/#4 for peyote/brick |
| 51 | Design JSON export/import | missing (Roadmap Phase 5) | Roadmap Phase 5 | S | – |
| 52 | Catalog: search, filters (brand, size, finish, colour family, in stock), detail, add to stock | built | `routes/catalog.tsx`, `routes/catalog-bead.tsx`; P1 §2 | – | – |
| 53 | Catalog content: 10k preloaded beads, aliases, discontinued flag | partly: user-scoped catalog from shop imports + manual | P1 §2 "Out of scope: bulk seed" | L (data) | licensing of bead data |
| 54 | Catalog shade filter (light/med/dark), finish groups | partly: finish, colour family | P1 §3.8 | S | – |
| 55 | Inventory count or grams | built (unit g or pcs, beadsPerGram) | `server/db/schema.ts:92`; P1 §3.1 | – | – |
| 56 | Low stock + threshold | built (minQuantity, low-stock page) | `routes/low-stock.tsx` | – | – |
| 57 | Paste a list of codes / CSV import into inventory | missing (Roadmap "small follow-up") | Roadmap Phase 5 last line | S–M | code aliases |
| 58 | Swatch made flag, bulk inventory actions | missing | – | S | – |
| 59 | Collections | built (free text field + filter) | `server/db/schema.ts:205-210`; 2b §2 | – | – |
| 60 | Dark mode | built | `components/preferences.tsx:12-56` | – | – |
| 61 | Mobile layout (bottom bar, palette sheet, pinch) | built | 2a §2 | – | – |
| 62 | Plans, credits, trial, referral | not applicable (single-user tool) | Roadmap "paid tiers" out of scope | – | – |
| 63 | MCP access to designs | missing (Roadmap Phase 6) | Roadmap Phase 6 | S | – |
| 64 | Thread length, wrist sizing, stock deduction guard (Studio extras BB lacks) | built (thread, sizing) / planned (deduction) | `lib/beading/thread.ts`, `sizing.ts` | – | – |

**Headline (BeadBrush features only, rows 2, 18, 62, 64 excluded as Studio extras or N/A): 60 features → 17 built, 8 partly, 35 missing.**
Built: core loom designer, drawing tools, mirror, resize, symbols, zoom, palette from catalog with stock check, catalog, inventory basics, low stock, collections, dark mode, mobile.
Biggest missing blocks: peyote/brick geometry, word chart, Bead Mode, photo → pattern, PDF, palette depth (similar/replace/colourways), shopping list and stock deduction.

---

## 3. Suggested phase order

The roadmap's order (3 peyote/brick + photo → 4 tracker → 5 export → 6 stock link) stays mostly right, with one change: the **reading order** of each stitch is the shared core of the word chart, Bead Mode and the PDF, so build it once, first, together with the word chart.

**Recommendation:**
1. **Phase 3a: stitch geometry + word chart.** `app/lib/beading/stitches/{loom,peyote,brick}.ts` (cell offsets, 1-drop first, reading order, valid start corners, two-row starts), peyote and brick in the editor, word chart dialog (start corner, copy). Smallest step that unlocks three later features, and peyote is the stitch Cimelia most likely needs after loom. Multi-drop and fringe as 3a follow-ups. (L)
2. **Phase 4: Bead Mode + "subtract from inventory".** Tracker on top of 3a's reading order; move the roadmap's Phase 6 deduction into the tracker's bead list, as BeadBrush does, and add the shopping list from shortfalls on top of the existing restock code. (L)
3. **Phase 5: print/PDF via print CSS** (cover, chart, legend with codes and counts, word chart, A4/Letter, one Cimelia theme) + share PNG + design JSON export/import. (M)
4. **Phase 3b: photo → pattern + reference image**, client-side (canvas, crop ratio, size presets with cm readout, palette limit, nearest bead by CIEDE2000 from catalog or stock, optional dithering toggle, brush mask). Runs in the browser, so no Workers CPU or Node API concern. (L)
5. **Phase 6: palette depth**: similar colours, replace/swap, match custom to real beads, sort/remove unused, then colourways; inventory paste-codes/CSV import. (M)
6. **Later or never**: advanced select (lasso/area/flip/move), stamps, multi-stop gradients, rotate view, finish rendering, Beadographer/BeadTool import, radial shapes, 3D preview, public sharing.

---

## 4. Open questions for the user

1. **Paid-tier limits**: copy none of them? Studio is a personal tool, so the recommended default is no limits, no credits, no watermark.
2. **Which pattern types matter for Cimelia?** Loom and stringing exist. Is peyote flat enough for the next phase, or are brick, 2-/3-drop, brick fringe (earrings) or any radial shape (warped square, star, kaleidocycle) needed? Radial shapes are the most expensive items in the table.
3. **Bead Mode on which device?** Tablet next to the beading mat (as BeadBrush targets), phone, or desktop? This sets the layout and whether keyboard stepping matters.
4. **Stock deduction**: per finished piece from the tracker (BeadBrush) or the roadmap's "Start work" dialog with a double-deduction guard? Recommended: tracker bead list plus the guard.
5. **Photo → pattern**: match against stock only, the catalog, or both? Is dithering wanted (BeadBrush does not dither)?
6. **PDF**: personal print only (one theme, browser print) or patterns to sell (licence page, copyright, themes, cover photo)? The second is a much larger job.
7. **Catalog data**: keep the user-scoped catalog fed from shop imports, or invest in a bulk seed (BeadBrush ships 10,487 beads with aliases and a discontinued flag)? Data source and licence are open.
8. **Colourways**: needed for Cimelia's product line (the same design in several colour sets for the shop)? If yes, it moves up, because it changes the palette model.
9. **Sharing and 3D**: confirm both stay out of scope.
10. **Polish name for "brick stitch"** (open since P1 §9.2) before Phase 3a starts.

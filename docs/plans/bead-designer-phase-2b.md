# Bead designer, Phase 2b: the full tool set

Part of the Phase 2 plan. Start at the index, `bead-designer-phase-2-designer.md`: status, changelog, goal and the table of parts. Section numbers are those of the whole plan, so citations such as §3.15, B13 or R22 still resolve: the index table says which file holds each section. Here: §3.1–§3.14, A1–A38 and the 2a smoke rows are in `archive/bead-designer-phase-2a.md`; the R and S claims are in `bead-designer-phase-2-probes.md`; the run log is `studio/e2e/designer-2b.smoke.md`.

All paths are relative to `studio/` unless they start with `docs/`.

## 2. Scope (2b)

Out of scope for the whole of Phase 2: see the index.

**In scope (2b)** (design in §3.15)
- Tools: fill, eyedropper, line, rectangle, ellipse, gradient between two palette colours, mirror H and V (as live symmetry while painting), repeat (tile a block), mask (lock cells so no tool changes them), select a block of rows, copy and paste it.
- Resize the grid (add or remove rows and columns at a chosen edge).
- Colour view and symbol view; edit a colour's symbol.
- Pinch zoom and two-finger pan on touch; a pan ("hand") tool.
- Keyboard cell cursor on the canvas: arrow keys move a highlighted cell, Space paints it with the active tool, and a polite live region reads out the row, column and colour.
- Keyboard shortcuts: B pencil, E eraser, G fill, I eyedropper, L line, R rectangle, O ellipse, M mask, V select, `[`/`]` previous/next colour, `+`/`-` zoom, ⌘Z / Ctrl+Z undo, ⇧⌘Z / Ctrl+Y redo, and a "Keyboard shortcuts" help dialog. **Rev 4 adds** (§8 Q3): H hand, ⌘C / ⌘V for the editor's own clipboard, Esc to clear the selection, `?` for the help dialog. Full table in §3.15.6.
- Collection filter on `/designs`.
- **Follow-ups left by 2a** (F1–F6, folded into the 2b steps in §4): the compact mask encoding (F1), the Palette button's touch size (F2), the add-beads dialog's width at 375 px (F3), the bead check in `duplicate` (F4), SET ME blocks in the probe scripts (F5), and smoke rows 14a, 21a and 29 (F6).

**Out of scope (2b)**
- Pinch on a desktop trackpad (Ctrl + wheel). It keeps zooming the whole page, as today.
- The system clipboard. Copy and paste use the editor's own clipboard, which is lost when the editor closes. So there is no paste between designs, and no clipboard permission prompt.
- Drawing line, rectangle, ellipse or gradient with the keyboard. From the keyboard, Space paints one cell with any tool.
- Mirror for fill, gradient, paste and repeat (mirror applies to pencil, eraser, line, rectangle and ellipse).

## 3. Design

§3.1–§3.14 (2a) are in the 2a archive.

### 3.15 Phase 2b design (rev 4)

Checked against the 2a code at commit d386da3. Every name below is the real one in `studio/`. Limits stay as decided: 150 columns, 1 000 rows, 30 000 beads, 62 colours.

#### 3.15.1 Mask encoding (F1): 6 cells per character

**Decision: a compact encoding, not a bigger cap.**

| | 6 cells per character (chosen) | Raise the cap to about 96 KB |
|---|---|---|
| Worst-case save body (30 000 cells, all locked, 62 custom colours, 80-letter Polish labels) | 48 621 bytes (computed 2026-12-03 with the F1 worst case) | 73 621 bytes |
| Fits the Worker's 64 KB cap (`DEFAULT_BODY_LIMIT`) | yes, no change | no: `body-limit.ts` would need a cap per route, plus new tests |
| Fits the `pagehide` keepalive save (browser limit 64 KiB, R9) | yes | the largest designs could no longer be saved on tab close |
| D1 statement if bound values count in production (R4, A28 (a), still `unverified`) | about 65 KB of bound values: grid 30 KB, mask 5 KB, palette JSON bound twice (2 × 13.5 KB), preview | about 90 KB: too close to the 100 KB limit |

Run-length encoding was rejected: for a checkerboard of locked cells it is longer than one character per cell.

**Format**
- Cell `i` is bit `i % 6` (bit 0 is the lowest) of character number `floor(i / 6)`.
- Characters are the base64url alphabet (RFC 4648 §5): `A–Z` = 0–25, `a–z` = 26–51, `0–9` = 52–61, `-` = 62, `_` = 63. No padding.
- Length = `ceil(cells / 6)`: 5 000 characters for 30 000 cells.
- Bits after the last cell must be 0, so each mask has exactly one encoding.
- JSON needs no escaping for these characters, so bytes = characters.

**Interface (`grid.ts`)**
- `encodeMask(mask)`: null when no cell is locked (as in 2a).
- `decodeMask(text, cells)`: null for null, all zero, the wrong length, a character outside the alphabet, or a bit set after the last cell.
- New `isMaskText(text, cells): boolean`: true for any well-formed mask, all-zero included. The save schema uses it.

**Storage.** `design.mask` stores the same string. The service stores `encodeMask(decodeMask(input.mask, cells))`, so a mask with nothing locked is stored as null. No migration: 2a refused every non-null mask (`designs.ts:246`), and nothing is deployed.

#### 3.15.2 Painting (`app/lib/beading/pattern.ts`, `grid.ts`, `canvas-view.ts`)

```ts
export type ToolOp =
  | { tool: "pencil"; cells: number[]; color: number }
  | { tool: "eraser"; cells: number[] }
  | { tool: "fill"; at: number; color: number }                  // color may be EMPTY
  | { tool: "line" | "rect" | "ellipse"; from: number; to: number; color: number; filled?: boolean }
  | { tool: "gradient"; from: number; to: number; colors: [number, number] }
  | { tool: "paste"; at: number; block: Grid }                   // at = the block's top-left cell
  | { tool: "repeat"; block: { top: number; bottom: number }; times: number };
export type PaintOptions = { mask?: Uint8Array | null; symmetry?: { h: boolean; v: boolean } };
export function eyedropper(grid: Grid, at: number): number;     // palette index or EMPTY
```

Rules:
- **Every op** returns a patch with each cell once, leaves out cells already at the new value, never changes a locked cell, and never mutates its input.
- **Fill:** changes the cells that touch the clicked cell through up, down, left or right steps and have the same value (empty counts as a value). Locked cells are walls: not changed, and the fill does not pass them. Uses a queue in an `Int32Array`, not recursion (30 000 cells would overflow the stack). With `cols = 1` (stringing) the neighbours are the beads before and after.
- **Line, rect, ellipse:** cells on the grid, both ends included. Rect and ellipse use the two cells as opposite corners. `filled` fills the inside. With `cols = 1` they paint the beads between the two.
- **Gradient:** covers every row from the `from` row to the `to` row, full width. The share of the second colour grows from 0 in the first row to 1 in the last; with dithering it may dip from one row to the next on short gradients. Which cells get it is decided by a fixed 4 × 4 Bayer dither pattern. Same input, same cells, so **the `seed` of rev 3 is dropped** and the reducer stays pure. The first row is all colour A, the last all colour B.
- **Paste:** writes the block with its top-left corner at `at`. Parts past the right or bottom edge are cut off. Empty cells in the block are pasted as empty.
- **Repeat:** copies rows `top`–`bottom` below themselves `times` times. A copy that would pass the last row is cut off there.
- **Mirror** (named by the direction the copy moves, so the names hold for both stitches):
  - `h`: left ↔ right, column `c` ↔ `cols − 1 − c`.
  - `v`: top ↔ bottom, row `r` ↔ `rows − 1 − r`.
  - Both on: 4 copies. On an odd width the middle column maps to itself.
  - Applies to pencil, eraser, line, rect and ellipse. Not to fill, gradient, paste or repeat.
  - Stringing (`cols = 1`): `h` adds nothing; `v` maps bead `i` ↔ `n − 1 − i` (same rule as rev 3).

`grid.ts` adds:

```ts
/** Rows or columns to add (positive) or remove (negative) at each edge. */
export type Edges = { top: number; bottom: number; left: number; right: number };
/** New cells are empty. Throws RangeError when the result is outside the limits. */
export function resizeGrid(grid: Grid, edges: Edges): Grid;
/** The same move for the mask; new cells are unlocked. */
export function resizeMask(mask: Uint8Array | null, cols: number, rows: number, edges: Edges): Uint8Array | null;
export function isMaskText(text: string, cells: number): boolean;   // §3.15.1
```

`canvas-view.ts` adds `cursorStep(layout, cell, dir)`:
- Loom: one cell in that direction. At an edge it stays put (the last column never wraps to the next row).
- Stringing: left and right go to the bead before and after, across line breaks. Up and down go to the bead drawn above or below (`± wrap`), and stay put past the first or last bead.

#### 3.15.3 Editor state (`app/lib/designer/editor-state.ts`)

As built in 2a: `EditorTool = "pencil" | "eraser"`, `HistoryEntry = cells | doc`, `DocSnapshot = { grid, palette }`, `NewPaletteView`, `HISTORY_LIMIT = 100`, `ZOOM_STEPS`, `INITIAL_ZOOM`. 2b changes:

```ts
export type EditorTool =
  "pencil" | "eraser" | "fill" | "eyedropper" | "line" | "rect" | "ellipse" | "gradient" | "select" | "hand" | "mask";
type DocSnapshot = { grid: Grid; mask: Uint8Array | null; palette: PaletteView[] };   // + mask
export type HistoryEntry =
  | { kind: "cells"; patch: Patch }
  | { kind: "mask"; index: Int32Array; before: Uint8Array; after: Uint8Array }       // new
  | { kind: "doc"; before: DocSnapshot; after: DocSnapshot };                       // palette, symbol, resize

// EditorState adds:
//   symmetry: { h: boolean; v: boolean };        view setting: no version change, not saved
//   shapeFilled: boolean;                        view setting
//   color2: number;                              the gradient's second colour, -1 when not set
//   selection: { top: number; bottom: number } | null;   rows, both included; not saved
//   clipboard: Grid | null;                      full-width rows; the editor's own, never the system clipboard
//   stroke: adds `base: Grid` and `from: number` for shape previews

// EditorAction adds:
//   | { type: "strokeCancel" }                                  a second finger landed during a stroke
//   | { type: "setSymmetry"; h?: boolean; v?: boolean }
//   | { type: "setShapeFilled"; filled: boolean }
//   | { type: "setColor2"; index: number }
//   | { type: "select"; rows: { top: number; bottom: number } | null }
//   | { type: "copy" } | { type: "paste"; atRow: number } | { type: "repeat"; times: number }
//   | { type: "resize"; edges: Edges }
//   | { type: "setSymbol"; index: number; symbol: string }
```

Rules:
- **How each tool uses a stroke:**
  - Pencil, eraser, mask: as in 2a, each move adds cells.
  - Line, rect, ellipse, gradient: the stroke keeps `base` (the grid at the start). Each move takes back the last preview and applies the new one, so only the difference is repainted. The end leaves one undo entry.
  - Fill and eyedropper act on `strokeStart`; move and end do nothing.
  - Select: start and move set `selection` to the rows between the start row and the current row.
  - Hand: the reducer never sees it; the canvas scrolls itself.
- **Eyedropper** sets `color` to the cell's colour and switches back to the last painting tool (pencil if none). An empty cell changes nothing.
- **Mask tool:** a stroke that starts on a free cell locks every cell it crosses; one that starts on a locked cell frees them. One `mask` undo entry per stroke. `version` goes up, because the mask is saved.
- **`strokeCancel`** puts back every cell the running stroke changed, adds no undo entry, and raises `version` (versions never go down).
- **Clipboard:** `copy` stores the selected rows. Any `doc` change (adding or removing a colour, a symbol edit, a resize), and undo or redo of one, clears the clipboard. Reason: it stores palette numbers, and a stale number would paint the wrong colour or be refused by the server (`decodeGrid`).
- **`paste`** puts the clipboard at `atRow` (op `paste`, `at = atRow × cols`). **`repeat`** needs a selection. Each is one undo step and skips locked cells.
- **`resize`** is one `doc` undo entry (grid, mask and palette before and after). It does nothing when the result is outside the limits, or when `left`/`right` is not 0 on stringing. It clears the selection and the clipboard.
- **`setSymbol`** does nothing for a symbol not in `SYMBOLS` or already used by another colour. One `doc` undo entry.
- **`removeColor`** also adjusts `color2`, like `color`.
- **Size comes from the state from now on:** after a resize, `state.doc.grid.cols` and `.rows` are the truth, not the loader's `design.cols`/`design.rows` (see the list in §3.15.7).

#### 3.15.4 Service, schema and routes

**`designSaveSchema`** (`app/lib/schemas.ts:243`): `mask` becomes `z.string().max(5000).regex(/^[A-Za-z0-9_-]*$/).nullable()`, and `superRefine` checks `isMaskText(mask, cols × rows)`. Who sets each field is unchanged (§3.11): every field is the user's, and server-owned fields stay out. No new input schema: a resize is a reducer action, and the next autosave carries the new `cols`, `rows`, `grid` and `mask`.

**`designService.save`** (`designs.ts:240`):
- Remove the two 2a refusals (lines 245–246).
- New check: a stringing design keeps `cols = 1`, else `invalid` (field `cols`). Stitch, bead size and bead shape never change on save.
- **Bug to fix:** line 262 passes `current` to `beadworkLength`, and `current` holds the old `cols`/`rows`. After a resize, the stored length (and so the card's finished length, A35) would be wrong. Pass `{ ...current, cols: v.cols, rows: v.rows }`.
- Store the mask as `encodeMask(decodeMask(v.mask, v.cols * v.rows))`.
- The revision check and the bead check stay in the one `UPDATE`.

**`designService.duplicate`** (F4, `designs.ts:335`). **Decision: check the beads in the same statement as the insert.** It is not safe without the check. The race:
1. `duplicate` reads the source; its palette has bead X.
2. A save on the source removes X.
3. Deleting X now succeeds, because no design uses it.
4. `duplicate` inserts its copy, which names X.

The copy then names a deleted bead and cannot be saved until the user removes that colour. The fix is one statement that reads the source and writes the copy:

```sql
INSERT INTO design (id, user_id, name, stitch, ..., grid, mask, palette, preview, ...)
SELECT :newId, src.user_id, :name, src.stitch, ..., src.grid, src.mask, src.palette, src.preview, ...
FROM design src
WHERE src.id = :id AND src.user_id = :uid
  AND NOT EXISTS (
    SELECT 1 FROM json_each(src.palette) p
    WHERE json_extract(p.value, '$.kind') = 'bead'
      AND NOT EXISTS (SELECT 1 FROM bead b WHERE b.user_id = :uid AND b.id = json_extract(p.value, '$.beadId'))
  )
RETURNING *
```

- Write it with Drizzle `db.insert(design).select(...)` if probe R20 shows that works on D1. Otherwise use `sql`, with the same probe.
- No row back: source missing → `not_found`; otherwise `invalid` (field `palette`).
- The signature `duplicate(id, name)` does not change. `assertRoom` stays a soft cap.

**`/designs` loader** (`routes/designs.tsx`): also returns `collections: await designs.collections()` and the current `collection`. `list` already filters by `collection` (`designs.ts:132`), and `collections()` already exists (`designs.ts:164`). The match is exact and case-sensitive (R21): "Lato" and "lato" are two collections. The filter menu lists the collections that exist, so the user picks rather than types.

**MCP:** no change (design tools are Phase 6).

#### 3.15.5 Canvas (`app/components/designer/grid-canvas.tsx`)

New props:

```ts
mask: Uint8Array | null;                     // locked cells are drawn hatched
symbols: string[] | null;                    // symbol view: one symbol per palette index; null = colour view
selection: { top: number; bottom: number } | null;
cursor: number | null;                       // keyboard cell cursor; the frame scrolls to keep it in view
mode: "paint" | "pan";                       // "pan" = hand tool: a drag scrolls the frame and paints nothing
onZoomGesture: (pxPerMm: number, anchor: { x: number; y: number }) => void;  // pinch; anchor in frame CSS px
onCursor: (cell: number, action: "move" | "paint") => void;   // rev 5: arrows and Space, handled by the canvas (§3.15.6)
// StrokePhase gains "cancel": onStroke("cancel", -1) when a second finger lands during a stroke
```

Drawing rules (these keep the A29 budget):
- **Everything drawn per cell goes into the bead sprites, not the overlay.** The sprite key becomes colour + locked + view + size. So a scroll strip and a changed-cell repaint stay one `drawImage` per cell.
- The "what was last painted" copy stores `cell + (locked ? 64 : 0)`. That is at most 125, so it still fits in an `Int8Array`. A new `mask` array starts a changed-cell pass, like a new `cells` array.
- **Symbols** are drawn into the sprite with `fillText`, centred, black or white by the colour's lightness (the same rule as `palette-swatch.tsx`), in a system font stack (no web font, so nothing to wait for). Only when a bead is at least 10 CSS px tall; smaller beads show colour only.
- **The overlay canvas** (guides today) adds the selection outline and the cursor ring. It draws nothing per cell. It is redrawn on scroll, as now, and when the selection or the cursor changes.
- The full-redraw key (`paint.drawn`) adds the joined `symbols`, so switching views rebuilds the sprites once.
- **Pinch (rev 5):** touch pointers are tracked on the scrolling frame, not only on the drawing. So a second finger that lands in the frame's margin, outside the beads, also cancels the stroke and starts a pinch. When a second pointer goes down during a stroke, send `onStroke("cancel")`. Then the distance between the two fingers sets the zoom (`onZoomGesture`, at most once per animation frame), and moving the midpoint pans the frame. `keepViewOnZoom` keeps the pinch midpoint under the fingers instead of the middle of the view. Painting starts again only after every finger is up.
- **Hand tool:** a drag changes `scrollLeft`/`scrollTop` by the pointer's movement.
- **Safari:** call `preventDefault` on `gesturestart`/`gesturechange` on the frame only if R12 shows it is needed.

**If a speed budget is missed** (decided: try 2 fixes, then the chief asks the user):

| Budget | Fix 1 | Fix 2 |
|---|---|---|
| A29 with the 2b overlays | keep the stroke out of React state until `pointerup` (rev 3's next step) | stop the deferred stats during a stroke; compute them on `strokeEnd` |
| B17 shape preview | draw the preview on the overlay canvas, and send it to the reducer only on `pointerup` | at most one preview update per animation frame |
| B18 one-shot tools | when more than about 2 000 cells changed, skip the per-cell repaint and redraw the visible cells once | scan-line flood fill instead of a cell queue |
| B19 pinch | during the gesture, scale the visible canvas with a CSS transform; redraw once at the end | during the gesture, draw plain blocks instead of building new sprites |

#### 3.15.6 Keyboard

Keys are handled in two places (rev 5):
- **The canvas frame handles arrows and Space itself** and reports them through the `onCursor(cell, "move" | "paint")` prop. Only the canvas knows which cell is the top-left visible one, so it owns the cursor's first position and each step (`cursorStep`). When it acts on a key it calls `preventDefault`.
- **The editor has one `keydown` listener on `window`** for every other shortcut, added when the editor mounts and removed when it unmounts. The editor is keyed by design id, so Back or Forward to another design gets a fresh listener. The listener skips any event with `e.defaultPrevented` set, so a key the canvas already used never acts twice.

The window listener also does nothing when:
- focus is in an `input`, `textarea`, `select` or `[contenteditable]`;
- focus is inside an open dialog, sheet, menu or list (`[role=dialog]`, `[role=menu]`, `[role=listbox]`);
- `e.altKey` is set (on Windows, AltGr for Polish letters sends Ctrl + Alt; R22);
- `e.isComposing` is set.

Keys are matched by `e.key`, lower-cased, so a Polish QWERTZ keyboard uses the key labelled Z. Plain letter keys never act while ⌘ or Ctrl is held, so ⌘B still toggles the sidebar (`ui/sidebar.tsx:106`) and ⌘R still reloads.

| Key | Action | Where |
|---|---|---|
| B, E, G, I, L, R, O, M, V, H | pencil, eraser, fill, eyedropper, line, rectangle, ellipse, mask, select, hand | anywhere in the editor |
| `[` / `]` | previous / next colour | anywhere |
| `+` (or `=`) / `-` | zoom in / out | anywhere (`+` is `=` without Shift on a US keyboard, R22) |
| ⌘Z / Ctrl+Z | undo | anywhere |
| ⇧⌘Z / Ctrl+Shift+Z / Ctrl+Y | redo | anywhere |
| ⌘C / Ctrl+C | copy the selected rows to the editor's clipboard | only with a selection; otherwise the browser's own copy |
| ⌘V / Ctrl+V | paste at the cursor's row, else at the selection's top row | only with something copied |
| Esc | clear the selection | anywhere |
| `?` | open "Keyboard shortcuts" | anywhere |
| Arrow keys, also with Shift | move the cell cursor (canvas, `preventDefault`, so the frame does not scroll). The first press puts it on the top-left visible cell; the frame may move up to 24 px to show it whole | canvas frame focused |
| Space | paint the cursor cell with the active tool: one undo step. Shape tools paint one cell; select selects that row; hand does nothing. `preventDefault` only when it acts, so a Space that does nothing still scrolls as usual | canvas frame focused |
| Page Up/Down, Home, End | native scrolling | canvas frame focused |

**Live region:** an `aria-live="polite"` element outside the canvas reads "Row 3, column 7: Black" (stringing: "Bead 12: Black") after each cursor move or paint. The frame becomes `role="application"` if probe R23 confirms screen readers then pass arrows and Space to it; otherwise it stays `role="region"`, and the help dialog tells screen-reader users to switch to focus mode.

The help dialog lists the table in both languages and writes the modifier as "Ctrl / ⌘", so no platform detection is needed.

#### 3.15.7 UI (designer specifies)

- **Tool rail (lg and up):** every tool in groups; mirror H/V toggles; a "filled" toggle for rectangle and ellipse; a second-colour swatch for the gradient.
- **Bottom bar (below lg):** pencil, eraser, fill and hand shown; the other tools in a "More tools" menu; then Palette and Materials. **F2:** drop `min-w-0` from the Palette button (`design-editor.tsx:399`); it overrides the shared `tap-target` rule (`app/app.css:160`). Every control needs a hit area of at least 44 × 44 CSS px on a touch screen, measured where a finger lands. If a shared `ui/` component causes a size problem, fix it once there.
- **Top bar:** colour/symbol view toggle; shortcuts help (lg and up; in the menu below lg); "Resize grid" in the menu.
- **Palette panel:** a symbol picker per colour, offering only symbols from `SYMBOLS`. A used symbol is shown disabled with the name of the colour that has it.
- **Resize dialog:** edge (top, bottom, left, right; stringing: start or end), add or remove, count, and a live "cols × rows" with the limit message.
- **Selection bar** (when rows are selected): Copy, Paste, Repeat (times), Clear.
- **`/designs`:** a collection menu ("All collections" plus the user's collections) that writes `?collection=` to the URL. Anything that reacts to the URL reads the whole location (`location.key` or the search string), not only `pathname`.
- **F3:** find why the add-beads dialog's list is 8 px wider than a 375 px screen (`add-color-dialogs.tsx:64`, `:122`). If the cause is in `ui/dialog.tsx`, fix it there once and check every dialog at 375 px: add bead, custom colour, settings, resize, shortcuts, delete, leave.
- **The grid size is shown in 6 places.** After a resize, all of them must show the new size without a reload:
  1. the layout memo (`design-editor.tsx:118–121`);
  2. the stats input (`:125–138`);
  3. the Materials panel's `cols`/`rows` props (`:260`);
  4. the canvas label (`:215–218`);
  5. the top-bar subtitle (`:291`);
  6. the `/designs` card (server columns, updated by `save`).

  Items 1–5 read `state.doc.grid` (the deferred copy for stats); today they read the loader's `design.cols`/`design.rows`.

#### 3.15.8 i18n keys (2b, prefix `designs.`)

- `editor.tools`: `fill`, `eyedropper`, `line`, `rect`, `ellipse`, `gradient`, `select`, `hand`, `mask`.
- `editor`: `mirrorH`, `mirrorV`, `filled`, `secondColor`, `moreTools`, `viewColor`, `viewSymbol`, `resizeGrid`, `cursorCell` ("Row {{row}}, column {{col}}: {{color}}"), `cursorBead` ("Bead {{n}}: {{color}}"), `cursorEmpty` ("empty").
- `editor.selection`: `rows` ("Rows {{from}}–{{to}}"), `copy`, `paste`, `repeat`, `repeatTimes`, `clear`.
- `editor.resize`: `title`, `edge`, `top`, `bottom`, `left`, `right`, `start`, `end`, `add`, `remove`, `count`, `summary`, `apply`, `tooBig`.
- `editor.shortcuts`: `title`, one key per table row in §3.15.6, `keys.space`, `keys.arrows`, `keys.esc`, `screenReaderHint`.
- `palette`: `symbol`, `symbolUsed` ("Used by {{name}}").
- `list`: `collection`, `allCollections`.

The copy pass also covers `app/components/ui/` literals and page titles (lessons). Polish terms to settle with content-i18n: fill ("Wypełnianie"), eyedropper ("Pipeta"), gradient ("Przejście kolorów"), select ("Zaznaczanie"), hand ("Przesuwanie"), mirror ("Odbicie"), repeat ("Powtórz"), mask ("Blokada"), key names ("Spacja", "Strzałki").

## 4. Steps

Owners: **I** implementer, **D** designer, **T** tester, **C** content-i18n, **S** security-auditor, **V** verifier, **Ch** chief. "∥" = can run at the same time as the other "∥" steps of the same group.

### 2a

All 2a steps are done. The step table is in the 2a archive, §4.

### 2b (starts after 2a passes)

#### Follow-ups left by 2a, and where they went (rev 4)

| # | What | Decision | Step |
|---|---|---|---|
| F1 | A full mask plus a full grid came to 73 621 bytes, over the save size | 6 cells per character (§3.15.1): 48 621 bytes. The `it.skip` at `test/designer-save-payload.test.ts:34` becomes a real test (B14) | 2b.1, 2b.2 |
| F2 | Palette button 34 px wide on touch | Drop `min-w-0` at `design-editor.tsx:399` (it beats `tap-target`); measure every bottom-bar control where a finger lands (B10) | 2b.3 |
| F3 | Add-beads dialog 8 px wider than 375 px | Find the cause; fix it once in `ui/dialog.tsx` if it is there; check every dialog at 375 px (B15) | 2b.3 |
| F4 | `duplicate` skips the bead check | Add it in the same statement as the insert (§3.15.4); race test in B16 | 2b.0b (probe R20), 2b.4 |
| F5 | Probe scripts hard-code ports | Every probe and the seed get a SET ME block that throws when unset. Still open in the code: `e2e/designer-2a-seed.mjs` defaults `BASE` to `:5192`; `r21-phone.js`, `r21-desktop-margin.js`, `r23-polish.js` and `r25-sharp-hits.js` hard-code the auth Origin `http://localhost:5173`. Move it to a `TRUSTED_ORIGIN` constant in the SET ME block | 2b.0a |
| F6 | Smoke rows 14a, 21a, 29 have no written result | Run them on the current build first and write the results into `e2e/designer-2a.smoke.md`; they then become 2b regression row 14 | 2b.0a, 2b.11 |

#### Ports, browser contexts and builds (lessons 2026-12-03)

| Agent | Dev server | Production preview |
|---|---|---|
| designer | :5280 | – |
| tester | :5281 | :5282 |
| implementer | :5283, only if a brief asks for a browser | – |
| verifier | :5284 | :5284 (stop the dev server first) |

(Rev 5: :5180 and :5182 belong to another project on this machine, `money-tracker.online`, which uses the same `better-auth.session_token` cookie name. Cookies are shared across localhost ports, so a session from that app could be mistaken for ours.)

- Dev: `pnpm --dir studio dev --port <N> --strictPort` (S1). Preview: `pnpm --dir studio build`, then `pnpm --dir studio exec vite preview --port <N> --strictPort`.
- **Before trusting a port**, check that it serves this app: the page title says Cimelia, or `/api/auth/get-session` answers.
- Only one agent builds at a time, because every build writes the same `studio/build/` folder: the tester during 2b.7 and 2b.11, the verifier only after the tester has returned.
- **Nobody uses, restarts or writes to the user's :5173.** No copies of the app outside `studio/`.
- **Sign-in only through `e2e/designer-login.js`** (rev 5, S3). It signs up and signs in with the browser context's own `request` and the trusted Origin, so the session stays inside that browser context. It returns ids only. No cookie or storage-state files are written. Each agent uses its own browser context and never signs in inside another agent's.
- The seed `e2e/designer-2a-seed.mjs` runs inside the page and writes no files.
- Each agent uses its own throwaway users (`e2e+<agent>-<timestamp>@example.test`).
- Scripts use paths relative to `studio/` and a SET ME block (`BASE`, `TRUSTED_ORIGIN`, ids) that throws when unset. The login helper never prints cookies or tokens.

#### Steps

"∥" = the step does not depend on the other "∥" steps in its group, so they may run at the same time.

| # | Step | Files | Owner | Depends on |
|---|---|---|---|---|
| **Group A** | | | | |
| 2b.0a ∥ | **Set-up, F5 and F6.** SET ME blocks in every probe and the seed (no default port, `TRUSTED_ORIGIN` constant). Probes S1, S2, S3 (§7; S3 done in rev 5). Run 2a rows 14a, 21a, 29 on the current build and write the results into `e2e/designer-2a.smoke.md` | `e2e/designer-probes/*.js`, `e2e/designer-2a-seed.mjs`, `e2e/designer-2a.smoke.md` | T | – |
| 2b.0b ∥ | **Workerd probes R20 and R21** as tests | `test/d1-probes.test.ts` | T | – |
| 2b.1 ∥ | **Pure modules** (§3.15.1–3.15.2): `pattern.ts` (fill, line, rect, ellipse, gradient, paste, repeat, mirror, `eyedropper`); `grid.ts` (6-bit mask codec, `isMaskText`, `resizeGrid`, `resizeMask`); `canvas-view.ts` (`cursorStep`) | `app/lib/beading/{pattern,grid}.ts`, `app/lib/designer/canvas-view.ts` | I | – |
| 2b.2 ∥ | **Tests for 2b.1, red first** (§6 2b), with F1's test un-skipped. Also writes `e2e/designer-2b.smoke.md` from §6, with every run-log slot empty | `test/beading-{pattern,grid}.test.ts`, `test/designer-{canvas-view,save-payload}.test.ts`, `e2e/designer-2b.smoke.md` | T | interfaces §3.15.1–3.15.2 |
| **Group B** | | | | |
| 2b.0c | **Pinch, pan and keyboard probes, before their code is kept.** The designer adds pinch, the hand tool and the cursor keys to `GridCanvas` behind the new props (§3.15.5) on :5280. The tester runs the Chromium halves of R12, R22 and R23 on :5281. (Rev 5: done; R12, R22 and R23 pass in Chromium, R12 case 12g is being fixed by the designer, see §7.) The real-device halves go to the user (§8, Q1) | `app/components/designer/grid-canvas.tsx`; `e2e/designer-probes/{r12-pinch,r22-keys,r23-cursor-a11y}.js` | D, T | 2b.0a |
| **Group C** | | | | |
| 2b.3 ∥ | **UI components:** tool bar (moved out of `design-editor.tsx` into `tool-bar.tsx`; F2), sprites with hatching and symbols, selection and cursor overlay, resize dialog, shortcuts dialog, symbol picker, selection bar, collection menu on `/designs`; F3. Hands the implementer a list of new props and where they plug in | `app/components/designer/*` (new: `tool-bar.tsx`, `resize-dialog.tsx`, `shortcuts-dialog.tsx`, `selection-bar.tsx`, `symbol-picker.tsx`), `grid-canvas.tsx`, `palette-panel.tsx`, `design-list-view.tsx`, `add-color-dialogs.tsx`; `app/components/ui/*` only for a shared size or width cause | D | 2b.0c |
| 2b.4 ∥ | **State, schema, service:** editor state (§3.15.3); `designSaveSchema.mask`; `save` (resize, mask, stringing `cols = 1`, the `beadworkLength` fix); `duplicate` as one statement (F4); `/designs` loader returns `collections` | `app/lib/designer/editor-state.ts`, `app/lib/schemas.ts`, `app/server/inventory/designs.ts`, `app/routes/designs.tsx` (loader only) | I | 2b.1; the R20 result (2b.0b) before `duplicate` |
| 2b.5 ∥ | **Tests for 2b.4**, written red against §3.15.3–3.15.4, run after 2b.4 | `test/designer-editor-state.test.ts`, `test/designs.test.ts`, `test/design-routes.test.ts` | T | interfaces §3.15.3–3.15.4 |
| **Group D** | | | | |
| 2b.6 | **Wiring:** `design-editor.tsx` (keyboard listener and live region §3.15.6; the grid size from the state in every place §3.15.7 lists; mirror, filled, second colour, selection, clipboard, resize, symbol view); `design.tsx`; `designs.tsx` view; en keys and a first pl draft (§3.15.8) | `app/components/designer/design-editor.tsx`, `app/routes/{design,designs}.tsx`, `app/locales/{en,pl}/translation.ts` | I | 2b.3, 2b.4 |
| **Group E** | | | | |
| 2b.7 ∥ | **Speed gate** on a production build (:5282): A29 with the 2b overlays, B17, B18, B19. Numbers go straight into the run log (`e2e/designer-2b.smoke.md`, tables N1–N4). On a miss, the designer tries fix 1 (§3.15.5) and the tester measures again; then fix 2 and measure again. Still missing: the chief takes the numbers to the user (§9, item 11) | `e2e/designer-probes/r10-perf-prod.js`, new `e2e/designer-probes/r2b-tools-perf.js`, `e2e/designer-2b.smoke.md` | T, D, Ch | 2b.6 |
| 2b.8 ∥ | **Copy pass** (en and pl), including `ui/` literals, page titles and key names in the help dialog | `app/locales/{en,pl}/translation.ts`, literals in `app/components/ui/*` | C | 2b.6 |
| 2b.9 ∥ | **Security review** (§7, "For the security-auditor", 2b list) | read-only | S | 2b.6 |
| **Group F** | | | | |
| 2b.10 | **Sync run:** full `typecheck` and `test` | – | Ch | 2b.5, 2b.7, 2b.8, 2b.9 fixes |
| 2b.11 | **Smoke run** of `e2e/designer-2b.smoke.md`. Write each row's result and numbers into the run log as you go; a row not run says "not run" and why. A regression test for each failure | `e2e/designer-2b.smoke.md` | T | 2b.10 |
| 2b.12 | **Read the run log** (not the tester's summary): every row has a result per viewport and every numbers slot is filled. A gap goes back to the tester | – | Ch | 2b.11 |
| 2b.13 | **Gate** | – | V | 2b.12 |

Order at a glance:

```
A:  2b.0a ∥ 2b.0b ∥ 2b.1 ∥ 2b.2
B:  2b.0c                       (after 2b.0a)
C:  2b.3 ∥ 2b.4 ∥ 2b.5          (2b.3 after 2b.0c; 2b.4 after 2b.1, and after 2b.0b for duplicate)
D:  2b.6                        (after 2b.3 and 2b.4)
E:  2b.7 ∥ 2b.8 ∥ 2b.9          (after 2b.6)
F:  2b.10 -> 2b.11 -> 2b.12 -> 2b.13
```

Why this order:
- Each `unverified` claim is probed before the code that relies on it: R20 before `duplicate`; R12, R22 and R23 before the pinch and keyboard code is kept; S1–S3 before any browser run.
- 2b.3 and 2b.4 touch different files. Only 2b.6 touches `design-editor.tsx`, after the designer has moved the tool bar out of it.

## 5. Acceptance criteria

A1–A38 are in the 2a archive, §5. B12 re-checks them.

### 2b

(Rev 4: rewritten against §3.15. Every speed or size number goes into a numbers table in the run log, `e2e/designer-2b.smoke.md`, N1–N7.)

Tools
- **B1. Fill.** Fill changes exactly the cells joined to the clicked cell by up, down, left or right steps that have the same value (empty counts as a value). Locked cells are walls: they do not change and the fill does not pass them. On a stringing design, fill follows the bead before and after. Filling the whole empty 150 × 200 grid works (no stack overflow).
- **B2. Shapes and gradient.** Line, rectangle (outline and filled) and ellipse match their expected cell sets on small grids (tests). While dragging, the preview follows the pointer; releasing leaves one undo step. The gradient covers every row from the start row to the end row: the first row is all colour A, the last all colour B, and the same input always gives the same cells.
- **B3. Mirror.** "Left ↔ right" (h) copies each painted cell to column `cols − 1 − c`; "top ↔ bottom" (v) copies it to row `rows − 1 − r`; both on gives 4 copies. Mirror works with pencil, eraser, line, rectangle and ellipse, and not with fill, gradient, paste or repeat. On a stringing design only "top ↔ bottom" is offered, and it maps bead `i` to bead `n − 1 − i`.
- **B4. Mask.** Locked cells are drawn hatched in both views. No tool changes a locked cell (pencil, eraser, fill, shapes, gradient, paste, repeat). One mask stroke is one undo step. The mask is saved and comes back after a reload, and after leaving and coming back.
- **B5. Rows: select, copy, paste, repeat.** Selecting rows shows the selection bar. Copy, then paste at another row: the rows appear there, cut off at the bottom edge, as one undo step. Repeat copies the selected rows below themselves N times and stops at the last row. Adding or removing a colour (or undoing one) empties the clipboard, so Paste is disabled.
- **B6. Resize.** The resize dialog adds or removes rows and columns at the chosen edge (stringing: beads at the start or end), keeps the other cells and the mask in place, and refuses a size over the limits with a message. A resize is one undo step and is saved. Right after a resize, without a reload, the new size shows in all 6 places in §3.15.7, and the `/designs` card's finished length equals the Materials panel's length (A35).
- **B7. Symbols.** The symbol view shows each colour's symbol on its beads when a bead is at least 10 CSS px tall, and only colour below that. In the palette panel, a symbol already used by another colour is shown disabled with that colour's name and cannot be picked. A symbol change is one undo step and is saved.

Keyboard
- **B8. Shortcuts.** Every key in the §3.15.6 table does its action, and one key press does it once, including after Back and Forward between two designs (no second listener). No shortcut fires while focus is in a text field or inside an open dialog, menu or list. ⌘B / Ctrl+B still toggles the sidebar. On a Polish keyboard, AltGr + E types "ę" in a text field and outside one does not pick the eraser. The help dialog lists every shortcut in both languages.
- **B13. Keyboard painting.** With the canvas frame focused, the first arrow press puts the cell cursor on the top-left visible cell (the frame may move up to 24 px to show it whole); each next press, with or without Shift, moves it one cell, and the frame scrolls to keep it visible. Space paints the cursor cell with the active tool as one undo step, and no other shortcut fires for the same key press. The live region reads "Row 3, column 7: Black" (stringing: "Bead 12: Black"). Page Up and Page Down still scroll the frame. Arrows and Space do nothing while focus is in a text field.

Touch and layout
- **B9. Pinch and pan.** In Chrome touch emulation (and on a real phone if the user runs §8 Q1): pinch zooms the canvas only, around the point between the fingers; two fingers pan; one finger paints; the hand tool pans with one finger and paints nothing; the page itself never zooms. A stroke that a second finger interrupts leaves no painted cells and no undo step.
- **B10. Reach and hit areas.** At 375 px every 2b tool is reachable from the bottom bar, directly or through "More tools". Every bottom-bar and tool-rail control has a hit area of at least 44 × 44 CSS px on a touch screen, measured where a finger lands, including the Palette button with no active colour (F2). Numbers in N6.
- **B15. Dialogs fit (F3).** At 375 px, each dialog (add bead, custom colour, settings, resize, shortcuts, delete, leave) fits inside the screen: its right edge is at most 375 px and the page does not scroll sideways. Numbers in N7.

List
- **B11. Collection filter.** The collection menu lists "All collections" plus each of the user's collections once. Picking one writes `?collection=` to the URL and shows only designs in it. The match is exact and case-sensitive: `?collection=Lato` does not show a design in "lato". Switching from one collection to another (only the query changes) updates the list. Back and Forward restore both the list and the menu's shown value.

Saving and data
- **B14. Full mask fits (F1).** The worst-case save body (30 000 cells all locked, 62 custom colours, 80-letter Polish labels) is 48 621 bytes or less, under `MAX_SAVE_BYTES` (test). In the browser, a 150 × 200 design with every cell locked saves (status 200) and the mask comes back after a reload. Leaving right after locking cells still sends one save (A33). Request size in N5.
- **B16. Duplicate checks the beads (F4).** Three calls at the same time (`Promise.allSettled`, 20 runs): a save of design A that removes bead X, a delete of bead X, and a duplicate of A. Afterwards no design names a bead that does not exist. A source whose palette names a missing bead (set up directly in the test database) gives `invalid` (field `palette`) on duplicate, and no copy is written. Duplicating another user's design gives `not_found`.

Speed (production build, 4× CPU slowdown, 1280 × 800 and 375 × 812, 150 × 200 loom design with 12 colours)
- **B12. 2a still holds.** A3–A38 still hold (re-checked by the 2b smoke run's regression rows), except A31's "arrow keys scroll the frame", which B13 replaces. A29 (a)–(d) hold with mask hatching, symbols, a selection and the cell cursor drawn. Numbers in N1.
- **B17. Shape preview.** Dragging a rectangle and a line across the grid: pointer-move handler p95 under 16 ms and handler + render per frame p95 under 16 ms; 0 full redraws during the drag. Numbers in N2.
- **B18. One-shot tools.** Each of these takes 100 ms or less from the input to the painted frame (default of §8 Q2): fill of the whole empty grid, gradient over all rows, paste of 100 full rows, repeat that fills the grid, resize +100 rows, and undo of each. Numbers in N3.
- **B19. Pinch.** During a pinch zoom from fit to the largest zoom: frame p95 under 16 ms and no long task over 50 ms. Numbers in N4.

Quality
- **B20.** `pnpm --dir studio typecheck` and `pnpm --dir studio test` pass; en and pl keys match.
- **B21 (after deploy).** Run by the deployer after the user's yes to deploy: A28 again with the largest 2b save. A browser save of a 30 000-cell design with every cell locked and 62 colours succeeds in production (about 65 KB of bound values, R4), with no 411, 413 or D1 error.

## 6. Tests

All Vitest tests run in workerd (`pnpm --dir studio test`). Names in quotes are suggested test names; the tester maps every bullet to a test name in its coverage table.

2a tests and the 2a smoke list are in the 2a archive, §6.

### 2b

(Rev 4: rewritten against §3.15. The tester maps every bullet to a test name in its coverage table, and is re-briefed with this revision.)

**`test/d1-probes.test.ts`** (add, step 2b.0b; runs before `duplicate` is written)
- R20: "INSERT … SELECT with the json_each NOT EXISTS guard copies a row when every bead exists"; "… copies nothing and RETURNING gives [] when one bead is missing"; "… copies nothing for another user's source row". Each in both forms: Drizzle `db.insert(design).select(...)` and raw `sql`. The test notes which form works.
- R21: "`collection = 'Lato'` does not match 'lato'" (SQLite `=` on TEXT is case-sensitive by default); "`selectDistinct` on collection keeps 'Lato' and 'lato' as two rows".

**`test/beading-grid.test.ts`** (add)
- Mask codec (F1): round trip for random masks of 1, 5, 6, 7 and 30 000 cells; cell `i` sets bit `i % 6` of character `floor(i / 6)` (one hand-written example: cells 0 and 7 locked of 12 → `"BC"`); length = `ceil(cells / 6)`.
- Mask near misses, `decodeMask` gives null and `isMaskText` gives false: length one short and one long; `=` and `+` and `/` (standard base64, just outside base64url); a space; a bit set after the last cell (7 cells, last character `"C"`).
- `isMaskText` gives true for an all-zero mask, and `decodeMask` gives null for it; `encodeMask` of an all-zero mask gives null.
- `resizeGrid`: add and remove at each of the 4 edges keeps the other cells in place; new cells are empty; throws `RangeError` for 151 columns, 1 001 rows, 30 001 cells and 0 columns; accepts exactly 150 × 200.
- `resizeMask`: the same moves as `resizeGrid` on a mask; new cells unlocked; a null mask stays null.

**`test/beading-pattern.test.ts`** (add)
- Fill: a closed ring is filled inside only; diagonal neighbours are not joined (near miss); a locked cell is a wall (the fill does not pass a locked line); filling with the same colour gives an empty patch; filling an empty cell fills the joined empty cells; stringing fills along beads before and after; a full empty 150 × 200 grid fills without throwing.
- Line, rect (outline and filled), ellipse on 7 × 7: exact expected cell sets; a 1 × 1 shape is one cell; stringing paints the beads between the two ends.
- Gradient: the same input twice gives the same patch; only the two colours appear; the first row is all A and the last all B; rows outside the range do not change.
- Paste: at the bottom-right the block is cut off at both edges; empty cells in the block paste as empty.
- Repeat: 3 times a 2-row block in a 7-row grid stops at row 7 (near miss: the copy that would start at row 8 is not written).
- Mirror: `h` maps column `c` to `cols − 1 − c` and `v` maps row `r` to `rows − 1 − r` (named by the direction the copy moves); both give 4 cells; odd width maps the middle column to itself; stringing `h` adds nothing and `v` maps bead `i` to `n − 1 − i`; fill, gradient, paste and repeat ignore mirror.
- Every op: no locked cell in the patch; each cell at most once; the input grid is not changed.
- `eyedropper` returns the index, or `EMPTY`.

**`test/designer-canvas-view.test.ts`** (add): `cursorStep` on a 4 × 3 loom: each direction from a middle cell; at each edge it stays put (near miss: right from the last column does not go to the next row). Stringing with `wrap` 4: right from the end of a line goes to the first bead of the next line; up and down move by 4; past the first or last bead it stays put.

**`test/designer-editor-state.test.ts`** (add)
- Each new tool (fill, line, rect, ellipse, gradient, mask, paste, repeat) is one undo step, and undo puts back the exact grid (and mask).
- Shape preview: start, 3 moves, end gives the shape for the last position only, and one undo step.
- `strokeCancel` during a pencil stroke and during a rect preview: the grid is back to the start, no undo entry, `version` went up (never down).
- Eyedropper on a colour switches `color` and goes back to the last painting tool; on an empty cell nothing changes.
- Mask tool: a stroke from a free cell locks; a stroke from a locked cell frees; one `mask` entry; `version` goes up.
- Clipboard: copy, then add a colour → clipboard null; copy, remove a colour, undo → clipboard null (near miss: copy, paint, paste still works).
- Paste and repeat skip locked cells; repeat with no selection does nothing.
- Resize: one `doc` entry; undo restores grid, mask and size; the selection and the clipboard are cleared; over the limits, or `left`/`right` on stringing, does nothing.
- `setSymbol`: refuses a symbol not in `SYMBOLS` and one used by another colour; is one undo step.
- `removeColor` moves `color2` like `color`.
- **Remount:** `initEditor` from a saved doc after a resize gives the new size and `isDirty` false.
- A keyboard paint (start and end on one cell) is one undo step.

**`test/designer-save-payload.test.ts`** (F1): remove the `it.skip` at line 34. The worst case builds the mask with `encodeMask(new Uint8Array(30000).fill(1))`, expects its length to be 5 000, and expects the whole payload (with 62 custom colours and 80-letter Polish labels, measured with `TextEncoder`) to be at most 48 621 bytes and under `MAX_SAVE_BYTES`.

**`test/designs.test.ts`** (add)
- save with a new size within the limits stores `cols`, `rows`, the grid and the mask; over the limits → `invalid`.
- **Resize length bug:** after a save that adds 10 rows to a loom design, `finishedLengthMm` equals the value for a new design created with the new size and the same settings (near miss: it is not the old value).
- Stringing: a save with `cols` 2 → `invalid` (field `cols`).
- Mask: a full mask (5 000 characters) is stored as sent; an all-zero mask is stored as null; a wrong length, a `+` character and a bit after the last cell → `invalid` (schema).
- **Duplicate (F4):** a copy has the source's grid, mask and palette; a source whose palette names a deleted bead (written directly in the test) → `invalid` (field `palette`) and no new row; another user's design → `not_found`.
- **Duplicate race (F4):** a save that removes bead X from design A, a delete of X and a duplicate of A, through `Promise.allSettled`, 20 runs. After each run, no design of the user names a bead that does not exist.
- `collections()`: only the user's; each name once; "Lato" and "lato" are two entries. `list({ collection: "Lato" })` does not show a design in "lato" (near miss).

**`test/design-routes.test.ts`** (add): `/designs?collection=Lato` loader returns only those designs plus `collections` and `collection`; `?collection=` (empty) shows all; a collection of another user shows nothing.

**Smoke checklist and run log:** `e2e/designer-2b.smoke.md` (the only copy). Steps 2b.2, 2b.7, 2b.11 and 2b.12 write and read it. A few rev 5 lines it still lacks are in `bead-designer-phase-2-probes.md`, "Run-log lines not yet in the e2e file".

## 7. Risks and assumptions

**Security**
- **userId scoping.** Every design query has `own`. `beads.getMany`, `beads.usage` and the `json_each` delete check are scoped by the user. Covered by the isolation tests.
- **Palette references only the user's own beads.** Checked twice: a friendly check before the write, and inside the `UPDATE` itself (§3.9), so it holds under races. There is no `itemId` in the palette, so no stock item can be referenced.
- **JSON input.** The save body is parsed by `designSaveSchema` with fixed caps: grid ≤ 30 000 characters, palette ≤ 62 entries, label ≤ 80, symbol from a fixed list, hex by regex, ids ≤ 64. The body is capped at 64 KB by the Worker before the action reads it. Server-owned fields are never taken from input (A14).
- **Cross-site requests.** The save route accepts only `application/json`, which needs a CORS preflight from another origin, and the Worker sends no CORS headers for it. The session cookie is also `SameSite=Lax` (**probed**, R13), so a cross-site POST carries no session.
- **Rendering user text.** Labels, names and symbols are React text nodes. No `dangerouslySetInnerHTML`. The grid canvas draws colours only, no user text. Custom colour `hex` is validated by the schema before it reaches a canvas `fillStyle` or an SVG `fill`.
- **Measuring hooks** (`perf-probe.ts`, `?probe=1`): keep timings and counts in memory only, send nothing, read no user data. Turning them on changes only timing (`flushSync`).
- **Bead picker** returns only the user's beads, with the same fields the catalog already shows. The editor's `sizes` list comes from `beads.facets()`, which is scoped by the user.

**Security in 2b (rev 4)**
- **Resize is checked on the server.** `save` accepts a new `cols`/`rows` only within the limits (150 columns, 1 000 rows, 30 000 cells), and the grid length must equal `cols × rows`. A stringing design keeps `cols = 1`. Stitch, bead size and bead shape never change on save.
- **Mask input.** At most 5 000 characters, base64url only, the exact length for the grid, no bit after the last cell (`isMaskText`). It is stored normalised, so one mask has one stored form. No migration is needed.
- **Collection filter.** The `?collection=` value is bound in an `eq` next to the user id, never put in a `LIKE` pattern or a raw SQL string. Another user's collection name shows nothing.
- **Duplicate (F4).** One statement: the source row is read with `user_id = :uid`, and every bead in its palette must be the user's own (`b.user_id = :uid`). A copy can never name another user's bead or a deleted bead.
- **Clipboard.** The editor keeps its own clipboard in memory. It never reads the system clipboard, so no outside text reaches the grid. ⌘C and ⌘V are taken over only when there is a selection or something copied.
- **Keyboard handler.** Does nothing in text fields, open dialogs, menus and lists, or with Alt held. It reads only `e.key` to pick an action and never writes key text to the page.
- **Symbols on the canvas** come only from the fixed `SYMBOLS` list (checked by the schema), drawn with `fillText`. No user text is drawn on the canvas.

**For the security-auditor.** Step 2a.13 covered: `designs.ts` (all methods, the conditional `UPDATE`), `beads.ts` (`remove`, `usage`, `getMany`), `routes/design-save.ts` (order: `requireUser`, content type, then `json()`; error mapping), `routes/design-bead-picker.ts`, the editor loader's `sizes`, `designSaveSchema` (caps, unknown keys, bead-entry copies), the `/catalog/:id` `delete` path, the canvas and preview components (no HTML injection; colours validated), and `perf-probe.ts`.
Step 2b.9 covers: `designs.ts` `save` (resize bounds, stringing `cols`, mask normalising, the `beadworkLength` fix) and `duplicate` (the one-statement guard, user scoping in both the source and the bead check); `designSaveSchema.mask`; the `/designs` loader's `collection` and `collections`; the keyboard listener in `design-editor.tsx` (where it is ignored, ⌘C/⌘V take-over); `grid-canvas.tsx` symbol drawing; and that no probe or seed script in `e2e/` holds a cookie, password or home-folder path.

**Migrations**
- One additive migration with a new table. No risk to `item` or `stock_movement`. The SQL must be read before it is accepted (A1).
- Production order later, with the user's yes: remote migrate, then deploy.

**Performance on Workers**
- `save` decodes at most 30 000 characters and builds a 48 × 48 preview: far under a millisecond of CPU in practice (`unverified` but cheap; a test times it).
- `list` reads only summaries and previews (about 2 KB each), never grids.
- `json_each` over all of a user's designs runs on bead delete and in `usage`. That is a full scan of the user's designs, fine for hundreds of designs. If a user ever has thousands, add a `design_bead` index table then.

**Performance in the browser**
- The SVG renderer failed its budget (R10). The canvas renderer passed it on the prototype (2a.4b, gate 2a.4c) and on the real editor (smoke row 24, R10b). 2b must hold the budget with its overlays drawn (step 2b.7, B12, table N1).
- Scrolling now redraws the visible cells (a cost SVG did not have). It is part of the budget (A29 d).
- 2b adds three new costs, each with its own budget and two planned fixes (§3.15.5): shape previews (B17), tools that change thousands of cells at once (B18), and pinch zoom (B19). If both fixes miss, the chief takes the numbers to the user (§9, item 11).
- **Undo memory.** History keeps 100 entries. The worst case is 100 mask strokes over the whole 30 000-cell grid: about 180 KB each (an `Int32Array` of cell numbers plus two byte arrays), so about 18 MB. Resize entries hold two grids and two masks, about 120 KB each. That is fine on a laptop and acceptable on a phone. If it ever matters, mask entries can store only the changed cells, like `cells` entries.
- Low-end phones are slower than 4× CPU slowdown on a laptop. Real-phone rows (2a row 33, 2b rows 23–25) are optional and depend on the user (§8 Q1).

**Runtime behaviour the design relies on** (R1–R27, S1–S3) and **Other assumptions** are in `bead-designer-phase-2-probes.md`.

## 8. Open questions

None of these block the start of 2b: each has a default, and 2b starts on the defaults unless the user says otherwise.

**For the user (rev 4)**

| # | Question | Recommended default | What changes if the answer differs |
|---|---|---|---|
| Q1 | **Real devices.** Can you run three short checks yourself: pinch and one-finger paint on an iPhone (2b row 23), the shortcuts on a Mac in Safari, Chrome and Firefox (row 24), and, if you use it, VoiceOver (row 25)? About 15 minutes after the smoke run | Yes for the iPhone and Mac rows; VoiceOver optional. If not, we gate on emulation, and the run log marks B9, B8 and B13 "emulation only" | Without the iPhone check, a page-zoom problem in iOS Safari could reach production unseen |
| Q2 | **Speed budget for big one-shot tools** (fill the whole grid, paste 100 rows, resize): how long may one take before it feels slow? | 100 ms or less on a laptop with the CPU slowed 4× (B18) | A looser budget (for example 200 ms) means fewer fixes; a tighter one may need the scan-line fill straight away |
| Q3 | **Extra shortcuts:** H for the hand tool, ⌘C/⌘V to copy and paste rows inside the editor, Esc to clear the selection, `?` for the help dialog. OK to add them to 2b? | Yes. ⌘C/⌘V work only inside the editor, not between designs or apps | Drop any you do not want; the rest of 2b does not change |
| Q4 | **Collection names are matched exactly:** "Lato" and "lato" are two collections. OK? | Yes. The filter menu lists the names that exist, so you pick and never type | Case-insensitive matching would need a lower-cased column or a `COLLATE NOCASE` index and a small migration |
| Q5 | **Pinch on a laptop trackpad** (Ctrl + scroll) to zoom the canvas: needed in 2b? | No, leave it out of 2b; the + and - keys and buttons zoom | Adding it is a small change in `grid-canvas.tsx`, plus one more speed row |

**For the chief (not the user)**
1. **Brick stitch in Polish** (from P1 §9.2). Not needed in Phase 2, because the stitch picker offers only loom and stringing. Settle it before Phase 3.
2. **A28's two production parts.** This plan reads them as (a) bound values not counting toward the 100 KB statement limit and (b) the bound-parameter count. B21 repeats (a) with the largest 2b save. If the tester meant other parts, correct A28 and B21 before the deploy brief.
3. **Polish terms** in §3.15.8 go to content-i18n in step 2b.8, not to the user, unless content-i18n is unsure.

## 9. Decisions for the user (with recommended defaults)

1. **Palette sources: catalog beads and custom colours only.** A stock item that has no catalog bead cannot be painted with until it is added to the catalog. This removes `itemId` from the palette (one less reference to check) and uses the bead's linked item for stock. *Default: yes.*
2. **Stringing is one strand in Phase 2.** Multi-strand designs come later. *Default: yes.*
3. **Split into 2a and 2b** as in §0. *Default: yes.*
4. **Size limits:** 150 columns, 1000 rows, 30 000 cells, 62 colours per design. These keep one save under the 64 KB request cap. A larger necklace would need a different save format. **Decided: yes.**
5. **Columns for later phases** (`trackerState`, `stockDeductedAt`, `status`, `difficulty`) are added by the phase that uses them, not now. *Default: yes.*
6. **Conflict choices:** "Reload" or "Keep mine" (no merging). *Default: yes.*
7. **Section name in Polish:** "Projekty" ("Designs"). **Decided: "Projekty".**
8. **Keyboard shortcuts, including ⌘Z, arrive in 2b.** 2a has undo/redo buttons only. **Decided: yes.**
9. **Painting from the keyboard arrives in 2b** (the cell cursor). In 2a the grid can be focused and scrolled with the keyboard and has a text summary, but painting needs a mouse, pen or finger. *Default: yes.*
10. **Mask format (rev 4, planner's decision).** The mask is stored as 6 cells per character (base64url), not one character per cell and not run-length (§3.15.1). The largest save is then 48 621 bytes, so the 64 KB cap and the keepalive save both still hold. **Decided by the planner; the chief may overrule.**
11. **If a 2b speed budget is missed** (A29 with overlays, B17, B18, B19): the designer tries the 2 fixes in §3.15.5, with a measurement after each. If both miss, the chief brings the numbers to the user before anything else changes. **Decided: yes.**

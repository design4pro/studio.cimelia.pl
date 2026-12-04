# Bead designer, Phase 2a: data and a working editor (done, archived)

Part of the Phase 2 plan. Start at the index, `../bead-designer-phase-2-designer.md`: status, changelog, goal and the table of parts. Section numbers are those of the whole plan, so citations such as §3.15, B13 or R22 still resolve: the index table says which file holds each section. 2a is done: verifier PASS on loop 2 (2026-12-03). Read this file only by citation.

All paths are relative to `studio/` unless they start with `docs/`.

## Revision 4 (2026-12-03)

Makes 2b ready to build: rechecked against the 2a code (d386da3) and the 2026-12-03 lessons, F1–F6 folded into new 2b steps, mask encoding decided (6 cells per character), new §3.15 (2b design), run-log slots with numbers, new runtime claims R20–R27 and S1–S3 with probes, user questions with defaults (§4 2b, §5 2b, §6 2b, §7, §8, §9).

## Revision 3 (2026-12-03)

Brings the plan in line with what 2a built: the real `fitZoom` signature and bead caps (§3.7, §3.13, A34, §6), R10b and R17 marked verified (§7), smoke row 25's note corrected, 2a steps marked done, and a "Moved to 2b / follow-ups" list (§4, 2b).

## Revision 2 (2026-12-03)

The editor build starts from this revision. It applies the probe results of steps 2a.0a and 2a.0b.

| What changed | Where |
|---|---|
| R1, R2, R3 and R13 are probed and pass (`test/d1-probes.test.ts`, 24 tests). R4 passes locally; its production half is A28 | §7 table, §6 |
| **R10 failed.** The SVG renderer is too slow on a 150 × 200 grid. The grid is now drawn on a `<canvas>` behind the same `GridCanvas` props, painting only changed cells | §3.13 (rewritten) |
| New pure module `canvas-view.ts`: hit-testing, device pixel ratio, visible cells, fit-to-width zoom | §3.13, §6 |
| New pure module `canvas-colors.ts`: turns the theme's CSS colour tokens (`oklch(...)`) into colours a canvas accepts | §3.13, §6 |
| New gate: the canvas is measured (step 2a.4b) before the editor is wired. The budget is criterion A29 | §4, §5 |
| **R7 passed with one bug:** `proceed()` ran twice. New pure modules `leave-guard.ts` (each blocked navigation handled once) and `save-queue.ts` (one save at a time; no request when nothing changed). `flush` keeps one identity | §3.8, §6 |
| A Back press that leaves the app is covered only by `beforeunload` | §3.8, smoke row 32 |
| R11 passed in Chrome touch emulation. A real phone stays an optional smoke row | §7, smoke row 33 |
| Moved from 2b to 2a: below `lg`, the palette and materials open in a bottom sheet | §0, §2, §3.12 |
| The grid opens fitted to width | §3.7, A34 |
| List summaries return `finishedLengthMm`, from a new server-owned column `beadwork_length_mm` | §3.1, §3.9, A35 |
| The stats panel and palette counts read `useDeferredValue` | §3.12, §3.13 |
| The bead picker searches through a fetcher; the editor loader returns the user's bead sizes (`beads.facets()`) | §3.12, A36 |
| The conflict UI is a banner, not a dialog | §3.12, A24 |
| `/designs` card previews stay SVG, with one `<path>` per colour | §3.13 |
| Smoke notes from the prototype decided: icon-only save status at 375 px and palette letters without "I" are intended; the stray line next to the sidebar toggle is a bug, fixed in 2a | §3.12, A37, A38 |
| Keyboard painting (a cell cursor) is added to 2b; 2a makes the grid focusable with a text summary | §2, §3.13, §9 decision 9 |

## 2. Scope (2a)

**In scope (2a)**
- New table `design` and one migration (§3.1).
- Pure modules in `app/lib/beading/`: `grid.ts`, `layout.ts`, `pattern.ts`, `palette.ts`, `sizing.ts`, `thread.ts`, `stats.ts`, `preview.ts` (§3.2–3.6).
- Pure editor modules in `app/lib/designer/`: `editor-state.ts`, `save-payload.ts`, `save-queue.ts`, `leave-guard.ts`, `canvas-view.ts`, `canvas-colors.ts`; and the browser hook `use-autosave.ts` (§3.7, §3.8, §3.13).
- The canvas renderer `app/components/designer/grid-canvas.tsx` (§3.13), and the measuring hooks `perf-probe.ts`, active only with `?probe=1`.
- Below `lg` (1024 px): tools in a bottom bar, palette and materials (stats) in a bottom sheet.
- Remove the stray vertical line next to the sidebar toggle in the app header (`app/routes/app-layout.tsx`, every page).
- `designService` in `app/server/inventory/designs.ts`: list, get, create, save, update settings, duplicate, remove (§3.9).
- Bead changes in `beads.ts`: `remove` refuses with the new code `in_use`; new `usage(id)` and `getMany(ids)` (§3.10).
- `InventoryError` gets two new codes: `in_use` and `conflict`.
- zod schemas for create, save, settings and list filter (§3.11).
- Routes `/designs`, `/designs/new`, `/designs/bead-picker` (GET only), `/designs/:id`, `/designs/:id/save` (JSON POST only); sidebar entry "Designs" in the Studio group (§3.12).
- The bead delete dialog on `/catalog/:id` shows how many designs use the bead and offers "Archive" (§3.10).
- Editor tools: pencil and eraser (drag to paint), undo and redo buttons, zoom in/out/fit buttons.
- Palette: add a catalog bead, add a custom colour, remove a colour, pick the active colour. Symbols are assigned automatically.
- Stats panel: beads per colour, ≈ grams, stock and shortfall per colour, finished length and width, rows and columns, thread estimate.
- Autosave with conflict detection (two tabs, two devices).
- en and pl strings.

## 3. Design

### 3.1 Data model: table `design`

New table in `app/server/db/schema.ts`, with the same helpers `id()`, `userId()`, `timestamps` as `bead`.

| Column | Type | Null | Set by | Notes |
|---|---|---|---|---|
| `id` | text pk | no | server | uuid |
| `user_id` | text fk `user.id` on delete cascade | no | server | |
| `name` | text | no | user | 1–120 chars |
| `stitch` | text `Stitch` | no | user, at create only | `loom` or `stringing` in Phase 2 |
| `bead_size` | text | no | user, at create only | normalised `N/0`, one of `DESIGN_BEADS` (§3.6) |
| `bead_shape` | text `"round" \| "cylinder"` | no | user, at create only | cylinder = Delica-type beads |
| `cols` | integer | no | user (create; resize in 2b) | 1–150. Always 1 for stringing |
| `rows` | integer | no | user (create; resize in 2b) | 1–1000. `cols × rows` ≤ 30 000 |
| `grid` | text | no | user (through `save`) | one character per cell, row by row (§3.2) |
| `mask` | text | yes | user (through `save`, 2b) | **Rev 4:** 6 cells per character (§3.15.1), so `ceil(cells / 6)` characters, at most 5 000. null = nothing locked. 2a always writes null, so no stored row has a mask and the format change needs no migration |
| `palette` | text, JSON (`mode: "json"`) | no | server builds it from user input (§3.5) | array of `PaletteEntry`, at most 62 |
| `preview` | text, JSON | no | server only | small downsampled grid with its own colours, for list cards (§3.6) |
| `beadwork_length_mm` | real | no | server only | length of the beadwork, from `designStats` (§3.6), written on `create` and on every `save`. The list shows the finished length as this plus `clasp_mm` (§3.9), so a card and the stats panel always show the same number |
| `revision` | text | no | server only | a new uuid on every successful `save`; used to detect conflicts (§3.9) |
| `wrist_cm` | real | yes | user | null when the size was set by counts |
| `ease_cm` | real | yes | user | default 1.5 (0.5 for elastic) |
| `clasp_mm` | real | yes | user | default 10 (0 for elastic) |
| `cord` | text `"wire" \| "elastic"` | yes | user | stringing only; null for loom |
| `collection` | text | yes | user | free text, ≤ 80 chars. Edited in 2a settings, filtered in 2b |
| `created_at`, `updated_at` | integer ms | no | server | `updated_at` changes on `save` and on settings |

Indexes:
- `design_user_updated_idx` on `(user_id, updated_at)`: list order (newest first).
- `design_user_collection_idx` on `(user_id, collection)`: the 2b filter.

**No "at most one" rule across rows.** Two designs may share a name. Names are not unique on purpose: "Duplicate" makes a copy with a similar name, and users reuse names for versions.

**"At most one" rules inside one design** are about entries of the `palette` JSON:
1. At most one palette entry per catalog bead.
2. At most one palette entry per symbol (symbols are compared exactly, so `A` and `a` are two symbols).

A unique index cannot look inside a JSON value, so these two rules are checked by the save schema (§3.11). That check is complete, not just a friendly message: every write replaces the whole palette in one `UPDATE` statement, and the value written is the value the schema checked. Two writes at once cannot mix their palettes, because the revision check (§3.9) lets only one of them win. The two-writes test is in §6 (`designs.test.ts`, "two saves at once").

**Why the palette is JSON and not a table.** A separate `design_color` table would let a foreign key block bead deletes. But every save would then delete and insert up to 62 rows, and the insert must be made conditional on the revision check in the same batch, which Drizzle does not express simply. D1 also allows at most 100 bound parameters per statement (§7, R4; probed: 100 run, 101 are refused), so 62 rows × 6 columns would need splitting. Instead, both sides of the rule are single statements (§3.9, §3.10), and a single statement is atomic on its own. This keeps P1 §3.10's `json_each` approach, which probe R1 confirmed in D1.

**Columns left for later phases.** The roadmap lists `trackerState`, `stockDeductedAt`, `status` and `difficulty`. Phase 2 does not use them, so they are not added now. Each later phase adds its own nullable column with `ALTER TABLE ... ADD`, which does not rebuild the table (§9, decision 5).

**Types and constants** in `app/lib/domain.ts`:
- `STITCHES = ["loom", "peyote", "brick", "stringing"] as const` (all four, for the labels);
- `DESIGN_STITCHES = ["loom", "stringing"] as const` (what Phase 2 accepts);
- `BEAD_SHAPES_FOR_DESIGN = ["round", "cylinder"] as const`;
- `CORDS = ["wire", "elastic"] as const`.

`Design` and `NewDesign` are exported from `schema.ts`.

**Migration.** Run `pnpm --dir studio db:generate`, which writes `migrations/0002_*.sql`. Before accepting it, read the SQL:
- It must contain only `CREATE TABLE design` (with `FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE cascade`) and the two `CREATE INDEX` statements.
- It must not touch `bead`, `item` or `stock_movement`. No `__new_`, no `DROP TABLE`, no `INSERT`.
- Phase 1 found that the generator's output did not match the plan's expectation (retro §5.6). So the exact SQL is `unverified` until the implementer has read it. If it differs from this list, stop and report to the chief. Do not edit the SQL by hand after it is applied anywhere.
- The migration is additive. Remote order later, with the user's yes: migrate remote, then deploy.

### 3.2 Grid encoding: `app/lib/beading/grid.ts` (pure)

The grid is stored and sent as a plain string: one character per cell, row by row, top row first.
- `.` = empty cell.
- `0`–`9`, `A`–`Z`, `a`–`z` = palette index 0–61, in that order (`0` → 0, `A` → 10, `a` → 36).

Why a string: 30 000 cells are 30 000 bytes, both in D1 and in the save request. A JSON array of numbers would be about 3 times larger and would not fit the 64 KB body cap (§3.8).

```ts
export const EMPTY = -1;
export const MAX_COLS = 150;
export const MAX_ROWS = 1000;
export const MAX_CELLS = 30_000;
export const MAX_COLORS = 62;

export type Grid = { cols: number; rows: number; cells: Int8Array }; // -1 empty, 0..61 palette index

export function createGrid(cols: number, rows: number): Grid;              // all empty; throws RangeError outside the limits
export function encodeGrid(grid: Grid): string;
/** Null when the string has the wrong length, a character outside the alphabet, or an index >= paletteSize. */
export function decodeGrid(text: string, cols: number, rows: number, paletteSize: number): Grid | null;
export function encodeMask(mask: Uint8Array | null): string | null;        // 2a: "0"/"1" per cell; rev 4 (2b): 6 cells per character, §3.15.1. All zero → null
export function decodeMask(text: string | null, cells: number): Uint8Array | null;
/** After removing palette entry k: cells with k become empty, cells above k move down by one. Returns a new grid. */
export function removeColorIndex(grid: Grid, k: number): Grid;
export function countColors(grid: Grid, paletteSize: number): number[];   // beads per palette index
```

### 3.3 Layout: `app/lib/beading/layout.ts` (pure)

One module answers "where is cell i on screen, and which cell is under this point" for every stitch. The editor, the preview, and later the tracker (Phase 4) and print (Phase 5) all use it. Phase 3 adds peyote and brick offsets behind the same interface.

```ts
export type BeadBox = { x: number; y: number; w: number; h: number };
export type StitchLayout = {
  width: number;                       // whole drawing, in mm
  height: number;
  /** Box of cell i, in mm. */
  box(i: number): BeadBox;
  /** Cell under the point (mm), or -1. */
  cellAt(x: number, y: number): number;
};

export function stitchLayout(input: {
  stitch: "loom" | "stringing";
  cols: number;
  rows: number;
  beadW: number;   // mm across the row (loom: H, the length along the hole)
  beadH: number;   // mm along the work (loom: D)
  wrap?: number;   // stringing only: beads per drawn line (view setting), default 40
}): StitchLayout;
```

Rules:
- **Loom.** Beads sit with their holes across the bracelet. Cell width = H, cell height = D (research §2: width = cols × H, length = rows × D). Row 0 is at the top.
- **Stringing.** One strand (`cols` = 1). Beads are drawn left to right in lines of `wrap` beads, like text. Each bead is H wide (along the strand) and D tall. Cell order follows the strand, so a drag that goes past the end of a line continues on the next line.
- Bead size comes from `resolveGeometry({ sizeLabel: design.beadSize, shape: design.beadShape })` (P1 §3.2). If D or H is null (it cannot be for the `DESIGN_BEADS` list, see §3.6), fall back to 2 × 1.5 mm.

### 3.4 Painting: `app/lib/beading/pattern.ts` (pure)

Every tool is one call. The editor never changes cells any other way. 2b adds tools to the union; the interface does not change.

**Rev 4:** the 2b part of `ToolOp` and `PaintOptions` below is replaced by §3.15.2 (the gradient loses its `seed`, and mirror H and V are defined there). As built in 2a, `pattern.ts` also exports `EMPTY_PATCH` and `concatPatches`, and `applyTool` already honours `options.mask`.

```ts
export type Patch = { index: Int32Array; before: Int8Array; after: Int8Array };

export type ToolOp =
  // 2a
  | { tool: "pencil"; cells: number[]; color: number }      // cells along the drag, in order
  | { tool: "eraser"; cells: number[] }
  // 2b
  | { tool: "fill"; at: number; color: number }               // 4-neighbour flood fill of the same colour
  | { tool: "line" | "rect" | "ellipse"; from: number; to: number; color: number; filled?: boolean }
  | { tool: "gradient"; from: number; to: number; colors: [number, number]; seed: number } // dithered mix, deterministic
  | { tool: "paste"; at: number; block: Grid }
  | { tool: "repeat"; block: { top: number; bottom: number }; times: number };

export type PaintOptions = {
  mask?: Uint8Array | null;                      // locked cells are never changed (2b)
  symmetry?: { h: boolean; v: boolean };         // 2b: mirror every changed cell across the centre lines
};

/** The cells this op changes, as a patch. Cells already at the target value are left out. Never mutates `grid`. */
export function applyTool(grid: Grid, op: ToolOp, options?: PaintOptions): Patch;
export function applyPatch(grid: Grid, patch: Patch, direction: "forward" | "back"): Grid;

/** Cells between two cells in a straight line (Bresenham on cols/rows), both ends included. Used to fill gaps in a fast drag. */
export function cellsBetween(cols: number, from: number, to: number): number[];
export function eyedropper(grid: Grid, at: number): number;   // 2b; palette index or EMPTY
```

Mirror on stringing (2b): `v` mirrors along the strand (bead i ↔ bead n−1−i); `h` does nothing (one strand).

### 3.5 Palette: `app/lib/beading/palette.ts` (pure)

```ts
/** Stored in design.palette. hex, code and label of a bead entry are copies the server takes from the bead row on save. */
export type PaletteEntry =
  | { kind: "bead"; beadId: string; symbol: string; hex: string; code: string | null; label: string }
  | { kind: "custom"; symbol: string; hex: string; label: string };

/** 62 symbols that read clearly on paper: A–Z without I and O, a–z without l and o, 2–9, and + * # @ % &. */
export const SYMBOLS: readonly string[];
/** First symbol in SYMBOLS not already used; null when all 62 are used. */
export function nextSymbol(used: readonly string[]): string | null;
/** Grey used for a catalog bead with no colour yet. */
export const NO_COLOR_HEX = "#9ca3af";
```

The palette letters skip I, O, l and o on purpose: on a printed chart they look like 1 and 0. (A smoke note asked why the letters skip "I". This is the reason, and it stays.)

Who sets which field:

| Field | Bead entry | Custom entry |
|---|---|---|
| `kind` | user | user |
| `beadId` | user picks one of **their own** beads; the server checks it (§3.9) | – |
| `symbol` | user (2a: assigned with `nextSymbol` in the browser; 2b: editable) | same |
| `hex` | **server**, from `bead.colorHex` or `NO_COLOR_HEX` | user |
| `code` | **server**, from `bead.manufacturerCode` | – |
| `label` | **server**, from `bead.name` | user, 1–80 chars |

The copies (`hex`, `code`, `label`) keep a design readable if a bead's data changes. On read, `designService.get` shows the bead's *current* values (§3.9). P1 §3.10 also listed `itemId`. Phase 2 drops it: the palette paints with catalog beads, and the stock is found through the bead's linked item (`BeadStock`). See §9, decision 1.

### 3.6 Sizing, thread, stats and preview (pure)

**Bead sizes a design can use**, `DESIGN_BEADS` in `sizing.ts`:

| key | label (UI) | `beadSize` | `beadShape` |
|---|---|---|---|
| `round-15` | Round 15/0 | 15/0 | round |
| `round-11` | Round 11/0 | 11/0 | round |
| `round-8` | Round 8/0 | 8/0 | round |
| `round-6` | Round 6/0 | 6/0 | round |
| `cyl-11` | Cylinder 11/0 (Delica) | 11/0 | cylinder |
| `cyl-10` | Cylinder 10/0 | 10/0 | cylinder |
| `cyl-8` | Cylinder 8/0 | 8/0 | cylinder |

Each has a generic row in the geometry table (P1 §3.2, rule 4), so D and H are never null. A test checks this.

**`app/lib/beading/sizing.ts`**

```ts
export type SizeInput =
  | { mode: "wrist"; stitch: DesignStitch; bead: DesignBeadKey; wristCm: number; easeCm: number; claspMm: number;
      widthMm?: number; cols?: number }                 // loom: one of widthMm / cols; stringing: neither
  | { mode: "count"; stitch: DesignStitch; bead: DesignBeadKey; cols: number; rows: number };

export type SizePlan = {
  cols: number; rows: number;
  beadworkLengthMm: number; finishedLengthMm: number; widthMm: number;
  /** Set when a limit was hit: "too_long" (rows > 1000), "too_wide" (cols > 150), "too_big" (cells > 30 000), "too_small". */
  problem: null | "too_long" | "too_wide" | "too_big" | "too_small";
};
export function planSize(input: SizeInput): SizePlan;
export function defaultsFor(stitch: DesignStitch, cord: Cord | null): { easeCm: number; claspMm: number };
```

Rules (research §4, §2):
- finished length = wrist + ease. Beadwork length = finished length − clasp.
- Loom: rows = round(beadwork / D). cols = round(widthMm / H), or the given `cols`. Width = cols × H.
- Stringing: cols = 1. rows = round(beadwork / H). Width = D.
- Defaults: ease 1.5 cm and clasp 10 mm; elastic: ease 0.5 cm and clasp 0.

**`app/lib/beading/thread.ts`**

```ts
export type ThreadEstimate = {
  kind: "loom" | "wire" | "elastic";
  /** Loom: warp count and the length of each; weft total. Stringing: one length. All in cm, rounded up to 5 cm. */
  warps?: { count: number; eachCm: number };
  weftCm?: number;
  totalCm: number;
};
export function threadEstimate(input: { stitch: DesignStitch; cord: Cord | null; cols: number; rows: number;
  beadworkLengthMm: number; widthMm: number }): ThreadEstimate;
```

Formulas (research §3.1):
- Loom: warps = cols + 1, each = beadwork length + 2 × 25 cm tail. Weft = rows × 2 × width × 1.15.
- Wire: length + 20 cm. Elastic: length + 15 cm.

The UI always shows "≈".

**`app/lib/beading/stats.ts`**: the one function the stats panel calls.

```ts
export type ColorStat = {
  index: number; count: number;
  grams: number | null;              // null when beads per gram is unknown
  stock: { quantity: number; unit: "g" | "pcs"; archived: boolean } | null;  // the bead's linked item
  /** "ok", "short" (stock is less than need), "unknown" (no bpg for a gram item, or no linked item). */
  stockState: "ok" | "short" | "unknown";
};
export type DesignStats = {
  colors: ColorStat[]; totalBeads: number; totalGrams: number | null;
  finishedLengthMm: number; beadworkLengthMm: number; widthMm: number;
  thread: ThreadEstimate;
};
export function designStats(input: {
  stitch: DesignStitch; cord: Cord | null; cols: number; rows: number; claspMm: number | null;
  grid: Grid;
  design: { beadW: number; beadH: number };
  palette: { beadsPerGram: number | null; lengthMm: number | null;
             stock: { quantity: number; unit: string; archived: boolean } | null }[];
}): DesignStats;
```

Rules:
- Grams per colour: `beadsToGrams(count, { beadsPerGram })` (P1 §3.2). bpg comes from the bead's resolved geometry; for a custom colour, from the design's bead size.
- Loom length: rows × D. Stringing length: the sum of H over the filled cells, using each colour's own H when known, else the design's H. Empty stringing cells are not beads.
- Stock: an item in grams is compared with grams; an item in pieces is compared with the count. Any other unit is `"unknown"`.
- Finished length = beadwork + clasp.
- The server calls `designStats` on `create` and `save` to store `beadwork_length_mm` (§3.1). The editor calls it for the stats panel. Same function, same number.
- A new stringing design has no beads yet, so its length is 0 and its finished length is the clasp. The card shows that too; it grows as the user paints.

**`app/lib/beading/preview.ts`**

```ts
export type Preview = { cols: number; rows: number; cells: string; colors: string[] }; // cells in the grid alphabet
/** At most 48 cells on the long side. Each preview cell takes the most common colour of its block (empty only if the block is all empty). */
export function makePreview(grid: Grid, palette: Pick<PaletteEntry, "hex">[], max?: number): Preview;
```

The server computes it on every save, so the list never loads full grids.

### 3.7 Editor state: `app/lib/designer/editor-state.ts` (pure)

The editor's document lives in one `useReducer`. The reducer is pure, so it is tested in workerd like the other pure modules. 2b additions: §3.15.3.

```ts
export type EditorState = {
  doc: { grid: Grid; mask: Uint8Array | null; palette: PaletteView[] };   // PaletteView = entry + resolved bead info for display
  tool: "pencil" | "eraser" /* 2b: | "fill" | ... */;
  color: number;                                  // active palette index, or -1 when the palette is empty
  stroke: { cells: number[]; patch: Patch } | null;
  undo: HistoryEntry[]; redo: HistoryEntry[];     // at most 100 entries; the oldest are dropped
  version: number;                                // +1 on every change to doc
  savedVersion: number;                           // version the server has
  revision: string;                               // server revision the next save is based on
  zoom: number;                                   // CSS px per mm, clamped to MIN_ZOOM–MAX_ZOOM (canvas-view.ts)
};
export type EditorAction =
  | { type: "strokeStart" | "strokeMove"; cell: number }
  | { type: "strokeEnd" }
  | { type: "setTool"; tool: EditorState["tool"] }
  | { type: "setColor"; index: number }
  | { type: "addColor"; entry: PaletteView }
  | { type: "removeColor"; index: number }
  | { type: "undo" } | { type: "redo" }
  | { type: "saved"; version: number; revision: string }
  | { type: "rebase"; revision: string }             // "Keep mine": the next save is based on this revision
  | { type: "zoom"; to: number | "in" | "out" };     // "fit" is a number the component computes (fitZoom, §3.13)

export function initEditor(design: DesignDoc): EditorState;
export function editorReducer(state: EditorState, action: EditorAction): EditorState;
export function isDirty(state: EditorState): boolean;   // version !== savedVersion
```

Rules:
- A stroke is one undo step. `strokeMove` fills gaps with `cellsBetween`, so a fast drag leaves no holes.
- `addColor` refuses (no change) a bead that is already in the palette, or a 63rd colour. It assigns `nextSymbol`.
- `removeColor` uses `removeColorIndex`. It is one undo step, which stores the whole previous grid and palette.
- Undo and redo change `version`, so they are saved too.
- `rebase` changes only `revision`. It does not change `version`, so the document stays dirty and the next save sends it.
- **Zoom.** The reducer does not know how wide the canvas frame is, so "fit" is computed by the component with `fitZoom(layout.width, frameWidth, beadW, cap)` (§3.13) and dispatched as a number. `cap` is `FIT_BEAD_PX_TOUCH` when `(pointer: coarse)` matches, otherwise `FIT_BEAD_PX`. `zoom` clamps every value to `MIN_ZOOM`–`MAX_ZOOM`. Zoom is never saved.
- **The grid opens fitted to width.** `initEditor` sets a placeholder zoom. The editor dispatches the fit zoom in a layout effect on mount, before the first canvas paint, so the user never sees an unfitted grid. After that the user owns the zoom. The "Fit" button does the same as on open.
- The reducer is created **once per design**. The editor component is rendered with `key={design.id}`. After mount, the reducer owns the document: a later change in `loaderData` (for example, after a rename revalidates the loader) does **not** reset the grid. Only "Reload" in the conflict banner does (it navigates to the same URL with `?reload=<n>` and remounts).

### 3.8 Autosave: `app/lib/designer/save-payload.ts` (pure) and `use-autosave.ts` (browser)

```ts
// save-payload.ts
export type SavePayload = { revision: string; cols: number; rows: number; grid: string; mask: string | null;
  palette: ({ kind: "bead"; beadId: string; symbol: string } | { kind: "custom"; hex: string; label: string; symbol: string })[] };
export function toSavePayload(state: EditorState): SavePayload;
export const MAX_SAVE_BYTES: number;   // 60 * 1024: under the Worker's 64 KB cap with room for headers

// save-queue.ts (pure: no React, no timers, no window; `send` is passed in, so tests use a fake)
export type SaveSnapshot = { version: number; savedVersion: number; payload: () => SavePayload };
export type SendResult = { ok: true; revision: string } | { ok: false; reason: "conflict" | "error" | "offline" };
export type SaveQueue = {
  /**
   * Saves the newest snapshot.
   * - Nothing newer than savedVersion: resolves true and sends nothing.
   * - A save is already running: returns that save's promise (no second request). When it returns,
   *   one more save follows only if take() now has a newer version.
   * - Resolves true when everything up to the newest version is saved, false otherwise.
   * - After a conflict it sends nothing and resolves false until resume() is called.
   */
  flush(): Promise<boolean>;
  /** Ends the conflict pause ("Keep mine", after the reducer got `rebase`). */
  resume(): void;
};
export function createSaveQueue(opts: {
  take: () => SaveSnapshot;                                     // newest editor state
  send: (payload: SavePayload) => Promise<SendResult>;
  onResult: (r: SendResult & { version: number }) => void;      // the hook dispatches `saved` or sets the status
}): SaveQueue;

// leave-guard.ts (pure)
export type LeaveGuard = {
  /**
   * Call on every render where the blocker is "blocked", with that navigation's key.
   * The first call for a key runs flush(), then proceed() if it saved or askLeave() if it failed.
   * Later calls with the same key do nothing. That stops the double proceed() seen in probe R7.
   */
  blocked(key: string, run: { flush: () => Promise<boolean>; proceed: () => void; askLeave: () => void }): void;
  /**
   * Call when the blocker is no longer "blocked" (it went through, the user chose "Stay", or the editor unmounted).
   * A flush still running from before clear() is ignored when it ends: no proceed(), no dialog.
   * The next block is handled again, even one to the same place.
   */
  clear(): void;
};
export function createLeaveGuard(): LeaveGuard;

// use-autosave.ts (browser wiring: timers, online/offline events, fetch, the blocker, beforeunload, pagehide)
export function useAutosave(opts: {
  designId: string;
  state: EditorState;
  dispatch: (a: EditorAction) => void;
}): {
  status: "saved" | "pending" | "saving" | "error" | "conflict" | "offline";
  /** Same function for the life of the editor (it reads state through refs). */
  flush(): Promise<boolean>;
  /** Same function for the life of the editor. */
  overwrite(): Promise<void>;
};
```

How it works:
- **When.** 1.5 s after the last change, and at most 10 s after the first unsaved change while the user keeps painting. Never during a stroke; the stroke ends first.
- **How.** A plain `fetch("/designs/<id>/save", { method: "POST", headers: { "content-type": "application/json" }, body })`. Not a fetcher: a fetcher action makes React Router reload every loader on the page after each save, and its lifetime after unmount was the cause of two Phase 1 findings (retro §5.2). A plain `fetch` does neither.
- **One request at a time.** Every save goes through one `SaveQueue`, created once per editor. Timers, the blocker, `online` events and "Keep mine" all call `queue.flush()`. So two callers at the same moment share one request, and a flush with nothing new sends nothing. This is what makes a save safe to ask for twice.
- **Success** returns `{ revision }`. The hook dispatches `saved` with the version it sent. Changes made during the request stay dirty.
- **409 `conflict`**: the design changed elsewhere (another tab or device). Autosave pauses. A banner (§3.12) offers two choices:
  - "Reload": drop my changes and load the saved version.
  - "Keep mine" (`overwrite()`): fetch the current revision with `GET /designs/<id>/save` (§3.12), dispatch `rebase`, call `queue.resume()`, then `queue.flush()`.
- **Network error or 5xx**: status `error`, retry after 5 s, 15 s, 30 s, then every 30 s. `navigator.onLine === false`: status `offline`, retry on the `online` event.
- **Leaving the page.**
  - In-app navigation (links, and Back or Forward between pages of the app): `useBlocker` holds the navigation while the document is dirty. An effect calls `guard.blocked(key, { flush, proceed, askLeave })`. The `key` is `` `${n}:${createPath(blocker.location)}` ``, where `n` is a counter (a ref) that goes up each time the blocker turns "blocked". So the key names one blocked navigation, and does not depend on how React Router fills `location.key` (R19). When the blocker leaves "blocked", the effect calls `guard.clear()`. `proceed` checks that the blocker is still blocked on the same key before calling `blocker.proceed()`. If the flush fails, the "Leave without saving?" dialog asks.
  - Why both a guard and a stable `flush`: in probe R7, the blocker effect ran again when `flush` changed identity after the save, so `proceed()` ran twice, about 40 ms apart. A stable `flush` removes that cause. The guard makes any other re-run (a remount, React strict mode, a new dependency) harmless too.
  - Back that leaves the app (the design was opened from another site or a fresh tab): React Router cannot block it. Only `beforeunload` covers it.
  - Reload or closing the tab: `beforeunload` asks the browser's standard question while dirty. On `pagehide`, a last `fetch` with `keepalive: true` sends the payload if it is under 60 KB.
  - `beforeunload` and `keepalive` are browser behaviour that is still `unverified` (§7, R8, R9).
- **Size.** `toSavePayload` at the largest allowed design (30 000 cells, a mask, 62 custom colours with 80-character labels) must stay under `MAX_SAVE_BYTES`. A test builds that worst case (§6). This is why the grid is a string (§3.2). **Rev 4:** with the 2a mask format (one character per cell) a full mask came to 73 621 bytes. 2b packs 6 cells per character (§3.15.1): the same worst case is 48 621 bytes, 12 819 bytes under `MAX_SAVE_BYTES`.
- `MAX_SAVE_BYTES` is used in code only for the `pagehide` keepalive save (`use-autosave.ts:218`). A normal save is limited by the Worker's 64 KB cap (`DEFAULT_BODY_LIMIT`). The worst case fits both.

### 3.9 Service: `app/server/inventory/designs.ts`

Closure service, same pattern as `beadService`: `const own = eq(design.userId, userId)` on every query. Errors are `InventoryError`. Wired in `app/server/inventory/index.ts` as `designs: designService(db, userId)`.

```ts
export type PaletteView = PaletteEntry & {
  /** Current data of a bead entry's bead; null for a custom colour. */
  bead: { id: string; name: string; colorHex: string | null; code: string | null; sizeLabel: string | null;
          archived: boolean; geometry: BeadGeometry; stock: BeadStock | null } | null;
};
export type DesignDoc = Omit<Design, "palette" | "preview"> & { palette: PaletteView[] };
export type DesignSummary = Pick<Design, "id" | "name" | "stitch" | "beadSize" | "beadShape" | "cols" | "rows" | "collection" | "updatedAt"> & {
  preview: Preview;
  /** beadworkLengthMm + (claspMm ?? 0). Computed when the row is read, so a clasp change in settings shows at once. */
  finishedLengthMm: number;
};

export function designService(db: Db, userId: string) {
  return {
    /** Newest first. q matches name and collection (escapeLike). 2b: collection filter. */
    list(filter: DesignFilter): Promise<{ total: number; designs: DesignSummary[] }>;
    /** Distinct collections, for the 2b filter menu. */
    collections(): Promise<string[]>;
    get(id: string): Promise<DesignDoc | null>;
    /** Empty grid, empty palette, a new revision. Sizes come from the input (the browser used planSize); the server checks the limits. */
    create(input: DesignCreateInput): Promise<Design>;
    /** Replaces grid, mask, palette (and cols/rows for the 2b resize) if `input.revision` is still current. */
    save(id: string, input: DesignSaveInput): Promise<{ revision: string; updatedAt: Date }>;
    /** The current revision only, for "Keep mine". */
    revision(id: string): Promise<string | null>;
    /** name, collection, wristCm, easeCm, claspMm, cord. Does not change `revision`. */
    updateSettings(id: string, input: DesignSettingsInput): Promise<Design>;
    /** A copy with the given name, a new id and a new revision. */
    duplicate(id: string, name: string): Promise<Design>;
    remove(id: string): Promise<void>;
  };
}
```

**`save` step by step:**
1. Parse `input` with `designSaveSchema` (§3.11). It checks the grid alphabet, length = cols × rows, every index < palette length, the mask, at most 62 entries, unique `beadId`s and unique symbols.
2. Read the user's beads for the bead entries with `beads.getMany(ids)`. If any id is missing, throw `invalid` with field `palette`. This is the friendly check.
3. Build the stored palette. Bead entries get `hex`, `code`, `label` from the bead rows. Build the preview. Compute `beadwork_length_mm` with `designStats` (bead geometry from the `getMany` rows).
4. Write in **one** statement, with a new revision `next = crypto.randomUUID()`:

   ```sql
   UPDATE design SET grid = ?, mask = ?, palette = ?, preview = ?, cols = ?, rows = ?, beadwork_length_mm = ?, revision = :next, updated_at = ?
   WHERE id = :id AND user_id = :uid AND revision = :base
     AND NOT EXISTS (
       SELECT 1 FROM json_each(:palette) p
       WHERE json_extract(p.value, '$.kind') = 'bead'
         AND NOT EXISTS (SELECT 1 FROM bead b WHERE b.user_id = :uid AND b.id = json_extract(p.value, '$.beadId'))
     )
   RETURNING revision, updated_at
   ```

   Written with Drizzle `db.update(...).set(...).where(and(own, eq(design.id, id), eq(design.revision, base), sql\`not exists (...)\`)).returning(...).get()`. The palette JSON is bound once as a parameter. Ownership of every bead is checked **by the database, in the same statement as the write**. So a bead deleted between step 2 and step 4 cannot end up in the palette. **Probed (R1):** this exact Drizzle form binds and filters ("R1: the same statement written with Drizzle …"), it writes for own beads and writes nothing for a missing bead, another user's bead, or an id that is only a prefix of an owned id.
5. No row returned (`.returning().get()` gives `undefined`, not an error; **probed**, "R3: the Drizzle form (.returning()) gives [] and (.returning().get()) gives undefined"): read the design again to say why. Missing → `not_found`. Revision differs → `conflict`. Otherwise a bead disappeared → `invalid` (field `palette`).

**Concurrency.** "Only one save per revision wins" is enforced by `revision = :base` in the `WHERE` of a single statement. D1 runs statements one at a time, so of two saves with the same base, the second matches no row and gets `conflict`. **Probed locally (R2):** "R2: two conditional UPDATEs with the same `revision = ?` run through Promise.allSettled: one changes a row, the other changes none".

**`get`** parses `palette`, loads the beads with `beads.getMany`, and returns each bead entry with the bead's **current** name, colour and code (falling back to the stored copies if the bead is somehow missing). Archived beads show normally, with `archived: true`.

**`create`** checks `cols × rows` ≤ 30 000, `cols` = 1 for stringing, and the bead key. It stores `grid = ".".repeat(cols * rows)`, `palette = []`, the preview of an empty grid, `beadwork_length_mm` from `designStats` on the empty grid (loom: rows × D; stringing: 0), and a new revision.

**`list`** selects `beadwork_length_mm` and `clasp_mm` and returns `finishedLengthMm` = their sum (clasp null counts as 0). It never reads `grid`.

**`duplicate`** copies grid, mask, palette, preview and settings, with a new id and revision. It needs no bead check: the source design references the same beads, and those beads cannot be deleted while it does (§3.10). Follow-up F4 (§4, 2b) reopens this.

**`remove`** deletes the design. Nothing references designs.

Error codes: `InventoryError` in `items.ts` gets `"in_use"` and `"conflict"` added to its union.

### 3.10 Bead changes in `app/server/inventory/beads.ts` (P1 §3.10 contract)

```ts
/** Beads of this user with these ids, with stock and geometry (one query; ids ≤ 62, so at most 63 bound parameters, under D1's 100; §7 R4). Missing ids are left out. */
getMany(ids: string[]): Promise<BeadWithStock[]>;
/** How many of the user's designs use this bead, and up to 5 of their names (for the delete dialog). */
usage(id: string): Promise<{ count: number; names: string[] }>;
/** Now refuses with InventoryError("in_use") when one of the user's designs uses the bead. */
remove(id: string): Promise<void>;
```

**`remove`** becomes one conditional statement:

```sql
DELETE FROM bead
WHERE id = :id AND user_id = :uid
  AND NOT EXISTS (
    SELECT 1 FROM design d, json_each(d.palette) p
    WHERE d.user_id = :uid AND json_extract(p.value, '$.beadId') = bead.id
  )
RETURNING image_key
```

- Nothing deleted: if the bead exists, throw `in_use` ("This bead is used in N designs. Archive it instead."). Otherwise `not_found`.
- The R2 image is deleted only after the row is gone, as today.
- The match is exact equality on `$.beadId`, never `LIKE`, so a bead whose id is a prefix of another's does not count (near-miss test in §6).
- Only the user's own designs count.
- **Probed (R1):** "R1: json_each over a column (design.palette) in a correlated NOT EXISTS works in a DELETE", "R1: the DELETE check matches $.beadId exactly …", "R1: only the user's own designs block the DELETE …", "R1: the DELETE never removes another user's bead". A save and a delete of the same bead at once never both succeed: "R2: a save that adds a bead and a delete of that bead at once: never both succeed" (local D1).

**`usage`** runs the same `json_each` join with `count(*)` and the first 5 names, ordered by `updated_at desc` (shape probed: "R1: usage() shape: json_each join with count(*) over the user's designs").

**Routes.**
- `/catalog/:id` loader adds `usage: { count, names }`.
- The `delete` intent maps `in_use` to status 409 `{ error: "in_use" }`. Today every `InventoryError` except `not_found` gives 400.
- The view (`bead-detail-view.tsx`): when `usage.count > 0`, the "Delete" button opens a dialog that says the bead is used in N designs, lists up to 5 names, and offers **"Archive"** (primary) and "Cancel". There is no delete button in that dialog. When the count is 0, the current dialog stays.
- The server still refuses a hand-made `intent=delete` POST.

**Archived beads in the palette.** The bead picker hides archived beads unless the user turns on "Show archived" (same flag as `/catalog`). A palette entry whose bead is archived keeps working and shows an "Archived" badge.

### 3.11 Schemas (`app/lib/schemas.ts`)

Each schema lists only fields a user may set. Server-owned fields (`id`, `userId`, `revision` as stored, `preview`, `palette` copies `hex`/`code`/`label` of bead entries, timestamps) are not in any input schema. zod objects strip unknown keys, and the service builds its own `set(...)` values field by field, never from a spread of the input.

**`designCreateSchema`** (form on `/designs/new`):

| Field | Rule | Who sets it |
|---|---|---|
| `name` | trimmed, 1–120 | user |
| `stitch` | `z.enum(DESIGN_STITCHES)` | user |
| `bead` | `z.enum(DESIGN_BEAD_KEYS)` (§3.6) | user |
| `cols` | int 1–150; must be 1 for stringing | user (from the size plan) |
| `rows` | int 1–1000; cols × rows ≤ 30 000 | user (from the size plan) |
| `wristCm` | `optPositive(40)` | user |
| `easeCm` | `optNumber()` ≤ 10 | user |
| `claspMm` | `optNumber()` ≤ 100 | user |
| `cord` | `optEnum(CORDS)`; null for loom | user |
| `collection` | `optText(80)` | user |

**`designSaveSchema`** (JSON body of `/designs/:id/save`):

| Field | Rule | Who sets it |
|---|---|---|
| `revision` | string, 1–64: the revision the browser started from | user (echo of a server value; only compared) |
| `cols`, `rows` | as above | user (2a: must equal the stored values; 2b: resize) |
| `grid` | string, length = cols × rows, only `.0-9A-Za-z`, each index < palette length | user |
| `mask` | null, or (rev 4) a string of at most 5 000 characters from `A–Z a–z 0–9 - _`, with length `ceil(cols × rows / 6)` and no bit set past the last cell (§3.15.1) | user (2a: must be null) |
| `palette` | array, 0–62 items; each item is `{ kind: "bead", beadId: string ≤ 64, symbol }` or `{ kind: "custom", hex: /^#[0-9a-fA-F]{6}$/ (stored lowercase), label: 1–80 chars, symbol }`; `symbol` ∈ `SYMBOLS`; no two items with the same `beadId`; no two with the same symbol | user |

`superRefine` does the cross-field checks (length, index range, uniqueness). In 2a, the service refuses `cols`/`rows` that differ from the stored ones and a non-null mask with `invalid`. 2b lifts both (§3.15.4).

**`designSettingsSchema`**: `name`, `collection`, `wristCm`, `easeCm`, `claspMm`, `cord`, as in the create schema. All optional (`.partial()`). An update with no fields left returns the current row without calling `set({})` (Phase 1's "No values to set" crash).

**`designFilterSchema`**: `q` (`optText(100)`), `collection` (`optText(80)`, 2b), `limit` 1–100 (default 24), `offset`.

### 3.12 Routes and UI

Register in `app/routes.ts` inside the `app-layout` layout, after the catalog routes:

```ts
route("designs", "routes/designs.tsx"),
route("designs/new", "routes/design-new.tsx"),
route("designs/bead-picker", "routes/design-bead-picker.ts"),
route("designs/:id", "routes/design.tsx"),
route("designs/:id/save", "routes/design-save.ts"),
```

Body size: `designs` is not in `UPLOAD_ROUTES` (`app/server/body-limit.ts`), so every `/designs/...` POST keeps the 64 KB cap. The save payload is built to fit under it (§3.8). If a later phase adds an upload under `/designs/:id`, it must add `designs` with `reserved: ["new", "bead-picker"]`.

**`/designs`** (`routes/designs.tsx`)
- Loader: `designFilterSchema.safeParse(searchParams)`, `designs.list`; 2b also `designs.collections()`.
- Header: title, count, "New design".
- Cards: the preview drawn as a small SVG (from `Preview`, no full grid; §3.13), name, stitch, bead size, "cols × rows", finished length (`finishedLengthMm` from the summary, shown in cm with "≈"), updated date (with `useFormatDate`, the Phase 1 time-zone fix).
- Card menu: Open, Duplicate, Delete (confirm). Action intents `duplicate` (`id`, `name` = translated "{{name}} (copy)") and `delete` (`id`). Unknown intent → 400.
- Search box (`?q=`). "Show more" raises `limit`. 2b: collection filter.
- Empty state: short text and "New design".

**`/designs/new`** (`routes/design-new.tsx`)
- Form: name; stitch (two large choices: loom, stringing); bead (the `DESIGN_BEADS` list); for stringing, cord (wire / elastic, which changes the ease and clasp defaults); size mode tabs "By wrist" and "By bead count".
  - By wrist: wrist cm, ease cm, clasp mm, and for loom a width in mm or a column count.
  - By count: columns (loom only) and rows.
- A live summary from `planSize`: "cols × rows · ≈ finished length · ≈ width", or the `problem` message with the create button disabled.
- Action `create`: `designCreateSchema`, `designs.create`, redirect to `/designs/:id`. Polish decimal commas are accepted ("16,5").

**`/designs/bead-picker`** (`routes/design-bead-picker.ts`, GET only, like `catalog-link-candidates.ts`)
- `?q=&size=&showArchived=` → `beads.search` with `limit: 40`. Returns `BeadWithStock[]` trimmed to what the picker shows (id, name, code, colorHex, imageKey, sizeLabel, archived, stock, beadsPerGram).
- Scoped by the signed-in user, like every service call.
- **The picker dialog calls it with `useFetcher().load(url)`**, 250 ms after the user stops typing or changes a filter. A fetcher GET does not reload the page's loaders, so the editor is not disturbed. The dialog shows the last results while a new search runs.

**`/designs/:id`** (`routes/design.tsx`): the editor
- Loader: `designs.get` (404 if null). Returns the `DesignDoc`, the design geometry (`beadW`, `beadH` from `resolveGeometry`), and `sizes`: the user's bead sizes from the existing `beads.facets()` (normalised, archived beads included, so "Show archived" has its sizes too). The picker's size filter offers "All sizes" plus `sizes`, and starts on the design's size. If the design's size is not in `sizes` (the user has no beads of that size yet), it is still offered, so the default always exists.
- Action intents (form posts through fetchers): `settings` (`designSettingsSchema`), `duplicate` (redirect to the copy), `delete` (confirm, redirect to `/designs`). Unknown → 400. `InventoryError` mapping: `not_found` 404, `conflict` and `in_use` 409, others 400.
- Component: `<DesignEditor key={design.id} design={...} />` (§3.7).

**`/designs/:id/save`** (`routes/design-save.ts`, resource route, no UI)
- `action` (POST only):
  1. `requireUser` first.
  2. `content-type` must be `application/json`; otherwise 415. This is the cross-site request guard: a JSON POST from another origin needs a CORS preflight, and the Worker sends CORS headers only for `/mcp` and `/.well-known` (`workers/app.ts`).
  3. Read `request.json()`. A body that is not JSON → 400.
  4. `designs.save`. Returns `{ revision, updatedAt }`. `conflict` → 409, `not_found` → 404, `invalid` or `ZodError` → 400 `{ error, field? }`.
- `loader` (GET): `{ revision }` from `designs.revision(id)`, for "Keep mine". 404 if missing.

**Editor layout** (designer specifies; the components live in `app/components/designer/`):

| Area | 2a | 2b adds |
|---|---|---|
| Top bar | back to `/designs`, name (click to rename in the settings dialog), autosave status, undo, redo, zoom −/+/fit (at `lg` and up; below `lg`, Fit is in the menu), menu: Settings, Duplicate, Delete | view toggle colour/symbol, shortcuts help |
| Tool rail (left at `lg` and up; bottom bar below `lg`) | pencil, eraser; below `lg` the bottom bar also has "Palette" and "Materials" buttons that open the bottom sheet | fill, eyedropper, line, rectangle, ellipse, gradient, select, hand (pan), mask, mirror H/V toggles, repeat |
| Canvas (centre) | `<canvas>` in its own scroll area (§3.13), fitted to width on open | pinch zoom, two-finger pan, selection outline, masked-cell hatching, keyboard cell cursor |
| Side panel (right at `lg` and up; a **bottom sheet** below `lg`) | tabs Palette and Materials (the stats) | symbol editing |

**Palette panel (2a).** A list of entries: swatch, symbol, label, code, "Archived" badge, a "different bead size" hint when the bead's `sizeLabel` (normalised) differs from the design's, a count, and a remove button (with confirm if count > 0). The active colour is highlighted. "Add bead" opens a dialog with the bead picker: search, size filter (see the loader above), "Show archived", swatches, stock badges. "Custom colour" opens a colour input and a label field. The counts come from the deferred document (§3.13, "React work per pointer move").

**Stats panel (2a), "Materials" in the UI.** From `designStats`, computed from `useDeferredValue(state.doc)`, so counting 30 000 cells never delays the next painted bead. Shows rows × cols, finished length and width (≈), beadwork length, total beads, ≈ grams; per colour: count, ≈ grams, stock, and a "short" badge; thread: loom warps (count × length) and weft, or wire/elastic length. Every estimate shows "≈". Unknown beads per gram shows "–" with a hint.

**Autosave status** (top bar): "Saved", "Saving…", "Unsaved changes", "Offline – will save when back online", "Couldn't save – retrying", "Changed elsewhere" (with the conflict banner). Below `sm` (640 px) the calm states (saved, saving, unsaved) show only their icon. Their text stays in the DOM for screen readers (`sr-only`) and as a tooltip (`title`). The problem states (offline, error, changed elsewhere) always show their text.

**Conflict banner.** A shadcn `Alert` over the top of the canvas area, not a modal dialog. The user can still see and paint their grid before choosing; anything painted meanwhile is kept for "Keep mine". Autosave stays paused until they choose.

**Sidebar.** `NAV_GROUPS` Studio group: Catalog, then **Designs** (`/designs`, a lucide icon chosen by the designer, for example `GridIcon`). It is active for `/designs/*` (with `startsWith`, like Catalog).

**App header.** Remove the vertical `Separator` right after `SidebarTrigger` in `app-layout.tsx`. Nothing follows it in the header (the next group is pushed to the right with `ml-auto`), so it shows as a stray line on every page.

**Smoke notes from the prototype (decided).**

| Note | Decision |
|---|---|
| At 375 px the save status shows an icon only | Intended for the calm states, as above. The problem states keep their text. A38 checks both |
| Palette letters skip "I" | Intended (§3.5: I, O, l and o look like 1 and 0 on a printed chart) |
| A stray vertical line next to the sidebar toggle | Not intended. Fixed in 2a (App header, above). A37 |

**UI states** (designer specifies, tester smoke-checks):

| State | Behaviour |
|---|---|
| No designs | `Empty` with "New design" |
| Empty palette | Pencil disabled with a hint "Add a colour first"; Palette tab open |
| Size problem on `/designs/new` | Message under the summary; create disabled |
| Saving | Status text only; painting is never blocked |
| Conflict | Banner (not a dialog) with "Reload" and "Keep mine"; autosave paused; painting still works |
| Offline / error | Status text; automatic retry |
| Leaving with unsaved changes | Saves first (one request); if that fails, "Leave without saving?" dialog |
| Bead in use | Delete dialog lists designs and offers Archive |
| Below `lg` (2a) | Tools, Palette and Materials buttons in a bottom bar; palette and materials in a bottom sheet |
| 375 px (2a) | As "below `lg`", plus: no horizontal page scroll; the canvas scrolls inside its own frame; tap targets ≥ 44 px; one-finger drag paints; save status icon-only when calm |
| 375 px (2b) | Pinch zoom and two-finger pan; hand tool |
| Dark mode | Empty cells, grid lines and bead outlines from theme tokens, read by the canvas (§3.13); every bead has a thin outline so black and white beads stay visible; switching theme repaints the open canvas |
| Reduced motion | No zoom animation |

### 3.13 Canvas rendering (`app/components/designer/grid-canvas.tsx`)

**Why a canvas.** Rev 1 drew the grid as SVG, one `<path>` per colour. Probe R10 measured it on a production build with a 150 × 200 grid and 12 colours:

| Measure | Result | Budget |
|---|---|---|
| Pointer-move handler p95, 4× CPU slowdown | 50–61 ms | 16 ms |
| Handler + render p95, 4× CPU | 90–104 ms | 16 ms |
| Frame p95, no slowdown | 23–26 ms | 16 ms |

The cause: every pointer move rebuilt the path data of the colours it touched, and the background colour alone has 8 000–11 000 cells. So rev 2 draws the grid on a `<canvas>` (rev 1's planned fallback). Each pointer move paints only the cells that changed.

**Props.** The same as the prototype's `GridCanvasProps`, minus `colorRevs` (it only told SVG which paths to rebuild), plus `summary` for screen readers:

```ts
export type GridCanvasProps = {
  layout: StitchLayout;
  shape: "round" | "cylinder";
  /** Palette index per cell, -1 empty. A new array after every change; never changed in place. */
  cells: Int8Array;
  /** Hex per palette index. */
  colors: string[];
  /** Zoom: CSS px per mm. */
  pxPerMm: number;
  /** A guide line every n cells (loom). Default 10. */
  guideEvery?: number;
  /** Empty palette: pointer input is ignored. */
  disabled?: boolean;
  onStroke: (phase: "start" | "move" | "end", cell: number) => void;
  /** Accessible name, e.g. "Bead grid, 13 columns by 128 rows". */
  label: string;
  /** Accessible summary, e.g. "1 204 beads in 5 colours, 460 empty cells". From the deferred stats. */
  summary: string;
  className?: string;
};
```

2b adds props for the mask, the colour/symbol view, the selection and the keyboard cell cursor. The component keeps everything else inside. **Rev 4:** the exact 2b props and drawing rules are in §3.15.5. As built, the props also include `ref` (the scrolling frame, read by "Fit"), and `StrokePhase` is exported from `grid-canvas.tsx`.

**Structure.**
- A scroll container (the "canvas frame"). Inside it, an element the size of the whole drawing, marked `data-grid-drawing`. It gives the scroll bars their range, and the perf script uses its box to find cells.
- One `<canvas>` the size of the **visible part** of the frame, held in place with `position: sticky`. It draws only the cells you can see.
- A second canvas on top of it for guide lines (and in 2b: selection, mask hatching, cell cursor). So painting a bead never means redrawing guide lines.
- Why not one canvas the size of the whole drawing: at `MAX_ZOOM` a 150 × 200 design is about 12 500 × 20 500 CSS px. Times a device pixel ratio of 3, that is far over what browsers allow for one canvas (R16). A canvas the size of the frame never gets near those limits.

**`app/lib/designer/canvas-view.ts`** (pure; holds all the maths, so the component stays thin and the maths is tested in workerd):

```ts
export const MIN_ZOOM = 1;    // CSS px per mm
export const MAX_ZOOM = 64;
export const FIT_BEAD_PX = 28;        // fit never makes a bead wider than this many CSS px with a mouse
export const FIT_BEAD_PX_TOUCH = 44;  // the same cap on a touch screen (`(pointer: coarse)`): a comfortable finger target
export const FRAME_PAD = 24;  // CSS px around the drawing

export type View = {
  pxPerMm: number;
  dpr: number;                          // window.devicePixelRatio
  scrollLeft: number; scrollTop: number;
  frameWidth: number; frameHeight: number;  // CSS px of the visible part
};

/** Zoom that fits the drawing's width (plus FRAME_PAD on both sides) in the frame, but never so far in that
 *  a bead (`beadWidthMm` wide) is more than `maxBeadPx` CSS px wide. Clamped to MIN_ZOOM..MAX_ZOOM.
 *  The caller passes FIT_BEAD_PX or FIT_BEAD_PX_TOUCH as `maxBeadPx`. */
export function fitZoom(layoutWidthMm: number, frameWidthPx: number, beadWidthMm: number, maxBeadPx: number): number;
/** Canvas backing size in device pixels: round(frame size × dpr). */
export function backingSize(view: View): { width: number; height: number };
/** Cell under a point given in CSS px from the drawing's top-left corner; -1 in the padding or outside. */
export function pointToCell(layout: StitchLayout, view: View, x: number, y: number): number;
/** Cell box in device pixels on the visible canvas, with edges snapped to whole pixels.
 *  Neighbours share an edge exactly: no gaps, no overlaps, at any dpr and zoom. */
export function cellRect(layout: StitchLayout, view: View, i: number): { x: number; y: number; w: number; h: number };
/** Cells whose box touches the visible area, including those only partly visible. */
export function visibleCells(layout: StitchLayout, view: View): Int32Array;
// 2b adds: cursorStep(layout, cell, "up" | "down" | "left" | "right"): number  (the keyboard cell cursor; rules in §3.15.2)
// As built in 2a, also exported: clampZoom, drawingSize, visibleRectMm. StitchLayout also has cellsIn(x0, y0, x1, y1).
```

**Painting.**
- **Pointer move: changed cells only.** When `cells` changes, the component compares it with its own copy of what it last painted (30 000 byte comparisons, well under a millisecond) and repaints only the cells that differ and are visible. A pointer move paints 1–3 cells. The same path handles undo, redo and removing a colour, with no extra prop.
- **Full redraw of the visible cells** happens on: load, zoom, frame resize (`ResizeObserver`), device pixel ratio change, theme change, a change to `colors`, and scroll. Scroll redraws run at most once per animation frame. Never during a stroke unless the user scrolls while drawing.
- If scrolling misses the budget (A29), the known next step is to copy the pixels already drawn by the scroll offset and draw only the newly exposed strip.
- **How a bead is drawn.** A rounded rectangle inset by 6 % of the short side (round beads: corner radius 45 % of the short side; cylinders: 14 %), filled with its colour, with a 1-device-pixel outline in `--swatch-edge`, so black and white beads stay visible in both themes. Empty cells use `--bead-empty` with no outline. Each colour is drawn once into a small off-screen canvas ("sprite") at the current cell size and pixel ratio, then stamped with `drawImage` at the snapped positions from `cellRect`. Sprites are rebuilt on zoom, pixel ratio, theme or colour change.

**Device pixel ratio.** The canvas backing store is `backingSize(view)`; its CSS size is the frame size. The drawing context is scaled so one unit is one device pixel, and every edge comes from `cellRect`, so beads are sharp at ratios 1, 1.25, 2 and 3. The component listens for ratio changes with `matchMedia("(resolution: <dpr>dppx)")`, which fires when the window moves to another screen or the browser zoom changes, and then redraws (R17). As built, it also checks the ratio on window `resize`, on frame resize, on scroll and on paint, because neither event is sure to fire every time.

**Hit-testing.** All in CSS pixels, so the pixel ratio plays no part. On `pointerdown` the component reads the drawing element's `getBoundingClientRect()` once, and reads it again only if the frame scrolls during the stroke. Each point becomes `pointToCell(layout, view, clientX − rect.left, clientY − rect.top)`. The rest is as probe R11 confirmed: `setPointerCapture` on `pointerdown`, `getCoalescedEvents()` when the browser has it (feature-detect), `touch-action: none` on the canvas so one finger paints instead of scrolling. 2a pans with the scroll bars or two-finger trackpad scroll; 2b adds the hand tool and pinch.

**Colours from CSS variables.** `app/lib/designer/canvas-colors.ts` (pure):

```ts
/** Any colour the tokens use (oklch with or without alpha, hex, rgb) as an "rgb(…)"/"rgba(…)" string a canvas accepts.
 *  Unknown input gives `fallback`; never throws. */
export function toCanvasColor(css: string, fallback: string): string;
export type CanvasTokens = { beadEmpty: string; guide: string; edge: string };
/** Reads --bead-empty, --canvas-guide and --swatch-edge from a computed style and converts them. */
export function readCanvasTokens(style: Pick<CSSStyleDeclaration, "getPropertyValue">): CanvasTokens;
```

The tokens in `app/app.css` are `oklch(...)` values. Converting them in JS means the design does not depend on whether a browser's canvas accepts `oklch` strings. The component reads the tokens from `getComputedStyle(frame)` on mount, and again when the `class` attribute of `<html>` changes (`MutationObserver`; the theme switcher in `app/components/preferences.tsx` toggles `dark` there), then redraws everything.

**Accessibility.** A canvas has no cells in the DOM, so:
- The canvas has `role="img"`, `aria-label` = `label`, and `aria-describedby` pointing to a visually hidden element holding `summary`. The summary updates as you paint, but it is not a live region, so a screen reader does not read it on every stroke.
- The canvas frame is focusable (`tabIndex={0}`), has `role="region"` and an `aria-label` ("Bead grid"), and shows the same focus ring as other controls (`focus-visible:ring-3 ring-ring/50`). Arrow keys and Page Up/Down scroll it (native scrolling). **2b changes this:** arrow keys move the cell cursor, and Page Up/Down, Home and End still scroll (§3.15.6). The role may become `application` (R23).
- Painting from the keyboard comes in 2b (the cell cursor, §2). Every other editor action (tools, palette, undo, zoom, settings) is a normal button in 2a.
- Labels and symbols elsewhere are React text nodes. No `dangerouslySetInnerHTML` anywhere in the designer.

**React work per pointer move.** Painting must not wait on the rest of the editor:
- `GridCanvas` is wrapped in `memo`; its canvas paint runs in a layout effect when `cells` changes.
- The stats panel, the palette counts and the canvas `summary` read `useDeferredValue(state.doc)`, so React can skip them while a stroke runs.
- If A29 still fails with this, the next step is to keep the stroke out of React state while drawing (paint straight onto the canvas, dispatch the whole stroke once on `pointerup`). That keeps `ToolOp` and the reducer unchanged.

**Previews stay SVG.** `/designs` cards and other small previews (`design-preview.tsx`) draw the ≤ 48 × 48 `Preview` as SVG. They group cells into one `<path>` per colour, so a card has at most about 63 elements. (The prototype draws one `<rect>` per cell: up to 2 304 per card, about 55 000 elements for a page of 24 cards.)

**Measuring hooks.** The prototype's `probe.ts` becomes `app/components/designer/perf-probe.ts` and stays in the product. It is active only with `?probe=1`. It keeps timings, painted-cell counts and full-redraw counts in memory and exposes them on `window.__designerProbe`. It sends nothing anywhere. In probe mode, `onStroke` dispatches inside `flushSync`, so the handler time includes React's render and commit and the canvas paint. A29 and the 2b re-probe use it.

### 3.14 i18n keys (`app/locales/{en,pl}/translation.ts`)

The designer's prototype already uses more keys than this list (for example `designs.editor.more`, `designs.editor.zoomLevel`, `designs.save.conflictTitle`, `designs.palette.allSizes`). For 2a, the prototype's key names are the source; this list gives the groups and the keys rev 2 adds.

- Rev 2 adds: `designs.editor.gridRegion` ("Bead grid", the frame's name), `designs.editor.gridSummary` (`{{beads}}` beads in `{{colors}}` colours, `{{empty}}` empty cells; plural on `beads`), `designs.editor.materials` (the tab and button name for the stats panel). **As built:** the stats tab is `designs.editor.stats` ("Materials"), and plural counts use `{{number}}` (formatted). 2b keys: §3.15.8.
- `nav.designs`.
- `designs.list`: `title`, `description`, `count` (plural), `new`, `searchPlaceholder`, `empty.title`, `empty.description`, `showMore`, `open`, `duplicate`, `copyName` (`{{name}} (copy)`), `delete`, `deleteConfirm`, `deleteDescription`, `updated`, `size` (`{{cols}} × {{rows}}`), 2b: `allCollections`.
- `designs.stitch.loom`, `.stringing` (and `.peyote`, `.brick` for later; P1 §3.11 terms: "tkanie na krośnie", "nawlekanie", "ścieg peyote", brick still open, §9).
- `designs.bead.<key>` for each `DESIGN_BEADS` key.
- `designs.new`: `title`, `name`, `stitch`, `bead`, `cord`, `cordWire`, `cordElastic`, `byWrist`, `byCount`, `wrist`, `ease`, `clasp`, `width`, `cols`, `rows`, `summary`, `create`, `problems.too_long`, `.too_wide`, `.too_big`, `.too_small`.
- `designs.editor`: `tools.pencil`, `tools.eraser` (2b: `fill`, `eyedropper`, `line`, `rect`, `ellipse`, `gradient`, `select`, `hand`, `mask`, `mirrorH`, `mirrorV`, `repeat`, `copy`, `paste`), `undo`, `redo`, `zoomIn`, `zoomOut`, `zoomFit`, `settings`, `addColorFirst`, 2b: `viewColor`, `viewSymbol`, `shortcuts`, `resize`.
- `designs.palette`: `title`, `addBead`, `addCustom`, `remove`, `removeConfirm` (plural count), `archived`, `otherSize`, `full` ("62 colours is the maximum"), `alreadyAdded`, `pickerSearch`, `showArchived`, `customLabel`, `customHex`, `noColor`.
- `designs.stats`: `title`, `dimensions`, `finishedLength`, `beadworkLength`, `width`, `totalBeads`, `grams`, `perColor`, `inStock`, `short`, `unknown`, `thread`, `warps` (`{{count}} × ≈ {{each}} cm`), `weft`, `wire`, `elastic`, `approx`.
- `designs.save`: `saved`, `saving`, `unsaved`, `offline`, `error`, `conflict`, `conflictDescription`, `reload`, `keepMine`, `leaveTitle`, `leaveDescription`, `leave`, `stay`.
- `designs.settings`: `title`, `name`, `collection`, `wrist`, `ease`, `clasp`, `cord`, `save`.
- `catalog.actions.inUseTitle`, `inUseDescription` (plural `{{count}}`), `inUseArchive`. `errors.in_use`, `errors.conflict` if the shared error block is used.

Polish terms to settle with content-i18n: the name of the section ("Projekty" is the default; "Wzory" is the other option), "warp" and "weft" ("nici osnowy", "nić wątku"), "ease" ("luz"), "clasp" ("zapięcie"), "wire" ("linka jubilerska"), "elastic" ("gumka"), "mask" ("blokada"). Grams and lengths always with "≈".

## 4. Steps

Owner letters: see §4 in the 2b part.

### 2a

**All 2a steps are done.** The verifier gave PASS on loop 2 (2026-12-03). Open items left by 2a are in "Follow-ups left by 2a" (§4, 2b).

| # | Step | Files | Owner | Depends on |
|---|---|---|---|---|
| 2a.0a | **Done.** Probes R1–R4 and R13 as tests: 24 pass. R4 is local only (A28 covers production) | `test/d1-probes.test.ts` | T | – |
| 2a.0b | **Done.** Prototype on mock data. R10 failed (SVG too slow, §3.13); R7 passed with the double `proceed()` bug (§3.8); R11 passed in Chrome touch emulation | `app/components/designer/*` (prototype), `e2e/designer-probes/*` | D, T | – |
| 2a.1 ∥ | **Done.** Schema: `design` table (with `beadwork_length_mm`), indexes, types; domain constants. `db:generate`; read the SQL against §3.1 | `app/server/db/schema.ts`, `app/lib/domain.ts`, `migrations/0002_*.sql`, `migrations/meta/*` | I | – |
| 2a.2 ∥ | **Done.** Pure modules: grid, layout, pattern (pencil, eraser, `cellsBetween`), palette, sizing, thread, stats, preview | `app/lib/beading/{grid,layout,pattern,palette,sizing,thread,stats,preview}.ts` | I | – |
| 2a.2b ∥ | **Done.** Pure canvas helpers: `canvas-view.ts`, `canvas-colors.ts` (§3.13) | `app/lib/designer/{canvas-view,canvas-colors}.ts` | I | interface of `layout.ts` (§3.3) |
| 2a.3 ∥ | **Done.** Pure tests from §6 (red first) | `test/beading-grid.test.ts`, `test/beading-layout.test.ts`, `test/beading-pattern.test.ts`, `test/beading-sizing.test.ts`, `test/beading-stats.test.ts`, `test/designer-canvas-view.test.ts`, `test/designer-canvas-colors.test.ts` | T | interfaces §3.2–3.6, §3.13 |
| 2a.4 | **Done.** (Runs after 2a.4a, at the same time as the tester's 2a.4b. Same owner, and both change `design-editor.tsx`.) UI spec and presentational components on mock data: list cards (preview with one path per colour), new-design form, editor shell, tool rail and bottom bar, bottom sheet below `lg`, palette panel and bead picker dialog (fetcher, sizes), stats panel ("Materials"), autosave status and conflict banner, leave dialog, bead-in-use dialog, sidebar entry, removing the header separator. Update the handover list the way P1 §3.8 did | `app/components/designer/*.tsx` (not `grid-canvas.tsx`), `app/components/catalog/bead-detail-view.tsx`, `app/routes/app-layout.tsx` | D | 2a.4a |
| 2a.4a | **Done.** **Canvas renderer** (§3.13): `grid-canvas.tsx` on `<canvas>` with the same props as the prototype minus `colorRevs`, plus `summary`; sticky visible-area canvas and guide overlay; changed-cell painting; sprites; DPR; tokens; accessibility; fit on open; `perf-probe.ts` with painted-cell and full-redraw counts. Built on the prototype route and mock data | `app/components/designer/grid-canvas.tsx`, `app/components/designer/perf-probe.ts`, `app/components/designer/design-editor.tsx` (prototype) | D | 2a.2b |
| 2a.4b | **Done.** **R10 re-probe.** Update `r10-perf-prod.js` for the canvas (find cells from `[data-grid-drawing]`; read painted-cell and full-redraw counts; add a scroll run). Run it on a production build of the prototype, at 1280 × 800 and 375 × 812, 4× CPU slowdown. Report every A29 number to the chief | `e2e/designer-probes/r10-perf-prod.js` | T | 2a.4a |
| 2a.4c | **Done: passed.** **Gate on R10.** Every A29 number within budget → go on. Any miss → stop: no editor wiring (2a.10). The chief takes the numbers and the next steps in §3.13 to the user | – | Ch | 2a.4b |
| 2a.5 | **Done.** Schemas | `app/lib/schemas.ts` | I | 2a.1, 2a.2 |
| 2a.6 | **Done.** Service: `designs.ts` (with `beadwork_length_mm` and `finishedLengthMm`); `beads.getMany`, `beads.usage`, `beads.remove` with `in_use`; `InventoryError` codes; wiring | `app/server/inventory/{designs,beads,items,index}.ts` | I | 2a.5 |
| 2a.7 ∥ | **Done.** Service tests | `test/designs.test.ts`, `test/beads.test.ts` (new `describe`) | T | interface §3.9–3.10; run after 2a.6 |
| 2a.8 | **Done.** Editor state (with `rebase` and zoom clamps), save payload, save queue, leave guard, `useAutosave` (stable `flush` and `overwrite`) | `app/lib/designer/{editor-state,save-payload,save-queue,leave-guard,use-autosave}.ts` | I | 2a.2 |
| 2a.9 ∥ | **Done.** Editor state, payload, save queue and leave guard tests | `test/designer-editor-state.test.ts`, `test/designer-save-payload.test.ts`, `test/designer-save-queue.test.ts`, `test/designer-leave-guard.test.ts` | T | interface §3.7–3.8 |
| 2a.10 | **Done.** Routes, route config, sidebar, bead delete dialog wiring, editor loader `sizes`, en keys plus a first pl draft. Wire the real editor to the reducer, `useAutosave` and the canvas from 2a.4a. Delete the prototype-only files (`mock-data.ts`, `prototype-lib.ts`, `use-prototype-editor.ts`, the scratch probe route); keep `perf-probe.ts` | `app/routes/{designs,design-new,design,catalog-bead}.tsx`, `app/routes/{design-bead-picker,design-save}.ts`, `app/routes.ts`, `app/routes/app-layout.tsx`, `app/components/designer/*`, `app/locales/{en,pl}/translation.ts` | I | 2a.4, 2a.4c, 2a.6, 2a.8 |
| 2a.11 ∥ | **Done.** Route tests | `test/design-routes.test.ts`, `test/catalog-routes.test.ts` (in_use), `test/body-limit.test.ts` (designs paths) | T | 2a.10 |
| 2a.12 | **Done.** Copy pass (en and pl), terms in §3.14 | `app/locales/{en,pl}/translation.ts` | C | 2a.10 |
| 2a.13 ∥ | **Done.** Security review (§7, "For the security-auditor") | read-only | S | 2a.10 |
| 2a.14 | **Done.** Sync run: full `typecheck` and `test` | – | Ch | 2a.11, 2a.12, 2a.13 fixes |
| 2a.15 | **Done.** Smoke run of `e2e/designer-2a.smoke.md` in a browser at 1280, 768 and 375 px, light and dark, including the A29 run on a production build of the **real** editor (row 24). Pass/fail per row; a regression test for each failure. Rows 14a, 21a and 29 have no written result in the run log (follow-up F6) | `e2e/designer-2a.smoke.md` (tester writes it from §6 at 2a.3 time) | T | 2a.14 |
| 2a.16 | **Done.** Gate: verifier PASS on loop 2 (2026-12-03) | – | V | 2a.15 |

## 5. Acceptance criteria

### 2a

Data and migration
- **A1.** `migrations/0002_*.sql` contains only `CREATE TABLE design` (with the `user_id` foreign key `ON DELETE cascade`) and two `CREATE INDEX` statements. No other table is touched. No `DROP TABLE`, `__new_` or `INSERT`.
- **A2.** Migrations apply in the vitest setup, and every existing test still passes unchanged.

Pure modules
- **A3.** `encodeGrid`/`decodeGrid` round-trip any grid. `decodeGrid` returns null for a wrong length, a character outside `.0-9A-Za-z`, or an index ≥ palette size.
- **A4.** `planSize` for loom, Round 11/0, wrist 16 cm, ease 1.5 cm, clasp 10 mm, 10 columns: rows = round(165 mm / D), width = 10 × H, with D and H from the generic Round 11/0 geometry row. Stringing on elastic uses ease 0.5 cm and clasp 0.
- **A5.** `threadEstimate` for loom gives cols + 1 warps of (beadwork length + 50 cm), rounded up to 5 cm.
- **A6.** `designStats` counts each colour, gives grams from each bead's beads per gram, and marks a colour `short` when its linked item has less than it needs (grams for a gram item, beads for a pieces item).

Service and isolation
- **A7.** Every `designService` method, `beads.usage`, `beads.getMany` and the two new resource routes return or change only the caller's rows. Another user's design id gives `not_found` (404 in routes).
- **A8.** `save` with a palette that names another user's bead, or a bead id that does not exist, is refused with `invalid` (field `palette`) and changes nothing.
- **A9.** Two saves with the same base revision at the same time: exactly one succeeds; the other gets `conflict` (409 through the route). The stored grid is the winner's.
- **A10.** Deleting a bead used in any of the user's designs is refused with `in_use` (409 on `/catalog/:id`), and the bead and its photo stay. A bead used only in another user's design, or not used, deletes as before.
- **A11.** A save that adds a bead and a delete of the same bead, run at the same time, never leave a design whose palette names a deleted bead (one of them fails).
- **A12.** The bead-in-use dialog on `/catalog/:id` shows the number of designs and up to 5 names, and offers Archive. Archiving from it works. An archived bead still shows in the designs that use it, with an "Archived" badge.

Routes and input
- **A13.** `/designs/:id/save` refuses a body that is not `application/json` with 415, a broken JSON body with 400, and a signed-out request with a redirect to login, before reading the body.
- **A14.** A save input that holds `hex`, `code` or `label` on a bead entry, or extra keys such as `userId` or `preview`, cannot change what is stored: the stored copies always come from the bead row, and `preview` is always computed by the server.
- **A15.** The largest allowed save payload (30 000 cells, 62 custom colours with 80-character labels) is under 60 KB, and is accepted through the Worker (no 411 or 413).
- **A16.** Every `/designs/...` POST keeps the 64 KB cap (`bodyLimitFor`).

UI
- **A17.** `/designs` shows the empty state for a new user. After creating a design, it shows a card with a preview that matches the grid.
- **A18.** `/designs/new` shows a live size summary. A too-big size disables create with a message. Create opens the editor with the planned rows and columns.
- **A19.** In the editor, a pencil drag paints every cell along the path (no gaps on a fast drag), the eraser clears cells, and undo/redo step one stroke at a time.
- **A20.** Adding a catalog bead, adding a custom colour, and removing a colour (cells become empty; the remaining colours keep their cells) all work, and are undoable.
- **A21.** The stats panel updates as you paint and shows "≈" on every estimate.
- **A22.** Changes save by themselves: "Saved" appears within about 2 s after painting stops. A reload shows the saved state.
- **A23.** Navigating away right after painting (sidebar link, browser Back within the app) saves first. Coming back shows the change. Opening design A, then design B, shows B's grid, never A's (remount by `key`).
- **A24.** The same design open in two tabs: a save in tab 1, then a change in tab 2, shows the conflict **banner** (not a dialog) in tab 2, and painting still works under it. "Reload" shows tab 1's version; "Keep mine" saves tab 2's version.
- **A25.** At 375 px: no horizontal page scroll on `/designs`, `/designs/new`, `/designs/:id`. A one-finger drag on the canvas paints and does not scroll the page. Below `lg` (checked at 768 and 375 px), palette and materials open in a bottom sheet from the bottom bar. Dark mode: black and white beads are visible.
- **A26.** The sidebar shows "Designs" in the Studio group in both languages, active on `/designs/*`. The browser console shows no errors on the four design pages.

Canvas (rev 2)
- **A29. Paint speed budget.** Measured with `e2e/designer-probes/r10-perf-prod.js` (updated in step 2a.4b) on a **production build**, a 150 × 200 loom design with 12 colours, at 1280 × 800 and 375 × 812, with strokes in the background colour and in a minor colour, and **4× CPU slowdown**:
  - (a) pointer-move handler p95 **under 16 ms** (hit test, reducer, React commit and canvas paint; probe mode commits with `flushSync`);
  - (b) handler + render per frame, p95, under 16 ms;
  - (c) during a stroke, 0 full redraws, and cells painted = cells the stroke changed;
  - (d) scrolling the frame from top to bottom: frame work p95 under 16 ms.
  Checked on the prototype at step 2a.4b (gate 2a.4c) and on the real editor at step 2a.15 (smoke row 24).
- **A30. Sharp beads and exact hits.** At device pixel ratios 1, 2 and 3 (DevTools device emulation) and at 150 % browser zoom: bead edges are sharp, neighbours do not overlap or leave uneven gaps, and a click paints the cell under the pointer, including the first and last row and column, at the smallest zoom, at fit, and at the largest zoom.
- **A31. Accessible grid.** Tab reaches the canvas frame and shows a focus ring. A screen reader (or the accessibility tree) gives the name "Bead grid", the canvas's label with columns and rows, and the summary (beads, colours, empty cells). Arrow keys scroll the frame. (In 2b, B13 replaces "arrow keys scroll the frame": arrows move the cell cursor and Page Up/Down scroll.)
- **A32. Theme tokens.** Switching between light and dark while the editor is open repaints the grid with the new `--bead-empty`, `--canvas-guide` and `--swatch-edge` colours, without a reload.
- **A33. Leave once.** Leaving right after painting (sidebar link, Back within the app) sends exactly one save request and navigates exactly once (network panel; `?probe=1` timeline). A Back that leaves the app shows the browser's leave prompt (`beforeunload`).
- **A34. Fit on open.** A 150-column design opens with its full width visible in the canvas frame at 1280 and at 375 px (no horizontal scroll inside the frame). A 10-column design opens with each bead no wider than `FIT_BEAD_PX` (28 CSS px) with a mouse, or `FIT_BEAD_PX_TOUCH` (44 CSS px) on a touch screen (`(pointer: coarse)`); a design too wide for that is limited by the frame instead. "Fit" returns to the same zoom.

List, picker and header (rev 2)
- **A35.** Each `/designs` card shows ≈ the finished length, and it equals the finished length in that design's Materials panel. Changing the clasp in settings changes the card's length without painting.
- **A36.** The bead picker's size filter lists the user's bead sizes plus "All sizes", and starts on the design's size. Typing searches without a page navigation: the editor's grid, zoom and undo history stay as they were.
- **A37.** No vertical line next to the sidebar toggle in the app header, on any page, at 1280 and 375 px.
- **A38.** At 375 px the save status shows only its icon for saved, saving and unsaved (the text is in the accessibility tree), and shows its text for offline, error and changed elsewhere.

Quality
- **A27.** `pnpm --dir studio typecheck` and `pnpm --dir studio test` pass; en and pl keys match.
- **A28 (after deploy).** Run by the deployer after the user's yes to deploy. These are the two parts of R4 that only production can show, plus R5:
  - (a) Bound values do not count toward D1's 100 KB statement limit: a save of a large design (at least 20 000 cells, about 30–45 KB of bound values) from the browser succeeds.
  - (b) The statement with the most bound parameters runs: open a design whose palette has the most catalog beads the test account allows (`getMany`, one parameter per bead id plus the user id; 63 at most, under the documented 100).
  - (c) No 411, 413 or D1 error on either request (R5).

## 6. Tests

How tests run: see §6 in the 2b part.

### 2a

**`test/d1-probes.test.ts`** (step 2a.0a, **done: 24 tests pass**). It stays in the suite, so a D1 or Drizzle upgrade that changes this behaviour fails a test. The key tests:
- R1: "json_each over a bound JSON parameter, with json_extract on $.kind and $.beadId, filters rows"; "the same statement written with Drizzle … binds and filters"; "json_each over a column (design.palette) in a correlated NOT EXISTS works in a DELETE"; the near-miss and isolation tests for both statements.
- R2: "two conditional UPDATEs with the same `revision = ?` run through Promise.allSettled: one changes a row, the other changes none"; "a save that adds a bead and a delete of that bead at once: never both succeed".
- R3: "an UPDATE ... RETURNING with 0 matched rows returns an empty array (no error)"; "the Drizzle form (.returning()) gives [] and (.returning().get()) gives undefined".
- R4 (local only): 30 000-character and 10 KB JSON round trip; a ~45 KB bound text in the §3.9 UPDATE runs; bound values do not count toward the statement length locally; 100 bound parameters run and 101 are refused.
- R13: session cookie is `SameSite=Lax` (dev and the production-shaped https base URL).

**`test/designer-canvas-view.test.ts`** (pure, §3.13)
- `pointToCell` round trip: the centre of every cell of a 3 × 2 loom gives that cell, at zoom 1, 7.3 and 64 and pixel ratio 1, 1.25, 2 and 3.
- Near misses: a point 0.01 px left of a cell's left edge gives the neighbour; at the drawing's outer edge it gives -1; a point in `FRAME_PAD` gives -1.
- `cellRect` at pixel ratio 1.25 and zoom 7.3: every pair of neighbours shares an edge exactly (no gap, no overlap); every edge is a whole number.
- `visibleCells` at several scroll offsets: includes cells only partly visible on all four edges; leaves out the cell just past each edge (near miss).
- `backingSize` = frame size × pixel ratio, rounded.
- `fitZoom(layoutWidthMm, frameWidthPx, beadWidthMm, maxBeadPx)`: a 10-column 11/0 design in a 700 px frame is held by the bead cap (bead ≤ 28 px with `FIT_BEAD_PX`, ≤ 44 px with `FIT_BEAD_PX_TOUCH`); 150 columns of 1.3 mm in a 327 px frame are held by the frame with either cap; 150 columns fit at 1280 px; never below `MIN_ZOOM`.
- Stringing with `wrap` 4: `visibleCells` and `pointToCell` across a line break.

**`test/designer-canvas-colors.test.ts`** (pure, §3.13)
- `toCanvasColor` of `oklch(0.905 0 0)` and `oklch(0.285 0 0)` matches reference sRGB values within 1 per channel (references computed once with a known converter and written into the test).
- Alpha: `oklch(0 0 0 / 14%)` gives `rgba(0, 0, 0, 0.14)`; `oklch(1 0 0 / 22%)` gives white at 0.22.
- Percent lightness (`oklch(90.5% 0 0)`) equals the decimal form.
- Hex and `rgb()` pass through; empty or broken input gives the fallback and does not throw.
- `readCanvasTokens` with a fake style object reads the three tokens, for the light and the dark values in `app/app.css`.

**`test/designer-save-queue.test.ts`** (pure, §3.8; `send` is a fake that the test resolves by hand)
- Nothing new (version = savedVersion): `flush()` resolves true and `send` is not called.
- Two `flush()` calls at the same time: one `send` (the R7 case: a save asked for twice is sent once).
- A change while a save runs: exactly one more `send` after the first returns, with the newest version; `flush()` resolves true only after both.
- Near miss: two flushes with a change between them, the second after the first has returned: two sends (not merged).
- `send` returns conflict: `flush()` resolves false; later flushes send nothing until `resume()`; after `resume()` one send.
- `send` returns error: `flush()` resolves false; the next `flush()` sends again.

**`test/designer-leave-guard.test.ts`** (pure, §3.8)
- The R7 bug: `blocked("k1", run)` twice (the effect running again) → `flush` once, `proceed` once.
- Flush fails → `askLeave` once, `proceed` never.
- **Remount:** `clear()` while the flush is still running (the editor unmounted, or the user chose "Stay"), then the flush resolves → neither `proceed` nor `askLeave` runs.
- Near miss: `blocked("k1")`, `clear()`, `blocked("k1")` again (a second try to the same place) → handled twice. `blocked("k1")`, `clear()`, `blocked("k2")` → each handled once.

**`test/beading-grid.test.ts`**
- Round trip for random grids up to 150 × 200.
- `decodeGrid` near misses: length one short, one long; `-` and `/` (just outside the alphabet), space, `Ä`; `z` with palette size 61 (index 61 is out of range) but valid with 62; `.` always valid.
- `createGrid` throws for 0 columns, 151 columns, 1001 rows, 30 001 cells; accepts 150 × 200 = 30 000.
- `removeColorIndex`: removing index 1 of [0,1,2] empties 1 and turns 2 into 1; removing the last index; removing from an empty grid.
- `countColors`, `encodeMask`/`decodeMask` (all-zero mask → null).

**`test/beading-layout.test.ts`**
- Loom 3 × 2 with beadW 1.3, beadH 1.6: `box(4)` and `cellAt` at the centre of each box give the same index; points on the outer edge and outside give -1.
- Stringing with `wrap` 4 and 10 beads: bead 4 starts line 2; `cellAt` past the end of the last line gives -1.

**`test/beading-pattern.test.ts`**
- Pencil over cells already the target colour → empty patch.
- `applyPatch` forward then back restores the grid exactly.
- `cellsBetween`: horizontal, vertical, diagonal, steep line, same cell, both ends included.
- `applyTool` never mutates its input grid.

**`test/beading-sizing.test.ts`** (sizing and thread)
- A4 and A5 values; the elastic defaults; width by mm and by columns.
- `problem` for each limit, and a near miss just inside each limit (rows exactly 1000, cells exactly 30 000).
- Every `DESIGN_BEADS` key resolves to non-null D and H.
- Polish-style values are not parsed here (that is the schema's job); just numbers.

**`test/beading-stats.test.ts`**
- Counts and grams per colour; bpg null → grams null and `stockState` "unknown" for a gram item.
- Stock in grams vs need: exactly equal → "ok"; 0.1 g less → "short" (near miss). Pieces item compares counts.
- Stringing length sums each colour's own H, and skips empty cells.
- `makePreview`: a 150 × 200 grid gives at most 48 on the long side; a block with one coloured cell and the rest empty shows the colour; an all-empty block stays empty.

**`test/designer-editor-state.test.ts`**
- A stroke start → move (skipping cells) → end paints the gap cells and is one undo entry.
- Undo then redo returns to the same grid; a new stroke after undo clears redo.
- History is capped at 100.
- `addColor` refuses a bead already in the palette and a 63rd colour, and assigns `nextSymbol`.
- `removeColor` is undoable and brings back cells and the palette entry.
- `version` changes on paint, undo, redo, add, remove; `saved` with an older version leaves the state dirty (a change made while the save was in flight).
- **Remount:** `initEditor` from the same `DesignDoc` twice gives equal state with `isDirty` false (no save on mount).
- `rebase` changes `revision` only; a dirty state stays dirty and a clean one stays clean.
- `zoom` clamps to `MIN_ZOOM`–`MAX_ZOOM`; `in` and `out` at the limits leave the zoom unchanged; zoom does not change `version`.

**`test/designer-save-payload.test.ts`**
- The worst-case payload (30 000 cells, a mask, 62 custom colours with 80-character labels of 2-byte Polish letters) is under `MAX_SAVE_BYTES` when encoded with `TextEncoder`.
- Bead entries in the payload carry only `kind`, `beadId`, `symbol`.

**`test/designs.test.ts`** (D1 integration; `makeUser` from `test/inventory.test.ts`)
- create: empty grid of the right length, empty palette, a revision; refuses stringing with cols ≠ 1, 30 001 cells, an unknown bead key.
- list: newest first; `q` on name and collection (`%` and `_` matched literally); paging total; only the user's designs; summaries have `preview` and `finishedLengthMm`, and no `grid`.
- `finishedLengthMm`: a new loom design gives rows × D + clasp; a new stringing design gives the clasp; after a save that paints stringing beads it grows by their lengths; after `updateSettings` changes the clasp it changes by the same amount with no save; a null clasp counts as 0.
- get: bead entries show the bead's **current** name and colour after the bead is edited; archived bead → `archived: true`.
- save: stores grid and palette; returns a new revision; the old revision then gets `conflict`.
- save: bead entry copies come from the bead row even when the input carries other `hex`/`code`/`label` (A14); extra keys (`userId`, `preview`, `id`) are ignored.
- save refuses: another user's bead id; an unknown bead id; a duplicate `beadId`; a duplicate symbol; `A` and `a` together are **allowed** (near miss); a grid index ≥ palette length; 2a: changed cols/rows and a non-null mask.
- **Two saves at once** (`Promise.allSettled`, same base revision): one fulfilled, one rejected with `conflict`; the stored grid is the fulfilled one's (A9).
- **Save and bead delete at once** (`Promise.allSettled`): afterwards, either the bead exists and the palette names it, or the bead is gone and the palette does not (A11). Run it 20 times.
- updateSettings: changes the fields, does not change `revision` or `grid`; an update with no fields returns the row (no `set({})`).
- duplicate: new id and revision, same grid and palette, the given name.
- remove: gone; another user's id → `not_found`.
- **Cross-user isolation:** Bob cannot `get`, `save`, `revision`, `updateSettings`, `duplicate`, `remove` Alice's design; Bob's `list` never shows Alice's designs.

**`test/beads.test.ts`** (new `describe("Phase 2: delete blocked while a design uses the bead")`)
- `remove` of a bead in a palette → `in_use`; the bead and its R2 photo stay.
- After the design is deleted (or the colour removed and saved), `remove` works.
- Near miss: a design that uses bead `X` does not block deleting bead `X'` whose id starts with `X`'s id; a custom colour whose label equals the bead id does not block.
- Bob's design JSON written directly in the test with Alice's bead id does not block Alice's delete (only the user's own designs count).
- `usage`: count and up to 5 names, newest first; 0 for an unused bead.
- `getMany`: only the user's beads; unknown ids left out; 62 ids in one call works.

**`test/design-routes.test.ts`** (call loaders and actions directly, like `test/catalog-routes.test.ts`)
- `/designs/new` `create`: valid → redirect to `/designs/<id>`; "16,5" wrist accepted; too many cells → 400 with field errors.
- `/designs/:id/save`: 415 for `text/plain` and for form data; 400 for broken JSON; 409 for a stale revision; 404 for another user's design; 200 with `{ revision }`.
- `/designs/:id/save` signed out → redirect, and the body is not read (use a body stream that fails the test if pulled, like `body-limit.test.ts`'s meter).
- `/designs/:id` intents `settings`, `duplicate`, `delete`, unknown → 400.
- `/designs/:id` loader returns `sizes`: only the user's bead sizes (Bob's 8/0 bead does not add 8/0 to Alice's list), archived beads' sizes included.
- `/designs/bead-picker?q=` returns only the user's beads; archived hidden unless `showArchived=1`; `size=11o` matches beads stored as `11/0` (normalised).
- `/designs` intents `duplicate` and `delete`.

**`test/catalog-routes.test.ts`** (add): `delete` on a bead in use → 409 `{ error: "in_use" }`; the loader returns `usage`.

**`test/body-limit.test.ts`** (add): `bodyLimitFor("POST", p)` is 64 KB for `/designs/x/save`, `/designs/x/save.data`, `/designs/x`, `/designs/new`. Through the Worker: a 60 KB JSON POST to `/designs/<id>/save` is not refused with 411 or 413.

**Smoke checklist `e2e/designer-2a.smoke.md`** (the tester writes it from this list and **runs it** in step 2a.15, before the verifier; the verifier only samples it). Run at 1280 × 800 and at 375 × 812, light and dark; rows 21 and 31 also at 768 × 1024. Fail on any console error.

| # | Do | Expect | Acc. |
|---|---|---|---|
| 1 | New user, open `/designs` | Empty state; sidebar Studio group shows Catalog and Designs; Designs active | A17, A26 |
| 2 | New design: loom, Round 11/0, by wrist 16,5 cm (Polish comma), 10 columns | Summary updates as you type; create opens the editor with the planned size | A18 |
| 3 | Try 150 columns and a very large wrist | Problem message; create disabled | A18 |
| 4 | Try to paint with an empty palette | Pencil disabled with "Add a colour first" | §3.12 |
| 5 | Add two catalog beads and one custom colour | All three in the palette with symbols; the picker hides archived beads unless "Show archived" | A20 |
| 6 | Fast diagonal drag with the pencil | No gaps; stats count changes | A19, A21 |
| 7 | Eraser drag; undo twice; redo once | One stroke per step | A19 |
| 8 | Remove a used colour (confirm) | Its cells empty; others keep their colours; undo brings it back | A20 |
| 9 | Stop painting, wait | "Saved" within about 2 s; reload shows the same grid | A22 |
| 10 | Paint, then click "Catalog" in the sidebar within 1 s | The save finishes first; back on the design, the change is there. Network panel: exactly one save request; one navigation | A23, A33 |
| 11 | Open the design from `/designs`, paint, then press the browser Back button within 1 s | Same as row 10 | A23, A33 |
| 12 | Paint, then reload within 1 s | The browser asks before leaving; after "Leave", either the change is there or the earlier state is (no broken design) | A22, R8–R9 |
| 13 | **Remount:** open design A, go to `/designs`, open design B, then Back to A | Each shows its own grid; "Saved" status, not "Unsaved"; no save request on open (network panel) | A23 |
| 14 | Open the same design in two tabs; paint in tab 1 and wait for "Saved"; paint in tab 2 | Tab 2 shows the conflict banner (not a dialog) and still lets you paint; "Reload" shows tab 1's grid. Repeat and choose "Keep mine": tab 2's grid is saved | A24 |
| 15 | Turn the network off (DevTools offline), paint, turn it back on | "Offline" status, then "Saved" | §3.8 |
| 16 | Settings: rename, set collection | Name changes in the top bar and on `/designs`; the grid is not reset | §3.7 |
| 17 | Duplicate, then delete the copy | Copy opens with the same grid; delete returns to `/designs` | A17 |
| 18 | On `/catalog/:id` of a bead used in a design: Delete | Dialog lists the design and offers Archive; Archive works; the design shows the bead with an "Archived" badge | A10, A12 |
| 19 | Delete a bead used by no design | Deletes as before | A10 |
| 20 | Paint a large design (150 × 200, fill it by drags) and watch the save request | Status 200, request under 60 KB, not 411/413 | A15 |
| 21 | 375 px and 768 px: all three design pages | No horizontal page scroll; one-finger drag on the canvas paints and does not scroll the page (Chrome touch emulation); the bottom bar's Palette and Materials buttons open a bottom sheet; taps ≥ 44 px | A25 |
| 22 | Dark mode; then switch theme with the editor open | Black and white beads visible; grid lines readable; after the switch the grid repaints in the new theme without a reload | A25, A32 |
| 23 | Switch to Polish on every page | All text translated; "≈" on estimates; decimals with commas | A26, A27 |
| 24 | **A29 on the real editor.** Production build (`pnpm --dir studio build`, then preview) of the app; signed in; a 150 × 200 loom design with 12 colours; run `r10-perf-prod.js` against `/designs/<id>?probe=1` | Every A29 number within budget at both viewports; the numbers go into the smoke report | A29 |
| 25 | DevTools device emulation at pixel ratio 1, 2 and 3, and browser zoom 150 %; at min zoom, fit and max zoom, click the four corner cells and one middle cell. **Setup note (corrected in rev 3):** a CDP switch that changes only the pixel ratio *may* fire a `matchMedia` change. In the 2a run (HeadlessChrome 158) it did, and the canvas resized at once; in another run it logged nothing, so it may depend on timing. Reload after each switch only if the canvas did not follow; a blurry canvas before a reload is not an A30 failure | Sharp bead edges; each click paints the cell under the pointer | A30, R17 |
| 26 | Keyboard only: Tab to the canvas frame; arrow keys; Chrome accessibility tree | Focus ring visible; arrows scroll; tree shows "Bead grid", the label with columns and rows, and the summary | A31 |
| 27 | Open a 150-column design at 1280 and at 375 px; open a 10-column design; zoom in, then "Fit" | Full width visible on open with no horizontal scroll in the frame; the 10-column design's beads are no wider than 28 CSS px (mouse) or 44 CSS px (touch); "Fit" returns to the opening zoom | A34 |
| 28 | Any page at 1280 and 375 px | No vertical line next to the sidebar toggle | A37 |
| 29 | 375 px: watch the save status through saved, saving, unsaved; then go offline | Icon only for the first three (text in the accessibility tree); text shown for offline | A38 |
| 30 | Compare a card on `/designs` with the Materials panel of that design; change the clasp in settings, back to `/designs` | Same finished length; the card changes with the clasp | A35 |
| 31 | Open "Add bead"; check the size list; type a search | Sizes are the user's sizes plus "All sizes", starting on the design's size; results update with no page navigation; grid, zoom and undo stay | A36 |
| 32 | Open a design straight from its URL in a new tab, paint, press Back within 1 s | The browser's leave prompt appears (`beforeunload`; React Router cannot block this one) | A33, R8 |
| 33 | (Optional, if the user can run it) A real phone: one-finger paint, bottom sheet, save status | As rows 21 and 29 | R11 |

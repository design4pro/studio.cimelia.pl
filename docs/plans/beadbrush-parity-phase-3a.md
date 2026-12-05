# BeadBrush parity, Phase 3a: peyote and brick stitches, and the word chart

Part of the BeadBrush parity plan. Start at the index, `docs/plans/beadbrush-parity.md` (goal, phase table, decisions for the user). Runtime and domain claims (P1–P7, D1–D4) are in `docs/plans/beadbrush-parity-probes.md`. The smoke checklist and run log is `studio/e2e/designer-3a.smoke.md` (the tester writes it in step 3a.2; this plan names its rows in §6 and holds no copy).

All paths are relative to `studio/` unless they start with `docs/`. Commands run from the repo root as `pnpm --dir studio <script>`.

**Status (2026-12-04): revision 1, not started.** Before code: D1–D4 confirmed by the user (index Q1, answered 2026-12-04: "Rules OK, start 3a"); P1 still to probe (step 3a.0).

Citations: "research §n" = `docs/plans/bead-designer-research.md`; "research-BB §n" = `docs/plans/beadbrush-parity-research.md`; "2a §n" = `docs/plans/archive/bead-designer-phase-2a.md`; "2b §n" = `docs/plans/bead-designer-phase-2b.md`.

## 1. Goal

The user can design flat peyote (even and odd count) and brick stitch pieces, not only loom and stringing: the grid is drawn with the real half-bead stagger, every tool works on it, and sizes, grams and thread are right for the stitch. For any design the user can open a **word chart** (row-by-row bead list, read from a valid start corner) and copy it. The stitch geometry and reading order built here are the single source the tracker (Phase 4) and print (Phase 5) will use.

## 2. Scope

**In scope**
- Stitch geometry module `app/lib/beading/stitches/` for loom, stringing (moved, unchanged), peyote (1-drop, even and odd count) and brick (1-drop): cell boxes with the stagger, hit test, visible cells, neighbours, finished size, resize rules, valid start corners, reading order (§3.2, §3.3).
- Word chart: pure builder and formatter `app/lib/beading/word-chart.ts` (§3.4) and a dialog in the editor with a start-corner picker and Copy (§3.8).
- Peyote and brick in the data path: stitch enum, create and save validation, stored `beadworkLengthMm`, `/designs/new` (stitch picker, sizing by wrist or by count), editor, Materials panel (size, grams, thread), list card (§3.5–§3.8).
- en and pl strings (§3.9). Polish term for brick stitch confirmed by content-i18n (index decision 7).

**Out of scope** (each is in the index under a later phase or "Later")
- 2- and 3-drop peyote and brick, brick fringe, the peyote starter-strip start and the brick two-row start in the word chart (index "Later": 3c).
- Remembering the start corner per design (comes with Phase 4's `tracker_state`; 3a keeps it in the editor for the session).
- Odd-count turn notes, "skip N spaces" notes, group-by-colour in the word chart.
- Shapes, gradient, mirror, paste and repeat in drawn (mm) space: they stay in grid space (§3.5).
- Row-number rulers beside the canvas, rotate view, changing the stitch of an existing design.
- Radial shapes, Bead Mode, print/PDF, MCP tools for designs, any migration.
- Commits, push, deploy, remote migrations.

## 3. Design

### 3.1 Modules and seams

| Module | Interface (what callers learn) | Callers |
|---|---|---|
| `stitches/` (new, replaces `layout.ts`) | `stitchLayout(input)` (mm: boxes, hit test, visible cells, size), `stitchRules(stitch, cols, rows)` (grid only: neighbours, corners, chart, resize and row-shift rules), `minCols(stitch)` | canvas, canvas-view, editor-state, sizing, stats, word chart dialog, card preview, schemas, design service |
| `word-chart.ts` (new) | `wordChart(rows, cells, symbols)`, `formatWordChart(input, words)` | word chart dialog (Phase 5 print later) |
| `pattern.ts` | one new option `PaintOptions.neighbours` (fill only) | editor-state |
| `sizing.ts`, `stats.ts`, `thread.ts` | same functions; `stitch` now takes all four values | new-design view, stats panel, design service |
| `designs.ts` (service) | unchanged methods; stricter validation | routes |

The stored grid stays exactly as it is (2a §3.2): `cols × rows` cells, row by row, top row first, one character per cell. Peyote and brick are dense: every cell is a bead. The stagger is a property of the drawing (`stitchLayout`) and of the rules (`stitchRules`), never of the stored data. That is why there is no migration (P6, P7).

### 3.2 Stitch geometry (`app/lib/beading/stitches/`)

Files: `index.ts` (types, the two entry points, dispatch; the only file callers import), `shared.ts` (`overlapRange`, `EPS` moved from `layout.ts`), `loom.ts`, `stringing.ts` (`STRINGING_LINE_GAP`, `DEFAULT_WRAP` move here and are re-exported), `peyote.ts`, `brick.ts`. `layout.ts` is deleted and every import updated (`grid-canvas.tsx`, `design-editor.tsx`, `canvas-view.ts`, tests).

```ts
export type Corner = "top-left" | "top-right" | "bottom-left" | "bottom-right";
export type ChartRow = {
  /** Row numbers this line covers, counted from the start corner: [3], or [1, 2] for peyote's first line; [] for a strand. */
  rows: readonly number[];
  /** Reading direction on the canvas as drawn (no rotation). */
  dir: "ltr" | "rtl";
  /** Cells in pick-up order. Empty cells are included. */
  cells: Int32Array;
};

export type StitchLayout = {           // existing members unchanged in meaning
  stitch: DesignStitch; kind: "grid" | "strand"; cols: number; rows: number;   // new: callers stop inferring them
  width: number; height: number;       // whole drawing, mm
  lengthMm: number; widthMm: number;   // finished beadwork: along the work, across it (new)
  box(i: number): BeadBox; cellAt(x: number, y: number): number; cellsIn(x0, y0, x1, y1): Int32Array;
};
export function stitchLayout(input: { stitch: DesignStitch; cols: number; rows: number;
  beadW: number /* H, length along the hole */; beadH: number /* D, diameter */; wrap?: number }): StitchLayout;

export type StitchRules = {
  stitch: DesignStitch; kind: "grid" | "strand"; cols: number; rows: number;
  /** Rows as a beader counts them: peyote 2 × rows; loom and brick rows; stringing 1. */
  chartRowCount: number;
  /** Valid start corners; [0] is the default. */
  startCorners: readonly Corner[];
  /** Pick-up order from `corner`; every cell exactly once. RangeError for a corner not in startCorners. */
  chart(corner: Corner): ChartRow[];
  /** Calls visit(j) once per cell whose bead touches bead i (shares an edge of positive length). */
  forEachNeighbour(i: number, visit: (j: number) => void): void;
  /** False when `edges` would flip the stagger or break the shape (table below). Size limits stay in resizeGrid. */
  resizeAllowed(edges: Edges): boolean;
  /** False when moving whole rows by `shift` rows would flip the stagger (brick: odd shifts). Paste and repeat use it. */
  rowShiftAllowed(shift: number): boolean;
};
export function stitchRules(stitch: DesignStitch, cols: number, rows: number): StitchRules;
/** Smallest column count: stringing 1 (and exactly 1), loom 1, peyote 2, brick 2. */
export function minCols(stitch: DesignStitch): number;
```

`stitchRules` needs no bead size, so the reducer and the server use it without geometry. `beadW`/`beadH` keep the meaning they have in `DesignBeadGeometry` (H and D); brick swaps them internally because its holes run vertically.

Cell `i` has column `c = i % cols` and grid row `k = floor(i / cols)` (k = 0 is the top row).

| | Loom | Peyote | Brick | Stringing |
|---|---|---|---|---|
| Bead box (w × h) | H × D | H × D (holes across) | D × H (holes along the work) | unchanged (2a §3.3) |
| Box origin | (c·H, k·D) | (c·H, k·D + (c odd ? D/2 : 0)): odd columns half a bead lower | (c·D + (k odd ? D/2 : 0), k·H): odd rows half a bead right | unchanged |
| width × height (mm) | cols·H × rows·D | cols·H × (rows·D + D/2) | (cols·D + (rows ≥ 2 ? D/2 : 0)) × rows·H | unchanged |
| widthMm, lengthMm | width, height | width, height | width, height | D, cells·H |
| `cellAt` | as now | c = ⌊x/H⌋, k = ⌊(y − offset(c))/D⌋; the notch above an odd column → −1 | k = ⌊y/H⌋, c = ⌊(x − offset(k))/D⌋; the notch beside an offset row → −1 | as now |
| Neighbours | 4: (c±1, k), (c, k±1) | (c, k±1); even c: (c±1, k−1), (c±1, k); odd c: (c±1, k), (c±1, k+1) | (c±1, k); even k: (c−1, k±1), (c, k±1); odd k: (c, k±1), (c+1, k±1) | i ± 1 |
| `chartRowCount` | rows | 2·rows | rows | 1 |
| `startCorners` | TL, TR, BL, BR | even cols: BL, TR; odd cols: TL, TR (D1) | BL, BR, TL, TR (D3) | TL |
| `resizeAllowed` | yes | `left` even, and cols after ≥ 2 | `top` even, and cols after ≥ 2 | `left = right = 0` (moved from editor-state) |
| `rowShiftAllowed(s)` | yes | yes (columns never move) | s even | yes |

`cellsIn` returns the cells whose box overlaps the rectangle, in index order, computed per column (peyote) or per row (brick) with `overlapRange` and that line's offset. No visit of all 30 000 cells.

Why the pair rules: column parity sets a peyote bead's offset and row parity sets a brick bead's offset. Adding one column on the left of a peyote design (or one row on top of a brick design) would move every bead to the other parity and flip the whole stagger, so a diagonal would lean the other way. Pairs keep every bead where it was. The same holds for pasting brick rows at an odd distance.

### 3.3 Reading order (`chart(corner)`)

Let "top" = the corner starts with `top`, and `d0` = `ltr` for a left corner, `rtl` for a right one. `R` = grid rows.

- **Loom** (D4): line p (1…R) is grid row `k = top ? p − 1 : R − p`, direction `d0` on every line.
- **Brick** (D3): same rows as loom; line 1 (the ladder) runs `d0`, then lines alternate.
- **Peyote** (D1, D2): a bead's height level is `ℓ = 2k + (c odd ? 1 : 0)` (0 = highest). Chart row p is level `ℓ = top ? p − 1 : 2R − p`; it holds the columns with parity `ℓ % 2` at `k = ⌊ℓ/2⌋`. The first line is rows [1, 2] together: every column's bead at `k = top ? 0 : R − 1`, in `d0` order. Then lines for p = 3…2R, one row each; row p runs against `d0` when p is odd and with `d0` when p is even.
- **Stringing**: one line, `rows: []`, `ltr`, cells 0…n−1.

Worked examples (they are the unit-test fixtures; cell = k·cols + c):

| Case | Lines (rows: direction: cells) |
|---|---|
| Peyote 6 × 4, bottom-left | [1,2] → 18 19 20 21 22 23 · [3] ← 17 15 13 · [4] → 12 14 16 · [5] ← 11 9 7 · [6] → 6 8 10 · [7] ← 5 3 1 · [8] → 0 2 4 |
| Peyote 6 × 4, top-right | [1,2] ← 5 4 3 2 1 0 · [3] → 6 8 10 · [4] ← 11 9 7 · [5] → 12 14 16 · [6] ← 17 15 13 · [7] → 18 20 22 · [8] ← 23 21 19 |
| Peyote 7 × 4, top-left | [1,2] → 0 1 2 3 4 5 6 · [3] ← 13 11 9 7 · [4] → 8 10 12 · [5] ← 20 18 16 14 · [6] → 15 17 19 · [7] ← 27 25 23 21 · [8] → 22 24 26 |
| Peyote 7 × 4, top-right | [1,2] ← 6 5 4 3 2 1 0 · [3] → 7 9 11 13 · [4] ← 12 10 8 · [5] → 14 16 18 20 · [6] ← 19 17 15 · [7] → 21 23 25 27 · [8] ← 26 24 22 |
| Peyote 6 × 4 BR or TL; 7 × 4 BL or BR | RangeError (near misses) |
| Brick 5 × 3, bottom-left | [1] → 10…14 · [2] ← 9 8 7 6 5 · [3] → 0…4 |
| Brick 5 × 3, top-right | [1] ← 4…0 · [2] → 5…9 · [3] ← 14…10 |
| Loom 3 × 2, bottom-right | [1] ← 5 4 3 · [2] ← 2 1 0 |
| Loom 3 × 2, top-left | [1] → 0 1 2 · [2] → 3 4 5 |

Check of the 6 × 4 bottom-left case against D1: rows 1–2 are strung left to right and end on column 5, an odd (lower, row 1) column; row 3 starts by skipping that bead and stacks on it (cell 17 = column 5, k 2).

### 3.4 Word chart (`app/lib/beading/word-chart.ts`)

```ts
export type Run = { count: number; symbol: string | null };          // null = empty cells
export type WordChartLine = { rows: readonly number[]; dir: "ltr" | "rtl"; runs: Run[] };
/** One line per ChartRow; runs of equal values along the pick-up order. `symbols[v]` is palette entry v's symbol. */
export function wordChart(rows: readonly ChartRow[], cells: Int8Array, symbols: readonly string[]): WordChartLine[];

export type WordChartWords = { row(n: number): string; rows(from: number, to: number): string; strand: string; empty: string };
/** Plain text for the clipboard: title line, legend lines, a blank line, then one line per chart line. */
export function formatWordChart(
  input: { title: string; legend: { symbol: string; code: string | null; label: string; count: number }[]; lines: WordChartLine[] },
  words: WordChartWords,
): string;
```

Text format (en; pl via `words`): `Rows 1–2 (→): 3A, 2B, 1_` · `Row 3 (←): 2A, 1_` · `Strand (→): 4A, 1B`. A run is `<count><symbol>`; `_` marks empty cells (the legend's last line explains it: `words.empty`). Legend line: `A = DB-0010 Black (34)`; a custom colour has no code: `C = Sea green (12)`. Counts in the legend are beads in the grid. The legend's empty-cell line (`_` = `words.empty`) appears only when the chart has at least one empty cell. The formatter adds nothing else (no "skip", no turn notes). Lines end with `\n`; no trailing spaces.

### 3.5 Painting and editor state

- **Tools stay in grid space.** Pencil and eraser hit cells through `cellAt`, so they follow the drawing. Line, rectangle, ellipse, gradient, mirror, paste and repeat use columns and grid rows, as in 2b. A peyote "rectangle" therefore has zig-zag top and bottom edges and a brick one zig-zag sides, which is how those stitches look. Mirror maps index to index; on an even-count peyote (left ↔ right) and on peyote top ↔ bottom the copy sits half a bead off, because no bead exists at the exact mirror position. A test pins this (§6), and the hint text says so (§3.9).
- **Fill** follows touching beads: `PaintOptions.neighbours?: (i: number, visit: (j: number) => void) => void`. When it is set, `fill` calls it instead of the inline 4-neighbour step; when unset, the 2b code path runs unchanged. The reducer always passes `stitchRules(stitch, cols, rows).forEachNeighbour` (P4 measures the cost).
- **`editor-state.ts`**: `initEditor` keeps the stored stitch (today it maps everything but stringing to loom, line 132) through `toDesignStitch` (§3.7). `resize` asks `rules.resizeAllowed(edges)` (replaces the stringing check at line 492). `paste` and `repeat` ask `rules.rowShiftAllowed`: paste needs `atRow − clipboard.fromRow`, so the clipboard keeps the first row it was copied from (`fromRow`, new field, set on copy); repeat needs the selection height `h` (all shifts are multiples of h). A refused action returns the same state (no history entry). The rules object is memoised on `(stitch, cols, rows)`.
- **Word chart corner** is component state in `design-editor.tsx`, default `startCorners[0]`, reset to the default when a resize makes it invalid (peyote column parity changes on the right edge).

### 3.6 Size, grams and thread

- **`sizing.ts` `planSize`** gains peyote and brick (count mode inputs stay in grid rows; the form converts, §3.8). Wrist mode, target beadwork `T = (wrist + ease)·10 − clasp` mm:
  - peyote: `rows = round((T − D/2) / D)`; `cols` = given, or `round(widthMm / H)`.
  - brick: `rows = round(T / H)`; `cols` = given, or `round((widthMm − D/2) / D)`.
  - Lengths come from `stitchLayout(...).lengthMm / widthMm` (one formula source). `problem = "too_small"` also when cols < `minCols(stitch)`.
  - Example (cylinder 11/0: D 1.6, H 1.3; wrist 16, ease 1.5, clasp 10, 10 columns): peyote rows 103 (206 peyote rows), beadwork 165.6 mm, finished 175.6 mm, width 13 mm. Brick rows 127, beadwork 165.1 mm, width 16.8 mm; brick with width 17 mm → 10 columns.
- **`stats.ts` `designStats`**: for `kind === "grid"`, `beadworkLengthMm` and `widthMm` come from `stitchLayout`; stringing keeps its per-colour sum. Grams and stock are unchanged.
- **`thread.ts`** (research §3.1): peyote and brick return `{ kind: "needle", threads, totalCm }`. Passes: peyote `2·rows − 1` (rows 1–2 are one pass), brick `rows`. `beaded = passes × widthMm × 1.2`; `threads = max(1, ceil(beaded / 1500))` (1.5 m working lengths); `totalCm = up5((beaded + threads × 300) / 10)` (2 × 15 cm tails per thread). Examples: peyote 40 rows, width 13 → 155 cm, 1 thread; brick 50 rows, width 21 → 160 cm, 1 thread; peyote 100 rows, width 13 → 405 cm, 3 threads.

### 3.7 Data, validation, service (no migration)

- **No migration** (P6: `stitch` is unconstrained text; P7: `db:generate` must report no changes). Existing loom and stringing rows are untouched.
- **`app/lib/domain.ts`**: `DESIGN_STITCHES = ["loom", "peyote", "brick", "stringing"]`. New `toDesignStitch(value: string): DesignStitch` (the stored value when it is one of the four, else `"loom"`); it replaces the three local mappings (`editor-state.ts:132`, `design-editor.tsx:186`, `design-card.tsx:51`) and `designStitch()` in `designs.ts:53`.
- **Input schemas.** No new field. Who may set what:

| Schema | Fields (all user-settable) | Change in 3a |
|---|---|---|
| `designCreateSchema` | name, stitch, bead, cols, rows, wristCm, easeCm, claspMm, cord, collection | `stitch` accepts 4 values; refine `cols ≥ minCols(stitch)` (path `cols`); stringing `cols = 1` stays; `cord` is still stored only for stringing (service) |
| `designSaveSchema` | revision (compared only), cols, rows, grid, mask, palette | none; the stitch is not in it, so a save can never change the stitch |
| `designSettingsSchema` | name, wristCm, easeCm, claspMm, cord, collection | none |

  Server-owned fields stay out of every schema, as in 2a §3.11: id, userId, stored revision, preview, beadworkLengthMm, palette hex/code/label copies, timestamps.
- **`designs.ts`**: `save` refuses `cols < minCols(stitch)` with `InventoryError("invalid", …, "cols")` (the save route already maps `invalid`; the stitch comes from the stored row, never from input). `beadworkLength` passes the real stitch, so peyote stores `rows·D + D/2` and brick `rows·H`. `create`, `duplicate`, `list`, `get`, `remove`: no change; every query keeps `own = eq(design.userId, userId)`.
- **"At most one" rules:** none new in 3a, so no new unique index and no two-writes test.
- **Routes:** no new route. `design-new.tsx` already maps `invalid` with a field to `errors[field]`.

### 3.8 Canvas and UI (designer specifies the look; implementer wires)

- **`grid-canvas.tsx`**: boxes, hit tests and visible cells already come from the layout, so the stagger draws without new drawing code. Changes: guides read `layout.cols/rows/kind` instead of inferring them (lines 528–533 infer cols from `width / box(0).w`, wrong for brick); straight guides only where lines are straight: loom both ways, peyote vertical only, brick horizontal only, strand none. The selection overlay outlines the selected cells' boxes (zig-zag for peyote). Sprites need no change (they fill the box).
- **`canvas-view.ts` `cursorStep`**: use `layout.cols` and `layout.kind` instead of inferring (line 143–145). Arrows move in grid space.
- **`design-editor.tsx`**: `stitchLayout` with the real stitch; the grid wording (`canvas`, `cursorCell`, header size) for every `kind === "grid"`, with peyote's row count shown as `chartRowCount`; Word chart button in the top bar; mirror buttons as today for grid kinds.
- **Word chart dialog** (`word-chart-dialog.tsx`, new): title, start-corner picker showing only `startCorners` (none for stringing), a one-line hint for peyote (§3.9), the legend, the chart in a `<pre>` that scrolls inside the dialog (never wider than 375 px, B15 lesson), and Copy. Copy calls `navigator.clipboard.writeText` (P1); on success a toast; on rejection an error toast and the `<pre>` text is selected so the user can copy by hand. The chart is built from the current editor state (unsaved edits included), with `useMemo` on grid, palette and corner.
- **`/designs/new`** (`design-new-view.tsx`): four stitch tiles with hints (2 × 2). Choosing peyote or brick switches the bead to `cyl-11` unless the user already picked one. Wrist mode: width in columns or mm for loom, peyote and brick. Count mode: peyote's second field is **peyote rows**, even only (step 2, min 2; an odd value shows `new.peyoteRowsEven` and blocks Create); the hidden `rows` field posts half of it. Summary shows `cols × chartRowCount`, bead count, even or odd count for peyote.
- **Resize dialog**: peyote left-edge and brick top-edge inputs step by 2, with the pair hint; Apply disabled when `resizeAllowed` is false.
- **Selection bar**: paste and repeat disabled with the brick hint when `rowShiftAllowed` is false.
- **Stats panel**: the `needle` thread line.
- **List card** (`design-card.tsx`, `design-preview.tsx`): preview drawn with the stagger by preview column (peyote) or row (brick) parity; size `cols × chartRowCount` for every grid stitch.

### 3.9 i18n keys (prefix `designs.`, en and pl)

`new.peyoteHint`, `new.brickHint`, `new.peyoteRows`, `new.peyoteRowsEven`, `new.evenCount`, `new.oddCount`; `editor.wordChart`; `wordChart.title`, `wordChart.description`, `wordChart.start`, `wordChart.peyoteStartHint`, `wordChart.row`, `wordChart.rows`, `wordChart.strand`, `wordChart.empty`, `wordChart.legend`, `wordChart.copy`, `wordChart.copied`, `wordChart.copyFailed`; `corner.top-left`, `corner.top-right`, `corner.bottom-left`, `corner.bottom-right`; `resize.peyotePairs`, `resize.brickPairs`; `selection.brickRowPairs`; `editor.mirrorOffsetHint`; `stats.threadNeedle`, `stats.threadLengths` (plural). Existing `stitch.peyote` ("Ścieg peyote") and `stitch.brick` ("Ścieg ceglany") are re-checked by content-i18n (index decision 7).

## 4. Steps

Owners: **I** implementer, **D** designer, **T** tester, **C** content-i18n, **S** security-auditor, **V** verifier, **Ch** chief. "∥" = can run at the same time as the other "∥" steps of its group.

Ports, browser contexts, builds and sign-in: exactly as 2b §4 "Ports, browser contexts and builds" (designer :5280; tester :5281 dev and :5282 preview; implementer :5283 only if a brief asks; verifier :5284; never :5173; sign-in only through `e2e/designer-login.js`; one build at a time).

| # | Step | Files | Owner | Depends on |
|---|---|---|---|---|
| **Group A** | | | | |
| 3a.0 ∥ | **Probes and seed.** P1 (clipboard) on :5281. Extend the seed with `MODES` for peyote and brick, including a 6 × 4 peyote with a known pattern for the chart rows | `e2e/designer-probes/p1-clipboard.js`, `e2e/designer-2a-seed.mjs` | T | index Q1 answered (D1–D4) for the seed's expected chart: done 2026-12-04 |
| 3a.1 ∥ | **Pure modules** §3.2–§3.6: `stitches/*` (delete `layout.ts`, update its imports), `word-chart.ts`, `pattern.ts` (`neighbours`), `sizing.ts`, `stats.ts`, `thread.ts`, `canvas-view.ts` (`cursorStep`) | `app/lib/beading/stitches/{index,shared,loom,stringing,peyote,brick}.ts`, `app/lib/beading/{word-chart,pattern,sizing,stats,thread}.ts`, `app/lib/designer/canvas-view.ts` | I | D1–D4 confirmed |
| 3a.2 ∥ | **Unit tests, red first** (§6 unit), and the smoke file `e2e/designer-3a.smoke.md` from §6 with every slot empty | `test/beading-{stitches,word-chart,layout,pattern,sizing,stats}.test.ts`, `test/designer-canvas-view.test.ts`, `e2e/designer-3a.smoke.md` | T | interfaces §3.2–§3.6 |
| **Group B** | | | | |
| 3a.3 ∥ | **UI**: word chart dialog, stitch tiles and peyote rows field, resize and selection hints, guides and selection outline per kind, card preview stagger, stats `needle` line. Hands the implementer the new props and where they plug in | `app/components/designer/{word-chart-dialog,design-new-view,resize-dialog,selection-bar,grid-canvas,design-preview,stats-panel}.tsx` | D | 3a.1 types |
| 3a.4 ∥ | **State, schema, service**: `domain.ts`, `schemas.ts`, `designs.ts`, `editor-state.ts` (§3.5, §3.7). Run `db:generate` and report "no changes" (P7) | `app/lib/domain.ts`, `app/lib/schemas.ts`, `app/server/inventory/designs.ts`, `app/lib/designer/editor-state.ts` | I | 3a.1 |
| 3a.5 ∥ | **Tests for 3a.4**, red first, run after 3a.4 | `test/designs.test.ts`, `test/design-routes.test.ts`, `test/designer-editor-state.test.ts` | T | interfaces §3.5, §3.7 |
| **Group C** | | | | |
| 3a.6 | **Wiring**: `design-editor.tsx` (§3.8), `design-card.tsx`, en keys and a pl draft (§3.9) | `app/components/designer/{design-editor,design-card}.tsx`, `app/locales/{en,pl}/translation.ts` | I | 3a.3, 3a.4 |
| 3a.7 | **Copy pass**: en and pl for §3.9, including `ui/` literals and the page titles touched; brick and peyote terms; corner names | `app/locales/{en,pl}/translation.ts` | C | 3a.6 |
| 3a.8 | **Sync run**: `pnpm --dir studio typecheck` and `pnpm --dir studio test` (full suite) | – | Ch | 3a.2, 3a.5, 3a.7 |
| **Group D** | | | | |
| 3a.9 | **Speed gate** on a production build (:5282): P3, P4, P5, numbers into N1–N5 of the run log. On a miss: §7 "Performance" fixes, designer then tester re-measures; still missing → chief to the user | `e2e/designer-probes/{r10-perf-prod,r2b-tools-perf,p5-word-chart-perf}.js`, `e2e/designer-3a.smoke.md` | T, D | 3a.8 |
| 3a.10 | **Smoke run**: every row of §6 smoke, results written as it goes; P2 probe in row 4 | `e2e/designer-3a.smoke.md`, `e2e/designer-probes/p3a-hits.js` | T | 3a.9 |
| 3a.11 | **Gate**: the chief reads the run log (not the summary); every row has a result | – | Ch | 3a.10 |
| 3a.12 ∥ | **Verifier** against §5 | – | V | 3a.11 |
| 3a.12 ∥ | **Security review** of the `designs.ts` and `schemas.ts` diff (validation, scoping) | – | S | 3a.11 |
| 3a.13 | Regression tests for each finding (T), fixes (I), re-verify; then retro | as found | T, I, V, Ch | 3a.12 |

## 5. Acceptance criteria

- **G1** `/designs/new` offers loom, peyote, brick and stringing, each with a hint; peyote and brick preselect the cylinder 11/0 bead unless the user chose one.
- **G2** Count mode, peyote, 10 columns and 20 peyote rows: Create stores `stitch = "peyote"`, `cols = 10`, `rows = 10`, and the editor header and list card show `10 × 20`. An odd peyote-rows value blocks Create with `new.peyoteRowsEven`.
- **G3** In a peyote design the odd columns (2nd, 4th, …) are drawn half a bead lower; a click anywhere on a drawn bead paints that bead; a click in the notch above an odd column paints nothing (P2, at dpr 1, 2, 3).
- **G4** In a brick design the odd grid rows (2nd, 4th, … from the top) are drawn half a bead to the right; same hit-test rule as G3.
- **G5** Wrist mode numbers match §3.6's example in the `/designs/new` summary, the Materials panel and the list card (peyote ≈ 17.6 cm finished, 206 rows; brick 127 rows, width 16.8 mm).
- **G6** The Materials panel shows, for peyote and brick, one thread total (≈ cm) and the number of 1.5 m lengths, per the §3.6 formula; loom and stringing thread lines are unchanged.
- **G7** Fill on peyote and brick spreads to every touching bead of the same colour (6 neighbours, §3.2) and is one undo step; fill on loom and stringing is unchanged.
- **G8** Resize: on peyote, an odd change on the left edge cannot be applied; on brick, an odd change on the top edge cannot be applied; any change on the other edges can. After an allowed resize, every kept bead keeps its stagger (its box relative to its neighbours is unchanged).
- **G9** Brick: paste at an odd row distance and repeat of an odd-height selection are disabled with the hint; on loom and peyote they work as in 2b.
- **G10** Mirror on peyote and brick maps cell to mirror cell in grid space (pinned by a test), and the editor shows `editor.mirrorOffsetHint` when the copy is half a bead off.
- **G11** The word chart dialog opens from the editor for all four stitches and offers exactly `startCorners`: loom 4, brick 4, peyote even BL and TR, peyote odd TL and TR, stringing no picker.
- **G12** The chart text equals `formatWordChart` of the §3.3 order for the chosen corner, reflects unsaved edits, and its legend lists symbol, code, name and count. Copy puts exactly that text on the clipboard; when the clipboard refuses, an error toast shows and the text is selected (P1).
- **G13** The keyboard cursor moves one grid step per arrow on peyote and brick and never leaves the grid (no inferred column count).
- **G14** Server: create and save refuse `cols < 2` for peyote and brick (`InventoryError("invalid")`, field `cols`; the route answers 400 with `errors.cols`); an unknown stitch is refused; a saved peyote design stores `beadworkLengthMm = rows·D + D/2`; duplicate keeps the stitch; another user cannot read, save, duplicate or delete it.
- **G15** Existing loom and stringing designs open, paint, save, duplicate and resize as before (2a/2b regression smoke rows), and their stored `beadworkLengthMm` is unchanged after a save.
- **G16** Speed on a production build, 4× CPU, 150 × 200 peyote and 150 × 200 brick: pencil handler + render p95 ≤ 16 ms; fill of the whole grid ≤ 100 ms; zoomed-out scroll frame p95 ≤ 16 ms; pinch longest task ≤ 50 ms; word chart of a 30 × 1 000 peyote built ≤ 100 ms and dialog open long task ≤ 200 ms (P3–P5).
- **G17** Every new string is in en and pl; `locales.test.ts` passes; content-i18n has confirmed the brick and peyote terms and the corner names.
- **G18** `pnpm --dir studio typecheck` and `pnpm --dir studio test` pass; `db:generate` reports no schema changes.
- **G19** `after deploy`: on production, create a small peyote design, open the word chart, Copy, and paste it into a note in the user's Safari (P1 on https and real Safari).

## 6. Tests

**Unit (workerd)**, written red first in step 3a.2:
- `test/beading-stitches.test.ts` (new):
  - boxes, width, height, lengthMm, widthMm per stitch (table §3.2), peyote with cols 2 and 7, brick with rows 1 and 2;
  - `cellAt`: bead centres; points 1e-6 mm inside each edge; the notch above an odd peyote column and beside an odd brick row → −1; outside → −1;
  - `cellsIn` equals a brute-force overlap scan over 40 fixed rectangles per stitch (edges touching only do not count);
  - neighbours: for every cell of peyote 4 × 3, 5 × 3 and brick 4 × 3, 4 × 4, `forEachNeighbour` equals the brute-force "boxes share an edge of positive length" set; each neighbour once; symmetric. Named cases: peyote cell 5 → {1, 4, 6, 8, 9, 10}, cell 6 → {1, 2, 3, 5, 7, 10} (near miss: 9 is not a neighbour of 6); brick cell 5 → {1, 2, 4, 6, 9, 10}, cell 9 → {4, 5, 8, 10} (near miss: 6);
  - `startCorners` per stitch and parity; `chart()` equals every §3.3 fixture; RangeError for the near-miss corners; property: for every stitch, cols 2…7, rows 1…5 and every valid corner, the chart lists every cell exactly once and `rows` numbers run 1…`chartRowCount`;
  - `resizeAllowed` and `rowShiftAllowed` tables, including peyote left −2/−1/+1/+2, brick top ±1/±2, and cols falling below 2;
  - `minCols`.
- `test/beading-layout.test.ts`: kept, imports from `stitches`; every loom and stringing assertion unchanged (regression).
- `test/beading-word-chart.test.ts` (new): runs merge equal neighbours along the pick-up order; empty runs as `_`; a line of only empty cells; peyote first line label `Rows 1–2`; `ltr`/`rtl` arrows; strand line; legend with and without a code; word chart legend omits the empty line when no cell is empty; exact text of the 6 × 4 seed pattern for bottom-left and top-right; no trailing spaces; a 30 × 1 000 chart builds (size check only; speed is P5).
- `test/beading-pattern.test.ts`: fill with `neighbours` on peyote and brick fixtures (joins through the offset neighbour; near miss stops where the boxes do not touch); fill without `neighbours` unchanged (existing tests); mirror on a 6-column peyote maps c ↔ 5 − c and k ↔ R − 1 − k (pins §3.5).
- `test/beading-sizing.test.ts`: §3.6 examples (peyote and brick, wrist with cols and with mm; count mode); `too_small` for cols 1 on peyote and brick.
- `test/beading-stats.test.ts`: peyote and brick lengths and widths; the three thread examples of §3.6; loom and stringing thread unchanged.
- `test/designer-canvas-view.test.ts`: `cursorStep` on brick 10 × 4 (right from the last column stays; old inference would have read 11 columns) and peyote 6 × 4.

**D1 integration (workerd, migrations applied)**, step 3a.5:
- `test/designs.test.ts`: creates a peyote design and reads it back (P6); creates a brick design; create with cols 1 → `invalid`/`cols` for peyote and brick; save with cols 1 → `invalid`/`cols`; save of a 10 × 10 peyote (cylinder 11/0) stores `beadworkLengthMm = 16.8`; brick 10 × 10 stores 13; a stitch `"kite"` is refused; duplicate keeps `stitch`; user B gets `null` / `not_found` for user A's peyote design on get, save, duplicate, remove; loom and stringing stored lengths unchanged (existing tests still pass).
- `test/design-routes.test.ts`: POST `/designs/new` with peyote → 302 to the editor; with brick and cols 1 → 400 with `errors.cols`.
- `test/designer-editor-state.test.ts`: `initEditor` keeps `peyote` and `brick`; resize refused for peyote left ±1 and brick top ±1 (state unchanged, no history), allowed for ±2; fill in a peyote doc uses 6 neighbours; brick paste at odd distance and repeat of an odd-height selection refused; copy stores `fromRow`.
- No "at most one" rule in 3a, so no `Promise.allSettled` race test.

**Smoke checklist and run log** `studio/e2e/designer-3a.smoke.md` (tester writes it in 3a.2 with the 2b file's header rules: result per viewport 1280 / 375 / 768*, build, numbers, evidence; console errors and failed requests fail the run). Rows:
1. `/designs/new`: four tiles, hints, bead switch to cylinder (G1); 1280, 375.
2. Count mode peyote 10 × 20 → editor and card show 10 × 20; odd rows blocked (G2).
3. Wrist mode peyote and brick: summary, Materials panel, card agree (G5); thread line (G6).
4. Hit test at dpr 1, 2, 3, notches (G3, G4, P2; `p3a-hits.js`).
5. Pencil, fill (6 neighbours), undo, redo on peyote and brick (G7).
6. Resize pairs on both edges, stagger kept (G8); remount: reload after resize, drawing identical.
7. Brick paste and repeat parity (G9); mirror hint (G10).
8. Keyboard cursor on peyote and brick (G13).
9. Word chart: corners per stitch (G11); seeded 6 × 4 text equals the fixture; an unsaved edit shows (G12).
10. Copy in Chromium and WebKit; the refusal path with the permission denied (G12, P1).
11. Dialog at 375: no horizontal page overflow, `<pre>` scrolls inside, touch targets measured at the hit area (≥ 44 px).
12. Dark mode: stagger, dialog, card preview.
13. Remount: reload the editor; the corner returns to the default (documented, not saved).
14. Regression: loom and stringing open, paint, save, duplicate, resize; 2b rows 1–5 re-run (G15).
15. Speed tables N1 pencil, N2 fill, N3 zoomed-out scroll, N4 pinch, N5 word chart: build, viewport, CPU slowdown, each value against its budget (G16).

## 7. Risks and assumptions

- **Security.** No new route, no new input field. The stitch enum widens; `cols ≥ 2` is checked in the schema and again in `save` from the stored stitch. Every design query keeps `own` (cross-user tests in §6). The word chart is built in the browser from data the page already has; Copy only writes to the clipboard. No import, SSRF, OAuth or R2 change.
- **Migrations.** None (P6, P7). Rollback: an older Worker maps `peyote` and `brick` to `loom` when it draws, and its save does not write the stitch, so a rollback shows those designs without the stagger but does not change their stored stitch.
- **Domain correctness.** D1–D4 are reasoned, not observed. A wrong rule would make every chart of that stitch wrong, and Phase 4 builds on it. Mitigation: the user confirms them (index Q1) before 3a.1's chart code is kept (confirmed 2026-12-04: "Rules OK, start 3a"); the fixtures in §3.3 are what they confirm.
- **Performance.** Peyote blocks on one grid row sit at two heights, so zoomed-out runs do not join (P3). Fix 1: `blockRuns` also joins blocks down a column (same `x` and `w`, touching `y`), with peyote's `cellsIn` order switched to column-major for drawing only. Fix 2: draw the zoomed-out view at the 2b block size from a cached offscreen image, redrawn only for changed cells. Still missing after both: the chief takes the numbers to the user. Fill through a callback (P4): fix is a precomputed `Int32Array` neighbour table per (stitch, cols, rows), built once.
- **Workers.** Nothing new runs on the server except the same `designStats` call per save, now with the real stitch (same cost).
- **Runtime claims** relied on: P1 (clipboard), P2 (hit test at half offsets), P3–P5 (speed), P6 (cited), P7 (`db:generate`). See `beadbrush-parity-probes.md`.
- **Assumption:** grid-space tools (§3.5) are acceptable for 3a; a user who wants mm-space shapes or exact mirrors raises it after using it (index "Later").

## 8. Open questions

1. D1–D4 (index Q1): does the user confirm the peyote and brick rules and the §3.3 examples? Answered 2026-12-04: "Rules OK, start 3a". No longer blocks 3a.1 or 3a.0.
2. Peyote rows in `/designs/new` count mode: even only (this plan) or odd allowed with the top half-row left empty? Default even only; odd would add a locked top half-row and a mask on create.
3. Should the start corner be saved per design now (needs a migration in 3a) or with Phase 4's `tracker_state` (this plan)?
4. Word chart for stringing: keep the one-line strand chart (this plan) or hide the button for stringing?
5. Polish wording of "word chart" (`wordChart.title`) and of the corner names: content-i18n proposes, user confirms if unsure.

## 9. Decisions made in this plan (defaults the chief may overrule)

1. The stored grid stays dense and rectangular for every stitch; the stagger lives only in `stitches/`.
2. Odd peyote columns and odd brick rows are the offset ones; pair rules keep the stagger on resize, paste and repeat.
3. Tools other than pencil, eraser and fill work in grid space.
4. Only the peyote two-row start and the brick ladder start are charted.
5. The start corner is not saved in 3a.

# BeadBrush parity: runtime claims, domain claims and their probes

Part of the BeadBrush parity plan. Start at the index, `docs/plans/beadbrush-parity.md`. Parts cite claims here by id (P1, D1, ...). Each claim is probed (test name or doc quote) or marked `unverified`. The chief gets every `unverified` claim probed before the code that depends on it is kept.

Ids: **P** = runtime behaviour (browser, workerd, D1, a library). **D** = beading domain rule (how a stitch is really worked); a beader confirms these, not a test. Later phases add their own ids here (P10+, D10+).

## Phase 3a (`docs/plans/beadbrush-parity-phase-3a.md`)

### Runtime claims

| # | Claim | Relied on by | Status and probe |
|---|---|---|---|
| P1 | `navigator.clipboard.writeText(text)` called inside a click handler resolves on `http://localhost:<port>` and on `https://` in Chromium, WebKit (Safari) and Firefox, for text up to ~250 KB. It rejects (it does not throw synchronously) when the page lacks the clipboard-write permission or focus | 3a §3.8 (Copy button), G12 | probed 2026-12-04 by tester on :5281 (`e2e/designer-probes/p1-clipboard.js`, detail in `e2e/designer-3a.smoke.md` 'P1 detail'): Chromium resolves when write is granted and rejects with NotAllowedError (async) when it is not; WebKit (Playwright) resolves and a 256 000-char paste reads back equal; WebKit refusal can't be produced in Playwright, so smoke row 10 tests refusal in Chromium only; smoke rows 9–10 must grant clipboard-write. Firefox not run (optional); real Safari on https after deploy (G19). |
| P2 | The canvas hit test (mm arithmetic in `cellAt`) and the drawn bead agree at half-bead offsets: at device pixel ratios 1, 2 and 3, a click 1 device px inside any edge of a drawn peyote or brick bead paints that bead, and a click in the empty notch above an offset peyote column (or beside an offset brick row) paints nothing | 3a §3.2, §3.8; G3, G4 | `unverified`. **Tester, step 3a.10**, `e2e/designer-probes/p3a-hits.js` (adapted from 2a `r25-sharp-hits.js`), smoke row 4. Loom precedent: R25 in `docs/plans/bead-designer-phase-2-probes.md` |
| P3 | The canvas renderer meets the 2b speed budgets on a 150 × 200 peyote design and a 150 × 200 brick design (production build, 4× CPU): pencil handler + render p95 ≤ 16 ms; zoomed-out scroll frame p95 ≤ 16 ms; pinch longest task ≤ 50 ms. Risk: `blockRuns` joins flat blocks only along a line with the same `y` (`app/components/designer/block-runs.ts`), and peyote neighbours on a grid row sit half a bead apart, so zoomed-out peyote draws up to 30 000 quads instead of a few hundred runs | 3a §3.8, G16 | `unverified`. **Tester, step 3a.9**, `e2e/designer-probes/r10-perf-prod.js` and `r2b-tools-perf.js` with a `STITCH` setting; numbers into tables N1, N3, N4 of `e2e/designer-3a.smoke.md`. Fixes on a miss: 3a §7 "Performance" |
| P4 | Flood fill with a neighbour callback (`PaintOptions.neighbours`, one closure call per visit, about 180 000 calls on 30 000 cells with 6 neighbours) takes ≤ 100 ms from input to painted frame at 4× CPU | 3a §3.5, G16 | `unverified`. **Tester, step 3a.9**, `r2b-tools-perf.js` fill rows for peyote and brick (table N2). 2b measured 34.2 ms for the inline 4-neighbour fill on loom |
| P5 | Building the word chart of the worst case, a 30 × 1 000 peyote (30 000 cells, 1 999 lines, every bead a different colour from its neighbour, so 30 000 runs and ~200 KB of text), takes ≤ 100 ms, and opening the dialog with that text in a `<pre>` has no long task over 200 ms, at 4× CPU | 3a §3.4, §3.8, G16 | `unverified`. **Tester, step 3a.9**, new `e2e/designer-probes/p5-word-chart-perf.js` (table N5) |
| P6 | D1 stores any text in `design.stitch`, so `peyote` and `brick` need no migration | 3a §3.7 | **Cited**: `migrations/0002_loose_morph.sql` line 5 is `` `stitch` text NOT NULL `` with no CHECK constraint. Also shown by the D1 test "creates a peyote design and reads it back" (`test/designs.test.ts`, step 3a.5) |
| P7 | `db:generate` after step 3a.4 writes **no** migration (no schema change in `app/server/db/schema.ts`) | 3a §3.7 | **Confirmed** 2026-12-04: `db:generate` reported "No schema changes, nothing to migrate" in step 3a.4 |

### Domain claims (a beader confirms)

These are derived from first principles in 3a §3.3. Tests pin them, but a test only proves the code follows the rule, not that the rule matches real beadwork. Index Q1 asks the user to confirm them before step 3a.1's chart code is kept; if the user answers otherwise, only `stitches/peyote.ts`, `stitches/brick.ts` and their fixtures change.

| # | Claim | Status |
|---|---|---|
| D1 | Flat peyote with a two-row start: the beads of rows 1 and 2 are strung together, and the **last** bead strung must be a row 1 bead, because row 3 starts by skipping it. So with odd columns drawn half a bead lower: even count → valid starts are bottom-left (reading →) and top-right (←); odd count → top-left and top-right; never bottom corners for odd count | confirmed by the user 2026-12-04 ('Rules OK, start 3a'). Research §5 ("for each short end there is exactly one valid starting corner") agrees for even count |
| D2 | Peyote rows after the first line alternate direction; row 3 runs against rows 1–2 | confirmed by the user 2026-12-04 ('Rules OK, start 3a') |
| D3 | Brick stitch from a ladder: any of the 4 corners is a valid start, and rows alternate direction | confirmed by the user 2026-12-04 ('Rules OK, start 3a'). Research §5 covers increase and decrease starts, which make both ends workable |
| D4 | Loom: every row is picked up from the same side, so all rows of a loom chart read in one direction | confirmed by the user 2026-12-04 ('Rules OK, start 3a'). BeadBrush's guide says loom rows are "worked from the same side" (research-BB §1.8, Bead Mode auto-turn note) |

## Phase 3c (decisions: `docs/adr/0010-drop-count-and-fringe-in-the-grid.md`)

### Domain claims (a beader confirms)

Proposed in the 3c prep and confirmed by the user on 2026-12-09, as Q1 did for D1–D4. If the user answers otherwise, only `app/lib/beading/stitches/` and its fixtures change.

| # | Claim | Status |
|---|---|---|
| D10 | A peyote or brick row with **Drop count** N has a column count that is a multiple of N, and the valid **Start corners** follow the parity of the number of **Stitch groups** in a row (cols ÷ N), as D1 does for 1-drop columns | Confirmed by the user 2026-12-09 |
| D11 | N-drop peyote keeps the vertical offset of half a bead (D/2) between neighbouring **Stitch groups** | Confirmed by the user 2026-12-09 |
| D12 | N-drop brick offsets every other row by N·D/2 (half a **Stitch group**) | Confirmed by the user 2026-12-09 |
| D13 | **Start methods**: the peyote starter strip reads Row 1 as its own **Line**, then Row 2 as its own **Line** in the other direction; the brick two-row start picks up rows 1 and 2 together as one **Line**, like peyote's "Rows 1–2"; the peyote starter strip uses the same **Start corners** as "Rows 1–2"; the bead order within each matches how a beader works them | Confirmed by the user 2026-12-09 |
| D14 | Brick **Fringe**: one **Fringe strand** hangs under each bead of the body's bottom row and is read top to bottom; an empty cell ends the strand; the **Fringe strands** come after all body **Lines**, starting on the side of the **Start corner** | Confirmed by the user 2026-12-09 |

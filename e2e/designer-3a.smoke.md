# Designer 3a smoke check and run log

Plan: `docs/plans/beadbrush-parity-phase-3a.md`, §6 "Smoke checklist and run log", acceptance G1–G19. Runtime
claims P1–P7: `docs/plans/beadbrush-parity-probes.md`.

**This file is the run log.** The tester fills each slot while running, not afterwards: the probe slot in step 3a.0,
speed tables N1–N5 (row 15) in step 3a.9, every other row in step 3a.10. The chief reads this file (not the tester's
summary) in step 3a.11; the verifier only samples it.

Rules for the run:
- Result cells: `pass`, `fail: <what>` or `not run: <why>`, one per viewport. `–` means the row is not run at that
  viewport by design. Rows marked * are also run at 768 × 1024.
- Each row also gets the build (`dev :5281` or `preview :5282`), what the page showed or the numbers, and the
  evidence file in `e2e/evidence/` (git-ignored).
- A failure gets a regression test (or a remount row) and its name goes in the Evidence cell.
- Every numbers slot gets a number. "Pass" means within the budget.
- Ports: dev :5281, preview :5282. Never the user's :5173. Own browser context, own throwaway users, sign-in only
  through `e2e/designer-login.js`. No cookies, passwords or home-folder paths in tool calls, output or this file.
- Seed: `e2e/designer-login.js` with `MODES` from `e2e/designer-2a-seed.mjs` (3a modes: `peyote6x4`, `peyote7x4`,
  `brick5x3`, `bigPeyote`, `bigBrick`, `wordPeyote`).
- Fail the run on any console error on the design pages, and on any 4xx/5xx request except deliberate ones (a 400
  from an invalid create in row 2, a conflict 409). List them under "Console errors seen" and "Failed requests".
- Touch targets: measure the hit area (`document.elementFromPoint` on a 2 px grid, plus a CDP touch tap near the far
  corner), not the element's box.

## Setup

| Item | Value |
|---|---|
| Commit | `454b6fb` + working tree (43 changed files), same tree for 3a.9 and 3a.10 |
| Dev server (tester) | :5281 (`pnpm --dir studio dev --port 5281 --strictPort`); title says Cimelia: yes ("Sign in · Cimelia Studio", 3a.10) |
| Production preview (tester) | :5282 (`pnpm --dir studio build`, then `pnpm exec vite preview --port 5282 --strictPort` in `studio/`); title says Cimelia: yes ("Designs · Cimelia", 3a.9) |
| Browser and version | Playwright Chromium `HeadlessChrome/159.0.8154.6` (own launch, `e2e/designer-probes/run-node.cjs`); Playwright WebKit 27.2 for row 10 |
| Browser context | own context, created and tagged by `e2e/designer-login.js` (`LABEL`); no storage state on disk |
| Test user | `e2e+tester-<timestamp>@example.test` (never the user's account) |
| Seed ids | Throwaway per run: 3a.9 `bigPeyote`, `bigBrick`, `bigPeyoteEmpty`, `bigBrickEmpty`, `wordPeyote`; 3a.10 parts make their own small designs in the page (same form posts as the seed), row 11 uses `wordPeyote`. Ids are not kept |
| Viewports | 1280 × 800 and 375 × 812, light and dark; rows marked * also 768 × 1024 |
| Console errors seen | none (3a.9 and 3a.10: every run's `errors` list empty, Chromium and WebKit) |
| Failed requests | none (no 4xx/5xx in any run; row 2's odd count is blocked in the form, so no deliberate 400 was sent) |

## Probes

| # | Claim | Step | Result | Evidence |
|---|---|---|---|---|
| P1 | `navigator.clipboard.writeText` in a click handler on `http://localhost`, 250 KB | 3a.0 | **pass** (2026-12-04, dev :5281, `e2e/designer-probes/p1-clipboard.js`, run twice, same result). Details below | `3a0/p1-clipboard.jsonl` |
| P2 | Hit test at half-bead offsets, dpr 1/2/3 | 3a.10 (row 4) | **holds** (2026-12-04, dev :5281): 128 edge clicks and 32 notch clicks over dpr 1/2/3 at 1280 and dpr 3 at 375, all as expected | row 4, `3a-smoke/r4-hits-*.png` |
| P3 | Renderer speed, 150 × 200 peyote and brick | 3a.9 (N1, N3, N4) | **partly holds** (2026-12-04, preview :5282, 4×): N1 pass (p95 ≤ 10.9), N4 pass (no task over 50), N3 pass at 375 but **miss at 1280** for both stitches (worst 27.3 peyote, 24.7 brick; runs vary 12–27, few-frame samples). The 30 000-quad block-mode case did not occur while scrolling: at every zoom that scrolls the beads are ≥ 3.8 px and drawn as sprites (≈ 2 500 drawImage per scroll frame, as loom). **Re-run 2026-12-04 with ≥ 60 frames per run, 5 runs: N3 holds at 1280 for both** (worst 13.1 peyote, 12.6 brick; the 3a.9 misses were few-frame samples) | `3a-smoke/n-*.json`, N1, N3, N4; `3a-rerun/n3-*.json` |
| P4 | Fill through the neighbour callback ≤ 100 ms | 3a.9 (N2) | **fails for peyote at 1280** (99.9 / 166.5 / 129.5 ms); holds for brick (49 / 71.8) and for both at 375 (≤ 71) | N2. **Re-run after the table fix (2026-12-04): fill itself holds** (≈ 2.5 ms of a 117–124 ms input-to-frame at peyote 1280; brick and 375 pass); the end-to-end N2 budget still fails for peyote 1280 because of the full redraw (N2 re-run rows) |
| P5 | Word chart 30 × 1 000 peyote: build ≤ 100 ms, dialog open long task ≤ 200 ms | 3a.9 (N5) | **holds**: build ≤ 11.6 ms, dialog open longest task 110 ms (1280) / 92 ms (375); text 145.5 KB, not ~200 KB | N5 |

### P1 detail (step 3a.0, 2026-12-04)

String: 256 000 UTF-16 code units of word-chart-like text (includes `→`, `←`, `–`). The probe adds a button to
`/login` (no sign-in) and clicks it for real; the click handler calls `writeText` and records how the promise ended.
Read back with `navigator.clipboard.readText()`, or, when the page may not read, by pasting into a textarea
(Meta+V).

| Browser | Permissions | `writeText` | Read back |
|---|---|---|---|
| Playwright Chromium 159.0.8154.6 | `clipboard-read` + `clipboard-write` granted | returns a Promise; **resolved** | `readText`: 256 000, equal |
| Playwright Chromium 159.0.8154.6 | none granted (fresh context) | Promise **rejected**, `NotAllowedError` "Write permission denied." (no synchronous throw) | – |
| Playwright Chromium 159.0.8154.6 | `clipboard-read` only | Promise **rejected**, `NotAllowedError` "Write permission denied." | – |
| Playwright Chromium 159.0.8154.6 | `clipboard-write` set to denied through CDP `Browser.setPermission` (`clipboard-sanitized-write` is not a valid CDP name; `clipboard-write` is) | Promise **rejected**, `NotAllowedError` "Write permission denied." | – |
| Playwright WebKit 27.2 | Playwright cannot grant (`grantPermissions`: "Unknown permission: clipboard-write") | returns a Promise; **resolved** | `readText` rejected (`NotAllowedError`); paste into a textarea: 256 000, equal |
| Playwright WebKit 27.2 | none granted | returns a Promise; **resolved** | paste: 256 000, equal |

What this means for 3a:
- The claim holds for the success path in Chromium (with write granted) and WebKit, and the refusal is a rejected
  promise, never a synchronous throw. Copy can rely on `.then`/`.catch` alone (§3.8).
- Headless Chromium **refuses by default** in a fresh Playwright context. Every smoke check of the Copy success path
  in Chromium (rows 9, 10) must grant `clipboard-write` first; without it the run sees the refusal path. Row 10's
  refusal path needs no setup in Chromium.
- WebKit cannot be made to refuse through Playwright permissions, so the WebKit refusal path is not reachable this
  way; row 10 tests the refusal in Chromium only.
- Not covered here: Firefox (optional in P1), real Safari on https (G19, `after deploy`), a window without focus.

## Rows

| # | Do | Expect | Acc. | 1280 | 375 | 768* | Numbers | Evidence |
|---|---|---|---|---|---|---|---|---|
| 1 | `/designs/new`: look at the stitch tiles; pick peyote, then brick, with and without choosing a bead first | Four tiles (loom, peyote, brick, stringing) with hints; peyote and brick switch the bead to cylinder 11/0 unless one was chosen | G1 | pass (dev :5281): 4 tiles with hints; bead starts Round 11/0, peyote and brick switch it to Cylinder 11/0 (Delica); Round 8/0 chosen first stays through peyote and brick; peyote → Round 11/0 chosen → brick and loom keep Round 11/0 | pass (same; no horizontal overflow, docW 375) | – | – | `3a-smoke/r1-new-1280.png`, `r1-new-375.png` |
| 2 | Count mode, peyote, 10 columns, 20 peyote rows; Create. Then 21 peyote rows | Stored `stitch = "peyote"`, cols 10, rows 10; editor header and list card show `10 × 20`. 21 shows `new.peyoteRowsEven` and Create is blocked | G2 | pass (dev :5281): stored peyote, cols 10, rows 10; header "Peyote stitch · Cylinder 11/0 (Delica) · 10 × 20"; canvas label "10 columns by 20 rows"; card "10 × 20 · ≈ 2.5 cm". 21 → "Peyote rows must be an even number.", Create disabled, URL unchanged | pass (same; the header size line is `hidden md:block`, so not shown at 375 by design; card shows 10 × 20) | – | – | `3a-smoke/r2-odd-*.png`, `r2-editor-*.png` |
| 3 | Wrist mode (wrist 16, ease 1.5, clasp 10, 10 columns) for peyote and for brick; create both; compare summary, Materials panel, list card; read the thread line | Peyote ≈ 17.6 cm finished, 206 rows, width 13 mm; brick 127 rows, width 16.8 mm; all three places agree. Thread: one total (≈ cm) and the number of 1.5 m lengths | G5, G6 | fail: peyote length differs on the card. Summary and Materials: finished ≈ 17.6 cm, beadwork ≈ 16.6 cm, 10 × 206, width ≈ 13 mm; card ≈ 17.5 cm (stored 165.6 mm beadwork). Brick: 10 × 127, ≈ 17.5 cm, 16.8 mm in all three. Thread: peyote ≈ 410 cm, 3 lengths of 1.5 m; brick ≈ 320 cm, 2 lengths. **Re-run after fix (2026-12-04, dev :5281): pass.** Peyote: summary, Materials and card all ≈ 17.6 cm (stored 103 rows, 165.6 mm); card "10 × 206 · ≈ 17.6 cm", read after leaving the editor for `/designs` (fresh mount). Brick: ≈ 17.5 cm in all three, 10 × 127, 16.8 mm. Thread unchanged (410 cm / 3; 320 cm / 2) | fail: same as 1280 (Materials in the sheet below lg). **Re-run after fix (2026-12-04, dev :5281): pass**, same values as 1280; Materials read in the sheet | – | – | `3a-smoke/r3-list-*.png`, `r3-materials-*-375.png`; re-run: `3a-rerun/r3-list-{1280,375}.png`, `3a-rerun/r3-materials-{peyote,brick}-375.png`, `3a-rerun/r3-rerun.json`; test `designer-card-length.test.ts` |
| 4 | Hit test (`e2e/designer-probes/p3a-hits.js`) on peyote and brick at dpr 1, 2, 3: click 1 device px inside each edge of drawn beads; click in the notch above an odd peyote column and beside an odd brick row | Every edge click paints that bead; notch clicks paint nothing | G3, G4, P2 | pass (dev :5281): dpr 1, 2, 3: peyote and brick 16/16 edge clicks paint exactly that bead, 4/4 notch clicks paint nothing | pass (dpr 3: 16/16 and 4/4 per stitch) | – | dpr 1 / 2 / 3: 32/32 edge and 8/8 notch at each; 375 dpr 3: 32/32, 8/8 | `3a-smoke/r4-hits-{peyote,brick}-{1280,375}-dpr3.png`; probe `e2e/designer-probes/p3a-hits.js` |
| 5 | Pencil, then fill on a region joined only through an offset neighbour, then undo and redo, on peyote and on brick | Fill spreads to every touching bead of the same colour (6 neighbours); one undo step; redo restores it | G7 | pass (dev :5281): peyote and brick 4 × 3: pencil changes cell 11 (1 undo step); fill at cell 4 changes exactly {1, 4} (joined only through the offset neighbour), 1 undo step; undo restores, redo equals the fill | pass (same) | – | – | `3a-smoke/r5-{peyote,brick}-{1280,375}.png` |
| 6 | Resize peyote: left +1 (refused), left +2, right +1. Brick: top −1 (refused), top +2, left +1. Then **remount**: reload the editor | Odd left (peyote) and odd top (brick) cannot be applied; others apply; every kept bead keeps its stagger. After reload the drawing is identical | G8 | pass (dev :5281): peyote left +1 Resize disabled; left +2 → 8 × 4, 24 kept beads, 0 off their stagger; right +1 → 9 × 4, 0 mismatched. Brick top −1 and top +1 disabled; top +2 → 5 × 5, 0 mismatched; left +1 → 6 × 5, 0 mismatched. Reload: drawing identical (peyote 8 × 4, brick 6 × 5) | pass (same) | – | – | `3a-smoke/r6-peyote-*.png`, `r6-brick-*.png` |
| 7 | Brick: copy 1 row, paste at an odd row distance; repeat a 1-row selection. Loom and peyote: the same. Mirror on peyote and brick | Brick: paste and repeat disabled with `selection.brickRowPairs`; loom and peyote work as in 2b. Mirror maps grid cell to mirror cell; `editor.mirrorOffsetHint` shows where the copy is half a bead off | G9, G10 | pass (dev :5281): brick 6 × 6, copied row 1: 1-row selection at odd distance → Paste and Repeat disabled + `selection.brickRowPairs` hint; even distance → Paste enabled (pastes 6 beads), Repeat disabled + hint; 2-row selection → both enabled, no hint. Peyote and loom: all enabled, no hint. Mirror L-R on peyote 6 × 4: pencil at cell 0 paints {0, 5} | pass (same) | – | – | `3a-smoke/r7-brick-odd-*.png`, `r7-mirror-hint-selection-*.png` |
| 8 | Keyboard cursor on peyote 6 × 4 and brick 10 × 4: arrows to every edge, right from the last column | One grid step per arrow; never leaves the grid; right from the last brick column stays put | G13 | pass (dev :5281): one step per arrow (aria-live). Peyote 6 × 4: Right → columns 2…6, then stays 6; Down → rows 2, 3, 4 (grid rows), then stays; back to "Row 1, column 1". Brick 10 × 4: columns 2…10, Right at 10 stays; rows 2…4, stays | – | – | – | `3a-smoke/r8-keys-1280.png` |
| 9 | Word chart on loom, peyote even (`peyote6x4`), peyote odd (`peyote7x4`), brick (`brick5x3`), stringing: corner picker; on `peyote6x4` read the text for bottom-left and top-right; paint one bead without saving, reopen | Corners: loom 4, brick 4, peyote even BL and TR, peyote odd TL and TR, stringing no picker. Text equals the fixture in `test/beading-word-chart.test.ts`; the unsaved edit shows | G11, G12 | pass (dev :5281): loom 4 corners (TL default), brick 4 (BL default), peyote 6 × 4 BL and TR with the rows-1-and-2 hint, peyote 7 × 4 TL and TR, stringing no picker. 6 × 4 text equals the fixture for BL and TR. Unsaved pencil on the empty cell, reopen: legend "A = Black (11)", empty line gone, row 4 "1A, 1C, 1B". Opened from the top-bar button | pass (same; opened from the More menu) | – | – | `3a-smoke/r9-chart-peyote6x4-{1280,375}.png` |
| 10 | Copy in Chromium (`clipboard-write` granted) and WebKit; read the clipboard back. Then Chromium without the permission (refusal) | Clipboard holds exactly the chart text; success toast. Refusal: error toast, the `<pre>` text is selected | G12, P1 | pass (dev :5281): Chromium with `clipboard-write`: toast "Word chart copied", `readText` equals the chart text (216 chars). WebKit 27.2: success toast, paste into a textarea equals it (216). Chromium refused: error toast "Couldn't copy. The text is selected…", 215 chars selected (the whole `<pre>`; `Selection.toString` drops the final newline) | pass (same, all three) | – | – | `3a-smoke/r10-copy-{granted,refused,webkit}-{1280,375}.png` |
| 11 | Word chart dialog at 375 on `wordPeyote` (wide text) | No horizontal page overflow (right edge ≤ 375); `<pre>` scrolls inside the dialog; corner buttons, Copy and Close hit areas ≥ 44 × 44 (measured at the hit area) | G12 | – | pass (dev :5281, touch context dpr 2): docW 375, dialog 16–359; `<pre>` 311 wide, scrolls to 978 (overflow-x auto). CDP taps 2 px inside the far corner of Top right, Copy and Close all act | – | hit areas: Bottom left 154 × 44, Top right 154 × 44, Copy 312 × 44, Close (footer) 312 × 44, Close (×) 44 × 44 | `3a-smoke/r11-dialog-375.png` |
| 12 | Dark mode: peyote and brick canvas, word chart dialog, list card preview | Stagger visible; dialog and card readable; no light-only colours | G3, G4, G11 | pass (dev :5281): html.dark; dialog bg oklch(0.205 0 0) / fg oklch(0.985 0 0), `<pre>` bg oklch(0.269 0 0); card bg oklch(0.205 0 0); stagger drawn on both canvases | pass (same values) | – | – | `3a-smoke/r12-dark-{peyote,brick,dialog,list}-{1280,375}.png` |
| 13 | **Remount:** pick top-right in the word chart of `peyote6x4`, close, reload the editor, reopen; then open another design and come back | Corner is back to the default (bottom-left): documented, not saved (plan §3.5, §9.5) | G12 | pass (dev :5281): TR picked; reopened in the same mount still TR; after reload BL; after another design and Back (URL is the design) BL | pass (same) | – | – | no screenshot (state read) |
| 14 | **Regression:** loom and stringing designs open, paint, save, duplicate, resize; stored `beadworkLengthMm` unchanged after a save; 2b rows 1–5 re-run | All as in 2a/2b | G15 | pass (dev :5281): loom 8 × 10 and stringing 30 open, paint 1 bead, save (new revision), stored length unchanged (21 / 42.9 mm), resize bottom +1 (8 × 11 / 31), duplicate opens a copy with the stitch kept. 2b rows 1–5 (`s2b-smoke.js` parts tools, mask, rows): same results as 2b | pass (same, both) | pass (768 × 1024; also 1024 and 1023, same) | – | `3a-smoke/r14-{loom,stringing}-*.png`; 2b parts: `3a-smoke/r2-wall-*`, `r3-mirror-*`, `r4-mask-*`, `r5-*` |
| 15 | Speed tables N1–N5 below (step 3a.9, preview :5282, 4× CPU) | Every value within its budget | G16, P3–P5 | fail: N2 peyote 1280 166.5 ms (> 100); N3 1280 peyote 27.3 and brick 24.7 (> 16, marginal). N1, N4, N5 pass (preview :5282). **Re-run after fix (2026-12-04, fresh preview :5282, 4×): still fail on N2 peyote 1280 only**: 117.5 / 116.6 / 117.2 ms (> 100). N2 brick 1280 pass (≤ 70.6). N3 pass for both: p95 median 8.3 / worst 13.1 (peyote), 8.2 / 12.6 (brick), 5 runs × 2 kinds, ≥ 60 frames each, 0 frames over 16. The fill itself now costs ≈ 2.5 ms; the miss is the canvas full redraw (see N2 re-run). **2026-12-04 after column-atlas fix (designer, :5284):** N2 peyote 72.4 / 70.3 / 72.5 ms at load average ~10 (earlier runs 74.3 / 72.6 / 83.2, and 73 / 101.5 / 93.4 at load average ~18); N2 brick 65.4 / 70.3 / 69.9; N1 pencil p95 peyote 9.2, brick 9.6; pixel fingerprints 40/40 identical before and after. **2026-12-04 tester re-measure (fresh preview :5282), 4×, 3 runs per stitch: pass.** N2 peyote 82.1 / 86.2 / 87.6 ms (load average 4.9 / 5.9 / 5.8), brick 65.4 / 70.3 / 67.8 (load average 5.4 / 5.2 / 5.2); full redraw 10.1 ms (was 55.8). **Final: pass** (all N1–N5 within budget at 1280) | pass (N1–N5 at 375 within budget). Re-run: N2 at 375 pass (peyote ≤ 57.5, brick ≤ 31.1). **2026-12-04 after column-atlas fix (designer, :5284):** N2 peyote 52.8–65, brick 27.1–37.2; N1 pencil p95 peyote 8.8, brick 9.1: pass (not re-measured by the tester at 375). **Final: pass** | – | see N1–N5 | N1–N5 tables; re-run `3a-rerun/`; column-atlas fix: designer `3a-n2-fix/`, tester `3a-n2-tester/` |

Extra rows from the 3a.10 brief (2026-12-04, dev :5281):

| # | Do | Expect | 1280 | 375 | Numbers | Evidence |
|---|---|---|---|---|---|---|
| a | Open the word chart at lg and up, and below lg | Top-bar button at ≥ 1024; More actions menu item below | pass: button at 1280 and 1024 | pass: menu at 375, 768 and 1023 | – | row 9 results (`via`), `3a-smoke/r9-chart-peyote6x4-{1024,1023,768}.png` |
| b | Peyote 6 × 4: pick TR, resize right +1 (odd), pick TL, resize right −1 (even) | TR (valid for both) survives; TL is reset to the first valid corner (BL) | pass: after +1 corners TL/TR with TR kept; after −1 corners BL/TR with BL picked | pass (same) | – | `3a-smoke/r6-peyote-*.png` |
| c | Mirror offset hint on 10 shapes | Peyote L-R even cols; peyote T-B always; brick T-B even rows; brick L-R rows ≥ 2; never loom | pass 10/10 (peyote 6×4 L-R on, 7×4 L-R off, 7×4 T-B on, 6×3 T-B on; brick 5×4 T-B on, 5×3 T-B off, 5×2 L-R on, 5×1 L-R off; loom both off; never shown before mirror is on). Hint x 488–752, y 716–740, above the selection bar (y 748–788); no overlap | pass 10/10; hint x 56–320, y 679–703; bar y 711–751; no overlap | gap hint → bar 8 px at both | `3a-smoke/r7-mirror-hint-selection-{1280,375}.png` |
| d | Brick selection bar at odd offset and odd height | Paste and Repeat disabled with `selection.brickRowPairs` | pass (row 7) | pass | – | `3a-smoke/r7-brick-odd-*.png` |
| e | Resize dialog labels and forced even counts | Peyote Top/Bottom "row pairs" label; peyote Left and brick Top need even counts | pass: peyote Top label "Number of row pairs (2 peyote rows each)", +1 → new size 6 × 8; switching to Left bumps 1 → 2, steppers 2 → 4, typed 1 disables Resize with the pairs hint; brick Top typed ±1 disables Resize with the hint | pass (same) | – | `3a-smoke/r6-*.png` |
| f | Size shown as `cols × chartRowCount` | 10-col peyote with 10 grid rows shows `10 × 20` in header and card | pass: header and card 10 × 20; wrist designs 10 × 206 (stored 103 rows) | pass: card 10 × 20 (header size line hidden below md by design) | – | `3a-smoke/r2-editor-*.png`, `r3-list-*.png` |
| g | Peyote keyboard cursor | Grid rows announced; one grid step per arrow; never leaves the grid | pass (row 8) | – | – | `3a-smoke/r8-keys-1280.png` |
| h | Word chart Copy | Granted → success; refusal in Chromium only | pass (row 10) | pass | – | `3a-smoke/r10-*.png` |
| i | Polish UI (user locale pl) | Word chart is "Opis słowny"; no text overflow at 375 | – | pass: menu item "Opis słowny" (no menu item overflows), title "Opis słowny", corners "Lewy dolny róg" / "Prawy górny róg", buttons Kopiuj / Zamknij, text "Rzędy 1–2 …", "_ = puste pole"; dialog right 359, docW 375; the only overflow found is the sr-only "Zamknij" span (by design) | – | `3a-smoke/ri-pl-menu-375.png`, `ri-pl-dialog-375.png` |

## Numbers tables

Budgets from G16. Build: preview :5282. CPU slowdown 4×. Fill one row per stitch and viewport.

### N1. Pencil handler + render (150 × 200, `bigPeyote` / `bigBrick`)

| Stitch | Viewport | CPU | Handler + render p95 (ms, ≤ 16) | Strokes | Result | Evidence |
|---|---|---|---|---|---|---|
| peyote | 1280 | 4× | **8.8** (handler p95 1.9; median stroke 8.2; frames over 16: 1 of 2 086) | 14 | pass | `3a-smoke/n1-peyote-1280.png`, `n-peyote.json` |
| peyote | 375 | 4× | **8.7** (handler p95 2.3; median 2.4; over 16: 0 of 2 086) | 14 | pass | `3a-smoke/n1-peyote-375.png`, `n-peyote.json` |
| brick | 1280 | 4× | **10.9** (handler p95 3.0; median 9.8; over 16: 4 of 2 086) | 14 | pass | `3a-smoke/n1-brick-1280.png`, `n-brick.json` |
| brick | 375 | 4× | **8.6** (handler p95 2.1; median 2.3; over 16: 1 of 2 086) | 14 | pass | `3a-smoke/n1-brick-375.png`, `n-brick.json` |
| peyote, 2026-12-04 after column-atlas fix (designer, :5284) | 1280 / 375 | 4× | **9.2** / **8.8** | – | pass | `3a-n2-fix/n1-peyote-*.png` |
| brick, 2026-12-04 after column-atlas fix (designer, :5284) | 1280 / 375 | 4× | **9.6** / **9.1** | – | pass | `3a-n2-fix/n1-brick-{1280,375}.png` |

### N2. Fill of the whole grid (P4)

| Stitch | Viewport | CPU | Input to painted frame (ms, ≤ 100) | Cells | Result | Evidence |
|---|---|---|---|---|---|---|
| peyote | 1280 | 4× | **166.5** worst of 3 runs (99.9, 166.5, 129.5; long tasks 76–98 ms). Undo: 3.9–96.2. At 375 (extra): 58.0, 71.0, 57.5 | 30 000 (summary: 0 → 30 000 beads, undo back to 0) | **fail** (2 of 3 runs over 100) | `3a-smoke/n2-peyote-1280.png`, `n-peyote.json`, `n-peyote2.json`, `n-peyote3.json` |
| brick | 1280 | 4× | **71.8** worst of 2 runs (49.0, 71.8). Undo 36.2–51.4. At 375 (extra): 33.7, 29.8 | 30 000 | pass | `3a-smoke/n2-brick-1280.png`, `n-brick.json`, `n-brick3.json` |
| peyote, re-run after fix (2026-12-04) | 1280 | 4× | **117.5** worst of 3 runs (117.5, 116.6, 117.2; one long task 69–73 ms each). Undo 73.4–76.9. Split (`p3a-n2-split.js`, one more run, 123.8 ms): canvas full redraw ("bulk") **55.8 ms**, of which `drawImage` 48 ms self time; fill function ≈ 2.5 ms; table build ≈ 2.2 ms | 30 000 (0 → 30 000 beads) | **fail** (3 of 3 over 100; the fix cut the spread, not the level) | `3a-rerun/n2-peyote-1280.png`, `n2-peyote-{1,2,3}.json`, `n2-split-peyote.json` |
| peyote, re-run after fix | 375 | 4× | **57.5** worst of 3 (56.3, 54.0, 57.5). Undo 40.3–42.2 | 30 000 | pass | `3a-rerun/n2-peyote-375.png`, `n2-peyote-{1,2,3}.json` |
| brick, re-run after fix | 1280 | 4× | **70.6** worst of 3 (70.6, 70.4, 66.1; no long task). Undo 34.7–35.8. Split: full redraw 6.2 ms, fill ≈ 2.4 ms | 30 000 | pass | `3a-rerun/n2-brick-1280.png`, `n2-brick-{1,2,3}.json`, `n2-split-brick.json` |
| brick, re-run after fix | 375 | 4× | **31.1** worst of 3 (30.1, 29.0, 31.1). Undo 30.7–32.0 | 30 000 | pass | `3a-rerun/n2-brick-375.png`, `n2-brick-{1,2,3}.json` |
| peyote, 2026-12-04 after column-atlas fix (designer, :5284) | 1280 | 4× | **72.5** worst of 3 (72.4, 70.3, 72.5) at load average ~10. Earlier runs: 74.3, 72.6, 83.2; and 73, 101.5, 93.4 at load average ~18. Pixel fingerprints: 40/40 identical before and after the fix | 30 000 | pass | `3a-n2-fix/` |
| peyote, 2026-12-04 after column-atlas fix (designer, :5284) | 375 | 4× | **65** worst (52.8–65) | 30 000 | pass | `3a-n2-fix/` |
| brick, 2026-12-04 after column-atlas fix (designer, :5284) | 1280 | 4× | **70.3** worst of 3 (65.4, 70.3, 69.9) | 30 000 | pass | `3a-n2-fix/` |
| brick, 2026-12-04 after column-atlas fix (designer, :5284) | 375 | 4× | **37.2** worst (27.1–37.2) | 30 000 | pass | `3a-n2-fix/` |
| peyote, 2026-12-04 tester re-measure (fresh preview :5282) | 1280 | 4× | **87.6** worst of 3 (82.1, 86.2, 87.6; load average 4.85 / 5.91 / 5.77 at the start of each run; no long task). Undo 32.2–34.6. Split (`p3a-n2-split.js`, one more run, load 6.48): 90.8 ms, full redraw ('bulk') **10.1 ms** (was 55.8) | 30 000 (0 → 30 000 beads, undo back to 0) | **pass** (3 of 3 ≤ 100) | `3a-n2-tester/n2-peyote-1280.png`, `n2-peyote-{1,2,3}.json`, `n2-split-peyote.json` |
| brick, 2026-12-04 tester re-measure (fresh preview :5282) | 1280 | 4× | **70.3** worst of 3 (65.4, 70.3, 67.8; load average 5.39 / 5.24 / 5.22; no long task). Undo 34.8–35.5 | 30 000 | pass | `3a-n2-tester/n2-brick-1280.png`, `n2-brick-{1,2,3}.json` |

### N3. Zoomed-out scroll frame (P3)

| Stitch | Viewport | CPU | Frame p95 (ms, ≤ 16) | Quads or runs drawn | Result | Evidence |
|---|---|---|---|---|---|---|
| peyote | 1280 | 4× | **27.3** worst of 3 runs, at fit (bead 3.79 × 4.66 px). Run 1 (2b wheel, 100 px ticks): wheel 27.3 over 3 frames, raf40 17.6; run 2 (40 px ticks): 16.0; run 3: 13.2. raf7 (41 frames) 6.9–7.1 in every run | full redraw: 4 590 fillRect + 16 874 drawImage; per scroll frame: 16 + 2 605 (only `scroll-strip` redraws) | **fail** (marginal, noisy: over 16 only in the few-frame wheel / raf40 runs) | `3a-smoke/n3-peyote-1280-fit.png`, `n-peyote*.json` |
| peyote | 375 | 4× | **10.0** worst of 2 runs; at fit nothing scrolls (whole design on screen), so measured 2 zoom steps in (bead 3.9 × 4.8 px) | full: 1 187 + 10 611; per frame: 9 + 1 655 | pass | `3a-smoke/n3-peyote-375-in2.png`, `n-peyote2.json`, `n-peyote3.json` |
| brick | 1280 | 4× | **24.7** worst of 3 runs, 1 zoom step in (fit does not scroll; bead 4.8 × 3.9 px). Run 1: wheel 24.7 over 2 frames; run 2: raf40 16.6 over 3 frames; run 3: 12.0. raf7 5.8–8.0 | full: 1 268 + 20 020; per frame: 23 + 2 513 | **fail** (marginal, noisy as peyote 1280) | `3a-smoke/n3-brick-1280-in1.png`, `n-brick*.json` |
| brick | 375 | 4× | **10.3** worst of 3 runs, 3 zoom steps in (bead 4.8 × 3.9 px) | full: 680 + 10 585; per frame: 21 + 1 508 | pass | `3a-smoke/n3-brick-375-in3.png`, `n-brick*.json` |
| peyote, re-run after fix (2026-12-04, `p3a-n3-scroll.js`) | 1280 | 4× | **median 8.3 / worst 9.1** (wheel, 40 px ticks, 5 runs: 9.1, 8.0, 8.2, 8.3, 8.6; 66–68 frames each). **median 12.4 / worst 13.1** (raf40, 5 runs: 12.5, 13.1, 12.2, 12.4, 12.4; 63 frames each). Frames over 16: 0 of 653. Same level as 3a.9: fit, bead 3.79 × 4.67 px | per frame: `scroll-strip` redraw only | **pass** | `3a-rerun/n3-peyote-1280-fit-rerun.png`, `n3-peyote.json` |
| brick, re-run after fix | 1280 | 4× | **median 8.2 / worst 8.6** (wheel, 5 runs: 8.2, 8.3, 8.2, 8.2, 8.6; 63–64 frames). **median 12.5 / worst 12.6** (raf40: 12.6, 12.6, 12.4, 12.5, 12.4; 60 frames each). Frames over 16: 0 of 618. Level: 1 zoom step in (bead 4.82 × 3.9 px), as 3a.9 | per frame: `scroll-strip` only | **pass** | `3a-rerun/n3-brick-1280-in1-rerun.png`, `n3-brick.json` |
| loom (2b baseline, not a 3a row) | 1280 / 375 | 4× | 15.1 / 11.4 (1 run; fit and 1 step out at 1280) | 1280 fit: 3 865 + 14 160, per frame 29 + 2 347; 1 step out (block mode): 13 512 fillRect, 0 drawImage | – | `3a-smoke/n3-loom-*.png`, `n-loom.json` |

### N4. Pinch (P3)

| Stitch | Viewport | CPU | Longest task (ms, ≤ 50) | Result | Evidence |
|---|---|---|---|---|---|
| peyote | 375 | 4× | **< 50**: no long task reported in 2 runs; longest top-level task in the trace 28.9 (zoom reached 38×, bead 2.2 → 83 px; zoom redraw p95 122–130 ms is split over frames, no task over 50) | pass | `3a-smoke/n4-peyote-375.png`, `n-peyote.json`, `n-peyote2.json` |
| brick | 375 | 4× | **< 50**: no long task reported; trace longest 26.8 (zoom 47×, bead 2.2 → 102 px) | pass | `3a-smoke/n4-brick-375.png`, `n-brick.json` |

### N5. Word chart, 30 × 1 000 peyote (`wordPeyote`, P5)

| Viewport | CPU | Build (ms, ≤ 100) | Text size (KB) | Dialog open longest task (ms, ≤ 200) | Result | Evidence |
|---|---|---|---|---|---|---|
| 1280 | 4× | **11.6** (worst of 2 × 5 runs; 4.8–11.6) | 145.5 (2 004 lines: title, 3 legend, blank, 1 999 chart lines) | **110** (2 runs: 109, 110; click → text shown 178–184 ms; opened from the top-bar button) | pass | `3a-smoke/n5-1280.png`, `n5-1.json`, `n5-2.json` |
| 375 | 4× | **8.3** (3.5–8.3) | 145.5 | **92** (91, 92; click → text 232–236 ms; opened from the More menu) | pass | `3a-smoke/n5-375.png`, `n5-*.json` |

## Run notes

### 2026-12-04 step 3a.0 (tester)

- P1 run on dev :5281 with the probe's own Playwright launch (headless Chromium and WebKit); result in the Probes
  table above. The server was stopped after the run.
- Seed: `e2e/designer-2a-seed.mjs` gained the 3a modes listed under "Rules". Not run yet: they need step 3a.4 (the
  stitch enum and `cols ≥ 2` on the server). The `peyote6x4` grid is the same as `SEED` in
  `test/beading-word-chart.test.ts`.

### 2026-12-04 step 3a.5 (tester)

- Seed modes run once on dev :5281 (own server, own context `tester-3a5`, throwaway `e2e+tester-3a5-…@example.test`,
  sign-up through the `designer-login.js` flow): `peyote6x4`, `peyote7x4`, `brick5x3`, `bigPeyote`, `bigBrick`,
  `wordPeyote` all returned ids (465 ms). Read back through `/designs/<id>.data`: all 200, stitch peyote / peyote /
  brick / peyote / brick / peyote. Server stopped after the run. No screenshots (no UI row run).
- Red seen for the 3a.5 tests by one-line mutations of the 3a.4 code in a scratch copy (not in the repo): save
  minCols check off; beadworkLength with the 2b stitch mapping; schema min 1; initEditor 2b mapping; fill without
  neighbours; paste checking the target row instead of the distance; repeat without the height check; resize without
  `resizeAllowed`; legend empty line always; stitch `z.string()`. Each turned its own tests red.

### 2026-12-04 step 3a.9 (tester, preview :5282)

- Build: `pnpm --dir studio build` of `454b6fb` + working tree (43 changed files), then
  `pnpm exec vite preview --port 5282 --strictPort` in `studio/`; title "Designs · Cimelia". Server stopped after.
- Browser: own launch of Playwright Chromium (`HeadlessChrome/159.0.8154.6`) through the new
  `e2e/designer-probes/run-node.cjs`, so no shared MCP browser can close a context mid-run. Sign-in through
  `e2e/designer-login.js`, which gained `PREVIEW = true` mode: the Origin header names the built
  `BETTER_AUTH_URL` (`https://studio.cimelia.pl`, since the domain switch; 2b used inventory.) while every request
  goes to localhost:5282 only, and the seed module is routed in from the repo. One throwaway user per run.
- New probes: `e2e/designer-probes/p3a-perf.js` (N1–N4; the 2b r10 / r2b measurements with a `STITCH` setting and
  staggered cell centres; also counts draw calls), `e2e/designer-probes/p5-word-chart-perf.js` (N5). Seed gained
  `bigPeyoteEmpty` and `bigBrickEmpty` for the whole-grid fill.
- Runs: peyote 3 (N1 once, N2 and N3 3×, N4 2×), brick 3 (N1 once, N2 2×, N3 3×, N4 once), N5 2×, loom N3 once
  as a 2b baseline. The tables show the worst run, as in 2b.
- Misses (I report; §7 fixes are for the designer and implementer):
  - **N2 peyote 1280**: fill 129–167 ms in 2 of 3 runs, one long task 77–98 ms. Brick (same 30 000 cells and 6
    neighbours) stays at 49–72 ms, and the 375 runs at 57–71 ms, so the cost seems to be the peyote neighbour
    callback plus the full redraw at 1280. §7 fix: precomputed `Int32Array` neighbour table per (stitch, cols, rows).
  - **N3 1280, both stitches**: frame p95 over 16 in 1 of 3 runs each (peyote 27.3, brick 24.7; the other runs
    13–16.6). The samples are small (a wheel run is 2–8 frames, so p95 = max). Loom on the same build: 15.1. Not the
    P3 block-mode risk: no zoom that scrolls is in block mode for peyote or brick at these sizes. Worth a re-measure
    with more frames after any fix before §7 fix 2 is built.
- Console errors: none. Failed requests: none.

### 2026-12-04 step 3a.10 (tester, dev :5281)

- Dev server `pnpm --dir studio dev --port 5281 --strictPort`, started twice (it was gone after a pause in the
  run); stopped after. Own Playwright launch through `e2e/designer-probes/run-node.cjs`, one throwaway user per
  run, sign-in through `e2e/designer-login.js` (no PREVIEW). Locale en, and pl for row i.
- New probes: `e2e/designer-probes/s3a-smoke.js` (parts new, paint, resize, selection, keys, chart, copy,
  dialog375, dark, remount, reg, polish) and `e2e/designer-probes/p3a-hits.js` (row 4). 2b rows 1–5 re-run with
  `s2b-smoke.js` parts tools, mask, rows.
- Touch rows (11, i) run in a second context (hasTouch, isMobile, dpr 2) with the cookies copied inside the probe.
- Row 8: a first pass read the cursor from a React prop and saw stale values (every other step); the evidence used
  is the aria-live announcement, read 200 ms after each key.
- Row 3 fail: the list card rounds the finished length to 0.5 cm (`app/components/designer/design-card.tsx`,
  `Math.round(finishedLengthMm / 5) / 2`), the summary and Materials to 0.1 cm, so a 175.6 mm peyote shows
  ≈ 17.6 cm and ≈ 17.5 cm. The rounding predates 3a; the row's "all three places agree" needs either one rounding
  or a changed expectation.
- Console errors: none. Failed requests: none.

### 2026-12-04 re-run after the 3a fixes (tester; preview :5282, then dev :5281)

- Fixes under test: (1) fill on peyote and brick reads `neighbourTable(stitch, cols, rows)` (`NEIGHBOUR_STRIDE = 6`,
  -1 for no bead), cached in `editor-state.ts`; (2) `design-card.tsx` formats the length with
  `formatNumber(mm / 10, lang, 1)`, as the summary and Materials (chief: 0.1 cm everywhere).
- Regression tests (workerd): `test/beading-neighbour-table.test.ts` (9 tests) and `test/designer-card-length.test.ts`
  (3 tests, renders `DesignCard` and `StatsPanel` with react-dom/server from a design the service stored and listed).
  12/12 pass. Red seen in a scratch copy of `studio/` (not the repo; each mutation diffed against the repo file,
  then restored): M1 peyote table's last two slots swapped → 2 red; M2 peyote empty slot 0 instead of -1 → 2 red;
  M3 fill reads 5 of 6 slots → 3 red; M4 card back to `Math.round(mm / 5) / 2` → 3 red (card 17.5); M5 brick lower
  offset neighbour dropped → 2 red.
- Build: `pnpm --dir studio build` (same working tree as 3a.9 plus the two fixes), then `pnpm exec vite preview --port
  5282 --strictPort` in `studio/`. Browser: own Playwright Chromium launch (`HeadlessChrome/159.0.8154.6`) through
  `run-node.cjs`, one throwaway user per run, sign-in through `designer-login.js` (PREVIEW). 4× CPU through CDP.
- N2: `p3a-perf.js` PARTS fill, 3 runs per stitch at 1280 and 375. Peyote 1280 still over (117 ms, steady). New probe
  `e2e/designer-probes/p3a-n2-split.js` (CPU profile of the fill window) shows where the time goes: the canvas's bulk
  full redraw is 55.8 ms at peyote 1280 (48 ms self time in `drawImage`) against 6.2 ms for brick at 1280; the fill
  function is ≈ 2.5 ms and the table build ≈ 2.2 ms. Hypothesis for the implementer: at fit on 1280 the peyote bead
  is 3.79 × 4.67 px, above the sprite threshold, so the bulk redraw draws ~17 000 sprites (3a.9 draw counts: 4 590
  fillRect + 16 874 drawImage per full redraw), while brick at fit is in block mode. The fix belongs in the canvas
  full redraw after a bulk patch (`app/components/designer/grid-canvas.tsx`): e.g. repaint only the patched cells, or
  draw in block mode for the frame that follows a whole-grid patch; expected: N2 peyote 1280 ≤ 100 ms with the
  existing `p3a-perf.js` PARTS fill.
- N3: new probe `e2e/designer-probes/p3a-n3-scroll.js`: keeps scrolling (down, then back up) until the designer
  probe counts ≥ 60 scroll frames; 5 runs each of wheel (40 px ticks) and raf40, same zoom level as 3a.9. Pass for
  both stitches; no frame over 16 in 1 271 frames. The 3a.9 misses (27.3 / 24.7) came from 2–8-frame runs. Neither
  fix touches scrolling, so this settles the 3a.9 N3 reading as noise, not a change from the fixes.
- Row 3: `s3a-smoke.js` PARTS new (rows 1–3) on dev :5281 at 1280 and 375: pass (rows 1 and 2 results unchanged).
- Console errors: none. Failed requests: none (every run). Servers stopped after the runs.

### 2026-12-04 after the column-atlas fix (designer :5284, then tester preview :5282)

- Fix under test: `columnRuns` / `COLUMN_ATLAS_MIN` in `app/components/designer/block-runs.ts` join same-coloured
  sprite beads down a column and copy them from an atlas when a redraw has ≥ 2 000 sprite-sized beads.
- Designer (its production build on :5284, 4× CPU): N2 peyote 1280 72.4 / 70.3 / 72.5 ms at load average ~10
  (earlier runs 74.3 / 72.6 / 83.2, and 73 / 101.5 / 93.4 at load average ~18); peyote 375 52.8–65; brick 1280
  65.4 / 70.3 / 69.9; brick 375 27.1–37.2. N1 pencil p95: peyote 9.2 (1280) / 8.8 (375), brick 9.6 / 9.1. Pixel
  fingerprints 40/40 identical before and after (`3a-n2-fix/`).
- Tester: `pnpm --dir studio build`, then `pnpm exec vite preview --port 5282 --strictPort` in `studio/`; the
  `design` chunk carries the column-atlas code. `run-node.cjs --preview`, one throwaway user per run (sign-in only
  through `designer-login.js`), `p3a-perf.js` PARTS fill at 1280 only, 4× CPU through CDP. Load average
  (`vm.loadavg`, 1 / 5 / 15 min) read just before each run: 4.85–6.48 for the 1 min figure. Peyote 82.1 / 86.2 /
  87.6 ms, brick 65.4 / 70.3 / 67.8, no long task. Split run: full redraw 10.1 ms (55.8 before the fix). 375 not
  re-measured by the tester (designer numbers stand). Row 15: **pass**.
- Unit tests: `test/designer-block-runs.test.ts` › `columnRuns`, 8 tests. Red seen in a scratch copy of `studio/`
  (each mutation diffed against the repo file, then restored): 15 breaks, every test red at least once. One break
  (removing only the `n === 0` guard) stayed green: it is equivalent, as the code after it returns the same empty result.
- Console errors: none. Failed requests: none. Browser closed after each run; server stopped.

## Failed rows and regression tests

| Row | Failure | Regression test or remount row |
|---|---|---|
| 3 (1280, 375) | Card ≈ 17.5 cm, summary and Materials ≈ 17.6 cm for the wrist-mode peyote (175.6 mm); the card rounds to 0.5 cm. Owner: designer (pick one rounding), then implementer | **Fixed, re-run pass (2026-12-04).** Test: `designer-card-length` › "wrist-mode peyote (175.6 mm): card shows ≈ 17.6 cm, the same string as Materials' finished length", "pl: … (17,6)", "a second wrist length … 16.9"; remount: card read after leaving the editor for `/designs` |
| 15 / N2 peyote 1280 | Whole-grid fill 99.9 / 166.5 / 129.5 ms (> 100), preview, 4×; brick and 375 pass. Owner: implementer (§7: `Int32Array` neighbour table) | re-measure: `e2e/designer-probes/p3a-perf.js` PARTS fill. Tests for the table fix: `beading-neighbour-table` (9). **Re-run 2026-12-04: still fail** at 117 ms; cause is the full redraw (55.8 ms), not fill (`p3a-n2-split.js`). Owner: implementer (grid-canvas bulk redraw). **2026-12-04 after column-atlas fix (designer, :5284):** 72.4 / 70.3 / 72.5 ms (load ~10). **2026-12-04 tester re-measure (fresh preview :5282): pass**, 82.1 / 86.2 / 87.6 ms (load ~5–6); full redraw 10.1 ms. Tests for the fix: `designer-block-runs` › `columnRuns` (8 tests, each seen red against a scratch break). **Closed** |
| 15 / N3 1280 | Scroll frame p95 27.3 (peyote, fit) and 24.7 (brick, 1 step in) in 1 of 3 runs each; other runs 12–16.6. Owner: implementer, with designer (re-measure with more frames before §7 fix 2) | `p3a-perf.js` PARTS scroll. **Re-run 2026-12-04 with `p3a-n3-scroll.js` (≥ 60 frames, 5 runs): pass** (worst 13.1 / 12.6); closed |

# Designer 2b smoke check and run log

Plan: `docs/plans/bead-designer-phase-2b.md` (split from `bead-designer-phase-2-designer.md` at rev 6; section ids
unchanged), §6 "2b" ("Smoke checklist and run log"), design §3.15,
acceptance B1–B21 and the 2a rows named in row 14.

**This file is the run log.** The tester fills each slot while running, not afterwards: speed rows (18–21, tables
N1–N4) in step 2b.7, the rest in step 2b.11. The chief reads this file (not the tester's summary) in step 2b.12;
the verifier only samples it.

Rules for the run:
- Result cells: `pass`, `fail: <what>` or `not run: <why>`, one per viewport. `–` means the row is not run at that
  viewport by design.
- Each row also gets the build (`dev :5281` or `preview :5282`), what the page showed or the numbers, and the
  evidence file in `e2e/evidence/` (git-ignored).
- A failure gets a regression test (or a remount row) and its name goes in the Evidence cell.
- Every numbers slot gets a number. "Pass" means within the budget.
- Ports: dev :5281, preview :5282 (plan rev 5). Never the user's :5173. Own browser context, own throwaway users. No cookies,
  passwords or home-folder paths in tool calls, output or this file.
- Fail the run on any console error on the design pages and `/catalog/:id`, and on any 4xx/5xx request except
  deliberate ones (offline, a conflict 409, an in-use 409). List them under "Console errors seen" and "Failed
  requests".

## Setup

| Item | Value |
|---|---|
| Commit | step 2b.7: `f89d422` plus the uncommitted working tree (49 changed files at the time; other agents editing `app/locales` and `design-editor.tsx` in parallel), built 2026-12-03 |
| Dev server (tester) | :5281 (`pnpm --dir studio dev --port 5281 --strictPort`); title says Cimelia: **yes** ("Sign in · Cimelia Studio", checked by every probe on each page open, step 2b.11) |
| Production preview (tester) | :5282 (`pnpm --dir studio build`, then `pnpm exec vite preview --port 5282 --strictPort` in `studio/`); title says Cimelia: **yes** ("Sign in · Cimelia Studio", checked before and during step 2b.7) |
| Browser and version | step 2b.7 and step 2b.11: Playwright headless Chromium (UA `HeadlessChrome/158.0.0.0`); touch rows in a `hasTouch` + `isMobile` context, dpr 2 |
| Browser context | own context, created and tagged by `e2e/designer-login.js` (`LABEL`); no storage state on disk |
| Test user | `e2e+tester-<timestamp>@example.test` (never the user's account) |
| Seed | `e2e/designer-login.js` (SET ME block: `BASE`, `TRUSTED_ORIGIN`, `LABEL`, `MODES`), which signs up in-context and runs `e2e/designer-2a-seed.mjs` in the page; returns ids only |
| Viewports | 1280 × 800 and 375 × 812, light and dark; rows marked * also 768 × 1024 |
| Console errors seen | step 2b.7: none (design pages, 1280, 768, 375). Step 2b.11: none from the app. Expected only: "Failed to load resource: 409 (Conflict)" in tab 2 of the 2a row 14 and 14a conflict probes. Rerun of rows 20–21 and the one-colour hint check (2026-12-03, preview :5282): none |
| Failed requests | step 2b.7: none. Step 2b.11: no 4xx or 5xx except the intended 409s on save in the conflict probes (2a rows 14, 14a). Two save requests had no response (status "none"); both were cut off by a navigation in row 10 (Back/Forward during a save). Rerun of rows 20–21 and the hint check: none |

## Rows

| # | Do | Expect | Acc. | 1280 | 375 | 768* | Numbers | Evidence |
|---|---|---|---|---|---|---|---|---|
| 1 | Each tool once on a 20 × 40 loom design: fill, line, rect (outline and filled), ellipse, gradient, eyedropper | Result as expected; one undo step each; eyedropper goes back to the last tool | B1, B2 | pass (dev :5281) | pass (dev :5281) | – | – | `2b11/r1-tools-1280.png`, `r1-tools-375.png`; run note "Rows 1–3" |
| 2 | Fill an area whose border has a locked line | Fill stops at the locked line | B1, B4 | pass (dev :5281) | pass (dev :5281) | – | – | `2b11/r2-wall-1280.png`, `r2-wall-375.png` |
| 3 | Mirror h and v on; draw a pencil stroke, a line and a rect. Then fill with mirror on | Four copies of each; fill is not mirrored | B3 | pass (dev :5281) | pass (dev :5281) | – | – | `2b11/r3-mirror-1280.png`, `r3-mirror-375.png` |
| 4 | Lock a block with the mask tool; fill, paste and repeat over it; reload; leave and come back | Locked cells unchanged and hatched in both views; mask back after reload and after coming back | B4 | pass (dev :5281) | pass (dev :5281) | – | – | `2b11/r4-mask-colour-*.png`, `r4-mask-symbol-*.png` (viewed: 1280 symbol) |
| 5 | Select 3 rows, copy, paste lower down and at the bottom edge; repeat 50 times; then add a colour and look at Paste | Paste lands there, cut at the bottom; repeat stops at the last row; Paste disabled after the colour change | B5 | pass (dev :5281) | pass (dev :5281) | – | – | `2b11/r5-paste-*.png`, `r5-repeat-*.png`, `r5-paste-disabled-*.png` |
| 6 | Resize: add 10 rows at the top, remove 2 columns on the right. Without a reload, check the 6 places in §3.15.7; then `/designs` card vs Materials panel; then undo | All 6 show the new size; card length = Materials length; undo restores the old size and cells | B6, A35 | pass (dev :5281) | pass (dev :5281; place 5, the subtitle, is `hidden md:block` by design, text correct in the DOM) | – | – | `2b11/r6-resized-1280.png`, `r6-resized-375.png` |
| 7 | **Remount:** after row 6, reload; then open another design and come back | New size and cells kept; "Saved", no save request on open | B6, A23 | pass (dev :5281) | pass (dev :5281) | – | – | probe output (`resize` part); 0 save requests on open |
| 8 | Symbol view at fit and at the largest zoom; change a symbol to one in use | Symbols readable when beads are 10 CSS px or more, colour only below; the used symbol is disabled with the colour's name | B7, R27 | pass (dev :5281) | pass (dev :5281) | – | dpr 1/2/3 checked: yes (375, zoom 64: backing 375/750/1125 px, symbols drawn at each). Symbols off at 8.4 px beads (zoom 4), on from 12.6 px (zoom 6) | `2b11/r8-symbols-z1-*.png`, `r8-symbols-z64-*.png`, `r8-picker-*.png`, `r8-dpr1-375.png`, `r8-dpr2-375.png`, `r8-dpr3-375.png` |
| 9 | Every shortcut in §3.15.6. Then type "b" in the settings name field; press B with a dialog open; press ⌘B | Each key acts once; nothing while typing or in a dialog; ⌘B toggles the sidebar | B8 | pass (dev :5281) | – | – | – | `2b11/r9-keys-1280.png` |
| 10 | **Listener remount:** open design A, open design B, Back, Forward; press B then ⌘Z once | One tool change and one undo, not two | B8 | pass (dev :5281) | – | – | – | probe output (`keys` part); see run notes |
| 11 | Focus the canvas frame; arrow right 3 times, down 2 times; Space; Page Down; type Space in the name field | Cursor starts top-left visible and moves; Space paints one cell, one undo step; live region reads the cell; Page Down scrolls; no paint while typing | B13 | pass (dev :5281) | – | – | – | `2b11/r11-cursor-1280.png` |
| 12 | Touch emulation: pinch in and out; two-finger pan; one-finger paint; start a stroke and add a second finger, once on the beads and once in the frame's margin (R12g); hand tool drag | Canvas zooms around the fingers; page does not zoom; the interrupted stroke leaves nothing; hand pans | B9, R12 | – | pass (dev :5281, CDP touch) | pass (dev :5281, CDP touch) | – | `2b11/r12-touch-375.png`, `r12-touch-768.png`; probe output (`touch` part) |
| 13 | 375 px and 768 px: reach every tool from the bottom bar; measure hit areas where a finger lands | Every tool reachable; every hit area 44 × 44 or more | B10, F2 | – | pass (dev :5281, CDP touch) | pass (dev :5281, CDP touch) | N6 | `2b11/r13-hits-375.png`, `r13-hits-768.png` |
| 14 | **2a regression:** 2a rows 6, 9–14, 14a, 18, 21, 21a, 24, 25, 28, 29 (14a, 21a and 29 are F6, first run in 2b.0a) | Still pass; row 26 is replaced by row 11 above | B12 | pass (dev :5281; 2a row 25 not run) | pass (dev :5281) | pass (dev :5281) | – | Row 14 detail table; `2b11/r14-reg-*.png`, `r14-2a18-archived-1280.png`, `f6-*.png`, `r14-*.png`, `r21-*.png` |
| 15 | `/designs`: pick a collection; switch to another (only the query changes); Back; Forward; open `?collection=lato` by URL when only "Lato" exists | List and menu follow each step; "lato" shows the empty state | B11 | pass (dev :5281) | pass (dev :5281) | – | – | `2b11/r15-list-lowercase-1280.png`, `r15-list-lowercase-375.png` |
| 16 | Each dialog at 375 px: add bead, custom colour, settings, resize, shortcuts, delete, leave | Right edge 375 px or less; no sideways page scroll | B15, F3 | – | pass (dev :5281) | – | N7 | `2b11/r16-addBead-375.png`, `r16-customColour-375.png`, `r16-settings-375.png`, `r16-resize-375.png`, `r16-shortcuts-375.png`, `r16-delete-375.png`, `r16-leave-375.png` |
| 17 | Lock every cell of a 150 × 200 design; watch the save; reload; lock more and leave within 1 s | Status 200; mask back after reload; one save on leave | B14, A33 | pass (dev :5281) | – | – | N5 | `2b11/r17-fullmask-1280.png`; probe output (`fullmask` part) |
| 18 | Speed: A29 with a mask, symbols, a selection and the cursor on screen (step 2b.7) | Every number within budget | B12, A29 | pass (preview :5282) | pass (preview :5282) | – | N1: handler p95 ≤ 4.1 ms, frame p95 ≤ 10.6 ms, 0 full redraws, painted = changed in all 18 strokes per viewport, scroll p95 ≤ 10.4 ms | `2b7-n1-zoom3-1280.png`, `2b7-n1-zoom3-375.png` |
| 19 | Speed: shape preview (step 2b.7) | Within budget | B17 | pass (preview :5282) | pass (preview :5282) | – | N2: handler + render p95 ≤ 10.8 ms, 0 full redraws | `2b7-shape-*.png` |
| 20 | Speed: one-shot tools (step 2b.7; rerun 2026-12-03 after the redraw fix) | Within budget | B18 | pass (preview :5282, rerun 2026-12-03, 4× CPU): worst of 2 runs: fill 34.2, gradient 21.8, paste 37.7, repeat 36.2, resize +100 59.4, resize −100 49.8, worst undo 34.9 ms (undo +100 rows); 0 long tasks | pass (preview :5282, rerun 2026-12-03, 4× CPU): worst of 2 runs: fill 26.2, gradient 20.6, paste 40.3, repeat 38.6, resize +100 33.4, resize −100 34.2, worst undo 33.4 ms (undo gradient); 0 long tasks | – | N3 (step 2b.7 fail superseded: fill 131.8 / 135.8 ms) | `2026-12-03-rerun2021/2b7-fill-*.png`, `2b7-gradient-*.png`, `2b7-paste-*.png`, `2b7-repeat-*.png`, `2b7-resize-*.png`; run note "rerun of rows 20 and 21" |
| 21 | Speed: pinch (step 2b.7; rerun 2026-12-03 after the redraw fix) | Within budget | B19 | – | pass (preview :5282, rerun 2026-12-03, 4× CPU): frame p95 5.8 / 6.0 ms (2 runs), 0 long tasks over 50 ms, longest main-thread task 32.5 ms (trace) | pass (preview :5282, rerun 2026-12-03, 4× CPU; run although marked –: N4 has 768 rows): frame p95 4.9 / 4.1 ms, 0 long tasks over 50 ms, longest main-thread task 32.0 ms (trace) | N4 (step 2b.7 fail superseded: longest task 98 / 101 ms) | `2026-12-03-rerun2021/2b7-pinch-end-375.png`, `2b7-pinch-end-768.png`; run note "rerun of rows 20 and 21" |
| 22 | Switch to Polish on every 2b screen and dialog, including the shortcuts help | Every string translated, nothing in English | B8, B20 | pass (dev :5281) | pass (dev :5281) | – | – | `2b11/r22-polish-1280.png`, `r22-polish-375.png`, `r22-shortcuts-1280.png`, `r22-shortcuts-375.png`, `r22-more-tools-375.png` |
| 23 | (Optional, §8 Q1) Real iPhone or Android phone: pinch, pan, one-finger paint, page zoom | As row 12. Run by the user; tester writes what the user reports | B9, R12 | – | not run: needs a real phone; run by the user (optional, §8 Q1) | – | device: none reported yet | – |
| 24 | (Optional, §8 Q1) Real Mac keyboard in Safari, Chrome and Firefox: ⇧⌘Z, `+`, `?`, ⌘C/⌘V; Polish keyboard AltGr + E | As rows 9 and 11. Run by the user | B8, R22 | not run: needs real Safari, Chrome and Firefox on a Mac keyboard; run by the user (optional, §8 Q1). Chromium keys passed in rows 9 and 11 | – | – | browsers: none reported yet | – |
| 25 | (Optional, §8 Q1) VoiceOver on Mac: focus the frame, arrows, Space | VoiceOver reads the live region; arrows reach the editor | B13, R23 | not run: needs VoiceOver on a Mac; run by the user (optional, §8 Q1). The live region text is checked in row 11 | – | – | – | – |

### Row 14 detail (2a regression)

One line per 2a row, so a single failure is visible. 2a row text is in `e2e/designer-2a.smoke.md`.

| 2a row | 1280 | 375 | 768 | Build | Evidence |
|---|---|---|---|---|---|
| 6 | pass | pass | pass | dev :5281 | fast diagonal (0,0)→(19,19) in 2 mouse moves with a colour the seed does not use: 21 cells, one 8-connected line from end to end, one undo step; `2b11/r14-reg-*.png` |
| 9 | pass | pass | pass | dev :5281 | save 200, status "Saved"; reload shows the same grid |
| 10 | pass | pass | pass | dev :5281 | stroke, then within 1 s sidebar "Catalog" (1280, 768) or "All designs" (375, sidebar collapsed): exactly 1 save (200), landed on `/catalog` or `/designs`, change there on return |
| 11 | pass | pass | pass | dev :5281 | opened from the `/designs` card, stroke, browser Back within 1 s: 1 save (200), on `/designs`, change kept |
| 12 | pass | pass | pass | dev :5281 | stroke, reload within 1 s: one `beforeunload` prompt; after Leave the design is intact (the earlier state; the change was not saved) |
| 13 | pass | pass | pass | dev :5281 | A (20 × 40) → `/designs` → B (150 × 200) → Back → Back: A's own grid, "Saved", 0 save requests on open |
| 14 | pass | – | – | dev :5281 | `r14-conflict.js`: tab 1 POST 200, tab 2 POST 409, 1 banner, 0 dialogs; painting in conflict keeps "Changed elsewhere"; Reload shows tab 1's grid, "Saved", 0 banners; a second conflict shows 1 banner; Keep mine: GET 200 then POST 200, tab 1 reload equals tab 2 |
| 14a | pass | pass | – | dev :5281 | `f6-rows-14a-21a-29.js`: leave dialog shown (path unchanged); Stay: 1 banner, "Changed elsewhere", tab 2's grid kept; Leave and reopen: 0 banners, "Saved" |
| 18 | pass | – | – | dev :5281 | Delete on a bead used by 2 designs: dialog lists both designs, buttons "Cancel" and "Archive" (no Delete); Archive works; the design shows 1 "Archived" badge; `2b11/r14-2a18-archived-1280.png` |
| 21 | – | pass | pass | dev :5281 | `r21-phone.js` (CDP touch emulation, `pointer: coarse`): no sideways scroll on `/designs`, `/designs/new` and the editor (375/375, 768/768); 0 controls under 44 px on all three pages, in the Palette and Materials sheets and in the "Add beads from your catalog" dialog (2a had a fail there; now 0). Corner taps: card navigates, search focuses, radio checks. One-finger drag paints (1 → 2 colours), window and frame scroll stay 0. Palette and Materials open bottom sheets; `r21-*.png` |
| 21a | n/a | pass | – | dev :5281 | Palette sheet on the Palette tab; closed; 0 dialogs on `/designs` and after Back; Materials opens on the Materials tab with current numbers (10 × 20, ≈ 5.2 cm) |
| 24 | pass | pass | – | preview :5282 (step 2b.7) | = N1 of step 2b.7 (A29 on the real editor, preview build), all within budget; not rerun |
| 25 | not run | – | – | – | needs a headed browser (sharp edges, pointer accuracy, R17); run by the user |
| 28 | pass | pass | pass | dev :5281 | DOM check: no visible separator next to `[data-sidebar=trigger]` |
| 29 | pass (reference) | pass | – | dev :5281 | 375: Saved → Unsaved → Saving… → Saved → Unsaved → Offline, icon only except Offline (text visible); `title` and accessible text "Saved" |

## Numbers tables

Measured on a production build at :5282, 4× CPU slowdown, 150 × 200 loom design with 12 colours, unless the row
says otherwise. Every slot gets a number.

### N1. A29 with the 2b overlays

`r10-perf-prod.js`; mask on 20 % of cells, symbol view, 10-row selection, cursor shown.

| Build (commit) | Viewport | CPU | Measure | Value | Budget | Pass? |
|---|---|---|---|---|---|---|
| `f89d422` + working tree, preview :5282 | 1280 × 800 | 4× | (a) handler p95 | worst stroke 4.1 ms (plum diagonal at zoom3); 2.7–3.9 ms over the 14 strokes at fit | < 16 ms | pass |
| `f89d422` + working tree, preview :5282 | 1280 × 800 | 4× | (b) handler + render p95 | worst stroke 10.6 ms (plum diagonal at zoom3); 3.1–10.4 ms at fit. Frames over 16 ms: 3 single frames in 1 268 (18.5, 16.2, 16.4 ms) | < 16 ms | pass |
| `f89d422` + working tree, preview :5282 | 1280 × 800 | 4× | (c) full redraws / cells painted vs changed | 0 in all 18 strokes; painted = changed in all 18 (e.g. 182 / 182, 137 / 137, 35 / 35 at zoom3) | 0 / equal | pass |
| `f89d422` + working tree, preview :5282 | 1280 × 800 | 4× | (d) scroll frame p95 | worst 10.4 ms (fit, 40 px per frame; 11 frames); zoom3 ≤ 4.2 ms; zoom 64 ≤ 2.0 ms; only `scroll-strip` redraws, 0 over 16 ms | < 16 ms | pass |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | (a) handler p95 | worst stroke 3.9 ms (bg diagonal 2 / plum diagonal 1); zoom3 ≤ 2.7 ms | < 16 ms | pass |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | (b) handler + render p95 | worst stroke 10.4 ms (bg diagonal 2); zoom3 ≤ 8.5 ms. Frames over 16 ms: 1 in 2 326 (16.1 ms) | < 16 ms | pass |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | (c) full redraws / cells painted vs changed | 0 in all 18 strokes; painted = changed in all 18 (e.g. 286 / 286, 279 / 279, 150 / 150) | 0 / equal | pass |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | (d) scroll frame p95 | worst 3.4 ms (zoom3, sideways); fit ≤ 2.6 ms; zoom 64 ≤ 1.6 ms; dpr 3 at zoom 64 ≤ 1.4 ms; only `scroll-strip` redraws | < 16 ms | pass |

### N2. Shape preview

`r2b-tools-perf.js`, a rect and a line dragged corner to corner.

| Build | Viewport | CPU | Measure | Value | Budget | Pass? |
|---|---|---|---|---|---|---|
| `f89d422` + working tree, preview :5282 | 1280 × 800 | 4× | handler p95 (rect) | 3.2 ms (max 3.3), 75 moves | < 16 ms | pass |
| `f89d422` + working tree, preview :5282 | 1280 × 800 | 4× | handler + render p95 (rect) | 10.8 ms (max 11.8), 0 frames over 16 ms | < 16 ms | pass |
| `f89d422` + working tree, preview :5282 | 1280 × 800 | 4× | full redraws during drag (rect) | 0 | 0 | pass |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | handler p95 (rect) | 2.6 ms (max 3.0), 75 moves | < 16 ms | pass |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | handler + render p95 (rect) | 9.0 ms (max 9.7), 0 frames over 16 ms | < 16 ms | pass |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | full redraws during drag (rect) | 0 | 0 | pass |
| `f89d422` + working tree, preview :5282 | 1280 × 800 | 4× | handler p95 (line) | 2.2 ms (max 2.4), 75 moves | < 16 ms | pass |
| `f89d422` + working tree, preview :5282 | 1280 × 800 | 4× | handler + render p95 (line) | 8.9 ms (max 9.8), 0 frames over 16 ms | < 16 ms | pass |
| `f89d422` + working tree, preview :5282 | 1280 × 800 | 4× | full redraws during drag (line) | 0 | 0 | pass |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | handler p95 (line) | 2.3 ms (max 2.6), 75 moves | < 16 ms | pass |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | handler + render p95 (line) | 8.6 ms (max 8.8), 0 frames over 16 ms | < 16 ms | pass |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | full redraws during drag (line) | 0 | 0 | pass |

### N3. One-shot tools

`r2b-tools-perf.js`; time from the input event to the painted frame. Rerun 2026-12-03 (2 runs, worst shown; long tasks: none in any step) on top; the step 2b.7 rows below it are kept as history.

| Build | Viewport | CPU | Tool | Value | Budget | Pass? |
|---|---|---|---|---|---|---|
| `f89d422` + tree of 20:42, preview :5282 (rerun) | 1280 × 800 | 4× | fill whole empty grid | 34.2 ms (runs: 27.3, 34.2); `bulk` full redraw, no per-cell paint | ≤ 100 ms | pass |
| `f89d422` + tree of 20:42, preview :5282 (rerun) | 1280 × 800 | 4× | gradient over all rows | 21.8 ms on the move that covers all rows (runs: 19.5, 21.8); down 19.3 / 21.0, up 10.0 / 10.2 | ≤ 100 ms | pass |
| `f89d422` + tree of 20:42, preview :5282 (rerun) | 1280 × 800 | 4× | paste 100 full rows | 37.7 ms (runs: 37.7, 34.5); rows 0–99 onto 100–199 | ≤ 100 ms | pass |
| `f89d422` + tree of 20:42, preview :5282 (rerun) | 1280 × 800 | 4× | repeat to fill the grid | 36.2 ms (×199; runs: 36.2, 24.2) | ≤ 100 ms | pass |
| `f89d422` + tree of 20:42, preview :5282 (rerun) | 1280 × 800 | 4× | resize +100 rows | 59.4 ms (runs: 41.4, 59.4; 150 × 100 → 150 × 200). Resize −100: 49.8 ms (runs: 46.5, 49.8) | ≤ 100 ms | pass |
| `f89d422` + tree of 20:42, preview :5282 (rerun) | 1280 × 800 | 4× | undo of each (worst one; name it) | worst: undo +100 rows 34.9 ms (both runs). Others (worst of 2): undo fill 33.8, undo paste 33.7, undo repeat 33.1, undo gradient 32.2, undo −100 rows 17.9 (run 1 read 0.2 ms, a timing artefact: no frame between the key and the mark; run 2 is the number) | ≤ 100 ms | pass |
| `f89d422` + tree of 20:42, preview :5282 (rerun) | 375 × 812 | 4× | fill whole empty grid | 26.2 ms (runs: 19.1, 26.2); `bulk` full redraw | ≤ 100 ms | pass |
| `f89d422` + tree of 20:42, preview :5282 (rerun) | 375 × 812 | 4× | gradient over all rows | 20.6 ms on the move that covers all rows (runs: 19.1, 20.6); down 18.6 / 19.0, up 9.2 / 10.0 | ≤ 100 ms | pass |
| `f89d422` + tree of 20:42, preview :5282 (rerun) | 375 × 812 | 4× | paste 100 full rows | 40.3 ms (runs: 40.3, 30.9) | ≤ 100 ms | pass |
| `f89d422` + tree of 20:42, preview :5282 (rerun) | 375 × 812 | 4× | repeat to fill the grid | 38.6 ms (×199; runs: 38.6, 30.1) | ≤ 100 ms | pass |
| `f89d422` + tree of 20:42, preview :5282 (rerun) | 375 × 812 | 4× | resize +100 rows | 33.4 ms (runs: 29.5, 33.4; 150 × 100 → 150 × 200). Resize −100: 34.2 ms (runs: 34.0, 34.2) | ≤ 100 ms | pass |
| `f89d422` + tree of 20:42, preview :5282 (rerun) | 375 × 812 | 4× | undo of each (worst one; name it) | worst: undo gradient 33.4 ms. Others (worst of 2): undo fill 29.7, undo +100 rows 29.5, undo paste 28.0, undo repeat 26.1, undo −100 rows 24.0 | ≤ 100 ms | pass |
| `f89d422` + working tree, preview :5282 | 1280 × 800 | 4× | fill whole empty grid | 131.8 ms (re-run 141.3); 30 000 cells painted | ≤ 100 ms | **fail** (superseded) |
| `f89d422` + working tree, preview :5282 | 1280 × 800 | 4× | gradient over all rows | 110.9 ms on the move that covers all rows (re-run 106.8); down 19.0, up 8.4 | ≤ 100 ms | **fail** (superseded) |
| `f89d422` + working tree, preview :5282 | 1280 × 800 | 4× | paste 100 full rows | 55.4 ms; rows 0–99 onto 100–199; probe painted 7 500 of the 15 000 pasted cells (checked in step 2b.11: expected, not a bug. 7 500 of those cells already held the same colour, and a patch lists only changed cells; see the 2b.11 run notes. The measured paste painted half the cells, so this number is a lower bound for a paste onto empty rows) | ≤ 100 ms | pass (superseded) |
| `f89d422` + working tree, preview :5282 | 1280 × 800 | 4× | repeat to fill the grid | 79.8 ms (×199); 15 000 cells painted | ≤ 100 ms | pass (superseded) |
| `f89d422` + working tree, preview :5282 | 1280 × 800 | 4× | resize +100 rows | 144.9 ms (150 × 100 → 150 × 200; `MAX_CELLS` blocks 200 → 300). Resize −100: 89.8 ms | ≤ 100 ms | **fail** (superseded) |
| `f89d422` + working tree, preview :5282 | 1280 × 800 | 4× | undo of each (worst one; name it) | worst: undo fill 126.5 ms (re-run 112.4). Others: undo gradient 114.7, undo −100 rows 106.9, undo +100 rows 62.6, undo repeat 66.6, undo paste 39.9 | ≤ 100 ms | **fail** (superseded) |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | fill whole empty grid | 135.8 ms; 30 000 cells painted | ≤ 100 ms | **fail** (superseded) |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | gradient over all rows | 129.2 ms on the move that covers all rows; down 18.3, up 8.7 | ≤ 100 ms | **fail** (superseded) |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | paste 100 full rows | 41.5 ms | ≤ 100 ms | pass (superseded) |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | repeat to fill the grid | 78.9 ms (×199) | ≤ 100 ms | pass (superseded) |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | resize +100 rows | 149.1 ms (150 × 100 → 150 × 200). Resize −100: 88.8 ms | ≤ 100 ms | **fail** (superseded) |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | undo of each (worst one; name it) | worst: undo fill 135.1 ms. Others: undo gradient 121.9, undo −100 rows 115.3, undo repeat 74.7, undo +100 rows 67.7, undo paste 45.4 | ≤ 100 ms | **fail** (superseded) |

### N4. Pinch

Chromium touch emulation, fit to largest zoom and back. Rerun 2026-12-03 on top; step 2b.7 rows kept as history.

| Build | Viewport | CPU | Measure | Value | Budget | Pass? |
|---|---|---|---|---|---|---|
| `f89d422` + tree of 20:42, preview :5282 (rerun) | 375 × 812 | 4× | frame p95 | 5.8 / 6.0 ms (2 runs; max 33.3 / 33.4); 3 of 301 / 303 frames over 16 ms; one zoom redraw at the end, 55.9 / 44.5 ms in chunks | < 16 ms | pass |
| `f89d422` + tree of 20:42, preview :5282 (rerun) | 375 × 812 | 4× | longest task | 0 long tasks over 50 ms (observer, both runs); longest top-level task in the trace 32.5 ms (run 2), 0 over 50 ms | ≤ 50 ms | pass |
| `f89d422` + tree of 20:42, preview :5282 (rerun) | 768 × 1024 | 4× | frame p95 | 4.9 / 4.1 ms (max 50.0 / 49.9: one rAF interval holding several chunk tasks); 3 of 300 frames over 16 ms; one zoom redraw at the end, 58.4 / 57.6 ms in chunks | < 16 ms | pass |
| `f89d422` + tree of 20:42, preview :5282 (rerun) | 768 × 1024 | 4× | longest task | 0 long tasks over 50 ms (observer, both runs); longest top-level task in the trace 32.0 ms (run 2), 0 over 50 ms | ≤ 50 ms | pass |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | frame p95 | 16.7 ms (max 83.3); 23 of 321 frames over 16 ms; zoom redraw p95 83.1 ms (max 89.9, 74 redraws) | < 16 ms | **fail** (superseded) |
| `f89d422` + working tree, preview :5282 | 375 × 812 | 4× | longest task | 98 ms (9 tasks over 50 ms) | ≤ 50 ms | **fail** (superseded) |
| `f89d422` + working tree, preview :5282 | 768 × 1024 | 4× | frame p95 | 16.6 ms (max 83.4); 22 of 315 frames over 16 ms; zoom redraw p95 83.0 ms (max 93.7) | < 16 ms | **fail** (superseded) |
| `f89d422` + working tree, preview :5282 | 768 × 1024 | 4× | longest task | 101 ms (8 tasks over 50 ms) | ≤ 50 ms | **fail** (superseded) |

### N5. Save size

Dev server :5281 is enough; network panel.

| Build | Viewport | Case | Request bytes | Budget | Status | Pass? |
|---|---|---|---|---|---|---|
| dev :5281 | 1280 × 800 | 150 × 200, every cell locked, 12 colours | 35 827 (mask 5 000 chars) | ≤ 61 440 (`MAX_SAVE_BYTES`) | 200 | pass |
| dev :5281 | 1280 × 800 | the same, save on leave (row 0 re-locked, "All designs" clicked 634 ms after the stroke) | 35 827; exactly 1 save | ≤ 61 440 | 200 | pass |

### N6. Hit areas

Touch emulation; size of the element that gets the tap, measured at the point a finger lands
(`document.elementFromPoint` on a 2 px grid over the control, plus a CDP touch tap near its far corner).

| Build | Viewport | Control | Width × height | Budget | Pass? |
|---|---|---|---|---|---|
| dev :5281 | 375 × 812 | Palette (no active colour); corner tap opens the sheet | 44 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | Palette with an active colour ("Palette: H2") | 46 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | Materials; corner tap opens the sheet | 44 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | Undo (header); corner tap 5/0 → 4/1 | 44 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | Redo (header); corner tap 4/1 → 5/0 | 44 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | Pencil; corner tap selects it | 44 × 44 (with 0 colours it is disabled; the tap lands on its 44 × 44 tooltip wrapper) | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | Eraser; corner tap selects it | 44 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | Fill (bar); corner tap selects it | 44 × 44 (disabled with 0 colours, as Pencil) | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | Hand (bar); corner tap selects it | 44 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | More tools (trigger); corner tap opens the menu | 44 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | More tools: fill (in the bar at this width, see above) | 44 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | More tools: eyedropper (tap → eyedropper) | 216 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | More tools: line (tap → line) | 216 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | More tools: rect (tap → rect) | 216 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | More tools: ellipse (tap → ellipse) | 216 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | More tools: gradient (tap → gradient (2 colours)) | 216 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | More tools: select (tap → select) | 216 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | More tools: hand (in the bar at this width, see above) | 44 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | More tools: mask (tap → mask) | 216 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | More tools: mirror h (tap → h on, menu stays open) | 216 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | More tools: mirror v (tap → v on, menu stays open) | 216 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | More tools: Filled shapes (tap → on) | 216 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | More tools: Second colour (sub-menu trigger; tap opens the sub-menu) | 216 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | More tools: Zoom in (tap 11.4 → 12) | 216 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | More tools: Zoom out (tap 12 → 8) | 216 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 375 × 812 | Selection bar: Copy / Paste / Repeat / Clear selection | 44 × 44 each | ≥ 44 × 44 | pass |
| dev :5281 | 768 × 1024 | Palette (no active colour), label shown | 90 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 768 × 1024 | Palette with an active colour | 102 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 768 × 1024 | Materials | 44 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 768 × 1024 | Undo / Redo (header), corner taps 5/0 → 4/1 → 5/0 | 44 × 44 each | ≥ 44 × 44 | pass |
| dev :5281 | 768 × 1024 | Pencil / Eraser / Fill / Hand (bar), corner taps select each | 44 × 44 each | ≥ 44 × 44 | pass |
| dev :5281 | 768 × 1024 | More tools (trigger) | 44 × 44 | ≥ 44 × 44 | pass |
| dev :5281 | 768 × 1024 | Zoom out / Zoom in (bar; 24 → 16, 16 → 24) | 44 × 44 each | ≥ 44 × 44 | pass |
| dev :5281 | 768 × 1024 | More tools: eyedropper, line, rect, ellipse, gradient, select, mask, mirror h, mirror v, filled, second colour | 216 × 44 each | ≥ 44 × 44 | pass |
| dev :5281 | 768 × 1024 | Selection bar: Copy / Paste / Repeat / Clear selection | 74 / 78 / 88 / 44 × 44 | ≥ 44 × 44 | pass |

### N7. Dialog widths

| Build | Viewport | Dialog | Right edge (px) | Page scroll width | Budget | Pass? |
|---|---|---|---|---|---|---|
| dev :5281 | 375 × 812 | add bead | 359 (left 16) | 375 | ≤ 375 / = 375 | pass |
| dev :5281 | 375 × 812 | custom colour | 359 (left 16) | 375 | ≤ 375 / = 375 | pass |
| dev :5281 | 375 × 812 | settings | 359 (left 16) | 375 | ≤ 375 / = 375 | pass |
| dev :5281 | 375 × 812 | resize | 359 (left 16) | 375 | ≤ 375 / = 375 | pass |
| dev :5281 | 375 × 812 | shortcuts | 359 (left 16) | 375 | ≤ 375 / = 375 | pass |
| dev :5281 | 375 × 812 | delete | 347.5 (left 27.5) | 375 | ≤ 375 / = 375 | pass |
| dev :5281 | 375 × 812 | leave | 347.5 (left 27.5) | 375 | ≤ 375 / = 375 | pass |

## Run notes

Free-form notes per row (what the page showed, retries, anything odd). Filled during the run.

### 2026-12-03 step 2b.0c (tester half): R12, R22, R23 in Chromium, B19 first look

Build: **dev :5281** (`pnpm --dir studio dev --port 5281 --strictPort`; page title checked = Cimelia before each
probe), uncommitted working tree with the designer's new `GridCanvas` props. Browser: Playwright headless Chromium
158.0.8127.108. Each probe opens and closes its OWN context. No sign-in: the real `GridCanvas` is mounted on
`/login` by `e2e/designer-probes/canvas-harness.mjs` (imported through Vite, so the app's own React copy) with a
tiny editor around it: a stroke paints colour 0, `"cancel"` puts back the cells from `"start"`, `onZoomGesture`
sets the zoom (inside `flushSync`, timed), `onCursor` sets the cursor. Every callback is logged. Not wired into the
editor yet (2b.6), so nothing here covers the editor's own listener or shortcuts.

Probes: `e2e/designer-probes/r12-pinch.js` (375 × 812, `isMobile`, `hasTouch`, dpr 3, CDP
`Input.dispatchTouchEvent`), `r22-keys.js` and `r23-cursor-a11y.js` (1280 × 800). Console errors: none. Page
errors: none. Failed requests: none.

**Probe fact found on the way:** CDP `touchEnd` releases the points it LISTS (not the ones left out):
`touchEnd [finger 1]` fired `pointerup` for finger 1. `r12-pinch.js` `up()` is written that way.

| Claim | Viewport | Build | Result | What the page showed | Evidence |
|---|---|---|---|---|---|
| R12 control (near miss): with no canvas, the same CDP two-finger spread zooms the page | 375 | dev | **pass** (probe can see a page zoom) | `visualViewport.scale` 1 → 5 | `r12-pinch.js` §0 output |
| R12a Second finger during a stroke sends `"cancel"`; the painted cells go back | 375 | dev | **pass** | painted 5 during the stroke → 0 after the second finger; 1 × `stroke:cancel:-1`; log `start, move ×4, cancel` | §1 output |
| R12a near miss: a one-finger stroke with no second finger is not cancelled | 375 | dev | **pass** | painted 5, 0 cancels, ends with `stroke:end` | §1 output |
| R12b Nothing paints until every finger is up | 375 | dev | **pass** | lift finger 2, drag the left-over finger 1 over 4 cells: 0 callbacks, painted 0. After all up, a new one-finger stroke paints 4 cells (positive control) | §1 output |
| R12c Pinch on the drawing zooms only the canvas | 375 | dev | **pass** | zoom 8 → 20.29 (spread) → 10.05 (pinch in), 22 `onZoomGesture` calls; `visualViewport.scale` 1 / 1 / 1; page scroll 0,0; 0 cells painted | `2b0c-r12-pinch-375.png` |
| R12d The point under the fingers stays put | 375 | dev | **pass** while the drawing is larger than the frame | design point under the midpoint drifts 0.48 CSS px (spread to 20.3) and 0.38 px (back to 10.0). Note: pinching in until the drawing is narrower than the frame centres it, so the point must move (first run: 44 px at zoom 3.9, 60 × 120 design); expected, not a fault | §2 output |
| R12e Two fingers moving together pan | 375 | dev | **pass** | zoom 8 → 8; frame scrolled +60, +80 for a finger move of −60, −80; design point drift 0.00 px; painted 0; `visualViewport.scale` 1 | §3 output |
| R12f Pinch in the margin beside a small drawing does not zoom the page | 375 | dev | **pass** | 10 × 20 design at 4 px/mm (drawing 100 × 176 at x 137); both fingers at x 77: `visualViewport.scale` 1, canvas zoom unchanged (4), painted 0 | `2b0c-r12-margin-375.png` |
| R12g Mixed: one finger on the drawing, the second in the margin | 375 | dev | **fail** (gap, not in the brief's list) | the second finger never reaches the drawing element, so no `"cancel"`: the stroke paints 5 cells while the user is pinching, no zoom; page does not zoom (scale 1). See "Canvas code" below | §4 output |
| R12h `onZoomGesture` at most once per animation frame | 375 | dev | **unverified** | 12 back-to-back CDP moves took 13 frames and gave 12 calls: CDP acks each touch event after a frame, and Chromium aligns touchmove to frames, so the canvas's own rAF guard is not exercised here | §4b output |
| R12 iOS Safari `gesturestart` | – | – | **not run – needs real device** (2b row 23, user, §8 Q1) | – | – |
| R22a Arrows with the frame focused move the cursor and are prevented | 1280 | dev | **pass** | first ArrowRight → cursor on the top-left wholly visible cell (1680 of 120 × 200, scrolled 100/200), then →→→↓↓ → 1681, 1682, 1683, 1803, 1923; every keydown `defaultPrevented` | `r22-keys.js` output |
| R22b Space paints the cursor cell once, one undo step | 1280 | dev | **pass** | `stroke:start:1923, stroke:end:1923, cursor:1923:paint`; held Space (3 repeats) paints once, all 4 keydowns prevented | output |
| R22c Alt, Ctrl, ⌘ and Ctrl+Alt (AltGr) with arrows or Space: nothing, not prevented | 1280 | dev | **pass** | 8 combinations: 0 callbacks, `defaultPrevented` false on every keydown, frame not scrolled | output |
| R22d During IME composition: nothing, not prevented | 1280 | dev | **pass** (synthetic event) | `keydown` with `isComposing: true` for ArrowRight and Space on the frame: 0 callbacks, not prevented. Near miss: the same synthetic ArrowRight without `isComposing` moves the cursor and is prevented, so the guard, not "synthetic events are ignored", stops it. CDP `Input.imeSetComposition` starts no composition on the non-editable frame (`isComposing` stayed false, keys acted), so a real IME is **unverified** | output |
| R22e Keys the canvas leaves alone: PageDown, End, Home, `b`, Enter | 1280 | dev | **pass** | 0 callbacks, none prevented; PageDown, End, Home scroll the frame natively | output |
| R22f Focus not on the frame | 1280 | dev | **pass** | focus on body, ArrowRight: 0 callbacks, not prevented | output |
| R22g Without `onCursor` (2a behaviour) | 1280 | dev | **pass** | ArrowDown ×3 and Space: 0 callbacks, not prevented, frame scrolls (+36, +242) | output |
| R22h `preventDefault` only when it acts | 1280 | dev | **fail (minor)** | Space in hand mode (`mode="pan"`) and auto-repeated Space are prevented but do nothing. Repeats are fine (they would page-scroll mid-paint); the hand-mode case is the deviation. Also not covered by the code: Space while `disabled` and Space during a pointer stroke are prevented without acting (by reading, not run) | output |
| R22 observation | 1280 | dev | note | Shift+ArrowLeft moves the cursor (Shift is not checked); §3.15.6 says nothing about Shift. The first arrow press scrolled the frame by (−16, −21) to give the new cursor 24 px of room | output |
| R22 editor-level shortcuts (§3.15.6 table, window listener) | – | – | **unverified – after 2b.6** | not wired yet | – |
| R22 real keyboards and layouts | – | – | **not run – needs real device** (2b row 24, user) | – | – |
| R23a `role="region"`: in the AX tree, focusable, Tab reaches it, arrows and Space reach the handler | 1280 | dev | **pass** | AX role `region`, name "Siatka koralików" (pl page), not ignored, `focusable` true; 6 Tabs from the top of `/login`, `:focus-visible` true; → ↓ Space gave `cursor:0:move, cursor:20:move, stroke:start:20, stroke:end:20, cursor:20:paint`. Inner canvas: AX `image`, name "Bead grid, 20 columns by 40 rows", description from the summary | `2b0c-r23-region-1280.png` |
| R23b `role="application"` (set by hand): the same | 1280 | dev | **pass** | AX role `application`, same name, focusable, 6 Tabs, same 5 callbacks, same inner image | `2b0c-r23-application-1280.png` |
| R23 real screen reader (VoiceOver passes arrows and Space to `application` but not to `region` in browse mode) | – | – | **not run – needs real device** (2b row 25, user, §8 Q1) | Chromium's tree cannot show what a screen reader intercepts | – |
| B19 first look: one pinch zoom step at 4× CPU | 375 | **dev, indicative** | within budget | 150 × 200, every cell coloured, zoom 4 → 33.4 over 30 steps: zoom step (React commit + full redraw, timed around `flushSync`) p50 4.4 ms, p95 9.4 ms, max 14.2 ms; full redraw alone p50 1.8, p95 7.0, max 10.7 ms (30 redraws, all "zoom"); rAF intervals p95 16.7 ms, max 16.8 ms, 0 over 20 ms; 0 long tasks. Real measurement: step 2b.7, production build, to the largest zoom (64) | `r12-pinch.js` §5 output |

**Canvas code (for the designer):**
1. R12g: a second finger that lands in the frame's margin (outside `[data-grid-drawing]`) does not cancel the stroke
   and does not start a pinch. On a phone a small design leaves a wide margin, so this will happen. Fix: listen for
   `pointerdown`/`pointermove`/`pointerup` of touch pointers on the frame (`frameRef`), not only on the drawing, for
   the pinch bookkeeping (`paint.touches`, `startPinch`); keep the stroke on the drawing. Expected: second finger
   anywhere in the frame → `onStroke("cancel")`, then pinch; a pinch wholly in the margin then zooms the canvas
   too, instead of doing nothing (R12f today: nothing happens).
2. R22h: in `onKeyDown` (`grid-canvas.tsx` ~L584–592), move `e.preventDefault()` for Space below the
   `mode === "pan" || disabled || paint.stroke` check, or decide that Space should never scroll the frame while
   the cursor keys are on and say so in §3.15.6. Keep preventing auto-repeat.

### 2026-12-03 step 2b.7: speed gate (rows 18–21, tables N1–N4)

Build: **preview :5282**: `pnpm --dir studio build`, then `pnpm exec vite preview --port 5282 --strictPort` in
`studio/`. Commit `f89d422` plus the uncommitted working tree. Page title checked: "Sign in · Cimelia Studio". The
server was stopped at the end. Browser: Playwright headless Chromium (`HeadlessChrome/158.0.0.0`). 4× CPU through
CDP `Emulation.setCPUThrottlingRate`. Every run used its own new context and a new throwaway user
(`e2e+tester-2b7p-<timestamp>@example.test`). Console errors: none. Page errors: none. Failed requests: none.

Probes:
- N1: `e2e/designer-probes/r10-perf-prod.js` with `OVERLAYS = true`, on the seed's `bigMask` design. Every 5th row is
  locked, so 20 % of the cells are hatched. It turns on symbol view and selects rows 3–12 with the select tool (the
  floating bar shows "Rows 3–12"). It shows the cell cursor at top left (live region: "Row 1, column 1: C0"), then
  switches back to the pencil.
  - The runs: 14 strokes at fit and 4 at zoom3 per viewport, plus scroll runs at fit, zoom3, 64 px/mm, and at 375
    also dpr 3. Overlays on screen: `2b7-n1-zoom3-*.png`.
  - The probe's own "Selection" label read returned null. The selection is visible in the screenshot, so that read
    is only a probe selector issue.
- N2–N4: `e2e/designer-probes/r2b-tools-perf.js`. It uses the seed's `big` and `bigEmpty` designs, the whole grid
  visible at the smallest zoom (cell 1.43 × 2.1 px).
  - One-shot time runs from the input event's `timeStamp` to the end of the first frame painted after it: rAF, then
    a MessageChannel message.
  - Pinch: a touch context (`isMobile`, dpr 3) with CDP `Input.dispatchTouchEvent`, 40 steps from fit to 64 px/mm
    (cell 91.5 px) and back. Frame work is the busy time of top-level `RunTask` on `CrRendererMain` inside each rAF
    interval of a Chrome trace. The longest task comes from the same trace.
  - The page did not zoom (`visualViewport.scale` 1).
- Fixes to the probes made on the way (test code only):
  - The palette is `ul[role=radiogroup]`. Since 2b, the tool bar is a radiogroup too.
  - Radix menus need a real Playwright click; a DOM `click()` does not open them.
  - Zoom in uses the `+` key. The "Zoom in" button is not on screen below lg.
  - r10 samples each cell at its centre when the cell is under 5 CSS px wide. The first N1 run sampled at 0.22 of the
    width and hit the antialiased edge on 2.2 px cells: painted and changed then differed by 1–3 cells in 6 of 14
    strokes at 375. After the fix they are equal in all strokes, and every timing stays in the same range.
- The +100 rows case is measured from 150 × 100 back to 150 × 200. A 150 × 200 design is already `MAX_CELLS`
  (30 000), so it cannot grow.

**Preview sign-in (for the chief):** `vite preview` runs the Worker with `BETTER_AUTH_URL` from the built
`wrangler.json` (the production URL). Better Auth therefore rejects sign-up with Origin localhost:5282 ("Invalid
origin"), and also with no Origin. A session from the dev server is not valid on the preview either.
- Workaround: the sign-up request, sent only to localhost from the context's `request`, carries
  `Origin: https://inventory.cimelia.pl`.
- `e2e/designer-login.js` allows only local origins, so as written it cannot sign in on a preview build.
- A preview-mode option in designer-login.js (or a local `BETTER_AUTH_URL` for preview) would fix this. The helper
  used here is git-ignored under `e2e/evidence/2026-12-03-2b7/`.
- `/e2e/` is not served by the preview, so the seed module is routed in from the repo inside the same call.

**Shared browser:** the MCP browser's contexts were closed between calls, once in the middle of a run (likely another
agent's `browser_close`). Each measurement therefore signs up, seeds and measures in ONE call
(`e2e/evidence/2026-12-03-2b7/runner*.js`, git-ignored).

**Verdicts:**
- A29 with the 2b overlays (B12, row 18): **pass** at 1280 and 375.
- B17 (row 19): **pass**.
- B18 (row 20): **miss** at both viewports.
  - Over budget: fill 132–141 ms, gradient 107–129 ms, resize +100 rows 145–149 ms, undo of fill 112–135 ms, undo
    of gradient 115–122 ms, undo of −100 rows 107–115 ms.
  - Within budget: paste, repeat, resize −100, and the other undos.
  - The long tasks are about 100–127 ms on the failing tools.
- B19 (row 21): **miss** at 375 and 768. Frame p95 is 16.6–16.7 ms, about 1 in 14 frames takes 83 ms, and each zoom
  step's redraw takes about 83 ms (p95). The longest task is 98–101 ms.
- As the brief says: stop after a miss. Fix 1 (§3.15.5) goes to the designer, then step 2b.7 runs again.

### 2026-12-03 step 2b.11: smoke run

Build: **dev :5281** (`pnpm --dir studio dev --port 5281 --strictPort`; title "Sign in · Cimelia Studio" checked by
`designer-login.js` before every sign-up) unless a row says preview. Tree: `f89d422` plus the uncommitted working tree
(63 changed files at the start). Browser: Playwright MCP headless Chromium. Evidence: `e2e/evidence/2026-12-03-2b11/`
(written `2b11/<file>` below).

How it ran:
- Probe `e2e/designer-probes/s2b-smoke.js` (SET ME block; `PARTS`), started by a git-ignored runner
  (`e2e/evidence/2026-12-03-2b11/run.js`, filled by `mk.sh`). Each call: `designer-login.js` signs a new throwaway
  user up in a context tagged `tester-2b11` (Origin `http://localhost:5173`, the dev `BETTER_AUTH_URL`), then the
  probe seeds its own designs with `designer-2a-seed.mjs` inside the page and measures. The context is closed at the end.
- The probe reads the editor's reducer state through the React fiber of `[data-grid-drawing]` (read-only; the
  root's current tree, because the DOM node's own fiber can be the stale alternate). Expected cells come from the
  row's spec, written by hand in the probe, not from the app's code.
- Saves are read from the network (POST `/designs/:id/save` body size and status).
- Notation: cells as (column,row) are 0-based, as the probe has them; "row 21" in words is 1-based, as the UI shows.
- The preview build (:5282) was not used in step 2b.11. Every row run here ran on dev. Rows 18–21 and 2a row 24
  keep their step 2b.7 preview results.
- 2a regression (row 14) also ran the existing 2a probes `f6-rows-14a-21a-29.js`, `r14-conflict.js` and
  `r21-phone.js`. They were called with a page of a context tagged `tester-2b11-reg`, never the default page, from
  the git-ignored runners `run2.js`, `run3.js` and `run4.js`.
- Paste verdict: in the dev page, `pattern.ts` and `grid.ts` were imported and their functions called directly (no
  sign-in; a scratch context).

**Rows 1–3** (`PARTS = ['tools']`, 1280 × 800 and 375 × 812, same numbers at both; every tool picked from the rail
at 1280 and from the bottom bar or "More tools" at 375). Seed `small` (20 × 40, columns alternate colour 0 / 1):
- Row 1: all visible at the smallest zoom.
  - Fill at (4,10) with colour 1: 40 cells, all of column 4, one undo step.
  - Line (0,0)–(5,0), colour 0: 4 cells changed (the other 2 were already 0), all 6 cells are 0, one step.
  - Rect outline (2,2)–(6,5): 8 changed, every perimeter cell 1, inside untouched, one step.
  - Filled rect (8,2)–(12,5): 8 changed, all 20 cells 0, one step.
  - Ellipse in (2,10)–(8,16): 8 changed, all inside the box, the 4 extreme points painted, the 4 corners untouched, one step.
  - Gradient rows 21–31 (0-based 20–30), colour 0 → default second colour 1: first row all 0, last all 1, only 0/1,
    rows above and below unchanged, one step; undo and the same drag again gives the same cells.
  - Eyedropper on a colour-1 cell: colour 0 → 1, tool back to pencil, no undo step. On an empty cell: nothing changes
    (colour stays, the tool stays eyedropper).
  - **Finding (minor, plan wording):** the second colour's share per row is not rising row by row. Over the 11 rows
    the counts of colour 1 (of 20) were 0, 0, 5, 0, 10, 10, 15, 10, 20, 15, 20. Each row uses one row of the 4 × 4
    Bayer matrix, so the share is quantised to 25 % steps and drops back on some rows (row 4: 0 after 5). B2's
    wording (first row A, last row B, same input same cells) holds; §3.15.2's "row by row, the share rises" does not
    hold for short gradients. For the designer: decide if banding is acceptable, or compare the row's share against
    the mean of its Bayer row so each row's count is monotonic.
- Row 2 (fresh `small`): "Lock beads" drag over row 21 (0-based 20): 20 locked. Fill at (10,5) with colour 1: 20
  cells changed, all in column 10, rows 1–20 only; the locked cell and every row below it unchanged (the unlocked
  run of row 1 filled 40).
- Row 3 (fresh `small`, first painted all colour 0 with one filled rect): mirror h and v on. Pencil (0..3, 1):
  16 cells = the 4 copies exactly; line (0..4, 3): 20 = 4 copies; rect outline (1,5)–(4,8): 48 = 4 copies; each one
  undo step. Fill inside the first rect with mirror on: 4 cells, (2,6) (3,6) (2,7) (3,7) only, not mirrored.

**Row 4** (`mask`, 1280 and 375, same at both; fresh `small`, row 1 painted all colour 1, row 2 all colour 0):
- "Lock beads" drags over rows 11, 12, 13: 60 cells locked, 3 undo steps (one per stroke), `version` up.
- Fill at (4,5) with colour 1: 100 cells, rows 2–10 only; every locked cell unchanged.
- Paste of rows 1–3 at row 10: 0 cells changed. Without the lock, rows 11–12 would have changed: row 2 (all 0) onto
  alternating row 11. No change, so no undo step.
- Repeat of rows 1–2, 6 times: 10 cells changed, all in row 14 (the first unlocked alternating row); rows 11–13 unchanged.
- Hatch, pixel check at 16.8 CSS px per bead: in colour view, a locked colour-0 bead has 2 colours in its middle
  60 % (34 % off the main colour); a free one has 1. Symbol view: hatched rows clearly visible in the screenshot.
- Save 200 with a 134-character mask. After a reload and after "All designs" and back through the card, all 60
  cells are locked with the same values.

**Row 5** (`rows`, both viewports, same numbers):
- Select rows 1–3: bar "Rows 1–3", Copy sets the clipboard.
- Paste at row 21: rows 21–23 equal rows 1–3, one step.
- Paste at row 39: rows 39–40 equal rows 1–2, the grid stays 40 rows, one step.
- Repeat rows 1–3, 50 times: rows 4–40 follow the 3-row pattern, still 40 rows, one step.
- Copy again, then add a custom colour: clipboard empty, Paste disabled. Copy again, undo the colour: clipboard
  empty, Paste disabled.

**Rows 6–7** (`resize`, both viewports): 20 × 40, add 10 rows at the top, remove 2 columns on the right → 18 × 50.
Cells kept: new top rows empty, the rest shifted down. 2 undo steps. Without a reload:
1. layout: cell size unchanged, drawing 552 × 2104 (was 608 × 1693) at 1280;
2. stats: "720 beads in 2 colours, 180 empty cells" = 900;
3. Materials: "18 × 50", finished length 11.5 cm;
4. canvas label "Bead grid, 18 columns by 50 rows";
5. subtitle "Loom · Round 11/0 · 18 × 50" (shown at 1280; at 375 it is `hidden md:block` by design, text updated);
6. `/designs` card "18 × 50", ≈ 11.5 cm = Materials.

Undo twice: 20 × 40 and the original cells; redo twice: 18 × 50 again; save 200 with 18 × 50. Row 7: opened from the
card, after a reload, and after opening another design then Back: 18 × 50, same cells, status "Saved", 0 save
requests on open.

**Row 8** (`symbols`, seed `big`, 12 colours; the same numbers at 1280 and 375). The pixel check counts distinct
colours in the middle 60 % of one C0 bead, in colour view and in symbol view:

| zoom (px/mm) | bead height (CSS px) | colours, colour view | colours, symbol view | symbol drawn |
|---|---|---|---|---|
| 1 (smallest) | 2.1 | 1 | 1 | no |
| 4 | 8.4 | 3 | 3 | no |
| 6 | 12.6 | 3 | 13 | yes |
| 64 (largest) | 134.4 | 1 | 15 | yes |

- dpr 1, 2, 3 (375 × 812, zoom 64): canvas backing 375, 750, 1125 px for 375 CSS px; symbols drawn at each.
- Picker on C0 (symbol A): "B – used by C1" has `aria-disabled="true"`, and the hint under the grid shows the same
  text. Clicking it changes nothing (still A, no undo step). Picking the free "N" sets it in one undo step, saved 200.
- Not covered: no zoom step lands between 10 and 12.6 px, so the exact 10 px edge was not seen in the browser.

**Row 9** (`keys`, 1280, seed `big`):
- B, E, G, I, L, R, O, M, V, H each picked their tool once. `]` moved C0 → C1, `[` moved it back.
- Zoom, one step per key: `+` 2.65 → 3, `=` 3 → 4, `-` 4 → 3.
- Undo/redo counts after 3 strokes (start 3/0): ⌃Z 2/1, ⌘Z 1/2, ⌃⇧Z 2/1, ⌃Y 3/0, ⌘Z then ⌘⇧Z 3/0.
- ⌃C on a 3-row selection, then ⌃V lower down: rows equal, one undo step. Esc cleared the selection. `?` opened
  "Keyboard shortcuts".
- Nothing fired (tool stayed eraser) for: `b` with the dialog open; "b" typed in the settings Name field (the field
  got it); `g` with the "More actions" menu open; Alt+G; Ctrl+G.
- ⌃B and ⌘B toggled the sidebar (expanded → collapsed → expanded) without changing the tool.

**Row 10** (`keys`, 1280): `/designs` → A → "All designs" → B → Back → Forward (on B). Then `]` once and ⌘Z once:
colour C0 → C1 (one step), undo 2 → 1 (one step). A second check meant to land on A after two more Back presses
ended on B instead, so it is not counted as evidence.

**Row 11** (`keys`, 1280, seed `big` at fit, active colour C5). The live region read, in order: "Row 1, column 1: C0"
(first press: the top-left visible cell), "Row 1, column 2", "Row 1, column 3", "Row 2, column 3", "Row 3, column 3:
C0". Space painted only that cell with C5 in one undo step; the live region then read "Row 3, column 3: C5". Page
Down scrolled the frame 0 → 472 px. Space typed in the Name field: no paint, the field got the space.

**Row 15** (`list`, both viewports; big = "Lato", small = "Zima" through the settings action):
- Menu options "All collections", "Lato", "Zima". Lato → `?collection=Lato` and only big; Zima → only small.
- Back → Lato (list and menu), Forward → Zima.
- `?collection=lato` by URL: 0 cards, "No designs match this search.", menu shows "lato".
- "All collections" removes the query and shows every card.

**Extra checks** (brief), `extras` part, seeds `big` and `small`:

| Check | 1280 (rail) | 375 ("More tools" sub-menu) | Result |
|---|---|---|---|
| Gradient default second colour `(color+1)%n`, active C0 / C5 / C11 | C1 / C6 / C0 (state −1 = default) | C1 / C6 / C0 | pass |
| Pick C10, then remove C3 (index shift) | C10 kept (state 10 → 9) | same | pass |
| Then remove C10 itself | reset to the default C1 (state −1) | same | pass |
| Undo that removal | C10 back in the palette; second colour stays the default C1 | same | note: the picked second colour is not part of undo; §3.15.3 does not ask for it |
| One colour (`small` after removing the second) | Gradient disabled; tooltip "Add a second colour first" | "Gradient" item `aria-disabled`, "Second colour" sub-menu disabled, no hint text shown | 1280 pass; **375 fail (minor)**: no reason is shown for the disabled Gradient below lg |

Evidence: `2b11/x-color2-*.png`, `x-one-colour-*.png`.

**Paste verdict (N3, "7 500 of 15 000")**: expected, not a bug. Checked in the dev page by importing
`app/lib/beading/pattern.ts` and `grid.ts` on a 150 × 200 empty grid. Gradient from (70,0) to (70,199), then paste
rows 0–99 at row 100:

| Gradient colours | gradient patch | paste patch | cells in rows 0–99 equal to rows 100–199 before the paste | paste onto empty rows | onto empty rows with rows 150–199 locked |
|---|---|---|---|---|---|
| [2, 3] | 30 000 | 7 500 | 7 500 | 15 000 | 7 500 |
| [0, 1] | 30 000 | 7 500 | 7 500 | 15 000 | 7 500 |
| [2, 5] | 30 000 | 7 500 | 7 500 | 15 000 | 7 500 |

The paste patch is exactly 15 000 minus the cells that already held the same colour. The Bayer matrix repeats every
4 rows, so row r and row r + 100 use the same matrix row. With the dither thresholds, half of those cells come out
the same. The 2b.7 design had no mask and all 100 rows fit, so masked or cut-off cells were not the cause. One
consequence: the N3 paste time (55.4 ms) is for 7 500 painted cells. A paste onto empty rows paints all 15 000, so
that row of N3 is not a worst case.

**Row 12** (`touch`, seed `big`; own context with `hasTouch`, `isMobile`, dpr 2, `pointer: coarse` true; touches
sent with CDP `Input.dispatchTouchEvent`):

| Check | 375 × 812 | 768 × 1024 |
|---|---|---|
| Pinch out around the frame centre | zoom 1.52 → 6.40; bead under the centre (75,92) → (74,92); `visualViewport.scale` 1; 0 cells, 0 undo | zoom 2.16 → 9.09; (75,88) → (74,88); scale 1; 0 cells |
| Two-finger pan, both fingers up 120 px | frame scrollTop 952 → 1072, zoom unchanged, 0 cells, scale 1 | 1291 → 1411, the same |
| Pinch in | zoom 6.40 → 1.28; bead under the centre (74,101) → (75,100); scale 1 | 9.09 → 1.82; (74,95) → (75,100) (the scroll is clamped near fit) |
| One-finger paint, pencil C5 | 7 cells, one undo step; frame and page scroll stay 0 | the same |
| Stroke, then a second finger on the beads | 6 cells painted mid-stroke, 0 left after; undo unchanged | the same |
| Stroke, then a second finger in the frame's margin (8 px inside the drawing's 24 px padding) | 6 mid-stroke, 0 after; undo unchanged | the same |
| Hand tool, one-finger drag (zoom 8) | frame scroll (0,0) → (100,100), 0 cells, undo unchanged | the same |

**Row 13** (`hits`, seed `small`, the same touch context). Numbers are in N6.
- Every tool is reachable from the bottom bar.
  - At 375: Pencil, Eraser, Fill and Hand are in the bar. The rest are in "More tools": Eyedropper, Line, Rectangle,
    Ellipse, Gradient, Select rows, Lock beads, both mirrors, Filled shapes, Second colour, Zoom in, Zoom out.
  - At 768 the zoom buttons are in the bar instead.
- Each control got a CDP tap 2 px inside the far corner of its measured hit box. Each tap did its job: picked the
  tool, opened the menu or sheet, stepped undo or redo, toggled the option, or zoomed.
- The More tools menu at 375 is taller than the space above the bar, so Zoom in and Zoom out are reached by
  scrolling the menu. Measured after scrolling them into view.
- With no colours, Pencil, Fill and Gradient are disabled. A tap lands on their 44 × 44 tooltip wrapper. Measured
  again with 2 colours.
- Selection bar at 375: left 38, right 337, width 299; the bar's scrollWidth equals its clientWidth (299), and the
  page scrollWidth is 375. No overflow. Its buttons are 44 × 44.
- Probe note: the first 768 run picked menu items by their first word. So "Mirror top and bottom" tapped
  "Mirror left and right" again, and "Zoom out" tapped "Zoom in". Items are now picked by position. The 375 re-run
  is the one recorded. The 768 hit sizes are unaffected, since every menu item is 216 × 44.

**Row 16** (`dialogs`, 375, seed `big`): every dialog was 343 px wide (left 16, right 359), except the alert dialogs
"Delete this design?" and "Leave without saving?" (left 27.5, right 347.5). Page scrollWidth was 375 with each one
open. To get the leave dialog, the probe went offline, painted a stroke, waited 2.5 s and clicked "All designs".
After "Stay" the URL stayed on the editor.
- The first combined run (`fullmask` + `dialogs`) measured the same numbers, then threw "Target page, context or
  browser has been closed" after "Stay". A rerun of `dialogs` alone passed with no errors. Cause not found. It
  happened inside the probe's own context; no console error or failed request was logged.

**Row 17** (`fullmask`, 1280, seed `big`, Lock beads tool at fit):
- One zigzag mouse stroke over all 200 rows locked 30 000 of 30 000 cells. That was one undo step.
- One save: 35 827 bytes (mask 5 000 chars), status 200.
- Reload: 30 000 cells locked.
- A stroke along row 0 unlocked 150 cells (29 850 left), because the first cell decides. Its save returned 200.
- A stroke along row 0 again re-locked them (30 000). "All designs" was clicked 634 ms after the stroke.
  - Exactly 1 save request after that stroke: 35 827 bytes, 200. URL `/designs`, no leave dialog.
  - Reopened: 30 000 locked.

**Row 22** (`polish`, signed up with locale pl, `<html lang="pl">`; seed `big`). Method: every visible text node,
`aria-label`, `title` and `placeholder` on the page was matched against each en string that differs from its pl
value (`{{x}}` matches any text). The en and pl files were imported in the page.
- Screens and dialogs scanned at 1280 and 375:
  - the editor and the "More actions" menu;
  - Settings, Resize grid, Keyboard shortcuts (`?` at 1280, the menu at 375) and Delete;
  - "More tools" (375) and the rail tooltips (1280);
  - the Palette panel or sheet, "Add bead", "Custom colour" and the symbol picker;
  - Materials, the selection bar and the Repeat popover;
  - the offline status, the leave dialog and `/designs`.
- English found: only "End" in the shortcuts dialog. It is the printed name of the End key, a literal in
  `shortcuts-dialog.tsx` next to "Page Up", "Page Down" and "Home". It matched the unrelated `designs.editor.resize.end`
  ("End" / "Koniec"). Polish keyboards print the same key names, so this is not a missing translation.
- Symbol picker: "B – ma go już kolor C1" (both widths).
- "Blokada koralików" in "More tools" at 375 (mouse context): item 216 px wide, menu 224 px (left 143, right
  367), text not clipped (scrollWidth = clientWidth), page scrollWidth 375. With touch the item is 216 × 44 (N6).
- Hint shown at 1280 for the one-colour case, in Polish: not scanned (seed `big` has 12 colours). The en hint is
  covered under "Extra checks"; the pl string "Najpierw dodaj drugi kolor" is in the locale file.

### 2026-12-03 rerun of rows 20 and 21 (B18, B19) after the redraw fix

Build: **preview :5282**, built once at 20:42 (`pnpm --dir studio build`, then `pnpm exec vite preview --port 5282
--strictPort` in `studio/`; title "Sign in · Cimelia Studio" checked with curl before the run and by the probe on every
page open). Tree: `f89d422` plus the uncommitted working tree of 20:42, which includes the run-length redraw
(`app/components/designer/block-runs.ts`), the chunked redraw after a pinch and the full redraw above 2 000 changed
cells. `tool-bar.tsx` was being edited (menu text) in parallel; these numbers are from the 20:42 build only.
Browser: Playwright headless Chromium (`HeadlessChrome/158.0.0.0`), 4× CPU through CDP. Settings as in the plan:
B18 at 1280 × 800 and 375 × 812 on the empty 150 × 200 design (whole grid visible, cell 1.43 × 2.1 px); B19 at
375 × 812 and 768 × 1024 in a touch context (dpr 3), fit to 64 px/mm and back.

How it ran: `e2e/designer-probes/r2b-tools-perf.js`, parts `oneshot` and `pinch`, through the git-ignored runner
`e2e/evidence/2026-12-03-rerun2021/runner.js`. It signs a new throwaway user up in a context tagged `tester-r2021`
(preview sign-up workaround: the request goes only to localhost:5282 with `Origin: https://inventory.cimelia.pl`),
seeds `big`, `bigMask` and `bigEmpty` with `e2e/designer-2a-seed.mjs` in that page, then measures. The default page's
cookies were not used. Two full runs, each with its own user; the log shows the worst of the two.
- The brief named `r10-perf-prod.js` (OVERLAYS) for B19. That probe has no pinch part (it measures A29, row 18), so
  B19 ran from the `pinch` part of `r2b-tools-perf.js`, as in step 2b.7. Row 18 was not rerun.
- Probe change (test code only): the pinch part now also returns `traceLongestTask` and `traceTasksOver50`, the
  longest top-level `RunTask` on `CrRendererMain` in the pinch window. The longtask observer only reports tasks over
  50 ms, and run 1 had a frame of exactly 50.0 ms at 768, so the trace number shows what that frame was made of.
- Console errors: none. Page errors: none. Failed requests: none. Page zoom stayed 1 during the pinch.

Results:
- **B18 (row 20): pass** at both widths. Every one-shot tool and every undo is at most 59.4 ms (resize +100 rows at
  1280, run 2), with no long task in any step. Fill and gradient now do one `bulk` full redraw instead of painting
  30 000 cells one by one; resize does one `props` redraw.
- One artefact: run 1's "undo −100 rows" at 1280 read 0.2 ms. The keydown and the measured frame happened with no
  frame in between, so this was not a real paint time. Run 2 measured 17.9 ms, and that is the number in N3.
- **B19 (row 21): pass** at 375 and 768. Frame p95 is 4.1–6.0 ms, with 3 frames over 16 ms in each run (the
  redraw at the end of the gesture). No task was over 50 ms; the longest in the trace was 32.0–32.5 ms. The single
  zoom redraw at the end takes 44–58 ms in total, split into tasks of up to about 32 ms. At 768 that puts up to
  50 ms of work into one rAF interval (frame max 49.9–50.0 ms): one dropped frame at the end of the gesture, within
  B19 because no single task passes 50 ms.
- Versus step 2b.7: fill 131.8 → 34.2 ms (1280), pinch longest task 98–101 → 32 ms.

Evidence (`e2e/evidence/2026-12-03-rerun2021/`, run 2 overwrote run 1): `2b7-fill-1280.png`, `2b7-fill-375.png`,
`2b7-gradient-*.png`, `2b7-paste-*.png`, `2b7-repeat-*.png`, `2b7-resize-*.png`, `2b7-pinch-end-375.png`,
`2b7-pinch-end-768.png`. None viewed (numbers only).

## Failed rows and regression tests

| Row | Viewport | What failed | Regression test or remount row |
|---|---|---|---|
| 20 (B18) | 1280, 375 | One-shot tools over 100 ms at 4× CPU: fill, gradient, resize +100 rows, and undo of fill, gradient and −100 rows (N3) | Speed gate, not a unit test: re-run `e2e/designer-probes/r2b-tools-perf.js` (part `oneshot`) after fix 1. **Resolved 2026-12-03:** rerun passes (worst 59.4 ms), see row 20 and N3 |
| 21 (B19) | 375, 768 | Pinch: frame p95 16.6–16.7 ms; longest task 98–101 ms (N4) | Re-run `r2b-tools-perf.js` (part `pinch`) after fix 1. **Resolved 2026-12-03:** rerun passes (frame p95 ≤ 6.0 ms, longest task 32.5 ms), see row 21 and N4 |
| Extra check (brief): one-colour hint | 375 (below lg); 1280 rail | Was: with one colour, "Gradient" in "More tools" and the "Second colour" sub-menu were disabled with no reason shown at 375. **Rerun 2026-12-03 (preview :5282, build of 20:45 with the new `tool-bar.tsx`): pass.** 375 en: the muted hint "Add a second colour first" sits under "Gradient" and under "Second colour" (text `oklch(0.556 0 0)` vs item `oklch(0.145 0 0)`), inside the menu, visible; each disabled item's `aria-describedby` names its own hint id. After `/designs` (sidebar "All designs") and Back: both hints and both `aria-describedby` links still there (new ids, so the menu remounted). 375 pl (`<html lang="pl">`): "Najpierw dodaj drugi kolor" under "Przejście kolorów" and "Drugi kolor". 1280: rail Gradient disabled, tooltip "Add a second colour first" (unchanged). Menu right edge 367, page scrollWidth 375. 0 console errors, 0 failed requests. Note for the implementer (minor, visual): `DropdownMenuSubTrigger` in `app/components/ui/dropdown-menu.tsx` (className at line 227) lacks `data-disabled:pointer-events-none data-disabled:opacity-50`, which the items at lines 75, 97 and 141 have, so the disabled "Second colour" trigger is not dimmed (see `hint-pl-375.png`) | Remount row: `e2e/designer-probes/x-one-colour-hint.js` (runner `e2e/evidence/2026-12-03-hint/runner.js`); evidence `2026-12-03-hint/hint-en-375.png`, `hint-en-375-remount.png`, `hint-pl-375.png` (viewed), `hint-rail-1280.png` |
| Row 1 note (§3.15.2) | both | Short gradients: the share of colour B per row is not monotonic (20-wide rows: 0, 0, 5, 0, 10, 10, 15, 10, 20, 15, 20 of 20), so "the share rises row by row" does not hold for gradients under about 16 rows. B2 holds (first row all A, last all B, deterministic). Minor, plan wording vs dither | Unit test to add if the plan keeps that sentence: for a gradient over n rows, the count of B per row is non-decreasing |


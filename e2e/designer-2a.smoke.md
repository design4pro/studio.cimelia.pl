# Designer 2a smoke check (tester runs it in step 2a.15; the verifier only samples it)

Plan: `docs/plans/bead-designer-phase-2-designer.md` rev 2, §6 "Smoke checklist `e2e/designer-2a.smoke.md`",
acceptance A10–A38. Run by hand with the Playwright MCP tools against `pnpm --dir studio dev` on
http://localhost:5173, except rows 24 and 25 (see their notes).

## Setup
- Start the dev server if it is not running. Local D1 migrated (`pnpm --dir studio db:migrate:local`).
- Sign up a throwaway user `e2e+<timestamp>@example.test` on localhost only. Add at least three catalog beads
  (two 11/0, one 8/0; archive one 11/0) so the picker rows have data. A second throwaway user is needed for
  nothing here; isolation is covered by `test/design-routes.test.ts`.
- Keep the console and the network panel open for the whole run. Record every request to
  `/designs/<id>/save` (method, status, request size) and every `.data` request.
- Viewports: 1280 × 800 and 375 × 812, light and dark. Rows 21 and 31 also at 768 × 1024.
- Use the real single-fetch URLs when reading the network panel: fetcher posts go to `/designs/<id>.data`,
  `/designs.data`, `/designs/new.data`, `/catalog/<id>.data`; the autosave is a plain `fetch` to
  `/designs/<id>/save`; the picker is a fetcher GET to `/designs/bead-picker` (record the exact URL it uses, with or without `.data`).

**Fail the run on any console error** on the four design pages and `/catalog/:id`, and on any 4xx/5xx request
except the deliberate ones (offline in row 15, the conflict 409 in row 14, the in-use 409 in row 18).

Report: pass or fail per row and per viewport/theme, what the page showed, console errors, failed requests,
and the A29 numbers of row 24. A regression test (or a remount row) for each failure.

## Steps

| # | Do | Expect | Acc. |
|---|---|---|---|
| 1 | New user, open `/designs` | Empty state with "New design"; sidebar Studio group shows Catalog and Designs; Designs active | A17, A26 |
| 2 | New design: loom, Round 11/0, by wrist 16,5 cm (Polish comma), 10 columns | Summary updates as you type; create opens the editor with the planned size | A18 |
| 3 | Try 150 columns and a very large wrist | Problem message; create disabled | A18 |
| 4 | Try to paint with an empty palette | Pencil disabled with "Add a colour first"; Palette tab open | §3.12 |
| 5 | Add two catalog beads and one custom colour | All three in the palette with symbols; the picker hides archived beads unless "Show archived" | A20 |
| 6 | Fast diagonal drag with the pencil | No gaps; stats count changes | A19, A21 |
| 7 | Eraser drag; undo twice; redo once | One stroke per step | A19 |
| 8 | Remove a used colour (confirm) | Its cells empty; others keep their colours; undo brings it back | A20 |
| 9 | Stop painting, wait | "Saved" within about 2 s; reload shows the same grid | A22 |
| 10 | Paint, then click "Catalog" in the sidebar within 1 s | The save finishes first; back on the design, the change is there. Network: exactly one save request; one navigation | A23, A33 |
| 11 | Open the design from `/designs`, paint, then press the browser Back button within 1 s | Same as row 10 | A23, A33 |
| 12 | Paint, then reload within 1 s | The browser asks before leaving; after "Leave", either the change is there or the earlier state is (no broken design) | A22, R8–R9 |
| 13 | **Remount:** open design A, go to `/designs`, open design B, then Back to A | Each shows its own grid; "Saved" status, not "Unsaved"; no save request on open (network panel) | A23 |
| 13a | **Remount (zoom and fit):** in design A zoom in twice, go to `/designs`, open A again | A opens fitted to width again (A34), not at the old zoom; undo is empty; no save request on open | A23, A34 |
| 14 | Open the same design in two tabs; paint in tab 1 and wait for "Saved"; paint in tab 2 | Tab 2 shows the conflict banner (not a dialog) and still lets you paint; "Reload" shows tab 1's grid. Repeat and choose "Keep mine": tab 2's grid is saved (one GET `/designs/<id>/save`, then one POST 200) | A24 |
| 14a | **Remount (conflict):** with the banner showing in tab 2, click "Designs" in the sidebar, then open the design again | The leave flow does not silently drop tab 2's change: either the leave dialog appears, or the banner shows again after the remount. Never two banners, never a stale "Saved" | A24, A33 |
| 14b | **Remount (conflict after client navigation):** open `/designs`, open the design by its card link (client navigation, not a page load); cause a conflict as in row 14. Then click "Reload" in the banner and cause a second conflict | The banner appears both times, and the status reads "Changed elsewhere", never a stuck "Unsaved changes". Run on the dev server (StrictMode) as well as on the preview build | A24 |
| 15 | Turn the network off (DevTools offline), paint, turn it back on | "Offline" status, then "Saved" | §3.8 |
| 15a | **Remount (offline after client navigation):** open the design from its `/designs` card (client navigation), go offline, paint, go back online | "Offline – will save when back online" shows while offline (not "Unsaved changes"), then "Saved". Dev server and preview build | §3.8, A38 |
| 16 | Settings: rename, set collection | Name changes in the top bar and on `/designs`; the grid is not reset (the fetcher action reloads the loader; R15) | §3.7, R15 |
| 17 | Duplicate, then delete the copy | Copy opens with the same grid; delete returns to `/designs` | A17 |
| 18 | On `/catalog/:id` of a bead used in a design: Delete | Dialog lists the design and offers Archive (no delete button); Archive works; the design shows the bead with an "Archived" badge | A10, A12 |
| 18a | **Remount:** after row 18, go to `/catalog`, open the same bead again, Delete | The in-use dialog appears again (count and names from the loader), not the plain delete dialog | A12 |
| 19 | Delete a bead used by no design | Deletes as before | A10 |
| 20 | Paint a large design (150 × 200, fill it by drags) and watch the save request | Status 200, request under 60 KB, not 411/413 | A15 |
| 21 | 375 px and 768 px: all three design pages | No horizontal page scroll; one-finger drag on the canvas paints and does not scroll the page (Chrome touch emulation); the bottom bar's Palette and Materials buttons open a bottom sheet; taps ≥ 44 px | A25 |
| 21a | **Remount (bottom sheet):** at 375 px open the Palette sheet, close it, go to `/designs` and back, open Materials | The sheet opens on the Materials tab with current numbers; no sheet is left open after the navigation | A25 |
| 22 | Dark mode; then switch theme with the editor open | Black and white beads visible; grid lines readable; after the switch the grid repaints in the new theme without a reload | A25, A32 |
| 22a | **Remount (theme):** after row 22, go to `/designs`, switch theme back, open the design | The canvas paints in the current theme on mount (no beads in the old theme's colours) | A32 |
| 23 | Switch to Polish on every page | All text translated; "≈" on estimates; decimals with commas | A26, A27 |
| 24 | **A29 on the real editor (production build).** See "Row 24" below | Every A29 number within budget at both viewports; the numbers go into the smoke report | A29 |
| 25 | **A30 and R17 (headed browser).** See "Row 25" below | Sharp bead edges; each click paints the cell under the pointer; R17 answered | A30, R17 |
| 26 | Keyboard only: Tab to the canvas frame; arrow keys; Chrome accessibility tree | Focus ring visible; arrows scroll; tree shows "Bead grid", the label with columns and rows, and the summary | A31 |
| 27 | Open a 150-column design at 1280 and at 375 px; open a 10-column design; zoom in, then "Fit" | Full width visible on open with no horizontal scroll in the frame; the 10-column design is not larger than 32 px per mm; "Fit" returns to the opening zoom | A34 |
| 28 | Any page at 1280 and 375 px | No vertical line next to the sidebar toggle | A37 |
| 28a | **Remount (header):** at 375 px open and close the sidebar sheet, navigate `/designs` → `/catalog` → `/designs/<id>` | Still no vertical line next to the toggle on each page | A37 |
| 29 | 375 px: watch the save status through saved, saving, unsaved; then go offline | Icon only for the first three (text in the accessibility tree and `title`); text shown for offline | A38 |
| 29a | **Remount (status):** at 375 px, offline, paint (status "Offline" with text), go to `/designs` and back while still offline, then go online | After the remount the status is correct for the real state (text for offline, icon only once saved); never a stale problem text after "Saved" | A38 |
| 29b | **Remount (phone sidebar, pl):** at 375 px, locale pl. Open the sidebar sheet; read the accessibility tree; press browser Back. Open it again, tap "Projekty"; then Back, then Forward | Sheet's hidden title reads "Menu boczne"; after Back the sheet is closed (no `[role=dialog]` in the DOM); a link tap closes it; after Back/Forward it stays closed. During a pending navigation the spinner's label reads "Ładowanie" | A25, A26 |
| | *Note on 29a:* leaving the editor while offline is not possible as written: the leave dialog appears (correct), and "Leave" makes React Router fall back to a document load, which shows the browser's offline page. Do the navigation online and go offline after the remount (that is row 15a at 375 px) | | |
| 30 | Compare a card on `/designs` with the Materials panel of that design; change the clasp in settings, back to `/designs` | Same finished length; the card changes with the clasp | A35 |
| 31 | Open "Add bead"; check the size list; type a search | Sizes are the user's sizes plus "All sizes", starting on the design's size; results update with no page navigation (only `bead-picker` GETs, no editor `.data` reload); grid, zoom and undo stay | A36 |
| 31a | **Remount (picker):** close the picker, go to `/designs`, open a design of another size, open "Add bead" | The size filter starts on this design's size; the old search text and results are gone | A36 |
| 32 | Open a design straight from its URL in a new tab, paint, press Back within 1 s | The browser's leave prompt appears (`beforeunload`; React Router cannot block this one) | A33, R8 |
| A | **Opening zoom (A34):** open a 10-column 11/0 loom design at 1280 × 800 (mouse), at 375 × 812 with touch emulation, and at 768 × 1024 with touch | 1280: about 245 % (bead cap `FIT_BEAD_PX` 28). 375 touch: the frame width is the limit (about 286 %, 10 beads fill the frame). 768 touch: the touch cap `FIT_BEAD_PX_TOUCH` 44 (about 385 %) | A34 |
| B | **In-use dialog (A12):** on `/catalog/:id` of a bead used by 7 designs, Delete; then one used by 2 designs; then an archived bead used by a design. Check in en and pl, and at 375 px | Count of designs and at most 5 names; with more than 5, "and N more" (pl "i N inne", "i N innych" from 5 up); no Delete button; Archive and Cancel are full width at 375 px; the archived bead shows "It is already archived." and only Cancel | A10, A12 |
| C | **Dialog buttons at 375 px:** the confirm-delete dialog (e.g. delete a category) and the item archive dialog | Buttons are full width (stacked) at 375 px, with touch emulation at least 44 px high | 2a.15 brief |
| D | **Design limit:** a user with 500 designs (seed with `e2e/designer-login.js`, `MODES = ['fill500']`; do not click 500 times) submits `/designs/new` with a name, in en and pl | POST `/designs/new.data` answers 409 and the `designs.errors.limit` toast shows in the page language; the form keeps its values; nothing is created | 2a.15 brief |
| E | **Card previews:** `/designs` in light and dark; cards of designs that use black (#111) and white (#fafafa) beads | Every colour the downsampled preview holds is drawn; white beads have a visible outline on the light tile, black beads on the dark tile (`--swatch-edge`); empty cells use `--bead-empty` | 2a.15 brief |
| 33 | (Optional, if the user can run it) A real phone: one-finger paint, bottom sheet, save status | As rows 21 and 29 | R11 |

## Seeding

Since step 2b.0c (2026-12-03) seeding runs inside the browser, so no cookie, token or password reaches a tool call,
its output or a file. Fill the SET ME block of `e2e/designer-login.js` (`BASE`, `TRUSTED_ORIGIN`, `LABEL`, `MODES`,
`LOCALE`) and run it with Playwright MCP `browser_run_code_unsafe` (`filename`). It creates a browser context of
its own (tagged `LABEL`), signs a throwaway user up with that context's `request` (`Origin: TRUSTED_ORIGIN`, the
password is made inside the function and dropped), optionally sets the locale, then runs
`e2e/designer-2a-seed.mjs` in the page (`beads`, `usage`, `big`, `small`, `fill500`). It returns only the user id
and the bead and design ids. Nothing is written to disk; `e2e/.tmp/` is no longer used. Put the SET ME block back
to its placeholders after the run.

The earlier node version (`node e2e/designer-2a-seed.mjs <mode>`, used for the 2a runs logged below) wrote the
session cookies to `e2e/.tmp/` and a `login.js` that was pasted into tool calls; it is gone.

## Row 24: A29 re-measure on the real editor

- Build and serve the **real** app, not the prototype: `pnpm --dir studio build`, then the preview server
  (`vite preview`), signed in as the throwaway user. Production build only: dev-mode React is several times
  slower and its numbers do not count.
- Create a 150 × 200 loom design with 12 colours and fill it by drags (or through the save route), so it
  matches the prototype's probe design.
- Update `e2e/designer-probes/r10-perf-prod.js`: `BASE` = the preview origin, `URL` = `/designs/<id>?probe=1`
  of that design (the prototype's `probe-150x200` id is gone). Run it with `browser_run_code_unsafe` at
  1280 × 800 and 375 × 812, with 4× CPU slowdown.
- Report every number against the budget: (a) pointer-move handler p95 < 16 ms; (b) handler + render per
  frame p95 < 16 ms; (c) 0 full redraws during a stroke and cells painted = cells changed; (d) scroll frame
  work p95 < 16 ms. Put them next to the prototype's 2a.4b numbers. Any miss fails the row.
- Note any save requests during the run: autosave must not add a full redraw or a long frame mid-stroke.

## Row 25: A30 sharp beads and exact hits, and probe R17

- Run in a **headed** Chromium (not headless): browser zoom and screen changes only reach `matchMedia` in a
  real window.
- Pixel ratios 1, 2 and 3 with DevTools device emulation (CDP `Emulation.setDeviceMetricsOverride`).
  A pixel-ratio-only change through CDP **may** fire the `matchMedia` change (it did in this build, see the
  2026-12-03 R17 notes below), but that may depend on timing, so do not rely on it. After each switch, read
  `devicePixelRatio` and the canvas backing size; **only if the canvas did not follow the new ratio, reload
  the page** and then check. A blurry canvas right after the switch without a reload is not a failure of A30
  and says nothing about R17.
- At each ratio, at min zoom, at fit and at max zoom: zoom the canvas region (screenshot zoom) and check bead
  edges are sharp and neighbours neither overlap nor leave uneven gaps; click the four corner cells and one
  middle cell; each click paints the cell under the pointer.
- **R17 (`unverified` until this row):** at ratio 1 with the editor open, set browser zoom to 150 % (Ctrl/Cmd
  `+`, not CDP) **without reloading**. Pass: the beads redraw sharp at the new ratio (read
  `window.devicePixelRatio` and the canvas backing size before and after; the backing size must follow the
  ratio). If they stay blurry until a reload, R17 fails: report it with the numbers; the plan's fallback is
  to also redraw on `resize`.
- Repeat the corner clicks at 150 % zoom.

## Run log

### 2026-12-03 rerun of 14, 14b, 15, 15a, 21, 23, 29a (+ new 29b): NOT RUN, blocked
- Dev server on :5173 (node pid 50574) answers **500** on every page route (`/`, `/login`, `/designs`);
  `/api/auth/ok` answers 200. Vite error: `Failed to load url /app/routes/designs.tsx (resolved id:
  /app/routes/designs.tsx) in virtual:react-router/server-build. Does the file exist?` The file exists on
  disk, so the dev server's module graph is stale. The brief said not to restart it, so no row ran.
- Preview build not run either (the brief's stop rule). Rows stay at their previous result until rerun.
- Vitest: `test/page-title.test.ts` added (10 tests pass); full suite 941 passed, 2 skipped.

### 2026-12-03 rerun on a fresh dev server (:5174) and `vite preview` (:4173): results
Probes: `e2e/designer-probes/r14-conflict.js`, `r15-offline.js`, `r21-phone.js`, `r23-polish.js` (string list from
`en-only-strings.mjs`), `r29b-sidebar.js`, run with Playwright MCP `browser_run_code` (edit `BASE` per server).
Evidence: `e2e/evidence/2026-12-03/` (preview screenshots carry a `preview-` prefix). Dev and preview agree on every row.

| Row | Width | Dev :5174 | Preview :4173 | Evidence |
|---|---|---|---|---|
| 14 | 1280 | PASS | PASS | Tab 1 POST 200, tab 2 POST 409; one banner, no dialog; status "Changed elsewhere" holds 2.5 s; Reload shows tab 1's grid (20 = 20 empty), banner gone, "Saved"; Keep mine = GET 200 + POST 200, tab 1 reload equals tab 2. `r14-keepmine-1280.png` |
| 14b | 1280 | PASS | PASS | Same after opening both tabs from the `/designs` card (client nav); second conflict after Reload shows the banner again. 409 console errors are the deliberate conflict |
| 15 | 1280, 375 | PASS | PASS | "Offline – will save when back online" ~1.5 s after the stroke; online → "Saved" in ~160 ms. `r15-offline-{1280,375}.png` |
| 15a | 1280, 375 | PASS | PASS | Card → /designs → card (remount) → offline paint: "Offline" text holds after 2.5 s (no drift to "Unsaved changes"); online → "Saved", no stale text after 2.5 s; reload grid matches. `r15a-offline-*.png`, `r15a-saved-*.png` |
| 29a | 375 | PASS | PASS | As 15a at 375: offline text visible; "Saved"/"Unsaved changes" icon-only (`textVisible` false) |
| 21 | 375, 768 (touch) | **FAIL** (tap size only) | **FAIL** (same) | Pass: no h-scroll (375/375, 768/768); one-finger drag paints, page and frame scroll stay 0; Palette and Materials open bottom sheets; pencil, eraser, Palette 46×44, Materials 44×44, title button ≥ 44. Under 44: header Toggle sidebar 28×28, Language 80×28, Theme 28×28 (all pages); `/designs` search 317×32, card name links 273×19; `/designs/new` radios 16×16, bead select and wristCm 32 high (768: easeCm, claspMm 32 high, "mm" 39×44); sheet Close 28×28; sidebar links 239×32 at 768. `r21-*-{375,768}.png` |
| 23 | 1280, 375 | PASS (2 findings) | PASS (same) | 12 pages `lang="pl"`, Polish tab titles, no English UI string; summary "30 000 koralików w 12 kolorach, 0 pustych pól"; "≈ 43 cm", "≈ 214,5 mm", "≈ 139,6 g"; spinner "Ładowanie" (preview needed 1500 ms emulated latency to catch it). Findings: per-colour counts ungrouped ("15009 koralików", see below); default categories "Beads", "Tools" are English user data. `r23-settings-pl-*.png`, `r23-editor-pl-*.png`, `preview-r23-materials-pl-375.png` |
| 29b | 375, pl | PASS, near miss **FAIL** | PASS, near miss **FAIL** | Sheet name/title "Menu boczne", description "Nawigacja po aplikacji.", header sr-only; link tap closes; Back and Forward close it; stays closed through Back/Forward; Back after editor remount closes it. Near miss: `/designs?probe=a` → client nav `/designs` → open → Back leaves the sheet OPEN at `/designs?probe=a`. `r29b-sheet-open-375.png`, `r29b-after-back-375.png`, `r29b-nearmiss-query-back-375.png` |

Fixes for the implementer:
- 29b near miss: `app/routes/app-layout.tsx` ~80-85, `CloseMobileSidebarOnNavigate` keys on `pathname`; key it on `useLocation().key` so any history move closes the sheet.
- 23: `app/components/designer/stats-panel.tsx:59` passes raw `count`; pass `number: formatNumber(c.count, lang, 0)` and use `{{number}}` in en/pl `designs.palette.beads_*` (as `counted()` in `design-editor.tsx` ~221). Palette rows show the same raw count.
- 21: the sub-44 px targets listed above (header buttons, sheet Close, form controls, card links, sidebar links).
- Side finding: `grid-canvas.tsx` `onPointerDown` ignores a stroke that starts in the 24 px frame padding, even when dragged onto cells.
- Vitest: `test/page-title.test.ts` 10/10; full suite 941 passed, 2 skipped.

### 2026-12-03 recheck after the fix round, dev :5174 (full reload first; no preview this time)
New throwaway user (seed `signup`/`beads`/`big`). `r21-phone.js` now measures the finger hit area (elementFromPoint
on a 2 px grid; a hit is the control, a child, its `::after` overlay, a `<label>` whose `.control` is it, or its
input group) and confirms with real CDP touch taps near the far corner of the hit box. New probe:
`r21-desktop-margin.js` (1280 mouse sizes + margin strokes).

| Row | Width | Dev :5174 | Evidence |
|---|---|---|---|
| 21 | 375, 768 touch | **PASS** on all three design pages; **FAIL** in the "Add beads from your catalog" dialog | `pointer: coarse` true; no h-scroll; nothing under 44 on `/designs`, `/designs/new`, editor, Palette sheet, Materials sheet (sheet Close included). Corner taps: card hit 324×99 at 375 (link box 273×19), tap at its bottom-right navigates; search group 340×44, tap at the far-left icon corner focuses the input; radio label row 66×64 (radio 16×16), tap at the row's far corner checks it. Drag paints (1 → 2 colours), scroll 0. Dialog close OK (not listed). Still under 44 in the add-beads dialog, both widths: Size select 144×32, "Show archived" checkbox row 68×30. `r21-*-{375,768}.png`, `r21-add-colour-dialog-{375,768}.png` |
| 21 | 1280 mouse | PASS (unchanged) | `pointer: coarse` false; Language 80×28, Theme 28×28, search 32 high, radios 16×16, inputs and bead select 32 high |
| 23 | 1280, 375 | PASS | Materials "15 009 koralików", "14 993 koraliki"; 4-digit "1362 koraliki" ungrouped (correct for pl). Remove-colour confirmation "14 993 koraliki w tym kolorze znikną z siatki" (cancelled). 12 pages `lang="pl"`, Polish titles, no English UI strings (category names "Beads"/"Tools" are user data). Spinner "Ładowanie". `r23-editor-pl-1280.png`, `r23-remove-colour-pl-1280.png`, `r23-materials-pl-375.png` |
| 29b | 375, pl | PASS, near miss PASS | Title "Menu boczne", sr-only header; link tap, Back, Forward, Back/Forward while closed, Back after editor remount: all closed. Near miss `/designs?probe=a` → `/designs` → open → Back: sheet closed at `/designs?probe=a`. `r29b-*-375.png` |
| Extra: margin stroke | 1280 mouse | PASS | Fresh design (1 colour, Undo disabled). Press+release in the left margin: unchanged, Undo disabled. Drag kept inside the top margin: unchanged, Undo disabled. Left margin → across row 3 to column 5, then top margin → down column 7 to row 4: Materials "9 beads" for colour A (5 + 4, exactly the cells crossed), Undo enabled; same after reload. `margin-stroke-1280.png`, `margin-stroke-materials-1280.png` |

Fix for the implementer (row 21, dialog): `app/components/designer/add-color-dialogs.tsx:84` sets
`pointer-coarse:h-11` on `SelectTrigger`, but `ui/select.tsx:46` has `data-[size=default]:h-8`, which is more
specific (class + attribute) and wins, so the trigger stays 32 px on touch. The same pattern is at
`settings-dialog.tsx:63` (not measured). The "Show archived" `Field` row (lines ~98-107) is 30 px high; give the
row or its label a 44 px minimum on coarse pointers. No console errors on any run.

### 2026-12-03 rows 24 and 25 on the production preview (:4173), plus the first-run table
Build: `pnpm --dir studio build`, then `vite preview --port 4173` (production React). The build includes the
change that runs `probe.enable()` in a `useEffect` when `?probe=1` is set (checked in
`build/client/assets/design-BmhDTIFH.js`). **Probe note:** after a full page load, `fullRedraws` and
`fullRedrawReasons` now read one lower than they did before that change (the first mount redraw is no longer
counted). The stroke and scroll numbers below, `strokeFullRedraws` included, are not affected. No row below
uses the whole-run `fullRedraws` count. Browser: Playwright headless Chromium (HeadlessChrome 158), each probe
in its own context. Throwaway local users only. The login helper echoes their session cookies into the tool
output (local test sessions, no real data). *(Note 2026-12-03: this describes the old login helper of this run.
The current `e2e/designer-login.js` keeps the session inside its LABEL-tagged context and returns only ids; it
no longer echoes cookies. The probes now take the session only from that context.)*

`e2e/designer-probes/r10-perf-prod.js` now keeps `BASE` and `DESIGN_ID` in one "SET ME" block at the top
(no hard-coded port), and throws if they are left unset. New probes: `r25-sharp-hits.js` (ratios 1, 2 and 3,
crops and corner hits) and `r25-r17-emulated.js` (blur control and 150 % emulation, CDP captures only).

#### Row 24 (A29, R10b): PASS
Seeded 150 × 200 loom design with 12 colours (`designer-2a-seed.mjs big`), 4× CPU slowdown
(`Emulation.setCPUThrottlingRate`), 28 strokes (rows and diagonals at fit and at max zoom) plus wheel, rAF and
zoom scroll runs at each viewport. Budget for every number: p95 < 16 ms.

| Measure | 1280 × 800 p95 (max) | 375 × 812 p95 (max) | Budget | First real-editor run (the coordinator's "prototype" figures) | 2a.4b prototype, 1280 / 375 p95 (max) | Result |
|---|---|---|---|---|---|---|
| (a) pointer-move handler | 1.4–1.9 ms (6.7) | 0.8–1.4 ms (4.3) | < 16 | ≤ 2.3 | 1.6 (2.5) / 1.5 (1.8) | PASS |
| (b) handler + render per frame | 6.7–8.4 ms (15.4) | 0.9–6.4 ms (12.0) | < 16 | ≤ 9.1 | 7.8 (9.0) / 7.5 (8.0) | PASS |
| (c) full redraws in a stroke; painted = changed | 0 in all 28; painted = changed in all 28 | same | 0; equal | 0 | 0 | PASS |
| (d) scroll frame work | ≤ 8.7 ms (8.7): fit wheel 8.7, rAF 40 steps 7.1, zoomed runs ≤ 3.1 | ≤ 6.2 ms (6.2); ratio 3 at max zoom ≤ 1.7 (3.9) | < 16 | ≤ 15.1 | 9.6 / 5.2; ratio 3 at max zoom ≤ 1.3 (3.1) | PASS |

No single frame went over 16 ms. Scroll redraws were only `scroll-strip`. The "handler ≤ 2.3, frame ≤ 9.1,
scroll ≤ 15.1" figures quoted in the brief come from the first real-editor run, not from the canvas
prototype. The real 2a.4b prototype figures are in the second-to-last column. Both are shown for comparison.
Caveats: at 375 the row strokes changed only 3–6 cells, while the diagonals changed 168–321. Save requests during
the run were not logged, so the "autosave adds no long frame mid-stroke" part is covered only indirectly (no
frame over 16 ms in any stroke). Console: clean apart from the probe's own `getImageData` performance warnings.

#### Row 25 (A30, R17): A30 PASS; R17 PASS under emulation only, real browser zoom not run
Fresh 10 × 20 checkerboard design (palette R, B, Y), its own context per configuration, the page loaded at that
ratio. At min zoom ("Zoom out" × 30), fit and max zoom ("Zoom in" × 30): backing size, a crop of row 1 (bead
and gap run widths), and corner clicks 1 CSS px inside the top-left and bottom-right of cells (0,0), (0,9),
(19,0), (19,9) and (10,5). Each click is checked on the canvas pixels: only that cell turns yellow. Then Undo.
Near miss: a click at (x0 − 1, y0 − 1) of cell (10,5) must paint (9,4), not (10,5).

| Config | Backing (= CSS × ratio) | Fit: bead / gap px | Max: bead / gap px | Min | Hits (11 clicks per zoom × 3 zooms) | Crops |
|---|---|---|---|---|---|---|
| 1280, ratio 1 | 616 × 688, ok | 24 / 4, even | 79–80 / 12, even | cells 1.43 CSS px, gaps not measurable | all exact; near miss → (9,4) | `r25-1280-dpr1-{min,fit,max}.png` |
| 1280, ratio 2 | 1232 × 1376, ok | 50 / 6, even | 161 / 22, even | as above | all exact; near miss ok | `r25-1280-dpr2-*.png` |
| 1280, ratio 3 | 1848 × 2064, ok | 74 / 10, even | 240–241 / 34, even | soft 0.043, 13 colours (anti-aliasing at a fractional scale) | all exact; near miss ok | `r25-1280-dpr3-*.png` |
| 375, ratio 3 | 1125 × 1953, ok | even | even | as above | all exact; near miss ok | `r25-375-dpr3-*.png` |
| 150 % zoom, emulated (see below) | 896 × 558 = 597 × 372 × 1.5, ok | soft 0.138, 58 colours on the line (fractional ratio) | – | – | (0,0), (0,9), (5,5), (1,0), top-left and bottom-right: all exact | measured, not saved |

**R17 method (nearest emulation, headless):** headless Chromium has no browser window, so Ctrl/Cmd `+` cannot
be sent (Playwright cannot reach browser-UI shortcuts). Instead, with the editor open at 1280 × 800 and ratio 1,
and with no reload, CDP `Emulation.setDeviceMetricsOverride` was set to 853 × 533 CSS px at ratio 1.5. That is
what 150 % zoom does to the layout viewport and `devicePixelRatio`. The canvas followed without a reload:
`devicePixelRatio` 1 → 1.5, picked up through the `resize` fallback (`dprChanges: [{from:1,to:1.5,via:"resize"}]`),
and the backing went from 616 × 688 to 896 × 558 for a CSS size of 597 × 372. Corner hits were exact, and the ratio
was still 1.5 at the end of the run.
**Blur control:** a ratio-only switch from 1 to 2 at the same CSS size (no reload) was caught at once through
`matchMedia` (`via:"matchMedia"`, backing 1232 × 1376). So the stale-canvas case the row's setup warns about
did not happen in this build, and a known-blurry reference could not be produced. The softness metric fell from
0.107 at ratio 1 to 0.054 at ratio 2 (sharper, as expected), but it is not validated against a blurred
image. This contradicted the setup note above as first written ("CDP pixel-ratio emulation fires no `matchMedia`
change"), at least in HeadlessChrome 158; the note now says it *may* fire. In the row 24 run, a ratio-only switch at 375 logged no `dprChanges` before the
scrolls, so the behaviour may depend on timing.
**Discarded evidence:** an earlier control and 150 % shot taken with Playwright `page.screenshot()` were invalid,
because that call resets the CDP device-metrics override (the "ratio 2" image was 616 px wide). Both files were
deleted. The figures above come from CDP `Page.captureScreenshot` only.

| Not run – needs real device | Why |
|---|---|
| Real browser zoom 150 % (Ctrl/Cmd `+`) in a headed Chromium | The browser zoom shortcut lives in the browser UI. Headless has no window, and Playwright key events go to the page, not to the zoom control. Only a person (or a headed browser driven at OS level) can prove that real zoom fires `resize` or `matchMedia` like the emulation did |
| Moving the window to a screen with another pixel ratio | Needs two physical displays and a real window |
| Real phone (ratio 3, touch, pinch) | Emulation does not cover the phone's own compositor or touch hit-testing. This is row 33 |

#### First full run (2a.15 smoke run, 2026-12-03, dev :5192 + preview :5193)
Taken from the first full run's records. Screenshots are in `.playwright-mcp/designer-p2a-smoke/` at the
repo root. Every row asked for has a record, so no rerun was needed.

| Row | Result | Notes |
|---|---|---|
| 1 | PASS | Empty state, Studio group with Catalog and Designs, Designs active |
| 2 | PASS | Summary updates live; "16,5" accepted; editor opens at the planned size |
| 3 | PASS | Problem message, create disabled |
| 4 | PASS | Pencil disabled with the hint; Palette tab open |
| 5 | PASS | Three colours with symbols; archived beads only with "Show archived" |
| 6 | PASS | Fast diagonal, no gaps |
| 7 | PASS | One stroke per undo/redo step |
| 8 | PASS | Cells emptied, undo restores |
| 9 | PASS | "Saved" within ~2 s; same grid after reload |
| 10 | PASS | Save finishes before the navigation; one save request |
| 11 | PASS | As row 10 with browser Back |
| 12 | PASS | Leave prompt; design intact after "Leave" |
| 13 | PASS | Each design shows its own grid; "Saved"; no save on open |
| 13a | PASS | Reopens fitted; undo empty |
| 16 | PASS | Rename and collection; grid not reset |
| 17 | PASS | Duplicate opens with the same grid; delete returns to `/designs` |
| 18 | PASS | In-use dialog with Archive only; Archive works |
| 18a | PASS | In-use dialog again after remount |
| 19 | PASS | Unused bead deletes |
| 20 | PASS | 150 × 200 save: 200, 30 829 B (< 60 KB) |
| 22 | PASS | Dark beads and grid lines visible; repaint on theme switch |
| 22a | PASS | Paints in the current theme on mount |
| 26 | PASS | Focus ring, arrows scroll, "Bead grid" label in the tree |
| 27 | PASS | 150 columns fit at open; zoom 33 → 50 → 33 % (1280) and 19 → 38 → 19 % (375); 10 columns 245 → 400 → 245 % |
| 28 | PASS | No vertical line by the sidebar toggle, 1280 and 375 |
| 28a | PASS | Still none after sheet open/close and navigation |
| 30 | PASS | Card and Materials ≈ 18 cm; ≈ 21 cm on both after the clasp change |
| 31 | PASS | User sizes + "All sizes", starts on the design's size; live search |
| 31a | PASS | Filter starts on the new design's size |
| 32 | PASS | `beforeunload` prompt (Back at 12 ms) |
| A | PASS | Opening zoom 245 % (1280), 286 % (375 touch), 385 % (768 touch) |
| B | PASS | 7 designs: 5 names + "and 2 more" / "i 2 inne"; 2-design and archived cases ok, en and pl |
| C | PASS (mouse) | Buttons full width and stacked at 375; measured with a mouse pointer at 32 px high. The 44 px touch size was not checked here (see row 21 for touch) |
| D | PASS | 501st design: 409 and the limit toast in en and pl |
| E | PASS | Black and white bead colours drawn visibly on cards in light and dark |

### 2026-12-03 step 2b.0a (plan rev 4): rows 14a, 21a, 29 (F6) and set-up probes S1–S3
Dev server :5181 (`pnpm --dir studio dev --port 5181 --strictPort`), current working tree (2b.1/2b.2 in progress
in parallel; no editor code changed by them yet). Own Playwright context (`isolatedContext: tester`, storage state
`e2e/.tmp/tester.json`), HeadlessChrome, English locale. Throwaway user `e2e+tester-<ts>@example.test`, signed up
with in-context `page.request` and `Origin: TRUSTED_ORIGIN` (see S3). Probe: `e2e/designer-probes/f6-rows-14a-21a-29.js`.
Evidence: `e2e/evidence/2026-12-03/f6-*.png`. Dev build only; no preview run (2b.0a asks for the current build on
:5181; the preview build waits for 2b.7, one builder at a time).

| Row | Width | Build | Result | What the page showed | Evidence |
|---|---|---|---|---|---|
| 14a | 1280 | dev | **PASS** | Tab 1 POST 200 ("Saved"), tab 2 POST 409 → "Changed elsewhere", 1 banner. Sidebar "Designs" in tab 2: the leave dialog appears, URL unchanged. "Stay": still on the editor, 1 banner, status "Changed elsewhere", tab 2's grid kept (10 empty). "Designs" again → "Leave" → `/designs` → card: 0 banners, status "Saved", grid = tab 1's (10 empty both). Never two banners, never a stale "Saved" before the user chose Leave | `f6-14a-leave-dialog-1280.png`, `f6-14a-after-1280.png` |
| 14a | 375 | dev | **PASS** | Same sequence; "Designs" reached through the phone sidebar sheet. Leave dialog shown; after Stay 1 banner and "Changed elsewhere" (text visible); after Leave and reopen 0 banners, "Saved" (icon only) | `f6-14a-leave-dialog-375.png`, `f6-14a-after-375.png` |
| 21a | 375 | dev | **PASS** | Palette button → sheet on the Palette tab; Escape → no `[role=dialog]`; sidebar "Designs" → list with 0 dialogs; card → editor with 0 dialogs; Materials button → sheet opens on the Materials tab with current numbers (10 × 20, ≈ 5.2 cm, beadwork ≈ 4.2 cm, width ≈ 14.3 mm) | `f6-21a-materials-375.png` |
| 21a | 1280 | dev | n/a | The bottom bar and its sheets exist only at phone width | – |
| 29 | 375 | dev | **PASS** | Status changes recorded by a MutationObserver (save POST delayed 1.5 s by `page.route` so "Saving…" lasts): Saved (icon) → Unsaved changes (icon) → Saving… (icon) → Saved (icon) → offline stroke: Unsaved changes (icon) → "Offline – will save when back online" (**text visible**) → back online: Saving… (icon) → Saved (icon), 109 ms. The `role=status` element keeps the text in `title` and in its (sr-only) text node for every state | `f6-29-unsaved-375.png`, `f6-29-offline-375.png` |
| 29 | 1280 | dev | PASS (reference) | Same sequence; text visible for every state, as designed (`sm:not-sr-only`) | `f6-29-unsaved-1280.png`, `f6-29-offline-1280.png` |

Console errors: only the deliberate 409 of the conflict (`Failed to load resource … 409`). Failed requests: none
other than that 409 (the offline save did not fire a request while offline). Rows 14a, 21a and 29 now become 2b
regression row 14 (plan §6).

**Set-up probes (plan §7 S1–S3)**

| # | Result | Evidence |
|---|---|---|
| S1 dev | **PASS** | With :5181 already served, a second `pnpm --dir studio dev --port 5181 --strictPort` exits 1: `Error: Port 5181 is already in use`. Near miss: the same command without `--strictPort` printed `Port 5181 is in use, trying another one...` and served on :5182 (stopped at once). A third case happened by accident: :5182 was taken by another project's dev server between my port check and my start, and `--strictPort` again refused (`Port 5182 is already in use`) instead of moving |
| S1 preview | **PASS** | `pnpm --dir studio exec vite preview --port 5181 --strictPort` with :5181 taken: exit 1, `error when starting preview server: Error: Port 5181 is already in use` (no build was run; it used the existing `build/`) |
| S2 | **PASS** (warm cache only) | Two Cimelia dev servers from `studio/` at once (:5181 and a temporary :5197, see the port note below). The same editor page loaded 3 times on each, alternating: 200, `[data-grid-drawing]` present after 1.5 s each time (1.6–1.9 s per load), no console errors, no page errors, no "optimized dependencies changed" / reload lines in either server log; `node_modules/.vite/deps/_metadata.json` mtime unchanged (13:56:44). Not covered: a dependency re-optimisation while both run (for example after a new package or a new import of an un-prebundled dep) |
| S3 UI form | **FAIL** (as the plan feared) | Sign-up through the app's own `/signup` form on :5181: POST 400, page shows the generic error; dev log `ERROR [Better Auth]: Invalid origin: http://localhost:5181`. `POST /api/auth/update-user` from :5181: `Origin: http://localhost:5181` → 403, `Origin: http://localhost:5199` → 403 (near miss), `Origin: http://localhost:5173` → 401 (origin accepted, no session yet) |
| S3 fallback | **PASS** | In-context `page.request.post('/api/auth/sign-up/email')` and `/sign-in/email` with `Origin: TRUSTED_ORIGIN` (`http://localhost:5173`): 200 / 200; `get-session` returns the user; `/designs` renders signed in. Also through the seed: `BASE=:5181 TRUSTED_ORIGIN=:5173` sign-up 200; `TRUSTED_ORIGIN=:5181` sign-up 403 (near miss) |

**Port note (changes the plan's port table):** :5180 (designer) and :5182 (tester preview) were both taken by
another project's dev servers (`money-tracker.online` agent worktrees) during this run. With `--strictPort` our
servers fail instead of colliding (S1), but the browser will happily load the other app on that port, and since
cookies are shared across localhost ports, a session cookie of the same name (`better-auth.session_token`) can be
overwritten by the other app. Check the page title or `/api/auth/get-session` before trusting a port.

**S3 consequence:** on any port other than :5173, every UI flow that calls Better Auth from the browser fails
with 403 (sign-up and sign-in forms, sign-out, the language switch's `update-user`). Smoke rows that use those flows
must sign in with the in-context fallback, and the language switch needs the in-context `update-user` with
`TRUSTED_ORIGIN` (as `r21-*`, `r23-polish.js` and the seed now do).

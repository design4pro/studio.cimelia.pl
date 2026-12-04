# Bead designer, Phase 2: runtime claims and probes

Part of the Phase 2 plan. Start at the index, `bead-designer-phase-2-designer.md`: status, changelog, goal and the table of parts. Section numbers are those of the whole plan, so citations such as §3.15, B13 or R22 still resolve: the index table says which file holds each section. Claims are cited by id (R1–R27, S1–S3) from the 2b part and the 2a archive.

## 7. Risks and assumptions (runtime claims)

Security, migrations and performance (the rest of §7) are in the 2b part.

**Runtime behaviour the design relies on.** Each one is probed or `unverified`. The chief gets every `unverified` item probed before the code that depends on it is written.

| # | Claim | Status and probe |
|---|---|---|
| R1 | D1 supports `json_each` and `json_extract`, both on a bound JSON parameter and on a column inside a correlated subquery, in `UPDATE` and `DELETE` | **Probed, passes.** `d1-probes.test.ts`: "R1: json_each over a bound JSON parameter, with json_extract on $.kind and $.beadId, filters rows", "R1: the same statement written with Drizzle … binds and filters", "R1: json_each over a column (design.palette) in a correlated NOT EXISTS works in a DELETE", plus near-miss and isolation tests |
| R2 | D1 runs one statement at a time, so a conditional `UPDATE ... WHERE revision = ?` lets only one of two concurrent saves win, and a conditional `DELETE` cannot interleave with it | **Probed locally, passes.** "R2: two conditional UPDATEs with the same `revision = ?` run through Promise.allSettled: one changes a row, the other changes none"; "R2: a save that adds a bead and a delete of that bead at once: never both succeed". Local D1 may not show production timing, so A9 and A11 can be re-checked after deploy if the user wants |
| R3 | `UPDATE ... RETURNING` with no matched row returns `[]`, not an error; Drizzle's `.returning().get()` returns `undefined` | **Probed, passes.** "R3: an UPDATE ... RETURNING with 0 matched rows returns an empty array (no error)"; "R3: the Drizzle form (.returning()) gives [] and (.returning().get()) gives undefined" |
| R4 | D1 stores and returns a 30 KB text value unchanged. Limits from the docs (developers.cloudflare.com/d1/platform/limits, fetched 2026-12-03): "Maximum string, BLOB, or table row size: 2,000,000 bytes (2 MB)"; "Maximum SQL statement length: 100,000 bytes (100 KB)"; "Maximum bound parameters per query: 100" | **Probed locally, passes:** round trip; a ~45 KB bound text in the §3.9 `UPDATE` runs; statement text over 100 KB is refused but bound values do not count toward it ("R4: bound values do not count toward the statement length locally …"); 100 bound parameters run, 101 are refused. **Production: `unverified`**, A28 (a) and (b) after deploy |
| R5 | A browser `fetch` with a string body sends `Content-Length`, so the Worker's 411 check (`checkBodySize`) passes, also over HTTP/2 in production | Local: probe in smoke row 20 (network panel). Production: `unverified`, A28 (after deploy). The existing fetcher form posts already pass the same check in production, which suggests it holds |
| R6 | A resource route nested in `app-layout` runs the root session middleware, so `requireUser` works there | Shown by Phase 1: `/catalog/link-candidates` works in the browser (Phase 1 smoke) and in `catalog-routes.test.ts`. Not re-probed |
| R7 | React Router 8 `useBlocker` holds in-app navigations, **including** browser Back/Forward, until `proceed()` or `reset()`; and calling `proceed()` after an `await` still works | **Probed, passes, with one bug in our code:** `proceed()` ran twice about 40 ms apart, because the blocker effect ran again when `flush` changed identity (`e2e/designer-probes/r7-blocker.js`, `r7-back.js`). Fixed by design: stable `flush`, `leave-guard.ts`, `save-queue.ts` (§3.8). Re-checked on the real editor: smoke rows 10, 11 (A33). A Back that leaves the app is not blockable; only R8 covers it |
| R8 | `beforeunload` with `preventDefault()` shows the browser's leave prompt on reload and tab close (Chrome, Safari, Firefox) | `unverified`. Probe: smoke row 12 in Chrome and Safari |
| R9 | `fetch(..., { keepalive: true })` sent on `pagehide` reaches the server when the tab closes, for bodies up to 60 KB (the browser keepalive quota is 64 KiB in total for all such requests in flight) | `unverified`. Probe: smoke row 12 plus a manual close-tab test. The design does not depend on it: R8 is the safety net |
| R10 | SVG with one `<path>` per colour handles a 150 × 200 grid: a pencil drag stays under 16 ms per `pointermove` (p95) with 4× CPU slowdown | **Refuted** (`e2e/designer-probes/r10-perf-prod.js`, production build): handler p95 50–61 ms and handler + render p95 90–104 ms at 4× CPU; frame p95 23–26 ms with no slowdown. Replaced by R10b |
| R10b | The canvas renderer (§3.13) meets A29 | **Verified for 2a** (smoke row 24, `e2e/designer-2a.smoke.md` run log): production build, 4× CPU slowdown, 1280 × 800 and 375 × 812. Pointer-move handler p95 ≤ 1.9 ms, handler + render per frame p95 ≤ 8.4 ms, scroll frame work p95 ≤ 8.7 ms, all under the 16 ms budget; 0 full redraws in all 28 strokes, cells painted = cells changed. Still to probe for 2b: step 2b.7 with the 2b overlays drawn (B12, table N1) |
| R11 | Pointer events with `setPointerCapture` and `touch-action: none` let a one-finger drag paint without scrolling the page in iOS Safari and Chrome Android; `getCoalescedEvents` may be missing (feature-detect) | **Probed in Chrome touch emulation, passes** (`e2e/designer-probes/r11-touch.js`). On a real iOS or Android phone: `unverified`; optional smoke rows (2a row 33, 2b row 23) |
| R12 | Two-pointer pinch with pointer events zooms only the canvas; the page itself does not zoom; iOS Safari may also need `preventDefault` on `gesturestart`/`gesturechange` | **Rev 5: passes in Chromium, except case 12g, which the designer is fixing now** (re-run 12g before 2b.3 builds on it). **R12h (one zoom update per animation frame) stays `unverified`:** Chromium already sends one touch move per frame, so the probe cannot show the limit working. Real devices: `not run – needs real device`. Probe as planned: tester, step 2b.0c, `e2e/designer-probes/r12-pinch.js` with two CDP touch points (`Input.dispatchTouchEvent`) in touch emulation: the canvas zoom changes, `visualViewport.scale` stays 1, a stroke under way is cancelled. **Real-device half (iOS Safari, Chrome Android):** only a real device shows it; the user runs 2b row 23 (§8 Q1). Without it, B9 is marked "emulation only" |
| R13 | Better Auth's session cookie is `SameSite=Lax` (or stricter) in this app | **Probed, passes.** "R13: sign-up and sign-in with the app's auth (BETTER_AUTH_URL http://localhost:5173) set session_token with SameSite=Lax"; "R13: with the production-shaped https base URL, session_token is __Secure-, Secure, HttpOnly, SameSite=Lax" |
| R14 | `db:generate` writes exactly the SQL listed in §3.1 | `unverified` until the implementer reads it (A1). Phase 1's generator output differed from its plan |
| R15 | A fetcher action on the editor page (rename) reloads the editor's loader, and the editor must ignore the new `loaderData` for its grid. A fetcher **GET** (`fetcher.load`, the bead picker) does not reload the page's loaders | Known React Router default (actions revalidate loaders; loads do not). The design makes both harmless (§3.7). Probe: smoke rows 16 and 31 |
| R16 | Browsers limit the size of one canvas (width, height and total area), and iOS Safari's limit is the lowest | Not relied on: the design keeps each canvas the size of the visible frame (§3.13), far below any limit. The exact limits are `unverified` and not needed |
| R17 | `matchMedia("(resolution: <dpr>dppx)")` fires a `change` event when the device pixel ratio changes (another screen, browser zoom) | **Verified under emulation** (smoke row 25, `r25-r17-emulated.js`, HeadlessChrome 158). A ratio-only switch 1 → 2 was caught by `matchMedia`; an emulated 150 % zoom (ratio 1 → 1.5) was caught by the `resize` fallback. Both times the canvas backing followed with no reload and hits stayed exact. **Needs a real device:** real browser zoom (Ctrl/Cmd `+`) in a headed browser, moving the window to a second display with another ratio, and a real phone (row 33) |
| R18 | A `<canvas>` with `position: sticky` inside a scroll container stays in place while the container scrolls, in Chrome, Safari and Firefox | `unverified`. Probe: step 2a.4a by the designer in Chrome and Safari (scroll a 150 × 200 design; the drawing must not drift), and smoke row 24's scroll run. Fallback: an absolutely positioned canvas moved by the scroll offset in the same frame |
| R19 | `blocker.location.key` stays the same while one navigation stays blocked | Not relied on: the guard's key is our own counter plus the path (§3.8). Smoke rows 10 and 11 check the result (one save, one navigation) |

**New in rev 4 (2b).** Who probes, where, and in which step. Each is probed before the code that relies on it is kept.

| # | Claim | Status and probe |
|---|---|---|
| R20 | On D1, `INSERT … SELECT … RETURNING` with a `NOT EXISTS (… json_each(src.palette) …)` guard copies the row when every bead exists and copies nothing (returns `[]`) when one is missing. Drizzle `db.insert(design).select(...)` builds that statement | `unverified`. **Tester, workerd**, step 2b.0b, `test/d1-probes.test.ts` (§6 2b). If the Drizzle form fails, the implementer uses `sql` with the same test. Production behaviour is the same SQLite engine; no extra after-deploy check |
| R21 | SQLite `=` on a TEXT column is case-sensitive by default, so `collection = 'Lato'` does not match `'lato'`; `selectDistinct` keeps both | `unverified` here (it is SQLite's documented default, BINARY collation, but D1 is not re-checked). **Tester, workerd**, step 2b.0b |
| R22 | Keyboard `e.key` values: ⇧⌘Z gives `"z"` or `"Z"` (so match lower-cased); `+` comes as `"="` without Shift on a US layout; a Polish QWERTZ layout sends `"z"` from the key labelled Z; AltGr on Windows sends `ctrlKey` and `altKey` together; `?` is `"?"` | **Rev 5: passes in Chromium.** A real IME and real keyboards: `not run – needs real device`. **Chromium half:** tester, step 2b.0c, `e2e/designer-probes/r22-keys.js` (CDP `Input.dispatchKeyEvent` with the codes above; this only shows what our handler does with a given event, not what a real keyboard sends). **Real keyboards:** Mac Safari, Chrome and Firefox, and a Polish layout, by the user (2b row 24, §8 Q1). Windows Polish layout: optional |
| R23 | Screen readers pass arrow keys and Space to an element with `role="application"`, and read an `aria-live="polite"` region after each move | **Rev 5: passes in Chromium** (accessibility tree). VoiceOver: `not run – needs real device`, so the frame stays `role="region"` until it runs. **Chromium half:** tester, step 2b.0c, `e2e/designer-probes/r23-cursor-a11y.js` (the accessibility tree shows the role, the label and the live text). **VoiceOver on Mac:** user (2b row 25, §8 Q1). NVDA: optional. Until it passes, the frame stays `role="region"` (§3.15.6) |
| R24 | One-shot tools on 30 000 cells (fill, gradient, paste, repeat, resize, and their undo) take 100 ms or less from input to painted frame at 4× CPU | `unverified`. **Tester, Chromium, production build**, step 2b.7, `r2b-tools-perf.js` (table N3). Two fixes if missed (§3.15.5) |
| R25 | A shape preview (take back the last preview, apply the new one, repaint the difference) stays within 16 ms per move at 4× CPU | `unverified`. **Tester, Chromium, production build**, step 2b.7 (table N2) |
| R26 | Redrawing the visible cells at a new zoom on every pinch frame stays within 16 ms, with no long task over 50 ms | `unverified`. **Rev 5 first look** (dev server, not the gate): zoom step p95 9.4 ms at 4× CPU. **Tester, Chromium touch emulation, production build**, step 2b.7 (table N4). Real phones are slower; only a real device can show it (2b row 23) |
| R27 | Symbols drawn with `fillText` in a system font are readable at device pixel ratios 1, 2 and 3 when a bead is 10 CSS px tall or more | `unverified`. **Tester, Chromium device emulation**, smoke row 8 (screenshots kept in the git-ignored evidence folder) |
| S1 | `pnpm --dir studio dev --port N --strictPort` and `vite preview --port N --strictPort` use port N and fail, rather than pick another port, when N is taken | `unverified`. **Tester**, step 2b.0a: start on :5281, then start a second one on :5281 and see it fail |
| S2 | Two dev servers from the same `studio/` folder (designer :5280, tester :5281) can run at once without breaking each other's Vite cache (`node_modules/.vite`) | `unverified`. **Tester**, step 2b.0a: start both, load the editor in each, edit nothing. If it breaks, the chief runs the designer's and the tester's browser steps one after another |
| S3 | Signing in on another port works while the app's auth base URL is the user's :5173 (Better Auth checks the request's Origin against trusted origins) | **Probed, fails in the browser (rev 5):** Better Auth calls made by the page fail with "Invalid origin" on every port except :5173. **So agents sign in only through `e2e/designer-login.js`**, which uses the browser context's own `request` with the trusted Origin (§4 2b). Never print cookies, never read or change `.dev.vars` |

**Other assumptions**
- Bead geometry is approximate; every size, gram and thread value shows "≈" (research §1).
- Mixed bead sizes in one loom design are allowed but shown with a "different bead size" hint. The grid always uses the design's bead size.
- Autosave can lose at most the last ~1.5 s of work when the tab is killed and R9 does not hold.

## Run-log lines not yet in the e2e file

When the plan's copy of the run-log template was dropped (rev 6), these rev 5 lines were still missing from `studio/e2e/designer-2b.smoke.md`. That file still uses the rev 4 ports :5181 and :5182 (rev 5 moved the tester to :5281 and :5282), has no "title says Cimelia" slot, and its row 12 lacks the case of a second finger in the frame's margin (R12g). The tester adds them there; then this section is deleted.

From "Setup":

| Item | Value |
|---|---|
| Dev server (tester) | :5281 (`pnpm --dir studio dev --port 5281 --strictPort`); title says Cimelia: yes / no |
| Production preview (tester) | :5282; title says Cimelia: yes / no |

From "Rows":

| # | Do | Expect | Acc. | 1280 | 375 | 768* | Numbers | Evidence |
|---|---|---|---|---|---|---|---|---|
| 12 | Touch emulation: pinch in and out; two-finger pan; one-finger paint; start a stroke and add a second finger, once on the beads and once in the frame's margin; hand tool drag | Canvas zooms around the fingers; page does not zoom; the interrupted stroke leaves nothing; hand pans | B9, R12 | – | | | – | |

From "Numbers tables":

**Numbers tables.** Every slot gets a number. "Pass" means within the budget. Measured on a production build at :5282, 4× CPU slowdown, 150 × 200 loom design with 12 colours, unless the row says otherwise.

N5. Save size (dev server :5281 is enough; network panel)

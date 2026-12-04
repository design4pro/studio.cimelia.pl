# Studio staging: smoke run log, step 9 (2026-12-04)

Checklist: `e2e/studio-staging.smoke.md` (plan `docs/plans/studio-staging.md` rev 6, §6.3). Worktree
`.worktrees/studio-staging`, branch `feat/studio-staging`, uncommitted tree with the `access-jwt.ts` fix
(`redirect: "manual"`). Build: **dev** for every row (`react-router dev`, vite plugin, workerd) except L10.

- Staging-mode server: `bash e2e/staging/dev.sh` (app `127.0.0.1:5184`, canonical `http://localhost:5184`; Access stub
  `127.0.0.1:5185`). Production-mode server: `bash e2e/domain-switch/dev.sh` (`127.0.0.1:5281`, `APP_ENV=production`),
  standing in for `pnpm dev` (that reads the app's own secrets file, which agents do not touch).
- `pnpm --dir studio exec vitest run test/e2e-probe-guards.test.ts` before the first probe: 81 passed.
- Browser: Playwright MCP, own labelled contexts (`tester-staging-smoke` 1280 x 800 / 375 x 812, `tester-staging-touch`
  375 x 812 hasTouch isMobile, `tester-staging-anon`, `tester-staging-spoof`, `tester-prod-mode`); all closed at the end.
  Login: `e2e/.tmp/smoke-staging/login-staging.js` (from `e2e/designer-login.js`, JWT minted and set on the context
  before `/login`; token, cookie and password never left the function). Test user id `CDmd7sOyrdCrf4JkNNhELjgI50rvz9tv`.
  The MCP browser's default language is Polish, so signed-out pages render in pl.
- Curl helper: `e2e/.tmp/smoke-staging/probe.sh` (`--path-as-is`; prints status, `X-Robots-Tag`, content type,
  Location, size and `[403-TEXT]` when the body is the Worker's 403 text). Server logs:
  `e2e/.tmp/smoke-staging/staging-dev.log`, `prod-dev.log`. All evidence below is under `e2e/.tmp/smoke-staging/`.
- Both servers stopped at the end (ports 5184, 5185, 5281 free).

**Totals: 24 rows (L1a to L10). 21 pass, 2 fail (L1b, L6), 0 not run, 1 kept from step 5 (L10, pass). AD1 to AD13: not run,
after deploy.**

## Local rows

| Row | Result |
|---|---|
| L1a | **pass**, 1280, dev. `GET /login` + valid token: 200, `X-Robots-Tag: noindex, nofollow`; DOM `meta[name=robots]` = `["noindex, nofollow"]` (one tag). Signed-in browser: `/login` redirects to `/` (200, same header, same meta). |
| L1b | **fail** (one clause), 1280, dev. Pass: `/signup` 200, `/` 200, `/designs` 200, `/locations` 200, `/catalog` 200, `/low-stock` 200, and the route error pages `/items/does-not-exist` 404 and `/designs/does-not-exist` 404: each has `X-Robots-Tag: noindex, nofollow`, one robots meta `noindex, nofollow` and the badge. **Fail: `/no-such-page` 404 has the header but no robots meta tag and no badge** (DOM `meta[name=robots]` = `[]`, `[data-slot=staging-badge]` absent; same in curl HTML; same on `/robots.txt/x` and `/mcp/x`). See "Defects" D1. |
| L1c | **pass** with one clause covered elsewhere. `POST /mcp` 401, `OPTIONS /mcp` (Origin evil.test) 204, Worker 403 (`GET /` no token), origin-check 403 (`POST /locations` + token, `Origin: http://evil.test`: 403 `Forbidden`), `GET /.well-known/oauth-authorization-server/api/auth` 200: all `X-Robots-Tag: noindex, nofollow`. **308 not reachable in this harness** (`REDIRECT_HOSTS` is empty; `Host: inventory.cimelia.pl` is refused by Vite's host check, 403 "Blocked request", before the Worker); the 308 clause is covered by `test/app-env.test.ts` "a 308 keeps its status and Location" (line 130) and the header list at line 95. |
| L2 | **pass**, dev. `GET /robots.txt` no header: 200, `text/plain; charset=utf-8`, 26 B `User-agent: *\nDisallow: /\n`, `X-Robots-Tag`. `GET /robots.txt?x=1` same. `HEAD /robots.txt`: 200, same headers, 0 body bytes. Near misses reach the app: `POST /robots.txt` 404 app HTML, `GET /robots.txt/x` 404 app HTML (both with `X-Robots-Tag`, neither the disallow body). |
| L3a | **pass**, en, dev. `/` signed in: badge text "Staging", visible, tab 60 x 20 px. 375: at x 64, y 0; 1280: x 610 (centred). Light: bg `oklch(0.145 0 0)`, fg `oklch(1 0 0)`; dark (`.dark` on html): bg `oklch(0.985 0 0)`, fg `oklch(0.145 0 0)`. Files `L3-badge-en-375-light.png`, `-375-dark`, `-1280-light`, `-1280-dark`. |
| L3b | **pass**, pl, dev. Text "Wersja testowa", 103 x 20 px; 375 at x 64, 1280 at x 589. Language switcher "Polski" at 375: x 255 to 327, y 14 to 42; overlap with the badge 0 px² (badge ends at x 167). Files `L3-badge-pl-{375,1280}-{light,dark}.png` (4); `L3-badge-pl-375-light.png` viewed: tab hangs from the top edge between the sidebar trigger and the switcher. |
| L3c | **pass**. `elementFromPoint` at each header control's centre returns the control itself, never the badge: `/` n = 3 (sidebar trigger, Język, Motyw) at 375 and 1280 in en and pl, mouse context; n = 3 in the touch context (badge 44 px tall there). Signed out: `/login` n = 5, `/signup` n = 6 page controls, 0 covered, at 375 and 1280. (No low-stock header badge existed during this check; seed ran later.) |
| L3d | **pass**. 2 px grid with `elementFromPoint`: 375 touch (`pointer: coarse` true): button 102.9 x 44, hit box x 64 to 166, y 0 to 42 → **104 x 44 px**, 1144 points. 1280 mouse: hit box **104 x 20 px** (x 588.6 to 690.6), 520 points. Real CDP touch tap (`Input.dispatchTouchEvent`) at (165, 41), the far bottom-right corner: tooltip opened ("To testowa kopia Cimelia Studio z osobnymi danymi…"); a tap at (200, 500) closed it. `L3d-touch-tap-tooltip-375.png`. |
| L3e | **pass**, 1280. Tab reaches the badge (24 presses from page top: it is last in DOM order, see note N2). Inner span `box-shadow` includes `oklab(0.708 0 0 / 0.5) 0px 0px 0px 3px` (the 3 px ring). Tooltip open on focus with `staging.badgeDescription` (pl); Escape closes it, focus stays on the badge. `L3e-focus-ring-tooltip-1280.png`. |
| L3f | **pass**. Signed out, valid token: `/login` and `/signup` 200 at 375 and 1280; badge "Wersja testowa" visible, 103 x 20 at (64, 0) at 375 and (589, 0) at 1280; robots meta present; 0 controls covered. `L3f-signed-out-{login,signup}-{375,1280}.png`. |
| L4a | **pass**, 375 and 1280. Badge present (exactly 1) and robots meta present (1) after: load `/`, client link `/` → `/designs`, reload, Back (`/`), Forward (`/designs`). |
| L4b | **pass**. Query-string-only change (typing in search → `/?q=x`, client navigation): badge 1, meta 1, at 375 and 1280 (`L4-after-query-{375,1280}.png`). Language switch pl → en through the header menu (items "English", "Polski"): `lang` en, badge text "Staging", count 1 (`L4b-after-lang-switch-1280.png`). |
| L5 | **pass**, production-mode stand-in (`e2e/domain-switch/dev.sh`, :5281, not `pnpm dev`, see above). No JWT header anywhere. `/login` 200, `/signup` 200, no `X-Robots-Tag`, 0 robots meta, 0 badges, at 375 and 1280 (`L5-prod-{login,signup}-{375,1280}.png`). `/robots.txt` GET 404 app HTML and HEAD 404, no header (the app's answer, not the disallow body). Also: `/` 302 to `/login`, `/mcpx` 404, `/login.data` 200, `POST /mcp` 401, `/.well-known/oauth-protected-resource/mcp` 200, none with `X-Robots-Tag`. |
| L6 | **fail** (one count). Seed injected with `page.addScriptTag({ path: e2e/staging-seed.js })` on `/` signed in, token set; finished in 2012 ms (n = 1), 118 requests, no page error. **Bead picker: `GET /designs/bead-picker?q=Sample&showArchived=1` → 200 `application/json`** (the JSON assumption holds). Result: `created` = `{beads 8, designs 11, categories 3, locations 2, items 20}` (all as expected), `archived` 2 (expected), **`belowMinimum` 5 (expected 6)**; **`/low-stock` lists 5 Sample items** (Nymo D White thread, Delica 11/0 Purple, Toho 8/0 Matte Teal, Jump rings 5 mm Gold, Toho 11/0 Silver-Lined Gold), expected 6. Every created name starts with "Sample" (items 20/20, designs 11/11, beads 8/8, categories 3, locations 2; non-Sample names on those pages are the app's default categories and my own "Smoke loc with token" location). `L6-low-stock-1280.png`. See D2. |
| L7 | **pass**. Second run, same session: 2672 ms (n = 1), no POST at all (non-GET requests: 0), `created` `{}`, `reused` `{beads 8, designs 11, categories 3, locations 2, items 20}` = L6 `created`, `archived` 0. Counts unchanged: `/` "20 items", `/designs` "11 designs", `/catalog?showArchived=1` "8 beads" (same before and after). |
| L8a | **pass**. Production-mode page `http://localhost:5281/login` (no robots meta): the seed threw "staging-seed.js: refused: this page has no noindex robots meta tag, so it is not staging"; requests after injection: 0. |
| L8b | **pass**. Own context, every request aborted except the routed page (nothing left the browser; aborted list empty). Page with `<meta name="robots" content="noindex">` on `https://studio.cimelia.pl/`, `https://inventory.cimelia.pl/`, `https://x.workers.dev/`: each threw "refused on <host>: that is production", 0 requests. Near miss `https://preview-studio.cimelia.pl.evil.test/`: threw "staging and local hosts only", 0 requests. |
| L9a | **pass**. No header: `/`, `/signup`, `/login`, `/locations`, `/oauth/consent`, `/mcpx`, `/.well-knownx`, `/robots.txtx` → 403 `text/plain`, Worker 403 text, `X-Robots-Tag`. `POST /api/auth/sign-in/email` no header → 403 text (with a token: 401 `INVALID_EMAIL_OR_PASSWORD` from the app). `/oauth/consent` with a token: 302 to `/` (app). |
| L9b | **pass**. No header, all from the app with `X-Robots-Tag`: `POST /mcp` 401 JSON-RPC "missing authorization"; `GET /mcp/x` 404 app HTML; `/.well-known/oauth-protected-resource/mcp` 200 JSON; `/.well-known/a/b` 404 empty; `/robots.txt` 200; `/api/auth/jwks` 200 JSON; `POST /api/auth/oauth2/token` 400 `unsupported_grant_type`; `/oauth2/register` 400 `invalid_redirect_uri`; `/oauth2/revoke` 401 `invalid_client`. None is the 403 text. |
| L9c | **pass**. `curl --path-as-is`, no header, each 403 text + `X-Robots-Tag`: `/mcp\..\login`, `/mcp\..\signup`, `/.well-known/%2e%2e/login`, `/.well-known/%2e%2e/signup`, `/robots.txt/.%2e/login`, `/mcp/../signup`, `/MCP`, `/%6dcp`, `//signup`, `/mcpx`. |
| L9d | **pass**. No header, 403 text each: `/signup.data`, `/login.data`, `/_root.data`, `/_.data`, `/designs.data`, `/locations.data`, `/mcp.data`, `/robots.txt.data`, `/api/auth/oauth2/token.data`, and `POST /locations.data`. Valid token: `/login.data` 200 `text/x-script`; `/_.data` 202 (single-fetch redirect to `/login`, not signed in); `/_root.data` 404 (no such route). Browser flows: see "Fetchers and forms" below. |
| L9e | **pass**. `/login` with each failure token → 403 text: `expired=1`, `future=1`, `aud=x`, `iss=https://127.0.0.1:5185`, `alg=none`, `alg=HS256`, `kid=public-cert-only`, `badsig=1`. `audString=1` → 200 login page. |
| L9f | **pass**. Fresh server (first requests after `dev.sh` start), stub `/stats` `certsFetches`: start 0; `kid=unknown-1` → 403, 1 (+1, n = 1); valid → 200, 1 (+0); `kid=unknown-2` → 403, 2 (+1, one refetch); valid again → 200, 2 (+0). The blocker from step 5 is gone. |
| L10 | **kept from step 5** (2026-12-04T12:31Z, wrangler 4.170.0; result in the checklist). Not re-run: wrangler is unchanged and the step-9 change (`access-jwt.ts`) does not touch `_headers` or the asset build; `p46-headers.sh` sits in `e2e/staging/probes/`, which another tester is editing in parallel. |

## Fetchers and forms (brief: what the UI shows when the 403 replaces a `.data` response)

Signed in, page loaded with a valid token, then the header removed from the context (`setExtraHTTPHeaders({})`), 1280:

| Flow | No token | Valid token |
|---|---|---|
| Form action (add location on `/locations`) | `POST /locations.data` 403; the page is replaced by the root error page: "Something went wrong / An unexpected error occurred. / Back to inventory"; no toast; URL stays `/locations` (`fetcher-B-no-token-submit-1280.png`) | `POST /locations.data` 200, then `GET /locations.data` 200; "Smoke loc with token" listed (`fetcher-A-with-token-1280.png`) |
| Filter change (search on `/`) | first keystroke: `GET /_.data?q=s` 403; same error page, URL `/?q=s` (`filter-no-token-1280.png`) | `GET /_.data?q=s` … `?q=smoke` all 200; "0 items" (`filter-with-token-1280.png`) |
| Client link `/` → `/designs` | `GET /designs.data` 403; same error page (`client-nav-no-token-1280.png`) | `GET /designs.data` 200; Designs page |
| Full page load `/locations` | 403, the plain-text "Forbidden: a valid Cloudflare Access token is required." (`page-load-no-token-1280.png`) | 200 |

The 403 never shows a login page or app data. The generic error page gives no hint that the Access session ran out
(note N1). No page errors were thrown in any flow.

## Console and server log

- Page errors: none in any flow (Playwright `pageerror` listeners). Failed requests: only the intended 403s above.
- Staging dev log: 4 x `[console.error] Encountered a script tag while rendering React component` (the theme
  `<script>` in `app/root.tsx` Layout, unchanged by this branch, so not caused by staging); `No route matches` lines for
  the 404 probes. Production-mode log: the L8a refusal (`[Unhandled rejection]`, expected) and 404 probes.

## Defects and notes for the implementer

- **D1 (L1b): no robots meta and no badge on unmatched-URL 404 pages in staging.** `app/root.tsx` Layout reads
  `useRouteLoaderData("root")`; for a URL that matches no route React Router runs no loader, so `loaderData` is
  undefined and both `{loaderData?.isStaging && …}` branches render nothing. The `X-Robots-Tag` header still covers
  crawlers, so the risk is low, but the acceptance wants the meta on a 404. Expected: on staging every HTML page,
  `/no-such-page` included, has `<meta name="robots" content="noindex, nofollow">` and the badge. Any fix must keep
  the production 404 without the meta, because the seed treats the meta as the staging marker (L8a).
- **D2 (L6): the seed makes 5 items below minimum, the plan and the seed's own header say 6.** `e2e/staging-seed.js`
  `ITEMS`: only Silver-Lined Gold (4 < 10), Matte Teal (2 < 8), Delica Purple (1 < 5), Nymo D White (0 < 1) and Jump
  rings (3 < 20) have quantity < minQuantity. The app's `/low-stock` agrees (5). Either change one row (for example
  Miyuki 11/0 Green AB 7 → 3 with min 5) or change the expected count to 5 in the plan, the checklist (L6) and the
  seed comment. Not an app defect.
- N1: a `.data` 403 (Access token expired mid-session) shows the generic "Something went wrong" page. On real staging
  Access would usually redirect before the Worker sees the request, so this matters only when the JWT header is missing
  or rejected; worth a decision, not a blocker.
- N2: the badge is the last element in `<body>`, so keyboard users reach it after the whole page (24 Tab presses on
  `/`), though it sits at the top. Fine for the acceptance (Tab reaches it); a design call.

## Repeat run (after fixes)

2026-12-04, 13:00 to 13:06 UTC. Same worktree, uncommitted. What changed since step 9: staging-ness comes from a
React context set in `app/entry.server.tsx` (`app/lib/staging.ts`: `useIsStaging()`, `data-staging` on `<html>`,
read by `app/entry.client.tsx` before hydrating); `app/server/access-jwt.ts` throttles forced certs refetches to once
per 30 s per URL; `e2e/staging-seed.js` has 6 rows below minimum. Build: **dev** for every row.

- Servers: `bash e2e/staging/dev.sh` (:5184, stub :5185) and `bash e2e/domain-switch/dev.sh` (:5281, production-mode
  stand-in for `pnpm dev`, as before). `e2e/domain-switch/dev.sh` was changed first to call
  `./node_modules/.bin/react-router` instead of `pnpm exec react-router` (P34; same pattern and missing-bin check as
  `e2e/staging/dev.sh`). Both stopped at the end (ports 5184, 5185, 5281 free).
- `test/e2e-probe-guards.test.ts` before the first probe: 81 passed (run with `./node_modules/.bin/vitest`, not
  `pnpm exec`, for the same P34 reason).
- Browser: Playwright MCP, own contexts made with `browser.newContext()` (locale en-US): `tester-staging2-smoke`
  (signed in, **fresh account** `cNddra9MeBgo7CKyMVBWi76MDhGtrzcv`, 0 items before the seed), `tester-staging2-anon`
  (staging, token, signed out), `tester-staging2-prod-anon` (:5281, no extra headers), `tester-staging2-prod` (only
  for a failed sign-up, see note R1). All closed at the end. Login helper `login-staging.js` (from
  `e2e/designer-login.js`; token, cookie and password stay inside the function). Each context logs console and page
  errors to itself for N1.
- Curl helper: `rawhtml.sh` (status, `X-Robots-Tag`, content type, `<html>` tag, robots meta, badge count, title or
  `[403-TEXT]`; never prints a token). Evidence: `e2e/.tmp/smoke-staging-2/` (all file names below are there).

**Totals: 13 rows run. 13 pass, 0 fail, 0 not run.** L1b and L6 (the two step-9 fails) now pass.
Added at 14:12 UTC: N1-prod-signed-in and L5-signed-in (production mode signed in, after the R1 harness fix): 2 pass.

| Row | Result |
|---|---|
| L9f | **pass**, dev, curl. Fresh server: these were the first token requests after `dev.sh` started. Stub `/stats` `certsFetches`: start 0; `kid=unknown-1` → 403, 1 (+1, n = 1); valid → 200, 1 (+0); `kid=unknown-2` → 403, 2 (+1); valid → 200, 2 (+0). **Warm cache**, after a 32 s wait (past the 30 s window started by unknown-2): `kid=unknown-3` → 403, 3 (+1); `kid=unknown-4` right after → 403, 3 (**+0**, throttled); valid → 200, 3 (+0). n = 1 per step. `L9f.out`. |
| L1a | **pass**, 1280, dev. Signed out + valid token: `GET /login` 200, `X-Robots-Tag: noindex, nofollow`, DOM `meta[name=robots]` = `["noindex, nofollow"]`. Signed in: `/login` → `/`, 200, same header and meta. Raw HTML (curl): 200, one meta, `<html … data-staging="">`, badge 1. `raw-html.out`. |
| L1b | **pass**, 375 and 1280, dev, signed in. Browser (status, header, DOM meta, badge "Staging" visible, `data-staging`) on `/` 200, `/signup` (→ `/`) 200, `/designs` 200, **`/no-such-page` 404, `/robots.txt/x` 404, `/mcp/x` 404**, `/items/does-not-exist` 404, `/designs/does-not-exist` 404: every one has `X-Robots-Tag: noindex, nofollow`, exactly one robots meta `noindex, nofollow`, 1 badge, `data-staging` present; the 404s show "Page not found". Raw HTML (curl): `/no-such-page`, `/robots.txt/x`, `/mcp/x` 404 with token, and `/robots.txt/x`, `/mcp/x` 404 **without** a token (bypass paths): each has the header, `<meta name="robots" content="noindex, nofollow"/>`, `data-staging=""` and the badge in the server HTML. Signed-out `/signup` raw: 200, meta, badge. `L1b-{no_such_page,robots_txt_x,mcp_x,items_does_not_exist}-{375,1280}.png`, `raw-html.out`. D1 is fixed. |
| N1 | **pass**, 1280, dev. Full loads, `networkidle` + 1 s, React fiber present on the first control (hydrated). Console errors or warnings mentioning hydration or mismatch (`hydrat`, `did not match`, `mismatch`, `server rendered`, React #418/#423/#425): **0** on each of: staging signed out `/login` 200, `/no-such-page` 404, `/` (302 → `/login`); staging signed in `/` 200, `/no-such-page` 404; production mode signed out `/login` 200, `/no-such-page` 404, `/` (302 → `/login`). Other console output on those loads: only "Failed to load resource … 404" on the 404 pages. Page errors: 0 in every context. Whole-run totals: 0 hydration messages in 250 console lines over 4 contexts. Production `/` signed in was not rendered (note R1); its server render is the same `Layout` as the signed-in staging `/`. `N1-staging-login-1280.png`, `N1-prod-login-1280.png`, `N1-prod-404-1280.png`. |
| N2 | **pass**, 375 and 1280, dev. Client navigation only (0 document requests during the row; a `window` marker set before it survives). **Staging** from `/` (signed in): `__reactRouterDataRouter.navigate('/no-such-page')` → "Page not found", 1 badge, 1 robots meta, `data-staging`; near miss query-only `/no-such-page?x=1` → same; `navigate('/')` → inventory, badge and meta kept; `history.pushState` + `back()` (popstate) → `/robots.txt/x` 404 page with badge and meta; browser Back → `/`, Forward → `/robots.txt/x`, badge and meta each time. Also popstate → `/mcp/x`: same. **Production** from `/login`: `navigate('/no-such-page')` → "Page not found", 0 badges, 0 meta, no `data-staging`; `navigate('/login')`, then popstate → `/mcp/x`: 0, 0, absent. A real `<Link>` to an unknown URL does not exist in the app, so router `navigate` and popstate stand in for it (the brief allows either). `N2-staging-router-navigate-{375,1280}.png`, `N2-staging-popstate-{375,1280}.png`, `N2-prod-router-navigate-{375,1280}.png`. |
| N3 | **pass**, dev. Server HTML: staging `<html lang="en" data-theme="system" data-staging="">` on `/login`, `/signup`, `/no-such-page`, `/robots.txt/x`, `/mcp/x` (with and without a token where the path is a bypass); production mode `<html lang="en" data-theme="system">` (no attribute) on `/login`, `/signup`, `/no-such-page`, `/robots.txt/x`, `/mcp/x`, `/robots.txt`. Hydrated DOM: `hasAttribute('data-staging')` true on every staging page in L1b, N1, N2, L4 and false on every production page in N1, N2, L5. Near miss: the Worker's 403 text and `/robots.txt` disallow body on staging are not HTML, so they have no `<html>` (expected). `raw-html.out`. |
| L3a | **pass**, en, 375 and 1280, light and dark (dark through `prefers-color-scheme`, since `<html data-theme="system">`), dev, signed in `/`. Text "Staging", visible, 1 badge, 59.6 x 20 px; 375 at (64, 0), 1280 at (610.2, 0). Light: bg `oklch(0.145 0 0)`, fg `oklch(1 0 0)`; dark: bg `oklch(0.985 0 0)`, fg `oklch(0.145 0 0)`. Same numbers as step 9. `L3-badge-en-{375,1280}-{light,dark}.png` (4; `-1280-dark` viewed). |
| L3b | **pass**, pl (switched through the header Language menu), 375 and 1280, light and dark, dev. Text "Wersja testowa", 102.9 x 20 px; 375 at (64, 0), 1280 at (588.6, 0). Language switcher at 375: x 254.8 to 327, y 13.5 to 41.5; badge ends at x 166.9, y 20; **overlap 0 px²** (also 0 at 1280, and in en). Colours as L3a. `L3-badge-pl-{375,1280}-{light,dark}.png` (4; `-375-light` viewed: tab between the sidebar trigger and "Polski", no touch). |
| L4a | **pass**, 375 and 1280, dev. Badge 1 (visible), robots meta 1 and `data-staging` after: load `/`; client link `/` → `/designs` (sidebar link; at 375 through the sidebar sheet; no document request, marker kept); reload `/designs`; Back (`/`); Forward (`/designs`). |
| L4b | **pass**, 375 and 1280, dev. Query-string-only change by typing "x" in the search box on `/` → `/?q=x`, client-side (marker kept): badge 1, meta 1, `data-staging` (`L4-after-query-{375,1280}.png`). Language switch en → pl through the header menu: `lang` pl, badge "Wersja testowa", count 1; after a reload still pl, 1 badge, 1 meta. Back pl → en: "Staging", 1; after reload the same (`L4b-after-lang-switch-{pl,en}-1280.png`). The account was left in en. |
| L5 | **pass**, production-mode stand-in (`e2e/domain-switch/dev.sh`, :5281, not `pnpm dev`), dev, no JWT header on the context. Browser at 375 and 1280: `/login` 200, `/signup` 200, `/robots.txt` 404 (app's "Page not found" HTML, not the disallow body), `/no-such-page` 404: no `X-Robots-Tag`, 0 robots meta, 0 badges, no `data-staging`. Curl agrees (also `/robots.txt/x`, `/mcp/x` 404 without either). `L5-prod-{login,signup,robots_txt}-{375,1280}.png`, `raw-html.out`. |
| L6 | **pass**, 1280, dev, fresh account (before: "0 items", no designs, "0 beads"). Seed injected with `page.addScriptTag({ path: e2e/staging-seed.js })` on `/`; done in 1538 ms (n = 1), 118 fetches (57 non-GET), 0 page errors, bead picker called once. `created` = `{beads 8, designs 11, categories 3, locations 2, items 20}`, `reused` `{}`, `archived` 2, **`belowMinimum` 6**. **`/low-stock` lists 6** Sample items: Nymo D White thread, Miyuki Delica 11/0 Purple, Toho 8/0 Matte Teal, Jump rings 5 mm Gold, Miyuki 11/0 Green AB, Toho 11/0 Silver-Lined Gold. Every item name (20) and design name (11) starts with "Sample" (the only other link texts are the "Add item" and "New design" buttons). `L6-low-stock-1280.png`. D2 is fixed. |
| L7 | **pass**, 1280, dev. Second run, same session: 218 ms (n = 1), 6 fetches, **0 non-GET**, `created` `{}`, `reused` `{beads 8, designs 11, categories 3, locations 2, items 20}` = L6 `created`, `archived` 0, `belowMinimum` 6. Counts unchanged: `/` "20 items", `/designs` "11 designs", `/catalog?showArchived=1` "8 beads", the same before and after the second run. |
| N1-prod-signed-in | **pass**, 375 and 1280, dev, production mode, **signed in**. Added 14:12 UTC after the R1 harness fix: `e2e/domain-switch/dev.sh` now runs `env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler d1 migrations apply cimelia-inventory --local -c e2e/domain-switch/wrangler.jsonc --persist-to e2e/.tmp/domain-switch-state --env-file /dev/null` before the server (3 migrations applied, `prod-dev-signed-in.log`). `test/e2e-probe-guards.test.ts` first: 81 passed (`./node_modules/.bin/vitest`). Own context `tester-prod-signed-in` (`browser.newContext()`, en-US), fresh account `e7YnOYxb4fQeMu1gPF1LVwsQKtgnPe0d` (sign-up 200 through the context's `request`; probe `n1-l5-prod-signed-in.js`, from `e2e/designer-login.js`). Each load in a new page, `networkidle` + 1 s, React fiber on the first control (hydrated) on every load. Hydration or mismatch messages (same pattern as N1): **0** on `/` 200 ("Inventory", 0 items), `/login` (302 → `/` 200, so signed in) and `/no-such-page` 404, at each width (n = 1 per load, 6 loads). Other console: Vite connect lines, the React DevTools notice, and "Failed to load resource … 404" on `/no-such-page` only. Page errors 0. Totals: 0 hydration messages in 23 console lines. Context closed, server stopped (5281 free). `N1-L5-prod-signed-in-{root,login,no_such_page}-{375,1280}.png`. |
| L5-signed-in | **pass**, 375 and 1280, dev, same server, context and loads as N1-prod-signed-in. On `/` 200, `/login` → `/` 200 and `/no-such-page` 404, at both widths: `X-Robots-Tag` absent, `meta[name=robots]` 0, staging badge 0 (`[data-slot="staging-badge"]`, the component's own attribute, and buttons with text "Staging"/"Wersja testowa": 0), `<html>` has no `data-staging`. Screenshot `N1-L5-prod-signed-in-root-375.png` viewed: header with sidebar trigger, "English" switcher and theme button, no tab at the top edge. Failed requests: only the two deliberate `/no-such-page` 404s; server log: only `No route matches URL "/no-such-page"`. `N1-L5-prod-signed-in-*.png`. |

### Console and failed requests (repeat run)

- Hydration or mismatch messages: 0 in all contexts. Page errors: 0.
- Console errors: "Failed to load resource … 404" for the deliberate 404 loads only (17 in all). "Encountered a script
  tag while rendering React component" × 6: each one fires on the **first client-side render of the root error
  boundary** (router `navigate` to an unknown URL), in **both** staging and production mode, never on a full load or
  in hydration. It is the theme `<script>` in `app/root.tsx` `Layout` (step-9 note, unchanged by this branch). Not a
  hydration warning, so N1 is not affected. If it should go, the fix belongs in `Layout` (render that script only in
  the server document, or move it to `<head>` outside React), not in the staging code.
- Failed requests: only the deliberate 403s and 404s, plus one `POST /api/auth/sign-up/email` 500 on :5281 (R1).
- Server logs (`staging-dev.log`, `prod-dev.log`): `No route matches URL` for the 404 probes, the script-tag lines
  above, and the R1 error on :5281. Nothing else.

### Notes (repeat run)

- **R1 (harness, not app): the production-mode stand-in has no tables.** `POST /api/auth/sign-up/email` on :5281
  answered 500, `D1_ERROR: no such table: user`. `e2e/domain-switch/dev.sh` applies no migrations to
  `e2e/.tmp/domain-switch-state` (`e2e/staging/dev.sh` does). Earlier runs never signed in there, so this was not
  seen. I did not apply them (outside this run's write scope). Effect: production-mode rows ran signed out (`/` is a
  302 to `/login`, as in step 9 L5). Fix for whoever owns the harness: add the same `wrangler d1 migrations apply
  cimelia-inventory --local -c e2e/domain-switch/wrangler.jsonc --persist-to e2e/.tmp/domain-switch-state` line before the dev server.
  **Fixed 14:10 UTC** (tester, e2e scope): that line is now in `e2e/domain-switch/dev.sh` (with `env -u CLOUDFLARE_ENV`
  and `--env-file /dev/null` last); rows N1-prod-signed-in and L5-signed-in above ran signed in.
- The 404 page has an empty `<title>` in both modes (seen in raw HTML). Not part of any row; noted only.

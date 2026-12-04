# Studio staging: smoke checklist and run log

Plan: `docs/plans/studio-staging.md` rev 6, §6.3 (rows L1 to L10 local, AD1 to AD13 after deploy), A5, A7, A12, A13,
A23. This file is the checklist and the run log. Each row gets its result as soon as it has one: pass or fail,
viewport, build (dev or preview), **what the page or response showed** (status, header, text, numbers) and the
evidence file. A speed or count row writes n next to each value. A row not run says "not run" and why.

## How to run the local rows

- **Staging-mode server:** `bash e2e/staging/dev.sh`. It starts the Access stub (`e2e/staging/access-stub.mjs`) on
  `127.0.0.1:5185` and the dev server (`react-router dev`, `e2e/staging/vite.config.ts`, `e2e/staging/wrangler.jsonc`)
  on `127.0.0.1:5184`, canonical origin `http://localhost:5184`. `APP_ENV` is `staging`, the team domain is the stub
  form `127.0.0.1:5185` (http only for this loopback form) and the AUD tag is `e2e-staging-aud-0000`. D1/R2 state is
  in `e2e/.tmp/staging-state`; the throwaway auth secret is in `e2e/.tmp/staging-auth-secret` (never printed).
- **Tokens:** `GET http://127.0.0.1:5185/mint` returns a valid stub token (1 h). Switches break one thing each:
  `?expired=1`, `?future=1`, `?kid=<other>`, `?kid=public-cert-only`, `?aud=<other>`, `?audString=1` (valid),
  `?iss=https://127.0.0.1:5185`, `?alg=none`, `?alg=HS256`, `?badsig=1`. `GET /stats` gives `certsFetches`.
  In a browser: mint inside the `browser_run_code_unsafe` function and set it with
  `ctx.setExtraHTTPHeaders({ 'Cf-Access-Jwt-Assertion': token })` on your own labelled context. Never return or
  print the token. With curl: `-H "Cf-Access-Jwt-Assertion: $(curl -s http://127.0.0.1:5185/mint)"`.
- **Sign-in:** start from `e2e/designer-login.js` (SET ME: `BASE = 'http://localhost:5184'`,
  `TRUSTED_ORIGIN = 'http://localhost:5184'`), with the JWT header set on the context **before** `p.goto(BASE +
  '/login')`, because `/login` and `/api/auth/sign-up/email` are not bypass paths. Run
  `pnpm --dir studio exec vitest run test/e2e-probe-guards.test.ts` before the first probe.
- **Production-mode server (L5):** `bash e2e/domain-switch/dev.sh` (`127.0.0.1:5281`, `APP_ENV` `production`). The
  plan says `pnpm dev`; that reads the app's own local secrets file, which agents do not touch, so this harness
  (top-level-shaped config, production mode, its own throwaway secret) stands in. Say so in the result.
- **Static assets in dev:** Vite serves `public/` and module files itself, before the Worker. So `/favicon.ico` on
  the dev server never shows the Worker header; assets are L10's job (`wrangler dev` on a built staging output).
- **Viewports:** 375 x 812 and 1280 x 800 for every UI row (L3, L4, L5).
- **Evidence:** `e2e/evidence/studio-staging/` (git-ignored). Curl dumps: `e2e/.tmp/studio-staging/`.
- **Remount rule:** every UI row (L3) has a remount row (L4: reload, client navigation, Back, Forward).

## Blocker found in step 5 (fix before step 9)

Every non-bypass request to the staging-mode server answers 403, **a valid stub token included**, and the stub's
`/stats` shows `certsFetches: 0`. Cause (probed in workerd, vite plugin 1.70.2 and wrangler dev 4.170.0):
`app/server/access-jwt.ts` line 51 calls `fetch(url, { …, redirect: "error" })`, and workerd throws
`TypeError: Invalid redirect value, must be one of "follow" or "manual"` before any I/O. `verifyAccessJwt` catches
it and returns false. Deployed staging would be all 403 the same way. Red test: `test/access-certs-fetch.test.ts`
(3 of 4 fail). Fix: `redirect: "manual"` (the `!res.ok` check already refuses a 3xx). The same token verified with
the same code under Node returned true, and an unknown kid cost one refetch (n=1), so nothing else in the stub or
the verifier is suspected.

## Step 5 harness check (curl, dev build, 2026-12-04, before the fix)

Not a row result; it shows the harness answers. Server `e2e/staging/dev.sh`; each line: status, `X-Robots-Tag`, and
whether the body is the Worker's 403 text.

| Request | Result |
|---|---|
| `GET /`, `/signup`, `/mcpx` with no header | 403, `noindex, nofollow`, 403 text (as L9 wants) |
| `GET /login` with a **valid** stub token | 403 (**wrong**: the blocker above); stub `certsFetches` 0 |
| `GET /login` with expired, wrong aud, https iss, `alg` none, HS256, public-cert-only kid, bad signature, future nbf | 403 each (expected, but not meaningful until the valid token passes) |
| `GET /robots.txt`, `/.well-known/oauth-protected-resource/mcp`, `/api/auth/jwks` with no header | 200, `noindex, nofollow` |
| `POST /mcp` with no header | 401 from the app, `noindex, nofollow` |
| `GET /mcp\..\signup`, `/.well-known/%2e%2e/signup` (`--path-as-is`) with no header | 403, 403 text |
| `GET /signup.data`, `/_root.data`, `/mcp.data` with no header | 403, 403 text |

## Local rows (step 9; staging-mode server unless the row says otherwise)

| Row | Check | Result (pass/fail, viewport, build, what it showed, evidence) |
|---|---|---|
| L1a | `GET /login` with a valid token: `X-Robots-Tag: noindex, nofollow` on the response; the page has `<meta name="robots" content="noindex, nofollow">` (read from the DOM) | not run: step 9, after the blocker fix |
| L1b | Same on `/signup`, `/` (signed in), `/designs`, and on a 404 page (`/no-such-page`) and the app's error page | not run: step 9 |
| L1c | `X-Robots-Tag` also on a 308, a 401 (`POST /mcp`), a 403, a CORS preflight (`OPTIONS /mcp`) and `/.well-known/oauth-authorization-server/api/auth` | not run: step 9 |
| L2 | `GET /robots.txt` without a header: 200, `text/plain`, body exactly `User-agent: *` / `Disallow: /`; `HEAD /robots.txt` 200 with no body; near misses `POST /robots.txt` and `/robots.txt/x` reach the app (not the disallow body) | not run: step 9 |
| L3a | Badge in **en**: visible, text "Staging", at 375 px and 1280 px, light and dark; screenshot each (4 files) | not run: step 9 |
| L3b | Badge in **pl**: text from `staging.badge` (pl) at 375 px and 1280 px, light and dark (4 files); it does not touch the language switcher at 375 px (bounding boxes, 0 px overlap) | not run: step 9 |
| L3c | The badge covers no control: for every button, link and input in the header, `elementFromPoint` at its centre returns that control, not the badge (n = controls checked) | not run: step 9 |
| L3d | Hit area: `elementFromPoint` on a 2 px grid over the badge's box; record the hit box (px) at 375 px (touch, ≥ 44 x 44 per the component) and at 1280 px; a real CDP touch tap near the far corner opens the tooltip | not run: step 9 |
| L3e | Focus: Tab reaches the badge; a visible focus ring (computed `box-shadow` on the inner span); the tooltip (`staging.badgeDescription`) opens on focus and closes on Escape | not run: step 9 |
| L3f | Badge also on `/login` and `/signup` (signed out) at both widths | not run: step 9 |
| L4a | Remount: badge present after a client navigation (`/` → `/designs` by link), after a reload, after Back, after Forward | not run: step 9 |
| L4b | Near miss: a query-string-only change (`/?q=x`) keeps the badge; switching the language keeps it | not run: step 9 |
| L5 | Production mode (`e2e/domain-switch/dev.sh`, :5281): no badge, no robots meta tag, no `X-Robots-Tag` on `/login` and `/robots.txt`; `/login` loads with **no** JWT header (no check); `/robots.txt` is the app's answer, not the disallow body | not run: step 9 |
| L6 | Seed: sign in on staging-mode, paste `e2e/staging-seed.js` (Playwright: `page.evaluate(<file text>)`); it returns ids; record `created` counts (expect beads 8, designs 11, categories 3, locations 2, items 20), `archived` 2, `belowMinimum` 6; `/low-stock` lists 6 Sample items; every created name starts with `Sample` | not run: step 9 (needs the blocker fix: every page needs the JWT) |
| L7 | Seed second run in the same session: `created` is `{}`; `reused` equals L6's `created`; the item, design and bead counts on `/`, `/designs`, `/catalog?showArchived=1` are unchanged | not run: step 9 |
| L8a | Seed refuses a page without the marker: on the production-mode server (:5281, `localhost`, no robots meta) it throws "no noindex robots meta tag" and makes **no** request (network log empty for that call) | not run: step 9 |
| L8b | Seed refuses spoofed production hosts before any request: in your context, `ctx.route('https://studio.cimelia.pl/**')` (and `https://inventory.cimelia.pl/**`, `https://x.workers.dev/**`) fulfilled with a page that **has** `<meta name="robots" content="noindex">`; evaluate the seed there; it throws "that is production"; no request leaves the page. Near miss: a route on `https://preview-studio.cimelia.pl.evil.test/**` with the marker throws "staging and local hosts only" | not run: step 9 |
| L9a | Without the header: `/`, `/signup`, `/login`, `/mcpx`, `/.well-knownx`, `/robots.txtx` → 403 text, `X-Robots-Tag` | not run: step 9 (harness check above: `/`, `/signup`, `/mcpx` 403) |
| L9b | Without the header, the bypass list answers from the app: `POST /mcp` 401, `GET /mcp/x`, `/.well-known/oauth-protected-resource/mcp` 200, `/.well-known/a/b`, `/robots.txt` 200, `/api/auth/jwks` 200, `POST /api/auth/oauth2/token`, `/register`, `/revoke` (status from the app, never the 403 text) | not run: step 9 |
| L9c | Tricky paths with `curl --path-as-is`, no header: `/mcp\..\signup`, `/.well-known/%2e%2e/signup`, `/robots.txt/.%2e/login`, `/mcp/../signup`, `/MCP`, `/%6dcp`, `//signup` → 403 text (record each) | not run: step 9 |
| L9d | `.data` URLs (React Router single fetch), no header: `/signup.data`, `/login.data`, `/_root.data`, `/designs.data`, `/mcp.data`, `/robots.txt.data`, `/api/auth/oauth2/token.data` → 403 text. With a valid token, `/login.data` → 200 | not run: step 9 |
| L9e | Each A23 failure token on `/login` → 403: `expired=1`, `future=1`, `aud=x`, `iss=https://127.0.0.1:5185`, `alg=none`, `alg=HS256`, `kid=public-cert-only`, `badsig=1`; valid with `audString=1` → 200 | not run: step 9 |
| L9f | Certs cache, fresh server (restart `dev.sh`): first request with `kid=unknown-1` → 403 and `certsFetches` +1 (n = 1, one fetch on an empty cache, no second); then a valid token → 200 and +0; then `kid=unknown-2` → 403 and +1 (one refetch). Record the counts | not run: step 9 |
| L10 | `p46-headers.sh` (`wrangler dev` on a built staging output with the D18 `_headers` plus the probe-only `X-P46-Probe` line): `/favicon.ico` and one `/assets/*.js` carry `X-Robots-Tag` and `X-P46-Probe`; `/_headers` and near misses are not the file; production build: neither asset has either header | **pass** (run in step 5, 2026-12-04T12:31Z, wrangler 4.170.0, preview of built output; worktree source). Staging: `/favicon.ico` 200 and `/assets/alert-CO1qPP3O.js` 200 with `X-Robots-Tag: noindex, nofollow` + `X-P46-Probe: from-_headers`; `/_headers`, `/_headers?x=1`, `/%5Fheaders`, `/assets/_headers`, `/_headersx` → 403 from the Worker (text/plain, not the file, no probe header); `/login` 403. Production: both assets 200 with neither header; Worker routes 308. Evidence `e2e/.tmp/probes/p46/p46.out`. Re-run in step 9 only if wrangler or the build changed |

## After deploy, staging (step 14; "user" = needs the Access login)

| Row | Check | Result |
|---|---|---|
| AD1 | Unauthenticated `GET /` and `/signup` on `https://preview-studio.cimelia.pl` redirect to the Access login (P13) | not run: after deploy |
| AD2 | Each bypass path, `/.well-known/a/b`, `/mcp/x` answer from the Worker (P9). `curl --path-as-is`: `/mcp\..\login`, `/.well-known/%2e%2e/login`, `/robots.txt/.%2e/login`, `/mcpx`, `/.well-knownx` → Access login, 403 or 404, never a login page; record which (P40) | not run: after deploy |
| AD3 | (user) One-time-PIN login lands on the requested URL with its query kept (P10) | not run: after deploy |
| AD4 | (user) `claude mcp add` for staging; the CLI-opened browser passes Access, the app login and consent; the CLI gets the callback; tools list (P11b); app pages load, so Access sends the JWT header (P31) | not run: after deploy |
| AD5 | (user) Seed run on staging (Y11) | not run: after deploy |
| AD6 | `search_items` returns `Sample` items only | not run: after deploy |
| AD7 | `X-Robots-Tag` on `/.well-known/...`; (user, DevTools Network) also on `/favicon.ico` and one `/assets/*.js` (P46 at the edge) | not run: after deploy |
| AD8 | Production `/mcp` with the staging token → 401 (user, or skipped if declined) | not run: after deploy |
| AD9 | Exactly one release PR, body starting with the list-L section, by `gh` under `GITHUB_TOKEN` (P28); its `pull_request` run state, pending checks and names (P15c); the staging run's `path`, `head_branch`, `event`, job name and conclusion (P37) | not run: after deploy |
| AD12 | The Y8b class words and exit codes from the deployer's `cf-token` runs (P30) | not run: after deploy (deployer) |
| AD13 | (deployer) The A30 read-backs | not run: after deploy (deployer) |

## After deploy, production (step 15)

| Row | Check | Result |
|---|---|---|
| AD10 | Smoke passes, no `X-Robots-Tag`; record `github.actor`, `github.triggering_actor` (P21) and the gate's run read (P37) | not run: after deploy (deployer) |
| AD11 | The existing Claude Code connector to `studio.cimelia.pl` still lists its tools | not run: after deploy |

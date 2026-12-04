# OAuth revoke: local smoke run log (rows S1–S6)

Plan: `docs/plans/oauth-revoke-tokens.md` rev 3, §6.3 (rows S1–S6), AC10 and AC15. **This file is the checklist and
the run log.** Each row gets its result as soon as it has one.

## Run 1: 2026-12-03, branch `fix/oauth-revoke-tokens` (tip `89a20d7` plus the tester's uncommitted test files; no app code changed)

### Setup

| Item | Value |
|---|---|
| Build | dev (`react-router dev`, Vite + `@cloudflare/vite-plugin`) |
| Server | `e2e/domain-switch/dev.sh ""` on `127.0.0.1:5281`, browsed as `http://localhost:5281` (`--strictPort`). Its own wrangler config and local D1 state in `e2e/.tmp/` (no secrets file is read; throwaway auth secret). `BETTER_AUTH_URL = http://localhost:5281`. Every probe checks the page title says Cimelia before it acts |
| Migrations | `wrangler d1 migrations apply --local -c e2e/domain-switch/wrangler.jsonc --persist-to e2e/.tmp/domain-switch-state` → "No migrations to apply" |
| Browser | Playwright MCP, headless Chromium, own context tagged `tester-revoke` by `e2e/designer-login.js` (sign-up inside the context, password made and dropped there). S3 uses a second context with `javaScriptEnabled: false` and that context's cookies |
| Probe | `e2e/oauth-revoke/probes/or-smoke.js` (SET ME block: `BASE`, `TRUSTED_ORIGIN`, `LABEL`, `ROW`, `WIDTH`, `LOCALES`, `EVIDENCE`); filled copies run from `e2e/.tmp/or/`. Guarded by `test/e2e-probe-guards.test.ts` |
| Test app | Each row registers a fresh public native client (loopback redirect, like Claude Code) and connects it through the **real consent page** (`/api/auth/oauth2/authorize` with PKCE and `resource=<base>/mcp` → `/oauth/consent` → Allow). The loopback callback is intercepted with `page.route`. Tokens stay in the Playwright process |
| Viewports | 1280 × 800 and 375 × 812 |
| Evidence | `e2e/evidence/oauth-revoke/` (git-ignored) |
| Console errors seen | App: none caused by the revoke fix. (1) The React hydration-mismatch message on `/settings`, intermittent, in S1, S2 and S6 only (note C1). (2) `Failed to load resource: 404` in S4 tab 2 for the expected stale-tab `POST /settings.data`. Probe: `ERR_CONNECTION_REFUSED` on the intercepted loopback page `127.0.0.1:33418/callback` (nothing listens there by design). No `pageerror` in any row |
| Failed requests | S4 tab 2 `404 POST /settings.data` (expected, AC10). S3: 11 module scripts per run reported as `csp` (Chromium's report for blocked scripts with JS off, expected). Nothing else |

### Rows

| Row | Check | Result | Viewport | Build | What the page showed / numbers | Evidence |
|---|---|---|---|---|---|---|
| S1 | Disconnect a test app → gone from the list; no console errors | **pass** (Disconnect); console: 1 dev-only hydration warning, see note C1 | 1280×800 | dev :5281 | Consent page shown → Allow → callback with a code → token 200, JWT. `/mcp` 200 before. Listed 1 → click Disconnect → `POST /settings.data` 200 → listed **0**, no `role=alert`. After: refresh 400 `invalid_grant`, `/mcp` 401. No page overflow (scrollWidth 1280 = clientWidth). No failed requests. Console: `Failed to load resource: net::ERR_CONNECTION_REFUSED` for `127.0.0.1:33418/favicon.ico` (the probe's intercepted loopback callback, not the app; probe now routes the whole host) and the hydration message (note C1). First attempt void: the probe's token call carried the browser cookie and got 403 from Better Auth's CSRF check; the probe now calls token/refresh/`/mcp` like a real client (no cookie) | `s1-1280-before.png`, `s1-1280-after.png` |
| S2 | Same as S1 | **pass** (Disconnect); console: hydration message once (note C1) | 375×812 | dev :5281 | Consent page → Allow → code → token 200, JWT. `/mcp` 200 before. Listed 1 → Disconnect → `POST /settings.data` 200 → listed **0**, no `role=alert`. After: refresh 400 `invalid_grant`, `/mcp` 401. No overflow (scrollWidth 375 = clientWidth 375). No failed requests. Console also had one `ERR_CONNECTION_REFUSED` on the intercepted page `127.0.0.1:33418/callback` (probe artifact, not the app) | `s2-375-before.png`, `s2-375-after.png` |
| S3 | JavaScript off: Disconnect still works (plain form POST) | **pass** | 1280×800 | dev :5281 | Context with `javaScriptEnabled: false` (all 11 module scripts blocked, reported as `csp` failures, which is how Chromium reports them with JS off). Consent page → Allow → token 200, JWT. Listed 1 → Disconnect → **document** `POST /settings` 200 (no `.data`, so no client JS) → URL `/settings`, listed **0**. Refresh after 400 `invalid_grant`. Console: only the probe's loopback `ERR_CONNECTION_REFUSED`. This run's `jsOff` field read "JS ran" because the probe's check was wrong (Playwright `evaluate` works with page JS off); the probe was fixed and the 375 rerun below confirms JS was off | `s3-1280-before.png`, `s3-1280-after.png` |
| S3 | same | **pass** | 375×812 | dev :5281 | Rerun with the fixed check: `window.__reactRouterContext` undefined → JS disabled; the same 11 module scripts blocked. Consent → token 200, JWT. Listed 1 → document `POST /settings` 200 → listed **0**. Refresh 400 `invalid_grant`. Console: only the probe's loopback `ERR_CONNECTION_REFUSED` | `s3-375-before.png`, `s3-375-after.png` |
| S4 | Two tabs; Disconnect in tab 1, then in tab 2 → tab 2 shows `settings.revokeFailed` (en, then pl) (AC10) | **pass** (attempt 2; attempt 1 void, probe race) | 1280×800 | dev :5281 | Per locale (`<html lang>` en / pl): tab 1 `POST /settings.data` 200 → listed 0; tab 2 (stale, listed 1) `POST /settings.data` **404** → `role=alert` visible after 33–35 ms: en "Couldn't disconnect this app. Refresh the page and try again.", pl "Nie udało się odłączyć aplikacji. Odśwież stronę i spróbuj ponownie." (**old copy, superseded:** commit `c9681ec` changed it; see Run 2); box 736×32 at x 296 (inside the card), colour `oklch(0.577 0.245 27.325)` (destructive). Tab 2 still lists the app until reload (React Router skips revalidation after a 4xx action, router.js:2092; the copy says to refresh). Reload (remount) → alert 0, listed 0. No overflow. Console: the 404 resource line for the expected tab-2 POST and the probe's loopback line only. Attempt 1 counted the alert before React rendered it (alertCount 0, but its screenshot showed the alert); the probe now waits for it | `s4-1280-en-tab2.png`, `s4-1280-pl-tab2.png` |
| S4 | same | **pass** | 375×812 | dev :5281 | en and pl: tab 1 200 → listed 0; tab 2 404 → alert visible after 24–31 ms, same texts as at 1280 (old copy, superseded by Run 2), box 311×52 at x 32 (two lines, inside the card, no clipping), destructive colour. No overflow (375 = 375). Reload → alert 0, listed 0. Console as at 1280 | `s4-375-en-tab2.png`, `s4-375-pl-tab2.png` |
| S5 | Disconnect, connect the same app again through the consent page → listed again; consent page still redirects with a code | **pass** | 1280×800 | dev :5281 | Connect (consent → code → token 200, JWT) → listed 1 → Disconnect `POST /settings.data` 200 → listed 0 → same `client_id` again: **consent page shown again** → Allow → code → token 200, JWT → listed 1. New grant: `/mcp` 200, refresh 200. Refresh token from before the disconnect: 400 `invalid_grant` (the new grant does not revive it). No overflow, no failed requests. Console: the probe's loopback line twice only | `s5-1280-again.png` |
| S5 | same | **pass** | 375×812 | dev :5281 | Same sequence and numbers as at 1280: consent shown both times, listed 1 → 0 → 1, new `/mcp` 200, new refresh 200, old refresh 400 `invalid_grant`. No overflow (375 = 375), no failed requests | `s5-375-again.png` |
| S6 | Remount: after S1, reload Settings → the app stays gone (also client nav away and Back) | **pass**; console: the hydration message once (note C1) | 1280×800 | dev :5281 | Same tab as S1: reload → listed 0. Sidebar link to `/designs`, then Back → listed 0. No failed requests | `s6-1280-reload.png`, `s6-1280-remount.png` |
| S6 | same, after S2 | **pass**; console: the hydration message twice (once per page load, note C1) | 375×812 | dev :5281 | Same tab as S2: reload → listed 0. No sidebar link visible at 375 (collapsed), so remount = full page loads `/designs` then `/settings` → listed 0. No failed requests | `s6-375-reload.png`, `s6-375-remount.png` |

### Notes

- **C1 (pre-existing, not a revoke regression):** the dev build sometimes logs React's hydration-mismatch message on
  `/settings`. The component stack points to `<CopyField id="mcp-url" value="http://loc..."> <Input…` (the MCP URL field),
  not to the Connected apps card. It showed up on the first `/settings` load of the S1, S2 and S6 probe runs, and in none
  of the other rows or 17 separate loads. The same message appeared on `/settings` in the domain-switch run L2, before
  this branch. It is attribute-level only ("won't be patched up"), and the page works. Suggest a separate look (dev
  only? a browser extension is impossible in this headless context; possibly the `InputGroupInput` attributes) by the
  implementer. Not blocking.
- **Probe fixes made during the run (no app change):** (a) S1 attempt 1 void, token calls now go out without cookies
  like a real client; (b) S3 `jsOff` check replaced (Playwright `evaluate` works with page JS off); (c) S4 attempt 1
  void, the probe counted the alert before React rendered it; it now waits for it (24–35 ms).
- **Stale list in tab 2 after a failed Disconnect (S4):** expected. React Router skips loader revalidation after a 4xx
  action, so the app stays listed until reload, and the alert text tells the user to refresh. The reload then shows it gone.

### Result

All 12 entries (S1–S6 × 1280/375) **pass**. No app bug found. Console: note C1 only (pre-existing).

## Run 2: 2026-12-03, row S4 only, after the copy change (tip `758a1c6`)

Why: commit `c9681ec` changed the `settings.revokeFailed` text, so Run 1's S4 entries record the old copy (verifier loop 1,
finding 2). Only S4 was re-run; S1–S3, S5 and S6 do not show this text and keep their Run 1 results.

Setup as in Run 1 (same `e2e/domain-switch/dev.sh ""` on `127.0.0.1:5281`, browsed as `http://localhost:5281`, dev build,
same local D1 state), with a fresh throwaway user from `e2e/designer-login.js` in its own context tagged
`tester-revoke-s4b` (user id `mG581lTtZvd9Z5E3hfbzUrq5S0U8UK14`). Probe: `e2e/oauth-revoke/probes/or-smoke.js` unchanged; filled
copies `e2e/.tmp/or/S4b-1280.js` and `S4b-375.js` differ from it only in the SET ME block. App code at the tip `758a1c6`; the
working tree only had the implementer's uncommitted edits to `scripts/oauth-revoke-cleanup/*.sql` (not served).
Evidence in `e2e/evidence/oauth-revoke/run2/` (Run 1 screenshots are kept next to it).

| Row | Check | Result | Viewport | Build | What the page showed / numbers | Evidence |
|---|---|---|---|---|---|---|
| S4 | Two tabs; Disconnect in tab 1, then in tab 2 → tab 2 shows `settings.revokeFailed` (en, then pl) (AC10) | **pass** | 1280×800 | dev :5281 | Per locale (`<html lang>` en / pl): consent page → Allow → token 200, JWT. Tab 2 listed 1; tab 1 `POST /settings.data` 200 → listed 0; tab 2 `POST /settings.data` **404** → `role=alert` visible after 28–30 ms: en **"This app is already disconnected. Refresh the page to update the list."**, pl **"Ta aplikacja jest już odłączona. Odśwież stronę, aby zaktualizować listę."** Box 736×32 at x 296 (one line, inside the card), colour `oklch(0.577 0.245 27.325)` (destructive). Tab 2 still lists the app until reload (expected, as in Run 1). Reload (remount) → alert 0, listed 0. No overflow (1280 = 1280). Console errors: only the 404 resource line for the expected tab-2 POST (per locale) and the probe's loopback `ERR_CONNECTION_REFUSED`. Failed requests: `404 POST /settings.data` in tab 2 per locale (expected). No `pageerror`, no hydration message | `run2/s4-1280-en-tab2.png`, `run2/s4-1280-pl-tab2.png` |
| S4 | same | **pass** | 375×812 | dev :5281 | en and pl: token 200, JWT; tab 1 200 → listed 0; tab 2 404 → alert visible after 24–29 ms, same texts as at 1280, box 311×52 at x 32 (two lines, inside the card, no clipping; checked by eye in the pl screenshot), destructive colour. No overflow (375 = 375). Reload → alert 0, listed 0. Console and failed requests as at 1280 | `run2/s4-375-en-tab2.png`, `run2/s4-375-pl-tab2.png` |

**Result:** S4 passes at both widths in en and pl with the new copy. AC10 holds: a failed Disconnect shows
`settings.revokeFailed` in the page language (`<html lang>` en → en text, pl → pl text), and the new wording ("already
disconnected, refresh") matches what tab 2 shows (still listed until reload, gone after it). AC15 holds: with Run 1's other
rows, all 12 entries (S1–S6 × 1280/375) pass and are written here.

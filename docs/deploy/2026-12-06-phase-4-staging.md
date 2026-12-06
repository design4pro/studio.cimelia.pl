# Deploy record: Phase 4 on staging (develop at 18b9c4b)

Run: https://github.com/design4pro/studio.cimelia.pl/actions/runs/47686326316 (`deploy.yml`, develop). Jobs `check`, `build`, `deploy-staging`, `release-pr`: success. Read-only: the run log, plain HTTP requests and one browser-pane page load. No deploy, migration, secret or Cloudflare write.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1a | Migration 0003 applied to staging D1 | pass | log: `Migrations to be applied: 0003_quiet_morlun.sql`, then `0003_quiet_morlun.sql ✅` from `wrangler d1 migrations apply ... --remote --env staging`. `wrangler d1 migrations list` not needed. |
| 1b | Migration guard | pass | `migration guard ok: 1 pending; protected parents: bead, category, design, item, location, oauth_client, oauth_refresh_token, oauth_resource, session, user` |
| 1c | Worker version deployed | pass | `Deployed cimelia-inventory-staging version ed165627-aae1-467d-9a66-f40246cfdb82 at 100%` |
| 2a | `GET /` on staging | pass, with a note | 302 to `design4pro.cloudflareaccess.com` (Cloudflare Access login), not to `/login`. Staging is behind Access. The app's own `/login` redirect is not visible without an Access session. |
| 2b | `GET /login` on staging | pass, with a note | Same: 302 to Cloudflare Access. |
| 2c | `GET /.well-known/oauth-protected-resource/mcp` | pass | 200 `application/json`; `resource` = `https://preview-studio.cimelia.pl/mcp`, `authorization_servers` = `https://preview-studio.cimelia.pl/api/auth` |
| 2d | `https://inventory.cimelia.pl/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 2e | `cimelia-inventory.design4pro.workers.dev/x?a=1` | not run | `curl -I` returned no status line; not retried. `REDIRECT_HOSTS` in `wrangler.jsonc` lists it. |
| 3a | Bead Mode opens (`/designs/:id/work`) | pass | Test design "Smoke 2026-12-06" (20 amber beads, 10 x 79) opened; corner picker, then "Linia 1 z 79, koralik 1 z 10". |
| 3b | Stepping saves progress, survives a reload | pass | Stepped to bead 4 of 10; status went "Niezapisane zmiany" then "Zapisano"; after a full page load: "koralik 4 z 10". |
| 3c | pagehide keepalive save | pass, with a note | Stepped to bead 5 and navigated away 150 ms later (script, before the autosave showed "Zapisano"); reopened: "koralik 5 z 10". The 150 ms is a guess at being inside the autosave delay, not a measured one. |
| 3d | Subtract then Undo restores stock; history shows both | pass | Item stock 0,2 g; Subtract (confirm dialog) gave "Sample Amber 11/0: -0,2 g", stock 0 g; Undo gave 0,2 g again. Stock history of the item: Zakup +0,2 g (0,2 g), Zuzycie -0,2 g (0 g), Korekta +0,2 g "Undo: Smoke 2026-12-06" (0,2 g). |
| 3e | Shopping list: add shortfalls, tick | pass | Add shortfalls gave "Do kupienia (1)" with Sample Amber 11/0, 0,2 g; ticking moved the row to "Kupione (1)". |
| 3f | Refused add-to-stock: message once, row stays under Bought | pass | Forced by linking my own test item (unit szt.) to the bead: one message "Pozycja z listy i jej produkt w magazynie maja rozne jednostki, wiec nie da sie jej dodac. Zmien jednostke produktu albo usun pozycje z listy." (single toast element); row stayed under "Kupione (1)". |
| 3g | Successful add-to-stock: "In stock now", row removed | pass | After setting the item's unit to g: toast "Dodano do produktu Smoke 2026-12-06. Na stanie jest teraz: 0,2 g." with "Otworz produkt"; the list showed "Nic do kupienia". Toast sampled 8 times over 3 s, always one message. The add-to-stock success race was not seen. |
| 4 | Release PR | pass, with a note | PR #50 "Release: develop to main", https://github.com/design4pro/studio.cimelia.pl/pull/50. Body lists #38, #39, #40. #41 is not listed: it is an open PR into develop (docs wiki), not merged. |

Notes
- `origin/develop` is `18b9c4b`, the deployed commit; #38, #39 and #40 are all in it. The earlier develop runs (`ce88892`, `d81aa7d`) failed and were superseded by this run.
- Pipeline paths flagged in the PR body (list L): `migrations/0003_quiet_morlun.sql`, its snapshot and journal, `package.json`, `react-router.config.ts`, `test/deploy-scripts.test.ts`.
- Item 3 ran in the user's signed-in browser pane (tab `seed`, Cloudflare Access and Studio session), in Polish, with the pane viewport 459 x 806.
- Test data, all named "Smoke 2026-12-06": a design, one stock item (unit szt. at first, then g; linked to the catalog bead "Sample Amber 11/0" through the item picker on the bead page, which only sets the link on my item), one shopping-list row. No existing design, item or bead was edited; the user's catalog bead was only read.
- Cleanup: design deleted; shopping-list row consumed by the add-to-stock; the item archived (the app has no item delete) so its three stock movements stay as history. The item's link to the catalog bead is still set.

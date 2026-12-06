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
| 3 | Phase 4 UI smoke (Bead Mode open, step and reload, pagehide keepalive, Subtract and Undo with stock history, shopping list) | skipped | The browser pane is not signed in: it shows the Cloudflare Access login (email login code). Per the brief, no sign-in was attempted. Nothing was created, so nothing to clean up. |
| 4 | Release PR | pass, with a note | PR #50 "Release: develop to main", https://github.com/design4pro/studio.cimelia.pl/pull/50. Body lists #38, #39, #40. #41 is not listed: it is an open PR into develop (docs wiki), not merged. |

Notes
- `origin/develop` is `18b9c4b`, the deployed commit; #38, #39 and #40 are all in it. The earlier develop runs (`ce88892`, `d81aa7d`) failed and were superseded by this run.
- Pipeline paths flagged in the PR body (list L): `migrations/0003_quiet_morlun.sql`, its snapshot and journal, `package.json`, `react-router.config.ts`, `test/deploy-scripts.test.ts`.
- Open: item 3 still needs a signed-in staging session.

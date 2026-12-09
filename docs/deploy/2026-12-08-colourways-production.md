# Deploy record: Colourways on production (main at 0bca856)

Run: https://github.com/design4pro/studio.cimelia.pl/actions/runs/48159114451 (`deploy.yml`, push, `main`), merge commit `0bca856792566269f1012c4fd2585e935487ddbb` of release PR #116 (develop into main, head `5c848d671f30b2e11663edf890ee02b104221275`), merged by the user 2026-12-08T20:54:28Z. Holds #117 (Colourways, spec #105; design save cap 64 to 256 KiB), #121 (CI e2e job in four shards) and the docs PRs #104, #115, #118 and #120. One migration, `0006_careful_ben_grimm.sql` (adds nullable `design.colorway_name` and `design.colorways`). No `wrangler.jsonc` change. Jobs `check / test`, `check / e2e (1-4)`, `check / check`, `build`, `deploy-production`: success; `deploy-staging`, `release-pr`: skipped (expected on main). Read-only: the run log, signed-out HTTP requests and one browser load of `/login`, `wrangler deployments list`, `wrangler d1 migrations list`, one `SELECT` on `d1_migrations` and the `design` column list, `wrangler tail` and a Workers Observability query. No sign-in, no user data read, no data write.

Result: healthy for everything checked signed out. No rollback advised. **Signed-in flows are not verified**, and Colourways is in those flows.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1a | Tests in the run | pass | 130 test files, 4210 passed, 2 skipped; e2e 149 passed (38, 37, 37, 37) |
| 1b | Staged gate | pass | `parents=9434026...,5c848d6... onDevelop=true treeEqual=true stagingRun=48155895890`, `staged gate ok: production deploys the tree staging deployed` |
| 1c | Identity | pass | `identity ok: cimelia-inventory (production)` (twice) |
| 1d | Migration in the run | pass | `migration guard ok: 1 pending`; `0006_careful_ben_grimm.sql` applied |
| 1e | Worker version | pass | `Deployed cimelia-inventory version dc36f617-7c37-4290-a889-8f549bc9de22 at 100%` |
| 1f | Smoke check in the run | pass | `smoke ok: https://studio.cimelia.pl` |
| 2a | D1 migration state | pass | `d1_migrations` lists `0006_careful_ben_grimm.sql`, applied 2026-12-08 21:06:44; `wrangler d1 migrations list cimelia-inventory --remote`: `No migrations to apply!` |
| 2b | New columns | pass | `design.colorway_name` and `design.colorways` exist, `TEXT`, nullable |
| 3a | Active deployment | pass | `wrangler deployments list`: newest is 2026-12-08T21:07:35Z, 100% `dc36f617`, message `0bca856...` |
| 4a | `GET /` | pass | 302 to `/login` |
| 4b | `GET /login` | pass | 200 `text/html`; renders the sign-in form in a browser, no console error |
| 4c | Static assets | pass | all 75 `/assets/*` js and css files named in `/login` return 200 |
| 4d | `/.well-known/oauth-authorization-server/api/auth` | pass | 200 JSON; `issuer` = `https://studio.cimelia.pl/api/auth` |
| 4e | `/.well-known/oauth-protected-resource/mcp` | pass | 200 JSON; `resource` = `https://studio.cimelia.pl/mcp` |
| 4f | POST `/mcp` without a token | pass | 401 with `WWW-Authenticate: Bearer resource_metadata="https://studio.cimelia.pl/.well-known/oauth-protected-resource/mcp"` |
| 4g | `https://inventory.cimelia.pl/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 4h | `cimelia-inventory.design4pro.workers.dev/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 4i | POST `/logout` with a foreign `Origin` | pass | 403 |
| 4j | Bodiless POST `/logout` and DELETE `/mcp`, HTTP/1.1, 2, 3 | pass | 302 to `/login` and 401 on each; no 411 (HTTP/3 with Homebrew curl). `app/server/body-limit.ts` changed in this release |
| 5a | Live log tail | pass | first tail about 21:08Z to 21:09:45Z: 17 events (21:08:35Z to 21:09:20Z, the checks above), all `ok`, no exception, no error log, no 5xx. Second tail 21:09:48Z to 21:19:19Z saw nothing |
| 5b | Stored logs since the deploy | pass | Observability query from 21:07:25Z, read at 21:09:26Z and again at 21:19:22Z: 21 events by the second read (4 up to the run's smoke check, 17 from these checks), all on `dc36f617`, all `ok`, level `info`, no 5xx. No other traffic was seen, so this says nothing about real use |
| 6a | Signed in: open and save an existing Design | not run | Needs a sign-in; writes data |
| 6b | Signed in: add, switch and delete a Colourway, then reload | not run | Needs a sign-in; writes data |
| 6c | Signed in: print | not run | Needs a sign-in |
| 6d | Signed in: a Design with real Beads | not run | Needs a sign-in |
| 6e | A design save near the 256 KiB cap | not run | Needs a sign-in; writes data |
| 6f | MCP tool calls with a connected client | not run | Needs a token |

## Rollback (not needed)

Code: `pnpm exec wrangler rollback 4ec686b7-d26c-4897-9e4c-3473aeb413f7 --name cimelia-inventory` (previous production, main `9434026`; needs the user's yes). Migration 0006 stays in the database.

Prefer a forward fix once a Colourway exists. From code reading, untested: the old Worker drops the Colourway fields sent by tabs still on the new code; it ignores the other Colourways, so deleting a Bead or editing a Palette entry leaves them misaligned; and it refuses a Palette that holds one Bead twice. After any rollback, close or reload open editor tabs.

Data, only if rows were damaged: D1 time-travel bookmark read before the merge, `00000133-00000000-0000513b-f171b0de297a0483822d8d72a5d747be` (from the preflight, not re-read here). Restoring it drops every write made after it and needs the user's yes.

## Follow-up

No issue to close: PR #116 lists no closing issue. The only open issue is #119 (cap how much design data one account can store), which stays open.

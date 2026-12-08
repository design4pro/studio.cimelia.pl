# Deploy record: Phase 6a and 6b (palette tools, Stock import, Swatch made, Bulk actions) on production (main at 80488dd)

Run: https://github.com/design4pro/studio.cimelia.pl/actions/runs/48052703735 (`deploy.yml`, push, `main`), merge commit `80488dde3ba86f24a426028f04f2173b02a4a996` of release PR #94 (develop into main), merged by the user 2026-12-08T11:44:36Z. Holds #92 (Phase 6a, spec #75), #93 (agent rules), #95 (Phase 6b, spec #76, migration `0005_zippy_lifeguard.sql`), #96, #97 and #98 (MCP input bounds). Jobs `check / test`, `check / e2e`, `check / check`, `build`, `deploy-production`: success; `deploy-staging`, `release-pr`: skipped (expected on main). Read-only: the run log, signed-out HTTP requests, `wrangler deployments list`, `wrangler d1 migrations list`, `wrangler tail` and a Workers Observability query. No sign-in, no user data read, no data write.

Result: healthy for everything checked signed out. No rollback advised. The new features themselves need a sign-in and were not exercised on production.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1a | Tests in the run | pass | 125 test files, 3980 passed, 2 skipped; e2e 134 passed |
| 1b | Staged gate | pass | `parents=5921bb2...,8529e24... onDevelop=true treeEqual=true stagingRun=48046733927`, `staged gate ok: production deploys the tree staging deployed` |
| 1c | Identity | pass | `identity ok: cimelia-inventory (production)` (before the migration step and before upload) |
| 1d | Migration in the run | pass | `migration guard ok: 1 pending`; `0005_zippy_lifeguard.sql` applied (`Executed 2 commands`). The file adds one nullable column, `bead.swatch_made_at` |
| 1e | Worker version | pass | `Deployed cimelia-inventory version 541becc7-539d-412c-80d5-2a83fe7a9813 at 100%` |
| 1f | Smoke check in the run | pass | `smoke ok: https://studio.cimelia.pl` |
| 2a | D1 migration state | pass | `wrangler d1 migrations list cimelia-inventory --remote`: `No migrations to apply!` |
| 2b | Row counts after the migration (before it: 1 user, 48 Items, 39 Beads) | not run | No data read after the merge |
| 3a | Active deployment | pass | `wrangler deployments list`: 2026-12-08T12:02:57Z, 100% `541becc7`, message `80488dd...`. Previous: `d7a69596-30a6-4785-aa23-62d3876b656d` (`5921bb2`) |
| 4a | `GET /` | pass | 302 to `/login` |
| 4b | `GET /login` | pass | 200 `text/html` |
| 4c | Static assets | pass | all 79 `/assets/*` files named in `/login` return 200 (78 js, 1 css) |
| 4d | `/.well-known/oauth-authorization-server/api/auth` | pass | 200 JSON; `issuer` = `https://studio.cimelia.pl/api/auth` |
| 4e | `/.well-known/oauth-protected-resource/mcp` | pass | 200 JSON; `resource` = `https://studio.cimelia.pl/mcp` |
| 4f | POST `/mcp` without a token | pass | 401 with `WWW-Authenticate: Bearer resource_metadata="https://studio.cimelia.pl/.well-known/oauth-protected-resource/mcp"` |
| 4g | `https://inventory.cimelia.pl/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 4h | `cimelia-inventory.design4pro.workers.dev/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 5a | New route in the build | pass | the route manifest served by `/login` names `stock-import` |
| 5b | New route, signed out | pass | POST `/stock-import` with `{}`: 302 to `/login?next=%2Fstock-import`; control `/designs/smoke-check/nope`: 404 |
| 5c | Body limits, signed out | pass | `/stock-import`: 70 KiB and 200 KiB pass the 256 KiB cap (302), 257 KiB 413; `/designs/new` 70 KiB 413; POST with a foreign `Origin` 403 |
| 6a | Bodiless POST `/logout`, HTTP/1.1, 2, 3 | pass | 302 to `/login` on each; no 411 |
| 6b | Bodiless DELETE `/mcp`, HTTP/1.1, 2, 3 | pass | 401 on each; no 411 (HTTP/3 with Homebrew curl) |
| 7a | Live log tail | pass | about 12:04:30Z to 12:16:20Z; 13 events (12:04:34Z to 12:04:51Z), all outcome `ok`, no exception, no 5xx. One error log, matching the 404 control in 5b |
| 7b | Stored logs since the deploy | pass | Observability query from 12:02:57Z, read at 12:05:48Z and again at 12:16:19Z: 27 events, last at 12:04:51Z, no 5xx, no failed invocation. The one error entry is the router's 404 from 5b. One event at 12:02:59Z came from the previous version (302). No traffic after the checks, so this says nothing about real use |
| 8a | Signed in: palette tools in the editor (spec #75) | not run | Needs a sign-in |
| 8b | Signed in: Stock import (paste, CSV, preview, apply), Swatch made and its catalog filter, Bulk actions (spec #76) | not run | Needs a sign-in; apply and Bulk actions write stock |
| 8c | A maximal 5 000-row Stock import | not run | Never run. The preflight checked the production query plan with `EXPLAIN` (not quadratic) |
| 8d | MCP tool calls with a connected client (input bounds, #98) | not run | Needs a token |
| 8e | Signed-in manual checks on staging before the merge | not run | Not reported to us whether the user did them |

## Rollback (not needed)

Code: `pnpm exec wrangler rollback d7a69596-30a6-4785-aa23-62d3876b656d` (runner: user, needs the user's yes). The old code does not use the new nullable column, so the database can stay as it is.

Data, only if rows were damaged: D1 time-travel bookmark taken about 11:20Z, before the merge, `00000126-00000000-0000513b-5d66ac42c174cb3dbfd530825e060f3a`. Restoring it drops every write made after it and removes migration 0005, so it also needs the code rollback.

## Follow-up

No issue is left open to close: `gh issue list --state open` returned none at the time of this record.

`develop` is ahead of `main` by #99 (MCP number bounds), which is not part of this release.

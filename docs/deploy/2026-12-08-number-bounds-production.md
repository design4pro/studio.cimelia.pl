# Deploy record: number bounds and stock integrity on production (main at 9434026)

Run: https://github.com/design4pro/studio.cimelia.pl/actions/runs/48069768406 (`deploy.yml`, push, `main`), merge commit `94340267c0e6681b161372747ce853d44a0f445d` of release PR #101 (develop into main, head `df3b930d59294a7ef29380424c303c15eb702109`), merged by the user 2026-12-08T13:24:13Z. Holds #99 (number bounds and an Item stock cap), #100 (three stock integrity gaps), #102 (Phase 6 deploy record) and #103 (wiki). No migration, config or secret change. Jobs `check / test`, `check / e2e`, `check / check`, `build`, `deploy-production`: success; `deploy-staging`, `release-pr`: skipped (expected on main). Read-only: the run log, signed-out HTTP requests, `wrangler deployments list`, `wrangler d1 migrations list`, `wrangler tail` and a Workers Observability query. No sign-in, no user data read, no data write.

Result: healthy for everything checked signed out. No rollback advised. **Signed-in flows are not verified**, and the changes in this release are in those flows.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1a | Tests in the run | pass | 127 test files, 4043 passed, 2 skipped; e2e 134 passed |
| 1b | Staged gate | pass | `parents=80488dd...,df3b930... onDevelop=true treeEqual=true stagingRun=48066258856`, `staged gate ok: production deploys the tree staging deployed` |
| 1c | Identity | pass | `identity ok: cimelia-inventory (production)` (twice) |
| 1d | Migrations in the run | pass | `migration guard ok: 0 pending`; `No migrations to apply!` |
| 1e | Worker version | pass | `Deployed cimelia-inventory version 4ec686b7-d26c-4897-9e4c-3473aeb413f7 at 100%` |
| 1f | Smoke check in the run | pass | `smoke ok: https://studio.cimelia.pl` |
| 2a | D1 migration state | pass | `wrangler d1 migrations list cimelia-inventory --remote`: `No migrations to apply!` |
| 3a | Active deployment | pass | `wrangler deployments list`: newest is 2026-12-08T13:43:46Z, 100% `4ec686b7`, message `9434026...` |
| 4a | `GET /` | pass | 302 to `/login` |
| 4b | `GET /login` | pass | 200 `text/html` |
| 4c | Static assets | pass | all 77 `/assets/*` files named in `/login` return 200 (76 js, 1 css) |
| 4d | `/.well-known/oauth-authorization-server/api/auth` | pass | 200 JSON; `issuer` = `https://studio.cimelia.pl/api/auth` |
| 4e | `/.well-known/oauth-protected-resource/mcp` | pass | 200 JSON; `resource` = `https://studio.cimelia.pl/mcp` |
| 4f | POST `/mcp` without a token | pass | 401 with `WWW-Authenticate: Bearer resource_metadata="https://studio.cimelia.pl/.well-known/oauth-protected-resource/mcp"` |
| 4g | `https://inventory.cimelia.pl/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 4h | `cimelia-inventory.design4pro.workers.dev/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 4i | POST `/logout` with a foreign `Origin` | pass | 403 |
| 4j | Bodiless POST `/logout` and DELETE `/mcp`, HTTP/1.1, 2, 3 | pass | 302 to `/login` and 401 on each; no 411 (HTTP/3 with Homebrew curl) |
| 5a | Live log tail | pass | two tails, about 15:42:50Z to 15:53:09Z. 14 events (15:42:59Z to 15:43:14Z, the checks above), all outcome `ok`, no exception, no error log, no 5xx. The second tail (15:43:39Z to 15:53:09Z) saw nothing |
| 5b | Stored logs since the deploy | pass | Observability query from 13:43:46Z, read at 15:43:29Z and again at 15:53:15Z: 18 events (4 from the run's smoke check, 14 from these checks), all on `4ec686b7`, all `ok`, no error entry, no 5xx. No other traffic reached the Worker, so this says nothing about real use |
| 6a | Signed in: number limits and the Item stock cap (#99) | not run | Needs a sign-in; writes stock |
| 6b | Signed in: removal stopping at zero, repair of an unreadable stock value, package size minimum and restock (#100) | not run | Needs a sign-in; writes stock |
| 6c | MCP tool calls with a connected client | not run | Needs a token |

## Rollback (not needed)

Code: `pnpm exec wrangler rollback 541becc7-539d-412c-80d5-2a83fe7a9813 --name cimelia-inventory` (previous production, main `80488dd`; needs the user's yes). This release has no migration, so the database stays as it is. The old code brings back the gaps that #99 and #100 close.

Data, only if rows were damaged: D1 time-travel bookmark read before the merge, `0000012e-00000000-0000513b-88a86701025bb38f4d8e8c31d144d31d`. Restoring it drops every write made after it and needs the user's yes.

## Follow-up

No issue to close: `gh issue list --state open` returned none, and #99, #100, #102 and #103 list no closing issue.

# Deploy record: Phase 3b (Photo to pattern, Reference image) on production (main at 4f7874c)

Run: https://github.com/design4pro/studio.cimelia.pl/actions/runs/47888756044 (`deploy.yml`, push, `main`), merge commit `4f7874c1f9c4ae5106045d7fa8b343a96f6bdbc0` of release PR #73 (develop into main), merged by the user 2026-12-07T18:16:51Z. Holds #71 (BeadBrush parity Phase 3b, spec #60, migration 0004) and docs #70, #72. Jobs `check / test`, `check / e2e`, `check / check`, `build`, `deploy-production`: success; `deploy-staging`, `release-pr`: skipped (expected on main). Read-only: the run log, signed-out HTTP requests, a signed-out browser load of `/login`, `wrangler deployments list`, `wrangler d1 migrations list`, two `SELECT`s on the schema and `d1_migrations`, `wrangler tail` and Workers Observability queries. No sign-in, no user data read, no write.

Result: healthy. No rollback advised.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1a | Staged gate | pass | `parents=86e2b74...,54ab4bf... onDevelop=true treeEqual=true stagingRun=47878016164`, `staged gate ok: production deploys the tree staging deployed` |
| 1b | Identity | pass | `identity ok: cimelia-inventory (production)` (before the migration step and before upload) |
| 1c | Migrations in the run | pass | `migration guard ok: 1 pending`, `0004_handy_baron_zemo.sql` applied |
| 1d | Worker version | pass | `Deployed cimelia-inventory version c266e716-b97e-4ea4-953f-b62a0788bbfc at 100%` |
| 2a | D1 migration state | pass | `wrangler d1 migrations list cimelia-inventory --remote`: `No migrations to apply!`; `d1_migrations` id 5 = `0004_handy_baron_zemo.sql`, applied 2026-12-07 18:28:19 |
| 2b | New column | pass | `pragma_table_info('design')`: `reference_image`, TEXT, nullable |
| 3a | Active deployment | pass | `wrangler deployments list`: 2026-12-07T18:28:31Z, 100% `c266e716`, message `4f7874c...`. Previous: `d016a9e7-1bdf-44af-88c4-0bde2cc9ceb2` (`86e2b74`) |
| 3b | Config | pass | `wrangler.jsonc` unchanged between `86e2b74` and `4f7874c` |
| 4a | `GET /` | pass | 302 to `/login` |
| 4b | `GET /login` | pass | 200 `text/html`; renders in a browser (Polish sign-in form), no console errors |
| 4c | Static assets | pass | all 71 `/assets/*` files named in `/login` and all 143 named in the route manifest return 200 |
| 4d | `/.well-known/oauth-authorization-server/api/auth` | pass | 200 JSON; `issuer` = `https://studio.cimelia.pl/api/auth` |
| 4e | `/.well-known/oauth-protected-resource/mcp` | pass | 200 JSON; `resource` = `https://studio.cimelia.pl/mcp` |
| 4f | POST `/mcp` without a token | pass | 401 with `WWW-Authenticate: Bearer resource_metadata="https://studio.cimelia.pl/.well-known/oauth-protected-resource/mcp"` |
| 4g | `https://inventory.cimelia.pl/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 4h | `cimelia-inventory.design4pro.workers.dev/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 5a | New routes in the build | pass | the route manifest names `designs/:id/reference-image`, `.../placement`, `designs/:id/candidates`, `designs/candidates` |
| 5b | Photo pattern worker asset | pass | `/assets/photo-pattern.worker-CcnmsPCe.js`: 200 `text/javascript` (fetched, not executed) |
| 5c | New routes, signed out | pass | POST and DELETE on `/designs/smoke-check/reference-image` and `/placement`, GET on both candidates routes: 302 to `/login?next=...`; control `/designs/smoke-check/nope`: 404 |
| 5d | Body limits, signed out | pass | `reference-image`: 70 KiB and exactly 5 MiB + 64 KiB pass the cap (302), one byte more 413; 70 KiB to `/placement`, to `reference-image/` (trailing slash) and to `/designs/new`: 413 |
| 5e | Origin check | pass | POST and DELETE with a foreign `Origin` on both new write routes: 403 |
| 6a | Bodiless POST `/logout`, HTTP/1.1, 2, 3 | pass | 302 to `/login` on each; no 411 |
| 6b | Bodiless DELETE `/mcp`, HTTP/1.1, 2, 3 | pass | 401 on each; no 411 (HTTP/3 with Homebrew curl) |
| 7a | Live log tail | pass | 2026-12-07T18:52:51Z to 18:56:11Z, with checks 4 to 6 repeated inside it: 33 events, all outcome `ok`, all version `c266e716`, no exception, no 5xx. One error log: `No route matches URL "/designs/smoke-check/nope"`, from 5c. An earlier tail attempt used the wrong Worker name and captured nothing |
| 7b | Stored logs since the deploy | pass | Observability query 18:28:31Z to 19:01:26Z (second read, 13 minutes after the first), 78 of 78 events: no 5xx, no exception outcome. The two error logs are the 404 from 5c. Three events carry the previous version: two at 18:28:33Z (rollover) and one `POST /mcp` stream held open for 3 h 51 min, logged `canceled` at 19:00:37Z when it closed; the same client's next `POST /mcp` got 200 on `c266e716` |
| 8a | iPhone probes and speed (#69) | pass (reported) | The user reported "pass" in chat on 2026-12-07, before the release; device and iOS version not recorded. Not observed by us |
| 8b | Signed in on production: Reference image add, place, replace, remove; Photo to pattern; saving to R2 | not run | Needs a sign-in |

Rollback (not needed; needs the user's yes): `pnpm exec wrangler rollback d016a9e7-1bdf-44af-88c4-0bde2cc9ceb2` (runner: user). It rolls back code only. Migration 0004 stays: it adds one nullable column, which the previous code does not read. D1 Time Travel bookmark read before the merge: `000000fc-00000000-0000513a-391b08b0c030a9ac83f91e92dc331c7d` (restoring it would drop every later write; not part of a code rollback).

## Follow-up (not run)

B2, runner `matt`, needs the user's yes: close the release's issues, since closing keywords do not fire on PRs into `develop`. PR #71 lists spec #60 and tickets #61 to #68; #69 is the iPhone check in 8a. All were open at the time of this record.

```bash
for n in 61 62 63 64 65 66 67 68 69 60; do gh issue close "$n" --repo design4pro/studio.cimelia.pl; done
```

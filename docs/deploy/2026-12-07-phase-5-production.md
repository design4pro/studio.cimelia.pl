# Deploy record: Phase 5 (Design file, Print page, Share image) on production (main at 50f31b1)

Run: https://github.com/design4pro/studio.cimelia.pl/actions/runs/47791010256 (`deploy.yml`, push, `main`), merge commit `50f31b1eb6f175d1f1c2fba3d9291bd84ac2abf7` of release PR #55 (develop into main), merged by the user 2026-12-07T09:32:26Z. Holds #54 (Phase 4 record), #56 (BeadBrush parity Phase 5, spec #42) and #57 (CI split). Jobs `check / test`, `check / e2e`, `check / check`, `build`, `deploy-production`: success; `deploy-staging`, `release-pr`: skipped (expected on main). Read-only: the run log, signed-out HTTP requests, `wrangler deployments list`, `wrangler d1 migrations list`, `wrangler tail` and a Workers Observability query. No sign-in, no user data read, no write.

Result: healthy. No rollback advised.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1a | Staged gate | pass | `parents=d19d74e...,26273c1... onDevelop=true treeEqual=true stagingRun=47779251321`, `staged gate ok: production deploys the tree staging deployed` |
| 1b | Identity | pass | `identity ok: cimelia-inventory (production)` (before the migration step and before upload) |
| 1c | Migrations in the run | pass | `migration guard ok: 0 pending`, `No migrations to apply!` |
| 1d | Worker version | pass | `Deployed cimelia-inventory version f4019a94-2ccf-4bcb-adfb-600c33782a47 at 100%` |
| 2a | D1 migration state | pass | `wrangler d1 migrations list cimelia-inventory --remote`: `No migrations to apply!` |
| 3a | Active deployment | pass | `wrangler deployments list`: 2026-12-07T09:42:35Z, 100% `f4019a94`, message `50f31b1...`. Previous: `d10f8b8e-587c-4e5b-a6a7-0e62183068a9` (`d19d74e`) |
| 4a | `GET /` | pass | 302 to `/login` |
| 4b | `GET /login` | pass | 200 `text/html` |
| 4c | Static assets | pass | all 71 `/assets/*` files named in `/login` return 200 (70 js, 1 css) |
| 4d | `/.well-known/oauth-authorization-server/api/auth` | pass | 200 JSON; `issuer` = `https://studio.cimelia.pl/api/auth` |
| 4e | `/.well-known/oauth-protected-resource/mcp` | pass | 200 JSON; `resource` = `https://studio.cimelia.pl/mcp` |
| 4f | POST `/mcp` without a token | pass | 401 with `WWW-Authenticate: Bearer resource_metadata="https://studio.cimelia.pl/.well-known/oauth-protected-resource/mcp"` |
| 4g | `https://inventory.cimelia.pl/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 4h | `cimelia-inventory.design4pro.workers.dev/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 5a | New routes in the build | pass | the route manifest served by `/login` names `designs/:id/print`, `designs/:id/export`, `designs/import` |
| 5b | New routes, signed out | pass | GET `/designs/smoke-check/print` and `/export`: 302 to `/login`; POST `/designs/import` with `{}`: 302 to `/login?next=%2Fdesigns%2Fimport`; control `/designs/smoke-check/nope`: 404 |
| 5c | Body limits, signed out | pass | `/designs/import`: 70 KiB passes the cap (302), 129 KiB 413; `/designs/new` 70 KiB 413; POST with a foreign `Origin` 403 |
| 6a | Bodiless POST `/logout`, HTTP/1.1, 2, 3 | pass | 302 to `/login` on each; no 411 |
| 6b | Bodiless DELETE `/mcp`, HTTP/1.1, 2, 3 | pass | 401 on each; no 411 (HTTP/3 with Homebrew curl) |
| 7a | Live log tail | pass | 2026-12-07T09:56:51Z to 10:00:11Z, 24 events, all outcome `ok`, no exception, no 5xx. One error log: `No route matches URL "/designs/smoke-check/nope"`, from check 5b |
| 7b | Stored logs since the deploy | pass | Observability query 09:42:35Z to 10:08:09Z (second read, about 10 minutes after the first): 32 events, only version `f4019a94`, no 5xx, no failed invocation; the one error is the same 404 from 5b. Last event 09:57:21Z, so this says little about real use |
| 8a | Signed in: Print page, Share image, Design file export and import on production | not run | Needs a sign-in |
| 8b | Signed-in manual checks on staging before the merge | not run | Not reported to us whether the user did them |

Rollback (not needed; code only, no migration in this release; needs the user's yes): `pnpm exec wrangler rollback d10f8b8e-587c-4e5b-a6a7-0e62183068a9` (runner: user).

## Follow-up (not run)

B2, runner `matt`, needs the user's yes: close the release's issues, since closing keywords do not fire on PRs into `develop`. PR #56 lists spec #42 and tickets #43 to #49, all open at the time of this record.

```bash
for n in 43 44 45 46 47 48 49 42; do gh issue close "$n" --repo design4pro/studio.cimelia.pl; done
```

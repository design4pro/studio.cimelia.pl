# Deploy record: Phase 4 (Bead Mode) on production (main at d19d74e)

Run: https://github.com/design4pro/studio.cimelia.pl/actions/runs/47697557133 (`deploy.yml`, push, `main`), merge commit `d19d74eaabfece7eb85c67b73cd8f31fd64692e4` of release PR #53 (develop into main). Jobs `check / check`, `build`, `deploy-production`: success; `deploy-staging`, `release-pr`: skipped (expected on main). Read-only: the run log, plain HTTP requests, `wrangler deployments list`, `wrangler d1 migrations list` and one schema-only `wrangler d1 execute` SELECT. No sign-in, no user rows, no write.

Earlier attempt: run `47694883156` for squash commit `1e4330b` (PR #50). `check` and `build` passed; `deploy-production` failed in step `staged gate` before any write: `staged gate: HEAD must be a merge commit with exactly 2 parents, has 1` (`gate facts: parents=e4da9dc... onDevelop=false treeEqual=false stagingRun=none`). No migration, upload or deploy ran. The Worker stayed on `96b2fc38`.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1a | Staged gate | pass | `parents=1e4330b255d385c42957d2c2f4a42a0a411eb498,7f93b0fe63a39272e6bd93ed79813f2db000e282 onDevelop=true treeEqual=true stagingRun=47692584443`, then `staged gate ok: production deploys the tree staging deployed` |
| 1b | Identity | pass | `identity ok: cimelia-inventory (production)` (twice) |
| 1c | Migration guard | pass | `migration guard ok: 1 pending; protected parents: bead, category, design, item, location, oauth_client, oauth_refresh_token, oauth_resource, session, user` |
| 1d | Migration applied in the run | pass | `0003_quiet_morlun.sql ✅` from `wrangler d1 migrations apply ... --remote --env production` |
| 1e | Worker version | pass | `Deployed cimelia-inventory version d10f8b8e-587c-4e5b-a6a7-0e62183068a9 at 100%` |
| 2a | D1 migration state | pass | `wrangler d1 migrations list cimelia-inventory --remote`: `No migrations to apply!`; `d1_migrations` has `0003_quiet_morlun.sql` |
| 2b | Schema objects exist | pass | `sqlite_master`/`pragma_table_info` only: tables `design_deduction`, `shopping_item`; column `design.tracker_state` |
| 3a | Active deployment | pass | `wrangler deployments list`: latest 2026-12-06T20:39:56Z, `(100%) d10f8b8e-587c-4e5b-a6a7-0e62183068a9`, message `d19d74e...`. Previous: `(100%) 96b2fc38-f5dd-4c59-97de-168ec29f4fa4` (14:08Z, message `e4da9dc...`) |
| 4a | `GET /` | pass | 302 to `/login` |
| 4b | `GET /login` | pass | 200 `text/html` |
| 4c | Static assets | pass | 6 of 6 `/assets/*.js` linked from `/login` return 200 `text/javascript` |
| 4d | `/.well-known/oauth-authorization-server/api/auth` | pass | 200 JSON; `issuer` = `https://studio.cimelia.pl/api/auth` |
| 4e | `/.well-known/oauth-protected-resource/mcp` | pass | 200 JSON; `resource` = `https://studio.cimelia.pl/mcp` |
| 4f | POST `/mcp` without a token | pass | 401 with `WWW-Authenticate: Bearer resource_metadata="https://studio.cimelia.pl/.well-known/oauth-protected-resource/mcp"` |
| 4g | `https://inventory.cimelia.pl/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 4h | `cimelia-inventory.design4pro.workers.dev/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 5 | Worker logs for 2 minutes | not run | Not in the brief's scope; no 5xx seen in any request above |
| 6 | Bodiless POST `/logout` and DELETE `/mcp` over HTTP/1.1, 2, 3 (no 411) | not run | Applies after a change to `workers/app.ts` or `body-limit.ts`; not part of this brief |

Rollback (not needed; for the user, code only, D1 is not rolled back and 0003 only adds tables and a column): `pnpm exec wrangler rollback 96b2fc38-f5dd-4c59-97de-168ec29f4fa4` (runner: user).

Notes
- Wrangler `deployments list` shows the previous deployment as created 14:08:39Z for `e4da9dc` (the Phase 3 / earlier release); the run's own log gives `PREV: 96b2fc38-...`, which matches.
- Open follow-up after a release to `main`: close the issues the release PRs list (`gh issue close <n>`), since closing keywords do not fire on PRs into `develop`. Not prepared here: the issue numbers were not in the brief.

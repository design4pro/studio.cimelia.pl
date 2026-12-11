# Deploy record: Design 3D view and tablet sidebar fix on production (main at 3320e32)

Run: https://github.com/design4pro/studio.cimelia.pl/actions/runs/48587041716 (`deploy.yml`, push, `main`), merge commit `3320e32d671fc41d0af3f20e031b81d18c79f535` of release PR #218 (head `5bfe76edf395387b4fdde7fc067e00d3c8a1c8ae`), merged 2026-12-10T15:59:29Z. Worker version `0455a566-621c-454c-a8b4-4a5a08cdcc65`, deployed 16:08:54Z.

Previous production version: `082f69d1-5aab-483a-a73c-d7a4a8d75ad1` (main `1eb5a05`).

Ships the Design 3D view (spec #201, PR #221) and the tablet sidebar fix (PR #215), plus tooling and docs: 54 commits, 58 files. No migrations. `wrangler.jsonc`, `workers/` and `app/server/body-limit.ts` are unchanged since `1eb5a05`. `.github/workflows/ci.yml` changed (CI now fails when lint warnings rise above 132).

Checks were read-only: the run log, signed-out HTTP requests, one browser load of `/login`, `wrangler deployments list`, `wrangler d1 migrations list --remote`, `wrangler tail`, one Workers Observability query and `gh` reads. No sign-in, no user data read, no data write.

Result: healthy for everything checked signed out. No rollback advised. Signed-in flows were not checked on production.

## Checks

| # | Check | Result | Evidence |
|---|---|---|---|
| 1a | Run conclusion | pass | `success`; `headSha` = `3320e32...` = `main` = PR #218 merge commit |
| 1b | Tests in the run | pass | 160 test files, 5224 passed, 2 skipped; e2e 245 passed (62, 61, 61, 61) |
| 1c | 3D bundle budget | pass | `bead-3d.client` 19.9 kB gzip (budget 30 kB); `design-3d.client` 19.6 kB gzip (budget 35 kB) |
| 1d | Staged gate and identity | pass | `staged gate ok: production deploys the tree staging deployed`; `identity ok: cimelia-inventory (production)` |
| 1e | Migrations in the run | pass | `migration guard ok: 0 pending` |
| 1f | Worker version | pass | `Deployed cimelia-inventory version 0455a566-621c-454c-a8b4-4a5a08cdcc65 at 100%` |
| 1g | Smoke check in the run | pass | `smoke ok: https://studio.cimelia.pl` |
| 2a | D1 migration state | pass | `No migrations to apply!` |
| 3a | Active deployment | pass | 2026-12-10T16:08:54Z, 100% `0455a566`, message `3320e32...` |
| 4a | `GET /` | pass | 302 to `/login` |
| 4b | `GET /login` | pass | 200 `text/html` with the sign-in `<form>`; renders in a browser, no console errors or warnings |
| 4c | `/.well-known/oauth-authorization-server/api/auth` | pass | 200 JSON; `issuer` = `https://studio.cimelia.pl/api/auth` |
| 4d | POST `/mcp` without a token | pass | 401 with `WWW-Authenticate: Bearer resource_metadata="https://studio.cimelia.pl/.well-known/oauth-protected-resource/mcp"` |
| 4e | `https://inventory.cimelia.pl/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 4f | `cimelia-inventory.design4pro.workers.dev/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 4g | Design 3D lazy chunk is served | pass | `/assets/design-3d.client-SxuRIBUW.js`: 200 `text/javascript` |
| 4h | 411 matrix (bodiless POST `/logout`, DELETE `/mcp`, HTTP/1.1, 2, 3) | not run | Not applicable: `workers/app.ts` and `app/server/body-limit.ts` unchanged |
| 5a | Live log tail | pass | 16:10:11Z to 16:12:41Z: 10 events, all on `0455a566`, all `ok`, 0 exceptions, 0 logs, no 5xx |
| 5b | Workers Logs, second read | pass | 16:08:55Z to 16:21:09Z: 16 events, all `ok`, no 5xx, no error-level event (2 were still served by `082f69d1`). No event after 16:10:31Z, so this says nothing about real use |
| 6a | Signed in on production: Design 3D view (Flat, Worn, camera, Finishes) | not run | Needs a sign-in. The user checked the 3D view on a real tablet before the release; no frame-rate figure recorded (#213) |
| 6b | Signed in on production: sidebar state and collapsed rail on a tablet | not run | Needs a sign-in |

## Rollback (not needed)

**This command has not been run.** Run by the user (needs their yes), from the repo root:

```sh
env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler rollback 082f69d1-5aab-483a-a73c-d7a4a8d75ad1 --env production --message "<why>" --env-file /dev/null
```

The rollback is code only; this release has no migrations. After a rollback, close or reload open editor tabs.

## Follow-up

Leftover check: PR #218 and the PRs into `develop` it carries (#215 to #217, #219 to #224) list no closing issue. Spec #201 and tickets #202 to #213 are closed with no unticked box. Nothing this release carries is still open.

Open issues, neither carried by this release:

- #152 (threads and cone ending in the preview): 7 boxes unticked; stays open.
- #130 (limit abuse of open signup): stays open.

Closed earlier with one box still unticked: #150 (tablet frame rate), #170 and #184 (real-tablet check of the Bead 3D view).

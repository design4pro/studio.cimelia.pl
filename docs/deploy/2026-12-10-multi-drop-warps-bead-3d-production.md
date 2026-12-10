# Deploy record: multi-drop, loom Warps and Cone ending, Bead 3D view on production (main at 1eb5a05)

Run: https://github.com/design4pro/studio.cimelia.pl/actions/runs/48508008422 (`deploy.yml`, push, `main`), merge commit `1eb5a05b79badd41446d1b7a06d53e3cec2e73ce` of release PR #197, merged by the user 2026-12-10T08:47:35Z. First production deploy since `b03e4e3`, so it also ships what release PRs #159 (2- and 3-drop, Fringe) and #189 (loom Warps, Cone ending, Design file version 3) merged but never deployed, plus the Bead 3D view (122 commits, 196 files since `b03e4e3`). Migrations `0007_flawless_shadowcat` and `0008_amused_doorman`. `wrangler.jsonc`, `workers/app.ts` and `app/server/body-limit.ts` unchanged. Checks were read-only: the run log, signed-out HTTP requests, `wrangler deployments list`, `wrangler d1 migrations list --remote`, one schema query, `wrangler tail` and `gh` reads. No sign-in, no user data read, no data write.

Result: healthy for everything checked signed out. No rollback advised. **Signed-in flows are not verified.**

## Earlier failed runs

- [48403928216](https://github.com/design4pro/studio.cimelia.pl/actions/runs/48403928216) (`2686bfe`, PR #159): `e2e (4)` failed installing Playwright's system packages (apt could not locate font packages, exit 100; likely a transient runner problem). Build and deploy skipped, nothing applied.
- [48494419946](https://github.com/design4pro/studio.cimelia.pl/actions/runs/48494419946) (`7add88a`, PR #189): staged gate refused a commit with 1 parent (the release PR was not merged with a merge commit). Stopped before any Cloudflare step, nothing applied.

## Checks

| # | Check | Result | Evidence |
|---|---|---|---|
| 1a | Run conclusion | pass | `success`; `headSha` = `1eb5a05...` = `origin/main` = PR #197 merge commit |
| 1b | Tests in the run | pass | 156 test files, 5144 passed, 2 skipped; e2e 213 passed (54, 53, 53, 53) |
| 1c | Staged gate | pass | parents `7add88a`, `c1f68c8`; staging run 48503209584; `staged gate ok` |
| 1d | Identity | pass | `identity ok: cimelia-inventory (production)` (twice) |
| 1e | Migrations in the run | pass | `migration guard ok: 2 pending`; `0007` and `0008` both applied |
| 1f | Worker version | pass | `Deployed cimelia-inventory version 082f69d1-5aab-483a-a73c-d7a4a8d75ad1 at 100%` |
| 1g | Smoke check in the run | pass | `smoke ok: https://studio.cimelia.pl` |
| 2a | D1 migration state | pass | `wrangler d1 migrations list cimelia-inventory --remote`: `No migrations to apply!` |
| 2b | New columns | pass | all 5 present on `design` (`drop`, `fringe_rows`, `loom_ending`, `warp_shown`, `warp_hex`) |
| 3a | Active deployment | pass | 2026-12-10T08:56:27Z, 100% `082f69d1`, message `1eb5a05...` |
| 4a | `GET /` | pass | 302 to `/login` |
| 4b | `GET /login` | pass | 200 `text/html`; HTML holds the sign-in `<form>` (no browser load) |
| 4c | `/.well-known/oauth-authorization-server/api/auth` | pass | 200 JSON; `issuer` = `https://studio.cimelia.pl/api/auth` |
| 4d | POST `/mcp` without a token | pass | 401 with `WWW-Authenticate: Bearer resource_metadata=...` |
| 4e | `https://inventory.cimelia.pl/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 4f | `cimelia-inventory.design4pro.workers.dev/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 4g | 411 matrix (bodiless POST `/logout`, DELETE `/mcp`) | not run | Not applicable: `workers/app.ts` and `app/server/body-limit.ts` unchanged |
| 5a | Live log tail, first read | pass | 2026-12-10, about 08:57:40Z to 08:59:48Z: 13 events, all on `082f69d1`, all `ok`, 0 exceptions, 0 logs, no 5xx |
| 5b | Live log tail, second read | pass | 09:07:35Z to 09:16:35Z: no events; the tail connection dropped at least once and reconnected, so coverage may have gaps |
| 5c | Workers invocation analytics, 08:56:27Z to 09:17:00Z | pass | 22 requests on `082f69d1`, all `success`, 0 errors (1 more, also `success`, on the previous version) |
| 6a | Signed in: open and save an existing Design | not run | Needs a sign-in; writes data |
| 6b | Signed in: 2- or 3-drop and Fringe | not run | Needs a sign-in; writes data |
| 6c | Signed in: loom Warps and Cone ending | not run | Needs a sign-in; writes data |
| 6d | Signed in: Bead 3D view | not run | Needs a sign-in |

## Rollback (not needed)

Code only; D1 is not rolled back. The added columns have defaults or are nullable, so the previous Worker can run against them, but it ignores them: a Design saved with a Drop count, Fringe, Warps or Cone ending would be shown without them. Run by the user (needs their yes):

`pnpm exec wrangler rollback 91873ea9-8419-43a6-9f61-7981e832438a --env production` (previous production, main `b03e4e3`).

## Follow-up

Leftover check: PRs #197, #189 and #159 list no closing issue, and no issue number in their titles or bodies is still open. Open on the tracker and not listed by these PRs: #130, #152, #201, #206, #207, #209 to #213. Nothing closed by this record.

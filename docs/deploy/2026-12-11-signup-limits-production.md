# Deploy record: closed signup, rate limit and per-user caps on production (main at 3e62167)

Run: https://github.com/design4pro/studio.cimelia.pl/actions/runs/48830369603 (`deploy.yml`, push, `main`), merge commit `3e62167ed685ad673fa08c4423478885f517eb09` of release PR #236 (develop into main, head `81c1908`), merged by the user 2026-12-11T16:55:02Z. Worker version `c34d6557-a9ab-485d-94b4-c24db0462162`, deployed 17:02:24Z.

Previous production version (rollback target): `d13f0308-9c92-4846-913d-269dfcc65ae2` (commit `ab80e62`, deployed 11:03:49Z the same day).

Ships: PR #232 (spec #130, tickets #228, #229, #230: signup closed behind `SIGNUP_OPEN`, D1 rate limit, per-user caps, control characters stripped from Item brand and code; ADR 0015), #235 (retro and wiki), #237 (agent change gate script, spec #231) and #238 (its retro and wiki). The preflight head was `0a83238`; the commits added after it are #237 and #238 (agent scripts, docs and `.gitignore`).

Migration applied by this run: `0009_tranquil_goliath.sql` at 17:01:57Z. It creates the table `rate_limit` and a unique index on `key`. No existing table changes. D1 Time Travel bookmark taken before it: `0000016c-00000000-0000513e-19788e919cb45aed831f914a025ed999`.

`wrangler.jsonc`, `workers/` and `app/server/body-limit.ts` are unchanged since `ab80e62`. In the deploy pipeline, `.github/scripts/wrangler-config-check.mjs` now refuses a built config whose vars hold `SIGNUP_OPEN` or `AUTH_RATE_LIMIT`; `vite.config.ts` changed too.

Checks were read-only: the run log, signed-out HTTP requests, a browser load of `/login` and `/signup`, `wrangler deployments status` and `list`, `wrangler versions view` (binding names and types), `wrangler d1 migrations list --remote`, three `SELECT` queries (0 rows written), `wrangler tail`, Workers Observability queries and `gh` reads. No sign-in or sign-up attempt, no user data read, no data write.

Result: healthy for everything checked signed out. No rollback advised. **Sign-in, the rate limit and the caps were not exercised on production.**

## Deploy run

| Check | Result | Evidence |
|---|---|---|
| Run's `headSha` is the merge commit | pass | `3e62167` |
| `main` still points at the merge commit | pass | `gh api .../commits/main` at 17:12Z |
| All jobs of the run | pass | tests, 4 e2e shards, check, build, deploy-production succeeded; deploy-staging and release-pr skipped, as expected on `main` |
| Production gets the tree staging deployed | pass | `staged gate ok`, staging run 48823655345 |
| Migration guard and apply | pass | 1 pending, `0009` applied |
| Smoke check inside the run | pass | `smoke ok: https://studio.cimelia.pl` |

## Production state

| Check | Result | Evidence |
|---|---|---|
| Deployed version | pass | `c34d6557` at 100%, message `3e62167`. At 17:04Z `deployments status` showed it while `deployments list` did not yet; the list showed it at 17:12Z |
| No pending migration | pass | `No migrations to apply!`; `d1_migrations` id 10 is `0009_tranquil_goliath.sql` |
| `rate_limit` table and unique index | pass | `sqlite_master` matches the migration; 0 rows at 17:04Z |
| Bindings of the version | pass | `DB`, `IMAGES`, `APP_ENV`, `BETTER_AUTH_URL`, `AUTH_EXTRA_ORIGINS`, `REDIRECT_HOSTS`, `BETTER_AUTH_SECRET`; no `SIGNUP_OPEN`, no `AUTH_RATE_LIMIT` |

## Smoke checks (17:04Z)

| Check | Result | Evidence |
|---|---|---|
| `GET /` | pass | 302 to `/login` |
| `/login` renders | pass | 200, form shown in a browser, no console errors, no link to `/signup` in the HTML |
| `/signup` says signup is closed | pass | 200, no form or input; "Signup is closed" (en), "Rejestracja jest zamknięta" (pl); no console errors |
| `/.well-known/oauth-authorization-server/api/auth` | pass | JSON, `issuer` = `https://studio.cimelia.pl/api/auth` |
| `/.well-known/oauth-protected-resource/mcp` | pass | 200, resource `https://studio.cimelia.pl/mcp` |
| `POST /mcp` without a token | pass | 401 with `WWW-Authenticate: Bearer resource_metadata=...` |
| `https://inventory.cimelia.pl/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| `https://cimelia-inventory.design4pro.workers.dev/x?a=1` | pass | 308 to the same path and query on studio |
| `/favicon.ico` | pass | 200 |
| Bodiless POST `/logout` and DELETE `/mcp` over HTTP/1.1, 2, 3 | not run | `workers/app.ts` and `app/server/body-limit.ts` unchanged |

## Logs

| Check | Result | Evidence |
|---|---|---|
| `wrangler tail`, 17:04:19Z to 17:07:19Z | pass | 12 events, all `ok`, no exception, no error log, all on `c34d6557`; the traffic seen matches these checks |
| `wrangler tail`, about 17:05 to 17:12Z and about 17:13 to 17:16Z | pass | no events |
| Workers Observability, 17:02:24Z onward | pass | read at 17:05Z, 17:12Z and 17:16Z: 16 invocations up to 17:16:18Z, all `ok`, statuses 200, 302, 308 and 401, no 5xx and no error-level event |

## Staging checks (run by the user, not repeated here)

In a signed-in browser on 2026-12-11, as reported by the user: signup answered `400 EMAIL_PASSWORD_SIGN_UP_DISABLED`; four sign-ins answered `401, 401, 401, 429`; four sign-ins with a forged `cf-connecting-ip` header answered `403, 403, 403, 403`.

ADR 0015 expected the forged-header test to refuse the 4th request. All four were refused with 403, so the forged values did not get past the limit, but which layer sent the 403 was not established. The ADR still marks the header replacement as unverified.

## Not verified on production

| Check | Result | Why |
|---|---|---|
| `POST` signup is refused | not run | a record run makes no sign-up attempt |
| Existing account signs in | not run | needs the user's login |
| Rate limit answers 429 and writes `rate_limit` rows | not run | needs sign-in attempts |
| Forged `cf-connecting-ip` | not run | same |
| OAuth client registration limit (5 per minute) | not run | it would store client rows |
| Per-user caps, Item brand and code stripping | not run | need signed-in writes |
| MCP with a token | not run | needs an authorised client |

## Rollback

Not advised. If needed (runner: the user): `pnpm exec wrangler rollback d13f0308-9c92-4846-913d-269dfcc65ae2 --env production`.

Rolling back **reopens signup to anyone** and removes the rate limit and the caps. The `rate_limit` table can stay: the old code does not read it, so no D1 restore is needed. A Time Travel restore to the bookmark above would also discard every write made since the deploy.

## Issues after the release

PR #236 lists no closing issues. #130, #228, #229 and #230 are closed with every box ticked. #231 stays open: the capped probe box (whether `--max-budget-usd` stops a run) and the real gate run box are unticked. Follow-ups #233 and #234 stay open. The last comment on #130 still says "Not yet released to production".

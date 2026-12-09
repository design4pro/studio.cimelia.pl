# Deploy record: Design size cap on production (main at e700077)

Run: https://github.com/design4pro/studio.cimelia.pl/actions/runs/48263731854 (`deploy.yml`, push, `main`), merge commit `e700077c0bdbab925f1f58155a7a5734c9dcead5` of release PR #124 (develop into main), merged by the user 2026-12-09T08:44:20Z. Holds #129 (Design size cap, issue #119, `docs/adr/0009-design-size-cap.md`: 256 KiB per Design, `too_large` answers 413, control characters stripped from Bead name, brand and code, Bead matching by the stripped text) plus docs, wiki and agent-definition files (18 commits, 50 files since `0bca856`). No migration. No change to `wrangler.jsonc`, `.github/`, `package.json`, `workers/` or `app/server/body-limit.ts` (`git diff 0bca856..e700077` over those paths is empty). Jobs `check / test`, `check / e2e (1-4)`, `check / check`, `build`, `deploy-production`: success; `deploy-staging`, `release-pr`: skipped (expected on main). Read-only: the run log, signed-out HTTP requests, `wrangler deployments list`, `wrangler d1 migrations list --remote`, `wrangler tail` and `gh` reads. No sign-in, no user data read, no data write.

Result: healthy for everything checked signed out. No rollback advised. **Signed-in flows are not verified.**

| # | Check | Result | Evidence |
|---|---|---|---|
| 1a | Run conclusion | pass | `completed` / `success`; `headSha` = `e700077c0bdbab925f1f58155a7a5734c9dcead5` = `origin/main` = PR #124 merge commit |
| 1b | Tests in the run | pass | 132 test files, 4271 passed, 2 skipped; e2e 149 passed (38, 37, 37, 37) |
| 1c | Staged gate | pass | `staged gate ok: production deploys the tree staging deployed` |
| 1d | Identity | pass | `identity ok: cimelia-inventory (production)` (twice) |
| 1e | Migration in the run | pass | `migration guard ok: 0 pending` |
| 1f | Worker version | pass | `Deployed cimelia-inventory version 176b6539-3d4a-4620-bf79-376dec6b3175 at 100%`; step `deployed` success |
| 1g | Smoke check in the run | pass | `smoke ok: https://studio.cimelia.pl` |
| 2a | D1 migration state | pass | `wrangler d1 migrations list cimelia-inventory --remote`: `No migrations to apply!` |
| 3a | Active deployment | pass | newest 2026-12-09T08:50:50Z, 100% `176b6539`, message `e700077...` |
| 3b | Deployment history | pass | `dc36f617` (2026-12-08T21:07, `0bca856`), then "Rollback" to `dc36f617` at 2026-12-09T08:40:25Z (the user's no-op rollback, same version, by r.wolak@design4.pro), then `176b6539` at 08:50:50Z. Reads sensibly |
| 4a | `GET /` | pass | 302 to `/login` |
| 4b | `GET /login` | pass | 200 `text/html`; HTML holds the sign-in `<form>` (no browser load this time) |
| 4c | `/.well-known/oauth-authorization-server/api/auth` | pass | JSON; `issuer` = `https://studio.cimelia.pl/api/auth` |
| 4d | POST `/mcp` without a token | pass | 401 with `WWW-Authenticate: Bearer resource_metadata="https://studio.cimelia.pl/.well-known/oauth-protected-resource/mcp"` |
| 4e | `https://inventory.cimelia.pl/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 4f | `cimelia-inventory.design4pro.workers.dev/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 4g | 411 matrix (bodiless POST `/logout`, DELETE `/mcp`, HTTP/1.1, 2, 3) | not run | Not applicable: `workers/app.ts` and `app/server/body-limit.ts` unchanged in this release |
| 5a | Live log tail | pass | `wrangler tail` 09:02:28Z to 09:04:35Z and 09:04:39Z to 09:06:40Z (about 4 minutes): only events from these checks, all on `176b6539`, all `ok`, 0 exceptions, 0 logs, no 5xx (the 401 on `/mcp` is expected). No real user traffic seen, so this says nothing about real use |
| 6a | Signed in: open and save a Design | not run | Needs a sign-in; writes data |
| 6b | Signed in: Colourways add, switch, delete | not run | Needs a sign-in; writes data |
| 6c | Signed in: a Design with real Beads | not run | Needs a sign-in |
| 6d | Signed in: duplicate a Design | not run | Needs a sign-in; writes data |
| 6e | Signed in: rename an old Bead in the catalog (matching by stripped text) | not run | Needs a sign-in; writes data |
| 6f | A Design save near 256 KiB (413 `too_large`) | not run | Needs a sign-in; writes data |

## Rollback (not needed)

Code only, no schema change in this release, so a rollback is clean. Run by the user (needs their yes):

`pnpm exec wrangler rollback dc36f617-7c37-4290-a889-8f549bc9de22 --name cimelia-inventory` (previous production, main `0bca856`).

Control characters stripped by the new code stay stripped in saved data; the old Worker does not re-add them. After any rollback, close or reload open editor tabs.

## Follow-up

Leftover check: PR #124 lists no closing issue (GitHub keywords do not fire for a PR into `main` from these). #119 is already closed (2026-12-09T08:28:23Z) with every box ticked; PR #129 merged into `develop` 08:28:01Z. The only open issue is #130 (limit abuse of open signup: verification, rate limits, caps on Beads, Items, Stock movements and images); it has no unticked box and stays open. Nothing for Matt to close.

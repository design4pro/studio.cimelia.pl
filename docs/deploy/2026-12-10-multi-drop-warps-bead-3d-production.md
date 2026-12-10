# Deploy record: multi-drop, loom Warps and Cone ending, Bead 3D view on production (main at 1eb5a05)

Run: https://github.com/design4pro/studio.cimelia.pl/actions/runs/48508008422 (`deploy.yml`, push, `main`), merge commit `1eb5a05b79badd41446d1b7a06d53e3cec2e73ce` of release PR #197 (develop into main), merged by the user 2026-12-10T08:47:35Z. Worker version `082f69d1-5aab-483a-a73c-d7a4a8d75ad1`, deployed 08:56:27Z.

The previous successful production deploy was `b03e4e3` (version `91873ea9-8419-43a6-9f61-7981e832438a`). So this run also ships what release PRs #159 (2- and 3-drop, Fringe) and #189 (loom Warps, Cone ending, Design file version 3) merged but never deployed, plus the Bead 3D view: 122 commits, 196 files since `b03e4e3`. Main contents: Ruler and centre-guide toggles (#160), Palette row preview popover (#161), Drop count, Start methods and brick Fringe (#162), drop thumbnails (#168), loom Warps and Cone ending (#169, #186, #187, #190), Bead 3D view with OGL (#185, #192), e2e shard timeout (#167), merge script and agent docs.

Migrations applied by this run: `0007_flawless_shadowcat.sql` (`design.drop`, `design.fringe_rows`) and `0008_amused_doorman.sql` (`design.loom_ending`, `design.warp_shown`, `design.warp_hex`). All are `ADD COLUMN`, each `NOT NULL` one with a default, `warp_hex` nullable.

`wrangler.jsonc`, `workers/` and `app/server/body-limit.ts` are unchanged since `b03e4e3`. `.github/workflows/ci.yml` and `package.json` changed.

Checks were read-only: the run log, signed-out HTTP requests, one browser load of `/login`, `wrangler deployments list`, `wrangler d1 migrations list --remote`, one schema query, `wrangler tail`, Workers Observability queries, Workers invocation analytics and `gh` reads. No sign-in, no user data read, no data write.

Result: healthy for everything checked signed out. No rollback advised. **Signed-in flows are not verified.**

## Earlier failed runs

- [48403928216](https://github.com/design4pro/studio.cimelia.pl/actions/runs/48403928216) (`2686bfe`, PR #159): `e2e (4)` failed installing Playwright's system packages (apt could not locate font packages, exit 100; likely a transient runner problem). Build and deploy skipped, nothing applied.
- [48494419946](https://github.com/design4pro/studio.cimelia.pl/actions/runs/48494419946) (`7add88a`, PR #189): the staged gate refused a commit with 1 parent (the release PR was not merged with a merge commit). Stopped before any Cloudflare step, nothing applied. PR #199 then merged `main` back into `develop`.

## Checks

| # | Check | Result | Evidence |
|---|---|---|---|
| 1a | Run conclusion | pass | `success`; `headSha` = `1eb5a05...` = `origin/main` = PR #197 merge commit |
| 1b | Tests in the run | pass | 156 test files, 5144 passed, 2 skipped; e2e 213 passed (54, 53, 53, 53); Bead 3D budget ok (19.0 kB gzip, budget 30 kB) |
| 1c | Staged gate | pass | parents `7add88a`, `c1f68c8`; staging run 48503209584; `staged gate ok: production deploys the tree staging deployed` |
| 1d | Identity | pass | `identity ok: cimelia-inventory (production)` (twice) |
| 1e | Migrations in the run | pass | `migration guard ok: 2 pending`; `0007` and `0008` both applied |
| 1f | Worker version | pass | `Deployed cimelia-inventory version 082f69d1-5aab-483a-a73c-d7a4a8d75ad1 at 100%` |
| 1g | Smoke check in the run | pass | `smoke ok: https://studio.cimelia.pl` |
| 2a | D1 migration state | pass | `wrangler d1 migrations list cimelia-inventory --remote`: `No migrations to apply!` |
| 2b | New columns | pass | all 5 present on `design` (`drop`, `fringe_rows`, `loom_ending`, `warp_shown`, `warp_hex`) |
| 3a | Active deployment | pass | newest 2026-12-10T08:56:27Z, 100% `082f69d1`, message `1eb5a05...`; the one before is `91873ea9` (`b03e4e3`) |
| 4a | `GET /` | pass | 302 to `/login` |
| 4b | `GET /login` | pass | 200 `text/html`; HTML holds the sign-in `<form>`; in a browser the form renders, no console errors |
| 4c | `/.well-known/oauth-authorization-server/api/auth` | pass | 200 JSON; `issuer` = `https://studio.cimelia.pl/api/auth` |
| 4d | POST `/mcp` without a token | pass | 401 with `WWW-Authenticate: Bearer resource_metadata="https://studio.cimelia.pl/.well-known/oauth-protected-resource/mcp"` |
| 4e | `https://inventory.cimelia.pl/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 4f | `cimelia-inventory.design4pro.workers.dev/x?a=1` | pass | 308 to `https://studio.cimelia.pl/x?a=1` |
| 4g | Bead 3D lazy chunk is served | pass | `/assets/bead-3d.client-Di6yqynE.js` (name from the CI build): 200 `text/javascript` |
| 4h | 411 matrix (bodiless POST `/logout`, DELETE `/mcp`, HTTP/1.1, 2, 3) | not run | Not applicable: `workers/app.ts` and `app/server/body-limit.ts` unchanged |
| 5a | Live log tail, first read | pass | 2026-12-10, about 08:57:40Z to 08:59:48Z: 13 events, all on `082f69d1`, all `ok`, 0 exceptions, 0 logs, no 5xx |
| 5b | Live log tail, another session | pass | `wrangler tail`, 140 s from 08:58:52Z: 4 events, all from these checks, on `082f69d1`, all `ok`, 0 exceptions, 0 logs |
| 5c | Live log tail, later read | pass | 09:07:35Z to 09:16:35Z: no events; the tail connection dropped at least once and reconnected, so coverage may have gaps |
| 5d | Workers Logs since the deploy | pass | Observability query 08:56:27Z to 09:08:21Z, repeating a first read at 08:59:38Z: 23 events, all `ok`, no 5xx, no error-level event (the 401s are the signed-out `/mcp` checks; one event at 08:56:29Z was still served by `91873ea9`). No event after 08:59:02Z, so there was no real user traffic and this says nothing about real use |
| 5e | Workers invocation analytics, 08:56:27Z to 09:17:00Z | pass | 22 requests on `082f69d1`, all `success`, 0 errors (1 more, also `success`, on the previous version) |
| 6a | Signed in: open and save a Design made before this release (new columns at their defaults) | not run | Needs a sign-in; writes data |
| 6b | Signed in: Drop count (2- or 3-drop), Start methods, brick Fringe | not run | Needs a sign-in; writes data |
| 6c | Signed in: loom Warps and Cone ending on card and Print page; Design file version 3 | not run | Needs a sign-in; writes data |
| 6d | Signed in: Palette row popover and Bead 3D view | not run | Needs a sign-in. The user saw the 3D view on staging (#170, 2026-12-10) |
| 6e | Signed in: Ruler and centre-guide toggles | not run | Needs a sign-in |

## Rollback (not needed)

**This command has not been run.** Run by the user (needs their yes), from the repo root; it goes back to the previous production version (main `b03e4e3`):

```sh
env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler rollback 91873ea9-8419-43a6-9f61-7981e832438a --env production --message "<why>" --env-file /dev/null
```

This is the production form of [runbook](studio-staging-runbook.md#rollback-y13) row Y13, without its `cd studio`: the app is now at the repo root.

The rollback is code only and does not undo migrations 0007 and 0008. They only add columns, so the old Worker's queries should still work. How the old Worker shows a Design saved with the new settings (Drop count, Fringe, Warps, Cone ending) was not tested. After any rollback, close or reload open editor tabs.

## Follow-up

Leftover check: PRs #197, #189 and #159 list no closing issue, and no issue number in their titles or bodies is still open. No open issue has shipped work with every box ticked, so nothing was closed by this record.

- #152 (threads and cone ending): stays open. This release ships the thumbnail and Print page part through spec #153 (closed); its comment of 2026-12-09 leaves the editor canvas and the Share image as a follow-up.
- #201 and its open tickets #206, #207 and #209 to #213 (Design 3D view): not in this release; stay open.
- #130 (limit abuse of open signup): not in this release; stays open.
- #170 and #184 are already closed (2026-12-10, at the user's request). The real-tablet box stays unticked on both, as does the tablet frame rate box on #150. So the real-tablet check was never fully done and no open issue tracks it for the Bead 3D view (#213 covers the Design 3D view only).

# Release 1 preflight (2026-12-03)

Phase: preflight, read-only. Nothing in production was changed.

## Verdict: GO, with conditions

Release 1 can go out from `main` once both conditions are met:
1. PR #2 is merged.
2. CI is green on the merge commit. CI run 47192412031 for 2e41a29 was still `in_progress` when this report was written. CI on `main` at 001e3ab passed (run 47161931361).

The local checks pass, both pending migrations only add things, the one required secret is set, and the config matches what is live.

## Commit and checks

| Item | Result |
|---|---|
| Tree | `studio/` on `feat/studio-catalog-foundation` at 2e41a29. Working tree clean. `origin/main` is 001e3ab, and the branch is 4 commits ahead of it |
| `pnpm --dir studio typecheck` | pass |
| `pnpm --dir studio test` | pass: 33 files, 1257 tests passed, 1 skipped |
| `pnpm --dir studio build` | pass |
| Built config (`build/server/wrangler.json`) | name `cimelia-inventory`. Only route: `inventory.cimelia.pl` (custom_domain). `BETTER_AUTH_URL=https://inventory.cimelia.pl`. D1 `05c0a961-…`, R2 `cimelia-inventory-images`, `secrets.required: [BETTER_AUTH_SECRET]`, `workers_dev: true` |

**If PR #2 is not merged (ship `main` only):** the release is the same at the infrastructure level. PR #2 changes no migrations, no `workers/`, no `app/server/body-limit.ts`, no auth code and no bindings. In `wrangler.jsonc` it changes comments only. The difference is that `main` alone ships without the phase 2b designer tools (drawing tools, selection, resize).

## Production now

- Live version: `79c8ec4d-8c45-412c-a222-d5b5be3d12fd`, uploaded 2026-12-02T20:47:44Z. Compatibility date 2026-11-29, `nodejs_compat`, bindings DB, IMAGES and BETTER_AUTH_URL, secret BETTER_AUTH_SECRET. The config is identical to the new build except for the `secrets.required` declaration, which has no effect at runtime.
- The live code is most likely around commit b8e1658. That is inferred from timestamps, not proven. Its schema needs only 0000, and it does not query `bead` or `design`.
- Secret names on the Worker (`wrangler secret list`, names only): `BETTER_AUTH_SECRET`. That covers all of `secrets.required`.
- `GET /` returns 302 today.

## Pending migrations (remote list: 0001 and 0002 pending)

| Migration | What it does | Risk |
|---|---|---|
| `0001_talented_johnny_storm.sql` | `CREATE TABLE bead` (FK `user_id` → user, ON DELETE cascade), 3 indexes (one partial unique), `ALTER TABLE item ADD bead_id` (nullable, FK → bead ON DELETE set null), partial unique index `item_user_bead_uq` | Adds things only. No drop, rename, table rebuild or delete. The new column is NULL on every existing row, so the partial unique index cannot conflict. The cascade only acts on future user deletes |
| `0002_loose_morph.sql` | `CREATE TABLE design` (FK `user_id` → user, cascade) and 2 indexes | Adds things only |

No backfill is needed. On a small database there is no meaningful lock. A backup is not strictly needed, but note the restore point first anyway. D1 time travel covers it: the bookmark on 2026-12-03 was `0000003a-00000000-00005136-dcd5466f54c065bfc7e705cf0f65d321`. Take a fresh one right before you apply the migrations.

## Order: migrate first, then deploy

The old live code ignores the new table and the nullable column, so it keeps working against the new schema. The new code would fail on `/catalog` and `/designs` against the old schema. So migrate first. The gap between the two steps is safe.

## Execute commands (in order, only after the user's yes)

```sh
# 0. On main after PR #2 merge, with CI green on the merge commit; tree clean
git -C studio switch main && git -C studio pull --ff-only && git -C studio rev-parse --short HEAD
# 1. Note the restore point
pnpm --dir studio exec wrangler d1 time-travel info cimelia-inventory
# 2. Migrations
pnpm --dir studio db:migrate:remote
pnpm --dir studio exec wrangler d1 migrations list cimelia-inventory --remote   # expect none pending
# 3. Deploy
pnpm --dir studio run deploy
pnpm --dir studio exec wrangler deployments list   # note the new version id
```

Smoke checks after the deploy (SITE=https://inventory.cimelia.pl):
- `/` returns 200 or 302, and the login page renders.
- `/.well-known/oauth-authorization-server/api/auth` returns 200, and `issuer` is `$SITE/api/auth`.
- `/.well-known/oauth-protected-resource/mcp` returns 200.
- `/mcp` without a token returns 401 with `WWW-Authenticate`.
- Body limit (`workers/app.ts` and `body-limit.ts` change in this release): send a bodiless `POST /logout` and `DELETE /mcp` with `curl --http1.1`, `--http2` and `--http3`. None of them may get 411. If the local curl has no HTTP/3, report HTTP/3 as "not run".
- Plan checks: A28 / B21, the largest 2b design save (30 000 cells, 62 colours) succeeds with no 411, 413 or D1 error. Also R5: a browser `fetch` save is not refused with 411 over HTTP/2.
- Watch Worker logs and errors for 2 minutes.

## Rollback

| Problem | Command | When to use it |
|---|---|---|
| The new code is broken, and the schema is fine | `pnpm --dir studio exec wrangler rollback 79c8ec4d-8c45-412c-a222-d5b5be3d12fd` | First choice. The old code runs fine on the migrated schema, so the migrations can stay |
| Migration damage (not expected for additive DDL) | `pnpm --dir studio exec wrangler d1 time-travel restore cimelia-inventory --bookmark=<bookmark noted in step 1>` | Only if data is corrupted. This discards every write made after the bookmark, including users' new data. Roll back the Worker first |

Both commands change production and need the user's yes.

## Risks (user-visible)

1. **Body-size guard is new in production** (`checkBodySize`, a 411 when a body has no Content-Length). The plan doc says "fetcher form posts already pass the same check in production". That is not right: the guard was not live before. Clients that send a chunked body, possibly some MCP clients, would get 411. R5 and A28 are still `unverified` in production. They are covered by the smoke checks above. Watch the 4xx rate on `/mcp` in the logs.
2. **New routes:** `/catalog*` and `/designs*` (9 routes), and unknown URLs now return 404 instead of 500.
3. **Name change:** Better Auth `appName` changes from "Cimelia Inventory" to "Cimelia Studio". It appears in auth and OAuth consent text. The sign-in flow itself is unchanged, and the cookie scope, issuer and MCP metadata URLs are unchanged.
4. Every deploy with a custom domain re-PUTs the domain record (wrangler 4.170.0). This is expected and causes no change.

## Not checked

- CI result for 2e41a29, and for the future merge commit on `main`. The 2e41a29 run was still in progress.
- Which exact commit the live version was built from: it was deployed by hand and has no tag or message. The estimate is b8e1658, from timestamps.
- 2-minute log watch and smoke: execute phase only.

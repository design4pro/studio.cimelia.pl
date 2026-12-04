# Studio domain switch, Deploy A: execute (2026-12-03)

Preflight: `docs/deploy/2026-12-03-studio-deploy-a-preflight.md`. Plan: `docs/plans/studio-domain-switch.md` rev 3.

## Result: DEPLOYED, no rollback

| Item | Value |
|---|---|
| New version (live, 100%) | **`86065bd5-0a23-44af-9aff-05c92e2c4a54`**, deployment created 2026-12-03T21:28:50Z. This is Deploy B's rollback target |
| Previous version (rollback target for A) | `d6afd581-27ea-475d-b33a-e42e2f5aacf4` |
| Source | `main` = `86a7e9e` (merge of PR #3, merged 2026-12-03T21:27:06Z). Tree `71d5052847be3620d3b7abc034fcf0e215fc6591` = branch A's tree, as expected |
| CI on `86a7e9e` | run 47206763421: **success**. It was still running when the deploy started; the brief allowed "green or running" |
| Deployed from | `git archive 86a7e9e` into a scratch folder, `pnpm install --frozen-lockfile`. No `.dev.vars` or `.env*` copied, and wrangler did not need them. The main checkout (on `feat/studio-domain-switch`) was not touched |
| Local checks on that copy | typecheck pass; tests 39 files, 1454 passed, 1 skipped |
| Migrations | none (`wrangler d1 migrations list --remote`: "No migrations to apply!") |

## Pre-deploy checks (E3, read-only, 21:28Z)

- DNS `studio.cimelia.pl`: `[]` (API by name). No studio custom domain on the account.
- `wrangler deployments status`: `d6afd581` at 100%.
- Subdomain: `enabled: true, previews_enabled: true`.

## Deploy output

`pnpm run deploy` at 21:28:34Z to 21:28:56Z. Bindings: `DB`, `IMAGES`, `BETTER_AUTH_URL=https://inventory.cimelia.pl`, `AUTH_EXTRA_ORIGINS=https://studio.cimelia.pl`, `REDIRECT_HOSTS=""`. Triggers: `cimelia-inventory.design4pro.workers.dev`, `inventory.cimelia.pl` (custom domain), `studio.cimelia.pl` (custom domain). The built `build/server/wrangler.json` has the same `vars`, `routes`, `workers_dev: true` and `preview_urls: false` as preflight §2.

After the deploy (API):
- DNS `studio.cimelia.pl`: one `AAAA 100::`, proxied, read-only (owned by the Worker).
- Custom domains for `cimelia-inventory`: inventory (`production`, cert `9a5a5fab…`) and studio (`production`, cert `4ccc736b…`). Inventory stayed attached.

## Smoke rows (agent), 21:29Z

`H` = both `https://studio.cimelia.pl` and `https://inventory.cimelia.pl`.

| Row | Result | Evidence |
|---|---|---|
| DA1 | PASS | `dig +short studio.cimelia.pl` (local and `@randall.ns.cloudflare.com`): `188.114.97.11`, `188.114.96.11`. `curl -sSI https://studio.cimelia.pl/`: `HTTP/2 302`, `location: /login`, no TLS error |
| DA2 | PASS | studio `/login`: 200, `<title>Sign in · Cimelia Studio` |
| DA3 | PASS | inventory `/`: 302 → `/login`; `/login`: 200, same title |
| DA4 | PASS | `/.well-known/oauth-authorization-server/api/auth` `.issuer` = `https://inventory.cimelia.pl/api/auth` on both |
| DA5 | PASS | `/.well-known/oauth-protected-resource/mcp` `.resource` = `https://inventory.cimelia.pl/mcp` on both |
| DA6 | PASS | `POST /mcp` with no token: `HTTP/2 401`, `www-authenticate: Bearer resource_metadata="https://inventory.cimelia.pl/.well-known/oauth-protected-resource/mcp"` on both |
| DA7 | PASS | Bodiless `POST /logout` / `DELETE /mcp`, both hosts: HTTP/1.1 302 / 401; HTTP/2 302 / 401; HTTP/3 (`/opt/homebrew/opt/curl/bin/curl --http3-only`, version reported 3) 302 / 401. No 411 anywhere |
| DA8 | PASS | `/definitely-not-a-route`: 404 on both |
| DA9 | PASS | `POST /api/auth/sign-in/email` with `Origin: https://www.cimelia.pl` (made-up credentials): 403 on both. Same request with a same-origin `Origin`: 401 (invalid credentials), so the same-origin request is not blocked |
| DA12 | PASS | See the log check below |
| DA13 | PASS | Built `preview_urls: false`; API `GET …/workers/scripts/cimelia-inventory/subdomain` = `{ enabled: true, previews_enabled: false }` (was `true`) |
| DA14 (agent part) | PASS | `POST /locations` with `Origin: https://www.cimelia.pl`, no cookie: 403 on both. Same-origin with no cookie: 302 → `/login?next=%2Flocations` (not 403) |
| workers.dev | PASS | `https://cimelia-inventory.design4pro.workers.dev/`: 302 → `/login`; `/login`: 200 |

Extra: the bare `/.well-known/oauth-authorization-server` (no `/api/auth` suffix) returns 404 on both hosts. Not a regression: release 1 recorded the same (`2026-12-03-release-1.md` line 35). RFC 8414 places the metadata at the suffixed URL, which DA4 checks.

## Log check (DA12)

`wrangler tail cimelia-inventory --format json`, 21:29:07Z to 21:31:44Z (about 2.6 min), 108 events.

- Outcomes: 108 `ok`. **0 exceptions. 0 responses 5xx. 0 responses 411.**
- By host and status: inventory 200×32, 202×2, 302×5, 401×5, 403×1, 404×3; studio 200×16, 302×21, 401×5, 403×2, 404×15; workers.dev 302×1. Requests were seen on both hosts.
- The 403s are the smoke run's own cross-origin POSTs. One inventory `POST /locations` 403 (curl saw it) is missing from the tail, probably dropped by tail sampling.
- 16 error-level log lines, all expected:
  - React Router "No route matches URL" for 404s;
  - Better Auth logging the rejected cross-origin sign-in (DA9).
- At 21:31:09Z a scanner (`Go-http-client/2.0`) probed studio for `/.env`, `/.git/HEAD`, `/server.key`, `/terraform.tfstate`, `/.ssh/id_ed25519` and similar. Every probe got 404 and nothing was served. The new hostname was probably found through certificate transparency. This is not a trigger.
- The user's own browser made two `POST https://inventory.cimelia.pl/catalog/new.data` requests, both 202. So real same-origin writes on inventory work after the deploy.

## Rollback state

No trigger fired:
- inventory had no regressions;
- no exceptions and no 5xx;
- no 411;
- the user's observed writes were not 403.

So no rollback was run. Production is on `86065bd5`.

If a later row fails (DA10, DA11, DA14 user part): `pnpm --dir studio exec wrangler rollback d6afd581-27ea-475d-b33a-e42e2f5aacf4`. The user's auto-rollback approval covers the listed triggers. After a rollback, studio stays attached and preview URLs stay off (preflight §6).

## Rows left for others

| Row | Owner | What |
|---|---|---|
| DA10 | user | Sign in on studio in a browser. Settings shows `https://inventory.cimelia.pl/mcp`. The session cookie is host-only on `studio.cimelia.pl` |
| DA11 | chief | The existing Claude Code connector on inventory runs `list_locations` |
| DA14 (user part) | user | Signed in on studio: create a location and make a design autosave. DevTools shows no 403 |

## Not done (out of scope for this yes)

- Deploy B, any push, D1 writes, secrets.
- The wrangler 4.171.0 upgrade.
- Plan step 4.9: the docs edit in `auto-deploy.md`.

## User rows (2026-12-03)

The user ran both rows in a browser and reported "Both pass" in chat.

| Row | Result | Evidence |
|---|---|---|
| DA10 | PASS | The user's report in chat |
| DA14 (user part) | PASS | The user's report in chat |
| DA11 (chief) | PASS | After the deploy of `86065bd5`, the chief called the cimelia MCP tool `list_locations` through the existing Claude Code connector (pointed at `inventory.cimelia.pl/mcp`): normal answer `{"items":[]}`, no auth error |

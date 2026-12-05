# Studio domain switch, Deploy B: preflight (2026-12-04)

Phase: preflight, read-only. This preflight made no changes in Cloudflare, git or GitHub, ran no remote D1 query, pushed nothing and deployed nothing. It was run at about 07:26Z.

Plan: `docs/plans/studio-domain-switch.md` rev 4.2 (§3.6, §3.11, §3.17, steps 4.15–4.16b, the yes list B1–B7, rows DB1–DB18 in §6.3).

## Verdict: GO

Deploy B is ready to go through the yes list (§7), with these conditions:
1. The code that ships is the merge commit of B's PR, not `e8cf3ee` itself. At B3 the deployer checks that this merge commit's tree is `cafbb363cadac39bd5b444684c4f016cb7da9207` (the tree of `e8cf3ee`), that `d2e339f` is an ancestor, and that CI on it is green. If any check fails, stop.
2. Right before the deploy, `wrangler deployments status` still shows `95636287` at 100%.
3. Step 4.14 (the verifier on the B diff) is the chief's gate before B1. This preflight is not a substitute for it.

## 1. Commit and local checks

| Item | Result |
|---|---|
| Branch | `feat/studio-domain-switch-b` at `e8cf3ee` (tree `cafbb36…`), working tree clean. Local only: `origin` has `main` = `d2e339f` and `feat/studio-domain-switch` = `66c4acf`, and no B branch |
| Base | `git merge-base --is-ancestor d2e339f e8cf3ee` is true. 5 commits on top: `0b08973`, `701ec1b`, `ff92dc6`, `808bd14`, `e8cf3ee` |
| Diff `d2e339f..e8cf3ee` | 7 files (AC28): `CLAUDE.md`, `README.md`, `app/server/import/index.ts`, `test/import-guard.test.ts`, `test/probes-domain-switch.test.ts`, `test/wrangler-config.test.ts`, `wrangler.jsonc`. No change to `workers/app.ts`, `app/server/body-limit.ts`, `migrations/` or `schema.ts` |
| CI | No run exists for `e8cf3ee` because it is not pushed. The last 5 runs on the repo are all green, including `main` `d2e339f`. CI runs on the PR after B1 |
| Clean build | `git archive e8cf3ee` into a scratch folder (no `.dev.vars`, no `node_modules`), then `pnpm install --frozen-lockfile` (pnpm 11.17.0): ok |
| `pnpm typecheck` | pass |
| `pnpm test` | pass: 43 files, **1549 passed**, 1 skipped. That is 11 more than the 1538 at `d2e339f` (the U20 probe and the 4.13 config cross-checks) |
| `pnpm build` | pass. One expected warning in the scratch copy: "Missing required secrets: BETTER_AUTH_SECRET" |
| wrangler | 4.170.0 (lockfile). 4.171.0 is available; do not upgrade in this release |

## 2. Config diff: built `build/server/wrangler.json` vs live `95636287`

The live version was read through the API (bindings and `script_runtime`).

| Field | Live `95636287` | Built B | Change |
|---|---|---|---|
| `BETTER_AUTH_URL` | `https://inventory.cimelia.pl` | `https://studio.cimelia.pl` | **§3.6** |
| `AUTH_EXTRA_ORIGINS` | `https://studio.cimelia.pl` | `""` | **§3.6** |
| `REDIRECT_HOSTS` | `""` | `inventory.cimelia.pl,cimelia-inventory.design4pro.workers.dev` | **§3.6** |
| `BETTER_AUTH_SECRET` | secret_text | `secrets.required: ["BETTER_AUTH_SECRET"]` | none |
| D1 `DB` | `05c0a961-c0ff-4c19-a34d-f433ce7bee49` | same | none |
| R2 `IMAGES` | `cimelia-inventory-images` | same | none |
| Compat | `2026-11-29`, `nodejs_compat` | same | none |
| Routes | custom domains inventory and studio (account domain list) | both, `custom_domain: true` | none |
| `workers_dev` / `preview_urls` | subdomain `enabled: true`, `previews_enabled: false` | `true` / `false` | none |
| Other | — | observability on, source maps on; no KV, DO, services, triggers | none |

Result: only the three §3.6 vars change. No new binding, no new secret, and the routes are unchanged.

## 3. Migrations

`studio/migrations/` holds `0000_init`, `0001_talented_johnny_storm` and `0002_loose_morph`, the same as at Deploy A, when the remote list said "No migrations to apply!". The B diff adds no migration and leaves `schema.ts` untouched. **None to apply.** The remote list was **not run** in this preflight, because the brief forbids remote D1 commands. It is not needed: the set of migration files has not changed since that check.

## 4. Cloudflare state (read-only)

| Check | Result |
|---|---|
| Current deployment | `213d78e8-3f94-44a5-ac41-892a75485014`, created 2026-12-04T06:47:48Z: **`95636287-cbc0-4da1-97ec-fb1ecc55495a` at 100%** (wrangler and API agree). As expected |
| Account workers.dev subdomain | **`design4pro`** (`GET /accounts/{id}/workers/subdomain`). It matches `test/hosts.test.ts` and `test/wrangler-config.test.ts` |
| Worker subdomain | `enabled: true`, `previews_enabled: false` |
| Custom domains for `cimelia-inventory` | `inventory.cimelia.pl` and `studio.cimelia.pl`, both on zone `cimelia.pl`, environment production |
| Secrets | names only: `BETTER_AUTH_SECRET` |
| Credentials | wrangler OAuth, `workers_scripts (write)`, `workers_routes (write)` |
| HTTP/3 for DB10 | `/opt/homebrew/opt/curl/bin/curl` 8.23.0 has HTTP3. The system curl 8.14.1 does not |

## 5. Notes for execute

- **Static assets skip the redirect.** The version runs with `assets.serve_directly: true` and `run_worker_first: false`. `build/client` has no HTML, so `/` and every app route still reach the Worker and get the 308. Only `favicon.ico` and the hashed `/assets/*` files (JS, CSS, fonts) answer **200 on inventory and workers.dev** without a redirect. That is harmless: they are public, immutable files, and an inventory tab left open can still load its chunks. Two consequences:
  - DB12 "inventory requests are only 308s" covers Worker invocations. Asset hits never appear in Worker logs.
  - The plan does not mention this, and no row tests it. If inventory must answer only with 308s, that needs `run_worker_first` and a new deploy. That is a decision for the plan, not for this release.
- **The 411 rule.** `workers/app.ts` and `body-limit.ts` do not change in B, so the deployer's after-deploy rule does not require it. But B turns on the redirect branch in `workers/app.ts`, which runs before `checkBodySize`. DB7 (inventory, bodiless POST → 308, not 411) and DB10 (studio, HTTP/1.1 and 2) cover it. HTTP/3 is added to DB10 as an extra.
- **Inventory traffic right before B** (step 4.11): a read-only Workers Logs read under B3, just before `pnpm run deploy`. If an inventory design editor is active (autosave POSTs), the chief asks the user to close it first.
- **The local `main` ref is stale** (`fc27fe9`). Sync it before the deploy: `git switch main && git pull --ff-only`.

## 6. Rollback

- **Command:** `pnpm --dir studio exec wrangler rollback 95636287-cbc0-4da1-97ec-fb1ecc55495a`
- **Never** `86065bd5`: that is Deploy A without the revoke fix, and Disconnect would stop ending refresh tokens again. Never `d6afd581` either: that would undo Deploy A.
- **Automatic rollback** under yes B3, only on these triggers (step 4.15):
  - DB1, DB2, DB3 or DB4 fail;
  - any 5xx or uncaught exception in the 2-minute log watch (DB12), or in any smoke row;
  - any 411.
- **Anything else** (for example DB5–DB9 or DB15 return the wrong `Location`, or a studio sign-in issue): report it, and roll back only with its own yes, **B5**.
- **What a rollback does** (§3.11): it returns the A state with the revoke fix. Both hosts serve, the issuer is inventory, and there is no redirect, also none on workers.dev. Vars roll back with the version. The custom domains and `previews_enabled: false` stay as they are. A connector already re-added on studio stops working and must be added again on inventory. Studio sessions stay valid. Browsers that cached the 308 (up to 1 day) land on studio, which still works. No data changes, so no D1 restore.

## 7. Yeses, in order (plan §4, end)

| Yes | Who acts | Covers | Not covered |
|---|---|---|---|
| **B1** | deployer/chief | `git -C studio push -u origin feat/studio-domain-switch-b` (that branch only) and `gh pr create` into `main`. Asked after step 4.14 passes | merging, deploying |
| **B2** | **user** | The user merges the PR on GitHub with a **merge commit**, once CI is green. The reply names the merge and cues B3 | — |
| **B3** | deployer | Sync `main`, the read-only preflight in 4.15 (100% on `95636287`, tree `cafbb36…`, `d2e339f` ancestor, CI green, clean build with the B vars), the inventory traffic read, `pnpm --dir studio run deploy`, rows DB1–DB10, DB12, DB15 and DB17, the 2-minute log watch, and the automatic rollback to `95636287` on the §6 triggers only | any D1 command, migrations, secrets, DNS, other Cloudflare changes |
| (4.16) | **user** with the chief | DB13, the Disconnect (DB16 part 1), `claude mcp remove` / `add` with the studio URL, approval, DB14, DB16 part 2, DB11. No agent action, so no yes | — |
| **B4** | deployer | One read-only Workers Logs read about 1 h after DB14, for DB18 | anything else |
| **B5** | deployer, only if needed | `wrangler rollback 95636287-…` for a reason outside the B3 triggers | — |
| **B6** | deployer, only if asked | `check.sql` checks 2–4, read-only, one statement at a time (§3.17). Default: not run | writes |
| **B7** | deployer, only if the user answers Q6 with "do it" | Step 4.16b: one `UPDATE oauth_resource SET disabled = 1 WHERE identifier = 'https://inventory.cimelia.pl/mcp'` plus one read of that row, after DB16 part 2 passes and after U26 is probed. Default: not asked, not done | `DELETE`, any other row |

## 8. Execute: exact commands (B3, only after the user's yes)

```sh
# Sync and verify the commit to deploy (read-only)
git -C studio fetch origin
git -C studio switch main && git -C studio pull --ff-only
C=$(git -C studio rev-parse HEAD)                                  # the merge commit of B's PR
git -C studio merge-base --is-ancestor d2e339f $C && echo ok       # AC27
git -C studio rev-parse $C^{tree}                                  # expect cafbb363cadac39bd5b444684c4f016cb7da9207
gh run list -R design4pro/inventory.cimelia.pl -c $C               # CI success
pnpm --dir studio exec wrangler deployments status                 # 95636287 at 100%, else stop

# Clean build of that commit (scratch folder)
git -C studio archive $C | tar -x -C <scratch>
pnpm --dir <scratch> install --frozen-lockfile && pnpm --dir <scratch> typecheck && pnpm --dir <scratch> test && pnpm --dir <scratch> build
jq '{vars,routes,workers_dev,preview_urls}' <scratch>/build/server/wrangler.json   # same values as §2

# Inventory traffic right before the deploy: Cloudflare MCP, Workers Logs, last 30 min, host inventory.cimelia.pl

# Deploy (from the synced studio checkout)
pnpm --dir studio install --frozen-lockfile
pnpm --dir studio run deploy
pnpm --dir studio exec wrangler deployments status                 # note the new version id
```

### Smoke commands (agent rows)

`S=https://studio.cimelia.pl`, `I=https://inventory.cimelia.pl`, `W=https://cimelia-inventory.design4pro.workers.dev`, `C3=/opt/homebrew/opt/curl/bin/curl`

- DB1: `curl -sI $S/` gives 302 to `/login`; `curl -s -o /dev/null -w '%{http_code}' $S/login` gives 200.
- DB2: `curl -s $S/.well-known/oauth-authorization-server/api/auth | jq -r .issuer`
- DB3: `curl -s $S/.well-known/oauth-protected-resource/mcp | jq '{resource,authorization_servers}'`
- DB4: `curl -si -X POST $S/mcp -H 'Content-Type: application/json' -d '{}'`. Check the status and the `WWW-Authenticate` header.
- DB5: `curl -sI $I/`
- DB6: `curl -sI "$I/items/x?a=1&b=2"`
- DB7: `curl -si -X POST $I/mcp -H 'Content-Type: application/json' -d '{}'`; `curl -si -X POST $I/mcp`; `curl -sI $I/mcp` (HEAD); `curl -si -X OPTIONS $I/mcp`; `curl -si -X DELETE $I/mcp`
- DB8: `curl -sI $I/.well-known/oauth-authorization-server/api/auth`
- DB9: `curl -sI "$I//evil.example/x"`
- DB10: `curl -s -o /dev/null -w '%{http_code}\n' -X POST $S/logout` and `-X DELETE $S/mcp`, with `--http1.1`, `--http2`, and `$C3 --http3-only`. Never 411.
- DB12: Workers Logs (Cloudflare MCP) or `pnpm --dir studio exec wrangler tail cimelia-inventory --format json` for 2 minutes.
- DB15: `curl -sI "$W/items/x?a=1"`; `curl -si -X POST $W/mcp`
- DB17: `curl -si -X POST $S/api/auth/oauth2/delete-consent`; `curl -si $S/api/auth/oauth2/get-consents`; `curl -si -X POST $S/api/auth/oauth2/token -H 'Content-Type: application/x-www-form-urlencoded' --data 'grant_type=refresh_token&refresh_token=made-up&client_id=made-up'` (made-up values)

## 9. The user's current Claude Code grant on inventory (§3.17)

- Today there is one live grant: Claude Code, registered under the inventory issuer by dynamic registration at 06:59:46Z, with consent and its first token at 07:01:58Z.
- **After B, its access tokens get 401 on studio `/mcp`** (`iss` and `aud` name inventory; probed U5). Its old URL, inventory `/mcp`, answers with a 308. Expected result for DB13: the connector fails. The chief's own cimelia MCP tools fail with it until step 4.16 step 3.
- **Its refresh token still works until the Disconnect.** A refresh with no `resource` returns 200 (also through the 308, if Claude Code follows it with the body; that part is unverified, U8). The new token has `iss` studio and `aud` `[inventory /mcp, studio userinfo]`. It gets 401 on `/mcp` but 200 on userinfo (name, email) for up to 1 h (U20, probed). The cause is the inventory `/mcp` `oauth_resource` row, which stays in D1.
- **So the Disconnect is required (S9), and it comes before the re-add:** studio Settings → Connected apps → Disconnect the 2026-12-04 Claude Code grant. Since the revoke fix, this deletes the consent and its tokens in one batch, so the next refresh gets 400 `invalid_grant`. Do it only after DB1–DB4 pass and the log watch is clean. The 1 h userinfo window starts at the Disconnect.
- Then `claude mcp remove cimelia`, `claude mcp add --transport http cimelia https://studio.cimelia.pl/mcp`, and `/mcp` to sign in and approve once (a new client, so a new consent page).
- Same or different client id: steps 1–4 work in both cases. No second Disconnect and no D1 read are needed.
- `check.sql` does not run again (B6 only if the user asks). Optional hardening: B7.
- In DB18, a 400 `invalid_grant` may come from the old client retrying. It fails the row only if the new connector's `/mcp` calls also fail.

## 10. Not run in this preflight

| Item | Why |
|---|---|
| CI for `e8cf3ee` | not pushed (push is B1) |
| `wrangler d1 migrations list --remote` | the brief forbids remote D1 commands. The migration files are unchanged since the Deploy A check ("No migrations to apply!") |
| The verifier review of the B diff (step 4.14) | the chief's gate. Not part of this preflight |
| Inventory traffic read (step 4.11) | it belongs right before the deploy, under B3 |
| Any smoke row | nothing is deployed |

## Deploy log template: rows DB1–DB18

Copy into `docs/deploy/<date>-studio-deploy-b.md`.

| Row | Who | Check | Result | Evidence |
|---|---|---|---|---|
| DB1 | deployer | studio `/` → 302 `/login`; `/login` → 200 | | |
| DB2 | deployer | issuer = `https://studio.cimelia.pl/api/auth` | | |
| DB3 | deployer | `resource` = `https://studio.cimelia.pl/mcp`, `authorization_servers` = `[issuer]` | | |
| DB4 | deployer | studio POST `/mcp` no token → 401, studio `resource_metadata` | | |
| DB5 | deployer | inventory `/` → 308 `https://studio.cimelia.pl/` | | |
| DB6 | deployer | inventory `/items/x?a=1&b=2` → 308, path and query exact | | |
| DB7 | deployer | inventory POST `/mcp` with and without a body, HEAD, OPTIONS, DELETE → 308 (no 411/401) | | |
| DB8 | deployer | inventory AS metadata → 308 to the same path on studio | | |
| DB9 | deployer | inventory `//evil.example/x` → `Location` host studio | | |
| DB10 | deployer | studio bodiless POST `/logout` 302, DELETE `/mcp` 401; HTTP/1.1, /2 (and /3 extra) | | |
| DB11 | user | old bookmark → studio login with `?next=` → back to the page; Settings shows the studio MCP URL | | |
| DB12 | deployer | logs 2 min: no exceptions; inventory Worker requests only 308 | | |
| DB13 | user | old connector before re-adding (expected: fails) | | |
| DB14 | user | re-added connector: sign-in, consent, read-only tool | | |
| DB15 | deployer | workers.dev `/items/x?a=1` → 308 to studio; POST `/mcp` → 308 | | |
| DB16 | user | part 1: Disconnect the inventory-era grant before re-adding; part 2: exactly one Claude Code entry, tool works | | |
| DB17 | deployer | studio delete-consent 404; get-consents no session 401; token made-up → 400 `invalid_client` + `no-store` | | |
| DB18 | deployer (B4) | ~1 h after DB14: new connector refresh 200, then `/mcp` 200; no 5xx | | |

# Studio domain switch, Deploy B (2026-12-04)

Phase: execute, yes B3 only. The user's words, as the chief passed them on: "Merged, yes B3".
Plan: `docs/plans/studio-domain-switch.md` rev 4.2 (§3.6, step 4.15). Preflight: `docs/deploy/2026-12-04-studio-deploy-b-preflight.md` (GO).

## Result

- **Deployed: version `b15d0558-1af3-42e0-bca7-6adf471f490a`** at 100%. Deployment `ff01254b-f961-4afa-8fdf-e906197be21d`, created **2026-12-04T08:26:09Z** (version created 08:26:07Z). `wrangler deploy` ran from 08:25:53Z to 08:26:15Z.
- **Commit:** `main` `454b6fbe929525800212bfbbb1765e80c1eec965`, the merge commit of PR #5 (parents `d2e339f` and `e8cf3ee`).
- **Rollback: none.** No trigger fired.
- **Rollback target** (yes B5, or automatically on a trigger): `pnpm --dir studio exec wrangler rollback 95636287-cbc0-4da1-97ec-fb1ecc55495a`. Never `86065bd5`.

## Pre-checks (all passed before the deploy)

| Check | Result |
|---|---|
| PR #5 | merged at 2026-12-04T08:22:36Z, merge commit `454b6fb` |
| `main` | fast-forwarded to `origin/main` = `454b6fb`. Working tree clean |
| Tree | `cafbb363cadac39bd5b444684c4f016cb7da9207`, identical to `e8cf3ee` |
| Base | `d2e339f` is an ancestor (AC27) |
| CI on `454b6fb` | run 47296995170: success |
| Clean build | `git archive 454b6fb`, `pnpm install --frozen-lockfile`: typecheck pass; tests 43 files, 1549 passed, 1 skipped; build pass. Built config: the B vars, both custom-domain routes, `workers_dev: true`, `preview_urls: false`, D1 `05c0a961-…`, R2 `cimelia-inventory-images`, compat `2026-11-29` |
| Production before the deploy | `95636287` at 100% (deployment from 06:47:48Z), read at 08:25:39Z |
| Inventory traffic (07:55Z–08:25Z) | 4 Worker requests on inventory, all at 08:23:54Z (`/robots.txt`, `/`, `/login`): a crawler pattern. No autosave or other write traffic |

The deployed version's bindings, read through the API: `AUTH_EXTRA_ORIGINS` `""`, `BETTER_AUTH_URL` `https://studio.cimelia.pl`, `REDIRECT_HOSTS` `inventory.cimelia.pl,cimelia-inventory.design4pro.workers.dev`, `BETTER_AUTH_SECRET` (secret), `DB` `05c0a961-…`, `IMAGES` `cimelia-inventory-images`. These match the preflight §2.

## Smoke rows DB1–DB18

Run from 08:26:26Z to 08:26:40Z. `S` = studio, `I` = inventory, `W` = `cimelia-inventory.design4pro.workers.dev`.

| Row | Who | Check | Result | Evidence |
|---|---|---|---|---|
| DB1 | deployer | studio `/` → 302 `/login`; `/login` → 200 | PASS | `/`: 302, `location: /login`. `/login`: 200, title "Sign in · Cimelia Studio" |
| DB2 | deployer | issuer = `https://studio.cimelia.pl/api/auth` | PASS | `issuer` as expected; `token_endpoint` and `registration_endpoint` on studio |
| DB3 | deployer | `resource` = studio `/mcp`, `authorization_servers` = `[issuer]` | PASS | `{"resource":"https://studio.cimelia.pl/mcp","authorization_servers":["https://studio.cimelia.pl/api/auth"]}` |
| DB4 | deployer | studio POST `/mcp` no token → 401, studio `resource_metadata` | PASS | 401, `www-authenticate: Bearer resource_metadata="https://studio.cimelia.pl/.well-known/oauth-protected-resource/mcp"`, CORS `*` |
| DB5 | deployer | inventory `/` → 308 studio `/` | PASS | 308, `location: https://studio.cimelia.pl/`, `cache-control: max-age=86400` |
| DB6 | deployer | path and query kept | PASS | 308, `location: https://studio.cimelia.pl/items/x?a=1&b=2` |
| DB7 | deployer | inventory `/mcp`: POST with JSON, POST without a body, HEAD, OPTIONS, DELETE → 308 | PASS | all five: 308, `location: https://studio.cimelia.pl/mcp`. CORS `*` on all but HEAD (headers not captured there). No 411, no 401 |
| DB8 | deployer | inventory AS metadata → 308, same path on studio | PASS | 308, `location: https://studio.cimelia.pl/.well-known/oauth-authorization-server/api/auth`, CORS `*` |
| DB9 | deployer | `//evil.example/x` → `Location` host studio | PASS | `curl --path-as-is`: 308, `location: https://studio.cimelia.pl//evil.example/x` (host is studio) |
| DB10 | deployer | studio bodiless POST `/logout` 302, DELETE `/mcp` 401; HTTP/1.1, /2, /3 | PASS | HTTP/1.1: 302 / 401. HTTP/2: 302 / 401. HTTP/3 (`/opt/homebrew/opt/curl/bin/curl --http3-only`): 302 / 401. No 411 |
| DB11 | user | old bookmark → studio login with `?next=` → back to the page; Settings shows the studio MCP URL | PASS | confirmed by the user ("All OK"), via the chief |
| DB12 | deployer | logs: no exceptions; inventory Worker requests only 308 | PASS | `wrangler tail --format json` 08:26:46Z–08:28:51Z: 0 events (no traffic). Workers Logs 08:26:00Z–08:28:56Z: 26 events, all on `b15d0558`, all outcome `ok`; no 5xx, no 411, no error-level events. Inventory: 9 requests, all 308. Studio: 200×4, 302×4, 401×5, 400×1, 404×1 (the smoke requests). workers.dev: 308×2 |
| DB13 | user | old Claude Code connector before re-adding (expected: fails) | PASS | checked by the chief. Logs: 08:29:36Z, the old client (Bun) followed the inventory metadata 308, refreshed at studio `/api/auth/oauth2/token` → 200 (U20 behaviour), then `POST inventory/mcp` → 308 → studio `/mcp` → 401, repeated until 08:32Z |
| DB14 | user | re-added connector: sign-in, consent, read-only tool | PASS | checked by the chief. Logs: 08:33:40Z `register` 201, 08:33:41Z `authorize` 302 (browser), 08:33:46Z `token` 200, 08:33:47Z studio `POST /mcp` 200 ×3, 08:37:14Z 200 |
| DB15 | deployer | workers.dev `/items/x?a=1` → 308 to studio; POST `/mcp` → 308 | PASS | 308, `location: https://studio.cimelia.pl/items/x?a=1`, `max-age=86400`; POST `/mcp`: 308 to studio `/mcp`. Note: the local resolver did not resolve the workers.dev host, so the request used `curl --resolve` with `188.114.96.0`, the address from `dig @8.8.8.8`. A local DNS issue, not a deploy issue |
| DB16 | user | part 1: Disconnect the inventory-era grant before re-adding; part 2: exactly one Claude Code entry, tool works | PASS | confirmed by the user ("All OK"), via the chief |
| DB17 | deployer | studio delete-consent 404; get-consents (no session) 401; token with made-up values → 400 `invalid_client` + `no-store` | PASS | 404; 401; 400 `{"error":"invalid_client","error_description":"client not found"}`, `cache-control: no-store` |
| DB18 | deployer (B4) | ~1 h after DB14: new connector refresh 200, then `/mcp` 200; no 5xx | **PASS** | **Final read at 10:51Z** (yes B4, read-only, Workers Logs 10:40Z–10:51Z, `cimelia-inventory` only, 3 events in total): 10:45:45.177Z `GET studio/.well-known/oauth-authorization-server/api/auth` 200 (UA `Bun/1.4.6`); 10:45:45.543Z `POST studio/api/auth/oauth2/token` 200 (UA `Bun/1.4.6`); 10:45:46.102Z `POST studio/mcp` 200 (UA `claude-code/2.1.334 (claude-desktop, agent-sdk/0.3.334)`). This is the refresh pattern: no authorize or sign-in in between, the access token from 08:33:46Z was more than 2 h old, the token call came 0.6 s before an `/mcp` 200. The grant type is not in the logs, so "refresh" is inferred from that sequence. No 5xx, no 401. This is the chief's ~10:44Z `list_locations` call; the earlier read up to 10:46:03Z missed it because of ingestion lag. **Re-read at 10:46Z** (same yes): the chief reported a `list_locations` call through the studio connector just before, returning `{"items":[]}`. Workers Logs from 09:20Z to 10:46:03Z (three reads) show **no** `POST /api/auth/oauth2/token` and **no** `/mcp` request on any host. The only traffic was scanner 308/404s (09:23–09:51Z) and the user's browser on studio (10:38–10:39Z, all 200). So that call left no trace on `cimelia-inventory`: either the logs lag, or it went to another endpoint or server. The empty `items` list is worth checking against the user's real locations. Needs one more read-only look a few minutes later. First read at 10:43Z (yes B4: "All OK, yes B4"). After the 08:33:46Z code exchange there is **no** later `POST /api/auth/oauth2/token` on studio. The new connector's last `/mcp` call was 08:37:14Z (200), so it has not needed a refresh yet. `/mcp` since `b15d0558` went live: no 5xx. 401s only from clients without a valid studio token: the old connector during DB13 (08:29–08:32Z), two discovery 401s right before the sign-in (08:31:45Z, 08:32:00Z), and **09:15:24–31Z: 3 × `POST inventory/mcp` → 308 → studio 401 from `claude-code/2.1.334 (claude-desktop…)`**, a client still configured with the inventory URL (see the note below). Two `canceled` `POST inventory/mcp` on `95636287` (08:33:33Z, 09:15:23Z) are streams opened before the deploy, closed by the client |

## Notes

- **Not tested by a row:** `favicon.ico` and the hashed `/assets/*` files answer 200 on inventory and workers.dev, without a 308 (`run_worker_first: false`; preflight §5). They never reach the Worker, so they don't appear in DB12.
- **Existing log noise, not a trigger:** before the deploy, React Router logs error-level entries for unknown paths (404s such as `/robots.txt` and `/xmlrpc.php`), with outcome `ok`. None appeared in the watch window.
- **For the user's DB13:** B went live at **08:26:09Z**. Every request to inventory after that answers with a 308.

## After B4 (2026-12-04, 10:43Z)

- **DB18 follow-up:** the new connector's first refresh shows up only after its access token expires, the next time it is used. Re-read the logs once the user has used the cimelia tools again more than 1 h after 08:33:46Z (read-only, a new B4-type yes).
- **DB18 closed, PASS (read at 10:51Z):** the first refresh happened at 10:45:45Z: token `POST` 200 on studio, then `POST /mcp` 200 at 10:45:46Z from `claude-code/2.1.334`. The 10:46Z "no trace" was log ingestion lag. Evidence is in the DB18 row.
- **A leftover client on inventory:** at 09:15Z a `claude-code` (claude-desktop) client still sent `POST https://inventory.cimelia.pl/mcp`. Its token gets 401 on studio, so it can read nothing. Most likely another Claude Code or Claude Desktop install, or a session that still has the old `cimelia` entry. The user should check other installs or config scopes (`claude mcp list`) and re-add there with the studio URL. Not a failure of B.
- **P11** (paths used by MCP clients, for `docs/plans/studio-staging.md`): `docs/deploy/2026-12-04-p11-mcp-paths.md`.

## Not run under B3

- No D1 command, no migrations (none were pending), no secrets, no DNS, no push, no other Cloudflare change.
- Rows DB11, DB13, DB14 and DB16 belong to the user (step 4.16). DB18 needs yes B4.

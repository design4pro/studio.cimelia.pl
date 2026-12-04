# OAuth revoke fix: deploy (2026-12-04)

Phase: execute, **yes 3 only** (steps D and E of `2026-12-03-oauth-revoke-preflight.md`).
Approval, as quoted by the chief: "Merged, yes 3", in reply to "Merge the PR with a merge commit, then reply "merged, yes 3" to deploy `main`, or "not yet"."
Scope of that yes: fetch origin, deploy `main` at the merge commit of PR #4, the no-user smoke rows, and auto-rollback to `86065bd5` only if a trigger fired. It does not cover D1 reads or writes (step F is yes 4), migrations, secrets, push or other Cloudflare changes.

## D1. Merge confirmed (read-only)

| Check | Result | Pass |
|---|---|---|
| PR design4pro/studio.cimelia.pl#4 | `MERGED` at 2026-12-04T06:21:58Z, head `dde9cf0`, merge commit `d2e339fc01f3443567519bfce84b4d7fabe865e3` | yes |
| `origin/main` | `d2e339f`, parents `86a7e9e` (Deploy A) and `dde9cf0` | yes |
| Tree | `origin/main^{tree}` = `dde9cf0^{tree}` = `2f40257d279c373d9887d7cf05ac9775ed4ee72a` | yes |
| `merge-base --is-ancestor dde9cf0 origin/main` | true | yes |
| CI on `main` | run 47280754262, `success` (4m10s) | yes |
| Studio working tree | clean, on `fix/oauth-revoke-tokens` (`dde9cf0`); left as it was | yes |

The tree is `2f40257…`, not the preflight's `3b30c48…`: that value was for `e2d189a`. The two later commits on the branch (`7140f0c`, `dde9cf0`) are the doc commits made under rev 3.3, and the brief names `dde9cf0` as the reference tree.

## D2. Clean build of the merge commit

`git archive d2e339f` into `scratchpad/or-deploy`, then `pnpm install --frozen-lockfile`.

| Check | Result |
|---|---|
| `pnpm typecheck` | pass (exit 0) |
| `pnpm test` | pass: 43 files, 1538 passed, 1 skipped |
| `wrangler deployments status` before deploy | `86065bd5-0a23-44af-9aff-05c92e2c4a54` at 100% (created 2026-12-03T21:28:50Z). Nobody else had deployed |
| Built `build/server/wrangler.json` | same as preflight §2: vars `BETTER_AUTH_URL=https://inventory.cimelia.pl`, `AUTH_EXTRA_ORIGINS=https://studio.cimelia.pl`, `REDIRECT_HOSTS=""`; routes inventory + studio custom domains; `workers_dev: true`, `preview_urls: false`; compat `2026-11-29` + `nodejs_compat`; D1 `DB` → `cimelia-inventory` `05c0a961-…`; R2 `IMAGES` → `cimelia-inventory-images`; `secrets.required: ["BETTER_AUTH_SECRET"]`; observability on; no KV/DO/services/triggers |
| Build warning | "Missing required secrets: BETTER_AUTH_SECRET", expected in a copy with no secrets file |

## D3. Deploy

- `pnpm run deploy` from the clean copy (stdin closed), 2026-12-04T06:47:32Z to 06:47:54Z.
- 17 new or changed assets uploaded (95 already there). Worker startup time 114 ms.
- **New version: `95636287-cbc0-4da1-97ec-fb1ecc55495a`** at 100%, created 2026-12-04T06:47:46Z.
- **Deployed commit: `d2e339fc01f3443567519bfce84b4d7fabe865e3`** (merge of PR #4).
- Bindings printed by wrangler: `DB`, `IMAGES`, and the three vars, as above.
- No `db:migrate:remote`. No D1 command of any kind.

## E. Smoke checks (no user, no test account)

Run 2026-12-04 about 06:48Z. `H` = each of inventory and studio.

| Row | Check | inventory.cimelia.pl | studio.cimelia.pl | Pass |
|---|---|---|---|---|
| E1 | `GET /` | 302 → `/login` | 302 → `/login` | PASS |
| E1 | `GET /login` | 200, "Sign in · Cimelia Studio" | 200, same | PASS |
| E2 | `/.well-known/oauth-authorization-server/api/auth` | 200, issuer `https://inventory.cimelia.pl/api/auth` | 200, same issuer | PASS (as preflight specifies) |
| E2 | bare `/.well-known/oauth-authorization-server` | 404 | 404 | as before (404 at A and release 1); not a regression |
| E3 | `/.well-known/oauth-protected-resource/mcp` → `.resource` | 200, `https://inventory.cimelia.pl/mcp` | 200, same | PASS |
| E4 | `POST /mcp`, no token | 401, `WWW-Authenticate: Bearer resource_metadata="https://inventory.cimelia.pl/.well-known/oauth-protected-resource/mcp"` | same | PASS |
| E5 | `POST /mcp`, `Bearer not-a-token` | 401, `error="invalid_token"`, JSON-RPC body `-32000` | same | PASS |
| E6 | `POST /api/auth/oauth2/delete-consent` | 404 | 404 | PASS |
| E6 | `POST /api/auth/oauth2/update-consent` | 404 | 404 | PASS |
| E7 | `GET /api/auth/oauth2/get-consents`, no session | 401 | 401 | PASS |
| E8 | `POST /api/auth/oauth2/token`, bad refresh token and client | 400 `invalid_client`, `Cache-Control: no-store` | (inventory only) | PASS |
| E9 | Refresh with a revoked grant | not run (needs a real grant; covered by F2 under yes 4) | | not run |
| E10 | `list_locations` through the connector | for the chief | | not run by deployer |
| E11 | Workers Logs after the deploy | see below | | see below |
| E12 | Bodiless `POST /logout`, `DELETE /mcp` per HTTP version | not run: optional, `workers/app.ts` and `body-limit.ts` unchanged | | not run |

Note on the brief's "studio issuer": the issuer is `https://inventory.cimelia.pl/api/auth` on both hosts. That is what the preflight's E2 expects, since `BETTER_AUTH_URL` is still inventory until domain-switch B.

### E11. Workers Logs

Read through the Cloudflare MCP (Workers Observability telemetry query, `$workers.scriptName = cimelia-inventory`). Window: 2026-12-04T06:47:40Z to 06:53:30Z, about 5.5 minutes after the deploy finished. The query was read at 06:52Z, so the last minute or so may not have been ingested yet.

| Measure | Result |
|---|---|
| Events | 21, all from version `95636287`, all between 06:48:03Z and 06:48:06Z. All 21 are the smoke requests above |
| Status | 200 ×6, 302 ×2, 400 ×1 (E8), 401 ×6 (E4, E5, E7), 404 ×6 (E2 bare, E6) |
| Exceptions / non-`ok` outcomes / error-level logs | 0 |
| 5xx, `/mcp` 503, token endpoint 500 | 0 |
| Other traffic | none in the window. That is normal at this traffic level (92 `/mcp` requests in 7 days), so E11 shows the smoke requests were clean but says nothing yet about real clients |

`wrangler tail` was not used; Workers Logs covered the same window. The MCP sandbox clock lagged the local clock by about 3 minutes, so the window end was set explicitly.

**E11: PASS** (within the limits above).

After the deploy, `wrangler deployments status` still shows `95636287` at 100%, and the studio working tree is still clean.

## Rollback

- Not needed: no trigger from preflight §7 fired.
- Target, if needed later: `pnpm --dir studio exec wrangler rollback 86065bd5-0a23-44af-9aff-05c92e2c4a54 --message "Roll back the OAuth revoke fix"` (yes 8; see preflight §7 for what a rollback does not undo).

## Not run

- Every D1 read or write, including `check.sql` (step F is yes 4), migrations, secrets, push, any other Cloudflare change.
- E9, E10, E12 (above).

## Post-deploy reads (yes 4)

Approval, as quoted by the chief: "Yes 4", in reply to "Yes 4: run the 5 `check.sql` reads again on production and read the Worker logs, or not yet?". Scope: the 5 `check.sql` SELECTs, one at a time, plus a Worker logs read since the deploy. No DELETE, INSERT or UPDATE, no deploy, no other change.

### F. `check.sql` after the deploy

Run 2026-12-04 between 06:51:29Z and 06:51:42Z (local clock), from the repo root, one command each, stdin closed, never `--file`:
`pnpm --dir studio exec wrangler d1 execute cimelia-inventory --remote --json --command "$S"`, where `$S` was read with `sed -n` from `studio/scripts/oauth-revoke-cleanup/check.sql` (lines 21–22, 25–32, 35–42, 47–54, 57–60). Each range runs exactly from `SELECT` to its `;`, so the text is byte-identical to the file. No ids were pasted. No command asked anything. Every exit code was 0. Every output was the raw `[{ results, success, meta }]` array with `success: true`, `meta.changes: 0`, `rows_written: 0`, `changed_db: false`.

| Check | Result rows | rows_read | Pass |
|---|---|---|---|
| check 1 (`skip_consent_clients`) | `[{"check_name":"skip_consent_clients","n":0}]` | 1 | yes (still 0) |
| check 2 (`leftover_refresh_tokens`) | `[{"check_name":"leftover_refresh_tokens","n":0}]` | 40 | yes |
| check 3 (`leftover_access_tokens`) | `[{"check_name":"leftover_access_tokens","n":0}]` | 1 | yes |
| check 4 (reconnected pairs) | `[]` (empty row set) | 14 | yes |
| check 5 (live opaque access tokens by client) | `[]` (empty row set) | 1 | yes |

### Merged lists (plan §3.10 order 3)

- **Check 4, reconnected pairs (user_id, client_id):** before the deploy (§11 of the preflight) none; after the deploy none. **Union: empty.**
- **Check 5, clients with live opaque access tokens:** before none; after none. **Union: empty.** No client is known to get 400 `invalid_target`.

So **order 4 (end each reconnected pair, yes 5) has nothing to do**. **Order 5 (`sweep.sql`, yes 6) would delete 0 rows**, since checks 2 and 3 are both 0. Whether to run it as a no-op, or skip it, is the user's call. Running it would settle R25 for DELETEs (`meta.changes` on a DELETE), which is otherwise still open.

### F2. Worker logs since the deploy

Workers Logs through the Cloudflare MCP, `$workers.scriptName = cimelia-inventory`, window 06:47:00Z to 07:00:00Z. Events seen: 24, from 06:48:03Z to 06:51:09Z, all on version `95636287`.

| Item | Result |
|---|---|
| Smoke requests (curl, 06:48:03–06:48:06Z) | 21, as in E11 |
| Real `/mcp` traffic | 3 × `POST https://inventory.cimelia.pl/mcp` → **200**, 06:51:08–06:51:09Z, UA `claude-code/2.1.334 (claude-desktop, agent-sdk/0.3…)`. This is likely the chief's E10 `list_locations` call. It shows a connector with a valid grant still works after the fix |
| Token endpoint (`/api/auth/oauth2/token`) | only the E8 smoke request (400 `invalid_client`). No real refreshes yet |
| 400 `invalid_grant` / `invalid_target` | 0 |
| 5xx, `/mcp` 503, exceptions, error-level logs | 0 |

The refresh check from §8.2 (a token refresh 200 from the remaining connector after about an hour) is not covered yet: no refresh has happened since the deploy.

## Final reads (yes 5)

Approval, as quoted by the chief: "Yes 5, wait for B", in reply to "Should I run yes 5 now (the final read-only check and log read) while you stay disconnected until Deploy B, or do you want to reconnect to inventory first?". Scope: the 5 `check.sql` SELECTs and a Worker logs read since 06:51Z. Read-only.

Numbering: this is the preflight's **yes 7** (step I). The chief relabelled it yes 5, because preflight yes 5 (pair deletes) and yes 6 (`sweep.sql`) fell away: the merged pair list was empty, and the chief skipped the sweep, which would have deleted 0 rows.

### I. `check.sql`, last run

Run 2026-12-04 between 07:02:59Z and 07:03:17Z. Same method as F: from the repo root, `$S` read with `sed -n` from `check.sql` (unchanged vs `HEAD`, lines 21–22, 25–32, 35–42, 47–54, 57–60), one command each, stdin closed, no `--file`. Nothing asked. Every exit code was 0. Every output had a `results` array, `success: true`, `changes: 0`, `rows_written: 0`, `changed_db: false`.

| Check | Result rows | rows_read (F → I) | Pass |
|---|---|---|---|
| check 1 | `n: 0` | 1 → 2 | yes |
| check 2 | `n: 0` | 40 → 5 | yes (AC14) |
| check 3 | `n: 0` | 1 → 1 | yes (AC14) |
| check 4 | `[]` | 14 → 2 | yes (AC14) |
| check 5 | `[]` | 1 → 1 | yes |

**AC14 is met:** checks 1, 2 and 3 are 0, and check 4 is empty.

Was the user's old consent and its tokens removed? `check.sql` prints no per-user or per-client counts, so the reads cannot show it directly, and no other query was in scope. `rows_read` is only an indirect sign: the refresh-token scan fell from 40 to 5 rows, the consent scan from 14 to 2, and the client scan rose from 1 to 2. That fits the Disconnect deleting the old grant's rows, and one new client registering at 06:59:46Z (below). If a direct proof is wanted, it needs a per-client count query and its own yes.

### F2/I. Worker logs, 06:51Z to 07:10Z

Workers Logs through the Cloudflare MCP. 40 events, of which 39 were on `95636287` (one exception noted below). Static assets are left out of this list.

| Time (Z) | Event | Meaning |
|---|---|---|
| 06:51:08–09 | 3 × `POST /mcp` 200 (`claude-code/2.1.334 (claude-desktop…)`) | old connector still working before the Disconnect (E10) |
| 06:58:39–47 | sign-in, `GET /settings` | user opens Settings |
| 06:58:49 | `POST /settings.data` 200 | **the Disconnect (AC13)** |
| 06:59:30 | `POST /mcp` **401** (claude-desktop) | old install refused |
| 06:59:31 | `POST /api/auth/oauth2/token` **400** (claude-desktop) | old install's refresh refused. The logs hold the status only, not the body, so the error code (`invalid_grant`) is **not visible** here |
| 06:59:32 | `POST /mcp` **401** (claude-desktop) | refused again, then the client fetches the metadata |
| 06:59:32 | `POST /mcp` on **`86065bd5`**, outcome `canceled`, no status | a long-lived `/mcp` stream opened on the old version before the deploy, closed by the client when it was signed out. Not an error and not a 5xx |
| 06:59:46 | `POST /api/auth/oauth2/register` **201** (`Bun/1.4.6`) | **a new OAuth client registered** (dynamic registration) |
| 06:59:47–07:01:56 | `authorize` 302, sign-in, `GET /oauth/consent` 200, `POST /oauth/consent.data` 202 | **new consent given** |
| 07:01:58 | `POST /api/auth/oauth2/token` **200** (`Bun/1.4.6`) | code exchange for the new grant |
| 07:01:59–07:02:00 | 3 × `POST /mcp` **200** (claude-desktop) | the reconnected connector works |

- **5xx / `/mcp` 503 / exceptions / error-level logs:** 0.
- **400 `invalid_target`:** none seen. The one token 400 is the old install's refused refresh.
- **Reconnect: yes.** The user reconnected Claude Code between 06:59:46Z and 07:02:00Z, even though the reply was "wait for B". It came in under a **new client id** (a new registration), so this is the preflight §8.1 "different ids" case: the old grant stays revoked and the new one works. Check 4 is still empty after the reconnect, as it should be, because the new consent has no older token rows under its pair.

### Release status: DONE

- **Code:** live as `95636287`, from `d2e339f`.
- **AC13:**
  - the Disconnect at 06:58:49Z cut the old install off: `/mcp` 401, token 400;
  - a fresh connection works: register 201, consent, token 200, `/mcp` 200.
- **AC14:** checks 1–3 are 0 and check 4 is empty.
- **Incidents:** no 5xx and no `/mcp` 503 since the deploy. No rollback.

Open follow-ups, none of them blocking:
1. **§8.2 refresh check:** the new connector's first refresh, about an hour after 07:01:58Z, should show `POST /api/auth/oauth2/token` 200 from `Bun/1.4.6`. A later log read is needed (the chief or a next session).
2. **R25 for DELETEs** (`meta.changes` on a DELETE) stays unverified, because the sweep was skipped.
3. **The token 400's error code** was not checked: Workers Logs do not hold response bodies.
4. **The user's "wait for B":** they reconnected anyway. If they meant to stay disconnected until Deploy B, they can Disconnect the new Claude Code app in Settings again.
5. **Traces** (`observability.traces.enabled`) are still off (preflight §8.3 item 6).

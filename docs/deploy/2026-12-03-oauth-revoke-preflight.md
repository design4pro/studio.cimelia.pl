# OAuth revoke fix: preflight (2026-12-03)

Phase: preflight, read-only. Nothing changed in Cloudflare, git or GitHub. No push, no deploy, **no remote D1 query** (not even `migrations list`). Cloudflare reads were limited to the deployment list, the live version's bindings and Workers Logs.

Plan: `docs/plans/oauth-revoke-tokens.md` rev 3.2: §3.10 (cleanup, orders 1–6), steps 4.12–4.16, AC13, AC14. Verifier loop 2: PASS (per the brief).
Templates: `2026-12-03-studio-deploy-a-preflight.md`, `2026-12-03-studio-deploy-a.md`.

## Verdict: GO, with conditions

The code, the build and the config are ready. Nothing needs a rebase. The release can start when the user gives the yeses in §9, in order, each at its step. Two things are open until the first remote read (step B), and both are stop rules there, not blockers now:
1. `check 1 of 5` (`skip_consent` clients) must be 0.
2. `migrations list --remote` must say "No migrations to apply". I did not run it, because the brief forbids remote D1 reads, and I cannot show that the Deploy A preflight ran it under the same rule. It is therefore part of yes 2.

## 1. Commit, branch and local checks

| Item | Result |
|---|---|
| Repo | `design4pro/studio.cimelia.pl` (private; renamed from `inventory.cimelia.pl`). `origin` already points at the new name |
| Branch | `fix/oauth-revoke-tokens` at `e2d189a`. Working tree clean. **Not pushed** (no remote branch; `git ls-remote` read) |
| Base | Cut from `66c4acf` (12 commits on top). `origin/main` = `86a7e9e` = merge of PR #3, parents `fc27fe9` and `66c4acf`. Trees: `66c4acf^{tree}` = `86a7e9e^{tree}` = `71d50528…`. Local `main` is stale at `fc27fe9` (14 behind `origin/main`). Nothing to do about it in this release: the deploy runs from a `git archive` of the merge commit |
| Rebase or merge needed? | **No.** `merge-base(origin/main, branch)` = `66c4acf`. `git merge-tree --write-tree origin/main fix/oauth-revoke-tokens` gives tree `3b30c48fe5ea9efe5688a3c8a0a4fc4dc04f4cb8`, which is **identical** to the branch tip's tree. So a merge commit on `main` must have tree `3b30c48…`; the deployer checks this before the deploy (step D1). Plan step 4.12: Deploy A shipped from `86a7e9e`, whose tree equals `66c4acf`, so the condition "rebase if it moved past `66c4acf`" does not apply |
| Diff vs `origin/main` | 23 files, +2924/−171. App: `app/lib/schemas.ts`, locales en/pl, `app/routes/settings.tsx`, `app/server/auth-options.ts`, `app/server/auth.ts`, `app/server/inventory/{connected-apps,index}.ts`, `app/server/mcp/handler.ts`, `app/server/oauth-grant-hooks.ts`. Plus `scripts/oauth-revoke-cleanup/`, tests and e2e logs |
| Unchanged vs `86a7e9e` | `wrangler.jsonc`, `vite.config.ts`, `package.json`, `pnpm-lock.yaml`, `workers/`, `migrations/`, `app/server/db/schema.ts`, `app/server/db/auth-schema.ts`, `app/server/body-limit.ts` (`git diff --quiet`) |
| Branch B | `feat/studio-domain-switch-b` (`bccc77d`) stays local. Do not push it with this branch |
| CI | No run for `e2d189a` (not pushed). Last runs all green; `86a7e9e` (Deploy A, live) passed: run 47206763421 |
| Clean build | `git archive e2d189a` into `scratchpad/or-build`, fresh `pnpm install --frozen-lockfile`. Archive holds only tracked files, so no `.dev.vars`/`.env*` (I did not list or test for them: the secrets hook forbids it) |
| `pnpm typecheck` | pass |
| `pnpm test` | pass: **43 files, 1538 passed, 1 skipped** (Deploy A: 39 files, 1454) |
| `pnpm build` | pass. Only warning: "Missing required secrets: BETTER_AUTH_SECRET", expected in a copy with no secrets file |
| wrangler | 4.170.0 (lockfile). 4.171.0 exists; do not upgrade in this release |

## 2. Built config (`build/server/wrangler.json`) vs Deploy A

Same as Deploy A's preflight §2 in every field; only code changed.

| Field | Built (`e2d189a`) | Live `86065bd5` (API) | Same |
|---|---|---|---|
| `vars.BETTER_AUTH_URL` | `https://inventory.cimelia.pl` | same | yes |
| `vars.AUTH_EXTRA_ORIGINS` | `https://studio.cimelia.pl` | same | yes |
| `vars.REDIRECT_HOSTS` | `""` | `""` | yes |
| `routes` | inventory + studio, both `custom_domain: true` | (attached since Deploy A) | yes |
| `workers_dev` / `preview_urls` | `true` / **`false`** | (subdomain `previews_enabled: false` since A) | yes |
| D1 | `DB` → `cimelia-inventory` `05c0a961-…` | `DB` d1 | yes |
| R2 | `IMAGES` → `cimelia-inventory-images` | `IMAGES` r2_bucket | yes |
| Secrets | `secrets.required: ["BETTER_AUTH_SECRET"]` | `BETTER_AUTH_SECRET` secret_text | yes |
| Runtime | compat `2026-11-29`, `nodejs_compat`, observability on, source maps on, no KV/DO/services/triggers | compat `2026-11-29`, `nodejs_compat` | yes |

No new secrets, bindings or vars. `wrangler.jsonc` itself is byte-identical to `86a7e9e`.

## 3. Cloudflare state (read-only)

| Check | Result |
|---|---|
| Live deployment | `86065bd5-0a23-44af-9aff-05c92e2c4a54` at 100%, created 2026-12-03T21:28:50Z (`wrangler deployments status`). **Rollback target** |
| Earlier versions | `d6afd581` (release 1), `79c8ec4d`. Not rollback targets for this release |
| Traffic, last 7 days (Workers Logs) | 3654 events in all; **92 on `/mcp`** |

## 4. D1 migrations

- The branch adds none: no file under `migrations/`, no change to `schema.ts` or `auth-schema.ts`. Local `migrations/`: `0000_init`, `0001_talented_johnny_storm`, `0002_loose_morph`, as at Deploy A.
- Deploy A's execute record (21:28Z today) says the remote list showed "No migrations to apply!", and nothing has been deployed since.
- **Remote list: not run.** `wrangler d1 migrations list --remote` reads the remote `d1_migrations` table, so it is a remote D1 read. The brief allows it only if I ran it under the same rules in the Deploy A preflight. That preflight did run it, but I cannot show that the "no remote reads without a yes" rule applied then. It is part of **yes 2** (step B0).
- No `db:migrate:remote` in this release. No time-travel bookmark is needed for the code. The cleanup deletes are covered in §7.

## 5. R25 (wrangler `--remote --json --command`): source read, still to confirm on the first run

From the wrangler 4.170.0 source (`wrangler-dist/cli.js`, `src/d1/execute.ts`):
- `executeRemotely` asks its only question ("D1 database will be unavailable … Ok to proceed?") **only when `input.file` is set**. With `--command`, it POSTs the SQL to D1's `query` API and returns the API's answer as it is.
- With `--json`, the handler sets the log level to `error` and prints `JSON.stringify(response)`. That is the raw API array of `{ results, success, meta }`.
- `shouldPrompt` is `isTTY && !yes && !json`, so it is false anyway. `d1 execute` with `--command` never asks.
- Whether the API's `meta` carries `changes` is **not** in wrangler's code. It comes from D1. So R25 stays `unverified` for DELETEs until the first DELETE prints `meta.changes` (stop rule below). For SELECTs it is settled when check 1 prints its row.

## 6. Execute sequence

Notation:
- `WD` = `pnpm --dir studio exec wrangler d1 execute cimelia-inventory --remote --json --command`
- `<check N>` = the statement under the `check N of 5` label in `studio/scripts/oauth-revoke-cleanup/check.sql`, from `SELECT` to its `;`, pasted between double quotes. The headers say the statements hold no `"`, `$` or backtick. I confirmed this by reading both files.
- Never `--file` with `--remote`.

Every SQL step has these **stop rules**. Stop and report if any of them happens:
- an output has no `results` rows for a SELECT, or no `meta.changes` for a DELETE;
- anything asks to confirm;
- a command fails;
- for a DELETE, the change count is far from what the last check predicted.

### A. Push the branch and open the PR. **Yes 1**

```sh
git -C studio push -u origin fix/oauth-revoke-tokens        # this branch only; never --all, never feat/studio-domain-switch-b
gh pr create -R design4pro/studio.cimelia.pl --base main --head fix/oauth-revoke-tokens \
  --title "Disconnect really cuts a connected app off (OAuth revoke fix)" --body-file <prepared body>
gh pr checks -R design4pro/studio.cimelia.pl --watch         # CI "check" must be green
```
- Stop if CI fails, or if GitGuardian reports a finding the user has not tagged (§8.3).
- R25: not involved.

### B. Remote reads before the deploy: `check.sql` and the migrations list. **Yes 2** (remote reads)

Run this before the deploy, and at any point relative to A and C. It must come before D. After B, the user does not click Disconnect or connect an app again until H is done.

```sh
pnpm --dir studio exec wrangler d1 migrations list cimelia-inventory --remote   # B0: must say "No migrations to apply!"
WD "<check 1>"   # skip_consent_clients
WD "<check 2>"   # leftover_refresh_tokens
WD "<check 3>"   # leftover_access_tokens
WD "<check 4>"   # reconnected pairs (user_id, client_id): KEEP this list
WD "<check 5>"   # live opaque access tokens by client_id (Q7 (a): these clients get 400 after the fix)
```
- **Stop rules:**
  - B0 lists a pending migration: stop, and the plan needs a revision.
  - **Check 1 is not 0: stop.** The fix would lock those clients out, and the plan needs a revision.
  - Any check prints no result rows. A check 4 or check 5 with an empty `results: []` is fine; it is still a row set.
- Show the user: the check 1 count, the check 2 and 3 counts, the check 4 list, and the check 5 clients with their counts.
- **R25 for SELECTs** is settled by check 1. It must print `[{"results":[{"check_name":"skip_consent_clients","n":…}],"success":true,"meta":{…}}]`. If the output holds only totals and no rows, stop.

### C. The user merges the PR in GitHub

The agent never merges. Use a merge commit, not a squash: then `main`'s tree is `3b30c48…`.

### D. Deploy from `main`. **Yes 3** (its own yes)

Plan §3.10 order 2 and step 4.13 ask for its own yes for the deploy. So, unlike Deploy A, the PR yes does not cover it. If the user explicitly says that one yes covers A and D, record that wording.

```sh
# D1 read-only: confirm the merge
gh pr view <n> -R design4pro/studio.cimelia.pl --json state,mergeCommit
git -C studio fetch origin                                     # local refs only
git -C studio rev-parse origin/main^{tree}                     # must be 3b30c48fe5ea9efe5688a3c8a0a4fc4dc04f4cb8
git -C studio merge-base --is-ancestor e2d189a origin/main     # the fix is in main
gh run list -R design4pro/studio.cimelia.pl -b main -L 1       # CI on the merge commit: success (or running, if the yes allows it)
# D2 build in a clean copy of the merge commit (the main checkout stays on its branch)
D=<scratch>/or-deploy; mkdir -p $D && git -C studio archive origin/main | tar -x -C $D
pnpm --dir $D install --frozen-lockfile && pnpm --dir $D typecheck && pnpm --dir $D test
pnpm --dir $D exec wrangler deployments status                  # must still be 86065bd5
# D3 deploy
pnpm --dir $D run deploy
jq '{vars,routes,workers_dev,preview_urls}' $D/build/server/wrangler.json   # same as §2
pnpm --dir $D exec wrangler deployments status                  # note the new version id
```
- **Stop rules:**
  - the tree is not `3b30c48…`;
  - CI is red;
  - the live version is not `86065bd5` (someone else deployed);
  - the built config differs from §2.
- No `db:migrate:remote`.
- R25: not involved.

### E. Smoke checks after the deploy (agent, no user needed; under yes 3)

`H` = each of `https://inventory.cimelia.pl` and `https://studio.cimelia.pl`.

| Row | Command / check | Pass |
|---|---|---|
| E1 | `curl -sI $H/`, then `curl -s $H/login \| grep -o '<title>[^<]*'` | 302 → `/login`; 200, "Sign in · Cimelia Studio" |
| E2 | `curl -s $H/.well-known/oauth-authorization-server/api/auth \| jq -e .issuer` (also the bare `/.well-known/oauth-authorization-server`, which gave 404 at A and release 1) | valid JSON, issuer `https://inventory.cimelia.pl/api/auth` |
| E3 | `curl -s $H/.well-known/oauth-protected-resource/mcp \| jq -r .resource` | `https://inventory.cimelia.pl/mcp` |
| E4 | `curl -si -X POST $H/mcp -H 'Content-Type: application/json' -d '{}'` (no token) | 401; `WWW-Authenticate: Bearer resource_metadata="https://inventory.cimelia.pl/.well-known/oauth-protected-resource/mcp"`; same shape as DA6 |
| E5 | `curl -si -X POST $H/mcp -H 'Authorization: Bearer not-a-token' -H 'Content-Type: application/json' -d '{}'` | 401 with `error="invalid_token"`, JSON-RPC body; not 503 |
| E6 | Disabled paths: `curl -s -o /dev/null -w '%{http_code}' -X POST $H/api/auth/oauth2/delete-consent -H "Origin: $H" -H 'Content-Type: application/json' -d '{}'`, and the same for `/api/auth/oauth2/update-consent` | **404** on both hosts (AC19, P11) |
| E7 | Control: `curl -s -o /dev/null -w '%{http_code}' $H/api/auth/oauth2/get-consents` (no session) | 401, **not** 404 (the endpoint stays on) |
| E8 | Token endpoint, no user: `curl -si -X POST https://inventory.cimelia.pl/api/auth/oauth2/token -d 'grant_type=refresh_token&refresh_token=not-a-token&client_id=not-a-client'` | 4xx `invalid_client`/`invalid_grant`, `Cache-Control: no-store`, no 500 (proves the after-hook does not break error answers) |
| E9 | Refresh with a revoked grant | **Not run by the agent.** It needs a real grant. Making one in production means creating a test account and client, which needs a yes, and the plan does not ask for it. Covered instead by the logs in step F2, after the user's AC13 Disconnect: the old install's next refresh shows `POST /api/auth/oauth2/token` 400, and its `/mcp` calls show 401 |
| E10 | The chief runs `list_locations` through the existing Claude Code connector on inventory (like DA11) | normal answer, no 401 |
| E11 | `pnpm --dir $D exec wrangler tail cimelia-inventory --format json` for 2 minutes, plus Workers Logs through the Cloudflare MCP | 0 exceptions, 0 5xx, **0 `/mcp` 503**, no 500 on `/api/auth/oauth2/token` |
| E12 (optional) | Bodiless `POST /logout` and `DELETE /mcp` with `--http1.1`, `--http2`, `/opt/homebrew/opt/curl/bin/curl --http3-only` | never 411. **Not required:** `workers/app.ts` and `body-limit.ts` are unchanged |

Production rows S1–S6 (browser, test app) are **not run by the agent**, for the same reason as E9. They passed locally (`studio/e2e/oauth-revoke.smoke.md`, AC15). The user's Disconnect in AC13 is the production S1.

### F. `check.sql` again after the deploy, and merge the lists. **Yes 4** (remote reads)

```sh
WD "<check 1>"; WD "<check 2>"; WD "<check 3>"; WD "<check 4>"; WD "<check 5>"   # one command each
```
- Run this soon after D. Every token request or consent by a user now sweeps that user's old rows, which wipes the check 4 sign. That is why the list from B is kept.
- Merge the check 4 lists from B and F: the union of (`user_id`, `client_id`).
- Show the user: the counts, the merged list, and for each pair whether it is the user's own. The user can tell from their own user id, which the chief can read in their session or Settings. **Do not guess.**
- Stop rules: as in B. Check 1 must still be 0.
- **F2:** after the user's AC13 Disconnect (§5 below), read the Workers Logs for the old install: token 400 or `/mcp` 401 `access revoked`. This stands in for E9.

### G. End each reconnected pair in the merged list. **Yes 5** (one yes per pair)

- **The user's own pair:** the user clicks **Disconnect** for that app in Settings (now `revoke()`). This is the same act as AC13, so do it there. Then re-read check 4 (under yes 4 or 6) to confirm the pair is gone.
- **Another user's pair:**
  1. Check both ids. If either contains `'`, `"`, `` ` ``, `$` or `\`, stop and ask. A CIMD `client_id` is a URL chosen by the client.
  2. Run the three deletes, each on its own:
  ```sh
  WD "DELETE FROM oauth_access_token WHERE user_id = '<user_id>' AND client_id = '<client_id>';"
  WD "DELETE FROM oauth_refresh_token WHERE user_id = '<user_id>' AND client_id = '<client_id>';"
  WD "DELETE FROM oauth_consent WHERE user_id = '<user_id>' AND client_id = '<client_id>';"
  ```
  3. Report `meta.changes` for each before running the next.
- If the merged list is empty, G is skipped and needs no yes.
- **Stop rules:** no `meta.changes`; anything asks; a failure. Running all three again from the first is safe.
- **R25 for DELETEs** is settled by the first DELETE run, here or in H. The output must hold `meta.changes` (a number) and ask nothing.

### H. `sweep.sql`, the two DELETEs. **Yes 6** (its own yes, given separately from G)

Only after every pair in G has ended.

```sh
WD "<delete 1 of 2>"   # oauth_access_token: report meta.changes, compare with check 3
WD "<delete 2 of 2>"   # oauth_refresh_token: report meta.changes, compare with check 2
```
- Stop rules: as in G.
- Expect `changes` to be at most the F counts (check 3, then check 2), plus a few for rows that have gone stale since F. A much larger number means stop and report.
- If G was skipped, delete 1 settles R25 for DELETEs.

### I. `check.sql` again. **Yes 7** (remote reads)

```sh
WD "<check 1>"; WD "<check 2>"; WD "<check 3>"; WD "<check 4>"; WD "<check 5>"
```
- Must show: check 1 = 0, check 2 = 0, check 3 = 0, and check 4 empty. Check 5 is for information.
- Then AC14 is met, and domain-switch 4.16 may start.
- The deployer writes the record `docs/deploy/2026-12-03-oauth-revoke.md`, with every count and change count in it.

## 7. Rollback

- **Command** (yes 8, only if a trigger fires; a rollback without a yes is not covered unless the brief allows it in advance):
  `pnpm --dir studio exec wrangler rollback 86065bd5-0a23-44af-9aff-05c92e2c4a54 --message "Roll back the OAuth revoke fix"`.
  Without a TTY, wrangler takes the default answers to its prompts. The secrets are unchanged since `86065bd5`, so the "secrets changed" confirm does not appear.
- **Trigger:** any of these:
  - E1–E7 fail on inventory;
  - E10 fails while the connector's consent exists. That means a valid grant got `access revoked`, so `isGranted` is wrong;
  - E11 shows exceptions, a run of 5xx, any `/mcp` 503 (a D1 error on the consent read), or 500s on the token endpoint;
  - Settings or sign-in is broken.
- **Not a trigger:**
  - an old or leftover install that gets 401 or 400 (intended);
  - a client listed in check 5 that gets `invalid_target` (Q7 (a), intended and announced).
- **What a rollback does not undo:**
  - Deleted token rows and consents stay deleted. That is acceptable: they belonged to revoked grants or leftover families. A live grant the user ended in G must be connected again by hand.
  - The bug comes back: `/oauth2/delete-consent` is on again, and leftovers work.
  - Rows the hooks swept before the rollback stay gone.
  - Data in the inventory tables is never touched.
- **Time travel:** D1 Time Travel could restore the database to a moment before H. It would also undo every write made since then, so it is not part of the plan. Note the time just before G and H in the record anyway.

## 8. User steps after the deploy

### 8.1 AC13: the old Claude Code connection (domain-switch 4.16)

1. First find out whether the old and new Claude Code connectors share one `client_id`. There are two ways:
   - the connectors' own settings, which needs no remote read;
   - or the user's `oauth_consent` rows, a remote read that needs a yes.
   Settings shows one entry per client id. Two Claude Code entries mean different ids.
2. **Different ids:**
   - In Settings, Disconnect the old one. It is no longer listed.
   - The new connector still runs a read-only tool, such as `list_locations` (DB16).
   - The old install's next call gets 401 `access revoked`. This shows in the logs (F2).
3. **Same id (CIMD):**
   - Show the user the note from plan §7.3 first:
     > If both Claude Code connectors use the same app ID, Settings shows them as a single app. Disconnecting it signs out every Claude Code install on your account. Afterwards, connect the one you want to keep again; it will ask you to approve access once more. The old one stays signed out.
   - Then Disconnect the app. The new connector gets 401 on `/mcp`.
   - Connect the new connector again (consent page). DB16 passes. The old install stays signed out.
4. Timing: if that app is in the merged check 4 list, this Disconnect **is** its G step, under yes 5.

### 8.2 The MCP connector keeps working

- After AC13, the remaining connector:
  - runs `list_locations`;
  - refreshes its token at least once without a 400. Check this after an hour: the access token lives 3600 s, and Workers Logs should show `POST /api/auth/oauth2/token` 200 from its user agent.
- If it gets `invalid_target`, its grant has no `resource`, and the client must be connected again with `resource`. Nothing seen so far points to that (§8.3, item 1).

### 8.3 Risks

1. **Q7 (a): the token hook refuses grants with no `resource`.** Which clients could be affected:
   - Workers Logs for the last 7 days show these OAuth clients on production:
     - `Bun/1.4.6`: 40 × `POST /api/auth/oauth2/token`, all 200. This is the Claude Code CLI's runtime.
     - `claude-code/2.1.334 (claude-desktop, agent-sdk/0.3.334)` on `/mcp`: 200, plus status 0 for aborted streams.
     - `node`: `POST /mcp` 200, and one `POST /api/auth/oauth2/register` 201.
   - A 200 on `/mcp` needs a JWT, and a JWT needs a `resource` (fact e). So **every client seen using `/mcp` in production sends `resource` and is not affected**. DA11 showed the same for the Claude Code connector.
   - A client that only uses the token endpoint plus userinfo would be affected. None is known, and the app has none.
   - Check 5 in B is the authoritative list. If it names a client, tell the user before D: that client gets 400 `invalid_target` on its next refresh and must be connected again with `resource`.
   - Logs keep 7 days, so a client idle for longer would not show here.
2. **D1 load from `isGranted`:**
   - One indexed `SELECT … LIMIT 1` per `/mcp` request. `oauth_consent` has indexes on `user_id` and on `client_id`.
   - Each refresh or code exchange adds one 3-statement batch.
   - At 92 `/mcp` requests in 7 days, this is far below any D1 limit, with no cost concern and latency of a few ms per call.
   - A D1 outage now gives `/mcp` 503 instead of working (fail closed, AC18). Accepted by the plan.
   - No caching, by design.
3. **GitGuardian:**
   - It runs on PRs. PR #1 (1 finding) and PR #3 (2 findings) were tagged by the user as test credentials, so the check shows "skipped". PR #2 was clean.
   - This diff adds no literal secrets. I scanned `+` lines in `test/` and `e2e/`: passwords, client secrets and keys are all generated at runtime (`pw-${crypto.randomUUID()}`, `crypto.subtle` key pairs, `env.BETTER_AUTH_SECRET`).
   - Possible false positives: the `client_secret_post` and `client_secret` field names in `test/connected-apps.test.ts`.
   - If GitGuardian flags something, the user triages it in the GitGuardian dashboard before merging. The agent does not tag findings.
4. **Wiping the check 4 sign:**
   - Any token refresh after D sweeps the old rows that make a pair visible. F runs right after D, and B's list is kept.
   - A pair whose user refreshes between D and F is still in B's list. Only a reconnect between B and D could escape both lists. Hence the rule: no Disconnect or reconnect between B and D.
5. **Shared client ids (CIMD):** Disconnect signs out every install that uses that id (§8.1 note).
6. **Observability:** `observability.enabled` is on, but traces are not (`observability.traces.enabled` is not set). This does not block the release. Follow-up.

## 9. Yeses the user must give, in order

1. **Yes 1:** push `fix/oauth-revoke-tokens` (this branch only) and open the PR to `main` (A).
2. **Yes 2:** remote reads before the deploy: `wrangler d1 migrations list --remote`, and the 5 `check.sql` SELECTs, one by one (B).
3. *(user act)* Merge the PR with a merge commit (C).
4. **Yes 3:** deploy `main` (the merge commit) to production, with the agent smoke rows E1–E12 (D, E).
5. **Yes 4:** remote reads after the deploy: the 5 `check.sql` SELECTs again (F). It also covers the F2 log read, which is not D1.
6. *(user act)* AC13: Disconnect the old Claude Code connection in Settings, and connect again if the id is shared (§8.1).
7. **Yes 5:** end the reconnected pairs in the merged list, one yes per pair. The user's own pair is ended by their Disconnect in step 6. Not needed if the list is empty (G).
8. **Yes 6:** run `sweep.sql` `delete 1 of 2`, then `delete 2 of 2`. This is a separate answer from yes 5 (H).
9. **Yes 7:** remote reads: the 5 `check.sql` SELECTs for the last time (I).
10. **Yes 8, only if a trigger fires:** `wrangler rollback 86065bd5-…`.

## 10. Not checked

- CI on the PR commit, and GitGuardian on this PR: possible only after yes 1.
- The remote migrations list and all `check.sql` counts: they need yeses 2, 4 and 7.
- R25 for DELETEs (`meta.changes`): settled at the first DELETE.
- Which pair, if any, is the user's own: known only after B and F.

## 11. Pre-deploy remote reads (yes 2)

Run 2026-12-04, finished 06:33:52Z, by the deployer under the user's "Yes 2" (quoted by the chief). Run from the repo root, one command each, stdin closed (`</dev/null`), never `--file`. Studio repo at the time: branch `fix/oauth-revoke-tokens` at `dde9cf0`, working tree clean, tracking `origin/fix/oauth-revoke-tokens`. Each pasted statement was checked against `scripts/oauth-revoke-cleanup/check.sql`: identical text, no `"`, `$` or backtick, and its only `'` are SQL literals (`'skip_consent_clients'`, `'%s'`, `'now'`…). No ids were pasted. No command asked anything. Every exit code was 0.

`WD` = `pnpm --dir studio exec wrangler d1 execute cimelia-inventory --remote --json --command`

| Step | Command | Result rows | Pass |
|---|---|---|---|
| B0 | `pnpm --dir studio exec wrangler d1 migrations list cimelia-inventory --remote` | "✅ No migrations to apply!" (wrangler 4.170.0) | yes |
| check 1 | `WD "<check 1>"` | `[{"check_name":"skip_consent_clients","n":0}]` | yes (stop rule not hit) |
| check 2 | `WD "<check 2>"` | `[{"check_name":"leftover_refresh_tokens","n":0}]` (rows_read 40) | yes |
| check 3 | `WD "<check 3>"` | `[{"check_name":"leftover_access_tokens","n":0}]` | yes |
| check 4 | `WD "<check 4>"` | `[]` (empty row set, rows_read 14) | yes |
| check 5 | `WD "<check 5>"` | `[]` (empty row set) | yes |

**R25(b), SELECT part: verified.** Each `--json` output is the raw API array `[{ "results": [...], "success": true, "meta": {...} }]`, with the SELECT rows in `results` (an empty `[]` for checks 4 and 5). Every `meta` holds `changes` (a number: `0` for each SELECT), plus `changed_db: false`, `rows_read`, `rows_written: 0`, `last_row_id`, `duration`, `size_after: 393216`, `served_by_primary: true`, `total_attempts: 1`. So D1 returns `meta.changes` for statements sent through `--command`. Whether a DELETE reports a non-zero `changes` is still settled only by the first DELETE (G or H).

### Pre-deploy lists (merge with the after-deploy reads in F)

- **Check 4, reconnected pairs (user_id, client_id):** none (empty).
- **Check 5, live opaque access tokens by client_id:** none (empty). No client is known to get 400 `invalid_target` after the fix.

From here until H is done, the user does not click Disconnect or connect an app again (§6 B).

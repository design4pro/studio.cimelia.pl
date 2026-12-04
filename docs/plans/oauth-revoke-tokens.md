# Revoking a connected app really cuts it off (F5)

Status: **plan, rev 3.3 (2026-12-03). Ready for step 4.4.** No app code yet. Security bug, live in production today. It blocks step 4.16 of Deploy B of the domain switch (`docs/plans/studio-domain-switch.md` §3.9, U18).

Rev 3 (2026-12-03): takes in the probe results (commit `00c3fae`), the researcher's D1 docs for R15, and the security audit of rev 2 ("OK with changes", items 1–9). Main changes: the `/mcp` 401 body now carries a message (R10); grants with no `resource` are refused at the token endpoint (Q7, option a); the token hook checks every grant type; `/oauth2/update-consent` is turned off too; the production cleanup also ends pairs that were reconnected under the old code, and its checks start before the deploy; the domain-switch step 4.16 gets a branch for a shared client id. New claims R19–R24, new tests C18b, C22–C28.

Rev 3.1 (2026-12-03): the §3.10 order list and steps 4.13–4.15 now follow the run instructions in the cleanup scripts' headers (commit `758a1c6`) and the security audit's wrangler 4.170.0 finding. `check.sql` runs one statement at a time with `--remote --json --command` and must show its rows; `sweep.sql` was to run with `--remote --file` (replaced in rev 3.2); each production step that writes gets its own yes. AC14 now asks for one yes per write step. The §3.10 "Files" list names the 5 checks, and check 5 uses `strftime`. §3.10 now says the first read-only check runs before the deploy and the deletes run after it. Nothing else changed.

Rev 3.2 (2026-12-03): verifier loop 1. `sweep.sql` no longer runs with `--remote --file`: that goes through D1's import API, which asks to confirm in a terminal (the deployer has none), blocks other queries while it runs, and prints only totals. Now every DELETE, in `sweep.sql` and when ending a reconnected pair, runs on its own with `--remote --json --command` and reports its change count. Changed: §3.10 ("Files", the new "How to run the deletes", orders 4 and 5), steps 4.13–4.15, AC14, §7.1 (new R25), §7.2. The `sweep.sql` header at `758a1c6` still says `--file`; step 4.4 fixes it. Nothing else changed.

Rev 3.3 (2026-12-03): §3.10 now matches the hardened cleanup scripts (security re-audit): the exact `pnpm --dir studio exec wrangler d1 execute cimelia-inventory --remote --json --command` form, the corrected "Never `--file`" reason, the id allow-list plus read check (`n` ≥ 1), pair delete 3 of 3 ≥ 1, and one yes per DELETE statement (chief's decision); step 4.15, AC14, R25 (now half verified) and §7.2 follow.

Inputs:
- Finding F5 and the T10b paragraph in `studio/e2e/domain-switch.smoke.md` ("Run 2"); the T10b tests in `studio/test/probes-domain-switch.test.ts` (commit `bf22f26`).
- Library source, Better Auth 1.7.29: `@better-auth/oauth-provider` (`dist/authorize-BNRNu0Vn.mjs`, `dist/resource-challenge-C6hgNsuG.mjs`), `@better-auth/mcp` (`dist/index.mjs`), `@better-auth/core` (`dist/oauth2/verify.mjs`). Line numbers below are from those files.
- Probes P1–P11: `studio/test/probes-oauth-revoke.test.ts` and `studio/test/oauth-fixtures.ts`, commit `00c3fae` on `fix/oauth-revoke-tokens`. "P7 l. 251" means the test that starts on line 251 of the probe file.
- The researcher's D1 quotes (R15), the security audits of rev 1 and rev 2, all relayed by the chief on 2026-12-03.
- Lessons up to 2026-12-03.

Branch: `fix/oauth-revoke-tokens` in the `studio/` repo, cut from `66c4acf`; the probes are on it at `00c3fae`. Work runs in the **main checkout** (§4.1).

## 1. Goal

When the user clicks **Disconnect** on an app in Settings → Connected apps, that app loses access to their account at once. Its refresh tokens and pending codes stop working, and its access tokens stop working on `/mcp`. Tokens left over from before a Disconnect never come back to life, even when the user later connects the same app again. Other apps and other users are not affected.

## 2. Scope

**In scope**
- A new service module that ends one app's access for one user (§3.3).
- The Settings action uses it instead of `/oauth2/delete-consent` (§3.4).
- A check on `/mcp`: a token works only while its user has a consent for its client that is not newer than the token (§3.5).
- A check at the token endpoint on every answer that carries an access token, and a sweep of leftover tokens when the user gives consent (§3.8).
- Refusing grants that carry no `resource`, at the token endpoint (§3.8, Q7).
- Turning off the library's `/oauth2/delete-consent` and `/oauth2/update-consent` endpoints (§3.9).
- A one-time production cleanup of leftover grants, with the user's yes at each production step (§3.10).
- An error message when a disconnect fails (one i18n key, en and pl).
- Tests: flip the T10b pins, plus the new cases in §6.
- A security-auditor review of the diff (required) and a browser smoke run.

**Out of scope**
- Schema changes and migrations. None are needed.
- The `/oauth2/userinfo` and `/oauth2/introspect` window for JWT access tokens (≤ 3600 s). Documented in §3.5, accepted (Q3).
- Changing the access-token lifetime (3600 s).
- Deleting `oauth_client` rows. A client row is not one user's data.
- A scheduled sweep (Cron Trigger). Not needed: P9 passed (§8 Q6).
- Explaining shared client ids inside the app (Q9).

## 3. Design

### 3.1 Why the current revoke fails (facts from the source, now probed)

| # | Fact | Where | Probe |
|---|---|---|---|
| a | `deleteConsentEndpoint` deletes only the `oauth_consent` row | l. 6795 | P11 l. 519 (control) |
| b | `handleRefreshTokenGrant` checks the refresh-token row and never reads consents | l. 2468–2560 | P1 l. 59 |
| c | `/mcp` (`requireMcpAuth`) checks the JWT against the JWKS only; it never reads D1 | mcp l. 236–262; core `verify.mjs` l. 274–292 | P1 l. 59 |
| d | `/oauth2/userinfo` reads no token row and no consent for a JWT | l. 2612–2648 | T10b |
| e | A JWT access token is issued only when the grant has an audience. Only **opaque** tokens get an `oauth_access_token` row. A grant with no `resource` gets opaque tokens, also on refresh, and `/mcp` refuses them (401). `resource` on the authorize request alone is enough for a JWT | l. 1718–1760, 2140 | P2 l. 77, 93, 103, 112 |
| f | A refresh token rotated less than 30 s ago replays its stored answer even if marked `revoked`, when the old token is used first. Using the current revoked token first deletes the whole family | l. 2522–2530 | P4 l. 148, 166 |
| g | The library ends a grant by **deleting** every refresh token for (client, user) (`invalidateRefreshFamily`). Internal, not exported | l. 1795 | P4 l. 166 |
| h | A pending authorization code lives 600 s in `verification`. Deleting token rows does not touch it | l. 2251–2253 | — |
| i | Re-consent with more scopes updates the same row: `created_at` stays, `updated_at` changes. `created_at` is whole seconds | l. 255–283 | P8 l. 304 |
| j | A JWT access token carries `sub` (user id), `azp` and `client_id` (client id), `iat`, `sid`, and `aud` as an array: `[<base>/mcp, <base>/api/auth/oauth2/userinfo]`. A refreshed token carries the same `sub` and `azp`, even when the refresh request has no `resource` | l. 1592–1603 | P2 l. 77, P5 l. 184 |

So a Disconnect leaves access behind in three ways:
1. A JWT access token already handed out works on `/mcp` and userinfo until it expires (up to 3600 s).
2. Refresh tokens that appear after the delete: from a refresh in flight (R9), or from rows an earlier, buggy Disconnect left alive. Each refresh slides the expiry to now + 30 days, so such a family never dies.
3. A pending authorization code exchanged after the Disconnect (fact h).

And one more: when the user connects the same client again, a new consent exists, so a check for "is there a consent" would bring all leftovers back. The checks in §3.5 and §3.8 therefore compare the consent's `created_at` with the token's age.

### 3.2 No supported Better Auth API does this

Checked in 1.7.29, and rejected:
- `POST /oauth2/revoke` (RFC 7009) needs the token value and the client's own credentials. The Settings page has neither. For a JWT access token it answers `unsupported_token_type` (l. 7140).
- `POST /oauth2/delete-client` removes the client for every user, and only its owner may call it.
- `invalidateRefreshFamily` does what we need, but it is not exported.

**Decision:** our own module writes the library's tables directly, the same way `invalidateRefreshFamily` does. The tables are typed in `app/server/db/auth-schema.ts`, so a renamed column breaks typecheck. The tests in §6 go through the real token endpoint, so a change in library behaviour breaks tests. Q4 (a newer release with a supported API) is not blocking.

**Delete, not mark revoked.** Fact f: a revoked row rotated in the last 30 s still replays if the old token is used first (P4 l. 148). Deleting the rows ends the replay too: 400 `invalid_grant`, "session not found" (P3 l. 124).

### 3.3 Module: `connectedAppService` (new, `app/server/inventory/connected-apps.ts`)

Added to `inventory(db, userId)` in `app/server/inventory/index.ts` as `connectedApps`. Four callers use it: the Settings action, the `/mcp` handler, and the two auth hooks in §3.8. All SQL lives here; the callers only decide what to answer.

```ts
export function connectedAppService(db: Db, userId: string): {
  /** Settings. Ends one app's access for this user: token rows and consents, one batch.
   *  InventoryError("not_found") if the consent is missing or not this user's. */
  revoke(consentId: string): Promise<{ clientId: string }>;
  /** /mcp. True if this user has a consent for the client created at or before
   *  (issuedAt + 5) * 1000 ms. issuedAt is the JWT's iat, in seconds. Throws on a D1 error. */
  isGranted(clientId: string, issuedAt: number): Promise<boolean>;
  /** Token endpoint. One batch: sweep this user's leftover token rows, then report
   *  whether a consent for the client exists. Throws on a D1 error. */
  confirmGrant(clientId: string): Promise<boolean>;
  /** Consent endpoint. Deletes this user's token rows that no consent covers. */
  sweep(): Promise<void>;
};
```

**`revoke(consentId)`**
1. `SELECT client_id FROM oauth_consent WHERE id = ? AND user_id = ?`. No row → `InventoryError("not_found", "Connected app not found")`.
2. One `db.batch([...])`, every statement scoped by **both** `user_id = userId` **and** `client_id = clientId`:
   1. `DELETE FROM oauth_access_token WHERE user_id = ? AND client_id = ?`
   2. `DELETE FROM oauth_refresh_token WHERE user_id = ? AND client_id = ?`
   3. `DELETE FROM oauth_consent WHERE user_id = ? AND client_id = ?`
3. Return `{ clientId }`.

Notes:
- Access tokens go first, so it does not matter whether D1 enforces the `refresh_id … ON DELETE CASCADE` key.
- Step 2.3 deletes **every** consent the user has for the client. `oauth_consent` has no unique index on (client, user), so a stray second row could otherwise keep the app granted.
- Rows with `user_id IS NULL` (client-credentials tokens) never match `user_id = ?`. Intended.
- Atomic: a D1 batch is one SQL transaction (R8). Drizzle's `db.batch` must map onto `D1Database.batch` (R22).
- A second revoke of the same consent is safe: `not_found`, or the second batch deletes nothing.
- It does not touch pending codes (fact h). The token-endpoint check (§3.8) refuses them.

**`isGranted(clientId, issuedAt)`**
```sql
SELECT 1 FROM oauth_consent
WHERE user_id = ? AND client_id = ? AND created_at <= ? LIMIT 1
-- bound: (issuedAt + 5) * 1000
```
- The bound stops a token issued **before** a reconnect from passing on the new consent. It relies on `created_at` staying the same when a consent is updated (fact i).
- 5 s covers clock differences between Worker isolates.
- No cache. It never returns true on a D1 error; the error is thrown.

**`sweep()`**: two deletes in one batch, for `oauth_access_token` and then `oauth_refresh_token`:
```sql
DELETE FROM oauth_refresh_token
WHERE user_id = ?1
  AND client_id NOT IN (SELECT client_id FROM oauth_client WHERE skip_consent = 1)
  AND NOT EXISTS (
    SELECT 1 FROM oauth_consent c
    WHERE c.user_id = ?1 AND c.client_id = oauth_refresh_token.client_id
      AND c.created_at <= oauth_refresh_token.created_at + 5000)
```
- The sweep covers **all** of the user's token rows, across every client. Each row is judged against the consent for its **own** (user, client) pair.
- It deletes a row when that pair has no consent, or when the consent is more than 5 s newer than the row. A token row of a live grant is always created after its consent, so it is never hit.
- This is what kills leftovers when the user connects the same client again (C18).

**`confirmGrant(clientId)`**: one batch: the two `sweep()` deletes, then `SELECT 1 FROM oauth_consent WHERE user_id = ? AND client_id = ? LIMIT 1`. Returns whether that row exists. If no consent exists, the sweep has already deleted every token row for (user, client).

**Read consistency (R15).** All these reads go to the one primary database: the app does not use the D1 Sessions API (no `withSession` in the code; `wrangler.jsonc` has no replication setting), and without it every query goes to the primary even when read replication is on. The implementer puts this comment above `connectedAppService`: *"These reads must see a revoke that committed a moment ago. Never move them to `withSession` unless the session starts with `"first-primary"`."*

**"At most one" rules:** none are added. No unique index is needed.

### 3.4 Settings action (`app/routes/settings.tsx`)

- The action calls `requireUser(context)` (it does not today) and takes the user id from the session.
- Input fields from the form, all set by the signed-in user:
  - `intent`: must be `"revoke"`. Any other value, or none → 400 `{ error: "invalid" }`.
  - `id`: the consent id, a string of 1–200 characters. Missing or bad → 400 `{ error: "invalid" }`.
- Server-owned, never read from the form even if a hand-made POST sends them: `userId` (session), `clientId` (from the consent row).
- No URL fields.
- `InventoryError("not_found")` → 404 `{ error: "not_found" }`. Any other error is thrown (500), as in other routes.
- The loader is unchanged. It still lists consents through `/oauth2/get-consents`.
- The component shows `settings.revokeFailed` (with `role="alert"`) under the Connected apps list when the action returns an error. It uses the existing text style for form errors.

### 3.5 `/mcp` consent check (`app/server/mcp/handler.ts`)

One options object, `const mcpAuth = { resource: \`${base}${MCP_PATH}\` }`, is passed to `requireMcpAuth` **and** to the 401 helper, so both always name the same resource.

After `requireMcpAuth` has checked the token, and before the MCP server is built:
1. `readGrantClaims(claims)` (a small function in `handler.ts`, exported for its unit test) returns `{ sub, azp, iat }` or `null`. `sub` and `azp` must be non-empty strings. `iat` must be a number and `Number.isFinite(iat)`. Values come from the verified claims only, never from the request body.
2. `null` → 401, description `token is missing required claims`. This replaces today's plain-text `"Token has no subject"` 401: that case now goes through the helper too.
3. Only this call is inside `try`: `granted = await inventory(getDb(), sub).connectedApps.isGranted(azp, iat)`. A D1 error → **503** JSON `{ "error": "temporarily_unavailable" }`, returned as a Response so `withCors` in `workers/app.ts` adds the CORS headers. Nothing else is inside that `try`: an error thrown by an MCP tool never becomes a 503 (C24).
4. `granted` false → 401, description `access revoked`.
- Cost: one indexed D1 read per `/mcp` request.

**How the 401 is built.** `requireMcpAuth` only turns insufficient-scope errors thrown by our handler into a challenge (mcp l. 87–95), so the handler builds its own. Helper in `handler.ts`, `unauthorized(request, mcpAuth, description)`:
- `createResourceServerChallenge(new APIError("UNAUTHORIZED", { message: description, error: "invalid_token", error_description: description }), mcpAuth.resource, { request })`. `createResourceServerChallenge` comes from `@better-auth/oauth-provider`, `APIError` from `better-auth/api` (P7 imports both). It picks the Bearer or DPoP scheme from the request.
- The `message` field is required. Without it the JSON-RPC body has an empty message, because the challenge copies `error.message` (resource-challenge l. 1221; P7 l. 272). With it, the body carries the description and the header is unchanged (P7 l. 275–278).
- Turned into a Response the way the library's `toChallengeResponse` does (mcp l. 25–40; not exported): the challenge's headers plus `Content-Type: application/json`, body `{ "jsonrpc": "2.0", "error": { "code": -32000, "message": <description> }, "id": null }`, status from the challenge.
- P7 confirmed for Bearer (l. 251) and DPoP (l. 281): same status, same `Content-Type`, same `Access-Control-Expose-Headers`, and the same `WWW-Authenticate` header once `error_description` is removed.

**Who gets cut off:**
- An access token issued before a Disconnect fails at once.
- An access token issued before a reconnect fails, because its `iat` is older than the new consent (C17).
- Grants left by the old Disconnect fail, because their consent is gone.
- A client-credentials token fails: its `sub` is the client id, which has no consent. Intended: `/mcp` serves one user's data only (C19).

**Windows that stay open (accepted, Q3):**
- `/oauth2/userinfo` accepts a JWT issued before the Disconnect until it expires (≤ 3600 s). It returns only `sub`, `name`, `email`, `email_verified`.
- `/oauth2/introspect` can answer `active: true` for such a JWT until it expires, if the caller has client credentials. It reveals the token's claims, not inventory data.
- Opaque access tokens: none are issued after this fix (§3.8). Older ones end at once on a Disconnect, because their rows are deleted.

### 3.6 i18n

One new key, in `app/locales/en/translation.ts` and `app/locales/pl/translation.ts` under `settings`:
- `revokeFailed`. Draft: en "Couldn't disconnect this app. Refresh the page and try again." / pl "Nie udało się odłączyć aplikacji. Odśwież stronę i spróbuj ponownie." content-i18n owns the final wording.

The `/mcp` and token-endpoint error texts are protocol strings, not UI. They are not translated.

### 3.7 Data model

No change. No migration.

### 3.8 Token-endpoint check and consent sweep (auth hooks)

**Module.** New file `app/server/oauth-grant-hooks.ts`. Its interface is one function:
```ts
export function grantHooks(connectedApps: (userId: string) => Pick<ConnectedAppService, "confirmGrant" | "sweep">): BetterAuthOptions["hooks"];
```
It returns a `hooks.after` middleware (`createAuthMiddleware` from `better-auth/api`). Inside, the token decision is a plain function, `checkTokenAnswer(grantType, accessToken, connectedApps)`, exported for its unit test (C23). `buildAuthOptions` (`app/server/auth-options.ts`) gets an optional `hooks` field in `AuthConfig`, passed through like `databaseHooks`. `app/server/auth.ts` passes `grantHooks((userId) => inventory(getDb(), userId).connectedApps)`. The schema generator passes none, so it stays free of D1.

**On `/oauth2/token`.** P9 showed the hook runs for code exchange and refresh, sees the token answer as a plain object in `ctx.context.returned`, and can read `grant_type` from `ctx.body` (P9 l. 369).
1. If `returned` is a `Response` → refuse (step 5). P9 never saw one, so this is a fail-closed guard.
2. If `returned` has no string `access_token`, leave it alone: nothing was issued (an error answer, for example).
3. The access token must be a JWT. If it is not → refuse with 400 `{ "error": "invalid_target", "error_description": "resource parameter required" }`. This is Q7, option (a): a grant with no `resource` gets an opaque token (fact e), which `/mcp` already refuses. Decode the payload of the token the library just issued; it was made in this request, so its signature needs no check.
4. Then, by grant type:
   - `client_credentials`: `sub` must equal `azp` (the library sets `sub` to the client id when there is no user, l. 1592; R23). Otherwise refuse. No consent check: there is no user.
   - **Every other grant type**, including `authorization_code`, `refresh_token` and any type the library may add: `sub` and `azp` must be non-empty strings, else refuse. Then `connectedApps(sub).confirmGrant(azp)`. True → leave the answer as it is. False → refuse.
5. Refuse = throw `new APIError("BAD_REQUEST", { error: "invalid_grant", error_description: "access revoked" })` (or the `invalid_target` body in step 3). P9 l. 399 showed this replaces the answer: status 400, that body, no tokens. The answer keeps `Cache-Control: no-store` and carries nothing from the original body.
6. A D1 error → the hook throws a plain error. The client gets 500 with an empty body and no tokens (P9 l. 425). Fail closed.

`sub` and `azp` never come from the request.

**The library's writes stay.** Replacing the answer does not undo what the library wrote: after a refused code exchange, one refresh row is left (P9 l. 419–421). That is why `confirmGrant` deletes first and reads second: when no consent exists, its sweep has already deleted those rows. In step 3 (no `resource`), the rows are left: an opaque access-token row and a refresh row, holding hashes of tokens nobody received. They expire on their own (3600 s and 30 days). We cannot clean them without the library's internal token hashing (Q7).

What this closes:
- **R9, the refresh in flight.** If the refresh inserts its new row before the revoke batch, the batch deletes it. If it inserts after, the hook runs after that insert in the same request, finds no consent and deletes it. The hook's read sees the committed batch (R15).
- **The 30 s replay.** The hook also runs when the library replays a rotated refresh token's stored answer (P9 l. 387). So a replay after a revoke is refused even if a row survived; C2 relies on this as a second guard behind the delete.
- **The pending code** (fact h): its exchange gets 400 and its rows are deleted (C16).
- **Grants left by the old Disconnect**: their next refresh gets 400 and the family is deleted.
- **Grants with no `resource`**: refused (C27).

**On `/oauth2/consent`**, after the library has written the consent: `connectedApps(session.user.id).sweep()`. P10 showed the hook runs after the row is written and can read the session user (P10 l. 476).
- Why: a leftover refresh row that is not used before the user connects the same client again would pass `confirmGrant`, because a consent now exists. Worse, its first refresh would insert a new row that looks like part of the new grant. The sweep deletes the leftover at the moment of consent, because it is older than the new consent (C18).
- D1 error → the hook throws. The client gets 500 and no code (P10 l. 486). The hook cannot undo the consent row the library already wrote; the row stays. That is still fail closed: a consent alone grants nothing, and the user's next token request runs `confirmGrant`, whose sweep deletes the leftovers then. The small gap: a leftover refreshed between that failure and the user's next token request would survive (§7.2).
- The session user comes from the server session, never from the request.

### 3.9 `/oauth2/delete-consent` and `/oauth2/update-consent` are turned off

Add both to `disabledPaths` in `app/server/auth-options.ts`, next to `"/token"`.
- Settings no longer uses `delete-consent`. Nothing in `app/` or `workers/` calls `update-consent` (grep, 2026-12-03). `/oauth2/get-consents` stays on for the loader.
- Without this, anyone with a session could make leftover grants again with `delete-consent` (it deletes only the consent). `update-consent` is unused, so it goes too.
- A disabled path answers **404** (P11 l. 519). `/oauth2/get-consents` still answers 200.
- Tests that used `delete-consent` to set up "the old Disconnect" (P1, C11, the T10b "candidate fix" probe) delete the consent row in D1 directly instead.

### 3.10 Production cleanup of leftover grants (one time)

This is a one-off admin job run by the deployer, not app code, so it is not scoped to one user. It never touches client or user rows. The SQL lives in `studio/scripts/oauth-revoke-cleanup/` (written in step 4.4), and C22 runs the same files in a test.

**Two kinds of leftovers.**
1. **Plain leftovers:** token rows with `user_id IS NOT NULL` that no consent covers. The test is the `sweep()` condition: no consent for the row's (user, client) pair with `created_at <= row.created_at + 5000`. This catches rows whose consent is gone, and rows older than a newer consent.
2. **Reconnected pairs:** under the old code, the user disconnected an app (its tokens stayed) and then connected it again. If a leftover family refreshed after that reconnect, its newest row is newer than the consent and looks exactly like the new grant's rows. No row-level test can tell them apart. The sign is that the pair has a consent **and** some token row, revoked rows included, created more than 5 s before that consent (rotation keeps old rows, marked revoked). A normal grant never has one, because re-consent keeps `created_at` (fact i). Such a pair is ended as a whole, the way `revoke()` does it: delete its tokens and its consents. The user then connects that app once more.

**The sign gets wiped.** After the fix is live, the first token request or consent by that user runs the sweep, which deletes those old rows. So the reconnected-pairs list is read **before** the deploy (step 4.13) and again after (step 4.14). Both lists are kept and merged. Between the first read and the deploy, the user should not use Disconnect.

**Files** in `studio/scripts/oauth-revoke-cleanup/`:
- `check.sql` (read only), 5 labelled checks:
  - Check 1, `skip_consent_clients`: `SELECT count(*) FROM oauth_client WHERE skip_consent = 1`. Expected 0. If not 0, stop: §3.5 and §3.8 would lock those clients out, and the plan needs a revision.
  - Checks 2 and 3, `leftover_refresh_tokens` and `leftover_access_tokens`: the plain leftovers, one count per table, using the `sweep()` condition with `r.user_id` in place of `?1` and `r.user_id IS NOT NULL`.
  - Check 4, reconnected pairs: `SELECT DISTINCT c.user_id, c.client_id FROM oauth_consent c WHERE EXISTS (SELECT 1 FROM oauth_refresh_token r WHERE r.user_id = c.user_id AND r.client_id = c.client_id AND r.created_at + 5000 < c.created_at) OR EXISTS (the same for oauth_access_token)`.
  - Check 5, opaque-token grants, for Q7: `SELECT client_id, count(*) FROM oauth_access_token WHERE user_id IS NOT NULL AND expires_at > CAST(strftime('%s', 'now') AS INTEGER) * 1000 GROUP BY client_id`. JWT grants have no rows here, so every row comes from a grant with no `resource`. These clients get 400 after the fix.
- `sweep.sql`: the plain-leftover deletes, two labelled statements: `delete 1 of 2` (`oauth_access_token`) and `delete 2 of 2` (`oauth_refresh_token`). Its header gives the run rule below, not `--file` (the header at `758a1c6` is out of date; step 4.4 fixes it).

**Never `--file`, for any file here.** In wrangler 4.170.0, `--remote --file` goes through D1's import API. When there is no terminal, or when `--json` is given, it asks no question: it starts the import at once. While the import runs, the database cannot serve queries. It prints only totals: no SELECT rows, and no change count for each DELETE (security audit and re-audit; verifier loop 1).

**The one command form.** Every remote statement in this section, reads and deletes, runs on its own with exactly this command, from the repo root:
`pnpm --dir studio exec wrangler d1 execute cimelia-inventory --remote --json --command "<one statement>"`
With `--json` this command never asks a question (R25, verified from source). If it asks anything anyway, stop and report: R25 would be wrong.

**How to run `check.sql`.** Each of its 5 labelled statements (`check 1 of 5` to `check 5 of 5`) runs on its own with the command above.
- The output must show the result rows: for checks 1–3, the row with its `check_name` and `n`; for check 4, the reconnected-pairs table (`user_id`, `client_id`), even when it is empty. If the output shows only totals and no rows, stop and report.

**How to run the deletes** (`sweep.sql`, and the three deletes that end a reconnected pair). Each DELETE runs on its own, in the order given, with the command above.
- Before each DELETE, show the user the full statement and ask for a yes in chat. **One yes covers one DELETE statement**, never a group of them.
- Report each DELETE's change count (the `changes` value in the output's `meta`) before asking for the next yes. If an output shows no change count, stop and report.
- If a DELETE fails, stop and report. Running the same deletes again from the first one is safe: each only removes rows that should go. The order keeps a half-done run harmless (access tokens, then refresh tokens, then consents).
- That the output shows SELECT rows and each DELETE's change count is still `unverified` (R25). The stop rules above are its check on the first run.

**Checking a pair's ids** (before the three deletes that end a reconnected pair). Both ids are pasted into SQL, and a CIMD client id is a URL the client chooses. So:
1. **Allow-list.** Each id may contain only `A-Z`, `a-z`, `0-9`, `.`, `_`, `~`, `:`, `/` and `-`. Any other character (for example `'`, `"`, `` ` ``, `$`, `\`, a space, `?`, `%`): stop and ask the user. Never paste it.
2. **Read check.** Run, with the command above and the user's yes for a remote read:
   `SELECT count(*) AS n FROM oauth_consent WHERE user_id = '<user_id>' AND client_id = '<client_id>'`
   Go on only if `n` ≥ 1. If `n` is 0, stop and report: the ids were copied wrong, or the pair is already ended.
3. **After the deletes.** Pair delete 3 of 3 (consents) must report a change count ≥ 1. If it reports 0, stop and report.

**Order.** The remote reads (`check.sql`, the pair read check) need the user's yes, as before. The deploy needs its own yes. Each DELETE statement needs **its own yes** from the user in chat, asked right before it runs (see "How to run the deletes").
1. **`check.sql` before the deploy** (step 4.13 preflight). Keep the reconnected-pairs list. Show the user the check 1 count and the opaque-token counts (check 5). If check 1 is not 0, stop.
2. **The deploy** (step 4.13). Its own yes.
3. **`check.sql` again, after the deploy** (step 4.14). Merge both reconnected-pairs lists. Show the user the counts and the merged list.
4. **End every reconnected pair** in the merged list (step 4.15). If the pair is the user's own, the user clicks Disconnect for that app in Settings (now `revoke()`). For another user's pair, the deployer first checks both ids (see "Checking a pair's ids"), then runs the three `revoke()` deletes for that (user, client), each on its own, in this order, **each with its own yes**, reporting each change count:
   1. `DELETE FROM oauth_access_token WHERE user_id = '<user_id>' AND client_id = '<client_id>'`
   2. `DELETE FROM oauth_refresh_token WHERE user_id = '<user_id>' AND client_id = '<client_id>'`
   3. `DELETE FROM oauth_consent WHERE user_id = '<user_id>' AND client_id = '<client_id>'` (must report a change count ≥ 1)
5. **`sweep.sql`** (step 4.15). Only after order 4: `sweep.sql` deletes the old rows that are the only sign of a reconnected pair, so a pair not yet ended could no longer be listed, and its leftover family would stay alive. Run its two DELETEs one at a time, as "How to run the deletes" says, **each with its own yes**: `delete 1 of 2` (access tokens), then `delete 2 of 2` (refresh tokens). Report each change count.
6. **`check.sql` again** (step 4.15), each statement on its own as above: checks 2 and 3 show 0, check 4 is empty.

The first read-only `check.sql` runs before this fix is deployed (step 4.13). The deletes run after the deploy (step 4.15). The whole cleanup must finish **before** domain-switch step 4.16. After the deploy, the hooks in §3.8 also kill leftovers one at a time; the cleanup removes the rest at once.

## 4. Steps

| # | Owner | What | Files | Parallel |
|---|---|---|---|---|
| 4.1 | chief | **Done.** Main checkout on `fix/oauth-revoke-tokens` | — | — |
| 4.2 | security-auditor | **Done.** Rev-2 audit: OK with changes, applied in rev 3 | — | — |
| 4.3 | tester | **Done.** Probes P1–P11 at `00c3fae` | — | — |
| 4.4 | implementer | Service (§3.3, with the R15 comment), Settings action and UI error (§3.4), `/mcp` check and 401 helper (§3.5), `grantHooks` (§3.8), `disabledPaths` (§3.9), cleanup SQL files (§3.10). First confirm R22 in the installed Drizzle and say how. Targeted tests only | `app/server/inventory/connected-apps.ts` (new), `app/server/inventory/index.ts`, `app/routes/settings.tsx`, `app/server/mcp/handler.ts`, `app/server/oauth-grant-hooks.ts` (new), `app/server/auth-options.ts`, `app/server/auth.ts`, `scripts/oauth-revoke-cleanup/check.sql` and `sweep.sql` (new) | ∥ 4.5, 4.6 |
| 4.5 | tester | Regression tests C1–C28 against the §3.3, §3.5 and §3.8 interfaces; flip the T10b pins (§6.2). `makeAuth` in the fixture gets the app's hooks by default and a way to build an instance without them (the "old code", C22) | `test/connected-apps.test.ts` (new), `test/oauth-grant-hooks.test.ts` (new), `test/oauth-fixtures.ts`, `test/probes-domain-switch.test.ts` | ∥ 4.4, 4.6 |
| 4.6 | content-i18n | Add `settings.revokeFailed` in en and pl | `app/locales/en/translation.ts`, `app/locales/pl/translation.ts` | ∥ 4.4, 4.5 |
| 4.7 | chief | Sync point: `pnpm --dir studio typecheck` and `pnpm --dir studio test` (full suite) | — | — |
| 4.8 | tester | Browser smoke run, rows S1–S6 (§6.3), writing results into the log as it goes | `studio/e2e/oauth-revoke.smoke.md` (new) | — |
| 4.9 | security-auditor | **Required.** Review the diff: userId and clientId scoping in every statement, the `/mcp` check, both hooks, the cleanup SQL, input handling, error paths | read only | — |
| 4.10 | verifier | Check the diff against §5. Give it this plan's path and `git -C studio diff 66c4acf...fix/oauth-revoke-tokens` | read only | — |
| 4.11 | chief → planner | Update `docs/plans/studio-domain-switch.md`: U18 → fixed (cite this plan); the "separate revoke plan" line; the order (this deploy sits between its 4.10 and 4.15); step 4.16 with the two branches and the note in §7.3; row DB16 | `docs/plans/studio-domain-switch.md` | — |
| 4.12 | chief | Own PR. Deploy A is live (version `86065bd5`). Rebase `fix/oauth-revoke-tokens` onto the commit Deploy A shipped from, if that moved past `66c4acf`. Target: the branch Deploy A was merged into. Push and PR only with the user's yes. Deploy B's code (domain-switch 4.12) must start from a tree that contains this fix | — | — |
| 4.13 | deployer, user | §3.10 order 1, with the user's yes for a remote read: each `check.sql` statement on its own with `--remote --json --command`, never `--file` (§3.10 "How to run `check.sql`"). Report each check's rows; stop if an output shows only totals and no rows. This first run is also the remote check of R25 for SELECTs. Then §3.10 order 2: deploy this fix alone (Deploy A + this fix, no Deploy B change), with its **own yes**. Run AC2 by hand on production if the user agrees | — | — |
| 4.14 | deployer | §3.10 order 3, with the user's yes for a remote read: `check.sql` again, each statement on its own as in 4.13. Report the counts and the merged reconnected-pairs list | — | — |
| 4.15 | deployer, user | §3.10 orders 4–6, in that order. (a) End every reconnected pair: check both ids against the allow-list and with the read check (§3.10 "Checking a pair's ids"), then the three deletes one at a time (access tokens, refresh tokens, consents); pair delete 3 of 3 must report ≥ 1. (b) `sweep.sql`: `delete 1 of 2`, then `delete 2 of 2`, one at a time. **One yes in chat per DELETE statement** in (a) and (b). Every statement runs with `pnpm --dir studio exec wrangler d1 execute cimelia-inventory --remote --json --command`, never `--file` (§3.10 "How to run the deletes"); report each change count before asking for the next yes; stop if an output has no change count. (c) `check.sql` again, each statement on its own (user's yes for a remote read). Must finish before domain-switch 4.16 | — | — |

The Deploy B preflight checks that the fix commit is an ancestor of the tree being deployed, so B cannot undo the fix.

## 5. Acceptance criteria

- **AC1** After a Disconnect in Settings, every refresh token that client held for this user fails with 400 `invalid_grant`: the current one, an older rotated one, and one rotated less than 30 s ago, used first (no replay).
- **AC2** After a Disconnect, the client's access token issued **before** it gets **401** on `/mcp` at once. Compared with the library's 401 for an invalid token, for both the Bearer and the DPoP scheme: same status; same `Content-Type: application/json`; same `Access-Control-Expose-Headers`; same `WWW-Authenticate` header once `error_description` is removed; our `error_description` is exactly `access revoked`; body exactly `{ jsonrpc: "2.0", error: { code: -32000, message: "access revoked" }, id: null }`.
- **AC3** After a Disconnect, a JWT access token issued before it still gets 200 from `/oauth2/userinfo` until it expires (accepted window, ≤ 3600 s, pinned by a test).
- **AC4** After a Disconnect, D1 has no `oauth_consent`, `oauth_refresh_token` or `oauth_access_token` row for (that user, that client). The three deletes run in one `db.batch`.
- **AC5** Another user's grant for the **same** client is untouched: their rows remain, their refresh gives 200, their token gets 200 on `/mcp`.
- **AC6** The same user's grant for **another** client is untouched, in the same three ways.
- **AC7** After a Disconnect, the user can connect the same client again: consent, code and token succeed; the new token gets 200 on `/mcp`; refresh gives 200; Settings lists the app again.
- **AC8** A Disconnect with another user's consent id → 404 `not_found`, and no row of either user changes. A missing or empty `id` → 400 `invalid`. Any `intent` other than `revoke` → 400 `invalid`. A `clientId` or `userId` field in the POST is ignored.
- **AC9** `/mcp` with a valid token whose (`sub`, `azp`) has no consent → 401. Claims without `sub`, `azp` or a finite number `iat` → 401 with `token is missing required claims`, in the AC2 shape. A token issued more than 5 s before the client's current consent was created → 401.
- **AC10** A failed Disconnect shows `settings.revokeFailed` in the page language. `locales.test.ts` passes.
- **AC11** Two Disconnects of the same app at once: neither gives a 500; each succeeds or gives `not_found`; afterwards no rows remain for (user, client).
- **AC12** `pnpm --dir studio typecheck` and `pnpm --dir studio test` pass. The T10b pins are flipped, not deleted.
- **AC13** `after deploy` [user, domain-switch 4.16] First check whether the old and new Claude Code connectors share one client id (§7.3).
  - Different ids: Disconnect the old client in Settings. It is no longer listed. The new connector still runs a read-only tool (row DB16).
  - Same id: the user has read the note in §7.3. Disconnect the app. The new connector then gets 401 on `/mcp`. Connect the new connector again (it asks for approval). Then DB16 passes. The old install stays signed out.
- **AC14** `after deploy` [deployer, each remote step with the user's yes] The §3.10 cleanup ran in order: `check.sql` before and after the deploy; `skip_consent = 1` count 0; counts and the merged reconnected-pairs list shown; each listed pair ended with its three deletes (access tokens, refresh tokens, consents), after its ids passed the allow-list and the read check (`n` ≥ 1), and pair delete 3 of 3 reported ≥ 1; then `sweep.sql`'s two deletes ran (access tokens first). The user gave a separate yes in chat for each DELETE statement. Every statement ran on its own with `pnpm --dir studio exec wrangler d1 execute cimelia-inventory --remote --json --command`, none with `--file`, and each DELETE's change count is in the deployer's report. The last `check.sql` shows 0, 0 and an empty list. It finished before domain-switch 4.16.
- **AC15** Smoke rows S1–S6 pass, with results written in `studio/e2e/oauth-revoke.smoke.md` before the verifier runs.
- **AC16** At the token endpoint, a code exchange or refresh for a (user, client) with no consent gets 400 `invalid_grant` with `Cache-Control: no-store` and no token fields. Afterwards no token row exists for that (user, client). This covers a pending code exchanged after a Disconnect and a refresh token that survived one.
- **AC17** A refresh token left from before a Disconnect, 6 s or more older than the new consent, fails with 400 after the user connects the same client again.
- **AC18** A D1 error during the `/mcp` consent check gives 503 with the CORS headers, never 200. An error thrown by an MCP tool never gives 503.
- **AC19** `POST /api/auth/oauth2/delete-consent` and `POST /api/auth/oauth2/update-consent` answer 404 and change nothing. `/oauth2/get-consents` still works.
- **AC20** A client-credentials token gets 401 on `/mcp`. A client-credentials grant with `resource` still gets 200 (if the test can set up such a client).
- **AC21** A grant with no `resource` (neither on authorize nor on the token request) gets 400 `invalid_target` at the token endpoint and no tokens, for both code exchange and refresh. A grant with `resource` on the authorize request only still gets 200.

## 6. Tests

All tests run in workerd with D1 migrations. Tokens come from a real flow (register → sign in → authorize with PKCE → consent → token), using `test/oauth-fixtures.ts`. Tests that hit `/mcp` call the app's real `handleMcp` with `getAuth()`. The Disconnect goes through the real Settings `action` with a signed-in context, the way `test/catalog-routes.test.ts` calls route actions. "The old Disconnect" is set up by deleting the consent row in D1 directly (§3.9).

### 6.1 Probes, `test/probes-oauth-revoke.test.ts` (done, `00c3fae`)

P1–P11 ran. Results are in the status column of §7.1, cited by test line. The probe file stays as it is; it pins library behaviour for future upgrades.

### 6.2 Regression tests

`test/connected-apps.test.ts`, except C23 and the `readGrantClaims` cases, which go in `test/oauth-grant-hooks.test.ts`.

| ID | Case | AC |
|---|---|---|
| C1 | Disconnect → current refresh token: 400 `invalid_grant` | AC1 |
| C2 | Disconnect within 30 s of a rotation → the pre-rotation token, used first: 400 (no replay) | AC1 |
| C3 | Disconnect → pre-revoke access token on `handleMcp`: 401, compared with the library's 401 as AC2 says, for Bearer and DPoP (DPoP with a valid proof, as P7 l. 281 does) | AC2 |
| C4 | Disconnect → pre-revoke JWT on userinfo: 200 (the title says "accepted window ≤ 3600 s") | AC3 |
| C5 | Disconnect → zero rows in the three tables for (user, client) | AC4 |
| C6 | Users A and B both grant client X. A disconnects → B's rows remain, B refresh 200, B `/mcp` 200 | AC5 |
| C7 | User A grants clients X and Y. A disconnects X → Y's rows remain, Y refresh 200, Y `/mcp` 200 | AC6 |
| C8 | Disconnect, then connect again → new token `/mcp` 200, refresh 200, loader lists the app | AC7 |
| C9 | A posts B's consent id → 404 `not_found`; both users' rows unchanged (near miss for userId scoping) | AC8 |
| C10 | POST with `id` missing or `""` → 400 `invalid`; POST with an extra `clientId` naming another client → that client untouched | AC8 |
| C11 | `/mcp` with a valid token after only the consent row was deleted (tokens left in D1) → 401 | AC9 |
| C12 | Two Disconnects at once (`Promise.allSettled`) → no rejection other than `InventoryError` `not_found`; zero rows after | AC11 |
| C13 | Batch atomicity near miss: make the consent delete fail inside the batch (for example with a trigger), then check the token rows are still there. This is also the probe for R22. If not possible, mark `not run` with the reason | AC4 |
| C14 | `isGranted` is false for another user's consent on the same client (near miss) | AC9 |
| C15 | POST with `intent` missing, `""` or `"delete"` → 400 `invalid`; no row changes | AC8 |
| C16 | Authorize (code issued), Disconnect, exchange the code → 400 `invalid_grant`, `Cache-Control: no-store`, no `access_token` or `refresh_token` in the body; zero token rows for (user, client) after | AC16 |
| C17 | Disconnect, connect the same client again, then the pre-Disconnect JWT on `/mcp` → 401. `readGrantClaims` unit cases: `iat` missing, a string, `NaN`, `Infinity` → `null`; `sub` or `azp` missing or `""` → `null`. `handleMcp` with claims lacking `sub` → 401 in the AC2 shape (no more plain text) | AC9 |
| C18 | Disconnect; insert a leftover refresh row for (user, client) in D1 with `created_at` at least 6 s in the past; connect the same client again; refresh with the leftover → 400 `invalid_grant`. The new grant's refresh → 200 | AC17 |
| C18b | Near miss: the same, but the leftover's `created_at` is 2 s in the past (inside the 5 s slack) → it survives the consent sweep and refreshes with 200. Pins the slack | AC17 |
| C19 | If the fixture can register a client-credentials client (needs a signed-in registration): its token → 401 on `/mcp`; the grant with `resource` → 200, and its JWT has `sub` = `azp`. Else `not run` with the reason | AC20 |
| C20 | `POST /api/auth/oauth2/delete-consent` and `/oauth2/update-consent` with a valid session and consent id → 404; the consent row and its scopes are unchanged | AC19 |
| C21 | `/mcp` check with a D1 that throws (inject a failing `db` at the service seam) → 503 with the CORS headers through the Worker entry; never 200 | AC18 |
| C22 | Cleanup, plain leftover. With an auth instance **without** the hooks (the old code): consent; delete the consent in D1; set the leftover's `created_at` back 10 s; connect again. Run `scripts/oauth-revoke-cleanup/sweep.sql` (loaded with `?raw`). Refresh with the leftover → 400. The new grant's refresh → 200 | AC14 |
| C22b | Cleanup, reconnected pair. As C22, but refresh the leftover once **after** the reconnect, with the old code (200; its new row is newer than the consent). `check.sql`'s reconnected-pairs query lists the pair. Ending the pair (the three `revoke()` deletes) → the leftover refresh gives 400; `check.sql` then shows 0, 0 and an empty list | AC14 |
| C23 | `checkTokenAnswer` unit cases with a fake `connectedApps`: grant type `urn:example:unknown` with a JWT → `confirmGrant` is called; `client_credentials` with `sub` ≠ `azp` → refused, `confirmGrant` not called; `client_credentials` with `sub` = `azp` → passes; an opaque token → refused with `invalid_target`; no `access_token` → left alone | AC16, AC21 |
| C24 | A tool that throws (register a test tool, or make the service throw inside a tool call) → the answer is not 503; the status is whatever the MCP SDK gives today (record it) | AC18 |
| C25 | Consent hook with a D1 that throws → 500, no code in the answer (P10 l. 486 shape). The next token request for that user still sweeps the leftovers | AC17 |
| C26 | The 401 helper is given the same `mcpAuth` object as `requireMcpAuth`. With that object, its `WWW-Authenticate` header equals the library's once `error_description` is removed. Covered by the C3 compare; name it in the test title | AC2 |
| C27 | Grant with no `resource` on authorize or token → 400 `invalid_target`, no tokens. Refresh of a no-`resource` grant issued with the old code → 400 `invalid_target` | AC21 |
| C28 | Near miss for C27: `resource` on the authorize request only → 200 with a JWT | AC21 |

**T10b pins in `test/probes-domain-switch.test.ts`** (flip, do not delete):
- `revokeLikeSettings` calls the real Settings `action` instead of the library endpoint.
- "T10b/U18 REFUTED …" → rename to "T10b/U18 FIXED …". The current refresh token after the revoke → 400 `invalid_grant`. The pre-revoke access token on userinfo → 200, named as the ≤ 3600 s window.
- "T10b (recorded): the pre-rotation refresh token … replays … (200)" → now 400 `invalid_grant`.
- "T10b candidate fix (probe for the implementer) …" → keep, rename to "(probe of the library, not the shipped fix)". If it calls `/oauth2/delete-consent`, set up the state by deleting the consent row in D1 instead.

### 6.3 Smoke checklist, `studio/e2e/oauth-revoke.smoke.md` (step 4.8)

The tester creates the file from the rows below. It is the run log: each row has a Result slot (pass / fail / not run + why) and an Evidence slot. Use the tester's own port and browser context from the brief, never :5173. Connect a test client through the real consent page first, with `resource` set. No speed or size budgets apply.

| Row | Check |
|---|---|
| S1 | 1280×800: Disconnect a test app → it disappears from the list; no console errors |
| S2 | 375×812: same as S1 |
| S3 | JavaScript off: Disconnect still works (plain form POST) |
| S4 | Two tabs on Settings; Disconnect in tab 1, then in tab 2 → tab 2 shows `settings.revokeFailed` (en, then pl) |
| S5 | Disconnect, connect the same app again through the consent page → it is listed again, and the consent page still redirects with a code (the consent sweep does not break it) |
| S6 | Remount: after S1, reload Settings → the app stays gone |

## 7. Risks and assumptions

### 7.1 Runtime claims

| ID | Claim | Status | Probe |
|---|---|---|---|
| R1 | `/mcp` verifies the JWT against the JWKS only; deleting rows does not end an issued access token | **CONFIRMED** | P1 l. 59 |
| R2 | userinfo accepts a pre-revoke JWT until it expires | Seen in T10b | C4 |
| R3 | JWT access tokens get no `oauth_access_token` row; opaque ones do; a JWT needs an audience | **CONFIRMED** | P2 l. 77, 93 |
| R4 | A refresh with a deleted row → 400 `invalid_grant`, including the 30 s replay path | **CONFIRMED** | P3 l. 124 |
| R5 | A `revoked` row rotated < 30 s ago replays if the old token is used first; the current token first deletes the family | **CONFIRMED** | P4 l. 148, 166 |
| R6 | The access token's `azp` is the client id and `sub` the user id, also after a refresh | **CONFIRMED** | P5 l. 184 |
| R7 | Consent writes an `oauth_consent` row with the session user and the client; after a delete, consenting again makes a new row | **CONFIRMED** | P5 l. 184, P6 l. 201 |
| R8 | A D1 `batch()` is one SQL transaction | **CONFIRMED** by the docs: developers.cloudflare.com/d1/worker-api/d1-database/#batch | C13 |
| R9 | A refresh in flight during a Disconnect can insert a new row after our delete (l. 1845–1900). §3.8 closes it | Source read; timing not probed | C18, R15 |
| R10 | Our 401 matches the library's except for `error_description` | **REFUTED as written**: the body message was empty (P7 l. 272). **CONFIRMED** with `message` added, as §3.5 now does (P7 l. 275–278; DPoP l. 281) | P7, C3 |
| R11 | Re-consent keeps `created_at`; `created_at` is whole seconds | **CONFIRMED** | P8 l. 304 |
| R12 | A `hooks.after` on `/oauth2/token` sees the answer in `ctx.context.returned` and can replace it with a 400 | **CONFIRMED** | P9 l. 369, 399 |
| R13 | A `hooks.after` on `/oauth2/consent` runs after the consent is written and reads the session user; a throw stops the code | **CONFIRMED** (the consent row stays) | P10 l. 476, 486 |
| R14 | `disabledPaths` turns off a plugin endpoint; it answers 404 | **CONFIRMED** | P11 l. 519 |
| R15 | The hook's D1 read sees a revoke batch that committed earlier | **CONFIRMED** by the docs: without the Sessions API every query goes to the primary, even with replication on (developers.cloudflare.com/d1/best-practices/read-replication/). No `withSession` in the code, no replication setting in `wrangler.jsonc` | docs, quoted by the researcher |
| R16 | Every token our MCP clients get is a JWT with `sub`, `azp`, `iat` | **REFUTED in part**: true for grants with `resource` (also on authorize only); a grant with none gets opaque tokens, on refresh too. Handled by Q7 (a) | P2 l. 93, 103, 112 |
| R17 | `createResourceServerChallenge` accepts our `APIError` and picks the scheme from the request | **CONFIRMED** | P7 l. 251, 281 |
| R18 | A plain error thrown in the token after-hook gives 500 and no tokens | **CONFIRMED**: 500, empty body | P9 l. 425 |
| R19 | The token after-hook also runs for the 30 s replay | **CONFIRMED** | P9 l. 387 |
| R20 | Replacing the answer in the hook does not undo the library's writes | **CONFIRMED** (one refresh row left) | P9 l. 419–421 |
| R21 | A `Cache-Control: no-store` header stays on the replaced 400 | Recorded by P9 l. 415 (chief's report) | C16 |
| R22 | Drizzle's `db.batch` maps onto `D1Database.batch` | Source read: drizzle-orm 0.45.4 `d1/session.js` l. 35–52 calls `this.client.batch`. `unverified` until the implementer confirms in 4.4 | C13 |
| R23 | A client-credentials JWT has `sub` = `azp` = the client id | Source read (l. 1592–1603). `unverified` | C19, C23 |
| R24 | `?raw` imports load files in the workerd test pool | **CONFIRMED** by existing tests (`test/import-parse.test.ts` l. 3, `test/wrangler-config.test.ts` l. 7) | — |
| R25 | In wrangler 4.170.0, `wrangler d1 execute <db> --remote --json --command "<one statement>"` does not use the import API: (a) it asks nothing; (b) it prints a SELECT's rows and a DELETE's change count (`meta.changes`) | **Half verified.** (a) **CONFIRMED from source**: `shouldPrompt: isInteractive && !yes && !json` (wrangler 4.170.0 `cli.js` ~l. 120693), and `--command` has no prompt path (security re-audit). (b) `unverified` until the first remote run | (a) source read. (b) The stop rules in §3.10 on the first run: for SELECTs at step 4.13, for DELETEs at the first delete in step 4.15 |

### 7.2 Security

- **userId scoping:** every statement in §3.3 filters by `user_id`. `revoke` and `confirmGrant` also filter by `client_id`; `sweep` judges each row against its own pair. The consent lookup filters by `id` **and** `user_id`. `clientId` comes from the consent row or a signed token, never from input. C6, C7, C9, C10, C14, C18 are the near misses.
- **The production cleanup (§3.10)** is the one place that runs across users. It is an admin job, not app code, run once. Each DELETE runs on its own, only after its own yes from the user in chat, and reports its change count, so the user sees exactly what each one removed. Ids pasted into SQL must pass an allow-list (`A-Z a-z 0-9 . _ ~ : / -`; anything else stops the run), so no `'` can end the SQL string and no `"`, `` ` ``, `$` or `\` can break the shell's double quotes. A read (`n` ≥ 1 consent rows for the pair) then confirms the ids match a real pair, and the consent delete must report ≥ 1. `--file` is never used: without a terminal or with `--json` it starts an import at once, with no question, and the database cannot serve queries while it runs.
- **Hooks read only server data:** the token hook reads the token the library just issued; the consent hook reads the server session.
- **Fail closed:** `/mcp` gives 503 on a D1 error; both hooks throw; a token answer the hook cannot read is refused. No path treats an error as a grant, and nothing is cached.
- **Consent hook failure:** the consent row stays and no code is given. Leftovers are swept at that user's next token request. A leftover refreshed in that gap would survive. It needs a D1 failure at consent time plus a leftover in use at that moment; accepted.
- **`skip_consent` clients** would be locked out by §3.5 and §3.8. The app registers none; `check.sql` checks production.
- **Origin:** the Settings POST is covered by the same-origin check on writes (domain-switch §3.14).
- **Library coupling:** we write tables the library owns and hook two of its endpoints. Typecheck catches column renames; C1–C28 and the probe file catch behaviour changes. Re-run both on every Better Auth upgrade.
- **Accepted windows:** userinfo and introspect for a pre-revoke JWT, ≤ 3600 s. Neither reaches inventory data.
- **Pending code across a reconnect:** a code issued before a Disconnect and exchanged after a reconnect within 600 s passes `confirmGrant`. Its tokens are newer than the new consent, so the sweep keeps them. The user has just authorized that same client again. If the reconnect granted **fewer** scopes, that code's tokens keep the old scopes until they expire (the code lives up to 600 s). The only extra reach is `profile` and `email` through userinfo. Accepted (auditor, rev 2).

### 7.3 Other

- **Shared client ids.** Clients that use a Client ID Metadata Document (CIMD) share one `client_id` (a URL) across installs. Domain-switch 4.16 first checks whether the old and new Claude Code connectors have the same `client_id` (a read-only query of the user's `oauth_consent` rows, with the user's yes, or the connectors' own settings). Then:
  - **Different ids:** Disconnect the old one, as AC13 says.
  - **Same id:** show the user this note first, then Disconnect, check the new connector gets 401 on `/mcp`, connect the new connector again, and run DB16:
    > If both Claude Code connectors use the same app ID, Settings shows them as a single app. Disconnecting it signs out every Claude Code install on your account. Afterwards, connect the one you want to keep again; it will ask you to approve access once more. The old one stays signed out.
- **Grants with no `resource` (Q7):** refused after this deploy. `check.sql` lists any client that still gets opaque tokens, before the deploy, so the user knows.
- **Migrations:** none.
- **Performance on Workers:** one indexed D1 read per `/mcp` request. Per code exchange or refresh, one batch (two deletes and one read) over one user's rows. Per consent, one batch of two deletes. Per Disconnect, one read and one 3-statement batch.
- **Deploy:** no new secrets or bindings. Rollback: the Deploy A version; the bug returns, data is unaffected. Deploy B must contain this fix (step 4.12).

## 8. Open questions

- **Q1 answered (user):** after Deploy A, before Deploy B, as its own PR and deploy (steps 4.12–4.13).
- **Q2 answered (auditor):** the cleanup is required (§3.10). Each remote step still needs the user's yes when it runs.
- **Q3 answered (auditor):** the userinfo window is accepted (keep C4). R9 is accepted only with §3.8.
- **Q4 (researcher, not blocking)** Does a Better Auth release after 1.7.29 export a supported way to end one user's grant for one client? If so, switch to it later.
- **Q5 answered (auditor, rev 2):** the consent sweep is needed for C18, safe (whole-second times plus 5 s slack), and there is no simpler design.
- **Q6 closed:** P9 passed, so no scheduled sweep.
- **Q7 answered (planner): option (a), refuse grants with no `resource` at the token endpoint.** Reasons: (1) such a grant gets opaque tokens, which `/mcp` already refuses (P2 l. 93), so no MCP client can work this way today, and only a non-MCP client that wants userinfo loses anything; the app has none. (2) Clients that send `resource` on the authorize request still get JWTs (P2 l. 103). (3) Option (b) means finding the token row from the opaque token: the row stores a hash made by the library's internal `storeToken`, reachable only through `getOAuthProviderApi(ctx, opts)` with the provider's options and its token prefix. That ties us to an internal storage format, for no user gain. (4) The refusal is a few lines inside a check we already write, and it is fail closed. `check.sql` shows before the deploy whether any client is affected.
- **Q8 answered (researcher):** R15, quoted.
- **Q9 (chief → user, not blocking)** Should Settings also explain that installs sharing one app ID show as one app (a new i18n key in en and pl)? This plan only gives the note to the user at domain-switch 4.16.

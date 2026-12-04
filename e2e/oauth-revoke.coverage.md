# OAuth revoke: coverage table

Plan: `docs/plans/oauth-revoke-tokens.md` rev 3, §5 (acceptance criteria) and §6 (tests). Branch `fix/oauth-revoke-tokens`
(implementer tip `89a20d7` plus the tester's commit). Each plan test id and each locally testable clause of each AC maps
to a test (file: name) or a smoke row. Files are under `studio/`. Abbreviations: **CA** `test/connected-apps.test.ts`,
**COV** `test/oauth-revoke-coverage.test.ts` (added by the tester), **GH** `test/oauth-grant-hooks.test.ts`,
**PDS** `test/probes-domain-switch.test.ts`, **DS** `test/domain-switch.test.ts`, **SMK** `e2e/oauth-revoke.smoke.md`.

## §6.2 test ids

| Id | Covered by | Note |
|---|---|---|
| C1 | CA "C1: Disconnect → the current refresh token gets 400 invalid_grant" | |
| C2 | CA "C2: Disconnect within 30 s of a rotation → the pre-rotation token, used first, gets 400 (no replay); then the current one too" | |
| C3 Bearer | CA "C3+C26 Bearer: …" | |
| C3 DPoP | CA "C3 DPoP: with a valid proof, our 401 picks the DPoP scheme …" + COV "AC2/C3 DPoP: before the Worker's CORS, our 401 has the library's status, Content-Type and Access-Control-Expose-Headers" | CA's "ours" side calls `unauthorized()` with a DPoP request, not an end-to-end DPoP-bound token (the library issues no DPoP-bound tokens here). The COV test closes the "same headers before the Worker's CORS layer" gap. Accepted |
| C4 | CA "C4: … pre-revoke JWT still gets 200 on /oauth2/userinfo (accepted window ≤ 3600 s …)" | |
| C5 | CA "C5: Disconnect → no consent, refresh or access token row for (user, client)" | |
| C6 | CA "C6: users A and B grant client X; …" | userId isolation |
| C7 | CA "C7: user A grants clients X and Y; …" | |
| C8 | CA "C8: Disconnect, then connect the same client again …" | |
| C9 | CA "C9: A posts B's consent id → 404 not_found; …" + COV "AC8/C9b: A posts A's own consent id with userId naming B → …" | C9b is the tester's near miss: the userId field is ignored in the success path too |
| C10 | CA "C10: id missing or empty or over 200 characters → 400 invalid; an extra clientId … ignored" | |
| C11 | CA "C11: a valid token after only the consent row was deleted …" | |
| C12 | CA "C12: two Disconnects at once …" | |
| C13 | CA "C13 (R22): when the consent delete fails inside the batch, the token deletes before it are rolled back" | |
| C14 | CA "C14: isGranted is false for another user's consent on the same client; the 5 s slack is exact (near misses)" | |
| C15 | CA "C15: intent missing, empty or 'delete' → 400 invalid; no row changes" | |
| C16 | CA "C16: a code issued before the Disconnect and exchanged after it → 400 …" | |
| C17 | CA "C17: Disconnect, connect … again, then the pre-Disconnect JWT on /mcp → 401 …"; GH "C17 readGrantClaims" (9 cases); GH "C17: → 401 in the AC2 shape …" | |
| C18 | CA "C18: a leftover refresh row 6 s older …"; CA "C18 (no reconnect): …" | |
| C18b | CA "C18b (near miss): a leftover only 2 s older …" | |
| C19 | COV "C19 (recorded): …", "C19/AC20: …", "C19 near miss (AC21): …", "C19 boundary: …" | The CA `it.todo("C19: not run …")` was **superseded** by these four tests; commit `758a1c6` replaced it with a comment (`test/connected-apps.test.ts:597-598`) that points here. The old todo's reason was only half right: a signed-in registration can ask for `client_credentials`, but with the app's options no client gets `client_credentials` scopes, so the grant answers 400 `unauthorized_client` (recorded). COV seeds the scopes in D1 to reach the hook: 200, JWT with sub = azp = client id (R23 verified), 401 on `/mcp`. |
| C20 | CA "C20: POST /oauth2/delete-consent and /oauth2/update-consent … → 404; …" | |
| C21 | CA "C21: a D1 error in the consent check → 503 … (Worker entry), never 200" | |
| C22 | CA "C22: plain leftover from the old code → sweep.sql …" | |
| C22b | CA "C22b: reconnected pair …" | |
| C23 | GH "C23 checkTokenAnswer" (7 cases incl. near miss) | |
| C24 | CA "C24: a tool that throws → the answer is not 503 (recorded status)" | |
| C25 | CA "C25: the consent hook with a D1 that throws → 500 and no code; …" | |
| C26 | CA "C3+C26 Bearer: … the helper gets the same mcpAuth as requireMcpAuth" | |
| C27 | CA "C27: no resource on authorize or token → …"; CA "C27: the refresh of a no-resource grant issued by the old code → …" | |
| C28 | CA "C28 (near miss): resource on the authorize request only → 200 with a JWT" | |
| T10b pin: `revokeLikeSettings` calls the Settings action | PDS helper `revokeLikeSettings` (uses `postSettings`) | |
| T10b pin: U18 REFUTED → FIXED | PDS "T10b/U18 FIXED: …" | |
| T10b pin: pre-rotation replay | PDS "T10b (recorded): … no longer replays after the revoke (400 invalid_grant)" | |
| T10b pin: candidate fix renamed | PDS "T10b candidate fix (probe of the library, not the shipped fix): …" | |

## §5 acceptance criteria, clause by clause

| AC clause | Covered by |
|---|---|
| AC1 current refresh → 400 | C1 |
| AC1 older rotated refresh → 400 | COV "AC1 (older rotated): after two rotations, the first, second and current …" (added: C1/C2 only cover current and one rotation back) |
| AC1 rotated < 30 s ago, used first → 400 | C2; PDS T10b recorded |
| AC2 401 at once on `/mcp` | C3 Bearer, C17 |
| AC2 same status / Content-Type / Expose-Headers / WWW-Authenticate minus description, Bearer and DPoP | C3 Bearer, C3 DPoP, COV AC2/C3 DPoP |
| AC2 `error_description` = `access revoked`, exact body | C3 Bearer, C3 DPoP |
| AC3 userinfo 200 in the ≤ 3600 s window | C4; PDS T10b/U18 FIXED |
| AC4 no rows in 3 tables | C5 |
| AC4 one `db.batch` | C13 (rollback proves one batch) |
| AC5 other user, same client untouched | C6; COV AC8/C9b; COV "§3.3 sweep near miss (userId)" |
| AC6 same user, other client untouched | C7; COV "§3.3 sweep near miss (client)" |
| AC7 reconnect works, listed again | C8; SMK S5 |
| AC8 foreign id → 404, no row changes | C9 |
| AC8 missing / empty id → 400 | C10 |
| AC8 other intent → 400 | C15 |
| AC8 `clientId` / `userId` fields ignored | C10 (clientId), C9 (userId on failure), COV AC8/C9b (userId on success) |
| AC9 no consent → 401 | C11, C14 |
| AC9 claims without sub / azp / finite iat → 401 in AC2 shape | GH C17 cases |
| AC9 token > 5 s older than consent → 401 | C17; C14 (slack exact) |
| AC10 `settings.revokeFailed` in page language | SMK S4 (en + pl, 1280 + 375); `test/locales.test.ts` parity; DS "a same-origin form action (POST /settings) still reaches the action" (body `{ error: "not_found" }`). No component-render unit test (the repo has no render-test pattern); smoke covers it |
| AC11 concurrent Disconnects | C12 |
| AC12 typecheck + suite; T10b pins flipped, not deleted | full run (see the return); PDS pins above |
| AC13 | **not local: after deploy** (user, production connectors) |
| AC14 cleanup run order on remote D1 | **not local: after deploy**. The SQL itself is covered locally by C22, C22b |
| AC15 smoke S1–S6 | SMK, all 12 entries pass |
| AC16 code after Disconnect → 400, no-store, no tokens, no rows | C16 |
| AC16 surviving refresh → 400, no-store, no tokens, no rows | COV "AC16 (refresh): …" (added: C18 checked 400 only) |
| AC17 leftover ≥ 6 s older fails after reconnect | C18, C18b (near miss), C25 |
| AC18 D1 error → 503 with CORS, never 200 | C21 |
| AC18 tool error never 503 | C24 |
| AC19 delete-/update-consent → 404, nothing changes; get-consents works | C20 |
| AC20 client-credentials token → 401 on `/mcp` | COV "C19/AC20: …" |
| AC20 client-credentials grant with resource → 200 | COV "C19/AC20: …" (scopes seeded in D1; with real options the grant is 400, COV "C19 (recorded)") |
| AC21 no resource → 400 invalid_target, code exchange and refresh | C27 (both); COV "C19 near miss (AC21)" (client_credentials) |
| AC21 resource on authorize only → 200 | C28 |

## Security-audit items (coordinator, same run)

| Item | Covered by |
|---|---|
| Same-origin POST /settings reaches the action (status alone is not proof) | DS "a same-origin form action (POST /settings) still reaches the action": 404 plus `content-type: application/json` and body exactly `{ error: "not_found" }`; near miss `POST /settingz` → 404 whose body has no `not_found` |
| Cross-origin POST /settings → 403 | DS "security audit (oauth-revoke): a cross-origin POST /settings revoke → 403 and the grant is untouched; the same POST same-origin revokes it" (origins `https://www.cimelia.pl`, `https://evil.example.test`, `http://localhost:5174`; consent and refresh rows stay 1; same-origin control → 200 `{ ok: true }`, rows 0) |

## Counts

- §6.2 ids: 31 rows (C1–C28, C3 split Bearer/DPoP, C18b, C22b) + 4 T10b pins = **35 rows, 35 covered, 0 MISSING**.
- §5 AC clauses: **36 rows: 34 covered, 2 not local (AC13, AC14 remote part, after deploy), 0 MISSING**.
- Security-audit items: **2 rows, 2 covered**.
- No leftovers: the superseded CA `it.todo("C19: …")` was replaced in commit `758a1c6` by a comment (`test/connected-apps.test.ts:597-598`) pointing to the four COV C19 tests.

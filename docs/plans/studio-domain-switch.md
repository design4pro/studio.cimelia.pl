# Domain switch: inventory.cimelia.pl → studio.cimelia.pl (roadmap Phase A, A2)

Status: **plan, rev 4.2 (2026-12-04). Ready for Deploy B.** Step 4.12b is done (the branch is rebased onto `d2e339f`). U20, part of step 4.13, is probed (`701ec1b`).
- Deploy A is live since 2026-12-03 (`86065bd5`, `docs/deploy/2026-12-03-studio-deploy-a.md`). Rows DA1–DA14 passed.
- The OAuth revoke fix (`docs/plans/oauth-revoke-tokens.md` rev 3.3) is live on top of A: version `95636287`, from `main` `d2e339f`, deployed 2026-12-04 06:47Z (`docs/deploy/2026-12-04-oauth-revoke.md`). Its cleanup is done (AC14 there, 07:03Z).
- Deploy B's code is `feat/studio-domain-switch-b` at `bccc77d`. It is local only and was cut from `66c4acf`, before the fix. Step 4.12b brings it onto `main`.
- Step 4.9 (`docs/deploy/auto-deploy.md` §7) is still open.

Changelog:
- **Rev 4.2 (2026-12-04):** step 4.13 no longer adds DB rows to the smoke file; DB1–DB18 are recorded in the B deploy log (`docs/deploy/<date>-studio-deploy-b.md`), as DA1–DA14 were in the Deploy A log (§6.3). New step 4.12d: the `wrangler.jsonc` rollback comment names `95636287`. Step 4.13 gets the tester's config cross-check in `test/wrangler-config.test.ts`. AC28 lists 7 files; 4.14 counts the new test.
- **Rev 4.1 (2026-12-04): the security auditor's answers.**
  - Q5 is answered: Disconnect before re-adding (§8).
  - §3.17 and S9 corrected: userinfo **does** check the audience, against the `oauth_resource` rows (`isAudienceClaimAllowed`). The inventory `/mcp` row stays in D1, which is why old-grant tokens still read userinfo.
  - §3.17: the old connector may still refresh through the 308, so the ≤ 1 h userinfo window starts at the Disconnect, not at B. DB18 notes a possible leftover `invalid_grant`.
  - U20 is probed (studio `701ec1b`). U24 is answered from code (401). The `aud` of a refreshed old-grant token is a list: `[inventory /mcp, studio userinfo]` (§3.9, §3.17, §7.1, S9).
  - New optional step 4.16b (yes B7, default not done) and open question Q6: disable the inventory `/mcp` resource row. New claim U26.
  - Step 4.12 gets the README line for the reconnect section.
  - AC28 lists 6 files: the U20 test from step 4.13 is in the B diff.
- **Rev 4 (2026-12-04): the revoke fix is live.**
  - U18 is fixed (§2, §3.9, §7.1, S9).
  - New step 4.12b: rebase B onto `origin/main`.
  - New §3.17: what the issuer change does to grants and tokens.
  - §3.11: B rolls back to `95636287`, never to `86065bd5`.
  - Steps 4.11, 4.13–4.16 are rewritten. In 4.16 the user now Disconnects the old grant **before** re-adding.
  - New list: the yeses for Deploy B (end of §4).
  - Criteria: AC26 is updated; AC27 and AC28 are new.
  - Rows: DB16 is updated; DB17 and DB18 are new.
  - Claims U20–U25 are new. Q5 is new.

Rev 3 changes (from the security review and the smoke run):
- New in Deploy A scope:
  - a `safeNext` fix (§3.15, S1);
  - a same-origin check on app writes (§3.14, S6);
  - a `next` fix (§3.15);
  - an autosave backoff fix (§3.16);
  - `"preview_urls": false` (§3.5).
- §3.3: the CORS headers on the redirect help only GETs and simple POSTs. A real MCP `POST /mcp` still fails.
- Step 4.16: revoking the old Claude Code client is now **required** (S9). T10 gets a revoke extension.
- The auditor decided S2b, S6 and S9 (§7.2). Nothing is left open in §8.
- The smoke log's real name is `studio/e2e/domain-switch.smoke.md`.
- 2026-12-03 (verifier findings): §3.3 and §3.14 now match the code. The origin check runs before the OPTIONS step, and it covers POST, PUT, PATCH and DELETE only.

Inputs: roadmap Phase A2; `docs/deploy/2026-12-03-release-1.md` (live state); `docs/deploy/auto-deploy.md` §7 (the same switch, written for auto-deploy); `dns-cimelia-pl.md`; lessons up to 2026-12-03.

Live state this plan starts from:
- Worker `cimelia-inventory`, version `d6afd581`.
- `wrangler.jsonc` routes: only `inventory.cimelia.pl` (`custom_domain: true`). `workers_dev: true`.
- `BETTER_AUTH_URL` = `https://inventory.cimelia.pl`.
- OAuth issuer = `https://inventory.cimelia.pl/api/auth`. MCP resource = `https://inventory.cimelia.pl/mcp`.
- `studio.cimelia.pl` has no DNS record.
- The Worker, D1 and R2 keep their `cimelia-inventory` names. Nothing is renamed.

## 1. Goal

The app is served at `https://studio.cimelia.pl`. Every old `https://inventory.cimelia.pl/...` URL sends the user to the same path on studio. Sign-in works on studio. MCP works at `https://studio.cimelia.pl/mcp` after the user re-adds the connector once.

## 2. Scope

**In scope**
- Deploy A: attach `studio.cimelia.pl` to the same Worker. Both hosts serve the app. Auth and OAuth stay on inventory.
- Deploy B: studio becomes the main host (auth URL, OAuth issuer, MCP resource). inventory answers every request with a 308 to studio.
- A small host-config module, wiring in the Worker entry and auth, and the tests for it.
- Deploy A also ships four fixes that the review and the smoke run found:
  - **`safeNext` open redirect** (medium, confirmed by the auditor). The `next` value after login could send the user to another site (§3.15).
  - **Same-origin check on app writes** (S6). A form on another `*.cimelia.pl` site could post to the app with the user's cookie (§3.14).
  - **`next` keeps `.data` and `_routes`**. After sign-in, the user could land on a raw data URL (§3.15).
  - **Autosave retry storm**. A save that keeps failing sent 26–69 POSTs per second (§3.16).
- Text that names the live host: README, `studio/CLAUDE.md`, the import User-Agent, `docs/deploy/auto-deploy.md` §7.
- Smoke checks on both hosts after each deploy. Rollback for each deploy.

**Out of scope**
- Renaming the Worker, D1, R2, or the `app/server/inventory/` module.
- Apex and `www` (they go to Shopify later). No DNS record other than the one the custom domain creates.
- Removing the inventory custom domain. The redirect stays indefinitely (§8 Q3).
- Deleting old OAuth clients or old sessions from D1.
- Landing auto-deploy. If it lands first, follow §3.13.
- Revoking old refresh tokens in D1 by hand. The revoke fix (`oauth-revoke-tokens.md`, live as `95636287`) makes Settings → Disconnect delete the grant's consent and token rows. Its one-time cleanup is done. The user Disconnects the inventory-era grant in step 4.16 (S9).

## 3. Design

### 3.1 Custom domain, not a route

Use a Workers **Custom Domain** for studio, as inventory already does:

```jsonc
"routes": [
  { "pattern": "inventory.cimelia.pl", "custom_domain": true },
  { "pattern": "studio.cimelia.pl", "custom_domain": true }
]
```

Why:
- The Worker is the origin; there is no server behind it. Cloudflare docs (Custom Domains): Cloudflare "will create DNS records and issue necessary certificates on your behalf." So `wrangler deploy` creates the `studio` DNS record and its certificate. Nobody adds a record by hand.
- A route (`studio.cimelia.pl/*` with `zone_name`) would need a proxied DNS record we make ourselves (docs: "You must have a Cloudflare proxied (orange-clouded) DNS record for the hostname before adding a route"). That is one more manual step and one more thing to forget on rollback.
- Docs (Enforce DNS-only): Workers custom-domain records are "read-only proxied records" in the DNS table. So no one edits them by mistake in the dashboard.

Conditions (checked in the deployer's preflight, read-only):
- No DNS record exists for `studio`. In a TTY, wrangler asks before overriding one. In CI it overrides without asking (auto-deploy.md §2b, source read).
- The deploy credentials have Workers Routes: Write on `cimelia.pl`. Docs (Workers authorization): changing custom domains during deploy needs "Editor for the Worker, plus Workers Routes Write for every affected zone."

Both hosts stay on this one Worker after Deploy B. inventory must stay attached, or nothing can answer with the redirect.

### 3.2 Host config module: `app/server/hosts.ts` (new)

One deep module owns every fact about hosts. Callers learn three functions. Parsing, checking and the redirect rules sit behind them.

```ts
export interface HostConfig {
  /** Main origin, e.g. "https://studio.cimelia.pl". No trailing slash. From BETTER_AUTH_URL. */
  readonly canonicalOrigin: string;
  /** Extra origins Better Auth trusts, besides canonicalOrigin. Exact https origins only. */
  readonly extraTrustedOrigins: readonly string[];
  /** Hostnames answered with a 308 to canonicalOrigin. Lower case, exact match. */
  readonly redirectHosts: readonly string[];
}

/** Pure. Throws HostConfigError on any bad value (fail closed, never a silent fallback). */
export function parseHostConfig(vars: {
  BETTER_AUTH_URL: string;
  AUTH_EXTRA_ORIGINS?: string; // comma-separated origins, may be ""
  REDIRECT_HOSTS?: string;     // comma-separated hostnames, may be ""
}): HostConfig;

/** parseHostConfig(env), cached per isolate like getAuth(). */
export function getHostConfig(): HostConfig;

/** Pure. A 308 Response when the request's host is in redirectHosts, else null. */
export function hostRedirect(request: Request, config: HostConfig): Response | null;
```

Rules inside `parseHostConfig` (each one gets a test, §6.1):
- `BETTER_AUTH_URL` must parse as a URL with no path (other than `/`), query, hash or credentials. It must be `https:`, or `http:` on a loopback host (local dev and tests use `http://localhost:5173`). The result is its `origin`.
- Each `AUTH_EXTRA_ORIGINS` entry: trim, skip empty, then the same check, but `https:` only. No `*` anywhere. The entry must equal its own `URL.origin`, so `https://studio.cimelia.pl/` and `https://studio.cimelia.pl/x` are refused. Drop duplicates and any entry equal to the canonical origin.
- Each `REDIRECT_HOSTS` entry: trim, lower-case, skip empty. It must be a bare hostname (letters, digits, dots, hyphens; no scheme, port, path, `*` or `@`). It must **not** equal the canonical hostname, because that would make a redirect loop.

Rules inside `hostRedirect`:
- Take `new URL(request.url).hostname`. workerd's URL parser has already lower-cased it, but it keeps a trailing dot (U14).
- **Strip one trailing dot**, so `inventory.cimelia.pl.` matches `inventory.cimelia.pl`. Two dots are not stripped, and that host does not match.
- Then match exactly against `redirectHosts`. No suffix or prefix match.
- Never redirect the canonical host, even if the config somehow lists it, and even when it is written with a trailing dot. This is a second guard against a loop.
- `Location` = `canonicalOrigin + url.pathname + url.search`, joined as strings. **Never** `new URL(path, base)`: a path like `//evil.example/x` would then become a different host. The probe shows this matters: workerd turns `/\evil.example` and `/..//evil.example` into the pathname `//evil.example` (U14).
- Status **308** for every method, including GET, HEAD and OPTIONS (see §3.7).
- Headers: `Location` and `Cache-Control: max-age=86400`. No body.

The Worker sees only the hosts Cloudflare routes to it: the custom domains and the `workers.dev` host. The redirect target never comes from the request (Host header, query or path prefix). So no request can choose where the redirect goes.

### 3.3 Worker entry order (`workers/app.ts`)

New first step, before everything that exists today:

```
1. hostRedirect(request, getHostConfig())  → if a Response: return it
                                               (with CORS headers when the path is /mcp or /.well-known/*)
2. same-origin check on app writes (§3.14)  → 403             (new in rev 3)
3. OPTIONS on /mcp or /.well-known/*        → 204 with CORS   (unchanged)
4. checkBodySize                            → 400/411/413     (unchanged)
5. /mcp, /.well-known/*, /api/auth/*, React Router            (unchanged)
```

The redirect comes first so that:
- a POST to old `/mcp` gets a 308, not a 403, 411 or 401;
- nothing reads the body of a request we are only redirecting.

The same-origin check comes before the body check, so a refused request is never read either.

The same-origin check and the OPTIONS step could swap places with no change in behaviour: OPTIONS is never a write, so the check always lets it through.

CORS headers on the redirect for `/mcp` and `/.well-known/*` are the same `withCors` as today. Smoke row L7 shows what they do and don't do (U10):
- **They help** GET discovery and simple POSTs. A browser follows the 308 because the headers are there.
- **They don't help** a real MCP `POST /mcp`. It sends `Content-Type: application/json` and `Authorization`, so the browser sends an OPTIONS preflight first. That preflight gets a 308, and browsers never follow a redirect on a preflight.
- So a browser-based MCP client pointed at inventory fails after B, as §3.9 already expects. We keep the headers because they cost nothing and keep discovery working.

### 3.4 Auth: trusted origins, one source of truth

- `app/server/auth-options.ts`: `AuthConfig` gets `trustedOrigins?: readonly string[]`, passed through as Better Auth's `trustedOrigins`. Nothing else in the options changes. `crossSubDomainCookies` stays `false`.
- `app/server/auth.ts`: `baseURL: cfg.canonicalOrigin`, `trustedOrigins: cfg.extraTrustedOrigins`, where `cfg = getHostConfig()`.
- `app/server/mcp/handler.ts`: `base` = `getHostConfig().canonicalOrigin` (today it is the same value, from `env.BETTER_AUTH_URL`).
- `app/routes/settings.tsx`: the MCP URL shown in Settings = `canonicalOrigin + MCP_PATH`, **not** the request's origin. Without this, during Deploy A Settings on studio would show `https://studio.cimelia.pl/mcp`. That URL cannot work in A, because its metadata names the inventory resource (§3.9).
- Our own variable name is `AUTH_EXTRA_ORIGINS`. We do not set Better Auth's `BETTER_AUTH_TRUSTED_ORIGINS` env var, which the library also reads (source: `better-auth/dist/context/helpers.mjs:87`). That way every trusted origin passes the checks in §3.2.

Alternative rejected: Better Auth's dynamic `baseURL: { allowedHosts: [...] }` (exists in 1.7.29, `helpers.mjs:66`). It gives each host its own issuer. That means `requireMcpAuth` can no longer be used (its own doc comment: "a server using a dynamic `baseURL`, use `createMcpProtectedRequestHandler`"), and tokens from one host fail on the other. It is more code and more risk for a short in-between state that Deploy B ends the same day.

### 3.5 Deploy A: both hosts serve, auth stays on inventory

`wrangler.jsonc`:
```jsonc
"vars": {
  "BETTER_AUTH_URL": "https://inventory.cimelia.pl",
  "AUTH_EXTRA_ORIGINS": "https://studio.cimelia.pl",
  "REDIRECT_HOSTS": ""
},
"routes": [
  { "pattern": "inventory.cimelia.pl", "custom_domain": true },
  { "pattern": "studio.cimelia.pl", "custom_domain": true }
],
"workers_dev": true,
"preview_urls": false
```

`"preview_urls": false` is new in rev 3.
- Why: preview URLs serve each uploaded version on its own `*.workers.dev` hostname. Those hosts are not in `REDIRECT_HOSTS` and are not trusted origins. They would be extra copies of the app outside the switch.
- Docs (Wrangler configuration): `preview_urls` "Enables Version URLs and `workers.dev` Preview URLs. If omitted, Wrangler does not change an existing setting." So it must be set explicitly.
- It stays `false` in Deploy B.
- The deployer checks it in the built config (steps 4.8 and 4.15).

Code: everything in §3.2–§3.4 and §3.14–§3.16 ships in Deploy A. `REDIRECT_HOSTS` is empty, so the redirect code is deployed but does nothing. That lets Deploy B be a **config-only** change, and rolling back B is one command (§3.11).

`vitest.config.ts`: the test bindings override `AUTH_EXTRA_ORIGINS = "https://extra.example.test"` and `REDIRECT_HOSTS = "legacy.example.test"`, next to the existing `BETTER_AUTH_URL = "http://localhost:5173"` override. Entry tests can then drive the redirect through the real `workers/app.ts` without depending on the shipped values.

What users see in A:
- inventory: no change. Sign-in, MCP and existing sessions all work.
- studio: the app, with its own sign-in. A user signs in once on studio (cookies are per host, §3.8). Settings on either host shows the MCP URL `https://inventory.cimelia.pl/mcp`.
- MCP stays on inventory. Do not add a connector on studio in A.

### 3.6 Deploy B: studio is the main host, inventory redirects

`wrangler.jsonc`:
```jsonc
"vars": {
  "BETTER_AUTH_URL": "https://studio.cimelia.pl",
  "AUTH_EXTRA_ORIGINS": "",
  "REDIRECT_HOSTS": "inventory.cimelia.pl,cimelia-inventory.design4pro.workers.dev"
},
"routes": unchanged from A (both custom domains)
```

Effects, all from the config. Better Auth and the MCP plugin build the issuer and the resource from `baseURL`.
- Issuer → `https://studio.cimelia.pl/api/auth`. Metadata at `/.well-known/oauth-authorization-server/api/auth`.
- Protected resource → `https://studio.cimelia.pl/mcp`. `authorization_servers` → `[issuer]`.
- `WWW-Authenticate` on `/mcp` → `resource_metadata="https://studio.cimelia.pl/.well-known/oauth-protected-resource/mcp"`.
- inventory is not trusted any more. It doesn't need to be: every inventory request gets a 308 before auth runs.
- The `workers.dev` host also answers with a 308 to studio (§8 Q2). `workers_dev` stays `true` in `wrangler.jsonc`, or there would be no host left to answer.

Small text changes in the same change set (no logic):
- `app/server/import/index.ts`: User-Agent `+https://studio.cimelia.pl`, plus its test in `test/import-guard.test.ts`.
- `studio/README.md`: the live address and the MCP commands now name studio. The reconnect section gets one line (rev 4.1, step 4.12c): "first Disconnect the old entry in Settings → Connected apps."
- `studio/CLAUDE.md`: the Domain line now says studio is live.

What users see in B:
- Any inventory URL → 308 → the same path and query on studio.
- They are signed out on studio unless they signed in there during A. The login page keeps `?next=<path>`, so they land back on the page they wanted.
- Existing MCP connectors stop working. The user removes the connector and adds it again with the studio URL (§3.9).

### 3.7 The redirect rule

| Question | Decision | Why |
|---|---|---|
| Where | In the Worker (`hostRedirect`) | It lives in the repo with tests, ships and rolls back with `wrangler rollback`, and needs no dashboard change. A Cloudflare Redirect Rule would also work (docs: Single Redirects "execute before the origin is contacted"), and inventory already has a proxied record through its custom domain. But a rule is zone config outside the repo: `wrangler rollback` does not undo it, and it needs its own production action |
| Status | **308** for all methods | 308 keeps the method and the body. A 301 lets clients turn a POST into a GET, which would break `/mcp` and form posts. For GET, browsers treat 301 and 308 the same |
| Path and query | Kept exactly: `pathname + search` | Bookmarks, `?next=`, `.data` URLs and image URLs keep working |
| Which hosts | Only those listed in `REDIRECT_HOSTS` | localhost, `vite preview` and tests are never redirected. A rule like "redirect every host that isn't canonical" would send local preview runs to production |
| Caching | `Cache-Control: max-age=86400` | Limits how long a browser remembers the redirect. Even if a browser remembers it after a rollback of B, it lands on studio, which still works in the A state |
| `/mcp`, `/.well-known/*` | Redirected like any other path, with CORS headers | Old MCP configs fail either way (§3.9). A uniform rule is simplest and easiest to test |

### 3.8 Sessions and cookies

- Cookies are host-only: `crossSubDomainCookies: { enabled: false }`, and probe R13 shows no `Domain=` attribute on `session_token` when the request host matches `baseURL` (`test/d1-probes.test.ts`). A cookie set on inventory is never sent to studio, and the reverse.
- **Existing inventory sessions do not carry over.** Every user signs in again on studio once. The session rows stay in D1 until they expire (30 days) and do no harm.
- In A, a user can hold one session on each host. They are independent; signing out on one leaves the other.
- **A user mid-session at Deploy B:**
  - A full page load or reload in an inventory tab → 308 → studio → no cookie → `/login?next=<path>` → after sign-in, back to the same page.
  - Client-side navigation in an already-open inventory tab fetches `*.data` from inventory → 308 to studio → a cross-origin redirect without CORS headers → the fetch fails (U9). The user sees the app's error screen. A reload fixes it.
  - **An open design editor in an inventory tab:** its autosave POST to inventory gets a 308 to studio, cross-origin, with no cookie, so the save fails (smoke L6 saw this). **Treat unsaved changes in an inventory tab at the moment of B as lost.** Mitigation: the user works on studio during A and closes inventory tabs before B (step 4.11). The deployer checks the logs for inventory traffic just before B.
  - **Before the §3.16 fix,** that failing editor would also retry in a loop: 26–69 POSTs per second until the tab closed (smoke L6, finding F1). Each one costs a Worker request and floods the `wrangler tail` check in row DB12. The fix in Deploy A slows retries to the planned backoff, so a forgotten tab sends at most one POST every 30 seconds.
- A session made on studio (in A or B) keeps working after a rollback of B. Same D1, same cookie host.
- Side note from probe U1, not caused by the switch: the session cookie cache (`cookieCache`, 5 minutes) lets a client that still holds an old `session_data` cookie stay signed in for up to 5 minutes after sign-out. Browsers drop the cookie on sign-out, so this only affects a client that kept a copy. The app behaves the same way today. Listed for the auditor as S10.

### 3.9 OAuth and MCP

Facts (probed in `studio/test/probes-domain-switch.test.ts`, unless marked):
- `requireMcpAuth` checks each token's signature, issuer, audience and expiry. Issuer = Better Auth's `baseURL` (`…/api/auth`). Audience = our `resource`. Source: `node_modules/@better-auth/mcp/dist/index.mjs:236-261`. Probed by U5.
- The metadata takes the issuer and resource from config. `Host` and `X-Forwarded-Host` headers are ignored (U4).
- JWKS keys live in D1 (jwt plugin), not per host, so signatures stay valid across the switch. Not probed separately; U5 used the same D1 for both configs.

**During A** (issuer inventory on both hosts):
- Existing MCP clients on `https://inventory.cimelia.pl/mcp` keep working. Nothing about their tokens changes.
- On studio, the metadata still names the inventory issuer and resource (U4). A client pointed at `https://studio.cimelia.pl/mcp` would read `resource = https://inventory.cimelia.pl/mcp`, which does not match its URL. A spec-following client refuses that (U8). So: no MCP on studio in A. Settings shows the inventory URL (§3.4).

**After B** (issuer studio):
- **Old access tokens are rejected** (probed, U5): their `iss` and `aud` name inventory. Result: 401 with a `WWW-Authenticate` pointing at studio metadata.
- **Old refresh tokens still work at the token endpoint** (probed, U6).
  - A refresh with no `resource` parameter on studio returns 200.
  - The new token has `iss` = studio. Its `aud` names inventory `/mcp` and never studio `/mcp`. With `openid` in scope it is the list `[inventory /mcp, studio /api/auth/oauth2/userinfo]` (U20).
  - Studio `/mcp` rejects it, so the old connection does not come back by itself.
  - But the old refresh token keeps minting tokens until it expires or is revoked.
  - **Decision (auditor, S9): the user Disconnects the inventory-era Claude Code grant in step 4.16. This is required.**
    - Why: the token it mints gets 200 from studio `/oauth2/userinfo`, which returns the user's name and email (T10b, probed without the app's token hook; with the hook, U20, probed in `701ec1b`). Userinfo does check the audience, but only against the `oauth_resource` rows, and the inventory `/mcp` row stays in D1 (§3.17).
    - Since the revoke fix, Disconnect deletes the grant's consent and token rows in one batch. The next refresh gets 400 `invalid_grant`, also on studio (T10b/U18 FIXED). Seen in production at 06:58:49Z on 2026-12-04: `/mcp` 401, token 400.
    - The full answer for each kind of grant and token is in §3.17.
- **Redirect URIs of registered clients** are the clients' own callback URLs (for Claude Code, a loopback port). They never name our host, so the switch does not touch them (U7). The plan does not rely on this: the user re-adds, which registers a new client.
- **Old configs pointing at inventory:** a POST to `inventory/mcp` gets a 308. Some clients don't follow redirects on POST. Those that do may drop the `Authorization` header on a cross-origin redirect, and will then find metadata whose `resource` (studio) does not match the URL they were configured with (U8). **Expected result: the old connector fails. We do not try to make it keep working.**
- **The fix, done once by the user** (step 4.16, rev 4 order). Claude Code is the only MCP client in use (§8 Q4):
  - **Required, first:** in Settings → Connected apps on studio, Disconnect the inventory-era Claude Code grant (S9). Do it before re-adding, so it is the only Claude Code entry listed (§3.17).
  - `claude mcp remove cimelia`
  - `claude mcp add --transport http cimelia https://studio.cimelia.pl/mcp`
  - then `/mcp` in Claude Code to sign in and allow.
  - Never add a connector on studio before B (U21).
- We do not accept both audiences in B. `requireMcpAuth` takes one resource, and every client has to change its URL anyway.

### 3.10 What changes where (summary)

| File | Deploy A | Deploy B |
|---|---|---|
| `app/server/hosts.ts` (new) | added | – |
| `workers/app.ts` | redirect first, then the same-origin check (§3.3, §3.14) | – |
| `app/server/session.ts` | `safeNext` fix; `next` without `.data` and `_routes` (§3.15) | – |
| `app/lib/designer/use-autosave.ts` | retry backoff fix (§3.16) | – |
| `app/server/auth-options.ts`, `auth.ts` | `trustedOrigins`, config from `hosts.ts` | – |
| `app/server/mcp/handler.ts` | base from `hosts.ts` | – |
| `app/routes/settings.tsx` | MCP URL = canonical | – |
| `wrangler.jsonc` | studio route, `AUTH_EXTRA_ORIGINS`, empty `REDIRECT_HOSTS`, `preview_urls: false` | `BETTER_AUTH_URL`, `AUTH_EXTRA_ORIGINS` = "", `REDIRECT_HOSTS` |
| `vitest.config.ts` | test overrides for the two new vars | – |
| `app/server/import/index.ts` | – | User-Agent → studio |
| `README.md`, `studio/CLAUDE.md` | – | studio is live |
| `docs/deploy/auto-deploy.md` §7 | Deploy A now also sets `AUTH_EXTRA_ORIGINS` | B is config-only; `SITE`/`url` → studio |

### 3.11 Rollback

Docs (Rollbacks): a rollback "creates a new deployment set to 100% of traffic for the selected version. It applies to your Worker's routes and domains." Vars belong to the version, so they roll back with it. **Custom domains do not.** Each rollback needs the user's yes.

| Deploy | Command | Result | What stays |
|---|---|---|---|
| A | `pnpm --dir studio exec wrangler rollback d6afd581-27ea-475d-b33a-e42e2f5aacf4` | inventory exactly as today | `studio.cimelia.pl` stays attached and serves the old code. There, sign-in fails (studio not trusted), so it is reachable but useless. To detach it fully: deploy a config without the studio route, or remove the custom domain in the dashboard. That is a separate production action, only if needed |
| B | `pnpm --dir studio exec wrangler rollback 95636287-cbc0-4da1-97ec-fb1ecc55495a` (rev 4: Deploy A plus the revoke fix, the version live before B) | back to the A state with the revoke fix: both hosts serve, issuer inventory, no redirect (also none on `workers.dev`) | A Claude Code connector already re-added on studio stops working and must point at inventory again (a new grant: remove, add the inventory URL, approve). Studio sessions stay valid. Redirects a browser cached for up to 1 day still land on studio, which works |

**Never roll B back to `86065bd5`.** That is Deploy A without the revoke fix, so Disconnect would stop ending refresh tokens again.

No data changes in either deploy, so there is no D1 restore.

### 3.12 Not changed

No schema or migration. No user input schema: the three vars are server config, set only in `wrangler.jsonc`. No new routes or MCP tools.

No UI strings, so no i18n keys and no content-i18n step:
- The Settings value changes, but its label does not.
- The 403 from §3.14 is a plain-text response, not a page.
- The editor keeps its existing "Couldn't save – retrying" status (§3.16).

### 3.13 If auto-deploy lands first

Follow `docs/deploy/auto-deploy.md` §7, updated by the deployer in step 4.9:
- PR A = this Deploy A.
- PR B = this Deploy B, plus `deploy.yml` `SITE` and environment `url` → studio.
- The route allowlist already lists both hosts.
- Merge B only after A's Deploy run and its smoke check pass.

### 3.14 Same-origin check on app writes (new in rev 3, S6)

The problem:
- Every `*.cimelia.pl` host counts as the "same site" as the app. That includes the future Shopify shop on the apex and `www`, which we do not control.
- So the browser sends the app's `SameSite=Lax` cookie with a form POST from any of those sites.
- Better Auth checks the origin only on `/api/auth/*`. The app's own forms and actions had no check.

The rule, in `workers/app.ts`, right after the redirect step and before the OPTIONS step (§3.3):
- It applies to POST, PUT, PATCH and DELETE only (as in AC19 and `app/server/origin-check.ts`).
- Other methods don't need it. They reach no app action, and a browser can't send them cross-site without a CORS grant, which the app never gives.
- It skips `/mcp` (bearer tokens, no cookies, and it needs CORS) and `/api/auth/*` (Better Auth checks those itself).
- If the request has an `Origin` header and it is **not exactly** the request's own origin (`new URL(request.url).origin`), the answer is **403** and the body is never read. `Origin: null` counts as different.
- A request with no `Origin` header passes, for the same reason as S2b. Browsers always send `Origin` on a cross-origin POST, so a missing header means a non-browser client, and that client has no cookie to misuse.

The comparison is with the request's **own** origin, not a list:
- In A, a page on studio posting to studio passes, and the same for inventory.
- No host ever trusts another host this way. In particular, `*.cimelia.pl` is never trusted as a whole.

The implementer's version must match this rule. If it differs (for example in how it treats a missing `Origin`), the chief settles it with the auditor before the verifier runs.

### 3.15 `safeNext` and the `next` value (new in rev 3, S1 and smoke F2)

**`safeNext` open redirect (medium, confirmed by the auditor).**
- Today `safeNext` (`app/server/session.ts`) refuses only values that don't start with `/` or that start with `//`.
- But the browser cleans up a URL before it uses it: it turns `\` into `/` and drops tab and newline characters. So `/\evil.example`, `/<tab>/evil.example` and `/\\evil.example` all become `//evil.example`, which means "go to evil.example".
- The rule now: `next` is used only if a browser would keep it on our own origin. Anything else gives the fallback (`/`).
- How the branch does it (commit `fab48b1`): it resolves `next` against a fixed fake origin (`https://app.invalid`), the way a browser reads a `Location` header. It refuses the value if the result leaves that origin or if its path still starts with `//`. Then it returns path + query + hash.
- This relies on workerd's URL parser treating `\`, tab and newline the same way a browser does (U17, §7.1).
- Any version that passes T12 is fine.

**`next` keeps the data-request suffix (smoke F2).**
- `requireUserMiddleware` builds `next` from the raw request path.
- On a client-side navigation with an expired session, that path is a data request such as `/designs.data?_routes=…`. After sign-in, the user lands on the raw data URL instead of the page.
- The rule now:
  - remove the data-request suffix: `/designs.data` → `/designs`, `/x/_.data` → `/x/`, and `/_root.data` → `/`. A result of `/` gives plain `/login` with no `next`;
  - remove the `_routes` query parameter;
  - keep every other query parameter.
- The branch does this in `pagePath` in `session.ts` (commit `7912297`). `app/server/body-limit.ts` (`routePath`) strips a similar suffix. Sharing one helper is the implementer's choice.
- Why it matters for B: an old inventory bookmark sends the user through `/login?next=…`, and the `next` value must lead to a real page.

### 3.16 Autosave backoff (new in rev 3, smoke F1)

The bug, in `app/lib/designer/use-autosave.ts`:
- The debounce effect lists `net` in its dependencies.
- Each failed save flips `net` between `"error"` and `"saving"`, so the effect runs again and schedules another save at once. That bypasses the 5 s / 15 s / 30 s retry backoff.
- After the first 10 seconds the wait is 0, so the editor sent **26–69 POSTs per second** until the tab closed.
- Any lasting error does this: a 5xx, a network error, an expired session, or (after Deploy B) the 308 from inventory.

The rule now:
- After an `"error"` result, the next save waits for the retry timer: 5 s, then 15 s, then 30 s, then every 30 s.
- New edits during that wait do not make it shorter.
- The `"conflict"` path and the "back online → save now" path are unchanged.
- How the branch does it (commit `f7e7114`): the timing rules are pure functions in `app/lib/designer/autosave-timing.ts` (`debounceDelay`, `retryDelay`). The hook calls them, and `debounceDelay` returns "no save" while a retry is pending. This keeps the rule testable without React.

Why it matters for Deploy B: an editor left open on inventory would otherwise flood the Worker with redirected POSTs (§3.8). With the fix it sends at most one every 30 seconds.

### 3.17 Grants and tokens across the issuer change (new in rev 4)

Starting point, 2026-12-04 (`docs/deploy/2026-12-04-oauth-revoke.md` §F2/I):
- The user has one live grant: Claude Code, registered at 06:59:46Z under the inventory issuer by dynamic registration (`/oauth2/register` 201), with consent and its first token at 07:01:58Z.
- The grant from before the fix was Disconnected at 06:58:49Z.
- No D1 row stores the issuer. Clients, consents and token rows are the same rows on both hosts. Only the signed JWTs carry `iss` and `aud`.

| Question | After B | Status |
|---|---|---|
| Are inventory-issued access tokens refused on studio `/mcp`? | **Yes.** 401 with studio `resource_metadata`. `requireMcpAuth` checks `iss` and `aud` before the app's consent check runs | Probed: U5 (T10) |
| The same token on studio `/oauth2/userinfo`? | **Refused, 401** `invalid_token`. Userinfo verifies the JWT with `issuer` = studio's `baseURL`, so an inventory `iss` fails the claim check. That error is swallowed, the opaque-token lookup finds nothing, and the endpoint answers 401 | From code, U24: `validateJwtAccessToken` and `resolveAccessTokenValidation` in `@better-auth/oauth-provider` 1.7.29 (`dist/authorize-BNRNu0Vn.mjs`, about lines 2612–2633 and 2784–2800). Not probed |
| Do refresh tokens survive? | **The rows do** (same D1). With `resource=https://studio.cimelia.pl/mcp` the refresh is refused (400 `invalid_target`, because the grant is bound to the inventory resource). With no `resource` it succeeds **while the grant's consent exists**, and mints a token with `iss` studio and `aud` = `[inventory /mcp, studio /api/auth/oauth2/userinfo]` (the list form comes from the `openid` scope). Studio `/mcp` refuses that token (401: no studio `/mcp` in `aud`). Studio userinfo answers 200 with `email`, `email_verified`, `name`, `sub`. Once the consent is gone, the refresh gets 400 `invalid_grant` "access revoked" | **Probed with the app's token hook:** U20, studio commit `701ec1b`, test "U20 (observed)" in `test/probes-domain-switch.test.ts`. Without the hook: U6, T10b |
| Why does userinfo accept that token? | Userinfo **does** check the audience. `isAudienceClaimAllowed` skips the userinfo URL itself and looks every other `aud` value up in `oauth_resource`. The `https://inventory.cimelia.pl/mcp` row, seeded during Deploy A, stays in D1 after B. That row is why a refresh with no `resource`, or with `resource` = inventory `/mcp`, still returns 200 at studio, and why the resulting tokens can read userinfo (name, email) but get 401 on `/mcp` | Code: `isAudienceClaimAllowed` and `getResource` in the same file. Behaviour: U20, T10b. Optional hardening: step 4.16b, Q6 |
| Does consent need re-approval? | **Yes, once.** The re-added connector most likely registers a new client, which has no consent, so the consent page appears. No client skips consent (check 1 = 0). The inventory-era consent is not tied to a host: studio Settings lists it and can Disconnect it | New registration: `unverified`, U22. Consent page for a new client: every flow in `test/oauth-fixtures.ts`. Disconnect on studio: T10b `revokeLikeSettings` with the studio base |
| Should the user Disconnect the inventory grant afterwards? | **Yes, required (S9), but before re-adding, not after.** Without it, the refresh token lives until 30 days after its last use and keeps reading userinfo. Disconnect first, because then Settings lists only one Claude Code entry. Settings shows only the name, the date (no time) and the scopes, and both grants would be dated 2026-12-04, so after a re-add the user could pick the wrong one. This order also removes the shared-id case (§4 step 4.16) | Disconnect ends the refresh: probed (T10b/U18 FIXED, C1, C5). Production: 06:58:49Z. Order: Q5, answered by the auditor (§8) |
| Should `check.sql` run again? | **No.** AC14 of the revoke plan was met at 07:03Z. Leftovers came only from the old Disconnect, which is now off (`delete-consent` → 404, row E6). The issuer change writes no token rows. A Disconnect through `revoke()` deletes the consent and its tokens in one batch (C5), so it leaves no leftover. And `check.sql` has no per-client counts, so it could not show that this grant is gone. If the user wants a production read anyway: checks 2–4 once, after DB16, with its own yes (read only) | — |

Not relied on: whether `claude mcp remove` deletes the tokens Claude Code stores (U23). The Disconnect ends them on the server either way.

**The old connector after B, until the Disconnect** (rev 4.1, from the auditor):
- It may still refresh through the 308. Its token endpoint is on inventory, so its refresh POST is redirected to studio's token endpoint. Whether Claude Code follows a 308 on a POST and re-sends the body is `unverified` (U8 is the same question for `/mcp`).
- If it does, the refresh succeeds while the consent exists (U20), and the new token reads userinfo for up to 3600 s.
- So the ≤ 1 h userinfo window starts at the **Disconnect** (step 4.16, step 2), not at B. Tokens minted before the Disconnect, including any the old connector minted during DB13, stay readable at userinfo until they expire. Accepted (C4, T10b).
- In row DB18, a 400 `invalid_grant` in the logs may come from a leftover old client still trying its revoked refresh token. It is not a failure of the new connector by itself.

## 4. Steps

Owner in brackets. ∥ = can run in parallel with the step it names.

**Before code**
- **4.1** [tester] **Done.** U1–U6 and U14 are probed in `studio/test/probes-domain-switch.test.ts` (28 passed). The file stays as a regression test (T7–T10, §6.2).

**Deploy A: code**
- **4.2** [implementer] Add `app/server/hosts.ts` (§3.2). Wire it into `workers/app.ts` (§3.3), `app/server/auth-options.ts`, `app/server/auth.ts` (§3.4), `app/server/mcp/handler.ts` and `app/routes/settings.tsx`. Update `wrangler.jsonc` with the Deploy A values, including `"preview_urls": false` (§3.5), and add the test overrides in `vitest.config.ts`. Run `pnpm --dir studio typecheck` (regenerates `Env`) and targeted tests. **Done** (commit `6e05601`).
- **4.2b** [implementer] The rev 3 fixes, in the same branch:
  - the `safeNext` fix in `app/server/session.ts` (§3.15). **Done** (`fab48b1`);
  - the `next` fix in `app/server/session.ts` (§3.15). **Done** (`7912297`);
  - the autosave backoff in `app/lib/designer/use-autosave.ts` and `autosave-timing.ts` (§3.16). **Done** (`f7e7114`);
  - the same-origin check in `workers/app.ts` (§3.14). **To do.**
- **4.3** [tester] ∥ 4.2. Write `test/hosts.test.ts` and `test/domain-switch.test.ts` from §6.1–6.2 against the §3.2 interface. Add T11–T14 (§6.2) and T10b (§6.2).
- **4.4** [chief] Sync point: full `pnpm --dir studio test` and `typecheck`.
- **4.5** [tester] Local smoke rows L1–L8: **done**, all passed (Run 1, `studio/e2e/domain-switch.smoke.md`). L6–L8 probed U9, U10 and U15. Still to run after 4.2b: **L9** and **L10** (§6.3), written as Run 2 in the same file.
- **4.6** [security-auditor] Review §7.2 against the diff.
- **4.7** [verifier] Gate against §5 (local criteria) and the smoke log.

**Deploy A: release**
- **4.8** [deployer, preflight, read-only] Check:
  - no `studio` DNS record exists;
  - the token or login has Workers Routes: Write on `cimelia.pl`;
  - the built `build/server/wrangler.json` lists exactly the two routes and the Deploy A vars, and has `"preview_urls": false`;
  - CI is green.
- **4.9** [deployer] Update `docs/deploy/auto-deploy.md` §7 to match §3.5/§3.6 (A sets `AUTH_EXTRA_ORIGINS`; B is config-only).
- **4.10** [deployer, execute, **user's yes**] `pnpm --dir studio run deploy`. Note the version id (it is B's rollback target). Run after-deploy rows DA1–DA14. Watch logs for 2 minutes.

**Between A and B (rev 4: A on 2026-12-03, the revoke fix on 2026-12-04, then B; §8 Q1)**
- **4.11** [user, deployer] B no longer runs the same day as A. The revoke fix had to ship in between (revoke plan Q1). Done so far: rows DA1–DA14 passed; the revoke fix is live as `95636287`; its cleanup finished (AC14 there) before 4.16, as that plan requires. Before B:
  - The user stays signed in on studio (done at DA10) and closes all inventory tabs, especially open design editors. After B, an editor left open on inventory cannot save, and its changes are lost (L6). With the §3.16 fix it retries only every 30 s.
  - The user's Claude Code stays on `https://inventory.cimelia.pl/mcp` (re-registered about 07:00Z as a new client) until step 4.16.
  - The user does **not** add a connector on studio before B. Studio's metadata still names the inventory resource, so it would most likely fail (U21), and it would leave one more grant to Disconnect.
  - The deployer reads Workers Logs (or `wrangler tail`) for real inventory traffic right before the deploy in 4.15.

**Deploy B: code**
- **4.12** [implementer] **Done** at `bccc77d` (local only, cut from `66c4acf`). It sets the `wrangler.jsonc` Deploy B values (§3.6) and makes the text changes in `app/server/import/index.ts`, `test/import-guard.test.ts`, `README.md` and `studio/CLAUDE.md`. Those 5 files are the whole commit.
- **4.12b** [implementer] (new in rev 4) Bring `feat/studio-domain-switch-b` onto current `main` by **rebase**:
  - `git -C studio fetch origin`, then `git -C studio rebase origin/main feat/studio-domain-switch-b`.
  - Rebase onto `origin/main` (`d2e339f`). The local `main` ref is stale (`fc27fe9`, 29 commits behind).
  - Why rebase and not merge:
    - The branch is local only and has one commit, so a rebase rewrites nothing anyone else has.
    - The result is one commit on top of the deployed tree. The B diff the verifier reads is then exactly the 5 files (`git diff d2e339f..feat/studio-domain-switch-b`).
    - `main` keeps its shape: PRs #3 and #4 each landed as one merge commit, and B's PR will too. A merge here would add a second merge commit inside the PR for nothing.
  - Expected conflicts: **none**. Checked read-only on 2026-12-04:
    - `git merge-tree --write-tree origin/main feat/studio-domain-switch-b` exits 0 (tree `c057b70`).
    - The two sides change no file in common. Since `66c4acf`, `main` changed 23 files: among them `app/server/auth.ts`, `app/server/auth-options.ts`, `app/server/mcp/handler.ts`, `app/routes/settings.tsx`, `test/probes-domain-switch.test.ts` and `test/domain-switch.test.ts`. B changes none of these. `workers/app.ts` changed on neither side.
    - If the rebase reports a conflict anyway, stop and report: `origin/main` has moved since this check.
  - Files that read B's values without a textual conflict, to run as targeted tests:
    - `test/wrangler-config.test.ts` reads the shipped `wrangler.jsonc`. The B values pass its three checks by reading: https main origin, studio is a custom-domain route, `preview_urls` false.
    - `test/import-guard.test.ts` (the User-Agent, changed in B).
    - `test/hosts.test.ts` (the Deploy B values as constants).
    - The revoke tests are not affected: they use the vitest overrides (`BETTER_AUTH_URL=http://localhost:5173`) and `*.example.test` hosts, never `wrangler.jsonc`.
  - Done when: `git -C studio merge-base --is-ancestor d2e339f feat/studio-domain-switch-b` is true; `git -C studio diff --stat d2e339f..feat/studio-domain-switch-b` lists exactly the 5 files; `pnpm --dir studio typecheck` and the three targeted test files pass.
  - No push here. The push is yes B1.
  - **Done** (rev 4.1): `d2e339f` is an ancestor of the branch (B commit `0b08973`, then the U20 test `701ec1b`).
- **4.12c** [implementer] (new in rev 4.1) In `studio/README.md`, add one line to the reconnect section, before the `claude mcp remove` / `add` commands: "first Disconnect the old entry in Settings → Connected apps." One new commit on `feat/studio-domain-switch-b`. No other file changes. Done when `pnpm --dir studio typecheck` passes and the AC28 file list is unchanged (README is already in it).
- **4.12d** [implementer] (new in rev 4.2) In `studio/wrangler.jsonc`, the hosts comment "Rollback from B is A." becomes "Rollback from B: `wrangler rollback 95636287` (A + revoke fix), never 86065bd5." (§3.11). Comment only, no value changes. One new commit on `feat/studio-domain-switch-b`. Done when `pnpm --dir studio typecheck` and `test/wrangler-config.test.ts` pass and the AC28 file list is unchanged (`wrangler.jsonc` is already in it).
- **4.13** [tester] ∥ 4.12b.
  - `test/import-guard.test.ts` is already done in `bccc77d`.
  - (rev 4.2) No DB rows go into `studio/e2e/domain-switch.smoke.md`: that file holds only the local rows L1–L10. Rows DB1–DB18 (§6.3) are recorded in the B deploy log, `docs/deploy/<date>-studio-deploy-b.md`, the way DA1–DA14 were recorded in `docs/deploy/2026-12-03-studio-deploy-a.md`. The deployer writes them there in step 4.15, each with a Result and an Evidence slot. User, chief and B4 rows (DB11, DB13, DB14, DB16, DB18) are filled in the same log when they run.
  - (rev 4.2) Config cross-check in `test/wrangler-config.test.ts`: it reads the shipped `wrangler.jsonc` and checks `REDIRECT_HOSTS` against `routes` and `workers_dev`, and that `AUTH_EXTRA_ORIGINS` is empty. One new commit on `feat/studio-domain-switch-b`; the file joins the AC28 list.
  - Probe U20: add one test to the T10 block of `test/probes-domain-switch.test.ts`. Build the studio auth with the app's token hook (`grantHooks`, as the `makeAuth` in `test/oauth-fixtures.ts` does by default). Record a no-`resource` refresh of an inventory-era grant and the userinfo status. Do not change the existing T10/T10b tests. **Done** (rev 4.1): studio commit `701ec1b`, test "U20 (observed)" at the end of the T10 block; passes in workerd (re-run 2026-12-04).
- **4.14** [chief → verifier] Full suite on the rebased branch at the sync point. The pass count must be at least the 1538 seen at `d2e339f`, plus the U20 test and the 4.13 config cross-check. Then the verifier on `git -C studio diff d2e339f...feat/studio-domain-switch-b` against AC14–AC17 and AC26–AC28. The security-auditor re-checks only if that diff touches anything beyond §3.6.

**Deploy B: release**
- **4.15** [deployer, preflight then execute, **yes B3**]
  - Preflight, read-only:
    - `wrangler deployments status` shows `95636287` at 100%. Anything else: stop, someone deployed.
    - The commit to deploy is the merge commit of B's PR on `origin/main`, and `git merge-base --is-ancestor d2e339f <that commit>` is true, so the revoke fix is in the tree (AC27).
    - CI is green on that commit.
    - The clean build (from `git archive <commit>`, `pnpm install --frozen-lockfile`, as for the revoke fix) shows the B vars, both custom-domain routes, `workers_dev: true` and `"preview_urls": false` in `build/server/wrangler.json`.
  - Deploy. Note the version id.
  - Run rows DB1–DB12, DB15 and DB17. Watch logs for 2 minutes.
  - Auto-rollback to `95636287` only if a trigger fires: DB1–DB4 fail, any 5xx or exception, any 411. Never to `86065bd5` (§3.11).
- **4.16** [user, with the chief] In this order (rev 4):
  1. Run row DB13: record what the old connector does, before anything changes. Expected: it fails. The chief's own cimelia MCP tools use this connector, so they stop working too until step 3.
  2. **Required (S9):** run this only after DB1–DB4 pass and the 2-minute log watch in 4.15 is clean, so a rollback of B is unlikely by then (Q5). On studio, Settings → Connected apps, Disconnect the inventory-era Claude Code grant (granted 2026-12-04). It must be the only Claude Code entry at this point. If Settings lists other apps, they are all grants made before B, and their access tokens no longer work on studio `/mcp`. Disconnect each one; Claude Code is the only MCP client (Q4). Row DB16, part 1.
  3. `claude mcp remove cimelia`, then `claude mcp add --transport http cimelia https://studio.cimelia.pl/mcp`, then `/mcp` in Claude Code to sign in and approve once (§3.17). Run row DB14.
  4. Row DB16, part 2: Settings lists exactly one Claude Code entry, and the new connector runs a read-only tool.
  - **The two cases from the revoke plan (AC13 and §7.3 there):**
    - **Different client ids** (expected; Claude Code used dynamic registration at 06:59:46Z, U22): steps 1–4 as written. Nothing more.
    - **Same client id** (a CIMD id shared across installs): steps 1–4 still work as written. The Disconnect in step 2 came first, so the new connector's consent is newer than every old token. The old tokens stay refused (the consent check compares the consent's `created_at` with the token's age), and the new one works. Unlike the revoke plan's order, there is no second Disconnect and no second connect. The user needs no note, and no D1 read is needed to tell the cases apart.
  - That the Disconnect ends the old refresh token is shown by T10b/U18 FIXED and C1 (probed), not by DB16. A user cannot easily replay an old refresh token.
  - `check.sql` does not run again (§3.17).
  - Row DB18 runs about 1 hour after DB14 (yes B4).
- **4.16b** [deployer, **yes B7**, optional, default **not done**] (new in rev 4.1, Q6) Hardening, a production D1 write. Only if the user answers Q6 with "do it", and only after DB16 part 2 passes:
  - Set `disabled = 1` on the `oauth_resource` row whose `identifier` is `https://inventory.cimelia.pl/mcp`. One `UPDATE` with that exact `WHERE`, through `wrangler d1 execute cimelia-inventory --remote`. No other row, no `DELETE`.
  - Effect: a refresh or a new grant for that audience fails with `invalid_target`, so no new token can name inventory `/mcp` (U26). Tokens already issued still read userinfo until they expire, because `getResource` returns a disabled row and the userinfo audience check does not read `disabled`.
  - Not chosen: deleting the row. That would also make already-issued tokens inactive at userinfo, but it cascades to `oauth_client_resource` rows and cannot be undone by flipping a flag.
  - Before it runs: U26 is probed by the tester (a disabled resource row, then a no-`resource` refresh of a grant bound to it → 400 `invalid_target`).
  - Check after: one read of the row shows `disabled = 1`; the new connector still runs a read-only tool (its grant is bound to studio `/mcp`).
  - Rollback: set `disabled = 0` on the same row (its own yes).
  - If the user says "leave it": mark this step `not done` in the deploy log. Nothing else changes; the Disconnect in 4.16 already ends the only old grant.

**Yeses for Deploy B, in order** (new in rev 4). The chief asks for each one in chat, right before it runs. A yes covers only what it names. Read-only preflight checks and the 2-minute log read belong to the yes of their step. Local git work (4.12b) needs none.
- **B1** Push the rebased `feat/studio-domain-switch-b` to `origin` and open a PR into `main`. Asked after 4.14 passes.
- **B2** The user merges the PR on GitHub with a merge commit, as for PRs #3 and #4, once CI is green. This is the user's own action. Their reply names the merge, and it is the cue for B3.
- **B3** Deploy `main` at that merge commit (step 4.15): fetch, clean build, `pnpm run deploy`, rows DB1–DB12, DB15 and DB17, the log read, and the auto-rollback to `95636287` only on the listed triggers. Not covered: any D1 command, migrations, secrets, or other Cloudflare changes.
- (Step 4.16 is the user's own work: DB13, the Disconnect, `claude mcp remove` and `add`, the approval. No agent action, so no yes.)
- **B4** A read-only Workers Logs read about 1 hour after DB14, for row DB18.
- **Only if needed:**
  - **B5** A rollback for any reason outside the B3 triggers: `wrangler rollback 95636287-…`, with its own yes.
  - **B6** The optional `check.sql` read (§3.17): checks 2–4, one statement at a time, with the revoke plan's command form (§3.10 there).
  - **B7** (rev 4.1) Step 4.16b: the one `UPDATE` that sets `disabled = 1` on the inventory `/mcp` `oauth_resource` row, plus one read of that row. Asked only if the user answered Q6 with "do it". Default: not asked, step not done.
- After B, the improver's team-file changes (4.17) follow the improver's own approval rule. They are not production actions.

**After**
- **4.17** [improver, propose → user approves] Update the team files that name the live host:
  - root `CLAUDE.md` (studio row);
  - `.claude/agents/deployer.md` (smoke on studio, and a check that inventory returns a 308);
  - `dns-cimelia-pl.md` (studio record created by the custom domain);
  - `.claude/settings.json` allowlist, if it names the inventory host.
- **4.18** [retro] Write `docs/retro/<date>-studio-domain-switch.md`.

Step count: **22** (4.1–4.18, plus 4.2b, 4.12b, 4.12c and the optional 4.16b).

## 5. Acceptance criteria

Local (verifier, after 4.5):
- **AC1** `parseHostConfig` accepts the Deploy A and Deploy B values from §3.5/§3.6 and returns the expected origins and hosts.
- **AC2** `parseHostConfig` throws on each bad value listed in §6.1 T1.
- **AC3** A request to a host in `redirectHosts` gets a 308. `Location` = canonical origin + the same path + the same query, for GET, HEAD, POST, PUT, DELETE and OPTIONS.
- **AC4** No request can make the `Location` leave the canonical origin (the §6.1 T3 near misses).
- **AC5** A request to any other host (canonical, localhost, a near-miss host) is not redirected and behaves as before. A listed host with one trailing dot (`inventory.cimelia.pl.`) is redirected; with two dots it is not.
- **AC6** Through `workers/app.ts`, the redirect wins over the OPTIONS 204, the 411 or 413 body check, `/mcp` and `/api/auth`. The redirected request's body is never read.
- **AC7** Sign-in, sign-up and sign-out through `callAuth` work when the request host is an extra trusted origin and `baseURL` is another host. The cookies have no `Domain` attribute.
- **AC8** A sign-in POST whose `Origin` (or, without an Origin, whose `Referer`) is `https://cimelia.pl`, `https://www.cimelia.pl`, `https://evil.cimelia.pl` or `https://studio.cimelia.pl.evil.test` is refused (403), with or without a valid password. A POST with neither header and no cookie is not origin-checked (S2b); that is library behaviour, not a goal of this plan.
- **AC9** Settings shows `<canonical>/mcp`, whichever host serves the page.
- **AC10** `pnpm --dir studio typecheck` and `pnpm --dir studio test` pass. No UI strings added.

Local, new in rev 3 (verifier, after 4.5 Run 2):
- **AC18** `safeNext` returns the fallback for every T12 near miss: `/\evil.example`, `/<tab>/evil.example`, `/\\evil.example`, `/..//evil.example`, `//evil.example`, `https://evil.example`, and the same with a newline or carriage return in place of the tab. A same-origin path with a query comes back unchanged.
- **AC19** A mutating request (POST, PUT, PATCH, DELETE) to an app route whose `Origin` is present and not exactly the request's own origin gets 403, and its body is not read. That includes `Origin: null`, `https://www.cimelia.pl`, `https://cimelia.pl`, the other host of the pair, and the own origin with another scheme or port.
- **AC20** The check lets these through unchanged: the same origin; no `Origin` header; GET, HEAD and OPTIONS; `/mcp` with any `Origin`; `/api/auth/*` (where Better Auth decides, AC8). A redirected host still gets its 308 first (AC6).
- **AC21** A signed-out request for `/designs.data?_routes=routes/designs` redirects to `/login?next=%2Fdesigns`. Other query parameters stay. `/_root.data` gives `/login` with no `next`. A document request keeps its path and query.
- **AC22** After a failed save, autosave sends at most one save per backoff step (5 s, 15 s, 30 s, then every 30 s), even while the user keeps editing and even after the 10 s max wait. Unit test T14 and smoke row L9.
- **AC23** On the dev server, the app's own writes still work after the origin check: sign-in, sign-out, a form action and autosave (smoke row L10).

After deploy A (`after deploy`, deployer):
- **AC11** `https://studio.cimelia.pl/` answers with a valid certificate. The app works there, and a user can sign in there.
- **AC12** inventory behaves exactly as before. Existing MCP clients on inventory still work.
- **AC13** Both hosts' metadata names the inventory issuer and resource.
- **AC24** The built `build/server/wrangler.json` has `"preview_urls": false` (preflight 4.8 and 4.15). After deploy, the dashboard or `wrangler` shows no preview URL for the new version (row DA13).
- **AC25** On both hosts, the app's own writes work in a browser, and a curl POST to an app route with `Origin: https://www.cimelia.pl` gets 403 (row DA14).

After deploy B (`after deploy`, deployer and user):
- **AC14** studio metadata: `issuer` = `https://studio.cimelia.pl/api/auth`; `resource` = `https://studio.cimelia.pl/mcp`; `/mcp` with no token → 401 with studio `resource_metadata`.
- **AC15** Every inventory request → 308 to studio with the same path and query. That includes `POST /mcp` with no body and with a body: 308, never 411 or 401. The same holds for the `workers.dev` host.
- **AC16** After re-adding, Claude Code connects to `https://studio.cimelia.pl/mcp`, signs in and runs a read-only tool.
- **AC17** No bodiless POST or DELETE on studio gets a 411. No uncaught exceptions in the 2-minute log watch.
- **AC26** (rev 4) The inventory-era Claude Code grant is Disconnected in studio Settings **before** the re-add. Afterwards Settings lists exactly one Claude Code entry, and its connector runs a read-only tool (row DB16). Locally, T10b/U18 FIXED shows that a Disconnected grant's refresh token gets 400 `invalid_grant` on studio.
- **AC27** (rev 4) The deployed B tree contains the revoke fix: `d2e339f` is an ancestor of the deployed commit (preflight 4.15), and on studio `POST /api/auth/oauth2/delete-consent` → 404 (row DB17). B's rollback target is `95636287`.

Local, new in rev 4 (verifier, step 4.14):
- **AC28** After 4.12b–4.12d and 4.13, `git -C studio diff --stat d2e339f..feat/studio-domain-switch-b` lists exactly 7 files: `wrangler.jsonc`, `app/server/import/index.ts`, `test/import-guard.test.ts`, `README.md`, `CLAUDE.md`, `test/probes-domain-switch.test.ts` (the U20 test, rev 4.1) and `test/wrangler-config.test.ts` (the config cross-check, rev 4.2). `d2e339f` is an ancestor of the branch. The README's reconnect section says to Disconnect the old entry first (4.12c). The `wrangler.jsonc` hosts comment names `wrangler rollback 95636287` and never 86065bd5 as B's rollback (4.12d). Typecheck and the full suite pass, with at least 1538 passed.

## 6. Tests

### 6.1 Unit, workerd: `test/hosts.test.ts`

- **T1 `parseHostConfig`.**
  - Accepts: the Deploy A values; the Deploy B values (two redirect hosts, including the `workers.dev` host); `http://localhost:5173` as canonical; empty and whitespace lists; duplicates (they are dropped); an extra origin equal to the canonical one (it is dropped).
  - Throws on:
    - a canonical value with a path, query or hash;
    - `http://` on a non-loopback canonical host;
    - an extra origin with `http:`, a path, a trailing slash, a `*`, credentials, or that is not a URL;
    - a redirect host with a scheme, a port, a path, a `*` or an `@`;
    - a redirect host equal to the canonical host (also in a different letter case).
- **T2 `hostRedirect`, positive cases.**
  - GET `/`, GET `/items/abc?x=1&y=%20z`, GET `/designs/1.data`, GET `/images/k`, POST `/mcp` with a body, a bodiless DELETE `/mcp`, OPTIONS `/mcp`, HEAD.
  - Each gets 308, the exact `Location` and `Cache-Control: max-age=86400`.
  - The request body is not read: use a metered body stream, as `test/design-routes.test.ts` does.
  - An upper-case host in the request URL matches.
  - **Trailing dot:** `https://inventory.cimelia.pl./x?q=1` → 308 to `<canonical>/x?q=1`.
- **T3 Near misses (open redirect).**
  - Paths `//evil.example/x`, `/\evil.example`, `/%2F%2Fevil.example`, `/@evil.example`, `/..//evil.example`: `new URL(Location)` must have host = the canonical host.
  - Hosts not redirected: `inventory.cimelia.pl.evil.test`, `xinventory.cimelia.pl`, `inventory.cimelia.pl..` (two dots), the canonical host, the canonical host with one trailing dot, `localhost`.
  - The canonical host is never redirected, even when a hand-built config lists it.

### 6.2 Integration, workerd

`test/domain-switch.test.ts` drives the real `workers/app.ts`, using the test overrides `REDIRECT_HOSTS=legacy.example.test` and `AUTH_EXTRA_ORIGINS=https://extra.example.test`:
- **T4** `POST https://legacy.example.test/logout` with no Content-Length and a body → 308, not 411. `OPTIONS https://legacy.example.test/mcp` → 308 with CORS headers, not 204. `POST …/mcp` → 308, not 401.
- **T5** `GET http://localhost:5173/login` → 200, not redirected (regression).
- **T6** Settings loader (as in the existing route tests): `mcpUrl` = `http://localhost:5173/mcp` even when the request URL is `https://extra.example.test/settings`.
- **T11 Same-origin check (§3.14), new in rev 3, in `test/domain-switch.test.ts`.** Drive the real `workers/app.ts`. Use a metered body stream, so the test can check that a refused body is never read.
  - **403, body not read:** a POST to an app route (for example `/locations`) with `Origin` set to each of: `null`, `https://www.cimelia.pl`, `https://cimelia.pl`, `https://extra.example.test` (a trusted auth origin is still a different origin), `https://localhost:5173` (other scheme), `http://localhost:5174` (other port). Also PUT, PATCH and DELETE with one bad `Origin`.
  - **Not refused by the check:**
    - a POST with `Origin` equal to the request's own origin;
    - a POST with no `Origin`;
    - a GET with a foreign `Origin`;
    - an OPTIONS on `/mcp`;
    - a POST to `/mcp` with a foreign `Origin` (expect 401, not 403);
    - a POST to `/api/auth/sign-in/email` with a foreign `Origin` (Better Auth's own 403 is fine; the test checks that the Worker did not answer first, for example by the response body).
  - **Order:** a POST to `legacy.example.test` with a foreign `Origin` → 308, not 403.
- **T12 `safeNext` (§3.15, S1), in `test/session.test.ts`.** Each AC18 near miss → `/`. Add `/\n/evil.example` and `/\r/evil.example` to the existing table. A same-origin path with a query comes back unchanged. Empty, null and undefined give the fallback. These cases also probe U17 in workerd.
- **T13 `next` (§3.15), in `test/session.test.ts`.** As in the branch: a document request keeps path and query; `/designs.data?_routes=…` → `next=/designs`; other query parameters stay; `/_root.data` → `/login` with no `next`. Add `/items/_.data` → `next=/items/`.
- **T14 Autosave backoff (§3.16), in `test/designer-autosave-timing.test.ts`.** The pure functions `debounceDelay` and `retryDelay`:
  - after a failed save with a retry pending, no debounced save is scheduled, even after the 10 s max wait;
  - once the retry has fired, a dirty editor past the max wait saves at once;
  - the retry delays are 5 s, 15 s, 30 s, then every 30 s.
  - The hook itself does not run in workerd (it needs React and the DOM). The hook's wiring is checked in a browser by smoke row L9.

`studio/test/probes-domain-switch.test.ts` (step 4.1, **done**, 28 passed; kept as regression tests, do not weaken):
- **T7 (U1, U3)** `buildAuthOptions` with `baseURL: https://inventory.example.test` and `trustedOrigins: ["https://studio.example.test"]`. Sign up, sign in and sign out through a Request whose URL and `Origin` are on studio → 200. Every Set-Cookie has `__Secure-`, Secure, HttpOnly and no `Domain=`.
- **T8 (U2)** Same auth. A sign-in POST with an untrusted `Origin` → 403, also with a wrong password (the origin check runs first). The same holds for sign-up, and with a Cookie header.
  - Boundary: with no `Origin`, the `Referer` is checked.
  - Boundary: with no `Origin`, `Referer`, cookie or `Sec-Fetch-*` headers, sign-in is not origin-checked (200). See S2b.
- **T9 (U4)** Same auth, through `auth.handler`. Both kinds of metadata fetched on studio name the inventory issuer and resource. A `Host` or `X-Forwarded-Host` header naming studio changes nothing.
- **T10 (U5, U6)** A real access token is issued under inventory (register, PKCE, consent, token).
  - Studio `/mcp` answers 401 with studio `resource_metadata`.
  - The old refresh token, used on studio, mints a token (`iss` studio, `aud` naming inventory `/mcp`, not studio `/mcp`; with the hook and `openid`, `[inventory /mcp, studio userinfo]`, U20) that studio `/mcp` rejects (§3.9).
- **T10b (U18, S9), new in rev 3, in the same file.** Continue from T10's setup, with the old refresh token used on studio:
  1. Refresh with no `resource` → 200 (as in T10). Call studio `/api/auth/oauth2/userinfo` with the new access token. Record the status. The auditor expects 200 when the `openid` scope was granted. The test asserts what it finds and names it.
  2. Revoke the old client the way Settings does. *Rev 4:* this is now the real Settings action (`connectedAppService.revoke()`), because the revoke fix turned off `/oauth2/delete-consent` (404).
  3. Refresh again with the same refresh token → must **fail** (not 200). *Rev 4:* it now gets 400 `invalid_grant` ("T10b/U18 FIXED"). The tests were flipped, not deleted.
  4. Record what `userinfo` returns for the access token minted before the revoke. That token stays valid until it expires, which is acceptable (short life). Note its life in the test name.
- **U14 cases**: workerd keeps percent-encoding in `pathname` and `search`, and turns `/\evil.example` and `/..//evil.example` into `//evil.example`. Host: upper case is lower-cased, a trailing dot is kept, suffix hosts stay distinct.

### 6.3 Smoke checklist: `studio/e2e/domain-switch.smoke.md`

The file exists and is also the run log. Each row has a Result slot (pass / fail / not run + why) and an Evidence slot. This plan names the rows; the file holds the results.

**Local rows** (tester, step 4.5, own port and own browser context; no production). **L1–L8: all passed in Run 1** (2026-12-03, branch tip `6e05601`). Findings F1–F3 from that run are now §3.16, §3.15 and the §3.3 correction.
- **L1** Sign up, sign out and sign in on the dev server.
- **L2** Settings shows `<dev origin>/mcp`, and the copy command matches.
- **L3** `/.well-known/oauth-authorization-server/api/auth` → 200, issuer = dev origin + `/api/auth`.
- **L4** Bodiless `POST /logout` → 302, bodiless `DELETE /mcp` → 401 (no 411).
- **L5** A design edit autosaves (regression for the entry change).
- **L6–L8** need the dev server running with a redirect host that a browser can open (for example `REDIRECT_HOSTS=127.0.0.1` while the canonical host is `localhost`).
  - The tester picks the method. It must never read or edit `.dev.vars`, and never edit the committed `wrangler.jsonc`.
  - If there is no safe way, mark the rows `not run` and say why. They then fall to DB11 and DB7 after deploy.
- **L6 (U9)** Open an editor page on the redirect host, change the redirect config so that host now redirects, then:
  - click an in-app link: record what the tab shows (expected: an error);
  - make an edit that autosaves: record whether the save fails and what the editor shows;
  - reload: you should land on the canonical host's `/login?next=…`.
- **L7 (U10)** A browser `fetch` from another origin to `<redirect host>/.well-known/oauth-protected-resource/mcp`: record whether it follows the 308 with the CORS headers in place.
- **L8 (U15)** Open a redirected URL, then remove the host from the redirect config: record whether the browser still redirects (from its cache), and for how long.

New in rev 3, as **Run 2** in the same file, after step 4.2b is complete (the origin check included):
- **L9 (AC22)** Repeat the autosave part of L6, with the same setup. Count save POSTs for at least 70 s. Pass if they come at about 5 s, 20 s, 50 s and 80 s after the first failure (5, 15, 30, 30 s apart, give or take one debounce of 1.5 s). Keep editing during the run. Fail if any two saves are less than 5 s apart after the first failure. Record the times.
- **L10 (AC23)** On the dev server with the origin check in place, the app's own writes still work in a browser:
  - sign out and sign in;
  - one form action (for example create a location);
  - a design autosave;
  - Settings revoke on a test consent, if one exists. Otherwise mark this part `not run`.
  - Record any 403 in the network log. There should be none.

**After deploy A** (deployer, step 4.10; `SITE` = each host where marked):

| Row | Check |
|---|---|
| DA1 | `dig studio.cimelia.pl` resolves; `curl -sI https://studio.cimelia.pl/` → 302 to `/login`, valid certificate |
| DA2 | studio `/login` → 200, title "Sign in · Cimelia Studio" |
| DA3 | inventory `/` → 302, `/login` → 200 (unchanged) |
| DA4 | Both hosts: `/.well-known/oauth-authorization-server/api/auth` → `issuer` = `https://inventory.cimelia.pl/api/auth` |
| DA5 | Both hosts: `/.well-known/oauth-protected-resource/mcp` → `resource` = `https://inventory.cimelia.pl/mcp` |
| DA6 | Both hosts: POST `/mcp` with no token → 401 with inventory `resource_metadata` |
| DA7 | Both hosts: bodiless POST `/logout` → 302, bodiless DELETE `/mcp` → 401, over HTTP/1.1 and HTTP/2 (HTTP/3 if the curl has it) |
| DA8 | Both hosts: an unknown URL → 404 |
| DA9 | Both hosts: a sign-in POST to `/api/auth/sign-in/email` with `Origin: https://www.cimelia.pl` and made-up test values → 403 (no real credentials) |
| DA10 | [user] Sign in on studio in a browser. Settings shows `https://inventory.cimelia.pl/mcp`. DevTools: the session cookie's domain is `studio.cimelia.pl` (host-only) |
| DA11 | [chief] An existing MCP connector on inventory runs a read-only tool (for example `list_locations`) |
| DA12 | `wrangler tail` for 2 minutes: no exceptions; requests are seen on both hosts |
| DA13 | The main proof is that `build/server/wrangler.json` had `"preview_urls": false` (preflight). Extra, read-only: the new version's details in the dashboard show no preview URL. Which wrangler command shows it is `unverified`, so the deployer picks one and names it (AC24) |
| DA14 | Both hosts: `curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Origin: https://www.cimelia.pl' https://<host>/locations` → 403, with no cookie. [user] In a browser on studio: one form action (for example create a location) and a design autosave work, with no 403 in DevTools (AC25) |

**After deploy B** (deployer, step 4.15; the user and chief for 4.16). Rev 4.2: these rows are recorded in the B deploy log, `docs/deploy/<date>-studio-deploy-b.md`, not in this smoke file, as the DA rows were in `docs/deploy/2026-12-03-studio-deploy-a.md` (step 4.13):

| Row | Check |
|---|---|
| DB1 | studio `/` → 302 to `/login`; `/login` → 200 |
| DB2 | studio issuer = `https://studio.cimelia.pl/api/auth` |
| DB3 | studio protected-resource metadata: `resource` = `https://studio.cimelia.pl/mcp`, `authorization_servers` = `[issuer]` |
| DB4 | studio POST `/mcp` with no token → 401 with studio `resource_metadata` |
| DB5 | inventory `GET /` → 308, `Location: https://studio.cimelia.pl/` |
| DB6 | inventory `GET /items/x?a=1&b=2` → 308, `Location` keeps the path and query exactly |
| DB7 | inventory POST `/mcp` with a JSON body, and with no body → 308 (not 411 or 401); also HEAD, OPTIONS and DELETE → 308 |
| DB8 | inventory `/.well-known/oauth-authorization-server/api/auth` → 308 to the same path on studio |
| DB9 | inventory `//evil.example/x` → `Location` host is studio |
| DB10 | studio: bodiless POST `/logout` → 302, bodiless DELETE `/mcp` → 401, on HTTP/1.1 and HTTP/2 |
| DB11 | [user] An old inventory bookmark opens studio login with `?next=` and returns to that page after sign-in. Settings shows `https://studio.cimelia.pl/mcp` |
| DB12 | `wrangler tail` for 2 minutes: no exceptions; inventory requests are only 308s |
| DB13 | [user] Before re-adding: record what the old Claude Code connector does (expected: fails). This is the production answer to U7 and U8 (Claude Code only) |
| DB14 | [user] After re-adding Claude Code (§3.9): sign-in, consent and a read-only tool call work |
| DB15 | `https://cimelia-inventory.design4pro.workers.dev/items/x?a=1` → 308, `Location: https://studio.cimelia.pl/items/x?a=1`; POST `/mcp` there → 308 |
| DB16 | [user] **Required** (rev 4 order, step 4.16). Part 1, after DB13 and **before** re-adding: on studio, Disconnect the inventory-era Claude Code grant in Settings → Connected apps. It is no longer listed, and no other pre-B grant is listed. Part 2, after DB14: Settings lists exactly one Claude Code entry (the new one), and the new connector runs a read-only tool. (That the old refresh token stops working is shown by T10b/U18 FIXED and C1, not here) |
| DB17 | (rev 4, the revoke fix is in the B tree) studio: `POST /api/auth/oauth2/delete-consent` → 404; `GET /api/auth/oauth2/get-consents` with no session → 401; `POST /api/auth/oauth2/token` with a made-up refresh token and client → 400 `invalid_client` with `Cache-Control: no-store`. Same checks as rows E6–E8 of `docs/deploy/2026-12-04-oauth-revoke.md`, now on studio |
| DB18 | (rev 4) [deployer, read-only logs, yes B4, about 1 h after DB14] The new connector's first refresh: `POST https://studio.cimelia.pl/api/auth/oauth2/token` → 200, then `/mcp` → 200. No 400 `invalid_target` or `invalid_grant` from it, and no 5xx. This also closes follow-up 1 of `docs/deploy/2026-12-04-oauth-revoke.md`, on the new host. (rev 4.1) A 400 `invalid_grant` in the logs may come from a leftover old client retrying its revoked refresh token, possibly through the inventory 308 (§3.17). Record it, but it fails this row only if the new connector's `/mcp` calls fail too |

## 7. Risks and assumptions

### 7.1 Runtime claims

U1–U6 and U14 are **probed** in `studio/test/probes-domain-switch.test.ts` (28 passed). U9, U10 and U15 are **probed** by smoke Run 1 (`studio/e2e/domain-switch.smoke.md`, rows L6–L8). The rest are `unverified`. Each has an owner and a row or test where it gets checked. U18 is **fixed and probed** (rev 4). Of the new claims U20–U25, only U20 gets a probe before B (step 4.13). None of them is a gate: the design does not rely on any of them. *Rev 4.1:* U20 is **probed** (`701ec1b`); U24 is answered **from code**; U26 is new and gates only the optional step 4.16b.

| ID | Claim | Status | Owner and where |
|---|---|---|---|
| U1 | With a fixed `baseURL` (host X) and `trustedOrigins: [Y]`, Better Auth email sign-in, sign-up and sign-out work for requests whose URL and `Origin` are on Y | **Probed, passes** (T7) | — |
| U2 | An untrusted `Origin` (apex, www, other subdomains, suffix tricks) gets 403 before the password is checked | **Probed, passes, with a boundary** (T8). Without `Origin`, the `Referer` is checked. With no `Origin`, `Referer`, cookie or `Sec-Fetch-*` headers at all, there is no origin check (better-auth `validateFormCsrf`). See S2b | — |
| U3 | Cookies set on host Y while `baseURL` is host X have `__Secure-`, Secure, HttpOnly, `SameSite=Lax` and no `Domain` | **Probed, passes** (T7). R13 covers X = Y | — |
| U4 | Metadata takes `issuer` and `resource` from the configured `baseURL`, not the request host | **Probed, passes** (T9). `Host` and `X-Forwarded-Host` are ignored | Rows DA4/DA5 confirm in production |
| U5 | After the switch, studio `/mcp` rejects a token issued under inventory, with a 401 pointing at studio metadata | **Probed, passes** (T10) | — |
| U6 | An old refresh token cannot produce an access token that studio `/mcp` accepts | **Probed, passes, with a nuance** (T10). A refresh with no `resource` returns 200 and a token with `iss` studio whose `aud` names inventory `/mcp` (with `openid`, the list `[inventory /mcp, studio userinfo]`, U20). `/mcp` rejects it, but the old refresh token keeps minting tokens (§3.9, S9) | — |
| U7 | Registered clients' redirect URIs never name our host (Claude Code: loopback port) | `unverified`. Not relied on: re-adding registers a new client | User, row DB13 |
| U8 | Claude Code given a 308 on POST `/mcp`: whether it follows it, drops `Authorization` on a cross-origin redirect, and refuses metadata whose `resource` differs from its configured URL | `unverified`. Not relied on: the plan expects the old connector to fail | User, row DB13 |
| U9 | An open tab's `fetch` (single-fetch `.data`, autosave) follows a 308 to another origin and fails the CORS check, so the tab shows an error | **Probed, confirmed** (row L6, both viewports). An in-app link shows the app's error screen. Autosave fails without a dialog, and the change is lost. A reload lands on the canonical `/login?next=…`. The run also found the retry storm (§3.16) and the `next` bug (§3.15). Mitigation: §3.8 and step 4.11 | — |
| U10 | A browser-based MCP client following a cross-origin 308 needs CORS headers on the redirect | **Probed, confirmed, with a limit** (row L7). With the headers, a GET and a simple POST follow the 308. Without them, the fetch fails. **Limit:** a preflighted `POST /mcp` (JSON plus `Authorization`, as real MCP clients send) fails anyway: browsers never follow a redirect on a preflight. See §3.3 | — |
| U11 | `wrangler deploy` with a second `custom_domain` route creates its DNS record and certificate, and keeps the first domain | Record and certificate: **docs** (§3.1). Keeping the first domain, and certificate timing: `unverified` | Deployer, row DA1 |
| U12 | In a TTY, wrangler 4.170.0 asks before overriding an existing DNS record; in CI it overrides | Source read (`auto-deploy.md` §2b). Not relied on | Deployer, preflight 4.8 (no record exists) |
| U13 | `wrangler rollback` restores the version's vars but not its custom domains | Domains: **docs** (a rollback "applies to your Worker's routes and domains"). Vars: `unverified` | Deployer: after any rollback, check `BETTER_AUTH_URL` with `wrangler deployments status` |
| U14 | workerd's `new URL(request.url)` keeps percent-encoding in `pathname`/`search`; how it normalises tricky paths and hosts | **Probed, passes.** `/\evil.example` and `/..//evil.example` become `//evil.example` (so the string-join rule matters). The host is lower-cased but a trailing dot is kept (so `hostRedirect` strips one dot, §3.2) | — |
| U15 | Browsers honour `Cache-Control: max-age` on a 308 | **Probed, confirmed** (row L8, Chromium). After the redirect was turned off, the same URL still redirected from the disk cache 25 s later. A URL with a different query did not. **How long** it lasts was not measured; the 1-day limit is the header's promise. Harmless either way (§3.7) | — |
| U16 | A Cloudflare Redirect Rule would run before the Worker | **Docs** (Single and Bulk Redirects "execute before the origin is contacted"). Not used | — |
| U17 | workerd's URL parser reads `\`, tab, newline and carriage return in a path the same way a browser reads a `Location` header. `safeNext` relies on this (§3.15) | workerd side: **probed** by T12 (the existing cases pass in workerd; the newline and carriage-return cases are added). Browser side: **docs**, the WHATWG URL Standard, which both follow: it says to "remove all ASCII tab or newline from input", and in a special scheme it reads `\` as `/` | Tester, T12 |
| U18 | Revoking the old client in Settings makes its refresh token stop working. And: what the OAuth `userinfo` endpoint does with a token refreshed from an old refresh token (S9) | **Fixed and probed** (rev 4). Before the fix it was refuted (`bf22f26`). Now Settings calls `connectedAppService.revoke()`, and the next refresh on studio gets 400 `invalid_grant` ("T10b/U18 FIXED", "T10b (recorded)" in `test/probes-domain-switch.test.ts`; C1, C5 in `test/connected-apps.test.ts`). Userinfo: 200 for a token refreshed from an old grant (T10b, no hook), and 200 for a pre-revoke token until it expires (≤ 3600 s, accepted). Production: the Disconnect at 06:58:49Z on 2026-12-04 gave `/mcp` 401 and token 400 | — |
| U19 | On a custom domain (and in dev), `new URL(request.url).origin` equals the `Origin` a browser sends for the app's own pages. The origin check (§3.14) relies on this, or it would block the app's own writes | `unverified` | Tester, row L10 (dev). Deployer and user, row DA14 (production, both hosts) |
| U20 | (rev 4) With the app's token hook (`grantHooks` in `app/server/auth.ts`), an inventory-era refresh token whose consent still exists, refreshed on studio with no `resource`, still gets 200, and that token gets 200 from studio userinfo. With `resource` = studio it gets 400 `invalid_target` | **Probed, passes** (rev 4.1): studio commit `701ec1b`, test "U20 (observed)" at the end of the T10 block of `test/probes-domain-switch.test.ts`. Observed: `resource` = studio `/mcp` → 400 `invalid_target`. No `resource` → 200, new token `iss` studio, `aud` = `[inventory /mcp, studio /api/auth/oauth2/userinfo]` (a list, because `openid` is in scope). Studio `/mcp` → 401. Studio userinfo → 200 with `email`, `email_verified`, `name`, `sub`. Control: after the consent row is deleted, the refresh → 400 `invalid_grant` "access revoked". Not relied on: it is the reason the Disconnect is required | — |
| U21 | (rev 4) A Claude Code connector added on `https://studio.cimelia.pl/mcp` before B fails, because the protected-resource metadata there names `resource` = inventory `/mcp` (U4), which is not the URL it was given | `unverified` (U8 is the same question for Claude Code). Not relied on: step 4.11 says not to do it | None planned. Not tested on purpose: a failed attempt could leave a client registration behind |
| U22 | (rev 4) `claude mcp add` for the studio URL registers a new OAuth client (dynamic registration), so its client id differs from the inventory-era grant's | `unverified`. The logs show Claude Code used dynamic registration at 06:59:46Z (`/oauth2/register` 201). Not relied on: the rev 4 order in 4.16 works for both a new and a shared id | User, row DB16 (one entry listed after the re-add) |
| U23 | (rev 4) `claude mcp remove` deletes the OAuth tokens Claude Code stored for that server | `unverified`. Not relied on: the Disconnect ends them on the server | None |
| U24 | (rev 4) Studio `/oauth2/userinfo` refuses an access token whose `iss` is inventory | **From code, 401** (rev 4.1, not probed). `validateJwtAccessToken` calls `jwtVerify` with `issuer` = studio `baseURL`; the issuer mismatch is a `JOSEError`, so it becomes an `APIError`, which `resolveAccessTokenValidation` swallows; the opaque lookup then finds no row, and the endpoint answers 401 `invalid_token` (`@better-auth/oauth-provider` 1.7.29, `dist/authorize-BNRNu0Vn.mjs`, about lines 2612–2633, 2784–2800, 1417–1437). Not relied on: such a token also expires within 3600 s of issue | None |
| U26 | (rev 4.1) With `disabled = 1` on the `oauth_resource` row for inventory `/mcp`, a refresh with no `resource` of a grant bound to that resource, and a new grant naming it, both get 400 `invalid_target`. Tokens already issued still pass userinfo until they expire (`getResource` returns the disabled row; `isAudienceClaimAllowed` does not read `disabled`) | From code: the resource policy throws `invalid_target` on a disabled row (`dist/authorize-BNRNu0Vn.mjs`, about line 813); `getResource` about line 1010. Whether the **refresh** path runs that policy for the grant's stored resource: `unverified` | Tester, a new test next to U20, before step 4.16b. Only needed if the user picks "do it" in Q6 |
| U25 | (rev 4) The rebased B branch has no semantic conflict with the revoke fix: nothing on `main` reads the `wrangler.jsonc` host vars apart from `test/wrangler-config.test.ts` | Read only (2026-12-04): `git merge-tree` is clean, no file is shared, and the revoke tests use the vitest overrides. To be confirmed by a run | Implementer, 4.12b (targeted tests); chief, 4.14 (full suite) |

### 7.2 Security points for the security-auditor

- **S1 Open redirect.**
  - The target origin comes only from `BETTER_AUTH_URL`, which `parseHostConfig` checks.
  - `Location` is joined as strings, never resolved against a base URL.
  - Tests: T3 near misses.
  - **`safeNext` finding (medium, confirmed by the auditor, fixed in the branch):**
    - The old check only refused values not starting with `/` or starting with `//`.
    - A browser reads `\` as `/` and drops tabs and newlines. So `/\evil.example`, `/<tab>/evil.example` and `/\\evil.example` all sent the user to `evil.example` after login.
    - Fix: §3.15 (commit `fab48b1`). Tests: T12. Criterion: AC18. Runtime claim: U17.
- **S2 Host header.**
  - The redirect matches the request hostname against an exact list. It never copies the host into a response.
  - Code that uses the request origin:
    - `callAuth`: an internal call, which sets `Origin` = request origin. It only passes for trusted hosts.
    - Settings: changed to canonical (§3.4).
  - Please check for any other use of `request.url`'s origin in the app.
- **S2b Origin check boundary (from probe U2).**
  - Better Auth checks `Origin`, or `Referer` when there is no `Origin`.
  - A POST with neither header, no cookie and no `Sec-Fetch-*` headers is not checked at all (`validateFormCsrf`).
  - Browsers send `Origin` on cross-site POSTs, so this does not open a CSRF path from a web page. A request with no cookie also has no session to abuse.
  - So the "untrusted Origin → 403" rule holds only when an `Origin` or `Referer` is sent. AC8 and row DA9 test that case only.
  - **Decided (auditor): acceptable, no check of our own.** Why:
    - Browsers always send `Origin` on a cross-origin POST. So a page on another site cannot send a POST without it.
    - A request with no cookie has no session, so there is nothing to misuse.
    - What is left is a script calling the sign-in endpoint directly, which needs the password anyway.
- **S3 Trusted origins.**
  - Only exact `https` origins. No wildcards, and never `*.cimelia.pl`: the apex and `www` will serve Shopify pages that we do not control.
  - A: inventory + studio. B: studio only.
  - We never set `BETTER_AUTH_TRUSTED_ORIGINS`. Tests: T1, T8.
- **S4 Cookie scope.** Host-only, with `crossSubDomainCookies` off, `__Secure-`, `SameSite=Lax`. Tests: T7 plus R13. Never `Domain=.cimelia.pl`.
- **S5 OAuth.**
  - The issuer and resource change only in B, together, from one var.
  - Old tokens are rejected (U5); nothing accepts two audiences.
  - JWKS is unchanged.
  - The redirect sits before `/mcp`, so a POST to the old host never reaches token checks on the wrong host.
- **S6 Same-site, cross-host requests.**
  - Every `*.cimelia.pl` host is "same site", so `SameSite=Lax` does not stop a POST from `www` (Shopify) to studio's React Router actions from carrying the cookie.
  - Better Auth's origin check covers `/api/auth` only.
  - **Decided (auditor): fix it in this branch, not in a separate plan.** The Worker refuses app writes whose `Origin` is not the request's own origin (§3.14).
    - It compares with the request's own origin, never with a list. `*.cimelia.pl` is never trusted as a whole.
    - In A, the two hosts do not trust each other's writes either: each only accepts its own.
    - A request with no `Origin` passes, for the S2b reason.
  - Tests: T11. Criteria: AC19, AC20, AC23, AC25. Runtime claim: U19.
- **S7 Fail closed.**
  - A bad var makes `parseHostConfig` throw, which turns every request into a 500. It never runs with a half-read config.
  - Rows DA1–DA3 and DB1 catch this within minutes, and a rollback fixes it.
- **S8 `workers.dev` host.**
  - Today it serves the app, but sign-in fails there because its origin is not trusted.
  - In B it is in `REDIRECT_HOSTS`, so it answers only with a 308 to studio (§8 Q2, row DB15). It is never a trusted origin.
- **S9 Old refresh tokens keep minting tokens (from probe U6).**
  - After B, an old refresh token still returns 200 at the studio token endpoint.
  - The new token has `iss` studio and `aud` = `[inventory /mcp, studio userinfo]` (U20), with no studio `/mcp`, so studio `/mcp` rejects it.
  - The auditor's first view was that userinfo checks the issuer but not the audience. **Corrected (rev 4.1):** userinfo does check the audience. `isAudienceClaimAllowed` looks each `aud` value other than the userinfo URL up in `oauth_resource`. The `https://inventory.cimelia.pl/mcp` row, seeded during Deploy A, stays in D1. That row is why a refresh with no `resource`, or with the inventory `/mcp` value, still returns 200 at studio, and why the resulting token reads userinfo (name, email) but gets 401 on `/mcp`. So an old refresh token could still read the user's profile from studio until the Disconnect.
  - **Decided (auditor): revoking the old Claude Code client is required**, in step 4.16 (row DB16).
  - T10b checked both points (U18). `userinfo` answers 200. Before the fix the refresh kept working after the revoke.
  - **Fixed** (rev 4) by `docs/plans/oauth-revoke-tokens.md`, live as `95636287`. Disconnect now deletes the grant's token rows, and the refresh gets 400 (T10b/U18 FIXED). The one-time production cleanup is done (AC14 there).
  - Rev 4 moves the Disconnect **before** the re-add (step 4.16, §3.17), so the user cannot pick the wrong entry and the shared-id case needs no extra step. This changes the timing the auditor set ("right after the new connector works"). **The auditor agreed** (Q5, answered 2026-12-04), on condition that the Disconnect runs only after DB1–DB4 pass and the log watch is clean.
  - Optional hardening (rev 4.1): disable the inventory `/mcp` `oauth_resource` row (step 4.16b, Q6, default not done).
- **S10 Cookie cache after sign-out (from probe U1, not caused by the switch).**
  - A client that keeps a copy of the `session_data` cookie stays signed in for up to 5 minutes after sign-out (`cookieCache` `maxAge` 300).
  - The app behaves the same way today. Note it; no change is planned here.

### 7.3 Other risks

- **Unsaved design work in an inventory tab at B** (§3.8). Smoke row L6 showed it: the save fails, the editor only says "Couldn't save – retrying", and the change is lost. Mitigation: step 4.11 (the user closes inventory tabs before B).
- **Autosave storm.** Before the §3.16 fix, a tab like that sent up to ~70 POSTs per second until it was closed. That is real Worker load, and it would hide real errors in the row DB12 log check. The fix (AC22, row L9) brings it down to one save every 30 s. Step 4.11 still applies.
- **The origin check blocks the app's own writes.** If U19 is wrong for some request (for example a proxy that changes the scheme), the user's forms get 403s. Rows L10 and DA14 catch it. The fix is a rollback to the version before, or a code fix.
- **Users must sign in again and re-add MCP.** This was agreed. Say it in the release note to the user.
- **Preview sign-in in e2e scripts** sends `Origin: https://inventory.cimelia.pl` (see `e2e/designer-2b.smoke.md`). After B, `vite preview` uses the studio `BETTER_AUTH_URL`, so those helpers need `Origin: https://studio.cimelia.pl`. Tester note, not a code change.
- **Performance:** one hostname compare per request. The config is parsed once per isolate. No D1 or network work is added.
- **Migrations:** none.
- **Auto-deploy:** if it is live, merge B only after A's Deploy run has finished and rows DA1–DA14 pass (auto-deploy.md §7: the stale-commit skip would otherwise ship both as one release). Same day is fine. The route allowlist already lists both hosts.

## 8. Open questions

All four questions are **answered** by the user (2026-12-03):
- **Q1** Gap from A to B: **"Same day"**. B runs as soon as rows DA1–DA14 pass on both hosts (step 4.11). *Rev 4: overtaken.* The revoke fix had to ship between A and B (revoke plan Q1), so B follows on 2026-12-04 or later.
- **Q2** Redirect the `workers.dev` host: **"Yes, redirect it"**. It is in `REDIRECT_HOSTS` in B (§3.6), and checked by row DB15.
- **Q3** How long inventory redirects: **"Indefinitely"**. The inventory custom domain stays attached (§2).
- **Q4** MCP clients: **Claude Code only**. Claude.ai is not used. Rows DB13 and DB14 cover only Claude Code.

The auditor decided S2b, S6 and S9 (§7.2). The T10b (U18) gate is passed: the revoke fix is live.

New in rev 4:
- **Q5 (answered, security-auditor, 2026-12-04): yes, Disconnect before re-adding.** The S9 timing ("right after the new connector works") was there to keep a working fallback. After B, the old grant is not a fallback. Studio `/mcp` refuses every token from it: `requireMcpAuth` checks issuer and audience against studio (U5, T10, and U6 for refreshed tokens). So disconnecting first loses no access the user still has. It also avoids two problems. First, picking the wrong entry: before the re-add, every Claude Code entry in Settings is from before B, so the user Disconnects all of them. Second, the shared-id case: `revoke()` deletes every consent and token row for that client id, so a Disconnect after the re-add would also end the new connector. Conditions: run step 2 of 4.16 only after DB1–DB4 pass and the 2-minute log watch is clean, so a rollback of B is unlikely at that point. Keep DB16 part 2 ("exactly one Claude Code entry") as the check that the Disconnect happened. Access tokens minted before the Disconnect, including any the old connector minted during DB13, can still read userinfo for up to 3600 s. That window is accepted (C4, T10b).

New in rev 4.1 (open, for the user; answer before step 4.16b, not blocking anything else):
- **Q6** Optional hardening after step 4.16: set `disabled = 1` on the `oauth_resource` row for `https://inventory.cimelia.pl/mcp` (step 4.16b, a production D1 write with its own yes, B7)?
  - **Do it:** afterwards a refresh or a new grant for that audience fails with `invalid_target` (U26, probed first). No new token can name inventory `/mcp`. Tokens already issued keep reading userinfo until they expire (≤ 3600 s). Undo: set `disabled = 0`.
  - **Leave it** (default): nothing changes. The Disconnect in 4.16 already ends the only inventory-era grant, so no live grant can use the row.
  - Not offered: deleting the row. It would also make already-issued tokens inactive at userinfo, but it cascades to client-resource links and is not a one-flag undo.

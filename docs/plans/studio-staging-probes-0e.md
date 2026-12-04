# Staging plan rev 4, step 0e: desk probe results

By `researcher`, 2026-12-04. Read-only: Cloudflare docs, GitHub docs, installed `studio/node_modules/wrangler` (4.170.0), the bundled `actions/download-artifact` v8.0.2 source, and read-only `gh api` GETs. Probe IDs and wording are the plan's §7.1. The planner merges these into the plan.

## Summary

| Probe | Verdict | Plan change |
|---|---|---|
| P30 (doc part) | verified (doc), live parts stay with Y8b and Y10 | Staging Worker must exist before Y8 (per-Worker scope needs an existing Worker). Token must be an **account-owned** token; wrangler needs `CLOUDFLARE_ACCOUNT_ID` (already set). `secret list` and `deployments list` are inferred from the Editor role, not listed by name |
| P31 | verified (doc); AD4 stays as the live confirmation | None to the design. Do **not** switch to `ctx.access`: it is not passed when Static Assets are configured, and the Vite plugin adds `assets` |
| P35 | verified (source) for v8.0.2 @ `9000827ccba6bdab643e8b6fd33ac0654aef8333` | Pin that SHA. Keep the `place` allow-list and symlink refusal anyway (defence in depth, and it covers a future version change) |
| P36 | verified (doc), with a correction | The risk is real but needs both grants: zone "Workers Routes Write" **plus** Editor on the target Worker. The staging token holds Editor on staging, so adding the zone grant would let it put a **route** `studio.cimelia.pl/*` on the staging Worker, which runs in front of production's custom domain. D16 stands. Reword P36 |
| P37 | verified (doc + live GET on this repo) | None. Note: the repo is now `design4pro/studio.cimelia.pl` (the old name redirects) |
| P39 | verified (doc) for remote actions; local `./` verified by a third-party test only | T8 rule 6 must also scan nested `uses:` inside `.github/actions/**/action.yml` (it does: keep it). `docker://` refs are not checked by the policy. Y9: confirm once in the first run that the local `./.github/actions/deploy-target` passes |
| P41 | verified (doc); WebCrypto alone is enough | Match `kid` against `keys` (JWKS); use `public_certs`, never `public_cert`. Rotation 6 weeks, old key valid 7 days, so a 10-minute cache plus one refetch on unknown `kid` is right. `iss` is `https://<team>.cloudflareaccess.com` (scheme added in code). Pin `alg` to RS256 from config, never from the header |

Nothing blocks a step. One ordering note for the planner: Y6 (`secret put --env staging`, which creates the staging Worker stub, P7) must come before Y8.

## P30 (doc part): per-Worker Editor token, no zone permission

**Verdict: verified (doc).** Y8b (negative) and Y10 (positive) remain the live checks.

- Wrangler command table, https://developers.cloudflare.com/workers/authorization/workers/ (last updated 2026-09-15): `wrangler versions upload` and `wrangler versions deploy` each need "Editor on that Worker"; `wrangler secret put`/`delete` the same; `wrangler deploy` that changes Routes or Custom Domains needs Editor plus "Workers Routes Write for each affected zone".
- Same page: "After a Route or Custom Domain is configured, you can deploy new Worker versions with only `Editor` access, as long as the deployment does not add, update, or remove that connection."
- https://developers.cloudflare.com/workers/authorization/ (dateModified 2026-11-28): "If the token is scoped to a specific Worker, Wrangler can only perform actions allowed for that Worker." This is the doc basis for "refused on the other Worker". It also says granular permissions with Wrangler need an **account-owned** API token plus `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`; `wrangler login` OAuth does not support granular authorization.
- Bindings: "You do not need separate permissions on the bound resources to deploy the Worker." So D1 Edit is only for `d1 migrations list/apply`, as the plan assumes.
- Limitations (same page): "Creating a new Worker requires Workers Admin because per-Worker permissions can only apply to Workers that already exist." Also: "Custom Domains do not currently support per-Worker roles. Support is planned." So Y14 (user attaches the domain) is required, not just preferred.
- Changelog 2026-09-15 (https://developers.cloudflare.com/changelog/post/2026-09-15-granular-worker-permissions/): scope "Specified Workers" is set under Manage Account > Account API Tokens.
- Wrangler source confirms neither command touches zones: `versions upload` POSTs `${workerUrl}/versions` (`studio/node_modules/wrangler/wrangler-dist/cli.js:71091`, inside `versionsUpload` at :70956) and prints that triggers "must be applied with" `wrangler triggers deploy` (:71186-71192); `versions deploy` POSTs `/accounts/{id}/workers/scripts/{name}/deployments` (`createDeployment$1`, :62318-62331). All calls are account-scoped `/accounts/...` paths; the only other read is the Worker's subdomain status (:71176) for the preview URL line.
- **Not confirmed by doc:** `wrangler secret list` and `wrangler deployments list` are not in the command table. The Editor role text ("Can read, update, deploy ... settings, schedules, versions, deployments") covers them by description. Y10 shows them in practice.

**Plan change:** Y8 says "Account API tokens" already; add "the staging Worker must already exist (after Y6)". Keep `CLOUDFLARE_ACCOUNT_ID` in each environment (it is).

## P31: Access adds `Cf-Access-Jwt-Assertion` on a Workers Custom Domain

**Verdict: verified (doc).** AD4 remains the live confirmation (fails closed if wrong, R18).

- https://developers.cloudflare.com/workers/configuration/routing/custom-domains/ (updated 2026-11-12), section "Require sign-in for a Custom Domain": use Cloudflare Access, hostname-based or Worker-level.
- https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/, "Cloudflare Workers example": when Access is in front of your Worker, "If you need to validate the JWT manually, read it from the `Cf-Access-Jwt-Assertion` header." The same page notes the `CF_Authorization` cookie "is not guaranteed to be passed", so validate the header.
- Changelog 2025-10-03 (one-click Access for Workers): "validate the JWT that Cloudflare Access adds to the `Cf-Access-Jwt-Assertion` header on the incoming request."
- Gap: no page states in one sentence "hostname-based app + Custom Domain => header". The docs treat the Worker on a Custom Domain as the origin behind Access, so the header applies. Hence AD4 still matters.

**Do not use `ctx.access` instead.** https://developers.cloudflare.com/workers/configuration/cloudflare-access/ (dateModified 2026-11-02), ctx.access limitations: with Static Assets the internal router does not pass `ctx.access` to the user Worker, and the Cloudflare Vite plugin can add `assets` to the generated config. Studio builds with the Vite plugin, so the manual header check (D17) is the right choice.

**Side finding (not a probe):** requests that match a static asset in `build/client` are served without invoking the Worker, so `withAppEnv` does not add `X-Robots-Tag` or check the JWT on them. Access at the edge still covers them (unless a Bypass path matches). If the planner wants the noindex header on assets too, use a `_headers` file in staging or `assets.run_worker_first`; otherwise note it in §3.4. Neither `public/robots.txt` nor an `assets` key exists today (`studio/wrangler.jsonc`, `studio/public/` holds only `favicon.ico`), so `/robots.txt` does reach the Worker.

## P35: `actions/download-artifact` refuses traversal, makes no symlinks

**Verdict: verified (source), for v8.0.2 only.** Latest release v8.0.2 (2026-10-07), tag commit `9000827ccba6bdab643e8b6fd33ac0654aef8333`, `runs.using: node24`.

- Its `dist/index.js` at that commit extracts with `unzip.Extract({ path: directory })` (line 126654 of the bundle), from `unzip-stream`.
- Traversal: `unzip-stream` `lib/unzip-stream.js` `_prepareOutStream` (bundle line 67963) has the comment "protect against malicious zip files which want to extract to parent dirs" and rewrites every `..` path segment to `.` before `path.join(opts.path, entry.path)` (`lib/extract.js`). An absolute entry name becomes relative under `path.join`.
- Symlinks: `lib/extract.js` `_processEntry` only calls `mkdirp` for directories and `fs.createWriteStream(destPath)` for everything else (bundle line 67470). A symlink entry (the parser sets `isSymlink`) is written as a regular file holding the link target. No `fs.symlink` in the extract path (the only `symlink(` in the bundle, line 79533, is `@actions/io` copy, which is not used here).
- The non-zip path (`skip-decompress`, or a non-zip content type) writes one file named `path.basename(...)` of the Content-Disposition name (toolkit `download-artifact.ts:109-111`).
- Sources: https://github.com/actions/download-artifact/releases/tag/v8.0.2 ; https://github.com/mhr3/unzip-stream/blob/master/lib/unzip-stream.js ; https://github.com/actions/toolkit/blob/main/packages/artifact/src/internal/download/download-artifact.ts

**Plan change:** pin `actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2`. Keep `place` refusing symlinks and paths outside `server/**`, `client/**`: the guarantee belongs to the pinned version, not to the action's contract.

## P36: "Workers Routes: Edit" and attaching a production hostname

**Verdict: verified (doc), with a correction to the wording.**

- https://developers.cloudflare.com/workers/authorization/workers/, "Routes and Custom Domains": to add, update or remove Routes or Custom Domains you need "`Editor` access to the Worker and `Workers Routes Write` permission for every affected zone." API tokens need Zone > Workers Routes > Write per zone.
- So the zone grant alone attaches nothing to an arbitrary Worker; it needs Editor on the target Worker too. But the staging token **has** Editor on `cimelia-inventory-staging`. With Workers Routes Write on `cimelia.pl` it could add a route such as `studio.cimelia.pl/*` to the staging Worker. https://developers.cloudflare.com/workers/configuration/routing/custom-domains/ ("Interaction with Routes"): Workers on routes run before the Custom Domain Worker. The staging Worker would then receive production traffic (sessions, OAuth codes).
- Custom Domains: "Custom Domains do not currently support per-Worker roles", so whether a per-Worker token could create a Custom Domain is unclear; the route path alone is enough to justify D16.
- Answer to "which zone permission do `versions upload` and `versions deploy` need": **none** (P30 evidence: account-scoped endpoints only; Editor on the Worker suffices once the domain exists).

**Plan change:** reword P36 to "zone Workers Routes Write plus Editor on the staging Worker would let the staging token add a route for a production hostname that runs before production's custom domain". D16 and Y14 unchanged.

## P37: Actions runs and jobs API for the staged gate

**Verdict: verified (doc + live read-only GET).**

- https://docs.github.com/en/rest/actions/workflow-runs?apiVersion=2022-11-28#list-workflow-runs-for-a-workflow: `GET /repos/{owner}/{repo}/actions/workflows/{workflow_id}/runs`; `workflow_id` may be the file name ("You can also pass the workflow file name as a string"); query params `branch` ("Use the name of the branch of the push"), `event`, `head_sha`. Response runs carry `path`, `head_branch`, `event`, `created_at`, `head_sha` (required) and `run_attempt`. Sort order is not documented, so selecting the newest by `created_at` in code (as A1.3 does) is correct.
- https://docs.github.com/en/rest/actions/workflow-jobs?apiVersion=2022-11-28#list-jobs-for-a-workflow-run: `GET /repos/{owner}/{repo}/actions/runs/{run_id}/jobs`; `filter` defaults to `latest` (most recent attempt); `per_page` default 30, max 100. Jobs carry `name`, `conclusion`, `run_attempt`, `workflow_name`, `head_branch`.
- https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens: both endpoints are under repository permission "Actions" with **read**. So `permissions: actions: read` on `GITHUB_TOKEN` suffices.
- Live GET on this repo (2026-12-04): `actions/workflows/ci.yml/runs?event=push` returned runs with `path` `.github/workflows/ci.yml` (no `@ref` suffix), `head_branch` `main`, `event` `push`, `run_attempt` 1; `runs/47296995170/jobs` returned job `name` `check`, `conclusion` `success`. The job name equals the job's `name:` (here equal to its id), which A1 requires for `deploy-staging`.
- The repo answers as `design4pro/studio.cimelia.pl`; `design4pro/inventory.cimelia.pl` redirects. Use `${{ github.repository }}` rather than a literal.

**Plan change:** none. Optional: pass `per_page=100` on the jobs call, and also check the run's `conclusion` is not `null` (in progress).

## P39: `sha_pinning_required`

**Verdict: verified (doc) for remote actions and reusable workflows; local `./` actions verified only by a third-party test.**

- https://docs.github.com/en/organizations/managing-organization-settings/disabling-or-limiting-github-actions-for-your-organization: "all actions must be pinned to a full-length commit SHA to be used", including GitHub-authored actions; "Reusable workflows can still be referenced by tag." Workflows covered by a dependency lockfile (`.github/workflows/actions.lock`, GA 2026-10-28) satisfy it without SHAs.
- GitHub changelog 2025-08-15 (https://github.blog/changelog/2025-08-15-github-actions-policy-now-supports-blocking-and-sha-pinning-actions/): "any workflow that attempts to use an action that isn't pinned will fail."
- REST field: `sha_pinning_required`, "Whether actions must be pinned to a full-length commit SHA" (https://docs.github.com/en/rest/actions/permissions).
- Local actions: GitHub docs do not say. Classmethod test, 2026-11-02 (https://dev.classmethod.jp/en/articles/github-actions-require-sha-pinning/): `uses: ./...` passed with enforcement on; a SHA-pinned composite action containing a tag-pinned `uses:` was **blocked** at "Set up job"; `docker://` refs passed (out of scope of the policy).

**Plan change:** T8 rule 6 already covers `.github/actions/**/action.yml`; keep it, since nested `uses:` inside the composite `deploy-target` (setup-node, pnpm setup, download-artifact) are enforced. Add to Y9: after turning it on, the next run must show `deploy-target` loading (records the local-action behaviour for this repo). No `docker://` refs should be used (T8 could forbid them).

## P41: Access JWT facts and validation in workerd

**Verdict: verified (doc). WebCrypto alone suffices.**

- Header `Cf-Access-Jwt-Assertion`; certs at `https://<your-team-name>.cloudflareaccess.com/cdn-cgi/access/certs` (validating-json page above).
- Certs JSON has `keys` (JWKs with `kid`, `kty`, `alg`, `use`, `e`, `n`), `public_cert` and `public_certs`. The page says not to use `public_cert`; match the JWT `kid`.
- Algorithm RS256 (sample JWKs and token header show `"alg": "RS256"`).
- Token format, https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/application-token/: header `alg` RS256, `kid`, `typ` JWT; payload `aud` is an **array** (sample has one string), `iss` `https://yourteam.cloudflareaccess.com`, `exp`, `iat`, `nbf`, `type` `app`. The Workers example passes `issuer: env.TEAM_DOMAIN` where TEAM_DOMAIN is `https://<team>.cloudflareaccess.com`, so `iss` includes the scheme.
- Rotation: "By default, Access rotates the signing key every 6 weeks"; previous keys stay valid 7 days; validate against the endpoint, do not hard-code the key.
- AUD tag: "will never change unless you delete or recreate the Access application". Docs never call it secret; the Go example hard-codes it. Identifiers, not secrets: confirmed.
- WebCrypto: https://developers.cloudflare.com/workers/runtime-apis/web-crypto/ (updated 2026-09-30) lists RSASSA-PKCS1-v1_5 with `verify` and `importKey`; JWK import of RSA keys is supported. The docs' own example uses `jose`, but no dependency is needed: `importKey("jwk", jwk, {name: "RSASSA-PKCS1-v1_5", hash: "SHA-256"}, false, ["verify"])` plus `verify` over `header.payload`.

**Plan change:** in `verifyAccessJwt`: reject unless header `alg === "RS256"` (fixed, never chosen from the token); select by `kid` from `keys`; accept `aud` as array or string and require it to contain the AUD tag; compare `iss` to `"https://" + teamDomain`; check `exp`/`nbf` with leeway. Ignore the token `type`. If the account ever uses a custom Access domain, `iss` and the certs host change: the T1 regex `^[a-z0-9-]+\.cloudflareaccess\.com$` would then need widening (record the team domain in Y5).

## Unknowns

- P31: no single doc sentence for "hostname app + Workers Custom Domain => header"; AD4 decides.
- P30: `secret list` and `deployments list` under a per-Worker Editor token are inferred from the role description; Y10 decides. Whether wrangler 4.170 makes any user-scoped call (for example `/memberships`) with an account-owned token when `CLOUDFLARE_ACCOUNT_ID` is set was not traced in source.
- P39: local `./` actions are documented only by a third-party test.
- P35: holds for v8.0.2 only; a Dependabot bump needs a recheck.
- Whether a per-Worker Editor token plus zone Routes Write can create a Custom Domain (as opposed to a route) is not documented; irrelevant while no zone grant is given.

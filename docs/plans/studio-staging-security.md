# Security audit of studio-staging rev 3, 2026-12-04, security-auditor

Saved verbatim by the planner (the auditor is read-only). The plan's answer to each finding is the table in `docs/plans/studio-staging.md` §7.3.

---

**Verdict: changes needed.** Steps 1–15 can be built once the majors are folded in. Step 16 (agent merges into develop) is blocked until B1 is fixed. RISK: high (R1).

**Blocker (step 16)**
1. **§3.6/§3.10/R1/list L: keeping the token away from the build step does not protect production.** The build runs code that is not in list L, in the same job and filesystem as the token steps. That includes any module `vite.config.ts` imports, and app CSS `@plugin`/`@config`, which Tailwind v4 runs at build time. That code can overwrite `node_modules/.bin/wrangler` or `.github/scripts/*.mjs` before the token-bearing wrangler steps run. The staging token then reaches production: Workers Edit can deploy or `secret put` to `cimelia-inventory`, and D1 Edit can run `d1 execute cimelia-inventory --remote`, which can read every user's rows and the OAuth tables.
   - Fix (a): split staging into two jobs.
     - A `build` job with no environment and no secrets, which uploads an artifact.
     - A `deploy` job (environment `staging`) that runs `pnpm install --frozen-lockfile --ignore-scripts` with no cache restore, and runs only `.github/**` scripts and wrangler.
     - The identity check runs on the artifact and also allow-lists config keys (no `build`, `alias` and so on).
   - Fix (b): scope tokens per Worker. "Specified Workers" token scope exists since the 2026-09-15 changelog (developers.cloudflare.com/workers/authorization/workers/). Use Workers Editor on `cimelia-inventory-staging` only for staging, and on `cimelia-inventory` only for production.
     - The same page says "Custom Domains do not currently support per-Worker roles", and wrangler sends a custom-domain PUT on every deploy (draft §4a). Probe it as new P30.
     - If it fails, deploy with `wrangler versions upload` + `versions deploy` (Editor-only), and the user attaches the custom domain once.
   - Fix (c): Q7 = yes, and add `.npmrc`, `test/deploy-*.test.ts` and `e2e/staging/probes/**` to list L.
   - Residual risk, to state in R1: I found no documented per-database D1 token scope (the docs name Worker or R2-bucket resources only). D1 Edit stays account-wide, so the staging token can still read production D1. Only a second Cloudflare account removes that.

**Major**
2. **§3.7: the bypass relies on URL normalization.** The Worker parses paths with WHATWG URL. Tested in node: `/mcp\..\signup` becomes `/signup`, and `/.well-known/%2e%2e/signup` becomes `/signup`. This is safe only while the zone's "Normalize incoming URLs" setting is on. Docs say it is on by default, uses RFC 3986, and runs before Access and Workers. If it is off for cimelia.pl, `POST /mcp\..\api\auth\sign-up\email` reaches sign-up with no Access login.
   - Fix: the user checks the setting at Y5 (read-only).
   - On staging, `withAppEnv` requires a valid `Cf-Access-Jwt-Assertion` (team certs and AUD tag) for every path the Worker itself parses as outside the bypass list. Then Access's path parsing does not matter.
   - Add AD2 rows: `/mcp\..\login`, `/.well-known/%2e%2e/login`, `/robots.txt/.%2e/login`, `/mcpx`, `/.well-knownx`. Each must get the Access login or a 404.
   - Add a test that no app route starts with `mcp`, `.well-known` or `robots.txt`. The docs don't say whether `/mcp` matches `/mcpx`.
3. **§3.6: gate condition 4 can be forged.** The user's `repo` token, which means any agent, can `POST /repos/…/deployments` with `environment: staging`, any sha, and a `success` status.
   - Fix: read Actions runs instead. Require a `deploy.yml` push run on `develop` with `head_sha == HEAD^2` whose `staging` job succeeded. At minimum, require `creator.login == github-actions[bot]`.
4. **§3.6/§3.10: the gate only covers `deploy.yml`.** Any workflow file on `main` that uses `environment: production` (for example `workflow_dispatch` with a checkout of any ref) gets the production token and skips the gate. Such a file can reach `main` through the release PR.
   - Fix in T8: exactly one job may use `environment: production`.
   - Allow-list triggers: no `workflow_dispatch`, `repository_dispatch`, `workflow_run`, `pull_request_target` or `schedule`.
   - No job may ask for `contents: write`.
   - The release-pr job puts the list-L paths changed in `main..develop` at the top of the PR body.
   - Set `sha_pinning_required: true`. Today it is false and `allowed_actions` is `all` (read 2026-12-04).

**Minor**
5. **§3.5: cookie cache.** The 5-minute session cookie cache trusts a cookie signed with the secret, with no database read. A copied staging cookie would work on production only if `BETTER_AUTH_SECRET` were shared. Y6's fresh `openssl rand` is correct. Add "never reuse or copy" to the runbook.
6. **§3.6: the release-pr job.** A develop workflow can raise its own job to `contents: write` and merge the release PR as `github-actions[bot]`. Gate condition 5 stops the deploy, but `main` still moves. The `contents: write` check in item 4 covers this.
7. **§3.6: staging smoke.** Also check that `/signup` redirects to Access. `concurrency.queue: max` is a key I could not confirm exists. Probe it or drop it.

**Checked and fine**
- `/.well-known/*` paths other than the two metadata documents return 404 (better-call 1.4.6 `router.mjs:27-45`, basePath check).
- There are no param routes under `oauth2/token|register|revoke|jwks`. A trailing slash gives 404. `/mcp/x` and `/robots.txt/x` go to not-found.
- Access ignores query strings (docs).
- The browser OAuth leg behind Access is right. The 302 to localhost is not blocked by Access, and the Access cookie is scoped to the staging host.
- The robots.txt and noindex design is sound.
- The gate holds against: a PR from another branch (it needs a staged develop sha), re-runs (stale-skip, same tree), dispatch (`deploy.yml` has none), and a tampered develop `deploy.yml` (it cannot reach the production environment).
- Cross-environment tokens are rejected (audience, issuer and keys all differ per environment).

**Q8: yes, adopt it.** A fine-grained PAT for this repo only:
- Contents and Pull requests: read/write.
- Metadata, Actions, Checks, Commit statuses and Deployments: read.
- No Administration, Environments, Secrets, Variables, Workflows or Webhooks.

What it gains: agents can no longer edit rulesets or environment branch rules. Adding a feature branch to the production environment's branch list is today the easiest way for an agent to reach the production token. Agents also can't enable auto-merge, can't re-run, dispatch or approve runs, and can't push `.github/workflows/*`. Move `deploy-target` into `.github/workflows/` as a reusable workflow so that rule covers it too.

What it doesn't do: it does not stop a merge to main. It only holds if agents can't reach the classic token, so:
- give them the PAT via `GH_TOKEN` or a separate `GH_CONFIG_DIR`;
- the guard hook blocks `gh auth token|switch|login|refresh` and `security find-*-password`.

The permission needed to approve runs is unverified.

**Plan claims I could not confirm**
- "Tokens are account-wide" (§3.6, R1) is outdated for Workers. Per-database D1 scope is undocumented.
- P9: the docs confirm subpath inheritance but not whether `/mcp` matches `/mcpx`.
- `queue: max`, and P10, P11b and P13 are live-only.

# Studio domain switch, Deploy A: preflight (2026-12-03)

Phase: preflight, read-only. Nothing changed in Cloudflare, git or GitHub. The user has not approved Deploy A yet.

Plan: `docs/plans/studio-domain-switch.md` rev 3 (§3.1, §3.5, §3.11, step 4.8, rows DA1–DA14, AC11–AC13, AC24, AC25).

## Verdict: GO, with conditions

The code and config are ready. Deploy A can go out after these three things happen:
1. The user decides how the code reaches production (§5). The recommended path is (a): push branch A, open a PR, CI goes green, the user merges, then deploy from `main`.
2. The user gives a yes in chat for: the push, the PR, the deploy, and the smoke rows.
3. Right before the deploy, the deployer re-checks that no DNS record exists for `studio`. The agent runs wrangler without a TTY, and then wrangler overrides an existing record without asking (§3).

## 1. Commit and local checks

| Item | Result |
|---|---|
| Tree | `studio/` on `feat/studio-domain-switch` at `66c4acf`. Working tree clean. **Not pushed** (no `origin/feat/studio-domain-switch`). `main` = `fc27fe9` = `origin/main`, and it is an ancestor of A, so the branch is 10 commits ahead with nothing to merge in |
| Branch B | `feat/studio-domain-switch-b` = `bccc77d`, one commit on top of `66c4acf`. Local only |
| CI | There is no run for `66c4acf` because it is not pushed. The last run on `main` (`fc27fe9`) passed: run 47192884996 |
| Throwaway build | `git archive 66c4acf`, extracted to a scratch folder (no `.dev.vars`, no `node_modules`), then `pnpm install --frozen-lockfile` |
| `pnpm typecheck` | pass |
| `pnpm test` | pass: 39 files, 1454 passed, 1 skipped |
| `pnpm build` | pass. One warning, about the local secret value, which is expected in the scratch copy: "Missing required secrets: BETTER_AUTH_SECRET" |
| wrangler | 4.170.0 (lockfile). 4.171.0 exists. Do not upgrade as part of this release |

## 2. Built config (`build/server/wrangler.json`)

| Field | Required | Built | OK |
|---|---|---|---|
| `vars.BETTER_AUTH_URL` | `https://inventory.cimelia.pl` | `https://inventory.cimelia.pl` | yes |
| `vars.AUTH_EXTRA_ORIGINS` | `https://studio.cimelia.pl` | `https://studio.cimelia.pl` | yes |
| `vars.REDIRECT_HOSTS` | empty | `""` | yes |
| `routes` | inventory + studio, both `custom_domain: true` | exactly those two | yes |
| `workers_dev` | `true` | `true` | yes |
| `preview_urls` | `false` | `false` | yes (security-audit note confirmed) |
| D1 | unchanged | `DB` → `cimelia-inventory` `05c0a961-c0ff-4c19-a34d-f433ce7bee49` | yes |
| R2 | unchanged | `IMAGES` → `cimelia-inventory-images` | yes |
| Secrets | names only | `secrets.required: ["BETTER_AUTH_SECRET"]` | yes |
| Other | unchanged | compat date `2026-11-29`, `nodejs_compat`, observability on, source maps on. No KV, DO, services or triggers | yes |

**Diff against the live version `d6afd581`** (read through the API: bindings and runtime):
- The live version has `BETTER_AUTH_SECRET` (secret_text), `BETTER_AUTH_URL`, `DB` and `IMAGES`, with the same ids, compat date and flags.
- New in A:
  - two plain-text vars, `AUTH_EXTRA_ORIGINS` and `REDIRECT_HOSTS`;
  - the studio custom domain;
  - `preview_urls: false`.
- Nothing is removed.

## 3. Cloudflare state (read-only)

| Check | Result |
|---|---|
| Deployed version | `d6afd581-27ea-475d-b33a-e42e2f5aacf4`, 100%, deployment created 2026-12-03T20:13:48Z (`wrangler deployments status`). As expected |
| Zone `cimelia.pl` | `active`, not paused, full setup, Free plan, NS `randall`/`rosa.ns.cloudflare.com` |
| DNS for `studio.cimelia.pl` | **none** (API query by name). No wildcard record in the zone (14 records in all) |
| DNS for `inventory.cimelia.pl` | one `AAAA 100::`, proxied, `read_only`, owned by the Worker (the custom-domain record) |
| Workers custom domains on the account | `inventory.cimelia.pl` → `cimelia-inventory`. Nothing for studio |
| Certificates | Universal SSL `cimelia.pl, *.cimelia.pl` is **active** (Let's Encrypt), with a Sectigo backup. There is also an advanced pack for `inventory.cimelia.pl` (Google), which the inventory custom domain created. No CAA records |
| Worker subdomain | `enabled: true`, **`previews_enabled: true`** today. Deploy A turns previews off |
| Secrets on the Worker | names only: `BETTER_AUTH_SECRET` |
| Credentials | wrangler OAuth login, account DESIGN4PRO. Scopes include `workers_scripts (write)`, **`workers_routes (write)`**, `zone (read)`, `ssl_certs (write)`, `d1 (write)`, `workers_tail (read)`. That covers the plan's requirement (§3.1: Workers Routes Write on the zone) |

**Will the deploy create the record and the certificate itself?** Yes, as the plan expects. The evidence:
- **Docs, quoted in plan §3.1:** Cloudflare "will create DNS records and issue necessary certificates on your behalf". The live inventory record shows the pattern: an `AAAA 100::` record, read-only and owned by the Worker.
- **wrangler 4.170.0 source** (`publishCustomDomains`): wrangler sends the whole list (inventory and studio) to `…/domains/changeset?replace_state=true`. Because inventory is in that list, it stays attached. This settles the "keeps the first domain" part of U11 by source read. The deploy confirms it.
- **Override without asking:** without a TTY, wrangler sets `override_existing_dns_record: true` and `override_existing_origin: true`. The agent's shell has no TTY. No record exists now, so nothing is overridden. A record created between now and the deploy would be replaced without a prompt. That is why the DNS check is repeated right before the deploy (§6, step E3).
- **Preview URLs:** `subdomainDeploy` POSTs `{ enabled: true, previews_enabled: false }`. So the deploy turns preview URLs off at the Worker level. That setting belongs to the Worker, not to a version, so a rollback does **not** turn previews back on.

## 4. D1 migrations

`studio/migrations/` holds `0000_init`, `0001_talented_johnny_storm` and `0002_loose_morph`. The remote list (`wrangler d1 migrations list cimelia-inventory --remote`, read-only) says "No migrations to apply!". The branch adds no migration (the diff against `main` touches no `migrations/` file or `schema.ts`). **None needed.** No time-travel bookmark is needed either, because no data changes.

## 5. How the code reaches production

**(a) Push A, open a PR, the user merges, deploy from `main`.** (Recommended)
- Steps: push `feat/studio-domain-switch` only (never `--all`, never B), open the PR, wait for CI, the user merges, then deploy `main`.
- Risks:
  - Merging does not deploy, because auto-deploy is not applied. So for a short time `main` is ahead of production. That is the normal state for this repo.
  - It takes about 3 minutes longer, for CI.
  - `main` is an ancestor of A. With a merge commit, the merged tree must equal A's tree (`71d5052…`). The deployer checks this on `main`.
- Benefits:
  - Production runs a commit that is on GitHub and green in CI. Release 1 went out the same way.
  - Rollback and the history line up: `main` = what is live.
  - B can later be a clean one-commit PR on top of `main`.

**(b) Deploy from the local branch, then push and merge after the smoke run.**
- Risks:
  - Production runs a commit that CI never ran. The local run here is green, but CI is the team's gate.
  - Until the push, production code exists only on one laptop. If the merge then differs (a rebase, or a squash with an edit), `main` stops matching what is live.
  - It breaks the pattern of release 1 and of the planned auto-deploy (§7: PR A, then the Deploy run).
- Benefit: 3 minutes faster, and an unmerged branch is easy to drop if the smoke run fails.
- Rollback works the same in both, because `wrangler rollback` does not depend on git.

**Recommendation: (a).** The time saved by (b) is small, and the only extra risk in (a) is that `main` is ahead for a few minutes, which is harmless with no auto-deploy.

**B (`bccc77d`) stays unpushed**, as the plan expects. B is pushed as its own PR only after rows DA1–DA14 pass (plan §3.13 and step 4.11). Use `git push -u origin feat/studio-domain-switch`, which sends only `66c4acf` and its ancestors. Do not push B with A. After A merges, B may need a rebase onto the merge commit. That is the implementer's call when 4.12 starts.

## 6. Execute phase: exact commands (only after the user's yes)

Path (a). Steps marked **[yes]** need the user's explicit yes in chat. One yes can cover the whole list if the user says so.

```sh
# E1 [yes: push + PR] Push branch A only, open the PR
git -C studio push -u origin feat/studio-domain-switch
gh pr create -R design4pro/inventory.cimelia.pl --base main --head feat/studio-domain-switch \
  --title "Studio domain switch, Deploy A: studio.cimelia.pl as a second host" --body-file <prepared body>
gh pr checks -R design4pro/inventory.cimelia.pl --watch          # CI must be green
# [user] merges the PR in GitHub. The agent never merges.

# E2 Sync main and re-check (read-only)
git -C studio switch main && git -C studio pull --ff-only
git -C studio rev-parse --short HEAD
git -C studio rev-parse HEAD^{tree}                               # expect 71d5052847be3620d3b7abc034fcf0e215fc6591
gh run list -R design4pro/inventory.cimelia.pl -b main -L 1       # CI on the merge commit: success
pnpm --dir studio install --frozen-lockfile
pnpm --dir studio typecheck && pnpm --dir studio test

# E3 Last read-only checks (minutes before the deploy)
#   Cloudflare MCP: GET /zones/6dcb0f3a603426f1596478f6410a0e8b/dns_records?name=studio.cimelia.pl  → must be []
pnpm --dir studio exec wrangler deployments status                # must still be d6afd581
pnpm --dir studio exec wrangler d1 migrations list cimelia-inventory --remote   # "No migrations to apply!"

# E4 [yes: deploy] Build, upload the version and deploy it in one step (wrangler deploy also attaches the
#    custom domains and sets the subdomain flags; a bare `versions upload` + `versions deploy` would not
#    attach studio, because routes and domains go through `wrangler triggers deploy`)
pnpm --dir studio run deploy
jq '{vars,routes,workers_dev,preview_urls}' studio/build/server/wrangler.json   # same values as §2
pnpm --dir studio exec wrangler deployments status                # note the new version id = B's rollback target
```

No `db:migrate:remote`: there is nothing to apply.

### Smoke rows (after E4). `H` = each of `https://studio.cimelia.pl` and `https://inventory.cimelia.pl`

Do not resolve `studio.cimelia.pl` through a local resolver before E4. The zone's negative TTL is 1800 s (SOA), so an early NXDOMAIN can be cached for up to 30 minutes. If DA1 fails on DNS alone, ask the authoritative server (`dig studio.cimelia.pl @randall.ns.cloudflare.com`), or use `curl --resolve`.

| Row | Who | Command / check | Pass |
|---|---|---|---|
| DA1 | agent | `dig +short studio.cimelia.pl` and `curl -sSI https://studio.cimelia.pl/` (curl checks the certificate by default) | resolves; 302 to `/login`; no TLS error |
| DA2 | agent | `curl -s https://studio.cimelia.pl/login \| grep -o '<title>[^<]*'` | 200, "Sign in · Cimelia Studio" |
| DA3 | agent | `curl -sI https://inventory.cimelia.pl/` and `/login` | 302, then 200 |
| DA4 | agent | `curl -s $H/.well-known/oauth-authorization-server/api/auth \| jq -r .issuer` | `https://inventory.cimelia.pl/api/auth` on both |
| DA5 | agent | `curl -s $H/.well-known/oauth-protected-resource/mcp \| jq -r .resource` | `https://inventory.cimelia.pl/mcp` on both |
| DA6 | agent | `curl -si -X POST $H/mcp -H 'Content-Type: application/json' -d '{}'` | 401, `WWW-Authenticate` names the inventory `resource_metadata` |
| DA7 | agent | bodiless `curl -X POST $H/logout` and `curl -X DELETE $H/mcp` with `--http1.1`, `--http2`, and `/opt/homebrew/opt/curl/bin/curl --http3-only` (the system curl has no HTTP/3) | 302 / 401, never 411 |
| DA8 | agent | `curl -so /dev/null -w '%{http_code}' $H/definitely-not-a-route` | 404 |
| DA9 | agent | `curl -s -o /dev/null -w '%{http_code}' -X POST $H/api/auth/sign-in/email -H 'Origin: https://www.cimelia.pl' -H 'Content-Type: application/json' -d '{"email":"nobody@example.invalid","password":"not-a-real-password"}'` (made-up values; no real account) | 403 on both |
| DA10 | **user** | Sign in on studio in a browser. Settings shows `https://inventory.cimelia.pl/mcp`. DevTools: the session cookie's domain is `studio.cimelia.pl` (host-only, no `Domain`) | as stated |
| DA11 | **chief** | The existing Claude Code connector on inventory runs `list_locations` | works |
| DA12 | agent | `pnpm --dir studio exec wrangler tail cimelia-inventory --format json` for 2 minutes | no exceptions; requests seen on both hosts; no unexpected 403/411/5xx |
| DA13 | agent | Main proof: built `preview_urls: false` (§2). Extra, read-only: Cloudflare MCP `GET /accounts/{acct}/workers/scripts/cimelia-inventory/subdomain` | `previews_enabled: false` (today `true`) |
| DA14 | agent, then **user** | Agent: `curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Origin: https://www.cimelia.pl' $H/locations` with no cookie → 403 on both. User, signed in on studio: create a location and make a design autosave; DevTools shows no 403 | 403 for curl; the user's writes work |

Body-limit rule: this deploy changes `workers/app.ts`, so DA7 is the required 411 check on HTTP/1.1, 2 and 3. Report each row as pass, fail or not run.

### Rollback

- **Command** (needs the user's yes, unless the brief allows it in advance):
  `pnpm --dir studio exec wrangler rollback d6afd581-27ea-475d-b33a-e42e2f5aacf4`
- **The target is `d6afd581`** (release 1, live now), **not** `79c8ec4d`. `79c8ec4d` was release 1's own rollback target. Going back that far would also undo release 1.
- **Trigger:** any of these:
  - DA1–DA9 fail on **inventory**, or DA3 regresses (inventory must not change);
  - DA11 fails (existing MCP broken);
  - DA12 shows uncaught exceptions or a run of 5xx (S7: a bad host var turns every request into a 500);
  - DA14 shows the user's own writes getting 403 (U19 wrong).
- **Studio-only failures** do not hurt current users and do not force a rollback: DA1 certificate or DNS still pending, or a studio-only sign-in issue. Report them and decide with the user.
- **What stays after a rollback:**
  - `studio.cimelia.pl` stays attached and serves the old code. Sign-in there fails, because studio is not trusted in the old code.
  - Preview URLs stay off.
  - Check the vars with `wrangler deployments status` and the API (U13).
  - Detaching studio is a separate production action.

## 7. Risks

1. **Certificate issuance time: low.**
   - The active Universal SSL certificate already covers `*.cimelia.pl`, so studio has a valid edge certificate as soon as the DNS record exists.
   - The custom domain will probably also order its own certificate, as inventory's did (Google CA). It is not needed for TLS to work.
   - The real wait is DNS: the record is created at once, but an NXDOMAIN cached in a resolver can last up to 30 minutes (SOA negative TTL 1800 s). See the DA1 note.
   - With no CAA records, nothing blocks issuance.
2. **Better Auth trusted origins on studio.**
   - `AUTH_EXTRA_ORIGINS` = studio only. Exact https origin, no wildcard, so `*.cimelia.pl`, apex and www stay untrusted (T7/T8 probed, DA9 checks production).
   - `baseURL` stays inventory, so any **absolute** URL Better Auth builds points at inventory, for example in OAuth flows.
   - Email sign-in, sign-up and sign-out on studio are probed (U1).
   - The OAuth authorize and consent pages are not meant to run on studio in A.
3. **Cookies on studio while `BETTER_AUTH_URL` is inventory.**
   - Cookies are host-only on studio: `__Secure-`, Secure, HttpOnly, `SameSite=Lax`, no `Domain` (U3 probed; DA10 checks production).
   - Sessions do not cross hosts: the user signs in once on studio. A session on each host is independent.
   - The same-origin write check (§3.14) compares each request with its own origin. So studio pages write to studio and inventory pages to inventory. A page on one host cannot post to the other.
   - If production rewrites the scheme or host in a way U19 did not expect, the user's own writes get 403. DA14 catches this, and the response is a rollback.
4. **MCP discovery on studio.**
   - Studio's metadata names the inventory issuer and resource (U4; DA4/DA5).
   - A client pointed at `https://studio.cimelia.pl/mcp` would find a `resource` that does not match its URL, and a spec-following client refuses it (U8).
   - So: **do not add an MCP connector on studio in A.** Settings shows the inventory URL on both hosts (AC9).
   - Existing connectors on inventory are not affected (DA11).
5. **Preview URLs change today.** They go from on to off. Anything relying on per-version `*.workers.dev` preview hosts stops working. Nothing in this repo uses them. The plain `workers.dev` host stays on: it serves the app, but sign-in fails there (S8).
6. **Non-TTY DNS override** (§3). Mitigated by the E3 re-check.
7. **New in production with A:**
   - the same-origin 403 on cross-origin writes;
   - the `safeNext` fix and the `next` fix;
   - the autosave backoff.
   - All passed local smoke L9/L10. DA14 is the production check.

## 8. Not checked / follow-ups

- CI on the A commit: possible only after the push (E1).
- Plan step 4.9 is not done: `docs/deploy/auto-deploy.md` §7 does not show `"preview_urls": false` for Deploy A, and it says "DA1–DA12" where the plan now has DA1–DA14. Auto-deploy is not applied, so this does not block A. It is a docs edit for the deployer in step 4.9, on request.
- The wrangler TTY prompt for existing domains (U12) does not apply: no studio record or domain exists, and the run has no TTY.

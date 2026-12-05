# Studio staging setup, Y3, Y4 and Y5 (2026-12-04)

Plan: `docs/plans/studio-staging.md` rev 5, §9 and App. A6 (step 0f). Run by `deployer`, phase execute.

**Yes, as quoted in the chief's brief:** "Yes Y3" (D1 create, `--location eeur --no-update-config`), "Yes Y4" (R2 create, `--location eeur --no-update-config`). `--location eeur` on Y3 answers plan Q10 (chief decision, matches production EEUR).

**Pre-conditions (A6):** `wrangler --version` = 4.170.0, no install started. `CLOUDFLARE_ENV` unset. `wrangler whoami`: one account (DESIGN4PRO, `6cfdf3b5143cddc631383a4c14736c3a`).

Note: the `studio` working tree has unrelated uncommitted designer changes; `wrangler.jsonc` itself is clean before and after.

## Y-rows

| Row | Action | Command | Result | Ids | Time UTC |
|---|---|---|---|---|---|
| Y3 pre | D1 name free (read-only) | `pnpm --dir studio exec wrangler d1 info cimelia-studio-staging` | pass: exit 1, "Couldn't find a D1 DB with name or binding 'cimelia-studio-staging' in your config or the API." | none | 11:31:43 |
| Y3 | Create staging D1 | `pnpm --dir studio exec wrangler d1 create cimelia-studio-staging --location eeur --no-update-config` | pass: exit 0, "Successfully created DB 'cimelia-studio-staging' in region EEUR", no prompt | `database_id` `7861f049-6500-4fa8-a74d-4dff53240fa7` | 11:31:51 to 11:31:53 |
| Y4 pre | R2 name free (read-only) | `pnpm --dir studio exec wrangler r2 bucket info cimelia-studio-staging-images` | pass: "The specified bucket does not exist. [code: 10006]" | none | 11:31:56 |
| Y4 | Create staging R2 | `pnpm --dir studio exec wrangler r2 bucket create cimelia-studio-staging-images --location eeur --no-update-config` | pass: exit 0, "Created bucket 'cimelia-studio-staging-images' with location hint EEUR and default storage class of Standard.", no prompt | bucket `cimelia-studio-staging-images` | 11:31:58 to 11:32:01 |
| Post 1 | `wrangler.jsonc` untouched | `git -C studio diff --stat -- wrangler.jsonc`; `git -C studio status --short wrangler.jsonc` | pass: both empty | none | 11:32 |
| Post 2 | D1 state (read-only) | `pnpm --dir studio exec wrangler d1 info cimelia-studio-staging --json` | pass: `running_in_region` EEUR, `num_tables` 0, `jurisdiction` null, read replication disabled, created 2026-12-04T11:31:53.065Z | uuid `7861f049-6500-4fa8-a74d-4dff53240fa7` | 11:32 |
| Post 3 | R2 state (read-only) | `pnpm --dir studio exec wrangler r2 bucket info cimelia-studio-staging-images` | pass: location EEUR, storage class Standard, 0 objects, created 2026-12-04T11:32:00.875Z | bucket `cimelia-studio-staging-images` | 11:32 |

## For step 1 (wrangler.jsonc staging env, not done here)

- D1: binding `DB`, `database_name` `cimelia-studio-staging`, `database_id` `7861f049-6500-4fa8-a74d-4dff53240fa7`, `migrations_dir` `migrations`. Do not use the printed binding name `cimelia_studio_staging`.
- R2: binding `IMAGES`, `bucket_name` `cimelia-studio-staging-images`. Do not use the printed binding name.

## Undo (each needs its own yes)

- D1, while empty: `pnpm --dir studio exec wrangler d1 delete cimelia-studio-staging`.
- R2, while empty: `pnpm --dir studio exec wrangler r2 bucket delete cimelia-studio-staging-images`.

Production (`cimelia-inventory` D1, `cimelia-inventory-images` R2, Worker) was not touched. No other state changes, no commits, no push.

## Y5, Cloudflare Access (API, run by `deployer`)

**Yes, as quoted in the chief's brief** (the user's reply to the request to do Y5 in the dashboard): "Masz połączenie z Cloudflare, więc wszystko skonfiguruj za mnie. Dlaczego ja mam coś robić?" Taken as the yes for Y5 only. Done through the Cloudflare API (MCP `execute`), account `6cfdf3b5143cddc631383a4c14736c3a`, not in the dashboard as App. A6 originally described. App names, policies, paths and order follow A6.

| Row | Action | Call | Result | Ids | Time UTC |
|---|---|---|---|---|---|
| Y5 pre | Access apps, IdPs, org (read-only) | `GET /access/apps?per_page=100`, `GET /access/identity_providers`, `GET /access/organizations` | pass: 24 apps, none on any `cimelia.pl` host; one IdP, type `onetimepin`; org `auth_domain` `design4pro.cloudflareaccess.com` (Cloudflare-hosted, **not a custom Access domain**) | OTP IdP `770f1b83-06ac-4efa-b1d1-c9dfac06cdce` | about 11:34 |
| Y5 pre | Policy email source (read-only) | `GET /user`, `GET /accounts/{id}/members` | pass: one account member, same email as `/user`. Used in the policy; not written here | none | about 11:34 |
| Y5 A | Create app "Studio staging" | `POST /access/apps`, `type` `self_hosted` | pass: destination `preview-studio.cimelia.pl` (all paths), `session_duration` 24h, `allowed_idps` OTP only, `auto_redirect_to_identity` true, no `oauth_configuration` (Managed OAuth off), no `cors_headers`. Policy "Studio staging owner": allow, include one email (the user's), no exclude or require | app `bd478b4b-76e5-4e50-8aed-ce0d403c56da`, policy `7c4f4542-7867-4c3b-912b-7ee342d81968`, **AUD** `d9f2f2aefdc4dbfcc4cf418c7943038f6cf4338bb87e21f03a881965107d8054` | about 11:35 |
| Y5 B | Create app "Studio staging machine paths" (after A succeeded) | `POST /access/apps`, `type` `self_hosted` | pass: destinations `preview-studio.cimelia.pl/` + `mcp`, `.well-known`, `api/auth/oauth2/token`, `api/auth/oauth2/register`, `api/auth/oauth2/revoke`, `api/auth/jwks`, `robots.txt` (Q4b default kept); no `oauth_configuration`. Policy "Bypass MCP client paths": bypass, include everyone, no other policy. API defaults left: session 24h, all IdPs, no auto-redirect (no effect on a bypass app) | app `8d09327e-464c-4721-bf06-99c867ebc989`, policy `2ce7c47a-408d-4dfd-9598-547827c6cb00`; its AUD (`72f1ff69…`) is not used | about 11:36 |
| Y5 C | URL normalization, zone `cimelia.pl` (read-only) | `GET /zones/6dcb0f3a603426f1596478f6410a0e8b/url_normalization` | `type` `cloudflare`, `scope` `incoming`: normalize incoming URLs on, normalize URLs to origin off. Matches P45. Not changed | none | about 11:36 |
| Y5 verify | Apps list (read-only) | `GET /access/apps?per_page=100` | pass: 26 apps (24 + 2). Only the two above name a `cimelia.pl` host, both on `preview-studio.cimelia.pl`. None touches `studio.cimelia.pl`, `inventory.cimelia.pl` or any other host | as above | about 11:36 |
| Y5 verify | Host probe (read-only) | `curl -sI https://preview-studio.cimelia.pl/` and `/mcp`; `dig +short preview-studio.cimelia.pl` | expected failure: curl exit 6 (could not resolve host) on both, `dig` empty. There is no DNS record or Worker yet (Y14). Access behaviour is checked at AD1 to AD4 | none | 11:36:59 |

**For step 1:** `env.staging.vars.ACCESS_TEAM_DOMAIN` = `design4pro.cloudflareaccess.com` (not a custom domain, so the §3.3 regex stays as it is); `ACCESS_AUD` = `d9f2f2aefdc4dbfcc4cf418c7943038f6cf4338bb87e21f03a881965107d8054` (an identifier, not a secret, P41). `ACCESS_BYPASS_PATHS` must equal app B's seven paths (T9).

**Undo (needs its own yes):** delete app B first, then app A (`DELETE /accounts/{id}/access/apps/<id>`), so the host never has a Bypass app without its Allow app.

Y5 made no zone, DNS, Worker, token or setting changes. No commits.

## Y1, `develop` branch on GitHub (run by `deployer`)

**Yes, as quoted in the chief's brief:** "Yes Y1", the answer to "Create the develop branch from main 959860b now (step Y1)?". Covers only the push below.

| Row | Action | Command | Result | Time UTC |
|---|---|---|---|---|
| Y1 pre | Fetch, main SHA, develop absent (read-only) | `git -C studio fetch origin`; `git rev-parse origin/main`; `git ls-remote --heads origin develop` | pass: origin `github.com/design4pro/studio.cimelia.pl`; `origin/main` = `959860b61d38b2bc786d4f777b4ede59c4bd4bad`; `develop` ls-remote empty | about 13:31 |
| Y1 | Create `develop` | `git -C studio push origin 959860b61d38b2bc786d4f777b4ede59c4bd4bad:refs/heads/develop` | pass: exit 0, `* [new branch] 959860b61d38b2bc786d4f777b4ede59c4bd4bad -> develop` | 13:31 |
| Y1 verify | Read back (read-only) | `git ls-remote --heads origin develop`; `gh api repos/design4pro/studio.cimelia.pl/branches/develop` | pass: `959860b61d38b2bc786d4f777b4ede59c4bd4bad refs/heads/develop`; API `sha` same, `protected` false | 13:31:30 |

**Undo (needs its own yes):** `git -C studio push origin --delete develop`.

Y1 made no ruleset, environment, secret, settings or Cloudflare changes, and no other push.

## Y2, rulesets for `develop` and `main` (POSTs run by the **user**; read-backs by `deployer`)

**How the writes ran:** the chief passed the user's "Yes Y2" to the deployer. The deployer declined it because an agent passed it on, not the user, and ran only the read-only pre-reads. The **user then ran both POSTs in their own terminal** and the chief passed on the ids. The deployer made no write to GitHub for this row.

| Row | Action | Command | Result | Ids | Time UTC |
|---|---|---|---|---|---|
| Y2 pre | Identity, rulesets, auto-merge, branches (read-only, deployer) | `gh api user --jq .login`; `gh api repos/R/rulesets`; `gh api repos/R --jq .allow_auto_merge`; `gh api repos/R/branches --jq '[.[].name]'` | pass: `rafalwolak`; `[]`; `false`; holds `develop` (and `main`, 5 feature branches). Wrangler/account check skipped: GitHub-only row | none | about 13:33 |
| Y2 | Create ruleset `develop` (user) | `gh api -X POST repos/R/rulesets --input docs/deploy/staging-setup/ruleset-develop.json --jq .id` | id printed in the user's terminal | `28750298` | about 13:34 (user) |
| Y2 | Create ruleset `main` (user) | the same with `ruleset-main.json` | id printed in the user's terminal | `28750310` | about 13:34 (user) |
| Y2 verify | Ruleset bodies (read-only) | `gh api repos/R/rulesets/<id> --jq '{name,target,enforcement,bypass_actors,conditions,rules}'`, `jq -S` on both sides, `diff` | pass with three server-added defaults (below): every field of each committed body is present and equal; after removing those three keys, both read-backs are identical to their bodies. No other difference. Both `enforcement` `active`, `bypass_actors` `[]` | 28750298, 28750310 | 13:34:30 |
| Y2 verify | Effective branch rules (read-only) | `gh api repos/R/rules/branches/develop --jq '[.[].type]\|sort'`; the same for `main` | pass: develop `["deletion","non_fast_forward","pull_request","required_status_checks"]` (4); main `["deletion","non_fast_forward","pull_request"]` (3) | none | 13:34:30 |
| Y2 verify | Auto-merge (read-only) | `gh api repos/R --jq .allow_auto_merge` | pass: `false` (unchanged) | none | 13:34:30 |

**Server-added defaults** in each `pull_request` rule (not in our bodies): `dismissal_restriction` `{"enabled":false,"allowed_actors":[]}`, `required_reviewers` `[]`, `require_extra_approval_for_unattributed_changes` `true`.

**Open after-deploy check, Y10 (owner: deployer; result pending):** `require_extra_approval_for_unattributed_changes: true` is not documented. If it blocks the first PR merge into `develop` at Y10, turning it off is a `PUT repos/R/rulesets/28750298` (and 28750310 for `main` if needed) that **needs its own yes**. Record the result here at Y10. **Y10 (2026-12-04):** PR #8 merged into `develop` at 20:52:05Z, so the `develop` ruleset did not block that merge. The `main` side stays open for Y12; see the Y10 section.

**Undo (each needs its own yes):** `gh api -X DELETE repos/design4pro/studio.cimelia.pl/rulesets/28750298` (develop), `gh api -X DELETE repos/design4pro/studio.cimelia.pl/rulesets/28750310` (main).

Y2 made no environment, secret, settings, push or Cloudflare changes, and no commits.

## Y6, staging auth secret (run by the **user**; read-backs by `deployer`)

**Who and why:** the deployer declines a yes that an agent passes on, so the **user ran Y6 in their own terminal**, from the worktree `.worktrees/studio-staging`: `env -u CLOUDFLARE_ACCOUNT_ID -u CLOUDFLARE_API_BASE_URL -u WRANGLER_CACHE_DIR bash e2e/staging/setup/secret-pipe.sh auth-secret staging`. Before the run (per the chief): `wrangler whoami` listed one account (DESIGN4PRO `6cfdf3b5143cddc631383a4c14736c3a`); no `wrangler.json` or `wrangler.toml` in the worktree; the security auditor judged Y6 safe. The deployer made no write to Cloudflare or GitHub for this row.

**Output (as reported by the chief):** `ok start`, `ok source-check`, `ok whoami`, `ok pre-secret`, `ok put`, `ok readback`. Wrangler places the put at 13:41:51Z to 13:41:52Z.

**Mode 644 note:** `e2e/staging/setup/secret-pipe.sh` is mode `-rw-r--r--` (re-read by the deployer). The user's first try, the runbook form without `bash`, failed with "Permission denied" and ran nothing. The runbook command assumes an executable file; the fix (`chmod +x` committed, or the runbook adds `bash`) is pending. **Superseded (later, A8 rev 7.5):** the script is now mode 755 with shebang `#!/bin/bash -p` and refuses with `fail start other` when started through `bash`. Call it directly, `e2e/staging/setup/secret-pipe.sh <mode> <env>`; the `bash …` form above is a record of the Y6 run only, not a command to reuse.

| Row | Check | Command / call | Result | Time UTC |
|---|---|---|---|---|
| Y6 rb (a) | Staging Worker exists in `6cfdf3b5…` | `env -u CLOUDFLARE_ENV -u CLOUDFLARE_ACCOUNT_ID ./node_modules/.bin/wrangler deployments list --env staging --env-file /dev/null --config wrangler.jsonc`; MCP `GET …/workers/scripts/cimelia-inventory-staging/deployments` | pass: two deployments. `9698309d-7f2d-4683-a323-3c8104456a42` (13:41:51Z, "Automatic deployment on upload", version `3b4159a1-89cb-4714-a2cd-c1c3f71ca56b`), then `6e351c0b-2d56-4edc-8147-e5b7c8e5e33b` (13:41:52Z, source "Secret Change", version `229154dd-e775-48ef-845f-2376389f5917`, 100%). Settings: only binding `BETTER_AUTH_SECRET` (`secret_text`), `compatibility_date` empty (draft stub) | about 13:50 |
| Y6 rb (b) | Secret list shape | `… secret list --env staging --format json --env-file /dev/null --config wrangler.jsonc` (values never printed; only keys and types kept) | pass: JSON array of length 1; element `{name: string "BETTER_AUTH_SECRET", type: string "secret_text"}`, no other keys | about 13:50 |
| Y6 rb (c) | Production unchanged | MCP `GET …/workers/scripts/cimelia-inventory/deployments`, `/secrets` | pass: current deployment `ff01254b-f961-4afa-8fdf-e906197be21d` (08:26:09Z), version `b15d0558-1af3-42e0-bca7-6adf471f490a` 100%, equal to `2026-12-04-studio-deploy-b.md`; no newer deployment. Secret names: exactly `BETTER_AUTH_SECRET` (`secret_text`), unchanged | about 13:50 |
| Y6 rb (d) | No route or domain on staging yet (Y14) | MCP `GET …/workers/domains?service=cimelia-inventory-staging`, `?hostname=preview-studio.cimelia.pl`, `GET /zones/6dcb0f3a…/workers/routes`, `GET …/scripts/cimelia-inventory-staging/subdomain` | pass: no domains, no zone routes (`[]`), workers.dev subdomain `{enabled: false, previews_enabled: false}`. Production domains still exactly `inventory.cimelia.pl`, `studio.cimelia.pl`; prod subdomain `{enabled: true, previews_enabled: false}` | about 13:50 |
| Y6 rb (3) | One account | MCP `GET /accounts` | pass: one account, DESIGN4PRO `6cfdf3b5143cddc631383a4c14736c3a` | about 13:50 |

Note for Y14 pre-reads (App. A7 Y14 step 1): `…/cimelia-inventory-staging/subdomain` now exists, with `enabled: false`.

**Undo (each needs its own yes):** secret only: `env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler secret delete BETTER_AUTH_SECRET --env staging --env-file /dev/null`; the whole stub Worker: `env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler delete --env staging --env-file /dev/null`. A rerun of `secret-pipe.sh auth-secret staging` is a rotation, not an undo.

Y6 changed nothing in production, GitHub, DNS, D1 or R2.

## Y14, staging custom domain (run by the **chief**; record by `deployer`)

**Who and why:** the deployer declines a yes that an agent passes on, so the **chief ran the write itself** through the Cloudflare MCP. **Yes, as quoted in the chief's brief:** the user's own message to the chief, "ty masz dostęp do Cloudflare, dodaj to sam" ("you have access to Cloudflare, add it yourself"), about 13:45. The deployer made no write to Cloudflare or GitHub for this row and ran no remote command; the facts below are as reported by the chief.

| Row | Action | Call | Result | Ids | Time UTC |
|---|---|---|---|---|---|
| Y14 pre | Pre-reads (A7 Y14 step 1) | not reported in the brief | not recorded here. Y6 rb (d) above, about 13:50, read: no domain or zone route for the staging Worker, staging subdomain `{enabled: false, previews_enabled: false}` | none | none |
| Y14 step 2 | P51 no-op subdomain probe | not run (not reported) | none | none | none |
| Y14 step 3 | Add custom domain (chief) | MCP `PUT /accounts/{a}/workers/domains`: `hostname` `preview-studio.cimelia.pl`, `service` `cimelia-inventory-staging`, `zone_id` `6dcb0f3a603426f1596478f6410a0e8b` (`cimelia.pl`), `environment` `production` | pass: `enabled` true, `previews_enabled` false | domain `0901aec3cfcd61545345f421140808dac0bad598`, `cert_id` `1e676ecb-435f-4e01-bc89-0f00d4c9661b` | about 13:45 |
| Y14 step 4 | Staging `workers.dev` off | not run: the read-back below already shows `{enabled: false, previews_enabled: false}`, the target state | none | none | none |
| Y14 rb (a) | Workers domains (read-only, chief) | MCP `GET …/workers/domains` | pass: `preview-studio.cimelia.pl` is the only domain on `cimelia-inventory-staging`. `cimelia-inventory` still has exactly `inventory.cimelia.pl` and `studio.cimelia.pl`, both enabled, previews off | as above | after 13:45 |
| Y14 rb (b) | DNS (read-only, chief) | MCP `GET /zones/6dcb0f3a…/dns_records?name=preview-studio.cimelia.pl` | pass: one record, `AAAA preview-studio.cimelia.pl 100::`, proxied | none | after 13:45 |
| Y14 rb (c) | Subdomains (read-only, chief) | MCP `GET …/scripts/<name>/subdomain` | pass: staging `{enabled: false, previews_enabled: false}`; production `{enabled: true, previews_enabled: false}`, unchanged | none | after 13:45 |
| Y14 rb (d) | Staging host (read-only, chief) | `curl -sI https://preview-studio.cimelia.pl/` | pass: 302 to `design4pro.cloudflareaccess.com/cdn-cgi/access/login/preview-studio.cimelia.pl` (AD1 early: the stub Worker is behind Access) | none | after 13:45 |
| Y14 rb (e) | Production host (read-only, chief) | `curl -sI https://studio.cimelia.pl/` | pass: 302 to `/login`, production unaffected | none | after 13:45 |

**Differences from App. A7 Y14:** the PUT body carried `environment` `production` (not in the A7 body); steps 2 and 4 did not run; the step 1 pre-reads were not reported.

**Undo (needs its own yes):** `DELETE /accounts/{a}/workers/domains/0901aec3cfcd61545345f421140808dac0bad598`.

Y14 made no change to production's Worker, domains or subdomain, D1, R2, Access apps or GitHub. No commits.

## Y9 part 1, GitHub environments and workflow permissions (run by the **chief**; record by `deployer`)

**Who and why:** the deployer declines a yes that an agent passes on, so the **chief ran the calls himself** with `gh`, as the user `rafalwolak`. **Yes, as quoted in the chief's brief:** the user's own message to the chief, "Yes Y9". The deployer made no write to GitHub or Cloudflare for this row and ran no remote command; the facts below are as reported by the chief. `R` = `design4pro/studio.cimelia.pl`.

| Row | Action | Call | Result | Time UTC |
|---|---|---|---|---|
| Y9 env (1st try) | Create `staging` with the A7 body | `gh api -X PUT repos/R/environments/staging --input docs/deploy/staging-setup/env.json` (then `wait_timer` 0, `prevent_self_review` false, `reviewers` `[]`, branch policy) | **refused, 422:** "Failed to create the environment protection rule. Please ensure the billing plan supports the required reviewers protection rule." Org plan `team`, repo private: `reviewers`, `prevent_self_review` and `wait_timer` are refused. The call still created `staging`, with `deployment_branch_policy: null` | 2026-12-04 |
| Y9 env | Environments, branch-policy-only body | `gh api -X PUT repos/R/environments/<e>` with `{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}`, for `staging` and `production` | pass | 2026-12-04 |
| Y9 policies | Branch policies | `gh api -X POST repos/R/environments/staging/deployment-branch-policies -f name=develop -f type=branch`; the same for `production` with `name=main` | pass | 2026-12-04 |
| Y9 secrets | Account id per environment | `gh secret set CLOUDFLARE_ACCOUNT_ID --env <e> --repo R` (the account id from SL, an identifier), for both | pass | 2026-12-04 |
| Y9 var | Release merger | `gh api -X POST repos/R/environments/production/variables -f name=RELEASE_MERGER -f value=rafalwolak` | pass | 2026-12-04 |
| Y9 wf (1st try) | Workflow permissions | `gh api -X PUT repos/R/actions/permissions/workflow -f default_workflow_permissions=read -F can_approve_pull_request_reviews=true` | **refused, 409:** "The organization does not allow GitHub Actions to create or approve pull requests" (the P55 case). The **user** ticked the org setting and said "Done, ticked" | 2026-12-04 |
| Y9 wf | Workflow permissions, repeat | the same call | pass | 2026-12-04 |
| Y9 rb (a) | Environments (read-only, chief) | `gh api repos/R/environments` | pass: `staging` and `production` each have `protection_rules` `[branch_policy]` only, `custom_branch_policies` true, `protected_branches` false | 2026-12-04 |
| Y9 rb (b) | Branch policies (read-only, chief) | `…/environments/<e>/deployment-branch-policies` | pass: exactly `[develop/branch]` (staging) and `[main/branch]` (production) | 2026-12-04 |
| Y9 rb (c) | Secrets (read-only, chief) | `gh secret list --env <e>` | pass: each `["CLOUDFLARE_ACCOUNT_ID"]` | 2026-12-04 |
| Y9 rb (d) | Variables (read-only, chief) | `…/environments/<e>/variables` | pass: production `[RELEASE_MERGER=rafalwolak]`; staging none | 2026-12-04 |
| Y9 rb (e) | Workflow permissions (read-only, chief) | `gh api repos/R/actions/permissions/workflow` | pass: `{"default_workflow_permissions":"read","can_approve_pull_request_reviews":true}` | 2026-12-04 |
| Y9 rb (f) | Actions permissions (read-only, chief) | `gh api repos/R/actions/permissions` | unchanged, as expected for part 1: `{"enabled":true,"allowed_actions":"all","sha_pinning_required":false}` | 2026-12-04 |

**Deviation from App. A7 Y9:** the environment body is branch-policy only. `env.json` now holds `{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}`; `wait_timer`, `prevent_self_review` and `reviewers` are gone because the `team` plan on a private repo refuses them. So the environments have no required reviewers or wait timer; the gate is the branch policy alone. The plan files are not updated here (the planner does that).

**Y9 part 2:** done 2026-12-04, about 20:33Z, run by the chief; see the Y9 part 2 section below.

**Undo (each needs its own yes):** `gh api -X DELETE repos/R/environments/<e>`; the workflow setting back with `-F can_approve_pull_request_reviews=false`; the org setting is the user's.

Y9 part 1 made no Cloudflare, ruleset, push or allowed-actions change, and no commits.

## Y8 and Y8b, Cloudflare deploy tokens in the GitHub environments (run by the **chief**; record by `deployer`)

**Who and why:** the deployer declines a yes that an agent passes on, so the **chief ran Y8 and Y8b himself**, on the user's direct yes in chat (2026-12-04). The deployer made no write to Cloudflare or GitHub for this row and ran no remote command; the facts below are as reported by the chief.

**Token creation (dashboard, chief in Chrome):** a 1Password overlay blocked the agent browser at the Copy step, so the **user pressed Copy**.

| Token | Permissions | Zone | IP filter | Expires |
|---|---|---|---|---|
| `studio-staging-deploy` | Individual Workers Editor on `cimelia-inventory-staging`, plus account D1 Write | none | none | 2027-12-04 |
| `studio-production-deploy` | Individual Workers Editor on `cimelia-inventory`, plus account D1 Write | none | none | 2027-12-04 |

| Row | Action | Command / call | Result | Time UTC |
|---|---|---|---|---|
| Y8 staging (1st try) | Store the staging token | `e2e/staging/setup/secret-pipe.sh cf-token staging` | **fail:** `fail cross-production other`. Nothing was stored; the clipboard was cleared | 2026-12-04 |
| P30-live | Read-only live probe | `e2e/staging/probes/p30-live-cross.sh` | A Worker-scoped token on the other Worker gets HTTP 403. wrangler 4.170.0 prints "A request to the Cloudflare API (…/workers/scripts/<W>/deployments) failed." and "No access to the specified resource." with no code. First live test of P30; recorded in `e2e/staging/probes/RESULTS-T6.md` (P30-live) | 2026-12-04 |
| Fix | 403 rule in `classify` | tester: two-line rule mapping that 403 output to `auth-refused` | Verifier PASS; security-auditor SAFE; T10 2940/0, P48 34/34, P48c 19/19 on the final script | 2026-12-04 |
| Roll | Staging token rolled before the real store | dashboard, on the security auditor's advice | done | 2026-12-04 |
| Y8 + Y8b staging | Store the staging token | `… secret-pipe.sh cf-token staging` | pass: all 10 steps `ok`, including `ok cross-production` (class `auth-refused`, through the 403 rule). Staging env secrets: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` (updated 2026-12-04T20:22:52Z) | 20:22:52 |
| Y8 + Y8b production | Store the production token | `… secret-pipe.sh cf-token production` | pass: all 10 steps `ok`, including `ok cross-staging`. Production env secrets: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` (updated 2026-12-04T20:24:34Z) | 20:24:34 |

**Open follow-ups:**
- The user clears the clipboard-history entries (owner: user; result pending).
- The security auditor suggests a later read-only negative check of each token, for example `GET /zones` must be empty. **Unverified**; not run (owner: deployer, with its own brief).
- Y8 cannot see extra permissions on a token; the dashboard review of each token's permissions is the check (owner: user).

**Undo (each needs its own yes):** roll or delete the token in the Cloudflare dashboard; `gh secret delete CLOUDFLARE_API_TOKEN --env <e> --repo R`.

**Next, unchanged:** Y9 part 2 (right before the Y10 PR), then Y10, Y10b, Y11, Y12.

Y8 and Y8b made no change to the Workers, domains, D1, R2, Access apps, rulesets or allowed actions, and no commits or push.

## Y9 part 2, allowed actions and SHA pinning (run by the **chief**; record by `deployer`)

**Who and why:** the deployer declines a yes that an agent passes on, so the **chief ran the calls himself** with `gh`. **Yes, as quoted in the chief's brief:** the user's own message to the chief, "Yes Y9 part 2". The deployer made no write to GitHub or Cloudflare for this row and ran no remote command; the facts below are as reported by the chief. `R` = `design4pro/studio.cimelia.pl`.

| Row | Action | Command / call | Result | Time UTC |
|---|---|---|---|---|
| Y9p2 pre (a) | Match read, staging worktree `.github` (read-only) | `grep -rhoE 'uses: *[^ #]+' … \| sort -u`, split as in the runbook row | pass: non-`actions/` entry exactly `pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115`; `actions/*` entries `checkout@3d3c42e…`, `download-artifact@9000827…`, `setup-node@8fccf15…`, `upload-artifact@cf430e0…`; local entries `./.github/actions/deploy-target`, `./.github/workflows/ci.yml` | about 20:33 |
| Y9p2 pre (b) | Open PRs into `develop` or `main` (read-only) | `gh api repos/R/pulls --jq '[…select(.base.ref=="develop" or .base.ref=="main")…]'` | pass: `[]`, so no PR left with tag pins | about 20:33 |
| Y9p2 pre (c) | T8 | `test/deploy-workflow.test.ts` | pass: 190/190 | about 20:33 |
| Y9p2 (1) | Actions policy | `gh api -X PUT repos/R/actions/permissions -F enabled=true -f allowed_actions=selected -F sha_pinning_required=true` | pass: 204 | about 20:33 |
| Y9p2 (2) | Selected actions | `gh api -X PUT repos/R/actions/permissions/selected-actions --input docs/deploy/staging-setup/selected-actions.json` | pass: 204 | about 20:33 |
| Y9p2 rb (a) | Actions permissions (read-only) | `gh api repos/R/actions/permissions --jq '{enabled, allowed_actions, sha_pinning_required}'` | pass: `{"allowed_actions":"selected","enabled":true,"sha_pinning_required":true}` | about 20:33 |
| Y9p2 rb (b) | Selected actions (read-only) | `gh api repos/R/actions/permissions/selected-actions --jq '{github_owned_allowed, verified_allowed, patterns_allowed}'`, `jq -S` on both sides | pass: identical to `selected-actions.json` | about 20:33 |
| Y9p2 rb (c) | Workflow permissions (read-only) | `gh api repos/R/actions/permissions/workflow` | pass: `{"default_workflow_permissions":"read","can_approve_pull_request_reviews":true}`, unchanged | about 20:33 |

**Open, seen at the Y10 run (owner: deployer; result pending):**
- P56b: whether `patterns_allowed` is enforced on a private repo. **Still unverified after Y10**; see the Y10 section.
- Whether the local action `./.github/actions/deploy-target` loads under the `selected` policy. **Closed at Y10:** it loaded in deploy run 47422924945.

**Undo (needs its own yes):** `gh api -X PUT repos/R/actions/permissions -F enabled=true -f allowed_actions=all -F sha_pinning_required=false` (the selected list is then unused).

**Next:** Y10, Y10b, Y11, Y12.

Y9 part 2 made no Cloudflare, environment, secret, ruleset or push change, and no commits.

## Y10, first staging deploy (merge by the **user**; commit and PR by `implementer`; reads by the chief; record by `deployer`)

**Yes, as quoted in the chief's brief:** the user's own message in chat, "Yes, commit and PR". The user merged the PR. The deployer made no write to GitHub or Cloudflare for this row and ran no remote command; the facts below are as reported by the chief. `R` = `design4pro/studio.cimelia.pl`.

| Row | Action | Command / call | Result | Time UTC |
|---|---|---|---|---|
| Y10 commits | Commit and rebase (implementer) | four commits on `feat/studio-staging`, rebased onto `main` `959860b` | pass: no conflicts; commits `a7031e6`, `521ad21`, `f2965d0`, `8d0a6cd`. After the rebase: typecheck exit 0, tests 2486 passed and 1 skipped, T10 3072/0 | 2026-12-04 |
| Y10 PR | Push and open PR (implementer) | PR R#8 into `develop` | pass: CI run `47421034059` passed under the new Actions settings (`selected` plus SHA pinning) | 2026-12-04 |
| Y10 merge | Merge (**user**) | PR #8 into `develop` | pass: merge commit `82da757` | 20:52:05 |
| Y10 deploy | Deploy run (read-only) | `deploy.yml` run `47422924945` | pass: `check`, `build`, `deploy-staging` success; `deploy-production` skipped; `release-pr` success. `./.github/actions/deploy-target` loaded under the new settings (closes that P39 item). Staging version `a3df2ebf-474f-47e5-93d5-a6f464c4f1ba` | after 20:52 |
| Y10 smoke | Pipeline smoke, https://preview-studio.cimelia.pl | `smoke.mjs` in `deploy-staging` | pass: OAuth AS metadata, protected-resource metadata, `robots.txt` disallow-all; `/`, `/signup`, `/favicon.ico` behind Access | after 20:52 |
| Y10 rb (a) | Staging host, no login (read-only, chief) | `curl -sI https://preview-studio.cimelia.pl/` | pass: 302 to `design4pro.cloudflareaccess.com` | after 20:52 |
| Y10 rb (b) | Production host (read-only, chief) | `curl -sI https://studio.cimelia.pl/` | pass: 302 to `/login`, production unchanged | after 20:52 |
| Y10 rb (c) | Old host (read-only, chief) | `curl -sI https://inventory.cimelia.pl/` | pass: 308 to `studio.cimelia.pl` | after 20:52 |
| Y10 release PR | `release-pr` output (read-only) | PR R#9 "Release: develop to main" | opened. Its `pull_request` CI run `47424116113` ended `action_required` (see below) | after 20:52 |

**P56b:** the run passing shows that the pinned actions are allowed. It does not show that the allow-list blocks any other action, so P56b stays **unverified**.

**Open for Y12 (owner: deployer; result pending):**
- PR #9's CI run `47424116113` has conclusion `action_required`. `github-actions[bot]` created the PR, and a workflow run triggered by such a PR needs a maintainer's approval before it runs. The fork-PR approval endpoint returns 422 on a private repo, so this route is closed. How the run gets approved is still to settle before Y12.
- `require_extra_approval_for_unattributed_changes: true` on the `main` ruleset `28750310` (Y2 note): whether it blocks the release merge. Turning it off is a `PUT` that needs its own yes.

**Undo (each needs its own yes):** staging rollback as in runbook Y13: `(cd studio && env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler rollback 229154dd-e775-48ef-845f-2376389f5917 --env staging --message "<why>" --env-file /dev/null)`. The previous version, `229154dd-e775-48ef-845f-2376389f5917`, comes from the `deploy-staging` log of run `47422924945` (`PREV`, 20:59:15Z, "Previous version (rollback target, code only; D1 is not rolled back)"). It is the Y6 "Secret Change" version of the stub Worker, so a rollback leaves staging on the stub, not on an earlier app. The other undo is a revert PR into `develop`.

**Next:** Y10b (the `main` ruleset's required checks; needs the user's yes, then the chief runs it), Y11 seed (the user), Y12 release.

Y10 deployed only the staging Worker. It made no production, ruleset, environment, secret or Actions-settings change.

## Y10b, `main` ruleset required checks (prepared by `deployer`; PUT run by the **chief**)

**Yes, as quoted in the chief's brief:** "Yes, prepare Y10b". This covers preparation only. The PUT needs the user's separate yes, and the chief runs it.

| Row | Action | Command / call | Result | Time UTC |
|---|---|---|---|---|
| Y10b read | Check runs on `develop` head `82da7576daebaa19190fe6bccace6bd6ae108807` (read-only, chief) | `gh api repos/R/commits/<sha>/check-runs --jq '[.check_runs[]\|{name, app_id: .app.id, conclusion}]'` | `check / check`, `build`, `deploy-staging`, `release-pr`: app 15368, success; `deploy-production`: 15368, skipped; GitGuardian: 46505, success. P15c **verified**: the names match the runbook table | 2026-12-04 |
| Y10b drift (read-only, deployer) | Live `main` ruleset against its committed body | `gh api repos/R/rulesets/28750310 --jq '{name,target,enforcement,bypass_actors,conditions,rules}'`, `jq -S`, `diff` against `ruleset-main.json` | pass, no drift: equal once the three server-added `pull_request` defaults from Y2 are removed (`dismissal_restriction`, `required_reviewers`, `require_extra_approval_for_unattributed_changes: true`) | 2026-12-04 |
| Y10b body (deployer) | Write `docs/deploy/staging-setup/ruleset-main-y10b.json` | `ruleset-main.json`, plus the three server-added `pull_request` defaults as on the live ruleset, plus the `required_status_checks` rule of plan App. L234 (`check / check`, `build`, `deploy-staging`, each `integration_id` 15368, strict off, `do_not_enforce_on_create` false) | pass: `jq -e .` valid; rule types `["deletion","non_fast_forward","pull_request","required_status_checks"]`. The chief checks it before the PUT | 2026-12-04 |
| Y10b PUT | Apply (chief, on the user's "Yes Y10b") | `gh api -X PUT repos/R/rulesets/28750310 --input docs/deploy/staging-setup/ruleset-main-y10b.json` | pass: returned id `28750310` | 2026-12-04 |
| Y10b rb (a) | Read-back (read-only, chief) | `gh api repos/R/rulesets/28750310 --jq '{name,target,enforcement,bypass_actors,conditions,rules}'`, `jq -S`, `diff` against the file | pass: identical, so the three `pull_request` defaults are kept (`require_extra_approval_for_unattributed_changes` still `true`) | 2026-12-04 |
| Y10b rb (b) | Release PR #9 state (read-only, chief) | PR #9 `mergeStateStatus` and required checks | `UNSTABLE`, not `BLOCKED`. Required `check / check`, `build`, `deploy-staging` are SUCCESS on `82da757`. The non-required `pull_request` CI run `47424116113` is still `action_required` | 2026-12-04 |

**Note for the PUT:** the body now also carries the three server-added `pull_request` defaults exactly as on live ruleset 28750310 (`dismissal_restriction` `{"allowed_actors":[],"enabled":false}`, `require_extra_approval_for_unattributed_changes` `true`, `required_reviewers` `[]`). `diff` of the live ruleset against the body (`jq -S` on both sides) shows only the added `required_status_checks` rule (one hunk, 22 lines). The PUT changes nothing else.

**Yes for the PUT, as quoted in the chief's brief:** "Yes Y10b". The deployer made no write to GitHub for this row.

**Undo (needs its own yes):** `gh api -X PUT repos/R/rulesets/28750310 --input docs/deploy/staging-setup/ruleset-main.json` plus the three defaults (the pre-Y10b state).

**Open for Y12 (owner: deployer; result pending):** PR #9's `action_required` run `47424116113` (not required), and whether `require_extra_approval_for_unattributed_changes: true` blocks the release merge.

**Next:** Y11 seed (the user), Y12 release.

## Y11, seed staging with synthetic data (run by the **user**; counts read by the chief; record by `deployer`)

**Who and why:** the seed runs in the user's own signed-in staging session (runbook Y11, appendix "Y11, seed"). The user pasted `e2e/staging-seed.js` into the DevTools console on https://preview-studio.cimelia.pl/. The deployer made no write to GitHub or Cloudflare for this row and ran no remote command; the counts below come from the chief's read-only D1 `SELECT`s on staging DB `cimelia-studio-staging` (`7861f049-6500-4fa8-a74d-4dff53240fa7`).

| Row | Action | Command / call | Result | Time UTC |
|---|---|---|---|---|
| Y11 run 1 | Seed, first paste (**user**) | `staging-seed.js` in the DevTools console | fail: stopped after the 4th bead, "Sample Archived Teal 11/0". The console line was not captured, so the cause is **unknown** | 2026-12-04 |
| Y11 run 1 repro | Full seed locally against the staging build (tester) | `staging-seed.js`, local | pass: 200 for all 8 beads, so the failure did not reproduce | 2026-12-04 |
| Y11 run 2 | Seed, second paste (**user**) | `staging-seed.js` in the DevTools console | pass: reused the 4 beads from run 1 and created the rest. The script archives only beads it created in the same run, so "Sample Archived Teal 11/0" stayed active | 2026-12-04 |
| Y11 fix-up | Archive Teal by hand (**user**) | Studio UI | pass: Teal archived | 2026-12-04 |
| Y11 counts | Row counts on staging D1 (read-only, chief) | `SELECT`s on `cimelia-studio-staging` | pass: see the table below | 2026-12-04 |

| beads | archived | designs | categories | locations | items |
|---|---|---|---|---|---|
| 8 | 2 | 12 (11 Sample plus the user's "Test") | 13 (10 default plus 3 Sample) | 2 | 20 |

These match the seed's targets (8 beads with 2 archived, 10 usage designs plus 1 small design, 3 categories, 2 locations, 20 items), plus the user's own "Test" design and the 10 default categories.

**Run 1 cause, ranked guesses (both untested):** a Cloudflare WAF or rate-limit rule on the staging zone; the Access session expiring mid-run.

**Open follow-ups (owner: implementer or tester, each with its own brief; result pending):**
1. Fix the seed so a rerun archives every archive-flagged bead, including ones it reused (today `toArchive` only collects beads created in the same run).
2. Wrap `post()` in try/catch so a failed request prints the bead name, status, `cf-ray` and the body.
3. AD6 (`search_items` returns `Sample` items only) is not recorded in this brief: **not run** (owner: deployer, with its own brief).

**Undo (needs the user's yes):** delete the rows whose name starts with "Sample". The user's "Test" design and the 10 default categories stay.

**Next:** Y12 release.

Y11 wrote only synthetic rows to the staging D1 (through the app, as the user). It made no production, ruleset, environment, secret or Actions-settings change, and no commits or push.

## Y12, first production deploy through the pipeline (merge by the **user**; watch and checks by `deployer`)

**Yes, as quoted in the chief's brief:** the chief asked "Merge PR #9 into main now?" and the user replied "Merged it". The merge was the user's own action. That yes covers the merge and the deployer's read-only watch and checks below; it does **not** cover a rollback or any other state change. The deployer made no write to GitHub or Cloudflare and ran no wrangler command: only read-only `gh`, `curl`, `dig` and Cloudflare API GETs plus Workers Logs queries (`dry: true`). Preflight: `docs/deploy/y12-preflight.md`. `R` = `design4pro/studio.cimelia.pl`; `P` = https://studio.cimelia.pl; `S` = https://preview-studio.cimelia.pl.

**Verdict: production deployed ok.** Version `39b0907e-7dbd-4bcc-9785-5e32d48bfafd` serves 100%. No check failed.

### Run

| Row | Action | Command / call | Result | Time UTC |
|---|---|---|---|---|
| Y12 merge (B2) | Merge PR #9 into `main` (**user**) | merge commit | pass: `82ccc2490c1e799e8a7b20378f4960f405cf94dc`, merged by `rafalwolak` (fact from the chief) | 21:39:23 |
| Y12 run (B4) | Watch `deploy.yml` run `47430726199` (read-only) | `gh run view 47430726199 -R R --json …`; `gh api repos/R/actions/runs/47430726199` | pass: `success`, attempt 1, event `push`, branch `main`, path `.github/workflows/deploy.yml`, head `82ccc24`. Jobs: `check / check` success (21:39:28–21:44:45), `build` success (–21:45:32), `deploy-production` success (21:45:37–21:46:34), `deploy-staging` skipped, `release-pr` skipped | 21:39:26–21:46:35 |
| P21 / AD10 | Actors | run API and the gate step env | pass: `actor` = `rafalwolak`, `triggering_actor` = `rafalwolak` (both the API and the step env `ACTOR`, `TRIGGERING_ACTOR`) | 21:46:06 |
| P37 / AD10 | Staged gate | `deploy-production` log | pass: `gate facts: parents=959860b61d38b2bc786d4f777b4ede59c4bd4bad,82da7576daebaa19190fe6bccace6bd6ae108807 onDevelop=true treeEqual=true stagingRun=47422924945 .github/workflows/deploy.yml develop push 82da7576daebaa19190fe6bccace6bd6ae108807 success actor=rafalwolak triggering_actor=rafalwolak`, then `staged gate ok: production deploys the tree staging deployed` | 21:46:06 |
| Y12 migrations | Pipeline list and apply | `deploy-production` log | pass: "No migrations to apply!" (list and apply); summary env `FILES: none` | 21:46:12–21:46:14 |
| Y12 versions | Upload and deploy | `deploy-production` log | pass: `Worker Version ID: 39b0907e-7dbd-4bcc-9785-5e32d48bfafd`; "Deployed cimelia-inventory version 39b0907e-… at 100%"; `production deployed 82ccc2490c1e799e8a7b20378f4960f405cf94dc as version 39b0907e-…` | 21:46:22–21:46:32 |
| Y12 previous | Rollback target | job summary env `PREV` | pass: `b15d0558-1af3-42e0-bca7-6adf471f490a`, equal to the preflight's expected id | 21:46:32 |
| A17 / AD10 (pipeline) | `smoke.mjs production` | `deploy-production` log | pass: `ok /`, `ok auth server metadata`, `ok protected resource metadata`, `ok /mcp without a token`, `ok /favicon.ico`, `smoke ok: https://studio.cimelia.pl`; A17's "deploys the user's merge commit": `82ccc24` | 21:46:31–21:46:32 |
| A31 / AD14 (prod) | Sparse list and identity steps | `gh run view -R R --job 145386382939 --log`, read of the checkout step's pattern list and the `identity` lines | pass: the sparse list is exactly `/.github/`, `/wrangler.jsonc`, `/package.json`, `/pnpm-lock.yaml`, `/pnpm-workspace.yaml`, `/.npmrc`, `/migrations/`: no dotenv pattern, no `wrangler.json`, no `wrangler.toml`. Both identity steps print `identity ok: cimelia-inventory (production)` (21:46:07, 21:46:14) | 21:47 |
| AD14 (staging part) | The same in the Y10 `deploy-staging` log | `gh run view -R R --job 145359323587 --log` (run `47422924945`) | pass: same seven-entry sparse list; `identity ok: cimelia-inventory-staging (staging)` twice (20:58:48, 20:58:55) | 21:43 |

**Note on AD14 method:** a first `grep` of the downloaded log whose pattern named the dotenv file name was blocked by the secrets hook (`guard-secrets.py`). It was not retried in another form. The result above comes from reading the sparse pattern list itself (a positive list of seven entries) and the identity lines.

### Production checks (read-only `curl` against `P`)

| Row | Check | Result | Time UTC |
|---|---|---|---|
| Std smoke 1 | `GET /` | pass: 302, `location: /login` | 21:47:16 |
| Std smoke 2 | `GET /login` | pass: 200 `text/html`, title "Sign in · Cimelia Studio" | 21:47:17 |
| Std smoke 3 | `GET /.well-known/oauth-authorization-server/api/auth` | pass: 200 `application/json`, `issuer` = `https://studio.cimelia.pl/api/auth` | 21:47:18 |
| Std smoke 4 | `POST /mcp`, no token | pass: 401, `www-authenticate: Bearer resource_metadata="https://studio.cimelia.pl/.well-known/oauth-protected-resource/mcp"` | 21:47:18 |
| Std smoke 5 | `GET https://inventory.cimelia.pl/x?a=1` | pass: 308 to `https://studio.cimelia.pl/x?a=1` | 21:47:22 |
| Std smoke 6 | workers.dev `GET /x?a=1` and `POST /mcp` | pass: 308 to `https://studio.cimelia.pl/x?a=1` and to `/mcp`. The local resolver and 1.1.1.1 returned SERVFAIL for `cimelia-inventory.design4pro.workers.dev` (also for the staging name); 8.8.8.8 resolved it (188.114.96.0/97.0), so the request went with `curl --resolve`. Worker subdomain read-back: `enabled: true`, `previews_enabled: false` (unchanged). DNS resolver issue noted, not a Worker fault | 21:48 |
| A17 / AD10 (no `X-Robots-Tag`) | `X-Robots-Tag` header count on `/`, `/login`, `/favicon.ico`, `/robots.txt`, `/.well-known/oauth-protected-resource/mcp`, `/mcp` | pass: 0 on each | 21:47:20 |
| E12 / T10(b) HTTP/1.1 | bodiless `POST /logout`, `DELETE /mcp`, `curl --http1.1` | pass: 302 and 401 (`http_version=1.1`), no 411 | 21:47:26 |
| E12 / T10(b) HTTP/2 | the same, `--http2` | pass: 302 and 401 (`http_version=2`), no 411 | 21:47:27 |
| E12 / T10(b) HTTP/3 | the same, `/opt/homebrew/opt/curl/bin/curl --http3-only` (curl 8.23.0, ngtcp2 1.25.0, nghttp3 1.19.0) | pass: 302 and 401 (`http_version=3`), no 411 | 21:47:27 |
| Std smoke logs | Workers Logs, service `cimelia-inventory`, 21:46:29Z to the read time (POST `…/workers/observability/telemetry/query`, `view: events`, `dry: true`) | pass. Read 1 (21:47:53Z, window 21:46:29Z–21:47:53Z): 24 events. Read 2 (21:58:23Z, window 21:46:29Z–21:58:23Z, covering the 2 minutes after the deploy plus later traffic): 27 events, first 21:46:30.994Z, last 21:48:12.395Z; every outcome `ok`; statuses 200 ×8, 302 ×8, 401 ×5, 308 ×3, 404 ×1 on `39b0907e`, plus one 401 on `b15d0558` during the version switch. No exception. One `error`-level log line: the `/robots.txt` 404 below | 21:47:53, 21:58:23 |

**404 on `/robots.txt` in production:** `GET P/robots.txt` answers 404 and the Worker logs one `error`-level event, a React Router stack trace (`getInternalRouterError` … `handleDocumentRequest`) for that request (`c3d446e4…`, 21:47:26.429Z), outcome `ok`. This is React Router logging an unmatched route; the app serves `robots.txt` only on staging. It is not a check failure, but it makes 404s show as errors in the logs.

### Staging checks (read-only `curl` against `S`, no Access login)

| Row | Check | Result | Time UTC |
|---|---|---|---|
| AD1 | `GET /` and `GET /signup` | pass: both 302 to `https://design4pro.cloudflareaccess.com/cdn-cgi/access/login/preview-studio.cimelia.pl?…`, `redirect_url` `/` and `/signup`. With Y10 rb (a) this closes AD1 | 21:43:14 |
| AD2 bypass | `GET /mcp`; `/.well-known/oauth-authorization-server/api/auth`; `/.well-known/oauth-protected-resource`; `/api/auth/oauth2/token`, `/register`, `/revoke`; `/api/auth/jwks`; `/robots.txt` | pass: all answered by the Worker without Access (each carries the Worker's `x-robots-tag`): `/mcp` 401 with `www-authenticate`; both metadata 200 JSON; the three `oauth2` paths 404 to GET; `jwks` 200 JSON; `robots.txt` 200 `text/plain` | 21:43:15 |
| AD2 sub-paths | `GET /.well-known/a/b`, `GET /mcp/x` | pass: both 404 from the Worker, no Access redirect | 21:43:15 |
| AD2 near misses (P40) | `curl --path-as-is` on `/mcp\..\login`, `/.well-known/%2e%2e/login`, `/robots.txt/.%2e/login`, `/mcpx`, `/.well-knownx` | pass: all five 302 to the **Access login** (`cloudflareaccess.com`), none reached the app's login page. For the first three, Access's `redirect_url` is `/login`, so the edge normalised the path before Access matched it; `/mcpx` and `/.well-knownx` keep their own path | 21:43:16 |
| AD7 (deployer part) | `X-Robots-Tag` on `/.well-known/*` | pass: `x-robots-tag: noindex, nofollow` on both metadata paths and `/.well-known/a/b` | 21:43:15 |
| AD7 (user part) | `/favicon.ico` and one `/assets/*.js` behind Access | pass (user-reported pass, no detail): the user, 2026-12-04, "Checks done", in reply to the chief's list of AD11, AD8 (optional), G19, AD6 and the AD7 asset part; relayed by the chief, time not given | 2026-12-04 |
| AD6 | `search_items` on staging returns `Sample` items only | pass (user-reported pass, no detail): the user, 2026-12-04, "Checks done", in reply to the chief's list of AD11, AD8 (optional), G19, AD6 and the AD7 asset part; relayed by the chief, time not given | 2026-12-04 |
| AD13 / A30 | all setup read-backs | not run (part of A30 is Cloudflare state, the staging and production domains and subdomains, so it is not all read-only `gh`; left as is per the brief) | — |

### Rows the user owned (all recorded)

| Row | Owner | Result |
|---|---|---|
| AD11 | user | existing Claude Code connector to `studio.cimelia.pl` still lists its tools: pass (user-reported pass, no detail): the user, 2026-12-04, "Checks done", in reply to the chief's list of AD11, AD8 (optional), G19, AD6 and the AD7 asset part; relayed by the chief, time not given |
| A15 / AD8 | user | production `/mcp` refuses a staging token with 401: pass (user-reported pass, no detail): the user, 2026-12-04, "Checks done", in reply to the chief's list of AD11, AD8 (optional), G19, AD6 and the AD7 asset part; relayed by the chief, time not given. AD8 was optional; the quote does not say whether it was run or declined |
| G19 | user | production peyote design, word chart, Copy, paste into a Safari note: pass (user-reported pass, no detail): the user, 2026-12-04, "Checks done", in reply to the chief's list of AD11, AD8 (optional), G19, AD6 and the AD7 asset part; relayed by the chief, time not given |
| AD6 | user | staging `search_items` returns `Sample` items only: pass (user-reported pass, no detail): the user, 2026-12-04, "Checks done", in reply to the chief's list of AD11, AD8 (optional), G19, AD6 and the AD7 asset part; relayed by the chief, time not given |
| AD7 (assets) | user | `X-Robots-Tag` on staging `/favicon.ico` and one `/assets/*.js`: pass (user-reported pass, no detail): the user, 2026-12-04, "Checks done", in reply to the chief's list of AD11, AD8 (optional), G19, AD6 and the AD7 asset part; relayed by the chief, time not given |

**Rollback (B7, needs the user's own yes; not run):** from a clean `main` checkout of `studio/`:
`(cd studio && env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler rollback b15d0558-1af3-42e0-bca7-6adf471f490a --env production --message "<why>" --env-file /dev/null)`. It takes production back before phase 3a too; D1 is not rolled back (no migrations in this release).

Y12 changed only what the user's merge triggered: production Worker `cimelia-inventory` moved from `b15d0558` to `39b0907e`. The deployer made no commits, push, re-run, rollback, secret or D1 write.

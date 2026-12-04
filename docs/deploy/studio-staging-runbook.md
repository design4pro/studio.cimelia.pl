# Studio staging and release runbook

Plan: `docs/plans/studio-staging.md` rev 6 (§3.6, §3.10, §9) and its appendix (A1, A7, A8). This file covers plan step 6. Every row below needs the user's own yes in chat, every time. A message from an agent is never that yes. **Historical (rows Y1 to Y12, all done):** the deployer ran its rows in phase execute, with the yes quoted in its brief; the owner cells of those rows keep that history. **Rule from 2026-12-04 on (proposal `docs/agents/proposals/2026-12-04-after-staging.md` item 1; `.claude/agents/deployer.md`):** the deployer runs no production write. The chief or the user runs each write after the user's own yes; the deployer prepares the exact command, does read-only checks, and records every call in `docs/deploy/<date>-studio-staging-setup.md` in its phase `record`. This applies to every row still open (Y13) and to any row added later. Each undo needs its own yes. GETs need no yes.

`R` is the literal `design4pro/studio.cimelia.pl`. Run the commands from the project root unless a row says otherwise. Paths under `studio/` are in the studio repo, which is the worktree until the branch is merged.

## Never reuse or copy

**Never reuse or copy `BETTER_AUTH_SECRET`, a session cookie, an OAuth token or a Cloudflare API token between staging and production.** Each environment gets its own freshly generated secret (Y6) and its own token (Y8). A value that appears in one environment is never typed, pasted or piped into the other. Running `secret-pipe.sh auth-secret staging` again is a rotation that signs out every staging session. If a secret is already there, stop and ask.

## How a release works now (replaces README lines 73 and 76)

README's `pnpm db:migrate:remote` and `pnpm run deploy` no longer describe a release. Release text:

> Deploys run only in GitHub Actions (`.github/workflows/deploy.yml`). There is no deploy from a laptop.
> 1. Merge a PR into `develop`. The `build` job builds with `CLOUDFLARE_ENV=staging` and has no secrets. `deploy-staging` then:
>    - checks the build and source config against the target table;
>    - refuses a destructive pending migration, then applies the remote D1 migrations;
>    - uploads and deploys the version;
>    - smoke-checks https://preview-studio.cimelia.pl.
>
>    After that, `release-pr` opens or updates the PR "Release: develop to main". Its body lists the pipeline (list L) paths changed, then the commits.
> 2. Read that PR and try staging. Merge it into `main` with a merge commit. **The merge is the production yes.** `deploy-production` runs the staged gate (A1.3), then the same steps against https://studio.cimelia.pl.
> 3. Each deploy job's summary names the previous version id, so you can roll back (Y13).
>
> Agents never merge a PR that touches list L (`.github/list-l.txt`), and never merge into `main`.

Local commands still work for development (`pnpm --dir studio dev`, `db:migrate:local`). Never run `wrangler deploy`, `versions deploy` or `d1 migrations apply --remote` by hand except as a row of this runbook.

## Yes list, in execution order

Order:
1. Y3, Y4, Y5 (done).
2. Y1, Y2, Y6, Y14, Y9, Y8, Y8b.
3. Y10, Y10b, Y11, Y12.

Y13 runs only when a check fails.

Hard edges:
- Y1 before Y2.
- Y6 before Y14 and Y8: the stub Worker must exist (P30).
- Y9 before Y8: the environments must exist (P49).
- Y8b before Y10.
- Y9's pinning call comes after the step-6 workflows are on the staging branch with T8 rule 6 green.

Before every row:
- `gh api user --jq .login` prints `rafalwolak`.
- `(cd studio && env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler whoami --env-file /dev/null)` or MCP `whoami` shows account `6cfdf3b5143cddc631383a4c14736c3a`.
- A pre-read or read-back that differs from App. A7 stops the row.

| # | Who | Commands, in order | Probe |
|---|---|---|---|
| Y3 | deployer, **done** 2026-12-04 | `wrangler d1 create cimelia-studio-staging --location eeur --no-update-config` | P25 |
| Y4 | deployer, **done** 2026-12-04 | `wrangler r2 bucket create cimelia-studio-staging-images --location eeur --no-update-config` | P26 |
| Y5 | deployer, **done** 2026-12-04 (API) | Access apps "Studio staging" and "Studio staging machine paths". Record: `docs/deploy/2026-12-04-studio-staging-setup.md` | P9, P11, P41, P45 |
| Y1 | deployer. **Done** 2026-12-04 about 13:31Z. Record: `docs/deploy/2026-12-04-studio-staging-setup.md` | 1. `git -C studio fetch origin`<br>2. `git -C studio rev-parse origin/main`: must print the SHA the user approved<br>3. `git -C studio push --dry-run origin origin/main:refs/heads/develop`: shows `* [new branch]`<br>4. `git -C studio push origin origin/main:refs/heads/develop` | P24 |
| Y2 | deployer (POSTs run by the **user**). **Done** 2026-12-04 about 13:34Z. Record: `docs/deploy/2026-12-04-studio-staging-setup.md` | Pre-reads:<br>- `gh api repos/R/rulesets`: `[]`<br>- `gh api repos/R --jq .allow_auto_merge`: `false`, which stays off<br>- `gh api repos/R/branches --jq '[.[].name]'`: holds `develop`<br><br>Calls, recording both ids:<br>- `gh api -X POST repos/R/rulesets --input docs/deploy/staging-setup/ruleset-develop.json --jq .id`<br>- the same with `ruleset-main.json`<br><br>Read-backs:<br>- `gh api repos/R/rulesets/<id> --jq '{name,target,enforcement,bypass_actors,conditions,rules}'` equals the body (`jq -S` on both sides)<br>- `gh api repos/R/rules/branches/develop --jq '[.[].type]\|sort'` lists 4 types | P16, P53 |
| Y6 | deployer (run by the **user**). **Done** 2026-12-04, read-backs about 13:50Z. Record: `docs/deploy/2026-12-04-studio-staging-setup.md` | From the `studio/` checkout root, with step 1 and 6b in place: `e2e/staging/setup/secret-pipe.sh auth-secret staging`. Call it directly, never through `bash`: the file is mode 755 with shebang `#!/bin/bash -p`, and it stops with `fail start other` when `$-` lacks `p` (A8 "Shell"). It runs only `openssl rand -base64 32 \| tr -d '\n' \| wr secret put BETTER_AUTH_SECRET --env staging` (A8). `wr` is the script's only wrangler form: a subshell runs `scrub` (unexports every variable except `PATH HOME USER LOGNAME TMPDIR LANG TERM`, `CLOUDFLARE_ENV` included, and fails closed if one cannot be removed), then `exec ./node_modules/.bin/wrangler <args> --config wrangler.jsonc --env-file /dev/null` with only `CLOUDFLARE_ACCOUNT_ID` (pinned to `6cfdf3b5143cddc631383a4c14736c3a`), `WRANGLER_LOG_PATH` and `WRANGLER_SEND_METRICS=false` set as prefix assignments. It stops with `fail start other` if `wrangler.json` or `wrangler.toml` is present in the checkout root. Expect `ok start`, `ok source-check`, `ok whoami`, `ok pre-secret`, `ok put`, `ok readback`. On `fail pre-secret exists`: stop and ask. The read-back must also confirm that the login sees exactly one account (`wrangler whoami` lists only `6cfdf3b5143cddc631383a4c14736c3a`); more than one: stop. This row creates the stub Worker. | P5, P7, P20b, P48, P57 |
| Y14 | deployer, Cloudflare MCP `execute`, **done** 2026-12-04 (run by the chief, API) | 1. Pre-reads as in A7.<br>2. P51 no-op probe (its own yes): `POST /accounts/{a}/workers/scripts/cimelia-inventory-staging/subdomain` with the values just read.<br>3. `PUT /accounts/{a}/workers/domains` `{"hostname":"preview-studio.cimelia.pl","service":"cimelia-inventory-staging","zone_id":"6dcb0f3a603426f1596478f6410a0e8b","enabled":true,"previews_enabled":false}`<br>4. `POST /accounts/{a}/workers/scripts/cimelia-inventory-staging/subdomain` `{"enabled":false,"previews_enabled":false}`<br>5. Read-backs: the production domains and subdomain are unchanged; `curl -sI https://preview-studio.cimelia.pl/` gives 302 to `design4pro.cloudflareaccess.com`. | R2, R13, P20c, P51, P52 |
| Y9 | deployer; the **user** only if the last call is refused (org setting, P55). Part 1 **done** 2026-12-04 and part 2 **done** 2026-12-04 about 20:33Z (both run by the chief) | **Part 1, done 2026-12-04** (run by the chief; record: `docs/deploy/2026-12-04-studio-staging-setup.md`). `env.json` is now branch-policy only, `{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}`: the `team` plan on a private repo refuses `reviewers`, `prevent_self_review` and `wait_timer` (422). Calls:<br>- `gh api -X PUT repos/R/environments/staging --input docs/deploy/staging-setup/env.json`<br>- `gh api -X POST repos/R/environments/staging/deployment-branch-policies -f name=develop -f type=branch`<br>- the same two for `production` with `name=main`<br>- `gh secret set CLOUDFLARE_ACCOUNT_ID --env staging --repo R --body 6cfdf3b5143cddc631383a4c14736c3a`, then the same for `production` (an identifier, not a secret)<br>- `gh api -X POST repos/R/environments/production/variables -f name=RELEASE_MERGER -f value=rafalwolak`<br>- `gh api -X PUT repos/R/actions/permissions/workflow -f default_workflow_permissions=read -F can_approve_pull_request_reviews=true`<br><br>**Part 2, done 2026-12-04 about 20:33Z** (run by the chief; record: `docs/deploy/2026-12-04-studio-staging-setup.md`). Both PUTs 204; read-backs pass. At Y10, `./.github/actions/deploy-target` loaded (closed). P56b is still unverified: the Y10 run shows that the pinned actions are allowed, not that others are blocked. Allowed actions, after T8 rule 6 is green on the staging branch:<br>- Match read before the write, from the staging-branch checkout: `grep -rhoE 'uses: *[^ #]+' studio/.github \| sed -E 's/uses: *//' \| grep -vE '^(\./\|actions/)' \| sort -u` prints exactly the `patterns_allowed` list of `docs/deploy/staging-setup/selected-actions.json`; the same with `grep -E '^actions/'` prints only `actions/*` entries. Each `patterns_allowed` entry matches `^[a-z0-9-]+/[a-z0-9._-]+@[0-9a-f]{40}$`. Any other line stops the row.<br>- Pre-read: `gh api repos/R/pulls --jq '[.[]\|select(.base.ref=="develop" or .base.ref=="main")\|{number, head: .head.ref}]'`; list in the run log the PRs whose `ci.yml` still has tag pins (their `check` fails until updated).<br>- Then, in this order: `gh api -X PUT repos/R/actions/permissions -F enabled=true -f allowed_actions=selected -F sha_pinning_required=true`, then `gh api -X PUT repos/R/actions/permissions/selected-actions --input docs/deploy/staging-setup/selected-actions.json` (both 204; the second needs the policy already `selected`).<br><br>Read-backs as in A7, plus:<br>- `gh api repos/R/actions/permissions --jq '{enabled, allowed_actions, sha_pinning_required}'` equals `{"enabled":true,"allowed_actions":"selected","sha_pinning_required":true}`;<br>- `gh api repos/R/actions/permissions/selected-actions --jq '{github_owned_allowed, verified_allowed, patterns_allowed}'` equals `selected-actions.json` (`jq -S` on both sides).<br>Anything else (`all` included) stops the row. P56b (private repo) is seen at Y10.<br><br>Undo: `gh api -X DELETE repos/R/environments/<e>`; `gh api -X PUT repos/R/actions/permissions -F enabled=true -f allowed_actions=all -F sha_pinning_required=false` (the selected list is then unused). | P14, P21, P22, P39, P54, P55, P56 |
| Y8 | **user** creates each token in the dashboard; **deployer** stores it. **Done** 2026-12-04 (run by the chief; record: `docs/deploy/2026-12-04-studio-staging-setup.md`) | **Done 2026-12-04:** both tokens (Individual Workers Editor on the one Worker plus account D1 Write, no zone permission, no IP filter, expire 2027-12-04) are stored as `CLOUDFLARE_API_TOKEN` in the `staging` and `production` environments. Y8 cannot see extra permissions on a token, so the dashboard review of the token's permissions is the check.<br><br>The user, in Cloudflare → Manage Account → Account API Tokens → Custom, creates `studio-staging-deploy` with:<br>- Workers Scripts Edit on `cimelia-inventory-staging` only, plus D1 Edit;<br>- no zone permission;<br>- an expiry date.<br><br>The user presses Copy and says "copied staging". Deployer: `e2e/staging/setup/secret-pipe.sh cf-token staging`.<br><br>Then the same for `studio-production-deploy` on `cimelia-inventory` and `… cf-token production`. | P30, P36, P49, P57; R1 |
| Y8b | deployer, inside each `cf-token` run. **Done** 2026-12-04 (run by the chief): `ok cross-production` and `ok cross-staging` (`auth-refused`, through the 403 rule; P30-live in `e2e/staging/probes/RESULTS-T6.md`) | The token goes only into the env of `wrangler deployments list`:<br>- `--env <own>` must print `ok own-<env>`;<br>- `--env <other>` must print `ok cross-<other>` (`auth-refused`). `fail cross-<other> not-found` is not a pass: stop.<br><br>Only class words print, and the clipboard is cleared. | P30, P48 |
| Y10 | **user** (the PR touches list L). **Done** 2026-12-04: PR #8 merged 20:52:05Z (`82da757`), deploy run `47422924945` success, staging version `a3df2ebf-474f-47e5-93d5-a6f464c4f1ba`, smoke ok. Record: `docs/deploy/2026-12-04-studio-staging-setup.md`. Open for Y12: release PR #9's CI run is `action_required` (needs a maintainer's approval), and the `main` ruleset's `require_extra_approval_for_unattributed_changes` | Merge the staging PR into `develop`. This is the first staging deploy. The deployer then watches the run: `gh run list -R R --workflow deploy.yml --branch develop` (read-only). | P1, P20c, P30, P13, P37, P39 |
| Y10b | deployer. **Done** 2026-12-04: PUT run by the chief on "Yes Y10b", returned id 28750310; read-back identical to `ruleset-main-y10b.json` (the three `pull_request` defaults are kept); release PR #9 is `UNSTABLE`, not `BLOCKED`. Record: `docs/deploy/2026-12-04-studio-staging-setup.md` | Read: `gh api repos/R/commits/<develop head SHA of the Y10 run>/check-runs --jq '[.check_runs[]\|{name, app_id: .app.id, conclusion}]'`. See "Check names" below.<br><br>Write `docs/deploy/staging-setup/ruleset-main-y10b.json` (the main body plus `required_status_checks`); the chief checks it. Then `gh api -X PUT repos/R/rulesets/<main id> --input docs/deploy/staging-setup/ruleset-main-y10b.json`, and read back as in Y2. | P15b, P15c, P53, A21 |
| Y11 | **user**; deployer prepares and checks. **Done** 2026-12-04: run 1 stopped after the 4th bead (cause unknown, console line not captured); run 2 finished, and the user archived Teal by hand. Staging D1 counts (chief, read-only): 8 beads (2 archived), 12 designs (11 Sample plus "Test"), 13 categories (10 default plus 3 Sample), 2 locations, 20 items. Open: seed rerun archiving reused beads, `post()` error output. AD6: user-reported pass, no detail (the user, 2026-12-04: "Checks done"), recorded under Y12. Record: `docs/deploy/2026-12-04-studio-staging-setup.md` | 1. Deployer: `pbcopy < studio/e2e/staging-seed.js`.<br>2. User: open https://preview-studio.cimelia.pl/, enter the PIN, sign in, open the DevTools console, paste, Enter.<br>3. Deployer: AD6. | L6, L7 |
| Y12 | **user**. **Done** 2026-12-04: PR #9 merged 21:39:23Z by `rafalwolak` (`82ccc24`); deploy run `47430726199` success (`check / check`, `build`, `deploy-production` success; `deploy-staging`, `release-pr` skipped); production version `39b0907e-7dbd-4bcc-9785-5e32d48bfafd`, previous `b15d0558-1af3-42e0-bca7-6adf471f490a`. Deployer checks: pipeline smoke pass; AD10/A17 pass (actor and triggering_actor `rafalwolak`, gate ok, no `X-Robots-Tag`); AD14/A31 pass (prod and staging logs); std smoke pass; 411 over HTTP/1.1, HTTP/2, HTTP/3 pass; `inventory.cimelia.pl` 308 pass; staging AD1, AD2, AD7 (`/.well-known`) pass. User rows AD11, A15/AD8 (optional; the quote does not say run or declined), G19, AD6, AD7 assets: user-reported pass, no detail (the user, 2026-12-04: "Checks done"). Not run: AD13/A30 (not all `gh`). Record: `docs/deploy/2026-12-04-studio-staging-setup.md` | Merge the release PR "Release: develop to main" into `main` with a merge commit. This is the first production deploy; the merge is the yes. The deployer then reads the run and runs the production smoke checks plus the after-deploy rows of the brief. | A10, P21, P37, AD10 |
| Y13 | **chief** runs it, only when a check fails, after the user's own yes for the rollback; the **deployer** prepares the command (version id from the job summary) and records the call and read-backs. Open | See "Rollback (Y13)" below. | P27 |

### Check names for Y10b

From the `deploy.yml` push run on the `develop` head SHA. Each must appear with app id 15368 and conclusion `success`, and match `^[A-Za-z0-9 _./()-]{1,100}$`:

| Check-run name | Job | Proposed for `main` |
|---|---|---|
| `check / check` | `check`, the reusable `ci.yml` called from deploy.yml | yes |
| `build` | `build` | yes |
| `deploy-staging` | `deploy-staging`. Success alone is not proof of a deploy: a stale-commit skip also ends in success. The staged gate also requires the step `deployed`. | yes |
| `release-pr` | `release-pr` | no: skipped when `develop` is not ahead |

The release PR also gets a `pull_request` CI run, whose check is named `check`. That is the same name `develop`'s ruleset requires.

The names above are **verified** (P15c) from the Y10 run, 2026-12-04: `check-runs` for `develop` head `82da7576daebaa19190fe6bccace6bd6ae108807` (deploy run `47422924945`) shows `check / check`, `build`, `deploy-staging` and `release-pr` with app id 15368 and conclusion `success`, and `deploy-production` skipped. GitGuardian (app 46505) also reports and is not proposed for `main`. The Y10b body is `docs/deploy/staging-setup/ruleset-main-y10b.json`.

## Rollback (Y13)

Always name the version id, and get the user's own yes before the command (P27). The chief runs it; the deployer prepares and records it. Each deploy job's summary prints the version that was active before the deploy ("previous version"). `(cd studio && env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler deployments list --env <e> --env-file /dev/null)` lists the others.

Call wrangler as `./node_modules/.bin/wrangler` from `studio/`, never through `pnpm exec` or `pnpm run` (pnpm 11 reinstalls first, P34). Prefix `env -u CLOUDFLARE_ENV`, and put `--env-file /dev/null` after the positional arguments so no `.env*` in the cwd is loaded (B1).

**Staging:**

```sh
(cd studio && env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler rollback <version-id> --env staging --message "<why>" --env-file /dev/null)
```

**Production, from `main`. There are two forms:**

- **Until step 1 is on `main`** (before Y12). `wrangler.jsonc` on `main` has no `env.production` yet, so use no `--env` (PF X4):

  ```sh
  (cd studio && env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler rollback <version-id> --message "<why>" --env-file /dev/null)
  ```

- **After Y12** (step 1 is on `main`):

  ```sh
  (cd studio && env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler rollback <version-id> --env production --message "<why>" --env-file /dev/null)
  ```

Both forms target the Worker `cimelia-inventory`. A rollback does not undo D1 migrations. The pipeline refuses destructive migrations, so the previous version still runs on the newer schema.

After a rollback:
- Run the smoke checks again: `node studio/.github/scripts/smoke.mjs <staging|production>`.
- Record the rollback in the deploy record.
- The next merge into the branch deploys again.
